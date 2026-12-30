import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import type { AuthSession } from '../types/talent';
import { resolveRuntimeSupabaseConfig } from './supabaseConfig';

export const SUPABASE_AUTH_STORAGE_KEY = 'tu_supabase_auth_v1';

let cachedClient: SupabaseClient | null = null;
let cachedConfigKey = '';
let lastClientInitError: string | null = null;

export function resetSupabaseClientCache(): void {
  cachedClient = null;
  cachedConfigKey = '';
  lastClientInitError = null;
}

/**
 * Returns the singleton Supabase client pinned exclusively to the dedicated
 * TALENT UNBOUND project (zrrswraouvjceoacrkhw).
 *
 * Returns null if the publishable/anon key is not configured or if isolation,
 * initialization, or service-role safety checks fail.
 */
export function getSupabaseClient(): SupabaseClient | null {
  const cfg = resolveRuntimeSupabaseConfig();
  if (!cfg.isolated || !cfg.configured) {
    return null;
  }
  const key = `${cfg.url}|${cfg.anonKey}`;
  if (cachedClient && cachedConfigKey === key) {
    return cachedClient;
  }
  try {
    cachedClient = createClient(cfg.url, cfg.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: SUPABASE_AUTH_STORAGE_KEY,
      },
    });
    cachedConfigKey = key;
    lastClientInitError = null;
    return cachedClient;
  } catch (err) {
    lastClientInitError =
      err instanceof Error ? err.message : 'Failed to initialize Supabase Auth client.';
    cachedClient = null;
    cachedConfigKey = '';
    return null;
  }
}

export function isSupabaseClientInitialized(): boolean {
  return Boolean(cachedClient && !lastClientInitError);
}

export function isSupabaseAuthConfigured(): boolean {
  const cfg = resolveRuntimeSupabaseConfig();
  return cfg.isolated && cfg.configured && !lastClientInitError;
}

export function getSupabaseAuthConfigError(): string | null {
  const cfg = resolveRuntimeSupabaseConfig();
  if (!cfg.isolated) {
    return cfg.error ?? 'Supabase project isolation check failed.';
  }
  if (cfg.error) {
    return cfg.error;
  }
  if (!cfg.configured) {
    return 'Supabase Auth is not configured in this environment. Set VITE_SUPABASE_PUBLISHABLE_KEY (or VITE_SUPABASE_ANON_KEY) for project zrrswraouvjceoacrkhw.';
  }
  if (lastClientInitError) {
    return `Supabase Auth initialization failed: ${lastClientInitError}`;
  }
  return null;
}

export function mapSupabaseUserToAuthSession(
  user: User,
  expiresAtSeconds?: number | null,
): AuthSession {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const rawDisplay =
    typeof meta.display_name === 'string' && meta.display_name.trim()
      ? meta.display_name.trim()
      : typeof meta.full_name === 'string' && meta.full_name.trim()
        ? meta.full_name.trim()
        : (user.email ?? 'Creator').split('@')[0];
  const rawAvatar =
    typeof meta.avatar_url === 'string' && meta.avatar_url.trim()
      ? meta.avatar_url.trim()
      : null;

  return {
    uid: user.id,
    email: (user.email ?? '').trim().toLowerCase(),
    displayName: rawDisplay.slice(0, 80),
    photoUrl: rawAvatar,
    issuedAt: Date.now(),
    expiresAt:
      typeof expiresAtSeconds === 'number' && Number.isFinite(expiresAtSeconds)
        ? expiresAtSeconds * 1000
        : undefined,
  };
}

export function getPreferredHandleFromUser(user: User): string | undefined {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  if (typeof meta.handle === 'string' && meta.handle.trim()) {
    return meta.handle.trim();
  }
  return undefined;
}
