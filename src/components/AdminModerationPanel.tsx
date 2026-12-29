import {
  Activity,
  ArrowLeft,
  Award,
  BadgeCheck,
  Bell,
  Building2,
  CheckCircle2,
  ChevronRight,
  Coins,
  CreditCard,
  Crown,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Flag,
  Gift,
  Globe,
  Headphones,
  LayoutDashboard,
  Menu,
  MessageSquare,
  Radio,
  RotateCcw,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Trophy,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  ADMIN_EMAIL,
  OFFICIAL_MODERATION_REASONS,
  type AuditLogEntry,
  type CreatorStory,
  type LiveStream,
  type ModerationReport,
  type PublicProfile,
  type SocialPost,
  type StoryCleanupLog,
  type UserRole,
  type WalletTransaction,
} from '../types/talent';
import {
  AUTHORIZED_SUPPORT_TEAM,
  DEFAULT_PLATFORM_CONFIG,
  aggregateCountryAdRevenue,
  type AgeIdentityVerification,
  type AiSupportMessage,
  type AppealRecord,
  type BankPayoutRequest,
  type BankPayoutStatus,
  type CoinLedgerEntry,
  type HumanSupportAssignment,
  type HumanSupportTicket,
  type PartnerApplication,
  type PartnerApplicationStatus,
  type PlatformConfiguration,
  type PremiumSubscription,
  type QualifiedViewEvent,
  type VerificationApplication,
  type VerificationApplicationStatus,
} from '../utils/monetizationUtils';
import { formatCurrency, formatLocalDateTime } from '../utils/i18nFormat';
import {
  ROLE_LABELS,
  anonymizeActorId,
  canManageRoles,
  canSuspendUser,
  canViewAuditLogs,
} from '../utils/securityPolicy';
import { AdminOverviewSection } from './admin/AdminOverviewSection';
import {
  AdminAvatar,
  AdminConfirmDialog,
  AdminEmptyState,
  AdminPanel,
  AdminStatCard,
  AdminStatusText,
  AdminUserDetailModal,
  VerificationTick,
} from './admin/AdminShared';
import { AdminViewsAndBotPolicy } from './admin/AdminViewsAndBotPolicy';

import { AdminFinanceConsole } from './admin/AdminFinanceConsole';
import { AdminGlobalAdsPanel } from './admin/AdminGlobalAdsPanel';
import { AdminGiftsAndNotifications } from './admin/AdminGiftsAndNotifications';
import type {
  CreatorEarningsLedgerEntry,
  FollowerMilestoneConfig,
  GiftEligibilityEvent,
  NotificationDeliveryLog,
  VideoGiftCatalogItem,
  VideoGiftRecord,
} from '../types/talent';

export type AdminSection =
  | 'overview'
  | 'creators'
  | 'users'
  | 'partner'
  | 'monetization'
  | 'qualified_views'
  | 'ad_revenue'
  | 'premium'
  | 'verifications'
  | 'coins_wallet'
  | 'withdrawals'
  | 'deposits'
  | 'live_sessions'
  | 'gifts_rewards'
  | 'content_moderation'
  | 'comments'
  | 'reports'
  | 'appeals'
  | 'ai_support'
  | 'human_inbox'
  | 'support_team'
  | 'notifications'
  | 'platform_config'
  | 'security'
  | 'reconciliation'
  | 'countries'
  | 'video_gifts'
  | 'milestones'
  | 'push_delivery'
  | 'audit_logs';

