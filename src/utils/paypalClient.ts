/**
 * Client helper for authenticated Supabase Edge Function PayPal checkout.
 * All provider secrets and final wallet credits remain server-side.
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
  const auth = await getAuthenticatedAccessToken();
  if ('error' in auth) return null;
  try {
    const result = await callTalentUnboundEdgeFunction<BackendIntegrationStatus>(
      'integration-status',
      { accessToken: auth.token },
    );
    return result.ok && result.data?.ok ? result.data : null;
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

async function getAuthenticatedAccessToken(): Promise<{ token: string } | { error: string }> {
  const client = getSupabaseClient();
  if (!client) return { error: 'Supabase Auth is not configured for this build.' };
  const { data, error } = await client.auth.getSession();
  if (error || !data.session?.access_token) {
    return { error: 'Sign in again before completing a secure PayPal purchase.' };
  }
  return { token: data.session.access_token };
}

export async function createPayPalCoinOrder(packId: string): Promise<
  | { ok: true; orderId: string; approvalUrl: string | null; env: 'live' | 'sandbox'; pack: CoinPack }
  | { ok: false; code?: string; error: string; missing?: string[] }
> {
  if (typeof window !== 'undefined' && window.location.protocol !== 'https:') {
    return { ok: false, error: 'Secure PayPal return links are not yet configured inside the Android app. Use the HTTPS Talent Unbound website for checkout.' };
  }
  const auth = await getAuthenticatedAccessToken();
  if ('error' in auth) return { ok: false, error: auth.error };
  try {
    let returnUrl: string | undefined;
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.search = '';
      url.hash = '';
      returnUrl = url.toString();
    }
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
      accessToken: auth.token,
      body: { packId, returnUrl },
    });
    if (!result.ok || !result.data?.ok || !result.data.orderId || !result.data.pack) {
      return {
        ok: false,
        code: result.ok ? result.data?.code : undefined,
        error: result.ok
          ? result.data?.error ?? 'PayPal order could not be created.'
          : result.error ?? 'PayPal order request failed.',
        missing: result.ok ? result.data?.missing : undefined,
      };
    }
    return {
      ok: true,
      orderId: result.data.orderId,
      approvalUrl: result.data.approvalUrl && isSafePayPalRedirectUrl(result.data.approvalUrl)
        ? result.data.approvalUrl
        : null,
      env: result.data.env === 'live' ? 'live' : 'sandbox',
      pack: result.data.pack,
    };
  } catch {
    return { ok: false, error: 'Could not contact the secure PayPal checkout service.' };
  }
}

export async function capturePayPalCoinOrder(orderId: string): Promise<
  | { ok: true; coinsCredited: number; balanceCoins: number; duplicate: boolean }
  | { ok: false; error: string }
> {
  const auth = await getAuthenticatedAccessToken();
  if ('error' in auth) return { ok: false, error: auth.error };
  try {
    const result = await callTalentUnboundEdgeFunction<{
      ok?: boolean;
      coinsCredited?: number;
      balanceCoins?: number;
      duplicate?: boolean;
      error?: string;
    }>('paypal-capture-order', {
      accessToken: auth.token,
      body: { orderId },
      timeoutMs: 30_000,
    });
    if (!result.ok || !result.data?.ok) {
      return {
        ok: false,
        error: result.ok ? result.data?.error ?? 'PayPal capture failed.' : result.error ?? 'PayPal capture request failed.',
      };
    }
    return {
      ok: true,
      coinsCredited: Number(result.data.coinsCredited ?? 0),
      balanceCoins: Number(result.data.balanceCoins ?? 0),
      duplicate: Boolean(result.data.duplicate),
    };
  } catch {
    return { ok: false, error: 'Could not contact the secure PayPal capture service.' };
  }
}
