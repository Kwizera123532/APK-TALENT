import type { UserRole } from '../types/talent';

export const ROLE_HIERARCHY: Record<UserRole, number> = {
  SUPER_ADMIN: 100,
  GRSEI_ADMIN: 80,
  MODERATOR: 60,
  CREATOR: 20,
  USER: 10,
};

export const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Super Admin',
  GRSEI_ADMIN: 'GRSEI Admin',
  MODERATOR: 'Moderator',
  CREATOR: 'Creator',
  USER: 'Regular User',
};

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
  return hasRoleAtLeast(actorRole, 'MODERATOR');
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
  return hasRoleAtLeast(actorRole, 'MODERATOR');
}

export function canModerate(actorRole: UserRole | undefined): boolean {
  return hasRoleAtLeast(actorRole, 'MODERATOR');
}

export function canSuspendUser(
  actorRole: UserRole | undefined,
  targetRole: UserRole | undefined,
): boolean {
  const a = ROLE_HIERARCHY[actorRole ?? 'USER'];
  const t = ROLE_HIERARCHY[targetRole ?? 'USER'];
  return a >= ROLE_HIERARCHY.GRSEI_ADMIN && a > t;
}

export function canManageRoles(actorRole: UserRole | undefined): boolean {
  return (actorRole ?? 'USER') === 'SUPER_ADMIN';
}

export function canAccessAdminConsole(actorRole: UserRole | undefined): boolean {
  return hasRoleAtLeast(actorRole, 'MODERATOR');
}

export function canViewAuditLogs(actorRole: UserRole | undefined): boolean {
  return hasRoleAtLeast(actorRole, 'GRSEI_ADMIN');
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
  if (!raw) return false;
  if (raw.startsWith('/') || raw.startsWith('blob:')) return true;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const MAX_IMAGE_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_VIDEO_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];

export function validateUploadFile(file: File): { ok: boolean; error?: string } {
  const isImage = ALLOWED_IMAGE_TYPES.includes(file.type);
  const isVideo = ALLOWED_VIDEO_TYPES.includes(file.type);
  if (!isImage && !isVideo) {
    return {
      ok: false,
      error: 'Unsupported file format. Use JPG, PNG, WebP, GIF, MP4, or WebM.',
    };
  }
  if (isImage && file.size > MAX_IMAGE_UPLOAD_BYTES) {
    return { ok: false, error: 'Image exceeds the 10 MB security limit.' };
  }
  if (isVideo && file.size > MAX_VIDEO_UPLOAD_BYTES) {
    return { ok: false, error: 'Video exceeds the 100 MB security limit.' };
  }
  return { ok: true };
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
