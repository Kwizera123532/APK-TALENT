# Talent Unbound — PayPal + Supabase isolated payment backend

This change adds an isolated Talent Unbound payment ledger and Supabase Edge Functions.
It does not modify GRSEI tables, GRSEI policies, GRSEI credentials, or GRSEI application code.

## Important current status

- The PayPal REST app created in the dashboard is currently **Sandbox**.
- Do not create a PayPal webhook until the Edge Function is deployed and its URL is available.
- Never commit or paste the PayPal Secret, Supabase service-role key, or webhook signing data.
- The app now uses Supabase email/password Auth and sends provider-issued access tokens to the Edge Functions. Do not place PayPal secrets or service-role credentials in the APK.
- Coin wallet and subscription checkout UI are connected to authenticated server endpoints. Creator payout requests and owner review are server-controlled.
- Local card-deposit simulation and local-only gift credits are disabled. Creator payout balances remain zero until verified revenue events are wired to the server ledger; do not enable withdrawals before that.

## 1. Supabase migration

Use the existing Supabase project only as hosting infrastructure. Apply:
`supabase/migrations/202612270001_talent_unbound_payments.sql`, `supabase/migrations/202612270002_tu_user_state.sql`, `supabase/migrations/202612270003_tu_creator_payouts.sql`, and `supabase/migrations/202612270004_tu_payout_settlement.sql`

All new tables are prefixed `tu_`, with RLS enabled. Authenticated users can read only their own records; client-side writes are revoked. Server Edge Functions use the service-role key. No GRSEI table is read or written.

## 2. Edge Function secrets

Set these as Supabase Edge Function secrets (not Vite variables):

- `PAYPAL_ENV=sandbox`
- `PAYPAL_CLIENT_ID` = Sandbox REST app Client ID
- `PAYPAL_CLIENT_SECRET` = Sandbox REST app Secret
- `PAYPAL_WEBHOOK_ID` = added after the webhook is created
- `TALENT_UNBOUND_COIN_PACKS_JSON` = server-owned product catalog JSON, e.g. `{"STARTER":{"coins":100,"amountCents":199},"CREATOR":{"coins":550,"amountCents":899}}`
- `APP_ALLOWED_ORIGIN` = **required** exact approved web origin (for example, the production HTTPS domain). The Edge Functions now fail closed instead of allowing every browser origin when this value is missing. Set the actual deployed web origin before testing browser checkout.
- `APP_URL` = exact HTTPS app URL used for PayPal return/cancel URLs.
- `TALENT_UNBOUND_SUBSCRIPTION_PLANS_JSON` = server-owned subscription mapping, e.g. `{"MONTHLY":{"planId":"P-...","name":"Monthly","amountCents":499,"interval":"month"}}`. Create PayPal Billing Plans first; the plan ID must be a real Sandbox plan.
- `TALENT_UNBOUND_OWNER_EMAIL` = exact verified owner email allowed to approve/reject creator payouts. This must match the owner's Supabase Auth email.

The example pack amounts above are examples only. Replace them with the prices and coin quantities approved by the owner before deployment. Do not use example pricing in production.

Supabase provides `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions. Confirm they are present in the function environment.

## 3. Deploy

Deploy functions from the repository root with the Supabase CLI after linking the existing project:
```sh
supabase login
supabase link --project-ref sppegdlvstfbhovhparh
supabase db push
supabase secrets set PAYPAL_ENV=sandbox PAYPAL_CLIENT_ID='...' PAYPAL_CLIENT_SECRET='...' TALENT_UNBOUND_COIN_PACKS_JSON='...' TALENT_UNBOUND_SUBSCRIPTION_PLANS_JSON='...' APP_URL='https://YOUR-APP-DOMAIN' APP_ALLOWED_ORIGIN='https://YOUR-APP-DOMAIN' TALENT_UNBOUND_OWNER_EMAIL='OWNER_SUPABASE_EMAIL'
supabase functions deploy paypal-create-order
supabase functions deploy paypal-capture-order
supabase functions deploy paypal-webhook --no-verify-jwt
supabase functions deploy paypal-coin-catalog
supabase functions deploy paypal-subscription-catalog
supabase functions deploy paypal-create-subscription
supabase functions deploy paypal-request-payout
supabase functions deploy paypal-approve-payout
supabase functions deploy paypal-admin-payouts
supabase functions deploy paypal-reject-payout
supabase functions deploy paypal-settle-mobile-payout
``

The webhook function verifies PayPal's signature itself. It must be deployed with JWT verification disabled because PayPal does not send a Supabase user JWT. Do not disable JWT verification on create-order or capture-order.

## 4. Create the Sandbox webhook

After deployment, add exactly this listener URL in the PayPal Sandbox app:
`https://sppegdlvstfbhovhparh.supabase.co/functions/v1/paypal-webhook`

Select:
- `PAYMENT.CAPTURE.COMPLETED`
- `PAYMENT.CAPTURE.REFUNDED`
- `PAYMENT.CAPTURE.DENIED`
- `BILLING.SUBSCRIPTION.ACTIVATED`
- `BILLING.SUBSCRIPTION.CANCELLED`
- `BILLING.SUBSCRIPTION.SUSPENDED`
- `BILLING.SUBSCRIPTION.EXPIRED`
- `BILLING.SUBSCRIPTION.PAYMENT.FAILED`
- `PAYMENT.PAYOUTSBATCH.SUCCESS`
- `PAYMENT.PAYOUTSBATCH.DENIED`

Copy the generated Webhook ID into the Supabase secret `PAYPAL_WEBHOOK_ID`. Do not register the webhook before the function is deployed.

