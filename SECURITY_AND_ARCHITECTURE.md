# Talent Unbound — Security, Architecture & Production Deployment Guide

**Organization:** GRSEI  
**Development Team:** GRSEI DIGITAL TEAM  
**Official URL:** https://www.grseirefugeesports.org/talent-unbound  
**Admin Contact:** `sebastien@grseirefugeesports.org`

---

## 1. Platform Architecture

```
┌────────────────────────┐   ┌────────────────────────┐
│   Android App (APK)    │   │   Web Studio (React)   │
│  Kotlin / Compose      │   │  Desktop & Mobile Web  │
└───────────┬────────────┘   └───────────┬────────────┘
            │                            │
            └─────────────┬──────────────┘
                          ▼
             ┌────────────────────────┐
             │     Shared Backend     │
             │ Auth • DB • Media • R2 │
             └────────────┬───────────┘
                          ▼
             ┌────────────────────────┐
             │ LIVE Streaming Layer   │
             │ LiveKit / WebRTC SFU   │
             └────────────┬───────────┘
                          ▼
             ┌────────────────────────┐
             │  GRSEI Administration  │
             │ RBAC • Audit • Safety  │
             └────────────────────────┘
```

---

## 2. Honest Runtime Status (What Runs Here vs. Hosted Backend)

| Capability | Status in This Web Studio | Production Requirement |
| --- | --- | --- |
| **TikTok-style Feed, Reels, Discover, Inbox, Profile, Creator Dashboard** | Fully interactive React + TypeScript + Vite web app (`localStorage` persistence) | Connect hosted database (Cloudflare D1/Workers or Firebase Firestore/Auth) for multi-device sync |
| **Desktop & Mobile LIVE Studio** | Uses **real browser hardware APIs**: `getUserMedia`, `enumerateDevices`, `getDisplayMedia` screen share, Web Audio API VU meter + gain mixer, `MediaRecorder` real WebM recording/download, network health telemetry, honest permission error handling | Add **LiveKit Server** (or Cloudflare Stream/Calls) for multi-user global WebRTC broadcast relay & short-lived server-generated access tokens |
| **Multi-Guest Live Controls** | Host invite, accept, mute, video toggle, remove controls wired with role checks and audit logs | Bind room state & participant tracks to LiveKit SFU webhooks on backend |
| **4-Step Account Deletion & Public Deletion Portal** | Complete cascading local removal (profile, posts, comments, likes, follows, DMs, conversations, notifications, ad campaigns, session revocation) + anonymized receipt (`DEL_...`) | Mirror deletion endpoint on backend (`DELETE /api/v1/account`) using Admin SDK / DB transactions + R2/Storage media purge |
| **Post & Comment Deletion** | Ownership & moderator checks enforced via `securityPolicy.ts` with `ALLOWED`/`DENIED` audit logging | Mirror checks server-side + `firestore.rules` (already updated in this repo) |
| **RBAC & Security Audit Console** | Roles: `SUPER_ADMIN`, `GRSEI_ADMIN`, `MODERATOR`, `CREATOR`, `USER`; anonymized actor hashes; verification, suspension, role management, report resolution | Enforce custom JWT claims server-side; never trust client-supplied roles |
| **Native Android APK / Signed AAB** | **Cannot be compiled inside this web-only sandbox** (no Android SDK / Gradle / signing keystore here) | Build separately in **Android Studio** or GitHub Actions CI/CD (see Section 6) |

---

## 3. Role-Based Access Control (RBAC) Matrix

| Action | `USER` | `CREATOR` | `MODERATOR` | `GRSEI_ADMIN` | `SUPER_ADMIN` |
| --- | :---: | :---: | :---: | :---: | :---: |
| Create posts, comment, DM, watch LIVE | Yes | Yes | Yes | Yes | Yes |
| Delete **own** post / comment / account | Yes | Yes | Yes | Yes | Yes |
| Host Desktop/Mobile LIVE Studio | No* | Yes | Yes | Yes | Yes |
| Delete other users' violating posts/comments | No | No | Yes | Yes | Yes |
| Remove disruptive guests from LIVE room | Host only | Host only | Yes | Yes | Yes |
| Verify creators & suspend lower-privilege accounts | No | No | No | Yes | Yes |
| View anonymized Security Audit Log | No | No | No | Yes | Yes |
| Change user roles (`USER` ↔ `SUPER_ADMIN`) | No | No | No | No | Yes |

\* In the preview studio, newly created accounts default to `CREATOR` so creators can immediately test posting and broadcasting.

---

## 4. Production Backend Integration (LiveKit + Cloudflare / Firebase)

