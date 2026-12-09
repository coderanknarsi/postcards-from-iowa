import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import '@fontsource/yellowtail/latin-400.css';
import '@fontsource/alfa-slab-one/latin-400.css';
import iowaMap from './iowa-map.json';
import { INTRO_ZOOM, MAP_H, MAP_W, findMapCounty, introLabels } from './countyIntroMap';
import type { Tier } from './game';

/** When the slow zoom and the flock finish and the postcard starts inviting a tap. */
const INTRO_MS = 4300;
const REDUCED_MOTION_MS = 400;
/** Ignore taps carried over from the previous screen. */
const TAP_GUARD_MS = 500;
const EXIT_MS = 260;

// Raccoon icons start around the edges and converge on the highlighted county while the map zooms.
const FLOCK: ReadonlyArray<{ x: number; y: number; delay: number; size: number }> = [
  { x: -120, y: -60, delay: 1.25, size: 24 },
  { x: 130, y: -80, delay: 1.35, size: 20 },
  { x: -140, y: 40, delay: 1.45, size: 22 },
  { x: 150, y: 30, delay: 1.4, size: 26 },
  { x: -90, y: 110, delay: 1.6, size: 19 },
  { x: 110, y: 120, delay: 1.7, size: 21 },
  { x: 10, y: -130, delay: 1.55, size: 18 },
  { x: -30, y: 140, delay: 1.8, size: 20 },
  { x: 160, y: -10, delay: 1.9, size: 18 },
];

function RoadTripRaccoon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5.5 9.5 L4.8 3.6 L10.2 6.4 Z" fill="#6f6a64" stroke="#2c221b" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M18.5 9.5 L19.2 3.6 L13.8 6.4 Z" fill="#6f6a64" stroke="#2c221b" strokeWidth="1.2" strokeLinejoin="round" />
      <ellipse cx="12" cy="13.2" rx="8.4" ry="7.2" fill="#9c968e" stroke="#2c221b" strokeWidth="1.3" />
      <path d="M5.2 14.8 Q12 20.4 18.8 14.8 Q15.5 12.6 12 13.1 Q8.5 12.6 5.2 14.8 Z" fill="#f7f2ea" />
      <ellipse cx="8.5" cy="12.2" rx="3.2" ry="2.3" transform="rotate(-14 8.5 12.2)" fill="#2d2520" />
      <ellipse cx="15.5" cy="12.2" rx="3.2" ry="2.3" transform="rotate(14 15.5 12.2)" fill="#2d2520" />
      <circle cx="8.9" cy="12.1" r="1.2" fill="#ffffff" />
      <circle cx="15.1" cy="12.1" r="1.2" fill="#ffffff" />
      <circle cx="9.1" cy="12.2" r="0.65" fill="#17110d" />
      <circle cx="14.9" cy="12.2" r="0.65" fill="#17110d" />
      <ellipse cx="12" cy="14.9" rx="1.5" ry="1.05" fill="#1d1510" />
    </svg>
  );
}

/**
 * Campaign level opener styled as a vintage large-letter "Greetings from" postcard: the county name in big
 * block letters filled with the stop's photo, over a map of Iowa that slowly zooms into the county while a
 * crew of raccoons converges on the stop. Labels (big cities first, then nearby county seats, towns, and
 * landmarks) show players where the county is. Stays up until the player taps to start.
 */
