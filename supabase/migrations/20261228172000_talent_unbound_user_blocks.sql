-- User blocks are private to the blocker and stored server-side.
create table if not exists public.tu_user_blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index if not exists tu_user_blocks_blocked_idx on public.tu_user_blocks(blocked_id);

alter table public.tu_user_blocks enable row level security;
revoke all on public.tu_user_blocks from anon, authenticated;
grant select, insert, delete on public.tu_user_blocks to authenticated;

drop policy if exists "tu_user_blocks_read_own" on public.tu_user_blocks;
create policy "tu_user_blocks_read_own" on public.tu_user_blocks
for select to authenticated using (auth.uid() = blocker_id);
drop policy if exists "tu_user_blocks_insert_own" on public.tu_user_blocks;
create policy "tu_user_blocks_insert_own" on public.tu_user_blocks
for insert to authenticated with check (auth.uid() = blocker_id and blocker_id <> blocked_id);
drop policy if exists "tu_user_blocks_delete_own" on public.tu_user_blocks;
create policy "tu_user_blocks_delete_own" on public.tu_user_blocks
for delete to authenticated using (auth.uid() = blocker_id);
