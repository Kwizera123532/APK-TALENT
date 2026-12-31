/**
 * Private Cloudflare R2 Video Upload & Signed Playback Client (`tu-r2-media`).
 *
 * Architecture:
 * - Supabase (`zrrswraouvjceoacrkhw`) is used for Auth and Database (`public.tu_posts`) ONLY.
 * - Videos are NEVER uploaded to Supabase Storage and NEVER served from a public bucket URL.
 * - ALL presigned uploads, server HEAD verifications, post insertions into `public.tu_posts`,
 *   and short-lived signed playback GET URLs flow exclusively through the
 *   `tu-r2-media` Supabase Edge Function.
 * - Enforces maximum 100 MB video size and maximum 180-second duration on client and server.
 */

import {
  TALENT_UNBOUND_POSTS_TABLE,
  TALENT_UNBOUND_R2_MEDIA_FUNCTION,
  callTalentUnboundEdgeFunction,
  resolveRuntimeSupabaseConfig,
  type EdgeFunctionResult,
} from '../lib/supabaseConfig';
import type { AudienceVisibility, MediaType, SocialPost } from '../types/talent';
import {
  MAX_THUMBNAIL_UPLOAD_BYTES,
  MAX_VIDEO_DURATION_SECONDS,
  MAX_VIDEO_UPLOAD_BYTES,
  isSafeAvatarSrc,
  isSafePrivateR2Key,
  validateUploadFile,
  validateVideoDuration,
} from './securityPolicy';

export {
  MAX_THUMBNAIL_UPLOAD_BYTES,
  MAX_VIDEO_DURATION_SECONDS,
  MAX_VIDEO_UPLOAD_BYTES,
};

const ALLOWED_VIDEO_MIME_TYPES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
]);

const VIDEO_EXT_TO_MIME: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
};

const ALLOWED_THUMBNAIL_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

/**
 * Normalizes video MIME type across desktop browsers and Android WebView file pickers,
 * which sometimes return an empty string or non-canonical alias (e.g. `video/x-m4v`).
 */
export function inferVideoMimeType(file: {
  name?: string;
  type?: string;
}): string | null {
  const rawMime = (file.type || '').trim().toLowerCase();
  if (ALLOWED_VIDEO_MIME_TYPES.has(rawMime)) return rawMime;
  if (rawMime === 'video/x-m4v' || rawMime === 'video/mp4v-es') return 'video/mp4';
  if (rawMime === 'video/x-quicktime') return 'video/quicktime';

  const lowerName = (file.name || '').trim().toLowerCase();
  const dot = lowerName.lastIndexOf('.');
  if (dot >= 0) {
    const ext = lowerName.slice(dot);
    if (ext in VIDEO_EXT_TO_MIME) {
      return VIDEO_EXT_TO_MIME[ext];
    }
  }
  return null;
}

export function mergePostsById(
  primary: SocialPost[],
  secondary: SocialPost[],
): SocialPost[] {
  const byId = new Map<string, SocialPost>();
  for (const post of secondary) {
    if (post?.id && !byId.has(post.id)) {
      byId.set(post.id, post);
    }
  }
  for (const post of primary) {
    if (post?.id) {
      byId.set(post.id, post);
    }
  }
  return Array.from(byId.values()).sort((a, b) => b.createdAt - a.createdAt);
}

const SIGNED_URL_EXPIRY_SKEW_MS = 60_000;

interface CachedSignedUrl {
  url: string;
  expiresAt: number;
}

const signedPlaybackCache = new Map<string, CachedSignedUrl>();

export interface R2ClientDeps {
  now?: () => number;
  invoke?: <T = unknown>(
    functionName: string,
    options: {
      accessToken?: string | null;
      body?: Record<string, unknown>;
      timeoutMs?: number;
    },
  ) => Promise<EdgeFunctionResult<T>>;
  putFile?: (
    presignedUrl: string,
    body: Blob | File,
    contentType: string,
    onProgress?: (percent: number) => void,
  ) => Promise<void>;
}

export interface R2PresignUploadResponse {
  ok: boolean;
  videoUploadUrl: string;
  videoKey: string;
  videoContentType: string;
  thumbnailUploadUrl: string | null;
  thumbnailKey: string | null;
  thumbnailContentType: string | null;
  maxBytes: number;
  maxDurationSeconds: number;
  expiresInSeconds: number;
}

export interface R2VerifyUploadResponse {
  ok: boolean;
  verified: boolean;
  videoKey: string;
  sizeBytes: number;
  contentType: string | null;
  etag?: string | null;
  thumbnailVerified: boolean;
  thumbnailKey: string | null;
}

export interface R2CreatePostResponse {
  ok: boolean;
  post: Record<string, unknown>;
  playbackUrl: string;
  thumbnailPlaybackUrl: string | null;
  expiresInSeconds: number;
}

export interface R2PresignPlaybackResponse {
  ok: boolean;
  objectKey: string;
  playbackUrl: string;
  expiresInSeconds: number;
  expiresAt: number;
}

export interface R2UploadProgressEvent {
  percent: number;
  stage:
    | 'preparing'
    | 'uploading_video'
    | 'uploading_thumbnail'
    | 'verifying'
    | 'saving_post'
    | 'done';
  message: string;
}

export interface R2UploadAndPostResult {
  ok: true;
  post: SocialPost;
  playbackUrl: string;
  thumbnailPlaybackUrl: string | null;
  videoKey: string;
  thumbnailKey: string | null;
}

export interface R2UploadFailure {
  ok: false;
  error: string;
  code?: string;
}

