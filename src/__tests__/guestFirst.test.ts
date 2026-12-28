import { describe, expect, it } from 'bun:test';
import {
  addCommentData,
  bootstrapSession,
  createPostData,
  followCreatorData,
  likePostData,
  markNotInterestedData,
  saveDraftData,
  sendDirectMessageData,
  sendLiveMessageData,
  sendVirtualGiftData,
  startLiveStreamData,
  toggleCommentLikeData,
  togglePinCommentData,
  updateProfileData,
  type TalentStoreData,
} from '../data/store';
import { isSafeAvatarSrc } from '../utils/securityPolicy';
import {
  adminAdjustBalanceData,
  adminVerifyCreatorData,
  depositWithCardData,
  requestPayoutData,
  submitReportData,
} from '../data/storeStudio';
import { GIFT_CATALOG, type PublicProfile, type SocialPost } from '../types/talent';
import {
  claimPendingActionOnce,
  createPendingAction,
  getPublicFeedPage,
  isAuthenticatedActiveUser,
  searchPublicCreators,
  toSafePublicCreator,
} from '../utils/guestAccess';
import { getPendingActionPrompt } from '../types/pendingAction';

function buildFixtureStore(): TalentStoreData {
  const base: TalentStoreData = {
    session: null,
    language: 'en',
    darkTheme: true,
    profiles: [],
    privateAccounts: {},
    posts: [],
    comments: {},
    drafts: {},
    notInterestedPostIds: {},
    likedPostIds: {},
    likedCommentIds: {},
    pinnedCommentByPost: {},
    followedUids: {},
    offlinePosts: [],
    liveStreams: [],
    liveMessages: {},
    conversations: [],
    chatMessages: {},
    notifications: {},
    transactions: {},
    adCampaigns: [],
    reports: [],
    auditLogs: [],
    deletionRequests: [],
    processedIdempotencyKeys: [],
    processedPaymentReferences: [],
    onboardingDoneByUid: {},
    interestsByUid: {},
    birthDateByUid: {},
    locationByUid: {},
    authCredentialsByEmail: {},
    watchHistoryByUid: {},
    favoritesByUid: {},
    stories: [],
    storyCleanupLogs: [],
    artistSounds: [],
    soundSubmissions: [],
  };

  let state = bootstrapSession(
    base,
    {
      uid: 'creator_public',
      email: 'public.secret@example.com',
      displayName: 'Amina Stage',
      photoUrl: null,
    },
    false,
  );
  state = bootstrapSession(
    state,
    {
      uid: 'creator_private',
      email: 'private.secret@example.com',
      displayName: 'Hidden User',
      photoUrl: null,
    },
    false,
  );
  state = bootstrapSession(
    state,
    {
      uid: 'creator_suspended',
      email: 'suspended@example.com',
      displayName: 'Suspended Account',
      photoUrl: null,
    },
    false,
  );
  state = bootstrapSession(
    state,
    {
      uid: 'viewer_user',
      email: 'viewer@example.com',
      displayName: 'Viewer One',
      photoUrl: null,
    },
    false,
  );

  // Configure visibility & suspended flags
  state = {
    ...state,
    session: null, // Logged-out guest state
    profiles: state.profiles.map((p): PublicProfile => {
      if (p.userId === 'creator_public') {
        return {
          ...p,
          handle: '@amina',
          category: 'Music',
          bio: 'Global vocalist',
          websiteUrl: 'https://www.grseirefugeesports.org/talent-unbound',
          visibility: 'public',
        };
      }
      if (p.userId === 'creator_private') {
        return { ...p, handle: '@hidden', visibility: 'private' };
      }
      if (p.userId === 'creator_suspended') {
        return { ...p, handle: '@suspended', visibility: 'public', suspended: true };
      }
      return { ...p, handle: '@viewer', category: 'Dance', visibility: 'public' };
    }),
  };

  const now = Date.now();
  const makePost = (overrides: Partial<SocialPost>): SocialPost => ({
    id: overrides.id ?? 'post_1',
    authorId: overrides.authorId ?? 'creator_public',
    authorName: overrides.authorName ?? 'Amina Stage',
    authorHandle: overrides.authorHandle ?? '@amina',
    authorAvatar: null,
    caption: overrides.caption ?? 'Acoustic performance #Afrobeat #Music',
    hashtags: overrides.hashtags ?? ['#Afrobeat', '#Music'],
    soundTitle: 'Original Sound',
    mediaType: 'VIDEO',
    mediaUrl: null,
    localDrawableKey: 'img_hero_creator',
    category: overrides.category ?? 'Music',
    visibility: overrides.visibility ?? 'public',
    likesCount: 0,
    commentsCount: 0,
    viewsCount: 10,
    sharesCount: 0,
    boosted: false,
    sponsored: false,
    monetizedAd: false,
    createdAt: now,
    updatedAt: now,
  });

  state = {
    ...state,
    posts: [
      makePost({ id: 'pub_1', caption: 'Stage warm up #Afrobeat' }),
      makePost({ id: 'pub_2', caption: 'Dance battle #HipHop', category: 'Dance', hashtags: ['#HipHop'] }),
      makePost({ id: 'pub_3', caption: 'Guitar solo #Acoustic', hashtags: ['#Acoustic'] }),
      makePost({ id: 'priv_post', caption: 'Private draft video', visibility: 'private' }),
      makePost({
        id: 'from_private_author',
        authorId: 'creator_private',
        authorHandle: '@hidden',
        caption: 'Should be excluded for guest',
      }),
      makePost({
        id: 'from_suspended_author',
        authorId: 'creator_suspended',
        authorHandle: '@suspended',
        caption: 'Suspended creator video',
      }),
    ],
  };

  return state;
}

