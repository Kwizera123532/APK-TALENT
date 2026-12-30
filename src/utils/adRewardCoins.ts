/**
 * TALENT UNBOUND — Isolated Ad Reward Coins & AdMob Readiness Rules.
 *
 * CRITICAL SEPARATION POLICY:
 * - Purchased TU Coins (`tu_coin_wallets`): bought with verified real money;
 *   can send gifts on videos & LIVE.
 * - Ad Reward Coins (`tu_ad_reward_wallets`): earned via SSV-verified rewarded ads
 *   and daily login rewards.
 *   - CANNOT be transferred to another user.
 *   - CANNOT be used to send gifts.
 *   - CANNOT be converted into cash.
 *   - CANNOT contribute to withdrawable creator earnings.
 */

export const GOOGLE_TEST_ADMOB_PUBLISHER = 'ca-app-pub-3940256099942544';
export const AD_REWARD_COINS_PER_VERIFIED_VIEW = 5;
export const DAILY_REWARD_COINS_UTC = 10;

export const AD_REWARD_DISCLOSURE =
  'Voluntary rewarded ads and daily rewards credit Ad Reward Coins only. ' +
  'Ad Reward Coins have no cash value and cannot be used to send gifts, transferred to others, or withdrawn.';

export type CoinWalletKind = 'PURCHASED' | 'AD_REWARD';

export interface AdMobClientStatus {
  pluginInstalled: boolean;
  appIdConfigured: boolean;
  rewardedAdUnitConfigured: boolean;
  testModeDetected: boolean;
  ssvEndpointReady: boolean;
  missingConfig: string[];
}

export interface AdRewardLedgerRecord {
  id: string;
  userId: string;
  entryType: 'AD_REWARD' | 'DAILY_REWARD' | 'REVERSAL';
  coinsDelta: number;
  transactionId: string;
  createdAt: number;
}

export interface SeparateCoinBalances {
  purchasedCoins: number;
  adRewardCoins: number;
  adRewardLedger: AdRewardLedgerRecord[];
}

export function isGoogleTestAdMobId(value: string | null | undefined): boolean {
  if (!value || typeof value !== 'string') return false;
  return value.trim().startsWith(GOOGLE_TEST_ADMOB_PUBLISHER);
}

/**
 * Reports whether production AdMob configuration is present without ever
 * inventing IDs or allowing test IDs to masquerade as production.
 */
export function evaluateAdMobReadiness(input: {
  pluginInstalled?: boolean;
  appId?: string | null;
  rewardedAdUnitId?: string | null;
  testMode?: boolean;
  ssvEndpointReady?: boolean;
}): AdMobClientStatus {
  const appId = (input.appId ?? '').trim();
  const unitId = (input.rewardedAdUnitId ?? '').trim();
  const testModeDetected =
    Boolean(input.testMode) ||
    isGoogleTestAdMobId(appId) ||
    isGoogleTestAdMobId(unitId);

  const missingConfig: string[] = [];
  if (!input.pluginInstalled) missingConfig.push('@capacitor-community/admob plugin');
  if (!appId) missingConfig.push('ADMOB_APP_ID');
  else if (isGoogleTestAdMobId(appId)) missingConfig.push('Production ADMOB_APP_ID (test ID rejected)');
  if (!unitId) missingConfig.push('ADMOB_REWARDED_AD_UNIT_ID');
  else if (isGoogleTestAdMobId(unitId)) missingConfig.push('Production ADMOB_REWARDED_AD_UNIT_ID (test ID rejected)');
  if (input.testMode) missingConfig.push('Disable testMode for production');
  if (!input.ssvEndpointReady) missingConfig.push('Deploy admob-ssv-callback Edge Function');

  return {
    pluginInstalled: Boolean(input.pluginInstalled),
    appIdConfigured: Boolean(appId && !isGoogleTestAdMobId(appId)),
    rewardedAdUnitConfigured: Boolean(unitId && !isGoogleTestAdMobId(unitId)),
    testModeDetected,
    ssvEndpointReady: Boolean(input.ssvEndpointReady),
    missingConfig,
  };
}

/**
 * Strictly blocks Ad Reward Coins from gifts, transfers, or cash withdrawals.
 */
