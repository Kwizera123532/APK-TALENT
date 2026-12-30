import {
  getAdminClient,
  getCorsHeaders,
  jsonResponse,
  sha256ShortHash,
} from '../_shared/security.ts';

const COIN_PACKS: ReadonlyArray<{ id: string; coins: number; priceUsd: number; bonusCoins: number }> = [
  { id: 'pack_100', coins: 100, priceUsd: 1, bonusCoins: 0 },
  { id: 'pack_500', coins: 500, priceUsd: 5, bonusCoins: 0 },
  { id: 'pack_1000', coins: 1000, priceUsd: 10, bonusCoins: 50 },
  { id: 'pack_2500', coins: 2500, priceUsd: 25, bonusCoins: 150 },
  { id: 'pack_5000', coins: 5000, priceUsd: 50, bonusCoins: 400 },
];

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  if (req.method !== 'POST') return jsonResponse(req, 405, { error: 'Method not allowed.' });

  const enabled = (Deno.env.get('TU_LIVE_PAYMENTS_ENABLED') ?? '').trim().toLowerCase() === 'true';
  const clientId = (Deno.env.get('TU_PAYPAL_CLIENT_ID') ?? '').trim();
  const clientSecret = (Deno.env.get('TU_PAYPAL_CLIENT_SECRET') ?? '').trim();
  const webhookId = (Deno.env.get('TU_PAYPAL_WEBHOOK_ID') ?? '').trim();
  const env = (Deno.env.get('TU_PAYPAL_ENV') ?? '').trim().toLowerCase();
  const baseUrl = env === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';

  if (!enabled || !clientId || !clientSecret || !webhookId || env !== 'live') {
    return jsonResponse(req, 503, {
      ok: false,
      code: 'PAYPAL_WEBHOOK_NOT_READY',
      error: 'PayPal webhook verification requires live provider credentials, webhook ID, TU_PAYPAL_ENV=live, and TU_LIVE_PAYMENTS_ENABLED=true.',
    });
  }

  const rawBody = await req.text();
  let event: {
    id?: string;
    event_type?: string;
    resource?: {
      id?: string;
      status?: string;
      supplementary_data?: { related_ids?: { order_id?: string } };
    };
  };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return jsonResponse(req, 400, { error: 'Invalid PayPal webhook JSON.' });
  }
  if (!event.id || !event.event_type) {
    return jsonResponse(req, 400, { error: 'PayPal webhook is missing event ID or event type.' });
  }

  const transmissionId = req.headers.get('paypal-transmission-id') ?? '';
  const transmissionTime = req.headers.get('paypal-transmission-time') ?? '';
  const transmissionSig = req.headers.get('paypal-transmission-sig') ?? '';
  const certUrl = req.headers.get('paypal-cert-url') ?? '';
  const authAlgo = req.headers.get('paypal-auth-algo') ?? '';
  if (!transmissionId || !transmissionTime || !transmissionSig || !certUrl || !authAlgo) {
    return jsonResponse(req, 401, { error: 'Required PayPal signature headers are missing.' });
  }

  try {
    const basic = btoa(`${clientId}:${clientSecret}`);
    const tokenRes = await fetch(`${baseUrl}/v1/oauth2/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    });
    if (!tokenRes.ok) return jsonResponse(req, 502, { error: 'PayPal OAuth verification failed.' });
    const tokenData = await tokenRes.json() as { access_token?: string };
    if (!tokenData.access_token) return jsonResponse(req, 502, { error: 'PayPal access token was not returned.' });

    const verifyRes = await fetch(`${baseUrl}/v1/notifications/verify-webhook-signature`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        auth_algo: authAlgo,
        cert_url: certUrl,
        transmission_id: transmissionId,
        transmission_sig: transmissionSig,
        transmission_time: transmissionTime,
        webhook_id: webhookId,
        webhook_event: event,
      }),
    });
    if (!verifyRes.ok) return jsonResponse(req, 502, { error: 'PayPal signature verification request failed.' });
    const verifyData = await verifyRes.json() as { verification_status?: string };
    if (verifyData.verification_status !== 'SUCCESS') {
      return jsonResponse(req, 401, { error: 'PayPal webhook signature is invalid.' });
    }

    const admin = getAdminClient();
    let credited: { duplicate?: boolean; balance_coins?: number; coins_credited?: number } | null = null;

    if (event.event_type === 'PAYMENT.CAPTURE.COMPLETED') {
      const orderId = String(event.resource?.supplementary_data?.related_ids?.order_id ?? '');
      const captureId = String(event.resource?.id ?? '');
      if (!/^[A-Z0-9]{8,40}$/i.test(orderId) || captureId.length < 5) {
        return jsonResponse(req, 400, { error: 'PayPal capture event has invalid order or capture identifiers.' });
      }

      const orderRes = await fetch(`${baseUrl}/v2/checkout/orders/${encodeURIComponent(orderId)}`, {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      if (!orderRes.ok) return jsonResponse(req, 502, { error: 'Could not verify the captured PayPal order.' });
      const order = await orderRes.json() as {
        status?: string;
        purchase_units?: Array<{
          reference_id?: string;
          custom_id?: string;
          payments?: { captures?: Array<{ id?: string; status?: string; amount?: { currency_code?: string; value?: string } }> };
        }>;
      };
      const unit = order.purchase_units?.[0];
      const capture = unit?.payments?.captures?.find((item) => item.id === captureId);
      const pack = COIN_PACKS.find((item) => item.id === unit?.reference_id);
      const paid = Number(capture?.amount?.value ?? 0);
      if (
        order.status !== 'COMPLETED' ||
        !unit?.custom_id ||
        !capture ||
        capture.status !== 'COMPLETED' ||
        capture.amount?.currency_code !== 'USD' ||
        !pack ||
        Math.abs(paid - pack.priceUsd) > 0.001
      ) {
        return jsonResponse(req, 400, { error: 'PayPal capture did not match the verified Talent Unbound coin pack.' });
      }

      const totalCoins = pack.coins + pack.bonusCoins;
      const { data, error } = await admin.rpc('tu_credit_paypal_coin_purchase', {
        p_user_id: unit.custom_id,
        p_order_id: orderId,
        p_capture_id: captureId,
        p_amount_minor: Math.round(pack.priceUsd * 100),
        p_pack_id: pack.id,
        p_coins: totalCoins,
      });
      if (error || !data?.ok) {
        console.error('PayPal webhook wallet credit failed:', error?.message ?? 'no confirmation');
        return jsonResponse(req, 500, { error: 'Verified PayPal payment could not be credited yet; PayPal may retry this event.' });
      }
      credited = data;
    }

    const payloadHash = await sha256ShortHash(rawBody);
    const { error: eventError } = await admin.from('tu_webhook_events').insert({
      event_id: event.id,
      provider: 'paypal',
      event_type: event.event_type,
      signature_verified: true,
      payload_hash: payloadHash,
    });
    if (eventError && eventError.code !== '23505') {
      return jsonResponse(req, 500, { error: 'Verified PayPal event could not be recorded.' });
    }

    return jsonResponse(req, 200, {
      ok: true,
      duplicate: eventError?.code === '23505' || Boolean(credited?.duplicate),
      eventId: event.id,
      eventType: event.event_type,
      coinsCredited: credited?.duplicate ? 0 : Number(credited?.coins_credited ?? 0),
    });
  } catch (err) {
    console.error('PayPal webhook error:', err instanceof Error ? err.message : 'unknown');
    return jsonResponse(req, 500, { error: 'PayPal webhook processing failed.' });
  }
});