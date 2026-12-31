-- Atomic one-time consumption for email login and password-reset OTPs.
-- Apply this migration before deploying the matching Edge Function changes.
create or replace function public.tu_consume_login_otp(
  p_email text,
  p_code_hash text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_consumed boolean := false;
begin
  if p_email is null or p_code_hash is null then
    return false;
  end if;

  delete from public.tu_login_otps
  where email = lower(trim(p_email))
    and code_hash = p_code_hash
    and expires_at > now()
    and attempts < 5
  returning true into v_consumed;

  if coalesce(v_consumed, false) then
    return true;
  end if;

  update public.tu_login_otps
  set attempts = least(attempts + 1, 5)
  where email = lower(trim(p_email))
    and expires_at > now()
    and attempts < 5
    and code_hash <> p_code_hash;

  return false;
end;
$function$;

create or replace function public.tu_consume_password_reset_otp(
  p_email text,
  p_code_hash text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_consumed boolean := false;
begin
  if p_email is null or p_code_hash is null then
    return false;
  end if;

  delete from public.tu_password_reset_otps
  where email = lower(trim(p_email))
    and code_hash = p_code_hash
    and expires_at > now()
    and attempts < 5
  returning true into v_consumed;

  if coalesce(v_consumed, false) then
    return true;
  end if;

  update public.tu_password_reset_otps
  set attempts = least(attempts + 1, 5)
  where email = lower(trim(p_email))
    and expires_at > now()
    and attempts < 5
    and code_hash <> p_code_hash;

  return false;
end;
$function$;

revoke all on function public.tu_consume_login_otp(text, text) from public, anon, authenticated;
revoke all on function public.tu_consume_password_reset_otp(text, text) from public, anon, authenticated;
grant execute on function public.tu_consume_login_otp(text, text) to service_role;
grant execute on function public.tu_consume_password_reset_otp(text, text) to service_role;
