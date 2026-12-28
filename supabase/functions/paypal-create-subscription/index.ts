import { corsHeaders, json, paypalRequest, requireUser, supabaseAdmin } from "../_shared/paypal.ts";

type Plan = { planId: string; name: string; amountCents: number; interval: string };
function parsePlans(): Record<string, Plan> {
  const raw = Deno.env.get("TU_TALENT_UNBOUND_SUBSCRIPTION_PLANS_JSON");
  if (!raw) throw new Error("Subscription plans are not configured");
  const plans = JSON.parse(raw);
  if (!plans || typeof plans !== "object" || Array.isArray(plans)) throw new Error("Invalid subscription plan catalog");
  return plans as Record<string, Plan>;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const { user } = await requireUser(req);
    const body = await req.json();
    const code = typeof body.planCode === "string" ? body.planCode : "";
    const plan = parsePlans()[code];
    if (!plan || !/^P-[A-Z0-9]+$/i.test(plan.planId)) return json({ error: "Unknown subscription plan" }, 400);
    const appUrl = Deno.env.get("TU_APP_URL");
    if (!appUrl) throw new Error("APP_URL must be configured for subscription return URLs");
    const baseUrl = appUrl.endsWith("/") ? appUrl.slice(0, -1) : appUrl;

    const subscription = await paypalRequest("/v1/billing/subscriptions", {
      method: "POST",
      headers: { "PayPal-Request-Id": crypto.randomUUID() },
      body: JSON.stringify({
        plan_id: plan.planId,
        custom_id: user.id,
        subscriber: { email_address: user.email },
        application_context: {
          brand_name: "Talent Unbound",
          user_action: "SUBSCRIBE_NOW",
          return_url: `${baseUrl}?subscription=success`,
          cancel_url: `${baseUrl}?subscription=cancel`,
        },
      }),
    });
    if (typeof subscription.id !== "string" || !subscription.id) throw new Error("PayPal did not return a subscription ID");
    const db = supabaseAdmin();
    const { error } = await db.from("tu_subscriptions").insert({
      user_id: user.id,
      paypal_subscription_id: subscription.id,
      plan_id: code,
      status: "APPROVAL_PENDING",
    });
    if (error) throw new Error("PayPal subscription created but local link failed; contact support with subscription ID " + subscription.id);
    const approveUrl = Array.isArray(subscription.links)
      ? subscription.links.find((link: { rel?: string }) => link.rel === "approve")?.href
      : null;
    if (typeof approveUrl !== "string") throw new Error("PayPal did not return a subscription approval URL");
    return json({ subscriptionId: subscription.id, approveUrl });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Unable to create subscription" }, 400);
  }
});
