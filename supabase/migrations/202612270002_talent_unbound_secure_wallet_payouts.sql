-- Secure Talent Unbound creator wallet and payout ledger.
-- Apply only after reviewing in the Supabase SQL Editor.
-- All objects are tu_-prefixed; this migration does not touch GRSEI tables.
-- Money is stored as integer USD cents. Creator earnings are credited in full;
-- the 15% platform service fee is charged exactly once when a payout succeeds.

create extension if not exists pgcrypto;

create table if not exists public.tu_wallet_accounts (
  user_id uuid primary key references auth.users(id) on delete restrict,
  currency text not null default 'USD' check (currency = 'USD'),
  available_cents bigint not null default 0 check (available_cents >= 0),
  reserved_cents bigint not null default 0 check (reserved_cents >= 0),
  lifetime_earned_cents bigint not null default 0 check (lifetime_earned_cents >= 0),
  lifetime_paid_cents bigint not null default 0 check (lifetime_paid_cents >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tu_wallet_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  event_type text not null check (event_type in (
    'creator_earning', 'payout_reserved', 'payout_released', 'payout_paid'
  )),
  currency text not null default 'USD' check (currency = 'USD'),
  available_delta_cents bigint not null default 0,
  reserved_delta_cents bigint not null default 0,
  gross_cents bigint not null default 0 check (gross_cents >= 0),
  platform_fee_cents bigint not null default 0 check (platform_fee_cents >= 0),
  provider_fee_cents bigint not null default 0 check (provider_fee_cents >= 0),
  reference_type text not null,
  reference_id text not null,
  idempotency_key text not null unique,
  description text not null default '',
  created_at timestamptz not null default now(),
  unique (reference_type, reference_id, event_type)
);

create index if not exists tu_wallet_ledger_user_created_idx
  on public.tu_wallet_ledger(user_id, created_at desc);

create table if not exists public.tu_payout_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  currency text not null default 'USD' check (currency = 'USD'),
  gross_cents bigint not null check (gross_cents > 0),
  platform_fee_cents bigint not null check (platform_fee_cents >= 0),
  provider_fee_cents bigint not null default 0 check (provider_fee_cents >= 0),
  creator_net_cents bigint not null check (creator_net_cents >= 0),
  status text not null default 'pending_review'
    check (status in ('pending_review','approved','processing','paid','failed','cancelled')),
  payout_provider text,
  provider_reference text,
  failure_reason text,
  idempotency_key text not null,
  requested_at timestamptz not null default now(),
  settled_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (user_id, idempotency_key)
);

create index if not exists tu_payout_requests_user_created_idx
  on public.tu_payout_requests(user_id, requested_at desc);

create table if not exists public.tu_platform_revenue_ledger (
  id uuid primary key default gen_random_uuid(),
  revenue_type text not null check (revenue_type in (
    'payout_service_fee','membership','advertising','sponsorship','other'
  )),
  currency text not null default 'USD' check (currency = 'USD'),
  amount_cents bigint not null check (amount_cents > 0),
  reference_type text not null,
  reference_id text not null,
  idempotency_key text not null unique,
  description text not null default '',
  created_at timestamptz not null default now(),
  unique (reference_type, reference_id, revenue_type)
);

alter table public.tu_wallet_accounts enable row level security;
alter table public.tu_wallet_ledger enable row level security;
alter table public.tu_payout_requests enable row level security;
alter table public.tu_platform_revenue_ledger enable row level security;

drop policy if exists "tu_wallet_owner_read" on public.tu_wallet_accounts;
create policy "tu_wallet_owner_read" on public.tu_wallet_accounts
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "tu_wallet_ledger_owner_read" on public.tu_wallet_ledger;
create policy "tu_wallet_ledger_owner_read" on public.tu_wallet_ledger
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "tu_payout_owner_read" on public.tu_payout_requests;
create policy "tu_payout_owner_read" on public.tu_payout_requests
  for select to authenticated using (user_id = auth.uid());

-- No client-side inserts, updates, or deletes are permitted on financial records.
revoke all on public.tu_wallet_accounts from anon, authenticated;
revoke all on public.tu_wallet_ledger from anon, authenticated;
revoke all on public.tu_payout_requests from anon, authenticated;
revoke all on public.tu_platform_revenue_ledger from anon, authenticated;
grant select on public.tu_wallet_accounts, public.tu_wallet_ledger, public.tu_payout_requests to authenticated;

