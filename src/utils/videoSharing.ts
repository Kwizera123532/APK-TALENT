/**
 * Global Video Sharing System — Utilities, Platform URL Builders & Analytics Client.
 *
 * Security & Honesty Rules:
 * - Permanent public share URL format: https://www.grseirefugeesports.org/talent-unbound/video/VIDEO_ID
 * - All URLs and text parameters are strictly encoded with `encodeURIComponent`.
 * - Never fabricates share counts when a user cancels native sharing or loses connectivity.
 * - Never claims direct video publishing for Instagram, TikTok, or Snapchat.
 * - Private/moderated videos are never made public to simplify sharing.
 */

import {
  callTalentUnboundEdgeFunction,
  resolveRuntimeSupabaseConfig,
} from '../lib/supabaseConfig';
import type { SocialPost } from '../types/talent';
import { mapTuPostRowToSocialPost } from './r2Upload';

export const OFFICIAL_SHARE_BASE_URL = 'https://www.grseirefugeesports.org/talent-unbound';
export const DEFAULT_OG_IMAGE_URL = `${OFFICIAL_SHARE_BASE_URL}/pwa-512x512.png`;

export type ShareDestination =
  | 'native'
  | 'whatsapp'
  | 'facebook'
  | 'messenger'
  | 'telegram'
  | 'x'
  | 'reddit'
  | 'email'
  | 'sms'
  | 'copy_link'
  | 'instagram'
  | 'tiktok'
  | 'snapchat'
  | 'download_share'
  | 'landing_page'
  | 'other';

export type ShareEventType =
  | 'share_click'
  | 'share_complete'
  | 'copy_link'
  | 'share_visit';

export interface ShareAnalyticsSummary {
  totalShares: number;
  totalShareClicks: number;
  totalCopyLinks: number;
  totalVisits: number;
  sharesByPlatform: Record<string, number>;
  topVideos: Array<{
    videoId: string;
    caption: string;
    authorHandle: string;
    shares: number;
    visits: number;
  }>;
}

export interface VideoOgMetadata {
  title: string;
  description: string;
  image: string;
  url: string;
  type: 'video.other' | 'website';
  twitterCard: 'summary_large_image';
}

const SAFE_VIDEO_ID_RE = /^[a-zA-Z0-9_-]{3,80}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ANON_SESSION_STORAGE_KEY = 'tu_share_anon_session_id';

export function isValidShareVideoId(videoId: string | null | undefined): boolean {
  if (!videoId || typeof videoId !== 'string') return false;
  const trimmed = videoId.trim();
  if (!SAFE_VIDEO_ID_RE.test(trimmed)) return false;
  if (trimmed.includes('..')) return false;
  return true;
}

export function isUuidVideoId(videoId: string | null | undefined): boolean {
  return typeof videoId === 'string' && UUID_RE.test(videoId.trim());
}

/**
 * Returns the canonical permanent public sharing URL for a published video.
 */
export function buildVideoShareUrl(videoId: string, baseUrl: string = OFFICIAL_SHARE_BASE_URL): string {
  const cleanId = String(videoId ?? '').trim();
  if (!isValidShareVideoId(cleanId)) {
    throw new Error('Invalid video ID for share URL.');
  }
  const cleanBase = baseUrl.replace(/\/+$/, '');
  return `${cleanBase}/video/${encodeURIComponent(cleanId)}`;
}

/**
 * Parses a video ID from direct routes (`/talent-unbound/video/:id`, `/video/:id`)
 * or legacy query strings (`/?post=:id`). Supports browser refresh and deep links.
 */
