-- =============================================================================
-- TALENT UNBOUND — Migration: Secure Auth Profiles, Rate Limits & Username Login
-- Dedicated Project: zrrswraouvjceoacrkhw
--
-- Additive & backward-compatible ONLY. Never drops tables, posts, or users.
-- Also ensures tu_posts moderation columns exist and refreshes PostgREST cache.
-- =============================================================================

-- 1. Server-only rate-limit buckets (stores ONLY hashed keys, zero raw emails/OTPs)
create table if not exists public.tu_auth_rate_limits (
  bucket_key text primary key,
  attempts integer not null default 1 check (attempts >= 1),
  window_started_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.tu_auth_rate_limits enable row level security;
revoke all on table public.tu_auth_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on table public.tu_auth_rate_limits to service_role;

create or replace function public.tu_auth_allow_attempt(
  p_key text,
  p_max_attempts integer default 5,
  p_window_seconds integer default 60
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := now();
  v_max integer := greatest(1, least(coalesce(p_max_attempts, 5), 100));
  v_window integer := greatest(10, least(coalesce(p_window_seconds, 60), 86400));
  v_row public.tu_auth_rate_limits%rowtype;
begin
  if p_key is null or length(trim(p_key)) < 8 then
    return false;
  end if;

  insert into public.tu_auth_rate_limits (bucket_key, attempts, window_started_at, updated_at)
  values (trim(p_key), 1, v_now, v_now)
  on conflict (bucket_key) do nothing;

  select * into v_row
  from public.tu_auth_rate_limits
  where bucket_key = trim(p_key)
  for update;

  if not found then
    return false;
  end if;

  if extract(epoch from (v_now - v_row.window_started_at)) >= v_window then
    update public.tu_auth_rate_limits
      set attempts = 1,
          window_started_at = v_now,
          updated_at = v_now
    where bucket_key = trim(p_key);
    return true;
  end if;

  if v_row.attempts >= v_max then
    return false;
  end if;

  update public.tu_auth_rate_limits
    set attempts = v_row.attempts + 1,
        updated_at = v_now
  where bucket_key = trim(p_key);
  return true;
end;
$$;

revoke all on function public.tu_auth_allow_attempt(text, integer, integer) from public, anon, authenticated;
grant execute on function public.tu_auth_allow_attempt(text, integer, integer) to service_role;

-- 2. Public-safe creator profiles table (STRICTLY NO email column)
create table if not exists public.tu_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  handle text not null,
  handle_normalized text not null,
  display_name text not null default 'Creator',
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tu_profiles_handle_normalized_format
    check (handle_normalized ~ '^[a-z0-9_]{3,24}$')
);

-- Existing installations may already have tu_profiles with an older shape.
-- Add missing fields in place and preserve existing avatar paths and handles.
alter table public.tu_profiles
  add column if not exists handle_normalized text,
  add column if not exists avatar_url text;

do $
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'tu_profiles'
      and column_name = 'avatar_path'
  ) then
    execute 'update public.tu_profiles set avatar_url = coalesce(avatar_url, avatar_path) where avatar_url is null and avatar_path is not null';
  end if;
end;
$;

update public.tu_profiles
set
  handle_normalized = case
    when handle is not null and btrim(handle) <> ''
      then regexp_replace(lower(trim(handle)), '^@+', '')
    else 'tu_' || left(replace(user_id::text, '-', ''), 16)
  end,
  handle = case
    when handle is null or btrim(handle) = ''
      then '@tu_' || left(replace(user_id::text, '-', ''), 16)
    else handle
  end,
  display_name = case
    when display_name is null or btrim(display_name) = '' then 'Creator'
    else display_name
  end
where handle_normalized is null
   or handle is null
   or btrim(handle) = ''
   or (avatar_url is null and avatar_path is not null)
   or display_name is null
   or btrim(display_name) = '';

alter table public.tu_profiles
  alter column handle_normalized set not null,
  alter column handle set not null;

create unique index if not exists idx_tu_profiles_handle_normalized
  on public.tu_profiles (handle_normalized);

alter table public.tu_profiles enable row level security;

drop policy if exists "tu_profiles_public_read" on public.tu_profiles;
create policy "tu_profiles_public_read"
  on public.tu_profiles for select
  using (true);

drop policy if exists "tu_profiles_owner_insert" on public.tu_profiles;
create policy "tu_profiles_owner_insert"
  on public.tu_profiles for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "tu_profiles_owner_update" on public.tu_profiles;
create policy "tu_profiles_owner_update"
  on public.tu_profiles for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke delete on table public.tu_profiles from public, anon, authenticated;

