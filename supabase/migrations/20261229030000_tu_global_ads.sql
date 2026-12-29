-- =============================================================================
-- TALENT UNBOUND — Migration 009
-- Platform-Wide Global In-Feed Sponsored Video Advertising
-- Dedicated Project: zrrswraouvjceoacrkhw (NEVER run on GRSEI project!)
--
-- STRICT SAFETY & SEPARATION:
-- - Additive & backward-compatible ONLY. NEVER drops/recreates existing tables.
-- - Completely independent of Creator Monetization enrollment (Gifts, Partner,
--   Premium, etc.). Every eligible viewer can receive eligible ad slots.
-- - global_ads_enabled = true permits slot preparation & delivery of approved
--   creatives; live_ad_network_enabled REMAINS false until real provider approval.
-- - Creator ad revenue sharing (50/50 target) requires ALL THREE:
--     1. Verified provider revenue (p_verified_provider_revenue = true)
--     2. Valid documented provider attribution (p_provider_attribution_verified = true)
--        — NEVER triggered merely by ad adjacency next to a creator's video!
--     3. Active approved creator enrollment in ADS or PARTNER program
--   Otherwise, creator ad earnings remain $0.00 and platform revenue ledger
--   records 100% of verified platform revenue independently.
-- - Platform withdrawal service fee (15%) remains separate from ad revenue sharing.
-- =============================================================================

