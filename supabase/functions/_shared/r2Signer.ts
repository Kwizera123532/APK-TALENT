/**
 * Pure Web Crypto AWS Signature Version 4 (SigV4) signer for PRIVATE Cloudflare R2 buckets.
 *
 * Works identically in Deno (Supabase Edge Functions), Bun, Node.js 20+, and browsers
 * with ZERO external S3 SDK dependencies.
 *
 * Limits:
 * - Maximum video size: 100 MB (104,857,600 bytes)
 * - Maximum video duration: 180 seconds (3 minutes)
 * - Maximum thumbnail size: 5 MB (5,242,880 bytes)
 */

export const R2_MAX_VIDEO_BYTES = 100 * 1024 * 1024; // 100 MB
export const R2_MAX_VIDEO_DURATION_SECONDS = 180; // 180 seconds
export const R2_MAX_THUMBNAIL_BYTES = 5 * 1024 * 1024; // 5 MB
export const R2_PRESIGN_UPLOAD_EXPIRES_SECONDS = 300; // 5 minutes
export const R2_PRESIGN_PLAYBACK_EXPIRES_SECONDS = 3600; // 1 hour

export const ALLOWED_R2_VIDEO_CONTENT_TYPES: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};

export const ALLOWED_R2_THUMBNAIL_CONTENT_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export interface R2BaseSignerInput {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  endpoint?: string;
  objectKey: string;
  expiresInSeconds?: number;
  now?: Date;
}

export interface R2PresignPutInput extends R2BaseSignerInput {
  contentType: string;
}

