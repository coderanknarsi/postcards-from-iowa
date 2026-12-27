/*
 * Sweet Corn lives/energy (internally stored as `diesel` to preserve player saves, Supabase schemas & analytics):
 * Raccoons road-trip on golden Iowa sweet corn, and losing a road-trip level uses one ear.
 * Rules and numbers live in progress.ts (MAX_DIESEL, DIESEL_REFILL_MS, DIESEL_TANK_COST).
 */
import { useEffect, useId, useState } from 'react';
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

/** Chunky, glossy golden-amber ear of Iowa Sweet Corn with fresh green husks. `count` sits over the cob. */
export function DieselCan({ count, empty = false, size = 30 }: { count?: number | string; empty?: boolean; size?: number }) {
  const uid = useId();
  const cobGradId = `corn-cob-${uid}`;
  const huskLeftId = `corn-hl-${uid}`;
  const huskRightId = `corn-hr-${uid}`;
  const shadowId = `corn-txt-sh-${uid}`;
  const line = empty ? '#8c7e68' : '#5c3108';
  const huskStroke = empty ? '#7f8776' : '#1f5414';
  const kernelGroove = empty ? '#c9bca5' : '#c8730a';

  return (
    <svg className="diesel-can sweet-corn" width={size} height={(size * 36) / 32} viewBox="0 0 32 36" aria-hidden="true">
      <defs>
        <linearGradient id={cobGradId} x1="0.18" y1="0.08" x2="0.88" y2="0.92">
          <stop offset="0%" stopColor={empty ? '#f5efe2' : '#fff282'} />
          <stop offset="38%" stopColor={empty ? '#e3d8c3' : '#ffc524'} />
          <stop offset="78%" stopColor={empty ? '#d0c2a9' : '#eb930e'} />
          <stop offset="100%" stopColor={empty ? '#baa98c' : '#c46b06'} />
        </linearGradient>
        <linearGradient id={huskLeftId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={empty ? '#cfd4c7' : '#85e056'} />
          <stop offset="55%" stopColor={empty ? '#b5bca9' : '#4bae2d'} />
          <stop offset="100%" stopColor={empty ? '#98a08c' : '#2d7a1d'} />
        </linearGradient>
        <linearGradient id={huskRightId} x1="1" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={empty ? '#c9cfc1' : '#74d647'} />
          <stop offset="55%" stopColor={empty ? '#adb5a2' : '#3f9c25'} />
          <stop offset="100%" stopColor={empty ? '#8e9782' : '#256917'} />
        </linearGradient>
        <filter id={shadowId} x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="1.2" stdDeviation="0.9" floodColor="#3b1803" floodOpacity="0.65" />
        </filter>
      </defs>

      {/* Soft grounded shadow */}
      <ellipse cx="16" cy="33.8" rx="9.4" ry="2" fill="rgba(78, 42, 6, 0.22)" />

      {/* Back green husk tips framing the cob */}
      <path
        d="M9.6 25.5 C5.4 20.5 4.8 14.5 7.4 10.6 C8.4 14.5 9.8 17.5 11.4 21 Z"
        fill={empty ? '#a9b19e' : '#388e22'}
        stroke={huskStroke}
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path
        d="M22.4 25.5 C26.6 20.5 27.2 14.5 24.6 10.6 C23.6 14.5 22.2 17.5 20.6 21 Z"
        fill={empty ? '#a9b19e' : '#2f7f1c'}
        stroke={huskStroke}
        strokeWidth="1.2"
        strokeLinejoin="round"
      />

      {/* Plump tapered ear of golden Iowa sweet corn */}
      <path
        d="M16 2.2 C20.8 2.2 24.1 6.8 24.2 14.6 C24.3 22.2 21.8 29.2 16 30.2 C10.2 29.2 7.7 22.2 7.8 14.6 C7.9 6.8 11.2 2.2 16 2.2 Z"
        fill={`url(#${cobGradId})`}
        stroke={line}
        strokeWidth="1.65"
        strokeLinejoin="round"
      />

      {/* Staggered sweet-corn kernel rows + warm shading */}
      <g stroke={kernelGroove} strokeWidth="0.95" strokeLinecap="round" opacity={empty ? 0.52 : 0.78} fill="none">
        {/* Vertical kernel columns */}
        <path d="M12.4 4.2 C11.4 11 11.3 19 12.1 26.2" />
        <path d="M16 3.2 V27.4" />
        <path d="M19.6 4.2 C20.6 11 20.7 19 19.9 26.2" />
        {/* Horizontal kernel ribs */}
        <path d="M10.1 8.4 Q16 9.8 21.9 8.4" />
        <path d="M8.9 13.0 Q16 14.5 23.1 13.0" />
        <path d="M8.6 17.6 Q16 19.1 23.4 17.6" />
        <path d="M9.1 22.1 Q16 23.4 22.9 22.1" />
      </g>

      {/* Glossy top-left specular highlights across upper kernels */}
      {!empty && (
        <g fill="rgba(255, 255, 255, 0.78)">
          <ellipse cx="13.5" cy="6.1" rx="1.25" ry="1.65" transform="rotate(-14 13.5 6.1)" />
          <ellipse cx="11.2" cy="10.7" rx="1.1" ry="1.65" transform="rotate(-10 11.2 10.7)" />
          <ellipse cx="14.2" cy="10.9" rx="1.05" ry="1.5" />
          <ellipse cx="10.7" cy="15.4" rx="0.95" ry="1.45" />
          <ellipse cx="14.0" cy="15.7" rx="0.9" ry="1.35" opacity="0.65" />
        </g>
      )}

      {/* Fresh peeled green husks cradling the base of the ear */}
      <path
        d="M16 33.4 C10.4 32.8 5.2 28.4 3.4 20.2 C6.8 21.4 10.8 23.8 14.8 28.6 Z"
        fill={`url(#${huskLeftId})`}
        stroke={huskStroke}
        strokeWidth="1.45"
        strokeLinejoin="round"
      />
      <path
        d="M16 33.4 C21.6 32.8 26.8 28.4 28.6 20.2 C25.2 21.4 21.2 23.8 17.2 28.6 Z"
        fill={`url(#${huskRightId})`}
        stroke={huskStroke}
        strokeWidth="1.45"
        strokeLinejoin="round"
      />
      {/* Front center husk collar + cute stem nub */}
      <path
        d="M10.4 26.6 Q16 29.8 21.6 26.6 L18.2 32.8 Q16 34 13.8 32.8 Z"
        fill={`url(#${huskLeftId})`}
        stroke={huskStroke}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      {!empty && (
        <path
          d="M5.6 22.5 C7.6 24.4 10.4 26.4 13.2 28.6"
          fill="none"
          stroke="rgba(220, 255, 185, 0.72)"
          strokeWidth="1.15"
          strokeLinecap="round"
        />
      )}

      {count !== undefined && (
        <text
          x="16"
          y="23.5"
          textAnchor="middle"
          fontSize="14.5"
          fontWeight="700"
          fill="#ffffff"
          stroke="#4a2204"
          strokeWidth="4.2"
          strokeLinejoin="round"
          paintOrder="stroke"
          filter={`url(#${shadowId})`}
          fontFamily="Fredoka, system-ui, sans-serif"
        >
          {count}
        </text>
      )}
    </svg>
  );
}

/** Top-bar pill: "5 FULL", "3 12:04" until the next sweet corn, or unlimited time left. */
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
          ? `Unlimited Sweet Corn for ${label}. Open Sweet Corn.`
          : `${status.cans} of ${MAX_DIESEL} Sweet Corn${status.full ? ', basket full' : `, next Sweet Corn in ${label}`}. Open Refill Sweet Corn.`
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

/** Sweet Corn modal: ear count, refill countdown, and ways to refill sweet corn. */
export function DieselSheet({
  progress,
  outOfDiesel,
  onWatchAd,
  onFillTank,
  onPlayDaily,
  onClose,
}: {
  progress: Progress;
  /** Opened because the player tried to start a level with zero Sweet Corn. */
  outOfDiesel: boolean;
  onWatchAd: () => void;
  onFillTank: () => void;
  /** Offered when out of sweet corn: the Daily Puzzle never needs sweet corn. */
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
        <h2 id="diesel-title">{empty && outOfDiesel ? 'Out of Sweet Corn!' : status.full ? 'Sweet Corn' : 'Refill Sweet Corn'}</h2>
        <div className="diesel-tank" aria-label={`${status.cans} of ${MAX_DIESEL} Sweet Corn`}>
          {Array.from({ length: MAX_DIESEL }, (_, index) => (
            <DieselCan key={index} empty={!status.unlimited && index >= status.cans} size={38} />
          ))}
        </div>
        <p className="sheet-sub diesel-status">
          {status.unlimited ? (
            <>
              <b>Unlimited Sweet Corn</b> for {formatCountdown(status.unlimitedMs)}
            </>
          ) : status.full ? (
            <>Sweet Corn basket full. Your raccoons are ready to roll!</>
          ) : (
            <>
              <span>
                Next Sweet Corn in <b>{formatCountdown(status.nextMs)}</b>
              </span>
              <small>Basket full in {formatCountdown(status.fullMs)}</small>
            </>
          )}
        </p>
        {!status.full && !status.unlimited && (
          <div className="sheet-actions">
            <button className="chunky chunky-green" onClick={onWatchAd}>
              <Tv size={18} /> Watch an ad for +1 Sweet Corn
            </button>
            <button className="chunky chunky-orange" onClick={onFillTank} disabled={progress.coins < DIESEL_TANK_COST}>
              <Coins size={18} /> Refill Sweet Corn for {DIESEL_TANK_COST} coins
            </button>
            {empty && onPlayDaily && (
              <button className="link-button" onClick={onPlayDaily}>
                Play the Weekly Puzzle while you wait (no Sweet Corn needed)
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
          A lost road-trip level uses 1 Sweet Corn, and 1 ear refills every {DIESEL_REFILL_MS / 60000} minutes. The Weekly
          Puzzle and Neighbors&apos; Postcards are always free.
        </p>
      </div>
      {offersOpen && <OffersModal bundle={sponsorBundle} progress={progress} onClose={() => setOffersOpen(false)} />}
    </div>
  );
}
