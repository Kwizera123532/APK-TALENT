/**
 * Dedicated Talent Unbound Supabase Configuration & Safety Guards.
 *
 * CRITICAL ISOLATION RULE:
 * - Dedicated Talent Unbound project ref: zrrswraouvjceoacrkhw
 * - NEVER point this application to the GRSEI Supabase project.
 * - NEVER place SUPABASE_SERVICE_ROLE_KEY or payment secrets in client code.
 */

export const TALENT_UNBOUND_SUPABASE_PROJECT_REF = 'zrrswraouvjceoacrkhw';
export const TALENT_UNBOUND_SUPABASE_URL =
  'https://zrrswraouvjceoacrkhw.supabase.co';
export const TALENT_UNBOUND_EMAIL_SENDER =
  'TALENT UNBOUND <noreply@grseirefugeesports.org>';

/**
 * Storage architecture:
 * - Supabase (zrrswraouvjceoacrkhw) is used for Auth and Database (`tu_posts`) ONLY.
 * - Videos are stored in the PRIVATE Cloudflare R2 bucket (`talent-unbound-videos`).
 * - ALL presigned upload, server verification, post creation, and signed playback URLs
 *   flow exclusively through the `tu-r2-media` Supabase Edge Function.
 * - No public bucket access and NO VITE_R2_PUBLIC_BASE_URL required.
 */
export const TALENT_UNBOUND_VIDEO_STORAGE_PROVIDER = 'cloudflare-r2-private' as const;
export const TALENT_UNBOUND_R2_MEDIA_FUNCTION = 'tu-r2-media' as const;
export const TALENT_UNBOUND_POSTS_TABLE = 'tu_posts' as const;
export const TALENT_UNBOUND_MAX_VIDEO_MB = 100;
export const TALENT_UNBOUND_MAX_VIDEO_SECONDS = 180;

/** @deprecated Videos are stored in Cloudflare R2, not Supabase Storage. Kept only for legacy cleanup references. */
export const TALENT_UNBOUND_REQUIRED_STORAGE_BUCKETS = {
  stories: 'tu-stories',
  avatars: 'tu-avatars',
} as const;

export function isDedicatedTalentUnboundSupabaseUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:') return false;
    return parsed.hostname === `${TALENT_UNBOUND_SUPABASE_PROJECT_REF}.supabase.co`;
  } catch {
    return false;
  }
}

let runtimePublicUrl = '';
let runtimePublicKey = '';

function readViteEnv(name: string): string {
  try {
    if (typeof import.meta !== 'undefined' && import.meta.env) {
      const value = (import.meta.env as Record<string, unknown>)[name];
      if (typeof value === 'string') return value.trim();
    }
  } catch {
    // ignore
  }
  return '';
}

export function hydrateRuntimeSupabasePublicConfig(input: {
  url?: string | null;
  anonKey?: string | null;
}): { ok: boolean; error?: string } {
  const candidateUrl = (input.url ?? '').trim() || TALENT_UNBOUND_SUPABASE_URL;
  const candidateKey = (input.anonKey ?? '').trim();
  if (!isDedicatedTalentUnboundSupabaseUrl(candidateUrl)) {
    return {
      ok: false,
      error: `Blocked non-dedicated Supabase URL. Expected project ${TALENT_UNBOUND_SUPABASE_PROJECT_REF}.`,
    };
  }
  if (!candidateKey || candidateKey.length <= 10) {
    return { ok: false, error: 'Missing public Supabase publishable/anon key.' };
  }
  if (looksLikeServiceRoleKey(candidateKey)) {
    return { ok: false, error: 'Refused to load privileged service-role key in client runtime.' };
  }
  runtimePublicUrl = candidateUrl;
  runtimePublicKey = candidateKey;
  return { ok: true };
}

export function resetRuntimeSupabasePublicConfig(): void {
  runtimePublicUrl = '';
  runtimePublicKey = '';
}

export type SupabaseKeySource =
  | 'VITE_SUPABASE_PUBLISHABLE_KEY'
  | 'VITE_SUPABASE_ANON_KEY'
  | 'RUNTIME_PUBLIC_CONFIG'
  | 'NONE';

export type SupabaseHealthStatus =
  | 'NOT_CONFIGURED'
  | 'URL_MISMATCH'
  | 'PRIVILEGED_KEY_BLOCKED'
  | 'OK_200'
  | 'AUTH_ERROR_401'
  | 'FORBIDDEN_403'
  | 'NETWORK_ERROR'
  | `HTTP_ERROR_${number}`;

