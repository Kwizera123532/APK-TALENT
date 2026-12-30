alter table public.tu_user_roles
  add column if not exists suspended boolean not null default false,
  add column if not exists suspended_reason text,
  add column if not exists updated_at timestamptz not null default now();

create table if not exists public.tu_platform_settings (
  id text primary key default 'default' check (id = 'default'),
  require_admin_mfa boolean not null default true,
  live_payments_enabled boolean not null default false,
  live_payouts_enabled boolean not null default false,
  live_streaming_enabled boolean not null default false,
  platform_fee_rate numeric(5,4) not null default 0.1500 check (platform_fee_rate between 0 and 1),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.tu_platform_settings enable row level security;
insert into public.tu_platform_settings(id) values ('default') on conflict (id) do nothing;

create table if not exists public.tu_live_sessions (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references auth.users(id) on delete cascade,
  room_name text not null unique,
  title text not null,
  category text not null default 'Talent',
  provider text not null default 'livekit',
  status text not null default 'CREATED' check (status in ('CREATED','LIVE','ENDED','TERMINATED')),
  viewer_count integer not null default 0 check (viewer_count >= 0),
  is_adult boolean not null default false,
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_tu_live_sessions_status on public.tu_live_sessions(status,created_at desc);
alter table public.tu_live_sessions enable row level security;
drop policy if exists tu_live_sessions_read on public.tu_live_sessions;
create policy tu_live_sessions_read on public.tu_live_sessions
  for select to authenticated using (status = 'LIVE' or auth.uid() = host_id or public.tu_is_moderator());

create table if not exists public.tu_payout_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  idempotency_key text not null unique,
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  gross_amount_cents bigint not null check (gross_amount_cents >= 100),
  platform_fee_rate numeric(5,4) not null default 0.1500 check (platform_fee_rate = 0.1500),
  platform_fee_cents bigint not null check (platform_fee_cents >= 0),
  provider_fee_cents bigint not null default 0 check (provider_fee_cents >= 0),
  net_payout_cents bigint not null check (net_payout_cents > 0),
  destination_masked text not null,
  provider_reference text,
  status text not null default 'PENDING_REVIEW'
    check (status in ('PENDING_REVIEW','APPROVED','PROCESSING','PAID','FAILED','REVERSED')),
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_tu_payout_requests_user on public.tu_payout_requests(user_id,created_at desc);
create index if not exists idx_tu_payout_requests_status on public.tu_payout_requests(status);
alter table public.tu_payout_requests enable row level security;
drop policy if exists tu_payout_requests_read_own_or_admin on public.tu_payout_requests;
create policy tu_payout_requests_read_own_or_admin on public.tu_payout_requests
  for select to authenticated using (auth.uid() = user_id or public.tu_is_admin());

create table if not exists public.tu_webhook_events (
  event_id text primary key,
  provider text not null,
  event_type text not null,
  signature_verified boolean not null default false,
  processed_at timestamptz not null default now(),
  payload_hash text not null
);
alter table public.tu_webhook_events enable row level security;

create table if not exists public.tu_gift_catalog (
  id text primary key,
  name text not null,
  emoji text not null,
  price_cents bigint not null check (price_cents > 0),
  active boolean not null default true,
  sort_order integer not null default 0
);
alter table public.tu_gift_catalog enable row level security;
drop policy if exists tu_gift_catalog_active_read on public.tu_gift_catalog;
create policy tu_gift_catalog_active_read on public.tu_gift_catalog
  for select to authenticated using (active = true or public.tu_is_admin());
insert into public.tu_gift_catalog(id,name,emoji,price_cents,active,sort_order) values
 ('rose','Rose','🌹',50,true,1),
 ('mic','Mic Drop','🎤',200,true,2),
 ('spotlight','Spotlight','✨',500,true,3),
 ('crown','Golden Crown','👑',2000,true,4),
 ('trophy','Diamond Trophy','🏆',5000,true,5)
on conflict (id) do nothing;