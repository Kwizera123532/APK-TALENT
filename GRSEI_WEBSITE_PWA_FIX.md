# Fix: Direct Launch of Talent Unbound PWA from `grseirefugeesports.org`

When a user installs the PWA from the main GRSEI website (`https://www.grseirefugeesports.org/`) using the HTML you shared, tapping the app icon on their phone opens the **white GRSEI NGO homepage** (`/` with `theme-color: #36213E`) instead of launching **Talent Unbound directly** in dark fullscreen app mode (`#000000`).

Use this exact fix inside the `Kwizera123532/GRSEI-Refugee-Sports` repository (without changing the Talent Unbound app UI):

## 1. Update `manifest.webmanifest` (or `VitePWA` manifest in `vite.config.ts`)

Set `start_url` directly to **`/talent-unbound`** and use the obsidian-black `#000000` splash screen so tapping the installed icon opens Talent Unbound immediately in fullscreen standalone mode:

```json
{
  "id": "/talent-unbound",
  "name": "Talent Unbound",
  "short_name": "TalentUnbnd",
  "description": "Global creator social platform by GRSEI featuring short vertical videos, LIVE Studio, private messaging, and monetization.",
  "start_url": "/talent-unbound",
  "scope": "/",
  "display": "standalone",
  "orientation": "portrait",
  "theme_color": "#000000",
  "background_color": "#000000",
  "icons": [
    {
      "src": "/pwa-192x192.png",
      "sizes": "192x192",
      "type": "image/png",
      "purpose": "any"
    },
    {
      "src": "/pwa-512x512.png",
      "sizes": "512x512",
      "type": "image/png",
      "purpose": "any"
    },
    {
      "src": "/pwa-maskable-512x512.png",
      "sizes": "512x512",
      "type": "image/png",
      "purpose": "maskable"
    }
  ]
}
```

> **Important:** Keep `purpose: "any"` and `purpose: "maskable"` separate. Make sure `/pwa-maskable-512x512.png` has ~15% black padding around the Neon Orbit `t` icon so Android circles/squircles do not clip the edges. Ready-made PNG files are generated in this workspace under `/public/`.

## 2. Update `<head>` in `index.html` for Dark Direct Launch

Change only the PWA/status-bar meta tags on your Talent Unbound entry page so the phone does not flash a white browser page when launching:

```html
<meta name="theme-color" content="#000000" />
<meta name="mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
<meta name="apple-mobile-web-app-title" content="TalentUnbnd" />
<link rel="icon" type="image/png" href="/pwa-192x192.png" />
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
```

## 3. Reinstall After Updating

Because Android/iOS caches the old `start_url` and `theme-color` at install time:
1. Deploy the updated `manifest.webmanifest`, `sw.js`, and PNG icons.
2. On the phone, **uninstall the old icon** from the home screen.
3. Open `https://www.grseirefugeesports.org/talent-unbound` and tap **Install App** (or **Add to Home Screen** on iPhone).
4. Tap the new **TalentUnbnd** icon — it now launches **directly** into Talent Unbound fullscreen in obsidian black with zero white flash!
