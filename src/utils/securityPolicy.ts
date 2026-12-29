import type { UserRole } from '../types/talent';

export const ROLE_HIERARCHY: Record<UserRole, number> = {
  SUPER_ADMIN: 100,
  ADMIN: 80,
  GRSEI_ADMIN: 80,
  FINANCE_ADMIN: 70,
  CONTENT_MANAGER: 65,
  MODERATOR: 60,
  SUPPORT_AGENT: 40,
  CREATOR: 20,
  USER: 10,
};

export const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Super Admin',
  ADMIN: 'Admin',
  GRSEI_ADMIN: 'Platform Admin',
  FINANCE_ADMIN: 'Finance Admin',
  CONTENT_MANAGER: 'Content Manager',
  MODERATOR: 'Moderator',
  SUPPORT_AGENT: 'Support Agent',
  CREATOR: 'Creator',
  USER: 'Regular User',
};

export type AdminPermission =
  | 'view_overview'
  | 'manage_users'
  | 'moderate_content'
  | 'moderate_comments'
  | 'manage_reports'
  | 'manage_live'
  | 'manage_monetization'
  | 'manage_verifications'
  | 'view_finance'
  | 'manage_payouts'
  | 'manage_support'
  | 'manage_staff'
  | 'manage_settings'
  | 'view_audit_logs'
  | 'log_dm_justification';

export const ROLE_PERMISSION_MATRIX: Record<UserRole, ReadonlyArray<AdminPermission>> = {
  SUPER_ADMIN: [
    'view_overview', 'manage_users', 'moderate_content', 'moderate_comments',
    'manage_reports', 'manage_live', 'manage_monetization', 'manage_verifications',
    'view_finance', 'manage_payouts', 'manage_support', 'manage_staff',
    'manage_settings', 'view_audit_logs', 'log_dm_justification',
  ],
  ADMIN: [
    'view_overview', 'manage_users', 'moderate_content', 'moderate_comments',
    'manage_reports', 'manage_live', 'manage_monetization', 'manage_verifications',
    'view_finance', 'manage_support', 'view_audit_logs', 'log_dm_justification',
  ],
  GRSEI_ADMIN: [
    'view_overview', 'manage_users', 'moderate_content', 'moderate_comments',
    'manage_reports', 'manage_live', 'manage_monetization', 'manage_verifications',
    'view_finance', 'manage_support', 'view_audit_logs', 'log_dm_justification',
  ],
  FINANCE_ADMIN: [
    'view_overview', 'view_finance', 'manage_payouts', 'manage_monetization', 'view_audit_logs',
  ],
  CONTENT_MANAGER: [
    'view_overview', 'moderate_content', 'moderate_comments', 'manage_reports', 'manage_live',
  ],
  MODERATOR: [
    'view_overview', 'moderate_content', 'moderate_comments', 'manage_reports', 'manage_live',
  ],
  SUPPORT_AGENT: ['view_overview', 'manage_support', 'manage_reports'],
  CREATOR: [],
  USER: [],
};

export function hasPermission(role: UserRole | undefined, permission: AdminPermission): boolean {
  const actual = role ?? 'USER';
  return ROLE_PERMISSION_MATRIX[actual]?.includes(permission) ?? false;
}

export function canGrantRole(actorRole: UserRole | undefined, targetRole: UserRole): boolean {
  if ((actorRole ?? 'USER') !== 'SUPER_ADMIN') return false;
  return targetRole in ROLE_HIERARCHY;
}

export function hasRoleAtLeast(role: UserRole | undefined, min: UserRole): boolean {
  const actual = role ?? 'USER';
  return ROLE_HIERARCHY[actual] >= ROLE_HIERARCHY[min];
}

export function canDeletePost(
  actorUid: string,
  actorRole: UserRole | undefined,
  postAuthorId: string,
): boolean {
  if (!actorUid) return false;
  if (actorUid === postAuthorId) return true;
  return hasPermission(actorRole, 'moderate_content');
}

export function canDeleteComment(
  actorUid: string,
  actorRole: UserRole | undefined,
  commentAuthorId: string,
  postAuthorId?: string,
): boolean {
  if (!actorUid) return false;
  if (actorUid === commentAuthorId) return true;
  if (postAuthorId && actorUid === postAuthorId) return true;
  return hasPermission(actorRole, 'moderate_comments');
}

export function canModerate(actorRole: UserRole | undefined): boolean {
  return hasPermission(actorRole, 'moderate_content');
}

