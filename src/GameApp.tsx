import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type CSSProperties } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import {
  ArrowRight,
  Camera,
  Coins,
  Eye,
  FastForward,
  Home as HomeIcon,
  Lock,
  MapPin,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Timer,
  Tv,
  User,
  Wrench,
  X,
} from 'lucide-react';
import {
  activeLevel,
  canHarvestColor,
  canPickUpSlot,
  CHAPTERS,
  createCompetitiveClock,
  createGame,
  gameReducer,
  isBlockKeyLocked,
  isComplete,
  isJam,
  LEVELS,
  MAX_SLOTS,
  remainingFrozenCount,
  remainingKeys,
  remainingPollen,
  REVIVE_COIN_COST,
  scoreLevelClear,
  supplyBundleSize,
  totalRemainingTiles,
  totalRemainingWorkUnits,
  type CompetitiveClockState,
  type GameAction,
  type GameState,
  type Level,
} from './game';
import { computeBoardProgress, Cube, cubeVars, GameBoard, HitchLinks, SlotTornadoLayer } from './BoardRenderer';
import { GameplayMilestone } from './GameplayMilestone';
import {
  createMilestoneState,
  dismissActiveMilestone,
  evaluateMilestoneTransition,
  isMilestoneSuppressed,
  MILESTONE_DURATION_MS,
  type GameplayMilestoneState,
  type MilestoneThreshold,
} from './milestoneState';
import { NeighborPostcardCard, photoUrl } from './Postcard';
import { CleanWaterPassCard, HomeScreen, WELCOME_INTRO_FEATURE, type HomeHarvestDrop } from './HomeView';
import { AuthorPostcardsModal } from './CommunitySheets';
import { DieselCan, DieselSheet, dieselStatus } from './diesel';
import {
  cachedFeatured,
  featuredForWeek,
  featuredKey,
  featuredLevel,
  formatWeekRange,
  loadFeatured,
  weeklyFallbackLevel,
  type FeaturedPuzzle,
} from './featured';
import {
  cachedCommunityPhotos,
  formatCommunityCountyLabel,
  loadCommunityPhotos,
  mergeCommunityWithFeatured,
  pickRoadsideSnapshot,
  type CommunityPhoto,
  type RoadsideSnapshotMatch,
} from './communityPhotos';
import { highestBadgeForPublicAuthor } from './contributorBadges';
import { neighborDisplayName } from './neighborThanks';
import { deleteRemotePlayerData, leaderboardService, type PrizeAward } from './leaderboard';
import {
  initAnalytics,
  resetAnalyticsIdentity,
  trackAppBackgrounded,
  trackAppOpened,
  trackCommunityPostcardViewed,
  trackCountyFinaleCompleted,
  trackCurrencyEarned,
  trackCurrencySpent,
  trackDailyMailClaimed,
  trackDailyMissionClaimed,
  trackDailyPuzzleCompleted,
  trackDailyRewardClaimed,
  trackEvent,
  trackGameResumed,
  trackLevelCompleted,
  trackLevelFailed,
  trackLevelStarted,
  trackNextLevelStarted,
  trackSeasonalCollectionCompleted,
  trackSeasonalCollectionStarted,
  trackSeasonalPostcardCleared,
  trackShowdownCompleted,
  trackShowdownStarted,
  trackWardrobeEquipped,
  trackWeeklyRoadTripClaimed,
  type TrackedLevelMode,
} from './analytics';
import {
  getExperimentConfig,
  initExperiments,
  resetExperimentCache,
  type SafeExperimentConfig,
} from './experiments';
import { computeMasteryTier, computePassportOverview, getCountyStamp } from './countyStamps';
import { RaccoonCompanion } from './RaccoonCompanion';
import {
  equipIowaChampionOutfit,
  equipWardrobeItem,
  loadPassportState,
  RACCOON_WARDROBE_CATALOG,
  recordCountyCompletionTimestamp,
  recordPermanentSeal,
  resetPassportState,
  resolveEffectiveWardrobe,
  savePassportState,
  unlockSeasonalCosmetic,
  type PassportPersistenceState,
} from './raccoonWardrobe';
import {
  buildSeasonalPlayableLevel,
  cachedPublishedSeasonalCollections,
  earnedSeasonalStampIds,
  getSeasonalCollectionRecord,
  loadPublishedSeasonalCollections,
  loadSeasonalProgress,
  recordSeasonalCollectionMetric,
  recordSeasonalPostcardClear,
  resetSeasonalProgress,
  resolveEffectiveSeasonalStatus,
  saveSeasonalProgress,
  type SeasonalCollection,
  type SeasonalPostcardItem,
  type SeasonalProgressState,
} from './seasonalCollections';
import { checkSupporterPass, initBilling, isBillingSimulated, onSupporterPassChange } from './billing';
import { PopCan } from './PopCan';
import { OfficialRulesModal, type RanksSubTab } from './RanksTab';
import { buildReplayProof } from './replayProof';
import {
  clearActiveRunCheckpoint,
  loadActiveRunCheckpoint,
  saveActiveRunCheckpoint,
  type ActiveRunCheckpoint,
  type ActiveRunStatus,
  type ResumableRunMode,
} from './runPersistence';
import { CountyIntro } from './CountyIntro';
import {
  didPlayerWinShowdown,
  formatShowdownTime,
  ghostRunResult,
  matchShowdownDuel,
  SHOWDOWN_STREAK_LADDER,
  syncShowdownResultToCloud,
  type ActiveShowdownMatch,
  type ShowdownRunResult,
} from './showdown';
import {
  claimServerPhotoReward,
  getOrCreatePublicAuthorKey,
  retryPendingSubmissions,
} from './submissions';
import { pruneStaleFavorites } from './postcardFavorites';
import { rankForPopCans } from './xp';
import {
  activeInviteCode,
  addShowdownTickets,
  applyNeighborInviteCode,
  buyShowdownTicketWithCoins,
  canStartShowdown,
  chapterOf,
  claimNextDailyReward,
  clearProgress,
  currentDailyRewardStep,
  DAILY_REWARD_TIERS,
  markDailyRewardsAutoShown,
  MAX_SHOWDOWN_TICKETS,
  reconcileInviterReferrals,
  recordNextStateVote,
  recordShowdownOutcome,
  settleShowdown,
  SHOWDOWN_TICKET_COIN_COST,
  spendShowdownTicket,
  currentLevelId,
  currentWeekKey,
  defaultProgress,
  effectiveSpeedSetting,
  levelById,
  loadProgress,
  nextLevelId,
  photoSubmissionReward,
  reconcilePhotoSubmissionXp,
  REFERRAL_REWARD_COINS,
  addDiesel,
  canStartWithDiesel,
  DIESEL_TANK_COST,
  formatCountdown,
  FREE_SPEED_MS,
  hasUnlimitedDiesel,
  MAX_DIESEL,
  settleDiesel,
  SPEED_AD_TOPUP_MS,
  SPEED_COIN_COST,
  SPEED_COIN_TOPUP_MS,
  spendDiesel,
  recordPhotoSubmission,
  setHomeCounty,
  advanceInterstitialCadence,
  saveProgress,
  markCommunityPhotoSeen,
  markRoadsideSnapshotShown,
  shouldShowRoadsideSnapshot,
  todayDateKey,
  willCompleteChapter,
  type LeaderboardProfile,
  type PhotoXpNotice,
  type Progress,
  type Settings,
  type ShowdownOutcomeSummary,
} from './progress';
import { sfx } from './sfx';
import {
  beginAdTransitionToken,
  cancelPendingInterstitial,
  configureAdFrequency,
  ensureFirstSessionStarted,
  evaluatePostLevelInterstitial,
  isAdCurrentlyDisplaying,
  isNativeMobile,
  preloadInterstitial,
  recordActiveGameplayMs,
  recordOsAppResume,
  registerAdPresenter,
  registerInterstitialPresenter,
  resetAdFrequencyState,
  shouldSuppressForcedAds,
  showInterstitial,
  showRewarded,
  syncGameplayBanner,
  type AdPlacement,
  type InterstitialPlacement,
  type InterstitialResult,
  type RewardedResult,
} from './ads';
import { BOOSTER_ICONS, BOOSTER_UNLOCK_GRANT, BOOSTERS, boosterById, type BoosterDef, type BoosterId } from './boosters';
import {
  APP_NAME,
  ENABLE_GAMEPLAY_BANNER,
  ENABLE_SPONSORS,
  INTERSTITIAL_EVERY_N_LEVELS,
  STORAGE_PREFIX,
} from './brand';
import { consumeUrlInviteCode, syncNeighborReferrals } from './referrals';
import {
  buildDailyResultShareText,
  buildLandmarkShareText,
  buildNeighborApprovedShareText,
  buildNeighborFeaturedShareText,
  shareContent,
  shareLinkWithInvite,
  sharePostcardImageOrText,
} from './share';
import { useLiveSponsors } from './SponsorLockup';
import { resolveDisplayDifficulty } from './levelDifficulty';
import { formatCommunityPostcardCredit, sanitizePostcardCounty } from './postcardAttribution';
import {
  commitLevelVictoryIdempotent,
  createFallbackVictorySnapshot,
  createVictoryCommitId,
  resetCommittedVictories,
  type VictoryCommitSnapshot,
} from './victoryCommit';
import {
  FtueGuide,
  findFtueHighlightColumn,
  resolveActiveGameModal,
  resolveBoosterIntro,
  resolveFtueStep,
  type FtueStepId,
} from './FtueGuide';
import { analyzeLossState } from './lossDiagnosis';
import { VictoryReveal } from './VictoryReveal';
import { VictoryMetaProgressBars } from './DailyMailModal';
import type { WeeklyRoadTripStopSpec } from './economyConfig';
import {
  claimDailyMail,
  claimDailyMission,
  claimDailyMissionBonus,
  claimWeeklyRoadTripStop,
  loadMetaProgression,
  markInboxItemsRead,
  mergeServerClaimKeys,
  recordMetaGameplayEvent,
  resetMetaProgression,
  saveMetaProgression,
  selectVictoryProgressBars,
  type MetaProgressionState,
  type VictoryProgressBar,
} from './metaProgression';
import { fetchMyServerMetaClaims, syncMetaRewardClaimToServer } from './metaRewardSync';

// Dev Tools (level picker, overlays) only exist in `npm run dev`; release builds play strictly in order.
const DEV_TOOLS = import.meta.env.DEV;

