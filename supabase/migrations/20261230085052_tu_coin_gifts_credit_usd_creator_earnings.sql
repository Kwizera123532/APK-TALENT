-- Convert purchased TU Coins into creator USD earnings when a gift is sent.
-- Coin balances and creator earnings remain separate ledgers.
alter table public.tu_coin_gift_events rename column gross_coins to coins_spent;
alter table public.tu_coin_gift_events rename column creator_coins to creator_earnings_cents;
alter table public.tu_coin_gift_events rename column platform_fee_coins to platform_fee_cents;

create or replace view public.tu_wallet_balances
with (security_invoker = true) as
select
  user_id,
  currency,
  coalesce(sum(case when status='COMPLETED' then amount_minor else 0 end),0)::bigint as available_cents,
  coalesce(sum(case when status='PENDING' then amount_minor else 0 end),0)::bigint as pending_cents,
  coalesce(sum(case when status='COMPLETED' and entry_type in ('EARNING','GIFT_RECEIVED','SOUND_REWARD') then amount_minor else 0 end),0)::bigint as total_earnings_cents,
  coalesce(sum(case when status='COMPLETED' and entry_type='GIFT_RECEIVED' then amount_minor else 0 end),0)::bigint as total_gifts_received_cents,
  coalesce(sum(case when status='COMPLETED' then platform_fee_minor else 0 end),0)::bigint as total_platform_fees_cents
from public.tu_wallet_ledger
where user_id is not null
group by user_id,currency;

alter table public.tu_wallet_ledger enable row level security;
revoke all on table public.tu_wallet_ledger from anon;
revoke insert,update,delete,truncate,references,trigger on table public.tu_wallet_ledger from authenticated;
grant select on table public.tu_wallet_ledger to authenticated;
grant select on public.tu_wallet_balances to authenticated;

create or replace function public.tu_send_coin_gift(
 p_sender_id uuid,p_target_type text,p_target_id uuid,p_gift_id text,p_idempotency_key text
) returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
 v_kind text:=upper(coalesce(p_target_type,'')); v_recipient uuid; v_gross bigint; v_fee bigint; v_creator_cents bigint;
 v_sender_balance bigint; v_event uuid; v_existing public.tu_coin_gift_events%rowtype; v_valid boolean:=false;
