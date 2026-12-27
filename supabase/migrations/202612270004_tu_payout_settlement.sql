-- Owner-controlled payout settlement helpers. All calls are server-role only.
create or replace function public.tu_complete_creator_payout(p_payout_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare p public.tu_creator_payout_requests%rowtype;
begin
  select * into p from public.tu_creator_payout_requests where id = p_payout_id for update;
  if not found then raise exception 'payout_not_found'; end if;
  if p.status = 'PAID' then return; end if;
  if p.status not in ('PROCESSING','APPROVED') then raise exception 'payout_not_settleable'; end if;
  update public.tu_creator_payout_requests set status = 'PAID', updated_at = now()
    where id = p.id;
  update public.tu_creator_balances
    set pending_cents = greatest(0, pending_cents - p.creator_net_cents),
        updated_at = now()
    where user_id = p.creator_user_id;
end; $$;
revoke all on function public.tu_complete_creator_payout(uuid) from public, anon, authenticated;
grant execute on function public.tu_complete_creator_payout(uuid) to service_role;

create or replace function public.tu_fail_creator_payout(p_payout_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare p public.tu_creator_payout_requests%rowtype;
begin
  select * into p from public.tu_creator_payout_requests where id = p_payout_id for update;
  if not found then raise exception 'payout_not_found'; end if;
  if p.status = 'FAILED' then return; end if;
  if p.status not in ('PROCESSING','PENDING_OWNER_APPROVAL') then raise exception 'payout_not_fail-able'; end if;
  update public.tu_creator_payout_requests set status = 'FAILED', updated_at = now()
    where id = p.id;
  update public.tu_creator_balances
    set available_cents = available_cents + p.gross_amount_cents,
        pending_cents = greatest(0, pending_cents - p.creator_net_cents),
        updated_at = now()
    where user_id = p.creator_user_id;
end; $$;
revoke all on function public.tu_fail_creator_payout(uuid) from public, anon, authenticated;
grant execute on function public.tu_fail_creator_payout(uuid) to service_role;
