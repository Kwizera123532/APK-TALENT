import {
  getAdminClient,
  getAnonClient,
  getCorsHeaders,
  getUserRoleState,
  isValidStoragePath,
  jsonResponse,
  sha256ShortHash,
  verifyAuthenticatedUser,
} from '../_shared/security.ts';
import { deleteR2Object } from '../_shared/r2Signer.ts';

const OWNED_BUCKETS = ['talent-unbound-media'] as const;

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
    return jsonResponse(req, 500, { error: err instanceof Error ? err.message : 'Server configuration error.' });
  }

  // 1. Verify authenticated JWT — NEVER trust a client-supplied userId!
  const authUser = await verifyAuthenticatedUser(req, admin);
  if (!authUser) {
    return jsonResponse(req, 401, { error: 'Authentication required.' });
  }

  let body: { password?: string; confirmPhrase?: string; requestedVia?: string } = {};
  try {
    body = await req.json();
  } catch {
    return jsonResponse(req, 400, { error: 'Invalid JSON request body.' });
  }

  const confirmPhrase = String(body.confirmPhrase ?? '').trim().toUpperCase();
  if (confirmPhrase !== 'DELETE') {
    return jsonResponse(req, 400, { error: 'Explicit confirmation ("DELETE") is required.' });
  }

  // 2. Require recent password re-confirmation
  const password = String(body.password ?? '');
  if (!password || !authUser.email) {
    return jsonResponse(req, 400, { error: 'Password re-confirmation is required.' });
  }
  const anon = getAnonClient();
  const reauth = await anon.auth.signInWithPassword({
    email: authUser.email,
    password,
  });
  if (reauth.error || reauth.data?.user?.id !== authUser.userId) {
    return jsonResponse(req, 403, { error: 'Password verification failed. Account was not deleted.' });
  }

  const uid = authUser.userId;
  const accountHash = `usr_${await sha256ShortHash(uid)}`;
  const requestedVia =
    body.requestedVia === 'PUBLIC_WEB_PORTAL' ? 'PUBLIC_WEB_PORTAL' : 'APP_SETTINGS';
  const referenceId = `DEL_${(await sha256ShortHash(`${uid}:${Date.now()}`)).toUpperCase()}`;
  const { role } = await getUserRoleState(admin, uid);

  if (role === 'SUPER_ADMIN') {
    return jsonResponse(req, 403, {
      error: 'The platform owner account cannot be deleted through the public account-deletion flow. Use an authorized ownership-transfer procedure first.',
    });
  }

  // 3. Idempotency check: if already completed, return safe confirmation
  const { data: existingDone } = await admin
    .from('tu_deletion_requests')
    .select('reference_id, status, completed_at')
    .eq('account_hash', accountHash)
    .eq('status', 'COMPLETED')
    .maybeSingle();

  if (existingDone) {
    return jsonResponse(req, 200, {
      ok: true,
      alreadyDeleted: true,
      referenceId: existingDone.reference_id,
      status: 'COMPLETED',
    });
  }

  // Create/mark IN_PROGRESS tracking record
  await admin.from('tu_deletion_requests').insert({
    reference_id: referenceId,
    account_hash: accountHash,
    status: 'IN_PROGRESS',
    requested_via: requestedVia,
  });

  let filesRemoved = 0;
  let r2FilesRemoved = 0;
  let storiesRemoved = 0;

  try {
    // 4. Remove every R2 video object owned by this account before deleting post rows.
    const { data: ownedPosts, error: postsErr } = await admin
      .from('tu_posts').select('id, media_path').eq('author_id', uid).eq('media_type', 'VIDEO');
    if (postsErr) throw new Error(`Could not enumerate owned video posts: ${postsErr.message}`);

    const r2Posts = (ownedPosts ?? []).filter((post) =>
      typeof post.media_path === 'string' && post.media_path.startsWith('r2:')
    );
    if (r2Posts.length > 0) {
      const accountId = (Deno.env.get('CLOUDFLARE_ACCOUNT_ID') ?? Deno.env.get('R2_ACCOUNT_ID') ?? '').trim();
      const accessKeyId = (Deno.env.get('R2_ACCESS_KEY_ID') ?? '').trim();
      const secretAccessKey = (Deno.env.get('R2_SECRET_ACCESS_KEY') ?? '').trim();
      const bucketName = (Deno.env.get('R2_BUCKET_NAME') ?? '').trim();
      if (!accountId || !accessKeyId || !secretAccessKey || !bucketName) {
        throw new Error('R2 credentials are unavailable; account deletion was stopped before removing account data.');
      }
      for (const post of r2Posts) {
        const objectKey = String(post.media_path).slice(3);
        if (!objectKey.startsWith(`${uid}/videos/`) || objectKey.includes('..')) {
          throw new Error('An owned R2 object path failed safety validation; account deletion was stopped.');
        }
        const removed = await deleteR2Object({ accountId, accessKeyId, secretAccessKey, bucketName, objectKey });
        if (!removed.ok) throw new Error('Cloudflare R2 could not confirm deletion of an owned video.');
        r2FilesRemoved += 1;
      }
    }

    // 5. Recursively purge owned files from the actual private Supabase media bucket.
    const collectFiles = async (bucket: string, prefix: string): Promise<string[]> => {
      const paths: string[] = [];
      let offset = 0;
      while (true) {
        const { data, error } = await admin.storage.from(bucket).list(prefix, { limit: 1000, offset });
        if (error) throw new Error(`Storage list failed for bucket ${bucket}: ${error.message}`);
        const items = data ?? [];
        for (const item of items) {
          const fullPath = `${prefix}/${item.name}`;
          if (item.id === null) {
            paths.push(...await collectFiles(bucket, fullPath));
          } else if (isValidStoragePath(fullPath, uid)) {
            paths.push(fullPath);
          }
        }
        if (items.length < 1000) break;
        offset += items.length;
      }
      return paths;
    };

    for (const bucket of OWNED_BUCKETS) {
      const paths = await collectFiles(bucket, uid);
      for (let i = 0; i < paths.length; i += 100) {
        const batch = paths.slice(i, i + 100);
        const { error } = await admin.storage.from(bucket).remove(batch);
        if (error) throw new Error(`Storage cleanup failed for bucket ${bucket}: ${error.message}`);
        filesRemoved += batch.length;
      }
    }

    // 6. Delete Stories & dependent records respecting FK order
    const { data: deletedStories, error: storyErr } = await admin
      .from('tu_stories')
      .delete()
      .eq('author_id', uid)
      .select('id');
    if (storyErr) throw new Error(`Story cleanup failed: ${storyErr.message}`);
    storiesRemoved = deletedStories?.length ?? 0;

    // Anonymize financial/audit references (retention policy: preserve ledger integrity without PII)
    await admin.from('tu_reports').update({ reporter_id: null }).eq('reporter_id', uid);
    await admin.from('tu_wallet_ledger').update({ user_id: null }).eq('user_id', uid);
    await admin.from('tu_coin_ledger').update({ user_id: null }).eq('user_id', uid);
    await admin.from('tu_payout_requests').update({ user_id: null }).eq('user_id', uid);

    // 7. Delete Supabase Auth user ONLY after all storage & DB cleanup succeeds
    const { error: authDelErr } = await admin.auth.admin.deleteUser(uid);
    if (authDelErr) {
      throw new Error(`Auth user deletion failed: ${authDelErr.message}`);
    }

    const summary = {
      filesRemoved,
      r2FilesRemoved,
      storiesRemoved,
      sessionsRevoked: 1,
    };

    await admin
      .from('tu_deletion_requests')
      .update({
        status: 'COMPLETED',
        removed_items_summary: summary,
        completed_at: new Date().toISOString(),
      })
      .eq('reference_id', referenceId);

    await admin.from('tu_audit_logs').insert({
      action: 'ACCOUNT_DELETION_COMPLETED',
      actor_hash: accountHash,
      actor_role: role,
      target_type: 'USER',
      target_id: accountHash,
      outcome: 'ALLOWED',
      note: `Account deleted (${referenceId}); ${filesRemoved} files, ${storiesRemoved} stories removed.`,
    });

    return jsonResponse(req, 200, {
      ok: true,
      referenceId,
      status: 'COMPLETED',
      removedItemsSummary: summary,
    });
  } catch (err) {
    const failureReason = err instanceof Error ? err.message.slice(0, 400) : 'Unknown deletion failure';
    await admin
      .from('tu_deletion_requests')
      .update({ status: 'FAILED', failure_reason: failureReason })
      .eq('reference_id', referenceId);

    await admin.from('tu_audit_logs').insert({
      action: 'ACCOUNT_DELETION_FAILED',
      actor_hash: accountHash,
      actor_role: role,
      target_type: 'USER',
      target_id: accountHash,
      outcome: 'DENIED',
      note: failureReason,
    });

    return jsonResponse(req, 500, {
      ok: false,
      referenceId,
      status: 'FAILED',
      error: 'Account deletion could not finish cleanly. Your failure has been logged for safe retry.',
    });
  }
});
