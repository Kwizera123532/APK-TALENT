import { describe, expect, it } from 'bun:test';
import {
  addStoryData,
  bootstrapSession,
  createInitialSeed,
  createPostData,
  loadStore,
  saveStore,
  pruneExpiredStoriesData,
  registerAccountData,
  sendVirtualGiftData,
  startLiveStreamData,
  type TalentStoreData,
} from '../data/store';
import {
  adminChangeRoleData,
  adminModerateContentData,
  adminToggleSuspendData,
  deleteAccountData,
  verifyAccountPasswordData,
} from '../data/storeSecurity';
import {
  adminResolveReportData,
  depositWithCardData,
  requestPayoutData,
  submitReportData,
} from '../data/storeStudio';
import {
  TALENT_UNBOUND_EMAIL_SENDER,
  TALENT_UNBOUND_SUPABASE_PROJECT_REF,
  TALENT_UNBOUND_SUPABASE_URL,
  getFeatureGates,
  isDedicatedTalentUnboundSupabaseUrl,
  looksLikeServiceRoleKey,
} from '../lib/supabaseConfig';
import { GIFT_CATALOG } from '../types/talent';
import {
  STORY_TTL_MS,
  computeHmacSha256Hex,
  computeWalletLedgerSummary,
  computeWithdrawalFeeBreakdown,
  deduplicateWebhookEvent,
  isValidStoryStoragePath,
  verifyHmacSha256Signature,
} from '../utils/ledgerUtils';

