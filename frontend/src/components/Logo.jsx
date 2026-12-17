// =============================================================
// FILE: frontend/src/components/Logo.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The Rotavo Motors brand mark and wordmark, drawn in code so it
//   stays sharp at every size and needs no image file.
//
//   The mark is an "R" built from road geometry: a straight stem,
//   a curved bowl (the track) and one vermilion leg (the motion).
//
//   Props
//     tone      "light" (default, for ivory/white backgrounds) or
//               "dark" (for graphite backgrounds: header, footer).
//     wordmark  show the ROTAVO MOTORS text next to the mark.
//     compactOnPhone  hide the text below 640px wide (the signed-in header
//               has too many buttons to fit it on a small phone).
//     className extra classes for the wrapper.
//
//   The brand name must always read "Rotavo Motors".
// =============================================================

export function LogoMark({ size = 36, tone = 'light', title = 'Rotavo Motors' }) {
  const plate = tone === 'dark' ? '#F6F5F2' : '#15191F';
  const ink = tone === 'dark' ? '#15191F' : '#F6F5F2';
  const accent = tone === 'dark' ? '#C93826' : '#E24A35';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      role="img"
      aria-label={title}
      className="shrink-0"
    >
      <rect width="32" height="32" rx="7" fill={plate} />
      <path d="M11 6.5v19" stroke={ink} strokeWidth="3.6" fill="none" />
      <path
        d="M11 8.3h7.2a4.6 4.6 0 0 1 0 9.2H11"
        stroke={ink}
        strokeWidth="3.6"
        strokeLinejoin="round"
        fill="none"
      />
      <path d="M16.2 17.5 22.6 25.7" stroke={accent} strokeWidth="3.6" fill="none" />
    </svg>
  );
}

export default function Logo({ tone = 'light', wordmark = true, compactOnPhone = false, className = '' }) {
  const textColor = tone === 'dark' ? 'text-white' : 'text-graphite-900';

  return (
    <span className={`inline-flex items-center gap-3 ${className}`}>
      <LogoMark tone={tone} />
      {wordmark && (
        <span className={`leading-none ${compactOnPhone ? 'hidden sm:block' : ''}`}>
          <span
            className={`block font-display text-[1.15rem] font-extrabold tracking-[0.18em] ${textColor}`}
          >
            ROTAVO
          </span>
          <span className="block mt-1 text-[0.6rem] font-semibold tracking-[0.42em] text-champagne">
            MOTORS
          </span>
        </span>
      )}
    </span>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/Logo.jsx
// PROJECT: Rotavo Motors
// =============================================================