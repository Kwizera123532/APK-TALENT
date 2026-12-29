-- =============================================================================
-- TALENT UNBOUND — Migration 008
-- Unified 4-Layer Global Creator Monetization & Safe Payout Architecture
-- Dedicated Project: zrrswraouvjceoacrkhw (NEVER run on GRSEI project!)
--
-- STRICT PRODUCTION SAFETY:
-- - Additive, backward-compatible ONLY. NEVER drops/recreates financial tables.
-- - Preserves all existing tu_gift_catalog rows, IDs, names, emojis, and prices.
-- - Completely separates:
--     1. TU Coins (virtual non-withdrawable currency -> tu_coin_wallets / tu_coin_ledger)
--     2. Creator Earnings (real money ledger -> tu_creator_earnings_ledger)
--     3. Monetization Eligibility (independent per-program enrollment)
--     4. Payout Accounts (country-first, provider-hosted KYC, zero raw credentials)
-- - All live payments/payouts remain DISABLED until provider KYB + secrets + webhook ID.
-- - Crypto/Binance Pay adapter is explicitly disabled pending legal/compliance approval.
-- - Uses public.tu_is_admin() / public.tu_is_super_admin() from Migration 001.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Resolve tu_gift_catalog conflict (Migration 002 vs Migration 007) safely
--    Preserves all existing rows (rose, mic, spotlight, crown, trophy), IDs & prices.
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'tu_gift_catalog'
  ) THEN
    ALTER TABLE public.tu_gift_catalog
      ADD COLUMN IF NOT EXISTS emoji text DEFAULT '🎁',
      ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS image_url text,
      ADD COLUMN IF NOT EXISTS icon_key text NOT NULL DEFAULT 'gift',
      ADD COLUMN IF NOT EXISTS animation_type text NOT NULL DEFAULT 'pulse',
      ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'USD',
      ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now(),
      ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

    ALTER TABLE public.tu_gift_catalog
      ALTER COLUMN emoji SET DEFAULT '🎁';

    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = 'public.tu_gift_catalog'::regclass
        AND conname = 'tu_gift_catalog_animation_type_check'
    ) THEN
      ALTER TABLE public.tu_gift_catalog
        ADD CONSTRAINT tu_gift_catalog_animation_type_check
        CHECK (animation_type IN ('pulse', 'float', 'burst', 'spark', 'none'));
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = 'public.tu_gift_catalog'::regclass
        AND conname = 'tu_gift_catalog_currency_len_check'
    ) THEN
      ALTER TABLE public.tu_gift_catalog
        ADD CONSTRAINT tu_gift_catalog_currency_len_check
        CHECK (char_length(currency) = 3);
    END IF;
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 2. Extend tu_creator_earnings_ledger safely to cover ALL monetization programs
--    and payout holds/reversals (immutable integer-minor-unit ledger).
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  v_constraint_name text;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'tu_creator_earnings_ledger'
  ) THEN
    ALTER TABLE public.tu_creator_earnings_ledger
      ADD COLUMN IF NOT EXISTS source_program text NOT NULL DEFAULT 'GIFTS',
      ADD COLUMN IF NOT EXISTS payout_request_id uuid;

    -- Widen entry_type check safely without losing any existing rows
    FOR v_constraint_name IN
      SELECT c.conname
      FROM pg_constraint c
      WHERE c.conrelid = 'public.tu_creator_earnings_ledger'::regclass
        AND c.contype = 'c'
        AND pg_get_constraintdef(c.oid) ILIKE '%entry_type%'
    LOOP
      EXECUTE format('ALTER TABLE public.tu_creator_earnings_ledger DROP CONSTRAINT %I', v_constraint_name);
    END LOOP;

    ALTER TABLE public.tu_creator_earnings_ledger
      ADD CONSTRAINT tu_creator_earnings_ledger_entry_type_check
      CHECK (entry_type IN (
        'GIFT_EARNED',
        'COIN_GIFT_EARNED',
        'AD_REVENUE_FINALIZED',
        'SUBSCRIPTION_EARNED',
        'PARTNER_BONUS',
        'REFUND_REVERSAL',
        'DISPUTE_HOLD',
        'DISPUTE_WON',
        'PAYOUT_HOLD',
        'PAYOUT_SETTLED',
        'PAYOUT_REVERSAL'
      ));

    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = 'public.tu_creator_earnings_ledger'::regclass
        AND conname = 'tu_creator_earnings_source_program_check'
    ) THEN
      ALTER TABLE public.tu_creator_earnings_ledger
        ADD CONSTRAINT tu_creator_earnings_source_program_check
        CHECK (source_program IN ('GIFTS', 'ADS', 'SUBSCRIPTIONS', 'PARTNER', 'PAYOUT'));
    END IF;
  END IF;
