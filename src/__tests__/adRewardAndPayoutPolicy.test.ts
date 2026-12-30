import { describe, expect, it } from 'bun:test';
import { createInitialSeed } from '../data/store';
import {
  adminReviewIdentityData,
  requestBankWithdrawalData,
  submitAgeIdentityData,
} from '../data/storePlatform';
import {
  TALENT_UNBOUND_SUPABASE_PROJECT_REF,
  TALENT_UNBOUND_SUPABASE_URL,
  hydrateRuntimeSupabasePublicConfig,
  resetRuntimeSupabasePublicConfig,
  resolveRuntimeSupabaseConfig,
} from '../lib/supabaseConfig';
import { mapSupabaseAuthError } from '../lib/supabaseAuth';
import { DEFAULT_PRIVACY_SETTINGS } from '../types/talent';
import {
  GOOGLE_TEST_ADMOB_PUBLISHER,
  applyDailyAdRewardClaim,
  applyVerifiedAdRewardCredit,
  canUseCoinWalletForAction,
  evaluateAdMobReadiness,
  isGoogleTestAdMobId,
  type SeparateCoinBalances,
} from '../utils/adRewardCoins';
import {
  MIN_CREATOR_WITHDRAWAL_USD,
  PAYOUT_SCHEDULE_LABEL,
  evaluateCreatorWithdrawalEligibility,
} from '../utils/monetizationUtils';

const SAMPLE_PUBLISHABLE_KEY = 'sb_publishable_test_public_key_value_123456';
const SAMPLE_SERVICE_JWT = (() => {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = btoa(JSON.stringify({ role: 'service_role', ref: TALENT_UNBOUND_SUPABASE_PROJECT_REF }));
  return `${header}.${payload}.signature`;
})();

const readProjectFile = (relPath: string): Promise<string> => {
  const bunRuntime = (
    globalThis as unknown as {
      Bun: { file: (path: URL) => { text: () => Promise<string> } };
    }
  ).Bun;
  return bunRuntime.file(new URL(`../../${relPath}`, import.meta.url)).text();
};

function makeSeedWithEligibleCreator(balanceUsd: number) {
  let state = createInitialSeed();
  const creatorId = 'creator_payout_test';
  const adminId = 'admin_payout_test';
  const now = Date.now();
  state = {
    ...state,
    platformConfig: {
      partnerMinFollowers: 10000,
      partnerMinQualifiedViews: 200000,
      partnerWindowMonths: 3,
      premiumMonthlyUsd: 15,
      platformWithdrawalFeeRate: 0.15,
      payoutSlaDays: '3–7 business days',
      livePaymentsEnabled: false,
      livePayoutsEnabled: true,
      liveStreamingEnabled: false,
      liveAdNetworkEnabled: false,
      updatedAt: now,
    },
    profiles: [
      {
        id: 'prof_creator',
        userId: creatorId,
        displayName: 'Test Creator',
        handle: 'testcreator',
        bio: null,
        avatarUrl: null,
        category: 'Music',
        visibility: 'public',
        role: 'CREATOR',
        verified: false,
        monetized: true,
        isAdultVerified: true,
        suspended: false,
        followersCount: 0,
        followingCount: 0,
        totalLikes: 0,
        totalViews: 0,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'prof_admin',
        userId: adminId,
        displayName: 'Admin',
        handle: 'tuadmin',
        bio: null,
        avatarUrl: null,
        category: 'Staff',
        visibility: 'public',
        role: 'SUPER_ADMIN',
        verified: true,
        monetized: false,
        isAdultVerified: true,
        suspended: false,
        followersCount: 0,
        followingCount: 0,
        totalLikes: 0,
        totalViews: 0,
        createdAt: now,
        updatedAt: now,
      },
    ],
    privateAccounts: {
      [creatorId]: {
        id: 'acct_creator',
        userId: creatorId,
        email: 'creator@example.com',
        phone: null,
        twoFactorEnabled: false,
        twoFactorPinHash: null,
        walletBalanceUsd: balanceUsd,
        adCreditUsd: 0,
        totalEarningsUsd: balanceUsd,
        cardLast4: null,
        cardBrand: null,
        payoutMethod: 'Bank',
        smsAlertsEnabled: false,
        emailAlertsEnabled: true,
        preferredLanguage: 'en',
        blockedUids: [],
        mutedUids: [],
        privacySettings: { ...DEFAULT_PRIVACY_SETTINGS },
        createdAt: now,
        updatedAt: now,
      },
    },
  };
  state = submitAgeIdentityData(state, creatorId, {
    birthDate: '1992-05-10',
    documentCountry: 'US',
  }).next;
  state = adminReviewIdentityData(state, adminId, creatorId, 'VERIFIED', 'Verified').next;
  return { state, creatorId };
}

