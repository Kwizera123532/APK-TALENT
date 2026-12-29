import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  FileText,
  Gem,
  Gift,
  GraduationCap,
  Megaphone,
  MessageSquare,
  Music2,
  Pause,
  Play,
  Plus,
  Radio,
  ReceiptText,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  TrendingUp,
  Trophy,
  Users,
  Video,
  Wallet,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AdminModerationPanel } from '../components/AdminModerationPanel';
import { CoinBankWalletPanel } from '../components/CoinBankWalletPanel';
import { CreatorMonetizationHub } from '../components/CreatorMonetizationHub';
import { GiftEligibilityCard } from '../components/GiftEligibilityCard';
import { CreatorAvatar } from '../components/MediaHelpers';
import { PartnerProgramPanel } from '../components/PartnerProgramPanel';
import { WorkWithArtistsView } from '../components/WorkWithArtistsView';
import type { PostDraft } from '../data/store';
import type { AppStrings } from '../i18n/appStrings';
import { getFeatureGates } from '../lib/supabaseConfig';
import {
  fetchBackendIntegrationStatus,
  type BackendIntegrationStatus,
} from '../utils/paypalClient';
import {
  OFFICIAL_APP_ICON,
  type AdCampaign,
  type ArtistSound,
  type AuditLogEntry,
  type CreatorEarningsLedgerEntry,
  type CreatorStory,
  type FollowerMilestoneConfig,
  type GiftEligibilityEvent,
  type LiveStream,
  type ModerationReport,
  type NotificationDeliveryLog,
  type PrivateAccount,
  type PublicProfile,
  type SocialPost,
  type SoundSubmission,
  type StoryCleanupLog,
  type UserRole,
  type VideoGiftCatalogItem,
  type VideoGiftRecord,
  type WalletTransaction,
} from '../types/talent';
import { computeWalletLedgerSummary } from '../utils/ledgerUtils';
import {
  DEFAULT_PLATFORM_CONFIG,
  type AgeIdentityVerification,
  type AiSupportMessage,
  type AppealRecord,
  type BankPayoutRequest,
  type BankPayoutStatus,
  type CoinLedgerEntry,
  type CoinWallet,
  type HumanSupportAssignment,
  type HumanSupportTicket,
  type PartnerApplication,
  type PartnerApplicationStatus,
  type PlatformConfiguration,
  type PremiumSubscription,
  type QualificationPeriod,
  type QualifiedViewEvent,
  type VerificationApplication,
  type VerificationApplicationStatus,
} from '../utils/monetizationUtils';
import { canAccessAdminConsole } from '../utils/securityPolicy';
import { formatCompactCount } from '../utils/securityUtils';
import {
  computeRealStudioMetrics,
  type AnalyticsWindow,
} from '../utils/studioMetrics';

export type StudioTab =
  | 'dashboard'
  | 'partner'
  | 'artists'
  | 'wallet'
  | 'tools'
  | 'account_check'
  | 'academy'
  | 'advertise';

