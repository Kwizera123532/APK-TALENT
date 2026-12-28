import {
  ADMIN_EMAIL,
  DEFAULT_PRIVACY_SETTINGS,
  GIFT_CATALOG,
  OFFICIAL_APP_ICON,
  PLATFORM_FEE_RATE,
  type AdCampaign,
  type AppLanguage,
  type AppNotification,
  type AudienceVisibility,
  type AuditLogEntry,
  type AuthSession,
  type CachedPostEntity,
  type ChatMessage,
  type Conversation,
  type CreatorStory,
  type DeletionRequestRecord,
  type LiveMessage,
  type LiveStream,
  type MediaType,
  type ModerationReport,
  type NotificationType,
  type PostComment,
  type PrivateAccount,
  type PublicProfile,
  type SocialPost,
  type TransactionType,
  type UserRole,
  type VirtualGift,
  type WalletTransaction,
} from '../types/talent';
import { normalizeHandle } from '../utils/authValidators';
import {
  calculateFinancialSplit,
  generateSessionToken,
  isSafeAvatarSrc,
  isSafeHttpUrl,
} from '../utils/securityPolicy';

export interface PostDraft {
  id: string;
  caption: string;
  category: string;
  mediaType: MediaType;
  monetizedAd: boolean;
  allowComments: boolean;
  allowDownloads: boolean;
  updatedAt: number;
}

export interface TalentStoreData {
  session: AuthSession | null;
  language: AppLanguage;
  darkTheme: boolean;
  onboardingDoneByUid: Record<string, boolean>;
  locationByUid: Record<string, string>;
  interestsByUid: Record<string, string[]>;
  birthDateByUid: Record<string, string>;
  profiles: PublicProfile[];
  privateAccounts: Record<string, PrivateAccount>;
  notifications: Record<string, AppNotification[]>;
  transactions: Record<string, WalletTransaction[]>;
  posts: SocialPost[];
  likedPostIds: Record<string, string[]>;
  notInterestedPostIds: Record<string, string[]>;
  likedCommentIds: Record<string, string[]>;
  pinnedCommentByPost: Record<string, string>;
  drafts: Record<string, PostDraft[]>;
  followedUids: Record<string, string[]>;
  comments: Record<string, PostComment[]>;
  liveStreams: LiveStream[];
  liveMessages: Record<string, LiveMessage[]>;
  conversations: Conversation[];
  chatMessages: Record<string, ChatMessage[]>;
  adCampaigns: AdCampaign[];
  reports: ModerationReport[];
  auditLogs: AuditLogEntry[];
  deletionRequests: DeletionRequestRecord[];
  processedIdempotencyKeys: string[];
  processedPaymentReferences: string[];
  offlinePosts: CachedPostEntity[];
  watchHistoryByUid: Record<string, string[]>;
  favoritesByUid: Record<string, string[]>;
  stories: CreatorStory[];
}

const STORAGE_KEY = 'talent_unbound_store_v2';

