-- Talent Unbound: private, short-lived email signup OTP records.
create table if not exists public.tu_signup_email_otps (
  email text primary key,
  code_hash text not null,
  display_name text not null,
  expires_at timestamptz not null,
  resend_after timestamptz not null,
  attempts integer not null default 0 check (attempts between 0 and 5),
  created_at timestamptz not null default now()
);
alter table public.tu_signup_email_otps enable row level security;
revoke all on table public.tu_signup_email_otps from anon, authenticated;
grant all on table public.tu_signup_email_otps to service_role;
comment on table public.tu_signup_email_otps is 'Server-only transient signup OTPs; never expose through client APIs.';
