import {
  getAdminClient,
  getCorsHeaders,
  jsonResponse,
  sha256ShortHash,
  verifyHmacSha256Hex,
} from '../_shared/security.ts';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return jsonResponse(req, 405, { error: 'Method not allowed.' });
  }

  const livePaymentsEnabled =
    (Deno.env.get('TU_LIVE_PAYMENTS_ENABLED') ?? 'false').toLowerCase() === 'true';
  const webhookSecret = (Deno.env.get('TU_PAYMENT_WEBHOOK_SECRET') ?? '').trim();

  if (!livePaymentsEnabled) {
    return jsonResponse(req, 503, {
      ok: false,
      code: 'LIVE_PAYMENTS_DISABLED',
      error: 'Live payment processing is intentionally disabled until provider verification is complete.',
    });
  }

  if (!webhookSecret) {
    return jsonResponse(req, 503, {
      ok: false,
      code: 'WEBHOOK_SECRET_MISSING',
      error: 'Payment webhook secret is not configured.',
    });
  }

  const rawBody = await req.text();
  const signature = req.headers.get('x-tu-signature') ?? '';
  const valid = await verifyHmacSha256Hex(webhookSecret, rawBody, signature);
  if (!valid) {
    return jsonResponse(req, 401, { ok: false, error: 'Invalid webhook signature.' });
  }

  let event: { id?: string; type?: string; provider?: string } = {};
  try {
    event = JSON.parse(rawBody);
  } catch {
    return jsonResponse(req, 400, { ok: false, error: 'Invalid webhook JSON.' });
  }

  if (!event.id || !event.type) {
    return jsonResponse(req, 400, { ok: false, error: 'Missing event id or type.' });
  }

  const admin = getAdminClient();
  const payloadHash = await sha256ShortHash(rawBody);

  // Deduplicate webhook delivery atomically
  const { error: insertErr } = await admin.from('tu_webhook_events').insert({
    event_id: event.id,
    provider: event.provider ?? 'verified_provider',
    event_type: event.type,
    signature_verified: true,
    payload_hash: payloadHash,
  });

  if (insertErr) {
    // Unique violation -> already processed idempotently
    return jsonResponse(req, 200, { ok: true, duplicate: true, eventId: event.id });
  }

  return jsonResponse(req, 200, { ok: true, received: true, eventId: event.id });
});
