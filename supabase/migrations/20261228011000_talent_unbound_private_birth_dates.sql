-- Store date of birth separately from public creator profile data.
-- Apply ONLY to the dedicated Talent Unbound Supabase project.
begin;

create table if not exists public.tu_private_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  birth_date date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.tu_validate_private_birth_date()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.birth_date > (current_date - interval '13 years')::date then
    raise exception 'Talent Unbound accounts require a birth date showing age 13 or older.';
  end if;
  if new.birth_date < (current_date - interval '120 years')::date then
    raise exception 'Birth date is outside the supported range.';
  end if;
  if tg_op = 'UPDATE' and old.birth_date is distinct from new.birth_date then
    raise exception 'Date of birth cannot be changed after it has been saved. Contact support for corrections.';
  end if;
  new.updated_at = now();
  return new;
end;
$$;

revoke all on function public.tu_validate_private_birth_date() from public, anon, authenticated;

drop trigger if exists tu_private_profile_birth_date_guard on public.tu_private_profiles;
create trigger tu_private_profile_birth_date_guard
before insert or update on public.tu_private_profiles
for each row execute function public.tu_validate_private_birth_date();

alter table public.tu_private_profiles enable row level security;
revoke all on public.tu_private_profiles from public, anon;
grant select, insert, update on public.tu_private_profiles to authenticated;

drop policy if exists tu_private_profiles_select_own on public.tu_private_profiles;
create policy tu_private_profiles_select_own
on public.tu_private_profiles for select to authenticated
using (user_id = (select auth.uid()));

drop policy if exists tu_private_profiles_insert_own on public.tu_private_profiles;
create policy tu_private_profiles_insert_own
on public.tu_private_profiles for insert to authenticated
with check (user_id = (select auth.uid()));

drop policy if exists tu_private_profiles_update_own on public.tu_private_profiles;
create policy tu_private_profiles_update_own
on public.tu_private_profiles for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

commit;
