/**
 * Pure Web Crypto AWS Signature Version 4 (SigV4) presigned PUT URL signer
 * for Cloudflare R2.
 *
 * Works identically in Deno (Supabase Edge Functions), Bun, Node.js 20+, and browsers
 * with ZERO external S3 SDK dependencies.
 */

export const R2_MAX_VIDEO_BYTES = 15 * 1024 * 1024; // 15 MB
export const R2_MAX_VIDEO_DURATION_SECONDS = 60; // 60 seconds
export const R2_MAX_THUMBNAIL_BYTES = 5 * 1024 * 1024; // 5 MB
export const R2_PRESIGN_DEFAULT_EXPIRES_SECONDS = 300; // 5 minutes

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

export interface R2PresignInput {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  objectKey: string;
  contentType: string;
  expiresInSeconds?: number;
  now?: Date;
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

export function normalizeR2PublicBaseUrl(raw: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/\/+$/, '');
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.href.toLowerCase().includes('.supabase.co/storage/')) return null;
    return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
  } catch {
    return null;
  }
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

export async function createR2PresignedPutUrl(
  input: R2PresignInput,
): Promise<{ uploadUrl: string; host: string; expiresInSeconds: number }> {
  const accountId = input.accountId.trim();
  const bucketName = input.bucketName.trim();
  const objectKey = input.objectKey.trim();
  const contentType = input.contentType.trim().toLowerCase();

  if (!isSafeR2Identifier(accountId)) {
    throw new Error('Invalid R2_ACCOUNT_ID.');
  }
  if (!isSafeR2Identifier(bucketName)) {
    throw new Error('Invalid R2_BUCKET_NAME.');
  }
  if (!isSafeR2ObjectKey(objectKey)) {
    throw new Error('Invalid R2 object key.');
  }
  if (!contentType || /[\r\n]/.test(contentType)) {
    throw new Error('Invalid Content-Type header.');
  }

  const expiresInSeconds = Math.max(
    60,
    Math.min(900, Math.round(input.expiresInSeconds ?? R2_PRESIGN_DEFAULT_EXPIRES_SECONDS)),
  );
  const { amzDate, dateStamp } = formatAmzTimestamp(input.now ?? new Date());
  const region = 'auto';
  const service = 's3';
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;

  const encodedKey = objectKey.split('/').map(encodeRfc3986).join('/');
  const canonicalUri = `/${encodeRfc3986(bucketName)}/${encodedKey}`;

  const queryParams: Array<[string, string]> = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${input.accessKeyId.trim()}/${credentialScope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expiresInSeconds)],
    ['X-Amz-SignedHeaders', 'content-type;host'],
  ];
  queryParams.sort((a, b) => a[0].localeCompare(b[0]));

  const canonicalQueryString = queryParams
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join('&');

  const canonicalHeaders = `content-type:${contentType}\nhost:${host}\n`;
  const signedHeaders = 'content-type;host';
  const payloadHash = 'UNSIGNED-PAYLOAD';

  const canonicalRequest = [
    'PUT',
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    await sha256Hex(canonicalRequest),
  ].join('\n');

  const encoder = new TextEncoder();
  const kDate = await hmacSha256(encoder.encode(`AWS4${input.secretAccessKey.trim()}`), dateStamp);
  const kRegion = await hmacSha256(kDate, region);
  const kService = await hmacSha256(kRegion, service);
  const kSigning = await hmacSha256(kService, 'aws4_request');
  const signature = bytesToHex(await hmacSha256(kSigning, stringToSign));

  const uploadUrl = `https://${host}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signature}`;
  return { uploadUrl, host, expiresInSeconds };
}

export async function createR2PresignedDeleteUrl(input: {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  objectKey: string;
  expiresInSeconds?: number;
  now?: Date;
}): Promise<{ deleteUrl: string; expiresInSeconds: number }> {
  const accountId = input.accountId.trim();
  const bucketName = input.bucketName.trim();
  const objectKey = input.objectKey.trim();

  if (!isSafeR2Identifier(accountId)) throw new Error('Invalid R2_ACCOUNT_ID.');
  if (!isSafeR2Identifier(bucketName)) throw new Error('Invalid R2_BUCKET_NAME.');
  if (!isSafeR2ObjectKey(objectKey)) throw new Error('Invalid R2 object key.');

  const expiresInSeconds = Math.max(60, Math.min(300, Math.round(input.expiresInSeconds ?? 120)));
  const { amzDate, dateStamp } = formatAmzTimestamp(input.now ?? new Date());
  const region = 'auto';
  const service = 's3';
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const encodedKey = objectKey.split('/').map(encodeRfc3986).join('/');
  const canonicalUri = `/${encodeRfc3986(bucketName)}/${encodedKey}`;

  const queryParams: Array<[string, string]> = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${input.accessKeyId.trim()}/${credentialScope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expiresInSeconds)],
    ['X-Amz-SignedHeaders', 'host'],
  ];
  queryParams.sort((a, b) => a[0].localeCompare(b[0]));

  const canonicalQueryString = queryParams
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join('&');

  const canonicalRequest = [
    'DELETE',
    canonicalUri,
    canonicalQueryString,
    `host:${host}\n`,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    await sha256Hex(canonicalRequest),
  ].join('\n');

  const encoder = new TextEncoder();
  const kDate = await hmacSha256(encoder.encode(`AWS4${input.secretAccessKey.trim()}`), dateStamp);
  const kRegion = await hmacSha256(kDate, region);
  const kService = await hmacSha256(kRegion, service);
  const kSigning = await hmacSha256(kService, 'aws4_request');
  const signature = bytesToHex(await hmacSha256(kSigning, stringToSign));

  return {
    deleteUrl: `https://${host}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signature}`,
    expiresInSeconds,
  };
}

export async function deleteR2Object(input: {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  objectKey: string;
}): Promise<{ ok: boolean; status: number; error?: string }> {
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

