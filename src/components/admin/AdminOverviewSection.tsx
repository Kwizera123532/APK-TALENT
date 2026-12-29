import { ArrowRight, ShieldCheck } from 'lucide-react';
import type { AuditLogEntry } from '../../types/talent';
import { formatLocalDateTime } from '../../utils/i18nFormat';
import { ROLE_LABELS } from '../../utils/securityPolicy';
import {
  AdminDistributionChart,
  AdminEmptyState,
  AdminPanel,
  AdminStatCard,
  AdminStatusText,
} from './AdminShared';

export interface OverviewStats {
  totalUsers: number;
  activeUsers: number;
  suspendedCount: number;
  creatorsCount: number;
  monetizedCount: number;
  totalPosts: number;
  removedPosts: number;
  activeStories: number;
  activeLives: number;
  pendingReports: number;
  pendingPartners: number;
  pendingVerifications: number;
  openAppeals: number;
  openTickets: number;
  pendingBankWithdrawals: number;
  qualifiedCount: number;
  botBlockedCount: number;
  duplicateCount: number;
  shortViewCount: number;
  invalidCount: number;
}

export function AdminOverviewSection({
  stats,
  auditLogs,
  showAdminFinance,
  onNavigate,
}: {
  stats: OverviewStats;
  auditLogs: AuditLogEntry[];
  showAdminFinance: boolean;
  onNavigate: (section: string) => void;
}) {
  const queueItems = [
    {
      id: 'reports',
      label: 'Open moderation reports',
      count: stats.pendingReports,
      visible: true,
    },
    {
      id: 'verifications',
      label: 'Verification badge applications',
      count: stats.pendingVerifications,
      visible: showAdminFinance,
    },
    {
      id: 'partner',
      label: 'Partner Program applications',
      count: stats.pendingPartners,
      visible: showAdminFinance,
    },
    {
      id: 'withdrawals',
      label: 'Pending bank withdrawals',
      count: stats.pendingBankWithdrawals,
      visible: showAdminFinance,
    },
    {
      id: 'appeals',
      label: 'Open appeals',
      count: stats.openAppeals,
      visible: true,
    },
    {
      id: 'human_inbox',
      label: 'Open support tickets',
      count: stats.openTickets,
      visible: true,
    },
  ].filter((q) => q.visible);

  return (
    <div className="space-y-5">
      {/* Compact Primary KPI Row — Real Platform Statistics Only */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <AdminStatCard
          label="Total Users"
          value={stats.totalUsers.toLocaleString()}
          meta={`${stats.activeUsers.toLocaleString()} active · ${stats.suspendedCount.toLocaleString()} suspended`}
          onClick={() => onNavigate('users')}
        />
        <AdminStatCard
          label="Active Creators"
          value={stats.creatorsCount.toLocaleString()}
          meta={`${stats.monetizedCount.toLocaleString()} monetized`}
          accent="cyan"
          onClick={() => onNavigate('creators')}
        />
        <AdminStatCard
          label="Qualified Views"
          value={stats.qualifiedCount.toLocaleString()}
          meta={`${stats.invalidCount.toLocaleString()} invalid filtered`}
          onClick={() => onNavigate(showAdminFinance ? 'qualified_views' : 'content_moderation')}
        />
        <AdminStatCard
          label="Open Reports"
          value={stats.pendingReports.toLocaleString()}
          meta={`${stats.openAppeals.toLocaleString()} appeals · ${stats.openTickets.toLocaleString()} tickets`}
          accent={stats.pendingReports > 0 ? 'pink' : 'default'}
          onClick={() => onNavigate('reports')}
        />
      </div>

      {/* Analytics Charts Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <AdminPanel
          title="View Quality & Bot Filtering"
          description="Real recorded view classifications enforced before Partner qualification."
          action={
            showAdminFinance ? (
              <button
                type="button"
                onClick={() => onNavigate('qualified_views')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#ffffff] hover:text-[#f43f5e] cursor-pointer whitespace-nowrap"
              >
                Policies <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            ) : null
          }
        >
          <AdminDistributionChart
            items={[
              {
                label: 'Qualified Human Views',
                value: stats.qualifiedCount,
                color: '#2da8ff',
                sublabel: 'Watch time ≥ 5s, unique daily viewer, non-bot agent',
              },
              {
                label: 'Blocked Bot Views',
                value: stats.botBlockedCount,
                color: '#ec008c',
                sublabel: 'Automated user-agent or external scraper traffic (fraud score 95)',
              },
              {
                label: 'Duplicate Daily Views',
                value: stats.duplicateCount,
                color: '#a855f7',
                sublabel: 'Repeated view from same viewer/day deduplicated (fraud score 55)',
              },
              {
                label: 'Short / Non-Engaged Views',
                value: stats.shortViewCount,
                color: '#a89bb8',
                sublabel: 'Under 5 seconds watch duration (fraud score 20)',
              },
            ]}
            emptyLabel="No view telemetry events recorded yet. All metrics remain strictly zero until real viewers watch content."
          />
        </AdminPanel>

        <AdminPanel
          title="Platform Content & Activity"
          description="Live distribution across published videos, stories, broadcasts, and moderation."
          action={
            <button
              type="button"
              onClick={() => onNavigate('content_moderation')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#ffffff] hover:text-[#f43f5e] cursor-pointer whitespace-nowrap"
            >
              Moderate <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          }
        >
          <AdminDistributionChart
            items={[
              {
                label: 'Published Posts & Videos',
                value: stats.totalPosts,
                color: '#ffffff',
              },
              {
                label: 'Active 24h Stories',
                value: stats.activeStories,
                color: '#2da8ff',
              },
              {
                label: 'Active LIVE Broadcasts',
                value: stats.activeLives,
                color: '#ec008c',
              },
              {
                label: 'Removed by Moderation',
                value: stats.removedPosts,
                color: '#a89bb8',
              },
            ]}
            emptyLabel="No published content recorded yet."
          />
        </AdminPanel>
      </div>

      {/* Review Queue + Recent Audit Activity */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <div className="lg:col-span-2">
          <AdminPanel
            title="Action Queue"
            description="Items waiting for staff review."
            padded={false}
          >
            <ul className="divide-y divide-[#a855f7]/18">
              {queueItems.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onNavigate(item.id)}
                    className="flex w-full items-center justify-between px-5 py-3 text-left text-xs transition-colors hover:bg-[#180e26]/80 cursor-pointer"
                  >
                    <span className="font-medium text-[#ffffff]">{item.label}</span>
                    <span className="flex items-center gap-2 tabular-nums">
                      <span
                        className={`font-semibold ${
                          item.count > 0 ? 'text-[#f43f5e]' : 'text-[#a89bb8]'
                        }`}
                      >
                        {item.count}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-[#a89bb8]" strokeWidth={1.75} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </AdminPanel>
        </div>

        <div className="lg:col-span-3">
          <AdminPanel
            title="Recent Activity & Audit Trail"
            description="Latest append-only staff and security events."
            padded={false}
            action={
              showAdminFinance ? (
                <button
                  type="button"
                  onClick={() => onNavigate('audit_logs')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#ffffff] hover:text-[#f43f5e] cursor-pointer whitespace-nowrap"
                >
                  View all <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              ) : null
            }
          >
            {auditLogs.length === 0 ? (
              <AdminEmptyState
                icon={<ShieldCheck className="h-5 w-5" strokeWidth={1.75} />}
                title="No recent audit events"
                description="Administrative decisions, moderation actions, and security updates appear here automatically."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#a855f7]/20 bg-[#180e26] text-[11px] font-semibold text-[#a89bb8]">
                      <th className="px-4 py-2.5">Action</th>
                      <th className="px-4 py-2.5">Outcome</th>
                      <th className="px-4 py-2.5">Role</th>
                      <th className="px-4 py-2.5 text-right">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#a855f7]/18">
                    {auditLogs.slice(0, 6).map((log) => (
                      <tr key={log.id} className="hover:bg-[#180e26]/70">
                        <td className="px-4 py-2.5">
                          <p className="font-mono text-[11px] font-medium text-[#ffffff]">
                            {log.action}
                          </p>
                          <p className="max-w-[260px] truncate text-[11px] text-[#a89bb8]">
                            {log.note}
                          </p>
                        </td>
                        <td className="px-4 py-2.5">
                          <AdminStatusText
                            label={log.outcome === 'ALLOWED' ? 'Allowed' : 'Blocked'}
                            tone={log.outcome === 'ALLOWED' ? 'cyan' : 'danger'}
                          />
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-[#a89bb8]">
                          {ROLE_LABELS[log.actorRole]}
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
      </div>
    </div>
  );
}
