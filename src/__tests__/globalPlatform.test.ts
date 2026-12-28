import { describe, expect, it } from 'bun:test';
import { bootstrapSession, createInitialSeed, type TalentStoreData } from '../data/store';
import {
  adminAssignSupportTicketData,
  adminReviewAppealData,
  adminReviewIdentityData,
  adminReviewPartnerApplicationData,
  adminReviewVerificationData,
  adminTransitionBankWithdrawalData,
  adminUpdatePlatformConfigData,
  appendCoinLedgerEntryData,
  applyPartnerProgramData,
  createSupportTicketData,
  ensureQualificationPeriodData,
  recordQualifiedViewData,
  requestBankWithdrawalData,
  requestPremiumSubscriptionData,
  submitAgeIdentityData,
  submitAppealData,
  submitVerificationApplicationData,
} from '../data/storePlatform';
import { ADMIN_EMAIL } from '../types/talent';
import {
  AUTHORIZED_SUPPORT_TEAM,
  PARTNER_WINDOW_MS,
  aggregateCountryAdRevenue,
  calculateAgeYears,
  canTransitionBankPayoutStatus,
  computeBankWithdrawalBreakdown,
  computeCoinLedgerBalance,
  isEligibleForFinancialFeatures,
} from '../utils/monetizationUtils';

function seedCreatorAndAdmin(): { state: TalentStoreData; creatorUid: string; adminUid: string } {
  let state = createInitialSeed();
  const creatorUid = 'usr_creator_test';
  const adminUid = 'usr_admin_test';
  state = bootstrapSession(
    state,
    { uid: creatorUid, email: 'creator@example.com', displayName: 'Amina Creator', photoUrl: null },
    false,
    '@aminacreator',
  );
  state = bootstrapSession(
    state,
    { uid: adminUid, email: ADMIN_EMAIL, displayName: 'Sebastien Admin', photoUrl: null },
    false,
    '@sebastien',
    { verifiedBootstrapRole: 'SUPER_ADMIN' },
  );
  return { state, creatorUid, adminUid };
}

