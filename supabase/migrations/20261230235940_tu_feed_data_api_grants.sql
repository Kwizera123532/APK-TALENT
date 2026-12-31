-- Talent Unbound: least-privilege Data API grants for the production feed.
-- Project: zrrswraouvjceoacrkhw
-- Existing RLS policies are intentionally preserved and remain enabled.
-- Public/guest reads are limited by existing public-row policies on posts/profiles.
-- Follow, like, and comment rows remain authenticated-only and RLS-filtered.

grant select on table public.tu_posts to anon;
grant select on table public.tu_profiles to anon;

grant select, insert, delete on table public.tu_follows to authenticated;
grant select, insert, delete on table public.tu_likes to authenticated;
grant select, insert, delete on table public.tu_comments to authenticated;

notify pgrst, 'reload schema';
