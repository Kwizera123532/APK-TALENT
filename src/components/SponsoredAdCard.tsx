import {
  ExternalLink,
  EyeOff,
  Flag,
  Info,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { AdConsentMode, SponsoredAdCreative } from '../utils/globalAdsEngine';

interface SponsoredAdCardProps {
  creative: SponsoredAdCreative;
  consentMode: AdConsentMode;
  sponsoredLabel: string;
  isMuted: boolean;
  onToggleMute: () => void;
  onHideAd: (creativeId: string) => void;
  onReportAd: (creativeId: string, reason: string) => void;
}

export function SponsoredAdCard({
  creative,
  consentMode,
  sponsoredLabel,
  isMuted,
  onToggleMute,
  onHideAd,
  onReportAd,
}: SponsoredAdCardProps) {
  const [showInfo, setShowInfo] = useState(false);

  const safeCtaUrl = creative.ctaUrl.startsWith('https://') ? creative.ctaUrl : null;
  const safeMediaUrl = creative.mediaUrl.startsWith('https://') ? creative.mediaUrl : null;

  return (
    <section
      aria-label={`Sponsored Video Ad by ${creative.advertiserName}`}
      className="relative h-full w-full snap-start snap-always overflow-hidden bg-black text-white"
    >
      {/* Vertical Video Background */}
      {safeMediaUrl ? (
        <video
          src={safeMediaUrl}
          poster={creative.thumbnailUrl ?? undefined}
          muted={isMuted}
          loop
          playsInline
          autoPlay
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-[#0e0717] p-6 text-center text-xs text-[#a89bb8]">
          Sponsored media unavailable
        </div>
      )}

      {/* Subtle readability scrim at bottom */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-black/45" />

      {/* Right Action Rail (Ad controls only — zero creator gift/follow confusion) */}
      <div className="absolute bottom-28 right-3 z-20 flex flex-col items-center gap-4">
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={isMuted ? 'Unmute ad' : 'Mute ad'}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-[#0e0717]/80 text-white cursor-pointer"
        >
          {isMuted ? <VolumeX className="h-4.5 w-4.5" /> : <Volume2 className="h-4.5 w-4.5" />}
        </button>

        <button
          type="button"
          onClick={() => setShowInfo(true)}
          aria-label="Why am I seeing this ad?"
          className="flex flex-col items-center gap-1 cursor-pointer"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-[#0e0717]/80 text-white">
            <Info className="h-4.5 w-4.5" />
          </span>
          <span className="text-[10px] font-medium text-white">About</span>
        </button>

        <button
          type="button"
          onClick={() => onHideAd(creative.id)}
          aria-label="Hide this ad"
          className="flex flex-col items-center gap-1 cursor-pointer"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-[#0e0717]/80 text-white">
            <EyeOff className="h-4.5 w-4.5" />
          </span>
          <span className="text-[10px] font-medium text-white">Hide</span>
        </button>

        <button
          type="button"
          onClick={() => onReportAd(creative.id, 'Misleading or inappropriate sponsored ad')}
          aria-label="Report this ad"
          className="flex flex-col items-center gap-1 cursor-pointer"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-full border border-[#f43f5e]/50 bg-[#180e26]/85 text-[#f43f5e]">
            <Flag className="h-4.5 w-4.5" />
          </span>
          <span className="text-[10px] font-medium text-white">Report</span>
        </button>
      </div>

      {/* Bottom-Left Advertiser Disclosure, Caption & Safe HTTPS CTA */}
      <div className="absolute bottom-24 left-4 right-20 z-20 space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded border border-[#ec008c] bg-[#ec008c] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
            {sponsoredLabel}
          </span>
          <span className="rounded border border-white/25 bg-[#0e0717]/85 px-2 py-0.5 text-[10px] font-medium text-[#a89bb8]">
            {consentMode === 'CONTEXTUAL' ? 'Contextual Ad' : 'Personalized Ad'}
          </span>
        </div>

        <div>
          <p className="font-display text-sm font-bold text-white">
            {creative.advertiserName}
          </p>
          {creative.advertiserDomain && (
            <p className="text-[11px] text-[#a89bb8]">{creative.advertiserDomain}</p>
          )}
        </div>

        <p className="text-sm font-semibold text-white line-clamp-1">{creative.title}</p>
        {creative.caption && (
          <p className="text-xs leading-snug text-white/90 line-clamp-2">{creative.caption}</p>
        )}

        {safeCtaUrl && (
          <a
            href={safeCtaUrl}
            target="_blank"
            rel="noopener noreferrer sponsored"
            className="mt-1 inline-flex items-center gap-1.5 rounded-md bg-[#ec008c] px-4 py-2 text-xs font-semibold text-white hover:brightness-110"
          >
            <span>{creative.ctaLabel}</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </div>

      {/* Why am I seeing this ad? Transparency Drawer */}
      {showInfo && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3">
          <div className="w-full max-w-[460px] rounded-xl border border-[#a855f7]/30 bg-[#0e0717] p-4 space-y-3 text-white">
            <div className="flex items-center justify-between border-b border-[#a855f7]/20 pb-2.5">
              <h3 className="text-sm font-semibold">About This Sponsored Ad</h3>
              <button
                type="button"
                onClick={() => setShowInfo(false)}
                aria-label="Close ad details"
                className="flex h-8 w-8 items-center justify-center rounded-md border border-[#a855f7]/20 text-[#a89bb8] hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-1.5 text-xs text-[#a89bb8]">
              <p>
                <span className="font-semibold text-white">Advertiser:</span> {creative.advertiserName} ({creative.advertiserDomain})
              </p>
              <p>
                <span className="font-semibold text-white">Delivery Mode:</span>{' '}
                {consentMode === 'CONTEXTUAL'
                  ? 'Contextual only (no personalized profiling used).'
                  : 'Personalized based on your enabled Ad Preferences.'}
              </p>
              <p>
                Platform ads help keep Talent Unbound free for all viewers regardless of Creator Monetization enrollment. You can switch to contextual-only ads anytime in Settings.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowInfo(false);
                  onHideAd(creative.id);
                }}
                className="flex-1 rounded-md border border-[#a855f7]/30 bg-[#180e26] py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Hide Ad
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowInfo(false);
                  onReportAd(creative.id, 'User requested ad review from transparency dialog');
                }}
                className="flex-1 rounded-md border border-[#f43f5e]/40 bg-[#180e26] py-2 text-xs font-semibold text-[#f43f5e] cursor-pointer"
              >
                Report Ad
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
