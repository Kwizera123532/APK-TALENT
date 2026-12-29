import { Activity, Globe, ShieldAlert, ShieldCheck } from 'lucide-react';
import {
  MIN_QUALIFIED_WATCH_MS,
  type CountryAdRevenueSummary,
  type PlatformConfiguration,
  type QualifiedViewEvent,
} from '../../utils/monetizationUtils';
import { formatCurrency, formatLocalDateTime } from '../../utils/i18nFormat';
import {
  AdminDistributionChart,
  AdminEmptyState,
  AdminPanel,
  AdminStatCard,
  AdminStatusText,
} from './AdminShared';

export function AdminViewsAndBotPolicy({
  section,
  qualifiedViewEvents,
  countryRows,
  platformConfig,
  qualifiedCount,
  botBlockedCount,
  duplicateCount,
  shortViewCount,
  invalidCount,
}: {
  section: 'qualified_views' | 'ad_revenue' | 'countries';
  qualifiedViewEvents: QualifiedViewEvent[];
  countryRows: CountryAdRevenueSummary[];
  platformConfig: PlatformConfiguration;
  qualifiedCount: number;
  botBlockedCount: number;
  duplicateCount: number;
  shortViewCount: number;
  invalidCount: number;
}) {
  return (
    <div className="space-y-5">
      {/* Real KPI Summary */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <AdminStatCard
          label="Qualified Human Views"
          value={qualifiedCount.toLocaleString()}
          meta="Count toward Partner Program"
          accent="cyan"
        />
        <AdminStatCard
          label="Blocked Bot Views"
          value={botBlockedCount.toLocaleString()}
          meta="Automated / external scraper agents"
          accent={botBlockedCount > 0 ? 'pink' : 'default'}
        />
        <AdminStatCard
          label="Duplicate Daily Views"
          value={duplicateCount.toLocaleString()}
          meta="Same viewer deduplicated per 24h"
        />
        <AdminStatCard
          label="Short Views Rejected"
          value={shortViewCount.toLocaleString()}
          meta={`Under ${MIN_QUALIFIED_WATCH_MS / 1000}s watch duration`}
        />
      </div>

      {!platformConfig.liveAdNetworkEnabled && (
        <div className="flex items-start gap-2.5 rounded-lg border border-[#a855f7]/28 bg-[#0e0717] px-4 py-3 text-xs text-[#ffffff]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#f43f5e]" strokeWidth={1.75} />
          <div>
            <p className="font-semibold">Ad network provider is not connected</p>
            <p className="mt-0.5 text-[#a89bb8]">
              Estimated and finalized ad revenue remain strictly $0.00 until verified server-side ad telemetry is enabled.
            </p>
          </div>
        </div>
      )}

      {/* Bot & External Traffic Protection Policy */}
      <AdminPanel
        title="Bot & External View Protection Policy"
        description="Enforced rules ensuring only real human viewers watching inside Talent Unbound count as qualified metrics."
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {[
            {
              title: 'Real Human Watch Threshold',
              rule: `Minimum ${(MIN_QUALIFIED_WATCH_MS / 1000).toFixed(0)} seconds of active playback`,
              detail:
                'Views shorter than the threshold are flagged as INVALID_SHORT (fraud score 20) and excluded from Partner eligibility and ad attribution.',
            },
            {
              title: 'External & Bot User-Agent Guard',
              rule: 'Automated scrapers & off-studio bots blocked',
              detail:
                'Requests flagged as bot user-agents or non-human headless clients are classified as INVALID_BOT (fraud score 95) and never increment qualified views.',
            },
            {
              title: 'Daily Viewer Deduplication',
              rule: '1 qualified view per viewer per video per day',
              detail:
                'Repeated refreshes or replay loops from the same hashed viewer ID are marked INVALID_DUPLICATE (fraud score 55).',
            },
            {
              title: 'Metrics Integrity Lock',
              rule: 'Zero manual inflation of views, likes, comments, or followers',
              detail:
                'Admin Studio displays verified recorded statistics only. Artificial engagement cannot be injected from the console, protecting creators and advertisers.',
            },
          ].map((policy) => (
            <div
              key={policy.title}
              className="rounded-lg border border-[#a855f7]/20 bg-[#180e26]/70 p-4"
            >
              <div className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#ffffff]" strokeWidth={1.75} />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#ffffff]">{policy.title}</p>
                  <p className="mt-0.5 text-[11px] font-medium text-[#f43f5e]">{policy.rule}</p>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-[#a89bb8]">
                    {policy.detail}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </AdminPanel>

      {/* Classification Breakdown */}
      <AdminPanel
        title="Recorded View Classification Breakdown"
        description={`Total invalid or filtered events: ${invalidCount.toLocaleString()}`}
      >
        <AdminDistributionChart
          items={[
            { label: 'Qualified', value: qualifiedCount, color: '#2da8ff' },
            { label: 'Invalid Bot', value: botBlockedCount, color: '#ec008c' },
            { label: 'Duplicate (24h)', value: duplicateCount, color: '#a855f7' },
            { label: 'Short Watch (<5s)', value: shortViewCount, color: '#a89bb8' },
          ]}
          emptyLabel="No view classification events recorded yet."
        />
      </AdminPanel>

      {/* Country Breakdown Table */}
      <AdminPanel
        title={section === 'countries' ? 'Country Performance & Revenue' : 'Country-Level Attribution'}
        description="Aggregated strictly from recorded qualified view events."
        padded={false}
      >
        {countryRows.length === 0 ? (
          <AdminEmptyState
            icon={<Globe className="h-5 w-5" strokeWidth={1.75} />}
            title="No country-level telemetry yet"
            description="Geographic breakdowns and verified ad revenue appear once real viewers watch videos on the platform."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#a855f7]/20 bg-[#180e26] text-[11px] font-semibold text-[#a89bb8]">
                  <th className="px-4 py-2.5">Country</th>
                  <th className="px-4 py-2.5 text-right">Qualified Views</th>
                  <th className="px-4 py-2.5 text-right">Invalid / Bot</th>
                  <th className="px-4 py-2.5 text-right">Estimated Revenue</th>
                  <th className="px-4 py-2.5 text-right">Finalized Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#a855f7]/18">
                {countryRows.map((c) => (
                  <tr key={c.countryCode} className="hover:bg-[#180e26]/70">
                    <td className="px-4 py-2.5 font-semibold text-[#ffffff]">{c.countryCode}</td>
                    <td className="px-4 py-2.5 text-right font-medium text-[#ffffff] tabular-nums">
                      {c.qualifiedViews.toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 text-right text-[#a89bb8] tabular-nums">
                      {c.invalidViews.toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 text-right text-[#a89bb8] tabular-nums">
                      {formatCurrency(c.estimatedRevenueUsd)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold text-[#ffffff] tabular-nums">
                      {formatCurrency(c.finalizedRevenueUsd)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AdminPanel>

      {/* Recent View Events */}
      {section === 'qualified_views' && (
        <AdminPanel
          title="Recent View Verification Log"
          description="Latest recorded playback verification decisions and fraud scores."
          padded={false}
        >
          {qualifiedViewEvents.length === 0 ? (
            <AdminEmptyState
              icon={<Activity className="h-5 w-5" strokeWidth={1.75} />}
              title="No view events recorded"
              description="As viewers play videos for real watch durations, their verification decisions appear in this audit table."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#a855f7]/20 bg-[#180e26] text-[11px] font-semibold text-[#a89bb8]">
                    <th className="px-4 py-2.5">Post ID</th>
                    <th className="px-4 py-2.5">Country</th>
                    <th className="px-4 py-2.5">Classification</th>
                    <th className="px-4 py-2.5 text-right">Watch Time</th>
                    <th className="px-4 py-2.5 text-right">Fraud Score</th>
                    <th className="px-4 py-2.5 text-right">Recorded</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#a855f7]/18">
                  {qualifiedViewEvents.slice(0, 25).map((ev) => (
                    <tr key={ev.id} className="hover:bg-[#180e26]/70">
                      <td className="px-4 py-2.5 font-mono text-[11px] text-[#ffffff]">
                        {ev.postId.slice(0, 14)}
                      </td>
                      <td className="px-4 py-2.5 text-[#a89bb8]">{ev.viewerCountry}</td>
                      <td className="px-4 py-2.5">
                        <AdminStatusText
                          label={ev.classification}
                          tone={
                            ev.classification === 'QUALIFIED'
                              ? 'cyan'
                              : ev.classification === 'INVALID_BOT'
                                ? 'danger'
                                : 'neutral'
                          }
                        />
                      </td>
                      <td className="px-4 py-2.5 text-right text-[#ffffff] tabular-nums">
                        {(ev.watchDurationMs / 1000).toFixed(1)}s
                      </td>
                      <td className="px-4 py-2.5 text-right font-medium text-[#ffffff] tabular-nums">
                        {ev.fraudScore}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right text-[#a89bb8] tabular-nums">
                        {formatLocalDateTime(ev.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AdminPanel>
      )}
    </div>
  );
}
