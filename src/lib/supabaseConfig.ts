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

export type SupabasePublicKeySource = 'publishable' | 'anon' | 'none';

export interface RuntimeSupabaseConfig {
  url: string;
  anonKey: string;
  keySource: SupabasePublicKeySource;
  configured: boolean;
  isolated: boolean;
  warning?: string;
  rejectedSources?: string[];
  error?: string;
}

interface VerifiedRuntimeSupabaseOverride {
  url: string;
  anonKey: string;
  keySource: Exclude<SupabasePublicKeySource, 'none'>;
  warning?: string;
  rejectedSources?: string[];
}

let verifiedRuntimeConfig: VerifiedRuntimeSupabaseOverride | null = null;

export function activateVerifiedSupabaseConfig(
  config: VerifiedRuntimeSupabaseOverride,
): boolean {
  const url = (config.url ?? '').trim();
  const anonKey = (config.anonKey ?? '').trim();
  if (!isDedicatedTalentUnboundSupabaseUrl(url)) return false;
  if (anonKey.length <= 10 || looksLikeServiceRoleKey(anonKey)) return false;
  verifiedRuntimeConfig = {
    url,
    anonKey,
    keySource: config.keySource,
    warning: config.warning,
    rejectedSources: config.rejectedSources,
  };
  return true;
}

export function clearVerifiedSupabaseConfig(): void {
  verifiedRuntimeConfig = null;
}

export function getCandidateRuntimeSupabaseKeys(): {
  url: string;
  isolated: boolean;
  candidates: Array<{ source: Exclude<SupabasePublicKeySource, 'none'>; envName: string; value: string }>;
  blockedSecret: boolean;
  error?: string;
} {
  const envUrl =
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_URL) ||
    TALENT_UNBOUND_SUPABASE_URL;
  const isolated = isDedicatedTalentUnboundSupabaseUrl(envUrl);
  if (!isolated) {
    return {
      url: TALENT_UNBOUND_SUPABASE_URL,
      isolated: false,
      candidates: [],
      blockedSecret: false,
      error: `Blocked non-dedicated Supabase URL. Expected project ${TALENT_UNBOUND_SUPABASE_PROJECT_REF}.`,
    };
  }
  const publishableKey = (
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY) ||
    ''
  ).trim();
  const legacyAnonKey = (
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_ANON_KEY) ||
    ''
  ).trim();

  const blockedPublishable = Boolean(publishableKey && looksLikeServiceRoleKey(publishableKey));
  const blockedAnon = Boolean(legacyAnonKey && looksLikeServiceRoleKey(legacyAnonKey));
  const candidates: Array<{ source: Exclude<SupabasePublicKeySource, 'none'>; envName: string; value: string }> = [];
  if (publishableKey && !blockedPublishable) {
    candidates.push({
      source: 'publishable',
      envName: 'VITE_SUPABASE_PUBLISHABLE_KEY',
      value: publishableKey,
    });
  }
  if (legacyAnonKey && !blockedAnon) {
    candidates.push({
      source: 'anon',
      envName: 'VITE_SUPABASE_ANON_KEY',
      value: legacyAnonKey,
    });
  }

  return {
    url: envUrl.trim(),
    isolated: true,
    candidates,
    blockedSecret: blockedPublishable || blockedAnon,
    error:
      candidates.length === 0 && (blockedPublishable || blockedAnon)
        ? 'Refused to load privileged service-role key in client runtime.'
        : undefined,
  };
}

