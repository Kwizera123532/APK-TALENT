import {
  ArrowLeft,
  ChevronRight,
  Eye,
  Gamepad2,
  Gift,
  Heart,
  HelpCircle,
  MonitorUp,
  Radio,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Smile,
  Video,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  CreatorAvatar,
  CreatorBadgesRow,
  PostMediaGraphic,
} from '../components/MediaHelpers';
import type { AppStrings } from '../i18n/appStrings';
import { getFeatureGates } from '../lib/supabaseConfig';
import {
  GIFT_CATALOG,
  type LiveMessage,
  type LiveStream,
  type PrivateAccount,
  type PublicProfile,
  type SocialPost,
  type VirtualGift,
} from '../types/talent';
import {
  toSafePublicCreator,
  type SafePublicCreator,
} from '../utils/guestAccess';
import { formatCompactCount } from '../utils/securityUtils';
import type { LiveBroadcastMode } from './LiveStudio';

interface FloatingHeart {
  id: number;
  color: string;
  drift: string;
  size: number;
}

interface LiveScreenProps {
  strings: AppStrings;
  currentUserId: string;
  isGuest?: boolean;
  liveStreams: LiveStream[];
  profiles: PublicProfile[];
  posts: SocialPost[];
  activeStreamId: string | null;
  liveMessagesByStream: Record<string, LiveMessage[]>;
  privateAccount: PrivateAccount | null;
  blockedUids: string[];
  supabaseAccessToken?: string | null;
  onSelectStream: (streamId: string | null) => void;
  onStartLiveStream: (title: string, category: string) => void;
  onOpenLiveStudio?: (mode: LiveBroadcastMode, title?: string) => void;
  onEndLiveStream: (streamId: string) => void;
  onSendLiveMessage: (streamId: string, text: string) => void;
  onSendGift: (stream: LiveStream, gift: VirtualGift) => void;
  onViewCreatorProfile: (uid: string) => void;
  onOpenFeed: () => void;
  onRequestGoLiveAuth?: () => void;
  onRequestGiftAuth?: (stream: LiveStream) => void;
}

const DISCOVER_TABS = ['Explore', 'Creators', 'Videos', 'Music', 'Dance', 'Live'];
const QUICK_EMOJIS = ['🔥', '💜', '👏', '🎉', '❤️', '🙌'];
const HEART_COLORS = ['#ec008c', '#a855f7', '#ff3ba7', '#9333ea', '#f472b6'];

const GO_LIVE_MODES: {
  id: LiveBroadcastMode;
  title: string;
  subtitle: string;
  tileBg: string;
  iconColor: string;
  Icon: typeof Video;
}[] = [
  {
    id: 'camera',
    title: 'Camera',
    subtitle: 'Go live using your camera',
    tileBg: 'bg-[#7c3aed]/28 border border-[#a855f7]/35',
    iconColor: 'text-[#e9d5ff]',
    Icon: Video,
  },
  {
    id: 'game',
    title: 'Game Streaming',
    subtitle: 'Stream your games',
    tileBg: 'bg-[#4f46e5]/28 border border-[#818cf8]/35',
    iconColor: 'text-[#c7d2fe]',
    Icon: Gamepad2,
  },
  {
    id: 'screen',
    title: 'Screen Share',
    subtitle: 'Share your screen',
    tileBg: 'bg-[#c026d3]/28 border border-[#e879f9]/35',
    iconColor: 'text-[#fae8ff]',
    Icon: MonitorUp,
  },
];

