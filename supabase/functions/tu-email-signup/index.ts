import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });
const encoder = new TextEncoder();

async function digest(email: string, code: string, secret: string) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(email + ":" + code));
  return [...new Uint8Array(signature)].map((v) => v.toString(16).padStart(2, "0")).join("");
}
function newCode() {
  const max = 0xffffffff - (0xffffffff % 1_000_000);
  const word = new Uint32Array(1);
  do { crypto.getRandomValues(word); } while (word[0] >= max);
  return String(word[0] % 1_000_000).padStart(6, "0");
}
function validEmail(value: unknown): value is string {
  return typeof value === "string" && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const resendKey = Deno.env.get("RESEND_API_KEY");
  if (!url || !serviceKey || !resendKey) return json({ error: "Signup email service is not configured yet." }, 503);

  const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  try {
    const body = await req.json();
    const action = body?.action;
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!validEmail(email)) return json({ error: "Enter a valid email address." }, 400);

    if (action === "request" || action === "resend") {
      const displayName = typeof body?.display_name === "string" ? body.display_name.trim().slice(0, 80) : "";
      if (action === "request" && displayName.length < 2) return json({ error: "Enter a valid display name." }, 400);
      const { data: existing } = await admin.from("tu_signup_email_otps").select("resend_after, display_name").eq("email", email).maybeSingle();
      if (existing && new Date(existing.resend_after).getTime() > Date.now()) {
        return json({ error: "Please wait before requesting another code." }, 429);
      }
      const code = newCode();
      const codeHash = await digest(email, code, serviceKey);
      const { error: storeError } = await admin.from("tu_signup_email_otps").upsert({
        email, code_hash: codeHash, display_name: action === "resend" ? (existing?.display_name || "Talent Unbound member") : displayName,
        expires_at: new Date(Date.now() + 5 * 60_000).toISOString(),
        resend_after: new Date(Date.now() + 60_000).toISOString(), attempts: 0,
      }, { onConflict: "email" });
      if (storeError) throw storeError;
      const sent = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { "Authorization": `Bearer ${resendKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: "TALENT UNBOUND <noreply@grseirefugeesports.org>",
          to: [email],
          subject: "Your TALENT UNBOUND verification code",
          text: `Your TALENT UNBOUND verification code is ${code}. It expires in 5 minutes. Enter it in the app. Never share this code. If you did not request this, ignore this email.`,
          html: `<div style="font-family:Arial,sans-serif;background:#10091b;color:#fff;padding:32px;border-radius:18px;max-width:480px"><div style="color:#ec008c;font-weight:800;letter-spacing:3px">TALENT UNBOUND</div><h2>Your verification code</h2><div style="font-size:34px;font-weight:800;letter-spacing:10px;padding:18px 0;color:#ec008c">${code}</div><p>Enter this code in the Talent Unbound app. It expires in 5 minutes.</p><p style="color:#aaa;font-size:12px">Never share this code. If you did not request it, ignore this email.</p></div>`,
        }),
      });
      if (!sent.ok) {
        await admin.from("tu_signup_email_otps").delete().eq("email", email);
        const detail = await sent.text();
        console.error("Resend delivery failed", sent.status, detail);
        return json({ error: "We could not send the email right now. Please try again later." }, 502);
      }
      return json({ ok: true, message: "Verification code sent." });
    }

    if (action === "verify") {
      const token = typeof body?.token === "string" ? body.token : "";
      const password = typeof body?.password === "string" ? body.password : "";
      if (!/^\d{6}$/.test(token)) return json({ error: "Enter the 6-digit code." }, 400);
      if (password.length < 8 || password.length > 128) return json({ error: "Password must be at least 8 characters." }, 400);
      const { data: row, error: readError } = await admin.from("tu_signup_email_otps").select("*").eq("email", email).maybeSingle();
      if (readError) throw readError;
      if (!row || new Date(row.expires_at).getTime() <= Date.now()) return json({ error: "That code has expired. Request a new one." }, 400);
      if (row.attempts >= 5) return json({ error: "Too many incorrect attempts. Request a new code." }, 429);
      const expected = await digest(email, token, serviceKey);
      if (expected !== row.code_hash) {
        await admin.from("tu_signup_email_otps").update({ attempts: row.attempts + 1 }).eq("email", email);
        return json({ error: "That code is incorrect. Check your email and try again." }, 400);
      }
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email, password, email_confirm: true, user_metadata: { display_name: row.display_name },
      });
      if (createError) {
        if (/already been registered|already exists/i.test(createError.message)) return json({ error: "An account already exists for this email. Please log in instead." }, 409);
        throw createError;
      }
      await admin.from("tu_signup_email_otps").delete().eq("email", email);
      return json({ ok: true, user_id: created.user.id });
    }
    return json({ error: "Unsupported action." }, 400);
  } catch (error) {
    console.error("tu-email-signup error", error);
    return json({ error: "We could not complete signup. Please try again." }, 500);
  }
});
