import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AppNotification, ChatMessage, Conversation, CreatorStory, PostComment, UserRole } from '../types/talent';
import { validateUploadFile } from '../utils/securityPolicy';
import { isEligibleAge } from '../utils/authValidators';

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

export async function requestSignupEmailOtp(input: { email: string; displayName: string }) {
  const { data, error } = await requireSupabase().functions.invoke('tu-email-signup', {
    body: { action: 'request', email: input.email.trim().toLowerCase(), display_name: input.displayName.trim() },
  });
  if (error) throw new Error(error.message || 'Could not request email code.');
  if (!data?.ok) throw new Error(data?.error || 'Could not send verification code.');
  return data;
}

export async function resendSignupEmailOtp(email: string) {
  const { data, error } = await requireSupabase().functions.invoke('tu-email-signup', {
    body: { action: 'resend', email: email.trim().toLowerCase() },
  });
  if (error) throw new Error(error.message || 'Could not resend email code.');
  if (!data?.ok) throw new Error(data?.error || 'Could not resend verification code.');
  return data;
}

export async function verifySignupEmailOtp(input: { email: string; token: string; password: string }) {
  const { data, error } = await requireSupabase().functions.invoke('tu-email-signup', {
    body: { action: 'verify', email: input.email.trim().toLowerCase(), token: input.token.replace(/\D/g, ''), password: input.password },
  });
  if (error) throw new Error(error.message || 'Could not verify email code.');
  if (!data?.ok) throw new Error(data?.error || 'Could not verify email code.');
  return data;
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
  likes_count: number;
  comments_count: number;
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


export async function uploadTalentAvatar(file: File): Promise<string> {
  const client = requireSupabase();
  const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
  if (!allowedTypes.has(file.type)) throw new Error('Choose a JPG, PNG, WebP, or GIF profile photo.');
  if (file.size <= 0 || file.size > 5 * 1024 * 1024) throw new Error('Profile photos must be smaller than 5 MB.');
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) throw new Error('Sign in before uploading a profile photo.');
  const extension = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' } as Record<string, string>)[file.type];
  const path = `${userData.user.id}/avatars/${crypto.randomUUID()}.${extension}`;
  const { error } = await client.storage.from('talent-unbound-media').upload(path, file, {
    cacheControl: '3600', contentType: file.type, upsert: false,
  });
  if (error) throw new Error(`Profile photo upload failed: ${error.message}`);
  return path;
}

