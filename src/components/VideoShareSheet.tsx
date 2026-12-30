import {
  Check,
  Copy,
  ExternalLink,
  Loader2,
  Mail,
  MessageCircle,
  MessageSquare,
  Send,
  Share2,
  Smartphone,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { SocialPost } from '../types/talent';
import { getCachedSignedPlaybackUrl, requestSignedPlaybackUrl } from '../utils/r2Upload';
import { isSafeHttpUrl } from '../utils/securityPolicy';
import {
  buildMessengerWebShareUrl,
  buildNativeSharePayload,
  buildPlatformShareUrl,
  buildShareSummaryText,
  buildVideoShareUrl,
  copyShareLinkToClipboard,
  isNativeShareSupported,
  isVideoEligibleForPublicShare,
  recordVideoShareEvent,
  tryNativeShare,
  type ShareDestination,
} from '../utils/videoSharing';

interface VideoShareSheetProps {
  post: SocialPost;
  accessToken?: string | null;
  onClose: () => void;
  onShareCountUpdated?: (postId: string, sharesCount: number | 'increment') => void;
  onToast: (msg: string) => void;
}

interface PlatformAction {
  id: Exclude<
    ShareDestination,
    'native' | 'copy_link' | 'instagram' | 'tiktok' | 'snapchat' | 'download_share' | 'landing_page' | 'other'
  >;
  label: string;
  accent: string;
  icon: typeof MessageCircle;
}

const PLATFORM_ACTIONS: ReadonlyArray<PlatformAction> = [
  { id: 'whatsapp', label: 'WhatsApp', accent: 'bg-[#25D366]/18 text-[#4ade80] border-[#25D366]/35', icon: MessageCircle },
  { id: 'facebook', label: 'Facebook', accent: 'bg-[#1877F2]/18 text-[#60a5fa] border-[#1877F2]/35', icon: ExternalLink },
  { id: 'messenger', label: 'Messenger', accent: 'bg-[#00B2FF]/18 text-[#38bdf8] border-[#00B2FF]/35', icon: MessageSquare },
  { id: 'telegram', label: 'Telegram', accent: 'bg-[#26A5E4]/18 text-[#38bdf8] border-[#26A5E4]/35', icon: Send },
  { id: 'x', label: 'X', accent: 'bg-white/12 text-white border-white/25', icon: Share2 },
  { id: 'reddit', label: 'Reddit', accent: 'bg-[#FF4500]/18 text-[#fb923c] border-[#FF4500]/35', icon: ExternalLink },
  { id: 'email', label: 'Email', accent: 'bg-[#a855f7]/20 text-[#d8b4fe] border-[#a855f7]/35', icon: Mail },
  { id: 'sms', label: 'SMS', accent: 'bg-[#ec008c]/20 text-[#ff79c6] border-[#ec008c]/35', icon: Smartphone },
];

export function VideoShareSheet({
  post,
  accessToken = null,
  onClose,
  onShareCountUpdated,
  onToast,
}: VideoShareSheetProps) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [thumbUrl, setThumbUrl] = useState<string | null>(() => {
    if (post.thumbnailUrl && isSafeHttpUrl(post.thumbnailUrl)) return post.thumbnailUrl;
    return post.thumbnailKey ? getCachedSignedPlaybackUrl(post.thumbnailKey) : null;
  });
  const mountedRef = useRef(true);

  const eligible = isVideoEligibleForPublicShare(post);
  const shareUrl = buildVideoShareUrl(post.id);
  const shareTitle = `${post.authorName || 'Creator'} on Talent Unbound`;
  const shareText = buildShareSummaryText(post);
  const nativeAvailable = isNativeShareSupported();

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (thumbUrl || !post.thumbnailKey) return;
    let active = true;
    void requestSignedPlaybackUrl(post.thumbnailKey, accessToken).then((res) => {
      if (active && res.ok) setThumbUrl(res.url);
    });
    return () => {
      active = false;
    };
  }, [post.thumbnailKey, accessToken, thumbUrl]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const trackAndSync = async (
    destination: ShareDestination,
    eventType: 'share_click' | 'share_complete' | 'copy_link',
    shouldIncrementLocalFallback: boolean,
  ) => {
    if (!eligible) return;
    const idem = `${eventType}_${post.id}_${destination}_${Math.floor(Date.now() / 15_000)}`;
    const res = await recordVideoShareEvent({
      videoId: post.id,
      destination,
      eventType,
      accessToken,
      idempotencyKey: idem,
    });
    if (!mountedRef.current) return;
    if (res.ok && typeof res.sharesCount === 'number' && (res.recorded || eventType !== 'share_click')) {
      onShareCountUpdated?.(post.id, res.sharesCount);
    } else if (!res.ok && shouldIncrementLocalFallback) {
      onShareCountUpdated?.(post.id, 'increment');
    }
  };

  const handleCopyLink = async (destination: ShareDestination = 'copy_link', customToast?: string) => {
    if (busyKey) return;
    setBusyKey(destination);
    try {
      const ok = await copyShareLinkToClipboard(shareUrl);
      if (!ok) {
        onToast('Could not copy link automatically. Select the URL above to copy.');
        return;
      }
      setCopied(true);
      onToast(customToast ?? 'Video link copied! Ready to paste anywhere.');
      await trackAndSync(destination, 'copy_link', true);
      setTimeout(() => {
        if (mountedRef.current) setCopied(false);
      }, 2200);
    } finally {
      if (mountedRef.current) setBusyKey(null);
    }
  };

  const handleNativeShare = async () => {
    if (busyKey || !eligible) return;
    setBusyKey('native');
    try {
      const payload = buildNativeSharePayload(post, shareUrl);
      const outcome = await tryNativeShare(payload);
      if (outcome === 'shared') {
        onToast('Shared via your device!');
        await trackAndSync('native', 'share_complete', true);
      } else if (outcome === 'cancelled') {
        // Honest analytics: never increment share count when user dismisses share sheet
        return;
      } else if (outcome === 'unavailable') {
        await handleCopyLink('copy_link', 'Device share sheet unavailable. Link copied instead.');
      } else {
        onToast('Device share failed. Try one of the platform buttons below.');
      }
    } finally {
      if (mountedRef.current) setBusyKey(null);
    }
  };

  const handlePlatformClick = async (platform: PlatformAction['id']) => {
    if (busyKey || !eligible) return;
    setBusyKey(platform);
    try {
      let targetUrl = buildPlatformShareUrl(platform, {
        url: shareUrl,
        title: shareTitle,
        text: shareText,
      });

      // On desktop browsers, fb-messenger:// URI schemes often do nothing — use Facebook web sharer cleanly
      if (platform === 'messenger') {
        const isMobile =
          typeof navigator !== 'undefined' &&
          /android|iphone|ipad|ipod/i.test(navigator.userAgent || '');
        if (!isMobile) {
          targetUrl = buildMessengerWebShareUrl(shareUrl);
        }
      }

      // Record share_click honestly (a click is not proof the recipient watched the video)
      void trackAndSync(platform, 'share_click', false);

      if (platform === 'email' || platform === 'sms') {
        window.location.href = targetUrl;
      } else {
        const anchor = document.createElement('a');
        anchor.href = targetUrl;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
      }
      onToast(`Opening ${PLATFORM_ACTIONS.find((p) => p.id === platform)?.label ?? 'share'}...`);
    } catch {
      onToast('Could not open sharing link.');
    } finally {
      setTimeout(() => {
        if (mountedRef.current) setBusyKey(null);
      }, 400);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Share video"
    >
      <div
        className="w-full max-w-md max-h-[85dvh] overflow-y-auto overflow-x-hidden rounded-t-[28px] sm:rounded-[28px] border border-[#a855f7]/35 bg-[#0e0717] p-4 sm:p-5 text-white shadow-2xl"
        style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom, 0px))' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle */}
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20 sm:hidden" />

        {/* Header */}
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
          <div className="min-w-0">
            <h3 className="font-display text-base font-extrabold text-white">
              Share Video
            </h3>
            <p className="text-[11px] text-[#a89bb8] truncate">
              {post.sharesCount.toLocaleString()} {post.sharesCount === 1 ? 'share' : 'shares'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share sheet"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 cursor-pointer"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Restricted/Private Guard */}
        {!eligible ? (
          <div className="mt-4 rounded-2xl border border-[#ffb800]/30 bg-[#ffb800]/10 p-4 text-center space-y-2">
            <p className="text-sm font-bold text-[#fde68a]">
              This video cannot be shared publicly
            </p>
            <p className="text-xs text-[#d8c8eb]">
              Only public, active videos can generate public sharing links. Private or removed videos remain protected.
            </p>
          </div>
        ) : (
          <div className="mt-3.5 space-y-4">
            {/* Video Preview Card */}
            <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#160d24] p-2.5">
              <div className="h-14 w-12 shrink-0 overflow-hidden rounded-xl bg-black border border-white/10 flex items-center justify-center">
                {thumbUrl ? (
                  <img
                    src={thumbUrl}
                    alt={post.caption || 'Video preview'}
                    className="h-full w-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <Share2 className="h-5 w-5 text-[#ec008c]" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-white">
                  {post.authorName}{' '}
                  <span className="font-normal text-[#a89bb8]">{post.authorHandle}</span>
                </p>
                <p className="line-clamp-2 text-[11px] text-[#d8c8eb] break-words">
                  {post.caption || 'Watch this video on Talent Unbound.'}
                </p>
              </div>
            </div>

            {/* Permanent Share URL + Copy */}
            <div className="flex items-center gap-2 rounded-2xl border border-[#a855f7]/30 bg-[#160d24] pl-3 pr-1.5 py-1.5">
              <span className="min-w-0 flex-1 truncate text-[11px] font-mono text-[#d8b4fe]">
                {shareUrl}
              </span>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => void handleCopyLink('copy_link')}
                className="flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-[#ec008c] px-3 text-xs font-bold text-white hover:brightness-110 disabled:opacity-60 cursor-pointer"
              >
                {busyKey === 'copy_link' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : copied ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            {/* Native Device Share (Android / iOS / Supported Browsers) */}
            {nativeAvailable && (
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => void handleNativeShare()}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#ec008c] to-[#9333ea] font-display text-sm font-bold text-white tu-glow-pink hover:brightness-110 disabled:opacity-60 cursor-pointer"
              >
                {busyKey === 'native' ? (
                  <Loader2 className="h-4.5 w-4.5 animate-spin" />
                ) : (
                  <Share2 className="h-4.5 w-4.5" />
                )}
                <span>Share via Device Sheet</span>
              </button>
            )}

            {/* Platform Grid */}
            <div className="grid grid-cols-4 gap-2">
              {PLATFORM_ACTIONS.map((item) => {
                const Icon = item.icon;
                const isBusy = busyKey === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => void handlePlatformClick(item.id)}
                    className="flex min-h-[68px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-white/10 bg-[#160d24] p-2 text-center hover:border-[#a855f7]/45 disabled:opacity-60 cursor-pointer"
                  >
                    <span
                      className={`flex h-9 w-9 items-center justify-center rounded-xl border ${item.accent}`}
                    >
                      {isBusy ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Icon className="h-4 w-4" />
                      )}
                    </span>
                    <span className="truncate w-full text-[10px] font-semibold text-white/90">
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Restricted platforms (Instagram, TikTok, Snapchat) — Honest workflow */}
            <div className="rounded-2xl border border-white/10 bg-[#160d24]/80 p-3 space-y-2">
              <p className="text-[11px] font-bold text-white">
                Instagram, TikTok &amp; Snapchat
              </p>
              <p className="text-[10px] leading-relaxed text-[#a89bb8]">
                These apps restrict direct third-party video posting. Copy the link below and paste it into your Story, Bio, or Message — or use your device share sheet.
              </p>
              <div className="flex flex-wrap gap-1.5">
                {(['instagram', 'tiktok', 'snapchat'] as const).map((app) => (
                  <button
                    key={app}
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() =>
                      void handleCopyLink(
                        app,
                        `Link copied! Open ${app.charAt(0).toUpperCase() + app.slice(1)} and paste it to share.`,
                      )
                    }
                    className="flex h-8 items-center gap-1 rounded-xl border border-[#a855f7]/30 bg-black/40 px-2.5 text-[10px] font-bold text-[#d8b4fe] hover:border-[#ec008c] hover:text-white cursor-pointer"
                  >
                    <Copy className="h-3 w-3" />
                    <span className="capitalize">{app}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
