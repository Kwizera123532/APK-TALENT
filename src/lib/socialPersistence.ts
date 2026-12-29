import type { SupabaseClient } from '@supabase/supabase-js';

export type SocialMutationResult = { ok: true } | { ok: false; error: string };

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function unavailable(): SocialMutationResult {
  return { ok: false, error: 'Connect to your account and try again.' };
}

export async function togglePostLike(
  client: SupabaseClient | null,
  userId: string,
  postId: string,
  currentlyLiked: boolean,
): Promise<SocialMutationResult> {
  if (!client || !isUuid(userId) || !isUuid(postId)) return unavailable();
  const result = currentlyLiked
    ? await client.from('tu_likes').delete().eq('user_id', userId).eq('post_id', postId)
    : await client.from('tu_likes').insert({ user_id: userId, post_id: postId });
  if (result.error && !(result.error.code === '23505' && !currentlyLiked)) {
    return { ok: false, error: result.error.message };
  }
  return { ok: true };
}

export async function addPostComment(
  client: SupabaseClient | null,
  userId: string,
  postId: string,
  body: string,
): Promise<SocialMutationResult> {
  const text = body.trim();
  if (!client || !isUuid(userId) || !isUuid(postId)) return unavailable();
  if (!text || text.length > 2000) return { ok: false, error: 'Comment must be 1–2000 characters.' };
  const { error } = await client.from('tu_comments').insert({
    author_id: userId,
    post_id: postId,
    body: text,
  });
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function toggleFollow(
  client: SupabaseClient | null,
  userId: string,
  targetUserId: string,
  currentlyFollowing: boolean,
): Promise<SocialMutationResult> {
  if (!client || !isUuid(userId) || !isUuid(targetUserId) || userId === targetUserId) return unavailable();
  const result = currentlyFollowing
    ? await client.from('tu_follows').delete().eq('follower_id', userId).eq('followed_id', targetUserId)
    : await client.from('tu_follows').insert({ follower_id: userId, followed_id: targetUserId });
  if (result.error && !(result.error.code === '23505' && !currentlyFollowing)) {
    return { ok: false, error: result.error.message };
  }
  return { ok: true };
}

export async function toggleUserBlock(
  client: SupabaseClient | null,
  userId: string,
  targetUserId: string,
  currentlyBlocked: boolean,
): Promise<SocialMutationResult> {
  if (!client || !isUuid(userId) || !isUuid(targetUserId) || userId === targetUserId) return unavailable();
  const result = currentlyBlocked
    ? await client.from('tu_user_blocks').delete().eq('blocker_id', userId).eq('blocked_id', targetUserId)
    : await client.from('tu_user_blocks').insert({ blocker_id: userId, blocked_id: targetUserId });
  if (result.error && !(result.error.code === '23505' && !currentlyBlocked)) {
    return { ok: false, error: result.error.message };
  }
  return { ok: true };
}

export async function submitContentReport(
  client: SupabaseClient | null,
  userId: string,
  targetType: 'USER' | 'POST' | 'COMMENT' | 'MESSAGE' | 'LIVE',
  targetId: string,
  reason: string,
): Promise<SocialMutationResult> {
  const text = reason.trim();
  if (!client || !isUuid(userId) || !isUuid(targetId)) return unavailable();
  if (text.length < 3 || text.length > 2000) {
    return { ok: false, error: 'Please provide a reason of 3–2000 characters.' };
  }
  const { error } = await client.from('tu_reports').insert({
    reporter_id: userId,
    target_type: targetType,
    target_id: targetId,
    reason: text,
  });
  return error ? { ok: false, error: error.message } : { ok: true };
}
