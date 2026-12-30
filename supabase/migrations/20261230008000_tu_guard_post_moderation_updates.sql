-- Prevent ordinary creators from un-hiding their own moderated posts.
-- Admin workflows and service-role publishing/moderation functions remain allowed.

create or replace function public.tu_guard_post_moderation_updates()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if auth.role() = 'authenticated'
     and not public.tu_is_admin()
     and (
       new.moderation_status is distinct from old.moderation_status
       or new.removed_by_moderation is distinct from old.removed_by_moderation
     ) then
    raise exception 'Moderation fields are managed by authorized moderation workflows.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_tu_guard_post_moderation_updates on public.tu_posts;
create trigger trg_tu_guard_post_moderation_updates
  before update on public.tu_posts
  for each row
  execute function public.tu_guard_post_moderation_updates();

revoke all on function public.tu_guard_post_moderation_updates() from public, anon, authenticated;
