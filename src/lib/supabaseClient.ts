import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  TALENT_UNBOUND_SUPABASE_PROJECT_REF,
  isDedicatedTalentUnboundSupabaseUrl,
  looksLikeServiceRoleKey,
  resolveRuntimeSupabaseConfig,
} from './supabaseConfig';

export const TALENT_UNBOUND_AUTH_STORAGE_KEY = `tu-${TALENT_UNBOUND_SUPABASE_PROJECT_REF}-auth`;

let cachedClient: SupabaseClient | null = null;
let cachedSignature = '';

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

export function getSupabaseClient(): SupabaseClient | null {
  const cfg = resolveRuntimeSupabaseConfig();
  if (!cfg.isolated || !cfg.configured) {
    cachedClient = null;
    cachedSignature = '';
    return null;
  }
  const sig = `${cfg.url}|${cfg.keySource}|${cfg.anonKey.length}`;
  if (cachedClient && cachedSignature === sig) {
    return cachedClient;
  }
  const client = createPinnedSupabaseClient({
    url: cfg.url,
    anonKey: cfg.anonKey,
  });
  if (!client) {
    cachedClient = null;
    cachedSignature = '';
    return null;
  }
  cachedClient = client;
  cachedSignature = sig;
  return cachedClient;
}
