import {
  Bell,
  Bookmark,
  EyeOff,
  Flag,
  Gift,
  Heart,
  Loader2,
  MessageCircle,
  Music2,
  Pin,
  Play,
  Plus,
  Search,
  Send,
  Share2,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  CreatorAvatar,
  CreatorBadgesRow,
  PostMediaGraphic,
} from '../components/MediaHelpers';
import type { AppStrings } from '../i18n/appStrings';
import {
  OFFICIAL_APP_ICON,
  type AppLanguage,
  type CachedPostEntity,
  type LiveStream,
  type PostComment,
  type PublicProfile,
  type SocialPost,
  type VirtualGift,
  GIFT_CATALOG,
} from '../types/talent';
import { rankForYouPosts } from '../utils/recommendationEngine';
import { formatCompactCount } from '../utils/securityUtils';
import { canDeleteComment, canDeletePost } from '../utils/securityPolicy';

interface FeedScreenProps {
  strings: AppStrings;
  currentUserId: string;
  supabaseAccessToken?: string | null;
  isGuest?: boolean;
  isOnline: boolean;
  preferredLanguage?: AppLanguage;
  userInterests?: string[];
  posts: SocialPost[];
  cachedOfflinePosts: CachedPostEntity[];
  liveStreams: LiveStream[];
  profiles: PublicProfile[];
  blockedUids: string[];
  notInterestedPostIds?: string[];
  likedPostIds: string[];
  likedCommentIds?: string[];
  pinnedCommentByPost?: Record<string, string>;
  followedUids: string[];
  unreadMessagesCount: number;
  unreadNotifsCount: number;
  commentsByPost: Record<string, PostComment[]>;
  onLikePost: (postId: string) => void;
  onSharePost: (post: SocialPost) => void;
  onSendVideoGift: (post: SocialPost, gift: VirtualGift) => void;
  onAddComment: (postId: string, text: string) => void;
  onDeleteComment: (postId: string, commentId: string) => void;
  onToggleCommentLike?: (commentId: string) => void;
  onTogglePinComment?: (postId: string, commentId: string) => void;
  onNotInterested?: (postId: string) => void;
  onDeletePost: (postId: string) => void;
  onSaveOffline: (post: SocialPost) => void;
  onFollowCreator: (targetUid: string) => void;
  onBlockUser: (targetUid: string) => void;
  onReportPost: (postId: string, reason: string) => void;
  onOpenLiveRoom: (streamId: string) => void;
  onOpenDiscover: () => void;
  onOpenMessages: () => void;
  onOpenNotifications: () => void;
  onViewCreatorProfile: (creatorUid: string) => void;
  onOpenCreatePost?: () => void;
  onOpenAuth?: (mode: 'signup' | 'login') => void;
  feedLoading?: boolean;
  feedError?: string | null;
  onRetryFeed?: () => void;
  resetSignal?: number;
  pinnedTopPostId?: string | null;
}

