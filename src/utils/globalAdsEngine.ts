/**
 * TALENT UNBOUND — Global In-Feed Sponsored Video Advertising Engine
 *
 * Strictly independent of Creator Monetization enrollment (Gifts, Partner,
 * Premium, etc.). Every eligible viewer — including guests, brand-new users
 * with zero followers, and non-enrolled creators — can receive eligible
 * Sponsored Video Ads when approved creatives or a connected provider exist.
 *
 * Revenue Attribution Rules (Mandatory):
 *   - ZERO fake impressions, revenue, or balances.
 *   - NEVER allocate 50/50 merely because an ad appears adjacent to a creator's video.
 *   - Creator ad-revenue sharing (50/50 target) requires ALL THREE:
 *       1. Verified provider revenue (verifiedProviderRevenue === true)
 *       2. Documented provider attribution (providerAttributionVerified === true)
 *       3. Active approved creator enrollment in ADS or PARTNER program
 *   - Otherwise, creator earnings remain $0.00 and platform revenue stays separate.
 *   - Existing 15% creator withdrawal service fee remains completely separate.
 */

export type AdConsentMode = 'PERSONALIZED' | 'CONTEXTUAL';

export type AdProviderKey =
  | 'direct_approved'
  | 'google_ima_html5'
  | 'google_admob_native'
  | 'applovin_max';

export type AdImpressionClassification =
  | 'VALID'
  | 'INVALID_BOT'
  | 'INVALID_DUPLICATE'
  | 'INVALID_SHORT'
  | 'INVALID_NO_CONSENT'
  | 'INVALID_POLICY';

export interface GlobalAdConfig {
  globalAdsEnabled: boolean;
  liveAdNetworkEnabled: boolean;
  adIntervalMin: number;
  adIntervalMax: number;
  maxAdsPerSession: number;
  minRepeatCooldownSlots: number;
  minViewableMs: number;
  creatorShareRate: number;
  requireProviderAttribution: true;
  requireContextualOnlyWithoutConsent: boolean;
  blockedCategories: string[];
}

export const DEFAULT_GLOBAL_AD_CONFIG: GlobalAdConfig = {
  globalAdsEnabled: true,
  liveAdNetworkEnabled: false,
  adIntervalMin: 6,
  adIntervalMax: 8,
  maxAdsPerSession: 10,
  minRepeatCooldownSlots: 4,
  minViewableMs: 2000,
  creatorShareRate: 0.5,
  requireProviderAttribution: true,
  requireContextualOnlyWithoutConsent: true,
  blockedCategories: [
    'gambling_unlicensed',
    'adult_explicit',
    'illegal_goods',
    'malware',
    'scams',
  ],
};

export interface SponsoredAdCreative {
  id: string;
  providerKey: AdProviderKey;
  advertiserName: string;
  advertiserDomain: string;
  title: string;
  caption: string;
  mediaUrl: string;
  thumbnailUrl?: string | null;
  ctaLabel: string;
  ctaUrl: string;
  category: string;
  minAge: number;
  targetCountries: string[];
  excludedCountries: string[];
  allowsContextual: boolean;
  reviewStatus: 'PENDING' | 'APPROVED' | 'REJECTED' | 'PAUSED';
}

export interface ViewerAdContext {
  viewerCountry: string;
  viewerAge: number;
  personalizedConsent: boolean;
  hiddenCreativeIds?: string[];
  isBot?: boolean;
}

export type FeedItem<TPost> =
  | { kind: 'post'; key: string; post: TPost }
  | { kind: 'ad'; key: string; slotIndex: number; creative: SponsoredAdCreative; consentMode: AdConsentMode };

export interface AdRevenueAllocationInput {
  verifiedProviderRevenue: boolean;
  providerAttributionVerified: boolean;
  creatorEnrolledApproved: boolean;
  grossCents: number;
  creatorShareRate?: number;
}

export interface AdRevenueAllocationResult {
  entryType: 'NONE' | 'PLATFORM_ONLY_REVENUE' | 'PLATFORM_SHARE_50';
  grossCents: number;
  platformRetainedCents: number;
  creatorShareCents: number;
}

/**
 * Exact 3-gate ad revenue attribution calculator.
 * Never allocates 50/50 for mere feed adjacency or unverified revenue.
 */
