import { corsHeaders, json, requireUser } from "../_shared/paypal.ts";

type Plan = { planId: string; name: string; amountCents: number; interval: string };
function parsePlans(): Record<string, Plan> {
  const raw = Deno.env.get("TU_TALENT_UNBOUND_SUBSCRIPTION_PLANS_JSON");
  if (!raw) throw new Error("Subscription plans are not configured");
  const plans = JSON.parse(raw);
  if (!plans || typeof plans !== "object" || Array.isArray(plans)) throw new Error("Invalid subscription plan catalog");
  for (const [code, plan] of Object.entries(plans) as [string, Plan][]) {
    if (!/^[A-Z0-9_]{2,40}$/.test(code) || typeof plan.planId !== "string" ||
        !plan.planId.startsWith("P-") || typeof plan.name !== "string" ||
        !Number.isSafeInteger(plan.amountCents) || plan.amountCents < 1 ||
        typeof plan.interval !== "string") throw new Error("Invalid subscription plan configuration");
  }
  return plans;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "GET") return json({ error: "Method not allowed" }, 405);
  try {
    await requireUser(req);
    const plans = parsePlans();
    return json({ plans: Object.entries(plans).map(([code, plan]) => ({
      code, name: plan.name, amountCents: plan.amountCents, currency: "USD", interval: plan.interval,
    })) });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Unable to load subscription plans" }, 400);
  }
});
