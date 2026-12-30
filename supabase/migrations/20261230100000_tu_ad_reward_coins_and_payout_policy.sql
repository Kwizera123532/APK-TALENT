-- =============================================================================
-- TALENT UNBOUND — Strictly Isolated Ad Reward Coins & Payout Policy Safeguard
-- Additive, idempotent migration (never drops/deletes existing financial data).
--
-- Separation of balances:
--   A) Purchased TU Coins (`public.tu_coin_wallets` / `public.tu_coin_ledger`)
--      - Bought via verified real payments ONLY.
--      - May be used to send gifts (`tu_send_coin_gift`).
--   B) Ad Reward Coins (`public.tu_ad_reward_wallets` / `public.tu_ad_reward_ledger`)
--      - Earned from AdMob SSV-verified rewarded ads (`AD_REWARD`)
--        AND daily login rewards (`DAILY_REWARD`).
--      - NON-transferable, NON-giftable, NON-withdrawable, ZERO cash value.
-- =============================================================================

create table if not exists public.tu_ad_reward_wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  balance_coins bigint not null default 0 check (balance_coins >= 0),
  lifetime_ad_reward_coins bigint not null default 0 check (lifetime_ad_reward_coins >= 0),
  lifetime_daily_reward_coins bigint not null default 0 check (lifetime_daily_reward_coins >= 0),
  updated_at timestamptz not null default now()
);

alter table public.tu_ad_reward_wallets enable row level security;
drop policy if exists tu_ad_reward_wallets_owner_read on public.tu_ad_reward_wallets;
create policy tu_ad_reward_wallets_owner_read on public.tu_ad_reward_wallets
  for select to authenticated
  using ((select auth.uid()) = user_id or public.tu_is_admin());

revoke all on table public.tu_ad_reward_wallets from public, anon;
revoke insert, update, delete, truncate, references, trigger on table public.tu_ad_reward_wallets from authenticated;
grant select on table public.tu_ad_reward_wallets to authenticated;
grant select, insert, update on table public.tu_ad_reward_wallets to service_role;

create table if not exists public.tu_ad_reward_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  entry_type text not null check (entry_type in ('AD_REWARD', 'DAILY_REWARD', 'REVERSAL')),
  coins_delta bigint not null check (coins_delta <> 0),
  transaction_id text not null unique,
  ad_unit_id text,
  reward_date date,
  reason text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_tu_ad_reward_ledger_user_created
  on public.tu_ad_reward_ledger (user_id, created_at desc);

alter table public.tu_ad_reward_ledger enable row level security;
drop policy if exists tu_ad_reward_ledger_owner_read on public.tu_ad_reward_ledger;
create policy tu_ad_reward_ledger_owner_read on public.tu_ad_reward_ledger
  for select to authenticated
  using ((select auth.uid()) = user_id or public.tu_is_admin());

revoke all on table public.tu_ad_reward_ledger from public, anon;
revoke insert, update, delete, truncate, references, trigger on table public.tu_ad_reward_ledger from authenticated;
grant select on table public.tu_ad_reward_ledger to authenticated;
grant select, insert on table public.tu_ad_reward_ledger to service_role;

-- Server-only AdMob SSV reward credit (unique transaction_id prevents replay/duplicates)
create or replace function public.tu_credit_ad_reward_coin_ssv(
  p_user_id uuid,
  p_transaction_id text,
  p_ad_unit_id text,
  p_coins bigint,
  p_key_id text default null,
  p_metadata jsonb default '{}'::jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_tx text := trim(coalesce(p_transaction_id, ''));
  v_unit text := trim(coalesce(p_ad_unit_id, ''));
  v_existing public.tu_ad_reward_ledger%rowtype;
  v_balance bigint;
begin
  if p_user_id is null then
    raise exception 'Invalid user_id for ad reward' using errcode = '22023';
  end if;
  if length(v_tx) < 8 or length(v_tx) > 200 then
    raise exception 'Invalid AdMob transaction_id' using errcode = '22023';
  end if;
  if p_coins is null or p_coins < 1 or p_coins > 500 then
    raise exception 'Invalid rewarded ad coin amount' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('admob_ssv:' || v_tx, 0));

  select * into v_existing
  from public.tu_ad_reward_ledger
  where transaction_id = v_tx;

  if found then
    select coalesce(balance_coins, 0) into v_balance
    from public.tu_ad_reward_wallets
    where user_id = v_existing.user_id;
    return jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'wallet_type', 'AD_REWARD',
      'coins_awarded', 0,
      'balance_coins', coalesce(v_balance, 0),
      'transaction_id', v_tx
    );
  end if;

  if exists (select 1 from public.tu_user_roles where user_id = p_user_id and suspended = true) then
    raise exception 'Suspended accounts cannot receive ad rewards' using errcode = '42501';
  end if;

  insert into public.tu_ad_reward_ledger (
    user_id, entry_type, coins_delta, transaction_id, ad_unit_id, reward_date, reason, metadata
  ) values (
    p_user_id,
    'AD_REWARD',
    p_coins,
    v_tx,
    nullif(v_unit, ''),
    (now() at time zone 'utc')::date,
    'Verified rewarded ad completion',
    coalesce(p_metadata, '{}'::jsonb) || jsonb_build_object(
      'source', 'admob_ssv',
      'key_id', p_key_id,
      'giftable', false,
      'transferable', false,
      'withdrawable_usd', false
    )
  );

  insert into public.tu_ad_reward_wallets (
    user_id, balance_coins, lifetime_ad_reward_coins, updated_at
  ) values (
    p_user_id, p_coins, p_coins, now()
  )
  on conflict (user_id) do update set
    balance_coins = public.tu_ad_reward_wallets.balance_coins + excluded.balance_coins,
    lifetime_ad_reward_coins = public.tu_ad_reward_wallets.lifetime_ad_reward_coins + excluded.lifetime_ad_reward_coins,
    updated_at = now()
  returning balance_coins into v_balance;

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'wallet_type', 'AD_REWARD',
    'coins_awarded', p_coins,
    'balance_coins', v_balance,
    'transaction_id', v_tx
  );
