import { corsHeaders, json, paypalRequest, requireUser, supabaseAdmin } from "../_shared/paypal.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const { user } = await requireUser(req);
    const ownerEmail = Deno.env.get("TU_TALENT_UNBOUND_OWNER_EMAIL")?.trim().toLowerCase();
    if (!ownerEmail || user.email?.toLowerCase() !== ownerEmail) {
      return json({ error: "Owner approval required" }, 403);
    }
    const body = await req.json();
    const payoutRequestId = typeof body.payoutRequestId === "string" ? body.payoutRequestId : "";
    if (!/^[0-9a-f-]{36}$/i.test(payoutRequestId)) return json({ error: "Invalid payout request ID" }, 400);
    const db = supabaseAdmin();
    const { data: payout, error } = await db.from("tu_creator_payout_requests")
      .select("id,creator_user_id,gross_amount_cents,creator_net_cents,payout_method,recipient_reference,status")
      .eq("id", payoutRequestId).maybeSingle();
    if (error || !payout) return json({ error: "Payout request not found" }, 404);
    if (payout.status !== "PENDING_OWNER_APPROVAL") return json({ error: "Payout request is no longer pending approval" }, 409);

    if (payout.payout_method === "PAYPAL") {
      // Fail closed in Live until the complete Sandbox reconciliation cycle is approved.
      if (Deno.env.get("TU_PAYPAL_ENV") === "live" && Deno.env.get("TU_LIVE_PAYOUTS_ENABLED") !== "true") {
        return json({ error: "Live creator payouts are temporarily disabled." }, 503);
      }
      const batch = await paypalRequest("/v1/payments/payouts", {
        method: "POST",
        headers: { "PayPal-Request-Id": payout.id },
        body: JSON.stringify({
          sender_batch_header: {
            sender_batch_id: `tu-${payout.id.replaceAll('-', '').slice(0, 24)}`,
            email_subject: "Your Talent Unbound creator payout",
            email_message: "Your approved Talent Unbound creator payout is being processed.",
          },
          items: [{
            recipient_type: "EMAIL",
            amount: { value: (payout.creator_net_cents / 100).toFixed(2), currency: "USD" },
            receiver: payout.recipient_reference,
            note: "Talent Unbound creator payout after the disclosed 15% platform fee.",
            sender_item_id: payout.id,
          }],
        }),
      });
      const batchId = batch.batch_header?.payout_batch_id;
      if (typeof batchId !== "string") throw new Error("PayPal did not return a payout batch ID");
      const { error: updateError } = await db.from("tu_creator_payout_requests")
        .update({ status: "PROCESSING", paypal_payout_batch_id: batchId, reviewed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq("id", payout.id).eq("status", "PENDING_OWNER_APPROVAL");
      if (updateError) throw new Error("PayPal payout started but request status needs owner reconciliation");
      return json({ status: "PROCESSING", payoutBatchId: batchId });
    }

    if (payout.payout_method === "MOBILE_MONEY") {
      const { error: updateError } = await db.from("tu_creator_payout_requests")
        .update({ status: "APPROVED", reviewed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq("id", payout.id).eq("status", "PENDING_OWNER_APPROVAL");
      if (updateError) throw new Error("Could not approve mobile money payout");
      return json({ status: "APPROVED", note: "Approved for owner-controlled manual mobile money settlement." });
    }
    return json({ error: "Unsupported payout method" }, 400);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Unable to approve payout" }, 400);
  }
});
