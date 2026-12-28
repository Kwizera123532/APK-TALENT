-- Do not permit creation of a direct or group conversation containing a blocked pair.
create or replace function public.tu_create_conversation(p_member_ids uuid[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_members uuid[];
  v_conversation_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if p_member_ids is null
     or cardinality(p_member_ids) < 1
     or cardinality(p_member_ids) > 19 then
    raise exception 'Provide between 1 and 19 other conversation members' using errcode = '22023';
  end if;

  if exists (
    select 1
    from unnest(p_member_ids) as supplied(member_id)
    where supplied.member_id is null or supplied.member_id = v_user_id
  ) then
    raise exception 'Do not include the current user or NULL member IDs' using errcode = '22023';
  end if;

  if exists (
    select 1
    from unnest(p_member_ids) as supplied(member_id)
    where public.tu_users_block_each_other(v_user_id, supplied.member_id)
  ) then
    raise exception 'Cannot start a conversation with a blocked user' using errcode = '42501';
  end if;

  v_members := array(
    select distinct supplied.member_id
    from unnest(p_member_ids || array[v_user_id]) as supplied(member_id)
  );

  if cardinality(v_members) < 2 or cardinality(v_members) > 20 then
    raise exception 'Conversation must contain between 2 and 20 unique members' using errcode = '22023';
  end if;

  insert into public.tu_conversations (created_by)
  values (v_user_id)
  returning id into v_conversation_id;

  insert into public.tu_conversation_members (conversation_id, user_id)
  select v_conversation_id, supplied.member_id
  from unnest(v_members) as supplied(member_id);

  return v_conversation_id;
end;
$function$;

revoke all on function public.tu_create_conversation(uuid[]) from public, anon;
grant execute on function public.tu_create_conversation(uuid[]) to authenticated;
