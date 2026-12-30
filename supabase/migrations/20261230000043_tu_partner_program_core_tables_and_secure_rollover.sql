create table if not exists public.tu_age_identity_verifications (
  user_id uuid primary key references auth.users(id) on delete cascade,
  birth_date date,
  is_adult_declared boolean not null default false,
  identity_status text not null default 'UNVERIFIED'
    check (identity_status in ('UNVERIFIED','PENDING','VERIFIED','REJECTED','SUSPENDED')),
  document_country text,
  provider_name text,
  provider_reference text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  rejection_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.tu_age_identity_verifications enable row level security;
drop policy if exists tu_age_identity_owner_read on public.tu_age_identity_verifications;
create policy tu_age_identity_owner_read on public.tu_age_identity_verifications
  for select to authenticated using (auth.uid() = user_id or public.tu_is_admin());
drop policy if exists tu_age_identity_owner_insert on public.tu_age_identity_verifications;
create policy tu_age_identity_owner_insert on public.tu_age_identity_verifications
  for insert to authenticated with check (auth.uid() = user_id and identity_status in ('UNVERIFIED','PENDING'));
drop policy if exists tu_age_identity_admin_update on public.tu_age_identity_verifications;
create policy tu_age_identity_admin_update on public.tu_age_identity_verifications
  for update to authenticated using (public.tu_is_admin()) with check (public.tu_is_admin());

create table if not exists public.tu_qualification_periods (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  window_start timestamptz not null default now(),
  window_end timestamptz not null default (now() + interval '3 months'),
  followers_snapshot integer not null default 0 check (followers_snapshot >= 0),
  period_qualified_views integer not null default 0 check (period_qualified_views >= 0),
  target_followers integer not null default 10000,
  target_qualified_views integer not null default 200000,
  status text not null default 'ACTIVE' check (status in ('ACTIVE','QUALIFIED','EXPIRED_RESET','SUSPENDED')),
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_tu_qualification_periods_user_status on public.tu_qualification_periods(user_id,status,window_end desc);
alter table public.tu_qualification_periods enable row level security;
drop policy if exists tu_qualification_periods_owner_read on public.tu_qualification_periods;
create policy tu_qualification_periods_owner_read on public.tu_qualification_periods
  for select to authenticated using (auth.uid() = user_id or public.tu_is_admin());

create table if not exists public.tu_partner_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  qualification_period_id uuid references public.tu_qualification_periods(id) on delete set null,
  followers_at_apply integer not null default 0 check (followers_at_apply >= 0),
  qualified_views_at_apply integer not null default 0 check (qualified_views_at_apply >= 0),
  payment_account_verified boolean not null default false,
  identity_verified boolean not null default false,
  status text not null default 'PENDING' check (status in ('PENDING','INFO_REQUESTED','APPROVED','REJECTED','SUSPENDED')),
  decision_reason text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_tu_partner_applications_status on public.tu_partner_applications(status,created_at desc);
alter table public.tu_partner_applications enable row level security;
drop policy if exists tu_partner_applications_owner_read on public.tu_partner_applications;
create policy tu_partner_applications_owner_read on public.tu_partner_applications
  for select to authenticated using (auth.uid() = user_id or public.tu_is_admin());

create table if not exists public.tu_qualified_view_events (
  id uuid primary key default gen_random_uuid(),
  post_id text not null,
  creator_id uuid not null references auth.users(id) on delete cascade,
  viewer_hash text not null,
  viewer_country text not null default 'ZZ',
  watch_duration_ms integer not null default 0 check (watch_duration_ms >= 0),
  dedup_key text not null unique,
  view_classification text not null check (view_classification in ('ORDINARY','QUALIFIED','INVALID_BOT','INVALID_DUPLICATE','INVALID_SHORT')),
  ad_impression boolean not null default false,
  monetized_ad_impression boolean not null default false,
  fraud_score numeric(5,2) not null default 0,
  estimated_revenue_usd numeric(12,6) not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists idx_tu_qviews_creator_date on public.tu_qualified_view_events(creator_id,view_classification,created_at desc);
alter table public.tu_qualified_view_events enable row level security;
drop policy if exists tu_qualified_view_events_owner_read on public.tu_qualified_view_events;
create policy tu_qualified_view_events_owner_read on public.tu_qualified_view_events
  for select to authenticated using (auth.uid() = creator_id or public.tu_is_admin());

create or replace function public.tu_rollover_qualification_period(p_user_id uuid, p_followers integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_active public.tu_qualification_periods%rowtype;
  v_followers integer;
  v_new_id uuid;
begin
  if p_user_id is null then raise exception 'User required'; end if;
  select count(*)::integer into v_followers from public.tu_follows where followed_id = p_user_id;
  select * into v_active from public.tu_qualification_periods
    where user_id = p_user_id and status = 'ACTIVE'
    order by window_end desc limit 1 for update;
  if found and v_active.window_end <= now() then
    update public.tu_qualification_periods set
      status = case when v_active.period_qualified_views >= v_active.target_qualified_views
        and v_followers >= v_active.target_followers then 'QUALIFIED' else 'EXPIRED_RESET' end,
      followers_snapshot = v_followers, closed_at = now(), updated_at = now()
    where id = v_active.id;
    insert into public.tu_qualification_periods(user_id,window_start,window_end,followers_snapshot,period_qualified_views,status)
      values(p_user_id,now(),now()+interval '3 months',v_followers,0,'ACTIVE') returning id into v_new_id;
    return v_new_id;
  elsif not found then
    insert into public.tu_qualification_periods(user_id,window_start,window_end,followers_snapshot,period_qualified_views,status)
      values(p_user_id,now(),now()+interval '3 months',v_followers,0,'ACTIVE') returning id into v_new_id;
    return v_new_id;
  end if;
  update public.tu_qualification_periods set followers_snapshot = v_followers, updated_at = now()
    where id = v_active.id;
  return v_active.id;
end;
$function$;
revoke all on function public.tu_rollover_qualification_period(uuid,integer) from public, anon, authenticated;
grant execute on function public.tu_rollover_qualification_period(uuid,integer) to service_role;