export function clearSignedPlaybackCache(): void {
  signedPlaybackCache.clear();
}

function setCachedSignedPlaybackUrl(
  objectKey: string,
  url: string,
  expiresAt: number,
  nowMs: number,
): void {
  if (!isSafePrivateR2Key(objectKey)) return;
  if (!url || !url.startsWith('https://')) return;
  if (!Number.isFinite(expiresAt) || expiresAt <= nowMs) return;
  signedPlaybackCache.set(objectKey, { url, expiresAt });
}

export function getCachedSignedPlaybackUrl(
  objectKey: string,
  nowMs: number = Date.now(),
): string | null {
  if (!isSafePrivateR2Key(objectKey)) return null;
  const entry = signedPlaybackCache.get(objectKey);
  if (!entry) return null;
  if (entry.expiresAt - SIGNED_URL_EXPIRY_SKEW_MS <= nowMs) {
    signedPlaybackCache.delete(objectKey);
    return null;
  }
  return entry.url;
}

export async function requestSignedPlaybackUrl(
  objectKey: string,
  accessToken?: string | null,
  options?: { forceRefresh?: boolean; deps?: R2ClientDeps },
): Promise<
  | { ok: true; url: string; expiresAt: number; fromCache: boolean }
  | { ok: false; error: string; code?: string }
> {
  if (!isSafePrivateR2Key(objectKey)) {
    return {
      ok: false,
      code: 'INVALID_OBJECT_KEY',
      error: 'Invalid private R2 media key.',
    };
  }

  const nowFn = options?.deps?.now ?? Date.now;
  const nowMs = nowFn();
  if (!options?.forceRefresh) {
    const cached = getCachedSignedPlaybackUrl(objectKey, nowMs);
    if (cached) {
      const entry = signedPlaybackCache.get(objectKey);
      return {
        ok: true,
        url: cached,
        expiresAt: entry?.expiresAt ?? nowMs + 600_000,
        fromCache: true,
      };
    }
  }

  const invoke = options?.deps?.invoke ?? callTalentUnboundEdgeFunction;
  const res = await invoke<R2PresignPlaybackResponse>(TALENT_UNBOUND_R2_MEDIA_FUNCTION, {
    accessToken,
    body: {
      action: 'presign_playback',
      objectKey,
    },
    timeoutMs: 15_000,
  });

  if (!res.ok || !res.data?.playbackUrl || !res.data.playbackUrl.startsWith('https://')) {
    return {
      ok: false,
      code: 'PLAYBACK_SIGN_FAILED',
      error: res.error ?? 'Could not obtain a signed private playback URL.',
    };
  }

  const expiresInMs = Math.max(
    60_000,
    Number(res.data.expiresInSeconds || 900) * 1000,
  );
  const expiresAt =
    Number.isFinite(res.data.expiresAt) && res.data.expiresAt > nowMs
      ? res.data.expiresAt
      : nowMs + expiresInMs;

  setCachedSignedPlaybackUrl(objectKey, res.data.playbackUrl, expiresAt, nowMs);
  return {
    ok: true,
    url: res.data.playbackUrl,
    expiresAt,
    fromCache: false,
  };
}

export function validateVideoForR2Upload(
  file: { name?: string; type: string; size: number },
  durationSeconds?: number | null,
): { ok: boolean; error?: string; normalizedMime?: string } {
  const mime = inferVideoMimeType(file);
  if (!mime || !ALLOWED_VIDEO_MIME_TYPES.has(mime)) {
    return {
      ok: false,
      error: 'Unsupported video format. Please choose an MP4, MOV, or WebM video.',
    };
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, error: 'Selected video file is empty or unreadable.' };
  }
  if (file.size > MAX_VIDEO_UPLOAD_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    return {
      ok: false,
      error: `Video is ${sizeMb} MB, which exceeds the 100 MB maximum upload limit. Please compress or trim it to 100 MB or smaller.`,
    };
  }
  const fileCheck = validateUploadFile({ name: file.name, type: mime, size: file.size });
  if (!fileCheck.ok) return fileCheck;

  if (durationSeconds !== undefined && durationSeconds !== null) {
    const durCheck = validateVideoDuration(durationSeconds);
    if (!durCheck.ok) return durCheck;
  }
  return { ok: true, normalizedMime: mime };
}

