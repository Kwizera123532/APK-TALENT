import { corsHeaders, json, requireUser, supabaseAdmin } from "../_shared/paypal.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const { user } = await requireUser(req);
    const body = await req.json();
    const grossAmountCents = body.grossAmountCents;
    const method = body.method;
    const recipient = typeof body.recipientReference === "string" ? body.recipientReference.trim() : "";
    if (!Number.isSafeInteger(grossAmountCents) || grossAmountCents < 100) {
      return json({ error: "Minimum payout request is $1.00" }, 400);
    }
    if (!["PAYPAL", "MOBILE_MONEY"].includes(method)) return json({ error: "Choose PayPal or Mobile Money" }, 400);
    if (recipient.length < 5 || recipient.length > 254) return json({ error: "Enter a valid payout email or mobile money number" }, 400);
    if (method === "PAYPAL" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
      return json({ error: "Enter a valid PayPal recipient email" }, 400);
    }
    const db = supabaseAdmin();
    const { data: payoutId, error } = await db.rpc("tu_request_creator_payout", {
      p_creator_user_id: user.id,
      p_gross_amount_cents: grossAmountCents,
      p_payout_method: method,
      p_recipient_reference: recipient,
    });
    if (error) {
      if (error.message.includes("insufficient_available_earnings")) {
        return json({ error: "Insufficient server-verified creator earnings for this payout." }, 409);
      }
      throw new Error("Could not create payout request");
    }
    return json({ payoutRequestId: payoutId, status: "PENDING_OWNER_APPROVAL", platformFeeRate: 0.15 });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Unable to request payout" }, 400);
  }
});
