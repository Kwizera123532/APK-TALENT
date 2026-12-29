import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

function looksLikeSecretSupabaseKey(raw: string | undefined): boolean {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return false;
  if (/^sb_secret_/i.test(trimmed)) return true;
  const parts = trimmed.split('.');
  if (parts.length !== 3) return false;
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const payload = JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as {
      role?: string;
    };
    return payload.role === 'service_role';
  } catch {
    return false;
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const rawPublishable = env.VITE_SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const rawAnon = env.VITE_SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY;
  const rawUrl = (env.VITE_SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? '').trim();

  // Strict allowlist so secret keys accidentally placed in VITE_* are NEVER bundled into the browser.
  const safeEnvPrefixes = [
    'VITE_APP_URL',
    'VITE_R2_PUBLIC_BASE_URL',
    'VITE_TU_LIVE_PAYMENTS_ENABLED',
    'VITE_TU_LIVE_PAYOUTS_ENABLED',
    'VITE_TU_LIVE_STREAMING_ENABLED',
  ];

  // Only expose dedicated Talent Unbound project URL to browser
  if (!rawUrl || rawUrl.startsWith('https://zrrswraouvjceoacrkhw.supabase.co')) {
    safeEnvPrefixes.push('VITE_SUPABASE_URL');
  }
  if (rawPublishable && !looksLikeSecretSupabaseKey(rawPublishable)) {
    safeEnvPrefixes.push('VITE_SUPABASE_PUBLISHABLE_KEY');
  } else if (looksLikeSecretSupabaseKey(rawPublishable)) {
    console.warn('[SECURITY] Blocked secret-prefixed VITE_SUPABASE_PUBLISHABLE_KEY from browser bundle.');
  }
  if (rawAnon && !looksLikeSecretSupabaseKey(rawAnon)) {
    safeEnvPrefixes.push('VITE_SUPABASE_ANON_KEY');
  } else if (looksLikeSecretSupabaseKey(rawAnon)) {
    console.warn('[SECURITY] Blocked secret-prefixed VITE_SUPABASE_ANON_KEY from browser bundle.');
  }

  return {
    envPrefix: safeEnvPrefixes,
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'apple-touch-icon.png',
          'assets/aistudio/Neon_Orbit_T_App_Icon_9b7362db.png',
        ],
        manifest: {
          id: '/',
          name: 'Talent Unbound',
          short_name: 'TalentUnbnd',
          description:
            'Independent global short-form video and creator platform featuring vertical video feeds, LIVE Studio, private messaging, analytics, and creator monetization.',
          theme_color: '#000000',
          background_color: '#000000',
          display: 'standalone',
          orientation: 'portrait',
          start_url: '/',
          scope: '/',
          categories: ['social', 'entertainment', 'music'],
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: [
            '**/assets/aistudio/IMG-*.jpg',
            '**/assets/aistudio/Screenshot*.jpg',
            '**/assets/aistudio/Screenshot*.png',
            '**/assets/aistudio/TALENT_UNBOUND__*.png',
            '**/assets/aistudio/official_*.png',
          ],
          navigateFallback: '/index.html',
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
          type: 'module',
        },
      }),
    ],
    server: {
      host: '0.0.0.0',
      port: 3000,
      strictPort: true,
      allowedHosts: true,
    },
    preview: {
      host: '0.0.0.0',
      port: 3000,
      strictPort: true,
      allowedHosts: true,
    },
  };
});
