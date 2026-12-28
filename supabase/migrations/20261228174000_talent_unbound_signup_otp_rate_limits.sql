-- Atomic, server-only signup OTP rate limits and failed-attempt accounting.
create table if not exists public.tu_signup_otp_rate_limits (
  email text primary key,
  window_started_at timestamptz not null default now(),
  request_count integer not null default 0 check (request_count between 0 and 5),
  last_requested_at timestamptz not null default now()
);
alter table public.tu_signup_otp_rate_limits enable row level security;
revoke all on table public.tu_signup_otp_rate_limits from public, anon, authenticated;
grant all on table public.tu_signup_otp_rate_limits to service_role;

create or replace function public.tu_signup_otp_allow_request(p_email text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_allowed boolean := false;
begin
  if p_email is null or length(p_email) > 254 then
    return false;
  end if;

  insert into public.tu_signup_otp_rate_limits
    (email, window_started_at, request_count, last_requested_at)
  values
    (lower(trim(p_email)), now(), 1, now())
  on conflict (email) do update
    set window_started_at = case
          when public.tu_signup_otp_rate_limits.window_started_at <= now() - interval '1 hour'
            then now()
          else public.tu_signup_otp_rate_limits.window_started_at
        end,
        request_count = case
          when public.tu_signup_otp_rate_limits.window_started_at <= now() - interval '1 hour'
            then 1
          else public.tu_signup_otp_rate_limits.request_count + 1
        end,
        last_requested_at = now()
    where (
      public.tu_signup_otp_rate_limits.window_started_at <= now() - interval '1 hour'
      or public.tu_signup_otp_rate_limits.request_count < 5
    )
    and public.tu_signup_otp_rate_limits.last_requested_at <= now() - interval '60 seconds'
  returning true into v_allowed;

  return coalesce(v_allowed, false);
end;
$function$;

create or replace function public.tu_signup_otp_record_failed_attempt(p_email text)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_attempts integer;
begin
  update public.tu_signup_email_otps
    set attempts = least(attempts + 1, 5)
    where email = lower(trim(p_email))
      and expires_at > now()
      and attempts < 5
    returning attempts into v_attempts;
  return v_attempts;
end;
$function$;

revoke all on function public.tu_signup_otp_allow_request(text) from public, anon, authenticated;
revoke all on function public.tu_signup_otp_record_failed_attempt(text) from public, anon, authenticated;
grant execute on function public.tu_signup_otp_allow_request(text) to service_role;
grant execute on function public.tu_signup_otp_record_failed_attempt(text) to service_role;