export async function getSignedTalentAvatarUrls(userIds: string[]): Promise<Record<string, string>> {
  const ids = [...new Set(userIds.filter((id) => typeof id === 'string' && id.length <= 64))].slice(0, 100);
  if (!ids.length) return {};
  const { data, error } = await requireSupabase().functions.invoke('tu-media-url', {
    body: { profile_ids: ids },
  });
  if (error) throw new Error(`Could not authorize profile photos: ${error.message}`);
  if (!data || typeof data.avatar_urls !== 'object' || data.avatar_urls === null) {
    throw new Error('Media service returned invalid profile photo URLs.');
  }
  return data.avatar_urls as Record<string, string>;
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
  const [profilesResult, engagementResult] = await Promise.all([
    client
      .from('tu_profiles')
      .select('user_id, handle, display_name, bio, avatar_path')
      .in('user_id', authorIds),
    client.rpc('tu_get_post_engagement_counts', {
      p_post_ids: posts.map((post) => post.id),
    }),
  ]);
  if (profilesResult.error) throw new Error(`Could not load creator profiles: ${profilesResult.error.message}`);
  if (engagementResult.error) throw new Error(`Could not load post engagement: ${engagementResult.error.message}`);

  const profileById = new Map((profilesResult.data ?? []).map((profile) => [profile.user_id, profile]));
  const engagementByPostId = new Map<string, { likes_count: number; comments_count: number }>();
  for (const row of engagementResult.data ?? []) {
    engagementByPostId.set(row.post_id, {
      likes_count: Number(row.likes_count),
      comments_count: Number(row.comments_count),
    });
  }
  return posts.map((post) => {
    const engagement = engagementByPostId.get(post.id);
    return {
      ...post,
      author: profileById.get(post.author_id) ?? null,
      likes_count: Number(engagement?.likes_count ?? 0),
      comments_count: Number(engagement?.comments_count ?? 0),
    };
  }) as TalentCloudPost[];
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
  birthDate?: string | null;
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
  if (input.birthDate !== undefined) {
    if (!input.birthDate || !isEligibleAge(input.birthDate, 13)) {
      throw new Error('A valid date of birth for users aged 13 or older is required.');
    }
    const dateParts = input.birthDate.includes('/')
      ? input.birthDate.split('/').reverse()
      : input.birthDate.split('-');
    if (dateParts.length !== 3) throw new Error('Date of birth must use DD/MM/YYYY.');
    const birthDateIso = `${dateParts[0]}-${dateParts[1].padStart(2, '0')}-${dateParts[2].padStart(2, '0')}`;
    const { error: birthDateError } = await client
      .from('tu_private_profiles')
      .upsert({ user_id: userData.user.id, birth_date: birthDateIso }, { onConflict: 'user_id' });
    if (birthDateError) throw new Error(`Could not securely save date of birth: ${birthDateError.message}`);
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


export async function toggleTalentPostLike(postId: string): Promise<boolean> {
  const client = requireSupabase();
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) throw new Error('Sign in to like posts.');
  const userId = userData.user.id;
  const { data: existing, error: readError } = await client
    .from('tu_likes')
    .select('post_id')
    .eq('post_id', postId)
    .eq('user_id', userId)
    .maybeSingle();
  if (readError) throw new Error(`Could not read post reaction: ${readError.message}`);
  if (existing) {
    const { error } = await client.from('tu_likes').delete().eq('post_id', postId).eq('user_id', userId);
    if (error) throw new Error(`Could not remove post reaction: ${error.message}`);
    return false;
  }
  const { error } = await client.from('tu_likes').insert({ post_id: postId, user_id: userId });
  if (error) throw new Error(`Could not like post: ${error.message}`);
  return true;
}

export async function addTalentComment(postId: string, body: string) {
  const client = requireSupabase();
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) throw new Error('Sign in to comment.');
  const cleanBody = body.trim().slice(0, 2000);
  if (!cleanBody) throw new Error('Comment cannot be empty.');
  const { data, error } = await client
    .from('tu_comments')
    .insert({ post_id: postId, author_id: userData.user.id, body: cleanBody })
    .select('id, post_id, author_id, body, created_at')
    .single();
  if (error) throw new Error(`Could not publish comment: ${error.message}`);
  return data;
}

export async function followTalentCreator(targetUserId: string): Promise<void> {
  const client = requireSupabase();
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) throw new Error('Sign in to follow creators.');
  if (targetUserId === userData.user.id) throw new Error('You cannot follow your own account.');
  const { error } = await client.from('tu_follows').insert({
    follower_id: userData.user.id,
    followed_id: targetUserId,
  });
  if (error && error.code !== '23505') throw new Error(`Could not follow creator: ${error.message}`);
}

export async function unfollowTalentCreator(targetUserId: string): Promise<void> {
  const client = requireSupabase();
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) throw new Error('Sign in to manage follows.');
  const { error } = await client
    .from('tu_follows')
    .delete()
    .eq('follower_id', userData.user.id)
    .eq('followed_id', targetUserId);
  if (error) throw new Error(`Could not unfollow creator: ${error.message}`);
}

export async function createTalentConversation(memberIds: string[]): Promise<string> {
  const client = requireSupabase();
  const uniqueIds = [...new Set(memberIds.map((id) => id.trim()).filter(Boolean))];
  if (!uniqueIds.length || uniqueIds.length > 19) {
    throw new Error('Choose between 1 and 19 other conversation members.');
  }
  const { data, error } = await client.rpc('tu_create_conversation', {
    p_member_ids: uniqueIds,
  });
  if (error || typeof data !== 'string') {
    throw new Error(`Could not create conversation: ${error?.message ?? 'Invalid server response'}`);
  }
  return data;
}

export type TalentCloudMessage = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  edited_at: string | null;
};