export function computeVerifiedAdRevenueAllocation(
  input: AdRevenueAllocationInput,
): AdRevenueAllocationResult {
  const safeGross = Math.max(0, Math.round(Number.isFinite(input.grossCents) ? input.grossCents : 0));
  if (!input.verifiedProviderRevenue || safeGross <= 0) {
    return {
      entryType: 'NONE',
      grossCents: 0,
      platformRetainedCents: 0,
      creatorShareCents: 0,
    };
  }
  const rate =
    typeof input.creatorShareRate === 'number' && Number.isFinite(input.creatorShareRate)
      ? Math.max(0, Math.min(0.8, input.creatorShareRate))
      : 0.5;

  if (input.providerAttributionVerified && input.creatorEnrolledApproved) {
    const creatorShareCents = Math.round(safeGross * rate);
    const platformRetainedCents = Math.max(0, safeGross - creatorShareCents);
    return {
      entryType: 'PLATFORM_SHARE_50',
      grossCents: safeGross,
      platformRetainedCents,
      creatorShareCents,
    };
  }

  return {
    entryType: 'PLATFORM_ONLY_REVENUE',
    grossCents: safeGross,
    platformRetainedCents: safeGross,
    creatorShareCents: 0,
  };
}

export function resolveEffectiveConsentMode(
  personalizedConsent: boolean,
  config: GlobalAdConfig,
): AdConsentMode {
  if (personalizedConsent) return 'PERSONALIZED';
  if (config.requireContextualOnlyWithoutConsent) return 'CONTEXTUAL';
  return 'CONTEXTUAL';
}

export function filterEligibleAdCreatives(
  creatives: ReadonlyArray<SponsoredAdCreative>,
  viewer: ViewerAdContext,
  config: GlobalAdConfig,
): { consentMode: AdConsentMode; eligible: SponsoredAdCreative[] } {
  const consentMode = resolveEffectiveConsentMode(viewer.personalizedConsent, config);
  if (!config.globalAdsEnabled || viewer.isBot) {
    return { consentMode, eligible: [] };
  }

  const country = (viewer.viewerCountry || 'ZZ').trim().toUpperCase();
  const age = Number.isFinite(viewer.viewerAge) ? viewer.viewerAge : 13;
  const blockedCats = new Set(config.blockedCategories.map((c) => c.toLowerCase()));
  const hidden = new Set(viewer.hiddenCreativeIds ?? []);

  const eligible = creatives.filter((c) => {
    if (c.reviewStatus !== 'APPROVED') return false;
    if (hidden.has(c.id)) return false;
    if (!c.mediaUrl.startsWith('https://') || !c.ctaUrl.startsWith('https://')) return false;
    if (blockedCats.has(c.category.toLowerCase())) return false;
    if (age < c.minAge) return false;
    if (consentMode === 'CONTEXTUAL' && !c.allowsContextual) return false;
    if (c.excludedCountries.includes(country)) return false;
    if (c.targetCountries.length > 0 && !c.targetCountries.includes(country)) return false;
    return true;
  });

  return { consentMode, eligible };
}

/**
 * Interleaves eligible native Sponsored Video Ad slots every 6–8 organic videos
 * (configurable by Super Admin) with session cap & creative repetition cooldown.
 * Works identically for guests, zero-follower users, and non-enrolled creators.
 * If zero approved creatives exist, returns organic videos ONLY with zero fake ads.
 */
