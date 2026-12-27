import { corsHeaders, json, parseCoinPacks, requireUser } from "../_shared/paypal.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "GET") return json({ error: "Method not allowed" }, 405);
  try {
    await requireUser(req);
    const packs = parseCoinPacks();
    return json({
      packs: Object.entries(packs).map(([sku, pack]) => ({
        sku,
        coins: pack.coins,
        amountCents: pack.amountCents,
        currency: "USD",
      })),
    });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Unable to load coin catalog" }, 400);
  }
});
