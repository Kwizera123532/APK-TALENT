import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import {
  ADMIN_EMAIL,
  OFFICIAL_APP_ICON,
  type AppLanguage,
  type AuthSession,
  type UserRole,
} from '../types/talent';
import { isValidHandle, normalizeHandle } from '../utils/authValidators';
import { isSafeAvatarSrc } from '../utils/securityPolicy';
import { getVerifiedSupabaseClient } from './supabaseClient';
import {
  TALENT_UNBOUND_SUPABASE_PROJECT_REF,
  resolveRuntimeSupabaseConfig,
} from './supabaseConfig';

const VALID_ROLES = new Set<UserRole>([
  'SUPER_ADMIN',
  'ADMIN',
  'GRSEI_ADMIN',
  'FINANCE_ADMIN',
  'CONTENT_MANAGER',
  'MODERATOR',
  'SUPPORT_AGENT',
  'CREATOR',
  'USER',
]);

export interface SupabaseAuthStatus {
  configured: boolean;
  isolated: boolean;
  projectRef: string;
  keySource: 'publishable' | 'anon' | 'none';
  warning?: string;
  error?: string;
}

export interface SupabaseAuthResult {
  ok: boolean;
  session: Session | null;
  user: User | null;
  needsEmailConfirmation?: boolean;
  message?: string;
  error?: string;
}

export interface VerifiedServerRoleState {
  found: boolean;
  role: UserRole;
  suspended: boolean;
  verifiedCreator: boolean;
  error?: string;
}

export interface BootstrapClaimResult {
  ok: boolean;
  status: number;
  role?: UserRole;
  code?: string;
  message?: string;
  error?: string;
}

async function resolveAuthClient(
  explicitClient?: SupabaseClient | null,
): Promise<SupabaseClient | null> {
  if (explicitClient !== undefined) return explicitClient;
  return getVerifiedSupabaseClient();
}

export function getSupabaseAuthStatus(): SupabaseAuthStatus {
  const cfg = resolveRuntimeSupabaseConfig();
  return {
    configured: cfg.configured,
    isolated: cfg.isolated,
    projectRef: TALENT_UNBOUND_SUPABASE_PROJECT_REF,
    keySource: cfg.keySource,
    warning: cfg.warning,
    error: cfg.error,
  };
}

export function isSupabaseAuthConfigured(): boolean {
  const cfg = resolveRuntimeSupabaseConfig();
  return cfg.isolated && cfg.configured;
}

function getSafeAuthRedirectUrl(): string | undefined {
  if (typeof window === 'undefined' || !window.location?.origin) return undefined;
  return `${window.location.origin}/`;
}

export function mapSupabaseAuthError(
  rawError: unknown,
  lang: AppLanguage = 'en',
): string {
  const isSw = lang === 'sw';
  const msg =
    rawError instanceof Error
      ? rawError.message
      : typeof rawError === 'object' && rawError !== null && 'message' in rawError
        ? String((rawError as { message?: unknown }).message ?? '')
        : String(rawError ?? '');
  const lower = msg.toLowerCase();

  if (lower.includes('invalid api key') || lower.includes('no api key found')) {
    return isSw
      ? `Ufunguo wa Supabase (VITE_SUPABASE_PUBLISHABLE_KEY) umekataliwa na mradi ${TALENT_UNBOUND_SUPABASE_PROJECT_REF}. Hakikisha umenakili Publishable key sahihi kutoka Supabase Dashboard.`
      : `Supabase rejected the configured API key (HTTP 401 Invalid API key) for project ${TALENT_UNBOUND_SUPABASE_PROJECT_REF}. Verify VITE_SUPABASE_PUBLISHABLE_KEY matches the active Publishable key in Supabase Dashboard → Settings → API Keys.`;
  }
  if (lower.includes('invalid login credentials') || lower.includes('invalid_credentials')) {
    return isSw
      ? 'Barua pepe au nenosiri si sahihi.'
      : 'Invalid email or password.';
  }
  if (lower.includes('email not confirmed') || lower.includes('email_not_confirmed')) {
    return isSw
      ? 'Tafadhali thibitisha barua pepe yako kupitia kiungo tulichokutumia kabla ya kuingia.'
      : 'Please confirm your email address using the verification link before signing in.';
  }
  if (lower.includes('user already registered') || lower.includes('already exists') || lower.includes('email_exists')) {
    return isSw
      ? 'Barua pepe hii tayari ina akaunti. Tafadhali ingia (Log In).'
      : 'An account with this email already exists. Please sign in instead.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return isSw
      ? 'Majaribio mengi sana kwa muda mfupi. Tafadhali subiri kidogo na ujaribu tena.'
      : 'Too many attempts. Please wait a moment and try again.';
  }
  if (lower.includes('password should be at least') || lower.includes('weak password')) {
    return isSw
      ? 'Nenosiri lazima liwe na angalau herufi 6 na liwe imara.'
      : 'Password must be at least 6 characters and meet security rules.';
  }
  if (lower.includes('signup is disabled') || lower.includes('signups not allowed')) {
    return isSw
      ? 'Usajili mpya umesitishwa kwa muda kwenye seva.'
      : 'New sign-ups are currently disabled on the server.';
  }
  if (lower.includes('failed to fetch') || lower.includes('network') || lower.includes('timeout')) {
    return isSw
      ? 'Hitilafu ya mtandao kuwasiliana na Supabase Auth. Angalia intaneti yako.'
      : 'Network error contacting Supabase Auth. Please check your connection.';
  }
  return msg.trim() || (isSw ? 'Hitilafu ya uthibitishaji imetokea.' : 'Authentication failed. Please try again.');
}

