import React, { useState } from 'react';
import { avatarColorClass, initialsOf, safeImageUrl } from '../types/models';

interface UserAvatarProps {
  uid: string;
  name: string;
  photoURL?: string;
  className?: string;
  textClassName?: string;
}

export function UserAvatar({
  uid,
  name,
  photoURL,
  className = 'w-10 h-10',
  textClassName = 'text-xs',
}: UserAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const src = safeImageUrl(photoURL || '');

  if (src && !imgFailed) {
    return (
      <img
        src={src}
        alt={name}
        onError={() => setImgFailed(true)}
        className={`${className} rounded-full object-cover shrink-0 bg-slate-200 dark:bg-slate-700`}
      />
    );
  }

  return (
    <div
      className={`${className} rounded-full ${avatarColorClass(
        uid || name
      )} text-white ${textClassName} font-bold flex items-center justify-center shrink-0`}
    >
      {initialsOf(name)}
    </div>
  );
}