function toBase64Url(str: string): string {
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function seedTwoUsers(): { store: TalentStoreData; adminUid: string; creatorUid: string } {
  let store = createInitialSeed();
  store = bootstrapSession(
    store,
    {
      uid: 'usr_super_admin',
      email: 'sebastien@grseirefugeesports.org',
      displayName: 'Platform Admin',
      photoUrl: null,
    },
    false,
    '@platformadmin',
    { verifiedBootstrapRole: 'SUPER_ADMIN' },
  );
  store = bootstrapSession(
    store,
    {
      uid: 'usr_creator_1',
      email: 'creator1@example.com',
      displayName: 'Amina Creator',
      photoUrl: null,
    },
    false,
    '@aminacreator',
  );
  return { store, adminUid: 'usr_super_admin', creatorUid: 'usr_creator_1' };
}

describe('Supabase Isolation & Safe Defaults', () => {
  it('never persists Supabase identity, posts, wallet balances or transactions as localStorage authority', () => {
    const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const values = new Map<string, string>();
    const fakeStorage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); },
    };
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: fakeStorage,
    });

    try {
      const seed = createInitialSeed();
      const contaminated = {
        ...seed,
        session: { uid: 'user-1', email: 'private@example.com', displayName: 'Private', expiresAt: Date.now() + 60_000 } as any,
        authCredentialsByEmail: { 'private@example.com': 'must-not-persist' },
        profiles: [{ userId: 'user-1', displayName: 'Private' }] as any,
        privateAccounts: { 'user-1': { walletBalanceUsd: 999, twoFactorPinHash: 'must-not-persist' } } as any,
        locationByUid: { 'user-1': 'private-location' },
        posts: [{ id: 'local-post', caption: 'not-authoritative' }] as any,
        offlinePosts: [{ id: 'offline-post' }] as any,
        transactions: { 'user-1': [{ id: 'local-transaction', amount: 999 }] } as any,
        processedPaymentReferences: ['local-payment-ref'],
        processedIdempotencyKeys: ['local-idempotency-key'],
        premiumSubscriptions: { 'user-1': { status: 'active' } } as any,
        coinWallets: { 'user-1': { balance: 999 } } as any,
        coinLedger: [{ id: 'local-coin-ledger', amount: 999 }] as any,
        bankWithdrawals: [{ id: 'local-withdrawal', amount: 999 }] as any,
        adCampaigns: [{ id: 'local-campaign' }] as any,
      } as unknown as TalentStoreData;

      saveStore(contaminated);
      const persisted = JSON.parse([...values.values()][0]) as TalentStoreData;
      expect(persisted.session).toBeNull();
      expect(JSON.stringify(persisted.authCredentialsByEmail)).toBe('{}');
      expect(JSON.stringify(persisted.profiles)).toBe('[]');
      expect(JSON.stringify(persisted.privateAccounts)).toBe('{}');
      expect(JSON.stringify(persisted.locationByUid)).toBe('{}');
      expect(JSON.stringify(persisted.posts)).toBe('[]');
      expect(JSON.stringify(persisted.offlinePosts)).toBe('[]');
      expect(JSON.stringify(persisted.transactions)).toBe('{}');
      expect(JSON.stringify(persisted.processedPaymentReferences)).toBe('[]');
      expect(JSON.stringify(persisted.processedIdempotencyKeys)).toBe('[]');
      expect(JSON.stringify(persisted.premiumSubscriptions)).toBe('{}');
      expect(JSON.stringify(persisted.coinWallets)).toBe('{}');
      expect(JSON.stringify(persisted.coinLedger)).toBe('[]');
      expect(JSON.stringify(persisted.bankWithdrawals)).toBe('[]');
      expect(JSON.stringify(persisted.adCampaigns)).toBe('[]');

      const restored = loadStore();
      expect(restored.session).toBeNull();
      expect(JSON.stringify(restored.posts)).toBe('[]');
      expect(JSON.stringify(restored.transactions)).toBe('{}');
      expect(JSON.stringify(restored.coinWallets)).toBe('{}');
      expect(JSON.stringify(restored.coinLedger)).toBe('[]');
      expect(JSON.stringify(restored.bankWithdrawals)).toBe('[]');
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(globalThis, 'localStorage', originalDescriptor);
      } else {
        delete (globalThis as any).localStorage;
      }
    }
  });

  it('pins Talent Unbound strictly to project zrrswraouvjceoacrkhw', () => {
    expect(TALENT_UNBOUND_SUPABASE_PROJECT_REF).toBe('zrrswraouvjceoacrkhw');
    expect(TALENT_UNBOUND_SUPABASE_URL).toBe('https://zrrswraouvjceoacrkhw.supabase.co');
    expect(TALENT_UNBOUND_EMAIL_SENDER).toBe('TALENT UNBOUND <noreply@grseirefugeesports.org>');
    expect(isDedicatedTalentUnboundSupabaseUrl('https://zrrswraouvjceoacrkhw.supabase.co')).toBe(true);
    expect(isDedicatedTalentUnboundSupabaseUrl('https://sppegdlvstfbhovhparh.supabase.co')).toBe(false);
    expect(isDedicatedTalentUnboundSupabaseUrl('https://evil.example.com')).toBe(false);
  });

  it('detects service_role keys safely using base64url JWT inspection', () => {
    expect(looksLikeServiceRoleKey('sb_secret_abc1234567890')).toBe(true);
    const servicePayload = toBase64Url(JSON.stringify({ role: 'service_role' }));
    expect(looksLikeServiceRoleKey(`eyJhbGciOiJIUzI1NiJ9.${servicePayload}.sig`)).toBe(true);
    const anonPayload = toBase64Url(JSON.stringify({ role: 'anon' }));
    expect(looksLikeServiceRoleKey(`eyJhbGciOiJIUzI1NiJ9.${anonPayload}.sig`)).toBe(false);
  });

  it('keeps live money movement and live streaming disabled by default', () => {
    const gates = getFeatureGates();
    expect(gates.livePaymentsEnabled).toBe(false);
    expect(gates.livePayoutsEnabled).toBe(false);
    expect(gates.liveStreamingEnabled).toBe(false);
  });
});

