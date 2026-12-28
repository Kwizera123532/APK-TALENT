import {
  getAdminClient,
  getCorsHeaders,
  getUserRoleState,
  jsonResponse,
  ROLE_RANK,
  verifyAuthenticatedUser,
} from '../_shared/security.ts';

const PARTNER_MIN_FOLLOWERS = 10_000;
const PARTNER_MIN_QUALIFIED_VIEWS = 200_000;

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return jsonResponse(req, 405, { error: 'Method not allowed' });
  }

  try {
    const admin = getAdminClient();
    const user = await verifyAuthenticatedUser(req, admin);
    if (!user) {
      return jsonResponse(req, 401, { error: 'Unauthorized' });
    }

    const roleState = await getUserRoleState(admin, user.userId);
    if (roleState.suspended) {
      return jsonResponse(req, 403, { error: 'Suspended accounts cannot access Partner Program actions.' });
    }

    const body = await req.json().catch(() => ({}));
    const action = typeof body.action === 'string' ? body.action : 'STATUS';

    if (action === 'ROLLOVER_CHECK' || action === 'STATUS') {
      const followersCount = Number.isFinite(body.followersCount) ? Math.max(0, Math.floor(body.followersCount)) : 0;
      await admin.rpc('tu_rollover_qualification_period', {
        p_user_id: user.userId,
        p_followers: followersCount,
      });

      const { data: periods } = await admin
        .from('tu_qualification_periods')
        .select('*')
        .eq('user_id', user.userId)
        .order('window_end', { ascending: false })
        .limit(12);

      const { data: applications } = await admin
        .from('tu_partner_applications')
        .select('*')
        .eq('user_id', user.userId)
        .order('created_at', { ascending: false })
        .limit(10);

      return jsonResponse(req, 200, {
        ok: true,
        activePeriod: periods?.find((p) => p.status === 'ACTIVE') ?? null,
        history: periods?.filter((p) => p.status !== 'ACTIVE') ?? [],
        applications: applications ?? [],
      });
    }

    if (action === 'APPLY') {
      const { data: ageId } = await admin
        .from('tu_age_identity_verifications')
        .select('is_adult_declared, identity_status')
        .eq('user_id', user.userId)
        .maybeSingle();

      if (!ageId?.is_adult_declared || ageId?.identity_status !== 'VERIFIED') {
        return jsonResponse(req, 403, {
          error: '18+ age verification and verified identity are required before applying for the Creator Partner Program.',
        });
      }

      const { data: activePeriod } = await admin
        .from('tu_qualification_periods')
        .select('*')
        .eq('user_id', user.userId)
        .eq('status', 'ACTIVE')
        .order('window_end', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!activePeriod) {
        return jsonResponse(req, 400, { error: 'No active 3-month qualification period found.' });
      }

      if (
        activePeriod.followers_snapshot < PARTNER_MIN_FOLLOWERS ||
        activePeriod.period_qualified_views < PARTNER_MIN_QUALIFIED_VIEWS
      ) {
        return jsonResponse(req, 400, {
          error: `Requires at least ${PARTNER_MIN_FOLLOWERS.toLocaleString()} followers and ${PARTNER_MIN_QUALIFIED_VIEWS.toLocaleString()} qualified views inside the current 3-month period.`,
        });
      }

      const { data: inserted, error } = await admin
        .from('tu_partner_applications')
        .insert({
          user_id: user.userId,
          qualification_period_id: activePeriod.id,
          followers_at_apply: activePeriod.followers_snapshot,
          qualified_views_at_apply: activePeriod.period_qualified_views,
          identity_verified: true,
          payment_account_verified: Boolean(body.paymentAccountVerified),
          status: 'PENDING',
        })
        .select()
        .single();

      if (error) {
        return jsonResponse(req, 500, { error: error.message });
      }

      return jsonResponse(req, 201, { ok: true, application: inserted });
    }

    if (action === 'ADMIN_REVIEW') {
      if (ROLE_RANK[roleState.role] < ROLE_RANK.GRSEI_ADMIN) {
        return jsonResponse(req, 403, { error: 'Admin privileges required.' });
      }
      const applicationId = String(body.applicationId ?? '');
      const decision = String(body.decision ?? '');
      const reason = String(body.reason ?? '').trim().slice(0, 500);
      const allowed = new Set(['APPROVED', 'REJECTED', 'INFO_REQUESTED', 'SUSPENDED']);
      if (!applicationId || !allowed.has(decision)) {
        return jsonResponse(req, 400, { error: 'Valid applicationId and decision required.' });
      }

      const { data: updated, error } = await admin
        .from('tu_partner_applications')
        .update({
          status: decision,
          decision_reason: reason || null,
          reviewed_by: user.userId,
          reviewed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', applicationId)
        .select()
        .single();

      if (error) return jsonResponse(req, 500, { error: error.message });
      return jsonResponse(req, 200, { ok: true, application: updated });
    }

    return jsonResponse(req, 400, { error: 'Unsupported action.' });
  } catch (err) {
    return jsonResponse(req, 500, {
      error: err instanceof Error ? err.message : 'Unexpected server error.',
    });
  }
});
