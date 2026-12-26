import {
  Activity,
  Award,
  Bookmark,
  ChevronRight,
  Clock,
  Download,
  Edit3,
  Film,
  Gift,
  GraduationCap,
  HelpCircle,
  History,
  Info,
  LogOut,
  Megaphone,
  QrCode,
  Radio,
  ReceiptText,
  Settings,
  Share2,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { CreatorAvatar } from './MediaHelpers';
import { OFFICIAL_APP_ICON, type PublicProfile } from '../types/talent';

export type ProfileMenuTarget =
  | 'balance'
  | 'gifts'
  | 'earnings'
  | 'transactions'
  | 'withdrawals'
  | 'activity_centre'
  | 'watch_history'
  | 'offline_videos'
  | 'saved_videos'
  | 'favorites'
  | 'qr_code'
  | 'share_profile'
  | 'creator_studio'
  | 'creator_academy'
  | 'live_centre'
  | 'promote'
  | 'account_check'
  | 'creator_benefits'
  | 'edit_profile'
  | 'settings'
  | 'help_centre'
  | 'about'
  | 'logout';

interface ProfileMenuDrawerProps {
  open: boolean;
  profile: PublicProfile | null;
  walletBalanceUsd: number;
  onClose: () => void;
  onNavigate: (target: ProfileMenuTarget) => void;
}

interface MenuItem {
  id: ProfileMenuTarget;
  label: string;
  subtitle?: string;
  icon: typeof Wallet;
  accent?: string;
}

export function ProfileMenuDrawer({
  open,
  profile,
  walletBalanceUsd,
  onClose,
  onNavigate,
}: ProfileMenuDrawerProps) {
  if (!open) return null;

  const sections: { title: string; items: MenuItem[] }[] = [
    {
      title: 'Assets',
      items: [
        {
          id: 'balance',
          label: 'My Balance',
          subtitle: `$${walletBalanceUsd.toFixed(2)}`,
          icon: Wallet,
          accent: 'text-[#ff79c6]',
        },
        { id: 'gifts', label: 'Gifts & Diamonds', icon: Gift, accent: 'text-[#c084fc]' },
        { id: 'earnings', label: 'Earnings', icon: TrendingUp, accent: 'text-[#10d981]' },
        { id: 'transactions', label: 'Transaction History', icon: ReceiptText, accent: 'text-[#d8b4fe]' },
        { id: 'withdrawals', label: 'Withdrawals', icon: Sparkles, accent: 'text-[#ff79c6]' },
      ],
    },
    {
      title: 'Personal Tools',
      items: [
        { id: 'activity_centre', label: 'Activity Centre', icon: Activity, accent: 'text-[#d8b4fe]' },
        { id: 'watch_history', label: 'Watch History', icon: History, accent: 'text-[#c084fc]' },
        { id: 'offline_videos', label: 'Offline Videos', icon: Download, accent: 'text-[#2da8ff]' },
        { id: 'saved_videos', label: 'Saved Videos', icon: Bookmark, accent: 'text-[#ff79c6]' },
        { id: 'favorites', label: 'Favorites', icon: Award, accent: 'text-[#ffb800]' },
        { id: 'qr_code', label: 'Your QR Code', icon: QrCode, accent: 'text-[#d8b4fe]' },
        { id: 'share_profile', label: 'Share Profile', icon: Share2, accent: 'text-[#2da8ff]' },
      ],
    },
    {
      title: 'Creation & Business Tools',
      items: [
        { id: 'creator_studio', label: 'Talent Unbound Creator Studio', icon: Film, accent: 'text-[#ff79c6]' },
        { id: 'creator_academy', label: 'Creator Academy', icon: GraduationCap, accent: 'text-[#c084fc]' },
        { id: 'live_centre', label: 'LIVE Centre', icon: Radio, accent: 'text-[#ec008c]' },
        { id: 'promote', label: 'Promote Your Content', icon: Megaphone, accent: 'text-[#ff79c6]' },
        { id: 'account_check', label: 'Account Check', icon: ShieldCheck, accent: 'text-[#10d981]' },
        { id: 'creator_benefits', label: 'Creator Benefits', icon: Sparkles, accent: 'text-[#ffb800]' },
      ],
    },
    {
      title: 'Account',
      items: [
        { id: 'edit_profile', label: 'Edit Profile', icon: Edit3, accent: 'text-[#d8b4fe]' },
        { id: 'settings', label: 'Settings & Privacy', icon: Settings, accent: 'text-[#c084fc]' },
        { id: 'help_centre', label: 'Help Centre', icon: HelpCircle, accent: 'text-[#2da8ff]' },
        { id: 'about', label: 'About Talent Unbound', icon: Info, accent: 'text-[#d8b4fe]' },
      ],
    },
  ];

  return (
    <div className="fixed inset-0 z-[80] flex justify-end bg-black/75 backdrop-blur-xs">
      <button
        type="button"
        onClick={onClose}
        aria-label="Close menu backdrop"
        className="flex-1 cursor-pointer"
      />
      <aside className="flex h-full w-[86%] max-w-[340px] flex-col border-l border-[#a855f7]/35 bg-[#09040f] text-white shadow-[-16px_0_48px_rgba(0,0,0,0.9)]">
        {/* Drawer Header */}
        <div className="tu-header-glow flex items-center justify-between gap-3 border-b border-white/10 px-4 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <CreatorAvatar
              name={profile?.displayName || 'Talent Unbound'}
              avatarUrl={profile?.avatarUrl || OFFICIAL_APP_ICON}
              size={44}
              isLiveRing
            />
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-extrabold text-white">
                {profile?.displayName || 'Talent Unbound'}
              </p>
              <p className="truncate text-[11px] text-[#c4b5d8]">
                {profile?.handle || '@TalentUnbound'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black/40 text-white hover:bg-white/15 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Sections */}
        <div className="flex-1 space-y-4 overflow-y-auto px-3 py-4 no-scrollbar">
          {sections.map((section) => (
            <div key={section.title}>
              <p className="mb-1.5 px-2 text-[10px] font-bold uppercase tracking-wider text-[#a89bb8]">
                {section.title}
              </p>
              <div className="overflow-hidden rounded-2xl border border-[#a855f7]/25 bg-[#12091e] divide-y divide-white/8">
                {section.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigate(item.id);
                    }}
                    className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition hover:bg-white/8 cursor-pointer"
                  >
                    <item.icon className={`h-4 w-4 shrink-0 ${item.accent ?? 'text-[#d8b4fe]'}`} />
                    <span className="min-w-0 flex-1 truncate text-xs font-semibold text-white">
                      {item.label}
                    </span>
                    {item.subtitle && (
                      <span className="text-[11px] font-bold text-[#ff79c6] tabular-nums">
                        {item.subtitle}
                      </span>
                    )}
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#7c6f8e]" />
                  </button>
                ))}
              </div>
            </div>
          ))}

          {/* Log Out CTA */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onNavigate('logout');
            }}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#be123c] to-[#ec008c] font-display text-xs font-bold text-white cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Log Out</span>
          </button>

          <p className="flex items-center justify-center gap-1.5 pb-4 text-[10px] text-[#7c6f8e]">
            <Clock className="h-3 w-3" />
            <span>Talent Unbound • v1.0.0 — Web PWA</span>
          </p>
        </div>
      </aside>
    </div>
  );
}
