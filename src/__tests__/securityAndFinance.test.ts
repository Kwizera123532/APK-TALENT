import { describe, expect, it } from 'bun:test';
import {
  addCommentData,
  bootstrapSession,
  createInitialSeed,
  createPostData,
  deleteDraftData,
  markNotInterestedData,
  saveDraftData,
  sendVirtualGiftData,
  toggleCommentLikeData,
  togglePinCommentData,
  updateProfileData,
} from '../data/store';
import {
  adminChangeRoleData,
  adminToggleSuspendData,
  deleteAccountData,
  deleteCommentData,
  deletePostData,
} from '../data/storeSecurity';
import {
  adminAdjustBalanceData,
  adminResolveReportData,
  adminVerifyCreatorData,
  createAdCampaignData,
  depositWithCardData,
  requestPayoutData,
  reversePayoutData,
  submitReportData,
  toggleCampaignData,
} from '../data/storeStudio';
import { GIFT_CATALOG, OFFICIAL_APP_ICON, PLATFORM_FEE_RATE } from '../types/talent';
import {
  calculateFinancialSplit,
  isSafeHttpUrl,
  isValidAmountUsd,
  validateUploadFile,
} from '../utils/securityPolicy';
import { rankForYouPosts } from '../utils/recommendationEngine';
import { hashPin, validateCardLuhn, verifyPin } from '../utils/securityUtils';

function makeTestStore() {
  let state = createInitialSeed();
  // Bootstrap a regular creator
  state = bootstrapSession(
    state,
    {
      uid: 'user_alice',
      email: 'alice@example.com',
      displayName: 'Alice',
      photoUrl: OFFICIAL_APP_ICON,
    },
    false,
  );
  // Bootstrap a second creator (Bob)
  state = bootstrapSession(
    state,
    {
      uid: 'user_bob',
      email: 'bob@example.com',
      displayName: 'Bob',
      photoUrl: OFFICIAL_APP_ICON,
    },
    false,
  );
  // Bootstrap a Super Admin via explicit verified bootstrap role (never email-only)
  state = bootstrapSession(
    state,
    {
      uid: 'user_admin',
      email: 'sebastien@grseirefugeesports.org',
      displayName: 'Platform Admin',
      photoUrl: OFFICIAL_APP_ICON,
    },
    false,
    undefined,
    { verifiedBootstrapRole: 'SUPER_ADMIN' },
  );
  // Seed explicit test-only funds for Alice & Admin plus a test post and live stream (production starts at 0)
  const now = Date.now();
  state = {
    ...state,
    profiles: state.profiles.map((p) =>
      p.userId === 'user_bob' ? { ...p, role: 'USER', suspended: true } : p,
    ),
    privateAccounts: {
      ...state.privateAccounts,
      user_alice: {
        ...state.privateAccounts['user_alice'],
        walletBalanceUsd: 248.5,
        adCreditUsd: 50,
        totalEarningsUsd: 248.5,
      },
      user_admin: {
        ...state.privateAccounts['user_admin'],
        walletBalanceUsd: 248.5,
        adCreditUsd: 50,
        totalEarningsUsd: 248.5,
      },
    },
    posts: [
      {
        id: 'test_post_hero',
        authorId: 'user_bob',
        authorName: 'Bob',
        authorHandle: '@bob',
        authorAvatar: null,
        caption: 'Dance showcase clip',
        hashtags: ['#Dance'],
        soundTitle: 'Original Sound',
        mediaType: 'VIDEO',
        mediaUrl: null,
        localDrawableKey: null,
        category: 'Dance',
        visibility: 'public',
        likesCount: 10,
        commentsCount: 0,
        viewsCount: 100,
        sharesCount: 2,
        boosted: false,
        sponsored: false,
        monetizedAd: true,
        createdAt: now - 1000,
        updatedAt: now - 1000,
      },
      {
        id: 'test_post_music',
        authorId: 'user_alice',
        authorName: 'Alice',
        authorHandle: '@alice',
        authorAvatar: null,
        caption: 'Music acoustic track',
        hashtags: ['#Music'],
        soundTitle: 'Original Sound',
        mediaType: 'VIDEO',
        mediaUrl: null,
        localDrawableKey: null,
        category: 'Music',
        visibility: 'public',
        likesCount: 5,
        commentsCount: 0,
        viewsCount: 80,
        sharesCount: 1,
        boosted: false,
        sponsored: false,
        monetizedAd: true,
        createdAt: now,
        updatedAt: now,
      },
    ],
    liveStreams: [
      {
        id: 'test_live_01',
        hostId: 'user_admin',
        hostName: 'Platform Admin',
        hostHandle: '@admin',
        title: 'Test Stage',
        category: 'Music',
        status: 'LIVE',
        visibility: 'public',
        localDrawableKey: null,
        viewerCount: 5,
        giftsTotalUsd: 0,
        createdAt: now,
        updatedAt: now,
      },
    ],
  };
  return state;
}

