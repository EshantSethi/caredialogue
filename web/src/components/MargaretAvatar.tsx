/**
 * Original illustration of Margaret (fictional). Deliberately calm and
 * dignified: no exaggerated wrinkles, frailty or confusion cues.
 */
export function MargaretAvatar({ size = 160, speaking = false, className = "" }: { size?: number; speaking?: boolean; className?: string }) {
  return (
    <div className={`relative inline-flex shrink-0 ${className}`} style={{ width: size, height: size }}>
      {speaking && (
        <>
          <span className="absolute inset-0 animate-breathe rounded-full bg-teal-200" aria-hidden="true" />
          <span className="absolute -inset-1 rounded-full border-2 border-teal-500/60" aria-hidden="true" />
        </>
      )}
      <svg viewBox="0 0 160 160" width={size} height={size} className="relative" role="img" aria-label="Illustration of Margaret, a fictional resident">
        <defs>
          <clipPath id="avatar-clip">
            <circle cx="80" cy="80" r="80" />
          </clipPath>
        </defs>
        <g clipPath="url(#avatar-clip)">
          <rect width="160" height="160" fill="#dcebe7" />
          <circle cx="128" cy="34" r="30" fill="#e8f1ee" />
          {/* cardigan and blouse */}
          <path d="M20 160c4-34 28-48 60-48s56 14 60 48z" fill="#5d7d96" />
          <path d="M62 114c4 10 10 18 18 22 8-4 14-12 18-22-5-2-11-3-18-3s-13 1-18 3z" fill="#f6f1e9" />
          <path d="M80 136v24" stroke="#4d6a80" strokeWidth="1.5" />
          <circle cx="80" cy="144" r="1.6" fill="#e9e2d6" />
          <circle cx="80" cy="152" r="1.6" fill="#e9e2d6" />
          {/* neck, ears, face */}
          <rect x="70" y="92" width="20" height="24" rx="9" fill="#dfb394" />
          <ellipse cx="55.5" cy="79" rx="5" ry="7" fill="#dfb394" />
          <ellipse cx="104.5" cy="79" rx="5" ry="7" fill="#dfb394" />
          <ellipse cx="80" cy="75" rx="25" ry="29" fill="#edc8aa" />
          {/* hair: soft silver curls */}
          <circle cx="56" cy="64" r="10" fill="#e9e5df" />
          <circle cx="104" cy="64" r="10" fill="#e9e5df" />
          <path d="M53 70c-6-20 6-34 20-32 4-8 20-8 26 0 14 0 20 14 12 32-2-10-10-18-22-18-8-4-22-2-28 6-4 4-6 8-8 12z" fill="#e9e5df" />
          <path d="M62 52c6-6 16-8 26-5" stroke="#d6d0c7" strokeWidth="2" fill="none" strokeLinecap="round" />
          {/* eyebrows */}
          <path d="M64 66q6-3 11 0M85 66q5-3 11 0" stroke="#bfb6aa" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          {/* glasses */}
          <circle cx="70" cy="77" r="8.5" fill="none" stroke="#6b5a4e" strokeWidth="1.6" />
          <circle cx="90" cy="77" r="8.5" fill="none" stroke="#6b5a4e" strokeWidth="1.6" />
          <path d="M78.5 76.5q1.5-1.5 3 0M61.5 76l-6-2M98.5 76l6-2" stroke="#6b5a4e" strokeWidth="1.6" fill="none" strokeLinecap="round" />
          {/* eyes, cheeks, mouth */}
          <path d="M66.5 78q3.5 2.5 7 0M86.5 78q3.5 2.5 7 0" stroke="#3b302a" strokeWidth="1.7" fill="none" strokeLinecap="round" />
          <circle cx="63" cy="88" r="4.5" fill="#e39f8f" opacity="0.35" />
          <circle cx="97" cy="88" r="4.5" fill="#e39f8f" opacity="0.35" />
          <path d="M80 82q-1.5 4 0 5" stroke="#cf9c7e" strokeWidth="1.4" fill="none" strokeLinecap="round" />
          <path d="M73 92q7 4.5 14 0" stroke="#a5644f" strokeWidth="1.9" fill="none" strokeLinecap="round" />
          {/* pearl earrings */}
          <circle cx="55" cy="87.5" r="2.2" fill="#fbf8f2" stroke="#d9d2c6" strokeWidth="0.6" />
          <circle cx="105" cy="87.5" r="2.2" fill="#fbf8f2" stroke="#d9d2c6" strokeWidth="0.6" />
        </g>
      </svg>
    </div>
  );
}
