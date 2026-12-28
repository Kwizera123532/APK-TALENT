-- Server-generated in-app notifications for Talent Unbound social activity.
-- Apply ONLY to the dedicated APK-TALENT Supabase project.
begin;

-- Clients may acknowledge their own notifications but cannot rewrite notification content.
revoke update on public.tu_notifications from authenticated;
grant update (read_at) on public.tu_notifications to authenticated;

create or replace function public.tu_notify_post_like()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.tu_notifications (recipient_id, actor_id, kind, entity_id, payload)
  select p.author_id, new.user_id, 'LIKE', new.post_id,
         jsonb_build_object('entity_type', 'POST', 'title', 'New like', 'body', 'Someone liked your post.')
  from public.tu_posts p
  where p.id = new.post_id
    and p.author_id <> new.user_id;
  return new;
end;
$$;

create or replace function public.tu_notify_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.tu_notifications (recipient_id, actor_id, kind, entity_id, payload)
  select p.author_id, new.author_id, 'COMMENT', new.post_id,
         jsonb_build_object('entity_type', 'POST', 'comment_id', new.id, 'title', 'New comment', 'body', 'Someone commented on your post.')
  from public.tu_posts p
  where p.id = new.post_id
    and p.author_id <> new.author_id;
  return new;
end;
$$;

create or replace function public.tu_notify_follow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.tu_notifications (recipient_id, actor_id, kind, entity_id, payload)
  values (new.followed_id, new.follower_id, 'FOLLOW', new.followed_id,
          jsonb_build_object('entity_type', 'PROFILE', 'title', 'New follower', 'body', 'Someone started following you.'));
  return new;
end;
$$;

create or replace function public.tu_notify_comment_like()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.tu_notifications (recipient_id, actor_id, kind, entity_id, payload)
  select c.author_id, new.user_id, 'LIKE', new.comment_id,
         jsonb_build_object('entity_type', 'COMMENT', 'title', 'New comment like', 'body', 'Someone liked your comment.')
  from public.tu_comments c
  where c.id = new.comment_id
    and c.author_id <> new.user_id;
  return new;
end;
$$;

create or replace function public.tu_notify_message_and_bump_conversation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.tu_conversations
  set updated_at = now()
  where id = new.conversation_id;

  insert into public.tu_notifications (recipient_id, actor_id, kind, entity_id, payload)
  select m.user_id, new.sender_id, 'MESSAGE', new.conversation_id,
         jsonb_build_object('entity_type', 'CONVERSATION', 'title', 'New message', 'body', 'You received a new message.')
  from public.tu_conversation_members m
  where m.conversation_id = new.conversation_id
    and m.user_id <> new.sender_id;

  return new;
end;
$$;

revoke all on function public.tu_notify_post_like() from public, anon, authenticated;
revoke all on function public.tu_notify_comment() from public, anon, authenticated;
revoke all on function public.tu_notify_follow() from public, anon, authenticated;
revoke all on function public.tu_notify_comment_like() from public, anon, authenticated;
revoke all on function public.tu_notify_message_and_bump_conversation() from public, anon, authenticated;

drop trigger if exists tu_post_like_notification on public.tu_likes;
create trigger tu_post_like_notification
after insert on public.tu_likes
for each row execute function public.tu_notify_post_like();

drop trigger if exists tu_comment_notification on public.tu_comments;
create trigger tu_comment_notification
after insert on public.tu_comments
for each row execute function public.tu_notify_comment();

drop trigger if exists tu_follow_notification on public.tu_follows;
create trigger tu_follow_notification
after insert on public.tu_follows
for each row execute function public.tu_notify_follow();

drop trigger if exists tu_comment_like_notification on public.tu_comment_likes;
create trigger tu_comment_like_notification
after insert on public.tu_comment_likes
for each row execute function public.tu_notify_comment_like();

drop trigger if exists tu_message_notification_and_conversation_bump on public.tu_messages;
create trigger tu_message_notification_and_conversation_bump
after insert on public.tu_messages
for each row execute function public.tu_notify_message_and_bump_conversation();

-- Enable realtime delivery for notifications when Supabase Realtime is available.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'tu_notifications'
     ) then
    alter publication supabase_realtime add table public.tu_notifications;
  end if;
end;
$$;

commit;