export function parseVideoIdFromLocation(pathname: string, search: string = ''): string | null {
  const cleanPath = String(pathname ?? '').trim();
  const match = cleanPath.match(/(?:^|\/talent-unbound)\/video\/([^/?#]+)\/?$/i);
  if (match && match[1]) {
    try {
      const decoded = decodeURIComponent(match[1]).trim();
      return isValidShareVideoId(decoded) ? decoded : null;
    } catch {
      return null;
    }
  }
  if (search) {
    try {
      const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
      const fromPost = (params.get('post') ?? params.get('video') ?? '').trim();
      if (fromPost && isValidShareVideoId(fromPost)) {
        return fromPost;
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function isVideoEligibleForPublicShare(post: Pick<SocialPost, 'visibility' | 'removedByModeration'>): boolean {
  return post.visibility === 'public' && !post.removedByModeration;
}

export function buildShareSummaryText(post: Pick<SocialPost, 'authorName' | 'authorHandle' | 'caption'>): string {
  const snippet = String(post.caption ?? '').replace(/\s+/g, ' ').trim().slice(0, 140);
  const author = post.authorName ? `${post.authorName} (${post.authorHandle || '@creator'})` : 'Talent Unbound';
  return snippet ? `${author} on Talent Unbound: ${snippet}` : `Watch ${author} on Talent Unbound`;
}

export function buildVideoOgMetadata(
  post: Pick<SocialPost, 'id' | 'authorName' | 'authorHandle' | 'caption' | 'thumbnailUrl'>,
  opts?: { shareUrl?: string; thumbnailUrlOverride?: string | null },
): VideoOgMetadata {
  const shareUrl = opts?.shareUrl ?? buildVideoShareUrl(post.id);
  const rawImage = (opts?.thumbnailUrlOverride ?? post.thumbnailUrl ?? '').trim();
  const safeImage = /^https:\/\//i.test(rawImage) ? rawImage : DEFAULT_OG_IMAGE_URL;
  const caption = String(post.caption ?? '').replace(/\s+/g, ' ').trim();
  const description = (caption || `Watch ${post.authorName} on Talent Unbound.`).slice(0, 180);
  return {
    title: `${post.authorName || 'Creator'} on Talent Unbound`,
    description,
    image: safeImage,
    url: shareUrl,
    type: 'video.other',
    twitterCard: 'summary_large_image',
  };
}

/**
 * Constructs safe, properly encoded official sharing URLs for supported platforms.
 * Never claims direct publishing for restricted platforms (Instagram, TikTok, Snapchat).
 */
export function buildPlatformShareUrl(
  platform: 'whatsapp' | 'facebook' | 'messenger' | 'telegram' | 'x' | 'reddit' | 'email' | 'sms',
  params: { url: string; title: string; text: string },
): string {
  const safeUrl = params.url.trim();
  if (!/^https:\/\//i.test(safeUrl) && !/^http:\/\/localhost(?::\d+)?\//i.test(safeUrl)) {
    throw new Error('Share URL must use HTTPS.');
  }
  const combined = `${params.text}\n${safeUrl}`;
  switch (platform) {
    case 'whatsapp':
      return `https://api.whatsapp.com/send?text=${encodeURIComponent(combined)}`;
    case 'facebook':
      return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(safeUrl)}&quote=${encodeURIComponent(params.text)}`;
    case 'messenger':
      // Official Facebook Messenger mobile share URI scheme with safe web fallback URL handled by UI
      return `fb-messenger://share/?link=${encodeURIComponent(safeUrl)}`;
    case 'telegram':
      return `https://t.me/share/url?url=${encodeURIComponent(safeUrl)}&text=${encodeURIComponent(params.text)}`;
    case 'x':
      return `https://twitter.com/intent/tweet?url=${encodeURIComponent(safeUrl)}&text=${encodeURIComponent(params.text.slice(0, 220))}`;
    case 'reddit':
      return `https://www.reddit.com/submit?url=${encodeURIComponent(safeUrl)}&title=${encodeURIComponent(params.title.slice(0, 200))}`;
    case 'email':
      return `mailto:?subject=${encodeURIComponent(params.title)}&body=${encodeURIComponent(combined)}`;
    case 'sms':
      return `sms:?&body=${encodeURIComponent(combined)}`;
  }
}

export function buildMessengerWebShareUrl(shareUrl: string): string {
  return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`;
}

export interface NativeSharePayload {
  title: string;
  text: string;
  url: string;
}

export function buildNativeSharePayload(
  post: Pick<SocialPost, 'id' | 'authorName' | 'authorHandle' | 'caption'>,
  shareUrl?: string,
): NativeSharePayload {
  const url = shareUrl ?? buildVideoShareUrl(post.id);
  return {
    title: `${post.authorName || 'Creator'} on Talent Unbound`,
    text: buildShareSummaryText(post),
    url,
  };
}

export function isNativeShareSupported(nav?: { share?: unknown }): boolean {
  const target = nav ?? (typeof navigator !== 'undefined' ? navigator : undefined);
  return Boolean(target && typeof target.share === 'function');
}

export async function tryNativeShare(
  payload: NativeSharePayload,
  nav?: {
    share?: (data: ShareData) => Promise<void>;
    canShare?: (data?: ShareData) => boolean;
  },
): Promise<'shared' | 'cancelled' | 'unavailable' | 'error'> {
  const target = nav ?? (typeof navigator !== 'undefined' ? navigator : undefined);
  if (!target || typeof target.share !== 'function') {
    return 'unavailable';
  }
  const shareData: ShareData = {
    title: payload.title,
    text: payload.text,
    url: payload.url,
  };
  try {
    if (typeof target.canShare === 'function' && !target.canShare(shareData)) {
      // Fall back to URL-only payload when a platform rejects text+title combinations
      const minimal: ShareData = { url: payload.url };
      if (!target.canShare(minimal)) {
        return 'unavailable';
      }
      await target.share(minimal);
      return 'shared';
    }
    await target.share(shareData);
    return 'shared';
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return 'cancelled';
    }
    return 'error';
  }
}

export async function copyShareLinkToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  if (typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }
  return false;
}

export function getOrCreateAnonSessionId(): string {
  if (typeof window === 'undefined') {
    return 'srv_anon_session';
  }
  try {
    const existing = window.localStorage.getItem(ANON_SESSION_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const id =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? `tu_${crypto.randomUUID().replace(/-/g, '')}`
        : `tu_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    window.localStorage.setItem(ANON_SESSION_STORAGE_KEY, id);
    return id;
  } catch {
    return `tu_${Date.now().toString(36)}_mem`;
  }
}

export async function recordVideoShareEvent(params: {
  videoId: string;
  destination: ShareDestination;
  eventType: ShareEventType;
  accessToken?: string | null;
  idempotencyKey?: string;
}): Promise<{
  ok: boolean;
  recorded: boolean;
  duplicate: boolean;
  rateLimited: boolean;
  sharesCount?: number;
}> {
  if (!isUuidVideoId(params.videoId)) {
    return { ok: false, recorded: false, duplicate: false, rateLimited: false };
  }
  const cfg = resolveRuntimeSupabaseConfig();
  if (!cfg.configured || !cfg.isolated) {
    return { ok: false, recorded: false, duplicate: false, rateLimited: false };
  }
  const res = await callTalentUnboundEdgeFunction<{
    ok?: boolean;
    recorded?: boolean;
    duplicate?: boolean;
    rateLimited?: boolean;
    sharesCount?: number;
  }>('tu-video-share', {
    accessToken: params.accessToken ?? undefined,
    body: {
      action: params.eventType === 'share_visit' ? 'record_visit' : 'record_share',
      videoId: params.videoId,
      destination: params.destination,
      eventType: params.eventType,
      anonSessionId: getOrCreateAnonSessionId(),
      idempotencyKey: params.idempotencyKey,
    },
    timeoutMs: 12_000,
  });
  if (!res.ok || !res.data?.ok) {
    return { ok: false, recorded: false, duplicate: false, rateLimited: false };
  }
  return {
    ok: true,
    recorded: Boolean(res.data.recorded),
    duplicate: Boolean(res.data.duplicate),
    rateLimited: Boolean(res.data.rateLimited),
    sharesCount:
      typeof res.data.sharesCount === 'number' ? res.data.sharesCount : undefined,
  };
}

export async function fetchShareableVideo(
  videoId: string,
  accessToken?: string | null,
): Promise<
  | { ok: true; post: SocialPost; shareUrl: string; thumbnailUrl: string | null }
  | { ok: false; status: 'not_found' | 'private' | 'unavailable' | 'error'; error: string }
> {
  if (!isValidShareVideoId(videoId)) {
    return { ok: false, status: 'not_found', error: 'This video link is invalid.' };
  }
  const cfg = resolveRuntimeSupabaseConfig();
  if (!cfg.configured || !cfg.isolated || !isUuidVideoId(videoId)) {
    return { ok: false, status: 'not_found', error: 'Video not found.' };
  }
  const res = await callTalentUnboundEdgeFunction<{
    ok?: boolean;
    status?: string;
    shareUrl?: string;
    post?: Record<string, unknown>;
    thumbnailUrl?: string | null;
    error?: string;
  }>('tu-video-share', {
    accessToken: accessToken ?? undefined,
    body: { action: 'get_video', videoId },
    timeoutMs: 15_000,
  });
  if (!res.ok || !res.data?.ok || !res.data.post) {
    const rawStatus = res.data?.status;
    const status: 'not_found' | 'private' | 'unavailable' | 'error' =
      rawStatus === 'private' || res.status === 403
        ? 'private'
        : rawStatus === 'unavailable'
          ? 'unavailable'
          : rawStatus === 'not_found' || res.status === 404
            ? 'not_found'
            : 'error';
    return {
      ok: false,
      status,
      error: res.error ?? 'This video is unavailable or has been removed.',
    };
  }
  return {
    ok: true,
    post: mapTuPostRowToSocialPost(res.data.post),
    shareUrl: res.data.shareUrl ?? buildVideoShareUrl(videoId),
    thumbnailUrl: res.data.thumbnailUrl ?? null,
  };
}

export async function fetchCreatorShareAnalytics(
  accessToken: string | null | undefined,
  scope: 'self' | 'platform' = 'self',
): Promise<{ ok: true; analytics: ShareAnalyticsSummary } | { ok: false; error: string }> {
  const clean = (accessToken ?? '').trim();
  if (!clean) {
    return { ok: false, error: 'Sign in to view server share analytics.' };
  }
  const res = await callTalentUnboundEdgeFunction<{
    ok?: boolean;
    analytics?: ShareAnalyticsSummary;
    error?: string;
  }>('tu-video-share', {
    accessToken: clean,
    body: { action: 'get_creator_analytics', scope },
    timeoutMs: 15_000,
  });
  if (!res.ok || !res.data?.ok || !res.data.analytics) {
    return { ok: false, error: res.error ?? 'Share analytics are unavailable right now.' };
  }
  return { ok: true, analytics: res.data.analytics };
}