-- 1. Global Ad Serving & Frequency Configuration (Super Admin controlled)
CREATE TABLE IF NOT EXISTS public.tu_global_ad_config (
  id text PRIMARY KEY DEFAULT 'default' CHECK (id = 'default'),
  global_ads_enabled boolean NOT NULL DEFAULT true,
  live_ad_network_enabled boolean NOT NULL DEFAULT false,
  ad_interval_min integer NOT NULL DEFAULT 6 CHECK (ad_interval_min >= 3 AND ad_interval_min <= 50),
  ad_interval_max integer NOT NULL DEFAULT 8 CHECK (ad_interval_max >= ad_interval_min AND ad_interval_max <= 60),
  max_ads_per_session integer NOT NULL DEFAULT 10 CHECK (max_ads_per_session >= 1 AND max_ads_per_session <= 100),
  min_repeat_cooldown_slots integer NOT NULL DEFAULT 4 CHECK (min_repeat_cooldown_slots >= 1 AND min_repeat_cooldown_slots <= 50),
  creator_share_rate numeric(5,4) NOT NULL DEFAULT 0.5000 CHECK (creator_share_rate >= 0.0000 AND creator_share_rate <= 0.8000),
  require_provider_attribution boolean NOT NULL DEFAULT true CHECK (require_provider_attribution = true),
  require_contextual_only_without_consent boolean NOT NULL DEFAULT true,
  min_viewable_ms integer NOT NULL DEFAULT 2000 CHECK (min_viewable_ms >= 1000 AND min_viewable_ms <= 30000),
  blocked_categories text[] NOT NULL DEFAULT ARRAY['gambling_unlicensed', 'adult_explicit', 'illegal_goods', 'malware', 'scams']::text[],
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.tu_global_ad_config (id)
VALUES ('default')
ON CONFLICT (id) DO NOTHING;

-- 2. Approved Native Vertical Sponsored Video Ad Creatives (zero fake seeded rows)
CREATE TABLE IF NOT EXISTS public.tu_sponsored_ad_creatives (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_key text NOT NULL DEFAULT 'direct_approved'
    CHECK (provider_key IN ('direct_approved', 'google_ima_html5', 'google_admob_native', 'applovin_max')),
  advertiser_name text NOT NULL CHECK (char_length(trim(advertiser_name)) BETWEEN 2 AND 100),
  advertiser_domain text NOT NULL CHECK (char_length(trim(advertiser_domain)) BETWEEN 3 AND 160),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 120),
  caption text NOT NULL DEFAULT '' CHECK (char_length(caption) <= 300),
  media_url text NOT NULL CHECK (media_url ~* '^https://'),
  thumbnail_url text CHECK (thumbnail_url IS NULL OR thumbnail_url ~* '^https://'),
  cta_label text NOT NULL DEFAULT 'Learn More' CHECK (char_length(trim(cta_label)) BETWEEN 2 AND 40),
  cta_url text NOT NULL CHECK (cta_url ~* '^https://'),
  category text NOT NULL DEFAULT 'general' CHECK (char_length(trim(category)) BETWEEN 2 AND 60),
  min_age integer NOT NULL DEFAULT 13 CHECK (min_age >= 13 AND min_age <= 21),
  target_countries text[] NOT NULL DEFAULT ARRAY[]::text[],
  excluded_countries text[] NOT NULL DEFAULT ARRAY[]::text[],
  allows_contextual boolean NOT NULL DEFAULT true,
  review_status text NOT NULL DEFAULT 'PENDING'
    CHECK (review_status IN ('PENDING', 'APPROVED', 'REJECTED', 'PAUSED')),
  review_note text,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  active_from timestamptz NOT NULL DEFAULT now(),
  active_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tu_sponsored_creatives_serving
  ON public.tu_sponsored_ad_creatives (review_status, provider_key, active_from DESC);

-- 3. Append-Only Platform Ad Impressions & IVT Protection Log
CREATE TABLE IF NOT EXISTS public.tu_platform_ad_impressions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creative_id uuid REFERENCES public.tu_sponsored_ad_creatives(id) ON DELETE SET NULL,
  provider_key text NOT NULL DEFAULT 'none',
  viewer_hash text NOT NULL,
  viewer_country text NOT NULL DEFAULT 'ZZ',
  consent_mode text NOT NULL CHECK (consent_mode IN ('PERSONALIZED', 'CONTEXTUAL')),
  slot_index integer NOT NULL CHECK (slot_index >= 0),
  watch_duration_ms integer NOT NULL DEFAULT 0 CHECK (watch_duration_ms >= 0),
  classification text NOT NULL
    CHECK (classification IN ('VALID', 'INVALID_BOT', 'INVALID_DUPLICATE', 'INVALID_SHORT', 'INVALID_NO_CONSENT', 'INVALID_POLICY')),
  fraud_score numeric(5,2) NOT NULL DEFAULT 0.00,
  attributed_creator_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  provider_attribution_verified boolean NOT NULL DEFAULT false,
  revenue_micros bigint NOT NULL DEFAULT 0 CHECK (revenue_micros >= 0),
  currency text NOT NULL DEFAULT 'USD' CHECK (currency ~ '^[A-Z]{3}$'),
  provider_ref text,
  dedup_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tu_platform_ad_impr_created
  ON public.tu_platform_ad_impressions (created_at DESC, classification);

-- 4. Strictly Separate Append-Only Platform Advertising Revenue Ledger
--    (Completely isolated from tu_creator_earnings_ledger, tu_coin_ledger, tu_wallet_ledger)
CREATE TABLE IF NOT EXISTS public.tu_platform_ad_revenue_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  impression_id uuid REFERENCES public.tu_platform_ad_impressions(id) ON DELETE RESTRICT,
  entry_type text NOT NULL CHECK (entry_type IN ('PLATFORM_ONLY_REVENUE', 'PLATFORM_SHARE_50', 'REVERSAL_CLAWBACK')),
  provider_key text NOT NULL,
  gross_cents integer NOT NULL,
  platform_retained_cents integer NOT NULL,
  creator_share_cents integer NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'USD' CHECK (currency ~ '^[A-Z]{3}$'),
  provider_attribution_verified boolean NOT NULL DEFAULT false,
  attributed_creator_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  provider_settlement_ref text NOT NULL,
  idempotency_key text NOT NULL UNIQUE,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (gross_cents = platform_retained_cents + creator_share_cents)
);

CREATE INDEX IF NOT EXISTS idx_tu_platform_ad_rev_created
  ON public.tu_platform_ad_revenue_ledger (created_at DESC);

-- Ensure immutable append-only triggers (safe even if Migration 008 ran earlier)
CREATE OR REPLACE FUNCTION public.tu_prevent_ad_ledger_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Ad ledger table % is strictly append-only; insert a reversal entry instead.', TG_TABLE_NAME;
END;
$$;

