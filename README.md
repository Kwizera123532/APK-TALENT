# Talent Unbound (Web)

Global creator social platform built with React, TypeScript, Vite and Tailwind CSS.

## Product scope

The interface includes creator onboarding, a vertical-video feed, profiles, comments, likes, follows, stories, messaging UI, creator studio, moderation UI and wallet/monetization demonstrations. A visible UI or local demo state is not proof that a feature is backed by a secure production service.

## Backend architecture

Talent Unbound must use a dedicated Supabase project separate from GRSEI. Do not reuse, deploy migrations to, or change the GRSEI operational Supabase project. All Talent Unbound application tables use the `tu_` prefix and media uses its own `tu-media` bucket inside the separate Talent Unbound project.

- Supabase Auth is the intended identity provider.
- The browser uses only the Supabase publishable/anon key. Never put a Supabase `service_role` or secret key in Vite variables, source code, GitHub, or a browser.
- RLS is enabled in the Talent Unbound schema migrations.
- The app's current local-store fallback remains for demo/offline UI. It is not authoritative and must not be used for real balances, access control, moderation decisions or payout state.
- Firebase is supplemental; it is not the source of truth for identity, authorization, money or creator ownership.

## Supabase setup

1. Copy `.env.example` to `.env.local`.
2. Create a new Supabase project for Talent Unbound, then set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` using only that new project's credentials. Never use GRSEI project credentials.
3. Review and apply the SQL migrations in order:
   - `202612260001_talent_unbound_foundation.sql`
   - `202612270001_talent_unbound_post_likes.sql`
   - `202612280001_talent_unbound_social_engagement.sql`
   - `202612290001_talent_unbound_security_hardening.sql`
4. Enable and configure the required Supabase Auth providers, site URL and redirect URLs (including `/reset-password`) in the dedicated Talent Unbound project.
5. Verify the migration results and test with at least two ordinary accounts. Do not assume migrations have run because files exist in GitHub.

The security hardening migration creates `tu_user_roles` with no client-side role write path, adds `tu_is_admin()` for checking the current user's admin role, and restricts notification updates to the `read_at` column. No administrator is automatically assigned. Provision the first trusted administrator only through a verified operator process in the Supabase SQL Editor or trusted server environment; never expose service-role credentials to the client.

## Security and production readiness

### Implemented in repository code

- Authenticated Supabase client configuration with session persistence and token refresh.
- RLS policies for profiles, posts, follows, comments, likes, stories, saved posts, views, shares, notifications and reports.
- Owner-scoped media upload paths and a dedicated private media bucket.
- A database-backed role registry with no authenticated-client insert/update/delete permissions.
- Notifications cannot be rewritten by recipients except for their read timestamp.
- CI checks TypeScript, unit tests and the production frontend build.

### Not yet certified or production-complete

- SQL migrations still require application and verification in the actual Supabase project.
- The first admin must be provisioned securely; admin/moderator screens must be connected to trusted server-side authorization before use.
- Several screens and actions still use local demo state. Backend helper functions do not mean every UI path is already connected.
- Wallet balances, deposits, gifts, creator earnings, ad spend, refunds and withdrawals are not production financial services. The PayPal Edge Function foundation is in a separate feature branch, but it is not deployed, Sandbox-tested, approved or connected to the purchase UI. A dedicated Talent Unbound Supabase project, PayPal credentials, written approval, signed webhooks, idempotency, reconciliation, audit trails and fraud controls are required before accepting real money.
- Livestreaming requires a real streaming provider and server-issued credentials. The current live UI is not a production streaming security boundary.
- Messaging encryption is not certified end-to-end encryption. Do not promise E2EE until a reviewed cryptographic protocol and key-management implementation exist.
- The app's local PIN/2FA UI is not a substitute for provider-enforced MFA.
- Rate limiting, bot/abuse controls, media malware/content scanning, moderation operations, backup/restore drills, incident response, privacy/legal review and an independent penetration test remain launch requirements.
- Production hosting headers/CSP, domain allowlists, secrets management, monitoring and alerting must be configured and tested in the actual deployment environment.

## CI

GitHub Actions runs the TypeScript check, unit tests and production build on the configured branches and pull requests. A green CI run verifies those checks only; it is not a penetration test, database migration test or production security certification.

## Design constraint

Preserve the approved obsidian/black interface, neon pink and purple accents, high-contrast white text and vertical-video-first layout.
