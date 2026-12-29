/**
 * TALENT UNBOUND — 4-Layer Unified Creator Monetization Domain & Provider-Adapter Architecture
 *
 * Financial layers are strictly isolated:
 *   1. TU Coins         — Virtual non-withdrawable, non-transferable, non-crypto in-app currency.
 *   2. Creator Earnings — Immutable integer-minor-unit monetary earnings (15% platform fee separated).
 *   3. Monetization     — Independent eligibility & enrollment per program (Gifts, Ads, Subscriptions, Partner).
 *   4. Payout Settings  — Country-first provider adapters with provider-hosted KYC & zero connection fee.
 *
 * localStorage is NEVER a financial source of truth.
 * Live money movement remains disabled until provider KYB, secrets, and webhook IDs are verified.
 */

export type MonetizationProgramCode = 'GIFTS' | 'ADS' | 'SUBSCRIPTIONS' | 'PARTNER';

export type PayoutProviderKey =
  | 'bank_transfer'
  | 'mobile_money'
  | 'paypal_payouts'
  | 'crypto_binance_pay';

export type ProgramEnrollmentStatus =
  | 'LOCKED'
  | 'ELIGIBLE'
  | 'PENDING_ONBOARDING'
  | 'ACTIVE'
  | 'SUSPENDED'
  | 'REJECTED';

export type PayoutVerificationStatus =
  | 'NOT_STARTED'
  | 'PENDING_PROVIDER_KYC'
  | 'VERIFIED'
  | 'ACTION_REQUIRED'
  | 'REJECTED'
  | 'SUSPENDED';

export const PLATFORM_SERVICE_FEE_RATE = 0.15;

export const TU_COINS_POLICY = Object.freeze({
  withdrawable: false,
  transferableToOtherUsers: false,
  convertibleToCrypto: false,
  requiresServerSettlement: true,
  googlePlayRequiresStoreBilling: true,
});

export interface PayoutFeeBreakdownCents {
  grossCents: number;
  platformFeeRate: number;
  platformFeeCents: number;
  providerFeeCents: number;
  netCents: number;
}

/** Integer-minor-unit fee split separating the 15% platform service fee from provider fees. */
export function computeEarningsFeeSplitCents(
  grossCents: number,
  providerFeeCents = 0,
): PayoutFeeBreakdownCents {
  const safeGross = Math.max(0, Math.round(Number.isFinite(grossCents) ? grossCents : 0));
  const safeProviderFee = Math.max(
    0,
    Math.round(Number.isFinite(providerFeeCents) ? providerFeeCents : 0),
  );
  const platformFeeCents = Math.round(safeGross * PLATFORM_SERVICE_FEE_RATE);
  const netCents = Math.max(0, safeGross - platformFeeCents - safeProviderFee);
  return {
    grossCents: safeGross,
    platformFeeRate: PLATFORM_SERVICE_FEE_RATE,
    platformFeeCents,
    providerFeeCents: safeProviderFee,
    netCents,
  };
}

export function formatMoneyCents(cents: number, currency = 'USD'): string {
  const safe = Number.isFinite(cents) ? cents : 0;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: /^[A-Z]{3}$/.test(currency) ? currency : 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(safe / 100);
  } catch {
    return `$${(safe / 100).toFixed(2)}`;
  }
}

export interface PayoutProviderAdapter {
  key: PayoutProviderKey;
  label: string;
  description: string;
  supportsHostedKyc: boolean;
  connectionFeeCents: 0;
  status: 'REQUIRES_PROVIDER_KYB' | 'DISABLED_FUTURE_ADAPTER';
  enabledForLivePayouts: boolean;
  neverCollectFields: readonly string[];
}

