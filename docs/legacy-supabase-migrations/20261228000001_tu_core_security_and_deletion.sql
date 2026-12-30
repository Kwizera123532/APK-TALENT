-- =============================================================================
-- TALENT UNBOUND — Core Security, RBAC, Account Deletion, Stories & Moderation
-- Dedicated Project: zrrswraouvjceoacrkhw (NEVER run on GRSEI project!)
-- Additive migration preserving existing tu_ tables.
-- =============================================================================

create extension if not exists pgcrypto;

-- 1. Platform Settings & Safety Gates (server-controlled)
create table if not exists public.tu_platform_settings (
  id text primary key default 'default',
  live_payments_enabled boolean not null default false,
  live_payouts_enabled boolean not null default false,
  live_streaming_enabled boolean not null default false,
  platform_fee_rate numeric(5,4) not null default 0.1500
    check (platform_fee_rate >= 0 and platform_fee_rate <= 0.3000),
  email_sender text not null default 'TALENT UNBOUND <noreply@grseirefugeesports.org>',
  updated_at timestamptz not null default now()
);

insert into public.tu_platform_settings (id)
values ('default')
on conflict (id) do nothing;

-- 2. Server-controlled Role Table (users can NEVER promote themselves!)
create table if not exists public.tu_user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'USER'
    check (role in ('USER', 'CREATOR', 'MODERATOR', 'GRSEI_ADMIN', 'SUPER_ADMIN')),
  suspended boolean not null default false,
  suspended_reason text,
  verified_creator boolean not null default false,
  assigned_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_tu_user_roles_role on public.tu_user_roles(role);
create index if not exists idx_tu_user_roles_suspended on public.tu_user_roles(suspended);

-- 3. Hardened Security Helper Functions (fixed search_path!)
create or replace function public.tu_role_rank(p_role text)
returns integer
language sql
immutable
security invoker
set search_path = public, pg_temp
as $$
  select case p_role
    when 'SUPER_ADMIN' then 100
    when 'GRSEI_ADMIN' then 80
    when 'MODERATOR' then 60
    when 'CREATOR' then 20
    when 'USER' then 10
    else 0
  end;
$$;

create or replace function public.tu_current_user_role()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    (select r.role from public.tu_user_roles r where r.user_id = auth.uid() and r.suspended = false),
    'USER'
  );
$$;

