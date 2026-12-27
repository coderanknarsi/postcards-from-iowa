/*
 * Cohesive 99-County Vintage SVG Stamp Renderer (Gameplay Project 10).
 *
 * Renders every Iowa county with its distinctive motif, silhouette shape, vintage colorway,
 * postmark cancellation waves, county seat, and Bronze / Silver / Gold mastery ring.
 */
import {
  COUNTY_STAMP_PALETTES,
  type CountyMasteryTier,
  type CountyStampDefinition,
  type CountyStampMotif,
} from './countyStamps';

function StampMotifArt({
  motif,
  primary,
  secondary,
  ink,
}: {
  motif: CountyStampMotif;
  primary: string;
  secondary: string;
  ink: string;
}) {
  switch (motif) {
    case 'ferris_wheel':
      return (
        <g stroke={ink} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <circle cx="48" cy="40" r="15" stroke={primary} strokeWidth="2.4" />
          <circle cx="48" cy="40" r="9" stroke={secondary} strokeWidth="1.3" strokeDasharray="3 2" />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => {
            const rad = (deg * Math.PI) / 180;
            const x = 48 + Math.cos(rad) * 15;
            const y = 40 + Math.sin(rad) * 15;
            return (
              <g key={deg}>
                <line x1="48" y1="40" x2={x} y2={y} stroke={ink} strokeWidth="1" opacity="0.65" />
                <circle cx={x} cy={y} r="2.2" fill={deg % 90 === 0 ? primary : secondary} stroke={ink} strokeWidth="1" />
              </g>
            );
          })}
          <path d="M40 57 L48 40 L56 57 M35 57 H61" stroke={ink} strokeWidth="2.2" />
        </g>
      );
    case 'riverboat':
      return (
        <g stroke={ink} strokeWidth="1.7" strokeLinejoin="round">
          <path d="M29 53 Q38 50 48 53 T67 53" fill="none" stroke={primary} strokeWidth="2.2" />
          <path d="M29 57 Q38 54 48 57 T67 57" fill="none" stroke={primary} strokeWidth="1.6" opacity="0.7" />
          <path d="M31 49 L35 52 H61 L65 48 L63 43 H33 Z" fill="#fffdf8" />
          <rect x="35" y="36" width="24" height="7" rx="1.5" fill="#fffdf8" />
          <rect x="42" y="29" width="12" height="7" rx="1.2" fill="#fffdf8" />
          <line x1="33" y1="45" x2="64" y2="45" stroke="#c83d2b" strokeWidth="2.2" />
          <rect x="46" y="24" width="4" height="5" fill={ink} />
          <path d="M62 32 V43 M62 32 L68 34.5 L62 37 Z" fill="#c83d2b" stroke={ink} strokeWidth="1.2" />
        </g>
      );
    case 'hot_air_balloon':
      return (
        <g stroke={ink} strokeWidth="1.7" strokeLinejoin="round">
          <path
            d="M48 22 C36 22 33 34 40 44 L43 49 H53 L56 44 C63 34 60 22 48 22 Z"
            fill={primary}
          />
          <path d="M48 22 C43 27 43 39 45 49 M48 22 C53 27 53 39 51 49" fill="none" stroke="#fff9eb" strokeWidth="2" />
          <path d="M36.5 34 Q48 39 59.5 34" fill="none" stroke={secondary} strokeWidth="2.4" />
          <line x1="44" y1="49" x2="45" y2="53" />
          <line x1="52" y1="49" x2="51" y2="53" />
          <rect x="44" y="53" width="8" height="5.5" rx="1.2" fill="#b47533" />
        </g>
      );
    case 'covered_bridge':
      return (
        <g stroke={ink} strokeWidth="1.7" strokeLinejoin="round">
          <path d="M26 54 Q48 50 70 54" fill="none" stroke={secondary} strokeWidth="2.4" />
          <path d="M30 49 V36 L48 27 L66 36 V49 Z" fill={primary} />
          <path d="M27 37 L48 25 L69 37" fill="none" stroke={ink} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M42 49 V39 Q48 35 54 39 V49 Z" fill="#fff8ea" />
          <line x1="34" y1="49" x2="34" y2="54" strokeWidth="2.2" />
          <line x1="62" y1="49" x2="62" y2="54" strokeWidth="2.2" />
        </g>
      );
    case 'state_capitol':
      return (
        <g stroke={ink} strokeWidth="1.6" strokeLinejoin="round">
          <rect x="30" y="45" width="36" height="10" rx="1.2" fill="#f5e6c8" />
          <rect x="38" y="38" width="20" height="7" fill="#fffaf0" />
          <path d="M40 38 C40 27 56 27 56 38 Z" fill="#eab308" />
          <line x1="48" y1="22" x2="48" y2="29" strokeWidth="2" />
          <circle cx="48" cy="22" r="1.8" fill="#eab308" />
          <circle cx="34" cy="42" r="3" fill={secondary} />
          <circle cx="62" cy="42" r="3" fill={secondary} />
          <line x1="35" y1="47" x2="35" y2="55" />
          <line x1="48" y1="47" x2="48" y2="55" />
          <line x1="61" y1="47" x2="61" y2="55" />
        </g>
      );
    case 'mississippi_river':
      return (
        <g stroke={ink} strokeWidth="1.6" strokeLinejoin="round">
          <path d="M26 42 L35 30 L45 37 L53 31 L68 42 V54 H26 Z" fill={secondary} opacity="0.35" stroke="none" />
          <path d="M26 42 L35 30 L45 37 L54 31 L70 42" fill="none" stroke={ink} strokeWidth="2" />
          <path d="M28 48 Q42 42 52 48 T70 48" fill="none" stroke={primary} strokeWidth="3" strokeLinecap="round" />
          <path d="M28 54 Q42 49 52 54 T70 54" fill="none" stroke={primary} strokeWidth="2.2" strokeLinecap="round" opacity="0.75" />
          <circle cx="61" cy="28" r="3.5" fill="#f59e0b" stroke="none" />
        </g>
      );
    case 'prairie_horizon':
      return (
        <g stroke={ink} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="48" cy="34" r="7" fill="#f59e0b" stroke={ink} strokeWidth="1.5" />
          <path d="M26 42 H70" stroke={ink} strokeWidth="1.8" />
          <path d="M48 42 L30 56 M48 42 L41 56 M48 42 L55 56 M48 42 L66 56" stroke={secondary} strokeWidth="2" />
          <path d="M33 47 H63 M29 52 H67" stroke={primary} strokeWidth="1.4" opacity="0.7" />
        </g>
      );
    case 'loess_hills':
      return (
        <g stroke={ink} strokeWidth="1.8" strokeLinejoin="round">
          <path d="M26 54 L36 33 L46 45 L58 29 L70 54 Z" fill={primary} opacity="0.32" stroke="none" />
          <path d="M26 54 L36 33 L46 45 L58 29 L70 54" fill="none" stroke={primary} strokeWidth="2.4" />
          <path d="M32 54 L44 40 L55 49 L64 41 L70 54" fill="none" stroke={secondary} strokeWidth="2" />
          <line x1="25" y1="54" x2="71" y2="54" stroke={ink} strokeWidth="2" />
        </g>
      );
    case 'cedar_river':
      return (
        <g stroke={ink} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M28 45 Q48 27 68 45" fill="none" stroke={secondary} strokeWidth="2.6" />
          <line x1="27" y1="45" x2="69" y2="45" stroke={ink} strokeWidth="2.2" />
          <line x1="38" y1="38" x2="38" y2="45" />
          <line x1="48" y1="35" x2="48" y2="45" />
          <line x1="58" y1="38" x2="58" y2="45" />
          <path d="M28 51 Q38 48 48 51 T68 51" fill="none" stroke={primary} strokeWidth="2.4" />
          <path d="M31 56 Q40 53 48 56 T65 56" fill="none" stroke={primary} strokeWidth="1.8" opacity="0.7" />
        </g>
      );
    case 'historic_capitol':
      return (
        <g stroke={ink} strokeWidth="1.6" strokeLinejoin="round">
          <rect x="31" y="42" width="34" height="13" fill="#f7e9cd" />
          <path d="M35 42 L48 34 L61 42 Z" fill="#fffaf0" />
          <path d="M43 36 C43 28 53 28 53 36 Z" fill="#eab308" />
          <line x1="48" y1="24" x2="48" y2="29" strokeWidth="1.8" />
          <line x1="37" y1="43" x2="37" y2="55" />
          <line x1="44" y1="43" x2="44" y2="55" />
          <line x1="52" y1="43" x2="52" y2="55" />
          <line x1="59" y1="43" x2="59" y2="55" />
        </g>
      );
    case 'windmill':
      return (
        <g stroke={ink} strokeWidth="1.7" strokeLinejoin="round">
          <path d="M40 55 L44 35 H52 L56 55 Z" fill="#f5e6c8" />
          <path d="M43 35 Q48 29 53 35 Z" fill={primary} />
          <line x1="35" y1="24" x2="61" y2="46" stroke={ink} strokeWidth="2.2" />
          <line x1="61" y1="24" x2="35" y2="46" stroke={ink} strokeWidth="2.2" />
          <circle cx="48" cy="35" r="2.5" fill={secondary} />
          <rect x="46" y="47" width="4" height="8" fill={primary} />
        </g>
      );
    case 'gothic_house':
      return (
        <g stroke={ink} strokeWidth="1.7" strokeLinejoin="round">
          <path d="M32 55 V40 L48 25 L64 40 V55 Z" fill="#fffdf8" />
          <path d="M29 41 L48 23 L67 41" fill="none" stroke={primary} strokeWidth="2.4" strokeLinecap="round" />
          {/* Iconic pointed Gothic window */}
          <path d="M44 43 V36 Q48 30 52 36 V43 Z" fill={secondary} />
          <line x1="48" y1="32" x2="48" y2="43" stroke="#fffdf8" strokeWidth="1.1" />
          <rect x="44" y="47" width="8" height="8" fill="#d9c09b" />
        </g>
      );
    case 'campanile':
      return (
        <g stroke={ink} strokeWidth="1.7" strokeLinejoin="round">
          <rect x="42" y="34" width="12" height="22" fill="#f5e6c8" />
          <rect x="40" y="29" width="16" height="6" fill={primary} />
          <path d="M40 29 L48 21 L56 29 Z" fill={secondary} />
          <circle cx="48" cy="41" r="3" fill="#fffdf8" />
          <line x1="48" y1="41" x2="48" y2="39" strokeWidth="1.2" />
          <line x1="48" y1="41" x2="50" y2="41" strokeWidth="1.2" />
        </g>
      );
    case 'trestle_bridge':
      return (
        <g stroke={ink} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <rect x="33" y="28" width="30" height="20" transform="rotate(-10 48 38)" stroke={primary} strokeWidth="2" />
          <rect x="37" y="31" width="22" height="14" transform="rotate(6 48 38)" stroke={secondary} strokeWidth="1.8" />
          <line x1="27" y1="53" x2="69" y2="53" stroke={ink} strokeWidth="2.4" />
          <line x1="35" y1="48" x2="35" y2="53" />
          <line x1="48" y1="48" x2="48" y2="53" />
          <line x1="61" y1="48" x2="61" y2="53" />
        </g>
      );
    case 'river_bluffs':
      return (
        <g stroke={ink} strokeWidth="1.7" strokeLinejoin="round">
          <path d="M26 48 L35 28 L49 34 L59 27 L70 48 Z" fill={primary} opacity="0.28" stroke="none" />
          <path d="M26 47 L35 28 L49 34 L59 27 L70 47" fill="none" stroke={primary} strokeWidth="2.2" />
          <path d="M27 54 Q40 49 51 54 T70 53" fill="none" stroke={secondary} strokeWidth="2.4" strokeLinecap="round" />
        </g>
      );
    case 'barn_silo':
      return (
        <g stroke={ink} strokeWidth="1.7" strokeLinejoin="round">
          <rect x="55" y="31" width="9" height="23" rx="4" fill="#f5e6c8" />
          <path d="M31 54 V40 L37 32 L45 29 L53 32 L59 40 V54 Z" fill={primary} />
          <rect x="41" y="44" width="8" height="10" fill="#fffaf0" />
          <line x1="41" y1="44" x2="49" y2="54" stroke={primary} strokeWidth="1.4" />
          <line x1="49" y1="44" x2="41" y2="54" stroke={primary} strokeWidth="1.4" />
        </g>
      );
    case 'prairie_wildflower':
      return (
        <g stroke={ink} strokeWidth="1.5">
          <path d="M48 56 V40" stroke={secondary} strokeWidth="2.6" strokeLinecap="round" />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
            <ellipse
              key={deg}
              cx="48"
              cy="28"
              rx="3"
              ry="7"
              transform={`rotate(${deg} 48 36)`}
              fill={primary}
            />
          ))}
          <circle cx="48" cy="36" r="5" fill={secondary} />
        </g>
      );
    case 'oak_grove':
      return (
        <g stroke={ink} strokeWidth="1.7" strokeLinejoin="round">
          <rect x="45" y="44" width="6" height="12" fill="#8b5a2b" />
          <circle cx="48" cy="33" r="11" fill={primary} />
          <circle cx="38" cy="39" r="7.5" fill={primary} />
          <circle cx="58" cy="39" r="7.5" fill={primary} />
        </g>
      );
    case 'grain_elevator':
      return (
        <g stroke={ink} strokeWidth="1.7" strokeLinejoin="round">
          <rect x="34" y="34" width="14" height="21" fill="#fffaf0" />
          <rect x="48" y="28" width="12" height="27" fill={primary} opacity="0.85" />
          <path d="M48 28 L54 22 L60 28 Z" fill={secondary} />
          <line x1="28" y1="55" x2="68" y2="55" strokeWidth="2.2" />
        </g>
      );
    case 'river_bend':
      return (
        <g stroke={ink} strokeWidth="1.7" strokeLinecap="round" fill="none">
          <path d="M30 27 C52 29 36 42 54 45 C65 47 64 54 50 56" stroke={primary} strokeWidth="6" opacity="0.3" />
          <path d="M30 27 C52 29 36 42 54 45 C65 47 64 54 50 56" stroke={primary} strokeWidth="2.6" />
          <path d="M28 45 L34 38 L40 45" stroke={secondary} strokeWidth="2" />
          <path d="M56 35 L62 28 L68 35" stroke={secondary} strokeWidth="2" />
        </g>
      );
    case 'corn_stalk':
      return (
        <g stroke={ink} strokeWidth="1.6" strokeLinejoin="round">
          <ellipse cx="48" cy="38" rx="6.5" ry="13" fill="#facc15" />
          <path d="M48 53 C39 51 35 44 35 36 C41 38 45 43 47 50 Z" fill={secondary} />
          <path d="M48 53 C57 51 61 44 61 36 C55 38 51 43 49 50 Z" fill={secondary} />
          <line x1="45" y1="29" x2="45" y2="46" stroke="#ca8a04" strokeWidth="1" />
          <line x1="51" y1="29" x2="51" y2="46" stroke="#ca8a04" strokeWidth="1" />
        </g>
      );
    case 'water_tower':
      return (
        <g stroke={ink} strokeWidth="1.7" strokeLinejoin="round">
          <ellipse cx="48" cy="33" rx="12" ry="8" fill={primary} />
          <path d="M38 30 Q48 22 58 30" fill="#fffaf0" />
          <line x1="41" y1="40" x2="36" y2="56" strokeWidth="2" />
          <line x1="55" y1="40" x2="60" y2="56" strokeWidth="2" />
          <line x1="48" y1="41" x2="48" y2="56" strokeWidth="2" />
          <line x1="39" y1="48" x2="57" y2="48" strokeWidth="1.4" />
        </g>
      );
    case 'lighthouse_lake':
      return (
        <g stroke={ink} strokeWidth="1.7" strokeLinejoin="round">
          <path d="M43 52 L45 30 H51 L53 52 Z" fill="#fffdf8" />
          <rect x="44" y="37" width="8" height="4.5" fill={primary} />
          <rect x="44" y="26" width="8" height="4" fill="#facc15" />
          <path d="M43 26 L48 21 L53 26 Z" fill={primary} />
          <path d="M29 55 Q39 52 48 55 T67 55" fill="none" stroke={secondary} strokeWidth="2.2" />
        </g>
      );
    case 'courthouse_clock':
      return (
        <g stroke={ink} strokeWidth="1.7" strokeLinejoin="round">
          <rect x="33" y="41" width="30" height="14" fill="#f5e6c8" />
          <rect x="41" y="29" width="14" height="12" fill={primary} />
          <path d="M41 29 L48 22 L55 29 Z" fill={secondary} />
          <circle cx="48" cy="35" r="3.8" fill="#fffdf8" />
          <line x1="48" y1="35" x2="48" y2="33" strokeWidth="1.2" />
          <line x1="48" y1="35" x2="50" y2="35" strokeWidth="1.2" />
        </g>
      );
    case 'railroad_depot':
      return (
        <g stroke={ink} strokeWidth="1.7" strokeLinejoin="round">
          <path d="M29 40 L48 31 L67 40 Z" fill={primary} />
          <rect x="33" y="40" width="30" height="13" fill="#fffaf0" />
          <rect x="44" y="44" width="8" height="9" fill={secondary} />
          <line x1="27" y1="56" x2="69" y2="56" strokeWidth="2.2" />
        </g>
      );
    case 'goldfinch':
      return (
        <g stroke={ink} strokeWidth="1.7" strokeLinejoin="round">
          <ellipse cx="47" cy="41" rx="11" ry="8" fill="#facc15" />
          <circle cx="56" cy="34" r="5.5" fill="#facc15" />
          <path d="M53 30 Q57 28 60 31 Z" fill="#1c1917" />
          <path d="M39 40 L49 38 L46 46 Z" fill="#1c1917" />
          <path d="M61 34 L66 35.5 L61 37 Z" fill="#ea580c" />
          <path d="M36 42 L29 47 L36 46 Z" fill="#1c1917" />
        </g>
      );
    case 'wind_turbine':
    default:
      return (
        <g stroke={ink} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <line x1="48" y1="35" x2="48" y2="56" strokeWidth="2.4" />
          <line x1="48" y1="35" x2="48" y2="21" stroke={primary} strokeWidth="2.4" />
          <line x1="48" y1="35" x2="60" y2="42" stroke={primary} strokeWidth="2.4" />
          <line x1="48" y1="35" x2="36" y2="42" stroke={primary} strokeWidth="2.4" />
          <circle cx="48" cy="35" r="2.8" fill={secondary} />
          <path d="M29 56 Q48 51 67 56" fill="none" stroke={secondary} strokeWidth="2" />
        </g>
      );
  }
}