interface StudioScreenProps {
  strings: AppStrings;
  isAdminUser: boolean;
  myProfile: PublicProfile | null;
  privateAccount: PrivateAccount | null;
  myPosts: SocialPost[];
  drafts?: PostDraft[];
  allProfiles: PublicProfile[];
  allPosts?: SocialPost[];
  allStories?: CreatorStory[];
  liveStreams?: LiveStream[];
  campaigns: AdCampaign[];
  transactions: WalletTransaction[];
  reports: ModerationReport[];
  auditLogs?: AuditLogEntry[];
  storyCleanupLogs?: StoryCleanupLog[];
  artistSounds?: ArtistSound[];
  soundSubmissions?: SoundSubmission[];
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
  onRequestPayout: (amountUsd: number, method: string) => void;
  onActivateMonetization: () => void;
  onDeletePost?: (postId: string) => void;
  onDeleteDraft?: (draftId: string) => void;
  onOpenCreate?: () => void;
  onPublishArtistSound?: (params: {
    title: string;
    genre: string;
    description: string;
    audioUrl: string | null;
    payoutPerUseUsd: number;
    budgetUsd: number;
  }) => { error?: string };
  onToggleArtistSound?: (soundId: string) => void;
  onUseSoundForVideo?: (soundId: string) => void;
  onAdminVerifyCreator: (targetUid: string, verified: boolean) => void;
  onAdminResolveReport: (
    reportId: string,
    options?: { status?: 'RESOLVED' | 'DISMISSED'; resolutionNotes?: string },
  ) => void;
  onAdminChangeRole?: (targetUid: string, role: UserRole) => void;
  onAdminToggleSuspend?: (targetUid: string) => void;
  onAdminModerateContent?: (
    targetType: 'POST' | 'STORY',
    targetId: string,
    action: 'REMOVE' | 'RESTORE',
    reason: string,
  ) => void;
  onOpenLiveStudio: () => void;
  onOpenSettings: () => void;
  allTransactions?: WalletTransaction[];
  ageVerifications?: Record<string, AgeIdentityVerification>;
  activeQualificationPeriod?: QualificationPeriod | null;
  qualificationHistory?: QualificationPeriod[];
  partnerApplications?: PartnerApplication[];
  qualifiedViewEvents?: QualifiedViewEvent[];
  premiumSubscriptions?: Record<string, PremiumSubscription>;
  verificationApplications?: VerificationApplication[];
  coinWallet?: CoinWallet | null;
  coinLedger?: CoinLedgerEntry[];
  bankWithdrawals?: BankPayoutRequest[];
  appeals?: AppealRecord[];
  aiSupportMessages?: Record<string, AiSupportMessage[]>;
  supportTickets?: HumanSupportTicket[];
  supportAssignments?: HumanSupportAssignment[];
  platformConfig?: PlatformConfiguration;
  onSubmitAgeIdentity?: (params: { birthDate: string; documentCountry: string }) => { error?: string };
  onApplyPartner?: () => { error?: string };
  onRequestPremium?: (termsAccepted: boolean) => { error?: string };
  onSubmitVerificationApp?: (params: {
    category: string;
    legalName: string;
    notabilitySummary: string;
    documentRef: string;
  }) => { error?: string };
  onRequestBankWithdrawal?: (params: {
    grossAmountUsd: number;
    providerFeeUsd?: number;
    currency: string;
    beneficiaryName: string;
    bankName: string;
    bankCountry: string;
    accountNumber: string;
    swiftBic?: string;
    idempotencyKey: string;
  }) => { error?: string };
  onAdminReviewPartnerApp?: (
    applicationId: string,
    decision: Extract<PartnerApplicationStatus, 'APPROVED' | 'REJECTED' | 'INFO_REQUESTED' | 'SUSPENDED'>,
    reason: string,
  ) => void;
  onAdminReviewVerificationApp?: (
    applicationId: string,
    decision: Extract<VerificationApplicationStatus, 'APPROVED' | 'REJECTED' | 'DOCS_REQUESTED' | 'REVOKED'>,
    reason: string,
  ) => void;
  onAdminTransitionBankWithdrawal?: (
    payoutId: string,
    nextStatus: BankPayoutStatus,
    note: string,
  ) => void;
  onAdminReviewAppeal?: (
    appealId: string,
    decision: Extract<AppealRecord['status'], 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED'>,
    note: string,
  ) => void;
  onAdminAssignSupportTicket?: (
    ticketId: string,
    agentName: string,
    action: 'ASSIGNED' | 'TRANSFERRED' | 'CLOSED',
  ) => void;
  onAdminUpdatePlatformConfig?: (patch: Partial<PlatformConfiguration>) => void;
  giftCatalog?: VideoGiftCatalogItem[];
  videoGiftRecords?: VideoGiftRecord[];
  creatorEarningsLedger?: CreatorEarningsLedgerEntry[];
  giftEligibilityHistory?: GiftEligibilityEvent[];
  followerMilestones?: FollowerMilestoneConfig[];
  achievedMilestones?: number[];
  notificationDeliveries?: NotificationDeliveryLog[];
  onAdminUpsertGiftCatalogItem?: (item: {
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
  onAdminDeleteGiftCatalogItem?: (giftId: string) => void;
  onAdminUpdateFollowerMilestone?: (milestone: FollowerMilestoneConfig) => void;
  onToast?: (msg: string) => void;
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
  allPosts,
  allStories = [],
  liveStreams = [],
  campaigns,
  transactions,
  reports,
  auditLogs = [],
  storyCleanupLogs = [],
  artistSounds = [],
  soundSubmissions = [],
  initialTab = 'dashboard',
  onDepositCard,
  onCreateAdCampaign,
  onToggleCampaign,
  onRequestPayout,
  onActivateMonetization,
  onDeletePost,
  onDeleteDraft,
  onOpenCreate,
  onPublishArtistSound,
  onToggleArtistSound,
  onUseSoundForVideo,
  onAdminVerifyCreator,
  onAdminResolveReport,
  onAdminChangeRole,
  onAdminToggleSuspend,
  onAdminModerateContent,
  onOpenLiveStudio,
  onOpenSettings,
  allTransactions = [],
  ageVerifications = {},
  activeQualificationPeriod = null,
  qualificationHistory = [],
  partnerApplications = [],
  qualifiedViewEvents = [],
  premiumSubscriptions = {},
  verificationApplications = [],
  coinWallet = null,
  coinLedger = [],
  bankWithdrawals = [],
  appeals = [],
  aiSupportMessages = {},
  supportTickets = [],
  supportAssignments = [],
  platformConfig = DEFAULT_PLATFORM_CONFIG,
  onSubmitAgeIdentity,
  onApplyPartner,
  onRequestPremium,
  onSubmitVerificationApp,
  onRequestBankWithdrawal,
  onAdminReviewPartnerApp,
  onAdminReviewVerificationApp,
  onAdminTransitionBankWithdrawal,
  onAdminReviewAppeal,
  onAdminAssignSupportTicket,
  onAdminUpdatePlatformConfig,
  giftCatalog = [],
  videoGiftRecords = [],
  creatorEarningsLedger = [],
  giftEligibilityHistory = [],
  followerMilestones = [],
  achievedMilestones = [],
  notificationDeliveries = [],
  onAdminUpsertGiftCatalogItem,
  onAdminDeleteGiftCatalogItem,
  onAdminUpdateFollowerMilestone,
  onToast,
}: StudioScreenProps) {
  const featureGates = getFeatureGates();
  const [liveStatus, setLiveStatus] = useState<BackendIntegrationStatus | null>(null);
  const paymentsLive = Boolean(
    featureGates.livePaymentsEnabled || liveStatus?.livePaymentsEnabled,
  );
  const payoutsLive = Boolean(
    featureGates.livePayoutsEnabled || liveStatus?.livePayoutsEnabled,
  );
  const ledgerSummary = computeWalletLedgerSummary(transactions);
  const [view, setView] = useState<StudioTab>(initialTab);
  const [showAdminStudio, setShowAdminStudio] = useState(false);

  useEffect(() => {
    if (!showAdminStudio) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowAdminStudio(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showAdminStudio]);

  useEffect(() => {
    let active = true;
    fetchBackendIntegrationStatus().then((status) => {
      if (active && status) setLiveStatus(status);
    });
    return () => {
      active = false;
    };
  }, []);
  const [walletTab, setWalletTab] = useState<'transactions' | 'withdrawals'>('transactions');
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
  const [payoutMethod, setPayoutMethod] = useState('M-Pesa / Mobile Money');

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
      { id: 'partner', label: 'Partner' },
      { id: 'artists', label: 'Artists' },
      { id: 'wallet', label: 'Wallet' },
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
                  ? 'bg-[#ec008c] text-white'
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
            <div className="w-full max-w-md space-y-3 rounded-t-2xl border border-[#a855f7]/35 bg-[#12091e] p-5 text-white sm:rounded-xl">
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
                {paymentsLive
                  ? 'Live payment processing is active. Card details are tokenized by the payment provider.'
                  : 'Live money movement is disabled. Preview mode validates card format locally without charging real funds.'}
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
            <div className="w-full max-w-md space-y-3 rounded-t-2xl border border-[#a855f7]/35 bg-[#12091e] p-5 text-white sm:rounded-xl">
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
            <div className="w-full max-w-md space-y-3 rounded-t-2xl border border-[#a855f7]/35 bg-[#12091e] p-5 text-white sm:rounded-xl">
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
              {!payoutsLive && (
                <p className="rounded-xl border border-[#ffb800]/30 bg-[#ffb800]/10 px-3 py-2 text-[11px] text-[#fde68a]">
                  Live payouts are currently disabled until a verified payment provider is configured. Requests are recorded as pending preview entries only.
                </p>
              )}
              <p className="text-xs text-[#a89bb8]">
                Available earnings: ${(privateAccount?.totalEarningsUsd ?? 0).toFixed(2)} • Wallet balance: ${metrics.walletBalanceUsd.toFixed(2)}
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
            <div className="w-full max-w-sm space-y-3 rounded-xl border border-[#a855f7]/35 bg-[#12091e] p-5 text-white">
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
            <div className="w-full max-w-md space-y-3 rounded-t-2xl border border-[#a855f7]/40 bg-[#12091e] p-5 text-white sm:rounded-xl">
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
    <div className="h-full w-full overflow-y-auto overscroll-y-contain bg-black pb-28 text-white no-scrollbar">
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
        <h1 className="font-display text-lg font-bold">
          {view === 'wallet'
            ? 'My Wallet'
            : view === 'artists'
              ? 'Work With Artists'
              : 'Creator Studio'}
        </h1>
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

      {view === 'partner' ? (
        <PartnerProgramPanel
          myProfile={myProfile}
          privateAccount={privateAccount}
          activePeriod={activeQualificationPeriod}
          qualificationHistory={qualificationHistory}
          partnerApplications={partnerApplications}
          qualifiedViewEvents={qualifiedViewEvents}
          ageVerification={myProfile ? (ageVerifications[myProfile.userId] ?? null) : null}
          premiumSubscription={myProfile ? (premiumSubscriptions[myProfile.userId] ?? null) : null}
          verificationApplications={verificationApplications}
          platformConfig={platformConfig}
          onSubmitAgeIdentity={(p) =>
            onSubmitAgeIdentity ? onSubmitAgeIdentity(p) : { error: 'Unavailable' }
          }
          onApplyPartner={() =>
            onApplyPartner ? onApplyPartner() : { error: 'Unavailable' }
          }
          onRequestPremium={(accepted) =>
            onRequestPremium ? onRequestPremium(accepted) : { error: 'Unavailable' }
          }
          onSubmitVerificationApp={(p) =>
            onSubmitVerificationApp ? onSubmitVerificationApp(p) : { error: 'Unavailable' }
          }
          onToast={(msg) => onToast?.(msg)}
        />
      ) : view === 'artists' ? (
        <WorkWithArtistsView
          myUserId={myProfile?.userId ?? ''}
          walletBalanceUsd={metrics.walletBalanceUsd}
          artistSounds={artistSounds}
          soundSubmissions={soundSubmissions}
          onPublishArtistSound={(params) =>
            onPublishArtistSound
              ? onPublishArtistSound(params)
              : { error: 'Sound publishing is unavailable right now.' }
          }
          onToggleArtistSound={(soundId) => onToggleArtistSound?.(soundId)}
          onUseSoundForVideo={(soundId) => onUseSoundForVideo?.(soundId)}
          onOpenWallet={() => setView('wallet')}
        />
      ) : view === 'wallet' ? (
        <div className="space-y-4 px-4">
          {/* Glowing Wallet Hero Card (Showcase Panel 7) */}
          <div className="tu-wallet-hero rounded-[24px] p-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <span className="flex h-13 w-13 shrink-0 items-center justify-center rounded-lg bg-[#ec008c] text-white">
                  <Wallet className="h-6 w-6" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#c4b5d8]">
                    Available Balance
                  </p>
                  <p className="font-display text-3xl font-extrabold tracking-tight text-white tabular-nums">
                    ${metrics.walletBalanceUsd.toFixed(2)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowWithdraw(true)}
                className="shrink-0 rounded-lg bg-[#ec008c] px-4 py-2 font-display text-xs font-semibold text-white hover:brightness-110 cursor-pointer"
              >
                Withdraw
              </button>
            </div>
            <p className="mt-3 text-[10px] text-[#b8a9cc]">
              15% platform service fee applies to gifts and payouts. Payment-provider fees are separate.
            </p>
          </div>

          {myProfile && (
            <GiftEligibilityCard
              followersCount={myProfile.followersCount}
              userId={myProfile.userId}
              suspended={Boolean(myProfile.suspended)}
              milestones={followerMilestones}
              achievedThresholds={achievedMilestones}
              giftsReceived={videoGiftRecords.filter((g) => g.recipientId === myProfile.userId)}
              giftsSent={videoGiftRecords.filter((g) => g.senderId === myProfile.userId)}
              earningsLedger={creatorEarningsLedger}
            />
          )}

          {myProfile && (
            <CreatorMonetizationHub
              followersCount={myProfile.followersCount}
              qualifiedViews3Mo={activeQualificationPeriod?.periodQualifiedViews ?? 0}
              identityVerified={ageVerifications[myProfile.userId]?.identityStatus === 'VERIFIED'}
              isAdult18Plus={Boolean(ageVerifications[myProfile.userId]?.isAdultDeclared)}
              suspended={Boolean(myProfile.suspended)}
              onToast={onToast}
            />
          )}

          {/* 2x2 Stat Grid: Gifts | Diamonds | Rewards | Total Earned (Real Computed Values) */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl tu-card-purple p-4 text-center space-y-1">
              <span className="mx-auto flex h-9 w-9 items-center justify-center rounded-xl bg-[#ec008c]/20 text-[#ff79c6]">
                <Gift className="h-4.5 w-4.5" />
              </span>
              <p className="text-xs font-semibold text-[#c4b5d8]">Gifts</p>
              <p className="font-display text-lg font-bold text-white tabular-nums">
                ${metrics.giftsEarnedUsd.toFixed(2)}
              </p>
            </div>
            <div className="rounded-2xl tu-card-purple p-4 text-center space-y-1">
              <span className="mx-auto flex h-9 w-9 items-center justify-center rounded-xl bg-[#2da8ff]/20 text-[#7dd3fc]">
                <Gem className="h-4.5 w-4.5" />
              </span>
              <p className="text-xs font-semibold text-[#c4b5d8]">Diamonds</p>
              <p className="font-display text-lg font-bold text-white tabular-nums">
                {Math.round(metrics.giftsEarnedUsd * 10)}
              </p>
            </div>
            <div className="rounded-2xl tu-card-purple p-4 text-center space-y-1">
              <span className="mx-auto flex h-9 w-9 items-center justify-center rounded-xl bg-[#ffb800]/20 text-[#fde047]">
                <Star className="h-4.5 w-4.5" />
              </span>
              <p className="text-xs font-semibold text-[#c4b5d8]">Rewards</p>
              <p className="font-display text-lg font-bold text-white tabular-nums">
                ${metrics.adCreditUsd.toFixed(2)}
              </p>
            </div>
            <div className="rounded-2xl tu-card-purple p-4 text-center space-y-1">
              <span className="mx-auto flex h-9 w-9 items-center justify-center rounded-xl bg-[#10d981]/20 text-[#6ee7b7]">
                <TrendingUp className="h-4.5 w-4.5" />
              </span>
              <p className="text-xs font-semibold text-[#c4b5d8]">Total Earned</p>
              <p className="font-display text-lg font-bold text-white tabular-nums">
                ${metrics.totalEarningsUsd.toFixed(2)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-2xl border border-[#a855f7]/20 bg-[#12091e] px-3.5 py-2.5 flex items-center justify-between">
              <span className="text-[#a89bb8]">Pending Payouts</span>
              <span className="font-bold text-[#ffb800] tabular-nums">
                ${ledgerSummary.pendingWithdrawalsUsd.toFixed(2)}
              </span>
            </div>
            <div className="rounded-2xl border border-[#a855f7]/20 bg-[#12091e] px-3.5 py-2.5 flex items-center justify-between">
              <span className="text-[#a89bb8]">Platform Fees (15%)</span>
              <span className="font-bold text-[#fda4af] tabular-nums">
                ${ledgerSummary.platformFeesUsd.toFixed(2)}
              </span>
            </div>
          </div>

          {!paymentsLive && (
            <div className="rounded-2xl border border-[#ffb800]/30 bg-[#ffb800]/10 px-3.5 py-2.5 text-[11px] text-[#fde68a]">
              Live money movement is paused until payment provider credentials and webhooks are activated on the server.
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setToAds(false);
              setShowDeposit(true);
            }}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl border border-[#a855f7]/35 bg-[#160d24] text-xs font-bold text-white hover:bg-[#221338] cursor-pointer"
          >
            <CreditCard className="h-4 w-4 text-[#ff79c6]" />
            <span>{strings.depositCardBtn}</span>
          </button>

          {/* Transactions | Withdrawals Underline Tabs */}
          <div className="grid grid-cols-2 border-b border-white/10">
            <button
              type="button"
              onClick={() => setWalletTab('transactions')}
              className={`relative pb-2.5 text-sm font-bold transition cursor-pointer ${
                walletTab === 'transactions' ? 'text-white' : 'text-[#9382aa]'
              }`}
            >
              Transactions
              {walletTab === 'transactions' && (
                <span className="absolute inset-x-4 bottom-0 h-[2.5px] rounded-full bg-[#ec008c]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setWalletTab('withdrawals')}
              className={`relative pb-2.5 text-sm font-bold transition cursor-pointer ${
                walletTab === 'withdrawals' ? 'text-white' : 'text-[#9382aa]'
              }`}
            >
              Withdrawals
              {walletTab === 'withdrawals' && (
                <span className="absolute inset-x-4 bottom-0 h-[2.5px] rounded-full bg-[#ec008c]" />
              )}
            </button>
          </div>

          {(() => {
            const visibleTx =
              walletTab === 'withdrawals'
                ? transactions.filter((t) => t.type === 'PAYOUT')
                : transactions;
            if (visibleTx.length === 0) {
              return (
                <div className="rounded-2xl border border-white/10 bg-[#12091e] px-4 py-8 text-center text-xs text-[#a89bb8]">
                  {walletTab === 'withdrawals'
                    ? 'No withdrawal requests yet.'
                    : 'No transactions recorded yet.'}
                </div>
              );
            }
            return (
              <div className="space-y-2">
                {visibleTx.map((tx) => {
                  const isNegative =
                    tx.type === 'PAYOUT' ||
                    tx.type === 'PLATFORM_FEE' ||
                    tx.type === 'SOUND_CAMPAIGN_FUND';
                  const tileStyle =
                    tx.type === 'GIFT_EARNED'
                      ? 'bg-[#7c3aed]/25 text-[#e9d5ff]'
                      : tx.type === 'SOUND_REWARD'
                        ? 'bg-[#10d981]/20 text-[#6ee7b7]'
                        : tx.type === 'SOUND_CAMPAIGN_FUND'
                          ? 'bg-[#ec008c]/20 text-[#ff79c6]'
                          : tx.type === 'PAYOUT'
                            ? 'bg-[#f97316]/25 text-[#fdba74]'
                            : 'bg-[#eab308]/25 text-[#fde047]';
                  const IconComp =
                    tx.type === 'GIFT_EARNED'
                      ? Gift
                      : tx.type === 'SOUND_REWARD' || tx.type === 'SOUND_CAMPAIGN_FUND'
                        ? Music2
                        : tx.type === 'PAYOUT'
                          ? ArrowUpRight
                          : Star;
                  return (
                    <button
                      key={tx.id}
                      type="button"
                      onClick={() => setSelectedReceipt(tx)}
                      className="flex w-full items-center gap-3 rounded-2xl border border-white/8 bg-[#12091e] px-3.5 py-3 text-left transition hover:border-[#a855f7]/45 cursor-pointer"
                    >
                      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tileStyle}`}>
                        <IconComp className="h-4.5 w-4.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-white">
                          {tx.description}
                        </p>
                        <p className="text-[10px] text-[#9382aa]">
                          {new Date(tx.createdAt).toLocaleString()} • {tx.status}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 text-xs font-extrabold tabular-nums ${
                          isNegative ? 'text-[#fda4af]' : 'text-[#10d981]'
                        }`}
                      >
                        {isNegative ? '- ' : '+ '}${tx.amountUsd.toFixed(2)}
                      </span>
                    </button>
                  );
                })}
              </div>
            );
          })()}

          <CoinBankWalletPanel
            myUserId={myProfile?.userId ?? ''}
            coinWallet={coinWallet}
            coinLedger={coinLedger}
            bankWithdrawals={bankWithdrawals}
            platformConfig={platformConfig}
            liveStatus={liveStatus}
            onRequestBankWithdrawal={(params) =>
              onRequestBankWithdrawal
                ? onRequestBankWithdrawal(params)
                : { error: 'Bank withdrawal service unavailable.' }
            }
            onToast={(msg) => onToast?.(msg)}
          />
        </div>
      ) : view === 'advertise' ? (
        <div className="space-y-4 px-4">
          <div className="relative overflow-hidden rounded-xl border border-[#a855f7]/35 tu-header-glow p-6 text-center">
            <div className="mx-auto mb-3 flex h-20 w-20 items-center justify-center rounded-lg bg-[#180e26] border border-[#a855f7]/30">
              <Megaphone className="h-10 w-10 text-white" />
            </div>
            <h2 className="font-display text-xl font-bold text-white">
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
              className="mt-4 h-12 w-full rounded-2xl bg-[#ec008c] font-display text-sm font-bold text-white transition hover:bg-[#ff1b99] cursor-pointer"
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
                  Requires a connected server job queue to schedule posts.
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
              <p className="font-display text-base font-bold text-white">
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
                <p className="truncate font-display text-base font-bold text-white">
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
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#ec008c] px-3 py-1.5 text-[11px] font-bold text-white cursor-pointer"
            >
              <Megaphone className="h-3.5 w-3.5" />
              <span>Promote</span>
            </button>
          </div>

          {/* Launch LIVE Studio Banner */}
          <button
            type="button"
            onClick={onOpenLiveStudio}
            className="flex w-full items-center justify-between gap-3 rounded-lg border border-[#ec008c]/40 bg-[#0e0717] p-4 text-left transition hover:brightness-110 cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#ec008c] text-white">
                <Radio className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="font-display text-sm font-bold text-white">
                  Open LIVE Studio
                </p>
                <p className="truncate text-[11px] text-white/80">
                  Cameras, Mic Mixer, Screen Share, Guests &amp; Recording
                </p>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 shrink-0 text-white" />
          </button>

          {/* Work With Artists Shortcut Card */}
          <button
            type="button"
            onClick={() => setView('artists')}
            className="flex w-full items-center justify-between gap-3 rounded-2xl tu-card-purple p-4 text-left transition hover:border-[#ec008c]/65 cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#180e26] border border-[#a855f7]/30 text-[#ec008c]">
                <Music2 className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="font-display text-sm font-bold text-white">
                  Work With Artists
                </p>
                <p className="truncate text-[11px] text-[#c4b5d8]">
                  {(() => {
                    const activeCount = artistSounds.filter((s) => s.status === 'ACTIVE').length;
                    return activeCount > 0
                      ? `${activeCount} paid ${activeCount === 1 ? 'sound' : 'sounds'} • Post a sound or earn 85% net`
                      : 'Post your sound & fund rewards, or use sounds to earn';
                  })()}
                </p>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 shrink-0 text-[#c4b5d8]" />
          </button>

          {/* 2 Real KPI Cards */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl tu-card-purple p-4">
              <p className="text-[11px] font-medium text-[#a89bb8]">
                Total Views
              </p>
              <p className="mt-1 font-display text-2xl font-bold text-white tabular-nums">
                {formatCompactCount(metrics.totalViews)}
              </p>
              <p className="mt-1 text-[10px] font-semibold text-[#c4b5d8]">
                {metrics.postsCount} {metrics.postsCount === 1 ? 'post' : 'posts'} ({range})
              </p>
            </div>
            <div className="rounded-2xl tu-card-purple p-4">
              <p className="text-[11px] font-medium text-[#a89bb8]">New Followers</p>
              <p className="mt-1 font-display text-2xl font-bold text-white tabular-nums">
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
                  <span className="font-display text-2xl font-bold text-white tabular-nums">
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
                      ? 'bg-[#ec008c] text-white'
                      : 'bg-white/10 text-[#a89bb8] hover:text-white'
                  }`}
                >
                  {r === 'ALL' ? '1Y' : r}
                </button>
              ))}
            </div>
          </div>

          {/* Creator Fan Gift Progress (Computed from real followersCount) */}
          <div className="rounded-2xl tu-card-purple p-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ffb800]/20 text-[#ffb800]">
                <Trophy className="h-5 w-5" />
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-[#a89bb8]">
                  Creator Fan Gift Progress
                </p>
                <p className="font-display text-lg font-bold text-white tabular-nums">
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
              Next level: 100K followers ({formatCompactCount(metrics.followersCount)} current)
            </p>
          </div>

          {/* Full-Width Purple Gradient Go Live CTA (Showcase Panel 3) */}
          <button
            type="button"
            onClick={onOpenLiveStudio}
            className="flex h-13 w-full items-center justify-center gap-2 rounded-lg bg-[#ec008c] font-display text-sm font-semibold text-white transition hover:brightness-110 active:scale-[0.98] cursor-pointer"
          >
            <Radio className="h-5 w-5" />
            <span>Go Live</span>
          </button>

          {/* Wallet Card with Explicit 15% Fee Disclosure */}
          <div className="rounded-2xl tu-card-purple p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#ec008c]/20 text-[#ff79c6]">
                  <Wallet className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-xs font-medium text-[#a89bb8]">My Wallet</p>
                  <p className="font-display text-2xl font-bold text-white tabular-nums">
                    ${metrics.walletBalanceUsd.toFixed(2)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowWithdraw(true)}
                className="rounded-xl bg-[#ec008c] px-5 py-2.5 font-display text-xs font-bold text-white hover:bg-[#ff1b99] cursor-pointer"
              >
                Withdraw
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 border-t border-white/10 pt-2.5 text-[11px]">
              <div>
                <p className="text-[#a89bb8]">Earnings</p>
                <p className="font-bold text-white tabular-nums">${metrics.totalEarningsUsd.toFixed(2)}</p>
              </div>
              <div>
                <p className="text-[#a89bb8]">Gifts (Net)</p>
                <p className="font-bold text-[#10d981] tabular-nums">${metrics.giftsEarnedUsd.toFixed(2)}</p>
              </div>
              <div>
                <p className="text-[#a89bb8]">Ad Credit</p>
                <p className="font-bold text-[#d8b4fe] tabular-nums">${metrics.adCreditUsd.toFixed(2)}</p>
              </div>
            </div>
            <p className="text-[10px] text-[#a89bb8]">
              15% platform service fee applies to gifts and payouts. Payment-provider fees are separate.
            </p>
          </div>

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

          {/* Role-Gated Global Admin Studio Launcher & Full-Viewport Workspace */}
          {(isAdminUser || canAccessAdminConsole(myProfile?.role)) && (
            <>
              <div className="rounded-lg border border-[#a855f7]/25 bg-[#0e0717] p-4 text-white space-y-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-white">
                      Talent Unbound Admin Studio
                    </h3>
                    <p className="mt-0.5 text-xs text-[#a89bb8]">
                      Desktop operations console for users, verification, moderation, analytics, and security.
                    </p>
                  </div>
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#a855f7]/35 bg-[#180e26] text-xs font-bold text-[#ec008c]">
                    T
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-md border border-[#a855f7]/20 bg-[#180e26] px-3 py-2">
                    <p className="text-[10px] font-medium text-[#a89bb8]">Users</p>
                    <p className="text-base font-semibold text-white tabular-nums">
                      {allProfiles.length.toLocaleString()}
                    </p>
                  </div>
                  <div className="rounded-md border border-[#a855f7]/20 bg-[#180e26] px-3 py-2">
                    <p className="text-[10px] font-medium text-[#a89bb8]">Open Reports</p>
                    <p className="text-base font-semibold text-[#f43f5e] tabular-nums">
                      {reports.filter((r) => r.status === 'OPEN' || r.status === 'REVIEWED').length}
                    </p>
                  </div>
                  <div className="rounded-md border border-[#a855f7]/20 bg-[#180e26] px-3 py-2">
                    <p className="text-[10px] font-medium text-[#a89bb8]">Verifications</p>
                    <p className="text-base font-semibold text-[#a855f7] tabular-nums">
                      {verificationApplications.filter((v) => v.status === 'PENDING').length}
                    </p>
                  </div>
                  <div className="rounded-md border border-[#a855f7]/20 bg-[#180e26] px-3 py-2">
                    <p className="text-[10px] font-medium text-[#a89bb8]">Qualified Views</p>
                    <p className="text-base font-semibold text-[#2da8ff] tabular-nums">
                      {qualifiedViewEvents.filter((e) => e.classification === 'QUALIFIED').length.toLocaleString()}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAdminStudio(true)}
                  className="flex h-10 w-full items-center justify-center rounded-md bg-[#ec008c] text-xs font-semibold text-white hover:bg-[#ff2aa3] cursor-pointer"
                >
                  Open Admin Studio
                </button>
              </div>

              {showAdminStudio &&
                typeof document !== 'undefined' &&
                createPortal(
                  <div className="fixed inset-0 z-[65] bg-[#000000]">
                    <AdminModerationPanel
                      myProfile={myProfile}
                      allProfiles={allProfiles}
                      allPosts={allPosts ?? myPosts}
                      allStories={allStories}
                      liveStreams={liveStreams}
                      reports={reports}
                      auditLogs={auditLogs}
                      storyCleanupLogs={storyCleanupLogs}
                      allTransactions={allTransactions}
                      ageVerifications={ageVerifications}
                      partnerApplications={partnerApplications}
                      qualifiedViewEvents={qualifiedViewEvents}
                      premiumSubscriptions={premiumSubscriptions}
                      verificationApplications={verificationApplications}
                      coinLedger={coinLedger}
                      bankWithdrawals={bankWithdrawals}
                      appeals={appeals}
                      aiSupportMessages={aiSupportMessages}
                      supportTickets={supportTickets}
                      supportAssignments={supportAssignments}
                      platformConfig={platformConfig}
                      onClose={() => setShowAdminStudio(false)}
                      onVerifyCreator={onAdminVerifyCreator}
                      onChangeRole={onAdminChangeRole}
                      onToggleSuspend={onAdminToggleSuspend}
                      onModerateContent={onAdminModerateContent}
                      onResolveReport={onAdminResolveReport}
                      onReviewPartnerApp={onAdminReviewPartnerApp}
                      onReviewVerificationApp={onAdminReviewVerificationApp}
                      onTransitionBankWithdrawal={onAdminTransitionBankWithdrawal}
                      onReviewAppeal={onAdminReviewAppeal}
                      onAssignSupportTicket={onAdminAssignSupportTicket}
                      onUpdatePlatformConfig={onAdminUpdatePlatformConfig}
                      giftCatalog={giftCatalog}
                      videoGiftRecords={videoGiftRecords}
                      creatorEarningsLedger={creatorEarningsLedger}
                      giftEligibilityHistory={giftEligibilityHistory}
                      followerMilestones={followerMilestones}
                      notificationDeliveries={notificationDeliveries}
                      onUpsertGiftCatalogItem={onAdminUpsertGiftCatalogItem}
                      onDeleteGiftCatalogItem={onAdminDeleteGiftCatalogItem}
                      onUpdateFollowerMilestone={onAdminUpdateFollowerMilestone}
                    />
                  </div>,
                  document.body,
                )}
            </>
          )}
        </div>
      )}

      {renderModals()}
    </div>
  );
}
