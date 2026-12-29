-- TALENT UNBOUND — Migration 007
-- Video Gifts (1,000-follower threshold), PayPal Merchant Settlement,
-- Append-Only Creator Earnings Ledger, Configurable Follower Milestones,
-- Authoritative Follows, and Multi-Device Push Notification Delivery.
--
-- SAFETY:
-- - Zero client-side balance modification.
-- - Zero invented gift prices (Super Admin configures tu_gift_catalog).
-- - Strict RLS + server-side SECURITY DEFINER RPCs with idempotency keys.
-- - Live money movement remains paused until PayPal secrets & webhook ID are active.

-- 1. Authoritative Gift Catalog (Super Admin managed; no fabricated prices)
CREATE TABLE IF NOT EXISTS public.tu_gift_catalog (
  id text PRIMARY KEY,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 80),
  description text NOT NULL DEFAULT '',
  image_url text,
  icon_key text NOT NULL DEFAULT 'gift',
  animation_type text NOT NULL DEFAULT 'pulse' CHECK (animation_type IN ('pulse', 'float', 'burst', 'spark', 'none')),
  price_cents integer NOT NULL CHECK (price_cents >= 50 AND price_cents <= 1000000),
  currency text NOT NULL DEFAULT 'USD' CHECK (char_length(currency) = 3),
  active boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  updated_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Authoritative Follows (unique pair, no self-follow, fraud prevention)
CREATE TABLE IF NOT EXISTS public.tu_follows (
  follower_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  followed_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, followed_id),
  CHECK (follower_id <> followed_id)
);

CREATE INDEX IF NOT EXISTS idx_tu_follows_followed_id ON public.tu_follows(followed_id);

-- 3. Authoritative Creator Gift Eligibility (1,000 genuine followers; distinct from 10K Partner Program)
CREATE TABLE IF NOT EXISTS public.tu_creator_gift_eligibility (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  authoritative_followers integer NOT NULL DEFAULT 0 CHECK (authoritative_followers >= 0),
  threshold_required integer NOT NULL DEFAULT 1000 CHECK (threshold_required >= 1),
  eligible boolean NOT NULL DEFAULT false,
  suspended_override boolean NOT NULL DEFAULT false,
  unlocked_at timestamptz,
  last_checked_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.tu_gift_eligibility_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  previous_eligible boolean NOT NULL,
  next_eligible boolean NOT NULL,
  followers_count integer NOT NULL,
  reason text NOT NULL,
  actor_id uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tu_gift_elig_hist_user ON public.tu_gift_eligibility_history(user_id, created_at DESC);

-- 4. Video Gift Orders & Verified Settlements
CREATE TABLE IF NOT EXISTS public.tu_video_gifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id text NOT NULL,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  recipient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  gift_id text NOT NULL REFERENCES public.tu_gift_catalog(id) ON DELETE RESTRICT,
  gift_name text NOT NULL,
  gross_cents integer NOT NULL CHECK (gross_cents >= 50),
  provider_fee_cents integer NOT NULL DEFAULT 0 CHECK (provider_fee_cents >= 0),
  platform_fee_cents integer NOT NULL CHECK (platform_fee_cents >= 0),
  creator_net_cents integer NOT NULL CHECK (creator_net_cents >= 0),
  currency text NOT NULL DEFAULT 'USD' CHECK (char_length(currency) = 3),
  payment_provider text NOT NULL CHECK (payment_provider IN ('paypal', 'google_play', 'other_store')),
  billing_channel text NOT NULL CHECK (billing_channel IN ('web', 'google_play', 'android_direct', 'ios_appstore')),
  provider_order_id text UNIQUE,
  provider_capture_id text UNIQUE,
  provider_event_id text,
  idempotency_key text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'COMPLETED', 'FAILED', 'REFUNDED', 'DISPUTED', 'REVERSED')),
  failure_reason text,
  refund_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  refunded_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (sender_id <> recipient_id),
  CHECK (gross_cents = provider_fee_cents + platform_fee_cents + creator_net_cents)
);

