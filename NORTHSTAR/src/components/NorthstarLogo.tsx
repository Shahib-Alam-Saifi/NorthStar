interface NorthstarLogoProps {
  size?: number;
  className?: string;
}

export function NorthstarLogo({ size = 28, className = "" }: NorthstarLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="northstar-grad" x1="4" y1="4" x2="28" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#22D3EE" />
          <stop offset="100%" stopColor="#3B82F6" />
        </linearGradient>
      </defs>
      {/* Subtle outer compass ring */}
      <circle
        cx="16"
        cy="16"
        r="13.5"
        stroke="#3B82F6"
        strokeOpacity="0.32"
        strokeWidth="1.25"
      />
      {/* Cardinal precision ticks */}
      <line x1="16" y1="1.5" x2="16" y2="4" stroke="#22D3EE" strokeWidth="1.25" strokeLinecap="round" />
      <line x1="16" y1="28" x2="16" y2="30.5" stroke="#3B82F6" strokeOpacity="0.6" strokeWidth="1.25" strokeLinecap="round" />
      <line x1="1.5" y1="16" x2="4" y2="16" stroke="#3B82F6" strokeOpacity="0.6" strokeWidth="1.25" strokeLinecap="round" />
      <line x1="28" y1="16" x2="30.5" y2="16" stroke="#3B82F6" strokeOpacity="0.6" strokeWidth="1.25" strokeLinecap="round" />

      {/* Four-point North Star compass */}
      <path
        d="M16 4.2L18.85 13.15L27.8 16L18.85 18.85L16 27.8L13.15 18.85L4.2 16L13.15 13.15L16 4.2Z"
        fill="url(#northstar-grad)"
      />
      {/* Directional facet highlight */}
      <path
        d="M16 4.2L18.85 13.15L16 16V4.2Z"
        fill="#67E8F9"
        fillOpacity="0.65"
      />
      <circle cx="16" cy="16" r="1.6" fill="#080D18" />
    </svg>
  );
}
