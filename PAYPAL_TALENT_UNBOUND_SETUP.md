# Talent Unbound — PayPal + Supabase isolated payment backend

This change adds an isolated Talent Unbound payment ledger and Supabase Edge Functions.
It does not modify GRSEI tables, GRSEI policies, GRSEI credentials, or GRSEI application code.

## Important current status

- PayPal is configured for Sandbox only. Live creator payouts remain disabled.
- The Sandbox deployment workflow completed successfully on 2026-12-28 (run #8). This confirms the deployment job completed; it does not prove a successful checkout, webhook credit, refund, or subscription lifecycle test.
- Never commit or paste the PayPal Secret, Supabase service-role key, Android signing credentials, or webhook signing data.
- The app uses Supabase email/password Auth and sends provider-issued access tokens to Edge Functions. Do not place PayPal secrets or service-role credentials in the APK.
- Coin checkout and subscription checkout UI call authenticated server endpoints. Creator payout requests and owner review are server-controlled.
- Local card-deposit simulation and local-only gift credits are disabled. Creator balances remain zero until verified creator revenue is credited to the server ledger. Do not enable withdrawals before that.
- Android signing workflow runs #11 and #12 succeeded on `main`, not the current feature branch. A successful signed build from `feat/talent-unbound-paypal-backend` is still required.

## 1. Supabase migration and isolation

Use the existing Supabase project only as hosting infrastructure. The deployment workflow applies:
- `supabase/migrations/202612270001_talent_unbound_payments.sql`
- `supabase/migrations/202612270002_tu_user_state.sql`
- `supabase/migrations/202612270003_tu_creator_payouts.sql`
- `supabase/migrations/202612270004_tu_payout_settlement.sql`

Talent Unbound tables and policies use the `tu_` namespace. Authenticated users can read only their own records; client-side writes are revoked. Edge Functions use the Supabase service-role key server-side. No GRSEI table, policy, storage bucket, or operational record should be changed by this integration.

## 2. GitHub Actions secrets for Sandbox deployment

The workflow **Deploy Talent Unbound Sandbox Backend** reads these GitHub Actions secrets:
- `SUPABASE_ACCESS_TOKEN`
- `SUPABASE_DB_PASSWORD`
- `PAYPAL_CLIENT_ID` — Sandbox REST app Client ID
- `PAYPAL_CLIENT_SECRET` — Sandbox REST app Secret
- `TALENT_UNBOUND_COIN_PACKS_JSON` — owner-approved server catalog, for example `{"STARTER":{"coins":100,"amountCents":199}}`
- `TALENT_UNBOUND_SUBSCRIPTION_PLANS_JSON` — server catalog containing real Sandbox Billing Plan IDs
- `APP_URL` — exact HTTPS app return/cancel URL
- `APP_ALLOWED_ORIGIN` — exact approved browser origin
- `TALENT_UNBOUND_OWNER_EMAIL` — exact verified Supabase Auth email allowed to review payouts

The workflow maps these values to server-only Supabase secrets with the `TU_` prefix, including `TU_PAYPAL_ENV=sandbox`, `TU_PAYPAL_CLIENT_ID`, `TU_PAYPAL_CLIENT_SECRET`, `TU_TALENT_UNBOUND_COIN_PACKS_JSON`, `TU_TALENT_UNBOUND_SUBSCRIPTION_PLANS_JSON`, `TU_APP_URL`, `TU_APP_ALLOWED_ORIGIN`, and `TU_TALENT_UNBOUND_OWNER_EMAIL`. It stores `TU_PAYPAL_WEBHOOK_ID` after creating or reusing the Sandbox webhook. Supabase provides `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions.

The example catalog is illustrative only. Do not use sample prices or plan IDs as real products. Configure owner-approved prices and actual PayPal Sandbox Billing Plan IDs before testing.

## 3. Manual deployment fallback

The GitHub Actions workflow is the preferred deployment path. If an operator must deploy manually, use the Supabase CLI and the exact `TU_` secret names listed above. Never put secrets in Vite variables, source files, commits, or the Android package. Deploy authenticated functions with JWT verification enabled; deploy only `paypal-webhook` with `--no-verify-jwt`, because PayPal does not send a Supabase user JWT and the function verifies PayPal's transmission signature itself.

## 4. Sandbox webhook

The deployed listener URL is:
`https://sppegdlvstfbhovhparh.supabase.co/functions/v1/paypal-webhook`

Deployment run #8 successfully created or reused the Sandbox webhook and stored its ID as a server secret. The workflow queries PayPal's supported event types and subscribes only to events supported by the Sandbox app. Verify actual delivery and processing with a Sandbox test transaction; deployment success alone is not a webhook E2E test.

## 5. API contract

- `POST /functions/v1/paypal-create-order` — authenticated `{"sku":"OWNER_CONFIGURED_SKU"}`; amount and coins come from the server catalog.
- `POST /functions/v1/paypal-capture-order` — authenticated `{"orderId":"PAYPAL_ORDER_ID"}`; verifies capture, amount, currency, order reference, and user ownership before crediting.
- `GET /functions/v1/paypal-coin-catalog` and `GET /functions/v1/paypal-subscription-catalog` — authenticated server-owned catalogs.
- `POST /functions/v1/paypal-create-subscription` — authenticated `{"planCode":"OWNER_CONFIGURED_PLAN"}`; returns a PayPal approval URL.
- `POST /functions/v1/paypal-request-payout` — authenticated request; server checks available earnings, reserves gross amount, and calculates the 15% fee.
- Owner-only endpoints: `paypal-admin-payouts`, `paypal-approve-payout`, `paypal-reject-payout`, and `paypal-settle-mobile-payout`.
- `POST /functions/v1/paypal-webhook` — public PayPal listener; verifies transmission signatures and deduplicates event IDs.

Coin wallet crediting is atomic and idempotent through `tu_credit_coin_purchase`. Refund notifications are recorded for reconciliation; the system does not silently claw back coins that may already have been spent.

## 6. Subscriptions and creator payouts

- Coin checkout redirects to PayPal; the app captures the order and credits coins only through the idempotent server RPC after server-side verification.
- Subscription checkout uses real PayPal Billing Plans from `TU_TALENT_UNBOUND_SUBSCRIPTION_PLANS_JSON`. Entitlement status remains pending until a signed PayPal webhook confirms activation.
- Creator balances are server-authoritative in `tu_creator_balances` and start at zero. **Do not manually edit balances or enable payout requests until completed creator revenue events are verified and credited to the server ledger.**
- The approved 15% platform fee is calculated server-side, displayed before withdrawal confirmation, and is separate from provider transaction fees.
- Payout requests require owner approval. PayPal payouts and manual Mobile Money settlement must not be enabled for real funds until provider eligibility, recipient details, and reconciliation are verified.

## 7. Android release configuration

The workflow **Talent Unbound Android Production Bundle** accepts:
- `version_name` — semantic version, e.g. `1.0.0`
- `version_code` — positive integer strictly greater than every version code already uploaded to Google Play
- `release_branch` — set to `feat/talent-unbound-paypal-backend`

Required GitHub Actions secrets:
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

The workflow runs lint, tests, production web build, Capacitor Android generation, keystore/private-key verification, signed AAB/APK builds, and artifact upload. Runs #11 and #12 passed from `main`; neither proves a feature-branch build. Do not reuse versionCode 1 unless Play Console confirms that no higher code has ever been uploaded.

## 8. Go-live checklist

- [x] Supabase Auth replaces the demo sign-in flow; legacy local demo sessions are rejected.
- [x] Sandbox deployment workflow run #8 completed successfully.
- [x] Talent Unbound validation and full-validation checks passed for the current PR head.
- [ ] Confirm owner-approved coin pack names, coin quantities, and prices.
- [ ] Confirm real PayPal Sandbox Billing Plan IDs and verify subscription lifecycle.
- [ ] Complete Sandbox coin checkout success and decline tests.
- [ ] Verify webhook delivery, duplicate event handling, refund reconciliation, and ownership-tampering rejection.
- [ ] Connect completed gifts/subscription revenue to server-authoritative creator earnings before enabling payout requests.
- [ ] Build and verify signed AAB/APK from `feat/talent-unbound-paypal-backend` using a Play-safe versionCode.
- [ ] Test the installed Android app on a real device and complete Google Play license-tester/internal-track checks.
- [ ] Verify creator payout eligibility and reconciliation; keep live payouts disabled until all checks pass.

No real creator earnings or live payouts are enabled by this repository change. Keep `TU_LIVE_PAYOUTS_ENABLED=false` until Sandbox E2E, revenue attribution, payout reconciliation, and release review are complete.
