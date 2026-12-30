-- Persist public creator profile fields in Supabase rather than local browser state.
alter table public.tu_profiles
  add column if not exists category text not null default 'Creator',
  add column if not exists website_url text,
  add column if not exists location text;

notify pgrst, 'reload schema';