export function missingSupabaseConfigMessage(lang: AppLanguage = 'en'): string {
  const cfg = resolveRuntimeSupabaseConfig();
  if (!cfg.isolated && cfg.error) return cfg.error;
  if (cfg.error) return cfg.error;
  return lang === 'sw'
    ? `Uthibitishaji wa Supabase haujasanidiwa. Weka VITE_SUPABASE_PUBLISHABLE_KEY ya mradi ${TALENT_UNBOUND_SUPABASE_PROJECT_REF}.`
    : `Supabase Auth is not configured yet. Set VITE_SUPABASE_PUBLISHABLE_KEY for project ${TALENT_UNBOUND_SUPABASE_PROJECT_REF} to sign in or create an account.`;
}

export function mapSupabaseUserToSession(session: Session): {
  authSession: AuthSession;
  preferredHandle: string;
} {
  const user = session.user;
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const rawName = typeof meta.display_name === 'string'
    ? meta.display_name
    : typeof meta.full_name === 'string'
      ? meta.full_name
      : user.email?.split('@')[0] ?? 'Creator';
  const rawHandle = typeof meta.handle === 'string' ? meta.handle : '';
  const rawAvatar = typeof meta.avatar_url === 'string' ? meta.avatar_url.trim() : '';
  const safeAvatar = rawAvatar && isSafeAvatarSrc(rawAvatar) ? rawAvatar : OFFICIAL_APP_ICON;

  const expiresAtMs = session.expires_at
    ? session.expires_at * 1000
    : Date.now() + 1000 * 60 * 60;

  return {
    authSession: {
      uid: user.id,
      email: (user.email ?? '').trim().toLowerCase(),
      displayName: rawName.trim().slice(0, 80) || 'Creator',
      photoUrl: safeAvatar,
      sessionToken: session.access_token,
      issuedAt: Date.now(),
      expiresAt: expiresAtMs,
    },
    preferredHandle: normalizeHandle(rawHandle),
  };
}