function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${rand}`;
}

export function createInitialSeed(): TalentStoreData {
  const now = Date.now();

  const talentUnboundTeam: PublicProfile = {
    id: 'creator_talent_unbound',
    userId: 'creator_talent_unbound',
    displayName: 'Talent Unbound',
    handle: '@TalentUnbound',
    bio: 'Discover talent. Share your world. 🌍 A global stage for creators.',
    websiteUrl: null,
    avatarUrl: OFFICIAL_APP_ICON,
    category: 'Official',
    visibility: 'public',
    followersCount: 482700,
    followingCount: 145,
    totalLikes: 2300000,
    totalViews: 5800000,
    verified: true,
    monetized: true,
    createdAt: now - 86_400_000 * 60,
    updatedAt: now - 600_000,
  };

  const demoCreatorA: PublicProfile = {
    id: 'creator_amani',
    userId: 'creator_amani',
    displayName: 'Amani Creator',
    handle: '@amanicreator',
    bio: 'Afro-fusion choreographer & live stage performer. Talent has no borders 💜',
    websiteUrl: null,
    avatarUrl: '/images/img_hero_creator.jpg',
    category: 'Dance',
    visibility: 'public',
    followersCount: 125400,
    followingCount: 184,
    totalLikes: 892500,
    totalViews: 1240000,
    verified: true,
    monetized: true,
    createdAt: now - 86_400_000 * 14,
    updatedAt: now - 3_600_000,
  };

  const demoCreatorB: PublicProfile = {
    id: 'creator_kofi',
    userId: 'creator_kofi',
    displayName: 'Kofi Synth',
    handle: '@kofisynth',
    bio: 'Afrobeats producer, analog synths & late-night studio sessions.',
    websiteUrl: null,
    avatarUrl: '/images/img_post_music.jpg',
    category: 'Music',
    visibility: 'public',
    followersCount: 68400,
    followingCount: 210,
    totalLikes: 342100,
    totalViews: 745300,
    verified: true,
    monetized: true,
    createdAt: now - 86_400_000 * 21,
    updatedAt: now - 7_200_000,
  };

  const demoCreatorC: PublicProfile = {
    id: 'creator_peace',
    userId: 'creator_peace',
    displayName: 'Peace Youth',
    handle: '@peaceyouth',
    bio: 'Together for peace ✌️ Community dance, music & youth sports.',
    websiteUrl: null,
    avatarUrl: '/images/img_post_dance.jpg',
    category: 'Community',
    visibility: 'public',
    followersCount: 31200,
    followingCount: 120,
    totalLikes: 118400,
    totalViews: 412800,
    verified: false,
    monetized: true,
    createdAt: now - 86_400_000 * 9,
    updatedAt: now - 1_800_000,
  };

  const demoCreatorD: PublicProfile = {
    id: 'creator_global_fans',
    userId: 'creator_global_fans',
    displayName: 'Talent Unbound Stage',
    handle: '@tustage',
    bio: 'Official live concerts, sports highlights & global creator showcases.',
    websiteUrl: null,
    avatarUrl: '/images/img_live_stage.jpg',
    category: 'Sports',
    visibility: 'public',
    followersCount: 94200,
    followingCount: 62,
    totalLikes: 540200,
    totalViews: 1920000,
    verified: true,
    monetized: true,
    createdAt: now - 86_400_000 * 30,
    updatedAt: now - 1_200_000,
  };

  const post1: SocialPost = {
    id: 'showcase_hero_01',
    authorId: talentUnboundTeam.userId,
    authorName: talentUnboundTeam.displayName,
    authorHandle: talentUnboundTeam.handle,
    authorAvatar: demoCreatorA.avatarUrl,
    caption: 'Talent has no borders... 💜',
    hashtags: ['#TalentUnbound', '#DreamBig', '#GlobalCreators', '#Peace'],
    soundTitle: 'Original Sound - Talent Unbound',
    mediaType: 'VIDEO',
    mediaUrl: null,
    localDrawableKey: 'img_hero_creator',
    category: 'Talent',
    visibility: 'public',
    likesCount: 125400,
    commentsCount: 5200,
    viewsCount: 1200000,
    sharesCount: 12800,
    boosted: true,
    sponsored: false,
    monetizedAd: true,
    createdAt: now - 3_600_000 * 2,
    updatedAt: now - 3_600_000 * 2,
  };

  const post2: SocialPost = {
    id: 'showcase_dance_02',
    authorId: demoCreatorA.userId,
    authorName: demoCreatorA.displayName,
    authorHandle: demoCreatorA.handle,
    authorAvatar: demoCreatorA.avatarUrl,
    caption: 'Afro-fusion rooftop choreography! Gonga like na shiriki na marafiki duniani kote.',
    hashtags: ['#TalentUnbound', '#Dance', '#AfroFusion', '#GlobalCreators'],
    soundTitle: 'Rooftop Beat (Live Edit) - Amani',
    mediaType: 'VIDEO',
    mediaUrl: null,
    localDrawableKey: 'img_post_dance',
    category: 'Dance',
    visibility: 'public',
    likesCount: 89200,
    commentsCount: 1840,
    viewsCount: 892500,
    sharesCount: 6420,
    boosted: true,
    sponsored: false,
    monetizedAd: true,
    createdAt: now - 3_600_000 * 5,
    updatedAt: now - 3_600_000 * 5,
  };

  const post3: SocialPost = {
    id: 'showcase_music_03',
    authorId: demoCreatorB.userId,
    authorName: demoCreatorB.displayName,
    authorHandle: demoCreatorB.handle,
    authorAvatar: demoCreatorB.avatarUrl,
    caption: 'Late night Afrobeats & synth production session inside Studio B.',
    hashtags: ['#Music', '#Afrobeats', '#StudioLife', '#TalentUnbound'],
    soundTitle: 'Midnight Synth Session - Kofi Synth',
    mediaType: 'VIDEO',
    mediaUrl: null,
    localDrawableKey: 'img_post_music',
    category: 'Music',
    visibility: 'public',
    likesCount: 54100,
    commentsCount: 920,
    viewsCount: 745300,
    sharesCount: 4100,
    boosted: false,
    sponsored: true,
    monetizedAd: true,
    createdAt: now - 3_600_000 * 9,
    updatedAt: now - 3_600_000 * 9,
  };

  const post4: SocialPost = {
    id: 'showcase_stage_04',
    authorId: demoCreatorD.userId,
    authorName: demoCreatorD.displayName,
    authorHandle: demoCreatorD.handle,
    authorAvatar: demoCreatorD.avatarUrl,
    caption: 'Live arena energy! Thank you to every creator who showed up for peace and unity.',
    hashtags: ['#TalentUnbound', '#LiveStage', '#Peace', '#GlobalCreators'],
    soundTitle: 'Unity Anthem (Live) - Talent Unbound Stage',
    mediaType: 'VIDEO',
    mediaUrl: null,
    localDrawableKey: 'img_live_stage',
    category: 'Sports',
    visibility: 'public',
    likesCount: 63400,
    commentsCount: 1120,
    viewsCount: 980400,
    sharesCount: 8900,
    boosted: false,
    sponsored: false,
    monetizedAd: true,
    createdAt: now - 3_600_000 * 14,
    updatedAt: now - 3_600_000 * 14,
  };

  const stream1: LiveStream = {
    id: 'live_stage_01',
    hostId: demoCreatorD.userId,
    hostName: demoCreatorD.displayName,
    hostHandle: demoCreatorD.handle,
    title: 'Live Creator Q&A + Acoustic Jam Session',
    category: 'Music',
    status: 'LIVE',
    visibility: 'public',
    localDrawableKey: 'img_live_stage',
    viewerCount: 1248,
    giftsTotalUsd: 84.5,
    createdAt: now - 1_800_000,
    updatedAt: now - 60_000,
  };

  const stream2: LiveStream = {
    id: 'live_dance_02',
    hostId: demoCreatorA.userId,
    hostName: demoCreatorA.displayName,
    hostHandle: demoCreatorA.handle,
    title: 'Afro-Fusion Dance Battle Finals',
    category: 'Dance',
    status: 'LIVE',
    visibility: 'public',
    localDrawableKey: 'img_post_dance',
    viewerCount: 842,
    giftsTotalUsd: 42.0,
    createdAt: now - 900_000,
    updatedAt: now - 30_000,
  };

  return {
    session: null,
    language: 'sw',
    darkTheme: true,
    onboardingDoneByUid: {},
    locationByUid: {},
    interestsByUid: {},
    birthDateByUid: {},
    profiles: [talentUnboundTeam, demoCreatorA, demoCreatorB, demoCreatorC, demoCreatorD],
    privateAccounts: {},
    notifications: {},
    transactions: {},
    posts: [post1, post2, post3, post4],
    likedPostIds: {},
    notInterestedPostIds: {},
    likedCommentIds: {},
    pinnedCommentByPost: {},
    drafts: {},
    followedUids: {},
    comments: {
      [post1.id]: [
        {
          id: 'cmt_seed_1',
          postId: post1.id,
          postVisibility: 'public',
          authorId: demoCreatorA.userId,
          authorName: demoCreatorA.displayName,
          text: 'Talent Unbound ni jukwaa letu sote! 🔥💜',
          createdAt: now - 3_600_000,
        },
        {
          id: 'cmt_seed_2',
          postId: post1.id,
          postVisibility: 'public',
          authorId: demoCreatorB.userId,
          authorName: demoCreatorB.displayName,
          text: 'Dream big, share worldwide! 🌍',
          createdAt: now - 1_800_000,
        },
      ],
      [post2.id]: [
        {
          id: 'cmt_seed_3',
          postId: post2.id,
          postVisibility: 'public',
          authorId: demoCreatorC.userId,
          authorName: demoCreatorC.displayName,
          text: 'Energy ya rooftop ni hatari sana! 🔥',
          createdAt: now - 3_000_000,
        },
      ],
    },
    liveStreams: [stream1, stream2],
    liveMessages: {
      [stream1.id]: [
        {
          id: 'lmsg_seed_1',
          streamId: stream1.id,
          visibility: 'public',
          senderId: demoCreatorA.userId,
          senderName: demoCreatorA.displayName,
          text: 'Sound is crystal clear tonight! 💜',
          gift: false,
          giftName: null,
          giftAmountUsd: 0,
          createdAt: now - 900_000,
        },
        {
          id: 'lmsg_seed_2',
          streamId: stream1.id,
          visibility: 'public',
          senderId: demoCreatorB.userId,
          senderName: demoCreatorB.displayName,
          text: 'Sent ✨ Spotlight ($5.00)!',
          gift: true,
          giftName: 'Spotlight',
          giftAmountUsd: 5.0,
          createdAt: now - 400_000,
        },
      ],
      [stream2.id]: [
        {
          id: 'lmsg_seed_3',
          streamId: stream2.id,
          visibility: 'public',
          senderId: demoCreatorC.userId,
          senderName: demoCreatorC.displayName,
          text: 'Big love from Peace Youth! ✌️',
          gift: false,
          giftName: null,
          giftAmountUsd: 0,
          createdAt: now - 300_000,
        },
      ],
    },
    conversations: [],
    chatMessages: {},
    adCampaigns: [],
    reports: [],
    auditLogs: [
      {
        id: 'aud_seed_init',
        action: 'LIVE_STARTED',
        actorHash: 'usr_tu000001',
        actorRole: 'GRSEI_ADMIN',
        targetType: 'SYSTEM',
        targetId: 'platform_boot',
        outcome: 'ALLOWED',
        note: 'Talent Unbound platform security & RBAC initialized.',
        createdAt: now - 3_600_000,
      },
    ],
    deletionRequests: [],
    processedIdempotencyKeys: [],
    processedPaymentReferences: [],
    offlinePosts: [
      {
        postId: post1.id,
        authorId: post1.authorId,
        authorName: post1.authorName,
        authorHandle: post1.authorHandle,
        caption: post1.caption,
        mediaType: post1.mediaType,
        mediaUrl: post1.mediaUrl,
        localDrawableKey: post1.localDrawableKey,
        category: post1.category,
        likesCount: post1.likesCount,
        commentsCount: post1.commentsCount,
        viewsCount: post1.viewsCount,
        sharesCount: post1.sharesCount,
        savedOffline: false,
        cachedAtMillis: now,
      },
      {
        postId: post2.id,
        authorId: post2.authorId,
        authorName: post2.authorName,
        authorHandle: post2.authorHandle,
        caption: post2.caption,
        mediaType: post2.mediaType,
        mediaUrl: post2.mediaUrl,
        localDrawableKey: post2.localDrawableKey,
        category: post2.category,
        likesCount: post2.likesCount,
        commentsCount: post2.commentsCount,
        viewsCount: post2.viewsCount,
        sharesCount: post2.sharesCount,
        savedOffline: false,
        cachedAtMillis: now,
      },
    ],
    watchHistoryByUid: {},
    favoritesByUid: {},
    stories: [
      {
        id: 'story_seed_amani',
        authorId: demoCreatorA.userId,
        authorName: demoCreatorA.displayName,
        authorHandle: demoCreatorA.handle,
        authorAvatar: demoCreatorA.avatarUrl,
        text: 'Rehearsals for Afro-Fusion Battle Finals start in 10 mins! Drop in LIVE',
        createdAt: now - 1_800_000,
        expiresAt: now + 86_400_000 - 1_800_000,
      },
      {
        id: 'story_seed_kofi',
        authorId: demoCreatorB.userId,
        authorName: demoCreatorB.displayName,
        authorHandle: demoCreatorB.handle,
        authorAvatar: demoCreatorB.avatarUrl,
        text: 'New synth pack + midnight beat session tonight!',
        createdAt: now - 3_600_000,
        expiresAt: now + 86_400_000 - 3_600_000,
      },
    ],
  };
}

export function loadStore(): TalentStoreData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialSeed();
    const parsed = JSON.parse(raw) as Partial<TalentStoreData>;
    const seed = createInitialSeed();
    const now = Date.now();
    // Enforce session expiry on startup — never keep expired sessions active
    // Reject legacy demo sessions. A real Supabase session must contain
    // both provider-issued tokens and a non-expired access-token timestamp.
    const validSession =
      parsed.session?.sessionToken &&
      parsed.session?.refreshToken &&
      parsed.session.expiresAt &&
      parsed.session.expiresAt > now
        ? parsed.session
        : null;
    return {
      ...seed,
      ...parsed,
      session: validSession,
      likedPostIds: parsed.likedPostIds ?? {},
      notInterestedPostIds: parsed.notInterestedPostIds ?? {},
      likedCommentIds: parsed.likedCommentIds ?? {},
      pinnedCommentByPost: parsed.pinnedCommentByPost ?? {},
      drafts: parsed.drafts ?? {},
      followedUids: parsed.followedUids ?? {},
      auditLogs: parsed.auditLogs ?? seed.auditLogs,
      deletionRequests: parsed.deletionRequests ?? [],
      processedIdempotencyKeys: parsed.processedIdempotencyKeys ?? [],
      processedPaymentReferences: parsed.processedPaymentReferences ?? [],
      watchHistoryByUid: parsed.watchHistoryByUid ?? {},
      favoritesByUid: parsed.favoritesByUid ?? {},
      stories: Array.isArray(parsed.stories) ? parsed.stories : seed.stories,
    };
  } catch {
    return createInitialSeed();
  }
}

export function saveStore(data: TalentStoreData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Storage full or unavailable
  }
}

function appendNotification(
  state: TalentStoreData,
  params: {
    recipientId: string;
    senderId: string;
    senderName: string;
    type: NotificationType;
    title: string;
    body: string;
    targetId?: string | null;
  },
): Record<string, AppNotification[]> {
  const existing = state.notifications[params.recipientId] ?? [];
  const next: AppNotification = {
    id: makeId('ntf'),
    recipientId: params.recipientId,
    senderId: params.senderId,
    senderName: params.senderName,
    type: params.type,
    title: params.title,
    body: params.body,
    targetId: params.targetId ?? null,
    read: false,
    createdAt: Date.now(),
  };
  return {
    ...state.notifications,
    [params.recipientId]: [next, ...existing],
  };
}

function appendTransaction(
  state: TalentStoreData,
  params: {
    userId: string;
    type: TransactionType;
    amountUsd: number;
    platformFeeUsd?: number;
    netAmountUsd?: number;
    idempotencyKey?: string | null;
    paymentReference?: string | null;
    description: string;
    referenceLast4?: string | null;
    status?: 'COMPLETED' | 'PENDING' | 'FAILED' | 'REVERSED';
  },
): Record<string, WalletTransaction[]> {
  const existing = state.transactions[params.userId] ?? [];
  const next: WalletTransaction = {
    id: makeId('tx'),
    userId: params.userId,
    type: params.type,
    amountUsd: params.amountUsd,
    platformFeeUsd: params.platformFeeUsd,
    netAmountUsd: params.netAmountUsd,
    idempotencyKey: params.idempotencyKey ?? null,
    paymentReference: params.paymentReference ?? null,
    description: params.description,
    referenceLast4: params.referenceLast4 ?? null,
    status: params.status ?? 'COMPLETED',
    createdAt: Date.now(),
  };
  return {
    ...state.transactions,
    [params.userId]: [next, ...existing],
  };
}

export function bootstrapSession(
  state: TalentStoreData,
  session: AuthSession,
  forceOnboarding: boolean,
): TalentStoreData {
  const now = Date.now();
  const isAdmin = session.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
  const hasProfile = state.profiles.some((p) => p.userId === session.uid);
  const initialRole: UserRole = isAdmin ? 'SUPER_ADMIN' : 'CREATOR';

  const cleanHandle =
    '@' +
    (session.displayName || 'creator')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 18);

  const enrichedSession: AuthSession = {
    ...session,
    sessionToken: session.sessionToken || generateSessionToken(),
    issuedAt: session.issuedAt || now,
    expiresAt: session.expiresAt || now + 1000 * 60 * 60 * 24, // 24h short-lived session
  };

  const profiles = hasProfile
    ? state.profiles.map((profile) =>
        profile.userId === session.uid
          ? {
              ...profile,
              // These flags are not user-editable or locally verifiable.
              isAdultVerified: false,
              monetized: false,
            }
          : profile,
      )
    : [
        {
          id: session.uid,
          userId: session.uid,
          displayName: session.displayName.slice(0, 80) || 'Talent Creator',
          handle: cleanHandle || '@creator',
          bio: 'Music & Acoustic · Talent Unbound',
          websiteUrl: null,
          avatarUrl: session.photoUrl || OFFICIAL_APP_ICON,
          category: 'Music',
          visibility: 'public' as const,
          role: initialRole,
          suspended: false,
          // New accounts start unverified; age and monetization must never be assumed.
          isAdultVerified: false,
          followersCount: 0,
          followingCount: 0,
          totalLikes: 0,
          totalViews: 0,
          verified: false,
          monetized: false,
          createdAt: now,
          updatedAt: now,
        },
        ...state.profiles,
      ];

  const hasPrivate = Boolean(state.privateAccounts[session.uid]);
  const privateAccounts = hasPrivate
    ? {
        ...state.privateAccounts,
        [session.uid]: {
          ...state.privateAccounts[session.uid],
          // Legacy browser balances are not financial truth. Clear them on
          // every authenticated bootstrap; the server-backed tu_* ledger is authoritative.
          walletBalanceUsd: 0,
          adCreditUsd: 0,
          totalEarningsUsd: 0,
        },
      }
    : {
        ...state.privateAccounts,
        [session.uid]: {
          id: 'account',
          userId: session.uid,
          email: session.email,
          phone: null,
          // No fabricated age, wallet funds, ad credits, or creator earnings.
          birthYear: 0,
          twoFactorEnabled: false,
          twoFactorPinHash: null,
          walletBalanceUsd: 0,
          adCreditUsd: 0,
          totalEarningsUsd: 0,
          cardLast4: null,
          cardBrand: null,
          payoutMethod: null,
          smsAlertsEnabled: true,
          emailAlertsEnabled: true,
          pushNotificationsEnabled: true,
          preferredLanguage: state.language,
          blockedUids: [],
          privacySettings: { ...DEFAULT_PRIVACY_SETTINGS },
          createdAt: now,
          updatedAt: now,
        },
      };

  let notifications = state.notifications;
  if (!hasPrivate) {
    const seedNotifs: AppNotification[] = [
      {
        id: makeId('ntf'),
        recipientId: session.uid,
        senderId: 'creator_talent_unbound',
        senderName: 'Talent Unbound Team',
        type: 'SYSTEM',
        title: 'Welcome to Talent Unbound!',
        body: 'Discover talent, publish short-form videos, go LIVE, and connect worldwide.',
        targetId: null,
        read: false,
        createdAt: now - 120_000,
      },
      {
        id: makeId('ntf'),
        recipientId: session.uid,
        senderId: 'creator_amani',
        senderName: 'Amani Creator',
        type: 'FOLLOW',
        title: 'New Follower',
        body: 'Amani Creator started following you 💜',
        targetId: null,
        read: false,
        createdAt: now - 720_000,
      },
      {
        id: makeId('ntf'),
        recipientId: session.uid,
        senderId: 'creator_kofi',
        senderName: 'Kofi Synth',
        type: 'LIKE',
        title: 'New Like',
        body: 'Kofi Synth loved your latest performance!',
        targetId: 'showcase_hero_01',
        read: false,
        createdAt: now - 1_500_000,
      },
    ];
    notifications = {
      ...notifications,
      [session.uid]: seedNotifs,
    };
  }

  let conversations = state.conversations;
  let chatMessages = state.chatMessages;
  const userHasConvs = conversations.some((c) => c.memberUids.includes(session.uid));
  if (!userHasConvs) {
    const seedConvs: Array<{
      otherId: string;
      otherName: string;
      preview: string;
      agoMs: number;
      unread: number;
    }> = [
      {
        otherId: 'creator_talent_unbound',
        otherName: 'Talent Unbound Team',
        preview: 'Welcome to Talent Unbound!',
        agoMs: 120_000,
        unread: 1,
      },
      {
        otherId: 'creator_amani',
        otherName: 'Amani Creator',
        preview: 'Thanks for the support! 💜',
        agoMs: 720_000,
        unread: 1,
      },
      {
        otherId: 'creator_global_fans',
        otherName: 'Global Fans',
        preview: 'Great video! Keep creating.',
        agoMs: 1_500_000,
        unread: 0,
      },
      {
        otherId: 'creator_kofi',
        otherName: 'Kofi Synth',
        preview: 'Let us collab on a new Afrobeats track!',
        agoMs: 3_600_000,
        unread: 1,
      },
      {
        otherId: 'creator_peace',
        otherName: 'Peace Youth',
        preview: 'Together for peace ✌️',
        agoMs: 7_200_000,
        unread: 0,
      },
    ];

    const newConvs: Conversation[] = [];
    const newMsgs: Record<string, ChatMessage[]> = { ...chatMessages };
    for (const item of seedConvs) {
      const sorted = [session.uid, item.otherId].sort();
      const convId = `conv_${sorted[0].slice(0, 14)}_${sorted[1].slice(0, 14)}`;
      newConvs.push({
        id: convId,
        memberUids: sorted,
        participantAId: session.uid,
        participantAName: session.displayName,
        participantBId: item.otherId,
        participantBName: item.otherName,
        lastMessage: item.preview,
        lastSenderId: item.otherId,
        unreadCount: item.unread,
        encrypted: true,
        createdAt: now - item.agoMs - 60_000,
        updatedAt: now - item.agoMs,
      });
      newMsgs[convId] = [
        {
          id: makeId('dm'),
          conversationId: convId,
          memberUids: sorted,
          senderId: item.otherId,
          senderName: item.otherName,
          text: item.preview,
          sharedPostId: null,
          sharedPostTitle: null,
          encrypted: true,
          createdAt: now - item.agoMs,
        },
      ];
    }
    conversations = [...newConvs, ...conversations];
    chatMessages = newMsgs;
  }

  const onboardingDoneByUid = {
    ...state.onboardingDoneByUid,
    [session.uid]: forceOnboarding
      ? false
      : (state.onboardingDoneByUid[session.uid] ?? true),
  };

  return {
    ...state,
    session: enrichedSession,
    profiles,
    privateAccounts,
    notifications,
    conversations,
    chatMessages,
    onboardingDoneByUid,
  };
}

export function isHandleAvailable(
  state: TalentStoreData,
  uid: string,
  rawHandle: string,
): boolean {
  const normalized = normalizeHandle(rawHandle);
  if (normalized.length < 4) return false;
  return !state.profiles.some(
    (p) => p.userId !== uid && p.handle.toLowerCase() === normalized.toLowerCase(),
  );
}

export function updateProfileData(
  state: TalentStoreData,
  uid: string,
  updates: {
    displayName: string;
    handle: string;
    bio: string;
    category: string;
    websiteUrl?: string | null;
    avatarUrl?: string | null;
    location?: string | null;
  },
): { next: TalentStoreData; error?: string } {
  const cleanName = updates.displayName.trim().slice(0, 80);
  const cleanHandle = normalizeHandle(updates.handle);
  if (!cleanName) return { next: state, error: 'Display name required' };
  if (cleanHandle.length < 4)
    return { next: state, error: 'Username must be at least 3 characters' };
  if (!isHandleAvailable(state, uid, cleanHandle)) {
    return { next: state, error: `Username ${cleanHandle} is already taken` };
  }
  let nextWebsiteUrl: string | null | undefined = undefined;
  if (updates.websiteUrl !== undefined) {
    const trimmedUrl = (updates.websiteUrl ?? '').trim();
    if (!trimmedUrl) {
      nextWebsiteUrl = null;
    } else if (!isSafeHttpUrl(trimmedUrl) || trimmedUrl.startsWith('blob:') || trimmedUrl.startsWith('/')) {
      return { next: state, error: 'Website URL must start with https:// or http://' };
    } else {
      nextWebsiteUrl = trimmedUrl.slice(0, 200);
    }
  }
  let nextAvatarUrl: string | null | undefined = undefined;
  if (updates.avatarUrl !== undefined) {
    const trimmedAvatar = (updates.avatarUrl ?? '').trim();
    if (!trimmedAvatar) {
      nextAvatarUrl = null;
    } else if (!isSafeAvatarSrc(trimmedAvatar)) {
      return {
        next: state,
        error: 'Invalid profile photo. Upload a PNG/JPG/WebP image or use an https:// link.',
      };
    } else {
      nextAvatarUrl = trimmedAvatar;
    }
  }
  const now = Date.now();
  const previousProfile = state.profiles.find((p) => p.userId === uid);
  const resolvedAvatar =
    nextAvatarUrl !== undefined
      ? nextAvatarUrl
      : previousProfile?.avatarUrl ?? null;
  const profiles = state.profiles.map((p) =>
    p.userId === uid
      ? {
          ...p,
          displayName: cleanName,
          handle: cleanHandle,
          bio: updates.bio.trim().slice(0, 300),
          category: updates.category.trim().slice(0, 40) || 'Creator',
          websiteUrl: nextWebsiteUrl !== undefined ? nextWebsiteUrl : p.websiteUrl ?? null,
          avatarUrl: resolvedAvatar,
          updatedAt: now,
        }
      : p,
  );
  const posts = state.posts.map((post) =>
    post.authorId === uid
      ? {
          ...post,
          authorName: cleanName,
          authorHandle: cleanHandle,
          authorAvatar: resolvedAvatar,
          updatedAt: now,
        }
      : post,
  );
  const liveStreams = state.liveStreams.map((stream) =>
    stream.hostId === uid
      ? {
          ...stream,
          hostName: cleanName,
          hostHandle: cleanHandle,
          updatedAt: now,
        }
      : stream,
  );
  const session =
    state.session && state.session.uid === uid
      ? {
          ...state.session,
          displayName: cleanName,
          photoUrl: resolvedAvatar,
        }
      : state.session;
  const locationByUid =
    updates.location !== undefined && updates.location !== null
      ? { ...state.locationByUid, [uid]: updates.location }
      : state.locationByUid;

  return {
    next: { ...state, profiles, posts, liveStreams, session, locationByUid },
  };
}

export function saveDraftData(
  state: TalentStoreData,
  uid: string,
  draft: Omit<PostDraft, 'id' | 'updatedAt'> & { id?: string },
): TalentStoreData {
  if (!uid || !state.privateAccounts[uid]) return state;
  const existing = state.drafts[uid] ?? [];
  const nextDraft: PostDraft = {
    id: draft.id || makeId('dft'),
    caption: draft.caption.trim().slice(0, 1000),
    category: draft.category || 'Talent',
    mediaType: draft.mediaType,
    monetizedAd: draft.monetizedAd,
    allowComments: draft.allowComments,
    allowDownloads: draft.allowDownloads,
    updatedAt: Date.now(),
  };
  const filtered = existing.filter((d) => d.id !== nextDraft.id);
  return {
    ...state,
    drafts: {
      ...state.drafts,
      [uid]: [nextDraft, ...filtered].slice(0, 15),
    },
  };
}

export function deleteDraftData(
  state: TalentStoreData,
  uid: string,
  draftId: string,
): TalentStoreData {
  const existing = state.drafts[uid] ?? [];
  return {
    ...state,
    drafts: {
      ...state.drafts,
      [uid]: existing.filter((d) => d.id !== draftId),
    },
  };
}

export function markNotInterestedData(
  state: TalentStoreData,
  uid: string,
  postId: string,
): TalentStoreData {
  if (!uid || !state.privateAccounts[uid]) return state;
  const existing = state.notInterestedPostIds[uid] ?? [];
  if (existing.includes(postId)) return state;
  return {
    ...state,
    notInterestedPostIds: {
      ...state.notInterestedPostIds,
      [uid]: [postId, ...existing].slice(0, 300),
    },
  };
}

export function toggleCommentLikeData(
  state: TalentStoreData,
  uid: string,
  commentId: string,
): TalentStoreData {
  if (!uid || !state.privateAccounts[uid]) return state;
  const existing = state.likedCommentIds[uid] ?? [];
  const next = existing.includes(commentId)
    ? existing.filter((id) => id !== commentId)
    : [commentId, ...existing].slice(0, 500);
  return {
    ...state,
    likedCommentIds: { ...state.likedCommentIds, [uid]: next },
  };
}

export function togglePinCommentData(
  state: TalentStoreData,
  uid: string,
  postId: string,
  commentId: string,
): TalentStoreData {
  if (!uid || !state.privateAccounts[uid]) return state;
  const post = state.posts.find((p) => p.id === postId);
  if (!post || post.authorId !== uid) return state;
  const currentPinned = state.pinnedCommentByPost[postId];
  const nextPinned = { ...state.pinnedCommentByPost };
  if (currentPinned === commentId) {
    delete nextPinned[postId];
  } else {
    nextPinned[postId] = commentId;
  }
  return { ...state, pinnedCommentByPost: nextPinned };
}

export function createPostData(
  state: TalentStoreData,
  uid: string,
  params: {
    caption: string;
    mediaType: MediaType;
    mediaUrl: string | null;
    category: string;
    monetizedAd: boolean;
    visibility?: AudienceVisibility;
    allowComments?: boolean;
    allowDownloads?: boolean;
    hashtags?: string[];
  },
): TalentStoreData {
  const author = state.profiles.find((p) => p.userId === uid);
  if (!uid || !state.privateAccounts[uid] || author?.suspended) return state;
  const safeMediaUrl =
    params.mediaUrl && isSafeHttpUrl(params.mediaUrl) ? params.mediaUrl : null;
  const now = Date.now();
  const customTags = (params.hashtags ?? [])
    .map((t) => t.trim())
    .filter((t) => t.length > 0)
    .map((t) => (t.startsWith('#') ? t : `#${t}`))
    .slice(0, 10);
  const post: SocialPost = {
    id: makeId('post'),
    authorId: uid,
    authorName: author?.displayName || state.session?.displayName || 'Creator',
    authorHandle: author?.handle || '@creator',
    authorAvatar: author?.avatarUrl || state.session?.photoUrl || OFFICIAL_APP_ICON,
    caption: params.caption.trim().slice(0, 1000),
    hashtags:
      customTags.length > 0
        ? customTags
        : ['#TalentUnbound', `#${(params.category || 'Talent').replace(/\s+/g, '')}`],
    soundTitle: `Original Sound - ${author?.displayName || 'Talent Unbound'}`,
    mediaType: params.mediaType,
    mediaUrl: safeMediaUrl,
    localDrawableKey: safeMediaUrl ? null : 'img_hero_creator',
    category: params.category || 'Talent',
    visibility: params.visibility ?? 'public',
    allowComments: params.allowComments ?? true,
    allowDownloads: params.allowDownloads ?? true,
    likesCount: 0,
    commentsCount: 0,
    viewsCount: 1,
    sharesCount: 0,
    boosted: false,
    sponsored: false,
    monetizedAd: params.monetizedAd,
    createdAt: now,
    updatedAt: now,
  };
  return {
    ...state,
    posts: [post, ...state.posts],
  };
}