END $$;

-- Authoritative creator earnings balances view (NEVER trusts client-supplied balances)
CREATE OR REPLACE VIEW public.tu_creator_earnings_balances
WITH (security_invoker = true) AS
SELECT
  creator_id,
  currency,
  COALESCE(SUM(CASE WHEN balance_bucket = 'PENDING' THEN net_cents ELSE 0 END), 0)::bigint AS pending_cents,
  COALESCE(SUM(CASE WHEN balance_bucket = 'AVAILABLE' THEN net_cents ELSE 0 END), 0)::bigint AS available_cents,
  COALESCE(SUM(CASE WHEN entry_type IN ('GIFT_EARNED', 'COIN_GIFT_EARNED', 'AD_REVENUE_FINALIZED', 'SUBSCRIPTION_EARNED', 'PARTNER_BONUS') THEN gross_cents ELSE 0 END), 0)::bigint AS lifetime_gross_cents,
  COALESCE(SUM(CASE WHEN entry_type IN ('GIFT_EARNED', 'COIN_GIFT_EARNED', 'AD_REVENUE_FINALIZED', 'SUBSCRIPTION_EARNED', 'PARTNER_BONUS') THEN platform_fee_cents ELSE 0 END), 0)::bigint AS lifetime_platform_fee_cents,
  COALESCE(SUM(CASE WHEN entry_type IN ('GIFT_EARNED', 'COIN_GIFT_EARNED', 'AD_REVENUE_FINALIZED', 'SUBSCRIPTION_EARNED', 'PARTNER_BONUS') THEN provider_fee_cents ELSE 0 END), 0)::bigint AS lifetime_provider_fee_cents,
  COALESCE(SUM(CASE WHEN entry_type IN ('GIFT_EARNED', 'COIN_GIFT_EARNED', 'AD_REVENUE_FINALIZED', 'SUBSCRIPTION_EARNED', 'PARTNER_BONUS') THEN net_cents ELSE 0 END), 0)::bigint AS lifetime_net_cents
FROM public.tu_creator_earnings_ledger
GROUP BY creator_id, currency;

-- -----------------------------------------------------------------------------
-- 3. Layer 3: Independent Monetization Program Enrollments
--    GIFTS (1,000 followers), ADS, SUBSCRIPTIONS, PARTNER (10K + 200K views + 18+ KYC)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tu_creator_program_enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  program_code text NOT NULL CHECK (program_code IN ('GIFTS', 'ADS', 'SUBSCRIPTIONS', 'PARTNER')),
  status text NOT NULL DEFAULT 'ELIGIBLE'
    CHECK (status IN ('ELIGIBLE', 'PENDING_ONBOARDING', 'ACTIVE', 'SUSPENDED', 'REJECTED')),
  eligible_at timestamptz,
  joined_at timestamptz,
  requirements_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  status_reason text,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, program_code)
);

CREATE INDEX IF NOT EXISTS idx_tu_program_enrollments_user
  ON public.tu_creator_program_enrollments(user_id, program_code);

-- -----------------------------------------------------------------------------
-- 4. Layer 4: Country/Provider Compatibility Matrix & Payout Accounts
--    Zero raw card numbers, CVVs, banking passwords, or private keys ever stored.
--    All live payout adapters start conservatively disabled pending KYB approval.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tu_payout_provider_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  country_code text NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
  provider_key text NOT NULL CHECK (provider_key IN ('bank_transfer', 'mobile_money', 'paypal_payouts', 'crypto_binance_pay')),
  display_name text NOT NULL,
  currency text NOT NULL DEFAULT 'USD' CHECK (currency ~ '^[A-Z]{3}$'),
  enabled boolean NOT NULL DEFAULT false,
  kyc_required boolean NOT NULL DEFAULT true,
  legal_entity_approved boolean NOT NULL DEFAULT false,
  min_payout_cents bigint NOT NULL DEFAULT 1000 CHECK (min_payout_cents >= 100),
  provider_fee_note text NOT NULL DEFAULT 'Provider fee disclosed before confirmation; zero connection fee.',
  notes text NOT NULL DEFAULT '',
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (country_code, provider_key, currency),
  CHECK (provider_key <> 'crypto_binance_pay' OR (enabled = false AND legal_entity_approved = false))
);

