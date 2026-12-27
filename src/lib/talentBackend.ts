import type { User, Session } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from './supabase';
import type { SocialPost } from '../types/talent';

export interface TalentProfileRecord {
  id: string;
  handle: string;
  display_name: string;
  bio: string;
  avatar_url: string | null;
  visibility: 'public' | 'private';
  created_at: string;
  updated_at: string;
}

export interface TalentPostRecord {
  id: string;
  author_id: string;
  caption: string;
  media_type: 'VIDEO' | 'IMAGE' | 'TEXT';
  media_path: string | null;
  category: string;
  visibility: 'public' | 'followers' | 'private';
  allow_comments: boolean;
  created_at: string;
  updated_at: string;
}

function client() {
  if (!supabase) {
    throw new Error('Talent Unbound backend haijawekwa. Weka VITE_SUPABASE_URL na VITE_SUPABASE_PUBLISHABLE_KEY.');
  }
  return supabase;
}

export function isTalentBackendReady(): boolean {
  return isSupabaseConfigured;
}

export async function getTalentSession(): Promise<Session | null> {
  const { data, error } = await client().auth.getSession();
  if (error) throw error;
  return data.session;
}

export async function signInTalentWithEmail(email: string, password: string): Promise<Session> {
  const { data, error } = await client().auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw error;
  if (!data.session) throw new Error('Login haikukamilika. Jaribu tena.');
  return data.session;
}

export async function signUpTalentWithEmail(input: {
  email: string;
  password: string;
  displayName: string;
  handle: string;
}): Promise<{ user: User | null; session: Session | null }> {
  const { data, error } = await client().auth.signUp({
    email: input.email.trim(),
    password: input.password,
    options: {
      data: {
        display_name: input.displayName.trim(),
        handle: input.handle.trim().replace(/^@/, '').toLowerCase(),
      },
    },
  });
  if (error) throw error;
  return { user: data.user, session: data.session };
}

export async function signOutTalent(): Promise<void> {
  const { error } = await client().auth.signOut();
  if (error) throw error;
}

export async function getPublicTalentFeed(limit = 30): Promise<TalentPostRecord[]> {
  const { data, error } = await client()
    .from('tu_posts')
    .select('id,author_id,caption,media_type,media_path,category,visibility,allow_comments,created_at,updated_at')
    .eq('visibility', 'public')
    .order('created_at', { ascending: false })
    .limit(Math.max(1, Math.min(limit, 100)));
  if (error) throw error;
  return (data ?? []) as TalentPostRecord[];
}

export async function getTalentProfile(userId: string): Promise<TalentProfileRecord | null> {
  const { data, error } = await client()
    .from('tu_profiles')
    .select('id,handle,display_name,bio,avatar_url,visibility,created_at,updated_at')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;
  return data as TalentProfileRecord | null;
}

export async function saveTalentProfile(input: {
  id: string;
  handle: string;
  displayName: string;
  bio?: string;
  avatarUrl?: string | null;
  visibility?: 'public' | 'private';
}): Promise<void> {
  const supabaseClient = client();
  const profileValues: {
    handle: string;
    display_name: string;
    updated_at: string;
    bio?: string;
    avatar_url?: string | null;
    visibility?: 'public' | 'private';
  } = {
    handle: input.handle.trim().replace(/^@/, '').toLowerCase(),
    display_name: input.displayName.trim(),
    updated_at: new Date().toISOString(),
  };

  // Only update optional profile fields when the caller explicitly supplied them.
  // Session restoration calls this function with identity fields only and must
  // never erase a creator's existing bio, avatar, or privacy preference.
  if (input.bio !== undefined) profileValues.bio = input.bio;
  if (input.avatarUrl !== undefined) profileValues.avatar_url = input.avatarUrl;
  if (input.visibility !== undefined) profileValues.visibility = input.visibility;

  const { data: existing, error: lookupError } = await supabaseClient
    .from('tu_profiles')
    .select('id')
    .eq('id', input.id)
    .maybeSingle();
  if (lookupError) throw lookupError;

  if (existing) {
    const { error } = await supabaseClient
      .from('tu_profiles')
      .update(profileValues)
      .eq('id', input.id);
    if (error) throw error;
    return;
  }

  const { error } = await supabaseClient.from('tu_profiles').insert({
    id: input.id,
    ...profileValues,
    bio: profileValues.bio ?? '',
    avatar_url: profileValues.avatar_url ?? null,
    visibility: profileValues.visibility ?? 'public',
  });
  if (error) throw error;
}

