import {
  Building2,
  CheckCircle2,
  Coins,
  CreditCard,
  Lock,
  ShieldCheck,
  Smartphone,
  Wallet,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  PLATFORM_SERVICE_FEE_RATE,
  SUPPORTED_COUNTRIES,
  TU_COINS_POLICY,
  evaluateAllProgramEligibilities,
  fetchPayoutProvidersByCountry,
  fetchUnifiedMonetizationSummary,
  formatMoneyCents,
  getProvidersForCountry,
  type CountryProviderRule,
  type MonetizationProgramCode,
  type UnifiedMonetizationSummary,
} from '../utils/monetizationLayers';
import { DEFAULT_COIN_PACKS, createPayPalCoinOrder } from '../utils/paypalClient';

type HubTab = 'coins' | 'earnings' | 'programs' | 'payouts';

interface CreatorMonetizationHubProps {
  followersCount: number;
  qualifiedViews3Mo: number;
  identityVerified: boolean;
  isAdult18Plus: boolean;
  suspended?: boolean;
  accessToken?: string | null;
  onToast?: (msg: string) => void;
}

export function CreatorMonetizationHub({
  followersCount,
  qualifiedViews3Mo,
  identityVerified,
  isAdult18Plus,
  suspended = false,
  accessToken = null,
  onToast,
}: CreatorMonetizationHubProps) {
  const [tab, setTab] = useState<HubTab>('programs');
  const [country, setCountry] = useState<string>('KE');
  const [summary, setSummary] = useState<UnifiedMonetizationSummary | null>(null);
  const [providers, setProviders] = useState<CountryProviderRule[]>(() =>
    getProvidersForCountry('KE', false),
  );
  const [providerSource, setProviderSource] = useState<string>('defaults_disabled');
  const [busyPackId, setBusyPackId] = useState<string | null>(null);
  const [busyProgram, setBusyProgram] = useState<MonetizationProgramCode | null>(null);

  useEffect(() => {
    let active = true;
    void fetchUnifiedMonetizationSummary(accessToken).then((res) => {
      if (active) setSummary(res);
    });
    return () => {
      active = false;
    };
  }, [accessToken]);

  useEffect(() => {
    let active = true;
    void fetchPayoutProvidersByCountry(country).then((res) => {
      if (active) {
        setProviders(res.items);
        setProviderSource(res.source);
      }
    });
    return () => {
      active = false;
    };
  }, [country]);

  const hasVerifiedPayoutAccount = useMemo(() => {
    const accounts = summary?.layers.payoutAccounts ?? [];
    return accounts.some((a) => a.verification_status === 'VERIFIED');
  }, [summary]);

  const programs = useMemo(
    () =>
      evaluateAllProgramEligibilities({
        followersCount,
        qualifiedViews3Mo,
        identityVerified,
        isAdult18Plus,
        hasVerifiedPayoutAccount,
        suspended,
      }),
    [followersCount, qualifiedViews3Mo, identityVerified, isAdult18Plus, hasVerifiedPayoutAccount, suspended],
  );

  const handleBuyPack = async (packId: string) => {
    setBusyPackId(packId);
    const result = await createPayPalCoinOrder(packId, {
      accessToken,
      billingChannel: 'web',
    });
    setBusyPackId(null);
    if (!result.ok) {
      onToast?.(result.error);
      return;
    }
    onToast?.(`Order ${result.orderId} created (${result.env}).`);
  };

  const handleJoinProgram = async (code: MonetizationProgramCode) => {
    setBusyProgram(code);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
      const res = await fetch('/api/monetization/programs/join', {
        method: 'POST',
        headers,
        body: JSON.stringify({ programCode: code }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      onToast?.(
        data.error ?? `Unable to enroll in ${code} until Migration 008 is applied.`,
      );
    } catch {
      onToast?.('Could not reach the enrollment server.');
    } finally {
      setBusyProgram(null);
    }
  };

  const coins = summary?.layers.coins;
  const earnings = summary?.layers.earnings;
  const livePayments = Boolean(summary?.livePaymentsEnabled);
  const livePayouts = Boolean(summary?.livePayoutsEnabled);

  return (
    <section
      aria-label="Global creator monetization architecture"
      className="rounded-lg border border-[#a855f7]/25 bg-[#0e0717] p-4 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#a855f7]/20 pb-3">
        <div>
          <h3 className="text-sm font-semibold text-white">
            Creator Monetization &amp; Unified Payments
          </h3>
          <p className="text-[11px] text-[#a89bb8]">
            Four separated financial layers. Server-authoritative ledgers — zero local balance trust.
          </p>
        </div>
        <span className="rounded border border-[#ffb800]/40 bg-[#180e26] px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-[#ffb800]">
          {livePayments || livePayouts ? 'Partial Live' : 'Payments Paused (Safe Mode)'}
        </span>
      </div>

      {/* 4-Layer Sub-Navigation */}
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4" role="tablist" aria-label="Monetization layers">
        {(
          [
            { id: 'coins', label: 'TU Coins', icon: Coins },
            { id: 'earnings', label: 'Earnings', icon: Wallet },
            { id: 'programs', label: 'Programs', icon: CheckCircle2 },
            { id: 'payouts', label: 'Payouts', icon: Building2 },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`flex items-center justify-center gap-1.5 rounded-md border px-2.5 py-2 text-xs font-medium cursor-pointer transition-colors ${
                active
                  ? 'border-[#ec008c] bg-[#180e26] text-white'
                  : 'border-[#a855f7]/20 bg-[#0e0717] text-[#a89bb8] hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* LAYER 1: TU Coins */}
      {tab === 'coins' && (
        <div className="space-y-3">
          <div className="rounded-md border border-[#a855f7]/20 bg-[#180e26] p-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-medium text-[#a89bb8]">Virtual TU Coin Balance</p>
                <p className="text-2xl font-semibold text-white tabular-nums">
                  {(coins?.balance ?? 0).toLocaleString()} <span className="text-xs font-normal text-[#a89bb8]">TU Coins</span>
                </p>
              </div>
              <Coins className="h-6 w-6 text-[#a855f7]" />
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-[#a89bb8]">
              TU Coins are virtual in-app currency. Non-withdrawable ({TU_COINS_POLICY.withdrawable ? 'yes' : 'no'}),
              non-transferable ({TU_COINS_POLICY.transferableToOtherUsers ? 'yes' : 'no'}), and not convertible to crypto.
              Google Play builds require Google Play Billing.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {DEFAULT_COIN_PACKS.map((pack) => (
              <div
                key={pack.id}
                className="flex items-center justify-between gap-2 rounded-md border border-[#a855f7]/20 bg-[#180e26] px-3 py-2.5"
              >
                <div>
                  <p className="text-xs font-semibold text-white">{pack.label}</p>
                  <p className="text-[11px] text-[#a89bb8] tabular-nums">
                    {pack.coins.toLocaleString()}
                    {pack.bonusCoins > 0 ? ` + ${pack.bonusCoins} bonus` : ''} coins
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!livePayments || busyPackId === pack.id}
                  onClick={() => void handleBuyPack(pack.id)}
                  className="rounded-md border border-[#a855f7]/30 bg-[#0e0717] px-3 py-1.5 text-xs font-semibold text-white tabular-nums disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer hover:border-[#ec008c]"
                >
                  {busyPackId === pack.id ? 'Checking...' : `$${pack.priceUsd.toFixed(2)}`}
                </button>
              </div>
            ))}
          </div>
          {!livePayments && (
            <p className="text-[11px] text-[#ffb800]">
              Coin checkout is paused until PayPal credentials, webhook ID, and TU_LIVE_PAYMENTS_ENABLED=true are configured server-side.
            </p>
          )}
        </div>
      )}

      {/* LAYER 2: Creator Earnings */}
      {tab === 'earnings' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-md border border-[#a855f7]/20 bg-[#180e26] p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#a89bb8]">Pending (Locked)</p>
              <p className="mt-1 text-lg font-semibold text-[#ffb800] tabular-nums">
                {formatMoneyCents(earnings?.pendingCents ?? 0, earnings?.currency ?? 'USD')}
              </p>
              <p className="text-[10px] text-[#a89bb8]">Cannot be withdrawn yet</p>
            </div>
            <div className="rounded-md border border-[#a855f7]/20 bg-[#180e26] p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#a89bb8]">Available Earnings</p>
              <p className="mt-1 text-lg font-semibold text-[#10d981] tabular-nums">
                {formatMoneyCents(earnings?.availableCents ?? 0, earnings?.currency ?? 'USD')}
              </p>
              <p className="text-[10px] text-[#a89bb8]">Eligible for verified payout</p>
            </div>
            <div className="rounded-md border border-[#a855f7]/20 bg-[#180e26] p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#a89bb8]">Platform Service Fee (15%)</p>
              <p className="mt-1 text-base font-semibold text-white tabular-nums">
                {formatMoneyCents(earnings?.lifetimePlatformFeeCents ?? 0, earnings?.currency ?? 'USD')}
              </p>
              <p className="text-[10px] text-[#a89bb8]">
                Rate: {(PLATFORM_SERVICE_FEE_RATE * 100).toFixed(0)}% disclosed separately
              </p>
            </div>
            <div className="rounded-md border border-[#a855f7]/20 bg-[#180e26] p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#a89bb8]">Provider Fees</p>
              <p className="mt-1 text-base font-semibold text-white tabular-nums">
                {formatMoneyCents(earnings?.lifetimeProviderFeeCents ?? 0, earnings?.currency ?? 'USD')}
              </p>
              <p className="text-[10px] text-[#a89bb8]">Separate payment-rail fees</p>
            </div>
          </div>
          <div className="flex items-center justify-between rounded-md border border-[#a855f7]/20 bg-[#180e26] px-3 py-2 text-[11px] text-[#a89bb8]">
            <span>Ledger source: {summary?.source === 'supabase' ? 'Supabase authoritative' : 'Migration 008 pending / $0.00'}</span>
            <span className="font-semibold text-white tabular-nums">
              Gross: {formatMoneyCents(earnings?.lifetimeGrossCents ?? 0, earnings?.currency ?? 'USD')}
            </span>
          </div>
        </div>
      )}

      {/* LAYER 3: Independent Monetization Programs */}
      {tab === 'programs' && (
        <div className="space-y-2.5">
          {programs.map((prog) => {
            const enrollment = summary?.layers.enrollments.find((e) => e.program_code === prog.code);
            const isActive = enrollment?.status === 'ACTIVE';
            return (
              <div
                key={prog.code}
                className="rounded-md border border-[#a855f7]/20 bg-[#180e26] p-3 space-y-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="text-xs font-semibold text-white">{prog.title}</h4>
                    <p className="text-[11px] text-[#a89bb8]">{prog.summary}</p>
                  </div>
                  <span
                    className={`shrink-0 rounded border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                      isActive
                        ? 'border-[#10d981]/40 text-[#10d981]'
                        : prog.eligible
                          ? 'border-[#2da8ff]/40 text-[#2da8ff]'
                          : 'border-[#a855f7]/30 text-[#a89bb8]'
                    }`}
                  >
                    {isActive ? 'Active' : prog.eligible ? 'Eligible' : 'Locked'}
                  </span>
                </div>

                <ul className="space-y-1">
                  {prog.requirements.map((req) => (
                    <li key={req.label} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="flex items-center gap-1.5 text-[#a89bb8]">
                        {req.met ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#10d981]" />
                        ) : (
                          <Lock className="h-3.5 w-3.5 shrink-0 text-[#a89bb8]" />
                        )}
                        {req.label}
                      </span>
                      <span className={`tabular-nums font-medium ${req.met ? 'text-[#10d981]' : 'text-white'}`}>
                        {req.current} / {req.target}
                      </span>
                    </li>
                  ))}
                </ul>

                {/* Show Join Monetization button ONLY when that program's own requirements are met */}
                {prog.showJoinButton && !isActive && (
                  <button
                    type="button"
                    disabled={busyProgram === prog.code}
                    onClick={() => void handleJoinProgram(prog.code)}
                    className="w-full rounded-md bg-[#ec008c] px-3 py-2 text-xs font-semibold text-white cursor-pointer hover:brightness-110 disabled:opacity-60"
                  >
                    {busyProgram === prog.code ? 'Checking server...' : `Join ${prog.title} ($0 fee)`}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* LAYER 4: Country-First Payout Settings */}
      {tab === 'payouts' && (
        <div className="space-y-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="tu-payout-country" className="text-[11px] font-semibold text-white">
              Select Payout Country
            </label>
            <select
              id="tu-payout-country"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="rounded-md border border-[#a855f7]/30 bg-[#180e26] px-3 py-2 text-xs text-white outline-none focus:border-[#ec008c]"
            >
              {SUPPORTED_COUNTRIES.map((c) => (
                <option key={c.code} value={c.code} className="bg-[#0e0717] text-white">
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            {providers.length === 0 ? (
              <p className="rounded-md border border-[#a855f7]/20 bg-[#180e26] p-3 text-xs text-[#a89bb8]">
                No payout adapters are approved for this country yet.
              </p>
            ) : (
              providers.map((rule) => {
                const Icon =
                  rule.providerKey === 'mobile_money'
                    ? Smartphone
                    : rule.providerKey === 'paypal_payouts'
                      ? CreditCard
                      : Building2;
                return (
                  <div
                    key={`${rule.countryCode}-${rule.providerKey}-${rule.currency}`}
                    className="rounded-md border border-[#a855f7]/20 bg-[#180e26] p-3 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Icon className="h-4 w-4 shrink-0 text-[#a855f7]" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white">{rule.displayName}</p>
                          <p className="text-[10px] text-[#a89bb8]">
                            Currency: {rule.currency} • Min: {formatMoneyCents(rule.minPayoutCents, rule.currency)} • Connection fee: $0.00
                          </p>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          rule.enabled && rule.legalEntityApproved && livePayouts
                            ? 'border-[#10d981]/40 text-[#10d981]'
                            : 'border-[#ffb800]/40 text-[#ffb800]'
                        }`}
                      >
                        {rule.enabled && rule.legalEntityApproved && livePayouts ? 'Available' : 'KYB Pending'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#a89bb8]">{rule.providerFeeNote}</p>
                  </div>
                );
              })
            )}
          </div>

          <div className="flex items-start gap-2 rounded-md border border-[#a855f7]/20 bg-[#180e26] p-3 text-[11px] text-[#a89bb8]">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#2da8ff] mt-0.5" />
            <p>
              Provider-hosted KYC only. Never enter card numbers, CVVs, banking passwords, or private keys.
              Crypto / Binance Pay payouts remain disabled pending legal and compliance review.
              Matrix source: {providerSource}.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
