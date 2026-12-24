import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type CSSProperties } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import {
  ArrowRight,
  Award,
  Camera,
  Coins,
  Eye,
  FastForward,
  Flame,
  Gift,
  Home as HomeIcon,
  Lock,
  MapPin,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Share2,
  Sparkles,
  Star,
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
  createGame,
  gameReducer,
  isBlockKeyLocked,
  isComplete,
  isJam,
  LEVELS,
  MAX_SLOTS,
  remainingKeys,
  remainingPollen,
  REVIVE_COIN_COST,
  scoreLevelClear,
  supplyBundleSize,
  totalRemainingTiles,
  type Level,
  type ScoreBreakdown,
} from './game';
import { Cube, cubeVars, GameBoard, HitchLinks, SlotTornadoLayer } from './BoardRenderer';
import { NeighborPostcardCard, PixelPostcard, PostcardPhoto, PostmarkStamp, photoUrl } from './Postcard';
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
  normalizeCommunityCountyKey,
  photosForCounty,
  pickRoadsideSnapshot,
  type CommunityPhoto,
  type RoadsideSnapshotMatch,
} from './communityPhotos';
import {
  canShowCommunityPrompt,
  dismissCommunityPrompt,
  markCountyVisited,
} from './communityPrompts';
import { highestBadgeForPublicAuthor } from './contributorBadges';
import { neighborDisplayName } from './neighborThanks';
import { deleteRemotePlayerData, leaderboardService, type PrizeAward } from './leaderboard';
import {
  initAnalytics,
  resetAnalyticsIdentity,
  trackAppOpened,
  trackCommunityCountyGalleryOpened,
  trackCommunityPhotoPromptTapped,
  trackCommunityPostcardViewed,
  trackDailyPuzzleCompleted,
  trackDailyRewardClaimed,
  trackEvent,
  trackLevelCompleted,
  trackLevelFailed,
  trackLevelStarted,
  trackShowdownCompleted,
  trackShowdownStarted,
  type TrackedLevelMode,
} from './analytics';
import { checkSupporterPass, initBilling, onSupporterPassChange } from './billing';
import { PopCan, PopCanRewardPill } from './PopCan';
import { OfficialRulesModal, type RanksSubTab } from './RanksTab';
import { buildReplayProof } from './replayProof';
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
  countiesCompleted,
  COUNTY_BONUS_COINS,
  COUNTY_BONUS_DIESEL,
  currentLevelId,
  currentWeekKey,
  DAILY_BONUS_COINS,
  defaultProgress,
  isWeeklyDone,
  levelStars,
  loadProgress,
  nextLevelId,
  photoSubmissionReward,
  POSTCARD_LEVELS,
  postcardsCollected,
  previewCampaignWinXp,
  previewDailyWinXp,
  previewNeighborWinXp,
  reconcilePhotoSubmissionXp,
  recordDailyWin,
  recordNeighborPostcard,
  REFERRAL_REWARD_COINS,
  addDiesel,
  canStartWithDiesel,
  DIESEL_TANK_COST,
  formatCountdown,
  FREE_SPEED_MS,
  hasUnlimitedDiesel,
  MAX_DIESEL,
  rollCleanBoosterDrop,
  settleDiesel,
  SPEED_AD_TOPUP_MS,
  SPEED_COIN_COST,
  SPEED_COIN_TOPUP_MS,
  spendDiesel,
  recordPhotoSubmission,
  recordWin,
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
  type XpGrantSummary,
} from './progress';
import { sfx } from './sfx';
import {
  isNativeMobile,
  preloadInterstitial,
  registerAdPresenter,
  registerInterstitialPresenter,
  shouldShowPostLevelInterstitial,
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
  INTERSTITIAL_PREP_DELAY_MS,
  STORAGE_PREFIX,
} from './brand';
import { consumeUrlInviteCode, syncNeighborReferrals } from './referrals';
import {
  buildDailyResultShareText,
  buildLandmarkShareText,
  shareContent,
  shareLinkWithInvite,
  sharePostcardImageOrText,
} from './share';
import { SponsorLockup, useLiveSponsors } from './SponsorLockup';
import {
  resolveCountyPostageSponsor,
  resolvePrizePresenter,
  resolveSponsoredPuzzleFlight,
  shouldShowVictorySponsor,
  type SponsorshipFlight,
} from './sponsors';

// Dev Tools (level picker, overlays) only exist in `npm run dev`; release builds play strictly in order.
const DEV_TOOLS = import.meta.env.DEV;

function RaccoonIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ flex: '0 0 auto' }}>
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
      <path d="M10.4 16.8 Q12 18.2 13.6 16.8" fill="none" stroke="#2c221b" strokeWidth="1.1" strokeLinecap="round" />
    </svg>
  );
}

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

interface WinSummary {
  breakdown: ScoreBreakdown;
  /** Active foreground wall-clock clear time (ms) for this run. */
  elapsedMs?: number;
  /** Previous best clear time (seconds) for this level before this clear, if any. */
  prevBestSeconds?: number;
  /** Updated best clear time (seconds) for this level after this clear. */
  bestTimeSeconds?: number;
  /** True when this clear established or beat the player's personal best on this level. */
  isNewBestTime?: boolean;
  /** True on the first clear that finishes every level in a county chapter. */
  countyJustCompleted?: boolean;
  /** Free booster found on a clean 3-star first-time clear. */
  bonusBooster?: BoosterId | null;
  /** Pop Cans (XP) earned on this clear (itemized lines + Prize Board daily cap state). */
  xpSummary?: XpGrantSummary;
  /** Active foreground clear time (ms) when Daily Puzzle was beaten 3★ clean (0 boosters, 0 rescues). */
  dailyCleanMs?: number;
  /** Best clean 3★ Daily Puzzle clear time (ms) recorded for today in Central Time. */
  dailyBestCleanMs?: number;
  /** True when this clear set a new personal best clean Daily time for today. */
  dailyImprovedBest?: boolean;
  /** True when today's Daily Puzzle had already been completed earlier today (0 extra Pop Cans). */
  dailyWasReplay?: boolean;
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
  elapsedMsRef,
  tickStartRef,
  isDaily,
  isShowdown = false,
  isCleanRun,
  bestCleanMs,
}: {
  attempt: number;
  clockStarted: boolean;
  running: boolean;
  pausedByOverlay: boolean;
  elapsedMsRef: { current: number };
  tickStartRef: { current: number | null };
  isDaily: boolean;
  isShowdown?: boolean;
  isCleanRun: boolean;
  bestCleanMs?: number;
}) {
  const [displayMs, setDisplayMs] = useState(0);

  useEffect(() => {
    setDisplayMs(0);
  }, [attempt]);

  useEffect(() => {
    if (!clockStarted) {
      setDisplayMs(0);
      return undefined;
    }
    const readCurrentMs = () => {
      const liveDelta =
        running && !document.hidden && tickStartRef.current !== null
          ? Math.min(2000, Math.max(0, performance.now() - tickStartRef.current))
          : 0;
      return elapsedMsRef.current + liveDelta;
    };
    setDisplayMs(readCurrentMs());
    if (!running) return undefined;
    const timer = window.setInterval(() => {
      setDisplayMs(readCurrentMs());
    }, isDaily ? 100 : 250);
    return () => window.clearInterval(timer);
  }, [clockStarted, running, isDaily, attempt, elapsedMsRef, tickStartRef]);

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

// `paid` is false for free replays: stars show cleanly without implying extra coins.
function ClearStars({
  summary,
  light = false,
  paid = true,
  hideTimePill = false,
  fallbackBestSec,
}: {
  summary: WinSummary;
  light?: boolean;
  paid?: boolean;
  hideTimePill?: boolean;
  fallbackBestSec?: number;
}) {
  const { breakdown, bonusBooster } = summary;
  const clean = breakdown.stars === 3;
  const clearSec =
    summary.elapsedMs !== undefined
      ? Math.max(1, Math.round(summary.elapsedMs / 1000))
      : breakdown.clearSeconds;
  const bestSec = summary.bestTimeSeconds ?? fallbackBestSec;
  const isNewBest = summary.isNewBestTime ?? (bestSec !== undefined ? clearSec <= bestSec : true);
  const shavedSec =
    summary.prevBestSeconds !== undefined && summary.prevBestSeconds > clearSec
      ? summary.prevBestSeconds - clearSec
      : 0;

  return (
    <div className={`clear-stats ${light ? 'clear-stats-light' : ''}`} aria-label={`${breakdown.stars} of 3 stars`}>
      <span className="star-row" role="img" aria-label={`${breakdown.stars} stars`}>
        {[1, 2, 3].map((n) => (
          <Star
            key={n}
            size={24}
            className={`clear-star ${n <= breakdown.stars ? 'is-earned' : 'is-empty'}`}
            fill={n <= breakdown.stars ? 'currentColor' : 'none'}
            strokeWidth={2.4}
          />
        ))}
      </span>
      <span className={`stat-pill ${clean ? 'stat-ribbon-gold' : ''}`}>
        <Sparkles size={13} />
        {clean ? <b>Clean Harvest{paid ? ' · +8 bonus' : ''}</b> : <span>Booster used · 2★</span>}
      </span>
      {!hideTimePill && (
        <span className="stat-pill stat-time-pill">
          <Timer size={13} />
          <b>Time {formatStopwatchMs(clearSec * 1000, false)}</b>
          {isNewBest ? (
            <em className="best-tag">{shavedSec > 0 ? `New Best! −${shavedSec}s` : 'New Best!'}</em>
          ) : bestSec !== undefined ? (
            <small>· Best {formatStopwatchMs(bestSec * 1000, false)}</small>
          ) : null}
        </span>
      )}
      {bonusBooster && (
        <span className="stat-pill stat-booster-drop">
          <Gift size={13} />
          <b>+1 {boosterById(bonusBooster).name}!</b>
        </span>
      )}
    </div>
  );
}

function RollingNumber({ value, delayMs = 220 }: { value: number; delayMs?: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (value <= 0) {
      setShown(0);
      return undefined;
    }
    setShown(0);
    const duration = sfx.coinCascadeDurationMs(value);
    let raf = 0;
    const timer = window.setTimeout(() => {
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        setShown(Math.round(value * eased));
        if (t < 1) {
          raf = window.requestAnimationFrame(tick);
        } else {
          setShown(value);
        }
      };
      raf = window.requestAnimationFrame(tick);
    }, delayMs);
    return () => {
      window.clearTimeout(timer);
      window.cancelAnimationFrame(raf);
    };
  }, [value, delayMs]);
  return <>{shown}</>;
}

