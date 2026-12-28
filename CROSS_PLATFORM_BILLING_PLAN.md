# Talent Unbound — Cross-Platform Store Billing Plan

## Product decision

Talent Unbound will support one account and one coin wallet across web, Android, and a future iOS app. Users must see the actual localized price returned by the payment storefront. Never fabricate a local price by changing a currency symbol or applying an unverified exchange rate.

## Platform checkout routes

- Web: PayPal checkout remains the current route and charges the actual supported currency (currently USD).
- Android: Google Play Billing is the intended route for digital coin packs and subscriptions distributed through Google Play. Display ProductDetails formatted price and currency from the active storefront.
- iOS (later): StoreKit 2 / a maintained Capacitor bridge and App Store Connect products. No iOS release is part of the current Android milestone.

## Current implementation status

- `capacitor-plugin-cdv-purchase` is pinned in `package.json` and `src/services/nativeStoreCatalog.ts` loads native product metadata and storefront-formatted prices.
- The native catalog is metadata-only. The app does not yet execute a native purchase flow, send purchase tokens to a server verifier, acknowledge/consume purchases, or synchronize subscription entitlements.
- No Google Play Developer API receipt verifier or Real-time Developer Notifications handler is implemented in this integration.
- PayPal coin and subscription checkout types currently use USD. PayPal web checkout and native store billing are separate provider paths.
- The Android project is generated during the release workflow; it is not required to be committed as a generated native directory.

## Shared wallet and verification requirements

1. Keep provider product IDs separate from coin quantities and server catalog identifiers.
2. Fetch localized prices from the official store at runtime.
3. Start checkout using the platform's official billing API.
4. Send the purchase token / signed transaction to an authenticated Talent Unbound Edge Function.
5. Verify provider transaction, app identity, product, purchase state, user/account binding, and replay status server-side.
6. Credit the shared `tu_` wallet atomically and idempotently only after verification.
7. Do not credit pending, cancelled, failed, unverified, duplicate, refunded, or revoked purchases.
8. Acknowledge/consume Android purchases only after successful verification and credit.
9. Implement restore and subscription entitlement synchronization, refund/revocation processing, and provider notification handling.

## Currency and accounting

- Google Play and Apple storefront prices are regional provider prices; they are not converted from PayPal amounts in the app.
- The wallet stores coin quantities, not local currency.
- Creator earnings and payout accounting remain in the canonical USD ledger for now.
- The approved 15% Talent Unbound platform withdrawal fee remains visible before payout confirmation and separate from payment-provider fees.
- Payout requests remain subject to owner approval.
- PayPal remains the web checkout route unless merchant configuration and provider support are explicitly verified for additional currencies.

## Isolation and safety

- All new database objects, storage paths, and policies must use the Talent Unbound `tu_` namespace in the currently shared Supabase project.
- Do not alter GRSEI tables, policies, storage, site, or operational data.
- Never put Google service-account credentials, Apple private keys, PayPal secrets, or Supabase service-role keys in the client app or repository.
- Do not enable live payments or claim end-to-end readiness until provider sandbox/test transactions, webhook delivery, duplicate/replay tests, refunds, and Android device tests pass.

## Delivery sequence

### Android milestone

- Configure Google Play product IDs for coin packs and subscriptions in Play Console.
- Implement native purchase initiation and pending/cancelled/error state handling.
- Implement authenticated server-side Google Play purchase verification, idempotency constraints, wallet ledger crediting, and acknowledgement/consumption.
- Add Real-time Developer Notifications and subscription lifecycle synchronization.
- Add tests for invalid, pending, duplicate, cancelled, refunded, and revoked purchases.
- Run Google Play license-tester / internal-track test purchases on a real Android device before release.

### iOS milestone (later)

- Add the iOS native project and App Store Connect product IDs.
- Add StoreKit 2 purchase initiation, localized storefront pricing, and restore purchases.
- Add App Store server transaction verification and App Store Server Notifications.
- Release only after Apple Developer enrollment, App Store Connect setup, and sandbox tests.

## Release gate

A platform is not ready merely because a checkout button or localized price appears. It must pass provider verification, wallet idempotency, refund/revocation handling, subscription lifecycle, and real-device sandbox testing. The web PayPal route must continue working independently throughout the native rollout.
