import {
  PLATFORM_FEE_RATE,
  type AdCampaign,
  type AppNotification,
  type ModerationReport,
  type UserRole,
  type WalletTransaction,
} from '../types/talent';
import {
  anonymizeActorId,
  calculateFinancialSplit,
  canModerate,
  hasRoleAtLeast,
  isValidAmountUsd,
} from '../utils/securityPolicy';
import type { TalentStoreData } from './store';
import { appendAuditLog } from './storeSecurity';

function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${rand}`;
}

export function depositWithCardData(
  state: TalentStoreData,
  uid: string,
  params: {
    amountUsd: number;
    cardLast4: string;
    cardBrand: string;
    allocateToAds: boolean;
    idempotencyKey?: string;
    paymentReference?: string;
  },
): { next: TalentStoreData; error?: string } {
  return { next: state, error: 'Financial actions are disabled until trusted server-side ledger and payment verification are enabled.' };

}

export function createAdCampaignData(
  state: TalentStoreData,
  uid: string,
  params: {
    title: string;
    targetRegion: string;
    mediaFormat: 'VIDEO' | 'PHOTO' | 'BOTH';
    dailyBudgetUsd: number;
    postId: string | null;
    idempotencyKey?: string;
  },
): { next: TalentStoreData; error?: string } {
  const actorProfile = state.profiles.find((p) => p.userId === uid);
  if (actorProfile?.suspended) {
    return { next: state, error: 'Suspended accounts cannot launch ad campaigns' };
  }
  const acct = state.privateAccounts[uid];
  if (!acct) return { next: state, error: 'Account not found' };
  if (!isValidAmountUsd(params.dailyBudgetUsd, 1, 50000)) {
    return { next: state, error: 'Invalid daily budget amount' };
  }
  if (params.idempotencyKey && state.processedIdempotencyKeys.includes(params.idempotencyKey)) {
    return { next: state, error: 'Duplicate ad campaign request ignored' };
  }
  // Enforce post ownership before boosting a specific post
  if (params.postId) {
    const targetPost = state.posts.find((p) => p.id === params.postId);
    if (!targetPost) return { next: state, error: 'Target post not found' };
    if (targetPost.authorId !== uid && !canModerate(actorProfile?.role)) {
      return { next: state, error: 'Permission denied: you can only boost your own posts' };
    }
  }
  const budgetCents = Math.round(params.dailyBudgetUsd * 100);
  const creditCents = Math.round(acct.adCreditUsd * 100);
  if (creditCents < budgetCents) {
    return {
      next: state,
      error: `Insufficient Ad Credit ($${acct.adCreditUsd.toFixed(2)}). Deposit funds via Card first.`,
    };
  }
  const now = Date.now();
  const campaign: AdCampaign = {
    id: makeId('ad'),
    userId: uid,
    postId: params.postId,
    title: params.title.trim().slice(0, 120),
    targetRegion: params.targetRegion.trim().slice(0, 80),
    mediaFormat: params.mediaFormat,
    dailyBudgetUsd: budgetCents / 100,
    status: 'ACTIVE',
    impressions: 0,
    clicks: 0,
    createdAt: now,
    updatedAt: now,
  };
  const nextAcct = {
    ...acct,
    adCreditUsd: Number(((creditCents - budgetCents) / 100).toFixed(2)),
    updatedAt: now,
  };
  const posts = params.postId
    ? state.posts.map((p) =>
        p.id === params.postId
          ? { ...p, boosted: true, sponsored: true, updatedAt: now }
          : p,
      )
    : state.posts;
  const tx: WalletTransaction = {
    id: makeId('tx'),
    userId: uid,
    type: 'AD_SPEND',
    amountUsd: budgetCents / 100,
    idempotencyKey: params.idempotencyKey ?? null,
    description: `Ad Campaign: ${campaign.title.slice(0, 60)} (${campaign.targetRegion})`,
    referenceLast4: null,
    status: 'COMPLETED',
    createdAt: now,
  };
  return {
    next: {
      ...state,
      adCampaigns: [campaign, ...state.adCampaigns],
      privateAccounts: { ...state.privateAccounts, [uid]: nextAcct },
      posts,
      transactions: {
        ...state.transactions,
        [uid]: [tx, ...(state.transactions[uid] ?? [])],
      },
      processedIdempotencyKeys: params.idempotencyKey
        ? [params.idempotencyKey, ...state.processedIdempotencyKeys].slice(0, 500)
        : state.processedIdempotencyKeys,
    },
  };
}

export function toggleCampaignData(
  state: TalentStoreData,
  actorUid: string,
  campaignId: string,
): TalentStoreData {
  const actorProfile = state.profiles.find((p) => p.userId === actorUid);
  if (actorProfile?.suspended) return state;
  const target = state.adCampaigns.find((c) => c.id === campaignId);
  if (!target) return state;
  if (target.userId !== actorUid && !canModerate(actorProfile?.role)) {
    return {
      ...state,
      auditLogs: appendAuditLog(state.auditLogs, {
        action: 'UNAUTHORIZED_DELETE_ATTEMPT',
        actorUid,
        actorRole: actorProfile?.role ?? 'USER',
        targetType: 'SYSTEM',
        targetId: campaignId,
        outcome: 'DENIED',
        note: 'Blocked unauthorized ad campaign toggle (ownership mismatch).',
      }),
    };
  }
  const now = Date.now();
  return {
    ...state,
    adCampaigns: state.adCampaigns.map((c) =>
      c.id === campaignId
        ? { ...c, status: c.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE', updatedAt: now }
        : c,
    ),
  };
}

export function requestPayoutData(
  state: TalentStoreData,
  uid: string,
  amountUsd: number,
  method: string,
  idempotencyKey?: string,
): { next: TalentStoreData; error?: string; feeUsd?: number; netUsd?: number } {
  return { next: state, error: 'Financial actions are disabled until trusted server-side ledger and payment verification are enabled.' };

}

export function reversePayoutData(
  state: TalentStoreData,
  actorUid: string,
  targetUid: string,
  txId: string,
  reason: string,
): { next: TalentStoreData; error?: string } {
  return { next: state, error: 'Financial actions are disabled until trusted server-side ledger and payment verification are enabled.' };

}

export function adminAdjustBalanceData(
  state: TalentStoreData,
  actorUid: string,
  targetUid: string,
  deltaUsd: number,
  reason: string,
  idempotencyKey?: string,
): { next: TalentStoreData; error?: string } {
  return { next: state, error: 'Financial actions are disabled until trusted server-side ledger and payment verification are enabled.' };

}

export function activateMonetizationData(
  state: TalentStoreData,
  uid: string,
): TalentStoreData {
  const now = Date.now();
  return {
    ...state,
    profiles: state.profiles.map((p) =>
      p.userId === uid ? { ...p, monetized: true, updatedAt: now } : p,
    ),
  };
}

export function toggleBlockUserData(
  state: TalentStoreData,
  uid: string,
  targetUid: string,
): TalentStoreData {
  const acct = state.privateAccounts[uid];
  if (!acct) return state;
  const blocked = acct.blockedUids.includes(targetUid)
    ? acct.blockedUids.filter((id) => id !== targetUid)
    : [...acct.blockedUids, targetUid].slice(0, 100);
  return {
    ...state,
    privateAccounts: {
      ...state.privateAccounts,
      [uid]: { ...acct, blockedUids: blocked, updatedAt: Date.now() },
    },
  };
}

export function markNotificationReadData(
  state: TalentStoreData,
  uid: string,
  notifId: string,
): TalentStoreData {
  const list = state.notifications[uid] ?? [];
  return {
    ...state,
    notifications: {
      ...state.notifications,
      [uid]: list.map((n) => (n.id === notifId ? { ...n, read: true } : n)),
    },
  };
}

export function submitReportData(
  state: TalentStoreData,
  uid: string,
  targetType: 'POST' | 'USER' | 'LIVE',
  targetId: string,
  reason: string,
): TalentStoreData {
  if (!uid || !state.privateAccounts[uid]) return state;
  const now = Date.now();
  const report: ModerationReport = {
    id: makeId('rep'),
    reporterId: uid,
    targetType,
    targetId,
    reason: reason.trim().slice(0, 300),
    status: 'OPEN',
    createdAt: now,
    updatedAt: now,
  };
  return { ...state, reports: [report, ...state.reports] };
}

export function adminVerifyCreatorData(
  state: TalentStoreData,
  actorUid: string,
  targetUid: string,
  verified: boolean,
): TalentStoreData {
  const actorProfile = state.profiles.find((p) => p.userId === actorUid);
  const actorRole: UserRole = actorProfile?.role ?? 'USER';
  if (actorProfile?.suspended || !hasRoleAtLeast(actorRole, 'GRSEI_ADMIN')) {
    return {
      ...state,
      auditLogs: appendAuditLog(state.auditLogs, {
        action: 'CREATOR_VERIFIED',
        actorUid,
        actorRole,
        targetType: 'USER',
        targetId: anonymizeActorId(targetUid),
        outcome: 'DENIED',
        note: 'Blocked unauthorized creator verification request.',
      }),
    };
  }
  const now = Date.now();
  return {
    ...state,
    profiles: state.profiles.map((p) =>
      p.userId === targetUid
        ? { ...p, verified, updatedAt: now }
        : p,
    ),
    auditLogs: appendAuditLog(state.auditLogs, {
      action: 'CREATOR_VERIFIED',
      actorUid,
      actorRole,
      targetType: 'USER',
      targetId: anonymizeActorId(targetUid),
      outcome: 'ALLOWED',
      note: verified ? 'Creator badge granted.' : 'Creator badge revoked.',
    }),
  };
}

export function adminResolveReportData(
  state: TalentStoreData,
  actorUid: string,
  reportId: string,
): TalentStoreData {
  const actorProfile = state.profiles.find((p) => p.userId === actorUid);
  const actorRole: UserRole = actorProfile?.role ?? 'USER';
  if (actorProfile?.suspended || !canModerate(actorRole)) {
    return {
      ...state,
      auditLogs: appendAuditLog(state.auditLogs, {
        action: 'REPORT_RESOLVED',
        actorUid,
        actorRole,
        targetType: 'REPORT',
        targetId: reportId,
        outcome: 'DENIED',
        note: 'Blocked unauthorized moderation report resolution.',
      }),
    };
  }
  const now = Date.now();
  return {
    ...state,
    reports: state.reports.map((r) =>
      r.id === reportId ? { ...r, status: 'RESOLVED', updatedAt: now } : r,
    ),
    auditLogs: appendAuditLog(state.auditLogs, {
      action: 'REPORT_RESOLVED',
      actorUid,
      actorRole,
      targetType: 'REPORT',
      targetId: reportId,
      outcome: 'ALLOWED',
      note: 'Moderation report marked resolved.',
    }),
  };
}
