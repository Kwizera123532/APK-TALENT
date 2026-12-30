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
  v_max_bytes bigint := 104857600;
  v_max_seconds integer := 180;
  v_existing public.tu_video_upload_usage%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_object_key is null
     or length(p_object_key) > 512
     or left(p_object_key, length(v_user_id::text || '/videos/')) <> (v_user_id::text || '/videos/')
     or position('..' in p_object_key) > 0
     or p_size_bytes is null or p_size_bytes < 1
     or p_duration_seconds is null or p_duration_seconds <= 0 then
    raise exception 'Invalid upload metadata or object key' using errcode = '22023';
  end if;
  if p_size_bytes > v_max_bytes then
    raise exception 'Video exceeds the 100 MB maximum upload size' using errcode = '22023';
  end if;
  if p_duration_seconds > v_max_seconds then
    raise exception 'Video exceeds the 180-second maximum duration' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));

  select * into v_existing
  from public.tu_video_upload_usage u
  where u.user_id = v_user_id and u.object_key = p_object_key;
  if found then
    if v_existing.size_bytes <> p_size_bytes or v_existing.duration_seconds <> p_duration_seconds then
      raise exception 'Upload key already exists with different metadata' using errcode = '22023';
    end if;
    select count(*)::integer into v_count
    from public.tu_video_upload_usage u
    where u.user_id = v_user_id
      and u.created_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
    select exists (
      select 1 from public.tu_video_entitlements e
      where e.user_id = v_user_id and e.status = 'active'
        and (e.premium_until is null or e.premium_until > now())
    ) into v_premium;
    return jsonb_build_object('ok', true, 'duplicate', true, 'premium', v_premium,
      'uploads_used_today', v_count, 'max_bytes', v_max_bytes, 'max_duration_seconds', v_max_seconds);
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
    if v_count >= 3 then
      raise exception 'Daily video upload limit reached (3 videos per UTC day)' using errcode = 'P0001';
    end if;
  end if;

  insert into public.tu_video_upload_usage(user_id, object_key, size_bytes, duration_seconds)
  values (v_user_id, p_object_key, p_size_bytes, p_duration_seconds);

  return jsonb_build_object('ok', true, 'duplicate', false, 'premium', v_premium,
    'uploads_used_today', v_count + 1, 'max_bytes', v_max_bytes, 'max_duration_seconds', v_max_seconds);
end;
$function$;