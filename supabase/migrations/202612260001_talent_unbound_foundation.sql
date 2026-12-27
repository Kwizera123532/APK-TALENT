-- Talent Unbound foundation schema.
-- Safe to apply alongside GRSEI: every application table is prefixed tu_.
-- Run in Supabase SQL Editor after reviewing. This does not modify GRSEI tables.

create extension if not exists pgcrypto;

create table if not exists public.tu_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  handle text not null unique,
  display_name text not null,
  bio text not null default '',
  avatar_url text,
  visibility text not null default 'public' check (visibility in ('public','private')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tu_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  caption text not null default '',
  media_type text not null check (media_type in ('VIDEO','IMAGE','TEXT')),
  media_path text,
  category text not null default 'General',
  visibility text not null default 'public' check (visibility in ('public','followers','private')),
  allow_comments boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists tu_posts_author_created_idx
  on public.tu_posts (author_id, created_at desc);
create index if not exists tu_posts_feed_idx
  on public.tu_posts (created_at desc)
  where visibility = 'public';

create table if not exists public.tu_follows (
  follower_id uuid not null references auth.users(id) on delete cascade,
  followed_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followed_id),
  check (follower_id <> followed_id)
);

create table if not exists public.tu_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.tu_posts(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);

alter table public.tu_profiles enable row level security;
alter table public.tu_posts enable row level security;
alter table public.tu_follows enable row level security;
alter table public.tu_comments enable row level security;

-- Profiles: public profiles are discoverable; owners can manage their own profile.
drop policy if exists "tu_profiles_public_read" on public.tu_profiles;
create policy "tu_profiles_public_read" on public.tu_profiles
  for select using (visibility = 'public' or id = auth.uid());
drop policy if exists "tu_profiles_owner_insert" on public.tu_profiles;
create policy "tu_profiles_owner_insert" on public.tu_profiles
  for insert with check (id = auth.uid());
drop policy if exists "tu_profiles_owner_update" on public.tu_profiles;
create policy "tu_profiles_owner_update" on public.tu_profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

-- Posts: public feed is readable; only the author can create/change/delete a post.
drop policy if exists "tu_posts_read_visible" on public.tu_posts;
create policy "tu_posts_read_visible" on public.tu_posts
  for select using (
    visibility = 'public'
    or author_id = auth.uid()
    or (visibility = 'followers' and exists (
      select 1 from public.tu_follows f
      where f.follower_id = auth.uid() and f.followed_id = author_id
    ))
  );
drop policy if exists "tu_posts_author_insert" on public.tu_posts;
create policy "tu_posts_author_insert" on public.tu_posts
  for insert with check (author_id = auth.uid());
drop policy if exists "tu_posts_author_update" on public.tu_posts;
create policy "tu_posts_author_update" on public.tu_posts
  for update using (author_id = auth.uid()) with check (author_id = auth.uid());
drop policy if exists "tu_posts_author_delete" on public.tu_posts;
create policy "tu_posts_author_delete" on public.tu_posts
  for delete using (author_id = auth.uid());

-- Follow relationships are visible to signed-in users; users manage only their own follows.
drop policy if exists "tu_follows_authenticated_read" on public.tu_follows;
create policy "tu_follows_authenticated_read" on public.tu_follows
  for select to authenticated using (true);
drop policy if exists "tu_follows_owner_insert" on public.tu_follows;
create policy "tu_follows_owner_insert" on public.tu_follows
  for insert to authenticated with check (follower_id = auth.uid());
drop policy if exists "tu_follows_owner_delete" on public.tu_follows;
create policy "tu_follows_owner_delete" on public.tu_follows
  for delete to authenticated using (follower_id = auth.uid());

-- Comments: visible when the parent post is visible; authors manage their own comments.
drop policy if exists "tu_comments_read_visible_posts" on public.tu_comments;
create policy "tu_comments_read_visible_posts" on public.tu_comments
  for select using (exists (
    select 1 from public.tu_posts p
    where p.id = post_id and (
      p.visibility = 'public' or p.author_id = auth.uid()
      or (p.visibility = 'followers' and exists (
        select 1 from public.tu_follows f
        where f.follower_id = auth.uid() and f.followed_id = p.author_id
      ))
    )
  ));
drop policy if exists "tu_comments_author_insert" on public.tu_comments;
create policy "tu_comments_author_insert" on public.tu_comments
  for insert to authenticated with check (
    author_id = auth.uid()
    and exists (select 1 from public.tu_posts p where p.id = post_id and p.allow_comments)
  );
drop policy if exists "tu_comments_author_delete" on public.tu_comments;
create policy "tu_comments_author_delete" on public.tu_comments
  for delete to authenticated using (author_id = auth.uid());

-- Private media bucket dedicated to Talent Unbound. Paths must begin with the owner's UUID.
insert into storage.buckets (id, name, public)
values ('tu-media', 'tu-media', false)
on conflict (id) do nothing;

drop policy if exists "tu_media_owner_read" on storage.objects;
create policy "tu_media_owner_read" on storage.objects
  for select to authenticated using (
    bucket_id = 'tu-media' and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Public post media can be viewed by guests and signed-in viewers; private/follower
-- media remains owner-only until a dedicated follower authorization endpoint exists.
drop policy if exists "tu_media_public_post_read" on storage.objects;
create policy "tu_media_public_post_read" on storage.objects
  for select to anon, authenticated using (
    bucket_id = 'tu-media' and exists (
      select 1 from public.tu_posts p
      where p.media_path = storage.objects.name and p.visibility = 'public'
    )
  );
drop policy if exists "tu_media_owner_insert" on storage.objects;
create policy "tu_media_owner_insert" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'tu-media' and (storage.foldername(name))[1] = auth.uid()::text
  );
drop policy if exists "tu_media_owner_update" on storage.objects;
create policy "tu_media_owner_update" on storage.objects
  for update to authenticated using (
    bucket_id = 'tu-media' and (storage.foldername(name))[1] = auth.uid()::text
  ) with check (
    bucket_id = 'tu-media' and (storage.foldername(name))[1] = auth.uid()::text
  );
drop policy if exists "tu_media_owner_delete" on storage.objects;
create policy "tu_media_owner_delete" on storage.objects
  for delete to authenticated using (
    bucket_id = 'tu-media' and (storage.foldername(name))[1] = auth.uid()::text
  );
