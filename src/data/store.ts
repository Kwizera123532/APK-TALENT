import {
  DEFAULT_PRIVACY_SETTINGS,
  GIFT_CATALOG,
  OFFICIAL_APP_ICON,
  PLATFORM_FEE_RATE,
  type AdCampaign,
  type AppLanguage,
  type AppNotification,
  type ArtistSound,
  type AudienceVisibility,
  type AuditLogEntry,
  type AuthCredentialRecord,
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
  type SoundSubmission,
  type StoryCleanupLog,
  type TransactionType,
  type UserRole,
  type VirtualGift,
  type WalletTransaction,
} from '../types/talent';
import { normalizeHandle } from '../utils/authValidators';
import { isValidStoryStoragePath, STORY_TTL_MS } from '../utils/ledgerUtils';
import {
  calculateFinancialSplit,
  generateSessionToken,
  isSafeAvatarSrc,
  isSafeHttpUrl,
} from '../utils/securityPolicy';
import { hashPin, verifyPin } from '../utils/securityUtils';
import {
  DEFAULT_PLATFORM_CONFIG,
  type AgeIdentityVerification,
  type AiSupportMessage,
  type AppealRecord,
  type BankPayoutRequest,
  type CoinLedgerEntry,
  type CoinWallet,
  type HumanSupportAssignment,
  type HumanSupportMessage,
  type HumanSupportTicket,
  type PartnerApplication,
  type PlatformConfiguration,
  type PremiumSubscription,
  type QualificationPeriod,
  type QualifiedViewEvent,
  type VerificationApplication,
} from '../utils/monetizationUtils';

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
  authCredentialsByEmail: Record<string, AuthCredentialRecord>;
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
  storyCleanupLogs: StoryCleanupLog[];
  artistSounds: ArtistSound[];
  soundSubmissions: SoundSubmission[];
  ageVerifications?: Record<string, AgeIdentityVerification>;
  qualificationPeriods?: Record<string, QualificationPeriod>;
  qualificationHistory?: QualificationPeriod[];
  partnerApplications?: PartnerApplication[];
  qualifiedViewEvents?: QualifiedViewEvent[];
  premiumSubscriptions?: Record<string, PremiumSubscription>;
  verificationApplications?: VerificationApplication[];
  coinWallets?: Record<string, CoinWallet>;
  coinLedger?: CoinLedgerEntry[];
  bankWithdrawals?: BankPayoutRequest[];
  appeals?: AppealRecord[];
  aiSupportMessages?: Record<string, AiSupportMessage[]>;
  supportTickets?: HumanSupportTicket[];
  supportMessages?: Record<string, HumanSupportMessage[]>;
  supportAssignments?: HumanSupportAssignment[];
  platformConfig?: PlatformConfiguration;
}

const STORAGE_KEY = 'talent_unbound_store_v3';
const LEGACY_STORAGE_KEYS = ['talent_unbound_store_v1', 'talent_unbound_store_v2'];

