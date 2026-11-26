import React from 'react';

interface PaperKnifeLogoProps {
  className?: string;
  muted?: boolean;
}

export default function PaperKnifeLogo({ className = 'w-6 h-6', muted = false }: PaperKnifeLogoProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Top coral-rose wing */}
      <path
        d="M5 6.5L28 16L12.5 16L5 6.5Z"
        fill={muted ? '#CBD5E1' : '#F43F5E'}
      />
      {/* Bottom crisp dark wing */}
      <path
        d="M5 25.5L28 16L12.5 16L5 25.5Z"
        fill={muted ? '#94A3B8' : '#0F172A'}
        className={muted ? '' : 'dark:fill-slate-200'}
      />
    </svg>
  );
}
