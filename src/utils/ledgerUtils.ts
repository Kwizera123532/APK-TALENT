import { PLATFORM_FEE_RATE, type WalletTransaction } from '../types/talent';

export const STORY_TTL_MS = 24 * 60 * 60 * 1000;

const ALLOWED_STORY_EXT_RE = /\.(jpg|jpeg|png|webp|gif|mp4|webm|mov)$/i;

/**
 * Validates a private storage object path before deletion or signing.
 * Prevents path traversal, bucket escape, empty segments, and unexpected file types.
 */
export function isValidStoryStoragePath(
  rawPath: string | null | undefined,
  expectedOwnerUid?: string,
): boolean {
  if (!rawPath || typeof rawPath !== 'string') return false;
  if (/[\u0000-\u001F\u007F]/.test(rawPath)) return false;
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed.length > 260) return false;
  if (trimmed.startsWith('/') || trimmed.includes('\\') || trimmed.includes('//')) return false;
  if (trimmed.includes('..') || trimmed.includes('?') || trimmed.includes('#')) return false;
  const segments = trimmed.split('/');
  if (segments.length < 2 || segments.some((s) => !s || s === '.')) return false;
  if (expectedOwnerUid && segments[0] !== expectedOwnerUid) return false;
  return ALLOWED_STORY_EXT_RE.test(segments[segments.length - 1]);
}

export interface WithdrawalFeeBreakdown {
  grossAmountUsd: number;
  platformFeeRate: number;
  platformFeeUsd: number;
  providerFeeUsd: number;
  netToCreatorUsd: number;
}

/**
 * Computes transparent withdrawal fee breakdown:
 * Talent Unbound 15% platform service fee is disclosed separately from any external payment-provider fee.
 */
export function computeWithdrawalFeeBreakdown(
  grossAmountUsd: number,
  platformFeeRate = PLATFORM_FEE_RATE,
  providerFeeUsd = 0,
): WithdrawalFeeBreakdown {
  const grossCents = Math.max(0, Math.round(grossAmountUsd * 100));
  const platformFeeCents = Math.round(grossCents * platformFeeRate);
  const providerFeeCents = Math.max(0, Math.round(providerFeeUsd * 100));
  const netCents = Math.max(0, grossCents - platformFeeCents - providerFeeCents);
  return {
    grossAmountUsd: grossCents / 100,
    platformFeeRate,
    platformFeeUsd: platformFeeCents / 100,
    providerFeeUsd: providerFeeCents / 100,
    netToCreatorUsd: netCents / 100,
  };
}

export interface WalletLedgerSummary {
  availableDepositsUsd: number;
  pendingWithdrawalsUsd: number;
  completedWithdrawalsUsd: number;
  giftsReceivedNetUsd: number;
  soundRewardsNetUsd: number;
  platformFeesUsd: number;
  totalNetEarningsUsd: number;
}

/**
 * Computes deterministic, cent-accurate wallet summary metrics from transaction records.
 */
export function computeWalletLedgerSummary(
  transactions: WalletTransaction[],
): WalletLedgerSummary {
  let depositsCents = 0;
  let spentCents = 0;
  let giftsNetCents = 0;
  let soundRewardsNetCents = 0;
  let platformFeesCents = 0;
  let pendingPayoutCents = 0;
  let completedPayoutCents = 0;

  for (const tx of transactions) {
    const amountCents = Math.round((tx.amountUsd ?? 0) * 100);
    const feeCents = Math.round((tx.platformFeeUsd ?? 0) * 100);
    const netCents = Math.round((tx.netAmountUsd ?? tx.amountUsd ?? 0) * 100);

    switch (tx.type) {
      case 'DEPOSIT':
        if (tx.status === 'COMPLETED') depositsCents += amountCents;
        break;
      case 'GIFT_SENT':
      case 'SOUND_CAMPAIGN_FUND':
        if (tx.status === 'COMPLETED') spentCents += amountCents;
        break;
      case 'GIFT_EARNED':
        if (tx.status === 'COMPLETED') giftsNetCents += netCents;
        break;
      case 'SOUND_REWARD':
        if (tx.status === 'COMPLETED') soundRewardsNetCents += netCents;
        break;
      case 'PLATFORM_FEE':
        if (tx.status === 'COMPLETED') platformFeesCents += amountCents;
        break;
      case 'PAYOUT':
        if (tx.status === 'PENDING') {
          pendingPayoutCents += amountCents;
          platformFeesCents += feeCents;
        } else if (tx.status === 'COMPLETED') {
          completedPayoutCents += amountCents;
          platformFeesCents += feeCents;
        }
        break;
      case 'ADMIN_ADJUSTMENT':
        if (tx.status === 'COMPLETED' && tx.description.includes('(+')) {
          depositsCents += amountCents;
        } else if (tx.status === 'COMPLETED' && tx.description.includes('(-')) {
          spentCents += amountCents;
        }
        break;
      default:
        break;
    }
  }

  return {
    availableDepositsUsd: Math.max(0, depositsCents - spentCents) / 100,
    pendingWithdrawalsUsd: pendingPayoutCents / 100,
    completedWithdrawalsUsd: completedPayoutCents / 100,
    giftsReceivedNetUsd: giftsNetCents / 100,
    soundRewardsNetUsd: soundRewardsNetCents / 100,
    platformFeesUsd: platformFeesCents / 100,
    totalNetEarningsUsd: (giftsNetCents + soundRewardsNetCents) / 100,
  };
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  const normA = a.trim().toLowerCase();
  const normB = b.trim().toLowerCase();
  if (normA.length === 0 || normA.length !== normB.length) return false;
  let diff = 0;
  for (let i = 0; i < normA.length; i++) {
    diff |= normA.charCodeAt(i) ^ normB.charCodeAt(i);
  }
  return diff === 0;
}

export async function computeHmacSha256Hex(
  secret: string,
  payload: string,
): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  return bytesToHex(new Uint8Array(sig));
}

export async function verifyHmacSha256Signature(
  secret: string,
  payload: string,
  receivedHex: string,
): Promise<boolean> {
  if (!secret || !receivedHex) return false;
  const expected = await computeHmacSha256Hex(secret, payload);
  return timingSafeEqualHex(expected, receivedHex);
}

export function deduplicateWebhookEvent(
  processedEventIds: string[],
  eventId: string,
  maxWindow = 500,
): { duplicate: boolean; nextIds: string[] } {
  const clean = eventId.trim();
  if (!clean) return { duplicate: true, nextIds: processedEventIds };
  if (processedEventIds.includes(clean)) {
    return { duplicate: true, nextIds: processedEventIds };
  }
  return {
    duplicate: false,
    nextIds: [clean, ...processedEventIds].slice(0, maxWindow),
  };
}
