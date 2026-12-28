-- Talent Unbound stories, saved posts, and realtime publication.
-- Apply ONLY to the dedicated APK-TALENT Supabase project.
begin;

create table if not exists public.tu_stories (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null default '' check (char_length(body) <= 2200),
  media_path text,
  media_type text not null default 'TEXT' check (media_type in ('TEXT','IMAGE','VIDEO')),
  visibility text not null default 'public' check (visibility in ('public','followers','private')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  check (expires_at > created_at)
);
create index if not exists tu_stories_author_expiry_idx
  on public.tu_stories(author_id, expires_at desc);
create index if not exists tu_stories_expiry_idx
  on public.tu_stories(expires_at);

create table if not exists public.tu_saved_posts (
  user_id uuid not null references auth.users(id) on delete cascade,
  post_id uuid not null references public.tu_posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
create index if not exists tu_saved_posts_user_created_idx
  on public.tu_saved_posts(user_id, created_at desc);

alter table public.tu_stories enable row level security;
alter table public.tu_saved_posts enable row level security;

drop policy if exists "tu_stories_read_visible" on public.tu_stories;
create policy "tu_stories_read_visible"
on public.tu_stories
for select to authenticated
using (
  expires_at > now()
  and (
    visibility = 'public'
    or author_id = (select auth.uid())
    or (
      visibility = 'followers'
      and exists (
        select 1 from public.tu_follows f
        where f.follower_id = (select auth.uid())
          and f.followed_id = author_id
      )
    )
  )
);

drop policy if exists "tu_stories_insert_own" on public.tu_stories;
create policy "tu_stories_insert_own"
on public.tu_stories
for insert to authenticated
with check (author_id = (select auth.uid()));

drop policy if exists "tu_stories_update_own" on public.tu_stories;
create policy "tu_stories_update_own"
on public.tu_stories
for update to authenticated
using (author_id = (select auth.uid()))
with check (author_id = (select auth.uid()));

drop policy if exists "tu_stories_delete_own" on public.tu_stories;
create policy "tu_stories_delete_own"
on public.tu_stories
for delete to authenticated
using (author_id = (select auth.uid()));

drop policy if exists "tu_saved_posts_read_own" on public.tu_saved_posts;
create policy "tu_saved_posts_read_own"
on public.tu_saved_posts
for select to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "tu_saved_posts_insert_visible" on public.tu_saved_posts;
create policy "tu_saved_posts_insert_visible"
on public.tu_saved_posts
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.tu_posts p
    where p.id = post_id
      and (
        p.visibility = 'public'
        or p.author_id = (select auth.uid())
        or (
          p.visibility = 'followers'
          and exists (
            select 1 from public.tu_follows f
            where f.follower_id = (select auth.uid())
              and f.followed_id = p.author_id
          )
        )
      )
  )
);

drop policy if exists "tu_saved_posts_delete_own" on public.tu_saved_posts;
create policy "tu_saved_posts_delete_own"
on public.tu_saved_posts
for delete to authenticated
using (user_id = (select auth.uid()));

-- Enable row-level Realtime for social tables when the Supabase publication
-- exists. Financial tables are deliberately excluded.
do $$
declare
  table_name text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach table_name in array array[
      'tu_posts',
      'tu_comments',
      'tu_likes',
      'tu_messages',
      'tu_notifications',
      'tu_stories'
    ] loop
      if not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = table_name
      ) then
        execute format('alter publication supabase_realtime add table public.%I', table_name);
      end if;
    end loop;
  end if;
end;
$$;

commit;
