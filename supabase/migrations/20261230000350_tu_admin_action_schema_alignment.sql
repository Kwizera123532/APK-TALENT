alter table public.tu_posts
  add column if not exists moderation_status text not null default 'ACTIVE'
    check (moderation_status in ('ACTIVE','HIDDEN','REMOVED')),
  add column if not exists moderation_reason text,
  add column if not exists removed_at timestamptz,
  add column if not exists removed_by uuid references auth.users(id) on delete set null;
create index if not exists idx_tu_posts_moderation_status on public.tu_posts(moderation_status,created_at desc);
alter table public.tu_reports add column if not exists updated_at timestamptz not null default now();
alter table public.tu_platform_settings
  add column if not exists registration_enabled boolean not null default true,
  add column if not exists maintenance_mode boolean not null default false,
  add column if not exists maintenance_message text not null default '';
create table if not exists public.tu_staff_invitations (
  id uuid primary key default gen_random_uuid(),
  display_name text not null,
  email text not null unique,
  intended_role text not null default 'SUPPORT_AGENT'
    check (intended_role in ('SUPPORT_AGENT','MODERATOR','CONTENT_MANAGER','FINANCE_ADMIN','ADMIN')),
  status text not null default 'INVITED' check (status in ('INVITED','ACCEPTED','EXPIRED','REVOKED')),
  invited_by uuid not null references auth.users(id) on delete restrict,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.tu_staff_invitations enable row level security;
create table if not exists public.tu_dm_access_audit (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references auth.users(id) on delete restrict,
  actor_role text not null,
  conversation_id uuid not null references public.tu_conversations(id) on delete restrict,
  justification_type text not null check (justification_type in ('LEGAL_REQUEST','SAFETY_INVESTIGATION','SUPPORT_ESCALATION')),
  case_reference text not null,
  reason text not null check (char_length(reason) >= 15),
  created_at timestamptz not null default now()
);
alter table public.tu_dm_access_audit enable row level security;