# PayPal Kenya checkout — sandbox and live activation checklist

## Scope and isolation

This implementation belongs only to the Talent Unbound repository. Talent Unbound must use a **new, dedicated Supabase project**. Do not deploy these functions, run these migrations, change secrets, or alter any settings in the GRSEI Supabase project. The app environment template intentionally leaves the Supabase URL and publishable key blank so the GRSEI project cannot be selected accidentally.

## What has been added in this branch

- paypal-create-order: authenticated server-side PayPal Orders v2 creation. The browser cannot choose the amount or coin quantity; the server reads a configured package catalog.
- paypal-capture-order: authenticated capture, ownership check, exact amount/currency comparison and service-role RPC to credit the coin ledger only after a completed capture.
- paypal-webhook: verifies PayPal webhook signatures with PayPal before processing capture/subscription events; records event IDs to make processing idempotent.
- paypal-create-subscription: creates a recurring subscription from a pre-created PayPal billing plan and waits for verified lifecycle webhooks before granting entitlement.
- 202612270003_talent_unbound_paypal_checkout.sql: isolated payment-order, coin-ledger, subscription-entitlement and webhook-event tables/RPC.
- All PayPal secrets are read only inside Supabase Edge Functions. No PayPal secret is put in Vite variables or the Android APK.

This is an integration foundation. It has not been deployed to Supabase, run against PayPal Sandbox, approved for live use, or connected to the app's purchase UI yet.

## Important PayPal approval gate

PayPal Kenya advertises online checkout for PayPal and eligible card payments, and its custom integration requirements include a Business account and an approved application. The Kenya account must be fully verified and eligible for the intended product category.

Before live transactions, contact PayPal and disclose the complete business model in writing:
- Talent Unbound is a creator/social platform.
- Buyers may purchase virtual coins.
- Coins may be spent on virtual gifts that create creator earnings.
- The platform collects buyer payments into the merchant account and pays creators separately, including manual payouts.
- Talent Unbound may sell recurring platform subscriptions.

Ask PayPal to confirm whether this is permitted on the Kenya Business account, whether marketplace/third-party creator funds require PayPal Complete Payments or another partner agreement, and whether virtual coins/gifts require pre-approval. Do not describe coin purchases as ordinary merchandise if they are actually stored value or a mechanism to transfer value to creators.

**Live coin sales and live subscriptions remain disabled by default.** Do not set PAYPAL_LIVE_APPROVED=true, PAYPAL_MARKETPLACE_APPROVED=true, PAYPAL_COIN_SALES_APPROVED=true, or PAYPAL_SUBSCRIPTIONS_APPROVED=true until PayPal has approved the exact model and account/legal-entity combination in writing. If PayPal does not approve the coin/creator-funds flow, use another provider for that product rather than bypassing PayPal policy.

## Step 1 — create the dedicated Talent Unbound Supabase project

1. Create a new Supabase project specifically for Talent Unbound. Do not select or reuse the GRSEI project.
2. Save its project URL and publishable/anon key for the Talent Unbound app deployment.
3. Save its service-role key only in the Supabase Edge Function secret manager. Never put it in GitHub or the app.
4. Review and apply the Talent Unbound migrations to this new project in order. Verify the tables all begin with tu_.
5. Deploy the Edge Functions from this repository branch to this new project only.

## Step 2 — create PayPal Sandbox credentials

1. Sign in to the PayPal Developer Dashboard using the Kenya Business account owner.
2. Create a REST app under Sandbox and copy the Sandbox Client ID and Secret.
3. Create a Sandbox business seller account and a separate Sandbox personal buyer account for test purchases.
4. Configure the webhook URL after deploying the function:
   https://<TALENT_UNBOUND_PROJECT_REF>.supabase.co/functions/v1/paypal-webhook
5. Subscribe to at least PAYMENT.CAPTURE.COMPLETED, BILLING.SUBSCRIPTION.ACTIVATED, BILLING.SUBSCRIPTION.CANCELLED, BILLING.SUBSCRIPTION.SUSPENDED, BILLING.SUBSCRIPTION.EXPIRED, BILLING.SUBSCRIPTION.PAYMENT.FAILED, and PAYMENT.SALE.REVERSED. Save the webhook ID.