export function mapTuPostRowToSocialPost(row: Record<string, unknown>): SocialPost {
  const rawMediaKeyCandidate =
    typeof row.media_key === 'string' && row.media_key.trim()
      ? row.media_key.trim()
      : typeof row.r2_object_key === 'string' && row.r2_object_key.trim()
        ? row.r2_object_key.trim()
        : typeof row.media_path === 'string' && row.media_path.trim()
          ? row.media_path.trim()
          : '';
  const safeMediaKey = isSafePrivateR2Key(rawMediaKeyCandidate) ? rawMediaKeyCandidate : null;

  const rawThumbKey = typeof row.thumbnail_key === 'string' ? row.thumbnail_key.trim() : '';
  const safeThumbKey = isSafePrivateR2Key(rawThumbKey) ? rawThumbKey : null;

  const rawAvatar = typeof row.author_avatar === 'string' ? row.author_avatar.trim() : '';
  const safeAvatar = rawAvatar && isSafeAvatarSrc(rawAvatar) ? rawAvatar : null;

  const rawVis = String(row.visibility ?? 'public').trim().toLowerCase();
  const visibility: AudienceVisibility =
    rawVis === 'followers' || rawVis === 'private' ? rawVis : 'public';

  const rawType = String(row.media_type ?? 'VIDEO').trim().toUpperCase();
  const mediaType: MediaType =
    rawType === 'PHOTO' || rawType === 'TEXT' ? rawType : 'VIDEO';

  const modStatus = String(row.moderation_status ?? '').trim().toUpperCase();
  const removedByModeration =
    row.removed_by_moderation === true ||
    Boolean(row.removed_at) ||
    modStatus === 'REMOVED' ||
    modStatus === 'HIDDEN';

  const rawHashtags = Array.isArray(row.hashtags)
    ? row.hashtags
        .map((t) => String(t ?? '').trim())
        .filter((t) => t.length > 0)
        .slice(0, 20)
    : undefined;

  const createdRaw = row.created_at;
  let createdAt = Date.now();
  if (typeof createdRaw === 'number' && Number.isFinite(createdRaw)) {
    createdAt = createdRaw;
  } else if (typeof createdRaw === 'string') {
    const parsed = Date.parse(createdRaw);
    if (Number.isFinite(parsed)) createdAt = parsed;
  }

  const updatedRaw = row.updated_at;
  let updatedAt = createdAt;
  if (typeof updatedRaw === 'number' && Number.isFinite(updatedRaw)) {
    updatedAt = updatedRaw;
  } else if (typeof updatedRaw === 'string') {
    const parsed = Date.parse(updatedRaw);
    if (Number.isFinite(parsed)) updatedAt = parsed;
  }

  return {
    id: String(row.id ?? ''),
    authorId: String(row.author_id ?? ''),
    authorName: String(row.author_name ?? 'Creator'),
    authorHandle: String(row.author_handle ?? '@creator'),
    authorAvatar: safeAvatar,
    caption: String(row.caption ?? ''),
    hashtags: rawHashtags,
    soundId: row.sound_id ? String(row.sound_id) : null,
    soundTitle: row.sound_title ? String(row.sound_title) : undefined,
    mediaType,
    // Private R2 architecture: never expose raw/legacy public media_url for private R2 posts
    mediaUrl: null,
    thumbnailUrl: null,
    mediaKey: safeMediaKey,
    thumbnailKey: safeThumbKey,
    mediaStorageProvider:
      typeof row.media_storage_provider === 'string'
        ? row.media_storage_provider
        : safeMediaKey
          ? 'cloudflare-r2-private'
          : null,
    mediaVerified: Boolean(row.media_verified),
    mediaSizeBytes:
      typeof row.media_size_bytes === 'number' && Number.isFinite(row.media_size_bytes)
        ? row.media_size_bytes
        : null,
    mediaDurationSeconds:
      typeof row.media_duration_seconds === 'number' &&
      Number.isFinite(row.media_duration_seconds)
        ? row.media_duration_seconds
        : null,
    localDrawableKey: null,
    category: String(row.category ?? 'Creator'),
    visibility,
    allowComments: row.allow_comments !== false,
    allowDownloads: row.allow_downloads !== false,
    likesCount: Number(row.likes_count ?? 0) || 0,
    commentsCount: Number(row.comments_count ?? 0) || 0,
    viewsCount: Number(row.views_count ?? 0) || 0,
    sharesCount: Number(row.shares_count ?? 0) || 0,
    boosted: Boolean(row.boosted),
    sponsored: Boolean(row.sponsored),
    monetizedAd: Boolean(row.monetized_ad),
    removedByModeration,
    createdAt,
    updatedAt,
  };
}

function isMissingColumnErrorText(detail: string): boolean {
  const lower = detail.toLowerCase();
  return (
    lower.includes('does not exist') ||
    lower.includes('could not find the') ||
    lower.includes('pgrst204') ||
    lower.includes('42703')
  );
}

function extractMissingColumnName(detail: string): string | null {
  const pgInsertMatch = detail.match(/column\s+"?([a-z0-9_]+)"?\s+of\s+relation/i);
  if (pgInsertMatch?.[1]) return pgInsertMatch[1].toLowerCase();
  const pgMatch = detail.match(/column\s+(?:"?[a-z0-9_]+"?\.)?"?([a-z0-9_]+)"?\s+does not exist/i);
  if (pgMatch?.[1]) return pgMatch[1].toLowerCase();
  const pgrstMatch = detail.match(/could not find the '([a-z0-9_]+)' column/i);
  if (pgrstMatch?.[1]) return pgrstMatch[1].toLowerCase();
  return null;
}

const REMOVABLE_TEXT_POST_COLUMNS = new Set([
  'removed_by_moderation',
  'moderation_status',
  'media_storage_provider',
  'media_verified',
  'media_key',
  'thumbnail_key',
  'sound_title',
  'allow_downloads',
  'monetized_ad',
  'author_avatar',
]);

// Verified live column-level SELECT grant for `anon` on public.tu_posts (zrrswraouvjceoacrkhw).
// Internal moderation columns (`moderation_status`, `removed_by_moderation`, `removed_at`,
// `removal_reason`) are intentionally excluded for guests because live PostgreSQL denies
// `anon` SELECT on them (HTTP 401 / code 42501) while RLS filters public active rows server-side.
export const PUBLIC_TU_POST_COLUMNS = [
  'id',
  'author_id',
  'author_name',
  'author_handle',
  'author_avatar',
  'caption',
  'hashtags',
  'sound_title',
  'media_type',
  'media_storage_provider',
  'media_key',
  'media_path',
  'thumbnail_key',
  'media_verified',
  'media_size_bytes',
  'media_duration_seconds',
  'media_content_type',
  'category',
  'visibility',
  'allow_comments',
  'allow_downloads',
  'likes_count',
  'comments_count',
  'views_count',
  'shares_count',
  'monetized_ad',
  'created_at',
  'updated_at',
].join(',');

