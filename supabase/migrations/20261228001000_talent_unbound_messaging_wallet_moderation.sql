-- Additional Talent Unbound production domains.
-- All objects are TU-prefixed and isolated from GRSEI operational tables.
begin;

create table if not exists public.tu_conversations (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.tu_conversation_members (
  conversation_id uuid not null references public.tu_conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_read_at timestamptz,
  primary key (conversation_id,user_id)
);
create table if not exists public.tu_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.tu_conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 10000),
  created_at timestamptz not null default now(),
  edited_at timestamptz
);
create index if not exists tu_messages_conversation_created_idx on public.tu_messages(conversation_id,created_at);

create table if not exists public.tu_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  kind text not null check (kind in ('LIKE','COMMENT','FOLLOW','MESSAGE','SYSTEM')),
  entity_id uuid,
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists tu_notifications_recipient_created_idx on public.tu_notifications(recipient_id,created_at desc);

-- Immutable financial ledger: clients may read their own rows but cannot insert/update/delete.
create table if not exists public.tu_wallet_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  entry_type text not null check (entry_type in ('EARNING','PLATFORM_FEE','PAYOUT','REFUND','ADJUSTMENT')),
  amount_minor bigint not null check (amount_minor <> 0),
  currency char(3) not null,
  reference text not null unique,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists tu_wallet_ledger_user_created_idx on public.tu_wallet_ledger(user_id,created_at desc);

create table if not exists public.tu_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('USER','POST','COMMENT','MESSAGE','LIVE')),
  target_id uuid not null,
  reason text not null check (char_length(reason) between 3 and 2000),
  status text not null default 'OPEN' check (status in ('OPEN','REVIEWING','RESOLVED','DISMISSED')),
  created_at timestamptz not null default now()
);

alter table public.tu_conversations enable row level security;
alter table public.tu_conversation_members enable row level security;
alter table public.tu_messages enable row level security;
alter table public.tu_notifications enable row level security;
alter table public.tu_wallet_ledger enable row level security;
alter table public.tu_reports enable row level security;

drop policy if exists "tu_conversations_member_read" on public.tu_conversations;
create policy "tu_conversations_member_read" on public.tu_conversations for select to authenticated using (exists (select 1 from public.tu_conversation_members m where m.conversation_id=id and m.user_id=auth.uid()));
drop policy if exists "tu_conversation_members_self_or_peer_read" on public.tu_conversation_members;
create policy "tu_conversation_members_self_or_peer_read" on public.tu_conversation_members for select to authenticated using (exists (select 1 from public.tu_conversation_members m where m.conversation_id=tu_conversation_members.conversation_id and m.user_id=auth.uid()));
drop policy if exists "tu_messages_member_read" on public.tu_messages;
create policy "tu_messages_member_read" on public.tu_messages for select to authenticated using (exists (select 1 from public.tu_conversation_members m where m.conversation_id=tu_messages.conversation_id and m.user_id=auth.uid()));
drop policy if exists "tu_messages_sender_member_insert" on public.tu_messages;
create policy "tu_messages_sender_member_insert" on public.tu_messages for insert to authenticated with check (sender_id=auth.uid() and exists (select 1 from public.tu_conversation_members m where m.conversation_id=tu_messages.conversation_id and m.user_id=auth.uid()));
drop policy if exists "tu_messages_sender_update" on public.tu_messages;
create policy "tu_messages_sender_update" on public.tu_messages for update to authenticated using (sender_id=auth.uid()) with check (sender_id=auth.uid());
drop policy if exists "tu_messages_sender_delete" on public.tu_messages;
create policy "tu_messages_sender_delete" on public.tu_messages for delete to authenticated using (sender_id=auth.uid());

drop policy if exists "tu_notifications_read_own" on public.tu_notifications;
create policy "tu_notifications_read_own" on public.tu_notifications for select to authenticated using (recipient_id=auth.uid());
drop policy if exists "tu_notifications_update_own" on public.tu_notifications;
create policy "tu_notifications_update_own" on public.tu_notifications for update to authenticated using (recipient_id=auth.uid()) with check (recipient_id=auth.uid());
drop policy if exists "tu_wallet_read_own" on public.tu_wallet_ledger;
create policy "tu_wallet_read_own" on public.tu_wallet_ledger for select to authenticated using (user_id=auth.uid());
drop policy if exists "tu_reports_insert_own" on public.tu_reports;
create policy "tu_reports_insert_own" on public.tu_reports for insert to authenticated with check (reporter_id=auth.uid());
drop policy if exists "tu_reports_read_own" on public.tu_reports;
create policy "tu_reports_read_own" on public.tu_reports for select to authenticated using (reporter_id=auth.uid());

-- Explicitly revoke client-side writes to the financial ledger. Server-side
-- trusted functions/service role must own all financial posting operations.
revoke insert, update, delete on public.tu_wallet_ledger from anon, authenticated;

commit;