export function buildFeedWithAdSlots<TPost extends { id: string }>(
  organicPosts: ReadonlyArray<TPost>,
  creatives: ReadonlyArray<SponsoredAdCreative>,
  viewer: ViewerAdContext,
  config: GlobalAdConfig = DEFAULT_GLOBAL_AD_CONFIG,
): FeedItem<TPost>[] {
  const { consentMode, eligible } = filterEligibleAdCreatives(creatives, viewer, config);
  if (!config.globalAdsEnabled || eligible.length === 0 || organicPosts.length === 0) {
    return organicPosts.map((post) => ({ kind: 'post', key: `post:${post.id}`, post }));
  }

  const minGap = Math.max(3, Math.floor(config.adIntervalMin));
  const maxGap = Math.max(minGap, Math.floor(config.adIntervalMax));
  const maxPerSession = Math.max(1, Math.floor(config.maxAdsPerSession));
  const cooldown = Math.max(1, Math.floor(config.minRepeatCooldownSlots));

  const output: FeedItem<TPost>[] = [];
  const lastShownAtSlot = new Map<string, number>();
  let organicSinceLastAd = 0;
  let adSlotsInserted = 0;
  let roundRobinCursor = 0;

  const nextInterval = (slotIdx: number): number => {
    if (maxGap === minGap) return minGap;
    return minGap + (slotIdx % (maxGap - minGap + 1));
  };

  for (let i = 0; i < organicPosts.length; i += 1) {
    const post = organicPosts[i];
    output.push({ kind: 'post', key: `post:${post.id}`, post });
    organicSinceLastAd += 1;

    const targetGap = nextInterval(adSlotsInserted);
    if (
      adSlotsInserted < maxPerSession &&
      organicSinceLastAd >= targetGap &&
      i < organicPosts.length - 1
    ) {
      let chosen: SponsoredAdCreative | null = null;
      for (let attempt = 0; attempt < eligible.length; attempt += 1) {
        const candidate = eligible[(roundRobinCursor + attempt) % eligible.length];
        const prevSlot = lastShownAtSlot.get(candidate.id);
        if (prevSlot === undefined || adSlotsInserted - prevSlot >= cooldown) {
          chosen = candidate;
          roundRobinCursor = (roundRobinCursor + attempt + 1) % eligible.length;
          break;
        }
      }
      if (!chosen) {
        // Respect repetition cooldown if single creative pool is exhausted
        chosen = eligible.length >= cooldown ? eligible[roundRobinCursor % eligible.length] : null;
        if (chosen) roundRobinCursor = (roundRobinCursor + 1) % eligible.length;
      }

      if (chosen) {
        output.push({
          kind: 'ad',
          key: `ad:${adSlotsInserted}:${chosen.id}`,
          slotIndex: adSlotsInserted,
          creative: chosen,
          consentMode,
        });
        lastShownAtSlot.set(chosen.id, adSlotsInserted);
        adSlotsInserted += 1;
        organicSinceLastAd = 0;
      }
    }
  }

  return output;
}

export function classifyAdImpression(params: {
  watchDurationMs: number;
  minViewableMs?: number;
  isBot?: boolean;
  isDuplicate?: boolean;
  violatesPolicy?: boolean;
}): { classification: AdImpressionClassification; fraudScore: number; revenueMicros: 0 } {
  const minMs = params.minViewableMs ?? DEFAULT_GLOBAL_AD_CONFIG.minViewableMs;
  if (params.isBot) return { classification: 'INVALID_BOT', fraudScore: 95, revenueMicros: 0 };
  if (params.violatesPolicy) return { classification: 'INVALID_POLICY', fraudScore: 80, revenueMicros: 0 };
  if (params.isDuplicate) return { classification: 'INVALID_DUPLICATE', fraudScore: 55, revenueMicros: 0 };
  if (!Number.isFinite(params.watchDurationMs) || params.watchDurationMs < minMs) {
    return { classification: 'INVALID_SHORT', fraudScore: 25, revenueMicros: 0 };
  }
  return { classification: 'VALID', fraudScore: 0, revenueMicros: 0 };
}

/** Honest ad-provider compatibility matrix matching the actual PWA codebase (no native Android Gradle dir). */
export const AD_PROVIDER_SDK_MATRIX: ReadonlyArray<{
  key: AdProviderKey;
  name: string;
  integrationStatus: 'NOT_INTEGRATED';
  pwaSupported: boolean;
  nativeAndroidRequired: boolean;
  sdkReference: string;
  approvalRequired: string;
}> = [
  {
    key: 'google_ima_html5',
    name: 'Google Ad Manager / IMA HTML5 Video SDK',
    integrationStatus: 'NOT_INTEGRATED',
    pwaSupported: true,
    nativeAndroidRequired: false,
    sdkReference: 'IMA HTML5 SDK (imasdk.googleapis.com/js/sdkloader/ima3.js)',
    approvalRequired: 'Google Ad Manager account approval + ads.txt + UMP/GDPR consent',
  },
  {
    key: 'google_admob_native',
    name: 'Google AdMob Native Video',
    integrationStatus: 'NOT_INTEGRATED',
    pwaSupported: false,
    nativeAndroidRequired: true,
    sdkReference: 'com.google.android.gms:play-services-ads (requires Capacitor/native Kotlin bridge)',
    approvalRequired: 'AdMob App ID + Play Store listing verification + app-ads.txt + UMP SDK',
  },
  {
    key: 'applovin_max',
    name: 'AppLovin MAX Mediation',
    integrationStatus: 'NOT_INTEGRATED',
    pwaSupported: false,
    nativeAndroidRequired: true,
    sdkReference: 'com.applovin:applovin-sdk (requires Capacitor/native Kotlin bridge)',
    approvalRequired: 'AppLovin account review + SDK key + app-ads.txt + CMP consent',
  },
  {
    key: 'direct_approved',
    name: 'Direct Approved Sponsored Video Creatives',
    integrationStatus: 'NOT_INTEGRATED',
    pwaSupported: true,
    nativeAndroidRequired: false,
    sdkReference: 'Internal Supabase/R2 HTTPS creative delivery (Migration 009)',
    approvalRequired: 'Super Admin creative review & brand-safety approval',
  },
];

