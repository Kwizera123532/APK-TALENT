drop policy if exists tu_reports_read_own on public.tu_reports;
alter function public.tu_claim_super_admin_bootstrap(uuid,text,text) set search_path = '';
alter function public.tu_current_user_role() set search_path = '';
alter function public.tu_is_admin() set search_path = '';
alter function public.tu_is_moderator() set search_path = '';
alter function public.tu_is_super_admin() set search_path = '';
alter function public.tu_prevent_audit_log_mutation() set search_path = '';