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

export interface VideoUploadPolicy {
  premium: boolean;
  max_bytes: number;
  max_duration_seconds: number;
  daily_limit: number | null;
  uploads_used_today: number;
  uploads_remaining_today: number | null;
}

export async function getVideoUploadPolicy(accessToken: string): Promise<VideoUploadPolicy | null> {
  const result = await callTalentUnboundEdgeFunction<VideoUploadPolicy>('tu-r2-media', {
    accessToken, body: { action: 'get-policy' }, timeoutMs: 15000,
  });
  return result.ok && result.data ? result.data : null;
}

export interface R2PresignResponse {
  upload_url: string;
  object_key: string;
  media_path: string;
  method: 'PUT';
  required_headers: { 'Content-Type': string };
  expires_in: number;
  max_bytes: number;
  max_duration_seconds: number;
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
  /** Private R2 object reference (r2:<object-key>), never a public URL. */
  mediaPath: string;
  /** @deprecated Alias retained for the current CreateStudioSheet contract. */
  videoUrl: string;
  thumbnailUrl: null;
  videoKey: string;
  savedVideoId: null;
}

export interface R2UploadFailure {
  ok: false;
  error: string;
  code?: string;
}

export function validateVideoForR2Upload(
  file: { name?: string; type: string; size: number },
  durationSeconds?: number | null,
  policy?: VideoUploadPolicy | null,
): { ok: boolean; error?: string } {
  const mime = (file.type || '').trim().toLowerCase();
  if (!ALLOWED_VIDEO_MIME_TYPES.has(mime)) {
    return {
      ok: false,
      error: 'Unsupported video format. Please choose an MP4, MOV, or WebM video.',
    };
  }
  const maxBytes = policy?.max_bytes ?? (300 * 1024 * 1024);
  const maxSeconds = policy?.max_duration_seconds ?? 60;
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > maxBytes) {
    return {
      ok: false,
      error: policy?.premium
        ? 'Video exceeds the 5 GB Cloudflare R2 single-upload ceiling.'
        : 'Standard accounts can upload videos up to 300 MB.',
    };
  }
  const fileCheck = validateUploadFile({ name: file.name, type: mime, size: file.size });
  if (!fileCheck.ok) return fileCheck;
  if (durationSeconds !== undefined) {
    if (typeof durationSeconds !== 'number' || !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
      return { ok: false, error: 'Could not read video duration.' };
    }
    if (durationSeconds > maxSeconds) {
      return {
        ok: false,
        error: policy?.premium ? 'Premium videos must be 2 minutes or shorter.' : 'Standard videos must be 1 minute or shorter.',
      };
    }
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
    xhr.timeout = 1_800_000; // Allow slow networks to complete large Premium uploads up to the R2 single-PUT ceiling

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
  policy?: VideoUploadPolicy | null;
  onProgress?: (event: R2UploadProgressEvent) => void;
}): Promise<R2UploadResult | R2UploadFailure> {
  const check = validateVideoForR2Upload(params.file, params.durationSeconds, params.policy);
  if (!check.ok) {
    return { ok: false, error: check.error ?? 'Video failed validation.', code: 'VALIDATION_FAILED' };
  }
  if (!params.accessToken || params.accessToken.trim().length < 10) {
    return { ok: false, error: 'Sign in with a configured Talent Unbound account to upload videos.', code: 'AUTH_REQUIRED' };
  }

  params.onProgress?.({ percent: 2, stage: 'preparing', message: 'Requesting private Cloudflare R2 upload link...' });
  const presignRes = await callTalentUnboundEdgeFunction<R2PresignResponse>('tu-r2-media', {
    accessToken: params.accessToken,
    body: {
      action: 'presign-upload',
      content_type: params.file.type.trim().toLowerCase(),
      size_bytes: params.file.size,
      duration_seconds: params.durationSeconds,
    },
    timeoutMs: 20_000,
  });
  const presign = presignRes.data;
  if (!presignRes.ok || !presign?.upload_url || !presign.object_key || !presign.media_path) {
    return {
      ok: false,
      error: presignRes.error ?? 'Could not obtain a private R2 upload link.',
      code: 'PRESIGN_FAILED',
    };
  }
  if (presign.method !== 'PUT' || !presign.upload_url.startsWith('https://') ||
      presign.media_path !== `r2:${presign.object_key}`) {
    return { ok: false, error: 'R2 returned an invalid private upload response.', code: 'INVALID_PRESIGN_RESPONSE' };
  }

  try {
    await uploadFileToPresignedUrl(
      presign.upload_url,
      params.file,
      presign.required_headers?.['Content-Type'] || params.file.type.trim().toLowerCase(),
      (pct) => params.onProgress?.({
        percent: Math.round(5 + pct * 0.82),
        stage: 'uploading_video',
        message: `Uploading video securely to Cloudflare R2... ${pct}%`,
      }),
    );
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Cloudflare R2 upload failed.', code: 'UPLOAD_FAILED' };
  }

  params.onProgress?.({ percent: 90, stage: 'saving_metadata', message: 'Verifying uploaded video...' });
  const verifyRes = await callTalentUnboundEdgeFunction<{ ok: boolean; media_path: string; size_bytes: number; content_type: string }>(
    'tu-r2-media',
    {
      accessToken: params.accessToken,
      body: { action: 'verify-upload', object_key: presign.object_key, duration_seconds: params.durationSeconds },
      timeoutMs: 20_000,
    },
  );
  if (!verifyRes.ok || !verifyRes.data?.ok || verifyRes.data.media_path !== presign.media_path) {
    return {
      ok: false,
      error: verifyRes.error ?? 'The uploaded video could not be verified by the R2 server.',
      code: 'UPLOAD_VERIFY_FAILED',
    };
  }

  params.onProgress?.({ percent: 100, stage: 'done', message: 'Video uploaded and verified. Saving post...' });
  return {
    ok: true,
    mediaPath: verifyRes.data.media_path,
    videoUrl: verifyRes.data.media_path,
    thumbnailUrl: null,
    videoKey: presign.object_key,
    savedVideoId: null,
  };
}
