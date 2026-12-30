-- =============================================================================
-- TALENT UNBOUND — Migration 007: Private Cloudflare R2 Video Storage & tu_posts
-- Dedicated Project: zrrswraouvjceoacrkhw
--
-- ARCHITECTURE:
-- - Private Cloudflare R2 bucket (`talent-unbound-videos`) ONLY.
-- - No public bucket access and NO R2_PUBLIC_BASE_URL required.
-- - All uploads, HEAD verification, and short-lived playback URLs go exclusively
--   through the `tu-r2-media` Supabase Edge Function.
-- - Additive & idempotent: safe to run whether `public.tu_posts` already exists
--   or is being provisioned fresh.
-- =============================================================================

create table if not exists public.tu_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  author_name text not null default 'Creator',
  author_handle text not null default '@creator',
  author_avatar text,
  caption text not null default '',
  hashtags text[] not null default '{}'::text[],
  sound_title text,
  media_type text not null default 'VIDEO' check (media_type in ('VIDEO', 'PHOTO', 'TEXT')),
  media_storage_provider text not null default 'cloudflare-r2-private',
  media_key text,
  thumbnail_key text,
  media_verified boolean not null default false,
  media_size_bytes bigint,
  media_duration_seconds numeric(8,2),
  media_content_type text,
  category text not null default 'Creator',
  visibility text not null default 'public' check (visibility in ('public', 'followers', 'private')),
  allow_comments boolean not null default true,
  allow_downloads boolean not null default true,
  likes_count integer not null default 0,
  comments_count integer not null default 0,
  views_count integer not null default 0,
  shares_count integer not null default 0,
  boosted boolean not null default false,
  sponsored boolean not null default false,
  monetized_ad boolean not null default false,
  removed_by_moderation boolean not null default false,
  removal_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Ensure private R2 columns exist even if tu_posts was already created earlier
alter table public.tu_posts
  add column if not exists media_storage_provider text not null default 'cloudflare-r2-private',
  add column if not exists media_key text,
  add column if not exists thumbnail_key text,
  add column if not exists media_verified boolean not null default false,
  add column if not exists media_size_bytes bigint,
  add column if not exists media_duration_seconds numeric(8,2),
  add column if not exists media_content_type text,
  add column if not exists removed_by_moderation boolean not null default false,
  add column if not exists removal_reason text;

-- Enforce 100 MB (104,857,600 bytes) and 180s video limits at the database boundary
alter table public.tu_posts
  drop constraint if exists tu_posts_media_size_limit;
alter table public.tu_posts
  add constraint tu_posts_media_size_limit
  check (media_size_bytes is null or (media_size_bytes > 0 and media_size_bytes <= 104857600));

alter table public.tu_posts
  drop constraint if exists tu_posts_media_duration_limit;
alter table public.tu_posts
  add constraint tu_posts_media_duration_limit
  check (media_duration_seconds is null or (media_duration_seconds > 0 and media_duration_seconds <= 180));

alter table public.tu_posts
  drop constraint if exists tu_posts_private_media_key_safe;
alter table public.tu_posts
  add constraint tu_posts_private_media_key_safe
  check (
    media_key is null
    or (
      media_key ~ '^videos/[a-zA-Z0-9-]+/[a-zA-Z0-9._-]+$'
      and media_key !~ '\.\.'
    )
  );

alter table public.tu_posts
  drop constraint if exists tu_posts_private_thumbnail_key_safe;
alter table public.tu_posts
  add constraint tu_posts_private_thumbnail_key_safe
  check (
    thumbnail_key is null
    or (
      thumbnail_key ~ '^thumbnails/[a-zA-Z0-9-]+/[a-zA-Z0-9._-]+$'
      and thumbnail_key !~ '\.\.'
    )
  );

create index if not exists idx_tu_posts_public_feed
  on public.tu_posts (visibility, removed_by_moderation, created_at desc);

create index if not exists idx_tu_posts_author_created
  on public.tu_posts (author_id, created_at desc);

create index if not exists idx_tu_posts_media_key
  on public.tu_posts (media_key)
  where media_key is not null;

alter table public.tu_posts enable row level security;

revoke insert, update, delete on table public.tu_posts from anon;

-- Public feed reads only public, unmoderated posts; owners and moderators can see their own / moderated posts.
drop policy if exists "tu_posts_select_visible" on public.tu_posts;
create policy "tu_posts_select_visible"
  on public.tu_posts for select
  to anon, authenticated
  using (
    (visibility = 'public' and removed_by_moderation = false)
    or auth.uid() = author_id
    or public.tu_is_moderator()
  );

-- Owners can insert their own posts (server Edge Function sets media_verified = true via service_role).
drop policy if exists "tu_posts_owner_insert" on public.tu_posts;
create policy "tu_posts_owner_insert"
  on public.tu_posts for insert
  to authenticated
  with check (
    auth.uid() = author_id
    and media_verified = false
    and removed_by_moderation = false
  );

drop policy if exists "tu_posts_owner_update" on public.tu_posts;
create policy "tu_posts_owner_update"
  on public.tu_posts for update
  to authenticated
  using (auth.uid() = author_id)
  with check (auth.uid() = author_id);

drop policy if exists "tu_posts_owner_or_mod_delete" on public.tu_posts;
create policy "tu_posts_owner_or_mod_delete"
  on public.tu_posts for delete
  to authenticated
  using (auth.uid() = author_id or public.tu_is_moderator());
