import {
  PLATFORM_FEE_RATE,
  type AdCampaign,
  type AppNotification,
  type ModerationReport,
  type ReportCategory,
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
  const profile = state.profiles.find((p) => p.userId === uid);
  if (profile?.suspended) return { next: state, error: 'Suspended accounts cannot deposit funds' };
  const acct = state.privateAccounts[uid];
  if (!acct) return { next: state, error: 'Account not found' };
  if (!isValidAmountUsd(params.amountUsd, 1, 10000)) {
    return { next: state, error: 'Amount must be a valid value between $1.00 and $10,000.00' };
  }
  if (params.idempotencyKey && state.processedIdempotencyKeys.includes(params.idempotencyKey)) {
    return { next: state, error: 'Duplicate deposit request ignored' };
  }
  const cleanRef = params.paymentReference?.trim() || null;
  if (cleanRef && state.processedPaymentReferences.includes(cleanRef)) {
    return { next: state, error: 'Payment reference has already been credited' };
  }
  const last4 = params.cardLast4.replace(/\D/g, '').slice(-4);
  if (last4.length !== 4) {
    return { next: state, error: 'Invalid card reference' };
  }
  const now = Date.now();
  const amountCents = Math.round(params.amountUsd * 100);
  const nextAcct = {
    ...acct,
    cardLast4: last4,
    cardBrand: params.cardBrand.slice(0, 30),
    adCreditUsd: params.allocateToAds
      ? Number(((Math.round(acct.adCreditUsd * 100) + amountCents) / 100).toFixed(2))
      : acct.adCreditUsd,
    walletBalanceUsd: params.allocateToAds
      ? acct.walletBalanceUsd
      : Number(((Math.round(acct.walletBalanceUsd * 100) + amountCents) / 100).toFixed(2)),
    updatedAt: now,
  };
  const tx: WalletTransaction = {
    id: makeId('tx'),
    userId: uid,
    type: 'DEPOSIT',
    amountUsd: amountCents / 100,
    idempotencyKey: params.idempotencyKey ?? null,
    paymentReference: cleanRef,
    description: params.allocateToAds
      ? `Ad Credit Card Deposit (${params.cardBrand} •••• ${last4})`
      : `Wallet Card Deposit (${params.cardBrand} •••• ${last4})`,
    referenceLast4: last4,
    status: 'COMPLETED',
    createdAt: now,
  };
  const notif: AppNotification = {
    id: makeId('ntf'),
    recipientId: uid,
    senderId: uid,
    senderName: 'Talent Unbound Pay',
    type: 'AD',
    title: 'Card Deposit Confirmed',
    body: `$${(amountCents / 100).toFixed(2)} added via ${params.cardBrand} •••• ${last4}.`,
    targetId: null,
    read: false,
    createdAt: now,
  };
  return {
    next: {
      ...state,
      privateAccounts: { ...state.privateAccounts, [uid]: nextAcct },
      transactions: {
        ...state.transactions,
        [uid]: [tx, ...(state.transactions[uid] ?? [])],
      },
      notifications: {
        ...state.notifications,
        [uid]: [notif, ...(state.notifications[uid] ?? [])],
      },
      processedIdempotencyKeys: params.idempotencyKey
        ? [params.idempotencyKey, ...state.processedIdempotencyKeys].slice(0, 500)
        : state.processedIdempotencyKeys,
      processedPaymentReferences: cleanRef
        ? [cleanRef, ...state.processedPaymentReferences].slice(0, 500)
        : state.processedPaymentReferences,
    },
  };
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
  const profile = state.profiles.find((p) => p.userId === uid);
  if (profile?.suspended) {
    return { next: state, error: 'Suspended accounts cannot request payouts' };
  }
  const acct = state.privateAccounts[uid];
  if (!acct) {
    return { next: state, error: 'Account not found' };
  }
  if (!isValidAmountUsd(amountUsd, 1, 50000)) {
    return { next: state, error: 'Invalid payout amount (minimum $1.00)' };
  }
  if (idempotencyKey && state.processedIdempotencyKeys.includes(idempotencyKey)) {
    return { next: state, error: 'Duplicate payout request ignored' };
  }
  const availableCents = Math.round(acct.totalEarningsUsd * 100);
  const requestCents = Math.round(amountUsd * 100);
  if (requestCents > availableCents) {
    return { next: state, error: 'Insufficient creator earnings' };
  }
  const cleanMethod = method.trim().slice(0, 60);
  if (!cleanMethod) {
    return { next: state, error: 'Payout destination required' };
  }
  const split = calculateFinancialSplit(amountUsd, PLATFORM_FEE_RATE);
  const now = Date.now();
  const nextAcct = {
    ...acct,
    totalEarningsUsd: Number(((availableCents - requestCents) / 100).toFixed(2)),
    payoutMethod: cleanMethod,
    updatedAt: now,
  };
  const tx: WalletTransaction = {
    id: makeId('tx'),
    userId: uid,
    type: 'PAYOUT',
    amountUsd: split.grossUsd,
    platformFeeUsd: split.platformFeeUsd,
    netAmountUsd: split.netAmountUsd,
    idempotencyKey: idempotencyKey ?? null,
    description: `Creator Payout via ${cleanMethod} (net $${split.netAmountUsd.toFixed(2)} after 15% fee $${split.platformFeeUsd.toFixed(2)})`,
    referenceLast4: null,
    status: 'PENDING',
    createdAt: now,
  };
  const notif: AppNotification = {
    id: makeId('ntf'),
    recipientId: uid,
    senderId: uid,
    senderName: 'Talent Unbound Payouts',
    type: 'PAYOUT',
    title: 'Payout Requested',
    body: `$${split.netAmountUsd.toFixed(2)} net payout via ${cleanMethod} (gross $${split.grossUsd.toFixed(2)}, 15% fee $${split.platformFeeUsd.toFixed(2)}).`,
    targetId: null,
    read: false,
    createdAt: now,
  };
  return {
    feeUsd: split.platformFeeUsd,
    netUsd: split.netAmountUsd,
    next: {
      ...state,
      privateAccounts: { ...state.privateAccounts, [uid]: nextAcct },
      transactions: {
        ...state.transactions,
        [uid]: [tx, ...(state.transactions[uid] ?? [])],
      },
      notifications: {
        ...state.notifications,
        [uid]: [notif, ...(state.notifications[uid] ?? [])],
      },
      processedIdempotencyKeys: idempotencyKey
        ? [idempotencyKey, ...state.processedIdempotencyKeys].slice(0, 500)
        : state.processedIdempotencyKeys,
    },
  };
}