describe('24-Hour Story Expiration & Storage Path Validation', () => {
  it('validates private story storage paths and blocks traversal', () => {
    expect(isValidStoryStoragePath('usr_123/story-abc.mp4', 'usr_123')).toBe(true);
    expect(isValidStoryStoragePath('usr_123/sub/clip.jpg', 'usr_123')).toBe(true);
    expect(isValidStoryStoragePath('../other/story.mp4', 'usr_123')).toBe(false);
    expect(isValidStoryStoragePath('usr_999/story.mp4', 'usr_123')).toBe(false);
    expect(isValidStoryStoragePath('/usr_123/story.mp4', 'usr_123')).toBe(false);
    expect(isValidStoryStoragePath('usr_123/story.svg', 'usr_123')).toBe(false);
    expect(isValidStoryStoragePath('usr_123/a\\b.mp4', 'usr_123')).toBe(false);
  });

  it('automatically prunes expired stories (>24h) and logs batch cleanup', () => {
    let { store, creatorUid } = seedTwoUsers();
    store = addStoryData(store, creatorUid, 'Fresh story');
    expect(store.stories.length).toBe(1);

    const freshNow = store.stories[0].createdAt;
    // Before 24h TTL: untouched and idempotent
    const before = pruneExpiredStoriesData(store, freshNow + STORY_TTL_MS - 1000);
    expect(before.removedCount).toBe(0);
    expect(before.next.stories.length).toBe(1);
    expect(before.next.storyCleanupLogs.length).toBe(0);

    // At/after 24h TTL: removed and recorded
    const after = pruneExpiredStoriesData(store, freshNow + STORY_TTL_MS + 1000);
    expect(after.removedCount).toBe(1);
    expect(after.next.stories.length).toBe(0);
    expect(after.next.storyCleanupLogs.length).toBe(1);
    expect(after.next.storyCleanupLogs[0].storiesRemoved).toBe(1);
  });
});

describe('Wallet Ledger, 15% Fee Breakdown & Webhook Security', () => {
  it('separates 15% platform service fee from external provider fee on withdrawals', () => {
    const split = computeWithdrawalFeeBreakdown(100, 0.15, 2.5);
    expect(split.grossAmountUsd).toBe(100);
    expect(split.platformFeeUsd).toBe(15);
    expect(split.providerFeeUsd).toBe(2.5);
    expect(split.netToCreatorUsd).toBe(82.5);
  });

  it('computes deterministic wallet summary across deposits, gifts, fees, and pending payouts', () => {
    let { store, adminUid, creatorUid } = seedTwoUsers();
    store = depositWithCardData(store, adminUid, {
      amountUsd: 50,
      cardLast4: '4242',
      cardBrand: 'Visa',
      allocateToAds: false,
      idempotencyKey: 'dep_1',
    }).next;

    const liveRes = startLiveStreamData(store, creatorUid, 'Evening Show', 'Music');
    store = liveRes.next;
    const stream = store.liveStreams[0];
    const crown = GIFT_CATALOG.find((g) => g.id === 'crown')!; // $20.00
    const giftRes = sendVirtualGiftData(store, adminUid, stream, crown, 'gift_1');
    expect(giftRes.error).toBeUndefined();
    store = giftRes.next;

    // Duplicate gift idempotency key is rejected
    const dupRes = sendVirtualGiftData(store, adminUid, stream, crown, 'gift_1');
    expect(dupRes.error).toBeDefined();

    // Creator requests $10 payout from $17.00 net earnings
    const payoutRes = requestPayoutData(store, creatorUid, 10, 'M-Pesa', 'pay_1');
    expect(payoutRes.error).toBeUndefined();
    expect(payoutRes.feeUsd).toBe(1.5);
    expect(payoutRes.netUsd).toBe(8.5);
    store = payoutRes.next;

    const creatorSummary = computeWalletLedgerSummary(store.transactions[creatorUid] ?? []);
    expect(creatorSummary.giftsReceivedNetUsd).toBe(17);
    expect(creatorSummary.pendingWithdrawalsUsd).toBe(10);
    expect(creatorSummary.platformFeesUsd).toBe(4.5); // $3.00 gift fee + $1.50 payout fee
  });

  it('verifies HMAC-SHA256 webhook signatures and rejects replays', async () => {
    const secret = 'test-webhook-signing-secret';
    const payload = JSON.stringify({ event_id: 'evt_101', amount: 25 });
    const validSig = await computeHmacSha256Hex(secret, payload);
    expect(await verifyHmacSha256Signature(secret, payload, validSig)).toBe(true);
    expect(await verifyHmacSha256Signature(secret, payload, 'deadbeef')).toBe(false);
    expect(await verifyHmacSha256Signature(secret, `${payload} `, validSig)).toBe(false);

    const first = deduplicateWebhookEvent([], 'evt_101');
    expect(first.duplicate).toBe(false);
    const replay = deduplicateWebhookEvent(first.nextIds, 'evt_101');
    expect(replay.duplicate).toBe(true);
  });
});

