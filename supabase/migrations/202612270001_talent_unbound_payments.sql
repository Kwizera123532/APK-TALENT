-- Talent Unbound-only payment ledger. Does not alter GRSEI tables or policies.
create extension if not exists pgcrypto;

create table if not exists public.tu_coin_wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  coin_balance bigint not null default 0 check (coin_balance >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.tu_coin_purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  sku text not null,
  coins bigint not null check (coins > 0),
  amount_cents integer not null check (amount_cents > 0),
  currency char(3) not null default 'USD' check (currency = 'USD'),
  status text not null default 'CREATED' check (status in ('CREATED','APPROVED','COMPLETED','FAILED','REFUNDED','REVIEW')),
  paypal_order_id text unique,
  paypal_capture_id text unique,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists tu_coin_purchases_user_created_idx
  on public.tu_coin_purchases(user_id, created_at desc);

create table if not exists public.tu_coin_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  purchase_id uuid not null unique references public.tu_coin_purchases(id),
  delta_coins bigint not null check (delta_coins > 0),
  reason text not null default 'PAYPAL_PURCHASE',
  created_at timestamptz not null default now()
);

create table if not exists public.tu_paypal_events (
  event_id text primary key,
  event_type text not null,
  processed_at timestamptz not null default now()
);

create table if not exists public.tu_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  paypal_subscription_id text unique not null,
  plan_id text not null,
  status text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tu_creator_payout_requests (
  id uuid primary key default gen_random_uuid(),
  creator_user_id uuid not null references auth.users(id) on delete cascade,
  gross_amount_cents bigint not null check (gross_amount_cents > 0),
  platform_fee_cents bigint not null check (platform_fee_cents >= 0),
  creator_net_cents bigint not null check (creator_net_cents >= 0),
  fee_rate numeric(5,4) not null default 0.1500 check (fee_rate = 0.1500),
  payout_method text not null,
  status text not null default 'PENDING_OWNER_APPROVAL'
    check (status in ('PENDING_OWNER_APPROVAL','APPROVED','PROCESSING','PAID','REJECTED','FAILED')),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check (gross_amount_cents = platform_fee_cents + creator_net_cents)
);

alter table public.tu_coin_wallets enable row level security;
alter table public.tu_coin_purchases enable row level security;
alter table public.tu_coin_ledger enable row level security;
alter table public.tu_paypal_events enable row level security;
alter table public.tu_subscriptions enable row level security;
alter table public.tu_creator_payout_requests enable row level security;

-- Authenticated users can read only their own wallet, purchase history, ledger,
-- subscription records, and payout requests. All writes are server-only.
drop policy if exists tu_wallet_select_own on public.tu_coin_wallets;
create policy tu_wallet_select_own on public.tu_coin_wallets
  for select to authenticated using (auth.uid() = user_id);
drop policy if exists tu_purchases_select_own on public.tu_coin_purchases;
create policy tu_purchases_select_own on public.tu_coin_purchases
  for select to authenticated using (auth.uid() = user_id);
drop policy if exists tu_ledger_select_own on public.tu_coin_ledger;
create policy tu_ledger_select_own on public.tu_coin_ledger
  for select to authenticated using (auth.uid() = user_id);
drop policy if exists tu_subscriptions_select_own on public.tu_subscriptions;
create policy tu_subscriptions_select_own on public.tu_subscriptions
  for select to authenticated using (auth.uid() = user_id);
drop policy if exists tu_payouts_select_own on public.tu_creator_payout_requests;
create policy tu_payouts_select_own on public.tu_creator_payout_requests
  for select to authenticated using (auth.uid() = creator_user_id);
-- No client policies on tu_paypal_events. Service-role backend only.

create or replace function public.tu_credit_coin_purchase(p_purchase_id uuid, p_capture_id text)
returns void language plpgsql security definer set search_path = public as $$
declare p public.tu_coin_purchases%rowtype;
begin
  select * into p from public.tu_coin_purchases where id = p_purchase_id for update;
  if not found then raise exception 'purchase_not_found'; end if;
  if p.status = 'COMPLETED' then return; end if;
  if p.status not in ('CREATED','APPROVED') then raise exception 'purchase_not_payable'; end if;
  update public.tu_coin_purchases
    set status = 'COMPLETED', paypal_capture_id = p_capture_id, completed_at = now()
    where id = p.id;
  insert into public.tu_coin_wallets(user_id, coin_balance)
    values (p.user_id, p.coins)
    on conflict (user_id) do update
      set coin_balance = public.tu_coin_wallets.coin_balance + excluded.coin_balance,
          updated_at = now();
  insert into public.tu_coin_ledger(user_id, purchase_id, delta_coins)
    values (p.user_id, p.id, p.coins)
    on conflict (purchase_id) do nothing;
end; $$;
revoke all on function public.tu_credit_coin_purchase(uuid,text) from public, anon, authenticated;
grant execute on function public.tu_credit_coin_purchase(uuid,text) to service_role;

-- Explicitly deny client-side mutations. Supabase service role bypasses RLS.
revoke insert, update, delete on public.tu_coin_wallets, public.tu_coin_purchases,
  public.tu_coin_ledger, public.tu_paypal_events, public.tu_subscriptions,
  public.tu_creator_payout_requests from anon, authenticated;
grant select on public.tu_coin_wallets, public.tu_coin_purchases,
  public.tu_coin_ledger, public.tu_subscriptions,
  public.tu_creator_payout_requests to authenticated;
