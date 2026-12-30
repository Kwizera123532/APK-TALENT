drop policy if exists tu_age_identity_owner_insert on public.tu_age_identity_verifications;
create policy tu_age_identity_owner_insert on public.tu_age_identity_verifications
  for insert to authenticated with check ((select auth.uid()) = user_id and identity_status in ('UNVERIFIED','PENDING'));
drop policy if exists tu_age_identity_owner_read on public.tu_age_identity_verifications;
create policy tu_age_identity_owner_read on public.tu_age_identity_verifications
  for select to authenticated using ((select auth.uid()) = user_id or public.tu_is_admin());
drop policy if exists tu_ai_support_owner_read on public.tu_ai_support_messages;
create policy tu_ai_support_owner_read on public.tu_ai_support_messages
  for select to authenticated using ((select auth.uid()) = user_id or public.tu_is_admin());
drop policy if exists tu_coin_ledger_owner_read on public.tu_coin_ledger;
create policy tu_coin_ledger_owner_read on public.tu_coin_ledger
  for select to authenticated using ((select auth.uid()) = user_id or public.tu_is_admin());
drop policy if exists tu_coin_wallets_owner_read on public.tu_coin_wallets;
create policy tu_coin_wallets_owner_read on public.tu_coin_wallets
  for select to authenticated using ((select auth.uid()) = user_id or public.tu_is_admin());
drop policy if exists tu_support_messages_ticket_read on public.tu_human_support_messages;
create policy tu_support_messages_ticket_read on public.tu_human_support_messages
  for select to authenticated using (
    exists (select 1 from public.tu_human_support_tickets t
      where t.id = ticket_id and (t.user_id = (select auth.uid()) or public.tu_is_moderator()))
  );
drop policy if exists tu_support_tickets_owner_read on public.tu_human_support_tickets;
create policy tu_support_tickets_owner_read on public.tu_human_support_tickets
  for select to authenticated using ((select auth.uid()) = user_id or public.tu_is_moderator());
drop policy if exists tu_live_sessions_read on public.tu_live_sessions;
create policy tu_live_sessions_read on public.tu_live_sessions
  for select to authenticated using (status = 'LIVE' or (select auth.uid()) = host_id or public.tu_is_moderator());
drop policy if exists tu_partner_applications_owner_read on public.tu_partner_applications;
create policy tu_partner_applications_owner_read on public.tu_partner_applications
  for select to authenticated using ((select auth.uid()) = user_id or public.tu_is_admin());
drop policy if exists tu_payout_requests_read_own_or_admin on public.tu_payout_requests;
create policy tu_payout_requests_read_own_or_admin on public.tu_payout_requests
  for select to authenticated using ((select auth.uid()) = user_id or public.tu_is_admin());
drop policy if exists tu_qualification_periods_owner_read on public.tu_qualification_periods;
create policy tu_qualification_periods_owner_read on public.tu_qualification_periods
  for select to authenticated using ((select auth.uid()) = user_id or public.tu_is_admin());
drop policy if exists tu_qualified_view_events_owner_read on public.tu_qualified_view_events;
create policy tu_qualified_view_events_owner_read on public.tu_qualified_view_events
  for select to authenticated using ((select auth.uid()) = creator_id or public.tu_is_admin());
drop policy if exists tu_support_agents_authenticated_read on public.tu_support_agents;
create policy tu_support_agents_authenticated_read on public.tu_support_agents
  for select to authenticated using ((select auth.uid()) is not null);