describe('Supabase runtime config guards & default light theme', () => {
  it('defaults initial app state to white light theme (darkTheme: false)', () => {
    const seed = createInitialSeed();
    expect(seed.darkTheme).toBe(false);
  });

  it('accepts dedicated zrrswraouvjceoacrkhw publishable key via runtime hydration', () => {
    try {
      const result = hydrateRuntimeSupabasePublicConfig({
        url: TALENT_UNBOUND_SUPABASE_URL,
        anonKey: SAMPLE_PUBLISHABLE_KEY,
      });
      expect(result.ok).toBe(true);
      const resolved = resolveRuntimeSupabaseConfig();
      expect(resolved.isolated).toBe(true);
      expect(resolved.url).toBe(TALENT_UNBOUND_SUPABASE_URL);
      expect(resolved.configured).toBe(true);
    } finally {
      resetRuntimeSupabasePublicConfig();
    }
  });

  it('rejects foreign Supabase project URLs and privileged keys', () => {
    try {
      const wrongUrl = hydrateRuntimeSupabasePublicConfig({
        url: 'https://other-project.supabase.co',
        anonKey: SAMPLE_PUBLISHABLE_KEY,
      });
      expect(wrongUrl.ok).toBe(false);

      const secretPrefix = hydrateRuntimeSupabasePublicConfig({
        url: TALENT_UNBOUND_SUPABASE_URL,
        anonKey: 'sb_secret_not_allowed_in_client_123456',
      });
      expect(secretPrefix.ok).toBe(false);

      const serviceJwt = hydrateRuntimeSupabasePublicConfig({
        url: TALENT_UNBOUND_SUPABASE_URL,
        anonKey: SAMPLE_SERVICE_JWT,
      });
      expect(serviceJwt.ok).toBe(false);
    } finally {
      resetRuntimeSupabasePublicConfig();
    }
  });

  it('maps HTTP 401 Invalid API key errors to actionable zrrswraouvjceoacrkhw guidance', () => {
    const mapped = mapSupabaseAuthError('Invalid API key');
    expect(mapped).toContain('zrrswraouvjceoacrkhw');
    expect(mapped).toContain('VITE_SUPABASE_PUBLISHABLE_KEY');
  });
});

describe('AdMob readiness & strictly isolated Ad Reward Coins', () => {
  it('detects Google test IDs and reports missing production config honestly', () => {
    expect(isGoogleTestAdMobId(`${GOOGLE_TEST_ADMOB_PUBLISHER}~3347511713`)).toBe(true);
    expect(isGoogleTestAdMobId('ca-app-pub-1234567890123456~1234567890')).toBe(false);

    const missing = evaluateAdMobReadiness({
      pluginInstalled: false,
      appId: null,
      rewardedAdUnitId: null,
      testMode: false,
      ssvEndpointReady: false,
    });
    expect(missing.appIdConfigured).toBe(false);
    expect(missing.rewardedAdUnitConfigured).toBe(false);
    expect(missing.missingConfig.length).toBeGreaterThan(3);

    const testIds = evaluateAdMobReadiness({
      pluginInstalled: true,
      appId: `${GOOGLE_TEST_ADMOB_PUBLISHER}~3347511713`,
      rewardedAdUnitId: `${GOOGLE_TEST_ADMOB_PUBLISHER}/5224354917`,
      testMode: true,
      ssvEndpointReady: true,
    });
    expect(testIds.testModeDetected).toBe(true);
    expect(testIds.appIdConfigured).toBe(false);
    expect(testIds.rewardedAdUnitConfigured).toBe(false);
  });

  it('blocks Ad Reward Coins from gifts, transfers, and cash withdrawals', () => {
    expect(canUseCoinWalletForAction('AD_REWARD', 'SEND_GIFT').allowed).toBe(false);
    expect(canUseCoinWalletForAction('AD_REWARD', 'TRANSFER').allowed).toBe(false);
    expect(canUseCoinWalletForAction('AD_REWARD', 'WITHDRAW_CASH').allowed).toBe(false);

    expect(canUseCoinWalletForAction('PURCHASED', 'SEND_GIFT').allowed).toBe(true);
    expect(canUseCoinWalletForAction('PURCHASED', 'TRANSFER').allowed).toBe(false);
    expect(canUseCoinWalletForAction('PURCHASED', 'WITHDRAW_CASH').allowed).toBe(false);
  });

  it('credits SSV-verified ad rewards idempotently without modifying purchasedCoins', () => {
    const start: SeparateCoinBalances = {
      purchasedCoins: 250,
      adRewardCoins: 0,
      adRewardLedger: [],
    };
    const first = applyVerifiedAdRewardCredit(start, {
      userId: 'user_1',
      transactionId: 'ssv_tx_0001_verified',
      coinsAwarded: 5,
      nowMs: Date.UTC(2026, 11, 30, 12, 0, 0),
    });
    expect(first.duplicate).toBe(false);
    expect(first.next.purchasedCoins).toBe(250);
    expect(first.next.adRewardCoins).toBe(5);

    const replay = applyVerifiedAdRewardCredit(first.next, {
      userId: 'user_1',
      transactionId: 'ssv_tx_0001_verified',
      coinsAwarded: 5,
    });
    expect(replay.duplicate).toBe(true);
    expect(replay.next.adRewardCoins).toBe(5);
    expect(replay.next.purchasedCoins).toBe(250);
  });

  it('enforces UTC daily idempotency and credits ONLY adRewardCoins', () => {
    const start: SeparateCoinBalances = {
      purchasedCoins: 100,
      adRewardCoins: 10,
      adRewardLedger: [],
    };
    const day1 = Date.UTC(2026, 11, 30, 10, 0, 0);
    const claim1 = applyDailyAdRewardClaim(start, { userId: 'user_1', nowMs: day1 });
    expect(claim1.duplicate).toBe(false);
    expect(claim1.next.adRewardCoins).toBe(20);
    expect(claim1.next.purchasedCoins).toBe(100);

    const sameDay = applyDailyAdRewardClaim(claim1.next, { userId: 'user_1', nowMs: day1 + 3600_000 });
    expect(sameDay.duplicate).toBe(true);
    expect(sameDay.next.adRewardCoins).toBe(20);

    const nextDay = applyDailyAdRewardClaim(claim1.next, {
      userId: 'user_1',
      nowMs: Date.UTC(2026, 11, 31, 0, 5, 0),
    });
    expect(nextDay.duplicate).toBe(false);
    expect(nextDay.next.adRewardCoins).toBe(30);
    expect(nextDay.next.purchasedCoins).toBe(100);
  });
});

