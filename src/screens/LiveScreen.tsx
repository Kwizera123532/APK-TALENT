import {
  ArrowLeft,
  Eye,
  Gift,
  Radio,
  Search,
  Send,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useState } from 'react';
import {
  CreatorAvatar,
  CreatorBadgesRow,
  PostMediaGraphic,
} from '../components/MediaHelpers';
import type { AppStrings } from '../i18n/appStrings';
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
  onSelectStream: (streamId: string | null) => void;
  onStartLiveStream: (title: string, category: string) => void;
  onEndLiveStream: (streamId: string) => void;
  onSendLiveMessage: (streamId: string, text: string) => void;
  onSendGift: (stream: LiveStream, gift: VirtualGift) => void;
  onViewCreatorProfile: (uid: string) => void;
  onOpenFeed: () => void;
  onRequestGoLiveAuth?: () => void;
  onRequestGiftAuth?: (stream: LiveStream) => void;
}

const DISCOVER_TABS = ['Explore', 'Creators', 'Videos', 'Music', 'Dance', 'Live'];

export function LiveScreen({
  strings,
  currentUserId,
  isGuest = false,
  liveStreams,
  profiles,
  posts,
  activeStreamId,
  liveMessagesByStream,
  privateAccount,
  blockedUids,
  onSelectStream,
  onStartLiveStream,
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
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Music');
  const [chatDraft, setChatDraft] = useState('');
  const [showGiftSheet, setShowGiftSheet] = useState(false);

  const suspendedIds = new Set(
    profiles.filter((p) => p.suspended).map((p) => p.userId),
  );
  const activeStreams = liveStreams.filter(
    (s) =>
      s.status === 'LIVE' &&
      s.visibility === 'public' &&
      !blockedUids.includes(s.hostId) &&
      !suspendedIds.has(s.hostId),
  );
  const activeStream = activeStreamId
    ? activeStreams.find((s) => s.id === activeStreamId) ?? null
    : null;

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
          className="absolute inset-0 h-full w-full object-cover opacity-85"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/75 via-transparent to-black/95" />

        {/* Top Bar */}
        <div className="relative z-10 flex items-center justify-between gap-2 px-4 pt-3 pb-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => onSelectStream(null)}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-black/50 backdrop-blur-md hover:bg-black/70 cursor-pointer"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 rounded-full bg-black/50 py-1 pl-1 pr-3 backdrop-blur-md min-w-0">
              <CreatorAvatar name={activeStream.hostName} size={32} isLiveRing />
              <div className="min-w-0">
                <p className="truncate text-xs font-bold leading-tight">
                  {activeStream.hostName}
                </p>
                <p className="truncate text-[10px] text-[#ff79c6]">
                  ${activeStream.giftsTotalUsd.toFixed(2)} gifts
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#ec008c] px-2.5 py-1 text-[10px] font-bold">
              <Eye className="h-3 w-3" />
              {formatCompactCount(activeStream.viewerCount)}
            </span>
            {isHost && activeStream.status === 'LIVE' && (
              <button
                type="button"
                onClick={() => onEndLiveStream(activeStream.id)}
                className="rounded-full bg-[#f43f5e] px-3 py-1 text-[10px] font-bold cursor-pointer"
              >
                {strings.endBroadcast}
              </button>
            )}
          </div>
        </div>

        {/* Stream Title Pill */}
        <div className="relative z-10 px-4 mt-1">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-black/45 px-3 py-1 text-xs font-semibold text-white/95 backdrop-blur-md border border-white/10">
            <span className="h-1.5 w-1.5 rounded-full bg-[#ec008c] animate-pulse" />
            {activeStream.title}
          </span>
        </div>

        {/* Bottom Chat Stream + Input */}
        <div className="relative z-10 mt-auto flex flex-col gap-2 px-4 pb-24">
          <div className="max-h-[240px] space-y-1.5 overflow-y-auto pr-1">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`inline-block max-w-[90%] rounded-2xl px-3 py-1.5 text-xs backdrop-blur-md ${
                  m.gift
                    ? 'bg-gradient-to-r from-[#ec008c]/85 to-[#7c3aed]/85 border border-[#ff79c6]/50 font-semibold text-white'
                    : 'bg-black/50 text-white/95'
                }`}
              >
                <span className="mr-1.5 font-bold text-[#ff79c6]">
                  {m.senderName}
                </span>
                <span>{m.text}</span>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <input
              value={chatDraft}
              onChange={(e) => setChatDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && chatDraft.trim()) {
                  onSendLiveMessage(activeStream.id, chatDraft);
                  setChatDraft('');
                }
              }}
              placeholder={strings.sendMessageHint}
              className="flex-1 rounded-full border border-white/20 bg-black/55 px-4 py-2.5 text-xs text-white backdrop-blur-md outline-none focus:border-[#ec008c]"
            />
            <button
              type="button"
              onClick={() => {
                if (isGuest && onRequestGiftAuth) {
                  onRequestGiftAuth(activeStream);
                  return;
                }
                setShowGiftSheet(true);
              }}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-tr from-[#ec008c] to-[#9333ea] text-white tu-glow-pink cursor-pointer"
              aria-label={strings.sendGift}
            >
              <Gift className="h-5 w-5" />
            </button>
            <button
              type="button"
              disabled={!chatDraft.trim()}
              onClick={() => {
                onSendLiveMessage(activeStream.id, chatDraft);
                setChatDraft('');
              }}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[#ec008c] text-white disabled:opacity-40 cursor-pointer"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Gift Picker Sheet */}
        {showGiftSheet && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70">
            <div className="w-full max-w-[460px] space-y-4 rounded-t-3xl border border-[#a855f7]/35 bg-[#12091e] p-5 text-white">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-display text-lg font-bold">
                    {strings.sendGift}
                  </h3>
                  <p className="text-xs text-[#a89bb8]">
                    Wallet: ${(privateAccount?.walletBalanceUsd ?? 0).toFixed(2)} • 85% goes to creator (15% platform fee)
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
                      ${g.priceUsd.toFixed(2)}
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
    <div className="min-h-full w-full overflow-y-auto bg-black pb-28 text-white no-scrollbar">
      {/* Top Purple-Magenta Ambient Header */}
      <div className="tu-header-glow px-4 pt-5 pb-4">
        <div className="flex items-center justify-between gap-2">
          <h1 className="font-display text-2xl font-extrabold tracking-tight">
            Discover
          </h1>
          <button
            type="button"
            onClick={() => {
              if (isGuest && onRequestGoLiveAuth) {
                onRequestGoLiveAuth();
                return;
              }
              setShowGoLive(true);
            }}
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

        {/* Category Filter Pills (Matching Screenshot_2026-12-25_145140) */}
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
      </div>

      {/* 2-Column Active Creators / Streams Grid (Matching Screenshot_2026-12-25_145140) */}
      <div className="px-4 pt-4">
        <h2 className="font-display text-sm font-bold text-white mb-3">
          {selectedTab === 'Videos' ? 'Trending Videos' : 'Active Creators'}
        </h2>

        {selectedTab === 'Videos' ? (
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
                  localDrawableKey={post.localDrawableKey}
                  alt={post.caption}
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

      {/* Go Live Sheet */}
      {showGoLive && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 sm:items-center sm:p-4">
          <div className="w-full max-w-md space-y-4 rounded-t-3xl border border-[#a855f7]/35 bg-[#12091e] p-5 text-white sm:rounded-3xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-bold">{strings.goLive}</h3>
              <button
                type="button"
                onClick={() => setShowGoLive(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={strings.liveTitleHint}
              className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-4 py-3 text-sm text-white outline-none focus:border-[#ec008c]"
            />
            <div className="flex flex-wrap gap-2">
              {['Music', 'Dance', 'Sports', 'Comedy', 'Chat'].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-bold cursor-pointer ${
                    category === cat
                      ? 'bg-[#ec008c] text-white'
                      : 'bg-white/10 text-white/75'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                onStartLiveStream(title || 'Talent Unbound Live Show', category);
                setTitle('');
                setShowGoLive(false);
              }}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#ec008c] font-display text-sm font-bold text-white tu-glow-pink cursor-pointer"
            >
              <Radio className="h-4 w-4" />
              <span>{strings.startBroadcast}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
