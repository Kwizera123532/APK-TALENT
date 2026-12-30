alter table public.tu_wallet_ledger
  add column if not exists idempotency_key text,
  add column if not exists status text not null default 'COMPLETED',
  add column if not exists platform_fee_minor bigint not null default 0,
  add column if not exists provider_fee_minor bigint not null default 0,
  add column if not exists description text not null default '';
alter table public.tu_wallet_ledger drop constraint if exists tu_wallet_ledger_entry_type_check;
alter table public.tu_wallet_ledger add constraint tu_wallet_ledger_entry_type_check
  check (entry_type in ('EARNING','PLATFORM_FEE','PAYOUT','REFUND','ADJUSTMENT','DEPOSIT','GIFT_SENT','GIFT_RECEIVED','WITHDRAWAL_HOLD','WITHDRAWAL_PAID','WITHDRAWAL_REVERSAL','ADMIN_ADJUSTMENT','SOUND_CAMPAIGN_FUND','SOUND_REWARD'));
alter table public.tu_wallet_ledger drop constraint if exists tu_wallet_ledger_status_check;
alter table public.tu_wallet_ledger add constraint tu_wallet_ledger_status_check
  check (status in ('PENDING','COMPLETED','FAILED','REVERSED'));
create unique index if not exists tu_wallet_ledger_idempotency_key_key
  on public.tu_wallet_ledger(idempotency_key) where idempotency_key is not null;

create table if not exists public.tu_coin_wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  balance_coins bigint not null default 0 check (balance_coins >= 0),
  updated_at timestamptz not null default now()
);
alter table public.tu_coin_wallets enable row level security;
drop policy if exists tu_coin_wallets_owner_read on public.tu_coin_wallets;
create policy tu_coin_wallets_owner_read on public.tu_coin_wallets
  for select to authenticated using (auth.uid() = user_id or public.tu_is_admin());

create table if not exists public.tu_coin_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  reference text not null unique,
  idempotency_key text not null unique,
  entry_type text not null check (entry_type in ('PURCHASE','GIFT_SENT','GIFT_RECEIVED','REFUND','ADJUSTMENT')),
  coins_delta bigint not null check (coins_delta <> 0),
  reason text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_tu_coin_ledger_user_created on public.tu_coin_ledger(user_id,created_at desc);
alter table public.tu_coin_ledger enable row level security;
drop policy if exists tu_coin_ledger_owner_read on public.tu_coin_ledger;
create policy tu_coin_ledger_owner_read on public.tu_coin_ledger
  for select to authenticated using (auth.uid() = user_id or public.tu_is_admin());

create or replace function public.tu_credit_paypal_coin_purchase(
  p_user_id uuid,
  p_order_id text,
  p_capture_id text,
  p_amount_minor bigint,
  p_pack_id text,
  p_coins bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_idempotency text;
  v_balance bigint;
begin
  if p_user_id is null or p_order_id is null or length(p_order_id) < 8
     or p_capture_id is null or length(p_capture_id) < 5
     or p_amount_minor <= 0 or p_coins <= 0
     or p_pack_id not in ('pack_100','pack_500','pack_1000','pack_2500','pack_5000') then
    raise exception 'Invalid PayPal coin purchase metadata' using errcode = '22023';
  end if;
  v_idempotency := 'paypal_order:' || p_order_id;
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));
  if exists (select 1 from public.tu_coin_ledger where idempotency_key = v_idempotency) then
    select balance_coins into v_balance from public.tu_coin_wallets where user_id = p_user_id;
    return jsonb_build_object('ok', true, 'duplicate', true, 'balance_coins', coalesce(v_balance,0));
  end if;
  insert into public.tu_wallet_ledger(
    user_id, entry_type, amount_minor, currency, reference, metadata,
    idempotency_key, status, description
  ) values (
    p_user_id, 'DEPOSIT', p_amount_minor, 'USD', 'paypal_capture:' || p_capture_id,
    jsonb_build_object('provider','paypal','order_id',p_order_id,'capture_id',p_capture_id,'pack_id',p_pack_id,'coins',p_coins),
    v_idempotency, 'COMPLETED', 'PayPal coin pack purchase'
  );
  insert into public.tu_coin_ledger(
    user_id, reference, idempotency_key, entry_type, coins_delta, reason, metadata
  ) values (
    p_user_id, 'paypal_coins:' || p_capture_id, v_idempotency, 'PURCHASE', p_coins,
    'Purchased TU Coins via PayPal',
    jsonb_build_object('provider','paypal','order_id',p_order_id,'capture_id',p_capture_id,'pack_id',p_pack_id,'amount_minor',p_amount_minor)
  );
  insert into public.tu_coin_wallets(user_id,balance_coins,updated_at)
    values(p_user_id,p_coins,now())
    on conflict(user_id) do update
      set balance_coins = public.tu_coin_wallets.balance_coins + excluded.balance_coins,
          updated_at = now()
    returning balance_coins into v_balance;
  return jsonb_build_object('ok', true, 'duplicate', false, 'balance_coins', v_balance, 'coins_credited', p_coins);
end;
$function$;
revoke all on function public.tu_credit_paypal_coin_purchase(uuid,text,text,bigint,text,bigint) from public, anon, authenticated;
grant execute on function public.tu_credit_paypal_coin_purchase(uuid,text,text,bigint,text,bigint) to service_role;