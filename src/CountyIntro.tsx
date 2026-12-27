import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import '@fontsource/yellowtail/latin-400.css';
import '@fontsource/alfa-slab-one/latin-400.css';
import iowaMap from './iowa-map.json';
import { INTRO_ZOOM, MAP_H, MAP_W, findMapCounty, introLabels } from './countyIntroMap';
import type { Tier } from './game';
import { DifficultyStampBadge } from './DifficultyStamp';
import { resolveDisplayDifficulty, type LevelDifficultyTag } from './levelDifficulty';

/** When the slow zoom and the flock finish and the postcard starts inviting a tap. */
const INTRO_MS = 4300;
const REDUCED_MOTION_MS = 400;
/** Ignore taps carried over from the previous screen. */
const TAP_GUARD_MS = 500;
const EXIT_MS = 260;

// Full-body raccoons start around the edges of the map and crawl straight into the highlighted county while it zooms.
const CREW: ReadonlyArray<{
  fx: number;
  fy: number;
  tx: number;
  ty: number;
  delay: number;
  duration: number;
  size: number;
  strideDelay: number;
}> = [
  { fx: -235, fy: -72, tx: -12, ty: -8, delay: 0.95, duration: 2.65, size: 38, strideDelay: 0 },
  { fx: 240, fy: -88, tx: 14, ty: -10, delay: 1.1, duration: 2.75, size: 35, strideDelay: -0.14 },
  { fx: -245, fy: 46, tx: -16, ty: 10, delay: 1.25, duration: 2.7, size: 40, strideDelay: -0.22 },
  { fx: 245, fy: 38, tx: 16, ty: 6, delay: 1.2, duration: 2.6, size: 42, strideDelay: -0.08 },
  { fx: -145, fy: 155, tx: -6, ty: 14, delay: 1.4, duration: 2.55, size: 36, strideDelay: -0.3 },
  { fx: 155, fy: 158, tx: 10, ty: 14, delay: 1.5, duration: 2.6, size: 38, strideDelay: -0.18 },
  { fx: 18, fy: -158, tx: 2, ty: -14, delay: 1.35, duration: 2.5, size: 34, strideDelay: -0.26 },
  { fx: -34, fy: 162, tx: -4, ty: 12, delay: 1.65, duration: 2.55, size: 36, strideDelay: -0.1 },
];

const RACCOON_WALK_SPRITE = `${(typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/'}sprites/raccoon-walk.png`;

function CrawlingRaccoon({ size, strideDelay }: { size: number; strideDelay: number }) {
  return (
    <span
      className="county-intro-raccoon-body"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <img
        src={RACCOON_WALK_SPRITE}
        alt=""
        className="county-intro-raccoon-strip"
        style={{ animationDelay: `${strideDelay}s` }}
        draggable={false}
      />
    </span>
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
  difficultyTag,
  chapterStep,
  chapterLength,
  photo,
  onDone,
}: {
  levelNumber: number;
  county: string;
  stopName: string;
  tier: Tier;
  difficultyTag?: LevelDifficultyTag;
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

  const displayDifficulty = resolveDisplayDifficulty({
    difficultyTag,
    chapterStep,
    chapter: chapterLength > 0 ? 0 : -1,
    difficulty: { tier },
  });
  const tierClass = displayDifficulty.tierClass;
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
      aria-label={`Level ${levelNumber}, ${county}, ${displayDifficulty.label}: ${stopName}. Tap to start.`}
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
              {CREW.map((raccoon, index) => {
                const headingDeg =
                  Math.atan2(raccoon.ty - raccoon.fy, raccoon.tx - raccoon.fx) * (180 / Math.PI) + 90;
                return (
                  <span
                    key={index}
                    className="county-intro-bee county-intro-raccoon"
                    style={
                      {
                        '--fx': `${raccoon.fx}px`,
                        '--fy': `${raccoon.fy}px`,
                        '--tx': `${raccoon.tx}px`,
                        '--ty': `${raccoon.ty}px`,
                        '--angle': `${headingDeg.toFixed(1)}deg`,
                        '--delay': `${raccoon.delay}s`,
                        '--dur': `${raccoon.duration}s`,
                        '--size': `${raccoon.size}px`,
                      } as CSSProperties
                    }
                  >
                    <CrawlingRaccoon size={raccoon.size} strideDelay={raccoon.strideDelay} />
                  </span>
                );
              })}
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
              <DifficultyStampBadge
                tag={displayDifficulty.tag}
                size="md"
              />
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