export async function fetchTalentMessages(conversationId: string): Promise<TalentCloudMessage[]> {
  const { data, error } = await requireSupabase()
    .from('tu_messages')
    .select('id, conversation_id, sender_id, body, created_at, edited_at')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true })
    .limit(500);
  if (error) throw new Error(`Could not load messages: ${error.message}`);
  return (data ?? []) as TalentCloudMessage[];
}

export async function sendTalentMessage(conversationId: string, body: string): Promise<TalentCloudMessage> {
  const client = requireSupabase();
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) throw new Error('Sign in to send messages.');
  const cleanBody = body.trim().slice(0, 10000);
  if (!cleanBody) throw new Error('Message cannot be empty.');
  const { data, error } = await client
    .from('tu_messages')
    .insert({
      conversation_id: conversationId,
      sender_id: userData.user.id,
      body: cleanBody,
    })
    .select('id, conversation_id, sender_id, body, created_at, edited_at')
    .single();
  if (error) throw new Error(`Could not send message: ${error.message}`);
  return data as TalentCloudMessage;
}

export function subscribeToTalentMessages(
  conversationId: string,
  onMessage: (message: TalentCloudMessage) => void,
) {
  return requireSupabase()
    .channel(`tu-messages-${conversationId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'tu_messages',
        filter: `conversation_id=eq.${conversationId}`,
      },
      (payload) => onMessage(payload.new as TalentCloudMessage),
    )
    .subscribe();
}

export function subscribeToTalentNotifications(
  recipientId: string,
  onInsert: () => void,
) {
  return requireSupabase()
    .channel(`tu-notifications-${recipientId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'tu_notifications',
        filter: `recipient_id=eq.${recipientId}`,
      },
      () => onInsert(),
    )
    .subscribe();
}

export async function getSignedTalentStoryMediaUrls(storyIds: string[]): Promise<Record<string, string>> {
  const ids = [...new Set(storyIds.filter((id) => typeof id === 'string' && id.length <= 64))].slice(0, 100);
  if (!ids.length) return {};
  const { data, error } = await requireSupabase().functions.invoke('tu-media-url', { body: { story_ids: ids } });
  if (error) throw new Error(`Could not authorize story media: ${error.message}`);
  if (!data || typeof data.media_urls !== 'object' || data.media_urls === null) throw new Error('Media service returned invalid story media URLs.');
  return data.media_urls as Record<string, string>;
}

export async function createTalentStory(input: {
  body?: string;
  mediaPath?: string | null;
  mediaType?: 'TEXT' | 'IMAGE' | 'VIDEO';
  visibility?: 'public' | 'followers' | 'private';
}) {
  const client = requireSupabase();
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) throw new Error('Sign in to publish a story.');
  const mediaPath = input.mediaPath?.trim() || null;
  if (mediaPath && (!mediaPath.startsWith(`${userData.user.id}/`) || mediaPath.includes('..'))) {
    throw new Error('Story media must belong to the signed-in account.');
  }
  const mediaType = input.mediaType ?? 'TEXT';
  if (mediaType === 'TEXT' && mediaPath) throw new Error('Text stories cannot include a media path.');
  if (mediaType !== 'TEXT' && !mediaPath) throw new Error('Photo and video stories require uploaded media.');
  const { data, error } = await client
    .from('tu_stories')
    .insert({
      author_id: userData.user.id,
      body: input.body?.trim().slice(0, 2200) ?? '',
      media_path: mediaPath,
      media_type: mediaType,
      visibility: input.visibility ?? 'public',
    })
    .select('id, author_id, body, media_path, media_type, visibility, created_at, expires_at')
    .single();
  if (error) throw new Error(`Could not publish story: ${error.message}`);
  return data;
}

export async function saveTalentPost(postId: string): Promise<void> {
  const client = requireSupabase();
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) throw new Error('Sign in to save posts.');
  const { error } = await client.from('tu_saved_posts').insert({
    user_id: userData.user.id,
    post_id: postId,
  });
  if (error && error.code !== '23505') throw new Error(`Could not save post: ${error.message}`);
}

export async function unsaveTalentPost(postId: string): Promise<void> {
  const client = requireSupabase();
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) throw new Error('Sign in to manage saved posts.');
  const { error } = await client
    .from('tu_saved_posts')
    .delete()
    .eq('user_id', userData.user.id)
    .eq('post_id', postId);
  if (error) throw new Error(`Could not remove saved post: ${error.message}`);
}


