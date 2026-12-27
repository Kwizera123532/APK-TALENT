import {
  Film,
  Home,
  Lock,
  Plus,
  Search,
  User,
  WifiOff,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { SupabaseAuthModal } from './components/SupabaseAuthModal';
import { refreshSupabaseSession, signOutSupabase, type SupabaseAuthSession } from './services/supabaseAuth';
import { buildUserCloudState, loadUserCloudState, mergeUserCloudState, saveUserCloudState } from './services/userStateSync';
import { captureCoinCheckout, loadAdminPayoutRequests, loadCoinBalance, loadCoinCatalog, loadCreatorWallet, loadSubscriptionCatalog, requestCreatorPayout, reviewCreatorPayout, startCoinCheckout, startSubscriptionCheckout, type CoinPack, type CreatorPayoutRequest, type CreatorWalletBalance, type SubscriptionPlan } from './services/paypalClient';
import { AuthScreen } from './components/AuthScreen';
import { CreateStudioSheet } from './components/CreateStudioSheet';
import { OnboardingScreen } from './components/OnboardingScreen';
import { StartupSplash } from './components/StartupSplash';
import {
  addCommentData,
  addStoryData,
  bootstrapSession,
  buildUserDataExport,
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
  recordWatchHistoryData,
  saveDraftData,
  saveStore,
  sendDirectMessageData,
  sendLiveMessageData,
  sharePostData,
  startLiveStreamData,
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
  adminToggleSuspendData,
  deleteAccountData,
  deleteCommentData,
  deletePostData,
  freeUpCacheData,
  inviteGuestToStreamData,
  updateGuestStatusData,
  updatePrivacySettingsData,
} from './data/storeSecurity';
import { stringsFor } from './i18n/appStrings';
import { ChatScreen } from './screens/ChatScreen';
import { FeedScreen } from './screens/FeedScreen';
import { LiveScreen } from './screens/LiveScreen';
import { LiveStudio } from './screens/LiveStudio';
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
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [showCreateSheet, setShowCreateSheet] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [twoFactorUnlocked, setTwoFactorUnlocked] = useState(true);
  const [pinInput, setPinInput] = useState('');
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [authPromptOpen, setAuthPromptOpen] = useState(false);
  const [authIntent, setAuthIntent] = useState<'signup' | 'login'>('signup');
  const [showSplash, setShowSplash] = useState(true);
  const [coinBalance, setCoinBalance] = useState(0);
  const [creatorWallet, setCreatorWallet] = useState<CreatorWalletBalance>({ availableCents: 0, pendingCents: 0, lifetimeEarnedCents: 0 });
  const [coinPacks, setCoinPacks] = useState<CoinPack[]>([]);
  const [subscriptionPlans, setSubscriptionPlans] = useState<SubscriptionPlan[]>([]);
  const [payoutRequests, setPayoutRequests] = useState<CreatorPayoutRequest[]>([]);
  const [coinLoading, setCoinLoading] = useState(false);
  const consumedActionIdsRef = useRef<Set<string>>(new Set());
  const cloudReadyUidRef = useRef<string | null>(null);

  useEffect(() => {
    saveStore(store);
  }, [store]);

  // Load the authenticated user's isolated cloud state before syncing changes.
  useEffect(() => {
    const current = store.session;
    if (!current?.sessionToken) {
      cloudReadyUidRef.current = null;
      return;
    }
    let cancelled = false;
    cloudReadyUidRef.current = null;
    loadUserCloudState(current.uid, current.sessionToken)
      .then((cloudState) => {
        if (cancelled) return;
        if (cloudState) {
          setStore((prev) => mergeUserCloudState(prev, current.uid, cloudState));
        } else {
          return saveUserCloudState(
            current.uid,
            current.sessionToken!,
            buildUserCloudState(store, current.uid),
          );
        }
      })
      .then(() => {
        if (!cancelled) cloudReadyUidRef.current = current.uid;
      })
      .catch((cause) => {
        if (!cancelled) setToast(cause instanceof Error ? cause.message : 'Cloud sync is unavailable.');
      });
    return () => { cancelled = true; };
  }, [store.session?.uid, store.session?.sessionToken]);

  // Only user-owned, non-financial state is synchronized to tu_user_state.
  useEffect(() => {
    const current = store.session;
    if (!current?.sessionToken || cloudReadyUidRef.current !== current.uid) return;
    const timer = window.setTimeout(() => {
      saveUserCloudState(current.uid, current.sessionToken!, buildUserCloudState(store, current.uid))
        .catch((cause) => setToast(cause instanceof Error ? cause.message : 'Could not sync your data.'));
    }, 900);
    return () => window.clearTimeout(timer);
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

  // Refresh Supabase sessions before expiry; never revive a local demo session.
  useEffect(() => {
    const current = store.session;
    if (!current?.expiresAt || !current.refreshToken) return;
    let active = true;
    const check = async () => {
      if (!current.expiresAt || current.expiresAt > Date.now() + 120_000) return;
      try {
        const refreshed = await refreshSupabaseSession(current.refreshToken!);
        if (!active) return;
        setStore((prev) => prev.session?.uid === current.uid
          ? { ...prev, session: { ...prev.session, ...refreshed } }
          : prev);
      } catch {
        if (!active) return;
        setStore((prev) => prev.session?.uid === current.uid ? { ...prev, session: null } : prev);
        setPendingAction(null);
        setAuthPromptOpen(false);
        setActiveTab('home');
        setToast('Session expired — please sign in again.');
      }
    };
    void check();
    const timer = window.setInterval(() => { void check(); }, 60_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [store.session?.uid, store.session?.expiresAt, store.session?.refreshToken]);

  const strings = stringsFor(store.language);
  const session = store.session;

  useEffect(() => {
    const current = store.session;
    if (!current?.sessionToken) {
      setCoinBalance(0);
      setCreatorWallet({ availableCents: 0, pendingCents: 0, lifetimeEarnedCents: 0 });
      setCoinPacks([]);
      setSubscriptionPlans([]);
      return;
    }
    let active = true;
    const refreshWallet = async () => {
      const [balance, packs, plans, creator] = await Promise.all([
        loadCoinBalance(current.uid, current.sessionToken!),
        loadCoinCatalog(current.sessionToken!),
        loadSubscriptionCatalog(current.sessionToken!),
        loadCreatorWallet(current.uid, current.sessionToken!),
      ]);
      if (!active) return;
      setCoinBalance(balance);
      setCoinPacks(packs);
      setSubscriptionPlans(plans);
      setCreatorWallet(creator);
    };
    void refreshWallet().catch((cause) => {
      if (active) setToast(cause instanceof Error ? cause.message : 'Could not load coin wallet.');
    });
    const walletTimer = window.setInterval(() => {
      void refreshWallet().catch((cause) => {
        if (active) setToast(cause instanceof Error ? cause.message : 'Could not refresh wallet.');
      });
    }, 30_000);

    const params = new URLSearchParams(window.location.search);
    const paypalResult = params.get('paypal');
    const orderId = params.get('token');
    const subscriptionResult = params.get('subscription');
    if (paypalResult === 'cancel' || subscriptionResult === 'cancel') {
      window.history.replaceState({}, document.title, window.location.pathname + window.location.hash);
      setToast('PayPal checkout was cancelled. No purchase or subscription was activated.');
    } else if (paypalResult === 'success' && orderId) {
      setCoinLoading(true);
      void captureCoinCheckout(orderId, current.sessionToken!)
        .then(async () => {
          const balance = await loadCoinBalance(current.uid, current.sessionToken!);
          if (active) {
            setCoinBalance(balance);
            setToast('PayPal payment verified. Coins have been added to your wallet.');
          }
        })
        .catch((cause) => {
          if (active) setToast(cause instanceof Error ? cause.message : 'Payment capture is pending verification.');
        })
        .finally(() => {
          window.history.replaceState({}, document.title, window.location.pathname + window.location.hash);
          if (active) setCoinLoading(false);
        });
    } else if (subscriptionResult === 'success') {
      window.history.replaceState({}, document.title, window.location.pathname + window.location.hash);
      setToast('PayPal subscription approval returned. Activation is pending verified PayPal confirmation.');
    }
    return () => { active = false; window.clearInterval(walletTimer); };
  }, [store.session?.uid, store.session?.sessionToken]);

  const handleBuyCoins = async (sku: string) => {
    const token = store.session?.sessionToken;
    if (!token) {
      setToast('Please sign in before buying coins.');
      return;
    }
    setCoinLoading(true);
    try {
      await startCoinCheckout(sku, token);
    } catch (cause) {
      setToast(cause instanceof Error ? cause.message : 'Could not start PayPal checkout.');
      setCoinLoading(false);
    }
  };

  const handleSubscribe = async (planCode: string) => {
    const token = store.session?.sessionToken;
    if (!token) {
      setToast('Please sign in before subscribing.');
      return;
    }
    setCoinLoading(true);
    try {
      await startSubscriptionCheckout(planCode, token);
    } catch (cause) {
      setToast(cause instanceof Error ? cause.message : 'Could not start subscription checkout.');
      setCoinLoading(false);
    }
  };

  useEffect(() => {
    const current = store.session;
    if (!current?.sessionToken || current.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
      setPayoutRequests([]);
      return;
    }
    let active = true;
    const refreshPayoutQueue = () => loadAdminPayoutRequests(current.sessionToken!)
      .then((requests) => { if (active) setPayoutRequests(requests); })
      .catch((cause) => { if (active) setToast(cause instanceof Error ? cause.message : 'Could not load payout approvals.'); });
    void refreshPayoutQueue();
    const payoutTimer = window.setInterval(() => { void refreshPayoutQueue(); }, 30_000);
    return () => { active = false; window.clearInterval(payoutTimer); };
  }, [store.session?.uid, store.session?.sessionToken, store.session?.email]);

  const handlePayoutReview = async (payoutRequestId: string, action: 'approve' | 'reject' | 'settle') => {
    const token = store.session?.sessionToken;
    if (!token) return;
    try {
      const result = await reviewCreatorPayout(payoutRequestId, action, token);
      const requests = await loadAdminPayoutRequests(token);
      setPayoutRequests(requests);
      setToast(action === 'approve'
        ? (result.status === 'PROCESSING' ? 'PayPal payout sent for processing.' : 'Mobile money payout approved. Send funds manually, then mark it paid.')
        : action === 'reject' ? 'Payout rejected and creator balance released.' : 'Mobile money payout marked as paid.');
    } catch (cause) {
      setToast(cause instanceof Error ? cause.message : 'Payout review failed.');
    }
  };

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
        setToast('Gift sending is paused until server-verified coin spending is enabled.');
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

  const handleAuth = (forceOnboarding: boolean) => {
    setAuthIntent(forceOnboarding ? 'signup' : 'login');
    setAuthPromptOpen(true);
  };

  const handleSupabaseAuthenticated = (authenticated: SupabaseAuthSession) => {
    const actionToResume = pendingAction;
    const authSession = {
      uid: authenticated.uid,
      email: authenticated.email,
      displayName: authenticated.displayName,
      photoUrl: authenticated.photoUrl,
      sessionToken: authenticated.sessionToken,
      refreshToken: authenticated.refreshToken,
      issuedAt: authenticated.issuedAt,
      expiresAt: authenticated.expiresAt,
    };
    setAuthPromptOpen(false);
    setTwoFactorUnlocked(true);
    setStore((prev) => {
      const next = bootstrapSession(prev, authSession, authIntent === 'signup');
      const isDoneOnboarding = next.onboardingDoneByUid[authenticated.uid] ?? false;
      if (isDoneOnboarding && actionToResume) {
        return executePendingAction(actionToResume, next, authenticated.uid);
      }
      return next;
    });
    setActiveTab('home');
    setToast('Signed in securely with Supabase.');
  };

  const handleSignOut = async () => {
    const token = store.session?.sessionToken;
    if (token) {
      try {
        await signOutSupabase(token);
      } catch {
        // Clear the local session even if the network is unavailable.
      }
    }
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
  const myPosts = uid ? store.posts.filter((p) => p.authorId === uid) : [];
  const savedOfflinePosts = isGuest
    ? []
    : store.offlinePosts.filter((p) => p.savedOffline);
  const myCampaigns = uid
    ? store.adCampaigns.filter((c) => c.userId === uid)
    : [];
  const myRole = myProfile?.role ?? 'USER';
  const isAdminUser = Boolean(
    session &&
      (session.email.toLowerCase() === ADMIN_EMAIL.toLowerCase() ||
        canAccessAdminConsole(myRole)),
  );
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
    <div className="flex h-[100dvh] w-full items-center justify-center bg-[#06020b] text-white overflow-hidden">
      {/* Ambient desktop backdrop glow */}
      <div className="pointer-events-none fixed inset-0 hidden sm:block">
        <div className="absolute -left-24 top-1/4 h-[420px] w-[420px] rounded-full bg-[#6d28d9]/22 blur-[120px]" />
        <div className="absolute -right-24 bottom-1/4 h-[420px] w-[420px] rounded-full bg-[#ec008c]/18 blur-[120px]" />
      </div>

      {/* Authentic Mobile / TikTok-Stage Viewport Container */}
      <div className="relative flex h-full w-full max-w-[460px] flex-col overflow-hidden bg-black sm:h-[94dvh] sm:max-h-[900px] sm:rounded-[36px] sm:border sm:border-[#a855f7]/25 sm:shadow-[0_24px_80px_rgba(0,0,0,0.9)]">
        {/* Offline Banner */}
        {!isOnline && (
          <div className="relative z-40 flex items-center gap-2 bg-[#ec008c]/25 px-4 py-1.5 text-[11px] font-semibold text-white">
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{strings.offlineBanner}</span>
          </div>
        )}

        {/* Active Screen Viewport */}
        <div className="relative flex-1 overflow-hidden">
          {activeTab === 'home' && (
            <FeedScreen
              strings={strings}
              currentUserId={uid}
              isGuest={isGuest}
              isOnline={isOnline}
              preferredLanguage={store.language}
              userInterests={uid ? (store.interestsByUid[uid] ?? []) : []}
              posts={store.posts}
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
            />
          )}

          {activeTab === 'discover' && (
            <LiveScreen
              strings={strings}
              currentUserId={uid}
              isGuest={isGuest}
              liveStreams={store.liveStreams}
              profiles={store.profiles}
              posts={store.posts}
              activeStreamId={activeLiveId}
              liveMessagesByStream={store.liveMessages}
              privateAccount={privateAccount}
              blockedUids={blockedUids}
              onSelectStream={setActiveLiveId}
              onRequestGoLiveAuth={() => {
                requireAuthOrPrompt({ type: 'OPEN_LIVE_STUDIO' });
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
                setToast('Gift sending is paused until server-verified coin spending is enabled.');
              }}
              onViewCreatorProfile={openCreatorProfile}
              onOpenFeed={() => setActiveTab('home')}
            />
          )}

          {activeTab === 'inbox' && isGuest && (
            <div className="h-full overflow-y-auto bg-black pb-24 no-scrollbar">
              <AuthScreen
                currentLanguage={store.language}
                recentDeletions={store.deletionRequests}
                onSelectLanguage={setLanguage}
                onCreateAccount={() => handleAuth(true)}
                onLogIn={() => handleAuth(false)}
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
              stories={store.stories}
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
                    onClick={() => handleAuth(true)}
                    className="h-12 w-full rounded-2xl bg-[#ec008c] font-display text-sm font-bold text-white tu-glow-pink cursor-pointer"
                  >
                    Create Account
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAuth(false)}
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
              campaigns={myCampaigns}
              transactions={transactions}
              coinBalance={coinBalance}
              creatorWallet={creatorWallet}
              coinPacks={coinPacks}
              coinLoading={coinLoading}
              onBuyCoins={handleBuyCoins}
              subscriptionPlans={subscriptionPlans}
              onSubscribe={handleSubscribe}
              payoutRequests={payoutRequests}
              onReviewPayout={handlePayoutReview}
              reports={visibleReports}
              auditLogs={store.auditLogs}
              initialTab={studioInitialTab}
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
              onOpenCreate={() => setShowCreateSheet(true)}
              onDepositCard={() => {
                setToast('Card deposits are disabled until a real card processor is connected. Use PayPal coin checkout instead.');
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
              onRequestPayout={async (amount, method, recipient) => {
                const token = store.session?.sessionToken;
                if (!token) {
                  setToast('Please sign in before requesting a payout.');
                  return false;
                }
                try {
                  await requestCreatorPayout(
                    Math.round(amount * 100),
                    method,
                    recipient,
                    token,
                  );
                  const wallet = await loadCreatorWallet(uid, token);
                  setCreatorWallet(wallet);
                  setToast(`Payout request submitted. Owner approval required; 15% platform fee applied.`);
                  return true;
                } catch (cause) {
                  setToast(cause instanceof Error ? cause.message : 'Payout request failed.');
                  return false;
                }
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
              onAdminResolveReport={(reportId) => {
                setStore((prev) => adminResolveReportData(prev, uid, reportId));
                setToast('Report resolution processed');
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
              onOpenLiveStudio={() => setShowLiveStudio(true)}
              onOpenSettings={() => {
                setViewedProfileUid(null);
                setProfileSubView('settings');
                setActiveTab('profile');
              }}
            />
          )}

          {activeTab === 'profile' && isGuest && !viewedProfileUid && (
            <div className="h-full overflow-y-auto bg-black pb-24 no-scrollbar">
              <AuthScreen
                currentLanguage={store.language}
                recentDeletions={store.deletionRequests}
                onSelectLanguage={setLanguage}
                onCreateAccount={() => handleAuth(true)}
                onLogIn={() => handleAuth(false)}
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
                setStudioInitialTab(tab);
                setActiveTab('studio');
              }}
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

          {/* Studio */}
          <button
            type="button"
            onClick={() => setActiveTab('studio')}
            className={`flex min-w-[54px] flex-col items-center gap-0.5 py-0.5 transition cursor-pointer ${
              activeTab === 'studio'
                ? 'text-[#ec008c]'
                : 'text-white/65 hover:text-white'
            }`}
            aria-label="Studio"
          >
            <Film className="h-5 w-5" />
            <span className="text-[10px] font-bold">Studio</span>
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
            strings={strings}
            drafts={store.drafts[uid] ?? []}
            onClose={() => setShowCreateSheet(false)}
            onOpenLiveStudio={() => setShowLiveStudio(true)}
            onSaveDraft={(dft) =>
              setStore((prev) => saveDraftData(prev, uid, dft))
            }
            onDeleteDraft={(draftId) =>
              setStore((prev) => deleteDraftData(prev, uid, draftId))
            }
            onPublish={(post) => {
              setStore((prev) => createPostData(prev, uid, post));
              setActiveTab('home');
              setToast('Published to Talent Unbound!');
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
      <SupabaseAuthModal
        open={authPromptOpen}
        pendingAction={pendingAction}
        initialMode={authIntent}
        onAuthenticated={handleSupabaseAuthenticated}
        onDismiss={() => {
          setAuthPromptOpen(false);
          setPendingAction(null);
        }}
      />

      {/* Fullscreen Professional Desktop & Mobile LIVE Studio */}
      {showLiveStudio && !isGuest && (
        <div className="fixed inset-0 z-[100] bg-black">
          <LiveStudio
            currentUserId={uid}
            myProfile={myProfile}
            allProfiles={store.profiles}
            activeStream={studioActiveStream}
            liveMessages={
              studioActiveStream ? store.liveMessages[studioActiveStream.id] ?? [] : []
            }
            isOnline={isOnline}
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
    </div>
  );
}
