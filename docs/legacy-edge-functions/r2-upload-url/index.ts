import {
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
  R2_PRESIGN_DEFAULT_EXPIRES_SECONDS,
  createR2PresignedPutUrl,
  normalizeR2PublicBaseUrl,
} from '../_shared/r2Signer.ts';

interface RequestPayload {
  contentType?: string;
  fileSizeBytes?: number;
  durationSeconds?: number;
  thumbnailContentType?: string | null;
  thumbnailSizeBytes?: number | null;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return jsonResponse(req, 405, { error: 'Method not allowed. Use POST.' });
  }

  let admin;
  try {
    admin = getAdminClient();
  } catch {
    return jsonResponse(req, 500, { error: 'Server Supabase configuration is unavailable.' });
  }

  const user = await verifyAuthenticatedUser(req, admin);
  if (!user) {
    return jsonResponse(req, 401, { error: 'Authentication required to upload videos.' });
  }

  const roleState = await getUserRoleState(admin, user.userId);
  if (roleState.suspended) {
    return jsonResponse(req, 403, { error: 'Your account is suspended from uploading videos.' });
  }

  const accountId = (Deno.env.get('R2_ACCOUNT_ID') ?? '').trim();
  const accessKeyId = (Deno.env.get('R2_ACCESS_KEY_ID') ?? '').trim();
  const secretAccessKey = (Deno.env.get('R2_SECRET_ACCESS_KEY') ?? '').trim();
  const bucketName = (Deno.env.get('R2_BUCKET_NAME') ?? '').trim();
  const publicBaseUrl = normalizeR2PublicBaseUrl(Deno.env.get('R2_PUBLIC_BASE_URL') ?? '');

  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName || !publicBaseUrl) {
    return jsonResponse(req, 503, {
      error:
        'Cloudflare R2 storage is not configured on the server yet. Add R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME, and R2_PUBLIC_BASE_URL as Supabase Edge Function secrets.',
      code: 'R2_NOT_CONFIGURED',
    });
  }

  let payload: RequestPayload;
  try {
    payload = (await req.json()) as RequestPayload;
  } catch {
    return jsonResponse(req, 400, { error: 'Invalid JSON request body.' });
  }

  const contentType = String(payload.contentType ?? '').trim().toLowerCase();
  const videoExt = ALLOWED_R2_VIDEO_CONTENT_TYPES[contentType];
  if (!videoExt) {
    return jsonResponse(req, 400, {
      error: 'Unsupported video format. Please upload an MP4, MOV, or WebM video.',
      code: 'INVALID_VIDEO_TYPE',
    });
  }

  const fileSizeBytes = Number(payload.fileSizeBytes);
  if (!Number.isFinite(fileSizeBytes) || fileSizeBytes <= 0) {
    return jsonResponse(req, 400, {
      error: 'Video file size must be greater than 0 bytes.',
      code: 'INVALID_FILE_SIZE',
    });
  }
  if (fileSizeBytes > R2_MAX_VIDEO_BYTES) {
    const sizeMb = (fileSizeBytes / (1024 * 1024)).toFixed(1);
    return jsonResponse(req, 400, {
      error: `Video is ${sizeMb} MB, which exceeds the 15 MB maximum upload limit.`,
      code: 'VIDEO_TOO_LARGE',
    });
  }

  const durationSeconds = Number(payload.durationSeconds);
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return jsonResponse(req, 400, {
      error: 'Valid video duration is required (maximum 60 seconds).',
      code: 'INVALID_DURATION',
    });
  }
  if (durationSeconds > R2_MAX_VIDEO_DURATION_SECONDS) {
    return jsonResponse(req, 400, {
      error: `Video is ${Math.ceil(durationSeconds)}s long, which exceeds the 60-second maximum limit.`,
      code: 'VIDEO_TOO_LONG',
    });
  }

  const videoId = crypto.randomUUID();
  const videoKey = `videos/${user.userId}/${videoId}.${videoExt}`;

  let thumbnailUploadUrl: string | null = null;
  let thumbnailUrl: string | null = null;
  let thumbnailKey: string | null = null;
  let thumbnailContentTypeOut: string | null = null;

  if (payload.thumbnailContentType) {
    const thumbType = String(payload.thumbnailContentType).trim().toLowerCase();
    const thumbExt = ALLOWED_R2_THUMBNAIL_CONTENT_TYPES[thumbType];
    const thumbSize = Number(payload.thumbnailSizeBytes ?? 0);
    if (!thumbExt) {
      return jsonResponse(req, 400, {
        error: 'Unsupported thumbnail format. Use JPEG, PNG, or WebP.',
        code: 'INVALID_THUMBNAIL_TYPE',
      });
    }
    if (!Number.isFinite(thumbSize) || thumbSize <= 0 || thumbSize > R2_MAX_THUMBNAIL_BYTES) {
      return jsonResponse(req, 400, {
        error: 'Thumbnail exceeds the 5 MB maximum upload limit.',
        code: 'THUMBNAIL_TOO_LARGE',
      });
    }
    thumbnailKey = `thumbnails/${user.userId}/${videoId}.${thumbExt}`;
    thumbnailContentTypeOut = thumbType;
  }

  try {
    const videoSigned = await createR2PresignedPutUrl({
      accountId,
      accessKeyId,
      secretAccessKey,
      bucketName,
      objectKey: videoKey,
      contentType,
      expiresInSeconds: R2_PRESIGN_DEFAULT_EXPIRES_SECONDS,
    });

    if (thumbnailKey && thumbnailContentTypeOut) {
      const thumbSigned = await createR2PresignedPutUrl({
        accountId,
        accessKeyId,
        secretAccessKey,
        bucketName,
        objectKey: thumbnailKey,
        contentType: thumbnailContentTypeOut,
        expiresInSeconds: R2_PRESIGN_DEFAULT_EXPIRES_SECONDS,
      });
      thumbnailUploadUrl = thumbSigned.uploadUrl;
      thumbnailUrl = `${publicBaseUrl}/${thumbnailKey}`;
    }

    return jsonResponse(req, 200, {
      videoUploadUrl: videoSigned.uploadUrl,
      videoUrl: `${publicBaseUrl}/${videoKey}`,
      videoKey,
      videoContentType: contentType,
      thumbnailUploadUrl,
      thumbnailUrl,
      thumbnailKey,
      thumbnailContentType: thumbnailContentTypeOut,
      maxBytes: R2_MAX_VIDEO_BYTES,
      maxDurationSeconds: R2_MAX_VIDEO_DURATION_SECONDS,
      expiresInSeconds: videoSigned.expiresInSeconds,
    });
  } catch (err) {
    console.error('r2-upload-url signing failed:', err instanceof Error ? err.message : 'unknown');
    return jsonResponse(req, 500, {
      error: 'Could not generate Cloudflare R2 upload URL. Check R2 bucket configuration.',
    });
  }
});
