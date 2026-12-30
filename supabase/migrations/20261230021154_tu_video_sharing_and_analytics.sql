-- =============================================================================
-- TALENT UNBOUND — Global Video Sharing, Analytics & Login OTP Storage
-- Dedicated Project: zrrswraouvjceoacrkhw
-- =============================================================================

-- Ensure the post fields used below exist even on databases applying this
-- migration before the later post-reconciliation migrations.
alter table public.tu_posts
  add column if not exists author_name text not null default 'Creator',
  add column if not exists author_handle text not null default '@creator',
  add column if not exists author_avatar text,
  add column if not exists sound_title text,
  add column if not exists likes_count integer not null default 0,
  add column if not exists comments_count integer not null default 0,
  add column if not exists views_count integer not null default 0,
  add column if not exists shares_count integer not null default 0,
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists moderation_status text not null default 'ACTIVE',
  add column if not exists removed_by_moderation boolean not null default false;

-- 1. Login OTP storage for `tu-email-login` (Resend sender: TALENT UNBOUND <noreply@grseirefugeesports.org>)
--    Strictly service_role only (zero anon/authenticated access).
create table if not exists public.tu_login_otps (
  email text primary key,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0 check (attempts >= 0 and attempts <= 5),
  created_at timestamptz not null default now()
);

alter table public.tu_login_otps enable row level security;
revoke all on table public.tu_login_otps from public, anon, authenticated;
grant select, insert, update, delete on table public.tu_login_otps to service_role;

-- 2. Real Video Share Events & Analytics
create table if not exists public.tu_video_share_events (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references public.tu_posts(id) on delete cascade,
  creator_id uuid not null,
  event_type text not null check (
    event_type in ('share_click', 'share_complete', 'copy_link', 'share_visit')
  ),
  destination text not null check (
    destination in (
      'native',
      'whatsapp',
      'facebook',
      'messenger',
      'telegram',
      'x',
      'reddit',
      'email',
      'sms',
      'copy_link',
      'instagram',
      'tiktok',
      'snapchat',
      'download_share',
      'landing_page',
      'other'
    )
  ),
  actor_user_id uuid references auth.users(id) on delete set null,
  anon_session_id text check (
    anon_session_id is null or anon_session_id ~ '^[a-zA-Z0-9_-]{8,64}$'
  ),
  idempotency_key text unique check (
    idempotency_key is null or (char_length(idempotency_key) >= 8 and char_length(idempotency_key) <= 128)
  ),
  created_at timestamptz not null default now()
);

create index if not exists idx_tu_video_share_events_video_created
  on public.tu_video_share_events (video_id, created_at desc);

create index if not exists idx_tu_video_share_events_creator_created
  on public.tu_video_share_events (creator_id, created_at desc);

create index if not exists idx_tu_video_share_events_ratelimit
  on public.tu_video_share_events (video_id, destination, event_type, created_at desc);

alter table public.tu_video_share_events enable row level security;

-- Public & authenticated clients CANNOT insert/update/delete share events directly.
-- All writes go through the rate-limited `tu-video-share` Edge Function (service_role).
revoke insert, update, delete on table public.tu_video_share_events from public, anon, authenticated;

-- Creators may inspect only their own videos' events; authorized admins may inspect platform-wide.
drop policy if exists "tu_video_share_events_owner_or_admin_select" on public.tu_video_share_events;
create policy "tu_video_share_events_owner_or_admin_select"
  on public.tu_video_share_events for select
  to authenticated
  using (
    creator_id = auth.uid()
    or public.tu_is_admin()
  );

grant select on table public.tu_video_share_events to authenticated;
grant all on table public.tu_video_share_events to service_role;