export function likePostData(
  state: TalentStoreData,
  uid: string,
  postId: string,
): TalentStoreData {
  if (!uid || !state.privateAccounts[uid]) return state;
  const post = state.posts.find((p) => p.id === postId);
  if (!post || post.visibility !== 'public') return state;
  const userLiked = state.likedPostIds[uid] ?? [];
  const alreadyLiked = userLiked.includes(postId);
  const delta = alreadyLiked ? -1 : 1;
  const now = Date.now();
  const nextUserLiked = alreadyLiked
    ? userLiked.filter((id) => id !== postId)
    : [postId, ...userLiked];

  const posts = state.posts.map((p) =>
    p.id === postId
      ? {
          ...p,
          likesCount: Math.max(0, p.likesCount + delta),
          viewsCount: alreadyLiked ? p.viewsCount : p.viewsCount + 1,
          updatedAt: now,
        }
      : p,
  );
  const profiles = state.profiles.map((p) =>
    p.userId === post.authorId
      ? {
          ...p,
          totalLikes: Math.max(0, p.totalLikes + delta),
          totalViews: alreadyLiked ? p.totalViews : p.totalViews + 1,
          updatedAt: now,
        }
      : p,
  );
  let notifications = state.notifications;
  if (!alreadyLiked && post.authorId !== uid) {
    notifications = appendNotification(
      { ...state, notifications },
      {
        recipientId: post.authorId,
        senderId: uid,
        senderName: state.session?.displayName || 'Fan',
        type: 'LIKE',
        title: 'New Like',
        body: `${state.session?.displayName || 'Someone'} liked your ${post.mediaType.toLowerCase()} post.`,
        targetId: post.id,
      },
    );
  }
  return {
    ...state,
    posts,
    profiles,
    notifications,
    likedPostIds: { ...state.likedPostIds, [uid]: nextUserLiked },
  };
}

