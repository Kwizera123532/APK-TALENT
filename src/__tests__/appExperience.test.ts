import { describe, expect, it } from 'bun:test';
import {
  addStoryData,
  authenticateAccountData,
  bootstrapSession,
  buildUserDataExport,
  createInitialSeed,
  createPostData,
  markAllNotificationsReadData,
  recordWatchHistoryData,
  registerAccountData,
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

    store = toggleMuteUserData(store, TEST_SESSION.uid, 'other_user_1');
    expect(store.privateAccounts[TEST_SESSION.uid]?.mutedUids?.includes('other_user_1')).toBe(true);
    store = toggleMuteUserData(store, TEST_SESSION.uid, 'other_user_1');
    expect(store.privateAccounts[TEST_SESSION.uid]?.mutedUids?.includes('other_user_1')).toBe(false);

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

  it('starts cleanly at zero with no demo profiles, posts, live streams, stories, or fake money', () => {
    const seed = createInitialSeed();
    expect(seed.profiles.length).toBe(0);
    expect(seed.posts.length).toBe(0);
    expect(seed.liveStreams.length).toBe(0);
    expect(seed.stories.length).toBe(0);
    expect(seed.offlinePosts.length).toBe(0);
    expect(seed.conversations.length).toBe(0);
    expect(seed.auditLogs.length).toBe(0);

    const authed = makeAuthedStore();
    const profile = authed.profiles.find((p) => p.userId === TEST_SESSION.uid)!;
    const acct = authed.privateAccounts[TEST_SESSION.uid]!;
    expect(profile.followersCount).toBe(0);
    expect(profile.followingCount).toBe(0);
    expect(profile.totalLikes).toBe(0);
    expect(profile.totalViews).toBe(0);
    expect(acct.walletBalanceUsd).toBe(0);
    expect(acct.adCreditUsd).toBe(0);
    expect(acct.totalEarningsUsd).toBe(0);
    expect((authed.notifications[TEST_SESSION.uid] ?? []).length).toBe(0);
    expect(authed.conversations.length).toBe(0);
  });

  it('registers real accounts with hashed passwords, rejects duplicates, and verifies login credentials', async () => {
    const seed = createInitialSeed();
    const shortPw = await registerAccountData(seed, {
      displayName: 'Amina',
      handle: '@amina',
      email: 'amina@example.com',
      password: '123',
    });
    expect(shortPw.error).toBeDefined();

    const reg = await registerAccountData(seed, {
      displayName: 'Amina Musa',
      handle: '@aminamusa',
      email: 'amina@example.com',
      password: 'strongPassword123',
    });
    expect(reg.error).toBeUndefined();
    expect(reg.uid).toBeDefined();
    expect(JSON.stringify(reg.next.authCredentialsByEmail)).not.toContain('strongPassword123');
    expect(reg.next.authCredentialsByEmail['amina@example.com'].passwordHash.startsWith('pbkdf2$')).toBe(true);

    const dupEmail = await registerAccountData(reg.next, {
      displayName: 'Other',
      handle: '@otheruser',
      email: 'amina@example.com',
      password: 'anotherPassword123',
    });
    expect(dupEmail.error).toBeDefined();

    const badLogin = await authenticateAccountData(reg.next, {
      email: 'amina@example.com',
      password: 'wrongPassword',
    });
    expect(badLogin.error).toBeDefined();

    const okLogin = await authenticateAccountData(
      { ...reg.next, session: null },
      {
        email: 'amina@example.com',
        password: 'strongPassword123',
      },
    );
    expect(okLogin.error).toBeUndefined();
    expect(okLogin.uid).toBe(reg.uid);
    expect(okLogin.next.session?.email).toBe('amina@example.com');
  });
});
