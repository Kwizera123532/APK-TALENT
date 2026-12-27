# Talent Unbound payment-provider integration plan (Burundi entity)

## Decision

Talent Unbound will be incorporated in Burundi. Keep the payment layer provider-neutral and use two separate provider roles:

1. **Creator/team disbursements: Payoneer Mass Payouts — preferred candidate, pending written approval.**
   - Ask Payoneer Partnerships/Compliance to confirm that a Burundi-incorporated company can onboard for marketplace/platform mass payouts.
   - Confirm creator onboarding/KYC, destination-country coverage (especially Burundi, DRC, Rwanda, Kenya, Tanzania, Uganda and Europe as relevant), payout currencies, local bank/mobile methods, API access, sandbox, webhook/status callbacks, funding requirements, limits, fees, reserves and prohibited/restricted business categories.
   - Do not enable production payouts until Payoneer approves the actual creator-platform business model and the payout corridors in writing.

2. **Fan checkout / local collection: LEAPA S.A. — first Burundi provider to approach.**
   - The Banque de la République du Burundi's active payment-institution list identifies LEAPA as a payment-platform provider/aggregator. It lists Lumicash as an electronic-money issuer.
   - Request merchant onboarding and written confirmation that Talent Unbound may collect payments for virtual gifts/creator digital interactions and, if applicable, advertising credits.
   - Confirm supported methods (Lumicash, cards, bank transfer, other mobile-money rails), currencies, settlement account and schedule, transaction fees, refunds, chargebacks, payment status API, signed webhooks, idempotency, sandbox, Android/Web checkout support and any licensing/escrow obligations.
   - A listing as an approved provider does not itself mean Talent Unbound is already approved as a merchant or that every product is supported.

## Providers not selected for this use case

- **Stripe:** Burundi is not on Stripe's supported-country list for direct business onboarding. Do not create an account using another country unless Talent Unbound genuinely establishes a qualifying legal entity, tax registration, physical presence and bank account there.
- **Paystack:** does not onboard Burundi-incorporated businesses according to current country-availability information.
- **Paddle:** not suitable for this creator marketplace flow. Its acceptable-use policy prohibits digital marketplaces enabling third-party sellers, donations/crowdfunding/community access/sponsorship, payment services and virtual currency/stored value.
- **FastSpring:** marketplace/aggregator business models are restricted; not selected for creator gifts or creator payouts.
- **Flutterwave:** keep as a contingency only. Burundi availability is described as limited; obtain direct written approval before implementation.

## Integration architecture

- Keep all provider credentials in Supabase Edge Function secrets; never put secret keys in the Android app, Vite environment, GitHub source, or client storage.
- The app calls authenticated Edge Functions. Edge Functions create checkout sessions and payout instructions with the provider.
- Only a cryptographically verified provider webhook (or authenticated server-to-server status check) may mark a payment as paid and credit creator earnings.
- Use provider event IDs and idempotency keys to prevent duplicate credits or payouts.
- Persist provider name, provider transaction ID, amount, currency, fees, status, timestamps and reconciliation state.
- Keep provider-specific code behind adapters so LEAPA/another checkout provider and Payoneer payouts can be replaced without changing wallet accounting.
- The Supabase wallet ledger is the financial source of truth. Do not use localStorage balances for real money.
- The 15% Talent Unbound service fee is charged once on a successful creator payout, not once on gift receipt and again on withdrawal. Provider fees are recorded separately and displayed transparently.
- Never mark a payout paid merely because an API request was accepted. Wait for provider settlement confirmation.
- Failed, reversed, refunded and disputed payments require compensating ledger entries; never edit or delete historical ledger rows.

## Required provider onboarding evidence

Before coding a live adapter, obtain:
- Signed merchant/platform agreement naming the Burundi legal entity.
- Confirmation that virtual gifts and creator marketplace payouts are allowed.
- API documentation and sandbox credentials.
- Production credentials issued to the legal entity.
- Webhook signing/verification specification.
- Fees, settlement timing, payout corridors, limits and reserve/chargeback terms.
- KYC/AML requirements for Talent Unbound and its creators.
- Written confirmation of regulatory and safeguarding responsibilities, including whether funds may be held in a platform wallet or must be settled through a regulated provider/trust account.

## Release gates

1. Provider confirms the use case and Burundi entity in writing.
2. Apply and verify the Talent Unbound-only wallet migration in the correct Supabase project.
3. Deploy server-side checkout, webhook, payout and reconciliation Edge Functions.
4. Test sandbox payment success/failure, duplicate/out-of-order webhooks, refunds, chargebacks, concurrent withdrawals, provider timeouts and payout reversals.
5. Reconcile provider statements against wallet and platform-revenue ledgers.
6. Run a small controlled live pilot and manually reconcile every transaction before enabling wider creator payouts.

## Current implementation status

The secure wallet schema and RPC foundation are in the separate `feat/secure-creator-payout-ledger` branch. This document records the provider decision and integration gates only. No provider account has been approved or connected, no real checkout or payout has been initiated, and no payment should be described as live.
