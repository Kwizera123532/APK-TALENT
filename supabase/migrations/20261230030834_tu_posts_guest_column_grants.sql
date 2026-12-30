-- Guests may read only the fields required to render public posts.
-- RLS continues to enforce public + active + non-moderated row visibility.
revoke all privileges on table public.tu_posts from anon;
revoke select (id, author_id, caption, media_path, media_type, visibility, created_at, category, hashtags, monetized_ad, allow_comments, allow_downloads, pinned_comment_id, moderation_status, moderation_reason, removed_at, removed_by, removed_by_moderation, removal_reason, media_storage_provider, media_key, thumbnail_key, media_verified, media_size_bytes, media_duration_seconds, media_content_type, author_name, author_handle, author_avatar, sound_title, likes_count, comments_count, views_count, shares_count, updated_at) on table public.tu_posts from anon;
grant select (id, author_id, caption, media_path, media_type, visibility, created_at, updated_at, category, hashtags, monetized_ad, allow_comments, allow_downloads, media_storage_provider, media_key, thumbnail_key, media_verified, media_size_bytes, media_duration_seconds, media_content_type, author_name, author_handle, author_avatar, sound_title, likes_count, comments_count, views_count, shares_count) on table public.tu_posts to anon;

notify pgrst, 'reload schema';