export async function publishTalentPost(input: {
  authorId: string;
  caption: string;
  mediaType: 'VIDEO' | 'IMAGE' | 'TEXT';
  mediaPath?: string | null;
  category?: string;
  visibility?: 'public' | 'followers' | 'private';
  allowComments?: boolean;
}): Promise<TalentPostRecord> {
  const { data, error } = await client()
    .from('tu_posts')
    .insert({
      author_id: input.authorId,
      caption: input.caption.trim(),
      media_type: input.mediaType,
      media_path: input.mediaPath ?? null,
      category: input.category ?? 'General',
      visibility: input.visibility ?? 'public',
      allow_comments: input.allowComments ?? true,
    })
    .select('id,author_id,caption,media_type,media_path,category,visibility,allow_comments,created_at,updated_at')
    .single();
  if (error) throw error;
  return data as TalentPostRecord;
}

export async function followTalentCreator(followerId: string, followedId: string): Promise<void> {
  if (followerId === followedId) throw new Error('Huwezi kujifuata mwenyewe.');
  const { error } = await client().from('tu_follows').upsert(
    { follower_id: followerId, followed_id: followedId },
    { onConflict: 'follower_id,followed_id', ignoreDuplicates: true },
  );
  if (error) throw error;
}

export async function unfollowTalentCreator(followerId: string, followedId: string): Promise<void> {
  const { error } = await client().from('tu_follows')
    .delete().eq('follower_id', followerId).eq('followed_id', followedId);
  if (error) throw error;
}

export async function addTalentComment(postId: string, authorId: string, body: string): Promise<void> {
  const text = body.trim();
  if (!text || text.length > 2000) throw new Error('Maoni lazima yawe na herufi 1 hadi 2,000.');
  const { error } = await client().from('tu_comments').insert({
    post_id: postId,
    author_id: authorId,
    body: text,
  });
  if (error) throw error;
}

const TALENT_MEDIA_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};
const MAX_TALENT_MEDIA_BYTES = 100 * 1024 * 1024;

export async function uploadTalentMedia(
  ownerId: string,
  file: File,
): Promise<string> {
  const extension = TALENT_MEDIA_TYPES[file.type];
  if (!extension) {
    throw new Error('Aina ya faili hairuhusiwi. Tumia JPG, PNG, WebP, GIF, MP4, WebM au MOV.');
  }
  if (file.size <= 0 || file.size > MAX_TALENT_MEDIA_BYTES) {
    throw new Error('Faili lazima liwe na ukubwa kati ya byte 1 na MB 100.');
  }
  const path = `${ownerId}/${crypto.randomUUID()}.${extension}`;
  const { error } = await client().storage.from('tu-media').upload(path, file, {
    upsert: false,
    contentType: file.type,
  });
  if (error) throw error;
  return path;
}


export async function resetTalentPassword(email: string): Promise<void> {
  const redirectTo = typeof window !== 'undefined'
    ? `${window.location.origin}/reset-password`
    : undefined;
  const { error } = await client().auth.resetPasswordForEmail(email.trim(), { redirectTo });
  if (error) throw error;
}


export async function updateTalentPassword(password: string): Promise<void> {
  if (password.length < 8) throw new Error('Nenosiri lazima liwe na angalau herufi 8.');
  const { error } = await client().auth.updateUser({ password });
  if (error) throw error;
}