export const PAYOUT_PROVIDER_ADAPTERS: Readonly<Record<PayoutProviderKey, PayoutProviderAdapter>> = {
  bank_transfer: {
    key: 'bank_transfer',
    label: 'Bank Transfer',
    description: 'Local ACH/FPS/EFT/SEPA or international SWIFT wire via licensed payout provider.',
    supportsHostedKyc: true,
    connectionFeeCents: 0,
    status: 'REQUIRES_PROVIDER_KYB',
    enabledForLivePayouts: false,
    neverCollectFields: ['cardNumber', 'cvv', 'bankingPassword', 'pin'],
  },
  mobile_money: {
    key: 'mobile_money',
    label: 'Mobile Money',
    description: 'Licensed regional mobile money rails (M-Pesa, MTN MoMo, Airtel Money, Tigo Pesa).',
    supportsHostedKyc: true,
    connectionFeeCents: 0,
    status: 'REQUIRES_PROVIDER_KYB',
    enabledForLivePayouts: false,
    neverCollectFields: ['pin', 'otp', 'password', 'cvv'],
  },
  paypal_payouts: {
    key: 'paypal_payouts',
    label: 'PayPal Payouts',
    description: 'Direct creator disbursements via approved PayPal Payouts merchant product.',
    supportsHostedKyc: true,
    connectionFeeCents: 0,
    status: 'REQUIRES_PROVIDER_KYB',
    enabledForLivePayouts: false,
    neverCollectFields: ['password', 'cardNumber', 'cvv'],
  },
  crypto_binance_pay: {
    key: 'crypto_binance_pay',
    label: 'Crypto / Binance Pay (Disabled)',
    description: 'Future adapter strictly disabled pending legal, licensing, and AML compliance review.',
    supportsHostedKyc: false,
    connectionFeeCents: 0,
    status: 'DISABLED_FUTURE_ADAPTER',
    enabledForLivePayouts: false,
    neverCollectFields: ['privateKey', 'seedPhrase', 'password', 'apiSecret'],
  },
};

export interface CountryProviderRule {
  countryCode: string;
  countryName: string;
  providerKey: PayoutProviderKey;
  displayName: string;
  currency: string;
  enabled: boolean;
  kycRequired: boolean;
  legalEntityApproved: boolean;
  minPayoutCents: number;
  providerFeeNote: string;
  notes: string;
}

export const SUPPORTED_COUNTRIES: ReadonlyArray<{ code: string; name: string }> = [
  { code: 'KE', name: 'Kenya' },
  { code: 'UG', name: 'Uganda' },
  { code: 'TZ', name: 'Tanzania' },
  { code: 'RW', name: 'Rwanda' },
  { code: 'BI', name: 'Burundi' },
  { code: 'NG', name: 'Nigeria' },
  { code: 'GH', name: 'Ghana' },
  { code: 'ZA', name: 'South Africa' },
  { code: 'US', name: 'United States' },
  { code: 'GB', name: 'United Kingdom' },
  { code: 'FR', name: 'France' },
  { code: 'CA', name: 'Canada' },
];

