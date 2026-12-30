import {
  getAdminClient,
  getCorsHeaders,
  jsonResponse,
  sha256ShortHash,
  timingSafeEqual,
  verifyAuthenticatedUser,
} from '../_shared/security.ts';

const OFFICIAL_OWNER_EMAIL = 'sebastien@grseirefugeesports.org';

/**
 * One-time, server-side Official Super Admin bootstrap endpoint.
 *
 * SECURITY REQUIREMENTS:
 * 1. Caller MUST have a verified Supabase Auth session (valid Bearer JWT).
 * 2. Caller's email MUST be verified (`email_confirmed_at` present).
 * 3. Caller's email MUST match `sebastien@grseirefugeesports.org`.
 * 4. Caller MUST provide the exact server-side secret `TU_SUPER_ADMIN_BOOTSTRAP_TOKEN`
 *    (verified in constant time).
 * 5. Succeeds AT MOST ONCE — permanently locked via `tu_super_admin_bootstrap`.
 * 6. Writes an immutable audit log entry.
 */
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return jsonResponse(req, 405, { error: 'Method not allowed. Use POST.' });
  }

  let admin;
  try {
    admin = getAdminClient();
  } catch {
    return jsonResponse(req, 500, { error: 'Server Supabase configuration is unavailable.' });
  }

  const bootstrapToken = (Deno.env.get('TU_SUPER_ADMIN_BOOTSTRAP_TOKEN') ?? '').trim();
  if (!bootstrapToken || bootstrapToken.length < 24) {
    return jsonResponse(req, 503, {
      ok: false,
      code: 'BOOTSTRAP_TOKEN_NOT_CONFIGURED',
      error:
        'Super Admin bootstrap is locked until TU_SUPER_ADMIN_BOOTSTRAP_TOKEN (min 24 chars) is configured in Supabase Edge Function secrets.',
    });
  }

  const actor = await verifyAuthenticatedUser(req, admin);
  if (!actor) {
    return jsonResponse(req, 401, {
      ok: false,
      error: 'Sign in with your verified Supabase Auth account first.',
    });
  }

  // Verify email confirmation status directly from Supabase Auth Admin API
  const { data: authUserData, error: authErr } = await admin.auth.admin.getUserById(actor.userId);
  if (authErr || !authUserData?.user) {
    return jsonResponse(req, 401, { ok: false, error: 'Unable to verify Supabase Auth account.' });
  }

  const emailConfirmed = Boolean(authUserData.user.email_confirmed_at);
  const actualEmail = (authUserData.user.email ?? '').trim().toLowerCase();
  const actorHash = `usr_${await sha256ShortHash(actor.userId)}`;

  if (!emailConfirmed) {
    await admin.from('tu_audit_logs').insert({
      action: 'SUPER_ADMIN_BOOTSTRAP_DENIED',
      actor_hash: actorHash,
      actor_role: 'USER',
      target_type: 'SYSTEM',
      target_id: 'official_owner',
      outcome: 'DENIED',
      note: 'Email address not yet verified in Supabase Auth.',
    });
    return jsonResponse(req, 403, {
      ok: false,
      code: 'EMAIL_NOT_VERIFIED',
      error: 'Please verify your email address in Supabase Auth before claiming SUPER_ADMIN.',
    });
  }

  if (actualEmail !== OFFICIAL_OWNER_EMAIL) {
    await admin.from('tu_audit_logs').insert({
      action: 'SUPER_ADMIN_BOOTSTRAP_DENIED',
      actor_hash: actorHash,
      actor_role: 'USER',
      target_type: 'SYSTEM',
      target_id: 'official_owner',
      outcome: 'DENIED',
      note: 'Caller email does not match official owner identity.',
    });
    return jsonResponse(req, 403, {
      ok: false,
      code: 'OWNER_EMAIL_MISMATCH',
      error: 'This bootstrap endpoint is restricted to the official TALENT UNBOUND owner account.',
    });
  }

  let body: { bootstrapToken?: string } = {};
  try {
    body = (await req.json()) as { bootstrapToken?: string };
  } catch {
    return jsonResponse(req, 400, { ok: false, error: 'Invalid JSON request body.' });
  }

  const suppliedToken = String(body.bootstrapToken ?? '').trim();
  if (!suppliedToken || !timingSafeEqual(suppliedToken, bootstrapToken)) {
    await admin.from('tu_audit_logs').insert({
      action: 'SUPER_ADMIN_BOOTSTRAP_DENIED',
      actor_hash: actorHash,
      actor_role: 'USER',
      target_type: 'SYSTEM',
      target_id: 'official_owner',
      outcome: 'DENIED',
      note: 'Invalid bootstrap token supplied.',
    });
    return jsonResponse(req, 403, {
      ok: false,
      code: 'INVALID_BOOTSTRAP_TOKEN',
      error: 'Invalid Super Admin bootstrap token.',
    });
  }

  // Check atomic one-time lock (never re-claim once set!)
  const { data: existingLock } = await admin
    .from('tu_super_admin_bootstrap')
    .select('claimed_user_id, claimed_at')
    .eq('id', 'official_owner')
    .maybeSingle();

  if (existingLock) {
    const isClaimedByActor = existingLock.claimed_user_id === actor.userId;
    const { data: currentRoleRow } = await admin
      .from('tu_user_roles')
      .select('role')
      .eq('user_id', actor.userId)
      .maybeSingle();
    const roleVerified = isClaimedByActor && currentRoleRow?.role === 'SUPER_ADMIN';
    return jsonResponse(req, 409, {
      ok: false,
      code: 'ALREADY_BOOTSTRAPPED',
      claimedByCurrentUser: isClaimedByActor,
      roleVerified,
      error: roleVerified
        ? 'Official SUPER_ADMIN is already assigned to your verified account and the bootstrap endpoint is permanently locked.'
        : 'Official SUPER_ADMIN has already been claimed and the bootstrap endpoint is permanently locked.',
    });
  }

  const emailHash = `eml_${await sha256ShortHash(actualEmail)}`;

  // Prefer the atomic database RPC when migration 20261228234600 is deployed.
  const { error: rpcErr } = await admin.rpc('tu_claim_super_admin_bootstrap', {
    p_user_id: actor.userId,
    p_email_hash: emailHash,
    p_actor_hash: actorHash,
  });

  if (rpcErr) {
    const rpcMsg = `${rpcErr.code ?? ''} ${rpcErr.message ?? ''}`.toLowerCase();
    const rpcMissing =
      rpcMsg.includes('pgrst202') ||
      rpcMsg.includes('42883') ||
      rpcMsg.includes('could not find the function') ||
      rpcMsg.includes('does not exist');

    if (!rpcMissing) {
      return jsonResponse(req, 409, {
        ok: false,
        code: 'BOOTSTRAP_LOCK_CONFLICT',
        error: 'Bootstrap was already completed or rejected by database constraints.',
      });
    }

    // Fallback: two-step lock + role upsert with rollback if role write fails.
    const { error: lockErr } = await admin.from('tu_super_admin_bootstrap').insert({
      id: 'official_owner',
      claimed_user_id: actor.userId,
      claimed_email_hash: emailHash,
      bootstrap_method: 'SERVER_TOKEN_VERIFIED',
    });

    if (lockErr) {
      return jsonResponse(req, 409, {
        ok: false,
        code: 'BOOTSTRAP_LOCK_CONFLICT',
        error: 'Bootstrap was already completed concurrently.',
      });
    }

    const { error: roleErr } = await admin.from('tu_user_roles').upsert({
      user_id: actor.userId,
      role: 'SUPER_ADMIN',
      assigned_by: actor.userId,
      updated_at: new Date().toISOString(),
    });

    if (roleErr) {
      await admin
        .from('tu_super_admin_bootstrap')
        .delete()
        .eq('id', 'official_owner')
        .eq('claimed_user_id', actor.userId);
      return jsonResponse(req, 500, {
        ok: false,
        error: 'Role assignment failed and bootstrap lock was rolled back. Check server logs and retry.',
      });
    }

    await admin.from('tu_audit_logs').insert({
      action: 'SUPER_ADMIN_BOOTSTRAPPED',
      actor_hash: actorHash,
      actor_role: 'SUPER_ADMIN',
      target_type: 'USER',
      target_id: actorHash,
      outcome: 'ALLOWED',
      note: 'Official Platform Owner SUPER_ADMIN claimed via one-time server bootstrap.',
    });
  }

  return jsonResponse(req, 200, {
    ok: true,
    role: 'SUPER_ADMIN',
    email: OFFICIAL_OWNER_EMAIL,
    message:
      'Official SUPER_ADMIN role assigned and bootstrap permanently locked. Enroll MFA (TOTP) before performing sensitive actions.',
  });
});
