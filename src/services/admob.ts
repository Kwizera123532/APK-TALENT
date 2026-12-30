import { Capacitor } from '@capacitor/core';
import {
  AdMob,
  AdmobConsentStatus,
  RewardAdPluginEvents,
  type AdMobRewardItem,
} from '@capacitor-community/admob';
import admobConfig from '../../admob.config.json';

export type PremiumAdStatus = 'free' | 'premium' | 'unknown';

export interface AdRewardResult {
  ok: boolean;
  reward?: AdMobRewardItem;
  serverVerificationPending?: boolean;
  error?: string;
}

let initialized = false;
let consentAllowsAds = false;
let initializationPromise: Promise<boolean> | null = null;
let lastInterstitialShownAt = 0;
const INTERSTITIAL_COOLDOWN_STORAGE_KEY = 'tu_admob_interstitial_last_shown_at';

function readLastInterstitialShownAt(): number {
  try {
    const stored = Number(window.localStorage.getItem(INTERSTITIAL_COOLDOWN_STORAGE_KEY) ?? 0);
    return Number.isFinite(stored) ? Math.max(lastInterstitialShownAt, stored) : lastInterstitialShownAt;
  } catch {
    return lastInterstitialShownAt;
  }
}

function persistLastInterstitialShownAt(timestamp: number): void {
  lastInterstitialShownAt = timestamp;
  try {
    // This stores only an ad-frequency timestamp, never account, post, or wallet data.
    window.localStorage.setItem(INTERSTITIAL_COOLDOWN_STORAGE_KEY, String(timestamp));
  } catch {
    // In-memory cooldown remains active if persistent storage is unavailable.
  }
}

let interstitialInFlight = false;
let rewardedInFlight = false;

export function isAndroidAdMobPlatform(): boolean {
  return Capacitor.getPlatform() === 'android';
}

export function isAdMobTestMode(): boolean {
  return admobConfig.testMode;
}

export function isAdMobReady(): boolean {
  return isAndroidAdMobPlatform() && initialized && consentAllowsAds;
}

/**
 * UMP must be refreshed on every Android app launch. Capacitor AdMob 7.0.3
 * exposes the UMP consent status; ads are requested only for NOT_REQUIRED
 * or OBTAINED. REQUIRED/UNKNOWN states fail closed.
 */
export async function initializeAdMob(): Promise<boolean> {
  if (!isAndroidAdMobPlatform()) return false;
  if (initialized && consentAllowsAds) return true;
  if (initializationPromise) return initializationPromise;

  initializationPromise = (async () => {
    try {
      let consent = await AdMob.requestConsentInfo();
      if (
        consent.status === AdmobConsentStatus.REQUIRED &&
        consent.isConsentFormAvailable
      ) {
        consent = await AdMob.showConsentForm();
      }

      consentAllowsAds =
        consent.status === AdmobConsentStatus.NOT_REQUIRED ||
        consent.status === AdmobConsentStatus.OBTAINED;

      if (!consentAllowsAds) return false;

      await AdMob.initialize();
      initialized = true;
      return true;
    } catch {
      consentAllowsAds = false;
      initialized = false;
      return false;
    }
  })().finally(() => {
    initializationPromise = null;
  });

  return initializationPromise;
}

/**
 * Full-screen ads are only eligible for confirmed free accounts. Unknown
 * entitlement state fails closed so an active Premium user is never shown ads.
 */
export async function showInterstitialAd(options: {
  premiumStatus: PremiumAdStatus;
}): Promise<boolean> {
  if (
    options.premiumStatus !== 'free' ||
    !isAndroidAdMobPlatform() ||
    interstitialInFlight
  ) {
    return false;
  }

  const ready = await initializeAdMob();
  if (!ready) return false;

  const now = Date.now();
  const lastShownAt = readLastInterstitialShownAt();
  if (now - lastShownAt < admobConfig.interstitialCooldownMs) {
    return false;
  }

  interstitialInFlight = true;
  try {
    await AdMob.prepareInterstitial({
      adId: admobConfig.android.interstitialAdUnitId,
      isTesting: admobConfig.testMode,
    });
    await AdMob.showInterstitial();
    persistLastInterstitialShownAt(Date.now());
    return true;
  } catch {
    return false;
  } finally {
    interstitialInFlight = false;
  }
}

/**
 * The client reward event is only a UI signal. Coin credit must be performed
 * by the signed Google SSV callback on the server, never by this client event.
 * onRewardEarned may refresh the wallet / show a pending-verification message.
 */
export async function showRewardedAd(options: {
  userId: string;
  premiumStatus: PremiumAdStatus;
  onRewardEarned: (reward: AdMobRewardItem) => Promise<void> | void;
}): Promise<AdRewardResult> {
  if (
    options.premiumStatus !== 'free' ||
    !options.userId ||
    !isAndroidAdMobPlatform() ||
    rewardedInFlight
  ) {
    return { ok: false, error: 'Rewarded ads are unavailable for this account or platform.' };
  }

  const ready = await initializeAdMob();
  if (!ready) return { ok: false, error: 'Ad consent is not available yet.' };

  rewardedInFlight = true;
  let earnedReward: AdMobRewardItem | null = null;
  let rewardListener: { remove: () => Promise<void> } | null = null;

  try {
    rewardListener = await AdMob.addListener(
      RewardAdPluginEvents.Rewarded,
      (reward) => {
        if (!earnedReward) earnedReward = reward;
      },
    );

    await AdMob.prepareRewardVideoAd({
      adId: admobConfig.android.rewardedAdUnitId,
      isTesting: admobConfig.testMode,
      ssv: { userId: options.userId },
    });
    await AdMob.showRewardVideoAd();

    if (!earnedReward) {
      return {
        ok: false,
        error: 'Google did not send the rewarded callback. No coins were credited.',
      };
    }

    await options.onRewardEarned(earnedReward);
    return {
      ok: true,
      reward: earnedReward,
      serverVerificationPending: true,
    };
  } catch {
    return { ok: false, error: 'The rewarded ad could not be completed. No coins were credited.' };
  } finally {
    if (rewardListener) {
      try {
        await rewardListener.remove();
      } catch {
        // Listener cleanup must not turn a completed reward into a duplicate attempt.
      }
    }
    rewardedInFlight = false;
  }
}

/**
 * Capacitor AdMob 7.0.3 does not include the NativeAdFeed API. This reserves
 * the requested native-feed placement every 8 organic videos on Android.
 * It is a placeholder only, not a paid impression, until a Capacitor-compatible
 * native-feed plugin version is adopted.
 */
export function shouldShowNativeFeedAdPlaceholder(
  organicVideoCount: number,
  premiumStatus: PremiumAdStatus,
): boolean {
  return (
    isAdMobReady() &&
    premiumStatus === 'free' &&
    organicVideoCount > 0 &&
    organicVideoCount % admobConfig.nativeFeedInterval === 0
  );
}
