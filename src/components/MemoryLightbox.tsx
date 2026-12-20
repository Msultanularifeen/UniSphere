import React, { useEffect, useState } from 'react';
import {
  Calendar,
  Camera,
  ExternalLink,
  Heart,
  Loader2,
  MapPin,
  Maximize2,
  Pencil,
  RefreshCw,
  Send,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  formatEventTimestamp,
  roleLabel,
  safeImageUrl,
  sectionLabel,
  type MemoryPost,
  type UserProfile,
} from '../types/models';
import { UserAvatar } from './UserAvatar';
import { FullscreenImageViewer } from './FullscreenImageViewer';
import { LocationPickerMap, type SelectedLocationValue } from './LocationPickerMap';

interface MemoryLightboxProps {
  memory: MemoryPost;
  currentUser: UserProfile;
  onClose: () => void;
  onToggleLike: (memory: MemoryPost) => void;
  onShareToChat: (memory: MemoryPost) => void;
  onDelete: (memory: MemoryPost) => Promise<void>;
  onUpdated: (updated: MemoryPost) => void;
  onOpenLocation?: (memory: MemoryPost) => void;
}

export function MemoryLightbox({
  memory,
  currentUser,
  onClose,
  onToggleLike,
  onShareToChat,
  onDelete,
  onUpdated,
  onOpenLocation,
}: MemoryLightboxProps) {
  const [commentText, setCommentText] = useState('');
  const [posting, setPosting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(memory.title);
  const [editLocationVal, setEditLocationVal] = useState<SelectedLocationValue>({
    location: memory.location,
    placeId: memory.locationPlaceId,
    lat: memory.locationLat,
    lng: memory.locationLng,
  });
  const [editEventDate, setEditEventDate] = useState(memory.eventDate);
  const [editCaption, setEditCaption] = useState(memory.caption);
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');
  const [showFullscreenPhoto, setShowFullscreenPhoto] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [videoBuffering, setVideoBuffering] = useState(false);
  const [videoRetryKey, setVideoRetryKey] = useState(0);

  const canManage = currentUser.role === 'admin' || memory.ownerUid === currentUser.uid;
  const src = safeImageUrl(memory.mediaUrl);

  useEffect(() => {
    setImgError(false);
    setVideoError(false);
    setVideoBuffering(false);
    setEditTitle(memory.title);
    setEditLocationVal({
      location: memory.location,
      placeId: memory.locationPlaceId,
      lat: memory.locationLat,
      lng: memory.locationLng,
    });
    setEditEventDate(memory.eventDate);
    setEditCaption(memory.caption);
  }, [
    memory.id,
    memory.title,
    memory.location,
    memory.locationPlaceId,
    memory.locationLat,
    memory.locationLng,
    memory.eventDate,
    memory.caption,
  ]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !showFullscreenPhoto) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, showFullscreenPhoto]);

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = commentText.trim();
    if (!text) return;
    setPosting(true);
    setError('');
    try {
      const res = await api.addComment(memory.id, text);
      onUpdated(res.memory);
      setCommentText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not post comment.');
    } finally {
      setPosting(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      const res = await api.deleteComment(memory.id, commentId);
      onUpdated(res.memory);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete comment.');
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEdit(true);
    setError('');
    try {
      const res = await api.updateMemory(memory.id, {
        title: editTitle.trim(),
        location: editLocationVal.location.trim(),
        ...(editLocationVal.placeId ? { locationPlaceId: editLocationVal.placeId } : {}),
        ...(typeof editLocationVal.lat === 'number' && typeof editLocationVal.lng === 'number'
          ? { locationLat: editLocationVal.lat, locationLng: editLocationVal.lng }
          : {}),
        eventDate: editEventDate,
        caption: editCaption.trim(),
      });
      onUpdated(res.memory);
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save changes.');
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-0 sm:p-4 lg:p-6 overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-label={memory.title}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="relative w-full h-[100dvh] sm:h-[88vh] sm:max-h-[820px] max-w-6xl bg-white dark:bg-slate-900 sm:rounded-2xl overflow-hidden flex flex-col lg:flex-row border-0 sm:border border-slate-200 dark:border-slate-800 shadow-2xl">
          {/* Mobile-only close overlay inside media pane */}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="lg:hidden absolute top-3 right-3 z-20 w-9 h-9 rounded-full bg-black/65 hover:bg-black/85 text-white flex items-center justify-center backdrop-blur-sm"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Media Pane — strictly bounded so photos/videos never escape the box */}
          <div className="relative shrink-0 lg:shrink lg:flex-1 min-w-0 min-h-0 h-[44vh] sm:h-[48vh] lg:h-full bg-slate-950 overflow-hidden flex items-center justify-center">
            {memory.mediaType === 'video' ? (
              videoError || !src ? (
                <div className="text-center px-6 py-10 space-y-3 text-white">
                  <p className="text-sm font-semibold">
                    This video could not be decoded in your browser.
                  </p>
                  <p className="text-xs text-white/70">
                    Try reloading it or opening the file directly.
                  </p>
                  {src && (
                    <div className="flex items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setVideoError(false);
                          setVideoRetryKey((k) => k + 1);
                        }}
                        className="h-9 px-4 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Retry
                      </button>
                      <a
                        href={src}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open video
                      </a>
                    </div>
                  )}
                </div>
              ) : (
                <div className="relative w-full h-full flex items-center justify-center overflow-hidden">
                  <video
                    key={`${memory.id}-${videoRetryKey}`}
                    src={src}
                    controls
                    autoPlay
                    playsInline
                    preload="auto"
                    onWaiting={() => setVideoBuffering(true)}
                    onCanPlay={() => setVideoBuffering(false)}
                    onPlaying={() => setVideoBuffering(false)}
                    onError={() => {
                      setVideoBuffering(false);
                      setVideoError(true);
                    }}
                    className="max-w-full max-h-full w-full h-full object-contain"
                  />
                  {videoBuffering && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <span className="w-12 h-12 rounded-full bg-black/65 text-white flex items-center justify-center">
                        <Loader2 className="w-6 h-6 animate-spin" />
                      </span>
                    </div>
                  )}
                </div>
              )
            ) : !src || imgError ? (
              <div className="flex flex-col items-center justify-center gap-2 text-slate-400 px-6 text-center">
                <Camera className="w-10 h-10 opacity-60" />
                <p className="text-xs font-medium text-slate-300">Could not load this photo.</p>
              </div>
            ) : (
              <div className="relative w-full h-full flex items-center justify-center overflow-hidden p-2 sm:p-4">
                <img
                  src={src}
                  alt={memory.title}
                  referrerPolicy="no-referrer"
                  onError={() => setImgError(true)}
                  onClick={() => setShowFullscreenPhoto(true)}
                  className="block max-w-full max-h-full w-auto h-auto object-contain cursor-zoom-in rounded-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowFullscreenPhoto(true)}
                  aria-label="Open photo in full screen"
                  className="absolute bottom-3 right-3 h-9 px-3 rounded-lg bg-black/70 hover:bg-black/90 text-white text-xs font-semibold inline-flex items-center gap-1.5 backdrop-blur-sm transition-colors"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  Full screen
                </button>
              </div>
            )}
          </div>

          {/* Info & Comments Panel */}
          <div className="w-full lg:w-[390px] lg:shrink-0 flex-1 lg:flex-none min-h-0 min-w-0 flex flex-col bg-white dark:bg-slate-900 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="shrink-0 p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <UserAvatar
                  uid={memory.ownerUid}
                  name={memory.ownerName}
                  photoURL={memory.ownerPhotoURL}
                  className="w-10 h-10"
                />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {memory.ownerName}
                  </p>
                  <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    {memory.ownerRoll} · {roleLabel(memory.ownerRole)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {canManage && !editing && (
                  <>
                    <button
                      type="button"
                      onClick={() => setEditing(true)}
                      aria-label="Edit"
                      className="w-9 h-9 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      aria-label="Delete"
                      className="w-9 h-9 rounded-full hover:bg-red-50 dark:hover:bg-red-950/60 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close"
                  className="hidden lg:flex w-9 h-9 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 items-center justify-center text-slate-500 dark:text-slate-400"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
              {confirmDelete ? (
                <div className="bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 rounded-xl p-4 space-y-3">
                  <p className="text-sm font-semibold text-red-900 dark:text-red-200">
                    Delete this {memory.mediaType}?
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void onDelete(memory).then(onClose)}
                      className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : editing ? (
                <form onSubmit={handleSaveEdit} className="space-y-3">
                  <input
                    type="text"
                    required
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <LocationPickerMap
                    value={editLocationVal}
                    onChange={setEditLocationVal}
                    defaultOpenMap={false}
                    compact
                  />
                  <input
                    type="datetime-local"
                    value={editEventDate.slice(0, 16)}
                    onChange={(e) => setEditEventDate(e.target.value)}
                    className="w-full h-10 px-3 text-sm font-mono bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <textarea
                    rows={3}
                    value={editCaption}
                    onChange={(e) => setEditCaption(e.target.value)}
                    className="w-full p-3 text-sm bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg resize-none"
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={savingEdit}
                      className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                    >
                      {savingEdit ? 'Saving...' : 'Save'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditing(false)}
                      className="px-4 py-2 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                    {sectionLabel(memory.section)}
                    {memory.isSameBatch && memory.ownerBatch
                      ? ` · Batch ${memory.ownerBatch}`
                      : ''}
                    {memory.isSample ? ' · Preview' : ''}
                  </p>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white leading-snug break-words">
                    {memory.title}
                  </h2>
                  <button
                    type="button"
                    onClick={() => onOpenLocation?.(memory)}
                    className="text-xs text-blue-700 dark:text-blue-400 hover:underline flex items-center gap-1.5 mt-1.5 text-left"
                  >
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span className="break-words">{memory.location}</span>
                  </button>
                  <p className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-1.5 mt-1 tabular-nums">
                    <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    {formatEventTimestamp(memory.eventDate)}
                  </p>
                  {memory.caption && (
                    <p className="text-sm text-slate-700 dark:text-slate-300 mt-3 leading-relaxed whitespace-pre-wrap break-words">
                      {memory.caption}
                    </p>
                  )}
                </div>
              )}

              <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => onToggleLike(memory)}
                  className={`flex-1 h-10 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-semibold tabular-nums transition-colors ${
                    memory.likedByMe
                      ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700'
                  }`}
                >
                  <Heart
                    className={`w-4 h-4 ${
                      memory.likedByMe ? 'fill-rose-600 dark:fill-rose-400' : ''
                    }`}
                  />
                  {memory.likesCount} likes
                </button>
                <button
                  type="button"
                  onClick={() => onShareToChat(memory)}
                  className="flex-1 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-950 text-emerald-800 dark:text-emerald-300 inline-flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors"
                >
                  <Share2 className="w-4 h-4" />
                  Send to chat
                </button>
              </div>

              <div className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Comments ({memory.comments.length})
                </p>
                {memory.comments.length === 0 ? (
                  <p className="text-xs text-slate-400">No comments yet.</p>
                ) : (
                  memory.comments.map((c) => {
                    const canDel = currentUser.role === 'admin' || c.ownerUid === currentUser.uid;
                    return (
                      <div key={c.id} className="flex items-start justify-between gap-2 text-sm">
                        <div className="flex items-start gap-2 min-w-0">
                          <UserAvatar
                            uid={c.ownerUid}
                            name={c.ownerName}
                            photoURL={c.ownerPhotoURL}
                            className="w-7 h-7 mt-0.5"
                            textClassName="text-[10px]"
                          />
                          <div className="min-w-0">
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                {c.ownerName}
                              </span>{' '}
                              · <span className="font-mono text-[11px]">{c.ownerRoll}</span>
                            </p>
                            <p className="text-sm text-slate-800 dark:text-slate-200 mt-0.5 break-words">
                              {c.text}
                            </p>
                          </div>
                        </div>
                        {canDel && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteComment(c.id)}
                            aria-label="Delete comment"
                            className="p-1 text-slate-300 dark:text-slate-600 hover:text-red-600 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
                {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
              </div>
            </div>

            <form
              onSubmit={handleAddComment}
              className="shrink-0 p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 pb-safe bg-white dark:bg-slate-900"
            >
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Write a comment..."
                className="flex-1 h-10 px-4 text-sm bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white rounded-full focus:bg-white dark:focus:bg-slate-950 focus:ring-2 focus:ring-blue-600 outline-none"
              />
              <button
                type="submit"
                disabled={posting || !commentText.trim()}
                aria-label="Post comment"
                className="w-10 h-10 rounded-full bg-blue-700 hover:bg-blue-800 disabled:opacity-40 text-white flex items-center justify-center shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      </div>

      {showFullscreenPhoto && memory.mediaType !== 'video' && (
        <FullscreenImageViewer
          src={src}
          alt={memory.title}
          subtitle={`${memory.ownerName} · ${memory.location}`}
          onClose={() => setShowFullscreenPhoto(false)}
        />
      )}
    </>
  );
}