export function LiveScreen({
  strings,
  currentUserId,
  isGuest = false,
  liveStreams,
  profiles,
  posts,
  activeStreamId,
  liveMessagesByStream,
  blockedUids,
  supabaseAccessToken = null,
  onSelectStream,
  onStartLiveStream,
  onOpenLiveStudio,
  onEndLiveStream,
  onSendLiveMessage,
  onSendGift,
  onViewCreatorProfile,
  onOpenFeed,
  onRequestGoLiveAuth,
  onRequestGiftAuth,
}: LiveScreenProps) {
  const [query, setQuery] = useState('');
  const [selectedTab, setSelectedTab] = useState('Explore');
  const [showGoLive, setShowGoLive] = useState(false);
  const [liveMode, setLiveMode] = useState<LiveBroadcastMode>('camera');
  const [showLiveHelp, setShowLiveHelp] = useState(false);
  const [title, setTitle] = useState('');
  const [chatDraft, setChatDraft] = useState('');
  const [showGiftSheet, setShowGiftSheet] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [floatingHearts, setFloatingHearts] = useState<FloatingHeart[]>([]);

  useEffect(() => {
    if (floatingHearts.length === 0) return;
    const timer = setTimeout(() => {
      setFloatingHearts((prev) => prev.slice(1));
    }, 1900);
    return () => clearTimeout(timer);
  }, [floatingHearts]);

  const spawnHeart = () => {
    const id = Date.now() + Math.floor(Math.random() * 10000);
    const color = HEART_COLORS[id % HEART_COLORS.length];
    const drift = `${((id % 5) - 2) * 8}px`;
    const size = 22 + (id % 10);
    setFloatingHearts((prev) => [...prev.slice(-12), { id, color, drift, size }]);
  };

  const featureGates = getFeatureGates();
  const suspendedIds = new Set(
    profiles.filter((p) => p.suspended).map((p) => p.userId),
  );
  const activeStreams = (featureGates.liveStreamingEnabled ? liveStreams : []).filter(
    (s) =>
      s.status === 'LIVE' &&
      s.visibility === 'public' &&
      !blockedUids.includes(s.hostId) &&
      !suspendedIds.has(s.hostId),
  );
  const activeStream = activeStreamId
    ? activeStreams.find((s) => s.id === activeStreamId) ?? null
    : null;


  // --- FULL-SCREEN ACTIVE LIVE ROOM (Matches Showcase Panel 6) ---
  if (activeStream) {
    const messages = liveMessagesByStream[activeStream.id] ?? [];
    const isHost = activeStream.hostId === currentUserId;

    return (
      <div className="relative flex h-full w-full flex-col overflow-hidden bg-black text-white">
        {/* Background Live Stage */}
        <PostMediaGraphic
          mediaUrl={null}
          localDrawableKey={activeStream.localDrawableKey || 'img_live_stage'}
          alt={activeStream.title}
          className="absolute inset-0 h-full w-full object-cover opacity-90"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/70 via-transparent to-black/92" />

        {/* Top Bar: LIVE badge + Viewer count + Close X */}
        <div className="tu-safe-header relative z-10 flex items-center justify-between gap-2 pb-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#ec008c] px-3 py-1 text-[11px] font-extrabold tracking-wide text-white tu-glow-pink">
              <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
              LIVE
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-md border border-white/10 tabular-nums">
              <Eye className="h-3.5 w-3.5 text-white/90" />
              {formatCompactCount(activeStream.viewerCount)}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isHost && activeStream.status === 'LIVE' && (
              <button
                type="button"
                onClick={() => onEndLiveStream(activeStream.id)}
                className="rounded-full bg-[#f43f5e] px-3 py-1.5 text-[10px] font-bold text-white cursor-pointer"
              >
                {strings.endBroadcast}
              </button>
            )}
            <button
              type="button"
              onClick={() => onSelectStream(null)}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md hover:bg-black/75 cursor-pointer"
              aria-label="Leave LIVE"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Host Pill */}
        <div className="relative z-10 flex items-center gap-2 px-4 mt-1">
          <button
            type="button"
            onClick={() => onViewCreatorProfile(activeStream.hostId)}
            className="flex items-center gap-2 rounded-full bg-black/45 py-1 pl-1 pr-3 backdrop-blur-md border border-white/10 max-w-[min(260px,calc(100vw-88px))] cursor-pointer"
          >
            <CreatorAvatar
              name={activeStream.hostName}
              avatarUrl={
                profiles.find((p) => p.userId === activeStream.hostId)?.avatarUrl
              }
              size={28}
              isLiveRing
            />
            <div className="min-w-0 text-left">
              <p className="truncate text-[11px] font-bold leading-tight text-white">
                {activeStream.hostName}
              </p>
              <p className="truncate text-[9px] text-[#ff79c6]">
                {activeStream.title} · ${activeStream.giftsTotalUsd.toFixed(2)}
              </p>
            </div>
          </button>
        </div>

        {!featureGates.liveStreamingEnabled && (
          <div className="relative z-10 mx-4 mt-2 rounded-xl border border-[#ffb800]/35 bg-black/70 px-3 py-1.5 text-[10px] text-[#fde68a] backdrop-blur-md">
            Live streaming server not connected — local room preview only. Paid gifts stay paused until providers are verified.
          </div>
        )}

        {/* Bottom Overlay: Scrolling Comments Left + Floating Hearts Right */}
        <div className="relative z-10 mt-auto flex flex-col gap-3 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <div className="flex items-end justify-between gap-3">
            {/* Live Comments Stack */}
            <div className="flex-1 max-h-[210px] space-y-2 overflow-y-auto pr-1 no-scrollbar">
              {messages.length === 0 ? (
                <p className="inline-block rounded-2xl bg-black/45 px-3 py-1.5 text-[11px] text-white/75 backdrop-blur-sm">
                  Welcome to {activeStream.hostName}&apos;s LIVE. Say hello!
                </p>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex items-start gap-2 max-w-[96%] rounded-2xl px-2.5 py-1.5 text-xs backdrop-blur-md ${
                      m.gift
                        ? 'bg-gradient-to-r from-[#ec008c]/85 to-[#7c3aed]/85 border border-[#ff79c6]/45 text-white'
                        : 'bg-black/45 text-white/95'
                    }`}
                  >
                    <CreatorAvatar
                      name={m.senderName}
                      avatarUrl={
                        profiles.find((p) => p.userId === m.senderId)?.avatarUrl
                      }
                      size={22}
                    />
                    <div className="min-w-0 leading-snug">
                      <span className="mr-1.5 font-bold text-[#fde68a]">
                        {m.senderName}
                      </span>
                      <span className="break-words text-white/95">{m.text}</span>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Floating Heart Burst Column (Showcase Panel 6) */}
            <div className="relative flex w-14 flex-col items-center justify-end pb-1">
              <div className="pointer-events-none absolute bottom-12 right-1 h-44 w-12 overflow-visible">
                {floatingHearts.map((h) => (
                  <Heart
                    key={h.id}
                    className="animate-tu-heart absolute bottom-0 right-1 drop-shadow-lg"
                    style={
                      {
                        color: h.color,
                        fill: h.color,
                        width: h.size,
                        height: h.size,
                        '--tu-drift': h.drift,
                      } as React.CSSProperties
                    }
                  />
                ))}
              </div>
              <div className="flex flex-col items-center gap-1.5">
                <span className="h-3.5 w-3.5 rounded-full bg-[#a855f7]/60 blur-[1px]" />
                <button
                  type="button"
                  onClick={spawnHeart}
                  className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-tr from-[#ec008c] to-[#9333ea] text-white shadow-lg tu-glow-pink active:scale-125 transition cursor-pointer"
                  aria-label="Send heart reaction"
                >
                  <Heart className="h-5 w-5 fill-white" />
                </button>
              </div>
            </div>
          </div>

          {/* Quick Emoji Strip */}
          {showEmojiPicker && (
            <div className="flex items-center justify-around rounded-2xl border border-[#a855f7]/30 bg-[#12091e]/95 px-2 py-2 backdrop-blur-md">
              {QUICK_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => {
                    setChatDraft((d) => `${d}${em}`);
                    setShowEmojiPicker(false);
                  }}
                  className="flex h-9 w-9 items-center justify-center rounded-xl text-xl hover:bg-white/10 cursor-pointer"
                >
                  {em}
                </button>
              ))}
            </div>
          )}

          {/* Bottom Input Bar: Add a comment... + Emoji + Pink Square Gift Button */}
          <div className="flex items-center gap-2">
            <div className="flex flex-1 items-center gap-2 rounded-full border border-white/15 bg-[#12091e]/85 pl-4 pr-1.5 py-1.5 backdrop-blur-md focus-within:border-[#ec008c]">
              <input
                value={chatDraft}
                onChange={(e) => setChatDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && chatDraft.trim()) {
                    onSendLiveMessage(activeStream.id, chatDraft);
                    setChatDraft('');
                  }
                }}
                placeholder="Add a comment..."
                className="flex-1 bg-transparent text-xs text-white placeholder-white/55 outline-none min-w-0"
              />
              {chatDraft.trim() ? (
                <button
                  type="button"
                  onClick={() => {
                    onSendLiveMessage(activeStream.id, chatDraft);
                    setChatDraft('');
                  }}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#ec008c] text-white cursor-pointer"
                  aria-label="Send comment"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowEmojiPicker((v) => !v)}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white/75 hover:bg-white/10 cursor-pointer"
                  aria-label="Emoji"
                >
                  <Smile className="h-5 w-5" />
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={!featureGates.livePaymentsEnabled}
              onClick={() => {
                if (!featureGates.livePaymentsEnabled) return;
                if (isGuest && onRequestGiftAuth) {
                  onRequestGiftAuth(activeStream);
                  return;
                }
                setShowGiftSheet(true);
              }}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-tr from-[#ec008c] to-[#ff2aa3] text-white tu-glow-pink active:scale-95 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              aria-label={strings.sendGift}
            >
              <Gift className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Gift Picker Sheet */}
        {showGiftSheet && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70">
            <div className="tu-modal-sheet w-full max-w-[480px] space-y-4 overflow-y-auto border border-[#a855f7]/35 bg-[#12091e] p-5 text-white">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-display text-lg font-bold">
                    {strings.sendGift}
                  </h3>
                  <p className="text-xs text-[#a89bb8]">
                    {featureGates.livePaymentsEnabled ? 'Creator gifts are processed through the verified coin wallet.' : 'Paid gifts are paused until secure wallet transactions are enabled.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGiftSheet(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                {GIFT_CATALOG.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      onSendGift(activeStream, g);
                      setShowGiftSheet(false);
                    }}
                    className="flex flex-col items-center gap-1 rounded-2xl border border-[#a855f7]/25 bg-[#1b0f2c] p-3 transition hover:border-[#ec008c] cursor-pointer"
                  >
                    <span className="text-2xl">{g.emoji}</span>
                    <span className="text-[11px] font-bold">{g.name}</span>
                    <span className="text-[10px] font-semibold text-[#ff79c6]">
                      ${Math.round(g.priceUsd * 100).toLocaleString()} coins
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // --- FULL-SCREEN GO LIVE SETUP (Matches Showcase Panel 4) ---
  if (showGoLive) {
    return (
      <div className="tu-scroll-page flex h-full w-full flex-col bg-black text-white no-scrollbar">
        {/* Top Bar: Back + Go LIVE + Help ? */}
        <header className="tu-safe-header flex shrink-0 items-center justify-between pb-2">
          <button
            type="button"
            onClick={() => {
              setShowGoLive(false);
              setShowLiveHelp(false);
            }}
            className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 cursor-pointer"
            aria-label="Back"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="font-display text-lg font-extrabold tracking-tight text-white">
            Go LIVE
          </h1>
          <button
            type="button"
            onClick={() => setShowLiveHelp((v) => !v)}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white/90 hover:bg-white/20 cursor-pointer"
            aria-label="LIVE Help"
          >
            <HelpCircle className="h-5 w-5" />
          </button>
        </header>

        {showLiveHelp && (
          <div className="mx-4 mb-2 rounded-2xl border border-[#a855f7]/35 bg-[#140a22] p-3.5 text-xs text-[#d8c8eb] space-y-1">
            <p className="font-bold text-white">LIVE Streaming Guide</p>
            <p>
              Select <span className="text-[#ff79c6] font-semibold">Camera</span> for live video/audio performance,{' '}
              <span className="text-[#c7d2fe] font-semibold">Game Streaming</span> for gameplay + mic, or{' '}
              <span className="text-[#e879f9] font-semibold">Screen Share</span> for tutorials and workshops.
            </p>
          </div>
        )}

        {/* Glowing Neon Camera / LIVE Emblem Hero */}
        <div className="tu-live-emblem-glow relative mx-auto mt-2 flex h-44 w-full max-w-[300px] items-center justify-center">
          <svg
            viewBox="0 0 220 170"
            className="h-40 w-52 drop-shadow-[0_0_28px_rgba(236,0,140,0.62)]"
            fill="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="tuCamBody" x1="20" y1="20" x2="200" y2="145" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#a855f7" />
                <stop offset="55%" stopColor="#7c3aed" />
                <stop offset="100%" stopColor="#ec008c" />
              </linearGradient>
              <linearGradient id="tuCamLens" x1="70" y1="36" x2="150" y2="120" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#ec008c" />
                <stop offset="100%" stopColor="#6d28d9" />
              </linearGradient>
            </defs>
            {/* Outer glowing rings */}
            <circle cx="110" cy="76" r="64" stroke="#a855f7" strokeOpacity="0.28" strokeWidth="2" />
            <circle cx="110" cy="76" r="52" stroke="#ec008c" strokeOpacity="0.35" strokeWidth="2" />
            {/* Camera silhouette */}
            <rect x="46" y="42" width="128" height="72" rx="26" fill="url(#tuCamBody)" fillOpacity="0.92" stroke="#f5d0fe" strokeOpacity="0.35" strokeWidth="2" />
            <path d="M168 64L194 49C198 47 202 50 202 54V102C202 106 198 109 194 107L168 92V64Z" fill="#c026d3" fillOpacity="0.9" />
            <path d="M52 64L26 49C22 47 18 50 18 54V102C18 106 22 109 26 107L52 92V64Z" fill="#7c3aed" fillOpacity="0.82" />
            {/* Inner lens */}
            <circle cx="110" cy="78" r="24" fill="#12091e" stroke="#f0abfc" strokeWidth="2.5" />
            <circle cx="110" cy="78" r="14" fill="url(#tuCamLens)" />
            <circle cx="104" cy="72" r="4" fill="#ffffff" fillOpacity="0.7" />
            {/* Floating LIVE pill badge */}
            <rect x="74" y="106" width="72" height="32" rx="16" fill="#ec008c" />
            <circle cx="91" cy="122" r="4" fill="#ffffff" />
            <text
              x="116"
              y="127"
              textAnchor="middle"
              fill="#ffffff"
              fontSize="14"
              fontWeight="800"
              fontFamily="Outfit, sans-serif"
              letterSpacing="1"
            >
              LIVE
            </text>
          </svg>
        </div>

        {/* Heading */}
        <div className="px-6 text-center">
          <h2 className="font-display text-[26px] font-extrabold tracking-tight text-white">
            Start Your LIVE
          </h2>
          <p className="mt-1 text-sm text-[#c4b5d8]">
            Connect with your audience in real-time
          </p>
        </div>

        {!featureGates.liveStreamingEnabled && (
          <div className="mx-5 mt-3 rounded-2xl border border-[#ffb800]/30 bg-[#ffb800]/10 px-3.5 py-2 text-[11px] text-[#fde68a]">
            LiveKit broadcast server is not configured yet. Going live runs local camera/studio preview only.
          </div>
        )}

        {/* Optional Stream Title Input */}
        <div className="mt-4 px-5">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={strings.liveTitleHint || 'Add a LIVE title (optional)...'}
            className="w-full rounded-2xl border border-[#a855f7]/25 bg-[#140b22] px-4 py-3 text-sm text-white placeholder-[#9382aa] outline-none focus:border-[#ec008c]"
          />
        </div>

        {/* 3 Mode Selection Cards (Matches Showcase Panel 4) */}
        <div className="mt-4 space-y-2.5 px-5">
          {GO_LIVE_MODES.map((mode) => {
            const selected = liveMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => setLiveMode(mode.id)}
                className={`flex w-full items-center gap-3.5 rounded-2xl px-4 py-3.5 text-left transition cursor-pointer ${
                  selected
                    ? 'border border-[#ec008c]/85 bg-gradient-to-r from-[#241038] to-[#1a0b29] shadow-[0_0_22px_rgba(236,0,140,0.25)]'
                    : 'border border-[#a855f7]/20 bg-[#12091e] hover:border-[#a855f7]/45'
                }`}
              >
                <span
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${mode.tileBg}`}
                >
                  <mode.Icon className={`h-5 w-5 ${mode.iconColor}`} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-display text-sm font-bold text-white">
                    {mode.title}
                  </p>
                  <p className="text-xs text-[#a89bb8]">{mode.subtitle}</p>
                </div>
                <ChevronRight
                  className={`h-5 w-5 shrink-0 ${
                    selected ? 'text-[#ff79c6]' : 'text-[#7c6f8e]'
                  }`}
                />
              </button>
            );
          })}
        </div>

        {/* Primary CTA: Start LIVE */}
        <div className="mt-5 px-5 space-y-3">
          <button
            type="button"
            disabled={!featureGates.liveStreamingEnabled}
            onClick={() => {
              if (!featureGates.liveStreamingEnabled) return;
              if (isGuest && onRequestGoLiveAuth) {
                onRequestGoLiveAuth();
                return;
              }
              if (onOpenLiveStudio) {
                setShowGoLive(false);
                onOpenLiveStudio(liveMode, title.trim() || undefined);
                setTitle('');
              } else {
                const defaultCat = liveMode === 'game' ? 'Gaming' : 'Music';
                onStartLiveStream(title.trim() || 'Talent Unbound Live Show', defaultCat);
                setTitle('');
                setShowGoLive(false);
              }
            }}
            className="flex h-13 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#ec008c] to-[#ff1b99] font-display text-base font-extrabold text-white tu-glow-pink transition hover:brightness-110 active:scale-[0.98] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Radio className="h-5 w-5" />
            <span>Start LIVE</span>
          </button>

          {!featureGates.liveStreamingEnabled && (
            <p className="rounded-xl border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-center text-[11px] text-amber-200">LIVE is paused until the LiveKit broadcast connection is configured and tested. No fake broadcasts or viewer counts are shown.</p>
          )}
          <p className="flex items-center justify-center gap-1.5 text-center text-xs text-[#a89bb8]">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#a855f7]" />
            <span>You must have an account to go live</span>
          </p>
        </div>
      </div>
    );
  }

  // --- DISCOVER & LIVE HUB ---
  const normalizedQ = query.trim().toLowerCase();
  const visibleProfiles = profiles
    .filter((p) => !p.suspended && !blockedUids.includes(p.userId))
    .map((p) => toSafePublicCreator(p))
    .filter((p): p is SafePublicCreator => p !== null)
    .filter((p) => {
      if (normalizedQ) {
        return (
          p.displayName.toLowerCase().includes(normalizedQ) ||
          p.handle.toLowerCase().includes(normalizedQ) ||
          (p.category ?? '').toLowerCase().includes(normalizedQ)
        );
      }
      if (selectedTab === 'Explore' || selectedTab === 'Creators' || selectedTab === 'Live') {
        return true;
      }
      return (p.category ?? '').toLowerCase() === selectedTab.toLowerCase();
    });

  const visiblePosts = posts.filter((p) => {
    if (p.visibility !== 'public') return false;
    if (blockedUids.includes(p.authorId) || suspendedIds.has(p.authorId)) return false;
    if (normalizedQ) {
      const hashtagMatch = (p.hashtags ?? []).some((tag) =>
        tag.toLowerCase().includes(normalizedQ),
      );
      return (
        p.caption.toLowerCase().includes(normalizedQ) ||
        p.authorName.toLowerCase().includes(normalizedQ) ||
        p.authorHandle.toLowerCase().includes(normalizedQ) ||
        p.category.toLowerCase().includes(normalizedQ) ||
        hashtagMatch
      );
    }
    if (selectedTab === 'Explore' || selectedTab === 'Videos') return true;
    return p.category.toLowerCase() === selectedTab.toLowerCase();
  });

  return (
    <div className="tu-scroll-page h-full w-full bg-black text-white no-scrollbar">
      {/* Top Purple-Magenta Ambient Header */}
      <div className="tu-header-glow tu-safe-header pb-4">
        <div className="flex items-center justify-between gap-2">
          <h1 className="font-display text-2xl font-extrabold tracking-tight">
            Discover
          </h1>
          <button
            type="button"
            onClick={() => setShowGoLive(true)}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#ec008c] px-3.5 py-1.5 text-xs font-bold text-white tu-glow-pink cursor-pointer"
          >
            <Radio className="h-3.5 w-3.5" />
            <span>{strings.goLive}</span>
          </button>
        </div>

        {/* Rounded Pill Search Input */}
        <div className="mt-4 flex items-center gap-2">
          <div className="flex flex-1 items-center gap-2 rounded-full border border-[#a855f7]/30 bg-white/10 px-4 py-2.5 backdrop-blur-md">
            <Search className="h-4 w-4 shrink-0 text-white/60" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search creators, #hashtags, videos..."
              className="w-full bg-transparent text-sm text-white placeholder-white/50 outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setSelectedTab(selectedTab === 'Live' ? 'Explore' : 'Live')}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-[#a855f7]/30 bg-white/10 text-white backdrop-blur-md cursor-pointer"
            aria-label="Filter"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
        </div>

        {/* Category Filter Pills */}
        <div className="mt-3.5 flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {DISCOVER_TABS.map((tab) => {
            const active = selectedTab === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setSelectedTab(tab)}
                className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-bold transition cursor-pointer ${
                  active
                    ? 'bg-[#ec008c] text-white tu-glow-pink'
                    : 'bg-white/10 text-white/80 hover:bg-white/20'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Now Horizontal Avatar Row */}
      <div className="px-4 pt-3">
        <div className="flex items-center justify-between mb-2.5">
          <h2 className="font-display text-sm font-bold text-white">
            {strings.liveNow}
          </h2>
          <span className="text-[11px] font-semibold text-[#ff79c6]">
            {activeStreams.length} LIVE
          </span>
        </div>
        {activeStreams.length === 0 ? (
          <div className="rounded-2xl border border-[#a855f7]/20 bg-[#12091e] px-4 py-4 flex items-center justify-between gap-3">
            <p className="text-xs text-[#a89bb8]">
              No live broadcasts right now.
            </p>
            <button
              type="button"
              onClick={() => setShowGoLive(true)}
              className="shrink-0 rounded-full bg-[#ec008c]/20 border border-[#ec008c]/45 px-3 py-1 text-[11px] font-bold text-[#ff79c6] hover:bg-[#ec008c] hover:text-white transition cursor-pointer"
            >
              Go LIVE
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-3.5 overflow-x-auto no-scrollbar pb-2">
            {activeStreams.map((stream) => (
              <button
                key={stream.id}
                type="button"
                onClick={() => onSelectStream(stream.id)}
                className="flex shrink-0 flex-col items-center gap-1.5 cursor-pointer"
              >
                <div className="relative">
                  <CreatorAvatar
                    name={stream.hostName}
                    avatarUrl={
                      profiles.find((p) => p.userId === stream.hostId)?.avatarUrl
                    }
                    size={56}
                    isLiveRing
                  />
                  <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-[#ec008c] px-1.5 py-[1px] text-[8px] font-extrabold text-white">
                    LIVE
                  </span>
                </div>
                <span className="max-w-[66px] truncate text-[11px] font-medium text-white/90">
                  {stream.hostName.split(' ')[0]}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 2-Column Active Creators / Streams Grid */}
      <div className="px-4 pt-4">
        <h2 className="font-display text-sm font-bold text-white mb-3">
          {selectedTab === 'Videos' ? 'Trending Videos' : 'Active Creators'}
        </h2>

        {selectedTab === 'Videos' ? (
          visiblePosts.length === 0 ? (
            <div className="rounded-2xl border border-[#a855f7]/20 bg-[#12091e] px-4 py-10 text-center text-xs text-[#a89bb8]">
              No videos published yet.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {visiblePosts.map((post) => (
                <button
                  key={post.id}
                  type="button"
                  onClick={onOpenFeed}
                  className="relative aspect-[3/4] overflow-hidden rounded-[22px] border border-[#a855f7]/25 bg-[#12091e] text-left cursor-pointer"
                >
                  <PostMediaGraphic
                    mediaUrl={post.mediaUrl}
                    mediaKey={post.mediaKey ?? null}
                    thumbnailKey={post.thumbnailKey ?? null}
                    accessToken={supabaseAccessToken}
                    mediaType={post.mediaType}
                    localDrawableKey={post.localDrawableKey}
                    alt={post.caption}
                    isActive={false}
                    preload="metadata"
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-transparent to-transparent" />
                  <div className="absolute bottom-3 left-3 right-3">
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#ff79c6]">
                      <Eye className="h-3 w-3" />
                      {formatCompactCount(post.viewsCount)}
                    </span>
                    <p className="truncate font-display text-xs font-bold text-white">
                      {post.authorName}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )
        ) : visibleProfiles.length === 0 ? (
          <div className="rounded-2xl border border-[#a855f7]/20 bg-[#12091e] px-4 py-10 text-center text-xs text-[#a89bb8]">
            No creators yet.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {visibleProfiles.map((creator) => {
              const creatorLive = activeStreams.find(
                (s) => s.hostId === creator.userId,
              );
              return (
                <button
                  key={creator.userId}
                  type="button"
                  onClick={() =>
                    creatorLive
                      ? onSelectStream(creatorLive.id)
                      : onViewCreatorProfile(creator.userId)
                  }
                  className="relative aspect-[3/4] overflow-hidden rounded-[22px] border border-[#a855f7]/25 bg-[#12091e] text-left cursor-pointer group"
                >
                  <img
                    src={creator.avatarUrl || '/images/img_hero_creator.jpg'}
                    alt={creator.displayName}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#ec008c]/85 via-black/15 to-transparent opacity-90" />
                  <div className="absolute bottom-3 left-3 right-3">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          creatorLive ? 'bg-white animate-pulse' : 'bg-[#10d981]'
                        }`}
                      />
                      <span className="text-[10px] font-bold text-white/95">
                        {creatorLive ? 'LIVE' : 'Active'}
                      </span>
                    </div>
                    <p className="mt-0.5 flex items-center truncate font-display text-sm font-extrabold text-white">
                      <span className="truncate">{creator.displayName}</span>
                      <CreatorBadgesRow
                        verified={creator.verified}
                        monetized={false}
                        hideMonetized
                      />
                    </p>
                    <p className="text-[10px] text-white/85 tabular-nums">
                      {formatCompactCount(creator.followersCount)} followers
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
