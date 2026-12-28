-- Enforce user blocks at the database boundary, not only in client-side feed filtering.
create or replace function public.tu_users_block_each_other(p_user_a uuid, p_user_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select case
    when auth.uid() is null
      or p_user_a is null
      or p_user_b is null
      or auth.uid() not in (p_user_a, p_user_b)
    then false
    else exists (
      select 1
      from public.tu_user_blocks b
      where (b.blocker_id = p_user_a and b.blocked_id = p_user_b)
         or (b.blocker_id = p_user_b and b.blocked_id = p_user_a)
    )
  end;
$function$;

revoke all on function public.tu_users_block_each_other(uuid, uuid) from public, anon;
grant execute on function public.tu_users_block_each_other(uuid, uuid) to authenticated;

-- A blocked pair cannot access a shared conversation or its messages.
create or replace function public.tu_is_conversation_member(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.tu_conversation_members cm
    where cm.conversation_id = p_conversation_id
      and cm.user_id = (select auth.uid())
  )
  and not exists (
    select 1
    from public.tu_conversation_members peer
    where peer.conversation_id = p_conversation_id
      and peer.user_id <> (select auth.uid())
      and public.tu_users_block_each_other((select auth.uid()), peer.user_id)
  );
$function$;

revoke all on function public.tu_is_conversation_member(uuid) from public, anon;
grant execute on function public.tu_is_conversation_member(uuid) to authenticated;

drop policy if exists tu_posts_read_public_or_own on public.tu_posts;
create policy tu_posts_read_public_or_own on public.tu_posts
for select to authenticated
using (
  not public.tu_users_block_each_other((select auth.uid()), author_id)
  and (
    visibility = 'public'
    or (select auth.uid()) = author_id
    or (
      visibility = 'followers'
      and exists (
        select 1 from public.tu_follows f
        where f.follower_id = (select auth.uid())
          and f.followed_id = tu_posts.author_id
      )
    )
  )
);

drop policy if exists tu_comments_read on public.tu_comments;
create policy tu_comments_read on public.tu_comments
for select to authenticated
using (
  not public.tu_users_block_each_other((select auth.uid()), author_id)
  and exists (
    select 1 from public.tu_posts p
    where p.id = tu_comments.post_id
      and not public.tu_users_block_each_other((select auth.uid()), p.author_id)
      and (
        p.visibility = 'public'
        or p.author_id = (select auth.uid())
        or (
          p.visibility = 'followers'
          and exists (
            select 1 from public.tu_follows f
            where f.follower_id = (select auth.uid())
              and f.followed_id = p.author_id
          )
        )
      )
  )
);

drop policy if exists tu_comments_insert_visible_post on public.tu_comments;
create policy tu_comments_insert_visible_post on public.tu_comments
for insert to authenticated
with check (
  author_id = (select auth.uid())
  and exists (
    select 1 from public.tu_posts p
    where p.id = tu_comments.post_id
      and not public.tu_users_block_each_other((select auth.uid()), p.author_id)
      and (
        p.visibility = 'public'
        or p.author_id = (select auth.uid())
        or (
          p.visibility = 'followers'
          and exists (
            select 1 from public.tu_follows f
            where f.follower_id = (select auth.uid())
              and f.followed_id = p.author_id
          )
        )
      )
  )
);

drop policy if exists tu_likes_read on public.tu_likes;
create policy tu_likes_read on public.tu_likes
for select to authenticated
using (
  exists (
    select 1 from public.tu_posts p
    where p.id = tu_likes.post_id
      and not public.tu_users_block_each_other((select auth.uid()), p.author_id)
  )
);

drop policy if exists tu_likes_insert_visible_post on public.tu_likes;
create policy tu_likes_insert_visible_post on public.tu_likes
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.tu_posts p
    where p.id = tu_likes.post_id
      and not public.tu_users_block_each_other((select auth.uid()), p.author_id)
      and (
        p.visibility = 'public'
        or p.author_id = (select auth.uid())
        or (
          p.visibility = 'followers'
          and exists (
            select 1 from public.tu_follows f
            where f.follower_id = (select auth.uid())
              and f.followed_id = p.author_id
          )
        )
      )
  )
);

drop policy if exists tu_comment_likes_read_visible on public.tu_comment_likes;
create policy tu_comment_likes_read_visible on public.tu_comment_likes
for select to authenticated
using (
  exists (
    select 1
    from public.tu_comments c
    join public.tu_posts p on p.id = c.post_id
    where c.id = tu_comment_likes.comment_id
      and not public.tu_users_block_each_other((select auth.uid()), c.author_id)
      and not public.tu_users_block_each_other((select auth.uid()), p.author_id)
  )
);

drop policy if exists tu_comment_likes_insert_own on public.tu_comment_likes;
create policy tu_comment_likes_insert_own on public.tu_comment_likes
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and exists (
    select 1
    from public.tu_comments c
    join public.tu_posts p on p.id = c.post_id
    where c.id = tu_comment_likes.comment_id
      and not public.tu_users_block_each_other((select auth.uid()), c.author_id)
      and not public.tu_users_block_each_other((select auth.uid()), p.author_id)
  )
);

drop policy if exists tu_follows_read on public.tu_follows;
create policy tu_follows_read on public.tu_follows
for select to authenticated
using (
  not public.tu_users_block_each_other((select auth.uid()), follower_id)
  and not public.tu_users_block_each_other((select auth.uid()), followed_id)
);

drop policy if exists tu_follows_insert_own on public.tu_follows;
create policy tu_follows_insert_own on public.tu_follows
for insert to authenticated
with check (
  follower_id = (select auth.uid())
  and not public.tu_users_block_each_other((select auth.uid()), followed_id)
);

drop policy if exists tu_stories_read_visible on public.tu_stories;
create policy tu_stories_read_visible on public.tu_stories
for select to authenticated
using (
  expires_at > now()
  and not public.tu_users_block_each_other((select auth.uid()), author_id)
  and (
    visibility = 'public'
    or author_id = (select auth.uid())
    or (
      visibility = 'followers'
      and exists (
        select 1 from public.tu_follows f
        where f.follower_id = (select auth.uid())
          and f.followed_id = tu_stories.author_id
      )
    )
  )
);
