import React, { useEffect, useRef, useState } from 'react';
import {
  ExternalLink,
  Heart,
  Loader2,
  MapPin,
  Maximize2,
  MessageCircle,
  Pause,
  Play,
  PlaySquare,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Share2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  formatEventTimestamp,
  safeImageUrl,
  sectionLabel,
  type MemoryPost,
} from '../types/models';
import { UserAvatar } from './UserAvatar';

interface VideosHubProps {
  videos: MemoryPost[];
  onToggleLike: (memory: MemoryPost) => void;
  onOpenComments: (memory: MemoryPost) => void;
  onOpenLocation?: (memory: MemoryPost) => void;
  onShareToChat: (memory: MemoryPost) => void;
  onUploadVideo: () => void;
}

const SPEED_OPTIONS = [1, 1.25, 1.5, 2];

function formatVideoTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function VideosHub({
  videos,
  onToggleLike,
  onOpenComments,
  onOpenLocation,
  onShareToChat,
  onUploadVideo,
}: VideosHubProps) {
  const [activeId, setActiveId] = useState<string>(videos[0]?.id || '');
  const activeVideo = videos.find((v) => v.id === activeId) || videos[0] || null;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(true);
  const [volume, setVolume] = useState(0.8);
  const [speed, setSpeed] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [videoError, setVideoError] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  // Autoplay when switching videos
  useEffect(() => {
    const vid = videoRef.current;
    setVideoError(false);
    setBuffering(false);
    setCurrentTime(0);
    setDuration(0);
    if (!vid || !activeVideo) return;
    vid.playbackRate = speed;
    vid.muted = isMuted;
    vid.volume = volume;
    void vid.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
  }, [activeVideo?.id, retryKey]);

  const togglePlay = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      void vid.play().then(() => setIsPlaying(true)).catch(() => undefined);
    } else {
      vid.pause();
      setIsPlaying(false);
    }
  };

  const skip = (seconds: number) => {
    const vid = videoRef.current;
    if (!vid || !vid.duration) return;
    vid.currentTime = Math.max(0, Math.min(vid.duration, vid.currentTime + seconds));
  };

  const toggleMute = () => {
    const vid = videoRef.current;
    if (!vid) return;
    const next = !vid.muted;
    vid.muted = next;
    setIsMuted(next);
  };

  const handleVolumeChange = (nextVol: number) => {
    const vid = videoRef.current;
    setVolume(nextVol);
    if (!vid) return;
    vid.volume = nextVol;
    if (nextVol === 0) {
      vid.muted = true;
      setIsMuted(true);
    } else if (vid.muted) {
      vid.muted = false;
      setIsMuted(false);
    }
  };

  const cycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(speed);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    setSpeed(next);
    if (videoRef.current) videoRef.current.playbackRate = next;
  };

  const handleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    } else {
      void el.requestFullscreen?.().catch(() => undefined);
    }
  };

  const handleEnded = () => {
    if (!activeVideo || videos.length <= 1) return;
    const idx = videos.findIndex((v) => v.id === activeVideo.id);
    const nextVideo = videos[(idx + 1) % videos.length];
    if (nextVideo) setActiveId(nextVideo.id);
  };

  const pct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  if (videos.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 sm:rounded-2xl border-y sm:border border-slate-200 dark:border-slate-800 py-16 px-6 text-center max-w-2xl mx-auto">
        <PlaySquare className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">No videos yet</h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 mb-6 max-w-md mx-auto">
          Upload MP4, WebM, MOV, or any campus video clip with no file-size cap and watch together
          in theater mode.
        </p>
        <button
          type="button"
          onClick={onUploadVideo}
          className="inline-flex items-center gap-2 h-11 px-5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-xl transition-colors"
        >
          <Plus className="w-4 h-4" />
          Upload video
        </button>
      </div>
    );
  }

  const activeSrc = activeVideo ? safeImageUrl(activeVideo.mediaUrl) : '';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Main YouTube-Style Watch Player */}
      {activeVideo && (
        <div className="lg:col-span-8 min-w-0 bg-white dark:bg-slate-900 sm:rounded-2xl border-y sm:border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div ref={containerRef} className="relative aspect-video bg-black overflow-hidden group">
            {videoError ? (
              <div className="w-full h-full flex flex-col items-center justify-center text-white text-center px-6 gap-2.5">
                <p className="text-sm font-semibold">This video could not be decoded right now.</p>
                <p className="text-xs text-white/70">Try reloading it or opening the original stream.</p>
                <div className="flex items-center gap-2 mt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setVideoError(false);
                      setRetryKey((k) => k + 1);
                    }}
                    className="h-9 px-4 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Retry
                  </button>
                  <a
                    href={activeSrc}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open video
                  </a>
                </div>
              </div>
            ) : (
              <>
                <video
                  ref={videoRef}
                  key={`${activeVideo.id}-${retryKey}`}
                  src={activeSrc}
                  muted={isMuted}
                  playsInline
                  preload="auto"
                  onClick={togglePlay}
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                  onWaiting={() => setBuffering(true)}
                  onCanPlay={() => setBuffering(false)}
                  onPlaying={() => setBuffering(false)}
                  onEnded={handleEnded}
                  onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                  onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
                  onError={() => {
                    setBuffering(false);
                    setVideoError(true);
                  }}
                  className="w-full h-full max-w-full max-h-full object-contain cursor-pointer"
                />

                {buffering ? (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <span className="w-12 h-12 rounded-full bg-black/65 text-white flex items-center justify-center">
                      <Loader2 className="w-6 h-6 animate-spin" />
                    </span>
                  </div>
                ) : !isPlaying ? (
                  <button
                    type="button"
                    onClick={togglePlay}
                    aria-label="Play video"
                    className="absolute inset-0 bg-black/25 flex items-center justify-center"
                  >
                    <span className="w-16 h-16 rounded-full bg-black/70 text-white flex items-center justify-center backdrop-blur-sm">
                      <Play className="w-7 h-7 fill-white ml-1" />
                    </span>
                  </button>
                ) : null}

                {/* YouTube-Style Bottom Control Bar */}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent pt-8 pb-2.5 px-3 sm:px-4 space-y-2">
                  {/* Seek Slider */}
                  <div
                    role="slider"
                    aria-label="Seek video"
                    aria-valuenow={Math.round(pct)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    onClick={(e) => {
                      const vid = videoRef.current;
                      if (!vid || !vid.duration) return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                      vid.currentTime = ratio * vid.duration;
                    }}
                    className="w-full h-3 flex items-center cursor-pointer"
                  >
                    <div className="relative w-full h-1.5 bg-white/30 rounded-full">
                      <div
                        className="h-full bg-rose-600 rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                      <span
                        className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-rose-500 shadow"
                        style={{ left: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-white">
                    <div className="flex items-center gap-1 sm:gap-2">
                      <button
                        type="button"
                        onClick={togglePlay}
                        aria-label={isPlaying ? 'Pause' : 'Play'}
                        className="w-8 h-8 rounded-full hover:bg-white/15 flex items-center justify-center"
                      >
                        {isPlaying ? (
                          <Pause className="w-4 h-4 fill-white" />
                        ) : (
                          <Play className="w-4 h-4 fill-white ml-0.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => skip(-10)}
                        aria-label="Back 10 seconds"
                        className="w-8 h-8 rounded-full hover:bg-white/15 flex items-center justify-center"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => skip(10)}
                        aria-label="Forward 10 seconds"
                        className="w-8 h-8 rounded-full hover:bg-white/15 flex items-center justify-center"
                      >
                        <RotateCw className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={toggleMute}
                        aria-label={isMuted ? 'Unmute' : 'Mute'}
                        className="w-8 h-8 rounded-full hover:bg-white/15 flex items-center justify-center"
                      >
                        {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                      </button>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={isMuted ? 0 : volume}
                        onChange={(e) => handleVolumeChange(Number(e.target.value))}
                        aria-label="Volume"
                        className="hidden sm:block w-16 accent-rose-500 cursor-pointer"
                      />

                      <span className="text-[11px] font-mono text-white/90 tabular-nums ml-1">
                        {formatVideoTime(currentTime)} / {formatVideoTime(duration)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={cycleSpeed}
                        title="Playback speed"
                        className="h-7 px-2 rounded-md bg-white/15 hover:bg-white/25 text-[11px] font-mono font-semibold"
                      >
                        {speed}x
                      </button>
                      <button
                        type="button"
                        onClick={handleFullscreen}
                        aria-label="Fullscreen"
                        className="w-8 h-8 rounded-full hover:bg-white/15 flex items-center justify-center"
                      >
                        <Maximize2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="p-4 sm:p-5 space-y-4">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {sectionLabel(activeVideo.section)} · {formatEventTimestamp(activeVideo.eventDate)}
                {activeVideo.isSameBatch ? ' · Your batch' : ''}
              </p>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white mt-1">
                {activeVideo.title}
              </h2>
              <button
                type="button"
                onClick={() => onOpenLocation?.(activeVideo)}
                className="text-xs text-blue-700 dark:text-blue-400 hover:underline flex items-center gap-1 mt-1 text-left"
              >
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span>{activeVideo.location}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3 min-w-0">
                <UserAvatar
                  uid={activeVideo.ownerUid}
                  name={activeVideo.ownerName}
                  photoURL={activeVideo.ownerPhotoURL}
                  className="w-10 h-10"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {activeVideo.ownerName}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {activeVideo.ownerDepartment || activeVideo.ownerRoll}
                    {activeVideo.ownerSemester ? ` · ${activeVideo.ownerSemester}` : ''}
                    {activeVideo.ownerBatch ? ` · Batch ${activeVideo.ownerBatch}` : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onToggleLike(activeVideo)}
                  className={`h-10 px-4 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold transition-colors tabular-nums ${
                    activeVideo.likedByMe
                      ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <Heart
                    className={`w-4 h-4 ${
                      activeVideo.likedByMe ? 'fill-rose-600 dark:fill-rose-400' : ''
                    }`}
                  />
                  {activeVideo.likesCount}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenComments(activeVideo)}
                  className="h-10 px-4 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums"
                >
                  <MessageCircle className="w-4 h-4" />
                  {activeVideo.commentsCount}
                </button>
                <button
                  type="button"
                  onClick={() => onShareToChat(activeVideo)}
                  className="h-10 px-4 rounded-full bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 inline-flex items-center gap-1.5 text-xs font-semibold"
                >
                  <Share2 className="w-4 h-4" />
                  Send
                </button>
              </div>
            </div>

            {activeVideo.caption && (
              <p className="text-sm text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/70 rounded-xl p-3.5 leading-relaxed whitespace-pre-wrap">
                {activeVideo.caption}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Up Next Video Playlist */}
      <aside className="lg:col-span-4 space-y-3 px-4 sm:px-0">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Up next</h3>
          <button
            type="button"
            onClick={onUploadVideo}
            className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            Upload video
          </button>
        </div>

        <div className="space-y-2.5">
          {videos.map((v) => {
            const isCurrent = activeVideo?.id === v.id;
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => setActiveId(v.id)}
                className={`w-full flex items-stretch gap-3 p-2 rounded-xl border text-left transition-colors ${
                  isCurrent
                    ? 'bg-blue-50/70 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="relative w-32 aspect-video rounded-lg bg-slate-950 overflow-hidden shrink-0">
                  <video
                    src={safeImageUrl(v.mediaUrl)}
                    muted
                    playsInline
                    preload="metadata"
                    className="w-full h-full object-cover opacity-90"
                  />
                  <span className="absolute inset-0 flex items-center justify-center bg-black/25">
                    <Play className="w-5 h-5 fill-white text-white" />
                  </span>
                </div>
                <div className="min-w-0 flex-1 py-0.5 flex flex-col justify-between">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 line-clamp-2">
                    {v.title}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {v.ownerName} · {v.likesCount} likes
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </aside>
    </div>
  );
}
