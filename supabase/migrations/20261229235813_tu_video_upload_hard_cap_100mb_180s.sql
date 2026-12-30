create or replace function public.tu_consume_video_upload_quota(
  p_object_key text,
  p_size_bytes bigint,
  p_duration_seconds numeric
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_premium boolean := false;
  v_count integer := 0;
  v_max_bytes bigint := 104857600; -- hard maximum 100 MiB for every account tier
  v_max_seconds integer := 180; -- hard maximum 3 minutes for every account tier
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_object_key is null or length(p_object_key) > 512
     or p_size_bytes is null or p_size_bytes < 1
     or p_duration_seconds is null or p_duration_seconds <= 0 then
    raise exception 'Invalid upload metadata' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));

  select exists (
    select 1 from public.tu_video_entitlements e
    where e.user_id = v_user_id
      and e.status = 'active'
      and (e.premium_until is null or e.premium_until > now())
  ) into v_premium;

  if p_size_bytes > v_max_bytes then
    raise exception 'Video exceeds the 100 MB maximum upload size' using errcode = '22023';
  end if;
  if p_duration_seconds > v_max_seconds then
    raise exception 'Video exceeds the 180-second maximum duration' using errcode = '22023';
  end if;

  if not v_premium then
    select count(*)::integer into v_count
    from public.tu_video_upload_usage u
    where u.user_id = v_user_id
      and u.created_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
    if v_count >= 3 then
      raise exception 'Daily video upload limit reached (3 videos per UTC day)' using errcode = 'P0001';
    end if;
  end if;

  insert into public.tu_video_upload_usage(user_id, object_key, size_bytes, duration_seconds)
  values (v_user_id, p_object_key, p_size_bytes, p_duration_seconds)
  on conflict (object_key) do nothing;

  return jsonb_build_object('ok', true, 'premium', v_premium, 'uploads_used_today', v_count + 1,
    'max_bytes', v_max_bytes, 'max_duration_seconds', v_max_seconds);
end;
$function$;

create or replace function public.tu_get_video_upload_policy()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_premium boolean := false;
  v_count integer := 0;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  select exists (
    select 1 from public.tu_video_entitlements e
    where e.user_id = v_user_id
      and e.status = 'active'
      and (e.premium_until is null or e.premium_until > now())
  ) into v_premium;
  if not v_premium then
    select count(*)::integer into v_count
    from public.tu_video_upload_usage u
    where u.user_id = v_user_id
      and u.created_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
  end if;
  return jsonb_build_object(
    'premium', v_premium,
    'max_bytes', 104857600,
    'max_duration_seconds', 180,
    'daily_limit', case when v_premium then null else 3 end,
    'uploads_used_today', v_count,
    'uploads_remaining_today', case when v_premium then null else greatest(0, 3 - v_count) end
  );
end;
$function$;