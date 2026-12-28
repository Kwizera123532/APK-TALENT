import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { UserRole } from '../types/talent';
import { validateUploadFile } from '../utils/securityPolicy';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

/**
 * Talent Unbound must use its own Supabase project.
 * Never point this client at GRSEI's project and never ship a service_role key.
 */
export const supabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);

export const supabase: SupabaseClient | null = supabaseConfigured
  ? createClient(supabaseUrl!, supabasePublishableKey!, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
      },
      global: {
        headers: {
          'X-Client-Info': 'talent-unbound-web',
        },
      },
    })
  : null;

export function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'Talent Unbound authentication is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY for the dedicated Talent Unbound Supabase project.',
    );
  }
  return supabase;
}

export async function signUpWithEmail(input: {
  email: string;
  password: string;
  displayName: string;
}) {
  const client = requireSupabase();
  return client.auth.signUp({
    email: input.email.trim().toLowerCase(),
    password: input.password,
    options: {
      data: { display_name: input.displayName.trim() },
      emailRedirectTo: `${window.location.origin}/auth/callback`,
    },
  });
}

export async function signInWithEmail(email: string, password: string) {
  return requireSupabase().auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
}

export async function sendPasswordRecovery(email: string) {
  return requireSupabase().auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo: `${window.location.origin}/auth/reset-password`,
  });
}

export async function signOutFromSupabase() {
  return requireSupabase().auth.signOut({ scope: 'local' });
}

export async function getCurrentSupabaseSession() {
  return requireSupabase().auth.getSession();
}

export async function updatePassword(newPassword: string) {
  return requireSupabase().auth.updateUser({ password: newPassword });
}

/**
 * Resolve authorization from the protected server-owned role registry.
 * Fail closed: missing rows, query errors, and unknown values grant USER only.
 */
export async function getTrustedRoleForUser(userId: string): Promise<UserRole> {
  const { data, error } = await requireSupabase()
    .from('tu_user_roles')
    .select('role')
    .eq('user_id', userId)
    .maybeSingle();

  if (error || !data) return 'USER';

  const role = data.role;
  const allowedRoles: UserRole[] = [
    'USER',
    'CREATOR',
    'MODERATOR',
    'GRSEI_ADMIN',
    'SUPER_ADMIN',
  ];
  return allowedRoles.includes(role as UserRole) ? (role as UserRole) : 'USER';
}


export type TalentCloudPost = {
  id: string;
  author_id: string;
  caption: string;
  media_path: string | null;
  media_type: 'VIDEO' | 'IMAGE' | 'TEXT';
  category: string;
  hashtags: string[];
  monetized_ad: boolean;
  allow_comments: boolean;
  allow_downloads: boolean;
  visibility: 'public' | 'followers' | 'private';
  created_at: string;
  author: {
    user_id: string;
    handle: string | null;
    display_name: string;
    bio: string;
    avatar_path: string | null;
  } | null;
};

export async function uploadTalentMedia(file: File): Promise<string> {
  const client = requireSupabase();
  const validation = validateUploadFile(file);
  if (!validation.ok) throw new Error(validation.error ?? 'Unsupported media file.');

  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) throw new Error('Sign in before uploading media.');

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-100);
  const path = `${userData.user.id}/${crypto.randomUUID()}-${safeName}`;
  const { error } = await client.storage
    .from('talent-unbound-media')
    .upload(path, file, {
      cacheControl: '3600',
      contentType: file.type,
      upsert: false,
    });
  if (error) throw new Error(`Media upload failed: ${error.message}`);
  return path;
}