CREATE INDEX IF NOT EXISTS idx_tu_video_gifts_recipient ON public.tu_video_gifts(recipient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tu_video_gifts_sender ON public.tu_video_gifts(sender_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tu_video_gifts_post ON public.tu_video_gifts(post_id, created_at DESC);

-- 5. Append-Only Creator Earnings Ledger (separate from merchant PayPal account receipt)
CREATE TABLE IF NOT EXISTS public.tu_creator_earnings_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  video_gift_id uuid REFERENCES public.tu_video_gifts(id) ON DELETE RESTRICT,
  entry_type text NOT NULL CHECK (entry_type IN ('GIFT_EARNED', 'REFUND_REVERSAL', 'DISPUTE_HOLD', 'DISPUTE_WON', 'PAYOUT_SETTLED')),
  gross_cents integer NOT NULL DEFAULT 0,
  provider_fee_cents integer NOT NULL DEFAULT 0,
  platform_fee_cents integer NOT NULL DEFAULT 0,
  net_cents integer NOT NULL,
  currency text NOT NULL DEFAULT 'USD' CHECK (char_length(currency) = 3),
  balance_bucket text NOT NULL CHECK (balance_bucket IN ('PENDING', 'AVAILABLE')),
  idempotency_key text NOT NULL UNIQUE,
  provider_transaction_id text,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tu_creator_earnings_creator ON public.tu_creator_earnings_ledger(creator_id, created_at DESC);

-- 6. Configurable Follower Milestones (initial thresholds: 100, 500, 1000, 5000, 10000)
CREATE TABLE IF NOT EXISTS public.tu_follower_milestones (
  threshold integer PRIMARY KEY CHECK (threshold >= 1),
  label text NOT NULL,
  unlocks_video_gifts boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.tu_follower_milestones (threshold, label, unlocks_video_gifts, active, sort_order)
VALUES
  (100, '100 Followers', false, true, 1),
  (500, '500 Followers', false, true, 2),
  (1000, '1,000 Followers — Video Gifts Unlocked', true, true, 3),
  (5000, '5,000 Followers', false, true, 4),
  (10000, '10,000 Followers', false, true, 5)
ON CONFLICT (threshold) DO NOTHING;

-- Unique constraint ensures each milestone fires EXACTLY ONCE per creator
CREATE TABLE IF NOT EXISTS public.tu_creator_milestone_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  milestone_threshold integer NOT NULL REFERENCES public.tu_follower_milestones(threshold) ON DELETE CASCADE,
  followers_at_achievement integer NOT NULL,
  unlocked_video_gifts boolean NOT NULL DEFAULT false,
  notified_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, milestone_threshold)
);

-- 7. Push Device Tokens, Notification Preferences & Delivery Logs
CREATE TABLE IF NOT EXISTS public.tu_push_device_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_id text NOT NULL CHECK (char_length(device_id) BETWEEN 4 AND 128),
  platform text NOT NULL CHECK (platform IN ('android', 'web', 'ios')),
  token text NOT NULL CHECK (char_length(token) BETWEEN 16 AND 4096),
  active boolean NOT NULL DEFAULT true,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  invalidated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, device_id)
);

CREATE INDEX IF NOT EXISTS idx_tu_push_tokens_user_active ON public.tu_push_device_tokens(user_id) WHERE active = true;

CREATE TABLE IF NOT EXISTS public.tu_notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  follow_enabled boolean NOT NULL DEFAULT true,
  new_post_enabled boolean NOT NULL DEFAULT true,
  milestone_enabled boolean NOT NULL DEFAULT true,
  gift_enabled boolean NOT NULL DEFAULT true,
  push_enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.tu_notification_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id text NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('in_app', 'fcm', 'web_push')),
  device_token_id uuid REFERENCES public.tu_push_device_tokens(id) ON DELETE SET NULL,
  status text NOT NULL CHECK (status IN ('QUEUED', 'SENT', 'FAILED', 'SKIPPED_PREF', 'SKIPPED_BLOCKED', 'SKIPPED_NO_CREDENTIALS', 'INVALID_TOKEN')),
  provider_message_id text,
  error_message text,
  attempts integer NOT NULL DEFAULT 0,
  dedup_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 8. Row-Level Security (Strict Default-Deny)
ALTER TABLE public.tu_gift_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tu_follows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tu_creator_gift_eligibility ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tu_gift_eligibility_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tu_video_gifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tu_creator_earnings_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tu_follower_milestones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tu_creator_milestone_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tu_push_device_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tu_notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tu_notification_deliveries ENABLE ROW LEVEL SECURITY;

