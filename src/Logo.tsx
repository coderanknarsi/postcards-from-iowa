import { useId } from 'react';
import { APP_NAME } from './brand';

/**
 * Title logo: "Postcards" in chunky Fredoka with a cream outline and brown shadow, over a red postage-stamp
 * ribbon reading "from the MIDWEST". scripts/build-brand.mjs draws the same design for the store art.
 */
export function Logo({ className, decorative = false }: { className?: string; decorative?: boolean }) {
  const id = useId().replace(/:/g, '');
  const perforated = `perf-${id}`;
  const gold = `gold-${id}`;
  const outlineFilter = `outline-${id}`;
  const word = {
    x: 120,
    y: 56,
    textAnchor: 'middle' as const,
    fontSize: 50,
    fontWeight: 700,
    textLength: 216,
    lengthAdjust: 'spacingAndGlyphs' as const,
  };
  return (
    <svg
      className={className}
      viewBox="0 0 240 124"
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : APP_NAME}
      aria-hidden={decorative ? 'true' : undefined}
      focusable="false"
      fontFamily="Fredoka, system-ui, sans-serif"
    >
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
        {/* Single-text cream outline + brown offset shadow filter so "Postcards" only exists once in DOM & SVG. */}
        <filter
          id={outlineFilter}
          filterUnits="userSpaceOnUse"
          primitiveUnits="userSpaceOnUse"
          x="0"
          y="0"
          width="240"
          height="124"
          colorInterpolationFilters="sRGB"
        >
          <feMorphology in="SourceAlpha" operator="dilate" radius="2.4" result="expanded" />
          <feGaussianBlur in="expanded" stdDeviation="1.5" result="roundedBlur" />
          <feColorMatrix
            in="roundedBlur"
            type="matrix"
            values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -4.6"
            result="halo"
          />
          <feOffset in="halo" dx="0" dy="5" result="shadowMask" />
          <feFlood floodColor="#7a3510" result="shadowColor" />
          <feComposite in="shadowColor" in2="shadowMask" operator="in" result="brownShadow" />
          <feFlood floodColor="#fffaf0" result="creamColor" />
          <feComposite in="creamColor" in2="halo" operator="in" result="creamOutline" />
          <feMerge>
            <feMergeNode in="brownShadow" />
            <feMergeNode in="creamOutline" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      <g filter={`url(#${outlineFilter})`} aria-hidden="true">
        <text
          {...word}
          aria-hidden="true"
          fill={`url(#${gold})`}
          stroke="#b65215"
          strokeWidth="2.5"
          strokeLinejoin="round"
          paintOrder="stroke"
        >
          Postcards
        </text>
      </g>
      {' '}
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
    </svg>
  );
}
