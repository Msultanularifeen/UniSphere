import React, { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Hash,
  Image as ImageIcon,
  Loader2,
  Plus,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  DEFAULT_LOCATION_TEXT,
  getAllowedSections,
  sectionLabel,
  type MemoryPost,
  type SectionType,
  type UserProfile,
} from '../types/models';
import { LocationPickerMap, type SelectedLocationValue } from './LocationPickerMap';

interface UploadModalProps {
  currentUser: UserProfile;
  defaultSection?: SectionType;
  videoOnly?: boolean;
  onClose: () => void;
  onUploaded: (memories: MemoryPost[], clearedSamples?: number) => void;
}

interface QueuedFile {
  id: string;
  file: File;
  previewUrl: string;
  isVideo: boolean;
  status: 'queued' | 'uploading' | 'done' | 'error';
  progress: number;
  error?: string;
}

function nowLocalDateTimeInput(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(
    now.getHours()
  )}:${pad(now.getMinutes())}`;
}

function detectFileKind(selected: File): 'image' | 'video' | null {
  const lower = (selected.name || '').toLowerCase();
  const isImage =
    selected.type.startsWith('image/') ||
    /\.(jpg|jpeg|png|webp|gif|heic|heif|avif|bmp)$/.test(lower);
  const isVideo =
    selected.type.startsWith('video/') ||
    /\.(mp4|mov|webm|mkv|avi|m4v|3gp|3g2|ogv|mpeg|mpg|ts|flv|wmv)$/.test(lower);
  if (isVideo) return 'video';
  if (isImage) return 'image';
  return null;
}

export function UploadModal({
  currentUser,
  defaultSection,
  videoOnly,
  onClose,
  onUploaded,
}: UploadModalProps) {
  const allowedSections = getAllowedSections(currentUser.role);
  const initialSection =
    defaultSection && allowedSections.includes(defaultSection)
      ? defaultSection
      : allowedSections[0];

  const [section, setSection] = useState<SectionType>(initialSection);
  const [items, setItems] = useState<QueuedFile[]>([]);
  const [title, setTitle] = useState('');
  const [startNumber, setStartNumber] = useState(1);
  const [locationVal, setLocationVal] = useState<SelectedLocationValue>({
    location: DEFAULT_LOCATION_TEXT,
  });
  const [eventDate, setEventDate] = useState(nowLocalDateTimeInput());
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [error, setError] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const itemsRef = useRef<QueuedFile[]>([]);
  itemsRef.current = items;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !uploading) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, uploading]);

  useEffect(() => {
    return () => {
      itemsRef.current.forEach((item) => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
    };
  }, []);

  const handleAddFiles = (fileList: FileList | null) => {
    setError('');
    if (!fileList || fileList.length === 0) return;

    const added: QueuedFile[] = [];
    let skipped = 0;

    Array.from(fileList).forEach((file) => {
      const kind = detectFileKind(file);
      if (!kind || (videoOnly && kind !== 'video')) {
        skipped += 1;
        return;
      }
      added.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        file,
        previewUrl: URL.createObjectURL(file),
        isVideo: kind === 'video',
        status: 'queued',
        progress: 0,
      });
    });

    if (skipped > 0) {
      setError(
        videoOnly
          ? `${skipped} unsupported file(s) skipped. Select videos (MP4, WebM, MOV, MKV, 3GP, etc.).`
          : `${skipped} unsupported file(s) skipped. Select photos or videos.`
      );
    }

    if (added.length > 0) {
      setItems((prev) => [...prev, ...added]);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const removeItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((i) => i.id !== id);
    });
  };

  const getItemTitle = (idx: number, total: number, base: string): string => {
    const clean = base.trim();
    if (total <= 1) return clean;
    const num = Math.max(1, Number.isFinite(startNumber) ? startNumber : 1) + idx;
    return `${clean} ${num}`;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (items.length === 0) {
      setError('Choose one or more photos or videos to share.');
      return;
    }
    const baseTitle = title.trim();
    if (baseTitle.length < 2) {
      setError('Enter a title (at least 2 characters).');
      return;
    }
    const cleanLocation = locationVal.location.trim();
    if (cleanLocation.length < 2) {
      setError('Enter or select a location on the map.');
      return;
    }

    setUploading(true);
    const createdMemories: MemoryPost[] = [];
    let totalClearedSamples = 0;
    let failedCount = 0;

    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.status === 'done') continue;
      setCurrentIndex(i + 1);

      setItems((prev) =>
        prev.map((q) => (q.id === item.id ? { ...q, status: 'uploading', progress: 0, error: undefined } : q))
      );

      try {
        const uploaded = await api.uploadMedia(item.file, section, undefined, (pct) => {
          setItems((prev) => prev.map((q) => (q.id === item.id ? { ...q, progress: pct } : q)));
        });
        const mediaType: 'image' | 'video' = uploaded.mediaType === 'video' ? 'video' : 'image';
        const numberedTitle = getItemTitle(i, items.length, baseTitle);

        const created = await api.createMemory({
          section,
          mediaType,
          mediaUrl: uploaded.mediaUrl,
          mediaFileId: uploaded.fileId,
          title: numberedTitle,
          location: cleanLocation,
          ...(locationVal.placeId ? { locationPlaceId: locationVal.placeId } : {}),
          ...(typeof locationVal.lat === 'number' && typeof locationVal.lng === 'number'
            ? { locationLat: locationVal.lat, locationLng: locationVal.lng }
            : {}),
          eventDate: eventDate || nowLocalDateTimeInput(),
          caption: caption.trim(),
        });

        createdMemories.push(created.memory);
        totalClearedSamples += created.clearedSamples || 0;

        setItems((prev) =>
          prev.map((q) => (q.id === item.id ? { ...q, status: 'done', progress: 100 } : q))
        );
      } catch (err) {
        failedCount += 1;
        const msg = err instanceof Error ? err.message : 'Upload failed.';
        setItems((prev) =>
          prev.map((q) => (q.id === item.id ? { ...q, status: 'error', error: msg } : q))
        );
      }
    }

    setUploading(false);

    if (createdMemories.length > 0) {
      onUploaded(createdMemories, totalClearedSamples);
    }

    if (failedCount === 0) {
      onClose();
    } else {
      setError(
        `${failedCount} file(s) failed to upload. ${createdMemories.length} uploaded — tap Post again to retry the failed item(s).`
      );
    }
  };

  const pendingCount = items.filter((i) => i.status !== 'done').length;
  const totalBytes = items.reduce((sum, i) => sum + i.file.size, 0);
  const doneCount = items.filter((i) => i.status === 'done').length;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget && !uploading) onClose();
      }}
    >
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl max-h-[93vh] flex flex-col overflow-hidden">
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full" />
        </div>

        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {videoOnly ? 'Upload videos' : 'Create post'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Select one or multiple photos &amp; videos together · Batch ({currentUser.batch || 'General'}) sees this first.
            </p>
          </div>
          <button
            type="button"
            disabled={uploading}
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-5 space-y-4 pb-safe">
          {/* Section */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Audience
            </label>
            <div className="inline-flex flex-wrap gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
              {allowedSections.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  disabled={uploading}
                  onClick={() => setSection(sec)}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    section === sec
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {sectionLabel(sec)}
                </button>
              ))}
            </div>
          </div>

          {/* Multi-File Media Picker */}
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 overflow-hidden">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={videoOnly ? 'video/*' : 'image/*,video/*'}
              onChange={(e) => handleAddFiles(e.target.files)}
              className="sr-only"
            />

            {items.length === 0 ? (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-9 px-4 flex flex-col items-center justify-center text-center hover:bg-slate-100/70 dark:hover:bg-slate-800 transition-colors"
              >
                <div className="flex items-center gap-2 text-slate-400 mb-2">
                  {!videoOnly && <ImageIcon className="w-6 h-6" />}
                  <Video className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {videoOnly
                    ? 'Tap to choose one or many videos'
                    : 'Tap to choose photos & videos together'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  No size or length limit · Multiple files get numbered automatically (1, 2, 3...)
                </p>
              </button>
            ) : (
              <div className="p-3 space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                  <span className="font-semibold tabular-nums">
                    {items.length} file{items.length === 1 ? '' : 's'} selected ·{' '}
                    {(totalBytes / (1024 * 1024)).toFixed(1)} MB
                  </span>
                  {!uploading && (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add more
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-64 overflow-y-auto pr-0.5">
                  {items.map((item, idx) => {
                    const numberedLabel = title.trim()
                      ? getItemTitle(idx, items.length, title)
                      : `#${startNumber + idx}`;
                    return (
                      <div
                        key={item.id}
                        className="relative rounded-xl overflow-hidden bg-slate-950 border border-slate-200 dark:border-slate-700 aspect-[4/3] group"
                      >
                        {item.isVideo ? (
                          <video
                            src={item.previewUrl}
                            muted
                            playsInline
                            preload="metadata"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <img
                            src={item.previewUrl}
                            alt={item.file.name}
                            className="w-full h-full object-cover"
                          />
                        )}

                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/30 pointer-events-none" />

                        <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/70 text-white text-[10px] font-mono tabular-nums inline-flex items-center gap-1">
                          {item.isVideo ? <Video className="w-2.5 h-2.5" /> : <ImageIcon className="w-2.5 h-2.5" />}
                          {(item.file.size / (1024 * 1024)).toFixed(1)}M
                        </span>

                        {!uploading && item.status !== 'done' && (
                          <button
                            type="button"
                            onClick={() => removeItem(item.id)}
                            aria-label={`Remove ${item.file.name}`}
                            className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/70 hover:bg-red-600 text-white flex items-center justify-center transition-colors"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}

                        <div className="absolute inset-x-1.5 bottom-1.5 space-y-1">
                          <p className="text-[10px] font-semibold text-white truncate drop-shadow">
                            {numberedLabel}
                          </p>
                          {item.status === 'uploading' && (
                            <div className="w-full h-1.5 bg-white/25 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-blue-400 transition-all duration-150"
                                style={{ width: `${item.progress}%` }}
                              />
                            </div>
                          )}
                          {item.status === 'done' && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300">
                              <CheckCircle2 className="w-3 h-3" />
                              Published
                            </span>
                          )}
                          {item.status === 'error' && (
                            <span className="text-[10px] font-semibold text-red-300 truncate block">
                              Failed — retry
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Shared Base Title + Numbering */}
          <div className="space-y-1.5">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                required
                disabled={uploading}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  items.length > 1
                    ? 'Base title (e.g. Nathia Gali Day)'
                    : 'Title (e.g. Evening by the main lawn)'
                }
                className="flex-1 h-11 px-3.5 text-sm bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl focus:bg-white dark:focus:bg-slate-900 focus:border-blue-700 outline-none"
              />
              {items.length > 1 && (
                <div className="flex items-center gap-1.5 h-11 px-3 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl shrink-0">
                  <Hash className="w-3.5 h-3.5 text-slate-400" />
                  <span className="text-xs text-slate-500 dark:text-slate-400">Start</span>
                  <input
                    type="number"
                    min={1}
                    max={999}
                    disabled={uploading}
                    value={startNumber}
                    onChange={(e) => setStartNumber(Math.max(1, Number(e.target.value) || 1))}
                    className="w-12 text-xs font-mono font-bold text-slate-900 dark:text-white bg-transparent text-center outline-none"
                  />
                </div>
              )}
            </div>
            {items.length > 1 && title.trim() && (
              <p className="text-[11px] text-blue-700 dark:text-blue-400 truncate">
                Will be posted as:{' '}
                {items
                  .slice(0, 4)
                  .map((_, i) => getItemTitle(i, items.length, title))
                  .join(', ')}
                {items.length > 4 ? `, ... ${getItemTitle(items.length - 1, items.length, title)}` : ''}
              </p>
            )}
          </div>

          {/* Connected Map & Location Search */}
          <LocationPickerMap
            value={locationVal}
            onChange={setLocationVal}
            defaultOpenMap
          />

          {/* Shared Timestamp */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              Date &amp; Time {items.length > 1 ? '(shared for all items)' : ''}
            </label>
            <input
              type="datetime-local"
              required
              disabled={uploading}
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              className="w-full h-11 px-3.5 text-sm font-mono bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl focus:bg-white dark:focus:bg-slate-900 outline-none"
            />
          </div>

          <textarea
            rows={2}
            disabled={uploading}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Write a caption about this campus moment (shared across selected files)..."
            className="w-full p-3.5 text-sm bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-xl resize-none focus:bg-white dark:focus:bg-slate-900 focus:border-blue-700 outline-none"
          />

          {uploading && (
            <div className="space-y-1.5 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 rounded-xl p-3">
              <p className="text-xs font-semibold text-blue-800 dark:text-blue-300 flex items-center gap-2 tabular-nums">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Uploading {currentIndex} of {items.length} ({doneCount} published)... Videos are automatically optimized for instant playback.
              </p>
            </div>
          )}

          {error && (
            <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 rounded-xl px-3.5 py-2.5">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={uploading || pendingCount === 0}
            className="w-full h-12 inline-flex items-center justify-center gap-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-xl transition-colors"
          >
            <Upload className="w-4 h-4" />
            {uploading
              ? `Uploading ${currentIndex}/${items.length}...`
              : pendingCount > 1
              ? `Post all ${pendingCount} files to UniSphere`
              : 'Post to UniSphere'}
          </button>
        </form>
      </div>
    </div>
  );
}