-- Gift catalog: everyone can read active items; only SUPER_ADMIN writes
DROP POLICY IF EXISTS "tu_gift_catalog_read_active" ON public.tu_gift_catalog;
CREATE POLICY "tu_gift_catalog_read_active" ON public.tu_gift_catalog
  FOR SELECT USING (
    active = true
    OR EXISTS (
      SELECT 1 FROM public.tu_user_roles r
      WHERE r.user_id = auth.uid() AND r.role = 'SUPER_ADMIN'
    )
  );

DROP POLICY IF EXISTS "tu_gift_catalog_super_admin_write" ON public.tu_gift_catalog;
CREATE POLICY "tu_gift_catalog_super_admin_write" ON public.tu_gift_catalog
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.tu_user_roles r
      WHERE r.user_id = auth.uid() AND r.role = 'SUPER_ADMIN'
    )
  ) WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.tu_user_roles r
      WHERE r.user_id = auth.uid() AND r.role = 'SUPER_ADMIN'
    )
  );

-- Follows: users read own follows & follower counts; insert/delete only as themselves
DROP POLICY IF EXISTS "tu_follows_select" ON public.tu_follows;
CREATE POLICY "tu_follows_select" ON public.tu_follows
  FOR SELECT USING (auth.uid() = follower_id OR auth.uid() = followed_id);

DROP POLICY IF EXISTS "tu_follows_insert_self" ON public.tu_follows;
CREATE POLICY "tu_follows_insert_self" ON public.tu_follows
  FOR INSERT WITH CHECK (auth.uid() = follower_id AND follower_id <> followed_id);

DROP POLICY IF EXISTS "tu_follows_delete_self" ON public.tu_follows;
CREATE POLICY "tu_follows_delete_self" ON public.tu_follows
  FOR DELETE USING (auth.uid() = follower_id);

-- Eligibility: public read of eligible boolean is safe; history is owner or SUPER_ADMIN
DROP POLICY IF EXISTS "tu_gift_elig_read" ON public.tu_creator_gift_eligibility;
CREATE POLICY "tu_gift_elig_read" ON public.tu_creator_gift_eligibility
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "tu_gift_elig_hist_read" ON public.tu_gift_eligibility_history;
CREATE POLICY "tu_gift_elig_hist_read" ON public.tu_gift_eligibility_history
  FOR SELECT USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.tu_user_roles r
      WHERE r.user_id = auth.uid() AND r.role = 'SUPER_ADMIN'
    )
  );

-- Video gifts & creator earnings ledger: strictly read-only to sender/recipient/SUPER_ADMIN (writes ONLY via service-role Edge Functions)
DROP POLICY IF EXISTS "tu_video_gifts_read" ON public.tu_video_gifts;
CREATE POLICY "tu_video_gifts_read" ON public.tu_video_gifts
  FOR SELECT USING (
    auth.uid() = sender_id
    OR auth.uid() = recipient_id
    OR EXISTS (
      SELECT 1 FROM public.tu_user_roles r
      WHERE r.user_id = auth.uid() AND r.role = 'SUPER_ADMIN'
    )
  );

DROP POLICY IF EXISTS "tu_creator_earnings_read" ON public.tu_creator_earnings_ledger;
CREATE POLICY "tu_creator_earnings_read" ON public.tu_creator_earnings_ledger
  FOR SELECT USING (
    auth.uid() = creator_id
    OR EXISTS (
      SELECT 1 FROM public.tu_user_roles r
      WHERE r.user_id = auth.uid() AND r.role = 'SUPER_ADMIN'
    )
  );

-- Milestones: readable by all; configurable ONLY by SUPER_ADMIN
DROP POLICY IF EXISTS "tu_milestones_read" ON public.tu_follower_milestones;
CREATE POLICY "tu_milestones_read" ON public.tu_follower_milestones
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "tu_milestones_super_admin_write" ON public.tu_follower_milestones;
CREATE POLICY "tu_milestones_super_admin_write" ON public.tu_follower_milestones
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.tu_user_roles r
      WHERE r.user_id = auth.uid() AND r.role = 'SUPER_ADMIN'
    )
  ) WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.tu_user_roles r
      WHERE r.user_id = auth.uid() AND r.role = 'SUPER_ADMIN'
    )
  );

DROP POLICY IF EXISTS "tu_milestone_events_read" ON public.tu_creator_milestone_events;
CREATE POLICY "tu_milestone_events_read" ON public.tu_creator_milestone_events
  FOR SELECT USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.tu_user_roles r
      WHERE r.user_id = auth.uid() AND r.role = 'SUPER_ADMIN'
    )
  );

