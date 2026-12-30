-- TALENT UNBOUND — secure Google AdMob rewarded-coin ledger credit.
-- Only a verified AdMob SSV callback may execute the credit RPC.

alter table public.tu_coin_ledger
  drop constraint if exists tu_coin_ledger_entry_type_check;

alter table public.tu_coin_ledger
  add constraint tu_coin_ledger_entry_type_check
  check (entry_type in ('PURCHASE', 'GIFT_SENT', 'GIFT_RECEIVED', 'REFUND', 'ADJUSTMENT', 'AD_REWARD'));

create or replace function public.tu_credit_admob_reward(
  p_user_id uuid,
  p_transaction_id text,
  p_reward_coins bigint,
  p_ad_unit text,
  p_reward_timestamp text
)
returns table (credited boolean, balance_coins bigint)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_inserted_id uuid;
  v_balance bigint;
  v_reference text;
begin
  if p_user_id is null
     or p_transaction_id is null
     or char_length(p_transaction_id) < 8
     or char_length(p_transaction_id) > 128
     or p_reward_coins is null
     or p_reward_coins < 1
     or p_reward_coins > 10000
     or p_ad_unit is null
     or char_length(p_ad_unit) > 64 then
    raise exception 'Invalid AdMob reward payload';
  end if;

  v_reference := 'admob:' || p_transaction_id;

  insert into public.tu_coin_ledger (
    user_id, reference, idempotency_key, entry_type, coins_delta, reason, metadata
  ) values (
    p_user_id,
    v_reference,
    v_reference,
    'AD_REWARD',
    p_reward_coins,
    'Completed Google AdMob rewarded video',
    jsonb_build_object(
      'provider', 'google_admob',
      'transaction_id', p_transaction_id,
      'ad_unit', p_ad_unit,
      'reward_timestamp', p_reward_timestamp
    )
  )
  on conflict (idempotency_key) do nothing
  returning id into v_inserted_id;

  if v_inserted_id is null then
    select coalesce(w.balance_coins, 0)
      into v_balance
      from public.tu_coin_wallets w
      where w.user_id = p_user_id;
    return query select false, coalesce(v_balance, 0);
    return;
  end if;

  insert into public.tu_coin_wallets (user_id, balance_coins, updated_at)
  values (p_user_id, p_reward_coins, now())
  on conflict (user_id)
  do update set
    balance_coins = public.tu_coin_wallets.balance_coins + excluded.balance_coins,
    updated_at = now()
  returning balance_coins into v_balance;

  return query select true, v_balance;
end;
$$;

revoke all on function public.tu_credit_admob_reward(uuid, text, bigint, text, text)
  from public, anon, authenticated;
grant execute on function public.tu_credit_admob_reward(uuid, text, bigint, text, text)
  to service_role;