## 5. API contract

- `POST /functions/v1/paypal-create-order` — authenticated JSON body `{"sku":"OWNER_CONFIGURED_SKU"}`; amount and coins are loaded from server-only catalog.
- `POST /functions/v1/paypal-capture-order` — authenticated JSON body `{"orderId":"PAYPAL_ORDER_ID"}`; verifies owner, capture status, USD amount, purchase reference, and payer UID before crediting.
- `GET /functions/v1/paypal-coin-catalog` and `GET /functions/v1/paypal-subscription-catalog` — authenticated server-owned product catalogs.
- `POST /functions/v1/paypal-create-subscription` — authenticated JSON body `{"planCode":"OWNER_CONFIGURED_PLAN"}`; returns PayPal approval URL.
- `POST /functions/v1/paypal-request-payout` — authenticated payout request; server verifies available earnings, reserves gross amount, and calculates the 15% fee.
- `GET /functions/v1/paypal-admin-payouts`, `POST /functions/v1/paypal-approve-payout`, `POST /functions/v1/paypal-reject-payout`, and `POST /functions/v1/paypal-settle-mobile-payout` — owner-only payout review and settlement.
- `POST /functions/v1/paypal-webhook` — public PayPal listener; verifies the PayPal transmission signature and deduplicates event IDs.

Wallet crediting is atomic and idempotent via `tu_credit_coin_purchase`. A webhook refund marks the purchase for reconciliation; it intentionally does not silently subtract coins that may already have been spent.

## 6. Subscriptions and creator payouts

- The app now loads the server-owned coin catalog and subscription plan catalog. Coin checkout redirects to PayPal; the app captures the order on return and credits coins only through the idempotent server RPC after amount, currency, order reference, and user ownership are verified.
- Subscription checkout uses PayPal Billing Plans configured in `TALENT_UNBOUND_SUBSCRIPTION_PLANS_JSON`. The subscription remains pending until PayPal's signed webhook confirms activation.
- Creator balances are server-authoritative in `tu_creator_balances`. They start at zero. **Do not manually edit balances or enable payout requests until server-verified creator earnings are being credited from completed monetization events.** Local/demo gift credits have been disabled so they cannot create fake earnings.
- Creator payout requests reserve the gross amount, calculate the 15% platform fee server-side, and remain `PENDING_OWNER_APPROVAL`. The owner approval queue is available in Creator Studio when the signed-in owner email matches `TALENT_UNBOUND_OWNER_EMAIL`.
- PayPal payouts are sent only after owner approval and use the creator's net amount. Mobile Money is owner-approved and settled manually; the owner must send funds outside the app and then mark the request paid. Rejections release the reserved balance.
- PayPal Payouts availability, recipient eligibility, webhook events, and live merchant account permissions must be verified before any real creator payout.

## 7. One-click Sandbox deployment

A manual GitHub Actions workflow, **Deploy Talent Unbound Sandbox Backend**, now applies the four migrations, configures Supabase Edge Function secrets, deploys the authenticated functions and webhook listener, creates or reuses the PayPal Sandbox webhook, and stores its webhook ID in Supabase. Before running it, add these GitHub Actions secrets: `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `TALENT_UNBOUND_COIN_PACKS_JSON`, `TALENT_UNBOUND_SUBSCRIPTION_PLANS_JSON`, `APP_URL`, `APP_ALLOWED_ORIGIN`, and `TALENT_UNBOUND_OWNER_EMAIL`. Use Sandbox PayPal credentials only. The workflow is manual and does not deploy Live payments.

## 8. Android build configuration

The signed Android release workflow now defaults to `feat/talent-unbound-paypal-backend` and uses the repository's Capacitor configuration. Add these GitHub Actions secrets before running **Talent Unbound Android Production Bundle**:

- `VITE_SUPABASE_PUBLISHABLE_KEY` — the Supabase publishable key (public client key; keep it in Actions configuration rather than committing it).
- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

The workflow runs TypeScript checks, tests, a Vite production build, then generates and signs the Android AAB/APK. Never put PayPal Client Secret or Supabase service-role credentials into Vite variables or the APK.

## 9. Go-live checklist

- [ ] Confirm exact coin pack names, coin quantities, and prices.
- [x] Replace the hard-coded demo sign-in flow with Supabase Auth. Legacy local demo sessions are rejected on startup; Supabase access and refresh tokens are required.
- [ ] Add the Sandbox deployment secrets and run **Deploy Talent Unbound Sandbox Backend** from GitHub Actions.
- [ ] Add the Android Actions secrets above and run the signed Android workflow using the current branch.
- [ ] Set `APP_URL`, `APP_ALLOWED_ORIGIN`, `TALENT_UNBOUND_OWNER_EMAIL`, coin pack catalog, and real PayPal Sandbox Billing Plan IDs.
- [ ] Create webhook and store its ID as a server secret.
- [ ] Run sandbox success, decline, duplicate webhook, refund, and ownership-tampering tests.
- [x] Connect coin wallet, subscription checkout, server balance display, and owner-controlled payout request/review UI to Edge Functions.
- [ ] Connect completed gifts/subscription revenue to server-authoritative creator earnings before enabling payouts. Until then, creator balances remain zero and payout requests are safely rejected.
- [ ] Obtain/verify PayPal Live credentials and merchant eligibility, then deploy separately with `PAYPAL_ENV=live`.
- [ ] Only then create the Live webhook and switch production app configuration.

No real payments or creator earnings are enabled by this repository change alone until the Supabase migrations, Edge Functions, PayPal Sandbox credentials, webhook, and server-side revenue-credit flow have been deployed and verified.
