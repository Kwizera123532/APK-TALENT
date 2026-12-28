import { describe, expect, it } from 'bun:test';
import { bootstrapSession, createInitialSeed } from '../data/store';
import {
  ADMIN_EMAIL,
  OFFICIAL_APP_ICON,
  OFFICIAL_MODERATION_REASONS,
  type UserRole,
} from '../types/talent';
import {
  ROLE_HIERARCHY,
  ROLE_LABELS,
  ROLE_PERMISSION_MATRIX,
  canAccessAdminConsole,
  canGrantRole,
  canModerate,
  canSuspendUser,
  canViewAuditLogs,
  hasPermission,
} from '../utils/securityPolicy';
import { createR2PresignedDeleteUrl } from '../../supabase/functions/_shared/r2Signer';

describe('Official Super Admin Security & Anti-Elevation', () => {
  it('never elevates an account to SUPER_ADMIN based on owner email alone', () => {
    const seed = createInitialSeed();
    const next = bootstrapSession(
      seed,
      {
        uid: 'user_unverified_owner',
        email: ADMIN_EMAIL,
        displayName: 'Sebastien',
        photoUrl: OFFICIAL_APP_ICON,
      },
      false,
    );
    const profile = next.profiles.find((p) => p.userId === 'user_unverified_owner');
    expect(profile).toBeDefined();
    expect(profile?.role).toBe('CREATOR');
    expect(canAccessAdminConsole(profile?.role)).toBe(false);
    expect(canGrantRole(profile?.role, 'ADMIN')).toBe(false);
  });

  it('allows explicit verifiedBootstrapRole to establish SUPER_ADMIN', () => {
    const seed = createInitialSeed();
    const next = bootstrapSession(
      seed,
      {
        uid: 'user_verified_owner',
        email: ADMIN_EMAIL,
        displayName: 'Sebastien',
        photoUrl: OFFICIAL_APP_ICON,
      },
      false,
      undefined,
      { verifiedBootstrapRole: 'SUPER_ADMIN' },
    );
    const profile = next.profiles.find((p) => p.userId === 'user_verified_owner');
    expect(profile?.role).toBe('SUPER_ADMIN');
    expect(canAccessAdminConsole(profile?.role)).toBe(true);
    expect(canGrantRole(profile?.role, 'MODERATOR')).toBe(true);
    expect(canViewAuditLogs(profile?.role)).toBe(true);
  });
});

describe('9-Role RBAC Permission Matrix', () => {
  const allRoles: UserRole[] = [
    'SUPER_ADMIN',
    'ADMIN',
    'GRSEI_ADMIN',
    'FINANCE_ADMIN',
    'CONTENT_MANAGER',
    'MODERATOR',
    'SUPPORT_AGENT',
    'CREATOR',
    'USER',
  ];

  it('defines hierarchy rank, label, and permission list for all 9 roles', () => {
    for (const role of allRoles) {
      expect(typeof ROLE_HIERARCHY[role]).toBe('number');
      expect(ROLE_HIERARCHY[role] > 0).toBe(true);
      expect(ROLE_LABELS[role].length > 0).toBe(true);
      expect(Array.isArray(ROLE_PERMISSION_MATRIX[role])).toBe(true);
    }
    expect(ROLE_HIERARCHY.SUPER_ADMIN).toBeGreaterThan(ROLE_HIERARCHY.ADMIN);
    expect(ROLE_HIERARCHY.ADMIN).toBeGreaterThan(ROLE_HIERARCHY.FINANCE_ADMIN);
    expect(ROLE_HIERARCHY.FINANCE_ADMIN).toBeGreaterThan(ROLE_HIERARCHY.CONTENT_MANAGER);
    expect(ROLE_HIERARCHY.CONTENT_MANAGER).toBeGreaterThan(ROLE_HIERARCHY.MODERATOR);
    expect(ROLE_HIERARCHY.MODERATOR).toBeGreaterThan(ROLE_HIERARCHY.SUPPORT_AGENT);
    expect(ROLE_HIERARCHY.SUPPORT_AGENT).toBeGreaterThan(ROLE_HIERARCHY.CREATOR);
    expect(ROLE_HIERARCHY.CREATOR).toBeGreaterThan(ROLE_HIERARCHY.USER);
  });

  it('isolates FINANCE_ADMIN to finance/payouts/monetization/audit only', () => {
    expect(hasPermission('FINANCE_ADMIN', 'view_overview')).toBe(true);
    expect(hasPermission('FINANCE_ADMIN', 'view_finance')).toBe(true);
    expect(hasPermission('FINANCE_ADMIN', 'manage_payouts')).toBe(true);
    expect(hasPermission('FINANCE_ADMIN', 'manage_monetization')).toBe(true);
    expect(hasPermission('FINANCE_ADMIN', 'view_audit_logs')).toBe(true);

    expect(hasPermission('FINANCE_ADMIN', 'moderate_content')).toBe(false);
    expect(hasPermission('FINANCE_ADMIN', 'manage_users')).toBe(false);
    expect(hasPermission('FINANCE_ADMIN', 'manage_staff')).toBe(false);
    expect(hasPermission('FINANCE_ADMIN', 'manage_settings')).toBe(false);
    expect(canSuspendUser('FINANCE_ADMIN', 'USER')).toBe(false);
  });

  it('isolates MODERATOR and CONTENT_MANAGER away from finance, payouts, and staff', () => {
    for (const role of ['MODERATOR', 'CONTENT_MANAGER'] as const) {
      expect(canModerate(role)).toBe(true);
      expect(hasPermission(role, 'moderate_content')).toBe(true);
      expect(hasPermission(role, 'manage_reports')).toBe(true);
      expect(hasPermission(role, 'view_finance')).toBe(false);
      expect(hasPermission(role, 'manage_payouts')).toBe(false);
      expect(hasPermission(role, 'manage_users')).toBe(false);
      expect(hasPermission(role, 'manage_staff')).toBe(false);
      expect(hasPermission(role, 'manage_settings')).toBe(false);
    }
  });

  it('restricts SUPPORT_AGENT to overview, support, and reports only', () => {
    expect(canAccessAdminConsole('SUPPORT_AGENT')).toBe(true);
    expect(hasPermission('SUPPORT_AGENT', 'manage_support')).toBe(true);
    expect(hasPermission('SUPPORT_AGENT', 'manage_reports')).toBe(true);
    expect(hasPermission('SUPPORT_AGENT', 'moderate_content')).toBe(false);
    expect(hasPermission('SUPPORT_AGENT', 'view_finance')).toBe(false);
    expect(hasPermission('SUPPORT_AGENT', 'manage_users')).toBe(false);
    expect(hasPermission('SUPPORT_AGENT', 'view_audit_logs')).toBe(false);
  });

  it('restricts role grants, staff management, and platform settings strictly to SUPER_ADMIN', () => {
    for (const role of allRoles) {
      const expected = role === 'SUPER_ADMIN';
      expect(canGrantRole(role, 'SUPPORT_AGENT')).toBe(expected);
      expect(hasPermission(role, 'manage_staff')).toBe(expected);
      expect(hasPermission(role, 'manage_settings')).toBe(expected);
    }
    expect(canSuspendUser('ADMIN', 'USER')).toBe(true);
    expect(canSuspendUser('ADMIN', 'SUPER_ADMIN')).toBe(false);
    expect(canSuspendUser('ADMIN', 'ADMIN')).toBe(false);
  });

  it('denies all admin permissions to CREATOR and USER', () => {
    for (const role of ['CREATOR', 'USER'] as const) {
      expect(canAccessAdminConsole(role)).toBe(false);
      expect(canModerate(role)).toBe(false);
      expect(canViewAuditLogs(role)).toBe(false);
      expect(canSuspendUser(role, 'USER')).toBe(false);
      expect(ROLE_PERMISSION_MATRIX[role].length).toBe(0);
    }
  });
});

