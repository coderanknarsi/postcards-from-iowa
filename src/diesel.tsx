/*
 * Diesel: the game's lives. Tilly's tractors run on diesel, and losing a road-trip level burns one can.
 * Rules and numbers live in progress.ts (MAX_DIESEL, DIESEL_REFILL_MS, DIESEL_TANK_COST).
 */
import { useEffect, useState } from 'react';
import { Coins, Fuel, Infinity as InfinityIcon, Tv, X } from 'lucide-react';
import {
  DIESEL_REFILL_MS,
  DIESEL_TANK_COST,
  formatCountdown,
  hasUnlimitedDiesel,
  MAX_DIESEL,
  previewAdWatchXp,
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

/** A yellow diesel jerry can (yellow is the US color for diesel). `count` is drawn on its side. */
export function DieselCan({ count, empty = false, size = 30 }: { count?: number | string; empty?: boolean; size?: number }) {
  const body = empty ? '#e9dfcd' : '#ffcd2e';
  const shade = empty ? '#cfc2aa' : '#e8a30c';
  const line = empty ? '#a8987c' : '#7a4a00';
  return (
    <svg className="diesel-can" width={size} height={(size * 36) / 32} viewBox="0 0 32 36" aria-hidden="true">
      <path d="M9 6h12.5L27 11.5V32a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V10z" fill={shade} />
      <path d="M9 4h12.5L27 9.5V30a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V8z" fill={body} stroke={line} strokeWidth="1.6" strokeLinejoin="round" />
      <rect x="8.5" y="0.9" width="9" height="5.6" rx="2.2" fill="none" stroke={line} strokeWidth="2" />
      <rect x="22.2" y="1" width="5" height="4.2" rx="1.2" fill={empty ? '#b8ab92' : '#3d3d3d'} transform="rotate(45 24.7 3.1)" />
      <path d="M8.5 12.5 22.5 28.5M22.5 12.5 8.5 28.5" stroke={shade} strokeWidth="2.6" strokeLinecap="round" opacity=".8" />
      <rect x="7.5" y="11" width="16.5" height="19" rx="2.5" fill="none" stroke={shade} strokeWidth="1.4" opacity=".9" />
      {count !== undefined && (
        <text
          x="16"
          y="25.5"
          textAnchor="middle"
          fontSize="15"
          fontWeight="700"
          fill="#fff"
          stroke="#7a4a00"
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

/** Top-bar pill: "5 FULL", "3 12:04" until the next can, or unlimited time left. */
export function DieselPill({ progress, onClick }: { progress: Progress; onClick: () => void }) {
  const now = useNow(1000);
  const status = dieselStatus(progress, now);
  const label = status.unlimited ? formatCountdown(status.unlimitedMs) : status.full ? 'FULL' : formatCountdown(status.nextMs);
  return (
    <button
      className={`diesel-pill ${status.cans === 0 && !status.unlimited ? 'is-empty' : ''}`}
      onClick={onClick}
      aria-label={
        status.unlimited
          ? `Unlimited diesel for ${label}. Open fuel stop.`
          : `${status.cans} of ${MAX_DIESEL} diesel${status.full ? ', tank full' : `, next diesel in ${label}`}. Open fuel stop.`
      }
    >
      {status.unlimited ? (
        <span className="diesel-pill-infinite">
          <DieselCan />
          <InfinityIcon size={14} strokeWidth={3} />
        </span>
      ) : (
        <DieselCan count={status.cans} />
      )}
      <b>{label}</b>
    </button>
  );
}

/** Fuel stop: tank status, refill countdown, and ways to top up. */
export function DieselSheet({
  progress,
  outOfDiesel,
  onWatchAd,
  onFillTank,
  onPlayDaily,
  onClose,
}: {
  progress: Progress;
  /** Opened because the player tried to start a level with an empty tank. */
  outOfDiesel: boolean;
  onWatchAd: () => void;
  onFillTank: () => void;
  /** Offered when out of diesel: the Daily Puzzle never needs diesel. */
  onPlayDaily?: () => void;
  onClose: () => void;
}) {
  const now = useNow(1000);
  const status = dieselStatus(progress, now);
  const empty = status.cans === 0 && !status.unlimited;
  const adPopCans = previewAdWatchXp(progress, now);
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
          <Fuel size={28} />
        </div>
        <h2 id="diesel-title">{empty && outOfDiesel ? 'Out of Diesel!' : 'Fuel Stop'}</h2>
        <div className="diesel-tank" aria-label={`${status.cans} of ${MAX_DIESEL} diesel`}>
          {Array.from({ length: MAX_DIESEL }, (_, index) => (
            <DieselCan key={index} empty={!status.unlimited && index >= status.cans} size={38} />
          ))}
        </div>
        <p className="sheet-sub diesel-status">
          {status.unlimited ? (
            <>
              <b>Unlimited diesel</b> for {formatCountdown(status.unlimitedMs)}
            </>
          ) : status.full ? (
            <>Tank's full. Tilly's ready to roll!</>
          ) : (
            <>
              <span>
                Next diesel in <b>{formatCountdown(status.nextMs)}</b>
              </span>
              <small>Full tank in {formatCountdown(status.fullMs)}</small>
            </>
          )}
        </p>
        {!status.full && !status.unlimited && (
          <div className="sheet-actions">
            <button className="chunky chunky-green" onClick={onWatchAd}>
              <Tv size={18} /> Watch ad · +1 diesel{adPopCans > 0 ? ` · +${adPopCans} Pop Cans` : ''}
            </button>
            <button className="chunky chunky-orange" onClick={onFillTank} disabled={progress.coins < DIESEL_TANK_COST}>
              <Coins size={18} /> Fill the tank · {DIESEL_TANK_COST} coins
            </button>
            {empty && onPlayDaily && (
              <button className="link-button" onClick={onPlayDaily}>
                Play the Daily Puzzle while you wait (no diesel needed)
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
          A lost road-trip level uses 1 diesel, and 1 diesel refills every {DIESEL_REFILL_MS / 60000} minutes. The Daily
          Puzzle and Neighbors' Postcards are always free.
        </p>
      </div>
      {offersOpen && <OffersModal bundle={sponsorBundle} progress={progress} onClose={() => setOffersOpen(false)} />}
    </div>
  );
}
