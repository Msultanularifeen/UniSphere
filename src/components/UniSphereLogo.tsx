import React from 'react';

interface UniSphereLogoProps {
  size?: number;
  animated?: boolean;
  showWordmark?: boolean;
  className?: string;
  wordmarkClassName?: string;
}

export function UniSphereLogo({
  size = 36,
  animated = false,
  showWordmark = false,
  className = '',
  wordmarkClassName = 'text-slate-900 dark:text-white',
}: UniSphereLogoProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={animated ? 'animate-logo-orbit' : ''}
        aria-hidden="true"
      >
        <rect width="48" height="48" rx="14" fill="url(#unisphereGrad)" />
        <ellipse
          cx="24"
          cy="24"
          rx="15"
          ry="7.5"
          transform="rotate(-28 24 24)"
          stroke="white"
          strokeOpacity="0.88"
          strokeWidth="2.4"
        />
        <circle cx="24" cy="24" r="7.5" fill="white" fillOpacity="0.96" />
        <circle cx="35.5" cy="17.5" r="3" fill="#34D399" />
        <defs>
          <linearGradient id="unisphereGrad" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
            <stop stopColor="#1D4ED8" />
            <stop offset="1" stopColor="#0284C7" />
          </linearGradient>
        </defs>
      </svg>
      {showWordmark && (
        <span className={`text-lg font-bold tracking-tight whitespace-nowrap ${wordmarkClassName}`}>
          UniSphere
        </span>
      )}
    </span>
  );
}
