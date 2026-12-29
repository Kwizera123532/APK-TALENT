import { Building2, ShieldAlert, Wallet } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  COUNTRY_PROVIDER_MATRIX,
  PLATFORM_SERVICE_FEE_RATE,
  formatMoneyCents,
} from '../../utils/monetizationLayers';
import type { BankPayoutRequest } from '../../utils/monetizationUtils';
import type { VideoGiftRecord } from '../../types/talent';
import { AdminPanel, AdminStatCard, AdminStatusText } from './AdminShared';

interface AdminFinanceConsoleProps {
  videoGifts: VideoGiftRecord[];
  bankWithdrawals: BankPayoutRequest[];
}

export function AdminFinanceConsole({
  videoGifts,
  bankWithdrawals,
}: AdminFinanceConsoleProps) {
  const [countryFilter, setCountryFilter] = useState<string>('ALL');

  const totals = useMemo(() => {
    const completedGifts = videoGifts.filter((g) => g.status === 'COMPLETED');
    const refundedGifts = videoGifts.filter(
      (g) => g.status === 'REFUNDED' || g.status === 'DISPUTED' || g.status === 'REVERSED',
    );
    const grossCents = completedGifts.reduce((sum, g) => sum + Math.round(g.grossCents || 0), 0);
    const platformFeeCents = completedGifts.reduce((sum, g) => sum + Math.round(g.platformFeeCents || 0), 0);
    const providerFeeCents = completedGifts.reduce((sum, g) => sum + Math.round(g.providerFeeCents || 0), 0);
    const creatorNetCents = completedGifts.reduce((sum, g) => sum + Math.round(g.creatorNetCents || 0), 0);
    return {
      grossCents,
      platformFeeCents,
      providerFeeCents,
      creatorNetCents,
      disputeCount: refundedGifts.length,
    };
  }, [videoGifts]);

  const filteredRules = useMemo(() => {
    if (countryFilter === 'ALL') return COUNTRY_PROVIDER_MATRIX;
    return COUNTRY_PROVIDER_MATRIX.filter((r) => r.countryCode === countryFilter);
  }, [countryFilter]);

  const countries = useMemo(
    () => Array.from(new Set(COUNTRY_PROVIDER_MATRIX.map((r) => r.countryCode))).sort(),
    [],
  );

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2.5 rounded-lg border border-[#ffb800]/35 bg-[#180e26] px-4 py-3 text-xs text-[#ffb800]">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
        <p className="leading-relaxed">
          <span className="font-semibold text-white">Safe Mode Active:</span> Live financial transactions and payouts remain disabled
          (<code className="text-[11px]">TU_LIVE_PAYMENTS_ENABLED=false</code>,{' '}
          <code className="text-[11px]">TU_LIVE_PAYOUTS_ENABLED=false</code>). Platform service fee:{' '}
          {(PLATFORM_SERVICE_FEE_RATE * 100).toFixed(0)}% separated from provider fees.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <AdminStatCard
          label="Gross Gift Revenue"
          value={formatMoneyCents(totals.grossCents, 'USD')}
        />
        <AdminStatCard
          label="Platform Fees (15%)"
          value={formatMoneyCents(totals.platformFeeCents, 'USD')}
        />
        <AdminStatCard
          label="Provider Fees"
          value={formatMoneyCents(totals.providerFeeCents, 'USD')}
        />
        <AdminStatCard
          label="Creator Net Earnings"
          value={formatMoneyCents(totals.creatorNetCents, 'USD')}
          accent={totals.disputeCount > 0 ? 'pink' : 'default'}
        />
      </div>

      <AdminPanel
        title="Country / Provider Payout Compatibility Matrix"
        description="Read-only preview of payout adapters. Crypto / Binance Pay remains disabled pending legal & compliance review."
        padded={false}
        action={
          <select
            aria-label="Filter payout providers by country"
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value)}
            className="rounded-md border border-[#a855f7]/25 bg-[#180e26] px-2.5 py-1.5 text-xs text-white outline-none"
          >
            <option value="ALL">All Countries</option>
            {countries.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#a855f7]/20 bg-[#180e26] text-[11px] font-semibold text-[#a89bb8]">
                <th className="px-4 py-2.5">Country</th>
                <th className="px-4 py-2.5">Provider</th>
                <th className="px-4 py-2.5">Currency</th>
                <th className="px-4 py-2.5">Min Payout</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#a855f7]/18">
              {filteredRules.map((rule) => (
                <tr key={`${rule.countryCode}-${rule.providerKey}-${rule.currency}`} className="hover:bg-[#180e26]/70">
                  <td className="whitespace-nowrap px-4 py-2.5 font-medium text-white">
                    {rule.countryName} ({rule.countryCode})
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-white">{rule.displayName}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-[#a89bb8] tabular-nums">{rule.currency}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-[#a89bb8] tabular-nums">
                    {formatMoneyCents(rule.minPayoutCents, rule.currency)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5">
                    <AdminStatusText
                      label={
                        rule.providerKey === 'crypto_binance_pay'
                          ? 'DISABLED'
                          : rule.enabled && rule.legalEntityApproved
                            ? 'ENABLED'
                            : 'KYB REQUIRED'
                      }
                      tone={rule.providerKey === 'crypto_binance_pay' ? 'danger' : rule.enabled ? 'verified' : 'neutral'}
                    />
                  </td>
                  <td className="max-w-[260px] truncate px-4 py-2.5 text-[#a89bb8]">{rule.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </AdminPanel>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div className="rounded-lg border border-[#a855f7]/20 bg-[#180e26] p-4 flex items-center gap-3">
          <Building2 className="h-5 w-5 text-[#a855f7] shrink-0" />
          <div>
            <p className="text-xs font-semibold text-white">Pending Withdrawal Requests</p>
            <p className="text-[11px] text-[#a89bb8] tabular-nums">
              {bankWithdrawals.length} recorded • Reconciliation strictly server-controlled
            </p>
          </div>
        </div>
        <div className="rounded-lg border border-[#a855f7]/20 bg-[#180e26] p-4 flex items-center gap-3">
          <Wallet className="h-5 w-5 text-[#2da8ff] shrink-0" />
          <div>
            <p className="text-xs font-semibold text-white">Refunds &amp; Disputes</p>
            <p className="text-[11px] text-[#a89bb8] tabular-nums">
              {totals.disputeCount} reversed or disputed gifts • Zero fake balances
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
