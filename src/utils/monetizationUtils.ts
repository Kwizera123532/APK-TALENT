export const PARTNER_MIN_FOLLOWERS = 10_000;
export const PARTNER_MIN_QUALIFIED_VIEWS = 200_000;
export const PARTNER_WINDOW_MONTHS = 3;
export const PARTNER_WINDOW_MS = 90 * 24 * 60 * 60 * 1000; // 3-month qualification period (90 days)
export const PREMIUM_MONTHLY_PRICE_USD = 15.0;
export const PLATFORM_WITHDRAWAL_FEE_RATE = 0.15;
export const MIN_CREATOR_WITHDRAWAL_USD = 100;
export const PAYOUT_SCHEDULE_LABEL = 'Monthly';
export const BANK_PAYOUT_SLA_LABEL = '3–7 business days';
export const MIN_QUALIFIED_WATCH_MS = 5_000;
export const MINIMUM_ADULT_AGE = 18;
export const COINS_PER_USD = 100; // $1.00 = 100 coins (server-enforced canonical rate)

export const AUTHORIZED_SUPPORT_TEAM = [
  'Sebastien',
  'Emedy',
  'Eduige',
  'Imran',
  'Espoir',
] as const;

export type AuthorizedSupportAgentName = (typeof AUTHORIZED_SUPPORT_TEAM)[number];

export type IdentityVerificationStatus =
  | 'UNVERIFIED'
  | 'PENDING'
  | 'VERIFIED'
  | 'REJECTED'
  | 'SUSPENDED';

export type QualificationPeriodStatus =
  | 'ACTIVE'
  | 'QUALIFIED'
  | 'EXPIRED_RESET'
  | 'SUSPENDED';

export type PartnerApplicationStatus =
  | 'PENDING'
  | 'INFO_REQUESTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'SUSPENDED';

export type ViewClassification =
  | 'ORDINARY'
  | 'QUALIFIED'
  | 'INVALID_BOT'
  | 'INVALID_DUPLICATE'
  | 'INVALID_SHORT';

export type BankPayoutStatus =
  | 'REQUESTED'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'PROCESSING'
  | 'PAID'
  | 'REJECTED'
  | 'FAILED'
  | 'REVERSED';

export type VerificationApplicationStatus =
  | 'PENDING'
  | 'DOCS_REQUESTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'REVOKED';

export interface AgeIdentityVerification {
  userId: string;
  birthDate: string | null; // Strictly private — NEVER display publicly
  isAdultDeclared: boolean;
  calculatedAge: number | null;
  identityStatus: IdentityVerificationStatus;
  documentCountry: string | null;
  providerName: string | null;
  providerReference: string | null;
  rejectionReason: string | null;
  updatedAt: number;
}

export interface QualificationPeriod {
  id: string;
  userId: string;
  windowStart: number;
  windowEnd: number;
  followersSnapshot: number;
  periodQualifiedViews: number;
  targetFollowers: number;
  targetQualifiedViews: number;
  status: QualificationPeriodStatus;
  closedAt: number | null;
}

export interface PartnerApplication {
  id: string;
  userId: string;
  creatorName: string;
  creatorHandle: string;
  qualificationPeriodId: string;
  followersAtApply: number;
  qualifiedViewsAtApply: number;
  identityVerified: boolean;
  paymentAccountVerified: boolean;
  status: PartnerApplicationStatus;
  decisionReason: string | null;
  reviewedBy: string | null;
  reviewedAt: number | null;
  createdAt: number;
}

export interface QualifiedViewEvent {
  id: string;
  postId: string;
  creatorId: string;
  viewerHash: string;
  viewerCountry: string;
  watchDurationMs: number;
  dedupKey: string;
  classification: ViewClassification;
  adImpression: boolean;
  monetizedAdImpression: boolean;
  fraudScore: number;
  estimatedRevenueUsd: number;
  createdAt: number;
}

export interface CountryAdRevenueSummary {
  countryCode: string;
  ordinaryViews: number;
  qualifiedViews: number;
  invalidViews: number;
  adImpressions: number;
  monetizedAdImpressions: number;
  estimatedRevenueUsd: number;
  finalizedRevenueUsd: number;
  providerReference: string | null;
}

