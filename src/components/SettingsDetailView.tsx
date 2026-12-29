import {
  ArrowLeft,
  Clock,
  Download,
  HelpCircle,
  KeyRound,
  Lock,
  Radio,
  Shield,
  ShieldAlert,
  Smartphone,
  UserX,
  VolumeX,
} from 'lucide-react';
import { useState } from 'react';
import type {
  AccountType,
  AudienceVisibility,
  ListVisibility,
  PrivacySettings,
  PrivateAccount,
  PublicProfile,
} from '../types/talent';
import {
  readLocalAdConsentPreference,
  writeLocalAdConsentPreference,
} from '../utils/globalAdsEngine';

export type SettingsDetailKey =
  | 'content_preferences'
  | 'live_settings'
  | 'screen_time'
  | 'family_safety'
  | 'account_info'
  | 'personal_info'
  | 'password'
  | 'account_type'
  | 'switch_account'
  | 'deactivate'
  | 'login_activity'
  | 'devices'
  | 'passkeys'
  | 'app_permissions'
  | 'download_data'
  | 'visibility_privacy'
  | 'blocked_accounts'
  | 'muted_accounts'
  | 'accessibility'
  | 'video_playback'
  | 'help_centre'
  | 'report_problem';

interface SettingsDetailViewProps {
  detailKey: SettingsDetailKey;
  myProfile: PublicProfile | null;
  privateAccount: PrivateAccount | null;
  allProfiles: PublicProfile[];
  privacy: PrivacySettings;
  userLocation: string;
  onBack: () => void;
  onUpdatePrivacy: (patch: Partial<PrivacySettings>) => void;
  onUnblockUser: (targetUid: string) => void;
  onUnmuteUser: (targetUid: string) => void;
  onToggleDeactivate: (deactivated: boolean) => void;
  onDownloadData: () => void;
  onSubmitReport: (reason: string) => void;
  onSignOut: () => void;
  onToast: (msg: string) => void;
}

const FAQ_ITEMS = [
  {
    q: 'How do I edit my profile photo and @handle?',
    a: 'Go to Profile → Edit Profile, tap the pink Camera badge or Change Photo button, upload a PNG/JPG/WebP image, and tap Save Changes.',
  },
  {
    q: 'How are creator fees calculated on gifts and payouts?',
    a: 'Talent Unbound applies a 15% platform service fee on virtual gifts and payout requests. Any external payment-provider fee is shown separately when connected.',
  },
  {
    q: 'How does LIVE broadcasting work?',
    a: 'Camera, mic, screen share, and local recording work in supported browsers. Multi-viewer RTMP/WebRTC SFU relay servers must be connected to broadcast globally.',
  },
  {
    q: 'Can I watch videos without creating an account?',
    a: 'Yes! Guests can browse public videos, creators, and LIVE rooms immediately. Signing in unlocks likes, comments, following, uploads, Creator Studio, and Inbox.',
  },
  {
    q: 'How do I download or delete my account data?',
    a: 'Open Settings & Privacy → Security & Permissions → Download Your Data for a sanitized JSON export, or Account → Delete Account for permanent removal.',
  },
];

