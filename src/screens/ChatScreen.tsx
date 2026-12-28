import {
  ArrowLeft,
  Bell,
  CheckCheck,
  Heart,
  Image as ImageIcon,
  Lock,
  MessageCircle,
  Mic,
  MoreVertical,
  Plus,
  Radio,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { CreatorAvatar } from '../components/MediaHelpers';
import type { AppStrings } from '../i18n/appStrings';
import type {
  AppNotification,
  ChatMessage,
  Conversation,
  CreatorStory,
  PublicProfile,
} from '../types/talent';

interface ChatScreenProps {
  strings: AppStrings;
  currentUserId: string;
  initialSubTab?: 'chats' | 'notifications' | 'messages';
  conversations: Conversation[];
  notifications: AppNotification[];
  stories?: CreatorStory[];
  profiles: PublicProfile[];
  blockedUids: string[];
  activityStatus?: boolean;
  activeConversationId: string | null;
  chatMessagesByConv: Record<string, ChatMessage[]>;
  pushEnabled: boolean;
  onTogglePush: (enabled: boolean) => void;
  onMarkNotificationRead: (notifId: string) => void;
  onMarkAllNotificationsRead?: () => void;
  onAddStory?: (text: string, file?: File) => Promise<boolean>;
  onSelectConversation: (convId: string | null) => void;
  onStartChatWith: (creator: PublicProfile) => void;
  onSendMessage: (conv: Conversation, text: string) => void;
  onBlockUser?: (targetUid: string) => void;
  onReportUser?: (targetUid: string, reason: string) => void;
  onToast?: (msg: string) => void;
  onBack?: () => void;
}

type NotifFilter = 'ALL' | 'FOLLOW' | 'LIKE' | 'COMMENT' | 'LIVE' | 'SYSTEM';
type MessageBox = 'DIRECT' | 'REQUESTS' | 'GROUPS';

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
  stories = [],
  profiles,
  blockedUids,
  activityStatus = true,
  activeConversationId,
  chatMessagesByConv,
  pushEnabled,
  onTogglePush,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onAddStory,
  onSelectConversation,
  onStartChatWith,
  onSendMessage,
  onBlockUser,
  onReportUser,
  onToast,
  onBack,
}: ChatScreenProps) {
  const [subTab, setSubTab] = useState<'chats' | 'notifications' | 'messages'>(
    initialSubTab,
  );
  const [notifFilter, setNotifFilter] = useState<NotifFilter>('ALL');
  const [msgBox, setMsgBox] = useState<MessageBox>('DIRECT');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [showThreadMenu, setShowThreadMenu] = useState(false);
  const [showStoryComposer, setShowStoryComposer] = useState(false);
  const [storyText, setStoryText] = useState('');
  const [storyFile, setStoryFile] = useState<File | null>(null);
  const [storySubmitting, setStorySubmitting] = useState(false);
  const [viewingStory, setViewingStory] = useState<CreatorStory | null>(null);

  const myConvs = conversations.filter(
    (c) =>
      c.memberUids.includes(currentUserId) &&
      !c.memberUids.some((id) => id !== currentUserId && blockedUids.includes(id)),
  );
  const unreadNotifs = notifications.filter((n) => !n.read).length;
  const unreadChats = myConvs.reduce((acc, c) => acc + (c.unreadCount ?? 0), 0);
  const activeStories = stories.filter((s) => s.expiresAt > Date.now());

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
        <div className="tu-header-glow relative flex items-center gap-3 px-4 pt-4 pb-3 border-b border-white/10">
          <button
            type="button"
            onClick={() => {
              setShowThreadMenu(false);
              onSelectConversation(null);
            }}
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
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowThreadMenu((v) => !v)}
              aria-label="Conversation options"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-black/40 hover:bg-white/15 cursor-pointer"
            >
              <MoreVertical className="h-4 w-4" />
            </button>
            {showThreadMenu && (
              <div className="absolute right-0 top-11 z-30 w-44 overflow-hidden rounded-2xl border border-[#a855f7]/35 bg-[#12091e] shadow-2xl">
                <button
                  type="button"
                  onClick={() => {
                    setShowThreadMenu(false);
                    onReportUser?.(otherId, 'Reported from direct messages');
                    onToast?.('User reported to moderation');
                  }}
                  className="flex w-full items-center gap-2 px-3.5 py-2.5 text-left text-xs font-semibold hover:bg-white/10 cursor-pointer"
                >
                  <ShieldAlert className="h-3.5 w-3.5 text-[#ffb800]" />
                  <span>Report User</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowThreadMenu(false);
                    onBlockUser?.(otherId);
                    onSelectConversation(null);
                  }}
                  className="flex w-full items-center gap-2 px-3.5 py-2.5 text-left text-xs font-semibold text-[#fda4af] hover:bg-[#f43f5e]/15 cursor-pointer"
                >
                  <UserX className="h-3.5 w-3.5" />
                  <span>Block User</span>
                </button>
              </div>
            )}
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
        <div className="flex items-center gap-2 border-t border-white/10 bg-[#0b0514] px-3 pt-3 pb-24">
          <button
            type="button"
            onClick={() => {
              onSendMessage(activeConv, '[Shared Photo]');
            }}
            aria-label="Send photo note"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-[#d8b4fe] hover:bg-white/20 cursor-pointer"
          >
            <ImageIcon className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() =>
              onToast?.('Voice notes require the native audio backend (unavailable in web preview)')
            }
            aria-label="Voice note"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-[#a89bb8] hover:bg-white/20 cursor-pointer"
          >
            <Mic className="h-4 w-4" />
          </button>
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

  const filteredNotifs = notifications.filter((n) => {
    if (notifFilter === 'ALL') return true;
    if (notifFilter === 'SYSTEM') {
      return n.type === 'SYSTEM' || n.type === 'SECURITY' || n.type === 'AD' || n.type === 'PAYOUT';
    }
    if (notifFilter === 'LIVE') {
      return n.type === 'LIVE' || n.type === 'GIFT';
    }
    return n.type === notifFilter;
  });

  const recentCreators = profiles.filter(
    (p) => p.userId !== currentUserId && !blockedUids.includes(p.userId),
  );

  return (
    <div className="flex min-h-full w-full flex-col bg-black pb-28 text-white">
      {/* Top Purple Glow Tabs Header */}
      <div className="tu-header-glow px-4 pt-4 pb-3">
        <div className="flex items-center justify-between gap-2 pb-1">
          <div className="flex items-center gap-2">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black/40 hover:bg-white/15 cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <h1 className="font-display text-lg font-extrabold text-white">Inbox</h1>
            {activityStatus && (
              <span
                className="h-2.5 w-2.5 rounded-full bg-[#10d981] ring-2 ring-black"
                title="Online"
              />
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowStoryComposer(true)}
            className="inline-flex items-center gap-1 rounded-full bg-[#ec008c] px-3 py-1.5 text-[11px] font-bold text-white tu-glow-pink cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Story</span>
          </button>
        </div>

        <div className="flex items-center justify-around gap-1 pt-1">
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

        {/* Search Pill */}
        {subTab !== 'notifications' && (
          <div className="mt-3 flex items-center gap-2 rounded-full border border-[#a855f7]/30 bg-white/10 px-4 py-2.5 backdrop-blur-md">
            <Search className="h-4 w-4 text-white/60" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search chats & creators..."
              className="w-full bg-transparent text-sm text-white placeholder-white/50 outline-none"
            />
          </div>
        )}
      </div>

      {subTab === 'notifications' ? (
        <div className="flex-1 space-y-4 overflow-y-auto px-4 pt-3 no-scrollbar">
          {/* Push Notifications Switch Row */}
          <div className="flex items-center justify-between rounded-2xl border border-[#a855f7]/25 bg-[#12091e] p-4">
            <div>
              <p className="font-display text-sm font-bold text-white">
                Push Notifications
              </p>
              <p className="text-xs text-[#a89bb8]">
                Activity, followers, comments, LIVE &amp; system alerts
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

          {/* Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {(
              [
                { id: 'ALL', label: 'All' },
                { id: 'FOLLOW', label: 'Followers' },
                { id: 'LIKE', label: 'Likes' },
                { id: 'COMMENT', label: 'Comments' },
                { id: 'LIVE', label: 'LIVE' },
                { id: 'SYSTEM', label: 'System' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setNotifFilter(f.id)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold transition cursor-pointer ${
                  notifFilter === f.id
                    ? 'bg-[#ec008c] text-white tu-glow-pink'
                    : 'bg-[#1a1029] text-[#c4b5d8] hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Activity Header + Mark All Read */}
          <div className="flex items-center justify-between pt-1">
            <p className="text-xs font-bold uppercase tracking-wider text-[#a89bb8]">
              Recent Activity ({filteredNotifs.length})
            </p>
            {unreadNotifs > 0 && onMarkAllNotificationsRead && (
              <button
                type="button"
                onClick={onMarkAllNotificationsRead}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#ff79c6] hover:underline cursor-pointer"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>Mark all read</span>
              </button>
            )}
          </div>

          {filteredNotifs.length === 0 ? (
            <div className="flex flex-col items-center py-8 text-center text-[#a89bb8]">
              <Bell className="h-8 w-8 mb-2 opacity-50" />
              <p className="text-xs">No notifications in this category yet.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredNotifs.map((n) => (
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
                    <span className="flex items-center gap-2 text-sm font-bold text-white">
                      {n.type === 'LIKE' && <Heart className="h-3.5 w-3.5 text-[#ff3ba7]" />}
                      {n.type === 'COMMENT' && <MessageCircle className="h-3.5 w-3.5 text-[#c084fc]" />}
                      {n.type === 'FOLLOW' && <UserPlus className="h-3.5 w-3.5 text-[#2da8ff]" />}
                      {n.type === 'LIVE' && <Radio className="h-3.5 w-3.5 text-[#ec008c]" />}
                      {n.type === 'SYSTEM' && <ShieldCheck className="h-3.5 w-3.5 text-[#10d981]" />}
                      {n.type === 'GIFT' && <Sparkles className="h-3.5 w-3.5 text-[#ffb800]" />}
                      <span>{n.title}</span>
                    </span>
                    <span className="text-[10px] font-semibold text-[#ff79c6]">
                      {relativeTime(n.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#a89bb8]">{n.body}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="flex-1 space-y-4 overflow-y-auto px-4 pt-3 no-scrollbar">
          {/* Stories Row */}
          <div>
            <p className="mb-2.5 text-xs font-bold text-white/80">Stories</p>
            <div className="flex items-center gap-3 overflow-x-auto no-scrollbar pb-1">
              <button
                type="button"
                onClick={() => setShowStoryComposer(true)}
                className="flex shrink-0 flex-col items-center gap-1 cursor-pointer"
              >
                <span className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-dashed border-[#ec008c] bg-[#1a0f2a] text-[#ff79c6]">
                  <Plus className="h-5 w-5" />
                </span>
                <span className="max-w-[60px] truncate text-[10px] text-[#c4b5d8]">
                  Create
                </span>
              </button>
              {activeStories.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setViewingStory(st)}
                  className="flex shrink-0 flex-col items-center gap-1 cursor-pointer"
                >
                  <CreatorAvatar
                    name={st.authorName}
                    avatarUrl={st.authorAvatar}
                    size={48}
                    isLiveRing
                  />
                  <span className="max-w-[60px] truncate text-[10px] text-white/85">
                    {st.authorName.split(' ')[0]}
                  </span>
                </button>
              ))}
              {recentCreators.slice(0, 4).map((c) => (
                <button
                  key={c.userId}
                  type="button"
                  onClick={() => onStartChatWith(c)}
                  className="flex shrink-0 flex-col items-center gap-1 cursor-pointer"
                >
                  <CreatorAvatar
                    name={c.displayName}
                    avatarUrl={c.avatarUrl}
                    size={48}
                    isLiveRing={c.verified}
                  />
                  <span className="max-w-[60px] truncate text-[10px] text-white/75">
                    {c.displayName.split(' ')[0]}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Messages Sub-Boxes: Direct | Requests | Groups */}
          {subTab === 'messages' && (
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'DIRECT', label: `Direct (${filteredConvs.length})` },
                  { id: 'REQUESTS', label: 'Requests' },
                  { id: 'GROUPS', label: 'Groups' },
                ] as const
              ).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setMsgBox(b.id)}
                  className={`flex-1 rounded-xl py-2 text-[11px] font-bold transition cursor-pointer ${
                    msgBox === b.id
                      ? 'bg-[#ec008c] text-white'
                      : 'bg-[#1a1029] text-[#a89bb8] hover:text-white'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>
          )}

          {subTab === 'messages' && msgBox !== 'DIRECT' ? (
            <div className="rounded-2xl border border-[#a855f7]/25 bg-[#12091e] p-6 text-center text-xs text-[#a89bb8]">
              {msgBox === 'REQUESTS'
                ? 'No message requests right now.'
                : 'Group chats require the real-time messaging backend and are not active in this web preview.'}
            </div>
          ) : (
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
          )}
        </div>
      )}

      {/* Story Composer Modal */}
      {showStoryComposer && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-sm space-y-3 rounded-3xl border border-[#a855f7]/40 bg-[#12091e] p-5 text-white">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">Create Story (24h)</h3>
              <button
                type="button"
                onClick={() => setShowStoryComposer(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <textarea
              rows={3}
              value={storyText}
              onChange={(e) => setStoryText(e.target.value)}
              placeholder="Share a quick update with your followers..."
              className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-xs text-white outline-none focus:border-[#ec008c]"
            />
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-[#a855f7]/40 bg-[#1c102d] px-3.5 py-3 text-xs text-[#e9d5ff]">
              <ImageIcon className="h-4 w-4 text-[#ff79c6]" />
              <span className="min-w-0 flex-1 truncate">{storyFile ? storyFile.name : 'Add a photo or video (optional)'}</span>
              <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm" className="hidden" onChange={(e) => setStoryFile(e.target.files?.[0] ?? null)} />
            </label>
            {storyFile && <button type="button" onClick={() => setStoryFile(null)} className="text-left text-[10px] text-[#ff79c6]">Remove selected media</button>}
            <button
              type="button"
              disabled={storySubmitting || (!storyText.trim() && !storyFile)}
              onClick={async () => {
                if (!onAddStory || storySubmitting) return;
                setStorySubmitting(true);
                const success = await onAddStory(storyText, storyFile ?? undefined);
                setStorySubmitting(false);
                if (success) {
                  setStoryText('');
                  setStoryFile(null);
                  setShowStoryComposer(false);
                  onToast?.('Story posted for 24 hours!');
                }
              }}
              className="h-11 w-full rounded-xl bg-[#ec008c] text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
            >
              {storySubmitting ? 'Uploading…' : 'Post Story'}
            </button>
          </div>
        </div>
      )}

      {/* Story Viewer Modal */}
      {viewingStory && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/90 p-4">
          <div className="w-full max-w-sm rounded-3xl border border-[#ec008c]/50 bg-gradient-to-br from-[#2a0c42] via-[#12091e] to-[#4a0b39] p-6 text-white shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <CreatorAvatar
                  name={viewingStory.authorName}
                  avatarUrl={viewingStory.authorAvatar}
                  size={38}
                  isLiveRing
                />
                <div>
                  <p className="text-sm font-bold">{viewingStory.authorName}</p>
                  <p className="text-[10px] text-[#c4b5d8]">
                    {relativeTime(viewingStory.createdAt)} ago
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewingStory(null)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-black/40 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {viewingStory.mediaUrl && viewingStory.mediaType === 'IMAGE' && <img src={viewingStory.mediaUrl} alt="Story media" className="max-h-[55vh] w-full rounded-2xl object-contain" />}
            {viewingStory.mediaUrl && viewingStory.mediaType === 'VIDEO' && <video src={viewingStory.mediaUrl} controls playsInline className="max-h-[55vh] w-full rounded-2xl bg-black object-contain" />}
            {viewingStory.text && <p className="min-h-[40px] text-center font-display text-lg font-bold leading-relaxed text-white flex items-center justify-center">{viewingStory.text}</p>}
            <button
              type="button"
              onClick={() => setViewingStory(null)}
              className="h-10 w-full rounded-xl bg-white/15 text-xs font-bold text-white cursor-pointer"
            >
              Close Story
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