-- 3. Atomic, rate-limited, idempotent share event recorder (service_role only)
create or replace function public.tu_record_video_share_event(
  p_video_id uuid,
  p_event_type text,
  p_destination text,
  p_actor_user_id uuid default null,
  p_anon_session_id text default null,
  p_idempotency_key text default null
)
returns table (
  recorded boolean,
  duplicate boolean,
  rate_limited boolean,
  shares_count integer,
  reason text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_creator_id uuid;
  v_visibility text;
  v_removed boolean;
  v_shares integer;
  v_recent_count integer;
begin
  if p_event_type not in ('share_click', 'share_complete', 'copy_link', 'share_visit') then
    return query select false, false, false, 0, 'invalid_event_type';
    return;
  end if;

  if p_destination not in (
    'native','whatsapp','facebook','messenger','telegram','x','reddit',
    'email','sms','copy_link','instagram','tiktok','snapchat',
    'download_share','landing_page','other'
  ) then
    return query select false, false, false, 0, 'invalid_destination';
    return;
  end if;

  select p.author_id, p.visibility, p.removed_by_moderation, coalesce(p.shares_count, 0)
    into v_creator_id, v_visibility, v_removed, v_shares
  from public.tu_posts p
  where p.id = p_video_id;

  if v_creator_id is null then
    return query select false, false, false, 0, 'video_not_found';
    return;
  end if;

  -- Never record public share metrics or reveal existence of private/moderated videos
  if v_visibility <> 'public' or v_removed = true then
    return query select false, false, false, 0, 'video_unavailable';
    return;
  end if;

  -- Deduplicate explicit idempotency key
  if p_idempotency_key is not null and exists (
    select 1 from public.tu_video_share_events e
    where e.idempotency_key = p_idempotency_key
  ) then
    return query select false, true, false, v_shares, 'duplicate';
    return;
  end if;

  -- 15-second rate limit per actor/session + video + destination + event type
  if p_actor_user_id is not null or p_anon_session_id is not null then
    select count(*)
      into v_recent_count
    from public.tu_video_share_events e
    where e.video_id = p_video_id
      and e.destination = p_destination
      and e.event_type = p_event_type
      and e.created_at >= now() - interval '15 seconds'
      and (
        (p_actor_user_id is not null and e.actor_user_id = p_actor_user_id)
        or (p_anon_session_id is not null and e.anon_session_id = p_anon_session_id)
      );

    if v_recent_count > 0 then
      return query select false, false, true, v_shares, 'rate_limited';
      return;
    end if;
  end if;

  insert into public.tu_video_share_events (
    video_id,
    creator_id,
    event_type,
    destination,
    actor_user_id,
    anon_session_id,
    idempotency_key
  ) values (
    p_video_id,
    v_creator_id,
    p_event_type,
    p_destination,
    p_actor_user_id,
    p_anon_session_id,
    p_idempotency_key
  );

  -- Only increment visible shares_count for actual completed shares or copy-link actions
  -- (never inflate counts on share_visit or unconfirmed clicks).
  if p_event_type in ('share_complete', 'copy_link') then
    update public.tu_posts
      set shares_count = coalesce(shares_count, 0) + 1,
          updated_at = now()
    where id = p_video_id
    returning coalesce(shares_count, 0) into v_shares;
  end if;

  return query select true, false, false, v_shares, 'ok';
end;
$$;

revoke all on function public.tu_record_video_share_event(uuid, text, text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.tu_record_video_share_event(uuid, text, text, uuid, text, text) to service_role;

-- 4. Aggregated share analytics RPC (zero PII — creator-scoped or admin-wide)
create or replace function public.tu_get_video_share_analytics(
  p_creator_id uuid default null
)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with scoped as (
    select video_id, event_type, destination, created_at
    from public.tu_video_share_events
    where p_creator_id is null or creator_id = p_creator_id
  ),
  by_platform as (
    select destination, count(*)::integer as total
    from scoped
    where event_type in ('share_complete', 'copy_link', 'share_click')
    group by destination
  ),
  top_videos as (
    select
      s.video_id,
      coalesce(p.caption, '') as caption,
      coalesce(p.author_handle, '@creator') as author_handle,
      count(*) filter (where s.event_type in ('share_complete', 'copy_link'))::integer as shares,
      count(*) filter (where s.event_type = 'share_visit')::integer as visits
    from scoped s
    left join public.tu_posts p on p.id = s.video_id
    group by s.video_id, p.caption, p.author_handle
    order by shares desc, visits desc
    limit 10
  )
  select jsonb_build_object(
    'totalShares', coalesce((select count(*)::integer from scoped where event_type in ('share_complete', 'copy_link')), 0),
    'totalShareClicks', coalesce((select count(*)::integer from scoped where event_type = 'share_click'), 0),
    'totalCopyLinks', coalesce((select count(*)::integer from scoped where event_type = 'copy_link'), 0),
    'totalVisits', coalesce((select count(*)::integer from scoped where event_type = 'share_visit'), 0),
    'sharesByPlatform', coalesce((select jsonb_object_agg(destination, total) from by_platform), '{}'::jsonb),
    'topVideos', coalesce((select jsonb_agg(jsonb_build_object(
      'videoId', video_id,
      'caption', left(caption, 120),
      'authorHandle', author_handle,
      'shares', shares,
      'visits', visits
    )) from top_videos), '[]'::jsonb)
  );
$$;

revoke all on function public.tu_get_video_share_analytics(uuid) from public, anon, authenticated;
grant execute on function public.tu_get_video_share_analytics(uuid) to service_role;
