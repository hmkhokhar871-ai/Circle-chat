import React from 'react';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'md',
  showWordmark = true,
  className = '',
}) => {
  const dimensions = size === 'sm' ? 28 : size === 'lg' ? 42 : 34;

  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
      <svg
        width={dimensions}
        height={dimensions}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="cc-logo-outer" x1="10" y1="10" x2="54" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#06B6D4" />
            <stop offset="50%" stopColor="#3B82F6" />
            <stop offset="100%" stopColor="#7C3AED" />
          </linearGradient>
          <linearGradient id="cc-logo-inner" x1="20" y1="44" x2="44" y2="20" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#7C3AED" />
            <stop offset="100%" stopColor="#22D3EE" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="16" fill="#0F1326" />
        <rect x="0.5" y="0.5" width="63" height="63" rx="15.5" stroke="rgba(148,163,184,0.18)" />
        <circle cx="32" cy="32" r="20" stroke="#1E2542" strokeWidth="2.5" />
        <path
          d="M46.1 17.9A20 20 0 1 0 46.1 46.1"
          stroke="url(#cc-logo-outer)"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <path
          d="M40.5 23.5A12 12 0 1 0 40.5 40.5"
          stroke="url(#cc-logo-inner)"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle cx="44" cy="32" r="3" fill="#22D3EE" />
      </svg>
      {showWordmark && (
        <span className="font-display font-semibold tracking-tight text-slate-50 whitespace-nowrap text-lg">
          CIRCLE CHAT
        </span>
      )}
    </span>
  );
};