## Step 3 — configure server secrets on the Talent Unbound project

Set these secrets using Supabase's Edge Function secret manager or CLI. Do not commit the values.

Required Sandbox secrets:
- SUPABASE_URL
- SUPABASE_ANON_KEY
- SUPABASE_SERVICE_ROLE_KEY
- PAYPAL_MODE=sandbox
- PAYPAL_CLIENT_ID (Sandbox)
- PAYPAL_CLIENT_SECRET (Sandbox)
- PAYPAL_WEBHOOK_ID (Sandbox webhook ID)
- PAYPAL_CHECKOUT_ENABLED=true
- PAYPAL_RETURN_URL and PAYPAL_CANCEL_URL
- PAYPAL_SUBSCRIPTION_RETURN_URL and PAYPAL_SUBSCRIPTION_CANCEL_URL
- PAYPAL_COIN_PACKS_JSON (server-side catalog; example shape: {"starter":{"amount_cents":500,"coins":500,"currency":"USD","title":"Starter coin pack"}}; set actual approved prices and quantities only after the product design is confirmed)
- PAYPAL_SUBSCRIPTION_PLAN_IDS_JSON (map each app subscription product code to an ACTIVE PayPal plan ID created in Sandbox)
- APP_ALLOWED_ORIGIN (exact Talent Unbound web origin)

For Sandbox, the live-approval flags may remain false. Sandbox does not collect real customer funds.

For production, replace Sandbox credentials and webhook ID with Live values, set PAYPAL_MODE=live, and keep all three approval flags false until written PayPal approval and launch checks are complete:
- PAYPAL_LIVE_APPROVED
- PAYPAL_MARKETPLACE_APPROVED
- PAYPAL_COIN_SALES_APPROVED
- PAYPAL_SUBSCRIPTIONS_APPROVED

## Step 4 — create recurring subscription plans

PayPal recurring subscriptions use a Product and an ACTIVE Billing Plan. Create the products/plans in PayPal Sandbox (or through the Subscriptions API), define the billing cycle, currency, price, cancellation and retry rules, then store the resulting plan IDs in PAYPAL_SUBSCRIPTION_PLAN_IDS_JSON. Do not send a client-selected price or plan ID to the Edge Function.

## Step 5 — Sandbox test cases

Do not move to Live until all tests pass:
- Successful checkout and completed capture credits exactly the configured coin amount.
- Declined/cancelled/pending checkout credits zero coins.
- A user cannot capture another user's order.
- Client cannot change price, currency, product code or coin quantity.
- Duplicate requests and duplicate/out-of-order webhooks do not double-credit.
- A capture amount/currency mismatch is rejected and sent to reconciliation.
- Subscription entitlement activates only after a verified BILLING.SUBSCRIPTION.ACTIVATED event.
- Subscription cancellation, suspension, expiry and failed recurring payment update entitlement state.
- Refunds, reversals and disputes are recorded and reconciled; do not silently delete or edit ledger entries.
- Provider settlement reports reconcile with orders, coins and the merchant account.
- Owner-only payout approval remains mandatory for both manual and automatic creator payouts.

## What still blocks real customer payments

1. A separate Talent Unbound Supabase project and its keys.
2. PayPal Developer Sandbox app credentials and webhook ID.
3. Actual coin package prices/quantities and subscription plan IDs.
4. PayPal's written confirmation for coins, creator gifts, marketplace collection and the legal entity/account.
5. The frontend purchase UI still needs to call these Edge Functions and handle the approval redirect/return flow.
6. CI/deployment and end-to-end Sandbox verification.
7. Live PayPal credentials and a production webhook registered to the Live app.

Never send PayPal credentials in chat. Never add them to GitHub secrets unless using the intended secured deployment workflow; Supabase Edge Function secrets are the target for these server-side functions.
