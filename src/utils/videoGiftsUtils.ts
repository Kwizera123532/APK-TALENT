import {
  PLATFORM_FEE_RATE,
  type BillingChannel,
  type FollowerMilestoneConfig,
  type NotificationType,
  type UserNotificationPreferences,
  type VideoGiftCatalogItem,
} from '../types/talent';

export const VIDEO_GIFT_MIN_FOLLOWERS = 1_000;
export const PARTNER_PROGRAM_MIN_FOLLOWERS = 10_000;

export const DEFAULT_FOLLOWER_MILESTONES: ReadonlyArray<FollowerMilestoneConfig> = [
  { threshold: 100, label: '100 Followers', unlocksVideoGifts: false, active: true, sortOrder: 1 },
  { threshold: 500, label: '500 Followers', unlocksVideoGifts: false, active: true, sortOrder: 2 },
  { threshold: 1_000, label: '1,000 Followers — Video Gifts Unlocked', unlocksVideoGifts: true, active: true, sortOrder: 3 },
  { threshold: 5_000, label: '5,000 Followers', unlocksVideoGifts: false, active: true, sortOrder: 4 },
  { threshold: 10_000, label: '10,000 Followers', unlocksVideoGifts: false, active: true, sortOrder: 5 },
];

export const DEFAULT_NOTIFICATION_PREFS: UserNotificationPreferences = {
  followEnabled: true,
  newPostEnabled: true,
  milestoneEnabled: true,
  giftEnabled: true,
  pushEnabled: true,
  updatedAt: 0,
};

export interface GiftEligibilityStatus {
  authoritativeFollowers: number;
  thresholdRequired: number;
  eligible: boolean;
  remainingFollowers: number;
  progressPercent: number;
  partnerMinFollowers: number;
  suspendedOverride: boolean;
}

export function evaluateGiftEligibility(
  followersCount: number,
  options?: {
    thresholdRequired?: number;
    suspendedOverride?: boolean;
  },
): GiftEligibilityStatus {
  const safeCount = Math.max(0, Math.floor(Number.isFinite(followersCount) ? followersCount : 0));
  const threshold = Math.max(1, Math.floor(options?.thresholdRequired ?? VIDEO_GIFT_MIN_FOLLOWERS));
  const suspendedOverride = Boolean(options?.suspendedOverride);
  const eligible = safeCount >= threshold && !suspendedOverride;
  const remainingFollowers = Math.max(0, threshold - safeCount);
  const progressPercent = Math.min(100, Math.round((safeCount / threshold) * 1000) / 10);
  return {
    authoritativeFollowers: safeCount,
    thresholdRequired: threshold,
    eligible,
    remainingFollowers,
    progressPercent,
    partnerMinFollowers: PARTNER_PROGRAM_MIN_FOLLOWERS,
    suspendedOverride,
  };
}

export interface GiftFinancialBreakdown {
  grossCents: number;
  providerFeeCents: number;
  platformFeeCents: number;
  creatorNetCents: number;
  platformFeeRate: number;
}

export function computeGiftFinancialBreakdown(
  grossCents: number,
  providerFeeCents = 0,
): GiftFinancialBreakdown {
  const safeGross = Math.max(0, Math.round(Number.isFinite(grossCents) ? grossCents : 0));
  const safeProviderFee = Math.max(0, Math.round(Number.isFinite(providerFeeCents) ? providerFeeCents : 0));
  const platformFeeCents = Math.round(safeGross * PLATFORM_FEE_RATE);
  const creatorNetCents = Math.max(0, safeGross - platformFeeCents - safeProviderFee);
  return {
    grossCents: safeGross,
    providerFeeCents: safeProviderFee,
    platformFeeCents,
    creatorNetCents,
    platformFeeRate: PLATFORM_FEE_RATE,
  };
}

export function formatMoneyCents(cents: number, currency = 'USD'): string {
  const safe = Number.isFinite(cents) ? cents / 100 : 0;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency.toUpperCase(),
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(safe);
  } catch {
    return `${currency.toUpperCase()} ${safe.toFixed(2)}`;
  }
}

export function detectNewMilestones(
  followersCount: number,
  milestones: ReadonlyArray<FollowerMilestoneConfig>,
  alreadyAchievedThresholds: ReadonlyArray<number>,
): FollowerMilestoneConfig[] {
  const achievedSet = new Set(alreadyAchievedThresholds);
  return [...milestones]
    .filter((m) => m.active && followersCount >= m.threshold && !achievedSet.has(m.threshold))
    .sort((a, b) => a.threshold - b.threshold);
}

export function detectDistributionChannel(userAgent?: string, explicitOverride?: string): BillingChannel {
  const override = (explicitOverride ?? '').trim().toLowerCase();
  if (override === 'google_play' || override === 'android_direct' || override === 'ios_appstore' || override === 'web') {
    return override;
  }
  const ua = (userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '')).toLowerCase();
  if (ua.includes('tu-google-play')) return 'google_play';
  if (ua.includes('tu-android-direct')) return 'android_direct';
  if (ua.includes('tu-ios-appstore')) return 'ios_appstore';
  return 'web';
}

