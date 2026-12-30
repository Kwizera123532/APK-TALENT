-- TALENT UNBOUND — allow users to read only their own verified Premium entitlement.
-- This is required for AdMob to suppress ads for active Premium accounts.
alter table public.tu_video_entitlements enable row level security;
grant select on table public.tu_video_entitlements to authenticated;

drop policy if exists tu_video_entitlements_owner_read on public.tu_video_entitlements;
create policy tu_video_entitlements_owner_read
  on public.tu_video_entitlements
  for select
  to authenticated
  using (user_id = auth.uid());

notify pgrst, 'reload schema';