begin
 if p_sender_id is null or p_target_id is null or v_kind not in('POST','LIVE') or p_gift_id is null
 or length(p_gift_id)>64 or p_idempotency_key is null or length(p_idempotency_key)<12 or length(p_idempotency_key)>128
 then raise exception 'Invalid gift request' using errcode='22023'; end if;

 -- Serialize gifts from one sender so concurrent retries remain idempotent.
 perform pg_advisory_xact_lock(hashtextextended(p_sender_id::text,0));
 select * into v_existing from public.tu_coin_gift_events where idempotency_key=p_idempotency_key;
 if found then
  if v_existing.sender_id <> p_sender_id then raise exception 'Idempotency key already used' using errcode='22023'; end if;
  select coalesce(balance_coins,0) into v_sender_balance from public.tu_coin_wallets where user_id=p_sender_id;
  return jsonb_build_object('ok',true,'duplicate',true,'gift_event_id',v_existing.id,'coins_charged',0,
    'creator_earnings_cents',0,'balance_coins',coalesce(v_sender_balance,0));
 end if;

 select price_cents into v_gross from public.tu_gift_catalog where id=p_gift_id and active=true;
 if not found or v_gross is null or v_gross<1 then raise exception 'Gift is unavailable' using errcode='22023'; end if;

 if v_kind='POST' then
  select author_id into v_recipient from public.tu_posts
   where id=p_target_id and media_type='VIDEO' and visibility='public' and moderation_status='ACTIVE' and removed_at is null;
  v_valid:=found;
 else
  select host_id into v_recipient from public.tu_live_sessions where id=p_target_id and status='LIVE';
  v_valid:=found;
 end if;
 if not v_valid or v_recipient is null then raise exception 'Gift target is not currently eligible' using errcode='22023'; end if;
 if v_recipient=p_sender_id then raise exception 'You cannot send a gift to yourself' using errcode='22023'; end if;
 if exists(select 1 from public.tu_user_roles where user_id=v_recipient and suspended=true) then
  raise exception 'Creator is not eligible to receive gifts' using errcode='22023';
 end if;

 select coalesce(balance_coins,0) into v_sender_balance from public.tu_coin_wallets where user_id=p_sender_id for update;
 if coalesce(v_sender_balance,0)<v_gross then raise exception 'Insufficient TU Coins' using errcode='22023'; end if;

 -- 100 TU Coins = USD $1.00. Convert gift value to USD cents.
 v_fee:=round(v_gross*0.15)::bigint;
 v_creator_cents:=v_gross-v_fee;
 if v_creator_cents<1 then raise exception 'Gift value is too small after platform fee' using errcode='22023'; end if;

 update public.tu_coin_wallets set balance_coins=balance_coins-v_gross,updated_at=now()
 where user_id=p_sender_id and balance_coins>=v_gross returning balance_coins into v_sender_balance;
 if not found then raise exception 'Insufficient TU Coins' using errcode='22023'; end if;

 insert into public.tu_coin_gift_events(
  sender_id,recipient_id,target_type,target_id,gift_id,coins_spent,creator_earnings_cents,platform_fee_cents,idempotency_key
 ) values(p_sender_id,v_recipient,v_kind,p_target_id,p_gift_id,v_gross,v_creator_cents,v_fee,p_idempotency_key)
 returning id into v_event;

 -- Sender coin ledger: debit only. Creator USD earnings are recorded in the separate USD ledger.
 insert into public.tu_coin_ledger(user_id,reference,idempotency_key,entry_type,coins_delta,reason,metadata)
 values(p_sender_id,'gift:'||v_event::text||':sender',p_idempotency_key||':sender','GIFT_SENT',-v_gross,
  'Sent a creator gift',jsonb_build_object('gift_event_id',v_event,'gift_id',p_gift_id,'target_type',v_kind,'target_id',p_target_id));

 insert into public.tu_wallet_ledger(
  user_id,entry_type,amount_minor,currency,reference,metadata,idempotency_key,status,
  platform_fee_minor,provider_fee_minor,description
 ) values(
  v_recipient,'GIFT_RECEIVED',v_creator_cents,'USD','gift:'||v_event::text||':creator',
  jsonb_build_object('gift_event_id',v_event,'gift_id',p_gift_id,'target_type',v_kind,'target_id',p_target_id,'coins_spent',v_gross),
  p_idempotency_key||':creator','COMPLETED',v_fee,0,'Creator gift earnings (85% after 15% platform fee)'
 );

 if v_fee>0 then
  insert into public.tu_wallet_ledger(
   user_id,entry_type,amount_minor,currency,reference,metadata,idempotency_key,status,
   platform_fee_minor,provider_fee_minor,description
  ) values(
   null,'PLATFORM_FEE',v_fee,'USD','gift:'||v_event::text||':platform',
   jsonb_build_object('gift_event_id',v_event,'gift_id',p_gift_id,'target_type',v_kind,'target_id',p_target_id),
   p_idempotency_key||':platform','COMPLETED',0,0,'Talent Unbound 15% creator gift platform fee'
  );
 end if;

 return jsonb_build_object('ok',true,'duplicate',false,'gift_event_id',v_event,
  'coins_charged',v_gross,'creator_earnings_cents',v_creator_cents,
  'platform_fee_cents',v_fee,'balance_coins',v_sender_balance);
end; $function$;

revoke all on function public.tu_send_coin_gift(uuid,text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.tu_send_coin_gift(uuid,text,uuid,text,text) to service_role;