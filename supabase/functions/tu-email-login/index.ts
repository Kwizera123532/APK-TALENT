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
const encoder = new TextEncoder();

async function digest(email: string, code: string, secret: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(email + ":" + code));
  return [...new Uint8Array(signature)].map((v) => v.toString(16).padStart(2, "0")).join("");
}

function newCode() {
  const limit = Math.floor(0x1_0000_0000 / 1_000_000) * 1_000_000;
  const word = new Uint32Array(1);
  do {
    crypto.getRandomValues(word);
  } while (word[0] >= limit);
  return String(word[0] % 1_000_000).padStart(6, "0");
}

function validEmail(value: unknown): value is string {
  return typeof value === "string" &&
    value.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

const genericMessage = "If an active Talent Unbound account exists for this email, a sign-in code has been sent.";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const resendKey = Deno.env.get("RESEND_API_KEY");
  if (!url || !serviceKey || !resendKey) {
    return json({ error: "Secure email login is not configured." }, 503);
  }

  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
    const body = await req.json();
    const action = body?.action;
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!validEmail(email)) return json({ error: "Enter a valid email address." }, 400);

    if (action === "request") {
      const { data: allowed, error: limitError } = await admin.rpc(
        "tu_signup_otp_allow_request",
        { p_email: email },
      );
      if (limitError) throw limitError;
      if (allowed !== true) {
        return json({ error: "Too many code requests. Wait at least 60 seconds before trying again." }, 429);
      }

      // Check for an existing confirmed user first: admin.generateLink can create users.
      // Keep the public response generic so account existence is not disclosed.
      const { data: accountExists, error: accountError } = await admin.rpc(
        "tu_auth_user_exists",
        { p_email: email },
      );
      if (accountError) throw accountError;
      if (accountExists !== true) {
        return json({ ok: true, message: genericMessage });
      }

      // generateLink now operates only on an existing confirmed account and does not send email.
      const { data: generated, error: generateError } = await admin.auth.admin.generateLink({
        type: "magiclink",
        email,
      });
      if (generateError || !generated?.properties?.hashed_token) {
        return json({ ok: true, message: genericMessage });
      }

      const code = newCode();
      const codeHash = await digest(email, code, serviceKey);
      const { error: storeError } = await admin.from("tu_login_email_otps").upsert({
        email,
        code_hash: codeHash,
        expires_at: new Date(Date.now() + 5 * 60_000).toISOString(),
        attempts: 0,
      }, { onConflict: "email" });
      if (storeError) throw storeError;

      const sent = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: "TALENT UNBOUND <noreply@grseirefugeesports.org>",
          to: [email],
          subject: "Your TALENT UNBOUND sign-in code",
          text: `Your TALENT UNBOUND sign-in code is ${code}. It expires in 5 minutes. Enter it in the app. Never share this code. If you did not request this, ignore this email.`,
          html: `<div style="font-family:Arial,sans-serif;background:#10091b;color:#fff;padding:32px;border-radius:18px;max-width:480px"><div style="color:#ec008c;font-weight:800;letter-spacing:3px">TALENT UNBOUND</div><h2>Your sign-in code</h2><div style="font-size:34px;font-weight:800;letter-spacing:10px;padding:18px 0;color:#ec008c">${code}</div><p>Enter this code in the Talent Unbound app. It expires in 5 minutes.</p><p style="color:#aaa;font-size:12px">Never share this code. If you did not request it, ignore this email.</p></div>`,
        }),
      });

      if (!sent.ok) {
        await admin.from("tu_login_email_otps").delete().eq("email", email);
        console.error("Resend delivery failed with status", sent.status);
        return json({ error: "We could not send the sign-in code right now. Please try again later." }, 502);
      }
      return json({ ok: true, message: "Sign-in code sent. Check your inbox." });
    }

    if (action === "verify") {
      const token = typeof body?.token === "string" ? body.token.trim() : "";
      if (!/^\d{6}$/.test(token)) return json({ error: "Enter the 6-digit sign-in code." }, 400);

      const { data: row, error: readError } = await admin
        .from("tu_login_email_otps")
        .select("code_hash, expires_at, attempts")
        .eq("email", email)
        .maybeSingle();
      if (readError) throw readError;
      if (!row || new Date(row.expires_at).getTime() <= Date.now()) {
        return json({ error: "That code has expired. Request a new one." }, 400);
      }
      if (row.attempts >= 5) {
        return json({ error: "Too many incorrect attempts. Request a new code." }, 429);
      }

      const expected = await digest(email, token, serviceKey);
      if (expected !== row.code_hash) {
        await admin.from("tu_login_email_otps")
          .update({ attempts: Math.min(Number(row.attempts) + 1, 5) })
          .eq("email", email);
        return json({ error: "That code is incorrect. Check your email and try again." }, 400);
      }

      const { data: accountStillExists, error: accountCheckError } = await admin.rpc(
        "tu_auth_user_exists",
        { p_email: email },
      );
      if (accountCheckError) throw accountCheckError;
      if (accountStillExists !== true) {
        await admin.from("tu_login_email_otps").delete().eq("email", email);
        return json({ error: "This account is no longer available for sign-in. Contact support." }, 400);
      }

      const { data: generated, error: generateError } = await admin.auth.admin.generateLink({
        type: "magiclink",
        email,
      });
      const tokenHash = generated?.properties?.hashed_token;
      if (generateError || typeof tokenHash !== "string" || !tokenHash) {
        throw generateError ?? new Error("Could not create a one-time Supabase session token.");
      }

      await admin.from("tu_login_email_otps").delete().eq("email", email);
      return json({ ok: true, token_hash: tokenHash });
    }

    return json({ error: "Unsupported action." }, 400);
  } catch (error) {
    console.error("tu-email-login error", error instanceof Error ? error.message : "unknown error");
    return json({ error: "We could not complete sign-in. Please try again." }, 500);
  }
});
