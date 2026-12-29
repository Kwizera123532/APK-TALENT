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
  if (lower.includes('signups not allowed')) {
    return 'New account registrations are temporarily paused.';
  }
  return msg;
}

function getSafeAuthRedirectUrl(): string | undefined {
  if (typeof window === 'undefined' || !window.location?.origin) return undefined;
  return `${window.location.origin}${window.location.pathname}`;
}

/**
 * Reads the authenticated user's authoritative role from public.tu_user_roles.
 * SECURITY:
 * - Never trusts email strings or client metadata for elevated roles.
 * - Fails closed to non-privileged CREATOR role on missing rows or errors.
 */
export async function fetchServerVerifiedRole(
  client: SupabaseClient,
  userId: string,
): Promise<ServerRoleState> {
  if (!userId) return DEFAULT_ROLE_STATE;
  try {
    const { data, error } = await client
      .from('tu_user_roles')
      .select('role, account_status, restriction_expires_at')
      .eq('user_id', userId)
      .maybeSingle();

    if (error || !data) {
      return DEFAULT_ROLE_STATE;
    }

    const rawRole = String((data as { role?: unknown }).role ?? 'CREATOR');
    const role: UserRole =
      rawRole in ROLE_HIERARCHY ? (rawRole as UserRole) : 'CREATOR';
    const rawStatus = String(
      (data as { account_status?: unknown }).account_status ?? 'ACTIVE',
    );
    const accountStatus: AccountStatus =
      rawStatus === 'RESTRICTED' ||
      rawStatus === 'SUSPENDED' ||
      rawStatus === 'BANNED'
        ? rawStatus
        : 'ACTIVE';

    return {
      role,
      verifiedCreator: false,
      suspended:
        accountStatus === 'SUSPENDED' ||
        accountStatus === 'BANNED' ||
        (typeof (data as { restriction_expires_at?: unknown }).restriction_expires_at === 'string' &&
          Date.parse(String((data as { restriction_expires_at?: unknown }).restriction_expires_at)) > Date.now()),
      accountStatus,
    };
  } catch {
    return DEFAULT_ROLE_STATE;
  }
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
  const authSession = mapSupabaseUserToAuthSession(user, session.expires_at ?? null);
  return {
    ok: true,
    session: authSession,
    accessToken: session.access_token,
    user,
    preferredHandle: getPreferredHandleFromUser(user),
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
          'Account created! Please check your email to confirm your address before signing in.',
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
      message: 'Verification email sent. Check your inbox and spam folder.',
    };
  } catch (err) {
    return { ok: false, error: mapSupabaseAuthError(err) };
  }
}

export async function requestEmailLoginCode(
  email: string,
  deps?: { client?: SupabaseClient | null },
): Promise<{ ok: boolean; message?: string; error?: string }> {
  const normalized = email.trim().toLowerCase();
  if (!isValidEmailInput(normalized)) {
    return { ok: false, error: 'Enter a valid account email address.' };
  }
  const client = deps && 'client' in deps ? deps.client : getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      error: getSupabaseAuthConfigError() ?? 'Supabase Auth is not configured.',
    };
  }
  try {
    const { data, error } = await client.functions.invoke<{
      ok?: boolean;
      message?: string;
      error?: string;
    }>('tu-email-login', {
      body: { action: 'request', email: normalized },
    });
    if (error) return { ok: false, error: mapSupabaseAuthError(error) };
    if (data?.error) return { ok: false, error: data.error };
    return {
      ok: true,
      message: data?.message ?? 'If an active account exists, a sign-in code has been sent.',
    };
  } catch (err) {
    return { ok: false, error: mapSupabaseAuthError(err) };
  }
}

export async function verifyEmailLoginCode(
  email: string,
  token: string,
  deps?: { client?: SupabaseClient | null },
): Promise<SupabaseAuthResult> {
  const normalized = email.trim().toLowerCase();
  const code = token.trim();
  if (!isValidEmailInput(normalized)) {
    return { ok: false, error: 'Enter a valid account email address.' };
  }
  if (!/^\d{6}$/.test(code)) {
    return { ok: false, error: 'Enter the 6-digit sign-in code.' };
  }
  const client = deps && 'client' in deps ? deps.client : getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      error: getSupabaseAuthConfigError() ?? 'Supabase Auth is not configured.',
    };
  }
  try {
    const { data: otpData, error: otpError } = await client.functions.invoke<{
      ok?: boolean;
      token_hash?: string;
      error?: string;
    }>('tu-email-login', {
      body: { action: 'verify', email: normalized, token: code },
    });
    if (otpError) return { ok: false, error: mapSupabaseAuthError(otpError) };
    if (otpData?.error) return { ok: false, error: otpData.error };
    if (!otpData?.token_hash) {
      return { ok: false, error: 'The sign-in code could not be verified. Request a new code.' };
    }

    const { data, error } = await client.auth.verifyOtp({
      token_hash: otpData.token_hash,
      type: 'magiclink',
    });
    if (error) return { ok: false, error: mapSupabaseAuthError(error) };
    if (!data.session) {
      return { ok: false, error: 'The code was accepted but no secure session was returned.' };
    }
    return hydrateFromSupabaseSession(client, data.session);
  } catch (err) {
    return { ok: false, error: mapSupabaseAuthError(err) };
  }
}

export async function sendMagicLinkForExistingAccount(
  email: string,
  deps?: { client?: SupabaseClient | null },
): Promise<{ ok: boolean; message?: string; error?: string }> {
  const normalized = email.trim().toLowerCase();
  if (!isValidEmailInput(normalized)) {
    return { ok: false, error: 'Enter your account email to receive a secure sign-in link.' };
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
        shouldCreateUser: false,
        emailRedirectTo: getSafeAuthRedirectUrl(),
      },
    });
    if (error) return { ok: false, error: mapSupabaseAuthError(error) };
    return {
      ok: true,
      message: 'A secure sign-in link has been sent. Open it on this device to sign in to Talent Unbound.',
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
    const { error } = await client.auth.resetPasswordForEmail(normalized, {
      redirectTo: getSafeAuthRedirectUrl(),
    });
    if (error) return { ok: false, error: mapSupabaseAuthError(error) };
    return {
      ok: true,
      message: 'If an account exists for that email, a password reset link has been sent.',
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