/* ---------- app ---------- */

function App() {
  const [progress, setProgress] = useState<Progress>(loadProgress);
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const lastHomeCoinsRef = useRef(progress.coins);
  const [screen, setScreen] = useState<'home' | 'game'>('home');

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
  const [reward, setReward] = useState(0);
  const [winSummary, setWinSummary] = useState<WinSummary | null>(null);
  const [homeHarvest, setHomeHarvest] = useState<HomeHarvestDrop | null>(null);
  const pendingHarvestRef = useRef<HomeHarvestDrop | null>(null);

  useEffect(() => {
    if (screen === 'game' && homeHarvest !== null) {
      setHomeHarvest(null);
    }
  }, [screen, homeHarvest]);
  const rewardedAttempt = useRef(-1);
  // Diesel (lives): the attempt that already burned a can, so it's never charged twice.
  const dieselChargedAttempt = useRef(-1);
  const [dieselSheet, setDieselSheet] = useState<'info' | 'out' | null>(null);
  const [leaveIntent, setLeaveIntent] = useState<'restart' | 'home' | null>(null);
  const [game, dispatch] = useReducer(gameReducer, undefined, () => createGame(currentLevelId(loadProgress())));
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [speedOfferOpen, setSpeedOfferOpen] = useState(false);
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
  const [toolsOpen, setToolsOpen] = useState(false);
  const [dismissedPostcard, setDismissedPostcard] = useState(false);
  // Boosters: an armed booster waits for the player to tap a box; the offer sheet sells more.
  const [armed, setArmed] = useState<BoosterId | null>(null);
  const [boosterOffer, setBoosterOffer] = useState<BoosterId | null>(null);
  const [usedBooster, setUsedBooster] = useState(false);
  const [usedRescue, setUsedRescue] = useState(false);
  const [failStep, setFailStep] = useState<'rescue' | 'failed'>('rescue');
  const [peekingBoard, setPeekingBoard] = useState(false);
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
  const [isArchiveReplay, setIsArchiveReplay] = useState(false);
  const [countyVisitPromptDismissed, setCountyVisitPromptDismissed] = useState(false);
  const [weeklyPromptDismissed, setWeeklyPromptDismissed] = useState(false);
  const showdownSettledAttemptRef = useRef(-1);
  const activeElapsedMsRef = useRef(0);
  const activeClockTickRef = useRef<number | null>(null);
  const failedTrackedAttemptRef = useRef(-1);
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
  // A featured puzzle from an earlier week, replayed from the Neighbors' Postcards album (free, no coins).
  const activeWeekFeaturedKey = featuredToday ? featuredKey(featuredToday.day) : featuredKey(weekKey);
  const isAlbum = isFeatured && game.customLevel?.key !== activeWeekFeaturedKey;
  const isDaily = isCustom && !isAlbum && !isShowdown;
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
      ? `Weekly Neighbor Spotlight · ${activeFeaturedItem.county.replace(/\s+County$/i, '')} County, IA · Photo by ${activeFeaturedItem.credit}`
      : null;
  const remaining = totalRemainingTiles(game.board);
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
  const tierClass = level.difficulty.tier.toLowerCase().replace(' ', '-');
  const [introLevel, setIntroLevel] = useState<number | null>(null);
  const [countyIntroLevel, setCountyIntroLevel] = useState<number | null>(null);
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
  // Each booster unlocks once with a "Booster Unlock" pop-up and comes with two free uses (spec §3.6).
  const boosterIntro: BoosterDef | null =
    screen === 'game' && !isCustom
      ? BOOSTERS.find((booster) => level.id >= booster.unlockLevel && !progress.seenFeatures.includes(`booster-${booster.id}`)) ?? null
      : null;
  const activeFeatureIntro = isShowdown
    ? null
    : boosterIntro
      ? null
      : showHiddenBoxIntro
        ? 'hidden-box'
        : showLockedIntro
          ? 'locked-crate'
          : showHitchedIntro
            ? 'hitched-box'
            : showHiddenTileIntro
              ? 'hidden-tile'
              : null;
  const frozen =
    paused ||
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

  // Active foreground wall-clock timer (ms): starts on first player move and pauses whenever backgrounded or any modal/sheet is open.
  useEffect(() => {
    const running =
      screen === 'game' &&
      game.clockStarted &&
      !frozen &&
      !complete &&
      !gameOver;
    if (!running) {
      activeClockTickRef.current = null;
      return undefined;
    }
    let last = performance.now();
    activeClockTickRef.current = last;
    const flushDelta = () => {
      const now = performance.now();
      if (!document.hidden && activeClockTickRef.current !== null) {
        const delta = Math.min(2000, Math.max(0, now - last));
        activeElapsedMsRef.current += delta;
      }
      last = now;
      activeClockTickRef.current = document.hidden ? null : now;
    };
    const timer = window.setInterval(flushDelta, 100);
    const onVis = () => flushDelta();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      flushDelta();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
      activeClockTickRef.current = null;
    };
  }, [screen, game.clockStarted, frozen, complete, gameOver]);

  useEffect(() => {
    if (frozen || gameOver || screen !== 'game') return undefined;
    // Fallback deterministic stepping only while the browser tab is hidden and requestAnimationFrame pauses.
    // Run at 1x while hidden so backgrounded tabs never burn paid/ad-earned 2x timer minutes.
    const timer = window.setInterval(() => {
      if (document.hidden) dispatch({ type: 'STEP', steps: 7 });
    }, 140);
    return () => window.clearInterval(timer);
  }, [frozen, gameOver, screen]);

  // Drain 2x Speed Boost time only while actively playing an unpaused level in the foreground.
  useEffect(() => {
    if (screen !== 'game' || speed !== 2 || frozen || complete || gameOver) return undefined;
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
      setProgress((current) => {
        if (current.speedBoostMs <= 0) return current;
        const nextMs = Math.max(0, current.speedBoostMs - delta);
        const next = { ...current, speedBoostMs: nextMs };
        if (nextMs === 0 || Math.floor(nextMs / 1000) !== Math.floor(current.speedBoostMs / 1000)) {
          saveProgress(next);
        }
        return next;
      });
    }, 200);
    return () => {
      const elapsed = document.hidden ? 0 : Math.min(1500, Math.max(0, performance.now() - last));
      window.clearInterval(timer);
      if (elapsed > 0) {
        setProgress((current) => {
          if (current.speedBoostMs <= 0) return current;
          const next = { ...current, speedBoostMs: Math.max(0, current.speedBoostMs - elapsed) };
          saveProgress(next);
          return next;
        });
      }
    };
  }, [screen, speed, frozen, complete, gameOver]);

  // Automatically drop back to 1x as soon as the 2x timer runs out.
  useEffect(() => {
    if (speed === 2 && progress.speedBoostMs <= 0) {
      setSpeed(1);
      flashToast('2x Speed time is up — tap 2x for more!');
    }
  }, [speed, progress.speedBoostMs]);

  const applySupporterPassStatus = (active: boolean) => {
    let changed = false;
    let latest: Progress | null = null;
    setProgress((current) => {
      if (current.hasSupporterPass === active) return current;
      changed = true;
      const next = { ...current, hasSupporterPass: active };
      latest = next;
      saveProgress(next);
      return next;
    });
    if (active) {
      setSupporterPromptOpen(false);
    }
    if (changed && latest) {
      void leaderboardService().syncSupporterPass?.(active, latest);
    }
  };

  useEffect(() => {
    initAnalytics();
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
    return () => {
      unsubscribeBilling();
      registerAdPresenter(null);
      registerInterstitialPresenter(null);
    };
  }, []);

  activeAttemptRef.current = screen === 'game' ? attempt : -1;
  const victoryReady = complete && !isShowdown && clearedAdHandledAttempt === attempt;
  const startedAttemptRef = useRef(-1);
  const currentMode: TrackedLevelMode = isShowdown
    ? 'showdown'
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
    trackLevelStarted({
      level_key: level.key,
      mode: currentMode,
      difficulty: level.difficulty.tier,
    });
  }, [screen, attempt, level.key, level.difficulty.tier, currentMode]);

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
    if (isShowdown || !isCustom || !freshStart || level.difficulty.tier === 'Easy') return undefined;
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

  const restart = (
    levelId = game.levelId,
    customLevel?: Level,
    showdownMatch: ActiveShowdownMatch | null = null,
    opts?: { archiveReplay?: boolean },
  ) => {
    setHomeHarvest(null);
    pendingHarvestRef.current = null;
    setActiveShowdown(showdownMatch);
    setShowdownResult(null);
    setIsArchiveReplay(Boolean(opts?.archiveReplay));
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
    activeElapsedMsRef.current = 0;
    activeClockTickRef.current = null;
    setFailStep('rescue');
    setPeekingBoard(false);
    setToastMsg(null);
    setWinSummary(null);
    setDismissedPostcard(false);
    setPaused(false);
    setSpeed((current) => (!showdownMatch && current === 2 && progress.speedBoostMs > 0 ? 2 : 1));
    setAttempt((value) => value + 1);
    dispatch({ type: 'RESTART', levelId, customLevel });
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
  const nextChapter = upcomingLevel !== null ? chapterOf(upcomingLevel) : null;
  const chapter = CHAPTERS[level.chapter];
  const chapterStep = level.chapterStep;
  const chapterDone = chapterStep === chapter.levelIds.length;
  const enteringNewCounty = Boolean(!isCustom && nextChapter && nextChapter.index !== chapter.index);
  const upcomingIsPostcard = upcomingLevel !== null && LEVELS.some((item) => item.id === upcomingLevel && item.postcard);
  const completedCounties = countiesCompleted(progress);
  const collectedPostcards = postcardsCollected(progress);

  const updateProgress = (updater: (current: Progress) => Progress) => {
    setProgress((current) => {
      const updated = updater(current);
      progressRef.current = updated;
      saveProgress(updated);
      return updated;
    });
  };

  const settleActiveShowdown = (forfeited = false) => {
    if (!activeShowdown || showdownSettledAttemptRef.current === attempt) return;
    showdownSettledAttemptRef.current = attempt;
    if (activeClockTickRef.current !== null && !document.hidden) {
      activeElapsedMsRef.current += Math.min(2000, Math.max(0, performance.now() - activeClockTickRef.current));
      activeClockTickRef.current = null;
    }
    const devFinished = Boolean(game.devFinished);
    const rawWallMs = Math.max(600, Math.round(activeElapsedMsRef.current || game.elapsedSeconds * 1000));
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
    let settledProgress: Progress = progressRef.current;
    let outcome: ShowdownOutcomeSummary | null = null;
    updateProgress((current) => {
      const res = recordShowdownOutcome(current, {
        won,
        boardSeed: activeShowdown.board.boardSeed,
        duelRef: activeShowdown.duelId,
        proof,
        devFinished,
      });
      settledProgress = res.progress;
      outcome = res.summary;
      return res.progress;
    });
    const finalOutcome =
      outcome ??
      recordShowdownOutcome(progressRef.current, {
        won,
        boardSeed: activeShowdown.board.boardSeed,
        duelRef: activeShowdown.duelId,
        proof,
        devFinished: true,
      }).summary;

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

  // Each win pays coins once per attempt, records 3★/2★ stars, adds the postcard, and unlocks the next level.
  useEffect(() => {
    if (!complete || isShowdown || screen !== 'game' || rewardedAttempt.current === attempt) return;
    rewardedAttempt.current = attempt;
    if (activeClockTickRef.current !== null && !document.hidden) {
      activeElapsedMsRef.current += Math.min(2000, Math.max(0, performance.now() - activeClockTickRef.current));
      activeClockTickRef.current = null;
    }
    const activeWallMs = Math.max(100, Math.round(activeElapsedMsRef.current || game.elapsedSeconds * 1000));
    const breakdown = scoreLevelClear(level, activeWallMs / 1000, usedBooster || usedRescue);
    const proof = buildReplayProof(game);
    const devFinished = Boolean(game.devFinished);
    if (!devFinished) {
      trackLevelCompleted({
        level_key: level.key,
        mode: currentMode,
        stars: breakdown.stars,
        used_booster: usedBooster || usedRescue,
        elapsed_ms: activeWallMs,
      });
    }
    sessionWinsRef.current += 1;
    setVictoryWinCount(sessionWinsRef.current);
    const dueForInterstitial = shouldShowPostLevelInterstitial({
      levelId: game.levelId,
      isCustom,
      hasSupporterPass: progress.hasSupporterPass,
      levelsSinceInterstitial: progress.levelsSinceInterstitial,
    });
    const coinsBefore = progress.coins;
    const popCansBefore = progress.popCans;
    const postcardsBefore = postcardsCollected(progress);
    const dieselBefore = dieselStatus(progress, Date.now()).cans;
    const wasClearedBefore = progress.cleared.includes(game.levelId);
    let earnedPopCansForAudio = 0;
    let hasMilestoneForAudio = Boolean(level.postcard);
    let earnedBonusBooster: BoosterId | null = null;
    let countyCompletedNow = false;
    let settledAfterWin: Progress = progress;
    const prevRankIdx = rankForPopCans(progress.popCans).index;

    if (isAlbum) {
      const day = level.key.replace(/^featured-/, '');
      // Archive "Replay for Fun" never affects active week streak or Prize Board Pop Cans.
      const xpSummary = devFinished || isArchiveReplay ? undefined : previewNeighborWinXp(progress, day);
      earnedPopCansForAudio = xpSummary?.rawTotal ?? 0;
      if (rankForPopCans(progress.popCans + earnedPopCansForAudio).index > prevRankIdx) {
        hasMilestoneForAudio = true;
      }
      const prevBestSeconds = progress.bestTimes[level.key];
      const isNewBestTime = !devFinished && (prevBestSeconds === undefined || breakdown.clearSeconds < prevBestSeconds);
      const bestTimeSeconds = devFinished
        ? prevBestSeconds
        : prevBestSeconds === undefined
          ? breakdown.clearSeconds
          : Math.min(prevBestSeconds, breakdown.clearSeconds);
      setReward(0);
      setWinSummary({
        breakdown,
        elapsedMs: activeWallMs,
        prevBestSeconds,
        bestTimeSeconds,
        isNewBestTime,
        xpSummary,
      });
      updateProgress((current) => {
        const next = recordNeighborPostcard(current, day, breakdown.clearSeconds, breakdown.totalPoints, {
          stars: breakdown.stars,
          usedBooster: usedBooster || usedRescue,
          proof,
          devFinished,
          awardXp: !isArchiveReplay,
        });
        const finalNext = dueForInterstitial ? next : advanceInterstitialCadence(next, false);
        settledAfterWin = finalNext;
        return finalNext;
      });
    } else if (isDaily) {
      const activeWeek = currentWeekKey();
      const alreadyDoneThisWeek = isWeeklyDone(progress, activeWeek);
      const dailyCoins = alreadyDoneThisWeek ? 0 : DAILY_BONUS_COINS;
      const xpSummary = devFinished ? undefined : previewDailyWinXp(progress, activeWeek);
      earnedPopCansForAudio = xpSummary?.rawTotal ?? 0;
      if (rankForPopCans(progress.popCans + earnedPopCansForAudio).index > prevRankIdx) {
        hasMilestoneForAudio = true;
      }
      const boardTileCount = level.board.reduce(
        (sum, row) => sum + row.filter((colorId) => colorId !== 0).length,
        0,
      );
      const cleanDailyRun = breakdown.stars === 3 && !usedBooster && !usedRescue && !devFinished;
      const prevBestCleanMs = progress.bestCleanDailyMs[activeWeek];
      const nextBestCleanMs = cleanDailyRun
        ? prevBestCleanMs === undefined
          ? activeWallMs
          : Math.min(prevBestCleanMs, activeWallMs)
        : prevBestCleanMs;
      const improvedBest =
        cleanDailyRun && (prevBestCleanMs === undefined || activeWallMs < prevBestCleanMs);
      setReward(dailyCoins);
      setWinSummary({
        breakdown,
        elapsedMs: activeWallMs,
        xpSummary,
        dailyCleanMs: cleanDailyRun ? activeWallMs : undefined,
        dailyBestCleanMs: nextBestCleanMs,
        dailyImprovedBest: improvedBest,
        dailyWasReplay: alreadyDoneThisWeek,
      });
      let resultingStreak = progress.dailyStreak;
      updateProgress((current) => {
        const next = recordDailyWin(current, activeWeek, dailyCoins, breakdown.clearSeconds, breakdown.totalPoints, isFeatured, {
          stars: breakdown.stars,
          usedBooster,
          usedRescue,
          elapsedMs: activeWallMs,
          tileCount: boardTileCount,
          proof,
          devFinished,
        });
        resultingStreak = next.dailyStreak;
        const finalNext = dueForInterstitial ? next : advanceInterstitialCadence(next, false);
        settledAfterWin = finalNext;
        return finalNext;
      });
      if (!devFinished) {
        const finalStreak = alreadyDoneThisWeek ? progress.dailyStreak : Math.max(1, resultingStreak);
        if (!alreadyDoneThisWeek && (finalStreak === 3 || finalStreak === 7 || finalStreak === 14 || finalStreak % 10 === 0)) {
          hasMilestoneForAudio = true;
        }
        trackDailyPuzzleCompleted({
          date_ct: activeWeek,
          stars: breakdown.stars,
          streak: finalStreak,
          elapsed_ms: activeWallMs,
          is_replay: alreadyDoneThisWeek,
        });
      }
    } else {
      const alreadyCleared = progress.cleared.includes(game.levelId);
      const prevStars = levelStars(progress, level);
      // First clear pays full formula; replaying a 2★ clear cleanly pays the +8 clean-harvest bonus.
      const earnedCoins = !alreadyCleared ? breakdown.totalCoins : prevStars === 2 && breakdown.stars === 3 ? 8 : 0;
      const countyJustCompleted = willCompleteChapter(progress, game.levelId);
      const bonusBooster = rollCleanBoosterDrop(progress, game.levelId, usedBooster || usedRescue);
      countyCompletedNow = countyJustCompleted;
      earnedBonusBooster = bonusBooster ?? null;
      const xpSummary = devFinished
        ? undefined
        : previewCampaignWinXp(progress, level, breakdown.stars, usedBooster || usedRescue);
      earnedPopCansForAudio = xpSummary?.rawTotal ?? 0;
      if (countyJustCompleted || rankForPopCans(progress.popCans + earnedPopCansForAudio).index > prevRankIdx) {
        hasMilestoneForAudio = true;
      }
      const prevBestSeconds = progress.bestTimes[level.key];
      const isNewBestTime = !devFinished && (prevBestSeconds === undefined || breakdown.clearSeconds < prevBestSeconds);
      const bestTimeSeconds = devFinished
        ? prevBestSeconds
        : prevBestSeconds === undefined
          ? breakdown.clearSeconds
          : Math.min(prevBestSeconds, breakdown.clearSeconds);
      setReward(earnedCoins);
      setWinSummary({
        breakdown,
        elapsedMs: activeWallMs,
        prevBestSeconds,
        bestTimeSeconds,
        isNewBestTime,
        countyJustCompleted,
        bonusBooster,
        xpSummary,
      });
      let unlockedReferralNow = false;
      let latestAfterWin: Progress | null = null;
      updateProgress((current) => {
        const next = recordWin(
          current,
          game.levelId,
          earnedCoins,
          breakdown.clearSeconds,
          breakdown.totalPoints,
          breakdown.stars,
          bonusBooster,
          { usedBooster: usedBooster || usedRescue, proof, devFinished },
        );
        if (!current.referredRewardClaimed && next.referredRewardClaimed) {
          unlockedReferralNow = true;
        }
        const finalNext = dueForInterstitial ? next : advanceInterstitialCadence(next, false);
        latestAfterWin = finalNext;
        settledAfterWin = finalNext;
        return finalNext;
      });
      if (unlockedReferralNow) {
        flashToast(`Neighbor Invite Unlocked! +${REFERRAL_REWARD_COINS} Coins`);
        if (latestAfterWin) {
          void syncNeighborReferrals(latestAfterWin).catch(() => undefined);
        }
      }
    }

    const currentAttempt = attempt;
    const showVictoryCard = () => {
      if (activeAttemptRef.current !== currentAttempt) return;
      setClearedAdHandledAttempt(currentAttempt);
      setPostLevelAdPrep(false);
      setPaused(false);
      setRoadsideSnapshot(null);
      const latest = progressRef.current.coins >= settledAfterWin.coins ? progressRef.current : settledAfterWin;
      const unlockedPostcardLevel = !isCustom && level.postcard && !wasClearedBefore ? level : null;
      const levelTitle = isDaily
        ? 'Weekly Puzzle Clear!'
        : isAlbum
          ? 'Snapshot Clear!'
          : countyCompletedNow
            ? `${chapter.county.replace(/ County$/, '')} County Clear!`
            : unlockedPostcardLevel
              ? 'Postcard Unlocked!'
              : `Level ${level.id} Clear!`;
      // Show the victory / postcard card first; the coin and Pop Can fly-in plays when the player heads home.
      pendingHarvestRef.current = {
        id: currentAttempt + 1,
        levelTitle,
        stars: breakdown.stars === 2 ? 2 : 3,
        coinsBefore,
        coinsEarned: Math.max(0, latest.coins - coinsBefore),
        popCansBefore,
        popCansEarned: Math.max(0, latest.popCans - popCansBefore),
        postcardsBefore,
        postcardsEarned: Math.max(0, postcardsCollected(latest) - postcardsBefore),
        dieselBefore,
        dieselEarned: Math.max(0, dieselStatus(latest, Date.now()).cans - dieselBefore),
        bonusBooster: earnedBonusBooster,
        unlockedPostcardLevel,
        milestone: hasMilestoneForAudio,
      };
      setDismissedPostcard(false);
      if (level.postcard) sfx.celebrate(progress.settings);
    };

    sfx.playVictoryFanfare(progress.settings);
    if (!dueForInterstitial) {
      showVictoryCard();
      return;
    }

    const supporterPass = progress.hasSupporterPass;
    setPostLevelAdPrep(true);
    void (async () => {
      await new Promise<void>((resolve) => {
        window.setTimeout(resolve, INTERSTITIAL_PREP_DELAY_MS);
      });
      if (activeAttemptRef.current !== currentAttempt) return;
      let adOutcome: InterstitialResult;
      try {
        adOutcome = await showInterstitial('post-level', { hasSupporterPass: supporterPass });
      } catch (error) {
        console.error('Post-level interstitial failed', error);
        if (activeAttemptRef.current !== currentAttempt) return;
        flashToast('Ad could not open. Your harvest is saved!');
        showVictoryCard();
        return;
      }
      if (activeAttemptRef.current !== currentAttempt) return;
      if (adOutcome === 'shown') {
        updateProgress((current) => advanceInterstitialCadence(current, true));
      }
      if (adOutcome === 'unavailable') {
        flashToast('Ad unavailable. Your harvest is saved!');
      }
      showVictoryCard();
    })();
  }, [complete, attempt, screen, isCustom, isDaily, isAlbum, isFeatured, currentMode, level, game.levelId, game.elapsedSeconds, progress, usedBooster, usedRescue]);

  useEffect(() => {
    if (gameOver && !isShowdown && screen === 'game') {
      setFailStep('rescue');
      setPeekingBoard(false);
      sfx.fail(progress.settings);
      if (failedTrackedAttemptRef.current !== attempt) {
        failedTrackedAttemptRef.current = attempt;
        trackLevelFailed({
          level_key: level.key,
          mode: currentMode,
          tiles_remaining: remaining,
        });
      }
    }
  }, [gameOver, isShowdown, screen, attempt, progress.settings, level.key, currentMode, remaining]);

  const boosterUnlocked = (booster: BoosterDef) => !isShowdown && (isCustom || level.id >= booster.unlockLevel);
  const visibleRows = 3;
  const hasPitchableSlot = game.slots.some((slot) => canPickUpSlot(game, slot.boxIndex));

  const spendBooster = (id: BoosterId) => {
    updateProgress((current) => ({ ...current, boosters: { ...current.boosters, [id]: Math.max(0, current.boosters[id] - 1) } }));
    setUsedBooster(true);
    sfx.pick(progress.settings);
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
      dispatch({ type: 'ADD_SLOT' });
      spendBooster('extraSlot');
    } else if (booster.id === 'shuffle') {
      dispatch({ type: 'SHUFFLE', seed: Math.floor(Math.random() * 1e9) });
      spendBooster('shuffle');
    } else if (booster.id === 'pickUp') {
      if (!hasPitchableSlot) {
        flashToast('Put a box into a holding slot first to pitch it back!');
        return;
      }
      setArmed('pickUp');
    } else {
      setArmed(booster.id);
    }
  };

  // Called when the player taps a slot or revealed box while an armed booster (Pitchfork / Combine) is waiting.
  const applySlotBooster = (boxIndex: number, colorId: number) => {
    if (armed === 'pickUp') {
      if (!canPickUpSlot(game, boxIndex)) return;
      dispatch({ type: 'PICK_UP_SLOT', slotIndex: boxIndex });
      spendBooster('pickUp');
      setArmed(null);
    } else if (armed === 'combine') {
      applyTrayCombine(colorId);
    }
  };

  const applyTrayCombine = (colorId: number) => {
    if (armed !== 'combine') return;
    if (!canHarvestColor(game.board, colorId)) {
      flashToast('Collect the marked flowers to unseal this color before harvesting it.');
      return;
    }
    dispatch({ type: 'CLEAR_COLOR', colorId });
    spendBooster('combine');
    setArmed(null);
  };

  const grantBooster = (id: BoosterId) => {
    updateProgress((current) => ({ ...current, boosters: { ...current.boosters, [id]: current.boosters[id] + 1 } }));
    setBoosterOffer(null);
    sfx.win(progress.settings);
  };

  const buyBoosterWithAd = async (id: BoosterId) => {
    if ((await showRewarded('booster')) === 'rewarded') {
      grantBooster(id);
    }
  };

  const buyBoosterWithCoins = (id: BoosterId) => {
    const cost = boosterById(id).coinCost;
    if (progress.coins < cost) return;
    updateProgress((current) => ({ ...current, coins: current.coins - cost }));
    grantBooster(id);
  };

  const claimBoosterIntro = (booster: BoosterDef) => {
    sfx.tap(progress.settings);
    updateProgress((current) => ({
      ...current,
      seenFeatures: [...current.seenFeatures, `booster-${booster.id}`],
      boosters: { ...current.boosters, [booster.id]: current.boosters[booster.id] + BOOSTER_UNLOCK_GRANT },
    }));
  };

  // Out of Slots rescue: clear 2 jammed slots back to the queue (via ad or coins), Pitchfork 1 box, or Hitch a Hay Wagon.
  const extraSlotDef = boosterById('extraSlot');
  const pickUpDef = boosterById('pickUp');
  const canExtraSlotRescue = gameOver && boosterUnlocked(extraSlotDef) && game.slotCapacity < MAX_SLOTS && progress.boosters.extraSlot > 0;
  const canPickUpRescue = gameOver && boosterUnlocked(pickUpDef) && hasPitchableSlot && progress.boosters.pickUp > 0;

  const reviveWithAd = async () => {
    if ((await showRewarded('continue')) === 'rewarded') {
      dispatch({ type: 'REVIVE_CLEAR_SLOTS', count: 2 });
      setUsedBooster(true);
      setUsedRescue(true);
      sfx.win(progress.settings);
      trackEvent('rescue_used', { level_id: level.id, method: 'ad' });
    }
  };

  const reviveWithCoins = () => {
    if (progress.coins < REVIVE_COIN_COST) return;
    updateProgress((current) => ({ ...current, coins: current.coins - REVIVE_COIN_COST }));
    dispatch({ type: 'REVIVE_CLEAR_SLOTS', count: 2 });
    setUsedBooster(true);
    setUsedRescue(true);
    sfx.win(progress.settings);
    trackEvent('rescue_used', { level_id: level.id, method: 'coins' });
  };

  const rescueWithExtraSlot = () => {
    if (!canExtraSlotRescue) return;
    dispatch({ type: 'ADD_SLOT' });
    setUsedRescue(true);
    spendBooster('extraSlot');
    trackEvent('rescue_used', { level_id: level.id, method: 'extra_slot_booster' });
  };

  const rescueWithPickUp = () => {
    if (!canPickUpRescue) return;
    const last = [...game.slots].reverse().find((slot) => canPickUpSlot(game, slot.boxIndex));
    if (!last) return;
    dispatch({ type: 'PICK_UP_SLOT', slotIndex: last.boxIndex });
    setUsedRescue(true);
    spendBooster('pickUp');
    trackEvent('rescue_used', { level_id: level.id, method: 'pickup_booster' });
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
      setProgress((current) => {
        const settled = settleDiesel(current);
        if (settled === current) return current;
        saveProgress(settled);
        return settled;
      });
    }, 5000);
    return () => window.clearInterval(timer);
  }, []);

  const burnDiesel = () => {
    if (isCustom || dieselChargedAttempt.current === attempt) return;
    dieselChargedAttempt.current = attempt;
    updateProgress((current) => spendDiesel(current));
  };

  // A lost level (the player declined the rescue) burns one can.
  useEffect(() => {
    if (gameOver && failStep === 'failed' && screen === 'game') burnDiesel();
  }, [gameOver, failStep, screen, attempt]);

  const goHome = () => {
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
    const res = await showRewarded('showdown-ticket');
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
      if (failStep === 'rescue') {
        setFailStep('failed');
      } else {
        goHome();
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
    sfx.win(progress.settings);
  };

  const fillTankWithCoins = () => {
    if (progress.coins < DIESEL_TANK_COST) return;
    updateProgress((current) => addDiesel({ ...current, coins: current.coins - DIESEL_TANK_COST }, MAX_DIESEL));
    sfx.win(progress.settings);
  };

  const dieselNow = dieselStatus(progress, Date.now());

  const startNext = () => {
    sfx.playUiPop(progress.settings);
    if (isCustom) {
      goHome();
      return;
    }
    const targetLevelId = upcomingLevel ?? LEVELS[0].id;
    if (!ensureDiesel()) return;
    if (tryRoadsideSnapshot(level.id, targetLevelId)) return;
    sfx.playTransitionWhoosh(progress.settings);
    restart(targetLevelId);
  };

  /** Shows a neighbor's Roadside Postcard before `targetLevelId` when one is due; returns true if shown. */
  const tryRoadsideSnapshot = (clearedLevelId: number, targetLevelId: number): boolean => {
    if (roadsideSnapshot) return false;
    const hasUnseenRoadside = communityPhotos.some(
      (item) => item.showBetweenLevels && !progress.seenRoadsidePhotos.includes(item.id),
    );
    if (!shouldShowRoadsideSnapshot(progress, clearedLevelId, hasUnseenRoadside)) return false;
    const targetCounty = chapterOf(targetLevelId)?.county ?? null;
    const match = pickRoadsideSnapshot(communityPhotos, targetCounty, progress.seenRoadsidePhotos);
    if (!match) return false;
    sfx.playMilestonePop(progress.settings);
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
    sfx.playTransitionWhoosh(progress.settings);
    restart(target);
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
    restart(targetLevelId);
    setScreen('game');
  };

  const playCampaignLevel = (levelId: number) => {
    sfx.playUiPop(progress.settings);
    if (levelId > progress.unlockedLevel && !progress.cleared.includes(levelId)) return;
    if (!ensureDiesel()) return;
    sfx.playTransitionWhoosh(progress.settings);
    restart(levelId);
    setScreen('game');
  };

  // This week's Weekly Puzzle: the scheduled neighbor photo when one is set, otherwise an Iowa Classics fallback.
  const launchWeeklyPuzzleNow = (puzzleOverride?: FeaturedPuzzle | null) => {
    sfx.playUiPop(progress.settings);
    sfx.playTransitionWhoosh(progress.settings);
    const chosen = puzzleOverride !== undefined ? puzzleOverride : featuredToday;
    const weekly = chosen ? featuredLevel(chosen) : weeklyFallbackLevel(weekKey);
    setWeeklySpotlightPuzzle(null);
    restart(weekly.id, weekly);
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
    restart(custom.id, custom);
    setScreen('game');
  };

  const replayPastWeekly = (puzzle: FeaturedPuzzle) => {
    sfx.playUiPop(progress.settings);
    sfx.playTransitionWhoosh(progress.settings);
    const custom = featuredLevel(puzzle);
    restart(custom.id, custom, null, { archiveReplay: true });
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
    return coins;
  };

  const saveLeaderboardProfile = (profile: LeaderboardProfile) => {
    let nextSnap: Progress | null = null;
    updateProgress((current) => {
      nextSnap = { ...current, leaderboardProfile: profile };
      return nextSnap;
    });
    if (nextSnap) {
      void syncNeighborReferrals(nextSnap).catch(() => undefined);
      if (progressRef.current.hasSupporterPass) {
        void leaderboardService().syncSupporterPass?.(true, nextSnap);
      }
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
      void Promise.all([loadFeatured(todayDateKey()), loadCommunityPhotos()]).then(
        ([featuredItems, communityItems]) => {
          if (cancelled) return;
          setFeatured(featuredItems);
          setRawCommunityPhotos(communityItems);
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
        },
      );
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
      void leaderboardService()
        .syncPendingXp(progress)
        .then((synced) => {
          if (!cancelled && synced !== progress) {
            setProgress(synced);
            saveProgress(synced);
          }
        });
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [progress.leaderboardProfile, progress.pendingXpQueue.length]);

  // Timed 2x Speed Boost: toggles on/off (pausing the clock) while time remains; opens Speed Up modal when 0:00.
  const toggleSpeed = () => {
    if (isShowdown) return;
    sfx.tap(progress.settings);
    if (progress.speedBoostMs <= 0) {
      setSpeed(1);
      setSpeedOfferOpen(true);
      return;
    }
    setSpeed((current) => (current === 2 ? 1 : 2));
  };

  const speedWithAd = async () => {
    if ((await showRewarded('speed-boost')) !== 'rewarded') return;
    updateProgress((current) => ({
      ...current,
      speedBoostMs: current.speedBoostMs + SPEED_AD_TOPUP_MS,
    }));
    setSpeedOfferOpen(false);
    setSpeed(2);
    sfx.win(progress.settings);
  };

  const speedWithCoins = () => {
    if (progress.coins < SPEED_COIN_COST) return;
    updateProgress((current) => ({
      ...current,
      coins: current.coins - SPEED_COIN_COST,
      speedBoostMs: current.speedBoostMs + SPEED_COIN_TOPUP_MS,
    }));
    setSpeedOfferOpen(false);
    setSpeed(2);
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
    clearProgress();
    const fresh = defaultProgress();
    setProgress({ ...fresh, settings: progress.settings });
    saveProgress({ ...fresh, settings: progress.settings });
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
      stars: winSummary?.breakdown.stars === 2 ? 2 : 3,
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
            openRanksSignal={openRanksSignal}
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
              <span className={`tier-badge tier-${tierClass}`}>{level.difficulty.tier}</span>
              <span className="hud-county">
                <MapPin size={11} />{' '}
                {isShowdown
                  ? `Duel #${(activeShowdown?.board.duelIndex ?? 0) + 1} · ${level.county}`
                  : isFeatured
                    ? level.county
                    : isDaily
                      ? formatWeekRange(weekKey, { withPrefix: false })
                      : `${chapter.county} · ${chapterStep}/${chapter.levelIds.length}`}
              </span>
              <span className="hud-stats-pair">
                <span className="hud-tiles" aria-label={`${remaining} tiles remaining`}>
                  {remaining} left
                </span>
                <HudStopwatch
                  attempt={attempt}
                  clockStarted={game.clockStarted}
                  running={screen === 'game' && game.clockStarted && !frozen && !complete && !gameOver}
                  pausedByOverlay={game.clockStarted && frozen && !complete && !gameOver}
                  elapsedMsRef={activeElapsedMsRef}
                  tickStartRef={activeClockTickRef}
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
                  <span>2x</span>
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
            hasSupporterPass={progress.hasSupporterPass}
            speed={isShowdown ? 1 : speed}
            paused={frozen}
            dispatch={dispatch}
          />
        </section>

        <section
          ref={slotsRef}
          data-slots={game.slotCapacity}
          className={`slots ${armed === 'combine' || armed === 'pickUp' ? 'slots-armed' : ''}`}
          style={{ '--slots': game.slotCapacity } as CSSProperties}
          aria-label="Holding slots"
        >
          <SlotTornadoLayer game={game} palette={level.palette} />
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
                    return (
                      <button
                        type="button"
                        key={block.id}
                        data-link-id={hasPartner ? block.linkId : undefined}
                        data-link-color={hasPartner ? (hidden || locked ? '#b58958' : level.palette[block.colorId]) : undefined}
                        disabled={!selectable && !(rowIndex === 0 && locked && !armed)}
                        className={`tray-block row-${rowIndex} ${hasPartner ? 'is-hitched' : ''} ${locked ? 'is-locked' : ''} ${block.pollenCache ? 'is-field-cache' : ''}`}
                        onClick={() => {
                          if (armed === 'combine') {
                            if (!hidden && !locked) applyTrayCombine(block.colorId);
                            return;
                          }
                          if (locked) {
                            sfx.fail(progress.settings);
                            flashToast(
                              keyLocked
                                ? 'Locked! Carve a path to the matching colored key on the board to unlock this crate.'
                                : sealedCache
                                  ? 'Field Cache: clear the marked flowers to unlock this supply.'
                                  : 'Padlocked! Dispatch a block from another column (or Farm Windmill) to pop it open.',
                            );
                            return;
                          }
                          if (hasPartner && game.slots.length + bundleSize > game.slotCapacity) {
                            sfx.fail(progress.settings);
                            flashToast(bundleSize === 3 ? 'Barn-Quilt Bundle needs 3 open holding slots!' : 'Hitched pair needs 2 open holding slots!');
                            return;
                          }
                          sfx.pick(progress.settings);
                          dispatch({ type: 'SELECT', column: columnIndex });
                        }}
                        aria-label={
                          keyLocked
                            ? 'Key-locked crate: carve a path to the matching colored key on the board to unlock'
                            : sealedCache
                              ? 'Field Cache: clear the marked flowers to unlock'
                              : locked
                                ? 'Padlocked block: play another column or use Farm Windmill to unlock'
                                : hidden
                                  ? `Mystery block${selectable ? ', tap to reveal in a slot' : ''}`
                                  : selectable
                                    ? `Send ${block.count} collectors${hasPartner ? ` (linked bundle, uses ${bundleSize} slots)` : ''}`
                                    : `Queued block with ${block.count} tiles`
                        }
                      >
                        <Cube
                          color={level.palette[block.colorId]}
                          count={block.count}
                          mystery={hidden}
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
                    type="checkbox"
                    className="toggle"
                    checked={showAccessible}
                    onChange={(event) => setShowAccessible(event.target.checked)}
                  />
                </label>
                <label className="dev-row">
                  <span>Level</span>
                  <select value={game.levelId} onChange={(event) => restart(Number(event.target.value))}>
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
            <span className="tier-intro-label">{level.difficulty.tier} Level</span>
            <span className="tier-intro-name">{level.name}</span>
          </div>
        )}

        {screen === 'game' && countyIntroActive && (
          <CountyIntro
            levelNumber={level.id}
            county={chapter.county}
            stopName={level.name}
            tier={level.difficulty.tier}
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
              {activeFeatureIntro === 'hidden-box' && (
                <>
                  <div className="feature-art">
                    <span className="cube cube-mystery feature-cube" style={cubeVars('#7d8796')}>
                      <span className="cube-question">?</span>
                    </span>
                    <b>Mystery Box</b>
                  </div>
                  <p className="feature-text">
                    Color and count stay secret until you tap it into a holding slot! Keep at least 2 slots open before
                    taking a chance.
                  </p>
                </>
              )}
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
                  updateProgress((current) => ({
                    ...current,
                    seenFeatures: [...current.seenFeatures, activeFeatureIntro],
                  }));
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
              {outcome.won && (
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

        {gameOver && !isShowdown && failStep === 'rescue' && (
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

        {gameOver && !isShowdown && failStep === 'failed' && (
          <div className="overlay overlay-failed" role="alertdialog" aria-modal="true" aria-labelledby="failed-title">
            <div className="failed-card">
              <h2 id="failed-title" className="failed-title">
                Level Failed
              </h2>
              <SadRaccoon />
              <p className="failed-sub">Raccoons got boxed in — give it another spin!</p>
              {!isCustom && (
                <p className={`failed-diesel ${dieselNow.cans === 0 && !dieselNow.unlimited ? 'is-empty' : ''}`}>
                  <DieselCan count={dieselNow.unlimited ? '∞' : dieselNow.cans} size={26} />
                  {dieselNow.unlimited
                    ? 'Unlimited Sweet Corn: none used'
                    : dieselNow.cans === 0
                      ? `Out of Sweet Corn · next ear in ${formatCountdown(dieselNow.nextMs)}`
                      : `−1 Sweet Corn · ${dieselNow.cans} left`}
                </p>
              )}
              <div className="failed-actions">
                <button className="chunky chunky-blue" onClick={goHome}>
                  <HomeIcon size={18} /> Home
                </button>
                <button className="chunky chunky-green" onClick={() => doLeave('restart')}>
                  <RotateCcw size={18} /> Try Again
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

        {victoryReady && !dismissedPostcard && !roadsideSnapshot && !level.postcard && (
          <div className="overlay overlay-victory" role="dialog" aria-modal="true" aria-labelledby="victory-title">
            <div className="confetti" aria-hidden="true">
              {Array.from({ length: 22 }, (_, index) => (
                <i key={index} style={{ '--i': index } as CSSProperties} />
              ))}
            </div>
            <div className="victory">
              <p className="victory-level">
                {isSponsoredPuzzle ? 'Sponsored Weekly Puzzle' : isDaily ? 'Weekly Puzzle' : `Level ${level.id}`}
              </p>
              <h2 id="victory-title" className="victory-title">
                Victory!
              </h2>
              <div className="victory-picture victory-photo victory-photo-compact">
                <PostcardPhoto key={level.key} level={level} />
                <span className="victory-pixel" aria-hidden="true">
                  <PixelPostcard level={level} />
                </span>
              </div>
              <p className="victory-name">{level.name}</p>
              <div className="victory-fact">
                <b>Did you know?</b>
                <span>{level.history}</span>
              </div>
              <p className="victory-chapter">
                {isDaily ? (
                  <>
                    <Flame size={13} style={{ display: 'inline', verticalAlign: '-2px' }} /> {progress.dailyStreak} week
                    harvest streak!
                  </>
                ) : (
                  <>
                    <span>
                      {chapter.county}: {chapterStep} of {chapter.levelIds.length}
                    </span>
                    {upcomingIsPostcard && (
                      <span className="victory-postcard-next">
                        <Sparkles size={12} /> County Postcard Next!
                      </span>
                    )}
                  </>
                )}
              </p>
              {winSummary && (
                <ClearStars
                  summary={winSummary}
                  light
                  paid={reward > 0}
                  hideTimePill={isDaily}
                  fallbackBestSec={progress.bestTimes[level.key]}
                />
              )}
              {isDaily && winSummary && (
                <div className="daily-speed-badge" role="status">
                  {winSummary.dailyCleanMs !== undefined ? (
                    <>
                      <span>
                        ⏱ Clean 3★ Time: <b>{formatDailyClearMs(winSummary.dailyCleanMs)}</b>
                      </span>
                      {winSummary.dailyImprovedBest ? (
                        <span className="daily-speed-pb">New Best!</span>
                      ) : (
                        winSummary.dailyBestCleanMs !== undefined && (
                          <span className="daily-speed-best">
                            Best this week: {formatDailyClearMs(winSummary.dailyBestCleanMs)}
                          </span>
                        )
                      )}
                    </>
                  ) : (
                    <span>
                      ⏱ Clear Time:{' '}
                      <b>{formatDailyClearMs(winSummary.elapsedMs ?? winSummary.breakdown.clearSeconds * 1000)}</b> (2★) ·
                      Replay clean (3★, 0 boosters/rescues) to post a tiebreaker time!
                    </span>
                  )}
                </div>
              )}
              {winSummary?.xpSummary && (
                <PopCanRewardPill summary={winSummary.xpSummary} light onHelp={() => setPopCanHelpOpen(true)} />
              )}
              {isDaily && (
                <button
                  type="button"
                  className="chunky chunky-blue victory-share-btn"
                  onClick={() => void shareDailyResult()}
                >
                  <Share2 size={17} /> Share Result
                </button>
              )}
              {isDaily && (
                <button
                  type="button"
                  className="chunky chunky-orange victory-replay-daily-btn"
                  onClick={playDaily}
                >
                  <RotateCcw size={16} /> Replay for Faster Time (0 Pop Cans)
                </button>
              )}
              <button className="victory-coins chunky chunky-green" onClick={startNext}>
                {reward > 0 && <span className="coin-dot" />}
                {reward > 0 ? (
                  <>
                    +<RollingNumber value={reward} /> ·{' '}
                  </>
                ) : (
                  ''
                )}
                {isDaily ? 'Back to the farm' : upcomingIsPostcard ? 'Play Postcard Level' : 'Next'} <ArrowRight size={18} />
              </button>
              {!isDaily && (
                <button className="link-button link-light" onClick={goHome}>
                  <HomeIcon size={15} /> Back to the farm
                </button>
              )}
              {ENABLE_SPONSORS && shouldShowVictorySponsor(victoryWinCount) && (
                <SponsorLockup
                  flight={resolvePrizePresenter(sponsorBundle, 'week')}
                  surface="victory_footer"
                  variant="quiet-line"
                />
              )}
            </div>
          </div>
        )}

        {victoryReady && !dismissedPostcard && !roadsideSnapshot && level.postcard && (
          <div className="overlay overlay-celebrate" role="dialog" aria-modal="true" aria-labelledby="celebrate-heading">
            <div className="celebrate-rays" aria-hidden="true" />
            <div className="confetti confetti-grand" aria-hidden="true">
              {Array.from({ length: 42 }, (_, index) => (
                <i key={index} style={{ '--i': index } as CSSProperties} />
              ))}
            </div>
            <div className="celebrate-stage">
              <div className="celebrate-banner">
                <span className="celebrate-eyebrow">
                  {!isCustom && chapterDone ? (
                    <>
                      <Award size={13} /> County #{chapter.index + 1} of {CHAPTERS.length} · Chapter One
                    </>
                  ) : isNeighborWeekly ? (
                    <>
                      <Sparkles size={13} /> Weekly Neighbor Spotlight
                    </>
                  ) : isFeatured ? (
                    <>
                      <Sparkles size={13} /> Neighbor&apos;s Postcard
                    </>
                  ) : isDaily ? (
                    <>
                      <Sparkles size={13} /> Weekly Puzzle · Iowa Classics
                    </>
                  ) : (
                    <>
                      <Sparkles size={13} /> {chapter.county} Landmark
                    </>
                  )}
                </span>
                <h2 id="celebrate-heading" className="celebrate-title">
                  {!isCustom && chapterDone
                    ? `${chapter.county} Complete!`
                    : isDaily
                      ? 'Weekly Postcard Stamped!'
                      : 'New Postcard Collected!'}
                </h2>
                <p className="celebrate-sub">
                  {!isCustom && chapterDone
                    ? 'Postcard stamped & added to your Chapter One map'
                    : isFeatured
                      ? 'Stamped & saved to Neighbors’ Postcards'
                      : isDaily
                        ? `${formatWeekRange(weekKey)} · Iowa Classics`
                        : 'Landmark postcard stamped & added to your album'}
                </p>
              </div>

              <div className="postcard">
                <div className="postcard-airmail" aria-hidden="true" />
                <button className="sheet-close" onClick={() => setDismissedPostcard(true)} aria-label="Close postcard">
                  <X size={18} />
                </button>
                {isFeatured && activeFeaturedItem && !isSponsoredPuzzle ? (
                  <NeighborPostcardCard
                    photo={{
                      id: activeFeaturedItem.submissionId
                        ? `featured-sub-${activeFeaturedItem.submissionId}`
                        : `featured-${activeFeaturedItem.day}`,
                      submissionId: activeFeaturedItem.submissionId,
                      title: activeFeaturedItem.title,
                      town: activeFeaturedItem.town,
                      county: formatCommunityCountyLabel(activeFeaturedItem.county),
                      story: activeFeaturedItem.story,
                      credit: activeFeaturedItem.credit,
                      photo: activeFeaturedItem.photo,
                      width: 1080,
                      height: 810,
                      showOnHome: true,
                      showBetweenLevels: true,
                      publishedAt: `${activeFeaturedItem.day}T12:00:00.000Z`,
                      thanksCount: activeFeaturedItem.thanksCount ?? 0,
                      capturedSeason: activeFeaturedItem.capturedSeason,
                      authorKey: activeFeaturedItem.authorKey,
                      featuredDay: activeFeaturedItem.day,
                    }}
                    titleId="celebrate-neighbor-title"
                    eyebrow={isArchiveReplay ? 'Past Weekly Spotlight' : 'Neighbor Postcard Unlocked'}
                    stampSublabel="STAMPED ★"
                    className="celebrate-neighbor-flip"
                    badge={highestBadgeForPublicAuthor(
                      activeFeaturedItem.authorKey,
                      activeFeaturedItem.credit,
                      communityPhotos,
                      featured,
                    )}
                    thanksTargetKind="featured_puzzle"
                    thanksTargetKey={activeFeaturedItem.day}
                    thanksLocalKey={
                      activeFeaturedItem.submissionId
                        ? `sub:${activeFeaturedItem.submissionId}`
                        : `featured:${activeFeaturedItem.day}`
                    }
                    inviteCode={activeInviteCode(progress)}
                    onTap={() => sfx.tap(progress.settings)}
                  />
                ) : (
                  <div className="postcard-photo">
                    <PostcardPhoto key={level.id} level={level} />
                    <PostmarkStamp town={level.location} countyNumber={!isCustom ? chapter.index + 1 : undefined} />
                  </div>
                )}
                <div className="postcard-body">
                  {!(isFeatured && activeFeaturedItem && !isSponsoredPuzzle) && (
                    <>
                      <h3 className="postcard-landmark-title">{level.name}</h3>
                      <p className="postcard-place">
                        <MapPin size={14} /> {level.location} · {level.county}
                      </p>
                      <p className="postcard-history">{level.history}</p>
                    </>
                  )}
                  {winSummary && (
                    <ClearStars
                      summary={winSummary}
                      paid={reward > 0}
                      hideTimePill={isDaily}
                      fallbackBestSec={progress.bestTimes[level.key]}
                    />
                  )}
                  {winSummary?.xpSummary && (
                    <PopCanRewardPill summary={winSummary.xpSummary} onHelp={() => setPopCanHelpOpen(true)} />
                  )}
                  {!isCustom && (
                    <div className="celebrate-milestones" aria-label="Road trip progress">
                      <span className="milestone-chip">
                        <MapPin size={13} />
                        <b>
                          {completedCounties}/{CHAPTERS.length}
                        </b>{' '}
                        Chapter One
                      </span>
                      <span className="milestone-chip">
                        <Sparkles size={13} />
                        <b>
                          {collectedPostcards}/{POSTCARD_LEVELS.length}
                        </b>{' '}
                        Postcards
                      </span>
                    </div>
                  )}
                  {winSummary?.countyJustCompleted ? (
                    <>
                      <div className="county-bonus-card" aria-label="County completion bonus">
                        <span className="county-bonus-label">County Complete Bonus</span>
                        <div className="county-bonus-items">
                          <span className="county-bonus-pill">
                            <span className="coin-dot" /> +{COUNTY_BONUS_COINS} bonus
                            {reward > 0 ? ` (+${reward} level)` : ''}
                          </span>
                          <span className="county-bonus-pill county-bonus-diesel">
                            <DieselCan count={`+${COUNTY_BONUS_DIESEL}`} size={18} /> +{COUNTY_BONUS_DIESEL} Sweet Corn
                          </span>
                          <span className="county-bonus-pill">
                            <PopCan size={15} /> +300 Pop Cans
                          </span>
                        </div>
                      </div>
                      {(() => {
                        const countyPhotos = photosForCounty(communityPhotos, chapter.county);
                        const shortName = chapter.county.replace(/ County$/i, '');
                        return (
                          <div className="county-complete-neighbors" aria-label={`Neighbor postcards in ${chapter.county}`}>
                            {countyPhotos.length > 0 ? (
                              <>
                                <p className="county-complete-neighbors-title">
                                  Look what your neighbors shared in <b>{chapter.county}</b>!
                                </p>
                                <div className="county-complete-thumbs">
                                  {countyPhotos.slice(0, 3).map((item) => (
                                    <div key={item.id} className="county-complete-thumb-card">
                                      <span
                                        className="county-complete-thumb-img"
                                        style={{ backgroundImage: `url(${item.photo})` }}
                                      />
                                      <b>{item.title}</b>
                                      <small>{item.credit}</small>
                                    </div>
                                  ))}
                                </div>
                                <button
                                  type="button"
                                  className="county-complete-explore-btn"
                                  onClick={() => {
                                    sfx.tap(progress.settings);
                                    trackCommunityCountyGalleryOpened({
                                      county: chapter.county,
                                      photo_count: countyPhotos.length,
                                      source: 'county_complete',
                                    });
                                    setOpenCountyGallerySignal({ county: chapter.county, nonce: Date.now() });
                                    goHome();
                                  }}
                                >
                                  <MapPin size={14} /> Explore {shortName} Postcards
                                </button>
                              </>
                            ) : (
                              <>
                                <p className="county-complete-neighbors-empty">
                                  No neighbor postcards from <b>{chapter.county}</b> yet — be the first to put it on
                                  the map!
                                </p>
                                <button
                                  type="button"
                                  className="county-complete-add-btn"
                                  onClick={() => {
                                    sfx.tap(progress.settings);
                                    trackCommunityPhotoPromptTapped({
                                      moment: 'county_complete',
                                      county: chapter.county,
                                    });
                                    dismissCommunityPrompt('county_complete', normalizeCommunityCountyKey(chapter.county));
                                    setOpenSubmitRequest({
                                      county: chapter.county,
                                      context: `You just finished ${chapter.county}! Be the first to put it on the Iowa map.`,
                                      nonce: Date.now(),
                                    });
                                    goHome();
                                  }}
                                >
                                  <Camera size={14} /> + Add {shortName} Photo
                                </button>
                              </>
                            )}
                          </div>
                        );
                      })()}
                    </>
                  ) : (
                    reward > 0 && (
                      <p className="coin-reward">
                        <span className="coin-dot" /> +{reward} coins
                      </p>
                    )
                  )}
                  {!isCustom &&
                    !winSummary?.countyJustCompleted &&
                    !countyVisitPromptDismissed &&
                    level.chapterStep === 1 &&
                    (() => {
                      const cKey = normalizeCommunityCountyKey(chapter.county);
                      const isFirstVisit = markCountyVisited(cKey);
                      const lowCoverage = photosForCounty(communityPhotos, chapter.county).length < 3;
                      if (!isFirstVisit && !lowCoverage) return null;
                      if (!canShowCommunityPrompt('county_first_visit', cKey)) return null;
                      const shortCounty = chapter.county.replace(/ County$/i, '');
                      return (
                        <div className="victory-community-nudge" role="status">
                          <span>Welcome to {chapter.county}! Got a favorite photo from around here?</span>
                          <div className="victory-community-nudge-btns">
                            <button
                              type="button"
                              className="community-nudge-cta"
                              onClick={() => {
                                sfx.tap(progress.settings);
                                trackCommunityPhotoPromptTapped({
                                  moment: 'county_first_visit',
                                  county: chapter.county,
                                });
                                dismissCommunityPrompt('county_first_visit', cKey);
                                setOpenSubmitRequest({
                                  county: chapter.county,
                                  context: `Just arrived in ${chapter.county}? Share a local postcard!`,
                                  nonce: Date.now(),
                                });
                                goHome();
                              }}
                            >
                              <Camera size={13} /> + Add {shortCounty} Photo
                            </button>
                            <button
                              type="button"
                              className="community-nudge-dismiss"
                              onClick={() => {
                                dismissCommunityPrompt('county_first_visit', cKey);
                                setCountyVisitPromptDismissed(true);
                              }}
                            >
                              Not now
                            </button>
                          </div>
                        </div>
                      );
                    })()}
                  {isDaily && (
                    <p className="victory-chapter postcard-streak">
                      <Flame size={13} style={{ display: 'inline', verticalAlign: '-2px' }} /> {progress.dailyStreak} week streak
                      {isFeatured ? " · saved to Neighbors' Postcards" : ''}
                    </p>
                  )}
                  {isDaily && winSummary && (
                    <div className="daily-speed-badge daily-speed-badge-card" role="status">
                      {winSummary.dailyCleanMs !== undefined ? (
                        <>
                          <span>
                            ⏱ Clean 3★ Time: <b>{formatDailyClearMs(winSummary.dailyCleanMs)}</b>
                          </span>
                          {winSummary.dailyImprovedBest ? (
                            <span className="daily-speed-pb">New Best!</span>
                          ) : (
                            winSummary.dailyBestCleanMs !== undefined && (
                              <span className="daily-speed-best">
                                Best today: {formatDailyClearMs(winSummary.dailyBestCleanMs)}
                              </span>
                            )
                          )}
                        </>
                      ) : (
                        <span>
                          ⏱ Clear Time:{' '}
                          <b>{formatDailyClearMs(winSummary.elapsedMs ?? winSummary.breakdown.clearSeconds * 1000)}</b> (2★) ·
                          Replay clean (3★) to record a tiebreaker time!
                        </span>
                      )}
                    </div>
                  )}
                  <button
                    type="button"
                    className="chunky chunky-blue celebrate-share-btn"
                    onClick={() => void shareCelebrationPostcard()}
                  >
                    <Share2 size={17} /> {isDaily ? 'Share Weekly Postcard' : 'Send Postcard'}
                  </button>
                  {isDaily && (
                    <button
                      type="button"
                      className="link-button celebrate-share-daily-link"
                      onClick={() => void shareDailyResult()}
                    >
                      <Share2 size={14} /> Share Spoiler-Free Weekly Result
                    </button>
                  )}
                  {isDaily && (
                    <button
                      type="button"
                      className="chunky chunky-orange celebrate-replay-daily-btn"
                      onClick={() => launchWeeklyPuzzleNow()}
                    >
                      <RotateCcw size={16} /> Replay for Faster Time (0 Pop Cans)
                    </button>
                  )}
                  {isDaily &&
                    isFeatured &&
                    !isSponsoredPuzzle &&
                    !weeklyPromptDismissed &&
                    canShowCommunityPrompt('weekly_puzzle_complete', weekKey) && (
                      <div className="victory-community-nudge" role="status">
                        <span>Loved playing a neighbor&apos;s Iowa photo? Send yours for a future Weekly Spotlight!</span>
                        <div className="victory-community-nudge-btns">
                          <button
                            type="button"
                            className="community-nudge-cta"
                            onClick={() => {
                              sfx.tap(progress.settings);
                              trackCommunityPhotoPromptTapped({
                                moment: 'weekly_puzzle_complete',
                                county: level.county,
                              });
                              dismissCommunityPrompt('weekly_puzzle_complete', weekKey);
                              setOpenSubmitRequest({
                                context: 'Submit a photo for a chance to be featured as the Weekly Neighbor Puzzle!',
                                nonce: Date.now(),
                              });
                              goHome();
                            }}
                          >
                            <Camera size={13} /> Share Your Own Iowa
                          </button>
                          <button
                            type="button"
                            className="community-nudge-dismiss"
                            onClick={() => {
                              dismissCommunityPrompt('weekly_puzzle_complete', weekKey);
                              setWeeklyPromptDismissed(true);
                            }}
                          >
                            Later
                          </button>
                        </div>
                      </div>
                    )}
                  {ENABLE_SPONSORS && !isCustom && chapterDone && (
                    <SponsorLockup
                      flight={resolveCountyPostageSponsor(sponsorBundle, chapter.county)}
                      surface="county_postage"
                      variant="postage"
                    />
                  )}
                  {ENABLE_SPONSORS &&
                    isFeatured &&
                    (() => {
                      const puzzleDay = level.key.replace(/^featured-/, '');
                      const matchedPuzzle = featured.find((f) => f.day === puzzleDay);
                      const hasAttribution = Boolean(
                        matchedPuzzle &&
                          (matchedPuzzle.sponsorName || matchedPuzzle.sponsorshipId || matchedPuzzle.sponsorId),
                      );
                      if (!hasAttribution) return null;
                      const liveFlight = resolveSponsoredPuzzleFlight(sponsorBundle, puzzleDay);
                      const flight: SponsorshipFlight | null =
                        liveFlight ??
                        (matchedPuzzle?.sponsorName
                          ? {
                              id: matchedPuzzle.sponsorshipId ?? `sp-puz-${puzzleDay}`,
                              sponsorId: matchedPuzzle.sponsorId ?? `sp-puz-${puzzleDay}`,
                              sponsorName: matchedPuzzle.sponsorName,
                              sponsorTagline: matchedPuzzle.sponsorTagline ?? '',
                              sponsorLogoUrl: matchedPuzzle.sponsorLogoUrl,
                              sponsorUrl: matchedPuzzle.sponsorUrl,
                              category: 'other_local',
                              brandColor: '#b85a1a',
                              homeTown: matchedPuzzle.town,
                              homeCounty: matchedPuzzle.county,
                              placement: 'sponsored_puzzle',
                              startsOn: puzzleDay,
                              endsOn: puzzleDay,
                              status: 'live',
                              creative: { headline: matchedPuzzle.sponsorTagline },
                            }
                          : null);
                      const hasRealFlightId = Boolean(liveFlight || matchedPuzzle?.sponsorshipId);
                      return flight ? (
                        <SponsorLockup
                          flight={flight}
                          surface="sponsored_puzzle"
                          variant="postage"
                          previewMode={!hasRealFlightId}
                          prefixLabel="Sponsored Puzzle by"
                        />
                      ) : null;
                    })()}
                  {isCustom ? (
                    <button className="chunky chunky-green" onClick={goHome}>
                      <HomeIcon size={18} /> Back to the farm
                    </button>
                  ) : enteringNewCounty && nextChapter ? (
                    <button className="chunky chunky-green celebrate-drive-btn" onClick={startNext}>
                      <RaccoonIcon size={19} /> Head to {nextChapter.county} <ArrowRight size={18} />
                    </button>
                  ) : upcomingLevel ? (
                    <button className="chunky chunky-green" onClick={startNext}>
                      Continue {chapter.county} <ArrowRight size={18} />
                    </button>
                  ) : (
                    <>
                      <p className="postcard-soon">
                        You&apos;ve completed Chapter One: 10 Iowa Counties! Tap any gray county on the Iowa Map to send a photo for future chapters.
                      </p>
                      <button className="chunky chunky-green" onClick={startNext}>
                        Play From Level 1 <RotateCcw size={18} />
                      </button>
                    </>
                  )}
                  {!isCustom && (
                    <button className="link-button" onClick={goHome}>
                      <HomeIcon size={15} /> Back to the farm
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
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
                roadsideSnapshot.match.countyMatched
                  ? `Spotted in ${roadsideSnapshot.match.photo.county}`
                  : 'Roadside Postcard · Iowa Road Trip'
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
