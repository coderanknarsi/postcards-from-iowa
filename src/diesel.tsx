/*
 * Honey Jars (internally stored as `diesel` to preserve player saves, Supabase schemas & analytics):
 * Prairie Honeybees fly on golden wildflower honey, and losing a road-trip level uses one jar.
 * Rules and numbers live in progress.ts (MAX_DIESEL, DIESEL_REFILL_MS, DIESEL_TANK_COST).
 */
import { useEffect, useState } from 'react';
import { Coins, Infinity as InfinityIcon, Tv, X } from 'lucide-react';
import {
  DIESEL_REFILL_MS,
  DIESEL_TANK_COST,
  formatCountdown,
  hasUnlimitedDiesel,
  MAX_DIESEL,
  settleDiesel,
  type Progress,
} from './progress';
import { OffersModal } from './OffersModal';
import { SponsorLockup, useLiveSponsors } from './SponsorLockup';
import { resolveFuelStopSponsor } from './sponsors';

/** Re-renders every `ms` so countdowns stay live. */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(timer);
  }, [ms]);
  return now;
}

export interface DieselStatus {
  cans: number;
  full: boolean;
  unlimited: boolean;
  /** Milliseconds until the next can (0 when full). */
  nextMs: number;
  /** Milliseconds until the tank is full (0 when full). */
  fullMs: number;
  unlimitedMs: number;
}

export function dieselStatus(progress: Progress, now: number): DieselStatus {
  const settled = settleDiesel(progress, now);
  const unlimited = hasUnlimitedDiesel(settled, now);
  const full = settled.diesel >= MAX_DIESEL;
  const nextMs = full || settled.dieselRefillAt === null ? 0 : Math.max(0, settled.dieselRefillAt - now);
  return {
    cans: settled.diesel,
    full,
    unlimited,
    nextMs,
    fullMs: full ? 0 : nextMs + (MAX_DIESEL - settled.diesel - 1) * DIESEL_REFILL_MS,
    unlimitedMs: unlimited ? settled.unlimitedDieselUntil - now : 0,
  };
}

