import {
  getAdminClient,
  getCorsHeaders,
  getUserRoleState,
  jsonResponse,
  verifyAuthenticatedUser,
} from '../_shared/security.ts';

function base64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function signLiveKitJwt(
  apiKey: string,
  apiSecret: string,
  claims: Record<string, unknown>,
): Promise<string> {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(JSON.stringify({ iss: apiKey, ...claims }));
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(apiSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(`${header}.${payload}`),
  );
  return `${header}.${payload}.${base64UrlEncode(new Uint8Array(sig))}`;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return jsonResponse(req, 405, { error: 'Method not allowed.' });
  }

  let admin;
  try {
    admin = getAdminClient();
  } catch (err) {
    return jsonResponse(req, 500, { error: err instanceof Error ? err.message : 'Config error.' });
  }

  const user = await verifyAuthenticatedUser(req, admin);
  if (!user) return jsonResponse(req, 401, { error: 'Authentication required.' });

  const { suspended } = await getUserRoleState(admin, user.userId);
  if (suspended) return jsonResponse(req, 403, { error: 'Suspended accounts cannot access LIVE rooms.' });

  const livekitUrl = (Deno.env.get('LIVEKIT_URL') ?? '').trim();
  const livekitKey = (Deno.env.get('LIVEKIT_API_KEY') ?? '').trim();
  const livekitSecret = (Deno.env.get('LIVEKIT_API_SECRET') ?? '').trim();

  if (!livekitUrl || !livekitKey || !livekitSecret) {
    return jsonResponse(req, 503, {
      ok: false,
      code: 'LIVE_PROVIDER_NOT_CONFIGURED',
      error: 'Real LIVE streaming provider credentials (LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET) are not configured yet.',
    });
  }

  const body = (await req.json().catch(() => ({}))) as { roomName?: string; role?: string };
  const roomName = String(body.roomName ?? '').trim();
  if (!/^[a-zA-Z0-9_-]{3,80}$/.test(roomName)) {
    return jsonResponse(req, 400, { error: 'Invalid room name.' });
  }

  const canPublish = body.role === 'host';
  if (canPublish) {
    const { data: session } = await admin
      .from('tu_live_sessions')
      .select('host_id, status')
      .eq('room_name', roomName)
      .maybeSingle();
    if (!session || session.host_id !== user.userId) {
      return jsonResponse(req, 403, { error: 'Only the stream host can publish to this room.' });
    }
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const token = await signLiveKitJwt(livekitKey, livekitSecret, {
    sub: user.userId,
    nbf: nowSec - 5,
    exp: nowSec + 900, // 15-minute short-lived token
    video: {
      room: roomName,
      roomJoin: true,
      canPublish,
      canSubscribe: true,
      canPublishData: true,
    },
  });

  return jsonResponse(req, 200, { ok: true, url: livekitUrl, token, expiresInSec: 900 });
});
