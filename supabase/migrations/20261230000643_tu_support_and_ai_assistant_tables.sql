create table if not exists public.tu_ai_support_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user','assistant','system_error')),
  content text not null,
  model_name text,
  created_at timestamptz not null default now()
);
create index if not exists idx_tu_ai_support_user on public.tu_ai_support_messages(user_id,created_at desc);
alter table public.tu_ai_support_messages enable row level security;
drop policy if exists tu_ai_support_owner_read on public.tu_ai_support_messages;
create policy tu_ai_support_owner_read on public.tu_ai_support_messages
  for select to authenticated using (auth.uid() = user_id or public.tu_is_admin());

create table if not exists public.tu_support_agents (
  id text primary key,
  display_name text not null unique,
  user_id uuid references auth.users(id) on delete set null,
  role_title text not null default 'Support Specialist',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.tu_support_agents enable row level security;
drop policy if exists tu_support_agents_authenticated_read on public.tu_support_agents;
create policy tu_support_agents_authenticated_read on public.tu_support_agents
  for select to authenticated using (auth.uid() is not null);
insert into public.tu_support_agents(id,display_name,role_title,is_active) values
 ('agent_sebastien','Sebastien','Lead Administrator & Support',true),
 ('agent_emedy','Emedy','Creator Support Specialist',true),
 ('agent_eduige','Eduige','Support & Safety Specialist',true),
 ('agent_imran','Imran','Payments & Trust Specialist',true),
 ('agent_espoir','Espoir','Community Support Specialist',true)
on conflict (id) do nothing;

create table if not exists public.tu_human_support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject text not null,
  category text not null default 'GENERAL',
  status text not null default 'OPEN' check (status in ('OPEN','ASSIGNED','WAITING_USER','RESOLVED','CLOSED')),
  assigned_agent_id text references public.tu_support_agents(id) on delete set null,
  assigned_agent_name text,
  priority text not null default 'NORMAL' check (priority in ('LOW','NORMAL','HIGH','URGENT')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz
);
create index if not exists idx_tu_support_tickets_user on public.tu_human_support_tickets(user_id,updated_at desc);
create index if not exists idx_tu_support_tickets_status on public.tu_human_support_tickets(status,updated_at desc);
alter table public.tu_human_support_tickets enable row level security;
drop policy if exists tu_support_tickets_owner_read on public.tu_human_support_tickets;
create policy tu_support_tickets_owner_read on public.tu_human_support_tickets
  for select to authenticated using (auth.uid() = user_id or public.tu_is_moderator());

create table if not exists public.tu_human_support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tu_human_support_tickets(id) on delete cascade,
  sender_type text not null check (sender_type in ('USER','AGENT','SYSTEM')),
  sender_id uuid references auth.users(id) on delete set null,
  sender_name text not null,
  body text not null check (char_length(body) between 1 and 2000),
  attachment_path text,
  delivery_status text not null default 'SENT' check (delivery_status in ('SENT','DELIVERED','READ')),
  created_at timestamptz not null default now()
);
create index if not exists idx_tu_support_messages_ticket on public.tu_human_support_messages(ticket_id,created_at);
alter table public.tu_human_support_messages enable row level security;
drop policy if exists tu_support_messages_ticket_read on public.tu_human_support_messages;
create policy tu_support_messages_ticket_read on public.tu_human_support_messages
  for select to authenticated using (
    exists (select 1 from public.tu_human_support_tickets t
      where t.id = ticket_id and (t.user_id = auth.uid() or public.tu_is_moderator()))
  );

create table if not exists public.tu_human_support_assignments (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tu_human_support_tickets(id) on delete cascade,
  previous_agent_name text,
  new_agent_name text not null,
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null check (action in ('ASSIGNED','TRANSFERRED','CLOSED','REOPENED')),
  note text,
  created_at timestamptz not null default now()
);
alter table public.tu_human_support_assignments enable row level security;
drop policy if exists tu_support_assignments_moderator_read on public.tu_human_support_assignments;
create policy tu_support_assignments_moderator_read on public.tu_human_support_assignments
  for select to authenticated using (public.tu_is_moderator());