import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { S3Client, PutObjectCommand, GetObjectCommand, HeadObjectCommand } from "npm:@aws-sdk/client-s3@3.750.0";
import { getSignedUrl } from "npm:@aws-sdk/s3-request-presigner@3.750.0";

const FREE_MAX_BYTES = 100 * 1024 * 1024;
const PREMIUM_MAX_BYTES = 100 * 1024 * 1024; // Hard platform maximum for every account
const FREE_MAX_SECONDS = 180;
const PREMIUM_MAX_SECONDS = 180;
const ALLOWED_TYPES = new Set(["video/mp4", "video/webm", "video/quicktime", "video/x-m4v", "video/3gpp"]);
const EXTENSIONS: Record<string, string> = {
  "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov",
  "video/x-m4v": "m4v", "video/3gpp": "3gp",
};

function responseHeaders(origin: string | null) {
  const allowed = new Set([
    "https://www.grseirefugeesports.org",
    "https://grseirefugeesports.org",
    "http://localhost:5173",
    "https://localhost",
    "capacitor://localhost",
    "ionic://localhost",
  ]);
  const h: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
  if (origin && allowed.has(origin)) h["Access-Control-Allow-Origin"] = origin;
  return h;
}

function getS3() {
  const account = Deno.env.get("CLOUDFLARE_ACCOUNT_ID");
  const accessKeyId = Deno.env.get("R2_ACCESS_KEY_ID");
  const secretAccessKey = Deno.env.get("R2_SECRET_ACCESS_KEY");
  const endpoint = Deno.env.get("R2_ENDPOINT");
  const bucket = Deno.env.get("R2_BUCKET_NAME");
  if (!account || !accessKeyId || !secretAccessKey || !endpoint || !bucket) {
    throw new Error("R2 is not configured");
  }
  const expectedEndpoint = `https://${account}.r2.cloudflarestorage.com`;
  if (endpoint.replace(/\/$/, "") !== expectedEndpoint) {
    throw new Error("R2 endpoint does not match the configured Cloudflare account");
  }
  return {
    bucket,
    client: new S3Client({
      region: "auto",
      endpoint,
      forcePathStyle: true,
      credentials: { accessKeyId, secretAccessKey },
    }),
  };
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  const headers = responseHeaders(origin);
  const allowedOrigins = new Set([
    "https://www.grseirefugeesports.org", "https://grseirefugeesports.org",
    "http://localhost:5173", "https://localhost", "capacitor://localhost", "ionic://localhost",
  ]);
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405, headers });
  if (origin && !allowedOrigins.has(origin)) return Response.json({ error: "Origin not allowed" }, { status: 403, headers });

  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  if (!token) return Response.json({ error: "Authentication required" }, { status: 401, headers });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !anonKey) return Response.json({ error: "Authentication service unavailable" }, { status: 503, headers });
  const userClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: authData, error: authError } = await userClient.auth.getUser(token);
  if (authError || !authData.user) return Response.json({ error: "Invalid or expired session" }, { status: 401, headers });

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return Response.json({ error: "Invalid JSON" }, { status: 400, headers }); }

  try {
    const { client, bucket } = getS3();
    const userId = authData.user.id;
    const action = body.action;

    if (action === "get-policy") {
      const { data: policy, error: policyError } = await userClient.rpc("tu_get_video_upload_policy");
      if (policyError || !policy) return Response.json({ error: "Could not load your video plan limits" }, { status: 503, headers });
      return Response.json(policy, { status: 200, headers: { ...headers, "Cache-Control": "no-store" } });
    }

    if (action === "presign-upload") {
      const contentType = typeof body.content_type === "string" ? body.content_type.toLowerCase() : "";
      const size = Number(body.size_bytes);
      const duration = Number(body.duration_seconds);
      if (!ALLOWED_TYPES.has(contentType)) return Response.json({ error: "Unsupported video format" }, { status: 415, headers });
      const { data: policy, error: policyError } = await userClient.rpc("tu_get_video_upload_policy");
      if (policyError || !policy) return Response.json({ error: "Could not verify your video plan limits" }, { status: 503, headers });
      const maxBytes = Number(policy.max_bytes);
      const maxSeconds = Number(policy.max_duration_seconds);
      if (!Number.isSafeInteger(size) || size < 1 || size > maxBytes) return Response.json({ error: policy.premium ? "Video exceeds the 100 MB maximum upload size" : "Videos must be 100 MB or smaller" }, { status: 413, headers });
      if (!Number.isFinite(duration) || duration <= 0 || duration > maxSeconds) return Response.json({ error: policy.premium ? "Videos must be 3 minutes or shorter" : "Videos must be 3 minutes or shorter" }, { status: 400, headers });
      if (!policy.premium && Number(policy.uploads_remaining_today ?? 0) <= 0) return Response.json({ error: "You have reached the daily limit of 3 videos. Upgrade to Premium for unlimited uploads." }, { status: 429, headers });
      const key = `${userId}/videos/${crypto.randomUUID()}.${EXTENSIONS[contentType]}`;
      const command = new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType, ContentLength: size });
      const uploadUrl = await getSignedUrl(client, command, { expiresIn: 300 });
      return Response.json({
        upload_url: uploadUrl,
        object_key: key,
        media_path: `r2:${key}`,
        method: "PUT",
        required_headers: { "Content-Type": contentType },
        expires_in: 300,
        max_bytes: maxBytes,
        max_duration_seconds: maxSeconds,
        premium: Boolean(policy.premium),
        uploads_remaining_today: policy.uploads_remaining_today ?? null,
      }, { status: 200, headers: { ...headers, "Cache-Control": "no-store" } });
    }

    if (action === "verify-upload") {
      const key = typeof body.object_key === "string" ? body.object_key : "";
      if (!key.startsWith(`${userId}/videos/`) || key.includes("..") || key.length > 512) {
        return Response.json({ error: "Invalid upload object key" }, { status: 400, headers });
      }
      const head = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
      const size = Number(head.ContentLength ?? 0);
      const type = String(head.ContentType ?? "").toLowerCase();
      if (size < 1 || size > PREMIUM_MAX_BYTES || !ALLOWED_TYPES.has(type)) {
        await client.send(new (await import("npm:@aws-sdk/client-s3@3.750.0")).DeleteObjectCommand({ Bucket: bucket, Key: key }));
        return Response.json({ error: "Uploaded video exceeds 100 MB or has an unsupported format" }, { status: 422, headers });
      }
      const duration = Number(body.duration_seconds);
      const { data: quota, error: quotaError } = await userClient.rpc("tu_consume_video_upload_quota", {
        p_object_key: key,
        p_size_bytes: size,
        p_duration_seconds: duration,
      });
      if (quotaError || !quota?.ok) {
        await client.send(new (await import("npm:@aws-sdk/client-s3@3.750.0")).DeleteObjectCommand({ Bucket: bucket, Key: key }));
        const message = quotaError?.message?.includes("Daily video upload limit")
          ? "Daily video upload limit reached (3 videos). Upgrade to Premium for unlimited uploads."
          : quotaError?.message?.includes("duration")
            ? "Video duration exceeds the 180-second maximum."
            : quotaError?.message?.includes("size")
              ? "Video size exceeds the 100 MB maximum."
              : "Could not confirm video upload quota.";
        return Response.json({ error: message }, { status: quotaError?.message?.includes("Daily video upload limit") ? 429 : 422, headers });
      }
      return Response.json({ ok: true, media_path: `r2:${key}`, size_bytes: size, content_type: type, quota }, { status: 200, headers: { ...headers, "Cache-Control": "no-store" } });
    }

    if (action === "presign-read") {
      const postId = typeof body.post_id === "string" ? body.post_id : "";
      if (!postId || postId.length > 64) return Response.json({ error: "A valid post_id is required" }, { status: 400, headers });
      const { data: post, error } = await userClient.from("tu_posts").select("media_path, author_id").eq("id", postId).maybeSingle();
      if (error || !post) return Response.json({ error: "Post not found or not accessible" }, { status: 404, headers });
      const mediaPath = typeof post.media_path === "string" ? post.media_path : "";
      const ownerId = typeof post.author_id === "string" ? post.author_id : "";
      if (!mediaPath.startsWith("r2:") || !ownerId) return Response.json({ error: "This post does not use R2 media" }, { status: 404, headers });
      const key = mediaPath.slice(3);
      if (!key.startsWith(`${ownerId}/videos/`) || key.includes("..")) return Response.json({ error: "Invalid media reference" }, { status: 400, headers });
      const readUrl = await getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn: 900 });
      return Response.json({ signed_url: readUrl, expires_in: 900 }, { status: 200, headers: { ...headers, "Cache-Control": "no-store" } });
    }

    return Response.json({ error: "Unknown action" }, { status: 400, headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected storage error";
    const safeMessage = message.includes("not configured") || message.includes("endpoint does not match")
      ? message : "R2 operation failed; verify the bucket credentials and permissions";
    return Response.json({ error: safeMessage }, { status: 503, headers });
  }
});
