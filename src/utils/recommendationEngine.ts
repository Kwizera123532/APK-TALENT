import type { AppLanguage, PublicProfile, SocialPost } from '../types/talent';

export interface RecommendationInput {
  posts: SocialPost[];
  profiles: PublicProfile[];
  currentUserId: string;
  userInterests: string[];
  followedUids: string[];
  likedPostIds: string[];
  blockedUids: string[];
  notInterestedPostIds: string[];
  preferredLanguage?: AppLanguage;
  nowMs?: number;
}

export interface RankedPost {
  post: SocialPost;
  score: number;
  reason: string;
}

const LANGUAGE_HINTS: Record<AppLanguage, string[]> = {
  sw: ['gonga', 'shiriki', 'duniani', 'mziki', 'jukwaa', 'karibu', 'hatari', 'habari'],
  en: ['live', 'session', 'music', 'dance', 'studio', 'talent', 'peace', 'share'],
  fr: ['musique', 'danse', 'partage', 'bienvenue', 'direct', 'créateur'],
  es: ['música', 'baile', 'comparte', 'talento', 'vivo', 'estudio'],
};

/**
 * Deterministic, explainable For You ranking engine.
 * Excludes blocked authors and "Not Interested" posts, rewards interest match,
 * engagement rate, freshness, language relevance, and emerging creators.
 */
export function rankForYouPosts(input: RecommendationInput): RankedPost[] {
  const {
    posts,
    profiles,
    currentUserId,
    userInterests,
    followedUids,
    likedPostIds,
    blockedUids,
    notInterestedPostIds,
    preferredLanguage = 'en',
    nowMs = Date.now(),
  } = input;

  const blockedSet = new Set(blockedUids);
  const notInterestedSet = new Set(notInterestedPostIds);
  const followedSet = new Set(followedUids);
  const likedSet = new Set(likedPostIds);
  const interestSet = new Set(userInterests.map((i) => i.trim().toLowerCase()));
  const profileMap = new Map(profiles.map((p) => [p.userId, p]));
  const langHints = LANGUAGE_HINTS[preferredLanguage] ?? [];

  const ranked: RankedPost[] = [];

  for (const post of posts) {
    if (blockedSet.has(post.authorId)) continue;
    if (notInterestedSet.has(post.id)) continue;

    let score = 0;
    let reason = 'Recommended for you';
    let topSignalWeight = 0;

    const recordReason = (weight: number, label: string) => {
      if (weight > topSignalWeight) {
        topSignalWeight = weight;
        reason = label;
      }
    };

    // 1. User interest / category match
    const catLower = post.category.toLowerCase();
    const captionLower = post.caption.toLowerCase();
    const hashtagMatch = (post.hashtags ?? []).some((tag) =>
      interestSet.has(tag.replace(/^#/, '').toLowerCase()),
    );
    if (interestSet.has(catLower) || hashtagMatch) {
      score += 32;
      recordReason(32, `Because you like ${post.category}`);
    }

    // 2. Following affinity
    if (followedSet.has(post.authorId)) {
      score += 24;
      recordReason(24, 'From a creator you follow');
    }

    // 3. Prior like signal (slight boost for familiar category, avoid burying unseen)
    if (likedSet.has(post.id)) {
      score += 4;
    }

    // 4. Engagement rate signal (weighted likes + comments + shares vs views)
    const views = Math.max(post.viewsCount, 10);
    const weightedEngagement =
      post.likesCount * 1.0 + post.commentsCount * 2.5 + post.sharesCount * 3.0;
    const engagementRate = Math.min(weightedEngagement / views, 1.0);
    const engagementPoints = Math.round(engagementRate * 40);
    score += engagementPoints;
    if (engagementPoints >= 10) {
      recordReason(engagementPoints, 'Trending now');
    }

    // 5. Freshness decay (newest posts get up to +20)
    const ageHours = Math.max(0, (nowMs - post.createdAt) / 3_600_000);
    const freshness = Math.max(0, Math.round(20 * Math.exp(-ageHours / 48)));
    score += freshness;
    if (ageHours <= 6) {
      recordReason(freshness, 'Fresh upload');
    }

    // 6. Emerging creator discovery boost (helps smaller creators get reach)
    const author = profileMap.get(post.authorId);
    if (author && author.followersCount < 50_000 && post.authorId !== currentUserId) {
      score += 15;
      recordReason(15, 'Emerging creator');
    }

    // 7. Preferred language hint
    if (langHints.some((kw) => captionLower.includes(kw))) {
      score += 8;
    }

    // 8. Sponsored / boosted label awareness
    if (post.boosted) score += 6;
    if (post.sponsored) {
      score += 5;
      recordReason(2, 'Sponsored');
    }

    ranked.push({ post, score, reason });
  }

  return ranked.sort((a, b) => b.score - a.score || b.post.createdAt - a.post.createdAt);
}
