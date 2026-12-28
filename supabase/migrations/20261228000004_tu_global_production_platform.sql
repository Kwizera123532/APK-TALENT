-- TALENT UNBOUND — Global Production Platform Schema Extension (Migration 004)
-- Isolated to Supabase project: zrrswraouvjceoacrkhw ONLY.
-- Additive migration extending migrations 001–003. Strict RLS enforced on every table.
-- Never hardcode credentials, service_role keys, or fake financial rows.

-- Role helper used by the RLS policies below.
-- It only answers for the caller's own auth.uid(); service-role Edge Functions bypass RLS.
CREATE OR REPLACE FUNCTION public.tu_has_min_role(p_user_id uuid, p_min_role text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $
  SELECT COALESCE((
    SELECT
      CASE r.role
        WHEN 'SUPER_ADMIN' THEN 100
        WHEN 'GRSEI_ADMIN' THEN 80
        WHEN 'MODERATOR' THEN 60
        WHEN 'CREATOR' THEN 20
        WHEN 'USER' THEN 10
        ELSE 0
      END
      >=
      CASE p_min_role
        WHEN 'SUPER_ADMIN' THEN 100
        WHEN 'GRSEI_ADMIN' THEN 80
        WHEN 'MODERATOR' THEN 60
        WHEN 'CREATOR' THEN 20
        WHEN 'USER' THEN 10
        ELSE 1000
      END
    FROM public.tu_user_roles r
    WHERE r.user_id = p_user_id
      AND p_user_id = auth.uid()
  ), false);
$;

REVOKE ALL ON FUNCTION public.tu_has_min_role(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tu_has_min_role(uuid, text) TO authenticated;

-- 1. Private 18+ Age & Identity Verification (DOB is strictly private, never publicly readable)
CREATE TABLE IF NOT EXISTS public.tu_age_identity_verifications (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  birth_date date,
  is_adult_declared boolean NOT NULL DEFAULT false,
  identity_status text NOT NULL DEFAULT 'UNVERIFIED'
    CHECK (identity_status IN ('UNVERIFIED', 'PENDING', 'VERIFIED', 'REJECTED', 'SUSPENDED')),
  document_country text,
  provider_name text,
  provider_reference text,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  rejection_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.tu_age_identity_verifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tu_age_id_owner_select" ON public.tu_age_identity_verifications;
CREATE POLICY "tu_age_id_owner_select"
  ON public.tu_age_identity_verifications FOR SELECT
  USING (auth.uid() = user_id OR public.tu_has_min_role(auth.uid(), 'GRSEI_ADMIN'));

DROP POLICY IF EXISTS "tu_age_id_owner_insert" ON public.tu_age_identity_verifications;
CREATE POLICY "tu_age_id_owner_insert"
  ON public.tu_age_identity_verifications FOR INSERT
  WITH CHECK (auth.uid() = user_id AND identity_status IN ('UNVERIFIED', 'PENDING'));

-- Prevent self-approval of identity verification
DROP POLICY IF EXISTS "tu_age_id_owner_update" ON public.tu_age_identity_verifications;
CREATE POLICY "tu_age_id_owner_update"
  ON public.tu_age_identity_verifications FOR UPDATE
  USING (public.tu_has_min_role(auth.uid(), 'GRSEI_ADMIN'))
  WITH CHECK (public.tu_has_min_role(auth.uid(), 'GRSEI_ADMIN'));

-- 2. Creator Partner Program Qualification Periods (3-month rolling window)
-- Missed 3-month window resets period_qualified_views ONLY — followers & history remain untouched.
CREATE TABLE IF NOT EXISTS public.tu_qualification_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  window_start timestamptz NOT NULL DEFAULT now(),
  window_end timestamptz NOT NULL DEFAULT (now() + interval '3 months'),
  followers_snapshot integer NOT NULL DEFAULT 0 CHECK (followers_snapshot >= 0),
  period_qualified_views integer NOT NULL DEFAULT 0 CHECK (period_qualified_views >= 0),
  target_followers integer NOT NULL DEFAULT 10000,
  target_qualified_views integer NOT NULL DEFAULT 200000,
  status text NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'QUALIFIED', 'EXPIRED_RESET', 'SUSPENDED')),
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tu_qual_periods_user_status
  ON public.tu_qualification_periods (user_id, status, window_end DESC);

ALTER TABLE public.tu_qualification_periods ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tu_qual_periods_select" ON public.tu_qualification_periods;
CREATE POLICY "tu_qual_periods_select"
  ON public.tu_qualification_periods FOR SELECT
  USING (auth.uid() = user_id OR public.tu_has_min_role(auth.uid(), 'GRSEI_ADMIN'));

-- 3. Partner Program Applications (Admin-reviewed)
CREATE TABLE IF NOT EXISTS public.tu_partner_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  qualification_period_id uuid REFERENCES public.tu_qualification_periods(id) ON DELETE SET NULL,
  followers_at_apply integer NOT NULL DEFAULT 0 CHECK (followers_at_apply >= 0),
  qualified_views_at_apply integer NOT NULL DEFAULT 0 CHECK (qualified_views_at_apply >= 0),
  payment_account_verified boolean NOT NULL DEFAULT false,
  identity_verified boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'INFO_REQUESTED', 'APPROVED', 'REJECTED', 'SUSPENDED')),
  decision_reason text,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tu_partner_apps_status
  ON public.tu_partner_applications (status, created_at DESC);

