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

export const USERNAME_LOGIN_REGEX = /^[a-z0-9_]{3,24}$/;
export const GENERIC_INVALID_LOGIN_ERROR =
  'Invalid email/username or password. Check your details and try again.';

export function isValidEmailInput(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function normalizeUsernameForLogin(raw: string): string {
  return raw.trim().toLowerCase().replace(/^@+/, '');
}

export function validatePasswordPolicy(password: string): {
  ok: boolean;
  error?: string;
  strength: 'weak' | 'good' | 'strong';
} {
  if (typeof password !== 'string' || password.length < 8) {
    return {
      ok: false,
      error: 'Password must be at least 8 characters.',
      strength: 'weak',
    };
  }
  if (password.length > 128) {
    return {
      ok: false,
      error: 'Password must be 128 characters or fewer.',
      strength: 'weak',
    };
  }
  if (!/[A-Za-z]/.test(password) || /^\s+$/.test(password)) {
    return {
      ok: false,
      error: 'Password must include letters and cannot be blank spaces.',
      strength: 'weak',
    };
  }
  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSymbol = /[^A-Za-z0-9]/.test(password);
  const score =
    (password.length >= 12 ? 1 : 0) +
    (hasLower ? 1 : 0) +
    (hasUpper ? 1 : 0) +
    (hasDigit ? 1 : 0) +
    (hasSymbol ? 1 : 0);
  return {
    ok: true,
    strength: score >= 4 ? 'strong' : 'good',
  };
}

export function deriveDefaultDisplayNameFromEmail(email: string): string {
  const local = email.trim().split('@')[0] ?? 'creator';
  const cleaned = local
    .replace(/[._+-]+/g, ' ')
    .replace(/[^a-zA-Z0-9 ]/g, '')
    .trim()
    .slice(0, 40);
  if (cleaned.length < 2) return 'Creator';
  return cleaned
    .split(/\s+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function deriveDefaultHandleFromEmail(email: string): string {
  const local = (email.trim().toLowerCase().split('@')[0] ?? 'creator')
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 16);
  const base = local.length >= 3 ? local : 'creator';
  const suffixBytes = new Uint8Array(2);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(suffixBytes);
  } else {
    suffixBytes[0] = Math.floor(Math.random() * 256);
    suffixBytes[1] = Math.floor(Math.random() * 256);
  }
  const suffix = [...suffixBytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return normalizeHandleInput(`${base}_${suffix}`) || `@creator_${suffix}`;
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
  if (lower.includes('invalid api key')) {
    return 'The configured Supabase publishable key was rejected by project zrrswraouvjceoacrkhw (HTTP 401 Invalid API key). Update VITE_SUPABASE_PUBLISHABLE_KEY (or VITE_SUPABASE_ANON_KEY) with the current key from Supabase Dashboard.';
  }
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
    displayName?: string;
    handle?: string;
    email: string;
    password: string;
  },
  deps?: { client?: SupabaseClient | null },
): Promise<SupabaseAuthResult> {
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (!isValidEmailInput(email)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }

  const pwdCheck = validatePasswordPolicy(password);
  if (!pwdCheck.ok) {
    return { ok: false, error: pwdCheck.error ?? 'Password must be at least 8 characters.' };
  }

  const rawDisplayName = (input.displayName ?? '').trim().slice(0, 80);
  if (input.displayName !== undefined && rawDisplayName.length > 0 && rawDisplayName.length < 2) {
    return { ok: false, error: 'Display name must be at least 2 characters.' };
  }
  const displayName = rawDisplayName || deriveDefaultDisplayNameFromEmail(email);

  const rawHandle = (input.handle ?? '').trim();
  const handle = rawHandle
    ? normalizeHandleInput(rawHandle)
    : deriveDefaultHandleFromEmail(email);
  if (rawHandle && handle.length < 4) {
    return { ok: false, error: 'Username (@handle) must be at least 3 characters.' };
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

interface UsernameLoginEdgeResponse {
  ok?: boolean;
  session?: {
    access_token?: string;
    refresh_token?: string;
    expires_at?: number;
    expires_in?: number;
    token_type?: string;
  };
  error?: string;
}

/**
 * Authenticates with EITHER email + password OR username + password.
 * Usernames are NEVER resolved via a public client query — resolution runs
 * exclusively inside the rate-limited `tu-username-login` Edge Function.
 */
export async function signInWithEmailOrUsernameWithSupabase(
  input: { identifier: string; password: string },
  deps?: {
    client?: SupabaseClient | null;
    invoke?: typeof callTalentUnboundEdgeFunction;
  },
): Promise<SupabaseAuthResult> {
  const rawIdentifier = input.identifier.trim();
  const password = input.password;

  if (!rawIdentifier) {
    return { ok: false, error: 'Enter your email address or username.' };
  }
  if (!password) {
    return { ok: false, error: 'Please enter your password.' };
  }

  // Standard email + password path
  if (isValidEmailInput(rawIdentifier)) {
    return signInWithSupabase(
      { email: rawIdentifier.toLowerCase(), password },
      { client: deps?.client },
    );
  }

  // Username + password path (server-side protected resolution)
  const username = normalizeUsernameForLogin(rawIdentifier);
  if (!USERNAME_LOGIN_REGEX.test(username)) {
    return { ok: false, error: GENERIC_INVALID_LOGIN_ERROR };
  }

  const client = deps && 'client' in deps ? deps.client : getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      error: getSupabaseAuthConfigError() ?? 'Supabase Auth is not configured.',
    };
  }

  const invoke = deps?.invoke ?? callTalentUnboundEdgeFunction;
  const res = await invoke<UsernameLoginEdgeResponse>('tu-username-login', {
    body: { username, password },
    timeoutMs: 15_000,
  });

  if (!res.ok) {
    if (res.status === 404) {
      return {
        ok: false,
        error:
          'Username sign-in service is not deployed yet. Sign in with your email address for now.',
      };
    }
    if (res.status === 401) {
      return { ok: false, error: GENERIC_INVALID_LOGIN_ERROR };
    }
    return {
      ok: false,
      error: res.error ?? GENERIC_INVALID_LOGIN_ERROR,
    };
  }

  const tokens = res.data?.session;
  if (!tokens?.access_token || !tokens?.refresh_token) {
    return { ok: false, error: GENERIC_INVALID_LOGIN_ERROR };
  }

  try {
    const { data, error } = await client.auth.setSession({
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
    });
    if (error || !data.session) {
      return {
        ok: false,
        error: error ? mapSupabaseAuthError(error) : GENERIC_INVALID_LOGIN_ERROR,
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
  input: { email: string; token: string },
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
      type: 'email',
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
      message: 'Verification email sent. Check your inbox and spam folder.',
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

/**
 * Initiates the deployed Resend-backed 6-digit password reset code flow
 * via `tu-password-reset` (sender: TALENT UNBOUND <noreply@grseirefugeesports.org>).
 */
export async function requestPasswordResetCode(
  email: string,
  deps?: { invoke?: typeof callTalentUnboundEdgeFunction },
): Promise<{ ok: boolean; message?: string; error?: string }> {
  const normalized = email.trim().toLowerCase();
  if (!isValidEmailInput(normalized)) {
    return { ok: false, error: 'Enter a valid email address.' };
  }

  const invoke = deps?.invoke ?? callTalentUnboundEdgeFunction;
  const res = await invoke<{ ok?: boolean; message?: string; error?: string }>(
    'tu-password-reset',
    {
      body: { action: 'request', email: normalized },
      timeoutMs: 15_000,
    },
  );

  if (!res.ok) {
    return {
      ok: false,
      error: res.error ?? 'Could not request a password reset code right now.',
    };
  }

  return {
    ok: true,
    message:
      res.data?.message ??
      'If an active Talent Unbound account exists for this email, a 6-digit reset code has been sent from TALENT UNBOUND <noreply@grseirefugeesports.org>.',
  };
}

/**
 * Completes the Resend-backed 6-digit password reset flow and removes the
 * used OTP server-side so it cannot be replayed.
 */
export async function confirmPasswordResetCode(
  input: { email: string; token: string; newPassword: string },
  deps?: { invoke?: typeof callTalentUnboundEdgeFunction },
): Promise<{ ok: boolean; message?: string; error?: string }> {
  const email = input.email.trim().toLowerCase();
  const token = input.token.replace(/\D/g, '').trim();
  if (!isValidEmailInput(email)) {
    return { ok: false, error: 'Enter a valid email address.' };
  }
  if (!OTP_CODE_REGEX.test(token)) {
    return { ok: false, error: 'Enter the exact 6-digit code sent to your email.' };
  }
  const pwdCheck = validatePasswordPolicy(input.newPassword);
  if (!pwdCheck.ok) {
    return { ok: false, error: pwdCheck.error ?? 'New password must be at least 8 characters.' };
  }

  const invoke = deps?.invoke ?? callTalentUnboundEdgeFunction;
  const res = await invoke<{ ok?: boolean; message?: string; error?: string }>(
    'tu-password-reset',
    {
      body: {
        action: 'reset',
        email,
        token,
        new_password: input.newPassword,
      },
      timeoutMs: 15_000,
    },
  );

  if (!res.ok) {
    return {
      ok: false,
      error: res.error ?? 'Could not update your password. Check the code and try again.',
    };
  }

  return {
    ok: true,
    message:
      res.data?.message ??
      'Password updated successfully. You can now log in with your new password.',
  };
}

/**
 * Completes a Supabase Auth PASSWORD_RECOVERY email link flow by updating
 * the password and signing out existing sessions.
 */
export async function updateRecoveredPasswordWithSupabase(
  newPassword: string,
  deps?: { client?: SupabaseClient | null },
): Promise<{ ok: boolean; message?: string; error?: string }> {
  const pwdCheck = validatePasswordPolicy(newPassword);
  if (!pwdCheck.ok) {
    return { ok: false, error: pwdCheck.error ?? 'New password must be at least 8 characters.' };
  }

  const client = deps && 'client' in deps ? deps.client : getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      error: getSupabaseAuthConfigError() ?? 'Supabase Auth is not configured.',
    };
  }

  try {
    const { error } = await client.auth.updateUser({ password: newPassword });
    if (error) {
      return { ok: false, error: mapSupabaseAuthError(error) };
    }
    try {
      await client.auth.signOut({ scope: 'global' });
    } catch {
      await client.auth.signOut().catch(() => {});
    }
    return {
      ok: true,
      message: 'Password updated successfully. Please log in with your new password.',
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
