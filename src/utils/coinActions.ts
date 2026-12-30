import { getSupabaseClient } from '../lib/supabaseClient';

export type CoinActionResult = {
  ok: boolean;
  duplicate?: boolean;
  wallet_type?: 'PURCHASED' | 'AD_REWARD';
  coins_awarded?: number;
  coins_charged?: number;
  creator_earnings_cents?: number;
  platform_fee_cents?: number;
  balance_coins?: number;
  purchased_balance_coins?: number;
  ad_reward_balance_coins?: number;
  lifetime_ad_reward_coins?: number;
  lifetime_daily_reward_coins?: number;
  daily_reward_claimed_today?: boolean;
  error?: string;
};

async function invokeCoinAction(body: Record<string, unknown>): Promise<CoinActionResult> {
  try {
    const client = getSupabaseClient();
    if (!client) return { ok: false, error: 'Talent Unbound wallet service is unavailable.' };
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    if (sessionError || !sessionData.session?.access_token) {
      return { ok: false, error: 'Sign in to use TU Coins.' };
    }
    const { data, error } = await client.functions.invoke('tu-coin-actions', {
      body,
      headers: { Authorization: `Bearer ${sessionData.session.access_token}` },
    });
    if (error) return { ok: false, error: error.message || 'Coin service request failed.' };
    if (!data || data.ok !== true) return { ok: false, error: data?.error || 'Coin transaction was not confirmed.' };
    return data as CoinActionResult;
  } catch {
    return { ok: false, error: 'Coin service is temporarily unreachable. No coins were changed.' };
  }
}

export function fetchDualCoinWalletSummary(): Promise<CoinActionResult> {
  return invokeCoinAction({ action: 'wallet_summary' });
}

export function claimDailyCoinReward(): Promise<CoinActionResult> {
  return invokeCoinAction({ action: 'claim_daily' });
}

const inFlightGiftRequests = new Map<string, Promise<CoinActionResult>>();

export function sendCoinGift(
  targetType: 'POST' | 'LIVE',
  targetId: string,
  giftId: string,
  idempotencyKey = `gift_${crypto.randomUUID()}`,
): Promise<CoinActionResult> {
  const requestKey = `${targetType}:${targetId}:${giftId}`;
  const existing = inFlightGiftRequests.get(requestKey);
  if (existing) return existing;
  const request = invokeCoinAction({ action: 'send_gift', targetType, targetId, giftId, idempotencyKey })
    .finally(() => {
      if (inFlightGiftRequests.get(requestKey) === request) inFlightGiftRequests.delete(requestKey);
    });
  inFlightGiftRequests.set(requestKey, request);
  return request;
}
