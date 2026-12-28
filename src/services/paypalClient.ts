export interface CoinPack {
  sku: string;
  coins: number;
  amountCents: number;
  currency: 'USD';
}

function config() {
  const url = import.meta.env.VITE_SUPABASE_URL?.trim().replace(/\/$/, '');
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !key) throw new Error('Supabase is not configured.');
  return { url, key };
}

async function edgeRequest<T>(path: string, token: string, body?: Record<string, unknown>): Promise<T> {
  const { url, key } = config();
  const response = await fetch(`${url}/functions/v1/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      apikey: key,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || `Payment request failed (HTTP ${response.status}).`);
  return payload as T;
}

export async function loadCoinCatalog(token: string): Promise<CoinPack[]> {
  const result = await edgeRequest<{ packs: CoinPack[] }>('paypal-coin-catalog', token);
  return Array.isArray(result.packs) ? result.packs : [];
}

export async function loadCoinBalance(uid: string, token: string): Promise<number> {
  const { url, key } = config();
  const response = await fetch(`${url}/rest/v1/tu_coin_wallets?select=coin_balance&user_id=eq.${encodeURIComponent(uid)}&limit=1`, {
    headers: { apikey: key, Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error(`Could not load coin balance (HTTP ${response.status}).`);
  const rows = await response.json() as Array<{ coin_balance: number | string }>;
  return Number(rows[0]?.coin_balance ?? 0);
}

export async function startCoinCheckout(sku: string, token: string): Promise<void> {
  const result = await edgeRequest<{ approveUrl: string }>('paypal-create-order', token, { sku });
  const approval = new URL(result.approveUrl);
  if (approval.protocol !== 'https:' || !approval.hostname.endsWith('paypal.com')) {
    throw new Error('PayPal returned an unexpected approval URL.');
  }
  window.location.assign(approval.toString());
}

export async function captureCoinCheckout(orderId: string, token: string) {
  return edgeRequest<{ status: string; purchaseId?: string }>('paypal-capture-order', token, { orderId });
}

export interface SubscriptionPlan {
  code: string;
  name: string;
  amountCents: number;
  currency: 'USD';
  interval: string;
}

export async function loadSubscriptionCatalog(token: string): Promise<SubscriptionPlan[]> {
  const result = await edgeRequest<{ plans: SubscriptionPlan[] }>('paypal-subscription-catalog', token);
  return Array.isArray(result.plans) ? result.plans : [];
}

export async function startSubscriptionCheckout(planCode: string, token: string): Promise<void> {
  const result = await edgeRequest<{ approveUrl: string }>('paypal-create-subscription', token, { planCode });
  const approval = new URL(result.approveUrl);
  if (approval.protocol !== 'https:' || !approval.hostname.endsWith('paypal.com')) {
    throw new Error('PayPal returned an unexpected subscription approval URL.');
  }
  window.location.assign(approval.toString());
}

export interface CreatorWalletBalance {
  availableCents: number;
  pendingCents: number;
  lifetimeEarnedCents: number;
}

export async function loadCreatorWallet(uid: string, token: string): Promise<CreatorWalletBalance> {
  const { url, key } = config();
  const response = await fetch(`${url}/rest/v1/tu_creator_balances?select=available_cents,pending_cents,lifetime_earned_cents&user_id=eq.${encodeURIComponent(uid)}&limit=1`, {
    headers: { apikey: key, Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error(`Could not load creator payout balance (HTTP ${response.status}).`);
  const rows = await response.json() as Array<{ available_cents: number | string; pending_cents: number | string; lifetime_earned_cents: number | string }>;
  return {
    availableCents: Number(rows[0]?.available_cents ?? 0),
    pendingCents: Number(rows[0]?.pending_cents ?? 0),
    lifetimeEarnedCents: Number(rows[0]?.lifetime_earned_cents ?? 0),
  };
}

export async function requestCreatorPayout(
  grossAmountCents: number,
  method: 'PAYPAL' | 'MOBILE_MONEY',
  recipientReference: string,
  token: string,
) {
  return edgeRequest<{ payoutRequestId: string; status: string; platformFeeRate: number }>(
    'paypal-request-payout',
    token,
    { grossAmountCents, method, recipientReference },
  );
}

export interface CreatorPayoutRequest {
  id: string;
  creator_user_id: string;
  gross_amount_cents: number;
  platform_fee_cents: number;
  creator_net_cents: number;
  payout_method: 'PAYPAL' | 'MOBILE_MONEY';
  recipient_reference: string;
  status: string;
  created_at: string;
  paypal_payout_batch_id?: string | null;
}

export async function loadAdminPayoutRequests(token: string): Promise<CreatorPayoutRequest[]> {
  const result = await edgeRequest<{ payouts: CreatorPayoutRequest[] }>('paypal-admin-payouts', token);
  return Array.isArray(result.payouts) ? result.payouts.map((payout) => ({
    ...payout,
    gross_amount_cents: Number(payout.gross_amount_cents),
    platform_fee_cents: Number(payout.platform_fee_cents),
    creator_net_cents: Number(payout.creator_net_cents),
  })) : [];
}

export async function reviewCreatorPayout(
  payoutRequestId: string,
  action: 'approve' | 'reject' | 'settle',
  token: string,
) {
  const endpoint = action === 'approve'
    ? 'paypal-approve-payout'
    : action === 'reject'
      ? 'paypal-reject-payout'
      : 'paypal-settle-mobile-payout';
  return edgeRequest<{ status: string }>(endpoint, token, { payoutRequestId });
}
