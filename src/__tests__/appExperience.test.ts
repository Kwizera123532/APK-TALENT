import { describe, expect, it } from 'bun:test';
import {
  addStoryData,
  authenticateAccountData,
  bootstrapSession,
  buildUserDataExport,
  claimSoundUseRewardData,
  createInitialSeed,
  createPostData,
  markAllNotificationsReadData,
  publishArtistSoundData,
  recordWatchHistoryData,
  registerAccountData,
  toggleArtistSoundStatusData,
  toggleDeactivateAccountData,
  toggleFavoritePostData,
  toggleMuteUserData,
} from '../data/store';
import { deleteAccountData, updatePrivacySettingsData } from '../data/storeSecurity';
import { validateAudioFile } from '../utils/securityPolicy';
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

  it('starts Work With Artists empty and enforces sound upload validation', () => {
    const seed = createInitialSeed();
    expect(seed.artistSounds.length).toBe(0);
    expect(seed.soundSubmissions.length).toBe(0);

    expect(validateAudioFile({ name: 'beat.mp3', type: 'audio/mpeg', size: 1024 }).ok).toBe(true);
    expect(validateAudioFile({ name: 'track.wav', type: 'audio/wav', size: 2048 }).ok).toBe(true);
    expect(validateAudioFile({ name: 'clip.m4a', type: 'audio/x-m4a', size: 2048 }).ok).toBe(true);
    expect(validateAudioFile({ name: 'voice.ogg', type: 'audio/ogg', size: 2048 }).ok).toBe(true);
    expect(validateAudioFile({ name: 'bad.svg', type: 'image/svg+xml', size: 512 }).ok).toBe(false);
    expect(validateAudioFile({ name: 'evil.js', type: 'text/javascript', size: 512 }).ok).toBe(false);
    expect(validateAudioFile({ name: 'app.apk', type: 'application/vnd.android.package-archive', size: 512 }).ok).toBe(false);
    expect(validateAudioFile({ name: 'huge.mp3', type: 'audio/mpeg', size: 25 * 1024 * 1024 }).ok).toBe(false);
  });

  it('handles artist sound escrow, creator 85% net payouts, self-farm blocking, completion & deletion cascade', () => {
    let store = bootstrapSession(createInitialSeed(), {
      uid: 'usr_artist_01',
      email: 'artist@example.com',
      displayName: 'Artist One',
      photoUrl: null,
    }, false);
    store = bootstrapSession(store, {
      uid: 'usr_creator_02',
      email: 'creator2@example.com',
      displayName: 'Creator Two',
      photoUrl: null,
    }, false);

    // Reject insufficient balance
    const noFunds = publishArtistSoundData(store, 'usr_artist_01', {
      title: 'Kigali Beat',
      genre: 'Afrobeat',
      description: 'Dance drop',
      audioUrl: 'https://example.com/beat.mp3',
      payoutPerUseUsd: 2,
      budgetUsd: 4,
    });
    expect(noFunds.error).toBeDefined();

    // Fund artist wallet with $10.00
    store = {
      ...store,
      privateAccounts: {
        ...store.privateAccounts,
        usr_artist_01: { ...store.privateAccounts.usr_artist_01, walletBalanceUsd: 10 },
      },
    };

    // Reject bad audio URL
    const badUrl = publishArtistSoundData(store, 'usr_artist_01', {
      title: 'Bad Link',
      genre: 'Pop',
      description: '',
      audioUrl: 'javascript:alert(1)',
      payoutPerUseUsd: 2,
      budgetUsd: 4,
    });
    expect(badUrl.error).toBeDefined();

    // Reject invalid amounts (budget < payout)
    const badAmt = publishArtistSoundData(store, 'usr_artist_01', {
      title: 'Bad Budget',
      genre: 'Pop',
      description: '',
      audioUrl: 'https://example.com/ok.mp3',
      payoutPerUseUsd: 5,
      budgetUsd: 2,
    });
    expect(badAmt.error).toBeDefined();

    // Valid sound campaign ($2/video, $4 budget -> covers 2 videos)
    const pub = publishArtistSoundData(store, 'usr_artist_01', {
      title: 'Kigali Night',
      genre: 'Afrobeat',
      description: 'Use chorus for dance clips',
      audioUrl: 'https://example.com/kigali-night.mp3',
      payoutPerUseUsd: 2,
      budgetUsd: 4,
    });
    expect(pub.error).toBeUndefined();
    expect(pub.soundId).toBeDefined();
    store = pub.next;
    expect(store.privateAccounts.usr_artist_01.walletBalanceUsd).toBe(6);
    expect(store.transactions.usr_artist_01[0]?.type).toBe('SOUND_CAMPAIGN_FUND');

    // Toggle pause/resume owner-only
    store = toggleArtistSoundStatusData(store, 'usr_creator_02', pub.soundId!);
    expect(store.artistSounds[0]?.status).toBe('ACTIVE');
    store = toggleArtistSoundStatusData(store, 'usr_artist_01', pub.soundId!);
    expect(store.artistSounds[0]?.status).toBe('PAUSED');
    store = toggleArtistSoundStatusData(store, 'usr_artist_01', pub.soundId!);
    expect(store.artistSounds[0]?.status).toBe('ACTIVE');

    // Block self-farming
    const selfClaim = claimSoundUseRewardData(store, 'usr_artist_01', pub.soundId!, 'post_self');
    expect(selfClaim.rewarded).toBe(false);

    // Creator uses sound -> receives 85% net ($1.70), 15% fee ($0.30)
    store = createPostData(store, 'usr_creator_02', {
      caption: 'Dance to Kigali Night',
      mediaType: 'VIDEO',
      mediaUrl: null,
      category: 'Dance',
      monetizedAd: true,
      soundId: pub.soundId!,
    });
    const postId1 = store.posts[0].id;
    expect(store.posts[0].soundId).toBe(pub.soundId!);
    expect(store.posts[0].soundTitle).toBe('Kigali Night - Artist One');

    const rw1 = claimSoundUseRewardData(store, 'usr_creator_02', pub.soundId!, postId1);
    expect(rw1.rewarded).toBe(true);
    expect(rw1.netUsd).toBe(1.7);
    store = rw1.next;
    expect(store.privateAccounts.usr_creator_02.walletBalanceUsd).toBe(1.7);
    expect(store.privateAccounts.usr_creator_02.totalEarningsUsd).toBe(1.7);
    expect(store.artistSounds[0]?.remainingBudgetUsd).toBe(2);
    expect(store.artistSounds[0]?.usesCount).toBe(1);
    expect(store.artistSounds[0]?.status).toBe('ACTIVE');
    expect(store.transactions.usr_creator_02.some((t) => t.type === 'SOUND_REWARD' && t.amountUsd === 1.7)).toBe(true);

    // Block duplicate claim for same post
    const dupClaim = claimSoundUseRewardData(store, 'usr_creator_02', pub.soundId!, postId1);
    expect(dupClaim.rewarded).toBe(false);
    expect(dupClaim.error).toBeDefined();

    // Second creator video exhausts budget -> campaign COMPLETED
    store = createPostData(store, 'usr_creator_02', {
      caption: 'Round two dance',
      mediaType: 'VIDEO',
      mediaUrl: null,
      category: 'Dance',
      monetizedAd: true,
      soundId: pub.soundId!,
    });
    const postId2 = store.posts[0].id;
    const rw2 = claimSoundUseRewardData(store, 'usr_creator_02', pub.soundId!, postId2);
    expect(rw2.rewarded).toBe(true);
    store = rw2.next;
    expect(store.privateAccounts.usr_creator_02.walletBalanceUsd).toBe(3.4);
    expect(store.artistSounds[0]?.remainingBudgetUsd).toBe(0);
    expect(store.artistSounds[0]?.usesCount).toBe(2);
    expect(store.artistSounds[0]?.status).toBe('COMPLETED');

    // Account deletion cascades artistSounds and soundSubmissions
    const deleted = deleteAccountData(store, 'usr_artist_01', 'APP_SETTINGS');
    expect(deleted.next.artistSounds.length).toBe(0);
    expect(deleted.next.soundSubmissions.length).toBe(0);
  });
});
