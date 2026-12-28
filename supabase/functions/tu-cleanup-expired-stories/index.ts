import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = (origin: string | null, allowedOrigin: string) => {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
  const trustedOrigins = new Set([allowedOrigin, 'http://localhost:5173', 'https://localhost', 'capacitor://localhost', 'ionic://localhost']);
  if (origin && trustedOrigins.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
};

Deno.serve(async (request: Request) => {
  const origin = request.headers.get('origin');
  const allowedOrigin = Deno.env.get('APP_ALLOWED_ORIGIN') ?? '';
  const headers = corsHeaders(origin, allowedOrigin);
  if (request.method === 'OPTIONS') return new Response('ok', { headers });
  if (request.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405, headers });
  const trustedOrigins = new Set([allowedOrigin, 'http://localhost:5173', 'https://localhost', 'capacitor://localhost', 'ionic://localhost']);
  if (origin && !trustedOrigins.has(origin)) {
    return Response.json({ error: 'Origin not allowed' }, { status: 403, headers });
  }

  const authorization = request.headers.get('authorization');
  const token = authorization?.replace(/^Bearer\\s+/i, '').trim();
  if (!token) return Response.json({ error: 'Authentication required' }, { status: 401, headers });

  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anonKey || !serviceRoleKey) {
    return Response.json({ error: 'Media cleanup is not configured' }, { status: 503, headers });
  }

  const userClient = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser(token);
  if (userError || !userData.user) {
    return Response.json({ error: 'Invalid or expired session' }, { status: 401, headers });
  }

  const admin = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: expired, error: readError } = await admin
    .from('tu_stories')
    .select('id, author_id, media_path')
    .lte('expires_at', new Date().toISOString())
    .order('expires_at', { ascending: true })
    .limit(100);
  if (readError) return Response.json({ error: 'Could not find expired stories' }, { status: 500, headers });
  if (!expired?.length) return Response.json({ ok: true, removed_stories: 0, removed_media: 0 }, { status: 200, headers });

  const removable = expired.filter((story) => {
    if (typeof story.media_path !== 'string' || !story.media_path) return true;
    return typeof story.author_id === 'string'
      && story.media_path.startsWith(`${story.author_id}/`)
      && !story.media_path.includes('..');
  });
  const paths = removable
    .map((story) => story.media_path)
    .filter((path): path is string => typeof path === 'string' && path.length > 0);
  if (paths.length) {
    const { error: storageError } = await admin.storage.from('talent-unbound-media').remove(paths);
    if (storageError) {
      return Response.json({ error: 'Expired story media could not be removed; story records were retained' }, { status: 502, headers });
    }
  }

  const ids = removable.map((story) => story.id);
  if (ids.length) {
    const { error: deleteError } = await admin.from('tu_stories').delete().in('id', ids);
    if (deleteError) return Response.json({ error: 'Media removed but expired story records need retry' }, { status: 502, headers });
  }

  return Response.json({
    ok: true,
    removed_stories: ids.length,
    removed_media: paths.length,
    skipped_invalid_paths: expired.length - removable.length,
  }, { status: 200, headers: { ...headers, 'Cache-Control': 'no-store' } });
});