export async function toggleTalentFollow(targetUserId: string): Promise<boolean> {
  const client = requireSupabase();
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) throw new Error('Sign in to follow creators.');
  const userId = userData.user.id;
  if (targetUserId === userId) throw new Error('You cannot follow your own account.');
  const { data: existing, error: readError } = await client
    .from('tu_follows')
    .select('followed_id')
    .eq('follower_id', userId)
    .eq('followed_id', targetUserId)
    .maybeSingle();
  if (readError) throw new Error(`Could not read follow status: ${readError.message}`);
  if (existing) {
    const { error } = await client
      .from('tu_follows')
      .delete()
      .eq('follower_id', userId)
      .eq('followed_id', targetUserId);
    if (error) throw new Error(`Could not unfollow creator: ${error.message}`);
    return false;
  }
  const { error } = await client.from('tu_follows').insert({
    follower_id: userId,
    followed_id: targetUserId,
  });
  if (error) throw new Error(`Could not follow creator: ${error.message}`);
  return true;
}

export async function deleteTalentPost(postId: string): Promise<void> {
  const client = requireSupabase();
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) throw new Error('Sign in to delete posts.');

  // Read the media path under the caller's RLS scope before deleting anything.
  const { data: post, error: readError } = await client
    .from('tu_posts')
    .select('id, media_path, author_id')
    .eq('id', postId)
    .eq('author_id', userData.user.id)
    .maybeSingle();
  if (readError) throw new Error(`Could not read post before deletion: ${readError.message}`);
  if (!post) throw new Error('Post not found or you do not have permission to delete it.');

  const mediaPath = typeof post.media_path === 'string' ? post.media_path : null;
  if (mediaPath) {
    if (!mediaPath.startsWith(`${userData.user.id}/`) || mediaPath.includes('..')) {
      throw new Error('Post media path failed ownership validation; deletion was stopped.');
    }
    const { error: mediaError } = await client.storage
      .from('talent-unbound-media')
      .remove([mediaPath]);
    if (mediaError) throw new Error(`Could not remove post media; post was not deleted: ${mediaError.message}`);
  }

  const { data, error } = await client
    .from('tu_posts')
    .delete()
    .eq('id', postId)
    .eq('author_id', userData.user.id)
    .select('id')
    .maybeSingle();
  if (error) throw new Error(`Could not delete post: ${error.message}`);
  if (!data) throw new Error('Post not found or you do not have permission to delete it.');
}

export async function blockTalentUser(targetUserId: string): Promise<void> {
  const client = requireSupabase();
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) throw new Error('Sign in to block users.');
  if (targetUserId === userData.user.id) throw new Error('You cannot block your own account.');
  const { error } = await client.from('tu_user_blocks').upsert(
    { blocker_id: userData.user.id, blocked_id: targetUserId },
    { onConflict: 'blocker_id,blocked_id', ignoreDuplicates: true },
  );
  if (error) throw new Error(`Could not block user: ${error.message}`);
}

export async function unblockTalentUser(targetUserId: string): Promise<void> {
  const client = requireSupabase();
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) throw new Error('Sign in to unblock users.');
  const { error } = await client.from('tu_user_blocks')
    .delete()
    .eq('blocker_id', userData.user.id)
    .eq('blocked_id', targetUserId);
  if (error) throw new Error(`Could not unblock user: ${error.message}`);
}

export async function toggleTalentPinnedComment(postId: string, commentId: string): Promise<string | null> {
  const client = requireSupabase();
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) throw new Error('Sign in to pin comments.');
  const { data, error } = await client.rpc('tu_toggle_pinned_comment', {
    p_post_id: postId,
    p_comment_id: commentId,
  });
  if (error) throw new Error(`Could not update pinned comment: ${error.message}`);
  return typeof data === 'string' ? data : null;
}

