import {
  ArrowLeft,
  Bell,
  Bookmark,
  Camera,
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
  Menu,
  Moon,
  MoreVertical,
  Play,
  QrCode,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { LegalModal, type LegalDocType } from '../components/LegalModals';
import { PWAInstallButton } from '../components/PWAInstallButton';
import {
  CreatorAvatar,
  CreatorBadgesRow,
  PostMediaGraphic,
} from '../components/MediaHelpers';
import {
  ProfileMenuDrawer,
  type ProfileMenuTarget,
} from '../components/ProfileMenuDrawer';
import {
  SettingsDetailView,
  type SettingsDetailKey,
} from '../components/SettingsDetailView';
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
import {
  canDeletePost,
  isSafeAvatarSrc,
  isSafeHttpUrl,
  validateUploadFile,
} from '../utils/securityPolicy';
import { formatCompactCount, verifyPin } from '../utils/securityUtils';

export type StudioLaunchTab =
  | 'dashboard'
  | 'partner'
  | 'artists'
  | 'wallet'
  | 'tools'
  | 'account_check'
  | 'academy'
  | 'advertise';

type ProfileSubView =
  | 'profile'
  | 'settings'
  | 'security'
  | 'notifications'
  | 'manage_posts'
  | 'delete_account'
  | 'interactions'
  | 'activity_centre'
  | 'watch_history'
  | 'offline_videos'
  | 'favorites'
  | 'detail';

interface ProfileScreenProps {
  strings: AppStrings;
  currentLanguage: AppLanguage;
  darkTheme: boolean;
  myProfile: PublicProfile | null;
  viewedProfile: PublicProfile | null;
  isOwnProfile: boolean;
  isFollowingViewed: boolean;
  privateAccount: PrivateAccount | null;
  supabaseAccessToken?: string | null;
  allPosts: SocialPost[];
  likedPostIds: string[];
  watchHistoryIds?: string[];
  favoritePostIds?: string[];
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
    avatarUrl?: string | null;
    websiteUrl?: string;
    location?: string;
  }) => void;
  onEnable2FA: (pin: string, phone: string) => void;
  onDisable2FA: () => void;
  onUpdateAlerts: (sms: boolean, email: boolean, phone: string) => void;
  onUpdatePrivacy: (patch: Partial<PrivacySettings>) => void;
  onFreeUpCache: () => void;
  onDeletePost: (postId: string) => void;
  onVerifyPassword?: (password: string) => Promise<{ ok: boolean; error?: string }>;
  onDeleteAccount: (password?: string) => Promise<DeletionRequestRecord> | DeletionRequestRecord;
  onUnblockUser: (targetUid: string) => void;
  onUnmuteUser?: (targetUid: string) => void;
  onToggleDeactivate?: (deactivated: boolean) => void;
  onDownloadData?: () => void;
  onSubmitProblemReport?: (reason: string) => void;
  onOpenStudioTab?: (tab: StudioLaunchTab) => void;
  onOpenLiveStudio?: () => void;
  onOpenSupport?: (mode: 'ai' | 'human') => void;
  onToggleFollow: (targetUid: string) => void;
  onMessageCreator: (creator: PublicProfile) => void;
  onBack?: () => void;
  onOpenFeed: () => void;
  onSignOut: () => void;
  onToast: (msg: string) => void;
  authAssuranceLevel?: 'aal1' | 'aal2' | 'unknown';
  showOwnerBootstrap?: boolean;
  onClaimOwnerBootstrap?: (
    bootstrapToken: string,
  ) => Promise<{ ok: boolean; message?: string; error?: string }>;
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
  supabaseAccessToken = null,
  allPosts,
  likedPostIds,
  watchHistoryIds = [],
  favoritePostIds = [],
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
  onVerifyPassword,
  onDeleteAccount,
  onUnblockUser,
  onUnmuteUser,
  onToggleDeactivate,
  onDownloadData,
  onSubmitProblemReport,
  onOpenStudioTab,
  onOpenLiveStudio,
  onOpenSupport,
  onToggleFollow,
  onMessageCreator,
  onBack,
  onOpenFeed,
  onSignOut,
  onToast,
  authAssuranceLevel = 'unknown',
  showOwnerBootstrap = false,
  onClaimOwnerBootstrap,
}: ProfileScreenProps) {
  const [subView, setSubView] = useState<ProfileSubView>(initialSubView);
  const [detailKey, setDetailKey] = useState<SettingsDetailKey>('account_info');
  const [profileTab, setProfileTab] = useState<'grid' | 'reels' | 'likes' | 'saved'>('grid');
  const [showMenu, setShowMenu] = useState(false);
  const [showDrawer, setShowDrawer] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [bootstrapTokenInput, setBootstrapTokenInput] = useState('');
  const [bootstrapBusy, setBootstrapBusy] = useState(false);
  const [bootstrapResult, setBootstrapResult] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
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
  const [editAvatarUrl, setEditAvatarUrl] = useState<string | null>(
    myProfile?.avatarUrl ?? null,
  );
  const [editAvatarError, setEditAvatarError] = useState<string | null>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const openEditModal = () => {
    setEditName(myProfile?.displayName ?? '');
    setEditHandle(myProfile?.handle ?? '');
    setEditBio(myProfile?.bio ?? '');
    setEditCategory(myProfile?.category ?? 'Music');
    setEditWebsite(myProfile?.websiteUrl ?? '');
    setEditLocation(userLocation);
    setEditAvatarUrl(myProfile?.avatarUrl ?? null);
    setEditAvatarError(null);
    setShowEdit(true);
  };

  const handleAvatarFileSelected = (file: File | undefined) => {
    if (!file) return;
    setEditAvatarError(null);
    const check = validateUploadFile(file);
    if (!check.ok || !file.type.startsWith('image/')) {
      setEditAvatarError(
        check.error ?? 'Please select a valid PNG, JPG, WebP, or GIF image.',
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawDataUrl) {
        setEditAvatarError('Could not read the selected image.');
        return;
      }
      const img = new Image();
      img.onload = () => {
        const size = 360;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setEditAvatarUrl(rawDataUrl);
          return;
        }
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        const compressed = canvas.toDataURL(
          file.type === 'image/png' ? 'image/png' : 'image/jpeg',
          0.86,
        );
        const finalSrc = isSafeAvatarSrc(compressed) ? compressed : rawDataUrl;
        setEditAvatarUrl(finalSrc);
        if (isOwnProfile && !showEdit && myProfile) {
          onUpdateProfile({
            displayName: myProfile.displayName,
            handle: myProfile.handle,
            bio: myProfile.bio ?? '',
            category: myProfile.category ?? 'Music',
            avatarUrl: finalSrc,
            websiteUrl: myProfile.websiteUrl ?? undefined,
            location: userLocation,
          });
        }
      };
      img.onerror = () => {
        setEditAvatarError('Could not process that image file.');
      };
      img.src = rawDataUrl;
    };
    reader.onerror = () => {
      setEditAvatarError('Failed to load image file.');
    };
    reader.readAsDataURL(file);
  };

  // 2FA modal state
  const [pin, setPin] = useState('');
  const [phone, setPhone] = useState(privateAccount?.phone ?? '');

  // Delete account verified workflow state
  const [delChecked, setDelChecked] = useState(false);
  const [delEmailInput, setDelEmailInput] = useState('');
  const [delPasswordInput, setDelPasswordInput] = useState('');
  const [delPinInput, setDelPinInput] = useState('');
  const [delPhrase, setDelPhrase] = useState('');
  const [delError, setDelError] = useState<string | null>(null);
  const [delSubmitting, setDelSubmitting] = useState(false);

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

  const openDetail = (key: SettingsDetailKey) => {
    setDetailKey(key);
    setSubView('detail');
  };

  const handleMenuNavigate = (target: ProfileMenuTarget) => {
    switch (target) {
      case 'balance':
      case 'gifts':
      case 'earnings':
      case 'transactions':
      case 'withdrawals':
        onOpenStudioTab?.('wallet');
        return;
      case 'creator_studio':
        onOpenStudioTab?.('dashboard');
        return;
      case 'creator_academy':
        onOpenStudioTab?.('academy');
        return;
      case 'promote':
      case 'creator_benefits':
        onOpenStudioTab?.('advertise');
        return;
      case 'account_check':
        onOpenStudioTab?.('account_check');
        return;
      case 'live_centre':
        if (onOpenLiveStudio) onOpenLiveStudio();
        else onOpenStudioTab?.('tools');
        return;
      case 'activity_centre':
        setSubView('activity_centre');
        return;
      case 'watch_history':
        setSubView('watch_history');
        return;
      case 'offline_videos':
        setSubView('offline_videos');
        return;
      case 'saved_videos':
        setProfileTab('saved');
        setSubView('profile');
        return;
      case 'favorites':
        setSubView('favorites');
        return;
      case 'qr_code':
        setSubView('settings');
        setShowQR(true);
        return;
      case 'share_profile':
        copyProfileLink();
        return;
      case 'edit_profile':
        openEditModal();
        return;
      case 'settings':
        setSubView('settings');
        return;
      case 'help_centre':
        openDetail('help_centre');
        return;
      case 'about':
        setSubView('settings');
        setShowAbout(true);
        return;
      case 'logout':
        onSignOut();
        return;
    }
  };

  // --- SUB-VIEW: SETTINGS DETAIL ---
  if (subView === 'detail') {
    return (
      <SettingsDetailView
        detailKey={detailKey}
        myProfile={myProfile}
        privateAccount={privateAccount}
        allProfiles={allProfiles}
        privacy={privacy}
        userLocation={userLocation}
        onBack={() => setSubView('settings')}
        onUpdatePrivacy={onUpdatePrivacy}
        onUnblockUser={onUnblockUser}
        onUnmuteUser={(targetUid) => onUnmuteUser?.(targetUid)}
        onToggleDeactivate={(deactivated) => onToggleDeactivate?.(deactivated)}
        onDownloadData={() => onDownloadData?.()}
        onSubmitReport={(reason) => onSubmitProblemReport?.(reason)}
        onSignOut={onSignOut}
        onToast={onToast}
      />
    );
  }

  // --- SUB-VIEW: PERSONAL TOOLS (Watch History, Favorites, Offline, Activity Centre) ---
  if (
    subView === 'watch_history' ||
    subView === 'favorites' ||
    subView === 'offline_videos' ||
    subView === 'activity_centre'
  ) {
    const toolTitle =
      subView === 'watch_history'
        ? 'Watch History'
        : subView === 'favorites'
          ? 'Favorites'
          : subView === 'offline_videos'
            ? 'Offline Videos'
            : 'Activity Centre';

    const listPosts =
      subView === 'watch_history'
        ? watchHistoryIds
            .map((id) => allPosts.find((p) => p.id === id))
            .filter((p): p is SocialPost => Boolean(p))
        : subView === 'favorites'
          ? allPosts.filter((p) => favoritePostIds.includes(p.id))
          : [];

    return (
      <div className="tu-scroll-page h-full w-full bg-black text-white no-scrollbar">
        <div className="tu-safe-header flex items-center justify-between pb-3">
          <button
            type="button"
            onClick={() => setSubView('profile')}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="font-display text-lg font-bold">{toolTitle}</h1>
          <div className="w-9" />
        </div>

        <div className="space-y-3 px-4">
          {subView === 'activity_centre' ? (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl tu-card-purple p-4">
                  <p className="text-[11px] text-[#a89bb8]">Videos Watched</p>
                  <p className="mt-1 font-display text-2xl font-extrabold tabular-nums text-white">
                    {watchHistoryIds.length}
                  </p>
                </div>
                <div className="rounded-2xl tu-card-purple p-4">
                  <p className="text-[11px] text-[#a89bb8]">Favorites</p>
                  <p className="mt-1 font-display text-2xl font-extrabold tabular-nums text-white">
                    {favoritePostIds.length}
                  </p>
                </div>
                <div className="rounded-2xl tu-card-purple p-4">
                  <p className="text-[11px] text-[#a89bb8]">Liked Videos</p>
                  <p className="mt-1 font-display text-2xl font-extrabold tabular-nums text-white">
                    {likedPostIds.length}
                  </p>
                </div>
                <div className="rounded-2xl tu-card-purple p-4">
                  <p className="text-[11px] text-[#a89bb8]">Saved Offline</p>
                  <p className="mt-1 font-display text-2xl font-extrabold tabular-nums text-white">
                    {savedOfflinePosts.length}
                  </p>
                </div>
              </div>
              <div className="overflow-hidden rounded-2xl tu-card-purple divide-y divide-white/10">
                <button
                  type="button"
                  onClick={() => setSubView('watch_history')}
                  className="flex w-full items-center justify-between px-4 py-3.5 text-left text-sm font-semibold hover:bg-white/5 cursor-pointer"
                >
                  <span>View Watch History</span>
                  <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
                </button>
                <button
                  type="button"
                  onClick={() => setSubView('favorites')}
                  className="flex w-full items-center justify-between px-4 py-3.5 text-left text-sm font-semibold hover:bg-white/5 cursor-pointer"
                >
                  <span>View Favorites</span>
                  <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
                </button>
                <button
                  type="button"
                  onClick={() => setSubView('offline_videos')}
                  className="flex w-full items-center justify-between px-4 py-3.5 text-left text-sm font-semibold hover:bg-white/5 cursor-pointer"
                >
                  <span>Manage Offline Videos</span>
                  <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
                </button>
              </div>
            </div>
          ) : subView === 'offline_videos' ? (
            savedOfflinePosts.length === 0 ? (
              <p className="py-12 text-center text-xs text-[#a89bb8]">
                No offline videos saved yet. Tap Save on any video in the feed.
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
                  </button>
                ))}
              </div>
            )
          ) : listPosts.length === 0 ? (
            <p className="py-12 text-center text-xs text-[#a89bb8]">
              {subView === 'watch_history'
                ? 'Your watch history is empty. Watch or interact with videos in the feed.'
                : 'No favorite videos yet. Tap Favorite on videos you want to revisit.'}
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-[2px] bg-black">
              {listPosts.map((post) => (
                <button
                  key={post.id}
                  type="button"
                  onClick={onOpenFeed}
                  className="relative aspect-[3/4] overflow-hidden bg-[#12091e] cursor-pointer"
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
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-1.5 pb-1.5 pt-5 text-left">
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-white tabular-nums">
                      <Play className="h-2.5 w-2.5 fill-white" />
                      {formatCompactCount(post.viewsCount)}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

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
      if (!delPasswordInput) {
        setDelError('Enter your current account password to confirm deletion.');
        return;
      }
      if (onVerifyPassword) {
        const pwCheck = await onVerifyPassword(delPasswordInput);
        if (!pwCheck.ok) {
          setDelError(pwCheck.error ?? 'Password confirmation failed.');
          return;
        }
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
      setDelSubmitting(true);
      try {
        const receipt = await onDeleteAccount(delPasswordInput);
        onToast(`Account deleted (${receipt.referenceId}). Session revoked.`);
      } catch (err) {
        setDelError(err instanceof Error ? err.message : 'Account deletion could not be completed.');
      } finally {
        setDelSubmitting(false);
      }
    };

    return (
      <div className="tu-scroll-page h-full w-full bg-black text-white no-scrollbar">
        <div className="tu-safe-header flex items-center justify-between pb-3">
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
            <input
              type="password"
              value={delPasswordInput}
              onChange={(e) => setDelPasswordInput(e.target.value)}
              placeholder="Re-enter your current password"
              autoComplete="current-password"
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
              disabled={delSubmitting}
              onClick={handleConfirmDeleteAccount}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#e11d48] font-display text-sm font-bold text-white hover:bg-[#be123c] disabled:opacity-50 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
              <span>{delSubmitting ? 'Deleting Account...' : 'Permanently Delete My Account'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- SUB-VIEW: MANAGE POSTS (Complete Post Deletion) ---
  if (subView === 'manage_posts') {
    return (
      <div className="tu-scroll-page h-full w-full bg-black text-white no-scrollbar">
        <div className="tu-safe-header flex items-center justify-between pb-3">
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
      <div className="tu-scroll-page h-full w-full bg-black text-white no-scrollbar">
        <div className="tu-safe-header flex items-center justify-between pb-3">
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
      <div className="tu-scroll-page h-full w-full bg-black text-white no-scrollbar">
        <div className="tu-safe-header flex items-center justify-between pb-3">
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
              name={myProfile?.displayName || 'Creator'}
              avatarUrl={myProfile?.avatarUrl || OFFICIAL_APP_ICON}
              size={48}
              isLiveRing
            />
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-base font-bold text-white">
                {myProfile?.displayName || 'Creator'}
              </p>
              <p className="truncate text-xs text-[#a89bb8]">
                {myProfile?.handle || '@creator'}
              </p>
            </div>
            <ChevronRight className="h-5 w-5 text-[#a89bb8]" />
          </button>

          {/* Group 1: Activity */}
          <div>
            <p className="mb-2 px-1 text-[10px] font-bold uppercase tracking-wider text-[#a89bb8]">
              Activity
            </p>
            <div className="overflow-hidden rounded-2xl tu-card-purple divide-y divide-white/10">
              {(
                [
                  { label: `Manage Posts (${myOwnPosts.length})`, action: () => setSubView('manage_posts'), icon: Film, accent: 'text-[#ff79c6]' },
                  { label: 'Content Preferences', action: () => openDetail('content_preferences'), icon: Sparkles, accent: 'text-[#d8b4fe]' },
                  { label: 'LIVE Settings', action: () => openDetail('live_settings'), icon: Play, accent: 'text-[#ec008c]' },
                  { label: 'Notifications', action: () => setSubView('notifications'), icon: Bell, accent: 'text-[#d8b4fe]' },
                  { label: `Screen Time & Well-being (${privacy.screenTimeMinutes}m)`, action: () => openDetail('screen_time'), icon: Clock, accent: 'text-[#c084fc]' },
                  { label: 'Family Safety / Family Pairing', action: () => openDetail('family_safety'), icon: ShieldCheck, accent: 'text-[#10d981]' },
                ]
              ).map((row) => (
                <button
                  key={row.label}
                  type="button"
                  onClick={row.action}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/5 cursor-pointer"
                >
                  <row.icon className={`h-4 w-4 shrink-0 ${row.accent}`} />
                  <span className="flex-1 text-sm font-medium">{row.label}</span>
                  <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
                </button>
              ))}
            </div>
          </div>

          {/* Group 2: Account */}
          <div>
            <p className="mb-2 px-1 text-[10px] font-bold uppercase tracking-wider text-[#a89bb8]">
              Account
            </p>
            <div className="overflow-hidden rounded-2xl tu-card-purple divide-y divide-white/10">
              {(
                [
                  { label: 'Account Information', action: () => openDetail('account_info'), icon: User },
                  { label: 'Personal Information', action: () => openDetail('personal_info'), icon: Info },
                  { label: 'Username & Profile', action: () => openEditModal(), icon: Sparkles },
                  { label: 'Email & Phone', action: () => openDetail('account_info'), icon: Smartphone },
                  { label: 'Password (Server Auth Required)', action: () => openDetail('password'), icon: KeyRound },
                  { label: `Account Type (${privacy.accountType})`, action: () => openDetail('account_type'), icon: Shield },
                  { label: 'Switch Account', action: () => openDetail('switch_account'), icon: User },
                  { label: 'Deactivate Account', action: () => openDetail('deactivate'), icon: Clock },
                ]
              ).map((row) => (
                <button
                  key={row.label}
                  type="button"
                  onClick={row.action}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/5 cursor-pointer"
                >
                  <row.icon className="h-4 w-4 shrink-0 text-[#d8b4fe]" />
                  <span className="flex-1 text-sm font-medium">{row.label}</span>
                  <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
                </button>
              ))}
              <button
                type="button"
                onClick={() => setSubView('delete_account')}
                className="flex w-full items-center gap-3 px-4 py-3 text-left text-[#fda4af] hover:bg-[#f43f5e]/10 cursor-pointer"
              >
                <ShieldAlert className="h-4 w-4" />
                <span className="flex-1 text-sm font-bold">Delete Account</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Group 3: Security & Permissions */}
          <div>
            <p className="mb-2 px-1 text-[10px] font-bold uppercase tracking-wider text-[#a89bb8]">
              Security &amp; Permissions
            </p>
            <div className="overflow-hidden rounded-2xl tu-card-purple divide-y divide-white/10">
              {(
                [
                  { label: 'Security Check & 2FA', action: () => setSubView('security'), icon: ShieldCheck },
                  { label: 'Login Activity', action: () => openDetail('login_activity'), icon: Clock },
                  { label: 'Devices', action: () => openDetail('devices'), icon: Smartphone },
                  { label: 'Passkeys (Unavailable in Preview)', action: () => openDetail('passkeys'), icon: KeyRound },
                  { label: 'App Permissions', action: () => openDetail('app_permissions'), icon: Lock },
                  { label: 'Download Your Data (JSON)', action: () => openDetail('download_data'), icon: Upload },
                ]
              ).map((row) => (
                <button
                  key={row.label}
                  type="button"
                  onClick={row.action}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/5 cursor-pointer"
                >
                  <row.icon className="h-4 w-4 shrink-0 text-[#c084fc]" />
                  <span className="flex-1 text-sm font-medium">{row.label}</span>
                  <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
                </button>
              ))}
            </div>
          </div>

          {/* Group 4: Visibility & Privacy */}
          <div>
            <p className="mb-2 px-1 text-[10px] font-bold uppercase tracking-wider text-[#a89bb8]">
              Visibility &amp; Privacy
            </p>
            <div className="overflow-hidden rounded-2xl tu-card-purple divide-y divide-white/10">
              <button
                type="button"
                onClick={() => openDetail('visibility_privacy')}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/5 cursor-pointer"
              >
                <Lock className="h-4 w-4 text-[#ff79c6]" />
                <span className="flex-1 text-sm font-medium">
                  Private Account, Activity Status &amp; Visibility
                </span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
              <button
                type="button"
                onClick={() => openDetail('blocked_accounts')}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/5 cursor-pointer"
              >
                <ShieldAlert className="h-4 w-4 text-[#fda4af]" />
                <span className="flex-1 text-sm font-medium">
                  Blocked Accounts ({privateAccount?.blockedUids?.length ?? 0})
                </span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
              <button
                type="button"
                onClick={() => openDetail('muted_accounts')}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/5 cursor-pointer"
              >
                <Clock className="h-4 w-4 text-[#d8b4fe]" />
                <span className="flex-1 text-sm font-medium">
                  Muted Accounts ({privateAccount?.mutedUids?.length ?? 0})
                </span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
            </div>
          </div>

          {/* Group 5: Interactions */}
          <div>
            <p className="mb-2 px-1 text-[10px] font-bold uppercase tracking-wider text-[#a89bb8]">
              Interactions
            </p>
            <div className="overflow-hidden rounded-2xl tu-card-purple divide-y divide-white/10">
              <button
                type="button"
                onClick={() => setSubView('interactions')}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/5 cursor-pointer"
              >
                <Sparkles className="h-4 w-4 text-[#ff79c6]" />
                <span className="flex-1 text-sm font-medium">
                  Comments, Mentions, DMs, Reuse &amp; Downloads
                </span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
              <button
                type="button"
                onClick={() => openDetail('visibility_privacy')}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/5 cursor-pointer"
              >
                <User className="h-4 w-4 text-[#d8b4fe]" />
                <span className="flex-1 text-sm font-medium">
                  Following List, Liked Videos &amp; Profile Views
                </span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
            </div>
          </div>

          {/* Group 6: Content & Display */}
          <div>
            <p className="mb-2 px-1 text-[10px] font-bold uppercase tracking-wider text-[#a89bb8]">
              Content &amp; Display
            </p>
            <div className="overflow-hidden rounded-2xl tu-card-purple divide-y divide-white/10">
              <div className="flex items-center justify-between px-4 py-3">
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
              <button
                type="button"
                onClick={() => openDetail('accessibility')}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/5 cursor-pointer"
              >
                <Info className="h-4 w-4 text-[#d8b4fe]" />
                <span className="flex-1 text-sm font-medium">Accessibility</span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
              <button
                type="button"
                onClick={() => openDetail('video_playback')}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/5 cursor-pointer"
              >
                <Play className="h-4 w-4 text-[#ff79c6]" />
                <span className="flex-1 text-sm font-medium">
                  Video Playback &amp; Data Saver
                </span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
              <div className="flex items-center justify-between px-4 py-3">
                <div className="flex items-center gap-3">
                  {darkTheme ? (
                    <Moon className="h-4 w-4 text-[#d8b4fe]" />
                  ) : (
                    <Sun className="h-4 w-4 text-[#ec008c]" />
                  )}
                  <div>
                    <span className="block text-sm font-medium">
                      {darkTheme ? 'Dark Mode' : 'Light Mode'}
                    </span>
                    <span className="block text-[10px] text-[#a89bb8]">
                      Tap switch for {darkTheme ? 'Light' : 'Dark'} view
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={darkTheme}
                  aria-label="Toggle Light and Dark Mode"
                  onClick={() => onToggleDarkTheme(!darkTheme)}
                  className={`relative h-6 w-11 rounded-full transition cursor-pointer ${
                    darkTheme ? 'bg-[#ec008c]' : 'bg-[#9333ea]/30'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${
                      darkTheme ? 'left-5' : 'left-0.5'
                    }`}
                  />
                </button>
              </div>
              <button
                type="button"
                onClick={onFreeUpCache}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/5 cursor-pointer"
              >
                <Trash2 className="h-4 w-4 text-[#d8b4fe]" />
                <span className="flex-1 text-sm font-medium">Cache &amp; Storage</span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
              <button
                type="button"
                onClick={() => setSubView('offline_videos')}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/5 cursor-pointer"
              >
                <Bookmark className="h-4 w-4 text-[#2da8ff]" />
                <span className="flex-1 text-sm font-medium">
                  Offline Videos ({savedOfflinePosts.length})
                </span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
            </div>
          </div>

          {/* Group 7: Support & About */}
          <div>
            <p className="mb-2 px-1 text-[10px] font-bold uppercase tracking-wider text-[#a89bb8]">
              Support &amp; About
            </p>
            <div className="overflow-hidden rounded-2xl tu-card-purple divide-y divide-white/10">
              <button
                type="button"
                onClick={() => onOpenSupport?.('ai')}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/5 cursor-pointer"
              >
                <Sparkles className="h-4 w-4 text-[#ff79c6]" />
                <span className="flex-1 text-sm font-bold text-white">CHAT WITH TU (AI Support)</span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
              <button
                type="button"
                onClick={() => onOpenSupport?.('human')}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/5 cursor-pointer"
              >
                <ShieldCheck className="h-4 w-4 text-[#10d981]" />
                <span className="flex-1 text-sm font-bold text-white">CHAT TO HUMAN (Live Team)</span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
              <button
                type="button"
                onClick={() => onOpenStudioTab?.('partner')}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/5 cursor-pointer"
              >
                <ShieldCheck className="h-4 w-4 text-[#fde047]" />
                <span className="flex-1 text-sm font-medium">Partner Program, Premium &amp; Verify</span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
              <button
                type="button"
                onClick={() => openDetail('help_centre')}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/5 cursor-pointer"
              >
                <HelpCircle className="h-4 w-4 text-[#2da8ff]" />
                <span className="flex-1 text-sm font-medium">Help Centre</span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
              <button
                type="button"
                onClick={() => openDetail('report_problem')}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/5 cursor-pointer"
              >
                <ShieldAlert className="h-4 w-4 text-[#fda4af]" />
                <span className="flex-1 text-sm font-medium">Report a Problem</span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
              <button
                type="button"
                onClick={() => setLegalDoc('privacy')}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/5 cursor-pointer"
              >
                <Shield className="h-4 w-4 text-[#d8b4fe]" />
                <span className="flex-1 text-sm font-medium">Privacy Centre</span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
              <button
                type="button"
                onClick={() => setLegalDoc('terms')}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/5 cursor-pointer"
              >
                <Info className="h-4 w-4 text-[#d8b4fe]" />
                <span className="flex-1 text-sm font-medium">Terms &amp; Policies</span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
              <button
                type="button"
                onClick={() => setLegalDoc('community')}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/5 cursor-pointer"
              >
                <HelpCircle className="h-4 w-4 text-[#d8b4fe]" />
                <span className="flex-1 text-sm font-medium">Community Guidelines</span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
              <button
                type="button"
                onClick={() => setLegalDoc('deletion_info')}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/5 cursor-pointer"
              >
                <Trash2 className="h-4 w-4 text-[#d8b4fe]" />
                <span className="flex-1 text-sm font-medium">Data Deletion Instructions</span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
              <PWAInstallButton />
              <button
                type="button"
                onClick={() => setShowAbout(true)}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/5 cursor-pointer"
              >
                <Info className="h-4 w-4 text-[#ff79c6]" />
                <span className="flex-1 truncate text-sm font-medium">
                  About Talent Unbound
                </span>
                <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
              </button>
              <div className="flex items-center justify-between px-4 py-3 text-xs text-[#a89bb8]">
                <span>App Version</span>
                <span className="font-mono text-white/85">v1.0.0 — Web PWA</span>
              </div>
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
      <div className="tu-scroll-page h-full w-full bg-black text-white no-scrollbar">
        <div className="tu-safe-header flex items-center justify-between pb-3">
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
                Role: {myProfile?.role ?? 'CREATOR'}
                {authAssuranceLevel !== 'unknown'
                  ? ` • Auth: ${authAssuranceLevel.toUpperCase()}`
                  : ''}
              </p>
            </div>
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#10d981] text-black text-xs font-black">
              ✓
            </span>
          </div>

          {showOwnerBootstrap && onClaimOwnerBootstrap && (
            <div className="space-y-3 rounded-2xl border border-[#ec008c]/45 bg-[#160a24] p-4">
              <div>
                <p className="font-display text-sm font-bold text-white">
                  Official Owner Bootstrap (One-Time)
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-[#c4b5d8]">
                  Enter the one-time server bootstrap secret stored in Supabase Edge Function
                  secrets to claim <span className="font-mono text-white">SUPER_ADMIN</span>. The
                  token is sent once over HTTPS and is never stored or logged in the app.
                </p>
              </div>
              <input
                type="password"
                autoComplete="off"
                value={bootstrapTokenInput}
                onChange={(e) => setBootstrapTokenInput(e.target.value)}
                placeholder="Paste one-time bootstrap token (min 24 chars)"
                className="w-full rounded-xl border border-[#a855f7]/35 bg-black/70 px-3 py-2.5 text-xs text-white placeholder-[#7d6c92] outline-none focus:border-[#ec008c]"
              />
              {bootstrapResult && (
                <div
                  className={`rounded-xl px-3 py-2 text-[11px] font-medium ${
                    bootstrapResult.ok
                      ? 'border border-[#10d981]/45 bg-[#10d981]/15 text-[#a7f3d0]'
                      : 'border border-[#f43f5e]/45 bg-[#f43f5e]/15 text-[#fecdd3]'
                  }`}
                >
                  {bootstrapResult.text}
                </div>
              )}
              <button
                type="button"
                disabled={bootstrapBusy || bootstrapTokenInput.trim().length < 24}
                onClick={async () => {
                  const token = bootstrapTokenInput.trim();
                  setBootstrapTokenInput('');
                  setBootstrapBusy(true);
                  setBootstrapResult(null);
                  try {
                    const res = await onClaimOwnerBootstrap(token);
                    setBootstrapResult({
                      ok: res.ok,
                      text:
                        res.ok
                          ? (res.message ?? 'SUPER_ADMIN activated and bootstrap permanently locked.')
                          : (res.error ?? 'Bootstrap rejected by server.'),
                    });
                  } finally {
                    setBootstrapBusy(false);
                  }
                }}
                className="flex h-10 w-full items-center justify-center rounded-xl bg-[#ec008c] text-xs font-bold text-white transition hover:bg-[#ff1b99] disabled:opacity-45 cursor-pointer"
              >
                {bootstrapBusy ? 'Verifying with server...' : 'Claim Official SUPER_ADMIN'}
              </button>
            </div>
          )}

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
      <div className="tu-scroll-page h-full w-full bg-black text-white no-scrollbar">
        <div className="tu-safe-header flex items-center justify-between pb-3">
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
    <div className="tu-scroll-page h-full w-full bg-black text-white no-scrollbar">
      <div className="tu-header-glow tu-safe-header relative pb-5">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => (onBack ? onBack() : onOpenFeed())}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-md hover:bg-black/55 cursor-pointer"
            aria-label="Back"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>

          <div className="flex items-center gap-2">
            {isOwnProfile && (
              <button
                type="button"
                onClick={() => setShowDrawer(true)}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-md hover:bg-black/55 cursor-pointer"
                aria-label="Open Profile Menu"
              >
                <Menu className="h-5 w-5" />
              </button>
            )}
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
        </div>

        <div className="mt-4 flex flex-col items-center text-center">
          <div className="relative">
            <CreatorAvatar
              name={profile?.displayName || 'Talent Unbound'}
              avatarUrl={profile?.avatarUrl || OFFICIAL_APP_ICON}
              size={104}
              isLiveRing
            />
            {isOwnProfile && (
              <button
                type="button"
                onClick={openEditModal}
                aria-label="Change profile photo"
                title="Change profile photo"
                className="absolute -bottom-0.5 -right-0.5 flex h-9 w-9 items-center justify-center rounded-full border-2 border-black bg-[#ec008c] text-white shadow-lg tu-glow-pink transition hover:scale-105 cursor-pointer"
              >
                <Camera className="h-4 w-4" />
              </button>
            )}
          </div>

          <h1 className="mt-4 flex items-center justify-center font-display text-2xl font-extrabold tracking-tight text-white">
            <span>{profile?.displayName || 'Creator'}</span>
            <CreatorBadgesRow
              verified={Boolean(profile?.verified)}
              monetized={false}
              hideMonetized
            />
          </h1>

          <p className="mt-0.5 text-sm font-medium text-[#b8a9cc]">
            {profile?.handle || '@creator'}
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
                onClick={openEditModal}
                className="flex-1 rounded-xl bg-[#ec008c] py-2.5 text-sm font-bold text-white tu-glow-pink transition hover:bg-[#ff1b99] cursor-pointer"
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

          {isOwnProfile && onOpenStudioTab && (
            <div className="mt-2.5 flex w-full max-w-[290px] items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenStudioTab('dashboard')}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#a855f7]/35 bg-[#1b0e2e] py-2 text-xs font-bold text-[#e9d5ff] hover:border-[#ec008c]/65 cursor-pointer"
              >
                <Film className="h-3.5 w-3.5 text-[#ff79c6]" />
                <span>Creator Studio</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenStudioTab('wallet')}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#a855f7]/35 bg-[#1b0e2e] py-2 text-xs font-bold text-[#e9d5ff] hover:border-[#ec008c]/65 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#2da8ff]" />
                <span>My Wallet</span>
              </button>
            </div>
          )}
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
                </button>
                {allowDelete && (
                  <button
                    type="button"
                    onClick={() => setConfirmDeletePost(post)}
                    className="absolute right-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-[#fda4af] hover:bg-[#e11d48] hover:text-white cursor-pointer"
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
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 backdrop-blur-xs sm:items-center sm:p-4">
          <div className="tu-modal-sheet w-full max-w-md space-y-3 overflow-y-auto border border-[#a855f7]/35 bg-[#12091e] p-5 text-white sm:rounded-3xl no-scrollbar">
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

            {/* Profile Photo Editor */}
            <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-[#a855f7]/25 bg-[#1a0f2a] p-3.5">
              <div className="relative">
                <CreatorAvatar
                  name={editName || myProfile?.displayName || 'Talent Unbound'}
                  avatarUrl={editAvatarUrl || OFFICIAL_APP_ICON}
                  size={84}
                  isLiveRing
                />
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  aria-label="Upload new profile photo"
                  className="absolute -bottom-0.5 -right-0.5 flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#1a0f2a] bg-[#ec008c] text-white cursor-pointer"
                >
                  <Camera className="h-3.5 w-3.5" />
                </button>
              </div>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  handleAvatarFileSelected(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <div className="flex w-full items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#ec008c] px-3.5 py-2 text-xs font-bold text-white cursor-pointer hover:bg-[#ff1b99]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Change Photo</span>
                </button>
                {editAvatarUrl && editAvatarUrl !== OFFICIAL_APP_ICON && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditAvatarUrl(null);
                      setEditAvatarError(null);
                    }}
                    className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-[#d8c8eb] hover:bg-white/10 cursor-pointer"
                  >
                    Use Default Logo
                  </button>
                )}
              </div>
              <input
                type="url"
                value={
                  editAvatarUrl && !editAvatarUrl.startsWith('data:')
                    ? editAvatarUrl
                    : ''
                }
                onChange={(e) => {
                  const val = e.target.value.trim();
                  setEditAvatarError(null);
                  setEditAvatarUrl(val || null);
                }}
                placeholder="Or paste image URL (https://...)"
                className="w-full rounded-xl border border-[#a855f7]/25 bg-[#12091e] px-3 py-2 text-xs text-white outline-none focus:border-[#ec008c]"
              />
              {editAvatarError && (
                <p className="text-[11px] font-medium text-[#fda4af]">
                  {editAvatarError}
                </p>
              )}
            </div>

            <input
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              placeholder="Display Name"
              className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-sm outline-none focus:border-[#ec008c]"
            />
            <input
              value={editHandle}
              onChange={(e) => setEditHandle(e.target.value)}
              placeholder="@handle"
              className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-sm outline-none focus:border-[#ec008c]"
            />
            <textarea
              rows={2}
              value={editBio}
              onChange={(e) => setEditBio(e.target.value)}
              placeholder="Bio"
              className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-sm outline-none focus:border-[#ec008c]"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                value={editCategory}
                onChange={(e) => setEditCategory(e.target.value)}
                placeholder="Category"
                className="rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-sm outline-none focus:border-[#ec008c]"
              />
              <input
                value={editLocation}
                onChange={(e) => setEditLocation(e.target.value)}
                placeholder="Location"
                className="rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-sm outline-none focus:border-[#ec008c]"
              />
            </div>
            <input
              type="url"
              value={editWebsite}
              onChange={(e) => setEditWebsite(e.target.value)}
              placeholder="Optional website (https://...)"
              className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-sm outline-none focus:border-[#ec008c]"
            />
            <button
              type="button"
              onClick={() => {
                onUpdateProfile({
                  displayName: editName,
                  handle: editHandle,
                  bio: editBio,
                  category: editCategory,
                  avatarUrl: editAvatarUrl,
                  websiteUrl: editWebsite,
                  location: editLocation,
                });
                setShowEdit(false);
              }}
              className="h-12 w-full rounded-2xl bg-[#ec008c] font-display text-sm font-bold text-white tu-glow-pink cursor-pointer hover:bg-[#ff1b99]"
            >
              Save Changes
            </button>
          </div>
        </div>
      )}

      {confirmDeletePost && renderDeletePostModal()}

      <ProfileMenuDrawer
        open={showDrawer}
        profile={myProfile}
        walletBalanceUsd={privateAccount?.walletBalanceUsd ?? 0}
        onClose={() => setShowDrawer(false)}
        onNavigate={handleMenuNavigate}
      />
    </div>
  );
}