export function reversePayoutData(
  state: TalentStoreData,
  actorUid: string,
  targetUid: string,
  txId: string,
  reason: string,
): { next: TalentStoreData; error?: string } {
  const actorRole: UserRole =
    state.profiles.find((p) => p.userId === actorUid)?.role ?? 'USER';
  const actorProfile = state.profiles.find((p) => p.userId === actorUid);
  if (actorProfile?.suspended || !hasRoleAtLeast(actorRole, 'GRSEI_ADMIN')) {
    return {
      next: {
        ...state,
        auditLogs: appendAuditLog(state.auditLogs, {
          action: 'ROLE_CHANGED',
          actorUid,
          actorRole,
          targetType: 'SYSTEM',
          targetId: txId,
          outcome: 'DENIED',
          note: 'Unauthorized payout reversal attempt blocked.',
        }),
      },
      error: 'Admin role required to reverse payouts',
    };
  }
  const userTxs = state.transactions[targetUid] ?? [];
  const orig = userTxs.find((t) => t.id === txId);
  if (!orig || orig.type !== 'PAYOUT' || orig.status === 'REVERSED' || orig.status === 'FAILED') {
    return { next: state, error: 'Transaction not eligible for reversal' };
  }
  const acct = state.privateAccounts[targetUid];
  if (!acct) return { next: state, error: 'Target account not found' };
  const now = Date.now();
  const refundCents = Math.round(orig.amountUsd * 100);
  const nextAcct = {
    ...acct,
    totalEarningsUsd: Number(((Math.round(acct.totalEarningsUsd * 100) + refundCents) / 100).toFixed(2)),
    updatedAt: now,
  };
  const reversalTx: WalletTransaction = {
    id: makeId('tx'),
    userId: targetUid,
    type: 'PAYOUT_REVERSAL',
    amountUsd: orig.amountUsd,
    description: `Payout Reversed (${txId}): ${reason.trim().slice(0, 100)}`,
    referenceLast4: null,
    status: 'COMPLETED',
    createdAt: now,
  };
  return {
    next: {
      ...state,
      privateAccounts: { ...state.privateAccounts, [targetUid]: nextAcct },
      transactions: {
        ...state.transactions,
        [targetUid]: [
          reversalTx,
          ...userTxs.map((t) => (t.id === txId ? { ...t, status: 'REVERSED' as const } : t)),
        ],
      },
      auditLogs: appendAuditLog(state.auditLogs, {
        action: 'REPORT_RESOLVED',
        actorUid,
        actorRole,
        targetType: 'USER',
        targetId: anonymizeActorId(targetUid),
        outcome: 'ALLOWED',
        note: `Reversed payout ${txId} ($${orig.amountUsd.toFixed(2)}): ${reason.slice(0, 80)}`,
      }),
    },
  };
}