export interface R2HeadResult {
  exists: boolean;
  status: number;
  contentLength: number | null;
  contentType: string | null;
  etag: string | null;
  error?: string;
}

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (c) =>
    `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function bytesToHex(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let hex = '';
  for (let i = 0; i < arr.length; i++) {
    hex += arr[i].toString(16).padStart(2, '0');
  }
  return hex;
}

async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(hash);
}

async function hmacSha256(
  keyBytes: ArrayBuffer | Uint8Array,
  message: string,
): Promise<Uint8Array> {
  const rawKey = keyBytes instanceof Uint8Array ? keyBytes : new Uint8Array(keyBytes);
  const key = await crypto.subtle.importKey(
    'raw',
    rawKey as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(message) as BufferSource,
  );
  return new Uint8Array(sig);
}

export function formatAmzTimestamp(date: Date): {
  amzDate: string;
  dateStamp: string;
} {
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = date.getUTCFullYear();
  const m = pad(date.getUTCMonth() + 1);
  const d = pad(date.getUTCDate());
  const hh = pad(date.getUTCHours());
  const mm = pad(date.getUTCMinutes());
  const ss = pad(date.getUTCSeconds());
  return {
    amzDate: `${y}${m}${d}T${hh}${mm}${ss}Z`,
    dateStamp: `${y}${m}${d}`,
  };
}

export function isSafeR2Identifier(value: string): boolean {
  return /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,127}$/.test(value);
}

export function isSafeR2ObjectKey(key: string): boolean {
  if (!key || typeof key !== 'string') return false;
  if (key.startsWith('/') || key.includes('..') || key.includes('\\')) return false;
  if (/[\u0000-\u001F\u007F]/.test(key)) return false;
  return /^(videos|thumbnails)\/[a-zA-Z0-9-]+\/[a-zA-Z0-9._-]+$/.test(key);
}

/**
 * Resolves the Cloudflare R2 S3-compatible host from R2_ENDPOINT (preferred)
 * or CLOUDFLARE_ACCOUNT_ID. Rejects non-HTTPS, non-R2, or Supabase Storage hosts.
 */
export function resolveR2EndpointHost(
  accountId: string,
  endpoint?: string,
): string {
  const trimmedEndpoint = (endpoint ?? '').trim();
  if (trimmedEndpoint) {
    let parsed: URL;
    try {
      parsed = new URL(trimmedEndpoint);
    } catch {
      throw new Error('Invalid R2_ENDPOINT URL.');
    }
    if (parsed.protocol !== 'https:') {
      throw new Error('R2_ENDPOINT must use HTTPS.');
    }
    const host = parsed.hostname.toLowerCase();
    if (host.includes('supabase.co')) {
      throw new Error('R2_ENDPOINT cannot point to Supabase.');
    }
    if (!host.endsWith('.r2.cloudflarestorage.com')) {
      throw new Error('R2_ENDPOINT must be a valid *.r2.cloudflarestorage.com endpoint.');
    }
    return host;
  }

  const cleanAccount = accountId.trim();
  if (!isSafeR2Identifier(cleanAccount)) {
    throw new Error('Invalid CLOUDFLARE_ACCOUNT_ID.');
  }
  return `${cleanAccount}.r2.cloudflarestorage.com`;
}

async function signR2Request(params: {
  method: 'PUT' | 'GET' | 'HEAD' | 'DELETE';
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  endpoint?: string;
  objectKey: string;
  contentType?: string;
  expiresInSeconds: number;
  now?: Date;
}): Promise<{ url: string; host: string; expiresInSeconds: number }> {
  const bucketName = params.bucketName.trim();
  const objectKey = params.objectKey.trim();

  if (!isSafeR2Identifier(bucketName)) {
    throw new Error('Invalid R2_BUCKET_NAME.');
  }
  if (!isSafeR2ObjectKey(objectKey)) {
    throw new Error('Invalid R2 object key.');
  }

  const host = resolveR2EndpointHost(params.accountId, params.endpoint);
  const { amzDate, dateStamp } = formatAmzTimestamp(params.now ?? new Date());
  const region = 'auto';
  const service = 's3';
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;

  const encodedKey = objectKey.split('/').map(encodeRfc3986).join('/');
  const canonicalUri = `/${encodeRfc3986(bucketName)}/${encodedKey}`;

  const cleanContentType = params.contentType?.trim().toLowerCase();
  if (params.method === 'PUT') {
    if (!cleanContentType || /[\r\n]/.test(cleanContentType)) {
      throw new Error('Invalid Content-Type header.');
    }
  }

  const signedHeaders = cleanContentType ? 'content-type;host' : 'host';
  const canonicalHeaders = cleanContentType
    ? `content-type:${cleanContentType}\nhost:${host}\n`
    : `host:${host}\n`;

  const queryParams: Array<[string, string]> = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${params.accessKeyId.trim()}/${credentialScope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(params.expiresInSeconds)],
    ['X-Amz-SignedHeaders', signedHeaders],
  ];
  queryParams.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));

  const canonicalQueryString = queryParams
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join('&');

  const canonicalRequest = [
    params.method,
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    await sha256Hex(canonicalRequest),
  ].join('\n');

  const encoder = new TextEncoder();
  const kDate = await hmacSha256(encoder.encode(`AWS4${params.secretAccessKey.trim()}`), dateStamp);
  const kRegion = await hmacSha256(kDate, region);
  const kService = await hmacSha256(kRegion, service);
  const kSigning = await hmacSha256(kService, 'aws4_request');
  const signature = bytesToHex(await hmacSha256(kSigning, stringToSign));

  return {
    url: `https://${host}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signature}`,
    host,
    expiresInSeconds: params.expiresInSeconds,
  };
}

export async function createR2PresignedPutUrl(
  input: R2PresignPutInput,
): Promise<{ uploadUrl: string; host: string; expiresInSeconds: number }> {
  const expiresInSeconds = Math.max(
    60,
    Math.min(900, Math.round(input.expiresInSeconds ?? R2_PRESIGN_UPLOAD_EXPIRES_SECONDS)),
  );
  const signed = await signR2Request({
    method: 'PUT',
    accountId: input.accountId,
    accessKeyId: input.accessKeyId,
    secretAccessKey: input.secretAccessKey,
    bucketName: input.bucketName,
    endpoint: input.endpoint,
    objectKey: input.objectKey,
    contentType: input.contentType,
    expiresInSeconds,
    now: input.now,
  });
  return { uploadUrl: signed.url, host: signed.host, expiresInSeconds: signed.expiresInSeconds };
}

