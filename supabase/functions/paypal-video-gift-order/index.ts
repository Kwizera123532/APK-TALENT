import {
  getAdminClient,
  getCorsHeaders,
  getUserRoleState,
  jsonResponse,
  verifyAuthenticatedUser,
} from '../_shared/security.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PLATFORM_FEE_RATE = 0.15;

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

  // Store-specific billing compliance guard (never bypass Google Play Billing rules)
  const channel = (req.headers.get('x-tu-distribution-channel') ?? 'web').trim().toLowerCase();
  if (channel === 'google_play') {
    return jsonResponse(req, 403, {
      ok: false,
      code: 'STORE_BILLING_REQUIRED',
      error:
        'Digital video gifts on Google Play builds must be purchased through Google Play Billing rather than external PayPal checkout.',
    });
  }

  const allowedChannel =
    channel === 'android_direct' || channel === 'ios_appstore' ? channel : 'web';

  let admin;
  try {
    admin = getAdminClient();
  } catch {
    return jsonResponse(req, 500, { error: 'Server Supabase configuration is unavailable.' });
  }

  const user = await verifyAuthenticatedUser(req, admin);
  if (!user) {
    return jsonResponse(req, 401, { error: 'Authentication required to send a video gift.' });
  }

  const senderRole = await getUserRoleState(admin, user.userId);
  if (senderRole.suspended) {
    return jsonResponse(req, 403, { error: 'Your account is suspended from sending gifts.' });
  }

  let body: {
    postId?: string;
    recipientId?: string;
    giftId?: string;
    returnUrl?: string;
    idempotencyKey?: string;
  } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return jsonResponse(req, 400, { error: 'Invalid JSON request body.' });
  }

  const postId = String(body.postId ?? '').trim().slice(0, 128);
  const recipientId = String(body.recipientId ?? '').trim();
  const giftId = String(body.giftId ?? '').trim().slice(0, 80);

  if (!postId || !giftId || !UUID_RE.test(recipientId)) {
    return jsonResponse(req, 400, {
      error: 'Valid postId, recipientId (UUID), and giftId are required.',
    });
  }

  if (recipientId === user.userId) {
    return jsonResponse(req, 400, {
      ok: false,
      code: 'SELF_GIFT_FORBIDDEN',
      error: 'You cannot send a paid gift to your own video.',
    });
  }

  const clientId = (Deno.env.get('TU_PAYPAL_CLIENT_ID') ?? Deno.env.get('PAYPAL_CLIENT_ID') ?? '').trim();
  const clientSecret = (Deno.env.get('TU_PAYPAL_CLIENT_SECRET') ?? Deno.env.get('PAYPAL_CLIENT_SECRET') ?? '').trim();
  const webhookId = (Deno.env.get('TU_PAYPAL_WEBHOOK_ID') ?? '').trim();
  const liveEnabled = (Deno.env.get('TU_LIVE_PAYMENTS_ENABLED') ?? 'false').toLowerCase() === 'true';
  const rawEnv = (Deno.env.get('TU_PAYPAL_ENV') ?? Deno.env.get('PAYPAL_ENV') ?? 'sandbox').trim().toLowerCase();
  const paypalBase = rawEnv === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';

  if (!clientId || !clientSecret || !webhookId || !liveEnabled) {
    return jsonResponse(req, 503, {
      ok: false,
      code: 'PAYPAL_NOT_READY',
      error:
        'Live PayPal video gift payments are paused until TU_PAYPAL_CLIENT_ID, TU_PAYPAL_CLIENT_SECRET, TU_PAYPAL_WEBHOOK_ID, and TU_LIVE_PAYMENTS_ENABLED=true are configured in Supabase secrets.',
    });
  }

  // Authoritative gift catalog lookup — NEVER trust client-submitted prices or currency
  const { data: catalogItem, error: catalogErr } = await admin
    .from('tu_gift_catalog')
    .select('id, name, price_cents, currency, active')
    .eq('id', giftId)
    .maybeSingle();

  if (catalogErr || !catalogItem || !catalogItem.active) {
    return jsonResponse(req, 400, {
      ok: false,
      code: 'INVALID_GIFT',
      error: 'Selected gift is unavailable or inactive.',
    });
  }

  // Authoritative recipient eligibility check (1,000 genuine followers in DB)
  const { data: eligRows, error: eligErr } = await admin.rpc('tu_recompute_gift_eligibility', {
    p_user_id: recipientId,
    p_reason: 'gift_order_precheck',
  });
  const elig = Array.isArray(eligRows) ? eligRows[0] : null;
  if (eligErr || !elig || !elig.eligible) {
    return jsonResponse(req, 403, {
      ok: false,
      code: 'CREATOR_NOT_ELIGIBLE',
      followersCount: elig?.authoritative_followers ?? 0,
      threshold: 1000,
      error: 'This creator has not reached the authoritative 1,000-follower Video Gifts threshold yet.',
    });
  }

  const grossCents = Number(catalogItem.price_cents);
  const currency = String(catalogItem.currency || 'USD').toUpperCase();
  const platformFeeCents = Math.round(grossCents * PLATFORM_FEE_RATE);
  const preliminaryNetCents = Math.max(0, grossCents - platformFeeCents);
  const amountValue = (grossCents / 100).toFixed(2);

  const clientIdem = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim().slice(0, 96) : '';
  const idempotencyKey = clientIdem
    ? `vgift:${user.userId}:${clientIdem}`
    : `vgift:${user.userId}:${postId}:${giftId}:${crypto.randomUUID()}`;

  const appUrl = (Deno.env.get('TU_APP_URL') ?? 'https://www.grseirefugeesports.org/talent-unbound').trim();
  let returnUrl = appUrl;
  try {
    if (body.returnUrl) {
      const parsed = new URL(body.returnUrl);
      if (parsed.protocol === 'https:') returnUrl = parsed.toString();
    }
  } catch {
    // keep default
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
        'PayPal-Request-Id': idempotencyKey,
      },
      body: JSON.stringify({
        intent: 'CAPTURE',
        purchase_units: [
          {
            reference_id: `gift_${catalogItem.id}`,
            custom_id: `${user.userId}:${recipientId}`,
            description: `TALENT UNBOUND Video Gift: ${catalogItem.name}`,
            amount: {
              currency_code: currency,
              value: amountValue,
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
        error: orderData.message ?? `PayPal could not create gift order (HTTP ${orderRes.status}).`,
      });
    }

    const { error: insertErr } = await admin.from('tu_video_gifts').insert({
      post_id: postId,
      sender_id: user.userId,
      recipient_id: recipientId,
      gift_id: catalogItem.id,
      gift_name: catalogItem.name,
      gross_cents: grossCents,
      provider_fee_cents: 0,
      platform_fee_cents: platformFeeCents,
      creator_net_cents: preliminaryNetCents,
      currency,
      payment_provider: 'paypal',
      billing_channel: allowedChannel,
      provider_order_id: orderData.id,
      idempotency_key: idempotencyKey,
      status: 'PENDING',
    });

    if (insertErr) {
      console.error('Failed recording pending gift order:', insertErr.message);
      return jsonResponse(req, 500, { error: 'Could not record pending gift transaction.' });
    }

    const approveHref = orderData.links?.find((l) => l.rel === 'approve')?.href;
    return jsonResponse(req, 200, {
      ok: true,
      orderId: orderData.id,
      status: orderData.status ?? 'CREATED',
      approvalUrl: isSafePayPalApprovalUrl(approveHref) ? approveHref : null,
      grossCents,
      platformFeeCents,
      estimatedCreatorNetBeforeProviderFeeCents: preliminaryNetCents,
      currency,
      env: rawEnv === 'live' ? 'live' : 'sandbox',
    });
  } catch (err) {
    console.error('paypal-video-gift-order error:', err instanceof Error ? err.message : 'unknown');
    return jsonResponse(req, 502, { error: 'Failed contacting PayPal.' });
  }
});
