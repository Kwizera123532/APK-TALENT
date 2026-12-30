import {
  ROLE_RANK,
  getAdminClient,
  getCorsHeaders,
  getUserRoleState,
  jsonResponse,
  verifyAuthenticatedUser,
} from '../_shared/security.ts';
import {
  createR2PresignedGetUrl,
  isSafeR2ObjectKey,
} from '../_shared/r2Signer.ts';

/**
 * TALENT UNBOUND — Global Video Sharing, Crawler OG Metadata & Share Analytics
 *
 * Endpoints:
 *   GET  ?videoId=<uuid>&format=html  -> Server-rendered HTML with OG/Twitter meta tags
 *   GET  ?videoId=<uuid>              -> Public safe JSON video metadata (or 403/404)
 *   POST { action: 'get_video', videoId }
 *   POST { action: 'record_share', videoId, destination, eventType, anonSessionId?, idempotencyKey? }
 *   POST { action: 'record_visit', videoId, anonSessionId?, idempotencyKey? }
 *   POST { action: 'get_creator_analytics', scope?: 'self' | 'platform' } (auth required)
 */

const OFFICIAL_SHARE_BASE_URL = 'https://www.grseirefugeesports.org/talent-unbound';
const FALLBACK_OG_IMAGE = 'https://www.grseirefugeesports.org/talent-unbound/pwa-512x512.png';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SESSION_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;

const VALID_DESTINATIONS = new Set([
  'native', 'whatsapp', 'facebook', 'messenger', 'telegram', 'x', 'reddit',
  'email', 'sms', 'copy_link', 'instagram', 'tiktok', 'snapchat',
  'download_share', 'landing_page', 'other',
]);

const VALID_SHARE_EVENT_TYPES = new Set([
  'share_click', 'share_complete', 'copy_link',
]);

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function signThumbnailIfAvailable(thumbnailKey: string | null): Promise<string | null> {
  if (!thumbnailKey || !isSafeR2ObjectKey(thumbnailKey)) return null;
  const accountId = (Deno.env.get('CLOUDFLARE_ACCOUNT_ID') ?? '').trim();
  const accessKeyId = (Deno.env.get('R2_ACCESS_KEY_ID') ?? '').trim();
  const secretAccessKey = (Deno.env.get('R2_SECRET_ACCESS_KEY') ?? '').trim();
  const bucketName = (Deno.env.get('R2_BUCKET_NAME') ?? '').trim();
  const endpoint = (Deno.env.get('R2_ENDPOINT') ?? '').trim();
  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName || !endpoint) {
    return null;
  }
  try {
    const signed = await createR2PresignedGetUrl({
      accountId,
      accessKeyId,
      secretAccessKey,
      bucketName,
      endpoint,
      objectKey: thumbnailKey,
      expiresInSeconds: 3600,
    });
    return signed.downloadUrl;
  } catch {
    return null;
  }
}

