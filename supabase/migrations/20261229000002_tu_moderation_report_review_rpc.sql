alter table public.tu_reports
  add column if not exists reviewed_by uuid references auth.users(id) on delete set null,
  add column if not exists reviewed_at timestamptz,
  add column if not exists resolution_notes text;

drop policy if exists tu_reports_moderator_read on public.tu_reports;
create policy tu_reports_moderator_read
  on public.tu_reports
  for select
  to authenticated
  using (reporter_id = (select auth.uid()) or public.tu_is_moderator());

create or replace function public.tu_moderate_report(
  p_report_id uuid,
  p_status text,
  p_resolution_notes text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.tu_is_moderator() then
    raise exception 'Moderator permission required' using errcode = '42501';
  end if;
  if p_status not in ('RESOLVED', 'DISMISSED', 'REVIEWING') then
    raise exception 'Invalid moderation status' using errcode = '22023';
  end if;
  update public.tu_reports
     set status = p_status,
         reviewed_by = auth.uid(),
         reviewed_at = now(),
         resolution_notes = left(nullif(trim(coalesce(p_resolution_notes, '')), ''), 300)
   where id = p_report_id;
  if not found then
    raise exception 'Report not found' using errcode = 'P0002';
  end if;
end;
$$;
revoke all on function public.tu_moderate_report(uuid, text, text) from public, anon;
grant execute on function public.tu_moderate_report(uuid, text, text) to authenticated;
