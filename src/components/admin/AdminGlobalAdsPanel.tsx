import { ShieldAlert, SlidersHorizontal, Tv } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  AD_PROVIDER_SDK_MATRIX,
  DEFAULT_GLOBAL_AD_CONFIG,
  type GlobalAdConfig,
} from '../../utils/globalAdsEngine';
import { AdminPanel, AdminStatCard, AdminStatusText } from './AdminShared';

export function AdminGlobalAdsPanel() {
  const [config, setConfig] = useState<GlobalAdConfig>(DEFAULT_GLOBAL_AD_CONFIG);
  const [source, setSource] = useState<string>('loading');

  useEffect(() => {
    let active = true;
    void fetch('/api/ads/config', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { source?: string; config?: Partial<GlobalAdConfig> } | null) => {
        if (!active || !data) return;
        setSource(data.source ?? 'defaults');
        if (data.config) {
          setConfig({
            ...DEFAULT_GLOBAL_AD_CONFIG,
            ...data.config,
            requireProviderAttribution: true,
          });
        }
      })
      .catch(() => {
        if (active) setSource('defaults');
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2.5 rounded-lg border border-[#ffb800]/35 bg-[#180e26] px-4 py-3 text-xs text-[#ffb800]">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
        <p className="leading-relaxed">
          <span className="font-semibold text-white">Global Ads Decoupled from Monetization:</span>{' '}
          Slot eligibility is active for all viewers (<code className="text-[11px]">global_ads_enabled={String(config.globalAdsEnabled)}</code>).
          Live ad network revenue remains strictly <code className="text-[11px]">$0.00</code> until provider approval and SDK integration complete
          (<code className="text-[11px]">live_ad_network_enabled={String(config.liveAdNetworkEnabled)}</code>).
        </p>
      </div>

      {/* Strictly Separated Revenue & Slot KPIs */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <AdminStatCard
          label="Platform-Retained Ad Rev"
          value="$0.00"
          meta="Separate platform ledger"
        />
        <AdminStatCard
          label="50/50 Creator Ad Share"
          value="$0.00"
          meta="Requires verified attribution + enrollment"
        />
        <AdminStatCard
          label="Ad Insertion Interval"
          value={`${config.adIntervalMin}–${config.adIntervalMax}`}
          meta="Organic videos between slots"
          accent="cyan"
        />
        <AdminStatCard
          label="Session Cap / Cooldown"
          value={`${config.maxAdsPerSession} / ${config.minRepeatCooldownSlots}`}
          meta="Max per session / repeat gap"
        />
      </div>

      <AdminPanel
        title="Global In-Feed Ad Configuration"
        description={`Controlled server-side via Super Admin MFA (source: ${source}). Non-enrolled creators receive $0.00 creator ad credits.`}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
          <div className="rounded-md border border-[#a855f7]/20 bg-[#180e26] p-3">
            <div className="flex items-center gap-1.5 text-[#a89bb8]">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Global Slot Serving</span>
            </div>
            <p className="mt-1.5 font-semibold text-white">
              {config.globalAdsEnabled ? 'Enabled (No Monetization Gate)' : 'Paused'}
            </p>
          </div>
          <div className="rounded-md border border-[#a855f7]/20 bg-[#180e26] p-3">
            <div className="flex items-center gap-1.5 text-[#a89bb8]">
              <Tv className="h-3.5 w-3.5" />
              <span>Consent Enforcement</span>
            </div>
            <p className="mt-1.5 font-semibold text-white">
              {config.requireContextualOnlyWithoutConsent
                ? 'Contextual-Only Without Consent'
                : 'Consent Required'}
            </p>
          </div>
          <div className="rounded-md border border-[#a855f7]/20 bg-[#180e26] p-3">
            <div className="text-[#a89bb8]">Attribution Gate (50/50 Target)</div>
            <p className="mt-1.5 font-semibold text-white">
              Verified Provider Attribution Only (Never Adjacency)
            </p>
          </div>
        </div>
      </AdminPanel>

      <AdminPanel
        title="Ad Provider & SDK Integration Matrix (Actual Repo Status)"
        description="This repository is currently a React + Vite PWA (no native Android Gradle directory). Zero external ad SDKs are integrated yet."
        padded={false}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#a855f7]/20 bg-[#180e26] text-[11px] font-semibold text-[#a89bb8]">
                <th className="px-4 py-2.5">Provider</th>
                <th className="px-4 py-2.5">PWA Ready</th>
                <th className="px-4 py-2.5">Native Android Bridge</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Approvals Required</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#a855f7]/18">
              {AD_PROVIDER_SDK_MATRIX.map((p) => (
                <tr key={p.key} className="hover:bg-[#180e26]/70">
                  <td className="px-4 py-2.5 font-medium text-white">
                    <div>{p.name}</div>
                    <div className="text-[10px] text-[#a89bb8]">{p.sdkReference}</div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-[#a89bb8]">
                    {p.pwaSupported ? 'Yes' : 'No'}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-[#a89bb8]">
                    {p.nativeAndroidRequired ? 'Required' : 'Not required'}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5">
                    <AdminStatusText label="NOT INTEGRATED" tone="neutral" />
                  </td>
                  <td className="max-w-[260px] px-4 py-2.5 text-[#a89bb8]">{p.approvalRequired}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </AdminPanel>
    </div>
  );
}