/** Warm amber Prairie Honey Jar with a cozy cloth lid & twine tie. `count` is drawn on its label. */
export function DieselCan({ count, empty = false, size = 30 }: { count?: number | string; empty?: boolean; size?: number }) {
  const honeyTop = empty ? '#efe7d8' : '#ffd84d';
  const honeyDeep = empty ? '#d8ccb6' : '#ec9b12';
  const honeyRim = empty ? '#c2b49b' : '#c97806';
  const clothMain = empty ? '#d7cbb7' : '#fff3d1';
  const clothCheck = empty ? '#bfb199' : '#f0a83a';
  const line = empty ? '#9b8b70' : '#6e3f06';
  return (
    <svg className="diesel-can honey-jar" width={size} height={(size * 36) / 32} viewBox="0 0 32 36" aria-hidden="true">
      {/* Grounded jar base shadow */}
      <ellipse cx="16" cy="33.4" rx="10.2" ry="2.1" fill="rgba(78, 42, 6, 0.2)" />

      {/* Plump rounded glass jar body */}
      <path
        d="M8.5 11.5 H23.5 C26.2 13.4 27.2 16.5 27.2 21.5 V28.4 C27.2 31.6 24.8 33.5 21.4 33.5 H10.6 C7.2 33.5 4.8 31.6 4.8 28.4 V21.5 C4.8 16.5 5.8 13.4 8.5 11.5 Z"
        fill={honeyTop}
        stroke={line}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />

      {/* Rich golden-amber honey fill inside the glass */}
      <path
        d="M6.1 16.2 Q11 17.5 16 16.3 T25.9 16.2 V28.1 C25.9 30.6 24.0 32.1 21.2 32.1 H10.8 C8.0 32.1 6.1 30.6 6.1 28.1 Z"
        fill={honeyDeep}
      />

      {/* Deeper amber honey meniscus wave */}
      {!empty && (
        <path
          d="M6.2 16.2 Q11 14.9 16 16.2 T25.8 16.2"
          fill="none"
          stroke="#ffe98a"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      )}

      {/* Curved glass highlight along the left shoulder */}
      <path
        d="M8.4 14.6 C7.5 17.2 7.4 23.5 7.7 28.6"
        fill="none"
        stroke="rgba(255, 255, 255, 0.7)"
        strokeWidth="2"
        strokeLinecap="round"
      />

      {/* Subtle honey label band */}
      <rect
        x="7.6"
        y="18.2"
        width="16.8"
        height="10.2"
        rx="3.2"
        fill={empty ? 'rgba(255,255,255,0.34)' : 'rgba(255, 246, 214, 0.32)'}
        stroke={honeyRim}
        strokeWidth="0.9"
      />

      {/* Cozy gathered cloth lid cover + scalloped ruffle skirt */}
      <path
        d="M6.2 6.8 C6.2 3.8 9.8 2.2 16 2.2 C22.2 2.2 25.8 3.8 25.8 6.8 L27.2 10.6 C25.2 12.1 23.2 10.6 21.4 11.8 C19.6 12.9 17.8 11.0 16 12.0 C14.2 11.0 12.4 12.9 10.6 11.8 C8.8 10.6 6.8 12.1 4.8 10.6 Z"
        fill={clothMain}
        stroke={line}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Warm country gingham accent stripes on the cloth top */}
      <path
        d="M11 3.3 L10.2 10.7 M16 2.6 V11.2 M21 3.3 L21.8 10.7"
        stroke={clothCheck}
        strokeWidth="1.3"
        strokeLinecap="round"
        opacity="0.72"
      />

      {/* Snug twine cord & little bow around jar neck */}
      <rect x="7.4" y="8.4" width="17.2" height="2.4" rx="1.2" fill={empty ? '#b5a387' : '#b86b1b'} stroke={line} strokeWidth="1.1" />
      <circle cx="16" cy="9.6" r="1.35" fill={empty ? '#cbbba1' : '#e09132'} stroke={line} strokeWidth="0.9" />

      {count !== undefined && (
        <text
          x="16"
          y="26.6"
          textAnchor="middle"
          fontSize="14.5"
          fontWeight="700"
          fill="#fff"
          stroke="#6e3f06"
          strokeWidth="3.2"
          paintOrder="stroke"
          fontFamily="Fredoka, system-ui, sans-serif"
        >
          {count}
        </text>
      )}
    </svg>
  );
}

/** Top-bar pill: "5 FULL", "3 12:04" until the next honey jar, or unlimited time left. */
export function DieselPill({
  progress,
  overrideCans,
  rolling,
  gainBadge,
  onClick,
}: {
  progress: Progress;
  overrideCans?: number;
  rolling?: boolean;
  gainBadge?: number;
  onClick: () => void;
}) {
  const now = useNow(1000);
  const status = dieselStatus(progress, now);
  const shownCans = overrideCans !== undefined ? overrideCans : status.cans;
  const shownFull = shownCans >= MAX_DIESEL;
  const label = status.unlimited
    ? formatCountdown(status.unlimitedMs)
    : shownFull
      ? 'FULL'
      : formatCountdown(status.nextMs);
  return (
    <button
      data-reward-target="diesel"
      className={`diesel-pill ${shownCans === 0 && !status.unlimited ? 'is-empty' : ''} ${rolling ? 'is-rolling' : ''}`}
      onClick={onClick}
      aria-label={
        status.unlimited
          ? `Unlimited Honey for ${label}. Open Honey Jars.`
          : `${status.cans} of ${MAX_DIESEL} Honey Jars${status.full ? ', jars full' : `, next Honey Jar in ${label}`}. Open Refill Honey.`
      }
    >
      {status.unlimited ? (
        <span className="diesel-pill-infinite">
          <DieselCan />
          <InfinityIcon size={14} strokeWidth={3} />
        </span>
      ) : (
        <DieselCan count={shownCans} />
      )}
      <b>{label}</b>
      {gainBadge !== undefined && gainBadge > 0 && (
        <span className="hud-gain-pop hud-gain-diesel" aria-hidden="true">
          +{gainBadge}
        </span>
      )}
    </button>
  );
}

