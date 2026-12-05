import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import iowaMap from './iowa-map.json';
import type { Tier } from './game';

const MAP_W = iowaMap.width;
const MAP_H = iowaMap.height;
/** When the zoom/flock finishes and the card starts inviting a tap. */
const INTRO_MS = 2600;
const REDUCED_MOTION_MS = 400;
/** Ignore taps carried over from the previous screen. */
const TAP_GUARD_MS = 500;
const EXIT_MS = 260;

// Each bee starts off-screen around the edges and converges on the highlighted county.
const FLOCK: ReadonlyArray<{ x: number; y: number; delay: number; size: number }> = [
  { x: -120, y: -60, delay: 0.55, size: 22 },
  { x: 130, y: -80, delay: 0.62, size: 18 },
  { x: -140, y: 40, delay: 0.7, size: 20 },
  { x: 150, y: 30, delay: 0.66, size: 24 },
  { x: -90, y: 110, delay: 0.78, size: 17 },
  { x: 110, y: 120, delay: 0.84, size: 19 },
  { x: 10, y: -130, delay: 0.74, size: 16 },
  { x: -30, y: 140, delay: 0.9, size: 18 },
  { x: 160, y: -10, delay: 0.95, size: 15 },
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
 * Campaign level opener: the whole state of Iowa, then a zoom into this level's county while a flock of
 * honeybees flies in, followed by the level, county, and difficulty. Stays up until the player taps to start.
 */
export function CountyIntro({
  levelNumber,
  county,
  stopName,
  tier,
  chapterStep,
  chapterLength,
  onDone,
}: {
  levelNumber: number;
  county: string;
  stopName: string;
  tier: Tier;
  chapterStep: number;
  chapterLength: number;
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
  // Zoom so the county fills roughly a third of the map's width, centered in the frame.
  const zoomStyle = target
    ? ({
        '--cx': `${(target.cx / MAP_W) * 100}%`,
        '--cy': `${(target.cy / MAP_H) * 100}%`,
        '--zoom': 3.4,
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
      <div className="county-intro-title" aria-hidden="true">
        <span>Iowa</span>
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
            {target && (
              <path d={target.d} className="county-intro-target-glow" />
            )}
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
      <div className={`county-intro-card tier-${tierClass}`}>
        <span className="county-intro-level">Level {levelNumber}</span>
        <span className="county-intro-county-name">{county}</span>
        <span className="county-intro-meta">
          <span className="county-intro-tier">{tier}</span>
          <span>
            Stop {chapterStep} of {chapterLength}
          </span>
        </span>
        <span className="county-intro-stop">{stopName}</span>
        <span className="county-intro-skip">Tap to start</span>
      </div>
    </div>
  );
}
