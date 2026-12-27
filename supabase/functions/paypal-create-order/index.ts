import { adminClient, assertCheckoutEnabled, authenticatedUser, corsHeaders, env, json, money, paypalRequest } from "../_shared/paypal.ts";

type CoinPack = { amount_cents: number; coins: number; currency?: string; title: string };
type PayPalOrder = { id: string; links?: Array<{ rel: string; href: string }> };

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

    const packs = JSON.parse(env("PAYPAL_COIN_PACKS_JSON")) as Record<string, CoinPack>;
    const pack = packs[productCode];
    if (!pack || !Number.isSafeInteger(pack.amount_cents) || pack.amount_cents <= 0 ||
        !Number.isSafeInteger(pack.coins) || pack.coins <= 0 ||
        typeof pack.title !== "string" || pack.title.length > 100) {
      return json(400, { error: "unknown_coin_pack" });
    }
    if (env("PAYPAL_MODE") === "live" &&
        (Deno.env.get("PAYPAL_MARKETPLACE_APPROVED") !== "true" ||
         Deno.env.get("PAYPAL_COIN_SALES_APPROVED") !== "true")) {
      return json(403, { error: "coin_marketplace_sales_require_paypal_written_approval" });
    }

    const db = adminClient();
    const { data: existing } = await db.from("tu_payment_orders")
      .select("id,status")
      .eq("user_id", user.id)
      .eq("idempotency_key", idempotencyKey)
      .maybeSingle();
    if (existing) return json(409, { error: "duplicate_request", order_id: existing.id, status: existing.status });

    const currency = (pack.currency ?? "USD").toUpperCase();
    if (currency !== "USD") return json(400, { error: "unsupported_currency" });

    const { data: order, error: insertError } = await db.from("tu_payment_orders")
      .insert({
        user_id: user.id,
        product_type: "coin_pack",
        product_code: productCode,
        amount_cents: pack.amount_cents,
        currency,
        coin_amount: pack.coins,
        idempotency_key: idempotencyKey,
        status: "created",
      })
      .select("id")
      .single();
    if (insertError || !order) {
      console.error("Could not create payment order", insertError?.code ?? "unknown");
      return json(500, { error: "could_not_create_payment_order" });
    }

    try {
      const paypalOrder = await paypalRequest<PayPalOrder>(
        "/v2/checkout/orders",
        "POST",
        {
          intent: "CAPTURE",
          purchase_units: [{
            reference_id: order.id,
            custom_id: order.id,
            invoice_id: `TU-${order.id}`,
            description: `Talent Unbound: ${pack.title}`,
            amount: {
              currency_code: currency,
              value: money(pack.amount_cents),
            },
          }],
          application_context: {
            brand_name: "Talent Unbound",
            user_action: "PAY_NOW",
            return_url: env("PAYPAL_RETURN_URL"),
            cancel_url: env("PAYPAL_CANCEL_URL"),
          },
        },
        order.id,
      );
      const approvalUrl = paypalOrder.links?.find((link) => link.rel === "approve")?.href;
      if (!paypalOrder.id || !approvalUrl) throw new Error("paypal_approval_url_missing");

      const { error: updateError } = await db.from("tu_payment_orders")
        .update({ paypal_order_id: paypalOrder.id, updated_at: new Date().toISOString() })
        .eq("id", order.id);
      if (updateError) throw new Error("could_not_store_paypal_order");

      return json(200, {
        order_id: order.id,
        paypal_order_id: paypalOrder.id,
        approval_url: approvalUrl,
        status: "created",
      });
    } catch (error) {
      await db.from("tu_payment_orders")
        .update({ status: "failed", failure_code: "paypal_order_create_failed", updated_at: new Date().toISOString() })
        .eq("id", order.id);
      throw error;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "unexpected_error";
    const status = message === "authentication_required" || message === "invalid_session" ? 401
      : message === "paypal_checkout_disabled" || message === "paypal_live_not_approved" ? 503
      : 500;
    console.error("paypal-create-order failed", message);
    return json(status, { error: message });
  }
});
