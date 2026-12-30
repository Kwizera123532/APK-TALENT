import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import type { AccountStatus, AuthSession, UserRole } from '../types/talent';
import { ROLE_HIERARCHY } from '../utils/securityPolicy';
import {
  getPreferredHandleFromUser,
  getSupabaseAuthConfigError,
  getSupabaseClient,
  mapSupabaseUserToAuthSession,
} from './supabaseClient';
import {
  callTalentUnboundEdgeFunction,
  resolveRuntimeSupabaseConfig,
} from './supabaseConfig';

export interface ServerRoleState {
  role: UserRole;
  verifiedCreator: boolean;
  suspended: boolean;
  accountStatus: AccountStatus;
  roleLookupError?: string;
}

export const DEFAULT_ROLE_STATE: ServerRoleState = {
  role: 'CREATOR',
  verifiedCreator: false,
  suspended: false,
  accountStatus: 'ACTIVE',
};

export interface SupabaseAuthResult {
  ok: boolean;
  session?: AuthSession;
  accessToken?: string;
  user?: User;
  preferredHandle?: string;
  profile?: { handle: string; displayName: string; bio: string | null; avatarPath: string | null; category: string; websiteUrl: string | null; location: string | null };
  roleState?: ServerRoleState;
  assuranceLevel?: 'aal1' | 'aal2' | 'unknown';
  needsEmailConfirmation?: boolean;
  emailConfirmed?: boolean;
  message?: string;
  error?: string;
}

export function normalizeHandleInput(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 24);
  return cleaned ? `@${cleaned}` : '';
}

export function isValidEmailInput(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function extractJwtAssuranceLevel(
  accessToken: string | null | undefined,
): 'aal1' | 'aal2' | 'unknown' {
  if (!accessToken || typeof accessToken !== 'string') return 'unknown';
  const parts = accessToken.split('.');
  if (parts.length !== 3) return 'unknown';
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const decoded = atob(padded);
    const payload = JSON.parse(decoded) as { aal?: unknown };
    if (payload.aal === 'aal2') return 'aal2';
    if (payload.aal === 'aal1') return 'aal1';
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

export function mapSupabaseAuthError(err: unknown): string {
  const raw =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message: unknown }).message ?? '')
      : typeof err === 'string'
        ? err
        : '';
  const msg = raw.trim();
  const lower = msg.toLowerCase();

  if (!msg) return 'Authentication request failed. Please try again.';
  if (lower.includes('invalid login credentials')) {
    return 'Invalid email or password. If you already have an account, check your credentials and try again.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Please verify your email address first. Check your inbox or resend the verification email below.';
  }
  if (lower.includes('user already registered') || lower.includes('already been registered')) {
    return 'An account with this email already exists. Please sign in instead — do not create a duplicate account.';
  }
  if (lower.includes('password should be at least') || lower.includes('weak password')) {
    return 'Please choose a stronger password (at least 8 characters recommended).';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Too many attempts. Please wait a moment before trying again.';
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 'Network error contacting Supabase Auth. Check your connection and try again.';
  }
  if (lower.includes('invalid email') || lower.includes('unable to validate email')) {
    return 'Please enter a valid email address.';
  }
  if (lower.includes('otp expired') || lower.includes('token has expired') || lower.includes('expired')) {
    return 'This 6-digit verification code has expired. Tap "Resend code" to request a fresh code.';
  }
  if (lower.includes('invalid otp') || lower.includes('token is invalid') || lower.includes('invalid token')) {
    return 'Invalid 6-digit verification code. Double-check the newest email code and try again.';
  }
  if (lower.includes('signups not allowed')) {
    return 'No verified account was found for that email. Please sign up first or verify your email address.';
  }
  if (lower.includes('email rate limit') || lower.includes('for security purposes, you can only request this after')) {
    return 'A code was already sent recently. Please wait 60 seconds before requesting a new code.';
  }
  if (lower.includes('edge function returned a non-2xx')) {
    return 'The verification service returned an error. Confirm Resend/SMTP secrets are set for noreply@grseirefugeesports.org in Supabase, or sign in with your password.';
  }
  return msg;
}

