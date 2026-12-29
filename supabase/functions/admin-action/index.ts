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
        admin.from('videos').select('id', { count: 'exact', head: true }).eq('visibility', 'PUBLIC'),
        admin.from('videos').select('id', { count: 'exact', head: true }).neq('visibility', 'PUBLIC'),
        admin.from('tu_moderation_reports').select('id', { count: 'exact', head: true }).in('status', ['OPEN', 'IN_REVIEW']),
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
        .from('videos')
        .select('id, r2_object_key, video_url')
        .eq('id', videoId)
        .maybeSingle();

      if (!vid) return jsonResponse(req, 404, { error: 'Video not found.' });

      let r2Deleted = false;
      const accountId = (Deno.env.get('R2_ACCOUNT_ID') ?? '').trim();
      const accessKeyId = (Deno.env.get('R2_ACCESS_KEY_ID') ?? '').trim();
      const secretAccessKey = (Deno.env.get('R2_SECRET_ACCESS_KEY') ?? '').trim();
      const bucketName = (Deno.env.get('R2_BUCKET_NAME') ?? '').trim();

      const derivedKey =
        vid.r2_object_key ||
        (() => {
          try {
            const p = new URL(vid.video_url).pathname.replace(/^\/+/, '');
            return p.startsWith('videos/') ? p : '';
          } catch {
            return '';
          }
        })();

      if (derivedKey && accountId && accessKeyId && secretAccessKey && bucketName) {
        const delRes = await deleteR2Object({
          accountId,
          accessKeyId,
          secretAccessKey,
          bucketName,
          objectKey: derivedKey,
        });
        r2Deleted = delRes.ok;
      }

      const { error: delErr } = await admin.from('videos').delete().eq('id', videoId);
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

    const nextVisibility =
      modAction === 'RESTORE' ? 'PUBLIC' : modAction === 'HIDE' ? 'HIDDEN' : 'REMOVED';
    const { error } = await admin
      .from('videos')
      .update({
        visibility: nextVisibility,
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
      .from('tu_moderation_reports')
      .update({
        status,
        assigned_moderator_id: actor.userId,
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

  // 8. Platform Control Center Settings (SUPER_ADMIN only + MFA)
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

  // 9. Verify or Reject Creator Payout Account (ADMIN/SUPER_ADMIN + MFA + audit log)
  if (action === 'verify_payout_account') {
    if (ROLE_RANK[actorState.role] < ROLE_RANK.ADMIN) {
      return jsonResponse(req, 403, { error: 'Admin or SUPER_ADMIN required to review payout accounts.' });
    }
    const mfaBlock = requireMfaIfSensitive();
    if (mfaBlock) return mfaBlock;

    const accountId = String(body.accountId ?? '').trim();
    const status = String(body.status ?? '').trim().toUpperCase();
    const allowedStatuses = new Set(['PENDING_PROVIDER_KYC', 'VERIFIED', 'ACTION_REQUIRED', 'REJECTED', 'SUSPENDED']);
    if (!accountId || !allowedStatuses.has(status)) {
      return jsonResponse(req, 400, { error: 'Valid accountId and verification status are required.' });
    }

    const { error } = await admin
      .from('tu_creator_payout_accounts')
      .update({
        verification_status: status,
        reviewed_by: actor.userId,
        reviewed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', accountId);
    if (error) return jsonResponse(req, 500, { error: error.message });

    await writeAudit('PAYOUT_ACCOUNT_REVIEWED', 'PAYOUT_ACCOUNT', accountId, 'ALLOWED', `Status=${status}. ${reason}`.trim());
    return jsonResponse(req, 200, { ok: true, accountId, verificationStatus: status });
  }

  // 10. Update Country/Provider Compatibility Rule (SUPER_ADMIN only + MFA; crypto stays permanently disabled)
  if (action === 'update_payout_provider_rule') {
    if (actorState.role !== 'SUPER_ADMIN') {
      return jsonResponse(req, 403, { error: 'Only SUPER_ADMIN can update payout provider compatibility rules.' });
    }
    const mfaBlock = requireMfaIfSensitive();
    if (mfaBlock) return mfaBlock;

    const ruleId = String(body.ruleId ?? '').trim();
    if (!ruleId) return jsonResponse(req, 400, { error: 'ruleId is required.' });

    const { data: existing } = await admin
      .from('tu_payout_provider_rules')
      .select('provider_key, country_code, currency')
      .eq('id', ruleId)
      .maybeSingle();

    if (!existing) return jsonResponse(req, 404, { error: 'Provider rule not found.' });
    if (existing.provider_key === 'crypto_binance_pay' && (body.enabled === true || body.legalEntityApproved === true)) {
      await writeAudit('CRYPTO_ADAPTER_ENABLE_DENIED', 'PROVIDER_RULE', ruleId, 'DENIED', 'Crypto adapter remains disabled pending legal review.');
      return jsonResponse(req, 403, { error: 'Crypto / Binance Pay adapter cannot be enabled without a legal & compliance migration.' });
    }

    const patch: Record<string, unknown> = { updated_by: actor.userId, updated_at: new Date().toISOString() };
    if (typeof body.enabled === 'boolean') patch.enabled = body.enabled;
    if (typeof body.legalEntityApproved === 'boolean') patch.legal_entity_approved = body.legalEntityApproved;
    if (typeof body.notes === 'string') patch.notes = body.notes.trim().slice(0, 400);

    const { error } = await admin.from('tu_payout_provider_rules').update(patch).eq('id', ruleId);
    if (error) return jsonResponse(req, 500, { error: error.message });

    await writeAudit('PROVIDER_RULE_UPDATED', 'PROVIDER_RULE', ruleId, 'ALLOWED', `${existing.country_code}/${existing.provider_key}/${existing.currency}`);
    return jsonResponse(req, 200, { ok: true, ruleId });
  }

  // 11. Reconcile Payout Request Status (ADMIN/SUPER_ADMIN + MFA; zero fake transfer execution)
  if (action === 'reconcile_payout') {
    if (ROLE_RANK[actorState.role] < ROLE_RANK.ADMIN) {
      return jsonResponse(req, 403, { error: 'Admin or SUPER_ADMIN required to reconcile payouts.' });
    }
    const mfaBlock = requireMfaIfSensitive();
    if (mfaBlock) return mfaBlock;

    const payoutId = String(body.payoutId ?? '').trim();
    const reconciliationStatus = String(body.reconciliationStatus ?? '').trim().toUpperCase();
    const providerReference = String(body.providerReference ?? '').trim().slice(0, 120);
    const allowedRecon = new Set(['UNRECONCILED', 'MATCHED', 'MISMATCH', 'DISPUTED']);
    if (!payoutId || !allowedRecon.has(reconciliationStatus)) {
      return jsonResponse(req, 400, { error: 'Valid payoutId and reconciliationStatus are required.' });
    }

    const patch: Record<string, unknown> = {
      reconciliation_status: reconciliationStatus,
      updated_at: new Date().toISOString(),
    };
    if (providerReference) patch.provider_reference = providerReference;

    const { error } = await admin.from('tu_payout_requests').update(patch).eq('id', payoutId);
    if (error) return jsonResponse(req, 500, { error: error.message });

    await writeAudit('PAYOUT_RECONCILED', 'PAYOUT', payoutId, 'ALLOWED', `Reconciliation=${reconciliationStatus}. ${reason}`.trim());
    return jsonResponse(req, 200, { ok: true, payoutId, reconciliationStatus });
  }

  // 12. Update Global In-Feed Ad Config (SUPER_ADMIN only + MFA + audit log)
  if (action === 'update_global_ad_config') {
    if (actorState.role !== 'SUPER_ADMIN') {
      return jsonResponse(req, 403, { error: 'Only SUPER_ADMIN can update global ad serving configuration.' });
    }
    const mfaBlock = requireMfaIfSensitive();
    if (mfaBlock) return mfaBlock;

    const patch: Record<string, unknown> = { updated_by: actor.userId, updated_at: new Date().toISOString() };
    if (typeof body.globalAdsEnabled === 'boolean') patch.global_ads_enabled = body.globalAdsEnabled;
    if (typeof body.liveAdNetworkEnabled === 'boolean') patch.live_ad_network_enabled = body.liveAdNetworkEnabled;
    if (typeof body.requireContextualOnlyWithoutConsent === 'boolean') {
      patch.require_contextual_only_without_consent = body.requireContextualOnlyWithoutConsent;
    }
    const minInt = Number(body.adIntervalMin);
    const maxInt = Number(body.adIntervalMax);
    if (Number.isFinite(minInt) && minInt >= 3 && minInt <= 50) patch.ad_interval_min = Math.floor(minInt);
    if (Number.isFinite(maxInt) && maxInt >= 3 && maxInt <= 60) patch.ad_interval_max = Math.floor(maxInt);
    if (typeof patch.ad_interval_min === 'number' && typeof patch.ad_interval_max === 'number' && patch.ad_interval_max < patch.ad_interval_min) {
      return jsonResponse(req, 400, { error: 'adIntervalMax must be >= adIntervalMin.' });
    }
    const maxSess = Number(body.maxAdsPerSession);
    if (Number.isFinite(maxSess) && maxSess >= 1 && maxSess <= 100) patch.max_ads_per_session = Math.floor(maxSess);
    const cooldown = Number(body.minRepeatCooldownSlots);
    if (Number.isFinite(cooldown) && cooldown >= 1 && cooldown <= 50) patch.min_repeat_cooldown_slots = Math.floor(cooldown);

    const { error } = await admin.from('tu_global_ad_config').update(patch).eq('id', 'default');
    if (error) return jsonResponse(req, 500, { error: error.message });

    await writeAudit('GLOBAL_AD_CONFIG_UPDATED', 'AD_CONFIG', 'default', 'ALLOWED', Object.keys(patch).join(', '));
    return jsonResponse(req, 200, { ok: true, updated: Object.keys(patch) });
  }

  // 13. Review Sponsored Video Ad Creative (ADMIN/SUPER_ADMIN + MFA + audit log)
  if (action === 'review_ad_creative') {
    if (ROLE_RANK[actorState.role] < ROLE_RANK.ADMIN) {
      return jsonResponse(req, 403, { error: 'Admin or SUPER_ADMIN required to review ad creatives.' });
    }
    const mfaBlock = requireMfaIfSensitive();
    if (mfaBlock) return mfaBlock;

    const creativeId = String(body.creativeId ?? '').trim();
    const reviewStatus = String(body.reviewStatus ?? '').trim().toUpperCase();
    if (!creativeId || !['APPROVED', 'REJECTED', 'PAUSED', 'PENDING'].includes(reviewStatus)) {
      return jsonResponse(req, 400, { error: 'Valid creativeId and reviewStatus are required.' });
    }

    const { error } = await admin
      .from('tu_sponsored_ad_creatives')
      .update({
        review_status: reviewStatus,
        review_note: reason || null,
        reviewed_by: actor.userId,
        reviewed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', creativeId);
    if (error) return jsonResponse(req, 500, { error: error.message });

    await writeAudit('AD_CREATIVE_REVIEWED', 'AD_CREATIVE', creativeId, 'ALLOWED', `Status=${reviewStatus}. ${reason}`.trim());
    return jsonResponse(req, 200, { ok: true, creativeId, reviewStatus });
  }

  return jsonResponse(req, 400, { error: `Unsupported admin action: ${action}` });
});
