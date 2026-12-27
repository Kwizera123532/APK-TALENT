# Talent Unbound payment operations — owner-controlled payouts

## Approved product decisions

- Buyer collections are intended to use the owner's Kenya PayPal Business account as the primary checkout candidate, subject to PayPal's written approval for the exact Talent Unbound business model and account/legal-entity match.
- Buyers may purchase coins, subscriptions and other permitted digital services.
- The platform keeps a provider-neutral financial ledger. A successful provider payment is not automatically platform profit: buyer funds, creator payable, platform revenue, provider fees, refunds, reserves and chargebacks must be recorded separately.
- Creator payouts support both manual and automatic execution.
- **Owner approval is mandatory for every payout request**, regardless of execution method. Automatic means the server executes only after the owner has approved the request; it never means automatic approval.
- The 15% Talent Unbound service fee is charged once on a successful creator payout. Provider fees are recorded separately and disclosed before approval.
- Creators can request payouts and see their own statuses/receipts. Creators cannot approve payouts or alter balances. No Finance Admin approval role is included in this design.

## Critical PayPal gate

Do not enable PayPal live checkout for coins, creator gifts, subscriptions or marketplace collections until PayPal confirms in writing that the Kenya Business account and Talent Unbound's legal entity may use the proposed model. In particular, ask PayPal whether the coin design is treated as stored value/virtual currency and whether the platform is acting as a payment facilitator, holding creator liabilities, or making third-party payouts. PayPal Complete Payments is a marketplace product requiring platform approval; it is not automatically enabled by having a Business account.

If PayPal does not approve the central-collection model, keep PayPal disabled for this flow and route checkout to a provider that explicitly approves the business model and legal entity. Do not disguise creator proceeds as personal transfers.

## Payment and accounting boundaries

1. **Buyer checkout:** create a server-side order with a unique idempotency key. Do not credit coins or activate a subscription from a browser redirect or client-side success screen.
2. **Payment confirmation:** only a verified webhook or authenticated server-to-server provider status check may mark an order paid.
3. **Coins:** buyer coins are non-transferable and cannot be withdrawn or redeemed for cash by the buyer. Their use, expiry, refund treatment and whether they can be used to tip creators must be disclosed. This design does not assume PayPal has approved them.
4. **Gifts:** debit the buyer's coin balance and create creator payable only through a trusted server transaction. Never trust a client-supplied coin amount, gift price or creator amount.
5. **Subscriptions:** keep platform subscriptions separate from creator earnings. If creator-specific subscriptions are offered, define the creator revenue share, cancellations, prorations, refunds and chargeback treatment as a separate product rule before implementation.
6. **Ledger:** use integer minor units, immutable entries, idempotency keys and compensating entries. Keep buyer payments, creator liabilities, platform revenue and provider fees in separate accounts/ledger categories.
7. **Availability:** do not treat pending, held, reserved or disputed provider funds as cleared cash available for payouts. Reconcile provider balance and settlement reports daily.
8. **Refunds/chargebacks:** suspend/restrict affected earnings where legally and contractually permitted; record reversals as new entries. Never delete or rewrite historical ledger entries.

## Owner-only payout workflow

### State machine

- pending_owner_approval: creator submitted a payout request; gross amount is reserved.
- rejected: owner rejects it; reservation is released.
- approved: owner approves amount, method, destination and disclosed fees.
- processing: server has submitted the provider transfer, or owner is carrying out the manual transfer.
- paid: verified provider callback/status or owner-entered manual transfer reference plus proof has been recorded.
- failed: provider confirms failure or owner records a failed manual attempt; reservation is released according to the retry policy.
- cancelled: owner cancels before funds have been sent; reservation is released.

Only the authenticated platform owner may transition pending_owner_approval to approved or rejected, choose manual versus automatic execution, change an approved destination, or record a manual payment as completed. The server must verify the owner from a trusted JWT/app-metadata claim or a server-side owner allowlist; never accept an is_owner flag or owner user ID supplied by the browser.

### Manual execution

1. Creator requests payout and selects a supported method/country.
2. Server checks KYC/status, minimum amount, available balance and destination eligibility, then reserves the gross amount.
3. Owner reviews creator, country, amount, 15% service fee, provider fee, net amount and destination.
4. Owner approves and marks execution method manual.
5. Owner sends the transfer using an approved bank/mobile-money/PayPal method outside the app.
6. Owner records recipient, amount, currency, provider/method, transaction reference, date and proof attachment.
7. The system writes an immutable audit event and settles the payout only after confirmation.

### Automatic execution

1. The same creator request and owner review steps apply.
2. Owner approves and selects automatic.
3. Server checks the destination's country, provider, currency, KYC status, available provider funding and limits.
4. Server submits the payout with an idempotency key; credentials remain in server-side secrets.
5. The payout remains processing until a signed webhook or authenticated status check confirms success/failure.
6. Duplicate or out-of-order callbacks cannot create duplicate transfers or ledger entries.

## Data and security changes required before production

The current wallet migration is only a foundation. It does not yet enforce the full owner-approval workflow. Before applying it to Supabase, review and add:

- approved_by, approved_at, rejected_by, rejected_at, execution_method, owner_note, manual_payment_reference, proof_file_path, provider_event_id, provider_status and an auditable status history.
- A server-verified owner authorization check for every approval/rejection/manual settlement action.
- A separate tu_payment_orders table for buyer checkout, coins and subscription purchases; provider IDs and unique webhook event IDs.
- A separate coin ledger with immutable debit/credit events and atomic spend operations; do not use a client-side coin balance as the source of truth.
- A payout destination table with least-privilege access. Store only provider tokens/references where possible; encrypt sensitive destination details and never return them to other creators or ordinary clients.
- Owner audit log for approvals, rejections, destination changes, payout mode changes and manual proof.
- Provider settlement/reconciliation records and refund/chargeback handling.
- An explicit rule for who bears provider payout fees. The creator must see the final net amount before owner approval.

The existing tu_settle_payout service-role RPC currently permits a service-role caller to settle any non-final payout; it does not itself enforce an owner approval step. Do not expose or call it from the app until a server-side owner approval gate and state-transition checks are added.

## Delivery sequence

1. Review and harden the SQL wallet migration and add owner-only payout state transitions.
2. Add buyer payment orders, coin ledger and subscription entitlements with idempotent server functions.
3. Build the owner-only payout admin screen and creator request/status screen.
4. Add provider adapter interfaces; implement PayPal Sandbox only after confirming the supported marketplace model. Keep the provider disabled by default.
5. Test payment success/failure, duplicate/out-of-order webhooks, refunds, chargebacks, concurrent spends/withdrawals, manual payout evidence, owner-only permissions and provider reconciliation.
6. Apply migrations only to the intended Talent Unbound Supabase project, never the GRSEI operational project.
7. Enable live collection/payout only after written provider approval, legal review, KYC/AML readiness and a controlled reconciled pilot.

## Current status

This document records the approved product workflow and required engineering work. The existing secure wallet branch and draft PR are not live payment processing. No PayPal credentials, merchant approval, provider transfer or production migration are assumed.
