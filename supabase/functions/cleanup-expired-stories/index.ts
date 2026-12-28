import {
  getAdminClient,
  getCorsHeaders,
  getUserRoleState,
  isValidStoragePath,
  jsonResponse,
  timingSafeEqual,
  verifyAuthenticatedUser,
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

  // Authorized via server-side TU_CRON_SECRET OR verified SUPER_ADMIN JWT
  const expectedCronSecret = (Deno.env.get('TU_CRON_SECRET') ?? '').trim();
  const providedCronSecret = (req.headers.get('x-tu-cron-secret') ?? '').trim();
  const cronAuthorized =
    Boolean(expectedCronSecret) &&
    Boolean(providedCronSecret) &&
    timingSafeEqual(expectedCronSecret, providedCronSecret);

  if (!cronAuthorized) {
    const authUser = await verifyAuthenticatedUser(req, admin);
    if (!authUser) {
      return jsonResponse(req, 401, { error: 'Unauthorized scheduler request.' });
    }
    const { role, suspended } = await getUserRoleState(admin, authUser.userId);
    if (suspended || role !== 'SUPER_ADMIN') {
      return jsonResponse(req, 403, { error: 'SUPER_ADMIN or valid cron secret required.' });
    }
  }

  let batchSize = 50;
  try {
    const body = await req.json();
    if (typeof body?.batchSize === 'number' && Number.isFinite(body.batchSize)) {
      batchSize = Math.min(200, Math.max(1, Math.floor(body.batchSize)));
    }
  } catch {
    // Default batch size
  }

  const { data: expiredRows, error: fetchErr } = await admin
    .from('tu_stories')
    .select('id, author_id, media_bucket, media_path')
    .lte('expires_at', new Date().toISOString())
    .order('expires_at', { ascending: true })
    .limit(batchSize);

  if (fetchErr) {
    await admin.from('tu_story_cleanup_logs').insert({
      batch_size: batchSize,
      status: 'FAILED',
      failures_count: 1,
      failure_details: [{ step: 'query', error: fetchErr.message.slice(0, 200) }],
    });
    return jsonResponse(req, 500, { ok: false, error: 'Failed to fetch expired stories.' });
  }

  const rows = expiredRows ?? [];
  let filesDeleted = 0;
  let rowsDeleted = 0;
  const failures: Array<{ storyId: string; step: string; error: string }> = [];

  for (const row of rows) {
    try {
      // Strictly validate storage path before deleting any file
      if (row.media_path) {
        if (!isValidStoragePath(row.media_path, String(row.author_id))) {
          failures.push({
            storyId: String(row.id),
            step: 'path_validation',
            error: 'Skipped unsafe or mismatched storage path.',
          });
          continue;
        }
        const bucket = row.media_bucket || 'tu-stories';
        const { error: rmErr } = await admin.storage.from(bucket).remove([row.media_path]);
        if (rmErr) {
          failures.push({
            storyId: String(row.id),
            step: 'storage_remove',
            error: rmErr.message.slice(0, 180),
          });
          continue;
        }
        filesDeleted += 1;
      }

      const { error: delErr } = await admin.from('tu_stories').delete().eq('id', row.id);
      if (delErr) {
        failures.push({
          storyId: String(row.id),
          step: 'db_delete',
          error: delErr.message.slice(0, 180),
        });
        continue;
      }
      rowsDeleted += 1;
    } catch (err) {
      failures.push({
        storyId: String(row.id),
        step: 'unexpected',
        error: err instanceof Error ? err.message.slice(0, 180) : 'Unexpected failure',
      });
    }
  }

  const status =
    failures.length === 0
      ? 'COMPLETED'
      : rowsDeleted > 0
        ? 'PARTIAL_FAILURE'
        : 'FAILED';

  await admin.from('tu_story_cleanup_logs').insert({
    batch_size: batchSize,
    stories_scanned: rows.length,
    files_deleted: filesDeleted,
    rows_deleted: rowsDeleted,
    failures_count: failures.length,
    failure_details: failures,
    status,
  });

  return jsonResponse(req, failures.length > 0 ? 207 : 200, {
    ok: failures.length === 0,
    status,
    storiesScanned: rows.length,
    filesDeleted,
    rowsDeleted,
    failuresCount: failures.length,
  });
});
