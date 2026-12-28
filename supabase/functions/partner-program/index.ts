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

function isAtLeast18(birthDateValue: unknown): boolean {
  if (typeof birthDateValue !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(birthDateValue)) return false;
  const birthDate = new Date(`${birthDateValue}T00:00:00.000Z`);
  if (!Number.isFinite(birthDate.getTime()) || birthDate.toISOString().slice(0, 10) !== birthDateValue) return false;
  const today = new Date();
  let age = today.getUTCFullYear() - birthDate.getUTCFullYear();
  const beforeBirthday =
    today.getUTCMonth() < birthDate.getUTCMonth() ||
    (today.getUTCMonth() === birthDate.getUTCMonth() && today.getUTCDate() < birthDate.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age >= 18;
}

async function getVerifiedFollowerCount(admin: ReturnType<typeof getAdminClient>, userId: string): Promise<number> {
  const { count, error } = await admin
    .from('tu_follows')
    .select('follower_id', { count: 'exact', head: true })
    .eq('followed_id', userId);
  if (error) throw new Error('Could not verify the current follower count.');
  return count ?? 0;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  }
  if (req.method !== 'POST') return jsonResponse(req, 405, { error: 'Method not allowed' });

  try {
    const admin = getAdminClient();
    const user = await verifyAuthenticatedUser(req, admin);
    if (!user) return jsonResponse(req, 401, { error: 'Unauthorized' });

    const roleState = await getUserRoleState(admin, user.userId);
    if (roleState.suspended) {
      return jsonResponse(req, 403, { error: 'Suspended accounts cannot access Partner Program actions.' });
    }

    const body = await req.json().catch(() => ({}));
    const action = typeof body.action === 'string' ? body.action : 'STATUS';

    if (action === 'ROLLOVER_CHECK' || action === 'STATUS') {
      const followersCount = await getVerifiedFollowerCount(admin, user.userId);
      const { error: rolloverError } = await admin.rpc('tu_rollover_qualification_period', {
        p_user_id: user.userId,
        p_followers: followersCount,
      });
      if (rolloverError) {
        console.error('Partner qualification rollover failed:', rolloverError);
        return jsonResponse(req, 503, { error: 'Partner qualification status is temporarily unavailable.' });
      }

      const { data: periods, error: periodsError } = await admin
        .from('tu_qualification_periods')
        .select('*')
        .eq('user_id', user.userId)
        .order('window_end', { ascending: false })
        .limit(12);
      if (periodsError) throw new Error('Could not load qualification history.');

      const { data: applications, error: applicationsError } = await admin
        .from('tu_partner_applications')
        .select('*')
        .eq('user_id', user.userId)
        .order('created_at', { ascending: false })
        .limit(10);
      if (applicationsError) throw new Error('Could not load Partner Program applications.');

      return jsonResponse(req, 200, {
        ok: true,
        activePeriod: periods?.find((p) => p.status === 'ACTIVE') ?? null,
        history: periods?.filter((p) => p.status !== 'ACTIVE') ?? [],
        applications: applications ?? [],
      });
    }

    if (action === 'APPLY') {
      const { data: ageId, error: ageError } = await admin
        .from('tu_age_identity_verifications')
        .select('birth_date, identity_status')
        .eq('user_id', user.userId)
        .maybeSingle();
      if (ageError) throw new Error('Could not verify age and identity status.');
      if (!isAtLeast18(ageId?.birth_date) || ageId?.identity_status !== 'VERIFIED') {
        return jsonResponse(req, 403, {
          error: 'You must be at least 18 and have verified identity before applying for the Creator Partner Program.',
        });
      }

      const followersCount = await getVerifiedFollowerCount(admin, user.userId);
      const { error: rolloverError } = await admin.rpc('tu_rollover_qualification_period', {
        p_user_id: user.userId,
        p_followers: followersCount,
      });
      if (rolloverError) {
        console.error('Partner qualification rollover failed:', rolloverError);
        return jsonResponse(req, 503, { error: 'Partner qualification status is temporarily unavailable.' });
      }

      const { data: activePeriod, error: periodError } = await admin
        .from('tu_qualification_periods')
        .select('*')
        .eq('user_id', user.userId)
        .eq('status', 'ACTIVE')
        .order('window_end', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (periodError) throw new Error('Could not load the active qualification period.');
      if (!activePeriod) return jsonResponse(req, 400, { error: 'No active 3-month qualification period found.' });

      if (
        followersCount < PARTNER_MIN_FOLLOWERS ||
        activePeriod.period_qualified_views < PARTNER_MIN_QUALIFIED_VIEWS
      ) {
        return jsonResponse(req, 400, {
          error: `Requires at least ${PARTNER_MIN_FOLLOWERS.toLocaleString()} followers and ${PARTNER_MIN_QUALIFIED_VIEWS.toLocaleString()} qualified views inside the current 3-month period.`,
        });
      }

      // Never accept a client-supplied "verified" flag. Only a server-reviewed payout method qualifies.
      const { data: payoutMethod, error: payoutError } = await admin
        .from('tu_creator_payout_methods')
        .select('id')
        .eq('user_id', user.userId)
        .eq('status', 'VERIFIED')
        .not('verified_at', 'is', null)
        .limit(1)
        .maybeSingle();
      if (payoutError) throw new Error('Could not verify the payout method.');
      if (!payoutMethod) {
        return jsonResponse(req, 403, {
          error: 'A verified payout method is required. Add your payout details and wait for the support team to verify them.',
        });
      }

      const { data: existing, error: existingError } = await admin
        .from('tu_partner_applications')
        .select('id,status')
        .eq('user_id', user.userId)
        .in('status', ['PENDING', 'INFO_REQUESTED', 'APPROVED'])
        .limit(1)
        .maybeSingle();
      if (existingError) throw new Error('Could not check existing Partner Program applications.');
      if (existing) {
        return jsonResponse(req, 409, { error: 'You already have an active Partner Program application.' });
      }

      const { data: inserted, error } = await admin
        .from('tu_partner_applications')
        .insert({
          user_id: user.userId,
          qualification_period_id: activePeriod.id,
          followers_at_apply: followersCount,
          qualified_views_at_apply: activePeriod.period_qualified_views,
          identity_verified: true,
          payment_account_verified: true,
          status: 'PENDING',
        })
        .select()
        .single();

      if (error) {
        console.error('Partner application insert failed:', error);
        return jsonResponse(req, 500, { error: 'Could not submit the Partner Program application.' });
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

      if (error) {
        console.error('Partner application review failed:', error);
        return jsonResponse(req, 500, { error: 'Could not update the Partner Program application.' });
      }
      return jsonResponse(req, 200, { ok: true, application: updated });
    }

    return jsonResponse(req, 400, { error: 'Unsupported action.' });
  } catch (err) {
    console.error('Partner Program request failed:', err);
    return jsonResponse(req, 500, { error: 'Unexpected Partner Program error.' });
  }
});
