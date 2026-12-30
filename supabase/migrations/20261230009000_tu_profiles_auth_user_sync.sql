-- Ensure each Supabase Auth account has a server-authoritative creator profile.
-- Existing profile rows are preserved; missing rows are safely backfilled.

create or replace function public.tu_ensure_profile_for_auth_user(
  p_user_id uuid,
  p_email text,
  p_metadata jsonb
)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  base_handle text;
  candidate_handle text;
  display_name_value text;
  suffix text;
begin
  base_handle := lower(
    regexp_replace(
      coalesce(
        nullif(trim(coalesce(p_metadata, '{}'::jsonb)->>'handle'), ''),
        nullif(split_part(coalesce(p_email, ''), '@', 1), ''),
        'creator'
      ),
      '[^a-z0-9_]',
      '',
      'g'
    )
  );

  if length(base_handle) < 3 then
    base_handle := 'creator';
  end if;
  base_handle := left(base_handle, 24);

  display_name_value := coalesce(
    nullif(trim(coalesce(p_metadata, '{}'::jsonb)->>'display_name'), ''),
    nullif(trim(coalesce(p_metadata, '{}'::jsonb)->>'full_name'), ''),
    nullif(split_part(coalesce(p_email, ''), '@', 1), ''),
    'Creator'
  );

  candidate_handle := base_handle;
  if exists (
    select 1
    from public.tu_profiles p
    where p.handle = candidate_handle
      and p.user_id <> p_user_id
  ) then
    suffix := left(replace(p_user_id::text, '-', ''), 8);
    candidate_handle := left(base_handle, 23) || '_' || suffix;
  end if;

  insert into public.tu_profiles (user_id, handle, display_name)
  values (p_user_id, candidate_handle, display_name_value)
  on conflict (user_id) do nothing;

exception
  when unique_violation then
    suffix := left(replace(p_user_id::text, '-', ''), 16);
    candidate_handle := left(base_handle, 15) || '_' || suffix;
    insert into public.tu_profiles (user_id, handle, display_name)
    values (p_user_id, candidate_handle, display_name_value)
    on conflict (user_id) do nothing;
end;
$$;

create or replace function public.tu_handle_auth_user_profile_insert()
returns trigger
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
begin
  perform public.tu_ensure_profile_for_auth_user(
    new.id,
    new.email,
    new.raw_user_meta_data
  );
  return new;
end;
$$;

revoke all on function public.tu_ensure_profile_for_auth_user(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.tu_handle_auth_user_profile_insert() from public, anon, authenticated;

drop trigger if exists trg_tu_create_profile_for_auth_user on auth.users;
create trigger trg_tu_create_profile_for_auth_user
  after insert on auth.users
  for each row
  execute function public.tu_handle_auth_user_profile_insert();

do $$
declare
  auth_user record;
begin
  for auth_user in
    select u.id, u.email, u.raw_user_meta_data
    from auth.users u
    left join public.tu_profiles p on p.user_id = u.id
    where p.user_id is null
  loop
    perform public.tu_ensure_profile_for_auth_user(
      auth_user.id,
      auth_user.email,
      auth_user.raw_user_meta_data
    );
  end loop;
end;
$$;

notify pgrst, 'reload schema';
