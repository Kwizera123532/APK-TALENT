import {
  ROLE_RANK,
  getAdminClient,
  getCorsHeaders,
  getJwtAssuranceLevel,
  getUserRoleState,
  hasRolePermission,
  jsonResponse,
  sha256ShortHash,
  verifyAuthenticatedUser,
  type UserRole,
} from '../_shared/security.ts';
import { deleteR2Object } from '../_shared/r2Signer.ts';

const VALID_ACCOUNT_STATUSES = ['ACTIVE', 'RESTRICTED', 'SUSPENDED', 'BANNED'] as const;
const VALID_DM_JUSTIFICATIONS = [
  'LEGAL_REQUEST',
  'SAFETY_INVESTIGATION',
  'SUPPORT_ESCALATION',
] as const;

const OFFICIAL_MODERATION_REASON_CODES = new Set([
  'SEXUAL_EXPLOITATION',
  'VIOLENCE_DANGEROUS',
  'HARASSMENT_BULLYING',
  'HATE_SPEECH',
  'SCAMS_FRAUD',
  'SPAM',
  'COPYRIGHT_VIOLATION',
  'ILLEGAL_CONTENT',
  'MISINFORMATION',
  'OTHER_POLICY_VIOLATION',
]);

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
  if (actorState.suspended || !hasRolePermission(actorState.role, 'view_overview')) {
    return jsonResponse(req, 403, { error: 'Authorized staff privileges required.' });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const action = String(body.action ?? '');
  const reason = String(body.reason ?? '').trim().slice(0, 400);
  const actorHash = `usr_${await sha256ShortHash(actor.userId)}`;

  const writeAudit = async (
    auditAction: string,
    targetType: string,
    targetId: string,
    outcome: 'ALLOWED' | 'DENIED',
    note: string,
  ) => {
    await admin.from('tu_audit_logs').insert({
      action: auditAction,
      actor_hash: actorHash,
      actor_role: actorState.role,
      target_type: targetType,
      target_id: targetId,
      outcome,
      note: note.slice(0, 500),
    });
  };

  // Check platform MFA requirement for sensitive actions
  const { data: settingsRow } = await admin
    .from('tu_platform_settings')
    .select('require_admin_mfa')
    .eq('id', 'default')
    .maybeSingle();
  const mfaRequired = Boolean(settingsRow?.require_admin_mfa ?? true);
  const aal = getJwtAssuranceLevel(actor.token);
  const requireMfaIfSensitive = (): Response | null => {
    if (mfaRequired && aal !== 'aal2') {
      return jsonResponse(req, 403, {
        ok: false,
        code: 'MFA_REQUIRED',
        error: 'Multi-factor authentication (MFA / aal2) is required for this sensitive administrative action.',
      });
    }
    return null;
  };

  // 1. Live Database Dashboard Statistics (zero fabricated metrics)
  if (action === 'dashboard_stats') {
    const [usersRes, videosRes, removedVideosRes, reportsRes, livesRes, payoutsPendingRes] =
      await Promise.all([
        admin.from('tu_user_roles').select('user_id', { count: 'exact', head: true }),
        admin.from('tu_posts').select('id', { count: 'exact', head: true }).eq('media_type', 'VIDEO').eq('visibility', 'public'),
        admin.from('tu_posts').select('id', { count: 'exact', head: true }).eq('media_type', 'VIDEO').eq('moderation_status', 'REMOVED'),
        admin.from('tu_reports').select('id', { count: 'exact', head: true }).in('status', ['OPEN', 'REVIEWING']),
        admin.from('tu_live_sessions').select('id', { count: 'exact', head: true }).eq('status', 'LIVE'),
        admin.from('tu_payout_requests').select('id', { count: 'exact', head: true }).in('status', ['PENDING_REVIEW', 'APPROVED', 'PROCESSING']),
      ]);

    return jsonResponse(req, 200, {
      ok: true,
      stats: {
        roleRecords: usersRes.count ?? 0,
        publicVideos: videosRes.count ?? 0,
        moderatedVideos: removedVideosRes.count ?? 0,
        openReports: reportsRes.count ?? 0,
        activeLives: livesRes.count ?? 0,
        pendingPayouts: payoutsPendingRes.count ?? 0,
      },
    });
  }

  // 2. Role Assignment (SUPER_ADMIN only + MFA gate + no self-demotion)
  if (action === 'set_role') {
    if (actorState.role !== 'SUPER_ADMIN') {
      await writeAudit('ROLE_CHANGE_DENIED', 'USER', 'redacted', 'DENIED', 'Non-SUPER_ADMIN attempted role assignment.');
      return jsonResponse(req, 403, { error: 'Only SUPER_ADMIN can assign administrative roles.' });
    }
    const mfaBlock = requireMfaIfSensitive();
    if (mfaBlock) return mfaBlock;

    const targetUserId = String(body.targetUserId ?? '').trim();
    const newRole = String(body.role ?? '').trim() as UserRole;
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

    await writeAudit(
      'ROLE_CHANGED',
      'USER',
      `usr_${await sha256ShortHash(targetUserId)}`,
      'ALLOWED',
      `Role updated to ${newRole}. ${reason}`.trim(),
    );
    return jsonResponse(req, 200, { ok: true, targetUserId, role: newRole });
  }

  // 3. Account Status (ACTIVE / RESTRICTED / SUSPENDED / BANNED — mandatory reason)
  if (action === 'set_account_status' || action === 'suspend' || action === 'unsuspend') {
    if (!hasRolePermission(actorState.role, 'manage_users')) {
      return jsonResponse(req, 403, { error: 'Admin permission required to update account status.' });
    }
    const mfaBlock = requireMfaIfSensitive();
    if (mfaBlock) return mfaBlock;

    const targetUserId = String(body.targetUserId ?? '').trim();
    if (!targetUserId) return jsonResponse(req, 400, { error: 'targetUserId is required.' });

    const nextStatus =
      action === 'suspend'
        ? 'SUSPENDED'
        : action === 'unsuspend'
          ? 'ACTIVE'
          : String(body.status ?? '').toUpperCase();

    if (!(VALID_ACCOUNT_STATUSES as readonly string[]).includes(nextStatus)) {
      return jsonResponse(req, 400, { error: 'Invalid account status.' });
    }
    if (nextStatus !== 'ACTIVE' && reason.length < 5) {
      return jsonResponse(req, 400, { error: 'A written reason (min 5 characters) is required for restrictions, suspensions, and bans.' });
    }

    const targetState = await getUserRoleState(admin, targetUserId);
    if (ROLE_RANK[actorState.role] <= ROLE_RANK[targetState.role]) {
      return jsonResponse(req, 403, { error: 'Cannot change status of equal or higher privilege accounts.' });
    }

    const isSuspended = nextStatus === 'SUSPENDED' || nextStatus === 'BANNED';
    const { error } = await admin.from('tu_user_roles').upsert({
      user_id: targetUserId,
      role: targetState.role,
      suspended: isSuspended,
      suspended_reason: isSuspended ? reason : null,
      account_status: nextStatus,
      status_reason: nextStatus === 'ACTIVE' ? null : reason,
      status_updated_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    if (error) return jsonResponse(req, 500, { error: error.message });

    await writeAudit(
      `ACCOUNT_${nextStatus}`,
      'USER',
      `usr_${await sha256ShortHash(targetUserId)}`,
      'ALLOWED',
      reason || `Account restored to ${nextStatus}`,
    );
    return jsonResponse(req, 200, { ok: true, targetUserId, accountStatus: nextStatus, suspended: isSuspended });
  }

  // 4. Video Moderation (HIDE / RESTORE / SOFT_DELETE / PERMANENT_DELETE with R2 cleanup)
  if (action === 'moderate_video') {
    if (!hasRolePermission(actorState.role, 'moderate_content')) {
      return jsonResponse(req, 403, { error: 'Content moderation privileges required.' });
    }
    const videoId = String(body.videoId ?? '').trim();
    const modAction = String(body.modAction ?? '').toUpperCase();
    const reasonCode = String(body.reasonCode ?? 'OTHER_POLICY_VIOLATION').toUpperCase();

    if (!videoId) return jsonResponse(req, 400, { error: 'videoId is required.' });
    if (!OFFICIAL_MODERATION_REASON_CODES.has(reasonCode)) {
      return jsonResponse(req, 400, { error: 'Select a valid official moderation reason code.' });
    }

    if (modAction === 'PERMANENT_DELETE') {
      const mfaBlock = requireMfaIfSensitive();
      if (mfaBlock) return mfaBlock;
      if (ROLE_RANK[actorState.role] < ROLE_RANK.ADMIN) {
        return jsonResponse(req, 403, { error: 'Admin or SUPER_ADMIN required for permanent video deletion.' });
      }
      const { data: vid } = await admin
        .from('tu_posts')
        .select('id, media_path')
        .eq('id', videoId)
        .maybeSingle();

      if (!vid) return jsonResponse(req, 404, { error: 'Video not found.' });

      let r2Deleted = false;
      const accountId = (Deno.env.get('CLOUDFLARE_ACCOUNT_ID') ?? Deno.env.get('R2_ACCOUNT_ID') ?? '').trim();
      const accessKeyId = (Deno.env.get('R2_ACCESS_KEY_ID') ?? '').trim();
      const secretAccessKey = (Deno.env.get('R2_SECRET_ACCESS_KEY') ?? '').trim();
      const bucketName = (Deno.env.get('R2_BUCKET_NAME') ?? '').trim();

      const mediaPath = typeof vid.media_path === 'string' ? vid.media_path : '';
      const derivedKey = mediaPath.startsWith('r2:') ? mediaPath.slice(3) : '';

      if (derivedKey) {
        if (!accountId || !accessKeyId || !secretAccessKey || !bucketName) {
          return jsonResponse(req, 503, { error: 'R2 credentials are missing; the video was not deleted.' });
        }
        const delRes = await deleteR2Object({
          accountId,
          accessKeyId,
          secretAccessKey,
          bucketName,
          objectKey: derivedKey,
        });
        if (!delRes.ok) {
          return jsonResponse(req, 502, { error: 'R2 could not confirm deletion; the database record was preserved.' });
        }
        r2Deleted = true;
      }

      const { error: delErr } = await admin.from('tu_posts').delete().eq('id', videoId);
      if (delErr) return jsonResponse(req, 500, { error: delErr.message });

      await writeAudit(
        'VIDEO_PERMANENT_DELETE',
        'VIDEO',
        videoId,
        'ALLOWED',
        `Reason: ${reasonCode} | ${reason} | r2Deleted=${r2Deleted}`,
      );
      return jsonResponse(req, 200, { ok: true, videoId, deleted: true, r2Deleted });
    }

    const nextVisibility = modAction === 'RESTORE' ? 'public' : 'private';
    const { error } = await admin
      .from('tu_posts')
      .update({
        visibility: nextVisibility,
        moderation_status: modAction === 'RESTORE' ? 'ACTIVE' : modAction === 'HIDE' ? 'HIDDEN' : 'REMOVED',
        moderation_reason: modAction === 'RESTORE' ? null : `${reasonCode}: ${reason}`.trim(),
        removed_at: modAction === 'RESTORE' ? null : new Date().toISOString(),
        removed_by: modAction === 'RESTORE' ? null : actor.userId,
      })
      .eq('id', videoId);
    if (error) return jsonResponse(req, 500, { error: error.message });

    await writeAudit(
      `VIDEO_${modAction || 'REMOVED'}`,
      'VIDEO',
      videoId,
      'ALLOWED',
      `Reason: ${reasonCode} | ${reason}`,
    );
    return jsonResponse(req, 200, { ok: true, videoId, visibility: nextVisibility });
  }

  // 5. Report Resolution
  if (action === 'resolve_report') {
    if (!hasRolePermission(actorState.role, 'manage_reports')) {
      return jsonResponse(req, 403, { error: 'Report moderation permission required.' });
    }
    const reportId = String(body.reportId ?? '').trim();
    const resolutionNotes = String(body.resolutionNotes ?? reason).slice(0, 400);
    const status = body.status === 'DISMISSED' ? 'DISMISSED' : 'RESOLVED';
    const { error } = await admin
      .from('tu_reports')
      .update({
        status,
        reviewed_by: actor.userId,
        reviewed_at: new Date().toISOString(),
        resolution_notes: resolutionNotes,
        updated_at: new Date().toISOString(),
      })
      .eq('id', reportId);
    if (error) return jsonResponse(req, 500, { error: error.message });

    await writeAudit('RESOLVE_REPORT', 'REPORT', reportId, 'ALLOWED', resolutionNotes);
    return jsonResponse(req, 200, { ok: true, reportId, status });
  }

  // 6. Staff Team Invitation (SUPER_ADMIN only — zero fake accounts)
  if (action === 'invite_staff') {
    if (actorState.role !== 'SUPER_ADMIN') {
      return jsonResponse(req, 403, { error: 'Only SUPER_ADMIN can invite staff accounts.' });
    }
    const mfaBlock = requireMfaIfSensitive();
    if (mfaBlock) return mfaBlock;

    const displayName = String(body.displayName ?? '').trim().slice(0, 80);
    const email = String(body.email ?? '').trim().toLowerCase();
    const intendedRole = String(body.intendedRole ?? 'SUPPORT_AGENT').toUpperCase();
    if (!displayName || !email.includes('@')) {
      return jsonResponse(req, 400, { error: 'Valid staff display name and email are required.' });
    }
    const { error } = await admin.from('tu_staff_invitations').upsert({
      display_name: displayName,
      email,
      intended_role: intendedRole,
      status: 'INVITED',
      invited_by: actor.userId,
      notes: reason,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'email' });
    if (error) return jsonResponse(req, 500, { error: error.message });

    await writeAudit('STAFF_INVITED', 'STAFF', `eml_${await sha256ShortHash(email)}`, 'ALLOWED', `${displayName} invited as ${intendedRole}`);
    return jsonResponse(req, 200, { ok: true, displayName, intendedRole, status: 'INVITED' });
  }

  // 7. Private Message Exceptional Access Justification (NO unrestricted DM browsing!)
  if (action === 'log_dm_access_request') {
    if (!hasRolePermission(actorState.role, 'log_dm_justification')) {
      return jsonResponse(req, 403, { error: 'Admin privileges required to log a private message access justification.' });
    }
    const mfaBlock = requireMfaIfSensitive();
    if (mfaBlock) return mfaBlock;

    const conversationId = String(body.conversationId ?? '').trim();
    const justificationType = String(body.justificationType ?? '').toUpperCase();
    const caseReference = String(body.caseReference ?? '').trim().slice(0, 100);
    if (
      !conversationId ||
      !caseReference ||
      reason.length < 15 ||
      !(VALID_DM_JUSTIFICATIONS as readonly string[]).includes(justificationType)
    ) {
      return jsonResponse(req, 400, {
        error: 'conversationId, valid justificationType, caseReference, and detailed reason (min 15 chars) are required.',
      });
    }

    const { error } = await admin.from('tu_dm_access_audit').insert({
      actor_id: actor.userId,
      actor_role: actorState.role,
      conversation_id: conversationId,
      justification_type: justificationType,
      case_reference: caseReference,
      reason,
    });
    if (error) return jsonResponse(req, 500, { error: error.message });

    await writeAudit('DM_ACCESS_JUSTIFIED', 'CONVERSATION', conversationId, 'ALLOWED', `${justificationType} (${caseReference})`);
    return jsonResponse(req, 200, { ok: true, logged: true });
  }

  // 8. Identity verification (SUPER_ADMIN only + MFA)
  if (action === 'verify_identity') {
    if (actorState.role !== 'SUPER_ADMIN') {
      return jsonResponse(req, 403, { error: 'Only SUPER_ADMIN can verify identity documents.' });
    }
    const mfaBlock = requireMfaIfSensitive();
    if (mfaBlock) return mfaBlock;
    const targetUserId = String(body.userId ?? '');
    const decision = String(body.decision ?? '');
    if (!targetUserId || !['VERIFIED', 'REJECTED', 'PENDING'].includes(decision)) {
      return jsonResponse(req, 400, { error: 'Valid userId and identity decision are required.' });
    }
    const { data: identity } = await admin.from('tu_age_identity_verifications')
      .select('birth_date,is_adult_declared,identity_status,provider_name,provider_reference')
      .eq('user_id', targetUserId).maybeSingle();
    if (!identity) return jsonResponse(req, 404, { error: 'Identity verification record not found.' });
    if (decision === 'VERIFIED') {
      if (!identity.is_adult_declared || !identity.birth_date || !identity.provider_name || !identity.provider_reference) {
        return jsonResponse(req, 409, { error: 'Adult declaration, date of birth, and identity-provider reference are required before verification.' });
      }
      const birthDate = new Date(`${identity.birth_date}T00:00:00Z`);
      const adultCutoff = new Date();
      adultCutoff.setUTCFullYear(adultCutoff.getUTCFullYear() - 18);
      if (Number.isNaN(birthDate.getTime()) || birthDate > adultCutoff) {
        return jsonResponse(req, 409, { error: 'The account holder must be at least 18 years old.' });
      }
    }
    const rejectionReason = decision === 'REJECTED' ? reason : null;
    if (decision === 'REJECTED' && rejectionReason.length < 10) {
      return jsonResponse(req, 400, { error: 'A clear rejection reason of at least 10 characters is required.' });
    }
    const { error } = await admin.from('tu_age_identity_verifications').update({
      identity_status: decision,
      reviewed_by: actor.userId,
      reviewed_at: new Date().toISOString(),
      rejection_reason: rejectionReason,
      updated_at: new Date().toISOString(),
    }).eq('user_id', targetUserId);
    if (error) return jsonResponse(req, 500, { error: error.message });
    await writeAudit('IDENTITY_VERIFICATION_' + decision, 'USER', targetUserId, 'ALLOWED', reason || 'Manual identity review');
    return jsonResponse(req, 200, { ok: true, userId: targetUserId, identityStatus: decision });
  }

  // 9. Partner application review (SUPER_ADMIN / ADMIN + MFA)
  if (action === 'review_partner_application') {
    if (!['SUPER_ADMIN', 'ADMIN'].includes(actorState.role)) {
      return jsonResponse(req, 403, { error: 'Admin privileges required.' });
    }
    const mfaBlock = requireMfaIfSensitive();
    if (mfaBlock) return mfaBlock;
    const applicationId = String(body.applicationId ?? '');
    const decision = String(body.decision ?? '');
    if (!applicationId || !['APPROVED', 'REJECTED', 'INFO_REQUESTED', 'SUSPENDED'].includes(decision)) {
      return jsonResponse(req, 400, { error: 'Valid applicationId and decision are required.' });
    }
    const { data: application } = await admin.from('tu_partner_applications')
      .select('identity_verified,payment_account_verified')
      .eq('id', applicationId).maybeSingle();
    if (!application) return jsonResponse(req, 404, { error: 'Partner application not found.' });
    if (decision === 'APPROVED' && (!application.identity_verified || !application.payment_account_verified)) {
      return jsonResponse(req, 409, { error: 'Identity and payout account must both be verified before approval.' });
    }
    const { error } = await admin.from('tu_partner_applications').update({
      status: decision,
      decision_reason: reason || null,
      reviewed_by: actor.userId,
      reviewed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq('id', applicationId);
    if (error) return jsonResponse(req, 500, { error: error.message });
    await writeAudit('PARTNER_APPLICATION_' + decision, 'PARTNER_APPLICATION', applicationId, 'ALLOWED', reason || 'Admin review');
    return jsonResponse(req, 200, { ok: true, applicationId, status: decision });
  }

  // 10. Platform Control Center Settings (SUPER_ADMIN only + MFA)
  if (action === 'update_platform_settings') {
    if (actorState.role !== 'SUPER_ADMIN') {
      return jsonResponse(req, 403, { error: 'Only SUPER_ADMIN can update platform settings.' });
    }
    const mfaBlock = requireMfaIfSensitive();
    if (mfaBlock) return mfaBlock;

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    for (const key of [
      'registration_enabled',
      'maintenance_mode',
      'require_admin_mfa',
      'live_payments_enabled',
      'live_payouts_enabled',
      'live_streaming_enabled',
    ]) {
      if (typeof body[key] === 'boolean') patch[key] = body[key];
    }
    if (typeof body.maintenance_message === 'string') {
      patch.maintenance_message = body.maintenance_message.trim().slice(0, 300);
    }

    const { error } = await admin.from('tu_platform_settings').update(patch).eq('id', 'default');
    if (error) return jsonResponse(req, 500, { error: error.message });

    await writeAudit('SETTINGS_UPDATE', 'PLATFORM', 'default', 'ALLOWED', Object.keys(patch).join(', '));
    return jsonResponse(req, 200, { ok: true, updated: Object.keys(patch) });
  }

  return jsonResponse(req, 400, { error: `Unsupported admin action: ${action}` });
});
