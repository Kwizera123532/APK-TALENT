import {
  getAdminClient,
  getCorsHeaders,
  jsonResponse,
  timingSafeEqual,
} from '../_shared/security.ts';

interface FcmServiceAccount {
  client_email: string;
  private_key: string;
  project_id: string;
  token_uri?: string;
}

function base64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function pemToDer(pem: string): ArrayBuffer {
  const cleaned = pem
    .replace(/-----BEGIN [A-Z ]+-----/g, '')
    .replace(/-----END [A-Z ]+-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

async function getFcmAccessToken(sa: FcmServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: sa.token_uri ?? 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    }),
  );
  const signingInput = `${header}.${claim}`;
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToDer(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(signingInput),
  );
  const jwt = `${signingInput}.${base64UrlEncode(new Uint8Array(sig))}`;

  const tokenRes = await fetch(sa.token_uri ?? 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });
  if (!tokenRes.ok) {
    throw new Error(`FCM OAuth token exchange failed (HTTP ${tokenRes.status})`);
  }
  const data = (await tokenRes.json()) as { access_token?: string };
  if (!data.access_token) throw new Error('FCM OAuth response missing access_token');
  return data.access_token;
}

const PREF_FIELD_BY_CATEGORY: Record<string, string> = {
  FOLLOW: 'follow_enabled',
  NEW_POST: 'new_post_enabled',
  MILESTONE: 'milestone_enabled',
  GIFT: 'gift_enabled',
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return jsonResponse(req, 405, { error: 'Method not allowed. Use POST.' });
  }

  // Strictly internal trigger: requires matching server cron secret or service-role bearer token
  const expectedSecret = (Deno.env.get('TU_PUSH_DISPATCH_SECRET') ?? '').trim();
  const providedSecret = (req.headers.get('x-tu-cron-secret') ?? '').trim();
  const serviceKey = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '').trim();
  const authHeader = (req.headers.get('Authorization') ?? '').trim();
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  const secretOk = Boolean(expectedSecret && providedSecret && timingSafeEqual(expectedSecret, providedSecret));
  const serviceOk = Boolean(serviceKey && bearer && timingSafeEqual(serviceKey, bearer));

  if (!secretOk && !serviceOk) {
    return jsonResponse(req, 401, { ok: false, error: 'Unauthorized push dispatch request.' });
  }

  let body: {
    notificationId?: string;
    recipientId?: string;
    category?: string;
    title?: string;
    body?: string;
    deepLink?: string;
    dedupKey?: string;
  } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return jsonResponse(req, 400, { error: 'Invalid JSON request body.' });
  }

  const notificationId = String(body.notificationId ?? '').trim().slice(0, 128);
  const recipientId = String(body.recipientId ?? '').trim();
  const category = String(body.category ?? 'GIFT').trim().toUpperCase();
  const title = String(body.title ?? '').trim().slice(0, 120);
  const messageBody = String(body.body ?? '').trim().slice(0, 280);
  const deepLink = String(body.deepLink ?? '/').trim().slice(0, 200);
  const baseDedup = String(body.dedupKey ?? `${category}:${notificationId}`).trim().slice(0, 180);

  if (!notificationId || !recipientId || !title || !messageBody) {
    return jsonResponse(req, 400, { error: 'Missing notificationId, recipientId, title, or body.' });
  }

  const admin = getAdminClient();

  // Check recipient notification preferences
  const { data: prefs } = await admin
    .from('tu_notification_preferences')
    .select('follow_enabled, new_post_enabled, milestone_enabled, gift_enabled, push_enabled')
    .eq('user_id', recipientId)
    .maybeSingle();

  const prefKey = PREF_FIELD_BY_CATEGORY[category];
  if (prefs) {
    const pushAllowed = prefs.push_enabled !== false;
    const categoryAllowed = !prefKey || (prefs as Record<string, unknown>)[prefKey] !== false;
    if (!pushAllowed || !categoryAllowed) {
      await admin.from('tu_notification_deliveries').upsert(
        {
          notification_id: notificationId,
          user_id: recipientId,
          channel: 'fcm',
          status: 'SKIPPED_PREF',
          attempts: 0,
          dedup_key: `fcm:${baseDedup}:pref`,
        },
        { onConflict: 'dedup_key', ignoreDuplicates: true },
      );
      return jsonResponse(req, 200, { ok: true, skipped: true, reason: 'SKIPPED_PREF', sent: 0 });
    }
  }

  // Load active registered devices for recipient
  const { data: tokens } = await admin
    .from('tu_push_device_tokens')
    .select('id, token, platform')
    .eq('user_id', recipientId)
    .eq('active', true);

  const activeTokens = tokens ?? [];
  const rawSa = (Deno.env.get('FCM_SERVICE_ACCOUNT_JSON') ?? '').trim();

  if (!rawSa) {
    await admin.from('tu_notification_deliveries').upsert(
      {
        notification_id: notificationId,
        user_id: recipientId,
        channel: 'fcm',
        status: 'SKIPPED_NO_CREDENTIALS',
        error_message: 'FCM_SERVICE_ACCOUNT_JSON is not configured yet.',
        attempts: 0,
        dedup_key: `fcm:${baseDedup}:no_creds`,
      },
      { onConflict: 'dedup_key', ignoreDuplicates: true },
    );
    return jsonResponse(req, 200, {
      ok: true,
      configured: false,
      status: 'SKIPPED_NO_CREDENTIALS',
      sent: 0,
      devices: activeTokens.length,
    });
  }

  if (activeTokens.length === 0) {
    return jsonResponse(req, 200, { ok: true, configured: true, sent: 0, devices: 0 });
  }

  let sa: FcmServiceAccount;
  try {
    sa = JSON.parse(rawSa) as FcmServiceAccount;
    if (!sa.client_email || !sa.private_key || !sa.project_id) {
      throw new Error('Incomplete FCM service account JSON');
    }
  } catch {
    return jsonResponse(req, 500, { ok: false, error: 'FCM_SERVICE_ACCOUNT_JSON is malformed.' });
  }

  let accessToken: string;
  try {
    accessToken = await getFcmAccessToken(sa);
  } catch (err) {
    console.error('FCM OAuth error:', err instanceof Error ? err.message : 'unknown');
    return jsonResponse(req, 502, { ok: false, error: 'Could not authenticate with FCM.' });
  }

  let sent = 0;
  let failed = 0;
  let invalidated = 0;

  for (const device of activeTokens) {
    const deviceDedup = `fcm:${baseDedup}:${device.id}`;
    const { data: existing } = await admin
      .from('tu_notification_deliveries')
      .select('status')
      .eq('dedup_key', deviceDedup)
      .maybeSingle();
    if (existing?.status === 'SENT') continue;

    try {
      const fcmRes = await fetch(
        `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/messages:send`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            message: {
              token: device.token,
              notification: { title, body: messageBody },
              data: {
                notificationId,
                category,
                deepLink,
              },
            },
          }),
        },
      );
      const fcmJson = (await fcmRes.json().catch(() => ({}))) as {
        name?: string;
        error?: { status?: string; message?: string; details?: Array<{ errorCode?: string }> };
      };

      if (fcmRes.ok && fcmJson.name) {
        sent += 1;
        await admin.from('tu_notification_deliveries').upsert(
          {
            notification_id: notificationId,
            user_id: recipientId,
            channel: 'fcm',
            device_token_id: device.id,
            status: 'SENT',
            provider_message_id: fcmJson.name,
            attempts: 1,
            dedup_key: deviceDedup,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'dedup_key' },
        );
      } else {
        const errCode = fcmJson.error?.details?.[0]?.errorCode ?? fcmJson.error?.status ?? '';
        const isInvalid = errCode === 'UNREGISTERED' || errCode === 'INVALID_ARGUMENT' || fcmRes.status === 404;
        if (isInvalid) {
          invalidated += 1;
          await admin
            .from('tu_push_device_tokens')
            .update({ active: false, invalidated_at: new Date().toISOString() })
            .eq('id', device.id);
        } else {
          failed += 1;
        }
        await admin.from('tu_notification_deliveries').upsert(
          {
            notification_id: notificationId,
            user_id: recipientId,
            channel: 'fcm',
            device_token_id: device.id,
            status: isInvalid ? 'INVALID_TOKEN' : 'FAILED',
            error_message: fcmJson.error?.message ?? `HTTP ${fcmRes.status}`,
            attempts: 1,
            dedup_key: deviceDedup,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'dedup_key' },
        );
      }
    } catch (err) {
      failed += 1;
      await admin.from('tu_notification_deliveries').upsert(
        {
          notification_id: notificationId,
          user_id: recipientId,
          channel: 'fcm',
          device_token_id: device.id,
          status: 'FAILED',
          error_message: err instanceof Error ? err.message : 'Network error',
          attempts: 1,
          dedup_key: deviceDedup,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'dedup_key' },
      );
    }
  }

  return jsonResponse(req, 200, { ok: true, configured: true, sent, failed, invalidated });
});
