import {
  getAdminClient,
  getCorsHeaders,
  getUserRoleState,
  jsonResponse,
  verifyAuthenticatedUser,
} from '../_shared/security.ts';

const ALLOWED_PROVIDERS = new Set(['bank_transfer', 'mobile_money', 'paypal_payouts']);
const FORBIDDEN_CREDENTIAL_FIELDS = [
  'cardNumber',
  'card_number',
  'cvv',
  'cvc',
  'pin',
  'password',
  'bankingPassword',
  'banking_password',
  'privateKey',
  'private_key',
  'seedPhrase',
  'seed_phrase',
  'routingNumberFull',
  'ibanFull',
];

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  }

  let admin;
  try {
    admin = getAdminClient();
  } catch {
    return jsonResponse(req, 500, { error: 'Server Supabase configuration is unavailable.' });
  }

  const url = new URL(req.url);

  // GET: Return country-first provider compatibility rules (zero fabricated approvals)
  if (req.method === 'GET') {
    const country = (url.searchParams.get('country') ?? '').trim().toUpperCase();
    let query = admin
      .from('tu_payout_provider_rules')
      .select('id, country_code, provider_key, display_name, currency, enabled, kyc_required, legal_entity_approved, min_payout_cents, provider_fee_note, notes')
      .order('country_code', { ascending: true })
      .order('provider_key', { ascending: true });

    if (/^[A-Z]{2}$/.test(country)) {
      query = query.eq('country_code', country);
    }

    const { data, error } = await query;
    if (error) {
      return jsonResponse(req, 503, {
        ok: false,
        code: 'MIGRATION_PENDING',
        items: [],
        error: 'Payout provider rules table is not migrated yet.',
      });
    }
    return jsonResponse(req, 200, { ok: true, country: country || 'ALL', items: data ?? [] });
  }

  if (req.method !== 'POST') {
    return jsonResponse(req, 405, { error: 'Method not allowed. Use GET or POST.' });
  }

  const user = await verifyAuthenticatedUser(req, admin);
  if (!user) {
    return jsonResponse(req, 401, { error: 'Authentication required to configure payout settings.' });
  }

  const roleState = await getUserRoleState(admin, user.userId);
  if (roleState.suspended) {
    return jsonResponse(req, 403, { error: 'Suspended accounts cannot connect payout accounts.' });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

  // Strictly reject any raw card numbers, CVVs, banking passwords, or private keys
  for (const field of FORBIDDEN_CREDENTIAL_FIELDS) {
    if (field in body && body[field] !== undefined && body[field] !== null && String(body[field]).trim() !== '') {
      return jsonResponse(req, 400, {
        ok: false,
        code: 'RAW_CREDENTIALS_FORBIDDEN',
        error:
          'Never submit card numbers, CVVs, banking passwords, or private keys. Talent Unbound uses provider-hosted KYC onboarding only.',
      });
    }
  }

  const action = String(body.action ?? 'create_onboarding_intent').trim();

  if (action === 'list_my_accounts') {
    const { data, error } = await admin
      .from('tu_creator_payout_accounts')
      .select('id, country_code, currency, provider_key, destination_masked, account_holder_name, verification_status, onboarding_url, kyc_provider, is_default, connection_fee_cents, updated_at')
      .eq('user_id', user.userId)
      .order('created_at', { ascending: false });

    if (error) {
      return jsonResponse(req, 503, {
        ok: false,
        code: 'MIGRATION_PENDING',
        items: [],
        error: 'Payout accounts table is not migrated yet.',
      });
    }
    return jsonResponse(req, 200, { ok: true, items: data ?? [] });
  }

  if (action === 'create_onboarding_intent') {
    const countryCode = String(body.countryCode ?? '').trim().toUpperCase();
    const providerKey = String(body.providerKey ?? '').trim().toLowerCase();
    const currency = String(body.currency ?? 'USD').trim().toUpperCase();
    const accountHolderName = String(body.accountHolderName ?? '').trim().slice(0, 120);
    const destinationMasked = String(body.destinationMasked ?? '').trim().slice(0, 120);

    if (providerKey === 'crypto_binance_pay') {
      return jsonResponse(req, 403, {
        ok: false,
        code: 'CRYPTO_ADAPTER_DISABLED',
        error: 'Crypto / Binance Pay payouts are currently disabled pending legal, licensing, and AML review.',
      });
    }

    if (!/^[A-Z]{2}$/.test(countryCode) || !/^[A-Z]{3}$/.test(currency) || !ALLOWED_PROVIDERS.has(providerKey)) {
      return jsonResponse(req, 400, { ok: false, error: 'Select a valid country, currency, and supported payout provider.' });
    }

    if (accountHolderName.length < 2 || destinationMasked.length < 2) {
      return jsonResponse(req, 400, {
        ok: false,
        error: 'Account holder name and masked destination label (e.g., ****1234 or user@domain) are required.',
      });
    }

    const { data: rule } = await admin
      .from('tu_payout_provider_rules')
      .select('enabled, legal_entity_approved, display_name')
      .eq('country_code', countryCode)
      .eq('provider_key', providerKey)
      .eq('currency', currency)
      .maybeSingle();

    if (!rule) {
      return jsonResponse(req, 400, {
        ok: false,
        code: 'UNSUPPORTED_CORRIDOR',
        error: `${providerKey} in ${countryCode} (${currency}) is not listed as a supported payout corridor.`,
      });
    }

    const livePayoutsEnabled = (Deno.env.get('TU_LIVE_PAYOUTS_ENABLED') ?? 'false').toLowerCase() === 'true';
    if (!rule.enabled || !rule.legal_entity_approved || !livePayoutsEnabled) {
      return jsonResponse(req, 503, {
        ok: false,
        code: 'PROVIDER_NOT_CONFIGURED',
        connectionFeeCents: 0,
        error: `${rule.display_name} for ${countryCode} (${currency}) is paused until provider KYB onboarding and TU_LIVE_PAYOUTS_ENABLED=true are approved. Zero connection fee is charged.`,
      });
    }

    const { data: inserted, error: insertErr } = await admin
      .from('tu_creator_payout_accounts')
      .insert({
        user_id: user.userId,
        country_code: countryCode,
        currency,
        provider_key: providerKey,
        destination_masked: destinationMasked,
        account_holder_name: accountHolderName,
        verification_status: 'PENDING_PROVIDER_KYC',
        kyc_provider: rule.display_name,
        connection_fee_cents: 0,
      })
      .select('id, country_code, currency, provider_key, destination_masked, verification_status, connection_fee_cents')
      .single();

    if (insertErr) {
      return jsonResponse(req, 500, { ok: false, error: insertErr.message });
    }

    return jsonResponse(req, 201, {
      ok: true,
      account: inserted,
      connectionFeeCents: 0,
      message: 'Payout onboarding request recorded. Complete provider-hosted KYC verification before payouts unlock.',
    });
  }

  return jsonResponse(req, 400, { ok: false, error: `Unsupported payout onboarding action: ${action}` });
});