-- Conservative seed rows (ALL enabled=false until real provider KYB/approval is verified)
INSERT INTO public.tu_payout_provider_rules
  (country_code, provider_key, display_name, currency, enabled, kyc_required, legal_entity_approved, min_payout_cents, provider_fee_note, notes)
VALUES
  ('US', 'bank_transfer', 'Bank Transfer (ACH / Wire)', 'USD', false, true, false, 2000, 'Provider transfer fee applies at payout.', 'Requires provider KYB & W-9 tax onboarding.'),
  ('US', 'paypal_payouts', 'PayPal Payouts', 'USD', false, true, false, 1000, 'PayPal payout fee disclosed before confirmation.', 'Requires approved PayPal Payouts product.'),
  ('GB', 'bank_transfer', 'Bank Transfer (FPS / SWIFT)', 'GBP', false, true, false, 2000, 'Provider FX/transfer fee applies.', 'Requires provider KYB approval.'),
  ('GB', 'paypal_payouts', 'PayPal Payouts', 'GBP', false, true, false, 1000, 'PayPal payout fee disclosed before confirmation.', 'Requires approved PayPal Payouts product.'),
  ('KE', 'mobile_money', 'Mobile Money (M-Pesa)', 'KES', false, true, false, 1000, 'Licensed mobile money rail fee applies.', 'Requires licensed payout aggregator KYB (e.g., Flutterwave/Paystack/M-Pesa).'),
  ('KE', 'bank_transfer', 'Bank Transfer (SWIFT / Local)', 'KES', false, true, false, 2500, 'Correspondent bank/FX fee applies.', 'Requires licensed payout aggregator KYB.'),
  ('KE', 'paypal_payouts', 'PayPal Payouts', 'USD', false, true, false, 1000, 'PayPal cross-border payout fee applies.', 'Requires PayPal Payouts approval for Kenya entity.'),
  ('UG', 'mobile_money', 'Mobile Money (MTN / Airtel)', 'UGX', false, true, false, 1000, 'Licensed mobile money rail fee applies.', 'Requires licensed payout aggregator KYB.'),
  ('TZ', 'mobile_money', 'Mobile Money (M-Pesa / Tigo / Airtel)', 'TZS', false, true, false, 1000, 'Licensed mobile money rail fee applies.', 'Requires licensed payout aggregator KYB.'),
  ('RW', 'mobile_money', 'Mobile Money (MTN / Airtel)', 'RWF', false, true, false, 1000, 'Licensed mobile money rail fee applies.', 'Requires licensed payout aggregator KYB.'),
  ('BI', 'bank_transfer', 'Bank Transfer (SWIFT)', 'USD', false, true, false, 5000, 'SWIFT wire/FX fee applies.', 'Requires corridor compliance & KYB approval.'),
  ('NG', 'bank_transfer', 'Bank Transfer (NIBSS / Local)', 'NGN', false, true, false, 1500, 'Licensed rail transfer fee applies.', 'Requires licensed payout aggregator KYB.'),
  ('GH', 'mobile_money', 'Mobile Money (MTN / Telecel)', 'GHS', false, true, false, 1000, 'Licensed mobile money rail fee applies.', 'Requires licensed payout aggregator KYB.'),
  ('ZA', 'bank_transfer', 'Bank Transfer (EFT)', 'ZAR', false, true, false, 2000, 'Local EFT/FX fee applies.', 'Requires provider KYB approval.'),
  ('FR', 'bank_transfer', 'Bank Transfer (SEPA)', 'EUR', false, true, false, 2000, 'SEPA transfer fee applies.', 'Requires provider KYB approval.'),
  ('FR', 'paypal_payouts', 'PayPal Payouts', 'EUR', false, true, false, 1000, 'PayPal payout fee disclosed before confirmation.', 'Requires approved PayPal Payouts product.'),
  ('CA', 'bank_transfer', 'Bank Transfer (EFT)', 'CAD', false, true, false, 2000, 'EFT/FX fee applies.', 'Requires provider KYB approval.'),
  ('CA', 'paypal_payouts', 'PayPal Payouts', 'CAD', false, true, false, 1000, 'PayPal payout fee disclosed before confirmation.', 'Requires approved PayPal Payouts product.'),
  ('US', 'crypto_binance_pay', 'Crypto / Binance Pay (Disabled)', 'USD', false, true, false, 5000, 'Unavailable.', 'Future adapter strictly disabled pending legal, licensing, and AML review.')
