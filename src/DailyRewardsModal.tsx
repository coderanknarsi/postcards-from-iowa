import { Check, Clapperboard, Gift, Lock, Sparkles, X } from 'lucide-react';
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
      {/* Red jerrycan / heart-fuel emblem with golden infinity badge */}
      <rect x="12" y="16" width="32" height="38" rx="8" fill="#d93b2b" stroke="#6b2414" strokeWidth="2.6" />
      <path d="M18 16 V10 H31 V16" fill="none" stroke="#6b2414" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="17" y="23" width="22" height="22" rx="4" fill="#f25d49" />
      <path d="M22 28 L34 40 M34 28 L22 40" stroke="#b92d1e" strokeWidth="2.6" strokeLinecap="round" />
      {/* Golden infinity pill */}
      <circle cx="45" cy="41" r="14" fill="#ffd447" stroke="#6b3410" strokeWidth="2.5" />
      <path
        d="M39.5 41c-1.8 0-3.2-1.4-3.2-3s1.4-3 3.2-3c2.1 0 3.7 2.2 5.5 6 1.8-3.8 3.4-6 5.5-6 1.8 0 3.2 1.4 3.2 3s-1.4 3-3.2 3c-2.1 0-3.7-2.2-5.5-6-1.8 3.8-3.4 6-5.5 6z"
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
        <Gift size={24} strokeWidth={2.4} />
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
                ? 'Unlimited Diesel'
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
          Fair Play: Daily Rewards grant Coins, Boosters &amp; Diesel (0 Pop Cans) so Prize Boards stay 100% puzzle
          skill.
        </p>
      </div>
    </div>
  );
}