ALTER TABLE public.tu_partner_applications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tu_partner_apps_select" ON public.tu_partner_applications;
CREATE POLICY "tu_partner_apps_select"
  ON public.tu_partner_applications FOR SELECT
  USING (auth.uid() = user_id OR public.tu_has_min_role(auth.uid(), 'GRSEI_ADMIN'));

DROP POLICY IF EXISTS "tu_partner_apps_admin_update" ON public.tu_partner_applications;
CREATE POLICY "tu_partner_apps_admin_update"
  ON public.tu_partner_applications FOR UPDATE
  USING (public.tu_has_min_role(auth.uid(), 'GRSEI_ADMIN'))
  WITH CHECK (public.tu_has_min_role(auth.uid(), 'GRSEI_ADMIN'));

-- Server-side rollover RPC: expires missed 3-month window, resets ONLY qualified views to 0, preserves followers & history
CREATE OR REPLACE FUNCTION public.tu_rollover_qualification_period(p_user_id uuid, p_followers integer)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_active record;
  v_new_id uuid;
BEGIN
  SELECT * INTO v_active
  FROM public.tu_qualification_periods
  WHERE user_id = p_user_id AND status = 'ACTIVE'
  ORDER BY window_end DESC
  LIMIT 1
  FOR UPDATE;

  IF FOUND AND v_active.window_end <= now() THEN
    UPDATE public.tu_qualification_periods
    SET status = CASE
          WHEN v_active.period_qualified_views >= v_active.target_qualified_views
               AND GREATEST(COALESCE(p_followers, 0), v_active.followers_snapshot) >= v_active.target_followers
          THEN 'QUALIFIED'
          ELSE 'EXPIRED_RESET'
        END,
        followers_snapshot = GREATEST(COALESCE(p_followers, 0), v_active.followers_snapshot),
        closed_at = now(),
        updated_at = now()
    WHERE id = v_active.id;

    INSERT INTO public.tu_qualification_periods (
      user_id, window_start, window_end, followers_snapshot, period_qualified_views, status
    ) VALUES (
      p_user_id, now(), now() + interval '3 months', GREATEST(COALESCE(p_followers, 0), 0), 0, 'ACTIVE'
    )
    RETURNING id INTO v_new_id;

    RETURN v_new_id;
  ELSIF NOT FOUND THEN
    INSERT INTO public.tu_qualification_periods (
      user_id, window_start, window_end, followers_snapshot, period_qualified_views, status
    ) VALUES (
      p_user_id, now(), now() + interval '3 months', GREATEST(COALESCE(p_followers, 0), 0), 0, 'ACTIVE'
    )
    RETURNING id INTO v_new_id;

    RETURN v_new_id;
  END IF;

  RETURN v_active.id;
END;
$$;

REVOKE ALL ON FUNCTION public.tu_rollover_qualification_period(uuid, integer) FROM PUBLIC, anon, authenticated;

