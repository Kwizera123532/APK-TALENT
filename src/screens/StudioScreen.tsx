import {
  ArrowLeft,
  BookOpen,
  ChevronRight,
  CreditCard,
  Megaphone,
  Pause,
  Play,
  Radio,
  ReceiptText,
  Settings,
  Shield,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Trophy,
  Users,
  Video,
  Wallet,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { CreatorAvatar } from '../components/MediaHelpers';
import type { AppStrings } from '../i18n/appStrings';
import {
  OFFICIAL_APP_ICON,
  type AdCampaign,
  type AuditLogEntry,
  type ModerationReport,
  type PrivateAccount,
  type PublicProfile,
  type SocialPost,
  type UserRole,
  type WalletTransaction,
} from '../types/talent';
import {
  ROLE_LABELS,
  canAccessAdminConsole,
  canManageRoles,
  canViewAuditLogs,
} from '../utils/securityPolicy';
import { formatCompactCount } from '../utils/securityUtils';

interface StudioScreenProps {
  strings: AppStrings;
  isAdminUser: boolean;
  myProfile: PublicProfile | null;
  privateAccount: PrivateAccount | null;
  myPosts: SocialPost[];
  allProfiles: PublicProfile[];
  campaigns: AdCampaign[];
  transactions: WalletTransaction[];
  reports: ModerationReport[];
  auditLogs?: AuditLogEntry[];
  onDepositCard: (
    cardNumber: string,
    expiry: string,
    cvv: string,
    amountUsd: number,
    allocateToAds: boolean,
  ) => void;
  onCreateAdCampaign: (
    title: string,
    targetRegion: string,
    mediaFormat: 'VIDEO' | 'PHOTO' | 'BOTH',
    dailyBudgetUsd: number,
    postId: string | null,
  ) => void;
  onToggleCampaign: (campaignId: string) => void;
  onRequestPayout: (amountUsd: number, method: string) => void;
  onActivateMonetization: () => void;
  onAdminVerifyCreator: (targetUid: string, verified: boolean) => void;
  onAdminResolveReport: (reportId: string) => void;
  onAdminChangeRole?: (targetUid: string, role: UserRole) => void;
  onAdminToggleSuspend?: (targetUid: string) => void;
  onOpenLiveStudio: () => void;
  onOpenSettings: () => void;
}

const CHART_DATA: Record<'7D' | '30D' | '90D' | '1Y', { pct: string; trend: string; points: number[] }> = {
  '7D': { pct: '12.7%', trend: '+2.1%', points: [38, 42, 39, 51, 56, 63, 76] },
  '30D': { pct: '14.2%', trend: '+4.8%', points: [25, 34, 46, 44, 58, 72, 84] },
  '90D': { pct: '16.9%', trend: '+6.3%', points: [20, 29, 38, 52, 61, 79, 92] },
  '1Y': { pct: '19.4%', trend: '+9.5%', points: [14, 24, 39, 55, 68, 82, 95] },
};

export function StudioScreen({
  strings,
  isAdminUser,
  myProfile,
  privateAccount,
  myPosts,
  allProfiles,
  campaigns,
  transactions,
  reports,
  auditLogs = [],
  onDepositCard,
  onCreateAdCampaign,
  onToggleCampaign,
  onRequestPayout,
  onActivateMonetization,
  onAdminVerifyCreator,
  onAdminResolveReport,
  onAdminChangeRole,
  onAdminToggleSuspend,
  onOpenLiveStudio,
  onOpenSettings,
}: StudioScreenProps) {
  const [view, setView] = useState<'dashboard' | 'advertise' | 'admin'>('dashboard');
  const [range, setRange] = useState<'7D' | '30D' | '90D' | '1Y'>('7D');
  const [showDeposit, setShowDeposit] = useState(false);
  const [showCreateAd, setShowCreateAd] = useState(false);
  const [showWithdraw, setShowWithdraw] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState<WalletTransaction | null>(null);

  // Card deposit form
  const [cardNumber, setCardNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvv, setCvv] = useState('');
  const [depositAmt, setDepositAmt] = useState('25');
  const [toAds, setToAds] = useState(true);

  // Ad campaign form
  const [adTitle, setAdTitle] = useState('');
  const [adRegion, setAdRegion] = useState('Global');
  const [adFormat, setAdFormat] = useState<'VIDEO' | 'PHOTO' | 'BOTH'>('VIDEO');
  const [adBudget, setAdBudget] = useState('15');
  const [adPostId, setAdPostId] = useState<string>('');

  // Payout form
  const [payoutAmt, setPayoutAmt] = useState('50');
  const [payoutMethod, setPayoutMethod] = useState('M-Pesa / Mobile Money');

  const chart = CHART_DATA[range];
  const svgW = 300;
  const svgH = 90;
  const coords = chart.points.map((v, i) => {
    const x = (i / (chart.points.length - 1)) * svgW;
    const y = svgH - (v / 100) * (svgH - 12) - 6;
    return `${x},${y}`;
  });
  const polyline = coords.join(' ');
  const areaPath = `M 0,${svgH} L ${coords.join(' L ')} L ${svgW},${svgH} Z`;

  const displayViews = Math.max(myProfile?.totalViews ?? 0, 5800000);
  const displayFollowers = Math.max(myProfile?.followersCount ?? 0, 68400);
  const walletBalance = privateAccount?.totalEarningsUsd ?? privateAccount?.walletBalanceUsd ?? 248.5;
  const progressPct = 78;

  if (view === 'advertise') {
    const adTypes = [
      {
        title: 'Sponsored Video Ads',
        subtitle: 'Promote your brand',
        icon: Video,
        accent: 'bg-[#7c3aed]/25 text-[#c084fc]',
        format: 'VIDEO' as const,
      },
      {
        title: 'Branded Challenges',
        subtitle: 'Engage the community',
        icon: Users,
        accent: 'bg-[#6366f1]/25 text-[#a5b4fc]',
        format: 'BOTH' as const,
      },
      {
        title: 'Brand Promotions',
        subtitle: 'Showcase your product',
        icon: Megaphone,
        accent: 'bg-[#f43f5e]/25 text-[#fda4af]',
        format: 'PHOTO' as const,
      },
      {
        title: 'Creator Partnerships',
        subtitle: 'Work with top creators',
        icon: Sparkles,
        accent: 'bg-[#ec008c]/25 text-[#ff79c6]',
        format: 'VIDEO' as const,
      },
    ];

    return (
      <div className="min-h-full w-full overflow-y-auto bg-black pb-28 text-white no-scrollbar">
        <div className="flex items-center justify-between px-4 pt-5 pb-3">
          <button
            type="button"
            onClick={() => setView('dashboard')}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="font-display text-lg font-bold">Advertise</h1>
          <div className="w-9" />
        </div>

        <div className="space-y-4 px-4">
          {/* Glowing Purple Megaphone Hero */}
          <div className="relative overflow-hidden rounded-[26px] border border-[#a855f7]/35 tu-header-glow p-6 text-center">
            <div className="mx-auto mb-3 flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-tr from-[#6d28d9] to-[#ec008c] tu-glow-icon">
              <Megaphone className="h-10 w-10 text-white" />
            </div>
            <h2 className="font-display text-xl font-extrabold text-white">
              Advertise with Talent Unbound
            </h2>
            <p className="mt-1 text-xs text-[#d8c8eb]">
              Reach a global audience with powerful ads
            </p>
            <p className="mt-2 text-xs font-semibold text-[#ff79c6]">
              Ad Credit: ${(privateAccount?.adCreditUsd ?? 0).toFixed(2)}
            </p>
            <button
              type="button"
              onClick={() => setShowCreateAd(true)}
              className="mt-4 h-12 w-full rounded-2xl bg-[#ec008c] font-display text-sm font-bold text-white tu-glow-pink transition hover:bg-[#ff1b99] cursor-pointer"
            >
              Create Ad Campaign
            </button>
            <button
              type="button"
              onClick={() => {
                setToAds(true);
                setShowDeposit(true);
              }}
              className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#d8b4fe] hover:underline cursor-pointer"
            >
              <CreditCard className="h-3.5 w-3.5" />
              <span>{strings.depositCardBtn}</span>
            </button>
          </div>

          {/* Ad Types */}
          <div>
            <h3 className="mb-2.5 font-display text-sm font-bold text-white">
              Ad Types
            </h3>
            <div className="space-y-2.5">
              {adTypes.map((item) => (
                <button
                  key={item.title}
                  type="button"
                  onClick={() => {
                    setAdTitle(item.title);
                    setAdFormat(item.format);
                    setShowCreateAd(true);
                  }}
                  className="flex w-full items-center gap-3 rounded-2xl tu-card-purple p-3.5 text-left transition hover:border-[#ec008c]/60 cursor-pointer"
                >
                  <span
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${item.accent}`}
                  >
                    <item.icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-sm font-bold text-white">
                      {item.title}
                    </p>
                    <p className="text-xs text-[#a89bb8]">{item.subtitle}</p>
                  </div>
                  <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
                </button>
              ))}
            </div>
          </div>

          {/* Active Campaigns */}
          {campaigns.length > 0 && (
            <div className="space-y-2 pt-2">
              <h3 className="font-display text-sm font-bold text-white">
                Active Campaigns ({campaigns.length})
              </h3>
              {campaigns.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-3 rounded-2xl tu-card-purple p-3.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-white">
                      {c.title}
                    </p>
                    <p className="text-[11px] text-[#a89bb8]">
                      {c.targetRegion} · ${c.dailyBudgetUsd}/day · {c.impressions} views
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onToggleCampaign(c.id)}
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full cursor-pointer ${
                      c.status === 'ACTIVE'
                        ? 'bg-[#ec008c]/20 text-[#ff79c6]'
                        : 'bg-white/10 text-white/70'
                    }`}
                  >
                    {c.status === 'ACTIVE' ? (
                      <Pause className="h-4 w-4" />
                    ) : (
                      <Play className="h-4 w-4" />
                    )}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Shared Modals */}
        {renderModals()}
      </div>
    );
  }

  function renderModals() {
    return (
      <>
        {showDeposit && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 sm:items-center sm:p-4">
            <div className="w-full max-w-md space-y-3 rounded-t-3xl border border-[#a855f7]/35 bg-[#12091e] p-5 text-white sm:rounded-3xl">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-bold">
                  {strings.depositCardBtn}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowDeposit(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <input
                value={cardNumber}
                onChange={(e) => setCardNumber(e.target.value)}
                placeholder="Card Number (Luhn verified)"
                className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-sm outline-none"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={expiry}
                  onChange={(e) => setExpiry(e.target.value)}
                  placeholder="MM/YY"
                  className="rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-sm outline-none"
                />
                <input
                  value={cvv}
                  onChange={(e) => setCvv(e.target.value)}
                  placeholder="CVV"
                  className="rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-sm outline-none"
                />
              </div>
              <input
                type="number"
                min="1"
                value={depositAmt}
                onChange={(e) => setDepositAmt(e.target.value)}
                placeholder="Amount USD"
                className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-sm outline-none"
              />
              <label className="flex items-center gap-2 text-xs text-[#d8c8eb] cursor-pointer">
                <input
                  type="checkbox"
                  checked={toAds}
                  onChange={(e) => setToAds(e.target.checked)}
                  className="accent-[#ec008c]"
                />
                <span>Allocate to Ad Credit</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  onDepositCard(
                    cardNumber,
                    expiry,
                    cvv,
                    Number(depositAmt) || 0,
                    toAds,
                  );
                  setShowDeposit(false);
                }}
                className="h-12 w-full rounded-2xl bg-[#ec008c] font-display text-sm font-bold text-white cursor-pointer"
              >
                Confirm Deposit
              </button>
            </div>
          </div>
        )}

        {showCreateAd && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 sm:items-center sm:p-4">
            <div className="w-full max-w-md space-y-3 rounded-t-3xl border border-[#a855f7]/35 bg-[#12091e] p-5 text-white sm:rounded-3xl">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-bold">
                  Create Ad Campaign
                </h3>
                <button
                  type="button"
                  onClick={() => setShowCreateAd(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <input
                value={adTitle}
                onChange={(e) => setAdTitle(e.target.value)}
                placeholder="Campaign Title"
                className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-sm outline-none"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={adRegion}
                  onChange={(e) => setAdRegion(e.target.value)}
                  placeholder="Region (e.g. Global)"
                  className="rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-sm outline-none"
                />
                <input
                  type="number"
                  min="1"
                  value={adBudget}
                  onChange={(e) => setAdBudget(e.target.value)}
                  placeholder="Daily Budget $"
                  className="rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-sm outline-none"
                />
              </div>
              <div className="flex gap-2">
                {(['VIDEO', 'PHOTO', 'BOTH'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setAdFormat(fmt)}
                    className={`flex-1 rounded-xl py-2 text-xs font-bold cursor-pointer ${
                      adFormat === fmt
                        ? 'bg-[#ec008c] text-white'
                        : 'bg-white/10 text-white/70'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
              {myPosts.length > 0 && (
                <select
                  value={adPostId}
                  onChange={(e) => setAdPostId(e.target.value)}
                  className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-sm text-white outline-none"
                >
                  <option value="">Boost general profile</option>
                  {myPosts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.caption.slice(0, 40)}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={() => {
                  onCreateAdCampaign(
                    adTitle || 'Global Boost',
                    adRegion || 'Global',
                    adFormat,
                    Number(adBudget) || 5,
                    adPostId || null,
                  );
                  setShowCreateAd(false);
                }}
                className="h-12 w-full rounded-2xl bg-[#ec008c] font-display text-sm font-bold text-white cursor-pointer"
              >
                Launch Campaign
              </button>
            </div>
          </div>
        )}

        {showWithdraw && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 sm:items-center sm:p-4">
            <div className="w-full max-w-md space-y-3 rounded-t-3xl border border-[#a855f7]/35 bg-[#12091e] p-5 text-white sm:rounded-3xl">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-bold">
                  Withdraw Earnings
                </h3>
                <button
                  type="button"
                  onClick={() => setShowWithdraw(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="text-xs text-[#a89bb8]">
                Available: ${walletBalance.toFixed(2)}
              </p>
              <input
                type="number"
                min="1"
                step="0.01"
                value={payoutAmt}
                onChange={(e) => setPayoutAmt(e.target.value)}
                className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-sm outline-none"
              />
              {Number(payoutAmt) >= 1 && (
                <div className="rounded-xl border border-[#a855f7]/25 bg-[#1a1029] px-3 py-2.5 text-[11px] space-y-1.5">
                  <div className="flex justify-between text-white/90">
                    <span>Gross withdrawal</span>
                    <span className="tabular-nums font-semibold">
                      ${Number(payoutAmt).toFixed(2)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[#a89bb8]">
                    <span>Platform service fee (15%)</span>
                    <span className="tabular-nums">
                      -${(Math.round(Number(payoutAmt) * 15) / 100).toFixed(2)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[#a89bb8]">
                    <span>Payment-provider fee</span>
                    <span>Separate (provider)</span>
                  </div>
                  <div className="flex justify-between border-t border-white/10 pt-1.5 font-bold text-[#10d981]">
                    <span>Estimated net payout</span>
                    <span className="tabular-nums">
                      ${(Number(payoutAmt) - Math.round(Number(payoutAmt) * 15) / 100).toFixed(2)}
                    </span>
                  </div>
                </div>
              )}
              <input
                value={payoutMethod}
                onChange={(e) => setPayoutMethod(e.target.value)}
                className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-sm outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  onRequestPayout(Number(payoutAmt) || 0, payoutMethod);
                  setShowWithdraw(false);
                }}
                className="h-12 w-full rounded-2xl bg-[#ec008c] font-display text-sm font-bold text-white cursor-pointer"
              >
                Request Payout
              </button>
            </div>
          </div>
        )}

        {selectedReceipt && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
            <div className="w-full max-w-sm space-y-3 rounded-3xl border border-[#a855f7]/35 bg-[#12091e] p-5 text-white">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <ReceiptText className="h-5 w-5 text-[#ff79c6]" />
                  <h3 className="font-display text-base font-bold">
                    Transaction Receipt
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedReceipt(null)}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#a89bb8]">Reference ID</span>
                  <span className="font-mono text-white/90">{selectedReceipt.id}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#a89bb8]">Type</span>
                  <span className="font-bold text-white">{selectedReceipt.type}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#a89bb8]">Status</span>
                  <span
                    className={`font-bold ${
                      selectedReceipt.status === 'COMPLETED'
                        ? 'text-[#10d981]'
                        : selectedReceipt.status === 'PENDING'
                          ? 'text-[#ffb800]'
                          : 'text-[#fda4af]'
                    }`}
                  >
                    {selectedReceipt.status}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#a89bb8]">Gross amount</span>
                  <span className="tabular-nums font-semibold">
                    ${selectedReceipt.amountUsd.toFixed(2)}
                  </span>
                </div>
                {typeof selectedReceipt.platformFeeUsd === 'number' && (
                  <div className="flex justify-between">
                    <span className="text-[#a89bb8]">Platform service fee (15%)</span>
                    <span className="tabular-nums text-[#fda4af]">
                      -${selectedReceipt.platformFeeUsd.toFixed(2)}
                    </span>
                  </div>
                )}
                {selectedReceipt.type === 'PAYOUT' && (
                  <div className="flex justify-between">
                    <span className="text-[#a89bb8]">Payment-provider fee</span>
                    <span className="text-[#a89bb8]">Separate</span>
                  </div>
                )}
                {typeof selectedReceipt.netAmountUsd === 'number' && (
                  <div className="flex justify-between border-t border-white/10 pt-2 font-bold text-[#10d981]">
                    <span>Net amount</span>
                    <span className="tabular-nums">
                      ${selectedReceipt.netAmountUsd.toFixed(2)}
                    </span>
                  </div>
                )}
                <p className="rounded-xl bg-[#1a1029] p-2.5 text-[11px] text-[#d8c8eb]">
                  {selectedReceipt.description}
                </p>
                <p className="text-[10px] text-[#7c6f8e]">
                  {new Date(selectedReceipt.createdAt).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                className="h-10 w-full rounded-xl bg-[#ec008c] text-xs font-bold text-white cursor-pointer"
              >
                Close Receipt
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="min-h-full w-full overflow-y-auto bg-black pb-28 text-white no-scrollbar">
      {/* Header matching Creator Dashboard */}
      <div className="flex items-center justify-between px-4 pt-5 pb-3">
        <div className="w-9" />
        <h1 className="font-display text-lg font-bold">Creator Dashboard</h1>
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
          aria-label="Settings"
        >
          <Settings className="h-5 w-5" />
        </button>
      </div>

      <div className="space-y-4 px-4">
        {/* Creator Identity Row */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <CreatorAvatar
              name={myProfile?.displayName || 'Talent Unbound'}
              avatarUrl={myProfile?.avatarUrl || OFFICIAL_APP_ICON}
              size={52}
              isLiveRing
            />
            <div className="min-w-0">
              <p className="truncate font-display text-base font-extrabold text-white">
                {myProfile?.displayName || 'Talent Unbound'}
              </p>
              <span className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-[#9333ea]/30 px-2.5 py-0.5 text-[10px] font-bold text-[#e9d5ff]">
                <ShieldCheck className="h-3 w-3 text-[#2da8ff]" />
                {myProfile?.verified ? 'Verified Creator' : 'Creator Pro'}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setView('advertise')}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-gradient-to-r from-[#ec008c] to-[#9333ea] px-3 py-1.5 text-[11px] font-bold text-white cursor-pointer"
          >
            <Megaphone className="h-3.5 w-3.5" />
            <span>Advertise</span>
          </button>
        </div>

        {/* Launch Professional LIVE Studio Banner (WA0008) */}
        <button
          type="button"
          onClick={onOpenLiveStudio}
          className="flex w-full items-center justify-between gap-3 rounded-2xl border border-[#ec008c]/50 bg-gradient-to-r from-[#2e0c4a] via-[#4a0e4e] to-[#7a0948] p-4 text-left tu-glow-pink transition hover:brightness-110 cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#ec008c] text-white">
              <Radio className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="font-display text-sm font-extrabold text-white">
                Open LIVE Studio
              </p>
              <p className="truncate text-[11px] text-white/80">
                Cameras, Mic Mixer, Screen Share, Guests &amp; Recording
              </p>
            </div>
          </div>
          <ChevronRight className="h-5 w-5 shrink-0 text-white" />
        </button>

        {/* 2 Purple-Bordered KPI Cards */}
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl tu-card-purple p-4">
            <p className="text-[11px] font-medium text-[#a89bb8]">Total Views</p>
            <p className="mt-1 font-display text-2xl font-extrabold text-white tabular-nums">
              {formatCompactCount(displayViews)}
            </p>
            <p className="mt-1 text-[11px] font-bold text-[#10d981]">
              ↗ +24%
            </p>
          </div>
          <div className="rounded-2xl tu-card-purple p-4">
            <p className="text-[11px] font-medium text-[#a89bb8]">New Followers</p>
            <p className="mt-1 font-display text-2xl font-extrabold text-white tabular-nums">
              {formatCompactCount(displayFollowers)}
            </p>
            <p className="mt-1 text-[11px] font-bold text-[#10d981]">
              ↗ +18%
            </p>
          </div>
        </div>

        {/* Engagement Rate Line/Area Chart Card */}
        <div className="rounded-2xl tu-card-purple p-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold text-[#a89bb8]">
                Engagement Rate
              </p>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="font-display text-2xl font-extrabold text-white tabular-nums">
                  {chart.pct}
                </span>
                <span className="text-xs font-bold text-[#10d981]">
                  ↑ {chart.trend}
                </span>
              </div>
            </div>
            <TrendingUp className="h-5 w-5 text-[#2da8ff]" />
          </div>

          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="mt-3 h-24 w-full overflow-visible"
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient id="tuLineGrad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#9333ea" />
                <stop offset="100%" stopColor="#ec008c" />
              </linearGradient>
              <linearGradient id="tuAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#ec008c" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#9333ea" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={areaPath} fill="url(#tuAreaGrad)" />
            <polyline
              fill="none"
              stroke="url(#tuLineGrad)"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={polyline}
            />
            {coords.map((pt, idx) => {
              const [cx, cy] = pt.split(',');
              return (
                <circle
                  key={idx}
                  cx={cx}
                  cy={cy}
                  r="3.2"
                  fill="#ff79c6"
                  stroke="#000000"
                  strokeWidth="1.5"
                />
              );
            })}
          </svg>

          {/* 7D | 30D | 90D | 1Y Pills */}
          <div className="mt-3 flex items-center justify-between gap-2">
            {(['7D', '30D', '90D', '1Y'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`flex-1 rounded-full py-1.5 text-xs font-bold transition cursor-pointer ${
                  range === r
                    ? 'bg-[#ec008c] text-white tu-glow-pink'
                    : 'bg-white/10 text-[#a89bb8] hover:text-white'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        {/* Creator Program Progress Card */}
        <div className="rounded-2xl tu-card-purple p-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ffb800]/20 text-[#ffb800]">
              <Trophy className="h-5 w-5" />
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-[#a89bb8]">
                Creator Program Progress
              </p>
              <p className="font-display text-lg font-extrabold text-white tabular-nums">
                {progressPct}%
              </p>
            </div>
            {!myProfile?.monetized && (
              <button
                type="button"
                onClick={onActivateMonetization}
                className="rounded-full bg-[#ec008c] px-3 py-1 text-[11px] font-bold text-white cursor-pointer"
              >
                Activate
              </button>
            )}
          </div>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full tu-gradient-bg"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <p className="mt-2 text-[11px] text-[#a89bb8]">
            Next level: 100K followers
          </p>
        </div>

        {/* My Wallet Card */}
        <div className="flex items-center justify-between gap-3 rounded-2xl tu-card-purple p-4">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#ec008c]/20 text-[#ff79c6]">
              <Wallet className="h-5 w-5" />
            </span>
            <div>
              <p className="text-xs font-medium text-[#a89bb8]">My Wallet</p>
              <p className="font-display text-2xl font-extrabold text-white tabular-nums">
                ${walletBalance.toFixed(2)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowWithdraw(true)}
            className="rounded-xl bg-[#ec008c] px-5 py-2.5 font-display text-xs font-bold text-white tu-glow-pink hover:bg-[#ff1b99] cursor-pointer"
          >
            Withdraw
          </button>
        </div>

        {/* Quick Actions: Deposit & Admin */}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => {
              setToAds(false);
              setShowDeposit(true);
            }}
            className="flex items-center justify-center gap-2 rounded-2xl border border-[#a855f7]/30 bg-[#160d24] py-3 text-xs font-bold text-white hover:bg-[#221338] cursor-pointer"
          >
            <CreditCard className="h-4 w-4 text-[#ff79c6]" />
            <span>{strings.depositCardBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => setView('advertise')}
            className="flex items-center justify-center gap-2 rounded-2xl border border-[#a855f7]/30 bg-[#160d24] py-3 text-xs font-bold text-white hover:bg-[#221338] cursor-pointer"
          >
            <Megaphone className="h-4 w-4 text-[#c084fc]" />
            <span>Ad Campaigns</span>
          </button>
        </div>

        {/* Ledger */}
        {transactions.length > 0 && (
          <div className="space-y-2 pt-1">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#a89bb8]">
              Recent Transactions (tap for receipt)
            </h3>
            {transactions.slice(0, 6).map((tx) => (
              <button
                key={tx.id}
                type="button"
                onClick={() => setSelectedReceipt(tx)}
                className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-[#0e0717] px-3.5 py-2.5 text-left text-xs transition hover:border-[#a855f7]/45 cursor-pointer"
              >
                <div className="min-w-0 pr-2">
                  <p className="truncate text-white/90">{tx.description}</p>
                  <p className="text-[10px] text-[#7c6f8e]">
                    {tx.status}
                    {typeof tx.platformFeeUsd === 'number'
                      ? ` • Fee $${tx.platformFeeUsd.toFixed(2)}`
                      : ''}
                  </p>
                </div>
                <span className="shrink-0 font-bold text-[#ff79c6] tabular-nums">
                  ${tx.amountUsd.toFixed(2)}
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Audience Demographics & Follower Insights Donut (WA0005) */}
        <div className="rounded-2xl tu-card-purple p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-white">
              Audience Demographics
            </h3>
            <span className="text-[10px] font-bold text-[#ff79c6]">INSIGHTS</span>
          </div>
          <div className="flex items-center gap-4">
            <svg viewBox="0 0 80 80" className="h-20 w-20 shrink-0">
              <circle
                cx="40"
                cy="40"
                r="28"
                fill="none"
                stroke="#2d1b4e"
                strokeWidth="10"
              />
              <circle
                cx="40"
                cy="40"
                r="28"
                fill="none"
                stroke="#ec008c"
                strokeWidth="10"
                strokeDasharray="109 176"
                strokeLinecap="round"
                transform="rotate(-90 40 40)"
              />
              <circle
                cx="40"
                cy="40"
                r="28"
                fill="none"
                stroke="#9333ea"
                strokeWidth="10"
                strokeDasharray="67 176"
                strokeDashoffset="-109"
                strokeLinecap="round"
                transform="rotate(-90 40 40)"
              />
            </svg>
            <div className="flex-1 space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-white/90">
                  <span className="h-2 w-2 rounded-full bg-[#ec008c]" /> Female
                </span>
                <span className="font-bold tabular-nums">62%</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-white/90">
                  <span className="h-2 w-2 rounded-full bg-[#9333ea]" /> Male
                </span>
                <span className="font-bold tabular-nums">38%</span>
              </div>
              <p className="pt-1 text-[10px] text-[#a89bb8]">
                Top age groups: 18–29 (54%) • 30–39 (28%)
              </p>
            </div>
          </div>
        </div>

        {/* More Tools & Creator Academy (WA0013) */}
        <div className="rounded-2xl tu-card-purple p-4 space-y-2.5">
          <h3 className="flex items-center gap-1.5 font-display text-sm font-bold text-white">
            <BookOpen className="h-4 w-4 text-[#ff79c6]" />
            Creator Academy &amp; Tools
          </h3>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onOpenSettings}
              className="rounded-xl bg-[#1a1029] p-3 text-left text-xs font-semibold text-white hover:bg-[#241539] cursor-pointer"
            >
              <ShieldCheck className="h-4 w-4 text-[#10d981] mb-1" />
              Account Check
            </button>
            <button
              type="button"
              onClick={() => setView('advertise')}
              className="rounded-xl bg-[#1a1029] p-3 text-left text-xs font-semibold text-white hover:bg-[#241539] cursor-pointer"
            >
              <Sparkles className="h-4 w-4 text-[#ff79c6] mb-1" />
              Growth Benefits
            </button>
          </div>
        </div>

        {/* Talent Unbound Administration & RBAC Console */}
        {(isAdminUser || canAccessAdminConsole(myProfile?.role)) && (
          <div className="rounded-2xl border border-[#2da8ff]/35 bg-[#0e0717] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 font-display text-sm font-bold text-[#2da8ff]">
                <Shield className="h-4 w-4" />
                Talent Unbound Administration (RBAC)
              </h3>
              <span className="rounded-full bg-[#2da8ff]/20 px-2 py-0.5 text-[9px] font-bold text-[#2da8ff]">
                {ROLE_LABELS[myProfile?.role ?? 'SUPER_ADMIN']}
              </span>
            </div>

            <div className="space-y-2">
              {allProfiles.slice(0, 6).map((p) => (
                <div
                  key={p.userId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#170e26] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold">
                      {p.displayName}{' '}
                      {p.suspended && (
                        <span className="text-[9px] text-[#f43f5e]">(SUSPENDED)</span>
                      )}
                    </p>
                    <p className="text-[10px] text-[#a89bb8]">
                      {ROLE_LABELS[p.role ?? 'USER']}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {canManageRoles(myProfile?.role) && onAdminChangeRole && (
                      <select
                        value={p.role ?? 'CREATOR'}
                        onChange={(e) =>
                          onAdminChangeRole(p.userId, e.target.value as UserRole)
                        }
                        className="rounded-lg bg-[#241539] px-1.5 py-1 text-[10px] text-white outline-none"
                      >
                        <option value="USER">User</option>
                        <option value="CREATOR">Creator</option>
                        <option value="MODERATOR">Mod</option>
                        <option value="GRSEI_ADMIN">Admin</option>
                        <option value="SUPER_ADMIN">Super</option>
                      </select>
                    )}
                    <button
                      type="button"
                      onClick={() => onAdminVerifyCreator(p.userId, !p.verified)}
                      className="rounded-full bg-[#2da8ff]/20 px-2 py-1 text-[10px] font-bold text-[#2da8ff] cursor-pointer"
                    >
                      {p.verified ? 'Verified' : 'Verify'}
                    </button>
                    {onAdminToggleSuspend && p.userId !== myProfile?.userId && (
                      <button
                        type="button"
                        onClick={() => onAdminToggleSuspend(p.userId)}
                        className="rounded-full bg-[#f43f5e]/20 px-2 py-1 text-[10px] font-bold text-[#fda4af] cursor-pointer"
                      >
                        {p.suspended ? 'Restore' : 'Suspend'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {reports.filter((r) => r.status !== 'RESOLVED').length > 0 && (
              <div className="space-y-1.5 border-t border-white/10 pt-2">
                <p className="text-[10px] font-bold uppercase text-[#a89bb8]">
                  Open Moderation Reports
                </p>
                {reports
                  .filter((r) => r.status !== 'RESOLVED')
                  .map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between text-xs"
                    >
                      <span className="truncate text-[#ff79c6]">{r.reason}</span>
                      <button
                        type="button"
                        onClick={() => onAdminResolveReport(r.id)}
                        className="rounded-full bg-[#10d981]/20 px-2.5 py-1 text-[10px] font-bold text-[#10d981] cursor-pointer"
                      >
                        Resolve
                      </button>
                    </div>
                  ))}
              </div>
            )}

            {(isAdminUser || canViewAuditLogs(myProfile?.role)) &&
              auditLogs.length > 0 && (
                <div className="space-y-1.5 border-t border-white/10 pt-2">
                  <p className="text-[10px] font-bold uppercase text-[#a89bb8]">
                    Security Audit Log ({auditLogs.length})
                  </p>
                  <div className="max-h-36 space-y-1 overflow-y-auto pr-1 no-scrollbar">
                    {auditLogs.slice(0, 10).map((log) => (
                      <div
                        key={log.id}
                        className="rounded-lg bg-black/50 px-2.5 py-1.5 text-[10px]"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-bold text-white/90">
                            {log.action}
                          </span>
                          <span
                            className={`font-bold ${
                              log.outcome === 'ALLOWED'
                                ? 'text-[#10d981]'
                                : 'text-[#f43f5e]'
                            }`}
                          >
                            {log.outcome}
                          </span>
                        </div>
                        <p className="text-[#a89bb8] truncate">{log.note}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
          </div>
        )}
      </div>

      {renderModals()}
    </div>
  );
}
