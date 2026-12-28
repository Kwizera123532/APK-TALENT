import { corsHeaders, json, requireUser, supabaseAdmin } from "../_shared/paypal.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "GET") return json({ error: "Method not allowed" }, 405);
  try {
    const { user } = await requireUser(req);
    const ownerEmail = Deno.env.get("TU_TALENT_UNBOUND_OWNER_EMAIL")?.trim().toLowerCase();
    if (!ownerEmail || user.email?.toLowerCase() !== ownerEmail) return json({ error: "Owner access required" }, 403);
    const db = supabaseAdmin();
    const { data, error } = await db.from("tu_creator_payout_requests")
      .select("id,creator_user_id,gross_amount_cents,platform_fee_cents,creator_net_cents,payout_method,recipient_reference,status,created_at,paypal_payout_batch_id")
      .in("status", ["PENDING_OWNER_APPROVAL","APPROVED","PROCESSING"])
      .order("created_at", { ascending: false }).limit(100);
    if (error) throw new Error("Could not load payout requests");
    return json({ payouts: data ?? [] });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Unable to load payout requests" }, 400);
  }
});
