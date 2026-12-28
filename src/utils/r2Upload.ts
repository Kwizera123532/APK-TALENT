/**
 * Cloudflare R2 Direct Video Upload Client.
 *
 * Architecture:
 * - Supabase is used for Auth and Database ONLY.
 * - Videos are NEVER uploaded to Supabase Storage.
 * - Client requests a short-lived presigned PUT URL from the Supabase Edge
 *   Function (`r2-upload-url`), then uploads the video directly to Cloudflare R2
 *   via XMLHttpRequest with real byte-level upload progress (0–100%).
 * - After upload succeeds, ONLY `{ video_url, thumbnail_url, caption, hashtags }`
 *   are saved in the Supabase `videos` table.
 */

import {
  TALENT_UNBOUND_R2_UPLOAD_FUNCTION,
  TALENT_UNBOUND_VIDEOS_TABLE,
  callTalentUnboundEdgeFunction,
  resolveRuntimeSupabaseConfig,
} from '../lib/supabaseConfig';
import {
  MAX_THUMBNAIL_UPLOAD_BYTES,
  MAX_VIDEO_DURATION_SECONDS,
  MAX_VIDEO_UPLOAD_BYTES,
  isAllowedR2PublicVideoUrl,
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

export interface R2PresignResponse {
  videoUploadUrl: string;
  videoUrl: string;
  videoKey: string;
  videoContentType: string;
  thumbnailUploadUrl: string | null;
  thumbnailUrl: string | null;
  thumbnailKey: string | null;
  thumbnailContentType: string | null;
  maxBytes: number;
  maxDurationSeconds: number;
  expiresInSeconds: number;
}

export interface SupabaseVideoMetadataInput {
  videoUrl: string;
  thumbnailUrl: string | null;
  caption: string;
  hashtags: string[];
}

export interface SupabaseVideoMetadataRecord {
  video_url: string;
  thumbnail_url: string | null;
  caption: string;
  hashtags: string[];
}

export interface R2UploadProgressEvent {
  percent: number;
  stage: 'preparing' | 'uploading_video' | 'uploading_thumbnail' | 'saving_metadata' | 'done';
  message: string;
}

export interface R2UploadResult {
  ok: true;
  videoUrl: string;
  thumbnailUrl: string | null;
  videoKey: string;
  savedVideoId: string | null;
}

export interface R2UploadFailure {
  ok: false;
  error: string;
  code?: string;
}

export function validateVideoForR2Upload(
  file: { name?: string; type: string; size: number },
  durationSeconds?: number | null,
): { ok: boolean; error?: string } {
  const mime = (file.type || '').trim().toLowerCase();
  if (!ALLOWED_VIDEO_MIME_TYPES.has(mime)) {
    return {
      ok: false,
      error: 'Unsupported video format. Please choose an MP4, MOV, or WebM video.',
    };
  }
  const baseCheck = validateUploadFile({
    name: file.name,
    type: mime,
    size: file.size,
  });
  if (!baseCheck.ok) return baseCheck;

  if (durationSeconds !== undefined) {
    return validateVideoDuration(durationSeconds);
  }
  return { ok: true };
}

export function buildSupabaseVideoMetadataRow(
  input: SupabaseVideoMetadataInput,
): { ok: true; row: SupabaseVideoMetadataRecord } | { ok: false; error: string } {
  if (!isAllowedR2PublicVideoUrl(input.videoUrl)) {
    return {
      ok: false,
      error: 'Video URL must be a valid HTTPS Cloudflare R2 URL (Supabase Storage is not permitted for videos).',
    };
  }
  const cleanThumb = input.thumbnailUrl ? input.thumbnailUrl.trim() : null;
  if (cleanThumb && !isAllowedR2PublicVideoUrl(cleanThumb)) {
    return {
      ok: false,
      error: 'Thumbnail URL must be a valid HTTPS Cloudflare R2 URL.',
    };
  }
  const caption = String(input.caption ?? '').trim().slice(0, 1000);
  const hashtags = (input.hashtags ?? [])
    .map((tag) => String(tag).trim())
    .filter((tag) => tag.length > 0)
    .map((tag) => (tag.startsWith('#') ? tag : `#${tag}`))
    .slice(0, 20);

  return {
    ok: true,
    row: {
      video_url: input.videoUrl.trim(),
      thumbnail_url: cleanThumb,
      caption,
      hashtags,
    },
  };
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
      reject(new Error('Timed out reading video duration. Please try another MP4, MOV, or WebM file.'));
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
    xhr.timeout = 120_000;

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

export async function saveVideoMetadataToSupabase(
  accessToken: string,
  input: SupabaseVideoMetadataInput,
): Promise<{ ok: true; id: string | null } | { ok: false; error: string }> {
  const cfg = resolveRuntimeSupabaseConfig();
  if (!cfg.isolated) {
    return { ok: false, error: cfg.error ?? 'Supabase project isolation guard blocked request.' };
  }
  if (!cfg.configured) {
    return {
      ok: false,
      error: 'Supabase client key (VITE_SUPABASE_ANON_KEY) is not configured.',
    };
  }
  const built = buildSupabaseVideoMetadataRow(input);
  if (!built.ok) {
    return { ok: false, error: built.error };
  }

  try {
    const res = await fetch(`${cfg.url}/rest/v1/${TALENT_UNBOUND_VIDEOS_TABLE}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
        apikey: cfg.anonKey,
        Prefer: 'return=representation',
      },
      body: JSON.stringify(built.row),
    });

    const text = await res.text();
    if (!res.ok) {
      let msg = `Could not save video details (HTTP ${res.status}).`;
      try {
        const parsed = JSON.parse(text) as { message?: string; error?: string };
        if (parsed.message) msg = parsed.message;
        else if (parsed.error) msg = parsed.error;
      } catch {
        // keep default message
      }
      return { ok: false, error: msg };
    }

    let id: string | null = null;
    try {
      const parsed = JSON.parse(text) as Array<{ id?: string }> | { id?: string };
      if (Array.isArray(parsed) && parsed[0]?.id) id = String(parsed[0].id);
      else if (!Array.isArray(parsed) && parsed?.id) id = String(parsed.id);
    } catch {
      id = null;
    }
    return { ok: true, id };
  } catch {
    return { ok: false, error: 'Network error saving video details to Supabase.' };
  }
}

export async function uploadVideoToR2(params: {
  file: File;
  durationSeconds: number;
  thumbnailBlob?: Blob | null;
  caption: string;
  hashtags: string[];
  accessToken: string;
  onProgress?: (event: R2UploadProgressEvent) => void;
}): Promise<R2UploadResult | R2UploadFailure> {
  const check = validateVideoForR2Upload(params.file, params.durationSeconds);
  if (!check.ok) {
    return { ok: false, error: check.error ?? 'Video failed validation.', code: 'VALIDATION_FAILED' };
  }

  if (!params.accessToken || params.accessToken.trim().length < 10) {
    return {
      ok: false,
      error:
        'Sign in with a configured Supabase account to upload videos to Cloudflare R2.',
      code: 'AUTH_REQUIRED',
    };
  }

  params.onProgress?.({
    percent: 4,
    stage: 'preparing',
    message: 'Requesting secure Cloudflare R2 upload link...',
  });

  const thumbType =
    params.thumbnailBlob &&
    params.thumbnailBlob.size > 0 &&
    params.thumbnailBlob.size <= MAX_THUMBNAIL_UPLOAD_BYTES
      ? params.thumbnailBlob.type || 'image/jpeg'
      : null;

  const presignRes = await callTalentUnboundEdgeFunction<R2PresignResponse>(
    TALENT_UNBOUND_R2_UPLOAD_FUNCTION,
    {
      accessToken: params.accessToken,
      body: {
        contentType: params.file.type.trim().toLowerCase(),
        fileSizeBytes: params.file.size,
        durationSeconds: params.durationSeconds,
        thumbnailContentType: thumbType,
        thumbnailSizeBytes: thumbType && params.thumbnailBlob ? params.thumbnailBlob.size : null,
      },
      timeoutMs: 15_000,
    },
  );

  if (!presignRes.ok || !presignRes.data?.videoUploadUrl || !presignRes.data?.videoUrl) {
    return {
      ok: false,
      error:
        presignRes.error ??
        'Could not obtain Cloudflare R2 upload link from Supabase Edge Function.',
      code: 'PRESIGN_FAILED',
    };
  }

  const presign = presignRes.data;
  if (!isAllowedR2PublicVideoUrl(presign.videoUrl)) {
    return {
      ok: false,
      error: 'Server returned an invalid video URL. Videos must be stored in Cloudflare R2 over HTTPS.',
      code: 'INVALID_PUBLIC_URL',
    };
  }

  try {
    await uploadFileToPresignedUrl(
      presign.videoUploadUrl,
      params.file,
      presign.videoContentType || params.file.type.trim().toLowerCase(),
      (videoPct) => {
        const mapped = Math.round(5 + videoPct * 0.8); // 5% -> 85%
        params.onProgress?.({
          percent: mapped,
          stage: 'uploading_video',
          message: `Uploading video to Cloudflare R2... ${videoPct}%`,
        });
      },
    );
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Cloudflare R2 video upload failed.',
      code: 'UPLOAD_FAILED',
    };
  }

  let finalThumbnailUrl: string | null = null;
  if (
    presign.thumbnailUploadUrl &&
    presign.thumbnailUrl &&
    params.thumbnailBlob &&
    thumbType
  ) {
    params.onProgress?.({
      percent: 88,
      stage: 'uploading_thumbnail',
      message: 'Uploading video thumbnail...',
    });
    try {
      await uploadFileToPresignedUrl(
        presign.thumbnailUploadUrl,
        params.thumbnailBlob,
        presign.thumbnailContentType || thumbType,
      );
      finalThumbnailUrl = presign.thumbnailUrl;
    } catch {
      // Non-fatal: keep uploaded video even if thumbnail PUT fails
      finalThumbnailUrl = null;
    }
  }

  params.onProgress?.({
    percent: 94,
    stage: 'saving_metadata',
    message: 'Saving video details to database...',
  });

  const dbRes = await saveVideoMetadataToSupabase(params.accessToken, {
    videoUrl: presign.videoUrl,
    thumbnailUrl: finalThumbnailUrl,
    caption: params.caption,
    hashtags: params.hashtags,
  });

  if (!dbRes.ok) {
    return {
      ok: false,
      error: `Video uploaded to R2, but saving metadata failed: ${dbRes.error}`,
      code: 'DB_SAVE_FAILED',
    };
  }

  params.onProgress?.({
    percent: 100,
    stage: 'done',
    message: 'Upload complete!',
  });

  return {
    ok: true,
    videoUrl: presign.videoUrl,
    thumbnailUrl: finalThumbnailUrl,
    videoKey: presign.videoKey,
    savedVideoId: dbRes.id,
  };
}
