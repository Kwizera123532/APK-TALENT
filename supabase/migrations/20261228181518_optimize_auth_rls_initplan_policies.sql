-- Optimize row-level security predicates by evaluating auth.uid() once per statement.
-- These are the exact policies flagged by the Supabase performance advisor.
DROP POLICY IF EXISTS tu_comments_delete_own ON public.tu_comments;
CREATE POLICY tu_comments_delete_own ON public.tu_comments
  AS PERMISSIVE FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = author_id);

DROP POLICY IF EXISTS tu_follows_delete_own ON public.tu_follows;
CREATE POLICY tu_follows_delete_own ON public.tu_follows
  AS PERMISSIVE FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = follower_id);

DROP POLICY IF EXISTS tu_likes_delete_own ON public.tu_likes;
CREATE POLICY tu_likes_delete_own ON public.tu_likes
  AS PERMISSIVE FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS tu_notifications_read_own ON public.tu_notifications;
CREATE POLICY tu_notifications_read_own ON public.tu_notifications
  AS PERMISSIVE FOR SELECT TO authenticated
  USING (recipient_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS tu_posts_delete_own ON public.tu_posts;
CREATE POLICY tu_posts_delete_own ON public.tu_posts
  AS PERMISSIVE FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = author_id);

DROP POLICY IF EXISTS tu_posts_insert_own ON public.tu_posts;
CREATE POLICY tu_posts_insert_own ON public.tu_posts
  AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = author_id);

DROP POLICY IF EXISTS tu_posts_update_own ON public.tu_posts;
CREATE POLICY tu_posts_update_own ON public.tu_posts
  AS PERMISSIVE FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = author_id)
  WITH CHECK ((SELECT auth.uid()) = author_id);

DROP POLICY IF EXISTS tu_profiles_insert_own ON public.tu_profiles;
CREATE POLICY tu_profiles_insert_own ON public.tu_profiles
  AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS tu_profiles_update_own ON public.tu_profiles;
CREATE POLICY tu_profiles_update_own ON public.tu_profiles
  AS PERMISSIVE FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS tu_reports_insert_own ON public.tu_reports;
CREATE POLICY tu_reports_insert_own ON public.tu_reports
  AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (reporter_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS tu_reports_read_own ON public.tu_reports;
CREATE POLICY tu_reports_read_own ON public.tu_reports
  AS PERMISSIVE FOR SELECT TO authenticated
  USING (reporter_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS tu_user_blocks_delete_own ON public.tu_user_blocks;
CREATE POLICY tu_user_blocks_delete_own ON public.tu_user_blocks
  AS PERMISSIVE FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = blocker_id);

DROP POLICY IF EXISTS tu_user_blocks_insert_own ON public.tu_user_blocks;
CREATE POLICY tu_user_blocks_insert_own ON public.tu_user_blocks
  AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = blocker_id AND blocker_id <> blocked_id);

DROP POLICY IF EXISTS tu_user_blocks_read_own ON public.tu_user_blocks;
CREATE POLICY tu_user_blocks_read_own ON public.tu_user_blocks
  AS PERMISSIVE FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = blocker_id);

DROP POLICY IF EXISTS tu_wallet_read_own ON public.tu_wallet_ledger;
CREATE POLICY tu_wallet_read_own ON public.tu_wallet_ledger
  AS PERMISSIVE FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
