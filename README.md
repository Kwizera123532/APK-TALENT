# Talent Unbound (Web)

Global creator social platform rewritten from Android (Kotlin/Jetpack Compose) to React + TypeScript + Vite + Tailwind CSS.

## Features Ported
- **Welcome & Onboarding**: 4-language selector (Kiswahili, English, Français, Español), 2-step creator account setup with `@handle` validation, age check, photo upload, location, bio, and interests.
- **Feed & Reels**: Social feed with Live Now strip, quick post composer, photo/video/text creation with monetization toggle, vertical Reels mode, likes, comments, share, offline saving, follow, block, and moderation reporting.
- **Live Streaming**: Live room browser, Go Live modal, real-time chat overlay, and virtual gift tray (`Rose`, `Mic Drop`, `Spotlight`, `Golden Crown`, `Diamond Trophy`).
- **Private Messaging**: Encrypted chat UI banner, creator discovery strip, conversation list, and direct message threads.
- **Creator Studio & Ads**: Earnings and Ad Credit wallet cards, Luhn-validated card deposit modal (demo), ad campaign builder and pause/resume toggles, payout withdrawal modal, worldwide monetization criteria, 7-day analytics bar chart, transaction ledger, and admin moderation console.
- **Profile & Settings**: Creator header with stats bar, 3-column post grid with detail modal, saved offline posts, 2FA PIN lock (SHA-256 salted via Web Crypto), email/SMS alert preferences, language switcher, dark/light theme toggle, and blocked users management.

## Persistence Note
This web rewrite currently persists data locally in `localStorage` so it runs immediately without external credentials. Live Firebase Auth and Firestore integration can be connected once Firebase setup is approved.