export const AD_CONSENT_PREFERENCE_KEY = 'tu_ad_personalization_consent_v1';

export function readLocalAdConsentPreference(): boolean {
  try {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem(AD_CONSENT_PREFERENCE_KEY) === 'personalized';
  } catch {
    return false;
  }
}

export function writeLocalAdConsentPreference(personalized: boolean): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(
      AD_CONSENT_PREFERENCE_KEY,
      personalized ? 'personalized' : 'contextual',
    );
  } catch {
    // ignore storage errors
  }
}

export async function fetchGlobalAdDecision(params: {
  country?: string;
  viewerAge?: number;
  personalizedConsent: boolean;
}): Promise<{
  source: string;
  config: GlobalAdConfig;
  consentMode: AdConsentMode;
  creatives: SponsoredAdCreative[];
}> {
  try {
    const q = new URLSearchParams({
      country: params.country ?? 'ZZ',
      viewerAge: String(params.viewerAge ?? 13),
      consent: params.personalizedConsent ? 'personalized' : 'contextual',
    });
    const res = await fetch(`/api/ads/feed-slots?${q.toString()}`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return {
        source: 'unreachable',
        config: DEFAULT_GLOBAL_AD_CONFIG,
        consentMode: resolveEffectiveConsentMode(params.personalizedConsent, DEFAULT_GLOBAL_AD_CONFIG),
        creatives: [],
      };
    }
    const data = (await res.json()) as {
      source?: string;
      consentMode?: AdConsentMode;
      config?: Partial<GlobalAdConfig>;
      creatives?: Array<Record<string, unknown>>;
    };
    const mergedConfig: GlobalAdConfig = {
      ...DEFAULT_GLOBAL_AD_CONFIG,
      ...(data.config ?? {}),
      requireProviderAttribution: true,
    };
    const creatives: SponsoredAdCreative[] = Array.isArray(data.creatives)
      ? data.creatives.map((c) => ({
          id: String(c.id ?? ''),
          providerKey: (c.provider_key ?? 'direct_approved') as AdProviderKey,
          advertiserName: String(c.advertiser_name ?? 'Sponsor'),
          advertiserDomain: String(c.advertiser_domain ?? ''),
          title: String(c.title ?? ''),
          caption: String(c.caption ?? ''),
          mediaUrl: String(c.media_url ?? ''),
          thumbnailUrl: typeof c.thumbnail_url === 'string' ? c.thumbnail_url : null,
          ctaLabel: String(c.cta_label ?? 'Learn More'),
          ctaUrl: String(c.cta_url ?? ''),
          category: String(c.category ?? 'general'),
          minAge: Number(c.min_age ?? 13),
          targetCountries: Array.isArray(c.target_countries) ? c.target_countries.map(String) : [],
          excludedCountries: Array.isArray(c.excluded_countries) ? c.excluded_countries.map(String) : [],
          allowsContextual: Boolean(c.allows_contextual ?? true),
          reviewStatus: 'APPROVED',
        }))
      : [];

    return {
      source: data.source ?? 'supabase',
      config: mergedConfig,
      consentMode: data.consentMode ?? resolveEffectiveConsentMode(params.personalizedConsent, mergedConfig),
      creatives,
    };
  } catch {
    return {
      source: 'unreachable',
      config: DEFAULT_GLOBAL_AD_CONFIG,
      consentMode: resolveEffectiveConsentMode(params.personalizedConsent, DEFAULT_GLOBAL_AD_CONFIG),
      creatives: [],
    };
  }
}
