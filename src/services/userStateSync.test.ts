import { describe, expect, it } from 'bun:test';
import { createInitialSeed } from '../data/store';
import { buildUserCloudState, mergeUserCloudState } from './userStateSync';

describe('Talent Unbound cloud state isolation', () => {
  it('stores only the signed-in creator data and strips financial or privileged fields', () => {
    const state = createInitialSeed();
    const baseProfile = state.profiles[0];
    state.profiles = [{
      ...baseProfile,
      id: 'user-1',
      userId: 'user-1',
      role: 'SUPER_ADMIN',
      suspended: true,
      isAdultVerified: true,
      verified: true,
      monetized: true,
    }];
    state.posts = [
      { ...state.posts[0], id: 'own-post', authorId: 'user-1' },
      { ...state.posts[0], id: 'other-post', authorId: 'user-2' },
    ];
    state.privateAccounts['user-1'] = {
      id: 'private-1',
      userId: 'user-1',
      email: 'creator@example.test',
      phone: null,
      twoFactorEnabled: true,
      twoFactorPinHash: 'hashed-pin',
      walletBalanceUsd: 900,
      adCreditUsd: 200,
      totalEarningsUsd: 700,
      cardLast4: '4242',
      cardBrand: 'Visa',
      payoutMethod: 'PAYPAL',
      smsAlertsEnabled: false,
      emailAlertsEnabled: true,
      preferredLanguage: 'en',
      blockedUids: [],
      createdAt: 1,
      updatedAt: 1,
    };

    const cloud = buildUserCloudState(state, 'user-1');
    const profile = cloud.profile as Record<string, unknown>;
    const privateAccount = cloud.privateAccount as Record<string, unknown>;

    expect(profile.role).toBe('CREATOR');
    expect(profile.suspended).toBe(false);
    expect(profile.verified).toBe(false);
    expect(profile.monetized).toBe(false);
    expect(privateAccount.walletBalanceUsd).toBe(0);
    expect(privateAccount.adCreditUsd).toBe(0);
    expect(privateAccount.totalEarningsUsd).toBe(0);
    expect(privateAccount.cardLast4).toBeNull();
    expect(privateAccount.twoFactorPinHash).toBeNull();
    expect(cloud.posts).toEqual([expect.objectContaining({ id: 'own-post' })]);
    expect(cloud.posts).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: 'other-post' })]));
    expect(cloud).not.toHaveProperty('transactions');
  });

  it('does not restore admin or verification flags from editable cloud JSON', () => {
    const state = createInitialSeed();
    const baseProfile = state.profiles[0];
    state.profiles = [{ ...baseProfile, id: 'user-1', userId: 'user-1', role: 'CREATOR', verified: false, monetized: false }];
    const merged = mergeUserCloudState(state, 'user-1', {
      profile: { ...baseProfile, id: 'user-1', userId: 'user-1', role: 'SUPER_ADMIN', suspended: false, verified: true, monetized: true },
    });
    const profile = merged.profiles.find((item) => item.userId === 'user-1');
    expect(profile?.role).toBe('CREATOR');
    expect(profile?.verified).toBe(false);
    expect(profile?.monetized).toBe(false);
  });
});
