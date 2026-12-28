-- Talent Unbound security hardening.
-- Apply ONLY to the dedicated APK-TALENT Supabase project.
begin;

-- A user may comment only on a post they are allowed to see.
drop policy if exists "tu_comments_insert_own" on public.tu_comments;
create policy "tu_comments_insert_visible_post" on public.tu_comments
for insert to authenticated
with check (
  auth.uid() = author_id
  and exists (
    select 1
    from public.tu_posts p
    where p.id = post_id
      and (
        p.visibility = 'public'
        or p.author_id = auth.uid()
        or (
          p.visibility = 'followers'
          and exists (
            select 1 from public.tu_follows f
            where f.follower_id = auth.uid()
              and f.followed_id = p.author_id
          )
        )
      )
  )
);

-- Do not allow clients to create conversations or add themselves to
-- arbitrary conversations with direct table inserts. Use the RPC below.
drop policy if exists "tu_conversations_create_own" on public.tu_conversations;
drop policy if exists "tu_conversation_members_insert_self" on public.tu_conversation_members;
revoke insert, update, delete on public.tu_conversations from anon, authenticated;
revoke insert, update, delete on public.tu_conversation_members from anon, authenticated;

create or replace function public.tu_create_conversation(p_member_ids uuid[])
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_members uuid[];
  v_conversation_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if p_member_ids is null or cardinality(p_member_ids) < 1 or cardinality(p_member_ids) > 19 then
    raise exception 'Provide between 1 and 19 other conversation members' using errcode = '22023';
  end if;

  if v_user_id = any(p_member_ids) then
    v_members := array(select distinct member_id from unnest(p_member_ids) as member_id);
  else
    v_members := array(
      select distinct member_id
      from unnest(p_member_ids || array[v_user_id]) as member_id
    );
  end if;

  if cardinality(v_members) < 2 or cardinality(v_members) > 20 then
    raise exception 'Conversation must contain between 2 and 20 unique members' using errcode = '22023';
  end if;

  insert into public.tu_conversations (created_by)
  values (v_user_id)
  returning id into v_conversation_id;

  insert into public.tu_conversation_members (conversation_id, user_id)
  select v_conversation_id, member_id
  from unnest(v_members) as member_id;

  return v_conversation_id;
end;
$$;

revoke all on function public.tu_create_conversation(uuid[]) from public, anon;
grant execute on function public.tu_create_conversation(uuid[]) to authenticated;

commit;
