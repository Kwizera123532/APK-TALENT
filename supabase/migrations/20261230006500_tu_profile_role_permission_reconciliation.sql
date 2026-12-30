-- TALENT UNBOUND — reconcile role/profile permissions used by the authenticated app.
-- Existing RLS policies remain in force; grants only make those policies effective.

alter table public.tu_user_roles
  add column if not exists verified_creator boolean not null default false;

grant select, insert, update on table public.tu_profiles to authenticated;

notify pgrst, 'reload schema';