export async function createR2PresignedGetUrl(
  input: R2BaseSignerInput,
): Promise<{ downloadUrl: string; host: string; expiresInSeconds: number }> {
  const expiresInSeconds = Math.max(
    60,
    Math.min(7200, Math.round(input.expiresInSeconds ?? R2_PRESIGN_PLAYBACK_EXPIRES_SECONDS)),
  );
  const signed = await signR2Request({
    method: 'GET',
    accountId: input.accountId,
    accessKeyId: input.accessKeyId,
    secretAccessKey: input.secretAccessKey,
    bucketName: input.bucketName,
    endpoint: input.endpoint,
    objectKey: input.objectKey,
    expiresInSeconds,
    now: input.now,
  });
  return { downloadUrl: signed.url, host: signed.host, expiresInSeconds: signed.expiresInSeconds };
}

export async function createR2PresignedHeadUrl(
  input: R2BaseSignerInput,
): Promise<{ headUrl: string; expiresInSeconds: number }> {
  const expiresInSeconds = Math.max(60, Math.min(300, Math.round(input.expiresInSeconds ?? 120)));
  const signed = await signR2Request({
    method: 'HEAD',
    accountId: input.accountId,
    accessKeyId: input.accessKeyId,
    secretAccessKey: input.secretAccessKey,
    bucketName: input.bucketName,
    endpoint: input.endpoint,
    objectKey: input.objectKey,
    expiresInSeconds,
    now: input.now,
  });
  return { headUrl: signed.url, expiresInSeconds: signed.expiresInSeconds };
}

export async function headR2Object(
  input: R2BaseSignerInput,
): Promise<R2HeadResult> {
  const { headUrl } = await createR2PresignedHeadUrl(input);
  try {
    const res = await fetch(headUrl, { method: 'HEAD' });
    if (res.status === 404) {
      return {
        exists: false,
        status: 404,
        contentLength: null,
        contentType: null,
        etag: null,
      };
    }
    if (!res.ok) {
      return {
        exists: false,
        status: res.status,
        contentLength: null,
        contentType: null,
        etag: null,
        error: `R2 HEAD verification failed (HTTP ${res.status}).`,
      };
    }
    const rawLen = res.headers.get('content-length');
    const parsedLen = rawLen !== null ? Number(rawLen) : NaN;
    return {
      exists: true,
      status: res.status,
      contentLength: Number.isFinite(parsedLen) && parsedLen >= 0 ? parsedLen : null,
      contentType: res.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() ?? null,
      etag: res.headers.get('etag')?.replace(/"/g, '') ?? null,
    };
  } catch (err) {
    return {
      exists: false,
      status: 0,
      contentLength: null,
      contentType: null,
      etag: null,
      error: err instanceof Error ? err.message : 'Network error verifying R2 object.',
    };
  }
}

export async function createR2PresignedDeleteUrl(
  input: R2BaseSignerInput,
): Promise<{ deleteUrl: string; expiresInSeconds: number }> {
  const expiresInSeconds = Math.max(60, Math.min(300, Math.round(input.expiresInSeconds ?? 120)));
  const signed = await signR2Request({
    method: 'DELETE',
    accountId: input.accountId,
    accessKeyId: input.accessKeyId,
    secretAccessKey: input.secretAccessKey,
    bucketName: input.bucketName,
    endpoint: input.endpoint,
    objectKey: input.objectKey,
    expiresInSeconds,
    now: input.now,
  });
  return { deleteUrl: signed.url, expiresInSeconds: signed.expiresInSeconds };
}

export async function deleteR2Object(
  input: R2BaseSignerInput,
): Promise<{ ok: boolean; status: number; error?: string }> {
  const { deleteUrl } = await createR2PresignedDeleteUrl(input);
  try {
    const res = await fetch(deleteUrl, { method: 'DELETE' });
    if (res.ok || res.status === 204 || res.status === 404) {
      return { ok: true, status: res.status };
    }
    return { ok: false, status: res.status, error: `R2 delete failed (HTTP ${res.status})` };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : 'Network error deleting R2 object.',
    };
  }
}
