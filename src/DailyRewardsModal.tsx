import { Check, Clapperboard, Lock, Sparkles, X } from 'lucide-react';
import { BOOSTER_ICONS, boosterById, type BoosterId } from './boosters';
import { useNow } from './diesel';
import {
  currentDailyRewardStep,
  DAILY_REWARD_TIERS,
  type DailyRewardTier,
  type Progress,
} from './progress';
import { dailyResetRemainingMs, formatPeriodCountdown } from './xp';

function UnlimitedDieselArt() {
  return (
    <svg className="daily-tier-svg" viewBox="0 0 64 64" aria-hidden="true">
      {/* Warm amber Prairie Honey Jar with cozy cloth lid & golden infinity badge */}
      <path
        d="M16 21 H38 C42.2 24 43.8 28.5 43.8 36 V46.5 C43.8 51.2 40.2 54 35.2 54 H18.8 C13.8 54 10.2 51.2 10.2 46.5 V36 C10.2 28.5 11.8 24 16 21 Z"
        fill="#ffd84d"
        stroke="#6b3410"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M12.2 29 Q20 31.2 27 29.2 T41.8 29 V46 C41.8 49.8 38.8 51.8 34.8 51.8 H19.2 C15.2 51.8 12.2 49.8 12.2 46 Z"
        fill="#ea9612"
      />
      <path d="M15.4 26 C14.2 30.5 14 40 14.5 47" fill="none" stroke="rgba(255,255,255,0.72)" strokeWidth="2.8" strokeLinecap="round" />
      <path
        d="M13 13.5 C13 9.2 18.2 7 27 7 C35.8 7 41 9.2 41 13.5 L43.2 19.2 C40.2 21.4 37.2 19.2 34.6 20.8 C32 22.4 29.5 19.8 27 21.2 C24.5 19.8 22 22.4 19.4 20.8 C16.8 19.2 13.8 21.4 10.8 19.2 Z"
        fill="#fff3d1"
        stroke="#6b3410"
        strokeWidth="2.3"
        strokeLinejoin="round"
      />
      <rect x="14.5" y="16" width="25" height="3.6" rx="1.8" fill="#b86b1b" stroke="#6b3410" strokeWidth="1.6" />
      {/* Golden infinity pill */}
      <circle cx="46" cy="43" r="13.5" fill="#ffd447" stroke="#6b3410" strokeWidth="2.5" />
      <path
        d="M40.8 43c-1.7 0-3.1-1.3-3.1-2.9s1.4-2.9 3.1-2.9c2 0 3.5 2.1 5.2 5.8 1.7-3.7 3.2-5.8 5.2-5.8 1.7 0 3.1 1.3 3.1 2.9S53 43 51.2 43c-2 0-3.5-2.1-5.2-5.8-1.7 3.7-3.2 5.8-5.2 5.8z"
        fill="none"
        stroke="#6b3410"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CoinStackArt({ tier }: { tier: number }) {
  return (
    <svg className="daily-tier-svg" viewBox="0 0 64 64" aria-hidden="true">
      {tier >= 2 && (
        <>
          <ellipse cx="22" cy="44" rx="13" ry="6" fill="#c98512" stroke="#6b380d" strokeWidth="2" />
          <ellipse cx="22" cy="40" rx="13" ry="6" fill="#ffc938" stroke="#6b380d" strokeWidth="2" />
        </>
      )}
      {tier >= 4 && (
        <>
          <ellipse cx="43" cy="45" rx="12" ry="5.5" fill="#c98512" stroke="#6b380d" strokeWidth="2" />
          <ellipse cx="43" cy="41" rx="12" ry="5.5" fill="#ffd85e" stroke="#6b380d" strokeWidth="2" />
        </>
      )}
      <circle cx="33" cy="31" r="16" fill="#c98512" stroke="#6b380d" strokeWidth="2.4" />
      <circle cx="33" cy="28.5" r="16" fill="#ffc938" stroke="#6b380d" strokeWidth="2.4" />
      <circle cx="33" cy="28.5" r="11.5" fill="#ffe17d" stroke="#df9b18" strokeWidth="1.6" />
      <path
        d="M33 20.5l2.3 4.8 5.2.6-3.9 3.6 1.1 5.2-4.7-2.7-4.7 2.7 1.1-5.2-3.9-3.6 5.2-.6z"
        fill="#ea9e15"
      />
    </svg>
  );
}

function TierArtwork({
  tier,
  claimed,
  lastGrantedBooster,
}: {
  tier: DailyRewardTier;
  claimed: boolean;
  lastGrantedBooster: BoosterId | null;
}) {
  if (tier.kind === 'unlimited_diesel') {
    return <UnlimitedDieselArt />;
  }
  if (tier.kind === 'booster') {
    const shownId: BoosterId = claimed && lastGrantedBooster ? lastGrantedBooster : 'extraSlot';
    const BoosterIcon = BOOSTER_ICONS[shownId];
    return (
      <span className="daily-tier-booster">
        <BoosterIcon />
      </span>
    );
  }
  return <CoinStackArt tier={tier.step} />;
}

function GiftMedallionSvg() {
  return (
    <svg className="daily-gift-svg" viewBox="0 0 64 64" width="56" height="56" aria-hidden="true">
      <defs>
        <radialGradient id="giftMedallionBg" cx="50%" cy="32%" r="68%">
          <stop offset="0%" stopColor="#fffdf4" />
          <stop offset="68%" stopColor="#fde6b6" />
          <stop offset="100%" stopColor="#ebb865" />
        </radialGradient>
        <linearGradient id="giftBoxRed" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f05a3a" />
          <stop offset="100%" stopColor="#b92616" />
        </linearGradient>
        <linearGradient id="giftRibbonGold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff099" />
          <stop offset="100%" stopColor="#e5940c" />
        </linearGradient>
      </defs>
      {/* Cream-and-amber circular medallion */}
      <circle cx="32" cy="32" r="29" fill="#fff6df" stroke="#9b5b26" strokeWidth="2.4" />
      <circle cx="32" cy="32" r="24.5" fill="url(#giftMedallionBg)" stroke="#d9912b" strokeWidth="1.6" />
      {/* Ribbon bow loops */}
      <path
        d="M 32 23 C 27 14 19 15.5 21 21 C 22.5 24 27.5 24 32 23 Z"
        fill="url(#giftRibbonGold)"
        stroke="#7c3d08"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M 32 23 C 37 14 45 15.5 43 21 C 41.5 24 36.5 24 32 23 Z"
        fill="url(#giftRibbonGold)"
        stroke="#7c3d08"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Box base */}
      <rect x="19" y="29" width="26" height="19" rx="3.5" fill="url(#giftBoxRed)" stroke="#6e160c" strokeWidth="1.8" />
      {/* Box lid */}
      <rect x="16.5" y="22.5" width="31" height="7.5" rx="3" fill="#ff734f" stroke="#6e160c" strokeWidth="1.8" />
      {/* Vertical gold ribbon */}
      <rect x="29" y="22.5" width="6" height="25.5" fill="url(#giftRibbonGold)" stroke="#7c3d08" strokeWidth="1.3" />
      {/* Center knot */}
      <circle cx="32" cy="23" r="3" fill="#ffe678" stroke="#7c3d08" strokeWidth="1.4" />
      {/* Warm sparkle accents */}
      <circle cx="15" cy="18" r="1.8" fill="#ffffff" />
      <circle cx="49" cy="20" r="1.5" fill="#fff3b0" />
    </svg>
  );
}

export function DailyRewardsButton({
  hasUnclaimed,
  hasFree,
  hasSponsorAbove,
  onClick,
}: {
  hasUnclaimed: boolean;
  hasFree: boolean;
  hasSponsorAbove?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`daily-gift-pin ${hasFree ? 'has-free' : ''} ${hasSponsorAbove ? 'has-sponsor-above' : ''}`}
      onClick={onClick}
      aria-label={
        hasFree
          ? 'Daily Rewards: free daily gift ready to claim!'
          : hasUnclaimed
            ? 'Daily Rewards: bonus rewards available'
            : 'Daily Rewards: all claimed for today'
      }
    >
      <span className="daily-gift-emblem">
        <GiftMedallionSvg />
        {hasUnclaimed && (
          <span className="daily-gift-alert" aria-hidden="true">
            !
          </span>
        )}
      </span>
      <span className="daily-gift-label">{hasFree ? 'Free Gift!' : 'Daily Gift'}</span>
    </button>
  );
}

