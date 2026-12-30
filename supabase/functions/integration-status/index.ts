import {
  getAdminClient,
  getCorsHeaders,
  jsonResponse,
  verifyAuthenticatedUser,
} from '../_shared/security.ts';

function configured(name: string): boolean {
  return Boolean((Deno.env.get(name) ?? '').trim());
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  if (req.method !== 'GET' && req.method !== 'POST') return jsonResponse(req, 405, { error: 'Method not allowed.' });
  try {
    const admin = getAdminClient();
    const user = await verifyAuthenticatedUser(req, admin);
    if (!user) return jsonResponse(req, 401, { error: 'Authentication required.' });
    const paypalConfigured = configured('TU_PAYPAL_CLIENT_ID') && configured('TU_PAYPAL_CLIENT_SECRET');
    const paypalWebhookConfigured = configured('TU_PAYPAL_WEBHOOK_ID');
    const livePaymentsFlag = (Deno.env.get('TU_LIVE_PAYMENTS_ENABLED') ?? '').trim().toLowerCase() === 'true';
    const paypalEnv = (Deno.env.get('TU_PAYPAL_ENV') ?? 'sandbox').trim().toLowerCase();
    const livePayoutsFlag = (Deno.env.get('TU_LIVE_PAYOUTS_ENABLED') ?? '').trim().toLowerCase() === 'true';
    const r2Configured = configured('CLOUDFLARE_ACCOUNT_ID') && configured('R2_ACCESS_KEY_ID') &&
      configured('R2_SECRET_ACCESS_KEY') && configured('R2_ENDPOINT') && configured('R2_BUCKET_NAME');
    const liveStreamingConfigured = configured('LIVEKIT_URL') && configured('LIVEKIT_API_KEY') && configured('LIVEKIT_API_SECRET');
    const aiSupportConfigured = configured('GEMINI_API_KEY');
    const emailConfigured = configured('RESEND_API_KEY');
    const missingForPayments: string[] = [];
    if (!configured('TU_PAYPAL_CLIENT_ID')) missingForPayments.push('TU_PAYPAL_CLIENT_ID');
    if (!configured('TU_PAYPAL_CLIENT_SECRET')) missingForPayments.push('TU_PAYPAL_CLIENT_SECRET');
    if (!paypalWebhookConfigured) missingForPayments.push('TU_PAYPAL_WEBHOOK_ID');
    if (!livePaymentsFlag) missingForPayments.push('TU_LIVE_PAYMENTS_ENABLED=true');
    if (paypalEnv !== 'live') missingForPayments.push('TU_PAYPAL_ENV=live');
    const missingForPayouts: string[] = [];
    if (!paypalConfigured) missingForPayouts.push('PayPal provider credentials');
    if (!livePayoutsFlag) missingForPayouts.push('TU_LIVE_PAYOUTS_ENABLED=true');
    missingForPayouts.push('PAYOUT_SETTLEMENT_BACKEND_NOT_DEPLOYED');
    return jsonResponse(req, 200, {
      ok: true,
      supabaseProject: 'zrrswraouvjceoacrkhw',
      supabaseConfigured: configured('SUPABASE_URL'),
      supabaseServiceConfigured: configured('SUPABASE_SERVICE_ROLE_KEY'),
      r2Configured,
      paypalConfigured,
      paypalEnv: paypalConfigured ? (paypalEnv === 'live' ? 'live' : 'sandbox') : 'unconfigured',
      paymentWebhookConfigured: paypalWebhookConfigured,
      livePaymentsFlag,
      livePayoutsFlag,
      livePaymentsEnabled: paypalConfigured && paypalWebhookConfigured && livePaymentsFlag && paypalEnv === 'live',
      livePayoutsEnabled: false,
      liveStreamingProviderConfigured: liveStreamingConfigured,
      liveStreamingEnabled: false,
      missingForLiveStreaming: liveStreamingConfigured ? ['LIVEKIT_PUBLISHER_NOT_DEPLOYED'] : ['LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET'],
      aiSupportConfigured,
      emailConfigured,
      missingForPayments,
      missingForPayouts,
    });
  } catch {
    return jsonResponse(req, 500, { error: 'Integration status could not be checked.' });
  }
});