### Environment Variables (Server-Side Only — Never Commit Secrets)
```env
LIVEKIT_URL=wss://your-project.livekit.cloud
LIVEKIT_API_KEY=your_server_api_key
LIVEKIT_API_SECRET=your_server_api_secret
DATABASE_URL=your_d1_or_postgres_url
R2_BUCKET_NAME=talent-unbound-media
R2_ACCESS_KEY_ID=your_r2_key
R2_SECRET_ACCESS_KEY=your_r2_secret
```

### Required Backend Endpoints
1. **`POST /api/live/token`** — Verifies Firebase/JWT session, checks `suspended == false`, generates a **short-lived LiveKit AccessToken** (TTL ≤ 15 minutes) with scoped `canPublish` / `canSubscribe` grants.
2. **`DELETE /api/v1/account`** — Re-verifies user identity (password/OAuth/2FA), revokes refresh tokens, deletes profile + posts + comments + messages + notifications + R2 media objects, writes an anonymized receipt to `deletion_requests`, and logs `ACCOUNT_DELETION_COMPLETED`.
3. **`DELETE /api/v1/posts/:postId`** — Enforces ownership (`authorId === uid`) or `MODERATOR+` role before deleting DB rows and object storage media.
4. **`POST /api/v1/public-deletion-request`** — Supports Google Play account-deletion web portal compliance with email verification link before executing purge.

### Firestore Rules Updated (`/firestore.rules`)
- Added `isModerator()` RBAC helper backed by `/moderators/{uid}`.
- Allowed conversation & message deletion by conversation members or admins (fixing the previous blocker that prevented complete account deletion).
- Added `/audit_logs/{logId}` (admin-read only, immutable append-only).
- Added `/deletion_requests/{reqId}` (owner/admin read, no client update/delete).
- Added optional profile fields (`role`, `suspended`, `isAdultVerified`) and `live_streams` fields (`description`, `isAdultStream`, `guests`).

---

## 5. Data Retention & Privacy Policy Summary

- **Immediate purge on deletion:** User profile, email/phone, 2FA PIN hash, published posts, comments, likes, follows, direct messages, conversations, notifications, ad campaigns, cached offline references, and active session tokens.
- **Anonymized compliance logs:** Deletion receipts (`referenceId`, one-way `accountHash`, counts of removed items, timestamp) and security audit entries store **no plain email, name, or message content**.
- **Adult broadcast controls:** Hosts can mark LIVE rooms as `18+ Adult Broadcast` with explicit eligibility declarations.
- **Zero-secret client rule:** Never embed LiveKit secrets, database credentials, payment secret keys, or hardcoded admin passwords in the web or mobile client bundle.

---

## 6. Building the Real Android APK & Signed AAB

Because this AI Studio workspace is a React + Vite web application, compile the native Android package separately in **Android Studio** or **GitHub Actions**:

1. Pull your Android Kotlin/Compose repository branch (with `app/build.gradle.kts`, `AndroidManifest.xml`, and `gradlew`).
2. Add camera & microphone permissions in `AndroidManifest.xml`:
   ```xml
   <uses-permission android:name="android.permission.CAMERA" />
   <uses-permission android:name="android.permission.RECORD_AUDIO" />
   <uses-permission android:name="android.permission.INTERNET" />
   <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
   <uses-permission android:name="android.permission.FOREGROUND_SERVICE_CAMERA" />
   <uses-permission android:name="android.permission.FOREGROUND_SERVICE_MICROPHONE" />
   ```
3. Integrate the official **LiveKit Android SDK** (`io.livekit:livekit-android`) pointing to your backend `/api/live/token` endpoint.
4. Build debug APK for testing:
   ```bash
   ./gradlew assembleDebug
   ```
5. Build signed release AAB for Google Play Store (using CI secrets, never committed keystores):
   ```bash
   ./gradlew bundleRelease
   ```
6. Complete Google Play **Data Safety** form linking to your public deletion URL:
   `https://www.grseirefugeesports.org/talent-unbound`

---

## 7. Security Checklist (OWASP ASVS / MASVS Baseline)

- [x] Ownership & RBAC checks centralized in `src/utils/securityPolicy.ts`
- [x] File upload MIME-type and file-size validation (`validateUploadFile`)
- [x] Short-lived session token metadata (`sessionToken`, `issuedAt`, `expiresAt`)
- [x] Luhn check + last-4 masking only for card inputs (zero full PAN/CVV storage)
- [x] SHA-256 salted PIN hashing via Web Crypto (`src/utils/securityUtils.ts`)
- [x] Safe React bindings only (no `dangerouslySetInnerHTML` or raw HTML injection)
- [x] Anonymized audit logging (`ALLOWED` / `DENIED` outcomes)
- [x] Complete 4-step account deletion + public deletion request portal
- [x] Upgraded `firestore.rules` enabling cascading account deletion & immutable logs
- [ ] Connect production LiveKit server + server-side JWT/claim verification (deployment step)
- [ ] Run external penetration testing & Play Store pre-launch security report before public release
