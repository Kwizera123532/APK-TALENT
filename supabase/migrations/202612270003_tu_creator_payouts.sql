-- Server-authoritative creator earnings and payout holds for Talent Unbound only.
create table if not exists public.tu_creator_balances (
  user_id uuid primary key references auth.users(id) on delete cascade,
  available_cents bigint not null default 0 check (available_cents >= 0),
  pending_cents bigint not null default 0 check (pending_cents >= 0),
  lifetime_earned_cents bigint not null default 0 check (lifetime_earned_cents >= 0),
  updated_at timestamptz not null default now()
);

alter table public.tu_creator_payout_requests
  add column if not exists recipient_reference text,
  add column if not exists paypal_payout_batch_id text,
  add column if not exists updated_at timestamptz not null default now();

alter table public.tu_creator_balances enable row level security;
drop policy if exists tu_creator_balances_select_own on public.tu_creator_balances;
create policy tu_creator_balances_select_own on public.tu_creator_balances
  for select to authenticated using (auth.uid() = user_id);
revoke insert, update, delete on public.tu_creator_balances from anon, authenticated;
grant select on public.tu_creator_balances to authenticated;

create or replace function public.tu_request_creator_payout(
  p_creator_user_id uuid,
  p_gross_amount_cents bigint,
  p_payout_method text,
  p_recipient_reference text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  b public.tu_creator_balances%rowtype;
  fee bigint;
  net bigint;
  payout_id uuid;
begin
  if p_gross_amount_cents < 100 or p_gross_amount_cents > 100000000 then
    raise exception 'invalid_payout_amount';
  end if;
  if p_payout_method not in ('PAYPAL','MOBILE_MONEY') then
    raise exception 'invalid_payout_method';
  end if;
  if length(trim(p_recipient_reference)) < 5 or length(p_recipient_reference) > 254 then
    raise exception 'invalid_recipient_reference';
  end if;
  select * into b from public.tu_creator_balances
    where user_id = p_creator_user_id for update;
  if not found or b.available_cents < p_gross_amount_cents then
    raise exception 'insufficient_available_earnings';
  end if;
  fee := round(p_gross_amount_cents * 0.15);
  net := p_gross_amount_cents - fee;
  update public.tu_creator_balances
    set available_cents = available_cents - p_gross_amount_cents,
        pending_cents = pending_cents + net,
        updated_at = now()
    where user_id = p_creator_user_id;
  insert into public.tu_creator_payout_requests(
    creator_user_id, gross_amount_cents, platform_fee_cents, creator_net_cents,
    fee_rate, payout_method, recipient_reference, status
  ) values (
    p_creator_user_id, p_gross_amount_cents, fee, net, 0.1500,
    p_payout_method, trim(p_recipient_reference), 'PENDING_OWNER_APPROVAL'
  ) returning id into payout_id;
  return payout_id;
end; $$;

revoke all on function public.tu_request_creator_payout(uuid,bigint,text,text) from public, anon, authenticated;
grant execute on function public.tu_request_creator_payout(uuid,bigint,text,text) to service_role;

create or replace function public.tu_reject_creator_payout(p_payout_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare p public.tu_creator_payout_requests%rowtype;
begin
  select * into p from public.tu_creator_payout_requests where id = p_payout_id for update;
  if not found then raise exception 'payout_not_found'; end if;
  if p.status <> 'PENDING_OWNER_APPROVAL' then raise exception 'payout_not_pending'; end if;
  update public.tu_creator_payout_requests set status = 'REJECTED', reviewed_at = now(), updated_at = now()
    where id = p.id;
  update public.tu_creator_balances
    set available_cents = available_cents + p.gross_amount_cents,
        pending_cents = greatest(0, pending_cents - p.creator_net_cents),
        updated_at = now()
    where user_id = p.creator_user_id;
end; $$;
revoke all on function public.tu_reject_creator_payout(uuid) from public, anon, authenticated;
grant execute on function public.tu_reject_creator_payout(uuid) to service_role;
