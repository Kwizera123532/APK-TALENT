-- Separate rewarded-ad/daily coins from purchased coins and enforce monthly creator payout rules.
create table if not exists public.tu_ad_reward_wallets (
 user_id uuid primary key references auth.users(id) on delete cascade,
 balance_coins bigint not null default 0 check(balance_coins>=0),
 updated_at timestamptz not null default now()
);
alter table public.tu_ad_reward_wallets enable row level security;
drop policy if exists tu_ad_reward_wallets_owner_read on public.tu_ad_reward_wallets;
create policy tu_ad_reward_wallets_owner_read on public.tu_ad_reward_wallets for select to authenticated
 using(auth.uid()=user_id or public.tu_is_admin());
revoke insert,update,delete,truncate,references,trigger on public.tu_ad_reward_wallets from anon,authenticated;
grant select on public.tu_ad_reward_wallets to authenticated;

create table if not exists public.tu_ad_reward_ledger (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 source_ledger_id uuid unique,
 reference text not null unique,
 reward_type text not null check(reward_type in('AD_REWARD','DAILY_REWARD')),
 coins_delta bigint not null check(coins_delta<>0),
 reason text not null default '',
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create index if not exists idx_tu_ad_reward_ledger_user_created on public.tu_ad_reward_ledger(user_id,created_at desc);
alter table public.tu_ad_reward_ledger enable row level security;
drop policy if exists tu_ad_reward_ledger_owner_read on public.tu_ad_reward_ledger;
create policy tu_ad_reward_ledger_owner_read on public.tu_ad_reward_ledger for select to authenticated
 using(auth.uid()=user_id or public.tu_is_admin());
revoke insert,update,delete,truncate,references,trigger on public.tu_ad_reward_ledger from anon,authenticated;
grant select on public.tu_ad_reward_ledger to authenticated;

-- One-time conservative split. Preserve each user's total balance; purchased coins are treated
-- as spent first against historical gifts, then remaining reward coins are isolated.
do $$
declare r record; v_reward bigint; v_purchased bigint; v_gift_spend bigint; v_reward_left bigint;
begin
 for r in select user_id,balance_coins from public.tu_coin_wallets loop
  select
   coalesce(sum(coins_delta) filter(where entry_type in('AD_REWARD','DAILY_REWARD') and coins_delta>0),0),
   coalesce(sum(coins_delta) filter(where entry_type in('PURCHASE','REFUND','ADJUSTMENT') and coins_delta>0),0),
   coalesce(-sum(coins_delta) filter(where entry_type='GIFT_SENT' and coins_delta<0),0)
  into v_reward,v_purchased,v_gift_spend from public.tu_coin_ledger where user_id=r.user_id;
  v_reward_left:=least(greatest(r.balance_coins,0),greatest(v_reward-greatest(v_gift_spend-v_purchased,0),0));
  insert into public.tu_ad_reward_ledger(user_id,source_ledger_id,reference,reward_type,coins_delta,reason,metadata,created_at)
   select user_id,id,'legacy_reward:'||id::text,entry_type,coins_delta,reason,
    coalesce(metadata,'{}'::jsonb)||jsonb_build_object('legacy_migrated',true),created_at
   from public.tu_coin_ledger where user_id=r.user_id and entry_type in('AD_REWARD','DAILY_REWARD') and coins_delta>0
   on conflict do nothing;
  insert into public.tu_ad_reward_wallets(user_id,balance_coins) values(r.user_id,v_reward_left)
   on conflict(user_id) do update set balance_coins=excluded.balance_coins,updated_at=now();
  update public.tu_coin_wallets set balance_coins=greatest(r.balance_coins,0)-v_reward_left,updated_at=now()
   where user_id=r.user_id;
 end loop;
end $$;

create or replace function public.tu_claim_daily_coin_reward(p_user_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_day date:=(now() at time zone 'UTC')::date; v_coins bigint:=10; v_key text;
 v_rows integer; v_balance bigint; v_ledger uuid;
begin
 if p_user_id is null then raise exception 'Authentication required' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_user_id::text,0));
 v_key:='daily_reward:'||p_user_id::text||':'||v_day::text;
 insert into public.tu_coin_daily_claims(user_id,reward_date,coins_awarded)
 values(p_user_id,v_day,v_coins) on conflict(user_id,reward_date) do nothing;
 get diagnostics v_rows=row_count;
 if v_rows=0 then
  select coalesce(balance_coins,0) into v_balance from public.tu_ad_reward_wallets where user_id=p_user_id;
  return jsonb_build_object('ok',true,'duplicate',true,'coins_awarded',0,'ad_reward_balance_coins',coalesce(v_balance,0),'reward_date',v_day);
 end if;
 insert into public.tu_coin_ledger(user_id,reference,idempotency_key,entry_type,coins_delta,reason,metadata)
 values(p_user_id,v_key,v_key,'DAILY_REWARD',v_coins,'Daily login reward',
  jsonb_build_object('reward_date',v_day,'non_transferable',true,'non_withdrawable',true)) returning id into v_ledger;
 update public.tu_coin_daily_claims set ledger_id=v_ledger where user_id=p_user_id and reward_date=v_day;
 insert into public.tu_ad_reward_ledger(user_id,source_ledger_id,reference,reward_type,coins_delta,reason,metadata)
 values(p_user_id,v_ledger,v_key,'DAILY_REWARD',v_coins,'Daily login reward',
  jsonb_build_object('non_transferable',true,'non_withdrawable',true));
 insert into public.tu_ad_reward_wallets(user_id,balance_coins) values(p_user_id,v_coins)
 on conflict(user_id) do update set balance_coins=public.tu_ad_reward_wallets.balance_coins+excluded.balance_coins,updated_at=now()
 returning balance_coins into v_balance;
 return jsonb_build_object('ok',true,'duplicate',false,'coins_awarded',v_coins,'ad_reward_balance_coins',v_balance,'reward_date',v_day);