export function resolveRuntimeSupabaseConfig(): RuntimeSupabaseConfig {
  if (verifiedRuntimeConfig) {
    return {
      url: verifiedRuntimeConfig.url,
      anonKey: verifiedRuntimeConfig.anonKey,
      keySource: verifiedRuntimeConfig.keySource,
      configured: true,
      isolated: true,
      warning: verifiedRuntimeConfig.warning,
      rejectedSources: verifiedRuntimeConfig.rejectedSources,
    };
  }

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
  const trimmedPublishable = publishableKey.trim();
  const trimmedAnon = legacyAnonKey.trim();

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

  // Strictly prioritize VITE_SUPABASE_PUBLISHABLE_KEY and reject any secret/service_role key
  if (trimmedPublishable && looksLikeServiceRoleKey(trimmedPublishable)) {
    return {
      url: envUrl,
      anonKey: '',
      keySource: 'none',
      configured: false,
      isolated: true,
      error: 'Refused to load privileged service-role key in client runtime.',
    };
  }

  const usePublishable = trimmedPublishable.length > 0;
  const envAnonKey = usePublishable ? trimmedPublishable : trimmedAnon;
  const keySource: SupabasePublicKeySource = usePublishable
    ? 'publishable'
    : trimmedAnon.length > 0
      ? 'anon'
      : 'none';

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

function mapServerKeySourceToClientSource(raw: unknown): Exclude<SupabasePublicKeySource, 'none'> {
  return String(raw ?? '').toUpperCase().includes('PUBLISHABLE') ? 'publishable' : 'anon';
}

/**
 * Verifies the active Supabase public key against project zrrswraouvjceoacrkhw ONLY.
 * 1. Checks same-origin `/api/auth/public-config` (preferred in dev/preview/Node runtime).
 * 2. Falls back to probing safe non-secret `import.meta.env` candidates directly on
 *    `https://zrrswraouvjceoacrkhw.supabase.co/auth/v1/health` (for static-only builds).
 * Never accepts non-dedicated URLs, `sb_secret_`, or `service_role` keys.
 */
export async function verifyAndSelectSupabaseConfig(options?: {
  fetchImpl?: typeof fetch;
  skipServerProxy?: boolean;
  publicConfigUrl?: string;
  envUrl?: string;
  envCandidates?: Array<{ source: Exclude<SupabasePublicKeySource, 'none'>; envName: string; value: string }>;
}): Promise<RuntimeSupabaseConfig> {
  const doFetch = options?.fetchImpl ?? fetch;
  const baseInfo = getCandidateRuntimeSupabaseKeys();
  const targetUrl = (options?.envUrl ?? baseInfo.url).trim();

  if (!isDedicatedTalentUnboundSupabaseUrl(targetUrl)) {
    clearVerifiedSupabaseConfig();
    return {
      url: TALENT_UNBOUND_SUPABASE_URL,
      anonKey: '',
      keySource: 'none',
      configured: false,
      isolated: false,
      error: `Blocked non-dedicated Supabase URL. Expected project ${TALENT_UNBOUND_SUPABASE_PROJECT_REF}.`,
    };
  }

  // Step 1: Same-origin verified public config endpoint
  if (!options?.skipServerProxy) {
    try {
      const res = await doFetch(options?.publicConfigUrl ?? '/api/auth/public-config', {
        headers: { Accept: 'application/json' },
      });
      if (res.ok) {
        const body = (await res.json().catch(() => null)) as {
          ok?: boolean;
          url?: string;
          publishableKey?: string;
          keySource?: string;
          warning?: string;
          rejectedSources?: string[];
        } | null;
        if (
          body?.ok === true &&
          isDedicatedTalentUnboundSupabaseUrl(body.url) &&
          typeof body.publishableKey === 'string' &&
          body.publishableKey.trim().length > 10 &&
          !looksLikeServiceRoleKey(body.publishableKey)
        ) {
          const safeSource = mapServerKeySourceToClientSource(body.keySource);
          activateVerifiedSupabaseConfig({
            url: body.url!.trim(),
            anonKey: body.publishableKey.trim(),
            keySource: safeSource,
            warning: typeof body.warning === 'string' ? body.warning : undefined,
            rejectedSources: Array.isArray(body.rejectedSources)
              ? body.rejectedSources.map(String)
              : undefined,
          });
          return resolveRuntimeSupabaseConfig();
        }
      } else if (res.status === 503) {
        // Server explicitly checked all configured candidates and none passed zrrswraouvjceoacrkhw
        const body = (await res.json().catch(() => ({}))) as {
          error?: string;
          rejectedSources?: string[];
        };
        const rejected = Array.isArray(body.rejectedSources) ? body.rejectedSources.map(String) : [];
        clearVerifiedSupabaseConfig();
        return {
          url: targetUrl,
          anonKey: '',
          keySource: 'none',
          configured: false,
          isolated: true,
          rejectedSources: rejected,
          error:
            typeof body.error === 'string' && body.error.trim()
              ? body.error.trim()
              : `Supabase rejected the configured API key for project ${TALENT_UNBOUND_SUPABASE_PROJECT_REF}.`,
        };
      }
    } catch {
      // Static-only hosting without /api/auth/public-config — fall through to client candidate probe
    }
  }

  // Step 2: Direct client candidate verification against zrrswraouvjceoacrkhw /auth/v1/health
  const rawCandidates = options?.envCandidates ?? baseInfo.candidates;
  const safeCandidates = rawCandidates.filter(
    (c) => c.value && c.value.trim().length > 10 && !looksLikeServiceRoleKey(c.value),
  );
  if (safeCandidates.length === 0) {
    clearVerifiedSupabaseConfig();
    return {
      url: targetUrl,
      anonKey: '',
      keySource: 'none',
      configured: false,
      isolated: true,
      error:
        baseInfo.error ??
        `Supabase publishable key (VITE_SUPABASE_PUBLISHABLE_KEY) is not configured for project ${TALENT_UNBOUND_SUPABASE_PROJECT_REF}.`,
    };
  }

  const rejectedSources: string[] = [];
  const probed = new Map<string, { ok: boolean; status: number }>();
  let sawNetworkError = false;

  for (const candidate of safeCandidates) {
    const trimmed = candidate.value.trim();
    let result = probed.get(trimmed);
    if (!result) {
      try {
        const res = await doFetch(`${targetUrl}/auth/v1/health`, {
          headers: { apikey: trimmed },
        });
        result = { ok: res.ok, status: res.status };
      } catch {
        sawNetworkError = true;
        result = { ok: false, status: 0 };
      }
      probed.set(trimmed, result);
    }

    if (result.ok) {
      const warning =
        rejectedSources.length > 0
          ? `${rejectedSources.join(', ')} was rejected by project ${TALENT_UNBOUND_SUPABASE_PROJECT_REF} (HTTP 401/403). Using verified same-project key from ${candidate.envName}. Update VITE_SUPABASE_PUBLISHABLE_KEY in your environment secrets to match.`
          : undefined;
      activateVerifiedSupabaseConfig({
        url: targetUrl,
        anonKey: trimmed,
        keySource: candidate.source,
        warning,
        rejectedSources,
      });
      return resolveRuntimeSupabaseConfig();
    }

    if (result.status === 401 || result.status === 403) {
      rejectedSources.push(candidate.envName);
    }
  }

  if (rejectedSources.length > 0 && !sawNetworkError) {
    clearVerifiedSupabaseConfig();
    return {
      url: targetUrl,
      anonKey: '',
      keySource: 'none',
      configured: false,
      isolated: true,
      rejectedSources,
      error: `Supabase rejected the configured API key (${rejectedSources.join(', ')}) for project ${TALENT_UNBOUND_SUPABASE_PROJECT_REF}. Verify VITE_SUPABASE_PUBLISHABLE_KEY matches the active Publishable key in Supabase Dashboard → Settings → API Keys.`,
    };
  }

  // Transient network failure when verifying — preserve existing synchronous config
  return resolveRuntimeSupabaseConfig();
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
      error:
        'Supabase publishable key (VITE_SUPABASE_PUBLISHABLE_KEY) is not configured in this environment.',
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
