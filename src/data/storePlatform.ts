import type { UserRole } from '../types/talent';
import {
  DEFAULT_PLATFORM_CONFIG,
  MINIMUM_ADULT_AGE,
  PREMIUM_MONTHLY_PRICE_USD,
  calculateAgeYears,
  canTransitionBankPayoutStatus,
  classifyQualifiedView,
  computeBankWithdrawalBreakdown,
  createQualificationPeriod,
  evaluateCreatorWithdrawalEligibility,
  evaluatePartnerEligibility,
  isAuthorizedSupportAgent,
  isEligibleForFinancialFeatures,
  rolloverQualificationPeriod,
  type AgeIdentityVerification,
  type AiSupportMessage,
  type AppealRecord,
  type AuthorizedSupportAgentName,
  type BankPayoutRequest,
  type BankPayoutStatus,
  type CoinLedgerEntry,
  type HumanSupportAssignment,
  type HumanSupportMessage,
  type HumanSupportTicket,
  type IdentityVerificationStatus,
  type PartnerApplication,
  type PartnerApplicationStatus,
  type PlatformConfiguration,
  type PremiumSubscription,
  type QualifiedViewEvent,
  type VerificationApplication,
  type VerificationApplicationStatus,
} from '../utils/monetizationUtils';
import { anonymizeActorId, canManageRoles, canModerate } from '../utils/securityPolicy';
import { appendAuditLog } from './storeSecurity';
import type { TalentStoreData } from './store';

