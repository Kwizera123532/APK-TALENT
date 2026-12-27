import { adminClient, corsHeaders, env, json, paypalRequest } from "../_shared/paypal.ts";

type PayPalEvent = {
  id: string;
  event_type: string;
  resource?: {
    id?: string;
    status?: string;
    amount?: { value?: string; currency_code?: string };
    billing_agreement_id?: string;
    billing_info?: { next_billing_time?: string };
    supplementary_data?: { related_ids?: { order_id?: string } };
  };
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

  try {
    const event = await req.json() as PayPalEvent;
    if (!event.id || !event.event_type || !event.resource) {
      return json(400, { error: "invalid_webhook_event" });
    }

    const transmissionId = req.headers.get("paypal-transmission-id");
    const transmissionTime = req.headers.get("paypal-transmission-time");
    const certUrl = req.headers.get("paypal-cert-url");
    const authAlgo = req.headers.get("paypal-auth-algo");
    const transmissionSig = req.headers.get("paypal-transmission-sig");
    if (!transmissionId || !transmissionTime || !certUrl || !authAlgo || !transmissionSig) {
      return json(400, { error: "missing_webhook_signature_headers" });
    }

    const verification = await paypalRequest<{ verification_status: string }>(
      "/v1/notifications/verify-webhook-signature",
      "POST",
      {
        transmission_id: transmissionId,
        transmission_time: transmissionTime,
        cert_url: certUrl,
        auth_algo: authAlgo,
        transmission_sig: transmissionSig,
        webhook_id: env("PAYPAL_WEBHOOK_ID"),
        webhook_event: event,
      },
    );
    if (verification.verification_status !== "SUCCESS") {
      return json(401, { error: "webhook_signature_invalid" });
    }

    const db = adminClient();
    const { error: eventInsertError } = await db.from("tu_paypal_webhook_events")
      .insert({ event_id: event.id, event_type: event.event_type, processed: false });
    if (eventInsertError) {
      const { data: prior, error: priorError } = await db.from("tu_paypal_webhook_events")
        .select("processed").eq("event_id", event.id).maybeSingle();
      if (priorError || !prior) throw new Error("could_not_record_webhook_event");
      if (prior.processed) return json(200, { received: true, duplicate: true });
      // A prior attempt may have failed before completing. Retry processing;
      // all money-credit RPCs are independently idempotent.
    }

    const subscriptionEventStatus: Record<string, string> = {
      "BILLING.SUBSCRIPTION.ACTIVATED": "active",
      "BILLING.SUBSCRIPTION.CANCELLED": "cancelled",
      "BILLING.SUBSCRIPTION.SUSPENDED": "suspended",
      "BILLING.SUBSCRIPTION.EXPIRED": "expired",
      "BILLING.SUBSCRIPTION.PAYMENT.FAILED": "suspended",
      "PAYMENT.SALE.REVERSED": "suspended",
    };
    const nextSubscriptionStatus = subscriptionEventStatus[event.event_type];
    if (nextSubscriptionStatus) {
      const subscriptionId = event.resource.id ?? event.resource.billing_agreement_id;
      if (!subscriptionId) throw new Error("subscription_webhook_missing_subscription_id");
      const patch: Record<string, unknown> = {
        status: nextSubscriptionStatus,
        updated_at: new Date().toISOString(),
      };
      if (nextSubscriptionStatus === "active") {
        patch.current_period_start = new Date().toISOString();
      }
      if (event.resource.billing_info?.next_billing_time) {
        patch.current_period_end = event.resource.billing_info.next_billing_time;
      }
      const { data: updated, error: subscriptionError } = await db
        .from("tu_subscription_entitlements")
        .update(patch)
        .eq("provider_subscription_id", subscriptionId)
        .select("id")
        .maybeSingle();
      if (subscriptionError || !updated) throw new Error("subscription_record_not_found");
    }

    if (event.event_type === "PAYMENT.CAPTURE.COMPLETED") {
      const resource = event.resource;
      const paypalOrderId = resource.supplementary_data?.related_ids?.order_id;
      const captureId = resource.id;
      const amountCents = Math.round(Number(resource.amount?.value) * 100);
      const currency = resource.amount?.currency_code;
      if (!paypalOrderId || !captureId || !Number.isSafeInteger(amountCents) || !currency) {
        throw new Error("capture_webhook_missing_payment_details");
      }

      const { data: order, error: orderError } = await db.from("tu_payment_orders")
        .select("id,product_type,amount_cents,currency")
        .eq("paypal_order_id", paypalOrderId)
        .maybeSingle();
      if (orderError || !order) throw new Error("matching_payment_order_not_found");

      if (order.product_type === "coin_pack") {
        const { data: result, error: creditError } = await db.rpc("tu_complete_paypal_coin_order", {
          p_order_id: order.id,
          p_paypal_order_id: paypalOrderId,
          p_paypal_capture_id: captureId,
          p_amount_cents: amountCents,
          p_currency: currency,
        });
        if (creditError || !result?.ok) throw new Error("coin_ledger_credit_failed");
      }
    }

    await db.from("tu_paypal_webhook_events")
      .update({ processed: true, processed_at: new Date().toISOString() })
      .eq("event_id", event.id);

    return json(200, { received: true, processed: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unexpected_error";
    console.error("paypal-webhook failed", message);
    return json(500, { error: "webhook_processing_failed" });
  }
});