function getSafeAuthRedirectUrl(): string | undefined {
  if (typeof window === 'undefined' || !window.location?.origin) return undefined;
  return `${window.location.origin}${window.location.pathname}`;
}

function isMissingColumnSchemaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code ?? '').toLowerCase() : '';
  const msg = 'message' in err ? String((err as { message?: unknown }).message ?? '').toLowerCase() : '';
  return (
    code === '42703' ||
    code === 'pgrst204' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the')
  );
}

const ROLE_SELECT_CANDIDATES: ReadonlyArray<string> = [
  'role, account_status, suspended, verified_creator',
  'role, suspended, verified_creator',
  'role, account_status',
  'role',
];

/**
 * Reads the authenticated user's authoritative role from public.tu_user_roles.
 * SECURITY:
 * - Never trusts email strings or client metadata for elevated roles.
 * - Fails closed to non-privileged CREATOR role on missing rows or errors.
 * - Resiliently falls back across narrower column sets ONLY when PostgREST reports
 *   a missing column (42703 / PGRST204), preventing silent SUPER_ADMIN downgrade
 *   when optional migrations have not added account_status/suspended/verified_creator yet.
 */
export async function fetchServerVerifiedRole(
  client: SupabaseClient,
  userId: string,
): Promise<ServerRoleState> {
  if (!userId) return DEFAULT_ROLE_STATE;

  let lastErrorMessage = '';
  for (const columns of ROLE_SELECT_CANDIDATES) {
    try {
      const { data, error } = await client
        .from('tu_user_roles')
        .select(columns)
        .eq('user_id', userId)
        .maybeSingle();

      if (error) {
        if (isMissingColumnSchemaError(error)) {
          lastErrorMessage = error.message ?? 'Schema column mismatch on tu_user_roles.';
          continue;
        }
        return {
          ...DEFAULT_ROLE_STATE,
          roleLookupError: error.message ?? 'Failed to read role from tu_user_roles.',
        };
      }

      if (!data) {
        return DEFAULT_ROLE_STATE;
      }

      const row = data as unknown as {
        role?: unknown;
        account_status?: unknown;
        suspended?: unknown;
        verified_creator?: unknown;
      };
      const rawRole = String(row.role ?? 'CREATOR');
      const role: UserRole =
        rawRole in ROLE_HIERARCHY ? (rawRole as UserRole) : 'CREATOR';
      const rawStatus = String(row.account_status ?? 'ACTIVE');
      const accountStatus: AccountStatus =
        rawStatus === 'RESTRICTED' ||
        rawStatus === 'SUSPENDED' ||
        rawStatus === 'BANNED'
          ? rawStatus
          : 'ACTIVE';

      return {
        role,
        verifiedCreator: Boolean(row.verified_creator),
        suspended:
          Boolean(row.suspended) ||
          accountStatus === 'SUSPENDED' ||
          accountStatus === 'BANNED',
        accountStatus,
      };
    } catch (err) {
      return {
        ...DEFAULT_ROLE_STATE,
        roleLookupError:
          err instanceof Error ? err.message : 'Unexpected error reading tu_user_roles.',
      };
    }
  }

  return {
    ...DEFAULT_ROLE_STATE,
    roleLookupError: lastErrorMessage || 'Could not match tu_user_roles schema columns.',
  };
}

export async function hydrateFromSupabaseSession(
  client: SupabaseClient,
  session: Session,
): Promise<SupabaseAuthResult> {
  const user = session.user;
  if (!user?.id) {
    return { ok: false, error: 'Active Supabase session is missing user information.' };
  }
  const roleState = await fetchServerVerifiedRole(client, user.id);
  const { data: profileRow, error: profileError } = await client
    .from('tu_profiles')
    .select('handle, display_name, bio, avatar_path, category, website_url, location')
    .eq('user_id', user.id)
    .maybeSingle();
  const profile =
    !profileError && profileRow
      ? {
          handle: String(profileRow.handle ?? ''),
          displayName: String(profileRow.display_name ?? ''),
          bio: profileRow.bio == null ? null : String(profileRow.bio),
          avatarPath: profileRow.avatar_path == null ? null : String(profileRow.avatar_path),
          category: String(profileRow.category ?? 'Creator'),
          websiteUrl: profileRow.website_url == null ? null : String(profileRow.website_url),
          location: profileRow.location == null ? null : String(profileRow.location),
        }
      : undefined;
  const authSession = mapSupabaseUserToAuthSession(user, session.expires_at ?? null);
  return {
    ok: true,
    session: authSession,
    accessToken: session.access_token,
    user,
    preferredHandle: profile?.handle || getPreferredHandleFromUser(user),
    profile,
    roleState,
    assuranceLevel: extractJwtAssuranceLevel(session.access_token),
    emailConfirmed: Boolean(user.email_confirmed_at),
  };
}

