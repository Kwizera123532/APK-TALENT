import {
  ROLE_RANK,
  getAdminClient,
  getCorsHeaders,
  getUserRoleState,
  jsonResponse,
  sha256ShortHash,
  verifyAuthenticatedUser,
  type UserRole,
} from '../_shared/security.ts';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return jsonResponse(req, 405, { error: 'Method not allowed.' });
  }

  let admin;
  try {
    admin = getAdminClient();
  } catch (err) {
    return jsonResponse(req, 500, { error: err instanceof Error ? err.message : 'Config error.' });
  }

  const actor = await verifyAuthenticatedUser(req, admin);
  if (!actor) return jsonResponse(req, 401, { error: 'Authentication required.' });

  const actorState = await getUserRoleState(admin, actor.userId);
  if (actorState.suspended || ROLE_RANK[actorState.role] < ROLE_RANK.MODERATOR) {
    return jsonResponse(req, 403, { error: 'Moderator privileges required.' });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const action = String(body.action ?? '');
  const reason = String(body.reason ?? '').trim().slice(0, 300);
  const actorHash = `usr_${await sha256ShortHash(actor.userId)}`;

  if (action === 'set_role') {
    if (actorState.role !== 'SUPER_ADMIN') {
      return jsonResponse(req, 403, { error: 'Only SUPER_ADMIN can assign roles.' });
    }
    const targetUserId = String(body.targetUserId ?? '');
    const newRole = String(body.role ?? '') as UserRole;
    if (!targetUserId || !(newRole in ROLE_RANK)) {
      return jsonResponse(req, 400, { error: 'Invalid targetUserId or role.' });
    }
    if (targetUserId === actor.userId) {
      return jsonResponse(req, 400, { error: 'Self-role change is blocked for safety.' });
    }
    const { error } = await admin.from('tu_user_roles').upsert({
      user_id: targetUserId,
      role: newRole,
      assigned_by: actor.userId,
      updated_at: new Date().toISOString(),
    });
    if (error) return jsonResponse(req, 500, { error: error.message });

    await admin.from('tu_audit_logs').insert({
      action: 'ROLE_CHANGED',
      actor_hash: actorHash,
      actor_role: actorState.role,
      target_type: 'USER',
      target_id: `usr_${await sha256ShortHash(targetUserId)}`,
      outcome: 'ALLOWED',
      note: `Role updated to ${newRole}. ${reason}`.trim(),
    });
    return jsonResponse(req, 200, { ok: true, targetUserId, role: newRole });
  }

  if (action === 'suspend' || action === 'unsuspend') {
    if (ROLE_RANK[actorState.role] < ROLE_RANK.GRSEI_ADMIN) {
      return jsonResponse(req, 403, { error: 'Admin role required to suspend users.' });
    }
    const targetUserId = String(body.targetUserId ?? '');
    const targetState = await getUserRoleState(admin, targetUserId);
    if (ROLE_RANK[actorState.role] <= ROLE_RANK[targetState.role]) {
      return jsonResponse(req, 403, { error: 'Cannot suspend equal or higher privilege accounts.' });
    }
    const nextSuspended = action === 'suspend';
    await admin.from('tu_user_roles').upsert({
      user_id: targetUserId,
      role: targetState.role,
      suspended: nextSuspended,
      suspended_reason: nextSuspended ? reason : null,
      updated_at: new Date().toISOString(),
    });
    await admin.from('tu_moderation_actions').insert({
      moderator_id: actor.userId,
      target_type: 'USER',
      target_id: targetUserId,
      action: nextSuspended ? 'SUSPEND_USER' : 'UNSUSPEND_USER',
      reason,
    });
    return jsonResponse(req, 200, { ok: true, suspended: nextSuspended });
  }

  if (action === 'resolve_report') {
    const reportId = String(body.reportId ?? '');
    const resolutionNotes = String(body.resolutionNotes ?? reason).slice(0, 400);
    const status = body.status === 'DISMISSED' ? 'DISMISSED' : 'RESOLVED';
    const { error } = await admin
      .from('tu_moderation_reports')
      .update({
        status,
        assigned_moderator_id: actor.userId,
        resolution_notes: resolutionNotes,
        updated_at: new Date().toISOString(),
      })
      .eq('id', reportId);
    if (error) return jsonResponse(req, 500, { error: error.message });

    await admin.from('tu_moderation_actions').insert({
      moderator_id: actor.userId,
      target_type: 'REPORT',
      target_id: reportId,
      action: 'RESOLVE_REPORT',
      reason: resolutionNotes,
    });
    return jsonResponse(req, 200, { ok: true, reportId, status });
  }

  return jsonResponse(req, 400, { error: `Unsupported admin action: ${action}` });
});
