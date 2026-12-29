import { describe, expect, it } from 'bun:test';
import {
  MAX_VIDEO_DURATION_SECONDS,
  MAX_VIDEO_UPLOAD_BYTES,
  buildSupabaseVideoMetadataRow,
  validateVideoForR2Upload,
} from '../utils/r2Upload';
import { isAllowedR2PublicVideoUrl, validateVideoDuration } from '../utils/securityPolicy';
import {
  createR2PresignedPutUrl,
  isSafeR2ObjectKey,
  normalizeR2PublicBaseUrl,
} from '../../supabase/functions/_shared/r2Signer';

describe('Cloudflare R2 Video Limits & Metadata Safeguards', () => {
  it('enforces a hard 100 MiB upload cap for every account tier', () => {
    expect(MAX_VIDEO_UPLOAD_BYTES).toBe(100 * 1024 * 1024);
    const exactLimit = validateVideoForR2Upload(
      { name: 'clip.mp4', type: 'video/mp4', size: 100 * 1024 * 1024 }, 180,
    );
    expect(exactLimit.ok).toBe(true);
    const tooLarge = validateVideoForR2Upload(
      { name: 'big.mp4', type: 'video/mp4', size: 100 * 1024 * 1024 + 1 }, 30,
    );
    expect(tooLarge.ok).toBe(false);
    expect(String(tooLarge.error)).toContain('100 MB');
    const premium = { premium: true, max_bytes: 5 * 1024 * 1024 * 1024, max_duration_seconds: 300, daily_limit: null, uploads_used_today: 9, uploads_remaining_today: null };
    expect(validateVideoForR2Upload(
      { name: 'premium.mp4', type: 'video/mp4', size: 101 * 1024 * 1024 }, 120, premium,
    ).ok).toBe(false);
  });

  it('enforces a hard 180-second duration cap for every account tier', () => {
    expect(MAX_VIDEO_DURATION_SECONDS).toBe(180);
    expect(validateVideoDuration(180).ok).toBe(true);
    expect(validateVideoDuration(12.5).ok).toBe(true);
    expect(validateVideoDuration(0).ok).toBe(false);
    expect(validateVideoDuration(-3).ok).toBe(false);
    const tooLong = validateVideoDuration(180.2);
    expect(tooLong.ok).toBe(false);
    expect(String(tooLong.error)).toContain('180-second');
  });

  it('caps Premium upload policies at 100 MiB and 180 seconds too', () => {
    const premium = { premium: true, max_bytes: 5 * 1024 * 1024 * 1024, max_duration_seconds: 300, daily_limit: null, uploads_used_today: 9, uploads_remaining_today: null };
    expect(validateVideoForR2Upload(
      { name: 'premium.mp4', type: 'video/mp4', size: 100 * 1024 * 1024 }, 180, premium,
    ).ok).toBe(true);
    expect(validateVideoForR2Upload(
      { name: 'premium.mp4', type: 'video/mp4', size: 100 * 1024 * 1024 + 1 }, 180, premium,
    ).ok).toBe(false);
    expect(validateVideoForR2Upload(
      { name: 'premium.mp4', type: 'video/mp4', size: 1024 }, 180.1, premium,
    ).ok).toBe(false);
  });

  it('rejects unsafe file extensions and non-video MIME types', () => {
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
      validateVideoForR2Upload({ name: 'clip.mov', type: 'video/quicktime', size: 2048 }, 59).ok,
    ).toBe(true);
    expect(
      validateVideoForR2Upload({ name: 'clip.webm', type: 'video/webm', size: 2048 }, 59).ok,
    ).toBe(true);
  });

  it('blocks Supabase Storage URLs and allows only HTTPS R2 public video URLs', () => {
    expect(
      isAllowedR2PublicVideoUrl('https://media.grseirefugeesports.org/videos/user-1/abc.mp4'),
    ).toBe(true);
    expect(
      isAllowedR2PublicVideoUrl('https://pub-123456.r2.dev/videos/user-1/abc.mp4'),
    ).toBe(true);
    expect(
      isAllowedR2PublicVideoUrl(
        'https://zrrswraouvjceoacrkhw.supabase.co/storage/v1/object/public/tu-media/a.mp4',
      ),
    ).toBe(false);
    expect(isAllowedR2PublicVideoUrl('http://media.example.com/a.mp4')).toBe(false);
    expect(isAllowedR2PublicVideoUrl('javascript:alert(1)')).toBe(false);
    expect(normalizeR2PublicBaseUrl('https://media.example.com///')).toBe(
      'https://media.example.com',
    );
    expect(
      normalizeR2PublicBaseUrl('https://zrrswraouvjceoacrkhw.supabase.co/storage/v1'),
    ).toBe(null);
  });

  it('builds Supabase videos row containing ONLY video_url, thumbnail_url, caption, and hashtags', () => {
    const res = buildSupabaseVideoMetadataRow({
      videoUrl: 'https://media.example.com/videos/u1/clip.mp4',
      thumbnailUrl: 'https://media.example.com/thumbnails/u1/clip.jpg',
      caption: 'Kigali dance showcase',
      hashtags: ['Dance', '#TalentUnbound'],
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(Object.keys(res.row).sort().join(',')).toBe(
        'caption,hashtags,thumbnail_url,video_url',
      );
      expect(res.row.hashtags.join(',')).toBe('#Dance,#TalentUnbound');
    }

    const blocked = buildSupabaseVideoMetadataRow({
      videoUrl: 'https://zrrswraouvjceoacrkhw.supabase.co/storage/v1/object/public/tu-media/x.mp4',
      thumbnailUrl: null,
      caption: 'Bad URL',
      hashtags: [],
    });
    expect(blocked.ok).toBe(false);
  });

  it('generates valid AWS SigV4 presigned PUT URLs for Cloudflare R2 and validates object keys', async () => {
    expect(isSafeR2ObjectKey('videos/user-123/550e8400-e29b-41d4-a716-446655440000.mp4')).toBe(
      true,
    );
    expect(isSafeR2ObjectKey('../secret.mp4')).toBe(false);
    expect(isSafeR2ObjectKey('videos/user-123/../../etc/passwd')).toBe(false);
    expect(isSafeR2ObjectKey('other/user-123/clip.mp4')).toBe(false);

    const signed = await createR2PresignedPutUrl({
      accountId: 'abcdef1234567890abcdef1234567890',
      accessKeyId: 'TESTACCESSKEY123456',
      secretAccessKey: 'test-secret-access-key-not-real',
      bucketName: 'talent-unbound-videos',
      objectKey: 'videos/user-123/550e8400-e29b-41d4-a716-446655440000.mp4',
      contentType: 'video/mp4',
      expiresInSeconds: 300,
      now: new Date('2026-12-28T12:00:00Z'),
    });

    const parsed = new URL(signed.uploadUrl);
    expect(parsed.protocol).toBe('https:');
    expect(parsed.hostname).toBe(
      'abcdef1234567890abcdef1234567890.r2.cloudflarestorage.com',
    );
    expect(parsed.pathname).toBe(
      '/talent-unbound-videos/videos/user-123/550e8400-e29b-41d4-a716-446655440000.mp4',
    );
    expect(parsed.searchParams.get('X-Amz-Algorithm')).toBe('AWS4-HMAC-SHA256');
    expect(parsed.searchParams.get('X-Amz-SignedHeaders')).toBe('content-type;host');
    expect(parsed.searchParams.get('X-Amz-Expires')).toBe('300');
    expect(parsed.searchParams.get('X-Amz-Date')).toBe('20261228T120000Z');
    expect(parsed.searchParams.get('X-Amz-Credential')).toBe(
      'TESTACCESSKEY123456/20261228/auto/s3/aws4_request',
    );
    expect((parsed.searchParams.get('X-Amz-Signature') ?? '').length).toBe(64);
  });
});
