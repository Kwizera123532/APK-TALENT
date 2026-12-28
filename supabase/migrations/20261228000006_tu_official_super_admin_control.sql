-- =============================================================================
-- TALENT UNBOUND — Migration 006: Official Super Admin Bootstrap & Control Center
-- Dedicated Project: zrrswraouvjceoacrkhw (NEVER run on GRSEI project!)
--
-- SECURITY GUARANTEES:
-- - Additive migration: NEVER drops existing production data.
-- - Does NOT auto-grant SUPER_ADMIN by email alone.
-- - One-time atomic server-side bootstrap lock for official owner account.
-- - Append-only immutable audit log enforced via PostgreSQL trigger.
-- - Explicit 6+ role RBAC permission matrix & least-privilege RLS.
-- - Private message protection: exceptional access requires logged justification.
-- - Cloudflare R2 videos remain separate from Supabase database storage.
-- =============================================================================

-- 1. Expand tu_user_roles to support all official administrative roles + account status
alter table public.tu_user_roles
  drop constraint if exists tu_user_roles_role_check;

alter table public.tu_user_roles
  add constraint tu_user_roles_role_check
  check (role in (
    'USER',
    'CREATOR',
    'SUPPORT_AGENT',
    'MODERATOR',
    'CONTENT_MANAGER',
    'FINANCE_ADMIN',
    'ADMIN',
    'GRSEI_ADMIN',
    'SUPER_ADMIN'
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
  check (account_status in ('ACTIVE', 'RESTRICTED', 'SUSPENDED', 'BANNED'));

create index if not exists idx_tu_user_roles_account_status
  on public.tu_user_roles(account_status);

-- 2. Update role rank & explicit permission helper
create or replace function public.tu_role_rank(p_role text)
returns integer
language sql
immutable
security invoker
set search_path = public, pg_temp
as $$
  select case p_role
    when 'SUPER_ADMIN' then 100
    when 'ADMIN' then 80
    when 'GRSEI_ADMIN' then 80
    when 'FINANCE_ADMIN' then 70
    when 'CONTENT_MANAGER' then 65
    when 'MODERATOR' then 60
    when 'SUPPORT_AGENT' then 40
    when 'CREATOR' then 20
    when 'USER' then 10
    else 0
  end;
$$;

create or replace function public.tu_has_permission(p_permission text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when public.tu_current_user_role() = 'SUPER_ADMIN' then true
    when public.tu_current_user_role() in ('ADMIN', 'GRSEI_ADMIN') then
      p_permission in (
        'view_overview', 'manage_users', 'moderate_content', 'moderate_comments',
        'manage_reports', 'manage_live', 'manage_monetization', 'manage_verifications',
        'view_finance', 'manage_support', 'view_audit_logs', 'log_dm_justification'
      )
    when public.tu_current_user_role() = 'FINANCE_ADMIN' then
      p_permission in (
        'view_overview', 'view_finance', 'manage_payouts', 'manage_monetization', 'view_audit_logs'
      )
    when public.tu_current_user_role() = 'CONTENT_MANAGER' then
      p_permission in (
        'view_overview', 'moderate_content', 'moderate_comments', 'manage_reports', 'manage_live'
      )
    when public.tu_current_user_role() = 'MODERATOR' then
      p_permission in (
        'view_overview', 'moderate_content', 'moderate_comments', 'manage_reports', 'manage_live'
      )
    when public.tu_current_user_role() = 'SUPPORT_AGENT' then
      p_permission in ('view_overview', 'manage_support', 'manage_reports')
    else false
  end;
$$;

-- 3. One-time Atomic SUPER_ADMIN Bootstrap Lock (prevents re-claiming or hijacking)
create table if not exists public.tu_super_admin_bootstrap (
  id text primary key check (id = 'official_owner'),
  claimed_user_id uuid not null unique references auth.users(id) on delete restrict,
  claimed_email_hash text not null,
  bootstrap_method text not null default 'SERVER_TOKEN_VERIFIED',
  claimed_at timestamptz not null default now()
);

alter table public.tu_super_admin_bootstrap enable row level security;

drop policy if exists "tu_super_admin_bootstrap_owner_read" on public.tu_super_admin_bootstrap;
create policy "tu_super_admin_bootstrap_owner_read"
  on public.tu_super_admin_bootstrap for select
  using (public.tu_is_super_admin());

revoke insert, update, delete on table public.tu_super_admin_bootstrap from anon, authenticated;

-- 4. Append-Only Immutable Audit Logs Trigger (blocks UPDATE/DELETE even by admins)
create or replace function public.tu_prevent_audit_log_mutation()
returns trigger
language plpgsql
security definer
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

-- 5. Official Moderation Reasons Reference Table (all 10 platform policy reasons)
create table if not exists public.tu_moderation_reasons (
  code text primary key,
  label text not null,
  severity text not null check (severity in ('HIGH', 'CRITICAL', 'MEDIUM')),
  requires_escalation boolean not null default false
);

insert into public.tu_moderation_reasons (code, label, severity, requires_escalation) values
  ('SEXUAL_EXPLOITATION', 'Sexual exploitation or prohibited sexual content', 'CRITICAL', true),
  ('VIOLENCE_DANGEROUS', 'Violence and dangerous activities', 'HIGH', true),
  ('HARASSMENT_BULLYING', 'Harassment and bullying', 'HIGH', false),
  ('HATE_SPEECH', 'Hate speech', 'HIGH', false),
  ('SCAMS_FRAUD', 'Scams and fraud', 'HIGH', true),
  ('SPAM', 'Spam', 'MEDIUM', false),
  ('COPYRIGHT_VIOLATION', 'Copyright violations', 'MEDIUM', false),
  ('ILLEGAL_CONTENT', 'Illegal content', 'CRITICAL', true),
  ('MISINFORMATION', 'Misinformation under platform policy', 'MEDIUM', false),
  ('OTHER_POLICY_VIOLATION', 'Other policy violations', 'MEDIUM', false)
on conflict (code) do nothing;

alter table public.tu_moderation_reasons enable row level security;
drop policy if exists "tu_moderation_reasons_read" on public.tu_moderation_reasons;
create policy "tu_moderation_reasons_read"
  on public.tu_moderation_reasons for select using (true);

-- 6. Video Soft Deletion & Cloudflare R2 Object Tracking (additive on public.videos)
alter table public.videos
  add column if not exists visibility text not null default 'PUBLIC',
  add column if not exists moderation_reason text,
  add column if not exists removed_at timestamptz,
  add column if not exists removed_by uuid references auth.users(id) on delete set null,
  add column if not exists r2_object_key text;

alter table public.videos
  drop constraint if exists videos_visibility_check;

alter table public.videos
  add constraint videos_visibility_check
  check (visibility in ('PUBLIC', 'HIDDEN', 'REMOVED'));

-- Ensure public SELECT on videos hides removed/hidden items unless owner or moderator+
drop policy if exists videos_public_select on public.videos;
create policy videos_public_select
  on public.videos for select
  to anon, authenticated
  using (
    visibility = 'PUBLIC'
    or auth.uid() = user_id
    or public.tu_is_moderator()
  );

-- 7. Staff Team Invitations (zero fake accounts or invented user IDs)
create table if not exists public.tu_staff_invitations (
  id uuid primary key default gen_random_uuid(),
  display_name text not null,
  email text not null unique,
  intended_role text not null check (intended_role in (
    'SUPPORT_AGENT', 'MODERATOR', 'CONTENT_MANAGER', 'FINANCE_ADMIN', 'ADMIN', 'SUPER_ADMIN'
  )),
  status text not null default 'INVITED' check (status in ('INVITED', 'VERIFIED', 'REVOKED')),
  invited_by uuid references auth.users(id) on delete set null,
  linked_user_id uuid references auth.users(id) on delete set null,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.tu_staff_invitations enable row level security;
drop policy if exists "tu_staff_invitations_admin_read" on public.tu_staff_invitations;
create policy "tu_staff_invitations_admin_read"
  on public.tu_staff_invitations for select
  using (public.tu_is_admin());

revoke insert, update, delete on table public.tu_staff_invitations from anon, authenticated;

-- 8. Private Message Exceptional Access Justification Log (protects user privacy!)
create table if not exists public.tu_dm_access_audit (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references auth.users(id) on delete restrict,
  actor_role text not null,
  conversation_id text not null,
  justification_type text not null check (justification_type in ('LEGAL_REQUEST', 'SAFETY_INVESTIGATION', 'SUPPORT_ESCALATION')),
  case_reference text not null,
  reason text not null check (char_length(reason) >= 15),
  approved_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.tu_dm_access_audit enable row level security;
drop policy if exists "tu_dm_access_audit_super_read" on public.tu_dm_access_audit;
create policy "tu_dm_access_audit_super_read"
  on public.tu_dm_access_audit for select
  using (public.tu_is_super_admin());

revoke insert, update, delete on table public.tu_dm_access_audit from anon, authenticated;

-- 9. Platform Control Center Settings (maintenance mode, registration, MFA gate)
alter table public.tu_platform_settings
  add column if not exists registration_enabled boolean not null default true,
  add column if not exists maintenance_mode boolean not null default false,
  add column if not exists require_admin_mfa boolean not null default true,
  add column if not exists maintenance_message text not null default '';

-- 10. Expand moderation action constraint to cover bans, restrictions, and R2 deletes
alter table public.tu_moderation_actions
  drop constraint if exists tu_moderation_actions_action_check;

alter table public.tu_moderation_actions
  add constraint tu_moderation_actions_action_check
  check (action in (
    'REMOVE_CONTENT', 'HIDE_CONTENT', 'RESTORE_CONTENT', 'DELETE_CONTENT_PERMANENT',
    'RESTRICT_USER', 'SUSPEND_USER', 'BAN_USER', 'UNSUSPEND_USER', 'RESTORE_USER',
    'VERIFY_CREATOR', 'REVOKE_VERIFICATION', 'SET_ROLE', 'RESOLVE_REPORT',
    'END_LIVE_STREAM', 'STAFF_INVITE', 'SETTINGS_UPDATE', 'DM_ACCESS_JUSTIFIED',
    'SUPER_ADMIN_BOOTSTRAPPED'
  ));
