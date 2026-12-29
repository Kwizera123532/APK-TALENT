import { describe, expect, it } from 'bun:test';
import {
  AD_PROVIDER_SDK_MATRIX,
  DEFAULT_GLOBAL_AD_CONFIG,
  buildFeedWithAdSlots,
  classifyAdImpression,
  computeVerifiedAdRevenueAllocation,
  filterEligibleAdCreatives,
  type SponsoredAdCreative,
} from '../utils/globalAdsEngine';

interface MinimalBunRuntime {
  file(url: URL): { text(): Promise<string> };
}

async function readProjectFile(relPath: string): Promise<string> {
  const bunRuntime = (globalThis as unknown as { Bun: MinimalBunRuntime }).Bun;
  return bunRuntime.file(new URL(`../../${relPath}`, import.meta.url)).text();
}

const SAMPLE_CREATIVES: SponsoredAdCreative[] = [
  {
    id: 'ad_contextual_1',
    providerKey: 'direct_approved',
    advertiserName: 'Acme Talent Gear',
    advertiserDomain: 'example.com',
    title: 'Creator Studio Mic',
    caption: 'Record clean audio on mobile.',
    mediaUrl: 'https://cdn.example.com/ad1.mp4',
    ctaLabel: 'Learn More',
    ctaUrl: 'https://example.com/mic',
    category: 'gear',
    minAge: 13,
    targetCountries: [],
    excludedCountries: [],
    allowsContextual: true,
    reviewStatus: 'APPROVED',
  },
  {
    id: 'ad_personalized_only',
    providerKey: 'direct_approved',
    advertiserName: 'Beta Sports',
    advertiserDomain: 'beta.example.com',
    title: 'Pro Training Shoes',
    caption: 'Personalized offer.',
    mediaUrl: 'https://cdn.example.com/ad2.mp4',
    ctaLabel: 'Shop',
    ctaUrl: 'https://beta.example.com',
    category: 'apparel',
    minAge: 18,
    targetCountries: ['US', 'KE'],
    excludedCountries: [],
    allowsContextual: false,
    reviewStatus: 'APPROVED',
  },
  {
    id: 'ad_blocked_cat',
    providerKey: 'direct_approved',
    advertiserName: 'Blocked Co',
    advertiserDomain: 'bad.example.com',
    title: 'Blocked Offer',
    caption: 'Should never appear.',
    mediaUrl: 'https://cdn.example.com/ad3.mp4',
    ctaLabel: 'Visit',
    ctaUrl: 'https://bad.example.com',
    category: 'scams',
    minAge: 13,
    targetCountries: [],
    excludedCountries: [],
    allowsContextual: true,
    reviewStatus: 'APPROVED',
  },
];

function makePosts(count: number) {
  return Array.from({ length: count }, (_, idx) => ({ id: `post_${idx + 1}` }));
}