-- Push tokens & preferences: strictly owner-scoped
DROP POLICY IF EXISTS "tu_push_tokens_owner" ON public.tu_push_device_tokens;
CREATE POLICY "tu_push_tokens_owner" ON public.tu_push_device_tokens
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "tu_notif_prefs_owner" ON public.tu_notification_preferences;
CREATE POLICY "tu_notif_prefs_owner" ON public.tu_notification_preferences
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "tu_notif_deliveries_read" ON public.tu_notification_deliveries;
CREATE POLICY "tu_notif_deliveries_read" ON public.tu_notification_deliveries
  FOR SELECT USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.tu_user_roles r
      WHERE r.user_id = auth.uid() AND r.role = 'SUPER_ADMIN'
    )
  );

-- 9. Atomic Recompute Eligibility RPC (authoritative follower count only)
CREATE OR REPLACE FUNCTION public.tu_recompute_gift_eligibility(p_user_id uuid, p_reason text DEFAULT 'follower_change')
RETURNS TABLE(authoritative_followers integer, eligible boolean, newly_unlocked boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer := 0;
  v_prev_eligible boolean := false;
  v_suspended boolean := false;
  v_next_eligible boolean := false;
  v_threshold integer := 1000;
BEGIN
  SELECT COUNT(*)::integer INTO v_count
  FROM public.tu_follows
  WHERE followed_id = p_user_id;

  SELECT COALESCE(e.eligible, false), COALESCE(e.suspended_override, false)
  INTO v_prev_eligible, v_suspended
  FROM public.tu_creator_gift_eligibility e
  WHERE e.user_id = p_user_id;

  SELECT COALESCE(MIN(m.threshold), 1000) INTO v_threshold
  FROM public.tu_follower_milestones m
  WHERE m.unlocks_video_gifts = true AND m.active = true;

  v_next_eligible := (v_count >= v_threshold) AND (NOT v_suspended);

  INSERT INTO public.tu_creator_gift_eligibility (
    user_id, authoritative_followers, threshold_required, eligible, unlocked_at, last_checked_at, updated_at
  )
  VALUES (
    p_user_id, v_count, v_threshold, v_next_eligible,
    CASE WHEN v_next_eligible THEN now() ELSE NULL END,
    now(), now()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    authoritative_followers = EXCLUDED.authoritative_followers,
    threshold_required = EXCLUDED.threshold_required,
    eligible = EXCLUDED.eligible,
    unlocked_at = COALESCE(tu_creator_gift_eligibility.unlocked_at, EXCLUDED.unlocked_at),
    last_checked_at = now(),
    updated_at = now();

  IF v_next_eligible IS DISTINCT FROM v_prev_eligible THEN
    INSERT INTO public.tu_gift_eligibility_history (
      user_id, previous_eligible, next_eligible, followers_count, reason
    )
    VALUES (p_user_id, v_prev_eligible, v_next_eligible, v_count, p_reason);
  END IF;

  RETURN QUERY SELECT v_count, v_next_eligible, (v_next_eligible AND NOT v_prev_eligible);
END;
$$;

-- 10. Atomic Idempotent Video Gift Settlement RPC (called ONLY by service-role Edge Functions)
CREATE OR REPLACE FUNCTION public.tu_settle_video_gift(
  p_order_id text,
  p_capture_id text,
  p_provider_fee_cents integer,
  p_event_id text DEFAULT NULL
)
RETURNS TABLE(ok boolean, duplicate boolean, gift_row_id uuid, creator_net_cents integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_gift public.tu_video_gifts%ROWTYPE;
  v_platform_fee integer;
  v_creator_net integer;
  v_ledger_idem text;
BEGIN
  SELECT * INTO v_gift
  FROM public.tu_video_gifts
  WHERE provider_order_id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, false, NULL::uuid, 0;
    RETURN;
  END IF;

  IF v_gift.status = 'COMPLETED' THEN
    RETURN QUERY SELECT true, true, v_gift.id, v_gift.creator_net_cents;
    RETURN;
  END IF;

  -- Approved 15% platform service fee; provider fee subtracted transparently
  v_platform_fee := ROUND(v_gift.gross_cents * 0.15)::integer;
  v_creator_net := GREATEST(0, v_gift.gross_cents - v_platform_fee - GREATEST(0, p_provider_fee_cents));

  UPDATE public.tu_video_gifts SET
    status = 'COMPLETED',
    provider_capture_id = p_capture_id,
    provider_fee_cents = GREATEST(0, p_provider_fee_cents),
    platform_fee_cents = v_platform_fee,
    creator_net_cents = v_creator_net,
    provider_event_id = COALESCE(p_event_id, provider_event_id),
    completed_at = now(),
    updated_at = now()
  WHERE id = v_gift.id;

  v_ledger_idem := 'gift_settled:' || v_gift.id::text;

  INSERT INTO public.tu_creator_earnings_ledger (
    creator_id, video_gift_id, entry_type,
    gross_cents, provider_fee_cents, platform_fee_cents, net_cents,
    currency, balance_bucket, idempotency_key, provider_transaction_id, note
  )
  VALUES (
    v_gift.recipient_id, v_gift.id, 'GIFT_EARNED',
    v_gift.gross_cents, GREATEST(0, p_provider_fee_cents), v_platform_fee, v_creator_net,
    v_gift.currency, 'PENDING', v_ledger_idem, p_capture_id,
    'Verified Video Gift: ' || v_gift.gift_name
  )
  ON CONFLICT (idempotency_key) DO NOTHING;

  RETURN QUERY SELECT true, false, v_gift.id, v_creator_net;
END;
$$;

-- 11. Atomic Idempotent Refund / Dispute / Reversal RPC
CREATE OR REPLACE FUNCTION public.tu_reverse_video_gift(
  p_capture_id text,
  p_new_status text,
  p_reason text,
  p_event_id text
)
RETURNS TABLE(ok boolean, duplicate boolean, gift_row_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_gift public.tu_video_gifts%ROWTYPE;
  v_entry_type text;
  v_idem text;
BEGIN
  IF p_new_status NOT IN ('REFUNDED', 'DISPUTED', 'REVERSED') THEN
    RAISE EXCEPTION 'Invalid reversal status %', p_new_status;
  END IF;

  SELECT * INTO v_gift
  FROM public.tu_video_gifts
  WHERE provider_capture_id = p_capture_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, false, NULL::uuid;
    RETURN;
  END IF;

  v_entry_type := CASE
    WHEN p_new_status = 'DISPUTED' THEN 'DISPUTE_HOLD'
    ELSE 'REFUND_REVERSAL'
  END;
  v_idem := 'gift_rev:' || v_gift.id::text || ':' || p_new_status;

  IF EXISTS (SELECT 1 FROM public.tu_creator_earnings_ledger WHERE idempotency_key = v_idem) THEN
    RETURN QUERY SELECT true, true, v_gift.id;
    RETURN;
  END IF;

  UPDATE public.tu_video_gifts SET
    status = p_new_status,
    refund_reason = p_reason,
    provider_event_id = COALESCE(p_event_id, provider_event_id),
    refunded_at = CASE WHEN p_new_status IN ('REFUNDED', 'REVERSED') THEN now() ELSE refunded_at END,
    updated_at = now()
  WHERE id = v_gift.id;

  INSERT INTO public.tu_creator_earnings_ledger (
    creator_id, video_gift_id, entry_type,
    gross_cents, provider_fee_cents, platform_fee_cents, net_cents,
    currency, balance_bucket, idempotency_key, provider_transaction_id, note
  )
  VALUES (
    v_gift.recipient_id, v_gift.id, v_entry_type,
    -v_gift.gross_cents, -v_gift.provider_fee_cents, -v_gift.platform_fee_cents, -v_gift.creator_net_cents,
    v_gift.currency, 'AVAILABLE', v_idem, p_capture_id,
    'Provider ' || p_new_status || ': ' || COALESCE(p_reason, 'no reason provided')
  );

  RETURN QUERY SELECT true, false, v_gift.id;
END;
$$;

REVOKE ALL ON FUNCTION public.tu_recompute_gift_eligibility(uuid, text) FROM public;
REVOKE ALL ON FUNCTION public.tu_settle_video_gift(text, text, integer, text) FROM public;
REVOKE ALL ON FUNCTION public.tu_reverse_video_gift(text, text, text, text) FROM public;
GRANT EXECUTE ON FUNCTION public.tu_recompute_gift_eligibility(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.tu_settle_video_gift(text, text, integer, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.tu_reverse_video_gift(text, text, text, text) TO service_role;
