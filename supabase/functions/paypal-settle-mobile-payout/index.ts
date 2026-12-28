import { corsHeaders, json, requireUser, supabaseAdmin } from "../_shared/paypal.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const { user } = await requireUser(req);
    const ownerEmail = Deno.env.get("TU_TALENT_UNBOUND_OWNER_EMAIL")?.trim().toLowerCase();
    if (!ownerEmail || user.email?.toLowerCase() !== ownerEmail) return json({ error: "Owner access required" }, 403);
    const body = await req.json();
    const id = typeof body.payoutRequestId === "string" ? body.payoutRequestId : "";
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Invalid payout request ID" }, 400);
    const db = supabaseAdmin();
    const { data: payout, error: lookupError } = await db.from("tu_creator_payout_requests")
      .select("id,payout_method,status").eq("id", id).maybeSingle();
    if (lookupError || !payout) return json({ error: "Payout request not found" }, 404);
    if (payout.payout_method !== "MOBILE_MONEY" || payout.status !== "APPROVED") {
      return json({ error: "Only owner-approved mobile money requests can be marked paid" }, 409);
    }
    // Manual Mobile Money settlement is also a real payout; block it in Live by default.
    if (Deno.env.get("TU_PAYPAL_ENV") === "live" && Deno.env.get("TU_LIVE_PAYOUTS_ENABLED") !== "true") {
      return json({ error: "Live creator payouts are temporarily disabled." }, 503);
    }
    const { error } = await db.rpc("tu_complete_creator_payout", { p_payout_id: id });
    if (error) throw new Error("Could not settle mobile money payout");
    return json({ status: "PAID" });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Unable to settle payout" }, 400);
  }
});
