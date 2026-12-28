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

  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers });
  }
  if (request.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405, headers });
  }
  const trustedOrigins = new Set([allowedOrigin, 'http://localhost:5173', 'https://localhost', 'capacitor://localhost', 'ionic://localhost']);
  if (origin && !trustedOrigins.has(origin)) {
    return Response.json({ error: 'Origin not allowed' }, { status: 403, headers });
  }

  const authorization = request.headers.get('authorization');
  const token = authorization?.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    return Response.json({ error: 'Authentication required' }, { status: 401, headers });
  }

  let body: { post_id?: unknown; profile_ids?: unknown; story_ids?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400, headers });
  }
  const profileIds = Array.isArray(body.profile_ids)
    ? [...new Set(body.profile_ids.filter((id): id is string => typeof id === 'string' && id.length <= 64))].slice(0, 100)
    : null;
  const storyIds = Array.isArray(body.story_ids)
    ? [...new Set(body.story_ids.filter((id): id is string => typeof id === 'string' && id.length <= 64))].slice(0, 100)
    : null;
  const postId = typeof body.post_id === 'string' ? body.post_id.trim() : '';
  if ((!profileIds || profileIds.length === 0) && (!storyIds || storyIds.length === 0) && (!postId || postId.length > 64)) {
    return Response.json({ error: 'A valid post_id, profile_ids list, or story_ids list is required' }, { status: 400, headers });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return Response.json({ error: 'Media service is not configured' }, { status: 503, headers });
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser(token);
  if (userError || !userData.user) {
    return Response.json({ error: 'Invalid or expired session' }, { status: 401, headers });
  }

  // Service role is used only after the caller-scoped RLS query succeeds.
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (profileIds && profileIds.length > 0) {
    const { data: profiles, error: profilesError } = await userClient
      .from('tu_profiles').select('user_id, avatar_path').in('user_id', profileIds);
    if (profilesError) return Response.json({ error: 'Profile photos are not accessible' }, { status: 404, headers });
    const avatarUrls: Record<string, string> = {};
    for (const profile of profiles ?? []) {
      const userId = typeof profile.user_id === 'string' ? profile.user_id : '';
      const avatarPath = typeof profile.avatar_path === 'string' ? profile.avatar_path : '';
      if (!userId || !avatarPath || !avatarPath.startsWith(`${userId}/avatars/`) || avatarPath.includes('..')) continue;
      const { data: signed } = await adminClient.storage.from('talent-unbound-media').createSignedUrl(avatarPath, 3600);
      if (signed?.signedUrl) avatarUrls[userId] = signed.signedUrl;
    }
    return Response.json({ avatar_urls: avatarUrls, expires_in: 3600 }, { status: 200, headers: { ...headers, 'Cache-Control': 'no-store' } });
  }

  if (storyIds && storyIds.length > 0) {
    const { data: stories, error: storiesError } = await userClient
      .from('tu_stories').select('id, author_id, media_path').in('id', storyIds);
    if (storiesError) return Response.json({ error: 'Story media is not accessible' }, { status: 404, headers });
    const mediaUrls: Record<string, string> = {};
    for (const story of stories ?? []) {
      const storyId = typeof story.id === 'string' ? story.id : '';
      const authorId = typeof story.author_id === 'string' ? story.author_id : '';
      const mediaPath = typeof story.media_path === 'string' ? story.media_path : '';
      if (!storyId || !authorId || !mediaPath || !mediaPath.startsWith(`${authorId}/`) || mediaPath.includes('..')) continue;
      const { data: signed } = await adminClient.storage.from('talent-unbound-media').createSignedUrl(mediaPath, 3600);
      if (signed?.signedUrl) mediaUrls[storyId] = signed.signedUrl;
    }
    return Response.json({ media_urls: mediaUrls, expires_in: 3600 }, { status: 200, headers: { ...headers, 'Cache-Control': 'no-store' } });
  }

  // Query through the caller's JWT so tu_posts RLS remains authoritative for visibility.
  const { data: post, error: postError } = await userClient
    .from('tu_posts').select('media_path, author_id').eq('id', postId).maybeSingle();
  if (postError || !post) return Response.json({ error: 'Post not found or not accessible' }, { status: 404, headers });
  const mediaPath = typeof post.media_path === 'string' ? post.media_path : '';
  const authorId = typeof post.author_id === 'string' ? post.author_id : '';
  if (!authorId || !mediaPath || !mediaPath.startsWith(`${authorId}/`) || mediaPath.includes('..')) {
    return Response.json({ error: 'Post media path is invalid' }, { status: 400, headers });
  }
  const { data: signed, error: signedError } = await adminClient.storage.from('talent-unbound-media').createSignedUrl(mediaPath, 3600);
  if (signedError || !signed?.signedUrl) return Response.json({ error: 'Could not create media URL' }, { status: 502, headers });
  return Response.json({ signed_url: signed.signedUrl, expires_in: 3600 }, { status: 200, headers: { ...headers, 'Cache-Control': 'no-store' } });
});