export function adminAdjustBalanceData(
  state: TalentStoreData,
  actorUid: string,
  targetUid: string,
  deltaUsd: number,
  reason: string,
  idempotencyKey?: string,
): { next: TalentStoreData; error?: string } {
  const actorProfile = state.profiles.find((p) => p.userId === actorUid);
  const actorRole: UserRole = actorProfile?.role ?? 'USER';
  if (actorProfile?.suspended || !hasRoleAtLeast(actorRole, 'GRSEI_ADMIN')) {
    return {
      next: {
        ...state,
        auditLogs: appendAuditLog(state.auditLogs, {
          action: 'ROLE_CHANGED',
          actorUid,
          actorRole,
          targetType: 'USER',
          targetId: anonymizeActorId(targetUid),
          outcome: 'DENIED',
          note: 'Blocked unauthorized admin balance adjustment.',
        }),
      },
      error: 'Platform Admin privilege required',
    };
  }
  if (typeof deltaUsd !== 'number' || !Number.isFinite(deltaUsd) || deltaUsd === 0 || Math.abs(deltaUsd) > 10000) {
    return { next: state, error: 'Invalid adjustment amount' };
  }
  if (idempotencyKey && state.processedIdempotencyKeys.includes(idempotencyKey)) {
    return { next: state, error: 'Duplicate adjustment ignored' };
  }
  const acct = state.privateAccounts[targetUid];
  if (!acct) return { next: state, error: 'Target account not found' };
  const nextCents = Math.round(acct.walletBalanceUsd * 100) + Math.round(deltaUsd * 100);
  if (nextCents < 0) return { next: state, error: 'Adjustment would produce negative balance' };
  const now = Date.now();
  const tx: WalletTransaction = {
    id: makeId('tx'),
    userId: targetUid,
    type: 'ADMIN_ADJUSTMENT',
    amountUsd: Math.abs(deltaUsd),
    idempotencyKey: idempotencyKey ?? null,
    description: `Admin adjustment (${deltaUsd >= 0 ? '+' : '-'}$${Math.abs(deltaUsd).toFixed(2)}): ${reason.slice(0, 80)}`,
    referenceLast4: null,
    status: 'COMPLETED',
    createdAt: now,
  };
  return {
    next: {
      ...state,
      privateAccounts: {
        ...state.privateAccounts,
        [targetUid]: { ...acct, walletBalanceUsd: nextCents / 100, updatedAt: now },
      },
      transactions: {
        ...state.transactions,
        [targetUid]: [tx, ...(state.transactions[targetUid] ?? [])],
      },
      auditLogs: appendAuditLog(state.auditLogs, {
        action: 'REPORT_RESOLVED',
        actorUid,
        actorRole,
        targetType: 'USER',
        targetId: anonymizeActorId(targetUid),
        outcome: 'ALLOWED',
        note: `Balance adjusted by ${deltaUsd.toFixed(2)} USD: ${reason.slice(0, 80)}`,
      }),
      processedIdempotencyKeys: idempotencyKey
        ? [idempotencyKey, ...state.processedIdempotencyKeys].slice(0, 500)
        : state.processedIdempotencyKeys,
    },
  };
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
  category: ReportCategory = 'OTHER',
  evidenceRefs?: string[],
): TalentStoreData {
  if (!uid || !state.privateAccounts[uid]) return state;
  const now = Date.now();
  const report: ModerationReport = {
    id: makeId('rep'),
    reporterId: uid,
    targetType,
    targetId,
    category,
    reason: reason.trim().slice(0, 300),
    status: 'OPEN',
    assignedModeratorId: null,
    resolutionNotes: null,
    evidenceRefs: (evidenceRefs ?? []).slice(0, 5),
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
  options?: { status?: 'RESOLVED' | 'DISMISSED'; resolutionNotes?: string },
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
  const nextStatus = options?.status ?? 'RESOLVED';
  const cleanNotes = options?.resolutionNotes?.trim().slice(0, 300) || null;
  const now = Date.now();
  return {
    ...state,
    reports: state.reports.map((r) =>
      r.id === reportId
        ? {
            ...r,
            status: nextStatus,
            assignedModeratorId: actorUid,
            resolutionNotes: cleanNotes ?? r.resolutionNotes ?? null,
            updatedAt: now,
          }
        : r,
    ),
    auditLogs: appendAuditLog(state.auditLogs, {
      action: 'REPORT_RESOLVED',
      actorUid,
      actorRole,
      targetType: 'REPORT',
      targetId: reportId,
      outcome: 'ALLOWED',
      note: `Moderation report marked ${nextStatus}${cleanNotes ? `: ${cleanNotes.slice(0, 100)}` : '.'}`,
    }),
  };
}
