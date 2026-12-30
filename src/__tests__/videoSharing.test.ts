import { describe, expect, it } from 'bun:test';
import { detectDefaultAppLanguage } from '../data/store';
import {
  DEFAULT_OG_IMAGE_URL,
  OFFICIAL_SHARE_BASE_URL,
  buildMessengerWebShareUrl,
  buildNativeSharePayload,
  buildPlatformShareUrl,
  buildShareSummaryText,
  buildVideoOgMetadata,
  buildVideoShareUrl,
  isNativeShareSupported,
  isValidShareVideoId,
  isVideoEligibleForPublicShare,
  parseVideoIdFromLocation,
  tryNativeShare,
} from '../utils/videoSharing';

interface MinimalBunRuntime {
  file(url: URL): { text(): Promise<string> };
}

async function readProjectFile(relPath: string): Promise<string> {
  const bunRuntime = (globalThis as unknown as { Bun: MinimalBunRuntime }).Bun;
  return bunRuntime.file(new URL(`../../${relPath}`, import.meta.url)).text();
}

describe('Global Video Sharing — URLs & Route Parsing', () => {
  it('builds canonical permanent public sharing URLs and rejects traversal/invalid IDs', () => {
    const id = '550e8400-e29b-41d4-a716-446655440000';
    expect(buildVideoShareUrl(id)).toBe(`${OFFICIAL_SHARE_BASE_URL}/video/${id}`);
    expect(isValidShareVideoId(id)).toBe(true);
    expect(isValidShareVideoId('../secret')).toBe(false);
    expect(isValidShareVideoId('a/b')).toBe(false);
    expect(isValidShareVideoId('')).toBe(false);
    expect(isValidShareVideoId('javascript:alert(1)')).toBe(false);

    let threw = false;
    try {
      buildVideoShareUrl('../escape');
    } catch {
      threw = true;
    }
    expect(threw).toBe(true);
  });

  it('parses video IDs for direct routes, base path routes, trailing slashes, and legacy queries', () => {
    const id = '550e8400-e29b-41d4-a716-446655440000';
    expect(parseVideoIdFromLocation(`/video/${id}`)).toBe(id);
    expect(parseVideoIdFromLocation(`/video/${id}/`)).toBe(id);
    expect(parseVideoIdFromLocation(`/talent-unbound/video/${id}`)).toBe(id);
    expect(parseVideoIdFromLocation('/', `?post=${id}`)).toBe(id);
    expect(parseVideoIdFromLocation('/', `?video=${id}`)).toBe(id);
    expect(parseVideoIdFromLocation('/video/..%2F..%2Fadmin')).toBeNull();
    expect(parseVideoIdFromLocation('/profile')).toBeNull();
  });
});

describe('Global Video Sharing — Platform Share URLs & Native Share', () => {
  const url = 'https://www.grseirefugeesports.org/talent-unbound/video/550e8400-e29b-41d4-a716-446655440000';
  const title = 'Amina on Talent Unbound';
  const text = 'Watch Amina perform live! #Music & Dance';

  it('encodes WhatsApp, Facebook, Messenger, Telegram, X, Reddit, Email, and SMS share URLs safely', () => {
    const wa = buildPlatformShareUrl('whatsapp', { url, title, text });
    expect(wa.startsWith('https://api.whatsapp.com/send?text=')).toBe(true);
    expect(wa).toContain(encodeURIComponent(url));
    expect(wa).toContain(encodeURIComponent('#Music & Dance'));

    const fb = buildPlatformShareUrl('facebook', { url, title, text });
    expect(fb.startsWith('https://www.facebook.com/sharer/sharer.php?u=')).toBe(true);
    expect(fb).toContain(encodeURIComponent(url));

    const msg = buildPlatformShareUrl('messenger', { url, title, text });
    expect(msg.startsWith('fb-messenger://share/?link=')).toBe(true);
    expect(buildMessengerWebShareUrl(url)).toContain('https://www.facebook.com/sharer/sharer.php?u=');

    const tg = buildPlatformShareUrl('telegram', { url, title, text });
    expect(tg.startsWith('https://t.me/share/url?url=')).toBe(true);
    expect(tg).toContain(encodeURIComponent(text));

    const x = buildPlatformShareUrl('x', { url, title, text });
    expect(x.startsWith('https://twitter.com/intent/tweet?url=')).toBe(true);

    const reddit = buildPlatformShareUrl('reddit', { url, title, text });
    expect(reddit.startsWith('https://www.reddit.com/submit?url=')).toBe(true);

    const email = buildPlatformShareUrl('email', { url, title, text });
    expect(email.startsWith('mailto:?subject=')).toBe(true);
    expect(email).toContain(encodeURIComponent(title));

    const sms = buildPlatformShareUrl('sms', { url, title, text });
    expect(sms.startsWith('sms:?&body=')).toBe(true);
    expect(sms).toContain(encodeURIComponent(url));

    let rejectedInsecure = false;
    try {
      buildPlatformShareUrl('whatsapp', { url: 'javascript:alert(1)', title, text });
    } catch {
      rejectedInsecure = true;
    }
    expect(rejectedInsecure).toBe(true);
  });

  it('handles native Web Share API support, cancel (AbortError), URL-only fallback, and unavailable states', async () => {
    const payload = buildNativeSharePayload({
      id: '550e8400-e29b-41d4-a716-446655440000',
      authorName: 'Amina',
      authorHandle: '@amina',
      caption: 'Live freestyle!',
    });
    expect(payload.url).toContain('/video/550e8400-e29b-41d4-a716-446655440000');
    expect(isNativeShareSupported({})).toBe(false);
    expect(await tryNativeShare(payload, {})).toBe('unavailable');

    const called: ShareData[] = [];
    const shared = await tryNativeShare(payload, {
      canShare: () => true,
      share: async (data) => {
        called.push(data);
      },
    });
    expect(shared).toBe('shared');
    expect(called[0]?.url).toBe(payload.url);

    // AbortError must report 'cancelled' (never fabricate a completed share)
    const cancelled = await tryNativeShare(payload, {
      share: async () => {
        const err = new Error('Dismissed');
        err.name = 'AbortError';
        throw err;
      },
    });
    expect(cancelled).toBe('cancelled');

    // Falls back to URL-only payload when full payload is rejected by canShare
    const fallbacks: ShareData[] = [];
    const fallbackShared = await tryNativeShare(payload, {
      canShare: (d) => Boolean(d && d.url && !d.text),
      share: async (data) => {
        fallbacks.push(data);
      },
    });
    expect(fallbackShared).toBe('shared');
    expect(fallbacks[0]?.url).toBe(payload.url);
    expect(fallbacks[0]?.text).toBeUndefined();
  });
});

