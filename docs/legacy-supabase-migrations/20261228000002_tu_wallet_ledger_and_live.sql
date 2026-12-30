-- =============================================================================
-- TALENT UNBOUND — Server-Controlled Wallet Ledger, Payouts & LIVE Architecture
-- Dedicated Project: zrrswraouvjceoacrkhw (NEVER run on GRSEI project!)
-- Live money movement stays DISABLED until payment provider is verified.
-- =============================================================================

-- 1. Immutable Double-Entry-Style Wallet Ledger (balances computed server-side!)
create table if not exists public.tu_wallet_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  reference_id text unique not null,
  idempotency_key text unique,
  entry_type text not null check (entry_type in (
    'DEPOSIT',
    'EARNING',
    'GIFT_SENT',
    'GIFT_RECEIVED',
    'SOUND_CAMPAIGN_FUND',
    'SOUND_REWARD',
    'PLATFORM_FEE',
    'REFUND',
    'WITHDRAWAL_HOLD',
    'WITHDRAWAL_PAID',
    'WITHDRAWAL_REVERSAL',
    'ADMIN_ADJUSTMENT'
  )),
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  amount_cents bigint not null, -- signed: credit positive, debit negative
  platform_fee_cents bigint not null default 0 check (platform_fee_cents >= 0),
  provider_fee_cents bigint not null default 0 check (provider_fee_cents >= 0),
  status text not null default 'COMPLETED' check (status in ('PENDING', 'COMPLETED', 'FAILED', 'REVERSED')),
  description text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_tu_wallet_ledger_user on public.tu_wallet_ledger(user_id, created_at desc);
create index if not exists idx_tu_wallet_ledger_type on public.tu_wallet_ledger(entry_type);

-- Computed Wallet Balances View (NEVER trust client-supplied balances)
create or replace view public.tu_wallet_balances
with (security_invoker = true) as
select
  user_id,
  currency,
  coalesce(sum(case when status = 'COMPLETED' then amount_cents else 0 end), 0)::bigint as available_cents,
  coalesce(sum(case when status = 'PENDING' then amount_cents else 0 end), 0)::bigint as pending_cents,
  coalesce(sum(case when status = 'COMPLETED' and entry_type in ('EARNING', 'GIFT_RECEIVED', 'SOUND_REWARD') then amount_cents else 0 end), 0)::bigint as total_earnings_cents,
  coalesce(sum(case when status = 'COMPLETED' and entry_type = 'GIFT_RECEIVED' then amount_cents else 0 end), 0)::bigint as total_gifts_received_cents,
  coalesce(sum(case when status = 'COMPLETED' then platform_fee_cents else 0 end), 0)::bigint as total_platform_fees_cents
from public.tu_wallet_ledger
where user_id is not null
group by user_id, currency;

-- 2. Webhook Deduplication Table
create table if not exists public.tu_webhook_events (
  event_id text primary key,
  provider text not null,
  event_type text not null,
  signature_verified boolean not null default false,
  processed_at timestamptz not null default now(),
  payload_hash text not null
);

-- 3. Payout Requests (15% platform service fee clearly split from provider fee)
create table if not exists public.tu_payout_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  idempotency_key text unique not null,
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  gross_amount_cents bigint not null check (gross_amount_cents >= 100),
  platform_fee_rate numeric(5,4) not null default 0.1500,
  platform_fee_cents bigint not null check (platform_fee_cents >= 0),
  provider_fee_cents bigint not null default 0 check (provider_fee_cents >= 0),
  net_payout_cents bigint not null check (net_payout_cents > 0),
  destination_masked text not null,
  provider_reference text,
  status text not null default 'PENDING_REVIEW'
    check (status in ('PENDING_REVIEW', 'APPROVED', 'PROCESSING', 'PAID', 'FAILED', 'REVERSED')),
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_tu_payouts_user on public.tu_payout_requests(user_id, created_at desc);
create index if not exists idx_tu_payouts_status on public.tu_payout_requests(status);