-- 3. Deterministic, collision-safe username generator for email-only signups
create or replace function public.tu_generate_unique_handle(
  p_seed text,
  p_user_id uuid
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_clean text;
  v_candidate text;
  v_suffix text;
  v_try integer := 0;
begin
  v_clean := regexp_replace(lower(coalesce(p_seed, '')), '^@+', '');
  v_clean := regexp_replace(v_clean, '[^a-z0-9_]', '', 'g');
  if length(v_clean) < 3 then
    v_clean := 'creator';
  end if;
  v_clean := left(v_clean, 18);

  v_candidate := v_clean;
  if not exists (
    select 1 from public.tu_profiles
    where handle_normalized = v_candidate and user_id <> p_user_id
  ) then
    return v_candidate;
  end if;

  loop
    v_try := v_try + 1;
    v_suffix := left(replace(p_user_id::text, '-', ''), 4) || case when v_try > 1 then v_try::text else '' end;
    v_candidate := left(v_clean, greatest(3, 24 - length(v_suffix))) || v_suffix;
    if not exists (
      select 1 from public.tu_profiles
      where handle_normalized = v_candidate and user_id <> p_user_id
    ) then
      return v_candidate;
    end if;
    exit when v_try >= 25;
  end loop;

  return 'tu_' || left(replace(p_user_id::text, '-', ''), 12);
end;
$$;

revoke all on function public.tu_generate_unique_handle(text, uuid) from public, anon, authenticated;
grant execute on function public.tu_generate_unique_handle(text, uuid) to service_role;

-- 4. Idempotent profile provisioning trigger on auth.users insert
--    NEVER assigns privileged/admin roles.
create or replace function public.tu_handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_raw_handle text;
  v_raw_display text;
  v_email_prefix text;
  v_handle_norm text;
begin
  v_email_prefix := split_part(coalesce(new.email, 'creator'), '@', 1);
  v_raw_handle := nullif(trim(coalesce(new.raw_user_meta_data ->> 'handle', '')), '');
  v_raw_display := nullif(trim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), '');

  v_handle_norm := public.tu_generate_unique_handle(coalesce(v_raw_handle, v_email_prefix), new.id);

  insert into public.tu_profiles (user_id, handle, handle_normalized, display_name)
  values (
    new.id,
    '@' || v_handle_norm,
    v_handle_norm,
    left(coalesce(v_raw_display, nullif(v_email_prefix, ''), 'Creator'), 80)
  )
  on conflict (user_id) do nothing;

  return new;
exception
  when others then
    -- Never block Supabase Auth signup if optional profile sync hits a transient constraint.
    return new;
end;
$$;

drop trigger if exists trg_tu_handle_new_auth_user on auth.users;
create trigger trg_tu_handle_new_auth_user
  after insert on auth.users
  for each row
  execute function public.tu_handle_new_auth_user();

-- 5. Server-only username -> email resolution RPC (NEVER callable by anon/authenticated!)
create or replace function public.tu_resolve_auth_email_by_username(
  p_username text
)
returns text
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_norm text;
  v_email text;
begin
  v_norm := regexp_replace(lower(trim(coalesce(p_username, ''))), '^@+', '');
  if v_norm !~ '^[a-z0-9_]{3,24}$' then
    return null;
  end if;

  -- Primary lookup: normalized tu_profiles handle
  select u.email into v_email
  from public.tu_profiles p
  join auth.users u on u.id = p.user_id
  where p.handle_normalized = v_norm
    and u.deleted_at is null
  limit 1;

  if v_email is not null then
    return lower(trim(v_email));
  end if;

  -- Fallback lookup for legacy accounts created before tu_profiles backfill
  select u.email into v_email
  from auth.users u
  where u.deleted_at is null
    and regexp_replace(lower(trim(coalesce(u.raw_user_meta_data ->> 'handle', ''))), '^@+', '') = v_norm
  limit 1;

  return case when v_email is not null then lower(trim(v_email)) else null end;
end;
$$;

revoke all on function public.tu_resolve_auth_email_by_username(text) from public, anon, authenticated;
grant execute on function public.tu_resolve_auth_email_by_username(text) to service_role;

-- 6. Reconcile tu_posts moderation columns (additive only) & refresh PostgREST schema cache
alter table public.tu_posts
  add column if not exists removed_by_moderation boolean not null default false,
  add column if not exists moderation_status text not null default 'ACTIVE',
  add column if not exists removed_at timestamptz;

update public.tu_posts
set removed_by_moderation = true
where removed_by_moderation = false
  and (
    removed_at is not null
    or upper(coalesce(moderation_status, 'ACTIVE')) in ('HIDDEN', 'REMOVED')
  );

notify pgrst, 'reload schema';