end $$;
revoke all on function public.tu_claim_daily_coin_reward(uuid) from public,anon,authenticated;
grant execute on function public.tu_claim_daily_coin_reward(uuid) to service_role;

create or replace function public.tu_credit_admob_reward(
 p_user_id uuid,p_transaction_id text,p_reward_coins bigint,p_ad_unit text,p_reward_timestamp text
) returns table(credited boolean,balance_coins bigint)
language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_balance bigint; v_ref text;
begin
 if p_user_id is null or p_transaction_id is null or length(p_transaction_id)<8 or length(p_transaction_id)>128
  or p_reward_coins is null or p_reward_coins<1 or p_reward_coins>10000 or p_ad_unit is null or length(p_ad_unit)>64
 then raise exception 'Invalid AdMob reward payload'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_user_id::text,0));
 v_ref:='admob:'||p_transaction_id;
 insert into public.tu_coin_ledger(user_id,reference,idempotency_key,entry_type,coins_delta,reason,metadata)
 values(p_user_id,v_ref,v_ref,'AD_REWARD',p_reward_coins,'Completed Google AdMob rewarded video',
  jsonb_build_object('provider','google_admob','transaction_id',p_transaction_id,'ad_unit',p_ad_unit,
   'reward_timestamp',p_reward_timestamp,'non_transferable',true,'non_withdrawable',true))
 on conflict(idempotency_key) do nothing returning id into v_id;
 if v_id is null then
  select coalesce(balance_coins,0) into v_balance from public.tu_ad_reward_wallets where user_id=p_user_id;
  return query select false,coalesce(v_balance,0); return;
 end if;
 insert into public.tu_ad_reward_ledger(user_id,source_ledger_id,reference,reward_type,coins_delta,reason,metadata)
 values(p_user_id,v_id,v_ref,'AD_REWARD',p_reward_coins,'Completed Google AdMob rewarded video',
  jsonb_build_object('provider','google_admob','transaction_id',p_transaction_id,'non_transferable',true,'non_withdrawable',true));
 insert into public.tu_ad_reward_wallets(user_id,balance_coins) values(p_user_id,p_reward_coins)
 on conflict(user_id) do update set balance_coins=public.tu_ad_reward_wallets.balance_coins+excluded.balance_coins,updated_at=now()
 returning balance_coins into v_balance;
 return query select true,v_balance;
end $$;
revoke all on function public.tu_credit_admob_reward(uuid,text,bigint,text,text) from public,anon,authenticated;
grant execute on function public.tu_credit_admob_reward(uuid,text,bigint,text,text) to service_role;

alter table public.tu_payout_requests drop constraint if exists tu_payout_requests_gross_amount_cents_check;
alter table public.tu_payout_requests add constraint tu_payout_requests_gross_amount_cents_check check(gross_amount_cents>=10000);

create or replace function public.tu_enforce_monthly_creator_payout()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_earned bigint; v_reserved bigint;
begin
 if new.gross_amount_cents<10000 then raise exception 'Minimum creator withdrawal is USD 100.00' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended(new.user_id::text,0));
 if exists(select 1 from public.tu_payout_requests p where p.user_id=new.user_id
  and date_trunc('month',p.created_at at time zone 'UTC')=date_trunc('month',now() at time zone 'UTC')
  and p.status in('PENDING_REVIEW','APPROVED','PROCESSING','PAID') and p.id is distinct from new.id)
 then raise exception 'Creator withdrawals are processed once per calendar month' using errcode='22023'; end if;
 select coalesce(sum(amount_minor),0) into v_earned from public.tu_wallet_ledger
  where user_id=new.user_id and currency='USD' and status='COMPLETED'
  and entry_type in('EARNING','GIFT_RECEIVED','SOUND_REWARD');
 select coalesce(sum(gross_amount_cents),0) into v_reserved from public.tu_payout_requests
  where user_id=new.user_id and status in('PENDING_REVIEW','APPROVED','PROCESSING','PAID') and id is distinct from new.id;
 if new.gross_amount_cents>greatest(v_earned-v_reserved,0) then
  raise exception 'Insufficient available creator earnings for this withdrawal' using errcode='22023';
 end if;
 return new;
end $$;
drop trigger if exists tu_payout_monthly_guard on public.tu_payout_requests;
create trigger tu_payout_monthly_guard before insert or update of user_id,gross_amount_cents,status
 on public.tu_payout_requests for each row execute function public.tu_enforce_monthly_creator_payout();
revoke all on function public.tu_enforce_monthly_creator_payout() from public,anon,authenticated;