export function sharePostData(
  state: TalentStoreData,
  postId: string,
): TalentStoreData {
  const post = state.posts.find((p) => p.id === postId);
  if (!post) return state;
  const now = Date.now();
  return {
    ...state,
    posts: state.posts.map((p) =>
      p.id === postId
        ? { ...p, sharesCount: p.sharesCount + 1, viewsCount: p.viewsCount + 1, updatedAt: now }
        : p,
    ),
    profiles: state.profiles.map((p) =>
      p.userId === post.authorId
        ? { ...p, totalViews: p.totalViews + 1, updatedAt: now }
        : p,
    ),
  };
}

export function addCommentData(
  state: TalentStoreData,
  uid: string,
  postId: string,
  text: string,
): TalentStoreData {
  const post = state.posts.find((p) => p.id === postId);
  const actor = state.profiles.find((p) => p.userId === uid);
  if (!uid || !state.privateAccounts[uid] || !post || !text.trim() || actor?.suspended) return state;
  const now = Date.now();
  const comment: PostComment = {
    id: makeId('cmt'),
    postId,
    postVisibility: 'public',
    authorId: uid,
    authorName: state.session?.displayName || 'Creator',
    text: text.trim().slice(0, 500),
    createdAt: now,
  };
  const comments = {
    ...state.comments,
    [postId]: [...(state.comments[postId] ?? []), comment],
  };
  const posts = state.posts.map((p) =>
    p.id === postId
      ? { ...p, commentsCount: p.commentsCount + 1, updatedAt: now }
      : p,
  );
  let notifications = state.notifications;
  if (post.authorId !== uid) {
    notifications = appendNotification(
      { ...state, notifications },
      {
        recipientId: post.authorId,
        senderId: uid,
        senderName: state.session?.displayName || 'Creator',
        type: 'COMMENT',
        title: 'New Comment',
        body: comment.text.slice(0, 120),
        targetId: postId,
      },
    );
  }
  return { ...state, comments, posts, notifications };
}

