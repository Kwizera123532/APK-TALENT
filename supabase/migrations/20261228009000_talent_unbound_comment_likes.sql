-- Persist comment reactions with ownership and post-visibility checks.
-- Apply ONLY to the dedicated APK-TALENT Supabase project.
begin;

create table if not exists public.tu_comment_likes (
  comment_id uuid not null references public.tu_comments(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);

alter table public.tu_comment_likes enable row level security;

drop policy if exists "tu_comment_likes_read_visible" on public.tu_comment_likes;
create policy "tu_comment_likes_read_visible"
on public.tu_comment_likes
for select to authenticated
using (
  exists (
    select 1 from public.tu_comments c
    where c.id = comment_id
  )
);

drop policy if exists "tu_comment_likes_insert_own" on public.tu_comment_likes;
create policy "tu_comment_likes_insert_own"
on public.tu_comment_likes
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.tu_comments c
    where c.id = comment_id
  )
);

drop policy if exists "tu_comment_likes_delete_own" on public.tu_comment_likes;
create policy "tu_comment_likes_delete_own"
on public.tu_comment_likes
for delete to authenticated
using (user_id = (select auth.uid()));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'tu_comment_likes'
     ) then
    alter publication supabase_realtime add table public.tu_comment_likes;
  end if;
end;
$$;

commit;