function buildCrawlerHtml(meta: {
  title: string;
  description: string;
  imageUrl: string;
  shareUrl: string;
  type?: string;
}): string {
  const t = escapeHtml(meta.title);
  const d = escapeHtml(meta.description);
  const img = escapeHtml(meta.imageUrl);
  const url = escapeHtml(meta.shareUrl);
  const ogType = escapeHtml(meta.type ?? 'video.other');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${t}</title>
  <meta name="description" content="${d}" />
  <meta property="og:site_name" content="Talent Unbound" />
  <meta property="og:title" content="${t}" />
  <meta property="og:description" content="${d}" />
  <meta property="og:image" content="${img}" />
  <meta property="og:url" content="${url}" />
  <meta property="og:type" content="${ogType}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${t}" />
  <meta name="twitter:description" content="${d}" />
  <meta name="twitter:image" content="${img}" />
  <link rel="canonical" href="${url}" />
</head>
<body style="background:#000;color:#fff;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center">
  <main style="max-width:440px">
    <h1 style="font-size:20px;margin:0 0 8px">${t}</h1>
    <p style="color:#b8a9cc;font-size:14px;margin:0 0 20px">${d}</p>
    <a href="${url}" style="display:inline-block;background:#ec008c;color:#fff;text-decoration:none;font-weight:700;padding:12px 24px;border-radius:999px">Watch on Talent Unbound</a>
  </main>
</body>
</html>`;
}

async function loadPublicVideo(
  admin: ReturnType<typeof getAdminClient>,
  videoId: string,
  callerUserId: string | null,
  callerIsMod: boolean,
) {
  const { data: row, error } = await admin
    .from('tu_posts')
    .select('*')
    .eq('id', videoId)
    .maybeSingle();

  if (error || !row) {
    return { status: 'not_found' as const, post: null, thumbnailUrl: null };
  }
  const r = row as Record<string, unknown>;
  const vis = String(r.visibility ?? '').trim().toLowerCase();
  const modStatus = String(r.moderation_status ?? '').trim().toUpperCase();
  const isRemoved =
    r.removed_by_moderation === true ||
    modStatus === 'REMOVED' ||
    modStatus === 'HIDDEN';
  const isOwner = Boolean(callerUserId && r.author_id === callerUserId);
  const isPublic = vis === 'public' && !isRemoved;
  if (!isPublic && !isOwner && !callerIsMod) {
    return {
      status: isRemoved ? ('unavailable' as const) : ('private' as const),
      post: null,
      thumbnailUrl: null,
    };
  }

  const thumbnailUrl = isPublic
    ? await signThumbnailIfAvailable(typeof r.thumbnail_key === 'string' ? r.thumbnail_key : null)
    : null;
  return { status: 'ok' as const, post: row, thumbnailUrl };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  }

  let admin;
  try {
    admin = getAdminClient();
  } catch {
    return jsonResponse(req, 500, { ok: false, error: 'Server Supabase configuration is unavailable.' });
  }

  if (req.method === 'GET') {
    const reqUrl = new URL(req.url);
    const videoId = String(reqUrl.searchParams.get('videoId') ?? '').trim();
    const format = String(reqUrl.searchParams.get('format') ?? 'json').trim().toLowerCase();

    if (!UUID_RE.test(videoId)) {
      if (format === 'html') {
        return new Response(
          buildCrawlerHtml({
            title: 'Video Not Found | Talent Unbound',
            description: 'This video link is invalid or unavailable on Talent Unbound.',
            imageUrl: FALLBACK_OG_IMAGE,
            shareUrl: OFFICIAL_SHARE_BASE_URL,
            type: 'website',
          }),
          { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-Content-Type-Options': 'nosniff' } },
        );
      }
      return jsonResponse(req, 400, { ok: false, status: 'not_found', error: 'Invalid video ID.' });
    }

    const loaded = await loadPublicVideo(admin, videoId, null, false);
    const shareUrl = `${OFFICIAL_SHARE_BASE_URL}/video/${encodeURIComponent(videoId)}`;

    if (loaded.status !== 'ok' || !loaded.post) {
      if (format === 'html') {
        return new Response(
          buildCrawlerHtml({
            title: 'Video Unavailable | Talent Unbound',
            description: 'This video is private, deleted, or unavailable on Talent Unbound.',
            imageUrl: FALLBACK_OG_IMAGE,
            shareUrl,
            type: 'website',
          }),
          { status: loaded.status === 'private' ? 403 : 404, headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-Content-Type-Options': 'nosniff' } },
        );
      }
      return jsonResponse(req, loaded.status === 'private' ? 403 : 404, {
        ok: false,
        status: loaded.status,
        error: 'This video is private, deleted, or unavailable.',
      });
    }

    const title = `${loaded.post.author_name} on Talent Unbound`;
    const desc = String(loaded.post.caption || 'Watch this video on Talent Unbound.').slice(0, 180);
    const imageUrl = loaded.thumbnailUrl ?? FALLBACK_OG_IMAGE;

    if (format === 'html') {
      return new Response(
        buildCrawlerHtml({ title, description: desc, imageUrl, shareUrl, type: 'video.other' }),
        {
          status: 200,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'public, max-age=120',
            'X-Content-Type-Options': 'nosniff',
          },
        },
      );
    }

    return jsonResponse(req, 200, {
      ok: true,
      status: 'ok',
      shareUrl,
      og: { title, description: desc, imageUrl, url: shareUrl, type: 'video.other' },
      post: loaded.post,
      thumbnailUrl: loaded.thumbnailUrl,
    });
  }

  if (req.method !== 'POST') {
    return jsonResponse(req, 405, { ok: false, error: 'Method not allowed.' });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse(req, 400, { ok: false, error: 'Invalid JSON request body.' });
  }

  const action = String(body.action ?? '').trim().toLowerCase();

  // 1. GET SHAREABLE VIDEO
  if (action === 'get_video') {
    const videoId = String(body.videoId ?? '').trim();
    if (!UUID_RE.test(videoId)) {
      return jsonResponse(req, 404, { ok: false, status: 'not_found', error: 'Invalid video ID.' });
    }
    const caller = await verifyAuthenticatedUser(req, admin);
    const roleState = caller ? await getUserRoleState(admin, caller.userId) : null;
    const isMod = Boolean(roleState && !roleState.suspended && ROLE_RANK[roleState.role] >= ROLE_RANK.MODERATOR);
    const loaded = await loadPublicVideo(admin, videoId, caller?.userId ?? null, isMod);
    if (loaded.status !== 'ok' || !loaded.post) {
      return jsonResponse(req, loaded.status === 'private' ? 403 : 404, {
        ok: false,
        status: loaded.status,
        error: loaded.status === 'private'
          ? 'This video is private and cannot be viewed.'
          : 'This video is unavailable or has been deleted.',
      });
    }
    return jsonResponse(req, 200, {
      ok: true,
      status: 'ok',
      shareUrl: `${OFFICIAL_SHARE_BASE_URL}/video/${encodeURIComponent(videoId)}`,
      post: loaded.post,
      thumbnailUrl: loaded.thumbnailUrl,
    });
  }

  // 2. RECORD SHARE OR VISIT EVENT
  if (action === 'record_share' || action === 'record_visit') {
    const videoId = String(body.videoId ?? '').trim();
    if (!UUID_RE.test(videoId)) {
      return jsonResponse(req, 400, { ok: false, error: 'Invalid video ID.' });
    }

    const eventType = action === 'record_visit'
      ? 'share_visit'
      : String(body.eventType ?? 'share_click').trim().toLowerCase();
    if (action === 'record_share' && !VALID_SHARE_EVENT_TYPES.has(eventType)) {
      return jsonResponse(req, 400, { ok: false, error: 'Invalid share event type.' });
    }

    const destination = action === 'record_visit'
      ? 'landing_page'
      : String(body.destination ?? 'other').trim().toLowerCase();
    if (!VALID_DESTINATIONS.has(destination)) {
      return jsonResponse(req, 400, { ok: false, error: 'Unsupported share destination.' });
    }

    const rawAnon = typeof body.anonSessionId === 'string' ? body.anonSessionId.trim() : '';
    const anonSessionId = SESSION_ID_RE.test(rawAnon) ? rawAnon : null;
    const rawIdem = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
    const idempotencyKey = rawIdem.length >= 8 && rawIdem.length <= 128 ? rawIdem : null;

    const caller = await verifyAuthenticatedUser(req, admin);

    const { data, error } = await admin.rpc('tu_record_video_share_event', {
      p_video_id: videoId,
      p_event_type: eventType,
      p_destination: destination,
      p_actor_user_id: caller?.userId ?? null,
      p_anon_session_id: anonSessionId,
      p_idempotency_key: idempotencyKey,
    });
    if (error) {
      console.error('tu-video-share record failed:', error.message);
      return jsonResponse(req, 500, { ok: false, error: 'Could not record share event.' });
    }

    const row = Array.isArray(data) ? data[0] : data;
    return jsonResponse(req, 200, {
      ok: true,
      recorded: Boolean(row?.recorded),
      duplicate: Boolean(row?.duplicate),
      rateLimited: Boolean(row?.rate_limited),
      sharesCount: Number(row?.shares_count ?? 0),
      reason: String(row?.reason ?? 'ok'),
    });
  }

  // 3. CREATOR OR ADMIN SHARE ANALYTICS (JWT required)
  if (action === 'get_creator_analytics') {
    const caller = await verifyAuthenticatedUser(req, admin);
    if (!caller) {
      return jsonResponse(req, 401, { ok: false, error: 'Authentication required to view share analytics.' });
    }
    const roleState = await getUserRoleState(admin, caller.userId);
    if (roleState.suspended) {
      return jsonResponse(req, 403, { ok: false, error: 'Account is suspended.' });
    }

    const scope = String(body.scope ?? 'self').trim().toLowerCase();
    const isAdmin = ROLE_RANK[roleState.role] >= ROLE_RANK.ADMIN;
    if (scope === 'platform' && !isAdmin) {
      return jsonResponse(req, 403, { ok: false, error: 'Admin permission required for platform-wide share analytics.' });
    }

    const { data, error } = await admin.rpc('tu_get_video_share_analytics', {
      p_creator_id: scope === 'platform' ? null : caller.userId,
    });
    if (error) {
      console.error('tu-video-share analytics failed:', error.message);
      return jsonResponse(req, 500, { ok: false, error: 'Could not load share analytics.' });
    }
    return jsonResponse(req, 200, {
      ok: true,
      scope: scope === 'platform' ? 'platform' : 'self',
      analytics: data ?? {
        totalShares: 0,
        totalShareClicks: 0,
        totalCopyLinks: 0,
        totalVisits: 0,
        sharesByPlatform: {},
        topVideos: [],
      },
    });
  }

  return jsonResponse(req, 400, { ok: false, error: 'Unsupported tu-video-share action.' });
});