export function CountyIntro({
  levelNumber,
  county,
  stopName,
  tier,
  chapterStep,
  chapterLength,
  photo,
  onDone,
}: {
  levelNumber: number;
  county: string;
  stopName: string;
  tier: Tier;
  chapterStep: number;
  chapterLength: number;
  photo?: string;
  onDone: () => void;
}) {
  const target = useMemo(() => findMapCounty(county), [county]);
  const reducedMotion = useMemo(
    () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    [],
  );

  const [ready, setReady] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const openedAt = useRef(Date.now());

  useEffect(() => {
    const timer = window.setTimeout(() => setReady(true), reducedMotion ? REDUCED_MOTION_MS : INTRO_MS);
    return () => window.clearTimeout(timer);
  }, [reducedMotion]);

  useEffect(() => {
    if (!leaving) return undefined;
    const timer = window.setTimeout(onDone, reducedMotion ? 0 : EXIT_MS);
    return () => window.clearTimeout(timer);
  }, [leaving, onDone, reducedMotion]);

  const start = () => {
    if (leaving || Date.now() - openedAt.current < TAP_GUARD_MS) return;
    setLeaving(true);
  };

  const tierClass = tier.toLowerCase().replace(' ', '-');
  const countyWord = county.replace(/\s+County$/i, '').trim();
  // Big letters shrink for long names so the word always fits on one line.
  const letterSize = `min(${Math.min(68, Math.round(470 / Math.max(countyWord.length, 4)))}px, ${Math.min(15, Math.round(100 / Math.max(countyWord.length, 4)))}vw)`;
  const nearby = useMemo(() => (target ? introLabels(target) : { counties: [], places: [] }), [target]);
  // Zoom so the county fills roughly a third of the map's width, centered in the frame.
  const zoomStyle = target
    ? ({
        '--cx': `${(target.cx / MAP_W) * 100}%`,
        '--cy': `${(target.cy / MAP_H) * 100}%`,
        '--zoom': INTRO_ZOOM,
      } as CSSProperties)
    : undefined;

  return (
    <div
      className={`county-intro${reducedMotion ? ' is-reduced' : ''}${ready ? ' is-ready' : ''}${leaving ? ' is-leaving' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={`Level ${levelNumber}, ${county}, ${tier}: ${stopName}. Tap to start.`}
      tabIndex={-1}
      ref={(node) => node?.focus({ preventScroll: true })}
      onClick={start}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          start();
        }
      }}
    >
      <div className={`county-intro-postcard tier-${tierClass}`}>
        <div className="county-intro-header" aria-hidden="true">
          <span className="county-intro-greeting">Greetings from</span>
          <span className="county-intro-letters" style={{ fontSize: letterSize }}>
            <span className="county-intro-letters-back">{countyWord}</span>
            <span
              className="county-intro-letters-front"
              style={photo ? { backgroundImage: `url("${photo}")` } : undefined}
            >
              {countyWord}
            </span>
          </span>
          <span className="county-intro-banner">County · Iowa</span>
        </div>

        <div className="county-intro-stage">
          <div className={`county-intro-map ${target ? 'has-target' : ''}`} style={zoomStyle}>
            <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} aria-hidden="true">
              {iowaMap.counties.map((item) => (
                <path
                  key={item.fips}
                  d={item.d}
                  className={item === target ? 'county-intro-target' : 'county-intro-county'}
                />
              ))}
              {target && <path d={target.d} className="county-intro-target-glow" />}

              <g className="county-intro-labels-state">
                {iowaMap.rivers.map((river) => (
                  <text
                    key={river.name}
                    className="county-intro-river"
                    transform={`translate(${river.x} ${river.y}) rotate(${river.angle})`}
                  >
                    {river.name}
                  </text>
                ))}
                {iowaMap.places
                  .filter((place) => place.major)
                  .map((place) => (
                    <g key={place.name} className={`county-intro-place is-${place.kind}`}>
                      {place.kind === 'capital' ? (
                        <text x={place.x} y={place.y + 4} className="county-intro-star">★</text>
                      ) : (
                        <circle cx={place.x} cy={place.y} r={3} />
                      )}
                      <text x={place.x} y={place.y - 6}>{place.name}</text>
                    </g>
                  ))}
              </g>

              <g className="county-intro-labels-zoom">
                {nearby.counties.map(({ county: item, y }) => (
                  <text
                    key={item.fips}
                    x={item.cx}
                    y={y}
                    className={item === target ? 'county-intro-county-label is-target' : 'county-intro-county-label'}
                  >
                    {item.name}
                  </text>
                ))}
                {nearby.places.map(({ place, x, y, anchor }) => (
                  <g key={`${place.kind}-${place.name}`} className={`county-intro-place is-${place.kind}`}>
                    {place.kind === 'landmark' ? (
                      <path d={`M${place.x} ${place.y - 1.8}l1.8 1.8l-1.8 1.8l-1.8-1.8z`} />
                    ) : place.kind === 'capital' ? (
                      <text x={place.x} y={place.y + 1.6} className="county-intro-star">★</text>
                    ) : (
                      <circle cx={place.x} cy={place.y} r={place.kind === 'town' ? 0.8 : 1.1} />
                    )}
                    <text x={x} y={y} style={{ textAnchor: anchor }}>{place.name}</text>
                  </g>
                ))}
              </g>
            </svg>
          </div>
          {!reducedMotion && (
            <div className="county-intro-flock" aria-hidden="true">
              {FLOCK.map((raccoon, index) => (
                <span
                  key={index}
                  className="county-intro-bee"
                  style={
                    {
                      '--fx': `${raccoon.x * 1.7}px`,
                      '--fy': `${raccoon.y}px`,
                      '--delay': `${raccoon.delay}s`,
                    } as CSSProperties
                  }
                >
                  <RoadTripRaccoon size={raccoon.size} />
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="county-intro-details">
          <span className="county-intro-stop">{stopName}</span>
          <div className="county-intro-stamps">
            <span className="county-intro-stamp">
              <span className="county-intro-stamp-label">Level</span>
              <span className="county-intro-stamp-number">{levelNumber}</span>
            </span>
            <span className="county-intro-postmark">
              <span className="county-intro-tier">{tier}</span>
              <span>
                Stop {chapterStep} of {chapterLength}
              </span>
            </span>
          </div>
        </div>
        <span className="county-intro-skip">Tap to start</span>
      </div>
    </div>
  );
}
