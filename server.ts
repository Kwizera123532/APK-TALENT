import express, { type Request, type Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === 'production';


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

  // Select the first NON-EMPTY configured value. Nullish coalescing alone is
  // unsafe here because an empty higher-priority variable blocks valid fallback.
  function firstNonEmptyEnv(...names: string[]): string {
    for (const name of names) {
      const value = (process.env[name] ?? '').trim();
      if (value) return value;
    }
    return '';
  }

  function buildIntegrationStatus() {
    const paypal = getPayPalConfig();
    const supabaseConfigured = Boolean(
      firstNonEmptyEnv(
        'VITE_SUPABASE_PUBLISHABLE_KEY',
        'VITE_SUPABASE_ANON_KEY',
        'SUPABASE_PUBLISHABLE_KEY',
        'SUPABASE_ANON_KEY',
      ),
    );
    const supabaseServiceConfigured = Boolean((process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim());
    const r2Configured = Boolean(
      (process.env.CLOUDFLARE_ACCOUNT_ID ?? '').trim() &&
        (process.env.R2_ACCESS_KEY_ID ?? '').trim() &&
        (process.env.R2_SECRET_ACCESS_KEY ?? '').trim() &&
        (process.env.R2_BUCKET_NAME ?? '').trim() &&
        (process.env.R2_ENDPOINT ?? '').trim(),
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
    const emailConfigured = Boolean((process.env.RESEND_API_KEY ?? '').trim());
    const livePaymentsFlag = isLiveFlag('TU_LIVE_PAYMENTS_ENABLED');
    const livePayoutsFlag = isLiveFlag('TU_LIVE_PAYOUTS_ENABLED');
    const livePaymentsEnabled = Boolean(
      paypal.configured &&
        paymentWebhookConfigured &&
        livePaymentsFlag &&
        paypal.env === 'live',
    );

    return {
      ok: true,
      supabaseProject: 'zrrswraouvjceoacrkhw',
      supabaseConfigured,
      supabaseServiceConfigured,
      r2Configured,
      paypalConfigured: paypal.configured,
      paypalEnv: paypal.configured ? paypal.env : 'unconfigured',
      paymentWebhookConfigured,
      livePaymentsFlag,
      livePayoutsFlag,
      livePaymentsEnabled,
      livePayoutsEnabled: false,
      liveStreamingProviderConfigured: liveKitConfigured,
      liveStreamingEnabled: false,
      missingForLiveStreaming: liveKitConfigured
        ? ['LIVEKIT_PUBLISHER_NOT_DEPLOYED']
        : ['LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET'],
      aiSupportConfigured,
      emailConfigured,
      missingForPayments: [
        ...(!paypal.configured ? ['TU_PAYPAL_CLIENT_ID', 'TU_PAYPAL_CLIENT_SECRET'] : []),
        ...(!paymentWebhookConfigured ? ['TU_PAYMENT_WEBHOOK_SECRET (or TU_PAYPAL_WEBHOOK_ID)'] : []),
        ...(!livePaymentsFlag ? ['TU_LIVE_PAYMENTS_ENABLED=true'] : []),
        ...(paypal.env !== 'live' ? ['TU_PAYPAL_ENV=live'] : []),
      ],
      missingForPayouts: [
        ...(!paypal.configured ? ['TU_PAYPAL_CLIENT_ID', 'TU_PAYPAL_CLIENT_SECRET'] : []),
        ...(!livePayoutsFlag ? ['TU_LIVE_PAYOUTS_ENABLED=true'] : []),
        'PAYOUT_SETTLEMENT_BACKEND_NOT_DEPLOYED',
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

  // Public Supabase client config for hosts that inject VITE_SUPABASE_PUBLISHABLE_KEY at runtime.
  // Strictly rejects service_role / sb_secret_ keys and any non-dedicated project URL.
  app.get('/api/config/public', (_req: Request, res: Response) => {
    const rawUrl = (process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL ?? '').trim() ||
      'https://zrrswraouvjceoacrkhw.supabase.co';
    let isolated = false;
    try {
      const parsed = new URL(rawUrl);
      isolated = parsed.protocol === 'https:' && parsed.hostname === 'zrrswraouvjceoacrkhw.supabase.co';
    } catch {
      isolated = false;
    }

    const candidateKey = firstNonEmptyEnv(
      'VITE_SUPABASE_PUBLISHABLE_KEY',
      'VITE_SUPABASE_ANON_KEY',
      'SUPABASE_PUBLISHABLE_KEY',
      'SUPABASE_ANON_KEY',
    );

    let isPrivileged = false;
    if (/^sb_secret_/i.test(candidateKey)) {
      isPrivileged = true;
    } else if (candidateKey.split('.').length === 3) {
      try {
        const b64 = candidateKey.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
        const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
        const payload = JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as { role?: string };
        isPrivileged = payload.role === 'service_role';
      } catch {
        isPrivileged = true;
      }
    }

    if (!isolated || !candidateKey || candidateKey.length <= 10 || isPrivileged) {
      res.json({
        ok: true,
        configured: false,
        supabaseProject: 'zrrswraouvjceoacrkhw',
        supabaseUrl: 'https://zrrswraouvjceoacrkhw.supabase.co',
        supabasePublishableKey: null,
      });
      return;
    }

    res.json({
      ok: true,
      configured: true,
      supabaseProject: 'zrrswraouvjceoacrkhw',
      supabaseUrl: rawUrl,
      supabasePublishableKey: candidateKey,
    });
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
  // PayPal order creation is available only through the authenticated Supabase Edge Function.
  app.post('/api/payments/paypal/create-order', (_req: Request, res: Response) => {
    res.status(410).json({
      ok: false,
      code: 'USE_AUTHENTICATED_EDGE_FUNCTION',
      error: 'Use the authenticated PayPal checkout flow in the Talent Unbound app.',
    });
  });

  // PayPal capture is available only through the authenticated Supabase Edge Function.
  app.post('/api/payments/paypal/capture-order', (_req: Request, res: Response) => {
    res.status(410).json({
      ok: false,
      code: 'USE_AUTHENTICATED_EDGE_FUNCTION',
      error: 'Use the authenticated PayPal capture flow in the Talent Unbound app.',
    });
  });

  // Payout settlement is intentionally disabled until a verified provider settlement workflow is deployed.
  app.post('/api/payments/paypal/request-payout', (_req: Request, res: Response) => {
    res.status(503).json({
      ok: false,
      code: 'PAYOUT_BACKEND_NOT_DEPLOYED',
      error: 'Creator payouts are paused. No withdrawal request or charge has been created.',
    });
  });

  // Never let unknown /api/* paths fall through to the SPA HTML shell.
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({
      ok: false,
      error: 'API route not found.',
    });
  });

  const OFFICIAL_SHARE_BASE_URL = 'https://www.grseirefugeesports.org/talent-unbound';
  const SUPABASE_SHARE_FN_URL =
    'https://zrrswraouvjceoacrkhw.supabase.co/functions/v1/tu-video-share';
  const SAFE_SHARE_VIDEO_ID_RE = /^[a-zA-Z0-9_-]{3,80}$/;

  function escapeHtmlMeta(raw: string): string {
    return String(raw ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function injectOpenGraphTags(
    html: string,
    meta: {
      title: string;
      description: string;
      image: string;
      url: string;
      type: 'video.other' | 'website';
      noindex?: boolean;
    },
  ): string {
    const t = escapeHtmlMeta(meta.title);
    const d = escapeHtmlMeta(meta.description);
    const img = escapeHtmlMeta(meta.image);
    const u = escapeHtmlMeta(meta.url);
    const ogType = escapeHtmlMeta(meta.type);
    const robotsTag = meta.noindex ? '\n    <meta name="robots" content="noindex, nofollow" />' : '';
    const block = [
      `<title>${t}</title>`,
      `<meta name="description" content="${d}" />`,
      `<meta property="og:title" content="${t}" />`,
      `<meta property="og:description" content="${d}" />`,
      `<meta property="og:image" content="${img}" />`,
      `<meta property="og:url" content="${u}" />`,
      `<meta property="og:type" content="${ogType}" />`,
      `<meta name="twitter:card" content="summary_large_image" />`,
      `<meta name="twitter:title" content="${t}" />`,
      `<meta name="twitter:description" content="${d}" />`,
      `<meta name="twitter:image" content="${img}" />`,
      `<link rel="canonical" href="${u}" />`,
    ].join('\n    ') + robotsTag;

    const stripped = html
      .replace(/<title>[\s\S]*?<\/title>/i, '')
      .replace(/<meta[^>]+(?:name|property)=["'](?:description|og:title|og:description|og:image|og:url|og:type|twitter:card|twitter:title|twitter:description|twitter:image)["'][^>]*>/gi, '');

    return stripped.replace('</head>', `    ${block}\n  </head>`);
  }

  async function resolveVideoOgMetadata(videoId: string): Promise<{
    httpStatus: number;
    meta: {
      title: string;
      description: string;
      image: string;
      url: string;
      type: 'video.other' | 'website';
      noindex?: boolean;
    };
  }> {
    const shareUrl = `${OFFICIAL_SHARE_BASE_URL}/video/${encodeURIComponent(videoId)}`;
    const fallbackImage = `${OFFICIAL_SHARE_BASE_URL}/pwa-512x512.png`;
    if (!SAFE_SHARE_VIDEO_ID_RE.test(videoId) || videoId.includes('..')) {
      return {
        httpStatus: 404,
        meta: {
          title: 'Video Not Found | Talent Unbound',
          description: 'This video link is invalid or unavailable on Talent Unbound.',
          image: fallbackImage,
          url: OFFICIAL_SHARE_BASE_URL,
          type: 'website',
          noindex: true,
        },
      };
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const upstream = await fetch(
        `${SUPABASE_SHARE_FN_URL}?videoId=${encodeURIComponent(videoId)}&format=json`,
        { signal: controller.signal, headers: { Accept: 'application/json' } },
      );
      clearTimeout(timer);

      if (upstream.status === 403 || upstream.status === 404) {
        return {
          httpStatus: upstream.status,
          meta: {
            title: 'Video Unavailable | Talent Unbound',
            description: 'This video is private, deleted, or unavailable on Talent Unbound.',
            image: fallbackImage,
            url: shareUrl,
            type: 'website',
            noindex: true,
          },
        };
      }
      if (upstream.ok) {
        const data = (await upstream.json()) as {
          ok?: boolean;
          og?: { title?: string; description?: string; imageUrl?: string; url?: string };
        };
        if (data?.ok && data.og) {
          const safeImg =
            typeof data.og.imageUrl === 'string' && /^https:\/\//i.test(data.og.imageUrl)
              ? data.og.imageUrl
              : fallbackImage;
          return {
            httpStatus: 200,
            meta: {
              title: String(data.og.title || 'Talent Unbound').slice(0, 120),
              description: String(data.og.description || 'Watch on Talent Unbound.').slice(0, 180),
              image: safeImg,
              url: shareUrl,
              type: 'video.other',
            },
          };
        }
      }
    } catch {
      // Upstream timeout or Edge Function not deployed yet: serve clean default OG tags
    }

    return {
      httpStatus: 200,
      meta: {
        title: 'Watch on Talent Unbound',
        description: 'Discover short-form videos, creators, and LIVE shows on Talent Unbound.',
        image: fallbackImage,
        url: shareUrl,
        type: 'video.other',
      },
    };
  }

  const fs = await import('node:fs/promises');

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    app.get(['/video/:videoId', '/talent-unbound/video/:videoId'], async (req: Request, res: Response) => {
      const videoId = String(req.params.videoId ?? '').trim();
      const { httpStatus, meta } = await resolveVideoOgMetadata(videoId);
      const rawHtml = await fs.readFile(path.resolve(__dirname, 'index.html'), 'utf-8');
      const transformed = await vite.transformIndexHtml(req.originalUrl, injectOpenGraphTags(rawHtml, meta));
      res.status(httpStatus).set({ 'Content-Type': 'text/html; charset=utf-8' }).send(transformed);
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    const distHtml = await fs.readFile(path.join(distPath, 'index.html'), 'utf-8');

    app.get(['/video/:videoId', '/talent-unbound/video/:videoId'], async (req: Request, res: Response) => {
      const videoId = String(req.params.videoId ?? '').trim();
      const { httpStatus, meta } = await resolveVideoOgMetadata(videoId);
      res
        .status(httpStatus)
        .set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=120' })
        .send(injectOpenGraphTags(distHtml, meta));
    });

    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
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
