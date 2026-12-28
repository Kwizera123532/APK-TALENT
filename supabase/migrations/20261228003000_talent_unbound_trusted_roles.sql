-- Talent Unbound trusted role registry.
-- Apply ONLY to the dedicated APK-TALENT Supabase project.
begin;

create table if not exists public.tu_user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'USER'
    check (role in ('USER','CREATOR','MODERATOR','GRSEI_ADMIN','SUPER_ADMIN')),
  assigned_at timestamptz not null default now(),
  assigned_by uuid references auth.users(id) on delete set null
);

alter table public.tu_user_roles enable row level security;

drop policy if exists "tu_user_roles_read_own" on public.tu_user_roles;
create policy "tu_user_roles_read_own"
on public.tu_user_roles
for select
to authenticated
using (user_id = (select auth.uid()));

-- Authenticated clients can read only their own role. No client may assign,
-- promote, demote, or delete roles. Trusted server-side service_role tooling
-- is the only intended writer.
revoke all on table public.tu_user_roles from anon, authenticated;
grant select on table public.tu_user_roles to authenticated;
grant all on table public.tu_user_roles to service_role;

create or replace function public.tu_assign_default_role_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.tu_user_roles (user_id, role)
  values (new.id, 'USER')
  on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke all on function public.tu_assign_default_role_for_new_user() from public, anon, authenticated;

drop trigger if exists tu_auth_user_role_created on auth.users;
create trigger tu_auth_user_role_created
after insert on auth.users
for each row execute function public.tu_assign_default_role_for_new_user();

-- Backfill accounts that existed before this migration.
insert into public.tu_user_roles (user_id, role)
select id, 'USER'
from auth.users
on conflict (user_id) do nothing;

-- Harden the conversation-creation RPC against search_path substitution and
-- self/NULL member injection. Membership still depends on valid auth.users IDs.
create or replace function public.tu_create_conversation(p_member_ids uuid[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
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
$$;

revoke all on function public.tu_create_conversation(uuid[]) from public, anon;
grant execute on function public.tu_create_conversation(uuid[]) to authenticated;

commit;