DROP TRIGGER IF EXISTS trg_tu_platform_ad_impressions_immutable ON public.tu_platform_ad_impressions;
CREATE TRIGGER trg_tu_platform_ad_impressions_immutable
  BEFORE UPDATE OR DELETE ON public.tu_platform_ad_impressions
  FOR EACH ROW EXECUTE FUNCTION public.tu_prevent_ad_ledger_mutation();

DROP TRIGGER IF EXISTS trg_tu_platform_ad_rev_immutable ON public.tu_platform_ad_revenue_ledger;
CREATE TRIGGER trg_tu_platform_ad_rev_immutable
  BEFORE UPDATE OR DELETE ON public.tu_platform_ad_revenue_ledger
  FOR EACH ROW EXECUTE FUNCTION public.tu_prevent_ad_ledger_mutation();

-- 5. Strict Default-Deny Row-Level Security (uses Migration 001 helpers)
ALTER TABLE public.tu_global_ad_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tu_sponsored_ad_creatives ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tu_platform_ad_impressions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tu_platform_ad_revenue_ledger ENABLE ROW LEVEL SECURITY;

-- Config: readable by everyone so feed slot interval works for guests & new users; SUPER_ADMIN writes
DROP POLICY IF EXISTS "tu_global_ad_config_read" ON public.tu_global_ad_config;
CREATE POLICY "tu_global_ad_config_read"
  ON public.tu_global_ad_config FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "tu_global_ad_config_super_admin_write" ON public.tu_global_ad_config;
CREATE POLICY "tu_global_ad_config_super_admin_write"
  ON public.tu_global_ad_config FOR ALL
  USING (public.tu_is_super_admin())
  WITH CHECK (public.tu_is_super_admin());

-- Creatives: APPROVED active ads readable by all viewers; full access strictly ADMIN/SUPER_ADMIN
DROP POLICY IF EXISTS "tu_sponsored_creatives_read" ON public.tu_sponsored_ad_creatives;
CREATE POLICY "tu_sponsored_creatives_read"
  ON public.tu_sponsored_ad_creatives FOR SELECT
  USING (
    (review_status = 'APPROVED' AND active_from <= now() AND (active_until IS NULL OR active_until >= now()))
    OR public.tu_is_admin()
  );

DROP POLICY IF EXISTS "tu_sponsored_creatives_admin_write" ON public.tu_sponsored_ad_creatives;
CREATE POLICY "tu_sponsored_creatives_admin_write"
  ON public.tu_sponsored_ad_creatives FOR ALL
  USING (public.tu_is_admin())
  WITH CHECK (public.tu_is_admin());

-- Impressions & Platform Ad Revenue Ledger: strictly ADMIN/SUPER_ADMIN read-only; writes ONLY via service_role RPC
DROP POLICY IF EXISTS "tu_platform_ad_impressions_admin_read" ON public.tu_platform_ad_impressions;
CREATE POLICY "tu_platform_ad_impressions_admin_read"
  ON public.tu_platform_ad_impressions FOR SELECT
  USING (public.tu_is_admin());

DROP POLICY IF EXISTS "tu_platform_ad_rev_admin_read" ON public.tu_platform_ad_revenue_ledger;
CREATE POLICY "tu_platform_ad_rev_admin_read"
  ON public.tu_platform_ad_revenue_ledger FOR SELECT
  USING (public.tu_is_admin());

-- 6. Service-Role-Only Atomic RPCs