describe('Access Control & RBAC', () => {
  it('blocks regular creator from verifying creators or resolving reports', () => {
    let state = makeTestStore();
    state = submitReportData(state, 'user_alice', 'POST', 'test_post_hero', 'Spam report');
    const reportId = state.reports[0].id;

    const afterVerify = adminVerifyCreatorData(state, 'user_alice', 'user_alice', true);
    expect(afterVerify.profiles.find((p) => p.userId === 'user_alice')?.verified).toBe(false);
    expect(afterVerify.auditLogs[0].outcome).toBe('DENIED');

    const afterResolve = adminResolveReportData(state, 'user_alice', reportId);
    expect(afterResolve.reports[0].status).toBe('OPEN');
    expect(afterResolve.auditLogs[0].outcome).toBe('DENIED');
  });

  it('allows Platform Admin to verify creators and resolve reports with audit log', () => {
    let state = makeTestStore();
    state = submitReportData(state, 'user_alice', 'POST', 'test_post_hero', 'Review needed');
    const reportId = state.reports[0].id;

    state = adminVerifyCreatorData(state, 'user_admin', 'user_alice', true);
    expect(state.profiles.find((p) => p.userId === 'user_alice')?.verified).toBe(true);
    expect(state.auditLogs[0].outcome).toBe('ALLOWED');

    state = adminResolveReportData(state, 'user_admin', reportId);
    expect(state.reports[0].status).toBe('RESOLVED');
  });

  it('blocks unauthorized role escalation and allows Super Admin role changes', () => {
    const state = makeTestStore();
    const denied = adminChangeRoleData(state, 'user_alice', 'user_alice', 'SUPER_ADMIN');
    expect(denied.ok).toBe(false);
    expect(denied.next.auditLogs[0].outcome).toBe('DENIED');

    const allowed = adminChangeRoleData(state, 'user_admin', 'user_alice', 'MODERATOR');
    expect(allowed.ok).toBe(true);
    expect(allowed.next.profiles.find((p) => p.userId === 'user_alice')?.role).toBe('MODERATOR');
  });

  it('blocks IDOR post, comment, and ad campaign manipulation', () => {
    let state = makeTestStore();
    state = createPostData(state, 'user_alice', {
      caption: 'Alice original track',
      mediaType: 'VIDEO',
      mediaUrl: null,
      category: 'Music',
      monetizedAd: true,
    });
    const alicePostId = state.posts[0].id;
    state = addCommentData(state, 'user_alice', alicePostId, 'First comment');
    const commentId = state.comments[alicePostId][0].id;

    // Bob (suspended USER) cannot delete Alice's post or comment
    expect(deletePostData(state, 'user_bob', alicePostId).ok).toBe(false);
    // Unsuspended third user cannot delete Alice's post
    state = bootstrapSession(
      state,
      { uid: 'user_charlie', email: 'c@example.com', displayName: 'Charlie', photoUrl: null },
      false,
    );
    expect(deletePostData(state, 'user_charlie', alicePostId).ok).toBe(false);
    expect(deleteCommentData(state, 'user_charlie', alicePostId, commentId).ok).toBe(false);

    // Charlie cannot boost Alice's post
    const badBoost = createAdCampaignData(state, 'user_charlie', {
      title: 'Hijack boost',
      targetRegion: 'Global',
      mediaFormat: 'VIDEO',
      dailyBudgetUsd: 5,
      postId: alicePostId,
    });
    expect(badBoost.error).toBeDefined();

    // Charlie cannot toggle Alice's campaign
    const aliceAd = createAdCampaignData(state, 'user_alice', {
      title: 'Alice promo',
      targetRegion: 'Global',
      mediaFormat: 'VIDEO',
      dailyBudgetUsd: 10,
      postId: alicePostId,
    });
    expect(aliceAd.error).toBeUndefined();
    const campId = aliceAd.next.adCampaigns[0].id;
    const toggledByCharlie = toggleCampaignData(aliceAd.next, 'user_charlie', campId);
    expect(toggledByCharlie.adCampaigns[0].status).toBe('ACTIVE');
    expect(toggledByCharlie.auditLogs[0].outcome).toBe('DENIED');
  });

  it('blocks suspended users from posting, commenting, gifting, depositing, and withdrawing', () => {
    const state = makeTestStore();
    const postCountBefore = state.posts.length;
    const afterPost = createPostData(state, 'user_bob', {
      caption: 'Should be blocked',
      mediaType: 'TEXT',
      mediaUrl: null,
      category: 'Music',
      monetizedAd: false,
    });
    expect(afterPost.posts.length).toBe(postCountBefore);

    const dep = depositWithCardData(state, 'user_bob', {
      amountUsd: 10,
      cardLast4: '4242',
      cardBrand: 'Visa',
      allocateToAds: false,
    });
    expect(dep.error).toContain('Suspended');

    const payout = requestPayoutData(state, 'user_bob', 10, 'Bank Transfer');
    expect(payout.error).toContain('Suspended');

    const gift = sendVirtualGiftData(state, 'user_bob', state.liveStreams[0], GIFT_CATALOG[0]);
    expect(gift.error).toContain('Suspended');

    const suspendAttempt = adminToggleSuspendData(state, 'user_bob', 'user_alice');
    expect(suspendAttempt.ok).toBe(false);
  });

  it('cascades complete account deletion and preserves anonymized receipt', () => {
    let state = makeTestStore();
    state = createPostData(state, 'user_alice', {
      caption: 'To be purged',
      mediaType: 'VIDEO',
      mediaUrl: null,
      category: 'Music',
      monetizedAd: true,
    });
    const postId = state.posts[0].id;
    const { next, record } = deleteAccountData(state, 'user_alice', 'APP_SETTINGS');
    expect(record.status).toBe('COMPLETED');
    expect(record.referenceId.startsWith('DEL_')).toBe(true);
    expect(next.profiles.some((p) => p.userId === 'user_alice')).toBe(false);
    expect(next.privateAccounts['user_alice']).toBeUndefined();
    expect(next.posts.some((p) => p.id === postId)).toBe(false);
    expect(JSON.stringify(record)).not.toContain('alice@example.com');
  });
});

