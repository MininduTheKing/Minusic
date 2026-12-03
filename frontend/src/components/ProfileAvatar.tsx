import { useState } from 'react';

interface ProfileAvatarProps {
  name: string;
  avatarUrl?: string;
  size?: 'sm' | 'md';
}

export function ProfileAvatar({ name, avatarUrl, size = 'md' }: ProfileAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const initial = (name.trim().slice(0, 1) || 'M').toUpperCase();
  const dims = size === 'sm' ? 'h-6 w-6 text-[13px]' : 'h-8 w-8 text-[16px]';
  const showImage = Boolean(avatarUrl && !imgFailed);

  return (
    <span
      className={`animate-avatar-breathe relative inline-flex shrink-0 items-center justify-center rounded-full border border-[#8FB59E]/45 overflow-hidden select-none ${dims}`}
      style={
        showImage
          ? undefined
          : {
              background: 'linear-gradient(135deg, #2F4A3C 0%, #3E5F66 100%)',
            }
      }
      title={name}
    >
      {showImage ? (
        <img
          src={avatarUrl}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <>
          {/* Subtle organic leaf-vein curve in background */}
          <svg
            viewBox="0 0 32 32"
            className="pointer-events-none absolute inset-0 h-full w-full opacity-25"
            aria-hidden="true"
          >
            <path
              d="M6 26 C12 16, 18 10, 26 6 C22 14, 16 20, 6 26 Z"
              fill="#8FB59E"
            />
          </svg>

          {/* Newsreader serif initial */}
          <span
            className="relative z-10 font-semibold leading-none text-[#E6EDE3] tracking-[-0.02em]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {initial}
          </span>
        </>
      )}
    </span>
  );
}
