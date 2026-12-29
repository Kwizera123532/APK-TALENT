create table if not exists public.tu_password_reset_otps (
  email text primary key,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0 check (attempts >= 0 and attempts <= 5),
  created_at timestamptz not null default now()
);

alter table public.tu_password_reset_otps enable row level security;
revoke all on table public.tu_password_reset_otps from anon, authenticated;
grant all on table public.tu_password_reset_otps to service_role;

comment on table public.tu_password_reset_otps is
  'Short-lived hashed password reset codes. Accessible only to the Supabase service role.';

create or replace function public.tu_auth_user_id_by_email(p_email text)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select id
  from auth.users
  where lower(email) = lower(trim(p_email))
    and email_confirmed_at is not null
  limit 1;
$$;

revoke all on function public.tu_auth_user_id_by_email(text) from public, anon, authenticated;
grant execute on function public.tu_auth_user_id_by_email(text) to service_role;
