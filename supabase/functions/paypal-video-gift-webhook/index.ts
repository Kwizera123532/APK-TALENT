import {
  getAdminClient,
  getCorsHeaders,
  jsonResponse,
  sha256ShortHash,
} from '../_shared/security.ts';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return jsonResponse(req, 405, { error: 'Method not allowed.' });
  }

  const clientId = (Deno.env.get('TU_PAYPAL_CLIENT_ID') ?? Deno.env.get('PAYPAL_CLIENT_ID') ?? '').trim();
  const clientSecret = (Deno.env.get('TU_PAYPAL_CLIENT_SECRET') ?? Deno.env.get('PAYPAL_CLIENT_SECRET') ?? '').trim();
  const webhookId = (Deno.env.get('TU_PAYPAL_WEBHOOK_ID') ?? '').trim();
  const liveEnabled = (Deno.env.get('TU_LIVE_PAYMENTS_ENABLED') ?? 'false').toLowerCase() === 'true';
  const rawEnv = (Deno.env.get('TU_PAYPAL_ENV') ?? Deno.env.get('PAYPAL_ENV') ?? 'sandbox').trim().toLowerCase();
  const paypalBase = rawEnv === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';

  // Fail closed when PayPal webhook verification cannot be performed
  if (!liveEnabled || !clientId || !clientSecret || !webhookId) {
    return jsonResponse(req, 503, {
      ok: false,
      code: 'PAYPAL_WEBHOOK_NOT_CONFIGURED',
      error: 'PayPal webhook verification requires TU_PAYPAL_CLIENT_ID, TU_PAYPAL_CLIENT_SECRET, TU_PAYPAL_WEBHOOK_ID, and TU_LIVE_PAYMENTS_ENABLED=true.',
    });
  }

  const authAlgo = req.headers.get('paypal-auth-algo') ?? '';
  const certUrl = req.headers.get('paypal-cert-url') ?? '';
  const transmissionId = req.headers.get('paypal-transmission-id') ?? '';
  const transmissionSig = req.headers.get('paypal-transmission-sig') ?? '';
  const transmissionTime = req.headers.get('paypal-transmission-time') ?? '';

  if (!authAlgo || !certUrl || !transmissionId || !transmissionSig || !transmissionTime) {
    return jsonResponse(req, 401, { ok: false, error: 'Missing required PayPal webhook signature headers.' });
  }

  const rawBody = await req.text();
  let event: {
    id?: string;
    event_type?: string;
    resource?: {
      id?: string;
      status?: string;
      supplementary_data?: { related_ids?: { order_id?: string } };
      seller_receivable_breakdown?: { paypal_fee?: { value?: string } };
      disputed_transactions?: Array<{ seller_transaction_id?: string }>;
      reason?: string;
      note_to_payer?: string;
    };
  };

  try {
    event = JSON.parse(rawBody);
  } catch {
    return jsonResponse(req, 400, { ok: false, error: 'Invalid webhook JSON.' });
  }

  if (!event.id || !event.event_type) {
    return jsonResponse(req, 400, { ok: false, error: 'Missing PayPal event id or event_type.' });
  }

  // Verify webhook authenticity directly against PayPal's verify-webhook-signature endpoint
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
      return jsonResponse(req, 502, { ok: false, error: 'PayPal OAuth failed during webhook verification.' });
    }
    const { access_token: accessToken } = (await tokenRes.json()) as { access_token?: string };
    if (!accessToken) {
      return jsonResponse(req, 502, { ok: false, error: 'Missing PayPal access token.' });
    }

    const verifyRes = await fetch(`${paypalBase}/v1/notifications/verify-webhook-signature`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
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

    const verifyData = (await verifyRes.json()) as { verification_status?: string };
    if (!verifyRes.ok || verifyData.verification_status !== 'SUCCESS') {
      return jsonResponse(req, 401, {
        ok: false,
        code: 'INVALID_PAYPAL_SIGNATURE',
        error: 'PayPal webhook signature verification failed.',
      });
    }
  } catch (err) {
    console.error('PayPal signature verify error:', err instanceof Error ? err.message : 'unknown');
    return jsonResponse(req, 502, { ok: false, error: 'Failed verifying PayPal webhook signature.' });
  }

  const admin = getAdminClient();
  const payloadHash = await sha256ShortHash(rawBody);

  // Deduplicate webhook delivery atomically
  const { error: dedupErr } = await admin.from('tu_webhook_events').insert({
    event_id: event.id,
    provider: 'paypal',
    event_type: event.event_type,
    signature_verified: true,
    payload_hash: payloadHash,
  });

  if (dedupErr) {
    return jsonResponse(req, 200, { ok: true, duplicate: true, eventId: event.id });
  }

  const type = event.event_type.toUpperCase();
  const resource = event.resource ?? {};
  const captureId = resource.id ?? '';
  const orderId = resource.supplementary_data?.related_ids?.order_id ?? '';

  if (type === 'PAYMENT.CAPTURE.COMPLETED' && orderId && captureId) {
    const providerFeeCents = Math.max(
      0,
      Math.round(Number(resource.seller_receivable_breakdown?.paypal_fee?.value ?? 0) * 100),
    );
    await admin.rpc('tu_settle_video_gift', {
      p_order_id: orderId,
      p_capture_id: captureId,
      p_provider_fee_cents: providerFeeCents,
      p_event_id: event.id,
    });
  } else if (type === 'PAYMENT.CAPTURE.DENIED' && orderId) {
    await admin
      .from('tu_video_gifts')
      .update({
        status: 'FAILED',
        failure_reason: 'PayPal capture denied',
        provider_event_id: event.id,
        updated_at: new Date().toISOString(),
      })
      .eq('provider_order_id', orderId)
      .eq('status', 'PENDING');
  } else if (type === 'PAYMENT.CAPTURE.REFUNDED' && captureId) {
    await admin.rpc('tu_reverse_video_gift', {
      p_capture_id: captureId,
      p_new_status: 'REFUNDED',
      p_reason: resource.note_to_payer ?? 'PayPal refund event',
      p_event_id: event.id,
    });
  } else if (type === 'PAYMENT.CAPTURE.REVERSED' && captureId) {
    await admin.rpc('tu_reverse_video_gift', {
      p_capture_id: captureId,
      p_new_status: 'REVERSED',
      p_reason: 'PayPal chargeback/reversal event',
      p_event_id: event.id,
    });
  } else if (type === 'CUSTOMER.DISPUTE.CREATED') {
    const disputedCapture = resource.disputed_transactions?.[0]?.seller_transaction_id ?? '';
    if (disputedCapture) {
      await admin.rpc('tu_reverse_video_gift', {
        p_capture_id: disputedCapture,
        p_new_status: 'DISPUTED',
        p_reason: resource.reason ?? 'Customer dispute opened',
        p_event_id: event.id,
      });
    }
  }

  return jsonResponse(req, 200, { ok: true, processed: true, eventId: event.id, eventType: event.event_type });
});