describe('Official Moderation Reasons & R2 Deletion Signer', () => {
  it('contains all 10 official policy violation reason codes', () => {
    expect(OFFICIAL_MODERATION_REASONS.length).toBe(10);
    const codes = OFFICIAL_MODERATION_REASONS.map((r) => r.code);
    const expectedCodes = [
      'SEXUAL_EXPLOITATION',
      'VIOLENCE_DANGEROUS',
      'HARASSMENT_BULLYING',
      'HATE_SPEECH',
      'SCAMS_FRAUD',
      'SPAM',
      'COPYRIGHT_VIOLATION',
      'ILLEGAL_CONTENT',
      'MISINFORMATION',
      'OTHER_POLICY_VIOLATION',
    ];
    for (const code of expectedCodes) {
      expect(codes.includes(code)).toBe(true);
    }
  });

  it('generates a valid HTTPS AWS SigV4 presigned DELETE URL for safe R2 keys', async () => {
    const result = await createR2PresignedDeleteUrl({
      accountId: 'acct1234567890abcdef',
      accessKeyId: 'test-access-key',
      secretAccessKey: 'test-secret-key',
      bucketName: 'talent-unbound-videos',
      objectKey: 'videos/user-123/clip-456.mp4',
      expiresInSeconds: 120,
      now: new Date('2026-12-28T12:00:00Z'),
    });

    expect(result.expiresInSeconds).toBe(120);
    const parsed = new URL(result.deleteUrl);
    expect(parsed.protocol).toBe('https:');
    expect(parsed.hostname).toBe('acct1234567890abcdef.r2.cloudflarestorage.com');
    expect(parsed.pathname).toBe('/talent-unbound-videos/videos/user-123/clip-456.mp4');
    expect(parsed.searchParams.get('X-Amz-Algorithm')).toBe('AWS4-HMAC-SHA256');
    expect(parsed.searchParams.get('X-Amz-SignedHeaders')).toBe('host');
    expect(parsed.searchParams.get('X-Amz-Expires')).toBe('120');
    expect((parsed.searchParams.get('X-Amz-Signature') ?? '').length).toBe(64);
  });

  it('rejects unsafe R2 object keys with path traversal or invalid prefixes', async () => {
    const badKeys = [
      '../secret/file.mp4',
      'videos/../../etc/passwd',
      '/videos/user-123/clip.mp4',
      'private/user-123/clip.mp4',
      'videos\\user-123\\clip.mp4',
    ];
    for (const objectKey of badKeys) {
      let threw = false;
      try {
        await createR2PresignedDeleteUrl({
          accountId: 'acct1234567890abcdef',
          accessKeyId: 'test-access-key',
          secretAccessKey: 'test-secret-key',
          bucketName: 'talent-unbound-videos',
          objectKey,
        });
      } catch {
        threw = true;
      }
      expect(threw).toBe(true);
    }
  });
});
