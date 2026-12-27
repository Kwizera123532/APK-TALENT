import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

export const corsHeaders = {
  "Access-Control-Allow-Origin": Deno.env.get("APP_ALLOWED_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, paypal-request-id",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

export function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

export function env(name: string): string {
  const value = Deno.env.get(name)?.trim();
  if (!value) throw new Error(`Missing server secret: ${name}`);
  return value;
}

export function adminClient(): SupabaseClient {
  return createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function authenticatedUser(req: Request): Promise<{ id: string }> {
  const header = req.headers.get("Authorization") ?? "";
  const token = header.replace(/^Bearer\s+/i, "");
  if (!token || token === header) throw new Error("authentication_required");
  const client = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) throw new Error("invalid_session");
  return { id: data.user.id };
}

export function paypalBaseUrl(): string {
  return env("PAYPAL_MODE") === "live"
    ? "https://api-m.paypal.com"
    : "https://api-m.sandbox.paypal.com";
}

export async function paypalAccessToken(): Promise<string> {
  const id = env("PAYPAL_CLIENT_ID");
  const secret = env("PAYPAL_CLIENT_SECRET");
  const response = await fetch(`${paypalBaseUrl()}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${id}:${secret}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  const data = await response.json();
  if (!response.ok || typeof data.access_token !== "string") {
    throw new Error("paypal_token_request_failed");
  }
  return data.access_token;
}

export async function paypalRequest<T>(
  path: string,
  method: "GET" | "POST",
  payload?: unknown,
  requestId?: string,
): Promise<T> {
  const token = await paypalAccessToken();
  const response = await fetch(`${paypalBaseUrl()}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(requestId ? { "PayPal-Request-Id": requestId } : {}),
    },
    ...(payload ? { body: JSON.stringify(payload) } : {}),
  });
  const data = await response.json();
  if (!response.ok) {
    console.error("PayPal API error", response.status, data?.name ?? "unknown");
    throw new Error("paypal_api_request_failed");
  }
  return data as T;
}

export function money(cents: number): string {
  if (!Number.isSafeInteger(cents) || cents <= 0) throw new Error("invalid_amount");
  return (cents / 100).toFixed(2);
}

export function assertCheckoutEnabled() {
  if (Deno.env.get("PAYPAL_CHECKOUT_ENABLED") !== "true") {
    throw new Error("paypal_checkout_disabled");
  }
  const mode = env("PAYPAL_MODE");
  if (mode !== "sandbox" && mode !== "live") throw new Error("invalid_paypal_mode");
  if (mode === "live" && Deno.env.get("PAYPAL_LIVE_APPROVED") !== "true") {
    throw new Error("paypal_live_not_approved");
  }
}
