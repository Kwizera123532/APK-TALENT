import { describe, expect, it } from 'bun:test';
import {
  MAX_VIDEO_DURATION_SECONDS,
  MAX_VIDEO_UPLOAD_BYTES,
  clearSignedPlaybackCache,
  createTextPostInSupabase,
  fetchProductionPostsFromSupabase,
  getCachedSignedPlaybackUrl,
  inferVideoMimeType,
  mapTuPostRowToSocialPost,
  mergePostsById,
  requestSignedPlaybackUrl,
  uploadVideoToR2AndCreatePost,
  validateVideoForR2Upload,
} from '../utils/r2Upload';
import { isSafePrivateR2Key, validateVideoDuration } from '../utils/securityPolicy';
import {
  R2_MAX_VIDEO_BYTES,
  R2_MAX_VIDEO_DURATION_SECONDS,
  createR2PresignedDeleteUrl,
  createR2PresignedGetUrl,
  createR2PresignedHeadUrl,
  createR2PresignedPutUrl,
  isSafeR2ObjectKey,
  resolveR2EndpointHost,
} from '../../supabase/functions/_shared/r2Signer';

interface MinimalBunRuntime {
  file(url: URL): { text(): Promise<string> };
}

async function readProjectFile(relPath: string): Promise<string> {
  const bunRuntime = (globalThis as unknown as { Bun: MinimalBunRuntime }).Bun;
  return bunRuntime.file(new URL(`../../${relPath}`, import.meta.url)).text();
}

