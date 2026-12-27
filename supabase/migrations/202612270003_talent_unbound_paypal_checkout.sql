-- Talent Unbound PayPal checkout foundation.
-- Apply ONLY to a newly provisioned, dedicated Talent Unbound Supabase project.
-- Do not apply to GRSEI's operational Supabase project.
-- PayPal coin sales remain disabled until written PayPal approval.

create extension if not exists pgcrypto;

create table if not exists public.tu_payment_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  product_type text not null check (product_type in ('coin_pack','subscription')),
  product_code text not null,
  amount_cents bigint not null check (amount_cents > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  coin_amount bigint not null default 0 check (coin_amount >= 0),
  status text not null default 'created'
    check (status in ('created','approved','completed','failed','refunded','cancelled')),
  paypal_order_id text unique,
  paypal_capture_id text unique,
  paypal_subscription_id text unique,
  idempotency_key text not null,
  failure_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (user_id, idempotency_key)
);

create index if not exists tu_payment_orders_user_created_idx
  on public.tu_payment_orders(user_id, created_at desc);

create table if not exists public.tu_paypal_webhook_events (
  event_id text primary key,
  event_type text not null,
  processed boolean not null default false,
  error_code text,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);

alter table public.tu_paypal_webhook_events enable row level security;
revoke all on public.tu_paypal_webhook_events from anon, authenticated;

create table if not exists public.tu_coin_accounts (
  user_id uuid primary key references auth.users(id) on delete restrict,
  balance bigint not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.tu_coin_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  event_type text not null check (event_type in ('purchase_credit','gift_debit','refund_debit','adjustment')),
  coin_delta bigint not null check (coin_delta <> 0),
  reference_type text not null,
  reference_id text not null,
  idempotency_key text not null unique,
  description text not null default '',
  created_at timestamptz not null default now(),
  unique (reference_type, reference_id, event_type)
);

create index if not exists tu_coin_ledger_user_created_idx
  on public.tu_coin_ledger(user_id, created_at desc);

create table if not exists public.tu_subscription_entitlements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  product_code text not null,
  provider text not null default 'paypal',
  provider_subscription_id text not null unique,
  idempotency_key text not null,
  status text not null check (status in ('approval_pending','active','suspended','cancelled','expired')),
  current_period_start timestamptz,
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, idempotency_key)
);

alter table public.tu_payment_orders enable row level security;
alter table public.tu_coin_accounts enable row level security;
alter table public.tu_coin_ledger enable row level security;
alter table public.tu_subscription_entitlements enable row level security;

drop policy if exists "tu_payment_orders_owner_read" on public.tu_payment_orders;
create policy "tu_payment_orders_owner_read" on public.tu_payment_orders
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "tu_coin_accounts_owner_read" on public.tu_coin_accounts;
create policy "tu_coin_accounts_owner_read" on public.tu_coin_accounts
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "tu_coin_ledger_owner_read" on public.tu_coin_ledger;
create policy "tu_coin_ledger_owner_read" on public.tu_coin_ledger
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "tu_subscription_owner_read" on public.tu_subscription_entitlements;
create policy "tu_subscription_owner_read" on public.tu_subscription_entitlements
  for select to authenticated using (user_id = auth.uid());

revoke all on public.tu_payment_orders, public.tu_coin_accounts,
  public.tu_coin_ledger, public.tu_subscription_entitlements
  from anon, authenticated;
grant select on public.tu_payment_orders, public.tu_coin_accounts,
  public.tu_coin_ledger, public.tu_subscription_entitlements
  to authenticated;

create or replace function public.tu_complete_paypal_coin_order(
  p_order_id uuid,
  p_paypal_order_id text,
  p_paypal_capture_id text,
  p_amount_cents bigint,
  p_currency text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.tu_payment_orders%rowtype;
begin
  if auth.role() <> 'service_role' then
    raise exception 'not_authorized';
  end if;

  select * into v_order
  from public.tu_payment_orders
  where id = p_order_id
  for update;

  if not found then raise exception 'payment_order_not_found'; end if;

  if v_order.status = 'completed' then
    if v_order.paypal_capture_id = p_paypal_capture_id then
      return jsonb_build_object('ok', true, 'duplicate', true);
    end if;
    raise exception 'payment_order_already_completed';
  end if;

  if v_order.product_type <> 'coin_pack'
     or v_order.status not in ('created','approved')
     or v_order.paypal_order_id <> p_paypal_order_id
     or v_order.amount_cents <> p_amount_cents
     or v_order.currency <> upper(p_currency)
     or v_order.coin_amount <= 0
     or coalesce(trim(p_paypal_capture_id), '') = '' then
    raise exception 'paypal_capture_does_not_match_order';
  end if;

  insert into public.tu_coin_accounts(user_id, balance)
  values (v_order.user_id, v_order.coin_amount)
  on conflict (user_id) do update
    set balance = public.tu_coin_accounts.balance + excluded.balance,
        updated_at = now();

  insert into public.tu_coin_ledger(
    user_id, event_type, coin_delta, reference_type, reference_id,
    idempotency_key, description
  ) values (
    v_order.user_id, 'purchase_credit', v_order.coin_amount,
    'paypal_order', v_order.id::text,
    'paypal-coin-credit:' || v_order.id::text,
    'Coins credited after verified PayPal capture'
  );

  update public.tu_payment_orders
  set status = 'completed',
      paypal_capture_id = p_paypal_capture_id,
      completed_at = now(),
      updated_at = now()
  where id = v_order.id;

  return jsonb_build_object(
    'ok', true, 'duplicate', false, 'coin_amount', v_order.coin_amount
  );
end;
$$;

revoke all on function public.tu_complete_paypal_coin_order(uuid,text,text,bigint,text)
  from public, anon, authenticated;
grant execute on function public.tu_complete_paypal_coin_order(uuid,text,text,bigint,text)
  to service_role;

create or replace function public.tu_reject_coin_ledger_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'coin_ledger_is_immutable';
end;
$$;

drop trigger if exists tu_coin_ledger_immutable on public.tu_coin_ledger;
create trigger tu_coin_ledger_immutable
before update or delete on public.tu_coin_ledger
for each row execute function public.tu_reject_coin_ledger_mutation();
