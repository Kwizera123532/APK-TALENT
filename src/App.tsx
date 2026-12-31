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
import { useCallback, useEffect, useRef, useState } from 'react';
import { AuthPromptModal } from './components/AuthPromptModal';
import { AuthScreen, type AuthScreenMode } from './components/AuthScreen';
import { CreateStudioSheet } from './components/CreateStudioSheet';
import { OnboardingScreen } from './components/OnboardingScreen';
import { SharedVideoLanding } from './components/SharedVideoLanding';
import { StartupSplash } from './components/StartupSplash';
import { SupportCenterView } from './components/SupportCenterView';
import { VideoShareSheet } from './components/VideoShareSheet';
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
  markNotificationReadData,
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
  confirmPasswordResetCode,
  fetchServerVerifiedRole,
  hydrateFromSupabaseSession,
  requestPasswordResetCode,
  resendVerificationEmail,
  sendPasswordResetEmail,
  signInWithEmailOrUsernameWithSupabase,
  signOutFromSupabase,
  signUpWithSupabase,
  verifyEmailOtpWithSupabase,
  updateRecoveredPasswordWithSupabase,
} from './lib/supabaseAuth';
import {
  getSupabaseAuthConfigError,
  getSupabaseClient,
  isSupabaseAuthConfigured,
  resetSupabaseClientCache,
} from './lib/supabaseClient';
import { hydrateRuntimeSupabasePublicConfig } from './lib/supabaseConfig';
import {
  clearSignedPlaybackCache,
  deleteProductionPostFromSupabase,
  fetchProductionPostsFromSupabase,
  mergePostsById,
} from './utils/r2Upload';
import {
  claimPendingActionOnce,
  createPendingAction,
} from './utils/guestAccess';
import { canAccessAdminConsole } from './utils/securityPolicy';
import { sendCoinGift } from './utils/coinActions';
import { parseVideoIdFromLocation } from './utils/videoSharing';
import {
  hashPin,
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
  const [showPasswordRecovery, setShowPasswordRecovery] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [supabaseAccessToken, setSupabaseAccessToken] = useState<string | null>(null);
  const [authAssuranceLevel, setAuthAssuranceLevel] = useState<'aal1' | 'aal2' | 'unknown'>('unknown');
  const [productionPosts, setProductionPosts] = useState<SocialPost[]>([]);
  const [feedLoading, setFeedLoading] = useState(false);
  const [feedLoadError, setFeedLoadError] = useState<string | null>(null);
  const [feedResetSignal, setFeedResetSignal] = useState(0);
  const [pinnedTopPostId, setPinnedTopPostId] = useState<string | null>(null);
  const [shareSheetPost, setShareSheetPost] = useState<SocialPost | null>(null);
  const [sharedLandingVideoId, setSharedLandingVideoId] = useState<string | null>(() =>
    typeof window !== 'undefined'
      ? parseVideoIdFromLocation(window.location.pathname, window.location.search)
      : null,
  );
  const [supabaseConfigVersion, setSupabaseConfigVersion] = useState(0);
  const consumedActionIdsRef = useRef<Set<string>>(new Set());
  const authConfigError = getSupabaseAuthConfigError();
  const isSupabaseConfigured = isSupabaseAuthConfigured();

  // If public Supabase keys were not baked at build time, try hydrating the
  // non-privileged publishable/anon key from our own server runtime config endpoint.
  useEffect(() => {
    if (isSupabaseAuthConfigured()) return;
    let active = true;
    void fetch('/api/config/public', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: {
        configured?: boolean;
        supabaseUrl?: string;
        supabasePublishableKey?: string;
        supabaseAnonKey?: string;
      } | null) => {
        const publicKey = payload?.supabasePublishableKey ?? payload?.supabaseAnonKey;
        if (!active || !payload?.configured || !publicKey) return;
        const hydrated = hydrateRuntimeSupabasePublicConfig({
          url: payload.supabaseUrl,
          anonKey: publicKey,
        });
        if (hydrated.ok) {
          resetSupabaseClientCache();
          setSupabaseConfigVersion((v) => v + 1);
        }
      })
      .catch(() => {
        // Keep exact diagnostic error visible if runtime config endpoint is unavailable.
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    saveStore(store);
  }, [store]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', store.darkTheme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', store.darkTheme ? '#000000' : '#FFFFFF');
    }
  }, [store.darkTheme]);

  useEffect(() => {
    document.documentElement.lang = store.language;
  }, [store.language]);

  useEffect(() => {
    const onUp = () => setIsOnline(true);
    const onDown = () => setIsOnline(false);
    window.addEventListener('online', onUp);
    window.addEventListener('offline', onDown);
    const onPopState = () => {
      setSharedLandingVideoId(
        parseVideoIdFromLocation(window.location.pathname, window.location.search),
      );
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('online', onUp);
      window.removeEventListener('offline', onDown);
      window.removeEventListener('popstate', onPopState);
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
      if (event === 'PASSWORD_RECOVERY') {
        setShowPasswordRecovery(true);
        setAuthMode('recovery');
        setViewedProfileUid(null);
        setActiveTab('profile');
        return;
      }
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
  }, [supabaseConfigVersion]);

  // Load production posts strictly from public.tu_posts whenever Supabase is configured
  const refreshProductionPosts = useCallback(
    async (options?: { preservePost?: SocialPost | null }) => {
      if (!isSupabaseConfigured) return;
      setFeedLoading(true);
      setFeedLoadError(null);
      const res = await fetchProductionPostsFromSupabase({
        accessToken: supabaseAccessToken,
        includeOwnNonPublic: Boolean(supabaseAccessToken),
      });
      setFeedLoading(false);
      if (res.ok) {
        const merged = options?.preservePost
          ? mergePostsById(res.posts, [options.preservePost])
          : res.posts;
        setProductionPosts(merged);
        setFeedLoadError(null);
      } else {
        setFeedLoadError(res.error);
        if (options?.preservePost) {
          setProductionPosts((prev) => mergePostsById([options.preservePost!], prev));
        }
      }
    },
    [isSupabaseConfigured, supabaseAccessToken],
  );

  const pinnedTopPostIdRef = useRef<string | null>(null);
  pinnedTopPostIdRef.current = pinnedTopPostId;

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;
    setFeedLoading(true);
    setFeedLoadError(null);
    void fetchProductionPostsFromSupabase({
      accessToken: supabaseAccessToken,
      includeOwnNonPublic: Boolean(supabaseAccessToken),
    }).then((res) => {
      if (!active) return;
      setFeedLoading(false);
      if (res.ok) {
        const pinnedId = pinnedTopPostIdRef.current;
        setProductionPosts((prev) =>
          // Preserve a just-published post if this effect fires right around upload completion
          pinnedId
            ? mergePostsById(
                res.posts,
                prev.filter((p) => p.id === pinnedId),
              )
            : res.posts,
        );
        setFeedLoadError(null);
      } else {
        setFeedLoadError(res.error);
      }
    });
    return () => {
      active = false;
    };
  }, [isSupabaseConfigured, supabaseAccessToken]);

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
        const gift = GIFT_CATALOG.find((g) => g.id === claimed.giftId);
        if (!gift) return baseState;
        void sendCoinGift('LIVE', claimed.streamId, claimed.giftId).then((result) => {
          setToast(result.ok
            ? result.duplicate ? 'This gift was already processed. Check your wallet.' : `Sent ${gift.emoji} ${gift.name}. ${Number(result.coins_charged ?? 0)} coins charged; creator earned $${(Number(result.creator_earnings_cents ?? 0) / 100).toFixed(2)}.`
            : result.error ?? 'Gift could not be sent.');
        });
        return baseState;
      }
      case 'SEND_POST_GIFT': {
        const gift = GIFT_CATALOG.find((g) => g.id === claimed.giftId);
        if (!gift) return baseState;
        void sendCoinGift('POST', claimed.postId, claimed.giftId).then((result) => {
          setToast(result.ok
            ? `Sent ${gift.emoji} ${gift.name} to the creator. ${Number(result.coins_charged ?? 0)} coins charged.`
            : result.error ?? 'Gift could not be sent.');
        });
        return baseState;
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
    displayName?: string;
    handle?: string;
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

  const handleVerifySignupOtp = async (input: { email: string; token: string }): Promise<{ error?: string }> => {
    const res = await verifyEmailOtpWithSupabase({ ...input, type: 'signup' });
    if (!res.ok || !res.session) return { error: res.error ?? 'Could not verify email code.' };
    const verifiedSession = res.session;
    setSupabaseAccessToken(res.accessToken ?? null);
    setAuthAssuranceLevel(res.assuranceLevel ?? 'unknown');
    setAuthPromptOpen(false);
    setTwoFactorUnlocked(true);
    setStore((prev) => bootstrapSession(prev, verifiedSession, true, res.preferredHandle, {
      verifiedBootstrapRole: res.roleState?.role ?? 'CREATOR',
      verifiedCreator: res.roleState?.verifiedCreator ?? false,
      suspended: res.roleState?.suspended ?? false,
      syncServerRole: true,
    }));
    return {};
  };

  const handleResendSignupOtp = async (email: string) => {
    const client = getSupabaseClient();
    if (!client) return { ok: false, error: getSupabaseAuthConfigError() ?? 'Supabase Auth unavailable.' };
    const { error } = await client.auth.resend({ type: 'signup', email: email.trim().toLowerCase() });
    return error ? { ok: false, error: 'Could not resend code. Please wait and try again.' } : { ok: true, message: 'A fresh 6-digit code has been sent.' };
  };

  const handleLoginAccount = async (input: {
    identifier: string;
    password: string;
  }): Promise<{ error?: string }> => {
    const res = await signInWithEmailOrUsernameWithSupabase(input);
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
    if (res.roleState?.roleLookupError) {
      setToast(`Signed in, but role verification warned: ${res.roleState.roleLookupError}`);
    }
    return {};
  };

  const handleResendVerification = async (email: string) =>
    resendVerificationEmail(email);

  const handleResetPassword = async (email: string) =>
    sendPasswordResetEmail(email);

  const handleRequestPasswordResetCode = async (email: string) =>
    requestPasswordResetCode(email);

  const handleConfirmPasswordResetCode = async (input: {
    email: string;
    token: string;
    newPassword: string;
  }) => confirmPasswordResetCode(input);

  const handleUpdateRecoveredPassword = async (newPassword: string) => {
    const res = await updateRecoveredPasswordWithSupabase(newPassword);
    if (res.ok) {
      setShowPasswordRecovery(false);
      setSupabaseAccessToken(null);
      setAuthAssuranceLevel('unknown');
      setStore((prev) => (prev.session ? { ...prev, session: null } : prev));
      setAuthMode('login');
    }
    return res;
  };

  const handleCancelRecovery = () => {
    setShowPasswordRecovery(false);
    void signOutFromSupabase();
    setSupabaseAccessToken(null);
    setAuthAssuranceLevel('unknown');
    setStore((prev) => (prev.session ? { ...prev, session: null } : prev));
    setAuthMode('login');
  };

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
    clearSignedPlaybackCache();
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
  const allMergedPosts = isSupabaseConfigured
    ? mergePostsById(productionPosts, store.posts)
    : store.posts;
  const visiblePublicPosts = isSupabaseConfigured
    ? productionPosts.filter((p) => !p.removedByModeration && p.visibility === 'public')
    : store.posts.filter((p) => !p.removedByModeration && p.visibility === 'public');
  const visibleStories = store.stories.filter(
    (s) => !s.removedByModeration && s.expiresAt > Date.now(),
  );
  const myPosts = uid ? allMergedPosts.filter((p) => p.authorId === uid) : [];
  const handleDeletePost = (postId: string) => {
    if (isGuest) return;
    const prodPost = productionPosts.find((p) => p.id === postId);
    if (prodPost && isSupabaseConfigured && supabaseAccessToken) {
      void deleteProductionPostFromSupabase({
        postId: prodPost.id,
        mediaKey: prodPost.mediaKey ?? null,
        thumbnailKey: prodPost.thumbnailKey ?? null,
        accessToken: supabaseAccessToken,
      }).then((delRes) => {
        if (delRes.ok) {
          setProductionPosts((prev) => prev.filter((p) => p.id !== postId));
          if (pinnedTopPostId === postId) setPinnedTopPostId(null);
          setToast('Post permanently deleted');
        } else {
          setToast(delRes.error);
        }
      });
      return;
    }
    setStore((prev) => {
      const res = deletePostData(prev, uid, postId);
      setToast(res.ok ? 'Post permanently deleted' : res.error ?? 'Denied');
      return res.next;
    });
  };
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
      <div className="tu-safe-header flex min-h-[100dvh] items-center justify-center bg-black p-6 text-white">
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

  const handleSharePost = (post: SocialPost) => {
    setShareSheetPost(post);
  };

  const handleShareCountUpdated = (postId: string, sharesCount: number | 'increment') => {
    setProductionPosts((prev) =>
      prev.map((p) =>
        p.id === postId
          ? { ...p, sharesCount: sharesCount === 'increment' ? p.sharesCount + 1 : sharesCount }
          : p,
      ),
    );
    if (sharesCount === 'increment') {
      setStore((prev) => sharePostData(prev, postId));
    } else {
      setStore((prev) => ({
        ...prev,
        posts: prev.posts.map((p) => (p.id === postId ? { ...p, sharesCount } : p)),
      }));
    }
    setShareSheetPost((prev) =>
      prev && prev.id === postId
        ? { ...prev, sharesCount: sharesCount === 'increment' ? prev.sharesCount + 1 : sharesCount }
        : prev,
    );
  };

  const closeSharedVideoLanding = () => {
    setSharedLandingVideoId(null);
    if (typeof window !== 'undefined') {
      const nextUrl = `${window.location.origin}/`;
      window.history.replaceState({}, '', nextUrl);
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

  const isVideoStageTab = activeTab === 'home';

  return (
    <div className="flex h-[100dvh] min-h-[100svh] w-full items-center justify-center bg-[#06020b] text-white overflow-hidden overflow-x-hidden overscroll-none [.dark_&]:bg-[#06020b] [html:not(.dark)_&]:bg-[#FFFFFF] [html:not(.dark)_&]:text-[#12091c]">
      {/* Ambient desktop backdrop glow */}
      <div className="pointer-events-none fixed inset-0 hidden min-[601px]:block">
        <div className="absolute -left-24 top-1/4 h-[420px] w-[420px] rounded-full bg-[#6d28d9]/22 blur-[120px]" />
        <div className="absolute -right-24 bottom-1/4 h-[420px] w-[420px] rounded-full bg-[#ec008c]/18 blur-[120px]" />
      </div>

      {/* Responsive App Shell: edge-to-edge on phones; 9:16 480px feed or 720px studio/profile/wallet on tablets/desktops */}
      <div
        className={`tu-app-shell relative flex h-full w-full flex-col overflow-hidden overflow-x-hidden overscroll-none bg-black ${
          isVideoStageTab ? 'tu-app-shell--feed' : 'tu-app-shell--content'
        }`}
      >
        {/* Offline Banner */}
        {!isOnline && (
          <div className="relative z-40 flex shrink-0 items-center gap-2 bg-[#ec008c]/25 px-4 py-1.5 text-[11px] font-semibold text-white" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 6px)' }}>
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{strings.offlineBanner}</span>
          </div>
        )}

        {/* Active Screen Viewport */}
        <div
          className={`relative flex-1 min-h-0 overflow-hidden overflow-x-hidden overscroll-none ${
            activeTab === 'home' || activeTab === 'discover' ? '' : 'tu-theme-surface'
          }`}
        >
          {activeTab === 'home' && (
            <FeedScreen
              strings={strings}
              currentUserId={uid}
              supabaseAccessToken={supabaseAccessToken}
              isGuest={isGuest}
              isOnline={isOnline}
              preferredLanguage={store.language}
              userInterests={uid ? (store.interestsByUid[uid] ?? []) : []}
              posts={visiblePublicPosts}
              feedLoading={feedLoading && visiblePublicPosts.length === 0}
              feedError={feedLoadError}
              onRetryFeed={() => void refreshProductionPosts()}
              resetSignal={feedResetSignal}
              pinnedTopPostId={pinnedTopPostId}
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
              onLikePost={(postId) => {
                if (!requireAuthOrPrompt({ type: 'LIKE_POST', postId })) return;
                setStore((prev) =>
                  recordWatchHistoryData(likePostData(prev, uid, postId), uid, postId),
                );
              }}
              onSharePost={handleSharePost}
              onSendVideoGift={(post, gift) => {
                if (!requireAuthOrPrompt({ type: 'SEND_POST_GIFT', postId: post.id, giftId: gift.id })) return;
                void sendCoinGift('POST', post.id, gift.id).then((result) => {
                  setToast(result.ok
                    ? result.duplicate ? 'This gift was already processed. Check your wallet.' : `Sent ${gift.emoji} ${gift.name} to the creator. ${Number(result.coins_charged ?? 0)} coins charged; creator earned $${(Number(result.creator_earnings_cents ?? 0) / 100).toFixed(2)}.`
                    : result.error ?? 'Gift could not be sent.');
                });
              }}
              onAddComment={(postId, text) => {
                if (!requireAuthOrPrompt({ type: 'ADD_COMMENT', postId, text })) return;
                setStore((prev) =>
                  recordWatchHistoryData(addCommentData(prev, uid, postId, text), uid, postId),
                );
              }}
              onDeleteComment={(postId, commentId) => {
                if (isGuest) return;
                setStore((prev) => {
                  const res = deleteCommentData(prev, uid, postId, commentId);
                  setToast(res.ok ? 'Comment deleted' : res.error ?? 'Denied');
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
              onDeletePost={handleDeletePost}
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
              onFollowCreator={(targetUid) => {
                if (!requireAuthOrPrompt({ type: 'FOLLOW_CREATOR', targetUid })) return;
                setStore((prev) => followCreatorData(prev, uid, targetUid));
                setToast('Follow updated!');
              }}
              onBlockUser={(targetUid) => {
                if (!requireAuthOrPrompt({ type: 'REPORT_POST', postId: targetUid, reason: 'Block user' })) return;
                setStore((prev) => toggleBlockUserData(prev, uid, targetUid));
                setToast(
                  blockedUids.includes(targetUid)
                    ? 'User unblocked'
                    : 'User blocked',
                );
              }}
              onReportPost={(postId, reason) => {
                if (!requireAuthOrPrompt({ type: 'REPORT_POST', postId, reason })) return;
                setStore((prev) =>
                  submitReportData(prev, uid, 'POST', postId, reason),
                );
                setToast('Report submitted to moderation');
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
              supabaseAccessToken={supabaseAccessToken}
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
                if (!requireAuthOrPrompt({ type: 'SEND_GIFT', streamId: stream.id, giftId: gift.id })) return;
                void sendCoinGift('LIVE', stream.id, gift.id).then((result) => {
                  setToast(result.ok
                    ? result.duplicate ? 'This gift was already processed. Check your wallet.' : `Sent ${gift.emoji} ${gift.name}. ${Number(result.coins_charged ?? 0)} coins charged; creator earned $${(Number(result.creator_earnings_cents ?? 0) / 100).toFixed(2)}.`
                    : result.error ?? 'Gift could not be sent.');
                });
              }}
              onViewCreatorProfile={openCreatorProfile}
              onOpenFeed={() => setActiveTab('home')}
            />
          )}

          {activeTab === 'inbox' && isGuest && (
            <div className="tu-scroll-page h-full bg-[#05030C] no-scrollbar">
              <AuthScreen
                currentLanguage={store.language}
                recentDeletions={store.deletionRequests}
                initialMode={showPasswordRecovery ? 'recovery' : authMode}
                onSelectLanguage={setLanguage}
                onRegisterAccount={handleRegisterAccount}
                onVerifySignupOtp={handleVerifySignupOtp}
                onResendSignupOtp={handleResendSignupOtp}
                onLoginAccount={handleLoginAccount}
                onRequestPasswordResetCode={handleRequestPasswordResetCode}
                onConfirmPasswordResetCode={handleConfirmPasswordResetCode}
                onUpdateRecoveredPassword={handleUpdateRecoveredPassword}
                onCancelRecovery={handleCancelRecovery}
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
            <div className="tu-scroll-page tu-safe-header flex h-full flex-col items-center justify-center bg-black text-center">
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
              supabaseAccessToken={supabaseAccessToken}
              myProfile={myProfile}
              privateAccount={privateAccount}
              myPosts={myPosts}
              drafts={store.drafts[uid] ?? []}
              allProfiles={store.profiles}
              allPosts={allMergedPosts}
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
              onDeletePost={handleDeletePost}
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
              onDepositCard={() => {
                setToast(
                  'Live payment processing is not enabled yet. No charge has been made.',
                );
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
              onRequestPayout={() => {
                setToast(
                  'Creator payouts are paused until the verified payout settlement backend is deployed. No withdrawal request was created.',
                );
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

          {activeTab === 'profile' && (showPasswordRecovery || (isGuest && !viewedProfileUid)) && (
            <div className="tu-scroll-page h-full bg-[#05030C] no-scrollbar">
              <AuthScreen
                currentLanguage={store.language}
                recentDeletions={store.deletionRequests}
                initialMode={showPasswordRecovery ? 'recovery' : authMode}
                onSelectLanguage={setLanguage}
                onRegisterAccount={handleRegisterAccount}
                onVerifySignupOtp={handleVerifySignupOtp}
                onResendSignupOtp={handleResendSignupOtp}
                onLoginAccount={handleLoginAccount}
                onRequestPasswordResetCode={handleRequestPasswordResetCode}
                onConfirmPasswordResetCode={handleConfirmPasswordResetCode}
                onUpdateRecoveredPassword={handleUpdateRecoveredPassword}
                onCancelRecovery={handleCancelRecovery}
                onResendVerification={handleResendVerification}
                onResetPassword={handleResetPassword}
                authConfigError={authConfigError}
                onContinueAsGuest={() => setActiveTab('home')}
                onPublicDeleteAccount={handlePublicDeleteAccount}
              />
            </div>
          )}

          {activeTab === 'profile' && !showPasswordRecovery && (!isGuest || Boolean(viewedProfileUid)) && (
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
              supabaseAccessToken={supabaseAccessToken}
              allPosts={allMergedPosts}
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
              onDeletePost={handleDeletePost}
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

        {/* DOCKED LABELED BOTTOM NAVIGATION BAR (5 equal items, clamp height + safe-area, pointer-events pass-through) */}
        <nav
          aria-label="Primary navigation"
          className="tu-bottom-bar tu-safe-bottom-nav pointer-events-none fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 items-center min-[601px]:absolute"
        >
          {/* Home */}
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className={`pointer-events-auto flex min-h-[48px] w-full flex-col items-center justify-center gap-0.5 py-1 transition duration-200 cursor-pointer ${
              activeTab === 'home'
                ? 'text-[#ec008c]'
                : 'text-white/65 hover:text-white'
            }`}
            aria-label="Home"
          >
            <Home className="h-5 w-5" />
            <span className="text-[11px] font-bold leading-none">Home</span>
          </button>

          {/* Discover */}
          <button
            type="button"
            onClick={() => {
              setActiveLiveId(null);
              setActiveTab('discover');
            }}
            className={`pointer-events-auto flex min-h-[48px] w-full flex-col items-center justify-center gap-0.5 py-1 transition duration-200 cursor-pointer ${
              activeTab === 'discover'
                ? 'text-[#ec008c]'
                : 'text-white/65 hover:text-white'
            }`}
            aria-label="Discover"
          >
            <Search className="h-5 w-5" />
            <span className="text-[11px] font-bold leading-none">Discover</span>
          </button>

          {/* Center White Rounded + Create Button (pink/purple neon edges) */}
          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => {
                if (!requireAuthOrPrompt({ type: 'OPEN_CREATE_SHEET' })) return;
                setShowCreateSheet(true);
              }}
              className="tu-create-btn pointer-events-auto flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl px-2 transition duration-200 hover:scale-105 active:scale-95 cursor-pointer"
              aria-label="Create post or go live"
            >
              <Plus className="h-5 w-5 stroke-[2.8]" />
            </button>
          </div>

          {/* Inbox (with unread badge) */}
          <button
            type="button"
            onClick={() => {
              setInboxSubTab('chats');
              setActiveConvId(null);
              setActiveTab('inbox');
            }}
            className={`pointer-events-auto relative flex min-h-[48px] w-full flex-col items-center justify-center gap-0.5 py-1 transition duration-200 cursor-pointer ${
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
            <span className="text-[11px] font-bold leading-none">Inbox</span>
          </button>

          {/* Profile */}
          <button
            type="button"
            onClick={openOwnProfile}
            className={`pointer-events-auto flex min-h-[48px] w-full flex-col items-center justify-center gap-0.5 py-1 transition duration-200 cursor-pointer ${
              activeTab === 'profile'
                ? 'text-[#ec008c]'
                : 'text-white/65 hover:text-white'
            }`}
            aria-label="Profile"
          >
            <User className="h-5 w-5" />
            <span className="text-[11px] font-bold leading-none">Profile</span>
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
            authorName={myProfile?.displayName}
            authorHandle={myProfile?.handle}
            authorAvatar={myProfile?.avatarUrl ?? null}
            supabaseAccessToken={supabaseAccessToken}
            isSupabaseConfigured={isSupabaseConfigured}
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
            onPublishedProductionPost={(verifiedPost, _playbackUrl, soundId) => {
              setProductionPosts((prev) => mergePostsById([verifiedPost], prev));
              setFeedLoadError(null);
              if (soundId) {
                setStore((prev) => {
                  const reward = claimSoundUseRewardData(
                    prev,
                    uid,
                    soundId,
                    verifiedPost.id,
                  );
                  return reward.next;
                });
              }
              setPreselectedSoundId(null);
              if (verifiedPost.visibility === 'public') {
                setPinnedTopPostId(verifiedPost.id);
                setFeedResetSignal((n) => n + 1);
                setActiveTab('home');
                setTimeout(() => {
                  setToast(
                    verifiedPost.mediaType === 'VIDEO'
                      ? 'Video uploaded, verified & published to Home feed!'
                      : 'Post published to Home feed!',
                  );
                }, 0);
              } else {
                setViewedProfileUid(null);
                setProfileSubView('profile');
                setActiveTab('profile');
                setTimeout(() => {
                  setToast(
                    verifiedPost.visibility === 'private'
                      ? 'Saved as Private — visible in your Profile (not public Home feed).'
                      : 'Saved for Followers — visible in your Profile (not public Home feed).',
                  );
                }, 0);
              }
              if (isSupabaseConfigured) {
                void refreshProductionPosts({ preservePost: verifiedPost });
              }
            }}
            onPublish={(post) => {
              let earnedNet = 0;
              let createdPostId: string | null = null;
              setStore((prev) => {
                const withPost = createPostData(prev, uid, post);
                const newPostId = withPost.posts[0]?.id;
                if (newPostId && withPost.posts.length > prev.posts.length) {
                  createdPostId = newPostId;
                }
                if (post.soundId && newPostId && withPost.posts.length > prev.posts.length) {
                  const reward = claimSoundUseRewardData(
                    withPost,
                    uid,
                    post.soundId,
                    newPostId,
                  );
                  if (reward.rewarded) {
                    earnedNet = reward.netUsd;
                  }
                  return reward.next;
                }
                return withPost;
              });
              setPreselectedSoundId(null);
              if (post.visibility === 'public') {
                if (createdPostId) setPinnedTopPostId(createdPostId);
                setFeedResetSignal((n) => n + 1);
                setActiveTab('home');
                setTimeout(() => {
                  setToast(
                    earnedNet > 0
                      ? `Published! You earned +$${earnedNet.toFixed(2)} net from sound!`
                      : 'Published to Home feed!',
                  );
                }, 0);
              } else {
                setViewedProfileUid(null);
                setProfileSubView('profile');
                setActiveTab('profile');
                setTimeout(() => {
                  setToast(
                    post.visibility === 'private'
                      ? 'Saved as Private in your Profile (not public Home feed).'
                      : 'Saved for Followers in your Profile (not public Home feed).',
                  );
                }, 0);
              }
            }}
            onToast={setToast}
          />
        )}

        {/* Snackbar Toast (safe-area aware below notch/punch-hole) */}
        {toast && (
          <div
            className="pointer-events-none fixed left-1/2 z-50 max-w-[calc(100vw-24px)] -translate-x-1/2 truncate rounded-full border border-[#ec008c]/40 bg-[#1a0d29]/95 px-4 py-2 text-xs font-bold text-white shadow-2xl backdrop-blur-md"
            style={{ top: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}
          >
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
          <div className="h-[100dvh] w-full max-w-[720px] bg-black overflow-hidden">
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
      {/* Direct Shared Video Landing Page (/video/:id & /talent-unbound/video/:id) */}
      {sharedLandingVideoId && !showSplash && (
        <SharedVideoLanding
          videoId={sharedLandingVideoId}
          localPosts={visiblePublicPosts}
          comments={store.comments[sharedLandingVideoId] ?? []}
          liked={likedPostIds.includes(sharedLandingVideoId)}
          following={Boolean(
            visiblePublicPosts.find((p) => p.id === sharedLandingVideoId) &&
              followedUids.includes(
                visiblePublicPosts.find((p) => p.id === sharedLandingVideoId)!.authorId,
              ),
          )}
          accessToken={supabaseAccessToken}
          isGuest={isGuest}
          onBackToApp={closeSharedVideoLanding}
          onOpenCreator={(creatorUid) => {
            closeSharedVideoLanding();
            openCreatorProfile(creatorUid);
          }}
          onLike={(postId) => {
            if (!requireAuthOrPrompt({ type: 'LIKE_POST', postId })) return;
            setStore((prev) =>
              recordWatchHistoryData(likePostData(prev, uid, postId), uid, postId),
            );
          }}
          onFollow={(targetUid) => {
            if (!requireAuthOrPrompt({ type: 'FOLLOW_CREATOR', targetUid })) return;
            setStore((prev) => followCreatorData(prev, uid, targetUid));
            setToast('Follow updated!');
          }}
          onAddComment={(postId, text) => {
            if (!requireAuthOrPrompt({ type: 'ADD_COMMENT', postId, text })) return;
            setStore((prev) =>
              recordWatchHistoryData(addCommentData(prev, uid, postId, text), uid, postId),
            );
          }}
          onShare={(post) => setShareSheetPost(post)}
        />
      )}

      {/* Global Video Share Sheet */}
      {shareSheetPost && (
        <VideoShareSheet
          post={shareSheetPost}
          accessToken={supabaseAccessToken}
          onClose={() => setShareSheetPost(null)}
          onShareCountUpdated={handleShareCountUpdated}
          onToast={setToast}
        />
      )}
    </div>
  );
}
