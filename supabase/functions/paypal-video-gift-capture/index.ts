import {
  getAdminClient,
  getCorsHeaders,
  jsonResponse,
  verifyAuthenticatedUser,
} from '../_shared/security.ts';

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
  const rawEnv = (Deno.env.get('TU_PAYPAL_ENV') ?? Deno.env.get('PAYPAL_ENV') ?? 'sandbox').trim().toLowerCase();
  const paypalBase = rawEnv === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';

  if (!clientId || !clientSecret || !webhookId || !liveEnabled) {
    return jsonResponse(req, 503, {
      ok: false,
      code: 'PAYPAL_NOT_READY',
      error: 'Live PayPal video gift capture is paused until secrets and webhook ID are active.',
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

  // Verify the pending order exists and belongs to the calling sender
  const { data: giftRow, error: lookupErr } = await admin
    .from('tu_video_gifts')
    .select('id, sender_id, recipient_id, post_id, gift_name, gross_cents, currency, status, provider_capture_id, creator_net_cents')
    .eq('provider_order_id', orderId)
    .maybeSingle();

  if (lookupErr || !giftRow) {
    return jsonResponse(req, 404, { error: 'Video gift order not found.' });
  }

  if (giftRow.sender_id !== user.userId) {
    return jsonResponse(req, 403, { error: 'This video gift order belongs to another account.' });
  }

  if (giftRow.status === 'COMPLETED') {
    return jsonResponse(req, 200, {
      ok: true,
      duplicate: true,
      orderId,
      captureId: giftRow.provider_capture_id,
      giftId: giftRow.id,
      status: 'COMPLETED',
    });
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
        payments?: {
          captures?: Array<{
            id?: string;
            status?: string;
            amount?: { currency_code?: string; value?: string };
            seller_receivable_breakdown?: {
              paypal_fee?: { value?: string; currency_code?: string };
            };
          }>;
        };
      }>;
    };

    const capture = capData.purchase_units?.[0]?.payments?.captures?.[0];
    if (!capRes.ok || capData.status !== 'COMPLETED' || capture?.status !== 'COMPLETED') {
      await admin
        .from('tu_video_gifts')
        .update({
          status: 'FAILED',
          failure_reason: capData.message ?? `Capture status: ${capData.status ?? capRes.status}`,
          updated_at: new Date().toISOString(),
        })
        .eq('id', giftRow.id)
        .eq('status', 'PENDING');

      return jsonResponse(req, 502, {
        error: capData.message ?? `PayPal capture did not complete (${capData.status ?? capRes.status}).`,
      });
    }

    const capturedCents = Math.round(Number(capture.amount?.value ?? 0) * 100);
    const capturedCurrency = String(capture.amount?.currency_code ?? '').toUpperCase();
    if (capturedCents !== Number(giftRow.gross_cents) || capturedCurrency !== String(giftRow.currency).toUpperCase()) {
      await admin
        .from('tu_video_gifts')
        .update({
          status: 'FAILED',
          failure_reason: 'Captured amount/currency mismatch',
          updated_at: new Date().toISOString(),
        })
        .eq('id', giftRow.id)
        .eq('status', 'PENDING');

      return jsonResponse(req, 400, {
        error: 'Captured PayPal payment did not match the authoritative gift price.',
      });
    }

    const providerFeeCents = Math.max(
      0,
      Math.round(Number(capture.seller_receivable_breakdown?.paypal_fee?.value ?? 0) * 100),
    );
    const captureId = capture.id ?? orderId;

    const { data: settledRows, error: settleErr } = await admin.rpc('tu_settle_video_gift', {
      p_order_id: orderId,
      p_capture_id: captureId,
      p_provider_fee_cents: providerFeeCents,
      p_event_id: null,
    });

    const settled = Array.isArray(settledRows) ? settledRows[0] : null;
    if (settleErr || !settled?.ok) {
      console.error('tu_settle_video_gift failed:', settleErr?.message ?? 'unknown');
      return jsonResponse(req, 500, {
        error: 'Payment captured, but recording the creator ledger failed. Contact support with your PayPal receipt.',
      });
    }

    if (!settled.duplicate) {
      const { data: notif } = await admin
        .from('tu_notifications')
        .insert({
          recipient_id: giftRow.recipient_id,
          sender_name: 'TALENT UNBOUND',
          notification_type: 'GIFT',
          title: `New Video Gift: ${giftRow.gift_name}`,
          body: `You received a verified ${giftRow.gift_name} gift on your video. Net earnings recorded in your creator ledger.`,
          target_id: giftRow.post_id,
        })
        .select('id')
        .maybeSingle();

      // Best-effort enqueue push delivery record (actual FCM send occurs in send-push-notification)
      if (notif?.id) {
        await admin.from('tu_notification_deliveries').upsert(
          {
            notification_id: notif.id,
            user_id: giftRow.recipient_id,
            channel: 'in_app',
            status: 'SENT',
            attempts: 1,
            dedup_key: `in_app:gift:${giftRow.id}`,
          },
          { onConflict: 'dedup_key', ignoreDuplicates: true },
        );
      }
    }

    return jsonResponse(req, 200, {
      ok: true,
      duplicate: Boolean(settled.duplicate),
      orderId,
      captureId,
      giftRowId: settled.gift_row_id,
      grossCents: Number(giftRow.gross_cents),
      providerFeeCents,
      creatorNetCents: Number(settled.creator_net_cents ?? 0),
      currency: giftRow.currency,
      status: 'COMPLETED',
    });
  } catch (err) {
    console.error('paypal-video-gift-capture error:', err instanceof Error ? err.message : 'unknown');
    return jsonResponse(req, 502, { error: 'Failed capturing PayPal gift order.' });
  }
});
