import {
  ArrowLeft,
  Bell,
  Heart,
  Lock,
  MessageCircle,
  Radio,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { useState } from 'react';
import { CreatorAvatar } from '../components/MediaHelpers';
import type { AppStrings } from '../i18n/appStrings';
import type {
  AppNotification,
  ChatMessage,
  Conversation,
  PublicProfile,
} from '../types/talent';

interface ChatScreenProps {
  strings: AppStrings;
  currentUserId: string;
  initialSubTab?: 'chats' | 'notifications' | 'messages';
  conversations: Conversation[];
  notifications: AppNotification[];
  profiles: PublicProfile[];
  blockedUids: string[];
  activeConversationId: string | null;
  chatMessagesByConv: Record<string, ChatMessage[]>;
  pushEnabled: boolean;
  onTogglePush: (enabled: boolean) => void;
  onMarkNotificationRead: (notifId: string) => void;
  onSelectConversation: (convId: string | null) => void;
  onStartChatWith: (creator: PublicProfile) => void;
  onSendMessage: (conv: Conversation, text: string) => void;
  onBack?: () => void;
}

function relativeTime(ts: number): string {
  const diffSec = Math.max(1, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h`;
  return `${Math.floor(diffSec / 86400)}d`;
}

export function ChatScreen({
  strings,
  currentUserId,
  initialSubTab = 'chats',
  conversations,
  notifications,
  profiles,
  blockedUids,
  activeConversationId,
  chatMessagesByConv,
  pushEnabled,
  onTogglePush,
  onMarkNotificationRead,
  onSelectConversation,
  onStartChatWith,
  onSendMessage,
  onBack,
}: ChatScreenProps) {
  const [subTab, setSubTab] = useState<'chats' | 'notifications' | 'messages'>(
    initialSubTab,
  );
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');

  const myConvs = conversations.filter(
    (c) =>
      c.memberUids.includes(currentUserId) &&
      !c.memberUids.some((id) => id !== currentUserId && blockedUids.includes(id)),
  );
  const unreadNotifs = notifications.filter((n) => !n.read).length;
  const unreadChats = myConvs.reduce((acc, c) => acc + (c.unreadCount ?? 0), 0);

  const activeConv = activeConversationId
    ? myConvs.find((c) => c.id === activeConversationId) ?? null
    : null;

  if (activeConv) {
    const otherId =
      activeConv.participantAId === currentUserId
        ? activeConv.participantBId
        : activeConv.participantAId;
    const otherName =
      activeConv.participantAId === currentUserId
        ? activeConv.participantBName
        : activeConv.participantAName;
    const otherProfile = profiles.find((p) => p.userId === otherId);
    const messages = chatMessagesByConv[activeConv.id] ?? [];

    return (
      <div className="flex h-full w-full flex-col bg-black text-white">
        {/* Thread Header */}
        <div className="tu-header-glow flex items-center gap-3 px-4 pt-4 pb-3 border-b border-white/10">
          <button
            type="button"
            onClick={() => onSelectConversation(null)}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-black/40 hover:bg-white/15 cursor-pointer"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <CreatorAvatar
            name={otherName}
            avatarUrl={otherProfile?.avatarUrl}
            size={38}
          />
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-sm font-bold text-white">
              {otherName}
            </p>
            <p className="flex items-center gap-1 text-[10px] text-[#ff79c6]">
              <Lock className="h-2.5 w-2.5" />
              <span>End-to-end secured chat</span>
            </p>
          </div>
        </div>

        {/* Messages Scroll Area */}
        <div className="flex-1 space-y-2.5 overflow-y-auto px-4 py-4 no-scrollbar">
          {messages.map((m) => {
            const mine = m.senderId === currentUserId;
            return (
              <div
                key={m.id}
                className={`flex ${mine ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[78%] rounded-2xl px-3.5 py-2.5 text-sm leading-snug ${
                    mine
                      ? 'bg-gradient-to-r from-[#ec008c] to-[#9333ea] text-white rounded-br-sm'
                      : 'bg-[#1a1029] border border-[#a855f7]/20 text-white/95 rounded-bl-sm'
                  }`}
                >
                  <p>{m.text}</p>
                  <p
                    className={`mt-1 text-[9px] text-right ${
                      mine ? 'text-white/75' : 'text-[#a89bb8]'
                    }`}
                  >
                    {relativeTime(m.createdAt)}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Composer */}
        <div className="flex items-center gap-2 border-t border-white/10 bg-[#0b0514] px-4 pt-3 pb-24">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && draft.trim()) {
                onSendMessage(activeConv, draft);
                setDraft('');
              }
            }}
            placeholder={strings.sendMessageHint}
            className="flex-1 rounded-full border border-[#a855f7]/30 bg-[#180e26] px-4 py-2.5 text-sm text-white placeholder-[#a89bb8] outline-none focus:border-[#ec008c]"
          />
          <button
            type="button"
            disabled={!draft.trim()}
            onClick={() => {
              onSendMessage(activeConv, draft);
              setDraft('');
            }}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[#ec008c] text-white disabled:opacity-40 tu-glow-pink cursor-pointer"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  const normalizedQ = search.trim().toLowerCase();
  const filteredConvs = myConvs.filter((c) => {
    const otherName =
      c.participantAId === currentUserId ? c.participantBName : c.participantAName;
    if (!normalizedQ) return true;
    return (
      otherName.toLowerCase().includes(normalizedQ) ||
      c.lastMessage.toLowerCase().includes(normalizedQ)
    );
  });

  const recentCreators = profiles.filter(
    (p) => p.userId !== currentUserId && !blockedUids.includes(p.userId),
  );

  return (
    <div className="flex min-h-full w-full flex-col bg-black pb-28 text-white">
      {/* Top Purple Glow Tabs Header (Matching TALENT_UNBOUND__ba8fb3e8) */}
      <div className="tu-header-glow px-4 pt-4 pb-3">
        <div className="flex items-center justify-between gap-2">
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-black/40 hover:bg-white/15 cursor-pointer"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          ) : (
            <div className="w-2" />
          )}

          <div className="flex flex-1 items-center justify-around gap-1">
            {(
              [
                { id: 'chats', label: 'Chats', count: 0 },
                { id: 'notifications', label: 'Notifications', count: unreadNotifs },
                { id: 'messages', label: 'Messages', count: unreadChats },
              ] as const
            ).map((t) => {
              const active = subTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSubTab(t.id)}
                  className={`relative flex items-center gap-1.5 px-2 py-2 text-sm font-bold transition cursor-pointer ${
                    active ? 'text-white' : 'text-white/60 hover:text-white/90'
                  }`}
                >
                  <span>{t.label}</span>
                  {t.count > 0 && (
                    <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#ec008c] px-1 text-[9px] font-bold text-white tabular-nums">
                      {t.count}
                    </span>
                  )}
                  {active && (
                    <span className="absolute inset-x-1 bottom-0 h-[2.5px] rounded-full bg-[#ec008c]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Search Pill */}
        {subTab !== 'notifications' && (
          <div className="mt-3 flex items-center gap-2 rounded-full border border-[#a855f7]/30 bg-white/10 px-4 py-2.5 backdrop-blur-md">
            <Search className="h-4 w-4 text-white/60" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search chats..."
              className="w-full bg-transparent text-sm text-white placeholder-white/50 outline-none"
            />
          </div>
        )}
      </div>

      {subTab === 'notifications' ? (
        <div className="flex-1 space-y-4 px-4 pt-3">
          {/* Push Notifications Switch Row (Matching TALENT_UNBOUND__ba8fb3e8) */}
          <div className="flex items-center justify-between rounded-2xl border border-[#a855f7]/25 bg-[#12091e] p-4">
            <div>
              <p className="font-display text-sm font-bold text-white">
                Push Notifications
              </p>
              <p className="text-xs text-[#a89bb8]">
                Get notified about activity, messages and more
              </p>
            </div>
            <button
              type="button"
              onClick={() => onTogglePush(!pushEnabled)}
              className={`relative h-7 w-12 rounded-full transition cursor-pointer ${
                pushEnabled ? 'bg-[#ec008c]' : 'bg-white/20'
              }`}
              aria-label="Toggle Push Notifications"
            >
              <span
                className={`absolute top-1 h-5 w-5 rounded-full bg-white transition ${
                  pushEnabled ? 'left-6' : 'left-1'
                }`}
              />
            </button>
          </div>

          {/* Notification Categories Strip */}
          <div className="space-y-1">
            {[
              { icon: Heart, label: 'Likes', color: 'bg-[#ec008c]/20 text-[#ff3ba7]' },
              { icon: MessageCircle, label: 'Comments', color: 'bg-[#9333ea]/20 text-[#c084fc]' },
              { icon: UserPlus, label: 'New Followers', color: 'bg-[#2da8ff]/20 text-[#2da8ff]' },
              { icon: Radio, label: 'LIVE', color: 'bg-[#ec008c]/20 text-[#ff79c6]' },
              { icon: Sparkles, label: 'Promotions', color: 'bg-[#7c3aed]/20 text-[#d8b4fe]' },
              { icon: ShieldCheck, label: 'System Updates', color: 'bg-[#10d981]/20 text-[#10d981]' },
            ].map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between rounded-2xl px-3 py-2.5 hover:bg-white/5"
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`flex h-9 w-9 items-center justify-center rounded-xl ${row.color}`}
                  >
                    <row.icon className="h-4 w-4" />
                  </span>
                  <span className="text-sm font-semibold text-white">
                    {row.label}
                  </span>
                </div>
                <span className="text-xs text-[#a89bb8]">On</span>
              </div>
            ))}
          </div>

          {/* Recent Activity Feed */}
          <div className="space-y-2 pt-2">
            <p className="text-xs font-bold uppercase tracking-wider text-[#a89bb8]">
              Recent Activity
            </p>
            {notifications.length === 0 ? (
              <div className="flex flex-col items-center py-8 text-center text-[#a89bb8]">
                <Bell className="h-8 w-8 mb-2 opacity-50" />
                <p className="text-xs">No notifications yet.</p>
              </div>
            ) : (
              notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => onMarkNotificationRead(n.id)}
                  className={`w-full rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                    n.read
                      ? 'border-white/10 bg-[#0e0717]'
                      : 'border-[#ec008c]/45 bg-[#1b0c28]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-white">
                      {n.title}
                    </span>
                    <span className="text-[10px] font-semibold text-[#ff79c6]">
                      {relativeTime(n.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#a89bb8]">{n.body}</p>
                </button>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 space-y-4 px-4 pt-3">
          {/* In Recent Times Horizontal Strip (Matching Screenshot_2026-12-25_145140) */}
          <div>
            <p className="mb-2.5 text-xs font-bold text-white/80">
              In recent times
            </p>
            <div className="flex items-center gap-3.5 overflow-x-auto no-scrollbar pb-1">
              {recentCreators.map((c) => (
                <button
                  key={c.userId}
                  type="button"
                  onClick={() => onStartChatWith(c)}
                  className="flex shrink-0 flex-col items-center gap-1 cursor-pointer"
                >
                  <CreatorAvatar
                    name={c.displayName}
                    avatarUrl={c.avatarUrl}
                    size={50}
                    isLiveRing={c.verified}
                  />
                  <span className="max-w-[60px] truncate text-[10px] text-white/85">
                    {c.displayName.split(' ')[0]}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Conversations List with Pink Unread Count Badges */}
          <div className="space-y-1">
            {filteredConvs.length === 0 ? (
              <p className="py-10 text-center text-xs text-[#a89bb8]">
                Tap any creator above to start an encrypted chat.
              </p>
            ) : (
              filteredConvs.map((conv) => {
                const otherId =
                  conv.participantAId === currentUserId
                    ? conv.participantBId
                    : conv.participantAId;
                const otherName =
                  conv.participantAId === currentUserId
                    ? conv.participantBName
                    : conv.participantAName;
                const otherProfile = profiles.find((p) => p.userId === otherId);
                const unread = conv.unreadCount ?? 0;

                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => onSelectConversation(conv.id)}
                    className="flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left transition hover:bg-white/5 cursor-pointer"
                  >
                    <CreatorAvatar
                      name={otherName}
                      avatarUrl={otherProfile?.avatarUrl}
                      size={48}
                      isLiveRing={unread > 0}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-display text-sm font-bold text-white">
                          {otherName}
                        </span>
                        <span className="shrink-0 text-[10px] text-[#a89bb8]">
                          {relativeTime(conv.updatedAt)}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <span className="truncate text-xs text-[#a89bb8]">
                          {conv.lastMessage}
                        </span>
                        {unread > 0 && (
                          <span className="flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-[#ec008c] px-1.5 text-[10px] font-bold text-white tabular-nums">
                            {unread}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
