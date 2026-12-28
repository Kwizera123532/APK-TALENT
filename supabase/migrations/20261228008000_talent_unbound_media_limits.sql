-- Enforce media size and MIME restrictions at the storage bucket.
-- Apply ONLY to the dedicated APK-TALENT Supabase project.
begin;

update storage.buckets
set
  file_size_limit = 104857600,
  allowed_mime_types = array[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'video/mp4',
    'video/quicktime',
    'video/webm'
  ]
where id = 'talent-unbound-media';

commit;