interface AdminModerationPanelProps {
  myProfile: PublicProfile | null;
  allProfiles: PublicProfile[];
  allPosts: SocialPost[];
  allStories: CreatorStory[];
  liveStreams: LiveStream[];
  reports: ModerationReport[];
  auditLogs: AuditLogEntry[];
  storyCleanupLogs: StoryCleanupLog[];
  allTransactions?: WalletTransaction[];
  ageVerifications?: Record<string, AgeIdentityVerification>;
  partnerApplications?: PartnerApplication[];
  qualifiedViewEvents?: QualifiedViewEvent[];
  premiumSubscriptions?: Record<string, PremiumSubscription>;
  verificationApplications?: VerificationApplication[];
  coinLedger?: CoinLedgerEntry[];
  bankWithdrawals?: BankPayoutRequest[];
  appeals?: AppealRecord[];
  aiSupportMessages?: Record<string, AiSupportMessage[]>;
  supportTickets?: HumanSupportTicket[];
  supportAssignments?: HumanSupportAssignment[];
  platformConfig?: PlatformConfiguration;
  onClose?: () => void;
  onVerifyCreator: (targetUid: string, verified: boolean) => void;
  onChangeRole?: (targetUid: string, role: UserRole) => void;
  onToggleSuspend?: (targetUid: string) => void;
  onModerateContent?: (
    targetType: 'POST' | 'STORY',
    targetId: string,
    action: 'REMOVE' | 'RESTORE',
    reason: string,
  ) => void;
  onResolveReport: (
    reportId: string,
    options?: { status?: 'RESOLVED' | 'DISMISSED'; resolutionNotes?: string },
  ) => void;
  onReviewPartnerApp?: (
    applicationId: string,
    decision: Extract<PartnerApplicationStatus, 'APPROVED' | 'REJECTED' | 'INFO_REQUESTED' | 'SUSPENDED'>,
    reason: string,
  ) => void;
  onReviewVerificationApp?: (
    applicationId: string,
    decision: Extract<VerificationApplicationStatus, 'APPROVED' | 'REJECTED' | 'DOCS_REQUESTED' | 'REVOKED'>,
    reason: string,
  ) => void;
  onTransitionBankWithdrawal?: (
    payoutId: string,
    nextStatus: BankPayoutStatus,
    note: string,
  ) => void;
  onReviewAppeal?: (
    appealId: string,
    decision: Extract<AppealRecord['status'], 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED'>,
    note: string,
  ) => void;
  onAssignSupportTicket?: (
    ticketId: string,
    agentName: string,
    action: 'ASSIGNED' | 'TRANSFERRED' | 'CLOSED',
  ) => void;
  onUpdatePlatformConfig?: (patch: Partial<PlatformConfiguration>) => void;
  giftCatalog?: VideoGiftCatalogItem[];
  videoGiftRecords?: VideoGiftRecord[];
  creatorEarningsLedger?: CreatorEarningsLedgerEntry[];
  giftEligibilityHistory?: GiftEligibilityEvent[];
  followerMilestones?: FollowerMilestoneConfig[];
  notificationDeliveries?: NotificationDeliveryLog[];
  onUpsertGiftCatalogItem?: (item: {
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
  onDeleteGiftCatalogItem?: (giftId: string) => void;
  onUpdateFollowerMilestone?: (milestone: FollowerMilestoneConfig) => void;
}

interface NavItem {
  id: AdminSection;
  label: string;
  icon: typeof Shield;
  adminOnly?: boolean;
  badge?: number;
}

interface PendingConfirm {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
}

export function AdminModerationPanel({
  myProfile,
  allProfiles,
  allPosts,
  allStories,
  liveStreams,
  reports,
  auditLogs,
  storyCleanupLogs,
  allTransactions = [],
  ageVerifications = {},
  partnerApplications = [],
  qualifiedViewEvents = [],
  premiumSubscriptions = {},
  verificationApplications = [],
  coinLedger = [],
  bankWithdrawals = [],
  appeals = [],
  aiSupportMessages = {},
  supportTickets = [],
  supportAssignments = [],
  platformConfig = DEFAULT_PLATFORM_CONFIG,
  onClose,
  onVerifyCreator,
  onChangeRole,
  onToggleSuspend,
  onModerateContent,
  onResolveReport,
  onReviewPartnerApp,
  onReviewVerificationApp,
  onTransitionBankWithdrawal,
  onReviewAppeal,
  onAssignSupportTicket,
  onUpdatePlatformConfig,
  giftCatalog = [],
  videoGiftRecords = [],
  creatorEarningsLedger = [],
  giftEligibilityHistory = [],
  followerMilestones = [],
  notificationDeliveries = [],
  onUpsertGiftCatalogItem,
  onDeleteGiftCatalogItem,
  onUpdateFollowerMilestone,
}: AdminModerationPanelProps) {
  const [section, setSection] = useState<AdminSection>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [showNotifMenu, setShowNotifMenu] = useState(false);
  const [userQuery, setUserQuery] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState<'ALL' | 'ACTIVE' | 'SUSPENDED' | 'VERIFIED'>('ALL');
  const [reportFilter, setReportFilter] = useState<'OPEN' | 'ALL'>('OPEN');
  const [auditQuery, setAuditQuery] = useState('');
  const [resolutionNotesById, setResolutionNotesById] = useState<Record<string, string>>({});
  const [verificationNotesById, setVerificationNotesById] = useState<Record<string, string>>({});
  const [selectedVerificationId, setSelectedVerificationId] = useState<string | null>(null);
  const [moderationReason, setModerationReason] = useState(OFFICIAL_MODERATION_REASONS[0]?.label ?? 'Community guidelines violation');
  const [selectedAgentByTicket, setSelectedAgentByTicket] = useState<Record<string, string>>({});
  const [selectedUser, setSelectedUser] = useState<PublicProfile | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);

  const actorRole: UserRole = myProfile?.role ?? 'MODERATOR';
  const showAdminFinance = canViewAuditLogs(actorRole);
  const canAssignRoles = canManageRoles(actorRole);

  const stats = useMemo(() => {
    const now = Date.now();
    const suspendedCount = allProfiles.filter((p) => p.suspended).length;
    const creatorsCount = allProfiles.filter((p) => (p.role ?? 'CREATOR') === 'CREATOR').length;
    const monetizedCount = allProfiles.filter((p) => p.monetized).length;
    const activeStories = allStories.filter((s) => s.expiresAt > now && !s.removedByModeration).length;
    const activeLives = liveStreams.filter((l) => l.status === 'LIVE').length;
    const pendingReports = reports.filter((r) => r.status === 'OPEN' || r.status === 'REVIEWED').length;
    const pendingPartners = partnerApplications.filter((a) => a.status === 'PENDING').length;
    const pendingVerifications = verificationApplications.filter((v) => v.status === 'PENDING').length;
    const openAppeals = appeals.filter((a) => a.status === 'OPEN' || a.status === 'UNDER_REVIEW').length;
    const openTickets = supportTickets.filter((t) => t.status !== 'CLOSED' && t.status !== 'RESOLVED').length;
    const pendingBankWithdrawals = bankWithdrawals.filter((w) => w.status === 'REQUESTED' || w.status === 'UNDER_REVIEW').length;
    const qualifiedCount = qualifiedViewEvents.filter((e) => e.classification === 'QUALIFIED').length;
    const botBlockedCount = qualifiedViewEvents.filter((e) => e.classification === 'INVALID_BOT').length;
    const duplicateCount = qualifiedViewEvents.filter((e) => e.classification === 'INVALID_DUPLICATE').length;
    const shortViewCount = qualifiedViewEvents.filter((e) => e.classification === 'INVALID_SHORT').length;
    const invalidCount = botBlockedCount + duplicateCount + shortViewCount;
    return {
      totalUsers: allProfiles.length,
      activeUsers: allProfiles.length - suspendedCount,
      suspendedCount,
      creatorsCount,
      monetizedCount,
      totalPosts: allPosts.filter((p) => !p.removedByModeration).length,
      removedPosts: allPosts.filter((p) => p.removedByModeration).length,
      activeStories,
      activeLives,
      pendingReports,
      pendingPartners,
      pendingVerifications,
      openAppeals,
      openTickets,
      pendingBankWithdrawals,
      qualifiedCount,
      botBlockedCount,
      duplicateCount,
      shortViewCount,
      invalidCount,
    };
  }, [
    allProfiles,
    allPosts,
    allStories,
    liveStreams,
    reports,
    partnerApplications,
    verificationApplications,
    appeals,
    supportTickets,
    bankWithdrawals,
    qualifiedViewEvents,
  ]);

  const countryRows = useMemo(() => aggregateCountryAdRevenue(qualifiedViewEvents), [qualifiedViewEvents]);

  const totalPendingAlerts =
    stats.pendingReports +
    stats.openAppeals +
    stats.openTickets +
    (showAdminFinance ? stats.pendingVerifications + stats.pendingPartners + stats.pendingBankWithdrawals : 0);

  const navGroups: { heading: string; items: NavItem[] }[] = [
    {
      heading: 'Overview',
      items: [
        { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'users', label: 'Users', icon: Users },
        { id: 'creators', label: 'Creators', icon: Award },
        {
          id: 'verifications',
          label: 'Verification Center',
          icon: BadgeCheck,
          adminOnly: true,
          badge: stats.pendingVerifications || undefined,
        },
      ],
    },
    {
      heading: 'Trust & Safety',
      items: [
        { id: 'content_moderation', label: 'Moderation', icon: EyeOff },
        { id: 'reports', label: 'Reports', icon: Flag, badge: stats.pendingReports || undefined },
        { id: 'appeals', label: 'Appeals', icon: ShieldAlert, badge: stats.openAppeals || undefined },
        { id: 'comments', label: 'Comments & Safety', icon: MessageSquare },
        { id: 'live_sessions', label: 'LIVE Sessions', icon: Radio },
      ],
    },
    {
      heading: 'Analytics & Revenue',
      items: [
        { id: 'qualified_views', label: 'Analytics & Bot Policy', icon: Activity, adminOnly: true },
        { id: 'ad_revenue', label: 'Ad Revenue', icon: TrendingUp, adminOnly: true },
        { id: 'countries', label: 'Countries', icon: Globe, adminOnly: true },
        { id: 'partner', label: 'Partner Program', icon: Award, adminOnly: true, badge: stats.pendingPartners || undefined },
        { id: 'monetization', label: 'Monetization', icon: Wallet, adminOnly: true },
        { id: 'premium', label: 'Premium ($15/mo)', icon: Crown, adminOnly: true },
        { id: 'withdrawals', label: 'Withdrawals', icon: Building2, adminOnly: true, badge: stats.pendingBankWithdrawals || undefined },
        { id: 'coins_wallet', label: 'Coins & Wallet', icon: Coins, adminOnly: true },
        { id: 'deposits', label: 'Deposits', icon: CreditCard, adminOnly: true },
        { id: 'gifts_rewards', label: 'Gifts & Rewards', icon: Gift, adminOnly: true },
        { id: 'video_gifts', label: 'Video Gifts & Catalog', icon: Gift, adminOnly: true },
        { id: 'milestones', label: 'Milestones (1,000+)', icon: Trophy, adminOnly: true },
        { id: 'reconciliation', label: 'Reconciliation', icon: FileSpreadsheet, adminOnly: true },
      ],
    },
    {
      heading: 'Operations',
      items: [
        { id: 'human_inbox', label: 'Support Tickets', icon: Headphones, badge: stats.openTickets || undefined },
        { id: 'support_team', label: 'Support Team', icon: Users, adminOnly: true },
        { id: 'ai_support', label: 'AI Support', icon: MessageSquare, adminOnly: true },
        { id: 'push_delivery', label: 'Push Delivery (FCM)', icon: Bell, adminOnly: true },
        { id: 'notifications', label: 'Announcements', icon: Bell, adminOnly: true },
      ],
    },
    {
      heading: 'System',
      items: [
        { id: 'audit_logs', label: 'Audit Logs', icon: ShieldCheck, adminOnly: true },
        { id: 'security', label: 'Security', icon: Shield, adminOnly: true },
        { id: 'platform_config', label: 'Settings', icon: Settings, adminOnly: true },
      ],
    },
  ];

  const visibleGroups = navGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !item.adminOnly || showAdminFinance),
    }))
    .filter((group) => group.items.length > 0);

  const flatVisibleItems = visibleGroups.flatMap((g) => g.items);
  const currentNav = flatVisibleItems.find((i) => i.id === section) ?? flatVisibleItems[0];

  const filteredUsers = useMemo(() => {
    const q = userQuery.trim().toLowerCase();
    return allProfiles.filter((p) => {
      if (section === 'creators' && (p.role ?? 'CREATOR') !== 'CREATOR') return false;
      if (userStatusFilter === 'ACTIVE' && p.suspended) return false;
      if (userStatusFilter === 'SUSPENDED' && !p.suspended) return false;
      if (userStatusFilter === 'VERIFIED' && !p.verified) return false;
      if (!q) return true;
      return (
        p.displayName.toLowerCase().includes(q) ||
        p.handle.toLowerCase().includes(q) ||
        p.userId.toLowerCase().includes(q) ||
        (p.role ?? 'USER').toLowerCase().includes(q)
      );
    });
  }, [allProfiles, section, userQuery, userStatusFilter]);

  const visibleReports = useMemo(() => {
    return reportFilter === 'OPEN'
      ? reports.filter((r) => r.status === 'OPEN' || r.status === 'REVIEWED')
      : reports;
  }, [reports, reportFilter]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditQuery.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (log) =>
        log.action.toLowerCase().includes(q) ||
        log.note.toLowerCase().includes(q) ||
        log.actorHash.toLowerCase().includes(q) ||
        ROLE_LABELS[log.actorRole].toLowerCase().includes(q),
    );
  }, [auditLogs, auditQuery]);

  const globalResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (q.length < 2) return null;
    const matchedUsers = allProfiles
      .filter(
        (p) =>
          p.displayName.toLowerCase().includes(q) ||
          p.handle.toLowerCase().includes(q) ||
          p.userId.toLowerCase().includes(q),
      )
      .slice(0, 4);
    const matchedPosts = allPosts
      .filter(
        (post) =>
          (post.caption || '').toLowerCase().includes(q) ||
          post.authorHandle.toLowerCase().includes(q),
      )
      .slice(0, 3);
    const matchedReports = reports
      .filter(
        (r) =>
          r.reason.toLowerCase().includes(q) ||
          r.targetId.toLowerCase().includes(q),
      )
      .slice(0, 3);
    return { matchedUsers, matchedPosts, matchedReports };
  }, [globalSearch, allProfiles, allPosts, reports]);

  const activeVerificationApp = useMemo(() => {
    if (verificationApplications.length === 0) return null;
    if (selectedVerificationId) {
      return verificationApplications.find((v) => v.id === selectedVerificationId) ?? verificationApplications[0];
    }
    return verificationApplications[0];
  }, [verificationApplications, selectedVerificationId]);

  const navigateTo = (target: string) => {
    setSection(target as AdminSection);
    setMobileNavOpen(false);
    setShowNotifMenu(false);
  };

  const requestSuspendToggle = (target: PublicProfile) => {
    if (!onToggleSuspend) return;
    setPendingConfirm({
      title: target.suspended ? 'Unsuspend account' : 'Suspend account',
      description: target.suspended
        ? `Restore access for ${target.displayName} (${target.handle})? They will regain normal platform permissions.`
        : `Suspend ${target.displayName} (${target.handle})? They will be restricted from publishing and interacting until restored.`,
      confirmLabel: target.suspended ? 'Unsuspend Account' : 'Suspend Account',
      destructive: !target.suspended,
      onConfirm: () => {
        onToggleSuspend(target.userId);
        setSelectedUser(null);
        setPendingConfirm(null);
      },
    });
  };

  const requestVerifyToggle = (target: PublicProfile) => {
    if (!showAdminFinance) return;
    if (target.verified) {
      setPendingConfirm({
        title: 'Revoke verification badge',
        description: `Remove the purple verified badge from ${target.displayName} (${target.handle})? This action is recorded in the immutable audit log.`,
        confirmLabel: 'Revoke Badge',
        destructive: true,
        onConfirm: () => {
          onVerifyCreator(target.userId, false);
          setSelectedUser(null);
          setPendingConfirm(null);
        },
      });
    } else {
      onVerifyCreator(target.userId, true);
      setSelectedUser(null);
    }
  };

  const requestRoleChange = (target: PublicProfile, nextRole: UserRole) => {
    if (!onChangeRole || nextRole === (target.role ?? 'CREATOR')) return;
    setPendingConfirm({
      title: 'Confirm role change',
      description: `Change ${target.displayName} (${target.handle}) from ${ROLE_LABELS[target.role ?? 'USER']} to ${ROLE_LABELS[nextRole]}? Permissions update immediately.`,
      confirmLabel: `Set ${ROLE_LABELS[nextRole]}`,
      destructive: nextRole === 'SUPER_ADMIN' || nextRole === 'ADMIN' || nextRole === 'GRSEI_ADMIN',
      onConfirm: () => {
        onChangeRole(target.userId, nextRole);
        setPendingConfirm(null);
      },
    });
  };

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-[#0e0717]">
      {/* Brand Header */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#a855f7]/20 px-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#ec008c] text-xs font-bold text-[#FFFFFF]">
            T
          </div>
          <div className="min-w-0 leading-tight">
            <p className="truncate text-xs font-semibold text-[#ffffff]">Talent Unbound</p>
            <p className="truncate text-[11px] text-[#a89bb8]">Admin Studio</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close navigation menu"
          className="rounded-md p-1 text-[#a89bb8] hover:bg-[#241638] hover:text-[#ffffff] lg:hidden cursor-pointer"
        >
          <X className="h-4 w-4" strokeWidth={1.75} />
        </button>
      </div>

      {/* Grouped Navigation */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4 no-scrollbar" aria-label="Admin navigation">
        {visibleGroups.map((group) => (
          <div key={group.heading}>
            <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-[#a89bb8]">
              {group.heading}
            </p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const active = section === item.id;
                const Icon = item.icon;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => navigateTo(item.id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-xs transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#180e26] font-semibold text-[#ffffff]'
                          : 'font-medium text-[#a89bb8] hover:bg-[#180e26]/80 hover:text-[#ffffff]'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon
                          className={`h-4 w-4 shrink-0 ${active ? 'text-[#f43f5e]' : 'text-[#a89bb8]'}`}
                          strokeWidth={1.75}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {typeof item.badge === 'number' && item.badge > 0 ? (
                        <span className="shrink-0 rounded-full bg-[#ec008c] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[#FFFFFF] tabular-nums">
                          {item.badge}
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Footer Return Action */}
      <div className="shrink-0 border-t border-[#a855f7]/20 p-3">
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-full items-center justify-center gap-2 rounded-md border border-[#a855f7]/28 bg-[#0e0717] px-3 text-xs font-medium text-[#ffffff] hover:bg-[#241638] cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Back to App</span>
          </button>
        ) : (
          <div className="px-2 text-[11px] text-[#a89bb8]">{ROLE_LABELS[actorRole]}</div>
        )}
      </div>
    </div>
  );

  return (
    <div className="tu-admin-studio flex h-full w-full overflow-hidden bg-[#000000] text-[#ffffff]">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden w-60 shrink-0 border-r border-[#a855f7]/20 bg-[#0e0717] lg:flex lg:flex-col">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-[70] flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full w-64 max-w-[82vw] flex-col border-r border-[#a855f7]/20 bg-[#0e0717]">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Header */}
        <header className="relative z-30 flex h-14 shrink-0 items-center justify-between gap-4 border-b border-[#a855f7]/20 bg-[#0e0717] px-4 lg:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#a855f7]/20 text-[#ffffff] hover:bg-[#241638] lg:hidden cursor-pointer"
            >
              <Menu className="h-4 w-4" strokeWidth={1.75} />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold text-[#ffffff] lg:text-base">
                {currentNav?.label ?? 'Dashboard'}
              </h1>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            {/* Global Search */}
            <div className="relative hidden md:block">
              <div className="flex h-9 w-64 items-center gap-2 rounded-md border border-[#a855f7]/20 bg-[#180e26] px-3 focus-within:border-[#a855f7]/55 focus-within:bg-[#180e26]">
                <Search className="h-3.5 w-3.5 shrink-0 text-[#a89bb8]" strokeWidth={1.75} />
                <input
                  value={globalSearch}
                  onChange={(e) => setGlobalSearch(e.target.value)}
                  placeholder="Search users, posts, reports..."
                  className="w-full bg-transparent text-xs text-[#ffffff] placeholder-[#a89bb8]/70 outline-none"
                />
                {globalSearch && (
                  <button
                    type="button"
                    onClick={() => setGlobalSearch('')}
                    aria-label="Clear search"
                    className="text-[#a89bb8] hover:text-[#ffffff] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                )}
              </div>

              {globalResults && (
                <div className="absolute right-0 top-11 z-40 w-80 overflow-hidden rounded-lg border border-[#a855f7]/28 bg-[#0e0717] text-xs">
                  {globalResults.matchedUsers.length === 0 &&
                  globalResults.matchedPosts.length === 0 &&
                  globalResults.matchedReports.length === 0 ? (
                    <p className="px-4 py-5 text-center text-[#a89bb8]">
                      No matches for &ldquo;{globalSearch}&rdquo;
                    </p>
                  ) : (
                    <div className="max-h-80 divide-y divide-[#a855f7]/18 overflow-y-auto">
                      {globalResults.matchedUsers.length > 0 && (
                        <div className="p-2">
                          <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-[#a89bb8]">
                            Users
                          </p>
                          {globalResults.matchedUsers.map((u) => (
                            <button
                              key={u.userId}
                              type="button"
                              onClick={() => {
                                setSelectedUser(u);
                                setGlobalSearch('');
                              }}
                              className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-[#241638] cursor-pointer"
                            >
                              <AdminAvatar name={u.displayName} avatarUrl={u.avatarUrl} size={26} />
                              <span className="min-w-0 flex-1 truncate font-medium text-[#ffffff]">
                                {u.displayName}{' '}
                                <span className="font-normal text-[#a89bb8]">{u.handle}</span>
                              </span>
                              {u.verified && <VerificationTick size={13} />}
                            </button>
                          ))}
                        </div>
                      )}
                      {globalResults.matchedPosts.length > 0 && (
                        <div className="p-2">
                          <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-[#a89bb8]">
                            Content
                          </p>
                          {globalResults.matchedPosts.map((post) => (
                            <button
                              key={post.id}
                              type="button"
                              onClick={() => {
                                navigateTo('content_moderation');
                                setGlobalSearch('');
                              }}
                              className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left hover:bg-[#241638] cursor-pointer"
                            >
                              <span className="truncate text-[#ffffff]">
                                {post.caption || '(No caption)'}
                              </span>
                              <span className="shrink-0 text-[11px] text-[#a89bb8]">
                                {post.authorHandle}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                      {globalResults.matchedReports.length > 0 && (
                        <div className="p-2">
                          <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-[#a89bb8]">
                            Reports
                          </p>
                          {globalResults.matchedReports.map((r) => (
                            <button
                              key={r.id}
                              type="button"
                              onClick={() => {
                                navigateTo('reports');
                                setGlobalSearch('');
                              }}
                              className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left hover:bg-[#241638] cursor-pointer"
                            >
                              <span className="truncate text-[#ffffff]">{r.reason}</span>
                              <span className="shrink-0 text-[11px] text-[#a89bb8]">{r.status}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Notifications Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowNotifMenu((v) => !v)}
                aria-label="Pending admin alerts"
                className="relative flex h-9 w-9 items-center justify-center rounded-md border border-[#a855f7]/20 bg-[#0e0717] text-[#ffffff] hover:bg-[#241638] cursor-pointer"
              >
                <Bell className="h-4 w-4" strokeWidth={1.75} />
                {totalPendingAlerts > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#ec008c] px-1 text-[9px] font-bold text-[#FFFFFF] tabular-nums">
                    {totalPendingAlerts > 99 ? '99+' : totalPendingAlerts}
                  </span>
                )}
              </button>

              {showNotifMenu && (
                <div className="absolute right-0 top-11 z-40 w-72 overflow-hidden rounded-lg border border-[#a855f7]/28 bg-[#0e0717] text-xs">
                  <div className="flex items-center justify-between border-b border-[#a855f7]/20 px-4 py-2.5">
                    <span className="font-semibold text-[#ffffff]">Pending Queue</span>
                    <span className="text-[11px] text-[#a89bb8] tabular-nums">
                      {totalPendingAlerts} open
                    </span>
                  </div>
                  <ul className="divide-y divide-[#a855f7]/18">
                    {[
                      { id: 'reports', label: 'Moderation reports', count: stats.pendingReports },
                      { id: 'verifications', label: 'Verification requests', count: stats.pendingVerifications, hide: !showAdminFinance },
                      { id: 'partner', label: 'Partner applications', count: stats.pendingPartners, hide: !showAdminFinance },
                      { id: 'withdrawals', label: 'Bank withdrawals', count: stats.pendingBankWithdrawals, hide: !showAdminFinance },
                      { id: 'appeals', label: 'Open appeals', count: stats.openAppeals },
                      { id: 'human_inbox', label: 'Support tickets', count: stats.openTickets },
                    ]
                      .filter((n) => !n.hide)
                      .map((n) => (
                        <li key={n.id}>
                          <button
                            type="button"
                            onClick={() => navigateTo(n.id)}
                            className="flex w-full items-center justify-between px-4 py-2.5 text-left hover:bg-[#241638] cursor-pointer"
                          >
                            <span className="text-[#ffffff]">{n.label}</span>
                            <span
                              className={`font-semibold tabular-nums ${
                                n.count > 0 ? 'text-[#f43f5e]' : 'text-[#a89bb8]'
                              }`}
                            >
                              {n.count}
                            </span>
                          </button>
                        </li>
                      ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Admin Profile */}
            <div className="hidden items-center gap-2.5 border-l border-[#a855f7]/20 pl-3 sm:flex">
              <AdminAvatar
                name={myProfile?.displayName ?? 'Admin'}
                avatarUrl={myProfile?.avatarUrl}
                size={30}
              />
              <div className="min-w-0 leading-tight">
                <p className="flex items-center gap-1 truncate text-xs font-semibold text-[#ffffff]">
                  <span className="max-w-[120px] truncate">{myProfile?.displayName ?? 'Administrator'}</span>
                  {myProfile?.verified && <VerificationTick size={13} />}
                </p>
                <p className="truncate text-[10px] text-[#a89bb8]">{ROLE_LABELS[actorRole]}</p>
              </div>
            </div>

            {/* Compact Return Button on mobile */}
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Back to app"
                className="flex h-9 items-center gap-1 rounded-md border border-[#a855f7]/20 px-2.5 text-xs font-medium text-[#ffffff] hover:bg-[#241638] lg:hidden cursor-pointer whitespace-nowrap"
              >
                <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>App</span>
              </button>
            )}
          </div>
        </header>

        {/* Scrollable Workspace Viewport */}
        <main className="flex-1 overflow-y-auto p-4 lg:p-6">
          <div className="mx-auto w-full max-w-[1240px] space-y-5">
            {/* 1. OVERVIEW */}
            {section === 'overview' && (
              <AdminOverviewSection
                stats={stats}
                auditLogs={auditLogs}
                showAdminFinance={showAdminFinance}
                onNavigate={navigateTo}
              />
            )}

            {/* 2. USERS & CREATORS */}
            {(section === 'users' || section === 'creators') && (
              <AdminPanel
                title={section === 'creators' ? 'Creator Accounts' : 'User Directory'}
                description={`${filteredUsers.length.toLocaleString()} matching accounts`}
                padded={false}
                action={
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex h-9 items-center gap-2 rounded-md border border-[#a855f7]/28 bg-[#0e0717] px-3">
                      <Search className="h-3.5 w-3.5 text-[#a89bb8]" strokeWidth={1.75} />
                      <input
                        value={userQuery}
                        onChange={(e) => setUserQuery(e.target.value)}
                        placeholder="Search name, @handle, role..."
                        className="w-44 bg-transparent text-xs text-[#ffffff] placeholder-[#a89bb8]/70 outline-none sm:w-56"
                      />
                    </div>
                    <select
                      value={userStatusFilter}
                      onChange={(e) =>
                        setUserStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'SUSPENDED' | 'VERIFIED')
                      }
                      aria-label="Filter account status"
                      className="h-9 rounded-md border border-[#a855f7]/28 bg-[#0e0717] px-3 text-xs font-medium text-[#ffffff] outline-none"
                    >
                      <option value="ALL">All statuses</option>
                      <option value="ACTIVE">Active</option>
                      <option value="VERIFIED">Verified</option>
                      <option value="SUSPENDED">Suspended</option>
                    </select>
                  </div>
                }
              >
                {filteredUsers.length === 0 ? (
                  <AdminEmptyState
                    icon={<Users className="h-5 w-5" strokeWidth={1.75} />}
                    title="No matching accounts"
                    description="Adjust your search query or status filter to view accounts."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#a855f7]/20 bg-[#180e26] text-[11px] font-semibold text-[#a89bb8]">
                          <th className="px-4 py-2.5">Account</th>
                          <th className="px-4 py-2.5">Role</th>
                          <th className="px-4 py-2.5">Status</th>
                          <th className="px-4 py-2.5">Identity</th>
                          <th className="px-4 py-2.5 text-right">Followers</th>
                          <th className="px-4 py-2.5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#a855f7]/18">
                        {filteredUsers.map((p) => {
                          const isSelf = p.userId === myProfile?.userId;
                          const allowSuspend = canSuspendUser(actorRole, p.role);
                          const idStatus = ageVerifications[p.userId]?.identityStatus ?? 'UNVERIFIED';
                          return (
                            <tr key={p.userId} className="hover:bg-[#180e26]/70">
                              <td className="px-4 py-2.5">
                                <button
                                  type="button"
                                  onClick={() => setSelectedUser(p)}
                                  className="flex items-center gap-2.5 text-left cursor-pointer"
                                >
                                  <AdminAvatar name={p.displayName} avatarUrl={p.avatarUrl} size={32} />
                                  <div className="min-w-0">
                                    <p className="flex items-center gap-1 font-semibold text-[#ffffff]">
                                      <span className="max-w-[160px] truncate">{p.displayName}</span>
                                      {p.verified && <VerificationTick size={14} />}
                                    </p>
                                    <p className="truncate text-[11px] text-[#a89bb8]">{p.handle}</p>
                                  </div>
                                </button>
                              </td>
                              <td className="whitespace-nowrap px-4 py-2.5">
                                {canAssignRoles && onChangeRole && !isSelf ? (
                                  <select
                                    value={p.role ?? 'CREATOR'}
                                    onChange={(e) => requestRoleChange(p, e.target.value as UserRole)}
                                    aria-label={`Role for ${p.handle}`}
                                    className="h-8 rounded-md border border-[#a855f7]/28 bg-[#0e0717] px-2 text-[11px] font-medium text-[#ffffff] outline-none"
                                  >
                                    <option value="USER">User</option>
                                    <option value="CREATOR">Creator</option>
                                    <option value="SUPPORT_AGENT">Support Agent</option>
                                    <option value="MODERATOR">Moderator</option>
                                    <option value="CONTENT_MANAGER">Content Manager</option>
                                    <option value="FINANCE_ADMIN">Finance Admin</option>
                                    <option value="ADMIN">Admin</option>
                                    <option value="GRSEI_ADMIN">Platform Admin</option>
                                    <option value="SUPER_ADMIN">Super Admin</option>
                                  </select>
                                ) : (
                                  <span className="text-[#ffffff]">{ROLE_LABELS[p.role ?? 'USER']}</span>
                                )}
                              </td>
                              <td className="px-4 py-2.5">
                                <div className="flex items-center gap-2">
                                  <AdminStatusText
                                    label={p.suspended ? 'Suspended' : 'Active'}
                                    tone={p.suspended ? 'danger' : 'cyan'}
                                  />
                                  {p.verified && (
                                    <>
                                      <span className="text-[#a89bb8]" aria-hidden="true">·</span>
                                      <AdminStatusText label="Verified" tone="verified" />
                                    </>
                                  )}
                                </div>
                              </td>
                              <td className="whitespace-nowrap px-4 py-2.5 text-[11px] text-[#a89bb8]">
                                {idStatus}
                              </td>
                              <td className="whitespace-nowrap px-4 py-2.5 text-right font-medium text-[#ffffff] tabular-nums">
                                {p.followersCount.toLocaleString()}
                              </td>
                              <td className="whitespace-nowrap px-4 py-2.5 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedUser(p)}
                                    className="h-8 rounded-md border border-[#a855f7]/28 bg-[#0e0717] px-2.5 text-[11px] font-medium text-[#ffffff] hover:bg-[#241638] cursor-pointer"
                                  >
                                    View
                                  </button>
                                  {showAdminFinance && (
                                    <button
                                      type="button"
                                      onClick={() => requestVerifyToggle(p)}
                                      className="h-8 rounded-md border border-[#8B5CF6]/45 bg-[#0e0717] px-2.5 text-[11px] font-medium text-[#a855f7] hover:bg-[#8B5CF6]/15 cursor-pointer"
                                    >
                                      {p.verified ? 'Unverify' : 'Verify'}
                                    </button>
                                  )}
                                  {onToggleSuspend && !isSelf && allowSuspend && (
                                    <button
                                      type="button"
                                      onClick={() => requestSuspendToggle(p)}
                                      className="h-8 rounded-md border border-[#f43f5e]/40 bg-[#0e0717] px-2.5 text-[11px] font-medium text-[#f43f5e] hover:bg-[#f43f5e]/12 cursor-pointer"
                                    >
                                      {p.suspended ? 'Unsuspend' : 'Suspend'}
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </AdminPanel>
            )}

            {/* 3. VERIFICATION CENTER (Split Review Workspace with Purple Badge #8B5CF6) */}
            {section === 'verifications' && (
              <div className="space-y-5">
                <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
                  <AdminStatCard
                    label="Pending Review"
                    value={stats.pendingVerifications}
                    accent={stats.pendingVerifications > 0 ? 'pink' : 'default'}
                  />
                  <AdminStatCard
                    label="Approved"
                    value={verificationApplications.filter((v) => v.status === 'APPROVED').length}
                    accent="cyan"
                  />
                  <AdminStatCard
                    label="Docs Requested"
                    value={verificationApplications.filter((v) => v.status === 'DOCS_REQUESTED').length}
                  />
                  <AdminStatCard
                    label="Rejected / Revoked"
                    value={
                      verificationApplications.filter(
                        (v) => v.status === 'REJECTED' || v.status === 'REVOKED',
                      ).length
                    }
                  />
                </div>

                {verificationApplications.length === 0 ? (
                  <AdminPanel>
                    <AdminEmptyState
                      icon={<BadgeCheck className="h-5 w-5" style={{ color: '#8B5CF6' }} strokeWidth={1.75} />}
                      title="No verification applications submitted"
                      description="Creator verification requests will appear here with applicant details and supporting evidence. Existing verification rules remain unchanged."
                    />
                  </AdminPanel>
                ) : (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
                    <div className="lg:col-span-2">
                      <AdminPanel title="Applications" padded={false}>
                        <ul className="divide-y divide-[#a855f7]/18">
                          {verificationApplications.map((v) => {
                            const active = activeVerificationApp?.id === v.id;
                            return (
                              <li key={v.id}>
                                <button
                                  type="button"
                                  onClick={() => setSelectedVerificationId(v.id)}
                                  className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors cursor-pointer ${
                                    active ? 'bg-[#180e26]' : 'hover:bg-[#180e26]/70'
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <p className="flex items-center gap-1.5 truncate text-xs font-semibold text-[#ffffff]">
                                      <span className="truncate">{v.legalName}</span>
                                      {v.status === 'APPROVED' && <VerificationTick size={14} />}
                                    </p>
                                    <p className="truncate text-[11px] text-[#a89bb8]">
                                      {v.creatorHandle} · {v.category}
                                    </p>
                                  </div>
                                  <div className="flex shrink-0 items-center gap-1.5">
                                    <AdminStatusText
                                      label={v.status.replace('_', ' ')}
                                      tone={
                                        v.status === 'APPROVED'
                                          ? 'verified'
                                          : v.status === 'REJECTED' || v.status === 'REVOKED'
                                            ? 'danger'
                                            : 'neutral'
                                      }
                                    />
                                    <ChevronRight className="h-3.5 w-3.5 text-[#a89bb8]" strokeWidth={1.75} />
                                  </div>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </AdminPanel>
                    </div>

                    {activeVerificationApp && (
                      <div className="lg:col-span-3">
                        <AdminPanel
                          title="Application Review"
                          description={`Submitted for ${activeVerificationApp.creatorHandle}`}
                          action={
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#a855f7]">
                              <VerificationTick size={16} />
                              Badge Preview
                            </span>
                          }
                        >
                          <div className="space-y-4">
                            <dl className="grid grid-cols-1 gap-3 rounded-lg border border-[#a855f7]/20 bg-[#180e26]/70 p-4 text-xs sm:grid-cols-2">
                              <div>
                                <dt className="text-[#a89bb8]">Legal Name</dt>
                                <dd className="mt-0.5 font-semibold text-[#ffffff]">
                                  {activeVerificationApp.legalName}
                                </dd>
                              </div>
                              <div>
                                <dt className="text-[#a89bb8]">Creator Handle</dt>
                                <dd className="mt-0.5 font-medium text-[#ffffff]">
                                  {activeVerificationApp.creatorHandle}
                                </dd>
                              </div>
                              <div>
                                <dt className="text-[#a89bb8]">Category</dt>
                                <dd className="mt-0.5 font-medium text-[#ffffff]">
                                  {activeVerificationApp.category}
                                </dd>
                              </div>
                              <div>
                                <dt className="text-[#a89bb8]">Current Status</dt>
                                <dd className="mt-0.5">
                                  <AdminStatusText
                                    label={activeVerificationApp.status.replace('_', ' ')}
                                    tone={
                                      activeVerificationApp.status === 'APPROVED'
                                        ? 'verified'
                                        : activeVerificationApp.status === 'REJECTED' ||
                                            activeVerificationApp.status === 'REVOKED'
                                          ? 'danger'
                                          : 'neutral'
                                    }
                                  />
                                </dd>
                              </div>
                            </dl>

                            <div>
                              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[#a89bb8]">
                                Notability Summary
                              </p>
                              <p className="text-xs leading-relaxed text-[#ffffff]">
                                {activeVerificationApp.notabilitySummary}
                              </p>
                            </div>

                            <div>
                              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#a89bb8]">
                                Evidence References ({activeVerificationApp.documentRefs.length})
                              </p>
                              {activeVerificationApp.documentRefs.length === 0 ? (
                                <p className="text-xs text-[#a89bb8]">No evidence references attached.</p>
                              ) : (
                                <ul className="space-y-1">
                                  {activeVerificationApp.documentRefs.map((ref) => (
                                    <li
                                      key={ref}
                                      className="flex items-center gap-2 rounded-md border border-[#a855f7]/20 px-3 py-2 font-mono text-[11px] text-[#ffffff]"
                                    >
                                      <FileText className="h-3.5 w-3.5 shrink-0 text-[#a89bb8]" strokeWidth={1.75} />
                                      <span className="truncate">{ref}</span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>

                            <div>
                              <label
                                htmlFor="verification-review-note"
                                className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#a89bb8]"
                              >
                                Review Note
                              </label>
                              <input
                                id="verification-review-note"
                                value={verificationNotesById[activeVerificationApp.id] ?? ''}
                                onChange={(e) =>
                                  setVerificationNotesById((prev) => ({
                                    ...prev,
                                    [activeVerificationApp.id]: e.target.value,
                                  }))
                                }
                                placeholder="Document your verification decision..."
                                className="h-9 w-full rounded-md border border-[#a855f7]/28 bg-[#0e0717] px-3 text-xs text-[#ffffff] placeholder-[#a89bb8]/70 outline-none focus:border-[#ec008c]/65"
                              />
                            </div>

                            {onReviewVerificationApp && (
                              <div className="flex flex-wrap items-center gap-2 border-t border-[#a855f7]/20 pt-4">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onReviewVerificationApp(
                                      activeVerificationApp.id,
                                      'APPROVED',
                                      verificationNotesById[activeVerificationApp.id] || 'Verification review: APPROVED',
                                    )
                                  }
                                  className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#ec008c] px-4 text-xs font-semibold text-[#FFFFFF] hover:bg-[#ff2aa3] cursor-pointer"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onReviewVerificationApp(
                                      activeVerificationApp.id,
                                      'DOCS_REQUESTED',
                                      verificationNotesById[activeVerificationApp.id] || 'Additional documentation requested',
                                    )
                                  }
                                  className="h-9 rounded-md border border-[#a855f7]/28 bg-[#0e0717] px-4 text-xs font-medium text-[#ffffff] hover:bg-[#241638] cursor-pointer"
                                >
                                  Request Info
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPendingConfirm({
                                      title: 'Reject verification application',
                                      description: `Reject verification request for ${activeVerificationApp.legalName} (${activeVerificationApp.creatorHandle})?`,
                                      confirmLabel: 'Reject Application',
                                      destructive: true,
                                      onConfirm: () => {
                                        onReviewVerificationApp(
                                          activeVerificationApp.id,
                                          'REJECTED',
                                          verificationNotesById[activeVerificationApp.id] || 'Verification review: REJECTED',
                                        );
                                        setPendingConfirm(null);
                                      },
                                    })
                                  }
                                  className="h-9 rounded-md border border-[#f43f5e]/45 bg-[#0e0717] px-4 text-xs font-semibold text-[#f43f5e] hover:bg-[#f43f5e]/12 cursor-pointer"
                                >
                                  Reject
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPendingConfirm({
                                      title: 'Revoke verification badge',
                                      description: `Revoke verified status for ${activeVerificationApp.legalName} (${activeVerificationApp.creatorHandle})?`,
                                      confirmLabel: 'Revoke',
                                      destructive: true,
                                      onConfirm: () => {
                                        onReviewVerificationApp(
                                          activeVerificationApp.id,
                                          'REVOKED',
                                          verificationNotesById[activeVerificationApp.id] || 'Verification review: REVOKED',
                                        );
                                        setPendingConfirm(null);
                                      },
                                    })
                                  }
                                  className="h-9 rounded-md border border-[#a855f7]/28 bg-[#0e0717] px-4 text-xs font-medium text-[#a89bb8] hover:text-[#f43f5e] cursor-pointer"
                                >
                                  Revoke
                                </button>
                              </div>
                            )}
                          </div>
                        </AdminPanel>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* 4. PARTNER PROGRAM */}
            {section === 'partner' && (
              <AdminPanel
                title="Partner Program Applications"
                description={`Eligibility threshold: ${platformConfig.partnerMinFollowers.toLocaleString()} followers + ${platformConfig.partnerMinQualifiedViews.toLocaleString()} qualified views per ${platformConfig.partnerWindowMonths}-month window.`}
                padded={false}
              >
                {partnerApplications.length === 0 ? (
                  <AdminEmptyState
                    icon={<Award className="h-5 w-5" strokeWidth={1.75} />}
                    title="No Partner applications yet"
                    description="Creators who meet follower, qualified view, identity, and payout criteria appear here for review."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#a855f7]/20 bg-[#180e26] text-[11px] font-semibold text-[#a89bb8]">
                          <th className="px-4 py-2.5">Creator</th>
                          <th className="px-4 py-2.5 text-right">Followers</th>
                          <th className="px-4 py-2.5 text-right">Qualified Views</th>
                          <th className="px-4 py-2.5">Status</th>
                          <th className="px-4 py-2.5 text-right">Decisions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#a855f7]/18">
                        {partnerApplications.map((app) => (
                          <tr key={app.id} className="hover:bg-[#180e26]/70">
                            <td className="px-4 py-2.5">
                              <p className="font-semibold text-[#ffffff]">{app.creatorName}</p>
                              <p className="text-[11px] text-[#a89bb8]">{app.creatorHandle}</p>
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums text-[#ffffff]">
                              {app.followersAtApply.toLocaleString()}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums text-[#ffffff]">
                              {app.qualifiedViewsAtApply.toLocaleString()}
                            </td>
                            <td className="px-4 py-2.5">
                              <AdminStatusText
                                label={app.status.replace('_', ' ')}
                                tone={
                                  app.status === 'APPROVED'
                                    ? 'cyan'
                                    : app.status === 'REJECTED' || app.status === 'SUSPENDED'
                                      ? 'danger'
                                      : 'neutral'
                                }
                              />
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              {onReviewPartnerApp && (
                                <div className="inline-flex flex-wrap justify-end gap-1.5">
                                  {(['APPROVED', 'INFO_REQUESTED', 'REJECTED', 'SUSPENDED'] as const).map((dec) => (
                                    <button
                                      key={dec}
                                      type="button"
                                      onClick={() => {
                                        if (dec === 'REJECTED' || dec === 'SUSPENDED') {
                                          setPendingConfirm({
                                            title: `Confirm ${dec.toLowerCase()} decision`,
                                            description: `Set Partner application for ${app.creatorName} (${app.creatorHandle}) to ${dec}?`,
                                            confirmLabel: dec,
                                            destructive: true,
                                            onConfirm: () => {
                                              onReviewPartnerApp(app.id, dec, `Admin decision: ${dec}`);
                                              setPendingConfirm(null);
                                            },
                                          });
                                        } else {
                                          onReviewPartnerApp(app.id, dec, `Admin decision: ${dec}`);
                                        }
                                      }}
                                      className={`h-7 rounded-md px-2.5 text-[11px] font-medium cursor-pointer ${
                                        dec === 'APPROVED'
                                          ? 'bg-[#ec008c] text-[#FFFFFF] hover:bg-[#ff2aa3]'
                                          : dec === 'REJECTED' || dec === 'SUSPENDED'
                                            ? 'border border-[#f43f5e]/40 text-[#f43f5e] hover:bg-[#f43f5e]/12'
                                            : 'border border-[#a855f7]/28 text-[#ffffff] hover:bg-[#241638]'
                                      }`}
                                    >
                                      {dec.replace('_', ' ')}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </AdminPanel>
            )}

            {/* 5. MONETIZATION */}
            {section === 'monetization' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                  <AdminStatCard
                    label="Monetized Creators"
                    value={stats.monetizedCount.toLocaleString()}
                    accent="cyan"
                  />
                  <AdminStatCard
                    label="Platform Withdrawal Fee"
                    value={`${(platformConfig.platformWithdrawalFeeRate * 100).toFixed(0)}%`}
                    meta="Separate from bank provider fees"
                  />
                  <AdminStatCard
                    label="Premium Plan"
                    value={`${formatCurrency(platformConfig.premiumMonthlyUsd)}/mo`}
                    meta="Does not auto-grant verification badge"
                  />
                </div>
                <AdminPanel
                  title="Monetization Policies"
                  description="Core revenue and payout safeguards enforced across the platform."
                >
                  <ul className="space-y-2 text-xs text-[#ffffff]">
                    <li className="border-b border-[#a855f7]/20 pb-2">
                      Partner eligibility requires 18+ age verification, verified identity, valid payout account, and organic qualified views.
                    </li>
                    <li className="border-b border-[#a855f7]/20 pb-2">
                      Premium subscriptions ({formatCurrency(platformConfig.premiumMonthlyUsd)}/month) remain strictly separate from verified badge review.
                    </li>
                    <li>
                      Live payments and payouts remain locked off until verified server webhooks are configured.
                    </li>
                  </ul>
                </AdminPanel>
              </div>
            )}

            {/* 6. QUALIFIED VIEWS, BOT POLICY, AD REVENUE & COUNTRIES */}
            {(section === 'qualified_views' || section === 'ad_revenue' || section === 'countries') && (
              <div className="space-y-5">
                {section === 'ad_revenue' && <AdminGlobalAdsPanel />}
                <AdminViewsAndBotPolicy
                  section={section}
                  qualifiedViewEvents={qualifiedViewEvents}
                  countryRows={countryRows}
                  platformConfig={platformConfig}
                  qualifiedCount={stats.qualifiedCount}
                  botBlockedCount={stats.botBlockedCount}
                  duplicateCount={stats.duplicateCount}
                  shortViewCount={stats.shortViewCount}
                  invalidCount={stats.invalidCount}
                />
              </div>
            )}

            {/* 7. PREMIUM */}
            {section === 'premium' && (
              <AdminPanel
                title={`Premium Subscriptions (${formatCurrency(platformConfig.premiumMonthlyUsd)}/mo)`}
                description="Active and pending monthly subscriptions. Never grants verification automatically."
                padded={false}
              >
                {Object.values(premiumSubscriptions).length === 0 ? (
                  <AdminEmptyState
                    icon={<Crown className="h-5 w-5" strokeWidth={1.75} />}
                    title="No Premium subscriptions recorded"
                    description="Paid monthly subscriptions will appear here once live billing is active."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#a855f7]/20 bg-[#180e26] text-[11px] font-semibold text-[#a89bb8]">
                          <th className="px-4 py-2.5">Account ID</th>
                          <th className="px-4 py-2.5">Status</th>
                          <th className="px-4 py-2.5 text-right">Monthly Price</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#a855f7]/18">
                        {Object.values(premiumSubscriptions).map((sub) => (
                          <tr key={sub.id} className="hover:bg-[#180e26]/70">
                            <td className="px-4 py-2.5 font-mono text-[11px] text-[#ffffff]">
                              {anonymizeActorId(sub.userId)}
                            </td>
                            <td className="px-4 py-2.5">
                              <AdminStatusText
                                label={sub.status}
                                tone={sub.status === 'ACTIVE' ? 'cyan' : 'neutral'}
                              />
                            </td>
                            <td className="px-4 py-2.5 text-right font-medium text-[#ffffff] tabular-nums">
                              {formatCurrency(sub.priceUsd)}/mo
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </AdminPanel>
            )}

            {/* 8. FINANCIAL LEDGERS */}
            {(section === 'coins_wallet' ||
              section === 'deposits' ||
              section === 'gifts_rewards' ||
              section === 'reconciliation') && (
              <div className="space-y-4">
                <AdminFinanceConsole
                  videoGifts={videoGiftRecords}
                  bankWithdrawals={bankWithdrawals}
                />
                <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
                  <AdminStatCard label="Coin Ledger Entries" value={coinLedger.length.toLocaleString()} />
                  <AdminStatCard label="Wallet Transactions" value={allTransactions.length.toLocaleString()} />
                  <AdminStatCard
                    label="Withdrawal Requests"
                    value={bankWithdrawals.length.toLocaleString()}
                  />
                  <AdminStatCard
                    label="Pending Withdrawals"
                    value={stats.pendingBankWithdrawals.toLocaleString()}
                    accent={stats.pendingBankWithdrawals > 0 ? 'pink' : 'default'}
                  />
                </div>
                <AdminPanel
                  title="Recorded Financial Ledger"
                  description="Double-entry ledger records across deposits, gifts, rewards, and payouts."
                  padded={false}
                >
                  {allTransactions.length === 0 ? (
                    <AdminEmptyState
                      icon={<Coins className="h-5 w-5" strokeWidth={1.75} />}
                      title="No financial entries recorded"
                      description="Transactions appear automatically once real deposits, virtual gifts, or payouts are processed."
                    />
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#a855f7]/20 bg-[#180e26] text-[11px] font-semibold text-[#a89bb8]">
                            <th className="px-4 py-2.5">Type</th>
                            <th className="px-4 py-2.5">Description</th>
                            <th className="px-4 py-2.5">Status</th>
                            <th className="px-4 py-2.5 text-right">Amount</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#a855f7]/18">
                          {allTransactions.slice(0, 30).map((tx) => (
                            <tr key={tx.id} className="hover:bg-[#180e26]/70">
                              <td className="whitespace-nowrap px-4 py-2.5 font-medium text-[#ffffff]">
                                {tx.type}
                              </td>
                              <td className="max-w-[320px] truncate px-4 py-2.5 text-[#a89bb8]">
                                {tx.description}
                              </td>
                              <td className="px-4 py-2.5">
                                <AdminStatusText label={tx.status} tone="neutral" />
                              </td>
                              <td className="whitespace-nowrap px-4 py-2.5 text-right font-semibold text-[#ffffff] tabular-nums">
                                {formatCurrency(tx.amountUsd)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </AdminPanel>
              </div>
            )}

            {/* 9. BANK WITHDRAWALS */}
            {section === 'withdrawals' && (
              <AdminPanel
                title="International Bank Withdrawals"
                description="Review payout requests with transparent 15% platform fee and provider fee breakdowns."
                padded={false}
              >
                {bankWithdrawals.length === 0 ? (
                  <AdminEmptyState
                    icon={<Building2 className="h-5 w-5" strokeWidth={1.75} />}
                    title="No withdrawal requests"
                    description="Creator bank withdrawal requests will appear here for review and settlement."
                  />
                ) : (
                  <div className="divide-y divide-[#a855f7]/18">
                    {bankWithdrawals.map((w) => (
                      <div key={w.id} className="space-y-3 p-4">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="text-xs font-semibold text-[#ffffff]">
                              {w.creatorName} · {w.bankName} (••••{w.accountLast4})
                            </p>
                            <p className="mt-0.5 text-[11px] text-[#a89bb8] tabular-nums">
                              Gross {formatCurrency(w.grossAmountUsd)} · 15% Fee -{formatCurrency(w.platformFeeUsd)} · Provider {formatCurrency(w.providerFeeUsd)} · Net{' '}
                              <span className="font-semibold text-[#ffffff]">
                                {formatCurrency(w.netPayoutUsd)}
                              </span>
                            </p>
                          </div>
                          <AdminStatusText
                            label={w.status.replace('_', ' ')}
                            tone={
                              w.status === 'PAID' || w.status === 'APPROVED'
                                ? 'cyan'
                                : w.status === 'REJECTED' || w.status === 'FAILED' || w.status === 'REVERSED'
                                  ? 'danger'
                                  : 'neutral'
                            }
                          />
                        </div>
                        {onTransitionBankWithdrawal && (
                          <div className="flex flex-wrap gap-1.5">
                            {(
                              ['UNDER_REVIEW', 'APPROVED', 'PROCESSING', 'PAID', 'REJECTED', 'FAILED', 'REVERSED'] as BankPayoutStatus[]
                            ).map((st) => (
                              <button
                                key={st}
                                type="button"
                                onClick={() => {
                                  if (st === 'REJECTED' || st === 'FAILED' || st === 'REVERSED') {
                                    setPendingConfirm({
                                      title: `Mark withdrawal as ${st}`,
                                      description: `Transition ${w.creatorName}'s payout of ${formatCurrency(w.grossAmountUsd)} to ${st}?`,
                                      confirmLabel: st,
                                      destructive: true,
                                      onConfirm: () => {
                                        onTransitionBankWithdrawal(w.id, st, `Transitioned to ${st}`);
                                        setPendingConfirm(null);
                                      },
                                    });
                                  } else {
                                    onTransitionBankWithdrawal(w.id, st, `Transitioned to ${st}`);
                                  }
                                }}
                                className="h-7 rounded-md border border-[#a855f7]/28 bg-[#0e0717] px-2.5 text-[11px] font-medium text-[#ffffff] hover:bg-[#241638] cursor-pointer"
                              >
                                {st.replace('_', ' ')}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </AdminPanel>
            )}

            {/* 10. LIVE SESSIONS */}
            {section === 'live_sessions' && (
              <AdminPanel
                title="LIVE Broadcast Sessions"
                description={`${stats.activeLives} active · ${liveStreams.length} total recorded`}
                padded={false}
              >
                {liveStreams.length === 0 ? (
                  <AdminEmptyState
                    icon={<Radio className="h-5 w-5" strokeWidth={1.75} />}
                    title="No LIVE sessions recorded"
                    description="Active and past creator broadcasts appear in this directory."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#a855f7]/20 bg-[#180e26] text-[11px] font-semibold text-[#a89bb8]">
                          <th className="px-4 py-2.5">Title</th>
                          <th className="px-4 py-2.5">Host</th>
                          <th className="px-4 py-2.5">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#a855f7]/18">
                        {liveStreams.slice(0, 20).map((s) => (
                          <tr key={s.id} className="hover:bg-[#180e26]/70">
                            <td className="px-4 py-2.5 font-medium text-[#ffffff]">{s.title}</td>
                            <td className="px-4 py-2.5 text-[#a89bb8]">{s.hostHandle}</td>
                            <td className="px-4 py-2.5">
                              <AdminStatusText
                                label={s.status}
                                tone={s.status === 'LIVE' ? 'danger' : 'neutral'}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </AdminPanel>
            )}

            {/* 11. REPORTS QUEUE */}
            {section === 'reports' && (
              <AdminPanel
                title="Moderation Reports"
                description="Review community flags and document resolution notes."
                padded={false}
                action={
                  <div className="flex items-center gap-1 rounded-md border border-[#a855f7]/20 bg-[#180e26] p-0.5">
                    {(['OPEN', 'ALL'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setReportFilter(f)}
                        className={`h-7 rounded px-3 text-[11px] font-medium cursor-pointer ${
                          reportFilter === f
                            ? 'bg-[#0e0717] text-[#ffffff]'
                            : 'text-[#a89bb8] hover:text-[#ffffff]'
                        }`}
                      >
                        {f === 'OPEN' ? `Pending (${stats.pendingReports})` : `All (${reports.length})`}
                      </button>
                    ))}
                  </div>
                }
              >
                {visibleReports.length === 0 ? (
                  <AdminEmptyState
                    icon={<CheckCircle2 className="h-5 w-5" strokeWidth={1.75} />}
                    title="No reports in queue"
                    description="All community guideline flags have been cleared."
                  />
                ) : (
                  <div className="divide-y divide-[#a855f7]/18">
                    {visibleReports.map((r) => (
                      <div key={r.id} className="space-y-2.5 p-4 text-xs">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-[#ffffff]">{r.reason}</p>
                            <p className="mt-0.5 text-[11px] text-[#a89bb8]">
                              {r.targetType} · Target {r.targetId}
                            </p>
                          </div>
                          <AdminStatusText
                            label={r.status}
                            tone={
                              r.status === 'OPEN' || r.status === 'REVIEWED' ? 'danger' : 'neutral'
                            }
                          />
                        </div>
                        {(r.status === 'OPEN' || r.status === 'REVIEWED') && (
                          <div className="flex flex-col gap-2 sm:flex-row">
                            <input
                              value={resolutionNotesById[r.id] ?? ''}
                              onChange={(e) =>
                                setResolutionNotesById((p) => ({ ...p, [r.id]: e.target.value }))
                              }
                              placeholder="Resolution notes..."
                              className="h-9 flex-1 rounded-md border border-[#a855f7]/28 bg-[#0e0717] px-3 text-xs text-[#ffffff] placeholder-[#a89bb8]/70 outline-none focus:border-[#ec008c]/65"
                            />
                            <div className="flex shrink-0 gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  onResolveReport(r.id, {
                                    status: 'RESOLVED',
                                    resolutionNotes: resolutionNotesById[r.id] ?? '',
                                  })
                                }
                                className="h-9 rounded-md bg-[#ec008c] px-4 text-xs font-semibold text-[#FFFFFF] hover:bg-[#ff2aa3] cursor-pointer"
                              >
                                Resolve
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onResolveReport(r.id, {
                                    status: 'DISMISSED',
                                    resolutionNotes: resolutionNotesById[r.id] ?? '',
                                  })
                                }
                                className="h-9 rounded-md border border-[#a855f7]/28 bg-[#0e0717] px-4 text-xs font-medium text-[#ffffff] hover:bg-[#241638] cursor-pointer"
                              >
                                Dismiss
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </AdminPanel>
            )}

            {/* 12. CONTENT MODERATION */}
            {section === 'content_moderation' && (
              <div className="space-y-4">
                <AdminPanel
                  title="Removal Policy Reason"
                  description="Videos are soft-removed first with full audit history. Required before removing any item."
                >
                  <select
                    value={moderationReason}
                    onChange={(e) => setModerationReason(e.target.value)}
                    aria-label="Moderation removal reason"
                    className="h-9 w-full max-w-xl rounded-md border border-[#a855f7]/28 bg-[#0e0717] px-3 text-xs text-[#ffffff] outline-none"
                  >
                    {OFFICIAL_MODERATION_REASONS.map((r) => (
                      <option key={r.code} value={r.label}>
                        [{r.severity}] {r.label}
                      </option>
                    ))}
                  </select>
                </AdminPanel>

                <AdminPanel
                  title={`Posts & Videos (${allPosts.length})`}
                  padded={false}
                >
                  {allPosts.length === 0 ? (
                    <AdminEmptyState
                      icon={<EyeOff className="h-5 w-5" strokeWidth={1.75} />}
                      title="No published posts yet"
                      description="Uploaded videos and photos appear here for moderation review."
                    />
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#a855f7]/20 bg-[#180e26] text-[11px] font-semibold text-[#a89bb8]">
                            <th className="px-4 py-2.5">Caption</th>
                            <th className="px-4 py-2.5">Author</th>
                            <th className="px-4 py-2.5">Type</th>
                            <th className="px-4 py-2.5">Status</th>
                            <th className="px-4 py-2.5 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#a855f7]/18">
                          {allPosts.map((post) => (
                            <tr key={post.id} className="hover:bg-[#180e26]/70">
                              <td className="max-w-[280px] truncate px-4 py-2.5 font-medium text-[#ffffff]">
                                {post.caption || '(No caption)'}
                              </td>
                              <td className="px-4 py-2.5 text-[#a89bb8]">{post.authorHandle}</td>
                              <td className="px-4 py-2.5 text-[#a89bb8]">{post.mediaType}</td>
                              <td className="px-4 py-2.5">
                                <AdminStatusText
                                  label={post.removedByModeration ? 'Removed' : 'Public'}
                                  tone={post.removedByModeration ? 'danger' : 'cyan'}
                                />
                              </td>
                              <td className="px-4 py-2.5 text-right">
                                {onModerateContent && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (!post.removedByModeration) {
                                        setPendingConfirm({
                                          title: 'Remove content from feed',
                                          description: `Soft-remove "${post.caption || '(No caption)'}" by ${post.authorHandle} for: ${moderationReason}?`,
                                          confirmLabel: 'Remove Content',
                                          destructive: true,
                                          onConfirm: () => {
                                            onModerateContent('POST', post.id, 'REMOVE', moderationReason);
                                            setPendingConfirm(null);
                                          },
                                        });
                                      } else {
                                        onModerateContent('POST', post.id, 'RESTORE', moderationReason);
                                      }
                                    }}
                                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#a855f7]/28 bg-[#0e0717] px-3 text-[11px] font-medium text-[#ffffff] hover:bg-[#241638] cursor-pointer"
                                  >
                                    {post.removedByModeration ? (
                                      <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                                    ) : (
                                      <EyeOff className="h-3.5 w-3.5 text-[#f43f5e]" strokeWidth={1.75} />
                                    )}
                                    <span>{post.removedByModeration ? 'Restore' : 'Remove'}</span>
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </AdminPanel>

                {allStories.length > 0 && (
                  <AdminPanel title={`24-Hour Stories (${allStories.length})`} padded={false}>
                    <div className="divide-y divide-[#a855f7]/18">
                      {allStories.slice(0, 15).map((s) => (
                        <div key={s.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
                          <span className="truncate text-[#ffffff]">{s.text}</span>
                          {onModerateContent && (
                            <button
                              type="button"
                              onClick={() =>
                                onModerateContent(
                                  'STORY',
                                  s.id,
                                  s.removedByModeration ? 'RESTORE' : 'REMOVE',
                                  moderationReason,
                                )
                              }
                              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-[#f43f5e]/40 px-2.5 text-[11px] font-medium text-[#f43f5e] hover:bg-[#f43f5e]/12 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                              <span>{s.removedByModeration ? 'Restore' : 'Remove'}</span>
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </AdminPanel>
                )}
              </div>
            )}

            {/* 13. COMMENTS & PRIVACY */}
            {section === 'comments' && (
              <AdminPanel
                title="Comments & Private Message Protection"
                description="Strict access controls governing user conversations and comment safety."
              >
                <div className="space-y-3 text-xs leading-relaxed text-[#ffffff]">
                  <div className="rounded-lg border border-[#a855f7]/20 bg-[#180e26]/80 p-4">
                    <p className="font-semibold">Private Messages Are Protected</p>
                    <p className="mt-1 text-[#a89bb8]">
                      Staff do not have unrestricted access to private direct messages. Any exceptional access requires a documented legal, safety, or support justification logged in{' '}
                      <span className="font-mono text-[#ffffff]">tu_dm_access_audit</span> with MFA verification.
                    </p>
                  </div>
                  <p className="text-[#a89bb8]">
                    Reported comments appear inside the Reports queue for moderator action and repeat-offender restriction.
                  </p>
                </div>
              </AdminPanel>
            )}

            {/* 14. APPEALS */}
            {section === 'appeals' && (
              <AdminPanel title="Moderation & Suspension Appeals" padded={false}>
                {appeals.length === 0 ? (
                  <AdminEmptyState
                    icon={<ShieldAlert className="h-5 w-5" strokeWidth={1.75} />}
                    title="No appeals submitted"
                    description="Account suspension and content removal appeals appear here for independent review."
                  />
                ) : (
                  <div className="divide-y divide-[#a855f7]/18">
                    {appeals.map((a) => (
                      <div key={a.id} className="space-y-2.5 p-4 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#ffffff]">
                            {a.creatorName} · {a.subjectType}
                          </span>
                          <AdminStatusText
                            label={a.status.replace('_', ' ')}
                            tone={a.status === 'APPROVED' ? 'cyan' : a.status === 'REJECTED' ? 'danger' : 'neutral'}
                          />
                        </div>
                        <p className="text-[#a89bb8]">{a.statement}</p>
                        {onReviewAppeal && (
                          <div className="flex flex-wrap gap-2">
                            {(['UNDER_REVIEW', 'APPROVED', 'REJECTED'] as const).map((dec) => (
                              <button
                                key={dec}
                                type="button"
                                onClick={() => onReviewAppeal(a.id, dec, `Appeal decision: ${dec}`)}
                                className={`h-8 rounded-md px-3 text-[11px] font-medium cursor-pointer ${
                                  dec === 'APPROVED'
                                    ? 'bg-[#ec008c] text-[#FFFFFF]'
                                    : dec === 'REJECTED'
                                      ? 'border border-[#f43f5e]/40 text-[#f43f5e]'
                                      : 'border border-[#a855f7]/28 text-[#ffffff]'
                                }`}
                              >
                                {dec.replace('_', ' ')}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </AdminPanel>
            )}

            {/* 15. SUPPORT TICKETS */}
            {section === 'human_inbox' && (
              <AdminPanel
                title="Support Tickets"
                description={`Authorized agents: ${AUTHORIZED_SUPPORT_TEAM.join(', ')}`}
                padded={false}
              >
                {supportTickets.length === 0 ? (
                  <AdminEmptyState
                    icon={<Headphones className="h-5 w-5" strokeWidth={1.75} />}
                    title="No support tickets open"
                    description="Escalated creator support inquiries will appear here for team assignment."
                  />
                ) : (
                  <div className="divide-y divide-[#a855f7]/18">
                    {supportTickets.map((t) => (
                      <div key={t.id} className="space-y-2.5 p-4 text-xs">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-[#ffffff]">{t.subject}</p>
                            <p className="text-[11px] text-[#a89bb8]">
                              From {t.creatorName} · Assigned to {t.assignedAgentName ?? 'Unassigned'}
                            </p>
                          </div>
                          <AdminStatusText label={t.status} tone="cyan" />
                        </div>
                        {onAssignSupportTicket && (
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              value={selectedAgentByTicket[t.id] ?? AUTHORIZED_SUPPORT_TEAM[0]}
                              onChange={(e) =>
                                setSelectedAgentByTicket((p) => ({ ...p, [t.id]: e.target.value }))
                              }
                              className="h-8 rounded-md border border-[#a855f7]/28 bg-[#0e0717] px-2.5 text-[11px] text-[#ffffff] outline-none"
                            >
                              {AUTHORIZED_SUPPORT_TEAM.map((agent) => (
                                <option key={agent} value={agent}>
                                  {agent}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() =>
                                onAssignSupportTicket(
                                  t.id,
                                  selectedAgentByTicket[t.id] ?? AUTHORIZED_SUPPORT_TEAM[0],
                                  t.assignedAgentName ? 'TRANSFERRED' : 'ASSIGNED',
                                )
                              }
                              className="h-8 rounded-md bg-[#ec008c] px-3 text-[11px] font-semibold text-[#FFFFFF] cursor-pointer"
                            >
                              {t.assignedAgentName ? 'Transfer' : 'Assign'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onAssignSupportTicket(t.id, t.assignedAgentName ?? 'Sebastien', 'CLOSED')
                              }
                              className="h-8 rounded-md border border-[#a855f7]/28 bg-[#0e0717] px-3 text-[11px] font-medium text-[#ffffff] hover:bg-[#241638] cursor-pointer"
                            >
                              Close
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                {supportAssignments.length > 0 && (
                  <div className="border-t border-[#a855f7]/20 px-4 py-2.5 text-[11px] text-[#a89bb8] tabular-nums">
                    Assignment history entries recorded: {supportAssignments.length}
                  </div>
                )}
              </AdminPanel>
            )}

            {/* 16. SUPPORT TEAM */}
            {section === 'support_team' && (
              <AdminPanel
                title="Authorized Support Team"
                description="SUPER_ADMIN invites and verifies each staff member through Supabase Auth. No placeholder accounts are generated."
                padded={false}
              >
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#a855f7]/20 bg-[#180e26] text-[11px] font-semibold text-[#a89bb8]">
                        <th className="px-4 py-2.5">Name</th>
                        <th className="px-4 py-2.5">Notes</th>
                        <th className="px-4 py-2.5 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#a855f7]/18">
                      {AUTHORIZED_SUPPORT_TEAM.map((name) => (
                        <tr key={name} className="hover:bg-[#180e26]/70">
                          <td className="px-4 py-2.5 font-semibold text-[#ffffff]">{name}</td>
                          <td className="px-4 py-2.5 text-[#a89bb8]">
                            {name === 'Sebastien'
                              ? `Official Platform Owner (${ADMIN_EMAIL})`
                              : 'Authorized team member — invite via Supabase Auth'}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <AdminStatusText
                              label={name === 'Sebastien' ? 'Super Admin' : 'Awaiting invite'}
                              tone={name === 'Sebastien' ? 'primary' : 'neutral'}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </AdminPanel>
            )}

            {/* 17. AI SUPPORT */}
            {section === 'ai_support' && (
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <AdminStatCard
                  label="Users With Support History"
                  value={Object.keys(aiSupportMessages).length.toLocaleString()}
                />
                <AdminStatCard
                  label="Total Support Messages"
                  value={Object.values(aiSupportMessages)
                    .reduce((s, arr) => s + arr.length, 0)
                    .toLocaleString()}
                />
              </div>
            )}

            {/* 18. ANNOUNCEMENTS & NOTIFICATIONS */}
            {section === 'notifications' && (
              <AdminPanel
                title="Announcements & Notification Delivery"
                description="Persistent notifications backed by Supabase table tu_notifications."
              >
                <p className="text-xs leading-relaxed text-[#a89bb8]">
                  Platform announcements and system notifications are delivered through the existing server-backed <span className="font-mono text-[#ffffff]">tu_notifications</span> table with RLS enforcement. No broadcast messages have been queued in this session.
                </p>
              </AdminPanel>
            )}

            {/* 18B. VIDEO GIFTS, MILESTONES & PUSH DELIVERY (SUPER_ADMIN only) */}
            {(section === 'video_gifts' || section === 'milestones' || section === 'push_delivery') && (
              <AdminGiftsAndNotifications
                mode={
                  section === 'milestones'
                    ? 'milestones'
                    : section === 'push_delivery'
                      ? 'push'
                      : 'gifts'
                }
                isSuperAdmin={actorRole === 'SUPER_ADMIN'}
                profiles={allProfiles}
                giftCatalog={giftCatalog}
                videoGiftRecords={videoGiftRecords}
                creatorEarningsLedger={creatorEarningsLedger}
                giftEligibilityHistory={giftEligibilityHistory}
                followerMilestones={followerMilestones}
                notificationDeliveries={notificationDeliveries}
                onUpsertGift={onUpsertGiftCatalogItem}
                onDeleteGift={onDeleteGiftCatalogItem}
                onUpdateMilestone={onUpdateFollowerMilestone}
              />
            )}

            {/* 19. PLATFORM SETTINGS */}
            {section === 'platform_config' && (
              <AdminPanel
                title="Platform Configuration Gates"
                description="Only enable live integrations after verified API keys and webhooks are deployed on project zrrswraouvjceoacrkhw."
                padded={false}
              >
                <div className="divide-y divide-[#a855f7]/18">
                  {(
                    [
                      { key: 'livePaymentsEnabled', label: 'Live Payments Enabled' },
                      { key: 'livePayoutsEnabled', label: 'Live Bank Payouts Enabled' },
                      { key: 'liveStreamingEnabled', label: 'Live Streaming (LiveKit) Enabled' },
                      { key: 'liveAdNetworkEnabled', label: 'Live Ad Network Attribution Enabled' },
                    ] as const
                  ).map((flag) => {
                    const on = Boolean(platformConfig[flag.key]);
                    return (
                      <div key={flag.key} className="flex items-center justify-between gap-4 px-5 py-3.5 text-xs">
                        <div>
                          <p className="font-semibold text-[#ffffff]">{flag.label}</p>
                          <p className="mt-0.5 text-[11px] text-[#a89bb8]">
                            {on ? 'Active in current configuration' : 'Locked off for safety'}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={!canAssignRoles || !onUpdatePlatformConfig}
                          onClick={() => {
                            if (!onUpdatePlatformConfig) return;
                            setPendingConfirm({
                              title: on ? `Disable ${flag.label}` : `Enable ${flag.label}`,
                              description: on
                                ? `Turn off ${flag.label}? Live processing for this module will stop immediately.`
                                : `Enable ${flag.label}? Only confirm if verified production credentials and webhooks are deployed.`,
                              confirmLabel: on ? 'Lock Off' : 'Enable Gate',
                              destructive: !on,
                              onConfirm: () => {
                                onUpdatePlatformConfig({ [flag.key]: !on });
                                setPendingConfirm(null);
                              },
                            });
                          }}
                          className={`h-8 shrink-0 rounded-md px-3.5 text-[11px] font-semibold disabled:opacity-45 cursor-pointer whitespace-nowrap ${
                            on
                              ? 'bg-[#ec008c] text-[#FFFFFF]'
                              : 'border border-[#a855f7]/28 bg-[#0e0717] text-[#a89bb8] hover:text-[#ffffff]'
                          }`}
                        >
                          {on ? 'Enabled' : 'Locked off'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </AdminPanel>
            )}

            {/* 20. SECURITY & AUDIT LOGS */}
            {(section === 'security' || section === 'audit_logs') && showAdminFinance && (
              <div className="space-y-5">
                {section === 'security' && (
                  <AdminPanel
                    title="Official Owner, RBAC & Anti-Bot Safeguards"
                    description="Enforced server-side across Supabase Auth, Edge Functions, and RLS policies."
                  >
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
                      <div className="rounded-lg border border-[#a855f7]/20 bg-[#180e26]/70 p-4 space-y-1.5">
                        <p className="font-semibold text-[#ffffff]">Identity & Access Controls</p>
                        <p className="text-[#a89bb8]">
                          Official Owner: <span className="font-mono text-[#ffffff]">{ADMIN_EMAIL}</span>
                        </p>
                        <p className="text-[#a89bb8]">
                          SUPER_ADMIN is granted solely via one-time server bootstrap, never by email match alone.
                        </p>
                        <p className="text-[#a89bb8]">
                          Sensitive actions enforce MFA (<span className="font-mono text-[#ffffff]">aal2</span>) and append-only audit triggers.
                        </p>
                      </div>
                      <div className="rounded-lg border border-[#a855f7]/20 bg-[#180e26]/70 p-4 space-y-1.5">
                        <p className="font-semibold text-[#ffffff]">View & Engagement Integrity</p>
                        <p className="text-[#a89bb8]">
                          Automated bots, off-studio scrapers, duplicate daily views, and watches under 5 seconds are automatically rejected from qualified metrics.
                        </p>
                        <p className="text-[#a89bb8]">
                          Manual inflation of followers, likes, comments, or views is disabled to protect real creators and advertisers.
                        </p>
                      </div>
                    </div>
                  </AdminPanel>
                )}

                <AdminPanel
                  title={`Immutable Audit Log (${filteredAuditLogs.length})`}
                  description={`24-hour story cleanup logs recorded: ${storyCleanupLogs.length}`}
                  padded={false}
                  action={
                    <div className="flex h-9 items-center gap-2 rounded-md border border-[#a855f7]/28 bg-[#0e0717] px-3">
                      <Search className="h-3.5 w-3.5 text-[#a89bb8]" strokeWidth={1.75} />
                      <input
                        value={auditQuery}
                        onChange={(e) => setAuditQuery(e.target.value)}
                        placeholder="Filter audit actions..."
                        className="w-44 bg-transparent text-xs text-[#ffffff] placeholder-[#a89bb8]/70 outline-none"
                      />
                    </div>
                  }
                >
                  {filteredAuditLogs.length === 0 ? (
                    <AdminEmptyState
                      icon={<ShieldCheck className="h-5 w-5" strokeWidth={1.75} />}
                      title="No audit events found"
                      description="Security events and administrative changes appear here in chronological order."
                    />
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#a855f7]/20 bg-[#180e26] text-[11px] font-semibold text-[#a89bb8]">
                            <th className="px-4 py-2.5">Action</th>
                            <th className="px-4 py-2.5">Outcome</th>
                            <th className="px-4 py-2.5">Actor</th>
                            <th className="px-4 py-2.5">Note</th>
                            <th className="px-4 py-2.5 text-right">Timestamp</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#a855f7]/18">
                          {filteredAuditLogs.slice(0, 50).map((log) => (
                            <tr key={log.id} className="hover:bg-[#180e26]/70">
                              <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] font-medium text-[#ffffff]">
                                {log.action}
                              </td>
                              <td className="px-4 py-2.5">
                                <AdminStatusText
                                  label={log.outcome === 'ALLOWED' ? 'Allowed' : 'Blocked'}
                                  tone={log.outcome === 'ALLOWED' ? 'cyan' : 'danger'}
                                />
                              </td>
                              <td className="whitespace-nowrap px-4 py-2.5 text-[#a89bb8]">
                                {log.actorHash} ({ROLE_LABELS[log.actorRole]})
                              </td>
                              <td className="max-w-[260px] truncate px-4 py-2.5 text-[#ffffff]">
                                {log.note}
                              </td>
                              <td className="whitespace-nowrap px-4 py-2.5 text-right text-[#a89bb8] tabular-nums">
                                {formatLocalDateTime(log.createdAt)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </AdminPanel>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* User Detail Modal */}
      <AdminUserDetailModal
        profile={selectedUser}
        identityStatus={
          selectedUser ? (ageVerifications[selectedUser.userId]?.identityStatus ?? 'UNVERIFIED') : 'UNVERIFIED'
        }
        postsCount={
          selectedUser ? allPosts.filter((p) => p.authorId === selectedUser.userId).length : 0
        }
        isSelf={selectedUser ? selectedUser.userId === myProfile?.userId : false}
        showAdminFinance={showAdminFinance}
        canSuspend={selectedUser ? canSuspendUser(actorRole, selectedUser.role) : false}
        onClose={() => setSelectedUser(null)}
        onRequestVerifyToggle={requestVerifyToggle}
        onRequestSuspendToggle={requestSuspendToggle}
      />

      {/* Confirmation Dialog for Dangerous Actions */}
      <AdminConfirmDialog
        open={Boolean(pendingConfirm)}
        title={pendingConfirm?.title ?? ''}
        description={pendingConfirm?.description ?? ''}
        confirmLabel={pendingConfirm?.confirmLabel ?? 'Confirm'}
        destructive={pendingConfirm?.destructive}
        onConfirm={() => pendingConfirm?.onConfirm()}
        onCancel={() => setPendingConfirm(null)}
      />
    </div>
  );
}