export async function deleteTalentComment(postId: string, commentId: string): Promise<void> {
  const client = requireSupabase();
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) throw new Error('Sign in to delete comments.');
  const { error } = await client
    .from('tu_comments')
    .delete()
    .eq('id', commentId)
    .eq('post_id', postId)
    .eq('author_id', userData.user.id);
  if (error) throw new Error(`Could not delete comment: ${error.message}`);
}


export async function toggleTalentCommentLike(commentId: string): Promise<boolean> {
  const client = requireSupabase();
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) throw new Error('Sign in to like comments.');
  const userId = userData.user.id;
  const { data: existing, error: readError } = await client
    .from('tu_comment_likes')
    .select('comment_id')
    .eq('comment_id', commentId)
    .eq('user_id', userId)
    .maybeSingle();
  if (readError) throw new Error(`Could not read comment reaction: ${readError.message}`);
  if (existing) {
    const { error } = await client
      .from('tu_comment_likes')
      .delete()
      .eq('comment_id', commentId)
      .eq('user_id', userId);
    if (error) throw new Error(`Could not remove comment reaction: ${error.message}`);
    return false;
  }
  const { error } = await client.from('tu_comment_likes').insert({
    comment_id: commentId,
    user_id: userId,
  });
  if (error) throw new Error(`Could not like comment: ${error.message}`);
  return true;
}


export async function fetchTalentConversations(): Promise<{
  conversations: Conversation[];
  chatMessages: Record<string, ChatMessage[]>;
}> {
  const client = requireSupabase();
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) throw new Error('Sign in to load conversations.');
  const currentUserId = userData.user.id;

  const { data: rows, error } = await client
    .from('tu_conversations')
    .select('id, created_by, created_at, updated_at, tu_conversation_members(user_id)')
    .order('updated_at', { ascending: false })
    .limit(100);
  if (error) throw new Error(`Could not load conversations: ${error.message}`);
  if (!rows?.length) return { conversations: [], chatMessages: {} };

  const conversationIds = rows.map((row) => row.id);
  const memberIds = [...new Set(rows.flatMap((row) =>
    (row.tu_conversation_members ?? []).map((member: { user_id: string }) => member.user_id),
  ))];
  const { data: profiles, error: profilesError } = await client
    .from('tu_profiles')
    .select('user_id, display_name')
    .in('user_id', memberIds);
  if (profilesError) throw new Error(`Could not load conversation members: ${profilesError.message}`);
  const names = new Map((profiles ?? []).map((profile) => [profile.user_id, profile.display_name || 'Creator']));

  const { data: messages, error: messagesError } = await client
    .from('tu_messages')
    .select('id, conversation_id, sender_id, body, created_at, edited_at')
    .in('conversation_id', conversationIds)
    .order('created_at', { ascending: true })
    .limit(5000);
  if (messagesError) throw new Error(`Could not load conversation messages: ${messagesError.message}`);

  const chatMessages: Record<string, ChatMessage[]> = {};
  for (const message of messages ?? []) {
    const rowMembers = rows.find((row) => row.id === message.conversation_id)?.tu_conversation_members ?? [];
    const memberUids = rowMembers.map((member: { user_id: string }) => member.user_id);
    const list = chatMessages[message.conversation_id] ?? [];
    list.push({
      id: message.id,
      conversationId: message.conversation_id,
      memberUids,
      senderId: message.sender_id,
      senderName: names.get(message.sender_id) ?? 'Creator',
      text: message.body,
      sharedPostId: null,
      sharedPostTitle: null,
      encrypted: false,
      createdAt: Date.parse(message.created_at) || Date.now(),
    });
    chatMessages[message.conversation_id] = list;
  }

  const conversations: Conversation[] = rows.map((row) => {
    const memberUids = (row.tu_conversation_members ?? []).map(
      (member: { user_id: string }) => member.user_id,
    );
    const otherIds = memberUids.filter((memberId: string) => memberId !== currentUserId);
    const otherId = otherIds[0] ?? currentUserId;
    const lastMessage = chatMessages[row.id]?.at(-1);
    const createdAt = Date.parse(row.created_at) || Date.now();
    return {
      id: row.id,
      memberUids,
      participantAId: currentUserId,
      participantAName: names.get(currentUserId) ?? 'Creator',
      participantBId: otherId,
      participantBName: names.get(otherId) ?? 'Creator',
      lastMessage: lastMessage?.text.slice(0, 490) ?? 'Conversation started',
      lastSenderId: lastMessage?.senderId ?? row.created_by,
      unreadCount: 0,
      encrypted: false,
      createdAt,
      updatedAt: Date.parse(row.updated_at) || createdAt,
    };
  });

  return { conversations, chatMessages };
}


