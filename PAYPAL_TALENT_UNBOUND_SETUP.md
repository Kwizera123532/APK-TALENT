# Talent Unbound — PayPal + Supabase isolated payment backend

This change adds an isolated Talent Unbound payment ledger and Supabase Edge Functions.
It does not modify GRSEI tables, GRSEI policies, GRSEI credentials, or GRSEI application code.

## Important current status

- The PayPal REST app created in the dashboard is currently **Sandbox**.
- Do not create a PayPal webhook until the Edge Function is deployed and its URL is available.
- Never commit or paste the PayPal Secret, Supabase service-role key, or webhook signing data.
- The APK must call the Edge Functions with the signed-in user's Supabase access token. Do not place PayPal secrets or service-role credentials in the APK.
- The existing web app still has local/demo wallet code. This backend foundation does not by itself switch that UI to live server-backed balances; that client integration must follow after the app's production authentication provider is confirmed.

## 1. Supabase migration

Use the existing Supabase project only as hosting infrastructure. Apply:
`supabase/migrations/202612270001_talent_unbound_payments.sql` and `supabase/migrations/202612270002_tu_user_state.sql`

All new tables are prefixed `tu_`, with RLS enabled. Authenticated users can read only their own records; client-side writes are revoked. Server Edge Functions use the service-role key. No GRSEI table is read or written.

## 2. Edge Function secrets

Set these as Supabase Edge Function secrets (not Vite variables):

- `PAYPAL_ENV=sandbox`
- `PAYPAL_CLIENT_ID` = Sandbox REST app Client ID
- `PAYPAL_CLIENT_SECRET` = Sandbox REST app Secret
- `PAYPAL_WEBHOOK_ID` = added after the webhook is created
- `TALENT_UNBOUND_COIN_PACKS_JSON` = server-owned product catalog JSON, e.g. `{"STARTER":{"coins":100,"amountCents":199},"CREATOR":{"coins":550,"amountCents":899}}`
- `APP_ALLOWED_ORIGIN` = **required** exact approved web origin (for example, the production HTTPS domain). The Edge Functions now fail closed instead of allowing every browser origin when this value is missing. Set the actual deployed web origin before testing browser checkout.

The example pack amounts above are examples only. Replace them with the prices and coin quantities approved by the owner before deployment. Do not use example pricing in production.

Supabase provides `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions. Confirm they are present in the function environment.

## 3. Deploy

Deploy functions from the repository root with the Supabase CLI after linking the existing project:
```sh
supabase login
supabase link --project-ref sppegdlvstfbhovhparh
supabase db push
supabase secrets set PAYPAL_ENV=sandbox PAYPAL_CLIENT_ID='...' PAYPAL_CLIENT_SECRET='...' TALENT_UNBOUND_COIN_PACKS_JSON='...'
supabase functions deploy paypal-create-order
supabase functions deploy paypal-capture-order
supabase functions deploy paypal-webhook --no-verify-jwt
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

Copy the generated Webhook ID into the Supabase secret `PAYPAL_WEBHOOK_ID`. Do not register the webhook before the function is deployed.

## 5. API contract

- `POST /functions/v1/paypal-create-order` — authenticated JSON body `{"sku":"OWNER_CONFIGURED_SKU"}`; amount and coins are loaded from server-only catalog.
- `POST /functions/v1/paypal-capture-order` — authenticated JSON body `{"orderId":"PAYPAL_ORDER_ID"}`; verifies owner, capture status, USD amount, purchase reference, and payer UID before crediting.
- `POST /functions/v1/paypal-webhook` — public PayPal listener; verifies the PayPal transmission signature and deduplicates event IDs.

Wallet crediting is atomic and idempotent via `tu_credit_coin_purchase`. A webhook refund marks the purchase for reconciliation; it intentionally does not silently subtract coins that may already have been spent.

## 6. Subscriptions and creator payouts

The schema reserves isolated subscription and payout-request records. Subscription checkout/plan creation and owner approval UI are not yet wired to the app. Configure PayPal Billing Plans and test subscription webhooks before enabling recurring billing in production.

Creator payout requests must remain `PENDING_OWNER_APPROVAL` until the owner approves them. The agreed 15% platform fee is represented as a fixed 0.1500 rate in the isolated payout table. PayPal Payouts availability and recipient eligibility must be verified in the live merchant account before sending real creator payouts.

## 7. Go-live checklist

- [ ] Confirm exact coin pack names, coin quantities, and prices.
- [ ] Replace the current local/demo sign-in flow with real Supabase Auth and pass its verified Supabase access token to these functions. The current app still creates a hard-coded local demo session; this is a release blocker. Do not assume Firebase tokens are Supabase tokens.
- [ ] Apply migration and deploy functions to Sandbox.
- [ ] Create webhook and store its ID as a server secret.
- [ ] Run sandbox success, decline, duplicate webhook, refund, and ownership-tampering tests.
- [ ] Connect the app wallet UI to server responses and remove demo/local-only financial credit paths from production. Local card deposit and payout UI are still preview-only and must not be used to move money.
- [ ] Obtain/verify PayPal Live credentials and merchant eligibility, then deploy separately with `PAYPAL_ENV=live`.
- [ ] Only then create the Live webhook and switch production app configuration.

No real payments are enabled by this repository change alone.
