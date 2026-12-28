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
    const { error } = await db.rpc("tu_reject_creator_payout", { p_payout_id: id });
    if (error) throw new Error("Payout could not be rejected; refresh the request list");
    return json({ status: "REJECTED" });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Unable to reject payout" }, 400);
  }
});
