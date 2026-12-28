-- TALENT UNBOUND: minimal, production-safe owner bootstrap foundation.
-- This migration intentionally creates ONLY the tables/functions needed to claim
-- the verified official owner account. The wider moderation/finance Control Center
-- must be migrated separately after its actual schema prerequisites are reconciled.
-- Dedicated project: zrrswraouvjceoacrkhw.

begin;

alter table public.tu_user_roles
  drop constraint if exists tu_user_roles_role_check;
alter table public.tu_user_roles
  add constraint tu_user_roles_role_check
  check (role in (
    'USER','CREATOR','SUPPORT_AGENT','MODERATOR','CONTENT_MANAGER',
    'FINANCE_ADMIN','ADMIN','GRSEI_ADMIN','SUPER_ADMIN'
  ));

alter table public.tu_user_roles
  add column if not exists account_status text not null default 'ACTIVE',
  add column if not exists status_reason text,
  add column if not exists status_updated_at timestamptz,
  add column if not exists restriction_expires_at timestamptz,
  add column if not exists mfa_enrolled boolean not null default false;

alter table public.tu_user_roles
  drop constraint if exists tu_user_roles_account_status_check;
alter table public.tu_user_roles
  add constraint tu_user_roles_account_status_check
  check (account_status in ('ACTIVE','RESTRICTED','SUSPENDED','BANNED'));

create table if not exists public.tu_super_admin_bootstrap (
  id text primary key check (id = 'official_owner'),
  claimed_user_id uuid not null unique references auth.users(id) on delete restrict,
  claimed_email_hash text not null,
  bootstrap_method text not null default 'SERVER_TOKEN_VERIFIED',
  claimed_at timestamptz not null default now()
);
alter table public.tu_super_admin_bootstrap enable row level security;
revoke all on public.tu_super_admin_bootstrap from anon, authenticated;

create table if not exists public.tu_audit_logs (
  id uuid primary key default gen_random_uuid(),
  action text not null,
  actor_hash text not null,
  actor_role text not null,
  target_type text not null,
  target_id text not null,
  outcome text not null check (outcome in ('ALLOWED','DENIED')),
  note text not null default '',
  created_at timestamptz not null default now()
);
alter table public.tu_audit_logs enable row level security;
revoke insert, update, delete on public.tu_audit_logs from anon, authenticated;

create or replace function public.tu_current_user_role()
returns text
language sql stable security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    (select role from public.tu_user_roles where user_id = auth.uid()),
    'USER'
  );
$$;

create or replace function public.tu_is_super_admin()
returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$ select public.tu_current_user_role() = 'SUPER_ADMIN'; $$;

create or replace function public.tu_is_admin()
returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$ select public.tu_current_user_role() in ('SUPER_ADMIN','ADMIN','GRSEI_ADMIN'); $$;

create or replace function public.tu_is_moderator()
returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$ select public.tu_current_user_role() in ('SUPER_ADMIN','ADMIN','GRSEI_ADMIN','MODERATOR','CONTENT_MANAGER'); $$;

create or replace function public.tu_prevent_audit_log_mutation()
returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  raise exception 'tu_audit_logs is append-only; records cannot be modified or deleted.';
end;
$$;
drop trigger if exists trg_tu_audit_logs_immutable on public.tu_audit_logs;
create trigger trg_tu_audit_logs_immutable
  before update or delete on public.tu_audit_logs
  for each row execute function public.tu_prevent_audit_log_mutation();

drop policy if exists tu_audit_logs_super_admin_read on public.tu_audit_logs;
create policy tu_audit_logs_super_admin_read
  on public.tu_audit_logs for select to authenticated
  using (public.tu_is_super_admin());

-- The lock insert, role upsert, and audit insert are atomic. Any error rolls back all.
create or replace function public.tu_claim_super_admin_bootstrap(
  p_user_id uuid,
  p_email_hash text,
  p_actor_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;

  insert into public.tu_super_admin_bootstrap
    (id, claimed_user_id, claimed_email_hash, bootstrap_method)
  values
    ('official_owner', p_user_id, p_email_hash, 'SERVER_TOKEN_VERIFIED');

  insert into public.tu_user_roles
    (user_id, role, assigned_by, account_status, status_updated_at)
  values
    (p_user_id, 'SUPER_ADMIN', p_user_id, 'ACTIVE', now())
  on conflict (user_id) do update
    set role = 'SUPER_ADMIN',
        assigned_by = excluded.assigned_by,
        account_status = 'ACTIVE',
        status_reason = null,
        status_updated_at = now();

  insert into public.tu_audit_logs
    (action, actor_hash, actor_role, target_type, target_id, outcome, note)
  values
    ('SUPER_ADMIN_BOOTSTRAPPED', p_actor_hash, 'SUPER_ADMIN', 'USER',
     p_actor_hash, 'ALLOWED',
     'Official owner claimed SUPER_ADMIN via one-time verified server bootstrap.');

  return jsonb_build_object('ok', true, 'role', 'SUPER_ADMIN');
end;
$$;

revoke all on function public.tu_claim_super_admin_bootstrap(uuid,text,text) from public, anon, authenticated;
grant execute on function public.tu_claim_super_admin_bootstrap(uuid,text,text) to service_role;

commit;
