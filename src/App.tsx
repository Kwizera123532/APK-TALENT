import {
  Film,
  Home,
  Lock,
  MessageSquare,
  Plus,
  Search,
  User,
  WifiOff,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AuthPromptModal } from './components/AuthPromptModal';
import { AuthScreen, type AuthScreenMode } from './components/AuthScreen';
import { CreateStudioSheet } from './components/CreateStudioSheet';
import { OnboardingScreen } from './components/OnboardingScreen';
import { StartupSplash } from './components/StartupSplash';
import { SupportCenterView } from './components/SupportCenterView';
import {
  addCommentData,
  addStoryData,
  bootstrapSession,
  buildUserDataExport,
  claimSoundUseRewardData,
  createPostData,
  deleteDraftData,
  endLiveStreamData,
  followCreatorData,
  getOrCreateConversationData,
  isHandleAvailable,
  likePostData,
  loadStore,
  markAllNotificationsReadData,
  markConversationReadData,
  markNotInterestedData,
  pruneExpiredStoriesData,
  publishArtistSoundData,
  recordWatchHistoryData,
  saveDraftData,
  saveStore,
  sendDirectMessageData,
  sendLiveMessageData,
  sendVirtualGiftData,
  sharePostData,
  startLiveStreamData,
  toggleArtistSoundStatusData,
  toggleCommentLikeData,
  toggleDeactivateAccountData,
  toggleFavoritePostData,
  toggleMuteUserData,
  togglePinCommentData,
  toggleSaveOfflineData,
  updateProfileData,
  type TalentStoreData,
} from './data/store';
import {
  activateMonetizationData,
  adminResolveReportData,
  adminVerifyCreatorData,
  createAdCampaignData,
  depositWithCardData,
  markNotificationReadData,
  requestPayoutData,
  submitReportData,
  toggleBlockUserData,
  toggleCampaignData,
} from './data/storeStudio';
import {
  adminChangeRoleData,
  adminModerateContentData,
  adminToggleSuspendData,
  deleteAccountData,
  deleteCommentData,
  deletePostData,
  freeUpCacheData,
  inviteGuestToStreamData,
  updateGuestStatusData,
  updatePrivacySettingsData,
  verifyAccountPasswordData,
} from './data/storeSecurity';
import {
  adminAssignSupportTicketData,
  adminReviewAppealData,
  adminReviewPartnerApplicationData,
  adminReviewVerificationData,
  adminTransitionBankWithdrawalData,
  adminUpdatePlatformConfigData,
  appendAiSupportMessageData,
  applyPartnerProgramData,
  createSupportTicketData,
  ensureQualificationPeriodData,
  replySupportTicketData,
  requestBankWithdrawalData,
  requestPremiumSubscriptionData,
  submitAgeIdentityData,
  submitVerificationApplicationData,
} from './data/storePlatform';
import { stringsFor } from './i18n/appStrings';
import { ChatScreen } from './screens/ChatScreen';
import { FeedScreen } from './screens/FeedScreen';
import { LiveScreen } from './screens/LiveScreen';
import { LiveStudio, type LiveBroadcastMode } from './screens/LiveStudio';
import { ProfileScreen } from './screens/ProfileScreen';
import { StudioScreen, type StudioTab } from './screens/StudioScreen';
import type {
  PendingAction,
  PendingActionPayload,
} from './types/pendingAction';
import {
  ADMIN_EMAIL,
  GIFT_CATALOG,
  type AppLanguage,
  type DeletionRequestRecord,
  type SocialPost,
} from './types/talent';
import {
  claimSuperAdminWithBootstrapToken,
  fetchServerVerifiedRole,
  hydrateFromSupabaseSession,
  resendVerificationEmail,
  sendPasswordResetEmail,
  requestEmailLoginCode,
  verifyEmailLoginCode,
  signInWithSupabase,
  signOutFromSupabase,
  signUpWithSupabase,
} from './lib/supabaseAuth';
import {
  getSupabaseAuthConfigError,
  getSupabaseClient,
  isSupabaseAuthConfigured,
} from './lib/supabaseClient';
import { callTalentUnboundEdgeFunction } from './lib/supabaseConfig';
import {
  claimPendingActionOnce,
  createPendingAction,
} from './utils/guestAccess';
import { canAccessAdminConsole } from './utils/securityPolicy';
import {
  detectCardBrand,
  hashPin,
  validateCardLuhn,
  verifyPin,
} from './utils/securityUtils';

type MainTab = 'home' | 'discover' | 'studio' | 'profile' | 'inbox';

