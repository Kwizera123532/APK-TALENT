import { Bell, CheckCircle2, Gift, Plus, Trash2, Trophy, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  CreatorEarningsLedgerEntry,
  FollowerMilestoneConfig,
  GiftEligibilityEvent,
  NotificationDeliveryLog,
  PublicProfile,
  VideoGiftCatalogItem,
  VideoGiftRecord,
} from '../../types/talent';
import {
  DEFAULT_FOLLOWER_MILESTONES,
  VIDEO_GIFT_MIN_FOLLOWERS,
  evaluateGiftEligibility,
  formatMoneyCents,
} from '../../utils/videoGiftsUtils';

interface IntegrationReadiness {
  paypalConfigured?: boolean;
  paypalEnv?: string;
  paypalWebhookIdConfigured?: boolean;
  livePaymentsFlag?: boolean;
  livePaymentsEnabled?: boolean;
  fcmPushConfigured?: boolean;
  missingForPayments?: string[];
  missingForPush?: string[];
}

interface AdminGiftsAndNotificationsProps {
  mode: 'gifts' | 'milestones' | 'push';
  isSuperAdmin: boolean;
  profiles: PublicProfile[];
  giftCatalog: VideoGiftCatalogItem[];
  videoGiftRecords: VideoGiftRecord[];
  creatorEarningsLedger: CreatorEarningsLedgerEntry[];
  giftEligibilityHistory: GiftEligibilityEvent[];
  followerMilestones: FollowerMilestoneConfig[];
  notificationDeliveries: NotificationDeliveryLog[];
  onUpsertGift?: (item: {
    id: string;
    name: string;
    description: string;
    imageUrl: string | null;
    iconKey: string;
    animationType: VideoGiftCatalogItem['animationType'];
    priceCents: number;
    currency: string;
    active: boolean;
    sortOrder: number;
  }) => { error?: string } | void;
  onDeleteGift?: (giftId: string) => void;
  onUpdateMilestone?: (milestone: FollowerMilestoneConfig) => void;
}

