-- Persist a single pinned comment per post. Only the post owner can change it.
alter table public.tu_posts
  add column if not exists pinned_comment_id uuid
  references public.tu_comments(id) on delete set null;

create or replace function public.tu_toggle_pinned_comment(
  p_post_id uuid,
  p_comment_id uuid
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_pinned uuid;
begin
  if not exists (
    select 1 from public.tu_posts
    where id = p_post_id and author_id = auth.uid()
  ) then
    raise exception 'Only the post owner can pin a comment';
  end if;

  if p_comment_id is not null and not exists (
    select 1 from public.tu_comments
    where id = p_comment_id and post_id = p_post_id
  ) then
    raise exception 'Comment does not belong to this post';
  end if;

  update public.tu_posts
  set pinned_comment_id = case
    when pinned_comment_id = p_comment_id then null
    else p_comment_id
  end
  where id = p_post_id
  returning pinned_comment_id into v_pinned;

  return v_pinned;
end;
$$;

revoke all on function public.tu_toggle_pinned_comment(uuid, uuid) from public, anon;
grant execute on function public.tu_toggle_pinned_comment(uuid, uuid) to authenticated;
