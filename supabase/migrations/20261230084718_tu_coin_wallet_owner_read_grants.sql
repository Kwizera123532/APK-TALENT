revoke all on table public.tu_coin_wallets, public.tu_coin_ledger from anon;
revoke insert, update, delete, truncate, references, trigger on table public.tu_coin_wallets, public.tu_coin_ledger from authenticated;
grant select on table public.tu_coin_wallets, public.tu_coin_ledger to authenticated;