import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import '@fontsource/yellowtail/latin-400.css';
import '@fontsource/alfa-slab-one/latin-400.css';
import iowaMap from './iowa-map.json';
import type { Tier } from './game';

const MAP_W = iowaMap.width;
const MAP_H = iowaMap.height;
const ZOOM = 3.4;
/** Only label places near the target county; the rest are off-screen once zoomed in. */
const LABEL_RADIUS = 130;
/** When the slow zoom and the flock finish and the postcard starts inviting a tap. */
const INTRO_MS = 4300;
const REDUCED_MOTION_MS = 400;
/** Ignore taps carried over from the previous screen. */
const TAP_GUARD_MS = 500;
const EXIT_MS = 260;

// Each bee starts off-screen around the edges and converges on the highlighted county while the map zooms.
const FLOCK: ReadonlyArray<{ x: number; y: number; delay: number; size: number }> = [
  { x: -120, y: -60, delay: 1.25, size: 22 },
  { x: 130, y: -80, delay: 1.35, size: 18 },
  { x: -140, y: 40, delay: 1.45, size: 20 },
  { x: 150, y: 30, delay: 1.4, size: 24 },
  { x: -90, y: 110, delay: 1.6, size: 17 },
  { x: 110, y: 120, delay: 1.7, size: 19 },
  { x: 10, y: -130, delay: 1.55, size: 16 },
  { x: -30, y: 140, delay: 1.8, size: 18 },
  { x: 160, y: -10, delay: 1.9, size: 15 },
];

function mapCountyName(county: string): string {
  return county.replace(/\s+County$/i, '').trim().toLowerCase();
}

function FlyingBee({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <ellipse className="county-intro-wing" cx="7.2" cy="11.2" rx="5.2" ry="3.1" transform="rotate(-24 7.2 11.2)" fill="rgba(255,255,255,0.9)" stroke="#7c98ad" strokeWidth="1" />
      <ellipse className="county-intro-wing" cx="16.8" cy="11.2" rx="5.2" ry="3.1" transform="rotate(24 16.8 11.2)" fill="rgba(255,255,255,0.9)" stroke="#7c98ad" strokeWidth="1" />
      <ellipse cx="12" cy="14.5" rx="4.6" ry="5.6" fill="#fbbf24" stroke="#3b200c" strokeWidth="1.4" />
      <path d="M8.1 13.2 Q12 14.2 15.9 13.2 M8.2 16.1 Q12 17.1 15.8 16.1" stroke="#3b200c" strokeWidth="1.8" strokeLinecap="round" fill="none" />
      <circle cx="12" cy="8.2" r="3.1" fill="#5c3415" />
    </svg>
  );
}

/**
 * Campaign level opener styled as a vintage large-letter "Greetings from" postcard: the county name in big
 * block letters filled with the stop's photo, over a map of Iowa that slowly zooms into the county while a
 * flock of honeybees flies in. Labels (big cities first, then nearby county seats, towns, and landmarks) show
 * players where the county is. Stays up until the player taps to start.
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
  const target = useMemo(
    () => iowaMap.counties.find((item) => item.name.toLowerCase() === mapCountyName(county)) ?? null,
    [county],
  );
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
  const nearby = useMemo(() => {
    if (!target) return { counties: [], places: [] };
    const near = (x: number, y: number) => Math.hypot(x - target.cx, (y - target.cy) * 1.4) < LABEL_RADIUS;
    // Greedy label placement: most important first; anything whose label would overlap an earlier one is dropped.
    const boxes: Array<[number, number, number, number]> = [];
    const fits = (x: number, y: number, text: string, charW: number, h: number) => {
      const w = text.length * charW + 1;
      const box: [number, number, number, number] = [x - w / 2, y - h, x + w / 2, y + 1];
      if (boxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) return false;
      boxes.push(box);
      return true;
    };
    const rank = { capital: 0, seat: 1, landmark: 2, town: 3 } as const;
    const seatsFirst = iowaMap.places
      .filter((place) => near(place.x, place.y))
      .sort((a, b) => rank[a.kind as keyof typeof rank] - rank[b.kind as keyof typeof rank]);
    const counties = iowaMap.counties.filter((item) => near(item.cx, item.cy));
    const shownCounties = [
      ...counties.filter((item) => item === target && fits(item.cx, item.labelY, item.name, 3.6, 4.4)),
    ];
    const places = seatsFirst.filter(
      (place) => place.kind === 'capital' || place.kind === 'seat' ? fits(place.x, place.y + 4.6, place.name, 2.2, 4.6) : false,
    );
    shownCounties.push(...counties.filter((item) => item !== target && fits(item.cx, item.labelY, item.name, 3, 3.6)));
    places.push(
      ...seatsFirst.filter(
        (place) => (place.kind === 'landmark' || place.kind === 'town') && fits(place.x, place.y + 4.6, place.name, 1.8, 4.6),
      ),
    );
    return { counties: shownCounties, places };
  }, [target]);
  // Zoom so the county fills roughly a third of the map's width, centered in the frame.
  const zoomStyle = target
    ? ({
        '--cx': `${(target.cx / MAP_W) * 100}%`,
        '--cy': `${(target.cy / MAP_H) * 100}%`,
        '--zoom': ZOOM,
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
                {nearby.counties.map((item) => (
                  <text
                    key={item.fips}
                    x={item.cx}
                    y={item.labelY}
                    className={item === target ? 'county-intro-county-label is-target' : 'county-intro-county-label'}
                  >
                    {item.name}
                  </text>
                ))}
                {nearby.places.map((place) => (
                  <g key={`${place.kind}-${place.name}`} className={`county-intro-place is-${place.kind}`}>
                    {place.kind === 'landmark' ? (
                      <path d={`M${place.x} ${place.y - 1.8}l1.8 1.8l-1.8 1.8l-1.8-1.8z`} />
                    ) : place.kind === 'capital' ? (
                      <text x={place.x} y={place.y + 1.6} className="county-intro-star">★</text>
                    ) : (
                      <circle cx={place.x} cy={place.y} r={place.kind === 'town' ? 0.8 : 1.1} />
                    )}
                    <text x={place.x} y={place.y + 4.6}>{place.name}</text>
                  </g>
                ))}
              </g>
            </svg>
          </div>
          {!reducedMotion && (
            <div className="county-intro-flock" aria-hidden="true">
              {FLOCK.map((bee, index) => (
                <span
                  key={index}
                  className="county-intro-bee"
                  style={
                    {
                      '--fx': `${bee.x * 1.7}px`,
                      '--fy': `${bee.y}px`,
                      '--delay': `${bee.delay}s`,
                    } as CSSProperties
                  }
                >
                  <FlyingBee size={bee.size} />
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
