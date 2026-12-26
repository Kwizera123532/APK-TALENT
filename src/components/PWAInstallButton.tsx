import { Download, Share, Smartphone, X } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { OFFICIAL_APP_ICON } from '../types/talent';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  // Never show the install button once already running as an installed standalone app
  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          compact
            ? 'inline-flex items-center gap-1.5 rounded-full border border-[#ec008c]/55 bg-[#ec008c]/20 px-3 py-1.5 text-[11px] font-bold text-[#ff79c6] transition hover:bg-[#ec008c]/35 cursor-pointer'
            : 'flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-white/5 cursor-pointer'
        }
      >
        {compact ? (
          <>
            <Download className="h-3.5 w-3.5" />
            <span>Install App</span>
          </>
        ) : (
          <>
            <Smartphone className="h-4 w-4 text-[#ff79c6]" />
            <span className="flex-1 text-sm font-semibold text-white">
              Install Talent Unbound App
            </span>
            <span className="rounded-full bg-[#ec008c] px-2.5 py-0.5 text-[10px] font-bold text-white">
              Install
            </span>
          </>
        )}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            compact
              ? 'inline-flex items-center gap-1.5 rounded-full border border-[#a855f7]/45 bg-[#1b0f2c] px-3 py-1.5 text-[11px] font-bold text-[#d8b4fe] transition hover:border-[#ec008c] cursor-pointer'
              : 'flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-white/5 cursor-pointer'
          }
        >
          {compact ? (
            <>
              <Download className="h-3.5 w-3.5" />
              <span>Install on iOS</span>
            </>
          ) : (
            <>
              <Smartphone className="h-4 w-4 text-[#d8b4fe]" />
              <span className="flex-1 text-sm font-medium text-white">
                Add to iPhone Home Screen
              </span>
              <span className="text-[11px] font-bold text-[#ff79c6]">Guide</span>
            </>
          )}
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs">
            <div className="w-full max-w-xs space-y-4 rounded-3xl border border-[#a855f7]/35 bg-[#12091e] p-5 text-center text-white shadow-2xl">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[#ff79c6]">
                  Install App (iOS)
                </span>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <img
                src={OFFICIAL_APP_ICON}
                alt="Talent Unbound"
                className="mx-auto h-16 w-16 rounded-2xl border border-[#ff2aa3]/50 object-cover tu-glow-icon"
              />
              <p className="text-xs leading-relaxed text-[#d8c8eb]">
                1. Tap the <Share className="mx-0.5 inline h-3.5 w-3.5 text-[#ff79c6]" />{' '}
                <strong>Share</strong> button in Safari.
                <br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.
                <br />
                3. Tap <strong>Add</strong> so Talent Unbound opens directly fullscreen.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="h-11 w-full rounded-xl bg-[#ec008c] text-xs font-bold text-white tu-glow-pink cursor-pointer"
              >
                Got It
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