export interface SupabaseRuntimeDiagnostics {
  SUPABASE_URL_MATCH: boolean;
  PUBLISHABLE_KEY_PRESENT: boolean;
  KEY_SOURCE: SupabaseKeySource;
  CLIENT_INITIALIZED: boolean;
  SUPABASE_HEALTH_STATUS: SupabaseHealthStatus;
}

export function resolveRuntimeSupabaseConfig(): {
  url: string;
  anonKey: string;
  configured: boolean;
  isolated: boolean;
  keySource: SupabaseKeySource;
  keyConflict: boolean;
  error?: string;
} {
  const envUrl =
    readViteEnv('VITE_SUPABASE_URL') ||
    runtimePublicUrl ||
    TALENT_UNBOUND_SUPABASE_URL;

  const publishableEnv = readViteEnv('VITE_SUPABASE_PUBLISHABLE_KEY');
  const legacyAnonEnv = readViteEnv('VITE_SUPABASE_ANON_KEY');
  const keyConflict = Boolean(
    publishableEnv && legacyAnonEnv && publishableEnv !== legacyAnonEnv,
  );

  let envAnonKey = '';
  let keySource: SupabaseKeySource = 'NONE';
  if (publishableEnv) {
    envAnonKey = publishableEnv;
    keySource = 'VITE_SUPABASE_PUBLISHABLE_KEY';
  } else if (legacyAnonEnv) {
    envAnonKey = legacyAnonEnv;
    keySource = 'VITE_SUPABASE_ANON_KEY';
  } else if (runtimePublicKey) {
    envAnonKey = runtimePublicKey;
    keySource = 'RUNTIME_PUBLIC_CONFIG';
  }

  const isolated = isDedicatedTalentUnboundSupabaseUrl(envUrl);
  if (!isolated) {
    return {
      url: TALENT_UNBOUND_SUPABASE_URL,
      anonKey: '',
      configured: false,
      isolated: false,
      keySource,
      keyConflict,
      error: `Blocked non-dedicated Supabase URL. Expected project ${TALENT_UNBOUND_SUPABASE_PROJECT_REF}.`,
    };
  }

  // Prevent accidental leakage of service_role JWTs into client bundle
  if (envAnonKey && looksLikeServiceRoleKey(envAnonKey)) {
    return {
      url: envUrl,
      anonKey: '',
      configured: false,
      isolated: true,
      keySource,
      keyConflict,
      error: 'Refused to load privileged service-role key in client runtime.',
    };
  }

  return {
    url: envUrl,
    anonKey: envAnonKey,
    configured: Boolean(envAnonKey.length > 10),
    isolated: true,
    keySource,
    keyConflict,
  };
}

/**
 * Returns safe, non-secret runtime diagnostics ONLY.
 * Never logs or exposes any key value, prefix, or suffix.
 */
export function getSupabaseRuntimeDiagnostics(options?: {
  clientInitialized?: boolean;
  healthStatus?: SupabaseHealthStatus;
}): SupabaseRuntimeDiagnostics {
  const cfg = resolveRuntimeSupabaseConfig();
  const hasPrivilegedBlock = Boolean(
    cfg.error && /privileged|service-role/i.test(cfg.error),
  );
  const fallbackStatus: SupabaseHealthStatus = !cfg.isolated
    ? 'URL_MISMATCH'
    : hasPrivilegedBlock
      ? 'PRIVILEGED_KEY_BLOCKED'
      : cfg.configured
        ? 'NOT_CONFIGURED'
        : 'NOT_CONFIGURED';

  return {
    SUPABASE_URL_MATCH: cfg.isolated && cfg.url === TALENT_UNBOUND_SUPABASE_URL,
    PUBLISHABLE_KEY_PRESENT: Boolean(
      readViteEnv('VITE_SUPABASE_PUBLISHABLE_KEY') ||
        (cfg.keySource === 'RUNTIME_PUBLIC_CONFIG' && cfg.configured),
    ),
    KEY_SOURCE: cfg.keySource,
    CLIENT_INITIALIZED: Boolean(options?.clientInitialized),
    SUPABASE_HEALTH_STATUS: options?.healthStatus ?? fallbackStatus,
  };
}

/**
 * Runs a harmless read-only Supabase Auth health probe using the resolved
 * public key and returns ONLY safe diagnostic flags (never any key value).
 */
