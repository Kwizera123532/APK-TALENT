import type {
  AdCampaign,
  AppNotification,
  ModerationReport,
  WalletTransaction,
} from '../types/talent';
import type { TalentStoreData } from './store';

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
  },
): { next: TalentStoreData; error?: string } {
  const acct = state.privateAccounts[uid];
  if (!acct) return { next: state, error: 'Account not found' };
  if (params.amountUsd < 1 || params.amountUsd > 10000) {
    return { next: state, error: 'Amount must be between $1 and $10,000' };
  }
  const now = Date.now();
  const nextAcct = {
    ...acct,
    cardLast4: params.cardLast4.slice(-4),
    cardBrand: params.cardBrand.slice(0, 30),
    adCreditUsd: params.allocateToAds
      ? Number((acct.adCreditUsd + params.amountUsd).toFixed(2))
      : acct.adCreditUsd,
    walletBalanceUsd: params.allocateToAds
      ? acct.walletBalanceUsd
      : Number((acct.walletBalanceUsd + params.amountUsd).toFixed(2)),
    updatedAt: now,
  };
  const tx: WalletTransaction = {
    id: makeId('tx'),
    userId: uid,
    type: 'DEPOSIT',
    amountUsd: params.amountUsd,
    description: params.allocateToAds
      ? `Ad Credit Card Deposit (${params.cardBrand} •••• ${params.cardLast4})`
      : `Wallet Card Deposit (${params.cardBrand} •••• ${params.cardLast4})`,
    referenceLast4: params.cardLast4.slice(-4),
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
    body: `$${params.amountUsd.toFixed(2)} added via ${params.cardBrand} •••• ${params.cardLast4}.`,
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
  },
): { next: TalentStoreData; error?: string } {
  const acct = state.privateAccounts[uid];
  if (!acct) return { next: state, error: 'Account not found' };
  if (params.dailyBudgetUsd < 1 || params.dailyBudgetUsd > 50000) {
    return { next: state, error: 'Invalid daily budget' };
  }
  if (acct.adCreditUsd < params.dailyBudgetUsd) {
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
    dailyBudgetUsd: params.dailyBudgetUsd,
    status: 'ACTIVE',
    impressions: 120,
    clicks: 9,
    createdAt: now,
    updatedAt: now,
  };
  const nextAcct = {
    ...acct,
    adCreditUsd: Number((acct.adCreditUsd - params.dailyBudgetUsd).toFixed(2)),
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
    amountUsd: params.dailyBudgetUsd,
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
    },
  };
}

export function toggleCampaignData(
  state: TalentStoreData,
  campaignId: string,
): TalentStoreData {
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
): { next: TalentStoreData; error?: string } {
  const acct = state.privateAccounts[uid];
  if (!acct || amountUsd <= 0 || amountUsd > acct.totalEarningsUsd) {
    return { next: state, error: 'Insufficient creator earnings' };
  }
  const now = Date.now();
  const nextAcct = {
    ...acct,
    totalEarningsUsd: Number((acct.totalEarningsUsd - amountUsd).toFixed(2)),
    payoutMethod: method.slice(0, 60),
    updatedAt: now,
  };
  const tx: WalletTransaction = {
    id: makeId('tx'),
    userId: uid,
    type: 'PAYOUT',
    amountUsd,
    description: `Creator Payout via ${method}`,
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
    body: `$${amountUsd.toFixed(2)} payout via ${method} is processing.`,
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
): TalentStoreData {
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
  targetUid: string,
  verified: boolean,
): TalentStoreData {
  const now = Date.now();
  return {
    ...state,
    profiles: state.profiles.map((p) =>
      p.userId === targetUid
        ? { ...p, verified, monetized: true, updatedAt: now }
        : p,
    ),
  };
}

export function adminResolveReportData(
  state: TalentStoreData,
  reportId: string,
): TalentStoreData {
  const now = Date.now();
  return {
    ...state,
    reports: state.reports.map((r) =>
      r.id === reportId ? { ...r, status: 'RESOLVED', updatedAt: now } : r,
    ),
  };
}
