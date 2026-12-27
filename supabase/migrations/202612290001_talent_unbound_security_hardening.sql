-- Talent Unbound security hardening.
-- Apply after the core, post-likes, and social-engagement migrations.
-- All objects are isolated from GRSEI application tables.

-- A role registry with no client-side write path. Provision roles only through
-- trusted operator SQL / service-role server code after verifying the operator.
create table if not exists public.tu_user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('admin', 'moderator', 'support')),
  granted_at timestamptz not null default now(),
  granted_by uuid references auth.users(id) on delete set null,
  primary key (user_id, role)
);

alter table public.tu_user_roles enable row level security;
drop policy if exists tu_user_roles_read_self on public.tu_user_roles;
create policy tu_user_roles_read_self on public.tu_user_roles
  for select to authenticated using (user_id = auth.uid());

revoke all on table public.tu_user_roles from anon, authenticated;
grant select on table public.tu_user_roles to authenticated;
-- No INSERT/UPDATE/DELETE grants or policies for anon/authenticated.
-- Supabase service_role bypasses RLS; never expose its key in browser code.

create or replace function public.tu_is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.tu_user_roles r
    where r.user_id = (select auth.uid())
      and r.role = 'admin'
  );
$$;

revoke all on function public.tu_is_admin() from public, anon;
grant execute on function public.tu_is_admin() to authenticated;

-- Notifications are user-readable, but a user may only set read_at.
-- Prevent recipients from editing actor, kind, message, target, or ownership.
revoke update on table public.tu_notifications from anon, authenticated;
grant update (read_at) on table public.tu_notifications to authenticated;


-- Enforce upload constraints at the Storage service as well as in the UI.
-- Client MIME metadata is not malware scanning; uploads still require
-- asynchronous content inspection before broad public distribution.
update storage.buckets
set file_size_limit = 104857600,
    allowed_mime_types = array[
      'image/jpeg', 'image/png', 'image/webp', 'image/gif',
      'video/mp4', 'video/webm', 'video/quicktime'
    ]
where id = 'tu-media';

-- Ensure the security registry itself cannot be modified by PUBLIC.
revoke all on table public.tu_user_roles from public;
revoke all on function public.tu_is_admin() from public;

comment on table public.tu_user_roles is
  'Talent Unbound trusted role registry. Provision only from trusted server/operator context.';
comment on function public.tu_is_admin() is
  'Returns whether the current authenticated user has the admin role; no caller-supplied user id.';