-- 4. Qualified Views & Anti-Fraud Telemetry (distinguishes ordinary vs qualified vs invalid views)
CREATE TABLE IF NOT EXISTS public.tu_qualified_view_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id text NOT NULL,
  creator_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  viewer_hash text NOT NULL,
  viewer_country text NOT NULL DEFAULT 'ZZ',
  watch_duration_ms integer NOT NULL DEFAULT 0 CHECK (watch_duration_ms >= 0),
  dedup_key text NOT NULL UNIQUE,
  view_classification text NOT NULL
    CHECK (view_classification IN ('ORDINARY', 'QUALIFIED', 'INVALID_BOT', 'INVALID_DUPLICATE', 'INVALID_SHORT')),
  ad_impression boolean NOT NULL DEFAULT false,
  monetized_ad_impression boolean NOT NULL DEFAULT false,
  fraud_score numeric(5,2) NOT NULL DEFAULT 0.00,
  estimated_revenue_usd numeric(12,6) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tu_qviews_creator_date
  ON public.tu_qualified_view_events (creator_id, view_classification, created_at DESC);

ALTER TABLE public.tu_qualified_view_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tu_qviews_owner_or_admin_select" ON public.tu_qualified_view_events;
CREATE POLICY "tu_qviews_owner_or_admin_select"
  ON public.tu_qualified_view_events FOR SELECT
  USING (auth.uid() = creator_id OR public.tu_has_min_role(auth.uid(), 'GRSEI_ADMIN'));

-- 5. Daily Country-Aware Ad Revenue Attribution (estimated vs finalized strictly separated)
CREATE TABLE IF NOT EXISTS public.tu_ad_revenue_daily (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  report_date date NOT NULL,
  country_code text NOT NULL,
  ordinary_views integer NOT NULL DEFAULT 0,
  qualified_views integer NOT NULL DEFAULT 0,
  invalid_views integer NOT NULL DEFAULT 0,
  ad_impressions integer NOT NULL DEFAULT 0,
  monetized_ad_impressions integer NOT NULL DEFAULT 0,
  estimated_revenue_usd numeric(14,4) NOT NULL DEFAULT 0,
  finalized_revenue_usd numeric(14,4) NOT NULL DEFAULT 0,
  ad_network_provider text,
  settlement_status text NOT NULL DEFAULT 'ESTIMATED'
    CHECK (settlement_status IN ('ESTIMATED', 'FINALIZED', 'DISPUTED', 'CLAWED_BACK')),
  provider_reference text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (creator_id, report_date, country_code)
);

ALTER TABLE public.tu_ad_revenue_daily ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tu_ad_rev_select" ON public.tu_ad_revenue_daily;
CREATE POLICY "tu_ad_rev_select"
  ON public.tu_ad_revenue_daily FOR SELECT
  USING (auth.uid() = creator_id OR public.tu_has_min_role(auth.uid(), 'GRSEI_ADMIN'));

-- 6. Premium Membership ($15.00/mo — does NOT automatically grant Verified Badge)
CREATE TABLE IF NOT EXISTS public.tu_premium_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_code text NOT NULL DEFAULT 'tu_premium_monthly',
  price_usd numeric(10,2) NOT NULL DEFAULT 15.00 CHECK (price_usd = 15.00),
  billing_interval text NOT NULL DEFAULT 'monthly',
  status text NOT NULL DEFAULT 'PENDING_PAYMENT'
    CHECK (status IN ('PENDING_PAYMENT', 'ACTIVE', 'PAST_DUE', 'CANCELLED', 'EXPIRED')),
  auto_renew boolean NOT NULL DEFAULT true,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  terms_disclosed_at timestamptz NOT NULL DEFAULT now(),
  current_period_start timestamptz,
  current_period_end timestamptz,
  provider_name text,
  provider_subscription_id text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.tu_premium_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tu_premium_select" ON public.tu_premium_subscriptions;
CREATE POLICY "tu_premium_select"
  ON public.tu_premium_subscriptions FOR SELECT
  USING (auth.uid() = user_id OR public.tu_has_min_role(auth.uid(), 'GRSEI_ADMIN'));

