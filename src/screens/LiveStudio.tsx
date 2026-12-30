import {
  ArrowLeft,
  Camera,
  CameraOff,
  Download,
  Eye,
  LayoutGrid,
  Mic,
  MicOff,
  MonitorUp,
  Radio,
  RefreshCw,
  Send,
  Shield,
  Sliders,
  Square,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  Video,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CreatorAvatar } from '../components/MediaHelpers';
import { getFeatureGates } from '../lib/supabaseConfig';
import {
  OFFICIAL_APP_ICON,
  type GuestParticipant,
  type LiveMessage,
  type LiveRecording,
  type LiveStream,
  type PublicProfile,
} from '../types/talent';

type SceneLayout = 'SOLO' | 'SPLIT_DUAL' | 'PIP' | 'SCREEN_CAM';
type VideoPreset = '720p30' | '720p60' | '1080p30';

export type LiveBroadcastMode = 'camera' | 'game' | 'screen';

interface LiveStudioProps {
  currentUserId: string;
  myProfile: PublicProfile | null;
  allProfiles: PublicProfile[];
  activeStream: LiveStream | null;
  liveMessages: LiveMessage[];
  isOnline: boolean;
  initialMode?: LiveBroadcastMode;
  initialTitle?: string;
  onStartBroadcast: (meta: {
    title: string;
    description: string;
    category: string;
    isAdultStream: boolean;
  }) => void;
  onStopBroadcast: (streamId: string) => void;
  onSendChat: (streamId: string, text: string) => void;
  onInviteGuest: (streamId: string, guest: PublicProfile) => void;
  onGuestAction: (
    streamId: string,
    guestUid: string,
    action: 'ACCEPT' | 'MUTE' | 'REMOVE' | 'VIDEO_TOGGLE',
  ) => void;
  onClose: () => void;
  onToast: (msg: string) => void;
}

