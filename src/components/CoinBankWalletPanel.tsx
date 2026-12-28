import { Building2, Coins, Clock, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import {
  BANK_PAYOUT_SLA_LABEL,
  computeBankWithdrawalBreakdown,
  type BankPayoutRequest,
  type CoinLedgerEntry,
  type CoinWallet,
  type PlatformConfiguration,
} from '../utils/monetizationUtils';
import { GLOBAL_COUNTRY_PROFILES, formatCurrency, formatLocalDateTime, getCountryProfile } from '../utils/i18nFormat';

interface CoinBankWalletPanelProps {
  myUserId: string;
  coinWallet: CoinWallet | null;
  coinLedger: CoinLedgerEntry[];
  bankWithdrawals: BankPayoutRequest[];
  platformConfig: PlatformConfiguration;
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

export function CoinBankWalletPanel({
  myUserId,
  coinWallet,
  coinLedger,
  bankWithdrawals,
  platformConfig,
  onRequestBankWithdrawal,
  onToast,
}: CoinBankWalletPanelProps) {
  const [grossAmount, setGrossAmount] = useState('50');
  const [beneficiaryName, setBeneficiaryName] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankCountry, setBankCountry] = useState('US');
  const [accountNumber, setAccountNumber] = useState('');
  const [swiftBic, setSwiftBic] = useState('');

  const countryInfo = getCountryProfile(bankCountry);
  const numericAmount = Math.max(0, Number(grossAmount) || 0);
  const breakdown = computeBankWithdrawalBreakdown(numericAmount, 0);

  const myCoinLedger = coinLedger.filter((e) => e.userId === myUserId);
  const myBankWithdrawals = bankWithdrawals.filter((w) => w.userId === myUserId);

  return (
    <div className="space-y-4">
      {/* Coin Wallet Balance */}
      <div className="rounded-2xl tu-card-purple p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Coins className="h-4.5 w-4.5 text-[#fde047]" />
            <h3 className="font-display text-sm font-bold text-white">TU Coins (Double-Entry Ledger)</h3>
          </div>
          <span className="font-display text-lg font-extrabold text-[#fde047] tabular-nums">
            {(coinWallet?.coinsBalance ?? 0).toLocaleString()} coins
          </span>
        </div>
        <p className="text-[11px] text-[#a89bb8]">
          {platformConfig.livePaymentsEnabled
            ? 'Coin purchases are active via verified payment webhooks.'
            : 'Coin purchases are paused until a real payment provider and webhook secret are configured. No test coins are fabricated.'}
        </p>
        {myCoinLedger.length > 0 && (
          <div className="max-h-36 space-y-1 overflow-y-auto no-scrollbar pt-1">
            {myCoinLedger.slice(0, 10).map((entry) => (
              <div key={entry.id} className="flex items-center justify-between rounded-lg bg-black/35 px-2.5 py-1.5 text-[10px]">
                <span className="truncate text-white/90">{entry.reason}</span>
                <span className={`font-bold tabular-nums ${entry.coinsDelta > 0 ? 'text-[#10d981]' : 'text-[#fda4af]'}`}>
                  {entry.coinsDelta > 0 ? '+' : ''}{entry.coinsDelta}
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
            <h3 className="font-display text-sm font-bold text-white">International Bank Withdrawal</h3>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[9px] font-bold text-[#d8b4fe]">
            <Clock className="h-3 w-3" /> {BANK_PAYOUT_SLA_LABEL}
          </span>
        </div>

        <p className="text-[10px] text-[#fde68a] rounded-xl border border-[#ffb800]/25 bg-[#ffb800]/10 px-3 py-2">
          {platformConfig.livePayoutsEnabled
            ? 'Live international bank transfers are enabled.'
            : 'Awaiting payout-provider configuration. Requests are blocked from moving real money until credentials are verified.'}
        </p>

        <div className="grid grid-cols-2 gap-2">
          <input
            type="number"
            min="1"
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
            <span className="font-semibold tabular-nums">{formatCurrency(breakdown.grossAmountUsd)}</span>
          </div>
          <div className="flex justify-between text-[#fda4af]">
            <span>TALENT UNBOUND Fee (15%)</span>
            <span className="tabular-nums">-{formatCurrency(breakdown.platformFeeUsd)}</span>
          </div>
          <div className="flex justify-between text-[#a89bb8]">
            <span>External Bank / Provider Fee</span>
            <span>Disclosed separately by provider</span>
          </div>
          <div className="flex justify-between border-t border-white/10 pt-1.5 font-bold text-[#10d981]">
            <span>Estimated Net Before Provider Fee</span>
            <span className="tabular-nums">{formatCurrency(breakdown.netPayoutUsd)}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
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
          className="h-11 w-full rounded-xl bg-[#ec008c] text-xs font-extrabold text-white tu-glow-pink cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4" /> Submit Bank Withdrawal Request
          </span>
        </button>

        {myBankWithdrawals.length > 0 && (
          <div className="space-y-1.5 border-t border-white/10 pt-2">
            <p className="text-[10px] font-bold uppercase text-[#a89bb8]">Bank Payout History</p>
            {myBankWithdrawals.map((w) => (
              <div key={w.id} className="rounded-xl bg-black/35 px-3 py-2 text-[11px] space-y-0.5">
                <div className="flex justify-between">
                  <span className="font-bold text-white">{w.bankName} (••••{w.accountLast4})</span>
                  <span className="font-bold text-[#ff79c6]">{w.status}</span>
                </div>
                <p className="text-[10px] text-[#a89bb8]">
                  Gross {formatCurrency(w.grossAmountUsd)} • 15% Fee -{formatCurrency(w.platformFeeUsd)} • Net {formatCurrency(w.netPayoutUsd)} • {formatLocalDateTime(w.createdAt)}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
