import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

/**
 * TALENT UNBOUND — Google AdMob Rewarded Ad Server-Side Verification (SSV) Callback
 *
 * Security invariants:
 * - Verifies Google's ECDSA P-256 signature against official keys from
 *   https://www.gstatic.com/admob/reward/verifier-keys.json
 * - Rejects test Ad Unit IDs (ca-app-pub-3940256099942544/...) in production mode.
 * - Requires exact match with configured ADMOB_REWARDED_AD_UNIT_ID secret.
 * - Credits strictly the isolated `tu_ad_reward_wallets` via `tu_credit_ad_reward_coin_ssv`.
 * - Enforces unique `transaction_id` to prevent replay attacks & duplicate credits.
 * - Ad Reward Coins have ZERO cash value, cannot send gifts, and cannot be withdrawn.
 */

const GOOGLE_VERIFIER_KEYS_URL = "https://www.gstatic.com/admob/reward/verifier-keys.json";
const GOOGLE_TEST_PUBLISHER_ID = "ca-app-pub-3940256099942544";
const PROJECT_REF = "zrrswraouvjceoacrkhw";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const headers = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers });

interface VerifierKeyEntry {
  keyId: number;
  pem: string;
  base64: string;
}

let cachedKeys: { fetchedAt: number; keys: Map<string, string> } = {
  fetchedAt: 0,
  keys: new Map(),
};

function base64UrlToUint8Array(input: string): Uint8Array {
  const b64 = input.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob(padded);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    bytes[i] = raw.charCodeAt(i);
  }
  return bytes;
}

/**
 * Converts ASN.1 DER ECDSA signature to raw IEEE P1363 (r || s, 64 bytes for P-256)
 * required by Web Crypto `crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, ...)`.
 */
function derToRawP256Signature(der: Uint8Array): Uint8Array | null {
  if (der.length < 8 || der[0] !== 0x30) return null;
  let offset = 2;
  if (der[1] & 0x80) {
    const lenBytes = der[1] & 0x7f;
    offset = 2 + lenBytes;
  }
  if (der[offset] !== 0x02) return null;
  const rLen = der[offset + 1];
  const rStart = offset + 2;
  const r = der.slice(rStart, rStart + rLen);
  offset = rStart + rLen;
  if (der[offset] !== 0x02) return null;
  const sLen = der[offset + 1];
  const sStart = offset + 2;
  const s = der.slice(sStart, sStart + sLen);

  const out = new Uint8Array(64);
  const rClean = r.length > 32 && r[0] === 0 ? r.slice(r.length - 32) : r;
  const sClean = s.length > 32 && s[0] === 0 ? s.slice(s.length - 32) : s;
  if (rClean.length > 32 || sClean.length > 32) return null;
  out.set(rClean, 32 - rClean.length);
  out.set(sClean, 64 - sClean.length);
  return out;
}