const MASTERY_RIM: Readonly<
  Record<
    CountyMasteryTier,
    { ring: string; badgeBg: string; badgeText: string; label: string }
  >
> = {
  none: { ring: '#c7b28f', badgeBg: '#efe4cc', badgeText: '#7c5d3a', label: '' },
  bronze: { ring: '#b4692c', badgeBg: '#b8682b', badgeText: '#fff9ee', label: 'BRONZE' },
  silver: { ring: '#7b8a99', badgeBg: '#64748b', badgeText: '#ffffff', label: 'SILVER' },
  gold: { ring: '#d99b1e', badgeBg: '#d99b1e', badgeText: '#fffdf2', label: 'GOLD ★' },
};

export function CountyStampArtwork({
  stamp,
  masteryTier = 'none',
  visited = false,
  size = 86,
  animateLand = false,
  className,
}: {
  stamp: CountyStampDefinition;
  masteryTier?: CountyMasteryTier;
  visited?: boolean;
  size?: number;
  animateLand?: boolean;
  className?: string;
}) {
  const palette = COUNTY_STAMP_PALETTES[stamp.paletteId];
  const rim = MASTERY_RIM[masteryTier];
  const earned = masteryTier !== 'none';
  const shortName = stamp.name.toUpperCase();
  const seatLabel = stamp.seat.toUpperCase();

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 96 96"
      className={`county-stamp-svg tier-${masteryTier} ${visited ? 'is-visited' : 'is-unvisited'} ${animateLand ? 'is-landing' : ''} ${className ?? ''}`}
      style={{ '--stamp-tilt': `${stamp.tiltDeg}deg` } as React.CSSProperties}
      role="img"
      aria-label={`${stamp.label} stamp${earned ? ` — ${rim.label}` : visited ? ' — visited' : ' — unvisited'}`}
    >
      {/* Outer stamp shape silhouette */}
      {stamp.shape === 'classic_oval' ? (
        <>
          <ellipse
            cx="48"
            cy="48"
            rx="43"
            ry="41"
            fill={earned ? palette.paper : '#f7f0e2'}
            stroke={earned ? rim.ring : '#cbb899'}
            strokeWidth={earned ? '3.5' : '2'}
          />
          <ellipse
            cx="48"
            cy="48"
            rx="37"
            ry="35"
            fill="none"
            stroke={earned ? palette.primary : '#b8a484'}
            strokeWidth="1.4"
            strokeDasharray="4 3"
          />
        </>
      ) : stamp.shape === 'hex_seal' ? (
        <>
          <polygon
            points="48,5 86,26 86,70 48,91 10,70 10,26"
            fill={earned ? palette.paper : '#f7f0e2'}
            stroke={earned ? rim.ring : '#cbb899'}
            strokeWidth={earned ? '3.4' : '2'}
            strokeLinejoin="round"
          />
          <polygon
            points="48,11 80,29 80,67 48,85 16,67 16,29"
            fill="none"
            stroke={earned ? palette.primary : '#b8a484'}
            strokeWidth="1.3"
            strokeDasharray="3 2.5"
          />
        </>
      ) : stamp.shape === 'airmail_diamond' ? (
        <>
          <rect
            x="9"
            y="9"
            width="78"
            height="78"
            rx="14"
            fill={earned ? palette.paper : '#f7f0e2'}
            stroke={earned ? rim.ring : '#cbb899'}
            strokeWidth={earned ? '3.5' : '2'}
          />
          <rect
            x="14"
            y="14"
            width="68"
            height="68"
            rx="10"
            fill="none"
            stroke={earned ? palette.secondary : '#b8a484'}
            strokeWidth="1.5"
            strokeDasharray="6 3"
          />
        </>
      ) : stamp.shape === 'scalloped_ribbon' ? (
        <>
          <circle
            cx="48"
            cy="48"
            r="42"
            fill={earned ? palette.paper : '#f7f0e2'}
            stroke={earned ? rim.ring : '#cbb899'}
            strokeWidth={earned ? '3.6' : '2'}
            strokeDasharray="7 2.2"
          />
          <circle
            cx="48"
            cy="48"
            r="36"
            fill="none"
            stroke={earned ? palette.primary : '#b8a484'}
            strokeWidth="1.6"
          />
        </>
      ) : (
        /* perforated_rect */
        <>
          <rect
            x="7"
            y="7"
            width="82"
            height="82"
            rx="8"
            fill={earned ? palette.paper : '#f7f0e2'}
            stroke={earned ? rim.ring : '#cbb899'}
            strokeWidth={earned ? '3.4' : '2'}
            strokeDasharray="5 2.5"
          />
          <rect
            x="13"
            y="13"
            width="70"
            height="70"
            rx="5"
            fill="none"
            stroke={earned ? palette.primary : '#b8a484'}
            strokeWidth="1.4"
          />
        </>
      )}

      {/* Subtle postmark cancellation waves on top-right */}
      <g opacity={earned ? 0.34 : 0.18} stroke={palette.primary} strokeWidth="1.1" fill="none">
        <path d="M64 18 Q69 16 74 18 T82 18" />
        <path d="M64 22 Q69 20 74 22 T82 22" />
      </g>

      {/* Top postmark code */}
      <text
        x="48"
        y="21"
        textAnchor="middle"
        fontSize="6.6"
        fontWeight="800"
        letterSpacing="0.8"
        fill={earned ? palette.secondary : '#96836a'}
      >
        {stamp.postmarkCode} · IOWA
      </text>

      {/* Center signature/regional motif */}
      <g opacity={earned ? 1 : visited ? 0.62 : 0.32}>
        <StampMotifArt
          motif={stamp.motif}
          primary={earned ? palette.primary : '#8d7a64'}
          secondary={earned ? palette.secondary : '#a3927c'}
          ink={earned ? palette.ink : '#7c6b57'}
        />
      </g>

      {/* County name & seat */}
      <text
        x="48"
        y="68"
        textAnchor="middle"
        fontSize={shortName.length > 10 ? '7.2' : '8.5'}
        fontWeight="900"
        fill={earned ? palette.ink : '#7d6a54'}
      >
        {shortName}
      </text>
      <text
        x="48"
        y="76.5"
        textAnchor="middle"
        fontSize="6"
        fontWeight="700"
        fill={earned ? palette.secondary : '#9a8871'}
      >
        {seatLabel}
      </text>

      {/* Mastery ribbon pill */}
      {earned && (
        <g transform="translate(48 85)">
          <rect x="-22" y="-6.5" width="44" height="12" rx="6" fill={rim.badgeBg} />
          <text
            y="2.2"
            textAnchor="middle"
            fontSize="6.4"
            fontWeight="900"
            letterSpacing="0.5"
            fill={rim.badgeText}
          >
            {rim.label}
          </text>
        </g>
      )}
    </svg>
  );
}