export function canSuspendUser(
  actorRole: UserRole | undefined,
  targetRole: UserRole | undefined,
): boolean {
  const a = ROLE_HIERARCHY[actorRole ?? 'USER'];
  const t = ROLE_HIERARCHY[targetRole ?? 'USER'];
  return hasPermission(actorRole, 'manage_users') && a > t;
}

export function canManageRoles(actorRole: UserRole | undefined): boolean {
  return (actorRole ?? 'USER') === 'SUPER_ADMIN';
}

export function canAccessAdminConsole(actorRole: UserRole | undefined): boolean {
  return hasPermission(actorRole, 'view_overview');
}

export function canViewAuditLogs(actorRole: UserRole | undefined): boolean {
  return hasPermission(actorRole, 'view_audit_logs');
}

export function anonymizeActorId(uid: string): string {
  // Deterministic non-reversible short digest for audit logs without retaining raw emails/PII
  let hash = 2166136261;
  for (let i = 0; i < uid.length; i++) {
    hash ^= uid.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `usr_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export function isSafeHttpUrl(raw: string | null | undefined): boolean {
  if (!raw || typeof raw !== 'string') return false;
  // Strip control characters and leading/trailing whitespace used to obfuscate schemes
  const cleaned = raw.replace(/[\u0000-\u001F\u007F]+/g, '').trim();
  if (!cleaned) return false;
  if (cleaned.startsWith('/') && !cleaned.startsWith('//')) return true;
  if (cleaned.startsWith('blob:')) return true;
  try {
    const parsed = new URL(cleaned);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const MAX_AVATAR_DATA_URL_LENGTH = 1_500_000;
const SAFE_IMAGE_DATA_URL_RE =
  /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

export function isSafeImageDataUrl(raw: string | null | undefined): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_AVATAR_DATA_URL_LENGTH) return false;
  return SAFE_IMAGE_DATA_URL_RE.test(trimmed);
}

export function isSafeAvatarSrc(raw: string | null | undefined): boolean {
  return isSafeHttpUrl(raw) || isSafeImageDataUrl(raw);
}

export const MAX_IMAGE_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_VIDEO_UPLOAD_BYTES = 5 * 1024 * 1024 * 1024; // 5 GiB R2 single-PUT technical ceiling; tier limits are enforced separately
export const MAX_VIDEO_DURATION_SECONDS = 120; // Premium maximum; account tier limits are enforced separately
export const MAX_THUMBNAIL_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];
const ALLOWED_IMAGE_EXTS = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
const ALLOWED_VIDEO_EXTS = ['.mp4', '.webm', '.mov'];
const BLOCKED_EXTENSIONS = ['.svg', '.html', '.htm', '.js', '.mjs', '.php', '.exe', '.sh', '.bat', '.apk'];

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

export function validateVideoDuration(
  durationSeconds: number | null | undefined,
): { ok: boolean; error?: string } {
  if (
    typeof durationSeconds !== 'number' ||
    !Number.isFinite(durationSeconds) ||
    durationSeconds <= 0
  ) {
    return {
      ok: false,
      error:
        'Could not read video duration. Please select a valid MP4, MOV, or WebM video up to 120 seconds.',
    };
  }
  if (durationSeconds > MAX_VIDEO_DURATION_SECONDS) {
    const rounded = Math.ceil(durationSeconds);
    return {
      ok: false,
      error: `Video is ${rounded}s long, which exceeds the 120-second maximum limit. Please trim it to 120 seconds or shorter.`,
    };
  }
  return { ok: true };
}

export function isAllowedR2PublicVideoUrl(raw: string | null | undefined): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const cleaned = raw.replace(/[\u0000-\u001F\u007F]+/g, '').trim();
  if (!cleaned) return false;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:') return false;
    // Never allow videos to be stored in or served from Supabase Storage
    const lower = parsed.href.toLowerCase();
    if (lower.includes('.supabase.co/storage/')) return false;
    return Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function validateUploadFile(file: {
  name?: string;
  type: string;
  size: number;
}): { ok: boolean; error?: string } {
  if (!file || !Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, error: 'Empty or invalid file.' };
  }
  const lowerName = (file.name ?? '').trim().toLowerCase();
  if (lowerName) {
    const ext = lowerName.includes('.') ? lowerName.slice(lowerName.lastIndexOf('.')) : '';
    if (BLOCKED_EXTENSIONS.includes(ext)) {
      return { ok: false, error: 'This file extension is blocked for security.' };
    }
    const isAllowedImageExt = ALLOWED_IMAGE_EXTS.includes(ext);
    const isAllowedVideoExt = ALLOWED_VIDEO_EXTS.includes(ext);
    if (ext && !isAllowedImageExt && !isAllowedVideoExt) {
      return {
        ok: false,
        error: 'Unsupported file extension. Use JPG, PNG, WebP, GIF, MP4, MOV, or WebM.',
      };
    }
    if (file.type && ALLOWED_IMAGE_TYPES.includes(file.type) && ext && !isAllowedImageExt) {
      return { ok: false, error: 'File MIME type does not match its extension.' };
    }
    if (file.type && ALLOWED_VIDEO_TYPES.includes(file.type) && ext && !isAllowedVideoExt) {
      return { ok: false, error: 'File MIME type does not match its extension.' };
    }
  }
  const isImage = ALLOWED_IMAGE_TYPES.includes(file.type);
  const isVideo = ALLOWED_VIDEO_TYPES.includes(file.type);
  if (!isImage && !isVideo) {
    return {
      ok: false,
      error: 'Unsupported file format. Use JPG, PNG, WebP, GIF, MP4, MOV, or WebM.',
    };
  }
  if (isImage && file.size > MAX_IMAGE_UPLOAD_BYTES) {
    return { ok: false, error: 'Image exceeds the 10 MB security limit.' };
  }
  if (isVideo && file.size > MAX_VIDEO_UPLOAD_BYTES) {
    return {
      ok: false,
      error: `Video is ${formatBytesCompact(file.size)}, which exceeds the 5 GB maximum single-upload size.`,
    };
  }
  return { ok: true };
}

export const MAX_AUDIO_UPLOAD_BYTES = 20 * 1024 * 1024; // 20 MB
const ALLOWED_AUDIO_TYPES = [
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/aac',
  'audio/ogg',
  'audio/webm',
];
const ALLOWED_AUDIO_EXTS = ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.webm'];

export function validateAudioFile(file: {
  name?: string;
  type: string;
  size: number;
}): { ok: boolean; error?: string } {
  if (!file || !Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, error: 'Empty or invalid audio file.' };
  }
  const lowerName = (file.name ?? '').trim().toLowerCase();
  if (lowerName) {
    const ext = lowerName.includes('.') ? lowerName.slice(lowerName.lastIndexOf('.')) : '';
    if (BLOCKED_EXTENSIONS.includes(ext)) {
      return { ok: false, error: 'This file extension is blocked for security.' };
    }
    if (ext && !ALLOWED_AUDIO_EXTS.includes(ext)) {
      return {
        ok: false,
        error: 'Unsupported audio format. Use MP3, WAV, M4A, AAC, or OGG.',
      };
    }
  }
  if (file.type && !ALLOWED_AUDIO_TYPES.includes(file.type)) {
    return {
      ok: false,
      error: 'Unsupported audio MIME type. Use MP3, WAV, M4A, AAC, or OGG.',
    };
  }
  if (file.size > MAX_AUDIO_UPLOAD_BYTES) {
    return { ok: false, error: 'Audio file exceeds the 20 MB limit.' };
  }
  return { ok: true };
}

export function isValidAmountUsd(amount: unknown, min = 0.01, max = 10000): amount is number {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return false;
  if (amount < min || amount > max) return false;
  // Reject sub-cent precision to eliminate rounding manipulation
  return Math.abs(amount * 100 - Math.round(amount * 100)) < 1e-6;
}

export function calculateFinancialSplit(
  grossAmountUsd: number,
  feeRate = 0.15,
): { grossUsd: number; platformFeeUsd: number; netAmountUsd: number } {
  const safeGrossCents = Math.round(grossAmountUsd * 100);
  const feeCents = Math.round(safeGrossCents * feeRate);
  const netCents = safeGrossCents - feeCents;
  return {
    grossUsd: safeGrossCents / 100,
    platformFeeUsd: feeCents / 100,
    netAmountUsd: netCents / 100,
  };
}

export function isEligibleAdult(birthYear?: number | null, isAdultVerified?: boolean): boolean {
  if (isAdultVerified) return true;
  if (!birthYear) return true; // Default creator demo accounts; enforce strictly once DOB verified
  const currentYear = new Date().getFullYear();
  return currentYear - birthYear >= 18;
}

export function generateSessionToken(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
