-- TALENT UNBOUND — Production hardening follow-up (Migration 005)
-- Apply only after Migration 004. Additive and scoped to the dedicated TU project.

-- The Edge Functions use the service-role client for this server-only RPC.
REVOKE ALL ON FUNCTION public.tu_rollover_qualification_period(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tu_rollover_qualification_period(uuid, integer) TO service_role;

-- Ensure only one active qualification window per creator.
CREATE UNIQUE INDEX IF NOT EXISTS tu_one_active_qualification_period_per_user
  ON public.tu_qualification_periods (user_id)
  WHERE status = 'ACTIVE';

-- Serialize rollover attempts for the same creator and preserve follower totals.
CREATE OR REPLACE FUNCTION public.tu_rollover_qualification_period(p_user_id uuid, p_followers integer)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_active public.tu_qualification_periods%ROWTYPE;
  v_new_id uuid;
  v_followers integer := GREATEST(COALESCE(p_followers, 0), 0);
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'p_user_id is required';
  END IF;

  PERFORM pg_advisory_xact_lock(74123, hashtext(p_user_id::text));

  SELECT * INTO v_active
  FROM public.tu_qualification_periods
  WHERE user_id = p_user_id AND status = 'ACTIVE'
  ORDER BY window_end DESC
  LIMIT 1
  FOR UPDATE;

  IF FOUND AND v_active.window_end > now() THEN
    UPDATE public.tu_qualification_periods
      SET followers_snapshot = v_followers,
          updated_at = now()
      WHERE id = v_active.id;
    RETURN v_active.id;
  END IF;

  IF FOUND THEN
    UPDATE public.tu_qualification_periods
    SET status = CASE
          WHEN v_active.period_qualified_views >= v_active.target_qualified_views
           AND v_followers >= v_active.target_followers
          THEN 'QUALIFIED'
          ELSE 'EXPIRED_RESET'
        END,
        followers_snapshot = v_followers,
        closed_at = now(),
        updated_at = now()
    WHERE id = v_active.id;
  END IF;

  INSERT INTO public.tu_qualification_periods (
    user_id, window_start, window_end, followers_snapshot, period_qualified_views, status
  ) VALUES (
    p_user_id, now(), now() + interval '3 months', v_followers, 0, 'ACTIVE'
  )
  RETURNING id INTO v_new_id;

  RETURN v_new_id;
END;
$$;

REVOKE ALL ON FUNCTION public.tu_rollover_qualification_period(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tu_rollover_qualification_period(uuid, integer) TO service_role;

-- Atomic qualified-view increments; the client cannot write this counter directly.
CREATE OR REPLACE FUNCTION public.tu_increment_qualified_view_count(p_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_updated integer;
BEGIN
  UPDATE public.tu_qualification_periods
  SET period_qualified_views = period_qualified_views + 1,
      updated_at = now()
  WHERE user_id = p_user_id
    AND status = 'ACTIVE'
    AND window_start <= now()
    AND window_end > now();

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.tu_increment_qualified_view_count(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tu_increment_qualified_view_count(uuid) TO service_role;

-- Payout methods are private. Users can submit pending details; only a verified admin workflow can mark them verified.
CREATE TABLE IF NOT EXISTS public.tu_creator_payout_methods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider_name text NOT NULL CHECK (char_length(provider_name) BETWEEN 2 AND 60),
  country_code text NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
  account_last4 text NOT NULL CHECK (account_last4 ~ '^[0-9]{4}$'),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'VERIFIED', 'REJECTED', 'SUSPENDED')),
  verified_at timestamptz,
  verified_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'VERIFIED') = (verified_at IS NOT NULL AND verified_by IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_tu_creator_payout_methods_user_status
  ON public.tu_creator_payout_methods (user_id, status, created_at DESC);

ALTER TABLE public.tu_creator_payout_methods ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tu_payout_methods_owner_select" ON public.tu_creator_payout_methods;
CREATE POLICY "tu_payout_methods_owner_select"
  ON public.tu_creator_payout_methods FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "tu_payout_methods_owner_insert" ON public.tu_creator_payout_methods;
CREATE POLICY "tu_payout_methods_owner_insert"
  ON public.tu_creator_payout_methods FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id AND status = 'PENDING' AND verified_at IS NULL AND verified_by IS NULL);

DROP POLICY IF EXISTS "tu_payout_methods_admin_select" ON public.tu_creator_payout_methods;
CREATE POLICY "tu_payout_methods_admin_select"
  ON public.tu_creator_payout_methods FOR SELECT
  TO authenticated
  USING (public.tu_has_min_role(auth.uid(), 'GRSEI_ADMIN'));

DROP POLICY IF EXISTS "tu_payout_methods_admin_update" ON public.tu_creator_payout_methods;
CREATE POLICY "tu_payout_methods_admin_update"
  ON public.tu_creator_payout_methods FOR UPDATE
  TO authenticated
  USING (public.tu_has_min_role(auth.uid(), 'GRSEI_ADMIN'))
  WITH CHECK (public.tu_has_min_role(auth.uid(), 'GRSEI_ADMIN'));

GRANT SELECT, INSERT, UPDATE ON public.tu_creator_payout_methods TO authenticated;

-- Enforce payout arithmetic in the database, not only in the UI.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tu_bank_payout_fee_math_check'
      AND conrelid = 'public.tu_bank_payout_requests'::regclass
  ) THEN
    ALTER TABLE public.tu_bank_payout_requests
      ADD CONSTRAINT tu_bank_payout_fee_math_check
      CHECK (
        platform_fee_usd = round(gross_amount_usd * platform_fee_rate, 2)
        AND net_payout_usd = GREATEST(gross_amount_usd - platform_fee_usd - provider_fee_usd, 0)
      );
  END IF;
END;
$$;

-- Ledger rows are append-only; corrections must be represented by compensating entries.
CREATE OR REPLACE FUNCTION public.tu_reject_coin_ledger_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'TALENT UNBOUND coin ledger is append-only; create a compensating entry instead.';
END;
$$;

REVOKE ALL ON FUNCTION public.tu_reject_coin_ledger_mutation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tu_coin_ledger_append_only ON public.tu_coin_ledger;
CREATE TRIGGER tu_coin_ledger_append_only
  BEFORE UPDATE OR DELETE ON public.tu_coin_ledger
  FOR EACH ROW EXECUTE FUNCTION public.tu_reject_coin_ledger_mutation();
