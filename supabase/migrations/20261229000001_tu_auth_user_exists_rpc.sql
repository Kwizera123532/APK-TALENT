create or replace function public.tu_auth_user_exists(p_email text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users
    where lower(email) = lower(trim(p_email))
      and email_confirmed_at is not null
  );
$$;

revoke all on function public.tu_auth_user_exists(text) from public, anon, authenticated;
grant execute on function public.tu_auth_user_exists(text) to service_role;
