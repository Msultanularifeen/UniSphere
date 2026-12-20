import React, { useEffect, useState } from 'react';
import { Play, Plus } from 'lucide-react';
import { safeImageUrl, type MemoryPost, type UserProfile } from '../types/models';
import { UserAvatar } from './UserAvatar';

interface StoriesStripProps {
  currentUser: UserProfile;
  memories: MemoryPost[];
  onAddClick: () => void;
  onOpenMemory: (memory: MemoryPost) => void;
}

export function StoriesStrip({
  currentUser,
  memories,
  onAddClick,
  onOpenMemory,
}: StoriesStripProps) {
  const highlights = memories.slice(0, 12);
  const [avatarError, setAvatarError] = useState(false);

  useEffect(() => {
    setAvatarError(false);
  }, [currentUser.photoURL]);

  return (
    <div className="bg-white dark:bg-slate-900 sm:rounded-2xl border-y sm:border border-slate-200 dark:border-slate-800 px-3 py-3 sm:p-4 transition-colors">
      <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-0.5">
        {/* Create Story Card */}
        <button
          type="button"
          onClick={onAddClick}
          className="relative w-[96px] h-[142px] sm:w-[110px] sm:h-[164px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 shrink-0 flex flex-col justify-end group text-center"
        >
          <div className="relative flex-1 min-h-0 w-full bg-gradient-to-br from-blue-600 to-cyan-700 flex items-center justify-center overflow-hidden">
            {currentUser.photoURL && !avatarError ? (
              <img
                src={safeImageUrl(currentUser.photoURL)}
                alt={currentUser.name}
                referrerPolicy="no-referrer"
                onError={() => setAvatarError(true)}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
            ) : (
              <UserAvatar
                uid={currentUser.uid}
                name={currentUser.name}
                className="w-12 h-12 ring-2 ring-white/40"
                textClassName="text-base"
              />
            )}
          </div>
          <div className="relative bg-white dark:bg-slate-900 pt-5 pb-2.5 px-1">
            <span className="absolute -top-4 left-1/2 -translate-x-1/2 w-8 h-8 rounded-full bg-blue-700 text-white border-2 border-white dark:border-slate-900 flex items-center justify-center group-hover:scale-105 transition-transform">
              <Plus className="w-4 h-4" />
            </span>
            <p className="text-[11px] font-semibold text-slate-900 dark:text-slate-100 truncate">
              Share Post
            </p>
          </div>
        </button>

        {/* Recent Highlight Cards */}
        {highlights.map((m) => {
          const src = safeImageUrl(m.mediaUrl);
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => onOpenMemory(m)}
              className="relative w-[96px] h-[142px] sm:w-[110px] sm:h-[164px] rounded-xl overflow-hidden bg-slate-900 shrink-0 text-left group"
            >
              {m.mediaType === 'video' ? (
                <video
                  src={src}
                  muted
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-cover opacity-90 group-hover:scale-105 transition-transform duration-300"
                />
              ) : (
                <img
                  src={src}
                  alt={m.title}
                  referrerPolicy="no-referrer"
                  loading="lazy"
                  className="w-full h-full object-cover opacity-90 group-hover:scale-105 transition-transform duration-300"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-black/30" />

              <div
                className={`absolute top-2 left-2 rounded-full border-2 ${
                  m.isSameBatch ? 'border-blue-400' : 'border-white'
                }`}
              >
                <UserAvatar
                  uid={m.ownerUid}
                  name={m.ownerName}
                  photoURL={m.ownerPhotoURL}
                  className="w-7 h-7"
                  textClassName="text-[10px]"
                />
              </div>

              {m.mediaType === 'video' && (
                <span className="absolute top-2.5 right-2.5 text-white drop-shadow">
                  <Play className="w-3.5 h-3.5 fill-white" />
                </span>
              )}

              <div className="absolute bottom-2 left-2 right-2 text-white">
                <p className="text-[11px] font-semibold leading-tight line-clamp-2">{m.title}</p>
                <p className="text-[10px] text-white/80 truncate mt-0.5">
                  {m.ownerName.split(' ')[0]}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
