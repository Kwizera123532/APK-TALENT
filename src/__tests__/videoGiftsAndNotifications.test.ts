import { describe, expect, it } from 'bun:test';
import {
  bootstrapSession,
  createInitialSeed,
  createPostData,
  followCreatorData,
  invalidatePushDeviceTokenData,
  recordVerifiedVideoGiftData,
  registerPushDeviceTokenData,
  reverseVideoGiftData,
  updateFollowerMilestoneData,
  updateNotificationPrefsData,
  upsertGiftCatalogItemData,
  type TalentStoreData,
} from '../data/store';
import {
  DEFAULT_FOLLOWER_MILESTONES,
  PARTNER_PROGRAM_MIN_FOLLOWERS,
  VIDEO_GIFT_MIN_FOLLOWERS,
  checkBillingCompliance,
  computeGiftFinancialBreakdown,
  detectDistributionChannel,
  detectNewMilestones,
  evaluateGiftEligibility,
  shouldDeliverNotification,
  validateGiftCatalogInput,
} from '../utils/videoGiftsUtils';

function seedUser(
  state: TalentStoreData,
  uid: string,
  opts?: { followersCount?: number; role?: 'SUPER_ADMIN' | 'CREATOR' | 'USER'; blocked?: string[] },
): TalentStoreData {
  const next = bootstrapSession(
    state,
    {
      uid,
      email: `${uid}@example.com`,
      displayName: uid.toUpperCase(),
      photoUrl: null,
    },
    false,
  );
  return {
    ...next,
    profiles: next.profiles.map((p) =>
      p.userId === uid
        ? {
            ...p,
            followersCount: opts?.followersCount ?? p.followersCount,
            role: opts?.role ?? p.role,
          }
        : p,
    ),
    privateAccounts: {
      ...next.privateAccounts,
      [uid]: {
        ...next.privateAccounts[uid],
        blockedUids: opts?.blocked ?? [],
      },
    },
  };
}

describe('Video Gifts — 1,000-Follower Eligibility (Separate from 10K Partner Program)', () => {
  it('denies eligibility at 999 followers and grants at 1,000', () => {
    const at999 = evaluateGiftEligibility(999);
    expect(at999.eligible).toBe(false);
    expect(at999.remainingFollowers).toBe(1);
    expect(at999.thresholdRequired).toBe(VIDEO_GIFT_MIN_FOLLOWERS);
    expect(at999.partnerMinFollowers).toBe(PARTNER_PROGRAM_MIN_FOLLOWERS);
    expect(at999.partnerMinFollowers).toBe(10_000);

    const at1000 = evaluateGiftEligibility(1_000);
    expect(at1000.eligible).toBe(true);
    expect(at1000.remainingFollowers).toBe(0);
    expect(at1000.progressPercent).toBe(100);
  });

  it('suspended creator override blocks eligibility even above 1,000', () => {
    const res = evaluateGiftEligibility(5_000, { suspendedOverride: true });
    expect(res.eligible).toBe(false);
  });
});

describe('Video Gifts — Catalog Validation & RBAC (Zero Invented Prices)', () => {
  it('default seed has empty Video Gift catalog (no invented prices)', () => {
    const seed = createInitialSeed();
    expect((seed.giftCatalog ?? []).length).toBe(0);
  });

  it('rejects non-SUPER_ADMIN modifying gift catalog or milestones', () => {
    let s = createInitialSeed();
    s = seedUser(s, 'creator_1', { role: 'CREATOR' });
    const deniedGift = upsertGiftCatalogItemData(s, 'creator_1', {
      id: 'rose',
      name: 'Rose',
      priceCents: 200,
      currency: 'USD',
      active: true,
    });
    expect(deniedGift.error).toContain('SUPER_ADMIN');
    expect((deniedGift.next.giftCatalog ?? []).length).toBe(0);

    const deniedMilestone = updateFollowerMilestoneData(s, 'creator_1', {
      threshold: 2500,
      label: '2.5K',
      unlocksVideoGifts: false,
      active: true,
      sortOrder: 9,
    });
    expect(deniedMilestone.error).toContain('SUPER_ADMIN');
  });

  it('validates explicit price, ISO currency, and HTTPS image URL', () => {
    expect(validateGiftCatalogInput({ id: 'bad', name: 'Bad', priceCents: 10 }).valid).toBe(false);
    expect(
      validateGiftCatalogInput({
        id: 'bad_url',
        name: 'Bad URL',
        priceCents: 200,
        imageUrl: 'http://insecure.example.com/a.png',
      }).valid,
    ).toBe(false);
    const ok = validateGiftCatalogInput({
      id: 'star_trophy',
      name: 'Star Trophy',
      priceCents: 500,
      currency: 'USD',
      imageUrl: 'https://cdn.example.com/trophy.png',
      active: true,
    });
    expect(ok.valid).toBe(true);
  });
});