-- 6a. Record impression with IVT classification and ZERO fabricated revenue
CREATE OR REPLACE FUNCTION public.tu_record_ad_impression_atomic(
  p_creative_id uuid,
  p_provider_key text,
  p_viewer_hash text,
  p_viewer_country text,
  p_consent_mode text,
  p_slot_index integer,
  p_watch_duration_ms integer,
  p_is_bot boolean,
  p_dedup_key text
)
RETURNS TABLE(ok boolean, duplicate boolean, classification text, impression_id uuid, revenue_micros bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_min_ms integer := 2000;
  v_class text := 'VALID';
  v_fraud numeric(5,2) := 0.00;
  v_id uuid;
  v_mode text;
BEGIN
  IF p_dedup_key IS NULL OR char_length(trim(p_dedup_key)) < 6 THEN
    RAISE EXCEPTION 'Valid dedup_key is required.';
  END IF;

  SELECT COALESCE(min_viewable_ms, 2000) INTO v_min_ms
  FROM public.tu_global_ad_config WHERE id = 'default';

  v_mode := CASE WHEN UPPER(COALESCE(p_consent_mode, 'CONTEXTUAL')) = 'PERSONALIZED' THEN 'PERSONALIZED' ELSE 'CONTEXTUAL' END;

  IF p_is_bot THEN
    v_class := 'INVALID_BOT';
    v_fraud := 95.00;
  ELSIF COALESCE(p_watch_duration_ms, 0) < v_min_ms THEN
    v_class := 'INVALID_SHORT';
    v_fraud := 25.00;
  END IF;

  INSERT INTO public.tu_platform_ad_impressions (
    creative_id, provider_key, viewer_hash, viewer_country, consent_mode,
    slot_index, watch_duration_ms, classification, fraud_score,
    provider_attribution_verified, revenue_micros, currency, dedup_key
  )
  VALUES (
    p_creative_id, COALESCE(NULLIF(trim(p_provider_key), ''), 'none'),
    LEFT(COALESCE(p_viewer_hash, 'anon'), 64),
    UPPER(LEFT(COALESCE(p_viewer_country, 'ZZ'), 2)),
    v_mode, GREATEST(0, COALESCE(p_slot_index, 0)),
    GREATEST(0, COALESCE(p_watch_duration_ms, 0)),
    v_class, v_fraud, false, 0, 'USD', p_dedup_key
  )
  ON CONFLICT (dedup_key) DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NULL THEN
    RETURN QUERY SELECT true, true, 'INVALID_DUPLICATE'::text, NULL::uuid, 0::bigint;
    RETURN;
  END IF;

  RETURN QUERY SELECT true, false, v_class, v_id, 0::bigint;
END;
$$;

-- 6b. Settle ONLY verified provider ad revenue.
--     NEVER allocates 50/50 for mere adjacency! Requires ALL THREE:
--       (1) p_verified_provider_revenue = true & p_gross_cents > 0
--       (2) p_provider_attribution_verified = true & valid p_attributed_creator_id
--       (3) active approved creator enrollment in ADS or PARTNER program
--     Otherwise: 100% platform-retained, $0.00 creator earnings.
CREATE OR REPLACE FUNCTION public.tu_settle_verified_ad_revenue_atomic(
  p_impression_id uuid,
  p_provider_key text,
  p_gross_cents integer,
  p_currency text,
  p_verified_provider_revenue boolean,
  p_provider_attribution_verified boolean,
  p_attributed_creator_id uuid,
  p_provider_settlement_ref text,
  p_idempotency_key text
)
RETURNS TABLE(ok boolean, duplicate boolean, platform_retained_cents integer, creator_share_cents integer, entry_type text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_live_net boolean := false;
  v_share_rate numeric(5,4) := 0.5000;
  v_creator_enrolled boolean := false;
  v_platform_cents integer := 0;
  v_creator_cents integer := 0;
  v_entry_type text := 'PLATFORM_ONLY_REVENUE';
BEGIN
  IF NOT COALESCE(p_verified_provider_revenue, false) OR COALESCE(p_gross_cents, 0) <= 0 THEN
    RAISE EXCEPTION 'Verified provider revenue with positive gross cents is required.';
  END IF;

  SELECT COALESCE(live_ad_network_enabled, false), COALESCE(creator_share_rate, 0.5000)
    INTO v_live_net, v_share_rate
  FROM public.tu_global_ad_config WHERE id = 'default';

  IF NOT v_live_net THEN
    RAISE EXCEPTION 'live_ad_network_enabled is false; ad revenue settlement is paused.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.tu_platform_ad_revenue_ledger WHERE idempotency_key = p_idempotency_key) THEN
    SELECT l.platform_retained_cents, l.creator_share_cents, l.entry_type
      INTO v_platform_cents, v_creator_cents, v_entry_type
    FROM public.tu_platform_ad_revenue_ledger l
    WHERE l.idempotency_key = p_idempotency_key;
    RETURN QUERY SELECT true, true, v_platform_cents, v_creator_cents, v_entry_type;
    RETURN;
  END IF;

  -- Check documented provider attribution AND active approved ADS/PARTNER enrollment
  IF COALESCE(p_provider_attribution_verified, false) AND p_attributed_creator_id IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM public.tu_creator_program_enrollments e
      WHERE e.user_id = p_attributed_creator_id
        AND e.program_code IN ('ADS', 'PARTNER')
        AND e.status = 'ACTIVE'
    ) THEN
      v_creator_enrolled := true;
    END IF;
  END IF;

  IF v_creator_enrolled THEN
    v_creator_cents := ROUND(p_gross_cents * v_share_rate)::integer;
    v_platform_cents := GREATEST(0, p_gross_cents - v_creator_cents);
    v_entry_type := 'PLATFORM_SHARE_50';
  ELSE
    v_creator_cents := 0;
    v_platform_cents := p_gross_cents;
    v_entry_type := 'PLATFORM_ONLY_REVENUE';
  END IF;

  INSERT INTO public.tu_platform_ad_revenue_ledger (
    impression_id, entry_type, provider_key,
    gross_cents, platform_retained_cents, creator_share_cents,
    currency, provider_attribution_verified, attributed_creator_id,
    provider_settlement_ref, idempotency_key, note
  )
  VALUES (
    p_impression_id, v_entry_type, COALESCE(NULLIF(trim(p_provider_key), ''), 'unknown'),
    p_gross_cents, v_platform_cents, v_creator_cents,
    UPPER(COALESCE(p_currency, 'USD')),
    COALESCE(p_provider_attribution_verified, false),
    CASE WHEN v_creator_enrolled THEN p_attributed_creator_id ELSE NULL END,
    COALESCE(NULLIF(trim(p_provider_settlement_ref), ''), 'unreferenced'),
    p_idempotency_key,
    CASE WHEN v_creator_enrolled
      THEN 'Verified provider-attributed ad revenue split (50/50 target; 15% withdrawal fee remains separate).'
      ELSE 'Platform-retained ad revenue (no verified creator attribution or active ADS/PARTNER enrollment).'
    END
  );

  -- Credit creator earnings ledger ONLY when all 3 gates passed
  IF v_creator_enrolled AND v_creator_cents > 0 THEN
    INSERT INTO public.tu_creator_earnings_ledger (
      creator_id, entry_type, source_program,
      gross_cents, provider_fee_cents, platform_fee_cents, net_cents,
      currency, balance_bucket, idempotency_key, provider_transaction_id, note
    )
    VALUES (
      p_attributed_creator_id, 'AD_REVENUE_FINALIZED', 'ADS',
      p_gross_cents, 0, v_platform_cents, v_creator_cents,
      UPPER(COALESCE(p_currency, 'USD')), 'PENDING',
      'ad_share:' || p_idempotency_key, p_provider_settlement_ref,
      'Verified provider-attributed creator ad share (withdrawal 15% service fee applies separately at payout).'
    )
    ON CONFLICT (idempotency_key) DO NOTHING;
  END IF;

  RETURN QUERY SELECT true, false, v_platform_cents, v_creator_cents, v_entry_type;
END;
$$;

REVOKE ALL ON FUNCTION public.tu_record_ad_impression_atomic(uuid, text, text, text, text, integer, integer, boolean, text) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.tu_settle_verified_ad_revenue_atomic(uuid, text, integer, text, boolean, boolean, uuid, text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tu_record_ad_impression_atomic(uuid, text, text, text, text, integer, integer, boolean, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.tu_settle_verified_ad_revenue_atomic(uuid, text, integer, text, boolean, boolean, uuid, text, text) TO service_role;
