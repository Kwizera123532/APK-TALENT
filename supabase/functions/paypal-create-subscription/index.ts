import { adminClient, assertCheckoutEnabled, authenticatedUser, corsHeaders, env, json, paypalRequest } from "../_shared/paypal.ts";

type PayPalSubscription = {
  id: string;
  status: string;
  links?: Array<{ rel: string; href: string }>;
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

  try {
    assertCheckoutEnabled();
    const user = await authenticatedUser(req);
    const body = await req.json();
    const productCode = typeof body.product_code === "string" ? body.product_code : "";
    const idempotencyKey = typeof body.idempotency_key === "string" ? body.idempotency_key : "";
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(productCode) ||
        !/^[a-zA-Z0-9_-]{12,100}$/.test(idempotencyKey)) {
      return json(400, { error: "invalid_request" });
    }
    if (env("PAYPAL_MODE") === "live" && Deno.env.get("PAYPAL_SUBSCRIPTIONS_APPROVED") !== "true") {
      return json(403, { error: "subscriptions_require_paypal_written_approval" });
    }

    const planIds = JSON.parse(env("PAYPAL_SUBSCRIPTION_PLAN_IDS_JSON")) as Record<string, string>;
    const planId = planIds[productCode];
    if (!planId || !/^P-[A-Z0-9]{20,30}$/.test(planId)) {
      return json(400, { error: "subscription_plan_not_configured" });
    }

    const db = adminClient();
    const { data: existing } = await db.from("tu_subscription_entitlements")
      .select("id,status,provider_subscription_id")
      .eq("user_id", user.id)
      .eq("idempotency_key", idempotencyKey)
      .maybeSingle();
    if (existing) {
      return json(409, { error: "duplicate_subscription_request", subscription_id: existing.provider_subscription_id, status: existing.status });
    }

    const { data: activeSubscription } = await db.from("tu_subscription_entitlements")
      .select("id,status,provider_subscription_id")
      .eq("user_id", user.id)
      .eq("product_code", productCode)
      .in("status", ["approval_pending", "active"])
      .limit(1)
      .maybeSingle();
    if (activeSubscription) {
      return json(409, {
        error: "subscription_already_active_or_pending",
        subscription_id: activeSubscription.provider_subscription_id,
        status: activeSubscription.status,
      });
    }

    const localId = crypto.randomUUID();
    const placeholderId = `pending-${localId}`;
    const { error: insertError } = await db.from("tu_subscription_entitlements").insert({
      user_id: user.id,
      product_code: productCode,
      provider: "paypal",
      provider_subscription_id: placeholderId,
      idempotency_key: idempotencyKey,
      status: "approval_pending",
    });
    if (insertError) {
      console.error("Could not reserve subscription request", insertError.code);
      return json(500, { error: "could_not_create_subscription_request" });
    }

    try {
      const subscription = await paypalRequest<PayPalSubscription>(
        "/v1/billing/subscriptions",
        "POST",
        {
          plan_id: planId,
          custom_id: user.id,
          application_context: {
            brand_name: "Talent Unbound",
            user_action: "SUBSCRIBE_NOW",
            shipping_preference: "NO_SHIPPING",
            return_url: env("PAYPAL_SUBSCRIPTION_RETURN_URL"),
            cancel_url: env("PAYPAL_SUBSCRIPTION_CANCEL_URL"),
          },
        },
        localId,
      );
      const approvalUrl = subscription.links?.find((link) => link.rel === "approve")?.href;
      if (!subscription.id || !approvalUrl) throw new Error("paypal_subscription_approval_url_missing");

      const { error: updateError } = await db.from("tu_subscription_entitlements")
        .update({
          provider_subscription_id: subscription.id,
          status: "approval_pending",
          updated_at: new Date().toISOString(),
        })
        .eq("provider_subscription_id", placeholderId);
      if (updateError) throw new Error("could_not_store_paypal_subscription");

      return json(200, {
        subscription_id: subscription.id,
        approval_url: approvalUrl,
        status: "approval_pending",
      });
    } catch (error) {
      // Keep the reservation for reconciliation. A timeout may happen after
      // PayPal has created the subscription but before the response reached us.
      await db.from("tu_subscription_entitlements")
        .update({ status: "suspended", updated_at: new Date().toISOString() })
        .eq("provider_subscription_id", placeholderId);
      throw error;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "unexpected_error";
    const status = message === "authentication_required" || message === "invalid_session" ? 401
      : message === "paypal_checkout_disabled" || message === "paypal_live_not_approved" ? 503
      : 500;
    console.error("paypal-create-subscription failed", message);
    return json(status, { error: message });
  }
});
