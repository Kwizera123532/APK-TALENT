import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const OFFICIAL_SENDER = "TALENT UNBOUND <noreply@grseirefugeesports.org>";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Content-Type": "application/json",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: cors });
const encoder = new TextEncoder();
const genericMessage =
  "If an active Talent Unbound account exists for this email, a 6-digit reset code has been sent from TALENT UNBOUND <noreply@grseirefugeesports.org>.";

function validEmail(value: unknown): value is string {
  return typeof value === "string" &&
    value.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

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

function timingSafeEqual(a: string, b: string): boolean {
  const bytesA = encoder.encode(a);
  const bytesB = encoder.encode(b);
  if (bytesA.length !== bytesB.length) return false;
  let diff = 0;
  for (let i = 0; i < bytesA.length; i += 1) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

function newCode() {
  const limit = Math.floor(0x1_0000_0000 / 1_000_000) * 1_000_000;
  const word = new Uint32Array(1);
  do { crypto.getRandomValues(word); } while (word[0] >= limit);
  return String(word[0] % 1_000_000).padStart(6, "0");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SECRET_KEY");
  const resendKey = Deno.env.get("RESEND_API_KEY");

  if (req.method === "GET") {
    return json({
      ok: true,
      backendReady: Boolean(url && serviceKey),
      emailProviderReady: Boolean(resendKey),
      sender: OFFICIAL_SENDER,
    });
  }
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  if (!url || !serviceKey) return json({ error: "Password recovery service is not configured." }, 503);

  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
    const body = await req.json();
    const action = body?.action;
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!validEmail(email)) return json({ error: "Enter a valid email address." }, 400);

    if (action === "request") {
      if (!resendKey) return json({ error: "Password recovery email is not configured. Please contact support." }, 503);

      const { data: allowed, error: limitError } = await admin.rpc(
        "tu_signup_otp_allow_request",
        { p_email: email },
      );
      if (limitError) throw limitError;
      if (allowed !== true) {
        return json({ error: "Too many code requests. Wait at least 60 seconds before trying again." }, 429);
      }

      const { data: userId, error: userError } = await admin.rpc(
        "tu_auth_user_id_by_email",
        { p_email: email },
      );
      if (userError) throw userError;
      if (!userId) return json({ ok: true, message: genericMessage });

      const code = newCode();
      const codeHash = await digest(email, code, serviceKey);
      const { error: storeError } = await admin.from("tu_password_reset_otps").upsert({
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
          from: OFFICIAL_SENDER,
          to: [email],
          subject: "Your TALENT UNBOUND password reset code",
          text: `Your TALENT UNBOUND password reset code is ${code}. It expires in 5 minutes. Enter this code in the app to choose a new password. Never share this code. If you did not request this, ignore this email.`,
          html: `<div style="font-family:Arial,sans-serif;background:#0B0618;color:#ffffff;padding:32px;border-radius:18px;max-width:480px;border:1px solid #7B2CBF"><div style="color:#FF2D95;font-weight:800;letter-spacing:3px">TALENT UNBOUND</div><h2 style="margin:12px 0 8px">Reset your password</h2><div style="font-size:34px;font-weight:800;letter-spacing:10px;padding:18px 0;color:#FF2D95">${code}</div><p style="color:#e5dcf5">Enter this 6-digit code in the Talent Unbound app to choose a new password. It expires in 5 minutes.</p><p style="color:#a89bb8;font-size:12px">Sent by ${OFFICIAL_SENDER}. Never share this code. If you did not request it, ignore this email.</p></div>`,
        }),
      });

      if (!sent.ok) {
        await admin.from("tu_password_reset_otps").delete().eq("email", email);
        if (sent.status === 429) {
          return json({ error: "Email delivery rate limit reached. Please wait a minute and try again." }, 429);
        }
        console.error("Password reset email delivery failed with status", sent.status);
        return json({ error: "We could not send the reset code right now. Please try again later." }, 502);
      }
      return json({ ok: true, message: genericMessage });
    }

    if (action === "reset") {
      const token = typeof body?.token === "string" ? body.token.trim() : "";
      const newPassword = typeof body?.new_password === "string" ? body.new_password : "";
      if (!/^\d{6}$/.test(token)) return json({ error: "Enter the 6-digit code from your email." }, 400);
      if (newPassword.length < 8 || newPassword.length > 128) {
        return json({ error: "New password must be between 8 and 128 characters." }, 400);
      }

      const { data: row, error: readError } = await admin
        .from("tu_password_reset_otps")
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
      if (!timingSafeEqual(expected, String(row.code_hash ?? ""))) {
        await admin.from("tu_password_reset_otps")
          .update({ attempts: Math.min(Number(row.attempts) + 1, 5) })
          .eq("email", email);
        return json({ error: "That code is incorrect. Check your email and try again." }, 400);
      }

      const { data: userId, error: userError } = await admin.rpc(
        "tu_auth_user_id_by_email",
        { p_email: email },
      );
      if (userError) throw userError;
      if (!userId) {
        await admin.from("tu_password_reset_otps").delete().eq("email", email);
        return json({ error: genericMessage }, 400);
      }

      const { error: updateError } = await admin.auth.admin.updateUserById(userId, {
        password: newPassword,
        email_confirm: true,
      });
      if (updateError) throw updateError;

      await admin.from("tu_password_reset_otps").delete().eq("email", email);
      return json({ ok: true, message: "Password updated successfully. Log in with your new password." });
    }

    return json({ error: "Unsupported password recovery action." }, 400);
  } catch (error) {
    console.error("tu-password-reset error:", error instanceof Error ? error.message : "unknown error");
    return json({ error: "We could not complete password recovery. Please try again." }, 500);
  }
});
