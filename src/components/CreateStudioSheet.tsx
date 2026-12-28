import {
  Camera,
  Clock,
  Radio,
  RotateCcw,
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
    mediaFile: File | null;
  }) => Promise<void> | void;
  onToast: (msg: string) => void;
}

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
  const [hashtagsRaw, setHashtagsRaw] = useState('#TalentUnbound');
  const [category, setCategory] = useState('Music');
  const [mediaType, setMediaType] = useState<MediaType>('VIDEO');
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [visibility, setVisibility] = useState<AudienceVisibility>('public');
  const [monetized, setMonetized] = useState(true);
  const [allowComments, setAllowComments] = useState(true);
  const [allowDownloads, setAllowDownloads] = useState(true);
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

  const handlePublish = async () => {
    setPublishError(null);
    if (!caption.trim() && !mediaFile) {
      setPublishError('Add a caption or select a photo/video before publishing.');
      return;
    }
    const parsedTags = hashtagsRaw
      .split(/[\\s,]+/)
      .map((t) => t.trim())
      .filter((t) => t.length > 0);
    setPublishingPct(20);
    try {
      await onPublish({
        caption: caption.trim() || 'New performance on Talent Unbound!',
        category,
        mediaType,
        mediaUrl,
        monetizedAd: monetized,
        visibility,
        allowComments,
        allowDownloads,
        hashtags: parsedTags,
        mediaFile,
      });
      setPublishingPct(100);
      stopCamera();
      setPublishingPct(null);
      onClose();
    } catch (error) {
      setPublishingPct(null);
      setPublishError(error instanceof Error ? error.message : 'Could not publish this post. Please retry.');
    }
  };

  return (
    <div className="absolute inset-0 z-50 flex items-end justify-center bg-black/80 backdrop-blur-xs">
      <div className="max-h-[92dvh] w-full space-y-3 overflow-y-auto rounded-t-3xl border-t border-[#a855f7]/35 bg-[#12091e] p-5 text-white shadow-2xl no-scrollbar">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-lg font-bold">{strings.createPost}</h3>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 cursor-pointer"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Camera Preview (if enabled) */}
        {cameraOpen && (
          <div className="relative overflow-hidden rounded-2xl border border-[#ec008c]/45 bg-black">
            <video
              ref={videoRef}
              muted
              playsInline
              className="h-48 w-full object-cover"
            />
            <div className="absolute right-2 top-2 flex gap-1.5">
              <button
                type="button"
                onClick={() => startCamera(facingMode === 'user' ? 'environment' : 'user')}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-black/65 text-white cursor-pointer"
                aria-label="Flip camera"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={stopCamera}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-black/65 text-white cursor-pointer"
                aria-label="Close camera"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {cameraError && (
          <p className="rounded-xl border border-[#f43f5e]/35 bg-[#f43f5e]/15 px-3 py-2 text-[11px] text-[#fecdd3]">
            {cameraError}
          </p>
        )}

        {/* Caption & Hashtags */}
        <textarea
          rows={2}
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder={`${strings.postPlaceholder} (supports @mentions)`}
          className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#ec008c]"
        />
        <input
          value={hashtagsRaw}
          onChange={(e) => setHashtagsRaw(e.target.value)}
          placeholder="#TalentUnbound #Music #Dance"
          className="w-full rounded-xl border border-[#a855f7]/25 bg-[#1c102d] px-3.5 py-2 text-xs text-[#d8b4fe] outline-none focus:border-[#ec008c]"
        />

        {/* Category Pills */}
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

        {/* Media Controls */}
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
            setMediaFile(file);
            setMediaType(file.type.startsWith('video') ? 'VIDEO' : 'PHOTO');
            setMediaUrl(URL.createObjectURL(file));
            setPublishError(null);
          }}
        />
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => mediaFileRef.current?.click()}
            className="flex flex-col items-center justify-center gap-1 rounded-xl border border-[#a855f7]/30 bg-[#1c102d] py-2.5 text-[11px] font-bold cursor-pointer"
          >
            <Upload className="h-4 w-4 text-[#ff79c6]" />
            <span>{mediaUrl ? 'Selected' : 'Gallery'}</span>
          </button>
          <button
            type="button"
            onClick={() => startCamera(facingMode)}
            className="flex flex-col items-center justify-center gap-1 rounded-xl border border-[#a855f7]/30 bg-[#1c102d] py-2.5 text-[11px] font-bold cursor-pointer"
          >
            <Camera className="h-4 w-4 text-[#c084fc]" />
            <span>Camera</span>
          </button>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
              onOpenLiveStudio();
            }}
            className="flex flex-col items-center justify-center gap-1 rounded-xl border border-[#ec008c]/45 bg-[#ec008c]/15 py-2.5 text-[11px] font-bold text-[#ff79c6] cursor-pointer"
          >
            <Radio className="h-4 w-4" />
            <span>LIVE</span>
          </button>
        </div>

        {/* Audience Selector */}
        <div className="space-y-1.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[#a89bb8]">
            Audience
          </p>
          <div className="grid grid-cols-3 gap-2">
            {(['public', 'followers', 'private'] as AudienceVisibility[]).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setVisibility(v)}
                className={`rounded-xl py-2 text-xs font-bold capitalize cursor-pointer ${
                  visibility === v
                    ? 'bg-[#9333ea] text-white'
                    : 'bg-white/10 text-white/75'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
        </div>

        {/* Interaction Toggles */}
        <div className="space-y-2 rounded-xl border border-white/10 bg-[#170e26] p-3 text-xs">
          <label className="flex items-center justify-between cursor-pointer">
            <span>Allow Comments</span>
            <input
              type="checkbox"
              checked={allowComments}
              onChange={(e) => setAllowComments(e.target.checked)}
              className="accent-[#ec008c]"
            />
          </label>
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

        {/* Honest Note for Schedule Post / Multi-track Editor */}
        <p className="flex items-center gap-1.5 text-[10px] text-[#a89bb8]">
          <Clock className="h-3.5 w-3.5 shrink-0 text-[#ffb800]" />
          <span>
            Scheduled publishing &amp; multi-track video effects require server transcoding (unavailable in preview).
          </span>
        </p>

        {/* Drafts Bar */}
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

        {/* Action Buttons */}
        <div className="grid grid-cols-3 gap-2 pt-1">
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
            className="col-span-1 h-12 rounded-2xl border border-[#a855f7]/35 bg-[#1c102d] font-display text-xs font-bold text-[#d8b4fe] hover:bg-[#2a1742] cursor-pointer"
          >
            Save Draft
          </button>
          <button
            type="button"
            disabled={publishingPct !== null}
            onClick={handlePublish}
            className="col-span-2 h-12 rounded-2xl bg-[#ec008c] font-display text-sm font-bold text-white tu-glow-pink disabled:opacity-60 cursor-pointer"
          >
            {publishingPct !== null ? 'Publishing...' : strings.publishPost}
          </button>
        </div>
      </div>
    </div>
  );
}