/** Conservative default compatibility matrix — zero fabricated approvals or live payouts. */
export const COUNTRY_PROVIDER_MATRIX: ReadonlyArray<CountryProviderRule> = [
  { countryCode: 'KE', countryName: 'Kenya', providerKey: 'mobile_money', displayName: 'Mobile Money (M-Pesa)', currency: 'KES', enabled: false, kycRequired: true, legalEntityApproved: false, minPayoutCents: 1000, providerFeeNote: 'Licensed mobile money rail fee disclosed before confirmation.', notes: 'Pending licensed payout aggregator KYB.' },
  { countryCode: 'KE', countryName: 'Kenya', providerKey: 'bank_transfer', displayName: 'Bank Transfer (SWIFT / Local)', currency: 'KES', enabled: false, kycRequired: true, legalEntityApproved: false, minPayoutCents: 2500, providerFeeNote: 'Correspondent bank/FX fee applies.', notes: 'Pending provider KYB approval.' },
  { countryCode: 'KE', countryName: 'Kenya', providerKey: 'paypal_payouts', displayName: 'PayPal Payouts', currency: 'USD', enabled: false, kycRequired: true, legalEntityApproved: false, minPayoutCents: 1000, providerFeeNote: 'PayPal cross-border payout fee applies.', notes: 'Requires PayPal Payouts approval.' },
  { countryCode: 'UG', countryName: 'Uganda', providerKey: 'mobile_money', displayName: 'Mobile Money (MTN / Airtel)', currency: 'UGX', enabled: false, kycRequired: true, legalEntityApproved: false, minPayoutCents: 1000, providerFeeNote: 'Licensed mobile money rail fee applies.', notes: 'Pending aggregator KYB.' },
  { countryCode: 'TZ', countryName: 'Tanzania', providerKey: 'mobile_money', displayName: 'Mobile Money (M-Pesa / Tigo / Airtel)', currency: 'TZS', enabled: false, kycRequired: true, legalEntityApproved: false, minPayoutCents: 1000, providerFeeNote: 'Licensed mobile money rail fee applies.', notes: 'Pending aggregator KYB.' },
  { countryCode: 'RW', countryName: 'Rwanda', providerKey: 'mobile_money', displayName: 'Mobile Money (MTN / Airtel)', currency: 'RWF', enabled: false, kycRequired: true, legalEntityApproved: false, minPayoutCents: 1000, providerFeeNote: 'Licensed mobile money rail fee applies.', notes: 'Pending aggregator KYB.' },
  { countryCode: 'BI', countryName: 'Burundi', providerKey: 'bank_transfer', displayName: 'Bank Transfer (SWIFT)', currency: 'USD', enabled: false, kycRequired: true, legalEntityApproved: false, minPayoutCents: 5000, providerFeeNote: 'SWIFT wire/FX fee applies.', notes: 'Requires corridor compliance & KYB approval.' },
  { countryCode: 'NG', countryName: 'Nigeria', providerKey: 'bank_transfer', displayName: 'Bank Transfer (NIBSS / Local)', currency: 'NGN', enabled: false, kycRequired: true, legalEntityApproved: false, minPayoutCents: 1500, providerFeeNote: 'Licensed rail transfer fee applies.', notes: 'Pending aggregator KYB.' },
  { countryCode: 'GH', countryName: 'Ghana', providerKey: 'mobile_money', displayName: 'Mobile Money (MTN / Telecel)', currency: 'GHS', enabled: false, kycRequired: true, legalEntityApproved: false, minPayoutCents: 1000, providerFeeNote: 'Licensed mobile money rail fee applies.', notes: 'Pending aggregator KYB.' },
  { countryCode: 'ZA', countryName: 'South Africa', providerKey: 'bank_transfer', displayName: 'Bank Transfer (EFT)', currency: 'ZAR', enabled: false, kycRequired: true, legalEntityApproved: false, minPayoutCents: 2000, providerFeeNote: 'Local EFT/FX fee applies.', notes: 'Pending provider KYB approval.' },
  { countryCode: 'US', countryName: 'United States', providerKey: 'bank_transfer', displayName: 'Bank Transfer (ACH / Wire)', currency: 'USD', enabled: false, kycRequired: true, legalEntityApproved: false, minPayoutCents: 2000, providerFeeNote: 'Provider transfer fee applies at payout.', notes: 'Requires provider KYB & tax onboarding.' },
  { countryCode: 'US', countryName: 'United States', providerKey: 'paypal_payouts', displayName: 'PayPal Payouts', currency: 'USD', enabled: false, kycRequired: true, legalEntityApproved: false, minPayoutCents: 1000, providerFeeNote: 'PayPal payout fee disclosed before confirmation.', notes: 'Requires approved PayPal Payouts product.' },
  { countryCode: 'GB', countryName: 'United Kingdom', providerKey: 'bank_transfer', displayName: 'Bank Transfer (FPS / SWIFT)', currency: 'GBP', enabled: false, kycRequired: true, legalEntityApproved: false, minPayoutCents: 2000, providerFeeNote: 'Provider FX/transfer fee applies.', notes: 'Pending provider KYB approval.' },
  { countryCode: 'GB', countryName: 'United Kingdom', providerKey: 'paypal_payouts', displayName: 'PayPal Payouts', currency: 'GBP', enabled: false, kycRequired: true, legalEntityApproved: false, minPayoutCents: 1000, providerFeeNote: 'PayPal payout fee applies.', notes: 'Requires approved PayPal Payouts product.' },
  { countryCode: 'FR', countryName: 'France', providerKey: 'bank_transfer', displayName: 'Bank Transfer (SEPA)', currency: 'EUR', enabled: false, kycRequired: true, legalEntityApproved: false, minPayoutCents: 2000, providerFeeNote: 'SEPA transfer fee applies.', notes: 'Pending provider KYB approval.' },
  { countryCode: 'FR', countryName: 'France', providerKey: 'paypal_payouts', displayName: 'PayPal Payouts', currency: 'EUR', enabled: false, kycRequired: true, legalEntityApproved: false, minPayoutCents: 1000, providerFeeNote: 'PayPal payout fee applies.', notes: 'Requires approved PayPal Payouts product.' },
  { countryCode: 'CA', countryName: 'Canada', providerKey: 'bank_transfer', displayName: 'Bank Transfer (EFT)', currency: 'CAD', enabled: false, kycRequired: true, legalEntityApproved: false, minPayoutCents: 2000, providerFeeNote: 'EFT/FX fee applies.', notes: 'Pending provider KYB approval.' },
  { countryCode: 'CA', countryName: 'Canada', providerKey: 'paypal_payouts', displayName: 'PayPal Payouts', currency: 'CAD', enabled: false, kycRequired: true, legalEntityApproved: false, minPayoutCents: 1000, providerFeeNote: 'PayPal payout fee applies.', notes: 'Requires approved PayPal Payouts product.' },
  { countryCode: 'US', countryName: 'United States', providerKey: 'crypto_binance_pay', displayName: 'Crypto / Binance Pay (Disabled)', currency: 'USD', enabled: false, kycRequired: true, legalEntityApproved: false, minPayoutCents: 5000, providerFeeNote: 'Unavailable.', notes: 'Future adapter strictly disabled pending legal, licensing & AML review.' },
];

