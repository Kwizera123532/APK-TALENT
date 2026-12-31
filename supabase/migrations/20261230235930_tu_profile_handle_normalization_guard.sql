-- Defensive profile write guard: ensure handle_normalized is never omitted.
-- The trigger is SECURITY DEFINER because it calls the private handle allocator.
-- Direct EXECUTE is revoked; the function is only intended to run as a table trigger.

create or replace function public.tu_normalize_profile_handle_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_seed text;
  v_normalized text;
  v_needs_rebuild boolean := false;
begin
  if new.user_id is null then
    raise exception 'A valid profile user_id is required';
  end if;

  if tg_op = 'INSERT' then
    v_needs_rebuild := new.handle_normalized is null
      or btrim(coalesce(new.handle_normalized, '')) = ''
      or new.handle is null
      or btrim(coalesce(new.handle, '')) = '';
  elsif tg_op = 'UPDATE' then
    v_needs_rebuild :=
      new.handle_normalized is null
      or btrim(coalesce(new.handle_normalized, '')) = ''
      or (new.handle is distinct from old.handle
          and new.handle_normalized is not distinct from old.handle_normalized);
  end if;

  if v_needs_rebuild then
    v_seed := coalesce(
      nullif(trim(coalesce(new.handle, '')), ''),
      nullif(trim(coalesce(new.display_name, '')), ''),
      'creator_' || left(replace(new.user_id::text, '-', ''), 8)
    );

    v_normalized := public.tu_generate_unique_handle(v_seed, new.user_id);
    new.handle_normalized := v_normalized;
    new.handle := '@' || v_normalized;
  end if;

  return new;
end;
$$;

revoke all on function public.tu_normalize_profile_handle_before_write() from public;
revoke all on function public.tu_normalize_profile_handle_before_write() from anon;
revoke all on function public.tu_normalize_profile_handle_before_write() from authenticated;

drop trigger if exists trg_tu_normalize_profile_handle_before_write on public.tu_profiles;
create trigger trg_tu_normalize_profile_handle_before_write
before insert or update of handle, handle_normalized
on public.tu_profiles
for each row
execute function public.tu_normalize_profile_handle_before_write();
