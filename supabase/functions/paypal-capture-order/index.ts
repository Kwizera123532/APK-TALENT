import { adminClient, assertCheckoutEnabled, authenticatedUser, corsHeaders, json, paypalRequest } from "../_shared/paypal.ts";

type CaptureResponse = {
  id: string;
  status: string;
  purchase_units?: Array<{
    payments?: {
      captures?: Array<{
        id: string;
        status: string;
        amount: { value: string; currency_code: string };
      }>;
    };
  }>;
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

  try {
    assertCheckoutEnabled();
    const user = await authenticatedUser(req);
    const body = await req.json();
    const orderId = typeof body.order_id === "string" ? body.order_id : "";
    const paypalOrderId = typeof body.paypal_order_id === "string" ? body.paypal_order_id : "";
    if (!/^[0-9a-f-]{36}$/i.test(orderId) || !/^[A-Z0-9-]{8,80}$/i.test(paypalOrderId)) {
      return json(400, { error: "invalid_request" });
    }

    const db = adminClient();
    const { data: order, error: orderError } = await db.from("tu_payment_orders")
      .select("id,user_id,product_type,amount_cents,currency,coin_amount,status,paypal_order_id")
      .eq("id", orderId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (orderError || !order) return json(404, { error: "payment_order_not_found" });
    if (order.status === "completed") return json(200, { status: "completed", already_completed: true });
    if (order.product_type !== "coin_pack" || order.status !== "created" ||
        order.paypal_order_id !== paypalOrderId) {
      return json(409, { error: "payment_order_not_capturable" });
    }

    const captured = await paypalRequest<CaptureResponse>(
      `/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}/capture`,
      "POST",
      undefined,
      `capture-${order.id}`,
    );
    const capture = captured.purchase_units?.[0]?.payments?.captures?.[0];
    if (captured.status !== "COMPLETED" || capture?.status !== "COMPLETED" || !capture.id) {
      return json(202, { status: captured.status ?? "PENDING", message: "payment_not_yet_completed" });
    }

    const actualCents = Math.round(Number(capture.amount.value) * 100);
    if (!Number.isSafeInteger(actualCents) || actualCents !== order.amount_cents ||
        capture.amount.currency_code !== order.currency) {
      console.error("PayPal capture amount mismatch for order", order.id);
      return json(409, { error: "captured_amount_mismatch" });
    }

    const { data: result, error: creditError } = await db.rpc("tu_complete_paypal_coin_order", {
      p_order_id: order.id,
      p_paypal_order_id: paypalOrderId,
      p_paypal_capture_id: capture.id,
      p_amount_cents: actualCents,
      p_currency: capture.amount.currency_code,
    });
    if (creditError || !result?.ok) {
      console.error("Verified capture could not be posted to ledger", creditError?.code ?? "unknown");
      return json(500, { error: "payment_received_but_ledger_update_requires_reconciliation" });
    }

    return json(200, { status: "completed", coins_credited: result.coin_amount ?? order.coin_amount });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unexpected_error";
    const status = message === "authentication_required" || message === "invalid_session" ? 401
      : message === "paypal_checkout_disabled" || message === "paypal_live_not_approved" ? 503
      : 500;
    console.error("paypal-capture-order failed", message);
    return json(status, { error: message });
  }
});
