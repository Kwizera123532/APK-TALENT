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

async function mapSupabaseFunctionInvokeError(err: unknown): Promise<string> {
  // supabase-js wraps non-2xx Edge Function responses in FunctionsHttpError.
  // The actionable JSON body is stored in error.context (a Response), not
  // error.message. Read a clone so the SDK's original response remains intact.
  if (err && typeof err === 'object' && 'context' in err) {
    const context = (err as { context?: unknown }).context;
    if (typeof Response !== 'undefined' && context instanceof Response) {
      try {
        const payload = await context.clone().json() as {
          error?: unknown;
          message?: unknown;
        };
        if (typeof payload.error === 'string' && payload.error.trim()) {
          return mapSupabaseAuthError(payload.error);
        }
        if (typeof payload.message === 'string' && payload.message.trim()) {
          return mapSupabaseAuthError(payload.message);
        }
      } catch {
        // Fall through to the SDK error message when the body is not JSON.
      }
    }
  }
  return mapSupabaseAuthError(err);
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
    return 'This older account still needs email verification. Use Forgot password to receive a 6-digit code and activate it.';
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
  input: { email: string; password: string },
  deps?: { client?: SupabaseClient | null },
): Promise<SupabaseAuthResult> {
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (!isValidEmailInput(email)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (password.length < 8 || password.length > 128) {
    return { ok: false, error: 'Password must be between 8 and 128 characters.' };
  }

  const client = deps && 'client' in deps ? deps.client : getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      error: getSupabaseAuthConfigError() ?? 'Supabase Auth is not configured.',
    };
  }

  try {
    // Account creation is performed server-side so the server can mark the
    // email as confirmed without sending a signup link or exposing admin keys.
    const { data: created, error: createError } = await client.functions.invoke<{
      ok?: boolean;
      error?: string;
    }>('tu-email-signup', {
      body: { email, password },
    });
    if (createError) return { ok: false, error: await mapSupabaseFunctionInvokeError(createError) };
    if (created?.error || created?.ok !== true) {
      return { ok: false, error: created?.error ?? 'Account could not be created. Please try again.' };
    }

    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) {
      return {
        ok: false,
        error: `Your account was created, but automatic sign-in failed: ${mapSupabaseAuthError(error)}`,
      };
    }
    if (!data.session) {
      return { ok: false, error: 'Your account was created. Please log in with your email and password.' };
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

export async function requestPasswordResetCode(
  email: string,
  deps?: { client?: SupabaseClient | null },
): Promise<{ ok: boolean; message?: string; error?: string }> {
  const normalized = email.trim().toLowerCase();
  if (!isValidEmailInput(normalized)) {
    return { ok: false, error: 'Enter a valid account email address.' };
  }
  const client = deps && 'client' in deps ? deps.client : getSupabaseClient();
  if (!client) {
    return { ok: false, error: getSupabaseAuthConfigError() ?? 'Supabase Auth is not configured.' };
  }
  try {
    const { data, error } = await client.functions.invoke<{
      ok?: boolean;
      message?: string;
      error?: string;
    }>('tu-password-reset', {
      body: { action: 'request', email: normalized },
    });
    if (error) return { ok: false, error: await mapSupabaseFunctionInvokeError(error) };
    if (data?.error) return { ok: false, error: data.error };
    return { ok: data?.ok === true, message: data?.message, error: data?.ok === true ? undefined : 'Could not request a password reset code.' };
  } catch (err) {
    return { ok: false, error: mapSupabaseAuthError(err) };
  }
}

export async function verifyPasswordResetCode(
  email: string,
  token: string,
  newPassword: string,
  deps?: { client?: SupabaseClient | null },
): Promise<{ ok: boolean; message?: string; error?: string }> {
  const normalized = email.trim().toLowerCase();
  const code = token.trim();
  if (!isValidEmailInput(normalized)) return { ok: false, error: 'Enter a valid account email address.' };
  if (!/^\d{6}$/.test(code)) return { ok: false, error: 'Enter the 6-digit code from your email.' };
  if (newPassword.length < 8 || newPassword.length > 128) {
    return { ok: false, error: 'New password must be between 8 and 128 characters.' };
  }
  const client = deps && 'client' in deps ? deps.client : getSupabaseClient();
  if (!client) {
    return { ok: false, error: getSupabaseAuthConfigError() ?? 'Supabase Auth is not configured.' };
  }
  try {
    const { data, error } = await client.functions.invoke<{
      ok?: boolean;
      message?: string;
      error?: string;
    }>('tu-password-reset', {
      body: { action: 'reset', email: normalized, token: code, new_password: newPassword },
    });
    if (error) return { ok: false, error: await mapSupabaseFunctionInvokeError(error) };
    if (data?.error) return { ok: false, error: data.error };
    return { ok: data?.ok === true, message: data?.message, error: data?.ok === true ? undefined : 'Could not reset your password.' };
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
