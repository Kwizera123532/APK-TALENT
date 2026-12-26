import { useEffect, useState } from 'react';

interface StartupSplashProps {
  onFinish: () => void;
}

/**
 * Displays the official Talent Unbound PNG logo on pure obsidian black
 * immediately as the APK/PWA opens, then fades smoothly into the feed.
 */
export function StartupSplash({ onFinish }: StartupSplashProps) {
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const fadeTimer = setTimeout(() => setFading(true), 780);
    const doneTimer = setTimeout(() => onFinish(), 1120);
    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(doneTimer);
    };
  }, [onFinish]);

  return (
    <button
      type="button"
      onClick={() => {
        setFading(true);
        setTimeout(onFinish, 180);
      }}
      aria-label="Talent Unbound"
      className={`fixed inset-0 z-[150] flex flex-col items-center justify-center bg-black transition-opacity duration-300 ${
        fading ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      {/* Ambient magenta / purple aura */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute left-1/2 top-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#ec008c]/28 blur-[95px]" />
        <div className="absolute left-1/2 top-1/2 h-56 w-56 -translate-x-1/3 -translate-y-1/3 rounded-full bg-[#9333ea]/32 blur-[85px]" />
      </div>

      {/* Real PNG App Logo */}
      <div className="relative flex flex-col items-center gap-4">
        <div className="overflow-hidden rounded-[28px] border border-[#ff2aa3]/55 bg-black p-1 tu-glow-icon">
          <img
            src="/pwa-512x512.png"
            alt="Talent Unbound Logo"
            className="h-28 w-28 rounded-[24px] object-contain"
          />
        </div>
        <div className="text-center">
          <p className="font-display text-2xl font-extrabold tracking-tight tu-gradient-text">
            Talent Unbound
          </p>
        </div>
      </div>
    </button>
  );
}
