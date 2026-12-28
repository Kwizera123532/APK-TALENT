import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  FileText,
  GraduationCap,
  Megaphone,
  MessageSquare,
  Pause,
  Play,
  Plus,
  Radio,
  ReceiptText,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
  Trophy,
  Users,
  Video,
  Wallet,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { CreatorAvatar } from '../components/MediaHelpers';
import type { PostDraft } from '../data/store';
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
import type { CoinPack, CreatorPayoutRequest, CreatorWalletBalance, SubscriptionPlan } from '../services/paypalClient';
import {
  computeRealStudioMetrics,
  type AnalyticsWindow,
} from '../utils/studioMetrics';

export type StudioTab = 'dashboard' | 'tools' | 'account_check' | 'academy' | 'advertise';

interface StudioScreenProps {
  strings: AppStrings;
  isAdminUser: boolean;
  myProfile: PublicProfile | null;
  privateAccount: PrivateAccount | null;
  myPosts: SocialPost[];
  drafts?: PostDraft[];
  allProfiles: PublicProfile[];
  campaigns: AdCampaign[];
  transactions: WalletTransaction[];
  coinBalance: number;
  creatorWallet: CreatorWalletBalance;
  coinPacks: CoinPack[];
  coinLoading: boolean;
  onBuyCoins: (sku: string) => void;
  subscriptionPlans: SubscriptionPlan[];
  onSubscribe: (planCode: string) => void;
  payoutRequests: CreatorPayoutRequest[];
  onReviewPayout: (payoutRequestId: string, action: 'approve' | 'reject' | 'settle') => void;
  reports: ModerationReport[];
  auditLogs?: AuditLogEntry[];
  initialTab?: StudioTab;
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
  onRequestPayout: (amountUsd: number, method: 'PAYPAL' | 'MOBILE_MONEY', recipient: string) => Promise<boolean> | boolean;
  onActivateMonetization: () => void;
  onDeletePost?: (postId: string) => void;
  onDeleteDraft?: (draftId: string) => void;
  onOpenCreate?: () => void;
  onAdminVerifyCreator: (targetUid: string, verified: boolean) => void;
  onAdminResolveReport: (reportId: string) => void;
  onAdminChangeRole?: (targetUid: string, role: UserRole) => void;
  onAdminToggleSuspend?: (targetUid: string) => void;
  onOpenLiveStudio: () => void;
  onOpenSettings: () => void;
}

const ACADEMY_LESSONS = [
  {
    id: 'hooks',
    title: 'Crafting Strong 3-Second Hooks',
    duration: '4 min read',
    level: 'Beginner',
    summary:
      'Open with motion, clear framing, or a direct question so viewers stop scrolling and watch through.',
    tips: [
      'Start directly inside the performance or story—skip long intros.',
      'Add a short caption overlay highlighting what viewers will learn or feel.',
      'Choose a bright, centered cover frame from your video.',
    ],
  },
  {
    id: 'lighting',
    title: 'Clean Lighting & Audio on Mobile',
    duration: '5 min read',
    level: 'Beginner',
    summary:
      'Good sound keeps viewers watching twice as long as ultra-high resolution video.',
    tips: [
      'Face a window or soft front light rather than standing with light behind you.',
      'Keep the microphone 20–40 cm away in a quiet space.',
      'Use LIVE Studio audio mixer checks before going live.',
    ],
  },
  {
    id: 'monetization',
    title: 'Understanding Gifts, Fees & Payouts',
    duration: '3 min read',
    level: 'Intermediate',
    summary:
      'Learn how Talent Unbound calculates creator earnings transparently.',
    tips: [
      'Virtual gifts and payouts apply a 15% platform service fee.',
      'External payment-provider fees are disclosed separately at settlement.',
      'Every transaction creates an inspectable receipt inside your Wallet ledger.',
    ],
  },
  {
    id: 'safety',
    title: 'Community Guidelines & Account Health',
    duration: '4 min read',
    level: 'All Levels',
    summary:
      'Keep your account eligible for discovery, LIVE rooms, and monetization.',
    tips: [
      'Post original performances or credit collaborators clearly.',
      'Use the moderation report tools instead of engaging with spam or harassment.',
      'Enable Two-Step Verification PIN inside Settings & Privacy → Security.',
    ],
  },
];