ON CONFLICT (country_code, provider_key, currency) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.tu_creator_payout_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  country_code text NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
  currency text NOT NULL DEFAULT 'USD' CHECK (currency ~ '^[A-Z]{3}$'),
  provider_key text NOT NULL CHECK (provider_key IN ('bank_transfer', 'mobile_money', 'paypal_payouts', 'crypto_binance_pay')),
  provider_account_id text,
  destination_masked text NOT NULL CHECK (char_length(trim(destination_masked)) BETWEEN 2 AND 120),
  account_holder_name text NOT NULL CHECK (char_length(trim(account_holder_name)) BETWEEN 2 AND 120),
  verification_status text NOT NULL DEFAULT 'NOT_STARTED'
    CHECK (verification_status IN ('NOT_STARTED', 'PENDING_PROVIDER_KYC', 'VERIFIED', 'ACTION_REQUIRED', 'REJECTED', 'SUSPENDED')),
  onboarding_url text,
  kyc_provider text,
  is_default boolean NOT NULL DEFAULT false,
  connection_fee_cents integer NOT NULL DEFAULT 0 CHECK (connection_fee_cents = 0),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- Crypto payout adapter remains disabled until legal/compliance migration enables it
  CHECK (provider_key <> 'crypto_binance_pay')
);

CREATE INDEX IF NOT EXISTS idx_tu_payout_accounts_user
  ON public.tu_creator_payout_accounts(user_id, created_at DESC);

-- Additive reconciliation columns on existing payout tables (never drops/recreates)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'tu_payout_requests'
  ) THEN
    ALTER TABLE public.tu_payout_requests
      ADD COLUMN IF NOT EXISTS payout_account_id uuid REFERENCES public.tu_creator_payout_accounts(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS provider_key text,
      ADD COLUMN IF NOT EXISTS reconciliation_status text NOT NULL DEFAULT 'UNRECONCILED';

    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = 'public.tu_payout_requests'::regclass
        AND conname = 'tu_payout_requests_reconciliation_check'
    ) THEN
      ALTER TABLE public.tu_payout_requests
        ADD CONSTRAINT tu_payout_requests_reconciliation_check
        CHECK (reconciliation_status IN ('UNRECONCILED', 'MATCHED', 'MISMATCH', 'DISPUTED'));
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'tu_bank_payout_requests'
  ) THEN
    ALTER TABLE public.tu_bank_payout_requests
      ADD COLUMN IF NOT EXISTS payout_account_id uuid REFERENCES public.tu_creator_payout_accounts(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS provider_key text,
      ADD COLUMN IF NOT EXISTS reconciliation_status text NOT NULL DEFAULT 'UNRECONCILED';

    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = 'public.tu_bank_payout_requests'::regclass
        AND conname = 'tu_bank_payout_requests_reconciliation_check'
    ) THEN
      ALTER TABLE public.tu_bank_payout_requests
        ADD CONSTRAINT tu_bank_payout_requests_reconciliation_check
        CHECK (reconciliation_status IN ('UNRECONCILED', 'MATCHED', 'MISMATCH', 'DISPUTED'));
    END IF;
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 5. Append-Only Ledger Immutability Triggers (blocks UPDATE/DELETE forever)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tu_prevent_ledger_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Ledger table % is strictly append-only; insert a reversal entry instead.', TG_TABLE_NAME;
END;
$$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'tu_coin_ledger'
  ) THEN
    DROP TRIGGER IF EXISTS trg_tu_coin_ledger_immutable ON public.tu_coin_ledger;
    CREATE TRIGGER trg_tu_coin_ledger_immutable
      BEFORE UPDATE OR DELETE ON public.tu_coin_ledger
      FOR EACH ROW EXECUTE FUNCTION public.tu_prevent_ledger_mutation();
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'tu_creator_earnings_ledger'
  ) THEN
    DROP TRIGGER IF EXISTS trg_tu_creator_earnings_immutable ON public.tu_creator_earnings_ledger;
    CREATE TRIGGER trg_tu_creator_earnings_immutable
      BEFORE UPDATE OR DELETE ON public.tu_creator_earnings_ledger
      FOR EACH ROW EXECUTE FUNCTION public.tu_prevent_ledger_mutation();
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 6. Strict Default-Deny Row-Level Security (uses Migration 001 helpers)
-- -----------------------------------------------------------------------------
ALTER TABLE public.tu_creator_program_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tu_payout_provider_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tu_creator_payout_accounts ENABLE ROW LEVEL SECURITY;

