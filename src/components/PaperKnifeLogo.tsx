import React from 'react';

interface PaperKnifeLogoProps {
  className?: string;
  muted?: boolean;
}

export default function PaperKnifeLogo({ className = 'w-6 h-6', muted = false }: PaperKnifeLogoProps) {
  return (
    <img
      src="/pocketforge-logo.png"
      alt="PocketForge"
      draggable={false}
      className={`object-cover select-none shrink-0 rounded-[22%] ${muted ? 'grayscale opacity-75' : ''} ${className}`}
    />
  );
}