export interface PremiumSubscription {
  id: string;
  userId: string;
  planCode: 'tu_premium_monthly';
  priceUsd: number;
  billingInterval: 'monthly';
  status: 'PENDING_PAYMENT' | 'ACTIVE' | 'PAST_DUE' | 'CANCELLED' | 'EXPIRED';
  autoRenew: boolean;
  cancelAtPeriodEnd: boolean;
  termsDisclosedAt: number;
  currentPeriodStart: number | null;
  currentPeriodEnd: number | null;
  providerReference: string | null;
}

export interface VerificationApplication {
  id: string;
  userId: string;
  creatorName: string;
  creatorHandle: string;
  category: string;
  legalName: string;
  notabilitySummary: string;
  documentRefs: string[];
  status: VerificationApplicationStatus;
  decisionReason: string | null;
  reviewedBy: string | null;
  reviewedAt: number | null;
  createdAt: number;
}

export interface CoinWallet {
  userId: string;
  coinsBalance: number;
  lifetimePurchased: number;
  lifetimeSpent: number;
  lifetimeEarned: number;
  updatedAt: number;
}

export interface CoinLedgerEntry {
  id: string;
  userId: string;
  journalId: string;
  entryType: 'DEBIT' | 'CREDIT';
  coinsDelta: number;
  usdEquivalent: number;
  reason: string;
  idempotencyKey: string | null;
  providerReference: string | null;
  createdAt: number;
}

export interface BankPayoutRequest {
  id: string;
  userId: string;
  creatorName: string;
  grossAmountUsd: number;
  platformFeeRate: number;
  platformFeeUsd: number;
  providerFeeUsd: number;
  netPayoutUsd: number;
  currency: string;
  beneficiaryName: string;
  bankName: string;
  bankCountry: string;
  accountLast4: string;
  swiftBicMasked: string | null;
  payoutSlaDays: string;
  status: BankPayoutStatus;
  providerReference: string | null;
  adminNote: string | null;
  reviewedBy: string | null;
  reviewedAt: number | null;
  paidAt: number | null;
  idempotencyKey: string;
  createdAt: number;
  updatedAt: number;
}

export interface AppealRecord {
  id: string;
  userId: string;
  creatorName: string;
  subjectType:
    | 'ACCOUNT_SUSPENSION'
    | 'CONTENT_REMOVAL'
    | 'MONETIZATION_DECISION'
    | 'VERIFICATION_DECISION';
  referenceId: string | null;
  statement: string;
  status: 'OPEN' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED';
  resolutionNote: string | null;
  reviewedBy: string | null;
  reviewedAt: number | null;
  createdAt: number;
}

export interface AiSupportMessage {
  id: string;
  userId: string;
  role: 'user' | 'assistant' | 'system_error';
  content: string;
  modelName: string | null;
  createdAt: number;
}

export interface HumanSupportTicket {
  id: string;
  userId: string;
  creatorName: string;
  subject: string;
  category: string;
  status: 'OPEN' | 'ASSIGNED' | 'WAITING_USER' | 'RESOLVED' | 'CLOSED';
  assignedAgentName: AuthorizedSupportAgentName | null;
  priority: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  createdAt: number;
  updatedAt: number;
  closedAt: number | null;
}

export interface HumanSupportMessage {
  id: string;
  ticketId: string;
  senderType: 'USER' | 'AGENT' | 'SYSTEM';
  senderId: string;
  senderName: string;
  body: string;
  attachmentName?: string | null;
  deliveryStatus: 'SENT' | 'DELIVERED' | 'READ';
  createdAt: number;
}

export interface HumanSupportAssignment {
  id: string;
  ticketId: string;
  previousAgentName: string | null;
  newAgentName: string;
  actorName: string;
  action: 'ASSIGNED' | 'TRANSFERRED' | 'CLOSED' | 'REOPENED';
  note: string | null;
  createdAt: number;
}

export interface PlatformConfiguration {
  partnerMinFollowers: number;
  partnerMinQualifiedViews: number;
  partnerWindowMonths: number;
  premiumMonthlyUsd: number;
  platformWithdrawalFeeRate: number;
  payoutSlaDays: string;
  livePaymentsEnabled: boolean;
  livePayoutsEnabled: boolean;
  liveStreamingEnabled: boolean;
  liveAdNetworkEnabled: boolean;
  updatedAt: number;
}

