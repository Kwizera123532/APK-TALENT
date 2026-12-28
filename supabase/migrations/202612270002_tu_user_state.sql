-- Per-user Talent Unbound app data only. This table is isolated from GRSEI data.
create table if not exists public.tu_user_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.tu_user_state enable row level security;
drop policy if exists tu_user_state_select_own on public.tu_user_state;
create policy tu_user_state_select_own on public.tu_user_state
  for select to authenticated using (auth.uid() = user_id);
drop policy if exists tu_user_state_insert_own on public.tu_user_state;
create policy tu_user_state_insert_own on public.tu_user_state
  for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists tu_user_state_update_own on public.tu_user_state;
create policy tu_user_state_update_own on public.tu_user_state
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
revoke all on public.tu_user_state from anon;
grant select, insert, update on public.tu_user_state to authenticated;
