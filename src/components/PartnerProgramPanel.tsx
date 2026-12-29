import {
  BadgeCheck,
  CalendarClock,
  CheckCircle2,
  Crown,
  Globe,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useState } from 'react';
import {
  PARTNER_MIN_FOLLOWERS,
  PARTNER_MIN_QUALIFIED_VIEWS,
  PREMIUM_MONTHLY_PRICE_USD,
  aggregateCountryAdRevenue,
  evaluatePartnerEligibility,
  type AgeIdentityVerification,
  type PartnerApplication,
  type PlatformConfiguration,
  type PremiumSubscription,
  type QualificationPeriod,
  type QualifiedViewEvent,
  type VerificationApplication,
} from '../utils/monetizationUtils';
import { formatCurrency, formatLocalDate } from '../utils/i18nFormat';
import type { PrivateAccount, PublicProfile } from '../types/talent';

interface PartnerProgramPanelProps {
  myProfile: PublicProfile | null;
  privateAccount: PrivateAccount | null;
  activePeriod: QualificationPeriod | null;
  qualificationHistory: QualificationPeriod[];
  partnerApplications: PartnerApplication[];
  qualifiedViewEvents: QualifiedViewEvent[];
  ageVerification: AgeIdentityVerification | null;
  premiumSubscription: PremiumSubscription | null;
  verificationApplications: VerificationApplication[];
  platformConfig: PlatformConfiguration;
  onSubmitAgeIdentity: (params: { birthDate: string; documentCountry: string }) => { error?: string };
  onApplyPartner: () => { error?: string };
  onRequestPremium: (termsAccepted: boolean) => { error?: string };
  onSubmitVerificationApp: (params: {
    category: string;
    legalName: string;
    notabilitySummary: string;
    documentRef: string;
  }) => { error?: string };
  onToast: (msg: string) => void;
}