export async function submitTalentReport(
  targetType: 'USER' | 'POST' | 'LIVE',
  targetId: string,
  reason: string,
): Promise<void> {
  const client = requireSupabase();
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) throw new Error('Sign in to submit a report.');
  const cleanReason = reason.trim().slice(0, 2000);
  if (cleanReason.length < 3) throw new Error('Please provide a little more detail for the report.');
  const { error } = await client.from('tu_reports').insert({
    reporter_id: userData.user.id,
    target_type: targetType,
    target_id: targetId,
    reason: cleanReason,
  });
  if (error) throw new Error(`Could not submit report: ${error.message}`);
}


export async function fetchTalentSocialState(): Promise<{
  likedPostIds: string[];
  followedUids: string[];
  savedPostIds: string[];
  likedCommentIds: string[];
  blockedUids: string[];
  comments: Record<string, PostComment[]>;
}> {
  const client = requireSupabase();
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) throw new Error('Sign in to load social activity.');
  const userId = userData.user.id;

  const [likes, follows, saved, commentLikes, comments, blocks] = await Promise.all([
    client.from('tu_likes').select('post_id').eq('user_id', userId),
    client.from('tu_follows').select('followed_id').eq('follower_id', userId),
    client.from('tu_saved_posts').select('post_id').eq('user_id', userId),
    client.from('tu_comment_likes').select('comment_id').eq('user_id', userId),
    client.from('tu_comments').select('id, post_id, author_id, body, created_at').order('created_at', { ascending: true }).limit(2000),
    client.from('tu_user_blocks').select('blocked_id').eq('blocker_id', userId),
  ]);
  for (const result of [likes, follows, saved, commentLikes, comments, blocks]) {
    if (result.error) throw new Error(`Could not load social activity: ${result.error.message}`);
  }

  const commentRows = comments.data ?? [];
  const authorIds = [...new Set(commentRows.map((comment) => comment.author_id))];
  let names = new Map<string, string>();
  if (authorIds.length) {
    const { data: profiles, error } = await client
      .from('tu_profiles')
      .select('user_id, display_name')
      .in('user_id', authorIds);
    if (error) throw new Error(`Could not load comment authors: ${error.message}`);
    names = new Map((profiles ?? []).map((profile) => [profile.user_id, profile.display_name || 'Creator']));
  }

  const groupedComments: Record<string, PostComment[]> = {};
  for (const comment of commentRows) {
    const list = groupedComments[comment.post_id] ?? [];
    list.push({
      id: comment.id,
      postId: comment.post_id,
      postVisibility: 'public',
      authorId: comment.author_id,
      authorName: names.get(comment.author_id) ?? 'Creator',
      text: comment.body,
      createdAt: Date.parse(comment.created_at) || Date.now(),
    });
    groupedComments[comment.post_id] = list;
  }

  return {
    likedPostIds: (likes.data ?? []).map((row) => row.post_id),
    followedUids: (follows.data ?? []).map((row) => row.followed_id),
    savedPostIds: (saved.data ?? []).map((row) => row.post_id),
    likedCommentIds: (commentLikes.data ?? []).map((row) => row.comment_id),
    blockedUids: (blocks.data ?? []).map((row) => row.blocked_id),
    comments: groupedComments,
  };
}

