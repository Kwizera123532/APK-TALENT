import { describe, expect, it } from 'bun:test';
import {
  COUNTRY_PROVIDER_MATRIX,
  PAYOUT_PROVIDER_ADAPTERS,
  PLATFORM_SERVICE_FEE_RATE,
  TU_COINS_POLICY,
  canConnectPayoutProvider,
  computeEarningsFeeSplitCents,
  evaluateAllProgramEligibilities,
  getProvidersForCountry,
} from '../utils/monetizationLayers';

interface MinimalBunRuntime {
  file(url: URL): { text(): Promise<string> };
}

async function readProjectFile(relPath: string): Promise<string> {
  const bunRuntime = (globalThis as unknown as { Bun: MinimalBunRuntime }).Bun;
  return bunRuntime.file(new URL(`../../${relPath}`, import.meta.url)).text();
}

describe('Unified 4-Layer Creator Monetization Architecture', () => {
  it('strictly isolates TU Coins as non-withdrawable, non-transferable, and non-crypto', () => {
    expect(TU_COINS_POLICY.withdrawable).toBe(false);
    expect(TU_COINS_POLICY.transferableToOtherUsers).toBe(false);
    expect(TU_COINS_POLICY.convertibleToCrypto).toBe(false);
    expect(TU_COINS_POLICY.requiresServerSettlement).toBe(true);
    expect(TU_COINS_POLICY.googlePlayRequiresStoreBilling).toBe(true);
  });

  it('computes 15% platform service fee separately from provider fees in integer cents', () => {
    expect(PLATFORM_SERVICE_FEE_RATE).toBe(0.15);
    const split = computeEarningsFeeSplitCents(1000, 35);
    expect(split.grossCents).toBe(1000);
    expect(split.platformFeeCents).toBe(150);
    expect(split.providerFeeCents).toBe(35);
    expect(split.netCents).toBe(815);

    const zero = computeEarningsFeeSplitCents(-500, -10);
    expect(zero.grossCents).toBe(0);
    expect(zero.platformFeeCents).toBe(0);
    expect(zero.providerFeeCents).toBe(0);
    expect(zero.netCents).toBe(0);
  });

  it('evaluates all 4 monetization programs independently with strict Join button gating', () => {
    // New creator: 0 followers -> nothing eligible, no Join button visible
    const newcomer = evaluateAllProgramEligibilities({
      followersCount: 0,
      qualifiedViews3Mo: 0,
      identityVerified: false,
      isAdult18Plus: false,
      hasVerifiedPayoutAccount: false,
    });
    expect(newcomer.every((p) => !p.eligible && !p.showJoinButton)).toBe(true);
    expect(newcomer.every((p) => p.connectionFeeUsd === 0)).toBe(true);

    // 1,000 followers only -> GIFTS eligible, SUBSCRIPTIONS/ADS/PARTNER locked
    const giftsOnly = evaluateAllProgramEligibilities({
      followersCount: 1000,
      qualifiedViews3Mo: 5000,
      identityVerified: false,
      isAdult18Plus: false,
      hasVerifiedPayoutAccount: false,
    });
    expect(giftsOnly.find((p) => p.code === 'GIFTS')?.showJoinButton).toBe(true);
    expect(giftsOnly.find((p) => p.code === 'SUBSCRIPTIONS')?.showJoinButton).toBe(false);
    expect(giftsOnly.find((p) => p.code === 'ADS')?.showJoinButton).toBe(false);
    expect(giftsOnly.find((p) => p.code === 'PARTNER')?.showJoinButton).toBe(false);

    // 10K + 200K + 18+ verified without payout account -> PARTNER still locked until payout verified
    const adsEligible = evaluateAllProgramEligibilities({
      followersCount: 10000,
      qualifiedViews3Mo: 200000,
      identityVerified: true,
      isAdult18Plus: true,
      hasVerifiedPayoutAccount: false,
    });
    expect(adsEligible.find((p) => p.code === 'ADS')?.showJoinButton).toBe(true);
    expect(adsEligible.find((p) => p.code === 'PARTNER')?.showJoinButton).toBe(false);

    // Full Partner requirements met -> all 4 eligible
    const fullPartner = evaluateAllProgramEligibilities({
      followersCount: 12000,
      qualifiedViews3Mo: 250000,
      identityVerified: true,
      isAdult18Plus: true,
      hasVerifiedPayoutAccount: true,
    });
    expect(fullPartner.every((p) => p.eligible && p.showJoinButton)).toBe(true);

    // Suspended creator -> all locked
    const suspended = evaluateAllProgramEligibilities({
      followersCount: 50000,
      qualifiedViews3Mo: 500000,
      identityVerified: true,
      isAdult18Plus: true,
      hasVerifiedPayoutAccount: true,
      suspended: true,
    });
    expect(suspended.every((p) => !p.eligible && !p.showJoinButton)).toBe(true);
  });

  it('keeps country-first payout matrix conservative and crypto adapter strictly disabled', () => {
    const keProviders = getProvidersForCountry('KE', false);
    expect(keProviders.length > 0).toBe(true);
    expect(keProviders.some((p) => p.providerKey === 'mobile_money')).toBe(true);
    expect(keProviders.some((p) => p.providerKey === 'crypto_binance_pay')).toBe(false);

    // Every provider rule starts disabled until real KYB/approval
    expect(COUNTRY_PROVIDER_MATRIX.every((r) => r.enabled === false)).toBe(true);
    expect(COUNTRY_PROVIDER_MATRIX.every((r) => r.legalEntityApproved === false)).toBe(true);

    // Crypto/Binance Pay strictly disabled
    expect(PAYOUT_PROVIDER_ADAPTERS.crypto_binance_pay.status).toBe('DISABLED_FUTURE_ADAPTER');
    expect(PAYOUT_PROVIDER_ADAPTERS.crypto_binance_pay.enabledForLivePayouts).toBe(false);
    expect(canConnectPayoutProvider('crypto_binance_pay')).toBe(false);
    expect(canConnectPayoutProvider('bank_transfer')).toBe(false);
    expect(canConnectPayoutProvider('mobile_money')).toBe(false);
    expect(canConnectPayoutProvider('paypal_payouts')).toBe(false);
  });

  it('Migration 008 is additive, resolves tu_gift_catalog via ALTER TABLE, and locks RPCs to service_role', async () => {
    const sql = await readProjectFile('supabase/migrations/20261229020000_tu_unified_4layer_monetization.sql');
    expect(sql.toUpperCase().includes('DROP TABLE')).toBe(false);
    expect(sql.includes('ALTER TABLE public.tu_gift_catalog')).toBe(true);
    expect(sql.includes('ADD COLUMN IF NOT EXISTS')).toBe(true);
    expect(sql.includes('tu_credit_coins_atomic')).toBe(true);
    expect(sql.includes('tu_spend_coins_on_gift_atomic')).toBe(true);
    expect(sql.includes('tu_request_creator_payout_atomic')).toBe(true);
    expect(sql.includes('tu_prevent_ledger_mutation')).toBe(true);
    expect(sql.includes('FROM public, anon, authenticated')).toBe(true);
    expect(sql.includes('TO service_role')).toBe(true);
    expect(sql.includes('ENABLE ROW LEVEL SECURITY')).toBe(true);
    expect(sql.includes('tu_is_admin()')).toBe(true);
    expect(sql.includes('tu_is_super_admin()')).toBe(true);
  });

  it('paypal-capture-order credits TU Coin ledger only (never tu_wallet_ledger) and enforces Google Play Billing', async () => {
    const captureFn = await readProjectFile('supabase/functions/paypal-capture-order/index.ts');
    expect(captureFn.includes('tu_credit_coins_atomic')).toBe(true);
    expect(captureFn.includes("from('tu_wallet_ledger').insert")).toBe(false);
    expect(captureFn.includes('STORE_BILLING_REQUIRED')).toBe(true);
    expect(captureFn.includes('TU_PAYPAL_WEBHOOK_ID')).toBe(true);

    const createFn = await readProjectFile('supabase/functions/paypal-create-order/index.ts');
    expect(createFn.includes('STORE_BILLING_REQUIRED')).toBe(true);
    expect(createFn.includes('TU_PAYPAL_WEBHOOK_ID')).toBe(true);

    const onboardingFn = await readProjectFile('supabase/functions/payout-onboarding/index.ts');
    expect(onboardingFn.includes('RAW_CREDENTIALS_FORBIDDEN')).toBe(true);
    expect(onboardingFn.includes('CRYPTO_ADAPTER_DISABLED')).toBe(true);
    expect(onboardingFn.includes('connection_fee_cents: 0')).toBe(true);
  });

  it('never enables live payments or payouts in .env.example or server configuration', async () => {
    const envExample = await readProjectFile('.env.example');
    expect(envExample.includes('TU_LIVE_PAYMENTS_ENABLED=true')).toBe(false);
    expect(envExample.includes('TU_LIVE_PAYOUTS_ENABLED=true')).toBe(false);
  });
});
