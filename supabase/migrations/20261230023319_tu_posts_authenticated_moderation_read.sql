-- Tighten authenticated post reads so moderation status is enforced by RLS,
-- not only by the client feed query. Owners may still inspect their own posts.
drop policy if exists tu_posts_read_public_or_own on public.tu_posts;

create policy tu_posts_read_public_or_own
  on public.tu_posts
  for select
  to authenticated
  using (
    author_id = auth.uid()
    or (
      not tu_users_block_each_other(auth.uid(), author_id)
      and removed_by_moderation = false
      and upper(coalesce(moderation_status, 'ACTIVE')) = 'ACTIVE'
      and (
        visibility = 'public'
        or (
          visibility = 'followers'
          and exists (
            select 1
            from public.tu_follows f
            where f.follower_id = auth.uid()
              and f.followed_id = tu_posts.author_id
          )
        )
      )
    )
  );

notify pgrst, 'reload schema';
