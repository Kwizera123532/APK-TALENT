-- Talent Unbound: allow the private R2 media Edge Function to persist verified posts.
-- The function uses the server-only service_role client for create_post and reads the
-- inserted row with .select(). RLS remains enabled; service_role credentials stay server-side.
GRANT INSERT, SELECT ON TABLE public.tu_posts TO service_role;

NOTIFY pgrst, 'reload schema';
