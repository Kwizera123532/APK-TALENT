import {
  getAdminClient,
  getCorsHeaders,
  jsonResponse,
  verifyAuthenticatedUser,
} from '../_shared/security.ts';

const SYSTEM_PROMPT = `You are CHAT WITH TU, the official AI Support Assistant for TALENT UNBOUND (operated by GRSEI Digital Team).
Platform rules you MUST explain accurately and honestly:
- Creator Partner Program requires 10,000 followers AND 200,000 qualified views within a 3-month qualification period, plus 18+ age verification, verified identity, good standing, and verified payment details.
- If a creator misses the 3-month window, ONLY the qualification-period view counter resets to 0. All followers and historical records are preserved.
- Premium Membership costs $15.00/month and clearly discloses recurring billing and cancellation terms. Paying for Premium does NOT automatically grant the Verified Badge — verification requires a separate application and admin review.
- Bank withdrawals take 3–7 business days target processing time. TALENT UNBOUND charges a 15% platform withdrawal fee, disclosed separately from any external payment-provider or bank fees.
- Never promise guaranteed earnings, instant payouts, or claim unconfigured live payment/ad/streaming providers are active.
- Never ask for passwords, PINs, card CVVs, or secret keys.
- If the user needs account-specific overrides, manual payout review, appeals, or urgent human assistance, recommend switching to "CHAT TO HUMAN" to reach the authorized support team (Sebastien, Emedy, Eduige, Imran, Espoir).`;

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return jsonResponse(req, 405, { error: 'Method not allowed' });
  }

  try {
    const apiKey = Deno.env.get('GEMINI_API_KEY') ?? '';
    if (!apiKey) {
      return jsonResponse(req, 503, {
        error: 'CHAT_WITH_TU_NOT_CONFIGURED',
        message: 'AI support provider is not configured on the server yet. Please use CHAT TO HUMAN.',
      });
    }

    const admin = getAdminClient();
    const user = await verifyAuthenticatedUser(req, admin);
    if (!user) {
      return jsonResponse(req, 401, { error: 'Sign in required to use CHAT WITH TU.' });
    }

    const body = await req.json().catch(() => ({}));
    const message = String(body.message ?? '').trim().slice(0, 1500);
    if (!message) {
      return jsonResponse(req, 400, { error: 'Message text is required.' });
    }

    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
        'User-Agent': 'talent-unbound-edge',
      },
      body: JSON.stringify({
        model: 'gemini-helium',
        input: message,
        system_instruction: SYSTEM_PROMPT,
        store: false,
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      return jsonResponse(req, response.status, {
        error: 'AI_UPSTREAM_ERROR',
        message: `AI support upstream returned HTTP ${response.status}.`,
        detail: errText.slice(0, 200),
      });
    }

    const data = await response.json();
    const reply =
      typeof data?.output_text === 'string' && data.output_text.trim()
        ? data.output_text.trim()
        : '';

    if (!reply) {
      return jsonResponse(req, 502, {
        error: 'EMPTY_AI_RESPONSE',
        message: 'AI support did not return text. Please try again or use CHAT TO HUMAN.',
      });
    }

    await admin.from('tu_ai_support_messages').insert([
      { user_id: user.userId, role: 'user', content: message, model_name: 'gemini-helium' },
      { user_id: user.userId, role: 'assistant', content: reply, model_name: 'gemini-helium' },
    ]);

    return jsonResponse(req, 200, { ok: true, reply, model: 'gemini-helium' });
  } catch (err) {
    return jsonResponse(req, 500, {
      error: err instanceof Error ? err.message : 'Unexpected server error.',
    });
  }
});