export function getProvidersForCountry(countryCode: string, includeDisabledFuture = false): CountryProviderRule[] {
  const code = (countryCode || '').trim().toUpperCase();
  return COUNTRY_PROVIDER_MATRIX.filter(
    (r) => r.countryCode === code && (includeDisabledFuture || r.providerKey !== 'crypto_binance_pay'),
  );
}

export function canConnectPayoutProvider(providerKey: PayoutProviderKey): boolean {
  const adapter = PAYOUT_PROVIDER_ADAPTERS[providerKey];
  if (!adapter) return false;
  if (providerKey === 'crypto_binance_pay') return false;
  return adapter.enabledForLivePayouts;
}

export interface ProgramEligibilityInput {
  followersCount: number;
  qualifiedViews3Mo: number;
  identityVerified: boolean;
  isAdult18Plus: boolean;
  hasVerifiedPayoutAccount: boolean;
  suspended?: boolean;
}

export interface ProgramEligibilityCardData {
  code: MonetizationProgramCode;
  title: string;
  summary: string;
  eligible: boolean;
  showJoinButton: boolean;
  connectionFeeUsd: 0;
  requirements: Array<{ label: string; met: boolean; current: string; target: string }>;
}

/**
 * Evaluates all 4 monetization programs independently.
 * Join Monetization button is displayed ONLY when that program's own requirements are met.
 */