describe('Guest-First Public Access & Pending Action Security', () => {
  it('toSafePublicCreator exposes only allowlisted public fields and strips internal org links', () => {
    const store = buildFixtureStore();
    const pubProfile = store.profiles.find((p) => p.userId === 'creator_public')!;
    const safe = toSafePublicCreator(pubProfile)!;

    expect(Boolean(safe)).toBe(true);
    expect(safe.displayName).toBe('Amina Stage');
    expect(safe.websiteUrl).toBeNull();
    expect('email' in safe).toBe(false);
    expect('phone' in safe).toBe(false);
    expect('walletBalanceUsd' in safe).toBe(false);
    expect('twoFactorPinHash' in safe).toBe(false);

    const privProfile = store.profiles.find((p) => p.userId === 'creator_private')!;
    expect(toSafePublicCreator(privProfile)).toBeNull();

    const suspProfile = store.profiles.find((p) => p.userId === 'creator_suspended')!;
    expect(toSafePublicCreator(suspProfile)).toBeNull();
  });

  it('getPublicFeedPage excludes private posts, private authors, suspended authors, and blocked users', () => {
    const store = buildFixtureStore();
    const page1 = getPublicFeedPage({
      posts: store.posts,
      profiles: store.profiles,
      page: 1,
      pageSize: 2,
    });
    expect(page1.total).toBe(3);
    expect(page1.items.map((p) => p.id).join(',')).toBe('pub_1,pub_2');
    expect(page1.hasMore).toBe(true);

    const page2 = getPublicFeedPage({
      posts: store.posts,
      profiles: store.profiles,
      page: 2,
      pageSize: 2,
    });
    expect(page2.items.map((p) => p.id).join(',')).toBe('pub_3');
    expect(page2.hasMore).toBe(false);

    const hashtagSearch = getPublicFeedPage({
      posts: store.posts,
      profiles: store.profiles,
      query: '#hiphop',
    });
    expect(hashtagSearch.items.map((p) => p.id).join(',')).toBe('pub_2');

    const blockedPage = getPublicFeedPage({
      posts: store.posts,
      profiles: store.profiles,
      blockedUids: ['creator_public'],
    });
    expect(blockedPage.total).toBe(0);
  });

  it('searchPublicCreators hides private and suspended profiles', () => {
    const store = buildFixtureStore();
    const all = searchPublicCreators(store.profiles, '');
    expect(all.map((p) => p.userId).sort().join(',')).toBe('creator_public,viewer_user');
    const music = searchPublicCreators(store.profiles, 'music');
    expect(music.map((p) => p.userId).join(',')).toBe('creator_public');
  });

  it('pending action executes at most once and never duplicates on repeated claim', () => {
    const consumed = new Set<string>();
    const action = createPendingAction({ type: 'LIKE_POST', postId: 'pub_1' });
    const prompt = getPendingActionPrompt(action);
    expect(prompt.title).toContain('Like');

    const first = claimPendingActionOnce(action, consumed);
    const second = claimPendingActionOnce(action, consumed);
    expect(first?.id).toBe(action.id);
    expect(second).toBeNull();
    expect(claimPendingActionOnce(null, consumed)).toBeNull();
  });

  it('guest Like, Comment, Follow resume once after login without affecting private posts', () => {
    let store = buildFixtureStore();
    const consumed = new Set<string>();

    // Guest attempts like while unauthenticated -> blocked at store layer
    expect(likePostData(store, '', 'pub_1')).toBe(store);
    expect(likePostData(store, 'guest_anon', 'pub_1')).toBe(store);

    // Save pending actions, authenticate viewer, claim once each
    const pendingLike = createPendingAction({ type: 'LIKE_POST', postId: 'pub_1' });
    const pendingComment = createPendingAction({
      type: 'ADD_COMMENT',
      postId: 'pub_1',
      text: 'Incredible vocals!',
    });
    const pendingFollow = createPendingAction({
      type: 'FOLLOW_CREATOR',
      targetUid: 'creator_public',
    });

    store = bootstrapSession(
      store,
      {
        uid: 'viewer_user',
        email: 'viewer@example.com',
        displayName: 'Viewer One',
        photoUrl: null,
      },
      false,
    );

    const cLike = claimPendingActionOnce(pendingLike, consumed)!;
    store = likePostData(store, 'viewer_user', cLike.type === 'LIKE_POST' ? cLike.postId : '');
    // Duplicate attempt ignored
    expect(claimPendingActionOnce(pendingLike, consumed)).toBeNull();

    const cComment = claimPendingActionOnce(pendingComment, consumed)!;
    if (cComment.type === 'ADD_COMMENT') {
      store = addCommentData(store, 'viewer_user', cComment.postId, cComment.text);
    }

    const cFollow = claimPendingActionOnce(pendingFollow, consumed)!;
    if (cFollow.type === 'FOLLOW_CREATOR') {
      store = followCreatorData(store, 'viewer_user', cFollow.targetUid);
    }

    expect(store.posts.find((p) => p.id === 'pub_1')?.likesCount).toBe(1);
    expect(store.comments['pub_1']?.length).toBe(1);
    expect(store.followedUids['viewer_user']).toContain('creator_public');

    // Even authenticated viewer cannot like a private post via likePostData
    const beforePriv = store.posts.find((p) => p.id === 'priv_post')?.likesCount;
    store = likePostData(store, 'viewer_user', 'priv_post');
    expect(store.posts.find((p) => p.id === 'priv_post')?.likesCount).toBe(beforePriv);

    // Logout keeps public feed readable while session is null
    const loggedOut: TalentStoreData = { ...store, session: null };
    expect(isAuthenticatedActiveUser(loggedOut.session?.uid, loggedOut.profiles, false)).toBe(false);
    expect(getPublicFeedPage({ posts: loggedOut.posts, profiles: loggedOut.profiles }).total).toBe(3);
  });

  it('unauthenticated callers cannot perform any protected write, wallet, or admin operation', () => {
    const store = buildFixtureStore();

    for (const badUid of ['', 'guest_visitor']) {
      expect(likePostData(store, badUid, 'pub_1')).toBe(store);
      expect(addCommentData(store, badUid, 'pub_1', 'spam')).toBe(store);
      expect(followCreatorData(store, badUid, 'creator_public')).toBe(store);
      expect(saveDraftData(store, badUid, {
        caption: 'x',
        category: 'Music',
        mediaType: 'VIDEO',
        monetizedAd: false,
        allowComments: true,
        allowDownloads: true,
      })).toBe(store);
      expect(markNotInterestedData(store, badUid, 'pub_1')).toBe(store);
      expect(toggleCommentLikeData(store, badUid, 'cmt_1')).toBe(store);
      expect(togglePinCommentData(store, badUid, 'pub_1', 'cmt_1')).toBe(store);
      expect(createPostData(store, badUid, {
        caption: 'hack',
        mediaType: 'VIDEO',
        mediaUrl: null,
        category: 'Music',
        monetizedAd: false,
      })).toBe(store);
      expect(startLiveStreamData(store, badUid, 'Fake LIVE', 'Music').streamId).toBe('');
      expect(sendLiveMessageData(store, badUid, 'live_1', 'hi')).toBe(store);
      expect(sendDirectMessageData(store, badUid, {
        id: 'conv_1',
        memberUids: ['creator_public', 'viewer_user'],
        participantAId: 'creator_public',
        participantAName: 'A',
        participantBId: 'viewer_user',
        participantBName: 'V',
        lastMessage: '',
        lastSenderId: 'viewer_user',
        unreadCount: 0,
        encrypted: true,
        createdAt: 1,
        updatedAt: 1,
      }, 'hi')).toBe(store);
      expect(submitReportData(store, badUid, 'POST', 'pub_1', 'spam')).toBe(store);
      expect(depositWithCardData(store, badUid, {
        amountUsd: 100,
        cardLast4: '4242',
        cardBrand: 'Visa',
        allocateToAds: false,
      }).error).toBeDefined();
      expect(requestPayoutData(store, badUid, 10, 'Bank').error).toBeDefined();
      expect(sendVirtualGiftData(store, badUid, {
        id: 'live_x',
        hostId: 'creator_public',
        hostName: 'Amina',
        hostHandle: '@amina',
        title: 'Live',
        category: 'Music',
        status: 'LIVE',
        visibility: 'public',
        localDrawableKey: null,
        viewerCount: 1,
        giftsTotalUsd: 0,
        createdAt: 1,
        updatedAt: 1,
      }, GIFT_CATALOG[0]).error).toBeDefined();
      expect(adminAdjustBalanceData(store, badUid, 'viewer_user', 50, 'free').error).toBeDefined();
      const verified = adminVerifyCreatorData(store, badUid, 'viewer_user', true);
      expect(verified.profiles.find((p) => p.userId === 'viewer_user')?.verified).toBe(false);
    }
  });

  it('allows safe PNG/JPG avatar data URLs, rejects SVG/XSS, and syncs profile changes across posts and session', () => {
    const store = bootstrapSession(
      buildFixtureStore(),
      {
        uid: 'creator_public',
        email: 'public.secret@example.com',
        displayName: 'Amina Stage',
        photoUrl: null,
      },
      false,
    );
    const safePng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const evilSvg = 'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+';

    expect(isSafeAvatarSrc(safePng)).toBe(true);
    expect(isSafeAvatarSrc(evilSvg)).toBe(false);
    expect(isSafeAvatarSrc('javascript:alert(1)')).toBe(false);

    const rejected = updateProfileData(store, 'creator_public', {
      displayName: 'Amina Updated',
      handle: '@amina_new',
      bio: 'Updated bio',
      category: 'Music',
      avatarUrl: evilSvg,
    });
    expect(rejected.error).toBeDefined();

    const updated = updateProfileData(store, 'creator_public', {
      displayName: 'Amina Updated',
      handle: '@amina_new',
      bio: 'Updated bio',
      category: 'Music',
      avatarUrl: safePng,
    });
    expect(updated.error).toBeUndefined();
    expect(updated.next.profiles.find((p) => p.userId === 'creator_public')?.avatarUrl).toBe(safePng);
    expect(updated.next.session?.photoUrl).toBe(safePng);
    expect(updated.next.session?.displayName).toBe('Amina Updated');
    expect(updated.next.posts.find((p) => p.id === 'pub_1')?.authorAvatar).toBe(safePng);
    expect(updated.next.posts.find((p) => p.id === 'pub_1')?.authorHandle).toBe('@amina_new');
  });
});