describe('Global Video Sharing — OG Metadata, Visibility & Security', () => {
  it('builds Open Graph and Twitter metadata with real HTTPS thumbnail or safe default', () => {
    const ogWithRealThumb = buildVideoOgMetadata({
      id: '550e8400-e29b-41d4-a716-446655440000',
      authorName: 'Kigali Crew',
      authorHandle: '@kigali',
      caption: 'Dance final clip',
      thumbnailUrl: 'https://cdn.example.com/thumb.jpg',
    });
    expect(ogWithRealThumb.title).toBe('Kigali Crew on Talent Unbound');
    expect(ogWithRealThumb.image).toBe('https://cdn.example.com/thumb.jpg');
    expect(ogWithRealThumb.type).toBe('video.other');
    expect(ogWithRealThumb.twitterCard).toBe('summary_large_image');

    const ogUnsafeThumb = buildVideoOgMetadata({
      id: '550e8400-e29b-41d4-a716-446655440000',
      authorName: 'Kigali Crew',
      authorHandle: '@kigali',
      caption: '',
      thumbnailUrl: 'javascript:alert(1)',
    });
    expect(ogUnsafeThumb.image).toBe(DEFAULT_OG_IMAGE_URL);
    expect(buildShareSummaryText({ authorName: 'Amina', authorHandle: '@amina', caption: 'Hi' })).toContain('Amina');
  });

  it('blocks public sharing for private, followers-only, and moderation-removed videos', () => {
    expect(isVideoEligibleForPublicShare({ visibility: 'public', removedByModeration: false })).toBe(true);
    expect(isVideoEligibleForPublicShare({ visibility: 'private', removedByModeration: false })).toBe(false);
    expect(isVideoEligibleForPublicShare({ visibility: 'followers', removedByModeration: false })).toBe(false);
    expect(isVideoEligibleForPublicShare({ visibility: 'public', removedByModeration: true })).toBe(false);
  });

  it('enforces RLS, rate limiting, and service_role-only writes in sharing migration', async () => {
    const sql = await readProjectFile('supabase/migrations/20261230021154_tu_video_sharing_and_analytics.sql');
    expect(sql).toContain('alter table public.tu_video_share_events enable row level security');
    expect(sql).toContain('revoke insert, update, delete on table public.tu_video_share_events from public, anon, authenticated');
    expect(sql).toContain('revoke all on function public.tu_record_video_share_event');
    expect(sql).toContain('alter table public.tu_login_otps enable row level security');
    expect(sql).toContain('revoke all on table public.tu_login_otps from public, anon, authenticated');
  });

  it('escapes HTML metadata and serves /video/:videoId and /talent-unbound/video/:videoId in server.ts', async () => {
    const serverSrc = await readProjectFile('server.ts');
    expect(serverSrc).toContain('escapeHtmlMeta');
    expect(serverSrc).toContain('/video/:videoId');
    expect(serverSrc).toContain('/talent-unbound/video/:videoId');
    expect(serverSrc).toContain('og:image');
    expect(serverSrc).toContain('twitter:card');
  });
});

describe('Default App/APK Language & Official Email Sender', () => {
  it('defaults to English or supported official device language instead of hardcoded Swahili', () => {
    expect(detectDefaultAppLanguage('en-US')).toBe('en');
    expect(detectDefaultAppLanguage('fr-RW')).toBe('fr');
    expect(detectDefaultAppLanguage('es-ES')).toBe('es');
    expect(detectDefaultAppLanguage('sw-TZ')).toBe('sw');
    expect(detectDefaultAppLanguage('de-DE')).toBe('en');
    expect(detectDefaultAppLanguage([])).toBe('en');
  });

  it('uses Supabase Auth token-only OTP for sign-in and Resend for password reset', async () => {
    const authSrc = await readProjectFile('src/lib/supabaseAuth.ts');
    const magicTemplate = await readProjectFile('supabase/templates/magic_link.html');
    const legacyLoginFn = await readProjectFile('supabase/functions/tu-email-login/index.ts');
    const resetFn = await readProjectFile('supabase/functions/tu-password-reset/index.ts');
    expect(authSrc).toContain('signInWithOtp');
    expect(authSrc).toContain("type: input.type ?? 'email'");
    expect(magicTemplate).toContain('{{ .Token }}');
    expect(legacyLoginFn).toContain('DEPRECATED_AUTH_FLOW');
    expect(resetFn).toContain('TALENT UNBOUND <noreply@grseirefugeesports.org>');
  });
});
