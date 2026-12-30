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
const genericSentMessage =
  "If a verified Talent Unbound account exists for this email, a 6-digit login code has been sent from TALENT UNBOUND <noreply@grseirefugeesports.org>. Check your inbox and spam folder.";

function validEmail(value: unknown): value is string {
  return typeof value === "string" &&
    value.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function digest(email: string, code: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(`login:${email}:${code}`));
  return [...new Uint8Array(signature)].map((v) => v.toString(16).padStart(2, "0")).join("");
}

function newSixDigitCode(): string {
  const limit = Math.floor(0x1_0000_0000 / 1_000_000) * 1_000_000;
  const word = new Uint32Array(1);
  do {
    crypto.getRandomValues(word);
  } while (word[0] >= limit);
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
  if (!url || !serviceKey) {
    return json({ error: "Email verification login service is not configured." }, 503);
  }

  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
    const body = await req.json();
    const action = String(body?.action ?? "").trim().toLowerCase();
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!validEmail(email)) return json({ error: "Enter a valid email address." }, 400);

    if (action === "request") {
      if (!resendKey) {
        return json({
          error:
            "Verification email sender (RESEND_API_KEY) is not configured in Supabase Edge Function Secrets.",
        }, 503);
      }

      const { data: allowed, error: limitError } = await admin.rpc(
        "tu_signup_otp_allow_request",
        { p_email: email },
      );
      if (limitError) throw limitError;
      if (allowed !== true) {
        return json({
          error: "Too many code requests. Wait at least 60 seconds before trying again.",
        }, 429);
      }

      const { data: userId, error: userError } = await admin.rpc(
        "tu_auth_user_id_by_email",
        { p_email: email },
      );
      if (userError) throw userError;
      if (!userId) return json({ ok: true, sender: OFFICIAL_SENDER, message: genericSentMessage });

      const code = newSixDigitCode();
      const codeHash = await digest(email, code, serviceKey);
      const { error: storeError } = await admin.from("tu_login_otps").upsert({
        email,
        code_hash: codeHash,
        expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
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
          subject: "Your TALENT UNBOUND verification code",
          text: `Your TALENT UNBOUND login verification code is ${code}. It expires in 10 minutes. Never share this code. If you did not request it, ignore this email.`,
          html: `<div style="font-family:Arial,sans-serif;background:#10091b;color:#fff;padding:32px;border-radius:18px;max-width:480px"><div style="color:#ec008c;font-weight:800;letter-spacing:3px">TALENT UNBOUND</div><h2>Your verification code</h2><div style="font-size:34px;font-weight:800;letter-spacing:10px;padding:18px 0;color:#ec008c">${code}</div><p>Enter this 6-digit code in the Talent Unbound app to sign in. It expires in 10 minutes.</p><p style="color:#aaa;font-size:12px">Sent by ${OFFICIAL_SENDER}. Never share this code. If you did not request it, ignore this email.</p></div>`,
        }),
      });

      if (!sent.ok) {
        await admin.from("tu_login_otps").delete().eq("email", email);
        console.error(
          "tu-email-login Resend delivery failed with status",
          sent.status,
          "Verify grseirefugeesports.org DNS records in Resend.",
        );
        return json({
          error:
            "Could not deliver the verification code from noreply@grseirefugeesports.org. Confirm RESEND_API_KEY and domain DNS verification in Resend.",
        }, 502);
      }

      return json({
        ok: true,
        sender: OFFICIAL_SENDER,
        message: genericSentMessage,
      });
    }

    if (action === "verify") {
      const token = typeof body?.token === "string" ? body.token.replace(/\D/g, "").trim() : "";
      if (!/^\d{6}$/.test(token)) {
        return json({ error: "Enter the exact 6-digit verification code from your email." }, 400);
      }

      const { data: row, error: readError } = await admin
        .from("tu_login_otps")
        .select("code_hash, expires_at, attempts")
        .eq("email", email)
        .maybeSingle();
      if (readError) throw readError;
      if (!row || new Date(row.expires_at).getTime() <= Date.now()) {
        return json({ error: "That verification code has expired. Request a new code." }, 400);
      }
      if (Number(row.attempts) >= 5) {
        return json({ error: "Too many incorrect attempts. Request a new code." }, 429);
      }

      const expected = await digest(email, token, serviceKey);
      if (!timingSafeEqual(expected, String(row.code_hash ?? ""))) {
        await admin.from("tu_login_otps")
          .update({ attempts: Math.min(Number(row.attempts) + 1, 5) })
          .eq("email", email);
        return json({ error: "That code is incorrect. Check your newest email and try again." }, 400);
      }

      await admin.from("tu_login_otps").delete().eq("email", email);

      const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
        type: "magiclink",
        email,
      });
      if (linkError || !linkData?.properties?.hashed_token) {
        throw linkError ?? new Error("Failed generating verified session link.");
      }

      return json({
        ok: true,
        email,
        type: "magiclink",
        token_hash: linkData.properties.hashed_token,
      });
    }

    return json({ error: "Unsupported action. Use request or verify." }, 400);
  } catch (error) {
    console.error("tu-email-login error:", error instanceof Error ? error.message : "unknown error");
    return json({ error: "We could not complete email verification. Please try again." }, 500);
  }
});
