import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: cors });

function validEmail(value: unknown): value is string {
  return typeof value === "string" &&
    value.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SECRET_KEY");
  if (!url || !serviceKey) {
    return json({ error: "Account registration service is not configured." }, 503);
  }

  try {
    const body = await req.json();
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    if (!validEmail(email)) return json({ error: "Enter a valid email address." }, 400);
    if (password.length < 8 || password.length > 128) {
      return json({ error: "Password must be between 8 and 128 characters." }, 400);
    }

    const admin = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Existing accounts must be directed to Login before the signup
    // throttle runs. Otherwise repeated attempts to create an already-existing
    // account can misleadingly return 429 instead of the actionable 409.
    const { data: existingUserId, error: lookupError } = await admin.rpc(
      "tu_auth_user_id_by_email",
      { p_email: email },
    );
    if (lookupError) {
      console.error("Talent Unbound account lookup failed:", lookupError.message);
      return json({ error: "We could not check this email address. Please try again." }, 503);
    }
    if (existingUserId) {
      return json({ error: "An account with this email already exists. Please log in instead." }, 409);
    }

    const { data: allowed, error: limitError } = await admin.rpc(
      "tu_signup_otp_allow_request",
      { p_email: email },
    );
    if (limitError) {
      console.error("Signup rate-limit check failed:", limitError.message);
      return json({ error: "We could not start registration. Please try again later." }, 503);
    }
    if (allowed !== true) {
      return json({ error: "Too many registration attempts. Wait 60 seconds before trying again." }, 429);
    }

    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {},
    });
    if (error) {
      if (/already been registered|already exists|duplicate/i.test(error.message)) {
        return json({ error: "An account with this email already exists. Please log in instead." }, 409);
      }
      console.error("Talent Unbound account creation failed:", error.message);
      return json({ error: "We could not create your account. Check your details and try again." }, 400);
    }
    if (!data.user?.id) return json({ error: "Account creation did not return a user." }, 500);

    return json({
      ok: true,
      user_id: data.user.id,
      message: "Account created. You can now log in with your email and password.",
    });
  } catch (error) {
    console.error("tu-email-signup error:", error instanceof Error ? error.message : "unknown error");
    return json({ error: "We could not complete registration. Please try again." }, 500);
  }
});