export const DEFAULT_PLATFORM_CONFIG: PlatformConfiguration = {
  partnerMinFollowers: PARTNER_MIN_FOLLOWERS,
  partnerMinQualifiedViews: PARTNER_MIN_QUALIFIED_VIEWS,
  partnerWindowMonths: PARTNER_WINDOW_MONTHS,
  premiumMonthlyUsd: PREMIUM_MONTHLY_PRICE_USD,
  platformWithdrawalFeeRate: PLATFORM_WITHDRAWAL_FEE_RATE,
  payoutSlaDays: BANK_PAYOUT_SLA_LABEL,
  livePaymentsEnabled: false,
  livePayoutsEnabled: false,
  liveStreamingEnabled: false,
  liveAdNetworkEnabled: false,
  updatedAt: 0,
};

export function calculateAgeYears(birthDateIso: string | null | undefined, nowMs = Date.now()): number | null {
  if (!birthDateIso || !/^\d{4}-\d{2}-\d{2}$/.test(birthDateIso)) return null;
  const [y, m, d] = birthDateIso.split('-').map(Number);
  if (!y || !m || !d || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const now = new Date(nowMs);
  let age = now.getUTCFullYear() - y;
  const monthDiff = now.getUTCMonth() + 1 - m;
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < d)) {
    age -= 1;
  }
  return age >= 0 && age < 130 ? age : null;
}

/**
 * Financial & Partner features require BOTH 18+ age AND verified identity status.
 * Self-reported DOB alone is NEVER sufficient to unlock payouts or monetization.
 */
export function isEligibleForFinancialFeatures(verification: AgeIdentityVerification | null | undefined): {
  eligible: boolean;
  reasons: string[];
} {
  const reasons: string[] = [];
  if (!verification) {
    return {
      eligible: false,
      reasons: ['Age (18+) declaration required.', 'Identity verification required.'],
    };
  }
  const age = verification.calculatedAge ?? calculateAgeYears(verification.birthDate);
  if (age === null || age < MINIMUM_ADULT_AGE) {
    reasons.push('Must be at least 18 years old.');
  }
  if (verification.identityStatus !== 'VERIFIED') {
    reasons.push(`Identity verification status is ${verification.identityStatus}. Verified identity required.`);
  }
  return { eligible: reasons.length === 0, reasons };
}

export function createQualificationPeriod(
  userId: string,
  followersCount: number,
  nowMs = Date.now(),
): QualificationPeriod {
  return {
    id: `qp_${userId.slice(0, 8)}_${nowMs}`,
    userId,
    windowStart: nowMs,
    windowEnd: nowMs + PARTNER_WINDOW_MS,
    followersSnapshot: Math.max(0, Math.floor(followersCount)),
    periodQualifiedViews: 0,
    targetFollowers: PARTNER_MIN_FOLLOWERS,
    targetQualifiedViews: PARTNER_MIN_QUALIFIED_VIEWS,
    status: 'ACTIVE',
    closedAt: null,
  };
}

/**
 * Evaluates a 3-month qualification window.
 * CRITICAL RULE: If the window expires without hitting 10K followers + 200K qualified views,
 * ONLY the qualification-period view counter resets to 0.
 * ALL followers and previous qualification history are preserved.
 */
export function rolloverQualificationPeriod(
  current: QualificationPeriod,
  currentFollowers: number,
  nowMs = Date.now(),
): {
  active: QualificationPeriod;
  archived: QualificationPeriod | null;
  didReset: boolean;
} {
  const preservedFollowers = Math.max(0, Math.floor(currentFollowers));
  if (current.status === 'ACTIVE' && nowMs < current.windowEnd) {
    return {
      active: { ...current, followersSnapshot: preservedFollowers },
      archived: null,
      didReset: false,
    };
  }

  const metTargets =
    preservedFollowers >= current.targetFollowers &&
    current.periodQualifiedViews >= current.targetQualifiedViews;

  const archived: QualificationPeriod = {
    ...current,
    followersSnapshot: preservedFollowers,
    status: metTargets ? 'QUALIFIED' : 'EXPIRED_RESET',
    closedAt: nowMs,
  };

  const nextActive: QualificationPeriod = {
    id: `qp_${current.userId.slice(0, 8)}_${nowMs}`,
    userId: current.userId,
    windowStart: nowMs,
    windowEnd: nowMs + PARTNER_WINDOW_MS,
    followersSnapshot: preservedFollowers, // NEVER reset followers!
    periodQualifiedViews: 0, // Reset qualification-period views ONLY
    targetFollowers: PARTNER_MIN_FOLLOWERS,
    targetQualifiedViews: PARTNER_MIN_QUALIFIED_VIEWS,
    status: 'ACTIVE',
    closedAt: null,
  };

  return { active: nextActive, archived, didReset: !metTargets };
}

