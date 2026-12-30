import {
  getAdminClient,
  getCorsHeaders,
  getUserRoleState,
  jsonResponse,
  verifyAuthenticatedUser,
} from '../_shared/security.ts';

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

function isSafePayPalApprovalUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string' || !raw) return false;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    return (
      h === 'www.paypal.com' ||
      h === 'paypal.com' ||
      h === 'www.sandbox.paypal.com' ||
      h === 'sandbox.paypal.com'
    );
  } catch {
    return false;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return jsonResponse(req, 405, { error: 'Method not allowed. Use POST.' });
  }

  let admin;
  try {
    admin = getAdminClient();
  } catch {
    return jsonResponse(req, 500, { error: 'Server Supabase configuration is unavailable.' });
  }

  const user = await verifyAuthenticatedUser(req, admin);
  if (!user) {
    return jsonResponse(req, 401, { error: 'Authentication required to purchase TU Coins.' });
  }

  const roleState = await getUserRoleState(admin, user.userId);
  if (roleState.suspended) {
    return jsonResponse(req, 403, { error: 'Your account is suspended from making purchases.' });
  }

  const clientId = (Deno.env.get('TU_PAYPAL_CLIENT_ID') ?? Deno.env.get('PAYPAL_CLIENT_ID') ?? '').trim();
  const clientSecret = (Deno.env.get('TU_PAYPAL_CLIENT_SECRET') ?? Deno.env.get('PAYPAL_CLIENT_SECRET') ?? '').trim();
  const webhookId = (Deno.env.get('TU_PAYPAL_WEBHOOK_ID') ?? Deno.env.get('PAYPAL_WEBHOOK_ID') ?? '').trim();
  const liveEnabled = (Deno.env.get('TU_LIVE_PAYMENTS_ENABLED') ?? 'false').toLowerCase() === 'true';
  const rawEnv = (Deno.env.get('TU_PAYPAL_ENV') ?? 'sandbox').trim().toLowerCase();
  const paypalBase = rawEnv === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';

  if (!clientId || !clientSecret || !webhookId || !liveEnabled || paypalEnv !== 'live') {
    return jsonResponse(req, 503, {
      ok: false,
      code: 'PAYPAL_NOT_READY',
      error:
        'Live PayPal payments are paused until TU_PAYPAL_CLIENT_ID, TU_PAYPAL_CLIENT_SECRET, TU_PAYPAL_WEBHOOK_ID, and TU_LIVE_PAYMENTS_ENABLED=true are configured in Supabase secrets.',
    });
  }

  let body: { packId?: string; returnUrl?: string; billingChannel?: string } = {};
  try {
    body = (await req.json()) as { packId?: string; returnUrl?: string; billingChannel?: string };
  } catch {
    return jsonResponse(req, 400, { error: 'Invalid JSON request body.' });
  }

  const billingChannel = String(body.billingChannel ?? 'web').trim().toLowerCase();
  if (billingChannel === 'google_play' || billingChannel === 'app_store' || billingChannel === 'android_play') {
    return jsonResponse(req, 403, {
      ok: false,
      code: 'STORE_BILLING_REQUIRED',
      error: 'Digital TU Coin purchases inside mobile store builds must use Google Play / App Store Billing.',
    });
  }

  const pack = COIN_PACK_CATALOG.find((p) => p.id === String(body.packId ?? '').trim());
  if (!pack) {
    return jsonResponse(req, 400, { error: 'Invalid coin pack selected.' });
  }

  const appUrl = (Deno.env.get('TU_APP_URL') ?? 'https://www.grseirefugeesports.org/talent-unbound').trim();
  let returnUrl = appUrl;
  try {
    if (body.returnUrl) {
      const parsed = new URL(body.returnUrl);
      if (parsed.protocol === 'https:') returnUrl = parsed.toString();
    }
  } catch {
    // fallback to appUrl
  }

  try {
    const basic = btoa(`${clientId}:${clientSecret}`);
    const tokenRes = await fetch(`${paypalBase}/v1/oauth2/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    });
    if (!tokenRes.ok) {
      return jsonResponse(req, 502, { error: `PayPal OAuth failed (HTTP ${tokenRes.status}).` });
    }
    const { access_token: accessToken } = (await tokenRes.json()) as { access_token?: string };
    if (!accessToken) {
      return jsonResponse(req, 502, { error: 'PayPal did not return an access token.' });
    }

    const orderRes = await fetch(`${paypalBase}/v2/checkout/orders`, {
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
            custom_id: user.userId,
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
          return_url: returnUrl,
          cancel_url: returnUrl,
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
      return jsonResponse(req, 502, {
        error: orderData.message ?? `PayPal could not create order (HTTP ${orderRes.status}).`,
      });
    }

    const approveHref = orderData.links?.find((l) => l.rel === 'approve')?.href;
    return jsonResponse(req, 200, {
      ok: true,
      orderId: orderData.id,
      status: orderData.status ?? 'CREATED',
      approvalUrl: isSafePayPalApprovalUrl(approveHref) ? approveHref : null,
      pack,
      env: rawEnv === 'live' ? 'live' : 'sandbox',
    });
  } catch (err) {
    console.error('paypal-create-order error:', err instanceof Error ? err.message : 'unknown');
    return jsonResponse(req, 502, { error: 'Failed contacting PayPal.' });
  }
});