export function toggleSaveOfflineData(
  state: TalentStoreData,
  post: SocialPost,
  saved: boolean,
): TalentStoreData {
  const existingIdx = state.offlinePosts.findIndex((p) => p.postId === post.id);
  const entry: CachedPostEntity = {
    postId: post.id,
    authorId: post.authorId,
    authorName: post.authorName,
    authorHandle: post.authorHandle,
    caption: post.caption,
    mediaType: post.mediaType,
    mediaUrl: post.mediaUrl,
    localDrawableKey: post.localDrawableKey,
    category: post.category,
    likesCount: post.likesCount,
    commentsCount: post.commentsCount,
    viewsCount: post.viewsCount,
    sharesCount: post.sharesCount,
    savedOffline: saved,
    cachedAtMillis: Date.now(),
  };
  const offlinePosts = [...state.offlinePosts];
  if (existingIdx >= 0) {
    offlinePosts[existingIdx] = entry;
  } else {
    offlinePosts.unshift(entry);
  }
  return { ...state, offlinePosts };
}

export function followCreatorData(
  state: TalentStoreData,
  uid: string,
  targetUid: string,
): TalentStoreData {
  if (!uid || !state.privateAccounts[uid] || uid === targetUid) return state;
  const currentFollowed = state.followedUids[uid] ?? [];
  const alreadyFollowing = currentFollowed.includes(targetUid);
  const delta = alreadyFollowing ? -1 : 1;
  const now = Date.now();
  const nextFollowed = alreadyFollowing
    ? currentFollowed.filter((id) => id !== targetUid)
    : [targetUid, ...currentFollowed];

  const profiles = state.profiles.map((p) => {
    if (p.userId === targetUid) {
      return { ...p, followersCount: Math.max(0, p.followersCount + delta), updatedAt: now };
    }
    if (p.userId === uid) {
      return { ...p, followingCount: Math.max(0, p.followingCount + delta), updatedAt: now };
    }
    return p;
  });

  const notifications = !alreadyFollowing
    ? appendNotification(state, {
        recipientId: targetUid,
        senderId: uid,
        senderName: state.session?.displayName || 'Creator',
        type: 'FOLLOW',
        title: 'New Follower',
        body: `${state.session?.displayName || 'A creator'} started following you.`,
      })
    : state.notifications;

  return {
    ...state,
    profiles,
    notifications,
    followedUids: { ...state.followedUids, [uid]: nextFollowed },
  };
}