export function AdminGiftsAndNotifications({
  mode,
  isSuperAdmin,
  profiles,
  giftCatalog,
  videoGiftRecords,
  creatorEarningsLedger,
  giftEligibilityHistory,
  followerMilestones,
  notificationDeliveries,
  onUpsertGift,
  onDeleteGift,
  onUpdateMilestone,
}: AdminGiftsAndNotificationsProps) {
  const [readiness, setReadiness] = useState<IntegrationReadiness | null>(null);
  const [giftId, setGiftId] = useState('');
  const [giftName, setGiftName] = useState('');
  const [giftDesc, setGiftDesc] = useState('');
  const [giftImageUrl, setGiftImageUrl] = useState('');
  const [giftPriceUsd, setGiftPriceUsd] = useState('');
  const [giftCurrency, setGiftCurrency] = useState('USD');
  const [giftAnim, setGiftAnim] = useState<VideoGiftCatalogItem['animationType']>('pulse');
  const [giftActive, setGiftActive] = useState(true);
  const [giftError, setGiftError] = useState<string | null>(null);
  const [giftSaved, setGiftSaved] = useState<string | null>(null);

  const [newMilestoneThreshold, setNewMilestoneThreshold] = useState('');
  const [newMilestoneLabel, setNewMilestoneLabel] = useState('');

  useEffect(() => {
    let alive = true;
    fetch('/api/integrations/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: IntegrationReadiness | null) => {
        if (alive && d) setReadiness(d);
      })
      .catch(() => {
        if (alive) setReadiness(null);
      });
    return () => {
      alive = false;
    };
  }, []);

  if (!isSuperAdmin) {
    return (
      <div className="rounded-xl border border-[#f43f5e]/40 bg-[#0e0717] p-6 text-center">
        <p className="text-[13px] font-semibold text-[#f43f5e]">
          SUPER_ADMIN access is required to manage Video Gifts, Milestones, and Push Delivery.
        </p>
      </div>
    );
  }

  const handleSaveGift = (e: React.FormEvent) => {
    e.preventDefault();
    setGiftError(null);
    setGiftSaved(null);
    const parsedPrice = Number(giftPriceUsd);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0.5) {
      setGiftError('Enter an explicit price of at least $0.50 (no default prices are invented).');
      return;
    }
    const res = onUpsertGift?.({
      id: giftId || giftName.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
      name: giftName,
      description: giftDesc,
      imageUrl: giftImageUrl.trim() || null,
      iconKey: 'gift',
      animationType: giftAnim,
      priceCents: Math.round(parsedPrice * 100),
      currency: giftCurrency.trim().toUpperCase() || 'USD',
      active: giftActive,
      sortOrder: giftCatalog.length,
    });
    if (res && res.error) {
      setGiftError(res.error);
      return;
    }
    setGiftSaved('Gift saved to catalog.');
    setGiftId('');
    setGiftName('');
    setGiftDesc('');
    setGiftImageUrl('');
    setGiftPriceUsd('');
  };

  const StatusRow = ({ ok, label, detail }: { ok: boolean; label: string; detail: string }) => (
    <div className="flex items-center justify-between rounded-lg border border-[#241638] bg-[#180e26] px-3 py-2 text-[12px]">
      <div>
        <p className="font-semibold text-white">{label}</p>
        <p className="text-[11px] text-[#a89bb8]">{detail}</p>
      </div>
      <span
        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold ${
          ok
            ? 'border-[#10d981]/40 bg-[#10d981]/10 text-[#10d981]'
            : 'border-[#ffb800]/40 bg-[#ffb800]/10 text-[#ffb800]'
        }`}
      >
        {ok ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
        {ok ? 'Connected' : 'Paused'}
      </span>
    </div>
  );

  if (mode === 'milestones') {
    const milestones =
      followerMilestones.length > 0
        ? followerMilestones
        : DEFAULT_FOLLOWER_MILESTONES.map((m) => ({ ...m }));
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-[#241638] bg-[#0e0717] p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-[#ffb800]" />
            <h3 className="text-[14px] font-bold text-white">Configurable Follower Milestones</h3>
          </div>
          <p className="text-[12px] text-[#a89bb8]">
            Each milestone fires exactly once per creator. The Video Gifts unlock milestone is kept strictly separate from the 10,000-follower Partner Program.
          </p>
          <div className="space-y-2">
            {milestones.map((m) => (
              <div
                key={m.threshold}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#241638] bg-[#180e26] px-3 py-2.5 text-[12px]"
              >
                <div>
                  <p className="font-bold text-white tabular-nums">
                    {m.threshold.toLocaleString()} followers
                  </p>
                  <p className="text-[11px] text-[#a89bb8]">{m.label}</p>
                </div>
                <div className="flex items-center gap-2">
                  {m.unlocksVideoGifts && (
                    <span className="rounded border border-[#ec008c]/40 bg-[#ec008c]/10 px-2 py-0.5 text-[10px] font-bold text-[#ec008c]">
                      Unlocks Video Gifts
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onUpdateMilestone?.({ ...m, active: !m.active })}
                    className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      m.active
                        ? 'border-[#10d981]/40 bg-[#10d981]/10 text-[#10d981]'
                        : 'border-[#241638] bg-[#0e0717] text-[#a89bb8]'
                    }`}
                  >
                    {m.active ? 'Active' : 'Disabled'}
                  </button>
                </div>
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const t = Math.round(Number(newMilestoneThreshold));
              if (!Number.isFinite(t) || t < 1) return;
              onUpdateMilestone?.({
                threshold: t,
                label: newMilestoneLabel.trim() || `${t.toLocaleString()} Followers`,
                unlocksVideoGifts: false,
                active: true,
                sortOrder: milestones.length + 1,
              });
              setNewMilestoneThreshold('');
              setNewMilestoneLabel('');
            }}
            className="flex flex-wrap gap-2 pt-2 border-t border-[#241638]"
          >
            <input
              type="number"
              min={1}
              value={newMilestoneThreshold}
              onChange={(e) => setNewMilestoneThreshold(e.target.value)}
              placeholder="Threshold (e.g. 2500)"
              className="flex-1 min-w-[140px] rounded-lg border border-[#241638] bg-[#180e26] px-3 py-2 text-[12px] text-white outline-none focus:border-[#ec008c]"
            />
            <input
              type="text"
              value={newMilestoneLabel}
              onChange={(e) => setNewMilestoneLabel(e.target.value)}
              placeholder="Milestone label"
              className="flex-1 min-w-[180px] rounded-lg border border-[#241638] bg-[#180e26] px-3 py-2 text-[12px] text-white outline-none focus:border-[#ec008c]"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#ec008c] px-3.5 py-2 text-[12px] font-bold text-white cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </form>
        </div>

        {/* Eligibility history */}
        <div className="rounded-xl border border-[#241638] bg-[#0e0717] p-4 space-y-3">
          <h4 className="text-[13px] font-bold text-white">
            Creator Gift Eligibility & Unlock History ({giftEligibilityHistory.length})
          </h4>
          {giftEligibilityHistory.length === 0 ? (
            <p className="text-[12px] text-[#a89bb8]">No eligibility state transitions recorded yet.</p>
          ) : (
            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {giftEligibilityHistory.map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-center justify-between rounded-lg border border-[#241638] bg-[#180e26] px-3 py-2 text-[11px]"
                >
                  <div>
                    <p className="font-semibold text-white">{ev.reason}</p>
                    <p className="text-[10px] text-[#a89bb8] font-mono">{ev.userId}</p>
                  </div>
                  <span
                    className={`rounded border px-2 py-0.5 text-[10px] font-bold ${
                      ev.nextEligible
                        ? 'border-[#10d981]/40 bg-[#10d981]/10 text-[#10d981]'
                        : 'border-[#f43f5e]/40 bg-[#f43f5e]/10 text-[#f43f5e]'
                    }`}
                  >
                    {ev.nextEligible ? 'Unlocked' : 'Locked'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (mode === 'push') {
    const counts = {
      SENT: notificationDeliveries.filter((d) => d.status === 'SENT').length,
      FAILED: notificationDeliveries.filter((d) => d.status === 'FAILED').length,
      INVALID_TOKEN: notificationDeliveries.filter((d) => d.status === 'INVALID_TOKEN').length,
      SKIPPED_NO_CREDENTIALS: notificationDeliveries.filter((d) => d.status === 'SKIPPED_NO_CREDENTIALS').length,
    };
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-[#241638] bg-[#0e0717] p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#2da8ff]" />
            <h3 className="text-[14px] font-bold text-white">Push Notification Readiness (FCM HTTP v1)</h3>
          </div>
          <StatusRow
            ok={Boolean(readiness?.fcmPushConfigured)}
            label="FCM HTTP v1 Credentials"
            detail={
              readiness?.fcmPushConfigured
                ? 'FCM_SERVICE_ACCOUNT_JSON is configured on the server.'
                : 'Missing FCM_SERVICE_ACCOUNT_JSON — in-app notifications still work normally.'
            }
          />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
            <div className="rounded-lg border border-[#241638] bg-[#180e26] p-3">
              <p className="text-[10px] text-[#a89bb8]">Sent</p>
              <p className="text-[18px] font-bold text-[#10d981] tabular-nums">{counts.SENT}</p>
            </div>
            <div className="rounded-lg border border-[#241638] bg-[#180e26] p-3">
              <p className="text-[10px] text-[#a89bb8]">Failed</p>
              <p className="text-[18px] font-bold text-[#f43f5e] tabular-nums">{counts.FAILED}</p>
            </div>
            <div className="rounded-lg border border-[#241638] bg-[#180e26] p-3">
              <p className="text-[10px] text-[#a89bb8]">Invalid tokens</p>
              <p className="text-[18px] font-bold text-[#ffb800] tabular-nums">{counts.INVALID_TOKEN}</p>
            </div>
            <div className="rounded-lg border border-[#241638] bg-[#180e26] p-3">
              <p className="text-[10px] text-[#a89bb8]">Paused (no key)</p>
              <p className="text-[18px] font-bold text-[#a89bb8] tabular-nums">
                {counts.SKIPPED_NO_CREDENTIALS}
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-[#241638] bg-[#0e0717] p-4 space-y-2">
          <h4 className="text-[13px] font-bold text-white">
            Recent Notification Deliveries ({notificationDeliveries.length})
          </h4>
          {notificationDeliveries.length === 0 ? (
            <p className="text-[12px] text-[#a89bb8]">No delivery events recorded yet.</p>
          ) : (
            <div className="space-y-1.5 max-h-72 overflow-y-auto">
              {notificationDeliveries.slice(0, 40).map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#241638] bg-[#180e26] px-3 py-2 text-[11px]"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-white truncate">{d.dedupKey}</p>
                    <p className="text-[10px] text-[#a89bb8]">
                      Channel: {d.channel} · Attempts: {d.attempts}
                      {d.errorMessage ? ` · ${d.errorMessage}` : ''}
                    </p>
                  </div>
                  <span className="shrink-0 rounded border border-[#241638] bg-[#0e0717] px-2 py-0.5 text-[10px] font-semibold text-white">
                    {d.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Default mode: 'gifts'
  const eligibleCreators = profiles.filter((p) =>
    evaluateGiftEligibility(p.followersCount, {
      thresholdRequired: VIDEO_GIFT_MIN_FOLLOWERS,
      suspendedOverride: Boolean(p.suspended),
    }).eligible,
  );
  const completedGifts = videoGiftRecords.filter((g) => g.status === 'COMPLETED');
  const reversedGifts = videoGiftRecords.filter((g) =>
    ['REFUNDED', 'DISPUTED', 'REVERSED'].includes(g.status),
  );
  const totalGrossCents = completedGifts.reduce((s, g) => s + g.grossCents, 0);
  const totalPlatformFeeCents = completedGifts.reduce((s, g) => s + g.platformFeeCents, 0);
  const totalProviderFeeCents = completedGifts.reduce((s, g) => s + g.providerFeeCents, 0);

  return (
    <div className="space-y-4">
      {/* Honest connection status */}
      <div className="rounded-xl border border-[#241638] bg-[#0e0717] p-4 space-y-2.5">
        <h3 className="text-[14px] font-bold text-white">PayPal Merchant & Webhook Status</h3>
        <StatusRow
          ok={Boolean(readiness?.paypalConfigured)}
          label={`PayPal API Credentials (${readiness?.paypalEnv ?? 'unconfigured'})`}
          detail="PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET stay strictly server-side."
        />
        <StatusRow
          ok={Boolean(readiness?.paypalWebhookIdConfigured)}
          label="PayPal Webhook Signature Verification"
          detail="Requires TU_PAYPAL_WEBHOOK_ID to verify webhooks via PayPal's verify endpoint."
        />
        <StatusRow
          ok={Boolean(readiness?.livePaymentsEnabled)}
          label="Live Video Gift Processing"
          detail={
            readiness?.livePaymentsEnabled
              ? 'Live payments enabled.'
              : `Paused — missing: ${(readiness?.missingForPayments ?? ['PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET', 'TU_PAYPAL_WEBHOOK_ID', 'TU_LIVE_PAYMENTS_ENABLED=true']).join(', ')}`
          }
        />
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-[#241638] bg-[#0e0717] p-3.5">
          <p className="text-[11px] text-[#a89bb8]">Eligible creators (1,000+)</p>
          <p className="mt-1 text-[20px] font-bold text-white tabular-nums">{eligibleCreators.length}</p>
        </div>
        <div className="rounded-xl border border-[#241638] bg-[#0e0717] p-3.5">
          <p className="text-[11px] text-[#a89bb8]">Verified gift gross</p>
          <p className="mt-1 text-[20px] font-bold text-white tabular-nums">
            {formatMoneyCents(totalGrossCents)}
          </p>
        </div>
        <div className="rounded-xl border border-[#241638] bg-[#0e0717] p-3.5">
          <p className="text-[11px] text-[#a89bb8]">Platform fee (15%)</p>
          <p className="mt-1 text-[20px] font-bold text-[#ec008c] tabular-nums">
            {formatMoneyCents(totalPlatformFeeCents)}
          </p>
        </div>
        <div className="rounded-xl border border-[#241638] bg-[#0e0717] p-3.5">
          <p className="text-[11px] text-[#a89bb8]">PayPal fees / Reversals</p>
          <p className="mt-1 text-[20px] font-bold text-[#a89bb8] tabular-nums">
            {formatMoneyCents(totalProviderFeeCents)} · {reversedGifts.length}
          </p>
        </div>
      </div>

      {/* Gift Catalog CRUD (zero invented prices) */}
      <div className="rounded-xl border border-[#241638] bg-[#0e0717] p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Gift className="h-4 w-4 text-[#ec008c]" />
          <h3 className="text-[14px] font-bold text-white">Video Gift Catalog (Super Admin Pricing)</h3>
        </div>
        <p className="text-[12px] text-[#a89bb8]">
          No gift prices are pre-invented. Add active gifts and explicit USD/ISO pricing here before creators can receive Video Gifts.
        </p>

        <form onSubmit={handleSaveGift} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          <input
            type="text"
            value={giftName}
            onChange={(e) => setGiftName(e.target.value)}
            placeholder="Gift name"
            required
            className="rounded-lg border border-[#241638] bg-[#180e26] px-3 py-2 text-[12px] text-white outline-none focus:border-[#ec008c]"
          />
          <input
            type="number"
            step="0.01"
            min="0.50"
            value={giftPriceUsd}
            onChange={(e) => setGiftPriceUsd(e.target.value)}
            placeholder="Price (e.g. 2.00)"
            required
            className="rounded-lg border border-[#241638] bg-[#180e26] px-3 py-2 text-[12px] text-white outline-none focus:border-[#ec008c]"
          />
          <input
            type="text"
            maxLength={3}
            value={giftCurrency}
            onChange={(e) => setGiftCurrency(e.target.value.toUpperCase())}
            placeholder="Currency (USD)"
            className="rounded-lg border border-[#241638] bg-[#180e26] px-3 py-2 text-[12px] text-white outline-none focus:border-[#ec008c]"
          />
          <input
            type="text"
            value={giftDesc}
            onChange={(e) => setGiftDesc(e.target.value)}
            placeholder="Short description"
            className="rounded-lg border border-[#241638] bg-[#180e26] px-3 py-2 text-[12px] text-white outline-none focus:border-[#ec008c]"
          />
          <input
            type="url"
            value={giftImageUrl}
            onChange={(e) => setGiftImageUrl(e.target.value)}
            placeholder="HTTPS artwork URL (optional)"
            className="rounded-lg border border-[#241638] bg-[#180e26] px-3 py-2 text-[12px] text-white outline-none focus:border-[#ec008c]"
          />
          <div className="flex items-center gap-2">
            <select
              value={giftAnim}
              onChange={(e) => setGiftAnim(e.target.value as VideoGiftCatalogItem['animationType'])}
              className="flex-1 rounded-lg border border-[#241638] bg-[#180e26] px-2.5 py-2 text-[12px] text-white outline-none"
            >
              <option value="pulse">Pulse</option>
              <option value="float">Float</option>
              <option value="burst">Burst</option>
              <option value="spark">Spark</option>
              <option value="none">None</option>
            </select>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-[#a89bb8]">
              <input
                type="checkbox"
                checked={giftActive}
                onChange={(e) => setGiftActive(e.target.checked)}
              />
              Active
            </label>
          </div>
          <div className="sm:col-span-2 lg:col-span-3 flex items-center gap-3">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#ec008c] px-4 py-2 text-[12px] font-bold text-white cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Save Gift
            </button>
            {giftError && <span className="text-[11px] text-[#f43f5e]">{giftError}</span>}
            {giftSaved && <span className="text-[11px] text-[#10d981]">{giftSaved}</span>}
          </div>
        </form>

        {giftCatalog.length === 0 ? (
          <p className="text-[12px] text-[#a89bb8] border-t border-[#241638] pt-3">
            No Video Gifts configured yet.
          </p>
        ) : (
          <div className="space-y-1.5 border-t border-[#241638] pt-3">
            {giftCatalog.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-[#241638] bg-[#180e26] px-3 py-2 text-[12px]"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-white truncate">
                    {item.name} ·{' '}
                    <span className="tabular-nums text-[#10d981]">
                      {formatMoneyCents(item.priceCents, item.currency)}
                    </span>
                  </p>
                  <p className="text-[10px] text-[#a89bb8]">
                    {item.active ? 'Active' : 'Inactive'} · {item.animationType} · id: {item.id}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteGift?.(item.id)}
                  className="rounded-md border border-[#241638] bg-[#0e0717] p-1.5 text-[#a89bb8] hover:text-[#f43f5e] cursor-pointer"
                  aria-label={`Delete ${item.name}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Gift transactions & Creator Earnings Ledger */}
      <div className="rounded-xl border border-[#241638] bg-[#0e0717] p-4 space-y-2.5">
        <h4 className="text-[13px] font-bold text-white">
          Video Gift Transactions & Reconciliation ({videoGiftRecords.length})
        </h4>
        {videoGiftRecords.length === 0 ? (
          <p className="text-[12px] text-[#a89bb8]">
            No gift transactions recorded yet. Only verified PayPal captures appear here.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11px]">
              <thead>
                <tr className="border-b border-[#241638] text-[#a89bb8]">
                  <th className="py-2 pr-3">Gift</th>
                  <th className="py-2 pr-3">Recipient</th>
                  <th className="py-2 pr-3">Gross</th>
                  <th className="py-2 pr-3">Fee (15%)</th>
                  <th className="py-2 pr-3">PayPal</th>
                  <th className="py-2 pr-3">Net</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {videoGiftRecords.map((r) => (
                  <tr key={r.id} className="border-b border-[#241638]/60 text-white">
                    <td className="py-2 pr-3 font-semibold">{r.giftName}</td>
                    <td className="py-2 pr-3">{r.recipientName}</td>
                    <td className="py-2 pr-3 tabular-nums">{formatMoneyCents(r.grossCents, r.currency)}</td>
                    <td className="py-2 pr-3 tabular-nums text-[#ec008c]">
                      {formatMoneyCents(r.platformFeeCents, r.currency)}
                    </td>
                    <td className="py-2 pr-3 tabular-nums text-[#a89bb8]">
                      {formatMoneyCents(r.providerFeeCents, r.currency)}
                    </td>
                    <td className="py-2 pr-3 tabular-nums text-[#10d981]">
                      {formatMoneyCents(r.creatorNetCents, r.currency)}
                    </td>
                    <td className="py-2 font-mono">{r.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-[11px] text-[#a89bb8] pt-1">
          Append-only Creator Earnings Ledger entries: <span className="font-bold text-white">{creatorEarningsLedger.length}</span>
        </p>
      </div>
    </div>
  );
}
