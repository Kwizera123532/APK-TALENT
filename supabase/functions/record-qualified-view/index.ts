import {
  getAdminClient,
  getCorsHeaders,
  jsonResponse,
  sha256ShortHash,
  verifyAuthenticatedUser,
} from '../_shared/security.ts';

const MIN_QUALIFIED_WATCH_MS = 5_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return jsonResponse(req, 405, { error: 'Method not allowed' });
  }

  try {
    const admin = getAdminClient();
    const viewer = await verifyAuthenticatedUser(req, admin);
    if (!viewer) {
      return jsonResponse(req, 401, {
        error: 'SIGN_IN_REQUIRED',
        message: 'Sign in to contribute a qualified view. Guest playback remains available, but guest views do not count toward Partner eligibility.',
      });
    }

    const body = await req.json().catch(() => ({}));
    const postId = String(body.postId ?? '').trim();
    const creatorId = String(body.creatorId ?? '').trim();
    const watchDurationMs = Number.isFinite(body.watchDurationMs)
      ? Math.min(3_600_000, Math.max(0, Math.floor(body.watchDurationMs)))
      : 0;

    if (!UUID_RE.test(postId) || !UUID_RE.test(creatorId)) {
      return jsonResponse(req, 400, { error: 'A valid postId and creatorId are required.' });
    }

    const { data: post, error: postError } = await admin
      .from('tu_posts')
      .select('id, author_id, visibility')
      .eq('id', postId)
      .maybeSingle();

    if (postError) throw new Error('Could not validate the video post.');
    if (!post || post.author_id !== creatorId || post.visibility === 'private') {
      return jsonResponse(req, 404, { error: 'Post not found or not eligible for public view counting.' });
    }
    if (post.author_id === viewer.userId) {
      return jsonResponse(req, 200, { ok: true, classification: 'INVALID_SELF', counted: false, revenueCreditedUsd: 0 });
    }

    if (post.visibility === 'followers') {
      const { count, error: followError } = await admin
        .from('tu_follows')
        .select('follower_id', { count: 'exact', head: true })
        .eq('follower_id', viewer.userId)
        .eq('followed_id', creatorId);
      if (followError) throw new Error('Could not validate post visibility.');
      if (!count) return jsonResponse(req, 404, { error: 'Post not found or not eligible for this viewer.' });
    }

    // Use the authenticated account identity, never a caller-controlled session key.
    // This limits each account to one count per post per UTC day.
    const viewerHash = await sha256ShortHash(viewer.userId);
    const dayBucket = new Date().toISOString().slice(0, 10);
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

    if (classification === 'QUALIFIED') {
      const { count, error: followerError } = await admin
        .from('tu_follows')
        .select('follower_id', { count: 'exact', head: true })
        .eq('followed_id', creatorId);
      if (followerError) throw new Error('Could not load creator follower count.');
      const { error: rolloverError } = await admin.rpc('tu_rollover_qualification_period', {
        p_user_id: creatorId,
        p_followers: count ?? 0,
      });
      if (rolloverError) {
        console.error('Qualified-view rollover failed:', rolloverError);
        return jsonResponse(req, 503, { error: 'Qualified-view counting is temporarily unavailable.' });
      }
    }

    // Revenue is always zero here. Only a separately verified ad-network settlement may credit revenue.
    const { error: insertErr } = await admin
      .from('tu_qualified_view_events')
      .insert({
        post_id: postId,
        creator_id: creatorId,
        viewer_hash: viewerHash,
        viewer_country: /^[A-Z]{2}$/.test((req.headers.get('cf-ipcountry') ?? '').toUpperCase())
          ? (req.headers.get('cf-ipcountry') ?? 'ZZ').toUpperCase()
          : 'ZZ',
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
      console.error('Qualified-view event insert failed:', insertErr);
      return jsonResponse(req, 500, { error: 'Could not record this view.' });
    }

    if (classification === 'QUALIFIED') {
      const { error: incrementError } = await admin.rpc('tu_increment_qualified_view_count', {
        p_user_id: creatorId,
      });
      if (incrementError) {
        console.error('Qualified-view counter increment failed:', incrementError);
        // Keep the event ledger and qualification counter consistent: downgrade this event
        // rather than leaving an uncounted event labelled QUALIFIED.
        const { error: downgradeError } = await admin
          .from('tu_qualified_view_events')
          .update({ view_classification: 'ORDINARY', fraud_score: 0 })
          .eq('dedup_key', dedupKey);
        if (downgradeError) console.error('Could not downgrade uncounted qualified-view event:', downgradeError);
        return jsonResponse(req, 503, {
          error: 'The view was recorded as ordinary because qualification totals are temporarily unavailable.',
          counted: false,
          revenueCreditedUsd: 0,
        });
      }
    }

    return jsonResponse(req, 200, {
      ok: true,
      classification,
      counted: classification === 'QUALIFIED',
      revenueCreditedUsd: 0,
      note: 'One authenticated account can count once per post per UTC day. Ad revenue is attributed only from verified ad-network callbacks.',
    });
  } catch (err) {
    console.error('Qualified-view request failed:', err);
    return jsonResponse(req, 500, { error: 'Unexpected qualified-view error.' });
  }
});
