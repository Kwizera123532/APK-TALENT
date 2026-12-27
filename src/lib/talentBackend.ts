import type { User, Session } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from './supabase';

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
  const { error } = await client().from('tu_profiles').upsert({
    id: input.id,
    handle: input.handle.trim().replace(/^@/, '').toLowerCase(),
    display_name: input.displayName.trim(),
    bio: input.bio ?? '',
    avatar_url: input.avatarUrl ?? null,
    visibility: input.visibility ?? 'public',
    updated_at: new Date().toISOString(),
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

export async function uploadTalentMedia(
  ownerId: string,
  file: File,
): Promise<string> {
  if (!file.type.startsWith('video/') && !file.type.startsWith('image/')) {
    throw new Error('Aina ya faili hairuhusiwi.');
  }
  const extension = file.name.split('.').pop()?.toLowerCase() || 'bin';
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
