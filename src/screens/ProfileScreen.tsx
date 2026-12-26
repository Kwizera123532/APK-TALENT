import {
  ArrowLeft,
  Bell,
  Bookmark,
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  Film,
  Grid3x3,
  Heart,
  HelpCircle,
  Info,
  KeyRound,
  Link2,
  Lock,
  LogOut,
  MoreVertical,
  Play,
  QrCode,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { LegalModal, type LegalDocType } from '../components/LegalModals';
import { PWAInstallButton } from '../components/PWAInstallButton';
import {
  CreatorAvatar,
  CreatorBadgesRow,
  PostMediaGraphic,
} from '../components/MediaHelpers';
import type { AppStrings } from '../i18n/appStrings';
import {
  APP_LANGUAGES,
  DEFAULT_PRIVACY_SETTINGS,
  OFFICIAL_APP_ICON,
  type AppLanguage,
  type CachedPostEntity,
  type DeletionRequestRecord,
  type PrivacySettings,
  type PrivateAccount,
  type PublicProfile,
  type SocialPost,
} from '../types/talent';
import { canDeletePost, isSafeHttpUrl } from '../utils/securityPolicy';
import { formatCompactCount, verifyPin } from '../utils/securityUtils';

type ProfileSubView =
  | 'profile'
  | 'settings'
  | 'security'
  | 'notifications'
  | 'manage_posts'
  | 'delete_account'
  | 'interactions';

interface ProfileScreenProps {
  strings: AppStrings;
  currentLanguage: AppLanguage;
  darkTheme: boolean;
  myProfile: PublicProfile | null;
  viewedProfile: PublicProfile | null;
  isOwnProfile: boolean;
  isFollowingViewed: boolean;
  privateAccount: PrivateAccount | null;
  allPosts: SocialPost[];
  likedPostIds: string[];
  savedOfflinePosts: CachedPostEntity[];
  allProfiles: PublicProfile[];
  userLocation: string;
  userInterests: string[];
  initialSubView?: 'profile' | 'settings' | 'security' | 'notifications';
  onSelectLanguage: (lang: AppLanguage) => void;
  onToggleDarkTheme: (dark: boolean) => void;
  onUpdateProfile: (data: {
    displayName: string;
    handle: string;
    bio: string;
    category: string;
    websiteUrl?: string;
    location?: string;
  }) => void;
  onEnable2FA: (pin: string, phone: string) => void;
  onDisable2FA: () => void;
  onUpdateAlerts: (sms: boolean, email: boolean, phone: string) => void;
  onUpdatePrivacy: (patch: Partial<PrivacySettings>) => void;
  onFreeUpCache: () => void;
  onDeletePost: (postId: string) => void;
  onDeleteAccount: () => DeletionRequestRecord;
  onUnblockUser: (targetUid: string) => void;
  onToggleFollow: (targetUid: string) => void;
  onMessageCreator: (creator: PublicProfile) => void;
  onBack?: () => void;
  onOpenFeed: () => void;
  onSignOut: () => void;
  onToast: (msg: string) => void;
}

export function ProfileScreen({
  strings,
  currentLanguage,
  darkTheme,
  myProfile,
  viewedProfile,
  isOwnProfile,
  isFollowingViewed,
  privateAccount,
  allPosts,
  likedPostIds,
  savedOfflinePosts,
  allProfiles,
  userLocation,
  initialSubView = 'profile',
  onSelectLanguage,
  onToggleDarkTheme,
  onUpdateProfile,
  onEnable2FA,
  onDisable2FA,
  onUpdateAlerts,
  onUpdatePrivacy,
  onFreeUpCache,
  onDeletePost,
  onDeleteAccount,
  onUnblockUser,
  onToggleFollow,
  onMessageCreator,
  onBack,
  onOpenFeed,
  onSignOut,
  onToast,
}: ProfileScreenProps) {
  const [subView, setSubView] = useState<ProfileSubView>(initialSubView);
  const [profileTab, setProfileTab] = useState<'grid' | 'reels' | 'likes' | 'saved'>('grid');
  const [showMenu, setShowMenu] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  const [showQR, setShowQR] = useState(false);
  const [show2FAModal, setShow2FAModal] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDocType>(null);
  const [confirmDeletePost, setConfirmDeletePost] = useState<SocialPost | null>(null);

  const profile = viewedProfile ?? myProfile;
  const privacy: PrivacySettings = {
    ...DEFAULT_PRIVACY_SETTINGS,
    ...(privateAccount?.privacySettings ?? {}),
  };

  // Edit profile state
  const [editName, setEditName] = useState(myProfile?.displayName ?? '');
  const [editHandle, setEditHandle] = useState(myProfile?.handle ?? '');
  const [editBio, setEditBio] = useState(myProfile?.bio ?? '');
  const [editCategory, setEditCategory] = useState(myProfile?.category ?? 'Music');
  const [editWebsite, setEditWebsite] = useState(myProfile?.websiteUrl ?? '');
  const [editLocation, setEditLocation] = useState(userLocation);

  // 2FA modal state
  const [pin, setPin] = useState('');
  const [phone, setPhone] = useState(privateAccount?.phone ?? '');

  // Delete account 4-step workflow state
  const [delChecked, setDelChecked] = useState(false);
  const [delEmailInput, setDelEmailInput] = useState('');
  const [delPinInput, setDelPinInput] = useState('');
  const [delPhrase, setDelPhrase] = useState('');
  const [delError, setDelError] = useState<string | null>(null);

  const shareOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://talentunbound.app';
  const profileShareUrl = `${shareOrigin}/?u=${encodeURIComponent(
    profile?.handle || '@TalentUnbound',
  )}`;

  const copyProfileLink = async () => {
    try {
      await navigator.clipboard.writeText(profileShareUrl);
      onToast('Profile link copied!');
    } catch {
      onToast(profileShareUrl);
    }
  };

  const myOwnPosts = allPosts.filter((p) => p.authorId === myProfile?.userId);

  // --- SUB-VIEW: DELETE ACCOUNT (4-step verified flow) ---
  if (subView === 'delete_account') {
    const has2FA = Boolean(
      privateAccount?.twoFactorEnabled && privateAccount.twoFactorPinHash,
    );
    const handleConfirmDeleteAccount = async () => {
      setDelError(null);
      if (!delChecked) {
        setDelError('Please confirm you understand the consequences of account deletion.');
        return;
      }
      const expectedEmail = (privateAccount?.email ?? '').toLowerCase();
      if (expectedEmail && delEmailInput.trim().toLowerCase() !== expectedEmail) {
        setDelError('Email confirmation does not match your active account.');
        return;
      }
      if (has2FA) {
        const ok = await verifyPin(delPinInput, privateAccount?.twoFactorPinHash);
        if (!ok) {
          setDelError('Invalid 2FA security PIN. Re-authentication failed.');
          return;
        }
      }
      if (delPhrase.trim().toUpperCase() !== 'DELETE') {
        setDelError('Please type DELETE to complete final confirmation.');
        return;
      }
      const receipt = onDeleteAccount();
      onToast(`Account deleted (${receipt.referenceId}). Session revoked.`);
    };

    return (
      <div className="min-h-full w-full overflow-y-auto bg-black pb-28 text-white no-scrollbar">
        <div className="flex items-center justify-between px-4 pt-5 pb-3">
          <button
            type="button"
            onClick={() => setSubView('settings')}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="font-display text-lg font-bold text-[#fda4af]">
            Delete Account
          </h1>
          <div className="w-9" />
        </div>

        <div className="space-y-4 px-4">
          <div className="rounded-2xl border border-[#f43f5e]/45 bg-[#f43f5e]/12 p-4 space-y-2">
            <div className="flex items-center gap-2 text-[#fda4af]">
              <ShieldAlert className="h-5 w-5 shrink-0" />
              <h2 className="font-display text-sm font-bold">
                Permanent Account Deletion
              </h2>
            </div>
            <p className="text-xs leading-relaxed text-[#fecdd3]">
              Deleting your Talent Unbound account will permanently:
            </p>
            <ul className="list-disc pl-5 text-xs space-y-1 text-[#fecdd3]/90">
              <li>Remove your profile, bio, avatar, and follower stats.</li>
              <li>Delete all {myOwnPosts.length} of your published posts and comments.</li>
              <li>Remove your personal conversations, messages, and notifications.</li>
              <li>Revoke active sessions, refresh tokens, and access credentials.</li>
              <li>Log only an anonymized security audit receipt (no email kept).</li>
            </ul>
          </div>

          {delError && (
            <div className="rounded-xl border border-[#f43f5e]/40 bg-[#f43f5e]/20 px-3.5 py-2.5 text-xs font-semibold text-[#fecdd3]">
              {delError}
            </div>
          )}

          <div className="space-y-3 rounded-2xl tu-card-purple p-4">
            <p className="text-xs font-bold text-white">
              Step 1: Re-authenticate your account
            </p>
            <input
              type="email"
              value={delEmailInput}
              onChange={(e) => setDelEmailInput(e.target.value)}
              placeholder={`Confirm email (${privateAccount?.email || 'your email'})`}
              className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-xs text-white outline-none focus:border-[#ec008c]"
            />
            {has2FA && (
              <input
                type="password"
                value={delPinInput}
                onChange={(e) =>
                  setDelPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                }
                placeholder="Enter 2FA Security PIN"
                className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-xs text-white tracking-widest outline-none focus:border-[#ec008c]"
              />
            )}

            <p className="pt-2 text-xs font-bold text-white">
              Step 2: Final confirmation
            </p>
            <input
              value={delPhrase}
              onChange={(e) => setDelPhrase(e.target.value)}
              placeholder="Type DELETE to confirm"
              className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-xs text-white outline-none focus:border-[#f43f5e]"
            />

            <label className="flex items-start gap-2.5 text-xs text-[#d8c8eb] cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={delChecked}
                onChange={(e) => setDelChecked(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#e11d48]"
              />
              <span>
                I understand this action cannot be undone and permanently deletes my account and content.
              </span>
            </label>

            <button
              type="button"
              onClick={handleConfirmDeleteAccount}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#e11d48] font-display text-sm font-bold text-white hover:bg-[#be123c] cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
              <span>Permanently Delete My Account</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- SUB-VIEW: MANAGE POSTS (Complete Post Deletion) ---
  if (subView === 'manage_posts') {
    return (
      <div className="min-h-full w-full overflow-y-auto bg-black pb-28 text-white no-scrollbar">
        <div className="flex items-center justify-between px-4 pt-5 pb-3">
          <button
            type="button"
            onClick={() => setSubView('settings')}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="font-display text-lg font-bold">Manage Posts</h1>
          <div className="w-9" />
        </div>

        <div className="space-y-3 px-4">
          {myOwnPosts.length === 0 ? (
            <p className="py-12 text-center text-xs text-[#a89bb8]">
              You have not published any posts yet.
            </p>
          ) : (
            myOwnPosts.map((post) => (
              <div
                key={post.id}
                className="flex items-center gap-3 rounded-2xl tu-card-purple p-3"
              >
                <div className="h-16 w-12 shrink-0 overflow-hidden rounded-lg bg-[#1c102d]">
                  <PostMediaGraphic
                    mediaUrl={post.mediaUrl}
                    localDrawableKey={post.localDrawableKey}
                    alt={post.caption}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-white">
                    {post.caption}
                  </p>
                  <p className="mt-0.5 text-[10px] text-[#a89bb8]">
                    {post.mediaType} • {formatCompactCount(post.viewsCount)} views •{' '}
                    {formatCompactCount(post.likesCount)} likes
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmDeletePost(post)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#f43f5e]/20 text-[#fda4af] hover:bg-[#f43f5e]/35 cursor-pointer"
                  aria-label="Delete post"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))
          )}
        </div>

        {confirmDeletePost && renderDeletePostModal()}
      </div>
    );
  }

  // --- SUB-VIEW: INTERACTIONS & PRIVACY CONTROLS (Matching WA0017) ---
  if (subView === 'interactions') {
    const toggles: { key: keyof PrivacySettings; label: string; desc: string }[] = [
      { key: 'privateAccount', label: 'Private account', desc: 'Approve who can follow you and view private posts' },
      { key: 'allowComments', label: 'Comments', desc: 'Allow viewers to comment on your posts' },
      { key: 'allowMentions', label: 'Mentions', desc: 'Allow creators to mention your @handle' },
      { key: 'allowDms', label: 'Direct messages', desc: 'Allow private encrypted messages' },
      { key: 'reuseContent', label: 'Reuse of content', desc: 'Allow duets/remixes of your public clips' },
      { key: 'displayProfileOnShare', label: 'Display profile when sharing links', desc: 'Show creator badge on shared links' },
      { key: 'allowDownloads', label: 'Downloads', desc: 'Allow offline caching of your videos' },
      { key: 'dataSaver', label: 'Data Saver', desc: 'Reduce mobile bandwidth consumption' },
    ];

    return (
      <div className="min-h-full w-full overflow-y-auto bg-black pb-28 text-white no-scrollbar">
        <div className="flex items-center justify-between px-4 pt-5 pb-3">
          <button
            type="button"
            onClick={() => setSubView('settings')}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="font-display text-lg font-bold">Privacy &amp; Interactions</h1>
          <div className="w-9" />
        </div>

        <div className="space-y-2 px-4">
          <div className="overflow-hidden rounded-2xl tu-card-purple divide-y divide-white/10">
            {toggles.map((item) => {
              const on = privacy[item.key];
              return (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-3 px-4 py-3.5"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white">{item.label}</p>
                    <p className="text-[11px] text-[#a89bb8]">{item.desc}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onUpdatePrivacy({ [item.key]: !on })}
                    className={`relative h-6 w-11 shrink-0 rounded-full transition cursor-pointer ${
                      on ? 'bg-[#ec008c]' : 'bg-white/20'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition ${
                        on ? 'left-5' : 'left-0.5'
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  function renderDeletePostModal() {
    if (!confirmDeletePost) return null;
    return (
      <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4">
        <div className="w-full max-w-sm space-y-3 rounded-3xl border border-[#f43f5e]/45 bg-[#12091e] p-5 text-white">
          <div className="flex items-center gap-2 text-[#fda4af]">
            <Trash2 className="h-5 w-5" />
            <h3 className="font-display text-lg font-bold">Delete Post?</h3>
          </div>
          <p className="text-xs leading-relaxed text-[#d8c8eb]">
            This permanently removes this post, its media reference, comments, and offline cache entry, and updates your engagement totals. Ownership is verified before deletion.
          </p>
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => setConfirmDeletePost(null)}
              className="flex-1 rounded-xl bg-white/10 py-2.5 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onDeletePost(confirmDeletePost.id);
                setConfirmDeletePost(null);
              }}
              className="flex-1 rounded-xl bg-[#e11d48] py-2.5 text-xs font-bold text-white cursor-pointer"
            >
              Delete Permanently
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- SUB-VIEW: SETTINGS & PRIVACY (Matches WA0007, WA0014, WA0015, WA0017 in Neon Theme) ---
  if (subView === 'settings') {
    return (
      <div className="min-h-full w-full overflow-y-auto bg-black pb-28 text-white no-scrollbar">
        <div className="flex items-center justify-between px-4 pt-5 pb-3">
          <button
            type="button"
            onClick={() => setSubView('profile')}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="font-display text-lg font-bold">Settings &amp; Privacy</h1>
          <div className="w-9" />
        </div>

        <div className="space-y-4 px-4">
          {/* Account Card */}
          <button
            type="button"
            onClick={() => {
              setEditName(myProfile?.displayName ?? '');
              setEditHandle(myProfile?.handle ?? '');
              setEditBio(myProfile?.bio ?? '');
              setEditCategory(myProfile?.category ?? 'Music');
              setShowEdit(true);
            }}
            className="flex w-full items-center gap-3 rounded-2xl tu-card-purple p-3.5 text-left cursor-pointer"
          >
            <CreatorAvatar
              name={myProfile?.displayName || 'Talent Unbound'}
              avatarUrl={myProfile?.avatarUrl || OFFICIAL_APP_ICON}
              size={48}
              isLiveRing
            />
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-base font-bold text-white">
                {myProfile?.displayName || 'Talent Unbound'}
              </p>
              <p className="truncate text-xs text-[#a89bb8]">
                {myProfile?.handle || '@TalentUnbound'}
              </p>
            </div>
            <ChevronRight className="h-5 w-5 text-[#a89bb8]" />
          </button>

          {/* Activity Group */}
          <div>
            <p className="mb-2 px-1 text-xs font-bold text-[#a89bb8]">Activity</p>
            <div className="overflow-hidden rounded-2xl tu-card-purple divide-y divide-white/10">
              <button
                type="button"
                onClick={() => setSubView('manage_posts')}
                className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-white/5 cursor-pointer"
              >
                <Film className="h-4 w-4 text-[#ff79c6]" />
                <span className="flex-1 text-sm font-medium">
                  Manage posts ({myOwnPosts.length})
                </span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
              <button
                type="button"
                onClick={() => setSubView('notifications')}
                className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-white/5 cursor-pointer"
              >
                <Bell className="h-4 w-4 text-[#d8b4fe]" />
                <span className="flex-1 text-sm font-medium">Notifications</span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
              <button
                type="button"
                onClick={() => setShowQR(true)}
                className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-white/5 cursor-pointer"
              >
                <QrCode className="h-4 w-4 text-[#d8b4fe]" />
                <span className="flex-1 text-sm font-medium">Your QR code</span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
            </div>
          </div>

          {/* Account & Security Group */}
          <div>
            <p className="mb-2 px-1 text-xs font-bold text-[#a89bb8]">Account</p>
            <div className="overflow-hidden rounded-2xl tu-card-purple divide-y divide-white/10">
              <button
                type="button"
                onClick={() => setShowEdit(true)}
                className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-white/5 cursor-pointer"
              >
                <User className="h-4 w-4 text-[#d8b4fe]" />
                <span className="flex-1 text-sm font-medium">Account Management</span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
              <button
                type="button"
                onClick={() => setSubView('interactions')}
                className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-white/5 cursor-pointer"
              >
                <Lock className="h-4 w-4 text-[#d8b4fe]" />
                <span className="flex-1 text-sm font-medium">
                  Privacy &amp; Interactions
                </span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
              <button
                type="button"
                onClick={() => setSubView('security')}
                className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-white/5 cursor-pointer"
              >
                <Shield className="h-4 w-4 text-[#d8b4fe]" />
                <span className="flex-1 text-sm font-medium">
                  Security &amp; Permissions
                </span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
              <div className="flex items-center justify-between px-4 py-3.5">
                <div className="flex items-center gap-3">
                  <Sparkles className="h-4 w-4 text-[#d8b4fe]" />
                  <span className="text-sm font-medium">Language</span>
                </div>
                <select
                  value={currentLanguage}
                  onChange={(e) => onSelectLanguage(e.target.value as AppLanguage)}
                  className="rounded-lg bg-[#1d122e] px-2.5 py-1 text-xs font-semibold text-white outline-none"
                >
                  {APP_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center justify-between px-4 py-3.5">
                <div className="flex items-center gap-3">
                  <Clock className="h-4 w-4 text-[#d8b4fe]" />
                  <span className="text-sm font-medium">Dark Mode</span>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleDarkTheme(!darkTheme)}
                  className={`relative h-6 w-11 rounded-full transition cursor-pointer ${
                    darkTheme ? 'bg-[#ec008c]' : 'bg-white/20'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition ${
                      darkTheme ? 'left-5' : 'left-0.5'
                    }`}
                  />
                </button>
              </div>
              <button
                type="button"
                onClick={onFreeUpCache}
                className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-white/5 cursor-pointer"
              >
                <Trash2 className="h-4 w-4 text-[#d8b4fe]" />
                <span className="flex-1 text-sm font-medium">Free up space</span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
              <button
                type="button"
                onClick={() => setSubView('delete_account')}
                className="flex w-full items-center gap-3 px-4 py-3.5 text-left text-[#fda4af] hover:bg-[#f43f5e]/10 cursor-pointer"
              >
                <ShieldAlert className="h-4 w-4" />
                <span className="flex-1 text-sm font-bold">Delete Account</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Support & About */}
          <div>
            <p className="mb-2 px-1 text-xs font-bold text-[#a89bb8]">
              Support &amp; Policies
            </p>
            <div className="overflow-hidden rounded-2xl tu-card-purple divide-y divide-white/10">
              <button
                type="button"
                onClick={() => setLegalDoc('privacy')}
                className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-white/5 cursor-pointer"
              >
                <Shield className="h-4 w-4 text-[#d8b4fe]" />
                <span className="flex-1 text-sm font-medium">Privacy Policy</span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
              <button
                type="button"
                onClick={() => setLegalDoc('terms')}
                className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-white/5 cursor-pointer"
              >
                <Info className="h-4 w-4 text-[#d8b4fe]" />
                <span className="flex-1 text-sm font-medium">Terms of Service</span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
              <button
                type="button"
                onClick={() => setLegalDoc('community')}
                className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-white/5 cursor-pointer"
              >
                <HelpCircle className="h-4 w-4 text-[#d8b4fe]" />
                <span className="flex-1 text-sm font-medium">
                  Community Guidelines
                </span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
              <button
                type="button"
                onClick={() => setLegalDoc('deletion_info')}
                className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-white/5 cursor-pointer"
              >
                <Trash2 className="h-4 w-4 text-[#d8b4fe]" />
                <span className="flex-1 text-sm font-medium">
                  Data Deletion Instructions
                </span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
              <PWAInstallButton />
              <button
                type="button"
                onClick={() => setShowAbout(true)}
                className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-white/5 cursor-pointer"
              >
                <Info className="h-4 w-4 text-[#ff79c6]" />
                <span className="flex-1 truncate text-sm font-medium">
                  About Talent Unbound
                </span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onSignOut}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#be123c] to-[#ec008c] font-display text-sm font-bold text-white cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Log Out</span>
          </button>

          <p className="text-center text-[10px] text-[#7c6f8e]">
            Talent Unbound • Independent Global Creator Platform
          </p>
        </div>

        {/* About Modal */}
        {showAbout && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
            <div className="w-full max-w-sm space-y-3 rounded-3xl border border-[#a855f7]/35 bg-[#12091e] p-5 text-center text-white">
              <img
                src={OFFICIAL_APP_ICON}
                alt="Talent Unbound"
                referrerPolicy="no-referrer"
                className="mx-auto h-20 w-20 rounded-2xl border border-[#ff2aa3]/50 object-cover tu-glow-icon"
              />
              <h3 className="font-display text-xl font-extrabold tu-gradient-text">
                Talent Unbound
              </h3>
              <p className="text-xs text-[#a89bb8]">
                An independent global platform for short-form videos, creativity, LIVE experiences, and creator monetization.
              </p>
              <button
                type="button"
                onClick={() => {
                  setShowAbout(false);
                  setLegalDoc('privacy');
                }}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#ec008c]/20 px-4 py-2 text-xs font-bold text-[#ff79c6] hover:underline cursor-pointer"
              >
                <Shield className="h-3.5 w-3.5" />
                <span>Legal &amp; Privacy Notice</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAbout(false)}
                className="mt-2 h-11 w-full rounded-xl bg-[#ec008c] text-sm font-bold text-white cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}

        {/* Branded QR Share Card */}
        {showQR && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
            <div className="w-full max-w-xs space-y-3 rounded-3xl border border-[#a855f7]/40 bg-[#12091e] p-5 text-center text-white">
              <h3 className="font-display text-lg font-bold">
                {myProfile?.handle || '@TalentUnbound'}
              </h3>
              <div className="mx-auto flex h-44 w-44 items-center justify-center rounded-2xl bg-white p-3">
                <QrCode className="h-36 w-36 text-[#12091e]" />
              </div>
              <p className="text-[11px] text-[#a89bb8] break-all">
                {profileShareUrl}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={copyProfileLink}
                  className="flex-1 rounded-xl bg-[#ec008c] py-2.5 text-xs font-bold text-white cursor-pointer"
                >
                  Copy Link
                </button>
                <button
                  type="button"
                  onClick={() => setShowQR(false)}
                  className="flex-1 rounded-xl bg-white/10 py-2.5 text-xs font-semibold cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        <LegalModal doc={legalDoc} onClose={() => setLegalDoc(null)} />
      </div>
    );
  }

  // --- SUB-VIEW: SECURITY ---
  if (subView === 'security') {
    const blocked = privateAccount?.blockedUids ?? [];
    return (
      <div className="min-h-full w-full overflow-y-auto bg-black pb-28 text-white no-scrollbar">
        <div className="flex items-center justify-between px-4 pt-5 pb-3">
          <button
            type="button"
            onClick={() => setSubView('settings')}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="font-display text-lg font-bold">Security</h1>
          <div className="w-9" />
        </div>

        <div className="space-y-3 px-4">
          <div className="overflow-hidden rounded-2xl tu-card-purple divide-y divide-white/10">
            <button
              type="button"
              onClick={() => setShow2FAModal(true)}
              className="flex w-full items-center justify-between px-4 py-4 text-left hover:bg-white/5 cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <KeyRound className="h-4 w-4 text-[#d8b4fe]" />
                <span className="text-sm font-semibold">Password / PIN</span>
              </div>
              <span className="text-xs font-bold text-[#ff79c6]">Change</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (privateAccount?.twoFactorEnabled) {
                  onDisable2FA();
                } else {
                  setShow2FAModal(true);
                }
              }}
              className="flex w-full items-center justify-between px-4 py-4 text-left hover:bg-white/5 cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <Shield className="h-4 w-4 text-[#d8b4fe]" />
                <span className="text-sm font-semibold">Two-Step Verification</span>
              </div>
              <span
                className={`text-xs font-bold ${
                  privateAccount?.twoFactorEnabled
                    ? 'text-[#10d981]'
                    : 'text-[#a89bb8]'
                }`}
              >
                {privateAccount?.twoFactorEnabled ? 'Enabled' : 'Turn On'}
              </span>
            </button>
            <div className="flex items-center justify-between px-4 py-4">
              <div className="flex items-center gap-3">
                <Clock className="h-4 w-4 text-[#d8b4fe]" />
                <span className="text-sm font-semibold">Login Activity</span>
              </div>
              <span className="text-xs text-[#a89bb8]">Active Now</span>
            </div>
            <div className="flex items-center justify-between px-4 py-4">
              <div className="flex items-center gap-3">
                <Smartphone className="h-4 w-4 text-[#d8b4fe]" />
                <span className="text-sm font-semibold">Device Management</span>
              </div>
              <span className="text-xs text-[#a89bb8]">This Device</span>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-2xl border border-[#a855f7]/45 bg-gradient-to-r from-[#2e1065]/90 to-[#581c87]/70 p-4 tu-glow-icon">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#9333ea]/40 text-white">
              <ShieldCheck className="h-6 w-6" />
            </span>
            <div className="flex-1">
              <p className="font-display text-sm font-bold text-white">
                Your account is secure
              </p>
              <p className="text-[11px] text-[#e9d5ff]">
                Role: {myProfile?.role ?? 'CREATOR'} • SHA-256 PIN ready
              </p>
            </div>
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#10d981] text-black text-xs font-black">
              ✓
            </span>
          </div>

          {blocked.length > 0 && (
            <div className="space-y-2 pt-2">
              <p className="text-xs font-bold text-[#a89bb8]">
                {strings.blockedUsersTitle}
              </p>
              {blocked.map((bUid) => {
                const p = allProfiles.find((x) => x.userId === bUid);
                return (
                  <div
                    key={bUid}
                    className="flex items-center justify-between rounded-xl tu-card-purple px-3.5 py-2.5 text-xs"
                  >
                    <span>{p?.displayName || bUid}</span>
                    <button
                      type="button"
                      onClick={() => onUnblockUser(bUid)}
                      className="text-[#ff79c6] font-bold cursor-pointer"
                    >
                      Unblock
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {show2FAModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
            <div className="w-full max-w-sm space-y-3 rounded-3xl border border-[#a855f7]/35 bg-[#12091e] p-5 text-white">
              <h3 className="font-display text-lg font-bold">
                Enable Two-Step Verification
              </h3>
              <input
                type="password"
                value={pin}
                onChange={(e) =>
                  setPin(e.target.value.replace(/\D/g, '').slice(0, 6))
                }
                placeholder="4–6 digit PIN"
                className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-center tracking-widest outline-none"
              />
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Recovery phone (optional)"
                className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-sm outline-none"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShow2FAModal(false)}
                  className="flex-1 rounded-xl bg-white/10 py-2.5 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={pin.length < 4}
                  onClick={() => {
                    onEnable2FA(pin, phone);
                    setPin('');
                    setShow2FAModal(false);
                  }}
                  className="flex-1 rounded-xl bg-[#ec008c] py-2.5 text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
                >
                  Activate 2FA
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // --- SUB-VIEW: NOTIFICATIONS ---
  if (subView === 'notifications') {
    const pushOn = privateAccount?.pushNotificationsEnabled ?? true;
    return (
      <div className="min-h-full w-full overflow-y-auto bg-black pb-28 text-white no-scrollbar">
        <div className="flex items-center justify-between px-4 pt-5 pb-3">
          <button
            type="button"
            onClick={() => setSubView('settings')}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="font-display text-lg font-bold">Notifications</h1>
          <div className="w-9" />
        </div>

        <div className="space-y-4 px-4">
          <div className="flex items-center justify-between rounded-2xl tu-card-purple p-4">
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
              onClick={() =>
                onUpdateAlerts(
                  !pushOn,
                  privateAccount?.emailAlertsEnabled ?? true,
                  privateAccount?.phone ?? '',
                )
              }
              className={`relative h-7 w-12 rounded-full transition cursor-pointer ${
                pushOn ? 'bg-[#ec008c]' : 'bg-white/20'
              }`}
            >
              <span
                className={`absolute top-1 h-5 w-5 rounded-full bg-white transition ${
                  pushOn ? 'left-6' : 'left-1'
                }`}
              />
            </button>
          </div>

          <div className="overflow-hidden rounded-2xl tu-card-purple divide-y divide-white/10">
            {[
              { label: 'Likes', badge: 'bg-[#ec008c]/25 text-[#ff3ba7]' },
              { label: 'Comments', badge: 'bg-[#9333ea]/25 text-[#c084fc]' },
              { label: 'New Followers', badge: 'bg-[#2da8ff]/25 text-[#2da8ff]' },
              { label: 'Messages', badge: 'bg-[#7c3aed]/25 text-[#d8b4fe]' },
              { label: 'LIVE', badge: 'bg-[#ec008c]/25 text-[#ff79c6]' },
              { label: 'Security Alerts', badge: 'bg-[#f43f5e]/25 text-[#fda4af]' },
              { label: 'System Updates', badge: 'bg-[#10d981]/25 text-[#10d981]' },
            ].map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between px-4 py-3.5"
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`flex h-9 w-9 items-center justify-center rounded-xl ${row.badge}`}
                  >
                    <Bell className="h-4 w-4" />
                  </span>
                  <span className="text-sm font-semibold">{row.label}</span>
                </div>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // --- MAIN PROFILE VIEW (Pixel-match official_b29cb6fe.png) ---
  const profilePosts = allPosts.filter(
    (p) =>
      p.authorId === profile?.userId &&
      (isOwnProfile || p.visibility === 'public'),
  );
  const reelPosts = profilePosts.filter((p) => p.mediaType === 'VIDEO');
  const likedPosts = isOwnProfile
    ? allPosts.filter((p) => likedPostIds.includes(p.id))
    : [];
  const tabItems =
    profileTab === 'grid'
      ? profilePosts
      : profileTab === 'reels'
        ? reelPosts
        : profileTab === 'likes'
          ? likedPosts
          : [];

  return (
    <div className="min-h-full w-full overflow-y-auto bg-black pb-28 text-white no-scrollbar">
      <div className="tu-header-glow relative px-4 pt-4 pb-5">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => (onBack ? onBack() : onOpenFeed())}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-md hover:bg-black/55 cursor-pointer"
            aria-label="Back"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowMenu((v) => !v)}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-md hover:bg-black/55 cursor-pointer"
              aria-label="More options"
            >
              <MoreVertical className="h-5 w-5" />
            </button>
            {showMenu && (
              <div className="absolute right-0 top-12 z-30 w-52 overflow-hidden rounded-2xl border border-[#a855f7]/35 bg-[#12091e] shadow-2xl">
                {isOwnProfile && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowMenu(false);
                      setSubView('settings');
                    }}
                    className="flex w-full items-center gap-2.5 px-4 py-3 text-left text-xs font-semibold hover:bg-white/10 cursor-pointer"
                  >
                    <Shield className="h-4 w-4 text-[#ff79c6]" />
                    <span>Settings &amp; Privacy</span>
                  </button>
                )}
                {isOwnProfile && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowMenu(false);
                      setSubView('manage_posts');
                    }}
                    className="flex w-full items-center gap-2.5 px-4 py-3 text-left text-xs font-semibold hover:bg-white/10 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4 text-[#fda4af]" />
                    <span>Manage / Delete Posts</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowMenu(false);
                    copyProfileLink();
                  }}
                  className="flex w-full items-center gap-2.5 px-4 py-3 text-left text-xs font-semibold hover:bg-white/10 cursor-pointer"
                >
                  <Link2 className="h-4 w-4 text-[#2da8ff]" />
                  <span>Copy Profile Link</span>
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="mt-4 flex flex-col items-center text-center">
          <CreatorAvatar
            name={profile?.displayName || 'Talent Unbound'}
            avatarUrl={profile?.avatarUrl || OFFICIAL_APP_ICON}
            size={104}
            squareGlow
          />

          <h1 className="mt-4 flex items-center justify-center font-display text-2xl font-extrabold tracking-tight text-white">
            <span>{profile?.displayName || 'MUSIC'}</span>
            <CreatorBadgesRow
              verified={Boolean(profile?.verified)}
              monetized={false}
              hideMonetized
            />
          </h1>

          <p className="mt-0.5 text-sm font-medium text-[#b8a9cc]">
            {profile?.handle || '@MUSIC'}
          </p>

          <div className="mt-5 grid w-full max-w-[290px] grid-cols-3 gap-2">
            <div>
              <p className="font-display text-lg font-extrabold text-white tabular-nums">
                {formatCompactCount(profile?.followingCount ?? 0)}
              </p>
              <p className="text-[11px] text-[#a89bb8]">Following</p>
            </div>
            <div>
              <p className="font-display text-lg font-extrabold text-white tabular-nums">
                {formatCompactCount(profile?.followersCount ?? 0)}
              </p>
              <p className="text-[11px] text-[#a89bb8]">Followers</p>
            </div>
            <div>
              <p className="font-display text-lg font-extrabold text-white tabular-nums">
                {formatCompactCount(profile?.totalLikes ?? 0)}
              </p>
              <p className="text-[11px] text-[#a89bb8]">Likes</p>
            </div>
          </div>

          <p className="mt-4 max-w-[300px] text-xs leading-relaxed text-white/90">
            {profile?.bio || 'Music & Acoustic · Talent Unbound'}
          </p>
          {/* Optional user-supplied website link only (never auto-injected third-party org links) */}
          {profile?.websiteUrl &&
            isSafeHttpUrl(profile.websiteUrl) &&
            !profile.websiteUrl.toLowerCase().includes('grseirefugeesports.org') && (
              <a
                href={profile.websiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-[#a855f7]/35 bg-[#a855f7]/12 px-3 py-1 text-xs font-semibold text-[#d8b4fe] hover:underline"
              >
                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                <span className="max-w-[240px] truncate">{profile.websiteUrl}</span>
              </a>
            )}

          <div className="mt-5 flex w-full max-w-[290px] items-center justify-center gap-2">
            {isOwnProfile ? (
              <button
                type="button"
                onClick={() => {
                  setEditName(myProfile?.displayName ?? '');
                  setEditHandle(myProfile?.handle ?? '');
                  setEditBio(myProfile?.bio ?? '');
                  setEditCategory(myProfile?.category ?? 'Music');
                  setEditWebsite(myProfile?.websiteUrl ?? '');
                  setShowEdit(true);
                }}
                className="flex-1 rounded-xl bg-[#272031] py-2.5 text-sm font-bold text-white transition hover:bg-[#342a42] cursor-pointer"
              >
                Edit Profile
              </button>
            ) : (
              <button
                type="button"
                onClick={() => profile && onToggleFollow(profile.userId)}
                className={`flex-1 rounded-xl py-2.5 text-sm font-bold text-white transition cursor-pointer ${
                  isFollowingViewed
                    ? 'bg-[#272031] hover:bg-[#342a42]'
                    : 'bg-[#ec008c] tu-glow-pink hover:bg-[#ff1b99]'
                }`}
              >
                {isFollowingViewed ? 'Following' : 'Follow'}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (isOwnProfile) {
                  setSubView('settings');
                } else if (profile) {
                  onMessageCreator(profile);
                }
              }}
              className="flex-1 rounded-xl bg-[#1a1324] border border-white/10 py-2.5 text-sm font-bold text-white transition hover:bg-[#271d36] cursor-pointer"
            >
              {isOwnProfile ? 'Settings' : 'Message'}
            </button>

            <button
              type="button"
              onClick={copyProfileLink}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1a1324] border border-white/10 text-white hover:bg-[#271d36] cursor-pointer"
              aria-label="Share profile link"
            >
              <ChevronDown className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-4 border-y border-white/10 bg-black">
        {(
          [
            { id: 'grid', Icon: Grid3x3, label: 'Posts' },
            { id: 'reels', Icon: Film, label: 'Reels' },
            { id: 'likes', Icon: Heart, label: 'Likes' },
            { id: 'saved', Icon: Bookmark, label: 'Saved' },
          ] as const
        ).map((tab) => {
          const active = profileTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setProfileTab(tab.id)}
              className={`relative flex items-center justify-center py-3 transition cursor-pointer ${
                active ? 'text-white' : 'text-[#7c6f8e] hover:text-white/80'
              }`}
              aria-label={tab.label}
            >
              <tab.Icon className="h-5 w-5" />
              {active && (
                <span className="absolute inset-x-0 bottom-0 h-[2.5px] bg-[#ec008c]" />
              )}
            </button>
          );
        })}
      </div>

      {profileTab === 'saved' ? (
        savedOfflinePosts.length === 0 ? (
          <p className="py-16 text-center text-sm text-[#a89bb8]">
            No posts published yet.
          </p>
        ) : (
          <div className="grid grid-cols-3 gap-[2px] bg-black">
            {savedOfflinePosts.map((c) => (
              <button
                key={c.postId}
                type="button"
                onClick={onOpenFeed}
                className="relative aspect-[3/4] overflow-hidden bg-[#12091e] cursor-pointer"
              >
                <PostMediaGraphic
                  mediaUrl={c.mediaUrl}
                  localDrawableKey={c.localDrawableKey}
                  alt={c.caption}
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-1.5 pb-1.5 pt-5 text-left">
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-white tabular-nums">
                    <Play className="h-2.5 w-2.5 fill-white" />
                    {formatCompactCount(c.viewsCount)}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )
      ) : tabItems.length === 0 ? (
        <p className="py-16 text-center text-sm text-[#a89bb8]">
          No posts published yet.
        </p>
      ) : (
        <div className="grid grid-cols-3 gap-[2px] bg-black">
          {tabItems.map((post) => {
            const allowDelete =
              myProfile &&
              canDeletePost(myProfile.userId, myProfile.role, post.authorId);
            return (
              <div
                key={post.id}
                className="relative aspect-[3/4] overflow-hidden bg-[#12091e]"
              >
                <button
                  type="button"
                  onClick={onOpenFeed}
                  className="h-full w-full cursor-pointer"
                >
                  <PostMediaGraphic
                    mediaUrl={post.mediaUrl}
                    localDrawableKey={post.localDrawableKey}
                    alt={post.caption}
                    className="h-full w-full object-cover"
                  />
                </button>
                {allowDelete && (
                  <button
                    type="button"
                    onClick={() => setConfirmDeletePost(post)}
                    className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/65 text-[#fda4af] hover:bg-[#e11d48] hover:text-white cursor-pointer"
                    aria-label="Delete post"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-1.5 pb-1.5 pt-5 text-left">
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-white tabular-nums">
                    <Play className="h-2.5 w-2.5 fill-white" />
                    {formatCompactCount(post.viewsCount)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showEdit && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 sm:items-center sm:p-4">
          <div className="w-full max-w-md space-y-3 rounded-t-3xl border border-[#a855f7]/35 bg-[#12091e] p-5 text-white sm:rounded-3xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">
                {strings.editProfile}
              </h3>
              <button
                type="button"
                onClick={() => setShowEdit(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              placeholder="Display Name"
              className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-sm outline-none"
            />
            <input
              value={editHandle}
              onChange={(e) => setEditHandle(e.target.value)}
              placeholder="@handle"
              className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-sm outline-none"
            />
            <textarea
              rows={2}
              value={editBio}
              onChange={(e) => setEditBio(e.target.value)}
              placeholder="Bio"
              className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-sm outline-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                value={editCategory}
                onChange={(e) => setEditCategory(e.target.value)}
                placeholder="Category"
                className="rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-sm outline-none"
              />
              <input
                value={editLocation}
                onChange={(e) => setEditLocation(e.target.value)}
                placeholder="Location"
                className="rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-sm outline-none"
              />
            </div>
            <input
              type="url"
              value={editWebsite}
              onChange={(e) => setEditWebsite(e.target.value)}
              placeholder="Optional website (https://...)"
              className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-sm outline-none"
            />
            <button
              type="button"
              onClick={() => {
                onUpdateProfile({
                  displayName: editName,
                  handle: editHandle,
                  bio: editBio,
                  category: editCategory,
                  websiteUrl: editWebsite,
                  location: editLocation,
                });
                setShowEdit(false);
              }}
              className="h-12 w-full rounded-2xl bg-[#ec008c] font-display text-sm font-bold text-white cursor-pointer"
            >
              Save Changes
            </button>
          </div>
        </div>
      )}

      {confirmDeletePost && renderDeletePostModal()}
    </div>
  );
}
