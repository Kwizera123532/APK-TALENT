-- Talent Unbound messaging and social RLS hardening.
-- Apply ONLY to the dedicated APK-TALENT Supabase project.
begin;

-- Avoid recursive RLS evaluation when a conversation policy checks membership.
create or replace function public.tu_is_conversation_member(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.tu_conversation_members cm
    where cm.conversation_id = p_conversation_id
      and cm.user_id = (select auth.uid())
  );
$$;

revoke all on function public.tu_is_conversation_member(uuid) from public, anon;
grant execute on function public.tu_is_conversation_member(uuid) to authenticated;

drop policy if exists "tu_conversations_member_read" on public.tu_conversations;
create policy "tu_conversations_member_read"
on public.tu_conversations
for select to authenticated
using (public.tu_is_conversation_member(id));

drop policy if exists "tu_conversation_members_self_or_peer_read" on public.tu_conversation_members;
create policy "tu_conversation_members_member_read"
on public.tu_conversation_members
for select to authenticated
using (public.tu_is_conversation_member(conversation_id));

drop policy if exists "tu_messages_member_read" on public.tu_messages;
create policy "tu_messages_member_read"
on public.tu_messages
for select to authenticated
using (public.tu_is_conversation_member(conversation_id));

drop policy if exists "tu_messages_sender_member_insert" on public.tu_messages;
create policy "tu_messages_sender_member_insert"
on public.tu_messages
for insert to authenticated
with check (
  sender_id = (select auth.uid())
  and public.tu_is_conversation_member(conversation_id)
);

-- A sender may edit/delete only their own message while still a member.
-- UPDATE checks both the old and new conversation membership to prevent moving
-- a message into a conversation the sender cannot access.
drop policy if exists "tu_messages_sender_update" on public.tu_messages;
create policy "tu_messages_sender_update"
on public.tu_messages
for update to authenticated
using (
  sender_id = (select auth.uid())
  and public.tu_is_conversation_member(conversation_id)
)
with check (
  sender_id = (select auth.uid())
  and public.tu_is_conversation_member(conversation_id)
);

-- Only message text and its edit timestamp are client-editable.
revoke update on public.tu_messages from anon, authenticated;
grant update (body, edited_at) on public.tu_messages to authenticated;

drop policy if exists "tu_messages_sender_delete" on public.tu_messages;
create policy "tu_messages_sender_delete"
on public.tu_messages
for delete to authenticated
using (
  sender_id = (select auth.uid())
  and public.tu_is_conversation_member(conversation_id)
);

-- Prevent likes being added to posts the caller cannot see.
drop policy if exists "tu_likes_insert_own" on public.tu_likes;
create policy "tu_likes_insert_visible_post"
on public.tu_likes
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and exists (
    select 1
    from public.tu_posts p
    where p.id = post_id
      and (
        p.visibility = 'public'
        or p.author_id = (select auth.uid())
        or (
          p.visibility = 'followers'
          and exists (
            select 1
            from public.tu_follows f
            where f.follower_id = (select auth.uid())
              and f.followed_id = p.author_id
          )
        )
      )
  )
);

-- Notification recipients may mark a notification read, but cannot rewrite
-- its actor, type, payload, or ownership fields.
drop policy if exists "tu_notifications_update_own" on public.tu_notifications;
create policy "tu_notifications_update_own"
on public.tu_notifications
for update to authenticated
using (recipient_id = (select auth.uid()))
with check (recipient_id = (select auth.uid()));

revoke update on public.tu_notifications from anon, authenticated;
grant update (read_at) on public.tu_notifications to authenticated;

commit;