export function evaluateAllProgramEligibilities(
  input: ProgramEligibilityInput,
): ProgramEligibilityCardData[] {
  const followers = Math.max(0, Math.floor(input.followersCount || 0));
  const views = Math.max(0, Math.floor(input.qualifiedViews3Mo || 0));
  const notSuspended = !input.suspended;

  const giftsEligible = notSuspended && followers >= 1000;
  const subscriptionsEligible =
    notSuspended && followers >= 1000 && input.identityVerified && input.isAdult18Plus;
  const adsEligible =
    notSuspended &&
    followers >= 10000 &&
    views >= 200000 &&
    input.identityVerified &&
    input.isAdult18Plus;
  const partnerEligible =
    notSuspended &&
    followers >= 10000 &&
    views >= 200000 &&
    input.identityVerified &&
    input.isAdult18Plus &&
    input.hasVerifiedPayoutAccount;

  return [
    {
      code: 'GIFTS',
      title: 'Video Gifts & Creator Support',
      summary: 'Receive supporter gifts on eligible videos. 15% platform service fee separated from provider fees.',
      eligible: giftsEligible,
      showJoinButton: giftsEligible,
      connectionFeeUsd: 0,
      requirements: [
        { label: 'Genuine followers', met: followers >= 1000, current: followers.toLocaleString(), target: '1,000' },
        { label: 'Account in good standing', met: notSuspended, current: notSuspended ? 'Active' : 'Suspended', target: 'Active' },
      ],
    },
    {
      code: 'SUBSCRIPTIONS',
      title: 'Creator Subscriptions',
      summary: 'Recurring supporter memberships for exclusive creator content (separate from Verified Badge).',
      eligible: subscriptionsEligible,
      showJoinButton: subscriptionsEligible,
      connectionFeeUsd: 0,
      requirements: [
        { label: 'Genuine followers', met: followers >= 1000, current: followers.toLocaleString(), target: '1,000' },
        { label: '18+ verified identity', met: input.identityVerified && input.isAdult18Plus, current: input.identityVerified && input.isAdult18Plus ? 'Verified' : 'Not verified', target: 'Verified (18+)' },
        { label: 'Account in good standing', met: notSuspended, current: notSuspended ? 'Active' : 'Suspended', target: 'Active' },
      ],
    },
    {
      code: 'ADS',
      title: 'In-Feed Ad Revenue Share',
      summary: 'Earn finalized ad-share revenue from eligible human views after anti-bot qualification.',
      eligible: adsEligible,
      showJoinButton: adsEligible,
      connectionFeeUsd: 0,
      requirements: [
        { label: 'Genuine followers', met: followers >= 10000, current: followers.toLocaleString(), target: '10,000' },
        { label: 'Qualified views (3-month window)', met: views >= 200000, current: views.toLocaleString(), target: '200,000' },
        { label: '18+ verified identity', met: input.identityVerified && input.isAdult18Plus, current: input.identityVerified && input.isAdult18Plus ? 'Verified' : 'Not verified', target: 'Verified (18+)' },
      ],
    },
    {
      code: 'PARTNER',
      title: 'Creator Partner Program',
      summary: 'Full global monetization status with priority support and payout eligibility across all approved rails.',
      eligible: partnerEligible,
      showJoinButton: partnerEligible,
      connectionFeeUsd: 0,
      requirements: [
        { label: 'Genuine followers', met: followers >= 10000, current: followers.toLocaleString(), target: '10,000' },
        { label: 'Qualified views (3-month window)', met: views >= 200000, current: views.toLocaleString(), target: '200,000' },
        { label: '18+ verified identity', met: input.identityVerified && input.isAdult18Plus, current: input.identityVerified && input.isAdult18Plus ? 'Verified' : 'Not verified', target: 'Verified (18+)' },
        { label: 'Verified payout account', met: input.hasVerifiedPayoutAccount, current: input.hasVerifiedPayoutAccount ? 'Verified' : 'Required at eligibility', target: 'Verified' },
      ],
    },
  ];
}

