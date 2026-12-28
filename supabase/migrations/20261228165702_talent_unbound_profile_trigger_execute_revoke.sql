-- Prevent direct RPC invocation of the profile-creation trigger function.
-- The function remains callable by PostgreSQL when its auth.users trigger fires.
revoke all on function public.tu_create_profile_for_new_user() from public, anon, authenticated;
