import { corsHeaders, json, parseCoinPacks, paypalRequest, requireUser } from "../_shared/paypal.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const { client, user } = await requireUser(req);
    const body = await req.json();
    const sku = typeof body.sku === "string" ? body.sku : "";
    const pack = parseCoinPacks()[sku];
    if (!pack) return json({ error: "Unknown coin pack" }, 400);

    const { data: purchase, error: insertError } = await client
      .from("tu_coin_purchases")
      .insert({ user_id: user.id, sku, coins: pack.coins, amount_cents: pack.amountCents, currency: "USD" })
      .select("id").single();
    if (insertError || !purchase) throw new Error("Could not create purchase record");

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
        } } },
      }),
    });
    const { error: updateError } = await client.from("tu_coin_purchases")
      .update({ paypal_order_id: order.id }).eq("id", purchase.id);
    if (updateError) throw new Error("Could not link PayPal order to purchase");
    return json({ orderId: order.id, purchaseId: purchase.id });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Unable to create order" }, 400);
  }
});
