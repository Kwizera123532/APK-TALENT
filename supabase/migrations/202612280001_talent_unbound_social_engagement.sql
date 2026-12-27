-- Talent Unbound social engagement foundation.
-- Apply after the core and post-likes migrations. All objects remain tu_-isolated.
create table if not exists public.tu_saved_posts (
  user_id uuid not null references auth.users(id) on delete cascade,
  post_id uuid not null references public.tu_posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
create index if not exists tu_saved_posts_user_created_idx on public.tu_saved_posts(user_id, created_at desc);
alter table public.tu_saved_posts enable row level security;
drop policy if exists tu_saved_posts_owner_all on public.tu_saved_posts;
create policy tu_saved_posts_owner_all on public.tu_saved_posts
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create table if not exists public.tu_post_views (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.tu_posts(id) on delete cascade,
  viewer_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists tu_post_views_post_created_idx on public.tu_post_views(post_id, created_at desc);
create index if not exists tu_post_views_viewer_created_idx on public.tu_post_views(viewer_id, created_at desc);
alter table public.tu_post_views enable row level security;
drop policy if exists tu_post_views_insert_self on public.tu_post_views;
create policy tu_post_views_insert_self on public.tu_post_views
  for insert to authenticated with check (
    viewer_id = auth.uid() and exists (
      select 1 from public.tu_posts p where p.id = post_id and p.visibility = 'public'
    )
  );
drop policy if exists tu_post_views_read_author on public.tu_post_views;
create policy tu_post_views_read_author on public.tu_post_views
  for select to authenticated using (
    exists (select 1 from public.tu_posts p where p.id = post_id and p.author_id = auth.uid())
    or viewer_id = auth.uid()
  );

create table if not exists public.tu_post_shares (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.tu_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  destination text not null default 'copy_link' check (destination in ('copy_link','message','external')),
  created_at timestamptz not null default now()
);
create index if not exists tu_post_shares_post_created_idx on public.tu_post_shares(post_id, created_at desc);
alter table public.tu_post_shares enable row level security;
drop policy if exists tu_post_shares_insert_self on public.tu_post_shares;
create policy tu_post_shares_insert_self on public.tu_post_shares
  for insert to authenticated with check (
    user_id = auth.uid() and exists (
      select 1 from public.tu_posts p where p.id = post_id and p.visibility = 'public'
    )
  );
drop policy if exists tu_post_shares_read_author on public.tu_post_shares;
create policy tu_post_shares_read_author on public.tu_post_shares
  for select to authenticated using (
    user_id = auth.uid() or exists (
      select 1 from public.tu_posts p where p.id = post_id and p.author_id = auth.uid()
    )
  );

create table if not exists public.tu_stories (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  media_path text,
  text_content text not null default '' check (char_length(text_content) <= 500),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  check (expires_at > created_at)
);
create index if not exists tu_stories_active_idx on public.tu_stories(expires_at desc);
alter table public.tu_stories enable row level security;
drop policy if exists tu_stories_read_active on public.tu_stories;
create policy tu_stories_read_active on public.tu_stories
  for select to anon, authenticated using (
    expires_at > now() and exists (
      select 1 from public.tu_profiles pr where pr.id = author_id and pr.visibility = 'public'
    )
  );
drop policy if exists tu_stories_owner_insert on public.tu_stories;
create policy tu_stories_owner_insert on public.tu_stories
  for insert to authenticated with check (author_id = auth.uid());
drop policy if exists tu_stories_owner_delete on public.tu_stories;
create policy tu_stories_owner_delete on public.tu_stories
  for delete to authenticated using (author_id = auth.uid());

-- Public media for active stories from public profiles can be viewed by guests.
-- The bucket remains private; this narrowly scoped policy exposes only media
-- paths currently referenced by an unexpired story from a public profile.
drop policy if exists tu_media_active_public_story_read on storage.objects;
create policy tu_media_active_public_story_read on storage.objects
  for select to anon, authenticated using (
    bucket_id = 'tu-media' and exists (
      select 1
      from public.tu_stories s
      join public.tu_profiles pr on pr.id = s.author_id
      where s.media_path = storage.objects.name
        and s.expires_at > now()
        and pr.visibility = 'public'
    )
  );

create table if not exists public.tu_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  kind text not null check (kind in ('LIKE','COMMENT','FOLLOW','SYSTEM')),
  body text not null default '' check (char_length(body) <= 500),
  target_id uuid,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists tu_notifications_recipient_created_idx
  on public.tu_notifications(recipient_id, created_at desc);
alter table public.tu_notifications enable row level security;
drop policy if exists tu_notifications_read_own on public.tu_notifications;
create policy tu_notifications_read_own on public.tu_notifications
  for select to authenticated using (recipient_id = auth.uid());
drop policy if exists tu_notifications_update_own on public.tu_notifications;
create policy tu_notifications_update_own on public.tu_notifications
  for update to authenticated using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());

create table if not exists public.tu_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('POST','PROFILE','COMMENT','LIVE')),
  target_id uuid not null,
  reason text not null check (char_length(reason) between 3 and 1000),
  status text not null default 'OPEN' check (status in ('OPEN','REVIEWED','RESOLVED')),
  created_at timestamptz not null default now()
);
create index if not exists tu_reports_status_created_idx on public.tu_reports(status, created_at desc);
alter table public.tu_reports enable row level security;
drop policy if exists tu_reports_insert_self on public.tu_reports;
create policy tu_reports_insert_self on public.tu_reports
  for insert to authenticated with check (reporter_id = auth.uid());
drop policy if exists tu_reports_read_own on public.tu_reports;
create policy tu_reports_read_own on public.tu_reports
  for select to authenticated using (reporter_id = auth.uid());
-- Moderation review stays server-side until a trusted admin-role table/RPC is deployed.

create or replace function public.tu_notify_post_engagement()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  post_author uuid;
  notification_kind text;
  notification_body text;
  notification_target uuid;
  engagement_actor uuid;
begin
  if tg_table_name = 'tu_post_likes' then
    select author_id into post_author from public.tu_posts where id = new.post_id;
    notification_kind := 'LIKE';
    notification_body := 'Someone liked your post.';
    notification_target := new.post_id;
    engagement_actor := new.user_id;
  elsif tg_table_name = 'tu_comments' then
    select author_id into post_author from public.tu_posts where id = new.post_id;
    notification_kind := 'COMMENT';
    notification_body := left(new.body, 160);
    notification_target := new.post_id;
    engagement_actor := new.author_id;
  else
    post_author := new.followed_id;
    notification_kind := 'FOLLOW';
    notification_body := 'Someone followed you.';
    notification_target := new.follower_id;
    engagement_actor := new.follower_id;
  end if;
  if post_author is not null and post_author <> engagement_actor then
    insert into public.tu_notifications(recipient_id, actor_id, kind, body, target_id)
    values (
      post_author,
      engagement_actor,
      notification_kind,
      notification_body,
      notification_target
    );
  end if;
  return new;
end;
$$;

drop trigger if exists tu_notify_like on public.tu_post_likes;
create trigger tu_notify_like after insert on public.tu_post_likes
  for each row execute function public.tu_notify_post_engagement();
drop trigger if exists tu_notify_comment on public.tu_comments;
create trigger tu_notify_comment after insert on public.tu_comments
  for each row execute function public.tu_notify_post_engagement();
drop trigger if exists tu_notify_follow on public.tu_follows;
create trigger tu_notify_follow after insert on public.tu_follows
  for each row execute function public.tu_notify_post_engagement();

revoke all on function public.tu_notify_post_engagement() from public;