export async function signUpWithSupabase(
  input: {
    displayName: string;
    handle: string;
    email: string;
    password: string;
  },
  deps?: { client?: SupabaseClient | null },
): Promise<SupabaseAuthResult> {
  const displayName = input.displayName.trim().slice(0, 80);
  const handle = normalizeHandleInput(input.handle);
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (displayName.length < 2) {
    return { ok: false, error: 'Display name must be at least 2 characters.' };
  }
  if (handle.length < 4) {
    return { ok: false, error: 'Username (@handle) must be at least 3 characters.' };
  }
  if (!isValidEmailInput(email)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (password.length < 6) {
    return { ok: false, error: 'Password must be at least 6 characters.' };
  }

  const client = deps && 'client' in deps ? deps.client : getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      error: getSupabaseAuthConfigError() ?? 'Supabase Auth is not configured.',
    };
  }

  try {
    const { data, error } = await client.auth.signUp({
      email,
      password,
      options: {
        data: {
          display_name: displayName,
          handle,
        },
        emailRedirectTo: getSafeAuthRedirectUrl(),
      },
    });

    if (error) {
      return { ok: false, error: mapSupabaseAuthError(error) };
    }

    if (!data.user) {
      return { ok: false, error: 'Account could not be created. Please try again.' };
    }

    // Supabase returns empty identities array when email already exists and confirmations are enabled.
    if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return {
        ok: false,
        error:
          'An account with this email already exists. Please sign in instead — do not create a duplicate account.',
      };
    }

    // Email confirmation required: do NOT create an unverified logged-in session.
    if (!data.session) {
      return {
        ok: true,
        needsEmailConfirmation: true,
        emailConfirmed: false,
        message:
          'A six-digit signup verification code was sent to your email. Enter it in the app to activate your account.',
      };
    }

    return hydrateFromSupabaseSession(client, data.session);
  } catch (err) {
    return { ok: false, error: mapSupabaseAuthError(err) };
  }
}

export async function signInWithSupabase(
  input: { email: string; password: string },
  deps?: { client?: SupabaseClient | null },
): Promise<SupabaseAuthResult> {
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (!isValidEmailInput(email)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (!password) {
    return { ok: false, error: 'Please enter your password.' };
  }

  const client = deps && 'client' in deps ? deps.client : getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      error: getSupabaseAuthConfigError() ?? 'Supabase Auth is not configured.',
    };
  }

  try {
    const { data, error } = await client.auth.signInWithPassword({
      email,
      password,
    });
    if (error) {
      return { ok: false, error: mapSupabaseAuthError(error) };
    }
    if (!data.session) {
      return {
        ok: false,
        error: 'Sign-in succeeded but no active session was returned. Verify your email and try again.',
      };
    }
    return hydrateFromSupabaseSession(client, data.session);
  } catch (err) {
    return { ok: false, error: mapSupabaseAuthError(err) };
  }
}

export const OTP_CODE_REGEX = /^\d{6}$/;

/**
 * Sends a 6-digit email OTP verification code via Supabase Auth.
 * Defaults `shouldCreateUser: false` so existing owner/verified accounts
 * NEVER create duplicate users on sign-in.
 */
