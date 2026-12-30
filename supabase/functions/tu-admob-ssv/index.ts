import { getAdminClient } from '../_shared/security.ts';

type AdMobVerifierKey = {
  keyId: number;
  pem?: string;
  base64?: string;
};

let cachedKeys: { expiresAt: number; keys: AdMobVerifierKey[] } | null = null;

function response(status: number, payload: Record<string, unknown>): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function decodeBase64Url(value: string): Uint8Array {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function pemToBytes(pem: string): Uint8Array {
  const base64 = pem.replace(/-----BEGIN PUBLIC KEY-----|-----END PUBLIC KEY-----|\s/g, '');
  const binary = atob(base64);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function readDerLength(bytes: Uint8Array, state: { offset: number }): number {
  const first = bytes[state.offset++];
  if (first < 0x80) return first;
  const count = first & 0x7f;
  if (count < 1 || count > 2) throw new Error('Unsupported ECDSA signature length.');
  let length = 0;
  for (let i = 0; i < count; i += 1) length = (length << 8) | bytes[state.offset++];
  return length;
}

function derEcdsaToRaw(der: Uint8Array): Uint8Array {
  const state = { offset: 0 };
  if (der[state.offset++] !== 0x30) throw new Error('Invalid ECDSA signature sequence.');
  const sequenceLength = readDerLength(der, state);
  if (sequenceLength !== der.length - state.offset) throw new Error('Invalid ECDSA signature length.');

  if (der[state.offset++] !== 0x02) throw new Error('Invalid ECDSA r component.');
  const rLength = readDerLength(der, state);
  let r = der.slice(state.offset, state.offset + rLength);
  state.offset += rLength;

  if (der[state.offset++] !== 0x02) throw new Error('Invalid ECDSA s component.');
  const sLength = readDerLength(der, state);
  let s = der.slice(state.offset, state.offset + sLength);
  state.offset += sLength;

  while (r.length > 32 && r[0] === 0) r = r.slice(1);
  while (s.length > 32 && s[0] === 0) s = s.slice(1);
  if (r.length > 32 || s.length > 32 || state.offset !== der.length) {
    throw new Error('Invalid ECDSA signature components.');
  }

  const raw = new Uint8Array(64);
  raw.set(r, 32 - r.length);
  raw.set(s, 64 - s.length);
  return raw;
}

async function getVerifierKeys(): Promise<AdMobVerifierKey[]> {
  if (cachedKeys && cachedKeys.expiresAt > Date.now()) return cachedKeys.keys;

  const res = await fetch('https://www.gstatic.com/admob/reward/verifier-keys.json', {
    headers: { accept: 'application/json' },
  });
  if (!res.ok) throw new Error('Could not retrieve Google AdMob verification keys.');
  const payload = await res.json() as { keys?: AdMobVerifierKey[] };
  if (!Array.isArray(payload.keys) || payload.keys.length === 0) {
    throw new Error('Google AdMob returned no verification keys.');
  }

  cachedKeys = { keys: payload.keys, expiresAt: Date.now() + 6 * 60 * 60 * 1000 };
  return payload.keys;
}

async function verifyCallback(url: URL): Promise<boolean> {
  const rawQuery = url.search.startsWith('?') ? url.search.slice(1) : url.search;
  const signatureMarker = '&signature=';
  const signatureIndex = rawQuery.lastIndexOf(signatureMarker);
  if (signatureIndex < 1) return false;

  const signedPayload = rawQuery.slice(0, signatureIndex);
  const params = new URLSearchParams(rawQuery);
  const signatureValue = params.get('signature') ?? '';
  const keyId = Number(params.get('key_id'));
  if (!signatureValue || !Number.isSafeInteger(keyId)) return false;

  let keys = await getVerifierKeys();
  let matchingKey = keys.find((key) => Number(key.keyId) === keyId);
  if (!matchingKey && cachedKeys) {
    cachedKeys = null;
    keys = await getVerifierKeys();
    matchingKey = keys.find((key) => Number(key.keyId) === keyId);
  }
  if (!matchingKey) return false;

  const keyBytes = matchingKey.base64
    ? Uint8Array.from(atob(matchingKey.base64), (char) => char.charCodeAt(0))
    : matchingKey.pem
      ? pemToBytes(matchingKey.pem)
      : null;
  if (!keyBytes) return false;

  const publicKey = await crypto.subtle.importKey(
    'spki',
    keyBytes,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify'],
  );

  return await crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    publicKey,
    derEcdsaToRaw(decodeBase64Url(signatureValue)),
    new TextEncoder().encode(signedPayload),
  );
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { 'access-control-allow-methods': 'GET, OPTIONS' } });
  }
  if (req.method !== 'GET') return response(405, { ok: false, error: 'AdMob SSV accepts GET callbacks only.' });

  try {
    const expectedAdUnit = (Deno.env.get('ADMOB_REWARDED_AD_UNIT_ID') ?? '').trim();
    if (!expectedAdUnit) {
      return response(503, { ok: false, error: 'Rewarded Ad Unit ID is not configured on the server.' });
    }

    const callbackUrl = new URL(req.url);
    const params = callbackUrl.searchParams;
    const adUnit = (params.get('ad_unit') ?? '').trim();
    const expectedSuffix = expectedAdUnit.split('/').pop() ?? '';
    if (adUnit !== expectedAdUnit && adUnit !== expectedSuffix) {
      return response(403, { ok: false, error: 'Unexpected AdMob rewarded ad unit.' });
    }

    const userId = (params.get('user_id') ?? '').trim();
    const transactionId = (params.get('transaction_id') ?? '').trim();
    const rewardItem = (params.get('reward_item') ?? '').trim().toLowerCase();
    const rewardCoins = Number(params.get('reward_amount'));
    const timestamp = (params.get('timestamp') ?? '').trim();

    const timestampMs = Number(timestamp);
    const timestampIsFresh =
      Number.isSafeInteger(timestampMs) &&
      timestampMs <= Date.now() + 5 * 60 * 1000 &&
      Date.now() - timestampMs <= 24 * 60 * 60 * 1000;

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId) ||
      !/^[A-Za-z0-9_-]{8,128}$/.test(transactionId) ||
      rewardItem !== 'coins' ||
      !Number.isSafeInteger(rewardCoins) ||
      rewardCoins < 1 ||
      rewardCoins > 10000 ||
      !/^\d{6,20}$/.test(timestamp) ||
      !timestampIsFresh
    ) {
      return response(400, { ok: false, error: 'Invalid or expired AdMob reward callback fields.' });
    }

    if (!(await verifyCallback(callbackUrl))) {
      return response(403, { ok: false, error: 'AdMob SSV signature verification failed.' });
    }

    const admin = getAdminClient();
    const { data, error } = await admin.rpc('tu_credit_admob_reward', {
      p_user_id: userId,
      p_transaction_id: transactionId,
      p_reward_coins: rewardCoins,
      p_ad_unit: adUnit,
      p_reward_timestamp: timestamp,
    });

    if (error) {
      console.error('tu-admob-ssv ledger credit failed:', error.message);
      return response(500, { ok: false, error: 'Verified reward could not be credited.' });
    }

    const result = Array.isArray(data) ? data[0] : data;
    return response(200, {
      ok: true,
      credited: Boolean(result?.credited),
      duplicate: !Boolean(result?.credited),
      balanceCoins: Number(result?.balance_coins ?? 0),
    });
  } catch (error) {
    console.error('tu-admob-ssv failed:', error instanceof Error ? error.message : 'unknown');
    return response(500, { ok: false, error: 'AdMob reward verification failed safely.' });
  }
});
