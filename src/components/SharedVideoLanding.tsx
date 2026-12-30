import {
  AlertTriangle,
  ArrowLeft,
  Heart,
  Loader2,
  MessageCircle,
  Send,
  Share2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { PostComment, SocialPost } from '../types/talent';
import { formatCompactCount } from '../utils/securityUtils';
import {
  fetchShareableVideo,
  isVideoEligibleForPublicShare,
  recordVideoShareEvent,
} from '../utils/videoSharing';
import { CreatorAvatar, PostMediaGraphic } from './MediaHelpers';

interface SharedVideoLandingProps {
  videoId: string;
  localPosts: ReadonlyArray<SocialPost>;
  comments: ReadonlyArray<PostComment>;
  liked: boolean;
  following: boolean;
  accessToken?: string | null;
  isGuest: boolean;
  onBackToApp: () => void;
  onOpenCreator: (creatorUid: string) => void;
  onLike: (postId: string) => void;
  onFollow: (creatorUid: string) => void;
  onAddComment: (postId: string, text: string) => void;
  onShare: (post: SocialPost) => void;
}

export function SharedVideoLanding({
  videoId,
  localPosts,
  comments,
  liked,
  following,
  accessToken = null,
  isGuest,
  onBackToApp,
  onOpenCreator,
  onLike,
  onFollow,
  onAddComment,
  onShare,
}: SharedVideoLandingProps) {
  const [loading, setLoading] = useState(true);
  const [post, setPost] = useState<SocialPost | null>(null);
  const [errorState, setErrorState] = useState<{
    status: 'not_found' | 'private' | 'unavailable' | 'error';
    message: string;
  } | null>(null);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [commentText, setCommentText] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErrorState(null);

    const localMatch = localPosts.find((p) => p.id === videoId) ?? null;

    void fetchShareableVideo(videoId, accessToken).then((res) => {
      if (!active) return;
      if (res.ok) {
        setPost(res.post);
        setLoading(false);
        void recordVideoShareEvent({
          videoId: res.post.id,
          destination: 'landing_page',
          eventType: 'share_visit',
          accessToken,
          idempotencyKey: `visit_${res.post.id}_${Math.floor(Date.now() / 60_000)}`,
        });
        return;
      }

      // If local store already has a public version (e.g. offline/unconfigured environment), show it safely
      if (localMatch) {
        if (!isVideoEligibleForPublicShare(localMatch)) {
          setPost(null);
          setErrorState({
            status: localMatch.removedByModeration ? 'unavailable' : 'private',
            message: 'This video is private or no longer publicly available.',
          });
        } else {
          setPost(localMatch);
        }
        setLoading(false);
        return;
      }

      setPost(null);
      setErrorState({
        status: res.status,
        message: res.error,
      });
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [videoId, accessToken, localPosts]);

  // Keep live counts synced if the user likes/shares while on this page
  const liveLocal = post ? localPosts.find((p) => p.id === post.id) : null;
  const displayPost = post
    ? {
        ...post,
        likesCount: liveLocal ? liveLocal.likesCount : post.likesCount,
        commentsCount: liveLocal ? liveLocal.commentsCount : post.commentsCount,
        sharesCount: liveLocal ? liveLocal.sharesCount : post.sharesCount,
      }
    : null;

  return (
    <div className="fixed inset-0 z-40 flex h-[100dvh] w-full flex-col bg-black text-white overflow-hidden">
      {/* Safe Top Bar */}
      <header
        className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center justify-between gap-2 px-4 pb-3 bg-gradient-to-b from-black/80 to-transparent"
        style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 10px)' }}
      >
        <button
          type="button"
          onClick={onBackToApp}
          className="pointer-events-auto flex min-h-[42px] items-center gap-1.5 rounded-full border border-white/20 bg-black/55 px-3.5 text-xs font-bold text-white backdrop-blur-md hover:bg-black/80 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Open Talent Unbound</span>
        </button>
      </header>

      {loading ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
          <Loader2 className="h-8 w-8 animate-spin text-[#ec008c]" />
          <p className="text-sm text-[#a89bb8]">Loading shared video...</p>
        </div>
      ) : errorState || !displayPost ? (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <div className="w-full max-w-sm space-y-4 rounded-3xl border border-[#a855f7]/30 bg-[#12091e] p-6">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ec008c]/15 text-[#ff79c6]">
              <AlertTriangle className="h-7 w-7" />
            </span>
            <h1 className="font-display text-lg font-extrabold text-white">
              {errorState?.status === 'private'
                ? 'Private Video'
                : 'Video Unavailable'}
            </h1>
            <p className="text-xs leading-relaxed text-[#b8a9cc]">
              {errorState?.message ??
                'This video may have been deleted, made private, or restricted by moderation.'}
            </p>
            <button
              type="button"
              onClick={onBackToApp}
              className="h-11 w-full rounded-2xl bg-gradient-to-r from-[#ec008c] to-[#9333ea] font-display text-xs font-extrabold text-white tu-glow-pink cursor-pointer"
            >
              Explore Talent Unbound
            </button>
          </div>
        </div>
      ) : (
        <div className="relative flex-1 min-h-0 w-full overflow-hidden">
          <PostMediaGraphic
            mediaUrl={displayPost.mediaUrl}
            mediaKey={displayPost.mediaKey ?? null}
            thumbnailKey={displayPost.thumbnailKey ?? null}
            accessToken={accessToken}
            localDrawableKey={displayPost.localDrawableKey}
            alt={displayPost.caption}
            mediaType={displayPost.mediaType}
            isActive
            preload="auto"
            ambientBackdrop
            className="h-full w-full"
          />

          {/* Bottom gradient scrim */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-black/95 via-black/55 to-transparent" />

          {/* Right action rail */}
          <div
            className="absolute right-3 bottom-24 z-20 flex flex-col items-center gap-3"
            style={{ right: 'max(12px, env(safe-area-inset-right, 0px))' }}
          >
            <button
              type="button"
              onClick={() => onLike(displayPost.id)}
              aria-label="Like video"
              className="flex min-h-[48px] min-w-[48px] flex-col items-center justify-center gap-0.5 cursor-pointer"
            >
              <Heart
                className={`h-7 w-7 drop-shadow-lg ${
                  liked ? 'fill-[#ec008c] text-[#ec008c]' : 'fill-white/95 text-white'
                }`}
              />
              <span className="text-xs font-bold tabular-nums drop-shadow">
                {formatCompactCount(displayPost.likesCount)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setCommentsOpen(true)}
              aria-label="Open comments"
              className="flex min-h-[48px] min-w-[48px] flex-col items-center justify-center gap-0.5 cursor-pointer"
            >
              <MessageCircle className="h-7 w-7 fill-white/95 text-white drop-shadow-lg" />
              <span className="text-xs font-bold tabular-nums drop-shadow">
                {formatCompactCount(displayPost.commentsCount)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onShare(displayPost)}
              aria-label="Share video"
              className="flex min-h-[48px] min-w-[48px] flex-col items-center justify-center gap-0.5 cursor-pointer"
            >
              <Share2 className="h-7 w-7 text-white drop-shadow-lg" />
              <span className="text-xs font-bold tabular-nums drop-shadow">
                {formatCompactCount(displayPost.sharesCount)}
              </span>
            </button>
          </div>

          {/* Creator & caption overlay */}
          <div
            className="absolute inset-x-0 bottom-0 z-20 pr-20 pl-4 space-y-2"
            style={{
              paddingBottom: 'max(20px, env(safe-area-inset-bottom, 0px))',
              paddingLeft: 'max(16px, env(safe-area-inset-left, 0px))',
            }}
          >
            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={() => onOpenCreator(displayPost.authorId)}
                className="flex items-center gap-2 min-w-0 cursor-pointer"
              >
                <CreatorAvatar
                  name={displayPost.authorName}
                  avatarUrl={displayPost.authorAvatar}
                  size={38}
                />
                <div className="text-left min-w-0">
                  <p className="truncate text-sm font-extrabold text-white drop-shadow">
                    {displayPost.authorName}
                  </p>
                  <p className="truncate text-[11px] text-[#d8b4fe]">
                    {displayPost.authorHandle}
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => onFollow(displayPost.authorId)}
                className={`flex h-8 items-center gap-1 rounded-full px-3 text-[11px] font-bold transition cursor-pointer ${
                  following
                    ? 'border border-white/25 bg-white/15 text-white'
                    : 'bg-[#ec008c] text-white tu-glow-pink'
                }`}
              >
                {following ? <UserCheck className="h-3.5 w-3.5" /> : <UserPlus className="h-3.5 w-3.5" />}
                <span>{following ? 'Following' : 'Follow'}</span>
              </button>
            </div>

            {displayPost.caption && (
              <p className="line-clamp-3 text-sm leading-snug text-white/95 drop-shadow break-words">
                {displayPost.caption}
              </p>
            )}

            {displayPost.hashtags && displayPost.hashtags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {displayPost.hashtags.slice(0, 6).map((tag) => (
                  <span
                    key={tag}
                    className="text-xs font-bold text-[#ff79c6] drop-shadow"
                  >
                    {tag.startsWith('#') ? tag : `#${tag}`}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Comments Sheet */}
      {commentsOpen && displayPost && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 sm:items-center sm:p-4"
          onClick={() => setCommentsOpen(false)}
        >
          <div
            className="flex max-h-[75dvh] w-full max-w-md flex-col rounded-t-3xl sm:rounded-3xl border border-[#a855f7]/35 bg-[#12091e] text-white overflow-hidden"
            style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <h2 className="font-display text-sm font-bold">
                Comments ({formatCompactCount(displayPost.commentsCount)})
              </h2>
              <button
                type="button"
                onClick={() => setCommentsOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {comments.length === 0 ? (
                <p className="text-center text-xs text-[#a89bb8] py-8">
                  No comments yet. Start the conversation!
                </p>
              ) : (
                comments.map((c) => (
                  <div key={c.id} className="flex items-start gap-2.5 text-xs">
                    <CreatorAvatar name={c.authorName} avatarUrl={null} size={28} />
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-white">{c.authorName}</p>
                      <p className="text-[#d8c8eb] break-words">{c.text}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="border-t border-white/10 p-3 flex items-center gap-2">
              <input
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder={isGuest ? 'Sign in to add a comment...' : 'Add a comment...'}
                className="flex-1 rounded-full border border-[#a855f7]/30 bg-[#1a1029] px-4 py-2 text-sm text-white outline-none focus:border-[#ec008c]"
              />
              <button
                type="button"
                disabled={!commentText.trim()}
                onClick={() => {
                  const text = commentText.trim();
                  if (!text) return;
                  onAddComment(displayPost.id, text);
                  setCommentText('');
                }}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-[#ec008c] text-white disabled:opacity-40 cursor-pointer"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