-- Program enrollments: owner or admin read-only (writes strictly via server RPC/Edge Function)
DROP POLICY IF EXISTS "tu_program_enrollments_read" ON public.tu_creator_program_enrollments;
CREATE POLICY "tu_program_enrollments_read"
  ON public.tu_creator_program_enrollments FOR SELECT
  USING (auth.uid() = user_id OR public.tu_is_admin());

-- Provider compatibility matrix: readable by authenticated users; editable ONLY by SUPER_ADMIN
DROP POLICY IF EXISTS "tu_payout_provider_rules_read" ON public.tu_payout_provider_rules;
CREATE POLICY "tu_payout_provider_rules_read"
  ON public.tu_payout_provider_rules FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "tu_payout_provider_rules_super_admin_write" ON public.tu_payout_provider_rules;
CREATE POLICY "tu_payout_provider_rules_super_admin_write"
  ON public.tu_payout_provider_rules FOR ALL
  USING (public.tu_is_super_admin())
  WITH CHECK (public.tu_is_super_admin());

-- Creator payout accounts: owner or admin read-only (onboarding & verification strictly server-controlled)
DROP POLICY IF EXISTS "tu_payout_accounts_read" ON public.tu_creator_payout_accounts;
CREATE POLICY "tu_payout_accounts_read"
  ON public.tu_creator_payout_accounts FOR SELECT
  USING (auth.uid() = user_id OR public.tu_is_admin());

-- -----------------------------------------------------------------------------
-- 7. Atomic Service-Role-Only Financial RPCs
--    Strictly separated: TU Coins NEVER enter tu_wallet_ledger or payouts.
-- -----------------------------------------------------------------------------

