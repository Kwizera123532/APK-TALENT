-- Permit private Cloudflare R2 video posts to store the object key in media_key.
-- Legacy IMAGE/VIDEO posts still require media_path. RLS and all other constraints remain.
ALTER TABLE public.tu_posts
  DROP CONSTRAINT IF EXISTS tu_posts_media_type_check;

ALTER TABLE public.tu_posts
  ADD CONSTRAINT tu_posts_media_type_check
  CHECK (
    (media_type = 'TEXT' AND media_path IS NULL)
    OR (
      media_type = 'IMAGE'
      AND media_path IS NOT NULL
    )
    OR (
      media_type = 'VIDEO'
      AND (
        media_path IS NOT NULL
        OR (
          media_storage_provider = 'cloudflare-r2-private'
          AND media_key IS NOT NULL
        )
      )
    )
  );