export async function sendEmailOtpWithSupabase(
  email: string,
  options?: { shouldCreateUser?: boolean },
  deps?: { client?: SupabaseClient | null },
): Promise<{ ok: boolean; message?: string; error?: string }> {
  const normalized = email.trim().toLowerCase();
  if (!isValidEmailInput(normalized)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }

  const client = deps && 'client' in deps ? deps.client : getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      error: getSupabaseAuthConfigError() ?? 'Supabase Auth is not configured.',
    };
  }

  try {
    const { error } = await client.auth.signInWithOtp({
      email: normalized,
      options: {
        shouldCreateUser: options?.shouldCreateUser ?? false,
        emailRedirectTo: getSafeAuthRedirectUrl(),
      },
    });
    if (error) {
      return { ok: false, error: mapSupabaseAuthError(error) };
    }
    return {
      ok: true,
      message:
        'A 6-digit verification code has been requested from TALENT UNBOUND <noreply@grseirefugeesports.org>. Check your inbox and spam folder.',
    };
  } catch (err) {
    return { ok: false, error: mapSupabaseAuthError(err) };
  }
}

/**
 * Verifies a 6-digit email OTP code via Supabase Auth and hydrates the
 * server-verified role state from public.tu_user_roles.
 */
export async function verifyEmailOtpWithSupabase(
  input: { email: string; token: string; type?: 'signup' | 'email' },
  deps?: { client?: SupabaseClient | null },
): Promise<SupabaseAuthResult> {
  const email = input.email.trim().toLowerCase();
  const token = input.token.replace(/\D/g, '').trim();

  if (!isValidEmailInput(email)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (!OTP_CODE_REGEX.test(token)) {
    return { ok: false, error: 'Enter the exact 6-digit verification code from your email.' };
  }

  const client = deps && 'client' in deps ? deps.client : getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      error: getSupabaseAuthConfigError() ?? 'Supabase Auth is not configured.',
    };
  }

  try {
    const { data, error } = await client.auth.verifyOtp({
      email,
      token,
      type: input.type ?? 'email',
    });
    if (error) {
      return { ok: false, error: mapSupabaseAuthError(error) };
    }
    if (!data.session) {
      return {
        ok: false,
        error: 'Verification succeeded, but no active session was returned. Request a new 6-digit code and try again.',
      };
    }
    return hydrateFromSupabaseSession(client, data.session);
  } catch (err) {
    return { ok: false, error: mapSupabaseAuthError(err) };
  }
}

export async function signOutFromSupabase(
  deps?: { client?: SupabaseClient | null },
): Promise<{ ok: boolean; error?: string }> {
  const client = deps && 'client' in deps ? deps.client : getSupabaseClient();
  if (!client) {
    return { ok: true };
  }
  try {
    const { error } = await client.auth.signOut();
    if (error) {
      return { ok: false, error: mapSupabaseAuthError(error) };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: mapSupabaseAuthError(err) };
  }
}

export async function resendVerificationEmail(
  email: string,
  deps?: { client?: SupabaseClient | null },
): Promise<{ ok: boolean; message?: string; error?: string }> {
  const normalized = email.trim().toLowerCase();
  if (!isValidEmailInput(normalized)) {
    return { ok: false, error: 'Enter your account email first to resend verification.' };
  }
  const client = deps && 'client' in deps ? deps.client : getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      error: getSupabaseAuthConfigError() ?? 'Supabase Auth is not configured.',
    };
  }
  try {
    const { error } = await client.auth.resend({
      type: 'signup',
      email: normalized,
      options: { emailRedirectTo: getSafeAuthRedirectUrl() },
    });
    if (error) return { ok: false, error: mapSupabaseAuthError(error) };
    return {
      ok: true,
      message: 'A six-digit signup verification code was sent. Check your inbox and spam folder.'
    };
  } catch (err) {
    return { ok: false, error: mapSupabaseAuthError(err) };
  }
}

export async function sendPasswordResetEmail(
  email: string,
  deps?: { client?: SupabaseClient | null },
): Promise<{ ok: boolean; message?: string; error?: string }> {
  const normalized = email.trim().toLowerCase();
  if (!isValidEmailInput(normalized)) {
    return { ok: false, error: 'Enter your account email first to reset your password.' };
  }
  const client = deps && 'client' in deps ? deps.client : getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      error: getSupabaseAuthConfigError() ?? 'Supabase Auth is not configured.',
    };
  }
  try {
    const { error } = await client.auth.resetPasswordForEmail(normalized);
    if (error) return { ok: false, error: mapSupabaseAuthError(error) };
    return {
      ok: true,
      message: 'If this account exists, a six-digit password recovery code has been sent. It expires in 5 minutes.',
    };
  } catch (err) {
    return { ok: false, error: mapSupabaseAuthError(err) };
  }
}