export function evaluatePartnerEligibility(params: {
  followersCount: number;
  period: QualificationPeriod;
  verification: AgeIdentityVerification | null | undefined;
  suspended: boolean;
  paymentAccountVerified: boolean;
}): { eligible: boolean; unmetRequirements: string[]; followersPct: number; viewsPct: number; daysRemaining: number } {
  const unmetRequirements: string[] = [];
  const followers = Math.max(0, Math.floor(params.followersCount));
  const views = Math.max(0, Math.floor(params.period.periodQualifiedViews));

  if (followers < PARTNER_MIN_FOLLOWERS) {
    unmetRequirements.push(`${(PARTNER_MIN_FOLLOWERS - followers).toLocaleString()} more followers needed (10,000 required).`);
  }
  if (views < PARTNER_MIN_QUALIFIED_VIEWS) {
    unmetRequirements.push(`${(PARTNER_MIN_QUALIFIED_VIEWS - views).toLocaleString()} more qualified views needed in current 3-month window.`);
  }
  if (params.suspended) {
    unmetRequirements.push('Account must be in good standing (not suspended).');
  }
  const fin = isEligibleForFinancialFeatures(params.verification);
  if (!fin.eligible) {
    unmetRequirements.push(...fin.reasons);
  }
  if (!params.paymentAccountVerified) {
    unmetRequirements.push('Verified payout bank/payment method required.');
  }

  const daysRemaining = Math.max(0, Math.ceil((params.period.windowEnd - Date.now()) / (24 * 60 * 60 * 1000)));
  return {
    eligible: unmetRequirements.length === 0,
    unmetRequirements,
    followersPct: Math.min(100, Number(((followers / PARTNER_MIN_FOLLOWERS) * 100).toFixed(1))),
    viewsPct: Math.min(100, Number(((views / PARTNER_MIN_QUALIFIED_VIEWS) * 100).toFixed(1))),
    daysRemaining,
  };
}

export function classifyQualifiedView(params: {
  watchDurationMs: number;
  isBotUserAgent: boolean;
  isDuplicateInDay: boolean;
}): { classification: ViewClassification; fraudScore: number; countsForPartner: boolean } {
  if (params.isBotUserAgent) {
    return { classification: 'INVALID_BOT', fraudScore: 95, countsForPartner: false };
  }
  if (params.isDuplicateInDay) {
    return { classification: 'INVALID_DUPLICATE', fraudScore: 55, countsForPartner: false };
  }
  if (!Number.isFinite(params.watchDurationMs) || params.watchDurationMs < MIN_QUALIFIED_WATCH_MS) {
    return { classification: 'INVALID_SHORT', fraudScore: 20, countsForPartner: false };
  }
  return { classification: 'QUALIFIED', fraudScore: 5, countsForPartner: true };
}

export function aggregateCountryAdRevenue(events: QualifiedViewEvent[]): CountryAdRevenueSummary[] {
  const byCountry = new Map<string, CountryAdRevenueSummary>();
  for (const ev of events) {
    const code = (ev.viewerCountry || 'ZZ').toUpperCase().slice(0, 2);
    const cur = byCountry.get(code) ?? {
      countryCode: code,
      ordinaryViews: 0,
      qualifiedViews: 0,
      invalidViews: 0,
      adImpressions: 0,
      monetizedAdImpressions: 0,
      estimatedRevenueUsd: 0,
      finalizedRevenueUsd: 0,
      providerReference: null,
    };
    if (ev.classification === 'QUALIFIED') {
      cur.qualifiedViews += 1;
      cur.ordinaryViews += 1;
    } else if (ev.classification === 'ORDINARY') {
      cur.ordinaryViews += 1;
    } else {
      cur.invalidViews += 1;
    }
    if (ev.adImpression) cur.adImpressions += 1;
    if (ev.monetizedAdImpression) cur.monetizedAdImpressions += 1;
    cur.estimatedRevenueUsd = Number((cur.estimatedRevenueUsd + ev.estimatedRevenueUsd).toFixed(4));
    byCountry.set(code, cur);
  }
  return Array.from(byCountry.values()).sort((a, b) => b.qualifiedViews - a.qualifiedViews);
}

/**
 * Computes exact withdrawal fee split:
 * - 15% TALENT UNBOUND platform withdrawal fee disclosed SEPARATELY
 * - External bank / payment-provider fee disclosed SEPARATELY (never hidden)
 */