export async function runSupabaseHealthDiagnostic(options?: {
  clientInitialized?: boolean;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<SupabaseRuntimeDiagnostics> {
  const cfg = resolveRuntimeSupabaseConfig();
  if (!cfg.isolated) {
    return getSupabaseRuntimeDiagnostics({
      clientInitialized: options?.clientInitialized,
      healthStatus: 'URL_MISMATCH',
    });
  }
  if (cfg.error && /privileged|service-role/i.test(cfg.error)) {
    return getSupabaseRuntimeDiagnostics({
      clientInitialized: options?.clientInitialized,
      healthStatus: 'PRIVILEGED_KEY_BLOCKED',
    });
  }
  if (!cfg.configured) {
    return getSupabaseRuntimeDiagnostics({
      clientInitialized: options?.clientInitialized,
      healthStatus: 'NOT_CONFIGURED',
    });
  }

  const fetchFn = options?.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options?.timeoutMs ?? 8_000);
  try {
    const res = await fetchFn(`${cfg.url}/auth/v1/health`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        apikey: cfg.anonKey,
      },
      signal: controller.signal,
    });
    let status: SupabaseHealthStatus;
    if (res.ok) status = 'OK_200';
    else if (res.status === 401) status = 'AUTH_ERROR_401';
    else if (res.status === 403) status = 'FORBIDDEN_403';
    else status = `HTTP_ERROR_${res.status}`;
    return getSupabaseRuntimeDiagnostics({
      clientInitialized: options?.clientInitialized,
      healthStatus: status,
    });
  } catch {
    return getSupabaseRuntimeDiagnostics({
      clientInitialized: options?.clientInitialized,
      healthStatus: 'NETWORK_ERROR',
    });
  } finally {
    clearTimeout(timer);
  }
}

export function looksLikeServiceRoleKey(key: string): boolean {
  if (!key || typeof key !== 'string') return false;
  const trimmed = key.trim();
  if (/^sb_secret_/i.test(trimmed)) return true;
  const parts = trimmed.split('.');
  if (parts.length !== 3) return false;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const decoded = atob(padded);
    const payload = JSON.parse(decoded) as { role?: string };
    return payload.role === 'service_role';
  } catch {
    return false;
  }
}

/**
 * Production safety gates: live money movement and real streaming remain disabled
 * until external providers are configured and verified end-to-end.
 */
export function getFeatureGates(): {
  livePaymentsEnabled: boolean;
  livePayoutsEnabled: boolean;
  liveStreamingEnabled: boolean;
} {
  // These features stay disabled in client configuration until their real server
  // transaction/publishing workflows are deployed and verified. Client env flags
  // must never turn on simulated payments, gifts, payouts, or local-only LIVE rooms.
  return {
    livePaymentsEnabled: false,
    livePayoutsEnabled: false,
    liveStreamingEnabled: false,
  };
}

export interface EdgeFunctionResult<T = unknown> {
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
}

/**
 * Calls a protected Talent Unbound Supabase Edge Function using a verified user JWT.
 * Never claims success unless the server responds with HTTP 2xx.
 */
export async function callTalentUnboundEdgeFunction<T = unknown>(
  functionName: string,
  options: {
    accessToken?: string | null;
    body?: Record<string, unknown>;
    timeoutMs?: number;
  },
): Promise<EdgeFunctionResult<T>> {
  const cfg = resolveRuntimeSupabaseConfig();
  if (!cfg.isolated) {
    return { ok: false, status: 0, error: cfg.error ?? 'Supabase project isolation failed.' };
  }
  if (!cfg.configured) {
    return {
      ok: false,
      status: 0,
      error:
        'Supabase client key (VITE_SUPABASE_PUBLISHABLE_KEY or VITE_SUPABASE_ANON_KEY) is not configured in this environment.',
    };
  }
  if (!/^[a-z0-9-]+$/.test(functionName)) {
    return { ok: false, status: 400, error: 'Invalid Edge Function name.' };
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    apikey: cfg.anonKey,
  };
  const cleanJwt = (options.accessToken ?? '').trim();
  if (cleanJwt) {
    headers.Authorization = `Bearer ${cleanJwt}`;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 20_000);
  try {
    const res = await fetch(`${cfg.url}/functions/v1/${functionName}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(options.body ?? {}),
      signal: controller.signal,
    });
    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = { raw: text.slice(0, 300) };
    }
    if (!res.ok) {
      const errMsg =
        parsed && typeof parsed === 'object' && 'error' in parsed
          ? String((parsed as { error: unknown }).error)
          : `Server returned HTTP ${res.status}`;
      return { ok: false, status: res.status, error: errMsg };
    }
    return { ok: true, status: res.status, data: parsed as T };
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? 'Request timed out contacting Talent Unbound server.'
        : 'Network error contacting Talent Unbound server.';
    return { ok: false, status: 0, error: msg };
  } finally {
    clearTimeout(timeout);
  }
}
