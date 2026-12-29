import {
  getAdminClient,
  getCorsHeaders,
  jsonResponse,
} from '../_shared/security.ts';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  }
  if (req.method !== 'GET' && req.method !== 'POST') {
    return jsonResponse(req, 405, { error: 'Method not allowed. Use GET or POST.' });
  }

  let admin;
  try {
    admin = getAdminClient();
  } catch {
    return jsonResponse(req, 500, { error: 'Server Supabase configuration is unavailable.' });
  }

  const url = new URL(req.url);
  const body = req.method === 'POST' ? ((await req.json().catch(() => ({}))) as Record<string, unknown>) : {};

  // Strictly independent of Creator Monetization enrollment, followers, or auth status!
  const country = String(url.searchParams.get('country') ?? body.country ?? 'ZZ').trim().toUpperCase().slice(0, 2);
  const rawAge = Number(url.searchParams.get('viewerAge') ?? body.viewerAge ?? 13);
  const viewerAge = Number.isFinite(rawAge) ? Math.max(13, Math.min(120, Math.floor(rawAge))) : 13;
  const personalizedConsent =
    String(url.searchParams.get('consent') ?? body.personalizedConsent ?? 'contextual').toLowerCase() === 'personalized' ||
    body.personalizedConsent === true;

  const { data: cfg, error: cfgErr } = await admin
    .from('tu_global_ad_config')
    .select('global_ads_enabled, live_ad_network_enabled, ad_interval_min, ad_interval_max, max_ads_per_session, min_repeat_cooldown_slots, creator_share_rate, require_contextual_only_without_consent, min_viewable_ms, blocked_categories')
    .eq('id', 'default')
    .maybeSingle();

  if (cfgErr || !cfg) {
    return jsonResponse(req, 200, {
      ok: true,
      source: 'migration_pending',
      config: {
        globalAdsEnabled: true,
        liveAdNetworkEnabled: false,
        adIntervalMin: 6,
        adIntervalMax: 8,
        maxAdsPerSession: 10,
        minRepeatCooldownSlots: 4,
        minViewableMs: 2000,
      },
      consentMode: personalizedConsent ? 'PERSONALIZED' : 'CONTEXTUAL',
      creatives: [],
    });
  }

  const effectiveConsentMode =
    !personalizedConsent && cfg.require_contextual_only_without_consent ? 'CONTEXTUAL' : personalizedConsent ? 'PERSONALIZED' : 'CONTEXTUAL';

  if (!cfg.global_ads_enabled) {
    return jsonResponse(req, 200, {
      ok: true,
      source: 'supabase',
      config: {
        globalAdsEnabled: false,
        liveAdNetworkEnabled: Boolean(cfg.live_ad_network_enabled),
        adIntervalMin: cfg.ad_interval_min,
        adIntervalMax: cfg.ad_interval_max,
        maxAdsPerSession: cfg.max_ads_per_session,
        minRepeatCooldownSlots: cfg.min_repeat_cooldown_slots,
        minViewableMs: cfg.min_viewable_ms,
      },
      consentMode: effectiveConsentMode,
      creatives: [],
    });
  }

  const nowIso = new Date().toISOString();
  const { data: rawCreatives } = await admin
    .from('tu_sponsored_ad_creatives')
    .select('id, provider_key, advertiser_name, advertiser_domain, title, caption, media_url, thumbnail_url, cta_label, cta_url, category, min_age, target_countries, excluded_countries, allows_contextual')
    .eq('review_status', 'APPROVED')
    .lte('active_from', nowIso)
    .order('created_at', { ascending: false })
    .limit(50);

  const blockedCats = new Set<string>(Array.isArray(cfg.blocked_categories) ? cfg.blocked_categories : []);

  const filtered = (rawCreatives ?? []).filter((c) => {
    if (!c.media_url?.startsWith('https://') || !c.cta_url?.startsWith('https://')) return false;
    if (blockedCats.has(String(c.category ?? '').toLowerCase())) return false;
    if (viewerAge < Number(c.min_age ?? 13)) return false;
    if (effectiveConsentMode === 'CONTEXTUAL' && !c.allows_contextual) return false;
    const excluded: string[] = Array.isArray(c.excluded_countries) ? c.excluded_countries : [];
    if (excluded.includes(country)) return false;
    const targeted: string[] = Array.isArray(c.target_countries) ? c.target_countries : [];
    if (targeted.length > 0 && !targeted.includes(country)) return false;
    return true;
  });

  return jsonResponse(req, 200, {
    ok: true,
    source: 'supabase',
    config: {
      globalAdsEnabled: Boolean(cfg.global_ads_enabled),
      liveAdNetworkEnabled: Boolean(cfg.live_ad_network_enabled),
      adIntervalMin: cfg.ad_interval_min,
      adIntervalMax: cfg.ad_interval_max,
      maxAdsPerSession: cfg.max_ads_per_session,
      minRepeatCooldownSlots: cfg.min_repeat_cooldown_slots,
      minViewableMs: cfg.min_viewable_ms,
    },
    consentMode: effectiveConsentMode,
    creatives: filtered,
  });
});