export function computeBankWithdrawalBreakdown(grossUsd: number, providerFeeUsd = 0): {
  grossAmountUsd: number;
  platformFeeRate: number;
  platformFeeUsd: number;
  providerFeeUsd: number;
  netPayoutUsd: number;
  payoutSlaDays: string;
} {
  const grossCents = Math.max(0, Math.round(grossUsd * 100));
  const providerCents = Math.max(0, Math.round(providerFeeUsd * 100));
  const platformFeeCents = Math.round(grossCents * PLATFORM_WITHDRAWAL_FEE_RATE);
  const netCents = Math.max(0, grossCents - platformFeeCents - providerCents);
  return {
    grossAmountUsd: Number((grossCents / 100).toFixed(2)),
    platformFeeRate: PLATFORM_WITHDRAWAL_FEE_RATE,
    platformFeeUsd: Number((platformFeeCents / 100).toFixed(2)),
    providerFeeUsd: Number((providerCents / 100).toFixed(2)),
    netPayoutUsd: Number((netCents / 100).toFixed(2)),
    payoutSlaDays: BANK_PAYOUT_SLA_LABEL,
  };
}

const VALID_PAYOUT_TRANSITIONS: Record<BankPayoutStatus, BankPayoutStatus[]> = {
  REQUESTED: ['UNDER_REVIEW', 'APPROVED', 'REJECTED'],
  UNDER_REVIEW: ['APPROVED', 'REJECTED'],
  APPROVED: ['PROCESSING', 'REJECTED'],
  PROCESSING: ['PAID', 'FAILED'],
  PAID: ['REVERSED'],
  REJECTED: [],
  FAILED: ['UNDER_REVIEW', 'REVERSED'],
  REVERSED: [],
};

export function canTransitionBankPayoutStatus(from: BankPayoutStatus, to: BankPayoutStatus): boolean {
  return VALID_PAYOUT_TRANSITIONS[from]?.includes(to) ?? false;
}

export function isAuthorizedSupportAgent(name: string): name is AuthorizedSupportAgentName {
  return (AUTHORIZED_SUPPORT_TEAM as readonly string[]).includes(name);
}

export function evaluateCreatorWithdrawalEligibility(params: {
  grossAmountUsd: number;
  availableCreatorEarningsUsd: number;
  existingWithdrawals: ReadonlyArray<Pick<BankPayoutRequest, 'status' | 'createdAt'>>;
  nowMs?: number;
}): {
  eligible: boolean;
  reason?: string;
  monthKey: string;
  monthlyLimitReached: boolean;
} {
  const nowMs = params.nowMs ?? Date.now();
  const monthKey = new Date(nowMs).toISOString().slice(0, 7);
  const amount = Number.isFinite(params.grossAmountUsd) ? Number(params.grossAmountUsd) : 0;
  const available = Number.isFinite(params.availableCreatorEarningsUsd)
    ? Number(params.availableCreatorEarningsUsd)
    : 0;

  const monthlyLimitReached = params.existingWithdrawals.some((w) => {
    if (w.status === 'REJECTED' || w.status === 'FAILED' || w.status === 'REVERSED') {
      return false;
    }
    return new Date(w.createdAt).toISOString().slice(0, 7) === monthKey;
  });

  if (monthlyLimitReached) {
    return {
      eligible: false,
      monthKey,
      monthlyLimitReached: true,
      reason: 'Withdrawals are processed monthly. You already have a withdrawal request for this month.',
    };
  }
  if (amount < MIN_CREATOR_WITHDRAWAL_USD) {
    return {
      eligible: false,
      monthKey,
      monthlyLimitReached: false,
      reason: `Minimum creator withdrawal is $${MIN_CREATOR_WITHDRAWAL_USD.toFixed(2)} USD.`,
    };
  }
  if (available < MIN_CREATOR_WITHDRAWAL_USD || amount > available) {
    return {
      eligible: false,
      monthKey,
      monthlyLimitReached: false,
      reason: 'Insufficient verified creator earnings for this withdrawal. Ad Reward Coins are excluded.',
    };
  }
  return { eligible: true, monthKey, monthlyLimitReached: false };
}

export function computeCoinLedgerBalance(entries: CoinLedgerEntry[]): number {
  return entries.reduce((sum, entry) => sum + entry.coinsDelta, 0);
}
