import { describe, expect, it } from 'bun:test';
import {
  addStoryData,
  bootstrapSession,
  buildUserDataExport,
  createInitialSeed,
  createPostData,
  markAllNotificationsReadData,
  recordWatchHistoryData,
  toggleDeactivateAccountData,
  toggleFavoritePostData,
  toggleMuteUserData,
} from '../data/store';
import { updatePrivacySettingsData } from '../data/storeSecurity';
import { computeRealStudioMetrics } from '../utils/studioMetrics';

const TEST_SESSION = {
  uid: 'usr_exp_01',
  email: 'creator@example.com',
  displayName: 'Test Creator',
  photoUrl: null,
};

function makeAuthedStore() {
  return bootstrapSession(createInitialSeed(), TEST_SESSION, false);
}

describe('Complete App Experience — real analytics, inbox, settings & export', () => {
  it('starts new accounts with zero unverified funds and no assumed trust or monetization', () => {
    const store = makeAuthedStore();
    const profile = store.profiles.find((item) => item.userId === TEST_SESSION.uid);
    const account = store.privateAccounts[TEST_SESSION.uid];

    expect(profile?.isAdultVerified).toBe(false);
    expect(profile?.verified).toBe(false);
    expect(profile?.monetized).toBe(false);
    expect(profile?.followersCount).toBe(0);
    expect(account?.walletBalanceUsd).toBe(0);
    expect(account?.adCreditUsd).toBe(0);
    expect(account?.totalEarningsUsd).toBe(0);
    expect(account?.birthYear).toBe(0);
  });

  it('clears stale browser-only financial balances when an existing user signs in again', () => {
    const initial = makeAuthedStore();
    const account = initial.privateAccounts[TEST_SESSION.uid]!;
    const profile = initial.profiles.find((item) => item.userId === TEST_SESSION.uid)!;
    const withStaleLocalFunds = {
      ...initial,
      profiles: initial.profiles.map((item) =>
        item.userId === TEST_SESSION.uid
          ? { ...item, isAdultVerified: true, monetized: true }
          : item,
      ),
      privateAccounts: {
        ...initial.privateAccounts,
        [TEST_SESSION.uid]: {
          ...account,
          walletBalanceUsd: 999,
          adCreditUsd: 500,
          totalEarningsUsd: 1200,
        },
      },
    };

    const refreshed = bootstrapSession(withStaleLocalFunds, TEST_SESSION, false);
    expect(refreshed.privateAccounts[TEST_SESSION.uid]?.walletBalanceUsd).toBe(0);
    expect(refreshed.privateAccounts[TEST_SESSION.uid]?.adCreditUsd).toBe(0);
    expect(refreshed.privateAccounts[TEST_SESSION.uid]?.totalEarningsUsd).toBe(0);
    expect(refreshed.profiles.find((item) => item.userId === TEST_SESSION.uid)?.isAdultVerified).toBe(false);
    expect(refreshed.profiles.find((item) => item.userId === TEST_SESSION.uid)?.monetized).toBe(false);
    expect(profile.isAdultVerified).toBe(false);
  });

  it('computes honest zero analytics when creator has no posts (no fake hardcoded numbers)', () => {
    const store = makeAuthedStore();
    const myProfile = store.profiles.find((p) => p.userId === TEST_SESSION.uid) ?? null;
    const acct = store.privateAccounts[TEST_SESSION.uid] ?? null;

    const metrics = computeRealStudioMetrics({
      myPosts: [],
      myProfile,
      privateAccount: acct,
      transactions: [],
      window: '30D',
    });

    expect(metrics.postsCount).toBe(0);
    expect(metrics.totalViews).toBe(0);
    expect(metrics.totalLikes).toBe(0);
    expect(metrics.engagementRatePct).toBe(0);
    expect(metrics.hasChartData).toBe(false);
    expect(metrics.seriesPoints.length).toBe(0);
    expect(metrics.creatorProgramPct).toBe(0);
  });

  it('computes real engagement rate and views strictly from creator posts', () => {
    let store = makeAuthedStore();
    store = createPostData(store, TEST_SESSION.uid, {
      caption: 'First song #Music #Live',
      mediaType: 'VIDEO',
      mediaUrl: null,
      category: 'Music',
      monetizedAd: true,
      visibility: 'public',
      hashtags: ['Music', '#Acoustic'],
      allowComments: false,
      allowDownloads: false,
    });
    const myPosts = store.posts
      .filter((p) => p.authorId === TEST_SESSION.uid)
      .map((p) => ({ ...p, viewsCount: 200, likesCount: 40, commentsCount: 5, sharesCount: 5 }));

    expect(myPosts[0]?.allowComments).toBe(false);
    expect(myPosts[0]?.allowDownloads).toBe(false);
    expect(myPosts[0]?.hashtags?.includes('#Music')).toBe(true);
    expect(myPosts[0]?.hashtags?.includes('#Acoustic')).toBe(true);

    const metrics = computeRealStudioMetrics({
      myPosts,
      myProfile: store.profiles.find((p) => p.userId === TEST_SESSION.uid) ?? null,
      privateAccount: store.privateAccounts[TEST_SESSION.uid] ?? null,
      transactions: [],
      window: '7D',
    });

    expect(metrics.totalViews).toBe(200);
    expect(metrics.totalLikes).toBe(40);
    expect(metrics.engagementRatePct).toBe(25);
    expect(metrics.hasChartData).toBe(true);
  });

  it('tracks watch history, favorites, and creator stories safely', () => {
    let store = makeAuthedStore();
    store = recordWatchHistoryData(store, TEST_SESSION.uid, 'post_a');
    store = recordWatchHistoryData(store, TEST_SESSION.uid, 'post_b');
    store = recordWatchHistoryData(store, TEST_SESSION.uid, 'post_a');

    expect(store.watchHistoryByUid[TEST_SESSION.uid]?.[0]).toBe('post_a');
    expect(store.watchHistoryByUid[TEST_SESSION.uid]?.length).toBe(2);

    store = toggleFavoritePostData(store, TEST_SESSION.uid, 'post_a');
    expect(store.favoritesByUid[TEST_SESSION.uid]?.includes('post_a')).toBe(true);
    store = toggleFavoritePostData(store, TEST_SESSION.uid, 'post_a');
    expect(store.favoritesByUid[TEST_SESSION.uid]?.includes('post_a')).toBe(false);

    const beforeStories = store.stories.length;
    store = addStoryData(store, TEST_SESSION.uid, 'Sound check live now!');
    expect(store.stories.length).toBe(beforeStories + 1);
    expect(store.stories[0]?.text).toBe('Sound check live now!');
  });

  it('persists extended privacy settings, mute list, deactivation, and mark-all-read', () => {
    let store = makeAuthedStore();
    store = updatePrivacySettingsData(store, TEST_SESSION.uid, {
      screenTimeMinutes: 60,
      accountType: 'business',
      followingListVisibility: 'followers',
      likedVideosVisibility: 'everyone',
      activityStatus: false,
      restrictedMode: true,
    });
    const priv = store.privateAccounts[TEST_SESSION.uid]?.privacySettings;
    expect(priv?.screenTimeMinutes).toBe(60);
    expect(priv?.accountType).toBe('business');
    expect(priv?.followingListVisibility).toBe('followers');
    expect(priv?.likedVideosVisibility).toBe('everyone');
    expect(priv?.activityStatus).toBe(false);
    expect(priv?.restrictedMode).toBe(true);

    store = toggleMuteUserData(store, TEST_SESSION.uid, 'creator_amani');
    expect(store.privateAccounts[TEST_SESSION.uid]?.mutedUids?.includes('creator_amani')).toBe(true);
    store = toggleMuteUserData(store, TEST_SESSION.uid, 'creator_amani');
    expect(store.privateAccounts[TEST_SESSION.uid]?.mutedUids?.includes('creator_amani')).toBe(false);

    store = toggleDeactivateAccountData(store, TEST_SESSION.uid, true);
    expect(store.privateAccounts[TEST_SESSION.uid]?.deactivated).toBe(true);

    store = markAllNotificationsReadData(store, TEST_SESSION.uid);
    const unread = (store.notifications[TEST_SESSION.uid] ?? []).filter((n) => !n.read);
    expect(unread.length).toBe(0);
  });

  it('exports sanitized user JSON data without PIN hashes or session tokens', () => {
    let store = makeAuthedStore();
    const acct = store.privateAccounts[TEST_SESSION.uid];
    if (acct) {
      store = {
        ...store,
        privateAccounts: {
          ...store.privateAccounts,
          [TEST_SESSION.uid]: {
            ...acct,
            twoFactorPinHash: 'SUPER_SECRET_HASH_123',
            cardLast4: '4242',
          },
        },
      };
    }

    const exported = buildUserDataExport(store, TEST_SESSION.uid);
    const json = JSON.stringify(exported);
    expect(json.includes('SUPER_SECRET_HASH_123')).toBe(false);
    expect(json.includes('twoFactorPinHash')).toBe(false);
    expect(json.includes('sessionToken')).toBe(false);
    expect(exported.app).toBe('Talent Unbound (Web PWA)');
  });
});
