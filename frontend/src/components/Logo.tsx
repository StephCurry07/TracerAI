export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      className={className}
      role="img"
      aria-label="TracerAI logo"
    >
      <defs>
        <linearGradient id="tracer-logo-gradient" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#4F46E5" />
          <stop offset="52%" stopColor="#7C3AED" />
          <stop offset="100%" stopColor="#0EA5E9" />
        </linearGradient>
      </defs>
      <rect
        x="1"
        y="1"
        width="38"
        height="38"
        rx="12"
        fill="url(#tracer-logo-gradient)"
      />
      <rect
        x="1.5"
        y="1.5"
        width="37"
        height="37"
        rx="11.5"
        fill="none"
        stroke="rgba(255,255,255,0.4)"
      />
      <path
        d="M11 27 C 15 27, 17 13, 25 13"
        fill="none"
        stroke="white"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M11 27 C 17 27, 21 27, 29 27"
        fill="none"
        stroke="white"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeDasharray="1.5 4"
        opacity="0.8"
      />
      <circle cx="11" cy="27" r="3" fill="white" />
      <circle cx="25" cy="13" r="3" fill="white" />
      <circle cx="29" cy="27" r="2.2" fill="white" opacity="0.85" />
    </svg>
  )
}
