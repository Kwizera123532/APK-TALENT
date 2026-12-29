import {
  getAdminClient,
  getCorsHeaders,
  jsonResponse,
  sha256ShortHash,
} from '../_shared/security.ts';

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

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const creativeId = typeof body.creativeId === 'string' && /^[0-9a-f-]{32,40}$/i.test(body.creativeId.trim())
    ? body.creativeId.trim()
    : null;
  const providerKey = String(body.providerKey ?? 'none').trim().slice(0, 60);
  const sessionKey = String(body.viewerSessionKey ?? '').trim();
  const country = String(body.viewerCountry ?? 'ZZ').trim().toUpperCase().slice(0, 2) || 'ZZ';
  const consentMode = String(body.consentMode ?? 'CONTEXTUAL').toUpperCase() === 'PERSONALIZED'
    ? 'PERSONALIZED'
    : 'CONTEXTUAL';
  const slotIndex = Number.isFinite(body.slotIndex) ? Math.max(0, Math.floor(Number(body.slotIndex))) : 0;
  const watchDurationMs = Number.isFinite(body.watchDurationMs) ? Math.max(0, Math.floor(Number(body.watchDurationMs))) : 0;

  if (!sessionKey) {
    return jsonResponse(req, 400, { ok: false, error: 'viewerSessionKey is required.' });
  }

  const viewerHash = await sha256ShortHash(sessionKey);
  const dayBucket = new Date().toISOString().slice(0, 10);
  const dedupKey = `ad_impr:${creativeId ?? 'slot'}:${slotIndex}:${viewerHash}:${dayBucket}`;
  const ua = (req.headers.get('user-agent') ?? '').toLowerCase();
  const isBot = /(bot|crawler|spider|headless|curl|wget|python|scraper)/i.test(ua);

  // Zero fake revenue: impression recording NEVER fabricates ad revenue.
  const { data, error } = await admin.rpc('tu_record_ad_impression_atomic', {
    p_creative_id: creativeId,
    p_provider_key: providerKey,
    p_viewer_hash: viewerHash,
    p_viewer_country: country,
    p_consent_mode: consentMode,
    p_slot_index: slotIndex,
    p_watch_duration_ms: watchDurationMs,
    p_is_bot: isBot,
    p_dedup_key: dedupKey,
  });

  if (error) {
    return jsonResponse(req, 503, {
      ok: false,
      code: 'MIGRATION_PENDING',
      revenueMicros: 0,
      error: 'Global ads impression RPC is not migrated yet.',
    });
  }

  const row = Array.isArray(data) ? data[0] : data;
  return jsonResponse(req, 200, {
    ok: true,
    duplicate: Boolean(row?.duplicate),
    classification: row?.classification ?? 'VALID',
    impressionId: row?.impression_id ?? null,
    revenueMicros: 0,
    note: 'Ad revenue credits strictly require verified provider revenue settlement.',
  });
});