describe('TALENT UNBOUND Global Production Platform', () => {
  it('enforces 18+ age verification AND verified identity before financial features', () => {
    const { state: s0, creatorUid, adminUid } = seedCreatorAndAdmin();
    // Minor rejected
    const under18 = submitAgeIdentityData(s0, creatorUid, {
      birthDate: '2015-06-01',
      documentCountry: 'KE',
    });
    expect(under18.error).toContain('18');

    // Valid adult DOB alone stays PENDING — NOT eligible for financial features yet
    const submitted = submitAgeIdentityData(s0, creatorUid, {
      birthDate: '1998-04-10',
      documentCountry: 'KE',
    });
    expect(submitted.error).toBeUndefined();
    const pendingCheck = isEligibleForFinancialFeatures(submitted.next.ageVerifications?.[creatorUid]);
    expect(pendingCheck.eligible).toBe(false);
    expect(calculateAgeYears('1998-04-10', Date.UTC(2026, 11, 28))).toBe(28);

    // Admin verifies identity -> eligible
    const reviewed = adminReviewIdentityData(submitted.next, adminUid, creatorUid, 'VERIFIED', 'ID verified');
    expect(reviewed.ok).toBe(true);
    expect(isEligibleForFinancialFeatures(reviewed.next.ageVerifications?.[creatorUid]).eligible).toBe(true);
  });

  it('preserves ALL followers and resets ONLY period qualified views on missed 3-month window', () => {
    const { state: s0, creatorUid } = seedCreatorAndAdmin();
    const t0 = Date.UTC(2026, 0, 1);
    let state: TalentStoreData = {
      ...s0,
      profiles: s0.profiles.map((p) => (p.userId === creatorUid ? { ...p, followersCount: 8_500 } : p)),
    };
    state = ensureQualificationPeriodData(state, creatorUid, t0).next;
    state = {
      ...state,
      qualificationPeriods: {
        ...(state.qualificationPeriods ?? {}),
        [creatorUid]: {
          ...state.qualificationPeriods![creatorUid],
          periodQualifiedViews: 150_000,
        },
      },
    };

    // Fast-forward past 3-month window
    const rolled = ensureQualificationPeriodData(state, creatorUid, t0 + PARTNER_WINDOW_MS + 1000);
    expect(rolled.didReset).toBe(true);
    expect(rolled.next.qualificationPeriods?.[creatorUid].periodQualifiedViews).toBe(0);
    expect(rolled.next.qualificationPeriods?.[creatorUid].followersSnapshot).toBe(8_500);
    expect(rolled.next.profiles.find((p) => p.userId === creatorUid)?.followersCount).toBe(8_500);
    expect(rolled.next.qualificationHistory?.length).toBe(1);
    expect(rolled.next.qualificationHistory?.[0].status).toBe('EXPIRED_RESET');
  });

  it('approves Partner Program only when 10K followers + 200K qualified views + 18+ verified + payout method are met', () => {
    const { state: s0, creatorUid, adminUid } = seedCreatorAndAdmin();
    let state = submitAgeIdentityData(s0, creatorUid, { birthDate: '1995-01-01', documentCountry: 'US' }).next;
    state = adminReviewIdentityData(state, adminUid, creatorUid, 'VERIFIED', 'Verified').next;
    state = ensureQualificationPeriodData(state, creatorUid).next;

    // Missing thresholds blocks application
    const blocked = applyPartnerProgramData(state, creatorUid);
    expect(blocked.error).toBeDefined();

    // Meet all requirements
    state = {
      ...state,
      profiles: state.profiles.map((p) => (p.userId === creatorUid ? { ...p, followersCount: 12_000 } : p)),
      privateAccounts: {
        ...state.privateAccounts,
        [creatorUid]: { ...state.privateAccounts[creatorUid], payoutMethod: 'Bank SWIFT' },
      },
      qualificationPeriods: {
        ...(state.qualificationPeriods ?? {}),
        [creatorUid]: { ...state.qualificationPeriods![creatorUid], periodQualifiedViews: 210_000 },
      },
    };

    const applied = applyPartnerProgramData(state, creatorUid);
    expect(applied.error).toBeUndefined();
    const appId = applied.next.partnerApplications![0].id;
    const approved = adminReviewPartnerApplicationData(applied.next, adminUid, appId, 'APPROVED', 'Meets criteria');
    expect(approved.ok).toBe(true);
    expect(approved.next.profiles.find((p) => p.userId === creatorUid)?.monetized).toBe(true);
  });

  it('filters bot, duplicate, and short views and never fabricates ad revenue', () => {
    const { state: s0, creatorUid } = seedCreatorAndAdmin();
    const now = Date.UTC(2026, 11, 28);

    const v1 = recordQualifiedViewData(s0, {
      postId: 'p1', creatorId: creatorUid, viewerHash: 'vh1', viewerCountry: 'US', watchDurationMs: 12_000, nowMs: now,
    });
    expect(v1.event.classification).toBe('QUALIFIED');
    expect(v1.event.estimatedRevenueUsd).toBe(0);

    const vDup = recordQualifiedViewData(v1.next, {
      postId: 'p1', creatorId: creatorUid, viewerHash: 'vh1', viewerCountry: 'US', watchDurationMs: 12_000, nowMs: now,
    });
    expect(vDup.event.classification).toBe('INVALID_DUPLICATE');

    const vBot = recordQualifiedViewData(vDup.next, {
      postId: 'p1', creatorId: creatorUid, viewerHash: 'vh2', viewerCountry: 'GB', watchDurationMs: 20_000, isBotUserAgent: true, nowMs: now,
    });
    expect(vBot.event.classification).toBe('INVALID_BOT');

    const vShort = recordQualifiedViewData(vBot.next, {
      postId: 'p1', creatorId: creatorUid, viewerHash: 'vh3', viewerCountry: 'KE', watchDurationMs: 1_500, nowMs: now,
    });
    expect(vShort.event.classification).toBe('INVALID_SHORT');

    const byCountry = aggregateCountryAdRevenue(vShort.next.qualifiedViewEvents ?? []);
    const usRow = byCountry.find((c) => c.countryCode === 'US');
    expect(usRow?.qualifiedViews).toBe(1);
    expect(usRow?.invalidViews).toBe(1);
    expect(usRow?.estimatedRevenueUsd).toBe(0);
  });

  it('keeps Premium ($15/mo) strictly separate from Verified Badge approval', () => {
    const { state: s0, creatorUid, adminUid } = seedCreatorAndAdmin();

    // Must accept recurring terms
    const noTerms = requestPremiumSubscriptionData(s0, creatorUid, false);
    expect(noTerms.error).toContain('recurring');

    // Gated off while live payments disabled
    const gated = requestPremiumSubscriptionData(s0, creatorUid, true);
    expect(gated.error).toContain('awaiting payment-provider');

    // Even when enabled, Premium checkout does NOT grant verified badge
    const enabled = adminUpdatePlatformConfigData(s0, adminUid, { livePaymentsEnabled: true }).next;
    const prem = requestPremiumSubscriptionData(enabled, creatorUid, true);
    expect(prem.error).toBeUndefined();
    expect(prem.next.profiles.find((p) => p.userId === creatorUid)?.verified).toBe(false);

    // Separate verification badge application requires admin approval
    const verApp = submitVerificationApplicationData(prem.next, creatorUid, {
      category: 'Music', legalName: 'Amina Doe', notabilitySummary: 'Featured artist', documentRef: 'doc-123',
    });
    expect(verApp.error).toBeUndefined();
    const approved = adminReviewVerificationData(
      verApp.next, adminUid, verApp.next.verificationApplications![0].id, 'APPROVED', 'Confirmed authenticity',
    );
    expect(approved.ok).toBe(true);
    expect(approved.next.profiles.find((p) => p.userId === creatorUid)?.verified).toBe(true);
  });

  it('enforces double-entry coin ledger and 15% bank withdrawal fee + valid payout status transitions', () => {
    const { state: s0, creatorUid, adminUid } = seedCreatorAndAdmin();

    const c1 = appendCoinLedgerEntryData(s0, {
      userId: creatorUid, coinsDelta: 500, usdEquivalent: 5, reason: 'Verified purchase', idempotencyKey: 'ck1', providerReference: 'pay_1',
    });
    expect(c1.error).toBeUndefined();
    const dup = appendCoinLedgerEntryData(c1.next, {
      userId: creatorUid, coinsDelta: 500, usdEquivalent: 5, reason: 'Duplicate', idempotencyKey: 'ck1',
    });
    expect(dup.error).toContain('Duplicate');
    const overSpend = appendCoinLedgerEntryData(c1.next, {
      userId: creatorUid, coinsDelta: -800, usdEquivalent: 8, reason: 'Overspend',
    });
    expect(overSpend.error).toContain('Insufficient');
    expect(computeCoinLedgerBalance(c1.next.coinLedger ?? [])).toBe(500);

    // Bank withdrawal fee breakdown: 15% separate from provider fee
    const bd = computeBankWithdrawalBreakdown(100, 3.5);
    expect(bd.platformFeeUsd).toBe(15);
    expect(bd.providerFeeUsd).toBe(3.5);
    expect(bd.netPayoutUsd).toBe(81.5);
    expect(bd.payoutSlaDays).toBe('3–7 business days');

    // Status transition guards
    expect(canTransitionBankPayoutStatus('REQUESTED', 'PAID')).toBe(false);
    expect(canTransitionBankPayoutStatus('REQUESTED', 'UNDER_REVIEW')).toBe(true);
    expect(canTransitionBankPayoutStatus('PROCESSING', 'PAID')).toBe(true);

    // Gate blocks unverified/unconfigured payouts
    const blockedWd = requestBankWithdrawalData(c1.next, creatorUid, {
      grossAmountUsd: 50, currency: 'USD', beneficiaryName: 'Amina', bankName: 'Test Bank', bankCountry: 'US', accountNumber: '12345678', idempotencyKey: 'wd1',
    });
    expect(blockedWd.error).toBeDefined();

    // Once verified & live payout gate enabled with sufficient balance
    let ready = submitAgeIdentityData(c1.next, creatorUid, { birthDate: '1995-05-05', documentCountry: 'US' }).next;
    ready = adminReviewIdentityData(ready, adminUid, creatorUid, 'VERIFIED', 'OK').next;
    ready = adminUpdatePlatformConfigData(ready, adminUid, { livePayoutsEnabled: true }).next;
    ready = {
      ...ready,
      privateAccounts: {
        ...ready.privateAccounts,
        [creatorUid]: { ...ready.privateAccounts[creatorUid], walletBalanceUsd: 200 },
      },
    };
    const wd = requestBankWithdrawalData(ready, creatorUid, {
      grossAmountUsd: 100, currency: 'USD', beneficiaryName: 'Amina', bankName: 'Global Bank', bankCountry: 'US', accountNumber: '9988776655', idempotencyKey: 'wd2',
    });
    expect(wd.error).toBeUndefined();
    expect(wd.request?.accountLast4).toBe('6655');
    expect(wd.request?.platformFeeUsd).toBe(15);

    const badJump = adminTransitionBankWithdrawalData(wd.next, adminUid, wd.request!.id, 'PAID', 'Skip');
    expect(badJump.ok).toBe(false);
    const okReview = adminTransitionBankWithdrawalData(wd.next, adminUid, wd.request!.id, 'UNDER_REVIEW', 'Checking');
    expect(okReview.ok).toBe(true);
  });

  it('supports appeals and restricts human support assignment to authorized team members only', () => {
    const { state: s0, creatorUid, adminUid } = seedCreatorAndAdmin();

    // Suspend -> appeal -> approve -> unsuspended
    const suspendedState = {
      ...s0,
      profiles: s0.profiles.map((p) => (p.userId === creatorUid ? { ...p, suspended: true } : p)),
    };
    const apl = submitAppealData(suspendedState, creatorUid, {
      subjectType: 'ACCOUNT_SUSPENSION', statement: 'I believe my account was suspended in error.',
    });
    expect(apl.error).toBeUndefined();
    const resolved = adminReviewAppealData(apl.next, adminUid, apl.next.appeals![0].id, 'APPROVED', 'Reinstated');
    expect(resolved.ok).toBe(true);
    expect(resolved.next.profiles.find((p) => p.userId === creatorUid)?.suspended).toBe(false);

    // Human support ticket lifecycle
    expect([...AUTHORIZED_SUPPORT_TEAM].join(',')).toBe('Sebastien,Emedy,Eduige,Imran,Espoir');
    const tkt = createSupportTicketData(resolved.next, creatorUid, {
      subject: 'Payout question', category: 'PAYOUT', message: 'When do bank withdrawals settle?',
    });
    expect(tkt.ticketId).toBeDefined();

    // Reject unauthorized fake agent names
    const fakeAgent = adminAssignSupportTicketData(tkt.next, adminUid, tkt.ticketId!, 'RandomBot99', 'ASSIGNED');
    expect(fakeAgent.ok).toBe(false);

    // Allow authorized team member
    const realAssign = adminAssignSupportTicketData(tkt.next, adminUid, tkt.ticketId!, 'Emedy', 'ASSIGNED');
    expect(realAssign.ok).toBe(true);
    expect(realAssign.next.supportTickets?.[0].assignedAgentName).toBe('Emedy');

    // Non-admin cannot change platform config
    const deniedCfg = adminUpdatePlatformConfigData(realAssign.next, creatorUid, { livePaymentsEnabled: true });
    expect(deniedCfg.ok).toBe(false);
  });
});