export async function signUpWithSupabase(input: {
  displayName: string;
  handle: string;
  email: string;
  password: string;
  lang?: AppLanguage;
  client?: SupabaseClient | null;
}): Promise<SupabaseAuthResult> {
  const lang = input.lang ?? 'en';
  const isSw = lang === 'sw';
  const displayName = input.displayName.trim().slice(0, 80);
  const email = input.email.trim().toLowerCase();
  const handle = normalizeHandle(input.handle);
  const password = input.password;

  if (!displayName || displayName.length < 2) {
    return {
      ok: false,
      session: null,
      user: null,
      error: isSw
        ? 'Jina la akaunti linahitajika (angalau herufi 2).'
        : 'Display name must be at least 2 characters.',
    };
  }
  if (!isValidHandle(handle)) {
    return {
      ok: false,
      session: null,
      user: null,
      error: isSw
        ? 'Username (@handle) lazima iwe na angalau herufi 3.'
        : 'Username (@handle) must be at least 3 characters and contain a letter.',
    };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return {
      ok: false,
      session: null,
      user: null,
      error: isSw
        ? 'Ingiza barua pepe (email) sahihi.'
        : 'Please enter a valid email address.',
    };
  }
  if (password.length < 6) {
    return {
      ok: false,
      session: null,
      user: null,
      error: isSw
        ? 'Nenosiri lazima liwe na angalau herufi 6.'
        : 'Password must be at least 6 characters.',
    };
  }
  // Never attempt to register a duplicate official owner account from the UI.
  if (email === ADMIN_EMAIL.toLowerCase()) {
    return {
      ok: false,
      session: null,
      user: null,
      error: isSw
        ? 'Akaunti rasmi ya mmiliki tayari ipo. Tafadhali tumia Ingia (Log In).'
        : 'The official owner account already exists in Supabase Auth. Please use Log In instead of creating a duplicate account.',
    };
  }

  const client = await resolveAuthClient(input.client);
  if (!client) {
    return {
      ok: false,
      session: null,
      user: null,
      error: missingSupabaseConfigMessage(lang),
    };
  }

  try {
    const { data, error } = await client.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: getSafeAuthRedirectUrl(),
        data: {
          display_name: displayName,
          handle,
        },
      },
    });
    if (error) {
      return {
        ok: false,
        session: null,
        user: null,
        error: mapSupabaseAuthError(error, lang),
      };
    }
    // Supabase returns a synthetic user with empty identities array when email already exists
    if (
      data.user &&
      Array.isArray(data.user.identities) &&
      data.user.identities.length === 0
    ) {
      return {
        ok: false,
        session: null,
        user: null,
        error: isSw
          ? 'Barua pepe hii tayari ina akaunti. Tafadhali ingia (Log In).'
          : 'An account with this email already exists. Please use Log In instead.',
      };
    }
    const needsEmailConfirmation = Boolean(data.user && !data.session);
    return {
      ok: true,
      session: data.session ?? null,
      user: data.user ?? null,
      needsEmailConfirmation,
      message: needsEmailConfirmation
        ? isSw
          ? 'Akaunti imeundwa! Angalia barua pepe yako kuthibitisha akaunti kabla ya kuingia.'
          : 'Account created! Please check your email and click the confirmation link before signing in.'
        : undefined,
    };
  } catch (err) {
    return {
      ok: false,
      session: null,
      user: null,
      error: mapSupabaseAuthError(err, lang),
    };
  }
}

export async function signInWithSupabase(input: {
  email: string;
  password: string;
  lang?: AppLanguage;
  client?: SupabaseClient | null;
}): Promise<SupabaseAuthResult> {
  const lang = input.lang ?? 'en';
  const isSw = lang === 'sw';
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (!email || !password) {
    return {
      ok: false,
      session: null,
      user: null,
      error: isSw
        ? 'Ingiza barua pepe na nenosiri.'
        : 'Please enter both email and password.',
    };
  }

  const client = await resolveAuthClient(input.client);
  if (!client) {
    return {
      ok: false,
      session: null,
      user: null,
      error: missingSupabaseConfigMessage(lang),
    };
  }

  try {
    const { data, error } = await client.auth.signInWithPassword({
      email,
      password,
    });
    if (error) {
      return {
        ok: false,
        session: null,
        user: null,
        error: mapSupabaseAuthError(error, lang),
      };
    }
    if (!data.session || !data.user) {
      return {
        ok: false,
        session: null,
        user: null,
        error: isSw
          ? 'Imeshindikana kuanzisha kipindi cha Supabase Auth.'
          : 'Supabase Auth did not return an active session.',
      };
    }
    return {
      ok: true,
      session: data.session,
      user: data.user,
    };
  } catch (err) {
    return {
      ok: false,
      session: null,
      user: null,
      error: mapSupabaseAuthError(err, lang),
    };
  }
}

export async function signOutFromSupabase(
  client?: SupabaseClient | null,
): Promise<{ ok: boolean; error?: string }> {
  const resolved = await resolveAuthClient(client);
  if (!resolved) return { ok: true };
  try {
    const { error } = await resolved.auth.signOut();
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Sign-out failed.',
    };
  }
}

