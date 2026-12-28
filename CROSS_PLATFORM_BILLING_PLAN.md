# Talent Unbound — Cross-Platform Store Billing Plan

## Product decision

Talent Unbound will support one account and one coin wallet across web, Android, and a future iOS app. The user sees the actual localized price supplied by the payment storefront. We must never fabricate a local price by changing a currency symbol or applying an unverified exchange rate.

## Platform checkout routes

- Web: keep the existing PayPal checkout and its actual supported currency (currently USD). Show the currency PayPal will charge.
- Android: use Google Play Billing for digital coin packs and subscriptions distributed through Google Play. Read ProductDetails and the storefront's formatted price/currency at runtime.
- iOS (later): use StoreKit 2 / a maintained Capacitor bridge and App Store Connect products. Read the localized product price from the App Store storefront. No iOS release is required for the current Android milestone.

## Shared wallet and verification

1. Store catalog identifiers and provider product identifiers separately from coin quantities.
2. The client requests product details and starts the official provider checkout.
3. The client sends the provider purchase token / signed transaction to an authenticated Talent Unbound Edge Function.
4. The server verifies the transaction with the provider, checks product, app identity, purchase state, ownership/account binding, and replay status.
5. Only after verification does a database transaction credit the shared `tu_` wallet and append an immutable ledger entry.
6. Pending, cancelled, failed, unverified, duplicated, refunded, or revoked purchases must not create spendable coins. Refund/revocation notifications must reverse or otherwise reconcile the ledger safely.
7. Acknowledge/consume Android purchases only after successful server verification and credit. Handle pending purchases without credit.
8. Restore and subscription entitlement synchronization must be server-backed.

## Currency and accounting

- Google Play and Apple storefront prices are regional provider prices; they are not converted from the PayPal amount in the app.
- The wallet stores coin quantities, not local currency.
- Creator earnings and payout accounting remain in the existing canonical USD ledger for now.
- The existing 15% Talent Unbound platform withdrawal fee remains visible before payout confirmation and separate from payment-provider fees.
- Payout requests remain subject to owner approval.
- PayPal remains the web checkout route unless merchant configuration and provider support are explicitly verified for additional currencies.

## Isolation and safety

- All new database objects, storage paths, and policies must use the Talent Unbound `tu_` namespace in the currently shared Supabase project.
- Do not alter GRSEI tables, policies, storage, site, or operational data.
- Never put Google service-account credentials, Apple private keys, PayPal secrets, or Supabase service-role keys in the client app or repository.
- Do not enable live payments or claim end-to-end readiness until provider sandbox/test transactions, webhook delivery, duplicate/replay tests, refunds, and Android device tests pass.

## Current repository gap

The current branch uses Capacitor Core and Android but does not yet declare a Google Play Billing bridge or an iOS StoreKit bridge in `package.json`. The current PayPal coin and subscription client types are USD-only. The checked repository root has no visible `android/` or `ios/` native project directory. Therefore the native billing integration must first select and pin a maintained Capacitor-compatible billing plugin, generate/sync the native Android project, and implement server verification before localized store checkout can be called functional.

## Delivery sequence

### Android milestone (now)
- Preferred native bridge for evaluation/implementation: `capacitor-plugin-cdv-purchase` (the dedicated Capacitor package from cordova-plugin-purchase). Its published setup states Capacitor 6+ support and its project release notes state CI coverage for Capacitor 6, 7, and 8. It exposes native Google Play Billing and StoreKit adapters behind one API. Pin a reviewed version and verify the exact installed version/API before wiring purchases; do not substitute a Cordova-only package.
- Add Android product IDs for coin packs and subscription plans; configure matching products in Play Console when available.
- Fetch localized formatted prices from Google Play at runtime.
- Add authenticated server verification, idempotency constraints, wallet ledger crediting, purchase acknowledgement/consumption, and Real-time Developer Notifications handling.
- Add automated tests for invalid, pending, duplicate, cancelled, and refunded purchases.
- Run Android build and Google Play license-tester / internal-track test purchases before release.

### iOS milestone (when funded)
- Add the iOS native project and App Store Connect product IDs.
- Add StoreKit 2 integration and localized storefront pricing.
- Add App Store server transaction verification, App Store Server Notifications, restore purchases, refunds/revocations, and sandbox tests.
- Release only after Apple Developer enrollment, App Store Connect setup, and end-to-end tests.

## Release gate

A platform is not marked ready merely because its checkout button appears. It must pass provider verification, wallet idempotency, refund handling, subscription lifecycle, and real device sandbox testing. The web PayPal route must continue working independently throughout the native rollout.