describe('Video Gifts — 15% Fee Breakdown, Idempotency & Reversals', () => {
  it('computes exact integer-cents breakdown with 15% platform fee and PayPal fee', () => {
    const b = computeGiftFinancialBreakdown(1000, 59); // $10.00 gross, $0.59 PayPal fee
    expect(b.grossCents).toBe(1000);
    expect(b.platformFeeCents).toBe(150);
    expect(b.providerFeeCents).toBe(59);
    expect(b.creatorNetCents).toBe(791);
    expect(b.grossCents).toBe(b.platformFeeCents + b.providerFeeCents + b.creatorNetCents);
  });

  it('records verified gift idempotently, rejects self-gift, and handles refunds/disputes once', () => {
    let s = createInitialSeed();
    s = seedUser(s, 'admin_1', { role: 'SUPER_ADMIN' });
    s = seedUser(s, 'creator_1k', { followersCount: 1_050 });
    s = seedUser(s, 'fan_1', { followersCount: 20 });

    s = upsertGiftCatalogItemData(s, 'admin_1', {
      id: 'golden_mic',
      name: 'Golden Mic',
      priceCents: 1000,
      currency: 'USD',
      active: true,
      sortOrder: 1,
    }).next;

    // Self-gift rejected
    const selfRes = recordVerifiedVideoGiftData(s, {
      postId: 'p1',
      senderId: 'creator_1k',
      recipientId: 'creator_1k',
      giftId: 'golden_mic',
      providerOrderId: 'ORD-SELF',
      providerCaptureId: 'CAP-SELF',
      providerFeeCents: 59,
      billingChannel: 'web',
      idempotencyKey: 'idem_self',
    });
    expect(selfRes.error).toContain('Self-gifting');

    // Verified gift settles once
    const first = recordVerifiedVideoGiftData(s, {
      postId: 'p1',
      senderId: 'fan_1',
      recipientId: 'creator_1k',
      giftId: 'golden_mic',
      providerOrderId: 'ORD-1',
      providerCaptureId: 'CAP-1',
      providerFeeCents: 59,
      billingChannel: 'web',
      idempotencyKey: 'idem_1',
    });
    expect(first.error).toBeUndefined();
    expect(first.next.videoGiftRecords?.length).toBe(1);
    expect(first.next.creatorEarningsLedger?.length).toBe(1);
    expect(first.next.creatorEarningsLedger?.[0]?.netCents).toBe(791);

    // Duplicate capture ignored idempotently
    const dup = recordVerifiedVideoGiftData(first.next, {
      postId: 'p1',
      senderId: 'fan_1',
      recipientId: 'creator_1k',
      giftId: 'golden_mic',
      providerOrderId: 'ORD-1',
      providerCaptureId: 'CAP-1',
      providerFeeCents: 59,
      billingChannel: 'web',
      idempotencyKey: 'idem_1',
    });
    expect(dup.duplicate).toBe(true);
    expect(dup.next.videoGiftRecords?.length).toBe(1);

    // Refund reverses ledger exactly once
    const ref1 = reverseVideoGiftData(first.next, 'CAP-1', 'REFUNDED', 'Buyer requested refund');
    expect(ref1.error).toBeUndefined();
    expect(ref1.next.videoGiftRecords?.[0]?.status).toBe('REFUNDED');
    expect(ref1.next.creatorEarningsLedger?.length).toBe(2);
    expect(ref1.next.creatorEarningsLedger?.[0]?.netCents).toBe(-791);

    const refDup = reverseVideoGiftData(ref1.next, 'CAP-1', 'REFUNDED', 'Retry webhook');
    expect(refDup.duplicate).toBe(true);
    expect(refDup.next.creatorEarningsLedger?.length).toBe(2);
  });
});

describe('Store-Specific Billing Compliance', () => {
  it('blocks external PayPal on google_play channel', () => {
    expect(detectDistributionChannel('TalentUnbound/1.0 TU-Google-Play')).toBe('google_play');
    const play = checkBillingCompliance('google_play');
    expect(play.allowedExternalPayPal).toBe(false);
    expect(play.code).toBe('STORE_BILLING_REQUIRED');

    const web = checkBillingCompliance('web');
    expect(web.allowedExternalPayPal).toBe(true);
    expect(web.code).toBe('OK');
  });
});

