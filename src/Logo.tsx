import { useId } from 'react';
import { APP_NAME } from './brand';

/**
 * Title logo: "Postcards" in chunky Fredoka with a cream outline and brown shadow, over a red postage-stamp
 * ribbon reading "from the MIDWEST". scripts/build-brand.mjs draws the same design for the store art.
 */
export function Logo({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '');
  const perforated = `perf-${id}`;
  const gold = `gold-${id}`;
  const wordId = `word-${id}`;
  const word = { x: 120, y: 56, textAnchor: 'middle' as const, fontSize: 50, fontWeight: 700, textLength: 216, lengthAdjust: 'spacingAndGlyphs' as const };
  return (
    <svg className={className} viewBox="0 0 240 124" role="img" aria-label={APP_NAME} fontFamily="Fredoka, system-ui, sans-serif">
      <defs>
        <linearGradient id={gold} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#fff3a6" />
          <stop offset=".45" stopColor="#ffd23f" />
          <stop offset="1" stopColor="#f6962d" />
        </linearGradient>
        {/* Postage-stamp perforations: small bites out of the top and bottom edges. */}
        <mask id={perforated}>
          <rect x="0" y="0" width="240" height="124" fill="#fff" />
          {Array.from({ length: 18 }, (_, i) => (
            <g key={i} fill="#000">
              <circle cx={35 + i * 10} cy="72" r="3" />
              <circle cx={35 + i * 10} cy="112" r="3" />
            </g>
          ))}
        </mask>
        {/* The word is defined once; the shadow, outline and gold layers below are <use> clones, so screen readers
            and crawlers only ever see "Postcards" one time (the SVG itself is labelled with the full app name). */}
        <text id={wordId} aria-hidden="true" {...word}>
          Postcards
        </text>
      </defs>

      <g transform="rotate(-3 120 92)" aria-hidden="true">
        <g mask={`url(#${perforated})`}>
          <rect x="28" y="72" width="184" height="40" rx="3" fill="#a72a22" transform="translate(0 4)" />
          <rect x="28" y="72" width="184" height="40" rx="3" fill="#e5483d" />
          <rect x="33" y="77" width="174" height="30" rx="2" fill="none" stroke="#fffaf0" strokeWidth="1.5" strokeDasharray="3 2" opacity=".75" />
        </g>
        <text x="120" y="100" textAnchor="middle" fill="#fffaf0" fontWeight={700} letterSpacing="0.8" aria-hidden="true">
          <tspan fontSize="12.5" fontWeight={600}>from the </tspan>
          <tspan fontSize="19.5" letterSpacing="1.1">MIDWEST</tspan>
        </text>
      </g>

      <g aria-hidden="true">
        <use href={`#${wordId}`} aria-hidden="true" fill="#7a3510" stroke="#7a3510" strokeWidth="11" strokeLinejoin="round" transform="translate(0 5)" />
        <use href={`#${wordId}`} aria-hidden="true" fill="#fffaf0" stroke="#fffaf0" strokeWidth="11" strokeLinejoin="round" />
        <use href={`#${wordId}`} aria-hidden="true" fill={`url(#${gold})`} stroke="#b65215" strokeWidth="2.5" strokeLinejoin="round" paintOrder="stroke" />
      </g>
    </svg>
  );
}
