# TALENT UNBOUND — Production Deployment Runbook

**Dedicated Supabase Project:** `zrrswraouvjceoacrkhw`  
**Supabase URL:** `https://zrrswraouvjceoacrkhw.supabase.co`  
**Auth Email Sender:** `TALENT UNBOUND <noreply@grseirefugeesports.org>`  
**Isolation Rule:** Never mix with the GRSEI Supabase project or `sppegdlvstfbhovhparh`.

---

## 1. Supabase Database Migrations & Policies

Run with an authenticated Supabase CLI targeting **only** `zrrswraouvjceoacrkhw`:

```bash
supabase link --project-ref zrrswraouvjceoacrkhw
supabase db push
```

Verify the 3 migrations applied cleanly:
1. `supabase/migrations/20261228000001_tu_core_security_and_deletion.sql`
2. `supabase/migrations/20261228000002_tu_wallet_ledger_and_live.sql`
3. `supabase/migrations/20261228000003_tu_story_cleanup_scheduler.sql`

Confirm `tu_platform_settings` keeps `live_payments_enabled`, `live_payouts_enabled`, and `live_streaming_enabled` set to `false` until external providers are tested and approved.

---

## 2. Supabase Auth Dashboard Hardening (Manual)

In the Supabase Dashboard for **`zrrswraouvjceoacrkhw`**:
1. **Authentication → Providers → Email**: Confirm SMTP sender is `TALENT UNBOUND <noreply@grseirefugeesports.org>` and email confirmation is enabled.
2. **Authentication → Policies / Security**: Enable **Leaked Password Protection** (dashboard toggle — cannot be set purely in SQL).
3. **Authentication → URL Configuration**: Allow only production Talent Unbound origins and Android deep-link callback URLs.

---

## 3. Supabase Edge Function Secrets & Deployment

Set secrets in Supabase (never commit to git or APK):

```bash
supabase secrets set \
  TU_ALLOWED_ORIGINS="https://www.grseirefugeesports.org,https://talentunbound.app" \
  TU_CRON_SECRET="<generate-32-byte-random-hex>" \
  TU_LIVE_PAYMENTS_ENABLED="false" \
  TU_LIVE_PAYOUTS_ENABLED="false" \
  TU_LIVE_STREAMING_ENABLED="false"
```

Optional provider secrets (only after provider accounts & webhooks are verified):
- Payment webhook verification: `TU_PAYMENT_WEBHOOK_SECRET`
- Live streaming (LiveKit): `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`

Deploy the 5 protected Edge Functions:

```bash
supabase functions deploy delete-account --project-ref zrrswraouvjceoacrkhw
supabase functions deploy cleanup-expired-stories --project-ref zrrswraouvjceoacrkhw
supabase functions deploy admin-action --project-ref zrrswraouvjceoacrkhw
supabase functions deploy live-token --project-ref zrrswraouvjceoacrkhw
supabase functions deploy payment-webhook --project-ref zrrswraouvjceoacrkhw
```

---

## 4. 24-Hour Story Cleanup Scheduler & Vault Secrets

Store scheduler secrets in **Supabase Vault** (zero secrets in SQL files):

```sql
select vault.create_secret('https://zrrswraouvjceoacrkhw.supabase.co', 'tu_supabase_project_url');
select vault.create_secret('<same-TU_CRON_SECRET>', 'tu_cron_secret');
```

Fallback GitHub Actions schedule (`.github/workflows/cleanup-expired-stories.yml`) requires repository secret:
- `TU_CRON_SECRET`

**Recovery procedure if cleanup fails:**
1. Inspect failed rows in `public.tu_story_cleanup_logs`.
2. Re-run `POST https://zrrswraouvjceoacrkhw.supabase.co/functions/v1/cleanup-expired-stories` with header `x-tu-cron-secret: <TU_CRON_SECRET>`.
3. Verify expired stories are gone from `tu_stories` and private bucket `tu-stories`.

---

## 5. GitHub Actions Secrets & Android Release Signing

In GitHub repository **Settings → Secrets and variables → Actions**, configure:
- `SUPABASE_ACCESS_TOKEN`
- `VITE_SUPABASE_ANON_KEY` (public anon key for `zrrswraouvjceoacrkhw` — **never** `service_role`)
- `TU_CRON_SECRET`
- Android signing (required before producing a signed Play Store / release APK/AAB):
  - `ANDROID_KEYSTORE_BASE64`
  - `ANDROID_KEYSTORE_PASSWORD`
  - `ANDROID_KEY_ALIAS`
  - `ANDROID_KEY_PASSWORD`

Do **not** generate throwaway signing keys for production updates or commit `.keystore`/`.jks` files.