describe('Creator withdrawal policy ($100.00 minimum & monthly UTC schedule)', () => {
  it('enforces MIN_CREATOR_WITHDRAWAL_USD = 100 and Monthly label', () => {
    expect(MIN_CREATOR_WITHDRAWAL_USD).toBe(100);
    expect(PAYOUT_SCHEDULE_LABEL).toBe('Monthly');

    const nowMs = Date.UTC(2026, 11, 15, 12, 0, 0);
    const belowMin = evaluateCreatorWithdrawalEligibility({
      grossAmountUsd: 99.99,
      availableCreatorEarningsUsd: 250,
      existingWithdrawals: [],
      nowMs,
    });
    expect(belowMin.eligible).toBe(false);

    const sameMonthActive = evaluateCreatorWithdrawalEligibility({
      grossAmountUsd: 100,
      availableCreatorEarningsUsd: 250,
      existingWithdrawals: [{ status: 'REQUESTED', createdAt: Date.UTC(2026, 11, 1, 9, 0, 0) }],
      nowMs,
    });
    expect(sameMonthActive.eligible).toBe(false);
    expect(sameMonthActive.monthlyLimitReached).toBe(true);

    const retryAfterRejected = evaluateCreatorWithdrawalEligibility({
      grossAmountUsd: 100,
      availableCreatorEarningsUsd: 250,
      existingWithdrawals: [{ status: 'REJECTED', createdAt: Date.UTC(2026, 11, 1, 9, 0, 0) }],
      nowMs,
    });
    expect(retryAfterRejected.eligible).toBe(true);
  });

  it('rejects bank withdrawals below $100 and duplicate requests in the same month', () => {
    const { state, creatorId } = makeSeedWithEligibleCreator(300);

    const low = requestBankWithdrawalData(state, creatorId, {
      grossAmountUsd: 50,
      currency: 'USD',
      beneficiaryName: 'Test Creator',
      bankName: 'Example Bank',
      bankCountry: 'US',
      accountNumber: '1234567890',
      idempotencyKey: 'wd_low_50',
    });
    expect(low.error).toBeDefined();
    expect(low.request).toBeUndefined();

    const okFirst = requestBankWithdrawalData(state, creatorId, {
      grossAmountUsd: 100,
      currency: 'USD',
      beneficiaryName: 'Test Creator',
      bankName: 'Example Bank',
      bankCountry: 'US',
      accountNumber: '1234567890',
      idempotencyKey: 'wd_ok_100',
    });
    expect(okFirst.error).toBeUndefined();
    expect(okFirst.request?.netPayoutUsd).toBe(85);

    const secondSameMonth = requestBankWithdrawalData(okFirst.next, creatorId, {
      grossAmountUsd: 100,
      currency: 'USD',
      beneficiaryName: 'Test Creator',
      bankName: 'Example Bank',
      bankCountry: 'US',
      accountNumber: '1234567890',
      idempotencyKey: 'wd_second_100',
    });
    expect(secondSameMonth.error).toBeDefined();
    expect(secondSameMonth.request).toBeUndefined();
  });
});