export function FeedScreen({
  strings,
  currentUserId,
  supabaseAccessToken = null,
  isGuest = false,
  isOnline,
  preferredLanguage = 'en',
  userInterests = [],
  posts,
  cachedOfflinePosts,
  liveStreams,
  profiles,
  blockedUids,
  notInterestedPostIds = [],
  likedPostIds,
  likedCommentIds = [],
  pinnedCommentByPost = {},
  followedUids,
  unreadMessagesCount,
  unreadNotifsCount,
  commentsByPost,
  onLikePost,
  onSharePost,
  onSendVideoGift,
  onAddComment,
  onDeleteComment,
  onToggleCommentLike,
  onTogglePinComment,
  onNotInterested,
  onDeletePost,
  onSaveOffline,
  onFollowCreator,
  onBlockUser,
  onReportPost,
  onOpenLiveRoom,
  onOpenDiscover,
  onOpenMessages,
  onOpenNotifications,
  onViewCreatorProfile,
  onOpenCreatePost,
  onOpenAuth,
  feedLoading = false,
  feedError = null,
  onRetryFeed,
  resetSignal = 0,
  pinnedTopPostId = null,
}: FeedScreenProps) {
  const [feedTab, setFeedTab] = useState<'foryou' | 'following' | 'friends' | 'global'>('foryou');
  const [commentPostId, setCommentPostId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState('');
  const [reportPostId, setReportPostId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('Inappropriate content');
  const [isMuted, setIsMuted] = useState(true);
  const [pausedPostIds, setPausedPostIds] = useState<Record<string, boolean>>({});
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [sharingPostId, setSharingPostId] = useState<string | null>(null);
  const [giftPostId, setGiftPostId] = useState<string | null>(null);
  const [sheetDragY, setSheetDragY] = useState(0);
  const sheetDragStartRef = useRef<number | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const tapTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tapTargetPostRef = useRef<string | null>(null);
  const heartTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [heartAnimationPostId, setHeartAnimationPostId] = useState<string | null>(null);

  const sourcePosts: SocialPost[] =
    isOnline || posts.length > 0
      ? posts
      : cachedOfflinePosts.map((c) => ({
          id: c.postId,
          authorId: c.authorId,
          authorName: c.authorName,
          authorHandle: c.authorHandle,
          authorAvatar: null,
          caption: c.caption,
          hashtags: ['#TalentUnbound'],
          soundTitle: 'Original Sound - Talent Unbound',
          mediaType: c.mediaType,
          mediaUrl: c.mediaUrl,
          localDrawableKey: c.localDrawableKey,
          category: c.category,
          visibility: 'public',
          likesCount: c.likesCount,
          commentsCount: c.commentsCount,
          viewsCount: c.viewsCount,
          sharesCount: c.sharesCount,
          boosted: false,
          sponsored: false,
          monetizedAd: false,
          createdAt: c.cachedAtMillis,
          updatedAt: c.cachedAtMillis,
        }));

  const suspendedAuthorIds = new Set(
    profiles.filter((p) => p.suspended).map((p) => p.userId),
  );
  const publicSourcePosts = sourcePosts.filter((p) => {
    if (p.visibility !== 'public') return false;
    if (suspendedAuthorIds.has(p.authorId)) return false;
    return true;
  });

  const ranked = rankForYouPosts({
    posts: publicSourcePosts,
    profiles,
    currentUserId,
    userInterests,
    followedUids,
    likedPostIds,
    blockedUids,
    notInterestedPostIds,
    preferredLanguage,
  });
  const reasonByPostId = new Map(ranked.map((r) => [r.post.id, r.reason]));

  const unblocked = publicSourcePosts.filter(
    (p) => !blockedUids.includes(p.authorId) && !notInterestedPostIds.includes(p.id),
  );
  const filteredPosts =
    feedTab === 'foryou'
      ? ranked.map((r) => r.post)
      : feedTab === 'following'
        ? unblocked.filter(
            (p) => followedUids.includes(p.authorId) || p.authorId === currentUserId,
          )
        : feedTab === 'friends'
          ? unblocked.filter(
              (p) =>
                p.authorId === currentUserId ||
                (followedUids.includes(p.authorId) &&
                  (profiles.find((u) => u.userId === p.authorId)?.verified ?? false)),
            )
          : unblocked;

  // An empty Following/Friends result must stay empty; never fall back to For You content.
  const rawDisplayPosts = filteredPosts;
  const displayPosts =
    pinnedTopPostId && feedTab === 'foryou'
      ? (() => {
          const pinned = rawDisplayPosts.find((p) => p.id === pinnedTopPostId);
          if (!pinned) return rawDisplayPosts;
          return [pinned, ...rawDisplayPosts.filter((p) => p.id !== pinnedTopPostId)];
        })()
      : rawDisplayPosts;
  const savedSet = new Set(
    cachedOfflinePosts.filter((p) => p.savedOffline).map((p) => p.postId),
  );
  const activeLive = liveStreams.find((s) => s.status === 'LIVE');
  const displayPostsKey = displayPosts.map((post) => post.id).join('|');

  useEffect(() => {
    if (!resetSignal) return;
    setFeedTab('foryou');
    setActiveSlideIndex(0);
    scrollerRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, [resetSignal]);

  useEffect(() => {
    setActiveSlideIndex(0);
    scrollerRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, [feedTab]);

  useEffect(() => {
    const root = scrollerRef.current;
    if (!root || displayPosts.length === 0) return;
    if (typeof IntersectionObserver === 'undefined') return;
    const slides = root.querySelectorAll<HTMLElement>('[data-slide-index]');
    const observer = new IntersectionObserver(
      (entries) => {
        let bestIdx: number | null = null;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= bestRatio) {
            const raw = entry.target.getAttribute('data-slide-index');
            const parsed = raw ? Number(raw) : NaN;
            if (!Number.isNaN(parsed)) {
              bestRatio = entry.intersectionRatio;
              bestIdx = parsed;
            }
          }
        }
        if (bestIdx !== null && bestRatio >= 0.5) {
          setActiveSlideIndex(bestIdx);
        }
      },
      { root, threshold: [0.5, 0.75] },
    );
    slides.forEach((s) => observer.observe(s));
    return () => observer.disconnect();
  }, [displayPostsKey, feedTab]);

  const handleMediaTap = (postId: string) => {
    if (tapTimeoutRef.current && tapTargetPostRef.current === postId) {
      clearTimeout(tapTimeoutRef.current);
      tapTimeoutRef.current = null;
      tapTargetPostRef.current = null;
      if (!likedPostIds.includes(postId)) onLikePost(postId);
      setHeartAnimationPostId(postId);
      if (heartTimeoutRef.current) clearTimeout(heartTimeoutRef.current);
      heartTimeoutRef.current = setTimeout(() => {
        setHeartAnimationPostId(null);
        heartTimeoutRef.current = null;
      }, 700);
      return;
    }

    if (tapTimeoutRef.current) {
      clearTimeout(tapTimeoutRef.current);
      tapTimeoutRef.current = null;
      tapTargetPostRef.current = null;
    }

    tapTargetPostRef.current = postId;
    tapTimeoutRef.current = setTimeout(() => {
      setPausedPostIds((prev) => ({ ...prev, [postId]: !prev[postId] }));
      tapTimeoutRef.current = null;
      tapTargetPostRef.current = null;
    }, 260);
  };

  useEffect(() => () => {
    if (tapTimeoutRef.current) clearTimeout(tapTimeoutRef.current);
    if (heartTimeoutRef.current) clearTimeout(heartTimeoutRef.current);
  }, []);

  return (
    <div className="relative h-full min-h-0 w-full overflow-hidden bg-black text-white select-none">
      {/* Top Floating TikTok Overlay Header (safe-area below selfie camera/notch; pointer-events pass through except buttons) */}
      <div className="tu-safe-top-bar pointer-events-none fixed inset-x-0 top-0 z-20 bg-gradient-to-b from-black/85 via-black/40 to-transparent pb-5 min-[601px]:absolute">
        <div className="tu-feed-overlay-frame">
          <div className="flex items-center justify-between gap-2">
            {/* Compact Brand Logo + Wordmark (never overlaps tab row) */}
            <div className="flex items-center gap-2 min-w-0">
              <img
                src="/pwa-192x192.png"
                alt="Talent Unbound"
                draggable={false}
                className="shrink-0 rounded-lg object-contain border border-[#ff2aa3]/55 bg-black"
                style={{ width: 'clamp(36px, 9vw, 44px)', height: 'clamp(36px, 9vw, 44px)' }}
              />
              <div className="tu-landscape-row-brand flex flex-col leading-[0.98] min-w-0">
                <span className="font-display font-extrabold tracking-tight tu-gradient-text truncate" style={{ fontSize: 'clamp(14px, 3.8vw, 17px)' }}>
                  Talent
                </span>
                <span className="font-display font-extrabold tracking-tight text-white truncate" style={{ fontSize: 'clamp(14px, 3.8vw, 17px)' }}>
                  Unbound
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onOpenDiscover}
                className="pointer-events-auto flex min-h-[48px] min-w-[48px] items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-sm transition duration-200 hover:bg-white/15 cursor-pointer"
                aria-label="Search"
              >
                <Search className="h-5 w-5" />
              </button>

              <button
                type="button"
                onClick={onOpenNotifications}
                className="pointer-events-auto relative flex min-h-[48px] min-w-[48px] items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-sm transition duration-200 hover:bg-white/15 cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="h-5 w-5" />
                {unreadNotifsCount + unreadMessagesCount > 0 && (
                  <span className="absolute right-1.5 top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#ec008c] px-1 text-[9px] font-bold text-white tabular-nums">
                    {Math.min(99, unreadNotifsCount + unreadMessagesCount)}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={onOpenMessages}
                className="pointer-events-auto relative flex min-h-[48px] min-w-[48px] items-center justify-center rounded-full bg-black/40 text-white/90 backdrop-blur-sm transition duration-200 hover:bg-white/15 cursor-pointer"
                aria-label="Messages"
              >
                <MessageCircle className="h-5 w-5" />
                {unreadMessagesCount > 0 && (
                  <span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-[#ec008c]" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setIsMuted((m) => !m)}
                className="pointer-events-auto flex min-h-[48px] min-w-[48px] items-center justify-center rounded-full bg-black/40 text-white/90 backdrop-blur-sm transition duration-200 hover:bg-white/15 cursor-pointer"
                aria-label={isMuted ? 'Unmute video' : 'Mute video'}
              >
                {isMuted ? (
                  <VolumeX className="h-5 w-5" />
                ) : (
                  <Volume2 className="h-5 w-5" />
                )}
              </button>
            </div>
          </div>

          {/* Second Row: For You | Following/Unafuata | Friends | LIVE — one equal-spaced row, never overlapped */}
          <div className="mt-1 grid grid-cols-4 items-center gap-1">
            {(
              [
                { id: 'foryou', label: 'For You' },
                { id: 'following', label: strings.following },
                { id: 'friends', label: 'Friends' },
                { id: 'global', label: 'LIVE' },
              ] as const
            ).map((tab) => {
              const active = feedTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    if (tab.id === 'global') {
                      if (activeLive) {
                        onOpenLiveRoom(activeLive.id);
                      } else {
                        onOpenDiscover();
                      }
                      return;
                    }
                    setFeedTab(tab.id);
                  }}
                  className={`pointer-events-auto relative flex min-h-[48px] w-full items-center justify-center whitespace-nowrap px-1 font-bold transition duration-200 cursor-pointer ${
                    active ? 'text-white' : 'text-white/70 hover:text-white'
                  }`}
                  style={{ fontSize: 'var(--tu-text-sm)', textShadow: '0 1px 6px rgba(0,0,0,0.85)' }}
                >
                  <span className="inline-flex items-center gap-1 truncate">
                    {tab.id === 'global' && activeLive && (
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#ec008c] animate-pulse" />
                    )}
                    {tab.label}
                  </span>
                  {active && (
                    <span className="absolute inset-x-3 bottom-1.5 h-[2.5px] rounded-full bg-[#ec008c]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Vertical Full-Screen Snap Feed */}
      <div
        ref={scrollerRef}
        className="tu-feed-scroller no-scrollbar"
        onScroll={(event) => {
          const node = event.currentTarget;
          const pageHeight = Math.max(1, node.clientHeight);
          const nextIndex = Math.max(
            0,
            Math.min(displayPosts.length - 1, Math.round(node.scrollTop / pageHeight)),
          );
          setActiveSlideIndex((current) => current === nextIndex ? current : nextIndex);
        }}
      >
        {displayPosts.length === 0 ? (
          <div className="flex h-full min-h-full w-full flex-[0_0_100%] flex-col items-center justify-center px-6 pt-24 pb-[calc(var(--tu-nav-total)+24px)] text-center">
            <div className="mb-4 h-20 w-20 overflow-hidden rounded-[22px] border border-[#ff2aa3]/55 bg-black p-0.5 tu-glow-icon">
              <img
                src="/pwa-192x192.png"
                alt="Talent Unbound"
                className="h-full w-full rounded-[18px] object-cover"
              />
            </div>
            {feedLoading ? (
              <>
                <Loader2 className="mb-2 h-6 w-6 animate-spin text-[#ec008c]" />
                <p className="font-display text-lg font-extrabold text-white">
                  {preferredLanguage === 'sw' ? 'Inapakia video...' : 'Loading feed...'}
                </p>
              </>
            ) : feedError && feedTab === 'foryou' ? (
              <>
                <p className="font-display text-xl font-extrabold text-white">
                  {preferredLanguage === 'sw' ? 'Feed haijafunguka' : 'Could not load feed'}
                </p>
                <p className="mt-1.5 max-w-[300px] text-xs leading-relaxed text-[#fecdd3]">
                  {feedError}
                </p>
                {onRetryFeed && (
                  <button
                    type="button"
                    onClick={onRetryFeed}
                    className="mt-5 h-11 w-full max-w-[220px] rounded-2xl bg-[#ec008c] font-display text-sm font-bold text-white tu-glow-pink cursor-pointer"
                  >
                    {preferredLanguage === 'sw' ? 'Jaribu Tena' : 'Retry'}
                  </button>
                )}
              </>
            ) : (
              <>
                <p className="font-display text-xl font-extrabold text-white">
                  {feedTab === 'following'
                    ? preferredLanguage === 'sw' ? 'Bado hujafuata creator' : 'No videos from creators you follow yet'
                    : feedTab === 'friends'
                      ? preferredLanguage === 'sw' ? 'Hakuna video za marafiki bado' : 'No friends videos yet'
                      : preferredLanguage === 'sw' ? 'Hakuna video bado' : 'No videos yet'}
                </p>
                <p className="mt-1.5 max-w-[280px] text-xs leading-relaxed text-[#a89bb8]">
                  {feedTab === 'following'
                    ? preferredLanguage === 'sw'
                      ? 'Video kutoka kwa creators unaowafuata zitaonekana hapa.'
                      : 'Videos from creators you follow will appear here.'
                    : feedTab === 'friends'
                      ? preferredLanguage === 'sw'
                        ? 'Video za marafiki zako zitaonekana hapa.'
                        : 'Videos from your friends will appear here.'
                      : isGuest
                        ? preferredLanguage === 'sw'
                          ? 'Unda akaunti yako halisi na uwe wa kwanza kuchapisha video kwenye Talent Unbound.'
                          : 'Create your real account and be the first to publish on Talent Unbound.'
                        : preferredLanguage === 'sw'
                          ? 'Bonyeza kitufe cha + hapa chini kuchapisha video yako ya kwanza.'
                          : 'Tap the + button below to publish your first video.'}
                </p>
                <div className="mt-5 flex w-full max-w-[260px] flex-col gap-2.5">
                  {isGuest && onOpenAuth ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onOpenAuth('signup')}
                        className="h-11 w-full rounded-2xl bg-[#ec008c] font-display text-sm font-bold text-white tu-glow-pink cursor-pointer"
                      >
                        {preferredLanguage === 'sw' ? 'Unda Akaunti' : 'Create Account'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenAuth('login')}
                        className="h-10 w-full rounded-2xl border border-[#a855f7]/35 bg-[#160d24] font-display text-xs font-semibold text-white cursor-pointer"
                      >
                        {preferredLanguage === 'sw' ? 'Ingia' : 'Log In'}
                      </button>
                    </>
                  ) : (
                    <>
                      {onOpenCreatePost && (
                        <button
                          type="button"
                          onClick={onOpenCreatePost}
                          className="h-11 w-full rounded-2xl bg-[#ec008c] font-display text-sm font-bold text-white tu-glow-pink cursor-pointer"
                        >
                          {preferredLanguage === 'sw' ? 'Chapisha Video ya Kwanza' : 'Post First Video'}
                        </button>
                      )}
                      {onRetryFeed && (
                        <button
                          type="button"
                          onClick={onRetryFeed}
                          className="h-10 w-full rounded-2xl border border-[#a855f7]/35 bg-[#160d24] font-display text-xs font-semibold text-white cursor-pointer"
                        >
                          {preferredLanguage === 'sw' ? 'Onyesha upya' : 'Refresh Feed'}
                        </button>
                      )}
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        ) : (
          displayPosts.map((post, idx) => {
            const author = profiles.find((p) => p.userId === post.authorId);
            const isLiked = likedPostIds.includes(post.id);
            const isFollowed = followedUids.includes(post.authorId);
            const isSaved = savedSet.has(post.id);
            const isSlideActive = idx === activeSlideIndex;
            const slidePreload: 'none' | 'metadata' | 'auto' =
              idx === activeSlideIndex || idx === activeSlideIndex + 1
                ? 'auto'
                : 'none';
            // Keep only the active slide and its immediate neighbours mounted.
            // This preloads the next video and releases distant media players.
            const shouldMountMedia = Math.abs(idx - activeSlideIndex) <= 1;
            const hashtags =
              post.hashtags && post.hashtags.length > 0
                ? post.hashtags
                : ['#TalentUnbound', `#${post.category}`];

            return (
              <section
                key={post.id}
                data-slide-index={idx}
                className="tu-feed-slide bg-black"
              >
                {/* Full-Bleed Media (tap to pause/resume; 9:16 centered with blurred sides on wide screens) */}
                <button
                  type="button"
                  onClick={() => handleMediaTap(post.id)}
                  className="relative block h-full w-full cursor-pointer text-left"
                  aria-label={pausedPostIds[post.id] ? 'Resume video' : 'Pause video'}
                >
                  {shouldMountMedia ? (
                    <PostMediaGraphic
                      mediaUrl={post.mediaUrl}
                      mediaKey={post.mediaKey ?? null}
                      thumbnailKey={post.thumbnailKey ?? null}
                      accessToken={supabaseAccessToken}
                      localDrawableKey={post.localDrawableKey}
                      alt={post.caption}
                      mediaType={post.mediaType}
                      muted={isMuted}
                      paused={Boolean(pausedPostIds[post.id])}
                      isActive={isSlideActive}
                      preload={slidePreload}
                      ambientBackdrop
                      className="h-full w-full object-cover object-center"
                    />
                  ) : (
                    <span className="block h-full w-full bg-black" aria-hidden="true" />
                  )}
                  {heartAnimationPostId === post.id && (
                    <span className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
                      <Heart className="h-24 w-24 animate-tu-heart-pop fill-[#ec008c] text-[#ec008c] drop-shadow-lg" />
                    </span>
                  )}
                  {pausedPostIds[post.id] && (
                    <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20">
                      <span className="flex h-16 w-16 items-center justify-center rounded-full bg-black/55 backdrop-blur-sm border border-white/20">
                        <Play className="h-7 w-7 fill-white text-white ml-0.5" />
                      </span>
                    </span>
                  )}
                </button>

                {/* Bottom Gradient Legibility Scrim + Tablet 480px overlay alignment frame */}
                <div className="pointer-events-none absolute inset-0">
                  <div className="tu-feed-overlay-frame relative h-full w-full">
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[50%] bg-gradient-to-t from-black/95 via-black/45 to-transparent" />

                    {/* Right Vertical TikTok Action Rail (min 48x48 touch targets) */}
                    <div className="tu-feed-rail pointer-events-auto">
                      {/* Creator Avatar + Pink Follow Badge */}
                      <div className="relative mb-1">
                        <button
                          type="button"
                          onClick={() => onViewCreatorProfile(post.authorId)}
                          className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-full border-2 border-[#ec008c] p-[1px] tu-glow-pink cursor-pointer"
                        >
                          <CreatorAvatar
                            name={post.authorName}
                            avatarUrl={post.authorAvatar || author?.avatarUrl}
                            size={44}
                          />
                        </button>
                        {post.authorId !== currentUserId && !isFollowed && (
                          <button
                            type="button"
                            onClick={() => onFollowCreator(post.authorId)}
                            className="absolute -bottom-2.5 left-1/2 flex h-6 w-6 -translate-x-1/2 items-center justify-center rounded-full bg-[#ec008c] text-white shadow-lg cursor-pointer"
                            aria-label={strings.follow}
                          >
                            <Plus className="h-3.5 w-3.5 stroke-[3]" />
                          </button>
                        )}
                      </div>

                      {/* Like */}
                      <button
                        type="button"
                        onClick={() => onLikePost(post.id)}
                        className="flex min-h-[48px] min-w-[48px] flex-col items-center justify-center gap-0.5 cursor-pointer group"
                        aria-label={strings.likesLabel}
                      >
                        <Heart
                          style={{ width: 'var(--tu-icon-size)', height: 'var(--tu-icon-size)' }}
                          className={`drop-shadow-lg transition duration-200 group-active:scale-125 ${
                            isLiked
                              ? 'fill-[#ec008c] text-[#ec008c]'
                              : 'fill-white/95 text-white'
                          }`}
                        />
                        <span className="font-bold text-white drop-shadow tabular-nums" style={{ fontSize: 'var(--tu-text-sm)' }}>
                          {formatCompactCount(post.likesCount)}
                        </span>
                      </button>

                      {/* Comment */}
                      <button
                        type="button"
                        onClick={() => setCommentPostId(post.id)}
                        className="flex min-h-[48px] min-w-[48px] flex-col items-center justify-center gap-0.5 cursor-pointer"
                        aria-label={strings.commentsLabel}
                      >
                        <MessageCircle
                          style={{ width: 'var(--tu-icon-size)', height: 'var(--tu-icon-size)' }}
                          className="fill-white/95 text-white drop-shadow-lg"
                        />
                        <span className="font-bold text-white drop-shadow tabular-nums" style={{ fontSize: 'var(--tu-text-sm)' }}>
                          {formatCompactCount(post.commentsCount)}
                        </span>
                      </button>

                      {/* Share */}
                      <button
                        type="button"
                        disabled={sharingPostId === post.id}
                        onClick={() => {
                          if (sharingPostId) return;
                          setSharingPostId(post.id);
                          Promise.resolve(onSharePost(post)).finally(() => {
                            setTimeout(() => setSharingPostId(null), 350);
                          });
                        }}
                        className="flex min-h-[48px] min-w-[48px] flex-col items-center justify-center gap-0.5 cursor-pointer disabled:opacity-70"
                        aria-label={strings.shareLabel}
                      >
                        {sharingPostId === post.id ? (
                          <Loader2
                            style={{ width: 'clamp(22px, 6.2vw, 28px)', height: 'clamp(22px, 6.2vw, 28px)' }}
                            className="animate-spin text-[#ff79c6] drop-shadow-lg"
                          />
                        ) : (
                          <Share2
                            style={{ width: 'clamp(22px, 6.2vw, 28px)', height: 'clamp(22px, 6.2vw, 28px)' }}
                            className="text-white drop-shadow-lg"
                          />
                        )}
                        <span className="font-bold text-white drop-shadow tabular-nums" style={{ fontSize: 'var(--tu-text-sm)' }}>
                          {formatCompactCount(post.sharesCount)}
                        </span>
                      </button>

                      {/* Send a creator gift using server-authoritative TU Coins */}
                      {post.mediaType === 'VIDEO' && (
                        <button type="button" disabled={!isOnline}
                          onClick={() => setGiftPostId(post.id)}
                          className="flex min-h-[48px] min-w-[48px] flex-col items-center justify-center gap-0.5 cursor-pointer disabled:opacity-40"
                          aria-label="Send a gift">
                          <Gift style={{ width: 'clamp(22px, 6.2vw, 28px)', height: 'clamp(22px, 6.2vw, 28px)' }} className="text-[#ff79c6] drop-shadow-lg" />
                          <span className="font-bold text-white drop-shadow" style={{ fontSize: 'var(--tu-text-sm)' }}>Gift</span>
                        </button>
                      )}

                      {/* Save Offline / Bookmark */}
                      <button
                        type="button"
                        onClick={() => onSaveOffline(post)}
                        className="flex min-h-[48px] min-w-[48px] flex-col items-center justify-center cursor-pointer"
                        aria-label={strings.saveOffline}
                      >
                        <Bookmark
                          style={{ width: 'clamp(22px, 6.2vw, 28px)', height: 'clamp(22px, 6.2vw, 28px)' }}
                          className={`drop-shadow-lg ${
                            isSaved
                              ? 'fill-[#ec008c] text-[#ec008c]'
                              : 'text-white'
                          }`}
                        />
                      </button>

                      {/* Report */}
                      <button
                        type="button"
                        onClick={() => setReportPostId(post.id)}
                        className="flex min-h-[48px] min-w-[48px] items-center justify-center cursor-pointer"
                        aria-label={strings.reportContent}
                      >
                        <span className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/55 p-1.5 text-white/90 shadow-lg backdrop-blur-sm transition hover:border-[#f43f5e]/60 hover:text-[#fda4af]">
                          <Flag className="h-4 w-4" />
                        </span>
                      </button>

                      {/* Spinning Orbit Disc */}
                      <button
                        type="button"
                        onClick={() => onViewCreatorProfile(post.authorId)}
                        className="flex min-h-[48px] min-w-[48px] items-center justify-center cursor-pointer"
                        aria-label="Sound"
                      >
                        <span className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-white/40 bg-black overflow-hidden animate-tu-spin">
                          <img
                            src={OFFICIAL_APP_ICON}
                            alt="Sound"
                            draggable={false}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        </span>
                      </button>
                    </div>

                    {/* Bottom-Left Creator Info, Caption, Hashtags & Sound */}
                    <div className="tu-feed-caption-box pointer-events-auto space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {post.sponsored && (
                          <span className="inline-block rounded-full bg-[#ec008c]/85 px-2.5 py-0.5 text-[10px] font-bold text-white">
                            {strings.sponsoredLabel}
                          </span>
                        )}
                        {feedTab === 'foryou' && reasonByPostId.get(post.id) && (
                          <span className="inline-block rounded-full bg-black/50 border border-white/15 px-2 py-0.5 text-[10px] font-semibold text-white/85 backdrop-blur-sm">
                            {reasonByPostId.get(post.id)}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onViewCreatorProfile(post.authorId)}
                        className="flex min-h-[32px] items-center text-left cursor-pointer"
                      >
                        <span
                          className="font-display font-extrabold text-white drop-shadow truncate"
                          style={{ fontSize: 'var(--tu-text-username)' }}
                        >
                          {post.authorHandle}
                        </span>
                        <CreatorBadgesRow
                          verified={Boolean(author?.verified)}
                          monetized={false}
                          hideMonetized
                        />
                      </button>
                      <p
                        className="leading-snug text-white/95 drop-shadow line-clamp-2 overflow-hidden text-ellipsis"
                        style={{ fontSize: 'var(--tu-text-body)' }}
                      >
                        {post.caption}
                      </p>
                      <p
                        className="font-semibold text-[#d8b4fe] drop-shadow truncate"
                        style={{ fontSize: 'var(--tu-text-sm)' }}
                      >
                        {hashtags.join(' ')}
                      </p>
                      <div
                        className="flex items-center gap-1.5 pt-0.5 font-medium text-white/90"
                        style={{ fontSize: 'var(--tu-text-sm)' }}
                      >
                        <Music2 className="h-3.5 w-3.5 shrink-0 text-[#ff79c6]" />
                        <span className="truncate">
                          {post.soundTitle || 'Original Sound - Talent Unbound'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            );
          })
        )}
      </div>

      {/* Comments Drawer Sheet (max-height 85dvh, drag handle, swipe down to close) */}
      {commentPostId && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setCommentPostId(null);
              setSheetDragY(0);
            }
          }}
        >
          <div
            className="tu-modal-sheet w-full max-w-[480px] border border-[#a855f7]/30 bg-[#0e0717] px-4 pt-2 text-white shadow-2xl transition-transform duration-200"
            style={{
              transform: sheetDragY > 0 ? `translateY(${sheetDragY}px)` : undefined,
              paddingLeft: 'max(16px, env(safe-area-inset-left, 0px))',
              paddingRight: 'max(16px, env(safe-area-inset-right, 0px))',
            }}
          >
            {/* Drag Handle (swipe down to close) */}
            <div
              className="flex shrink-0 cursor-grab justify-center py-2"
              onTouchStart={(e) => {
                sheetDragStartRef.current = e.touches[0]?.clientY ?? null;
              }}
              onTouchMove={(e) => {
                if (sheetDragStartRef.current === null) return;
                const delta = (e.touches[0]?.clientY ?? 0) - sheetDragStartRef.current;
                if (delta > 0) setSheetDragY(delta);
              }}
              onTouchEnd={() => {
                if (sheetDragY > 90) {
                  setCommentPostId(null);
                }
                setSheetDragY(0);
                sheetDragStartRef.current = null;
              }}
            >
              <span className="h-1.5 w-12 rounded-full bg-white/30" />
            </div>
            <div className="flex shrink-0 items-center justify-between pb-3 border-b border-white/10">
              <h3 className="font-display font-bold" style={{ fontSize: 'var(--tu-text-username)' }}>
                {strings.commentsLabel} (
                {(commentsByPost[commentPostId] ?? []).length})
              </h3>
              <button
                type="button"
                onClick={() => setCommentPostId(null)}
                className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
                aria-label="Close comments"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="my-3 flex-1 min-h-0 space-y-2.5 overflow-y-auto overscroll-y-contain pr-1">
              {(commentsByPost[commentPostId] ?? []).length === 0 ? (
                <p className="py-6 text-center text-xs text-[#a89bb8]">
                  No comments yet. Be the first!
                </p>
              ) : (
                [...(commentsByPost[commentPostId] ?? [])]
                  .sort((a, b) => {
                    const pinnedId = pinnedCommentByPost[commentPostId];
                    if (a.id === pinnedId) return -1;
                    if (b.id === pinnedId) return 1;
                    return 0;
                  })
                  .map((cmt) => {
                    const myRole = profiles.find((p) => p.userId === currentUserId)?.role;
                    const targetPost = posts.find((p) => p.id === commentPostId);
                    const allowDelCmt = canDeleteComment(
                      currentUserId,
                      myRole,
                      cmt.authorId,
                      targetPost?.authorId,
                    );
                    const isPinned = pinnedCommentByPost[commentPostId] === cmt.id;
                    const isCmtLiked = likedCommentIds.includes(cmt.id);
                    const isPostAuthor = targetPost?.authorId === currentUserId;
                    return (
                      <div
                        key={cmt.id}
                        className={`flex items-start justify-between gap-2 rounded-2xl px-3.5 py-2.5 border ${
                          isPinned
                            ? 'bg-[#2a1040] border-[#ec008c]/45'
                            : 'bg-[#1a0f2a] border-[#a855f7]/15'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <p className="text-xs font-bold text-[#ff79c6]">
                              {cmt.authorName}
                            </p>
                            {isPinned && (
                              <span className="inline-flex items-center gap-0.5 text-[9px] font-bold text-[#fde68a]">
                                <Pin className="h-2.5 w-2.5" /> Pinned
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-sm text-white/95">{cmt.text}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-0.5">
                          {onToggleCommentLike && (
                            <button
                              type="button"
                              onClick={() => onToggleCommentLike(cmt.id)}
                              className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg hover:bg-white/10 cursor-pointer"
                              aria-label="Like comment"
                            >
                              <Heart
                                className={`h-3.5 w-3.5 ${
                                  isCmtLiked
                                    ? 'fill-[#ec008c] text-[#ec008c]'
                                    : 'text-[#a89bb8]'
                                }`}
                              />
                            </button>
                          )}
                          {!isGuest && isPostAuthor && onTogglePinComment && (
                            <button
                              type="button"
                              onClick={() => onTogglePinComment(commentPostId, cmt.id)}
                              className={`flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg hover:bg-white/10 cursor-pointer ${
                                isPinned ? 'text-[#fde68a]' : 'text-[#a89bb8]'
                              }`}
                              aria-label="Pin comment"
                            >
                              <Pin className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {!isGuest && allowDelCmt && (
                            <button
                              type="button"
                              onClick={() => onDeleteComment(commentPostId, cmt.id)}
                              className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-[#fda4af] hover:bg-[#f43f5e]/20 cursor-pointer"
                              aria-label="Delete comment"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2 pt-2">
              <input
                value={commentDraft}
                onChange={(e) => setCommentDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && commentDraft.trim()) {
                    onAddComment(commentPostId, commentDraft);
                    setCommentDraft('');
                  }
                }}
                placeholder={strings.sendMessageHint}
                className="min-h-[48px] flex-1 rounded-full border border-[#a855f7]/30 bg-[#180e26] px-4 py-2.5 text-base text-white outline-none focus:border-[#ec008c]"
              />
              <button
                type="button"
                disabled={!commentDraft.trim()}
                onClick={() => {
                  onAddComment(commentPostId, commentDraft);
                  setCommentDraft('');
                }}
                className="flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-full bg-[#ec008c] text-white disabled:opacity-40 cursor-pointer"
                aria-label="Send comment"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Video creator gift sheet */}
      {giftPostId && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/75 sm:items-center sm:p-4">
          <div className="tu-modal-sheet w-full max-w-sm space-y-3 rounded-t-3xl border border-[#a855f7]/30 bg-[#12091e] p-5 text-white sm:rounded-3xl">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-extrabold">Support this creator</h3>
                <p className="text-[10px] text-[#a89bb8]">Gift costs are charged from your TU Coin wallet.</p>
              </div>
              <button type="button" onClick={() => setGiftPostId(null)} className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10"><X className="h-4 w-4" /></button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {GIFT_CATALOG.map((gift) => (
                <button key={gift.id} type="button"
                  onClick={() => {
                    const target = posts.find((item) => item.id === giftPostId);
                    if (target) onSendVideoGift(target, gift);
                    setGiftPostId(null);
                  }}
                  className="flex min-h-24 flex-col items-center justify-center gap-1 rounded-2xl border border-[#a855f7]/25 bg-[#1b0f2c] p-2 hover:border-[#ec008c]">
                  <span className="text-2xl">{gift.emoji}</span>
                  <span className="text-[10px] font-bold">{gift.name}</span>
                  <span className="text-[10px] font-semibold text-[#ff79c6]">{Math.round(gift.priceUsd * 100).toLocaleString()} coins</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Report / Block Sheet */}
      {reportPostId && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center sm:p-4">
          <div className="tu-modal-sheet w-full max-w-sm space-y-3 border border-[#a855f7]/30 bg-[#12091e] p-5 text-white sm:rounded-3xl overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 font-display text-lg font-bold">
                <Flag className="h-5 w-5 text-[#ec008c]" />
                {strings.reportContent}
              </h3>
              <button
                type="button"
                onClick={() => setReportPostId(null)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#ec008c]"
            />
            {onNotInterested && (
              <button
                type="button"
                onClick={() => {
                  onNotInterested(reportPostId);
                  setReportPostId(null);
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 py-2.5 text-xs font-semibold text-white/90 hover:bg-white/10 cursor-pointer"
              >
                <EyeOff className="h-3.5 w-3.5 text-[#c084fc]" />
                <span>Not Interested (tune For You)</span>
              </button>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  const post = posts.find((p) => p.id === reportPostId);
                  if (post && post.authorId !== currentUserId) {
                    onBlockUser(post.authorId);
                  }
                  setReportPostId(null);
                }}
                className="flex-1 rounded-xl border border-[#a855f7]/30 py-2.5 text-xs font-semibold text-[#ff79c6] hover:bg-white/5 cursor-pointer"
              >
                {strings.blockUser}
              </button>
              <button
                type="button"
                onClick={() => {
                  onReportPost(reportPostId, reportReason);
                  setReportPostId(null);
                }}
                className="flex-1 rounded-xl bg-[#ec008c] py-2.5 text-xs font-bold text-white cursor-pointer"
              >
                Submit
              </button>
            </div>
            {(() => {
              const target = posts.find((p) => p.id === reportPostId);
              const myRole = profiles.find((p) => p.userId === currentUserId)?.role;
              if (!isGuest && target && canDeletePost(currentUserId, myRole, target.authorId)) {
                return (
                  <button
                    type="button"
                    onClick={() => {
                      onDeletePost(target.id);
                      setReportPostId(null);
                    }}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#e11d48] py-2.5 text-xs font-bold text-white cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete Post Permanently</span>
                  </button>
                );
              }
              return null;
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
