import { BadgeCheck, CircleDollarSign } from 'lucide-react';
import { useEffect, useState } from 'react';
import { OFFICIAL_APP_ICON } from '../types/talent';
import { isSafeAvatarSrc, isSafeHttpUrl } from '../utils/securityPolicy';
import { resolveBundledDrawable } from '../utils/securityUtils';

interface CreatorAvatarProps {
  name: string;
  avatarUrl?: string | null;
  size?: number;
  isLiveRing?: boolean;
  squareGlow?: boolean;
}

export function CreatorAvatar({
  name,
  avatarUrl,
  size = 44,
  isLiveRing = false,
  squareGlow = false,
}: CreatorAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const safeAvatar = avatarUrl && isSafeAvatarSrc(avatarUrl) ? avatarUrl : null;
  const resolved = safeAvatar || (squareGlow ? OFFICIAL_APP_ICON : null);
  const initial = name.trim().charAt(0).toUpperCase() || 'T';

  useEffect(() => {
    setImgFailed(false);
  }, [resolved]);

  if (squareGlow) {
    return (
      <div
        className="shrink-0 overflow-hidden rounded-[26px] border border-[#ff2aa3]/55 bg-black p-0.5 tu-glow-icon"
        style={{ width: size, height: size }}
      >
        <img
          src={resolved && !imgFailed ? resolved : OFFICIAL_APP_ICON}
          alt={`${name} icon`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full rounded-[22px] object-cover"
        />
      </div>
    );
  }

  const inner = (
    <div
      className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-[#EC008C] to-[#7C3AED] font-display font-bold text-white"
      style={{ fontSize: Math.max(12, Math.round(size * 0.4)) }}
    >
      {resolved && !imgFailed ? (
        <img
          src={resolved}
          alt={`${name} avatar`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span>{initial}</span>
      )}
    </div>
  );

  if (isLiveRing) {
    return (
      <div
        className="shrink-0 rounded-full bg-gradient-to-tr from-[#EC008C] via-[#FF3BA7] to-[#9333EA] p-[2.5px] tu-glow-pink"
        style={{ width: size + 6, height: size + 6 }}
      >
        <div className="h-full w-full rounded-full bg-black p-[2px]">
          {inner}
        </div>
      </div>
    );
  }

  return (
    <div className="shrink-0 rounded-full" style={{ width: size, height: size }}>
      {inner}
    </div>
  );
}

export function CreatorBadgesRow({
  verified,
  monetized,
  hideMonetized = false,
}: {
  verified: boolean;
  monetized: boolean;
  hideMonetized?: boolean;
}) {
  if (!verified && (!monetized || hideMonetized)) return null;
  return (
    <span className="ml-1 inline-flex items-center gap-1 align-middle">
      {verified && (
        <BadgeCheck
          className="h-4 w-4 shrink-0 fill-[#2DA8FF] text-black"
          aria-label="Verified Creator"
        />
      )}
      {monetized && !hideMonetized && (
        <span
          className="inline-flex items-center rounded-md bg-[#EC008C]/20 px-1 py-0.5 text-[#FF79C6]"
          title="Monetized"
        >
          <CircleDollarSign className="h-3 w-3" />
        </span>
      )}
    </span>
  );
}

export function PostMediaGraphic({
  mediaUrl,
  localDrawableKey,
  alt,
  mediaType,
  muted = true,
  paused = false,
  className = '',
}: {
  mediaUrl: string | null;
  localDrawableKey: string | null;
  alt: string;
  mediaType?: 'PHOTO' | 'VIDEO' | 'TEXT';
  muted?: boolean;
  paused?: boolean;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const safeMediaUrl = mediaUrl && isSafeHttpUrl(mediaUrl) ? mediaUrl : null;
  const src = safeMediaUrl || resolveBundledDrawable(localDrawableKey);

  if (!src || failed) {
    return (
      <div
        className={`flex items-center justify-center bg-gradient-to-br from-[#EC008C]/30 via-[#160D24] to-[#7C3AED]/30 p-4 text-center text-sm text-white/85 ${className}`}
      >
        <span className="line-clamp-3">{alt}</span>
      </div>
    );
  }

  const isPlayableVideo =
    mediaType === 'VIDEO' &&
    Boolean(safeMediaUrl) &&
    (safeMediaUrl!.startsWith('blob:') || /\.(mp4|webm|mov)(\?|$)/i.test(safeMediaUrl!));

  if (isPlayableVideo) {
    return (
      <video
        src={src}
        autoPlay={!paused}
        loop
        muted={muted}
        playsInline
        ref={(el) => {
          if (!el) return;
          if (paused) {
            el.pause();
          } else {
            el.play().catch(() => {});
          }
        }}
        onError={() => setFailed(true)}
        className={`object-cover ${className}`}
      />
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}