export async function fetchTalentStories(): Promise<CreatorStory[]> {
  const client = requireSupabase();
  // Opportunistically prune expired stories on authenticated feed refresh.
  // Cleanup is server-side and fail-soft so a maintenance outage does not hide active stories.
  try {
    await client.functions.invoke('tu-cleanup-expired-stories', { body: {} });
  } catch {
    // Expired stories are still filtered below; media cleanup can retry next refresh.
  }
  const { data, error } = await client
    .from('tu_stories')
    .select('id, author_id, body, media_path, media_type, created_at, expires_at')
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw new Error(`Could not load stories: ${error.message}`);
  const stories = data ?? [];
  if (!stories.length) return [];
  const authorIds = [...new Set(stories.map((story) => story.author_id))];
  const { data: profiles, error: profilesError } = await client
    .from('tu_profiles')
    .select('user_id, handle, display_name, avatar_path')
    .in('user_id', authorIds);
  if (profilesError) throw new Error(`Could not load story authors: ${profilesError.message}`);
  const profileById = new Map((profiles ?? []).map((profile) => [profile.user_id, profile]));
  let avatarUrls: Record<string, string> = {};
  let storyMediaUrls: Record<string, string> = {};
  try {
    avatarUrls = await getSignedTalentAvatarUrls(authorIds);
  } catch {
    // Story content remains available when private avatar signing is unavailable.
  }
  try {
    storyMediaUrls = await getSignedTalentStoryMediaUrls(stories.map((story) => story.id));
  } catch {
    // Text and author information remain available if media signing is temporarily unavailable.
  }
  return stories.map((story) => {
    const profile = profileById.get(story.author_id);
    return {
      id: story.id,
      authorId: story.author_id,
      authorName: profile?.display_name ?? 'Creator',
      authorHandle: profile?.handle ?? '@creator',
      authorAvatar: avatarUrls[story.author_id] ?? null,
      text: story.body,
      mediaType: story.media_type ?? 'TEXT',
      mediaUrl: storyMediaUrls[story.id] ?? null,
      createdAt: Date.parse(story.created_at) || Date.now(),
      expiresAt: Date.parse(story.expires_at) || Date.now(),
    };
  });
}


export async function fetchTalentNotifications(): Promise<AppNotification[]> {
  const client = requireSupabase();
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) throw new Error('Sign in to load notifications.');
  const { data, error } = await client
    .from('tu_notifications')
    .select('id, recipient_id, actor_id, kind, entity_id, payload, read_at, created_at')
    .eq('recipient_id', userData.user.id)
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) throw new Error(`Could not load notifications: ${error.message}`);

  const actorIds = [...new Set((data ?? []).map((row) => row.actor_id).filter(Boolean))];
  let names = new Map<string, string>();
  if (actorIds.length) {
    const { data: profiles, error: profileError } = await client
      .from('tu_profiles')
      .select('user_id, display_name')
      .in('user_id', actorIds);
    if (profileError) throw new Error(`Could not load notification actors: ${profileError.message}`);
    names = new Map((profiles ?? []).map((profile) => [profile.user_id, profile.display_name || 'Creator']));
  }

  return (data ?? []).map((row) => {
    const kind = String(row.kind).toUpperCase();
    const type: AppNotification['type'] =
      kind === 'LIKE' || kind === 'COMMENT' || kind === 'FOLLOW' || kind === 'MESSAGE'
        ? kind
        : 'SYSTEM';
    const payload = row.payload && typeof row.payload === 'object' ? row.payload as Record<string, unknown> : {};
    return {
      id: row.id,
      recipientId: row.recipient_id,
      senderId: row.actor_id ?? '',
      senderName: names.get(row.actor_id) ?? 'Talent Unbound',
      type,
      title: typeof payload.title === 'string' ? payload.title : type,
      body: typeof payload.body === 'string' ? payload.body : '',
      targetId: row.entity_id ?? null,
      read: Boolean(row.read_at),
      createdAt: Date.parse(row.created_at) || Date.now(),
    };
  });
}

export async function markTalentNotificationRead(notificationId: string): Promise<void> {
  const client = requireSupabase();
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) throw new Error('Sign in to update notifications.');
  const { error } = await client
    .from('tu_notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('id', notificationId)
    .eq('recipient_id', userData.user.id);
  if (error) throw new Error(`Could not update notification: ${error.message}`);
}

export async function markAllTalentNotificationsRead(): Promise<void> {
  const client = requireSupabase();
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) throw new Error('Sign in to update notifications.');
  const { error } = await client
    .from('tu_notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('recipient_id', userData.user.id)
    .is('read_at', null);
  if (error) throw new Error(`Could not update notifications: ${error.message}`);
}
