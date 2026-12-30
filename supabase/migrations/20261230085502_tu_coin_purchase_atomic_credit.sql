create or replace function public.tu_credit_coins_atomic(
 p_user_id uuid,
 p_coins bigint,
 p_usd_cents bigint,
 p_idempotency_key text,
 p_provider_ref text,
 p_reason text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
 v_existing public.tu_coin_ledger%rowtype;
 v_balance bigint;
begin
 if p_user_id is null or p_coins is null or p_coins < 1
    or p_usd_cents is null or p_usd_cents < 1
    or p_idempotency_key is null or length(p_idempotency_key) < 12 or length(p_idempotency_key) > 160
    or p_provider_ref is null or length(p_provider_ref) < 5 or length(p_provider_ref) > 200
    or p_reason is null or length(p_reason) < 3 or length(p_reason) > 240 then
   raise exception 'Invalid verified coin purchase metadata' using errcode='22023';
 end if;

 perform pg_advisory_xact_lock(hashtextextended(p_user_id::text,0));
 select * into v_existing from public.tu_coin_ledger where idempotency_key=p_idempotency_key;
 if found then
   if v_existing.user_id <> p_user_id or v_existing.entry_type <> 'PURCHASE' then
     raise exception 'Coin purchase idempotency key already belongs to another transaction' using errcode='22023';
   end if;
   select coalesce(balance_coins,0) into v_balance from public.tu_coin_wallets where user_id=p_user_id;
   return jsonb_build_object('ok',true,'duplicate',true,'new_coins_balance',coalesce(v_balance,0),'coins_credited',0);
 end if;

 if exists(select 1 from public.tu_coin_ledger where reference=p_provider_ref) then
   raise exception 'PayPal capture reference has already been processed' using errcode='23505';
 end if;

 insert into public.tu_coin_ledger(
   user_id,reference,idempotency_key,entry_type,coins_delta,reason,metadata
 ) values(
   p_user_id,p_provider_ref,p_idempotency_key,'PURCHASE',p_coins,p_reason,
   jsonb_build_object('provider','paypal','provider_reference',p_provider_ref,'amount_minor',p_usd_cents,'currency','USD','withdrawable_usd_credit',false)
 );

 insert into public.tu_coin_wallets(user_id,balance_coins,updated_at)
 values(p_user_id,p_coins,now())
 on conflict(user_id) do update
   set balance_coins=public.tu_coin_wallets.balance_coins+excluded.balance_coins,
       updated_at=now()
 returning balance_coins into v_balance;

 return jsonb_build_object('ok',true,'duplicate',false,'new_coins_balance',v_balance,'coins_credited',p_coins);
end;
$function$;

create or replace function public.tu_credit_paypal_coin_purchase(
 p_user_id uuid,p_order_id text,p_capture_id text,p_amount_minor bigint,p_pack_id text,p_coins bigint
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
begin
 if p_order_id is null or length(p_order_id)<8
    or p_capture_id is null or length(p_capture_id)<5
    or p_pack_id not in ('pack_100','pack_500','pack_1000','pack_2500','pack_5000') then
   raise exception 'Invalid PayPal coin purchase metadata' using errcode='22023';
 end if;
 return public.tu_credit_coins_atomic(
   p_user_id,p_coins,p_amount_minor,'paypal_order:'||p_order_id,
   'paypal_capture:'||p_capture_id,'PayPal verified coin purchase ('||p_pack_id||')'
 );
end;
$function$;

revoke all on function public.tu_credit_coins_atomic(uuid,bigint,bigint,text,text,text) from public,anon,authenticated;
grant execute on function public.tu_credit_coins_atomic(uuid,bigint,bigint,text,text,text) to service_role;
revoke all on function public.tu_credit_paypal_coin_purchase(uuid,text,text,bigint,text,bigint) from public,anon,authenticated;
grant execute on function public.tu_credit_paypal_coin_purchase(uuid,text,text,bigint,text,bigint) to service_role;