# Talent Unbound

Talent Unbound is a creator-focused social platform. This repository currently contains the React + TypeScript + Vite PWA source and Capacitor configuration.

## Product experience

The PWA source includes:
- Guest-first onboarding and Supabase email/password authentication.
- Creator profiles, feed, vertical video/reels presentation, post creation, likes, comments, follows, sharing, and moderation actions.
- Live room discovery and a browser-based Live Studio interface using device media APIs.
- Direct messaging and notifications.
- Creator Studio, analytics, drafts, campaign UI, and settings.
- Server-backed coin catalog and balance, PayPal Sandbox checkout, Premium subscription checkout, and creator payout request/review interfaces.
- Responsive PWA manifest, install support, and service-worker registration.

Feature presence in the interface does not by itself prove a production service is connected. In particular, actual public video delivery, persistent cross-user social data, real-time chat/live transport, ad delivery, and end-to-end payment settlement must be independently tested with the configured providers.

## Authentication and cloud data

The app uses Supabase Auth through the configured Supabase project. Selected user-owned, non-financial state is synchronized through the Talent Unbound-only `tu_user_state` table. Financial records and balances are server-authoritative and must not be derived from browser storage.

Talent Unbound currently shares infrastructure with GRSEI temporarily. Keep all Talent Unbound database objects, functions, and policies namespaced with `tu_`; do not modify GRSEI operational tables, policies, or donation configuration.

## Payments

PayPal integration is implemented through Supabase Edge Functions. Use Sandbox credentials and test successful, declined, cancelled, refunded, duplicate-webhook, and unauthorized flows before considering any production release.

- Coin purchases must be credited only after verified capture/webhook processing.
- Premium membership is configured as a recurring monthly plan; verify activation and lifecycle events against PayPal.
- Creator payouts must remain disabled until verified revenue events populate the server-side creator ledger and the complete settlement flow has passed tests.
- The 15% platform service fee must be disclosed separately from payment-provider fees.

Never place PayPal secrets or Supabase service-role credentials in client code.

## New account defaults

New accounts must begin with zero wallet funds, zero ad credit, zero creator earnings, no assumed adult verification, no assumed verification badge, and monetization disabled. Test fixtures that need sample balances must create those values explicitly inside tests only.

## Development

Requirements: Bun (or compatible Node.js tooling) and the dependencies in `package.json`.

```bash
bun install
bun run lint
bun test
bun run build
bun run dev
```

Required frontend environment variables:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

Use the repository's deployment documentation and GitHub Actions workflows for the server-side Sandbox deployment and Android bundle build. Never commit real credentials.

## Android and PWA parity

The repository includes Capacitor configuration and Android build workflows, but the current feature branch tree does not contain a checked-in native `android/` source directory. Therefore, full native APK-to-PWA feature parity cannot be certified from this repository snapshot alone. The Android source project and its release artifact must be inspected and tested separately.

## Release gates

Do not merge or release while required checks fail, PR conflicts remain unresolved, payment flows are unverified, or security rules have been weakened to make a test pass. Report each capability as PASS, PARTIAL, FAIL, or BLOCKED based on executed tests rather than assumptions.