async function fetchGoogleVerifierKeyBase64(keyId: string): Promise<string | null> {
  const now = Date.now();
  if (now - cachedKeys.fetchedAt > 6 * 60 * 60 * 1000 || !cachedKeys.keys.has(keyId)) {
    const res = await fetch(GOOGLE_VERIFIER_KEYS_URL, { method: "GET" });
    if (!res.ok) return null;
    const data = (await res.json()) as { keys?: VerifierKeyEntry[] };
    const map = new Map<string, string>();
    for (const k of data.keys ?? []) {
      if (k && (typeof k.keyId === "number" || typeof k.keyId === "string") && k.base64) {
        map.set(String(k.keyId), k.base64);
      }
    }
    cachedKeys = { fetchedAt: now, keys: map };
  }
  return cachedKeys.keys.get(keyId) ?? null;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "GET") {
    return json({ ok: false, error: "Method not allowed. Use GET." }, 405);
  }

  const reqUrl = new URL(req.url);
  const signature = reqUrl.searchParams.get("signature") ?? "";
  const keyId = reqUrl.searchParams.get("key_id") ?? "";
  const transactionId = (reqUrl.searchParams.get("transaction_id") ?? "").trim();
  const adUnit = (reqUrl.searchParams.get("ad_unit") ?? "").trim();
  const userId = (reqUrl.searchParams.get("user_id") ?? "").trim();
  const rewardAmountRaw = reqUrl.searchParams.get("reward_amount") ?? "";

  const configuredAppId = (Deno.env.get("ADMOB_APP_ID") ?? "").trim();
  const configuredAdUnit = (Deno.env.get("ADMOB_REWARDED_AD_UNIT_ID") ?? "").trim();
  const configuredRewardCoins = Number(Deno.env.get("ADMOB_REWARD_COINS_PER_VIEW") ?? "5");
  const isTestAdUnit =
    configuredAdUnit.startsWith(GOOGLE_TEST_PUBLISHER_ID) ||
    configuredAppId.startsWith(GOOGLE_TEST_PUBLISHER_ID);
  const supabaseUrl = (Deno.env.get("SUPABASE_URL") ?? "").trim();
  const serviceKey = (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "").trim();
  const backendReady = Boolean(
    supabaseUrl &&
      serviceKey &&
      new URL(supabaseUrl).hostname === `${PROJECT_REF}.supabase.co`,
  );

  // Readiness check (booleans only, never leaks IDs or secrets)
  if (!signature && !transactionId) {
    return json({
      ok: true,
      backendReady,
      admobConfigured: Boolean(configuredAppId && configuredAdUnit && !isTestAdUnit),
      admobAppIdConfigured: Boolean(configuredAppId && !configuredAppId.startsWith(GOOGLE_TEST_PUBLISHER_ID)),
      rewardedAdUnitConfigured: Boolean(configuredAdUnit && !configuredAdUnit.startsWith(GOOGLE_TEST_PUBLISHER_ID)),
      testModeDetected: isTestAdUnit,
      rewardCoinsPerView: Number.isFinite(configuredRewardCoins) && configuredRewardCoins >= 1 && configuredRewardCoins <= 50
        ? Math.floor(configuredRewardCoins)
        : 5,
    });
  }

  if (!backendReady) {
    return json({ ok: false, error: "Server configuration unavailable." }, 503);
  }
  if (!configuredAdUnit || isTestAdUnit) {
    return json({ ok: false, error: "Production AdMob rewarded ad unit is not configured." }, 503);
  }
  if (!signature || !keyId || !transactionId || !UUID_RE.test(userId)) {
    return json({ ok: false, error: "Missing or invalid SSV callback parameters." }, 400);
  }
  if (adUnit && adUnit !== configuredAdUnit) {
    return json({ ok: false, error: "Ad unit ID mismatch." }, 403);
  }

  // Reconstruct the exact message bytes Google signed (everything before `&signature=`).
  const rawQuery = reqUrl.search.startsWith("?") ? reqUrl.search.slice(1) : reqUrl.search;
  const sigIndex = rawQuery.indexOf("&signature=");
  if (sigIndex <= 0) {
    return json({ ok: false, error: "Malformed SSV signature parameter ordering." }, 400);
  }
  const signedPayload = rawQuery.slice(0, sigIndex);

  try {
    const pubKeyB64 = await fetchGoogleVerifierKeyBase64(keyId);
    if (!pubKeyB64) {
      return json({ ok: false, error: "Unknown AdMob verifier key_id." }, 403);
    }

    const spkiBytes = base64UrlToUint8Array(pubKeyB64);
    const derSig = base64UrlToUint8Array(signature);
    const rawSig = derToRawP256Signature(derSig);
    if (!rawSig) {
      return json({ ok: false, error: "Invalid ECDSA signature encoding." }, 403);
    }

    const cryptoKey = await crypto.subtle.importKey(
      "spki",
      spkiBytes as BufferSource,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );

    const verified = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      cryptoKey,
      rawSig as BufferSource,
      new TextEncoder().encode(signedPayload) as BufferSource,
    );

    if (!verified) {
      return json({ ok: false, error: "Invalid AdMob SSV signature." }, 403);
    }

    // Use server-configured coin reward amount (never trust client/query amount blindly).
    const safeCoins =
      Number.isFinite(configuredRewardCoins) &&
      configuredRewardCoins >= 1 &&
      configuredRewardCoins <= 50
        ? Math.floor(configuredRewardCoins)
        : 5;

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const timestampParam = reqUrl.searchParams.get("timestamp") ?? String(Date.now());
    let { data, error } = await admin.rpc("tu_credit_admob_reward", {
      p_user_id: userId,
      p_transaction_id: transactionId,
      p_reward_coins: safeCoins,
      p_ad_unit: configuredAdUnit,
      p_reward_timestamp: timestampParam,
    });

    if (
      error &&
      (error.code === "42883" || error.code === "PGRST202" || /tu_credit_admob_reward/i.test(error.message ?? ""))
    ) {
      const legacy = await admin.rpc("tu_credit_ad_reward_coin_ssv", {
        p_user_id: userId,
        p_transaction_id: transactionId,
        p_ad_unit_id: configuredAdUnit,
        p_coins: safeCoins,
        p_key_id: keyId,
        p_metadata: {
          reported_reward_amount: rewardAmountRaw,
          reward_item: reqUrl.searchParams.get("reward_item") ?? "ad_reward_coins",
        },
      });
      data = legacy.data;
      error = legacy.error;
    }

    if (error) {
      console.error("admob-ssv-callback credit RPC failed:", error.message);
      return json({ ok: false, error: "Could not record verified reward." }, 500);
    }

    const row = Array.isArray(data) ? data[0] : data;
    return json((row as Record<string, unknown>) ?? { ok: true }, 200);
  } catch (err) {
    console.error("admob-ssv-callback error:", err instanceof Error ? err.message : "unknown");
    return json({ ok: false, error: "SSV verification failed." }, 500);
  }
});