export function startLiveStreamData(
  state: TalentStoreData,
  uid: string,
  title: string,
  category: string,
): { next: TalentStoreData; streamId: string } {
  if (!uid || !state.privateAccounts[uid]) return { next: state, streamId: '' };
  const host = state.profiles.find((p) => p.userId === uid);
  if (host?.suspended) return { next: state, streamId: '' };
  const streamId = makeId('live');
  const now = Date.now();
  const stream: LiveStream = {
    id: streamId,
    hostId: uid,
    hostName: host?.displayName || state.session?.displayName || 'Creator',
    hostHandle: host?.handle || '@creator',
    title: title.trim().slice(0, 140),
    category: category || 'Talent',
    status: 'LIVE',
    visibility: 'public',
    localDrawableKey: 'img_live_stage',
    viewerCount: 1,
    giftsTotalUsd: 0,
    createdAt: now,
    updatedAt: now,
  };
  return {
    streamId,
    next: {
      ...state,
      liveStreams: [stream, ...state.liveStreams],
    },
  };
}

export function endLiveStreamData(
  state: TalentStoreData,
  streamId: string,
): TalentStoreData {
  const now = Date.now();
  return {
    ...state,
    liveStreams: state.liveStreams.map((s) =>
      s.id === streamId ? { ...s, status: 'ENDED', updatedAt: now } : s,
    ),
  };
}

