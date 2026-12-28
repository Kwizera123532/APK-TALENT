import {
  ArrowLeft,
  AtSign,
  Camera,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Globe,
  Hash,
  MessageCircle,
  Play,
  Radio,
  RotateCcw,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { PostDraft } from '../data/store';
import type { AppStrings } from '../i18n/appStrings';
import type { AudienceVisibility, MediaType } from '../types/talent';
import { validateUploadFile } from '../utils/securityPolicy';

interface CreateStudioSheetProps {
  strings: AppStrings;
  drafts: PostDraft[];
  onClose: () => void;
  onOpenLiveStudio: () => void;
  onSaveDraft: (draft: {
    caption: string;
    category: string;
    mediaType: MediaType;
    monetizedAd: boolean;
    allowComments: boolean;
    allowDownloads: boolean;
  }) => void;
  onDeleteDraft: (draftId: string) => void;
  onPublish: (post: {
    caption: string;
    category: string;
    mediaType: MediaType;
    mediaUrl: string | null;
    monetizedAd: boolean;
    visibility: AudienceVisibility;
    allowComments: boolean;
    allowDownloads: boolean;
    hashtags: string[];
  }) => void;
  onToast: (msg: string) => void;
}

const AUDIENCE_ORDER: AudienceVisibility[] = ['public', 'followers', 'private'];
const AUDIENCE_LABEL: Record<AudienceVisibility, string> = {
  public: 'Public',
  followers: 'Followers',
  private: 'Private',
};

export function CreateStudioSheet({
  strings,
  drafts,
  onClose,
  onOpenLiveStudio,
  onSaveDraft,
  onDeleteDraft,
  onPublish,
  onToast,
}: CreateStudioSheetProps) {
  const [caption, setCaption] = useState('');
  const [hashtagsRaw, setHashtagsRaw] = useState('');
  const [mentionsRaw, setMentionsRaw] = useState('');
  const [category, setCategory] = useState('Music');
  const [mediaType, setMediaType] = useState<MediaType>('VIDEO');
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [visibility, setVisibility] = useState<AudienceVisibility>('public');
  const [monetized, setMonetized] = useState(true);
  const [allowComments, setAllowComments] = useState(true);
  const [allowDownloads, setAllowDownloads] = useState(true);
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [publishingPct, setPublishingPct] = useState<number | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);

  const mediaFileRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const startCamera = async (mode: 'user' | 'environment') => {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Camera access is not supported in this browser.');
      return;
    }
    try {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: mode },
        audio: false,
      });
      streamRef.current = stream;
      setFacingMode(mode);
      setMediaUrl(null);
      setSelectedFileName(null);
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      setCameraError('Camera permission denied or unavailable. Use Gallery Upload instead.');
    }
  };

  const cycleAudience = () => {
    const idx = AUDIENCE_ORDER.indexOf(visibility);
    setVisibility(AUDIENCE_ORDER[(idx + 1) % AUDIENCE_ORDER.length]);
  };

  const handlePublish = () => {
    setPublishError(null);
    if (!caption.trim() && !mediaUrl) {
      setPublishError('Select a video/photo or add a caption before publishing.');
      return;
    }
    const parsedTags = hashtagsRaw
      .split(/[\s,]+/)
      .map((t) => t.trim())
      .filter((t) => t.length > 0)
      .map((t) => (t.startsWith('#') ? t : `#${t}`));
    const parsedMentions = mentionsRaw
      .split(/[\s,]+/)
      .map((m) => m.trim())
      .filter((m) => m.length > 0)
      .map((m) => (m.startsWith('@') ? m : `@${m}`));

    const baseCaption = caption.trim() || 'New upload on Talent Unbound';
    const fullCaption =
      parsedMentions.length > 0
        ? `${baseCaption} ${parsedMentions.join(' ')}`
        : baseCaption;

    setPublishingPct(20);
    setTimeout(() => setPublishingPct(68), 160);
    setTimeout(() => {
      setPublishingPct(100);
      onPublish({
        caption: fullCaption,
        category,
        mediaType,
        mediaUrl,
        monetizedAd: monetized,
        visibility,
        allowComments,
        allowDownloads,
        hashtags: parsedTags.length > 0 ? parsedTags : ['#TalentUnbound'],
      });
      stopCamera();
      setPublishingPct(null);
      onClose();
    }, 360);
  };

  return (
    <div className="absolute inset-0 z-50 flex flex-col bg-black text-white overflow-hidden">
      {/* Hidden File Input */}
      <input
        ref={mediaFileRef}
        type="file"
        accept="image/*,video/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const validation = validateUploadFile(file);
          if (!validation.ok) {
            onToast(validation.error ?? 'Invalid file type or size');
            e.target.value = '';
            return;
          }
          stopCamera();
          setMediaType(file.type.startsWith('video') ? 'VIDEO' : 'PHOTO');
          setMediaUrl(URL.createObjectURL(file));
          setSelectedFileName(file.name);
          setPublishError(null);
        }}
      />

      {/* Header: Back + Upload Video (Matches Showcase Panel 5) */}
      <header className="flex shrink-0 items-center justify-between px-4 pt-4 pb-3 border-b border-white/5">
        <button
          type="button"
          onClick={() => {
            stopCamera();
            onClose();
          }}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 cursor-pointer"
          aria-label="Back"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="font-display text-lg font-extrabold tracking-tight text-white">
          Upload Video
        </h1>
        <div className="w-10" />
      </header>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto overscroll-y-contain px-4 py-3 space-y-3.5 no-scrollbar">
        {/* Large Dashed Upload Drop Zone / Live Preview (Matches Showcase Panel 5) */}
        {cameraOpen ? (
          <div className="relative h-52 w-full overflow-hidden rounded-2xl border border-[#ec008c]/55 bg-[#0e0717]">
            <video
              ref={videoRef}
              muted
              playsInline
              className="h-full w-full object-cover"
            />
            <div className="absolute right-2.5 top-2.5 flex gap-1.5">
              <button
                type="button"
                onClick={() => startCamera(facingMode === 'user' ? 'environment' : 'user')}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-black/65 text-white cursor-pointer"
                aria-label="Flip camera"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={stopCamera}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-black/65 text-white cursor-pointer"
                aria-label="Close camera"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        ) : mediaUrl ? (
          <div className="relative h-52 w-full overflow-hidden rounded-2xl border border-[#a855f7]/45 bg-[#12091e]">
            {mediaType === 'VIDEO' ? (
              <video
                src={mediaUrl}
                controls
                playsInline
                className="h-full w-full object-contain bg-black"
              />
            ) : (
              <img
                src={mediaUrl}
                alt="Selected upload"
                className="h-full w-full object-contain bg-black"
              />
            )}
            <button
              type="button"
              onClick={() => {
                setMediaUrl(null);
                setSelectedFileName(null);
              }}
              className="absolute right-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-black/75 text-white hover:bg-[#e11d48] cursor-pointer"
              aria-label="Remove selected media"
            >
              <X className="h-4 w-4" />
            </button>
            {selectedFileName && (
              <span className="absolute bottom-2.5 left-2.5 max-w-[80%] truncate rounded-full bg-black/70 px-3 py-1 text-[10px] font-semibold text-white/90 backdrop-blur-sm">
                {selectedFileName}
              </span>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => mediaFileRef.current?.click()}
            className="flex h-44 w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#a855f7]/40 bg-gradient-to-b from-[#130a20] to-[#0b0612] text-center transition hover:border-[#ec008c]/80 hover:bg-[#1a0d2b] cursor-pointer"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-white">
              <Play className="h-6 w-6 fill-white ml-0.5" />
            </span>
            <p className="font-display text-base font-extrabold text-white">
              Tap to Upload
            </p>
            <p className="text-xs text-[#a89bb8]">or select from gallery</p>
          </button>
        )}

        {cameraError && (
          <p className="rounded-xl border border-[#f43f5e]/35 bg-[#f43f5e]/15 px-3 py-2 text-[11px] text-[#fecdd3]">
            {cameraError}
          </p>
        )}

        {/* Quick Media Action Strip (Below Upload Zone, matching Showcase layout rhythm) */}
        <div className="grid grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => mediaFileRef.current?.click()}
            className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border border-[#a855f7]/25 bg-[#12091e] text-[10px] font-bold text-white/90 hover:border-[#ec008c]/60 cursor-pointer"
          >
            <Upload className="h-4.5 w-4.5 text-[#ff79c6]" />
            <span>Gallery</span>
          </button>
          <button
            type="button"
            onClick={() => startCamera(facingMode)}
            className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border border-[#a855f7]/25 bg-[#12091e] text-[10px] font-bold text-white/90 hover:border-[#ec008c]/60 cursor-pointer"
          >
            <Camera className="h-4.5 w-4.5 text-[#c084fc]" />
            <span>Camera</span>
          </button>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
              onOpenLiveStudio();
            }}
            className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border border-[#ec008c]/45 bg-[#ec008c]/15 text-[10px] font-bold text-[#ff79c6] hover:bg-[#ec008c]/25 cursor-pointer"
          >
            <Radio className="h-4.5 w-4.5" />
            <span>Go LIVE</span>
          </button>
          <button
            type="button"
            onClick={() => setShowMoreOptions((v) => !v)}
            className={`flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border text-[10px] font-bold cursor-pointer ${
              showMoreOptions
                ? 'border-[#ec008c] bg-[#241038] text-white'
                : 'border-[#a855f7]/25 bg-[#12091e] text-white/90 hover:border-[#a855f7]/50'
            }`}
          >
            <SlidersHorizontal className="h-4.5 w-4.5 text-[#2da8ff]" />
            <span>Options</span>
          </button>
        </div>

        {/* Grouped Dark Input Card: Caption / Hashtags / Mentions (Showcase Panel 5) */}
        <div className="overflow-hidden rounded-2xl border border-[#a855f7]/25 bg-[#12091e] divide-y divide-white/8">
          <div className="p-3.5">
            <textarea
              rows={2}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Add a caption..."
              className="w-full resize-none bg-transparent text-sm text-white placeholder-[#9382aa] outline-none"
            />
          </div>

          <div className="flex items-center gap-2.5 px-3.5 py-3">
            <Hash className="h-4 w-4 shrink-0 text-[#a89bb8]" />
            <input
              value={hashtagsRaw}
              onChange={(e) => setHashtagsRaw(e.target.value)}
              placeholder="Add Hashtags"
              className="w-full bg-transparent text-sm text-[#e9d5ff] placeholder-[#9382aa] outline-none"
            />
          </div>

          <div className="flex items-center gap-2.5 px-3.5 py-3">
            <AtSign className="h-4 w-4 shrink-0 text-[#a89bb8]" />
            <input
              value={mentionsRaw}
              onChange={(e) => setMentionsRaw(e.target.value)}
              placeholder="Mention Users"
              className="w-full bg-transparent text-sm text-white placeholder-[#9382aa] outline-none"
            />
          </div>
        </div>

        {/* Audience Row (Public >) */}
        <button
          type="button"
          onClick={cycleAudience}
          className="flex w-full items-center justify-between rounded-2xl border border-[#a855f7]/25 bg-[#12091e] px-4 py-3.5 text-left hover:border-[#a855f7]/50 cursor-pointer"
        >
          <span className="flex items-center gap-2.5 text-sm font-semibold text-white">
            <Globe className="h-4.5 w-4.5 text-[#d8b4fe]" />
            <span>Audience</span>
          </span>
          <span className="flex items-center gap-1 text-sm font-semibold text-[#c4b5d8]">
            {AUDIENCE_LABEL[visibility]}
            <ChevronRight className="h-4 w-4 text-[#a89bb8]" />
          </span>
        </button>

        {/* Comments Toggle Row (Pink Pill Switch) */}
        <div className="flex w-full items-center justify-between rounded-2xl border border-[#a855f7]/25 bg-[#12091e] px-4 py-3.5">
          <span className="flex items-center gap-2.5 text-sm font-semibold text-white">
            <MessageCircle className="h-4.5 w-4.5 text-[#d8b4fe]" />
            <span>Comments</span>
          </span>
          <button
            type="button"
            onClick={() => setAllowComments((v) => !v)}
            role="switch"
            aria-checked={allowComments}
            aria-label="Allow comments"
            className={`relative h-7 w-12 rounded-full transition cursor-pointer ${
              allowComments ? 'bg-[#ec008c]' : 'bg-white/20'
            }`}
          >
            <span
              className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition ${
                allowComments ? 'left-6' : 'left-1'
              }`}
            />
          </button>
        </div>

        {/* Expandable More Options (Category, Downloads, Monetized, Drafts) */}
        <button
          type="button"
          onClick={() => setShowMoreOptions((v) => !v)}
          className="flex w-full items-center justify-between px-1 text-xs font-semibold text-[#a89bb8] hover:text-white cursor-pointer"
        >
          <span>More options (Category, Monetization &amp; Drafts)</span>
          {showMoreOptions ? (
            <ChevronUp className="h-4 w-4" />
          ) : (
            <ChevronDown className="h-4 w-4" />
          )}
        </button>

        {showMoreOptions && (
          <div className="space-y-3 rounded-2xl border border-[#a855f7]/20 bg-[#0e0717] p-4">
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#a89bb8]">
                Category
              </p>
              <div className="flex flex-wrap gap-1.5">
                {['Music', 'Dance', 'Sports', 'Comedy', 'Talent'].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`rounded-full px-3 py-1 text-xs font-bold cursor-pointer ${
                      category === cat
                        ? 'bg-[#ec008c] text-white'
                        : 'bg-white/10 text-white/75'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 border-t border-white/10 pt-3 text-xs">
              <label className="flex items-center justify-between cursor-pointer">
                <span>Allow Downloads</span>
                <input
                  type="checkbox"
                  checked={allowDownloads}
                  onChange={(e) => setAllowDownloads(e.target.checked)}
                  className="accent-[#ec008c]"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <span>{strings.monetizedAdLabel}</span>
                <input
                  type="checkbox"
                  checked={monetized}
                  onChange={(e) => setMonetized(e.target.checked)}
                  className="accent-[#ec008c]"
                />
              </label>
            </div>

            <button
              type="button"
              disabled={publishingPct !== null}
              onClick={() => {
                if (!caption.trim()) {
                  onToast('Write a caption to save as draft');
                  return;
                }
                onSaveDraft({
                  caption,
                  category,
                  mediaType,
                  monetizedAd: monetized,
                  allowComments,
                  allowDownloads,
                });
                onToast('Saved to drafts');
              }}
              className="h-10 w-full rounded-xl border border-[#a855f7]/35 bg-[#1c102d] text-xs font-bold text-[#d8b4fe] hover:bg-[#2a1742] cursor-pointer"
            >
              Save as Draft
            </button>

            {drafts.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#a89bb8]">
                  Saved Drafts ({drafts.length})
                </p>
                <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
                  {drafts.map((dft) => (
                    <div
                      key={dft.id}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#a855f7]/30 bg-[#1c102d] px-2.5 py-1 text-[11px]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setCaption(dft.caption);
                          setCategory(dft.category);
                          setMediaType(dft.mediaType);
                          setMonetized(dft.monetizedAd);
                          setAllowComments(dft.allowComments);
                          setAllowDownloads(dft.allowDownloads);
                          onToast('Draft loaded');
                        }}
                        className="max-w-[140px] truncate text-white/90 hover:text-white cursor-pointer"
                      >
                        {dft.caption || dft.category}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteDraft(dft.id)}
                        className="text-[#a89bb8] hover:text-[#fda4af] cursor-pointer"
                        aria-label="Delete draft"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {publishError && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#f43f5e]/40 bg-[#f43f5e]/20 px-3 py-2 text-xs text-[#fecdd3]">
            <span>{publishError}</span>
            <button
              type="button"
              onClick={handlePublish}
              className="font-bold underline cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {publishingPct !== null && (
          <div className="space-y-1">
            <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full tu-gradient-bg transition-all duration-200"
                style={{ width: `${publishingPct}%` }}
              />
            </div>
            <p className="text-[10px] text-center text-[#d8b4fe]">
              Publishing... {publishingPct}%
            </p>
          </div>
        )}
      </div>

      {/* Sticky Full-Width Neon Pink Publish CTA (Matches Showcase Panel 5) */}
      <footer className="shrink-0 border-t border-white/5 bg-black/95 px-4 pt-3 pb-[max(0.9rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          disabled={publishingPct !== null}
          onClick={handlePublish}
          className="h-13 w-full rounded-full bg-gradient-to-r from-[#ec008c] to-[#ff1b99] font-display text-base font-extrabold text-white tu-glow-pink transition hover:brightness-110 active:scale-[0.98] disabled:opacity-60 cursor-pointer"
        >
          {publishingPct !== null ? 'Publishing...' : 'Publish'}
        </button>
      </footer>
    </div>
  );
}
