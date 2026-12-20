import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ExternalLink,
  Heart,
  Loader2,
  MapPin,
  Maximize2,
  MessageCircle,
  Pause,
  Play,
  RefreshCw,
  Send,
  Share2,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  formatRelativeTime,
  formatShortDate,
  safeImageUrl,
  sectionLabel,
  type MemoryPost,
  type UserProfile,
} from '../types/models';
import { UserAvatar } from './UserAvatar';

interface FeedPostCardProps {
  memory: MemoryPost;
  currentUser: UserProfile;
  onOpen: (memory: MemoryPost) => void;
  onOpenFullscreenPhoto?: (memory: MemoryPost) => void;
  onOpenLocation?: (memory: MemoryPost) => void;
  onToggleLike: (memory: MemoryPost) => void;
  onQuickComment: (memory: MemoryPost, text: string) => Promise<void>;
  onShareToChat: (memory: MemoryPost) => void;
  onDelete: (memory: MemoryPost) => void;
}

function formatVideoTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function FeedPostCard({
  memory,
  currentUser,
  onOpen,
  onOpenFullscreenPhoto,
  onOpenLocation,
  onToggleLike,
  onQuickComment,
  onShareToChat,
  onDelete,
}: FeedPostCardProps) {
  const [mediaError, setMediaError] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const [videoBuffering, setVideoBuffering] = useState(false);
  const [showInlineComment, setShowInlineComment] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [sending, setSending] = useState(false);

  // Facebook-style autoplay video state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [progress, setProgress] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const src = safeImageUrl(memory.mediaUrl);
  const canDelete = currentUser.role === 'admin' || memory.ownerUid === currentUser.uid;

  useEffect(() => {
    setMediaError(false);
    setVideoBuffering(false);
  }, [src]);

  useEffect(() => {
    if (memory.mediaType !== 'video' || !videoRef.current || mediaError) return;
    const vid = videoRef.current;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.45) {
            void vid.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
          } else {
            vid.pause();
            setIsPlaying(false);
          }
        });
      },
      { threshold: [0, 0.45, 0.75] }
    );

    observer.observe(vid);
    return () => {
      observer.disconnect();
      vid.pause();
    };
  }, [memory.mediaType, mediaError, src, retryKey]);

  const togglePlay = (e: React.MouseEvent) => {
    e.stopPropagation();
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      void vid.play().then(() => setIsPlaying(true)).catch(() => undefined);
    } else {
      vid.pause();
      setIsPlaying(false);
    }
  };

  const toggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    const vid = videoRef.current;
    if (!vid) return;
    vid.muted = !vid.muted;
    setIsMuted(vid.muted);
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const vid = videoRef.current;
    if (!vid || !vid.duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    vid.currentTime = pct * vid.duration;
  };

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = commentText.trim();
    if (!clean) return;
    setSending(true);
    try {
      await onQuickComment(memory, clean);
      setCommentText('');
    } finally {
      setSending(false);
    }
  };

  return (
    <article className="bg-white dark:bg-slate-900 sm:rounded-2xl border-y sm:border border-slate-200 dark:border-slate-800 overflow-hidden transition-colors">
      {/* Post Header */}
      <div className="px-4 py-3 flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <UserAvatar
            uid={memory.ownerUid}
            name={memory.ownerName}
            photoURL={memory.ownerPhotoURL}
            className="w-10 h-10"
          />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate flex items-center gap-1.5">
              <span className="truncate">{memory.ownerName}</span>
              {memory.isSameBatch && memory.ownerBatch && (
                <span className="text-[11px] font-medium text-blue-700 dark:text-blue-400 shrink-0">
                  · Your batch
                </span>
              )}
              {memory.isSample && (
                <span className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 shrink-0">
                  Sample
                </span>
              )}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
              {memory.ownerDepartment || memory.ownerRoll}
              {memory.ownerSemester ? ` · ${memory.ownerSemester}` : ''}
              {memory.ownerBatch ? ` · ${memory.ownerBatch}` : ''}
              {' · '}
              {sectionLabel(memory.section)}
              {' · '}
              {formatRelativeTime(memory.createdAt || memory.eventDate)}
            </p>
          </div>
        </div>

        {canDelete && (
          <button
            type="button"
            onClick={() => onDelete(memory)}
            aria-label="Delete post"
            className="w-9 h-9 inline-flex items-center justify-center text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60 rounded-full transition-colors shrink-0"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Caption & Details */}
      <div className="px-4 pb-3 space-y-1.5">
        <button
          type="button"
          onClick={() => onOpen(memory)}
          className="text-left text-base font-bold text-slate-900 dark:text-white hover:text-blue-700 dark:hover:text-blue-400 transition-colors"
        >
          {memory.title}
        </button>
        <p className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-1.5 flex-wrap tabular-nums">
          <button
            type="button"
            onClick={() => onOpenLocation?.(memory)}
            className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 hover:underline text-left"
          >
            <MapPin className="w-3.5 h-3.5 shrink-0" />
            <span>{memory.location}</span>
          </button>
          <span aria-hidden="true">·</span>
          <span>{formatShortDate(memory.eventDate)}</span>
        </p>
        {memory.caption && (
          <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed pt-0.5 whitespace-pre-wrap">
            {memory.caption}
          </p>
        )}
      </div>

      {/* Edge-to-Edge Media (Facebook Autoplay for Videos) */}
      {!src || mediaError ? (
        <div className="w-full aspect-[4/3] sm:aspect-[16/10] flex flex-col items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 px-6 text-center gap-2.5">
          <Camera className="w-8 h-8 text-slate-400" />
          <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
            {memory.mediaType === 'video'
              ? 'Video preview could not load right now.'
              : memory.title}
          </p>
          {src && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setMediaError(false);
                  setRetryKey((k) => k + 1);
                }}
                className="h-8 px-3 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3 h-3" />
                Retry
              </button>
              <a
                href={src}
                target="_blank"
                rel="noopener noreferrer"
                className="h-8 px-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <ExternalLink className="w-3 h-3" />
                Open
              </a>
            </div>
          )}
        </div>
      ) : memory.mediaType === 'video' ? (
        <div
          className="relative w-full bg-black overflow-hidden aspect-[4/3] sm:aspect-[16/10] group cursor-pointer"
          onClick={togglePlay}
        >
          <video
            key={`${memory.id}-${retryKey}`}
            ref={videoRef}
            src={src}
            muted={isMuted}
            loop
            playsInline
            preload="metadata"
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onWaiting={() => setVideoBuffering(true)}
            onCanPlay={() => setVideoBuffering(false)}
            onPlaying={() => setVideoBuffering(false)}
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              setCurrentTime(v.currentTime);
              if (v.duration) setProgress((v.currentTime / v.duration) * 100);
            }}
            onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
            onError={() => {
              setVideoBuffering(false);
              setMediaError(true);
            }}
            className="w-full h-full object-cover"
          />

          {/* Center play or buffering icon */}
          {videoBuffering ? (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="w-12 h-12 rounded-full bg-black/65 text-white flex items-center justify-center">
                <Loader2 className="w-6 h-6 animate-spin" />
              </div>
            </div>
          ) : !isPlaying ? (
            <div className="absolute inset-0 bg-black/25 flex items-center justify-center pointer-events-none">
              <div className="w-14 h-14 rounded-full bg-black/70 text-white flex items-center justify-center backdrop-blur-sm">
                <Play className="w-6 h-6 fill-white ml-0.5" />
              </div>
            </div>
          ) : null}

          {/* Top-right compact time pill */}
          {duration > 0 && (
            <span className="absolute top-3 right-3 px-2 py-0.5 rounded-md bg-black/65 text-white text-[11px] font-mono tabular-nums pointer-events-none">
              {formatVideoTime(Math.max(0, duration - currentTime))}
            </span>
          )}

          {/* YouTube/Facebook Bottom Overlay Controls */}
          <div
            className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent pt-8 pb-2.5 px-3 space-y-2"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Interactive Progress Scrub Bar */}
            <div
              role="slider"
              aria-label="Seek video"
              aria-valuenow={Math.round(progress)}
              aria-valuemin={0}
              aria-valuemax={100}
              onClick={handleSeek}
              className="w-full h-2 flex items-center cursor-pointer group/bar"
            >
              <div className="w-full h-1 group-hover/bar:h-1.5 bg-white/30 rounded-full overflow-hidden transition-all">
                <div
                  className="h-full bg-rose-500 rounded-full"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between text-white">
              <div className="flex items-center gap-2">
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
                  onClick={toggleMute}
                  aria-label={isMuted ? 'Unmute' : 'Mute'}
                  className="w-8 h-8 rounded-full hover:bg-white/15 flex items-center justify-center"
                >
                  {isMuted ? (
                    <VolumeX className="w-4 h-4" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
                <span className="text-[11px] font-mono text-white/90 tabular-nums">
                  {formatVideoTime(currentTime)} / {formatVideoTime(duration)}
                </span>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  videoRef.current?.pause();
                  onOpen(memory);
                }}
                aria-label="Open theater view"
                className="w-8 h-8 rounded-full hover:bg-white/15 flex items-center justify-center"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="relative block w-full bg-slate-950 overflow-hidden aspect-[4/3] sm:aspect-[16/10] group">
          <button
            type="button"
            onClick={() => onOpen(memory)}
            className="block w-full h-full"
            aria-label={`View ${memory.title}`}
          >
            <img
              src={src}
              alt={memory.title}
              referrerPolicy="no-referrer"
              loading="lazy"
              onError={() => setMediaError(true)}
              className="w-full h-full object-cover"
            />
          </button>
          {onOpenFullscreenPhoto && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenFullscreenPhoto(memory);
              }}
              aria-label="Open photo in full screen"
              className="absolute top-3 right-3 h-8 px-2.5 rounded-full bg-black/60 hover:bg-black/80 text-white text-[11px] font-semibold inline-flex items-center gap-1 backdrop-blur-sm transition-opacity"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Full screen</span>
            </button>
          )}
        </div>
      )}

      {/* Reaction Summary Row */}
      <div className="px-4 py-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800 tabular-nums">
        <span>
          {memory.likesCount} {memory.likesCount === 1 ? 'like' : 'likes'}
        </span>
        <button type="button" onClick={() => onOpen(memory)} className="hover:underline">
          {memory.commentsCount} {memory.commentsCount === 1 ? 'comment' : 'comments'}
        </button>
      </div>

      {/* Action Bar */}
      <div className="grid grid-cols-3 divide-x divide-slate-100 dark:divide-slate-800">
        <button
          type="button"
          onClick={() => onToggleLike(memory)}
          className={`h-11 inline-flex items-center justify-center gap-2 text-sm font-medium transition-colors ${
            memory.likedByMe
              ? 'text-rose-600 dark:text-rose-400 bg-rose-50/60 dark:bg-rose-950/40 hover:bg-rose-50 dark:hover:bg-rose-950/60'
              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          <Heart className={`w-4 h-4 ${memory.likedByMe ? 'fill-rose-600 dark:fill-rose-400' : ''}`} />
          <span>Like</span>
        </button>

        <button
          type="button"
          onClick={() => setShowInlineComment((s) => !s)}
          className="h-11 inline-flex items-center justify-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
        >
          <MessageCircle className="w-4 h-4" />
          <span>Comment</span>
        </button>

        <button
          type="button"
          onClick={() => onShareToChat(memory)}
          className="h-11 inline-flex items-center justify-center gap-2 text-sm font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/40 transition-colors"
        >
          <Share2 className="w-4 h-4" />
          <span>Send</span>
        </button>
      </div>

      {/* Inline Quick Comment Composer */}
      {showInlineComment && (
        <div className="px-4 py-3 bg-slate-50 dark:bg-slate-950/50 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
          {memory.comments.slice(-2).map((c) => (
            <div key={c.id} className="text-xs leading-relaxed">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {c.ownerName}
              </span>{' '}
              <span className="text-slate-700 dark:text-slate-300">{c.text}</span>
            </div>
          ))}
          <form onSubmit={handleSubmitComment} className="flex items-center gap-2">
            <input
              type="text"
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Write a comment..."
              className="flex-1 h-10 px-3.5 text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-full focus:border-blue-700"
            />
            <button
              type="submit"
              disabled={sending || !commentText.trim()}
              aria-label="Send comment"
              className="w-10 h-10 rounded-full bg-blue-700 hover:bg-blue-800 disabled:opacity-40 text-white flex items-center justify-center shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </article>
  );
}
