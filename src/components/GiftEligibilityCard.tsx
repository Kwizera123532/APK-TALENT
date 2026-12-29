import { CheckCircle2, Gift, Lock, Trophy } from 'lucide-react';
import type { CreatorEarningsLedgerEntry, FollowerMilestoneConfig, VideoGiftRecord } from '../types/talent';
import {
  DEFAULT_FOLLOWER_MILESTONES,
  PARTNER_PROGRAM_MIN_FOLLOWERS,
  VIDEO_GIFT_MIN_FOLLOWERS,
  evaluateGiftEligibility,
  formatMoneyCents,
} from '../utils/videoGiftsUtils';

interface GiftEligibilityCardProps {
  followersCount: number;
  userId: string;
  suspended?: boolean;
  milestones?: FollowerMilestoneConfig[];
  achievedThresholds?: number[];
  giftsReceived?: VideoGiftRecord[];
  giftsSent?: VideoGiftRecord[];
  earningsLedger?: CreatorEarningsLedgerEntry[];
}

export function GiftEligibilityCard({
  followersCount,
  userId,
  suspended = false,
  milestones = DEFAULT_FOLLOWER_MILESTONES.map((m) => ({ ...m })),
  achievedThresholds = [],
  giftsReceived = [],
  giftsSent = [],
  earningsLedger = [],
}: GiftEligibilityCardProps) {
  const giftThreshold =
    milestones.find((m) => m.unlocksVideoGifts && m.active)?.threshold ?? VIDEO_GIFT_MIN_FOLLOWERS;
  const eligibility = evaluateGiftEligibility(followersCount, {
    thresholdRequired: giftThreshold,
    suspendedOverride: suspended,
  });

  const userLedger = earningsLedger.filter((e) => e.creatorId === userId);
  const pendingNetCents = userLedger
    .filter((e) => e.balanceBucket === 'PENDING')
    .reduce((sum, e) => sum + e.netCents, 0);
  const availableNetCents = userLedger
    .filter((e) => e.balanceBucket === 'AVAILABLE')
    .reduce((sum, e) => sum + e.netCents, 0);
  const totalGrossCents = userLedger
    .filter((e) => e.entryType === 'GIFT_EARNED')
    .reduce((sum, e) => sum + e.grossCents, 0);
  const totalPlatformFeesCents = userLedger
    .filter((e) => e.entryType === 'GIFT_EARNED')
    .reduce((sum, e) => sum + e.platformFeeCents, 0);
  const totalProviderFeesCents = userLedger
    .filter((e) => e.entryType === 'GIFT_EARNED')
    .reduce((sum, e) => sum + e.providerFeeCents, 0);

  return (
    <div className="rounded-xl border border-[#241638] bg-[#0e0717] p-4 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
              eligibility.eligible
                ? 'bg-[#10d981]/15 text-[#10d981]'
                : 'bg-[#a855f7]/15 text-[#a855f7]'
            }`}
          >
            {eligibility.eligible ? <Gift className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
          </div>
          <div>
            <h3 className="text-[14px] font-bold text-white">Video Gifts & Creator Support</h3>
            <p className="text-[11px] text-[#a89bb8]">
              Unlocks at {giftThreshold.toLocaleString()} genuine followers (separate from the{' '}
              {PARTNER_PROGRAM_MIN_FOLLOWERS.toLocaleString()}-follower Partner Program)
            </p>
          </div>
        </div>
        <span
          className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${
            eligibility.eligible
              ? 'border-[#10d981]/40 bg-[#10d981]/10 text-[#10d981]'
              : 'border-[#241638] bg-[#180e26] text-[#a89bb8]'
          }`}
        >
          {eligibility.eligible ? 'Unlocked' : 'Locked'}
        </span>
      </div>

      {/* Progress */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[12px]">
          <span className="text-[#a89bb8]">Authoritative followers</span>
          <span className="font-bold text-white tabular-nums">
            {eligibility.authoritativeFollowers.toLocaleString()} /{' '}
            {eligibility.thresholdRequired.toLocaleString()}
          </span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-[#180e26] border border-[#241638]">
          <div
            className={`h-full transition-all ${
              eligibility.eligible ? 'bg-[#10d981]' : 'bg-[#ec008c]'
            }`}
            style={{ width: `${eligibility.progressPercent}%` }}
          />
        </div>
        <p className="text-[11px] text-[#a89bb8]">
          {eligibility.eligible
            ? 'Your eligible videos display the Send Gift / Support Creator button.'
            : `${eligibility.remainingFollowers.toLocaleString()} more genuine followers required to unlock Video Gifts.`}
        </p>
      </div>

      {/* Milestones strip */}
      <div className="flex flex-wrap gap-1.5">
        {milestones
          .filter((m) => m.active)
          .sort((a, b) => a.threshold - b.threshold)
          .map((m) => {
            const hit =
              eligibility.authoritativeFollowers >= m.threshold ||
              achievedThresholds.includes(m.threshold);
            return (
              <span
                key={m.threshold}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-semibold tabular-nums ${
                  hit
                    ? 'border-[#10d981]/40 bg-[#10d981]/10 text-[#10d981]'
                    : 'border-[#241638] bg-[#180e26] text-[#a89bb8]'
                }`}
              >
                {hit ? <CheckCircle2 className="h-3 w-3" /> : <Trophy className="h-3 w-3" />}
                {m.threshold.toLocaleString()}
              </span>
            );
          })}
      </div>

      {/* Earnings ledger summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 border-t border-[#241638]">
        <div className="rounded-lg border border-[#241638] bg-[#180e26] p-2.5">
          <p className="text-[10px] text-[#a89bb8]">Pending net</p>
          <p className="mt-0.5 text-[13px] font-bold text-white tabular-nums">
            {formatMoneyCents(pendingNetCents)}
          </p>
        </div>
        <div className="rounded-lg border border-[#241638] bg-[#180e26] p-2.5">
          <p className="text-[10px] text-[#a89bb8]">Available net</p>
          <p className="mt-0.5 text-[13px] font-bold text-[#10d981] tabular-nums">
            {formatMoneyCents(availableNetCents)}
          </p>
        </div>
        <div className="rounded-lg border border-[#241638] bg-[#180e26] p-2.5">
          <p className="text-[10px] text-[#a89bb8]">Gross gifts</p>
          <p className="mt-0.5 text-[13px] font-bold text-white tabular-nums">
            {formatMoneyCents(totalGrossCents)}
          </p>
        </div>
        <div className="rounded-lg border border-[#241638] bg-[#180e26] p-2.5">
          <p className="text-[10px] text-[#a89bb8]">Fees (15% + PayPal)</p>
          <p className="mt-0.5 text-[13px] font-bold text-[#a89bb8] tabular-nums">
            {formatMoneyCents(totalPlatformFeesCents + totalProviderFeesCents)}
          </p>
        </div>
      </div>

      {/* Recent gift history */}
      <div className="space-y-2 border-t border-[#241638] pt-3">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold text-white">Gifts Received ({giftsReceived.length})</span>
          <span className="text-[#a89bb8]">Gifts Sent ({giftsSent.length})</span>
        </div>
        {giftsReceived.length === 0 ? (
          <p className="text-[11px] text-[#a89bb8]">
            No verified Video Gifts received yet. Earnings appear here only after confirmed payment capture.
          </p>
        ) : (
          <div className="space-y-1.5 max-h-40 overflow-y-auto">
            {giftsReceived.slice(0, 6).map((g) => (
              <div
                key={g.id}
                className="flex items-center justify-between rounded-lg border border-[#241638] bg-[#180e26] px-2.5 py-2 text-[11px]"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-white truncate">
                    {g.giftName} · {g.senderName}
                  </p>
                  <p className="text-[10px] text-[#a89bb8]">{g.status}</p>
                </div>
                <span className="font-bold text-[#10d981] tabular-nums shrink-0 ml-2">
                  +{formatMoneyCents(g.creatorNetCents, g.currency)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
