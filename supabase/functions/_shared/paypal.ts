import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// Fail closed: production must configure the exact web origin. Native clients
// can call the endpoint without browser CORS enforcement.
const allowedOrigin = Deno.env.get("TU_APP_ALLOWED_ORIGIN");
export const corsHeaders = {
  "Access-Control-Allow-Origin": allowedOrigin ?? "null",
  "Vary": "Origin",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

export function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
export function supabaseAdmin() {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Supabase server environment is incomplete");
  return createClient(url, key, { auth: { persistSession: false } });
}
export async function requireUser(req: Request) {
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) throw new Error("Authentication required");
  const token = auth.slice(7);
  const client = supabaseAdmin();
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) throw new Error("Invalid or expired session");
  return { client, user: data.user };
}
function paypalBase() {
  return Deno.env.get("TU_PAYPAL_ENV") === "live"
    ? "https://api-m.paypal.com"
    : "https://api-m.sandbox.paypal.com";
}
export async function paypalAccessToken() {
  const id = Deno.env.get("TU_PAYPAL_CLIENT_ID");
  const secret = Deno.env.get("TU_PAYPAL_CLIENT_SECRET");
  if (!id || !secret) throw new Error("PayPal server credentials are not configured");
  const credentials = btoa(`${id}:${secret}`);
  const response = await fetch(`${paypalBase()}/v1/oauth2/token`, {
    method: "POST",
    headers: { Authorization: `Basic ${credentials}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
  });
  const body = await response.json();
  if (!response.ok || !body.access_token) throw new Error("PayPal authentication failed");
  return body.access_token as string;
}
export async function paypalRequest(path: string, init: RequestInit = {}) {
  const token = await paypalAccessToken();
  const response = await fetch(`${paypalBase()}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`PayPal API error (${response.status}): ${body.message ?? "request failed"}`);
  return body;
}
export function parseCoinPacks(): Record<string, { coins: number; amountCents: number }> {
  const raw = Deno.env.get("TU_TALENT_UNBOUND_COIN_PACKS_JSON");
  if (!raw) throw new Error("Coin pack catalog is not configured");
  const packs = JSON.parse(raw);
  if (!packs || typeof packs !== "object" || Array.isArray(packs)) throw new Error("Invalid coin pack catalog");
  for (const [sku, pack] of Object.entries(packs) as [string, {coins:number;amountCents:number}][]) {
    if (!/^[A-Z0-9_]{2,40}$/.test(sku) || !Number.isSafeInteger(pack.coins) || pack.coins < 1 ||
        !Number.isSafeInteger(pack.amountCents) || pack.amountCents < 1) {
      throw new Error("Invalid coin pack configuration");
    }
  }
  return packs;
}
