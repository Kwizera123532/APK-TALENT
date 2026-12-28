import {
  CheckCircle2,
  Coins,
  Link2,
  Music2,
  Pause,
  Play,
  Sparkles,
  Upload,
  Wallet,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CreatorAvatar } from './MediaHelpers';
import {
  OFFICIAL_APP_ICON,
  PLATFORM_FEE_RATE,
  type ArtistSound,
  type SoundSubmission,
} from '../types/talent';
import {
  calculateFinancialSplit,
  validateAudioFile,
} from '../utils/securityPolicy';

const SOUND_GENRES = [
  'Afrobeat',
  'Gospel',
  'Hip-Hop',
  'Pop',
  'Acoustic',
  'Dance',
  'Comedy',
  'Other',
];

interface WorkWithArtistsViewProps {
  myUserId: string;
  walletBalanceUsd: number;
  artistSounds: ArtistSound[];
  soundSubmissions: SoundSubmission[];
  onPublishArtistSound: (params: {
    title: string;
    genre: string;
    description: string;
    audioUrl: string | null;
    payoutPerUseUsd: number;
    budgetUsd: number;
  }) => { error?: string };
  onToggleArtistSound: (soundId: string) => void;
  onUseSoundForVideo: (soundId: string) => void;
  onOpenWallet: () => void;
}

