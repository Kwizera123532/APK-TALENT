import {
  Activity,
  Award,
  BadgeCheck,
  Bell,
  Building2,
  CheckCircle2,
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
  Users,
  Wallet,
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
}: AdminModerationPanelProps) {
  const [section, setSection] = useState<AdminSection>('overview');
  const [userQuery, setUserQuery] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState<'ALL' | 'ACTIVE' | 'SUSPENDED'>('ALL');
  const [reportFilter, setReportFilter] = useState<'OPEN' | 'ALL'>('OPEN');
  const [resolutionNotesById, setResolutionNotesById] = useState<Record<string, string>>({});
  const [moderationReason, setModerationReason] = useState('Community guidelines violation');
  const [selectedAgentByTicket, setSelectedAgentByTicket] = useState<Record<string, string>>({});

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
    const invalidCount = qualifiedViewEvents.filter(
      (e) => e.classification === 'INVALID_BOT' || e.classification === 'INVALID_DUPLICATE' || e.classification === 'INVALID_SHORT',
    ).length;
    return {
      totalUsers: allProfiles.length,
      activeUsers: allProfiles.length - suspendedCount,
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
      invalidCount,
      suspendedCount,
    };
  }, [allProfiles, allPosts, allStories, liveStreams, reports, partnerApplications, verificationApplications, appeals, supportTickets, bankWithdrawals, qualifiedViewEvents]);

  const countryRows = useMemo(() => aggregateCountryAdRevenue(qualifiedViewEvents), [qualifiedViewEvents]);

  const filteredUsers = useMemo(() => {
    const q = userQuery.trim().toLowerCase();
    return allProfiles.filter((p) => {
      if (userStatusFilter === 'ACTIVE' && p.suspended) return false;
      if (userStatusFilter === 'SUSPENDED' && !p.suspended) return false;
      if (!q) return true;
      return (
        p.displayName.toLowerCase().includes(q) ||
        p.handle.toLowerCase().includes(q) ||
        p.userId.toLowerCase().includes(q) ||
        (p.role ?? 'USER').toLowerCase().includes(q)
      );
    });
  }, [allProfiles, userQuery, userStatusFilter]);

  const visibleReports = useMemo(() => {
    return reportFilter === 'OPEN'
      ? reports.filter((r) => r.status === 'OPEN' || r.status === 'REVIEWED')
      : reports;
  }, [reports, reportFilter]);

  // All 24 Admin Sections
  const sections: { id: AdminSection; label: string; icon: typeof Shield; adminOnly?: boolean }[] = [
    { id: 'overview', label: 'Overview', icon: Activity },
    { id: 'creators', label: 'Creators', icon: Award },
    { id: 'users', label: 'Users', icon: Users },
    { id: 'partner', label: `Partner${stats.pendingPartners ? ` (${stats.pendingPartners})` : ''}`, icon: TrendingUp, adminOnly: true },
    { id: 'monetization', label: 'Monetization', icon: Wallet, adminOnly: true },
    { id: 'qualified_views', label: 'Qualified Views', icon: FileText, adminOnly: true },
    { id: 'ad_revenue', label: 'Ad Revenue', icon: TrendingUp, adminOnly: true },
    { id: 'premium', label: 'Premium ($15)', icon: Crown, adminOnly: true },
    { id: 'verifications', label: `Verify${stats.pendingVerifications ? ` (${stats.pendingVerifications})` : ''}`, icon: BadgeCheck, adminOnly: true },
    { id: 'coins_wallet', label: 'Coins & Wallet', icon: Coins, adminOnly: true },
    { id: 'withdrawals', label: `Withdrawals${stats.pendingBankWithdrawals ? ` (${stats.pendingBankWithdrawals})` : ''}`, icon: Building2, adminOnly: true },
    { id: 'deposits', label: 'Deposits', icon: CreditCard, adminOnly: true },
    { id: 'live_sessions', label: 'LIVE Sessions', icon: Radio },
    { id: 'gifts_rewards', label: 'Gifts & Rewards', icon: Gift, adminOnly: true },
    { id: 'content_moderation', label: 'Content Moderation', icon: EyeOff },
    { id: 'comments', label: 'Comments & Safety', icon: MessageSquare },
    { id: 'reports', label: `Reports${stats.pendingReports ? ` (${stats.pendingReports})` : ''}`, icon: Flag },
    { id: 'appeals', label: `Appeals${stats.openAppeals ? ` (${stats.openAppeals})` : ''}`, icon: ShieldAlert },
    { id: 'ai_support', label: 'AI Support', icon: MessageSquare, adminOnly: true },
    { id: 'human_inbox', label: `Support Tickets${stats.openTickets ? ` (${stats.openTickets})` : ''}`, icon: Headphones },
    { id: 'support_team', label: 'Support Team', icon: Users, adminOnly: true },
    { id: 'notifications', label: 'Notifications', icon: Bell, adminOnly: true },
    { id: 'platform_config', label: 'Platform Settings', icon: Settings, adminOnly: true },
    { id: 'security', label: 'Security Center', icon: ShieldAlert, adminOnly: true },
    { id: 'reconciliation', label: 'Reconciliation', icon: FileSpreadsheet, adminOnly: true },
    { id: 'countries', label: 'Countries', icon: Globe, adminOnly: true },
    { id: 'audit_logs', label: 'Audit Logs', icon: ShieldCheck, adminOnly: true },
  ];

  const visibleSections = sections.filter((s) => !s.adminOnly || showAdminFinance);

  return (
    <div className="rounded-3xl border border-[#2da8ff]/35 bg-[#0e0717] p-4 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#2da8ff]/15 text-[#2da8ff]">
            <Shield className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h3 className="truncate font-display text-sm font-extrabold text-white">
              Global Admin &amp; Operations Console
            </h3>
            <p className="text-[10px] text-[#a89bb8]">
              {visibleSections.length} sections • {ROLE_LABELS[actorRole]}
            </p>
          </div>
        </div>
        <span className="shrink-0 rounded-full border border-[#2da8ff]/40 bg-[#2da8ff]/15 px-2.5 py-0.5 text-[9px] font-bold text-[#7dd3fc]">
          {ROLE_LABELS[actorRole]}
        </span>
      </div>

      {/* Scrollable 24-Section Nav */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {visibleSections.map((s) => {
          const active = section === s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setSection(s.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold transition cursor-pointer ${
                active
                  ? 'bg-[#ec008c] text-white tu-glow-pink'
                  : 'bg-[#1a1029] text-[#b8a9cc] hover:text-white'
              }`}
            >
              <s.icon className="h-3.5 w-3.5" />
              <span>{s.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. OVERVIEW */}
      {section === 'overview' && (
        <div className="grid grid-cols-2 gap-2.5 text-left">
          {[
            { label: 'Total Users', value: stats.totalUsers, tone: 'text-white' },
            { label: 'Creators', value: stats.creatorsCount, tone: 'text-[#d8b4fe]' },
            { label: 'Monetized Partners', value: stats.monetizedCount, tone: 'text-[#10d981]' },
            { label: 'Pending Partner Apps', value: stats.pendingPartners, tone: 'text-[#fde047]' },
            { label: 'Qualified Views', value: stats.qualifiedCount, tone: 'text-[#ff79c6]' },
            { label: 'Pending Withdrawals', value: stats.pendingBankWithdrawals, tone: 'text-[#ffb800]' },
            { label: 'Open Reports', value: stats.pendingReports, tone: stats.pendingReports > 0 ? 'text-[#fda4af]' : 'text-[#10d981]' },
            { label: 'Human Support Open', value: stats.openTickets, tone: 'text-[#7dd3fc]' },
          ].map((kpi) => (
            <div key={kpi.label} className="rounded-2xl border border-[#a855f7]/20 bg-[#170e26] px-3 py-2.5">
              <p className="text-[10px] font-medium text-[#a89bb8]">{kpi.label}</p>
              <p className={`mt-0.5 font-display text-xl font-extrabold tabular-nums ${kpi.tone}`}>{kpi.value}</p>
            </div>
          ))}
        </div>
      )}

      {/* 2. CREATORS & 3. USERS */}
      {(section === 'users' || section === 'creators') && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <div className="flex flex-1 items-center gap-2 rounded-xl border border-[#a855f7]/25 bg-[#170e26] px-3 py-2">
              <Search className="h-3.5 w-3.5 text-[#a89bb8]" />
              <input
                value={userQuery}
                onChange={(e) => setUserQuery(e.target.value)}
                placeholder="Search name, @handle, role..."
                className="w-full bg-transparent text-xs text-white placeholder-[#7c6f8e] outline-none"
              />
            </div>
            <select
              value={userStatusFilter}
              onChange={(e) => setUserStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'SUSPENDED')}
              className="rounded-xl border border-[#a855f7]/25 bg-[#170e26] px-2.5 py-2 text-[11px] text-white outline-none"
            >
              <option value="ALL">All</option>
              <option value="ACTIVE">Active</option>
              <option value="SUSPENDED">Suspended</option>
            </select>
          </div>
          <div className="max-h-72 space-y-2 overflow-y-auto no-scrollbar">
            {filteredUsers
              .filter((p) => section === 'users' || (p.role ?? 'CREATOR') === 'CREATOR')
              .map((p) => {
                const isSelf = p.userId === myProfile?.userId;
                const allowSuspend = canSuspendUser(actorRole, p.role);
                const idStatus = ageVerifications[p.userId]?.identityStatus ?? 'UNVERIFIED';
                return (
                  <div key={p.userId} className="rounded-2xl border border-[#a855f7]/15 bg-[#170e26] px-3 py-2.5 text-xs space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-bold text-white flex items-center gap-1.5">
                          <span>{p.displayName}</span>
                          {p.verified && <ShieldCheck className="h-3.5 w-3.5 text-[#2da8ff] shrink-0" />}
                          {p.suspended && <span className="rounded bg-[#f43f5e]/20 px-1.5 py-0.5 text-[9px] text-[#fda4af]">SUSPENDED</span>}
                        </p>
                        <p className="text-[10px] text-[#a89bb8]">
                          {p.handle} • {ROLE_LABELS[p.role ?? 'USER']} • ID: {idStatus}
                        </p>
                      </div>
                      <span className="shrink-0 text-[10px] text-[#7c6f8e]">{p.followersCount} followers</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {canAssignRoles && onChangeRole && (
                        <select
                          disabled={isSelf}
                          value={p.role ?? 'CREATOR'}
                          onChange={(e) => onChangeRole(p.userId, e.target.value as UserRole)}
                          className="rounded-lg bg-[#241539] px-2 py-1 text-[10px] font-semibold text-white outline-none disabled:opacity-50"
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
                      )}
                      {showAdminFinance && (
                        <button
                          type="button"
                          onClick={() => onVerifyCreator(p.userId, !p.verified)}
                          className="rounded-full bg-[#2da8ff]/20 px-2.5 py-1 text-[10px] font-bold text-[#7dd3fc] cursor-pointer"
                        >
                          {p.verified ? 'Unverify' : 'Verify'}
                        </button>
                      )}
                      {onToggleSuspend && !isSelf && allowSuspend && (
                        <button
                          type="button"
                          onClick={() => onToggleSuspend(p.userId)}
                          className="rounded-full bg-[#f43f5e]/20 px-2.5 py-1 text-[10px] font-bold text-[#fda4af] cursor-pointer"
                        >
                          {p.suspended ? 'Unsuspend' : 'Suspend'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            {filteredUsers.length === 0 && (
              <p className="rounded-xl bg-[#170e26] py-5 text-center text-xs text-[#a89bb8]">No matching accounts.</p>
            )}
          </div>
        </div>
      )}

      {/* 4. PARTNER PROGRAM */}
      {section === 'partner' && (
        <div className="space-y-2.5 text-xs">
          <p className="text-[11px] text-[#a89bb8]">
            Threshold: {platformConfig.partnerMinFollowers.toLocaleString()} followers + {platformConfig.partnerMinQualifiedViews.toLocaleString()} qualified views / {platformConfig.partnerWindowMonths}-month period.
          </p>
          {partnerApplications.length === 0 ? (
            <p className="rounded-xl bg-[#170e26] p-4 text-center text-[#a89bb8]">No Partner Program applications yet.</p>
          ) : (
            partnerApplications.map((app) => (
              <div key={app.id} className="rounded-2xl border border-[#a855f7]/20 bg-[#170e26] p-3 space-y-2">
                <div className="flex justify-between">
                  <span className="font-bold text-white">{app.creatorName} ({app.creatorHandle})</span>
                  <span className="font-bold text-[#ff79c6]">{app.status}</span>
                </div>
                <p className="text-[10px] text-[#a89bb8]">
                  Followers: {app.followersAtApply.toLocaleString()} • Qualified Views: {app.qualifiedViewsAtApply.toLocaleString()}
                </p>
                {onReviewPartnerApp && (
                  <div className="flex flex-wrap gap-1.5">
                    {(['APPROVED', 'INFO_REQUESTED', 'REJECTED', 'SUSPENDED'] as const).map((dec) => (
                      <button
                        key={dec}
                        type="button"
                        onClick={() => onReviewPartnerApp(app.id, dec, `Admin decision: ${dec}`)}
                        className="rounded-lg bg-white/10 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-[#ec008c] cursor-pointer"
                      >
                        {dec}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* 5. MONETIZATION */}
      {section === 'monetization' && (
        <div className="space-y-2 text-xs">
          <div className="rounded-xl bg-[#170e26] p-3 space-y-1">
            <p className="font-bold text-white">Monetized Creators: {stats.monetizedCount}</p>
            <p className="text-[#a89bb8]">Platform withdrawal fee: {(platformConfig.platformWithdrawalFeeRate * 100).toFixed(0)}% (separate from provider fees)</p>
            <p className="text-[#a89bb8]">Premium plan: {formatCurrency(platformConfig.premiumMonthlyUsd)}/month (does not auto-verify)</p>
          </div>
        </div>
      )}

      {/* 6. QUALIFIED VIEWS & 7. AD REVENUE & 23. COUNTRIES */}
      {(section === 'qualified_views' || section === 'ad_revenue' || section === 'countries') && (
        <div className="space-y-2.5 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-[#170e26] p-3">
              <p className="text-[10px] text-[#a89bb8]">Qualified Views</p>
              <p className="font-display text-lg font-bold text-[#10d981]">{stats.qualifiedCount}</p>
            </div>
            <div className="rounded-xl bg-[#170e26] p-3">
              <p className="text-[10px] text-[#a89bb8]">Invalid / Rejected</p>
              <p className="font-display text-lg font-bold text-[#fda4af]">{stats.invalidCount}</p>
            </div>
          </div>
          {!platformConfig.liveAdNetworkEnabled && (
            <p className="rounded-xl border border-[#ffb800]/30 bg-[#ffb800]/10 p-2.5 text-[11px] text-[#fde68a]">
              Ad network provider not connected. Zero revenue is fabricated.
            </p>
          )}
          {countryRows.length === 0 ? (
            <p className="rounded-xl bg-[#170e26] p-4 text-center text-[#a89bb8]">No country-level view telemetry recorded yet.</p>
          ) : (
            countryRows.map((c) => (
              <div key={c.countryCode} className="flex items-center justify-between rounded-xl bg-[#170e26] px-3 py-2">
                <span className="font-bold text-white">{c.countryCode}</span>
                <span className="text-[11px] text-[#d8c8eb] tabular-nums">
                  {c.qualifiedViews} qual • {c.invalidViews} inv • Est {formatCurrency(c.estimatedRevenueUsd)} • Final {formatCurrency(c.finalizedRevenueUsd)}
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {/* 8. PREMIUM SUBSCRIPTIONS */}
      {section === 'premium' && (
        <div className="space-y-2 text-xs">
          {Object.values(premiumSubscriptions).length === 0 ? (
            <p className="rounded-xl bg-[#170e26] p-4 text-center text-[#a89bb8]">No Premium ($15.00/mo) subscriptions recorded yet.</p>
          ) : (
            Object.values(premiumSubscriptions).map((sub) => (
              <div key={sub.id} className="flex items-center justify-between rounded-xl bg-[#170e26] px-3 py-2.5">
                <span className="font-mono text-white/90">{anonymizeActorId(sub.userId)}</span>
                <span className="font-bold text-[#ff79c6]">{sub.status} ({formatCurrency(sub.priceUsd)}/mo)</span>
              </div>
            ))
          )}
        </div>
      )}

      {/* 9. VERIFICATION APPLICATIONS */}
      {section === 'verifications' && (
        <div className="space-y-2 text-xs">
          {verificationApplications.length === 0 ? (
            <p className="rounded-xl bg-[#170e26] p-4 text-center text-[#a89bb8]">No Verified Badge applications submitted yet.</p>
          ) : (
            verificationApplications.map((v) => (
              <div key={v.id} className="rounded-2xl border border-[#2da8ff]/20 bg-[#170e26] p-3 space-y-2">
                <div className="flex justify-between">
                  <span className="font-bold text-white">{v.legalName} ({v.creatorHandle})</span>
                  <span className="font-bold text-[#7dd3fc]">{v.status}</span>
                </div>
                <p className="text-[11px] text-[#d8c8eb]">{v.notabilitySummary}</p>
                {onReviewVerificationApp && (
                  <div className="flex flex-wrap gap-1.5">
                    {(['APPROVED', 'DOCS_REQUESTED', 'REJECTED', 'REVOKED'] as const).map((dec) => (
                      <button
                        key={dec}
                        type="button"
                        onClick={() => onReviewVerificationApp(v.id, dec, `Verification review: ${dec}`)}
                        className="rounded-lg bg-white/10 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-[#2da8ff] cursor-pointer"
                      >
                        {dec}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* 10. COINS & WALLET / 12. DEPOSITS / 14. GIFTS & REWARDS / 22. RECONCILIATION */}
      {(section === 'coins_wallet' || section === 'deposits' || section === 'gifts_rewards' || section === 'reconciliation') && (
        <div className="space-y-2.5 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-[#170e26] p-3">
              <p className="text-[10px] text-[#a89bb8]">Coin Ledger Entries</p>
              <p className="font-display text-lg font-bold text-[#fde047]">{coinLedger.length}</p>
            </div>
            <div className="rounded-xl bg-[#170e26] p-3">
              <p className="text-[10px] text-[#a89bb8]">Wallet Transactions</p>
              <p className="font-display text-lg font-bold text-white">{allTransactions.length}</p>
            </div>
          </div>
          {allTransactions.length === 0 && coinLedger.length === 0 ? (
            <p className="rounded-xl bg-[#170e26] p-4 text-center text-[#a89bb8]">No financial ledger entries recorded yet.</p>
          ) : (
            allTransactions.slice(0, 12).map((tx) => (
              <div key={tx.id} className="flex items-center justify-between rounded-xl bg-[#170e26] px-3 py-2">
                <span className="truncate text-white/90">{tx.type} — {tx.description}</span>
                <span className="shrink-0 font-bold text-[#ff79c6]">{formatCurrency(tx.amountUsd)}</span>
              </div>
            ))
          )}
        </div>
      )}

      {/* 11. BANK WITHDRAWALS */}
      {section === 'withdrawals' && (
        <div className="space-y-2.5 text-xs">
          {bankWithdrawals.length === 0 ? (
            <p className="rounded-xl bg-[#170e26] p-4 text-center text-[#a89bb8]">No international bank withdrawal requests yet.</p>
          ) : (
            bankWithdrawals.map((w) => (
              <div key={w.id} className="rounded-2xl border border-[#a855f7]/25 bg-[#170e26] p-3 space-y-2">
                <div className="flex justify-between">
                  <span className="font-bold text-white">{w.creatorName} • {w.bankName} (••••{w.accountLast4})</span>
                  <span className="font-bold text-[#ff79c6]">{w.status}</span>
                </div>
                <p className="text-[10px] text-[#a89bb8]">
                  Gross {formatCurrency(w.grossAmountUsd)} • 15% Fee -{formatCurrency(w.platformFeeUsd)} • Provider {formatCurrency(w.providerFeeUsd)} • Net {formatCurrency(w.netPayoutUsd)}
                </p>
                {onTransitionBankWithdrawal && (
                  <div className="flex flex-wrap gap-1.5">
                    {(['UNDER_REVIEW', 'APPROVED', 'PROCESSING', 'PAID', 'REJECTED', 'FAILED', 'REVERSED'] as BankPayoutStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => onTransitionBankWithdrawal(w.id, st, `Transitioned to ${st}`)}
                        className="rounded-lg bg-white/10 px-2 py-1 text-[9px] font-bold text-white hover:bg-[#ec008c] cursor-pointer"
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* 13. LIVE SESSIONS */}
      {section === 'live_sessions' && (
        <div className="space-y-2 text-xs">
          <p className="text-[11px] text-[#a89bb8]">Active LIVE rooms: {stats.activeLives} / Total recorded: {liveStreams.length}</p>
          {liveStreams.length === 0 ? (
            <p className="rounded-xl bg-[#170e26] p-4 text-center text-[#a89bb8]">No LIVE broadcasts recorded yet.</p>
          ) : (
            liveStreams.slice(0, 10).map((s) => (
              <div key={s.id} className="flex justify-between rounded-xl bg-[#170e26] px-3 py-2">
                <span className="font-bold text-white">{s.title} ({s.hostHandle})</span>
                <span className="text-[#ec008c] font-bold">{s.status}</span>
              </div>
            ))
          )}
        </div>
      )}

      {/* 15. REPORTS & MODERATION */}
      {section === 'reports' && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            {(['OPEN', 'ALL'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setReportFilter(f)}
                className={`rounded-full px-3 py-1 text-[10px] font-bold cursor-pointer ${
                  reportFilter === f ? 'bg-[#ec008c] text-white' : 'bg-[#170e26] text-[#a89bb8]'
                }`}
              >
                {f === 'OPEN' ? `Pending (${stats.pendingReports})` : `All (${reports.length})`}
              </button>
            ))}
          </div>
          <input
            value={moderationReason}
            onChange={(e) => setModerationReason(e.target.value)}
            placeholder="Moderation reason..."
            className="w-full rounded-xl border border-[#a855f7]/25 bg-[#170e26] px-3 py-2 text-xs text-white outline-none"
          />
          {visibleReports.length === 0 ? (
            <div className="flex items-center justify-center gap-2 rounded-xl bg-[#170e26] py-5 text-xs text-[#a89bb8]">
              <CheckCircle2 className="h-4 w-4 text-[#10d981]" />
              <span>No reports in queue.</span>
            </div>
          ) : (
            visibleReports.map((r) => (
              <div key={r.id} className="rounded-2xl border border-[#a855f7]/20 bg-[#170e26] p-3 text-xs space-y-2">
                <p className="font-semibold text-white">{r.reason}</p>
                <p className="text-[10px] text-[#a89bb8]">{r.targetType} • {r.status} • {r.targetId}</p>
                {(r.status === 'OPEN' || r.status === 'REVIEWED') && (
                  <div className="space-y-1.5">
                    <input
                      value={resolutionNotesById[r.id] ?? ''}
                      onChange={(e) => setResolutionNotesById((p) => ({ ...p, [r.id]: e.target.value }))}
                      placeholder="Resolution notes..."
                      className="w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-[11px] text-white outline-none"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => onResolveReport(r.id, { status: 'RESOLVED', resolutionNotes: resolutionNotesById[r.id] ?? '' })}
                        className="flex-1 rounded-full bg-[#10d981]/20 py-1.5 text-[10px] font-bold text-[#6ee7b7] cursor-pointer"
                      >
                        Resolve
                      </button>
                      <button
                        type="button"
                        onClick={() => onResolveReport(r.id, { status: 'DISMISSED', resolutionNotes: resolutionNotesById[r.id] ?? '' })}
                        className="flex-1 rounded-full bg-white/10 py-1.5 text-[10px] font-bold text-white/80 cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
          {onModerateContent && allPosts.length > 0 && (
            <div className="space-y-1.5 border-t border-white/10 pt-2">
              <p className="text-[10px] font-bold uppercase text-[#a89bb8]">Content Controls ({allPosts.length} posts)</p>
              {allPosts.slice(0, 5).map((post) => (
                <div key={post.id} className="flex items-center justify-between rounded-xl bg-[#170e26] px-3 py-2 text-xs">
                  <span className="truncate text-white">{post.caption || '(No caption)'}</span>
                  <button
                    type="button"
                    onClick={() => onModerateContent('POST', post.id, post.removedByModeration ? 'RESTORE' : 'REMOVE', moderationReason)}
                    className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-bold text-white cursor-pointer"
                  >
                    {post.removedByModeration ? <RotateCcw className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                    <span>{post.removedByModeration ? 'Restore' : 'Remove'}</span>
                  </button>
                </div>
              ))}
            </div>
          )}
          {onModerateContent && allStories.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <p className="text-[10px] font-bold uppercase text-[#a89bb8]">Stories ({allStories.length})</p>
              {allStories.slice(0, 5).map((s) => (
                <div key={s.id} className="flex items-center justify-between rounded-xl bg-[#170e26] px-3 py-2 text-xs">
                  <span className="truncate text-white">{s.text}</span>
                  <button
                    type="button"
                    onClick={() => onModerateContent('STORY', s.id, s.removedByModeration ? 'RESTORE' : 'REMOVE', moderationReason)}
                    className="inline-flex items-center gap-1 rounded-full bg-[#f43f5e]/20 px-2.5 py-1 text-[10px] font-bold text-[#fda4af] cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* CONTENT MODERATION CENTER (10 Official Policy Reasons) */}
      {section === 'content_moderation' && (
        <div className="space-y-3 text-xs">
          <div className="rounded-xl border border-[#a855f7]/25 bg-[#170e26] p-3 space-y-2">
            <p className="text-[11px] font-bold text-white">Policy Reason (Required for Removal)</p>
            <select
              value={moderationReason}
              onChange={(e) => setModerationReason(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-black/45 px-2.5 py-2 text-[11px] text-white outline-none"
            >
              {OFFICIAL_MODERATION_REASONS.map((r) => (
                <option key={r.code} value={r.label}>
                  [{r.severity}] {r.label}
                </option>
              ))}
            </select>
            <p className="text-[10px] text-[#a89bb8]">
              Videos are soft-removed first with audit history. Permanent deletion also removes the Cloudflare R2 object server-side.
            </p>
          </div>
          {allPosts.length === 0 ? (
            <p className="rounded-xl bg-[#170e26] p-4 text-center text-[#a89bb8]">No uploaded videos or posts to moderate yet.</p>
          ) : (
            <div className="max-h-64 space-y-1.5 overflow-y-auto no-scrollbar">
              {allPosts.map((post) => (
                <div key={post.id} className="rounded-xl border border-white/8 bg-[#170e26] px-3 py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-bold text-white">{post.caption || '(No caption)'}</p>
                    <p className="text-[10px] text-[#a89bb8]">
                      {post.authorHandle} • {post.mediaType} • {post.removedByModeration ? 'REMOVED' : 'PUBLIC'}
                    </p>
                  </div>
                  {onModerateContent && (
                    <button
                      type="button"
                      onClick={() =>
                        onModerateContent(
                          'POST',
                          post.id,
                          post.removedByModeration ? 'RESTORE' : 'REMOVE',
                          moderationReason,
                        )
                      }
                      className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold cursor-pointer ${
                        post.removedByModeration
                          ? 'bg-[#10d981]/20 text-[#6ee7b7]'
                          : 'bg-[#f43f5e]/20 text-[#fda4af]'
                      }`}
                    >
                      {post.removedByModeration ? <RotateCcw className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                      <span>{post.removedByModeration ? 'Restore' : 'Remove'}</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* COMMENTS & COMMUNITY SAFETY + PRIVATE MESSAGE PROTECTION */}
      {section === 'comments' && (
        <div className="space-y-3 text-xs">
          <div className="rounded-xl border border-[#2da8ff]/30 bg-[#2da8ff]/10 p-3 text-[11px] text-[#bae6fd]">
            Private messages are strictly protected. Staff have NO unrestricted access to private DMs. Any exceptional access requires a legal, safety, or support justification logged in <span className="font-mono">tu_dm_access_audit</span> with MFA verification.
          </div>
          <p className="text-[10px] text-[#a89bb8]">
            Reported comments appear in the Reports queue for moderator action and repeat-offender restriction.
          </p>
        </div>
      )}

      {/* AUTHORIZED SUPPORT TEAM MANAGEMENT */}
      {section === 'support_team' && (
        <div className="space-y-2.5 text-xs">
          <p className="text-[11px] text-[#a89bb8]">
            Authorized TALENT UNBOUND team members. No fake accounts or invented user IDs are created — SUPER_ADMIN invites and verifies each staff account through Supabase Auth.
          </p>
          <div className="space-y-1.5">
            {AUTHORIZED_SUPPORT_TEAM.map((name) => (
              <div key={name} className="flex items-center justify-between rounded-xl border border-[#a855f7]/20 bg-[#170e26] px-3 py-2.5">
                <div>
                  <p className="font-bold text-white">{name}</p>
                  <p className="text-[10px] text-[#a89bb8]">
                    {name === 'Sebastien' ? `Official Platform Owner (${ADMIN_EMAIL})` : 'Authorized Team Member — invite via Supabase Auth'}
                  </p>
                </div>
                <span className={`rounded-full px-2.5 py-0.5 text-[9px] font-bold ${
                  name === 'Sebastien' ? 'bg-[#ec008c]/20 text-[#ff79c6]' : 'bg-white/10 text-[#d8b4fe]'
                }`}>
                  {name === 'Sebastien' ? 'SUPER_ADMIN' : 'AWAITING INVITE'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 16. APPEALS */}
      {section === 'appeals' && (
        <div className="space-y-2 text-xs">
          {appeals.length === 0 ? (
            <p className="rounded-xl bg-[#170e26] p-4 text-center text-[#a89bb8]">No suspension or moderation appeals submitted.</p>
          ) : (
            appeals.map((a) => (
              <div key={a.id} className="rounded-2xl border border-[#a855f7]/20 bg-[#170e26] p-3 space-y-2">
                <div className="flex justify-between">
                  <span className="font-bold text-white">{a.creatorName} • {a.subjectType}</span>
                  <span className="font-bold text-[#fde047]">{a.status}</span>
                </div>
                <p className="text-[11px] text-[#d8c8eb]">{a.statement}</p>
                {onReviewAppeal && (
                  <div className="flex gap-1.5">
                    {(['UNDER_REVIEW', 'APPROVED', 'REJECTED'] as const).map((dec) => (
                      <button
                        key={dec}
                        type="button"
                        onClick={() => onReviewAppeal(a.id, dec, `Appeal decision: ${dec}`)}
                        className="rounded-lg bg-white/10 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-[#ec008c] cursor-pointer"
                      >
                        {dec}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* 17. AI SUPPORT */}
      {section === 'ai_support' && (
        <div className="rounded-xl bg-[#170e26] p-4 text-xs space-y-1">
          <p className="font-bold text-white">CHAT WITH TU Sessions</p>
          <p className="text-[#a89bb8]">
            Users with AI history: {Object.keys(aiSupportMessages).length} • Total messages:{' '}
            {Object.values(aiSupportMessages).reduce((s, arr) => s + arr.length, 0)}
          </p>
          <p className="text-[10px] text-[#7c6f8e]">Powered server-side via Gemini Interactions API (`POST /api/support/chat`). Never exposes API keys to clients.</p>
        </div>
      )}

      {/* 18. HUMAN LIVE-CHAT INBOX */}
      {section === 'human_inbox' && (
        <div className="space-y-2.5 text-xs">
          <p className="text-[11px] text-[#a89bb8]">
            Authorized Support Agents: {AUTHORIZED_SUPPORT_TEAM.join(', ')}
          </p>
          {supportTickets.length === 0 ? (
            <p className="rounded-xl bg-[#170e26] p-4 text-center text-[#a89bb8]">No human support tickets open.</p>
          ) : (
            supportTickets.map((t) => (
              <div key={t.id} className="rounded-2xl border border-[#10d981]/25 bg-[#170e26] p-3 space-y-2">
                <div className="flex justify-between">
                  <span className="font-bold text-white">{t.subject}</span>
                  <span className="font-bold text-[#6ee7b7]">{t.status}</span>
                </div>
                <p className="text-[10px] text-[#a89bb8]">
                  From {t.creatorName} • Assigned: {t.assignedAgentName ?? 'Unassigned'}
                </p>
                {onAssignSupportTicket && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      value={selectedAgentByTicket[t.id] ?? AUTHORIZED_SUPPORT_TEAM[0]}
                      onChange={(e) => setSelectedAgentByTicket((p) => ({ ...p, [t.id]: e.target.value }))}
                      className="rounded-lg bg-black/50 px-2 py-1 text-[10px] text-white outline-none"
                    >
                      {AUTHORIZED_SUPPORT_TEAM.map((agent) => (
                        <option key={agent} value={agent}>{agent}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => onAssignSupportTicket(t.id, selectedAgentByTicket[t.id] ?? AUTHORIZED_SUPPORT_TEAM[0], t.assignedAgentName ? 'TRANSFERRED' : 'ASSIGNED')}
                      className="rounded-lg bg-[#10d981]/20 px-2.5 py-1 text-[10px] font-bold text-[#6ee7b7] cursor-pointer"
                    >
                      {t.assignedAgentName ? 'Transfer' : 'Assign'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onAssignSupportTicket(t.id, t.assignedAgentName ?? 'Sebastien', 'CLOSED')}
                      className="rounded-lg bg-white/10 px-2.5 py-1 text-[10px] font-bold text-white/80 cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
          {supportAssignments.length > 0 && (
            <p className="text-[10px] text-[#7c6f8e]">Assignment history entries recorded: {supportAssignments.length}</p>
          )}
        </div>
      )}

      {/* 19. NOTIFICATIONS */}
      {section === 'notifications' && (
        <div className="rounded-xl bg-[#170e26] p-4 text-xs text-[#a89bb8]">
          Persistent notification delivery is backed by `tu_notifications` in Supabase Migration 004.
        </div>
      )}

      {/* 20. PLATFORM CONFIGURATION */}
      {section === 'platform_config' && (
        <div className="space-y-2 text-xs">
          {([
            { key: 'livePaymentsEnabled', label: 'Live Payments Enabled' },
            { key: 'livePayoutsEnabled', label: 'Live Bank Payouts Enabled' },
            { key: 'liveStreamingEnabled', label: 'Live Streaming (LiveKit) Enabled' },
            { key: 'liveAdNetworkEnabled', label: 'Live Ad Network Attribution Enabled' },
          ] as const).map((flag) => {
            const on = Boolean(platformConfig[flag.key]);
            return (
              <div key={flag.key} className="flex items-center justify-between rounded-xl bg-[#170e26] px-3 py-2.5">
                <span className="font-semibold text-white">{flag.label}</span>
                <button
                  type="button"
                  disabled={!canAssignRoles || !onUpdatePlatformConfig}
                  onClick={() => onUpdatePlatformConfig?.({ [flag.key]: !on })}
                  className={`rounded-full px-3 py-1 text-[10px] font-bold disabled:opacity-50 cursor-pointer ${
                    on ? 'bg-[#10d981]/25 text-[#6ee7b7]' : 'bg-white/10 text-[#a89bb8]'
                  }`}
                >
                  {on ? 'ENABLED' : 'LOCKED OFF'}
                </button>
              </div>
            );
          })}
          <p className="text-[10px] text-[#fde68a]">
            Only enable live gates after real provider API keys and verified webhooks are deployed in Supabase project zrrswraouvjceoacrkhw.
          </p>
        </div>
      )}

      {/* 21. SECURITY & 24. AUDIT LOGS */}
      {(section === 'security' || section === 'audit_logs') && showAdminFinance && (
        <div className="space-y-3">
          {section === 'security' && (
            <div className="rounded-2xl border border-[#ec008c]/30 bg-[#170e26] p-3 text-[11px] space-y-1.5">
              <p className="font-bold text-white">Official Owner &amp; RBAC Protections</p>
              <p className="text-[#c4b5d8]">
                Official Owner Email: <span className="font-mono text-white">{ADMIN_EMAIL}</span>
              </p>
              <p className="text-[#a89bb8]">
                • SUPER_ADMIN is assigned ONLY via one-time server bootstrap (never by email match alone).<br />
                • Sensitive admin actions require MFA (<span className="font-mono">aal2</span>) verification.<br />
                • Audit logs are append-only and protected by a PostgreSQL immutability trigger.
              </p>
            </div>
          )}
          <p className="text-[10px] font-bold uppercase tracking-wider text-[#a89bb8]">
            Immutable Audit Log ({auditLogs.length})
          </p>
          {auditLogs.length === 0 ? (
            <p className="rounded-xl bg-[#170e26] p-4 text-center text-xs text-[#a89bb8]">No security events logged yet.</p>
          ) : (
            <div className="max-h-56 space-y-1.5 overflow-y-auto no-scrollbar">
              {auditLogs.slice(0, 40).map((log) => (
                <div key={log.id} className="rounded-xl border border-white/8 bg-black/50 px-3 py-2 text-[10px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-white/95">{log.action}</span>
                    <span className={`font-bold ${log.outcome === 'ALLOWED' ? 'text-[#10d981]' : 'text-[#f43f5e]'}`}>{log.outcome}</span>
                  </div>
                  <p className="mt-0.5 text-[#d8c8eb]">{log.note}</p>
                  <p className="mt-0.5 text-[#7c6f8e]">{log.actorHash} ({ROLE_LABELS[log.actorRole]}) • {formatLocalDateTime(log.createdAt)}</p>
                </div>
              ))}
            </div>
          )}
          <div className="border-t border-white/10 pt-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#a89bb8]">
              24-Hour Story Cleanup Log ({storyCleanupLogs.length})
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
