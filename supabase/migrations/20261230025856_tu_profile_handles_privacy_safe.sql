-- Do not derive public profile handles or display names from email addresses.
-- Prefer explicit user metadata; otherwise use a non-identifying creator_<uuid> handle.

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
        'creator_' || left(replace(p_user_id::text, '-', ''), 8)
      ),
      '[^a-z0-9_]',
      '',
      'g'
    )
  );

  if length(base_handle) < 3 then
    base_handle := 'creator_' || left(replace(p_user_id::text, '-', ''), 8);
  end if;
  base_handle := left(base_handle, 32);

  display_name_value := coalesce(
    nullif(trim(coalesce(p_metadata, '{}'::jsonb)->>'display_name'), ''),
    nullif(trim(coalesce(p_metadata, '{}'::jsonb)->>'full_name'), ''),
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

-- The profile inserted by the previous backfill may have inherited the email
-- local-part. Replace only recently created rows that exactly match that fallback.
update public.tu_profiles p
set
  handle = 'creator_' || left(replace(u.id::text, '-', ''), 8),
  display_name = coalesce(
    nullif(trim(u.raw_user_meta_data->>'display_name'), ''),
    nullif(trim(u.raw_user_meta_data->>'full_name'), ''),
    'Creator'
  ),
  updated_at = now()
from auth.users u
where p.user_id = u.id
  and p.created_at >= now() - interval '30 minutes'
  and coalesce(nullif(trim(u.raw_user_meta_data->>'handle'), ''), '') = ''
  and p.handle = lower(
    regexp_replace(
      split_part(coalesce(u.email, ''), '@', 1),
      '[^a-z0-9_]',
      '',
      'g'
    )
  );

notify pgrst, 'reload schema';
