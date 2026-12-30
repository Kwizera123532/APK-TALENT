-- =============================================================================
-- TALENT UNBOUND — Reconcile post metadata required by the R2 publisher/feed
-- Dedicated Project: zrrswraouvjceoacrkhw
-- Additive only; preserves all existing post rows.
-- =============================================================================

alter table public.tu_posts
  add column if not exists author_name text not null default 'Creator',
  add column if not exists author_handle text not null default '@creator',
  add column if not exists author_avatar text,
  add column if not exists sound_title text,
  add column if not exists likes_count integer not null default 0,
  add column if not exists comments_count integer not null default 0,
  add column if not exists views_count integer not null default 0,
  add column if not exists shares_count integer not null default 0,
  add column if not exists updated_at timestamptz not null default now();

create index if not exists idx_tu_posts_author_created
  on public.tu_posts (author_id, created_at desc);

create index if not exists idx_tu_posts_public_active_created
  on public.tu_posts (visibility, moderation_status, created_at desc);

notify pgrst, 'reload schema';
