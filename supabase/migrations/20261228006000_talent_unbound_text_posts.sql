-- Allow caption-only posts while preserving strict media-path rules.
-- Apply ONLY to the dedicated APK-TALENT Supabase project.
begin;

alter table public.tu_posts
  alter column media_path drop not null;

alter table public.tu_posts
  drop constraint if exists tu_posts_media_type_check;

alter table public.tu_posts
  add constraint tu_posts_media_type_check
  check (
    (media_type = 'TEXT' and media_path is null)
    or (media_type in ('IMAGE','VIDEO') and media_path is not null)
  );

commit;
