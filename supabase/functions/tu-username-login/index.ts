import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Content-Type": "application/json",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: cors });

const encoder = new TextEncoder();
const GENERIC_AUTH_ERROR = "Invalid username or password.";
const USERNAME_PATTERN = /^[a-z0-9_]{3,24}$/;

function normalizeUsername(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim().toLowerCase().replace(/^@+/, "");
}

function getClientIp(req: Request): string {
  const cfIp = (req.headers.get("cf-connecting-ip") ?? "").trim();
  if (cfIp) return cfIp.slice(0, 64);
  const xff = (req.headers.get("x-forwarded-for") ?? "").split(",")[0]?.trim() ?? "";
  return xff.slice(0, 64) || "unknown";
}

async function hashRateKey(label: string, value: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(`${label}:${value}`));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function constantTimingWork(): Promise<void> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode("talent-unbound-timing-pad"),
    { name: "PBKDF2" },
    false,
    ["deriveBits"],
  );
  await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: encoder.encode("tu-username-miss"),
      iterations: 15_000,
      hash: "SHA-256",
    },
    key,
    256,
  );
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

  const url = (Deno.env.get("SUPABASE_URL") ?? "").trim();
  const anonKey = [
    Deno.env.get("SUPABASE_PUBLISHABLE_KEY"),
    Deno.env.get("SUPABASE_ANON_KEY"),
  ].map((value) => (value ?? "").trim()).find(Boolean) ?? "";
  const serviceKey = [
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
    Deno.env.get("SUPABASE_SECRET_KEY"),
  ].map((value) => (value ?? "").trim()).find(Boolean) ?? "";

  if (req.method === "GET") {
    return json({
      ok: true,
      backendReady: Boolean(url && serviceKey && anonKey),
      usernameLoginReady: Boolean(url && serviceKey && anonKey),
    });
  }

  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  if (!url || !serviceKey || !anonKey) {
    return json({ error: "Username sign-in service is not configured." }, 503);
  }

  try {
    const body = await req.json();
    const username = normalizeUsername(body?.username);
    const password = typeof body?.password === "string" ? body.password : "";

    if (!USERNAME_PATTERN.test(username) || !password || password.length > 128) {
      await constantTimingWork();
      return json({ error: GENERIC_AUTH_ERROR }, 401);
    }

    const admin = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const clientIp = getClientIp(req);
    const ipBucket = `ul_ip_${await hashRateKey("ip", clientIp, serviceKey)}`;
    const userBucket = `ul_user_${await hashRateKey("u", `${username}:${clientIp}`, serviceKey)}`;

    const [{ data: ipAllowed, error: ipLimitErr }, { data: userAllowed, error: userLimitErr }] =
      await Promise.all([
        admin.rpc("tu_auth_allow_attempt", {
          p_key: ipBucket,
          p_max_attempts: 25,
          p_window_seconds: 300,
        }),
        admin.rpc("tu_auth_allow_attempt", {
          p_key: userBucket,
          p_max_attempts: 8,
          p_window_seconds: 300,
        }),
      ]);

    if (ipLimitErr || userLimitErr) {
      console.error("tu-username-login rate-limit RPC unavailable");
      return json({ error: "Sign-in is temporarily unavailable. Please try again shortly." }, 503);
    }
    if (ipAllowed !== true || userAllowed !== true) {
      return json({ error: "Too many sign-in attempts. Please wait 5 minutes and try again." }, 429);
    }

    const { data: resolvedEmail, error: resolveErr } = await admin.rpc(
      "tu_resolve_auth_email_by_username",
      { p_username: username },
    );

    if (resolveErr) {
      console.error("tu-username-login resolve RPC failed");
      return json({ error: "Sign-in is temporarily unavailable. Please try again shortly." }, 503);
    }

    if (typeof resolvedEmail !== "string" || !resolvedEmail.includes("@")) {
      await constantTimingWork();
      return json({ error: GENERIC_AUTH_ERROR }, 401);
    }

    // Authenticate via standard Supabase Auth password grant using the non-privileged anon key.
    const authRes = await fetch(`${url}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: anonKey,
      },
      body: JSON.stringify({
        email: resolvedEmail.trim().toLowerCase(),
        password,
      }),
    });

    if (!authRes.ok) {
      return json({ error: GENERIC_AUTH_ERROR }, 401);
    }

    const authData = (await authRes.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      expires_at?: number;
      token_type?: string;
    };

    if (!authData.access_token || !authData.refresh_token) {
      return json({ error: GENERIC_AUTH_ERROR }, 401);
    }

    return json({
      ok: true,
      session: {
        access_token: authData.access_token,
        refresh_token: authData.refresh_token,
        expires_in: authData.expires_in,
        expires_at: authData.expires_at,
        token_type: authData.token_type ?? "bearer",
      },
    });
  } catch {
    return json({ error: "Unable to complete sign-in. Please try again." }, 500);
  }
});
