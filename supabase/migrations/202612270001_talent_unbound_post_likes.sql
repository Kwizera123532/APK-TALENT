-- Durable likes for Talent Unbound posts.
-- Isolated from GRSEI tables and safe to apply after 202612260001_talent_unbound_foundation.sql.

create table if not exists public.tu_post_likes (
  post_id uuid not null references public.tu_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create index if not exists tu_post_likes_user_created_idx
  on public.tu_post_likes (user_id, created_at desc);

alter table public.tu_post_likes enable row level security;

drop policy if exists "tu_post_likes_read_public_posts" on public.tu_post_likes;
create policy "tu_post_likes_read_public_posts" on public.tu_post_likes
  for select using (
    exists (
      select 1 from public.tu_posts p
      where p.id = post_id and p.visibility = 'public'
    )
  );

drop policy if exists "tu_post_likes_insert_own_public_posts" on public.tu_post_likes;
create policy "tu_post_likes_insert_own_public_posts" on public.tu_post_likes
  for insert to authenticated with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.tu_posts p
      where p.id = post_id and p.visibility = 'public'
    )
  );

drop policy if exists "tu_post_likes_delete_own" on public.tu_post_likes;
create policy "tu_post_likes_delete_own" on public.tu_post_likes
  for delete to authenticated using (user_id = auth.uid());

create or replace function public.tu_toggle_post_like(p_post_id uuid)
returns boolean
language plpgsql
security invoker
set search_path = public
as $$
declare
  removed_post_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if not exists (
    select 1 from public.tu_posts p
    where p.id = p_post_id and p.visibility = 'public'
  ) then
    raise exception 'Post is not available for liking';
  end if;

  delete from public.tu_post_likes
  where post_id = p_post_id and user_id = auth.uid()
  returning post_id into removed_post_id;

  if removed_post_id is not null then
    return false;
  end if;

  insert into public.tu_post_likes (post_id, user_id)
  values (p_post_id, auth.uid())
  on conflict (post_id, user_id) do nothing;

  return true;
end;
$$;

revoke all on function public.tu_toggle_post_like(uuid) from public;
grant execute on function public.tu_toggle_post_like(uuid) to authenticated;
