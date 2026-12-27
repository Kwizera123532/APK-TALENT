-- Durable likes for Talent Unbound. Isolated from all GRSEI tables.
create table if not exists public.tu_post_likes (
  post_id uuid not null references public.tu_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index if not exists tu_post_likes_user_idx on public.tu_post_likes(user_id, created_at desc);
alter table public.tu_post_likes enable row level security;

drop policy if exists "tu_post_likes_public_count_read" on public.tu_post_likes;
create policy "tu_post_likes_public_count_read" on public.tu_post_likes
  for select using (exists (
    select 1 from public.tu_posts p
    where p.id = post_id and p.visibility = 'public'
  ) or user_id = auth.uid());

drop policy if exists "tu_post_likes_owner_insert" on public.tu_post_likes;
create policy "tu_post_likes_owner_insert" on public.tu_post_likes
  for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "tu_post_likes_owner_delete" on public.tu_post_likes;
create policy "tu_post_likes_owner_delete" on public.tu_post_likes
  for delete to authenticated using (user_id = auth.uid());

-- Atomic toggle prevents duplicate likes when users tap rapidly or retry requests.
create or replace function public.tu_toggle_post_like(p_post_id uuid)
returns boolean
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_liked boolean;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;
  if not exists (
    select 1 from public.tu_posts
    where id = p_post_id and visibility = 'public'
  ) then
    raise exception 'Post not found or not available';
  end if;

  delete from public.tu_post_likes
  where post_id = p_post_id and user_id = v_user_id;

  if found then
    v_liked := false;
  else
    insert into public.tu_post_likes(post_id, user_id)
    values (p_post_id, v_user_id)
    on conflict do nothing;
    v_liked := true;
  end if;
  return v_liked;
end;
$$;

grant execute on function public.tu_toggle_post_like(uuid) to authenticated;
