import React from 'react';

interface Talk3dLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  className?: string;
}

/**
 * Official TALK3D Brand Identity — UNMODIFIED.
 * Exact dark navy rounded-square icon (#111827), two white eyes, red smiling mouth (#FF4D3D),
 * and original wordmark typography. Never add gradients, effects, or alter proportions.
 */
export const Talk3dLogo: React.FC<Talk3dLogoProps> = ({
  size = 'md',
  showWordmark = true,
  className = '',
}) => {
  const iconPx = size === 'sm' ? 24 : size === 'lg' ? 32 : 26;
  const wordClass =
    size === 'sm'
      ? 'text-base'
      : size === 'lg'
        ? 'text-xl'
        : 'text-base sm:text-lg';

  return (
    <span className={`inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 ${className}`}>
      <svg
        width={iconPx}
        height={iconPx}
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="32" height="32" rx="9" fill="#111827" />
        <circle cx="12" cy="13" r="2.2" fill="#FFFFFF" />
        <circle cx="20" cy="13" r="2.2" fill="#FFFFFF" />
        <path
          d="M10.5 19.5C11.8 22.3 14 23.5 16 23.5C18 23.5 20.2 22.3 21.5 19.5"
          stroke="#FF4D3D"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
      </svg>
      {showWordmark && (
        <span
          className={`font-display ${wordClass} font-extrabold tracking-tight text-slate-900 dark:text-white`}
        >
          TALK3D
        </span>
      )}
    </span>
  );
};