const PRESET_CONSTRAINTS: Record<VideoPreset, { w: number; h: number; fps: number }> = {
  '720p30': { w: 1280, h: 720, fps: 30 },
  '720p60': { w: 1280, h: 720, fps: 60 },
  '1080p30': { w: 1920, h: 1080, fps: 30 },
};

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function LiveStudio({
  currentUserId,
  myProfile,
  allProfiles,
  activeStream,
  liveMessages,
  isOnline,
  initialMode = 'camera',
  initialTitle,
  onStartBroadcast,
  onStopBroadcast,
  onSendChat,
  onInviteGuest,
  onGuestAction,
  onClose,
  onToast,
}: LiveStudioProps) {
  // Broadcast metadata
  const [title, setTitle] = useState(
    activeStream?.title ||
      initialTitle?.trim() ||
      (initialMode === 'game'
        ? 'Live Gaming Session'
        : initialMode === 'screen'
          ? 'Live Screen Share'
          : 'Talent Unbound Live Show'),
  );
  const [description, setDescription] = useState(
    activeStream?.description || 'Live session on Talent Unbound',
  );
  const [category, setCategory] = useState(
    activeStream?.category || (initialMode === 'game' ? 'Gaming' : 'Music'),
  );
  const [isAdultStream, setIsAdultStream] = useState(false);

  // Scene & branding overlays
  const [scene, setScene] = useState<SceneLayout>(
    initialMode === 'screen' || initialMode === 'game' ? 'SCREEN_CAM' : 'SOLO',
  );
  const [showBrandOverlay, setShowBrandOverlay] = useState(true);
  const [showLowerThird, setShowLowerThird] = useState(true);
  const [preset, setPreset] = useState<VideoPreset>('720p30');

  // Hardware & permissions state
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedCamId, setSelectedCamId] = useState('');
  const [selectedMicId, setSelectedMicId] = useState('');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [noiseSuppression, setNoiseSuppression] = useState(true);
  const [camActive, setCamActive] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [screenActive, setScreenActive] = useState(false);
  const [micGain, setMicGain] = useState(1.0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [permissionError, setPermissionError] = useState<string | null>(null);

  // Recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordings, setRecordings] = useState<LiveRecording[]>([]);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [chatDraft, setChatDraft] = useState('');
  const [showInviteModal, setShowInviteModal] = useState(false);

  // Network health
  const [netLabel, setNetLabel] = useState<string>('Checking...');

  // Refs for real media streams & Web Audio
  const camVideoRef = useRef<HTMLVideoElement>(null);
  const screenVideoRef = useRef<HTMLVideoElement>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const recStartRef = useRef<number>(0);

  const isLive = activeStream?.status === 'LIVE';
  const guests: GuestParticipant[] = activeStream?.guests ?? [];
  const activeGuests = guests.filter((g) => g.status !== 'REMOVED');

  // Cleanup all streams & audio context on unmount
  useEffect(() => {
    return () => {
      stopCameraStream();
      stopScreenStream();
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => undefined);
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
    };
  }, []);

  // Network info watcher
  useEffect(() => {
    const updateNet = () => {
      if (!navigator.onLine) {
        setNetLabel('Offline — Reconnecting...');
        return;
      }
      const conn = (navigator as unknown as {
        connection?: { effectiveType?: string; downlink?: number };
      }).connection;
      if (conn?.effectiveType) {
        setNetLabel(
          `${conn.effectiveType.toUpperCase()} • ${conn.downlink ?? '?'} Mbps`,
        );
      } else {
        setNetLabel('Online • Healthy');
      }
    };
    updateNet();
    const id = setInterval(updateNet, 4000);
    return () => clearInterval(id);
  }, []);

  // Elapsed timer while LIVE
  useEffect(() => {
    if (!isLive) {
      setElapsedSec(0);
      return;
    }
    const id = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [isLive]);

  // Apply mic gain live
  useEffect(() => {
    if (gainNodeRef.current) {
      gainNodeRef.current.gain.value = micMuted ? 0 : micGain;
    }
  }, [micGain, micMuted]);

  // Enumerate hardware devices when permitted
  async function refreshDevices() {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return;
      const list = await navigator.mediaDevices.enumerateDevices();
      setVideoDevices(list.filter((d) => d.kind === 'videoinput'));
      setAudioDevices(list.filter((d) => d.kind === 'audioinput'));
    } catch {
      // Device enumeration unavailable
    }
  }

  function stopCameraStream() {
    if (camStreamRef.current) {
      camStreamRef.current.getTracks().forEach((t) => t.stop());
      camStreamRef.current = null;
    }
    if (camVideoRef.current) {
      camVideoRef.current.srcObject = null;
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setCamActive(false);
    setAudioLevel(0);
  }

  function stopScreenStream() {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    if (screenVideoRef.current) {
      screenVideoRef.current.srcObject = null;
    }
    setScreenActive(false);
  }

  function attachAudioMeter(stream: MediaStream) {
    try {
      const audioTrack = stream.getAudioTracks()[0];
      if (!audioTrack) return;
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => undefined);
      }
      const ctx = new AudioContext();
      const source = ctx.createMediaStreamSource(stream);
      const gainNode = ctx.createGain();
      gainNode.gain.value = micMuted ? 0 : micGain;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(gainNode);
      gainNode.connect(analyser);

      audioCtxRef.current = ctx;
      gainNodeRef.current = gainNode;

      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = sum / data.length;
        setAudioLevel(Math.min(100, Math.round((avg / 128) * 100)));
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      // Web Audio unsupported
    }
  }

  async function enableCamera(overrideFacing?: 'user' | 'environment', overrideCamId?: string) {
    setPermissionError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setPermissionError(
        'This browser does not support camera/microphone capture. Open Talent Unbound in a modern HTTPS browser.',
      );
      return;
    }
    stopCameraStream();
    const spec = PRESET_CONSTRAINTS[preset];
    const camId = overrideCamId !== undefined ? overrideCamId : selectedCamId;
    const face = overrideFacing ?? facingMode;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: camId
          ? {
              deviceId: { exact: camId },
              width: { ideal: spec.w },
              height: { ideal: spec.h },
              frameRate: { ideal: spec.fps },
            }
          : {
              facingMode: face,
              width: { ideal: spec.w },
              height: { ideal: spec.h },
              frameRate: { ideal: spec.fps },
            },
        audio: {
          deviceId: selectedMicId ? { exact: selectedMicId } : undefined,
          noiseSuppression,
          echoCancellation: true,
          autoGainControl: true,
        },
      });
      camStreamRef.current = stream;
      if (camVideoRef.current) {
        camVideoRef.current.srcObject = stream;
      }
      setCamActive(true);
      attachAudioMeter(stream);
      await refreshDevices();
      onToast('Camera & microphone connected');
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Camera or microphone permission was denied. Allow access in your browser settings to broadcast real video and audio.'
          : err instanceof Error && err.name === 'NotFoundError'
            ? 'No camera or microphone detected on this device.'
            : 'Unable to access camera/microphone. Check that no other app is using it.';
      setPermissionError(msg);
      setCamActive(false);
    }
  }

  async function toggleScreenShare() {
    setPermissionError(null);
    if (screenActive) {
      stopScreenStream();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setPermissionError(
        'Screen sharing is not supported on this device/browser.',
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
      });
      screenStreamRef.current = stream;
      if (screenVideoRef.current) {
        screenVideoRef.current.srcObject = stream;
      }
      stream.getVideoTracks()[0].addEventListener('ended', () => {
        stopScreenStream();
      });
      setScreenActive(true);
      setScene('SCREEN_CAM');
      onToast('Screen share active');
    } catch {
      setPermissionError('Screen sharing was cancelled or blocked.');
    }
  }

  function toggleRecording() {
    if (isRecording) {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      setIsRecording(false);
      return;
    }
    const sourceStream = screenStreamRef.current || camStreamRef.current;
    if (!sourceStream) {
      setPermissionError(
        'Start Camera or Screen Share first before recording a broadcast.',
      );
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      setPermissionError('Stream recording is not supported in this browser.');
      return;
    }
    try {
      recChunksRef.current = [];
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      const rec = new MediaRecorder(sourceStream, { mimeType });
      recStartRef.current = Date.now();
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) recChunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        const blob = new Blob(recChunksRef.current, { type: mimeType });
        const url = URL.createObjectURL(blob);
        const durationSec = Math.max(
          1,
          Math.round((Date.now() - recStartRef.current) / 1000),
        );
        setRecordings((prev) => [
          {
            id: `rec_${Date.now()}`,
            title: title || 'Live Recording',
            durationSec,
            sizeBytes: blob.size,
            mimeType,
            blobUrl: url,
            createdAt: Date.now(),
          },
          ...prev,
        ]);
        onToast('Recording saved to Studio Recordings');
      };
      rec.start(1000);
      recorderRef.current = rec;
      setIsRecording(true);
      onToast('Recording started');
    } catch {
      setPermissionError('Could not start stream recorder.');
    }
  }

  function handleToggleBroadcast() {
    if (isLive && activeStream) {
      if (isRecording) toggleRecording();
      onStopBroadcast(activeStream.id);
      return;
    }
    if (!isOnline) {
      setPermissionError('Cannot go LIVE while offline.');
      return;
    }
    if (!camActive && !screenActive) {
      setPermissionError(
        'Enable your Camera or Screen Share first. Talent Unbound does not simulate fake live broadcasts.',
      );
      return;
    }
    onStartBroadcast({
      title: title.trim() || 'Talent Unbound Live Show',
      description: description.trim(),
      category,
      isAdultStream,
    });
  }

  const eligibleCreators = allProfiles.filter(
    (p) =>
      p.userId !== currentUserId &&
      !p.suspended &&
      !activeGuests.some((g) => g.userId === p.userId),
  );

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#05020a] text-white overflow-hidden">
      {/* Top Broadcast Status Bar (safe-area below selfie camera/notch) */}
      <header className="tu-safe-header flex flex-wrap items-center justify-between gap-2 border-b border-[#a855f7]/25 bg-[#0e0717] pb-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
            aria-label="Close LIVE Studio"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <img
            src={OFFICIAL_APP_ICON}
            alt="Talent Unbound"
            referrerPolicy="no-referrer"
            className="h-7 w-7 rounded-lg object-cover border border-[#ff2aa3]/50"
          />
          <div className="min-w-0">
            <h1 className="truncate font-display text-sm sm:text-base font-extrabold tu-gradient-text leading-tight">
              Talent Unbound LIVE Studio
            </h1>
            <p className="truncate text-[10px] text-[#a89bb8]">
              Talent Unbound • {title}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold ${
              isLive
                ? 'bg-[#ec008c] text-white tu-glow-pink'
                : 'bg-white/10 text-white/70'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isLive ? 'bg-white animate-pulse' : 'bg-white/40'
              }`}
            />
            {isLive ? 'LIVE' : 'STANDBY'}
          </span>

          {isRecording && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#f43f5e] px-2.5 py-1 text-[10px] font-bold">
              <Square className="h-2.5 w-2.5 fill-white" /> REC
            </span>
          )}

          <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-mono font-semibold text-white/90">
            {formatDuration(elapsedSec)}
          </span>

          <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-semibold">
            <Eye className="h-3 w-3 text-[#ff79c6]" />
            {activeStream?.viewerCount ?? 0}
          </span>

          <span
            className={`hidden md:inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-semibold ${
              isOnline
                ? 'bg-[#10d981]/15 text-[#10d981]'
                : 'bg-[#f43f5e]/20 text-[#fda4af]'
            }`}
          >
            {isOnline ? (
              <Wifi className="h-3 w-3" />
            ) : (
              <WifiOff className="h-3 w-3" />
            )}
            {netLabel}
          </span>

          <button
            type="button"
            onClick={handleToggleBroadcast}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 font-display text-xs font-bold text-white transition cursor-pointer ${
              isLive
                ? 'bg-[#f43f5e] hover:bg-[#e11d48]'
                : 'bg-[#ec008c] hover:bg-[#ff1b99] tu-glow-pink'
            }`}
          >
            <Radio className="h-3.5 w-3.5" />
            <span>{isLive ? 'End Stream' : 'Go Live'}</span>
          </button>
        </div>
      </header>

      {/* Permission / Health Notice Banner */}
      {permissionError && (
        <div className="flex items-center justify-between gap-2 bg-[#f43f5e]/20 border-b border-[#f43f5e]/40 px-4 py-2 text-xs text-[#fecdd3]">
          <span>{permissionError}</span>
          <button
            type="button"
            onClick={() => setPermissionError(null)}
            className="shrink-0 p-1 hover:bg-white/10 rounded cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main 3-Column OBS-Style Studio Grid */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[240px_1fr_300px] overflow-y-auto lg:overflow-hidden">
        {/* LEFT RAIL: Scenes, Sources, Overlays & Recordings */}
        <aside className="order-2 lg:order-1 border-t lg:border-t-0 lg:border-r border-[#a855f7]/20 bg-[#0b0514] p-3 space-y-4 overflow-y-auto no-scrollbar">
          {/* Scenes */}
          <section>
            <h2 className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#a89bb8]">
              <LayoutGrid className="h-3.5 w-3.5 text-[#ff79c6]" />
              Scenes
            </h2>
            <div className="grid grid-cols-2 lg:grid-cols-1 gap-1.5">
              {(
                [
                  { id: 'SOLO', label: 'Solo Camera' },
                  { id: 'SPLIT_DUAL', label: 'Split Dual / Guests' },
                  { id: 'PIP', label: 'Picture-in-Picture' },
                  { id: 'SCREEN_CAM', label: 'Screen + Cam' },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setScene(s.id)}
                  className={`rounded-xl px-3 py-2 text-left text-xs font-semibold transition cursor-pointer ${
                    scene === s.id
                      ? 'bg-[#ec008c] text-white tu-glow-pink'
                      : 'bg-[#170e26] text-white/80 hover:bg-[#221536]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </section>

          {/* Hardware Sources */}
          <section className="space-y-2">
            <h2 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#a89bb8]">
              <Video className="h-3.5 w-3.5 text-[#c084fc]" />
              Sources &amp; Quality
            </h2>

            {videoDevices.length > 0 && (
              <select
                value={selectedCamId}
                onChange={(e) => {
                  setSelectedCamId(e.target.value);
                  enableCamera(undefined, e.target.value);
                }}
                className="w-full rounded-xl border border-[#a855f7]/25 bg-[#170e26] px-2.5 py-2 text-[11px] text-white outline-none"
              >
                <option value="">Default Camera</option>
                {videoDevices.map((d, i) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || `Camera ${i + 1}`}
                  </option>
                ))}
              </select>
            )}

            {audioDevices.length > 0 && (
              <select
                value={selectedMicId}
                onChange={(e) => setSelectedMicId(e.target.value)}
                className="w-full rounded-xl border border-[#a855f7]/25 bg-[#170e26] px-2.5 py-2 text-[11px] text-white outline-none"
              >
                <option value="">Default Microphone</option>
                {audioDevices.map((d, i) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || `Microphone ${i + 1}`}
                  </option>
                ))}
              </select>
            )}

            <select
              value={preset}
              onChange={(e) => setPreset(e.target.value as VideoPreset)}
              className="w-full rounded-xl border border-[#a855f7]/25 bg-[#170e26] px-2.5 py-2 text-[11px] text-white outline-none"
            >
              <option value="720p30">720p • 30 FPS (Balanced)</option>
              <option value="720p60">720p • 60 FPS (Smooth)</option>
              <option value="1080p30">1080p • 30 FPS (HD)</option>
            </select>

            <label className="flex items-center justify-between text-[11px] text-white/85 cursor-pointer pt-1">
              <span>Noise Suppression</span>
              <input
                type="checkbox"
                checked={noiseSuppression}
                onChange={(e) => setNoiseSuppression(e.target.checked)}
                className="accent-[#ec008c]"
              />
            </label>
            <label className="flex items-center justify-between text-[11px] text-white/85 cursor-pointer">
              <span>Talent Unbound Watermark</span>
              <input
                type="checkbox"
                checked={showBrandOverlay}
                onChange={(e) => setShowBrandOverlay(e.target.checked)}
                className="accent-[#ec008c]"
              />
            </label>
            <label className="flex items-center justify-between text-[11px] text-white/85 cursor-pointer">
              <span>Lower-Third Title</span>
              <input
                type="checkbox"
                checked={showLowerThird}
                onChange={(e) => setShowLowerThird(e.target.checked)}
                className="accent-[#ec008c]"
              />
            </label>
            <label className="flex items-center justify-between text-[11px] text-[#ff79c6] cursor-pointer">
              <span>18+ Adult Broadcast</span>
              <input
                type="checkbox"
                checked={isAdultStream}
                onChange={(e) => setIsAdultStream(e.target.checked)}
                className="accent-[#ec008c]"
              />
            </label>
          </section>

          {/* Broadcast Details */}
          <section className="space-y-2">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Broadcast Title"
              className="w-full rounded-xl border border-[#a855f7]/25 bg-[#170e26] px-2.5 py-2 text-xs text-white outline-none focus:border-[#ec008c]"
            />
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Description"
              className="w-full rounded-xl border border-[#a855f7]/25 bg-[#170e26] px-2.5 py-2 text-[11px] text-white outline-none focus:border-[#ec008c]"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl border border-[#a855f7]/25 bg-[#170e26] px-2.5 py-2 text-xs text-white outline-none"
            >
              {['Music', 'Dance', 'Sports', 'Gaming', 'Comedy', 'Community', 'Chat'].map(
                (c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ),
              )}
            </select>
          </section>

          {/* Saved Recordings */}
          {recordings.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-[11px] font-bold uppercase tracking-wider text-[#a89bb8]">
                Recordings ({recordings.length})
              </h2>
              {recordings.map((rec) => (
                <div
                  key={rec.id}
                  className="rounded-xl border border-[#a855f7]/25 bg-[#170e26] p-2 space-y-1.5"
                >
                  <p className="truncate text-[11px] font-bold">{rec.title}</p>
                  <p className="text-[10px] text-[#a89bb8]">
                    {formatDuration(rec.durationSec)} •{' '}
                    {(rec.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                  </p>
                  <div className="flex items-center gap-1.5">
                    <a
                      href={rec.blobUrl}
                      download={`${rec.title.replace(/\s+/g, '_')}.webm`}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#ec008c] py-1 text-[10px] font-bold text-white"
                    >
                      <Download className="h-3 w-3" /> Save
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        setRecordings((prev) => prev.filter((x) => x.id !== rec.id))
                      }
                      className="rounded-lg bg-white/10 p-1 text-white/70 hover:text-white cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </section>
          )}
        </aside>

        {/* CENTER STAGE: Live Preview Canvas + Controls + Audio Mixer */}
        <main className="order-1 lg:order-2 flex flex-col bg-black p-3 sm:p-4 gap-3 overflow-y-auto no-scrollbar">
          {/* Preview Viewport */}
          <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-[#a855f7]/35 bg-[#0e0717]">
            {/* Layout Rendering */}
            <div
              className={`grid h-full w-full ${
                scene === 'SPLIT_DUAL' && (activeGuests.length > 0 || screenActive)
                  ? 'grid-cols-2 gap-1 bg-black'
                  : 'grid-cols-1'
              }`}
            >
              {/* Primary Video (Screen if SCREEN_CAM, else Camera) */}
              <div className="relative h-full w-full overflow-hidden bg-[#12091e]">
                <video
                  ref={camVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`h-full w-full object-cover ${
                    camActive ? 'block' : 'hidden'
                  } ${scene === 'SCREEN_CAM' && screenActive ? 'opacity-100' : ''}`}
                />
                {!camActive && !screenActive && (
                  <div className="flex h-full w-full flex-col items-center justify-center px-6 text-center">
                    <CameraOff className="h-10 w-10 text-[#a855f7] mb-2" />
                    <p className="font-display text-sm font-bold text-white">
                      Camera Preview Inactive
                    </p>
                    <p className="mt-1 max-w-xs text-[11px] text-[#a89bb8]">
                      Grant real camera &amp; microphone permission to start your live preview. No fake stream is simulated.
                    </p>
                    <button
                      type="button"
                      onClick={() => enableCamera()}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#ec008c] px-4 py-2 text-xs font-bold text-white tu-glow-pink cursor-pointer"
                    >
                      <Camera className="h-4 w-4" />
                      Enable Camera &amp; Mic
                    </button>
                  </div>
                )}

                <video
                  ref={screenVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`h-full w-full object-contain bg-black ${
                    screenActive && scene === 'SCREEN_CAM'
                      ? 'absolute inset-0 z-10 block'
                      : 'hidden'
                  }`}
                />
              </div>

              {/* Second Split Slot (Guest / Screen) */}
              {scene === 'SPLIT_DUAL' && (activeGuests.length > 0 || screenActive) && (
                <div className="relative flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#230e3d] to-[#0b0514] p-4 text-center">
                  {activeGuests.length > 0 ? (
                    <>
                      <CreatorAvatar
                        name={activeGuests[0].displayName}
                        avatarUrl={activeGuests[0].avatarUrl}
                        size={72}
                        isLiveRing
                      />
                      <p className="mt-2 font-display text-sm font-bold">
                        {activeGuests[0].displayName}
                      </p>
                      <span className="mt-0.5 rounded-full bg-[#ec008c]/30 px-2 py-0.5 text-[10px] font-bold text-[#ff79c6]">
                        {activeGuests[0].status === 'INVITED'
                          ? 'Invitation Pending'
                          : activeGuests[0].muted
                            ? 'Muted Guest'
                            : 'Co-Host Live'}
                      </span>
                    </>
                  ) : (
                    <span className="text-xs text-[#a89bb8]">
                      Screen Share Connected
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Talent Unbound Brand Watermark Overlay */}
            {showBrandOverlay && (
              <div className="pointer-events-none absolute top-3 left-3 z-20 flex items-center gap-2 rounded-full bg-black/55 px-2.5 py-1 backdrop-blur-md border border-white/10">
                <img
                  src={OFFICIAL_APP_ICON}
                  alt="Talent Unbound"
                  referrerPolicy="no-referrer"
                  className="h-4 w-4 rounded"
                />
                <span className="text-[10px] font-extrabold tracking-wide text-white">
                  TALENT UNBOUND
                </span>
              </div>
            )}

            {/* Lower-Third Broadcast Title */}
            {showLowerThird && (
              <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-20 flex items-end justify-between gap-2">
                <div className="rounded-xl bg-black/60 px-3 py-1.5 backdrop-blur-md border-l-4 border-[#ec008c]">
                  <p className="font-display text-xs font-extrabold text-white">
                    {title}
                  </p>
                  <p className="text-[10px] text-[#ff79c6]">
                    {myProfile?.displayName || 'Host'} • {category}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center justify-center gap-2 rounded-2xl tu-card-purple p-2.5">
            <button
              type="button"
              onClick={() => (camActive ? stopCameraStream() : enableCamera())}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold cursor-pointer ${
                camActive
                  ? 'bg-[#10d981]/20 text-[#10d981]'
                  : 'bg-white/10 text-white'
              }`}
            >
              {camActive ? <Camera className="h-4 w-4" /> : <CameraOff className="h-4 w-4" />}
              <span>{camActive ? 'Cam On' : 'Start Cam'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const next = facingMode === 'user' ? 'environment' : 'user';
                setFacingMode(next);
                if (camActive) enableCamera(next);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/20 cursor-pointer"
              title="Switch Front/Rear Camera"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Flip</span>
            </button>

            <button
              type="button"
              onClick={() => setMicMuted((m) => !m)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold cursor-pointer ${
                micMuted
                  ? 'bg-[#f43f5e]/25 text-[#fda4af]'
                  : 'bg-white/10 text-white'
              }`}
            >
              {micMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              <span>{micMuted ? 'Muted' : 'Mic On'}</span>
            </button>

            <button
              type="button"
              onClick={toggleScreenShare}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold cursor-pointer ${
                screenActive
                  ? 'bg-[#9333ea] text-white'
                  : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              <MonitorUp className="h-4 w-4" />
              <span>{screenActive ? 'Stop Share' : 'Share Screen'}</span>
            </button>

            <button
              type="button"
              onClick={toggleRecording}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold cursor-pointer ${
                isRecording
                  ? 'bg-[#f43f5e] text-white'
                  : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              <Square className="h-3.5 w-3.5" />
              <span>{isRecording ? 'Stop REC' : 'Record'}</span>
            </button>
          </div>

          {/* Audio Mixer & Real-Time VU Meter */}
          <div className="rounded-2xl tu-card-purple p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#a89bb8]">
                <Sliders className="h-3.5 w-3.5 text-[#ff79c6]" />
                Audio Mixer (Web Audio API)
              </h2>
              <span className="text-[11px] font-mono font-bold text-[#10d981]">
                {micMuted ? 'MUTED' : `${Math.round(micGain * 100)}%`}
              </span>
            </div>

            <div className="space-y-2">
              {!getFeatureGates().liveStreamingEnabled && (
                <div className="rounded-xl border border-[#f59e0b]/35 bg-[#f59e0b]/10 px-3 py-2 text-[11px] font-medium text-[#fde68a]">
                  Preview Mode: local camera, mic metering, screen share, and recording work on this device. Public live broadcasting stays offline until LiveKit CDN is deployed.
                </div>
              )}
              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <span className="w-16 shrink-0 text-xs font-semibold text-white/90 sm:w-20">
                  Host Mic
                </span>
                <div className="h-3 min-w-[40px] flex-1 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full transition-all duration-75"
                    style={{
                      width: `${micMuted ? 0 : audioLevel}%`,
                      background:
                        audioLevel > 78
                          ? '#f43f5e'
                          : audioLevel > 45
                            ? '#ec008c'
                            : '#10d981',
                    }}
                  />
                </div>
                <input
                  type="range"
                  min="0"
                  max="1.5"
                  step="0.05"
                  value={micGain}
                  onChange={(e) => setMicGain(Number(e.target.value))}
                  className="w-20 shrink-0 accent-[#ec008c] sm:w-24"
                  aria-label="Host microphone gain"
                />
              </div>
              <p className="text-[10px] text-[#a89bb8]">
                Live streaming backend note: local WebRTC preview, audio metering, screen sharing &amp; WebM recording run natively in your browser. Connect LiveKit/RTMP tokens server-side for global CDN fan-out.
              </p>
            </div>
          </div>
        </main>

        {/* RIGHT RAIL: Multi-Guest Panel & Live Chat */}
        <aside className="order-3 flex flex-col border-t lg:border-t-0 lg:border-l border-[#a855f7]/20 bg-[#0b0514] p-3 gap-3 overflow-y-auto no-scrollbar">
          {/* Multi-Guest Controls */}
          <section className="rounded-2xl tu-card-purple p-3 space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#a89bb8]">
                <Users className="h-3.5 w-3.5 text-[#ff79c6]" />
                Guests ({activeGuests.length})
              </h2>
              <button
                type="button"
                disabled={!activeStream}
                onClick={() => setShowInviteModal(true)}
                className="inline-flex items-center gap-1 rounded-full bg-[#ec008c] px-2.5 py-1 text-[10px] font-bold text-white disabled:opacity-40 cursor-pointer"
              >
                <UserPlus className="h-3 w-3" /> Invite
              </button>
            </div>

            {activeGuests.length === 0 ? (
              <p className="text-[11px] text-[#a89bb8]">
                {activeStream
                  ? 'Invite eligible creators to join your multi-guest room.'
                  : 'Go Live first to invite co-hosts and guests.'}
              </p>
            ) : (
              <div className="space-y-1.5">
                {activeGuests.map((g) => (
                  <div
                    key={g.userId}
                    className="flex items-center justify-between gap-2 rounded-xl bg-[#180e26] px-2.5 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold">{g.displayName}</p>
                      <p className="text-[10px] text-[#ff79c6]">{g.status}</p>
                    </div>
                    {activeStream && (
                      <div className="flex items-center gap-1">
                        {g.status === 'INVITED' && (
                          <button
                            type="button"
                            onClick={() =>
                              onGuestAction(activeStream.id, g.userId, 'ACCEPT')
                            }
                            className="rounded-lg bg-[#10d981]/20 px-2 py-1 text-[9px] font-bold text-[#10d981] cursor-pointer"
                          >
                            Accept
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            onGuestAction(activeStream.id, g.userId, 'MUTE')
                          }
                          className="rounded-lg bg-white/10 p-1.5 cursor-pointer"
                          title="Mute/Unmute Guest"
                        >
                          {g.muted ? (
                            <MicOff className="h-3 w-3 text-[#f43f5e]" />
                          ) : (
                            <Mic className="h-3 w-3 text-white" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onGuestAction(activeStream.id, g.userId, 'REMOVE')
                          }
                          className="rounded-lg bg-[#f43f5e]/20 p-1.5 text-[#fda4af] cursor-pointer"
                          title="Remove Guest"
                        >
                          <UserMinus className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Live Room Chat */}
          <section className="flex flex-1 flex-col rounded-2xl tu-card-purple p-3 min-h-[240px]">
            <h2 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#a89bb8]">
              <Shield className="h-3.5 w-3.5 text-[#10d981]" />
              Moderated Live Chat
            </h2>
            <div className="flex-1 space-y-2 overflow-y-auto pr-1 no-scrollbar">
              {liveMessages.length === 0 ? (
                <p className="py-8 text-center text-[11px] text-[#a89bb8]">
                  Chat messages will appear here when LIVE.
                </p>
              ) : (
                liveMessages.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-xl px-2.5 py-1.5 text-xs ${
                      m.gift
                        ? 'bg-[#ec008c]/25 border border-[#ec008c]/40'
                        : 'bg-[#170e26]'
                    }`}
                  >
                    <span className="font-bold text-[#ff79c6] mr-1.5">
                      {m.senderName}
                    </span>
                    <span className="text-white/95">{m.text}</span>
                  </div>
                ))
              )}
            </div>
            <div className="mt-2 flex items-center gap-1.5">
              <input
                disabled={!activeStream}
                value={chatDraft}
                onChange={(e) => setChatDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && chatDraft.trim() && activeStream) {
                    onSendChat(activeStream.id, chatDraft);
                    setChatDraft('');
                  }
                }}
                placeholder="Send a host message..."
                className="flex-1 rounded-full border border-[#a855f7]/25 bg-[#170e26] px-3 py-2 text-xs text-white outline-none disabled:opacity-40"
              />
              <button
                type="button"
                disabled={!activeStream || !chatDraft.trim()}
                onClick={() => {
                  if (!activeStream) return;
                  onSendChat(activeStream.id, chatDraft);
                  setChatDraft('');
                }}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[#ec008c] text-white disabled:opacity-40 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </div>
          </section>
        </aside>
      </div>

      {/* Invite Guest Modal */}
      {showInviteModal && activeStream && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm space-y-3 rounded-3xl border border-[#a855f7]/35 bg-[#12091e] p-5 text-white">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">Invite Guest</h3>
              <button
                type="button"
                onClick={() => setShowInviteModal(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-60 space-y-2 overflow-y-auto">
              {eligibleCreators.length === 0 ? (
                <p className="text-xs text-[#a89bb8] text-center py-4">
                  No additional eligible creators available.
                </p>
              ) : (
                eligibleCreators.map((c) => (
                  <div
                    key={c.userId}
                    className="flex items-center justify-between rounded-xl bg-[#1a1029] p-2.5"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <CreatorAvatar name={c.displayName} avatarUrl={c.avatarUrl} size={34} />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold">{c.displayName}</p>
                        <p className="truncate text-[10px] text-[#a89bb8]">{c.handle}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onInviteGuest(activeStream.id, c);
                        setShowInviteModal(false);
                        onToast(`Invitation sent to ${c.displayName}`);
                      }}
                      className="rounded-full bg-[#ec008c] px-3 py-1 text-[10px] font-bold text-white cursor-pointer"
                    >
                      Invite
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