export function checkBillingCompliance(channel: BillingChannel): {
  allowedExternalPayPal: boolean;
  code: 'OK' | 'STORE_BILLING_REQUIRED';
  message: string;
} {
  if (channel === 'google_play') {
    return {
      allowedExternalPayPal: false,
      code: 'STORE_BILLING_REQUIRED',
      message:
        'Digital video gifts on Google Play builds must be purchased through Google Play Billing to comply with store rules.',
    };
  }
  return {
    allowedExternalPayPal: true,
    code: 'OK',
    message: 'External PayPal merchant checkout is permitted on this channel.',
  };
}

export function formatGiftDeepLink(postId: string): string {
  return `/?tab=home&post=${encodeURIComponent(postId)}`;
}

export function formatProfileDeepLink(userId: string): string {
  return `/?tab=profile&creator=${encodeURIComponent(userId)}`;
}

export function shouldDeliverNotification(
  type: NotificationType,
  prefs: Partial<UserNotificationPreferences> | undefined,
  options: {
    channel: 'in_app' | 'push';
    isBlocked?: boolean;
  },
): { allowed: boolean; reason: 'OK' | 'SKIPPED_BLOCKED' | 'SKIPPED_PREF' } {
  if (options.isBlocked) {
    return { allowed: false, reason: 'SKIPPED_BLOCKED' };
  }
  const resolved = { ...DEFAULT_NOTIFICATION_PREFS, ...prefs };
  if (options.channel === 'push' && !resolved.pushEnabled) {
    return { allowed: false, reason: 'SKIPPED_PREF' };
  }
  if (type === 'FOLLOW' && !resolved.followEnabled) return { allowed: false, reason: 'SKIPPED_PREF' };
  if (type === 'NEW_POST' && !resolved.newPostEnabled) return { allowed: false, reason: 'SKIPPED_PREF' };
  if (type === 'MILESTONE' && !resolved.milestoneEnabled) return { allowed: false, reason: 'SKIPPED_PREF' };
  if (type === 'GIFT' && !resolved.giftEnabled) return { allowed: false, reason: 'SKIPPED_PREF' };
  return { allowed: true, reason: 'OK' };
}

export function validateGiftCatalogInput(input: {
  id?: string;
  name?: string;
  description?: string;
  imageUrl?: string | null;
  iconKey?: string;
  animationType?: VideoGiftCatalogItem['animationType'];
  priceCents?: number;
  currency?: string;
  active?: boolean;
  sortOrder?: number;
}): { valid: true; normalized: VideoGiftCatalogItem } | { valid: false; error: string } {
  const id = String(input.id ?? '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  if (id.length < 2 || id.length > 64) {
    return { valid: false, error: 'Gift ID must be 2–64 alphanumeric characters.' };
  }
  const name = String(input.name ?? '').trim();
  if (name.length < 1 || name.length > 80) {
    return { valid: false, error: 'Gift name is required (max 80 characters).' };
  }
  const priceCents = Math.round(Number(input.priceCents ?? NaN));
  if (!Number.isFinite(priceCents) || priceCents < 50 || priceCents > 1_000_000) {
    return { valid: false, error: 'Gift price must be explicitly set between $0.50 and $10,000.00.' };
  }
  const currency = String(input.currency ?? 'USD').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) {
    return { valid: false, error: 'Currency must be a valid 3-letter ISO code (e.g. USD).' };
  }
  let safeImageUrl: string | null = null;
  if (input.imageUrl && input.imageUrl.trim()) {
    try {
      const parsed = new URL(input.imageUrl.trim());
      if (parsed.protocol !== 'https:') {
        return { valid: false, error: 'Gift image URL must use https://.' };
      }
      safeImageUrl = parsed.toString();
    } catch {
      return { valid: false, error: 'Gift image URL is invalid.' };
    }
  }
  const allowedAnims: ReadonlyArray<VideoGiftCatalogItem['animationType']> = [
    'pulse',
    'float',
    'burst',
    'spark',
    'none',
  ];
  const anim = input.animationType && allowedAnims.includes(input.animationType)
    ? input.animationType
    : 'pulse';

  return {
    valid: true,
    normalized: {
      id,
      name,
      description: String(input.description ?? '').trim().slice(0, 240),
      imageUrl: safeImageUrl,
      iconKey: String(input.iconKey ?? 'gift').trim().slice(0, 40) || 'gift',
      animationType: anim,
      priceCents,
      currency,
      active: Boolean(input.active),
      sortOrder: Math.max(0, Math.round(Number(input.sortOrder ?? 0))),
      updatedAt: Date.now(),
    },
  };
}
