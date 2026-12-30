/**
 * Client helper for server-side Integration Status and PayPal Coin Checkout.
 * All secrets remain strictly on the server / Supabase Edge Functions.
 */

import { getSupabaseClient } from '../lib/supabaseClient';
import { callTalentUnboundEdgeFunction } from '../lib/supabaseConfig';

export interface BackendIntegrationStatus {
  ok: boolean;
  supabaseProject: string;
  supabaseConfigured: boolean;
  supabaseServiceConfigured: boolean;
  r2Configured: boolean;
  paypalConfigured: boolean;
  paypalEnv: 'live' | 'sandbox' | 'unconfigured';
  paymentWebhookConfigured: boolean;
  livePaymentsFlag: boolean;
  livePayoutsFlag: boolean;
  livePaymentsEnabled: boolean;
  livePayoutsEnabled: boolean;
  liveStreamingEnabled: boolean;
  liveStreamingProviderConfigured?: boolean;
  missingForLiveStreaming?: string[];
  aiSupportConfigured: boolean;
  emailConfigured?: boolean;
  missingForPayments: string[];
  missingForPayouts: string[];
}

export interface CoinPack {
  id: string;
  label: string;
  coins: number;
  priceUsd: number;
  bonusCoins: number;
}

export const DEFAULT_COIN_PACKS: ReadonlyArray<CoinPack> = [
  { id: 'pack_100', label: 'Starter Pack', coins: 100, priceUsd: 1.0, bonusCoins: 0 },
  { id: 'pack_500', label: 'Creator Boost', coins: 500, priceUsd: 5.0, bonusCoins: 0 },
  { id: 'pack_1000', label: 'Stage Pack', coins: 1000, priceUsd: 10.0, bonusCoins: 50 },
  { id: 'pack_2500', label: 'Spotlight Pack', coins: 2500, priceUsd: 25.0, bonusCoins: 150 },
  { id: 'pack_5000', label: 'Legend Pack', coins: 5000, priceUsd: 50.0, bonusCoins: 400 },
];

export function isSafePayPalRedirectUrl(raw: string | null | undefined): boolean {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'www.paypal.com' ||
      host === 'paypal.com' ||
      host === 'www.sandbox.paypal.com' ||
      host === 'sandbox.paypal.com'
    );
  } catch {
    return false;
  }
}

export async function fetchBackendIntegrationStatus(): Promise<BackendIntegrationStatus | null> {
  try {
    const res = await fetch('/api/integrations/status', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as BackendIntegrationStatus;
    return data && data.ok ? data : null;
  } catch {
    return null;
  }
}

export async function fetchCoinPacks(): Promise<CoinPack[]> {
  try {
    const res = await fetch('/api/wallet/coin-packs', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [...DEFAULT_COIN_PACKS];
    const data = (await res.json()) as { ok?: boolean; packs?: CoinPack[] };
    return Array.isArray(data.packs) && data.packs.length > 0
      ? data.packs
      : [...DEFAULT_COIN_PACKS];
  } catch {
    return [...DEFAULT_COIN_PACKS];
  }
}

async function resolveSessionAccessToken(explicitToken?: string | null): Promise<string | null> {
  const clean = (explicitToken ?? '').trim();
  if (clean) return clean;
  const client = getSupabaseClient();
  if (!client) return null;
  try {
    const { data } = await client.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

export async function createPayPalCoinOrder(
  packId: string,
  options?: { accessToken?: string | null; billingChannel?: string },
): Promise<
  | { ok: true; orderId: string; approvalUrl: string | null; env: 'live' | 'sandbox'; pack: CoinPack }
  | { ok: false; code?: string; error: string; missing?: string[] }
> {
  const accessToken = await resolveSessionAccessToken(options?.accessToken);
  if (!accessToken) {
    return {
      ok: false,
      code: 'AUTH_REQUIRED',
      error: 'Sign in with a verified Talent Unbound account to purchase TU Coins.',
    };
  }

  const returnUrl =
    typeof window !== 'undefined' && window.location.protocol === 'https:'
      ? window.location.origin
      : undefined;

  const result = await callTalentUnboundEdgeFunction<{
    ok?: boolean;
    orderId?: string;
    approvalUrl?: string | null;
    env?: 'live' | 'sandbox';
    pack?: CoinPack;
    code?: string;
    error?: string;
    missing?: string[];
  }>('paypal-create-order', {
    accessToken,
    body: {
      packId,
      returnUrl,
      billingChannel: options?.billingChannel ?? 'web',
    },
    timeoutMs: 25_000,
  });

  const data = result.data;
  if (!result.ok || !data?.ok || !data.orderId || !data.pack) {
    return {
      ok: false,
      code: data?.code,
      error: result.error ?? data?.error ?? `PayPal checkout is currently unavailable (HTTP ${result.status}).`,
      missing: data?.missing,
    };
  }

  return {
    ok: true,
    orderId: data.orderId,
    approvalUrl:
      data.approvalUrl && isSafePayPalRedirectUrl(data.approvalUrl)
        ? data.approvalUrl
        : null,
    env: data.env === 'live' ? 'live' : 'sandbox',
    pack: data.pack,
  };
}

export async function capturePayPalCoinOrder(
  orderId: string,
  options?: { accessToken?: string | null; billingChannel?: string },
): Promise<
  | {
      ok: true;
      duplicate: boolean;
      orderId: string;
      captureId: string | null;
      packId: string;
      amountUsd: number;
      coinsCredited: number;
      newCoinsBalance: number;
    }
  | { ok: false; code?: string; error: string }
> {
  const cleanOrderId = String(orderId ?? '').trim();
  if (!/^[A-Z0-9]{8,40}$/i.test(cleanOrderId)) {
    return {
      ok: false,
      code: 'INVALID_ORDER_ID',
      error: 'Invalid PayPal order reference.',
    };
  }

  const accessToken = await resolveSessionAccessToken(options?.accessToken);
  if (!accessToken) {
    return {
      ok: false,
      code: 'AUTH_REQUIRED',
      error: 'Sign in with the same Talent Unbound account to confirm your PayPal payment.',
    };
  }

  const result = await callTalentUnboundEdgeFunction<{
    ok?: boolean;
    duplicate?: boolean;
    orderId?: string;
    captureId?: string | null;
    packId?: string;
    amountUsd?: number;
    coinsCredited?: number;
    newCoinsBalance?: number;
    code?: string;
    error?: string;
  }>('paypal-capture-order', {
    accessToken,
    body: {
      orderId: cleanOrderId,
      billingChannel: options?.billingChannel ?? 'web',
    },
    timeoutMs: 25_000,
  });

  const data = result.data;
  if (!result.ok || !data?.ok) {
    return {
      ok: false,
      code: data?.code,
      error: result.error ?? data?.error ?? `PayPal payment capture failed (HTTP ${result.status}).`,
    };
  }

  return {
    ok: true,
    duplicate: Boolean(data.duplicate),
    orderId: data.orderId ?? cleanOrderId,
    captureId: data.captureId ?? null,
    packId: data.packId ?? '',
    amountUsd: Number(data.amountUsd ?? 0),
    coinsCredited: Number(data.coinsCredited ?? 0),
    newCoinsBalance: Number(data.newCoinsBalance ?? 0),
  };
}
