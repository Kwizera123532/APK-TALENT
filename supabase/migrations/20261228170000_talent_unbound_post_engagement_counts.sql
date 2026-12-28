-- Return per-post engagement totals without downloading every reaction row.
-- SECURITY INVOKER preserves caller RLS visibility on posts, likes, and comments.
create or replace function public.tu_get_post_engagement_counts(p_post_ids uuid[])
returns table(post_id uuid, likes_count bigint, comments_count bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select p.id,
         count(distinct l.user_id) as likes_count,
         count(distinct c.id) as comments_count
  from public.tu_posts p
  left join public.tu_likes l on l.post_id = p.id
  left join public.tu_comments c on c.post_id = p.id
  where p.id = any(coalesce(p_post_ids, array[]::uuid[]))
  group by p.id;
$$;

revoke all on function public.tu_get_post_engagement_counts(uuid[]) from public, anon;
grant execute on function public.tu_get_post_engagement_counts(uuid[]) to authenticated;