describe('TALENT UNBOUND Global In-Feed Ads', () => {
  it('ACCEPTANCE: zero-follower guest with no monetization enrollment receives eligible ads every 6–8 videos', () => {
    const posts = makePosts(20);
    const feed = buildFeedWithAdSlots(
      posts,
      SAMPLE_CREATIVES,
      { viewerCountry: 'KE', viewerAge: 18, personalizedConsent: false },
      { ...DEFAULT_GLOBAL_AD_CONFIG, minRepeatCooldownSlots: 1 },
    );

    const ads = feed.filter((item) => item.kind === 'ad');
    expect(ads.length > 0).toBe(true);
    // First ad appears strictly after 6 organic posts
    expect(feed[6]?.kind).toBe('ad');
    // Declined personalization -> strictly contextual mode
    expect(ads.every((a) => a.kind === 'ad' && a.consentMode === 'CONTEXTUAL')).toBe(true);
  });

  it('returns organic videos ONLY with zero fake ads when no approved creatives exist', () => {
    const posts = makePosts(16);
    const feed = buildFeedWithAdSlots(posts, [], {
      viewerCountry: 'KE',
      viewerAge: 21,
      personalizedConsent: true,
    });
    expect(feed.length).toBe(16);
    expect(feed.every((item) => item.kind === 'post')).toBe(true);
  });

  it('NEVER serves personalized-only or blocked-category ads without consent or policy compliance', () => {
    const contextual = filterEligibleAdCreatives(
      SAMPLE_CREATIVES,
      { viewerCountry: 'KE', viewerAge: 21, personalizedConsent: false },
      DEFAULT_GLOBAL_AD_CONFIG,
    );
    expect(contextual.consentMode).toBe('CONTEXTUAL');
    expect(contextual.eligible.map((c) => c.id).join(',')).toBe('ad_contextual_1');

    // Underage viewer blocked from minAge 18 ad even with personalization consent
    const teen = filterEligibleAdCreatives(
      SAMPLE_CREATIVES,
      { viewerCountry: 'KE', viewerAge: 15, personalizedConsent: true },
      DEFAULT_GLOBAL_AD_CONFIG,
    );
    expect(teen.eligible.some((c) => c.id === 'ad_personalized_only')).toBe(false);
    expect(teen.eligible.some((c) => c.id === 'ad_blocked_cat')).toBe(false);
  });

  it('enforces 3-gate verified revenue attribution (never 50/50 for mere adjacency)', () => {
    // Unverified provider revenue -> $0.00 everywhere
    const unverified = computeVerifiedAdRevenueAllocation({
      verifiedProviderRevenue: false,
      providerAttributionVerified: true,
      creatorEnrolledApproved: true,
      grossCents: 1000,
    });
    expect(unverified.entryType).toBe('NONE');
    expect(unverified.platformRetainedCents).toBe(0);
    expect(unverified.creatorShareCents).toBe(0);

    // Verified revenue, NO verified provider attribution (mere adjacency!) -> 100% platform, $0 creator
    const adjacencyOnly = computeVerifiedAdRevenueAllocation({
      verifiedProviderRevenue: true,
      providerAttributionVerified: false,
      creatorEnrolledApproved: true,
      grossCents: 1000,
    });
    expect(adjacencyOnly.entryType).toBe('PLATFORM_ONLY_REVENUE');
    expect(adjacencyOnly.platformRetainedCents).toBe(1000);
    expect(adjacencyOnly.creatorShareCents).toBe(0);

    // Verified revenue + attribution, NON-enrolled creator -> 100% platform, $0 creator
    const nonEnrolled = computeVerifiedAdRevenueAllocation({
      verifiedProviderRevenue: true,
      providerAttributionVerified: true,
      creatorEnrolledApproved: false,
      grossCents: 1000,
    });
    expect(nonEnrolled.entryType).toBe('PLATFORM_ONLY_REVENUE');
    expect(nonEnrolled.platformRetainedCents).toBe(1000);
    expect(nonEnrolled.creatorShareCents).toBe(0);

    // All 3 gates verified -> 50/50 split target
    const eligible = computeVerifiedAdRevenueAllocation({
      verifiedProviderRevenue: true,
      providerAttributionVerified: true,
      creatorEnrolledApproved: true,
      grossCents: 1000,
    });
    expect(eligible.entryType).toBe('PLATFORM_SHARE_50');
    expect(eligible.platformRetainedCents).toBe(500);
    expect(eligible.creatorShareCents).toBe(500);
  });

  it('produces zero revenue for bot, duplicate, short, and policy-invalid impressions', () => {
    expect(classifyAdImpression({ watchDurationMs: 5000, isBot: true }).classification).toBe('INVALID_BOT');
    expect(classifyAdImpression({ watchDurationMs: 5000, isBot: true }).revenueMicros).toBe(0);
    expect(classifyAdImpression({ watchDurationMs: 5000, isDuplicate: true }).classification).toBe('INVALID_DUPLICATE');
    expect(classifyAdImpression({ watchDurationMs: 800 }).classification).toBe('INVALID_SHORT');
    expect(classifyAdImpression({ watchDurationMs: 3000, violatesPolicy: true }).classification).toBe('INVALID_POLICY');
    expect(classifyAdImpression({ watchDurationMs: 3500 }).revenueMicros).toBe(0);
  });

  it('reports honest NOT_INTEGRATED status for all external ad SDKs and safe default config flags', () => {
    expect(DEFAULT_GLOBAL_AD_CONFIG.globalAdsEnabled).toBe(true);
    expect(DEFAULT_GLOBAL_AD_CONFIG.liveAdNetworkEnabled).toBe(false);
    expect(DEFAULT_GLOBAL_AD_CONFIG.adIntervalMin).toBe(6);
    expect(DEFAULT_GLOBAL_AD_CONFIG.adIntervalMax).toBe(8);
    expect(AD_PROVIDER_SDK_MATRIX.every((p) => p.integrationStatus === 'NOT_INTEGRATED')).toBe(true);
  });

  it('Migration 009 is additive, keeps live_ad_network_enabled false, and locks RPCs to service_role', async () => {
    const sql = await readProjectFile('supabase/migrations/20261229030000_tu_global_ads.sql');
    expect(sql.toUpperCase().includes('DROP TABLE')).toBe(false);
    expect(sql.includes('global_ads_enabled boolean NOT NULL DEFAULT true')).toBe(true);
    expect(sql.includes('live_ad_network_enabled boolean NOT NULL DEFAULT false')).toBe(true);
    expect(sql.includes('tu_platform_ad_revenue_ledger')).toBe(true);
    expect(sql.includes('tu_prevent_ad_ledger_mutation')).toBe(true);
    expect(sql.includes('FROM public, anon, authenticated')).toBe(true);
    expect(sql.includes('TO service_role')).toBe(true);
    expect(sql.includes('ENABLE ROW LEVEL SECURITY')).toBe(true);
  });
});
