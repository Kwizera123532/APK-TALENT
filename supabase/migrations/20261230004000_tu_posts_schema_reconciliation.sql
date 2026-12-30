-- =============================================================================
-- TALENT UNBOUND — Migration: Reconcile tu_posts moderation columns
-- Dedicated Project: zrrswraouvjceoacrkhw
--
-- Fixes live HTTP 400: "column tu_posts.removed_by_moderation does not exist"
-- Safely aligns `removed_by_moderation` (boolean) and `moderation_status` (text)
-- and keeps them automatically synchronized on every INSERT / UPDATE.
-- =============================================================================

alter table public.tu_posts
  add column if not exists removed_by_moderation boolean not null default false,
  add column if not exists moderation_status text not null default 'ACTIVE',
  add column if not exists moderation_reason text,
  add column if not exists removal_reason text,
  add column if not exists media_storage_provider text not null default 'cloudflare-r2-private',
  add column if not exists media_key text,
  add column if not exists thumbnail_key text,
  add column if not exists media_verified boolean not null default false,
  add column if not exists media_size_bytes bigint,
  add column if not exists media_duration_seconds numeric(8,2),
  add column if not exists media_content_type text;

-- Backfill removed_by_moderation from existing moderation_status rows
update public.tu_posts
set removed_by_moderation = (upper(coalesce(moderation_status, 'ACTIVE')) in ('HIDDEN', 'REMOVED'))
where removed_by_moderation is distinct from (upper(coalesce(moderation_status, 'ACTIVE')) in ('HIDDEN', 'REMOVED'));

-- Backfill moderation_status from removed_by_moderation when status was left default
update public.tu_posts
set moderation_status = 'REMOVED'
where removed_by_moderation = true
  and upper(coalesce(moderation_status, 'ACTIVE')) = 'ACTIVE';

-- Keep both columns synchronized going forward
create or replace function public.tu_sync_post_moderation_columns()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' then
    if new.moderation_status is distinct from old.moderation_status then
      new.removed_by_moderation := upper(coalesce(new.moderation_status, 'ACTIVE')) in ('HIDDEN', 'REMOVED');
    elsif new.removed_by_moderation is distinct from old.removed_by_moderation then
      if new.removed_by_moderation = true then
        new.moderation_status := coalesce(nullif(upper(new.moderation_status), 'ACTIVE'), 'REMOVED');
      else
        new.moderation_status := 'ACTIVE';
      end if;
    end if;
  else
    if upper(coalesce(new.moderation_status, 'ACTIVE')) in ('HIDDEN', 'REMOVED') then
      new.removed_by_moderation := true;
    elsif new.removed_by_moderation = true then
      new.moderation_status := 'REMOVED';
    else
      new.removed_by_moderation := false;
      new.moderation_status := 'ACTIVE';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_tu_sync_post_moderation_columns on public.tu_posts;
create trigger trg_tu_sync_post_moderation_columns
  before insert or update on public.tu_posts
  for each row
  execute function public.tu_sync_post_moderation_columns();

create index if not exists idx_tu_posts_public_feed_active
  on public.tu_posts (visibility, removed_by_moderation, created_at desc);

create index if not exists idx_tu_posts_moderation_status_active
  on public.tu_posts (moderation_status, created_at desc);

-- The Data API requires table privileges in addition to RLS policies.
-- Public visitors receive SELECT only; RLS below restricts them to public,
-- active, non-moderated posts. Authenticated users receive CRUD privileges,
-- still constrained by the existing owner/follower RLS policies.
grant usage on schema public to anon, authenticated;
grant select on table public.tu_posts to anon;
grant select, insert, update, delete on table public.tu_posts to authenticated;

drop policy if exists tu_posts_anon_read_public_active on public.tu_posts;
create policy tu_posts_anon_read_public_active
  on public.tu_posts
  for select
  to anon
  using (
    visibility = 'public'
    and removed_by_moderation = false
    and upper(coalesce(moderation_status, 'ACTIVE')) = 'ACTIVE'
  );

-- Refresh PostgREST's schema/privilege cache after the additive migration.
notify pgrst, 'reload schema';