export function WorkWithArtistsView({
  myUserId,
  walletBalanceUsd,
  artistSounds,
  soundSubmissions,
  onPublishArtistSound,
  onToggleArtistSound,
  onUseSoundForVideo,
  onOpenWallet,
}: WorkWithArtistsViewProps) {
  const [subTab, setSubTab] = useState<'browse' | 'upload'>('browse');
  const [playingSoundId, setPlayingSoundId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Artist upload form state
  const [title, setTitle] = useState('');
  const [genre, setGenre] = useState('Afrobeat');
  const [description, setDescription] = useState('');
  const [audioSourceMode, setAudioSourceMode] = useState<'file' | 'url'>('file');
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [uploadedAudioUrl, setUploadedAudioUrl] = useState<string | null>(null);
  const [externalAudioUrl, setExternalAudioUrl] = useState('');
  const [payoutPerUse, setPayoutPerUse] = useState('1.00');
  const [budget, setBudget] = useState('10.00');
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
      }
    };
  }, []);

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setPlayingSoundId(null);
  };

  const togglePlaySound = (sound: ArtistSound) => {
    if (!sound.audioUrl) return;
    if (playingSoundId === sound.id) {
      stopAudio();
      return;
    }
    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.onended = () => setPlayingSoundId(null);
      audioRef.current.onerror = () => setPlayingSoundId(null);
    }
    audioRef.current.pause();
    audioRef.current.src = sound.audioUrl;
    audioRef.current
      .play()
      .then(() => setPlayingSoundId(sound.id))
      .catch(() => setPlayingSoundId(null));
  };

  const activeSounds = artistSounds.filter((s) => s.status === 'ACTIVE');
  const myCampaigns = artistSounds.filter((s) => s.artistId === myUserId);
  const myEarningsSubs = soundSubmissions.filter((s) => s.creatorId === myUserId);
  const mySoundEarningsUsd =
    myEarningsSubs.reduce((sum, s) => sum + Math.round(s.netRewardUsd * 100), 0) / 100;

  const payoutNum = Number(payoutPerUse);
  const budgetNum = Number(budget);
  const payoutCents = Number.isFinite(payoutNum) ? Math.round(payoutNum * 100) : 0;
  const budgetCents = Number.isFinite(budgetNum) ? Math.round(budgetNum * 100) : 0;
  const coveredVideos =
    payoutCents > 0 && budgetCents >= payoutCents
      ? Math.floor(budgetCents / payoutCents)
      : 0;
  const previewSplit =
    payoutCents >= 10 ? calculateFinancialSplit(payoutCents / 100, PLATFORM_FEE_RATE) : null;
  const hasEnoughFunds = Math.round(walletBalanceUsd * 100) >= budgetCents && budgetCents > 0;

  const handleFileChange = (file: File | undefined) => {
    if (!file) return;
    setFormError(null);
    const check = validateAudioFile(file);
    if (!check.ok) {
      setFormError(check.error ?? 'Invalid audio file.');
      return;
    }
    const url = URL.createObjectURL(file);
    setUploadedAudioUrl(url);
    setUploadedFileName(file.name);
  };

  const handlePublishSound = () => {
    setFormError(null);
    setFormSuccess(null);
    const audioUrl =
      audioSourceMode === 'file'
        ? uploadedAudioUrl
        : externalAudioUrl.trim() || null;

    const res = onPublishArtistSound({
      title,
      genre,
      description,
      audioUrl,
      payoutPerUseUsd: payoutNum,
      budgetUsd: budgetNum,
    });

    if (res.error) {
      setFormError(res.error);
      return;
    }

    setTitle('');
    setDescription('');
    setUploadedAudioUrl(null);
    setUploadedFileName(null);
    setExternalAudioUrl('');
    setFormSuccess('Sound published and campaign funded! Creators can now use it and earn.');
    setSubTab('browse');
  };

  return (
    <div className="space-y-4 px-4">
      {/* Hidden Audio File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.webm"
        className="hidden"
        onChange={(e) => {
          handleFileChange(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {/* Hero Summary Card */}
      <div className="tu-wallet-hero rounded-[24px] p-5 space-y-3">
        <div className="flex items-center gap-3.5">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-tr from-[#ec008c] to-[#9333ea] text-white tu-glow-pink">
            <Music2 className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-lg font-extrabold text-white">
              Work With Artists
            </h2>
            <p className="text-[11px] leading-snug text-[#d8c8eb]">
              Artists post sounds &amp; fund rewards • Creators use sounds in videos &amp; earn 85% net
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 border-t border-white/10 pt-3 text-center">
          <div>
            <p className="text-[10px] font-semibold text-[#c4b5d8]">Active Sounds</p>
            <p className="font-display text-base font-extrabold text-white tabular-nums">
              {activeSounds.length}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold text-[#c4b5d8]">Sound Earnings</p>
            <p className="font-display text-base font-extrabold text-[#10d981] tabular-nums">
              ${mySoundEarningsUsd.toFixed(2)}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold text-[#c4b5d8]">Paid Videos</p>
            <p className="font-display text-base font-extrabold text-[#ff79c6] tabular-nums">
              {myEarningsSubs.length}
            </p>
          </div>
        </div>
      </div>

      {/* Sub-Tabs: Browse & Earn | Artist Upload */}
      <div className="grid grid-cols-2 gap-2 rounded-2xl border border-[#a855f7]/25 bg-[#12091e] p-1.5">
        <button
          type="button"
          onClick={() => {
            stopAudio();
            setSubTab('browse');
          }}
          className={`flex h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
            subTab === 'browse'
              ? 'bg-[#ec008c] text-white tu-glow-pink'
              : 'text-[#b8a9cc] hover:text-white'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Browse &amp; Earn</span>
        </button>
        <button
          type="button"
          onClick={() => {
            stopAudio();
            setSubTab('upload');
          }}
          className={`flex h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
            subTab === 'upload'
              ? 'bg-[#ec008c] text-white tu-glow-pink'
              : 'text-[#b8a9cc] hover:text-white'
          }`}
        >
          <Upload className="h-3.5 w-3.5" />
          <span>Artist Upload</span>
        </button>
      </div>

      {formSuccess && (
        <div className="flex items-center gap-2 rounded-2xl border border-[#10d981]/40 bg-[#10d981]/15 px-3.5 py-2.5 text-xs font-semibold text-[#6ee7b7]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{formSuccess}</span>
        </div>
      )}

      {subTab === 'browse' ? (
        <div className="space-y-3">
          {activeSounds.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#a855f7]/35 bg-[#12091e] px-5 py-10 text-center space-y-3">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#9333ea]/20 text-[#d8b4fe]">
                <Music2 className="h-6 w-6" />
              </span>
              <div className="space-y-1">
                <p className="font-display text-sm font-bold text-white">
                  No active artist sounds yet
                </p>
                <p className="text-xs text-[#a89bb8]">
                  Artists can post a sound and fund creator rewards. Every time a creator publishes a video with that sound, they earn 85% net straight into My Wallet.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubTab('upload')}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#ec008c] px-5 text-xs font-bold text-white tu-glow-pink cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Post the First Sound</span>
              </button>
            </div>
          ) : (
            activeSounds.map((sound) => {
              const split = calculateFinancialSplit(
                sound.payoutPerUseUsd,
                PLATFORM_FEE_RATE,
              );
              const pctRemaining =
                sound.budgetUsd > 0
                  ? Math.min(100, Math.round((sound.remainingBudgetUsd / sound.budgetUsd) * 100))
                  : 0;
              const isOwn = sound.artistId === myUserId;
              const isPlaying = playingSoundId === sound.id;
              return (
                <div
                  key={sound.id}
                  className="rounded-2xl tu-card-purple p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {sound.audioUrl ? (
                        <button
                          type="button"
                          onClick={() => togglePlaySound(sound)}
                          aria-label={isPlaying ? 'Pause sound' : 'Preview sound'}
                          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition cursor-pointer ${
                            isPlaying
                              ? 'bg-[#ec008c] text-white tu-glow-pink'
                              : 'bg-[#9333ea]/30 text-[#e9d5ff] hover:bg-[#9333ea]/45'
                          }`}
                        >
                          {isPlaying ? (
                            <Pause className="h-5 w-5" />
                          ) : (
                            <Play className="h-5 w-5 ml-0.5" />
                          )}
                        </button>
                      ) : (
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#9333ea]/25 text-[#d8b4fe]">
                          <Music2 className="h-5 w-5" />
                        </span>
                      )}
                      <div className="min-w-0">
                        <p className="truncate font-display text-sm font-extrabold text-white">
                          {sound.title}
                        </p>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#b8a9cc]">
                          <CreatorAvatar
                            name={sound.artistName}
                            avatarUrl={sound.artistAvatar || OFFICIAL_APP_ICON}
                            size={16}
                          />
                          <span className="truncate">{sound.artistHandle}</span>
                          <span>•</span>
                          <span className="font-semibold text-[#d8b4fe]">{sound.genre}</span>
                        </div>
                      </div>
                    </div>

                    <span className="shrink-0 rounded-full bg-[#10d981]/18 px-2.5 py-1 text-[11px] font-extrabold text-[#6ee7b7] tabular-nums">
                      +${split.netAmountUsd.toFixed(2)}
                    </span>
                  </div>

                  {sound.description && (
                    <p className="text-xs leading-relaxed text-[#d8c8eb]">
                      {sound.description}
                    </p>
                  )}

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] text-[#a89bb8]">
                      <span>
                        {sound.usesCount} {sound.usesCount === 1 ? 'video' : 'videos'} paid
                      </span>
                      <span className="tabular-nums">
                        ${sound.remainingBudgetUsd.toFixed(2)} / ${sound.budgetUsd.toFixed(2)} left
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full tu-gradient-bg"
                        style={{ width: `${pctRemaining}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="text-[10px] text-[#9382aa]">
                      Gross ${sound.payoutPerUseUsd.toFixed(2)}/video • 15% platform fee
                    </span>
                    {isOwn ? (
                      <span className="rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-bold text-[#d8c8eb]">
                        Your campaign
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          stopAudio();
                          onUseSoundForVideo(sound.id);
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full bg-gradient-to-r from-[#ec008c] to-[#ff1b99] px-4 text-xs font-extrabold text-white tu-glow-pink hover:brightness-110 cursor-pointer"
                      >
                        <Coins className="h-3.5 w-3.5" />
                        <span>Use Sound &amp; Earn</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {myEarningsSubs.length > 0 && (
            <div className="space-y-2 pt-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#a89bb8]">
                Your Sound Rewards ({myEarningsSubs.length})
              </h3>
              {myEarningsSubs.slice(0, 6).map((sub) => (
                <div
                  key={sub.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#12091e] px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-white">{sub.soundTitle}</p>
                    <p className="text-[10px] text-[#9382aa]">
                      {new Date(sub.createdAt).toLocaleDateString()} • Fee ${sub.platformFeeUsd.toFixed(2)}
                    </p>
                  </div>
                  <span className="shrink-0 font-extrabold text-[#10d981] tabular-nums">
                    +${sub.netRewardUsd.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Artist Upload Form */}
          <div className="rounded-2xl tu-card-purple p-4 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-extrabold text-white">
                Post a Sound &amp; Fund Rewards
              </h3>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#1c102d] px-2.5 py-1 text-[10px] font-bold text-[#d8b4fe] tabular-nums">
                <Wallet className="h-3 w-3 text-[#ff79c6]" />
                ${walletBalanceUsd.toFixed(2)}
              </span>
            </div>

            {/* Audio Source Toggle */}
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-black/40 p-1">
              <button
                type="button"
                onClick={() => setAudioSourceMode('file')}
                className={`rounded-lg py-1.5 text-[11px] font-bold cursor-pointer ${
                  audioSourceMode === 'file'
                    ? 'bg-[#9333ea]/40 text-white'
                    : 'text-[#a89bb8]'
                }`}
              >
                Upload Audio File
              </button>
              <button
                type="button"
                onClick={() => setAudioSourceMode('url')}
                className={`rounded-lg py-1.5 text-[11px] font-bold cursor-pointer ${
                  audioSourceMode === 'url'
                    ? 'bg-[#9333ea]/40 text-white'
                    : 'text-[#a89bb8]'
                }`}
              >
                Audio Link (https://)
              </button>
            </div>

            {audioSourceMode === 'file' ? (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#a855f7]/45 bg-[#1a1029] px-3 py-4 text-xs font-bold text-[#e9d5ff] hover:border-[#ec008c] cursor-pointer"
              >
                <Upload className="h-4 w-4 text-[#ff79c6]" />
                <span className="truncate">
                  {uploadedFileName || 'Choose MP3, WAV, M4A, AAC or OGG (max 20 MB)'}
                </span>
              </button>
            ) : (
              <div className="flex items-center gap-2 rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3 py-2.5">
                <Link2 className="h-4 w-4 shrink-0 text-[#a89bb8]" />
                <input
                  value={externalAudioUrl}
                  onChange={(e) => setExternalAudioUrl(e.target.value)}
                  placeholder="https://example.com/my-sound.mp3"
                  className="w-full bg-transparent text-xs text-white placeholder-[#9382aa] outline-none"
                />
              </div>
            )}

            <p className="text-[10px] text-[#9382aa]">
              {audioSourceMode === 'file'
                ? 'Local uploaded files preview during this browser session. Use an https:// audio link to persist playback across reloads.'
                : 'External https:// audio URLs allow creators to preview your track across sessions.'}
            </p>

            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Track or sound title (e.g. Kigali Night Beat)"
              className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-sm text-white placeholder-[#9382aa] outline-none focus:border-[#ec008c]"
            />

            <div className="space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#a89bb8]">
                Genre
              </p>
              <div className="flex flex-wrap gap-1.5">
                {SOUND_GENRES.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGenre(g)}
                    className={`rounded-full px-3 py-1 text-[11px] font-bold cursor-pointer ${
                      genre === g
                        ? 'bg-[#ec008c] text-white'
                        : 'bg-white/10 text-[#c4b5d8] hover:text-white'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief for creators (e.g. Use the chorus drop for dance or talent clips)..."
              className="w-full resize-none rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-xs text-white placeholder-[#9382aa] outline-none focus:border-[#ec008c]"
            />

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-[#a89bb8]">
                  Reward / Video ($)
                </label>
                <input
                  type="number"
                  min="0.10"
                  step="0.10"
                  value={payoutPerUse}
                  onChange={(e) => setPayoutPerUse(e.target.value)}
                  className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3 py-2 text-sm font-bold text-white tabular-nums outline-none focus:border-[#ec008c]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-[#a89bb8]">
                  Total Budget ($)
                </label>
                <input
                  type="number"
                  min="0.10"
                  step="1"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3 py-2 text-sm font-bold text-white tabular-nums outline-none focus:border-[#ec008c]"
                />
              </div>
            </div>

            {/* Transparent Fee & Escrow Breakdown */}
            <div className="rounded-xl border border-[#a855f7]/25 bg-black/45 p-3 text-[11px] space-y-1">
              <div className="flex justify-between text-white/90">
                <span>Videos covered by budget</span>
                <span className="font-bold tabular-nums">{coveredVideos} videos</span>
              </div>
              {previewSplit && (
                <>
                  <div className="flex justify-between text-[#a89bb8]">
                    <span>Platform service fee (15%)</span>
                    <span className="tabular-nums">
                      -${previewSplit.platformFeeUsd.toFixed(2)} / video
                    </span>
                  </div>
                  <div className="flex justify-between font-bold text-[#10d981]">
                    <span>Creator receives (85% net)</span>
                    <span className="tabular-nums">
                      ${previewSplit.netAmountUsd.toFixed(2)} / video
                    </span>
                  </div>
                </>
              )}
              {!hasEnoughFunds && budgetCents > 0 && (
                <div className="flex items-center justify-between border-t border-white/10 pt-2 text-[#fde68a]">
                  <span>Need ${(budgetCents / 100).toFixed(2)} in Wallet</span>
                  <button
                    type="button"
                    onClick={onOpenWallet}
                    className="rounded-full bg-[#ec008c] px-2.5 py-1 text-[10px] font-bold text-white cursor-pointer"
                  >
                    Add Funds
                  </button>
                </div>
              )}
            </div>

            {formError && (
              <p className="rounded-xl border border-[#f43f5e]/40 bg-[#f43f5e]/15 px-3 py-2 text-xs text-[#fecdd3]">
                {formError}
              </p>
            )}

            <button
              type="button"
              onClick={handlePublishSound}
              className="h-12 w-full rounded-full bg-gradient-to-r from-[#ec008c] to-[#ff1b99] font-display text-sm font-extrabold text-white tu-glow-pink transition hover:brightness-110 active:scale-[0.98] cursor-pointer"
            >
              Publish Sound &amp; Fund
            </button>
          </div>

          {/* Artist's Posted Campaigns */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#a89bb8]">
              My Sound Campaigns ({myCampaigns.length})
            </h3>
            {myCampaigns.length === 0 ? (
              <p className="rounded-2xl border border-white/10 bg-[#12091e] p-5 text-center text-xs text-[#a89bb8]">
                You have not posted any sound campaigns yet.
              </p>
            ) : (
              myCampaigns.map((c) => {
                const pctLeft =
                  c.budgetUsd > 0
                    ? Math.min(100, Math.round((c.remainingBudgetUsd / c.budgetUsd) * 100))
                    : 0;
                return (
                  <div
                    key={c.id}
                    className="rounded-2xl tu-card-purple p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-white">
                          {c.title}
                        </p>
                        <p className="text-[11px] text-[#a89bb8]">
                          {c.genre} • ${c.payoutPerUseUsd.toFixed(2)}/video • {c.usesCount} paid
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            c.status === 'ACTIVE'
                              ? 'bg-[#10d981]/20 text-[#6ee7b7]'
                              : c.status === 'PAUSED'
                                ? 'bg-[#ffb800]/20 text-[#fde68a]'
                                : 'bg-white/10 text-[#a89bb8]'
                          }`}
                        >
                          {c.status}
                        </span>
                        {c.status !== 'COMPLETED' && (
                          <button
                            type="button"
                            onClick={() => onToggleArtistSound(c.id)}
                            aria-label={c.status === 'ACTIVE' ? 'Pause campaign' : 'Resume campaign'}
                            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white hover:bg-[#ec008c]/30 cursor-pointer"
                          >
                            {c.status === 'ACTIVE' ? (
                              <Pause className="h-3.5 w-3.5" />
                            ) : (
                              <Play className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[10px] text-[#a89bb8]">
                        <span>Remaining escrow</span>
                        <span className="tabular-nums">
                          ${c.remainingBudgetUsd.toFixed(2)} / ${c.budgetUsd.toFixed(2)}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full tu-gradient-bg"
                          style={{ width: `${pctLeft}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