export function DailyRewardsModal({
  progress,
  claiming,
  lastGrantedBooster,
  onClaim,
  onClose,
}: {
  progress: Progress;
  claiming: boolean;
  lastGrantedBooster: BoosterId | null;
  onClaim: () => void;
  onClose: () => void;
}) {
  const now = useNow(10_000);
  const claimedStep = currentDailyRewardStep(progress, now);
  const resetMs = dailyResetRemainingMs(now);
  const allClaimed = claimedStep >= DAILY_REWARD_TIERS.length;

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="daily-rewards-title" onClick={onClose}>
      <div className="daily-rewards-modal" onClick={(e) => e.stopPropagation()}>
        <div className="daily-rewards-ribbon-wrap">
          <div className="daily-rewards-ribbon">
            <h2 id="daily-rewards-title">Daily Rewards</h2>
          </div>
          <button
            type="button"
            className="sheet-close daily-rewards-close"
            onClick={onClose}
            aria-label="Close Daily Rewards"
          >
            <X size={18} strokeWidth={3} />
          </button>
        </div>

        <p className="daily-rewards-sub">
          {allClaimed ? (
            <>
              <Sparkles size={14} /> All claimed today! Next gifts in <b>{formatPeriodCountdown(resetMs)}</b> (CT)
            </>
          ) : (
            <>
              Claim in order · Resets in <b>{formatPeriodCountdown(resetMs)}</b> (CT)
            </>
          )}
        </p>

        <div className="daily-ladder" role="list" aria-label="Daily reward steps">
          {DAILY_REWARD_TIERS.map((tier, idx) => {
            const isClaimed = idx < claimedStep;
            const isCurrent = idx === claimedStep;
            const isLocked = idx > claimedStep;
            const isLast = idx === DAILY_REWARD_TIERS.length - 1;

            const valueDisplay =
              tier.kind === 'unlimited_diesel'
                ? `${tier.amount}m`
                : tier.kind === 'booster'
                  ? isClaimed && lastGrantedBooster
                    ? boosterById(lastGrantedBooster).name
                    : '1 Booster'
                  : tier.amount.toLocaleString();

            const subCaption =
              tier.kind === 'unlimited_diesel'
                ? 'Unlimited Honey'
                : tier.kind === 'booster'
                  ? 'Random Unlocked'
                  : 'Coins';

            return (
              <div
                key={tier.step}
                role="listitem"
                className={`daily-ladder-row ${isClaimed ? 'is-claimed' : ''} ${isCurrent ? 'is-current' : ''} ${isLocked ? 'is-locked' : ''}`}
              >
                <div className="daily-track-col" aria-hidden="true">
                  <span className={`daily-track-node ${isClaimed ? 'done' : isCurrent ? 'active' : ''}`}>
                    {isClaimed ? <Check size={14} strokeWidth={3.2} /> : idx + 1}
                  </span>
                  {!isLast && <span className={`daily-track-line ${idx < claimedStep ? 'done' : ''}`} />}
                </div>

                <div className="daily-tier-card">
                  {!tier.requiresAd && <span className="daily-free-tag">DAILY FREE</span>}

                  <div className="daily-tier-prize">
                    <TierArtwork tier={tier} claimed={isClaimed} lastGrantedBooster={lastGrantedBooster} />
                    <div className="daily-tier-text">
                      <b>{valueDisplay}</b>
                      <span>{subCaption}</span>
                    </div>
                  </div>

                  {isClaimed ? (
                    <span className="daily-claimed-pill" aria-label="Claimed">
                      <Check size={16} strokeWidth={3} /> Done
                    </span>
                  ) : isCurrent ? (
                    <button
                      type="button"
                      className="daily-claim-btn is-ready"
                      disabled={claiming}
                      onClick={onClaim}
                    >
                      {tier.requiresAd && <Clapperboard size={15} />}
                      <span>{claiming ? 'Loading…' : 'Claim'}</span>
                    </button>
                  ) : (
                    <button type="button" className="daily-claim-btn is-locked" disabled aria-disabled="true">
                      <Clapperboard size={14} />
                      <span>Claim</span>
                      <span className="daily-btn-lock" aria-hidden="true">
                        <Lock size={11} strokeWidth={2.8} />
                      </span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <p className="daily-fairplay-note">
          Fair Play: Daily Rewards grant Coins, Boosters &amp; Honey Jars (0 Pop Cans) so Prize Boards stay 100% puzzle
          skill.
        </p>
      </div>
    </div>
  );
}
