import { useId, useState } from 'react';

export interface ArtData {
  rows: string[];
  legend: Record<string, string>;
}

/** Glossy golden ear of Iowa Sweet Corn matching `src/diesel.tsx` without pulling game/Supabase runtime. */
export function SweetCornBadge({ count = 5, size = 28 }: { count?: number | string; size?: number }) {
  const uid = useId().replace(/:/g, '');
  const cobId = `site-corn-cob-${uid}`;
  const huskLId = `site-corn-hl-${uid}`;
  const huskRId = `site-corn-hr-${uid}`;

  return (
    <svg width={size} height={(size * 36) / 32} viewBox="0 0 32 36" aria-hidden="true">
      <defs>
        <linearGradient id={cobId} x1="0.18" y1="0.08" x2="0.88" y2="0.92">
          <stop offset="0%" stopColor="#fff282" />
          <stop offset="38%" stopColor="#ffc524" />
          <stop offset="78%" stopColor="#eb930e" />
          <stop offset="100%" stopColor="#c46b06" />
        </linearGradient>
        <linearGradient id={huskLId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#85e056" />
          <stop offset="55%" stopColor="#4bae2d" />
          <stop offset="100%" stopColor="#2d7a1d" />
        </linearGradient>
        <linearGradient id={huskRId} x1="1" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#74d647" />
          <stop offset="55%" stopColor="#3f9c25" />
          <stop offset="100%" stopColor="#256917" />
        </linearGradient>
      </defs>

      <ellipse cx="16" cy="33.8" rx="9.4" ry="2" fill="rgba(78, 42, 6, 0.22)" />
      <path
        d="M9.6 25.5 C5.4 20.5 4.8 14.5 7.4 10.6 C8.4 14.5 9.8 17.5 11.4 21 Z"
        fill="#388e22"
        stroke="#1f5414"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path
        d="M22.4 25.5 C26.6 20.5 27.2 14.5 24.6 10.6 C23.6 14.5 22.2 17.5 20.6 21 Z"
        fill="#2f7f1c"
        stroke="#1f5414"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path
        d="M16 2.2 C20.8 2.2 24.1 6.8 24.2 14.6 C24.3 22.2 21.8 29.2 16 30.2 C10.2 29.2 7.7 22.2 7.8 14.6 C7.9 6.8 11.2 2.2 16 2.2 Z"
        fill={`url(#${cobId})`}
        stroke="#5c3108"
        strokeWidth="1.65"
        strokeLinejoin="round"
      />
      <g stroke="#c8730a" strokeWidth="0.95" strokeLinecap="round" opacity="0.78" fill="none">
        <path d="M12.4 4.2 C11.4 11 11.3 19 12.1 26.2" />
        <path d="M16 3.2 V27.4" />
        <path d="M19.6 4.2 C20.6 11 20.7 19 19.9 26.2" />
        <path d="M10.1 8.4 Q16 9.8 21.9 8.4" />
        <path d="M8.9 13.0 Q16 14.5 23.1 13.0" />
        <path d="M8.6 17.6 Q16 19.1 23.4 17.6" />
        <path d="M9.1 22.1 Q16 23.4 22.9 22.1" />
      </g>
      <g fill="rgba(255, 255, 255, 0.78)">
        <ellipse cx="13.5" cy="6.1" rx="1.25" ry="1.65" transform="rotate(-14 13.5 6.1)" />
        <ellipse cx="11.2" cy="10.7" rx="1.1" ry="1.65" transform="rotate(-10 11.2 10.7)" />
        <ellipse cx="14.2" cy="10.9" rx="1.05" ry="1.5" />
      </g>
      <path
        d="M16 33.4 C10.4 32.8 5.2 28.4 3.4 20.2 C6.8 21.4 10.8 23.8 14.8 28.6 Z"
        fill={`url(#${huskLId})`}
        stroke="#1f5414"
        strokeWidth="1.45"
        strokeLinejoin="round"
      />
      <path
        d="M16 33.4 C21.6 32.8 26.8 28.4 28.6 20.2 C25.2 21.4 21.2 23.8 17.2 28.6 Z"
        fill={`url(#${huskRId})`}
        stroke="#1f5414"
        strokeWidth="1.45"
        strokeLinejoin="round"
      />
      <path
        d="M10.4 26.6 Q16 29.8 21.6 26.6 L18.2 32.8 Q16 34 13.8 32.8 Z"
        fill={`url(#${huskLId})`}
        stroke="#1f5414"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <text
        x="16"
        y="23.5"
        textAnchor="middle"
        fontSize={String(count).length > 1 ? '11.5' : '14.5'}
        fontWeight="700"
        fill="#ffffff"
        stroke="#4a2204"
        strokeWidth="3.8"
        strokeLinejoin="round"
        paintOrder="stroke"
        fontFamily="Fredoka, system-ui, sans-serif"
      >
        {count}
      </text>
    </svg>
  );
}

/** Heartland 5-cent deposit Pop Can XP icon matching `src/PopCan.tsx`. */
export function PopCanBadge({ size = 24 }: { size?: number }) {
  const height = Math.round((size * 36) / 28);
  return (
    <svg width={size} height={height} viewBox="0 0 28 36" aria-hidden="true">
      <path d="M5.5 30.5h17l-1.5 3.3c-.4.7-1.3 1.2-2.5 1.2H9.5c-1.2 0-2.1-.5-2.5-1.2z" fill="#9ba9ba" stroke="#475569" strokeWidth="1.3" />
      <rect x="4" y="6.5" width="20" height="24.5" rx="3.2" fill="#2294d6" stroke="#184e77" strokeWidth="1.5" />
      <path d="M18.5 7.2h2.3c1.3 0 2.4 1.1 2.4 2.4v18.2c0 1.3-1.1 2.4-2.4 2.4h-2.3z" fill="#1773ad" opacity="0.55" />
      <path d="M4.8 16.5c4.2-2.6 8.6 2.4 18.4-.4v6.2c-9.8 2.8-14.2-2.2-18.4.4z" fill="#fff7df" />
      <path d="M4.8 21.3c4.2-2.6 8.6 2.4 18.4-.4v2.1c-9.8 2.8-14.2-2.2-18.4.4z" fill="#ffbe3b" />
      <rect x="6.6" y="8.2" width="2.8" height="21" rx="1.4" fill="#ffffff" opacity="0.48" />
      <path d="M4.3 7.5L6.5 4h15l2.2 3.5z" fill="#d8e2ec" stroke="#475569" strokeWidth="1.3" strokeLinejoin="round" />
      <ellipse cx="14" cy="4" rx="7.6" ry="2.5" fill="#f1f5f9" stroke="#475569" strokeWidth="1.4" />
      <rect x="11.2" y="2.8" width="5.6" height="2.3" rx="1.1" fill="#94a3b8" stroke="#334155" strokeWidth="0.9" />
      <circle cx="15.3" cy="3.95" r="0.65" fill="#e2e8f0" />
    </svg>
  );
}

/** Iowa Showdown Blue Ribbon Duel Crest matching `src/HomeView.tsx`. */
export function ShowdownCrestBadge({ size = 28 }: { size?: number }) {
  const uid = useId().replace(/:/g, '');
  const goldId = `siteShowdownGold-${uid}`;
  const coreId = `siteShowdownCore-${uid}`;
  return (
    <svg viewBox="0 0 36 36" width={size} height={size} aria-hidden="true">
      <defs>
        <linearGradient id={goldId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff3b0" />
          <stop offset="50%" stopColor="#fbbf24" />
          <stop offset="100%" stopColor="#d97706" />
        </linearGradient>
        <linearGradient id={coreId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1e40af" />
          <stop offset="100%" stopColor="#0f172a" />
        </linearGradient>
      </defs>
      <g stroke="#92400e" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
        <line x1="6" y1="29" x2="29" y2="6" />
        <line x1="5.5" y1="24.5" x2="10.5" y2="29.5" />
        <line x1="30" y1="29" x2="7" y2="6" />
        <line x1="25.5" y1="29.5" x2="30.5" y2="24.5" />
      </g>
      <path
        d="M 18 5.5 L 28.5 9.5 V 18.2 C 28.5 24.4 23.9 29.2 18 31.4 C 12.1 29.2 7.5 24.4 7.5 18.2 V 9.5 Z"
        fill={`url(#${coreId})`}
        stroke={`url(#${goldId})`}
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path
        d="M 19.6 10.2 L 13.4 19.1 H 17.7 L 16.3 26.2 L 22.8 17.1 H 18.4 Z"
        fill={`url(#${goldId})`}
        stroke="#78350f"
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Interactive Midwest Raccoon, Woven Picnic Basket & Sweet Corn Meadow hero postcard. */
export function RaccoonMeadowScene({
  quip,
  onClickRaccoon,
}: {
  quip: string;
  onClickRaccoon: () => void;
}) {
  const [pulseCount, setPulseCount] = useState(0);

  const handleTap = () => {
    setPulseCount((n) => n + 1);
    onClickRaccoon();
  };

  return (
    <div className="site-hero-postcard">
      <div className="site-hero-airmail-bar" aria-hidden="true" />
      <div className="site-hero-stamp-row">
        <span className="site-postmark">
          <strong>GREETINGS FROM IOWA</strong>
          <small>CHAPTER 1 · 100 LEVELS</small>
        </span>
        <span className="site-stamp-chip">MIDWEST RACCOON EDITION</span>
      </div>

      <div className="site-meadow-stage">
        <button
          type="button"
          className="site-quip-bubble"
          onClick={handleTap}
          title="Tap for another Midwest greeting"
        >
          <span>“{quip}”</span>
          <small>Tap our raccoon for another saying</small>
        </button>

        <button
          type="button"
          className="site-meadow-art-btn"
          onClick={handleTap}
          aria-label="Midwest raccoon waving beside a woven picnic basket, golden Iowa sweet corn, and prairie wildflowers — click for another Midwest saying"
        >
          <picture key={pulseCount} className={pulseCount > 0 ? 'site-raccoon-pop' : undefined}>
            <source srcSet="/site/hero-raccoon-meadow.webp" type="image/webp" />
            <img
              className="site-meadow-img"
              src="/site/hero-raccoon-meadow.jpg"
              alt="Cheerful 3D clay Midwest raccoon wearing a blue vest and red bandana, waving beside a woven wicker picnic basket with red gingham cloth, golden Iowa sweet corn, colorful 3D puzzle cubes, and prairie wildflowers"
              width={1140}
              height={760}
            />
          </picture>
        </button>
      </div>

      <div className="site-hero-pill-strip">
        <div className="site-hero-mini-pill">
          <SweetCornBadge count={5} size={22} />
          <span>Iowa Sweet Corn</span>
        </div>
        <div className="site-hero-mini-pill">
          <PopCanBadge size={18} />
          <span>Skill-Only Pop Cans</span>
        </div>
        <div className="site-hero-mini-pill">
          <ShowdownCrestBadge size={22} />
          <span>1v1 Iowa Showdown</span>
        </div>
      </div>
    </div>
  );
}

/**
 * Authentic upright 3D clay-toy raccoon from the live game (`raccoon-carry-upright.png` + paw overlay),
 * standing on the perimeter track and hugging a glossy 3D colored cube at chest height.
 */
function UprightCarryRaccoon({
  x,
  y,
  size = 34,
  cubeColor,
  faceLeft = false,
}: {
  x: number;
  y: number;
  size?: number;
  cubeColor: string;
  faceLeft?: boolean;
}) {
  const half = size * 0.5;
  const blockPx = size * 0.25;
  const cubeCx = (faceLeft ? -1 : 1) * size * 0.164;
  const cubeCy = size * 0.078;
  const bx = cubeCx - blockPx * 0.5;
  const by = cubeCy - blockPx * 0.5;
  const br = Math.max(1.6, blockPx * 0.22);

  return (
    <g transform={`translate(${x} ${y})`}>
      {/* Compact grounded shadow beneath both striding feet */}
      <ellipse cx="0" cy={size * 0.43} rx={size * 0.31} ry={size * 0.1} fill="rgba(58, 30, 10, 0.34)" />
      {/* Upright clay-toy raccoon body sprite */}
      <g transform={faceLeft ? 'scale(-1 1)' : undefined}>
        <image href="/site/raccoon-upright.png" x={-half} y={-half} width={size} height={size} />
      </g>
      {/* Glossy 3D colored cube hugged snugly against the chest */}
      <rect
        x={bx - 0.9}
        y={by - 0.7}
        width={blockPx + 1.8}
        height={blockPx + 1.8}
        rx={br + 0.8}
        fill="rgba(34, 18, 8, 0.4)"
      />
      <rect x={bx} y={by} width={blockPx} height={blockPx} rx={br} fill={cubeColor} />
      <rect
        x={bx + 0.9}
        y={by + 0.8}
        width={Math.max(1, blockPx - 1.8)}
        height={Math.max(1, blockPx * 0.34)}
        rx={br * 0.6}
        fill="rgba(255, 255, 255, 0.45)"
      />
      <rect
        x={bx + 0.4}
        y={by + 0.4}
        width={blockPx - 0.8}
        height={blockPx - 0.8}
        rx={Math.max(1, br - 0.3)}
        fill="none"
        stroke="rgba(255, 255, 255, 0.62)"
        strokeWidth="0.7"
      />
      {/* Sculpted gripping foreground paw layered cleanly over the cube */}
      <g transform={faceLeft ? 'scale(-1 1)' : undefined}>
        <image href="/site/raccoon-upright-paw.png" x={-half} y={-half} width={size} height={size} />
      </g>
    </g>
  );
}

/**
 * Renders the authentic Picnic Basket Mosaic Board from `src/BoardRenderer.tsx`:
 * clover-verge sandstone perimeter track, plump 3D voxel mosaic cubes, real upright 3D clay-toy raccoons
 * carrying color-matched cubes, and the woven wicker picnic basket with red gingham cloth at the bottom porch.
 */
export function PicnicMosaicPreview({ art, label }: { art: ArtData; label: string }) {
  const uid = useId().replace(/:/g, '');
  const wellGradId = `siteWellGrad-${uid}`;
  const ginghamId = `siteBoardGingham-${uid}`;
  const wickerId = `siteBoardWicker-${uid}`;

  const size = art.rows.length;
  const boardOrigin = 26;
  const boardPx = 228;
  const cell = boardPx / size;

  // Pick 4 representative colors from the mosaic for decorative launch crates underneath
  const crateColors: Array<{ color: string; count: number }> = [];
  const counts = new Map<string, number>();
  for (const row of art.rows) {
    for (const ch of row) {
      const hex = art.legend[ch];
      if (!hex) continue;
      counts.set(hex, (counts.get(hex) ?? 0) + 1);
    }
  }
  [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .forEach(([color, total]) => {
      crateColors.push({ color, count: Math.min(36, Math.max(12, Math.round(total / 3))) });
    });

  return (
    <svg
      className="site-mosaic-svg"
      viewBox="0 0 280 344"
      role="img"
      aria-label={`${label} 3D mosaic puzzle board with clover perimeter track, upright clay raccoons carrying cubes, and woven picnic basket`}
    >
      <defs>
        <linearGradient id={wellGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f3e3c3" />
          <stop offset="100%" stopColor="#e6cfa6" />
        </linearGradient>
        <linearGradient id={wickerId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f2c27a" />
          <stop offset="55%" stopColor="#d39247" />
          <stop offset="100%" stopColor="#985722" />
        </linearGradient>
        <pattern id={ginghamId} width="6" height="6" patternUnits="userSpaceOnUse">
          <rect width="6" height="6" fill="#fff7ed" />
          <rect width="3" height="6" fill="rgba(220, 38, 38, 0.56)" />
          <rect width="6" height="3" fill="rgba(220, 38, 38, 0.56)" />
        </pattern>
      </defs>

      {/* Warm wood-and-cream postcard frame */}
      <rect x="6" y="10" width="268" height="274" rx="20" fill="#b4692b" />
      <rect x="6" y="6" width="268" height="272" rx="20" fill="#fffaf0" stroke="#e7cfa8" strokeWidth="2" />

      {/* Clover-grass outer shoulder + warm sandstone perimeter track */}
      <rect
        x="15"
        y="15"
        width="250"
        height="250"
        rx="14"
        fill="none"
        stroke="#7bb44a"
        strokeWidth="14"
      />
      <rect
        x="15"
        y="15"
        width="250"
        height="250"
        rx="14"
        fill="none"
        stroke="#f6e6c4"
        strokeWidth="9.5"
      />
      <rect
        x="15"
        y="15"
        width="250"
        height="250"
        rx="14"
        fill="none"
        stroke="rgba(180, 124, 52, 0.34)"
        strokeWidth="1.2"
        strokeDasharray="5 5"
      />

      {/* Cedar inner curb + warm cream tabletop mosaic well */}
      <rect x={boardOrigin - 3} y={boardOrigin - 3} width={boardPx + 6} height={boardPx + 6} rx="7" fill="#8b572a" />
      <rect x={boardOrigin} y={boardOrigin} width={boardPx} height={boardPx} rx="5" fill={`url(#${wellGradId})`} />

      {/* Plump cheek-to-cheek 3D NeeDoh/voxel cubes matching `src/BoardRenderer.tsx` */}
      {art.rows.map((row, r) =>
        [...row].map((ch, c) => {
          const hex = art.legend[ch];
          if (!hex) return null;
          const x = boardOrigin + c * cell;
          const y = boardOrigin + r * cell;
          const s = cell + 0.16;
          const rad = Math.max(1.25, cell * 0.22);
          return (
            <g key={`${r}-${c}`}>
              <rect x={x} y={y} width={s} height={s} rx={rad} fill={hex} />
              <rect
                x={x + cell * 0.12}
                y={y + cell * 0.1}
                width={cell * 0.72}
                height={cell * 0.28}
                rx={rad * 0.65}
                fill="rgba(255, 255, 255, 0.34)"
              />
              <rect
                x={x + 0.15}
                y={y + 0.15}
                width={Math.max(0.5, cell - 0.3)}
                height={Math.max(0.5, cell - 0.3)}
                rx={rad}
                fill="none"
                stroke="rgba(24, 14, 8, 0.18)"
                strokeWidth="0.45"
              />
            </g>
          );
        }),
      )}

      {/* Real upright 3D clay-toy raccoons carrying color-matched 3D cubes along the perimeter track */}
      <UprightCarryRaccoon x={16} y={142} size={34} cubeColor={crateColors[0]?.color ?? '#2f7de8'} />
      <UprightCarryRaccoon x={264} y={176} size={34} cubeColor={crateColors[1]?.color ?? '#e5483d'} faceLeft />
      <UprightCarryRaccoon x={74} y={261} size={33} cubeColor={crateColors[2]?.color ?? '#fbbf24'} />

      {/* Cozy Woven Wicker Picnic Basket centered at bottom of the board */}
      <g transform="translate(140 274)">
        <ellipse cx="2" cy="3" rx="34" ry="6" fill="rgba(69, 26, 3, 0.28)" />
        {/* Pasture grass tufts */}
        <path
          d="M-24 2 Q-28 -5 -32 -7 M-21 2 Q-23 -6 -25 -9 M21 2 Q23 -6 25 -9 M24 2 Q28 -5 32 -7"
          stroke="#4d9b2a"
          strokeWidth="2.1"
          strokeLinecap="round"
          fill="none"
        />
        {/* Open shadowy basket interior */}
        <ellipse cx="0" cy="-26" rx="25" ry="6.8" fill="#2c1608" stroke="#7a431b" strokeWidth="2.2" />
        {/* Arched wicker handle */}
        <path
          d="M-19 -26 C-19 -42 19 -42 19 -26"
          fill="none"
          stroke="#5c3415"
          strokeWidth="4.6"
          strokeLinecap="round"
        />
        <path
          d="M-19 -26 C-19 -42 19 -42 19 -26"
          fill="none"
          stroke="#d99a52"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        {/* Billowing red-and-white gingham cloth along rim */}
        <path
          d="M-23 -26 Q-15 -34 -7 -31 Q0 -35 8 -31 Q16 -34 23 -26 Q11 -29 0 -29.5 Q-11 -29 -23 -26 Z"
          fill={`url(#${ginghamId})`}
          stroke="#7f1d1d"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        {/* Tapered woven wicker body */}
        <path
          d="M-26 -25 Q0 -18 26 -25 L22 -3 Q21.5 1 18 1 H-18 Q-21.5 1 -22 -3 Z"
          fill={`url(#${wickerId})`}
          stroke="#5c3415"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        {/* Interlaced weave lines */}
        <g stroke="#7a431b" strokeWidth="1.15" opacity="0.52" strokeLinecap="round">
          <line x1="-22" y1="-17" x2="22" y2="-17" />
          <line x1="-21" y1="-10.5" x2="21" y2="-10.5" />
          <line x1="-20" y1="-4.5" x2="20" y2="-4.5" />
          <line x1="-13" y1="-22" x2="-12" y2="0" />
          <line x1="0" y1="-21" x2="0" y2="0" />
          <line x1="13" y1="-22" x2="12" y2="0" />
        </g>
        {/* Front rolled rim */}
        <path
          d="M-25.5 -25 Q0 -18.2 25.5 -25"
          fill="none"
          stroke="#7a431b"
          strokeWidth="4.8"
          strokeLinecap="round"
        />
        <path
          d="M-25.5 -25 Q0 -18.2 25.5 -25"
          fill="none"
          stroke="#e3a85c"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        {/* Gingham flap corner hanging over front-left */}
        <path
          d="M-20 -22 Q-12.5 -18.5 -5.5 -19.5 L-12 -10 Z"
          fill={`url(#${ginghamId})`}
          stroke="#7f1d1d"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
        {/* Leather straps with brass buckles */}
        <rect x="6" y="-20" width="3.8" height="10.5" rx="1.2" fill="#7c2d12" stroke="#431407" strokeWidth="0.9" />
        <rect x="6.5" y="-14" width="2.8" height="2.4" rx="0.6" fill="#fbbf24" stroke="#78350f" strokeWidth="0.6" />
        <rect x="14.2" y="-21" width="3.8" height="10.5" rx="1.2" fill="#7c2d12" stroke="#431407" strokeWidth="0.9" />
        <rect x="14.7" y="-15" width="2.8" height="2.4" rx="0.6" fill="#fbbf24" stroke="#78350f" strokeWidth="0.6" />
      </g>

      {/* Numbered color-matched launch crates below the picnic basket */}
      <g transform="translate(26 294)">
        {crateColors.map((crate, idx) => (
          <g key={idx} transform={`translate(${idx * 59} 0)`}>
            <rect x="0" y="4" width="50" height="42" rx="11" fill="rgba(78, 42, 10, 0.25)" />
            <rect x="0" y="0" width="50" height="42" rx="11" fill={crate.color} stroke="#fffaf0" strokeWidth="2.2" />
            <text
              x="25"
              y="27"
              textAnchor="middle"
              fontSize="16"
              fontWeight="700"
              fill="#ffffff"
              stroke="#2a1608"
              strokeWidth="3.2"
              paintOrder="stroke"
              fontFamily="Fredoka, system-ui, sans-serif"
            >
              {crate.count}
            </text>
          </g>
        ))}
      </g>
    </svg>
  );
}