export function PartnerProgramPanel({
  myProfile,
  privateAccount,
  activePeriod,
  qualificationHistory,
  partnerApplications,
  qualifiedViewEvents,
  ageVerification,
  premiumSubscription,
  verificationApplications,
  platformConfig,
  onSubmitAgeIdentity,
  onApplyPartner,
  onRequestPremium,
  onSubmitVerificationApp,
  onToast,
}: PartnerProgramPanelProps) {
  const [birthDate, setBirthDate] = useState(ageVerification?.birthDate ?? '');
  const [docCountry, setDocCountry] = useState(ageVerification?.documentCountry ?? 'US');
  const [premiumTermsAccepted, setPremiumTermsAccepted] = useState(false);

  const [verCategory, setVerCategory] = useState(myProfile?.category ?? 'Creator');
  const [verLegalName, setVerLegalName] = useState('');
  const [verSummary, setVerSummary] = useState('');
  const [verDocRef, setVerDocRef] = useState('');

  const followers = myProfile?.followersCount ?? 0;
  const periodViews = activePeriod?.periodQualifiedViews ?? 0;

  const eligibility = activePeriod
    ? evaluatePartnerEligibility({
        followersCount: followers,
        period: activePeriod,
        verification: ageVerification,
        suspended: Boolean(myProfile?.suspended),
        paymentAccountVerified: Boolean(privateAccount?.payoutMethod),
      })
    : {
        eligible: false,
        unmetRequirements: ['Qualification period initializing...'],
        followersPct: 0,
        viewsPct: 0,
        daysRemaining: 90,
      };

  const myEvents = qualifiedViewEvents.filter((e) => e.creatorId === myProfile?.userId);
  const ordinaryCount = myEvents.filter((e) => e.classification === 'ORDINARY' || e.classification === 'QUALIFIED').length;
  const qualifiedCount = myEvents.filter((e) => e.classification === 'QUALIFIED').length;
  const invalidCount = myEvents.filter((e) =>
    e.classification === 'INVALID_BOT' || e.classification === 'INVALID_DUPLICATE' || e.classification === 'INVALID_SHORT',
  ).length;
  const adImpressions = myEvents.filter((e) => e.adImpression).length;
  const monetizedImpressions = myEvents.filter((e) => e.monetizedAdImpression).length;
  const estimatedRev = myEvents.reduce((s, e) => s + e.estimatedRevenueUsd, 0);
  const countryRows = aggregateCountryAdRevenue(myEvents);

  const myPartnerApps = partnerApplications.filter((a) => a.userId === myProfile?.userId);
  const myVerApps = verificationApplications.filter((v) => v.userId === myProfile?.userId);

  return (
    <div className="space-y-4 px-4">
      {/* Partner Program Hero Card */}
      <div className="tu-wallet-hero rounded-[24px] p-5 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#ff79c6]">
              Creator Partner Program
            </p>
            <h2 className="mt-0.5 font-display text-lg font-extrabold text-white">
              Global Monetization Qualification
            </h2>
            <p className="mt-1 text-[11px] text-[#d8c8eb]">
              Requires {PARTNER_MIN_FOLLOWERS.toLocaleString()} followers and{' '}
              {PARTNER_MIN_QUALIFIED_VIEWS.toLocaleString()} qualified views inside a 3-month window,
              plus 18+ age verification, verified identity, and good standing.
            </p>
          </div>
          <span className="shrink-0 rounded-full border border-[#a855f7]/40 bg-[#1a1029] px-2.5 py-1 text-[10px] font-bold text-[#d8b4fe]">
            {myProfile?.monetized ? 'PARTNER' : 'QUALIFYING'}
          </span>
        </div>

        {/* Followers bar */}
        <div className="space-y-1">
          <div className="flex justify-between text-xs">
            <span className="text-[#c4b5d8]">Followers (never reset)</span>
            <span className="font-bold text-white tabular-nums">
              {followers.toLocaleString()} / {PARTNER_MIN_FOLLOWERS.toLocaleString()} ({eligibility.followersPct}%)
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#9333ea] to-[#ec008c]"
              style={{ width: `${eligibility.followersPct}%` }}
            />
          </div>
        </div>

        {/* 3-Month Qualified Views bar */}
        <div className="space-y-1">
          <div className="flex justify-between text-xs">
            <span className="text-[#c4b5d8]">3-Month Qualified Views</span>
            <span className="font-bold text-white tabular-nums">
              {periodViews.toLocaleString()} / {PARTNER_MIN_QUALIFIED_VIEWS.toLocaleString()} ({eligibility.viewsPct}%)
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#ec008c] to-[#ff79c6]"
              style={{ width: `${eligibility.viewsPct}%` }}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/35 px-3 py-2 text-[10px] text-[#d8c8eb]">
          <span className="inline-flex items-center gap-1.5">
            <CalendarClock className="h-3.5 w-3.5 text-[#ff79c6]" />
            {activePeriod
              ? `${formatLocalDate(activePeriod.windowStart)} – ${formatLocalDate(activePeriod.windowEnd)} (${eligibility.daysRemaining}d left)`
              : '3-month window starts on first activity'}
          </span>
          <span className="text-[#10d981] font-semibold">Missed window resets views only</span>
        </div>

        {!eligibility.eligible && (
          <div className="rounded-xl border border-[#ffb800]/25 bg-[#ffb800]/10 p-3 space-y-1">
            <p className="text-[10px] font-bold uppercase text-[#fde68a]">Remaining Requirements</p>
            {eligibility.unmetRequirements.map((req) => (
              <p key={req} className="text-[11px] text-[#fef3c7]">• {req}</p>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            const res = onApplyPartner();
            if (res.error) onToast(res.error);
            else onToast('Partner Program application submitted for admin review.');
          }}
          className="h-11 w-full rounded-2xl bg-gradient-to-r from-[#9333ea] to-[#ec008c] font-display text-xs font-extrabold text-white tu-glow-pink cursor-pointer"
        >
          Apply for Partner Program
        </button>

        {myPartnerApps.length > 0 && (
          <div className="space-y-1 pt-1">
            <p className="text-[10px] font-bold uppercase text-[#a89bb8]">Your Partner Applications</p>
            {myPartnerApps.slice(0, 3).map((app) => (
              <div key={app.id} className="flex items-center justify-between rounded-xl bg-black/40 px-3 py-2 text-[11px]">
                <span className="text-white/90">{formatLocalDate(app.createdAt)}</span>
                <span className="font-bold text-[#ff79c6]">{app.status}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Qualification Period History */}
      {qualificationHistory.length > 0 && (
        <div className="rounded-2xl tu-card-purple p-4 space-y-2">
          <p className="text-xs font-bold text-white">Qualification History (Preserved)</p>
          {qualificationHistory.slice(0, 5).map((h) => (
            <div key={h.id} className="flex items-center justify-between rounded-xl bg-black/35 px-3 py-2 text-[11px]">
              <div>
                <p className="font-semibold text-white">
                  {formatLocalDate(h.windowStart)} – {formatLocalDate(h.windowEnd)}
                </p>
                <p className="text-[10px] text-[#a89bb8]">
                  Followers preserved: {h.followersSnapshot.toLocaleString()} • Qualified views: {h.periodQualifiedViews.toLocaleString()}
                </p>
              </div>
              <span className={`font-bold ${h.status === 'QUALIFIED' ? 'text-[#10d981]' : 'text-[#fde68a]'}`}>
                {h.status}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* 18+ Age & Identity Verification (Private) */}
      <div className="rounded-2xl tu-card-purple p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#10d981]" />
            <h3 className="font-display text-sm font-bold text-white">18+ Age &amp; Identity Verification</h3>
          </div>
          <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-bold text-[#d8b4fe]">
            {ageVerification?.identityStatus ?? 'UNVERIFIED'}
          </span>
        </div>
        <p className="text-[11px] text-[#a89bb8]">
          Your birth date is strictly private and never shown publicly. Self-reported age alone does not unlock payouts — admin/provider identity verification is required.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <input
            type="date"
            value={birthDate}
            onChange={(e) => setBirthDate(e.target.value)}
            className="rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3 py-2 text-xs text-white outline-none"
          />
          <input
            value={docCountry}
            onChange={(e) => setDocCountry(e.target.value.toUpperCase().slice(0, 2))}
            placeholder="Country (e.g. US, KE)"
            className="rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3 py-2 text-xs text-white outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => {
            const res = onSubmitAgeIdentity({ birthDate, documentCountry: docCountry });
            if (res.error) onToast(res.error);
            else onToast('18+ age & identity verification submitted for review.');
          }}
          className="h-10 w-full rounded-xl bg-white/10 text-xs font-bold text-white hover:bg-white/20 cursor-pointer"
        >
          Submit 18+ Verification
        </button>
      </div>

      {/* Qualified Views & International Ad Revenue (Zero Fabricated Numbers) */}
      <div className="rounded-2xl tu-card-purple p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-[#ff79c6]" />
            <h3 className="font-display text-sm font-bold text-white">Qualified Views &amp; Ad Revenue</h3>
          </div>
          {!platformConfig.liveAdNetworkEnabled && (
            <span className="rounded-full bg-[#ffb800]/15 px-2 py-0.5 text-[9px] font-bold text-[#fde68a]">
              AD PROVIDER PENDING
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2 text-[11px]">
          {[
            { label: 'Ordinary Views', val: ordinaryCount.toLocaleString() },
            { label: 'Qualified Views', val: qualifiedCount.toLocaleString() },
            { label: 'Invalid / Filtered', val: invalidCount.toLocaleString() },
            { label: 'Ad Impressions', val: adImpressions.toLocaleString() },
            { label: 'Monetized Impressions', val: monetizedImpressions.toLocaleString() },
            { label: 'Estimated Revenue', val: formatCurrency(estimatedRev) },
            { label: 'Finalized Revenue', val: formatCurrency(0) },
          ].map((stat) => (
            <div key={stat.label} className="rounded-xl bg-black/35 px-3 py-2">
              <p className="text-[10px] text-[#a89bb8]">{stat.label}</p>
              <p className="font-display text-sm font-extrabold text-white tabular-nums">{stat.val}</p>
            </div>
          ))}
        </div>
        <p className="text-[10px] text-[#9382aa]">
          Revenue is never invented or guaranteed. High-income-country views are only monetized when verified by an active ad network callback.
        </p>

        {countryRows.length > 0 && (
          <div className="space-y-1.5 border-t border-white/10 pt-2">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-[#a89bb8]">
              <Globe className="h-3 w-3" /> Country Breakdown
            </p>
            {countryRows.slice(0, 6).map((r) => (
              <div key={r.countryCode} className="flex items-center justify-between text-[11px] bg-black/30 rounded-lg px-2.5 py-1.5">
                <span className="font-bold text-white">{r.countryCode}</span>
                <span className="text-[#d8c8eb] tabular-nums">
                  {r.qualifiedViews} qual • {r.invalidViews} inv • {formatCurrency(r.finalizedRevenueUsd)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Premium Membership ($15.00/mo) — Separate from Verified Badge */}
      <div className="rounded-2xl border border-[#ec008c]/35 bg-[#160a24] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Crown className="h-4.5 w-4.5 text-[#fde047]" />
            <h3 className="font-display text-sm font-bold text-white">
              Premium Membership — {formatCurrency(PREMIUM_MONTHLY_PRICE_USD)}/month
            </h3>
          </div>
          <span className="rounded-full bg-[#ec008c]/20 px-2 py-0.5 text-[10px] font-bold text-[#ff79c6]">
            {premiumSubscription?.status ?? 'INACTIVE'}
          </span>
        </div>
        <p className="text-[11px] text-[#d8c8eb]">
          Recurring monthly billing of {formatCurrency(PREMIUM_MONTHLY_PRICE_USD)}/month. You may cancel anytime before renewal.
        </p>
        <div className="flex items-start gap-2 rounded-xl border border-[#2da8ff]/30 bg-[#2da8ff]/10 px-3 py-2 text-[11px] text-[#bae6fd]">
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            Paying for Premium does <strong>NOT</strong> automatically grant a Verified Badge. Verification requires a separate application and admin approval.
          </span>
        </div>
        <label className="flex items-start gap-2 text-[11px] text-[#d8c8eb] cursor-pointer">
          <input
            type="checkbox"
            checked={premiumTermsAccepted}
            onChange={(e) => setPremiumTermsAccepted(e.target.checked)}
            className="mt-0.5 accent-[#ec008c]"
          />
          <span>
            I understand this is a recurring $15.00/month plan, cancellable anytime, and does not guarantee verification.
          </span>
        </label>
        <button
          type="button"
          onClick={() => {
            const res = onRequestPremium(premiumTermsAccepted);
            if (res.error) onToast(res.error);
            else onToast('Premium checkout initiated.');
          }}
          className="h-10 w-full rounded-xl bg-gradient-to-r from-[#ec008c] to-[#9333ea] text-xs font-extrabold text-white cursor-pointer"
        >
          {platformConfig.livePaymentsEnabled
            ? 'Subscribe to Premium ($15.00/mo)'
            : 'Premium Billing Awaiting Provider Config'}
        </button>
      </div>

      {/* Separate Verified Badge Application */}
      <div className="rounded-2xl tu-card-purple p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BadgeCheck className="h-4.5 w-4.5 text-[#2da8ff]" />
            <h3 className="font-display text-sm font-bold text-white">Verified Badge Application</h3>
          </div>
          {myProfile?.verified && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#2da8ff]/20 px-2 py-0.5 text-[10px] font-bold text-[#7dd3fc]">
              <CheckCircle2 className="h-3 w-3" /> VERIFIED
            </span>
          )}
        </div>
        <p className="text-[11px] text-[#a89bb8]">
          Independent review by Talent Unbound admins for authenticity and notability. Separate from Premium.
        </p>
        <input
          value={verLegalName}
          onChange={(e) => setVerLegalName(e.target.value)}
          placeholder="Full legal or entity name"
          className="w-full rounded-xl border border-[#a855f7]/25 bg-[#1c102d] px-3 py-2 text-xs text-white outline-none"
        />
        <input
          value={verCategory}
          onChange={(e) => setVerCategory(e.target.value)}
          placeholder="Category (Music, Sports, Comedy...)"
          className="w-full rounded-xl border border-[#a855f7]/25 bg-[#1c102d] px-3 py-2 text-xs text-white outline-none"
        />
        <textarea
          value={verSummary}
          onChange={(e) => setVerSummary(e.target.value)}
          rows={2}
          placeholder="Why should this account be verified? Include press/links."
          className="w-full rounded-xl border border-[#a855f7]/25 bg-[#1c102d] px-3 py-2 text-xs text-white outline-none"
        />
        <input
          value={verDocRef}
          onChange={(e) => setVerDocRef(e.target.value)}
          placeholder="Reference ID / proof URL (optional)"
          className="w-full rounded-xl border border-[#a855f7]/25 bg-[#1c102d] px-3 py-2 text-xs text-white outline-none"
        />
        <button
          type="button"
          onClick={() => {
            const res = onSubmitVerificationApp({
              category: verCategory,
              legalName: verLegalName,
              notabilitySummary: verSummary,
              documentRef: verDocRef,
            });
            if (res.error) onToast(res.error);
            else {
              setVerLegalName('');
              setVerSummary('');
              setVerDocRef('');
              onToast('Verification application submitted for admin review.');
            }
          }}
          className="h-10 w-full rounded-xl border border-[#2da8ff]/40 bg-[#2da8ff]/15 text-xs font-bold text-[#7dd3fc] hover:bg-[#2da8ff]/25 cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5" /> Submit Verification Request
          </span>
        </button>

        {myVerApps.length > 0 && (
          <div className="space-y-1 pt-1">
            {myVerApps.slice(0, 3).map((v) => (
              <div key={v.id} className="flex items-center justify-between rounded-xl bg-black/35 px-3 py-2 text-[11px]">
                <span className="truncate text-white/90">{v.legalName}</span>
                <span className="font-bold text-[#7dd3fc]">{v.status}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