-- 7. Separate Verified Badge Applications (never auto-granted by Premium payment)
CREATE TABLE IF NOT EXISTS public.tu_verification_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category text NOT NULL,
  legal_name text NOT NULL,
  notability_summary text NOT NULL,
  document_refs text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'DOCS_REQUESTED', 'APPROVED', 'REJECTED', 'REVOKED')),
  decision_reason text,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.tu_verification_applications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tu_verify_apps_select" ON public.tu_verification_applications;
CREATE POLICY "tu_verify_apps_select"
  ON public.tu_verification_applications FOR SELECT
  USING (auth.uid() = user_id OR public.tu_has_min_role(auth.uid(), 'GRSEI_ADMIN'));

DROP POLICY IF EXISTS "tu_verify_apps_insert" ON public.tu_verification_applications;
CREATE POLICY "tu_verify_apps_insert"
  ON public.tu_verification_applications FOR INSERT
  WITH CHECK (auth.uid() = user_id AND status = 'PENDING');

DROP POLICY IF EXISTS "tu_verify_apps_admin_update" ON public.tu_verification_applications;
CREATE POLICY "tu_verify_apps_admin_update"
  ON public.tu_verification_applications FOR UPDATE
  USING (public.tu_has_min_role(auth.uid(), 'GRSEI_ADMIN'))
  WITH CHECK (public.tu_has_min_role(auth.uid(), 'GRSEI_ADMIN'));

-- 8. Double-Entry Coin Wallets & Immutable Coin Ledger
CREATE TABLE IF NOT EXISTS public.tu_coin_wallets (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  coins_balance bigint NOT NULL DEFAULT 0 CHECK (coins_balance >= 0),
  lifetime_coins_purchased bigint NOT NULL DEFAULT 0,
  lifetime_coins_spent bigint NOT NULL DEFAULT 0,
  lifetime_coins_earned bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.tu_coin_wallets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tu_coin_wallets_select" ON public.tu_coin_wallets;
CREATE POLICY "tu_coin_wallets_select"
  ON public.tu_coin_wallets FOR SELECT
  USING (auth.uid() = user_id OR public.tu_has_min_role(auth.uid(), 'GRSEI_ADMIN'));

CREATE TABLE IF NOT EXISTS public.tu_coin_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  journal_id uuid NOT NULL,
  entry_type text NOT NULL CHECK (entry_type IN ('DEBIT', 'CREDIT')),
  coins_delta bigint NOT NULL CHECK (coins_delta <> 0),
  usd_equivalent numeric(12,4) NOT NULL DEFAULT 0,
  reason text NOT NULL,
  idempotency_key text UNIQUE,
  provider_reference text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tu_coin_ledger_user
  ON public.tu_coin_ledger (user_id, created_at DESC);

ALTER TABLE public.tu_coin_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tu_coin_ledger_select" ON public.tu_coin_ledger;
CREATE POLICY "tu_coin_ledger_select"
  ON public.tu_coin_ledger FOR SELECT
  USING (auth.uid() = user_id OR public.tu_has_min_role(auth.uid(), 'GRSEI_ADMIN'));

-- 9. International Bank Withdrawal Requests (15% platform fee disclosed separately from provider fees; 3–7 business day SLA)
CREATE TABLE IF NOT EXISTS public.tu_bank_payout_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  gross_amount_usd numeric(12,2) NOT NULL CHECK (gross_amount_usd > 0),
  platform_fee_rate numeric(5,4) NOT NULL DEFAULT 0.1500 CHECK (platform_fee_rate = 0.1500),
  platform_fee_usd numeric(12,2) NOT NULL CHECK (platform_fee_usd >= 0),
  provider_fee_usd numeric(12,2) NOT NULL DEFAULT 0 CHECK (provider_fee_usd >= 0),
  net_payout_usd numeric(12,2) NOT NULL CHECK (net_payout_usd >= 0),
  currency text NOT NULL DEFAULT 'USD',
  beneficiary_name text NOT NULL,
  bank_name text NOT NULL,
  bank_country text NOT NULL,
  account_last4 text NOT NULL,
  swift_bic_masked text,
  payout_sla_days text NOT NULL DEFAULT '3-7 business days',
  status text NOT NULL DEFAULT 'REQUESTED'
    CHECK (status IN ('REQUESTED', 'UNDER_REVIEW', 'APPROVED', 'PROCESSING', 'PAID', 'REJECTED', 'FAILED', 'REVERSED')),
  provider_reference text,
  admin_note text,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  paid_at timestamptz,
  idempotency_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tu_bank_payouts_status
  ON public.tu_bank_payout_requests (status, created_at DESC);

ALTER TABLE public.tu_bank_payout_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tu_bank_payouts_select" ON public.tu_bank_payout_requests;
CREATE POLICY "tu_bank_payouts_select"
  ON public.tu_bank_payout_requests FOR SELECT
  USING (auth.uid() = user_id OR public.tu_has_min_role(auth.uid(), 'GRSEI_ADMIN'));

-- 10. Suspension Appeals
CREATE TABLE IF NOT EXISTS public.tu_appeals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  subject_type text NOT NULL CHECK (subject_type IN ('ACCOUNT_SUSPENSION', 'CONTENT_REMOVAL', 'MONETIZATION_DECISION', 'VERIFICATION_DECISION')),
  reference_id text,
  statement text NOT NULL,
  evidence_refs text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'UNDER_REVIEW', 'APPROVED', 'REJECTED')),
  resolution_note text,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.tu_appeals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tu_appeals_select" ON public.tu_appeals;
