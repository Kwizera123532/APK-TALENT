import type {
  PrivateAccount,
  PublicProfile,
  SocialPost,
  WalletTransaction,
} from '../types/talent';

export type AnalyticsWindow = '7D' | '30D' | '90D' | 'ALL';

export interface ComputedStudioMetrics {
  postsCount: number;
  totalViews: number;
  totalLikes: number;
  totalComments: number;
  totalShares: number;
  engagementRatePct: number;
  followersCount: number;
  creatorProgramPct: number;
  walletBalanceUsd: number;
  totalEarningsUsd: number;
  adCreditUsd: number;
  giftsEarnedUsd: number;
  platformFeesPaidUsd: number;
  hasChartData: boolean;
  seriesPoints: number[];
  topPosts: SocialPost[];
}

export function computeRealStudioMetrics(params: {
  myPosts: SocialPost[];
  myProfile: PublicProfile | null;
  privateAccount: PrivateAccount | null;
  transactions: WalletTransaction[];
  window: AnalyticsWindow;
  now?: number;
}): ComputedStudioMetrics {
  const now = params.now ?? Date.now();
  const windowMs =
    params.window === '7D'
      ? 7 * 86_400_000
      : params.window === '30D'
        ? 30 * 86_400_000
        : params.window === '90D'
          ? 90 * 86_400_000
          : Number.POSITIVE_INFINITY;

  const filteredPosts = params.myPosts.filter(
    (p) => now - p.createdAt <= windowMs,
  );

  const totalViews = filteredPosts.reduce((sum, p) => sum + Math.max(0, p.viewsCount), 0);
  const totalLikes = filteredPosts.reduce((sum, p) => sum + Math.max(0, p.likesCount), 0);
  const totalComments = filteredPosts.reduce((sum, p) => sum + Math.max(0, p.commentsCount), 0);
  const totalShares = filteredPosts.reduce((sum, p) => sum + Math.max(0, p.sharesCount), 0);

  const interactions = totalLikes + totalComments + totalShares;
  const engagementRatePct =
    totalViews > 0 ? Number(((interactions / totalViews) * 100).toFixed(1)) : 0;

  const followersCount = Math.max(0, params.myProfile?.followersCount ?? 0);
  const creatorProgramPct = Math.min(
    100,
    Math.round((followersCount / 100_000) * 100),
  );

  const walletBalanceUsd = Number((params.privateAccount?.walletBalanceUsd ?? 0).toFixed(2));
  const totalEarningsUsd = Number((params.privateAccount?.totalEarningsUsd ?? 0).toFixed(2));
  const adCreditUsd = Number((params.privateAccount?.adCreditUsd ?? 0).toFixed(2));

  const giftsEarnedUsd = Number(
    params.transactions
      .filter((t) => t.type === 'GIFT_EARNED')
      .reduce((sum, t) => sum + (t.netAmountUsd ?? t.amountUsd), 0)
      .toFixed(2),
  );
  const platformFeesPaidUsd = Number(
    params.transactions
      .filter((t) => t.type === 'PLATFORM_FEE')
      .reduce((sum, t) => sum + (t.platformFeeUsd ?? t.amountUsd), 0)
      .toFixed(2),
  );

  const orderedPosts = [...filteredPosts].sort((a, b) => a.createdAt - b.createdAt);
  const rawSeries = orderedPosts.map((p) =>
    p.viewsCount + p.likesCount * 3 + p.commentsCount * 5 + p.sharesCount * 4,
  );
  const maxPoint = rawSeries.length > 0 ? Math.max(...rawSeries, 1) : 0;
  const seriesPoints =
    rawSeries.length >= 2
      ? rawSeries.map((v) => Math.max(8, Math.round((v / maxPoint) * 95)))
      : rawSeries.length === 1
        ? [20, Math.max(25, Math.round((rawSeries[0] / maxPoint) * 90))]
        : [];

  const topPosts = [...filteredPosts].sort((a, b) => b.viewsCount - a.viewsCount).slice(0, 6);

  return {
    postsCount: filteredPosts.length,
    totalViews,
    totalLikes,
    totalComments,
    totalShares,
    engagementRatePct,
    followersCount,
    creatorProgramPct,
    walletBalanceUsd,
    totalEarningsUsd,
    adCreditUsd,
    giftsEarnedUsd,
    platformFeesPaidUsd,
    hasChartData: seriesPoints.length >= 2,
    seriesPoints,
    topPosts,
  };
}
