import { getCorsHeaders, jsonResponse } from '../_shared/security.ts';

/**
 * DEPRECATED: Legacy public-bucket R2 upload endpoint.
 * All private Cloudflare R2 operations now run exclusively through `tu-r2-media`.
 */
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  }
  return jsonResponse(req, 410, {
    ok: false,
    code: 'LEGACY_PUBLIC_R2_REMOVED',
    error:
      'Legacy public R2 upload URL endpoint is disabled. Use the private Cloudflare R2 gateway Edge Function `tu-r2-media`.',
  });
});
