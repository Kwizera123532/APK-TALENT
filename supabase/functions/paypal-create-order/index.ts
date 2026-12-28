import { corsHeaders, json, parseCoinPacks, paypalRequest, requireUser } from "../_shared/paypal.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  let purchaseId: string | null = null;
  let db: Awaited<ReturnType<typeof requireUser>>["client"] | null = null;
  try {
    const auth = await requireUser(req);
    db = auth.client;
    const user = auth.user;
    const body = await req.json();
    const sku = typeof body.sku === "string" ? body.sku : "";
    const pack = parseCoinPacks()[sku];
    if (!pack) return json({ error: "Unknown coin pack" }, 400);

    const { data: purchase, error: insertError } = await db
      .from("tu_coin_purchases")
      .insert({ user_id: user.id, sku, coins: pack.coins, amount_cents: pack.amountCents, currency: "USD" })
      .select("id").single();
    if (insertError || !purchase) throw new Error("Could not create purchase record");
    purchaseId = purchase.id;

    const appUrl = Deno.env.get("TU_APP_URL");
    if (!appUrl) throw new Error("APP_URL must be configured for PayPal return URLs");
    const appBaseUrl = appUrl.endsWith("/") ? appUrl.slice(0, -1) : appUrl;
    const order = await paypalRequest("/v2/checkout/orders", {
      method: "POST",
      headers: { "PayPal-Request-Id": purchase.id },
      body: JSON.stringify({
        intent: "CAPTURE",
        purchase_units: [{
          reference_id: purchase.id,
          custom_id: user.id,
          invoice_id: purchase.id,
          amount: { currency_code: "USD", value: (pack.amountCents / 100).toFixed(2) },
          description: `Talent Unbound coins: ${sku}`,
        }],
        payment_source: { paypal: { experience_context: {
          brand_name: "Talent Unbound",
          user_action: "PAY_NOW",
          shipping_preference: "NO_SHIPPING",
          return_url: `${appBaseUrl}?paypal=success`,
          cancel_url: `${appBaseUrl}?paypal=cancel`,
        } } },
      }),
    });

    if (typeof order.id !== "string" || !order.id) {
      await db.from("tu_coin_purchases").update({ status: "REVIEW" }).eq("id", purchase.id);
      throw new Error("PayPal did not return a valid order ID; purchase needs owner review");
    }
    const { error: updateError } = await db.from("tu_coin_purchases")
      .update({ paypal_order_id: order.id }).eq("id", purchase.id);
    if (updateError) {
      await db.from("tu_coin_purchases").update({ status: "REVIEW" }).eq("id", purchase.id);
      throw new Error("PayPal order created but could not be linked; purchase needs owner review");
    }
    const approveUrl = Array.isArray(order.links)
      ? order.links.find((link: { rel?: string }) => link.rel === "approve")?.href
      : null;
    if (typeof approveUrl !== "string") {
      await db.from("tu_coin_purchases").update({ status: "REVIEW" }).eq("id", purchase.id);
      throw new Error("PayPal did not return an approval URL; purchase needs owner review");
    }
    return json({ orderId: order.id, purchaseId: purchase.id, approveUrl });
  } catch (error) {
    if (purchaseId && db) {
      // Failed PayPal requests must not leave a purchase looking payable.
      await db.from("tu_coin_purchases")
        .update({ status: "FAILED" })
        .eq("id", purchaseId)
        .eq("status", "CREATED")
        .is("paypal_order_id", null);
    }
    return json({ error: error instanceof Error ? error.message : "Unable to create order" }, 400);
  }
});