export function sendLiveMessageData(
  state: TalentStoreData,
  uid: string,
  streamId: string,
  text: string,
): TalentStoreData {
  const sender = state.profiles.find((p) => p.userId === uid);
  if (!uid || !state.privateAccounts[uid] || !text.trim() || sender?.suspended) return state;
  const msg: LiveMessage = {
    id: makeId('lmsg'),
    streamId,
    visibility: 'public',
    senderId: uid,
    senderName: state.session?.displayName || 'Viewer',
    text: text.trim().slice(0, 300),
    gift: false,
    giftName: null,
    giftAmountUsd: 0,
    createdAt: Date.now(),
  };
  return {
    ...state,
    liveMessages: {
      ...state.liveMessages,
      [streamId]: [...(state.liveMessages[streamId] ?? []), msg],
    },
  };
}

export function sendVirtualGiftData(
  state: TalentStoreData,
  uid: string,
  stream: LiveStream,
  gift: VirtualGift,
  idempotencyKey?: string,
): { next: TalentStoreData; error?: string } {
  const senderProfile = state.profiles.find((p) => p.userId === uid);
  if (senderProfile?.suspended) {
    return { next: state, error: 'Suspended accounts cannot send gifts' };
  }
  const acct = state.privateAccounts[uid];
  if (!acct) {
    return { next: state, error: 'Account not found' };
  }
  const canonicalStream = state.liveStreams.find((s) => s.id === stream.id);
  if (!canonicalStream || canonicalStream.status !== 'LIVE') {
    return { next: state, error: 'Stream has ended' };
  }
  // Never trust client-supplied gift price: resolve from canonical catalog
  const catalogGift = GIFT_CATALOG.find((g) => g.id === gift.id);
  if (!catalogGift) {
    return { next: state, error: 'Invalid gift item' };
  }
  // Idempotency guard prevents duplicate gift charges
  if (idempotencyKey && state.processedIdempotencyKeys.includes(idempotencyKey)) {
    return { next: state, error: 'Duplicate gift transaction ignored' };
  }
  const split = calculateFinancialSplit(catalogGift.priceUsd, PLATFORM_FEE_RATE);
  const balance = acct.walletBalanceUsd ?? 0;
  if (balance < split.grossUsd) {
    return {
      next: state,
      error: `Insufficient wallet balance ($${balance.toFixed(2)}). Please deposit via Card in Studio.`,
    };
  }
  const now = Date.now();
  const nextSenderBalance = Number(((Math.round(balance * 100) - Math.round(split.grossUsd * 100)) / 100).toFixed(2));
  const nextPrivateAccounts: Record<string, PrivateAccount> = {
    ...state.privateAccounts,
  };
  nextPrivateAccounts[uid] = {
    ...acct,
    walletBalanceUsd: nextSenderBalance,
    totalEarningsUsd:
      canonicalStream.hostId === uid
        ? Number(((Math.round(acct.totalEarningsUsd * 100) + Math.round(split.netAmountUsd * 100)) / 100).toFixed(2))
        : acct.totalEarningsUsd,
    updatedAt: now,
  };

  // Credit recipient creator (85% net after 15% platform fee)
  let transactions = appendTransaction(state, {
    userId: uid,
    type: 'GIFT_SENT',
    amountUsd: split.grossUsd,
    platformFeeUsd: split.platformFeeUsd,
    netAmountUsd: split.netAmountUsd,
    idempotencyKey: idempotencyKey ?? null,
    description: `Sent ${catalogGift.emoji} ${catalogGift.name} to ${canonicalStream.hostName} (15% platform fee: $${split.platformFeeUsd.toFixed(2)})`,
  });

  if (canonicalStream.hostId !== uid) {
    const existingHostAcct = nextPrivateAccounts[canonicalStream.hostId];
    if (existingHostAcct) {
      nextPrivateAccounts[canonicalStream.hostId] = {
        ...existingHostAcct,
        totalEarningsUsd: Number(
          ((Math.round(existingHostAcct.totalEarningsUsd * 100) + Math.round(split.netAmountUsd * 100)) / 100).toFixed(2),
        ),
        updatedAt: now,
      };
    }
    transactions = appendTransaction(
      { ...state, transactions },
      {
        userId: canonicalStream.hostId,
        type: 'GIFT_EARNED',
        amountUsd: split.netAmountUsd,
        platformFeeUsd: split.platformFeeUsd,
        netAmountUsd: split.netAmountUsd,
        idempotencyKey: idempotencyKey ? `${idempotencyKey}:credit` : null,
        description: `Received ${catalogGift.emoji} ${catalogGift.name} (net 85% after 15% fee)`,
      },
    );
  }

  transactions = appendTransaction(
    { ...state, transactions },
    {
      userId: canonicalStream.hostId,
      type: 'PLATFORM_FEE',
      amountUsd: split.platformFeeUsd,
      platformFeeUsd: split.platformFeeUsd,
      netAmountUsd: 0,
      idempotencyKey: idempotencyKey ? `${idempotencyKey}:fee` : null,
      description: `Talent Unbound 15% platform fee (${catalogGift.name})`,
    },
  );

  const liveStreams = state.liveStreams.map((s) =>
    s.id === canonicalStream.id
      ? {
          ...s,
          giftsTotalUsd: Number(
            ((Math.round(s.giftsTotalUsd * 100) + Math.round(split.grossUsd * 100)) / 100).toFixed(2),
          ),
          updatedAt: now,
        }
      : s,
  );
  const msg: LiveMessage = {
    id: makeId('gift'),
    streamId: canonicalStream.id,
    visibility: 'public',
    senderId: uid,
    senderName: state.session?.displayName || 'Supporter',
    text: `Sent ${catalogGift.emoji} ${catalogGift.name} ($${split.grossUsd.toFixed(2)})!`,
    gift: true,
    giftName: catalogGift.name,
    giftAmountUsd: split.grossUsd,
    createdAt: now,
  };
  const liveMessages = {
    ...state.liveMessages,
    [canonicalStream.id]: [...(state.liveMessages[canonicalStream.id] ?? []), msg],
  };
  let notifications = state.notifications;
  if (canonicalStream.hostId !== uid) {
    notifications = appendNotification(
      { ...state, notifications },
      {
        recipientId: canonicalStream.hostId,
        senderId: uid,
        senderName: state.session?.displayName || 'Supporter',
        type: 'GIFT',
        title: 'Virtual Gift Received!',
        body: `You received ${catalogGift.emoji} ${catalogGift.name} ($${split.netAmountUsd.toFixed(2)} net after 15% fee).`,
        targetId: canonicalStream.id,
      },
    );
  }
  const processedIdempotencyKeys = idempotencyKey
    ? [idempotencyKey, ...state.processedIdempotencyKeys].slice(0, 500)
    : state.processedIdempotencyKeys;
  return {
    next: {
      ...state,
      privateAccounts: nextPrivateAccounts,
      transactions,
      liveStreams,
      liveMessages,
      notifications,
      processedIdempotencyKeys,
    },
  };
}

