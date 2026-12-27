# Talent Unbound secure wallet and creator payouts

## Status

This branch adds the first server-side financial foundation. It is **not live payment processing** until the migration is reviewed and applied to the Talent Unbound Supabase project, server-side payment/webhook functions are deployed, and a real payout provider is connected and tested.

All database objects use the `tu_` prefix and are isolated from GRSEI tables.

## Financial rules

- Store USD amounts as integer cents; do not use floating-point values for money.
- Creator earnings are credited in full after a trusted server verifies the underlying event/payment.
- The 15% Talent Unbound service fee is charged once, only when a creator payout is successfully settled.
- A failed payout releases the full reserved gross amount back to the creator and charges no platform fee.
- Provider transaction fees are recorded separately and are deducted only when the provider confirms the actual fee.
- A payout request reserves the creator's gross amount so it cannot be spent or withdrawn twice.
- Financial ledger rows are append-only. Corrections require compensating entries.
- Client apps cannot create earnings, change balances, mark payouts paid, or write platform revenue.

## Tables

- `tu_wallet_accounts`: available and reserved creator balances plus lifetime totals.
- `tu_wallet_ledger`: immutable, idempotent creator wallet events.
- `tu_payout_requests`: payout requests, fees, provider reference, and settlement state.
- `tu_platform_revenue_ledger`: Talent Unbound's recognized platform revenue.

## Trusted server functions

- `tu_credit_creator_earning(...)`: service-role only. Call only after a trusted server has verified a gift/payment/revenue event. Use the provider's immutable event ID as the reference and an idempotency key.
- `tu_request_payout(...)`: authenticated creator RPC. Locks the wallet row, checks the available balance, reserves the requested gross amount, and returns the transparent 15% fee/net calculation.
- `tu_settle_payout(...)`: service-role only. Call only after the payout provider confirms paid or failed. A successful settlement records the platform fee and provider fee separately; a failure releases the reserved funds without a platform fee.

## Example

For a $100.00 gross payout:
- Gross reserved: $100.00
- Talent Unbound fee (15%): $15.00
- Creator amount before provider fee: $85.00
- Provider fee: actual provider-reported amount, shown separately
- If payout fails: $100.00 is released back; no 15% fee is recognized.

## Deployment checklist

1. Confirm the target Supabase project is the temporary Talent Unbound backend. Do not apply to a GRSEI production database without an explicit decision.
2. Review and apply `supabase/migrations/202612270002_talent_unbound_secure_wallet_payouts.sql` in Supabase SQL Editor or through the project's migration pipeline.
3. Deploy trusted Edge Functions for payment webhooks, gift verification, payout submission, and payout callbacks. Keep the Supabase service-role key and provider secrets server-side only.
4. Connect a provider that supports the platform's legal entity, creator payout countries, KYC requirements, currencies, refunds, and chargebacks.
5. Update the app to read the server wallet and call `tu_request_payout`; remove localStorage as a source of truth for real balances.
6. Test duplicate webhooks, concurrent withdrawals, insufficient funds, failed payouts, refunds/chargebacks, and reconciliation before enabling real money.
7. Do not display a payout as paid until the provider confirms settlement.

## Not included yet

This foundation does not connect a payment gateway, collect card payments, initiate a real transfer, perform KYC, or implement premium subscriptions, ad revenue sharing, or sponsorship billing. Those require provider-specific server integrations and operational/legal configuration. The existing local demo wallet must not be presented as real money.