export async function getTalentFeedForApp(limit = 30): Promise<SocialPost[]> {
  const records = await getPublicTalentFeed(limit);
  const likeCounts = await getTalentPostLikeCounts(records.map((post) => post.id));
  const authorIds = [...new Set(records.map((post) => post.author_id))];
  const profiles = await Promise.all(authorIds.map((id) => getTalentProfile(id)));
  const profileById = new Map<string, TalentProfileRecord>();
  profiles.forEach((profile) => { if (profile) profileById.set(profile.id, profile); });
  return Promise.all(records.map(async (post) => {
    const profile = profileById.get(post.author_id);
    let mediaUrl: string | null = null;
    if (post.media_path) {
      const { data } = await client().storage.from('tu-media').createSignedUrl(post.media_path, 60 * 60);
      mediaUrl = data?.signedUrl ?? null;
    }
    const displayName = profile?.display_name ?? 'Talent Creator';
    return {
      id: post.id,
      authorId: post.author_id,
      authorName: displayName,
      authorHandle: profile?.handle ? (profile.handle.startsWith('@') ? profile.handle : '@' + profile.handle) : '@creator',
      authorAvatar: profile?.avatar_url ?? null,
      caption: post.caption,
      hashtags: [],
      mediaType: post.media_type === 'IMAGE' ? 'PHOTO' as const : post.media_type,
      mediaUrl,
      localDrawableKey: null,
      category: post.category,
      visibility: post.visibility,
      allowComments: post.allow_comments,
      allowDownloads: false,
      likesCount: likeCounts[post.id] ?? 0,
      commentsCount: 0,
      viewsCount: 0,
      sharesCount: 0,
      boosted: false,
      sponsored: false,
      monetizedAd: false,
      createdAt: new Date(post.created_at).getTime(),
      updatedAt: new Date(post.updated_at).getTime(),
    };
  }));
}


export async function getTalentFollowedIds(userId: string): Promise<string[]> {
  const { data, error } = await client().from('tu_follows').select('followed_id').eq('follower_id', userId);
  if (error) throw error;
  return (data ?? []).map((row) => row.followed_id as string);
}


export async function getTalentCommentsForPosts(postIds: string[]): Promise<Record<string, import('../types/talent').PostComment[]>> {
  if (postIds.length === 0) return {};
  const { data, error } = await client().from('tu_comments')
    .select('id,post_id,author_id,body,created_at')
    .in('post_id', postIds)
    .order('created_at', { ascending: true });
  if (error) throw error;
  const rows = data ?? [];
  const authorIds = [...new Set(rows.map((row) => row.author_id as string))];
  const profiles = await Promise.all(authorIds.map((id) => getTalentProfile(id)));
  const profileById = new Map<string, TalentProfileRecord>();
  profiles.forEach((profile) => { if (profile) profileById.set(profile.id, profile); });
  const result: Record<string, import('../types/talent').PostComment[]> = {};
  for (const row of rows) {
    const profile = profileById.get(row.author_id as string);
    const postId = row.post_id as string;
    (result[postId] ??= []).push({
      id: row.id as string,
      postId,
      postVisibility: 'public',
      authorId: row.author_id as string,
      authorName: profile?.display_name ?? 'Talent Creator',
      text: row.body as string,
      createdAt: new Date(row.created_at as string).getTime(),
    });
  }
  return result;
}

export async function toggleTalentPostLike(postId: string): Promise<boolean> {
  const { data, error } = await client().rpc('tu_toggle_post_like', {
    p_post_id: postId,
  });
  if (error) throw error;
  return data === true;
}

export async function getTalentPostLikeCounts(postIds: string[]): Promise<Record<string, number>> {
  if (postIds.length === 0) return {};
  const { data, error } = await client()
    .from('tu_post_likes')
    .select('post_id')
    .in('post_id', postIds);
  if (error) throw error;
  const counts: Record<string, number> = {};
  for (const row of data ?? []) {
    const id = row.post_id as string;
    counts[id] = (counts[id] ?? 0) + 1;
  }
  return counts;
}


export async function getTalentLikedPostIds(userId: string): Promise<string[]> {
  const { data, error } = await client()
    .from('tu_post_likes')
    .select('post_id')
    .eq('user_id', userId);
  if (error) throw error;
  return (data ?? []).map((row) => row.post_id as string);
}


async function requireTalentUserId(): Promise<string> {
  const { data, error } = await client().auth.getUser();
  if (error) throw error;
  if (!data.user) throw new Error('Ingia kwenye akaunti yako kwanza.');
  return data.user.id;
}

export async function saveTalentPost(postId: string): Promise<void> {
  const userId = await requireTalentUserId();
  const { error } = await client().from('tu_saved_posts').upsert(
    { user_id: userId, post_id: postId },
    { onConflict: 'user_id,post_id', ignoreDuplicates: true },
  );
  if (error) throw error;
}

export async function unsaveTalentPost(postId: string): Promise<void> {
  const userId = await requireTalentUserId();
  const { error } = await client().from('tu_saved_posts')
    .delete().eq('user_id', userId).eq('post_id', postId);
  if (error) throw error;
}

