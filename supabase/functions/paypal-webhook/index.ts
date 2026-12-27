import { corsHeaders, json, paypalRequest, supabaseAdmin } from "../_shared/paypal.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const webhookId = Deno.env.get("PAYPAL_WEBHOOK_ID");
    if (!webhookId) throw new Error("PayPal webhook ID is not configured");
    const event = await req.json();
    if (typeof event.id !== "string" || typeof event.event_type !== "string") {
      return json({ error: "Malformed PayPal event" }, 400);
    }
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
    if (verification.verification_status !== "SUCCESS") {
      return json({ error: "Invalid webhook signature" }, 400);
    }

    const db = supabaseAdmin();
    const { data: priorEvent, error: lookupError } = await db.from("tu_paypal_events")
      .select("event_id").eq("event_id", event.id).maybeSingle();
    if (lookupError) throw new Error("Could not check webhook idempotency");
    if (priorEvent) return json({ received: true, duplicate: true });

    if (event.event_type === "PAYMENT.CAPTURE.COMPLETED") {
      const capture = event.resource;
      const orderId = capture?.supplementary_data?.related_ids?.order_id;
      if (orderId) {
        const { data: purchase, error } = await db.from("tu_coin_purchases")
          .select("id,amount_cents,currency,status,paypal_order_id")
          .eq("paypal_order_id", orderId).maybeSingle();
        if (error) throw new Error("Could not locate matching purchase");
        if (purchase && purchase.status !== "COMPLETED" &&
            capture.amount?.currency_code === purchase.currency &&
            capture.amount?.value === (purchase.amount_cents / 100).toFixed(2) &&
            capture.status === "COMPLETED") {
          const { error: creditError } = await db.rpc("tu_credit_coin_purchase", {
            p_purchase_id: purchase.id, p_capture_id: capture.id,
          });
          if (creditError) throw new Error("Wallet credit reconciliation required");
        }
      }
    } else if (event.event_type === "PAYMENT.CAPTURE.REFUNDED") {
      const captureId = event.resource?.id;
      if (captureId) {
        const { error } = await db.from("tu_coin_purchases").update({ status: "REFUNDED" })
          .eq("paypal_capture_id", captureId);
        if (error) throw new Error("Could not record refund for reconciliation");
      }
      // Do not silently claw back already-spent coins; route refunds to owner review.
    } else if ([
      "BILLING.SUBSCRIPTION.ACTIVATED",
      "BILLING.SUBSCRIPTION.CANCELLED",
      "BILLING.SUBSCRIPTION.SUSPENDED",
      "BILLING.SUBSCRIPTION.EXPIRED",
      "BILLING.SUBSCRIPTION.PAYMENT.FAILED",
    ].includes(event.event_type)) {
      const subscriptionId = event.resource?.id;
      if (subscriptionId) {
        const status = event.event_type.split(".").at(-1) ?? "UNKNOWN";
        const { error } = await db.from("tu_subscriptions")
          .update({ status, updated_at: new Date().toISOString() })
          .eq("paypal_subscription_id", subscriptionId);
        if (error) throw new Error("Could not update subscription status");
      }
    }

    } else if (event.event_type === "PAYMENT.PAYOUTSBATCH.SUCCESS" ||
               event.event_type === "PAYMENT.PAYOUTSBATCH.DENIED") {
      const batchId = event.resource?.batch_header?.payout_batch_id;
      if (batchId) {
        const { data: payout, error } = await db.from("tu_creator_payout_requests")
          .select("id,status").eq("paypal_payout_batch_id", batchId).maybeSingle();
        if (error) throw new Error("Could not locate creator payout batch");
        if (payout && payout.status !== "PAID" && payout.status !== "FAILED") {
          const rpcName = event.event_type === "PAYMENT.PAYOUTSBATCH.SUCCESS"
            ? "tu_complete_creator_payout"
            : "tu_fail_creator_payout";
          const { error: settleError } = await db.rpc(rpcName, { p_payout_id: payout.id });
          if (settleError) throw new Error("Creator payout settlement requires owner reconciliation");
        }
      }

        // Record only after successful processing, so PayPal retries can recover failures.
    const { error: eventInsertError } = await db.from("tu_paypal_events")
      .insert({ event_id: event.id, event_type: event.event_type });
    if (eventInsertError?.code === "23505") return json({ received: true, duplicate: true });
    if (eventInsertError) throw new Error("Could not persist processed webhook event");
    return json({ received: true });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Webhook processing failed" }, 500);
  }
});
