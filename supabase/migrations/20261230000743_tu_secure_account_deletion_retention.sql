alter table public.tu_reports alter column reporter_id drop not null;
alter table public.tu_reports drop constraint if exists tu_reports_reporter_id_fkey;
alter table public.tu_reports add constraint tu_reports_reporter_id_fkey
  foreign key (reporter_id) references auth.users(id) on delete set null;
alter table public.tu_wallet_ledger alter column user_id drop not null;
alter table public.tu_wallet_ledger drop constraint if exists tu_wallet_ledger_user_id_fkey;
alter table public.tu_wallet_ledger add constraint tu_wallet_ledger_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete set null;
alter table public.tu_payout_requests alter column user_id drop not null;
alter table public.tu_payout_requests drop constraint if exists tu_payout_requests_user_id_fkey;
alter table public.tu_payout_requests add constraint tu_payout_requests_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete set null;
create table if not exists public.tu_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  reference_id text not null unique,
  account_hash text not null,
  status text not null check (status in ('IN_PROGRESS','COMPLETED','FAILED')),
  requested_via text not null check (requested_via in ('APP_SETTINGS','PUBLIC_WEB_PORTAL')),
  removed_items_summary jsonb not null default '{}'::jsonb,
  failure_reason text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists idx_tu_deletion_requests_account_status on public.tu_deletion_requests(account_hash,status,created_at desc);
alter table public.tu_deletion_requests enable row level security;