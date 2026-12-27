import { corsHeaders, json, paypalRequest, supabaseAdmin } from "../_shared/paypal.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const webhookId = Deno.env.get("PAYPAL_WEBHOOK_ID");
    if (!webhookId) throw new Error("PayPal webhook ID is not configured");
    const event = await req.json();
    const h = req.headers;
    const verification = await paypalRequest("/v1/notifications/verify-webhook-signature", {
      method: "POST",
      body: JSON.stringify({
        auth_algo: h.get("PAYPAL-AUTH-ALGO"),
        cert_url: h.get("PAYPAL-CERT-URL"),
        transmission_id: h.get("PAYPAL-TRANSMISSION-ID"),
        transmission_sig: h.get("PAYPAL-TRANSMISSION-SIG"),
        transmission_time: h.get("PAYPAL-TRANSMISSION-TIME"),
        webhook_id: webhookId,
        webhook_event: event,
      }),
    });
    if (verification.verification_status !== "SUCCESS") return json({ error: "Invalid webhook signature" }, 400);

    const db = supabaseAdmin();
    const { error: eventInsertError } = await db.from("tu_paypal_events")
      .insert({ event_id: event.id, event_type: event.event_type });
    if (eventInsertError?.code === "23505") return json({ received: true, duplicate: true });
    if (eventInsertError) throw new Error("Could not persist webhook event");

    if (event.event_type === "PAYMENT.CAPTURE.COMPLETED") {
      const capture = event.resource;
      const orderId = capture?.supplementary_data?.related_ids?.order_id;
      if (orderId) {
        const { data: purchase } = await db.from("tu_coin_purchases")
          .select("id,user_id,amount_cents,currency,status,paypal_order_id")
          .eq("paypal_order_id", orderId).maybeSingle();
        if (purchase && purchase.status !== "COMPLETED" &&
            capture.amount?.currency_code === purchase.currency &&
            capture.amount?.value === (purchase.amount_cents / 100).toFixed(2) &&
            capture.status === "COMPLETED") {
          const { error } = await db.rpc("tu_credit_coin_purchase", {
            p_purchase_id: purchase.id, p_capture_id: capture.id,
          });
          if (error) throw new Error("Wallet credit reconciliation required");
        }
      }
    } else if (event.event_type === "PAYMENT.CAPTURE.REFUNDED") {
      const captureId = event.resource?.id;
      if (captureId) await db.from("tu_coin_purchases").update({ status: "REFUNDED" })
        .eq("paypal_capture_id", captureId);
      // Do not silently claw back already-spent coins; route refunds to owner review.
    } else if (event.event_type === "BILLING.SUBSCRIPTION.ACTIVATED" ||
               event.event_type === "BILLING.SUBSCRIPTION.CANCELLED" ||
               event.event_type === "BILLING.SUBSCRIPTION.SUSPENDED" ||
               event.event_type === "BILLING.SUBSCRIPTION.EXPIRED") {
      const subscriptionId = event.resource?.id;
      if (subscriptionId) await db.from("tu_subscriptions")
        .update({ status: event.event_type.split(".").at(-1), updated_at: new Date().toISOString() })
        .eq("paypal_subscription_id", subscriptionId);
    }
    return json({ received: true });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Webhook processing failed" }, 400);
  }
});