function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${rand}`;
}

export function detectDefaultAppLanguage(
  localeInput?: string | ReadonlyArray<string>,
): AppLanguage {
  const candidates: string[] = [];
  if (typeof localeInput === 'string') {
    candidates.push(localeInput);
  } else if (Array.isArray(localeInput)) {
    candidates.push(...localeInput);
  } else if (typeof navigator !== 'undefined') {
    if (Array.isArray(navigator.languages)) {
      candidates.push(...navigator.languages);
    }
    if (navigator.language) {
      candidates.push(navigator.language);
    }
  }
  for (const raw of candidates) {
    const primary = String(raw ?? '').trim().toLowerCase().split(/[-_]/)[0];
    if (primary === 'fr') return 'fr';
    if (primary === 'es') return 'es';
    if (primary === 'sw') return 'sw';
    if (primary === 'en') return 'en';
  }
  return 'en';
}

export function createInitialSeed(): TalentStoreData {
  return {
    session: null,
    language: detectDefaultAppLanguage(),
    darkTheme: true,
    onboardingDoneByUid: {},
    locationByUid: {},
    interestsByUid: {},
    birthDateByUid: {},
    authCredentialsByEmail: {},
    profiles: [],
    privateAccounts: {},
    notifications: {},
    transactions: {},
    posts: [],
    likedPostIds: {},
    notInterestedPostIds: {},
    likedCommentIds: {},
    pinnedCommentByPost: {},
    drafts: {},
    followedUids: {},
    comments: {},
    liveStreams: [],
    liveMessages: {},
    conversations: [],
    chatMessages: {},
    adCampaigns: [],
    reports: [],
    auditLogs: [],
    deletionRequests: [],
    processedIdempotencyKeys: [],
    processedPaymentReferences: [],
    offlinePosts: [],
    watchHistoryByUid: {},
    favoritesByUid: {},
    stories: [],
    storyCleanupLogs: [],
    artistSounds: [],
    soundSubmissions: [],
    ageVerifications: {},
    qualificationPeriods: {},
    qualificationHistory: [],
    partnerApplications: [],
    qualifiedViewEvents: [],
    premiumSubscriptions: {},
    verificationApplications: [],
    coinWallets: {},
    coinLedger: [],
    bankWithdrawals: [],
    appeals: [],
    aiSupportMessages: {},
    supportTickets: [],
    supportMessages: {},
    supportAssignments: [],
    platformConfig: { ...DEFAULT_PLATFORM_CONFIG },
  };
}

export function loadStore(): TalentStoreData {
  try {
    // Purge legacy demo-seeded storage versions so the app cleanly starts at zero
    for (const legacyKey of LEGACY_STORAGE_KEYS) {
      if (localStorage.getItem(legacyKey) !== null) {
        localStorage.removeItem(legacyKey);
      }
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialSeed();
    const parsed = JSON.parse(raw) as Partial<TalentStoreData>;
    const seed = createInitialSeed();
    const now = Date.now();
    // Supabase Auth is the only authority for identity and sessions.
    // Posts, wallets, payment history and subscription entitlements are loaded
    // from server APIs and must never be restored from browser storage.
    const hydrated: TalentStoreData = {
      ...seed,
      ...parsed,
      session: null,
      authCredentialsByEmail: {},
      profiles: [],
      privateAccounts: {},
      likedPostIds: parsed.likedPostIds ?? {},
      notInterestedPostIds: parsed.notInterestedPostIds ?? {},
      likedCommentIds: parsed.likedCommentIds ?? {},
      pinnedCommentByPost: parsed.pinnedCommentByPost ?? {},
      drafts: parsed.drafts ?? {},
      followedUids: parsed.followedUids ?? {},
      auditLogs: parsed.auditLogs ?? [],
      deletionRequests: parsed.deletionRequests ?? [],
      processedIdempotencyKeys: parsed.processedIdempotencyKeys ?? [],
      processedPaymentReferences: parsed.processedPaymentReferences ?? [],
      watchHistoryByUid: parsed.watchHistoryByUid ?? {},
      favoritesByUid: parsed.favoritesByUid ?? {},
      stories: Array.isArray(parsed.stories) ? parsed.stories : [],
      storyCleanupLogs: Array.isArray(parsed.storyCleanupLogs) ? parsed.storyCleanupLogs : [],
      artistSounds: Array.isArray(parsed.artistSounds) ? parsed.artistSounds : [],
      soundSubmissions: Array.isArray(parsed.soundSubmissions) ? parsed.soundSubmissions : [],
      ageVerifications: parsed.ageVerifications ?? {},
      qualificationPeriods: parsed.qualificationPeriods ?? {},
      qualificationHistory: Array.isArray(parsed.qualificationHistory) ? parsed.qualificationHistory : [],
      partnerApplications: Array.isArray(parsed.partnerApplications) ? parsed.partnerApplications : [],
      qualifiedViewEvents: Array.isArray(parsed.qualifiedViewEvents) ? parsed.qualifiedViewEvents : [],
      premiumSubscriptions: parsed.premiumSubscriptions ?? {},
      verificationApplications: Array.isArray(parsed.verificationApplications) ? parsed.verificationApplications : [],
      coinWallets: parsed.coinWallets ?? {},
      coinLedger: Array.isArray(parsed.coinLedger) ? parsed.coinLedger : [],
      bankWithdrawals: Array.isArray(parsed.bankWithdrawals) ? parsed.bankWithdrawals : [],
      appeals: Array.isArray(parsed.appeals) ? parsed.appeals : [],
      aiSupportMessages: parsed.aiSupportMessages ?? {},
      supportTickets: Array.isArray(parsed.supportTickets) ? parsed.supportTickets : [],
      supportMessages: parsed.supportMessages ?? {},
      supportAssignments: Array.isArray(parsed.supportAssignments) ? parsed.supportAssignments : [],
      platformConfig: parsed.platformConfig
        ? { ...DEFAULT_PLATFORM_CONFIG, ...parsed.platformConfig }
        : { ...DEFAULT_PLATFORM_CONFIG },
      // Never hydrate authoritative production data from localStorage.
      posts: [],
      offlinePosts: [],
      transactions: {},
      processedPaymentReferences: [],
      processedIdempotencyKeys: [],
      premiumSubscriptions: {},
      coinWallets: {},
      coinLedger: [],
      bankWithdrawals: [],
    };
    return pruneExpiredStoriesData(hydrated, now).next;
  } catch {
    return createInitialSeed();
  }
}

export function saveStore(data: TalentStoreData): void {
  try {
    const localPreferencesOnly: TalentStoreData = {
      ...data,
      // Supabase Auth, posts, wallets, payment records and subscriptions are
      // server-authoritative; localStorage is not their database or fallback.
      session: null,
      authCredentialsByEmail: {},
      profiles: [],
      privateAccounts: {},
      posts: [],
      offlinePosts: [],
      transactions: {},
      processedPaymentReferences: [],
      processedIdempotencyKeys: [],
      premiumSubscriptions: {},
      coinWallets: {},
      coinLedger: [],
      bankWithdrawals: [],
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(localPreferencesOnly));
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
  preferredHandle?: string,
  options?: {
    verifiedBootstrapRole?: UserRole;
    verifiedCreator?: boolean;
    suspended?: boolean;
    syncServerRole?: boolean;
  },
): TalentStoreData {
  const now = Date.now();
  const hasProfile = state.profiles.some((p) => p.userId === session.uid);
  // SECURITY: Never auto-grant SUPER_ADMIN based solely on email address.
  // Elevated roles MUST come from the verified server-side bootstrap / tu_user_roles table.
  const initialRole: UserRole = options?.verifiedBootstrapRole ?? 'CREATOR';
  const initialVerified =
    options?.verifiedCreator ?? (initialRole === 'SUPER_ADMIN');
  const initialSuspended = Boolean(options?.suspended);

  const normalizedPreferred = preferredHandle ? normalizeHandle(preferredHandle) : '';
  const fallbackHandle =
    '@' +
    (session.displayName || 'creator')
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '')
      .slice(0, 18);
  const cleanHandle =
    normalizedPreferred.length >= 4
      ? normalizedPreferred
      : fallbackHandle.length >= 4
        ? fallbackHandle
        : '@creator';

  const enrichedSession: AuthSession = {
    ...session,
    sessionToken: session.sessionToken || generateSessionToken(),
    issuedAt: session.issuedAt || now,
    expiresAt: session.expiresAt || now + 1000 * 60 * 60 * 24, // 24h short-lived session
  };

  const profiles = hasProfile
    ? options?.syncServerRole
      ? state.profiles.map((p) =>
          p.userId === session.uid
            ? {
                ...p,
                role: initialRole,
                verified: initialVerified || p.verified,
                suspended: initialSuspended,
                updatedAt: now,
              }
            : p,
        )
      : state.profiles
    : [
        {
          id: session.uid,
          userId: session.uid,
          displayName: session.displayName.trim().slice(0, 80) || 'Creator',
          handle: cleanHandle,
          bio: '',
          websiteUrl: null,
          avatarUrl: session.photoUrl || OFFICIAL_APP_ICON,
          category: 'Creator',
          visibility: 'public' as const,
          role: initialRole,
          suspended: initialSuspended,
          isAdultVerified: true,
          followersCount: 0,
          followingCount: 0,
          totalLikes: 0,
          totalViews: 0,
          verified: initialVerified,
          monetized: false,
          createdAt: now,
          updatedAt: now,
        },
        ...state.profiles,
      ];

  const hasPrivate = Boolean(state.privateAccounts[session.uid]);
  const privateAccounts = hasPrivate
    ? state.privateAccounts
    : {
        ...state.privateAccounts,
        [session.uid]: {
          id: 'account',
          userId: session.uid,
          email: session.email,
          phone: null,
          birthYear: null,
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

  const notifications = hasPrivate
    ? state.notifications
    : {
        ...state.notifications,
        [session.uid]: state.notifications[session.uid] ?? [],
      };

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
    onboardingDoneByUid,
  };
}

export async function registerAccountData(
  state: TalentStoreData,
  input: {
    displayName: string;
    handle: string;
    email: string;
    password: string;
  },
): Promise<{ next: TalentStoreData; uid?: string; error?: string }> {
  const displayName = input.displayName.trim().slice(0, 80);
  const email = input.email.trim().toLowerCase();
  const handle = normalizeHandle(input.handle);
  const password = input.password;

  if (!displayName || displayName.length < 2) {
    return { next: state, error: 'Jina la akaunti linahitajika (angalau herufi 2).' };
  }
  if (handle.length < 4) {
    return { next: state, error: 'Username (@handle) lazima iwe na angalau herufi 3.' };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { next: state, error: 'Ingiza barua pepe (email) sahihi.' };
  }
  if (password.length < 6) {
    return { next: state, error: 'Nenosiri (password) lazima liwe na angalau herufi 6.' };
  }

  const creds = state.authCredentialsByEmail ?? {};
  if (creds[email]) {
    return { next: state, error: 'Barua pepe hii tayari ina akaunti. Tafadhali ingia.' };
  }
  const handleTaken = state.profiles.some(
    (p) => p.handle.toLowerCase() === handle.toLowerCase(),
  );
  if (handleTaken) {
    return { next: state, error: `Username ${handle} tayari inatumika.` };
  }

  const uid = makeId('usr');
  const passwordHash = await hashPin(password);
  const now = Date.now();

  const record: AuthCredentialRecord = {
    uid,
    email,
    displayName,
    handle,
    passwordHash,
    createdAt: now,
  };

  const session: AuthSession = {
    uid,
    email,
    displayName,
    photoUrl: OFFICIAL_APP_ICON,
  };

  const nextBase: TalentStoreData = {
    ...state,
    authCredentialsByEmail: {
      ...creds,
      [email]: record,
    },
  };

  const next = bootstrapSession(nextBase, session, true, handle);
  return { next, uid };
}

export async function authenticateAccountData(
  state: TalentStoreData,
  input: {
    email: string;
    password: string;
  },
): Promise<{ next: TalentStoreData; uid?: string; error?: string }> {
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (!email || !password) {
    return { next: state, error: 'Ingiza barua pepe na nenosiri.' };
  }

  const creds = state.authCredentialsByEmail ?? {};
  const record = creds[email];
  if (!record) {
    return { next: state, error: 'Akaunti haijapatikana. Tafadhali unda akaunti mpya.' };
  }

  const valid = await verifyPin(password, record.passwordHash);
  if (!valid) {
    return { next: state, error: 'Barua pepe au nenosiri si sahihi.' };
  }

  const profile = state.profiles.find((p) => p.userId === record.uid);
  const session: AuthSession = {
    uid: record.uid,
    email: record.email,
    displayName: profile?.displayName ?? record.displayName,
    photoUrl: profile?.avatarUrl ?? OFFICIAL_APP_ICON,
  };

  const next = bootstrapSession(state, session, false, profile?.handle ?? record.handle);
  return { next, uid: record.uid };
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
    thumbnailUrl?: string | null;
    category: string;
    monetizedAd: boolean;
    visibility?: AudienceVisibility;
    allowComments?: boolean;
    allowDownloads?: boolean;
    hashtags?: string[];
    soundId?: string | null;
    soundTitle?: string | null;
  },
): TalentStoreData {
  const author = state.profiles.find((p) => p.userId === uid);
  if (!uid || !state.privateAccounts[uid] || author?.suspended) return state;
  const safeMediaUrl =
    params.mediaUrl && isSafeHttpUrl(params.mediaUrl) ? params.mediaUrl : null;
  const safeThumbnailUrl =
    params.thumbnailUrl && isSafeHttpUrl(params.thumbnailUrl)
      ? params.thumbnailUrl
      : null;
  const now = Date.now();
  const customTags = (params.hashtags ?? [])
    .map((t) => t.trim())
    .filter((t) => t.length > 0)
    .map((t) => (t.startsWith('#') ? t : `#${t}`))
    .slice(0, 10);
  const linkedSound = params.soundId
    ? state.artistSounds.find((s) => s.id === params.soundId)
    : undefined;
  const resolvedSoundTitle = linkedSound
    ? `${linkedSound.title} - ${linkedSound.artistName}`
    : params.soundTitle?.trim() || `Original Sound - ${author?.displayName || 'Talent Unbound'}`;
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
    soundId: linkedSound?.id ?? null,
    soundTitle: resolvedSoundTitle,
    mediaType: params.mediaType,
    mediaUrl: safeMediaUrl,
    thumbnailUrl: safeThumbnailUrl,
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