describe('Private Cloudflare R2 Limits & Security (tu-r2-media)', () => {
  it('enforces exact 100 MB video size limit across client and server constants', () => {
    expect(MAX_VIDEO_UPLOAD_BYTES).toBe(100 * 1024 * 1024);
    expect(R2_MAX_VIDEO_BYTES).toBe(100 * 1024 * 1024);

    const exactLimit = validateVideoForR2Upload(
      { name: 'clip.mp4', type: 'video/mp4', size: 100 * 1024 * 1024 },
      120,
    );
    expect(exactLimit.ok).toBe(true);

    const tooLarge = validateVideoForR2Upload(
      { name: 'big.mp4', type: 'video/mp4', size: 100 * 1024 * 1024 + 1 },
      30,
    );
    expect(tooLarge.ok).toBe(false);
    expect(String(tooLarge.error)).toContain('100 MB');
  });

  it('enforces exact 180-second duration limit across client and server constants', () => {
    expect(MAX_VIDEO_DURATION_SECONDS).toBe(180);
    expect(R2_MAX_VIDEO_DURATION_SECONDS).toBe(180);

    expect(validateVideoDuration(180).ok).toBe(true);
    expect(validateVideoDuration(12.5).ok).toBe(true);
    expect(validateVideoDuration(0).ok).toBe(false);
    expect(validateVideoDuration(-3).ok).toBe(false);

    const tooLong = validateVideoDuration(180.4);
    expect(tooLong.ok).toBe(false);
    expect(String(tooLong.error)).toContain('180-second');
  });

  it('rejects unsafe extensions and non-video MIME types', () => {
    expect(
      validateVideoForR2Upload({ name: 'evil.svg', type: 'image/svg+xml', size: 1024 }, 10).ok,
    ).toBe(false);
    expect(
      validateVideoForR2Upload({ name: 'script.html', type: 'video/mp4', size: 1024 }, 10).ok,
    ).toBe(false);
    expect(
      validateVideoForR2Upload({ name: 'photo.jpg', type: 'image/jpeg', size: 1024 }, 10).ok,
    ).toBe(false);
    expect(
      validateVideoForR2Upload({ name: 'clip.mov', type: 'video/quicktime', size: 2048 }, 179).ok,
    ).toBe(true);
    expect(
      validateVideoForR2Upload({ name: 'clip.webm', type: 'video/webm', size: 2048 }, 179).ok,
    ).toBe(true);
  });

  it('validates private R2 object keys and rejects traversal/foreign prefixes', () => {
    const validVideoKey = 'videos/user-123/550e8400-e29b-41d4-a716-446655440000.mp4';
    const validThumbKey = 'thumbnails/user-123/550e8400-e29b-41d4-a716-446655440000.jpg';
    expect(isSafePrivateR2Key(validVideoKey)).toBe(true);
    expect(isSafePrivateR2Key(validThumbKey)).toBe(true);
    expect(isSafeR2ObjectKey(validVideoKey)).toBe(true);
    expect(isSafePrivateR2Key('../secret.mp4')).toBe(false);
    expect(isSafePrivateR2Key('videos/user-123/../../etc/passwd')).toBe(false);
    expect(isSafePrivateR2Key('/videos/user-123/clip.mp4')).toBe(false);
    expect(isSafePrivateR2Key('public/user-123/clip.mp4')).toBe(false);
  });

  it('validates R2_ENDPOINT host and blocks non-R2 or insecure endpoints', () => {
    expect(
      resolveR2EndpointHost(
        'abcdef1234567890abcdef1234567890',
        'https://abcdef1234567890abcdef1234567890.r2.cloudflarestorage.com',
      ),
    ).toBe('abcdef1234567890abcdef1234567890.r2.cloudflarestorage.com');
    expect(
      resolveR2EndpointHost(
        'abcdef1234567890abcdef1234567890',
        'https://abcdef1234567890abcdef1234567890.eu.r2.cloudflarestorage.com',
      ),
    ).toBe('abcdef1234567890abcdef1234567890.eu.r2.cloudflarestorage.com');
    expect(resolveR2EndpointHost('abcdef1234567890abcdef1234567890', undefined)).toBe(
      'abcdef1234567890abcdef1234567890.r2.cloudflarestorage.com',
    );

    let rejectedSupabase = false;
    try {
      resolveR2EndpointHost(
        'abcdef1234567890abcdef1234567890',
        'https://zrrswraouvjceoacrkhw.supabase.co',
      );
    } catch {
      rejectedSupabase = true;
    }
    expect(rejectedSupabase).toBe(true);

    let rejectedHttp = false;
    try {
      resolveR2EndpointHost(
        'abcdef1234567890abcdef1234567890',
        'http://abcdef1234567890abcdef1234567890.r2.cloudflarestorage.com',
      );
    } catch {
      rejectedHttp = true;
    }
    expect(rejectedHttp).toBe(true);
  });

  it('signs valid AWS SigV4 PUT, GET, HEAD, and DELETE URLs using R2_ENDPOINT', async () => {
    const endpoint = 'https://abcdef1234567890abcdef1234567890.eu.r2.cloudflarestorage.com';
    const base = {
      accountId: 'abcdef1234567890abcdef1234567890',
      accessKeyId: 'TESTACCESSKEY123456',
      secretAccessKey: 'test-secret-access-key-not-real',
      bucketName: 'talent-unbound-videos',
      endpoint,
      objectKey: 'videos/user-123/550e8400-e29b-41d4-a716-446655440000.mp4',
      now: new Date('2026-12-29T12:00:00Z'),
    };

    const put = await createR2PresignedPutUrl({
      ...base,
      contentType: 'video/mp4',
      expiresInSeconds: 300,
    });
    const get = await createR2PresignedGetUrl({ ...base, expiresInSeconds: 900 });
    const head = await createR2PresignedHeadUrl({ ...base, expiresInSeconds: 120 });
    const del = await createR2PresignedDeleteUrl({ ...base, expiresInSeconds: 120 });

    for (const url of [put.uploadUrl, get.downloadUrl, head.headUrl, del.deleteUrl]) {
      const parsed = new URL(url);
      expect(parsed.protocol).toBe('https:');
      expect(parsed.hostname).toBe('abcdef1234567890abcdef1234567890.eu.r2.cloudflarestorage.com');
      expect(parsed.pathname).toBe(
        '/talent-unbound-videos/videos/user-123/550e8400-e29b-41d4-a716-446655440000.mp4',
      );
      expect(parsed.searchParams.get('X-Amz-Algorithm')).toBe('AWS4-HMAC-SHA256');
      expect((parsed.searchParams.get('X-Amz-Signature') ?? '').length).toBe(64);
    }
    expect(new URL(put.uploadUrl).searchParams.get('X-Amz-SignedHeaders')).toBe('content-type;host');
    expect(new URL(get.downloadUrl).searchParams.get('X-Amz-SignedHeaders')).toBe('host');
    expect(new URL(head.headUrl).searchParams.get('X-Amz-SignedHeaders')).toBe('host');
  });

  it('executes presign_upload -> PUT -> verify_upload -> create_post -> cached playback flow', async () => {
    clearSignedPlaybackCache();
    const calledActions: string[] = [];
    const uploadedUrls: string[] = [];
    const progressMarks: number[] = [];
    const baseNow = 1_760_000_000_000;
    const videoKey = 'videos/u1/550e8400-e29b-41d4-a716-446655440000.mp4';
    const thumbKey = 'thumbnails/u1/550e8400-e29b-41d4-a716-446655440000.jpg';

    const mockDeps = {
      now: () => baseNow,
      invoke: async <T,>(
        fnName: string,
        opts: { accessToken?: string | null; body?: Record<string, unknown> },
      ) => {
        expect(fnName).toBe('tu-r2-media');
        const action = String(opts.body?.action ?? '');
        calledActions.push(action);

        if (action === 'presign_upload') {
          return {
            ok: true,
            status: 200,
            data: {
              ok: true,
              videoUploadUrl: `https://acct.r2.cloudflarestorage.com/talent-unbound-videos/${videoKey}?sig=put`,
              videoKey,
              videoContentType: 'video/mp4',
              thumbnailUploadUrl: `https://acct.r2.cloudflarestorage.com/talent-unbound-videos/${thumbKey}?sig=tput`,
              thumbnailKey: thumbKey,
              thumbnailContentType: 'image/jpeg',
              maxBytes: 100 * 1024 * 1024,
              maxDurationSeconds: 180,
              expiresInSeconds: 300,
            } as T,
          };
        }
        if (action === 'verify_upload') {
          return {
            ok: true,
            status: 200,
            data: {
              ok: true,
              verified: true,
              videoKey,
              sizeBytes: 2048,
              contentType: 'video/mp4',
              thumbnailVerified: true,
              thumbnailKey: thumbKey,
            } as T,
          };
        }
        if (action === 'create_post') {
          return {
            ok: true,
            status: 200,
            data: {
              ok: true,
              post: {
                id: 'post-uuid-1',
                author_id: 'u1',
                author_name: 'Kigali Dancer',
                author_handle: '@kigali',
                caption: 'Private R2 test',
                hashtags: ['#TalentUnbound'],
                media_type: 'VIDEO',
                media_storage_provider: 'cloudflare-r2-private',
                media_key: videoKey,
                thumbnail_key: thumbKey,
                media_verified: true,
                media_size_bytes: 2048,
                media_duration_seconds: 42,
                visibility: 'public',
                created_at: '2026-12-29T12:00:00Z',
              },
              playbackUrl: `https://acct.r2.cloudflarestorage.com/talent-unbound-videos/${videoKey}?sig=get1`,
              thumbnailPlaybackUrl: `https://acct.r2.cloudflarestorage.com/talent-unbound-videos/${thumbKey}?sig=tget1`,
              expiresInSeconds: 900,
            } as T,
          };
        }
        if (action === 'presign_playback') {
          return {
            ok: true,
            status: 200,
            data: {
              ok: true,
              objectKey: videoKey,
              playbackUrl: `https://acct.r2.cloudflarestorage.com/talent-unbound-videos/${videoKey}?sig=get2`,
              expiresInSeconds: 900,
              expiresAt: baseNow + 900_000,
            } as T,
          };
        }
        return { ok: false, status: 400, error: 'unexpected action' };
      },
      putFile: async (url: string, _body: Blob | File, _ct: string, onPct?: (n: number) => void) => {
        uploadedUrls.push(url);
        onPct?.(50);
        onPct?.(100);
      },
    };

    const file = new File([new Uint8Array(2048)], 'dance.mp4', { type: 'video/mp4' });
    const thumb = new Blob([new Uint8Array(512)], { type: 'image/jpeg' });
    const res = await uploadVideoToR2AndCreatePost({
      file,
      durationSeconds: 42,
      thumbnailBlob: thumb,
      caption: 'Private R2 test',
      hashtags: ['#TalentUnbound'],
      accessToken: 'valid-jwt-token-placeholder',
      onProgress: (e) => progressMarks.push(e.percent),
      deps: mockDeps,
    });

    expect(res.ok).toBe(true);
    expect(calledActions.join(',')).toBe('presign_upload,verify_upload,create_post');
    expect(uploadedUrls.length).toBe(2);
    expect(progressMarks[progressMarks.length - 1]).toBe(100);
    if (res.ok) {
      expect(res.post.mediaKey).toBe(videoKey);
      expect(res.post.thumbnailKey).toBe(thumbKey);
      expect(res.post.mediaVerified).toBe(true);
      expect(res.post.mediaUrl).toBeNull();
    }

    // Immediate playback uses cache (no extra Edge Function call)
    expect(getCachedSignedPlaybackUrl(videoKey, baseNow)).toContain('sig=get1');
    const cachedRes = await requestSignedPlaybackUrl(videoKey, null, { deps: mockDeps });
    expect(cachedRes.ok).toBe(true);
    expect(calledActions.length).toBe(3);

    // Force refresh requests a fresh signed GET URL from tu-r2-media
    const refreshed = await requestSignedPlaybackUrl(videoKey, null, {
      forceRefresh: true,
      deps: mockDeps,
    });
    expect(refreshed.ok).toBe(true);
    if (refreshed.ok) {
      expect(refreshed.url).toContain('sig=get2');
    }
    expect(calledActions[3]).toBe('presign_playback');
  });

  it('fails cleanly when verify_upload rejects instead of creating a fake local post', async () => {
    const videoKey = 'videos/u1/550e8400-e29b-41d4-a716-446655440000.mp4';
    const file = new File([new Uint8Array(1024)], 'clip.mp4', { type: 'video/mp4' });
    const res = await uploadVideoToR2AndCreatePost({
      file,
      durationSeconds: 15,
      caption: 'Should not persist',
      hashtags: ['#Test'],
      accessToken: 'valid-jwt-token-placeholder',
      deps: {
        invoke: async <T,>(_fn: string, opts: { body?: Record<string, unknown> }) => {
          if (opts.body?.action === 'presign_upload') {
            return {
              ok: true,
              status: 200,
              data: {
                ok: true,
                videoUploadUrl: `https://acct.r2.cloudflarestorage.com/talent-unbound-videos/${videoKey}?sig=put`,
                videoKey,
                videoContentType: 'video/mp4',
                thumbnailUploadUrl: null,
                thumbnailKey: null,
                thumbnailContentType: null,
                maxBytes: 100 * 1024 * 1024,
                maxDurationSeconds: 180,
                expiresInSeconds: 300,
              } as T,
            };
          }
          return {
            ok: false,
            status: 404,
            error: 'Uploaded video was not found in private Cloudflare R2 storage.',
          };
        },
        putFile: async () => {},
      },
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe('VERIFY_FAILED');
    }
  });

  it('maps public.tu_posts rows safely without exposing unsafe URLs', () => {
    const mapped = mapTuPostRowToSocialPost({
      id: 'p1',
      author_id: 'u1',
      author_name: 'Amina',
      author_handle: '@amina',
      author_avatar: 'javascript:alert(1)',
      caption: 'Hello world',
      hashtags: ['#Music'],
      media_type: 'VIDEO',
      media_key: 'videos/u1/test-clip.mp4',
      thumbnail_key: '../escape.jpg',
      media_url: 'https://legacy.example.com/public.mp4',
      media_verified: true,
      media_size_bytes: 4096,
      media_duration_seconds: 90,
      visibility: 'public',
    });

    expect(mapped.mediaKey).toBe('videos/u1/test-clip.mp4');
    expect(mapped.thumbnailKey).toBeNull();
    expect(mapped.mediaUrl).toBeNull();
    expect(mapped.authorAvatar).toBeNull();
    expect(mapped.mediaVerified).toBe(true);
    expect(mapped.mediaDurationSeconds).toBe(90);
  });

  it('removes legacy VITE_R2_PUBLIC_BASE_URL from .env.example and documents exact 5 secrets', async () => {
    const envExample = await readProjectFile('.env.example');
    expect(envExample.includes('VITE_R2_PUBLIC_BASE_URL')).toBe(false);
    expect(envExample.includes('R2_PUBLIC_BASE_URL')).toBe(false);
    for (const secret of [
      'CLOUDFLARE_ACCOUNT_ID',
      'R2_ACCESS_KEY_ID',
      'R2_SECRET_ACCESS_KEY',
      'R2_BUCKET_NAME',
      'R2_ENDPOINT',
    ]) {
      expect(envExample).toContain(secret);
    }
  });

  it('infers canonical video MIME type for mobile pickers returning empty file.type', () => {
    expect(inferVideoMimeType({ name: 'clip.mp4', type: '' })).toBe('video/mp4');
    expect(inferVideoMimeType({ name: 'clip.m4v', type: 'video/x-m4v' })).toBe('video/mp4');
    expect(inferVideoMimeType({ name: 'clip.MOV', type: '' })).toBe('video/quicktime');
    expect(inferVideoMimeType({ name: 'clip.webm', type: '' })).toBe('video/webm');
    expect(inferVideoMimeType({ name: 'photo.jpg', type: 'image/jpeg' })).toBeNull();

    const check = validateVideoForR2Upload(
      { name: 'android_video.mp4', type: '', size: 1024 * 1024 },
      45,
    );
    expect(check.ok).toBe(true);
    expect(check.normalizedMime).toBe('video/mp4');
  });

  it('merges posts by id cleanly without dropping newly published posts', () => {
    const older = mapTuPostRowToSocialPost({
      id: 'p-old',
      author_id: 'u1',
      caption: 'Old',
      media_type: 'TEXT',
      visibility: 'public',
      created_at: '2026-12-28T10:00:00Z',
    });
    const fresh = mapTuPostRowToSocialPost({
      id: 'p-new',
      author_id: 'u1',
      caption: 'Fresh post',
      media_type: 'VIDEO',
      media_key: 'videos/u1/clip.mp4',
      media_verified: true,
      visibility: 'public',
      created_at: '2026-12-29T12:00:00Z',
    });
    const freshUpdated = { ...fresh, caption: 'Fresh post updated' };
    const merged = mergePostsById([freshUpdated], [fresh, older]);
    expect(merged.map((p) => p.id).join(',')).toBe('p-new,p-old');
    expect(merged[0]?.caption).toBe('Fresh post updated');
  });

  it('loads the public feed first, then falls back to public-only after an expired authenticated request', async () => {
    const procEnv = (
      globalThis as unknown as { process?: { env: Record<string, string | undefined> } }
    ).process?.env;
    const prevFetch = globalThis.fetch;
    const prevEnvKey = procEnv?.VITE_SUPABASE_PUBLISHABLE_KEY;
    if (procEnv) {
      procEnv.VITE_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test_key_1234567890';
    }
    const seenCalls: Array<{ url: string; auth?: string }> = [];
    let callCount = 0;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      callCount += 1;
      const headers = (init?.headers ?? {}) as Record<string, string>;
      seenCalls.push({ url: String(input), auth: headers.Authorization });
      if (callCount === 2) {
        return new Response(JSON.stringify({ message: 'JWT expired' }), { status: 401 });
      }
      return new Response(
        JSON.stringify([
          {
            id: 'pub-1',
            author_id: 'u1',
            caption: 'Hello Home Feed',
            media_type: 'TEXT',
            visibility: 'public',
            removed_by_moderation: null,
            created_at: '2026-12-29T12:00:00Z',
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    try {
      const res = await fetchProductionPostsFromSupabase({
        accessToken: 'expired.jwt.token.value',
        includeOwnNonPublic: true,
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.posts.length).toBe(1);
        expect(res.posts[0]?.id).toBe('pub-1');
      }
      expect(seenCalls.length).toBe(3);
      expect(seenCalls[0]?.auth).toBeUndefined();
      expect(seenCalls[0]?.url).toContain('visibility=eq.public');
      expect(seenCalls[0]?.url).not.toContain('moderation_status');
      expect(seenCalls[1]?.auth).toBe('Bearer expired.jwt.token.value');
      expect(seenCalls[1]?.url).toContain('moderation_status.eq.ACTIVE');
      expect(seenCalls[1]?.url).not.toContain('visibility=eq.public');
      expect(seenCalls[2]?.auth).toBeUndefined();
      expect(seenCalls[2]?.url).toContain('visibility=eq.public');
      expect(seenCalls[2]?.url).not.toContain('moderation_status');
      expect(seenCalls[2]?.url).not.toContain('removed_by_moderation');
    } finally {
      globalThis.fetch = prevFetch;
      if (procEnv) {
        if (prevEnvKey === undefined) {
          delete procEnv.VITE_SUPABASE_PUBLISHABLE_KEY;
        } else {
          procEnv.VITE_SUPABASE_PUBLISHABLE_KEY = prevEnvKey;
        }
      }
    }
  });

  it('persists authenticated TEXT posts to public.tu_posts matching RLS rules', async () => {
    const procEnv = (
      globalThis as unknown as { process?: { env: Record<string, string | undefined> } }
    ).process?.env;
    const prevFetch = globalThis.fetch;
    const prevEnvKey = procEnv?.VITE_SUPABASE_PUBLISHABLE_KEY;
    if (procEnv) {
      procEnv.VITE_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test_key_1234567890';
    }
    const capturedBodies: Array<Record<string, unknown>> = [];
    const capturedAuths: string[] = [];

    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      capturedAuths.push(headers.Authorization ?? '');
      capturedBodies.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>);
      return new Response(
        JSON.stringify([
          {
            id: 'txt-1',
            author_id: 'u-auth-1',
            caption: 'Going live tonight!',
            media_type: 'TEXT',
            media_verified: false,
            removed_by_moderation: false,
            visibility: 'public',
            created_at: '2026-12-29T13:00:00Z',
          },
        ]),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    try {
      const unauth = await createTextPostInSupabase({
        caption: 'No auth',
        hashtags: ['#TalentUnbound'],
        authorId: 'u-auth-1',
        accessToken: '',
      });
      expect(unauth.ok).toBe(false);

      const res = await createTextPostInSupabase({
        caption: 'Going live tonight!',
        hashtags: ['TalentUnbound', '#Music'],
        category: 'Music',
        visibility: 'public',
        authorId: 'u-auth-1',
        authorName: 'Seb',
        authorHandle: '@seb',
        accessToken: 'valid.jwt.token.value',
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.post.id).toBe('txt-1');
        expect(res.post.mediaType).toBe('TEXT');
      }
      const savedBody = capturedBodies[0];
      expect(capturedAuths[0]).toBe('Bearer valid.jwt.token.value');
      expect(savedBody?.media_verified).toBe(false);
      expect(savedBody?.removed_by_moderation).toBe(false);
      expect(savedBody?.media_type).toBe('TEXT');
      expect(savedBody?.author_id).toBe('u-auth-1');
    } finally {
      globalThis.fetch = prevFetch;
      if (procEnv) {
        if (prevEnvKey === undefined) {
          delete procEnv.VITE_SUPABASE_PUBLISHABLE_KEY;
        } else {
          procEnv.VITE_SUPABASE_PUBLISHABLE_KEY = prevEnvKey;
        }
      }
    }
  });

  it('uses explicit anon-safe columns for guests, supports offset pagination, and falls back safely for authenticated users', async () => {
    const procEnv = (
      globalThis as unknown as { process?: { env: Record<string, string | undefined> } }
    ).process?.env;
    const prevFetch = globalThis.fetch;
    const prevEnvKey = procEnv?.VITE_SUPABASE_PUBLISHABLE_KEY;
    if (procEnv) {
      procEnv.VITE_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test_key_1234567890';
    }
    const seenUrls: string[] = [];

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      seenUrls.push(url);
      if (url.includes('moderation_status')) {
        return new Response(
          JSON.stringify({ code: '42703', message: 'column tu_posts.moderation_status does not exist' }),
          { status: 400, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('removed_by_moderation')) {
        return new Response(
          JSON.stringify({ code: '42501', message: 'permission denied for table tu_posts' }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify([
          {
            id: 'live-active-1',
            author_id: 'u1',
            caption: 'Live active post',
            media_type: 'TEXT',
            visibility: 'public',
            moderation_status: 'ACTIVE',
            created_at: '2026-12-29T17:00:00Z',
          },
          {
            id: 'live-hidden-1',
            author_id: 'u2',
            caption: 'Hidden post',
            media_type: 'TEXT',
            visibility: 'public',
            moderation_status: 'HIDDEN',
            created_at: '2026-12-29T16:00:00Z',
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    try {
      // Guest feed never requests select=* or denied moderation columns.
      const guestRes = await fetchProductionPostsFromSupabase({ limit: 15, offset: 30 });
      expect(guestRes.ok).toBe(true);
      expect(seenUrls.length).toBe(1);
      expect(seenUrls[0]).not.toContain('select=*');
      expect(seenUrls[0]).not.toContain('moderation_status');
      expect(seenUrls[0]).not.toContain('removed_by_moderation');
      expect(seenUrls[0]).toContain('limit=15');
      expect(seenUrls[0]).toContain('offset=30');

      seenUrls.length = 0;
      const authRes = await fetchProductionPostsFromSupabase({
        accessToken: 'valid.jwt.token.value',
        includeOwnNonPublic: true,
      });
      expect(authRes.ok).toBe(true);
      if (authRes.ok) {
        expect(authRes.posts.map((p) => p.id).join(',')).toBe('live-active-1');
      }
      expect(seenUrls.length).toBe(4);
      expect(seenUrls[0]).toContain('visibility=eq.public');
      expect(seenUrls[0]).not.toContain('moderation_status');
      expect(seenUrls[1]).toContain('moderation_status.eq.ACTIVE');
      expect(seenUrls[2]).toContain('removed_by_moderation');
      expect(seenUrls[3]).toContain('visibility=eq.public');
      expect(seenUrls[3]).not.toContain('moderation_status');
      expect(seenUrls[3]).not.toContain('removed_by_moderation');

      const mappedRemoved = mapTuPostRowToSocialPost({
        id: 'mod-1',
        author_id: 'u1',
        caption: 'Removed',
        moderation_status: 'REMOVED',
      });
      expect(mappedRemoved.removedByModeration).toBe(true);

      const mappedRemovedAt = mapTuPostRowToSocialPost({
        id: 'mod-2',
        author_id: 'u1',
        caption: 'Removed by timestamp',
        removed_at: '2026-12-30T00:00:00Z',
      });
      expect(mappedRemovedAt.removedByModeration).toBe(true);
    } finally {
      globalThis.fetch = prevFetch;
      if (procEnv) {
        if (prevEnvKey === undefined) {
          delete procEnv.VITE_SUPABASE_PUBLISHABLE_KEY;
        } else {
          procEnv.VITE_SUPABASE_PUBLISHABLE_KEY = prevEnvKey;
        }
      }
    }
  });

  it('keeps already-loaded public posts when authenticated RLS is denied on tu_follows', async () => {
    const procEnv = (
      globalThis as unknown as { process?: { env: Record<string, string | undefined> } }
    ).process?.env;
    const prevFetch = globalThis.fetch;
    const prevEnvKey = procEnv?.VITE_SUPABASE_PUBLISHABLE_KEY;
    if (procEnv) {
      procEnv.VITE_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test_key_1234567890';
    }
    const seenCalls: Array<{ url: string; auth?: string }> = [];

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      seenCalls.push({ url: String(input), auth: headers.Authorization });
      if (!headers.Authorization) {
        return new Response(
          JSON.stringify([{
            id: 'public-before-follows',
            author_id: 'creator-1',
            caption: 'Public video survives follow RLS failure',
            media_type: 'TEXT',
            visibility: 'public',
            created_at: '2026-12-30T10:00:00Z',
          }]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({ code: '42501', message: 'permission denied for table tu_follows' }),
        { status: 403, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    try {
      const res = await fetchProductionPostsFromSupabase({
        accessToken: 'valid.jwt.token.value',
        includeOwnNonPublic: true,
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.posts.map((post) => post.id).join(',')).toBe('public-before-follows');
      }
      expect(seenCalls.length).toBe(2);
      expect(seenCalls[0]?.auth).toBeUndefined();
      expect(seenCalls[0]?.url).toContain('visibility=eq.public');
      expect(seenCalls[1]?.auth).toBe('Bearer valid.jwt.token.value');
    } finally {
      globalThis.fetch = prevFetch;
      if (procEnv) {
        if (prevEnvKey === undefined) {
          delete procEnv.VITE_SUPABASE_PUBLISHABLE_KEY;
        } else {
          procEnv.VITE_SUPABASE_PUBLISHABLE_KEY = prevEnvKey;
        }
      }
    }
  });

  it('retries text post insert cleanly if live tu_posts lacks removed_by_moderation', async () => {
    const procEnv = (
      globalThis as unknown as { process?: { env: Record<string, string | undefined> } }
    ).process?.env;
    const prevFetch = globalThis.fetch;
    const prevEnvKey = procEnv?.VITE_SUPABASE_PUBLISHABLE_KEY;
    if (procEnv) {
      procEnv.VITE_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test_key_1234567890';
    }
    const bodies: Array<Record<string, unknown>> = [];

    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      bodies.push(body);
      if ('removed_by_moderation' in body) {
        return new Response(
          JSON.stringify({ message: 'column "removed_by_moderation" of relation "tu_posts" does not exist' }),
          { status: 400, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify([
          {
            id: 'txt-retry-1',
            author_id: 'u-auth-1',
            caption: 'Works on live schema',
            media_type: 'TEXT',
            visibility: 'public',
            moderation_status: 'ACTIVE',
            created_at: '2026-12-29T17:10:00Z',
          },
        ]),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    try {
      const res = await createTextPostInSupabase({
        caption: 'Works on live schema',
        hashtags: ['#TalentUnbound'],
        authorId: 'u-auth-1',
        accessToken: 'valid.jwt.token.value',
      });
      expect(res.ok).toBe(true);
      expect(bodies.length).toBe(2);
      expect('removed_by_moderation' in (bodies[0] ?? {})).toBe(true);
      expect('removed_by_moderation' in (bodies[1] ?? {})).toBe(false);
    } finally {
      globalThis.fetch = prevFetch;
      if (procEnv) {
        if (prevEnvKey === undefined) {
          delete procEnv.VITE_SUPABASE_PUBLISHABLE_KEY;
        } else {
          procEnv.VITE_SUPABASE_PUBLISHABLE_KEY = prevEnvKey;
        }
      }
    }
  });
});
