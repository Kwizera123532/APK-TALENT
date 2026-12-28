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
import { AuthPromptModal } from './components/AuthPromptModal';
import { AuthFlowModal, type AuthenticatedTalentUser } from './components/AuthFlowModal';
import { addTalentComment, blockTalentUser, createTalentConversation, createTalentPost, createTalentStory, deleteTalentComment, deleteTalentPost, fetchTalentConversations, fetchTalentFeed, fetchTalentSocialState, fetchTalentStories, fetchTalentNotifications, getCurrentSupabaseSession, getSignedTalentPostMediaUrl, getSignedTalentAvatarUrls, getTrustedRoleForUser, markAllTalentNotificationsRead, markTalentNotificationRead, requireSupabase, saveTalentPost, sendTalentMessage, signOutFromSupabase, subscribeToTalentMessages, subscribeToTalentNotifications, submitTalentReport, supabase, supabaseConfigured, toggleTalentCommentLike, toggleTalentFollow, toggleTalentPinnedComment, toggleTalentPostLike, unblockTalentUser, updateTalentCloudProfile, uploadTalentMedia, uploadTalentAvatar } from './lib/supabase';
import { AuthScreen } from './components/AuthScreen';
import { CreateStudioSheet } from './components/CreateStudioSheet';
import { OnboardingScreen } from './components/OnboardingScreen';
import { StartupSplash } from './components/StartupSplash';
import {
  addCommentData,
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
  sendLiveMessageData,
  sendVirtualGiftData,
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
  depositWithCardData,
  markNotificationReadData,
  requestPayoutData,
  submitReportData,
  toggleBlockUserData,
  toggleCampaignData,
} from './data/storeStudio';
import {
  adminChangeRoleData,
  adminToggleSuspendData,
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
  GIFT_CATALOG,
  type AppLanguage,
  type ChatMessage,
  type DeletionRequestRecord,
  type PublicProfile,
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
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [showCreateSheet, setShowCreateSheet] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [twoFactorUnlocked, setTwoFactorUnlocked] = useState(true);
  const [pinInput, setPinInput] = useState('');
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [authPromptOpen, setAuthPromptOpen] = useState(false);
  const [authFlowOpen, setAuthFlowOpen] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<'signup' | 'login' | 'recovery' | 'new-password'>('login');
  const [showSplash, setShowSplash] = useState(true);
  const consumedActionIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    saveStore(store);
  }, [store]);

  useEffect(() => {
    const client = supabase;
    if (!supabaseConfigured || !client) return;
    let active = true;

    getCurrentSupabaseSession()
      .then(async ({ data, error }) => {
        if (!active || error || !data.session) return;
        const user = data.session.user;
        const displayName = String(user.user_metadata?.display_name ?? user.email?.split('@')[0] ?? 'Creator');
        const { error: profileError } = await client.from('tu_profiles').upsert(
          { user_id: user.id, display_name: displayName },
          { onConflict: 'user_id' },
        );
        if (!active) return;
        if (profileError) {
          setToast('Signed-in account found, but Talent Unbound profile storage is not ready. Apply its dedicated database migration.');
          return;
        }
        const trustedRole = await getTrustedRoleForUser(user.id);
        if (!active) return;
        let cloudPosts: Awaited<ReturnType<typeof fetchTalentFeed>> = [];
        try {
          cloudPosts = await fetchTalentFeed(30);
        } catch {
          if (active) setToast('Signed in. Cloud feed is waiting for the Talent Unbound database migrations.');
        }
        if (!active) return;
        let signedAvatarUrls: Record<string, string> = {};
        try {
          signedAvatarUrls = await getSignedTalentAvatarUrls([...new Set([user.id, ...cloudPosts.map((post) => post.author_id)])]);
        } catch {
          // Profiles remain usable with initials/default artwork if private avatar signing is unavailable.
        }
        const hydratedPosts: SocialPost[] = await Promise.all(cloudPosts.map(async (post) => {
          let mediaUrl: string | null = null;
          if (post.media_path) {
            try {
              mediaUrl = await getSignedTalentPostMediaUrl(post.id);
            } catch {
              // Keep the post metadata visible; private media remains inaccessible
              // until the signed-URL Edge Function is deployed.
            }
          }
          const createdAt = Date.parse(post.created_at) || Date.now();
          return {
            id: post.id,
            authorId: post.author_id,
            authorName: post.author?.display_name || 'Creator',
            authorHandle: post.author?.handle || '@creator',
            authorAvatar: signedAvatarUrls[post.author_id] ?? null,
            caption: post.caption,
            hashtags: post.hashtags ?? [],
            mediaType: post.media_type === 'IMAGE' ? 'PHOTO' : post.media_type,
            mediaUrl,
            localDrawableKey: null,
            category: post.category || 'Talent',
            visibility: post.visibility,
            allowComments: post.allow_comments,
            allowDownloads: post.allow_downloads,
            likesCount: post.likes_count,
            commentsCount: post.comments_count,
            viewsCount: 0,
            sharesCount: 0,
            boosted: false,
            sponsored: false,
            monetizedAd: post.monetized_ad,
            createdAt,
            updatedAt: createdAt,
          };
        }));
        let cloudConversations: { conversations: TalentStoreData['conversations']; chatMessages: TalentStoreData['chatMessages'] } = {
          conversations: [],
          chatMessages: {},
        };
        try {
          cloudConversations = await fetchTalentConversations();
        } catch {
          // Keep sign-in available even if messaging migrations are not deployed yet.
        }
        let cloudSocial = {
          likedPostIds: [] as string[],
          followedUids: [] as string[],
          savedPostIds: [] as string[],
          likedCommentIds: [] as string[],
          blockedUids: [] as string[],
          comments: {} as TalentStoreData['comments'],
        };
        let cloudStories: TalentStoreData['stories'] = [];
        let cloudNotifications: TalentStoreData['notifications'][string] = [];
        try {
          cloudSocial = await fetchTalentSocialState();
        } catch {
          // Keep feed and authentication available if social tables are not deployed.
        }
        try {
          cloudStories = await fetchTalentStories();
        } catch {
          // Stories remain empty until the stories migration is deployed.
        }
        try {
          cloudNotifications = await fetchTalentNotifications();
        } catch {
          // Notifications remain empty until the notification migration is deployed.
        }
        if (!active) return;
        const now = Date.now();
        setStore((prev) => {
          const nextState = bootstrapSession(prev, {
            uid: user.id,
            email: (user.email ?? '').toLowerCase(),
            displayName,
            photoUrl: null,
            sessionToken: '',
            issuedAt: now,
            expiresAt: (data.session.expires_at ?? Math.floor(now / 1000) + 3600) * 1000,
          }, false);
          const authors = new Map<string, NonNullable<(typeof cloudPosts)[number]['author']>>();
          for (const post of cloudPosts) {
            if (post.author) authors.set(post.author_id, post.author);
          }
          const cloudProfiles: PublicProfile[] = [...authors.entries()].map(([authorId, author]) => {
            const existing = nextState.profiles.find((profile) => profile.userId === authorId);
            return {
              id: existing?.id ?? authorId,
              userId: authorId,
              displayName: author.display_name || 'Creator',
              handle: author.handle || '@creator',
              bio: author.bio || null,
              websiteUrl: existing?.websiteUrl ?? null,
              avatarUrl: signedAvatarUrls[authorId] ?? null,
              category: existing?.category ?? 'Talent',
              visibility: existing?.visibility ?? 'public',
              role: authorId === user.id ? trustedRole : existing?.role ?? 'CREATOR',
              suspended: existing?.suspended ?? false,
              isAdultVerified: existing?.isAdultVerified ?? false,
              followersCount: existing?.followersCount ?? 0,
              followingCount: existing?.followingCount ?? 0,
              totalLikes: existing?.totalLikes ?? 0,
              totalViews: existing?.totalViews ?? 0,
              verified: existing?.verified ?? false,
              monetized: existing?.monetized ?? false,
              createdAt: existing?.createdAt ?? now,
              updatedAt: now,
            };
          });
          const refreshedProfiles = nextState.profiles.map((profile) => ({
            ...profile,
            avatarUrl: signedAvatarUrls[profile.userId] ?? profile.avatarUrl,
          }));
          const cloudIds = new Set(cloudProfiles.map((profile) => profile.userId));
          return {
            ...nextState,
            profiles: [
              ...refreshedProfiles.filter((profile) => !cloudIds.has(profile.userId)),
              ...cloudProfiles,
            ],
            posts: hydratedPosts,
            conversations: cloudConversations.conversations,
            chatMessages: cloudConversations.chatMessages,
            stories: cloudStories,
            likedPostIds: { ...nextState.likedPostIds, [user.id]: cloudSocial.likedPostIds },
            followedUids: { ...nextState.followedUids, [user.id]: cloudSocial.followedUids },
            favoritesByUid: { ...nextState.favoritesByUid, [user.id]: cloudSocial.savedPostIds },
            likedCommentIds: { ...nextState.likedCommentIds, [user.id]: cloudSocial.likedCommentIds },
            privateAccounts: {
              ...nextState.privateAccounts,
              [user.id]: {
                ...nextState.privateAccounts[user.id],
                blockedUids: cloudSocial.blockedUids,
              },
            },
            comments: cloudSocial.comments,
            notifications: { ...nextState.notifications, [user.id]: cloudNotifications },
          };
        });
      })
      .catch(() => {
        if (active) setToast('Could not restore your secure sign-in session.');
      });

    const { data: authListener } = client.auth.onAuthStateChange((event, providerSession) => {
      if (!active) return;
      if (event === 'TOKEN_REFRESHED' && providerSession) {
        const expiresAt = (providerSession.expires_at ?? Math.floor(Date.now() / 1000) + 3600) * 1000;
        setStore((prev) => prev.session?.uid === providerSession.user.id
          ? { ...prev, session: { ...prev.session, expiresAt } }
          : prev);
      } else if (event === 'PASSWORD_RECOVERY') {
        setAuthInitialMode('new-password');
        setAuthFlowOpen(true);
      } else if (event === 'SIGNED_OUT') {
        setStore((prev) => ({ ...prev, session: null }));
      }
    });

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const recipientId = store.session?.uid;
    if (!recipientId || !supabaseConfigured) return;
    const channel = subscribeToTalentNotifications(recipientId, () => {
      void fetchTalentNotifications()
        .then((notifications) => {
          setStore((prev) => ({
            ...prev,
            notifications: {
              ...prev.notifications,
              [recipientId]: notifications,
            },
          }));
        })
        .catch(() => {
          // A transient notification refresh must not interrupt the active session.
        });
    });
    return () => {
      void channel.unsubscribe();
    };
  }, [store.session?.uid]);

  useEffect(() => {
    if (!activeConvId || !store.session || !supabaseConfigured) return;
    const channel = subscribeToTalentMessages(activeConvId, (message) => {
      setStore((prev) => {
        const existing = prev.chatMessages[activeConvId] ?? [];
        if (existing.some((item) => item.id === message.id)) return prev;
        const conversation = prev.conversations.find((item) => item.id === activeConvId);
        const senderName = prev.profiles.find((profile) => profile.userId === message.sender_id)?.displayName ?? 'Creator';
        const mapped: ChatMessage = {
          id: message.id,
          conversationId: message.conversation_id,
          memberUids: conversation?.memberUids ?? [store.session?.uid ?? ''],
          senderId: message.sender_id,
          senderName,
          text: message.body,
          sharedPostId: null,
          sharedPostTitle: null,
          encrypted: false,
          createdAt: Date.parse(message.created_at) || Date.now(),
        };
        return {
          ...prev,
          chatMessages: {
            ...prev.chatMessages,
            [activeConvId]: [...existing, mapped],
          },
          conversations: prev.conversations.map((item) => item.id === activeConvId
            ? { ...item, lastMessage: mapped.text.slice(0, 490), lastSenderId: mapped.senderId, updatedAt: mapped.createdAt }
            : item),
        };
      });
    });
    return () => {
      if (supabase) void supabase.removeChannel(channel);
    };
  }, [activeConvId, store.session?.uid]);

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

  const handlePublicDeleteAccount = (_email: string): DeletionRequestRecord | null => {
    // Do not pretend to erase an authenticated account from local app state.
    // A real deletion request must be handled by a server-side, re-authenticated workflow.
    setToast('Secure account deletion is not available yet. No account data has been deleted.');
    return null;
  };

  const handleAuth = (forceOnboarding: boolean) => {
    setAuthInitialMode(forceOnboarding ? 'signup' : 'login');
    setAuthFlowOpen(true);
    setAuthPromptOpen(false);
  };

  const handleAuthenticated = async (user: AuthenticatedTalentUser) => {
    const { error } = await requireSupabase().from('tu_profiles').upsert(
      { user_id: user.uid, display_name: user.displayName },
      { onConflict: 'user_id' },
    );
    if (error) throw new Error(`Account authenticated, but profile setup failed: ${error.message}`);
    const trustedRole = await getTrustedRoleForUser(user.uid);
    setStore((prev) => {
      const next = bootstrapSession(prev, user, authInitialMode === 'signup');
      return {
        ...next,
        profiles: next.profiles.map((profile) =>
          profile.userId === user.uid ? { ...profile, role: trustedRole } : profile,
        ),
      };
    });
    setPendingAction(null);
    setAuthPromptOpen(false);
    setActiveTab('home');
    setToast('You are signed in with your Talent Unbound account.');
  };

  const handleSignOut = async () => {
    try {
      const { error } = await signOutFromSupabase();
      if (error) throw error;
      setStore((prev) => ({ ...prev, session: null }));
      setPendingAction(null);
      setAuthPromptOpen(false);
      setAuthFlowOpen(false);
      setViewedProfileUid(null);
      setShowCreateSheet(false);
      setShowLiveStudio(false);
      setActiveConvId(null);
      setActiveTab('home');
      setToast('Signed out securely.');
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Could not sign out. Please retry.');
    }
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
  // Never grant admin UI access from a client-controlled email comparison.
  // Privileged roles must come from a trusted server-side role lookup.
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
        onComplete={async (data) => {
          // Do not complete onboarding until the date of birth is saved to the private cloud table.
          try {
            await updateTalentCloudProfile({
              displayName: data.displayName,
              handle: data.handle,
              bio: data.bio,
              birthDate: data.birthDate,
            });
          } catch (error) {
            setToast(
              error instanceof Error
                ? `Could not securely complete account setup: ${error.message}`
                : 'Could not securely save your date of birth. Please try again.',
            );
            return;
          }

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
              onLikePost={async (postId) => {
                if (!requireAuthOrPrompt({ type: 'LIKE_POST', postId })) return;
                try {
                  const liked = await toggleTalentPostLike(postId);
                  setStore((prev) => {
                    const current = prev.likedPostIds[uid] ?? [];
                    const nextIds = liked
                      ? (current.includes(postId) ? current : [...current, postId])
                      : current.filter((id) => id !== postId);
                    return recordWatchHistoryData({
                      ...prev,
                      likedPostIds: { ...prev.likedPostIds, [uid]: nextIds },
                      posts: prev.posts.map((post) => post.id === postId
                        ? { ...post, likesCount: Math.max(0, post.likesCount + (liked ? 1 : -1)) }
                        : post),
                    }, uid, postId);
                  });
                } catch (error) {
                  setToast(error instanceof Error ? error.message : 'Could not update like.');
                }
              }}
              onSharePost={handleSharePost}
              onAddComment={async (postId, text) => {
                if (!requireAuthOrPrompt({ type: 'ADD_COMMENT', postId, text })) return;
                try {
                  const saved = await addTalentComment(postId, text);
                  setStore((prev) => {
                    const next = addCommentData(prev, uid, postId, text);
                    const list = next.comments[postId] ?? [];
                    const lastIndex = list.length - 1;
                    if (lastIndex < 0) return next;
                    const createdAt = Date.parse(saved.created_at) || Date.now();
                    const comments = [...list];
                    comments[lastIndex] = { ...comments[lastIndex], id: saved.id, createdAt };
                    return recordWatchHistoryData({
                      ...next,
                      comments: { ...next.comments, [postId]: comments },
                    }, uid, postId);
                  });
                } catch (error) {
                  setToast(error instanceof Error ? error.message : 'Could not publish comment.');
                }
              }}
              onDeleteComment={async (postId, commentId) => {
                if (isGuest) return;
                try {
                  await deleteTalentComment(postId, commentId);
                  setStore((prev) => {
                    const res = deleteCommentData(prev, uid, postId, commentId);
                    setToast(res.ok ? 'Comment deleted' : res.error ?? 'Denied');
                    return res.next;
                  });
                } catch (error) {
                  setToast(error instanceof Error ? error.message : 'Could not delete comment.');
                }
              }}
              onToggleCommentLike={async (commentId) => {
                if (!requireAuthOrPrompt({ type: 'TOGGLE_COMMENT_LIKE', commentId })) return;
                try {
                  const liked = await toggleTalentCommentLike(commentId);
                  setStore((prev) => {
                    const current = prev.likedCommentIds[uid] ?? [];
                    const nextIds = liked
                      ? (current.includes(commentId) ? current : [...current, commentId])
                      : current.filter((id) => id !== commentId);
                    return { ...prev, likedCommentIds: { ...prev.likedCommentIds, [uid]: nextIds } };
                  });
                } catch (error) {
                  setToast(error instanceof Error ? error.message : 'Could not update comment reaction.');
                }
              }}
              onTogglePinComment={async (postId, commentId) => {
                if (isGuest) return;
                try {
                  await toggleTalentPinnedComment(postId, commentId);
                  setStore((prev) => togglePinCommentData(prev, uid, postId, commentId));
                  setToast('Pinned comment updated');
                } catch (error) {
                  setToast(error instanceof Error ? error.message : 'Could not pin comment.');
                }
              }}
              onNotInterested={(postId) => {
                if (!requireAuthOrPrompt({ type: 'NOT_INTERESTED', postId })) return;
                setStore((prev) => markNotInterestedData(prev, uid, postId));
                setToast('Got it — we will show less like this');
              }}
              onDeletePost={async (postId) => {
                if (isGuest) return;
                try {
                  await deleteTalentPost(postId);
                  setStore((prev) => {
                    const res = deletePostData(prev, uid, postId);
                    setToast(res.ok ? 'Post permanently deleted' : res.error ?? 'Denied');
                    return res.next;
                  });
                } catch (error) {
                  setToast(error instanceof Error ? error.message : 'Could not delete post.');
                }
              }}
              onSaveOffline={async (post) => {
                if (!requireAuthOrPrompt({ type: 'SAVE_POST', postId: post.id })) return;
                try {
                  await saveTalentPost(post.id);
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
                } catch (error) {
                  setToast(error instanceof Error ? error.message : 'Could not save post.');
                }
              }}
              onFollowCreator={async (targetUid) => {
                if (!requireAuthOrPrompt({ type: 'FOLLOW_CREATOR', targetUid })) return;
                try {
                  const following = await toggleTalentFollow(targetUid);
                  setStore((prev) => {
                    const current = prev.followedUids[uid] ?? [];
                    const nextIds = following
                      ? (current.includes(targetUid) ? current : [...current, targetUid])
                      : current.filter((id) => id !== targetUid);
                    return { ...prev, followedUids: { ...prev.followedUids, [uid]: nextIds } };
                  });
                  setToast(following ? 'Creator followed!' : 'Creator unfollowed.');
                } catch (error) {
                  setToast(error instanceof Error ? error.message : 'Could not update follow.');
                }
              }}
              onBlockUser={async (targetUid) => {
                if (!requireAuthOrPrompt({ type: 'REPORT_POST', postId: targetUid, reason: 'Block user' })) return;
                try {
                  const wasBlocked = blockedUids.includes(targetUid);
                  if (wasBlocked) await unblockTalentUser(targetUid);
                  else await blockTalentUser(targetUid);
                  setStore((prev) => toggleBlockUserData(prev, uid, targetUid));
                  setToast(wasBlocked ? 'User unblocked' : 'User blocked');
                } catch (error) {
                  setToast(error instanceof Error ? error.message : 'Could not update block.');
                }
              }}
              onReportPost={async (postId, reason) => {
                if (!requireAuthOrPrompt({ type: 'REPORT_POST', postId, reason })) return;
                try {
                  await submitTalentReport('POST', postId, reason);
                  setStore((prev) => submitReportData(prev, uid, 'POST', postId, reason));
                  setToast('Report submitted to moderation');
                } catch (error) {
                  setToast(error instanceof Error ? error.message : 'Could not submit report.');
                }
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
              onMarkNotificationRead={async (notifId) => {
                try {
                  await markTalentNotificationRead(notifId);
                  setStore((prev) => markNotificationReadData(prev, uid, notifId));
                } catch (error) {
                  setToast(error instanceof Error ? error.message : 'Could not update notification.');
                }
              }}
              onMarkAllNotificationsRead={async () => {
                try {
                  await markAllTalentNotificationsRead();
                  setStore((prev) => markAllNotificationsReadData(prev, uid));
                } catch (error) {
                  setToast(error instanceof Error ? error.message : 'Could not update notifications.');
                }
              }}
              onAddStory={async (text, file) => {
                try {
                  if (!supabaseConfigured) throw new Error('Secure cloud story publishing is not configured.');
                  const mediaPath = file ? await uploadTalentMedia(file) : null;
                  await createTalentStory({
                    body: text,
                    mediaPath,
                    mediaType: file ? (file.type.startsWith('video/') ? 'VIDEO' : 'IMAGE') : 'TEXT',
                  });
                  const refreshedStories = await fetchTalentStories();
                  setStore((prev) => ({ ...prev, stories: refreshedStories }));
                  setToast('Story published securely for 24 hours.');
                  return true;
                } catch (error) {
                  setToast(error instanceof Error ? error.message : 'Could not publish story.');
                  return false;
                }
              }}
              onSelectConversation={(convId) => {
                setActiveConvId(convId);
                if (convId) {
                  setStore((prev) => markConversationReadData(prev, convId));
                }
              }}
              onStartChatWith={async (creator) => {
                const existing = store.conversations.find((conversation) =>
                  conversation.memberUids.length === 2
                  && conversation.memberUids.includes(uid)
                  && conversation.memberUids.includes(creator.userId),
                );
                if (existing) {
                  setActiveConvId(existing.id);
                  return;
                }
                try {
                  const cloudConversationId = await createTalentConversation([creator.userId]);
                  setStore((prev) => {
                    const { next, convId: localId } = getOrCreateConversationData(prev, uid, creator);
                    const localConversation = next.conversations.find((conversation) => conversation.id === localId);
                    if (!localConversation) return next;
                    return {
                      ...next,
                      conversations: [
                        { ...localConversation, id: cloudConversationId },
                        ...next.conversations.filter((conversation) => conversation.id !== localId),
                      ],
                    };
                  });
                  setActiveConvId(cloudConversationId);
                } catch (error) {
                  setToast(error instanceof Error ? error.message : 'Could not start conversation.');
                }
              }}
              onSendMessage={async (conv, text) => {
                try {
                  const saved = await sendTalentMessage(conv.id, text);
                  setStore((prev) => {
                    const existing = prev.chatMessages[conv.id] ?? [];
                    if (existing.some((message) => message.id === saved.id)) return prev;
                    const mapped: ChatMessage = {
                      id: saved.id,
                      conversationId: saved.conversation_id,
                      memberUids: conv.memberUids,
                      senderId: saved.sender_id,
                      senderName: prev.profiles.find((profile) => profile.userId === saved.sender_id)?.displayName ?? 'Creator',
                      text: saved.body,
                      sharedPostId: null,
                      sharedPostTitle: null,
                      encrypted: false,
                      createdAt: Date.parse(saved.created_at) || Date.now(),
                    };
                    return {
                      ...prev,
                      chatMessages: { ...prev.chatMessages, [conv.id]: [...existing, mapped] },
                      conversations: prev.conversations.map((item) => item.id === conv.id
                        ? { ...item, lastMessage: mapped.text.slice(0, 490), lastSenderId: mapped.senderId, updatedAt: mapped.createdAt }
                        : item),
                    };
                  });
                } catch (error) {
                  setToast(error instanceof Error ? error.message : 'Could not send message.');
                }
              }}
              onBlockUser={(targetUid) => {
                setStore((prev) => toggleBlockUserData(prev, uid, targetUid));
                setToast('User blocked');
              }}
              onReportUser={async (targetUid, reason) => {
                try {
                  await submitTalentReport('USER', targetUid, reason);
                  setStore((prev) => submitReportData(prev, uid, 'USER', targetUid, reason));
                  setToast('Report submitted to moderation');
                } catch (error) {
                  setToast(error instanceof Error ? error.message : 'Could not submit report.');
                }
              }}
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
              reports={visibleReports}
              auditLogs={store.auditLogs}
              initialTab={studioInitialTab}
              onDeletePost={async (postId) => {
                if (isGuest) return;
                try {
                  await deleteTalentPost(postId);
                  setStore((prev) => {
                    const res = deletePostData(prev, uid, postId);
                    setToast(res.ok ? 'Post deleted' : res.error ?? 'Denied');
                    return res.next;
                  });
                } catch (error) {
                  setToast(error instanceof Error ? error.message : 'Could not delete post.');
                }
              }}
              onDeleteDraft={(draftId) => {
                setStore((prev) => deleteDraftData(prev, uid, draftId));
                setToast('Draft deleted');
              }}
              onOpenCreate={() => setShowCreateSheet(true)}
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
              onUpdateProfile={async (data) => {
                try {
                  let avatarPath: string | null | undefined;
                  if (supabaseConfigured && data.avatarUrl?.startsWith('data:image/')) {
                    const response = await fetch(data.avatarUrl);
                    const blob = await response.blob();
                    const extension = blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : blob.type === 'image/gif' ? 'gif' : 'jpg';
                    avatarPath = await uploadTalentAvatar(new File([blob], `profile-photo.${extension}`, { type: blob.type || 'image/jpeg' }));
                  } else if (data.avatarUrl === null) {
                    avatarPath = null;
                  }
                  if (supabaseConfigured) {
                    await updateTalentCloudProfile({
                      displayName: data.displayName,
                      handle: data.handle,
                      bio: data.bio,
                      ...(avatarPath !== undefined ? { avatarPath } : {}),
                    });
                  }
                  let resolvedAvatarUrl = data.avatarUrl ?? null;
                  if (avatarPath) {
                    const urls = await getSignedTalentAvatarUrls([uid]);
                    resolvedAvatarUrl = urls[uid] ?? null;
                  }
                  setStore((prev) => {
                    const { next, error } = updateProfileData(prev, uid, { ...data, avatarUrl: resolvedAvatarUrl });
                    setToast(error ?? (supabaseConfigured ? 'Profile updated and synced to cloud' : 'Profile updated on this device'));
                    return next;
                  });
                } catch (error) {
                  setToast(error instanceof Error ? error.message : 'Profile update failed.');
                }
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
              onDeletePost={async (postId) => {
                if (isGuest) return;
                try {
                  await deleteTalentPost(postId);
                  setStore((prev) => {
                    const res = deletePostData(prev, uid, postId);
                    setToast(res.ok ? 'Post permanently deleted' : res.error ?? 'Denied');
                    return res.next;
                  });
                } catch (error) {
                  setToast(error instanceof Error ? error.message : 'Could not delete post.');
                }
              }}
              onDeleteAccount={() => {
                // Never simulate permanent deletion in local state. This action
                // stays blocked until server-side identity re-authentication,
                // storage cleanup, auth.users deletion, and audit handling exist.
                throw new Error('Secure account deletion is not deployed yet. No account data has been deleted. Please contact support for assistance.');
              }}
              onUnblockUser={async (targetUid) => {
                try {
                  await unblockTalentUser(targetUid);
                  setStore((prev) => toggleBlockUserData(prev, uid, targetUid));
                  setToast('User unblocked');
                } catch (error) {
                  setToast(error instanceof Error ? error.message : 'Could not unblock user.');
                }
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
              onToggleFollow={async (targetUid) => {
                if (!requireAuthOrPrompt({ type: 'FOLLOW_CREATOR', targetUid })) return;
                try {
                  const following = await toggleTalentFollow(targetUid);
                  setStore((prev) => {
                    const current = prev.followedUids[uid] ?? [];
                    const nextIds = following
                      ? (current.includes(targetUid) ? current : [...current, targetUid])
                      : current.filter((id) => id !== targetUid);
                    return { ...prev, followedUids: { ...prev.followedUids, [uid]: nextIds } };
                  });
                  setToast(following ? 'Creator followed!' : 'Creator unfollowed.');
                } catch (error) {
                  setToast(error instanceof Error ? error.message : 'Could not update follow.');
                }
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
            onPublish={async (post) => {
              if (!supabaseConfigured) {
                throw new Error('Secure cloud publishing is not configured yet.');
              }
              const mediaPath = post.mediaFile ? await uploadTalentMedia(post.mediaFile) : null;
              const created = await createTalentPost({
                caption: post.caption,
                mediaPath,
                mediaType: post.mediaType === 'PHOTO' ? 'IMAGE' : post.mediaType,
                visibility: post.visibility,
                category: post.category,
                hashtags: post.hashtags,
                monetizedAd: post.monetizedAd,
                allowComments: post.allowComments,
                allowDownloads: post.allowDownloads,
              });
              let mediaUrl: string | null = null;
              if (mediaPath) {
                try {
                  mediaUrl = await getSignedTalentPostMediaUrl(created.id);
                } catch {
                  setToast('Post saved securely. Media preview will appear after the media service is deployed.');
                }
              }
              const { mediaFile: _mediaFile, ...localPost } = post;
              setStore((prev) => createPostData(prev, uid, { ...localPost, mediaUrl }));
              setActiveTab('home');
              if (!mediaPath || mediaUrl) setToast('Published to Talent Unbound!');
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

      <AuthFlowModal
        key={`${authInitialMode}-${authFlowOpen}`}
        open={authFlowOpen}
        initialMode={authInitialMode}
        onClose={() => setAuthFlowOpen(false)}
        onAuthenticated={handleAuthenticated}
      />
      {/* Guest Action Auth Prompt Modal */}
      <AuthPromptModal
        open={authPromptOpen}
        pendingAction={pendingAction}
        onCreateAccount={() => handleAuth(true)}
        onLogIn={() => handleAuth(false)}
        onForgotPassword={() => {
          setAuthInitialMode('recovery');
          setAuthFlowOpen(true);
          setAuthPromptOpen(false);
        }}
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