export async function requestPasswordReset(
  rawEmail: string,
  lang: AppLanguage = 'en',
  client?: SupabaseClient | null,
): Promise<{ ok: boolean; message?: string; error?: string }> {
  const isSw = lang === 'sw';
  const email = rawEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return {
      ok: false,
      error: isSw
        ? 'Ingiza barua pepe sahihi kwanza.'
        : 'Enter a valid email address first.',
    };
  }
  const resolved = await resolveAuthClient(client);
  if (!resolved) {
    return { ok: false, error: missingSupabaseConfigMessage(lang) };
  }
  try {
    const { error } = await resolved.auth.resetPasswordForEmail(email, {
      redirectTo: getSafeAuthRedirectUrl(),
    });
    if (error) {
      return { ok: false, error: mapSupabaseAuthError(error, lang) };
    }
    return {
      ok: true,
      message: isSw
        ? 'Kama barua pepe hiyo ina akaunti, tumetuma kiungo cha kubadili nenosiri.'
        : 'If an account exists for this email, a password reset link has been sent.',
    };
  } catch (err) {
    return { ok: false, error: mapSupabaseAuthError(err, lang) };
  }
}

export async function updatePasswordWithSupabase(
  newPassword: string,
  lang: AppLanguage = 'en',
  client?: SupabaseClient | null,
): Promise<{ ok: boolean; error?: string }> {
  const isSw = lang === 'sw';
  if (!newPassword || newPassword.length < 6) {
    return {
      ok: false,
      error: isSw
        ? 'Nenosiri jipya lazima liwe na angalau herufi 6.'
        : 'New password must be at least 6 characters.',
    };
  }
  const resolved = await resolveAuthClient(client);
  if (!resolved) {
    return { ok: false, error: missingSupabaseConfigMessage(lang) };
  }
  try {
    const { error } = await resolved.auth.updateUser({ password: newPassword });
    if (error) {
      return { ok: false, error: mapSupabaseAuthError(error, lang) };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: mapSupabaseAuthError(err, lang) };
  }
}

export async function verifyCurrentPasswordWithSupabase(
  email: string,
  password: string,
  lang: AppLanguage = 'en',
  client?: SupabaseClient | null,
): Promise<{ ok: boolean; error?: string }> {
  const isSw = lang === 'sw';
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !password) {
    return {
      ok: false,
      error: isSw
        ? 'Ingiza nenosiri lako la sasa kuthibitisha.'
        : 'Enter your current password to confirm.',
    };
  }
  const resolved = await resolveAuthClient(client);
  if (!resolved) {
    return { ok: false, error: missingSupabaseConfigMessage(lang) };
  }
  try {
    const { data, error } = await resolved.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });
    if (error || !data.user || (data.user.email ?? '').toLowerCase() !== normalizedEmail) {
      return {
        ok: false,
        error: isSw
          ? 'Nenosiri halilingani na akaunti yako ya Supabase.'
          : 'Password does not match your Supabase account.',
      };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: mapSupabaseAuthError(err, lang) };
  }
}

/**
 * Fetches authoritative role state strictly from `public.tu_user_roles` via RLS.
 * Never elevates privileges based on email address or client metadata.
 */
export async function fetchServerRoleState(
  userId: string,
  client?: SupabaseClient | null,
): Promise<VerifiedServerRoleState> {
  if (!userId) {
    return { found: false, role: 'CREATOR', suspended: false, verifiedCreator: false };
  }
  const resolved = await resolveAuthClient(client);
  if (!resolved) {
    return {
      found: false,
      role: 'CREATOR',
      suspended: false,
      verifiedCreator: false,
      error: 'Supabase client not configured.',
    };
  }

  try {
    const primary = await resolved
      .from('tu_user_roles')
      .select('role, suspended, verified_creator')
      .eq('user_id', userId)
      .maybeSingle();

    let rowData: Record<string, unknown> | null = (primary.data as Record<string, unknown> | null) ?? null;
    let queryError = primary.error;

    if (
      queryError &&
      (queryError.code === '42703' ||
        /does not exist|could not find|schema cache/i.test(queryError.message ?? ''))
    ) {
      const secondary = await resolved
        .from('tu_user_roles')
        .select('role, account_status')
        .eq('user_id', userId)
        .maybeSingle();
      if (!secondary.error) {
        rowData = (secondary.data as Record<string, unknown> | null) ?? null;
        queryError = null;
      } else {
        const minimal = await resolved
          .from('tu_user_roles')
          .select('role')
          .eq('user_id', userId)
          .maybeSingle();
        if (!minimal.error) {
          rowData = (minimal.data as Record<string, unknown> | null) ?? null;
          queryError = null;
        } else {
          queryError = minimal.error;
        }
      }
    }

    if (queryError) {
      return {
        found: false,
        role: 'USER',
        suspended: false,
        verifiedCreator: false,
        error: queryError.message,
      };
    }
    if (!rowData) {
      return {
        found: false,
        role: 'USER',
        suspended: false,
        verifiedCreator: false,
      };
    }
    const rawRole = String(rowData.role ?? '') as UserRole;
    const role: UserRole = VALID_ROLES.has(rawRole) ? rawRole : 'USER';
    const accountStatus = String(rowData.account_status ?? '').toUpperCase();
    const suspended =
      'suspended' in rowData
        ? Boolean(rowData.suspended)
        : accountStatus === 'SUSPENDED' || accountStatus === 'BANNED';
    return {
      found: true,
      role,
      suspended,
      verifiedCreator: Boolean(rowData.verified_creator),
    };
  } catch (err) {
    return {
      found: false,
      role: 'USER',
      suspended: false,
      verifiedCreator: false,
      error: err instanceof Error ? err.message : 'Role lookup failed.',
    };
  }
}