function SadRaccoon() {
  return (
    <svg className="sad-tilly" viewBox="0 0 220 155" role="img" aria-label="Sleepy Midwest raccoon">
      <ellipse cx="110" cy="143" rx="76" ry="8.5" fill="rgba(0,0,0,.3)" />
      {/* cozy prairie clover */}
      <g transform="translate(38 92)">
        <path d="M12 44 Q14 24 10 10" stroke="#3f8f38" strokeWidth="4" strokeLinecap="round" fill="none" />
        <circle cx="10" cy="10" r="9" fill="#f472b6" />
        <circle cx="5" cy="6" r="5" fill="#fbcfe8" opacity=".7" />
      </g>
      {/* sleepy zzz */}
      <g fill="#dbeafe" fontWeight="900" fontFamily="system-ui, sans-serif" opacity=".85">
        <text x="150" y="36" fontSize="14">z</text>
        <text x="164" y="24" fontSize="18">z</text>
      </g>
      {/* Curled bushy ringed tail */}
      <g>
        <path
          d="M84 128 C54 134 44 114 58 98 C66 89 80 96 86 112 Z"
          fill="#9d978f"
          stroke="#2c221b"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <path d="M56 105 Q67 104 75 112" stroke="#2d2520" strokeWidth="6.5" strokeLinecap="round" fill="none" />
        <path d="M53 119 Q64 118 73 125" stroke="#2d2520" strokeWidth="6.5" strokeLinecap="round" fill="none" />
      </g>
      {/* Plump seated raccoon body + cozy red gingham bandana */}
      <ellipse cx="112" cy="112" rx="34" ry="27" fill="#9a948c" stroke="#2c221b" strokeWidth="3.2" />
      <ellipse cx="112" cy="116" rx="22" ry="18" fill="#d8d1c7" />
      {/* Little seated paws resting on the grass */}
      <ellipse cx="90" cy="134" rx="11" ry="7" fill="#3a3029" stroke="#2c221b" strokeWidth="2.4" />
      <ellipse cx="134" cy="134" rx="11" ry="7" fill="#3a3029" stroke="#2c221b" strokeWidth="2.4" />
      {/* Red neckerchief */}
      <path d="M88 94 Q112 108 136 94 L122 110 Q112 116 102 110 Z" fill="#dc2626" stroke="#7f1d1d" strokeWidth="2.2" strokeLinejoin="round" />
      {/* Droopy raccoon ears */}
      <path d="M84 64 L72 46 L96 54 Z" fill="#736d66" stroke="#2c221b" strokeWidth="3" strokeLinejoin="round" />
      <path d="M84 60 L78 51 L92 55 Z" fill="#f2d5c4" />
      <path d="M140 64 L152 46 L128 54 Z" fill="#736d66" stroke="#2c221b" strokeWidth="3" strokeLinejoin="round" />
      <path d="M140 60 L146 51 L132 55 Z" fill="#f2d5c4" />
      {/* Rounded raccoon head with sleepy bandit mask */}
      <ellipse cx="112" cy="76" rx="33" ry="26" fill="#a6a098" stroke="#2c221b" strokeWidth="3.2" />
      <path d="M82 81 Q112 105 142 81 Q128 73 112 75 Q96 73 82 81 Z" fill="#f7f2ea" />
      <ellipse cx="98" cy="73" rx="12.5" ry="9" transform="rotate(-12 98 73)" fill="#2d2520" />
      <ellipse cx="126" cy="73" rx="12.5" ry="9" transform="rotate(12 126 73)" fill="#2d2520" />
      {/* Sleepy closed eyes */}
      <path d="M92 73 q6 5 12 0 M120 73 q6 5 12 0" stroke="#fff7ed" strokeWidth="2.8" fill="none" strokeLinecap="round" />
      {/* Rosy cheeks, snout, nose & little sighing frown */}
      <circle cx="88" cy="84" r="4.2" fill="#fda4af" opacity=".65" />
      <circle cx="136" cy="84" r="4.2" fill="#fda4af" opacity=".65" />
      <ellipse cx="112" cy="86" rx="12" ry="8.5" fill="#fffaf3" />
      <ellipse cx="112" cy="82.5" rx="5.2" ry="3.6" fill="#1d1510" />
      <circle cx="110.2" cy="81.4" r="1.2" fill="#ffffff" opacity=".75" />
      <path d="M106 91 q6 -4 12 0" stroke="#2c221b" strokeWidth="2.4" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/* ---------- test ads & win summary ---------- */

const TEST_AD_SECONDS = 5;

// Browser fallback stand-in for a rewarded video when running outside native Android AdMob.
function TestRewardedAd({ onDone }: { onDone: (result: RewardedResult) => void }) {
  const [left, setLeft] = useState(TEST_AD_SECONDS);
  useEffect(() => {
    if (left <= 0) return undefined;
    const timer = window.setTimeout(() => setLeft(left - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [left]);
  return (
    <div className="overlay test-ad" role="dialog" aria-modal="true" aria-label="Test advertisement">
      <div className="test-ad-card">
        <span className="test-ad-tag">TEST AD</span>
        <Tv size={46} />
        <p>A real video ad from Google AdMob will play here in the mobile app.</p>
        {left > 0 ? (
          <span className="test-ad-count">Reward in {left}s</span>
        ) : (
          <button className="chunky chunky-green" onClick={() => onDone('rewarded')}>
            Claim reward
          </button>
        )}
        <button className="link-button" onClick={() => onDone(left > 0 ? 'dismissed' : 'rewarded')}>
          {left > 0 ? 'Close (no reward)' : 'Close'}
        </button>
      </div>
    </div>
  );
}

const TEST_INTERSTITIAL_SECONDS = 3;

// Browser fallback stand-in for an automatic post-level AdMob interstitial when running outside native Android.
function TestInterstitialAd({
  onDone,
  closableRef,
}: {
  onDone: (result: InterstitialResult) => void;
  closableRef: { current: boolean };
}) {
  const [left, setLeft] = useState(TEST_INTERSTITIAL_SECONDS);
  useEffect(() => {
    closableRef.current = left <= 0;
    if (left <= 0) return undefined;
    const timer = window.setTimeout(() => setLeft(left - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [left, closableRef]);
  return (
    <div className="overlay test-ad" role="dialog" aria-modal="true" aria-label="Test interstitial advertisement">
      <div className="test-ad-card">
        <span className="test-ad-tag">TEST INTERSTITIAL AD</span>
        <Tv size={46} />
        <p>Automatic between-level Google AdMob interstitial plays here in the mobile app.</p>
        {left > 0 ? (
          <span className="test-ad-count">Close available in {left}s…</span>
        ) : (
          <button className="chunky chunky-green" onClick={() => onDone('shown')}>
            Continue
          </button>
        )}
      </div>
    </div>
  );
}

function formatDailyClearMs(ms: number): string {
  const totalSec = Math.max(0.1, ms / 1000);
  if (totalSec < 60) return `${totalSec.toFixed(1)}s`;
  const mins = Math.floor(totalSec / 60);
  const secs = (totalSec - mins * 60).toFixed(1).padStart(4, '0');
  return `${mins}:${secs}`;
}

function formatStopwatchMs(ms: number, tenths: boolean): string {
  const safeMs = Math.max(0, ms);
  if (tenths) {
    const totalTenths = Math.floor(safeMs / 100);
    const tenth = totalTenths % 10;
    const totalSec = Math.floor(totalTenths / 10);
    const mins = Math.floor(totalSec / 60);
    const secs = String(totalSec % 60).padStart(2, '0');
    return `${mins}:${secs}.${tenth}`;
  }
  const totalSec = Math.floor(safeMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = String(totalSec % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

function HudStopwatch({
  attempt,
  clockStarted,
  running,
  pausedByOverlay,
  competitiveClockRef,
  isDaily,
  isShowdown = false,
  isCleanRun,
  bestCleanMs,
}: {
  attempt: number;
  clockStarted: boolean;
  running: boolean;
  pausedByOverlay: boolean;
  competitiveClockRef: { current: CompetitiveClockState };
  isDaily: boolean;
  isShowdown?: boolean;
  isCleanRun: boolean;
  bestCleanMs?: number;
}) {
  const [displayMs, setDisplayMs] = useState(() =>
    clockStarted ? competitiveClockRef.current.competitiveTimeMs : 0,
  );

  useEffect(() => {
    setDisplayMs(clockStarted ? competitiveClockRef.current.competitiveTimeMs : 0);
  }, [attempt, clockStarted, competitiveClockRef]);

  useEffect(() => {
    if (!clockStarted) {
      setDisplayMs(0);
      return undefined;
    }
    const readCurrentMs = () => competitiveClockRef.current.competitiveTimeMs;
    setDisplayMs(readCurrentMs());
    if (!running) return undefined;
    const timer = window.setInterval(() => {
      setDisplayMs(readCurrentMs());
    }, isDaily ? 100 : 250);
    return () => window.clearInterval(timer);
  }, [clockStarted, running, isDaily, attempt, competitiveClockRef]);

  const formatted = formatStopwatchMs(clockStarted ? displayMs : 0, isDaily);
  const showCleanTag = isDaily && !isShowdown;

  return (
    <>
      <span
        className={`hud-timer ${isDaily ? 'is-daily' : ''} ${clockStarted && running ? 'is-running' : ''} ${pausedByOverlay ? 'is-paused' : ''} ${showCleanTag && !isCleanRun ? 'is-boosted' : ''}`}
        aria-label={
          isShowdown
            ? `Duel time ${formatted}`
            : isDaily
              ? `Weekly Puzzle timer ${formatted}, ${isCleanRun ? '3-star clean tiebreaker active' : '2-star run, not timed for tiebreaker'}`
              : `Elapsed time ${formatted}`
        }
      >
        <Timer size={11} />
        <span>{formatted}</span>
        {showCleanTag && (
          <span className={`hud-timer-clean-tag ${isCleanRun ? 'is-clean' : 'is-unclean'}`}>
            {isCleanRun ? '3★' : '2★'}
          </span>
        )}
      </span>
      {isDaily && bestCleanMs !== undefined && (
        <span className="hud-daily-best" title="Your fastest clean 3-star Weekly Puzzle clear this week">
          Best {formatDailyClearMs(bestCleanMs)}
        </span>
      )}
    </>
  );
}

function SpeedCoinIcon({ size = 26 }: { size?: number }) {
  return (
    <svg className="speed-coin-svg" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="17.5" r="13.5" fill="#c27e0e" />
      <circle cx="16" cy="15" r="13.5" fill="#ffc83a" stroke="#8c4f08" strokeWidth="1.4" />
      <circle cx="16" cy="15" r="9.8" fill="#ffdf75" stroke="#e59e14" strokeWidth="1.5" />
      <path d="M16 8.8l1.9 4.1 4.4.5-3.2 3 0.9 4.4L16 18.5l-4 2.3 0.9-4.4-3.2-3 4.4-.5z" fill="#ef9c12" />
    </svg>
  );
}

function ClapperAdIcon() {
  return (
    <svg className="speed-clapper-svg" width="28" height="28" viewBox="0 0 32 32" aria-hidden="true">
      <g transform="rotate(-10 16 16)">
        <rect x="4" y="11" width="24" height="16" rx="3.2" fill="#4f8ef7" stroke="#1f3f7a" strokeWidth="2" />
        <rect x="4" y="6" width="24" height="6.5" rx="2.2" fill="#eef4ff" stroke="#1f3f7a" strokeWidth="2" />
        <path d="M8 6.5 L11.5 12 M15 6.5 L18.5 12 M22 6.5 L25.5 12" stroke="#1f3f7a" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M13.5 15.2 L21 19.2 L13.5 23.2 Z" fill="#ffffff" stroke="#1f3f7a" strokeWidth="1.4" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

function SpeedUpModal({
  coins,
  onWatchAd,
  onBuyWithCoins,
  onClose,
}: {
  coins: number;
  onWatchAd: () => void;
  onBuyWithCoins: () => void;
  onClose: () => void;
}) {
  const adMinutes = Math.round(SPEED_AD_TOPUP_MS / 60_000);
  const coinMinutes = Math.round(SPEED_COIN_TOPUP_MS / 60_000);
  const canAfford = coins >= SPEED_COIN_COST;
  return (
    <div className="overlay speed-up-overlay" role="dialog" aria-modal="true" aria-labelledby="speed-up-title">
      <div className="speed-up-coins" aria-label={`${coins} coins`}>
        <SpeedCoinIcon size={30} />
        <span>{coins.toLocaleString()}</span>
      </div>

      <div className="speed-up-card">
        <div className="speed-up-ribbon">
          <h2 id="speed-up-title">Speed Up</h2>
        </div>
        <button className="speed-up-close" onClick={onClose} aria-label="Close">
          <X size={20} strokeWidth={3.4} />
        </button>

        <div className="speed-up-scene">
          <svg viewBox="0 0 300 186" className="speed-up-art" aria-hidden="true">
            <defs>
              <linearGradient id="speedRoadBg" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f8e7c8" />
                <stop offset="52%" stopColor="#eed5ab" />
                <stop offset="100%" stopColor="#dfc090" />
              </linearGradient>
              <linearGradient id="speedGrass" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#8bc858" />
                <stop offset="100%" stopColor="#6cab3c" />
              </linearGradient>
            </defs>
            <rect width="300" height="186" fill="url(#speedRoadBg)" />
            <g stroke="rgba(165, 122, 68, 0.22)" strokeWidth="1.5">
              <line x1="0" y1="44" x2="300" y2="28" />
              <line x1="0" y1="94" x2="300" y2="74" />
              <line x1="0" y1="146" x2="300" y2="124" />
              <line x1="58" y1="0" x2="26" y2="186" />
              <line x1="138" y1="0" x2="106" y2="186" />
              <line x1="218" y1="0" x2="186" y2="186" />
              <line x1="292" y1="0" x2="260" y2="186" />
            </g>
            <path d="M0 0 H112 Q84 26 0 42 Z" fill="url(#speedGrass)" opacity="0.85" />
            <path d="M210 0 H300 V34 Q250 24 210 0 Z" fill="#e8b878" opacity="0.55" />

            <g opacity="0.92">
              <circle cx="54" cy="96" r="5" fill="#fde047" opacity="0.85" />
              <circle cx="38" cy="84" r="3.5" fill="#fef08a" opacity="0.75" />
              <circle cx="68" cy="112" r="4" fill="#fbbf24" opacity="0.7" />
              <line x1="22" y1="72" x2="86" y2="72" stroke="#f59e0b" strokeWidth="4" strokeLinecap="round" opacity="0.85" />
              <line x1="14" y1="92" x2="74" y2="92" stroke="#fbbf24" strokeWidth="3.5" strokeLinecap="round" opacity="0.72" />
              <line x1="30" y1="110" x2="80" y2="110" stroke="#f59e0b" strokeWidth="3.5" strokeLinecap="round" opacity="0.75" />
            </g>

            <ellipse cx="150" cy="133" rx="68" ry="11" fill="rgba(92, 52, 18, 0.2)" />

            <g transform="translate(62 28) rotate(-3 90 70)">
              {/* Ringed raccoon tail streaming behind */}
              <path
                d="M36 86 C8 92 0 72 16 62 C26 56 38 66 42 78 Z"
                fill="#9e9890"
                stroke="#2c221b"
                strokeWidth="2.6"
                strokeLinejoin="round"
              />
              <path d="M14 68 Q23 68 29 76" stroke="#2d2520" strokeWidth="5.5" strokeLinecap="round" fill="none" />
              <path d="M11 81 Q20 80 27 87" stroke="#2d2520" strokeWidth="5.5" strokeLinecap="round" fill="none" />
              {/* Scurrying back leg */}
              <ellipse cx="48" cy="100" rx="11" ry="6.5" transform="rotate(-18 48 100)" fill="#3b312a" stroke="#2c221b" strokeWidth="2.2" />
              {/* Chunky clay raccoon body + cobalt vest */}
              <ellipse cx="70" cy="78" rx="32" ry="23" fill="#9a948c" stroke="#2c221b" strokeWidth="2.8" />
              <path d="M46 66 Q72 56 95 66 Q97 84 91 96 Q70 101 49 95 Q42 82 46 66 Z" fill="#2f7de8" stroke="#183f7a" strokeWidth="2.4" />
              <path d="M52 72 Q70 67 88 72" stroke="rgba(255,255,255,0.45)" strokeWidth="2.2" strokeLinecap="round" fill="none" />
              {/* Scurrying front leg & outstretched paw pushing the block */}
              <ellipse cx="88" cy="100" rx="11" ry="6.5" transform="rotate(14 88 100)" fill="#3b312a" stroke="#2c221b" strokeWidth="2.2" />
              <ellipse cx="132" cy="76" rx="11" ry="6.5" transform="rotate(-8 132 76)" fill="#3b312a" stroke="#2c221b" strokeWidth="2.2" />
              {/* Cute pointed ears */}
              <path d="M88 45 L82 28 L100 36 Z" fill="#736d66" stroke="#2c221b" strokeWidth="2.4" strokeLinejoin="round" />
              <path d="M89 42 L86 33 L96 37 Z" fill="#f2d5c4" />
              <path d="M112 43 L122 27 L124 44 Z" fill="#736d66" stroke="#2c221b" strokeWidth="2.4" strokeLinejoin="round" />
              <path d="M114 41 L120 33 L121 42 Z" fill="#f2d5c4" />
              {/* Cheerful raccoon head, bandit mask & bright eyes */}
              <ellipse cx="106" cy="58" rx="23" ry="19" fill="#aba59d" stroke="#2c221b" strokeWidth="2.6" />
              <ellipse cx="116" cy="60" rx="12" ry="8.5" fill="#2d2520" />
              <circle cx="110" cy="57" r="4.6" fill="#ffffff" />
              <circle cx="122" cy="57" r="4.6" fill="#ffffff" />
              <circle cx="111.6" cy="57.2" r="2.4" fill="#17110d" />
              <circle cx="123.6" cy="57.2" r="2.4" fill="#17110d" />
              <circle cx="112.4" cy="56.2" r="0.9" fill="#ffffff" />
              <circle cx="124.4" cy="56.2" r="0.9" fill="#ffffff" />
              <ellipse cx="126" cy="66" rx="8.5" ry="6.2" fill="#fffaf3" stroke="#2c221b" strokeWidth="1.6" />
              <ellipse cx="132.5" cy="64" rx="3.8" ry="2.8" fill="#17110d" />
              <path d="M118 69 q5 4.5 10 0" stroke="#2c221b" strokeWidth="2" fill="none" strokeLinecap="round" />

              <g transform="translate(142 44)">
                <path d="M28 4 L56 17 L56 49 L28 63 L0 49 L0 17 Z" fill="#2a6fdb" stroke="#163f87" strokeWidth="2.2" strokeLinejoin="round" />
                <path d="M28 4 L56 17 L28 30 L0 17 Z" fill="#5aa2ff" />
                <path d="M0 17 L28 30 L28 63 L0 49 Z" fill="#3982f0" />
                <path d="M28 30 L56 17 L56 49 L28 63 Z" fill="#215ec2" />
                <path d="M28 7 L51 17.5 L28 27.5 L5 17.5 Z" fill="#7bb8ff" opacity="0.55" />
              </g>
            </g>
          </svg>
          <span className="speed-up-hero-label">x2 Speed</span>
        </div>

        <div className="speed-up-options">
          <div className="speed-up-col">
            <span className="speed-up-plus speed-up-plus-ad">+{adMinutes}m</span>
            <button
              className="speed-up-btn speed-up-btn-ad"
              onClick={onWatchAd}
              aria-label={`Watch an ad for ${adMinutes} min of 2× speed`}
            >
              <ClapperAdIcon />
              <span>Watch an ad for {adMinutes} min of 2× speed</span>
            </button>
          </div>

          <div className="speed-up-col">
            <span className="speed-up-plus speed-up-plus-coins">+{coinMinutes}m</span>
            <button
              className="speed-up-btn speed-up-btn-coins"
              onClick={onBuyWithCoins}
              disabled={!canAfford}
              aria-label={`Buy ${coinMinutes} minutes of 2× speed for ${SPEED_COIN_COST} coins`}
            >
              <SpeedCoinIcon size={26} />
              <span>{SPEED_COIN_COST}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- app ---------- */

function resolveStartupCheckpoint(seasonalList: SeasonalCollection[]): {
  checkpoint: ActiveRunCheckpoint;
  seasonalMatch: { collection: SeasonalCollection; postcard: SeasonalPostcardItem } | null;
} | null {
  const cp = loadActiveRunCheckpoint();
  if (!cp) return null;
  if (cp.mode === 'campaign') {
    const lvl = LEVELS.find((item) => item.key === cp.levelKey) ?? levelById(cp.levelId);
    const expectedBv: 1 | 2 = lvl.boardVersion ?? (lvl.campaignLayout ? 2 : 1);
    if (lvl.key !== cp.levelKey || cp.boardVersion !== expectedBv) {
      clearActiveRunCheckpoint();
      return null;
    }
    return { checkpoint: cp, seasonalMatch: null };
  }
  if (cp.mode === 'seasonal') {
    if (!cp.customLevel || !cp.seasonalStopKey) {
      clearActiveRunCheckpoint();
      return null;
    }
    const [colId, postId] = cp.seasonalStopKey.split(':');
    const collection = seasonalList.find((c) => c.id === colId);
    const postcard = collection?.postcards.find((p) => p.id === postId);
    if (!collection || !postcard) {
      clearActiveRunCheckpoint();
      return null;
    }
    const expectedBv: 1 | 2 = cp.customLevel.boardVersion ?? (cp.customLevel.campaignLayout ? 2 : 1);
    if (cp.boardVersion !== expectedBv) {
      clearActiveRunCheckpoint();
      return null;
    }
    return { checkpoint: cp, seasonalMatch: { collection, postcard } };
  }
  if (!cp.customLevel) {
    clearActiveRunCheckpoint();
    return null;
  }
  const expectedBv: 1 | 2 = cp.customLevel.boardVersion ?? (cp.customLevel.campaignLayout ? 2 : 1);
  if (cp.boardVersion !== expectedBv) {
    clearActiveRunCheckpoint();
    return null;
  }
  return { checkpoint: cp, seasonalMatch: null };
}

function App() {
  const [progress, setProgress] = useState<Progress>(loadProgress);
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const [seasonalCollections, setSeasonalCollections] = useState<SeasonalCollection[]>(() =>
    cachedPublishedSeasonalCollections(),
  );
  const startupResumeRef = useRef<ReturnType<typeof resolveStartupCheckpoint> | undefined>(undefined);
  if (startupResumeRef.current === undefined) {
    startupResumeRef.current = resolveStartupCheckpoint(seasonalCollections);
  }
  const startupResume = startupResumeRef.current;
  const startupCheckpoint = startupResume?.checkpoint ?? null;
  const lastHomeCoinsRef = useRef(progress.coins);
  const [screen, setScreen] = useState<'home' | 'game'>(() => (startupCheckpoint ? 'game' : 'home'));
  const screenRef = useRef<'home' | 'game'>(screen);
  screenRef.current = screen;

  useEffect(() => {
    sfx.setSettings(progress.settings);
  }, [progress.settings]);

  useEffect(() => {
    if (screen === 'home') {
      lastHomeCoinsRef.current = progress.coins;
    }
  }, [screen, progress.coins]);
  // Featured Daily Puzzles (player photos), newest first. Cached copies show instantly; the network refreshes them.
  const [featured, setFeatured] = useState<FeaturedPuzzle[]>(() => cachedFeatured(todayDateKey()));
  // Neighbor Gallery snapshots (real full-resolution approved photos for Home Polaroid & Roadside Snapshots).
  const [rawCommunityPhotos, setRawCommunityPhotos] = useState<CommunityPhoto[]>(cachedCommunityPhotos);
  const communityPhotos = useMemo(
    () => mergeCommunityWithFeatured(rawCommunityPhotos, featured),
    [rawCommunityPhotos, featured],
  );
  const [roadsideSnapshot, setRoadsideSnapshot] = useState<{
    match: RoadsideSnapshotMatch;
    nextLevelId: number;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [victorySnapshot, setVictorySnapshot] = useState<VictoryCommitSnapshot | null>(null);
  const [victoryProgressBars, setVictoryProgressBars] = useState<VictoryProgressBar[]>([]);
  const [meta, setMeta] = useState<MetaProgressionState>(() =>
    loadMetaProgression(Date.now(), loadProgress().unlockedLevel),
  );
  const metaRef = useRef(meta);
  metaRef.current = meta;
  const [metaClaiming, setMetaClaiming] = useState(false);
  const [passportState, setPassportState] = useState<PassportPersistenceState>(() => loadPassportState());
  const passportRef = useRef<PassportPersistenceState>(passportState);
  passportRef.current = passportState;
  const [seasonalProgress, setSeasonalProgress] = useState<SeasonalProgressState>(() =>
    loadSeasonalProgress(),
  );
  const seasonalProgressRef = useRef<SeasonalProgressState>(seasonalProgress);
  seasonalProgressRef.current = seasonalProgress;
  const [activeSeasonalPlay, setActiveSeasonalPlay] = useState<{
    collection: SeasonalCollection;
    postcard: SeasonalPostcardItem;
  } | null>(() => startupResume?.seasonalMatch ?? null);
  const [openSeasonalSignal, setOpenSeasonalSignal] = useState<{
    collectionId: string;
    nonce: number;
  } | null>(null);
  const [openOffersCountySignal, setOpenOffersCountySignal] = useState<{ county: string; nonce: number } | null>(null);
  const [homeHarvest, setHomeHarvest] = useState<HomeHarvestDrop | null>(null);
  const pendingHarvestRef = useRef<HomeHarvestDrop | null>(null);
  const attemptCommitIdRef = useRef<string>(
    createVictoryCommitId(levelById(currentLevelId(loadProgress())).key, 0),
  );
  const committedSnapshotsRef = useRef<Map<string, VictoryCommitSnapshot>>(new Map());
  const committedBarsRef = useRef<Map<string, VictoryProgressBar[]>>(new Map());
  const committedMetaIdsRef = useRef<Set<string>>(new Set());
  const committedPassportIdsRef = useRef<Set<string>>(new Set());
  const committedSeasonalIdsRef = useRef<Set<string>>(new Set());
  const committedVictoryEffectsRef = useRef<Set<string>>(new Set());
  const continuingRef = useRef(false);

  useEffect(() => {
    if (screen === 'game' && homeHarvest !== null) {
      setHomeHarvest(null);
    }
  }, [screen, homeHarvest]);
  const rewardedAttempt = useRef(-1);
  // Diesel (lives): the attempt that already burned a can, so it's never charged twice.
  const dieselChargedAttempt = useRef(startupCheckpoint?.dieselCommitted ? 0 : -1);
  const [dieselSheet, setDieselSheet] = useState<'info' | 'out' | null>(null);
  const [leaveIntent, setLeaveIntent] = useState<'restart' | 'home' | null>(null);
  const [game, dispatch] = useReducer(gameReducer, undefined, () =>
    startupCheckpoint ? startupCheckpoint.gameStateSnapshot : createGame(currentLevelId(loadProgress())),
  );
  const gameRef = useRef<GameState>(game);
  gameRef.current = game;
  // Art-First Mosaic Reveal lifecycle (strictly visual; never affects simulation or competitive clock).
  const [revealSessionId, setRevealSessionId] = useState(0);
  const [revealEligible, setRevealEligible] = useState(false);
  const [revealInterruptedManual, setRevealInterruptedManual] = useState(false);
  const [speed, setSpeed] = useState<1 | 2>(() => {
    const pref = effectiveSpeedSetting(progress);
    if (startupCheckpoint) {
      return startupCheckpoint.speed === 2 && progress.speedBoostMs > 0 ? 2 : pref;
    }
    return pref;
  });
  const speedRef = useRef<1 | 2>(speed);
  speedRef.current = speed;
  const [speedOfferOpen, setSpeedOfferOpen] = useState(false);
  const [adPlaying, setAdPlaying] = useState(false);
  const [appBackgrounded, setAppBackgrounded] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.hidden : false,
  );
  const [finalHarvestBanner, setFinalHarvestBanner] = useState(false);
  const [adRequest, setAdRequest] = useState<{ placement: AdPlacement; resolve: (result: RewardedResult) => void } | null>(null);
  const [interstitialRequest, setInterstitialRequest] = useState<{
    placement: InterstitialPlacement;
    resolve: (result: InterstitialResult) => void;
  } | null>(null);
  const interstitialClosableRef = useRef(false);
  const [postLevelAdPrep, setPostLevelAdPrep] = useState(false);
  const [clearedAdHandledAttempt, setClearedAdHandledAttempt] = useState(-1);
  const [bannerHeightPx, setBannerHeightPx] = useState(0);
  const activeAttemptRef = useRef(0);
  const [paused, setPaused] = useState(false);
  const [showAccessible, setShowAccessible] = useState(false);
  const [showRoutingDebug, setShowRoutingDebug] = useState(false);
  const [selectedDebugCollectorId, setSelectedDebugCollectorId] = useState<number | null>(null);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [dismissedPostcard, setDismissedPostcard] = useState(false);
  // Boosters: an armed booster waits for the player to tap a box; the offer sheet sells more.
  const [armed, setArmed] = useState<BoosterId | null>(null);
  const [boosterOffer, setBoosterOffer] = useState<BoosterId | null>(null);
  const [usedBooster, setUsedBooster] = useState(() => Boolean(startupCheckpoint?.usedBooster));
  const usedBoosterRef = useRef(usedBooster);
  usedBoosterRef.current = usedBooster;
  const [usedRescue, setUsedRescue] = useState(() => Boolean(startupCheckpoint?.usedRescue));
  const usedRescueRef = useRef(usedRescue);
  usedRescueRef.current = usedRescue;
  const [failStep, setFailStep] = useState<'rescue' | 'failed'>(() =>
    startupCheckpoint?.status === 'jammed'
      ? startupCheckpoint.usedRescue
        ? 'failed'
        : 'rescue'
      : 'rescue',
  );
  const [peekingBoard, setPeekingBoard] = useState(false);
  const [shakingBlockId, setShakingBlockId] = useState<string | null>(null);
  const shakeTimerRef = useRef<number | null>(null);
  const [revealedMysteryIds, setRevealedMysteryIds] = useState<ReadonlySet<string>>(() => new Set());
  const prevMysteryIdsRef = useRef<Set<string>>(new Set());
  const revealTimersRef = useRef<number[]>([]);
  const [pulsedKeyId, setPulsedKeyId] = useState<string | null>(null);
  const pulsedKeyTimerRef = useRef<number | null>(null);
  const [unlockingBlockIds, setUnlockingBlockIds] = useState<ReadonlySet<string>>(() => new Set());
  const prevLockedKeyIdsRef = useRef<Set<string>>(new Set());
  const unlockTimersRef = useRef<number[]>([]);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [popCanHelpOpen, setPopCanHelpOpen] = useState(false);
  const [supporterPromptOpen, setSupporterPromptOpen] = useState(false);
  const [dailyClaiming, setDailyClaiming] = useState(false);
  const [lastDailyBooster, setLastDailyBooster] = useState<BoosterId | null>(null);
  const [activeShowdown, setActiveShowdown] = useState<ActiveShowdownMatch | null>(null);
  const [showdownMatching, setShowdownMatching] = useState(false);
  const [showdownResult, setShowdownResult] = useState<{
    match: ActiveShowdownMatch;
    playerResult: ShowdownRunResult;
    outcome: ShowdownOutcomeSummary;
    forfeited?: boolean;
  } | null>(null);
  const [openRanksSignal, setOpenRanksSignal] = useState<{ subTab: RanksSubTab; nonce: number } | null>(null);
  const [photoNotices, setPhotoNotices] = useState<PhotoXpNotice[]>([]);
  const [claimableAwards, setClaimableAwards] = useState<PrizeAward[]>([]);
  const dismissedAwardIdsRef = useRef<Set<string>>(new Set());
  const [openSubmitRequest, setOpenSubmitRequest] = useState<{ county?: string; context?: string; nonce: number } | null>(null);
  const [openCountyGallerySignal, setOpenCountyGallerySignal] = useState<{ county: string; nonce: number } | null>(null);
  const [weeklySpotlightPuzzle, setWeeklySpotlightPuzzle] = useState<FeaturedPuzzle | null>(null);
  const [spotlightAuthorDrawer, setSpotlightAuthorDrawer] = useState<{ authorKey?: string; credit: string } | null>(null);
  const [isArchiveReplay, setIsArchiveReplay] = useState(() => startupCheckpoint?.mode === 'album');
  const [countyVisitPromptDismissed, setCountyVisitPromptDismissed] = useState(false);
  const [weeklyPromptDismissed, setWeeklyPromptDismissed] = useState(false);
  const showdownSettledAttemptRef = useRef(-1);
  const competitiveClockRef = useRef<CompetitiveClockState>(
    createCompetitiveClock(
      startupCheckpoint?.normalizedElapsedMs ?? 0,
      startupCheckpoint?.gameStateSnapshot.simSteps ?? 0,
    ),
  );
  const resumedAttemptRef = useRef<number | null>(startupCheckpoint ? 0 : null);
  const failedTrackedAttemptRef = useRef(-1);
  const levelAttemptCountRef = useRef<{ key: string; count: number }>({ key: '', count: 0 });
  const boostersUsedCountRef = useRef(startupCheckpoint?.boostersUsedCount ?? 0);
  const [experimentConfig, setExperimentConfig] = useState<SafeExperimentConfig>(() => getExperimentConfig());
  const experimentConfigRef = useRef<SafeExperimentConfig>(experimentConfig);
  experimentConfigRef.current = experimentConfig;
  const sessionWinsRef = useRef(0);
  const [victoryWinCount, setVictoryWinCount] = useState(0);
  const sponsorBundle = useLiveSponsors();
  const slotsRef = useRef<HTMLElement | null>(null);
  const trayRef = useRef<HTMLElement | null>(null);
  const homeBackRef = useRef<(() => boolean) | null>(null);
  const backHandlerRef = useRef<() => void>(() => undefined);
  const level = useMemo(() => activeLevel(game), [game.levelId, game.customLevel]);
  // Custom levels (Daily Puzzle, Neighbors' Postcards, Iowa Showdown) are outside the campaign's booster unlock order.
  const isCustom = Boolean(game.customLevel);
  const isShowdown = Boolean(activeShowdown && game.customLevel?.key.startsWith('showdown-'));
  const cacheLocked = Boolean(level.campaignLayout?.pollination?.cache) && remainingPollen(game.board) > 0;
  const lockedKeys = useMemo(() => remainingKeys(game.board), [game.board]);
  const prevKeyCountRef = useRef(lockedKeys.size);
  useEffect(() => {
    if (screen === 'game' && lockedKeys.size < prevKeyCountRef.current && game.simSteps > 0) {
      sfx.playMilestonePop(progress.settings);
    }
    prevKeyCountRef.current = lockedKeys.size;
  }, [lockedKeys.size, screen, game.simSteps, progress.settings]);
  const weekKey = currentWeekKey();
  const featuredToday = featuredForWeek(featured, weekKey);
  const isFeatured = Boolean(game.customLevel?.key.startsWith('featured-'));
  const isSeasonal = Boolean(activeSeasonalPlay && game.customLevel?.key.startsWith('seasonal:'));
  // A featured puzzle from an earlier week, replayed from the Neighbors' Postcards album (free, no coins).
  const activeWeekFeaturedKey = featuredToday ? featuredKey(featuredToday.day) : featuredKey(weekKey);
  const isAlbum = isFeatured && game.customLevel?.key !== activeWeekFeaturedKey;
  const isDaily = isCustom && !isAlbum && !isShowdown && !isSeasonal;
  const isShowdownRef = useRef(isShowdown);
  isShowdownRef.current = isShowdown;
  const isDailyRef = useRef(isDaily);
  isDailyRef.current = isDaily;
  const isAlbumRef = useRef(isAlbum);
  isAlbumRef.current = isAlbum;
  const isSeasonalRef = useRef(isSeasonal);
  isSeasonalRef.current = isSeasonal;
  const isCustomRef = useRef(isCustom);
  isCustomRef.current = isCustom;
  const weekKeyRef = useRef(weekKey);
  weekKeyRef.current = weekKey;
  const activeSeasonalPlayRef = useRef(activeSeasonalPlay);
  activeSeasonalPlayRef.current = activeSeasonalPlay;
  const attemptRef = useRef(attempt);
  attemptRef.current = attempt;
  const activeFeaturedDay = isFeatured ? game.customLevel?.key.replace(/^featured-/, '') ?? '' : weekKey;
  const activeFeaturedItem = isFeatured ? featured.find((f) => f.day === activeFeaturedDay) ?? null : null;
  const isSponsoredPuzzle = Boolean(
    ENABLE_SPONSORS &&
      activeFeaturedItem &&
      (activeFeaturedItem.sponsorName || activeFeaturedItem.sponsorshipId || activeFeaturedItem.sponsorId),
  );
  const isNeighborWeekly = Boolean(isDaily && isFeatured && activeFeaturedItem && !isSponsoredPuzzle);
  const weeklyNeighborAttribution =
    isNeighborWeekly && activeFeaturedItem
      ? `Weekly Neighbor Spotlight · ${sanitizePostcardCounty(activeFeaturedItem.county, 'Iowa')}, IA · ${formatCommunityPostcardCredit(activeFeaturedItem.credit).fullText}`
      : null;
  const remaining = totalRemainingTiles(game.board);
  const remainingUnits = totalRemainingWorkUnits(game.board);
  const frozenRemaining = remainingFrozenCount(game.board);
  const prevFrozenRemainingRef = useRef(frozenRemaining);
  const reachable = useMemo(() => {
    const colors = new Set<number>();
    game.board.forEach((row) =>
      row.forEach((tile) => {
        if (tile.state === 'SOLID' && tile.isAccessible && !tile.isHidden) colors.add(tile.colorId);
      }),
    );
    return colors;
  }, [game.board]);
  const complete = isComplete(game);
  const gameOver = isJam(game);
  const queueEmpty = game.columns.every((column) => column.length === 0);
  const slotsFull = game.slots.length >= game.slotCapacity;
  const displayDifficulty = resolveDisplayDifficulty(level);
  const tierClass = displayDifficulty.tierClass;
  const [introLevel, setIntroLevel] = useState<number | null>(null);
  const [countyIntroLevel, setCountyIntroLevel] = useState<number | null>(null);
  const [weeklyTipIdInAttempt, setWeeklyTipIdInAttempt] = useState<string | null>(null);
  const [weeklyTipFinishedInAttempt, setWeeklyTipFinishedInAttempt] = useState(false);
  const lastCountyIntroRef = useRef<number | null>(null);
  const countyIntroActive = countyIntroLevel !== null && countyIntroLevel === level.id && !isCustom;
  // Anything covering the board (pause menu, feature card, an ad) freezes the level.
  const showHiddenBoxIntro =
    screen === 'game' &&
    !progress.seenFeatures.includes('hidden-box') &&
    game.columns.some((column) => column.slice(0, 3).some((block) => block.isMystery));
  const showLockedIntro =
    screen === 'game' &&
    !progress.seenFeatures.includes('locked-crate') &&
    game.columns.some((column) => column.slice(0, 3).some((block) => Boolean(block.isLocked)));
  const showHitchedIntro =
    screen === 'game' &&
    !progress.seenFeatures.includes('hitched-box') &&
    game.columns.some((column) => column.slice(0, 3).some((block) => Boolean(block.linkId)));
  const showHiddenTileIntro =
    screen === 'game' &&
    !progress.seenFeatures.includes('hidden-tile') &&
    game.board.some((row) => row.some((tile) => Boolean(tile.isHidden)));
  // Each booster unlocks once at its exact unlockLevel with a "Booster Unlock" pop-up (never stacked or backlogged).
  const candidateBoosterIntro: BoosterDef | null = resolveBoosterIntro({
    boosters: BOOSTERS,
    levelId: level.id,
    isCustom,
    isShowdown,
    seenFeatures: progress.seenFeatures,
    screen,
  });
  const candidateFeatureIntro =
    isShowdown || isCustom
      ? null
      : showLockedIntro
        ? 'locked-crate'
        : showHitchedIntro
          ? 'hitched-box'
          : showHiddenTileIntro
            ? 'hidden-tile'
            : null;
  const hasAdOverlay = adRequest !== null || interstitialRequest !== null || postLevelAdPrep;
  const hasVictoryOverlay = (complete && !isShowdown) || showdownResult !== null;
  const hasUtilityModal =
    dieselSheet !== null ||
    speedOfferOpen ||
    boosterOffer !== null ||
    popCanHelpOpen ||
    supporterPromptOpen;
  const activeGameModal = resolveActiveGameModal({
    screen,
    hasAdOverlay,
    hasVictoryOverlay,
    hasRoadsideSnapshot: roadsideSnapshot !== null,
    hasGameOver: gameOver && !isShowdown,
    hasPauseOrLeave: paused || leaveIntent !== null,
    hasCountyIntro: countyIntroActive,
    hasUtilityModal,
    hasBoosterIntro: candidateBoosterIntro !== null,
    hasFeatureIntro: candidateFeatureIntro !== null,
  });
  const boosterIntro: BoosterDef | null =
    activeGameModal === 'booster-intro' ? candidateBoosterIntro : null;
  const activeFeatureIntro =
    activeGameModal === 'feature-intro' ? candidateFeatureIntro : null;
  const activeFtueStep =
    screen === 'game'
      ? resolveFtueStep({
          levelId: level.id,
          isCustom,
          isShowdown,
          progress,
          hasActiveModal: activeGameModal !== null || armed !== null || introLevel !== null,
          clockStarted: game.clockStarted,
          gameOver,
          complete,
        })
      : null;
  const ftueHighlightCol =
    activeFtueStep?.highlightTarget === 'accessible-piece'
      ? findFtueHighlightColumn(game.columns, reachable)
      : null;

  const showKeyLockIntro =
    screen === 'game' &&
    !progress.seenFeatures.includes('key-lock') &&
    game.columns.some((column) => column.some((block) => isBlockKeyLocked(block, lockedKeys)));
  const showFrozenTileIntro =
    screen === 'game' &&
    !progress.seenFeatures.includes('frozen-tile') &&
    frozenRemaining > 0;
  type MechanicTip = {
    id: 'hidden-box' | 'key-lock' | 'frozen-tile' | 'locked-crate' | 'hitched-box' | 'hidden-tile';
    badge: string;
    title: string;
    body: string;
  };
  const candidateMechanicTip: MechanicTip | null =
    screen === 'game' &&
    !isShowdown &&
    activeGameModal === null &&
    !activeFtueStep &&
    !complete &&
    !gameOver &&
    !paused &&
    armed === null &&
    introLevel === null
      ? showKeyLockIntro
        ? {
            id: 'key-lock',
            badge: '🔑',
            title: 'Key & Lock',
            body: 'Clear tiles to reach the matching key on the board to unlock this basket!',
          }
        : showHiddenBoxIntro
          ? {
              id: 'hidden-box',
              badge: '?',
              title: 'Mystery Basket',
              body: 'Clear the basket in front to reveal its true color and number!',
            }
          : showFrozenTileIntro
            ? {
                id: 'frozen-tile',
                badge: '❄️',
                title: 'Frozen Tiles',
                body: 'Frozen tiles take 2 raccoons: first cracks the frost, second collects the tile!',
              }
            : isCustom && showLockedIntro
              ? {
                  id: 'locked-crate',
                  badge: '🔒',
                  title: 'Padlocked Block',
                  body: 'When it reaches the top row, dispatch a block from another column (or spin the Windmill) to pop the padlock!',
                }
              : isCustom && showHitchedIntro
                ? {
                    id: 'hitched-box',
                    badge: '🔗',
                    title: 'Hitched Pair',
                    body: 'Coupled blocks dispatch together — keep 2 holding slots open before tapping!',
                  }
                : isCustom && showHiddenTileIntro
                  ? {
                      id: 'hidden-tile',
                      badge: '?',
                      title: 'Foggy ? Pixels',
                      body: 'Pixels under "?" reveal their true color as soon as an adjacent tile is harvested!',
                    }
                  : null
      : null;

  // C6: Custom/Weekly puzzles allow strictly at most ONE non-blocking contextual mechanic tip per attempt.
  const activeMechanicTip: MechanicTip | null =
    isCustom && (weeklyTipFinishedInAttempt || (weeklyTipIdInAttempt !== null && candidateMechanicTip?.id !== weeklyTipIdInAttempt))
      ? null
      : candidateMechanicTip;

  useEffect(() => {
    if (isCustom && activeMechanicTip && weeklyTipIdInAttempt === null) {
      setWeeklyTipIdInAttempt(activeMechanicTip.id);
    }
  }, [isCustom, activeMechanicTip, weeklyTipIdInAttempt]);

  const dismissMechanicTip = useCallback(
    (featureId: string) => {
      if (isCustomRef.current) {
        setWeeklyTipFinishedInAttempt(true);
      }
      const current = progressRef.current;
      if (current.seenFeatures.includes(featureId)) return;
      const updated = { ...current, seenFeatures: [...current.seenFeatures, featureId] };
      progressRef.current = updated;
      saveProgress(updated);
      setProgress(updated);
    },
    [],
  );
  const lossAnalysis = useMemo(
    () =>
      gameOver && !isShowdown
        ? analyzeLossState(game, {
            rescued: usedRescue,
            canRescue: !usedRescue,
            palette: level.palette,
          })
        : null,
    [gameOver, isShowdown, game, usedRescue, level.palette],
  );
  const frozen =
    paused ||
    appBackgrounded ||
    adPlaying ||
    isAdCurrentlyDisplaying() ||
    countyIntroActive ||
    showdownResult !== null ||
    adRequest !== null ||
    interstitialRequest !== null ||
    postLevelAdPrep ||
    speedOfferOpen ||
    roadsideSnapshot !== null ||
    activeFeatureIntro !== null ||
    boosterIntro !== null ||
    boosterOffer !== null ||
    armed !== null ||
    dieselSheet !== null ||
    leaveIntent !== null ||
    popCanHelpOpen ||
    supporterPromptOpen;

  // Vintage postal-stamp progress milestones (25% / 50% / 75%): strictly tile-only via
  // computeBoardProgress().clearedTiles / totalTiles (excludes frozen-tile crack damage).
  const milestoneBoardProgress = useMemo(
    () => computeBoardProgress(game),
    [game.board, level],
  );
  const milestoneRunKey = `${level.key}:${attempt}`;
  const milestoneSuppressed = isMilestoneSuppressed({
    screen,
    isShowdown,
    complete,
    hasVictoryOverlay: hasVictoryOverlay || victorySnapshot !== null,
    gameOver,
    finalHarvestActive:
      finalHarvestBanner || competitiveClockRef.current.finalHarvestActive,
    paused,
    frozen,
    hasActiveModal: activeGameModal !== null,
    hasCountyIntro: countyIntroActive,
    hasActiveTutorial:
      activeFtueStep !== null || activeMechanicTip !== null || introLevel !== null,
  });
  const milestoneRunKeyRef = useRef(milestoneRunKey);
  const milestoneStateRef = useRef<GameplayMilestoneState | null>(null);
  if (milestoneStateRef.current === null) {
    milestoneStateRef.current = createMilestoneState(
      milestoneBoardProgress.clearedTiles,
      milestoneBoardProgress.totalTiles,
    );
  }
  const [activeMilestone, setActiveMilestone] = useState<{
    threshold: MilestoneThreshold;
    activeId: number;
  } | null>(null);

  useEffect(() => {
    if (milestoneRunKeyRef.current !== milestoneRunKey) {
      milestoneRunKeyRef.current = milestoneRunKey;
      milestoneStateRef.current = createMilestoneState(
        milestoneBoardProgress.clearedTiles,
        milestoneBoardProgress.totalTiles,
      );
      setActiveMilestone(null);
      return;
    }
    const prev = milestoneStateRef.current!;
    const next = evaluateMilestoneTransition(prev, {
      clearedTiles: milestoneBoardProgress.clearedTiles,
      totalTiles: milestoneBoardProgress.totalTiles,
      suppressed: milestoneSuppressed,
    });
    if (next !== prev) {
      milestoneStateRef.current = next;
      if (next.active !== prev.active || next.activeId !== prev.activeId) {
        setActiveMilestone(
          next.active !== null ? { threshold: next.active, activeId: next.activeId } : null,
        );
      }
    }
  }, [
    milestoneRunKey,
    milestoneBoardProgress.clearedTiles,
    milestoneBoardProgress.totalTiles,
    milestoneSuppressed,
  ]);

  // Real wall-clock auto-dismiss (~1.0s, identical at 1x and 2x; StrictMode & unmount safe).
  useEffect(() => {
    if (!activeMilestone) return undefined;
    const timerId = window.setTimeout(() => {
      if (milestoneStateRef.current) {
        milestoneStateRef.current = dismissActiveMilestone(
          milestoneStateRef.current,
          activeMilestone.activeId,
        );
      }
      setActiveMilestone((curr) =>
        curr && curr.activeId === activeMilestone.activeId ? null : curr,
      );
    }, MILESTONE_DURATION_MS);
    return () => window.clearTimeout(timerId);
  }, [activeMilestone]);

  const saveCheckpointForState = useCallback(
    (
      targetState: GameState,
      overrides?: {
        usedBooster?: boolean;
        usedRescue?: boolean;
        boostersUsedCount?: number;
        status?: ActiveRunStatus;
        dieselCommitted?: boolean;
      },
    ) => {
      if (screenRef.current !== 'game' || isShowdownRef.current) return;
      if (isComplete(targetState)) return;
      const jammed = isJam(targetState);
      const hasStarted =
        targetState.clockStarted || targetState.actionLog.length > 0 || jammed || Boolean(overrides?.usedBooster);
      if (!hasStarted) return;

      let mode: ResumableRunMode | null = null;
      if (isSeasonalRef.current) mode = 'seasonal';
      else if (isAlbumRef.current) mode = 'album';
      else if (isDailyRef.current) mode = 'daily';
      else if (!isCustomRef.current) mode = 'campaign';
      if (!mode) return;

      const lvl = activeLevel(targetState);
      const boardVersion: 1 | 2 = lvl.boardVersion ?? (lvl.campaignLayout ? 2 : 1);
      const timingVersion: 1 | 2 = targetState.timingVersion === 1 ? 1 : 2;
      const status: ActiveRunStatus = overrides?.status ?? (jammed ? 'jammed' : 'active');
      const seasonalEntry = activeSeasonalPlayRef.current;

      saveActiveRunCheckpoint({
        mode,
        levelId: targetState.levelId,
        levelKey: lvl.key,
        boardVersion,
        timingVersion,
        dailyDateKey: mode === 'daily' ? weekKeyRef.current : undefined,
        seasonalStopKey:
          mode === 'seasonal' && seasonalEntry
            ? `${seasonalEntry.collection.id}:${seasonalEntry.postcard.id}`
            : undefined,
        customLevel: targetState.customLevel,
        status,
        usedBooster: overrides?.usedBooster ?? usedBoosterRef.current,
        usedRescue: overrides?.usedRescue ?? usedRescueRef.current,
        boostersUsedCount: overrides?.boostersUsedCount ?? boostersUsedCountRef.current,
        dieselCommitted:
          overrides?.dieselCommitted ?? (dieselChargedAttempt.current === attemptRef.current),
        normalizedElapsedMs: Math.round(competitiveClockRef.current.competitiveTimeMs),
        speed: speedRef.current,
        gameStateSnapshot: targetState,
      });
    },
    [],
  );

  const commitPlayerAction = (
    action: GameAction,
    metaOverride?: {
      usedBooster?: boolean;
      usedRescue?: boolean;
      boostersUsedCount?: number;
      dieselCommitted?: boolean;
    },
  ): boolean => {
    const prev = gameRef.current;
    const next = gameReducer(prev, action);
    if (next === prev) return false;
    gameRef.current = next;
    setRevealInterruptedManual(true);
    if (!competitiveClockRef.current.started && next.clockStarted) {
      competitiveClockRef.current = { ...competitiveClockRef.current, started: true };
    }
    dispatch({ type: 'RESTORE', state: next });
    saveCheckpointForState(next, metaOverride);
    return true;
  };

  // Drain 2x Speed Boost time only while actively playing an unpaused non-Showdown level in the foreground.
  useEffect(() => {
    if (screen !== 'game' || isShowdown || speed !== 2 || frozen || complete || gameOver) return undefined;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      if (document.hidden) {
        last = now;
        return;
      }
      const delta = Math.min(1500, Math.max(0, now - last));
      last = now;
      if (delta <= 0) return;
      const current = progressRef.current;
      if (current.speedBoostMs <= 0) return;
      const nextMs = Math.max(0, current.speedBoostMs - delta);
      const next = { ...current, speedBoostMs: nextMs };
      progressRef.current = next;
      if (nextMs === 0 || Math.floor(nextMs / 1000) !== Math.floor(current.speedBoostMs / 1000)) {
        saveProgress(next);
      }
      setProgress(next);
    }, 200);
    return () => {
      const elapsed = document.hidden ? 0 : Math.min(1500, Math.max(0, performance.now() - last));
      window.clearInterval(timer);
      if (elapsed > 0) {
        const current = progressRef.current;
        if (current.speedBoostMs <= 0) return;
        const next = { ...current, speedBoostMs: Math.max(0, current.speedBoostMs - elapsed) };
        progressRef.current = next;
        saveProgress(next);
        setProgress(next);
      }
    };
  }, [screen, isShowdown, speed, frozen, complete, gameOver]);

  // Automatically drop back to 1x as soon as the 2x timer runs out.
  useEffect(() => {
    if (speed === 2 && progress.speedBoostMs <= 0) {
      setSpeed(1);
      const current = progressRef.current;
      if (current.settings.speed !== 1 && current.settings.speed !== undefined) {
        const next = { ...current, settings: { ...current.settings, speed: 1 as const } };
        progressRef.current = next;
        saveProgress(next);
        setProgress(next);
      }
      flashToast('2x Speed time is up — tap 2x for more!');
    }
  }, [speed, progress.speedBoostMs]);

  const applySupporterPassStatus = (active: boolean) => {
    const current = progressRef.current;
    if (current.hasSupporterPass !== active) {
      const next = { ...current, hasSupporterPass: active };
      progressRef.current = next;
      saveProgress(next);
      setProgress(next);
      if (!(active && isBillingSimulated())) {
        void leaderboardService().syncSupporterPass?.(active, next);
      }
    }
    if (active) {
      setSupporterPromptOpen(false);
    }
  };

  useEffect(() => {
    initAnalytics();
    const unsubscribeExperiments = initExperiments((cfg) => {
      experimentConfigRef.current = cfg;
      setExperimentConfig(cfg);
      configureAdFrequency({
        minLevelsBetween: cfg.interstitial_min_levels,
        minActiveGameplayGapMs: cfg.interstitial_cooldown_min * 60_000,
      });
    });
    ensureFirstSessionStarted();
    trackAppOpened({
      unlocked_level: progressRef.current.unlockedLevel,
      cleared_count: progressRef.current.cleared.length,
      daily_streak: progressRef.current.dailyStreak,
      joined_leaderboard: Boolean(progressRef.current.leaderboardProfile),
      has_supporter_pass: progressRef.current.hasSupporterPass,
    });
    const unsubscribeBilling = onSupporterPassChange((active) => {
      applySupporterPassStatus(active);
    });
    void (async () => {
      await initBilling(progressRef.current.leaderboardProfile?.playerId);
      const active = await checkSupporterPass();
      applySupporterPassStatus(active);
    })();
    registerAdPresenter((placement) => new Promise((resolve) => setAdRequest({ placement, resolve })));
    registerInterstitialPresenter(
      (placement) =>
        new Promise((resolve) => {
          interstitialClosableRef.current = false;
          setInterstitialRequest({ placement, resolve });
        }),
    );

    // Track OS backgrounding vs. ad-return backgrounding, pause active clock/sim, and flush active checkpoint.
    let hiddenAt: number | null = null;
    const handleBackground = () => {
      setAppBackgrounded(true);
      saveCheckpointForState(gameRef.current);
      if (hiddenAt === null) {
        hiddenAt = Date.now();
        trackAppBackgrounded({
          during_ad_display: isAdCurrentlyDisplaying(),
          screen: screenRef.current,
          level_id: screenRef.current === 'game' ? progressRef.current.unlockedLevel : undefined,
        });
      }
    };
    const handleForeground = () => {
      setAppBackgrounded(false);
      if (hiddenAt === null) return;
      const now = Date.now();
      const awayMs = Math.max(0, now - hiddenAt);
      hiddenAt = null;
      const duringAd = isAdCurrentlyDisplaying();
      const source = duringAd ? 'ad_return' : 'os_background';
      if (source === 'os_background' && awayMs >= 1000) {
        recordOsAppResume(now);
      }
      trackGameResumed({
        source,
        during_ad_display: duringAd,
        away_ms: awayMs,
        screen: screenRef.current,
      });
    };
    const onVisibilityChange = () => {
      if (document.hidden) handleBackground();
      else handleForeground();
    };
    const onPageHide = () => {
      setAppBackgrounded(true);
      saveCheckpointForState(gameRef.current);
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    const appStateListener = Capacitor.isNativePlatform()
      ? CapApp.addListener('appStateChange', ({ isActive }) => {
          if (isActive) handleForeground();
          else handleBackground();
        })
      : null;

    return () => {
      unsubscribeExperiments();
      unsubscribeBilling();
      registerAdPresenter(null);
      registerInterstitialPresenter(null);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      if (appStateListener) {
        void appStateListener.then((handle) => handle.remove());
      }
    };
  }, [saveCheckpointForState]);

  activeAttemptRef.current = screen === 'game' ? attempt : -1;
  const victoryReady = complete && !isShowdown && clearedAdHandledAttempt === attempt;
  const startedAttemptRef = useRef(-1);
  const currentMode: TrackedLevelMode = isShowdown
    ? 'showdown'
    : isSeasonal
      ? 'seasonal'
      : isAlbum
        ? 'album'
        : isDaily
          ? 'daily'
          : isCustom
            ? 'custom'
            : 'campaign';

  useEffect(() => {
    if (screen !== 'game' || startedAttemptRef.current === attempt) return;
    startedAttemptRef.current = attempt;
    const wasResumed = resumedAttemptRef.current === attempt;
    if (!wasResumed) {
      boostersUsedCountRef.current = 0;
    }
    if (levelAttemptCountRef.current.key === level.key) {
      levelAttemptCountRef.current = { key: level.key, count: levelAttemptCountRef.current.count + 1 };
    } else {
      levelAttemptCountRef.current = { key: level.key, count: 1 };
    }
    const countySlug = getCountyStamp(level.county)?.slug ?? level.county.toLowerCase().replace(/\s+county$/, '').replace(/[^a-z0-9]+/g, '-');
    trackLevelStarted({
      level_key: level.key,
      level_id: level.id,
      county_id: countySlug,
      mode: currentMode,
      difficulty: level.difficulty.tier,
      attempt_number: levelAttemptCountRef.current.count,
      resumed_checkpoint: wasResumed || undefined,
    });
  }, [screen, attempt, level.key, level.id, level.county, level.difficulty.tier, currentMode]);

  // Pre-load the next native Android interstitial while solving the puzzle so there is zero latency at level end.
  useEffect(() => {
    if (screen !== 'game' || complete || gameOver) return;
    void preloadInterstitial(progress.hasSupporterPass);
  }, [screen, complete, gameOver, attempt, progress.hasSupporterPass]);

  // Show the bottom gameplay adaptive banner only during active unobstructed puzzle play.
  const gameplayBannerActive =
    screen === 'game' &&
    !complete &&
    !gameOver &&
    !frozen &&
    ENABLE_GAMEPLAY_BANNER &&
    !shouldSuppressForcedAds(progress.hasSupporterPass);

  useEffect(() => {
    void syncGameplayBanner({
      visible: gameplayBannerActive,
      hasSupporterPass: progress.hasSupporterPass,
      onHeightChange: setBannerHeightPx,
    });
  }, [gameplayBannerActive, progress.hasSupporterPass]);

  const freshStart = game.undoStack.length === 0 && game.slots.length === 0 && game.collectors.length === 0;
  useEffect(() => {
    // Campaign levels open with the county map intro instead; Daily and other custom boards keep the tier sweep.
    if (isShowdown || !isCustom || !freshStart || displayDifficulty.tag === 'easy') return undefined;
    setIntroLevel(level.id);
    const timer = window.setTimeout(() => setIntroLevel(null), 1700);
    return () => {
      window.clearTimeout(timer);
      setIntroLevel(null);
    };
  }, [level, freshStart, isShowdown, isCustom]);

  useEffect(() => {
    if (screen !== 'game') {
      lastCountyIntroRef.current = null;
      setCountyIntroLevel(null);
      return;
    }
    // Show the county intro when a campaign level is entered, but not on an immediate retry of the same level.
    // Wait for any Roadside Postcard to be dismissed so the intro plays right before the board.
    if (isCustom || !freshStart || roadsideSnapshot || lastCountyIntroRef.current === level.id) return;
    lastCountyIntroRef.current = level.id;
    setCountyIntroLevel(level.id);
  }, [screen, level, freshStart, isCustom, roadsideSnapshot]);
  const dismissCountyIntro = useCallback(() => setCountyIntroLevel(null), []);

  const flashToast = (message: string) => {
    setToastMsg(message);
    window.setTimeout(() => setToastMsg((current) => (current === message ? null : current)), 1900);
  };

  const triggerBlockShake = (blockId: string) => {
    setShakingBlockId(blockId);
    if (shakeTimerRef.current !== null) {
      window.clearTimeout(shakeTimerRef.current);
    }
    shakeTimerRef.current = window.setTimeout(() => {
      setShakingBlockId((cur) => (cur === blockId ? null : cur));
      shakeTimerRef.current = null;
    }, 300);
  };

  const triggerKeyPulse = (keyId: string) => {
    setPulsedKeyId(keyId);
    if (pulsedKeyTimerRef.current !== null) {
      window.clearTimeout(pulsedKeyTimerRef.current);
    }
    pulsedKeyTimerRef.current = window.setTimeout(() => {
      setPulsedKeyId((cur) => (cur === keyId ? null : cur));
      pulsedKeyTimerRef.current = null;
    }, 1400);
  };

  useEffect(() => {
    return () => {
      if (shakeTimerRef.current !== null) {
        window.clearTimeout(shakeTimerRef.current);
      }
      if (pulsedKeyTimerRef.current !== null) {
        window.clearTimeout(pulsedKeyTimerRef.current);
      }
      for (const timer of revealTimersRef.current) {
        window.clearTimeout(timer);
      }
      revealTimersRef.current = [];
      for (const timer of unlockTimersRef.current) {
        window.clearTimeout(timer);
      }
      unlockTimersRef.current = [];
    };
  }, []);

  // Project 7: Detect board key collection (`lockedKeys` shrink) and play restrained unlock cue on matching basket.
  useEffect(() => {
    const prev = prevLockedKeyIdsRef.current;
    const newlyCollectedKeys: string[] = [];
    for (const keyId of prev) {
      if (!lockedKeys.has(keyId)) {
        newlyCollectedKeys.push(keyId);
      }
    }
    prevLockedKeyIdsRef.current = new Set(lockedKeys);
    if (newlyCollectedKeys.length === 0 || screen !== 'game') return;

    if (!progressRef.current.seenFeatures.includes('key-lock')) {
      dismissMechanicTip('key-lock');
    }
    if (pulsedKeyId && newlyCollectedKeys.includes(pulsedKeyId)) {
      setPulsedKeyId(null);
    }

    const unlockedBlocks: string[] = [];
    for (const col of game.columns) {
      for (const blk of col) {
        if (blk.lockKeyId && newlyCollectedKeys.includes(blk.lockKeyId)) {
          unlockedBlocks.push(blk.id);
        }
      }
    }
    if (unlockedBlocks.length === 0) return;

    if (!progressRef.current.settings.particles) return;

    setUnlockingBlockIds((curr) => {
      const next = new Set(curr);
      for (const id of unlockedBlocks) next.add(id);
      return next;
    });
    const timer = window.setTimeout(() => {
      setUnlockingBlockIds((curr) => {
        const next = new Set(curr);
        for (const id of unlockedBlocks) next.delete(id);
        return next;
      });
      unlockTimersRef.current = unlockTimersRef.current.filter((t) => t !== timer);
    }, 560);
    unlockTimersRef.current.push(timer);
  }, [lockedKeys, game.columns, screen, pulsedKeyId, dismissMechanicTip]);

  // Project 8: Auto-dismiss the first-encounter Frozen Tiles tooltip once the player cracks their first frozen tile.
  useEffect(() => {
    if (
      screen === 'game' &&
      frozenRemaining < prevFrozenRemainingRef.current &&
      game.simSteps > 0 &&
      !progressRef.current.seenFeatures.includes('frozen-tile')
    ) {
      dismissMechanicTip('frozen-tile');
    }
    prevFrozenRemainingRef.current = frozenRemaining;
  }, [frozenRemaining, screen, game.simSteps, dismissMechanicTip]);

  // Project 6: Detect Mystery Baskets uncovered to row 0 (isMystery: true -> false) and play restrained flip reveal.
  useEffect(() => {
    const currentMystery = new Set<string>();
    const newlyRevealed: string[] = [];
    for (const column of game.columns) {
      for (const block of column) {
        if (block.isMystery) {
          currentMystery.add(block.id);
        } else if (prevMysteryIdsRef.current.has(block.id)) {
          newlyRevealed.push(block.id);
        }
      }
    }
    prevMysteryIdsRef.current = currentMystery;
    if (newlyRevealed.length === 0 || screen !== 'game') return;

    if (!progressRef.current.seenFeatures.includes('hidden-box')) {
      dismissMechanicTip('hidden-box');
    }
    sfx.tap(progressRef.current.settings);
    if (!progressRef.current.settings.particles) return;

    setRevealedMysteryIds((prev) => {
      const next = new Set(prev);
      for (const id of newlyRevealed) next.add(id);
      return next;
    });
    const timer = window.setTimeout(() => {
      setRevealedMysteryIds((prev) => {
        const next = new Set(prev);
        for (const id of newlyRevealed) next.delete(id);
        return next;
      });
      revealTimersRef.current = revealTimersRef.current.filter((t) => t !== timer);
    }, 460);
    revealTimersRef.current.push(timer);
  }, [game.columns, screen, dismissMechanicTip]);

  const restart = (
    levelId = game.levelId,
    customLevel?: Level,
    showdownMatch: ActiveShowdownMatch | null = null,
    opts?: {
      archiveReplay?: boolean;
      seasonalPlay?: { collection: SeasonalCollection; postcard: SeasonalPostcardItem } | null;
      preserveCheckpoint?: boolean;
      playReveal?: boolean;
    },
  ) => {
    // Invalidate any pending/late-loading interstitial so it can never pop up after the next puzzle starts.
    cancelPendingInterstitial();
    if (!opts?.preserveCheckpoint) {
      clearActiveRunCheckpoint();
    }
    continuingRef.current = false;
    setRevealSessionId((id) => id + 1);
    setRevealEligible(Boolean(opts?.playReveal && !showdownMatch));
    setRevealInterruptedManual(false);
    setHomeHarvest(null);
    pendingHarvestRef.current = null;
    setActiveShowdown(showdownMatch);
    setShowdownResult(null);
    setIsArchiveReplay(Boolean(opts?.archiveReplay));
    setActiveSeasonalPlay(opts?.seasonalPlay ?? null);
    setCountyVisitPromptDismissed(false);
    setWeeklyPromptDismissed(false);
    setArmed(null);
    setBoosterOffer(null);
    setSpeedOfferOpen(false);
    setRoadsideSnapshot(null);
    setPostLevelAdPrep(false);
    setSupporterPromptOpen(false);
    setUsedBooster(false);
    setUsedRescue(false);
    setFinalHarvestBanner(false);
    competitiveClockRef.current = createCompetitiveClock();
    resumedAttemptRef.current = null;
    setFailStep('rescue');
    setPeekingBoard(false);
    setShakingBlockId(null);
    prevMysteryIdsRef.current = new Set();
    setRevealedMysteryIds(new Set());
    setPulsedKeyId(null);
    prevLockedKeyIdsRef.current = new Set();
    setUnlockingBlockIds(new Set());
    setToastMsg(null);
    setVictorySnapshot(null);
    setVictoryProgressBars([]);
    setDismissedPostcard(false);
    setWeeklyTipIdInAttempt(null);
    setWeeklyTipFinishedInAttempt(false);
    setSelectedDebugCollectorId(null);
    setPaused(false);
    setSpeed(showdownMatch ? 1 : effectiveSpeedSetting(progressRef.current));
    const nextAttempt = attempt + 1;
    const nextKey = customLevel?.key ?? levelById(levelId).key;
    attemptCommitIdRef.current = createVictoryCommitId(nextKey, nextAttempt);
    setAttempt(nextAttempt);
    const freshState = createGame(customLevel ?? levelId);
    gameRef.current = freshState;
    dispatch({ type: 'RESTORE', state: freshState });
  };

  // Fetch the reveal photo while the level is being played, so it shows instantly on the postcard.
  useEffect(() => {
    const src = photoUrl(level);
    if (!src) return;
    const image = new Image();
    image.src = src;
    void image.decode?.().catch(() => undefined);
  }, [level]);

  const upcomingLevel = nextLevelId(game.levelId);
  const upcomingLevelObj = useMemo(
    () => (upcomingLevel !== null ? levelById(upcomingLevel) : null),
    [upcomingLevel],
  );
  const nextChapter = upcomingLevel !== null ? chapterOf(upcomingLevel) : null;
  const chapter = CHAPTERS[level.chapter];
  const chapterStep = level.chapterStep;
  const chapterDone = chapterStep === chapter.levelIds.length;

  const updateProgress = (updater: (current: Progress) => Progress): Progress => {
    const current = progressRef.current;
    const updated = updater(current);
    if (updated === current) return current;
    progressRef.current = updated;
    saveProgress(updated);
    setProgress(updated);
    return updated;
  };

  const settleActiveShowdown = (forfeited = false) => {
    if (!activeShowdown || showdownSettledAttemptRef.current === attempt) return;
    showdownSettledAttemptRef.current = attempt;
    const devFinished = Boolean(game.devFinished);
    const rawWallMs = Math.max(
      600,
      Math.round(competitiveClockRef.current.competitiveTimeMs || game.elapsedSeconds * 1000),
    );
    const activeWallMs = devFinished
      ? Math.max(11_000, Math.round(activeShowdown.opponent.elapsedMs * 0.8))
      : rawWallMs;
    const clearedDuel = !forfeited && complete;
    const totalTiles = activeShowdown.board.totalTiles;
    const playerResult: ShowdownRunResult = {
      cleared: clearedDuel,
      tilesCleared: clearedDuel ? totalTiles : Math.max(0, totalTiles - remaining),
      totalTiles,
      elapsedMs: activeWallMs,
    };
    const opponentResult = ghostRunResult(activeShowdown.board, activeShowdown.opponent);
    const won = !forfeited && didPlayerWinShowdown(playerResult, opponentResult);
    const proof = buildReplayProof(game);
    const res = recordShowdownOutcome(progressRef.current, {
      won,
      boardSeed: activeShowdown.board.boardSeed,
      duelRef: activeShowdown.duelId,
      proof,
      devFinished,
    });
    const settledProgress = res.progress;
    const finalOutcome = res.summary;
    if (settledProgress !== progressRef.current) {
      progressRef.current = settledProgress;
      saveProgress(settledProgress);
      setProgress(settledProgress);
    }

    const audioSettings = progressRef.current.settings;
    if (won) {
      sfx.playVictoryFanfare(audioSettings);
      if (finalOutcome.coinsGained > 0) {
        window.setTimeout(() => sfx.playCoinCascade(finalOutcome.coinsGained, audioSettings), 240);
      }
      if (finalOutcome.popCansRaw > 0) {
        window.setTimeout(() => sfx.playPopCanBank(finalOutcome.popCansRaw, audioSettings), 480);
      }
      if (finalOutcome.completedFullLadder || finalOutcome.boosterGranted || finalOutcome.honeyJarsGained > 0) {
        window.setTimeout(() => sfx.playMilestonePop(audioSettings), 640);
      }
    } else {
      sfx.fail(audioSettings);
    }

    if (!devFinished) {
      trackShowdownCompleted({
        result: won ? 'win' : 'loss',
        cleared: clearedDuel,
        elapsed_ms: activeWallMs,
        opponent_elapsed_ms: opponentResult.elapsedMs,
        new_streak: finalOutcome.newStreak,
      });
      void syncShowdownResultToCloud({
        progress: settledProgress,
        boardSeed: activeShowdown.board.boardSeed,
        elapsedMs: activeWallMs,
        recordRun: clearedDuel,
      });
      if (finalOutcome.popCansCounted > 0 && settledProgress.leaderboardProfile) {
        void leaderboardService().syncPendingXp(settledProgress).catch(() => undefined);
      }
    }

    setPaused(false);
    setShowdownResult({
      match: activeShowdown,
      playerResult,
      outcome: finalOutcome,
      forfeited,
    });
  };

  useEffect(() => {
    if (!isShowdown || screen !== 'game') return;
    if (complete || gameOver) {
      settleActiveShowdown(false);
    }
  }, [isShowdown, screen, complete, gameOver, attempt]);

  // Project 1 Locked Rule: Commit level completion & ALL rewards atomically and idempotently
  // BEFORE the Victory animation runs. NEVER run an interstitial between final tile and reveal.
  useEffect(() => {
    if (!complete || isShowdown || screen !== 'game') return;

    const commitId = attemptCommitIdRef.current;
    const activeWallMs = Math.max(
      100,
      Math.round(competitiveClockRef.current.competitiveTimeMs || game.elapsedSeconds * 1000),
    );
    const breakdown = scoreLevelClear(level, activeWallMs / 1000, usedBooster || usedRescue);
    const activeWeek = currentWeekKey();
    const commitMode: 'campaign' | 'daily' | 'album' | 'seasonal' = isSeasonal
      ? 'seasonal'
      : isAlbum
        ? 'album'
        : isDaily
          ? 'daily'
          : 'campaign';

    if (rewardedAttempt.current === attempt || committedVictoryEffectsRef.current.has(commitId)) {
      if (victorySnapshot === null) {
        const cachedSnap = committedSnapshotsRef.current.get(commitId);
        const restoredSnap =
          cachedSnap ??
          createFallbackVictorySnapshot(progressRef.current, {
            commitId,
            mode: commitMode,
            level,
            breakdown,
            activeWallMs,
            activeWeek,
          });
        committedSnapshotsRef.current.set(commitId, restoredSnap);
        setVictorySnapshot(restoredSnap);
        const cachedBars = committedBarsRef.current.get(commitId);
        if (cachedBars && cachedBars.length > 0) {
          setVictoryProgressBars(cachedBars);
        }
      }
      if (clearedAdHandledAttempt !== attempt) {
        setClearedAdHandledAttempt(attempt);
        setPostLevelAdPrep(false);
        setPaused(false);
        setRoadsideSnapshot(null);
        setDismissedPostcard(false);
      }
      return;
    }

    rewardedAttempt.current = attempt;
    committedVictoryEffectsRef.current.add(commitId);
    clearActiveRunCheckpoint();
    // Track verified active foreground play for the 5-minute active-gameplay interstitial cooldown.
    recordActiveGameplayMs(activeWallMs);

    const proof = buildReplayProof(game);
    const devFinished = Boolean(game.devFinished);
    if (!devFinished) {
      const countySlug = getCountyStamp(level.county)?.slug ?? level.county.toLowerCase().replace(/\s+county$/, '').replace(/[^a-z0-9]+/g, '-');
      trackLevelCompleted({
        level_key: level.key,
        level_id: level.id,
        county_id: countySlug,
        difficulty: level.difficulty.tier,
        mode: currentMode,
        stars: breakdown.stars,
        used_booster: usedBooster || usedRescue,
        boosters_used: boostersUsedCountRef.current,
        rescue_used: usedRescue,
        attempt_number: Math.max(1, levelAttemptCountRef.current.count),
        elapsed_ms: activeWallMs,
        normalized_active_time_ms: activeWallMs,
        timing_version: game.timingVersion ?? 2,
        final_harvest_triggered: finalHarvestBanner || competitiveClockRef.current.finalHarvestActive,
      });
    }
    sessionWinsRef.current += 1;
    setVictoryWinCount(sessionWinsRef.current);

    const progressBefore = progressRef.current;
    const prevRankIdx = rankForPopCans(progressBefore.popCans).index;

    // Project 11: Compute idempotent seasonal postcard progress BEFORE committing victory (0 Pop Cans!).
    let seasonalBarInput: {
      collectionId: string;
      collectionTitle: string;
      beforeCleared: number;
      afterCleared: number;
      total: number;
      rewardHint?: string;
    } | null = null;
    let seasonalCoinsAwarded = 0;
    if (isSeasonal && activeSeasonalPlay && !committedSeasonalIdsRef.current.has(commitId)) {
      committedSeasonalIdsRef.current.add(commitId);
      const { collection, postcard } = activeSeasonalPlay;
      const prevRec = getSeasonalCollectionRecord(seasonalProgressRef.current, collection.id);
      const beforeCleared = prevRec.clearedPostcardIds.length;
      const seasonalRes = recordSeasonalPostcardClear(
        seasonalProgressRef.current,
        collection,
        postcard.id,
        breakdown.stars,
      );
      seasonalCoinsAwarded = devFinished ? 0 : seasonalRes.coinsEarned;
      seasonalProgressRef.current = seasonalRes.state;
      saveSeasonalProgress(seasonalRes.state);
      setSeasonalProgress(seasonalRes.state);
      seasonalBarInput = {
        collectionId: collection.id,
        collectionTitle: collection.title,
        beforeCleared,
        afterCleared: seasonalRes.record.clearedPostcardIds.length,
        total: collection.postcards.length,
        rewardHint:
          resolveEffectiveSeasonalStatus(collection) === 'active'
            ? 'Live Stamp'
            : 'Archive Stamp',
      };
      if (!devFinished) {
        const effMode = resolveEffectiveSeasonalStatus(collection) === 'active' ? 'live' : 'archive';
        if (seasonalRes.firstStartOfCollection) {
          void recordSeasonalCollectionMetric(collection.id, 'start');
        }
        if (seasonalRes.firstClearOfPostcard) {
          void recordSeasonalCollectionMetric(collection.id, 'postcard_clear');
        }
        trackSeasonalPostcardCleared({
          collection_id: collection.id,
          postcard_id: postcard.id,
          stars: breakdown.stars,
          mode: effMode,
        });
        if (seasonalRes.justCompletedCollection && seasonalRes.awardedMode) {
          void recordSeasonalCollectionMetric(
            collection.id,
            seasonalRes.awardedMode === 'live' ? 'live_complete' : 'archive_complete',
          );
          trackSeasonalCollectionCompleted({
            collection_id: collection.id,
            completion_mode: seasonalRes.awardedMode,
            stamp_id: collection.stampId,
            cosmetic_id: seasonalRes.unlockedCosmeticId,
          });
          if (seasonalRes.unlockedCosmeticId) {
            const nextP = unlockSeasonalCosmetic(passportRef.current, seasonalRes.unlockedCosmeticId);
            if (nextP !== passportRef.current) {
              passportRef.current = nextP;
              savePassportState(nextP);
              setPassportState(nextP);
            }
          }
          flashToast(
            seasonalRes.awardedMode === 'live'
              ? `Live Event Stamp Earned: ${collection.stampTitle}!`
              : `Archive Stamp Earned: ${collection.stampTitle}!`,
          );
        }
      }
    }

    const commitInput = {
      commitId,
      mode: commitMode,
      level,
      breakdown,
      activeWallMs,
      usedBooster,
      usedRescue,
      devFinished,
      proof,
      activeWeek,
      isFeatured,
      isArchiveReplay,
      seasonalCoinsAwarded,
      persist: true,
    } as const;

    // Synchronously compute and persist Victory progress BEFORE updating React state with a pure value.
    const commitResult = commitLevelVictoryIdempotent(progressBefore, commitInput);
    const settledAfterWin = commitResult.progress;
    if (settledAfterWin !== progressRef.current) {
      progressRef.current = settledAfterWin;
      setProgress(settledAfterWin);
    }

    const snap: VictoryCommitSnapshot =
      commitResult.snapshot ??
      committedSnapshotsRef.current.get(commitId) ??
      createFallbackVictorySnapshot(settledAfterWin, commitInput, {
        wasClearedBefore: progressBefore.cleared.includes(level.id),
        countyJustCompleted: !isCustom && willCompleteChapter(progressBefore, level.id),
      });
    committedSnapshotsRef.current.set(commitId, snap);
    setVictorySnapshot(snap);

    // Project 9: Auto-track Complementary Daily Missions + Great Iowa Road Trip (all eligible play modes,
    // including post-100 replays & Weekly Puzzles) and compute up to 2 highest-priority Victory progress bars.
    const boardTilesCount = level.board.reduce(
      (sum, row) => sum + row.filter((colorId) => colorId !== 0).length,
      0,
    );
    const distinctColorsCount = Object.keys(level.palette).length;
    const cratesDispatchedCount = Math.max(
      1,
      game.actionLog.filter((entry) => entry.t === 'S').length,
    );
    const countyClearedAfter = chapter.levelIds.filter((id) =>
      settledAfterWin.cleared.includes(id),
    ).length;
    const countyClearedBefore = Math.max(
      0,
      countyClearedAfter - (!isCustom && !snap.wasClearedBefore ? 1 : 0),
    );
    const beforeMeta = metaRef.current;
    let afterMeta = beforeMeta;
    if (!committedMetaIdsRef.current.has(commitId) && !commitResult.duplicate) {
      committedMetaIdsRef.current.add(commitId);
      afterMeta = recordMetaGameplayEvent(
        beforeMeta,
        {
          tilesCollected: boardTilesCount,
          starsEarned: snap.stars,
          cleanClear: snap.stars === 3 && !usedBooster && !usedRescue,
          colorsCleared: distinctColorsCount,
          cratesDispatched: cratesDispatchedCount,
          mode: commitMode,
          devFinished,
        },
        {
          unlockedLevel: settledAfterWin.unlockedLevel,
          missionCount: experimentConfigRef.current.daily_mission_count,
        },
      );
      if (afterMeta !== beforeMeta) {
        metaRef.current = afterMeta;
        saveMetaProgression(afterMeta);
        setMeta(afterMeta);
      }
    }

    const bars =
      committedBarsRef.current.get(commitId) ??
      selectVictoryProgressBars({
        beforeMeta,
        afterMeta,
        chapter,
        countyClearedBefore,
        countyClearedAfter,
        isCustom,
        includeWeeklyRoadTrip: experimentConfigRef.current.weekly_progress_surface !== 'mailbox_only',
        seasonalProgressBar: seasonalBarInput,
      });
    committedBarsRef.current.set(commitId, bars);
    setVictoryProgressBars(bars);

    if (!devFinished && !commitResult.duplicate) {
      if (snap.coinsEarned > 0) {
        trackCurrencyEarned({
          currency: 'coins',
          amount: snap.coinsEarned,
          source: `level_${commitMode}`,
          balance_after: settledAfterWin.coins,
        });
      }
      if (snap.sweetCornEarned > 0) {
        trackCurrencyEarned({
          currency: 'sweet_corn',
          amount: snap.sweetCornEarned,
          source: snap.countyJustCompleted ? 'county_complete' : `level_${commitMode}`,
        });
      }
      if (snap.bonusBooster) {
        trackCurrencyEarned({
          currency: 'boosters',
          amount: 1,
          source: 'clean_clear_drop',
        });
      }
    }

    // Project 10: Record authentic county completion timestamp (never fabricated for legacy clears)
    // and update permanent Passport grand seals cleanly.
    if (!isCustom && !committedPassportIdsRef.current.has(commitId)) {
      committedPassportIdsRef.current.add(commitId);
      const updatedOverview = computePassportOverview({
        progress: settledAfterWin,
        chapters: CHAPTERS,
        levels: LEVELS,
        countyCompletedAt: passportRef.current.countyCompletedAt,
        seasonalStampIds: afterMeta.collectedStamps.map((s) => s.id),
        permanentSeals: passportRef.current.permanentSeals,
      });
      let nextPassport = passportRef.current;
      if (snap.countyJustCompleted) {
        nextPassport = recordCountyCompletionTimestamp(nextPassport, chapter.county);
      }
      if (updatedOverview.iowaRoadTripChampion) {
        nextPassport = recordPermanentSeal(nextPassport, 'iowa_road_trip_champion');
      }
      if (updatedOverview.goldenIowaPassport) {
        nextPassport = recordPermanentSeal(nextPassport, 'golden_iowa_passport');
      }
      if (nextPassport !== passportRef.current) {
        passportRef.current = nextPassport;
        savePassportState(nextPassport);
        setPassportState(nextPassport);
      }
      if (snap.countyJustCompleted) {
        const countyStarsTotal = chapter.levelIds.reduce((sum, id) => {
          const lvl = LEVELS.find((item) => item.id === id);
          return sum + (lvl ? Math.max(2, settledAfterWin.stars[lvl.key] ?? 2) : 0);
        }, 0);
        const maxCountyStars = chapter.levelIds.length * 3;
        trackCountyFinaleCompleted({
          county: chapter.county,
          mastery_tier: computeMasteryTier(
            chapter.levelIds.length,
            chapter.levelIds.length,
            countyStarsTotal,
          ),
          stars_earned: countyStarsTotal,
          max_stars: maxCountyStars,
        });
      }
    }

    if (snap.unlockedReferralNow) {
      flashToast(`Neighbor Invite Unlocked! +${REFERRAL_REWARD_COINS} Coins`);
      void syncNeighborReferrals(settledAfterWin).catch(() => undefined);
    }
    if (commitMode === 'daily' && !devFinished && !commitResult.duplicate) {
      trackDailyPuzzleCompleted({
        date_ct: activeWeek,
        stars: breakdown.stars,
        streak: Math.max(1, snap.resultingStreak),
        elapsed_ms: activeWallMs,
        is_replay: Boolean(snap.dailyWasReplay),
      });
    }

    const unlockedPostcardLevel = !isCustom && level.postcard && !snap.wasClearedBefore ? level : null;
    const levelTitle = isDaily
      ? 'Weekly Puzzle Clear!'
      : isAlbum
        ? 'Snapshot Clear!'
        : snap.countyJustCompleted
          ? `${chapter.county.replace(/ County$/, '')} County Clear!`
          : unlockedPostcardLevel
            ? 'Postcard Unlocked!'
            : `Level ${level.id} Clear!`;
    const hasMilestoneForAudio =
      Boolean(level.postcard) ||
      snap.countyJustCompleted ||
      rankForPopCans(settledAfterWin.popCans).index > prevRankIdx ||
      (commitMode === 'daily' &&
        !snap.dailyWasReplay &&
        (snap.resultingStreak === 3 ||
          snap.resultingStreak === 7 ||
          snap.resultingStreak === 14 ||
          snap.resultingStreak % 10 === 0));

    pendingHarvestRef.current = {
      id: attempt + 1,
      levelTitle,
      stars: snap.stars,
      coinsBefore: snap.coinsBefore,
      coinsEarned: snap.coinsEarned,
      popCansBefore: snap.popCansBefore,
      popCansEarned: snap.popCansEarned,
      postcardsBefore: snap.postcardsBefore,
      postcardsEarned: snap.postcardsEarned,
      dieselBefore: snap.dieselBefore,
      dieselEarned: snap.sweetCornEarned,
      bonusBooster: snap.bonusBooster,
      unlockedPostcardLevel,
      milestone: hasMilestoneForAudio,
    };

    // Immediately transition into the continuous progressive Victory Reveal — NEVER gate behind an ad!
    setClearedAdHandledAttempt(attempt);
    setPostLevelAdPrep(false);
    setPaused(false);
    setRoadsideSnapshot(null);
    setDismissedPostcard(false);
    sfx.playVictoryFanfare(progressRef.current.settings);
    if (level.postcard || snap.countyJustCompleted) {
      sfx.celebrate(progressRef.current.settings);
    }
  }, [complete, attempt, screen, isShowdown, isCustom, isDaily, isAlbum, isSeasonal, isFeatured, isArchiveReplay, activeSeasonalPlay, currentMode, level, chapter, game, usedBooster, usedRescue, finalHarvestBanner, victorySnapshot, clearedAdHandledAttempt]);

  // Auto-dismiss Level 1 FTUE cleanly once the player makes their first tap/progress.
  useEffect(() => {
    if (
      screen !== 'game' ||
      isCustom ||
      isShowdown ||
      level.id !== 1 ||
      !game.clockStarted ||
      progress.seenFeatures.includes('ftue-lv1') ||
      progress.unlockedLevel > 10 ||
      progress.cleared.length > 5
    ) {
      return;
    }
    updateProgress((current) =>
      current.seenFeatures.includes('ftue-lv1')
        ? current
        : { ...current, seenFeatures: [...current.seenFeatures, 'ftue-lv1'] },
    );
  }, [
    screen,
    isCustom,
    isShowdown,
    level.id,
    game.clockStarted,
    progress.seenFeatures,
    progress.unlockedLevel,
    progress.cleared.length,
  ]);

  // Mark the active level's FTUE tip as seen once the level is cleared so seenFeatures stays consistent.
  useEffect(() => {
    if (screen !== 'game' || isCustom || isShowdown || !complete) return;
    if (level.id < 1 || level.id > 5) return;
    const ftueKey = `ftue-lv${level.id}`;
    if (progress.seenFeatures.includes(ftueKey)) return;
    updateProgress((current) =>
      current.seenFeatures.includes(ftueKey)
        ? current
        : { ...current, seenFeatures: [...current.seenFeatures, ftueKey] },
    );
  }, [screen, isCustom, isShowdown, complete, level.id, progress.seenFeatures]);

  const dismissFtueStep = (stepId: FtueStepId) => {
    sfx.tap(progress.settings);
    updateProgress((current) =>
      current.seenFeatures.includes(stepId)
        ? current
        : { ...current, seenFeatures: [...current.seenFeatures, stepId] },
    );
  };

  useEffect(() => {
    if (gameOver && !isShowdown && screen === 'game') {
      setFailStep(usedRescue ? 'failed' : 'rescue');
      setPeekingBoard(false);
      saveCheckpointForState(gameRef.current, { status: 'jammed' });
      sfx.fail(progress.settings);
      if (failedTrackedAttemptRef.current !== attempt) {
        failedTrackedAttemptRef.current = attempt;
        const analysis = analyzeLossState(game, {
          rescued: usedRescue,
          canRescue: !usedRescue,
          palette: level.palette,
        });
        const countySlug = getCountyStamp(level.county)?.slug ?? level.county.toLowerCase().replace(/\s+county$/, '').replace(/[^a-z0-9]+/g, '-');
        trackLevelFailed({
          level_key: level.key,
          level_id: level.id,
          county_id: countySlug,
          difficulty: level.difficulty.tier,
          mode: currentMode,
          tiles_remaining: analysis.remainingTiles,
          attempt_number: Math.max(1, levelAttemptCountRef.current.count),
          failure_reason: analysis.diagnosisCode,
          percent_cleared: analysis.pctCollected,
          pct_collected: analysis.pctCollected,
          remaining_tiles: analysis.remainingTiles,
          diagnosis_code: analysis.diagnosisCode,
          rescue_available: analysis.canOfferRescue,
        });
      }
    }
  }, [gameOver, isShowdown, screen, attempt, progress.settings, level.key, level.id, level.county, level.difficulty.tier, level.palette, currentMode, game, usedRescue]);

  const boosterUnlocked = (booster: BoosterDef) =>
    !isShowdown &&
    (isCustom ? currentLevelId(progress) >= booster.unlockLevel : level.id >= booster.unlockLevel);
  const visibleRows = 3;
  const hasPitchableSlot = game.slots.some((slot) => canPickUpSlot(game, slot.boxIndex));

  const spendBooster = (id: BoosterId) => {
    boostersUsedCountRef.current += 1;
    updateProgress((current) => ({ ...current, boosters: { ...current.boosters, [id]: Math.max(0, current.boosters[id] - 1) } }));
    trackCurrencySpent({
      currency: 'boosters',
      amount: 1,
      source: `puzzle_${id}`,
    });
    setUsedBooster(true);
    sfx.pick(progress.settings);
  };

  const runRewardedAd = async (placement: AdPlacement): Promise<RewardedResult> => {
    setAdPlaying(true);
    try {
      return await showRewarded(placement);
    } finally {
      setAdPlaying(false);
    }
  };

  const tapBooster = (booster: BoosterDef) => {
    if (isShowdown || !boosterUnlocked(booster) || complete || gameOver) return;
    sfx.tap(progress.settings);
    if (armed === booster.id) {
      setArmed(null);
      return;
    }
    if (progress.boosters[booster.id] <= 0) {
      setBoosterOffer(booster.id);
      return;
    }
    if (booster.id === 'extraSlot') {
      if (game.slotCapacity >= MAX_SLOTS) return;
      const nextCount = boostersUsedCountRef.current + 1;
      if (commitPlayerAction({ type: 'ADD_SLOT' }, { usedBooster: true, boostersUsedCount: nextCount })) {
        spendBooster('extraSlot');
      }
    } else if (booster.id === 'shuffle') {
      const nextCount = boostersUsedCountRef.current + 1;
      if (
        commitPlayerAction(
          { type: 'SHUFFLE', seed: Math.floor(Math.random() * 1e9) },
          { usedBooster: true, boostersUsedCount: nextCount },
        )
      ) {
        spendBooster('shuffle');
      }
    } else if (booster.id === 'pickUp') {
      if (!hasPitchableSlot) {
        flashToast('Put a box into a holding slot first to pitch it back!');
        return;
      }
      setRevealInterruptedManual(true);
      setArmed('pickUp');
    } else {
      setRevealInterruptedManual(true);
      setArmed(booster.id);
    }
  };

  // Called when the player taps a slot or revealed box while an armed booster (Pitchfork / Combine) is waiting.
  const applySlotBooster = (boxIndex: number, colorId: number) => {
    if (armed === 'pickUp') {
      if (!canPickUpSlot(game, boxIndex)) return;
      const nextCount = boostersUsedCountRef.current + 1;
      if (
        commitPlayerAction(
          { type: 'PICK_UP_SLOT', slotIndex: boxIndex },
          { usedBooster: true, boostersUsedCount: nextCount },
        )
      ) {
        spendBooster('pickUp');
        setArmed(null);
      }
    } else if (armed === 'combine') {
      applyTrayCombine(colorId);
    }
  };

  const applyTrayCombine = (colorId: number) => {
    if (armed !== 'combine') return;
    if (!canHarvestColor(game.board, colorId)) {
      const hasLockedCover = Boolean(game.boardCovers?.some((c) => !c.unlocked));
      flashToast(
        hasLockedCover
          ? 'Open the locked countdown cover before harvesting this color.'
          : 'Collect the marked flowers to unseal this color before harvesting it.',
      );
      return;
    }
    const nextCount = boostersUsedCountRef.current + 1;
    if (
      commitPlayerAction(
        { type: 'CLEAR_COLOR', colorId },
        { usedBooster: true, boostersUsedCount: nextCount },
      )
    ) {
      spendBooster('combine');
      setArmed(null);
    }
  };

  const grantBooster = (id: BoosterId) => {
    updateProgress((current) => ({ ...current, boosters: { ...current.boosters, [id]: current.boosters[id] + 1 } }));
    setBoosterOffer(null);
    sfx.win(progress.settings);
  };

  const buyBoosterWithAd = async (id: BoosterId) => {
    if ((await runRewardedAd('booster')) === 'rewarded') {
      grantBooster(id);
      trackCurrencyEarned({ currency: 'boosters', amount: 1, source: `rewarded_ad_${id}` });
    }
  };

  const buyBoosterWithCoins = (id: BoosterId) => {
    const cost = boosterById(id).coinCost;
    if (progress.coins < cost) return;
    const nextCoins = Math.max(0, progress.coins - cost);
    updateProgress((current) => ({ ...current, coins: current.coins - cost }));
    trackCurrencySpent({ currency: 'coins', amount: cost, source: `buy_booster_${id}`, balance_after: nextCoins });
    trackCurrencyEarned({ currency: 'boosters', amount: 1, source: `buy_booster_${id}` });
    grantBooster(id);
  };

  const claimBoosterIntro = (booster: BoosterDef) => {
    sfx.tap(progress.settings);
    const featureKey = `booster-${booster.id}`;
    updateProgress((current) =>
      current.seenFeatures.includes(featureKey)
        ? current
        : {
            ...current,
            seenFeatures: [...current.seenFeatures, featureKey],
            boosters: { ...current.boosters, [booster.id]: current.boosters[booster.id] + BOOSTER_UNLOCK_GRANT },
          },
    );
  };

  // Out of Slots rescue: clear 2 jammed slots back to the queue (via ad or coins), Pitchfork 1 box, or Hitch a Hay Wagon.
  const extraSlotDef = boosterById('extraSlot');
  const pickUpDef = boosterById('pickUp');
  const canExtraSlotRescue = gameOver && boosterUnlocked(extraSlotDef) && game.slotCapacity < MAX_SLOTS && progress.boosters.extraSlot > 0;
  const canPickUpRescue = gameOver && boosterUnlocked(pickUpDef) && hasPitchableSlot && progress.boosters.pickUp > 0;

  const reviveWithAd = async () => {
    if ((await runRewardedAd('continue')) === 'rewarded') {
      commitPlayerAction(
        { type: 'REVIVE_CLEAR_SLOTS', count: 2 },
        { usedBooster: true, usedRescue: true },
      );
      setUsedBooster(true);
      setUsedRescue(true);
      sfx.win(progress.settings);
      trackEvent('rescue_used', { level_id: level.id, method: 'ad' });
    }
  };

  const reviveWithCoins = () => {
    if (progress.coins < REVIVE_COIN_COST) return;
    const nextCoins = Math.max(0, progress.coins - REVIVE_COIN_COST);
    updateProgress((current) => ({ ...current, coins: current.coins - REVIVE_COIN_COST }));
    trackCurrencySpent({ currency: 'coins', amount: REVIVE_COIN_COST, source: 'revive_slots', balance_after: nextCoins });
    commitPlayerAction(
      { type: 'REVIVE_CLEAR_SLOTS', count: 2 },
      { usedBooster: true, usedRescue: true },
    );
    setUsedBooster(true);
    setUsedRescue(true);
    sfx.win(progress.settings);
    trackEvent('rescue_used', { level_id: level.id, method: 'coins' });
  };

  const rescueWithExtraSlot = () => {
    if (!canExtraSlotRescue) return;
    const nextCount = boostersUsedCountRef.current + 1;
    if (
      commitPlayerAction(
        { type: 'ADD_SLOT' },
        { usedBooster: true, usedRescue: true, boostersUsedCount: nextCount },
      )
    ) {
      setUsedRescue(true);
      spendBooster('extraSlot');
      trackEvent('rescue_used', { level_id: level.id, method: 'extra_slot_booster' });
    }
  };

  const rescueWithPickUp = () => {
    if (!canPickUpRescue) return;
    const last = [...game.slots].reverse().find((slot) => canPickUpSlot(game, slot.boxIndex));
    if (!last) return;
    const nextCount = boostersUsedCountRef.current + 1;
    if (
      commitPlayerAction(
        { type: 'PICK_UP_SLOT', slotIndex: last.boxIndex },
        { usedBooster: true, usedRescue: true, boostersUsedCount: nextCount },
      )
    ) {
      setUsedRescue(true);
      spendBooster('pickUp');
      trackEvent('rescue_used', { level_id: level.id, method: 'pickup_booster' });
    }
  };

  /* ---------- Diesel (lives) ---------- */
  // Only road-trip levels use diesel; the Daily Puzzle, Neighbors' Postcards and Studio playtests are free.
  const ensureDiesel = (tank: Progress = progress) => {
    if (canStartWithDiesel(tank)) return true;
    sfx.tap(progress.settings);
    setDieselSheet('out');
    return false;
  };

  // Refills that land while the app is open (the pill shows the countdown; this banks the can).
  useEffect(() => {
    const timer = window.setInterval(() => {
      const current = progressRef.current;
      const settled = settleDiesel(current);
      if (settled === current) return;
      progressRef.current = settled;
      saveProgress(settled);
      setProgress(settled);
    }, 5000);
    return () => window.clearInterval(timer);
  }, []);

  const burnDiesel = () => {
    if (isCustom || dieselChargedAttempt.current === attempt) return;
    dieselChargedAttempt.current = attempt;
    updateProgress((current) => spendDiesel(current));
    saveCheckpointForState(gameRef.current, { status: 'jammed', dieselCommitted: true });
    trackCurrencySpent({ currency: 'sweet_corn', amount: 1, source: 'level_loss' });
  };

  // Sweet Corn fairness: defer burning 1 Sweet Corn until the player explicitly commits Try Again or Return to Home,
  // so choosing secondary Use Rescue from the Failure Screen does not penalize a player who rescues and wins.
  const commitFailureAndRestart = () => {
    if (!isCustom) {
      const currentTank = progressRef.current;
      const alreadyCharged = dieselChargedAttempt.current === attempt;
      if (alreadyCharged) {
        if (!ensureDiesel(currentTank)) return;
      } else {
        if (!hasUnlimitedDiesel(currentTank) && currentTank.diesel <= 0) {
          setDieselSheet('out');
          return;
        }
        const tankAfter = spendDiesel(currentTank);
        burnDiesel();
        if (!ensureDiesel(tankAfter)) return;
      }
    }
    clearActiveRunCheckpoint();
    restart(game.levelId, game.customLevel);
  };

  const commitFailureAndGoHome = () => {
    if (!isCustom) {
      burnDiesel();
    }
    clearActiveRunCheckpoint();
    goHome();
  };

  const goHome = () => {
    cancelPendingInterstitial();
    continuingRef.current = false;
    sfx.playUiPop(progress.settings);
    sfx.playTransitionWhoosh(progress.settings);
    setPaused(false);
    setPostLevelAdPrep(false);
    setRoadsideSnapshot(null);
    setActiveShowdown(null);
    setShowdownResult(null);
    if (pendingHarvestRef.current) {
      setHomeHarvest(pendingHarvestRef.current);
      pendingHarvestRef.current = null;
    }
    setScreen('home');
  };

  const backToShowdownTab = () => {
    cancelPendingInterstitial();
    continuingRef.current = false;
    sfx.playUiPop(progress.settings);
    sfx.playTransitionWhoosh(progress.settings);
    setPaused(false);
    setPostLevelAdPrep(false);
    setRoadsideSnapshot(null);
    setActiveShowdown(null);
    setShowdownResult(null);
    setOpenRanksSignal((prev) => ({ subTab: 'showdown', nonce: (prev?.nonce ?? 0) + 1 }));
    setScreen('home');
  };

  const startShowdownDuel = async () => {
    if (showdownMatching) return;
    const now = Date.now();
    if (!canStartShowdown(progressRef.current, now)) {
      flashToast('Out of Showdown Tickets — watch an ad or spend 40 Coins!');
      return;
    }
    setShowdownMatching(true);
    try {
      const match = await matchShowdownDuel(progressRef.current, now);
      let spentOk = false;
      updateProgress((current) => {
        const nowTick = Date.now();
        if (!canStartShowdown(current, nowTick)) {
          spentOk = false;
          return current;
        }
        spentOk = true;
        return spendShowdownTicket(current, nowTick);
      });
      if (!spentOk) {
        flashToast('Out of Showdown Tickets — watch an ad or spend 40 Coins!');
        return;
      }
      trackShowdownStarted({
        board_seed: match.board.boardSeed,
        current_streak: match.startedStreak,
        is_fallback_ghost: match.opponent.isFallbackGhost,
      });
      sfx.playUiPop(progressRef.current.settings);
      sfx.playTransitionWhoosh(progressRef.current.settings);
      restart(match.board.level.id, match.board.level, match);
      setScreen('game');
    } finally {
      setShowdownMatching(false);
    }
  };

  const watchAdForShowdownTicket = async (): Promise<boolean> => {
    const res = await runRewardedAd('showdown-ticket');
    if (res !== 'rewarded') {
      if (res === 'unavailable') {
        flashToast('Video ad unavailable right now — try again in a moment.');
      }
      return false;
    }
    updateProgress((current) => addShowdownTickets(current, 1));
    sfx.win(progressRef.current.settings);
    flashToast('+1 Showdown Ticket added!');
    return true;
  };

  const buyCoinShowdownTicket = (): boolean => {
    let bought = false;
    updateProgress((current) => {
      const res = buyShowdownTicketWithCoins(current);
      bought = res.ok;
      return res.progress;
    });
    if (bought) {
      sfx.win(progressRef.current.settings);
      flashToast('+1 Showdown Ticket added!');
    } else {
      flashToast(`Need ${SHOWDOWN_TICKET_COIN_COST} Coins for +1 Ticket!`);
    }
    return bought;
  };

  // Quitting a road-trip level after the first move also burns a can, so ask first.
  const levelInProgress = !isCustom && game.clockStarted && !complete && dieselChargedAttempt.current !== attempt;
  /** `tank` is the progress to check, e.g. right after burning a can for quitting. */
  const doLeave = (kind: 'restart' | 'home', tank: Progress = progress) => {
    setLeaveIntent(null);
    clearActiveRunCheckpoint();
    if (kind === 'home') goHome();
    else if (isCustom || ensureDiesel(tank)) restart(game.levelId, game.customLevel);
    // Empty tank: back to the farm, where the Fuel Stop is already open.
    else goHome();
  };
  const requestLeave = (kind: 'restart' | 'home') => {
    setPaused(false);
    if (levelInProgress && !hasUnlimitedDiesel(progress)) {
      sfx.tap(progress.settings);
      setLeaveIntent(kind);
    } else {
      doLeave(kind);
    }
  };

  // Android hardware back button handling: close active modals/overlays or open Pause mid-level rather than abruptly exiting.
  backHandlerRef.current = () => {
    if (postLevelAdPrep) {
      return;
    }
    if (interstitialRequest) {
      if (interstitialClosableRef.current) {
        interstitialRequest.resolve('shown');
        setInterstitialRequest(null);
      }
      return;
    }
    if (adRequest) {
      adRequest.resolve('dismissed');
      setAdRequest(null);
      return;
    }
    if (popCanHelpOpen) {
      setPopCanHelpOpen(false);
      return;
    }
    if (supporterPromptOpen) {
      setSupporterPromptOpen(false);
      return;
    }
    if (dieselSheet) {
      setDieselSheet(null);
      return;
    }
    if (screen === 'home') {
      const handledByHome = homeBackRef.current?.() ?? false;
      if (!handledByHome) {
        void CapApp.minimizeApp();
      }
      return;
    }
    // screen === 'game'
    if (speedOfferOpen) {
      setSpeedOfferOpen(false);
      return;
    }
    if (boosterOffer) {
      setBoosterOffer(null);
      return;
    }
    if (armed) {
      setArmed(null);
      return;
    }
    if (leaveIntent) {
      setLeaveIntent(null);
      return;
    }
    if (paused) {
      setPaused(false);
      return;
    }
    if (boosterIntro) {
      claimBoosterIntro(boosterIntro);
      return;
    }
    if (activeFeatureIntro) {
      updateProgress((current) => ({
        ...current,
        seenFeatures: [...current.seenFeatures, activeFeatureIntro],
      }));
      return;
    }
    if (roadsideSnapshot) {
      goHome();
      return;
    }
    if (showdownResult) {
      backToShowdownTab();
      return;
    }
    if (complete) {
      goHome();
      return;
    }
    if (gameOver) {
      if (failStep === 'rescue' && !usedRescue) {
        setFailStep('failed');
      } else {
        commitFailureAndGoHome();
      }
      return;
    }
    setPaused(true);
  };

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined;
    const listenerPromise = CapApp.addListener('backButton', () => {
      backHandlerRef.current();
    });
    return () => {
      void listenerPromise.then((handle) => handle.remove());
    };
  }, []);

  const dieselWithAd = async () => {
    if ((await showRewarded('diesel')) !== 'rewarded') return;
    updateProgress((current) => addDiesel(current, 1));
    trackCurrencyEarned({ currency: 'sweet_corn', amount: 1, source: 'rewarded_ad_diesel' });
    sfx.win(progress.settings);
  };

  const fillTankWithCoins = () => {
    if (progress.coins < DIESEL_TANK_COST) return;
    const nextCoins = Math.max(0, progress.coins - DIESEL_TANK_COST);
    updateProgress((current) => addDiesel({ ...current, coins: current.coins - DIESEL_TANK_COST }, MAX_DIESEL));
    trackCurrencySpent({ currency: 'coins', amount: DIESEL_TANK_COST, source: 'refill_sweet_corn', balance_after: nextCoins });
    trackCurrencyEarned({ currency: 'sweet_corn', amount: MAX_DIESEL, source: 'coin_refill' });
    sfx.win(progress.settings);
  };

  const dieselNow = dieselStatus(progress, Date.now());

  /**
   * Project 1 Post-Continue Level Transition:
   * Evaluates geographically relevant Roadside Postcards and hardened Interstitial frequency caps
   * STRICTLY AFTER the player taps Continue on the Victory screen, never stacking both between two levels,
   * and failing open cleanly if an ad is unavailable or cancelled.
   */
  const startNext = async () => {
    if (continuingRef.current) return;
    sfx.playUiPop(progressRef.current.settings);
    if (isCustom) {
      if (isSeasonal && activeSeasonalPlay) {
        const { collection, postcard } = activeSeasonalPlay;
        const rec = getSeasonalCollectionRecord(seasonalProgressRef.current, collection.id);
        const ordered = [...collection.postcards].sort((a, b) => a.order - b.order);
        const nextUnfinished = ordered.find(
          (p) => p.id !== postcard.id && !rec.clearedPostcardIds.includes(p.id),
        );
        if (nextUnfinished) {
          playSeasonalPostcard(collection, nextUnfinished);
          return;
        }
        setOpenSeasonalSignal({ collectionId: collection.id, nonce: Date.now() });
      }
      goHome();
      return;
    }
    const targetLevelId = upcomingLevel ?? LEVELS[0].id;
    if (!ensureDiesel(progressRef.current)) return;

    // 1. Geographically relevant Roadside Postcard (current or bordering county only).
    // Never stack a forced interstitial with a Roadside Postcard between the same two levels.
    if (tryRoadsideSnapshot(level.id, targetLevelId)) {
      updateProgress((current) => advanceInterstitialCadence(current, false));
      return;
    }

    // 2. Hardened post-Continue interstitial check (zero ads on Lv 1-5, first-session 5m grace,
    // 2-level + 5m active play cooldown, rolling hourly cap 4, zero ads on County Finale / failure / rewarded / OS resume).
    const currentAttempt = attempt;
    const latestProgress = progressRef.current;
    const adEval = evaluatePostLevelInterstitial({
      levelId: level.id,
      isCustom,
      hasSupporterPass: latestProgress.hasSupporterPass,
      levelsSinceInterstitial: latestProgress.levelsSinceInterstitial,
      isCountyFinale: chapterDone,
      levelFailed: false,
      willShowRoadsidePostcard: false,
    });

    continuingRef.current = true;
    let hadInterstitial = false;
    try {
      if (adEval.eligible) {
        const transitionToken = beginAdTransitionToken();
        let adOutcome: InterstitialResult = 'unavailable';
        try {
          adOutcome = await showInterstitial('post-level', {
            hasSupporterPass: latestProgress.hasSupporterPass,
            transitionToken,
          });
        } catch {
          adOutcome = 'unavailable';
        }
        // If player left to Home or started another level while ad was resolving, abort cleanly.
        if (activeAttemptRef.current !== currentAttempt || screenRef.current !== 'game') {
          return;
        }
        if (adOutcome === 'shown') {
          hadInterstitial = true;
          updateProgress((current) => advanceInterstitialCadence(current, true));
        } else {
          // Fail-open immediately: advance to next level without blocking or re-prompting.
          updateProgress((current) => advanceInterstitialCadence(current, false));
        }
      } else {
        updateProgress((current) => advanceInterstitialCadence(current, false));
      }

      if (activeAttemptRef.current !== currentAttempt || screenRef.current !== 'game') {
        return;
      }

      trackNextLevelStarted({
        from_level_key: level.key,
        to_level_id: targetLevelId,
        county: chapterOf(targetLevelId)?.county ?? chapter.county,
        had_interstitial: hadInterstitial,
        had_roadside_postcard: false,
      });
      sfx.playTransitionWhoosh(progressRef.current.settings);
      restart(targetLevelId, undefined, null, { playReveal: true });
    } finally {
      continuingRef.current = false;
    }
  };

  /** Shows a geographically relevant Neighbor Roadside Postcard before `targetLevelId` when due; returns true if shown. */
  const tryRoadsideSnapshot = (clearedLevelId: number, targetLevelId: number): boolean => {
    if (roadsideSnapshot) return false;
    const targetCounty = chapterOf(targetLevelId)?.county ?? null;
    const match = pickRoadsideSnapshot(communityPhotos, targetCounty, progressRef.current.seenRoadsidePhotos, {
      allowStatewideFallback: false,
    });
    if (!match) return false;
    const hasUnseenRelevant = !progressRef.current.seenRoadsidePhotos.includes(match.photo.id);
    if (!shouldShowRoadsideSnapshot(progressRef.current, clearedLevelId, hasUnseenRelevant)) return false;
    sfx.playMilestonePop(progressRef.current.settings);
    setRoadsideSnapshot({ match, nextLevelId: targetLevelId });
    updateProgress((current) => markRoadsideSnapshotShown(current, match.photo.id));
    return true;
  };

  const continueFromRoadside = () => {
    if (!roadsideSnapshot) return;
    sfx.playUiPop(progress.settings);
    if (!ensureDiesel()) return;
    const target = roadsideSnapshot.nextLevelId;
    setRoadsideSnapshot(null);
    trackNextLevelStarted({
      from_level_key: level.key,
      to_level_id: target,
      county: chapterOf(target)?.county ?? chapter.county,
      had_interstitial: false,
      had_roadside_postcard: true,
    });
    sfx.playTransitionWhoosh(progress.settings);
    restart(target, undefined, null, { playReveal: true });
  };

  const play = () => {
    sfx.playUiPop(progress.settings);
    if (!ensureDiesel()) return;
    const targetLevelId = currentLevelId(progress);
    const previousLevelId = targetLevelId - 1;
    if (progress.cleared.includes(previousLevelId) && tryRoadsideSnapshot(previousLevelId, targetLevelId)) {
      setScreen('game');
      return;
    }
    sfx.playTransitionWhoosh(progress.settings);
    restart(targetLevelId, undefined, null, { playReveal: true });
    setScreen('game');
  };

  const playCampaignLevel = (levelId: number) => {
    sfx.playUiPop(progress.settings);
    if (levelId > progress.unlockedLevel && !progress.cleared.includes(levelId)) return;
    if (!ensureDiesel()) return;
    sfx.playTransitionWhoosh(progress.settings);
    restart(levelId, undefined, null, { playReveal: true });
    setScreen('game');
  };

  // This week's Weekly Puzzle: the scheduled neighbor photo when one is set, otherwise an Iowa Classics fallback.
  const launchWeeklyPuzzleNow = (puzzleOverride?: FeaturedPuzzle | null) => {
    sfx.playUiPop(progress.settings);
    sfx.playTransitionWhoosh(progress.settings);
    const chosen = puzzleOverride !== undefined ? puzzleOverride : featuredToday;
    const weekly = chosen ? featuredLevel(chosen) : weeklyFallbackLevel(weekKey);
    setWeeklySpotlightPuzzle(null);
    restart(weekly.id, weekly, null, { playReveal: true });
    setScreen('game');
  };

  const playDaily = () => {
    const isNeighborSpotlight = Boolean(
      featuredToday &&
        !(ENABLE_SPONSORS && (featuredToday.sponsorName || featuredToday.sponsorshipId || featuredToday.sponsorId)),
    );
    if (screen === 'home' && isNeighborSpotlight && featuredToday) {
      sfx.playUiPop(progress.settings);
      setWeeklySpotlightPuzzle(featuredToday);
      return;
    }
    launchWeeklyPuzzleNow();
  };

  const playNeighbor = (puzzle: FeaturedPuzzle) => {
    sfx.playUiPop(progress.settings);
    sfx.playTransitionWhoosh(progress.settings);
    const custom = featuredLevel(puzzle);
    restart(custom.id, custom, null, { playReveal: true });
    setScreen('game');
  };

  const replayPastWeekly = (puzzle: FeaturedPuzzle) => {
    sfx.playUiPop(progress.settings);
    sfx.playTransitionWhoosh(progress.settings);
    const custom = featuredLevel(puzzle);
    restart(custom.id, custom, null, { archiveReplay: true, playReveal: true });
    setScreen('game');
  };

  const playSeasonalPostcard = (
    collection: SeasonalCollection,
    postcard: SeasonalPostcardItem,
  ) => {
    const built = buildSeasonalPlayableLevel(collection, postcard);
    if (!built) {
      flashToast('This seasonal postcard board is unavailable.');
      return;
    }
    const prevRec = getSeasonalCollectionRecord(seasonalProgressRef.current, collection.id);
    if (!prevRec.startedAtIso) {
      void recordSeasonalCollectionMetric(collection.id, 'start');
      trackSeasonalCollectionStarted({
        collection_id: collection.id,
        mode: resolveEffectiveSeasonalStatus(collection) === 'active' ? 'live' : 'archive',
        source: 'album',
      });
    }
    sfx.playUiPop(progressRef.current.settings);
    sfx.playTransitionWhoosh(progressRef.current.settings);
    restart(built.id, built, null, { seasonalPlay: { collection, postcard }, playReveal: true });
    setScreen('game');
  };

  // Auto-show "Neighbor of the Week" spotlight card once per America/Chicago week when a neighbor photo is live.
  useEffect(() => {
    if (screen !== 'home' || !featuredToday || !featuredToday.photo) return;
    if (ENABLE_SPONSORS && (featuredToday.sponsorName || featuredToday.sponsorshipId || featuredToday.sponsorId)) return;
    if (!progress.seenFeatures.includes(WELCOME_INTRO_FEATURE)) return;
    if (claimableAwards.length > 0 || photoNotices.length > 0) return;
    const seenKey = `${STORAGE_PREFIX}:weekly-spotlight-seen:v1`;
    try {
      const seenWeek = localStorage.getItem(seenKey);
      if (seenWeek === weekKey) return;
      localStorage.setItem(seenKey, weekKey);
    } catch {
      return;
    }
    trackCommunityPostcardViewed({
      source: 'weekly_spotlight',
      county: featuredToday.county,
      postcard_id: featuredToday.submissionId ?? featuredToday.day,
    });
    setWeeklySpotlightPuzzle(featuredToday);
  }, [screen, featuredToday, weekKey, progress.seenFeatures, claimableAwards.length, photoNotices.length]);

  const photoReward = photoSubmissionReward(progress, todayDateKey());
  const payPhotoSubmission = (opts?: { isResubmit?: boolean }) => {
    if (opts?.isResubmit) return 0;
    const today = todayDateKey();
    const coins = photoSubmissionReward(progress, today, false);
    updateProgress((current) => recordPhotoSubmission(current, today, false));
    if (coins > 0) {
      trackCurrencyEarned({ currency: 'coins', amount: coins, source: 'photo_submission_daily' });
    }
    return coins;
  };

  const saveLeaderboardProfile = (profile: LeaderboardProfile) => {
    const nextSnap = updateProgress((current) => ({ ...current, leaderboardProfile: profile }));
    void syncNeighborReferrals(nextSnap).catch(() => undefined);
    if (nextSnap.hasSupporterPass && !isBillingSimulated()) {
      void leaderboardService().syncSupporterPass?.(true, nextSnap);
    }
    void initBilling(profile.playerId);
    sfx.win(progress.settings);
  };

  // Refresh featured puzzles, Neighbor Gallery photos, and submission Pop Cans on Home and whenever tab regains focus.
  useEffect(() => {
    let cancelled = false;
    let lastRefreshAt = 0;

    const refreshLiveFeeds = (force = false) => {
      const now = Date.now();
      if (!force && now - lastRefreshAt < 4000) return;
      lastRefreshAt = now;
      void Promise.all([
        loadFeatured(todayDateKey()),
        loadCommunityPhotos(),
        loadPublishedSeasonalCollections(),
      ]).then(([featuredItems, communityItems, seasonalItems]) => {
        if (cancelled) return;
        setFeatured(featuredItems);
        setRawCommunityPhotos(communityItems);
        setSeasonalCollections(seasonalItems);
        if (featuredItems.length > 0 || communityItems.length > 0) {
          const validIds = new Set<string>();
          for (const p of communityItems) {
            validIds.add(p.id);
            if (p.submissionId) validIds.add(`featured-sub-${p.submissionId}`);
          }
          for (const f of featuredItems) {
            validIds.add(`featured-${f.day}`);
            if (f.submissionId) validIds.add(`featured-sub-${f.submissionId}`);
          }
          pruneStaleFavorites(validIds);
        }
      });
    };

    const syncPendingSubmissions = () => {
      void retryPendingSubmissions()
        .then((items) => {
          if (cancelled || items.length === 0) return;
          let earnedNotices: PhotoXpNotice[] = [];
          updateProgress((current) => {
            const res = reconcilePhotoSubmissionXp(current, items);
            if (res.notices.length > 0) {
              earnedNotices = res.notices;
            }
            return res.progress;
          });
          if (earnedNotices.length > 0) {
            for (const notice of earnedNotices) {
              void claimServerPhotoReward(notice.id, notice.kind).catch(() => undefined);
            }
            setPhotoNotices((prev) => {
              const existingKeys = new Set(prev.map((n) => `${n.kind}:${n.id}`));
              const additions = earnedNotices.filter((n) => !existingKeys.has(`${n.kind}:${n.id}`));
              return [...prev, ...additions];
            });
          }
        })
        .catch(() => undefined);
    };

    refreshLiveFeeds(true);
    // Automatically retry any locally queued offline submissions on app startup / screen mount.
    syncPendingSubmissions();

    if (progressRef.current.leaderboardProfile?.playerId) {
      getOrCreatePublicAuthorKey(progressRef.current.leaderboardProfile.playerId);
    }

    if (screen === 'home') {
      void fetchMyServerMetaClaims()
        .then((serverClaims) => {
          if (cancelled || serverClaims.length === 0) return;
          const merged = mergeServerClaimKeys(metaRef.current, serverClaims);
          if (merged !== metaRef.current) {
            metaRef.current = merged;
            saveMetaProgression(merged);
            setMeta(merged);
          }
        })
        .catch(() => undefined);

      void syncNeighborReferrals(progressRef.current)
        .then((res) => {
          if (cancelled || res.verifiedReferralIds.length === 0) return;
          let bonusCoins = 0;
          let bonusCount = 0;
          updateProgress((current) => {
            const rec = reconcileInviterReferrals(current, res.verifiedReferralIds);
            bonusCoins = rec.gainedCoins;
            bonusCount = rec.newlyVerifiedCount;
            return rec.progress;
          });
          if (bonusCoins > 0) {
            flashToast(
              `+${bonusCoins} Coins! ${bonusCount === 1 ? 'A neighbor' : `${bonusCount} neighbors`} cleared Level 3!`,
            );
          }
        })
        .catch(() => undefined);

      if (progressRef.current.leaderboardProfile) {
        void leaderboardService()
          .listMyAwards(progressRef.current)
          .then((awards) => {
            if (cancelled) return;
            const unclaimed = awards.filter(
              (a) =>
                a.status === 'notified' &&
                !dismissedAwardIdsRef.current.has(a.id) &&
                (!a.claimDeadline || new Date(a.claimDeadline).getTime() >= Date.now()),
            );
            setClaimableAwards(unclaimed);
          })
          .catch(() => undefined);
      }
    }

    const onWindowFocus = () => refreshLiveFeeds(false);
    const onWindowOnline = () => {
      refreshLiveFeeds(true);
      syncPendingSubmissions();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refreshLiveFeeds(false);
    };
    window.addEventListener('focus', onWindowFocus);
    window.addEventListener('online', onWindowOnline);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      window.removeEventListener('focus', onWindowFocus);
      window.removeEventListener('online', onWindowOnline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [screen]);

  // Flush queued Pop Cans to Supabase whenever online with an active Leaderboard profile.
  useEffect(() => {
    if (!progress.leaderboardProfile || progress.pendingXpQueue.length === 0) return undefined;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const current = progressRef.current;
      void leaderboardService()
        .syncPendingXp(current)
        .then((synced) => {
          if (!cancelled && synced !== progressRef.current) {
            progressRef.current = synced;
            saveProgress(synced);
            setProgress(synced);
          }
        });
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [progress.leaderboardProfile, progress.pendingXpQueue.length]);

  // Timed 2x Speed Boost: toggles on/off smoothly & persists preference while time remains; opens Speed Up modal when 0:00.
  const toggleSpeed = () => {
    if (isShowdown) return;
    sfx.tap(progress.settings);
    if (progress.speedBoostMs <= 0) {
      setSpeed(1);
      updateProgress((current) => ({ ...current, settings: { ...current.settings, speed: 1 } }));
      setSpeedOfferOpen(true);
      return;
    }
    const nextSpeed: 1 | 2 = speed === 2 ? 1 : 2;
    setSpeed(nextSpeed);
    speedRef.current = nextSpeed;
    updateProgress((current) => ({ ...current, settings: { ...current.settings, speed: nextSpeed } }));
    saveCheckpointForState(gameRef.current);
  };

  const speedWithAd = async () => {
    if ((await runRewardedAd('speed-boost')) !== 'rewarded') return;
    updateProgress((current) => ({
      ...current,
      speedBoostMs: current.speedBoostMs + SPEED_AD_TOPUP_MS,
      settings: { ...current.settings, speed: 2 },
    }));
    setSpeedOfferOpen(false);
    setSpeed(2);
    speedRef.current = 2;
    saveCheckpointForState(gameRef.current);
    sfx.win(progress.settings);
  };

  const speedWithCoins = () => {
    if (progress.coins < SPEED_COIN_COST) return;
    updateProgress((current) => ({
      ...current,
      coins: current.coins - SPEED_COIN_COST,
      speedBoostMs: current.speedBoostMs + SPEED_COIN_TOPUP_MS,
      settings: { ...current.settings, speed: 2 },
    }));
    setSpeedOfferOpen(false);
    setSpeed(2);
    speedRef.current = 2;
    saveCheckpointForState(gameRef.current);
    sfx.win(progress.settings);
  };

  const changeSettings = (settings: Settings) => {
    sfx.setSettings(settings);
    updateProgress((current) => ({ ...current, settings }));
    sfx.playUiPop(settings);
  };

  const resetProgress = () => {
    void deleteRemotePlayerData();
    resetAnalyticsIdentity();
    resetExperimentCache();
    resetAdFrequencyState({ resetConfig: false });
    resetCommittedVictories();
    resetMetaProgression();
    committedSnapshotsRef.current.clear();
    committedBarsRef.current.clear();
    committedMetaIdsRef.current.clear();
    committedPassportIdsRef.current.clear();
    committedSeasonalIdsRef.current.clear();
    committedVictoryEffectsRef.current.clear();
    const freshPassport = resetPassportState();
    passportRef.current = freshPassport;
    setPassportState(freshPassport);
    const freshSeasonal = resetSeasonalProgress();
    seasonalProgressRef.current = freshSeasonal;
    setSeasonalProgress(freshSeasonal);
    clearProgress();
    const fresh = { ...defaultProgress(), settings: progressRef.current.settings };
    progressRef.current = fresh;
    saveProgress(fresh);
    setProgress(fresh);
    const freshMeta = loadMetaProgression(Date.now(), fresh.unlockedLevel);
    metaRef.current = freshMeta;
    setMeta(freshMeta);
    restart(LEVELS[0].id);
  };

  // Capture `?invite=CODE` or Play Store `referrer=invite_CODE` on startup once.
  useEffect(() => {
    const urlCode = consumeUrlInviteCode();
    if (!urlCode) return;
    let outcomeToast: string | null = null;
    let updated: Progress | null = null;
    updateProgress((current) => {
      if (current.referredByCode) return current;
      const res = applyNeighborInviteCode(current, urlCode);
      if (!res.ok) return current;
      updated = res.progress;
      outcomeToast =
        res.unlockedCoins > 0
          ? `Neighbor invite redeemed! +${res.unlockedCoins} Coins`
          : `Neighbor invite linked! Clear 3 levels to unlock +${REFERRAL_REWARD_COINS} Coins`;
      return res.progress;
    });
    if (outcomeToast) flashToast(outcomeToast);
    if (updated) {
      void syncNeighborReferrals(updated).catch(() => undefined);
    }
  }, []);

  const redeemNeighborInviteCode = (rawCode: string): { ok: boolean; error?: string; unlockedCoins: number } => {
    const res = applyNeighborInviteCode(progressRef.current, rawCode);
    if (!res.ok) {
      return { ok: false, error: res.error, unlockedCoins: 0 };
    }
    updateProgress((current) => {
      const applied = applyNeighborInviteCode(current, rawCode);
      return applied.ok ? applied.progress : current;
    });
    void syncNeighborReferrals(res.progress).catch(() => undefined);
    trackEvent('invite_redeemed', { verified_immediately: res.unlockedCoins > 0 });
    if (res.unlockedCoins > 0) {
      flashToast(`Neighbor Invite Unlocked! +${res.unlockedCoins} Coins`);
    }
    return { ok: true, unlockedCoins: res.unlockedCoins };
  };

  const persistMeta = (updater: (current: MetaProgressionState) => MetaProgressionState) => {
    const current = metaRef.current;
    const updated = updater(current);
    if (updated === current) return;
    metaRef.current = updated;
    saveMetaProgression(updated);
    setMeta(updated);
  };

  const handleClaimDailyMail = async () => {
    if (metaClaiming) return;
    setMetaClaiming(true);
    try {
      const preview = claimDailyMail(metaRef.current, progressRef.current);
      if (!preview.claimed || !preview.descriptor || !preview.payout) return;
      const serverCheck = await syncMetaRewardClaimToServer(preview.descriptor);
      if (serverCheck.alreadyClaimed) {
        persistMeta((current) =>
          mergeServerClaimKeys(current, [
            {
              claimKey: preview.descriptor!.claimKey,
              category: preview.descriptor!.category,
              periodKey: preview.descriptor!.periodKey,
            },
          ]),
        );
        flashToast('Today’s Daily Mail was already collected on your account.');
        return;
      }
      if (!serverCheck.allowed) return;
      persistMeta(() => preview.meta);
      updateProgress(() => preview.progress);
      sfx.win(progressRef.current.settings);
      trackDailyMailClaimed({
        day_number: ((metaRef.current.dailyMail.cycleDayIndex + 6) % 7) + 1,
        cycle_number: preview.meta.dailyMail.cycleNumber,
        coins: preview.payout.coins,
        boosters: preview.payout.boosters,
        sweet_corn: preview.payout.sweetCorn,
        stamp_id: preview.payout.stampId,
      });
      if (preview.payout.coins > 0) {
        trackCurrencyEarned({ currency: 'coins', amount: preview.payout.coins, source: 'daily_mail', balance_after: preview.progress.coins });
      }
      if (preview.payout.boosters > 0) {
        trackCurrencyEarned({ currency: 'boosters', amount: preview.payout.boosters, source: 'daily_mail' });
      }
      if (preview.payout.sweetCorn > 0) {
        trackCurrencyEarned({ currency: 'sweet_corn', amount: preview.payout.sweetCorn, source: 'daily_mail' });
      }
      const labelParts: string[] = [];
      if (preview.payout.coins > 0) labelParts.push(`+${preview.payout.coins} Coins`);
      if (preview.grantedBooster) labelParts.push(`+1 ${boosterById(preview.grantedBooster).name}`);
      if (preview.payout.sweetCorn > 0) labelParts.push(`+${preview.payout.sweetCorn} Sweet Corn`);
      if (preview.payout.stampId) labelParts.push('Commemorative Stamp!');
      flashToast(`Daily Mail collected: ${labelParts.join(' · ')}`);
    } finally {
      setMetaClaiming(false);
    }
  };

  const handleClaimDailyMission = async (missionId: string) => {
    if (metaClaiming) return;
    setMetaClaiming(true);
    try {
      const target = metaRef.current.dailyMissions.missions.find((m) => m.id === missionId);
      const res = claimDailyMission(metaRef.current, progressRef.current, missionId);
      if (!res.claimed || !res.descriptor || !res.payout) return;
      const serverCheck = await syncMetaRewardClaimToServer(res.descriptor);
      if (serverCheck.alreadyClaimed) {
        persistMeta((current) =>
          mergeServerClaimKeys(current, [
            {
              claimKey: res.descriptor!.claimKey,
              category: res.descriptor!.category,
              periodKey: res.descriptor!.periodKey,
            },
          ]),
        );
        return;
      }
      if (!serverCheck.allowed) return;
      persistMeta(() => res.meta);
      updateProgress(() => res.progress);
      sfx.win(progressRef.current.settings);
      trackDailyMissionClaimed({
        mission_id: missionId,
        mission_kind: target?.kind ?? 'complete_levels',
        coins: res.payout.coins,
      });
      if (res.payout.coins > 0) {
        trackCurrencyEarned({ currency: 'coins', amount: res.payout.coins, source: 'daily_mission', balance_after: res.progress.coins });
      }
      flashToast(`Mission complete! +${res.payout.coins} Coins`);
    } finally {
      setMetaClaiming(false);
    }
  };

  const handleClaimDailyMissionBonus = async () => {
    if (metaClaiming) return;
    setMetaClaiming(true);
    try {
      const res = claimDailyMissionBonus(metaRef.current, progressRef.current);
      if (!res.claimed || !res.descriptor || !res.payout) return;
      const serverCheck = await syncMetaRewardClaimToServer(res.descriptor);
      if (serverCheck.alreadyClaimed) {
        persistMeta((current) =>
          mergeServerClaimKeys(current, [
            {
              claimKey: res.descriptor!.claimKey,
              category: res.descriptor!.category,
              periodKey: res.descriptor!.periodKey,
            },
          ]),
        );
        return;
      }
      if (!serverCheck.allowed) return;
      persistMeta(() => res.meta);
      updateProgress(() => res.progress);
      sfx.win(progressRef.current.settings);
      trackDailyMissionClaimed({
        mission_id: 'all_3_bonus',
        mission_kind: 'daily_bonus',
        coins: res.payout.coins,
        is_all_complete_bonus: true,
      });
      if (res.payout.coins > 0) {
        trackCurrencyEarned({ currency: 'coins', amount: res.payout.coins, source: 'daily_mission_bonus', balance_after: res.progress.coins });
      }
      flashToast(`Daily Road Trip Bonus! +${res.payout.coins} Coins`);
    } finally {
      setMetaClaiming(false);
    }
  };

  const handleClaimWeeklyStop = async (stopId: WeeklyRoadTripStopSpec['id']) => {
    if (metaClaiming) return;
    setMetaClaiming(true);
    try {
      const res = claimWeeklyRoadTripStop(metaRef.current, progressRef.current, stopId);
      if (!res.claimed || !res.descriptor || !res.payout) return;
      const serverCheck = await syncMetaRewardClaimToServer(res.descriptor);
      if (serverCheck.alreadyClaimed) {
        persistMeta((current) =>
          mergeServerClaimKeys(current, [
            {
              claimKey: res.descriptor!.claimKey,
              category: res.descriptor!.category,
              periodKey: res.descriptor!.periodKey,
            },
          ]),
        );
        return;
      }
      if (!serverCheck.allowed) return;
      persistMeta(() => res.meta);
      updateProgress(() => res.progress);
      sfx.win(progressRef.current.settings);
      trackWeeklyRoadTripClaimed({
        stop_id: stopId,
        levels_required: res.meta.weeklyRoadTrip.levelsCompleted,
        coins: res.payout.coins,
        boosters: res.payout.boosters,
        sweet_corn: res.payout.sweetCorn,
        stamp_id: res.payout.stampId,
      });
      if (res.payout.coins > 0) {
        trackCurrencyEarned({ currency: 'coins', amount: res.payout.coins, source: 'weekly_roadtrip', balance_after: res.progress.coins });
      }
      if (res.payout.boosters > 0) {
        trackCurrencyEarned({ currency: 'boosters', amount: res.payout.boosters, source: 'weekly_roadtrip' });
      }
      if (res.payout.sweetCorn > 0) {
        trackCurrencyEarned({ currency: 'sweet_corn', amount: res.payout.sweetCorn, source: 'weekly_roadtrip' });
      }
      const labelParts: string[] = [];
      if (res.payout.coins > 0) labelParts.push(`+${res.payout.coins} Coins`);
      if (res.grantedBooster) labelParts.push(`+1 ${boosterById(res.grantedBooster).name}`);
      if (res.payout.sweetCorn > 0) labelParts.push(`+${res.payout.sweetCorn} Sweet Corn`);
      if (res.payout.stampId) labelParts.push('Permanent Weekly Stamp!');
      flashToast(`Road Trip Stop Claimed: ${labelParts.join(' · ')}`);
    } finally {
      setMetaClaiming(false);
    }
  };

  const handleMarkInboxRead = (ids: string[]) => {
    if (ids.length === 0) return;
    persistMeta((current) => markInboxItemsRead(current, ids));
  };

  const passportSummary = useMemo(
    () =>
      computePassportOverview({
        progress,
        chapters: CHAPTERS,
        levels: LEVELS,
        countyCompletedAt: passportState.countyCompletedAt,
        seasonalStampIds: [
          ...meta.collectedStamps.map((s) => s.id),
          ...earnedSeasonalStampIds(seasonalProgress),
        ],
        permanentSeals: passportState.permanentSeals,
      }),
    [progress, passportState, meta.collectedStamps, seasonalProgress],
  );

  const effectiveWardrobe = useMemo(
    () =>
      resolveEffectiveWardrobe(passportState, {
        countiesCompleted: passportSummary.countiesCompleted,
        goldCounties: passportSummary.goldCounties,
        unlockedSeasonalIds: passportState.unlockedSeasonalIds,
      }),
    [passportState, passportSummary.countiesCompleted, passportSummary.goldCounties],
  );

  const handleEquipWardrobeItem = (itemId: string) => {
    const spec = RACCOON_WARDROBE_CATALOG.find((i) => i.id === itemId);
    if (!spec) return;
    const current = passportRef.current;
    const next = equipWardrobeItem(current, itemId, {
      countiesCompleted: passportSummary.countiesCompleted,
      goldCounties: passportSummary.goldCounties,
      unlockedSeasonalIds: current.unlockedSeasonalIds,
    });
    if (next !== current) {
      passportRef.current = next;
      savePassportState(next);
      setPassportState(next);
      trackWardrobeEquipped({ slot: spec.slot, item_id: spec.id });
    }
  };

  const handleEquipChampionOutfit = () => {
    const current = passportRef.current;
    const next = equipIowaChampionOutfit(current, {
      countiesCompleted: passportSummary.countiesCompleted,
      goldCounties: passportSummary.goldCounties,
      unlockedSeasonalIds: current.unlockedSeasonalIds,
    });
    if (next !== current) {
      passportRef.current = next;
      savePassportState(next);
      setPassportState(next);
      trackWardrobeEquipped({ slot: 'champion_set', item_id: 'iowa_champion_outfit' });
      flashToast('Iowa Champion Outfit equipped!');
    }
  };

  const handleSharePhotoNotice = async (notice: PhotoXpNotice) => {
    const invite = activeInviteCode(progressRef.current);
    const isFeat = notice.kind === 'featured';
    const shortCounty = notice.county.replace(/\s+County$/i, '').trim() || 'Iowa';
    const text = isFeat
      ? buildNeighborFeaturedShareText({ title: notice.title, county: notice.county, inviteCode: invite })
      : buildNeighborApprovedShareText({ title: notice.title, county: notice.county, inviteCode: invite });
    const outcome = await shareContent({
      title: isFeat ? "I'm This Week's Featured Neighbor!" : `My ${shortCounty} postcard is live!`,
      text,
      url: shareLinkWithInvite(invite),
      dialogTitle: isFeat ? 'Share Featured Neighbor Spotlight' : 'Share Live Postcard',
      surface: isFeat ? 'photo_featured' : 'photo_approved',
    });
    if (outcome === 'copied') flashToast('Postcard news copied to clipboard!');
  };

  const handleDailyRewardsShown = () => {
    const today = todayDateKey();
    if (progressRef.current.dailyRewardsAutoShownDay === today) return;
    updateProgress((current) => markDailyRewardsAutoShown(current));
  };

  const claimDailyReward = async () => {
    if (dailyClaiming) return;
    const step = currentDailyRewardStep(progressRef.current);
    if (step >= DAILY_REWARD_TIERS.length) return;
    const tier = DAILY_REWARD_TIERS[step];
    setDailyClaiming(true);
    try {
      if (tier.requiresAd) {
        const adOutcome = await showRewarded('daily-reward');
        if (adOutcome !== 'rewarded') {
          if (adOutcome === 'unavailable') {
            flashToast('Video ad unavailable right now — try again in a moment.');
          }
          return;
        }
      } else {
        sfx.tap(progressRef.current.settings);
      }
      let claimedTier = null as typeof tier | null;
      let wonBooster: BoosterId | null = null;
      updateProgress((current) => {
        const res = claimNextDailyReward(current);
        claimedTier = res.claimed;
        wonBooster = res.grantedBooster;
        return res.progress;
      });
      if (claimedTier) {
        if (wonBooster) setLastDailyBooster(wonBooster);
        // Coin tiers trigger CoinPill's synchronized roll-up + playCoinCascade; non-coin tiers play milestone pop.
        if (claimedTier.kind !== 'coins') {
          sfx.playMilestonePop(progressRef.current.settings);
        }
        trackDailyRewardClaimed({
          step: claimedTier.step,
          kind: claimedTier.kind,
          amount: claimedTier.amount,
          via_ad: claimedTier.requiresAd,
        });
        if (claimedTier.kind === 'unlimited_diesel') {
          flashToast(`Daily Free Gift: ${claimedTier.amount}m Unlimited Sweet Corn!`);
        } else if (claimedTier.kind === 'booster' && wonBooster) {
          flashToast(`Daily Reward: +1 ${boosterById(wonBooster).name}!`);
        } else {
          flashToast(`Daily Reward: +${claimedTier.amount} Coins!`);
        }
      }
    } finally {
      setDailyClaiming(false);
    }
  };

  const shareDailyResult = async () => {
    sfx.tap(progress.settings);
    const invite = activeInviteCode(progress);
    const text = buildDailyResultShareText({
      dateLabel: formatWeekRange(weekKey, { withPrefix: false }),
      stars: victorySnapshot?.stars === 2 ? 2 : 3,
      usedBooster,
      streak: progress.dailyStreak,
      inviteCode: invite,
    });
    const outcome = await shareContent({
      title: `${APP_NAME} • Weekly Puzzle`,
      text,
      dialogTitle: 'Share Weekly Puzzle Result',
      surface: 'daily_result',
    });
    if (outcome === 'copied') {
      flashToast('Weekly Puzzle result copied! Paste in any group chat.');
    }
  };

  const shareCelebrationPostcard = async () => {
    sfx.tap(progress.settings);
    const invite = activeInviteCode(progress);
    const src = photoUrl(level);
    if (src) {
      const res = await sharePostcardImageOrText({
        photoUrl: src,
        title: level.name,
        town: level.location,
        county: level.county,
        story: level.history,
        credit: activeFeaturedItem?.credit ?? level.photoCredit,
        capturedSeason: activeFeaturedItem?.capturedSeason,
        inviteCode: invite,
        surface: 'postcard',
      });
      if (res.outcome === 'copied') {
        flashToast('Postcard message copied to clipboard!');
      } else if (res.outcome === 'shared' && res.mode === 'image') {
        flashToast('Branded postcard ready to share!');
      }
      return;
    }
    const outcome = await shareContent({
      title: `${level.name} — ${APP_NAME}`,
      text: buildLandmarkShareText({
        name: level.name,
        location: level.location,
        county: level.county,
        inviteCode: invite,
      }),
      url: shareLinkWithInvite(invite),
      dialogTitle: 'Send Postcard',
      surface: 'postcard',
    });
    if (outcome === 'copied') {
      flashToast('Postcard message copied to clipboard!');
    }
  };

  const adView = adRequest ? (
    <TestRewardedAd
      onDone={(result) => {
        adRequest.resolve(result);
        setAdRequest(null);
      }}
    />
  ) : interstitialRequest ? (
    <TestInterstitialAd
      closableRef={interstitialClosableRef}
      onDone={(result) => {
        interstitialRequest.resolve(result);
        setInterstitialRequest(null);
      }}
    />
  ) : null;

  const dieselSheetView = dieselSheet ? (
    <DieselSheet
      progress={progress}
      outOfDiesel={dieselSheet === 'out'}
      onWatchAd={() => void dieselWithAd()}
      onFillTank={fillTankWithCoins}
      onPlayDaily={
        dieselSheet === 'out'
          ? () => {
              setDieselSheet(null);
              playDaily();
            }
          : undefined
      }
      onClose={() => setDieselSheet(null)}
    />
  ) : null;

  if (screen === 'home') {
    return (
      <div className="stage">
        <main className="phone phone-home">
          <HomeScreen
            progress={progress}
            coinRollupFrom={homeHarvest?.coinsBefore ?? lastHomeCoinsRef.current}
            harvestDrop={homeHarvest}
            onHarvestComplete={() => setHomeHarvest(null)}
            onPlay={play}
            onPlayLevel={playCampaignLevel}
            onPlayDaily={playDaily}
            onSettingsChange={changeSettings}
            onReset={resetProgress}
            onTap={() => sfx.tap(progress.settings)}
            onBuyBooster={buyBoosterWithCoins}
            photoReward={photoReward}
            onPhotoSubmitted={payPhotoSubmission}
            featured={featured}
            featuredToday={featuredToday}
            communityPhotos={communityPhotos}
            onViewCommunityPhoto={(photoId) =>
              updateProgress((current) => markCommunityPhotoSeen(current, photoId))
            }
            onPlayNeighbor={playNeighbor}
            onReplayPastWeekly={replayPastWeekly}
            onSetHomeCounty={(county) => updateProgress((current) => setHomeCounty(current, county))}
            onOpenDiesel={() => {
              sfx.tap(progress.settings);
              setDieselSheet('info');
            }}
            onProfileSaved={saveLeaderboardProfile}
            onVoteNextState={(stateCode) => {
              if (stateCode) trackEvent('midwest_state_voted', { state_code: stateCode });
              updateProgress((current) => recordNextStateVote(current, stateCode));
            }}
            onRedeemInviteCode={redeemNeighborInviteCode}
            onSupporterPassChange={applySupporterPassStatus}
            onWelcomeDismiss={() =>
              updateProgress((current) =>
                current.seenFeatures.includes(WELCOME_INTRO_FEATURE)
                  ? current
                  : { ...current, seenFeatures: [...current.seenFeatures, WELCOME_INTRO_FEATURE] },
              )
            }
            dailyClaiming={dailyClaiming}
            lastDailyBooster={lastDailyBooster}
            onClaimDailyReward={() => void claimDailyReward()}
            onDailyRewardsShown={handleDailyRewardsShown}
            meta={meta}
            metaClaiming={metaClaiming}
            passportState={passportState}
            wardrobe={effectiveWardrobe}
            seasonalCollections={seasonalCollections}
            seasonalProgress={seasonalProgress}
            onPlaySeasonalPostcard={playSeasonalPostcard}
            openSeasonalSignal={openSeasonalSignal}
            onEquipWardrobeItem={handleEquipWardrobeItem}
            onEquipChampionOutfit={handleEquipChampionOutfit}
            onClaimDailyMail={() => void handleClaimDailyMail()}
            onClaimDailyMission={(missionId) => void handleClaimDailyMission(missionId)}
            onClaimDailyMissionBonus={() => void handleClaimDailyMissionBonus()}
            onClaimWeeklyStop={(stopId) => void handleClaimWeeklyStop(stopId)}
            onMarkInboxRead={handleMarkInboxRead}
            onSharePhotoNotice={(notice) => void handleSharePhotoNotice(notice)}
            openRanksSignal={openRanksSignal}
            openOffersCountySignal={openOffersCountySignal}
            onStartShowdown={() => void startShowdownDuel()}
            showdownMatching={showdownMatching}
            onWatchAdShowdownTicket={() => void watchAdForShowdownTicket()}
            onBuyCoinShowdownTicket={() => {
              buyCoinShowdownTicket();
            }}
            photoNotices={photoNotices}
            onDismissPhotoNotice={(dismissed) =>
              setPhotoNotices((prev) => prev.filter((n) => !(n.id === dismissed.id && n.kind === dismissed.kind)))
            }
            claimablePrizeAward={claimableAwards[0] ?? null}
            onPrizeAwardClaimed={(updated) => {
              dismissedAwardIdsRef.current.add(updated.id);
              setClaimableAwards((prev) => prev.filter((a) => a.id !== updated.id));
              sfx.win(progressRef.current.settings);
            }}
            onDismissPrizeAward={(awardId) => {
              dismissedAwardIdsRef.current.add(awardId);
              setClaimableAwards((prev) => prev.filter((a) => a.id !== awardId));
            }}
            openSubmitRequest={openSubmitRequest}
            openCountyGallerySignal={openCountyGallerySignal}
            backActionRef={homeBackRef}
          />
          {weeklySpotlightPuzzle && (() => {
            const spotlightAsPhoto: CommunityPhoto = {
              id: weeklySpotlightPuzzle.submissionId
                ? `featured-sub-${weeklySpotlightPuzzle.submissionId}`
                : `featured-${weeklySpotlightPuzzle.day}`,
              submissionId: weeklySpotlightPuzzle.submissionId,
              title: weeklySpotlightPuzzle.title,
              town: weeklySpotlightPuzzle.town,
              county: formatCommunityCountyLabel(weeklySpotlightPuzzle.county),
              story: weeklySpotlightPuzzle.story,
              credit: weeklySpotlightPuzzle.credit,
              photo: weeklySpotlightPuzzle.photo,
              width: 1080,
              height: 810,
              showOnHome: true,
              showBetweenLevels: true,
              publishedAt: `${weeklySpotlightPuzzle.day}T12:00:00.000Z`,
              thanksCount: weeklySpotlightPuzzle.thanksCount ?? 0,
              capturedSeason: weeklySpotlightPuzzle.capturedSeason,
              authorKey: weeklySpotlightPuzzle.authorKey,
              featuredDay: weeklySpotlightPuzzle.day,
            };
            const spotlightBadge = highestBadgeForPublicAuthor(
              weeklySpotlightPuzzle.authorKey,
              weeklySpotlightPuzzle.credit,
              communityPhotos,
              featured,
            );
            const spotlightShortAuthor = neighborDisplayName(weeklySpotlightPuzzle.credit);
            const hometownLabel = [
              weeklySpotlightPuzzle.town?.trim(),
              `${formatCommunityCountyLabel(weeklySpotlightPuzzle.county)}, IA`,
            ]
              .filter(Boolean)
              .join(', ');
            return (
              <div
                className="overlay weekly-spotlight-overlay"
                role="dialog"
                aria-modal="true"
                aria-labelledby="weekly-spotlight-title"
                onClick={() => setWeeklySpotlightPuzzle(null)}
              >
                <div className="weekly-spotlight-wrap" onClick={(e) => e.stopPropagation()}>
                  <NeighborPostcardCard
                    photo={spotlightAsPhoto}
                    titleId="weekly-spotlight-title"
                    eyebrow={`Neighbor of the Week · ${formatWeekRange(weekKey, { withPrefix: false })}`}
                    stampSublabel="WEEKLY ★"
                    className="weekly-spotlight-postcard"
                    badge={spotlightBadge}
                    thanksTargetKind="featured_puzzle"
                    thanksTargetKey={weeklySpotlightPuzzle.day}
                    thanksLocalKey={
                      weeklySpotlightPuzzle.submissionId
                        ? `sub:${weeklySpotlightPuzzle.submissionId}`
                        : `featured:${weeklySpotlightPuzzle.day}`
                    }
                    inviteCode={progress.leaderboardProfile?.handle || progress.inviteCode}
                    onViewAuthor={(aKey, aCredit) => {
                      setWeeklySpotlightPuzzle(null);
                      setSpotlightAuthorDrawer({ authorKey: aKey, credit: aCredit });
                    }}
                    onTap={() => sfx.tap(progress.settings)}
                    onClose={() => setWeeklySpotlightPuzzle(null)}
                  >
                    <p className="weekly-spotlight-hometown">
                      <MapPin size={13} /> {hometownLabel}
                    </p>
                    {weeklySpotlightPuzzle.story && (
                      <p className="weekly-spotlight-story">“{weeklySpotlightPuzzle.story}”</p>
                    )}
                    <button
                      type="button"
                      className="weekly-spotlight-author-btn"
                      onClick={() => {
                        sfx.tap(progress.settings);
                        setWeeklySpotlightPuzzle(null);
                        setSpotlightAuthorDrawer({
                          authorKey: weeklySpotlightPuzzle.authorKey,
                          credit: weeklySpotlightPuzzle.credit,
                        });
                      }}
                    >
                      <User size={13} /> More postcards by {spotlightShortAuthor}
                    </button>
                    <div className="weekly-spotlight-actions">
                      <button
                        type="button"
                        className="chunky chunky-green"
                        onClick={() => launchWeeklyPuzzleNow(weeklySpotlightPuzzle)}
                      >
                        Play This Week&apos;s Puzzle <ArrowRight size={17} />
                      </button>
                      <button
                        type="button"
                        className="chunky chunky-blue weekly-spotlight-share-own"
                        onClick={() => {
                          sfx.tap(progress.settings);
                          setWeeklySpotlightPuzzle(null);
                          setOpenSubmitRequest({
                            context: 'Want your Iowa photo featured as a future Weekly Neighbor Puzzle?',
                            nonce: Date.now(),
                          });
                        }}
                      >
                        <Camera size={16} /> Share Your Own Iowa
                      </button>
                    </div>
                  </NeighborPostcardCard>
                </div>
              </div>
            );
          })()}
          {spotlightAuthorDrawer && (
            <AuthorPostcardsModal
              authorKey={spotlightAuthorDrawer.authorKey}
              credit={spotlightAuthorDrawer.credit}
              communityPhotos={communityPhotos}
              featured={featured}
              inviteCode={progress.leaderboardProfile?.handle || progress.inviteCode}
              onClose={() => setSpotlightAuthorDrawer(null)}
              onTap={() => sfx.tap(progress.settings)}
            />
          )}
          {toastMsg && (
            <div className="toast" role="status">
              {toastMsg}
            </div>
          )}
          {dieselSheetView}
          {adView}
        </main>
      </div>
    );
  }

  return (
    <div className="stage">
      <main className="phone phone-game">
        <header className="hud">
          <button
            className="hud-button hud-pause"
            onClick={() => {
              sfx.playUiPop(progress.settings);
              setPaused(true);
            }}
            aria-label="Pause"
          >
            <Pause size={20} fill="currentColor" />
          </button>
          <div className="hud-title">
            <h1>
              {isShowdown
                ? 'Iowa Showdown'
                : isSeasonal && activeSeasonalPlay
                  ? activeSeasonalPlay.collection.title
                  : isSponsoredPuzzle
                    ? 'Sponsored Weekly'
                    : isAlbum
                      ? "Neighbor's Postcard"
                      : isDaily
                        ? 'Weekly Puzzle'
                        : `Level ${game.levelId}`}
            </h1>
            {weeklyNeighborAttribution && (
              <p className="hud-neighbor-attribution">{weeklyNeighborAttribution}</p>
            )}
            <div className="hud-meta">
              <span className={`tier-badge tier-${tierClass}`}>{displayDifficulty.label}</span>
              <span className="hud-county">
                <MapPin size={11} />{' '}
                {isShowdown
                  ? `Duel #${(activeShowdown?.board.duelIndex ?? 0) + 1} · ${level.county}`
                  : isSeasonal && activeSeasonalPlay
                    ? `${activeSeasonalPlay.postcard.county} · #${activeSeasonalPlay.postcard.order}/${activeSeasonalPlay.collection.postcards.length}`
                    : isFeatured
                      ? level.county
                      : isDaily
                        ? formatWeekRange(weekKey, { withPrefix: false })
                        : `${chapter.county} · ${chapterStep}/${chapter.levelIds.length}`}
              </span>
              <span className="hud-stats-pair">
                <span
                  className="hud-tiles"
                  aria-label={
                    frozenRemaining > 0
                      ? `${remainingUnits} hits remaining (${remaining} tiles, ${frozenRemaining} frozen)`
                      : `${remaining} tiles remaining`
                  }
                >
                  {remainingUnits} left
                </span>
                <HudStopwatch
                  attempt={attempt}
                  clockStarted={game.clockStarted}
                  running={screen === 'game' && game.clockStarted && !frozen && !complete && !gameOver}
                  pausedByOverlay={game.clockStarted && frozen && !complete && !gameOver}
                  competitiveClockRef={competitiveClockRef}
                  isDaily={isDaily || isShowdown}
                  isShowdown={isShowdown}
                  isCleanRun={!usedBooster && !usedRescue}
                  bestCleanMs={isDaily ? progress.bestCleanDailyMs[weekKey] : undefined}
                />
              </span>
            </div>
          </div>
          <div className="speed-box">
            {isShowdown ? (
              <span className="hud-fairplay-chip" title="Fair-Play 1v1 Duel: locked at 1x speed">
                1× FAIR
              </span>
            ) : (
              <button
                className={`hud-speed ${speed === 2 ? 'is-fast' : ''} ${progress.speedBoostMs <= 0 ? 'is-empty' : ''}`}
                onClick={toggleSpeed}
                aria-pressed={speed === 2}
                aria-label={
                  progress.speedBoostMs <= 0
                    ? '2x Speed Boost out of time. Tap to get more 2x time.'
                    : speed === 2
                      ? `2x Speed active, ${formatCountdown(progress.speedBoostMs)} remaining. Tap to pause 2x speed.`
                      : `2x Speed paused, ${formatCountdown(progress.speedBoostMs)} remaining. Tap to turn on 2x speed.`
                }
              >
                <span className="hud-speed-top">
                  <FastForward size={14} fill="currentColor" />
                  <span>{speed === 2 ? '2x' : '1x · 2x'}</span>
                </span>
                <span
                  className={`speed-timer ${
                    progress.speedBoostMs <= 0 ? 'is-empty' : speed === 2 ? 'is-running' : 'is-paused'
                  }`}
                >
                  {progress.speedBoostMs <= 0
                    ? '0:00 +'
                    : speed === 2
                      ? formatCountdown(progress.speedBoostMs)
                      : `⏸ ${formatCountdown(progress.speedBoostMs)}`}
                </span>
              </button>
            )}
          </div>
        </header>

        {isShowdown && activeShowdown && (
          <div className="showdown-vs-banner" role="region" aria-label="Showdown 1v1 matchup">
            <div className="showdown-vs-side is-you">
              <span className="showdown-vs-name">
                {progress.leaderboardProfile?.handle ?? 'You'}
              </span>
              <span className="showdown-vs-meta">
                🔥 Streak {activeShowdown.startedStreak}/5
              </span>
            </div>
            <span className="showdown-vs-crest" aria-hidden="true">
              VS
            </span>
            <div className="showdown-vs-side is-opp">
              <span className="showdown-vs-name">{activeShowdown.opponent.handle}</span>
              <span className="showdown-vs-meta">
                ⏱️ Time to beat {formatShowdownTime(activeShowdown.opponent.elapsedMs)}
              </span>
            </div>
          </div>
        )}

        <section className="board-zone">
          <GameBoard
            game={game}
            showAccessible={showAccessible}
            showRoutingDebug={DEV_TOOLS && showRoutingDebug}
            selectedDebugCollectorId={DEV_TOOLS ? selectedDebugCollectorId : null}
            onSelectDebugCollector={DEV_TOOLS ? setSelectedDebugCollectorId : undefined}
            hasSupporterPass={progress.hasSupporterPass}
            particlesEnabled={progress.settings.particles}
            pulsedKeyId={pulsedKeyId}
            speed={isShowdown ? 1 : speed}
            paused={frozen}
            competitiveClockRef={competitiveClockRef}
            gameRef={gameRef}
            isShowdown={isShowdown}
            onFinalHarvestChange={setFinalHarvestBanner}
            revealSessionId={revealSessionId}
            revealEligible={revealEligible}
            revealBlocked={
              frozen ||
              activeGameModal !== null ||
              (screen === 'game' && !isCustom && freshStart && !roadsideSnapshot && lastCountyIntroRef.current !== level.id)
            }
            revealInterrupted={
              revealInterruptedManual ||
              game.clockStarted ||
              game.actionLog.length > 0 ||
              game.slots.length > 0 ||
              game.collectors.length > 0
            }
            dispatch={dispatch}
          />
          {screen === 'game' && !isShowdown && !complete && !gameOver && !paused && finalHarvestBanner && (
            <div className="final-harvest-banner" role="status" aria-live="polite">
              <Sparkles size={14} />
              <span>Final Harvest!</span>
            </div>
          )}
          {!milestoneSuppressed && activeMilestone && (
            <GameplayMilestone
              threshold={activeMilestone.threshold}
              activeId={activeMilestone.activeId}
            />
          )}
          {activeFtueStep && (
            <FtueGuide step={activeFtueStep} onDismiss={dismissFtueStep} />
          )}
          {activeMechanicTip && (
            <aside
              className="ftue-guide mechanic-tip-banner"
              data-mechanic-tip={activeMechanicTip.id}
              role="region"
              aria-label={`${activeMechanicTip.title}. ${activeMechanicTip.body}`}
            >
              <div className="ftue-guide-badge mechanic-tip-badge" aria-hidden="true">
                {activeMechanicTip.badge}
              </div>
              <div className="ftue-guide-copy">
                <strong className="ftue-guide-title">{activeMechanicTip.title}</strong>
                <p className="ftue-guide-body">{activeMechanicTip.body}</p>
              </div>
              <button
                type="button"
                className="ftue-guide-dismiss"
                onClick={() => dismissMechanicTip(activeMechanicTip.id)}
                aria-label={`Dismiss ${activeMechanicTip.title} tip`}
              >
                <X size={18} strokeWidth={2.8} />
              </button>
            </aside>
          )}
        </section>

        <section
          ref={slotsRef}
          data-slots={game.slotCapacity}
          className={`slots ${armed === 'combine' || armed === 'pickUp' ? 'slots-armed' : ''} ${!complete && !gameOver && game.slots.length > 0 && game.slots.length >= game.slotCapacity - 1 ? 'is-slot-tension' : ''} ${activeFtueStep?.highlightTarget === 'holding-slots' ? 'is-ftue-highlight' : ''}`}
          style={{ '--slots': game.slotCapacity } as CSSProperties}
          aria-label="Holding slots"
        >
          {!complete &&
            !gameOver &&
            !paused &&
            game.slots.length > 0 &&
            game.slotCapacity - game.slots.length <= 1 && (
              <span className="slots-concerned-raccoon" aria-hidden="true">
                <RaccoonCompanion
                  variant="mini"
                  mood="concerned"
                  wardrobe={effectiveWardrobe}
                  hasSupporterPass={progress.hasSupporterPass}
                  size={38}
                />
              </span>
            )}
          <SlotTornadoLayer game={game} palette={level.palette} particlesEnabled={progress.settings.particles} />
          <HitchLinks rootRef={slotsRef} watch={game.slots} palette={level.palette} />
          {Array.from({ length: game.slotCapacity }, (_, index) => {
            const slot = game.slots.find((item) => item.boxIndex === index);
            const hasSlotPartner =
              slot !== undefined &&
              Boolean(slot.linkId) &&
              game.slots.some(
                (other) =>
                  other.linkId === slot.linkId &&
                  other.id !== slot.id &&
                  Math.abs(other.boxIndex - slot.boxIndex) === 1,
              );
            const canTargetSlot =
              Boolean(slot) &&
              (armed === 'combine' || (armed === 'pickUp' && canPickUpSlot(game, index)));
            return (
              <div className={`slot-well ${index >= 5 ? 'slot-extra' : ''}`} key={index}>
                {slot && (
                  <button
                    type="button"
                    data-link-id={hasSlotPartner ? slot.linkId : undefined}
                    data-link-color={hasSlotPartner ? level.palette[slot.colorId] : undefined}
                    className={`slot-button ${hasSlotPartner ? 'is-hitched' : ''}`}
                    disabled={!canTargetSlot}
                    onClick={() => applySlotBooster(index, slot.colorId)}
                    aria-label={
                      armed === 'pickUp'
                        ? `Pitch ${slot.remainingCount} box back to queue`
                        : armed === 'combine'
                          ? 'Harvest this color'
                          : `${slot.remainingCount} left`
                    }
                  >
                    <Cube
                      key={slot.id}
                      color={level.palette[slot.colorId]}
                      count={slot.remainingCount}
                      status={slot.status}
                    />
                  </button>
                )}
              </div>
            );
          })}
        </section>

        {(() => {
          const activeColumns = game.columns
            .map((column, columnIndex) => ({ column, columnIndex }))
            .filter(({ column }) => column.length > 0);
          const displayCols =
            activeColumns.length > 0
              ? activeColumns
              : game.columns.slice(0, 1).map((column, columnIndex) => ({ column, columnIndex }));
          return (
            <section
              ref={trayRef}
              className={`tray ${slotsFull && armed !== 'combine' ? 'tray-blocked' : ''} ${armed === 'combine' ? 'tray-armed armed-combine' : ''}`}
              style={{ '--cols': displayCols.length } as CSSProperties}
              aria-label="Supply queue"
            >
              <HitchLinks rootRef={trayRef} watch={game.columns} palette={level.palette} />
              {displayCols.map(({ column, columnIndex }) => (
                <div className="tray-column" key={columnIndex}>
                  {column.slice(0, visibleRows).map((block, rowIndex) => {
                    const bundleSize = supplyBundleSize(game.columns, block);
                    const hasPartner = bundleSize > 1;
                    const hidden = block.isMystery;
                    const sealedCache = Boolean(block.pollenCache && cacheLocked);
                    const keyLocked = isBlockKeyLocked(block, lockedKeys);
                    const locked = Boolean(block.isLocked) || sealedCache || keyLocked;
                    // Combine cannot target unrevealed "?" or padlocked crates (spec §3.10).
                    const selectable =
                      armed === 'combine'
                        ? !hidden && !locked
                        : armed === 'pickUp'
                          ? false
                          : rowIndex === 0 && !locked && !slotsFull;
                    const ftueBlockClass =
                      activeFtueStep?.highlightTarget === 'accessible-piece' &&
                      rowIndex === 0 &&
                      columnIndex === ftueHighlightCol
                        ? 'is-ftue-highlight'
                        : activeFtueStep?.highlightTarget === 'numbered-pieces' &&
                            rowIndex === 0 &&
                            selectable
                          ? 'is-ftue-highlight is-ftue-numbers'
                          : activeFtueStep?.highlightTarget === 'front-vs-back'
                            ? rowIndex === 0 && selectable
                              ? 'is-ftue-highlight'
                              : rowIndex > 0
                                ? 'is-ftue-obstructed'
                                : ''
                            : '';
                    return (
                      <button
                        type="button"
                        key={block.id}
                        data-link-id={hasPartner ? block.linkId : undefined}
                        data-link-color={hasPartner ? (hidden || locked ? '#b58958' : level.palette[block.colorId]) : undefined}
                        disabled={armed ? !selectable : false}
                        aria-disabled={!selectable}
                        className={`tray-block row-${rowIndex} ${selectable ? 'is-selectable' : 'is-obstructed'} ${shakingBlockId === block.id ? 'is-shaking' : ''} ${hasPartner ? 'is-hitched' : ''} ${locked ? 'is-locked' : ''} ${block.pollenCache ? 'is-field-cache' : ''} ${ftueBlockClass}`}
                        onClick={() => {
                          if (armed === 'combine') {
                            if (!hidden && !locked) applyTrayCombine(block.colorId);
                            return;
                          }
                          if (armed === 'pickUp') {
                            return;
                          }
                          if (locked) {
                            triggerBlockShake(block.id);
                            if (keyLocked && block.lockKeyId) {
                              triggerKeyPulse(block.lockKeyId);
                            }
                            sfx.playObstructedTap(progress.settings);
                            flashToast(
                              keyLocked
                                ? 'Locked! Clear tiles to reach the matching colored key on the board.'
                                : sealedCache
                                  ? 'Field Cache: clear the marked flowers to unlock this supply.'
                                  : 'Padlocked! Dispatch a block from another column (or Farm Windmill) to pop it open.',
                            );
                            return;
                          }
                          if (rowIndex > 0) {
                            triggerBlockShake(block.id);
                            sfx.playObstructedTap(progress.settings);
                            return;
                          }
                          if (slotsFull) {
                            triggerBlockShake(block.id);
                            sfx.playObstructedTap(progress.settings);
                            return;
                          }
                          if (hasPartner && game.slots.length + bundleSize > game.slotCapacity) {
                            triggerBlockShake(block.id);
                            sfx.playObstructedTap(progress.settings);
                            flashToast(bundleSize === 3 ? 'Barn-Quilt Bundle needs 3 open holding slots!' : 'Hitched pair needs 2 open holding slots!');
                            return;
                          }
                          sfx.pick(progress.settings);
                          commitPlayerAction({ type: 'SELECT', column: columnIndex });
                        }}
                        aria-label={
                          keyLocked
                            ? 'Key-locked crate: carve a path to the matching colored key on the board to unlock'
                            : sealedCache
                              ? 'Field Cache: clear the marked flowers to unlock'
                              : locked
                                ? 'Padlocked block: play another column or use Farm Windmill to unlock'
                                : hidden
                                  ? 'Mystery Basket: clear the basket in front to reveal its color and number'
                                  : selectable
                                    ? `Send ${block.count} collectors${hasPartner ? ` (linked bundle, uses ${bundleSize} slots)` : ''}`
                                    : `Queued block with ${block.count} tiles`
                        }
                      >
                        <Cube
                          color={level.palette[block.colorId]}
                          count={block.count}
                          mystery={hidden}
                          revealing={!hidden && revealedMysteryIds.has(block.id)}
                          unlocking={!locked && unlockingBlockIds.has(block.id)}
                          locked={locked}
                          lockColor={keyLocked ? block.lockHex : undefined}
                          reachable={reachable.has(block.colorId)}
                        />
                      </button>
                    );
                  })}
                  {column.length === 0 && <span className="tray-empty" />}
                  {column.length > visibleRows && <span className="tray-more">+{column.length - visibleRows}</span>}
                </div>
              ))}
            </section>
          );
        })()}

        {isShowdown ? (
          <div className="showdown-fairplay-bar" role="note">
            <span>🛡️ Pure-Skill Showdown · 0 Boosters &amp; 0 Rescues</span>
          </div>
        ) : (
          <nav className={`booster-bar tier-${tierClass}`} aria-label="Boosters">
            {BOOSTERS.map((booster) => {
              const unlocked = boosterUnlocked(booster);
              const count = progress.boosters[booster.id];
              const Icon = BOOSTER_ICONS[booster.id];
              const maxed = booster.id === 'extraSlot' && game.slotCapacity >= MAX_SLOTS;
              return (
                <button
                  key={booster.id}
                  type="button"
                  className={`booster ${unlocked ? '' : 'booster-locked'} ${armed === booster.id ? 'booster-armed' : ''} ${maxed ? 'booster-used' : ''}`}
                  onClick={() => tapBooster(booster)}
                  disabled={!unlocked}
                  aria-label={unlocked ? `${booster.name}: ${booster.description} You have ${count}.` : `${booster.name} unlocks at level ${booster.unlockLevel}`}
                >
                  {unlocked ? (
                    <>
                      <span className="booster-icon">
                        <Icon />
                      </span>
                      {count > 0 ? (
                        <span className="booster-count">{count}</span>
                      ) : (
                        <span className="booster-count booster-plus">
                          <Plus size={14} strokeWidth={4} />
                        </span>
                      )}
                    </>
                  ) : (
                    <>
                      <Lock size={26} strokeWidth={2.6} />
                      <span className="booster-lv">Lv.{booster.unlockLevel}</span>
                    </>
                  )}
                </button>
              );
            })}
          </nav>
        )}

        {armed && (
          <div className="armed-hint" role="status">
            <span>{boosterById(armed).armedHint}</span>
            <button onClick={() => setArmed(null)} aria-label="Cancel booster">
              <X size={16} />
            </button>
          </div>
        )}

        {DEV_TOOLS && (
          <footer className={`devtools ${toolsOpen ? 'is-open' : ''}`}>
            <button className="devtools-tab" onClick={() => setToolsOpen(!toolsOpen)} aria-expanded={toolsOpen}>
              <Wrench size={13} /> Dev Tools
            </button>
            {toolsOpen && (
              <div className="devtools-panel">
                <label className="dev-row">
                  <span>
                    <Eye size={14} /> Accessible tiles
                  </span>
                  <input
                    id="dev-accessible-tiles"
                    name="dev-accessible-tiles"
                    type="checkbox"
                    className="toggle"
                    checked={showAccessible}
                    onChange={(event) => setShowAccessible(event.target.checked)}
                  />
                </label>
                <label className="dev-row">
                  <span>
                    <Eye size={14} /> Routing overlay
                  </span>
                  <input
                    id="dev-routing-overlay"
                    name="dev-routing-overlay"
                    type="checkbox"
                    className="toggle"
                    checked={showRoutingDebug}
                    onChange={(event) => {
                      setShowRoutingDebug(event.target.checked);
                      if (!event.target.checked) setSelectedDebugCollectorId(null);
                    }}
                  />
                </label>
                {showRoutingDebug && (
                  <label className="dev-row">
                    <span>Inspect raccoon</span>
                    <select
                      id="dev-routing-collector"
                      name="dev-routing-collector"
                      value={selectedDebugCollectorId === null ? 'all' : String(selectedDebugCollectorId)}
                      onChange={(event) =>
                        setSelectedDebugCollectorId(event.target.value === 'all' ? null : Number(event.target.value))
                      }
                    >
                      <option value="all">All active ({game.collectors.length})</option>
                      {game.collectors.map((c) => (
                        <option key={c.id} value={String(c.id)}>
                          #{c.id} · {c.phase} · ({c.target.x},{c.target.y})
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="dev-row">
                  <span>Level</span>
                  <select
                    id="dev-level-select"
                    name="dev-level-select"
                    value={game.levelId}
                    onChange={(event) => restart(Number(event.target.value), undefined, null, { playReveal: true })}
                  >
                    {LEVELS.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.id}. {item.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="dev-row">
                  <span>Preview postcard reveal</span>
                  <button className="dev-reset dev-finish" onClick={() => dispatch({ type: 'DEV_FINISH' })}>
                    {isShowdown ? 'Win Showdown Duel' : 'Finish level'}
                  </button>
                </div>
                <div className="dev-row">
                  <span>
                    Showdown: {settleShowdown(progress).showdown.tickets}/{MAX_SHOWDOWN_TICKETS}🎟️ · Streak{' '}
                    {settleShowdown(progress).showdown.currentStreak}/5
                  </span>
                  <span className="segmented">
                    <button onClick={() => updateProgress((current) => addShowdownTickets(current, MAX_SHOWDOWN_TICKETS))}>
                      Fill 🎟️
                    </button>
                    <button
                      onClick={() =>
                        updateProgress((current) => ({
                          ...current,
                          showdown: { ...current.showdown, currentStreak: 0 },
                        }))
                      }
                    >
                      0🔥
                    </button>
                  </span>
                </div>
                <div className="dev-row">
                  <span>Roadside snapshot</span>
                  <button
                    className="dev-reset"
                    onClick={() => {
                      const targetLevelId = upcomingLevel ?? level.id;
                      const targetCounty = nextChapter ? nextChapter.county : chapter.county;
                      const liveMatch = pickRoadsideSnapshot(
                        communityPhotos,
                        targetCounty,
                        progress.seenCommunityPhotos,
                      );
                      if (liveMatch) {
                        setRoadsideSnapshot({ match: liveMatch, nextLevelId: targetLevelId });
                        return;
                      }
                      setRoadsideSnapshot({
                        nextLevelId: targetLevelId,
                        match: {
                          countyMatched: true,
                          matchScope: 'same_county',
                          photo: {
                            id: 'dev-preview-snapshot',
                            photo: photoUrl(level) ?? '/postcards/roseman-bridge.jpg',
                            title: `${level.name} (Dev Preview)`,
                            county: chapter.county,
                            town: level.location,
                            story:
                              'Publish any player submission in Admin → Photos → Neighbor Gallery to showcase real neighbor snapshots here every 3 levels!',
                            credit: 'Neighbor Preview',
                            width: 1080,
                            height: 810,
                            showOnHome: true,
                            showBetweenLevels: true,
                            publishedAt: new Date().toISOString(),
                          },
                        },
                      });
                    }}
                  >
                    Preview
                  </button>
                </div>
                <div className="dev-row">
                  <span>Sweet Corn: {dieselNow.cans}/{MAX_DIESEL}</span>
                  <span className="segmented">
                    <button onClick={() => updateProgress((current) => ({ ...current, diesel: 0, dieselRefillAt: Date.now() + 60_000 }))}>Empty</button>
                    <button onClick={() => updateProgress((current) => spendDiesel(current))}>−1</button>
                    <button onClick={() => updateProgress((current) => addDiesel(current, MAX_DIESEL))}>Fill</button>
                  </span>
                </div>
                <div className="dev-row">
                  <span>2x Timer: {formatCountdown(progress.speedBoostMs)}</span>
                  <span className="segmented">
                    <button
                      onClick={() => {
                        setSpeed(1);
                        updateProgress((current) => ({ ...current, speedBoostMs: 0 }));
                      }}
                    >
                      Empty
                    </button>
                    <button onClick={() => updateProgress((current) => ({ ...current, speedBoostMs: 15_000 }))}>15s</button>
                    <button onClick={() => updateProgress((current) => ({ ...current, speedBoostMs: FREE_SPEED_MS }))}>
                      15m
                    </button>
                  </span>
                </div>
                <div className="dev-row">
                  <span>
                    Post-level Ad: every {INTERSTITIAL_EVERY_N_LEVELS}{' '}
                    {INTERSTITIAL_EVERY_N_LEVELS === 1 ? 'win' : 'wins'}
                  </span>
                  <button
                    className="dev-reset"
                    onClick={() => void showInterstitial('post-level', { force: true })}
                  >
                    Test Ad
                  </button>
                </div>
                <div className="dev-row">
                  <span>Progress: level {progress.unlockedLevel} unlocked</span>
                  <button className="dev-reset" onClick={resetProgress}>
                    Reset
                  </button>
                </div>
              </div>
            )}
          </footer>
        )}

        {ENABLE_GAMEPLAY_BANNER && !shouldSuppressForcedAds(progress.hasSupporterPass) && (
          <aside
            className={`gameplay-banner-slot ${isNativeMobile() ? 'is-native' : 'is-web-preview'}`}
            style={{ '--banner-slot-h': `${Math.max(bannerHeightPx, 52)}px` } as CSSProperties}
            aria-label="Advertisement"
          >
            {!isNativeMobile() && (
              <div className="gameplay-banner-mock">
                <span className="gameplay-banner-tag">AD</span>
                <span className="gameplay-banner-copy">Google AdMob Adaptive Banner</span>
              </div>
            )}
          </aside>
        )}

        {introLevel === level.id && (
          <div className={`tier-intro tier-${tierClass}`} aria-live="polite">
            <span className="tier-intro-label">{displayDifficulty.label} Level</span>
            <span className="tier-intro-name">{level.name}</span>
          </div>
        )}

        {screen === 'game' && countyIntroActive && (
          <CountyIntro
            levelNumber={level.id}
            county={chapter.county}
            stopName={level.name}
            tier={level.difficulty.tier}
            difficultyTag={displayDifficulty.tag}
            chapterStep={chapterStep}
            chapterLength={chapter.levelIds.length}
            photo={photoUrl(level) ?? undefined}
            onDone={dismissCountyIntro}
          />
        )}

        {boosterIntro && (
          <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="booster-unlock-title">
            <div className="feature-sheet">
              <h2 id="booster-unlock-title" className="feature-head">
                Booster Unlock
              </h2>
              <div className="feature-art">
                <span className="booster-hero">{(() => { const Icon = BOOSTER_ICONS[boosterIntro.id]; return <Icon />; })()}</span>
                <b>{boosterIntro.name}</b>
              </div>
              <p className="feature-text">{boosterIntro.description}</p>
              <button className="chunky chunky-green feature-claim" onClick={() => claimBoosterIntro(boosterIntro)}>
                Claim ×{BOOSTER_UNLOCK_GRANT}
              </button>
            </div>
          </div>
        )}

        {boosterOffer && (
          <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="booster-offer-title">
            <div className="sheet">
              <button className="sheet-close" onClick={() => setBoosterOffer(null)} aria-label="Close">
                <X size={18} />
              </button>
              <span className="booster-hero booster-hero-small">
                {(() => { const Icon = BOOSTER_ICONS[boosterOffer]; return <Icon />; })()}
              </span>
              <h2 id="booster-offer-title">{boosterById(boosterOffer).name}</h2>
              <p className="sheet-sub">{boosterById(boosterOffer).description}</p>
              <p className="sheet-sub offer-howto">You&apos;re out. Get 1 more below, then tap the booster to use it.</p>
              <div className="sheet-actions">
                <button className="chunky chunky-green" onClick={() => buyBoosterWithAd(boosterOffer)}>
                  <Tv size={18} /> Watch an ad to get 1 {boosterById(boosterOffer).name}
                </button>
                <button
                  className="chunky chunky-orange"
                  onClick={() => buyBoosterWithCoins(boosterOffer)}
                  disabled={progress.coins < boosterById(boosterOffer).coinCost}
                >
                  <Coins size={18} /> Pay {boosterById(boosterOffer).coinCost} coins for 1 {boosterById(boosterOffer).name}
                </button>
              </div>
            </div>
          </div>
        )}

        {activeFeatureIntro && (
          <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="feature-title">
            <div className="feature-sheet">
              <h2 id="feature-title" className="feature-head">
                Feature Unlock
              </h2>
              {activeFeatureIntro === 'locked-crate' && (
                <>
                  <div className="feature-art">
                    <span className="feature-cube">
                      <Cube color="#63574d" count={0} locked />
                    </span>
                    <b>Padlocked Block</b>
                  </div>
                  <p className="feature-text">
                    Locked tight! Once it reaches the top row, dispatch a block from another column (or spin the Farm
                    Windmill) to pop the padlock.
                  </p>
                </>
              )}
              {activeFeatureIntro === 'hitched-box' && (
                <>
                  <div className="feature-art">
                    <div className="hitch-demo" aria-hidden="true">
                      <span className="cube" style={cubeVars('#43a94f')}>
                        <span className="cube-number">12</span>
                      </span>
                      <i className="hitch-demo-bar" />
                      <span className="cube" style={cubeVars('#e5483d')}>
                        <span className="cube-number">15</span>
                      </span>
                    </div>
                    <b>Hitched Pair</b>
                  </div>
                  <p className="feature-text">
                    Coupled together — side-by-side or stacked! Tapping sends both blocks into 2 holding slots at
                    once.
                  </p>
                </>
              )}
              {activeFeatureIntro === 'hidden-tile' && (
                <>
                  <div className="feature-art">
                    <span className="cube cube-mystery feature-cube" style={cubeVars('#7d8796')}>
                      <span className="cube-question">?</span>
                    </span>
                    <b>Foggy ? Pixels</b>
                  </div>
                  <p className="feature-text">
                    Some pixels on the picture start hidden under &ldquo;?&rdquo; and reveal their true color as soon as
                    a neighboring tile is harvested!
                  </p>
                </>
              )}
              <button
                className="chunky chunky-green feature-claim"
                onClick={() => {
                  sfx.tap(progress.settings);
                  updateProgress((current) =>
                    current.seenFeatures.includes(activeFeatureIntro)
                      ? current
                      : {
                          ...current,
                          seenFeatures: [...current.seenFeatures, activeFeatureIntro],
                        },
                  );
                }}
              >
                Got it!
              </button>
            </div>
          </div>
        )}

        {paused && !leaveIntent && (
          <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="pause-title">
            <div className="sheet">
              <h2 id="pause-title">Paused</h2>
              <p className="sheet-sub">
                {isShowdown
                  ? `${level.name} · Forfeiting counts as a loss & resets your win streak`
                  : level.name}
              </p>
              <div className="sheet-actions">
                <button className="chunky chunky-green" onClick={() => setPaused(false)}>
                  <Play size={18} fill="currentColor" /> Resume
                </button>
                {isShowdown ? (
                  <button className="chunky chunky-orange" onClick={() => settleActiveShowdown(true)}>
                    <X size={18} /> Forfeit Duel
                  </button>
                ) : (
                  <>
                    <button className="chunky chunky-orange" onClick={() => requestLeave('restart')}>
                      <RotateCcw size={18} /> Restart
                    </button>
                    <button className="chunky chunky-blue" onClick={() => requestLeave('home')}>
                      <HomeIcon size={18} /> Home
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {leaveIntent && (
          <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="leave-title">
            <div className="sheet">
              <h2 id="leave-title">{leaveIntent === 'home' ? 'Leave this level?' : 'Restart this level?'}</h2>
              <p className="sheet-sub leave-sub">
                <DieselCan count={dieselNow.cans} size={30} />
                <span>
                  This uses 1 Sweet Corn. You have {dieselNow.cans} of {MAX_DIESEL}.
                </span>
              </p>
              <div className="sheet-actions">
                <button
                  className="chunky chunky-green"
                  onClick={() => {
                    setLeaveIntent(null);
                    setPaused(false);
                  }}
                >
                  <Play size={18} fill="currentColor" /> Keep playing
                </button>
                <button
                  className="chunky chunky-orange"
                  onClick={() => {
                    const tankAfter = spendDiesel(progress);
                    burnDiesel();
                    setPaused(false);
                    doLeave(leaveIntent, tankAfter);
                  }}
                >
                  {leaveIntent === 'home' ? <HomeIcon size={18} /> : <RotateCcw size={18} />}{' '}
                  {leaveIntent === 'home' ? 'Leave' : 'Restart'} · −1 Sweet Corn
                </button>
              </div>
            </div>
          </div>
        )}

        {speedOfferOpen && (
          <SpeedUpModal
            coins={progress.coins}
            onWatchAd={() => void speedWithAd()}
            onBuyWithCoins={speedWithCoins}
            onClose={() => setSpeedOfferOpen(false)}
          />
        )}
        {dieselSheetView}
        {adView}

        {showdownResult && (() => {
          const { match, playerResult, outcome, forfeited } = showdownResult;
          const opponentMs = match.opponent.elapsedMs;
          const marginMs = Math.abs(playerResult.elapsedMs - opponentMs);
          const marginText = !playerResult.cleared
            ? forfeited
              ? 'A forfeit counts as a loss.'
              : 'A clear always beats a jam.'
            : outcome.won
              ? `You won by ${formatShowdownTime(marginMs)}`
              : `${match.opponent.handle} was ${formatShowdownTime(marginMs)} faster`;
          const settledNow = settleShowdown(progress);
          const ticketsLeft = settledNow.showdown.tickets;
          const canAffordCoinTicket = settledNow.coins >= SHOWDOWN_TICKET_COIN_COST;
          const litCount = outcome.won ? (outcome.completedFullLadder ? 5 : outcome.newStreak) : 0;
          const justWonStep = outcome.won ? outcome.milestoneStep : null;
          return (
            <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="showdown-result-title">
              {outcome.won && progress.settings.particles && (
                <div className="confetti" aria-hidden="true">
                  {Array.from({ length: outcome.completedFullLadder ? 32 : 18 }, (_, idx) => (
                    <i key={idx} style={{ '--i': idx } as CSSProperties} />
                  ))}
                </div>
              )}
              <div className={`showdown-result-card ${outcome.won ? 'is-win' : 'is-loss'}`}>
                <div className="showdown-result-head">
                  <span className="showdown-result-eyebrow">
                    {outcome.completedFullLadder
                      ? '🏵️ Blue Ribbon 5-Win Streak!'
                      : outcome.won
                        ? `⚔️ Showdown Win ${outcome.milestoneStep} of 5`
                        : forfeited
                          ? 'Duel Forfeited'
                          : 'Close Neighbor Duel'}
                  </span>
                  <h2 id="showdown-result-title">
                    {outcome.won ? 'Showdown Victory!' : 'Opponent Took This One'}
                  </h2>
                </div>

                <div className="showdown-score-duel">
                  <div className={`showdown-score-box ${outcome.won ? 'is-winner' : ''}`}>
                    <span className="showdown-score-who">{progress.leaderboardProfile?.handle ?? 'You'}</span>
                    <span className="showdown-score-pts">
                      {playerResult.cleared ? formatShowdownTime(playerResult.elapsedMs) : forfeited ? 'Forfeit' : 'Jammed'}
                    </span>
                    <span className="showdown-score-sub">
                      {playerResult.cleared
                        ? 'Cleared'
                        : `${playerResult.tilesCleared} / ${playerResult.totalTiles} tiles`}
                    </span>
                  </div>
                  <span className="showdown-score-vs">VS</span>
                  <div className={`showdown-score-box ${!outcome.won ? 'is-winner' : ''}`}>
                    <span className="showdown-score-who">{match.opponent.handle}</span>
                    <span className="showdown-score-pts">{formatShowdownTime(opponentMs)}</span>
                    <span className="showdown-score-sub">Cleared</span>
                  </div>
                </div>

                <div className="showdown-breakdown-strip" aria-label="Duel result">
                  <span>{marginText}</span>
                </div>

                <div className="showdown-result-ladder">
                  <div className="showdown-result-ladder-label">
                    {outcome.completedFullLadder
                      ? 'Full 5-Win Ladder Complete! Ready for a fresh streak!'
                      : outcome.won
                        ? `Win Streak: ${outcome.newStreak} / 5`
                        : outcome.prevStreak > 0
                          ? `Win Streak Reset (${outcome.prevStreak} → 0)`
                          : 'Win Streak: 0 / 5'}
                  </div>
                  <div className="showdown-result-pips">
                    {SHOWDOWN_STREAK_LADDER.map((tier) => {
                      const isLit = tier.step <= litCount;
                      const isJustWon = justWonStep === tier.step;
                      return (
                        <div
                          key={tier.step}
                          className={[
                            'showdown-result-pip',
                            isLit ? 'is-lit' : '',
                            isJustWon ? 'is-just-won' : '',
                          ]
                            .filter(Boolean)
                            .join(' ')}
                        >
                          {isLit ? '✓' : tier.isBlueRibbon ? '🏵️' : tier.step}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {outcome.won && (
                  <div className="showdown-result-rewards" aria-label="Rewards earned">
                    <span className="sd-reward-chip">🏆 +{outcome.trophiesGained} Trophies</span>
                    {outcome.coinsGained > 0 && (
                      <span className="sd-reward-chip is-coins">🪙 +{outcome.coinsGained} Coins</span>
                    )}
                    {outcome.boosterGranted && (
                      <span className="sd-reward-chip is-booster">
                        🧰 +1 {boosterById(outcome.boosterGranted).name}
                      </span>
                    )}
                    {outcome.popCansRaw > 0 && (
                      <span className="sd-reward-chip is-cans">
                        <PopCan size={13} /> +{outcome.popCansRaw} Pop Cans
                      </span>
                    )}
                    {outcome.honeyJarsGained > 0 && (
                      <span className="sd-reward-chip is-honey">
                        <DieselCan size={13} /> +{outcome.honeyJarsGained} Sweet Corn
                      </span>
                    )}
                  </div>
                )}

                <div className="showdown-result-actions">
                  {ticketsLeft > 0 ? (
                    <button
                      type="button"
                      className="chunky chunky-green"
                      disabled={showdownMatching}
                      onClick={() => void startShowdownDuel()}
                    >
                      {showdownMatching ? 'Matching Neighbor…' : `⚔️ Next Duel (1 Ticket · ${ticketsLeft} left)`}
                    </button>
                  ) : (
                    <div className="showdown-result-refills">
                      <button
                        type="button"
                        className="showdown-refill-btn is-ad"
                        disabled={showdownMatching}
                        onClick={() => {
                          void watchAdForShowdownTicket().then((ok) => {
                            if (ok) void startShowdownDuel();
                          });
                        }}
                      >
                        <span>Watch Ad</span>
                        <b>Next Duel (+1🎟️)</b>
                      </button>
                      <button
                        type="button"
                        className="showdown-refill-btn is-coins"
                        disabled={showdownMatching || !canAffordCoinTicket}
                        onClick={() => {
                          if (buyCoinShowdownTicket()) {
                            void startShowdownDuel();
                          }
                        }}
                      >
                        <span>🪙 {SHOWDOWN_TICKET_COIN_COST} Coins</span>
                        <b>Next Duel (+1🎟️)</b>
                      </button>
                    </div>
                  )}
                  <button type="button" className="chunky chunky-blue" onClick={backToShowdownTab}>
                    Back to Showdown
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {gameOver && !isShowdown && !usedRescue && failStep === 'rescue' && (
          <div
            className={`overlay overlay-rescue ${peekingBoard ? 'is-peeking' : ''}`}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="jam-title"
          >
            <div className="rescue-top">
              <span className="rescue-coins">
                <Coins size={16} /> <b>{progress.coins.toLocaleString()}</b>
              </span>
              {!isCustom && (
                <span className="rescue-coins rescue-diesel" aria-label={`${dieselNow.cans} Sweet Corn. Giving up uses 1.`}>
                  <DieselCan count={dieselNow.unlimited ? '∞' : dieselNow.cans} size={20} />
                  <b>{dieselNow.unlimited ? 'Unlimited' : dieselNow.full ? 'FULL' : `${dieselNow.cans}/${MAX_DIESEL}`}</b>
                </span>
              )}
            </div>
            <div className="feature-sheet rescue-sheet">
              <button className="sheet-close" onClick={() => setFailStep('failed')} aria-label="Decline rescue">
                <X size={18} />
              </button>
              <h2 id="jam-title" className="feature-head">
                Out of Slots
              </h2>
              <div className="rescue-diagram" aria-hidden="true">
                <span className="rescue-slot is-freed" />
                <span className="rescue-slot is-freed" />
                {game.slots.slice(0, 3).map((slot) => (
                  <span
                    key={slot.id}
                    className="rescue-slot is-filled"
                    style={{ background: level.palette[slot.colorId] }}
                  >
                    {slot.remainingCount}
                  </span>
                ))}
              </div>
              <p className="feature-text">Clear out 2 jammed slots back to the queue to keep harvesting!</p>
              <div className="sheet-actions">
                <button className="chunky chunky-green" onClick={reviveWithAd}>
                  <Tv size={18} /> Watch an ad to clear 2 slots
                </button>
                <button
                  className="chunky chunky-orange"
                  onClick={reviveWithCoins}
                  disabled={progress.coins < REVIVE_COIN_COST}
                >
                  <Coins size={18} /> Pay {REVIVE_COIN_COST} coins to clear 2 slots
                </button>
                {canPickUpRescue && (
                  <button className="chunky chunky-blue" onClick={rescueWithPickUp}>
                    Pitchfork 1 Block ({progress.boosters.pickUp})
                  </button>
                )}
                {canExtraSlotRescue && (
                  <button className="chunky chunky-blue" onClick={rescueWithExtraSlot}>
                    <Plus size={18} strokeWidth={3} /> Picnic Basket +1 Slot ({progress.boosters.extraSlot})
                  </button>
                )}
              </div>
            </div>
            <button
              type="button"
              className="peek-board-btn"
              onPointerDown={() => setPeekingBoard(true)}
              onPointerUp={() => setPeekingBoard(false)}
              onPointerCancel={() => setPeekingBoard(false)}
              onPointerLeave={() => setPeekingBoard(false)}
            >
              <Eye size={16} /> Hold to view board
            </button>
          </div>
        )}

        {gameOver && !isShowdown && failStep === 'failed' && lossAnalysis && (
          <div className="overlay overlay-failed" role="alertdialog" aria-modal="true" aria-labelledby="failed-title">
            <div className="failed-card">
              <div className="postcard-airmail" aria-hidden="true" />
              <h2 id="failed-title" className="failed-title">
                {lossAnalysis.header}
              </h2>
              <SadRaccoon />
              <div className="failed-progress-wrap">
                <p className="failed-progress">{lossAnalysis.progressText}</p>
                <div className="failed-progress-bar" aria-hidden="true">
                  <span style={{ width: `${lossAnalysis.pctCollected}%` }} />
                </div>
              </div>
              {lossAnalysis.closeCallText && (
                <p className="failed-close-call">{lossAnalysis.closeCallText}</p>
              )}
              <p className="failed-diagnosis">{lossAnalysis.diagnosis}</p>
              {!isCustom && (
                <p className={`failed-diesel ${dieselNow.cans === 0 && !dieselNow.unlimited ? 'is-empty' : ''}`}>
                  <DieselCan count={dieselNow.unlimited ? '∞' : dieselNow.cans} size={22} />
                  <span>
                    {dieselNow.unlimited
                      ? 'Unlimited Sweet Corn: none used'
                      : dieselNow.cans === 0
                        ? `Out of Sweet Corn · next ear in ${formatCountdown(dieselNow.nextMs)}`
                        : `Retrying or leaving uses 1 Sweet Corn · ${dieselNow.cans} left`}
                  </span>
                </p>
              )}
              <div className="failed-actions">
                <button
                  type="button"
                  className="chunky chunky-green failed-btn failed-btn-primary"
                  onClick={commitFailureAndRestart}
                >
                  <RotateCcw size={18} /> Try Again
                </button>
                {lossAnalysis.canOfferRescue && (
                  <button
                    type="button"
                    className="chunky chunky-orange failed-btn failed-btn-secondary"
                    onClick={() => {
                      sfx.tap(progress.settings);
                      setFailStep('rescue');
                    }}
                  >
                    <Sparkles size={18} /> Use Rescue
                  </button>
                )}
                <button
                  type="button"
                  className="chunky chunky-blue failed-btn failed-btn-tertiary"
                  onClick={commitFailureAndGoHome}
                >
                  <HomeIcon size={18} /> Return to Home
                </button>
              </div>
            </div>
          </div>
        )}

        {toastMsg && (
          <div className="toast" role="status">
            {toastMsg}
          </div>
        )}

        {queueEmpty && remaining > 0 && game.collectors.length === 0 && !gameOver && game.slots.length === 0 && (
          <div className="toast" role="status">
            No blocks left for these tiles — tap restart to try again.
          </div>
        )}

        {postLevelAdPrep && (
          <div className="overlay post-level-ad-prep" role="status" aria-live="polite">
            <div className="post-level-ad-prep-card">
              <span className="post-level-ad-prep-badge">LEVEL PASSED!</span>
              <p className="post-level-ad-prep-text">Up next: brief ad break…</p>
              <div className="post-level-ad-prep-bar" aria-hidden="true">
                <span />
              </div>
            </div>
          </div>
        )}

        {victoryReady && dismissedPostcard && !roadsideSnapshot && (
          <button className="postcard-reopen" onClick={() => setDismissedPostcard(false)}>
            <Sparkles size={15} /> {level.postcard ? 'View postcard' : 'Show victory'}
          </button>
        )}

        {victoryReady && !dismissedPostcard && !roadsideSnapshot && victorySnapshot && (
          <VictoryReveal
            level={level}
            mode={currentMode}
            chapter={chapter}
            nextChapter={nextChapter}
            upcomingLevel={upcomingLevelObj}
            progress={progress}
            snapshot={victorySnapshot}
            isCustom={isCustom}
            isDaily={isDaily}
            isFeatured={isFeatured}
            isNeighborWeekly={isNeighborWeekly}
            isSponsoredPuzzle={isSponsoredPuzzle}
            isArchiveReplay={isArchiveReplay}
            weekKey={weekKey}
            activeFeaturedItem={activeFeaturedItem}
            communityPhotos={communityPhotos}
            featured={featured}
            sponsorBundle={sponsorBundle}
            victoryWinCount={victoryWinCount}
            inviteCode={activeInviteCode(progress)}
            occluded={Boolean(roadsideSnapshot) || supporterPromptOpen || popCanHelpOpen}
            countyVisitPromptDismissed={countyVisitPromptDismissed}
            weeklyPromptDismissed={weeklyPromptDismissed}
            metaProgressSlot={
              victoryProgressBars.length > 0 ? (
                <VictoryMetaProgressBars bars={victoryProgressBars} />
              ) : undefined
            }
            wardrobe={effectiveWardrobe}
            victoryAnimMs={experimentConfig.victory_anim_ms}
            mysteryCluesEnabled={experimentConfig.mystery_clues_enabled}
            countyCompletedAtIso={(() => {
              const stamp = getCountyStamp(chapter.county);
              return stamp ? passportState.countyCompletedAt[stamp.id] ?? null : null;
            })()}
            onOpenLocalPerk={(county) => {
              setOpenOffersCountySignal({ county, nonce: Date.now() });
              goHome();
            }}
            onContinue={() => void startNext()}
            onGoHome={goHome}
            onDismissToBoard={() => setDismissedPostcard(true)}
            onReplayWeekly={() => launchWeeklyPuzzleNow()}
            onShareDailyResult={() => void shareDailyResult()}
            onFallbackShare={() => void shareCelebrationPostcard()}
            onOpenPopCanHelp={() => setPopCanHelpOpen(true)}
            onOpenCountyGallery={(county) => {
              setOpenCountyGallerySignal({ county, nonce: Date.now() });
              goHome();
            }}
            onOpenSubmitPhoto={(county, context) => {
              setOpenSubmitRequest({ county, context, nonce: Date.now() });
              goHome();
            }}
            onDismissCountyVisitPrompt={() => setCountyVisitPromptDismissed(true)}
            onDismissWeeklyPrompt={() => setWeeklyPromptDismissed(true)}
            onTap={() => sfx.tap(progress.settings)}
          />
        )}
        {roadsideSnapshot && (
          <div
            className="overlay overlay-roadside"
            role="dialog"
            aria-modal="true"
            aria-labelledby="roadside-snapshot-title"
          >
            <NeighborPostcardCard
              photo={roadsideSnapshot.match.photo}
              titleId="roadside-snapshot-title"
              eyebrow={
                roadsideSnapshot.match.matchScope === 'same_county'
                  ? `Spotted in ${roadsideSnapshot.match.photo.county}`
                  : roadsideSnapshot.match.matchScope === 'neighboring_county'
                    ? `Nearby County · ${roadsideSnapshot.match.photo.county}`
                    : `Statewide Discovery · ${roadsideSnapshot.match.photo.county}`
              }
              stampSublabel="ROADSIDE"
              className="roadside-snapshot-card"
              badge={highestBadgeForPublicAuthor(
                roadsideSnapshot.match.photo.authorKey,
                roadsideSnapshot.match.photo.credit,
                communityPhotos,
                featured,
              )}
              thanksTargetKind={
                roadsideSnapshot.match.photo.id.startsWith('featured-') && !roadsideSnapshot.match.photo.submissionId
                  ? 'featured_puzzle'
                  : 'community_photo'
              }
              thanksTargetKey={
                roadsideSnapshot.match.photo.submissionId
                  ? roadsideSnapshot.match.photo.submissionId
                  : roadsideSnapshot.match.photo.id.startsWith('featured-')
                    ? roadsideSnapshot.match.photo.id.replace(/^featured-/, '')
                    : roadsideSnapshot.match.photo.id
              }
              thanksLocalKey={
                roadsideSnapshot.match.photo.submissionId
                  ? `sub:${roadsideSnapshot.match.photo.submissionId}`
                  : `photo:${roadsideSnapshot.match.photo.id}`
              }
              inviteCode={progress.leaderboardProfile?.handle || progress.inviteCode}
              shareSurface="roadside"
              onTap={() => sfx.tap(progress.settings)}
            >
              <button className="chunky chunky-green roadside-continue-btn" onClick={continueFromRoadside}>
                Continue to Level {roadsideSnapshot.nextLevelId} <ArrowRight size={18} />
              </button>
              <div className="roadside-secondary-actions">
                <button className="link-button link-light" onClick={goHome}>
                  <HomeIcon size={15} /> Back to the farm
                </button>
              </div>
            </NeighborPostcardCard>
          </div>
        )}
        {supporterPromptOpen && !progress.hasSupporterPass && (
          <div
            className="overlay overlay-supporter-prompt"
            role="dialog"
            aria-modal="true"
            aria-label="Skip ads and support Iowa clean water"
          >
            <div className="supporter-prompt-sheet">
              <button
                type="button"
                className="sheet-close"
                onClick={() => setSupporterPromptOpen(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
              <p className="supporter-prompt-kicker">Skip the ads &amp; support Iowa clean water</p>
              <CleanWaterPassCard
                hasSupporterPass={progress.hasSupporterPass}
                surface="post_interstitial"
                onActivated={() => {
                  applySupporterPassStatus(true);
                  setSupporterPromptOpen(false);
                }}
              />
              <button
                type="button"
                className="link-button supporter-prompt-dismiss"
                onClick={() => setSupporterPromptOpen(false)}
              >
                Keep playing with free ads
              </button>
            </div>
          </div>
        )}
        {popCanHelpOpen && (
          <OfficialRulesModal
            currentPopCans={progress.popCans}
            initialTab="guide"
            onClose={() => setPopCanHelpOpen(false)}
          />
        )}
      </main>
    </div>
  );
}

export default App;
