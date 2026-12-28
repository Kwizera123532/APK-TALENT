-- Talent Unbound isolated data layer.
-- Safe to apply alongside GRSEI: only creates tu_* objects and a dedicated storage bucket.
begin;

create table if not exists public.tu_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  handle text unique,
  display_name text not null default '',
  bio text not null default '',
  avatar_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.tu_create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.tu_profiles (user_id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''))
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists tu_auth_user_profile_created on auth.users;
create trigger tu_auth_user_profile_created
after insert on auth.users
for each row execute procedure public.tu_create_profile_for_new_user();

create table if not exists public.tu_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  caption text not null default '',
  media_path text not null,
  media_type text not null check (media_type in ('VIDEO','IMAGE')),
  visibility text not null default 'public' check (visibility in ('public','followers','private')),
  created_at timestamptz not null default now()
);
create index if not exists tu_posts_author_created_idx on public.tu_posts(author_id, created_at desc);

create table if not exists public.tu_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.tu_posts(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists tu_comments_post_created_idx on public.tu_comments(post_id, created_at);

create table if not exists public.tu_likes (
  post_id uuid not null references public.tu_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.tu_follows (
  follower_id uuid not null references auth.users(id) on delete cascade,
  followed_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followed_id),
  check (follower_id <> followed_id)
);

alter table public.tu_profiles enable row level security;
alter table public.tu_posts enable row level security;
alter table public.tu_comments enable row level security;
alter table public.tu_likes enable row level security;
alter table public.tu_follows enable row level security;

drop policy if exists "tu_profiles_read" on public.tu_profiles;
create policy "tu_profiles_read" on public.tu_profiles for select to authenticated using (true);
drop policy if exists "tu_profiles_insert_own" on public.tu_profiles;
create policy "tu_profiles_insert_own" on public.tu_profiles for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "tu_profiles_update_own" on public.tu_profiles;
create policy "tu_profiles_update_own" on public.tu_profiles for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "tu_posts_read_public_or_own" on public.tu_posts;
create policy "tu_posts_read_public_or_own" on public.tu_posts for select to authenticated using (visibility = 'public' or auth.uid() = author_id or (visibility = 'followers' and exists (select 1 from public.tu_follows f where f.follower_id = auth.uid() and f.followed_id = author_id)));
drop policy if exists "tu_posts_insert_own" on public.tu_posts;
create policy "tu_posts_insert_own" on public.tu_posts for insert to authenticated with check (auth.uid() = author_id);
drop policy if exists "tu_posts_update_own" on public.tu_posts;
create policy "tu_posts_update_own" on public.tu_posts for update to authenticated using (auth.uid() = author_id) with check (auth.uid() = author_id);
drop policy if exists "tu_posts_delete_own" on public.tu_posts;
create policy "tu_posts_delete_own" on public.tu_posts for delete to authenticated using (auth.uid() = author_id);

drop policy if exists "tu_comments_read" on public.tu_comments;
create policy "tu_comments_read" on public.tu_comments for select to authenticated using (exists (select 1 from public.tu_posts p where p.id = post_id and (p.visibility = 'public' or p.author_id = auth.uid() or (p.visibility = 'followers' and exists (select 1 from public.tu_follows f where f.follower_id = auth.uid() and f.followed_id = p.author_id)))));
drop policy if exists "tu_comments_insert_own" on public.tu_comments;
create policy "tu_comments_insert_own" on public.tu_comments for insert to authenticated with check (auth.uid() = author_id);
drop policy if exists "tu_comments_delete_own" on public.tu_comments;
create policy "tu_comments_delete_own" on public.tu_comments for delete to authenticated using (auth.uid() = author_id);

drop policy if exists "tu_likes_read" on public.tu_likes;
create policy "tu_likes_read" on public.tu_likes for select to authenticated using (true);
drop policy if exists "tu_likes_insert_own" on public.tu_likes;
create policy "tu_likes_insert_own" on public.tu_likes for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "tu_likes_delete_own" on public.tu_likes;
create policy "tu_likes_delete_own" on public.tu_likes for delete to authenticated using (auth.uid() = user_id);

drop policy if exists "tu_follows_read" on public.tu_follows;
create policy "tu_follows_read" on public.tu_follows for select to authenticated using (true);
drop policy if exists "tu_follows_insert_own" on public.tu_follows;
create policy "tu_follows_insert_own" on public.tu_follows for insert to authenticated with check (auth.uid() = follower_id);
drop policy if exists "tu_follows_delete_own" on public.tu_follows;
create policy "tu_follows_delete_own" on public.tu_follows for delete to authenticated using (auth.uid() = follower_id);

-- Create a dedicated private bucket; never reuse GRSEI's grsei-media bucket.
insert into storage.buckets (id, name, public)
values ('talent-unbound-media', 'talent-unbound-media', false)
on conflict (id) do nothing;

drop policy if exists "tu_media_read_own_folder" on storage.objects;
create policy "tu_media_read_own_folder" on storage.objects for select to authenticated
using (bucket_id = 'talent-unbound-media' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "tu_media_insert_own_folder" on storage.objects;
create policy "tu_media_insert_own_folder" on storage.objects for insert to authenticated
with check (bucket_id = 'talent-unbound-media' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "tu_media_update_own_folder" on storage.objects;
create policy "tu_media_update_own_folder" on storage.objects for update to authenticated
using (bucket_id = 'talent-unbound-media' and (storage.foldername(name))[1] = auth.uid()::text)
with check (bucket_id = 'talent-unbound-media' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "tu_media_delete_own_folder" on storage.objects;
create policy "tu_media_delete_own_folder" on storage.objects for delete to authenticated
using (bucket_id = 'talent-unbound-media' and (storage.foldername(name))[1] = auth.uid()::text);

commit;