function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${rand}`;
}

function getActorRole(state: TalentStoreData, uid: string): UserRole {
  return state.profiles.find((p) => p.userId === uid)?.role ?? 'USER';
}

// 1. Private 18+ Age & Identity Verification
export function submitAgeIdentityData(
  state: TalentStoreData,
  uid: string,
  params: { birthDate: string; documentCountry: string },
): { next: TalentStoreData; error?: string } {
  if (!uid || !state.privateAccounts[uid]) {
    return { next: state, error: 'Sign in required.' };
  }
  const age = calculateAgeYears(params.birthDate.trim());
  if (age === null) {
    return { next: state, error: 'Enter a valid birth date (YYYY-MM-DD).' };
  }
  if (age < MINIMUM_ADULT_AGE) {
    return { next: state, error: 'Creators must be at least 18 years old to unlock financial or Partner features.' };
  }
  const record: AgeIdentityVerification = {
    userId: uid,
    birthDate: params.birthDate.trim(),
    isAdultDeclared: true,
    calculatedAge: age,
    identityStatus: 'PENDING',
    documentCountry: params.documentCountry.trim().toUpperCase().slice(0, 2) || 'ZZ',
    providerName: null,
    providerReference: null,
    rejectionReason: null,
    updatedAt: Date.now(),
  };
  return {
    next: {
      ...state,
      ageVerifications: { ...(state.ageVerifications ?? {}), [uid]: record },
      birthDateByUid: { ...state.birthDateByUid, [uid]: record.birthDate ?? '' },
    },
  };
}

export function adminReviewIdentityData(
  state: TalentStoreData,
  actorUid: string,
  targetUid: string,
  decision: Extract<IdentityVerificationStatus, 'VERIFIED' | 'REJECTED' | 'SUSPENDED'>,
  reason: string,
): { next: TalentStoreData; ok: boolean; error?: string } {
  const actorRole = getActorRole(state, actorUid);
  if (actorRole !== 'SUPER_ADMIN' && actorRole !== 'GRSEI_ADMIN') {
    return { next: state, ok: false, error: 'Admin privileges required.' };
  }
  const existing = state.ageVerifications?.[targetUid];
  if (!existing) return { next: state, ok: false, error: 'Identity verification submission not found.' };

  const updated: AgeIdentityVerification = {
    ...existing,
    identityStatus: decision,
    rejectionReason: decision === 'VERIFIED' ? null : reason.trim().slice(0, 300) || 'Rejected by admin',
    updatedAt: Date.now(),
  };

  return {
    ok: true,
    next: {
      ...state,
      ageVerifications: { ...(state.ageVerifications ?? {}), [targetUid]: updated },
      profiles: state.profiles.map((p) =>
        p.userId === targetUid ? { ...p, isAdultVerified: decision === 'VERIFIED' } : p,
      ),
      auditLogs: appendAuditLog(state.auditLogs, {
        action: 'IDENTITY_REVIEWED',
        actorUid,
        actorRole,
        targetType: 'VERIFICATION',
        targetId: anonymizeActorId(targetUid),
        outcome: 'ALLOWED',
        note: `Identity verification set to ${decision}: ${reason.trim().slice(0, 120)}`,
      }),
    },
  };
}

// 2. Creator Partner Program (10K followers + 200K qualified views / 3-month period)
export function ensureQualificationPeriodData(
  state: TalentStoreData,
  uid: string,
  nowMs = Date.now(),
): { next: TalentStoreData; didReset: boolean } {
  const profile = state.profiles.find((p) => p.userId === uid);
  const followers = profile?.followersCount ?? 0;
  const existing = state.qualificationPeriods?.[uid];
  if (!existing) {
    const created = createQualificationPeriod(uid, followers, nowMs);
    return {
      didReset: false,
      next: {
        ...state,
        qualificationPeriods: { ...(state.qualificationPeriods ?? {}), [uid]: created },
      },
    };
  }
  const { active, archived, didReset } = rolloverQualificationPeriod(existing, followers, nowMs);
  return {
    didReset,
    next: {
      ...state,
      qualificationPeriods: { ...(state.qualificationPeriods ?? {}), [uid]: active },
      qualificationHistory: archived
        ? [archived, ...(state.qualificationHistory ?? [])].slice(0, 50)
        : (state.qualificationHistory ?? []),
    },
  };
}

export function applyPartnerProgramData(
  state: TalentStoreData,
  uid: string,
  nowMs = Date.now(),
): { next: TalentStoreData; error?: string } {
  const profile = state.profiles.find((p) => p.userId === uid);
  const acct = state.privateAccounts[uid];
  if (!profile || !acct) return { next: state, error: 'Sign in required.' };

  const rolled = ensureQualificationPeriodData(state, uid, nowMs).next;
  const period = rolled.qualificationPeriods?.[uid];
  if (!period) return { next: state, error: 'Qualification period missing.' };

  const eligibility = evaluatePartnerEligibility({
    followersCount: profile.followersCount,
    period,
    verification: rolled.ageVerifications?.[uid],
    suspended: Boolean(profile.suspended),
    paymentAccountVerified: Boolean(acct.payoutMethod),
  });
  if (!eligibility.eligible) {
    return { next: rolled, error: eligibility.unmetRequirements[0] };
  }

  const app: PartnerApplication = {
    id: makeId('prtn'),
    userId: uid,
    creatorName: profile.displayName,
    creatorHandle: profile.handle,
    qualificationPeriodId: period.id,
    followersAtApply: profile.followersCount,
    qualifiedViewsAtApply: period.periodQualifiedViews,
    identityVerified: true,
    paymentAccountVerified: true,
    status: 'PENDING',
    decisionReason: null,
    reviewedBy: null,
    reviewedAt: null,
    createdAt: nowMs,
  };

  return {
    next: {
      ...rolled,
      partnerApplications: [app, ...(rolled.partnerApplications ?? [])],
    },
  };
}

export function adminReviewPartnerApplicationData(
  state: TalentStoreData,
  actorUid: string,
  applicationId: string,
  decision: Extract<PartnerApplicationStatus, 'APPROVED' | 'REJECTED' | 'INFO_REQUESTED' | 'SUSPENDED'>,
  reason: string,
): { next: TalentStoreData; ok: boolean; error?: string } {
  const actorRole = getActorRole(state, actorUid);
  if (actorRole !== 'SUPER_ADMIN' && actorRole !== 'GRSEI_ADMIN') {
    return { next: state, ok: false, error: 'Admin privileges required.' };
  }
  const apps = state.partnerApplications ?? [];
  const target = apps.find((a) => a.id === applicationId);
  if (!target) return { next: state, ok: false, error: 'Partner application not found.' };

  const now = Date.now();
  return {
    ok: true,
    next: {
      ...state,
      partnerApplications: apps.map((a) =>
        a.id === applicationId
          ? {
              ...a,
              status: decision,
              decisionReason: reason.trim().slice(0, 300) || null,
              reviewedBy: actorUid,
              reviewedAt: now,
            }
          : a,
      ),
      profiles: state.profiles.map((p) =>
        p.userId === target.userId
          ? { ...p, monetized: decision === 'APPROVED' }
          : p,
      ),
      auditLogs: appendAuditLog(state.auditLogs, {
        action: 'PARTNER_REVIEWED',
        actorUid,
        actorRole,
        targetType: 'PARTNER',
        targetId: applicationId,
        outcome: 'ALLOWED',
        note: `Partner application ${decision}: ${reason.trim().slice(0, 140)}`,
      }),
    },
  };
}

// 3. Qualified View Tracking (zero fabricated revenue)
export function recordQualifiedViewData(
  state: TalentStoreData,
  params: {
    postId: string;
    creatorId: string;
    viewerHash: string;
    viewerCountry: string;
    watchDurationMs: number;
    isBotUserAgent?: boolean;
    nowMs?: number;
  },
): { next: TalentStoreData; event: QualifiedViewEvent } {
  const now = params.nowMs ?? Date.now();
  const dayKey = new Date(now).toISOString().slice(0, 10);
  const dedupKey = `${params.postId}:${params.viewerHash}:${dayKey}`;
  const existingEvents = state.qualifiedViewEvents ?? [];
  const isDuplicateInDay = existingEvents.some((e) => e.dedupKey === dedupKey);

  const classified = classifyQualifiedView({
    watchDurationMs: params.watchDurationMs,
    isBotUserAgent: Boolean(params.isBotUserAgent),
    isDuplicateInDay,
  });

  const event: QualifiedViewEvent = {
    id: makeId('qvw'),
    postId: params.postId,
    creatorId: params.creatorId,
    viewerHash: params.viewerHash,
    viewerCountry: (params.viewerCountry || 'ZZ').toUpperCase().slice(0, 2),
    watchDurationMs: Math.max(0, Math.floor(params.watchDurationMs)),
    dedupKey,
    classification: classified.classification,
    adImpression: false,
    monetizedAdImpression: false,
    fraudScore: classified.fraudScore,
    estimatedRevenueUsd: 0, // NEVER fabricate revenue without ad-network verification
    createdAt: now,
  };

  let next = ensureQualificationPeriodData(state, params.creatorId, now).next;
  if (classified.countsForPartner) {
    const period = next.qualificationPeriods?.[params.creatorId];
    if (period) {
      next = {
        ...next,
        qualificationPeriods: {
          ...(next.qualificationPeriods ?? {}),
          [params.creatorId]: {
            ...period,
            periodQualifiedViews: period.periodQualifiedViews + 1,
          },
        },
      };
    }
  }

  return {
    event,
    next: {
      ...next,
      qualifiedViewEvents: [event, ...existingEvents].slice(0, 500),
    },
  };
}

// 4. Premium Membership ($15.00/mo — never auto-grants Verified Badge!)
export function requestPremiumSubscriptionData(
  state: TalentStoreData,
  uid: string,
  termsAccepted: boolean,
): { next: TalentStoreData; error?: string } {
  if (!uid || !state.privateAccounts[uid]) {
    return { next: state, error: 'Sign in required.' };
  }
  if (!termsAccepted) {
    return { next: state, error: 'You must accept the $15.00/month recurring billing and cancellation terms.' };
  }
  const liveEnabled = Boolean(state.platformConfig?.livePaymentsEnabled);
  if (!liveEnabled) {
    return {
      next: state,
      error: 'Live Premium billing is awaiting payment-provider configuration. No card was charged.',
    };
  }
  const now = Date.now();
  const sub: PremiumSubscription = {
    id: makeId('prem'),
    userId: uid,
    planCode: 'tu_premium_monthly',
    priceUsd: PREMIUM_MONTHLY_PRICE_USD,
    billingInterval: 'monthly',
    status: 'PENDING_PAYMENT',
    autoRenew: true,
    cancelAtPeriodEnd: false,
    termsDisclosedAt: now,
    currentPeriodStart: null,
    currentPeriodEnd: null,
    providerReference: null,
  };
  // CRITICAL: Premium subscription does NOT touch profile.verified!
  return {
    next: {
      ...state,
      premiumSubscriptions: { ...(state.premiumSubscriptions ?? {}), [uid]: sub },
    },
  };
}

// 5. Separate Verified Badge Application
export function submitVerificationApplicationData(
  state: TalentStoreData,
  uid: string,
  params: { category: string; legalName: string; notabilitySummary: string; documentRef: string },
): { next: TalentStoreData; error?: string } {
  const profile = state.profiles.find((p) => p.userId === uid);
  if (!profile) return { next: state, error: 'Sign in required.' };
  if (!params.legalName.trim() || !params.notabilitySummary.trim()) {
    return { next: state, error: 'Legal name and notability summary are required.' };
  }
  const app: VerificationApplication = {
    id: makeId('ver'),
    userId: uid,
    creatorName: profile.displayName,
    creatorHandle: profile.handle,
    category: params.category.trim().slice(0, 40) || 'Creator',
    legalName: params.legalName.trim().slice(0, 120),
    notabilitySummary: params.notabilitySummary.trim().slice(0, 600),
    documentRefs: params.documentRef.trim() ? [params.documentRef.trim().slice(0, 200)] : [],
    status: 'PENDING',
    decisionReason: null,
    reviewedBy: null,
    reviewedAt: null,
    createdAt: Date.now(),
  };
  return {
    next: {
      ...state,
      verificationApplications: [app, ...(state.verificationApplications ?? [])],
    },
  };
}

export function adminReviewVerificationData(
  state: TalentStoreData,
  actorUid: string,
  applicationId: string,
  decision: Extract<VerificationApplicationStatus, 'APPROVED' | 'REJECTED' | 'DOCS_REQUESTED' | 'REVOKED'>,
  reason: string,
): { next: TalentStoreData; ok: boolean; error?: string } {
  const actorRole = getActorRole(state, actorUid);
  if (actorRole !== 'SUPER_ADMIN' && actorRole !== 'GRSEI_ADMIN') {
    return { next: state, ok: false, error: 'Admin privileges required.' };
  }
  const list = state.verificationApplications ?? [];
  const target = list.find((v) => v.id === applicationId);
  if (!target) return { next: state, ok: false, error: 'Verification application not found.' };

  return {
    ok: true,
    next: {
      ...state,
      verificationApplications: list.map((v) =>
        v.id === applicationId
          ? {
              ...v,
              status: decision,
              decisionReason: reason.trim().slice(0, 300) || null,
              reviewedBy: actorUid,
              reviewedAt: Date.now(),
            }
          : v,
      ),
      profiles: state.profiles.map((p) =>
        p.userId === target.userId ? { ...p, verified: decision === 'APPROVED' } : p,
      ),
      auditLogs: appendAuditLog(state.auditLogs, {
        action: 'VERIFICATION_REVIEWED',
        actorUid,
        actorRole,
        targetType: 'VERIFICATION',
        targetId: applicationId,
        outcome: 'ALLOWED',
        note: `Verification badge ${decision}: ${reason.trim().slice(0, 140)}`,
      }),
    },
  };
}

// 6. Double-Entry Coin Ledger (purchase gated off when live payments disabled)
export function appendCoinLedgerEntryData(
  state: TalentStoreData,
  params: {
    userId: string;
    coinsDelta: number;
    usdEquivalent: number;
    reason: string;
    idempotencyKey?: string;
    providerReference?: string | null;
  },
): { next: TalentStoreData; error?: string } {
  if (!params.coinsDelta || !Number.isInteger(params.coinsDelta)) {
    return { next: state, error: 'Coins delta must be a non-zero integer.' };
  }
  const existingLedger = state.coinLedger ?? [];
  if (params.idempotencyKey && existingLedger.some((e) => e.idempotencyKey === params.idempotencyKey)) {
    return { next: state, error: 'Duplicate coin ledger entry ignored.' };
  }
  const currentWallet = state.coinWallets?.[params.userId] ?? {
    userId: params.userId,
    coinsBalance: 0,
    lifetimePurchased: 0,
    lifetimeSpent: 0,
    lifetimeEarned: 0,
    updatedAt: Date.now(),
  };
  const nextBalance = currentWallet.coinsBalance + params.coinsDelta;
  if (nextBalance < 0) {
    return { next: state, error: 'Insufficient coin balance.' };
  }
  const entry: CoinLedgerEntry = {
    id: makeId('cled'),
    userId: params.userId,
    journalId: makeId('jrn'),
    entryType: params.coinsDelta > 0 ? 'CREDIT' : 'DEBIT',
    coinsDelta: params.coinsDelta,
    usdEquivalent: Number(Math.abs(params.usdEquivalent).toFixed(4)),
    reason: params.reason.slice(0, 200),
    idempotencyKey: params.idempotencyKey ?? null,
    providerReference: params.providerReference ?? null,
    createdAt: Date.now(),
  };

  return {
    next: {
      ...state,
      coinWallets: {
        ...(state.coinWallets ?? {}),
        [params.userId]: {
          ...currentWallet,
          coinsBalance: nextBalance,
          lifetimePurchased:
            params.coinsDelta > 0 && entry.providerReference
              ? currentWallet.lifetimePurchased + params.coinsDelta
              : currentWallet.lifetimePurchased,
          lifetimeSpent:
            params.coinsDelta < 0
              ? currentWallet.lifetimeSpent + Math.abs(params.coinsDelta)
              : currentWallet.lifetimeSpent,
          updatedAt: Date.now(),
        },
      },
      coinLedger: [entry, ...existingLedger],
    },
  };
}

// 7. International Bank Withdrawal Requests (15% platform fee disclosed separately from provider fee; 3–7 business days)
export function requestBankWithdrawalData(
  state: TalentStoreData,
  uid: string,
  params: {
    grossAmountUsd: number;
    providerFeeUsd?: number;
    currency: string;
    beneficiaryName: string;
    bankName: string;
    bankCountry: string;
    accountNumber: string;
    swiftBic?: string;
    idempotencyKey: string;
  },
): { next: TalentStoreData; request?: BankPayoutRequest; error?: string } {
  const profile = state.profiles.find((p) => p.userId === uid);
  const acct = state.privateAccounts[uid];
  if (!profile || !acct) return { next: state, error: 'Sign in required.' };

  if (profile.suspended) {
    return { next: state, error: 'Suspended accounts cannot request withdrawals.' };
  }
  const fin = isEligibleForFinancialFeatures(state.ageVerifications?.[uid]);
  if (!fin.eligible) {
    return { next: state, error: fin.reasons.join(' ') };
  }
  if (!state.platformConfig?.livePayoutsEnabled) {
    return {
      next: state,
      error: 'Live bank withdrawals are awaiting payout-provider configuration. No funds were moved.',
    };
  }
  const cleanAcct = params.accountNumber.replace(/\s+/g, '');
  if (cleanAcct.length < 4) {
    return { next: state, error: 'Enter a valid bank account or IBAN.' };
  }
  if (!params.beneficiaryName.trim() || !params.bankName.trim()) {
    return { next: state, error: 'Beneficiary name and bank name are required.' };
  }
  const existing = state.bankWithdrawals ?? [];
  if (existing.some((w) => w.idempotencyKey === params.idempotencyKey)) {
    return { next: state, error: 'Duplicate withdrawal request ignored.' };
  }

  const breakdown = computeBankWithdrawalBreakdown(params.grossAmountUsd, params.providerFeeUsd ?? 0);
  const now = Date.now();
  const policyCheck = evaluateCreatorWithdrawalEligibility({
    grossAmountUsd: breakdown.grossAmountUsd,
    availableCreatorEarningsUsd: acct.walletBalanceUsd,
    existingWithdrawals: existing.filter((w) => w.userId === uid),
    nowMs: now,
  });
  if (!policyCheck.eligible) {
    return { next: state, error: policyCheck.reason ?? 'Withdrawal does not meet payout policy.' };
  }
  const req: BankPayoutRequest = {
    id: makeId('wd'),
    userId: uid,
    creatorName: profile.displayName,
    ...breakdown,
    currency: (params.currency || 'USD').toUpperCase().slice(0, 3),
    beneficiaryName: params.beneficiaryName.trim().slice(0, 120),
    bankName: params.bankName.trim().slice(0, 120),
    bankCountry: (params.bankCountry || 'US').toUpperCase().slice(0, 2),
    accountLast4: cleanAcct.slice(-4),
    swiftBicMasked: params.swiftBic?.trim() ? `****${params.swiftBic.trim().slice(-4).toUpperCase()}` : null,
    status: 'REQUESTED',
    providerReference: null,
    adminNote: null,
    reviewedBy: null,
    reviewedAt: null,
    paidAt: null,
    idempotencyKey: params.idempotencyKey,
    createdAt: now,
    updatedAt: now,
  };

  return {
    request: req,
    next: {
      ...state,
      bankWithdrawals: [req, ...existing],
    },
  };
}

export function adminTransitionBankWithdrawalData(
  state: TalentStoreData,
  actorUid: string,
  payoutId: string,
  nextStatus: BankPayoutStatus,
  adminNote: string,
  providerReference?: string,
): { next: TalentStoreData; ok: boolean; error?: string } {
  const actorRole = getActorRole(state, actorUid);
  if (actorRole !== 'SUPER_ADMIN' && actorRole !== 'GRSEI_ADMIN') {
    return { next: state, ok: false, error: 'Admin privileges required.' };
  }
  const list = state.bankWithdrawals ?? [];
  const target = list.find((w) => w.id === payoutId);
  if (!target) return { next: state, ok: false, error: 'Withdrawal request not found.' };
  if (!canTransitionBankPayoutStatus(target.status, nextStatus)) {
    return {
      next: state,
      ok: false,
      error: `Invalid payout status transition from ${target.status} to ${nextStatus}.`,
    };
  }
  const now = Date.now();
  return {
    ok: true,
    next: {
      ...state,
      bankWithdrawals: list.map((w) =>
        w.id === payoutId
          ? {
              ...w,
              status: nextStatus,
              adminNote: adminNote.trim().slice(0, 300) || w.adminNote,
              providerReference: providerReference?.trim() || w.providerReference,
              reviewedBy: actorUid,
              reviewedAt: now,
              paidAt: nextStatus === 'PAID' ? now : w.paidAt,
              updatedAt: now,
            }
          : w,
      ),
      auditLogs: appendAuditLog(state.auditLogs, {
        action: 'BANK_PAYOUT_REVIEWED',
        actorUid,
        actorRole,
        targetType: 'PAYOUT',
        targetId: payoutId,
        outcome: 'ALLOWED',
        note: `Bank withdrawal moved ${target.status} -> ${nextStatus}. ${adminNote.trim().slice(0, 120)}`,
      }),
    },
  };
}

// 8. Suspension & Moderation Appeals
export function submitAppealData(
  state: TalentStoreData,
  uid: string,
  params: { subjectType: AppealRecord['subjectType']; referenceId?: string; statement: string },
): { next: TalentStoreData; error?: string } {
  const profile = state.profiles.find((p) => p.userId === uid);
  if (!profile) return { next: state, error: 'Sign in required.' };
  if (params.statement.trim().length < 10) {
    return { next: state, error: 'Provide at least 10 characters explaining your appeal.' };
  }
  const appeal: AppealRecord = {
    id: makeId('apl'),
    userId: uid,
    creatorName: profile.displayName,
    subjectType: params.subjectType,
    referenceId: params.referenceId?.trim() || null,
    statement: params.statement.trim().slice(0, 1000),
    status: 'OPEN',
    resolutionNote: null,
    reviewedBy: null,
    reviewedAt: null,
    createdAt: Date.now(),
  };
  return {
    next: {
      ...state,
      appeals: [appeal, ...(state.appeals ?? [])],
    },
  };
}

export function adminReviewAppealData(
  state: TalentStoreData,
  actorUid: string,
  appealId: string,
  decision: Extract<AppealRecord['status'], 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED'>,
  resolutionNote: string,
): { next: TalentStoreData; ok: boolean; error?: string } {
  const actorRole = getActorRole(state, actorUid);
  if (!canModerate(actorRole)) {
    return { next: state, ok: false, error: 'Moderator privileges required.' };
  }
  const list = state.appeals ?? [];
  const target = list.find((a) => a.id === appealId);
  if (!target) return { next: state, ok: false, error: 'Appeal not found.' };

  return {
    ok: true,
    next: {
      ...state,
      appeals: list.map((a) =>
        a.id === appealId
          ? {
              ...a,
              status: decision,
              resolutionNote: resolutionNote.trim().slice(0, 400) || null,
              reviewedBy: actorUid,
              reviewedAt: Date.now(),
            }
          : a,
      ),
      profiles:
        decision === 'APPROVED' && target.subjectType === 'ACCOUNT_SUSPENSION'
          ? state.profiles.map((p) => (p.userId === target.userId ? { ...p, suspended: false } : p))
          : state.profiles,
      auditLogs: appendAuditLog(state.auditLogs, {
        action: 'APPEAL_REVIEWED',
        actorUid,
        actorRole,
        targetType: 'APPEAL',
        targetId: appealId,
        outcome: 'ALLOWED',
        note: `Appeal ${decision}: ${resolutionNote.trim().slice(0, 120)}`,
      }),
    },
  };
}

// 9. CHAT WITH TU AI Support History (strictly user-scoped)
export function appendAiSupportMessageData(
  state: TalentStoreData,
  uid: string,
  role: AiSupportMessage['role'],
  content: string,
  modelName: string | null = 'gemini-helium',
): TalentStoreData {
  const current = state.aiSupportMessages?.[uid] ?? [];
  const msg: AiSupportMessage = {
    id: makeId('aim'),
    userId: uid,
    role,
    content: content.slice(0, 4000),
    modelName,
    createdAt: Date.now(),
  };
  return {
    ...state,
    aiSupportMessages: {
      ...(state.aiSupportMessages ?? {}),
      [uid]: [...current, msg].slice(-80),
    },
  };
}

// 10. CHAT TO HUMAN — Real Tickets & Authorized Support Agents
export function createSupportTicketData(
  state: TalentStoreData,
  uid: string,
  params: { subject: string; category: string; message: string; attachmentName?: string | null },
): { next: TalentStoreData; ticketId?: string; error?: string } {
  const profile = state.profiles.find((p) => p.userId === uid);
  if (!profile) return { next: state, error: 'Sign in required.' };
  const subject = params.subject.trim().slice(0, 120);
  const body = params.message.trim().slice(0, 2000);
  if (!subject || !body) return { next: state, error: 'Subject and message are required.' };

  const now = Date.now();
  const ticketId = makeId('tkt');
  const ticket: HumanSupportTicket = {
    id: ticketId,
    userId: uid,
    creatorName: profile.displayName,
    subject,
    category: params.category.trim().toUpperCase().slice(0, 40) || 'GENERAL',
    status: 'OPEN',
    assignedAgentName: null,
    priority: 'NORMAL',
    createdAt: now,
    updatedAt: now,
    closedAt: null,
  };
  const firstMsg: HumanSupportMessage = {
    id: makeId('smg'),
    ticketId,
    senderType: 'USER',
    senderId: uid,
    senderName: profile.displayName,
    body,
    attachmentName: params.attachmentName ?? null,
    deliveryStatus: 'SENT',
    createdAt: now,
  };

  return {
    ticketId,
    next: {
      ...state,
      supportTickets: [ticket, ...(state.supportTickets ?? [])],
      supportMessages: {
        ...(state.supportMessages ?? {}),
        [ticketId]: [firstMsg],
      },
    },
  };
}

export function replySupportTicketData(
  state: TalentStoreData,
  actorUid: string,
  ticketId: string,
  body: string,
  options?: { asAgentName?: AuthorizedSupportAgentName; attachmentName?: string | null },
): { next: TalentStoreData; error?: string } {
  const tickets = state.supportTickets ?? [];
  const ticket = tickets.find((t) => t.id === ticketId);
  if (!ticket) return { next: state, error: 'Ticket not found.' };

  const actorProfile = state.profiles.find((p) => p.userId === actorUid);
  const actorRole = actorProfile?.role ?? 'USER';
  const isStaff = canModerate(actorRole);
  if (ticket.userId !== actorUid && !isStaff) {
    return { next: state, error: 'Permission denied.' };
  }
  const cleanBody = body.trim().slice(0, 2000);
  if (!cleanBody) return { next: state, error: 'Message cannot be empty.' };

  const senderType: HumanSupportMessage['senderType'] =
    isStaff && options?.asAgentName ? 'AGENT' : 'USER';
  const senderName =
    senderType === 'AGENT' && options?.asAgentName && isAuthorizedSupportAgent(options.asAgentName)
      ? options.asAgentName
      : actorProfile?.displayName ?? 'User';

  const now = Date.now();
  const msg: HumanSupportMessage = {
    id: makeId('smg'),
    ticketId,
    senderType,
    senderId: actorUid,
    senderName,
    body: cleanBody,
    attachmentName: options?.attachmentName ?? null,
    deliveryStatus: 'DELIVERED',
    createdAt: now,
  };

  return {
    next: {
      ...state,
      supportTickets: tickets.map((t) =>
        t.id === ticketId
          ? {
              ...t,
              status: senderType === 'AGENT' ? 'WAITING_USER' : t.status === 'CLOSED' ? 'OPEN' : t.status,
              updatedAt: now,
            }
          : t,
      ),
      supportMessages: {
        ...(state.supportMessages ?? {}),
        [ticketId]: [...(state.supportMessages?.[ticketId] ?? []), msg],
      },
    },
  };
}

export function adminAssignSupportTicketData(
  state: TalentStoreData,
  actorUid: string,
  ticketId: string,
  agentName: string,
  action: 'ASSIGNED' | 'TRANSFERRED' | 'CLOSED',
  note = '',
): { next: TalentStoreData; ok: boolean; error?: string } {
  const actorProfile = state.profiles.find((p) => p.userId === actorUid);
  const actorRole = actorProfile?.role ?? 'USER';
  if (!canModerate(actorRole)) {
    return { next: state, ok: false, error: 'Support staff privileges required.' };
  }
  const tickets = state.supportTickets ?? [];
  const ticket = tickets.find((t) => t.id === ticketId);
  if (!ticket) return { next: state, ok: false, error: 'Ticket not found.' };

  if (action !== 'CLOSED' && !isAuthorizedSupportAgent(agentName)) {
    return {
      next: state,
      ok: false,
      error: 'Agent must be one of: Sebastien, Emedy, Eduige, Imran, Espoir.',
    };
  }

  const now = Date.now();
  const assignment: HumanSupportAssignment = {
    id: makeId('asg'),
    ticketId,
    previousAgentName: ticket.assignedAgentName,
    newAgentName: action === 'CLOSED' ? ticket.assignedAgentName ?? 'Closed' : agentName,
    actorName: actorProfile?.displayName ?? 'Admin',
    action,
    note: note.trim().slice(0, 240) || null,
    createdAt: now,
  };

  return {
    ok: true,
    next: {
      ...state,
      supportTickets: tickets.map((t) =>
        t.id === ticketId
          ? {
              ...t,
              assignedAgentName: action === 'CLOSED' ? t.assignedAgentName : (agentName as AuthorizedSupportAgentName),
              status: action === 'CLOSED' ? 'CLOSED' : 'ASSIGNED',
              closedAt: action === 'CLOSED' ? now : t.closedAt,
              updatedAt: now,
            }
          : t,
      ),
      supportAssignments: [assignment, ...(state.supportAssignments ?? [])],
      auditLogs: appendAuditLog(state.auditLogs, {
        action: 'SUPPORT_ASSIGNED',
        actorUid,
        actorRole,
        targetType: 'SUPPORT',
        targetId: ticketId,
        outcome: 'ALLOWED',
        note: `Ticket ${action}: ${assignment.newAgentName}`,
      }),
    },
  };
}

// 11. Platform Configuration (SUPER_ADMIN only)
export function adminUpdatePlatformConfigData(
  state: TalentStoreData,
  actorUid: string,
  patch: Partial<PlatformConfiguration>,
): { next: TalentStoreData; ok: boolean; error?: string } {
  const actorRole = getActorRole(state, actorUid);
  if (!canManageRoles(actorRole)) {
    return { next: state, ok: false, error: 'Only Super Administrators can update platform configuration.' };
  }
  const current = state.platformConfig ?? DEFAULT_PLATFORM_CONFIG;
  const merged: PlatformConfiguration = {
    ...current,
    ...patch,
    updatedAt: Date.now(),
  };
  return {
    ok: true,
    next: {
      ...state,
      platformConfig: merged,
      auditLogs: appendAuditLog(state.auditLogs, {
        action: 'PLATFORM_CONFIG_UPDATED',
        actorUid,
        actorRole,
        targetType: 'SYSTEM',
        targetId: 'platform_config',
        outcome: 'ALLOWED',
        note: 'Updated platform configuration gates/thresholds.',
      }),
    },
  };
}
