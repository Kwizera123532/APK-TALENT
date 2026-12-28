-- Add the creator-post metadata required by the Talent Unbound feed.
-- Apply ONLY to the dedicated APK-TALENT Supabase project.
begin;

alter table public.tu_posts
  add column if not exists category text not null default 'Talent',
  add column if not exists hashtags text[] not null default '{}',
  add column if not exists monetized_ad boolean not null default false,
  add column if not exists allow_comments boolean not null default true,
  add column if not exists allow_downloads boolean not null default false;

alter table public.tu_posts
  add constraint tu_posts_caption_length_check
  check (char_length(caption) <= 2200);

alter table public.tu_posts
  add constraint tu_posts_hashtags_count_check
  check (cardinality(hashtags) <= 30);

commit;
