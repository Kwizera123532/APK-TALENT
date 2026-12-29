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
  applyVerifiedServerRoleData,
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
  deleteGiftCatalogItemData,
  updateFollowerMilestoneData,
  updateNotificationPrefsData,
  upsertGiftCatalogItemData,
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
} from './data/storeSecurity';
import type { Session as SupabaseSession } from '@supabase/supabase-js';
import {
  claimOfficialSuperAdmin,
  fetchBootstrapClaimedStatus,
  fetchServerRoleState,
  getSupabaseAuthStatus,
  mapSupabaseUserToSession,
  requestPasswordReset,
  signInWithSupabase,
  signOutFromSupabase,
  signUpWithSupabase,
  updatePasswordWithSupabase,
  verifyCurrentPasswordWithSupabase,
} from './lib/supabaseAuth';
import { getVerifiedSupabaseClient } from './lib/supabaseClient';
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
  const [passwordRecoveryOpen, setPasswordRecoveryOpen] = useState(false);
  const [newRecoveryPassword, setNewRecoveryPassword] = useState('');
  const [confirmRecoveryPassword, setConfirmRecoveryPassword] = useState('');
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [recoverySubmitting, setRecoverySubmitting] = useState(false);
  const consumedActionIdsRef = useRef<Set<string>>(new Set());
  const activeSupabaseSessionRef = useRef<SupabaseSession | null>(null);
  const [authStatus, setAuthStatus] = useState(() => getSupabaseAuthStatus());
  const [verifiedAuthEmail, setVerifiedAuthEmail] = useState('');
  const [ownerBootstrapClaimed, setOwnerBootstrapClaimed] = useState(false);

  const hydrateSupabaseSession = async (
    sbSession: SupabaseSession | null,
    options?: { forceOnboarding?: boolean; preferredHandle?: string },
  ) => {
    activeSupabaseSessionRef.current = sbSession;
    if (!sbSession?.user) {
      setVerifiedAuthEmail('');
      setOwnerBootstrapClaimed(false);
      setStore((prev) => (prev.session ? { ...prev, session: null } : prev));
      return;
    }
    const { authSession, preferredHandle } = mapSupabaseUserToSession(sbSession);
    setVerifiedAuthEmail(authSession.email);
    const resolvedHandle = options?.preferredHandle || preferredHandle || undefined;
    setStore((prev) =>
      bootstrapSession(prev, authSession, Boolean(options?.forceOnboarding), resolvedHandle),
    );
    // Authoritative role lookup from public.tu_user_roles (never elevate by email alone)
    const serverRole = await fetchServerRoleState(sbSession.user.id);
    if (activeSupabaseSessionRef.current?.user?.id === sbSession.user.id && !serverRole.error) {
      setStore((prev) =>
        applyVerifiedServerRoleData(prev, sbSession.user.id, serverRole),
      );
    }
    if (authSession.email === ADMIN_EMAIL.toLowerCase()) {
      const claimStatus = await fetchBootstrapClaimedStatus({
        accessToken: sbSession.access_token,
      });
      if (activeSupabaseSessionRef.current?.user?.id === sbSession.user.id) {
        setOwnerBootstrapClaimed(claimStatus.checked ? claimStatus.claimed : false);
      }
    } else {
      setOwnerBootstrapClaimed(true);
    }
  };

  // Persistent Supabase Auth session hydration & live auth state listener
  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | null = null;

    void (async () => {
      const client = await getVerifiedSupabaseClient();
      if (cancelled) return;
      const nextStatus = getSupabaseAuthStatus();
      setAuthStatus(nextStatus);
      if (nextStatus.warning) {
        console.warn(`[Talent Unbound Auth] ${nextStatus.warning}`);
      }
      if (!client) {
        // Never retain an unverified legacy local-only session when real Supabase Auth is enabled
        setStore((prev) => (prev.session ? { ...prev, session: null } : prev));
        return;
      }

      const { data } = await client.auth.getSession();
      if (cancelled) return;
      void hydrateSupabaseSession(data.session ?? null);

      const { data: listener } = client.auth.onAuthStateChange((event, nextSession) => {
        if (cancelled) return;
        if (event === 'PASSWORD_RECOVERY') {
          setRecoveryError(null);
          setPasswordRecoveryOpen(true);
        }
        void hydrateSupabaseSession(nextSession);
      });
      unsubscribe = () => listener.subscription.unsubscribe();
    })();

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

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

  // Periodically revoke expired sessions and return cleanly to guest feed
  useEffect(() => {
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
  }): Promise<{ error?: string; message?: string }> => {
    const res = await signUpWithSupabase({
      ...input,
      lang: store.language,
    });
    if (!res.ok) {
      return { error: res.error ?? 'Imeshindikana kuunda akaunti.' };
    }
    if (res.needsEmailConfirmation || !res.session) {
      return {
        message:
          res.message ??
          'Account created! Check your email to confirm your account before signing in.',
      };
    }

    activeSupabaseSessionRef.current = res.session;
    const { authSession, preferredHandle } = mapSupabaseUserToSession(res.session);
    const newUid = authSession.uid;
    const actionToResume = pendingAction;
    setAuthPromptOpen(false);
    setTwoFactorUnlocked(true);
    setStore((prev) => {
      const next = bootstrapSession(prev, authSession, true, preferredHandle || undefined);
      const isDoneOnboarding = next.onboardingDoneByUid[newUid] ?? false;
      if (isDoneOnboarding && actionToResume) {
        return executePendingAction(actionToResume, next, newUid);
      }
      return next;
    });
    const serverRole = await fetchServerRoleState(newUid);
    if (!serverRole.error) {
      setStore((prev) => applyVerifiedServerRoleData(prev, newUid, serverRole));
    }
    return {};
  };

  const handleLoginAccount = async (input: {
    email: string;
    password: string;
  }): Promise<{ error?: string }> => {
    const res = await signInWithSupabase({
      ...input,
      lang: store.language,
    });
    if (!res.ok || !res.session) {
      return { error: res.error ?? 'Imeshindikana kuingia.' };
    }

    activeSupabaseSessionRef.current = res.session;
    const { authSession, preferredHandle } = mapSupabaseUserToSession(res.session);
    setVerifiedAuthEmail(authSession.email);
    const authedUid = authSession.uid;
    const actionToResume = pendingAction;
    setAuthPromptOpen(false);

    setStore((prev) => {
      const next = bootstrapSession(prev, authSession, false, preferredHandle || undefined);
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

    const serverRole = await fetchServerRoleState(authedUid);
    if (!serverRole.error) {
      setStore((prev) => applyVerifiedServerRoleData(prev, authedUid, serverRole));
    }
    if (authSession.email === ADMIN_EMAIL.toLowerCase()) {
      const claimStatus = await fetchBootstrapClaimedStatus({
        accessToken: res.session.access_token,
      });
      setOwnerBootstrapClaimed(claimStatus.checked ? claimStatus.claimed : false);
    } else {
      setOwnerBootstrapClaimed(true);
    }
    return {};
  };

  const handleResetPassword = async (
    email: string,
  ): Promise<{ error?: string; message?: string }> => {
    const res = await requestPasswordReset(email, store.language);
    if (!res.ok) return { error: res.error };
    return { message: res.message };
  };

  const handleClaimSuperAdmin = async (
    bootstrapToken: string,
  ): Promise<{ ok: boolean; error?: string; message?: string }> => {
    const client = await getVerifiedSupabaseClient();
    const freshSession = client
      ? (await client.auth.getSession()).data.session ?? activeSupabaseSessionRef.current
      : activeSupabaseSessionRef.current;
    if (freshSession) {
      activeSupabaseSessionRef.current = freshSession;
    }
    const accessToken = freshSession?.access_token ?? '';
    const userId = freshSession?.user?.id ?? '';
    if (!accessToken || !userId) {
      return { ok: false, error: 'Sign in with your verified Supabase Auth account first.' };
    }
    const res = await claimOfficialSuperAdmin({ accessToken, bootstrapToken });
    if (!res.ok) {
      if (res.code === 'ALREADY_BOOTSTRAPPED') {
        setOwnerBootstrapClaimed(true);
      }
      return { ok: false, error: res.error ?? 'Bootstrap failed.' };
    }
    // Re-query public.tu_user_roles directly to confirm authoritative server activation
    const verified = await fetchServerRoleState(userId);
    if (verified.error || !verified.found || verified.role !== 'SUPER_ADMIN') {
      return {
        ok: false,
        error:
          'Bootstrap responded, but SUPER_ADMIN could not be confirmed yet in tu_user_roles. Sign out and back in or check Supabase logs.',
      };
    }
    setOwnerBootstrapClaimed(true);
    setStore((prev) => applyVerifiedServerRoleData(prev, userId, verified));
    setToast('SUPER_ADMIN verified and active');
    return { ok: true, message: res.message };
  };

  const handleSignOut = () => {
    void signOutFromSupabase();
    activeSupabaseSessionRef.current = null;
    setVerifiedAuthEmail('');
    setOwnerBootstrapClaimed(false);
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
        <div className="w-full max-w-sm space-y-4 rounded-xl tu-card-purple p-6 text-center">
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
            className="h-11 w-full rounded-lg bg-[#ec008c] font-display text-sm font-semibold text-white disabled:opacity-40 cursor-pointer"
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
    <div className="flex h-[100dvh] w-full items-center justify-center bg-[#000000] text-white overflow-hidden overscroll-none">
      {/* Authentic Mobile / TikTok-Stage Viewport Container */}
      <div className="relative flex h-full w-full max-w-[460px] flex-col overflow-hidden overscroll-none bg-black sm:h-[96dvh] sm:max-h-[920px] sm:rounded-2xl sm:border sm:border-[#a855f7]/25">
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
            supabaseAccessToken={activeSupabaseSessionRef.current?.access_token ?? null}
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
              giftCatalog={store.giftCatalog ?? []}
              authAccessToken={store.session?.sessionToken ?? null}
              onLikePost={(postId) => {
                if (!requireAuthOrPrompt({ type: 'LIKE_POST', postId })) return;
                setStore((prev) =>
                  recordWatchHistoryData(likePostData(prev, uid, postId), uid, postId),
                );
              }}
              onSharePost={handleSharePost}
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
                authConfigured={authStatus.configured && authStatus.isolated}
                authConfigError={authStatus.error}
                onSelectLanguage={setLanguage}
                onRegisterAccount={handleRegisterAccount}
                onLoginAccount={handleLoginAccount}
                onResetPassword={handleResetPassword}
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
              <div className="w-full max-w-sm space-y-4 rounded-xl tu-card-purple p-6">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg border border-[#a855f7]/30 bg-[#180e26]">
                  <Film className="h-6 w-6 text-[#ec008c]" />
                </div>
                <h2 className="font-display text-xl font-semibold text-white">
                  Creator Studio
                </h2>
                <p className="text-xs leading-relaxed text-[#a89bb8]">
                  Sign in or create a free Talent Unbound account to unlock creator analytics, your wallet, payouts, ad campaigns, and LIVE Studio.
                </p>
                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => openAuthScreen('signup')}
                    className="h-11 w-full rounded-lg bg-[#ec008c] font-display text-sm font-semibold text-white cursor-pointer"
                  >
                    Create Account
                  </button>
                  <button
                    type="button"
                    onClick={() => openAuthScreen('login')}
                    className="h-10 w-full rounded-lg border border-[#a855f7]/30 bg-[#180e26] font-display text-sm font-medium text-white cursor-pointer"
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
              giftCatalog={store.giftCatalog ?? []}
              videoGiftRecords={store.videoGiftRecords ?? []}
              creatorEarningsLedger={store.creatorEarningsLedger ?? []}
              giftEligibilityHistory={store.giftEligibilityHistory ?? []}
              followerMilestones={store.followerMilestones ?? []}
              achievedMilestones={uid ? (store.achievedMilestonesByUid?.[uid] ?? []) : []}
              notificationDeliveries={store.notificationDeliveries ?? []}
              onAdminUpsertGiftCatalogItem={(item) => {
                const res = upsertGiftCatalogItemData(store, uid, item);
                if (res.error) return { error: res.error };
                setStore(res.next);
                setToast('Video Gift catalog updated');
                return {};
              }}
              onAdminDeleteGiftCatalogItem={(giftId) => {
                setStore((prev) => {
                  const res = deleteGiftCatalogItemData(prev, uid, giftId);
                  setToast(res.error ?? 'Gift removed from catalog');
                  return res.next;
                });
              }}
              onAdminUpdateFollowerMilestone={(milestone) => {
                setStore((prev) => {
                  const res = updateFollowerMilestoneData(prev, uid, milestone);
                  setToast(res.error ?? 'Milestone configuration updated');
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
                authConfigured={authStatus.configured && authStatus.isolated}
                authConfigError={authStatus.error}
                onSelectLanguage={setLanguage}
                onRegisterAccount={handleRegisterAccount}
                onLoginAccount={handleLoginAccount}
                onResetPassword={handleResetPassword}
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
              notificationPrefs={uid ? store.notificationPrefsByUid?.[uid] : undefined}
              onUpdateNotificationPrefs={(patch) => {
                setStore((prev) => updateNotificationPrefsData(prev, uid, patch));
                setToast('Notification preference updated');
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
                verifyCurrentPasswordWithSupabase(
                  session?.email ?? '',
                  password,
                  store.language,
                )
              }
              currentEmail={verifiedAuthEmail || session?.email || ''}
              bootstrapClaimed={ownerBootstrapClaimed}
              onClaimSuperAdmin={handleClaimSuperAdmin}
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
            onPublish={(post) => {
              let earnedNet = 0;
              setStore((prev) => {
                const withPost = createPostData(prev, uid, post);
                const newPostId = withPost.posts[0]?.id;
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
              setActiveTab('home');
              setTimeout(() => {
                setToast(
                  earnedNet > 0
                    ? `Published! You earned +$${earnedNet.toFixed(2)} net from sound!`
                    : 'Published to Talent Unbound!',
                );
              }, 0);
            }}
            onToast={setToast}
          />
        )}

        {/* Snackbar Toast */}
        {toast && (
          <div className="pointer-events-none absolute top-4 left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-lg border border-[#a855f7]/35 bg-[#0e0717] px-4 py-2 text-xs font-semibold text-white">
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

      {/* Supabase Password Recovery Modal */}
      {passwordRecoveryOpen && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/85 p-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setRecoveryError(null);
              if (newRecoveryPassword !== confirmRecoveryPassword) {
                setRecoveryError(
                  store.language === 'sw'
                    ? 'Nenosiri halilingani.'
                    : 'Passwords do not match.',
                );
                return;
              }
              setRecoverySubmitting(true);
              try {
                const res = await updatePasswordWithSupabase(
                  newRecoveryPassword,
                  store.language,
                );
                if (!res.ok) {
                  setRecoveryError(res.error ?? 'Could not update password.');
                  return;
                }
                setNewRecoveryPassword('');
                setConfirmRecoveryPassword('');
                setPasswordRecoveryOpen(false);
                setToast(
                  store.language === 'sw'
                    ? 'Nenosiri limebadilishwa kwa mafanikio!'
                    : 'Password updated successfully!',
                );
              } finally {
                setRecoverySubmitting(false);
              }
            }}
            className="w-full max-w-sm space-y-3 rounded-xl border border-[#a855f7]/30 bg-[#0e0717] p-5 text-white"
          >
            <h2 className="font-display text-xl font-extrabold tu-gradient-text">
              {store.language === 'sw' ? 'Weka Nenosiri Jipya' : 'Set New Password'}
            </h2>
            <p className="text-xs text-[#a89bb8]">
              {store.language === 'sw'
                ? 'Ingiza nenosiri jipya kwa akaunti yako ya Talent Unbound.'
                : 'Enter a new password for your Talent Unbound account.'}
            </p>
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={newRecoveryPassword}
              onChange={(e) => setNewRecoveryPassword(e.target.value)}
              placeholder={store.language === 'sw' ? 'Nenosiri jipya (herufi 6+)' : 'New password (min 6 chars)'}
              className="w-full rounded-xl border border-[#a855f7]/35 bg-black/60 px-3.5 py-3 text-sm text-white placeholder-[#7d6c92] outline-none focus:border-[#ec008c]"
            />
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={confirmRecoveryPassword}
              onChange={(e) => setConfirmRecoveryPassword(e.target.value)}
              placeholder={store.language === 'sw' ? 'Rudia nenosiri jipya' : 'Confirm new password'}
              className="w-full rounded-xl border border-[#a855f7]/35 bg-black/60 px-3.5 py-3 text-sm text-white placeholder-[#7d6c92] outline-none focus:border-[#ec008c]"
            />
            {recoveryError && (
              <div className="rounded-xl border border-[#f43f5e]/45 bg-[#f43f5e]/15 px-3 py-2 text-xs text-[#fecdd3]">
                {recoveryError}
              </div>
            )}
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPasswordRecoveryOpen(false)}
                className="h-11 flex-1 rounded-xl border border-white/15 bg-white/5 text-xs font-semibold text-[#d8b4fe] hover:bg-white/10 cursor-pointer"
              >
                {store.language === 'sw' ? 'Ghairi' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={recoverySubmitting}
                className="h-10 flex-1 rounded-lg bg-[#ec008c] font-display text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
              >
                {recoverySubmitting
                  ? store.language === 'sw'
                    ? 'Inahifadhi...'
                    : 'Saving...'
                  : store.language === 'sw'
                    ? 'Hifadhi Nenosiri'
                    : 'Update Password'}
              </button>
            </div>
          </form>
        </div>
      )}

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
          <div className="h-full w-full max-w-[460px] bg-black sm:h-[96dvh] sm:max-h-[920px] sm:rounded-2xl sm:border sm:border-[#a855f7]/25 overflow-hidden">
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