describe('Admin RBAC, Content Moderation & Report Workflows', () => {
  it('blocks self-role modification and unauthorized role changes', () => {
    const { store, adminUid, creatorUid } = seedTwoUsers();
    const selfAttempt = adminChangeRoleData(store, adminUid, adminUid, 'USER');
    expect(selfAttempt.ok).toBe(false);

    const nonAdminAttempt = adminChangeRoleData(store, creatorUid, adminUid, 'USER');
    expect(nonAdminAttempt.ok).toBe(false);

    const allowed = adminChangeRoleData(store, adminUid, creatorUid, 'MODERATOR');
    expect(allowed.ok).toBe(true);
    expect(allowed.next.profiles.find((p) => p.userId === creatorUid)?.role).toBe('MODERATOR');
  });

  it('supports moderator content removal/restore and blocks ordinary users', () => {
    let { store, adminUid, creatorUid } = seedTwoUsers();
    store = createPostData(store, creatorUid, {
      caption: 'My live clip',
      mediaType: 'VIDEO',
      mediaUrl: null,
      category: 'Music',
      monetizedAd: false,
    });
    const postId = store.posts[0].id;

    // Creator cannot moderate own/other content through admin endpoint
    const denied = adminModerateContentData(store, creatorUid, 'POST', postId, 'REMOVE', 'test');
    expect(denied.ok).toBe(false);

    // Admin removes and restores cleanly with audit trail
    const removed = adminModerateContentData(store, adminUid, 'POST', postId, 'REMOVE', 'Copyright claim');
    expect(removed.ok).toBe(true);
    expect(removed.next.posts[0].removedByModeration).toBe(true);

    const restored = adminModerateContentData(removed.next, adminUid, 'POST', postId, 'RESTORE', 'Cleared review');
    expect(restored.ok).toBe(true);
    expect(restored.next.posts[0].removedByModeration).toBe(false);
  });

  it('tracks report category, assigned moderator, and resolution notes', () => {
    let { store, adminUid, creatorUid } = seedTwoUsers();
    store = submitReportData(store, creatorUid, 'USER', creatorUid, 'Suspicious spam link', 'SPAM');
    const reportId = store.reports[0].id;
    expect(store.reports[0].category).toBe('SPAM');

    const resolved = adminResolveReportData(store, adminUid, reportId, {
      status: 'DISMISSED',
      resolutionNotes: 'False positive verified',
    });
    const r = resolved.reports[0];
    expect(r.status).toBe('DISMISSED');
    expect(r.assignedModeratorId).toBe(adminUid);
    expect(r.resolutionNotes).toBe('False positive verified');
  });

  it('prevents lower roles from suspending admins', () => {
    const { store, adminUid, creatorUid } = seedTwoUsers();
    const denied = adminToggleSuspendData(store, creatorUid, adminUid);
    expect(denied.ok).toBe(false);
  });
});

describe('Password-Verified Account Deletion', () => {
  it('verifies password before account deletion and cascades owned records', async () => {
    const reg = await registerAccountData(createInitialSeed(), {
      displayName: 'Delete Me',
      handle: '@deleteme',
      email: 'delete@example.com',
      password: 'StrongPassword#2026',
    });
    expect(reg.error).toBeUndefined();
    const uid = reg.uid!;

    const wrongPw = await verifyAccountPasswordData(reg.next, uid, 'WrongPassword');
    expect(wrongPw.ok).toBe(false);

    const rightPw = await verifyAccountPasswordData(reg.next, uid, 'StrongPassword#2026');
    expect(rightPw.ok).toBe(true);

    let state = addStoryData(reg.next, uid, 'Temporary story');
    state = createPostData(state, uid, {
      caption: 'Will be deleted',
      mediaType: 'PHOTO',
      mediaUrl: null,
      category: 'Dance',
      monetizedAd: false,
    });

    const del = deleteAccountData(state, uid, 'APP_SETTINGS');
    expect(del.record.status).toBe('COMPLETED');
    expect(del.next.session).toBeNull();
    expect(del.next.profiles.some((p) => p.userId === uid)).toBe(false);
    expect(del.next.posts.some((p) => p.authorId === uid)).toBe(false);
    expect(del.next.stories.some((s) => s.authorId === uid)).toBe(false);
    expect(Object.keys(del.next.authCredentialsByEmail).length).toBe(0);
  });
});
