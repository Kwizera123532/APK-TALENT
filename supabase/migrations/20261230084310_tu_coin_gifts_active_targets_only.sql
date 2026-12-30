create or replace function public.tu_send_coin_gift(
 p_sender_id uuid,p_target_type text,p_target_id uuid,p_gift_id text,p_idempotency_key text
) returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
 v_kind text:=upper(coalesce(p_target_type,'')); v_recipient uuid; v_gross bigint; v_fee bigint; v_creator bigint;
 v_sender_balance bigint; v_recipient_balance bigint; v_event uuid; v_existing public.tu_coin_gift_events%rowtype; v_valid boolean:=false;
begin
 if p_sender_id is null or p_target_id is null or v_kind not in('POST','LIVE') or p_gift_id is null
 or length(p_gift_id)>64 or p_idempotency_key is null or length(p_idempotency_key)<12 or length(p_idempotency_key)>128
 then raise exception 'Invalid gift request' using errcode='22023'; end if;
 select * into v_existing from public.tu_coin_gift_events where idempotency_key=p_idempotency_key;
 if found then
  select coalesce(balance_coins,0) into v_sender_balance from public.tu_coin_wallets where user_id=p_sender_id;
  return jsonb_build_object('ok',true,'duplicate',true,'gift_event_id',v_existing.id,'coins_charged',0,'creator_coins',0,'balance_coins',coalesce(v_sender_balance,0));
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
 perform pg_advisory_xact_lock(hashtextextended(p_sender_id::text,0));
 select coalesce(balance_coins,0) into v_sender_balance from public.tu_coin_wallets where user_id=p_sender_id for update;
 if coalesce(v_sender_balance,0)<v_gross then raise exception 'Insufficient TU Coins' using errcode='22023'; end if;
 v_fee:=round(v_gross*0.15)::bigint; v_creator:=v_gross-v_fee;
 if v_creator<1 then raise exception 'Gift value too small after platform fee' using errcode='22023'; end if;
 update public.tu_coin_wallets set balance_coins=balance_coins-v_gross,updated_at=now()
 where user_id=p_sender_id and balance_coins>=v_gross returning balance_coins into v_sender_balance;
 if not found then raise exception 'Insufficient TU Coins' using errcode='22023'; end if;
 insert into public.tu_coin_wallets(user_id,balance_coins,updated_at) values(v_recipient,v_creator,now())
 on conflict(user_id) do update set balance_coins=public.tu_coin_wallets.balance_coins+excluded.balance_coins,updated_at=now()
 returning balance_coins into v_recipient_balance;
 insert into public.tu_coin_gift_events(sender_id,recipient_id,target_type,target_id,gift_id,gross_coins,creator_coins,platform_fee_coins,idempotency_key)
 values(p_sender_id,v_recipient,v_kind,p_target_id,p_gift_id,v_gross,v_creator,v_fee,p_idempotency_key) returning id into v_event;
 insert into public.tu_coin_ledger(user_id,reference,idempotency_key,entry_type,coins_delta,reason,metadata) values
 (p_sender_id,'gift:'||v_event::text||':sender',p_idempotency_key||':sender','GIFT_SENT',-v_gross,'Sent a creator gift',jsonb_build_object('gift_event_id',v_event,'gift_id',p_gift_id,'target_type',v_kind,'target_id',p_target_id)),
 (v_recipient,'gift:'||v_event::text||':creator',p_idempotency_key||':creator','GIFT_RECEIVED',v_creator,'Received a creator gift',jsonb_build_object('gift_event_id',v_event,'gift_id',p_gift_id,'target_type',v_kind,'target_id',p_target_id)),
 (null,'gift:'||v_event::text||':platform',p_idempotency_key||':platform','PLATFORM_FEE',v_fee,'Talent Unbound gift platform fee',jsonb_build_object('gift_event_id',v_event,'gift_id',p_gift_id,'target_type',v_kind,'target_id',p_target_id));
 return jsonb_build_object('ok',true,'duplicate',false,'gift_event_id',v_event,'coins_charged',v_gross,'creator_coins',v_creator,'platform_fee_coins',v_fee,'balance_coins',v_sender_balance);
end; $function$;
revoke all on function public.tu_send_coin_gift(uuid,text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.tu_send_coin_gift(uuid,text,uuid,text,text) to service_role;