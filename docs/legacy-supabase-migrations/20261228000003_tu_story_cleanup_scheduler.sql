-- =============================================================================
-- TALENT UNBOUND — Automatic 24-Hour Story Cleanup Scheduler
-- Dedicated Project: zrrswraouvjceoacrkhw
--
-- SECURITY:
-- - ZERO service-role keys or secrets stored in SQL migrations!
-- - Reads `tu_project_url` and `tu_cron_secret` from Supabase Vault at runtime.
-- - Safe conditional setup: skips cleanly if pg_cron / pg_net are not enabled.
-- =============================================================================

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_cron;
    create extension if not exists pg_net;

    -- Remove any prior schedule before recreating (idempotent)
    perform cron.unschedule(jobid)
    from cron.job
    where jobname = 'tu_cleanup_expired_stories_hourly';

    -- Runs every hour at minute 15, invoking cleanup-expired-stories with Vault secret
    perform cron.schedule(
      'tu_cleanup_expired_stories_hourly',
      '15 * * * *',
      $job$
      select net.http_post(
        url := (
          select decrypted_secret
          from vault.decrypted_secrets
          where name = 'tu_supabase_project_url'
          limit 1
        ) || '/functions/v1/cleanup-expired-stories',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-tu-cron-secret', (
            select decrypted_secret
            from vault.decrypted_secrets
            where name = 'tu_cron_secret'
            limit 1
          )
        ),
        body := jsonb_build_object('batchSize', 50)
      )
      where exists (
        select 1 from vault.decrypted_secrets where name = 'tu_cron_secret'
      ) and exists (
        select 1 from vault.decrypted_secrets where name = 'tu_supabase_project_url'
      );
      $job$
    );
  else
    raise notice 'pg_cron or pg_net not available; use GitHub Actions scheduled fallback calling cleanup-expired-stories with TU_CRON_SECRET.';
  end if;
end $$;