describe('Backend security & playback regression invariants', () => {
  it('verifies migration 20261230100000 isolates ad rewards and enforces $100 monthly check', async () => {
    const sql = await readProjectFile('supabase/migrations/20261230100000_tu_ad_reward_coins_and_payout_policy.sql');
    expect(sql).toContain('create table if not exists public.tu_ad_reward_wallets');
    expect(sql).toContain('create table if not exists public.tu_ad_reward_ledger');
    expect(sql).toContain('tu_credit_ad_reward_coin_ssv');
    expect(sql).toContain('tu_claim_daily_coin_reward');
    expect(sql).toContain('tu_check_creator_payout_policy');
    expect(sql).toContain('10000');
    expect(sql).toContain('revoke all on table public.tu_ad_reward_wallets from public, anon;');
    expect(sql).toContain('revoke insert, update, delete, truncate, references, trigger on table public.tu_ad_reward_wallets from authenticated;');
    expect(sql).toContain('revoke all on table public.tu_ad_reward_ledger from public, anon;');
    expect(sql).toContain('revoke insert, update, delete, truncate, references, trigger on table public.tu_ad_reward_ledger from authenticated;');
  });

  it('verifies admob-ssv-callback validates ECDSA signatures and aligns with both RPC names', async () => {
    const src = await readProjectFile('supabase/functions/admob-ssv-callback/index.ts');
    expect(src).toContain('https://www.gstatic.com/admob/reward/verifier-keys.json');
    expect(src).toContain('ca-app-pub-3940256099942544');
    expect(src).toContain('ECDSA');
    expect(src).toContain('tu_credit_admob_reward');
    expect(src).toContain('tu_credit_ad_reward_coin_ssv');
  });

  it('verifies migration 20261230103000 and tu-coin-actions wallet_summary compatibility', async () => {
    const sql = await readProjectFile('supabase/migrations/20261230103000_tu_rewarded_coin_separation_and_monthly_payout_policy.sql');
    expect(sql).toContain('tu_ad_reward_wallets');
    expect(sql).toContain('tu_ad_reward_ledger');
    expect(sql).toContain('tu_credit_admob_reward');
    expect(sql).toContain('tu_enforce_monthly_creator_payout');
    expect(sql).toContain('10000');

    const coinFn = await readProjectFile('supabase/functions/tu-coin-actions/index.ts');
    expect(coinFn).toContain("from('tu_ad_reward_wallets').select('balance_coins')");
    expect(coinFn).toContain("from('tu_ad_reward_ledger').select('reward_type,coins_delta')");
  });

  it('verifies supabaseConfig exposes ONLY non-secret runtime diagnostics and prefers Publishable key', async () => {
    const cfgSrc = await readProjectFile('src/lib/supabaseConfig.ts');
    expect(cfgSrc).toContain('SUPABASE_URL_MATCH');
    expect(cfgSrc).toContain('PUBLISHABLE_KEY_PRESENT');
    expect(cfgSrc).toContain('KEY_SOURCE');
    expect(cfgSrc).toContain('CLIENT_INITIALIZED');
    expect(cfgSrc).toContain('SUPABASE_HEALTH_STATUS');
    expect(cfgSrc).toContain('keyConflict');
  });

  it('verifies r2Signer uses ASCII sort and tu-r2-media avoids maybeSingle duplicate 403 bug', async () => {
    const signer = await readProjectFile('supabase/functions/_shared/r2Signer.ts');
    expect(signer).not.toContain('localeCompare');

    const media = await readProjectFile('supabase/functions/tu-r2-media/index.ts');
    expect(media).toContain('.limit(5)');
    expect(media).toContain('removed_at');
    expect(media).toContain('r2_object_key');
    expect(media).toContain('media_path');
  });

  it('verifies index.html defaults to white light mode without hardcoded dark class', async () => {
    const html = await readProjectFile('index.html');
    expect(html).not.toContain('class="dark"');
    expect(html).toContain('content="#FFFFFF"');
    expect(html).toContain('bg-white');
  });
});