CREATE POLICY "tu_appeals_select"
  ON public.tu_appeals FOR SELECT
  USING (auth.uid() = user_id OR public.tu_has_min_role(auth.uid(), 'MODERATOR'));

DROP POLICY IF EXISTS "tu_appeals_insert" ON public.tu_appeals;
CREATE POLICY "tu_appeals_insert"
  ON public.tu_appeals FOR INSERT
  WITH CHECK (auth.uid() = user_id AND status = 'OPEN');

-- 11. CHAT WITH TU — AI Support Conversations (strictly user-scoped)
CREATE TABLE IF NOT EXISTS public.tu_ai_support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant', 'system_error')),
  content text NOT NULL,
  model_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tu_ai_support_user
  ON public.tu_ai_support_messages (user_id, created_at DESC);

ALTER TABLE public.tu_ai_support_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tu_ai_support_select" ON public.tu_ai_support_messages;
CREATE POLICY "tu_ai_support_select"
  ON public.tu_ai_support_messages FOR SELECT
  USING (auth.uid() = user_id OR public.tu_has_min_role(auth.uid(), 'GRSEI_ADMIN'));

-- 12. CHAT TO HUMAN — Authorized Support Agents & Ticket System
CREATE TABLE IF NOT EXISTS public.tu_support_agents (
  id text PRIMARY KEY,
  display_name text NOT NULL UNIQUE,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  role_title text NOT NULL DEFAULT 'Support Specialist',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.tu_support_agents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tu_support_agents_read" ON public.tu_support_agents;
CREATE POLICY "tu_support_agents_read"
  ON public.tu_support_agents FOR SELECT
  USING (auth.uid() IS NOT NULL);

-- Seed ONLY the authorized human support team members (no auth passwords, no fake online claims)
INSERT INTO public.tu_support_agents (id, display_name, role_title, is_active) VALUES
  ('agent_sebastien', 'Sebastien', 'Lead Administrator & Support', true),
  ('agent_emedy', 'Emedy', 'Creator Support Specialist', true),
  ('agent_eduige', 'Eduige', 'Support & Safety Specialist', true),
  ('agent_imran', 'Imran', 'Payments & Trust Specialist', true),
  ('agent_espoir', 'Espoir', 'Community Support Specialist', true)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.tu_human_support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  subject text NOT NULL,
  category text NOT NULL DEFAULT 'GENERAL',
  status text NOT NULL DEFAULT 'OPEN'
    CHECK (status IN ('OPEN', 'ASSIGNED', 'WAITING_USER', 'RESOLVED', 'CLOSED')),
  assigned_agent_id text REFERENCES public.tu_support_agents(id) ON DELETE SET NULL,
  assigned_agent_name text,
  priority text NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('LOW', 'NORMAL', 'HIGH', 'URGENT')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_tu_support_tickets_status
  ON public.tu_human_support_tickets (status, updated_at DESC);

ALTER TABLE public.tu_human_support_tickets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tu_support_tickets_select" ON public.tu_human_support_tickets;
CREATE POLICY "tu_support_tickets_select"
  ON public.tu_human_support_tickets FOR SELECT
  USING (auth.uid() = user_id OR public.tu_has_min_role(auth.uid(), 'MODERATOR'));

CREATE TABLE IF NOT EXISTS public.tu_human_support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.tu_human_support_tickets(id) ON DELETE CASCADE,
  sender_type text NOT NULL CHECK (sender_type IN ('USER', 'AGENT', 'SYSTEM')),
  sender_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  sender_name text NOT NULL,
  body text NOT NULL,
  attachment_path text,
  delivery_status text NOT NULL DEFAULT 'SENT' CHECK (delivery_status IN ('SENT', 'DELIVERED', 'READ')),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.tu_human_support_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tu_support_msgs_select" ON public.tu_human_support_messages;
CREATE POLICY "tu_support_msgs_select"
  ON public.tu_human_support_messages FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.tu_human_support_tickets t
      WHERE t.id = ticket_id
        AND (t.user_id = auth.uid() OR public.tu_has_min_role(auth.uid(), 'MODERATOR'))
    )
  );

