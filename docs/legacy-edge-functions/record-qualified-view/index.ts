import {
  getAdminClient,
  getCorsHeaders,
  jsonResponse,
  sha256ShortHash,
} from '../_shared/security.ts';

const MIN_QUALIFIED_WATCH_MS = 5_000;

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return jsonResponse(req, 405, { error: 'Method not allowed' });
  }

  try {
    const admin = getAdminClient();
    const body = await req.json().catch(() => ({}));
    const postId = String(body.postId ?? '').trim();
    const creatorId = String(body.creatorId ?? '').trim();
    const watchDurationMs = Number.isFinite(body.watchDurationMs) ? Math.max(0, Math.floor(body.watchDurationMs)) : 0;
    const country = String(body.viewerCountry ?? 'ZZ').trim().toUpperCase().slice(0, 2) || 'ZZ';
    const sessionKey = String(body.viewerSessionKey ?? '').trim();
    const dayBucket = new Date().toISOString().slice(0, 10);

    if (!postId || !creatorId || !sessionKey) {
      return jsonResponse(req, 400, { error: 'postId, creatorId, and viewerSessionKey are required.' });
    }

    const viewerHash = await sha256ShortHash(sessionKey);
    const dedupKey = `${postId}:${viewerHash}:${dayBucket}`;
    const userAgent = (req.headers.get('user-agent') ?? '').toLowerCase();
    const isLikelyBot = /(bot|crawler|spider|headless|curl|wget|python)/i.test(userAgent);

    let classification: 'ORDINARY' | 'QUALIFIED' | 'INVALID_BOT' | 'INVALID_DUPLICATE' | 'INVALID_SHORT' = 'ORDINARY';
    let fraudScore = 0;

    if (isLikelyBot) {
      classification = 'INVALID_BOT';
      fraudScore = 95;
    } else if (watchDurationMs < MIN_QUALIFIED_WATCH_MS) {
      classification = 'INVALID_SHORT';
      fraudScore = 25;
    } else {
      classification = 'QUALIFIED';
      fraudScore = 5;
    }

    // Never invent ad revenue — only real verified ad-network callbacks credit revenue.
    const { error: insertErr } = await admin
      .from('tu_qualified_view_events')
      .insert({
        post_id: postId,
        creator_id: creatorId,
        viewer_hash: viewerHash,
        viewer_country: country,
        watch_duration_ms: watchDurationMs,
        dedup_key: dedupKey,
        view_classification: classification,
        ad_impression: false,
        monetized_ad_impression: false,
        fraud_score: fraudScore,
        estimated_revenue_usd: 0,
      });

    if (insertErr) {
      if (insertErr.code === '23505') {
        return jsonResponse(req, 200, {
          ok: true,
          classification: 'INVALID_DUPLICATE',
          counted: false,
          revenueCreditedUsd: 0,
        });
      }
      return jsonResponse(req, 500, { error: insertErr.message });
    }

    if (classification === 'QUALIFIED') {
      const { data: period } = await admin
        .from('tu_qualification_periods')
        .select('id, period_qualified_views')
        .eq('user_id', creatorId)
        .eq('status', 'ACTIVE')
        .order('window_end', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (period) {
        await admin
          .from('tu_qualification_periods')
          .update({
            period_qualified_views: (period.period_qualified_views ?? 0) + 1,
            updated_at: new Date().toISOString(),
          })
          .eq('id', period.id);
      }
    }

    return jsonResponse(req, 200, {
      ok: true,
      classification,
      counted: classification === 'QUALIFIED',
      country,
      revenueCreditedUsd: 0,
      note: 'Ad revenue is attributed exclusively from verified ad-network callbacks.',
    });
  } catch (err) {
    return jsonResponse(req, 500, {
      error: err instanceof Error ? err.message : 'Unexpected server error.',
    });
  }
});
