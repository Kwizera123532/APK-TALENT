create table if not exists public.tu_login_email_otps (
  email text primary key,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0 check (attempts >= 0 and attempts <= 5),
  created_at timestamptz not null default now()
);

alter table public.tu_login_email_otps enable row level security;
revoke all on table public.tu_login_email_otps from anon, authenticated;
grant all on table public.tu_login_email_otps to service_role;

comment on table public.tu_login_email_otps is
  'Short-lived hashed email login OTPs. Accessible only to the Supabase service role.';