export async function createTalentPost(input: {
  caption: string;
  mediaPath: string | null;
  mediaType: 'VIDEO' | 'IMAGE' | 'TEXT';
  visibility?: 'public' | 'followers' | 'private';
  category?: string;
  hashtags?: string[];
  monetizedAd?: boolean;
  allowComments?: boolean;
  allowDownloads?: boolean;
}) {
  const client = requireSupabase();
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) throw new Error('Sign in before publishing a post.');

  const mediaPath = input.mediaPath?.trim() || null;
  if (input.mediaType === 'TEXT' && mediaPath) {
    throw new Error('Text posts cannot include a media path.');
  }
  if (input.mediaType !== 'TEXT' && !mediaPath) {
    throw new Error('Photo and video posts require an uploaded media file.');
  }
  if (mediaPath && (!mediaPath.startsWith(`${userData.user.id}/`) || mediaPath.includes('..'))) {
    throw new Error('Media path must belong to the signed-in account.');
  }
  const caption = input.caption.trim().slice(0, 2200);
  const { data, error } = await client
    .from('tu_posts')
    .insert({
      author_id: userData.user.id,
      caption,
      media_path: mediaPath,
      media_type: input.mediaType,
      visibility: input.visibility ?? 'public',
      category: input.category?.trim().slice(0, 60) || 'Talent',
      hashtags: (input.hashtags ?? []).map((tag) => tag.trim().replace(/^#/, '').slice(0, 40)).filter(Boolean).slice(0, 30),
      monetized_ad: Boolean(input.monetizedAd),
      allow_comments: input.allowComments ?? true,
      allow_downloads: input.allowDownloads ?? false,
    })
    .select('id, author_id, caption, media_path, media_type, visibility, category, hashtags, monetized_ad, allow_comments, allow_downloads, created_at')
    .single();
  if (error) throw new Error(`Could not publish post: ${error.message}`);
  return data;
}

export async function fetchTalentFeed(limit = 50): Promise<TalentCloudPost[]> {
  const client = requireSupabase();
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
  const { data: posts, error } = await client
    .from('tu_posts')
    .select('id, author_id, caption, media_path, media_type, visibility, category, hashtags, monetized_ad, allow_comments, allow_downloads, created_at')
    .order('created_at', { ascending: false })
    .limit(safeLimit);
  if (error) throw new Error(`Could not load Talent Unbound feed: ${error.message}`);
  if (!posts?.length) return [];

  const authorIds = [...new Set(posts.map((post) => post.author_id))];
  const { data: profiles, error: profileError } = await client
    .from('tu_profiles')
    .select('user_id, handle, display_name, bio, avatar_path')
    .in('user_id', authorIds);
  if (profileError) throw new Error(`Could not load creator profiles: ${profileError.message}`);

  const profileById = new Map((profiles ?? []).map((profile) => [profile.user_id, profile]));
  return posts.map((post) => ({
    ...post,
    author: profileById.get(post.author_id) ?? null,
  })) as TalentCloudPost[];
}

export async function getSignedTalentPostMediaUrl(postId: string): Promise<string> {
  const client = requireSupabase();
  const { data, error } = await client.functions.invoke('tu-media-url', {
    body: { post_id: postId },
  });
  if (error) throw new Error(`Could not authorize post media: ${error.message}`);
  if (!data || typeof data.signed_url !== 'string') {
    throw new Error('Media service returned an invalid signed URL response.');
  }
  return data.signed_url;
}

export async function updateTalentCloudProfile(input: {
  displayName?: string;
  handle?: string | null;
  bio?: string;
  avatarPath?: string | null;
}) {
  const client = requireSupabase();
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) throw new Error('Sign in before updating your profile.');

  const patch: Record<string, string | null> = {};
  if (input.displayName !== undefined) patch.display_name = input.displayName.trim().slice(0, 80);
  if (input.handle !== undefined) patch.handle = input.handle?.trim().toLowerCase() || null;
  if (input.bio !== undefined) patch.bio = input.bio.trim().slice(0, 500);
  if (input.avatarPath !== undefined) {
    if (input.avatarPath && !input.avatarPath.startsWith(`${userData.user.id}/`)) {
      throw new Error('Avatar media must belong to the signed-in account.');
    }
    patch.avatar_path = input.avatarPath;
  }
  if (!Object.keys(patch).length) return null;

  const { data, error } = await client
    .from('tu_profiles')
    .update(patch)
    .eq('user_id', userData.user.id)
    .select('user_id, handle, display_name, bio, avatar_path')
    .single();
  if (error) throw new Error(`Could not update creator profile: ${error.message}`);
  return data;
}