function ToggleRow({
  label,
  desc,
  value,
  onToggle,
}: {
  label: string;
  desc: string;
  value: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3.5">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-white">{label}</p>
        <p className="text-[11px] text-[#a89bb8]">{desc}</p>
      </div>
      <button
        type="button"
        onClick={onToggle}
        className={`relative h-6 w-11 shrink-0 rounded-full transition cursor-pointer ${
          value ? 'bg-[#ec008c]' : 'bg-white/20'
        }`}
        aria-label={label}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition ${
            value ? 'left-5' : 'left-0.5'
          }`}
        />
      </button>
    </div>
  );
}

export function SettingsDetailView({
  detailKey,
  myProfile,
  privateAccount,
  allProfiles,
  privacy,
  userLocation,
  onBack,
  onUpdatePrivacy,
  onUnblockUser,
  onUnmuteUser,
  onToggleDeactivate,
  onDownloadData,
  onSubmitReport,
  onSignOut,
  onToast,
}: SettingsDetailViewProps) {
  const [faqQuery, setFaqQuery] = useState('');
  const [reportText, setReportText] = useState('');
  const [personalizedAds, setPersonalizedAds] = useState<boolean>(() =>
    readLocalAdConsentPreference(),
  );

  const titles: Record<SettingsDetailKey, string> = {
    content_preferences: 'Content Preferences',
    live_settings: 'LIVE Settings',
    screen_time: 'Screen Time & Well-being',
    family_safety: 'Family Safety & Pairing',
    account_info: 'Account Information',
    personal_info: 'Personal Information',
    password: 'Password',
    account_type: 'Account Type',
    switch_account: 'Switch Account',
    deactivate: 'Deactivate Account',
    login_activity: 'Login Activity',
    devices: 'Devices',
    passkeys: 'Passkeys',
    app_permissions: 'App Permissions',
    download_data: 'Download Your Data',
    visibility_privacy: 'Visibility & Privacy',
    blocked_accounts: 'Blocked Accounts',
    muted_accounts: 'Muted Accounts',
    accessibility: 'Accessibility',
    video_playback: 'Video Playback',
    help_centre: 'Help Centre',
    report_problem: 'Report a Problem',
  };

  const blocked = privateAccount?.blockedUids ?? [];
  const muted = privateAccount?.mutedUids ?? [];
  const deactivated = Boolean(privateAccount?.deactivated);

  return (
    <div className="h-full w-full overflow-y-auto overscroll-y-contain bg-black pb-28 text-white no-scrollbar">
      <div className="flex items-center justify-between px-4 pt-5 pb-3">
        <button
          type="button"
          onClick={onBack}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
          aria-label="Back"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="font-display text-lg font-bold">{titles[detailKey]}</h1>
        <div className="w-9" />
      </div>

      <div className="space-y-4 px-4">
        {detailKey === 'content_preferences' && (
          <div className="overflow-hidden rounded-2xl tu-card-purple divide-y divide-white/10">
            <ToggleRow
              label="Restricted Mode"
              desc="Filter sensitive or mature clips from your For You feed"
              value={privacy.restrictedMode}
              onToggle={() => onUpdatePrivacy({ restrictedMode: !privacy.restrictedMode })}
            />
            <ToggleRow
              label="Captions by default"
              desc="Show captions when video transcripts are available"
              value={privacy.captionsEnabled}
              onToggle={() => onUpdatePrivacy({ captionsEnabled: !privacy.captionsEnabled })}
            />
            <ToggleRow
              label="Data Saver"
              desc="Lower media bitrate to reduce mobile data usage"
              value={privacy.dataSaver}
              onToggle={() => onUpdatePrivacy({ dataSaver: !privacy.dataSaver })}
            />
          </div>
        )}

        {detailKey === 'live_settings' && (
          <div className="space-y-3">
            <div className="overflow-hidden rounded-2xl tu-card-purple divide-y divide-white/10">
              <ToggleRow
                label="Allow LIVE Comments"
                desc="Let viewers send live chat messages during your stream"
                value={privacy.liveCommentsEnabled}
                onToggle={() =>
                  onUpdatePrivacy({ liveCommentsEnabled: !privacy.liveCommentsEnabled })
                }
              />
              <ToggleRow
                label="Allow Virtual Gifts"
                desc="Enable gifts & diamonds (15% platform service fee applies)"
                value={privacy.liveGiftsEnabled}
                onToggle={() => onUpdatePrivacy({ liveGiftsEnabled: !privacy.liveGiftsEnabled })}
              />
            </div>
            <div className="rounded-2xl border border-[#ffb800]/35 bg-[#ffb800]/10 p-3.5 text-xs text-[#fde68a]">
              <p className="flex items-center gap-1.5 font-bold">
                <Radio className="h-4 w-4" />
                Broadcast Infrastructure Note
              </p>
              <p className="mt-1 leading-relaxed text-[#fef3c7]/90">
                Multi-viewer RTMP / WebRTC SFU streaming relay is not connected yet. Local camera, mixer controls, and recording remain functional.
              </p>
            </div>
          </div>
        )}

        {detailKey === 'screen_time' && (
          <div className="space-y-3 rounded-2xl tu-card-purple p-4">
            <div className="flex items-center gap-2 text-[#ff79c6]">
              <Clock className="h-5 w-5" />
              <p className="font-display text-sm font-bold text-white">
                Daily Screen Time Limit
              </p>
            </div>
            <p className="text-xs text-[#a89bb8]">
              Set a daily reminder to stay balanced while watching and creating.
            </p>
            <div className="grid grid-cols-4 gap-2 pt-1">
              {[40, 60, 120, 180].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => onUpdatePrivacy({ screenTimeMinutes: mins })}
                  className={`rounded-xl py-2.5 text-xs font-bold cursor-pointer ${
                    privacy.screenTimeMinutes === mins
                      ? 'bg-[#ec008c] text-white'
                      : 'bg-white/10 text-white/80'
                  }`}
                >
                  {mins}m
                </button>
              ))}
            </div>
            <p className="text-[11px] text-[#d8b4fe]">
              Current target: <span className="font-bold">{privacy.screenTimeMinutes} minutes / day</span>
            </p>
          </div>
        )}

        {detailKey === 'family_safety' && (
          <div className="space-y-3">
            <div className="overflow-hidden rounded-2xl tu-card-purple divide-y divide-white/10">
              <ToggleRow
                label="Family Pairing Mode"
                desc="Enable guardian controls & safer defaults on this device"
                value={privacy.familyPairingEnabled}
                onToggle={() =>
                  onUpdatePrivacy({ familyPairingEnabled: !privacy.familyPairingEnabled })
                }
              />
              <ToggleRow
                label="Restricted Content Mode"
                desc="Limit feed to general-audience content"
                value={privacy.restrictedMode}
                onToggle={() => onUpdatePrivacy({ restrictedMode: !privacy.restrictedMode })}
              />
            </div>
            <p className="rounded-xl border border-white/10 bg-[#12091e] p-3 text-[11px] text-[#a89bb8]">
              Cross-device parent/teen account linking requires a connected backend pairing service; preferences are saved on this device.
            </p>
          </div>
        )}

        {detailKey === 'account_info' && (
          <div className="overflow-hidden rounded-2xl tu-card-purple divide-y divide-white/10 text-xs">
            {[
              ['Display Name', myProfile?.displayName ?? '—'],
              ['Username', myProfile?.handle ?? '—'],
              ['Email', privateAccount?.email ?? 'Not set'],
              ['Phone', privateAccount?.phone ?? 'Not set'],
              ['Role', myProfile?.role ?? 'CREATOR'],
              ['Account Type', privacy.accountType.toUpperCase()],
              ['Status', deactivated ? 'Deactivated (Paused)' : myProfile?.suspended ? 'Suspended' : 'Active'],
            ].map(([k, v]) => (
              <div key={k} className="flex items-center justify-between px-4 py-3.5">
                <span className="text-[#a89bb8]">{k}</span>
                <span className="font-semibold text-white">{v}</span>
              </div>
            ))}
          </div>
        )}

        {detailKey === 'personal_info' && (
          <div className="overflow-hidden rounded-2xl tu-card-purple divide-y divide-white/10 text-xs">
            <div className="flex items-center justify-between px-4 py-3.5">
              <span className="text-[#a89bb8]">Location</span>
              <span className="font-semibold text-white">{userLocation || 'Not provided'}</span>
            </div>
            <div className="flex items-center justify-between px-4 py-3.5">
              <span className="text-[#a89bb8]">Birth Year</span>
              <span className="font-semibold text-white">
                {privateAccount?.birthYear ?? 'Not provided'}
              </span>
            </div>
            <div className="flex items-center justify-between px-4 py-3.5">
              <span className="text-[#a89bb8]">Preferred Language</span>
              <span className="font-semibold uppercase text-white">
                {privateAccount?.preferredLanguage ?? 'en'}
              </span>
            </div>
          </div>
        )}

        {detailKey === 'password' && (
          <div className="rounded-2xl border border-[#a855f7]/35 bg-[#12091e] p-4 space-y-2 text-xs">
            <p className="flex items-center gap-2 font-bold text-[#d8b4fe]">
              <KeyRound className="h-4 w-4" />
              Password Security
            </p>
            <p className="leading-relaxed text-[#b8a9cc]">
              Your password is stored with a salted PBKDF2-SHA-256 hash on this device. Connect a cloud authentication server to enable email password resets and cross-device sign-in.
            </p>
          </div>
        )}

        {detailKey === 'account_type' && (
          <div className="space-y-2">
            {(
              [
                {
                  id: 'personal' as AccountType,
                  title: 'Personal Account',
                  desc: 'Watch, comment, follow creators, and share moments privately or publicly.',
                },
                {
                  id: 'creator' as AccountType,
                  title: 'Creator Account',
                  desc: 'Access Creator Studio analytics, monetization, virtual gifts, and LIVE tools.',
                },
                {
                  id: 'business' as AccountType,
                  title: 'Business Account',
                  desc: 'Run sponsored campaigns, promote talent showcases, and track partnerships.',
                },
              ]
            ).map((opt) => {
              const active = privacy.accountType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdatePrivacy({ accountType: opt.id })}
                  className={`w-full rounded-2xl border p-4 text-left transition cursor-pointer ${
                    active
                      ? 'border-[#ec008c] bg-[#2a0f3b]'
                      : 'border-[#a855f7]/25 bg-[#12091e] hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display text-sm font-bold text-white">
                      {opt.title}
                    </span>
                    {active && (
                      <span className="rounded-full bg-[#ec008c] px-2 py-0.5 text-[10px] font-bold text-white">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-[#a89bb8]">{opt.desc}</p>
                </button>
              );
            })}
          </div>
        )}

        {detailKey === 'switch_account' && (
          <div className="space-y-3 rounded-2xl tu-card-purple p-4">
            <p className="text-sm font-bold text-white">
              Signed in as {myProfile?.displayName || 'Creator'}
            </p>
            <p className="text-xs text-[#a89bb8]">
              Sign out to browse as a guest or authenticate with another account.
            </p>
            <button
              type="button"
              onClick={onSignOut}
              className="h-11 w-full rounded-xl bg-[#ec008c] text-xs font-bold text-white cursor-pointer"
            >
              Sign Out &amp; Switch Account
            </button>
          </div>
        )}

        {detailKey === 'deactivate' && (
          <div className="space-y-3 rounded-2xl border border-[#f43f5e]/35 bg-[#1a0d1c] p-4">
            <div className="flex items-center gap-2 text-[#fda4af]">
              <ShieldAlert className="h-5 w-5" />
              <p className="font-display text-sm font-bold">
                {deactivated ? 'Account is Paused' : 'Temporarily Deactivate Account'}
              </p>
            </div>
            <p className="text-xs leading-relaxed text-[#fecdd3]/90">
              Deactivating pauses your creator status locally without deleting your posts, drafts, or wallet ledger. You can reactivate at any time.
            </p>
            <button
              type="button"
              onClick={() => onToggleDeactivate(!deactivated)}
              className={`h-11 w-full rounded-xl text-xs font-bold text-white cursor-pointer ${
                deactivated ? 'bg-[#10d981] text-black' : 'bg-[#e11d48]'
              }`}
            >
              {deactivated ? 'Reactivate Account' : 'Deactivate Account'}
            </button>
          </div>
        )}

        {detailKey === 'login_activity' && (
          <div className="rounded-2xl tu-card-purple p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-white">Current Browser Session</span>
              <span className="text-[#10d981] font-bold">Active Now</span>
            </div>
            <p className="text-[#a89bb8]">
              Session token issued locally with automatic 24-hour expiry enforcement.
            </p>
          </div>
        )}

        {detailKey === 'devices' && (
          <div className="rounded-2xl tu-card-purple p-4 space-y-2 text-xs">
            <div className="flex items-center gap-3">
              <Smartphone className="h-5 w-5 text-[#ff79c6]" />
              <div>
                <p className="font-bold text-white">This Device (Web PWA)</p>
                <p className="text-[#a89bb8]">Trusted session • Active right now</p>
              </div>
            </div>
            <p className="pt-2 text-[11px] text-[#7c6f8e]">
              Multi-device session revocation requires the live authentication backend.
            </p>
          </div>
        )}

        {detailKey === 'passkeys' && (
          <div className="rounded-2xl border border-[#ffb800]/35 bg-[#ffb800]/10 p-4 space-y-2 text-xs">
            <p className="flex items-center gap-2 font-bold text-[#fde68a]">
              <Lock className="h-4 w-4" />
              Unavailable in Web Preview
            </p>
            <p className="leading-relaxed text-[#fef3c7]/90">
              Hardware Passkeys (WebAuthn / FIDO2) require a verified backend relying-party server and challenge store. Please use Two-Step Verification PIN in the meantime.
            </p>
          </div>
        )}

        {detailKey === 'app_permissions' && (
          <div className="overflow-hidden rounded-2xl tu-card-purple divide-y divide-white/10 text-xs">
            {[
              ['Camera', 'Prompted when opening LIVE Studio or camera recorder'],
              ['Microphone', 'Prompted when recording video or going LIVE'],
              ['Clipboard', 'Used when you tap Copy Link or Share Profile'],
              ['Local Storage', 'Used to save preferences, drafts, and offline videos'],
            ].map(([name, desc]) => (
              <div key={name} className="px-4 py-3.5">
                <p className="font-semibold text-white">{name}</p>
                <p className="mt-0.5 text-[11px] text-[#a89bb8]">{desc}</p>
              </div>
            ))}
          </div>
        )}

        {detailKey === 'download_data' && (
          <div className="space-y-3 rounded-2xl tu-card-purple p-4">
            <div className="flex items-center gap-2 text-[#2da8ff]">
              <Download className="h-5 w-5" />
              <p className="font-display text-sm font-bold text-white">
                Export Your Talent Unbound Data
              </p>
            </div>
            <p className="text-xs leading-relaxed text-[#a89bb8]">
              Download a sanitized JSON copy of your profile, posts, drafts, watch history, favorites, likes, transactions, and privacy settings. Security PIN hashes and session tokens are strictly excluded.
            </p>
            <button
              type="button"
              onClick={onDownloadData}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#ec008c] text-xs font-bold text-white cursor-pointer"
            >
              <Download className="h-4 w-4" />
              <span>Download JSON Export</span>
            </button>
          </div>
        )}

        {detailKey === 'visibility_privacy' && (
          <div className="space-y-3">
            <div className="overflow-hidden rounded-2xl tu-card-purple divide-y divide-white/10">
              <ToggleRow
                label="Private Account"
                desc="Only approved followers see your private content"
                value={privacy.privateAccount}
                onToggle={() => onUpdatePrivacy({ privateAccount: !privacy.privateAccount })}
              />
              <ToggleRow
                label="Activity Status"
                desc="Show online status dot in Inbox & chats"
                value={privacy.activityStatus}
                onToggle={() => onUpdatePrivacy({ activityStatus: !privacy.activityStatus })}
              />
              <ToggleRow
                label="Profile View History"
                desc="Track creators who viewed your public profile"
                value={privacy.profileViewHistory}
                onToggle={() =>
                  onUpdatePrivacy({ profileViewHistory: !privacy.profileViewHistory })
                }
              />
            </div>

            <div className="space-y-3 rounded-2xl tu-card-purple p-4 text-xs">
              <div>
                <p className="mb-1.5 font-semibold text-white">Profile Visibility</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['public', 'followers', 'private'] as AudienceVisibility[]).map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => onUpdatePrivacy({ profileVisibility: v })}
                      className={`rounded-lg py-2 font-bold capitalize cursor-pointer ${
                        privacy.profileVisibility === v
                          ? 'bg-[#ec008c] text-white'
                          : 'bg-white/10 text-white/75'
                      }`}
                    >
                      {v}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-1.5 font-semibold text-white">Following List</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['everyone', 'followers', 'only_me'] as ListVisibility[]).map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => onUpdatePrivacy({ followingListVisibility: v })}
                      className={`rounded-lg py-2 font-bold capitalize cursor-pointer ${
                        privacy.followingListVisibility === v
                          ? 'bg-[#ec008c] text-white'
                          : 'bg-white/10 text-white/75'
                      }`}
                    >
                      {v.replace('_', ' ')}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-1.5 font-semibold text-white">Liked Videos</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['everyone', 'followers', 'only_me'] as ListVisibility[]).map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => onUpdatePrivacy({ likedVideosVisibility: v })}
                      className={`rounded-lg py-2 font-bold capitalize cursor-pointer ${
                        privacy.likedVideosVisibility === v
                          ? 'bg-[#ec008c] text-white'
                          : 'bg-white/10 text-white/75'
                      }`}
                    >
                      {v.replace('_', ' ')}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="rounded-2xl tu-card-purple p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-white">Ad Privacy &amp; Consent</p>
                  <p className="text-[11px] text-[#a89bb8]">
                    Declining personalization switches feed ads to contextual-only mode.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const next = !personalizedAds;
                    writeLocalAdConsentPreference(next);
                    setPersonalizedAds(next);
                  }}
                  className="shrink-0 rounded-md border border-[#a855f7]/35 bg-[#180e26] px-3 py-1.5 text-[11px] font-semibold text-white cursor-pointer hover:border-[#ec008c]"
                >
                  {personalizedAds ? 'Personalized' : 'Contextual Only'}
                </button>
              </div>
            </div>
          </div>
        )}

        {detailKey === 'blocked_accounts' && (
          <div className="space-y-2">
            {blocked.length === 0 ? (
              <div className="rounded-2xl tu-card-purple p-6 text-center text-xs text-[#a89bb8]">
                <UserX className="mx-auto mb-2 h-8 w-8 opacity-50" />
                You have not blocked any accounts.
              </div>
            ) : (
              blocked.map((uid) => {
                const p = allProfiles.find((x) => x.userId === uid);
                return (
                  <div
                    key={uid}
                    className="flex items-center justify-between rounded-xl tu-card-purple px-4 py-3 text-xs"
                  >
                    <span className="font-semibold text-white">
                      {p?.displayName || uid}
                    </span>
                    <button
                      type="button"
                      onClick={() => onUnblockUser(uid)}
                      className="font-bold text-[#ff79c6] cursor-pointer"
                    >
                      Unblock
                    </button>
                  </div>
                );
              })
            )}
          </div>
        )}

        {detailKey === 'muted_accounts' && (
          <div className="space-y-2">
            {muted.length === 0 ? (
              <div className="rounded-2xl tu-card-purple p-6 text-center text-xs text-[#a89bb8]">
                <VolumeX className="mx-auto mb-2 h-8 w-8 opacity-50" />
                You have not muted any accounts.
              </div>
            ) : (
              muted.map((uid) => {
                const p = allProfiles.find((x) => x.userId === uid);
                return (
                  <div
                    key={uid}
                    className="flex items-center justify-between rounded-xl tu-card-purple px-4 py-3 text-xs"
                  >
                    <span className="font-semibold text-white">
                      {p?.displayName || uid}
                    </span>
                    <button
                      type="button"
                      onClick={() => onUnmuteUser(uid)}
                      className="font-bold text-[#ff79c6] cursor-pointer"
                    >
                      Unmute
                    </button>
                  </div>
                );
              })
            )}
          </div>
        )}

        {detailKey === 'accessibility' && (
          <div className="overflow-hidden rounded-2xl tu-card-purple divide-y divide-white/10">
            <ToggleRow
              label="Auto-show Captions"
              desc="Display captions on supported clips"
              value={privacy.captionsEnabled}
              onToggle={() => onUpdatePrivacy({ captionsEnabled: !privacy.captionsEnabled })}
            />
            <div className="px-4 py-3.5 text-xs text-[#a89bb8]">
              High-contrast obsidian theme is locked on by default for crisp readability across mobile screens.
            </div>
          </div>
        )}

        {detailKey === 'video_playback' && (
          <div className="overflow-hidden rounded-2xl tu-card-purple divide-y divide-white/10">
            <ToggleRow
              label="Autoplay Videos"
              desc="Automatically play videos while swiping the feed"
              value={privacy.autoplayVideos}
              onToggle={() => onUpdatePrivacy({ autoplayVideos: !privacy.autoplayVideos })}
            />
            <ToggleRow
              label="Data Saver"
              desc="Prefer lightweight playback on cellular connections"
              value={privacy.dataSaver}
              onToggle={() => onUpdatePrivacy({ dataSaver: !privacy.dataSaver })}
            />
          </div>
        )}

        {detailKey === 'help_centre' && (
          <div className="space-y-3">
            <input
              value={faqQuery}
              onChange={(e) => setFaqQuery(e.target.value)}
              placeholder="Search help articles..."
              className="w-full rounded-xl border border-[#a855f7]/35 bg-[#12091e] px-4 py-2.5 text-xs text-white outline-none focus:border-[#ec008c]"
            />
            <div className="space-y-2">
              {FAQ_ITEMS.filter(
                (item) =>
                  !faqQuery.trim() ||
                  item.q.toLowerCase().includes(faqQuery.toLowerCase()) ||
                  item.a.toLowerCase().includes(faqQuery.toLowerCase()),
              ).map((item) => (
                <div
                  key={item.q}
                  className="rounded-2xl tu-card-purple p-3.5 space-y-1.5"
                >
                  <p className="flex items-start gap-2 text-xs font-bold text-white">
                    <HelpCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#ff79c6]" />
                    <span>{item.q}</span>
                  </p>
                  <p className="text-[11px] leading-relaxed text-[#c4b5d8] pl-5">
                    {item.a}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {detailKey === 'report_problem' && (
          <div className="space-y-3 rounded-2xl tu-card-purple p-4">
            <div className="flex items-center gap-2 text-[#fda4af]">
              <Shield className="h-4 w-4" />
              <p className="font-display text-sm font-bold text-white">
                Submit a Support Report
              </p>
            </div>
            <textarea
              rows={4}
              value={reportText}
              onChange={(e) => setReportText(e.target.value)}
              placeholder="Describe the issue you experienced..."
              className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-xs text-white outline-none focus:border-[#ec008c]"
            />
            <button
              type="button"
              onClick={() => {
                if (!reportText.trim()) {
                  onToast('Please describe the problem first');
                  return;
                }
                onSubmitReport(reportText.trim());
                setReportText('');
                onToast('Report submitted to moderation queue');
                onBack();
              }}
              className="h-11 w-full rounded-xl bg-[#ec008c] text-xs font-bold text-white cursor-pointer"
            >
              Submit Report
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