export function pruneExpiredStoriesData(
  state: TalentStoreData,
  now = Date.now(),
): { next: TalentStoreData; removedCount: number; rejectedPathsCount: number } {
  const active: CreatorStory[] = [];
  let removedCount = 0;
  let rejectedPathsCount = 0;

  for (const story of state.stories) {
    const expired = !Number.isFinite(story.expiresAt) || story.expiresAt <= now;
    if (expired) {
      removedCount += 1;
      if (story.storagePath && !isValidStoryStoragePath(story.storagePath, story.authorId)) {
        rejectedPathsCount += 1;
      }
      continue;
    }
    active.push(story);
  }

  if (removedCount === 0) {
    return { next: state, removedCount: 0, rejectedPathsCount: 0 };
  }

  const cleanupLog: StoryCleanupLog = {
    id: makeId('scl'),
    expiredFound: removedCount,
    storiesRemoved: removedCount,
    storagePathsRejected: rejectedPathsCount,
    errorsCount: rejectedPathsCount,
    note: `Removed ${removedCount} expired stor${removedCount === 1 ? 'y' : 'ies'} (>24h TTL).`,
    ranAt: now,
  };

  return {
    removedCount,
    rejectedPathsCount,
    next: {
      ...state,
      stories: active,
      storyCleanupLogs: [cleanupLog, ...(state.storyCleanupLogs ?? [])].slice(0, 50),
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
  const cleaned = pruneExpiredStoriesData(state, now).next;
  const story: CreatorStory = {
    id: makeId('sty'),
    authorId: uid,
    authorName: author?.displayName || state.session?.displayName || 'Creator',
    authorHandle: author?.handle || '@creator',
    authorAvatar: author?.avatarUrl || state.session?.photoUrl || OFFICIAL_APP_ICON,
    text: clean,
    createdAt: now,
    expiresAt: now + STORY_TTL_MS,
  };
  return {
    ...cleaned,
    stories: [story, ...cleaned.stories].slice(0, 30),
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
    artistSounds: state.artistSounds.filter((s) => s.artistId === uid),
    soundSubmissions: state.soundSubmissions.filter(
      (s) => s.creatorId === uid || s.artistId === uid,
    ),
  };
}

export function publishArtistSoundData(
  state: TalentStoreData,
  uid: string,
  params: {
    title: string;
    genre: string;
    description: string;
    audioUrl: string | null;
    payoutPerUseUsd: number;
    budgetUsd: number;
  },
): { next: TalentStoreData; soundId?: string; error?: string } {
  const artist = state.profiles.find((p) => p.userId === uid);
  const acct = state.privateAccounts[uid];
  if (!uid || !acct || !artist) {
    return { next: state, error: 'Sign in required to publish a sound.' };
  }
  if (artist.suspended) {
    return { next: state, error: 'Suspended accounts cannot publish sounds.' };
  }
  const cleanTitle = params.title.trim().slice(0, 80);
  if (!cleanTitle || cleanTitle.length < 2) {
    return { next: state, error: 'Enter a sound or track title.' };
  }
  const payoutCents = Math.round(params.payoutPerUseUsd * 100);
  const budgetCents = Math.round(params.budgetUsd * 100);
  if (!Number.isFinite(params.payoutPerUseUsd) || payoutCents < 10 || payoutCents > 100_000) {
    return { next: state, error: 'Reward per video must be between $0.10 and $1,000.00.' };
  }
  if (!Number.isFinite(params.budgetUsd) || budgetCents < payoutCents || budgetCents > 1_000_000) {
    return {
      next: state,
      error: 'Campaign budget must be at least equal to the reward for one video.',
    };
  }
  const balanceCents = Math.round((acct.walletBalanceUsd ?? 0) * 100);
  if (balanceCents < budgetCents) {
    return {
      next: state,
      error: `Insufficient wallet balance ($${(balanceCents / 100).toFixed(2)}). Deposit $${(budgetCents / 100).toFixed(2)} in My Wallet first.`,
    };
  }

  let safeAudioUrl: string | null = null;
  if (params.audioUrl && params.audioUrl.trim()) {
    const trimmed = params.audioUrl.trim();
    if (!isSafeHttpUrl(trimmed)) {
      return {
        next: state,
        error: 'Audio link must be a valid https:// URL or uploaded audio file.',
      };
    }
    safeAudioUrl = trimmed;
  }

  const now = Date.now();
  const soundId = makeId('snd');
  const budgetUsd = budgetCents / 100;
  const payoutPerUseUsd = payoutCents / 100;

  const sound: ArtistSound = {
    id: soundId,
    artistId: uid,
    artistName: artist.displayName,
    artistHandle: artist.handle,
    artistAvatar: artist.avatarUrl ?? OFFICIAL_APP_ICON,
    title: cleanTitle,
    genre: params.genre.trim().slice(0, 32) || 'Afrobeat',
    description: params.description.trim().slice(0, 260),
    audioUrl: safeAudioUrl,
    payoutPerUseUsd,
    budgetUsd,
    remainingBudgetUsd: budgetUsd,
    usesCount: 0,
    status: 'ACTIVE',
    createdAt: now,
    updatedAt: now,
  };

  const nextPrivateAccounts: Record<string, PrivateAccount> = {
    ...state.privateAccounts,
    [uid]: {
      ...acct,
      walletBalanceUsd: (balanceCents - budgetCents) / 100,
      updatedAt: now,
    },
  };

  const transactions = appendTransaction(state, {
    userId: uid,
    type: 'SOUND_CAMPAIGN_FUND',
    amountUsd: budgetUsd,
    netAmountUsd: 0,
    description: `Funded sound campaign: "${cleanTitle}" ($${payoutPerUseUsd.toFixed(2)}/video)`,
  });

  return {
    soundId,
    next: {
      ...state,
      privateAccounts: nextPrivateAccounts,
      transactions,
      artistSounds: [sound, ...state.artistSounds],
    },
  };
}

export function toggleArtistSoundStatusData(
  state: TalentStoreData,
  uid: string,
  soundId: string,
): TalentStoreData {
  return {
    ...state,
    artistSounds: state.artistSounds.map((s) => {
      if (s.id !== soundId || s.artistId !== uid || s.status === 'COMPLETED') {
        return s;
      }
      return {
        ...s,
        status: s.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE',
        updatedAt: Date.now(),
      };
    }),
  };
}

export function claimSoundUseRewardData(
  state: TalentStoreData,
  uid: string,
  soundId: string,
  postId: string,
): { next: TalentStoreData; rewarded: boolean; netUsd: number; error?: string } {
  const creator = state.profiles.find((p) => p.userId === uid);
  const creatorAcct = state.privateAccounts[uid];
  if (!uid || !creatorAcct || !creator || creator.suspended) {
    return { next: state, rewarded: false, netUsd: 0 };
  }
  const sound = state.artistSounds.find((s) => s.id === soundId);
  if (!sound || sound.status !== 'ACTIVE') {
    return { next: state, rewarded: false, netUsd: 0 };
  }
  // Prevent self-reward farming
  if (sound.artistId === uid) {
    return { next: state, rewarded: false, netUsd: 0 };
  }
  // Prevent duplicate payout for the same post & sound
  const alreadyPaid = state.soundSubmissions.some(
    (sub) => sub.soundId === soundId && sub.postId === postId,
  );
  if (alreadyPaid) {
    return { next: state, rewarded: false, netUsd: 0, error: 'Reward already claimed for this post.' };
  }
  const remCents = Math.round(sound.remainingBudgetUsd * 100);
  const payoutCents = Math.round(sound.payoutPerUseUsd * 100);
  if (remCents < payoutCents) {
    return {
      next: {
        ...state,
        artistSounds: state.artistSounds.map((s) =>
          s.id === soundId ? { ...s, status: 'COMPLETED', updatedAt: Date.now() } : s,
        ),
      },
      rewarded: false,
      netUsd: 0,
      error: 'Sound campaign budget is fully used.',
    };
  }

  const split = calculateFinancialSplit(sound.payoutPerUseUsd, PLATFORM_FEE_RATE);
  const now = Date.now();
  const nextRemCents = remCents - payoutCents;
  const nextStatus = nextRemCents < payoutCents ? 'COMPLETED' : 'ACTIVE';

  const artistSounds = state.artistSounds.map((s) =>
    s.id === soundId
      ? {
          ...s,
          remainingBudgetUsd: nextRemCents / 100,
          usesCount: s.usesCount + 1,
          status: nextStatus as ArtistSound['status'],
          updatedAt: now,
        }
      : s,
  );

  const creatorBalCents = Math.round((creatorAcct.walletBalanceUsd ?? 0) * 100);
  const creatorEarnCents = Math.round((creatorAcct.totalEarningsUsd ?? 0) * 100);
  const netCents = Math.round(split.netAmountUsd * 100);

  const nextPrivateAccounts: Record<string, PrivateAccount> = {
    ...state.privateAccounts,
    [uid]: {
      ...creatorAcct,
      walletBalanceUsd: (creatorBalCents + netCents) / 100,
      totalEarningsUsd: (creatorEarnCents + netCents) / 100,
      updatedAt: now,
    },
  };

  let transactions = appendTransaction(state, {
    userId: uid,
    type: 'SOUND_REWARD',
    amountUsd: split.netAmountUsd,
    platformFeeUsd: split.platformFeeUsd,
    netAmountUsd: split.netAmountUsd,
    idempotencyKey: `snd_rw_${soundId}_${postId}`,
    description: `Used sound "${sound.title}" (85% net after 15% fee: $${split.platformFeeUsd.toFixed(2)})`,
  });

  transactions = appendTransaction(
    { ...state, transactions },
    {
      userId: uid,
      type: 'PLATFORM_FEE',
      amountUsd: split.platformFeeUsd,
      platformFeeUsd: split.platformFeeUsd,
      netAmountUsd: 0,
      idempotencyKey: `snd_fee_${soundId}_${postId}`,
      description: `Talent Unbound 15% platform fee (Sound: ${sound.title})`,
    },
  );

  const submission: SoundSubmission = {
    id: makeId('ssub'),
    soundId: sound.id,
    soundTitle: sound.title,
    artistId: sound.artistId,
    creatorId: uid,
    creatorName: creator.displayName,
    postId,
    grossRewardUsd: split.grossUsd,
    platformFeeUsd: split.platformFeeUsd,
    netRewardUsd: split.netAmountUsd,
    status: 'PAID',
    createdAt: now,
  };

  let notifications = appendNotification(state, {
    recipientId: uid,
    senderId: sound.artistId,
    senderName: sound.artistName,
    type: 'SOUND',
    title: 'Sound Reward Earned!',
    body: `You earned $${split.netAmountUsd.toFixed(2)} net for using "${sound.title}" (after 15% fee).`,
    targetId: postId,
  });

  notifications = appendNotification(
    { ...state, notifications },
    {
      recipientId: sound.artistId,
      senderId: uid,
      senderName: creator.displayName,
      type: 'SOUND',
      title: 'Creator Used Your Sound!',
      body: `${creator.displayName} posted a video using "${sound.title}".`,
      targetId: postId,
    },
  );

  return {
    rewarded: true,
    netUsd: split.netAmountUsd,
    next: {
      ...state,
      artistSounds,
      soundSubmissions: [submission, ...state.soundSubmissions],
      privateAccounts: nextPrivateAccounts,
      transactions,
      notifications,
    },
  };
}