-- 4. LIVE Sessions & Server-Validated Gift Catalog
create table if not exists public.tu_live_sessions (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references auth.users(id) on delete cascade,
  room_name text unique not null,
  title text not null,
  category text not null default 'Talent',
  provider text not null default 'livekit',
  status text not null default 'CREATED' check (status in ('CREATED', 'LIVE', 'ENDED', 'TERMINATED')),
  viewer_count integer not null default 0 check (viewer_count >= 0),
  is_adult boolean not null default false,
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_tu_live_sessions_status on public.tu_live_sessions(status, created_at desc);

create table if not exists public.tu_gift_catalog (
  id text primary key,
  name text not null,
  emoji text not null,
  price_cents bigint not null check (price_cents > 0),
  active boolean not null default true,
  sort_order integer not null default 0
);

insert into public.tu_gift_catalog (id, name, emoji, price_cents, active, sort_order) values
  ('rose', 'Rose', '🌹', 50, true, 1),
  ('mic', 'Mic Drop', '🎤', 200, true, 2),
  ('spotlight', 'Spotlight', '✨', 500, true, 3),
  ('crown', 'Golden Crown', '👑', 2000, true, 4),
  ('trophy', 'Diamond Trophy', '🏆', 5000, true, 5)
on conflict (id) do nothing;

-- 5. Atomic Server-Side Gift Transaction RPC (validates catalog price, prevents negative balance & duplicates)
create or replace function public.tu_send_gift_atomic(
  p_stream_id uuid,
  p_gift_id text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_sender uuid := auth.uid();
  v_enabled boolean;
  v_fee_rate numeric(5,4);
  v_host uuid;
  v_status text;
  v_price bigint;
  v_gift_name text;
  v_balance bigint;
  v_fee bigint;
  v_net bigint;
begin
  if v_sender is null then
    return jsonb_build_object('ok', false, 'error', 'Authentication required');
  end if;

  select live_payments_enabled, platform_fee_rate
    into v_enabled, v_fee_rate
    from public.tu_platform_settings where id = 'default';

  if not coalesce(v_enabled, false) then
    return jsonb_build_object('ok', false, 'error', 'Live paid gifts are disabled until payment provider verification is complete.');
  end if;

  if exists (select 1 from public.tu_wallet_ledger where idempotency_key = p_idempotency_key) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  select host_id, status into v_host, v_status
    from public.tu_live_sessions where id = p_stream_id;

  if v_host is null or v_status <> 'LIVE' then
    return jsonb_build_object('ok', false, 'error', 'LIVE session is not active.');
  end if;

  select price_cents, name into v_price, v_gift_name
    from public.tu_gift_catalog where id = p_gift_id and active = true;

  if v_price is null then
    return jsonb_build_object('ok', false, 'error', 'Invalid gift item.');
  end if;

  -- Serialize concurrent spends for sender
  perform pg_advisory_xact_lock(hashtext(v_sender::text));

  select coalesce(sum(case when status = 'COMPLETED' then amount_cents else 0 end), 0)::bigint
    into v_balance
    from public.tu_wallet_ledger
    where user_id = v_sender and currency = 'USD';

  if v_balance < v_price then
    return jsonb_build_object('ok', false, 'error', 'Insufficient wallet balance.');
  end if;

  v_fee := round(v_price * coalesce(v_fee_rate, 0.1500));
  v_net := v_price - v_fee;

  insert into public.tu_wallet_ledger (
    user_id, reference_id, idempotency_key, entry_type, currency,
    amount_cents, platform_fee_cents, status, description
  ) values (
    v_sender, 'gs_' || gen_random_uuid()::text, p_idempotency_key,
    'GIFT_SENT', 'USD', -v_price, 0, 'COMPLETED',
    'Sent virtual gift: ' || v_gift_name
  );

  insert into public.tu_wallet_ledger (
    user_id, reference_id, idempotency_key, entry_type, currency,
    amount_cents, platform_fee_cents, status, description
  ) values (
    v_host, 'gr_' || gen_random_uuid()::text, p_idempotency_key || ':credit',
    'GIFT_RECEIVED', 'USD', v_net, v_fee, 'COMPLETED',
    'Received virtual gift: ' || v_gift_name || ' (85% net after 15% platform fee)'
  );

  return jsonb_build_object(
    'ok', true,
    'gross_cents', v_price,
    'platform_fee_cents', v_fee,
    'net_cents', v_net
  );
end;
$$;

-- 6. RLS on Wallet, Payouts, Webhooks, LIVE & Gift Catalog
alter table public.tu_wallet_ledger enable row level security;
alter table public.tu_webhook_events enable row level security;
alter table public.tu_payout_requests enable row level security;
alter table public.tu_live_sessions enable row level security;
alter table public.tu_gift_catalog enable row level security;

-- Wallet ledger: owner/admin read ONLY. ZERO direct client INSERT/UPDATE/DELETE!
drop policy if exists "tu_wallet_ledger_read_own_or_admin" on public.tu_wallet_ledger;
create policy "tu_wallet_ledger_read_own_or_admin"
  on public.tu_wallet_ledger for select
  using (auth.uid() = user_id or public.tu_is_admin());

-- Webhook events: service_role only (no client policy)
-- Payout requests: owner/admin read only
drop policy if exists "tu_payouts_read_own_or_admin" on public.tu_payout_requests;
create policy "tu_payouts_read_own_or_admin"
  on public.tu_payout_requests for select
  using (auth.uid() = user_id or public.tu_is_admin());

-- Gift catalog: readable by everyone; writable only via service_role
drop policy if exists "tu_gift_catalog_read" on public.tu_gift_catalog;
create policy "tu_gift_catalog_read"
  on public.tu_gift_catalog for select
  using (active = true or public.tu_is_admin());

-- LIVE sessions: active streams readable publicly; host controls own
drop policy if exists "tu_live_sessions_read" on public.tu_live_sessions;
create policy "tu_live_sessions_read"
  on public.tu_live_sessions for select
  using (status = 'LIVE' or auth.uid() = host_id or public.tu_is_moderator());
