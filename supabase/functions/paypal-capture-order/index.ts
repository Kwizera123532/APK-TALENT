import { corsHeaders, json, paypalRequest, requireUser } from "../_shared/paypal.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const { client, user } = await requireUser(req);
    const body = await req.json();
    const orderId = typeof body.orderId === "string" ? body.orderId : "";
    if (!/^[A-Z0-9-]{10,64}$/i.test(orderId)) return json({ error: "Invalid order ID" }, 400);

    const { data: purchase, error } = await client.from("tu_coin_purchases")
      .select("id,user_id,amount_cents,currency,status,paypal_order_id")
      .eq("paypal_order_id", orderId).eq("user_id", user.id).maybeSingle();
    if (error || !purchase) return json({ error: "Purchase not found" }, 404);
    if (purchase.status === "COMPLETED") return json({ status: "COMPLETED", purchaseId: purchase.id });
    if (!["CREATED", "APPROVED"].includes(purchase.status)) return json({ error: "Purchase is not payable" }, 409);

    const capture = await paypalRequest(`/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, {
      method: "POST",
      headers: { "PayPal-Request-Id": `cap-${purchase.id.replaceAll("-", "").slice(0, 30)}` },
      body: "{}",
    });
    const unit = capture.purchase_units?.[0];
    const captured = unit?.payments?.captures?.[0];
    const expected = (purchase.amount_cents / 100).toFixed(2);
    if (capture.status !== "COMPLETED" || captured?.status !== "COMPLETED" ||
        captured?.amount?.currency_code !== purchase.currency ||
        captured?.amount?.value !== expected ||
        unit?.reference_id !== purchase.id || unit?.custom_id !== user.id) {
      return json({ error: "PayPal capture could not be verified" }, 409);
    }
    const { error: creditError } = await client.rpc("tu_credit_coin_purchase", {
      p_purchase_id: purchase.id, p_capture_id: captured.id,
    });
    if (creditError) throw new Error("Payment captured; wallet credit is pending reconciliation");
    return json({ status: "COMPLETED", purchaseId: purchase.id });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Unable to capture order" }, 400);
  }
});
