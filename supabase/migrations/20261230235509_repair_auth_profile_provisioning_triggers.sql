-- Repair all legacy auth-user profile triggers to use the normalized handle schema.
-- Additive/idempotent: existing accounts and profiles are preserved.
create or replace function public.tu_ensure_profile_for_auth_user(
  p_user_id uuid,
  p_email text,
  p_metadata jsonb
)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $function$
declare
  v_seed text;
  v_handle_normalized text;
  v_display_name text;
begin
  if p_user_id is null then
    raise exception 'A valid auth user id is required';
  end if;

  v_seed := coalesce(
    nullif(trim(coalesce(p_metadata, '{}'::jsonb)->>'handle'), ''),
    nullif(split_part(coalesce(p_email, ''), '@', 1), ''),
    'creator_' || left(replace(p_user_id::text, '-', ''), 8)
  );

  v_handle_normalized := public.tu_generate_unique_handle(v_seed, p_user_id);
  v_display_name := left(coalesce(
    nullif(trim(coalesce(p_metadata, '{}'::jsonb)->>'display_name'), ''),
    nullif(trim(coalesce(p_metadata, '{}'::jsonb)->>'full_name'), ''),
    nullif(split_part(coalesce(p_email, ''), '@', 1), ''),
    'Creator'
  ), 80);

  insert into public.tu_profiles (
    user_id, handle, handle_normalized, display_name
  )
  values (
    p_user_id, '@' || v_handle_normalized, v_handle_normalized, v_display_name
  )
  on conflict (user_id) do nothing;
end;
$function$;

create or replace function public.tu_create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $function$
begin
  perform public.tu_ensure_profile_for_auth_user(
    new.id, new.email, new.raw_user_meta_data
  );
  return new;
end;
$function$;

create or replace function public.tu_handle_auth_user_profile_insert()
returns trigger
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $function$
begin
  perform public.tu_ensure_profile_for_auth_user(
    new.id, new.email, new.raw_user_meta_data
  );
  return new;
end;
$function$;

create or replace function public.tu_handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $function$
begin
  perform public.tu_ensure_profile_for_auth_user(
    new.id, new.email, new.raw_user_meta_data
  );
  return new;
end;
$function$;

notify pgrst, 'reload schema';