export function getOrCreateConversationData(
  state: TalentStoreData,
  uid: string,
  otherUser: PublicProfile,
): { next: TalentStoreData; convId: string } {
  const sorted = [uid, otherUser.userId].sort();
  const convId = `conv_${sorted[0].slice(0, 14)}_${sorted[1].slice(0, 14)}`;
  const existing = state.conversations.find((c) => c.id === convId);
  if (existing) {
    return { next: state, convId };
  }
  const now = Date.now();
  const conv: Conversation = {
    id: convId,
    memberUids: sorted,
    participantAId: uid,
    participantAName: state.session?.displayName || 'Creator',
    participantBId: otherUser.userId,
    participantBName: otherUser.displayName,
    lastMessage: 'Encrypted chat started',
    lastSenderId: uid,
    unreadCount: 0,
    encrypted: true,
    createdAt: now,
    updatedAt: now,
  };
  return {
    convId,
    next: {
      ...state,
      conversations: [conv, ...state.conversations],
    },
  };
}

export function markConversationReadData(
  state: TalentStoreData,
  convId: string,
): TalentStoreData {
  return {
    ...state,
    conversations: state.conversations.map((c) =>
      c.id === convId ? { ...c, unreadCount: 0 } : c,
    ),
  };
}

export function sendDirectMessageData(
  state: TalentStoreData,
  uid: string,
  conv: Conversation,
  text: string,
): TalentStoreData {
  const sender = state.profiles.find((p) => p.userId === uid);
  if (!uid || !state.privateAccounts[uid] || !text.trim() || sender?.suspended || !conv.memberUids.includes(uid)) return state;
  const now = Date.now();
  const msg: ChatMessage = {
    id: makeId('dm'),
    conversationId: conv.id,
    memberUids: conv.memberUids,
    senderId: uid,
    senderName: state.session?.displayName || 'Creator',
    text: text.trim().slice(0, 1000),
    sharedPostId: null,
    sharedPostTitle: null,
    encrypted: true,
    createdAt: now,
  };
  const chatMessages = {
    ...state.chatMessages,
    [conv.id]: [...(state.chatMessages[conv.id] ?? []), msg],
  };
  const conversations = state.conversations
    .map((c) =>
      c.id === conv.id
        ? {
            ...c,
            lastMessage: msg.text.slice(0, 490),
            lastSenderId: uid,
            unreadCount: 0,
            updatedAt: now,
          }
        : c,
    )
    .sort((a, b) => b.updatedAt - a.updatedAt);

  return { ...state, chatMessages, conversations };
}

export function recordWatchHistoryData(
  state: TalentStoreData,
  uid: string,
  postId: string,
): TalentStoreData {
  if (!uid || !state.privateAccounts[uid] || !postId) return state;
  const existing = state.watchHistoryByUid[uid] ?? [];
  const next = [postId, ...existing.filter((id) => id !== postId)].slice(0, 100);
  return {
    ...state,
    watchHistoryByUid: {
      ...state.watchHistoryByUid,
      [uid]: next,
    },
  };
}

export function toggleFavoritePostData(
  state: TalentStoreData,
  uid: string,
  postId: string,
): TalentStoreData {
  if (!uid || !state.privateAccounts[uid] || !postId) return state;
  const existing = state.favoritesByUid[uid] ?? [];
  const next = existing.includes(postId)
    ? existing.filter((id) => id !== postId)
    : [postId, ...existing].slice(0, 200);
  return {
    ...state,
    favoritesByUid: {
      ...state.favoritesByUid,
      [uid]: next,
    },
  };
}

export function addStoryData(
  state: TalentStoreData,
  uid: string,
  text: string,
): TalentStoreData {
  const clean = text.trim().slice(0, 220);
  if (!uid || !state.privateAccounts[uid] || !clean) return state;
  const author = state.profiles.find((p) => p.userId === uid);
  if (author?.suspended) return state;
  const now = Date.now();
  const story: CreatorStory = {
    id: makeId('sty'),
    authorId: uid,
    authorName: author?.displayName || state.session?.displayName || 'Creator',
    authorHandle: author?.handle || '@creator',
    authorAvatar: author?.avatarUrl || state.session?.photoUrl || OFFICIAL_APP_ICON,
    text: clean,
    createdAt: now,
    expiresAt: now + 86_400_000,
  };
  return {
    ...state,
    stories: [story, ...state.stories.filter((s) => s.expiresAt > now)].slice(0, 30),
  };
}

export function toggleMuteUserData(
  state: TalentStoreData,
  uid: string,
  targetUid: string,
): TalentStoreData {
  const acct = state.privateAccounts[uid];
  if (!acct || uid === targetUid) return state;
  const current = acct.mutedUids ?? [];
  const next = current.includes(targetUid)
    ? current.filter((id) => id !== targetUid)
    : [...current, targetUid];
  return {
    ...state,
    privateAccounts: {
      ...state.privateAccounts,
      [uid]: { ...acct, mutedUids: next, updatedAt: Date.now() },
    },
  };
}

export function toggleDeactivateAccountData(
  state: TalentStoreData,
  uid: string,
  deactivated: boolean,
): TalentStoreData {
  const acct = state.privateAccounts[uid];
  if (!acct) return state;
  return {
    ...state,
    privateAccounts: {
      ...state.privateAccounts,
      [uid]: { ...acct, deactivated, updatedAt: Date.now() },
    },
  };
}

export function markAllNotificationsReadData(
  state: TalentStoreData,
  uid: string,
): TalentStoreData {
  if (!uid || !state.privateAccounts[uid]) return state;
  const list = state.notifications[uid] ?? [];
  return {
    ...state,
    notifications: {
      ...state.notifications,
      [uid]: list.map((n) => (n.read ? n : { ...n, read: true })),
    },
  };
}

export function buildUserDataExport(
  state: TalentStoreData,
  uid: string,
): Record<string, unknown> {
  const profile = state.profiles.find((p) => p.userId === uid) ?? null;
  const acct = state.privateAccounts[uid] ?? null;
  const safeAccount = acct
    ? {
        email: acct.email,
        phone: acct.phone,
        preferredLanguage: acct.preferredLanguage,
        twoFactorEnabled: acct.twoFactorEnabled,
        walletBalanceUsd: acct.walletBalanceUsd,
        adCreditUsd: acct.adCreditUsd,
        totalEarningsUsd: acct.totalEarningsUsd,
        blockedCount: acct.blockedUids.length,
        mutedCount: (acct.mutedUids ?? []).length,
        deactivated: Boolean(acct.deactivated),
        privacySettings: acct.privacySettings ?? DEFAULT_PRIVACY_SETTINGS,
        createdAt: acct.createdAt,
        updatedAt: acct.updatedAt,
      }
    : null;
  return {
    exportedAt: new Date().toISOString(),
    app: 'Talent Unbound (Web PWA)',
    profile,
    account: safeAccount,
    posts: state.posts.filter((p) => p.authorId === uid),
    drafts: state.drafts[uid] ?? [],
    watchHistoryPostIds: state.watchHistoryByUid[uid] ?? [],
    favoritePostIds: state.favoritesByUid[uid] ?? [],
    likedPostIds: state.likedPostIds[uid] ?? [],
    followedUids: state.followedUids[uid] ?? [],
    transactions: state.transactions[uid] ?? [],
    notifications: state.notifications[uid] ?? [],
    adCampaigns: state.adCampaigns.filter((c) => c.userId === uid),
  };
}
