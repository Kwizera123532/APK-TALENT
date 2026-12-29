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
 * - Supabase (zrrswraouvjceoacrkhw) is used for Auth and Database ONLY.
 * - Videos are NEVER stored in Supabase Storage.
 * - Videos are uploaded directly to Cloudflare R2 using presigned PUT URLs
 *   issued by the `r2-upload-url` Supabase Edge Function.
 */
export const TALENT_UNBOUND_VIDEO_STORAGE_PROVIDER = 'cloudflare-r2' as const;
export const TALENT_UNBOUND_R2_UPLOAD_FUNCTION = 'r2-upload-url' as const;
export const TALENT_UNBOUND_VIDEOS_TABLE = 'videos' as const;
export const TALENT_UNBOUND_MAX_VIDEO_MB = 15;
export const TALENT_UNBOUND_MAX_VIDEO_SECONDS = 60;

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

export function resolveRuntimeSupabaseConfig(): {
  url: string;
  anonKey: string;
  keySource: 'publishable' | 'anon' | 'none';
  configured: boolean;
  isolated: boolean;
  error?: string;
} {
  const envUrl =
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_URL) ||
    TALENT_UNBOUND_SUPABASE_URL;
  const publishableKey =
    (typeof import.meta !== 'undefined' &&
      import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY) ||
    '';
  const legacyAnonKey =
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_ANON_KEY) ||
    '';
  const envAnonKey = (publishableKey || legacyAnonKey).trim();
  const keySource: 'publishable' | 'anon' | 'none' = publishableKey.trim()
    ? 'publishable'
    : legacyAnonKey.trim()
      ? 'anon'
      : 'none';

  const isolated = isDedicatedTalentUnboundSupabaseUrl(envUrl);
  if (!isolated) {
    return {
      url: TALENT_UNBOUND_SUPABASE_URL,
      anonKey: '',
      keySource: 'none',
      configured: false,
      isolated: false,
      error: `Blocked non-dedicated Supabase URL. Expected project ${TALENT_UNBOUND_SUPABASE_PROJECT_REF}.`,
    };
  }

  // Prevent accidental leakage of service_role JWTs into client bundle
  if (envAnonKey && looksLikeServiceRoleKey(envAnonKey)) {
    return {
      url: envUrl,
      anonKey: '',
      keySource: 'none',
      configured: false,
      isolated: true,
      error: 'Refused to load privileged service-role key in client runtime.',
    };
  }

  return {
    url: envUrl,
    anonKey: envAnonKey,
    keySource,
    configured: envAnonKey.length > 10,
    isolated: true,
  };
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
  const flag = (val: unknown) => String(val ?? '').toLowerCase() === 'true';
  return {
    livePaymentsEnabled:
      typeof import.meta !== 'undefined' &&
      flag(import.meta.env?.VITE_TU_LIVE_PAYMENTS_ENABLED),
    livePayoutsEnabled:
      typeof import.meta !== 'undefined' &&
      flag(import.meta.env?.VITE_TU_LIVE_PAYOUTS_ENABLED),
    liveStreamingEnabled:
      typeof import.meta !== 'undefined' &&
      flag(import.meta.env?.VITE_TU_LIVE_STREAMING_ENABLED),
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
    accessToken: string;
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
      error: 'Supabase client key (VITE_SUPABASE_ANON_KEY) is not configured in this environment.',
    };
  }
  if (!/^[a-z0-9-]+$/.test(functionName)) {
    return { ok: false, status: 400, error: 'Invalid Edge Function name.' };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 15_000);
  try {
    const res = await fetch(`${cfg.url}/functions/v1/${functionName}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${options.accessToken}`,
        apikey: cfg.anonKey,
      },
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