export function StudioScreen({
  strings,
  isAdminUser,
  myProfile,
  privateAccount,
  myPosts,
  drafts = [],
  allProfiles,
  campaigns,
  transactions,
  coinBalance,
  creatorWallet,
  coinPacks,
  coinLoading,
  onBuyCoins,
  subscriptionPlans,
  onSubscribe,
  payoutRequests,
  onReviewPayout,
  reports,
  auditLogs = [],
  initialTab = 'dashboard',
  onDepositCard,
  onCreateAdCampaign,
  onToggleCampaign,
  onRequestPayout,
  onActivateMonetization,
  onDeletePost,
  onDeleteDraft,
  onOpenCreate,
  onAdminVerifyCreator,
  onAdminResolveReport,
  onAdminChangeRole,
  onAdminToggleSuspend,
  onOpenLiveStudio,
  onOpenSettings,
}: StudioScreenProps) {
  const [view, setView] = useState<StudioTab>(initialTab);
  const [range, setRange] = useState<AnalyticsWindow>('30D');
  const [showDeposit, setShowDeposit] = useState(false);
  const [showCreateAd, setShowCreateAd] = useState(false);
  const [showWithdraw, setShowWithdraw] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState<WalletTransaction | null>(null);
  const [selectedLesson, setSelectedLesson] = useState<(typeof ACADEMY_LESSONS)[number] | null>(null);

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
  const [payoutAmt, setPayoutAmt] = useState('20');
  const [payoutMethod, setPayoutMethod] = useState<'PAYPAL' | 'MOBILE_MONEY'>('PAYPAL');
  const [payoutRecipient, setPayoutRecipient] = useState('');

  const metrics = computeRealStudioMetrics({
    myPosts,
    myProfile,
    privateAccount,
    transactions,
    window: range,
  });

  const svgW = 300;
  const svgH = 90;
  const coords = metrics.hasChartData
    ? metrics.seriesPoints.map((v, i) => {
        const x = (i / (metrics.seriesPoints.length - 1)) * svgW;
        const y = svgH - (v / 100) * (svgH - 12) - 6;
        return `${x},${y}`;
      })
    : [];
  const polyline = coords.join(' ');
  const areaPath =
    coords.length >= 2
      ? `M 0,${svgH} L ${coords.join(' L ')} L ${svgW},${svgH} Z`
      : '';

  const myOpenReports = reports.filter(
    (r) => r.status !== 'RESOLVED' && r.targetId === myProfile?.userId,
  );
  const liveEligible = !myProfile?.suspended;
  const monetizedEligible = Boolean(myProfile?.monetized && !myProfile?.suspended);

  function renderTopTabs() {
    const tabs: { id: StudioTab; label: string }[] = [
      { id: 'dashboard', label: 'Dashboard' },
      { id: 'tools', label: 'Tools' },
      { id: 'account_check', label: 'Check' },
      { id: 'academy', label: 'Academy' },
      { id: 'advertise', label: 'Promote' },
    ];
    return (
      <div className="flex items-center gap-1 overflow-x-auto px-4 pb-3 no-scrollbar">
        {tabs.map((t) => {
          const active = view === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setView(t.id)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                active
                  ? 'bg-[#ec008c] text-white tu-glow-pink'
                  : 'bg-[#1a1029] text-[#b8a9cc] hover:text-white'
              }`}
            >
              {t.label}
            </button>
          );
        })}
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
              <p className="rounded-xl border border-[#ffb800]/30 bg-[#ffb800]/10 px-3 py-2 text-[11px] text-[#fde68a]">
Card deposits are currently disabled. No card details are collected or stored.
              </p>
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
                Available: ${(creatorWallet.availableCents / 100).toFixed(2)}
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
              <select
                value={payoutMethod}
                onChange={(e) => setPayoutMethod(e.target.value as 'PAYPAL' | 'MOBILE_MONEY')}
                className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-sm outline-none"
              >
                <option value="PAYPAL">PayPal</option>
                <option value="MOBILE_MONEY">Mobile Money (manual owner settlement)</option>
              </select>
              <input
                value={payoutRecipient}
                onChange={(e) => setPayoutRecipient(e.target.value)}
                placeholder={payoutMethod === 'PAYPAL' ? 'PayPal recipient email' : 'Mobile money phone number'}
                className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-sm outline-none"
              />
              <button
                type="button"
                onClick={async () => {
                  const submitted = await onRequestPayout(Number(payoutAmt) || 0, payoutMethod, payoutRecipient);
                  if (submitted) setShowWithdraw(false);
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

        {selectedLesson && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 sm:items-center sm:p-4">
            <div className="w-full max-w-md space-y-3 rounded-t-3xl border border-[#a855f7]/40 bg-[#12091e] p-5 text-white sm:rounded-3xl">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold uppercase text-[#ff79c6]">
                    {selectedLesson.level} • {selectedLesson.duration}
                  </span>
                  <h3 className="mt-0.5 font-display text-lg font-bold text-white">
                    {selectedLesson.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedLesson(null)}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="text-xs leading-relaxed text-[#d8c8eb]">
                {selectedLesson.summary}
              </p>
              <ul className="space-y-2 pt-1 text-xs text-white/90">
                {selectedLesson.tips.map((tip) => (
                  <li key={tip} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#10d981]" />
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => setSelectedLesson(null)}
                className="h-11 w-full rounded-xl bg-[#ec008c] text-xs font-bold text-white cursor-pointer"
              >
                Mark Lesson Read
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="min-h-full w-full overflow-y-auto bg-black pb-28 text-white no-scrollbar">
      {/* Header */}
      <div className="flex items-center justify-between px-4 pt-5 pb-3">
        {view !== 'dashboard' ? (
          <button
            type="button"
            onClick={() => setView('dashboard')}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
            aria-label="Back to Dashboard"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
        ) : (
          <div className="w-9" />
        )}
        <h1 className="font-display text-lg font-bold">Creator Studio</h1>
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
          aria-label="Settings"
        >
          <Settings className="h-5 w-5" />
        </button>
      </div>

      {renderTopTabs()}

      {view === 'advertise' ? (
        <div className="space-y-4 px-4">
          <div className="relative overflow-hidden rounded-[26px] border border-[#a855f7]/35 tu-header-glow p-6 text-center">
            <div className="mx-auto mb-3 flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-tr from-[#6d28d9] to-[#ec008c] tu-glow-icon">
              <Megaphone className="h-10 w-10 text-white" />
            </div>
            <h2 className="font-display text-xl font-extrabold text-white">
              Promote with Talent Unbound
            </h2>
            <p className="mt-1 text-xs text-[#d8c8eb]">
              Reach a global audience with transparent campaign controls
            </p>
            <p className="mt-2 text-xs font-semibold text-[#ff79c6]">
              Ad Credit: ${metrics.adCreditUsd.toFixed(2)}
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
                onDepositCard('', '', '', 0, false);
              }}
              className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#d8b4fe] hover:underline cursor-pointer"
            >
              <CreditCard className="h-3.5 w-3.5" />
              <span>{strings.depositCardBtn}</span>
            </button>
          </div>

          <div className="space-y-2.5">
            {[
              { title: 'Sponsored Video Ads', subtitle: 'Promote your talent clip', icon: Video, accent: 'bg-[#7c3aed]/25 text-[#c084fc]', format: 'VIDEO' as const },
              { title: 'Branded Challenges', subtitle: 'Engage the community', icon: Users, accent: 'bg-[#6366f1]/25 text-[#a5b4fc]', format: 'BOTH' as const },
              { title: 'Brand Promotions', subtitle: 'Showcase your product', icon: Megaphone, accent: 'bg-[#f43f5e]/25 text-[#fda4af]', format: 'PHOTO' as const },
              { title: 'Creator Partnerships', subtitle: 'Collaborate with creators', icon: Sparkles, accent: 'bg-[#ec008c]/25 text-[#ff79c6]', format: 'VIDEO' as const },
            ].map((item) => (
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
                <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${item.accent}`}>
                  <item.icon className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-display text-sm font-bold text-white">{item.title}</p>
                  <p className="text-xs text-[#a89bb8]">{item.subtitle}</p>
                </div>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
            ))}
          </div>

          {campaigns.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#12091e] p-5 text-center text-xs text-[#a89bb8]">
              No active campaigns yet. Launch your first campaign above.
            </div>
          ) : (
            <div className="space-y-2 pt-2">
              <h3 className="font-display text-sm font-bold text-white">
                Campaigns ({campaigns.length})
              </h3>
              {campaigns.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-3 rounded-2xl tu-card-purple p-3.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-white">{c.title}</p>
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
                    {c.status === 'ACTIVE' ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : view === 'tools' ? (
        <div className="space-y-4 px-4">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onOpenCreate?.()}
              className="rounded-2xl tu-card-purple p-4 text-left hover:border-[#ec008c]/60 cursor-pointer"
            >
              <Plus className="mb-2 h-5 w-5 text-[#ff79c6]" />
              <p className="text-sm font-bold text-white">New Video</p>
              <p className="text-[10px] text-[#a89bb8]">Upload or record</p>
            </button>
            <button
              type="button"
              onClick={onOpenLiveStudio}
              className="rounded-2xl tu-card-purple p-4 text-left hover:border-[#ec008c]/60 cursor-pointer"
            >
              <Radio className="mb-2 h-5 w-5 text-[#ec008c]" />
              <p className="text-sm font-bold text-white">LIVE Centre</p>
              <p className="text-[10px] text-[#a89bb8]">Camera &amp; mixer</p>
            </button>
            <button
              type="button"
              onClick={() => setView('academy')}
              className="rounded-2xl tu-card-purple p-4 text-left hover:border-[#ec008c]/60 cursor-pointer"
            >
              <GraduationCap className="mb-2 h-5 w-5 text-[#c084fc]" />
              <p className="text-sm font-bold text-white">Creator Academy</p>
              <p className="text-[10px] text-[#a89bb8]">{ACADEMY_LESSONS.length} guides</p>
            </button>
            <button
              type="button"
              onClick={() => setView('account_check')}
              className="rounded-2xl tu-card-purple p-4 text-left hover:border-[#ec008c]/60 cursor-pointer"
            >
              <ShieldCheck className="mb-2 h-5 w-5 text-[#10d981]" />
              <p className="text-sm font-bold text-white">Account Check</p>
              <p className="text-[10px] text-[#a89bb8]">Status &amp; eligibility</p>
            </button>
          </div>

          {/* Scheduled Posts (Honest note) */}
          <div className="flex items-center justify-between rounded-2xl border border-[#ffb800]/30 bg-[#ffb800]/10 p-3.5 text-xs">
            <div className="flex items-center gap-2.5">
              <Clock className="h-4 w-4 shrink-0 text-[#fde68a]" />
              <div>
                <p className="font-bold text-[#fde68a]">Scheduled Posts</p>
                <p className="text-[11px] text-[#fef3c7]/80">
                  Server job queue required — unavailable in web preview.
                </p>
              </div>
            </div>
          </div>

          {/* Drafts */}
          <div className="space-y-2">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#a89bb8]">
              <FileText className="h-3.5 w-3.5" />
              Saved Drafts ({drafts.length})
            </h3>
            {drafts.length === 0 ? (
              <p className="rounded-2xl tu-card-purple p-4 text-center text-xs text-[#a89bb8]">
                No saved drafts yet.
              </p>
            ) : (
              drafts.map((dft) => (
                <div
                  key={dft.id}
                  className="flex items-center justify-between gap-2 rounded-xl tu-card-purple px-3.5 py-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-white">{dft.caption || dft.category}</p>
                    <p className="text-[10px] text-[#a89bb8]">{dft.category} • {dft.mediaType}</p>
                  </div>
                  {onDeleteDraft && (
                    <button
                      type="button"
                      onClick={() => onDeleteDraft(dft.id)}
                      className="rounded-lg bg-[#f43f5e]/20 p-2 text-[#fda4af] cursor-pointer"
                      aria-label="Delete draft"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Content Manager */}
          <div className="space-y-2">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#a89bb8]">
              <MessageSquare className="h-3.5 w-3.5" />
              Published Content ({myPosts.length})
            </h3>
            {myPosts.length === 0 ? (
              <p className="rounded-2xl tu-card-purple p-4 text-center text-xs text-[#a89bb8]">
                Publish your first video to manage content and comments here.
              </p>
            ) : (
              myPosts.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 rounded-xl tu-card-purple px-3.5 py-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-white">{p.caption}</p>
                    <p className="text-[10px] text-[#a89bb8]">
                      {formatCompactCount(p.viewsCount)} views • {formatCompactCount(p.likesCount)} likes • {p.commentsCount} comments • {p.visibility}
                    </p>
                  </div>
                  {onDeletePost && (
                    <button
                      type="button"
                      onClick={() => onDeletePost(p.id)}
                      className="rounded-lg bg-[#f43f5e]/20 p-2 text-[#fda4af] cursor-pointer"
                      aria-label="Delete post"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      ) : view === 'account_check' ? (
        <div className="space-y-3 px-4">
          <div className="flex items-center gap-3 rounded-2xl border border-[#a855f7]/35 bg-[#12091e] p-4">
            {myProfile?.suspended ? (
              <ShieldAlert className="h-8 w-8 shrink-0 text-[#f43f5e]" />
            ) : (
              <ShieldCheck className="h-8 w-8 shrink-0 text-[#10d981]" />
            )}
            <div>
              <p className="font-display text-base font-extrabold text-white">
                {myProfile?.suspended ? 'Account Restricted' : 'Good Standing'}
              </p>
              <p className="text-xs text-[#a89bb8]">
                Real-time eligibility evaluated from your profile and moderation records.
              </p>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl tu-card-purple divide-y divide-white/10 text-xs">
            {[
              { label: 'Account Status', value: myProfile?.suspended ? 'Suspended' : 'Active', ok: !myProfile?.suspended },
              { label: 'Open Violations / Reports', value: `${myOpenReports.length}`, ok: myOpenReports.length === 0 },
              { label: 'LIVE Eligibility', value: liveEligible ? 'Eligible' : 'Restricted', ok: liveEligible },
              { label: 'Monetization Eligibility', value: monetizedEligible ? 'Active (15% fee)' : 'Not activated', ok: monetizedEligible },
              { label: 'Two-Step Verification', value: privateAccount?.twoFactorEnabled ? 'Enabled' : 'Recommended', ok: Boolean(privateAccount?.twoFactorEnabled) },
              { label: 'Verified Creator Badge', value: myProfile?.verified ? 'Verified' : 'Standard', ok: Boolean(myProfile?.verified) },
            ].map((item) => (
              <div key={item.label} className="flex items-center justify-between px-4 py-3.5">
                <span className="text-[#c4b5d8]">{item.label}</span>
                <span className={`font-bold ${item.ok ? 'text-[#10d981]' : 'text-[#ffb800]'}`}>
                  {item.value}
                </span>
              </div>
            ))}
          </div>

          {!myProfile?.monetized && (
            <button
              type="button"
              onClick={onActivateMonetization}
              className="h-11 w-full rounded-xl bg-[#ec008c] text-xs font-bold text-white cursor-pointer"
            >
              Activate Monetization
            </button>
          )}
          <div className="rounded-2xl border border-white/10 bg-[#0e0717] p-3.5 text-[11px] text-[#a89bb8]">
            Appeals and formal violation reviews connect to the moderation team once the production backend is linked.
          </div>
        </div>
      ) : view === 'academy' ? (
        <div className="space-y-3 px-4">
          <div className="rounded-2xl border border-[#a855f7]/35 tu-header-glow p-4">
            <div className="flex items-center gap-2 text-[#ff79c6]">
              <GraduationCap className="h-5 w-5" />
              <h2 className="font-display text-base font-bold text-white">
                Talent Unbound Creator Academy
              </h2>
            </div>
            <p className="mt-1 text-xs text-[#d8c8eb]">
              Practical guides to grow your audience, run safer LIVE rooms, and understand monetization.
            </p>
          </div>
          {ACADEMY_LESSONS.map((lesson) => (
            <button
              key={lesson.id}
              type="button"
              onClick={() => setSelectedLesson(lesson)}
              className="flex w-full items-center gap-3 rounded-2xl tu-card-purple p-4 text-left hover:border-[#ec008c]/60 cursor-pointer"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#9333ea]/25 text-[#d8b4fe]">
                <BookOpen className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-display text-sm font-bold text-white">{lesson.title}</p>
                <p className="mt-0.5 text-[11px] text-[#a89bb8]">
                  {lesson.level} • {lesson.duration}
                </p>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-[#a89bb8]" />
            </button>
          ))}
        </div>
      ) : (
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
                  {myProfile?.verified ? 'Verified Creator' : 'Creator Account'}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setView('advertise')}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-gradient-to-r from-[#ec008c] to-[#9333ea] px-3 py-1.5 text-[11px] font-bold text-white cursor-pointer"
            >
              <Megaphone className="h-3.5 w-3.5" />
              <span>Promote</span>
            </button>
          </div>

          {/* Launch LIVE Studio Banner */}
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

          {/* 2 Real KPI Cards */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl tu-card-purple p-4">
              <p className="text-[11px] font-medium text-[#a89bb8]">
                Views ({range})
              </p>
              <p className="mt-1 font-display text-2xl font-extrabold text-white tabular-nums">
                {formatCompactCount(metrics.totalViews)}
              </p>
              <p className="mt-1 text-[10px] font-semibold text-[#c4b5d8]">
                {metrics.postsCount} {metrics.postsCount === 1 ? 'post' : 'posts'} in range
              </p>
            </div>
            <div className="rounded-2xl tu-card-purple p-4">
              <p className="text-[11px] font-medium text-[#a89bb8]">Followers</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-white tabular-nums">
                {formatCompactCount(metrics.followersCount)}
              </p>
              <p className="mt-1 text-[10px] font-semibold text-[#c4b5d8]">
                {formatCompactCount(metrics.totalLikes)} likes ({range})
              </p>
            </div>
          </div>

          {/* Real Engagement Chart */}
          <div className="rounded-2xl tu-card-purple p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold text-[#a89bb8]">
                  Engagement Rate ({range})
                </p>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-display text-2xl font-extrabold text-white tabular-nums">
                    {metrics.engagementRatePct.toFixed(1)}%
                  </span>
                  <span className="text-[11px] text-[#a89bb8]">
                    {metrics.totalComments} comments • {metrics.totalShares} shares
                  </span>
                </div>
              </div>
              <TrendingUp className="h-5 w-5 text-[#2da8ff]" />
            </div>

            {metrics.hasChartData ? (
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
            ) : (
              <div className="mt-3 rounded-xl border border-white/10 bg-black/40 px-4 py-6 text-center text-xs text-[#a89bb8]">
                No video analytics yet for this timeframe. Publish videos to see real performance trends.
              </div>
            )}

            <div className="mt-3 flex items-center justify-between gap-2">
              {(['7D', '30D', '90D', 'ALL'] as AnalyticsWindow[]).map((r) => (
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
                  {r === 'ALL' ? 'All' : r}
                </button>
              ))}
            </div>
          </div>

          {/* Creator Program Progress (Computed from real followersCount) */}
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
                  {metrics.creatorProgramPct}%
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
                style={{ width: `${metrics.creatorProgramPct}%` }}
              />
            </div>
            <p className="mt-2 text-[11px] text-[#a89bb8]">
              {formatCompactCount(metrics.followersCount)} / 100K followers milestone
            </p>
          </div>

          {/* Wallet Card with Explicit 15% Fee Disclosure */}
          <div className="rounded-2xl tu-card-purple p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#ec008c]/20 text-[#ff79c6]">
                  <Wallet className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-xs font-medium text-[#a89bb8]">My Wallet</p>
                  <p className="font-display text-2xl font-extrabold text-white tabular-nums">
                    ${(creatorWallet.availableCents / 100).toFixed(2)}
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
            <div className="grid grid-cols-3 gap-2 border-t border-white/10 pt-2.5 text-[11px]">
              <div>
                <p className="text-[#a89bb8]">Earnings</p>
                <p className="font-bold text-white tabular-nums">${(creatorWallet.lifetimeEarnedCents / 100).toFixed(2)}</p>
              </div>
              <div>
                <p className="text-[#a89bb8]">Pending Payout</p>
                <p className="font-bold text-[#10d981] tabular-nums">${(creatorWallet.pendingCents / 100).toFixed(2)}</p>
              </div>
              <div>
                <p className="text-[#a89bb8]">Ad Credit</p>
                <p className="font-bold text-[#d8b4fe]">Not live yet</p>
              </div>
            </div>
            <p className="text-[10px] text-[#a89bb8]">
              15% platform service fee applies to gifts and payouts. Payment-provider fees are separate.
            </p>
          </div>

          {/* Server-backed PayPal Coin Wallet */}
          <div className="rounded-2xl border border-[#a855f7]/35 bg-[#12091e] p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#ff79c6]">Talent Unbound Coins</p>
                <p className="font-display text-2xl font-extrabold text-white tabular-nums">{coinBalance.toLocaleString()} coins</p>
                <p className="text-[10px] text-[#a89bb8]">Purchases are verified by PayPal before coins are credited.</p>
              </div>
              <span className="rounded-xl bg-[#ec008c]/15 px-3 py-2 text-xs font-bold text-[#ff79c6]">PAYPAL</span>
            </div>
            {coinPacks.length === 0 ? (
              <p className="text-xs text-[#a89bb8]">Coin packs will appear after the server catalog is configured.</p>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {coinPacks.map((pack) => (
                  <button key={pack.sku} type="button" disabled={coinLoading} onClick={() => onBuyCoins(pack.sku)} className="rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3 py-3 text-left transition hover:border-[#ec008c]/70 disabled:opacity-50">
                    <span className="block text-sm font-extrabold text-white">{pack.coins.toLocaleString()} coins</span>
                    <span className="mt-1 block text-xs font-bold text-[#ff79c6]">${(pack.amountCents / 100).toFixed(2)} USD</span>
                    <span className="mt-2 block text-[10px] text-[#a89bb8]">{coinLoading ? 'Opening PayPal…' : 'Buy securely'}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* PayPal Recurring Memberships */}
          <div className="rounded-2xl border border-[#a855f7]/35 bg-[#12091e] p-4 space-y-3">
            <div>
              <p className="text-xs font-semibold text-[#c084fc]">Talent Unbound Subscriptions</p>
              <p className="mt-1 text-[10px] text-[#a89bb8]">Recurring billing is managed by PayPal. Activation follows PayPal confirmation; creator revenue attribution is not enabled until a creator share is configured.</p>
            </div>
            {subscriptionPlans.length === 0 ? (
              <p className="text-xs text-[#a89bb8]">Subscription plans will appear after PayPal Billing Plans are configured on the server.</p>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {subscriptionPlans.map((plan) => (
                  <button key={plan.code} type="button" disabled={coinLoading} onClick={() => onSubscribe(plan.code)} className="rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3 py-3 text-left transition hover:border-[#ec008c]/70 disabled:opacity-50">
                    <span className="block text-sm font-extrabold text-white">{plan.name}</span>
                    <span className="mt-1 block text-xs font-bold text-[#ff79c6]">${(plan.amountCents / 100).toFixed(2)} / {plan.interval}</span>
                    <span className="mt-2 block text-[10px] text-[#a89bb8]">{coinLoading ? 'Opening PayPal…' : 'Subscribe securely'}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {isAdminUser && (
            <div className="rounded-2xl border border-[#ffb800]/30 bg-[#171020] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#fde68a]">Owner Payout Approval</p>
                <span className="text-[10px] text-[#a89bb8]">{payoutRequests.length} open</span>
              </div>
              {payoutRequests.length === 0 ? (
                <p className="text-xs text-[#a89bb8]">No pending creator payout requests.</p>
              ) : payoutRequests.map((payout) => (
                <div key={payout.id} className="rounded-xl border border-white/10 bg-black/25 p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-white">{payout.payout_method === 'PAYPAL' ? 'PayPal' : 'Mobile Money'} · {payout.status}</p>
                      <p className="mt-1 break-all text-[10px] text-[#a89bb8]">{payout.recipient_reference}</p>
                      <p className="mt-1 text-[10px] text-[#a89bb8]">Creator: {payout.creator_user_id.slice(0, 8)}…</p>
                    </div>
                    <div className="text-right text-[10px] tabular-nums">
                      <p className="font-bold text-white">${(payout.gross_amount_cents / 100).toFixed(2)} gross</p>
                      <p className="text-[#ff79c6]">15% fee: ${(payout.platform_fee_cents / 100).toFixed(2)}</p>
                      <p className="font-bold text-[#10d981]">Net: ${(payout.creator_net_cents / 100).toFixed(2)}</p>
                    </div>
                  </div>
                  {payout.status === 'PENDING_OWNER_APPROVAL' && (
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" onClick={() => onReviewPayout(payout.id, 'approve')} className="rounded-lg bg-[#ec008c] px-3 py-2 text-[11px] font-bold text-white">Approve payout</button>
                      <button type="button" onClick={() => onReviewPayout(payout.id, 'reject')} className="rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-[11px] font-bold text-red-200">Reject & refund hold</button>
                    </div>
                  )}
                  {payout.status === 'APPROVED' && payout.payout_method === 'MOBILE_MONEY' && (
                    <button type="button" onClick={() => onReviewPayout(payout.id, 'settle')} className="w-full rounded-lg bg-[#10b981] px-3 py-2 text-[11px] font-bold text-black">Mark mobile money as paid</button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Quick Actions */}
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

          {/* Video-by-Video Performance */}
          <div className="space-y-2 pt-1">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#a89bb8]">
              Video Performance ({metrics.topPosts.length})
            </h3>
            {metrics.topPosts.length === 0 ? (
              <p className="rounded-xl border border-white/10 bg-[#0e0717] px-3.5 py-4 text-center text-xs text-[#a89bb8]">
                No videos published in this timeframe yet.
              </p>
            ) : (
              metrics.topPosts.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0e0717] px-3.5 py-2.5 text-xs"
                >
                  <p className="min-w-0 truncate text-white/90">{p.caption}</p>
                  <span className="shrink-0 font-bold text-[#d8b4fe] tabular-nums">
                    {formatCompactCount(p.viewsCount)} views • {formatCompactCount(p.likesCount)} ❤
                  </span>
                </div>
              ))
            )}
          </div>

          {/* Transaction Ledger */}
          <div className="space-y-2 pt-1">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#a89bb8]">
              Transaction History ({transactions.length})
            </h3>
            {transactions.length === 0 ? (
              <p className="rounded-xl border border-white/10 bg-[#0e0717] px-3.5 py-4 text-center text-xs text-[#a89bb8]">
                No transactions recorded yet.
              </p>
            ) : (
              transactions.slice(0, 8).map((tx) => (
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
              ))
            )}
          </div>

          {/* Audience Insights Empty State (Honest — no fake demographics) */}
          <div className="rounded-2xl tu-card-purple p-4 space-y-1.5">
            <h3 className="font-display text-sm font-bold text-white">
              Audience Demographics
            </h3>
            <p className="text-xs text-[#a89bb8]">
              Verified demographic breakdowns appear once real server-side analytics are connected and your account reaches 100+ unique viewers.
            </p>
          </div>

          {/* Admin Console (RBAC) */}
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
                      <div key={r.id} className="flex items-center justify-between text-xs">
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
                          <p className="mt-0.5 text-[#a89bb8]">{log.note}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
            </div>
          )}
        </div>
      )}

      {renderModals()}
    </div>
  );
}
