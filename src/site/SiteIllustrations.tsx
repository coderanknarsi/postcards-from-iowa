import type { CSSProperties } from 'react';

export interface ArtData {
  rows: string[];
  legend: Record<string, string>;
}

/** Cozy amber Prairie Honey Jar icon matching `src/diesel.tsx` without pulling game/Supabase runtime. */
export function HoneyJarBadge({ count = 5, size = 28 }: { count?: number | string; size?: number }) {
  return (
    <svg width={size} height={(size * 36) / 32} viewBox="0 0 32 36" aria-hidden="true">
      <ellipse cx="16" cy="33.4" rx="10.2" ry="2.1" fill="rgba(78, 42, 6, 0.2)" />
      <path
        d="M8.5 11.5 H23.5 C26.2 13.4 27.2 16.5 27.2 21.5 V28.4 C27.2 31.6 24.8 33.5 21.4 33.5 H10.6 C7.2 33.5 4.8 31.6 4.8 28.4 V21.5 C4.8 16.5 5.8 13.4 8.5 11.5 Z"
        fill="#ffd84d"
        stroke="#6e3f06"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M6.1 16.2 Q11 17.5 16 16.3 T25.9 16.2 V28.1 C25.9 30.6 24.0 32.1 21.2 32.1 H10.8 C8.0 32.1 6.1 30.6 6.1 28.1 Z"
        fill="#ec9b12"
      />
      <path d="M6.2 16.2 Q11 14.9 16 16.2 T25.8 16.2" fill="none" stroke="#ffe98a" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M8.4 14.6 C7.5 17.2 7.4 23.5 7.7 28.6" fill="none" stroke="rgba(255, 255, 255, 0.7)" strokeWidth="2" strokeLinecap="round" />
      <path
        d="M6.2 6.8 C6.2 3.8 9.8 2.2 16 2.2 C22.2 2.2 25.8 3.8 25.8 6.8 L27.2 10.6 C25.2 12.1 23.2 10.6 21.4 11.8 C19.6 12.9 17.8 11.0 16 12.0 C14.2 11.0 12.4 12.9 10.6 11.8 C8.8 10.6 6.8 12.1 4.8 10.6 Z"
        fill="#fff3d1"
        stroke="#6e3f06"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <rect x="7.4" y="8.4" width="17.2" height="2.4" rx="1.2" fill="#b86b1b" stroke="#6e3f06" strokeWidth="1.1" />
      <circle cx="16" cy="9.6" r="1.35" fill="#e09132" stroke="#6e3f06" strokeWidth="0.9" />
      <text
        x="16"
        y="26.6"
        textAnchor="middle"
        fontSize="14"
        fontWeight="700"
        fill="#fff"
        stroke="#6e3f06"
        strokeWidth="3"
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
  return (
    <svg viewBox="0 0 36 36" width={size} height={size} aria-hidden="true">
      <defs>
        <linearGradient id="siteShowdownGold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff3b0" />
          <stop offset="50%" stopColor="#fbbf24" />
          <stop offset="100%" stopColor="#d97706" />
        </linearGradient>
        <linearGradient id="siteShowdownCore" x1="0" y1="0" x2="0" y2="1">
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
        fill="url(#siteShowdownCore)"
        stroke="url(#siteShowdownGold)"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path
        d="M 19.6 10.2 L 13.4 19.1 H 17.7 L 16.3 26.2 L 22.8 17.1 H 18.4 Z"
        fill="url(#siteShowdownGold)"
        stroke="#78350f"
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Animated Sunny the Prairie Honeybee & Painted Wooden Beehive Meadow hero artwork. */
export function SunnyMeadowScene({
  quip,
  onClickBee,
}: {
  quip: string;
  onClickBee: () => void;
}) {
  return (
    <div className="site-hero-postcard">
      <div className="site-hero-airmail-bar" aria-hidden="true" />
      <div className="site-hero-stamp-row">
        <span className="site-postmark">
          <strong>GREETINGS FROM IOWA</strong>
          <small>CHAPTER 1 · 100 LEVELS</small>
        </span>
        <span className="site-stamp-chip">PRAIRIE HONEYBEE EDITION</span>
      </div>

      <div className="site-meadow-stage">
        <button
          type="button"
          className="site-quip-bubble"
          onClick={onClickBee}
          title="Tap Sunny for another Midwest greeting"
        >
          <span>“{quip}”</span>
          <small>Tap Sunny</small>
        </button>

        <svg
          className="site-meadow-svg"
          viewBox="0 0 380 240"
          role="img"
          aria-label="Sunny the prairie honeybee hovering between a painted wooden beehive, honey jar, and blooming Iowa wildflowers"
        >
          <defs>
            <linearGradient id="siteMeadowSky" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#6fb8ff" />
              <stop offset="58%" stopColor="#bfe3ff" />
              <stop offset="100%" stopColor="#ffe7b8" />
            </linearGradient>
            <linearGradient id="siteMeadowField" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#8fd14f" />
              <stop offset="100%" stopColor="#4fa83a" />
            </linearGradient>
          </defs>

          <rect width="380" height="240" rx="16" fill="url(#siteMeadowSky)" />
          <circle cx="318" cy="52" r="28" fill="#fff3b0" opacity="0.92" />
          <g fill="#ffffff" opacity="0.94">
            <ellipse cx="78" cy="48" rx="34" ry="12" />
            <ellipse cx="104" cy="40" rx="22" ry="14" />
            <ellipse cx="222" cy="72" rx="28" ry="10" />
            <ellipse cx="242" cy="65" rx="18" ry="11" />
          </g>

          {/* Rolling prairie hills */}
          <path d="M0 154 Q98 122 204 148 T380 138 V240 H0 Z" fill="#7cbf5a" />
          <path d="M0 176 Q130 148 250 172 T380 166 V240 H0 Z" fill="url(#siteMeadowField)" />

          {/* Ground shadows */}
          <ellipse cx="72" cy="214" rx="42" ry="7" fill="rgba(52, 28, 8, 0.24)" />
          <ellipse cx="134" cy="213" rx="17" ry="3.8" fill="rgba(52, 28, 8, 0.16)" />
          <ellipse cx="302" cy="214" rx="56" ry="7.2" fill="rgba(52, 28, 8, 0.22)" />
          <ellipse className="site-bee-shadow" cx="194" cy="214" rx="22" ry="4.4" fill="rgba(52, 28, 8, 0.22)" />

          {/* Golden dotted flight arc from hive to wildflowers */}
          <path
            d="M78 182 C 122 124, 168 106, 204 118 C 234 128, 256 144, 284 126"
            fill="none"
            stroke="#fde047"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeDasharray="4 6"
            opacity="0.85"
          />

          {/* Cozy Painted Wooden Prairie Beehive + Honey Jar */}
          <g transform="translate(32 108)">
            <rect x="10" y="88" width="56" height="10" rx="3.5" fill="#7c4a1d" stroke="#451a03" strokeWidth="2" />
            <rect x="15" y="96" width="8" height="7" rx="2" fill="#5c3415" />
            <rect x="53" y="96" width="8" height="7" rx="2" fill="#5c3415" />
            <rect x="13" y="64" width="50" height="25" rx="4.5" fill="#fffbeb" stroke="#92400e" strokeWidth="2.4" />
            <rect x="29" y="71" width="18" height="3.2" rx="1.6" fill="#d97706" opacity="0.55" />
            <rect x="13" y="40" width="50" height="24" rx="4.5" fill="#fef3c7" stroke="#92400e" strokeWidth="2.4" />
            <rect x="29" y="49" width="18" height="3.2" rx="1.6" fill="#d97706" opacity="0.55" />
            <path d="M6 43 L38 18 L70 43 Z" fill="#d97706" stroke="#78350f" strokeWidth="2.5" strokeLinejoin="round" />
            <path d="M12 41 L38 21.5 L64 41" fill="none" stroke="#fbbf24" strokeWidth="1.6" opacity="0.55" />
            <polygon
              points="38,26 42.5,28.6 42.5,33.8 38,36.4 33.5,33.8 33.5,28.6"
              fill="#fde047"
              stroke="#78350f"
              strokeWidth="1.5"
            />
            <ellipse cx="38" cy="83" rx="8.5" ry="5" fill="#451a03" />
            <rect x="27" y="87" width="22" height="3.8" rx="1.9" fill="#b45309" />
            <g transform="translate(64 78)">
              <rect x="1" y="7" width="14" height="15" rx="4.5" fill="#f59e0b" stroke="#78350f" strokeWidth="1.8" />
              <path d="M3.5 11 Q8 13 12.5 11" stroke="#fde68a" strokeWidth="1.6" fill="none" strokeLinecap="round" />
              <path d="M0 7 Q8 3 16 7 L14 10 H2 Z" fill="#fef3c7" stroke="#78350f" strokeWidth="1.5" />
            </g>
            <path
              d="M6 102 Q3 93 0 89 M10 102 Q10 92 14 88 M68 102 Q72 93 77 90"
              stroke="#35822b"
              strokeWidth="2.6"
              strokeLinecap="round"
              fill="none"
            />
          </g>

          {/* Sweet Pink Prairie Clover */}
          <g className="site-sway-slow" style={{ transformOrigin: '134px 212px' } as CSSProperties}>
            <path d="M134 212 Q131 194 134 174" stroke="#35822b" strokeWidth="3.4" strokeLinecap="round" fill="none" />
            <ellipse cx="126" cy="198" rx="7" ry="4" transform="rotate(-24 126 198)" fill="#49a838" />
            <ellipse cx="142" cy="195" rx="7" ry="4" transform="rotate(24 142 195)" fill="#49a838" />
            <circle cx="134" cy="171" r="9.5" fill="#ec4899" stroke="#9d174d" strokeWidth="1.6" />
            <circle cx="130.5" cy="168" r="5.2" fill="#f472b6" />
            <circle cx="137.5" cy="169" r="4.6" fill="#f9a8d4" opacity="0.85" />
            <circle cx="134" cy="165.5" r="3.4" fill="#fbcfe8" opacity="0.85" />
          </g>

          {/* Right Iowa Prairie Wildflower Patch */}
          <g transform="translate(24 44)">
            <path
              d="M224 170 Q216 146 210 132 M258 170 Q256 142 262 124 M296 170 Q302 146 312 134"
              stroke="#2f7d28"
              strokeWidth="3"
              strokeLinecap="round"
              fill="none"
            />
            {/* Black-Eyed Susan */}
            <g className="site-sway-med" style={{ transformOrigin: '240px 169px' } as CSSProperties}>
              <path d="M242 169 Q234 142 238 112" stroke="#3b8c2e" strokeWidth="3.8" strokeLinecap="round" fill="none" />
              <ellipse cx="229" cy="146" rx="9" ry="4.4" transform="rotate(-28 229 146)" fill="#4cb03c" />
              <ellipse cx="247" cy="140" rx="8.5" ry="4.2" transform="rotate(25 247 140)" fill="#4cb03c" />
              <g transform="translate(238 110)">
                {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
                  <ellipse
                    key={deg}
                    cx="10.5"
                    cy="0"
                    rx="7.5"
                    ry="3.6"
                    transform={`rotate(${deg})`}
                    fill="#facc15"
                    stroke="#ca8a04"
                    strokeWidth="1.1"
                  />
                ))}
                <circle cx="0" cy="0" r="6.2" fill="#451a03" stroke="#290f02" strokeWidth="1.3" />
              </g>
            </g>
            {/* Purple Prairie Coneflower */}
            <g className="site-sway-slow" style={{ transformOrigin: '276px 170px' } as CSSProperties}>
              <path d="M275 170 Q282 136 278 98" stroke="#2f7d28" strokeWidth="4" strokeLinecap="round" fill="none" />
              <ellipse cx="268" cy="138" rx="10" ry="4.6" transform="rotate(-24 268 138)" fill="#4cb03c" />
              <ellipse cx="288" cy="132" rx="9.5" ry="4.5" transform="rotate(24 288 132)" fill="#4cb03c" />
              <g transform="translate(278 96)">
                {[-62, -38, -14, 14, 38, 62].map((deg) => (
                  <ellipse
                    key={deg}
                    cx="0"
                    cy="10.5"
                    rx="3.8"
                    ry="9.2"
                    transform={`rotate(${deg})`}
                    fill="#c084fc"
                    stroke="#7e22ce"
                    strokeWidth="1.1"
                  />
                ))}
                <ellipse cx="0" cy="-1.5" rx="7.2" ry="6.2" fill="#ea580c" stroke="#7c2d12" strokeWidth="1.4" />
                <circle cx="-2.2" cy="-3" r="1.3" fill="#fde047" />
                <circle cx="2" cy="-2.2" r="1.2" fill="#fde047" />
              </g>
            </g>
            {/* Prairie Daisy */}
            <g className="site-sway-med" style={{ transformOrigin: '304px 169px' } as CSSProperties}>
              <path d="M303 169 Q310 150 308 130" stroke="#3b8c2e" strokeWidth="3.5" strokeLinecap="round" fill="none" />
              <g transform="translate(308 128)">
                {[0, 51, 102, 153, 204, 255, 306].map((deg) => (
                  <ellipse
                    key={deg}
                    cx="8.5"
                    cy="0"
                    rx="6.2"
                    ry="3.2"
                    transform={`rotate(${deg})`}
                    fill="#fffbeb"
                    stroke="#d97706"
                    strokeWidth="1"
                  />
                ))}
                <circle cx="0" cy="0" r="5" fill="#f59e0b" stroke="#92400e" strokeWidth="1.2" />
              </g>
            </g>
          </g>

          {/* Sunny the Prairie Honeybee (clickable, gentle hover bob + wing flutter) */}
          <g
            className="site-bee-clickable"
            onClick={onClickBee}
            style={{ cursor: 'pointer' }}
            transform="translate(196 116)"
          >
            <g className="site-bee-bob">
              <g transform="rotate(-5) scale(1.22)">
                <ellipse
                  className="site-wing-back"
                  cx="-7"
                  cy="-17"
                  rx="17"
                  ry="8.5"
                  transform="rotate(-22 -7 -17)"
                  fill="rgba(255, 255, 255, 0.92)"
                  stroke="#93c5fd"
                  strokeWidth="1.6"
                />
                <ellipse
                  className="site-wing-front"
                  cx="7"
                  cy="-19"
                  rx="15.5"
                  ry="8"
                  transform="rotate(18 7 -19)"
                  fill="rgba(255, 255, 255, 0.92)"
                  stroke="#93c5fd"
                  strokeWidth="1.6"
                />
                <ellipse cx="-6" cy="0" rx="22" ry="15.5" fill="#fbbf24" stroke="#3b200c" strokeWidth="2.4" />
                <path d="M-17 -13 Q-20 0 -17 13" stroke="#3b200c" strokeWidth="5.2" strokeLinecap="round" fill="none" />
                <path d="M-4 -14.5 Q-7 0 -4 14.5" stroke="#3b200c" strokeWidth="5.5" strokeLinecap="round" fill="none" />
                <path d="M-28 -1.5 L-34 0.5 L-28 2.5 Z" fill="#3b200c" />
                <ellipse cx="-10" cy="-7" rx="10.5" ry="3.6" fill="#fef08a" opacity="0.62" />
                <circle cx="-8" cy="14" r="4.2" fill="#f59e0b" stroke="#78350f" strokeWidth="1.2" />
                <circle cx="15" cy="-2.5" r="12.8" fill="#6b3d17" stroke="#3b200c" strokeWidth="2.2" />
                <path d="M11 -14 Q16 -25 24 -26.5" stroke="#3b200c" strokeWidth="2.1" strokeLinecap="round" fill="none" />
                <path d="M18 -13 Q24 -22.5 32 -22.5" stroke="#3b200c" strokeWidth="2.1" strokeLinecap="round" fill="none" />
                <circle cx="24" cy="-26.5" r="2.4" fill="#fbbf24" />
                <circle cx="32" cy="-22.5" r="2.4" fill="#fbbf24" />
                <circle cx="14.5" cy="-5" r="3.9" fill="#fff" />
                <circle cx="23.5" cy="-5" r="3.9" fill="#fff" />
                <circle cx="15.8" cy="-4.7" r="2" fill="#26323a" />
                <circle cx="24.8" cy="-4.7" r="2" fill="#26323a" />
                <circle cx="16.4" cy="-5.6" r="0.8" fill="#fff" />
                <circle cx="25.4" cy="-5.6" r="0.8" fill="#fff" />
                <circle cx="10.8" cy="1.2" r="2.4" fill="#ff8aa0" opacity="0.65" />
                <circle cx="26.8" cy="1.2" r="2.4" fill="#ff8aa0" opacity="0.65" />
                <path d="M15 3.2 q4.4 3.8 8.8 0" stroke="#fde68a" strokeWidth="2" fill="none" strokeLinecap="round" />
              </g>
            </g>
          </g>
        </svg>
      </div>

      <div className="site-hero-pill-strip">
        <div className="site-hero-mini-pill">
          <HoneyJarBadge count={5} size={22} />
          <span>Wildflower Honey Jars</span>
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
 * Renders the authentic Prairie Beehive Mosaic Board from `src/BoardRenderer.tsx`:
 * clover-verge sandstone perimeter flight lane, 3D mosaic grid, and the wooden Prairie Beehive at the bottom porch.
 */
export function BeehiveMosaicPreview({ art, label }: { art: ArtData; label: string }) {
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
      viewBox="0 0 280 342"
      role="img"
      aria-label={`${label} 3D mosaic puzzle board with clover perimeter flight lane and wooden prairie beehive`}
    >
      {/* Warm wood-and-cream postcard frame */}
      <rect x="6" y="10" width="268" height="274" rx="20" fill="#b4692b" />
      <rect x="6" y="6" width="268" height="272" rx="20" fill="#fffaf0" stroke="#e7cfa8" strokeWidth="2" />

      {/* Clover-grass outer shoulder + warm honey-stone perimeter flight track */}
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

      {/* Cedar inner curb + mosaic well */}
      <rect x={boardOrigin - 3} y={boardOrigin - 3} width={boardPx + 6} height={boardPx + 6} rx="7" fill="#8b572a" />
      <rect x={boardOrigin} y={boardOrigin} width={boardPx} height={boardPx} rx="5" fill="#7c83a3" />

      {/* Crisp 3D chiseled mosaic tiles */}
      {art.rows.map((row, r) =>
        [...row].map((ch, c) => {
          const hex = art.legend[ch];
          if (!hex) return null;
          const x = boardOrigin + c * cell + 0.45;
          const y = boardOrigin + r * cell + 0.45;
          const s = cell - 0.9;
          return (
            <g key={`${r}-${c}`}>
              <rect x={x + 0.35} y={y + 0.85} width={s} height={s} rx={1.6} fill="rgba(20, 24, 44, 0.34)" />
              <rect x={x} y={y} width={s} height={s} rx={1.6} fill={hex} />
              <rect x={x + 0.6} y={y + 0.5} width={Math.max(1, s - 1.2)} height={Math.max(0.9, s * 0.26)} rx={0.8} fill="rgba(255,255,255,0.34)" />
            </g>
          );
        }),
      )}

      {/* Two little color-matched prairie honeybees zooming along the perimeter flight lane */}
      <g transform="translate(18 116) rotate(-90) scale(0.42)">
        <ellipse cx="-6" cy="-14" rx="14" ry="7" fill="#ffffff" stroke="#3b200c" strokeWidth="2" />
        <ellipse cx="6" cy="-15" rx="13" ry="6.5" fill="#ffffff" stroke="#3b200c" strokeWidth="2" />
        <ellipse cx="-4" cy="0" rx="18" ry="13" fill={crateColors[0]?.color ?? '#fbbf24'} stroke="#1c0f08" strokeWidth="3" />
        <circle cx="13" cy="-2" r="10" fill="#6b3d17" stroke="#1c0f08" strokeWidth="2.8" />
      </g>
      <g transform="translate(184 15) scale(0.42)">
        <ellipse cx="-6" cy="-14" rx="14" ry="7" fill="#ffffff" stroke="#3b200c" strokeWidth="2" />
        <ellipse cx="6" cy="-15" rx="13" ry="6.5" fill="#ffffff" stroke="#3b200c" strokeWidth="2" />
        <ellipse cx="-4" cy="0" rx="18" ry="13" fill={crateColors[1]?.color ?? '#38bdf8'} stroke="#1c0f08" strokeWidth="3" />
        <circle cx="13" cy="-2" r="10" fill="#6b3d17" stroke="#1c0f08" strokeWidth="2.8" />
      </g>

      {/* Cozy Wooden Prairie Beehive centered at bottom of the board */}
      <g transform="translate(115 244) scale(0.66)">
        <ellipse cx="38" cy="52" rx="28" ry="5" fill="rgba(69, 26, 3, 0.26)" />
        <rect x="10" y="44" width="56" height="8" rx="3" fill="#7c4a1d" stroke="#451a03" strokeWidth="2.2" />
        <rect x="13" y="24" width="50" height="21" rx="4" fill="#fffbeb" stroke="#92400e" strokeWidth="2.4" />
        <rect x="13" y="6" width="50" height="19" rx="4" fill="#fef3c7" stroke="#92400e" strokeWidth="2.4" />
        <path d="M6 9 L38 -12 L70 9 Z" fill="#d97706" stroke="#78350f" strokeWidth="2.6" strokeLinejoin="round" />
        <polygon points="38,-5 42,-2.5 42,2.5 38,5 34,2.5 34,-2.5" fill="#fde047" stroke="#78350f" strokeWidth="1.5" />
        <ellipse cx="38" cy="39" rx="8.5" ry="5" fill="#451a03" />
      </g>

      {/* Numbered color-matched launch crates below the hive */}
      <g transform="translate(26 292)">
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