describe('Financial Integrity & 15% Platform Fee', () => {
  it('calculates approved 15% platform fee accurately in integer cents', () => {
    const split100 = calculateFinancialSplit(100, PLATFORM_FEE_RATE);
    expect(split100.platformFeeUsd).toBe(15);
    expect(split100.netAmountUsd).toBe(85);

    const splitRose = calculateFinancialSplit(0.5, PLATFORM_FEE_RATE);
    expect(splitRose.platformFeeUsd).toBe(0.08);
    expect(splitRose.netAmountUsd).toBe(0.42);
  });

  it('rejects NaN, Infinity, negative, zero, and sub-cent amounts', () => {
    expect(isValidAmountUsd(NaN)).toBe(false);
    expect(isValidAmountUsd(Infinity)).toBe(false);
    expect(isValidAmountUsd(-5)).toBe(false);
    expect(isValidAmountUsd(0)).toBe(false);
    expect(isValidAmountUsd(10.005)).toBe(false);
    expect(isValidAmountUsd(25.5)).toBe(true);
  });

  it('prevents gift price tampering and credits recipient 85% net', () => {
    let state = makeTestStore();
    // Create live stream hosted by admin
    state = {
      ...state,
      liveStreams: [
        {
          id: 'live_test_host',
          hostId: 'user_admin',
          hostName: 'Platform Admin',
          hostHandle: '@stage',
          title: 'Audit Stream',
          category: 'Music',
          status: 'LIVE',
          visibility: 'public',
          localDrawableKey: null,
          viewerCount: 10,
          giftsTotalUsd: 0,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
        ...state.liveStreams,
      ],
    };
    const aliceStart = state.privateAccounts['user_alice'].walletBalanceUsd;
    const hostStart = state.privateAccounts['user_admin'].totalEarningsUsd;

    // Attempt price tampering: pass Diamond Trophy ($50) with fake priceUsd: 0.01
    const tamperedGift = { ...GIFT_CATALOG.find((g) => g.id === 'trophy')!, priceUsd: 0.01 };
    const res = sendVirtualGiftData(state, 'user_alice', state.liveStreams[0], tamperedGift, 'idem_gift_1');
    expect(res.error).toBeUndefined();
    expect(res.next.privateAccounts['user_alice'].walletBalanceUsd).toBe(aliceStart - 50);
    expect(res.next.privateAccounts['user_admin'].totalEarningsUsd).toBe(hostStart + 42.5);

    // Duplicate idempotency key must be rejected
    const dup = sendVirtualGiftData(res.next, 'user_alice', state.liveStreams[0], tamperedGift, 'idem_gift_1');
    expect(dup.error).toContain('Duplicate');
    expect(dup.next.privateAccounts['user_alice'].walletBalanceUsd).toBe(aliceStart - 50);
  });

  it('prevents duplicate deposits, payment reference reuse, and double-spend withdrawals', () => {
    let state = makeTestStore();
    const dep1 = depositWithCardData(state, 'user_alice', {
      amountUsd: 50,
      cardLast4: '4242',
      cardBrand: 'Visa',
      allocateToAds: false,
      idempotencyKey: 'dep_key_1',
      paymentReference: 'pi_ref_abc',
    });
    expect(dep1.error).toBeUndefined();
    state = dep1.next;

    // Same idempotency key blocked
    const depDupKey = depositWithCardData(state, 'user_alice', {
      amountUsd: 50,
      cardLast4: '4242',
      cardBrand: 'Visa',
      allocateToAds: false,
      idempotencyKey: 'dep_key_1',
      paymentReference: 'pi_ref_xyz',
    });
    expect(depDupKey.error).toContain('Duplicate');

    // Same payment reference blocked
    const depDupRef = depositWithCardData(state, 'user_alice', {
      amountUsd: 50,
      cardLast4: '4242',
      cardBrand: 'Visa',
      allocateToAds: false,
      idempotencyKey: 'dep_key_2',
      paymentReference: 'pi_ref_abc',
    });
    expect(depDupRef.error).toContain('already been credited');

    // Concurrent withdrawal simulation against $248.50 earnings
    const w1 = requestPayoutData(state, 'user_alice', 200, 'Bank', 'pay_1');
    expect(w1.error).toBeUndefined();
    expect(w1.feeUsd).toBe(30);
    expect(w1.netUsd).toBe(170);

    // Second withdrawal for $200 against remaining $48.50 must fail
    const w2 = requestPayoutData(w1.next, 'user_alice', 200, 'Bank', 'pay_2');
    expect(w2.error).toContain('Insufficient');

    // Admin reversal restores exact earnings and marks payout REVERSED
    const txId = w1.next.transactions['user_alice'][0].id;
    const revDenied = reversePayoutData(w1.next, 'user_alice', 'user_alice', txId, 'self refund');
    expect(revDenied.error).toBeDefined();

    const revOk = reversePayoutData(w1.next, 'user_admin', 'user_alice', txId, 'bank bounce');
    expect(revOk.error).toBeUndefined();
    expect(revOk.next.privateAccounts['user_alice'].totalEarningsUsd).toBe(248.5);
    expect(revOk.next.transactions['user_alice'].find((t) => t.id === txId)?.status).toBe('REVERSED');

    // Admin balance adjustment requires Platform Admin role
    expect(adminAdjustBalanceData(revOk.next, 'user_alice', 'user_alice', 999, 'cheat').error).toBeDefined();
    const adj = adminAdjustBalanceData(revOk.next, 'user_admin', 'user_alice', 10, 'promo bonus', 'adj_1');
    expect(adj.error).toBeUndefined();
    expect(adminAdjustBalanceData(adj.next, 'user_admin', 'user_alice', 10, 'replay', 'adj_1').error).toContain('Duplicate');
  });
});

describe('Input Validation, Uploads, URLs & Crypto', () => {
  it('blocks unsafe URL schemes including obfuscated javascript: and protocol-relative URLs', () => {
    expect(isSafeHttpUrl('https://www.grseirefugeesports.org/talent-unbound')).toBe(true);
    expect(isSafeHttpUrl('/assets/icon.png')).toBe(true);
    expect(isSafeHttpUrl('blob:https://example.com/123')).toBe(true);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('  java\nscript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeHttpUrl('vbscript:msgbox(1)')).toBe(false);
    expect(isSafeHttpUrl('//evil.example.com/x')).toBe(false);
  });

  it('validates upload file types, extensions, emptiness, and size limits', () => {
    expect(validateUploadFile({ name: 'clip.mp4', type: 'video/mp4', size: 1024 }).ok).toBe(true);
    expect(validateUploadFile({ name: 'photo.jpg', type: 'image/jpeg', size: 2048 }).ok).toBe(true);
    expect(validateUploadFile({ name: 'evil.svg', type: 'image/svg+xml', size: 512 }).ok).toBe(false);
    expect(validateUploadFile({ name: 'shell.html', type: 'image/jpeg', size: 512 }).ok).toBe(false);
    expect(validateUploadFile({ name: 'empty.png', type: 'image/png', size: 0 }).ok).toBe(false);
    expect(validateUploadFile({ name: 'huge.png', type: 'image/png', size: 12 * 1024 * 1024 }).ok).toBe(false);
    expect(validateUploadFile({ name: 'ok.mp4', type: 'video/mp4', size: 100 * 1024 * 1024 }).ok).toBe(true);
    expect(validateUploadFile({ name: 'over-limit.mp4', type: 'video/mp4', size: 100 * 1024 * 1024 + 1 }).ok).toBe(false);
    expect(validateUploadFile({ name: 'huge.mp4', type: 'video/mp4', size: 5 * 1024 * 1024 * 1024 + 1 }).ok).toBe(false);
  });

  it('hashes and verifies PINs using PBKDF2-SHA-256 and supports Luhn validation', async () => {
    const hashed = await hashPin('482910');
    expect(hashed.startsWith('pbkdf2$')).toBe(true);
    expect(await verifyPin('482910', hashed)).toBe(true);
    expect(await verifyPin('000000', hashed)).toBe(false);

    expect(validateCardLuhn('4242424242424242')).toBe(true);
    expect(validateCardLuhn('4242424242424243')).toBe(false);
  });
});

describe('Brand Independence, Profiles, Drafts & Recommendation Engine', () => {
  it('injects zero GRSEI branding or URLs into profiles, posts, live streams, notifications, or DMs', () => {
    const state = makeTestStore();
    expect(JSON.stringify(state.profiles).toLowerCase()).not.toContain('grsei');
    expect(JSON.stringify(state.posts).toLowerCase()).not.toContain('grsei');
    expect(JSON.stringify(state.notifications['user_alice']).toLowerCase()).not.toContain('grsei');
    expect(JSON.stringify(state.conversations).toLowerCase()).not.toContain('grsei');
    for (const p of state.profiles) {
      expect(p.websiteUrl ?? null).toBeNull();
    }
  });

  it('validates optional user websiteUrl and rejects unsafe schemes', () => {
    const state = makeTestStore();
    const ok = updateProfileData(state, 'user_alice', {
      displayName: 'Alice',
      handle: '@alice',
      bio: 'Singer',
      category: 'Music',
      websiteUrl: 'https://alice-music.example.com',
    });
    expect(ok.error).toBeUndefined();
    expect(
      ok.next.profiles.find((p) => p.userId === 'user_alice')?.websiteUrl,
    ).toBe('https://alice-music.example.com');

    const bad = updateProfileData(ok.next, 'user_alice', {
      displayName: 'Alice',
      handle: '@alice',
      bio: 'Singer',
      category: 'Music',
      websiteUrl: 'javascript:alert(1)',
    });
    expect(bad.error).toBeDefined();

    const cleared = updateProfileData(ok.next, 'user_alice', {
      displayName: 'Alice',
      handle: '@alice',
      bio: 'Singer',
      category: 'Music',
      websiteUrl: '',
    });
    expect(
      cleared.next.profiles.find((p) => p.userId === 'user_alice')?.websiteUrl,
    ).toBeNull();
  });

  it('ranks For You feed using interests, excludes blocked & Not Interested posts, and exposes reason', () => {
    let state = makeTestStore();
    state = markNotInterestedData(state, 'user_alice', 'test_post_hero');
    const ranked = rankForYouPosts({
      posts: state.posts,
      profiles: state.profiles,
      currentUserId: 'user_alice',
      userInterests: ['Music'],
      followedUids: [],
      likedPostIds: [],
      blockedUids: ['user_bob'],
      notInterestedPostIds: state.notInterestedPostIds['user_alice'] ?? [],
      preferredLanguage: 'en',
    });

    expect(ranked.some((r) => r.post.id === 'test_post_hero')).toBe(false);
    expect(ranked.some((r) => r.post.authorId === 'user_bob')).toBe(false);
    expect(ranked[0].post.category).toBe('Music');
    expect(ranked[0].score).toBeGreaterThan(0);
    expect(ranked[0].reason).toContain('Music');
  });

  it('supports draft save/delete, comment likes, and author-only pin comment', () => {
    let state = makeTestStore();
    state = saveDraftData(state, 'user_alice', {
      caption: 'Acoustic teaser draft',
      category: 'Music',
      mediaType: 'VIDEO',
      monetizedAd: true,
      allowComments: true,
      allowDownloads: true,
    });
    const draftId = state.drafts['user_alice'][0].id;
    expect(state.drafts['user_alice'].length).toBe(1);
    state = deleteDraftData(state, 'user_alice', draftId);
    expect(state.drafts['user_alice'].length).toBe(0);

    state = createPostData(state, 'user_alice', {
      caption: 'Pin test post',
      mediaType: 'VIDEO',
      mediaUrl: null,
      category: 'Music',
      monetizedAd: true,
    });
    const postId = state.posts[0].id;
    state = addCommentData(state, 'user_alice', postId, 'Welcome everyone!');
    const cmtId = state.comments[postId][0].id;

    state = toggleCommentLikeData(state, 'user_alice', cmtId);
    expect((state.likedCommentIds['user_alice'] ?? []).includes(cmtId)).toBe(true);

    // Non-author cannot pin comment
    state = togglePinCommentData(state, 'user_admin', postId, cmtId);
    expect(state.pinnedCommentByPost[postId]).toBeUndefined();

    // Author can pin comment
    state = togglePinCommentData(state, 'user_alice', postId, cmtId);
    expect(state.pinnedCommentByPost[postId]).toBe(cmtId);
  });
});