CREATE TABLE IF NOT EXISTS public.tu_human_support_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.tu_human_support_tickets(id) ON DELETE CASCADE,
  previous_agent_name text,
  new_agent_name text NOT NULL,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN ('ASSIGNED', 'TRANSFERRED', 'CLOSED', 'REOPENED')),
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.tu_human_support_assignments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tu_support_assignments_select" ON public.tu_human_support_assignments;
CREATE POLICY "tu_support_assignments_select"
  ON public.tu_human_support_assignments FOR SELECT
  USING (public.tu_has_min_role(auth.uid(), 'MODERATOR'));

-- 13. Persistent Notifications & Platform Configuration
CREATE TABLE IF NOT EXISTS public.tu_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_name text NOT NULL DEFAULT 'TALENT UNBOUND',
  notification_type text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  target_id text,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tu_notifications_recipient
  ON public.tu_notifications (recipient_id, is_read, created_at DESC);

ALTER TABLE public.tu_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tu_notifications_owner_select" ON public.tu_notifications;
CREATE POLICY "tu_notifications_owner_select"
  ON public.tu_notifications FOR SELECT
  USING (auth.uid() = recipient_id OR public.tu_has_min_role(auth.uid(), 'GRSEI_ADMIN'));

DROP POLICY IF EXISTS "tu_notifications_owner_update" ON public.tu_notifications;
CREATE POLICY "tu_notifications_owner_update"
  ON public.tu_notifications FOR UPDATE
  USING (auth.uid() = recipient_id)
  WITH CHECK (auth.uid() = recipient_id);

CREATE TABLE IF NOT EXISTS public.tu_platform_config (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.tu_platform_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tu_platform_config_read" ON public.tu_platform_config;
CREATE POLICY "tu_platform_config_read"
  ON public.tu_platform_config FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "tu_platform_config_admin_write" ON public.tu_platform_config;
CREATE POLICY "tu_platform_config_admin_write"
  ON public.tu_platform_config FOR ALL
  USING (public.tu_has_min_role(auth.uid(), 'SUPER_ADMIN'))
  WITH CHECK (public.tu_has_min_role(auth.uid(), 'SUPER_ADMIN'));

INSERT INTO public.tu_platform_config (key, value) VALUES
  ('partner_program', '{"minFollowers": 10000, "minQualifiedViews": 200000, "windowMonths": 3, "resetViewsOnlyOnMiss": true}'::jsonb),
  ('monetization_fees', '{"platformWithdrawalFeeRate": 0.15, "premiumMonthlyUsd": 15.00, "payoutSlaDays": "3-7 business days"}'::jsonb),
  ('feature_gates', '{"livePaymentsEnabled": false, "livePayoutsEnabled": false, "liveStreamingEnabled": false, "liveAdNetworkEnabled": false}'::jsonb)
ON CONFLICT (key) DO NOTHING;
