import { jsonResponse } from '../_shared/security.ts';

// Deprecated intentionally: account creation and email confirmation must use
// Supabase Auth signUp + verifyOtp(type='signup'), never admin createUser(email_confirm=true).
Deno.serve((req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'access-control-allow-origin': req.headers.get('origin') ?? '*',
        'access-control-allow-methods': 'POST, OPTIONS',
        'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
      },
    });
  }
  return jsonResponse(req, 410, {
    ok: false,
    code: 'DEPRECATED_AUTH_FLOW',
    error: 'Use Supabase Auth signUp and verify the six-digit signup code. This legacy endpoint no longer creates or confirms accounts.',
  });
});