export function canUseCoinWalletForAction(
  walletKind: CoinWalletKind,
  action: 'SEND_GIFT' | 'TRANSFER' | 'WITHDRAW_CASH',
): { allowed: boolean; reason?: string } {
  if (walletKind === 'AD_REWARD') {
    if (action === 'SEND_GIFT') {
      return {
        allowed: false,
        reason: 'Ad Reward Coins cannot be used to send gifts. Use Purchased TU Coins.',
      };
    }
    if (action === 'TRANSFER') {
      return {
        allowed: false,
        reason: 'Ad Reward Coins cannot be transferred to another user.',
      };
    }
    return {
      allowed: false,
      reason: 'Ad Reward Coins have no cash value and cannot be withdrawn.',
    };
  }

  // Purchased TU Coins: giftable only; never directly transferred or withdrawn as cash.
  if (action === 'SEND_GIFT') return { allowed: true };
  if (action === 'TRANSFER') {
    return {
      allowed: false,
      reason: 'Purchased TU Coins cannot be directly transferred between user wallets.',
    };
  }
  return {
    allowed: false,
    reason: 'Purchased TU Coins are non-withdrawable virtual items. Only creator earnings can be withdrawn.',
  };
}

/**
 * Pure idempotent credit helper for AdMob SSV-verified rewarded ad transactions.
 */
export function applyVerifiedAdRewardCredit(
  state: SeparateCoinBalances,
  params: {
    userId: string;
    transactionId: string;
    coinsAwarded: number;
    nowMs?: number;
  },
): { next: SeparateCoinBalances; duplicate: boolean; coinsAwarded: number; error?: string } {
  const txId = params.transactionId.trim();
  if (!params.userId || txId.length < 8) {
    return { next: state, duplicate: false, coinsAwarded: 0, error: 'Invalid SSV transaction metadata.' };
  }
  const amount = Math.floor(params.coinsAwarded);
  if (!Number.isFinite(amount) || amount < 1 || amount > 500) {
    return { next: state, duplicate: false, coinsAwarded: 0, error: 'Invalid reward coin amount.' };
  }
  if (state.adRewardLedger.some((e) => e.transactionId === txId)) {
    return { next: state, duplicate: true, coinsAwarded: 0 };
  }
  const entry: AdRewardLedgerRecord = {
    id: `adr_${txId.slice(0, 24)}`,
    userId: params.userId,
    entryType: 'AD_REWARD',
    coinsDelta: amount,
    transactionId: txId,
    createdAt: params.nowMs ?? Date.now(),
  };
  return {
    duplicate: false,
    coinsAwarded: amount,
    next: {
      // Purchased TU Coins balance is NEVER modified by ad rewards.
      purchasedCoins: state.purchasedCoins,
      adRewardCoins: state.adRewardCoins + amount,
      adRewardLedger: [entry, ...state.adRewardLedger],
    },
  };
}

/**
 * Pure UTC daily-claim helper crediting strictly the isolated Ad Reward Coins wallet.
 */
export function applyDailyAdRewardClaim(
  state: SeparateCoinBalances,
  params: {
    userId: string;
    nowMs?: number;
    coins?: number;
  },
): { next: SeparateCoinBalances; duplicate: boolean; coinsAwarded: number; rewardDate: string; error?: string } {
  const nowMs = params.nowMs ?? Date.now();
  const rewardDate = new Date(nowMs).toISOString().slice(0, 10);
  if (!params.userId) {
    return { next: state, duplicate: false, coinsAwarded: 0, rewardDate, error: 'Sign in required.' };
  }
  const txId = `daily_reward:${params.userId}:${rewardDate}`;
  if (state.adRewardLedger.some((e) => e.transactionId === txId)) {
    return { next: state, duplicate: true, coinsAwarded: 0, rewardDate };
  }
  const coins = Math.max(1, Math.min(50, Math.floor(params.coins ?? DAILY_REWARD_COINS_UTC)));
  const entry: AdRewardLedgerRecord = {
    id: `daily_${rewardDate}_${params.userId.slice(0, 8)}`,
    userId: params.userId,
    entryType: 'DAILY_REWARD',
    coinsDelta: coins,
    transactionId: txId,
    createdAt: nowMs,
  };
  return {
    duplicate: false,
    coinsAwarded: coins,
    rewardDate,
    next: {
      purchasedCoins: state.purchasedCoins,
      adRewardCoins: state.adRewardCoins + coins,
      adRewardLedger: [entry, ...state.adRewardLedger],
    },
  };
}