export function App() {
  const [store, setStore] = useState<TalentStoreData>(() => loadStore());
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [activeTab, setActiveTab] = useState<MainTab>('home');
  const [studioInitialTab, setStudioInitialTab] = useState<StudioTab>('dashboard');
  const [inboxSubTab, setInboxSubTab] = useState<'chats' | 'notifications' | 'messages'>('chats');
  const [profileSubView, setProfileSubView] = useState<'profile' | 'settings' | 'security' | 'notifications'>('profile');
  const [viewedProfileUid, setViewedProfileUid] = useState<string | null>(null);
  const [activeLiveId, setActiveLiveId] = useState<string | null>(null);
  const [studioStreamId, setStudioStreamId] = useState<string | null>(null);
  const [showLiveStudio, setShowLiveStudio] = useState(false);
  const [liveStudioMode, setLiveStudioMode] = useState<LiveBroadcastMode>('camera');
  const [liveStudioTitle, setLiveStudioTitle] = useState<string | undefined>(undefined);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [showCreateSheet, setShowCreateSheet] = useState(false);
  const [preselectedSoundId, setPreselectedSoundId] = useState<string | null>(null);
  const [showSupportMode, setShowSupportMode] = useState<'ai' | 'human' | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [twoFactorUnlocked, setTwoFactorUnlocked] = useState(true);
  const [pinInput, setPinInput] = useState('');
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [authPromptOpen, setAuthPromptOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthScreenMode>('welcome');
  const [showSplash, setShowSplash] = useState(true);
  const [supabaseAccessToken, setSupabaseAccessToken] = useState<string | null>(null);
  const [authAssuranceLevel, setAuthAssuranceLevel] = useState<'aal1' | 'aal2' | 'unknown'>('unknown');
  const consumedActionIdsRef = useRef<Set<string>>(new Set());
  const authConfigError = getSupabaseAuthConfigError();

  useEffect(() => {
    saveStore(store);
  }, [store]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', store.darkTheme);
  }, [store.darkTheme]);

  useEffect(() => {
    document.documentElement.lang = store.language;
  }, [store.language]);

  useEffect(() => {
    const onUp = () => setIsOnline(true);
    const onDown = () => setIsOnline(false);
    window.addEventListener('online', onUp);
    window.addEventListener('offline', onDown);
    return () => {
      window.removeEventListener('online', onUp);
      window.removeEventListener('offline', onDown);
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // Restore persistent Supabase Auth session and keep state synced across token refresh & sign-out
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;

    let active = true;

    const applyHydrated = (
      hydrated: Awaited<ReturnType<typeof hydrateFromSupabaseSession>>,
    ) => {
      if (!active || !hydrated.ok || !hydrated.session) return;
      const hydratedSession = hydrated.session;
      const roleState = hydrated.roleState;
      setSupabaseAccessToken(hydrated.accessToken ?? null);
      setAuthAssuranceLevel(hydrated.assuranceLevel ?? 'unknown');
      setStore((prev) =>
        bootstrapSession(prev, hydratedSession, false, hydrated.preferredHandle, {
          verifiedBootstrapRole: roleState?.role ?? 'CREATOR',
          verifiedCreator: roleState?.verifiedCreator ?? false,
          suspended: roleState?.suspended ?? false,
          syncServerRole: true,
        }),
      );
    };

    void client.auth.getSession().then(async ({ data, error }) => {
      if (!active) return;
      if (error || !data.session) {
        setSupabaseAccessToken(null);
        setAuthAssuranceLevel('unknown');
        setStore((prev) => (prev.session ? { ...prev, session: null } : prev));
        return;
      }
      const hydrated = await hydrateFromSupabaseSession(client, data.session);
      applyHydrated(hydrated);
    });

    const { data: sub } = client.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      if (event === 'SIGNED_OUT' || !nextSession) {
        setSupabaseAccessToken(null);
        setAuthAssuranceLevel('unknown');
        setStore((prev) => (prev.session ? { ...prev, session: null } : prev));
        return;
      }
      if (
        event === 'SIGNED_IN' ||
        event === 'TOKEN_REFRESHED' ||
        event === 'USER_UPDATED'
      ) {
        void hydrateFromSupabaseSession(client, nextSession).then(applyHydrated);
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  // Hydrate private R2-backed posts from the production database and refresh short-lived playback URLs.
  useEffect(() => {
    const userId = store.session?.uid;
    const accessToken = supabaseAccessToken;
    const client = getSupabaseClient();
    if (!userId || !accessToken || !client) return;

    let active = true;
    void (async () => {
      const { data: rows, error } = await client
        .from('tu_posts')
        .select('id, author_id, caption, media_path, media_type, visibility, created_at, category, hashtags, monetized_ad, allow_comments, allow_downloads')
        .order('created_at', { ascending: false })
        .limit(60);
      if (!active || error || !rows) return;

      const authorIds = [...new Set(rows.map((row) => String(row.author_id)).filter(Boolean))];
      const { data: profileRows } = authorIds.length
        ? await client.from('tu_profiles').select('user_id, display_name, handle, avatar_path').in('user_id', authorIds)
        : { data: [] as Array<{ user_id: string; display_name: string; handle: string | null; avatar_path: string | null }> };
      if (!active) return;
      const profileById = new Map((profileRows ?? []).map((profile) => [profile.user_id, profile]));

      // Read social interaction state from Supabase so the feed is consistent across devices.
      const postIds = rows.map((row) => String(row.id));
      const [likesResult, commentsResult, followsResult, blocksResult] = await Promise.all([
        postIds.length
          ? client.from('tu_likes').select('post_id, user_id').in('post_id', postIds)
          : Promise.resolve({ data: [], error: null }),
        postIds.length
          ? client.from('tu_comments').select('id, post_id, author_id, body, created_at').in('post_id', postIds).order('created_at', { ascending: true })
          : Promise.resolve({ data: [], error: null }),
        client.from('tu_follows').select('followed_id').eq('follower_id', userId),
        client.from('tu_user_blocks').select('blocked_id').eq('blocker_id', userId),
      ]);
      if (!active) return;
      const likeRows = likesResult.error ? [] : (likesResult.data ?? []);
      const commentRows = commentsResult.error ? [] : (commentsResult.data ?? []);
      const followRows = followsResult.error ? [] : (followsResult.data ?? []);
      const blockRows = blocksResult.error ? [] : (blocksResult.data ?? []);
      const likesByPost = new Map<string, number>();
      const commentsByPost = new Map<string, number>();
      const likedByCurrentUser: string[] = [];
      for (const like of likeRows) {
        const id = String(like.post_id);
        likesByPost.set(id, (likesByPost.get(id) ?? 0) + 1);
        if (String(like.user_id) === userId) likedByCurrentUser.push(id);
      }
      for (const comment of commentRows) {
        const id = String(comment.post_id);
        commentsByPost.set(id, (commentsByPost.get(id) ?? 0) + 1);
      }
      const followedByCurrentUser = followRows.map((row) => String(row.followed_id));
      const blockedByCurrentUser = blockRows.map((row) => String(row.blocked_id));
      const commentAuthorIds = [...new Set(commentRows.map((row) => String(row.author_id)))];
      const commentProfileResult = commentAuthorIds.length
        ? await client.from('tu_profiles').select('user_id, display_name').in('user_id', commentAuthorIds)
        : { data: [] as Array<{ user_id: string; display_name: string | null }> };
      const commentProfileById = new Map((commentProfileResult.data ?? []).map((profile) => [profile.user_id, profile.display_name]));
      const commentsByPostRows: Record<string, Array<{ id: string; postId: string; postVisibility: 'public'; authorId: string; authorName: string; text: string; createdAt: number }>> = {};
      for (const comment of commentRows) {
        const postId = String(comment.post_id);
        const authorId = String(comment.author_id);
        (commentsByPostRows[postId] ??= []).push({
          id: String(comment.id),
          postId,
          postVisibility: 'public',
          authorId,
          authorName: commentProfileById.get(authorId) || 'Creator',
          text: String(comment.body ?? ''),
          createdAt: Date.parse(String(comment.created_at ?? '')) || Date.now(),
        });
      }

      const hydratedPosts = await Promise.all(rows.map(async (row) => {
        const postId = String(row.id);
        const authorId = String(row.author_id);
        const mediaPath = typeof row.media_path === 'string' ? row.media_path : '';
        let mediaUrl: string | null = null;
        if (mediaPath.startsWith('r2:')) {
          const signed = await callTalentUnboundEdgeFunction<{ signed_url?: string }>('tu-r2-media', {
            accessToken,
            body: { action: 'presign-read', post_id: postId },
            timeoutMs: 20_000,
          });
          mediaUrl = signed.ok && typeof signed.data?.signed_url === 'string'
            ? signed.data.signed_url
            : null;
        }
        const profile = profileById.get(authorId);
        const createdAt = Date.parse(String(row.created_at ?? '')) || Date.now();
        return {
          id: postId,
          authorId,
          authorName: profile?.display_name || 'Creator',
          authorHandle: profile?.handle || '@creator',
          authorAvatar: null,
          caption: String(row.caption ?? ''),
          hashtags: Array.isArray(row.hashtags) ? row.hashtags.map(String) : [],
          soundTitle: 'Original Sound - Talent Unbound',
          mediaType: String(row.media_type).toUpperCase() === 'VIDEO' ? 'VIDEO' as const : String(row.media_type).toUpperCase() === 'PHOTO' ? 'PHOTO' as const : 'TEXT' as const,
          mediaUrl,
          localDrawableKey: null,
          category: String(row.category ?? 'Talent'),
          visibility: row.visibility === 'followers' || row.visibility === 'private' ? row.visibility : 'public' as const,
          allowComments: Boolean(row.allow_comments),
          allowDownloads: Boolean(row.allow_downloads),
          likesCount: likesByPost.get(postId) ?? 0,
          commentsCount: commentsByPost.get(postId) ?? 0,
          viewsCount: 0,
          sharesCount: 0,
          boosted: false,
          sponsored: false,
          monetizedAd: Boolean(row.monetized_ad),
          createdAt,
          updatedAt: createdAt,
        } satisfies SocialPost;
      }));

      if (!active) return;
      setStore((prev) => {
        const remoteIds = new Set(hydratedPosts.map((post) => post.id));
        const keepLocal = prev.posts.filter((post) => !remoteIds.has(post.id) && !post.mediaUrl?.startsWith('r2:'));
        return {
          ...prev,
          posts: [...hydratedPosts, ...keepLocal],
          comments: { ...prev.comments, ...commentsByPostRows },
          likedPostIds: { ...prev.likedPostIds, [userId]: likedByCurrentUser },
          followedUids: { ...prev.followedUids, [userId]: followedByCurrentUser },
          privateAccounts: prev.privateAccounts[userId]
            ? {
                ...prev.privateAccounts,
                [userId]: {
                  ...prev.privateAccounts[userId],
                  blockedUids: blockedByCurrentUser,
                },
              }
            : prev.privateAccounts,
        };
      });
    })();

    return () => { active = false; };
  }, [supabaseAccessToken, store.session?.uid]);

  // Periodically revoke expired local sessions when Supabase Auth is not configured
  useEffect(() => {
    if (isSupabaseAuthConfigured()) return;
    if (!store.session?.expiresAt) return;
    const check = () => {
      if (store.session?.expiresAt && store.session.expiresAt <= Date.now()) {
        setStore((prev) => ({ ...prev, session: null }));
        setPendingAction(null);
        setAuthPromptOpen(false);
        setActiveTab('home');
        setToast('Session expired — continue watching as guest or sign in');
      }
    };
    check();
    const timer = setInterval(check, 60_000);
    return () => clearInterval(timer);
  }, [store.session?.expiresAt]);

  // Periodically remove expired (>24h) stories and record cleanup log
  useEffect(() => {
    const runCleanup = () => {
      setStore((prev) => {
        const res = pruneExpiredStoriesData(prev, Date.now());
        return res.removedCount > 0 ? res.next : prev;
      });
    };
    runCleanup();
    const timer = setInterval(runCleanup, 60_000);
    return () => clearInterval(timer);
  }, []);

  const strings = stringsFor(store.language);
  const session = store.session;

  const setLanguage = (lang: AppLanguage) => {
    setStore((prev) => {
      if (!prev.session) return { ...prev, language: lang };
      const uid = prev.session.uid;
      const acct = prev.privateAccounts[uid];
      return {
        ...prev,
        language: lang,
        privateAccounts: acct
          ? {
              ...prev.privateAccounts,
              [uid]: { ...acct, preferredLanguage: lang },
            }
          : prev.privateAccounts,
      };
    });
  };

  const executePendingAction = (
    actionToRun: PendingAction | null,
    baseState: TalentStoreData,
    authedUid: string,
  ): TalentStoreData => {
    const claimed = claimPendingActionOnce(
      actionToRun,
      consumedActionIdsRef.current,
    );
    if (!claimed) return baseState;
    setPendingAction(null);

    switch (claimed.type) {
      case 'LIKE_POST': {
        const next = likePostData(baseState, authedUid, claimed.postId);
        if (next !== baseState) setToast('Signed in! Your like was saved.');
        return next;
      }
      case 'ADD_COMMENT': {
        const next = addCommentData(
          baseState,
          authedUid,
          claimed.postId,
          claimed.text,
        );
        if (next !== baseState) setToast('Signed in! Your comment was posted.');
        return next;
      }
      case 'FOLLOW_CREATOR': {
        const next = followCreatorData(baseState, authedUid, claimed.targetUid);
        if (next !== baseState) setToast('Signed in! Creator followed.');
        return next;
      }
      case 'SAVE_POST': {
        const target = baseState.posts.find((p) => p.id === claimed.postId);
        if (!target || target.visibility !== 'public') return baseState;
        setToast('Signed in! Video saved for offline viewing.');
        return toggleSaveOfflineData(baseState, target, true);
      }
      case 'REPORT_POST': {
        const next = submitReportData(
          baseState,
          authedUid,
          'POST',
          claimed.postId,
          claimed.reason,
        );
        if (next !== baseState) {
          setToast('Signed in! Report submitted to moderation.');
        }
        return next;
      }
      case 'NOT_INTERESTED': {
        const next = markNotInterestedData(baseState, authedUid, claimed.postId);
        if (next !== baseState) {
          setToast('Got it — we will show less like this');
        }
        return next;
      }
      case 'TOGGLE_COMMENT_LIKE': {
        const next = toggleCommentLikeData(baseState, authedUid, claimed.commentId);
        if (next !== baseState) setToast('Signed in! Comment updated.');
        return next;
      }
      case 'SEND_LIVE_MESSAGE': {
        const next = sendLiveMessageData(
          baseState,
          authedUid,
          claimed.streamId,
          claimed.text,
        );
        if (next !== baseState) setToast('Signed in! Message sent to LIVE chat.');
        return next;
      }
      case 'SEND_GIFT': {
        const stream = baseState.liveStreams.find((s) => s.id === claimed.streamId);
        const gift = GIFT_CATALOG.find((g) => g.id === claimed.giftId);
        if (!stream || !gift) return baseState;
        const { next, error } = sendVirtualGiftData(
          baseState,
          authedUid,
          stream,
          gift,
          `gift_${crypto.randomUUID()}`,
        );
        setToast(
          error ?? `Sent ${gift.emoji} ${gift.name}! (15% platform fee applied)`,
        );
        return next;
      }
      case 'OPEN_CREATE_SHEET':
        setShowCreateSheet(true);
        return baseState;
      case 'OPEN_LIVE_STUDIO':
        setShowLiveStudio(true);
        return baseState;
      case 'OPEN_MESSAGES': {
        setInboxSubTab('chats');
        if (claimed.targetCreatorUid) {
          const creator = baseState.profiles.find(
            (p) => p.userId === claimed.targetCreatorUid,
          );
          if (creator) {
            const { next, convId } = getOrCreateConversationData(
              baseState,
              authedUid,
              creator,
            );
            setActiveConvId(convId);
            setActiveTab('inbox');
            return next;
          }
        }
        setActiveConvId(null);
        setActiveTab('inbox');
        return baseState;
      }
      case 'OPEN_STUDIO':
        setActiveTab('studio');
        return baseState;
      case 'OPEN_OWN_PROFILE':
        setViewedProfileUid(null);
        setProfileSubView('profile');
        setActiveTab('profile');
        return baseState;
      default:
        return baseState;
    }
  };

  const requireAuthOrPrompt = (payload: PendingActionPayload): boolean => {
    if (session && twoFactorUnlocked) return true;
    if (session && !twoFactorUnlocked) return false;
    setPendingAction(createPendingAction(payload));
    setAuthPromptOpen(true);
    return false;
  };

  const handlePublicDeleteAccount = (email: string): DeletionRequestRecord | null => {
    const normalized = email.trim().toLowerCase();
    const entry = Object.entries(store.privateAccounts).find(
      ([, acct]) => (acct.email ?? '').toLowerCase() === normalized,
    );
    if (!entry) return null;
    const [targetUid] = entry;
    const { next, record } = deleteAccountData(
      store,
      targetUid,
      'PUBLIC_WEB_PORTAL',
    );
    setStore(next);
    return record;
  };

  const openAuthScreen = (mode: AuthScreenMode) => {
    setAuthPromptOpen(false);
    setAuthMode(mode);
    setViewedProfileUid(null);
    setProfileSubView('profile');
    setActiveTab('profile');
  };

  const handleRegisterAccount = async (input: {
    displayName: string;
    handle: string;
    email: string;
    password: string;
  }): Promise<{ error?: string; needsEmailConfirmation?: boolean; message?: string }> => {
    const res = await signUpWithSupabase(input);
    if (!res.ok) {
      return { error: res.error ?? 'Could not create account.' };
    }
    if (res.needsEmailConfirmation || !res.session) {
      return {
        needsEmailConfirmation: true,
        message:
          res.message ??
          'Account created! Please check your email to verify your address before signing in.',
      };
    }

    const newSession = res.session;
    const newUid = newSession.uid;
    const actionToResume = pendingAction;
    setSupabaseAccessToken(res.accessToken ?? null);
    setAuthAssuranceLevel(res.assuranceLevel ?? 'unknown');
    setAuthPromptOpen(false);
    setTwoFactorUnlocked(true);
    setStore((prev) => {
      const next = bootstrapSession(prev, newSession, true, res.preferredHandle ?? input.handle, {
        verifiedBootstrapRole: res.roleState?.role ?? 'CREATOR',
        verifiedCreator: res.roleState?.verifiedCreator ?? false,
        suspended: res.roleState?.suspended ?? false,
        syncServerRole: true,
      });
      const isDoneOnboarding = next.onboardingDoneByUid[newUid] ?? false;
      if (isDoneOnboarding && actionToResume) {
        return executePendingAction(actionToResume, next, newUid);
      }
      return next;
    });
    return {};
  };

  const handleLoginAccount = async (input: {
    email: string;
    password: string;
  }): Promise<{ error?: string }> => {
    const res = await signInWithSupabase(input);
    if (!res.ok || !res.session) {
      return { error: res.error ?? 'Could not sign in.' };
    }
    const authedSession = res.session;
    const authedUid = authedSession.uid;
    const actionToResume = pendingAction;
    setSupabaseAccessToken(res.accessToken ?? null);
    setAuthAssuranceLevel(res.assuranceLevel ?? 'unknown');
    setAuthPromptOpen(false);
    setStore((prev) => {
      const next = bootstrapSession(prev, authedSession, false, res.preferredHandle, {
        verifiedBootstrapRole: res.roleState?.role ?? 'CREATOR',
        verifiedCreator: res.roleState?.verifiedCreator ?? false,
        suspended: res.roleState?.suspended ?? false,
        syncServerRole: true,
      });
      const acct = next.privateAccounts[authedUid];
      const needs2FA = Boolean(acct?.twoFactorEnabled && acct.twoFactorPinHash);
      if (needs2FA) {
        setTwoFactorUnlocked(false);
        return next;
      }
      setTwoFactorUnlocked(true);
      if (actionToResume) {
        return executePendingAction(actionToResume, next, authedUid);
      }
      return next;
    });
    return {};
  };

  const handleRequestLoginCode = async (email: string) =>
    requestEmailLoginCode(email);

  const handleVerifyLoginCode = async (
    email: string,
    code: string,
  ): Promise<{ error?: string }> => {
    const res = await verifyEmailLoginCode(email, code);
    if (!res.ok || !res.session) {
      return { error: res.error ?? 'Could not verify the sign-in code.' };
    }
    const authedSession = res.session;
    const authedUid = authedSession.uid;
    const actionToResume = pendingAction;
    setSupabaseAccessToken(res.accessToken ?? null);
    setAuthAssuranceLevel(res.assuranceLevel ?? 'unknown');
    setAuthPromptOpen(false);
    setStore((prev) => {
      const next = bootstrapSession(prev, authedSession, false, res.preferredHandle, {
        verifiedBootstrapRole: res.roleState?.role ?? 'CREATOR',
        verifiedCreator: res.roleState?.verifiedCreator ?? false,
        suspended: res.roleState?.suspended ?? false,
        syncServerRole: true,
      });
      const acct = next.privateAccounts[authedUid];
      const needs2FA = Boolean(acct?.twoFactorEnabled && acct.twoFactorPinHash);
      if (needs2FA) {
        setTwoFactorUnlocked(false);
        return next;
      }
      setTwoFactorUnlocked(true);
      if (actionToResume) {
        return executePendingAction(actionToResume, next, authedUid);
      }
      return next;
    });
    return {};
  };

  const handleResendVerification = async (email: string) =>
    resendVerificationEmail(email);

  const handleResetPassword = async (email: string) =>
    sendPasswordResetEmail(email);

  const handleClaimOwnerBootstrap = async (
    bootstrapToken: string,
  ): Promise<{ ok: boolean; message?: string; error?: string }> => {
    const client = getSupabaseClient();
    if (!client || !supabaseAccessToken || !session?.uid) {
      return {
        ok: false,
        error: 'Sign in with your verified Supabase Auth account first.',
      };
    }
    const res = await claimSuperAdminWithBootstrapToken(
      supabaseAccessToken,
      bootstrapToken,
    );
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    // Re-read authoritative role directly from tu_user_roles (never trust client assumptions)
    const freshRole = await fetchServerVerifiedRole(client, session.uid);
    setStore((prev) =>
      bootstrapSession(prev, session, false, undefined, {
        verifiedBootstrapRole: freshRole.role,
        verifiedCreator: freshRole.verifiedCreator,
        suspended: freshRole.suspended,
        syncServerRole: true,
      }),
    );
    setToast('Official SUPER_ADMIN role verified from server');
    return { ok: true, message: res.message };
  };

  const handleSignOut = () => {
    void signOutFromSupabase().then((res) => {
      if (!res.ok && res.error) {
        setToast(res.error);
      }
    });
    setSupabaseAccessToken(null);
    setAuthAssuranceLevel('unknown');
    setStore((prev) => ({ ...prev, session: null }));
    setPendingAction(null);
    setAuthPromptOpen(false);
    setViewedProfileUid(null);
    setShowCreateSheet(false);
    setShowLiveStudio(false);
    setActiveConvId(null);
    setActiveTab('home');
    setToast('Signed out — continue watching as guest');
  };

  const isGuest = !session;
  const uid = session?.uid ?? '';
  const myProfile = uid
    ? store.profiles.find((p) => p.userId === uid) ?? null
    : null;
  const viewedProfile = viewedProfileUid
    ? store.profiles.find(
        (p) =>
          p.userId === viewedProfileUid &&
          (!isGuest || (p.visibility === 'public' && !p.suspended)),
      ) ?? myProfile
    : myProfile;
  const isOwnProfile = Boolean(uid) && (!viewedProfileUid || viewedProfileUid === uid);
  const privateAccount = uid ? store.privateAccounts[uid] ?? null : null;
  const blockedUids = privateAccount?.blockedUids ?? [];
  const likedPostIds = uid ? store.likedPostIds[uid] ?? [] : [];
  const followedUids = uid ? store.followedUids[uid] ?? [] : [];
  const notifications = uid ? store.notifications[uid] ?? [] : [];
  const unreadNotifsCount = notifications.filter((n) => !n.read).length;
  const unreadMessagesCount = uid
    ? store.conversations
        .filter((c) => c.memberUids.includes(uid))
        .reduce((acc, c) => acc + (c.unreadCount ?? 0), 0)
    : 0;
  const transactions = uid ? store.transactions[uid] ?? [] : [];
  const visiblePublicPosts = store.posts.filter((p) => !p.removedByModeration);
  const visibleStories = store.stories.filter(
    (s) => !s.removedByModeration && s.expiresAt > Date.now(),
  );
  const myPosts = uid ? store.posts.filter((p) => p.authorId === uid) : [];
  const savedOfflinePosts = isGuest
    ? []
    : store.offlinePosts.filter((p) => p.savedOffline);
  const myCampaigns = uid
    ? store.adCampaigns.filter((c) => c.userId === uid)
    : [];
  const myRole = myProfile?.role ?? 'USER';
  const isAdminUser = Boolean(session && canAccessAdminConsole(myRole));
  const visibleReports = isAdminUser
    ? store.reports
    : uid
      ? store.reports.filter((r) => r.reporterId === uid)
      : [];
  const studioActiveStream = studioStreamId
    ? store.liveStreams.find((s) => s.id === studioStreamId) ?? null
    : uid
      ? store.liveStreams.find((s) => s.hostId === uid && s.status === 'LIVE') ??
        null
      : null;

  if (session && !twoFactorUnlocked && privateAccount?.twoFactorEnabled) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black p-6 text-white">
        <div className="w-full max-w-sm space-y-4 rounded-3xl tu-card-purple p-6 text-center">
          <Lock className="mx-auto h-14 w-14 text-[#ec008c]" />
          <h2 className="font-display text-2xl font-bold">
            Two-Factor Verification
          </h2>
          <p className="text-sm text-[#a89bb8]">
            Enter your 2FA security PIN to unlock Talent Unbound.
          </p>
          <input
            type="password"
            value={pinInput}
            onChange={(e) =>
              setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))
            }
            placeholder="Security PIN"
            className="w-full rounded-xl border border-[#a855f7]/35 bg-[#1a1029] px-4 py-3 text-center text-lg tracking-widest outline-none focus:border-[#ec008c]"
          />
          <button
            type="button"
            disabled={pinInput.length < 4}
            onClick={async () => {
              const ok = await verifyPin(
                pinInput,
                privateAccount.twoFactorPinHash,
              );
              if (ok) {
                setTwoFactorUnlocked(true);
                setPinInput('');
                if (pendingAction) {
                  const actionToResume = pendingAction;
                  setStore((prev) =>
                    executePendingAction(actionToResume, prev, uid),
                  );
                }
              } else {
                setToast('PIN si sahihi / Invalid 2FA PIN');
              }
            }}
            className="h-12 w-full rounded-2xl bg-[#ec008c] font-display text-sm font-bold text-white tu-glow-pink disabled:opacity-40 cursor-pointer"
          >
            Unlock
          </button>
        </div>
      </div>
    );
  }

  const onboardingDone = session ? (store.onboardingDoneByUid[uid] ?? false) : true;
  if (session && !onboardingDone) {
    return (
      <OnboardingScreen
        language={store.language}
        initialName={myProfile?.displayName ?? session.displayName}
        initialEmail={session.email}
        initialPhotoUrl={myProfile?.avatarUrl ?? session.photoUrl}
        onCheckHandle={(handle) => isHandleAvailable(store, uid, handle)}
        onComplete={(data) => {
          const actionToResume = pendingAction;
          setStore((prev) => {
            const { next, error } = updateProfileData(prev, uid, {
              displayName: data.displayName,
              handle: data.handle,
              bio: data.bio,
              category: data.category,
              avatarUrl: data.avatarUrl,
              location: data.location,
            });
            if (error) {
              setToast(error);
              return prev;
            }
            const acct = next.privateAccounts[uid];
            const completed: TalentStoreData = {
              ...next,
              privateAccounts:
                data.phone && acct
                  ? {
                      ...next.privateAccounts,
                      [uid]: { ...acct, phone: data.phone },
                    }
                  : next.privateAccounts,
              interestsByUid: {
                ...next.interestsByUid,
                [uid]: data.interests,
              },
              birthDateByUid: data.birthDate
                ? { ...next.birthDateByUid, [uid]: data.birthDate }
                : next.birthDateByUid,
              onboardingDoneByUid: {
                ...next.onboardingDoneByUid,
                [uid]: true,
              },
            };
            if (actionToResume) {
              return executePendingAction(actionToResume, completed, uid);
            }
            return completed;
          });
          setToast('Akaunti yako imekamilika! Karibu Talent Unbound.');
        }}
        onSkip={() => {
          const actionToResume = pendingAction;
          setStore((prev) => {
            const completed: TalentStoreData = {
              ...prev,
              onboardingDoneByUid: { ...prev.onboardingDoneByUid, [uid]: true },
            };
            if (actionToResume) {
              return executePendingAction(actionToResume, completed, uid);
            }
            return completed;
          });
        }}
      />
    );
  }

  const handleSharePost = async (post: SocialPost) => {
    setStore((prev) => sharePostData(prev, post.id));
    const shareUrl = `${window.location.origin}/?post=${encodeURIComponent(post.id)}`;
    const shareText = `${post.authorName} (${post.authorHandle}) on Talent Unbound:\n${post.caption}\n${shareUrl}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: 'Talent Unbound',
          text: shareText,
          url: shareUrl,
        });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareText);
        setToast('Post link copied!');
      }
    } catch {
      // User dismissed share sheet
    }
  };

  const openCreatorProfile = (creatorUid: string) => {
    setViewedProfileUid(creatorUid === uid ? null : creatorUid);
    setProfileSubView('profile');
    setActiveTab('profile');
  };

  const openOwnProfile = () => {
    setViewedProfileUid(null);
    setProfileSubView('profile');
    setActiveTab('profile');
  };

  return (
    <div className="flex h-[100dvh] w-full items-center justify-center bg-[#06020b] text-white overflow-hidden overscroll-none">
      {/* Ambient desktop backdrop glow */}
      <div className="pointer-events-none fixed inset-0 hidden sm:block">
        <div className="absolute -left-24 top-1/4 h-[420px] w-[420px] rounded-full bg-[#6d28d9]/22 blur-[120px]" />
        <div className="absolute -right-24 bottom-1/4 h-[420px] w-[420px] rounded-full bg-[#ec008c]/18 blur-[120px]" />
      </div>

      {/* Authentic Mobile / TikTok-Stage Viewport Container */}
      <div className="relative flex h-full w-full max-w-[460px] flex-col overflow-hidden overscroll-none bg-black sm:h-[94dvh] sm:max-h-[900px] sm:rounded-[36px] sm:border sm:border-[#a855f7]/25 sm:shadow-[0_24px_80px_rgba(0,0,0,0.9)]">
        {/* Offline Banner */}
        {!isOnline && (
          <div className="relative z-40 flex shrink-0 items-center gap-2 bg-[#ec008c]/25 px-4 py-1.5 text-[11px] font-semibold text-white">
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{strings.offlineBanner}</span>
          </div>
        )}

        {/* Active Screen Viewport */}
        <div className="relative flex-1 min-h-0 overflow-hidden overscroll-none">
          {activeTab === 'home' && (
            <FeedScreen
              strings={strings}
              currentUserId={uid}
              isGuest={isGuest}
              isOnline={isOnline}
              preferredLanguage={store.language}
              userInterests={uid ? (store.interestsByUid[uid] ?? []) : []}
              posts={visiblePublicPosts}
              cachedOfflinePosts={savedOfflinePosts}
              liveStreams={store.liveStreams}
              profiles={store.profiles}
              blockedUids={blockedUids}
              notInterestedPostIds={uid ? (store.notInterestedPostIds[uid] ?? []) : []}
              likedPostIds={likedPostIds}
              likedCommentIds={uid ? (store.likedCommentIds[uid] ?? []) : []}
              pinnedCommentByPost={store.pinnedCommentByPost}
              followedUids={followedUids}
              unreadMessagesCount={unreadMessagesCount}
              unreadNotifsCount={unreadNotifsCount}
              commentsByPost={store.comments}
              onLikePost={async (postId) => {
                if (!requireAuthOrPrompt({ type: 'LIKE_POST', postId })) return;
                const client = getSupabaseClient();
                if (!client || !supabaseAccessToken) {
                  setToast('Connect to Talent Unbound securely before liking.');
                  return;
                }
                const wasLiked = (likedPostIds ?? []).includes(postId);
                const result = wasLiked
                  ? await client.from('tu_likes').delete().eq('post_id', postId).eq('user_id', uid)
                  : await client.from('tu_likes').insert({ post_id: postId, user_id: uid });
                if (result.error) {
                  setToast('Like was not saved. Please try again.');
                  return;
                }
                setStore((prev) =>
                  recordWatchHistoryData(likePostData(prev, uid, postId), uid, postId),
                );
              }}
              onSharePost={handleSharePost}
              onAddComment={async (postId, text) => {
                if (!requireAuthOrPrompt({ type: 'ADD_COMMENT', postId, text })) return;
                const client = getSupabaseClient();
                const body = text.trim().slice(0, 500);
                if (!client || !supabaseAccessToken || !body) {
                  setToast('Comment could not be saved. Check your connection and try again.');
                  return;
                }
                const inserted = await client
                  .from('tu_comments')
                  .insert({ post_id: postId, author_id: uid, body })
                  .select('id, created_at')
                  .single();
                if (inserted.error || !inserted.data) {
                  setToast('Comment was not saved. Please try again.');
                  return;
                }
                setStore((prev) => {
                  const nextState = addCommentData(prev, uid, postId, body);
                  const current = nextState.comments[postId] ?? [];
                  const last = current[current.length - 1];
                  if (!last || last.authorId !== uid || last.text !== body) return prev;
                  return {
                    ...nextState,
                    comments: {
                      ...nextState.comments,
                      [postId]: current.map((comment) => comment.id === last.id
                        ? { ...comment, id: String(inserted.data.id), createdAt: new Date(inserted.data.created_at).getTime() }
                        : comment),
                    },
                  };
                });
                setToast('Comment posted.');
              }}
              onDeleteComment={async (postId, commentId) => {
                if (isGuest) return;
                const client = getSupabaseClient();
                if (!client || !supabaseAccessToken) {
                  setToast('Unable to connect securely. Comment was not deleted.');
                  return;
                }
                const deleted = await client.from('tu_comments').delete()
                  .eq('id', commentId).eq('post_id', postId).eq('author_id', uid);
                if (deleted.error) {
                  setToast('Comment was not deleted. Please try again.');
                  return;
                }
                setStore((prev) => {
                  const res = deleteCommentData(prev, uid, postId, commentId);
                  setToast(res.ok ? 'Comment deleted' : res.error ?? 'Comment deleted.');
                  return res.next;
                });
              }}
              onToggleCommentLike={(commentId) => {
                if (!requireAuthOrPrompt({ type: 'TOGGLE_COMMENT_LIKE', commentId })) return;
                setStore((prev) => toggleCommentLikeData(prev, uid, commentId));
              }}
              onTogglePinComment={(postId, commentId) => {
                if (isGuest) return;
                setStore((prev) => togglePinCommentData(prev, uid, postId, commentId));
                setToast('Pinned comment updated');
              }}
              onNotInterested={(postId) => {
                if (!requireAuthOrPrompt({ type: 'NOT_INTERESTED', postId })) return;
                setStore((prev) => markNotInterestedData(prev, uid, postId));
                setToast('Got it — we will show less like this');
              }}
              onDeletePost={(postId) => {
                if (isGuest) return;
                setStore((prev) => {
                  const res = deletePostData(prev, uid, postId);
                  setToast(res.ok ? 'Post permanently deleted' : res.error ?? 'Denied');
                  return res.next;
                });
              }}
              onSaveOffline={(post) => {
                if (!requireAuthOrPrompt({ type: 'SAVE_POST', postId: post.id })) return;
                setStore((prev) =>
                  recordWatchHistoryData(
                    toggleFavoritePostData(
                      toggleSaveOfflineData(prev, post, true),
                      uid,
                      post.id,
                    ),
                    uid,
                    post.id,
                  ),
                );
                setToast('Saved offline & added to Favorites');
              }}
              onFollowCreator={async (targetUid) => {
                if (!requireAuthOrPrompt({ type: 'FOLLOW_CREATOR', targetUid })) return;
                const client = getSupabaseClient();
                if (!client || !supabaseAccessToken || targetUid === uid) return;
                const isFollowing = (followedUids ?? []).includes(targetUid);
                const result = isFollowing
                  ? await client.from('tu_follows').delete().eq('follower_id', uid).eq('followed_id', targetUid)
                  : await client.from('tu_follows').insert({ follower_id: uid, followed_id: targetUid });
                if (result.error) {
                  setToast('Follow update was not saved. Please try again.');
                  return;
                }
                setStore((prev) => followCreatorData(prev, uid, targetUid));
                setToast(isFollowing ? 'Creator unfollowed.' : 'Creator followed.');
              }}
              onBlockUser={async (targetUid) => {
                if (!requireAuthOrPrompt({ type: 'REPORT_POST', postId: targetUid, reason: 'Block user' })) return;
                const client = getSupabaseClient();
                if (!client || !supabaseAccessToken || targetUid === uid) return;
                const isBlocked = blockedUids.includes(targetUid);
                const result = isBlocked
                  ? await client.from('tu_user_blocks').delete().eq('blocker_id', uid).eq('blocked_id', targetUid)
                  : await client.from('tu_user_blocks').insert({ blocker_id: uid, blocked_id: targetUid });
                if (result.error) {
                  setToast('Block setting was not saved. Please try again.');
                  return;
                }
                setStore((prev) => toggleBlockUserData(prev, uid, targetUid));
                setToast(isBlocked ? 'User unblocked.' : 'User blocked.');
              }}
              onReportPost={async (postId, reason) => {
                if (!requireAuthOrPrompt({ type: 'REPORT_POST', postId, reason })) return;
                const client = getSupabaseClient();
                if (!client || !supabaseAccessToken) {
                  setToast('Unable to submit report securely. Please try again.');
                  return;
                }
                const result = await client.from('tu_reports').insert({
                  reporter_id: uid,
                  target_type: 'POST',
                  target_id: postId,
                  reason: reason.trim().slice(0, 500),
                });
                if (result.error) {
                  setToast('Report was not submitted. Please try again.');
                  return;
                }
                setStore((prev) => submitReportData(prev, uid, 'POST', postId, reason));
                setToast('Report submitted to moderation.');
              }}
              onOpenLiveRoom={(streamId) => {
                setActiveLiveId(streamId);
                setActiveTab('discover');
              }}
              onOpenDiscover={() => {
                setActiveLiveId(null);
                setActiveTab('discover');
              }}
              onOpenMessages={() => {
                if (!requireAuthOrPrompt({ type: 'OPEN_MESSAGES' })) return;
                setInboxSubTab('chats');
                setActiveConvId(null);
                setActiveTab('inbox');
              }}
              onOpenNotifications={() => {
                if (!requireAuthOrPrompt({ type: 'OPEN_MESSAGES' })) return;
                setInboxSubTab('notifications');
                setActiveConvId(null);
                setActiveTab('inbox');
              }}
              onViewCreatorProfile={openCreatorProfile}
              onOpenCreatePost={() => {
                if (!requireAuthOrPrompt({ type: 'OPEN_CREATE_SHEET' })) return;
                setShowCreateSheet(true);
              }}
              onOpenAuth={(mode) => openAuthScreen(mode)}
            />
          )}

          {activeTab === 'discover' && (
            <LiveScreen
              strings={strings}
              currentUserId={uid}
              isGuest={isGuest}
              liveStreams={store.liveStreams}
              profiles={store.profiles}
              posts={visiblePublicPosts}
              activeStreamId={activeLiveId}
              liveMessagesByStream={store.liveMessages}
              privateAccount={privateAccount}
              blockedUids={blockedUids}
              onSelectStream={setActiveLiveId}
              onRequestGoLiveAuth={() => {
                requireAuthOrPrompt({ type: 'OPEN_LIVE_STUDIO' });
              }}
              onOpenLiveStudio={(mode, streamTitle) => {
                if (!requireAuthOrPrompt({ type: 'OPEN_LIVE_STUDIO' })) return;
                setLiveStudioMode(mode);
                setLiveStudioTitle(streamTitle);
                setShowLiveStudio(true);
              }}
              onRequestGiftAuth={(stream) => {
                requireAuthOrPrompt({
                  type: 'SEND_GIFT',
                  streamId: stream.id,
                  giftId: GIFT_CATALOG[0]?.id ?? 'rose',
                });
              }}
              onStartLiveStream={(title, category) => {
                if (!requireAuthOrPrompt({ type: 'OPEN_LIVE_STUDIO' })) return;
                setStore((prev) => {
                  const { next, streamId } = startLiveStreamData(
                    prev,
                    uid,
                    title,
                    category,
                  );
                  if (streamId) setActiveLiveId(streamId);
                  return next;
                });
              }}
              onEndLiveStream={(streamId) => {
                if (isGuest) return;
                setStore((prev) => endLiveStreamData(prev, streamId));
                setToast('Live broadcast ended');
              }}
              onSendLiveMessage={(streamId, text) => {
                if (!requireAuthOrPrompt({ type: 'SEND_LIVE_MESSAGE', streamId, text })) {
                  return;
                }
                setStore((prev) =>
                  sendLiveMessageData(prev, uid, streamId, text),
                );
              }}
              onSendGift={(stream, gift) => {
                if (!requireAuthOrPrompt({ type: 'SEND_GIFT', streamId: stream.id, giftId: gift.id })) {
                  return;
                }
                const idemKey = `gift_${crypto.randomUUID()}`;
                setStore((prev) => {
                  const { next, error } = sendVirtualGiftData(
                    prev,
                    uid,
                    stream,
                    gift,
                    idemKey,
                  );
                  setToast(
                    error ??
                      `Sent ${gift.emoji} ${gift.name}! (15% platform fee applied)`,
                  );
                  return next;
                });
              }}
              onViewCreatorProfile={openCreatorProfile}
              onOpenFeed={() => setActiveTab('home')}
            />
          )}

          {activeTab === 'inbox' && isGuest && (
            <div className="h-full overflow-y-auto overscroll-y-contain bg-black pb-24 no-scrollbar">
              <AuthScreen
                currentLanguage={store.language}
                recentDeletions={store.deletionRequests}
                initialMode={authMode}
                onSelectLanguage={setLanguage}
                onRegisterAccount={handleRegisterAccount}
                onLoginAccount={handleLoginAccount}
                onRequestLoginCode={handleRequestLoginCode}
                onVerifyLoginCode={handleVerifyLoginCode}
                onResendVerification={handleResendVerification}
                onResetPassword={handleResetPassword}
                authConfigError={authConfigError}
                onContinueAsGuest={() => setActiveTab('home')}
                onPublicDeleteAccount={handlePublicDeleteAccount}
              />
            </div>
          )}

          {activeTab === 'inbox' && !isGuest && (
            <ChatScreen
              key={inboxSubTab}
              strings={strings}
              currentUserId={uid}
              initialSubTab={inboxSubTab}
              conversations={store.conversations}
              notifications={notifications}
              stories={visibleStories}
              profiles={store.profiles}
              blockedUids={blockedUids}
              activityStatus={privateAccount?.privacySettings?.activityStatus ?? true}
              activeConversationId={activeConvId}
              chatMessagesByConv={store.chatMessages}
              pushEnabled={privateAccount?.pushNotificationsEnabled ?? true}
              onTogglePush={(enabled) =>
                setStore((prev) => {
                  const acct = prev.privateAccounts[uid];
                  if (!acct) return prev;
                  return {
                    ...prev,
                    privateAccounts: {
                      ...prev.privateAccounts,
                      [uid]: { ...acct, pushNotificationsEnabled: enabled },
                    },
                  };
                })
              }
              onMarkNotificationRead={(notifId) =>
                setStore((prev) => markNotificationReadData(prev, uid, notifId))
              }
              onMarkAllNotificationsRead={() =>
                setStore((prev) => markAllNotificationsReadData(prev, uid))
              }
              onAddStory={(text) =>
                setStore((prev) => addStoryData(prev, uid, text))
              }
              onSelectConversation={(convId) => {
                setActiveConvId(convId);
                if (convId) {
                  setStore((prev) => markConversationReadData(prev, convId));
                }
              }}
              onStartChatWith={(creator) => {
                setStore((prev) => {
                  const { next, convId } = getOrCreateConversationData(
                    prev,
                    uid,
                    creator,
                  );
                  setActiveConvId(convId);
                  return next;
                });
              }}
              onSendMessage={(conv, text) =>
                setStore((prev) =>
                  sendDirectMessageData(prev, uid, conv, text),
                )
              }
              onBlockUser={(targetUid) => {
                setStore((prev) => toggleBlockUserData(prev, uid, targetUid));
                setToast('User blocked');
              }}
              onReportUser={(targetUid, reason) =>
                setStore((prev) =>
                  submitReportData(prev, uid, 'USER', targetUid, reason),
                )
              }
              onToast={setToast}
              onBack={() => setActiveTab('home')}
            />
          )}

          {activeTab === 'studio' && isGuest && (
            <div className="flex h-full flex-col items-center justify-center bg-black px-6 pb-28 text-center">
              <div className="w-full max-w-sm space-y-4 rounded-3xl tu-card-purple p-6">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#ec008c]/45 bg-[#ec008c]/15">
                  <Film className="h-7 w-7 text-[#ff79c6]" />
                </div>
                <h2 className="font-display text-2xl font-extrabold text-white">
                  Creator Studio
                </h2>
                <p className="text-xs leading-relaxed text-[#b8a9cc]">
                  Sign in or create a free Talent Unbound account to unlock creator analytics, your wallet, payouts, ad campaigns, and LIVE Studio.
                </p>
                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => openAuthScreen('signup')}
                    className="h-12 w-full rounded-2xl bg-[#ec008c] font-display text-sm font-bold text-white tu-glow-pink cursor-pointer"
                  >
                    Create Account
                  </button>
                  <button
                    type="button"
                    onClick={() => openAuthScreen('login')}
                    className="h-11 w-full rounded-2xl border border-[#a855f7]/40 bg-[#1a1029] font-display text-sm font-semibold text-white cursor-pointer"
                  >
                    Log In
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('home')}
                    className="w-full pt-1 text-xs font-semibold text-[#a89bb8] hover:text-white cursor-pointer"
                  >
                    Continue watching videos
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'studio' && !isGuest && (
            <StudioScreen
              key={studioInitialTab}
              strings={strings}
              isAdminUser={isAdminUser}
              myProfile={myProfile}
              privateAccount={privateAccount}
              myPosts={myPosts}
              drafts={store.drafts[uid] ?? []}
              allProfiles={store.profiles}
              allPosts={store.posts}
              allStories={store.stories}
              liveStreams={store.liveStreams}
              campaigns={myCampaigns}
              transactions={transactions}
              reports={visibleReports}
              auditLogs={store.auditLogs}
              storyCleanupLogs={store.storyCleanupLogs}
              artistSounds={store.artistSounds}
              soundSubmissions={store.soundSubmissions}
              allTransactions={Object.values(store.transactions).flat()}
              ageVerifications={store.ageVerifications}
              activeQualificationPeriod={uid ? (store.qualificationPeriods?.[uid] ?? null) : null}
              qualificationHistory={store.qualificationHistory}
              partnerApplications={store.partnerApplications}
              qualifiedViewEvents={store.qualifiedViewEvents}
              premiumSubscriptions={store.premiumSubscriptions}
              verificationApplications={store.verificationApplications}
              coinWallet={uid ? (store.coinWallets?.[uid] ?? null) : null}
              coinLedger={store.coinLedger}
              bankWithdrawals={store.bankWithdrawals}
              appeals={store.appeals}
              aiSupportMessages={store.aiSupportMessages}
              supportTickets={store.supportTickets}
              supportAssignments={store.supportAssignments}
              platformConfig={store.platformConfig}
              initialTab={studioInitialTab}
              onToast={setToast}
              onSubmitAgeIdentity={(params) => {
                const res = submitAgeIdentityData(store, uid, params);
                if (res.error) return { error: res.error };
                setStore(res.next);
                return {};
              }}
              onApplyPartner={() => {
                const res = applyPartnerProgramData(store, uid);
                if (res.error) return { error: res.error };
                setStore(res.next);
                return {};
              }}
              onRequestPremium={(termsAccepted) => {
                const res = requestPremiumSubscriptionData(store, uid, termsAccepted);
                if (res.error) return { error: res.error };
                setStore(res.next);
                return {};
              }}
              onSubmitVerificationApp={(params) => {
                const res = submitVerificationApplicationData(store, uid, params);
                if (res.error) return { error: res.error };
                setStore(res.next);
                return {};
              }}
              onRequestBankWithdrawal={(params) => {
                const res = requestBankWithdrawalData(store, uid, params);
                if (res.error) return { error: res.error };
                setStore(res.next);
                return {};
              }}
              onAdminReviewPartnerApp={(appId, decision, reason) => {
                setStore((prev) => {
                  const res = adminReviewPartnerApplicationData(prev, uid, appId, decision, reason);
                  setToast(res.ok ? `Partner application ${decision}` : res.error ?? 'Denied');
                  return res.next;
                });
              }}
              onAdminReviewVerificationApp={(appId, decision, reason) => {
                setStore((prev) => {
                  const res = adminReviewVerificationData(prev, uid, appId, decision, reason);
                  setToast(res.ok ? `Verification ${decision}` : res.error ?? 'Denied');
                  return res.next;
                });
              }}
              onAdminTransitionBankWithdrawal={(payoutId, nextStatus, note) => {
                setStore((prev) => {
                  const res = adminTransitionBankWithdrawalData(prev, uid, payoutId, nextStatus, note);
                  setToast(res.ok ? `Withdrawal moved to ${nextStatus}` : res.error ?? 'Denied');
                  return res.next;
                });
              }}
              onAdminReviewAppeal={(appealId, decision, note) => {
                setStore((prev) => {
                  const res = adminReviewAppealData(prev, uid, appealId, decision, note);
                  setToast(res.ok ? `Appeal ${decision}` : res.error ?? 'Denied');
                  return res.next;
                });
              }}
              onAdminAssignSupportTicket={(ticketId, agentName, action) => {
                setStore((prev) => {
                  const res = adminAssignSupportTicketData(prev, uid, ticketId, agentName, action);
                  setToast(res.ok ? `Ticket ${action}: ${agentName}` : res.error ?? 'Denied');
                  return res.next;
                });
              }}
              onAdminUpdatePlatformConfig={(patch) => {
                setStore((prev) => {
                  const res = adminUpdatePlatformConfigData(prev, uid, patch);
                  setToast(res.ok ? 'Platform configuration updated' : res.error ?? 'Denied');
                  return res.next;
                });
              }}
              onDeletePost={(postId) => {
                setStore((prev) => {
                  const res = deletePostData(prev, uid, postId);
                  setToast(res.ok ? 'Post deleted' : res.error ?? 'Denied');
                  return res.next;
                });
              }}
              onDeleteDraft={(draftId) => {
                setStore((prev) => deleteDraftData(prev, uid, draftId));
                setToast('Draft deleted');
              }}
              onOpenCreate={() => {
                setPreselectedSoundId(null);
                setShowCreateSheet(true);
              }}
              onPublishArtistSound={(params) => {
                const res = publishArtistSoundData(store, uid, params);
                if (res.error) return { error: res.error };
                setStore(res.next);
                setToast('Sound published & campaign funded!');
                return {};
              }}
              onToggleArtistSound={(soundId) => {
                setStore((prev) => toggleArtistSoundStatusData(prev, uid, soundId));
                setToast('Sound campaign status updated');
              }}
              onUseSoundForVideo={(soundId) => {
                setPreselectedSoundId(soundId);
                setShowCreateSheet(true);
              }}
              onDepositCard={(cardNumber, expiry, cvv, amount, toAds) => {
                const digits = cardNumber.replace(/\D/g, '');
                if (!validateCardLuhn(digits)) {
                  setToast('Namba ya kadi si sahihi / Invalid card number');
                  return;
                }
                if (expiry.length < 4 || cvv.length < 3 || cvv.length > 4) {
                  setToast('Tarehe au CVV si sahihi / Invalid expiry or CVV');
                  return;
                }
                const idemKey = `dep_${crypto.randomUUID()}`;
                setStore((prev) => {
                  const { next, error } = depositWithCardData(prev, uid, {
                    amountUsd: amount,
                    cardLast4: digits.slice(-4),
                    cardBrand: detectCardBrand(digits),
                    allocateToAds: toAds,
                    idempotencyKey: idemKey,
                  });
                  setToast(
                    error ?? `Deposit $${amount.toFixed(2)} imefanikiwa!`,
                  );
                  return next;
                });
              }}
              onCreateAdCampaign={(title, region, format, budget, postId) => {
                const idemKey = `ad_${crypto.randomUUID()}`;
                setStore((prev) => {
                  const { next, error } = createAdCampaignData(prev, uid, {
                    title,
                    targetRegion: region,
                    mediaFormat: format,
                    dailyBudgetUsd: budget,
                    postId,
                    idempotencyKey: idemKey,
                  });
                  setToast(error ?? 'Ad campaign launched worldwide!');
                  return next;
                });
              }}
              onToggleCampaign={(campaignId) =>
                setStore((prev) => toggleCampaignData(prev, uid, campaignId))
              }
              onRequestPayout={(amount, method) => {
                const idemKey = `pay_${crypto.randomUUID()}`;
                setStore((prev) => {
                  const { next, error, netUsd } = requestPayoutData(
                    prev,
                    uid,
                    amount,
                    method,
                    idemKey,
                  );
                  setToast(
                    error ??
                      `Payout requested! Net $${(netUsd ?? amount).toFixed(2)} after 15% fee.`,
                  );
                  return next;
                });
              }}
              onActivateMonetization={() => {
                setStore((prev) => activateMonetizationData(prev, uid));
                setToast('Worldwide Monetization Activated!');
              }}
              onAdminVerifyCreator={(targetUid, verified) => {
                setStore((prev) =>
                  adminVerifyCreatorData(prev, uid, targetUid, verified),
                );
                setToast('Creator verification processed');
              }}
              onAdminResolveReport={(reportId, options) => {
                setStore((prev) =>
                  adminResolveReportData(prev, uid, reportId, options),
                );
                setToast(`Report marked ${options?.status ?? 'RESOLVED'}`);
              }}
              onAdminChangeRole={(targetUid, role) => {
                setStore((prev) => {
                  const res = adminChangeRoleData(prev, uid, targetUid, role);
                  setToast(res.ok ? `Role updated to ${role}` : res.error ?? 'Denied');
                  return res.next;
                });
              }}
              onAdminToggleSuspend={(targetUid) => {
                setStore((prev) => {
                  const res = adminToggleSuspendData(prev, uid, targetUid);
                  setToast(res.ok ? 'Account status updated' : res.error ?? 'Denied');
                  return res.next;
                });
              }}
              onAdminModerateContent={(targetType, targetId, action, reason) => {
                setStore((prev) => {
                  const res = adminModerateContentData(
                    prev,
                    uid,
                    targetType,
                    targetId,
                    action,
                    reason,
                  );
                  setToast(
                    res.ok
                      ? `${targetType === 'POST' ? 'Post' : 'Story'} ${action === 'REMOVE' ? 'removed' : 'restored'}`
                      : res.error ?? 'Denied',
                  );
                  return res.next;
                });
              }}
              onOpenLiveStudio={() => setShowLiveStudio(true)}
              onOpenSettings={() => {
                setViewedProfileUid(null);
                setProfileSubView('settings');
                setActiveTab('profile');
              }}
            />
          )}

          {activeTab === 'profile' && isGuest && !viewedProfileUid && (
            <div className="h-full overflow-y-auto overscroll-y-contain bg-black pb-24 no-scrollbar">
              <AuthScreen
                currentLanguage={store.language}
                recentDeletions={store.deletionRequests}
                initialMode={authMode}
                onSelectLanguage={setLanguage}
                onRegisterAccount={handleRegisterAccount}
                onLoginAccount={handleLoginAccount}
              onRequestLoginCode={handleRequestLoginCode}
              onVerifyLoginCode={handleVerifyLoginCode}
                onResendVerification={handleResendVerification}
                onResetPassword={handleResetPassword}
                authConfigError={authConfigError}
                onContinueAsGuest={() => setActiveTab('home')}
                onPublicDeleteAccount={handlePublicDeleteAccount}
              />
            </div>
          )}

          {activeTab === 'profile' && (!isGuest || Boolean(viewedProfileUid)) && (
            <ProfileScreen
              key={`${viewedProfileUid ?? 'me'}_${profileSubView}`}
              strings={strings}
              currentLanguage={store.language}
              darkTheme={store.darkTheme}
              myProfile={myProfile}
              viewedProfile={viewedProfile}
              isOwnProfile={isOwnProfile}
              isFollowingViewed={
                viewedProfile ? followedUids.includes(viewedProfile.userId) : false
              }
              privateAccount={privateAccount}
              allPosts={store.posts}
              likedPostIds={likedPostIds}
              watchHistoryIds={uid ? (store.watchHistoryByUid[uid] ?? []) : []}
              favoritePostIds={uid ? (store.favoritesByUid[uid] ?? []) : []}
              savedOfflinePosts={savedOfflinePosts}
              allProfiles={store.profiles}
              userLocation={store.locationByUid[uid] ?? ''}
              userInterests={store.interestsByUid[uid] ?? []}
              initialSubView={profileSubView}
              onSelectLanguage={setLanguage}
              onToggleDarkTheme={(dark) =>
                setStore((prev) => ({ ...prev, darkTheme: dark }))
              }
              onUpdateProfile={(data) => {
                setStore((prev) => {
                  const { next, error } = updateProfileData(prev, uid, data);
                  setToast(error ?? 'Profile updated');
                  return next;
                });
              }}
              onEnable2FA={async (pin, phone) => {
                const hash = await hashPin(pin);
                setStore((prev) => {
                  const acct = prev.privateAccounts[uid];
                  if (!acct) return prev;
                  return {
                    ...prev,
                    privateAccounts: {
                      ...prev.privateAccounts,
                      [uid]: {
                        ...acct,
                        twoFactorEnabled: true,
                        twoFactorPinHash: hash,
                        phone: phone.trim() || acct.phone,
                      },
                    },
                  };
                });
                setToast('2FA activated securely');
              }}
              onDisable2FA={() => {
                setStore((prev) => {
                  const acct = prev.privateAccounts[uid];
                  if (!acct) return prev;
                  return {
                    ...prev,
                    privateAccounts: {
                      ...prev.privateAccounts,
                      [uid]: { ...acct, twoFactorEnabled: false },
                    },
                  };
                });
                setToast('2FA disabled');
              }}
              onUpdateAlerts={(sms, email, phone) => {
                setStore((prev) => {
                  const acct = prev.privateAccounts[uid];
                  if (!acct) return prev;
                  return {
                    ...prev,
                    privateAccounts: {
                      ...prev.privateAccounts,
                      [uid]: {
                        ...acct,
                        pushNotificationsEnabled: sms,
                        smsAlertsEnabled: sms,
                        emailAlertsEnabled: email,
                        phone: phone.trim() || acct.phone,
                      },
                    },
                  };
                });
                setToast('Notification preferences saved');
              }}
              onUpdatePrivacy={(patch) => {
                setStore((prev) => updatePrivacySettingsData(prev, uid, patch));
                setToast('Privacy setting updated');
              }}
              onFreeUpCache={() => {
                setStore((prev) => {
                  const { next, freedCount } = freeUpCacheData(prev, uid);
                  setToast(
                    freedCount > 0
                      ? `Freed ${freedCount} temporary cache items`
                      : 'Cache is already clean',
                  );
                  return next;
                });
              }}
              onDeletePost={(postId) => {
                setStore((prev) => {
                  const res = deletePostData(prev, uid, postId);
                  setToast(res.ok ? 'Post permanently deleted' : res.error ?? 'Denied');
                  return res.next;
                });
              }}
              onVerifyPassword={(password) =>
                verifyAccountPasswordData(store, uid, password)
              }
              onDeleteAccount={() => {
                const { next, record } = deleteAccountData(
                  store,
                  uid,
                  'APP_SETTINGS',
                );
                setStore(next);
                setToast(`Account deleted (${record.referenceId})`);
                return record;
              }}
              onUnblockUser={(targetUid) => {
                setStore((prev) => toggleBlockUserData(prev, uid, targetUid));
                setToast('User unblocked');
              }}
              onUnmuteUser={(targetUid) => {
                setStore((prev) => toggleMuteUserData(prev, uid, targetUid));
                setToast('User unmuted');
              }}
              onToggleDeactivate={(deactivated) => {
                setStore((prev) => toggleDeactivateAccountData(prev, uid, deactivated));
                setToast(deactivated ? 'Account paused locally' : 'Account reactivated');
              }}
              onDownloadData={() => {
                try {
                  const data = buildUserDataExport(store, uid);
                  const blob = new Blob([JSON.stringify(data, null, 2)], {
                    type: 'application/json',
                  });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = 'talent-unbound-data-export.json';
                  document.body.appendChild(a);
                  a.click();
                  document.body.removeChild(a);
                  URL.revokeObjectURL(url);
                  setToast('JSON data export downloaded');
                } catch {
                  setToast('Could not generate export file');
                }
              }}
              onSubmitProblemReport={(reason) => {
                setStore((prev) =>
                  submitReportData(prev, uid, 'USER', uid, reason),
                );
              }}
              onOpenStudioTab={(tab) => {
                if (tab === 'partner' && uid) {
                  setStore((prev) => ensureQualificationPeriodData(prev, uid).next);
                }
                setStudioInitialTab(tab);
                setActiveTab('studio');
              }}
              onOpenSupport={(mode) => setShowSupportMode(mode)}
              onOpenLiveStudio={() => setShowLiveStudio(true)}
              onToggleFollow={(targetUid) => {
                if (!requireAuthOrPrompt({ type: 'FOLLOW_CREATOR', targetUid })) return;
                setStore((prev) => followCreatorData(prev, uid, targetUid));
              }}
              onMessageCreator={(creator) => {
                if (!requireAuthOrPrompt({ type: 'OPEN_MESSAGES', targetCreatorUid: creator.userId })) {
                  return;
                }
                setStore((prev) => {
                  const { next, convId } = getOrCreateConversationData(
                    prev,
                    uid,
                    creator,
                  );
                  setActiveConvId(convId);
                  return next;
                });
                setInboxSubTab('chats');
                setActiveTab('inbox');
              }}
              onBack={() => {
                setViewedProfileUid(null);
                setProfileSubView('profile');
                setActiveTab('home');
              }}
              onOpenFeed={() => setActiveTab('home')}
              onSignOut={handleSignOut}
              onToast={setToast}
              authAssuranceLevel={authAssuranceLevel}
              showOwnerBootstrap={Boolean(
                session &&
                  isSupabaseAuthConfigured() &&
                  session.email.toLowerCase() === ADMIN_EMAIL.toLowerCase() &&
                  myRole !== 'SUPER_ADMIN',
              )}
              onClaimOwnerBootstrap={handleClaimOwnerBootstrap}
            />
          )}
        </div>

        {/* DOCKED LABELED BOTTOM NAVIGATION BAR (Exact match to TALENT_UNBOUND__ba8fb3e8.png) */}
        <nav
          aria-label="Primary navigation"
          className="tu-bottom-bar absolute inset-x-0 bottom-0 z-30 flex items-center justify-around px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
        >
          {/* Home */}
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className={`flex min-w-[54px] flex-col items-center gap-0.5 py-0.5 transition cursor-pointer ${
              activeTab === 'home'
                ? 'text-[#ec008c]'
                : 'text-white/65 hover:text-white'
            }`}
            aria-label="Home"
          >
            <Home className="h-5 w-5" />
            <span className="text-[10px] font-bold">Home</span>
          </button>

          {/* Discover */}
          <button
            type="button"
            onClick={() => {
              setActiveLiveId(null);
              setActiveTab('discover');
            }}
            className={`flex min-w-[54px] flex-col items-center gap-0.5 py-0.5 transition cursor-pointer ${
              activeTab === 'discover'
                ? 'text-[#ec008c]'
                : 'text-white/65 hover:text-white'
            }`}
            aria-label="Discover"
          >
            <Search className="h-5 w-5" />
            <span className="text-[10px] font-bold">Discover</span>
          </button>

          {/* Center White Rounded + Create Button (pink/purple neon edges) */}
          <button
            type="button"
            onClick={() => {
              if (!requireAuthOrPrompt({ type: 'OPEN_CREATE_SHEET' })) return;
              setShowCreateSheet(true);
            }}
            className="tu-create-btn flex h-9 w-12 items-center justify-center rounded-xl transition hover:scale-105 active:scale-95 cursor-pointer"
            aria-label="Create post or go live"
          >
            <Plus className="h-5 w-5 stroke-[2.8]" />
          </button>

          {/* Inbox (with unread badge — matching Talent Unbound Showcase) */}
          <button
            type="button"
            onClick={() => {
              setInboxSubTab('chats');
              setActiveConvId(null);
              setActiveTab('inbox');
            }}
            className={`relative flex min-w-[54px] flex-col items-center gap-0.5 py-0.5 transition cursor-pointer ${
              activeTab === 'inbox'
                ? 'text-[#ec008c]'
                : 'text-white/65 hover:text-white'
            }`}
            aria-label="Inbox"
          >
            <span className="relative">
              <MessageSquare className="h-5 w-5" />
              {unreadMessagesCount + unreadNotifsCount > 0 && (
                <span className="absolute -right-2 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#ec008c] px-1 text-[9px] font-bold text-white tabular-nums">
                  {Math.min(99, unreadMessagesCount + unreadNotifsCount)}
                </span>
              )}
            </span>
            <span className="text-[10px] font-bold">Inbox</span>
          </button>

          {/* Profile */}
          <button
            type="button"
            onClick={openOwnProfile}
            className={`flex min-w-[54px] flex-col items-center gap-0.5 py-0.5 transition cursor-pointer ${
              activeTab === 'profile'
                ? 'text-[#ec008c]'
                : 'text-white/65 hover:text-white'
            }`}
            aria-label="Profile"
          >
            <User className="h-5 w-5" />
            <span className="text-[10px] font-bold">Profile</span>
          </button>
        </nav>

        {/* Upgraded Creation Studio Sheet */}
        {showCreateSheet && !isGuest && (
          <CreateStudioSheet
            key={preselectedSoundId ?? 'default'}
            strings={strings}
            drafts={store.drafts[uid] ?? []}
            availableSounds={store.artistSounds}
            preselectedSoundId={preselectedSoundId}
            currentUserId={uid}
            supabaseAccessToken={supabaseAccessToken}
            onClose={() => {
              setShowCreateSheet(false);
              setPreselectedSoundId(null);
            }}
            onOpenLiveStudio={() => setShowLiveStudio(true)}
            onSaveDraft={(dft) =>
              setStore((prev) => saveDraftData(prev, uid, dft))
            }
            onDeleteDraft={(draftId) =>
              setStore((prev) => deleteDraftData(prev, uid, draftId))
            }
            onPublish={async (post) => {
              let postToPublish = post;
              if (post.mediaUrl?.startsWith('r2:')) {
                const client = getSupabaseClient();
                if (!client || !supabaseAccessToken) {
                  setToast('Your secure session is missing. Sign in again before publishing.');
                  return false;
                }
                const { data: saved, error } = await client
                  .from('tu_posts')
                  .insert({
                    author_id: uid,
                    caption: post.caption,
                    media_path: post.mediaUrl,
                    media_type: 'VIDEO',
                    visibility: post.visibility,
                    category: post.category,
                    hashtags: post.hashtags,
                    monetized_ad: post.monetizedAd,
                    allow_comments: post.allowComments,
                    allow_downloads: post.allowDownloads,
                  })
                  .select('id')
                  .single();
                if (error || !saved?.id) {
                  setToast(error?.message ?? 'The video uploaded, but its post could not be saved.');
                  return false;
                }
                const signed = await callTalentUnboundEdgeFunction<{ signed_url?: string }>('tu-r2-media', {
                  accessToken: supabaseAccessToken,
                  body: { action: 'presign-read', post_id: saved.id },
                  timeoutMs: 20_000,
                });
                postToPublish = {
                  ...post,
                  mediaUrl: signed.ok && typeof signed.data?.signed_url === 'string'
                    ? signed.data.signed_url
                    : null,
                };
              }

              let earnedNet = 0;
              setStore((prev) => {
                const withPost = createPostData(prev, uid, postToPublish);
                const newPostId = withPost.posts[0]?.id;
                if (post.soundId && newPostId && withPost.posts.length > prev.posts.length) {
                  const reward = claimSoundUseRewardData(
                    withPost,
                    uid,
                    post.soundId,
                    newPostId,
                  );
                  if (reward.rewarded) earnedNet = reward.netUsd;
                  return reward.next;
                }
                return withPost;
              });
              setPreselectedSoundId(null);
              setActiveTab('home');
              setToast(earnedNet > 0
                ? `Published! You earned +${earnedNet.toFixed(2)} net from sound!`
                : 'Published to Talent Unbound!');
              return true;
            }}
            onToast={setToast}
          />
        )}

        {/* Snackbar Toast */}
        {toast && (
          <div className="pointer-events-none absolute top-4 left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-full border border-[#ec008c]/40 bg-[#1a0d29]/95 px-4 py-2 text-xs font-bold text-white shadow-2xl backdrop-blur-md">
            {toast}
          </div>
        )}
      </div>

      {/* PNG Logo Startup Splash Screen */}
      {showSplash && <StartupSplash onFinish={() => setShowSplash(false)} />}

      {/* Guest Action Auth Prompt Modal */}
      <AuthPromptModal
        open={authPromptOpen}
        pendingAction={pendingAction}
        onCreateAccount={() => openAuthScreen('signup')}
        onLogIn={() => openAuthScreen('login')}
        onDismiss={() => {
          setAuthPromptOpen(false);
          setPendingAction(null);
        }}
      />

      {/* Fullscreen Professional Desktop & Mobile LIVE Studio */}
      {showLiveStudio && !isGuest && (
        <div className="fixed inset-0 z-[100] bg-black">
          <LiveStudio
            key={`${liveStudioMode}_${liveStudioTitle ?? 'default'}`}
            currentUserId={uid}
            myProfile={myProfile}
            allProfiles={store.profiles}
            activeStream={studioActiveStream}
            liveMessages={
              studioActiveStream ? store.liveMessages[studioActiveStream.id] ?? [] : []
            }
            isOnline={isOnline}
            initialMode={liveStudioMode}
            initialTitle={liveStudioTitle}
            onStartBroadcast={({ title, description, category, isAdultStream }) => {
              setStore((prev) => {
                const { next, streamId } = startLiveStreamData(
                  prev,
                  uid,
                  title,
                  category,
                );
                const enriched = {
                  ...next,
                  liveStreams: next.liveStreams.map((s) =>
                    s.id === streamId
                      ? { ...s, description, isAdultStream }
                      : s,
                  ),
                };
                setStudioStreamId(streamId);
                return enriched;
              });
            }}
            onStopBroadcast={(streamId) => {
              setStore((prev) => endLiveStreamData(prev, streamId));
              setStudioStreamId(null);
              setToast('Live broadcast ended');
            }}
            onSendChat={(streamId, text) =>
              setStore((prev) => sendLiveMessageData(prev, uid, streamId, text))
            }
            onInviteGuest={(streamId, guest) =>
              setStore((prev) => inviteGuestToStreamData(prev, streamId, guest))
            }
            onGuestAction={(streamId, guestUid, action) =>
              setStore((prev) =>
                updateGuestStatusData(prev, uid, streamId, guestUid, action),
              )
            }
            onClose={() => setShowLiveStudio(false)}
            onToast={setToast}
          />
        </div>
      )}

      {/* CHAT WITH TU (AI Support) & CHAT TO HUMAN (Live Team) */}
      {showSupportMode && !isGuest && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/95">
          <div className="h-full w-full max-w-[460px] bg-black sm:h-[94dvh] sm:max-h-[900px] sm:rounded-[36px] sm:border sm:border-[#a855f7]/30 overflow-hidden">
            <SupportCenterView
              initialMode={showSupportMode}
              myUserId={uid}
              aiMessages={store.aiSupportMessages?.[uid] ?? []}
              tickets={store.supportTickets ?? []}
              ticketMessages={store.supportMessages ?? {}}
              aiContext={{
                followersCount: myProfile?.followersCount ?? 0,
                periodQualifiedViews: store.qualificationPeriods?.[uid]?.periodQualifiedViews ?? 0,
                identityStatus: store.ageVerifications?.[uid]?.identityStatus ?? 'UNVERIFIED',
                partnerStatus: myProfile?.monetized ? 'PARTNER' : 'QUALIFYING',
              }}
              onBack={() => setShowSupportMode(null)}
              onAppendAiMessage={(role, content) =>
                setStore((prev) => appendAiSupportMessageData(prev, uid, role, content))
              }
              onCreateTicket={(params) => {
                const res = createSupportTicketData(store, uid, params);
                if (res.error) return { error: res.error };
                setStore(res.next);
                return { ticketId: res.ticketId };
              }}
              onReplyTicket={(ticketId, body, attachmentName) => {
                const res = replySupportTicketData(store, uid, ticketId, body, { attachmentName });
                if (res.error) return { error: res.error };
                setStore(res.next);
                return {};
              }}
              onToast={setToast}
            />
          </div>
        </div>
      )}
    </div>
  );
}
