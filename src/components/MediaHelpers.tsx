import { BadgeCheck, CircleDollarSign } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { OFFICIAL_APP_ICON } from '../types/talent';
import {
  getCachedSignedPlaybackUrl,
  requestSignedPlaybackUrl,
} from '../utils/r2Upload';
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
  mediaKey = null,
  thumbnailKey = null,
  accessToken = null,
  localDrawableKey,
  alt,
  mediaType,
  muted = true,
  paused = false,
  isActive = true,
  preload = 'metadata',
  ambientBackdrop = false,
  className = '',
}: {
  mediaUrl: string | null;
  mediaKey?: string | null;
  thumbnailKey?: string | null;
  accessToken?: string | null;
  localDrawableKey: string | null;
  alt: string;
  mediaType?: 'PHOTO' | 'VIDEO' | 'TEXT';
  muted?: boolean;
  paused?: boolean;
  isActive?: boolean;
  preload?: 'none' | 'metadata' | 'auto';
  ambientBackdrop?: boolean;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [retriedRefresh, setRetriedRefresh] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [signedMediaUrl, setSignedMediaUrl] = useState<string | null>(() =>
    mediaKey ? getCachedSignedPlaybackUrl(mediaKey) : null,
  );
  const [signedThumbUrl, setSignedThumbUrl] = useState<string | null>(() =>
    thumbnailKey ? getCachedSignedPlaybackUrl(thumbnailKey) : null,
  );

  useEffect(() => {
    setFailed(false);
    setPlaybackError(null);
    setRetriedRefresh(false);
  }, [mediaUrl, mediaKey, thumbnailKey, retryNonce]);

  useEffect(() => {
    if (!mediaKey) {
      setSignedMediaUrl(null);
      return;
    }
    const cached = retryNonce === 0 ? getCachedSignedPlaybackUrl(mediaKey) : null;
    if (cached) {
      setSignedMediaUrl(cached);
      return;
    }
    let active = true;
    void requestSignedPlaybackUrl(mediaKey, accessToken, {
      forceRefresh: retryNonce > 0,
    }).then((res) => {
      if (!active) return;
      if (res.ok) {
        setSignedMediaUrl(res.url);
        setPlaybackError(null);
      } else {
        setPlaybackError(res.error);
        setFailed(true);
      }
    });
    return () => {
      active = false;
    };
  }, [mediaKey, accessToken, retryNonce]);

  useEffect(() => {
    if (!thumbnailKey) {
      setSignedThumbUrl(null);
      return;
    }
    const cached = getCachedSignedPlaybackUrl(thumbnailKey);
    if (cached) {
      setSignedThumbUrl(cached);
      return;
    }
    let active = true;
    void requestSignedPlaybackUrl(thumbnailKey, accessToken).then((res) => {
      if (!active) return;
      if (res.ok) {
        setSignedThumbUrl(res.url);
      }
    });
    return () => {
      active = false;
    };
  }, [thumbnailKey, accessToken]);

  const safeDirectUrl = mediaUrl && isSafeHttpUrl(mediaUrl) ? mediaUrl : null;
  const safeSignedUrl =
    signedMediaUrl && isSafeHttpUrl(signedMediaUrl) ? signedMediaUrl : null;
  const safeThumbUrl =
    signedThumbUrl && isSafeHttpUrl(signedThumbUrl) ? signedThumbUrl : undefined;
  const src =
    (mediaKey ? safeSignedUrl : safeDirectUrl) || resolveBundledDrawable(localDrawableKey);
  const shouldPlay = isActive && !paused;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    // Inactive slides are muted and paused before another slide can produce audio.
    video.muted = muted || !isActive;
    if (!shouldPlay) {
      video.pause();
      return;
    }
    void video.play().catch(() => {
      // Autoplay may be blocked until the first user gesture; keep the feed responsive.
    });
  }, [isActive, muted, paused, shouldPlay, src, mediaType]);

  useEffect(() => {
    const video = videoRef.current;
    return () => {
      if (!video) return;
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [src]);

  if (mediaKey && !safeSignedUrl && !failed) {
    return (
      <div
        className={`relative flex items-center justify-center overflow-hidden tu-skeleton ${className}`}
      >
        {safeThumbUrl && (
          <img
            src={safeThumbUrl}
            alt={alt}
            draggable={false}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover object-center opacity-80"
          />
        )}
      </div>
    );
  }

  if (mediaType === 'TEXT' && !src) {
    return (
      <div
        className={`flex items-center justify-center bg-gradient-to-br from-[#2a0a2e] via-[#12081c] to-[#1a0b33] px-8 py-12 text-center text-white ${className}`}
      >
        <p className="max-w-md font-display text-2xl font-extrabold leading-snug tracking-tight text-white drop-shadow-lg sm:text-3xl">
          {alt}
        </p>
      </div>
    );
  }

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-3 bg-gradient-to-br from-[#EC008C]/30 via-[#160D24] to-[#7C3AED]/30 p-4 text-center text-sm text-white/90 ${className}`}
      >
        <span className="line-clamp-3 font-medium">{alt}</span>
        {playbackError && (
          <span className="max-w-xs text-[11px] text-white/75">{playbackError}</span>
        )}
        {mediaKey && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setRetryNonce((n) => n + 1);
            }}
            className="pointer-events-auto rounded-full border border-[#FF2D95]/60 bg-[#FF2D95]/20 px-4 py-1.5 text-xs font-bold text-white hover:bg-[#FF2D95]/35 cursor-pointer"
          >
            Retry video
          </button>
        )}
      </div>
    );
  }

  const isPlayableVideo =
    mediaType === 'VIDEO' &&
    (Boolean(mediaKey && safeSignedUrl) ||
      (Boolean(safeDirectUrl) &&
        (safeDirectUrl!.startsWith('blob:') ||
          /\.(mp4|webm|mov)(\?|$)/i.test(safeDirectUrl!))));

  const handleVideoError = () => {
    if (mediaKey && !retriedRefresh) {
      setRetriedRefresh(true);
      void requestSignedPlaybackUrl(mediaKey, accessToken, {
        forceRefresh: true,
      }).then((res) => {
        if (res.ok) {
          setSignedMediaUrl(res.url);
        } else {
          setFailed(true);
        }
      });
      return;
    }
    setFailed(true);
  };

  if (isPlayableVideo) {
    const videoEl = (
      <video
        src={src}
        poster={safeThumbUrl}
        autoPlay={shouldPlay}
        loop
        muted={muted || !isActive}
        playsInline
        preload={preload}
        ref={videoRef}
        onError={handleVideoError}
        className={`object-cover object-center pointer-events-none select-none ${className}`}
      />
    );

    if (!ambientBackdrop) return videoEl;

    return (
      <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-black">
        {safeThumbUrl && (
          <img
            src={safeThumbUrl}
            alt=""
            aria-hidden="true"
            draggable={false}
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute inset-0 hidden h-full w-full scale-125 object-cover opacity-45 blur-2xl min-[601px]:block"
          />
        )}
        <div className="tu-video-stage-inner overflow-hidden bg-black">
          {videoEl}
        </div>
      </div>
    );
  }

  const imgEl = (
    <img
      src={src}
      alt={alt}
      draggable={false}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover object-center pointer-events-none select-none ${className}`}
    />
  );

  if (!ambientBackdrop) return imgEl;

  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-black">
      <img
        src={src}
        alt=""
        aria-hidden="true"
        draggable={false}
        referrerPolicy="no-referrer"
        className="pointer-events-none absolute inset-0 hidden h-full w-full scale-125 object-cover opacity-45 blur-2xl min-[601px]:block"
      />
      <div className="tu-video-stage-inner overflow-hidden bg-black">
        {imgEl}
      </div>
    </div>
  );
}
