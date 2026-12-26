import type { PendingAction, PendingActionPayload } from '../types/pendingAction';
import type { PublicProfile, SocialPost } from '../types/talent';

export interface SafePublicCreator {
  id: string;
  userId: string;
  displayName: string;
  handle: string;
  bio: string | null;
  websiteUrl: string | null;
  avatarUrl: string | null;
  category: string | null;
  followersCount: number;
  followingCount: number;
  totalLikes: number;
  totalViews: number;
  verified: boolean;
}

export interface PublicFeedPage {
  items: SocialPost[];
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
}

export function createPendingAction(payload: PendingActionPayload): PendingAction {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return {
    ...payload,
    id: `pa_${rand}`,
    createdAt: Date.now(),
  } as PendingAction;
}

/**
 * Guarantees a saved pending action executes at most once.
 * Returns the action if unconsumed and marks its ID in `consumedIds`.
 */
export function claimPendingActionOnce(
  pending: PendingAction | null,
  consumedIds: Set<string>,
): PendingAction | null {
  if (!pending) return null;
  if (consumedIds.has(pending.id)) return null;
  consumedIds.add(pending.id);
  return pending;
}

/**
 * Allowlists strictly public creator fields — never exposes emails, phones,
 * wallet balances, card details, 2FA secrets, or internal moderation flags.
 */
export function toSafePublicCreator(profile: PublicProfile): SafePublicCreator | null {
  if (profile.visibility !== 'public' || profile.suspended) return null;
  const safeWebsite =
    profile.websiteUrl &&
    !profile.websiteUrl.toLowerCase().includes('grseirefugeesports.org')
      ? profile.websiteUrl
      : null;
  return {
    id: profile.id,
    userId: profile.userId,
    displayName: profile.displayName,
    handle: profile.handle,
    bio: profile.bio,
    websiteUrl: safeWebsite,
    avatarUrl: profile.avatarUrl,
    category: profile.category,
    followersCount: profile.followersCount,
    followingCount: profile.followingCount,
    totalLikes: profile.totalLikes,
    totalViews: profile.totalViews,
    verified: profile.verified,
  };
}

export function getPublicFeedPage(params: {
  posts: SocialPost[];
  profiles: PublicProfile[];
  blockedUids?: string[];
  query?: string;
  page?: number;
  pageSize?: number;
}): PublicFeedPage {
  const blockedSet = new Set(params.blockedUids ?? []);
  const suspendedSet = new Set(
    params.profiles.filter((p) => p.suspended).map((p) => p.userId),
  );
  const privateAuthorSet = new Set(
    params.profiles.filter((p) => p.visibility !== 'public').map((p) => p.userId),
  );
  const q = (params.query ?? '').trim().toLowerCase();

  const eligible = params.posts.filter((post) => {
    if (post.visibility !== 'public') return false;
    if (suspendedSet.has(post.authorId)) return false;
    if (privateAuthorSet.has(post.authorId)) return false;
    if (blockedSet.has(post.authorId)) return false;
    if (q) {
      const inCaption = post.caption.toLowerCase().includes(q);
      const inHandle = post.authorHandle.toLowerCase().includes(q);
      const inName = post.authorName.toLowerCase().includes(q);
      const inCategory = post.category.toLowerCase().includes(q);
      const inTags = (post.hashtags ?? []).some((t) => t.toLowerCase().includes(q));
      return inCaption || inHandle || inName || inCategory || inTags;
    }
    return true;
  });

  const pageSize = Math.max(1, Math.min(params.pageSize ?? 20, 50));
  const page = Math.max(1, params.page ?? 1);
  const start = (page - 1) * pageSize;
  const items = eligible.slice(start, start + pageSize);

  return {
    items,
    page,
    pageSize,
    total: eligible.length,
    hasMore: start + items.length < eligible.length,
  };
}

export function searchPublicCreators(
  profiles: PublicProfile[],
  query: string,
  blockedUids: string[] = [],
): SafePublicCreator[] {
  const blockedSet = new Set(blockedUids);
  const q = query.trim().toLowerCase();
  const out: SafePublicCreator[] = [];
  for (const p of profiles) {
    if (blockedSet.has(p.userId)) continue;
    const safe = toSafePublicCreator(p);
    if (!safe) continue;
    if (q) {
      const matches =
        safe.displayName.toLowerCase().includes(q) ||
        safe.handle.toLowerCase().includes(q) ||
        (safe.category ?? '').toLowerCase().includes(q);
      if (!matches) continue;
    }
    out.push(safe);
  }
  return out;
}

export function isAuthenticatedActiveUser(
  uid: string | null | undefined,
  profiles: PublicProfile[],
  privateAccountExists: boolean,
): boolean {
  if (!uid || !privateAccountExists) return false;
  const profile = profiles.find((p) => p.userId === uid);
  return Boolean(profile && !profile.suspended);
}