describe('Follows, Milestones & Short Publish Notifications', () => {
  it('detects once-only milestones and unlocks Video Gifts at 1,000 followers', () => {
    const first = detectNewMilestones(1000, DEFAULT_FOLLOWER_MILESTONES, []);
    expect(first.map((m) => m.threshold).join(',')).toBe('100,500,1000');
    expect(first.some((m) => m.unlocksVideoGifts)).toBe(true);

    const second = detectNewMilestones(1000, DEFAULT_FOLLOWER_MILESTONES, [100, 500, 1000]);
    expect(second.length).toBe(0);
  });

  it('followCreatorData fires milestone notification once and blocks self/blocked follows', () => {
    let s = createInitialSeed();
    s = seedUser(s, 'creator_999', { followersCount: 999 });
    s = seedUser(s, 'fan_a');
    s = seedUser(s, 'blocked_fan');
    s = {
      ...s,
      privateAccounts: {
        ...s.privateAccounts,
        creator_999: {
          ...s.privateAccounts.creator_999,
          blockedUids: ['blocked_fan'],
        },
      },
    };

    // Blocked follow ignored
    s = followCreatorData(s, 'blocked_fan', 'creator_999');
    expect(s.profiles.find((p) => p.userId === 'creator_999')?.followersCount).toBe(999);

    // Self follow ignored
    s = followCreatorData(s, 'creator_999', 'creator_999');
    expect(s.profiles.find((p) => p.userId === 'creator_999')?.followersCount).toBe(999);

    // Crossing 1,000 triggers follow notification + milestone celebration + eligibility history
    s = followCreatorData(s, 'fan_a', 'creator_999');
    expect(s.profiles.find((p) => p.userId === 'creator_999')?.followersCount).toBe(1000);
    const notifs = s.notifications.creator_999 ?? [];
    expect(notifs.some((n) => n.type === 'FOLLOW')).toBe(true);
    expect(notifs.some((n) => n.type === 'MILESTONE' && n.title.includes('1,000'))).toBe(true);
    expect(s.giftEligibilityHistory?.some((e) => e.nextEligible)).toBe(true);

    // Unfollow + refollow must NOT refire 1,000 milestone
    const milestoneCountBefore = notifs.filter((n) => n.type === 'MILESTONE' && n.title.includes('1,000')).length;
    s = followCreatorData(s, 'fan_a', 'creator_999'); // unfollow
    s = followCreatorData(s, 'fan_a', 'creator_999'); // refollow
    const milestoneCountAfter = (s.notifications.creator_999 ?? []).filter(
      (n) => n.type === 'MILESTONE' && n.title.includes('1,000'),
    ).length;
    expect(milestoneCountAfter).toBe(milestoneCountBefore);
  });

  it('new Short publish notifies opted-in non-blocked followers only (never private posts)', () => {
    let s = createInitialSeed();
    s = seedUser(s, 'author_1');
    s = seedUser(s, 'follower_yes');
    s = seedUser(s, 'follower_muted');
    s = seedUser(s, 'follower_blocked');

    s = followCreatorData(s, 'follower_yes', 'author_1');
    s = followCreatorData(s, 'follower_muted', 'author_1');
    s = followCreatorData(s, 'follower_blocked', 'author_1');

    s = updateNotificationPrefsData(s, 'follower_muted', { newPostEnabled: false });
    s = {
      ...s,
      privateAccounts: {
        ...s.privateAccounts,
        author_1: { ...s.privateAccounts.author_1, blockedUids: ['follower_blocked'] },
      },
    };

    // Private post must NOT notify anyone
    s = createPostData(s, 'author_1', {
      caption: 'Private draft video',
      mediaType: 'VIDEO',
      mediaUrl: 'https://cdn.example.com/v1.mp4',
      category: 'Dance',
      monetizedAd: false,
      visibility: 'private',
    });
    expect((s.notifications.follower_yes ?? []).some((n) => n.type === 'NEW_POST')).toBe(false);

    // Public Short notifies only opted-in non-blocked follower
    s = createPostData(s, 'author_1', {
      caption: 'Public Short live now',
      mediaType: 'VIDEO',
      mediaUrl: 'https://cdn.example.com/v2.mp4',
      category: 'Dance',
      monetizedAd: false,
      visibility: 'public',
    });
    expect((s.notifications.follower_yes ?? []).some((n) => n.type === 'NEW_POST')).toBe(true);
    expect((s.notifications.follower_muted ?? []).some((n) => n.type === 'NEW_POST')).toBe(false);
    expect((s.notifications.follower_blocked ?? []).some((n) => n.type === 'NEW_POST')).toBe(false);
  });
});

describe('Push Notifications — Preferences & Multi-Device Token Cleanup', () => {
  it('denying push permission keeps in-app notifications enabled', () => {
    const push = shouldDeliverNotification('GIFT', { pushEnabled: false, giftEnabled: true }, { channel: 'push' });
    const inApp = shouldDeliverNotification('GIFT', { pushEnabled: false, giftEnabled: true }, { channel: 'in_app' });
    expect(push.allowed).toBe(false);
    expect(inApp.allowed).toBe(true);
  });

  it('registers multiple devices and cleanly invalidates stale tokens', () => {
    let s = createInitialSeed();
    s = seedUser(s, 'u1');
    s = registerPushDeviceTokenData(s, 'u1', {
      deviceId: 'android_01',
      platform: 'android',
      token: 'fcm_token_android_01_valid_len',
    });
    s = registerPushDeviceTokenData(s, 'u1', {
      deviceId: 'web_01',
      platform: 'web',
      token: 'fcm_token_web_01_valid_length',
    });
    expect(s.deviceTokensByUid?.u1?.filter((t) => t.active).length).toBe(2);

    s = invalidatePushDeviceTokenData(s, 'u1', 'android_01');
    const tokens = s.deviceTokensByUid?.u1 ?? [];
    expect(tokens.find((t) => t.deviceId === 'android_01')?.active).toBe(false);
    expect(tokens.find((t) => t.deviceId === 'web_01')?.active).toBe(true);
  });
});
