import {
  Building2,
  CheckCircle2,
  Clock,
  Coins,
  CreditCard,
  Loader2,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabaseClient } from '../lib/supabaseClient';
import { claimDailyCoinReward } from '../utils/coinActions';
import {
  BANK_PAYOUT_SLA_LABEL,
  computeBankWithdrawalBreakdown,
  type BankPayoutRequest,
  type CoinLedgerEntry,
  type CoinWallet,
  type PlatformConfiguration,
} from '../utils/monetizationUtils';
import {
  GLOBAL_COUNTRY_PROFILES,
  formatCurrency,
  formatLocalDateTime,
  getCountryProfile,
} from '../utils/i18nFormat';
import {
  DEFAULT_COIN_PACKS,
  createPayPalCoinOrder,
  capturePayPalCoinOrder,
  fetchCoinPacks,
  type BackendIntegrationStatus,
  type CoinPack,
} from '../utils/paypalClient';

interface CoinBankWalletPanelProps {
  myUserId: string;
  coinWallet: CoinWallet | null;
  coinLedger: CoinLedgerEntry[];
  bankWithdrawals: BankPayoutRequest[];
  platformConfig: PlatformConfiguration;
  liveStatus?: BackendIntegrationStatus | null;
  onRequestBankWithdrawal: (params: {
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
  onToast: (msg: string) => void;
}

type RemoteCoinLedgerRow = {
  id: string;
  coinsDelta: number;
  reason: string;
};

export function CoinBankWalletPanel({
  myUserId,
  bankWithdrawals,
  liveStatus = null,
  onRequestBankWithdrawal,
  onToast,
}: CoinBankWalletPanelProps) {
  const [grossAmount, setGrossAmount] = useState('100');
  const [beneficiaryName, setBeneficiaryName] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankCountry, setBankCountry] = useState('US');
  const [accountNumber, setAccountNumber] = useState('');
  const [swiftBic, setSwiftBic] = useState('');

  const [packs, setPacks] = useState<CoinPack[]>([...DEFAULT_COIN_PACKS]);
  const [selectedPackId, setSelectedPackId] = useState<string>('pack_500');
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [showStatusDetails, setShowStatusDetails] = useState(false);
  const [remoteCoinBalance, setRemoteCoinBalance] = useState(0);
  const [adRewardBalance, setAdRewardBalance] = useState(0);
  const [creatorAvailableCents, setCreatorAvailableCents] = useState(0);
  const [creatorGiftEarningsCents, setCreatorGiftEarningsCents] = useState(0);
  const [remoteCoinLedger, setRemoteCoinLedger] = useState<RemoteCoinLedgerRow[]>([]);
  const [walletLoading, setWalletLoading] = useState(true);
  const [dailyRewardBusy, setDailyRewardBusy] = useState(false);
  const [dailyRewardNotice, setDailyRewardNotice] = useState<string | null>(null);
  const onToastRef = useRef(onToast);
  useEffect(() => { onToastRef.current = onToast; }, [onToast]);

  const loadRemoteWallet = useCallback(async () => {
    if (!myUserId) {
      setRemoteCoinBalance(0);
      setAdRewardBalance(0);
      setRemoteCoinLedger([]);
      setCreatorAvailableCents(0);
      setCreatorGiftEarningsCents(0);
      setWalletLoading(false);
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      setRemoteCoinBalance(0);
      setAdRewardBalance(0);
      setRemoteCoinLedger([]);
      setCreatorAvailableCents(0);
      setCreatorGiftEarningsCents(0);
      setWalletLoading(false);
      return;
    }
    try {
      const { data: sessionData } = await client.auth.getSession();
      if (sessionData.session?.user.id !== myUserId) {
        setRemoteCoinBalance(0);
        setAdRewardBalance(0);
        setRemoteCoinLedger([]);
        setCreatorAvailableCents(0);
        setCreatorGiftEarningsCents(0);
        setWalletLoading(false);
        return;
      }
      const [walletResult, adRewardResult, ledgerResult, earningsResult] = await Promise.all([
        client.from('tu_coin_wallets').select('balance_coins').eq('user_id', myUserId).maybeSingle(),
        client.from('tu_ad_reward_wallets').select('balance_coins').eq('user_id', myUserId).maybeSingle(),
        client.from('tu_coin_ledger').select('id,coins_delta,reason').eq('user_id', myUserId)
          .order('created_at', { ascending: false }).limit(10),
        client.from('tu_wallet_balances').select('available_cents,total_gifts_received_cents')
          .eq('user_id', myUserId).eq('currency', 'USD').maybeSingle(),
      ]);
      setRemoteCoinBalance(walletResult.error ? 0 : Number(walletResult.data?.balance_coins ?? 0));
      setAdRewardBalance(adRewardResult.error ? 0 : Number(adRewardResult.data?.balance_coins ?? 0));
      setCreatorAvailableCents(earningsResult.error ? 0 : Number(earningsResult.data?.available_cents ?? 0));
      setCreatorGiftEarningsCents(earningsResult.error ? 0 : Number(earningsResult.data?.total_gifts_received_cents ?? 0));
      setRemoteCoinLedger(ledgerResult.error ? [] : (ledgerResult.data ?? []).map((entry) => ({
        id: String(entry.id),
        coinsDelta: Number(entry.coins_delta ?? 0),
        reason: String(entry.reason ?? ''),
      })));
    } catch {
      setRemoteCoinBalance(0);
      setAdRewardBalance(0);
      setRemoteCoinLedger([]);
      setCreatorAvailableCents(0);
      setCreatorGiftEarningsCents(0);
    } finally {
      setWalletLoading(false);
    }
  }, [myUserId]);

  useEffect(() => {
    let active = true;
    fetchCoinPacks().then((loaded) => {
      if (active && loaded.length > 0) setPacks(loaded);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const returnUrl = new URL(window.location.href);
    const orderId = returnUrl.searchParams.get('token');
    if (!orderId) {
      void loadRemoteWallet();
      return;
    }

    // Remove the PayPal token from the address bar immediately; the capture is idempotent server-side.
    returnUrl.searchParams.delete('token');
    returnUrl.searchParams.delete('PayerID');
    window.history.replaceState({}, '', returnUrl.toString());

    let active = true;
    setCheckoutBusy(true);
    void capturePayPalCoinOrder(orderId).then(async (result) => {
      if (!active) return;
      if (!result.ok) {
        setCheckoutError(result.error);
        onToastRef.current(result.error);
        return;
      }
      setCheckoutError(null);
      onToastRef.current(result.duplicate
        ? 'This PayPal payment was already credited to your TU Coin wallet.'
        : `PayPal payment confirmed. ${result.coinsCredited.toLocaleString()} TU Coins were credited.`);
      await loadRemoteWallet();
    }).catch(() => {
      if (active) setCheckoutError('PayPal confirmation could not be completed. Please contact support before paying again.');
    }).finally(() => {
      if (active) setCheckoutBusy(false);
    });
    return () => {
      active = false;
    };
  }, [loadRemoteWallet]);

  // Financial actions are enabled only by the server's verified integration status.
  // Client-side platform settings are display data, never payment authorization.
  const secureWebCheckout = typeof window !== 'undefined' && window.location.protocol === 'https:';
  const paymentsLive = liveStatus?.livePaymentsEnabled === true && secureWebCheckout;
  const payoutsLive = liveStatus?.livePayoutsEnabled === true;

  const countryInfo = getCountryProfile(bankCountry);
  const numericAmount = Math.max(0, Number(grossAmount) || 0);
  const breakdown = computeBankWithdrawalBreakdown(numericAmount, 0);

  const myCoinLedger = remoteCoinLedger;
  const myBankWithdrawals = bankWithdrawals.filter((w) => w.userId === myUserId);
  const selectedPack = packs.find((p) => p.id === selectedPackId) ?? packs[0];

  const handleClaimDailyReward = async () => {
    if (dailyRewardBusy || walletLoading) return;
    setDailyRewardBusy(true);
    setDailyRewardNotice(null);
    try {
      const result = await claimDailyCoinReward();
      if (!result.ok) setDailyRewardNotice(result.error ?? 'Daily reward is unavailable. Please try again.');
      else if (result.duplicate) setDailyRewardNotice('You have already claimed today’s reward. Come back after 00:00 UTC.');
      else setDailyRewardNotice(`+${Number(result.coins_awarded ?? 10).toLocaleString()} Ad Reward Coins added. They cannot be gifted or withdrawn.`);
      await loadRemoteWallet();
    } finally {
      setDailyRewardBusy(false);
    }
  };

  const handleBuyCoins = async () => {
    if (!selectedPack || checkoutBusy) return;
    if (!paymentsLive) {
      setCheckoutError('Live PayPal payments are not enabled yet. No charge has been made.');
      return;
    }
    setCheckoutError(null);
    setCheckoutBusy(true);
    const res = await createPayPalCoinOrder(selectedPack.id);
    setCheckoutBusy(false);

    if (!res.ok) {
      setCheckoutError(res.error);
      onToast(res.error);
      return;
    }

    if (res.approvalUrl) {
      onToast(`Redirecting to PayPal (${res.env}) checkout...`);
      window.location.assign(res.approvalUrl);
    } else {
      setCheckoutError('Order created, but PayPal did not return a checkout approval link.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Live Integration Activation Checklist */}
      {liveStatus && (
        <div className="rounded-2xl border border-[#a855f7]/25 bg-[#12091e] p-3.5 space-y-2">
          <button
            type="button"
            onClick={() => setShowStatusDetails((v) => !v)}
            className="flex w-full items-center justify-between text-left cursor-pointer"
          >
            <span className="text-xs font-bold text-white">
              Live Activation Status
            </span>
            <span className="text-[10px] font-semibold text-[#d8b4fe]">
              {paymentsLive && payoutsLive ? 'All Active' : 'Setup Needed'}
            </span>
          </button>

          {showStatusDetails && (
            <div className="space-y-1.5 border-t border-white/10 pt-2 text-[11px]">
              {[
                {
                  label: 'PayPal & Card Payments',
                  ok: paymentsLive,
                  hint: liveStatus.livePaymentsEnabled && !secureWebCheckout
                    ? 'Use the HTTPS website; Android PayPal return links are not configured yet.'
                    : liveStatus.livePaymentsEnabled
                      ? `Active (${liveStatus.paypalEnv})`
                      : `Needs: ${liveStatus.missingForPayments.join(', ')}`,
                },
                {
                  label: 'Creator Bank Payouts',
                  ok: liveStatus.livePayoutsEnabled,
                  hint: liveStatus.livePayoutsEnabled
                    ? 'Active'
                    : `Needs: ${liveStatus.missingForPayouts.join(', ')}`,
                },
                {
                  label: 'Cloudflare R2 Video Storage',
                  ok: liveStatus.r2Configured,
                  hint: liveStatus.r2Configured
                    ? 'Configured'
                    : 'Set R2_* secrets in Supabase Edge Functions',
                },
                {
                  label: 'Supabase Auth & Database',
                  ok: liveStatus.supabaseConfigured,
                  hint: liveStatus.supabaseConfigured
                    ? `Connected (${liveStatus.supabaseProject})`
                    : 'Set VITE_SUPABASE_ANON_KEY',
                },
                {
                  label: 'LIVE Streaming (LiveKit)',
                  ok: liveStatus.liveStreamingEnabled,
                  hint: liveStatus.liveStreamingEnabled
                    ? 'LiveKit broadcast is active'
                    : liveStatus.liveStreamingProviderConfigured
                      ? 'LiveKit keys exist, but the real publisher workflow is not deployed yet'
                      : 'Needs LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET',
                },
                {
                  label: 'Email Password Recovery (Resend)',
                  ok: liveStatus.emailConfigured === true,
                  hint: liveStatus.emailConfigured ? 'Configured' : 'Needs RESEND_API_KEY in Supabase Edge Function Secrets',
                },
                {
                  label: 'CHAT WITH TU (Gemini)',
                  ok: liveStatus.aiSupportConfigured,
                  hint: liveStatus.aiSupportConfigured ? 'Configured' : 'Needs GEMINI_API_KEY in Supabase Edge Function Secrets',
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-start justify-between gap-2 rounded-lg bg-black/30 px-2.5 py-1.5"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {item.ok ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#10d981]" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 shrink-0 text-[#ffb800]" />
                    )}
                    <span className="truncate font-semibold text-white">
                      {item.label}
                    </span>
                  </div>
                  <span className="shrink-0 max-w-[52%] text-right text-[10px] text-[#a89bb8]">
                    {item.hint}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Coin Wallet Balance + Real Coin Packs */}
      <div className="rounded-2xl tu-card-purple p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Coins className="h-4.5 w-4.5 text-[#fde047]" />
            <h3 className="font-display text-sm font-bold text-white">
              TU Coins (Double-Entry Ledger)
            </h3>
          </div>
          <span className="font-display text-lg font-extrabold text-[#fde047] tabular-nums">
            {walletLoading ? 'Loading…' : remoteCoinBalance.toLocaleString()} coins
          </span>
        </div>

        <div className="flex flex-col gap-2 rounded-xl border border-[#a855f7]/30 bg-black/30 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-bold text-white">Daily login reward</p>
            <p className="text-[10px] text-[#a89bb8]">Claim 10 non-transferable Ad Reward Coins once every UTC day. Not usable for gifts or cash withdrawals.</p>
            {dailyRewardNotice && <p className="mt-1 text-[10px] font-semibold text-[#ffb8df]">{dailyRewardNotice}</p>}
          </div>
          <button type="button" disabled={dailyRewardBusy || walletLoading}
            onClick={() => void handleClaimDailyReward()}
            className="flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-[#ec008c]/50 bg-[#ec008c]/15 px-4 text-xs font-extrabold text-white disabled:opacity-50">
            {dailyRewardBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Coins className="h-4 w-4 text-[#fde047]" />}
            Claim 10 Coins
          </button>
        </div>

        <div className="rounded-xl border border-[#a855f7]/30 bg-[#10091b] p-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold text-white">Creator earnings · USD</p>
              <p className="text-[10px] text-[#a89bb8]">Separate USD earnings from purchased coins and ad rewards</p>
            </div>
            <div className="text-right">
              <p className="font-display text-lg font-extrabold text-[#86efac] tabular-nums">
                {walletLoading ? 'Loading…' : `$${(creatorAvailableCents / 100).toFixed(2)}`}
              </p>
              <p className="text-[10px] text-[#a89bb8]">Available balance</p>
            </div>
          </div>
          <div className="mt-2 flex items-center justify-between border-t border-white/10 pt-2 text-[10px]">
            <span className="text-[#a89bb8]">Lifetime gifts earned</span>
            <span className="font-bold text-white tabular-nums">${(creatorGiftEarningsCents / 100).toFixed(2)}</span>
          </div>
          <p className="mt-2 text-[10px] text-[#a89bb8]">Withdrawals remain subject to payout availability, eligibility, and approval.</p>
        </div>
        <div className="flex items-center justify-between rounded-xl border border-white/10 bg-black/25 px-3 py-2 text-xs">
          <span className="text-[#c4b5d8]">Ad Reward Coins · non-transferable</span>
          <span className="font-bold text-[#fde047] tabular-nums">{walletLoading ? 'Loading…' : adRewardBalance.toLocaleString()}</span>
        </div>

        <p className="text-[11px] text-[#a89bb8]">
          {paymentsLive
            ? 'Select a coin pack to complete verified PayPal / Card checkout.'
            : 'Coin purchases are paused until PayPal credentials, webhook secret, and TU_LIVE_PAYMENTS_ENABLED=true are configured. No test coins are fabricated.'}
        </p>

        {/* Canonical Server-Side Coin Packs */}
        <div className="grid grid-cols-2 gap-2">
          {packs.map((pack) => {
            const selected = pack.id === selectedPackId;
            return (
              <button
                key={pack.id}
                type="button"
                onClick={() => {
                  setSelectedPackId(pack.id);
                  setCheckoutError(null);
                }}
                className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                  selected
                    ? 'border-[#ec008c] bg-[#ec008c]/15'
                    : 'border-white/10 bg-black/35 hover:border-[#a855f7]/50'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-display text-sm font-extrabold text-[#fde047] tabular-nums">
                    {(pack.coins + pack.bonusCoins).toLocaleString()}
                  </span>
                  <span className="text-xs font-bold text-white tabular-nums">
                    ${pack.priceUsd.toFixed(2)}
                  </span>
                </div>
                <p className="mt-0.5 text-[10px] text-[#c4b5d8] truncate">
                  {pack.label}
                  {pack.bonusCoins > 0 ? ` (+${pack.bonusCoins} bonus)` : ''}
                </p>
              </button>
            );
          })}
        </div>

        {checkoutError && (
          <p className="rounded-xl border border-[#f43f5e]/35 bg-[#f43f5e]/15 px-3 py-2 text-[11px] text-[#fecdd3]">
            {checkoutError}
          </p>
        )}

        <button
          type="button"
          disabled={checkoutBusy || !paymentsLive}
          onClick={() => void handleBuyCoins()}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#ec008c] to-[#9333ea] text-xs font-extrabold text-white tu-glow-pink disabled:opacity-60 cursor-pointer"
        >
          {checkoutBusy ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <CreditCard className="h-4 w-4" />
          )}
          <span>
            {checkoutBusy
              ? 'Creating checkout...'
              : selectedPack
                ? `Buy ${(selectedPack.coins + selectedPack.bonusCoins).toLocaleString()} Coins • $${selectedPack.priceUsd.toFixed(2)}`
                : 'Buy TU Coins'}
          </span>
        </button>

        {myCoinLedger.length > 0 && (
          <div className="max-h-36 space-y-1 overflow-y-auto no-scrollbar pt-1">
            {myCoinLedger.slice(0, 10).map((entry) => (
              <div
                key={entry.id}
                className="flex items-center justify-between rounded-lg bg-black/35 px-2.5 py-1.5 text-[10px]"
              >
                <span className="truncate text-white/90">{entry.reason}</span>
                <span
                  className={`font-bold tabular-nums ${
                    entry.coinsDelta > 0 ? 'text-[#10d981]' : 'text-[#fda4af]'
                  }`}
                >
                  {entry.coinsDelta > 0 ? '+' : ''}
                  {entry.coinsDelta}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* International Bank Withdrawal Form */}
      <div className="rounded-2xl border border-[#a855f7]/30 bg-[#12091e] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Building2 className="h-4.5 w-4.5 text-[#ff79c6]" />
            <h3 className="font-display text-sm font-bold text-white">
              International Bank Withdrawal
            </h3>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[9px] font-bold text-[#d8b4fe]">
            <Clock className="h-3 w-3" /> {BANK_PAYOUT_SLA_LABEL}
          </span>
        </div>

        <p
          className={`text-[10px] rounded-xl border px-3 py-2 ${
            payoutsLive
              ? 'border-[#10d981]/30 bg-[#10d981]/10 text-[#a7f3d0]'
              : 'border-[#ffb800]/25 bg-[#ffb800]/10 text-[#fde68a]'
          }`}
        >
          {payoutsLive
            ? 'Live international bank transfers are enabled. Requests are reviewed before settlement.'
            : 'Monthly payouts only. Minimum USD $100; each eligible creator may receive one payout per calendar month. Requests stay paused until the real payout provider is enabled.'}
        </p>

        <div className="grid grid-cols-2 gap-2">
          <input
            type="number"
            min="100"
            step="0.01"
            value={grossAmount}
            onChange={(e) => setGrossAmount(e.target.value)}
            placeholder="Gross USD"
            className="rounded-xl border border-[#a855f7]/25 bg-[#1c102d] px-3 py-2 text-xs text-white outline-none"
          />
          <select
            value={bankCountry}
            onChange={(e) => setBankCountry(e.target.value)}
            className="rounded-xl border border-[#a855f7]/25 bg-[#1c102d] px-2.5 py-2 text-xs text-white outline-none"
          >
            {GLOBAL_COUNTRY_PROFILES.map((c) => (
              <option key={c.countryCode} value={c.countryCode}>
                {c.countryName} ({c.currency})
              </option>
            ))}
          </select>
        </div>

        <p className="text-[10px] text-[#a89bb8]">{countryInfo.localNote}</p>

        <input
          value={beneficiaryName}
          onChange={(e) => setBeneficiaryName(e.target.value)}
          placeholder="Beneficiary full legal name"
          className="w-full rounded-xl border border-[#a855f7]/25 bg-[#1c102d] px-3 py-2 text-xs text-white outline-none"
        />
        <input
          value={bankName}
          onChange={(e) => setBankName(e.target.value)}
          placeholder="Bank name"
          className="w-full rounded-xl border border-[#a855f7]/25 bg-[#1c102d] px-3 py-2 text-xs text-white outline-none"
        />
        <div className="grid grid-cols-2 gap-2">
          <input
            value={accountNumber}
            onChange={(e) => setAccountNumber(e.target.value)}
            placeholder="IBAN / Account number"
            className="rounded-xl border border-[#a855f7]/25 bg-[#1c102d] px-3 py-2 text-xs text-white outline-none"
          />
          <input
            value={swiftBic}
            onChange={(e) => setSwiftBic(e.target.value)}
            placeholder="SWIFT / BIC (optional)"
            className="rounded-xl border border-[#a855f7]/25 bg-[#1c102d] px-3 py-2 text-xs text-white outline-none"
          />
        </div>

        {/* Exact Fee Disclosure */}
        <div className="rounded-xl border border-white/10 bg-black/40 p-3 text-[11px] space-y-1">
          <div className="flex justify-between text-white/90">
            <span>Gross Withdrawal</span>
            <span className="font-semibold tabular-nums">
              {formatCurrency(breakdown.grossAmountUsd)}
            </span>
          </div>
          <div className="flex justify-between text-[#fda4af]">
            <span>TALENT UNBOUND Fee (15%)</span>
            <span className="tabular-nums">
              -{formatCurrency(breakdown.platformFeeUsd)}
            </span>
          </div>
          <div className="flex justify-between text-[#a89bb8]">
            <span>External Bank / Provider Fee</span>
            <span>Disclosed separately by provider</span>
          </div>
          <div className="flex justify-between border-t border-white/10 pt-1.5 font-bold text-[#10d981]">
            <span>Estimated Net Before Provider Fee</span>
            <span className="tabular-nums">
              {formatCurrency(breakdown.netPayoutUsd)}
            </span>
          </div>
        </div>

        <button
          type="button"
          disabled={!payoutsLive || numericAmount < 100 || !beneficiaryName.trim() || !bankName.trim() || !accountNumber.trim()}
          onClick={() => {
            if (numericAmount < 100) {
              onToast('Minimum creator withdrawal is USD $100.');
              return;
            }
            if (!payoutsLive) {
              onToast('Bank payouts are paused until the real payout provider and settlement backend are verified.');
              return;
            }
            const res = onRequestBankWithdrawal({
              grossAmountUsd: numericAmount,
              providerFeeUsd: 0,
              currency: countryInfo.currency,
              beneficiaryName,
              bankName,
              bankCountry,
              accountNumber,
              swiftBic,
              idempotencyKey: `wd_${myUserId}_${Date.now()}`,
            });
            if (res.error) onToast(res.error);
            else {
              setAccountNumber('');
              setSwiftBic('');
              onToast('Bank withdrawal request submitted for admin review.');
            }
          }}
          className="h-11 w-full rounded-xl bg-[#ec008c] text-xs font-extrabold text-white tu-glow-pink cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4" /> Submit Bank Withdrawal Request
          </span>
        </button>

        {myBankWithdrawals.length > 0 && (
          <div className="space-y-1.5 border-t border-white/10 pt-2">
            <p className="text-[10px] font-bold uppercase text-[#a89bb8]">
              Bank Payout History
            </p>
            {myBankWithdrawals.map((w) => (
              <div
                key={w.id}
                className="rounded-xl bg-black/35 px-3 py-2 text-[11px] space-y-0.5"
              >
                <div className="flex justify-between">
                  <span className="font-bold text-white">
                    {w.bankName} (••••{w.accountLast4})
                  </span>
                  <span className="font-bold text-[#ff79c6]">{w.status}</span>
                </div>
                <p className="text-[10px] text-[#a89bb8]">
                  Gross {formatCurrency(w.grossAmountUsd)} • 15% Fee -
                  {formatCurrency(w.platformFeeUsd)} • Net{' '}
                  {formatCurrency(w.netPayoutUsd)} •{' '}
                  {formatLocalDateTime(w.createdAt)}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
