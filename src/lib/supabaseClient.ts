import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  TALENT_UNBOUND_SUPABASE_PROJECT_REF,
  isDedicatedTalentUnboundSupabaseUrl,
  looksLikeServiceRoleKey,
  resolveRuntimeSupabaseConfig,
  verifyAndSelectSupabaseConfig,
} from './supabaseConfig';

export const TALENT_UNBOUND_AUTH_STORAGE_KEY = `tu-${TALENT_UNBOUND_SUPABASE_PROJECT_REF}-auth`;

let cachedClient: SupabaseClient | null = null;
let cachedUrl = '';
let cachedKey = '';
let verifyInFlight: Promise<SupabaseClient | null> | null = null;
let hasVerifiedOnce = false;

/**
 * Creates a strictly pinned Supabase Auth client for Talent Unbound ONLY.
 * Refuses non-dedicated URLs (including GRSEI) and privileged service-role keys.
 */
export function createPinnedSupabaseClient(config: {
  url: string;
  anonKey: string;
}): SupabaseClient | null {
  const url = config.url.trim();
  const key = config.anonKey.trim();
  if (!isDedicatedTalentUnboundSupabaseUrl(url)) {
    return null;
  }
  if (key.length <= 10 || looksLikeServiceRoleKey(key)) {
    return null;
  }

  return createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: TALENT_UNBOUND_AUTH_STORAGE_KEY,
    },
  });
}

export function resetSupabaseClientCache(): void {
  cachedClient = null;
  cachedUrl = '';
  cachedKey = '';
  verifyInFlight = null;
  hasVerifiedOnce = false;
}

export function getSupabaseClient(): SupabaseClient | null {
  const cfg = resolveRuntimeSupabaseConfig();
  if (!cfg.isolated || !cfg.configured) {
    cachedClient = null;
    cachedUrl = '';
    cachedKey = '';
    return null;
  }
  if (cachedClient && cachedUrl === cfg.url && cachedKey === cfg.anonKey) {
    return cachedClient;
  }
  const client = createPinnedSupabaseClient({
    url: cfg.url,
    anonKey: cfg.anonKey,
  });
  if (!client) {
    cachedClient = null;
    cachedUrl = '';
    cachedKey = '';
    return null;
  }
  cachedClient = client;
  cachedUrl = cfg.url;
  cachedKey = cfg.anonKey;
  return cachedClient;
}

/**
 * Verifies the active same-project publishable key once (via same-origin
 * `/api/auth/public-config` or direct `zrrswraouvjceoacrkhw` health check) and
 * returns the single pinned SupabaseClient instance.
 */
export async function getVerifiedSupabaseClient(options?: {
  forceRefresh?: boolean;
}): Promise<SupabaseClient | null> {
  if (!options?.forceRefresh && hasVerifiedOnce) {
    return getSupabaseClient();
  }
  if (!options?.forceRefresh && verifyInFlight) {
    return verifyInFlight;
  }

  const work = (async () => {
    const cfg = await verifyAndSelectSupabaseConfig();
    hasVerifiedOnce = true;
    if (!cfg.isolated || !cfg.configured) {
      cachedClient = null;
      cachedUrl = '';
      cachedKey = '';
      return null;
    }
    return getSupabaseClient();
  })();

  verifyInFlight = work;
  try {
    return await work;
  } finally {
    if (verifyInFlight === work) {
      verifyInFlight = null;
    }
  }
}
