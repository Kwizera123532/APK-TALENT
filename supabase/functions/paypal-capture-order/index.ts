import {
  getAdminClient,
  getCorsHeaders,
  jsonResponse,
  verifyAuthenticatedUser,
} from '../_shared/security.ts';

const COIN_PACK_CATALOG: ReadonlyArray<{
  id: string;
  coins: number;
  priceUsd: number;
  bonusCoins: number;
}> = [
  { id: 'pack_100', coins: 100, priceUsd: 1.0, bonusCoins: 0 },
  { id: 'pack_500', coins: 500, priceUsd: 5.0, bonusCoins: 0 },
  { id: 'pack_1000', coins: 1000, priceUsd: 10.0, bonusCoins: 50 },
  { id: 'pack_2500', coins: 2500, priceUsd: 25.0, bonusCoins: 150 },
  { id: 'pack_5000', coins: 5000, priceUsd: 50.0, bonusCoins: 400 },
];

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
    return jsonResponse(req, 401, { error: 'Authentication required.' });
  }

  const clientId = (Deno.env.get('TU_PAYPAL_CLIENT_ID') ?? Deno.env.get('PAYPAL_CLIENT_ID') ?? '').trim();
  const clientSecret = (Deno.env.get('TU_PAYPAL_CLIENT_SECRET') ?? Deno.env.get('PAYPAL_CLIENT_SECRET') ?? '').trim();
  const webhookId = (Deno.env.get('TU_PAYPAL_WEBHOOK_ID') ?? '').trim();
  const liveEnabled = (Deno.env.get('TU_LIVE_PAYMENTS_ENABLED') ?? 'false').toLowerCase() === 'true';
  const rawEnv = (Deno.env.get('TU_PAYPAL_ENV') ?? 'sandbox').trim().toLowerCase();
  const paypalBase = rawEnv === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';

  if (!clientId || !clientSecret || !webhookId || !liveEnabled || paypalEnv !== 'live') {
    return jsonResponse(req, 503, {
      ok: false,
      code: 'PAYPAL_NOT_READY',
      error: 'Live PayPal credentials, webhook ID, TU_PAYPAL_ENV=live, and TU_LIVE_PAYMENTS_ENABLED=true are required.',
    });
  }

  let body: { orderId?: string } = {};
  try {
    body = (await req.json()) as { orderId?: string };
  } catch {
    return jsonResponse(req, 400, { error: 'Invalid JSON request body.' });
  }

  const orderId = String(body.orderId ?? '').trim();
  if (!/^[A-Z0-9]{8,40}$/i.test(orderId)) {
    return jsonResponse(req, 400, { error: 'Invalid PayPal order ID.' });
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

    const capRes = await fetch(
      `${paypalBase}/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      },
    );
    const capData = (await capRes.json()) as {
      id?: string;
      status?: string;
      message?: string;
      purchase_units?: Array<{
        reference_id?: string;
        custom_id?: string;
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
      return jsonResponse(req, 502, {
        error: capData.message ?? `PayPal capture did not complete (${capData.status ?? capRes.status}).`,
      });
    }

    const unit = capData.purchase_units?.[0];
    if (unit?.custom_id !== user.userId) {
      return jsonResponse(req, 403, { error: 'This PayPal order belongs to a different account.' });
    }

    const capture = unit?.payments?.captures?.[0];
    const pack = COIN_PACK_CATALOG.find((p) => p.id === unit?.reference_id);
    const paidUsd = Number(capture?.amount?.value ?? 0);

    if (
      !pack ||
      capture?.status !== 'COMPLETED' ||
      capture?.amount?.currency_code !== 'USD' ||
      Math.abs(paidUsd - pack.priceUsd) > 0.001
    ) {
      return jsonResponse(req, 400, {
        error: 'Captured PayPal payment did not match the canonical coin pack price.',
      });
    }

    if (!capture?.id) {
      return jsonResponse(req, 400, { error: 'PayPal did not return a verified capture ID.' });
    }

    const totalCoins = pack.coins + pack.bonusCoins;
    const { data: credit, error: creditError } = await admin.rpc('tu_credit_paypal_coin_purchase', {
      p_user_id: user.userId,
      p_order_id: orderId,
      p_capture_id: capture.id,
      p_amount_minor: Math.round(pack.priceUsd * 100),
      p_pack_id: pack.id,
      p_coins: totalCoins,
    });

    if (creditError || !credit?.ok) {
      console.error('Atomic PayPal wallet credit failed:', creditError?.message ?? 'no confirmation');
      return jsonResponse(req, 500, {
        error: 'PayPal captured the payment, but the wallet credit could not be confirmed. Contact support with your PayPal receipt.',
      });
    }

    return jsonResponse(req, 200, {
      ok: true,
      duplicate: Boolean(credit.duplicate),
      orderId,
      captureId: capture.id,
      packId: pack.id,
      amountUsd: pack.priceUsd,
      coinsCredited: credit.duplicate ? 0 : totalCoins,
      balanceCoins: Number(credit.balance_coins ?? 0),
    });
  } catch (err) {
    console.error('paypal-capture-order error:', err instanceof Error ? err.message : 'unknown');
    return jsonResponse(req, 502, { error: 'Failed capturing PayPal order.' });
  }
});
