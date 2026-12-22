interface NexoraLogoProps {
  variant?: 'light' | 'dark';
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
}

export function NexoraLogo({
  variant = 'light',
  size = 'md',
  showWordmark = true,
}: NexoraLogoProps) {
  const iconSize = size === 'sm' ? 28 : size === 'lg' ? 42 : 34;
  const ringMain = variant === 'dark' ? '#D9A85B' : '#142C2B';
  const ringSecond = variant === 'dark' ? '#79C4AE' : '#287C68';
  const ringThird = variant === 'dark' ? 'rgba(227, 234, 227, 0.35)' : 'rgba(20, 44, 43, 0.22)';
  const coreFill = variant === 'dark' ? '#F4F1E8' : '#142C2B';
  const goldAccent = '#D9A85B';
  const textColor = variant === 'dark' ? 'text-[#F4F1E8]' : 'text-[#142C2B] dark:text-[#F4F1E8]';

  return (
    <div className="inline-flex items-center gap-2.5 shrink-0 select-none">
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 44 44"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* Subtle outer halo ring */}
        <circle cx="22" cy="22" r="18.5" stroke={ringThird} strokeWidth="1" strokeDasharray="2 3" />
        {/* Primary tilted orbital path */}
        <ellipse
          cx="22"
          cy="22"
          rx="16.5"
          ry="7.8"
          transform="rotate(-34 22 22)"
          stroke={ringMain}
          strokeWidth="1.65"
        />
        {/* Intersecting emerald learning orbit */}
        <ellipse
          cx="22"
          cy="22"
          rx="16.5"
          ry="7.8"
          transform="rotate(34 22 22)"
          stroke={ringSecond}
          strokeWidth="1.65"
        />
        {/* Botanical center diamond node */}
        <path
          d="M22 16.5L26.2 22L22 27.5L17.8 22L22 16.5Z"
          fill={ringSecond}
          fillOpacity="0.25"
          stroke={ringSecond}
          strokeWidth="1.2"
        />
        <circle cx="22" cy="22" r="2.6" fill={coreFill} />
        {/* Orbital satellite nodes */}
        <circle cx="34.2" cy="13.8" r="2.3" fill={goldAccent} />
        <circle cx="9.8" cy="30.2" r="2.1" fill={ringSecond} />
      </svg>
      {showWordmark && (
        <span
          className={`font-display font-extrabold tracking-[0.06em] whitespace-nowrap shrink-0 ${
            size === 'lg' ? 'text-[22px]' : size === 'sm' ? 'text-[15px]' : 'text-[18px]'
          } ${textColor}`}
        >
          NEXORA
        </span>
      )}
    </div>
  );
}
