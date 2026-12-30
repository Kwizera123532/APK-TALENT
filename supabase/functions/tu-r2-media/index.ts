import {
  ROLE_RANK,
  getAdminClient,
  getCorsHeaders,
  getUserRoleState,
  jsonResponse,
  verifyAuthenticatedUser,
} from '../_shared/security.ts';
import {
  ALLOWED_R2_THUMBNAIL_CONTENT_TYPES,
  ALLOWED_R2_VIDEO_CONTENT_TYPES,
  R2_MAX_THUMBNAIL_BYTES,
  R2_MAX_VIDEO_BYTES,
  R2_MAX_VIDEO_DURATION_SECONDS,
  R2_PRESIGN_PLAYBACK_EXPIRES_SECONDS,
  R2_PRESIGN_UPLOAD_EXPIRES_SECONDS,
  createR2PresignedGetUrl,
  createR2PresignedPutUrl,
  deleteR2Object,
  headR2Object,
  isSafeR2ObjectKey,
  resolveR2EndpointHost,
} from '../_shared/r2Signer.ts';

/**
 * TALENT UNBOUND — Private Cloudflare R2 Media Gateway (`tu-r2-media`)
 *
 * The ONLY backend gateway for the private Cloudflare R2 bucket (`talent-unbound-videos`).
 * Uses the exact existing Supabase Edge Function Secrets:
 *   - CLOUDFLARE_ACCOUNT_ID
 *   - R2_ACCESS_KEY_ID
 *   - R2_SECRET_ACCESS_KEY
 *   - R2_BUCKET_NAME
 *   - R2_ENDPOINT
 *
 * No public bucket access and NO R2_PUBLIC_BASE_URL / VITE_R2_PUBLIC_BASE_URL required.
 * Enforces max 100 MB video size and max 180-second duration.
 *
 * Supported POST actions:
 *   - `presign_upload`   (auth required)  -> signed PUT URL for video + optional thumbnail
 *   - `verify_upload`    (auth required)  -> server HEAD check confirming object exists & valid
 *   - `create_post`      (auth required)  -> server HEAD verify + insert into public.tu_posts
 *   - `presign_playback` (public for public tu_posts; auth for owner/moderator private posts)
 *   - `delete_media`     (auth owner or admin+) -> delete private R2 object
 */

interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  endpoint: string;
}

function readR2Config(): { config: R2Config | null; missing: string[] } {
  const accountId = (Deno.env.get('CLOUDFLARE_ACCOUNT_ID') ?? '').trim();
  const accessKeyId = (Deno.env.get('R2_ACCESS_KEY_ID') ?? '').trim();
  const secretAccessKey = (Deno.env.get('R2_SECRET_ACCESS_KEY') ?? '').trim();
  const bucketName = (Deno.env.get('R2_BUCKET_NAME') ?? '').trim();
  const endpoint = (Deno.env.get('R2_ENDPOINT') ?? '').trim();

  const missing: string[] = [];
  if (!accountId) missing.push('CLOUDFLARE_ACCOUNT_ID');
  if (!accessKeyId) missing.push('R2_ACCESS_KEY_ID');
  if (!secretAccessKey) missing.push('R2_SECRET_ACCESS_KEY');
  if (!bucketName) missing.push('R2_BUCKET_NAME');
  if (!endpoint) missing.push('R2_ENDPOINT');

  if (missing.length > 0) {
    return { config: null, missing };
  }

  return {
    config: { accountId, accessKeyId, secretAccessKey, bucketName, endpoint },
    missing: [],
  };
}

function isOwnedByUser(objectKey: string, userId: string): boolean {
  return (
    objectKey.startsWith(`videos/${userId}/`) ||
    objectKey.startsWith(`thumbnails/${userId}/`)
  );
}

