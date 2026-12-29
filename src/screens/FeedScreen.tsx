import {
  Bell,
  Bookmark,
  EyeOff,
  Flag,
  Gift,
  Heart,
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
import { useEffect, useMemo, useState } from 'react';
import {
  CreatorAvatar,
  CreatorBadgesRow,
  PostMediaGraphic,
} from '../components/MediaHelpers';
import { SponsoredAdCard } from '../components/SponsoredAdCard';
import type { AppStrings } from '../i18n/appStrings';
import {
  OFFICIAL_APP_ICON,
  type AppLanguage,
  type CachedPostEntity,
  type LiveStream,
  type PostComment,
  type PublicProfile,
  type SocialPost,
} from '../types/talent';
import { VideoGiftModal } from '../components/VideoGiftModal';
import type {
  VideoGiftCatalogItem,
} from '../types/talent';
import { evaluateGiftEligibility } from '../utils/videoGiftsUtils';
import {
  DEFAULT_GLOBAL_AD_CONFIG,
  buildFeedWithAdSlots,
  fetchGlobalAdDecision,
  readLocalAdConsentPreference,
  type GlobalAdConfig,
  type SponsoredAdCreative,
} from '../utils/globalAdsEngine';
import { rankForYouPosts } from '../utils/recommendationEngine';
import { formatCompactCount } from '../utils/securityUtils';
import { canDeleteComment, canDeletePost } from '../utils/securityPolicy';

interface FeedScreenProps {
  strings: AppStrings;
  currentUserId: string;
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
  giftCatalog?: VideoGiftCatalogItem[];
  authAccessToken?: string | null;
}

export function FeedScreen({
  strings,
  currentUserId,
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
  giftCatalog = [],
  authAccessToken = null,
}: FeedScreenProps) {
  const [feedTab, setFeedTab] = useState<'foryou' | 'following' | 'friends' | 'global'>('foryou');
  const [commentPostId, setCommentPostId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState('');
  const [reportPostId, setReportPostId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('Inappropriate content');
  const [isMuted, setIsMuted] = useState(true);
  const [pausedPostIds, setPausedPostIds] = useState<Record<string, boolean>>({});
  const [giftTargetPostId, setGiftTargetPostId] = useState<string | null>(null);
  const [adConfig, setAdConfig] = useState<GlobalAdConfig>(DEFAULT_GLOBAL_AD_CONFIG);
  const [adCreatives, setAdCreatives] = useState<SponsoredAdCreative[]>([]);
  const [hiddenAdIds, setHiddenAdIds] = useState<string[]>([]);
  const personalizedAdConsent = readLocalAdConsentPreference();

  useEffect(() => {
    let active = true;
    void fetchGlobalAdDecision({
      personalizedConsent: personalizedAdConsent,
    }).then((res) => {
      if (!active) return;
      setAdConfig(res.config);
      setAdCreatives(res.creatives);
    });
    return () => {
      active = false;
    };
  }, [personalizedAdConsent]);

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

  const displayPosts = filteredPosts.length > 0 ? filteredPosts : unblocked;
  const feedItems = useMemo(
    () =>
      buildFeedWithAdSlots(
        displayPosts,
        adCreatives,
        {
          viewerCountry: 'ZZ',
          viewerAge: 18,
          personalizedConsent: personalizedAdConsent,
          hiddenCreativeIds: hiddenAdIds,
        },
        adConfig,
      ),
    [displayPosts, adCreatives, personalizedAdConsent, hiddenAdIds, adConfig],
  );
  const savedSet = new Set(
    cachedOfflinePosts.filter((p) => p.savedOffline).map((p) => p.postId),
  );
  const activeLive = liveStreams.find((s) => s.status === 'LIVE');

  return (
    <div className="relative h-full w-full overflow-hidden bg-black text-white">
      {/* Top Floating TikTok Overlay Header */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 bg-gradient-to-b from-black/80 via-black/35 to-transparent px-4 pt-3 pb-5">
        <div className="pointer-events-auto flex items-center justify-between gap-2">
          {/* Stacked Gradient Brand Wordmark + PNG Logo (matching official design) */}
          <div className="flex items-center gap-2 min-w-0">
            <img
              src="/pwa-192x192.png"
              alt="Talent Unbound"
              className="h-8 w-8 rounded-lg object-contain border border-[#ff2aa3]/55 bg-black"
            />
            <div className="flex flex-col leading-[0.95] min-w-0">
              <span className="font-display text-[15px] font-extrabold tracking-tight tu-gradient-text truncate">
                Talent
              </span>
              <span className="font-display text-[15px] font-extrabold tracking-tight text-white truncate">
                Unbound
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Search */}
            <button
              type="button"
              onClick={onOpenDiscover}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-black/40 text-white hover:bg-white/15 cursor-pointer"
              aria-label="Search"
            >
              <Search className="h-5 w-5" />
            </button>

            {/* Notifications Bell with unread badge */}
            <button
              type="button"
              onClick={onOpenNotifications}
              className="relative flex h-9 w-9 items-center justify-center rounded-full bg-black/40 text-white hover:bg-white/15 cursor-pointer"
              aria-label="Notifications"
            >
              <Bell className="h-5 w-5" />
              {unreadNotifsCount + unreadMessagesCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#ec008c] px-1 text-[9px] font-bold text-white tabular-nums">
                  {Math.min(99, unreadNotifsCount + unreadMessagesCount)}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Second Row: For You | Following | Friends | LIVE + Mute */}
        <div className="pointer-events-auto mt-3 flex items-center justify-between">
          <div className="flex items-center gap-4">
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
                  className={`relative pb-1.5 text-sm font-bold transition cursor-pointer ${
                    active ? 'text-white' : 'text-white/65 hover:text-white'
                  }`}
                >
                  <span className="inline-flex items-center gap-1">
                    {tab.id === 'global' && activeLive && (
                      <span className="h-1.5 w-1.5 rounded-full bg-[#ec008c]" />
                    )}
                    {tab.label}
                  </span>
                  {active && (
                    <span className="absolute inset-x-0 bottom-0 h-[2.5px] rounded-full bg-[#ec008c]" />
                  )}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onOpenMessages}
              className="relative flex h-8 w-8 items-center justify-center rounded-full text-white/85 hover:bg-white/15 cursor-pointer"
              aria-label="Messages"
            >
              <MessageCircle className="h-4.5 w-4.5" />
              {unreadMessagesCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#ec008c]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setIsMuted((m) => !m)}
              className="flex h-8 w-8 items-center justify-center rounded-full text-white/90 hover:bg-white/15 cursor-pointer"
              aria-label={isMuted ? 'Unmute video' : 'Mute video'}
            >
              {isMuted ? (
                <VolumeX className="h-4.5 w-4.5" />
              ) : (
                <Volume2 className="h-4.5 w-4.5" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Vertical Full-Screen Snap Feed */}
      <div className="h-full w-full snap-y snap-mandatory overflow-y-auto overscroll-y-contain no-scrollbar">
        {displayPosts.length === 0 ? (
          <div className="flex h-full w-full flex-col items-center justify-center px-6 pb-20 text-center">
            <div className="mb-4 h-20 w-20 overflow-hidden rounded-lg border border-[#ff2aa3]/55 bg-black p-0.5">
              <img
                src="/pwa-192x192.png"
                alt="Talent Unbound"
                className="h-full w-full rounded-[18px] object-cover"
              />
            </div>
            <p className="font-display text-xl font-bold text-white">
              {preferredLanguage === 'sw' ? 'Hakuna video bado' : 'No videos yet'}
            </p>
            <p className="mt-1.5 max-w-[280px] text-xs leading-relaxed text-[#a89bb8]">
              {isGuest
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
                    className="h-11 w-full rounded-2xl bg-[#ec008c] font-display text-sm font-bold text-white cursor-pointer"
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
                onOpenCreatePost && (
                  <button
                    type="button"
                    onClick={onOpenCreatePost}
                    className="h-11 w-full rounded-2xl bg-[#ec008c] font-display text-sm font-bold text-white cursor-pointer"
                  >
                    {preferredLanguage === 'sw' ? 'Chapisha Video ya Kwanza' : 'Post First Video'}
                  </button>
                )
              )}
            </div>
          </div>
        ) : (
          feedItems.map((item) => {
            if (item.kind === 'ad') {
              return (
                <SponsoredAdCard
                  key={item.key}
                  creative={item.creative}
                  consentMode={item.consentMode}
                  sponsoredLabel={strings.sponsoredLabel}
                  isMuted={isMuted}
                  onToggleMute={() => setIsMuted((m) => !m)}
                  onHideAd={(creativeId) =>
                    setHiddenAdIds((prev) => (prev.includes(creativeId) ? prev : [...prev, creativeId]))
                  }
                  onReportAd={(creativeId, reason) => {
                    onReportPost(`ad:${creativeId}`, reason);
                    setHiddenAdIds((prev) => (prev.includes(creativeId) ? prev : [...prev, creativeId]));
                  }}
                />
              );
            }
            const post = item.post;
            const author = profiles.find((p) => p.userId === post.authorId);
            const isLiked = likedPostIds.includes(post.id);
            const isFollowed = followedUids.includes(post.authorId);
            const isSaved = savedSet.has(post.id);
            const hashtags =
              post.hashtags && post.hashtags.length > 0
                ? post.hashtags
                : ['#TalentUnbound', `#${post.category}`];

            return (
              <section
                key={post.id}
                className="relative h-full w-full snap-start snap-always overflow-hidden bg-black"
              >
                {/* Full-Bleed Media (tap to pause/resume) */}
                <button
                  type="button"
                  onClick={() =>
                    setPausedPostIds((prev) => ({
                      ...prev,
                      [post.id]: !prev[post.id],
                    }))
                  }
                  className="block h-full w-full cursor-pointer text-left"
                  aria-label={pausedPostIds[post.id] ? 'Resume video' : 'Pause video'}
                >
                  <PostMediaGraphic
                    mediaUrl={post.mediaUrl}
                    localDrawableKey={post.localDrawableKey}
                    alt={post.caption}
                    mediaType={post.mediaType}
                    muted={isMuted}
                    paused={Boolean(pausedPostIds[post.id])}
                    className="h-full w-full object-cover"
                  />
                  {pausedPostIds[post.id] && (
                    <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20">
                      <span className="flex h-16 w-16 items-center justify-center rounded-full bg-black/55 border border-white/20">
                        <Play className="h-7 w-7 fill-white text-white ml-0.5" />
                      </span>
                    </span>
                  )}
                </button>

                {/* Bottom Gradient Legibility Scrim */}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[48%] bg-gradient-to-t from-black/95 via-black/45 to-transparent" />

                {/* Right Vertical TikTok Action Rail */}
                <div className="absolute right-3 bottom-24 z-10 flex flex-col items-center gap-4">
                  {/* Creator Avatar + Pink Follow Badge */}
                  <div className="relative mb-1">
                    <button
                      type="button"
                      onClick={() => onViewCreatorProfile(post.authorId)}
                      className="block rounded-full border-2 border-[#ec008c] p-[1px] cursor-pointer"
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
                        className="absolute -bottom-2 left-1/2 flex h-5 w-5 -translate-x-1/2 items-center justify-center rounded-full bg-[#ec008c] text-white shadow-lg cursor-pointer"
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
                    className="flex flex-col items-center gap-1 cursor-pointer group"
                    aria-label={strings.likesLabel}
                  >
                    <Heart
                      className={`h-8 w-8 drop-shadow-lg transition group-active:scale-125 ${
                        isLiked
                          ? 'fill-[#ec008c] text-[#ec008c]'
                          : 'fill-white/95 text-white'
                      }`}
                    />
                    <span className="text-[11px] font-bold text-white drop-shadow tabular-nums">
                      {formatCompactCount(post.likesCount)}
                    </span>
                  </button>

                  {/* Comment */}
                  <button
                    type="button"
                    onClick={() => setCommentPostId(post.id)}
                    className="flex flex-col items-center gap-1 cursor-pointer"
                    aria-label={strings.commentsLabel}
                  >
                    <MessageCircle className="h-8 w-8 fill-white/95 text-white drop-shadow-lg" />
                    <span className="text-[11px] font-bold text-white drop-shadow tabular-nums">
                      {formatCompactCount(post.commentsCount)}
                    </span>
                  </button>

                  {/* Share */}
                  <button
                    type="button"
                    onClick={() => onSharePost(post)}
                    className="flex flex-col items-center gap-1 cursor-pointer"
                    aria-label={strings.shareLabel}
                  >
                    <Share2 className="h-7 w-7 text-white drop-shadow-lg" />
                    <span className="text-[11px] font-bold text-white drop-shadow tabular-nums">
                      {formatCompactCount(post.sharesCount)}
                    </span>
                  </button>

                  {/* Send Gift / Support Creator (ONLY visible for eligible creators >= 1,000 genuine followers) */}
                  {author &&
                    author.userId !== currentUserId &&
                    evaluateGiftEligibility(author.followersCount, {
                      suspendedOverride: Boolean(author.suspended),
                    }).eligible && (
                      <button
                        type="button"
                        onClick={() => {
                          if (isGuest && onOpenAuth) {
                            onOpenAuth('login');
                            return;
                          }
                          setGiftTargetPostId(post.id);
                        }}
                        className="flex flex-col items-center gap-1 cursor-pointer"
                        aria-label="Send Gift to Support Creator"
                      >
                        <span className="flex h-10 w-10 items-center justify-center rounded-full border border-[#ec008c] bg-[#180e26] text-[#ec008c]">
                          <Gift className="h-5 w-5" />
                        </span>
                        <span className="text-[10px] font-bold text-white drop-shadow">
                          Gift
                        </span>
                      </button>
                    )}

                  {/* Save Offline / Bookmark */}
                  <button
                    type="button"
                    onClick={() => onSaveOffline(post)}
                    className="flex flex-col items-center gap-1 cursor-pointer"
                    aria-label={strings.saveOffline}
                  >
                    <Bookmark
                      className={`h-7 w-7 drop-shadow-lg ${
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
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-[#ec008c] p-1.5 text-white cursor-pointer"
                    aria-label={strings.reportContent}
                  >
                    <Music2 className="h-4 w-4 animate-tu-spin" />
                  </button>

                  {/* Spinning Orbit Disc */}
                  <button
                    type="button"
                    onClick={() => onViewCreatorProfile(post.authorId)}
                    className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-white/40 bg-black overflow-hidden animate-tu-spin cursor-pointer"
                    aria-label="Sound"
                  >
                    <img
                      src={OFFICIAL_APP_ICON}
                      alt="Sound"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </button>
                </div>

                {/* Bottom-Left Creator Info, Caption, Hashtags & Sound */}
                <div className="absolute bottom-24 left-4 right-20 z-10 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {post.sponsored && (
                      <span className="inline-block rounded-full bg-[#ec008c]/85 px-2.5 py-0.5 text-[10px] font-bold text-white">
                        {strings.sponsoredLabel}
                      </span>
                    )}
                    {feedTab === 'foryou' && reasonByPostId.get(post.id) && (
                      <span className="inline-block rounded-full bg-black/50 border border-white/15 px-2 py-0.5 text-[9px] font-semibold text-white/85">
                        {reasonByPostId.get(post.id)}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onViewCreatorProfile(post.authorId)}
                    className="flex items-center text-left cursor-pointer"
                  >
                    <span className="font-display text-base font-bold text-white drop-shadow">
                      {post.authorHandle}
                    </span>
                    <CreatorBadgesRow
                      verified={Boolean(author?.verified)}
                      monetized={false}
                      hideMonetized
                    />
                  </button>
                  <p className="text-sm leading-snug text-white/95 drop-shadow line-clamp-2">
                    {post.caption}
                  </p>
                  <p className="text-xs font-semibold text-[#d8b4fe] drop-shadow">
                    {hashtags.join(' ')}
                  </p>
                  <div className="flex items-center gap-1.5 pt-0.5 text-xs font-medium text-white/90">
                    <Music2 className="h-3.5 w-3.5 shrink-0 text-[#ff79c6]" />
                    <span className="truncate">
                      {post.soundTitle || 'Original Sound - Talent Unbound'}
                    </span>
                  </div>
                </div>
              </section>
            );
          })
        )}
      </div>

      {/* Comments Drawer Sheet */}
      {commentPostId && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/65-xs">
          <div className="w-full max-w-[480px] rounded-t-2xl border border-[#a855f7]/30 bg-[#0e0717] p-5 text-white">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <h3 className="font-display text-lg font-bold">
                {strings.commentsLabel} (
                {(commentsByPost[commentPostId] ?? []).length})
              </h3>
              <button
                type="button"
                onClick={() => setCommentPostId(null)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="my-3 max-h-[280px] space-y-2.5 overflow-y-auto pr-1">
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
                        <div className="flex shrink-0 items-center gap-1">
                          {onToggleCommentLike && (
                            <button
                              type="button"
                              onClick={() => onToggleCommentLike(cmt.id)}
                              className="rounded-lg p-1.5 hover:bg-white/10 cursor-pointer"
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
                              className={`rounded-lg p-1.5 hover:bg-white/10 cursor-pointer ${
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
                              className="rounded-lg p-1.5 text-[#fda4af] hover:bg-[#f43f5e]/20 cursor-pointer"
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
            <div className="flex items-center gap-2">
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
                className="flex-1 rounded-full border border-[#a855f7]/30 bg-[#180e26] px-4 py-2.5 text-sm text-white outline-none focus:border-[#ec008c]"
              />
              <button
                type="button"
                disabled={!commentDraft.trim()}
                onClick={() => {
                  onAddComment(commentPostId, commentDraft);
                  setCommentDraft('');
                }}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-[#ec008c] text-white disabled:opacity-40 cursor-pointer"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Report / Block Sheet */}
      {reportPostId && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center sm:p-4">
          <div className="w-full max-w-sm space-y-3 rounded-t-2xl border border-[#a855f7]/30 bg-[#12091e] p-5 text-white sm:rounded-xl">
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

      {giftTargetPostId && (() => {
        const targetPost = posts.find((p) => p.id === giftTargetPostId) ?? null;
        const targetRecipient = targetPost
          ? profiles.find((p) => p.userId === targetPost.authorId) ?? null
          : null;
        return (
          <VideoGiftModal
            open={Boolean(targetPost && targetRecipient)}
            post={targetPost}
            recipient={targetRecipient}
            currentUserId={currentUserId}
            authAccessToken={authAccessToken}
            giftCatalog={giftCatalog}
            onClose={() => setGiftTargetPostId(null)}
          />
        );
      })()}
    </div>
  );
}