export async function verifyPasswordResetOtpWithSupabase(
  input: { email: string; token: string; newPassword: string },
  deps?: { client?: SupabaseClient | null },
): Promise<{ ok: boolean; message?: string; error?: string }> {
  const email = input.email.trim().toLowerCase();
  const token = input.token.replace(/\\D/g, '').trim();
  const newPassword = input.newPassword;

  if (!isValidEmailInput(email)) return { ok: false, error: 'Enter a valid account email.' };
  if (!OTP_CODE_REGEX.test(token)) return { ok: false, error: 'Enter the exact six-digit reset code.' };
  if (newPassword.length < 8 || newPassword.length > 128) {
    return { ok: false, error: 'New password must be between 8 and 128 characters.' };
  }

  const client = deps && 'client' in deps ? deps.client : getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      error: getSupabaseAuthConfigError() ?? 'Supabase Auth is not configured.',
    };
  }

  try {
    const { data, error } = await client.auth.verifyOtp({
      email,
      token,
      type: 'recovery',
    });
    if (error) return { ok: false, error: mapSupabaseAuthError(error) };
    if (!data.session) {
      return { ok: false, error: 'The recovery code was accepted without creating a recovery session. Request a new code.' };
    }

    const { error: updateError } = await client.auth.updateUser({ password: newPassword });
    if (updateError) return { ok: false, error: mapSupabaseAuthError(updateError) };

    // Recovery codes are not ordinary login codes. Sign out after the password
    // change so the user must request a fresh sign-in OTP.
    await client.auth.signOut();
    return {
      ok: true,
      message: 'Password updated successfully. Request a fresh six-digit sign-in code.',
    };
  } catch (err) {
    return { ok: false, error: mapSupabaseAuthError(err) };
  }
}

export interface BootstrapClaimResponse {
  ok: boolean;
  role?: UserRole;
  email?: string;
  message?: string;
  code?: string;
  error?: string;
}

/**
 * Calls the deployed one-time `bootstrap-super-admin` Edge Function.
 *
 * SECURITY:
 * - Never bundles, stores, or reads `TU_SUPER_ADMIN_BOOTSTRAP_TOKEN` from env.
 * - Requires the verified owner's live Supabase JWT AND the server-side token
 *   entered interactively by the owner at claim time.
 */
export async function claimSuperAdminWithBootstrapToken(
  accessToken: string,
  bootstrapToken: string,
  deps?: {
    invoke?: typeof callTalentUnboundEdgeFunction;
  },
): Promise<{ ok: boolean; role?: UserRole; message?: string; status: number; error?: string }> {
  const cleanJwt = accessToken.trim();
  const cleanToken = bootstrapToken.trim();

  if (!cleanJwt) {
    return {
      ok: false,
      status: 401,
      error: 'Sign in with your verified Supabase Auth account first.',
    };
  }
  if (cleanToken.length < 24) {
    return {
      ok: false,
      status: 400,
      error: 'Enter the full one-time bootstrap token (minimum 24 characters).',
    };
  }

  const cfg = resolveRuntimeSupabaseConfig();
  if (!cfg.isolated) {
    return { ok: false, status: 0, error: cfg.error ?? 'Supabase project isolation failed.' };
  }
  if (!cfg.configured && !deps?.invoke) {
    return {
      ok: false,
      status: 0,
      error: getSupabaseAuthConfigError() ?? 'Supabase Auth is not configured.',
    };
  }

  const invoke = deps?.invoke ?? callTalentUnboundEdgeFunction;
  const res = await invoke<BootstrapClaimResponse>('bootstrap-super-admin', {
    accessToken: cleanJwt,
    body: { bootstrapToken: cleanToken },
  });

  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      error: res.error ?? 'Super Admin bootstrap request was rejected by the server.',
    };
  }

  return {
    ok: true,
    status: res.status,
    role: res.data?.role,
    message:
      res.data?.message ??
      'Official SUPER_ADMIN role verified and bootstrap permanently locked.',
  };
}
