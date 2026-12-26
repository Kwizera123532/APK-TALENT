import {
  Camera,
  Compass,
  Film,
  Home,
  Lock,
  Plus,
  Radio,
  User,
  WifiOff,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AuthScreen } from './components/AuthScreen';
import { OnboardingScreen } from './components/OnboardingScreen';
import {
  addCommentData,
  bootstrapSession,
  createPostData,
  deleteDraftData,
  endLiveStreamData,
  followCreatorData,
  getOrCreateConversationData,
  isHandleAvailable,
  likePostData,
  loadStore,
  markConversationReadData,
  markNotInterestedData,
  saveDraftData,
  saveStore,
  sendDirectMessageData,
  sendLiveMessageData,
  sendVirtualGiftData,
  sharePostData,
  startLiveStreamData,
  toggleCommentLikeData,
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
import { StudioScreen } from './screens/StudioScreen';
import {
  ADMIN_EMAIL,
  OFFICIAL_APP_ICON,
  type AppLanguage,
  type DeletionRequestRecord,
  type MediaType,
  type SocialPost,
} from './types/talent';
import {
  canAccessAdminConsole,
  validateUploadFile,
} from './utils/securityPolicy';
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

  // Create Post form state
  const [postCaption, setPostCaption] = useState('');
  const [postCategory, setPostCategory] = useState('Music');
  const [postMediaType, setPostMediaType] = useState<MediaType>('VIDEO');
  const [postMediaUrl, setPostMediaUrl] = useState<string | null>(null);
  const [postMonetized, setPostMonetized] = useState(true);
  const mediaFileRef = useRef<HTMLInputElement>(null);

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

  // Periodically revoke expired sessions
  useEffect(() => {
    if (!store.session?.expiresAt) return;
    const check = () => {
      if (store.session?.expiresAt && store.session.expiresAt <= Date.now()) {
        setStore((prev) => ({ ...prev, session: null }));
        setToast('Session expired — please sign in again');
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

  const handleAuth = (forceOnboarding: boolean) => {
    const defaultSession = {
      uid: 'local_creator_01',
      email: 'creator@talentunbound.app',
      displayName: 'MUSIC',
      photoUrl: OFFICIAL_APP_ICON,
    };
    setStore((prev) => {
      const next = bootstrapSession(prev, defaultSession, forceOnboarding);
      const acct = next.privateAccounts[defaultSession.uid];
      if (!forceOnboarding && acct?.twoFactorEnabled && acct.twoFactorPinHash) {
        setTwoFactorUnlocked(false);
      } else {
        setTwoFactorUnlocked(true);
      }
      return next;
    });
  };

  if (!session) {
    return (
      <AuthScreen
        currentLanguage={store.language}
        recentDeletions={store.deletionRequests}
        onSelectLanguage={setLanguage}
        onCreateAccount={() => handleAuth(true)}
        onLogIn={() => handleAuth(false)}
        onPublicDeleteAccount={(email): DeletionRequestRecord | null => {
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
        }}
      />
    );
  }

  const uid = session.uid;
  const myProfile = store.profiles.find((p) => p.userId === uid) ?? null;
  const viewedProfile = viewedProfileUid
    ? store.profiles.find((p) => p.userId === viewedProfileUid) ?? myProfile
    : myProfile;
  const isOwnProfile = !viewedProfileUid || viewedProfileUid === uid;
  const privateAccount = store.privateAccounts[uid] ?? null;
  const blockedUids = privateAccount?.blockedUids ?? [];
  const likedPostIds = store.likedPostIds[uid] ?? [];
  const followedUids = store.followedUids[uid] ?? [];
  const notifications = store.notifications[uid] ?? [];
  const unreadNotifsCount = notifications.filter((n) => !n.read).length;
  const unreadMessagesCount = store.conversations
    .filter((c) => c.memberUids.includes(uid))
    .reduce((acc, c) => acc + (c.unreadCount ?? 0), 0);
  const transactions = store.transactions[uid] ?? [];
  const myPosts = store.posts.filter((p) => p.authorId === uid);
  const savedOfflinePosts = store.offlinePosts.filter((p) => p.savedOffline);
  const myCampaigns = store.adCampaigns.filter((c) => c.userId === uid);
  const myRole = myProfile?.role ?? 'USER';
  const isAdminUser =
    session.email.toLowerCase() === ADMIN_EMAIL.toLowerCase() ||
    canAccessAdminConsole(myRole);
  const visibleReports = isAdminUser
    ? store.reports
    : store.reports.filter((r) => r.reporterId === uid);
  const studioActiveStream = studioStreamId
    ? store.liveStreams.find((s) => s.id === studioStreamId) ?? null
    : store.liveStreams.find((s) => s.hostId === uid && s.status === 'LIVE') ?? null;

  if (!twoFactorUnlocked && privateAccount?.twoFactorEnabled) {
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

  const onboardingDone = store.onboardingDoneByUid[uid] ?? false;
  if (!onboardingDone) {
    return (
      <OnboardingScreen
        language={store.language}
        initialName={myProfile?.displayName ?? session.displayName}
        initialEmail={session.email}
        initialPhotoUrl={myProfile?.avatarUrl ?? session.photoUrl}
        onCheckHandle={(handle) => isHandleAvailable(store, uid, handle)}
        onComplete={(data) => {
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
            return {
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
          });
          setToast('Akaunti yako imekamilika! Karibu Talent Unbound.');
        }}
        onSkip={() =>
          setStore((prev) => ({
            ...prev,
            onboardingDoneByUid: { ...prev.onboardingDoneByUid, [uid]: true },
          }))
        }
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
              isOnline={isOnline}
              preferredLanguage={store.language}
              userInterests={store.interestsByUid[uid] ?? []}
              posts={store.posts}
              cachedOfflinePosts={store.offlinePosts}
              liveStreams={store.liveStreams}
              profiles={store.profiles}
              blockedUids={blockedUids}
              notInterestedPostIds={store.notInterestedPostIds[uid] ?? []}
              likedPostIds={likedPostIds}
              likedCommentIds={store.likedCommentIds[uid] ?? []}
              pinnedCommentByPost={store.pinnedCommentByPost}
              followedUids={followedUids}
              unreadMessagesCount={unreadMessagesCount}
              unreadNotifsCount={unreadNotifsCount}
              commentsByPost={store.comments}
              onLikePost={(postId) =>
                setStore((prev) => likePostData(prev, uid, postId))
              }
              onSharePost={handleSharePost}
              onAddComment={(postId, text) =>
                setStore((prev) => addCommentData(prev, uid, postId, text))
              }
              onDeleteComment={(postId, commentId) => {
                setStore((prev) => {
                  const res = deleteCommentData(prev, uid, postId, commentId);
                  setToast(res.ok ? 'Comment deleted' : res.error ?? 'Denied');
                  return res.next;
                });
              }}
              onToggleCommentLike={(commentId) =>
                setStore((prev) => toggleCommentLikeData(prev, uid, commentId))
              }
              onTogglePinComment={(postId, commentId) => {
                setStore((prev) => togglePinCommentData(prev, uid, postId, commentId));
                setToast('Pinned comment updated');
              }}
              onNotInterested={(postId) => {
                setStore((prev) => markNotInterestedData(prev, uid, postId));
                setToast('Got it — we will show less like this');
              }}
              onDeletePost={(postId) => {
                setStore((prev) => {
                  const res = deletePostData(prev, uid, postId);
                  setToast(res.ok ? 'Post permanently deleted' : res.error ?? 'Denied');
                  return res.next;
                });
              }}
              onSaveOffline={(post) => {
                setStore((prev) => toggleSaveOfflineData(prev, post, true));
                setToast('Saved for offline viewing');
              }}
              onFollowCreator={(targetUid) => {
                setStore((prev) => followCreatorData(prev, uid, targetUid));
                setToast('Follow updated!');
              }}
              onBlockUser={(targetUid) => {
                setStore((prev) => toggleBlockUserData(prev, uid, targetUid));
                setToast(
                  blockedUids.includes(targetUid)
                    ? 'User unblocked'
                    : 'User blocked',
                );
              }}
              onReportPost={(postId, reason) => {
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
                setInboxSubTab('chats');
                setActiveConvId(null);
                setActiveTab('inbox');
              }}
              onOpenNotifications={() => {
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
              liveStreams={store.liveStreams}
              profiles={store.profiles}
              posts={store.posts}
              activeStreamId={activeLiveId}
              liveMessagesByStream={store.liveMessages}
              privateAccount={privateAccount}
              blockedUids={blockedUids}
              onSelectStream={setActiveLiveId}
              onStartLiveStream={(title, category) => {
                setStore((prev) => {
                  const { next, streamId } = startLiveStreamData(
                    prev,
                    uid,
                    title,
                    category,
                  );
                  setActiveLiveId(streamId);
                  return next;
                });
              }}
              onEndLiveStream={(streamId) => {
                setStore((prev) => endLiveStreamData(prev, streamId));
                setToast('Live broadcast ended');
              }}
              onSendLiveMessage={(streamId, text) =>
                setStore((prev) =>
                  sendLiveMessageData(prev, uid, streamId, text),
                )
              }
              onSendGift={(stream, gift) => {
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

          {activeTab === 'inbox' && (
            <ChatScreen
              key={inboxSubTab}
              strings={strings}
              currentUserId={uid}
              initialSubTab={inboxSubTab}
              conversations={store.conversations}
              notifications={notifications}
              profiles={store.profiles}
              blockedUids={blockedUids}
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
              onBack={() => setActiveTab('home')}
            />
          )}

          {activeTab === 'studio' && (
            <StudioScreen
              strings={strings}
              isAdminUser={isAdminUser}
              myProfile={myProfile}
              privateAccount={privateAccount}
              myPosts={myPosts}
              allProfiles={store.profiles}
              campaigns={myCampaigns}
              transactions={transactions}
              reports={visibleReports}
              auditLogs={store.auditLogs}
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

          {activeTab === 'profile' && (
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
              onToggleFollow={(targetUid) => {
                setStore((prev) => followCreatorData(prev, uid, targetUid));
              }}
              onMessageCreator={(creator) => {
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
              onSignOut={() =>
                setStore((prev) => ({ ...prev, session: null }))
              }
              onToast={setToast}
            />
          )}
        </div>

        {/* FLOATING PILL BOTTOM NAVIGATION BAR (Exact match to official_b29cb6fe.png) */}
        <nav
          aria-label="Primary navigation"
          className="tu-floating-nav absolute bottom-4 left-1/2 z-30 flex w-[calc(100%-36px)] max-w-[360px] -translate-x-1/2 items-center justify-between rounded-full px-3 py-2"
        >
          {/* Home */}
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className={`flex h-11 w-11 items-center justify-center rounded-full transition cursor-pointer ${
              activeTab === 'home'
                ? 'bg-[#ec008c] text-white tu-glow-pink'
                : 'text-white/75 hover:text-white'
            }`}
            aria-label="Home"
          >
            <Home className="h-5 w-5" />
          </button>

          {/* Discover */}
          <button
            type="button"
            onClick={() => {
              setActiveLiveId(null);
              setActiveTab('discover');
            }}
            className={`flex h-11 w-11 items-center justify-center rounded-full transition cursor-pointer ${
              activeTab === 'discover'
                ? 'bg-[#ec008c] text-white tu-glow-pink'
                : 'text-white/75 hover:text-white'
            }`}
            aria-label="Discover"
          >
            <Compass className="h-5 w-5" />
          </button>

          {/* Center White + Create Button */}
          <button
            type="button"
            onClick={() => setShowCreateSheet(true)}
            className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-black shadow-[0_0_20px_rgba(255,255,255,0.45)] transition hover:scale-105 active:scale-95 cursor-pointer"
            aria-label="Create post or go live"
          >
            <Plus className="h-6 w-6 stroke-[2.5]" />
          </button>

          {/* Studio / Creator Dashboard */}
          <button
            type="button"
            onClick={() => setActiveTab('studio')}
            className={`flex h-11 w-11 items-center justify-center rounded-full transition cursor-pointer ${
              activeTab === 'studio'
                ? 'bg-[#ec008c] text-white tu-glow-pink'
                : 'text-white/75 hover:text-white'
            }`}
            aria-label="Studio"
          >
            <Film className="h-5 w-5" />
          </button>

          {/* Profile */}
          <button
            type="button"
            onClick={openOwnProfile}
            className={`flex h-11 w-11 items-center justify-center rounded-full transition cursor-pointer ${
              activeTab === 'profile'
                ? 'bg-[#ec008c] text-white tu-glow-pink'
                : 'text-white/75 hover:text-white'
            }`}
            aria-label="Profile"
          >
            <User className="h-5 w-5" />
          </button>
        </nav>

        {/* Create Post / Go Live Sheet */}
        {showCreateSheet && (
          <div className="absolute inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-xs">
            <div className="w-full space-y-3 rounded-t-3xl border-t border-[#a855f7]/35 bg-[#12091e] p-5 text-white shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-bold">
                  {strings.createPost}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowCreateSheet(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <textarea
                rows={2}
                value={postCaption}
                onChange={(e) => setPostCaption(e.target.value)}
                placeholder={strings.postPlaceholder}
                className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#ec008c]"
              />

              <div className="flex flex-wrap gap-2">
                {['Music', 'Dance', 'Sports', 'Comedy', 'Talent'].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setPostCategory(cat)}
                    className={`rounded-full px-3 py-1 text-xs font-bold cursor-pointer ${
                      postCategory === cat
                        ? 'bg-[#ec008c] text-white'
                        : 'bg-white/10 text-white/75'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <input
                ref={mediaFileRef}
                type="file"
                accept="image/*,video/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const validation = validateUploadFile(file);
                  if (!validation.ok) {
                    setToast(validation.error ?? 'Invalid file type or size');
                    e.target.value = '';
                    return;
                  }
                  setPostMediaType(
                    file.type.startsWith('video') ? 'VIDEO' : 'PHOTO',
                  );
                  setPostMediaUrl(URL.createObjectURL(file));
                }}
              />

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => mediaFileRef.current?.click()}
                  className="flex items-center justify-center gap-2 rounded-xl border border-[#a855f7]/30 bg-[#1c102d] py-2.5 text-xs font-bold cursor-pointer"
                >
                  <Camera className="h-4 w-4 text-[#ff79c6]" />
                  <span>{postMediaUrl ? 'Media Selected' : strings.pickPhotoOrVideo}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateSheet(false);
                    setShowLiveStudio(true);
                  }}
                  className="flex items-center justify-center gap-2 rounded-xl border border-[#ec008c]/45 bg-[#ec008c]/15 py-2.5 text-xs font-bold text-[#ff79c6] cursor-pointer"
                >
                  <Radio className="h-4 w-4" />
                  <span>LIVE Studio</span>
                </button>
              </div>

              <label className="flex items-center gap-2 text-xs text-[#d8c8eb] cursor-pointer">
                <input
                  type="checkbox"
                  checked={postMonetized}
                  onChange={(e) => setPostMonetized(e.target.checked)}
                  className="accent-[#ec008c]"
                />
                <span>{strings.monetizedAdLabel}</span>
              </label>

              {(store.drafts[uid] ?? []).length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#a89bb8]">
                    Saved Drafts ({(store.drafts[uid] ?? []).length})
                  </p>
                  <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
                    {(store.drafts[uid] ?? []).map((dft) => (
                      <div
                        key={dft.id}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#a855f7]/30 bg-[#1c102d] px-2.5 py-1 text-[11px]"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setPostCaption(dft.caption);
                            setPostCategory(dft.category);
                            setPostMediaType(dft.mediaType);
                            setPostMonetized(dft.monetizedAd);
                            setToast('Draft loaded');
                          }}
                          className="max-w-[140px] truncate text-white/90 hover:text-white cursor-pointer"
                        >
                          {dft.caption || dft.category}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setStore((prev) => deleteDraftData(prev, uid, dft.id))
                          }
                          className="text-[#a89bb8] hover:text-[#fda4af] cursor-pointer"
                          aria-label="Delete draft"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!postCaption.trim()) {
                      setToast('Write a caption to save as draft');
                      return;
                    }
                    setStore((prev) =>
                      saveDraftData(prev, uid, {
                        caption: postCaption,
                        category: postCategory,
                        mediaType: postMediaType,
                        monetizedAd: postMonetized,
                        allowComments: true,
                        allowDownloads: true,
                      }),
                    );
                    setToast('Saved to drafts');
                  }}
                  className="col-span-1 h-12 rounded-2xl border border-[#a855f7]/35 bg-[#1c102d] font-display text-xs font-bold text-[#d8b4fe] hover:bg-[#2a1742] cursor-pointer"
                >
                  Save Draft
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!postCaption.trim() && !postMediaUrl) {
                      setToast('Add a caption or pick a photo/video');
                      return;
                    }
                    setStore((prev) =>
                      createPostData(prev, uid, {
                        caption: postCaption || 'New performance on Talent Unbound!',
                        mediaType: postMediaType,
                        mediaUrl: postMediaUrl,
                        category: postCategory,
                        monetizedAd: postMonetized,
                      }),
                    );
                    setPostCaption('');
                    setPostMediaUrl(null);
                    setShowCreateSheet(false);
                    setActiveTab('home');
                    setToast('Chapisho limechapishwa!');
                  }}
                  className="col-span-2 h-12 rounded-2xl bg-[#ec008c] font-display text-sm font-bold text-white tu-glow-pink cursor-pointer"
                >
                  {strings.publishPost}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Snackbar Toast */}
        {toast && (
          <div className="pointer-events-none absolute top-4 left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-full border border-[#ec008c]/40 bg-[#1a0d29]/95 px-4 py-2 text-xs font-bold text-white shadow-2xl backdrop-blur-md">
            {toast}
          </div>
        )}
      </div>

      {/* Fullscreen Professional Desktop & Mobile LIVE Studio */}
      {showLiveStudio && (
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