end;
$function$;

revoke all on function public.tu_credit_ad_reward_coin_ssv(uuid, text, text, bigint, text, jsonb) from public, anon, authenticated;
grant execute on function public.tu_credit_ad_reward_coin_ssv(uuid, text, text, bigint, text, jsonb) to service_role;

-- Update daily login reward so it credits strictly the SEPARATE Ad Reward Coins wallet
-- (never polluting Purchased TU Coins / tu_coin_wallets used for gifts & creator USD earnings).
create or replace function public.tu_claim_daily_coin_reward(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_date date := (now() at time zone 'utc')::date;
  v_coins bigint := 10;
  v_tx text;
  v_inserted integer;
  v_balance bigint;
  v_ledger_id uuid;
begin
  if p_user_id is null then
    raise exception 'Authentication required' using errcode = '22023';
  end if;
  if exists (select 1 from public.tu_user_roles where user_id = p_user_id and suspended = true) then
    raise exception 'Suspended accounts cannot claim daily rewards' using errcode = '42501';
  end if;

  v_tx := 'daily_reward:' || p_user_id::text || ':' || v_date::text;
  perform pg_advisory_xact_lock(hashtextextended('daily_reward:' || p_user_id::text, 0));

  insert into public.tu_coin_daily_claims (user_id, reward_date, coins_awarded)
  values (p_user_id, v_date, v_coins)
  on conflict (user_id, reward_date) do nothing;

  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then
    select coalesce(balance_coins, 0) into v_balance
    from public.tu_ad_reward_wallets
    where user_id = p_user_id;
    return jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'wallet_type', 'AD_REWARD',
      'coins_awarded', 0,
      'balance_coins', coalesce(v_balance, 0),
      'reward_date', v_date
    );
  end if;

  insert into public.tu_ad_reward_ledger (
    user_id, entry_type, coins_delta, transaction_id, reward_date, reason, metadata
  ) values (
    p_user_id,
    'DAILY_REWARD',
    v_coins,
    v_tx,
    v_date,
    'Daily login reward (Ad Reward Coins)',
    jsonb_build_object(
      'reward_date', v_date,
      'reward_coins', v_coins,
      'timezone', 'UTC',
      'giftable', false,
      'transferable', false,
      'withdrawable_usd', false
    )
  ) returning id into v_ledger_id;

  update public.tu_coin_daily_claims
  set ledger_id = v_ledger_id
  where user_id = p_user_id and reward_date = v_date;

  insert into public.tu_ad_reward_wallets (
    user_id, balance_coins, lifetime_daily_reward_coins, updated_at
  ) values (
    p_user_id, v_coins, v_coins, now()
  )
  on conflict (user_id) do update set
    balance_coins = public.tu_ad_reward_wallets.balance_coins + excluded.balance_coins,
    lifetime_daily_reward_coins = public.tu_ad_reward_wallets.lifetime_daily_reward_coins + excluded.lifetime_daily_reward_coins,
    updated_at = now()
  returning balance_coins into v_balance;

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'wallet_type', 'AD_REWARD',
    'coins_awarded', v_coins,
    'balance_coins', v_balance,
    'reward_date', v_date
  );
end;
$function$;

revoke all on function public.tu_claim_daily_coin_reward(uuid) from public, anon, authenticated;
grant execute on function public.tu_claim_daily_coin_reward(uuid) to service_role;

-- Server-side payout policy check helper: $100.00 minimum & once per UTC calendar month.
create or replace function public.tu_check_creator_payout_policy(
  p_user_id uuid,
  p_amount_cents bigint
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_min_cents constant bigint := 10000; -- USD $100.00 minimum
  v_month_start timestamptz := date_trunc('month', now() at time zone 'utc') at time zone 'utc';
  v_existing_count integer := 0;
begin
  if p_user_id is null then
    return jsonb_build_object('allowed', false, 'reason', 'Authentication required.');
  end if;
  if p_amount_cents is null or p_amount_cents < v_min_cents then
    return jsonb_build_object(
      'allowed', false,
      'min_withdrawal_cents', v_min_cents,
      'schedule', 'MONTHLY',
      'reason', 'Minimum creator withdrawal is USD $100.00.'
    );
  end if;

  if to_regclass('public.tu_payout_requests') is not null then
    execute $q$
      select count(*)::int
      from public.tu_payout_requests
      where user_id = $1
        and created_at >= $2
        and upper(coalesce(status, '')) not in ('REJECTED', 'FAILED', 'REVERSED')
    $q$
    into v_existing_count
    using p_user_id, v_month_start;
  end if;

  if v_existing_count > 0 then
    return jsonb_build_object(
      'allowed', false,
      'min_withdrawal_cents', v_min_cents,
      'schedule', 'MONTHLY',
      'reason', 'Withdrawals are processed monthly (one request per calendar month).'
    );
  end if;

  return jsonb_build_object(
    'allowed', true,
    'min_withdrawal_cents', v_min_cents,
    'schedule', 'MONTHLY'
  );
end;
$function$;

revoke all on function public.tu_check_creator_payout_policy(uuid, bigint) from public, anon, authenticated;
grant execute on function public.tu_check_creator_payout_policy(uuid, bigint) to service_role;

notify pgrst, 'reload schema';