export interface UnifiedMonetizationSummary {
  ok: boolean;
  authoritative: boolean;
  source: 'supabase' | 'migration_pending' | 'unauthenticated' | 'unreachable';
  livePaymentsEnabled: boolean;
  livePayoutsEnabled: boolean;
  platformFeeRate: number;
  layers: {
    coins: {
      balance: number;
      lifetimePurchased: number;
      lifetimeSpent: number;
      withdrawable: false;
      transferable: false;
      cryptoConvertible: false;
    };
    earnings: {
      currency: string;
      pendingCents: number;
      availableCents: number;
      lifetimeGrossCents: number;
      lifetimePlatformFeeCents: number;
      lifetimeProviderFeeCents: number;
      lifetimeNetCents: number;
    };
    enrollments: Array<{
      program_code: MonetizationProgramCode;
      status: ProgramEnrollmentStatus;
      eligible_at?: string | null;
      joined_at?: string | null;
      status_reason?: string | null;
    }>;
    payoutAccounts: Array<{
      id: string;
      country_code: string;
      currency: string;
      provider_key: PayoutProviderKey;
      destination_masked: string;
      account_holder_name: string;
      verification_status: PayoutVerificationStatus;
      kyc_provider?: string | null;
      is_default?: boolean;
      connection_fee_cents: number;
    }>;
  };
}

/** Fetches server-authoritative 4-layer balances/enrollments (NEVER falls back to fabricated localStorage totals). */
export async function fetchUnifiedMonetizationSummary(
  accessToken?: string | null,
): Promise<UnifiedMonetizationSummary> {
  const fallback: UnifiedMonetizationSummary = {
    ok: true,
    authoritative: false,
    source: accessToken ? 'unreachable' : 'unauthenticated',
    livePaymentsEnabled: false,
    livePayoutsEnabled: false,
    platformFeeRate: PLATFORM_SERVICE_FEE_RATE,
    layers: {
      coins: {
        balance: 0,
        lifetimePurchased: 0,
        lifetimeSpent: 0,
        withdrawable: false,
        transferable: false,
        cryptoConvertible: false,
      },
      earnings: {
        currency: 'USD',
        pendingCents: 0,
        availableCents: 0,
        lifetimeGrossCents: 0,
        lifetimePlatformFeeCents: 0,
        lifetimeProviderFeeCents: 0,
        lifetimeNetCents: 0,
      },
      enrollments: [],
      payoutAccounts: [],
    },
  };
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    const res = await fetch('/api/monetization/summary', { headers });
    if (!res.ok) return fallback;
    return (await res.json()) as UnifiedMonetizationSummary;
  } catch {
    return fallback;
  }
}

export async function fetchPayoutProvidersByCountry(countryCode: string): Promise<{
  source: string;
  items: CountryProviderRule[];
}> {
  const code = (countryCode || '').trim().toUpperCase();
  const localDefaults = getProvidersForCountry(code, false);
  try {
    const res = await fetch(`/api/payouts/providers?country=${encodeURIComponent(code)}`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return { source: 'defaults_disabled', items: localDefaults };
    const data = (await res.json()) as {
      source?: string;
      items?: Array<{
        country_code: string;
        provider_key: PayoutProviderKey;
        display_name: string;
        currency: string;
        enabled: boolean;
        kyc_required: boolean;
        legal_entity_approved: boolean;
        min_payout_cents: number;
        provider_fee_note: string;
        notes: string;
      }>;
    };
    if (Array.isArray(data.items) && data.items.length > 0) {
      const countryName =
        SUPPORTED_COUNTRIES.find((c) => c.code === code)?.name ?? code;
      return {
        source: data.source ?? 'supabase',
        items: data.items
          .filter((r) => r.provider_key !== 'crypto_binance_pay')
          .map((r) => ({
            countryCode: r.country_code,
            countryName,
            providerKey: r.provider_key,
            displayName: r.display_name,
            currency: r.currency,
            enabled: Boolean(r.enabled),
            kycRequired: Boolean(r.kyc_required),
            legalEntityApproved: Boolean(r.legal_entity_approved),
            minPayoutCents: Number(r.min_payout_cents ?? 1000),
            providerFeeNote: r.provider_fee_note ?? '',
            notes: r.notes ?? '',
          })),
      };
    }
    return { source: data.source ?? 'defaults_disabled', items: localDefaults };
  } catch {
    return { source: 'defaults_disabled', items: localDefaults };
  }
}
