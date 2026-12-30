import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';

export const DEDICATED_PROJECT_REF = 'zrrswraouvjceoacrkhw';

export type UserRole =
  | 'USER'
  | 'CREATOR'
  | 'SUPPORT_AGENT'
  | 'MODERATOR'
  | 'CONTENT_MANAGER'
  | 'FINANCE_ADMIN'
  | 'ADMIN'
  | 'GRSEI_ADMIN'
  | 'SUPER_ADMIN';

export const ROLE_RANK: Record<UserRole, number> = {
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

export const ROLE_PERMISSIONS: Record<UserRole, ReadonlyArray<AdminPermission>> = {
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

export function hasRolePermission(role: UserRole, perm: AdminPermission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(perm) ?? false;
}

export function getJwtAssuranceLevel(token: string): 'aal1' | 'aal2' | 'unknown' {
  const parts = token.split('.');
  if (parts.length !== 3) return 'unknown';
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded)) as { aal?: string };
    if (payload.aal === 'aal2') return 'aal2';
    if (payload.aal === 'aal1') return 'aal1';
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

export function getCorsHeaders(req: Request): Record<string, string> {
  const configuredOrigin = (Deno.env.get('TU_APP_ALLOWED_ORIGIN') ?? '').trim();
  const requestOrigin = req.headers.get('Origin') ?? '';
  const allowedList = [
    configuredOrigin,
    'https://www.grseirefugeesports.org',
    'https://grseirefugeesports.org',
    'https://localhost',
    'capacitor://localhost',
    'http://localhost:3000',
  ].filter(Boolean);

  const allowOrigin =
    requestOrigin && allowedList.includes(requestOrigin)
      ? requestOrigin
      : configuredOrigin || 'https://www.grseirefugeesports.org';

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-tu-cron-secret',
    'Vary': 'Origin',
  };
}

export function jsonResponse(
  req: Request,
  status: number,
  body: Record<string, unknown>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...getCorsHeaders(req),
      'Content-Type': 'application/json',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export function getAdminClient(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!url || !serviceKey) {
    throw new Error('Missing server-side Supabase environment variables.');
  }
  const parsed = new URL(url);
  if (parsed.hostname !== `${DEDICATED_PROJECT_REF}.supabase.co`) {
    throw new Error(`Project isolation guard failed: expected ${DEDICATED_PROJECT_REF}`);
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function getAnonClient(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  if (!url || !anonKey) {
    throw new Error('Missing Supabase public environment variables.');
  }
  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function verifyAuthenticatedUser(
  req: Request,
  admin: SupabaseClient,
): Promise<{ userId: string; email: string; token: string } | null> {
  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user?.id) return null;
  return {
    userId: data.user.id,
    email: data.user.email ?? '',
    token,
  };
}

export async function getUserRoleState(
  admin: SupabaseClient,
  userId: string,
): Promise<{ role: UserRole; suspended: boolean }> {
  let { data, error } = await admin
    .from('tu_user_roles')
    .select('role, suspended')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    const errText = `${error.code ?? ''} ${error.message ?? ''}`.toLowerCase();
    if (errText.includes('42703') || errText.includes('pgrst204') || errText.includes('does not exist')) {
      const fallback = await admin
        .from('tu_user_roles')
        .select('role')
        .eq('user_id', userId)
        .maybeSingle();
      data = fallback.data ? { role: fallback.data.role, suspended: false } : null;
      error = fallback.error;
    }
  }

  if (error || !data) return { role: 'USER', suspended: false };
  const role = (data.role as UserRole) in ROLE_RANK ? (data.role as UserRole) : 'USER';
  return { role, suspended: Boolean((data as { suspended?: unknown }).suspended) };
}

export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyHmacSha256Hex(
  secret: string,
  payload: string,
  signatureHex: string,
): Promise<boolean> {
  if (!secret || !signatureHex) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  const computed = Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return timingSafeEqual(computed, signatureHex.trim().toLowerCase());
}

export function isValidStoragePath(path: string, requiredPrefix?: string): boolean {
  if (!path || typeof path !== 'string') return false;
  if (path.startsWith('/') || path.includes('..') || path.includes('\\')) return false;
  if (/[\u0000-\u001F\u007F]/.test(path)) return false;
  if (requiredPrefix && !path.startsWith(`${requiredPrefix}/`)) return false;
  return /^[a-zA-Z0-9._/-]+$/.test(path);
}

export async function sha256ShortHash(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