create or replace function public.tu_credit_creator_earning(
  p_user_id uuid,
  p_amount_cents bigint,
  p_reference_type text,
  p_reference_id text,
  p_idempotency_key text,
  p_description text default 'Creator earning'
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_account public.tu_wallet_accounts%rowtype;
begin
  if auth.role() <> 'service_role' then
    raise exception 'not_authorized';
  end if;
  if p_user_id is null or p_amount_cents <= 0
     or coalesce(trim(p_reference_type), '') = ''
     or coalesce(trim(p_reference_id), '') = ''
     or coalesce(trim(p_idempotency_key), '') = '' then
    raise exception 'invalid_earning_request';
  end if;

  insert into public.tu_wallet_accounts(user_id)
  values (p_user_id)
  on conflict (user_id) do nothing;

  select * into v_account
  from public.tu_wallet_accounts
  where user_id = p_user_id
  for update;

  if exists (
    select 1 from public.tu_wallet_ledger
    where idempotency_key = p_idempotency_key
       or (reference_type = p_reference_type and reference_id = p_reference_id
           and event_type = 'creator_earning')
  ) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  update public.tu_wallet_accounts
  set available_cents = available_cents + p_amount_cents,
      lifetime_earned_cents = lifetime_earned_cents + p_amount_cents,
      updated_at = now()
  where user_id = p_user_id;

  insert into public.tu_wallet_ledger(
    user_id, event_type, available_delta_cents, gross_cents,
    reference_type, reference_id, idempotency_key, description
  ) values (
    p_user_id, 'creator_earning', p_amount_cents, p_amount_cents,
    p_reference_type, p_reference_id, p_idempotency_key,
    left(coalesce(p_description, 'Creator earning'), 240)
  );

  return jsonb_build_object('ok', true, 'credited_cents', p_amount_cents);
end;
$$;

create or replace function public.tu_request_payout(
  p_gross_cents bigint,
  p_idempotency_key text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_account public.tu_wallet_accounts%rowtype;
  v_fee bigint;
  v_net bigint;
  v_request public.tu_payout_requests%rowtype;
begin
  if v_uid is null then raise exception 'authentication_required'; end if;
  if p_gross_cents is null or p_gross_cents < 100
     or p_gross_cents > 5000000
     or coalesce(trim(p_idempotency_key), '') = '' then
    raise exception 'invalid_payout_request';
  end if;

  insert into public.tu_wallet_accounts(user_id)
  values (v_uid)
  on conflict (user_id) do nothing;

  select * into v_account
  from public.tu_wallet_accounts
  where user_id = v_uid
  for update;

  select * into v_request
  from public.tu_payout_requests
  where user_id = v_uid and idempotency_key = p_idempotency_key;

  if found then
    return jsonb_build_object(
      'ok', true, 'duplicate', true, 'payout_id', v_request.id,
      'status', v_request.status, 'gross_cents', v_request.gross_cents,
      'platform_fee_cents', v_request.platform_fee_cents,
      'creator_net_cents', v_request.creator_net_cents
    );
  end if;

  if v_account.available_cents < p_gross_cents then
    raise exception 'insufficient_available_balance';
  end if;

  v_fee := round(p_gross_cents * 0.15)::bigint;
  v_net := p_gross_cents - v_fee;

  insert into public.tu_payout_requests(
    user_id, gross_cents, platform_fee_cents, creator_net_cents, idempotency_key
  ) values (v_uid, p_gross_cents, v_fee, v_net, p_idempotency_key)
  returning * into v_request;

  update public.tu_wallet_accounts
  set available_cents = available_cents - p_gross_cents,
      reserved_cents = reserved_cents + p_gross_cents,
      updated_at = now()
  where user_id = v_uid;

  insert into public.tu_wallet_ledger(
    user_id, event_type, available_delta_cents, reserved_delta_cents,
    gross_cents, platform_fee_cents, reference_type, reference_id,
    idempotency_key, description
  ) values (
    v_uid, 'payout_reserved', -p_gross_cents, p_gross_cents,
    p_gross_cents, v_fee, 'payout', v_request.id::text,
    'payout-reserve:' || v_request.id::text,
    'Payout reserved; 15% service fee is pending successful settlement'
  );

  return jsonb_build_object(
    'ok', true, 'duplicate', false, 'payout_id', v_request.id,
    'status', v_request.status, 'gross_cents', p_gross_cents,
    'platform_fee_cents', v_fee, 'creator_net_cents', v_net,
    'provider_fee_cents', 0
  );
end;
$$;

create or replace function public.tu_settle_payout(
  p_payout_id uuid,
  p_outcome text,
  p_provider_fee_cents bigint default 0,
  p_provider_name text default null,
  p_provider_reference text default null,
  p_failure_reason text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_request public.tu_payout_requests%rowtype;
  v_net bigint;
begin
  if auth.role() <> 'service_role' then
    raise exception 'not_authorized';
  end if;
  if p_outcome not in ('paid','failed') then
    raise exception 'invalid_settlement_outcome';
  end if;

  select * into v_request
  from public.tu_payout_requests
  where id = p_payout_id
  for update;

  if not found then raise exception 'payout_not_found'; end if;
  if v_request.status = p_outcome then
    return jsonb_build_object('ok', true, 'duplicate', true, 'status', v_request.status);
  end if;
  if v_request.status in ('paid','failed','cancelled') then
    raise exception 'payout_already_finalized';
  end if;

  if p_outcome = 'paid' then
    if coalesce(p_provider_fee_cents, 0) < 0
       or p_provider_fee_cents > v_request.creator_net_cents then
      raise exception 'invalid_provider_fee';
    end if;
    v_net := v_request.creator_net_cents - coalesce(p_provider_fee_cents, 0);

    update public.tu_wallet_accounts
    set reserved_cents = reserved_cents - v_request.gross_cents,
        lifetime_paid_cents = lifetime_paid_cents + v_net,
        updated_at = now()
    where user_id = v_request.user_id
      and reserved_cents >= v_request.gross_cents;

    if not found then raise exception 'reserved_balance_invariant_failed'; end if;

    update public.tu_payout_requests
    set status = 'paid',
        provider_fee_cents = coalesce(p_provider_fee_cents, 0),
        creator_net_cents = v_net,
        payout_provider = p_provider_name,
        provider_reference = p_provider_reference,
        settled_at = now(),
        updated_at = now()
    where id = p_payout_id;

    insert into public.tu_platform_revenue_ledger(
      revenue_type, amount_cents, reference_type, reference_id,
      idempotency_key, description
    ) values (
      'payout_service_fee', v_request.platform_fee_cents, 'payout',
      p_payout_id::text, 'payout-fee:' || p_payout_id::text,
      '15% platform service fee from successfully settled creator payout'
    ) on conflict do nothing;

    insert into public.tu_wallet_ledger(
      user_id, event_type, reserved_delta_cents, gross_cents,
      platform_fee_cents, provider_fee_cents, reference_type, reference_id,
      idempotency_key, description
    ) values (
      v_request.user_id, 'payout_paid', -v_request.gross_cents,
      v_request.gross_cents, v_request.platform_fee_cents,
      coalesce(p_provider_fee_cents, 0), 'payout', p_payout_id::text,
      'payout-paid:' || p_payout_id::text,
      'Payout settled; provider fee recorded separately'
    ) on conflict do nothing;

    return jsonb_build_object(
      'ok', true, 'status', 'paid', 'creator_net_cents', v_net,
      'platform_fee_cents', v_request.platform_fee_cents,
      'provider_fee_cents', coalesce(p_provider_fee_cents, 0)
    );
  end if;

  update public.tu_wallet_accounts
  set available_cents = available_cents + v_request.gross_cents,
      reserved_cents = reserved_cents - v_request.gross_cents,
      updated_at = now()
  where user_id = v_request.user_id
    and reserved_cents >= v_request.gross_cents;

  if not found then raise exception 'reserved_balance_invariant_failed'; end if;

  update public.tu_payout_requests
  set status = 'failed',
      failure_reason = left(coalesce(p_failure_reason, 'Payout failed'), 500),
      settled_at = now(),
      updated_at = now()
  where id = p_payout_id;

  insert into public.tu_wallet_ledger(
    user_id, event_type, available_delta_cents, reserved_delta_cents,
    gross_cents, reference_type, reference_id, idempotency_key, description
  ) values (
    v_request.user_id, 'payout_released', v_request.gross_cents,
    -v_request.gross_cents, v_request.gross_cents, 'payout', p_payout_id::text,
    'payout-failed:' || p_payout_id::text,
    'Failed payout released back to creator available balance; no platform fee charged'
  ) on conflict do nothing;

  return jsonb_build_object('ok', true, 'status', 'failed', 'released_cents', v_request.gross_cents);
end;
$$;

-- Ledger rows are append-only. Financial corrections must be compensating entries.
create or replace function public.tu_reject_financial_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'financial_ledger_is_immutable';
end;
$$;

drop trigger if exists tu_wallet_ledger_immutable on public.tu_wallet_ledger;
create trigger tu_wallet_ledger_immutable
before update or delete on public.tu_wallet_ledger
for each row execute function public.tu_reject_financial_mutation();

drop trigger if exists tu_platform_revenue_immutable on public.tu_platform_revenue_ledger;
create trigger tu_platform_revenue_immutable
before update or delete on public.tu_platform_revenue_ledger
for each row execute function public.tu_reject_financial_mutation();

revoke all on function public.tu_credit_creator_earning(uuid,bigint,text,text,text,text) from public, anon, authenticated;
revoke all on function public.tu_settle_payout(uuid,text,bigint,text,text,text) from public, anon, authenticated;
grant execute on function public.tu_credit_creator_earning(uuid,bigint,text,text,text,text) to service_role;
grant execute on function public.tu_settle_payout(uuid,text,bigint,text,text,text) to service_role;

revoke all on function public.tu_request_payout(bigint,text) from public, anon;
grant execute on function public.tu_request_payout(bigint,text) to authenticated;