export async function fetchProductionPostsFromSupabase(options?: {
  limit?: number;
  offset?: number;
  accessToken?: string | null;
  includeOwnNonPublic?: boolean;
}): Promise<{ ok: true; posts: SocialPost[] } | { ok: false; error: string }> {
  const cfg = resolveRuntimeSupabaseConfig();
  if (!cfg.isolated) {
    return { ok: false, error: cfg.error ?? 'Supabase project isolation blocked request.' };
  }
  if (!cfg.configured) {
    return {
      ok: false,
      error: 'Supabase client key (VITE_SUPABASE_PUBLISHABLE_KEY or VITE_SUPABASE_ANON_KEY) is not configured.',
    };
  }

  const limit = Math.min(100, Math.max(1, Math.floor(options?.limit ?? 40)));
  const offset = Math.max(0, Math.floor(options?.offset ?? 0));
  const cleanJwt = (options?.accessToken ?? '').trim();
  const useAuth = cleanJwt.length > 10;
  const includeNonPublic = Boolean(useAuth && options?.includeOwnNonPublic);

  const authModerationStrategies: ReadonlyArray<{ select: string; modFilter: string }> = [
    {
      select: `${PUBLIC_TU_POST_COLUMNS},moderation_status,removed_at`,
      modFilter: '&or=(moderation_status.eq.ACTIVE,moderation_status.is.null)',
    },
    {
      select: `${PUBLIC_TU_POST_COLUMNS},removed_by_moderation`,
      modFilter: '&or=(removed_by_moderation.eq.false,removed_by_moderation.is.null)',
    },
    {
      select: PUBLIC_TU_POST_COLUMNS,
      modFilter: '',
    },
  ];

  const guestStrategies: ReadonlyArray<{ select: string; modFilter: string }> = [
    {
      select: PUBLIC_TU_POST_COLUMNS,
      modFilter: '',
    },
  ];

  const buildUrl = (withNonPublic: boolean, selectCols: string, modFilter: string) => {
    const visibilityFilter = withNonPublic ? '' : '&visibility=eq.public';
    const offsetParam = offset > 0 ? `&offset=${offset}` : '';
    return `${cfg.url}/rest/v1/${TALENT_UNBOUND_POSTS_TABLE}?select=${selectCols}${visibilityFilter}${modFilter}&order=created_at.desc&limit=${limit}${offsetParam}`;
  };

  const executeFetch = async (
    jwt: string | null,
    withNonPublic: boolean,
    selectCols: string,
    modFilter: string,
  ) => {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      apikey: cfg.anonKey,
    };
    if (jwt) {
      headers.Authorization = `Bearer ${jwt}`;
    }
    return fetch(buildUrl(withNonPublic, selectCols, modFilter), {
      method: 'GET',
      headers,
    });
  };

  const readErrorDetail = async (res: Response): Promise<{ detail: string; code: string }> => {
    try {
      const body = (await res.json()) as {
        message?: string;
        error?: string;
        code?: string;
      };
      return {
        detail: String(body?.message || body?.error || '').trim(),
        code: String(body?.code || '').trim(),
      };
    } catch {
      return { detail: '', code: '' };
    }
  };

  const mapFeedRows = (rows: unknown, allowNonPublic: boolean): SocialPost[] =>
    Array.isArray(rows)
      ? rows
          .filter((row): row is Record<string, unknown> => Boolean(row && typeof row === 'object'))
          .map(mapTuPostRowToSocialPost)
          .filter(
            (post) =>
              Boolean(post.id) &&
              !post.removedByModeration &&
              (allowNonPublic || post.visibility === 'public') &&
              (!post.mediaKey || post.mediaVerified),
          )
      : [];

  try {
    // Fetch the public feed first with the guest-safe column list. This request
    // does not evaluate authenticated follow-visibility subqueries, so a broken
    // tu_follows permission can never prevent public videos from appearing.
    let publicFeedPosts: SocialPost[] | null = null;
    const publicFeedResponse = await executeFetch(null, false, PUBLIC_TU_POST_COLUMNS, '');
    if (publicFeedResponse.ok) {
      publicFeedPosts = mapFeedRows(await publicFeedResponse.json(), false);
      if (!useAuth || !includeNonPublic) {
        return { ok: true, posts: publicFeedPosts };
      }
    } else {
      const publicFeedError = await readErrorDetail(publicFeedResponse);
      console.warn(
        '[Talent Unbound] Public feed request failed; trying authenticated feed request.',
        publicFeedResponse.status,
        publicFeedError.code,
        publicFeedError.detail,
      );
    }

    let activeJwt: string | null = useAuth ? cleanJwt : null;
    let activeNonPublic = includeNonPublic;
    let lastStatus = 0;
    let lastDetail = '';
    let lastCode = '';

    const strategies = activeJwt ? authModerationStrategies : guestStrategies;

    for (const strategy of strategies) {
      let res = await executeFetch(activeJwt, activeNonPublic, strategy.select, strategy.modFilter);
      // If the user's JWT expired while browsing, fall back to anon public feed using ONLY
      // the guest-safe explicit column list (never denied moderation columns).
      if (res.status === 401 && activeJwt) {
        const errInfo = await readErrorDetail(res);
        const isInvalidApiKey = /invalid api key/i.test(errInfo.detail);
        if (!isInvalidApiKey) {
          activeJwt = null;
          activeNonPublic = false;
          res = await executeFetch(null, false, PUBLIC_TU_POST_COLUMNS, '');
        } else {
          lastStatus = res.status;
          lastDetail = errInfo.detail;
          lastCode = errInfo.code;
          break;
        }
      }

      if (res.ok) {
        const authenticatedPosts = mapFeedRows(await res.json(), activeNonPublic);
        if (!publicFeedPosts) {
          return { ok: true, posts: authenticatedPosts };
        }
        const combined = new Map<string, SocialPost>();
        for (const post of [...publicFeedPosts, ...authenticatedPosts]) {
          if (!combined.has(post.id)) combined.set(post.id, post);
        }
        return {
          ok: true,
          posts: [...combined.values()].sort((a, b) => b.createdAt - a.createdAt),
        };
      }

      const errInfo = await readErrorDetail(res);

      // A broken/missing follow-table grant can make the authenticated tu_posts
      // RLS policy fail while evaluating its visibility subquery. Preserve the
      // public feed by retrying only public columns as anon; RLS still limits
      // the fallback to public, active posts.
      const isFollowDependencyDenied =
        res.status === 403 &&
        /tu_follows/i.test(`${errInfo.code} ${errInfo.detail}`);
      if (isFollowDependencyDenied) {
        if (publicFeedPosts) {
          console.warn(
            '[Talent Unbound] tu_follows permission blocked the optional authenticated feed; keeping the already-loaded public feed.',
            errInfo.code,
            errInfo.detail,
          );
          return { ok: true, posts: publicFeedPosts };
        }
        console.warn(
          '[Talent Unbound] tu_follows permission blocked the authenticated feed query; retrying public-only feed.',
          errInfo.code,
          errInfo.detail,
        );
        const publicFallback = await executeFetch(null, false, PUBLIC_TU_POST_COLUMNS, '');
        if (publicFallback.ok) {
          const fallbackRows = (await publicFallback.json()) as unknown;
          const fallbackPosts = Array.isArray(fallbackRows)
            ? fallbackRows
                .filter((row): row is Record<string, unknown> => Boolean(row && typeof row === 'object'))
                .map(mapTuPostRowToSocialPost)
                .filter(
                  (post) =>
                    Boolean(post.id) &&
                    !post.removedByModeration &&
                    post.visibility === 'public' &&
                    (!post.mediaKey || post.mediaVerified),
                )
            : [];
          return { ok: true, posts: fallbackPosts };
        }
        const fallbackError = await readErrorDetail(publicFallback);
        lastStatus = publicFallback.status;
        lastDetail = fallbackError.detail || errInfo.detail;
        lastCode = fallbackError.code || errInfo.code;
        break;
      }

      lastStatus = res.status;
      lastDetail = errInfo.detail;
      lastCode = errInfo.code;

      const isMissingCol =
        res.status === 400 &&
        isMissingColumnErrorText(`${errInfo.code} ${errInfo.detail}`.trim());
      const isDeniedModerationCol =
        (res.status === 401 || res.status === 403) &&
        (errInfo.code === '42501' || /permission denied/i.test(errInfo.detail)) &&
        strategy.select !== PUBLIC_TU_POST_COLUMNS;

      if (isMissingCol || isDeniedModerationCol) {
        continue;
      }
      break;
    }

    if (publicFeedPosts) {
      console.warn(
        '[Talent Unbound] Authenticated feed enrichment failed; keeping the public feed.',
        lastStatus,
        lastCode,
        lastDetail,
      );
      return { ok: true, posts: publicFeedPosts };
    }

    const isInvalidApiKey = lastStatus === 401 && /invalid api key/i.test(lastDetail);
    const schemaHint = isInvalidApiKey
      ? ' Check VITE_SUPABASE_PUBLISHABLE_KEY for project zrrswraouvjceoacrkhw.'
      : lastStatus === 400 && /removed_by_moderation/i.test(lastDetail)
        ? ' Apply Supabase migration 20261230004000_tu_posts_schema_reconciliation.sql on project zrrswraouvjceoacrkhw.'
        : lastStatus === 401 && lastCode === '42501'
          ? ' Guest feed requires SELECT grant on public tu_posts columns.'
          : '';

    return {
      ok: false,
      error: lastDetail
        ? `Could not load feed (HTTP ${lastStatus}): ${lastDetail}${schemaHint}`
        : `Could not load production feed (HTTP ${lastStatus}).`,
    };
  } catch {
    return { ok: false, error: 'Network error loading production feed from Supabase.' };
  }
}