/** Honey Jars modal: jar count, refill countdown, and ways to refill honey. */
export function DieselSheet({
  progress,
  outOfDiesel,
  onWatchAd,
  onFillTank,
  onPlayDaily,
  onClose,
}: {
  progress: Progress;
  /** Opened because the player tried to start a level with zero Honey Jars. */
  outOfDiesel: boolean;
  onWatchAd: () => void;
  onFillTank: () => void;
  /** Offered when out of honey: the Daily Puzzle never needs honey. */
  onPlayDaily?: () => void;
  onClose: () => void;
}) {
  const now = useNow(1000);
  const status = dieselStatus(progress, now);
  const empty = status.cans === 0 && !status.unlimited;
  const sponsorBundle = useLiveSponsors();
  const fuelSponsor = resolveFuelStopSponsor(sponsorBundle, now);
  const [offersOpen, setOffersOpen] = useState(false);
  const fuelSponsorOffers = fuelSponsor
    ? sponsorBundle.offers.filter((o) => o.sponsorId === fuelSponsor.sponsorId)
    : [];
  return (
    <div className="overlay diesel-overlay" role="dialog" aria-modal="true" aria-labelledby="diesel-title">
      <div className="sheet diesel-sheet">
        <button className="sheet-close" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>
        <div className="sheet-badge diesel-badge">
          <DieselCan size={30} />
        </div>
        <h2 id="diesel-title">{empty && outOfDiesel ? 'Out of Honey!' : status.full ? 'Honey Jars' : 'Refill Honey'}</h2>
        <div className="diesel-tank" aria-label={`${status.cans} of ${MAX_DIESEL} Honey Jars`}>
          {Array.from({ length: MAX_DIESEL }, (_, index) => (
            <DieselCan key={index} empty={!status.unlimited && index >= status.cans} size={38} />
          ))}
        </div>
        <p className="sheet-sub diesel-status">
          {status.unlimited ? (
            <>
              <b>Unlimited Honey</b> for {formatCountdown(status.unlimitedMs)}
            </>
          ) : status.full ? (
            <>Honey Jars full. Your Prairie Honeybees are ready to fly!</>
          ) : (
            <>
              <span>
                Next Honey Jar in <b>{formatCountdown(status.nextMs)}</b>
              </span>
              <small>All jars full in {formatCountdown(status.fullMs)}</small>
            </>
          )}
        </p>
        {!status.full && !status.unlimited && (
          <div className="sheet-actions">
            <button className="chunky chunky-green" onClick={onWatchAd}>
              <Tv size={18} /> Watch an ad for +1 Honey Jar
            </button>
            <button className="chunky chunky-orange" onClick={onFillTank} disabled={progress.coins < DIESEL_TANK_COST}>
              <Coins size={18} /> Refill Honey for {DIESEL_TANK_COST} coins
            </button>
            {empty && onPlayDaily && (
              <button className="link-button" onClick={onPlayDaily}>
                Play the Daily Puzzle while you wait (no Honey needed)
              </button>
            )}
          </div>
        )}
        <SponsorLockup
          flight={fuelSponsor}
          surface="fuel_stop"
          variant="fuel-stop"
          offerCount={fuelSponsorOffers.length || sponsorBundle.offers.length}
          onOpenOffers={() => setOffersOpen(true)}
        />
        <p className="diesel-note">
          A lost road-trip level uses 1 Honey Jar, and 1 jar refills every {DIESEL_REFILL_MS / 60000} minutes. The Daily
          Puzzle and Neighbors&apos; Postcards are always free.
        </p>
      </div>
      {offersOpen && <OffersModal bundle={sponsorBundle} progress={progress} onClose={() => setOffersOpen(false)} />}
    </div>
  );
}
