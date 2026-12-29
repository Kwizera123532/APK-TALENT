import express, { type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === 'production';

const CHAT_WITH_TU_SYSTEM_INSTRUCTION = `You are CHAT WITH TU, the official AI Support Assistant for TALENT UNBOUND (an independent global short-form video and creator economy platform operated by GRSEI Digital Team).

Follow these rules strictly:
1. Accurate platform rules:
   - Creator Partner Program requires 10,000 followers AND 200,000 qualified views within a 3-month qualification period, plus 18+ age verification, verified identity, good account standing, and a verified payout method.
   - If a creator misses the 3-month qualification window, ONLY the qualification-period view counter resets to 0. ALL followers and historical records are preserved.
   - Qualified views are distinct from ordinary views, ad impressions, monetized ad impressions, and invalid/duplicate/bot views. Ad revenue is never guaranteed and only finalized from verified ad-network reporting.
   - Premium Membership costs $15.00/month with recurring charge and cancellation disclosures. Paying for Premium does NOT automatically grant the Verified Badge — verification is a separate application reviewed by admins.
   - International bank withdrawals have a 3–7 business day target processing time. TALENT UNBOUND charges a 15% platform withdrawal fee, disclosed separately from any external bank or payment-provider fees.
2. Security & honesty:
   - Never ask for passwords, PINs, card numbers, CVVs, or API keys.
   - Never claim unconfigured live payment, ad network, or live-streaming providers are currently processing real money or live broadcasts.
   - If the user asks about a specific private transaction, appeal, payout hold, or needs account intervention, tell them to open "CHAT TO HUMAN" to reach the authorized support team (Sebastien, Emedy, Eduige, Imran, Espoir).
3. Tone: Clear, respectful, concise, practical.`;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Minimal security headers for API routes
  app.use('/api', (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // Canonical server-side coin pack catalog (never trust client-supplied prices or coin counts)
  const COIN_PACK_CATALOG: ReadonlyArray<{
    id: string;
    label: string;
    coins: number;
    priceUsd: number;
    bonusCoins: number;
  }> = [
    { id: 'pack_100', label: 'Starter Pack', coins: 100, priceUsd: 1.0, bonusCoins: 0 },
    { id: 'pack_500', label: 'Creator Boost', coins: 500, priceUsd: 5.0, bonusCoins: 0 },
    { id: 'pack_1000', label: 'Stage Pack', coins: 1000, priceUsd: 10.0, bonusCoins: 50 },
    { id: 'pack_2500', label: 'Spotlight Pack', coins: 2500, priceUsd: 25.0, bonusCoins: 150 },
    { id: 'pack_5000', label: 'Legend Pack', coins: 5000, priceUsd: 50.0, bonusCoins: 400 },
  ];

  function getPayPalConfig() {
    const clientId = (process.env.TU_PAYPAL_CLIENT_ID ?? process.env.PAYPAL_CLIENT_ID ?? '').trim();
    const clientSecret = (process.env.TU_PAYPAL_CLIENT_SECRET ?? process.env.PAYPAL_CLIENT_SECRET ?? '').trim();
    const rawEnv = (process.env.TU_PAYPAL_ENV ?? process.env.PAYPAL_ENV ?? 'sandbox').trim().toLowerCase();
    const env: 'live' | 'sandbox' = rawEnv === 'live' ? 'live' : 'sandbox';
    const baseUrl = env === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
    return {
      configured: Boolean(clientId && clientSecret),
      clientId,
      clientSecret,
      env,
      baseUrl,
    };
  }

  function isLiveFlag(name: string): boolean {
    return (process.env[name] ?? '').trim().toLowerCase() === 'true';
  }

  function looksLikeSecretSupabaseKey(raw: string): boolean {
    const trimmed = raw.trim();
    if (!trimmed) return false;
    if (/^sb_secret_/i.test(trimmed)) return true;
    const parts = trimmed.split('.');
    if (parts.length !== 3) return false;
    try {
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
      const payload = JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as { role?: string };
      return payload.role === 'service_role';
    } catch {
      return false;
    }
  }

  type ServerSupabaseKeySource =
    | 'VITE_SUPABASE_PUBLISHABLE_KEY'
    | 'SUPABASE_PUBLISHABLE_KEY'
    | 'VITE_SUPABASE_ANON_KEY'
    | 'SUPABASE_ANON_KEY'
    | 'none';

  function classifySupabaseKeyPrefix(raw: string): 'sb_publishable_' | 'sb_secret_' | 'jwt' | 'other' | 'none' {
    const trimmed = raw.trim();
    if (!trimmed) return 'none';
    if (/^sb_secret_/i.test(trimmed)) return 'sb_secret_';
    if (/^sb_publishable_/i.test(trimmed)) return 'sb_publishable_';
    if (trimmed.split('.').length === 3) return 'jwt';
    return 'other';
  }

  function resolveServerSupabaseKeyCandidates(): {
    candidates: Array<{ source: Exclude<ServerSupabaseKeySource, 'none'>; value: string }>;
    blockedSecretInAnon: boolean;
    blockedSecretInPublishable: boolean;
  } {
    const rawCandidates: Array<{ source: Exclude<ServerSupabaseKeySource, 'none'>; value: string }> = [
      { source: 'VITE_SUPABASE_PUBLISHABLE_KEY', value: (process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim() },
      { source: 'SUPABASE_PUBLISHABLE_KEY', value: (process.env.SUPABASE_PUBLISHABLE_KEY ?? '').trim() },
      { source: 'VITE_SUPABASE_ANON_KEY', value: (process.env.VITE_SUPABASE_ANON_KEY ?? '').trim() },
      { source: 'SUPABASE_ANON_KEY', value: (process.env.SUPABASE_ANON_KEY ?? '').trim() },
    ];
    const blockedSecretInPublishable = looksLikeSecretSupabaseKey(rawCandidates[0].value);
    const blockedSecretInAnon = looksLikeSecretSupabaseKey(rawCandidates[2].value);
    const candidates = rawCandidates.filter((c) => c.value && !looksLikeSecretSupabaseKey(c.value));
    return { candidates, blockedSecretInAnon, blockedSecretInPublishable };
  }

  function resolveServerPublicSupabaseKey(): {
    key: string;
    source: ServerSupabaseKeySource;
    blockedSecretInAnon: boolean;
    blockedSecretInPublishable: boolean;
  } {
    const { candidates, blockedSecretInAnon, blockedSecretInPublishable } =
      resolveServerSupabaseKeyCandidates();
    if (candidates.length > 0) {
      return {
        key: candidates[0].value,
        source: candidates[0].source,
        blockedSecretInAnon,
        blockedSecretInPublishable,
      };
    }
    return { key: '', source: 'none', blockedSecretInAnon, blockedSecretInPublishable };
  }

  interface VerifiedServerSupabaseKeyResult {
    verified: boolean;
    key: string;
    source: ServerSupabaseKeySource;
    keyPrefix: 'sb_publishable_' | 'sb_secret_' | 'jwt' | 'other' | 'none';
    keyLength: number;
    hasWhitespace: boolean;
    blockedSecretInAnon: boolean;
    blockedSecretInPublishable: boolean;
    rejectedSources: string[];
    status: number;
    warning?: string;
    error?: string;
  }

  let verifiedKeyCache: { result: VerifiedServerSupabaseKeyResult; expiresAt: number } | null = null;
  let verifiedKeyInFlight: Promise<VerifiedServerSupabaseKeyResult> | null = null;

  async function resolveVerifiedServerPublicSupabaseKey(options?: {
    forceRefresh?: boolean;
  }): Promise<VerifiedServerSupabaseKeyResult> {
    const now = Date.now();
    if (!options?.forceRefresh && verifiedKeyCache && verifiedKeyCache.expiresAt > now) {
      return verifiedKeyCache.result;
    }
    if (verifiedKeyInFlight && !options?.forceRefresh) {
      return verifiedKeyInFlight;
    }

    const work = (async (): Promise<VerifiedServerSupabaseKeyResult> => {
      const { candidates, blockedSecretInAnon, blockedSecretInPublishable } =
        resolveServerSupabaseKeyCandidates();
      if (candidates.length === 0) {
        const result: VerifiedServerSupabaseKeyResult = {
          verified: false,
          key: '',
          source: 'none',
          keyPrefix: 'none',
          keyLength: 0,
          hasWhitespace: false,
          blockedSecretInAnon,
          blockedSecretInPublishable,
          rejectedSources: [],
          status: 0,
          error: 'No safe publishable/anon key configured for zrrswraouvjceoacrkhw.',
        };
        verifiedKeyCache = { result, expiresAt: Date.now() + 10_000 };
        return result;
      }

      const rejectedSources: string[] = [];
      const testedValues = new Map<string, { ok: boolean; status: number; message?: string }>();
      let lastStatus = 0;
      let lastError: string | undefined;

      for (const candidate of candidates) {
        let probe = testedValues.get(candidate.value);
        if (!probe) {
          try {
            const upstream = await fetch('https://zrrswraouvjceoacrkhw.supabase.co/auth/v1/health', {
              headers: { apikey: candidate.value },
            });
            const body = (await upstream.json().catch(() => ({}))) as { message?: string };
            probe = {
              ok: upstream.ok,
              status: upstream.status,
              message: upstream.ok ? undefined : body.message ?? `HTTP ${upstream.status}`,
            };
          } catch {
            probe = {
              ok: false,
              status: 0,
              message: 'Failed to reach Supabase Auth health endpoint.',
            };
          }
          testedValues.set(candidate.value, probe);
        }

        if (probe.ok) {
          const warning =
            rejectedSources.length > 0
              ? `${rejectedSources.join(', ')} was rejected by project zrrswraouvjceoacrkhw (HTTP 401/403). Using verified same-project key from ${candidate.source}. Update VITE_SUPABASE_PUBLISHABLE_KEY in your environment secrets to match.`
              : undefined;
          const result: VerifiedServerSupabaseKeyResult = {
            verified: true,
            key: candidate.value,
            source: candidate.source,
            keyPrefix: classifySupabaseKeyPrefix(candidate.value),
            keyLength: candidate.value.length,
            hasWhitespace: /\s/.test(candidate.value),
            blockedSecretInAnon,
            blockedSecretInPublishable,
            rejectedSources,
            status: probe.status,
            warning,
          };
          verifiedKeyCache = { result, expiresAt: Date.now() + 60_000 };
          return result;
        }

        lastStatus = probe.status;
        lastError = probe.message;
        if (probe.status === 401 || probe.status === 403) {
          rejectedSources.push(candidate.source);
        }
      }

      const result: VerifiedServerSupabaseKeyResult = {
        verified: false,
        key: '',
        source: candidates[0].source,
        keyPrefix: classifySupabaseKeyPrefix(candidates[0].value),
        keyLength: candidates[0].value.length,
        hasWhitespace: /\s/.test(candidates[0].value),
        blockedSecretInAnon,
        blockedSecretInPublishable,
        rejectedSources,
        status: lastStatus,
        error:
          lastError ??
          'Configured Supabase API key was rejected by project zrrswraouvjceoacrkhw.',
      };
      verifiedKeyCache = { result, expiresAt: Date.now() + 10_000 };
      return result;
    })();

    verifiedKeyInFlight = work;
    try {
      return await work;
    } finally {
      if (verifiedKeyInFlight === work) {
        verifiedKeyInFlight = null;
      }
    }
  }

  function buildIntegrationStatus() {
    const paypal = getPayPalConfig();
    const supabasePub = resolveServerPublicSupabaseKey();
    const cachedVerified = verifiedKeyCache && verifiedKeyCache.expiresAt > Date.now() ? verifiedKeyCache.result : null;
    const supabaseConfigured = Boolean(supabasePub.key);
    const supabaseServiceConfigured = Boolean((process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim());
    const r2Configured = Boolean(
      (process.env.R2_ACCOUNT_ID ?? '').trim() &&
        (process.env.R2_ACCESS_KEY_ID ?? '').trim() &&
        (process.env.R2_SECRET_ACCESS_KEY ?? '').trim() &&
        (process.env.R2_BUCKET_NAME ?? '').trim() &&
        (process.env.R2_PUBLIC_BASE_URL ?? '').trim(),
    );
    const paymentWebhookConfigured = Boolean(
      (process.env.TU_PAYMENT_WEBHOOK_SECRET ?? '').trim() ||
        (process.env.TU_PAYPAL_WEBHOOK_ID ?? '').trim(),
    );
    const liveKitConfigured = Boolean(
      (process.env.LIVEKIT_URL ?? '').trim() &&
        (process.env.LIVEKIT_API_KEY ?? '').trim() &&
        (process.env.LIVEKIT_API_SECRET ?? '').trim(),
    );
    const aiSupportConfigured = Boolean((process.env.GEMINI_API_KEY ?? '').trim());
    const livePaymentsFlag = isLiveFlag('TU_LIVE_PAYMENTS_ENABLED');
    const livePayoutsFlag = isLiveFlag('TU_LIVE_PAYOUTS_ENABLED');
    const livePaymentsEnabled = Boolean(paypal.configured && paymentWebhookConfigured && livePaymentsFlag);
    const livePayoutsEnabled = Boolean(paypal.configured && livePayoutsFlag);

    return {
      ok: true,
      supabaseProject: 'zrrswraouvjceoacrkhw',
      supabaseConfigured,
      supabaseKeySource: cachedVerified?.verified ? cachedVerified.source : supabasePub.source,
      supabaseVerifiedOk: cachedVerified ? cachedVerified.verified : undefined,
      supabaseRejectedSources: cachedVerified?.rejectedSources ?? [],
      supabaseBlockedSecretInAnon: supabasePub.blockedSecretInAnon,
      supabaseBlockedSecretInPublishable: supabasePub.blockedSecretInPublishable,
      supabaseServiceConfigured,
      r2Configured,
      paypalConfigured: paypal.configured,
      paypalEnv: paypal.configured ? paypal.env : 'unconfigured',
      paymentWebhookConfigured,
      livePaymentsFlag,
      livePayoutsFlag,
      livePaymentsEnabled,
      livePayoutsEnabled,
      liveStreamingEnabled: liveKitConfigured,
      aiSupportConfigured,
      missingForPayments: [
        ...(!paypal.configured ? ['PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET'] : []),
        ...(!paymentWebhookConfigured ? ['TU_PAYMENT_WEBHOOK_SECRET (or TU_PAYPAL_WEBHOOK_ID)'] : []),
        ...(!livePaymentsFlag ? ['TU_LIVE_PAYMENTS_ENABLED=true'] : []),
      ],
      missingForPayouts: [
        ...(!paypal.configured ? ['PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET'] : []),
        ...(!livePayoutsFlag ? ['TU_LIVE_PAYOUTS_ENABLED=true'] : []),
      ],
    };
  }

  async function fetchPayPalAccessToken(cfg: ReturnType<typeof getPayPalConfig>): Promise<string> {
    const basicAuth = Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString('base64');
    const tokenRes = await fetch(`${cfg.baseUrl}/v1/oauth2/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    });
    if (!tokenRes.ok) {
      throw new Error(`PayPal authentication failed (HTTP ${tokenRes.status}).`);
    }
    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      throw new Error('PayPal did not return an access token.');
    }
    return tokenJson.access_token;
  }

  function isSafePayPalApprovalUrl(raw: unknown): raw is string {
    if (typeof raw !== 'string' || !raw) return false;
    try {
      const u = new URL(raw);
      if (u.protocol !== 'https:') return false;
      const host = u.hostname.toLowerCase();
      return (
        host === 'www.paypal.com' ||
        host === 'paypal.com' ||
        host === 'www.sandbox.paypal.com' ||
        host === 'sandbox.paypal.com'
      );
    } catch {
      return false;
    }
  }

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'talent-unbound',
      supabaseProject: 'zrrswraouvjceoacrkhw',
      aiSupportConfigured: Boolean((process.env.GEMINI_API_KEY ?? '').trim()),
    });
  });

  // Read-only integration readiness (booleans only — NEVER exposes secrets)
  app.get('/api/integrations/status', (_req: Request, res: Response) => {
    res.json(buildIntegrationStatus());
  });

  // Public verified Supabase Auth config (returns ONLY a non-secret key accepted by zrrswraouvjceoacrkhw)
  app.get('/api/auth/public-config', async (req: Request, res: Response) => {
    const forceRefresh = req.query.refresh === '1';
    const verified = await resolveVerifiedServerPublicSupabaseKey({ forceRefresh });
    if (!verified.verified || !verified.key || looksLikeSecretSupabaseKey(verified.key)) {
      res.status(503).json({
        ok: false,
        projectRef: 'zrrswraouvjceoacrkhw',
        keySource: verified.source,
        rejectedSources: verified.rejectedSources,
        error:
          verified.error ??
          'No valid publishable/anon key verified for project zrrswraouvjceoacrkhw.',
      });
      return;
    }
    res.json({
      ok: true,
      url: 'https://zrrswraouvjceoacrkhw.supabase.co',
      projectRef: 'zrrswraouvjceoacrkhw',
      publishableKey: verified.key,
      keySource: verified.source,
      rejectedSources: verified.rejectedSources,
      warning: verified.warning,
    });
  });

  // Non-printing live Supabase Auth key probe (checks HTTP status against zrrswraouvjceoacrkhw only)
  app.get('/api/integrations/supabase-health', async (req: Request, res: Response) => {
    const forceRefresh = req.query.refresh === '1';
    const verified = await resolveVerifiedServerPublicSupabaseKey({ forceRefresh });
    const httpStatus = verified.verified
      ? 200
      : verified.status >= 400 && verified.status < 600
        ? verified.status
        : verified.status === 0 && !verified.key
          ? 503
          : 502;
    res.status(httpStatus).json({
      ok: verified.verified,
      projectRef: 'zrrswraouvjceoacrkhw',
      keySource: verified.source,
      keyPrefix: verified.keyPrefix,
      keyLength: verified.keyLength,
      hasWhitespace: verified.hasWhitespace,
      blockedSecretInAnon: verified.blockedSecretInAnon,
      blockedSecretInPublishable: verified.blockedSecretInPublishable,
      rejectedSources: verified.rejectedSources,
      status: verified.status,
      warning: verified.warning,
      error: verified.verified ? undefined : verified.error,
    });
  });

  // Authenticated owner-only check for whether one-time bootstrap has already been claimed
  app.get('/api/auth/bootstrap-status', async (req: Request, res: Response) => {
    const authHeader = (req.headers.authorization ?? '').trim();
    if (!authHeader.startsWith('Bearer ') || authHeader.slice(7).trim().length < 20) {
      res.status(401).json({ ok: false, code: 'AUTH_REQUIRED', claimed: false, checked: false });
      return;
    }

    const supabasePub = await resolveVerifiedServerPublicSupabaseKey();
    if (!supabasePub.verified || !supabasePub.key || looksLikeSecretSupabaseKey(supabasePub.key)) {
      res.status(503).json({ ok: false, claimed: false, checked: false });
      return;
    }

    try {
      const userRes = await fetch('https://zrrswraouvjceoacrkhw.supabase.co/auth/v1/user', {
        headers: {
          Authorization: authHeader,
          apikey: supabasePub.key,
        },
      });
      if (!userRes.ok) {
        res.status(401).json({ ok: false, code: 'INVALID_SESSION', claimed: false, checked: false });
        return;
      }
      const userData = (await userRes.json().catch(() => ({}))) as { email?: string };
      const callerEmail = (userData.email ?? '').trim().toLowerCase();
      if (callerEmail !== 'sebastien@grseirefugeesports.org') {
        res.json({ ok: true, isOwnerEmail: false, claimed: true, checked: true });
        return;
      }

      const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
      if (!serviceKey) {
        res.json({ ok: true, isOwnerEmail: true, claimed: false, checked: false });
        return;
      }

      const lockRes = await fetch(
        'https://zrrswraouvjceoacrkhw.supabase.co/rest/v1/tu_super_admin_bootstrap?id=eq.official_owner&select=id',
        {
          headers: {
            apikey: serviceKey,
            Authorization: `Bearer ${serviceKey}`,
          },
        },
      );
      if (!lockRes.ok) {
        res.json({ ok: true, isOwnerEmail: true, claimed: false, checked: false });
        return;
      }
      const rows = (await lockRes.json().catch(() => [])) as Array<{ id?: string }>;
      res.json({
        ok: true,
        isOwnerEmail: true,
        claimed: Array.isArray(rows) && rows.length > 0,
        checked: true,
      });
    } catch {
      res.json({ ok: true, isOwnerEmail: true, claimed: false, checked: false });
    }
  });

  // One-time Official Super Admin bootstrap proxy (avoids preview CORS while NEVER exposing TU_SUPER_ADMIN_BOOTSTRAP_TOKEN)
  app.post('/api/auth/bootstrap-super-admin', async (req: Request, res: Response) => {
    const authHeader = (req.headers.authorization ?? '').trim();
    if (!authHeader.startsWith('Bearer ') || authHeader.slice(7).trim().length < 20) {
      res.status(401).json({
        ok: false,
        code: 'AUTH_REQUIRED',
        error: 'Sign in with your verified Supabase Auth account first.',
      });
      return;
    }

    const rawToken = typeof req.body?.bootstrapToken === 'string' ? req.body.bootstrapToken.trim() : '';
    if (rawToken.length < 24 || rawToken.length > 256) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_BOOTSTRAP_TOKEN',
        error: 'Provide the one-time server bootstrap token (minimum 24 characters).',
      });
      return;
    }

    const supabasePub = await resolveVerifiedServerPublicSupabaseKey();
    if (!supabasePub.verified || !supabasePub.key || looksLikeSecretSupabaseKey(supabasePub.key)) {
      res.status(503).json({
        ok: false,
        code: 'SUPABASE_KEY_MISSING',
        error:
          supabasePub.error ??
          'Server is missing a valid VITE_SUPABASE_PUBLISHABLE_KEY for project zrrswraouvjceoacrkhw.',
      });
      return;
    }

    try {
      const upstream = await fetch(
        'https://zrrswraouvjceoacrkhw.supabase.co/functions/v1/bootstrap-super-admin',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: authHeader,
            apikey: supabasePub.key,
          },
          body: JSON.stringify({ bootstrapToken: rawToken }),
        },
      );
      const data = (await upstream.json().catch(() => ({}))) as Record<string, unknown>;
      res.status(upstream.status).json(data);
    } catch {
      res.status(502).json({
        ok: false,
        code: 'UPSTREAM_UNREACHABLE',
        error: 'Could not reach the deployed bootstrap-super-admin Edge Function.',
      });
    }
  });

  // Canonical server-side TU Coin packs
  app.get('/api/wallet/coin-packs', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      currency: 'USD',
      packs: COIN_PACK_CATALOG,
    });
  });

  // Real PayPal Checkout Order creation (server-side only; zero client price trust)
  app.post('/api/payments/paypal/create-order', async (req: Request, res: Response) => {
    const status = buildIntegrationStatus();
    const paypal = getPayPalConfig();

    if (!paypal.configured) {
      res.status(503).json({
        ok: false,
        code: 'PAYPAL_NOT_CONFIGURED',
        error:
          'PayPal credentials are not configured yet. Add PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET on the server to activate coin purchases.',
        missing: status.missingForPayments,
      });
      return;
    }
    if (!status.livePaymentsEnabled) {
      res.status(503).json({
        ok: false,
        code: 'LIVE_PAYMENTS_DISABLED',
        error: `Live payments are paused until remaining secrets are set: ${status.missingForPayments.join(', ')}.`,
        missing: status.missingForPayments,
      });
      return;
    }

    const packId = typeof req.body?.packId === 'string' ? req.body.packId.trim() : '';
    const pack = COIN_PACK_CATALOG.find((p) => p.id === packId);
    if (!pack) {
      res.status(400).json({ ok: false, error: 'Invalid coin pack selected.' });
      return;
    }

    const rawReturn = typeof req.body?.returnUrl === 'string' ? req.body.returnUrl.trim() : '';
    const appOrigin = (process.env.TU_APP_ALLOWED_ORIGIN ?? process.env.APP_URL ?? 'https://www.grseirefugeesports.org').replace(/\/+$/, '');
    let safeReturn = `${appOrigin}/talent-unbound`;
    try {
      if (rawReturn) {
        const parsed = new URL(rawReturn);
        if (parsed.protocol === 'https:' || parsed.hostname === 'localhost') {
          safeReturn = parsed.toString();
        }
      }
    } catch {
      // keep default return URL
    }

    try {
      const accessToken = await fetchPayPalAccessToken(paypal);
      const orderRes = await fetch(`${paypal.baseUrl}/v2/checkout/orders`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          intent: 'CAPTURE',
          purchase_units: [
            {
              reference_id: pack.id,
              description: `Talent Unbound ${pack.label} (${pack.coins + pack.bonusCoins} TU Coins)`,
              amount: {
                currency_code: 'USD',
                value: pack.priceUsd.toFixed(2),
              },
            },
          ],
          application_context: {
            brand_name: 'TALENT UNBOUND',
            user_action: 'PAY_NOW',
            return_url: safeReturn,
            cancel_url: safeReturn,
          },
        }),
      });

      const orderData = (await orderRes.json()) as {
        id?: string;
        status?: string;
        links?: Array<{ rel?: string; href?: string }>;
        message?: string;
      };
      if (!orderRes.ok || !orderData.id) {
        res.status(502).json({
          ok: false,
          error: orderData.message ?? `PayPal could not create order (HTTP ${orderRes.status}).`,
        });
        return;
      }

      const approvalHref = orderData.links?.find((l) => l.rel === 'approve')?.href;
      const approvalUrl = isSafePayPalApprovalUrl(approvalHref) ? approvalHref : null;

      res.json({
        ok: true,
        orderId: orderData.id,
        status: orderData.status ?? 'CREATED',
        approvalUrl,
        pack,
        env: paypal.env,
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Upstream PayPal order request failed.',
      });
    }
  });

  // Real PayPal Order Capture (verifies COMPLETED status & canonical amount)
  app.post('/api/payments/paypal/capture-order', async (req: Request, res: Response) => {
    const status = buildIntegrationStatus();
    const paypal = getPayPalConfig();

    if (!paypal.configured || !status.livePaymentsEnabled) {
      res.status(503).json({
        ok: false,
        code: 'LIVE_PAYMENTS_DISABLED',
        error: 'PayPal capture requires live payment secrets and TU_LIVE_PAYMENTS_ENABLED=true.',
        missing: status.missingForPayments,
      });
      return;
    }

    const orderId = typeof req.body?.orderId === 'string' ? req.body.orderId.trim() : '';
    if (!/^[A-Z0-9]{8,40}$/i.test(orderId)) {
      res.status(400).json({ ok: false, error: 'Invalid PayPal order ID.' });
      return;
    }

    try {
      const accessToken = await fetchPayPalAccessToken(paypal);
      const capRes = await fetch(`${paypal.baseUrl}/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      });
      const capData = (await capRes.json()) as {
        id?: string;
        status?: string;
        message?: string;
        purchase_units?: Array<{
          reference_id?: string;
          payments?: {
            captures?: Array<{
              id?: string;
              status?: string;
              amount?: { currency_code?: string; value?: string };
            }>;
          };
        }>;
      };

      if (!capRes.ok || capData.status !== 'COMPLETED') {
        res.status(502).json({
          ok: false,
          error: capData.message ?? `PayPal capture did not complete (status: ${capData.status ?? capRes.status}).`,
        });
        return;
      }

      const unit = capData.purchase_units?.[0];
      const capture = unit?.payments?.captures?.[0];
      const pack = COIN_PACK_CATALOG.find((p) => p.id === unit?.reference_id);
      const paidVal = Number(capture?.amount?.value ?? 0);

      if (
        !pack ||
        capture?.status !== 'COMPLETED' ||
        capture?.amount?.currency_code !== 'USD' ||
        Math.abs(paidVal - pack.priceUsd) > 0.001
      ) {
        res.status(400).json({
          ok: false,
          error: 'Captured PayPal payment did not match the canonical coin pack price.',
        });
        return;
      }

      res.json({
        ok: true,
        orderId: capData.id ?? orderId,
        captureId: capture.id ?? null,
        packId: pack.id,
        amountUsd: pack.priceUsd,
        coinsCredited: pack.coins + pack.bonusCoins,
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Upstream PayPal capture failed.',
      });
    }
  });

  // Real PayPal Payout status / initiation gate
  app.post('/api/payments/paypal/request-payout', async (req: Request, res: Response) => {
    const status = buildIntegrationStatus();
    if (!status.livePayoutsEnabled) {
      res.status(503).json({
        ok: false,
        code: 'PAYOUT_PROVIDER_NOT_CONFIGURED',
        error: `Live payouts are paused until remaining secrets are set: ${status.missingForPayouts.join(', ')}.`,
        missing: status.missingForPayouts,
      });
      return;
    }

    const grossAmountUsd = Number(req.body?.grossAmountUsd ?? 0);
    if (!Number.isFinite(grossAmountUsd) || grossAmountUsd < 1 || grossAmountUsd > 10000) {
      res.status(400).json({ ok: false, error: 'Withdrawal amount must be between $1.00 and $10,000.00.' });
      return;
    }
    res.status(202).json({
      ok: true,
      queued: true,
      grossAmountUsd,
      platformFeeUsd: Math.round(grossAmountUsd * 15) / 100,
      netBeforeProviderFeeUsd: Math.round(grossAmountUsd * 85) / 100,
      sla: '3–7 business days',
      message: 'Payout request accepted for server-side admin verification and settlement.',
    });
  });

  // CHAT WITH TU — server-side Gemini Interactions API (never exposes API key to client)
  app.post('/api/support/chat', async (req: Request, res: Response) => {
    const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
    if (!apiKey) {
      res.status(503).json({
        error: 'CHAT_WITH_TU_NOT_CONFIGURED',
        message:
          'AI support is awaiting server GEMINI_API_KEY configuration. Please use CHAT TO HUMAN to reach our support team.',
      });
      return;
    }

    const rawMessage = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!rawMessage) {
      res.status(400).json({ error: 'Message text is required.' });
      return;
    }
    const message = rawMessage.slice(0, 1500);

    // Safe non-sensitive context summary only (never trust or echo secrets)
    const context = req.body?.context;
    let safeContextNote = '';
    if (context && typeof context === 'object') {
      const parts: string[] = [];
      if (typeof context.followersCount === 'number') {
        parts.push(`Caller followers: ${Math.max(0, Math.floor(context.followersCount))}`);
      }
      if (typeof context.periodQualifiedViews === 'number') {
        parts.push(`Current 3-month qualified views: ${Math.max(0, Math.floor(context.periodQualifiedViews))}`);
      }
      if (typeof context.identityStatus === 'string') {
        parts.push(`Identity verification status: ${context.identityStatus.slice(0, 24)}`);
      }
      if (typeof context.partnerStatus === 'string') {
        parts.push(`Partner status: ${context.partnerStatus.slice(0, 24)}`);
      }
      if (parts.length > 0) {
        safeContextNote = `\n\nAccount context (read-only): ${parts.join(' | ')}`;
      }
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: { 'User-Agent': 'aistudio-build' },
        },
      });

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: message + safeContextNote,
        system_instruction: CHAT_WITH_TU_SYSTEM_INSTRUCTION,
        store: false,
      });

      const reply = typeof interaction.output_text === 'string' ? interaction.output_text.trim() : '';
      if (!reply) {
        res.status(502).json({
          error: 'EMPTY_AI_RESPONSE',
          message: 'AI support returned an empty response. Please try again or use CHAT TO HUMAN.',
        });
        return;
      }

      res.json({
        ok: true,
        reply,
        model: 'gemini-helium',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upstream AI request failed.';
      res.status(502).json({
        error: 'AI_UPSTREAM_ERROR',
        message: `CHAT WITH TU is temporarily unavailable: ${msg}`,
      });
    }
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.use((req: Request, res: Response, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Talent Unbound server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