export async function createTextPostInSupabase(params: {
  caption: string;
  hashtags: string[];
  category?: string;
  visibility?: AudienceVisibility;
  allowComments?: boolean;
  allowDownloads?: boolean;
  monetizedAd?: boolean;
  soundTitle?: string | null;
  authorId: string;
  authorName?: string;
  authorHandle?: string;
  authorAvatar?: string | null;
  accessToken: string;
}): Promise<{ ok: true; post: SocialPost } | { ok: false; error: string }> {
  const cfg = resolveRuntimeSupabaseConfig();
  if (!cfg.isolated) {
    return { ok: false, error: cfg.error ?? 'Supabase project isolation blocked request.' };
  }
  if (!cfg.configured) {
    return {
      ok: false,
      error: 'Supabase client key is not configured.',
    };
  }
  const cleanJwt = params.accessToken.trim();
  if (!params.authorId || cleanJwt.length < 10) {
    return {
      ok: false,
      error: 'Sign in with a verified Talent Unbound account to publish posts.',
    };
  }

  const caption = params.caption.trim().slice(0, 1000);
  if (!caption) {
    return { ok: false, error: 'Write a caption before publishing.' };
  }

  const hashtags = (params.hashtags ?? [])
    .map((t) => String(t ?? '').trim())
    .filter((t) => t.length > 0 && t.length <= 48)
    .map((t) => (t.startsWith('#') ? t : `#${t}`))
    .slice(0, 20);
  const visibility: AudienceVisibility =
    params.visibility === 'followers' || params.visibility === 'private'
      ? params.visibility
      : 'public';
  const safeAvatar =
    params.authorAvatar && /^https:\/\//i.test(params.authorAvatar.trim())
      ? params.authorAvatar.trim().slice(0, 1024)
      : null;

  const payload: Record<string, unknown> = {
    author_id: params.authorId,
    author_name: (params.authorName || 'Creator').trim().slice(0, 80),
    author_handle: (params.authorHandle || '@creator').trim().slice(0, 32),
    author_avatar: safeAvatar,
    caption,
    hashtags: hashtags.length > 0 ? hashtags : ['#TalentUnbound'],
    sound_title: params.soundTitle ? params.soundTitle.trim().slice(0, 120) : null,
    media_type: 'TEXT',
    media_storage_provider: 'none',
    media_key: null,
    thumbnail_key: null,
    media_verified: false,
    category: (params.category || 'Creator').trim().slice(0, 48),
    visibility,
    allow_comments: params.allowComments !== false,
    allow_downloads: params.allowDownloads !== false,
    monetized_ad: Boolean(params.monetizedAd),
    moderation_status: 'ACTIVE',
    removed_by_moderation: false,
  };

  try {
    let lastStatus = 0;
    let lastDetail = '';
    for (let attempt = 0; attempt < 5; attempt++) {
      const res = await fetch(`${cfg.url}/rest/v1/${TALENT_UNBOUND_POSTS_TABLE}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Prefer: 'return=representation',
          apikey: cfg.anonKey,
          Authorization: `Bearer ${cleanJwt}`,
        },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const rows = (await res.json()) as unknown;
        const first = Array.isArray(rows) ? rows[0] : rows;
        if (!first || typeof first !== 'object') {
          return { ok: false, error: 'Server saved no post record.' };
        }
        return {
          ok: true,
          post: mapTuPostRowToSocialPost(first as Record<string, unknown>),
        };
      }

      lastStatus = res.status;
      try {
        const body = (await res.json()) as { message?: string; error?: string };
        lastDetail = String(body?.message || body?.error || '').trim();
      } catch {
        lastDetail = '';
      }

      if (res.status === 400 && isMissingColumnErrorText(lastDetail)) {
        const missingCol = extractMissingColumnName(lastDetail);
        if (missingCol && REMOVABLE_TEXT_POST_COLUMNS.has(missingCol) && missingCol in payload) {
          delete payload[missingCol];
          continue;
        }
      }
      break;
    }

    return {
      ok: false,
      error: lastDetail
        ? `Could not save post (HTTP ${lastStatus}): ${lastDetail}`
        : `Could not save post to Supabase (HTTP ${lastStatus}).`,
    };
  } catch {
    return { ok: false, error: 'Network error saving post to Talent Unbound.' };
  }
}

export function probeVideoDurationSeconds(file: File, timeoutMs = 10_000): Promise<number> {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined' || typeof URL === 'undefined') {
      reject(new Error('Video metadata inspection is unavailable in this runtime.'));
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(objectUrl);
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(
        new Error('Timed out reading video duration. Please try another MP4, MOV, or WebM file.'),
      );
    }, timeoutMs);

    video.onloadedmetadata = () => {
      if (settled) return;
      settled = true;
      const duration = video.duration;
      cleanup();
      if (!Number.isFinite(duration) || duration <= 0) {
        reject(new Error('Could not read video duration. Please select a valid video file.'));
        return;
      }
      resolve(duration);
    };

    video.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Unable to decode video file. Please select a valid MP4, MOV, or WebM video.'));
    };

    video.src = objectUrl;
  });
}

export function captureVideoThumbnailBlob(
  file: File,
  maxWidth = 720,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || typeof URL === 'undefined') {
      resolve(null);
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'auto';
    video.muted = true;
    video.playsInline = true;

    let done = false;
    const finish = (blob: Blob | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      video.onloadeddata = null;
      video.onseeked = null;
      video.onerror = null;
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(objectUrl);
      resolve(blob);
    };

    const timer = setTimeout(() => finish(null), 6_000);

    const drawFrame = () => {
      try {
        if (!video.videoWidth || !video.videoHeight) {
          finish(null);
          return;
        }
        const scale = Math.min(1, maxWidth / video.videoWidth);
        const width = Math.max(1, Math.round(video.videoWidth * scale));
        const height = Math.max(1, Math.round(video.videoHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(null);
          return;
        }
        ctx.drawImage(video, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            if (blob && blob.size > 0 && blob.size <= MAX_THUMBNAIL_UPLOAD_BYTES) {
              finish(blob);
            } else {
              finish(null);
            }
          },
          'image/jpeg',
          0.82,
        );
      } catch {
        finish(null);
      }
    };

    video.onloadeddata = () => {
      const targetTime = Math.min(0.4, Math.max(0, (video.duration || 0) * 0.1));
      if (targetTime > 0.05) {
        video.onseeked = drawFrame;
        try {
          video.currentTime = targetTime;
        } catch {
          drawFrame();
        }
      } else {
        drawFrame();
      }
    };

    video.onerror = () => finish(null);
    video.src = objectUrl;
  });
}

export function uploadFileToPresignedUrl(
  presignedUrl: string,
  body: Blob | File,
  contentType: string,
  onProgress?: (percent: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    let parsed: URL;
    try {
      parsed = new URL(presignedUrl);
    } catch {
      reject(new Error('Invalid Cloudflare R2 presigned upload URL.'));
      return;
    }
    if (parsed.protocol !== 'https:') {
      reject(new Error('Refused insecure non-HTTPS upload URL.'));
      return;
    }

    const xhr = new XMLHttpRequest();
    xhr.open('PUT', parsed.toString(), true);
    xhr.setRequestHeader('Content-Type', contentType);
    xhr.timeout = 1_800_000;

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        const pct = Math.min(100, Math.max(0, Math.round((evt.loaded / evt.total) * 100)));
        onProgress?.(pct);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve();
      } else {
        reject(
          new Error(
            `Cloudflare R2 upload failed (HTTP ${xhr.status}). Verify bucket CORS policy allows PUT requests with Content-Type.`,
          ),
        );
      }
    };

    xhr.onerror = () => {
      reject(
        new Error(
          'Network or CORS error uploading to Cloudflare R2. Confirm your R2 CORS rule allows PUT from this origin.',
        ),
      );
    };

    xhr.ontimeout = () => {
      reject(new Error('Video upload timed out. Please check your connection and try again.'));
    };

    xhr.send(body);
  });
}

export async function uploadVideoToR2AndCreatePost(params: {
  file: File;
  durationSeconds: number;
  thumbnailBlob?: Blob | null;
  caption: string;
  hashtags: string[];
  category?: string;
  visibility?: AudienceVisibility;
  allowComments?: boolean;
  allowDownloads?: boolean;
  monetizedAd?: boolean;
  soundTitle?: string | null;
  authorName?: string;
  authorHandle?: string;
  authorAvatar?: string | null;
  accessToken: string;
  onProgress?: (event: R2UploadProgressEvent) => void;
  deps?: R2ClientDeps;
}): Promise<R2UploadAndPostResult | R2UploadFailure> {
  const check = validateVideoForR2Upload(params.file, params.durationSeconds);
  if (!check.ok) {
    return {
      ok: false,
      code: 'VALIDATION_FAILED',
      error: check.error ?? 'Video failed validation.',
    };
  }
  if (!params.accessToken || params.accessToken.trim().length < 10) {
    return {
      ok: false,
      code: 'AUTH_REQUIRED',
      error: 'Sign in with a verified Talent Unbound account to upload videos.',
    };
  }

  const invoke = params.deps?.invoke ?? callTalentUnboundEdgeFunction;
  const putFile = params.deps?.putFile ?? uploadFileToPresignedUrl;
  const nowFn = params.deps?.now ?? Date.now;

  const videoContentType = check.normalizedMime || params.file.type.trim().toLowerCase();
  const validThumb =
    params.thumbnailBlob &&
    params.thumbnailBlob.size > 0 &&
    params.thumbnailBlob.size <= MAX_THUMBNAIL_UPLOAD_BYTES &&
    ALLOWED_THUMBNAIL_MIME_TYPES.has((params.thumbnailBlob.type || 'image/jpeg').toLowerCase())
      ? params.thumbnailBlob
      : null;

  params.onProgress?.({
    percent: 2,
    stage: 'preparing',
    message: 'Requesting private Cloudflare R2 upload link...',
  });

  const presignBody: Record<string, unknown> = {
    action: 'presign_upload',
    contentType: videoContentType,
    fileSizeBytes: params.file.size,
    durationSeconds: params.durationSeconds,
  };
  if (validThumb) {
    presignBody.thumbnailContentType = (validThumb.type || 'image/jpeg').toLowerCase();
    presignBody.thumbnailSizeBytes = validThumb.size;
  }

  const presignRes = await invoke<R2PresignUploadResponse>(TALENT_UNBOUND_R2_MEDIA_FUNCTION, {
    accessToken: params.accessToken,
    body: presignBody,
    timeoutMs: 20_000,
  });

  const presign = presignRes.data;
  if (
    !presignRes.ok ||
    !presign?.ok ||
    !presign.videoUploadUrl ||
    !presign.videoUploadUrl.startsWith('https://') ||
    !isSafePrivateR2Key(presign.videoKey)
  ) {
    return {
      ok: false,
      code: 'PRESIGN_FAILED',
      error: presignRes.error ?? 'Could not obtain a private Cloudflare R2 upload URL.',
    };
  }

  try {
    await putFile(
      presign.videoUploadUrl,
      params.file,
      presign.videoContentType || videoContentType,
      (pct) => {
        params.onProgress?.({
          percent: Math.round(5 + pct * 0.72),
          stage: 'uploading_video',
          message: `Uploading video securely to Cloudflare R2... ${pct}%`,
        });
      },
    );
  } catch (err) {
    return {
      ok: false,
      code: 'UPLOAD_FAILED',
      error: err instanceof Error ? err.message : 'Cloudflare R2 video upload failed.',
    };
  }

  let uploadedThumbKey: string | null = null;
  if (
    validThumb &&
    presign.thumbnailUploadUrl &&
    presign.thumbnailUploadUrl.startsWith('https://') &&
    presign.thumbnailKey &&
    isSafePrivateR2Key(presign.thumbnailKey)
  ) {
    params.onProgress?.({
      percent: 79,
      stage: 'uploading_thumbnail',
      message: 'Uploading video cover thumbnail...',
    });
    try {
      await putFile(
        presign.thumbnailUploadUrl,
        validThumb,
        presign.thumbnailContentType || (validThumb.type || 'image/jpeg').toLowerCase(),
        (pct) => {
          params.onProgress?.({
            percent: Math.round(79 + pct * 0.06),
            stage: 'uploading_thumbnail',
            message: `Uploading cover thumbnail... ${pct}%`,
          });
        },
      );
      uploadedThumbKey = presign.thumbnailKey;
    } catch {
      // Thumbnail failure is non-fatal; video itself is uploaded and verified strictly.
      uploadedThumbKey = null;
    }
  }

  params.onProgress?.({
    percent: 87,
    stage: 'verifying',
    message: 'Verifying video inside private Cloudflare R2...',
  });

  const verifyRes = await invoke<R2VerifyUploadResponse>(TALENT_UNBOUND_R2_MEDIA_FUNCTION, {
    accessToken: params.accessToken,
    body: {
      action: 'verify_upload',
      videoKey: presign.videoKey,
      thumbnailKey: uploadedThumbKey,
    },
    timeoutMs: 20_000,
  });

  if (!verifyRes.ok || !verifyRes.data?.ok || !verifyRes.data.verified) {
    return {
      ok: false,
      code: 'VERIFY_FAILED',
      error: verifyRes.error ?? 'Uploaded video could not be verified in private Cloudflare R2.',
    };
  }

  const verifiedThumbKey = verifyRes.data.thumbnailVerified
    ? verifyRes.data.thumbnailKey
    : null;

  params.onProgress?.({
    percent: 93,
    stage: 'saving_post',
    message: 'Publishing verified post to Talent Unbound...',
  });

  const createRes = await invoke<R2CreatePostResponse>(TALENT_UNBOUND_R2_MEDIA_FUNCTION, {
    accessToken: params.accessToken,
    body: {
      action: 'create_post',
      videoKey: presign.videoKey,
      thumbnailKey: verifiedThumbKey,
      durationSeconds: params.durationSeconds,
      caption: params.caption,
      hashtags: params.hashtags,
      category: params.category ?? 'Creator',
      visibility: params.visibility ?? 'public',
      allowComments: params.allowComments !== false,
      allowDownloads: params.allowDownloads !== false,
      monetizedAd: Boolean(params.monetizedAd),
      soundTitle: params.soundTitle ?? null,
      authorName: params.authorName,
      authorHandle: params.authorHandle,
      authorAvatar: params.authorAvatar ?? null,
    },
    timeoutMs: 20_000,
  });

  if (
    !createRes.ok ||
    !createRes.data?.ok ||
    !createRes.data.post ||
    !createRes.data.playbackUrl
  ) {
    return {
      ok: false,
      code: 'CREATE_POST_FAILED',
      error: createRes.error ?? 'Could not save verified post to public.tu_posts.',
    };
  }

  const nowMs = nowFn();
  const expiresAt = nowMs + Math.max(60_000, Number(createRes.data.expiresInSeconds || 900) * 1000);
  setCachedSignedPlaybackUrl(presign.videoKey, createRes.data.playbackUrl, expiresAt, nowMs);
  if (verifiedThumbKey && createRes.data.thumbnailPlaybackUrl) {
    setCachedSignedPlaybackUrl(
      verifiedThumbKey,
      createRes.data.thumbnailPlaybackUrl,
      expiresAt,
      nowMs,
    );
  }

  const mappedPost = mapTuPostRowToSocialPost(createRes.data.post);
  params.onProgress?.({
    percent: 100,
    stage: 'done',
    message: 'Video uploaded, verified & published!',
  });

  return {
    ok: true,
    post: mappedPost,
    playbackUrl: createRes.data.playbackUrl,
    thumbnailPlaybackUrl: createRes.data.thumbnailPlaybackUrl ?? null,
    videoKey: presign.videoKey,
    thumbnailKey: verifiedThumbKey,
  };
}

export async function deleteProductionPostFromSupabase(params: {
  postId: string;
  mediaKey?: string | null;
  thumbnailKey?: string | null;
  accessToken: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const cfg = resolveRuntimeSupabaseConfig();
  if (!cfg.isolated || !cfg.configured) {
    return { ok: false, error: 'Supabase configuration is unavailable.' };
  }
  const cleanJwt = params.accessToken.trim();
  if (!params.postId || cleanJwt.length < 10) {
    return { ok: false, error: 'Sign in required to delete this post.' };
  }

  try {
    const encodedId = encodeURIComponent(params.postId);
    const res = await fetch(`${cfg.url}/rest/v1/${TALENT_UNBOUND_POSTS_TABLE}?id=eq.${encodedId}`, {
      method: 'DELETE',
      headers: {
        apikey: cfg.anonKey,
        Authorization: `Bearer ${cleanJwt}`,
      },
    });
    if (!res.ok) {
      return { ok: false, error: `Could not delete post (HTTP ${res.status}).` };
    }
    if (params.mediaKey && isSafePrivateR2Key(params.mediaKey)) {
      await callTalentUnboundEdgeFunction(TALENT_UNBOUND_R2_MEDIA_FUNCTION, {
        accessToken: cleanJwt,
        body: { action: 'delete_media', objectKey: params.mediaKey },
        timeoutMs: 15_000,
      }).catch(() => {});
    }
    if (params.thumbnailKey && isSafePrivateR2Key(params.thumbnailKey)) {
      await callTalentUnboundEdgeFunction(TALENT_UNBOUND_R2_MEDIA_FUNCTION, {
        accessToken: cleanJwt,
        body: { action: 'delete_media', objectKey: params.thumbnailKey },
        timeoutMs: 15_000,
      }).catch(() => {});
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error deleting post from Supabase.' };
  }
}