create or replace function public.tu_has_role_at_least(p_min_role text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.tu_role_rank(public.tu_current_user_role()) >= public.tu_role_rank(p_min_role);
$$;

create or replace function public.tu_is_moderator()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.tu_has_role_at_least('MODERATOR');
$$;

create or replace function public.tu_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.tu_has_role_at_least('GRSEI_ADMIN');
$$;

create or replace function public.tu_is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.tu_has_role_at_least('SUPER_ADMIN');
$$;

-- 4. Immutable Security Audit Log (append-only via service_role / SECURITY DEFINER)
create table if not exists public.tu_audit_logs (
  id uuid primary key default gen_random_uuid(),
  action text not null,
  actor_hash text not null,
  actor_role text not null,
  target_type text not null,
  target_id text not null,
  outcome text not null check (outcome in ('ALLOWED', 'DENIED')),
  note text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_tu_audit_logs_created on public.tu_audit_logs(created_at desc);
create index if not exists idx_tu_audit_logs_action on public.tu_audit_logs(action);

-- 5. Idempotent Account Deletion Tracking (anonymized receipt, no plain email retained after purge)
create table if not exists public.tu_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  reference_id text unique not null,
  account_hash text not null,
  status text not null check (status in ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'FAILED')),
  requested_via text not null check (requested_via in ('APP_SETTINGS', 'PUBLIC_WEB_PORTAL', 'ADMIN')),
  removed_items_summary jsonb not null default '{}'::jsonb,
  failure_reason text,
  attempt_count integer not null default 1,
  requested_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists idx_tu_deletion_requests_hash on public.tu_deletion_requests(account_hash);
create index if not exists idx_tu_deletion_requests_status on public.tu_deletion_requests(status);

-- 6. Stories & Cleanup Monitoring Logs (24-hour strict expiration)
create table if not exists public.tu_stories (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  caption text not null default '',
  media_bucket text not null default 'tu-stories',
  media_path text,
  media_type text not null default 'TEXT' check (media_type in ('TEXT', 'IMAGE', 'VIDEO')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  removed_by_moderation boolean not null default false,
  removal_reason text
);

create index if not exists idx_tu_stories_expires_at on public.tu_stories(expires_at);
create index if not exists idx_tu_stories_author on public.tu_stories(author_id, expires_at desc);

create table if not exists public.tu_story_cleanup_logs (
  id uuid primary key default gen_random_uuid(),
  run_at timestamptz not null default now(),
  batch_size integer not null default 50,
  stories_scanned integer not null default 0,
  files_deleted integer not null default 0,
  rows_deleted integer not null default 0,
  failures_count integer not null default 0,
  failure_details jsonb not null default '[]'::jsonb,
  status text not null check (status in ('COMPLETED', 'PARTIAL_FAILURE', 'FAILED'))
);

create index if not exists idx_tu_story_cleanup_logs_run_at on public.tu_story_cleanup_logs(run_at desc);

-- 7. Enhanced Moderation Reports & Actions
create table if not exists public.tu_moderation_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references auth.users(id) on delete set null,
  target_type text not null check (target_type in ('POST', 'COMMENT', 'STORY', 'USER', 'LIVE')),
  target_id text not null,
  category text not null default 'OTHER'
    check (category in ('HARASSMENT', 'SPAM', 'SCAM', 'NUDITY', 'VIOLENCE', 'COPYRIGHT', 'HATE_SPEECH', 'MINOR_SAFETY', 'OTHER')),
  reason text not null,
  evidence_refs jsonb not null default '[]'::jsonb,
  status text not null default 'OPEN'
    check (status in ('OPEN', 'IN_REVIEW', 'RESOLVED', 'DISMISSED')),
  assigned_moderator_id uuid references auth.users(id) on delete set null,
  resolution_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_tu_reports_status on public.tu_moderation_reports(status, created_at desc);
create index if not exists idx_tu_reports_target on public.tu_moderation_reports(target_type, target_id);

create table if not exists public.tu_moderation_actions (
  id uuid primary key default gen_random_uuid(),
  moderator_id uuid references auth.users(id) on delete set null,
  target_type text not null,
  target_id text not null,
  action text not null check (action in ('REMOVE_CONTENT', 'RESTORE_CONTENT', 'SUSPEND_USER', 'UNSUSPEND_USER', 'VERIFY_CREATOR', 'REVOKE_VERIFICATION', 'SET_ROLE', 'RESOLVE_REPORT')),
  reason text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_tu_mod_actions_created on public.tu_moderation_actions(created_at desc);

-- 8. Row Level Security (Strict Least Privilege)
alter table public.tu_platform_settings enable row level security;
alter table public.tu_user_roles enable row level security;
alter table public.tu_audit_logs enable row level security;
alter table public.tu_deletion_requests enable row level security;
alter table public.tu_stories enable row level security;
alter table public.tu_story_cleanup_logs enable row level security;
alter table public.tu_moderation_reports enable row level security;
alter table public.tu_moderation_actions enable row level security;

-- Platform settings: readable by authenticated/anon for feature gates; writable only via service_role
drop policy if exists "tu_platform_settings_read" on public.tu_platform_settings;
create policy "tu_platform_settings_read"
  on public.tu_platform_settings for select
  using (true);

-- User roles: user can read own role; moderators+ can read all; NO direct client insert/update/delete!
drop policy if exists "tu_user_roles_read_own_or_mod" on public.tu_user_roles;
create policy "tu_user_roles_read_own_or_mod"
  on public.tu_user_roles for select
  using (auth.uid() = user_id or public.tu_is_moderator());

-- Audit logs: admin read only; immutable (no client insert/update/delete)
drop policy if exists "tu_audit_logs_admin_read" on public.tu_audit_logs;
create policy "tu_audit_logs_admin_read"
  on public.tu_audit_logs for select
  using (public.tu_is_admin());

-- Deletion requests: admin read only (anonymized hashes); written only by delete-account Edge Function
drop policy if exists "tu_deletion_requests_admin_read" on public.tu_deletion_requests;
create policy "tu_deletion_requests_admin_read"
  on public.tu_deletion_requests for select
  using (public.tu_is_admin());

-- Stories: NEVER expose expired or moderated-removed stories to ordinary feeds/profiles!
drop policy if exists "tu_stories_select_active" on public.tu_stories;
create policy "tu_stories_select_active"
  on public.tu_stories for select
  using (
    (expires_at > now() and removed_by_moderation = false)
    or public.tu_is_moderator()
  );

drop policy if exists "tu_stories_insert_own" on public.tu_stories;
create policy "tu_stories_insert_own"
  on public.tu_stories for insert
  with check (
    auth.uid() = author_id
    and expires_at <= now() + interval '24 hours 5 minutes'
    and removed_by_moderation = false
  );

drop policy if exists "tu_stories_delete_own_or_mod" on public.tu_stories;
create policy "tu_stories_delete_own_or_mod"
  on public.tu_stories for delete
  using (auth.uid() = author_id or public.tu_is_moderator());

-- Story cleanup logs: admins only
drop policy if exists "tu_story_cleanup_logs_admin_read" on public.tu_story_cleanup_logs;
create policy "tu_story_cleanup_logs_admin_read"
  on public.tu_story_cleanup_logs for select
  using (public.tu_is_admin());

-- Reports: reporter sees own reports (or moderators see all); NO direct client update/delete
drop policy if exists "tu_reports_insert_auth" on public.tu_moderation_reports;
create policy "tu_reports_insert_auth"
  on public.tu_moderation_reports for insert
  with check (auth.uid() = reporter_id);

drop policy if exists "tu_reports_select_own_or_mod" on public.tu_moderation_reports;
create policy "tu_reports_select_own_or_mod"
  on public.tu_moderation_reports for select
  using (auth.uid() = reporter_id or public.tu_is_moderator());

-- Moderation actions: moderators+ read only
drop policy if exists "tu_mod_actions_mod_read" on public.tu_moderation_actions;
create policy "tu_mod_actions_mod_read"
  on public.tu_moderation_actions for select
  using (public.tu_is_moderator());

-- 9. Private Storage Buckets & Ownership Policies
insert into storage.buckets (id, name, public)
values
  ('tu-media', 'tu-media', false),
  ('tu-stories', 'tu-stories', false),
  ('tu-avatars', 'tu-avatars', false)
on conflict (id) do nothing;

drop policy if exists "tu_storage_owner_insert" on storage.objects;
create policy "tu_storage_owner_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id in ('tu-media', 'tu-stories', 'tu-avatars')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "tu_storage_owner_delete" on storage.objects;
create policy "tu_storage_owner_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id in ('tu-media', 'tu-stories', 'tu-avatars')
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.tu_is_moderator()
    )
  );