function sanitizeHashtags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return ['#TalentUnbound'];
  const cleaned = raw
    .map((t) => String(t ?? '').trim())
    .filter((t) => t.length > 0 && t.length <= 48)
    .map((t) => (t.startsWith('#') ? t : `#${t}`))
    .slice(0, 20);
  return cleaned.length > 0 ? cleaned : ['#TalentUnbound'];
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return jsonResponse(req, 405, { ok: false, error: 'Method not allowed. Use POST.' });
  }

  let admin;
  try {
    admin = getAdminClient();
  } catch {
    return jsonResponse(req, 500, { ok: false, error: 'Server Supabase configuration is unavailable.' });
  }

  const { config: r2, missing } = readR2Config();
  if (!r2) {
    return jsonResponse(req, 503, {
      ok: false,
      code: 'R2_SECRETS_MISSING',
      missingSecrets: missing,
      error: `Private Cloudflare R2 is missing required Supabase Edge Function secret(s): ${missing.join(', ')}. Add them once in Supabase Edge Function Secrets for project zrrswraouvjceoacrkhw.`,
    });
  }

  try {
    resolveR2EndpointHost(r2.accountId, r2.endpoint);
  } catch (err) {
    return jsonResponse(req, 503, {
      ok: false,
      code: 'R2_ENDPOINT_INVALID',
      error: err instanceof Error ? err.message : 'Invalid R2_ENDPOINT configuration.',
    });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse(req, 400, { ok: false, error: 'Invalid JSON request body.' });
  }

  const action = String(body.action ?? '').trim().toLowerCase();

  // ---------------------------------------------------------------------------
  // 1. PRESIGN PLAYBACK (public for public tu_posts; auth for owner/moderator)
  // ---------------------------------------------------------------------------
  if (action === 'presign_playback') {
    const objectKey = String(body.objectKey ?? body.videoKey ?? '').trim();
    if (!isSafeR2ObjectKey(objectKey)) {
      return jsonResponse(req, 400, {
        ok: false,
        code: 'INVALID_OBJECT_KEY',
        error: 'Invalid private R2 media key.',
      });
    }

    const caller = await verifyAuthenticatedUser(req, admin);
    const callerRole = caller ? await getUserRoleState(admin, caller.userId) : null;
    const isMod = Boolean(
      callerRole && !callerRole.suspended && ROLE_RANK[callerRole.role] >= ROLE_RANK.MODERATOR,
    );
    const isOwner = Boolean(caller && isOwnedByUser(objectKey, caller.userId));

    // Non-owner, non-moderator requests MUST correspond to a public, non-removed tu_posts row
    if (!isOwner && !isMod) {
      const candidateColumns = objectKey.startsWith('thumbnails/')
        ? ['thumbnail_key']
        : ['media_key', 'r2_object_key', 'media_path'];

      let matchedRows: Array<Record<string, unknown>> = [];
      let hadNonColumnQueryError = false;

      for (const col of candidateColumns) {
        const { data: rows, error: postErr } = await admin
          .from('tu_posts')
          .select('*')
          .eq(col, objectKey)
          .limit(5);

        if (postErr) {
          const code = String((postErr as { code?: unknown }).code ?? '').toUpperCase();
          const msg = String(postErr.message ?? '').toLowerCase();
          const isMissingCol =
            code === '42703' ||
            code === 'PGRST204' ||
            msg.includes('does not exist') ||
            msg.includes('could not find the');
          if (!isMissingCol) {
            hadNonColumnQueryError = true;
          }
          continue;
        }
        if (Array.isArray(rows) && rows.length > 0) {
          matchedRows = rows.filter(
            (r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'),
          );
          break;
        }
      }

      if (matchedRows.length === 0) {
        return jsonResponse(req, hadNonColumnQueryError ? 500 : 403, {
          ok: false,
          code: hadNonColumnQueryError ? 'POST_QUERY_ERROR' : 'POST_NOT_FOUND',
          error: hadNonColumnQueryError
            ? 'Could not verify video visibility right now.'
            : 'This private video is not linked to a public post.',
        });
      }

      const isRowPublicActive = (rowObj: Record<string, unknown>): boolean => {
        const vis = String(rowObj.visibility ?? '').trim().toLowerCase();
        const modStatus = String(rowObj.moderation_status ?? '').trim().toUpperCase();
        const isRemoved =
          rowObj.removed_by_moderation === true ||
          Boolean(rowObj.removed_at) ||
          modStatus === 'REMOVED' ||
          modStatus === 'HIDDEN';
        return vis === 'public' && !isRemoved;
      };

      const hasPublicActiveRow = matchedRows.some(isRowPublicActive);
      if (!hasPublicActiveRow) {
        const anyRemoved = matchedRows.some((rowObj) => {
          const modStatus = String(rowObj.moderation_status ?? '').trim().toUpperCase();
          return (
            rowObj.removed_by_moderation === true ||
            Boolean(rowObj.removed_at) ||
            modStatus === 'REMOVED' ||
            modStatus === 'HIDDEN'
          );
        });
        return jsonResponse(req, 403, {
          ok: false,
          code: anyRemoved ? 'POST_REMOVED' : 'PLAYBACK_FORBIDDEN',
          error: anyRemoved
            ? 'This video has been removed by moderation.'
            : 'This private video is not publicly available for playback.',
        });
      }
    }

    try {
      const signed = await createR2PresignedGetUrl({
        accountId: r2.accountId,
        accessKeyId: r2.accessKeyId,
        secretAccessKey: r2.secretAccessKey,
        bucketName: r2.bucketName,
        endpoint: r2.endpoint,
        objectKey,
        expiresInSeconds: R2_PRESIGN_PLAYBACK_EXPIRES_SECONDS,
      });

      return jsonResponse(req, 200, {
        ok: true,
        objectKey,
        playbackUrl: signed.downloadUrl,
        expiresInSeconds: signed.expiresInSeconds,
        expiresAt: Date.now() + signed.expiresInSeconds * 1000,
      });
    } catch (err) {
      console.error('tu-r2-media playback sign error:', err instanceof Error ? err.message : 'unknown');
      return jsonResponse(req, 500, { ok: false, error: 'Failed to sign private playback URL.' });
    }
  }

  // All remaining actions require a verified Supabase Auth user in good standing.
  const user = await verifyAuthenticatedUser(req, admin);
  if (!user) {
    return jsonResponse(req, 401, {
      ok: false,
      code: 'AUTH_REQUIRED',
      error: 'Authentication required for private Cloudflare R2 uploads and management.',
    });
  }

  const roleState = await getUserRoleState(admin, user.userId);
  if (roleState.suspended) {
    return jsonResponse(req, 403, {
      ok: false,
      code: 'ACCOUNT_SUSPENDED',
      error: 'Your account is suspended from uploading or modifying media.',
    });
  }

  // ---------------------------------------------------------------------------
  // 2. PRESIGN UPLOAD (100 MB & 180s limits enforced strictly server-side)
  // ---------------------------------------------------------------------------
  if (action === 'presign_upload') {
    const contentType = String(body.contentType ?? '').trim().toLowerCase();
    const videoExt = ALLOWED_R2_VIDEO_CONTENT_TYPES[contentType];
    if (!videoExt) {
      return jsonResponse(req, 400, {
        ok: false,
        code: 'INVALID_VIDEO_TYPE',
        error: 'Unsupported video format. Please upload an MP4, MOV, or WebM video.',
      });
    }

    const fileSizeBytes = Number(body.fileSizeBytes);
    if (!Number.isFinite(fileSizeBytes) || fileSizeBytes <= 0) {
      return jsonResponse(req, 400, {
        ok: false,
        code: 'INVALID_FILE_SIZE',
        error: 'Video file size must be greater than 0 bytes.',
      });
    }
    if (fileSizeBytes > R2_MAX_VIDEO_BYTES) {
      const sizeMb = (fileSizeBytes / (1024 * 1024)).toFixed(1);
      return jsonResponse(req, 400, {
        ok: false,
        code: 'VIDEO_TOO_LARGE',
        error: `Video is ${sizeMb} MB, which exceeds the 100 MB maximum upload limit.`,
      });
    }

    const durationSeconds = Number(body.durationSeconds);
    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
      return jsonResponse(req, 400, {
        ok: false,
        code: 'INVALID_DURATION',
        error: 'Valid video duration is required (maximum 180 seconds).',
      });
    }
    if (durationSeconds > R2_MAX_VIDEO_DURATION_SECONDS) {
      return jsonResponse(req, 400, {
        ok: false,
        code: 'VIDEO_TOO_LONG',
        error: `Video is ${Math.ceil(durationSeconds)}s long, which exceeds the 180-second maximum limit.`,
      });
    }

    const videoId = crypto.randomUUID();
    const videoKey = `videos/${user.userId}/${videoId}.${videoExt}`;

    let thumbnailKey: string | null = null;
    let thumbnailContentType: string | null = null;
    if (body.thumbnailContentType) {
      const rawThumb = String(body.thumbnailContentType).trim().toLowerCase();
      const thumbExt = ALLOWED_R2_THUMBNAIL_CONTENT_TYPES[rawThumb];
      const thumbSize = Number(body.thumbnailSizeBytes ?? 0);
      if (!thumbExt) {
        return jsonResponse(req, 400, {
          ok: false,
          code: 'INVALID_THUMBNAIL_TYPE',
          error: 'Unsupported thumbnail format. Use JPEG, PNG, or WebP.',
        });
      }
      if (!Number.isFinite(thumbSize) || thumbSize <= 0 || thumbSize > R2_MAX_THUMBNAIL_BYTES) {
        return jsonResponse(req, 400, {
          ok: false,
          code: 'THUMBNAIL_TOO_LARGE',
          error: 'Thumbnail exceeds the 5 MB maximum upload limit.',
        });
      }
      thumbnailKey = `thumbnails/${user.userId}/${videoId}.${thumbExt}`;
      thumbnailContentType = rawThumb;
    }

    try {
      const videoSigned = await createR2PresignedPutUrl({
        accountId: r2.accountId,
        accessKeyId: r2.accessKeyId,
        secretAccessKey: r2.secretAccessKey,
        bucketName: r2.bucketName,
        endpoint: r2.endpoint,
        objectKey: videoKey,
        contentType,
        expiresInSeconds: R2_PRESIGN_UPLOAD_EXPIRES_SECONDS,
      });

      let thumbnailUploadUrl: string | null = null;
      if (thumbnailKey && thumbnailContentType) {
        const thumbSigned = await createR2PresignedPutUrl({
          accountId: r2.accountId,
          accessKeyId: r2.accessKeyId,
          secretAccessKey: r2.secretAccessKey,
          bucketName: r2.bucketName,
          endpoint: r2.endpoint,
          objectKey: thumbnailKey,
          contentType: thumbnailContentType,
          expiresInSeconds: R2_PRESIGN_UPLOAD_EXPIRES_SECONDS,
        });
        thumbnailUploadUrl = thumbSigned.uploadUrl;
      }

      return jsonResponse(req, 200, {
        ok: true,
        videoUploadUrl: videoSigned.uploadUrl,
        videoKey,
        videoContentType: contentType,
        thumbnailUploadUrl,
        thumbnailKey,
        thumbnailContentType,
        maxBytes: R2_MAX_VIDEO_BYTES,
        maxDurationSeconds: R2_MAX_VIDEO_DURATION_SECONDS,
        expiresInSeconds: videoSigned.expiresInSeconds,
      });
    } catch (err) {
      console.error('tu-r2-media presign_upload failed:', err instanceof Error ? err.message : 'unknown');
      return jsonResponse(req, 500, {
        ok: false,
        error: 'Could not generate private Cloudflare R2 upload URL.',
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 3. VERIFY UPLOAD (server HEAD check against private bucket)
  // ---------------------------------------------------------------------------
  if (action === 'verify_upload') {
    const videoKey = String(body.videoKey ?? '').trim();
    if (!isSafeR2ObjectKey(videoKey) || !videoKey.startsWith(`videos/${user.userId}/`)) {
      return jsonResponse(req, 403, {
        ok: false,
        code: 'INVALID_OR_FORBIDDEN_KEY',
        error: 'Video key is invalid or does not belong to your account.',
      });
    }

    const videoHead = await headR2Object({
      accountId: r2.accountId,
      accessKeyId: r2.accessKeyId,
      secretAccessKey: r2.secretAccessKey,
      bucketName: r2.bucketName,
      endpoint: r2.endpoint,
      objectKey: videoKey,
    });

    if (!videoHead.exists) {
      return jsonResponse(req, 404, {
        ok: false,
        code: 'UPLOAD_NOT_FOUND',
        error: videoHead.error ?? 'Uploaded video was not found in private Cloudflare R2 storage.',
      });
    }
    if (!videoHead.contentLength || videoHead.contentLength <= 0) {
      return jsonResponse(req, 400, {
        ok: false,
        code: 'EMPTY_OBJECT',
        error: 'Uploaded video file is empty.',
      });
    }
    if (videoHead.contentLength > R2_MAX_VIDEO_BYTES) {
      await deleteR2Object({
        accountId: r2.accountId,
        accessKeyId: r2.accessKeyId,
        secretAccessKey: r2.secretAccessKey,
        bucketName: r2.bucketName,
        endpoint: r2.endpoint,
        objectKey: videoKey,
      });
      return jsonResponse(req, 400, {
        ok: false,
        code: 'VIDEO_TOO_LARGE',
        error: 'Uploaded video exceeded the 100 MB limit and was rejected.',
      });
    }
    if (videoHead.contentType && !(videoHead.contentType in ALLOWED_R2_VIDEO_CONTENT_TYPES)) {
      await deleteR2Object({
        accountId: r2.accountId,
        accessKeyId: r2.accessKeyId,
        secretAccessKey: r2.secretAccessKey,
        bucketName: r2.bucketName,
        endpoint: r2.endpoint,
        objectKey: videoKey,
      });
      return jsonResponse(req, 400, {
        ok: false,
        code: 'INVALID_VIDEO_TYPE',
        error: 'Uploaded file MIME type is not a permitted video format (MP4, MOV, WebM).',
      });
    }

    let thumbnailVerified = false;
    const rawThumbKey = body.thumbnailKey ? String(body.thumbnailKey).trim() : '';
    let verifiedThumbKey: string | null = null;
    if (rawThumbKey) {
      if (isSafeR2ObjectKey(rawThumbKey) && rawThumbKey.startsWith(`thumbnails/${user.userId}/`)) {
        const thumbHead = await headR2Object({
          accountId: r2.accountId,
          accessKeyId: r2.accessKeyId,
          secretAccessKey: r2.secretAccessKey,
          bucketName: r2.bucketName,
          endpoint: r2.endpoint,
          objectKey: rawThumbKey,
        });
        if (
          thumbHead.exists &&
          thumbHead.contentLength !== null &&
          thumbHead.contentLength > 0 &&
          thumbHead.contentLength <= R2_MAX_THUMBNAIL_BYTES
        ) {
          thumbnailVerified = true;
          verifiedThumbKey = rawThumbKey;
        }
      }
    }

    return jsonResponse(req, 200, {
      ok: true,
      verified: true,
      videoKey,
      sizeBytes: videoHead.contentLength,
      contentType: videoHead.contentType,
      etag: videoHead.etag,
      thumbnailVerified,
      thumbnailKey: verifiedThumbKey,
    });
  }

  // ---------------------------------------------------------------------------
  // 4. CREATE POST (server-verified R2 HEAD check + insert into public.tu_posts)
  // ---------------------------------------------------------------------------
  if (action === 'create_post') {
    const videoKey = String(body.videoKey ?? '').trim();
    if (!isSafeR2ObjectKey(videoKey) || !videoKey.startsWith(`videos/${user.userId}/`)) {
      return jsonResponse(req, 403, {
        ok: false,
        code: 'INVALID_OR_FORBIDDEN_KEY',
        error: 'Video key is invalid or does not belong to your account.',
      });
    }

    const durationSeconds = Number(body.durationSeconds);
    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > R2_MAX_VIDEO_DURATION_SECONDS) {
      return jsonResponse(req, 400, {
        ok: false,
        code: 'INVALID_DURATION',
        error: `Video duration must be between 1 and ${R2_MAX_VIDEO_DURATION_SECONDS} seconds.`,
      });
    }

    // Always re-verify the uploaded object directly in private R2 before inserting a DB post.
    const videoHead = await headR2Object({
      accountId: r2.accountId,
      accessKeyId: r2.accessKeyId,
      secretAccessKey: r2.secretAccessKey,
      bucketName: r2.bucketName,
      endpoint: r2.endpoint,
      objectKey: videoKey,
    });

    if (!videoHead.exists || !videoHead.contentLength || videoHead.contentLength <= 0) {
      return jsonResponse(req, 400, {
        ok: false,
        code: 'UPLOAD_NOT_VERIFIED',
        error: 'Video could not be verified in private Cloudflare R2 storage.',
      });
    }
    if (videoHead.contentLength > R2_MAX_VIDEO_BYTES) {
      await deleteR2Object({
        accountId: r2.accountId,
        accessKeyId: r2.accessKeyId,
        secretAccessKey: r2.secretAccessKey,
        bucketName: r2.bucketName,
        endpoint: r2.endpoint,
        objectKey: videoKey,
      });
      return jsonResponse(req, 400, {
        ok: false,
        code: 'VIDEO_TOO_LARGE',
        error: 'Uploaded video exceeds the 100 MB limit.',
      });
    }

    let verifiedThumbKey: string | null = null;
    const rawThumbKey = body.thumbnailKey ? String(body.thumbnailKey).trim() : '';
    if (rawThumbKey && isSafeR2ObjectKey(rawThumbKey) && rawThumbKey.startsWith(`thumbnails/${user.userId}/`)) {
      const thumbHead = await headR2Object({
        accountId: r2.accountId,
        accessKeyId: r2.accessKeyId,
        secretAccessKey: r2.secretAccessKey,
        bucketName: r2.bucketName,
        endpoint: r2.endpoint,
        objectKey: rawThumbKey,
      });
      if (thumbHead.exists && thumbHead.contentLength && thumbHead.contentLength <= R2_MAX_THUMBNAIL_BYTES) {
        verifiedThumbKey = rawThumbKey;
      }
    }

    const caption = String(body.caption ?? '').trim().slice(0, 1000) || 'New video on Talent Unbound';
    const hashtags = sanitizeHashtags(body.hashtags);
    const category = String(body.category ?? 'Creator').trim().slice(0, 48) || 'Creator';
    const rawVis = String(body.visibility ?? 'public').trim().toLowerCase();
    const visibility =
      rawVis === 'followers' || rawVis === 'private' ? rawVis : 'public';
    const allowComments = body.allowComments !== false;
    const allowDownloads = body.allowDownloads !== false;
    const monetizedAd = Boolean(body.monetizedAd);
    const soundTitle = body.soundTitle ? String(body.soundTitle).trim().slice(0, 120) : null;
    const authorName = String(body.authorName ?? user.email.split('@')[0] ?? 'Creator').trim().slice(0, 80);
    const authorHandle = String(body.authorHandle ?? '@creator').trim().slice(0, 32);
    const authorAvatar =
      typeof body.authorAvatar === 'string' && /^https:\/\//i.test(body.authorAvatar.trim())
        ? body.authorAvatar.trim().slice(0, 1024)
        : null;

    const { data: inserted, error: insertErr } = await admin
      .from('tu_posts')
      .insert({
        author_id: user.userId,
        author_name: authorName,
        author_handle: authorHandle,
        author_avatar: authorAvatar,
        caption,
        hashtags,
        sound_title: soundTitle,
        media_type: 'VIDEO',
        media_storage_provider: 'cloudflare-r2-private',
        media_key: videoKey,
        thumbnail_key: verifiedThumbKey,
        media_verified: true,
        media_size_bytes: videoHead.contentLength,
        media_duration_seconds: Math.round(durationSeconds * 100) / 100,
        media_content_type: videoHead.contentType,
        category,
        visibility,
        allow_comments: allowComments,
        allow_downloads: allowDownloads,
        monetized_ad: monetizedAd,
      })
      .select('*')
      .single();

    if (insertErr || !inserted) {
      console.error('tu-r2-media tu_posts insert failed:', insertErr?.message ?? 'unknown');
      return jsonResponse(req, 500, {
        ok: false,
        code: 'TU_POSTS_INSERT_FAILED',
        error: insertErr?.message ?? 'Failed to save post to public.tu_posts.',
      });
    }

    const playbackSigned = await createR2PresignedGetUrl({
      accountId: r2.accountId,
      accessKeyId: r2.accessKeyId,
      secretAccessKey: r2.secretAccessKey,
      bucketName: r2.bucketName,
      endpoint: r2.endpoint,
      objectKey: videoKey,
      expiresInSeconds: R2_PRESIGN_PLAYBACK_EXPIRES_SECONDS,
    });

    let thumbnailPlaybackUrl: string | null = null;
    if (verifiedThumbKey) {
      const thumbSigned = await createR2PresignedGetUrl({
        accountId: r2.accountId,
        accessKeyId: r2.accessKeyId,
        secretAccessKey: r2.secretAccessKey,
        bucketName: r2.bucketName,
        endpoint: r2.endpoint,
        objectKey: verifiedThumbKey,
        expiresInSeconds: R2_PRESIGN_PLAYBACK_EXPIRES_SECONDS,
      });
      thumbnailPlaybackUrl = thumbSigned.downloadUrl;
    }

    return jsonResponse(req, 200, {
      ok: true,
      post: inserted,
      playbackUrl: playbackSigned.downloadUrl,
      thumbnailPlaybackUrl,
      expiresInSeconds: playbackSigned.expiresInSeconds,
    });
  }

  // ---------------------------------------------------------------------------
  // 5. DELETE MEDIA (owner or admin+ only)
  // ---------------------------------------------------------------------------
  if (action === 'delete_media') {
    const objectKey = String(body.objectKey ?? body.videoKey ?? '').trim();
    if (!isSafeR2ObjectKey(objectKey)) {
      return jsonResponse(req, 400, { ok: false, error: 'Invalid R2 object key.' });
    }
    const isOwner = isOwnedByUser(objectKey, user.userId);
    const isAdmin = ROLE_RANK[roleState.role] >= ROLE_RANK.ADMIN;
    if (!isOwner && !isAdmin) {
      return jsonResponse(req, 403, { ok: false, error: 'Not authorized to delete this media object.' });
    }
    const delRes = await deleteR2Object({
      accountId: r2.accountId,
      accessKeyId: r2.accessKeyId,
      secretAccessKey: r2.secretAccessKey,
      bucketName: r2.bucketName,
      endpoint: r2.endpoint,
      objectKey,
    });
    if (!delRes.ok) {
      return jsonResponse(req, 502, { ok: false, error: delRes.error ?? 'Could not delete R2 object.' });
    }
    return jsonResponse(req, 200, { ok: true, deletedKey: objectKey });
  }

  return jsonResponse(req, 400, {
    ok: false,
    code: 'UNKNOWN_ACTION',
    error: `Unsupported tu-r2-media action "${action}". Use presign_upload, verify_upload, create_post, presign_playback, or delete_media.`,
  });
});