export async function getTalentSavedPostIds(): Promise<string[]> {
  const userId = await requireTalentUserId();
  const { data, error } = await client().from('tu_saved_posts').select('post_id')
    .eq('user_id', userId).order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => row.post_id as string);
}

export async function recordTalentPostView(postId: string): Promise<void> {
  const viewerId = await requireTalentUserId();
  const { error } = await client().from('tu_post_views').insert({
    post_id: postId,
    viewer_id: viewerId,
  });
  if (error) throw error;
}

export async function shareTalentPost(
  postId: string,
  destination: 'copy_link' | 'message' | 'external' = 'copy_link',
): Promise<void> {
  const userId = await requireTalentUserId();
  const { error } = await client().from('tu_post_shares').insert({
    post_id: postId,
    user_id: userId,
    destination,
  });
  if (error) throw error;
}

export interface TalentStoryRecord {
  id: string;
  author_id: string;
  media_path: string | null;
  text_content: string;
  created_at: string;
  expires_at: string;
}

export async function getActiveTalentStories(limit = 50): Promise<TalentStoryRecord[]> {
  const { data, error } = await client().from('tu_stories')
    .select('id,author_id,media_path,text_content,created_at,expires_at')
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(Math.max(1, Math.min(limit, 100)));
  if (error) throw error;
  return (data ?? []) as TalentStoryRecord[];
}

export async function createTalentStory(input: {
  mediaPath?: string | null;
  textContent?: string;
}): Promise<TalentStoryRecord> {
  const authorId = await requireTalentUserId();
  const textContent = (input.textContent ?? '').trim();
  if (!input.mediaPath && !textContent) {
    throw new Error('Story lazima iwe na picha, video au maandishi.');
  }
  if (textContent.length > 500) throw new Error('Maandishi ya story yasizidi herufi 500.');
  const { data, error } = await client().from('tu_stories').insert({
    author_id: authorId,
    media_path: input.mediaPath ?? null,
    text_content: textContent,
  }).select('id,author_id,media_path,text_content,created_at,expires_at').single();
  if (error) throw error;
  return data as TalentStoryRecord;
}

export async function deleteTalentStory(storyId: string): Promise<void> {
  const { error } = await client().from('tu_stories').delete().eq('id', storyId);
  if (error) throw error;
}

export interface TalentNotificationRecord {
  id: string;
  recipient_id: string;
  actor_id: string | null;
  kind: 'LIKE' | 'COMMENT' | 'FOLLOW' | 'SYSTEM';
  body: string;
  target_id: string | null;
  read_at: string | null;
  created_at: string;
}

export async function getTalentNotifications(limit = 40): Promise<TalentNotificationRecord[]> {
  const userId = await requireTalentUserId();
  const { data, error } = await client().from('tu_notifications')
    .select('id,recipient_id,actor_id,kind,body,target_id,read_at,created_at')
    .eq('recipient_id', userId)
    .order('created_at', { ascending: false })
    .limit(Math.max(1, Math.min(limit, 100)));
  if (error) throw error;
  return (data ?? []) as TalentNotificationRecord[];
}

export async function markTalentNotificationRead(notificationId: string): Promise<void> {
  const userId = await requireTalentUserId();
  const { error } = await client().from('tu_notifications').update({
    read_at: new Date().toISOString(),
  }).eq('id', notificationId).eq('recipient_id', userId);
  if (error) throw error;
}

export async function markAllTalentNotificationsRead(): Promise<void> {
  const userId = await requireTalentUserId();
  const { error } = await client().from('tu_notifications').update({
    read_at: new Date().toISOString(),
  }).eq('recipient_id', userId).is('read_at', null);
  if (error) throw error;
}

export async function submitTalentReport(input: {
  targetType: 'POST' | 'PROFILE' | 'COMMENT' | 'LIVE';
  targetId: string;
  reason: string;
}): Promise<void> {
  const reporterId = await requireTalentUserId();
  const reason = input.reason.trim();
  if (reason.length < 3 || reason.length > 1000) {
    throw new Error('Sababu ya ripoti lazima iwe na herufi 3 hadi 1,000.');
  }
  const { error } = await client().from('tu_reports').insert({
    reporter_id: reporterId,
    target_type: input.targetType,
    target_id: input.targetId,
    reason,
  });
  if (error) throw error;
}
