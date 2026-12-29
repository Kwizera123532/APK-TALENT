/**
 * Client helper for server-side Integration Status and PayPal Coin Checkout.
 * All secrets remain strictly on the server / Supabase Edge Functions.
 */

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
  aiSupportConfigured: boolean;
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

export async function createPayPalCoinOrder(
  packId: string,
  options?: { accessToken?: string | null; billingChannel?: 'web' | 'google_play' | 'android_direct' | 'ios_appstore' },
): Promise<
  | { ok: true; orderId: string; approvalUrl: string | null; env: 'live' | 'sandbox'; pack: CoinPack }
  | { ok: false; code?: string; error: string; missing?: string[] }
> {
  try {
    const returnUrl =
      typeof window !== 'undefined' ? window.location.origin : undefined;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-tu-distribution-channel': options?.billingChannel ?? 'web',
    };
    if (options?.accessToken) {
      headers.Authorization = `Bearer ${options.accessToken}`;
    }
    const res = await fetch('/api/payments/paypal/create-order', {
      method: 'POST',
      headers,
      body: JSON.stringify({ packId, returnUrl, billingChannel: options?.billingChannel ?? 'web' }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      orderId?: string;
      approvalUrl?: string | null;
      env?: 'live' | 'sandbox';
      pack?: CoinPack;
      code?: string;
      error?: string;
      missing?: string[];
    };
    if (!res.ok || !data.ok || !data.orderId || !data.pack) {
      return {
        ok: false,
        code: data.code,
        error: data.error ?? `Server returned HTTP ${res.status}.`,
        missing: data.missing,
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
  } catch {
    return {
      ok: false,
      error: 'Could not reach the Talent Unbound payment server. Check your connection and try again.',
    };
  }
}