/**
 * Calls the same-origin server proxy `/api/auth/bootstrap-super-admin`, which forwards
 * the verified Supabase Bearer JWT and owner-supplied one-time token strictly to the
 * pinned `bootstrap-super-admin` Edge Function.
 *
 * SECURITY:
 * - TU_SUPER_ADMIN_BOOTSTRAP_TOKEN is NEVER bundled or read from VITE_* env vars.
 * - Callers MUST re-query `tu_user_roles` after success to confirm server state.
 */
export async function claimOfficialSuperAdmin(params: {
  accessToken: string;
  bootstrapToken: string;
  fetchImpl?: typeof fetch;
}): Promise<BootstrapClaimResult> {
  const accessToken = params.accessToken.trim();
  const bootstrapToken = params.bootstrapToken.trim();
  if (!accessToken) {
    return {
      ok: false,
      status: 401,
      error: 'Sign in with your verified Supabase Auth account first.',
    };
  }
  if (bootstrapToken.length < 24) {
    return {
      ok: false,
      status: 400,
      code: 'TOKEN_TOO_SHORT',
      error: 'Bootstrap token must be at least 24 characters.',
    };
  }

  const doFetch = params.fetchImpl ?? fetch;
  try {
    const res = await doFetch('/api/auth/bootstrap-super-admin', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ bootstrapToken }),
    });
    let payload: Record<string, unknown> = {};
    try {
      payload = (await res.json()) as Record<string, unknown>;
    } catch {
      payload = {};
    }
    if (!res.ok || payload.ok !== true) {
      return {
        ok: false,
        status: res.status,
        code: typeof payload.code === 'string' ? payload.code : undefined,
        error:
          typeof payload.error === 'string'
            ? payload.error
            : `Bootstrap request failed (HTTP ${res.status}).`,
      };
    }
    const roleRaw = String(payload.role ?? '') as UserRole;
    return {
      ok: true,
      status: res.status,
      role: VALID_ROLES.has(roleRaw) ? roleRaw : undefined,
      message:
        typeof payload.message === 'string'
          ? payload.message
          : 'Official SUPER_ADMIN claim confirmed.',
    };
  } catch {
    return {
      ok: false,
      status: 0,
      error: 'Network error contacting bootstrap endpoint.',
    };
  }
}

export async function fetchBootstrapClaimedStatus(params: {
  accessToken: string;
  fetchImpl?: typeof fetch;
}): Promise<{ checked: boolean; claimed: boolean }> {
  const accessToken = params.accessToken.trim();
  if (!accessToken) {
    return { checked: false, claimed: false };
  }
  const doFetch = params.fetchImpl ?? fetch;
  try {
    const res = await doFetch('/api/auth/bootstrap-status', {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    });
    if (!res.ok) return { checked: false, claimed: false };
    const body = (await res.json().catch(() => ({}))) as {
      checked?: boolean;
      claimed?: boolean;
    };
    return {
      checked: Boolean(body.checked),
      claimed: Boolean(body.claimed),
    };
  } catch {
    return { checked: false, claimed: false };
  }
}