-- 7a. Credit TU Coins after verified payment settlement (idempotent)
CREATE OR REPLACE FUNCTION public.tu_credit_coins_atomic(
  p_user_id uuid,
  p_coins bigint,
  p_usd_cents integer,
  p_idempotency_key text,
  p_provider_ref text,
  p_reason text DEFAULT 'Verified TU Coin purchase'
)
RETURNS TABLE(ok boolean, duplicate boolean, new_coins_balance bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_balance bigint := 0;
BEGIN
  IF p_user_id IS NULL OR p_coins IS NULL OR p_coins <= 0 OR p_usd_cents IS NULL OR p_usd_cents < 0 THEN
    RAISE EXCEPTION 'Invalid coin credit parameters.';
  END IF;
  IF p_idempotency_key IS NULL OR char_length(trim(p_idempotency_key)) < 6 THEN
    RAISE EXCEPTION 'Valid idempotency key required.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('tu_coins:' || p_user_id::text));

  IF EXISTS (SELECT 1 FROM public.tu_coin_ledger WHERE idempotency_key = p_idempotency_key) THEN
    SELECT COALESCE(coins_balance, 0) INTO v_balance
    FROM public.tu_coin_wallets WHERE user_id = p_user_id;
    RETURN QUERY SELECT true, true, v_balance;
    RETURN;
  END IF;

  INSERT INTO public.tu_coin_wallets (user_id, coins_balance, lifetime_coins_purchased, updated_at)
  VALUES (p_user_id, p_coins, p_coins, now())
  ON CONFLICT (user_id) DO UPDATE SET
    coins_balance = public.tu_coin_wallets.coins_balance + EXCLUDED.coins_balance,
    lifetime_coins_purchased = public.tu_coin_wallets.lifetime_coins_purchased + EXCLUDED.lifetime_coins_purchased,
    updated_at = now()
  RETURNING coins_balance INTO v_balance;

  INSERT INTO public.tu_coin_ledger (
    user_id, journal_id, entry_type, coins_delta, usd_equivalent,
    reason, idempotency_key, provider_reference
  )
  VALUES (
    p_user_id, gen_random_uuid(), 'CREDIT', p_coins,
    ROUND(p_usd_cents::numeric / 100.0, 4),
    LEFT(COALESCE(NULLIF(trim(p_reason), ''), 'Verified TU Coin purchase'), 240),
    p_idempotency_key, p_provider_ref
  );

  RETURN QUERY SELECT true, false, v_balance;
END;
$$;

-- 7b. Spend TU Coins on an eligible creator's gift (non-withdrawable coins -> independent creator earnings)
CREATE OR REPLACE FUNCTION public.tu_spend_coins_on_gift_atomic(
  p_sender_id uuid,
  p_recipient_id uuid,
  p_post_id text,
  p_gift_id text,
  p_idempotency_key text
)
RETURNS TABLE(ok boolean, duplicate boolean, error_code text, creator_net_cents integer, sender_coins_remaining bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_price_cents bigint;
  v_gift_name text;
  v_coins_cost bigint;
  v_sender_balance bigint := 0;
  v_recipient_followers integer := 0;
  v_recipient_suspended boolean := false;
  v_threshold integer := 1000;
  v_platform_fee integer;
  v_creator_net integer;
  v_journal uuid := gen_random_uuid();
BEGIN
  IF p_sender_id IS NULL OR p_recipient_id IS NULL OR p_sender_id = p_recipient_id THEN
    RETURN QUERY SELECT false, false, 'INVALID_PARTICIPANTS'::text, 0, 0::bigint;
    RETURN;
  END IF;

  IF p_idempotency_key IS NULL OR char_length(trim(p_idempotency_key)) < 6 THEN
    RETURN QUERY SELECT false, false, 'INVALID_IDEMPOTENCY_KEY'::text, 0, 0::bigint;
    RETURN;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('tu_coins:' || p_sender_id::text));

  IF EXISTS (SELECT 1 FROM public.tu_coin_ledger WHERE idempotency_key = p_idempotency_key) THEN
    SELECT COALESCE(coins_balance, 0) INTO v_sender_balance
    FROM public.tu_coin_wallets WHERE user_id = p_sender_id;
    RETURN QUERY SELECT true, true, NULL::text, 0, v_sender_balance;
    RETURN;
  END IF;

  SELECT COALESCE(authoritative_followers, 0), COALESCE(suspended_override, false), COALESCE(threshold_required, 1000)
    INTO v_recipient_followers, v_recipient_suspended, v_threshold
  FROM public.tu_creator_gift_eligibility
  WHERE user_id = p_recipient_id;

  IF v_recipient_suspended OR v_recipient_followers < v_threshold THEN
    RETURN QUERY SELECT false, false, 'RECIPIENT_NOT_ELIGIBLE'::text, 0, 0::bigint;
    RETURN;
  END IF;

  SELECT price_cents, name INTO v_price_cents, v_gift_name
  FROM public.tu_gift_catalog
  WHERE id = p_gift_id AND active = true;

  IF v_price_cents IS NULL THEN
    RETURN QUERY SELECT false, false, 'GIFT_NOT_FOUND'::text, 0, 0::bigint;
    RETURN;
  END IF;

  -- Canonical conversion: 100 TU Coins = $1.00 (1 coin = 1 cent)
  v_coins_cost := v_price_cents;

  SELECT COALESCE(coins_balance, 0) INTO v_sender_balance
  FROM public.tu_coin_wallets
  WHERE user_id = p_sender_id
  FOR UPDATE;

  IF v_sender_balance < v_coins_cost THEN
    RETURN QUERY SELECT false, false, 'INSUFFICIENT_COINS'::text, 0, v_sender_balance;
    RETURN;
  END IF;

  UPDATE public.tu_coin_wallets SET
    coins_balance = coins_balance - v_coins_cost,
    lifetime_coins_spent = lifetime_coins_spent + v_coins_cost,
    updated_at = now()
  WHERE user_id = p_sender_id
  RETURNING coins_balance INTO v_sender_balance;

  INSERT INTO public.tu_coin_ledger (
    user_id, journal_id, entry_type, coins_delta, usd_equivalent,
    reason, idempotency_key, provider_reference
  )
  VALUES (
    p_sender_id, v_journal, 'DEBIT', -v_coins_cost,
    ROUND(v_price_cents::numeric / 100.0, 4),
    'Sent gift "' || v_gift_name || '" on post ' || LEFT(COALESCE(p_post_id, 'unknown'), 64),
    p_idempotency_key, p_gift_id
  );

  -- Record independent Creator Earnings entry (15% platform service fee; PENDING until settlement sweep)
  v_platform_fee := ROUND(v_price_cents * 0.15)::integer;
  v_creator_net := GREATEST(0, v_price_cents::integer - v_platform_fee);

  INSERT INTO public.tu_creator_earnings_ledger (
    creator_id, entry_type, source_program,
    gross_cents, provider_fee_cents, platform_fee_cents, net_cents,
    currency, balance_bucket, idempotency_key, provider_transaction_id, note
  )
  VALUES (
    p_recipient_id, 'COIN_GIFT_EARNED', 'GIFTS',
    v_price_cents::integer, 0, v_platform_fee, v_creator_net,
    'USD', 'PENDING', 'coin_gift_earn:' || p_idempotency_key, v_journal::text,
    'Coin gift "' || v_gift_name || '" (15% platform service fee separated)'
  )
  ON CONFLICT (idempotency_key) DO NOTHING;

  RETURN QUERY SELECT true, false, NULL::text, v_creator_net, v_sender_balance;
END;
$$;

-- 7c. Request Creator Payout from AVAILABLE Creator Earnings ONLY (NEVER TU Coins or PENDING earnings)
CREATE OR REPLACE FUNCTION public.tu_request_creator_payout_atomic(
  p_user_id uuid,
  p_payout_account_id uuid,
  p_gross_cents bigint,
  p_currency text,
  p_idempotency_key text
)
RETURNS TABLE(ok boolean, error_code text, payout_request_id uuid, platform_fee_cents bigint, net_before_provider_fee_cents bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_live_payouts boolean := false;
  v_identity_status text;
  v_is_adult boolean := false;
  v_acct public.tu_creator_payout_accounts%ROWTYPE;
  v_rule public.tu_payout_provider_rules%ROWTYPE;
  v_available_cents bigint := 0;
  v_platform_fee bigint := 0;
  v_net_before_provider bigint := 0;
  v_req_id uuid;
BEGIN
  SELECT COALESCE(live_payouts_enabled, false) INTO v_live_payouts
  FROM public.tu_platform_settings WHERE id = 'default';

  IF NOT v_live_payouts THEN
    RETURN QUERY SELECT false, 'LIVE_PAYOUTS_DISABLED'::text, NULL::uuid, 0::bigint, 0::bigint;
    RETURN;
  END IF;

  IF p_idempotency_key IS NULL OR char_length(trim(p_idempotency_key)) < 6 THEN
    RETURN QUERY SELECT false, 'INVALID_IDEMPOTENCY_KEY'::text, NULL::uuid, 0::bigint, 0::bigint;
    RETURN;
  END IF;

  -- Prevent duplicate payout request on retry
  SELECT id, tu_payout_requests.platform_fee_cents, tu_payout_requests.net_payout_cents
    INTO v_req_id, v_platform_fee, v_net_before_provider
  FROM public.tu_payout_requests
  WHERE idempotency_key = p_idempotency_key;

  IF FOUND THEN
    RETURN QUERY SELECT true, NULL::text, v_req_id, v_platform_fee, v_net_before_provider;
    RETURN;
  END IF;

  -- Require 18+ verified identity before any payout (matches Migration 004 schema)
  SELECT identity_status,
         (COALESCE(is_adult_declared, false) = true AND (birth_date IS NULL OR birth_date <= (CURRENT_DATE - interval '18 years')))
    INTO v_identity_status, v_is_adult
  FROM public.tu_age_identity_verifications
  WHERE user_id = p_user_id;

  IF v_identity_status IS DISTINCT FROM 'VERIFIED' OR NOT COALESCE(v_is_adult, false) THEN
    RETURN QUERY SELECT false, 'IDENTITY_VERIFICATION_REQUIRED'::text, NULL::uuid, 0::bigint, 0::bigint;
    RETURN;
  END IF;

  SELECT * INTO v_acct
  FROM public.tu_creator_payout_accounts
  WHERE id = p_payout_account_id AND user_id = p_user_id;

  IF NOT FOUND OR v_acct.verification_status <> 'VERIFIED' THEN
    RETURN QUERY SELECT false, 'PAYOUT_ACCOUNT_NOT_VERIFIED'::text, NULL::uuid, 0::bigint, 0::bigint;
    RETURN;
  END IF;

  IF v_acct.provider_key = 'crypto_binance_pay' THEN
    RETURN QUERY SELECT false, 'PROVIDER_DISABLED'::text, NULL::uuid, 0::bigint, 0::bigint;
    RETURN;
  END IF;

  SELECT * INTO v_rule
  FROM public.tu_payout_provider_rules
  WHERE country_code = v_acct.country_code
    AND provider_key = v_acct.provider_key
    AND currency = COALESCE(UPPER(p_currency), v_acct.currency);

  IF NOT FOUND OR NOT v_rule.enabled OR NOT v_rule.legal_entity_approved THEN
    RETURN QUERY SELECT false, 'PROVIDER_NOT_ENABLED_FOR_COUNTRY'::text, NULL::uuid, 0::bigint, 0::bigint;
    RETURN;
  END IF;

  IF p_gross_cents < v_rule.min_payout_cents THEN
    RETURN QUERY SELECT false, 'BELOW_MINIMUM_PAYOUT'::text, NULL::uuid, 0::bigint, 0::bigint;
    RETURN;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('tu_payout:' || p_user_id::text));

  -- Strictly AVAILABLE creator earnings ONLY (never PENDING, never TU Coins)
  SELECT COALESCE(SUM(net_cents), 0)::bigint INTO v_available_cents
  FROM public.tu_creator_earnings_ledger
  WHERE creator_id = p_user_id
    AND currency = UPPER(COALESCE(p_currency, 'USD'))
    AND balance_bucket = 'AVAILABLE';

  IF v_available_cents < p_gross_cents THEN
    RETURN QUERY SELECT false, 'INSUFFICIENT_AVAILABLE_EARNINGS'::text, NULL::uuid, 0::bigint, 0::bigint;
    RETURN;
  END IF;

  v_platform_fee := ROUND(p_gross_cents * 0.15)::bigint;
  v_net_before_provider := GREATEST(0, p_gross_cents - v_platform_fee);

  IF v_net_before_provider <= 0 THEN
    RETURN QUERY SELECT false, 'INVALID_NET_PAYOUT'::text, NULL::uuid, 0::bigint, 0::bigint;
    RETURN;
  END IF;

  INSERT INTO public.tu_payout_requests (
    user_id, idempotency_key, currency,
    gross_amount_cents, platform_fee_rate, platform_fee_cents, provider_fee_cents, net_payout_cents,
    destination_masked, payout_account_id, provider_key, status, reconciliation_status
  )
  VALUES (
    p_user_id, p_idempotency_key, UPPER(COALESCE(p_currency, 'USD')),
    p_gross_cents, 0.1500, v_platform_fee, 0, v_net_before_provider,
    v_acct.destination_masked, v_acct.id, v_acct.provider_key, 'PENDING_REVIEW', 'UNRECONCILED'
  )
  RETURNING id INTO v_req_id;

  -- Reserve funds immediately from AVAILABLE bucket via append-only PAYOUT_HOLD entry
  INSERT INTO public.tu_creator_earnings_ledger (
    creator_id, entry_type, source_program, payout_request_id,
    gross_cents, provider_fee_cents, platform_fee_cents, net_cents,
    currency, balance_bucket, idempotency_key, provider_transaction_id, note
  )
  VALUES (
    p_user_id, 'PAYOUT_HOLD', 'PAYOUT', v_req_id,
    -p_gross_cents::integer, 0, -v_platform_fee::integer, -p_gross_cents::integer,
    UPPER(COALESCE(p_currency, 'USD')), 'AVAILABLE',
    'payout_hold:' || v_req_id::text, v_req_id::text,
    'Payout hold (15% platform service fee separated from provider fee)'
  );

  RETURN QUERY SELECT true, NULL::text, v_req_id, v_platform_fee, v_net_before_provider;
END;
$$;

-- Restrict ALL financial RPCs strictly to service_role (zero client execution)
REVOKE ALL ON FUNCTION public.tu_credit_coins_atomic(uuid, bigint, integer, text, text, text) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.tu_spend_coins_on_gift_atomic(uuid, uuid, text, text, text) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.tu_request_creator_payout_atomic(uuid, uuid, bigint, text, text) FROM public, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.tu_credit_coins_atomic(uuid, bigint, integer, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.tu_spend_coins_on_gift_atomic(uuid, uuid, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.tu_request_creator_payout_atomic(uuid, uuid, bigint, text, text) TO service_role;
