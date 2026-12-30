import { jsonResponse } from '../_shared/security.ts';

// Deprecated intentionally. The client now uses Supabase Auth signInWithOtp()
// and verifyOtp(type='email'), which establish the real Supabase session.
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
    error: 'Use Supabase Auth signInWithOtp and verifyOtp with the six-digit email code. This legacy endpoint is disabled.',
  });
});
