import '@fontsource/oswald/latin-600.css';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MutableRefObject,
  type ReactNode,
} from 'react';
import {
  Award,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Flame,
  Gift,
  Heart,
  Lock,
  Mail,
  MapPin,
  Play,
  Settings as SettingsIcon,
  Share2,
  ShieldCheck,
  ShoppingBasket,
  Trophy,
  Vibrate,
  Volume2,
  VolumeX,
  X,
  Home as HomeIcon,
  Plus,
  Sparkles,
  ScrollText,
  Map as MapIcon,
  RotateCcw,
  Camera,
  HeartHandshake,
  Ticket,
  Star,
} from 'lucide-react';
import { CHAPTERS, LEVELS, type Chapter, type Level } from './game';
import iowaMap from './iowa-map.json';
import { CREDITS, NeighborPostcardCard, PostcardPhoto, PostcardShareSheet, photoUrl } from './Postcard';
import {
  countyCoverageTier,
  countyPhotoCounts,
  formatCommunityCountyLabel,
  normalizeCommunityCountyKey,
  representedCountyCount,
  type CommunityPhoto,
} from './communityPhotos';
import {
  canShowCommunityPrompt,
  dismissCommunityPrompt,
} from './communityPrompts';
import {
  computeContributorStatsFromSubmissions,
  consumeNewlyEarnedBadges,
  highestBadgeForPublicAuthor,
} from './contributorBadges';
import {
  AuthorPostcardsModal,
  ContributorBadgesSection,
  CountyGalleryModal,
  HomeCountyPickerCard,
  MyPostcardsModal,
  NotificationPrefsPanel,
} from './CommunitySheets';
import { favoritePostcardIds } from './postcardFavorites';
import { resolvedThanksCount } from './neighborThanks';
import { SubmitPhotoModal } from './SubmitPhotoModal';
import { submissionService, type PhotoSubmission } from './submissions';
import {
  APP_NAME,
  APP_VERSION,
  DELETE_DATA_URL,
  EDITION_NAME,
  ENABLE_REAL_MONEY_PURCHASES,
  ENABLE_SPONSORS,
  ENABLE_SUPPORTER_PASS,
  MIDWEST_STATES,
  PRIVACY_POLICY_URL,
  TERMS_URL,
} from './brand';
import {
  trackCommunityBadgeEarned,
  trackCommunityPastWeeklyReplayed,
  trackCommunityPhotoPromptTapped,
  trackCommunityPostcardViewed,
  trackSupporterPassViewed,
} from './analytics';
import {
  getPassOfferings,
  manageSubscriptionsHint,
  purchasePass,
  restorePurchases,
  setDevMockSupporterPass,
  storeLabel,
  type PassOfferings,
  type SupporterPassPlan,
} from './billing';
import { Logo } from './Logo';
import { formatWeekRange, pastFeaturedNeighbors, type FeaturedPuzzle } from './featured';
import { DieselCan, DieselPill, useNow } from './diesel';
import { BOOSTER_ICONS, BOOSTERS, type BoosterId } from './boosters';
import { DailyRewardsButton, DailyRewardsModal } from './DailyRewardsModal';
import { OffersModal, OurIowaSponsorsPanel } from './OffersModal';
import { PopCan } from './PopCan';
import { sfx } from './sfx';
import { NeighborInviteCard } from './NeighborInviteCard';
import {
  LEADERBOARD_UNLOCK,
  OfficialRulesModal,
  PrizeClaimModal,
  RanksTab,
  ShowdownTab,
  SupporterWaterDropBadge,
  type RanksSubTab,
} from './RanksTab';
import type { PrizeAward } from './leaderboard';
import {
  buildNeighborApprovedShareText,
  buildNeighborFeaturedShareText,
  shareContent,
  shareLinkWithInvite,
  sharePostcardImageOrText,
} from './share';
import { SponsorLockup, useLiveSponsors } from './SponsorLockup';
import {
  resolvePrizePresenter,
  resolveSponsoredPuzzleFlight,
  sponsorInquiryHref,
  type LiveSponsorBundle,
} from './sponsors';
import { formatPeriodCountdown, periodResetInfo, rankForPopCans } from './xp';
import {
  chapterComplete,
  chapterOf,
  chapterProgress,
  chapterStars,
  currentLevelId,
  currentWeekKey,
  DAILY_BONUS_COINS,
  effectiveHomeCounty,
  hasFreeDailyReward,
  hasUnclaimedDailyReward,
  isWeeklyDone,
  levelById,
  levelStars,
  MAX_SHOWDOWN_TICKETS,
  POSTCARD_LEVELS,
  postcardsCollected,
  settleShowdown,
  todayDateKey,
  totalStars,
  type LeaderboardProfile,
  type PhotoXpNotice,
  type Progress,
  type Settings,
} from './progress';

export type Tab = 'shop' | 'ranks' | 'home' | 'postcards' | 'showdown';

export const WELCOME_INTRO_FEATURE = 'welcome-intro';

const HARVEST_COIN_IMPACT_MS = 480;
const HARVEST_POPCAN_IMPACT_MS = 740;
const HARVEST_EXTRA_IMPACT_MS = 960;
const HARVEST_POSTCARD_OPEN_MS = 1950;
const HARVEST_COMPLETE_MS = 2550;

export interface HomeHarvestDrop {
  id: number;
  levelTitle: string;
  stars: 2 | 3;
  coinsBefore: number;
  coinsEarned: number;
  popCansBefore: number;
  popCansEarned: number;
  postcardsBefore: number;
  postcardsEarned: number;
  dieselBefore: number;
  dieselEarned: number;
  bonusBooster?: BoosterId | null;
  unlockedPostcardLevel?: Level | null;
  milestone?: boolean;
}

/* ---------- shared bits ---------- */

function Coin({ size = 26 }: { size?: number }) {
  return (
    <svg className="coin" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="17" r="14" fill="#c98a12" />
      <circle cx="16" cy="15" r="14" fill="#ffc83a" />
      <circle cx="16" cy="15" r="10.5" fill="#ffdb6e" stroke="#e7a51b" strokeWidth="1.5" />
      <path d="M16 8.5l2 4.3 4.6.5-3.4 3.1 1 4.6L16 18.6l-4.2 2.4 1-4.6-3.4-3.1 4.6-.5z" fill="#f2a516" />
    </svg>
  );
}

function CoinPill({
  coins,
  initialFromCoins,
  rollupDelayMs = 0,
  onAdd,
}: {
  coins: number;
  initialFromCoins?: number;
  rollupDelayMs?: number;
  onAdd?: () => void;
}) {
  const startFrom =
    initialFromCoins !== undefined && initialFromCoins < coins ? initialFromCoins : coins;
  const [displayed, setDisplayed] = useState(startFrom);
  const [rolling, setRolling] = useState(false);
  const [gainPop, setGainPop] = useState<number | null>(null);
  const displayedRef = useRef(startFrom);
  displayedRef.current = displayed;
  const delayRef = useRef(rollupDelayMs);
  delayRef.current = rollupDelayMs;

  useEffect(() => {
    const from = displayedRef.current;
    if (coins === from) return undefined;
    if (coins < from) {
      setDisplayed(coins);
      setRolling(false);
      setGainPop(null);
      return undefined;
    }

    const delta = coins - from;
    const waitMs = Math.max(0, delayRef.current);
    let raf = 0;
    let fadeTimer = 0;

    const beginRollup = () => {
      const duration = sfx.playCoinCascade(delta);
      setRolling(true);
      setGainPop(delta);
      const startTime = performance.now();

      const step = (now: number) => {
        const t = Math.min(1, (now - startTime) / duration);
        // Cubic ease-out so the counter ticks briskly and lands cleanly on the jackpot bell chord.
        const eased = 1 - Math.pow(1 - t, 3);
        const next = Math.round(from + delta * eased);
        setDisplayed(next);
        if (t < 1) {
          raf = window.requestAnimationFrame(step);
        } else {
          setDisplayed(coins);
          setRolling(false);
          fadeTimer = window.setTimeout(() => setGainPop(null), 700);
        }
      };
      raf = window.requestAnimationFrame(step);
    };

    const startTimer = window.setTimeout(beginRollup, waitMs);

    return () => {
      window.clearTimeout(startTimer);
      window.clearTimeout(fadeTimer);
      window.cancelAnimationFrame(raf);
    };
  }, [coins]);

  return (
    <button
      data-reward-target="coins"
      className={`coin-pill ${rolling ? 'is-rolling' : ''}`}
      onClick={onAdd}
      aria-label={`${coins} coins. Open shop.`}
    >
      <Coin />
      <b>{displayed.toLocaleString()}</b>
      {onAdd && (
        <span className="coin-plus">
          <Plus size={11} strokeWidth={4} />
        </span>
      )}
      {gainPop !== null && gainPop > 0 && (
        <span className="hud-gain-pop hud-gain-coins" aria-hidden="true">
          +{gainPop}
        </span>
      )}
    </button>
  );
}

interface FlightTargetCoords {
  originX: number;
  originY: number;
  coins?: { x: number; y: number };
  popcans?: { x: number; y: number };
  postcards?: { x: number; y: number };
  diesel?: { x: number; y: number };
  shop?: { x: number; y: number };
}

function HomeHarvestFlight({
  drop,
  onDone,
}: {
  drop: HomeHarvestDrop;
  onDone?: () => void;
}) {
  const layerRef = useRef<HTMLDivElement | null>(null);
  const originRef = useRef<HTMLDivElement | null>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const [coords, setCoords] = useState<FlightTargetCoords | null>(null);

  useLayoutEffect(() => {
    const layerEl = layerRef.current;
    const originEl = originRef.current;
    const root = layerEl?.parentElement;
    if (!root || !originEl) return undefined;

    const measure = () => {
      const rootRect = root.getBoundingClientRect();
      const originRect = originEl.getBoundingClientRect();
      const originX = originRect.left - rootRect.left + originRect.width / 2;
      const originY = originRect.top - rootRect.top + originRect.height / 2;

      const centerOf = (targetName: string): { x: number; y: number } | undefined => {
        const el = root.querySelector<HTMLElement>(`[data-reward-target="${targetName}"]`);
        if (!el) return undefined;
        const rect = el.getBoundingClientRect();
        return {
          x: rect.left - rootRect.left + rect.width / 2,
          y: rect.top - rootRect.top + rect.height / 2,
        };
      };

      setCoords({
        originX,
        originY,
        coins: centerOf('coins'),
        popcans: centerOf('popcans'),
        postcards: centerOf('postcards'),
        diesel: centerOf('diesel'),
        shop: centerOf('shop'),
      });
    };

    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [drop.id]);

  useEffect(() => {
    const doneTimer = window.setTimeout(() => {
      onDoneRef.current?.();
    }, HARVEST_COMPLETE_MS);
    return () => window.clearTimeout(doneTimer);
  }, [drop.id]);

  const coinTokenCount = drop.coinsEarned > 0 ? Math.min(8, Math.max(5, Math.ceil(drop.coinsEarned / 6))) : 0;
  const popCanTokenCount = drop.popCansEarned > 0 ? Math.min(7, Math.max(5, Math.ceil(drop.popCansEarned / 30))) : 0;
  const dieselTokenCount = drop.dieselEarned > 0 ? Math.min(4, drop.dieselEarned) : 0;
  const BoosterIcon = drop.bonusBooster ? BOOSTER_ICONS[drop.bonusBooster] : null;

  return (
    <div ref={layerRef} className="home-harvest-layer" aria-live="polite">
      <div ref={originRef} className="harvest-origin-card">
        <span className="harvest-origin-stars" aria-hidden="true">
          {[1, 2, 3].map((starIdx) => (
            <Star
              key={starIdx}
              size={16}
              className={starIdx <= drop.stars ? 'is-lit' : 'is-dim'}
              fill={starIdx <= drop.stars ? '#ffd23f' : 'rgba(255, 255, 255, 0.22)'}
            />
          ))}
        </span>
        <strong className="harvest-origin-title">{drop.levelTitle}</strong>
        {(drop.coinsEarned > 0 ||
          drop.popCansEarned > 0 ||
          drop.dieselEarned > 0 ||
          drop.postcardsEarned > 0 ||
          Boolean(drop.bonusBooster)) && (
          <div className="harvest-origin-chips">
            {drop.coinsEarned > 0 && (
              <span className="harvest-chip harvest-chip-coins">
                <Coin size={16} /> +{drop.coinsEarned}
              </span>
            )}
            {drop.popCansEarned > 0 && (
              <span className="harvest-chip harvest-chip-popcans">
                <PopCan size={14} /> +{drop.popCansEarned}
              </span>
            )}
            {drop.dieselEarned > 0 && (
              <span className="harvest-chip harvest-chip-diesel">
                <DieselCan size={15} /> +{drop.dieselEarned}
              </span>
            )}
            {drop.postcardsEarned > 0 && (
              <span className="harvest-chip harvest-chip-postcard">
                <Mail size={14} /> +{drop.postcardsEarned}
              </span>
            )}
            {BoosterIcon && (
              <span className="harvest-chip harvest-chip-booster">
                <span className="harvest-chip-booster-icon">
                  <BoosterIcon />
                </span>
                +1
              </span>
            )}
          </div>
        )}
      </div>

      {coords && coords.coins &&
        Array.from({ length: coinTokenCount }, (_, idx) => {
          const spread = (idx - (coinTokenCount - 1) / 2) * 15;
          const arcLift = -18 - (idx % 3) * 10;
          return (
            <span
              key={`coin-${idx}`}
              className="harvest-fly-token"
              style={
                {
                  left: `${coords.originX}px`,
                  top: `${coords.originY}px`,
                  '--burst-x': `${spread}px`,
                  '--burst-y': `${arcLift}px`,
                  '--end-x': `${coords.coins!.x - coords.originX}px`,
                  '--end-y': `${coords.coins!.y - coords.originY}px`,
                  '--fly-delay': `${60 + idx * 46}ms`,
                  '--fly-dur': '500ms',
                } as CSSProperties
              }
              aria-hidden="true"
            >
              <Coin size={24} />
            </span>
          );
        })}

      {coords && coords.popcans &&
        Array.from({ length: popCanTokenCount }, (_, idx) => {
          const spread = (idx - (popCanTokenCount - 1) / 2) * 16;
          const arcLift = -14 - (idx % 2) * 12;
          return (
            <span
              key={`popcan-${idx}`}
              className="harvest-fly-token"
              style={
                {
                  left: `${coords.originX}px`,
                  top: `${coords.originY}px`,
                  '--burst-x': `${spread}px`,
                  '--burst-y': `${arcLift}px`,
                  '--end-x': `${coords.popcans!.x - coords.originX}px`,
                  '--end-y': `${coords.popcans!.y - coords.originY}px`,
                  '--fly-delay': `${300 + idx * 50}ms`,
                  '--fly-dur': '520ms',
                } as CSSProperties
              }
              aria-hidden="true"
            >
              <PopCan size={20} />
            </span>
          );
        })}

      {coords && coords.diesel &&
        Array.from({ length: dieselTokenCount }, (_, idx) => {
          const spread = (idx - (dieselTokenCount - 1) / 2) * 18;
          return (
            <span
              key={`diesel-${idx}`}
              className="harvest-fly-token"
              style={
                {
                  left: `${coords.originX}px`,
                  top: `${coords.originY}px`,
                  '--burst-x': `${20 + spread}px`,
                  '--burst-y': '-20px',
                  '--end-x': `${coords.diesel!.x - coords.originX}px`,
                  '--end-y': `${coords.diesel!.y - coords.originY}px`,
                  '--fly-delay': `${520 + idx * 65}ms`,
                  '--fly-dur': '520ms',
                } as CSSProperties
              }
              aria-hidden="true"
            >
              <DieselCan size={24} />
            </span>
          );
        })}

      {coords && coords.postcards && drop.postcardsEarned > 0 && (
        <span
          className="harvest-fly-token harvest-fly-postcard"
          style={
            {
              left: `${coords.originX}px`,
              top: `${coords.originY}px`,
              '--burst-x': '0px',
              '--burst-y': '-26px',
              '--end-x': `${coords.postcards.x - coords.originX}px`,
              '--end-y': `${coords.postcards.y - coords.originY}px`,
              '--fly-delay': '520ms',
              '--fly-dur': '540ms',
            } as CSSProperties
          }
          aria-hidden="true"
        >
          <Mail size={20} />
        </span>
      )}

      {coords && coords.shop && BoosterIcon && (
        <span
          className="harvest-fly-token harvest-fly-booster"
          style={
            {
              left: `${coords.originX}px`,
              top: `${coords.originY}px`,
              '--burst-x': '-24px',
              '--burst-y': '18px',
              '--end-x': `${coords.shop.x - coords.originX}px`,
              '--end-y': `${coords.shop.y - coords.originY}px`,
              '--fly-delay': '540ms',
              '--fly-dur': '560ms',
            } as CSSProperties
          }
          aria-hidden="true"
        >
          <BoosterIcon />
        </span>
      )}
    </div>
  );
}

function DailyRibbonBadge({ done, featured }: { done: boolean; featured: boolean }) {
  const rosettePoints = Array.from({ length: 28 }, (_, i) => {
    const angle = (i * Math.PI) / 14 - Math.PI / 2;
    const radius = i % 2 === 0 ? 27.5 : 23.2;
    const x = (32 + Math.cos(angle) * radius).toFixed(2);
    const y = (29 + Math.sin(angle) * radius).toFixed(2);
    return `${x},${y}`;
  }).join(' ');

  return (
    <svg className="daily-rosette-svg" viewBox="0 0 64 68" aria-hidden="true">
      <defs>
        <linearGradient id="dailyRibbonTail" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={done ? '#3fb03a' : '#d84335'} />
          <stop offset="100%" stopColor={done ? '#236f28' : '#98231a'} />
        </linearGradient>
        <linearGradient id="dailyGoldSeal" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={done ? '#c6f6be' : '#fff09c'} />
          <stop offset="55%" stopColor={done ? '#6fd466' : '#ffc938'} />
          <stop offset="100%" stopColor={done ? '#3aa236' : '#da8a12'} />
        </linearGradient>
      </defs>
      {/* County Fair twin ribbon tails */}
      <path
        d="M 20 45 L 13 65 L 22 60 L 27 66 L 29 47 Z"
        fill="url(#dailyRibbonTail)"
        stroke="#fffaf0"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M 44 45 L 51 65 L 42 60 L 37 66 L 35 47 Z"
        fill="url(#dailyRibbonTail)"
        stroke="#fffaf0"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      {/* 14-petal golden harvest rosette */}
      <polygon
        points={rosettePoints}
        fill="url(#dailyGoldSeal)"
        stroke={done ? '#1e6423' : '#965307'}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <circle
        cx="32"
        cy="29"
        r="19"
        fill={done ? '#eefce9' : '#fffaf0'}
        stroke={done ? '#45af40' : '#d68a18'}
        strokeWidth="1.8"
      />
      {/* Crisp country calendar page */}
      <rect
        x="20"
        y="18"
        width="24"
        height="22"
        rx="4"
        fill="#ffffff"
        stroke={done ? '#2a7f2c' : '#8c4b14'}
        strokeWidth="1.8"
      />
      <path
        d="M 20 22 A 4 4 0 0 1 24 18 H 40 A 4 4 0 0 1 44 22 V 25.5 H 20 Z"
        fill={done ? '#3fb03a' : '#d64233'}
      />
      {/* Calendar binder rings */}
      <rect x="24.5" y="15.2" width="3" height="5.4" rx="1.5" fill="#5c3312" />
      <rect x="36.5" y="15.2" width="3" height="5.4" rx="1.5" fill="#5c3312" />
      {done ? (
        <path
          d="M 26.2 32.5 L 30.3 36.4 L 38.2 28.2"
          fill="none"
          stroke="#2f9431"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <path
          d="M 32 26.8 L 33.7 30.4 L 37.7 30.9 L 34.8 33.6 L 35.5 37.5 L 32 35.6 L 28.5 37.5 L 29.2 33.6 L 26.3 30.9 L 30.3 30.4 Z"
          fill={featured ? '#e5483d' : '#f2a516'}
          stroke={featured ? '#9e261d' : '#a86408'}
          strokeWidth="1"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

/* ---------- home scene (cozy Midwest picnic basket, sweet corn & grounded raccoon mascot) ---------- */

function MascotTractor({
  hasSupporterPass = false,
  zipNonce = 0,
}: {
  hasSupporterPass?: boolean;
  /** Incremented when the player taps the raccoon so it gives a joyful bounce and wave. */
  zipNonce?: number;
}) {
  const bodyBounceRef = useRef<SVGGElement | null>(null);
  const shadowRef = useRef<SVGEllipseElement | null>(null);
  const waveArmRef = useRef<SVGGElement | null>(null);
  const tailRef = useRef<SVGGElement | null>(null);
  const headTiltRef = useRef<SVGGElement | null>(null);
  const celebrateUntilRef = useRef(0);

  useEffect(() => {
    if (zipNonce > 0) {
      celebrateUntilRef.current = performance.now() + 950;
    }
  }, [zipNonce]);

  useEffect(() => {
    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion) return undefined;

    let rafId = 0;
    const tick = (now: number) => {
      const t = now * 0.001;
      const celebLeft = Math.max(0, celebrateUntilRef.current - now) / 950;
      const celebWave = celebLeft > 0 ? Math.sin((1 - celebLeft) * Math.PI * 3) * celebLeft : 0;

      // Grounded cozy idle squash-and-stretch bounce anchored firmly at feet (y=168).
      const breath = Math.sin(t * 2.6);
      const sx = 1 + breath * 0.018 - celebWave * 0.04;
      const sy = 1 - breath * 0.02 + celebWave * 0.045;
      const hopY = celebLeft > 0 ? -Math.abs(Math.sin((1 - celebLeft) * Math.PI * 2)) * 5.5 * celebLeft : 0;

      if (bodyBounceRef.current) {
        bodyBounceRef.current.setAttribute(
          'transform',
          `translate(174 ${(168 + hopY).toFixed(2)}) scale(${sx.toFixed(4)} ${sy.toFixed(4)}) translate(-174 -168)`,
        );
      }

      if (shadowRef.current) {
        const shadowScale = 1 - Math.abs(hopY) * 0.025 + breath * 0.015;
        shadowRef.current.setAttribute('rx', (34 * shadowScale).toFixed(2));
        shadowRef.current.setAttribute('opacity', (0.26 - Math.abs(hopY) * 0.012).toFixed(3));
      }

      // Friendly wave on the raised right arm (extra lively when tapped).
      if (waveArmRef.current) {
        const waveFreq = celebLeft > 0 ? 15 : 4.2;
        const waveAmp = celebLeft > 0 ? 16 : 9.5;
        const waveDeg = Math.sin(t * waveFreq) * waveAmp - 4;
        waveArmRef.current.setAttribute('transform', `rotate(${waveDeg.toFixed(2)} 195 117)`);
      }

      // Cozy ringed tail sway behind the body.
      if (tailRef.current) {
        const tailFreq = celebLeft > 0 ? 11 : 2.3;
        const tailDeg = Math.sin(t * tailFreq) * (celebLeft > 0 ? 13 : 6.5);
        tailRef.current.setAttribute('transform', `rotate(${tailDeg.toFixed(2)} 150 144)`);
      }

      // Subtle cheerful head tilt.
      if (headTiltRef.current) {
        const headDeg = Math.sin(t * 1.9 + 0.6) * 2.4 + celebWave * 4.5;
        headTiltRef.current.setAttribute('transform', `rotate(${headDeg.toFixed(2)} 174 102)`);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const vestTop = hasSupporterPass ? '#38bdf8' : '#2f7de8';
  const vestBot = hasSupporterPass ? '#0284c7' : '#1d56b8';
  const vestStroke = hasSupporterPass ? '#0c4a6e' : '#14387a';
  const bandanaFill = hasSupporterPass ? '#0ea5e9' : '#dc2626';
  const bandanaStroke = hasSupporterPass ? '#075985' : '#7f1d1d';

  return (
    <svg
      className="mascot"
      viewBox="0 0 340 185"
      role="img"
      aria-label="Cozy Midwest raccoon waving beside a woven picnic basket and prairie wildflowers"
    >
      <defs>
        <linearGradient id="homeWickerBody" x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0%" stopColor="#f3c47c" />
          <stop offset="55%" stopColor="#d49348" />
          <stop offset="100%" stopColor="#995823" />
        </linearGradient>
        <linearGradient id="homeWickerLid" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f6cc89" />
          <stop offset="100%" stopColor="#bd7b35" />
        </linearGradient>
        <linearGradient id="homeCornCob" x1="0.2" y1="0.1" x2="0.85" y2="0.9">
          <stop offset="0%" stopColor="#fff282" />
          <stop offset="42%" stopColor="#ffc524" />
          <stop offset="85%" stopColor="#e68d0d" />
          <stop offset="100%" stopColor="#c46b06" />
        </linearGradient>
        <linearGradient id="homeCornHusk" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#85e056" />
          <stop offset="55%" stopColor="#4bae2d" />
          <stop offset="100%" stopColor="#28731a" />
        </linearGradient>
        <radialGradient id="homeRacHead" cx="38%" cy="30%" r="68%">
          <stop offset="0%" stopColor="#cbc5bd" />
          <stop offset="52%" stopColor="#9c968e" />
          <stop offset="100%" stopColor="#6f6962" />
        </radialGradient>
        <linearGradient id="homeRacVest" x1="0.2" y1="0" x2="0.85" y2="1">
          <stop offset="0%" stopColor={vestTop} />
          <stop offset="100%" stopColor={vestBot} />
        </linearGradient>
        <pattern id="homeGingham" width="8" height="8" patternUnits="userSpaceOnUse">
          <rect width="8" height="8" fill="#fff7ed" />
          <rect width="4" height="8" fill="rgba(220, 38, 38, 0.45)" />
          <rect width="8" height="4" fill="rgba(220, 38, 38, 0.45)" />
        </pattern>
      </defs>

      {/* Stationary ground shadows under the picnic basket, sweet corn, clover & wildflowers */}
      <ellipse cx="56" cy="170" rx="44" ry="7" fill="rgba(52, 28, 8, 0.25)" />
      <ellipse cx="118" cy="168" rx="14" ry="3.4" fill="rgba(52, 28, 8, 0.16)" />
      <ellipse cx="274" cy="169" rx="52" ry="6.8" fill="rgba(52, 28, 8, 0.22)" />

      {/* Grounded shadow anchored directly beneath the raccoon mascot's feet */}
      <ellipse ref={shadowRef} cx="174" cy="170" rx="34" ry="6.2" fill="rgba(52, 28, 8, 0.26)" />

      {/* ---------- Cozy Woven Picnic Basket + Tucked Ears of Sweet Corn (Left of Fence) ---------- */}
      <g transform="translate(14 96)">
        {/* Arched wicker handle behind lid */}
        <path
          d="M17 30 C17 3 63 3 63 30"
          fill="none"
          stroke="#5c3415"
          strokeWidth="6.4"
          strokeLinecap="round"
        />
        <path
          d="M17 30 C17 3 63 3 63 30"
          fill="none"
          stroke="#d49348"
          strokeWidth="3.8"
          strokeLinecap="round"
        />
        <path
          d="M19 25 C20 8 44 5 52 12"
          fill="none"
          stroke="rgba(255, 240, 210, 0.72)"
          strokeWidth="1.3"
          strokeLinecap="round"
        />

        {/* Hinged woven lid slightly lifted, with red-and-white gingham cloth peeking out */}
        <path
          d="M9 32 Q40 20 71 32 L68 38 Q40 31 12 38 Z"
          fill="url(#homeWickerLid)"
          stroke="#5c3415"
          strokeWidth="2.1"
          strokeLinejoin="round"
        />
        {/* Red-and-white gingham cloth billowing from under the lid */}
        <path
          d="M9 34 Q18 24 31 29 Q42 22 52 29 Q63 25 71 34 L69 40 H11 Z"
          fill="url(#homeGingham)"
          stroke="#7f1d1d"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* Plump tapered woven wicker basket body */}
        <path
          d="M9 36 H71 L65 69 Q64 73 59 73 H21 Q16 73 15 69 Z"
          fill="url(#homeWickerBody)"
          stroke="#5c3415"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        {/* Interlaced horizontal & vertical wicker weave lines */}
        <g stroke="#7a431b" strokeWidth="1.3" opacity="0.55" strokeLinecap="round">
          <line x1="12" y1="45" x2="68" y2="45" />
          <line x1="13.5" y1="53.5" x2="66.5" y2="53.5" />
          <line x1="15" y1="62" x2="65" y2="62" />
          <line x1="23" y1="37" x2="25" y2="71" />
          <line x1="34" y1="37" x2="35" y2="71" />
          <line x1="46" y1="37" x2="45" y2="71" />
          <line x1="57" y1="37" x2="55" y2="71" />
        </g>
        {/* Top-left glossy clay-style sheen on wicker */}
        <ellipse cx="26" cy="50" rx="9" ry="5.5" transform="rotate(-18 26 50)" fill="rgba(255, 250, 232, 0.34)" />

        {/* Braided rim */}
        <rect x="6" y="33" width="68" height="7.5" rx="3.7" fill="#c7833a" stroke="#5c3415" strokeWidth="2" />
        <path
          d="M11 35.5 H52"
          stroke="rgba(255, 238, 206, 0.65)"
          strokeWidth="1.3"
          strokeLinecap="round"
        />

        {/* Triangular red-and-white gingham cloth corner draped over front-left rim */}
        <path
          d="M12 39 Q21 43 32 42 L23 56 Z"
          fill="url(#homeGingham)"
          stroke="#7f1d1d"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* Leather latch straps + golden brass buckles */}
        <g>
          <rect x="47" y="39" width="5.2" height="14.5" rx="1.8" fill="#7c2d12" stroke="#431407" strokeWidth="1.2" />
          <rect x="47.8" y="47.5" width="3.6" height="3.2" rx="0.8" fill="#fbbf24" stroke="#78350f" strokeWidth="0.9" />
          <rect x="57.5" y="39" width="5.2" height="14.5" rx="1.8" fill="#7c2d12" stroke="#431407" strokeWidth="1.2" />
          <rect x="58.3" y="47.5" width="3.6" height="3.2" rx="0.8" fill="#fbbf24" stroke="#78350f" strokeWidth="0.9" />
        </g>

        {/* Two glossy golden ears of Iowa Sweet Corn tucked beside the picnic basket */}
        <g transform="translate(65 38) rotate(12)">
          <path
            d="M10 3 C14 3 16.5 8 16.5 16 C16.5 23 14.5 29 10 30 C5.5 29 3.5 23 3.5 16 C3.5 8 6 3 10 3 Z"
            fill="url(#homeCornCob)"
            stroke="#5c3108"
            strokeWidth="1.6"
          />
          <g stroke="#c8730a" strokeWidth="0.9" opacity="0.72" fill="none">
            <line x1="7.5" y1="6" x2="7.5" y2="25" />
            <line x1="12.5" y1="6" x2="12.5" y2="25" />
            <path d="M4.5 11 Q10 12.6 15.5 11 M4.2 17 Q10 18.6 15.8 17 M5 23 Q10 24.4 15 23" />
          </g>
          <ellipse cx="7.4" cy="9" rx="1.3" ry="2.2" fill="rgba(255,255,255,0.72)" />
          <path d="M10 33 C5 32 1.5 26 1 18 C4.5 19.5 7.5 23 9.5 29 Z" fill="url(#homeCornHusk)" stroke="#1f5414" strokeWidth="1.4" strokeLinejoin="round" />
          <path d="M10 33 C15 32 18.5 26 19 18 C15.5 19.5 12.5 23 10.5 29 Z" fill="url(#homeCornHusk)" stroke="#1f5414" strokeWidth="1.4" strokeLinejoin="round" />
        </g>
        <g transform="translate(74 44) rotate(26) scale(0.84)">
          <path
            d="M10 3 C14 3 16.5 8 16.5 16 C16.5 23 14.5 29 10 30 C5.5 29 3.5 23 3.5 16 C3.5 8 6 3 10 3 Z"
            fill="url(#homeCornCob)"
            stroke="#5c3108"
            strokeWidth="1.7"
          />
          <g stroke="#c8730a" strokeWidth="0.95" opacity="0.72" fill="none">
            <line x1="7.5" y1="6" x2="7.5" y2="25" />
            <line x1="12.5" y1="6" x2="12.5" y2="25" />
            <path d="M4.5 11 Q10 12.6 15.5 11 M4.2 17 Q10 18.6 15.8 17 M5 23 Q10 24.4 15 23" />
          </g>
          <path d="M10 33 C5 32 1.5 26 1 18 C4.5 19.5 7.5 23 9.5 29 Z" fill="url(#homeCornHusk)" stroke="#1f5414" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M10 33 C15 32 18.5 26 19 18 C15.5 19.5 12.5 23 10.5 29 Z" fill="url(#homeCornHusk)" stroke="#1f5414" strokeWidth="1.5" strokeLinejoin="round" />
        </g>

        {/* Grounded grass tufts flanking the picnic basket */}
        <path
          d="M6 74 Q3 65 0 61 M10 74 Q11 65 15 61 M72 74 Q76 66 82 63"
          stroke="#35822b"
          strokeWidth="2.6"
          strokeLinecap="round"
          fill="none"
        />
      </g>

      {/* ---------- Left Sweet Pink Prairie Clover ---------- */}
      <g className="meadow-sway meadow-sway-1" style={{ transformOrigin: '118px 168px' }}>
        <path d="M118 168 Q115 150 118 130" stroke="#35822b" strokeWidth="3.4" strokeLinecap="round" fill="none" />
        <ellipse cx="110" cy="154" rx="7" ry="4" transform="rotate(-24 110 154)" fill="#49a838" />
        <ellipse cx="126" cy="151" rx="7" ry="4" transform="rotate(24 126 151)" fill="#49a838" />
        <circle cx="118" cy="127" r="9.5" fill="#ec4899" stroke="#9d174d" strokeWidth="1.6" />
        <circle cx="114.5" cy="124" r="5.2" fill="#f472b6" />
        <circle cx="121.5" cy="125" r="4.6" fill="#f9a8d4" opacity="0.85" />
        <circle cx="118" cy="121.5" r="3.4" fill="#fbcfe8" opacity="0.85" />
      </g>

      {/* ---------- Right Iowa Prairie Wildflower Patch (3 Blossoms + Lush Foliage) ---------- */}
      <g>
        <path
          d="M224 170 Q216 146 210 132 M258 170 Q256 142 262 124 M296 170 Q302 146 312 134 M322 170 Q328 154 333 144"
          stroke="#2f7d28"
          strokeWidth="3"
          strokeLinecap="round"
          fill="none"
        />

        {/* 1. Golden Black-Eyed Susan */}
        <g className="meadow-sway meadow-sway-2" style={{ transformOrigin: '240px 169px' }}>
          <path d="M242 169 Q234 142 238 112" stroke="#3b8c2e" strokeWidth="3.8" strokeLinecap="round" fill="none" />
          <ellipse cx="229" cy="146" rx="9" ry="4.4" transform="rotate(-28 229 146)" fill="#4cb03c" />
          <ellipse cx="247" cy="140" rx="8.5" ry="4.2" transform="rotate(25 247 140)" fill="#4cb03c" />
          <g transform="translate(238 110)">
            {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
              <ellipse
                key={deg}
                cx="10.5"
                cy="0"
                rx="7.5"
                ry="3.6"
                transform={`rotate(${deg})`}
                fill="#facc15"
                stroke="#ca8a04"
                strokeWidth="1.1"
              />
            ))}
            <circle cx="0" cy="0" r="6.2" fill="#451a03" stroke="#290f02" strokeWidth="1.3" />
            <circle cx="-1.8" cy="-1.6" r="1.4" fill="#f59e0b" opacity="0.85" />
          </g>
        </g>

        {/* 2. Tall Purple Prairie Coneflower */}
        <g className="meadow-sway meadow-sway-3" style={{ transformOrigin: '276px 170px' }}>
          <path d="M275 170 Q282 136 278 98" stroke="#2f7d28" strokeWidth="4" strokeLinecap="round" fill="none" />
          <ellipse cx="268" cy="138" rx="10" ry="4.6" transform="rotate(-24 268 138)" fill="#4cb03c" />
          <ellipse cx="288" cy="132" rx="9.5" ry="4.5" transform="rotate(24 288 132)" fill="#4cb03c" />
          <g transform="translate(278 96)">
            {[-62, -38, -14, 14, 38, 62].map((deg, idx) => (
              <ellipse
                key={idx}
                cx="0"
                cy="10.5"
                rx="3.8"
                ry="9.2"
                transform={`rotate(${deg})`}
                fill="#c084fc"
                stroke="#7e22ce"
                strokeWidth="1.1"
              />
            ))}
            <ellipse cx="0" cy="-1.5" rx="7.2" ry="6.2" fill="#ea580c" stroke="#7c2d12" strokeWidth="1.4" />
            <circle cx="-2.2" cy="-3" r="1.3" fill="#fde047" />
            <circle cx="2" cy="-2.2" r="1.2" fill="#fde047" />
          </g>
        </g>

        {/* 3. Prairie Daisy */}
        <g className="meadow-sway meadow-sway-1" style={{ transformOrigin: '304px 169px' }}>
          <path d="M303 169 Q310 150 308 130" stroke="#3b8c2e" strokeWidth="3.5" strokeLinecap="round" fill="none" />
          <ellipse cx="316" cy="152" rx="8" ry="4" transform="rotate(28 316 152)" fill="#4cb03c" />
          <g transform="translate(308 128)">
            {[0, 51, 102, 153, 204, 255, 306].map((deg) => (
              <ellipse
                key={deg}
                cx="8.5"
                cy="0"
                rx="6.2"
                ry="3.2"
                transform={`rotate(${deg})`}
                fill="#fffbeb"
                stroke="#d97706"
                strokeWidth="1"
              />
            ))}
            <circle cx="0" cy="0" r="5" fill="#f59e0b" stroke="#92400e" strokeWidth="1.2" />
          </g>
        </g>
      </g>

      {/* ---------- Cheerful Grounded Midwest Raccoon Mascot (Center Grass, Cozy Idle Bounce & Wave) ---------- */}
      <g ref={bodyBounceRef}>
        {/* Fluffy ringed tail wagging cleanly behind the left hip */}
        <g ref={tailRef}>
          <path
            d="M152 151 C124 156 112 138 124 123 C133 112 146 121 153 139 Z"
            fill="#9e9890"
            stroke="#2c221b"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path d="M123 131 Q134 128 144 134" stroke="#2d2520" strokeWidth="5.6" strokeLinecap="round" fill="none" />
          <path d="M123 144 Q135 142 146 146" stroke="#2d2520" strokeWidth="5.6" strokeLinecap="round" fill="none" />
          <ellipse cx="127" cy="123" rx="5.2" ry="3.1" transform="rotate(-32 127 123)" fill="#2d2520" />
        </g>

        {/* Grounded paws planted firmly on the grass */}
        <ellipse cx="161" cy="164.5" rx="11.5" ry="6.2" fill="#3a3029" stroke="#2c221b" strokeWidth="2.2" />
        <ellipse cx="187" cy="164.5" rx="11.5" ry="6.2" fill="#3a3029" stroke="#2c221b" strokeWidth="2.2" />
        <ellipse cx="158" cy="162.8" rx="3.4" ry="1.4" fill="rgba(255,255,255,0.22)" />
        <ellipse cx="184" cy="162.8" rx="3.4" ry="1.4" fill="rgba(255,255,255,0.22)" />

        {/* Plump warm-grey clay raccoon torso */}
        <ellipse cx="174" cy="135" rx="28" ry="30" fill="#9a948c" stroke="#2c221b" strokeWidth="2.6" />
        <ellipse cx="174" cy="142" rx="17.5" ry="19" fill="#dfd9d0" />

        {/* Cozy stitched road-trip vest (Clean Water sky-blue flair when supporter pass is active) */}
        <path
          d="M148 117 Q174 110 200 117 C203 134 201 146 196 152 Q184 155 182 146 V121 H166 V146 Q164 155 152 152 C147 146 145 134 148 117 Z"
          fill="url(#homeRacVest)"
          stroke={vestStroke}
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <path
          d="M153 121 V147 M195 121 V147"
          stroke="rgba(255,255,255,0.42)"
          strokeWidth="1.4"
          strokeDasharray="3 3"
          strokeLinecap="round"
        />
        {hasSupporterPass && (
          <path
            d="M190 128 C190 128 193.2 132 193.2 134.1 A3.2 3.2 0 1 1 186.8 134.1 C186.8 132 190 128 190 128 Z"
            fill="#e0f2fe"
            stroke="#075985"
            strokeWidth="1.1"
          />
        )}

        {/* Friendly Midwest bandana around neck */}
        <path
          d="M152 108 Q174 119 196 108 L184 123 Q174 129 164 123 Z"
          fill={bandanaFill}
          stroke={bandanaStroke}
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <circle cx="174" cy="119.5" r="2.2" fill="rgba(255,255,255,0.6)" />

        {/* Left arm resting cheerfully on its hip */}
        <g>
          <path
            d="M150 119 C139 125 140 138 151 141"
            fill="none"
            stroke="#2c221b"
            strokeWidth="11.5"
            strokeLinecap="round"
          />
          <path
            d="M150 119 C139 125 140 138 151 141"
            fill="none"
            stroke="#9a948c"
            strokeWidth="7.5"
            strokeLinecap="round"
          />
          <circle cx="152" cy="141" r="5.5" fill="#3a3029" stroke="#2c221b" strokeWidth="1.8" />
        </g>

        {/* Raised right arm giving a friendly Midwest wave */}
        <g ref={waveArmRef}>
          <path
            d="M196 118 C208 112 214 102 214 91"
            fill="none"
            stroke="#2c221b"
            strokeWidth="11.5"
            strokeLinecap="round"
          />
          <path
            d="M196 118 C208 112 214 102 214 91"
            fill="none"
            stroke="#9a948c"
            strokeWidth="7.5"
            strokeLinecap="round"
          />
          <ellipse cx="214" cy="88" rx="6.5" ry="6.2" fill="#3a3029" stroke="#2c221b" strokeWidth="1.8" />
          <circle cx="212" cy="86.2" r="1.4" fill="rgba(255,255,255,0.28)" />
        </g>

        {/* Adorable rounded clay-toy raccoon head */}
        <g ref={headTiltRef}>
          {/* Cute pointed/rounded ears */}
          <path d="M148 72 L144 48 L166 59 Z" fill="#736d66" stroke="#2c221b" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M151 67 L149 55 L162 61 Z" fill="#f3d6c6" />
          <path d="M200 72 L204 48 L182 59 Z" fill="#736d66" stroke="#2c221b" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M197 67 L199 55 L186 61 Z" fill="#f3d6c6" />

          {/* Plump rounded head dome */}
          <ellipse cx="174" cy="84" rx="33" ry="27.5" fill="url(#homeRacHead)" stroke="#2c221b" strokeWidth="2.6" />
          {/* Glossy top-left toy highlight */}
          <ellipse cx="163" cy="67" rx="13" ry="5.5" transform="rotate(-14 163 67)" fill="rgba(255, 255, 255, 0.34)" />

          {/* Soft cream cheek mask & snout base */}
          <path
            d="M144 90 Q174 114 204 90 Q190 81 174 83 Q158 81 144 90 Z"
            fill="#f8f3eb"
          />

          {/* Classic dark espresso-charcoal bandit eye mask */}
          <ellipse cx="160" cy="81" rx="12.5" ry="9.2" transform="rotate(-14 160 81)" fill="#2d2520" />
          <ellipse cx="188" cy="81" rx="12.5" ry="9.2" transform="rotate(14 188 81)" fill="#2d2520" />

          {/* Big glossy cartoon eyes with catchlights */}
          <circle cx="161.5" cy="80.5" r="5.3" fill="#ffffff" />
          <circle cx="186.5" cy="80.5" r="5.3" fill="#ffffff" />
          <circle cx="162.5" cy="80.8" r="3" fill="#17110d" />
          <circle cx="185.5" cy="80.8" r="3" fill="#17110d" />
          <circle cx="163.8" cy="79.3" r="1.25" fill="#ffffff" />
          <circle cx="186.8" cy="79.3" r="1.25" fill="#ffffff" />
          <circle cx="161.2" cy="82.2" r="0.55" fill="#ffffff" />
          <circle cx="184.2" cy="82.2" r="0.55" fill="#ffffff" />

          {/* Warm rosy cheeks */}
          <circle cx="149" cy="91.5" r="4.2" fill="#fda4af" opacity="0.65" />
          <circle cx="199" cy="91.5" r="4.2" fill="#fda4af" opacity="0.65" />

          {/* Cream muzzle, glossy dark button nose & warm Midwest smile */}
          <ellipse cx="174" cy="93.5" rx="12.5" ry="8.8" fill="#fffaf3" />
          <ellipse cx="174" cy="89.8" rx="5.2" ry="3.7" fill="#1a120d" />
          <ellipse cx="172.3" cy="88.6" rx="1.6" ry="0.9" fill="rgba(255,255,255,0.85)" />
          <path d="M167.5 96.5 Q174 102.2 180.5 96.5" fill="none" stroke="#2c221b" strokeWidth="2.3" strokeLinecap="round" />
        </g>
      </g>
    </svg>
  );
}

function FarmScene() {
  return (
    <svg className="farm-scene" viewBox="0 0 400 700" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop offset="0" stopColor="#6fb8ff" />
          <stop offset=".55" stopColor="#bfe3ff" />
          <stop offset="1" stopColor="#ffe7b8" />
        </linearGradient>
        <linearGradient id="field" x2="0" y2="1">
          <stop offset="0" stopColor="#8fd14f" />
          <stop offset="1" stopColor="#4fa83a" />
        </linearGradient>
      </defs>
      <rect width="400" height="700" fill="url(#sky)" />
      <circle cx="320" cy="120" r="42" fill="#fff3b0" opacity=".9" />
      <g fill="#fff" opacity=".95">
        <ellipse cx="80" cy="110" rx="46" ry="18" />
        <ellipse cx="112" cy="98" rx="30" ry="20" />
        <ellipse cx="250" cy="200" rx="40" ry="14" />
        <ellipse cx="276" cy="190" rx="24" ry="15" />
      </g>
      <path d="M0 360 Q90 300 190 345 T400 330 V700 H0Z" fill="#7cbf5a" />
      <path d="M0 400 Q120 350 240 395 T400 385 V700 H0Z" fill="url(#field)" />
      {/* barn and silo on the horizon */}
      <g transform="translate(318 322) scale(0.62)">
        <rect x="-26" y="-10" width="18" height="70" rx="3" fill="#d9dde2" />
        <path d="M-26 -10 a9 9 0 0 1 18 0z" fill="#8a9099" />
        <rect x="0" y="20" width="70" height="44" fill="#d23c32" />
        <path d="M-6 22 L8 2 L35 -10 L62 2 L76 22z" fill="#5b5f66" stroke="#fff" strokeWidth="3" strokeLinejoin="round" />
        <rect x="23" y="34" width="24" height="30" fill="#fff" />
        <rect x="26" y="37" width="18" height="27" fill="#a72a22" />
        <path d="M26 37l18 27M44 37l-18 27" stroke="#fff" strokeWidth="2" />
      </g>
      {/* corn rows */}
      <g stroke="#3e8f2e" strokeWidth="4" strokeLinecap="round" opacity=".55">
        {Array.from({ length: 9 }, (_, i) => (
          <path key={i} d={`M${-40 + i * 60} 700 L${150 + i * 12} 420`} />
        ))}
      </g>
      {/* fence */}
      <g stroke="#f5e6c8" strokeWidth="5" strokeLinecap="round">
        <path d="M0 470 L130 455" />
        <path d="M0 490 L130 475" />
        {[10, 45, 80, 115].map((x) => (
          <path key={x} d={`M${x} ${468 - x * 0.11} v34`} />
        ))}
      </g>
    </svg>
  );
}

/* ---------- tabs ---------- */

const TILLY_QUIPS = [
  'Ope! Ready for a picnic road trip, neighbor?',
  'Iowa sweet corn’s best right off the roadside stand!',
  'Save room for gas-station breakfast pizza!',
  'Found any spring morels in the timber?',
  'Pork tenderloin bigger than the plate!',
  'Two-finger wave on every gravel road!',
  'Meet ya by the Butter Cow at the Fair!',
  'Prairie wildflowers are blooming along Hwy 30!',
];

function ShowdownCrestSvg() {
  return (
    <svg className="showdown-home-svg" viewBox="0 0 64 64" width="56" height="56" aria-hidden="true">
      <defs>
        <radialGradient id="showdownMedallionBg" cx="50%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#3b82f6" />
          <stop offset="65%" stopColor="#1d4ed8" />
          <stop offset="100%" stopColor="#102a6b" />
        </radialGradient>
        <linearGradient id="showdownRingGold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff4b8" />
          <stop offset="50%" stopColor="#f5b82e" />
          <stop offset="100%" stopColor="#b86b0b" />
        </linearGradient>
        <linearGradient id="showdownShieldCore" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1e3a8a" />
          <stop offset="100%" stopColor="#0b1736" />
        </linearGradient>
      </defs>
      {/* Cream outer rim + golden inner bezel */}
      <circle cx="32" cy="32" r="29" fill="#fff6df" stroke="#9b5b26" strokeWidth="2.4" />
      <circle cx="32" cy="32" r="25" fill="url(#showdownRingGold)" />
      <circle cx="32" cy="32" r="21.5" fill="url(#showdownMedallionBg)" stroke="#fff3c4" strokeWidth="1.4" />
      {/* Crossed golden duel sabers */}
      <g stroke="#fff8dc" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
        <line x1="16" y1="47" x2="47" y2="16" />
        <line x1="15.5" y1="41" x2="22" y2="47.5" />
        <line x1="48" y1="47" x2="17" y2="16" />
        <line x1="42" y1="47.5" x2="48.5" y2="41" />
      </g>
      {/* Blue Ribbon Arena shield */}
      <path
        d="M 32 14.5 L 44.5 19.5 V 30.8 C 44.5 38.6 39 44.6 32 47.4 C 25 44.6 19.5 38.6 19.5 30.8 V 19.5 Z"
        fill="url(#showdownShieldCore)"
        stroke="url(#showdownRingGold)"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      {/* Gleaming golden lightning bolt */}
      <path
        d="M 34 20.5 L 26.2 31.8 H 31.6 L 29.8 40.8 L 38 29.2 H 32.5 Z"
        fill="url(#showdownRingGold)"
        stroke="#78350f"
        strokeWidth="1"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function HomeTab({
  progress,
  harvestDrop,
  onPlay,
  onPlayDaily,
  onOpenDailyRewards,
  onOpenPostcards,
  onOpenRanks,
  onOpenShowdown,
  onSharePostcard,
  onTap,
  featuredToday,
}: {
  progress: Progress;
  harvestDrop?: HomeHarvestDrop | null;
  onPlay: () => void;
  onPlayDaily: () => void;
  onOpenDailyRewards: () => void;
  onOpenPostcards: () => void;
  onOpenRanks: () => void;
  onOpenShowdown: () => void;
  onSharePostcard: () => void;
  onTap: () => void;
  /** Today's featured player photo, if one is scheduled. */
  featuredToday: FeaturedPuzzle | null;
}) {
  const [quipIndex, setQuipIndex] = useState(() => progress.cleared.length % TILLY_QUIPS.length);
  // Sunny talks when tapped and zips joyfully over to a wildflower; the bubble fades away so the meadow stays calm.
  const [quipVisible, setQuipVisible] = useState(false);
  const [beeZipNonce, setBeeZipNonce] = useState(0);
  useEffect(() => {
    if (!quipVisible) return undefined;
    const timer = window.setTimeout(() => setQuipVisible(false), 3200);
    return () => window.clearTimeout(timer);
  }, [quipVisible, quipIndex]);
  const levelId = currentLevelId(progress);
  const level = levelById(levelId);
  const allDone = progress.cleared.length >= LEVELS.length;
  const collected = postcardsCollected(progress);
  const chapter = chapterOf(levelId);
  const nextPostcard = LEVELS.find((item) => chapter.postcardIds.includes(item.id) && !progress.cleared.includes(item.id));
  const countyFeature = nextPostcard ?? LEVELS.find((item) => chapter.postcardIds.includes(item.id)) ?? level;
  const nextPhoto = photoUrl(countyFeature) ?? photoUrl(level);
  const countyDoneCount = chapter.levelIds.filter((id) => progress.cleared.includes(id)).length;
  const countyProgress = Math.max(0.08, Math.min(1, countyDoneCount / Math.max(1, chapter.levelIds.length)));

  const [displayedPopCans, setDisplayedPopCans] = useState(() =>
    harvestDrop && harvestDrop.popCansEarned > 0 ? harvestDrop.popCansBefore : progress.popCans,
  );
  const [popCanRolling, setPopCanRolling] = useState(false);
  const [popCanGain, setPopCanGain] = useState<number | null>(null);

  const [displayedPostcards, setDisplayedPostcards] = useState(() =>
    harvestDrop && harvestDrop.postcardsEarned > 0 ? harvestDrop.postcardsBefore : collected,
  );
  const [postcardRolling, setPostcardRolling] = useState(false);
  const [postcardGain, setPostcardGain] = useState<number | null>(null);

  useEffect(() => {
    if (!harvestDrop || harvestDrop.popCansEarned <= 0) {
      setDisplayedPopCans(progress.popCans);
      return undefined;
    }
    const from = harvestDrop.popCansBefore;
    const to = progress.popCans;
    const delta = Math.max(0, to - from);
    if (delta <= 0) {
      setDisplayedPopCans(to);
      return undefined;
    }
    setDisplayedPopCans(from);
    let raf = 0;
    let fadeTimer = 0;
    const impactTimer = window.setTimeout(() => {
      sfx.playPopCanBank(delta, progress.settings);
      if (rankForPopCans(to).index > rankForPopCans(from).index) {
        sfx.playMilestonePop(progress.settings);
      }
      setPopCanRolling(true);
      setPopCanGain(delta);
      const start = performance.now();
      const duration = 660;
      const step = (nowTs: number) => {
        const t = Math.min(1, (nowTs - start) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        setDisplayedPopCans(Math.round(from + delta * eased));
        if (t < 1) {
          raf = window.requestAnimationFrame(step);
        } else {
          setDisplayedPopCans(to);
          setPopCanRolling(false);
          fadeTimer = window.setTimeout(() => setPopCanGain(null), 700);
        }
      };
      raf = window.requestAnimationFrame(step);
    }, HARVEST_POPCAN_IMPACT_MS);

    return () => {
      window.clearTimeout(impactTimer);
      window.clearTimeout(fadeTimer);
      window.cancelAnimationFrame(raf);
    };
  }, [harvestDrop?.id, progress.popCans]);

  useEffect(() => {
    if (!harvestDrop || harvestDrop.postcardsEarned <= 0) {
      setDisplayedPostcards(collected);
      return undefined;
    }
    setDisplayedPostcards(harvestDrop.postcardsBefore);
    let fadeTimer = 0;
    const impactTimer = window.setTimeout(() => {
      sfx.playMilestonePop(progress.settings);
      setDisplayedPostcards(collected);
      setPostcardRolling(true);
      setPostcardGain(harvestDrop.postcardsEarned);
      fadeTimer = window.setTimeout(() => {
        setPostcardRolling(false);
        setPostcardGain(null);
      }, 950);
    }, HARVEST_EXTRA_IMPACT_MS);

    return () => {
      window.clearTimeout(impactTimer);
      window.clearTimeout(fadeTimer);
    };
  }, [harvestDrop?.id, collected]);

  const standing = rankForPopCans(displayedPopCans);

  const now = useNow(15_000);
  const today = todayDateKey(now);
  const weekKey = currentWeekKey(now);
  const weeklyDone = isWeeklyDone(progress, weekKey);
  const showdownState = settleShowdown(progress, now).showdown;
  const sponsorBundle = useLiveSponsors();
  const weeklyPresenter = ENABLE_SPONSORS ? resolvePrizePresenter(sponsorBundle, 'week', now) : null;
  const weekReset = periodResetInfo('week', now);
  const weeklyCountdownLabel = (() => {
    const msLeft = Math.max(0, weekReset.remainingMs);
    const totalHours = Math.max(1, Math.ceil(msLeft / (60 * 60 * 1000)));
    if (totalHours >= 24) {
      const days = Math.max(1, Math.floor(totalHours / 24));
      return `New in ${days}d`;
    }
    return `New in ${totalHours}h`;
  })();
  const sponsoredDaily =
    ENABLE_SPONSORS && featuredToday
      ? (featuredToday.sponsorName ??
        (featuredToday.sponsorshipId || featuredToday.sponsorId
          ? resolveSponsoredPuzzleFlight(sponsorBundle, today)?.sponsorName
          : null) ??
        null)
      : null;
  const neighborWeeklyTag =
    featuredToday && !sponsoredDaily
      ? featuredToday.county?.replace(/\s+County$/i, '').trim() || 'By Neighbor'
      : null;

  return (
    <div className="home-tab">
      <FarmScene />
      <button
        data-reward-target="postcards"
        className={`collection-banner ${postcardRolling ? 'is-rolling' : ''}`}
        onClick={onOpenPostcards}
        aria-label={`Iowa Postcards ${collected} of ${POSTCARD_LEVELS.length}. Open the Iowa map.`}
      >
        <span className="banner-icon">
          <Mail size={16} />
        </span>
        <span className="banner-track">
          <span className="banner-fill" style={{ width: `${(displayedPostcards / POSTCARD_LEVELS.length) * 100}%` }} />
          <span className="banner-text">
            Iowa Postcards {displayedPostcards} / {POSTCARD_LEVELS.length}
          </span>
        </span>
        {postcardGain !== null && postcardGain > 0 && (
          <span className="hud-gain-pop hud-gain-postcard" aria-hidden="true">
            +{postcardGain} Postcard!
          </span>
        )}
      </button>

      <button
        type="button"
        data-reward-target="popcans"
        className={`home-rank-chip ${popCanRolling ? 'is-rolling' : ''}`}
        onClick={onOpenRanks}
        aria-label={`Rank: ${standing.title}, ${progress.popCans} Pop Cans. Open Leaderboard.`}
      >
        <span className="home-rank-row">
          <PopCan size={13} />
          <span>{standing.title}</span>
          <span className="home-rank-count">{displayedPopCans.toLocaleString()}</span>
        </span>
        <span className="home-rank-bar" aria-hidden="true">
          <span className="home-rank-fill" style={{ width: `${Math.round(standing.progressFraction * 100)}%` }} />
        </span>
        {popCanGain !== null && popCanGain > 0 && (
          <span className="hud-gain-pop hud-gain-popcans" aria-hidden="true">
            +{popCanGain}
          </span>
        )}
      </button>

      {!allDone && (
        <button
          className="next-stop"
          onClick={onOpenPostcards}
          aria-label={`Now touring ${chapter.county}, level ${level.chapterStep} of ${chapter.levelIds.length}. Open the Iowa map.`}
        >
          <span className="next-stop-medallion">
            <svg className="next-stop-ring" viewBox="0 0 64 64" aria-hidden="true">
              <circle cx="32" cy="32" r="28" fill="none" stroke="rgba(255, 246, 223, 0.72)" strokeWidth="4.5" />
              <circle
                cx="32"
                cy="32"
                r="28"
                fill="none"
                stroke="#f59e0b"
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeDasharray={`${(countyProgress * 175.93).toFixed(1)} 176`}
                transform="rotate(-90 32 32)"
              />
            </svg>
            <span
              className="next-stop-photo"
              style={nextPhoto ? { backgroundImage: `url(${nextPhoto})` } : undefined}
            />
          </span>
          <span className="next-stop-label">
            {chapter.county.replace(/ County$/, '')} {level.chapterStep}/{chapter.levelIds.length}
          </span>
        </button>
      )}

      <button
        className={`daily-stop ${weeklyDone ? 'is-done' : ''} ${featuredToday ? 'is-featured' : ''}`}
        onClick={onPlayDaily}
        aria-label={`Weekly Puzzle${sponsoredDaily ? ` (Sponsored by ${sponsoredDaily})` : featuredToday ? `: a neighbor's photo from ${featuredToday.county}, ${featuredToday.title}` : ''}${weeklyDone ? `, completed this week — ${weeklyCountdownLabel}. Tap to replay for a faster clean 3-star time (0 Pop Cans)` : `, earn +${DAILY_BONUS_COINS} bonus coins`}. Streak: ${progress.dailyStreak} weeks.`}
      >
        <span className="daily-stop-emblem">
          {featuredToday?.photo && !sponsoredDaily ? (
            <span
              className={`daily-weekly-thumb ${weeklyDone ? 'is-done' : ''}`}
              style={{ backgroundImage: `url(${featuredToday.photo})` }}
              aria-hidden="true"
            >
              <span className="daily-weekly-thumb-ring" />
              {weeklyDone && (
                <span className="daily-weekly-check">
                  <Check size={12} strokeWidth={3} />
                </span>
              )}
            </span>
          ) : (
            <DailyRibbonBadge done={weeklyDone} featured={Boolean(featuredToday)} />
          )}
          {progress.dailyStreak > 0 && (
            <span className="daily-streak-badge">
              <Flame size={11} fill="currentColor" /> {progress.dailyStreak}
            </span>
          )}
        </span>
        {featuredToday && (
          <span className="daily-featured-badge" aria-hidden="true">
            <Star size={10} fill="currentColor" />
          </span>
        )}
        <span className="daily-stop-label">
          {sponsoredDaily
            ? 'Sponsored Weekly'
            : weeklyDone
              ? weeklyCountdownLabel
              : 'Weekly Puzzle'}
        </span>
        {(!weeklyDone || neighborWeeklyTag) && (
          <span className="weekly-local-tag">
            {!weeklyDone
              ? neighborWeeklyTag
                ? `${neighborWeeklyTag} · Ends Sun`
                : weeklyCountdownLabel
              : neighborWeeklyTag}
          </span>
        )}
      </button>

      <DailyRewardsButton
        hasUnclaimed={hasUnclaimedDailyReward(progress, now)}
        hasFree={hasFreeDailyReward(progress, now)}
        hasSponsorAbove={Boolean(weeklyPresenter)}
        onClick={() => {
          onTap();
          onOpenDailyRewards();
        }}
      />

      <button
        type="button"
        className={`showdown-home-pin ${showdownState.tickets >= MAX_SHOWDOWN_TICKETS ? 'is-full' : ''} ${weeklyPresenter ? 'has-sponsor-above' : ''}`}
        onClick={() => {
          onTap();
          onOpenShowdown();
        }}
        aria-label={`Iowa Showdown 1v1 Duel: ${showdownState.tickets} of ${MAX_SHOWDOWN_TICKETS} tickets ready${showdownState.currentStreak > 0 ? `, ${showdownState.currentStreak}-win streak active` : ''}. Open Showdown Arena.`}
      >
        <span className="showdown-home-emblem">
          <ShowdownCrestSvg />
          <span
            className={`showdown-home-tickets ${showdownState.tickets === 0 ? 'is-empty' : ''}`}
            aria-hidden="true"
          >
            <Ticket size={10} strokeWidth={2.6} />
            {showdownState.tickets}
          </span>
          {showdownState.currentStreak > 0 && (
            <span className="showdown-home-streak" aria-hidden="true">
              <Flame size={10} fill="currentColor" />
              {showdownState.currentStreak}
            </span>
          )}
        </span>
        <span className="showdown-home-label">Showdown</span>
      </button>

      <div
        className={`home-region-sign ${weeklyPresenter ? 'has-sponsor-above' : ''}`}
        aria-label="Now visiting Iowa"
      >
        <img
          src={`${import.meta.env.BASE_URL}iowa-plate.webp`}
          alt=""
          className="home-plate-img"
          aria-hidden="true"
        />
        <span className="home-plate-main" aria-hidden="true">
          <span>ROAD</span>
          <span>TRIP</span>
        </span>
      </div>

      {ENABLE_SPONSORS && (
        <SponsorLockup
          flight={weeklyPresenter}
          surface="home_prize_card"
          variant="home-card"
          teaserNote={
            progress.unlockedLevel < LEADERBOARD_UNLOCK
              ? `Prize Board at Lv.${LEADERBOARD_UNLOCK}`
              : undefined
          }
          countdownLabel={`Closes in ${formatPeriodCountdown(Math.max(0, weekReset.resetsAtMs - now))}`}
          onPrimaryOpen={() => {
            onTap();
            onOpenRanks();
          }}
        />
      )}

      <button
        type="button"
        className={`share-postcard-pin ${weeklyPresenter ? 'has-sponsor-above' : ''}`}
        onClick={() => {
          onTap();
          onSharePostcard();
        }}
        aria-label="Share a Postcard from your Iowa hometown"
      >
        <span className="share-postcard-emblem" aria-hidden="true">
          <span className="share-postcard-mini">
            <span className="share-postcard-airmail" />
            <span className="share-postcard-scene">
              <Camera size={16} strokeWidth={2.4} />
            </span>
            <span className="share-postcard-stamp-dot" />
          </span>
          <span className="share-postcard-plus">
            <Plus size={11} strokeWidth={3.2} />
          </span>
        </span>
        <span className="share-postcard-label">+ Postcard</span>
      </button>

      <button
        type="button"
        className="mascot-button"
        onClick={() => {
          onTap();
          if (quipVisible) setQuipIndex((index) => (index + 1) % TILLY_QUIPS.length);
          setQuipVisible(true);
          setBeeZipNonce((n) => n + 1);
        }}
        aria-label="Tap the raccoon mascot for an Iowa saying"
      >
        {quipVisible && (
          <span className="tilly-quip" key={quipIndex} role="status">
            {TILLY_QUIPS[quipIndex]}
          </span>
        )}
        <MascotTractor hasSupporterPass={progress.hasSupporterPass} zipNonce={beeZipNonce} />
      </button>

      <div className="play-area">
        <button
          className="play-button"
          onClick={onPlay}
          aria-label={allDone ? 'Play Again' : `Play Level ${levelId}, ${chapter.county}, ${level.difficulty.tier}`}
        >
          {allDone ? 'Play Again' : `Level ${levelId}`}
        </button>
        {!allDone && (
          <span className="play-level-meta">
            {chapter.county}, Iowa
            <span className={`tier-badge tier-${level.difficulty.tier.toLowerCase().replace(' ', '-')}`}>
              {level.difficulty.tier}
            </span>
          </span>
        )}
      </div>
    </div>
  );
}

const SHOP_ITEMS = [
  { id: 'bushel', name: 'Bushel of Coins', detail: '1,000 coins', price: '$1.99' },
  { id: 'wagon', name: 'Wagon of Coins', detail: '5,000 coins', price: '$4.99', badge: 'Best value' },
];

export function CleanWaterPassCard({
  hasSupporterPass,
  surface,
  onActivated,
}: {
  hasSupporterPass: boolean;
  surface: 'shop' | 'post_interstitial';
  onActivated?: () => void;
}) {
  const [offerings, setOfferings] = useState<PassOfferings>({
    monthly: {
      plan: 'monthly',
      productId: 'clean_water_pass_monthly',
      title: 'Monthly Supporter',
      priceString: '$3.99',
      periodLabel: '/ month',
      available: true,
    },
    yearly: {
      plan: 'yearly',
      productId: 'clean_water_pass_yearly',
      title: 'Annual Supporter',
      priceString: '$29.99',
      periodLabel: '/ year',
      savingsBadge: 'Save 37%',
      available: true,
    },
    isLiveStore: false,
    isDevMock: false,
  });
  const [busyPlan, setBusyPlan] = useState<SupporterPassPlan | 'restore' | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    trackSupporterPassViewed(surface);
    let cancelled = false;
    void getPassOfferings().then((next) => {
      if (!cancelled) setOfferings(next);
    });
    return () => {
      cancelled = true;
    };
  }, [surface]);

  const { monthly, yearly } = offerings;

  const handlePurchase = async (plan: SupporterPassPlan) => {
    setBusyPlan(plan);
    setStatusMsg(null);
    try {
      const res = await purchasePass(plan);
      if (res.status === 'purchased' && res.active) {
        setStatusMsg('Thank you for supporting Iowa clean water! Forced ads are now off.');
        onActivated?.();
      } else if (res.status !== 'cancelled' && res.message) {
        setStatusMsg(res.message);
      }
    } finally {
      setBusyPlan(null);
    }
  };

  const handleRestore = async () => {
    setBusyPlan('restore');
    setStatusMsg(null);
    try {
      const res = await restorePurchases();
      if (res.status === 'restored' && res.active) {
        setStatusMsg('Iowa Clean Water Pass restored! Forced ads are off.');
        onActivated?.();
      } else if (res.status === 'none_found') {
        setStatusMsg(`No active Iowa Clean Water Pass found on this ${storeLabel()} account.`);
      } else if (res.message) {
        setStatusMsg(res.message);
      }
    } finally {
      setBusyPlan(null);
    }
  };

  return (
    <section className="clean-water-card" aria-label="Iowa Clean Water Pass">
      <div className="clean-water-head">
        <span className="clean-water-eyebrow">
          <SupporterWaterDropBadge size={14} /> Supporter Pass
        </span>
        {hasSupporterPass && <span className="clean-water-active-pill">Active ✓</span>}
      </div>
      <h3 className="clean-water-title">Iowa Clean Water Pass</h3>
      <p className="clean-water-pledge">
        Skip forced ads while giving back: <b>15% of net supporter proceeds go toward Iowa clean water initiatives.</b>
      </p>

      <ul className="clean-water-perks">
        <li>
          <Check size={14} strokeWidth={3} />
          <span>
            <b>No Banner or Interstitial Ads</b> — smooth uninterrupted road trip (optional reward ads stay available)
          </span>
        </li>
        <li>
          <Check size={14} strokeWidth={3} />
          <span>
            <b>Clean Water Supporter Badge</b> <SupporterWaterDropBadge size={12} /> next to your handle on the Ranks
            board
          </span>
        </li>
        <li>
          <Check size={14} strokeWidth={3} />
          <span>
            <b>Clean Water Flair</b> — shimmering sky-blue raccoon vest &amp; aqua-gold harvest sparkles in puzzles
          </span>
        </li>
        <li>
          <Check size={14} strokeWidth={3} />
          <span>
            <b>100% Fair Play</b> — zero Pop Cans, coins, boosters, Sweet Corn, or speed advantages
          </span>
        </li>
      </ul>

      {hasSupporterPass ? (
        <div className="clean-water-owned">
          <SupporterWaterDropBadge size={16} />
          <span>Your Clean Water Pass is active — bottom banner &amp; between-level ads are permanently off while subscribed.</span>
        </div>
      ) : (
        <div className="clean-water-plans">
          <button
            type="button"
            className="clean-water-plan-btn"
            disabled={busyPlan !== null}
            onClick={() => void handlePurchase('monthly')}
          >
            <span className="cw-plan-name">Monthly</span>
            <b className="cw-plan-price">
              {busyPlan === 'monthly' ? 'Opening…' : `${monthly.priceString}/mo`}
            </b>
          </button>
          <button
            type="button"
            className="clean-water-plan-btn is-yearly"
            disabled={busyPlan !== null}
            onClick={() => void handlePurchase('yearly')}
          >
            <span className="cw-save-pill">{yearly.savingsBadge ?? 'Save 37%'}</span>
            <span className="cw-plan-name">Yearly</span>
            <b className="cw-plan-price">
              {busyPlan === 'yearly' ? 'Opening…' : `${yearly.priceString}/yr`}
            </b>
          </button>
        </div>
      )}

      {statusMsg && (
        <p className="clean-water-status" role="status">
          {statusMsg}
        </p>
      )}

      <div className="clean-water-foot">
        <p className="clean-water-legal">
          Auto-renews via {storeLabel()} until canceled anytime in {manageSubscriptionsHint()}. Making a purchase never
          grants leaderboard Pop Cans or increases your chances of winning any prize.{' '}
          <a href={TERMS_URL} target="_blank" rel="noopener noreferrer">
            Terms
          </a>{' '}
          ·{' '}
          <a href={PRIVACY_POLICY_URL} target="_blank" rel="noopener noreferrer">
            Privacy
          </a>
        </p>
        <button
          type="button"
          className="clean-water-restore-btn"
          disabled={busyPlan !== null}
          onClick={() => void handleRestore()}
        >
          {busyPlan === 'restore' ? 'Checking…' : 'Restore Purchases'}
        </button>
      </div>
    </section>
  );
}

function ShopTab({
  progress,
  onBuyBooster,
  onSupporterPassChange,
}: {
  progress: Progress;
  onBuyBooster: (id: BoosterId) => void;
  onSupporterPassChange?: (active: boolean) => void;
}) {
  const coins = progress.coins;
  const [notice, setNotice] = useState(false);
  const reached = currentLevelId(progress);
  return (
    <div className="shop-tab">
      <div className="awning" aria-hidden="true" />
      <div className="shop-head">
        <CoinPill coins={coins} />
      </div>
      <div className="shop-list">
        {ENABLE_SUPPORTER_PASS && (
          <CleanWaterPassCard
            hasSupporterPass={progress.hasSupporterPass}
            surface="shop"
            onActivated={() => onSupporterPassChange?.(true)}
          />
        )}
        <h3 className="shop-section">Boosters</h3>
        {BOOSTERS.map((booster) => {
          const Icon = BOOSTER_ICONS[booster.id];
          const unlocked = reached >= booster.unlockLevel;
          return (
            <div key={booster.id} className={`shop-card shop-booster ${unlocked ? '' : 'shop-locked'}`}>
              <div className="shop-art shop-booster-art">
                <Icon />
                <span className="shop-owned">x{progress.boosters[booster.id]}</span>
              </div>
              <div className="shop-info">
                <b>{booster.name}</b>
                <span>{unlocked ? booster.description : `Unlocks at Level ${booster.unlockLevel}`}</span>
              </div>
              <button
                className="price-button coin-price"
                disabled={!unlocked || coins < booster.coinCost}
                onClick={() => onBuyBooster(booster.id)}
                aria-label={`Buy ${booster.name} for ${booster.coinCost} coins`}
              >
                <Coin size={20} /> {booster.coinCost}
              </button>
            </div>
          );
        })}
        {ENABLE_REAL_MONEY_PURCHASES && (
          <>
        <h3 className="shop-section">Remove Ads</h3>
        <div className="noads-compare">
          <div className="noads-option">
            <span className="no-ads">ADS</span>
            <b>No Ads</b>
            <span>Ad-free road trip</span>
            <button className="price-button" onClick={() => setNotice(true)}>
              $4.99
            </button>
          </div>
          <div className="noads-option noads-bundle">
            <span className="shop-badge">55% OFF</span>
            <span className="coin-stack">
              <Coin size={30} />
              <Coin size={30} />
              <Coin size={30} />
            </span>
            <b>Heartland Bundle</b>
            <span>No Ads + 1,000 coins + 1x all 4 boosters</span>
            <button className="price-button" onClick={() => setNotice(true)}>
              $7.99
            </button>
          </div>
          <p className="noads-disclaimer">
            Removes full-screen ads between levels. Optional reward ads stay available.
          </p>
        </div>
        <h3 className="shop-section">Coin Packs</h3>
        {SHOP_ITEMS.map((item) => (
          <div key={item.id} className="shop-card">
            {item.badge && <span className="shop-badge">{item.badge}</span>}
            <div className="shop-art">
              <span className="coin-stack">
                <Coin size={34} />
                <Coin size={34} />
                <Coin size={34} />
              </span>
            </div>
            <div className="shop-info">
              <b>{item.name}</b>
              <span>{item.detail}</span>
            </div>
            <button className="price-button" onClick={() => setNotice(true)}>
              {item.price}
            </button>
          </div>
        ))}
          </>
        )}
        {!ENABLE_REAL_MONEY_PURCHASES && (
          <p className="noads-disclaimer">
            Coins are earned by playing. Clear new levels, finish counties, and play the Weekly Puzzle to earn more.
          </p>
        )}
      </div>
      {notice && (
        <div className="toast" role="status" onClick={() => setNotice(false)}>
          In-app purchases open when {storeLabel()} billing is active after launch.
        </div>
      )}
    </div>
  );
}

function TractorBadge() {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      {/* Pointed raccoon ears */}
      <path d="M9.5 16.5 L8.2 6.8 L17 11.2 Z" fill="#6f6a64" stroke="#2c221b" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M10.8 14.5 L10.2 9.4 L15 11.8 Z" fill="#f2d5c4" />
      <path d="M30.5 16.5 L31.8 6.8 L23 11.2 Z" fill="#6f6a64" stroke="#2c221b" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M29.2 14.5 L29.8 9.4 L25 11.8 Z" fill="#f2d5c4" />
      {/* Plump warm-grey raccoon face */}
      <ellipse cx="20" cy="22" rx="13.5" ry="11.6" fill="#9c968e" stroke="#2c221b" strokeWidth="1.8" />
      <ellipse cx="16.5" cy="15.8" rx="6.5" ry="3.2" fill="rgba(255,255,255,0.28)" />
      {/* Soft cream cheeks & forehead highlight */}
      <path d="M9 24.5 Q20 33.8 31 24.5 Q26 21 20 21.8 Q14 21 9 24.5 Z" fill="#f7f2ea" />
      {/* Classic dark bandit mask */}
      <ellipse cx="14.2" cy="20.4" rx="5.3" ry="3.8" transform="rotate(-14 14.2 20.4)" fill="#2d2520" />
      <ellipse cx="25.8" cy="20.4" rx="5.3" ry="3.8" transform="rotate(14 25.8 20.4)" fill="#2d2520" />
      {/* Bright friendly eyes with catchlights */}
      <circle cx="14.8" cy="20.2" r="2.2" fill="#ffffff" />
      <circle cx="25.2" cy="20.2" r="2.2" fill="#ffffff" />
      <circle cx="15.1" cy="20.4" r="1.25" fill="#17110d" />
      <circle cx="24.9" cy="20.4" r="1.25" fill="#17110d" />
      <circle cx="15.5" cy="19.8" r="0.5" fill="#ffffff" />
      <circle cx="25.3" cy="19.8" r="0.5" fill="#ffffff" />
      {/* Cream snout, glossy button nose & friendly smile */}
      <ellipse cx="20" cy="25.6" rx="5.2" ry="3.7" fill="#fffaf3" />
      <ellipse cx="20" cy="24.4" rx="2.3" ry="1.6" fill="#1d1510" />
      <circle cx="19.2" cy="23.9" r="0.55" fill="rgba(255,255,255,0.8)" />
      <path d="M17.4 27.6 Q20 29.8 22.6 27.6" fill="none" stroke="#2c221b" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

const MAP = iowaMap as { width: number; height: number; counties: { fips: string; name: string; d: string; cx: number; cy: number }[] };

function countyState(progress: Progress, chapter: Chapter | undefined, currentChapter: number) {
  if (!chapter) return 'future';
  if (chapterComplete(progress, chapter)) return 'done';
  if (chapter.index === currentChapter) return 'current';
  return 'planned';
}

function IowaMap({
  progress,
  communityPhotos,
  featured,
  onSelectCounty,
}: {
  progress: Progress;
  communityPhotos: CommunityPhoto[];
  featured: FeaturedPuzzle[];
  onSelectCounty: (countyName: string, chapter?: Chapter) => void;
}) {
  const currentChapter = chapterOf(currentLevelId(progress)).index;
  const byName = new Map(CHAPTERS.map((chapter) => [chapter.county.replace(/ County$/, ''), chapter]));
  const counts = useMemo(() => countyPhotoCounts(communityPhotos), [communityPhotos]);
  const featuredCounties = useMemo(() => {
    const set = new Set<string>();
    for (const f of featured) {
      if (f.sponsorId || f.sponsorName) continue;
      const key = normalizeCommunityCountyKey(f.county);
      if (key) set.add(key);
    }
    return set;
  }, [featured]);

  return (
    <svg
      className="iowa-map"
      viewBox={`0 0 ${MAP.width} ${MAP.height}`}
      role="img"
      aria-label="99-County Iowa Postcard Representation Map"
    >
      {MAP.counties.map((county) => {
        const chapter = byName.get(county.name);
        const state = countyState(progress, chapter, currentChapter);
        const key = normalizeCommunityCountyKey(county.name);
        const photoCount = counts[key] ?? 0;
        const coverage = countyCoverageTier(photoCount, featuredCounties.has(key));
        return (
          <path
            key={county.fips}
            d={county.d}
            className={`county county-${state} county-cov-${coverage}`}
            onClick={() => onSelectCounty(county.name, chapter)}
          >
            <title>
              {`${county.name} County · ${
                photoCount === 0
                  ? 'Needs first neighbor postcard — tap to open'
                  : `${photoCount} neighbor postcard${photoCount === 1 ? '' : 's'} — tap to explore`
              }`}
            </title>
          </path>
        );
      })}
      {MAP.counties.map((county) => {
        const chapter = byName.get(county.name);
        const key = normalizeCommunityCountyKey(county.name);
        const photoCount = counts[key] ?? 0;
        if (chapter) {
          const state = countyState(progress, chapter, currentChapter);
          return (
            <g
              key={`pin-${county.fips}`}
              className={`map-pin pin-${state}`}
              transform={`translate(${county.cx} ${county.cy})`}
              onClick={() => onSelectCounty(county.name, chapter)}
              style={{ cursor: 'pointer' }}
            >
              {state === 'current' && <circle className="pin-pulse" r="14" />}
              <circle r="9" />
              <text y="4">{chapter.index + 1}</text>
              {photoCount > 0 && (
                <g transform="translate(10 -9)" className="map-count-pip">
                  <circle r="6" />
                  <text y="3">{photoCount > 9 ? '9+' : photoCount}</text>
                </g>
              )}
            </g>
          );
        }
        if (photoCount > 0) {
          const cov = countyCoverageTier(photoCount, featuredCounties.has(key));
          return (
            <g
              key={`cov-${county.fips}`}
              className={`map-photo-badge cov-${cov}`}
              transform={`translate(${county.cx} ${county.cy})`}
              onClick={() => onSelectCounty(county.name, undefined)}
              style={{ cursor: 'pointer' }}
            >
              <circle r="7.5" />
              <text y="3">{photoCount > 9 ? '9+' : photoCount}</text>
            </g>
          );
        }
        return null;
      })}
    </svg>
  );
}

type AlbumFilter = 'all' | 'favorites' | 'by_county';

function NeighborsAlbum({
  progress,
  featured,
  communityPhotos,
  inviteCode,
  onInspectPhoto,
  onOpenCountyGallery,
  onOpenMyPostcards,
  onReplayPastWeekly,
  onSendPhoto,
  onTap,
}: {
  progress: Progress;
  featured: FeaturedPuzzle[];
  communityPhotos: CommunityPhoto[];
  inviteCode?: string | null;
  onInspectPhoto: (list: CommunityPhoto[], index: number) => void;
  onOpenCountyGallery: (county: string) => void;
  onOpenMyPostcards: () => void;
  onReplayPastWeekly: (puzzle: FeaturedPuzzle) => void;
  onSendPhoto: (county?: string, context?: string) => void;
  onTap: () => void;
}) {
  const [filter, setFilter] = useState<AlbumFilter>('all');
  const [favVersion, setFavVersion] = useState(0);
  const [sharingArchiveDay, setSharingArchiveDay] = useState<string | null>(null);
  const [sharedArchiveDay, setSharedArchiveDay] = useState<string | null>(null);

  useEffect(() => {
    const syncFavs = () => setFavVersion((v) => v + 1);
    window.addEventListener('focus', syncFavs);
    return () => window.removeEventListener('focus', syncFavs);
  }, []);

  const favIds = useMemo(() => new Set(favoritePostcardIds()), [favVersion, filter, communityPhotos.length]);
  const favoritePhotos = useMemo(
    () => communityPhotos.filter((p) => favIds.has(p.submissionId || p.id)),
    [communityPhotos, favIds],
  );
  const countyGroups = useMemo(() => {
    const grouped = new Map<string, { label: string; count: number; cover: string; hasFeatured: boolean }>();
    for (const p of communityPhotos) {
      const key = normalizeCommunityCountyKey(p.county);
      if (!key) continue;
      const existing = grouped.get(key);
      if (existing) {
        existing.count += 1;
        if (p.featuredDay) existing.hasFeatured = true;
      } else {
        grouped.set(key, {
          label: formatCommunityCountyLabel(p.county),
          count: 1,
          cover: p.photo,
          hasFeatured: Boolean(p.featuredDay),
        });
      }
    }
    return Array.from(grouped.values()).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }, [communityPhotos]);

  const activeWeekKey = currentWeekKey();
  const pastWeeklies = useMemo(
    () => pastFeaturedNeighbors(featured, activeWeekKey),
    [featured, activeWeekKey],
  );

  const visiblePhotos = filter === 'favorites' ? favoritePhotos : communityPhotos;

  const handleShareArchive = async (puzzle: FeaturedPuzzle) => {
    if (sharingArchiveDay) return;
    onTap();
    setSharingArchiveDay(puzzle.day);
    try {
      const res = await sharePostcardImageOrText({
        photoUrl: puzzle.photo,
        title: puzzle.title,
        town: puzzle.town,
        county: formatCommunityCountyLabel(puzzle.county),
        story: puzzle.story,
        credit: puzzle.credit,
        capturedSeason: puzzle.capturedSeason,
        inviteCode,
        surface: 'postcard',
      });
      if (res.outcome === 'shared' || res.outcome === 'copied') {
        setSharedArchiveDay(puzzle.day);
        window.setTimeout(() => setSharedArchiveDay((cur) => (cur === puzzle.day ? null : cur)), 2200);
      }
    } finally {
      setSharingArchiveDay(null);
    }
  };

  return (
    <section className="neighbors" aria-labelledby="neighbors-title">
      <header className="neighbors-head neighbors-head-split">
        <div>
          <h3 id="neighbors-title">
            <Star size={16} fill="currentColor" /> Neighbors&apos; Postcards
          </h3>
          <small>
            {communityPhotos.length} {communityPhotos.length === 1 ? 'postcard' : 'postcards'} from across Iowa
          </small>
        </div>
        <button
          type="button"
          className="my-postcards-pill-btn"
          onClick={() => {
            onTap();
            onOpenMyPostcards();
          }}
        >
          <Mail size={13} /> My Postcards
        </button>
      </header>

      <div className="album-filter-pills" role="tablist" aria-label="Filter neighbor postcards">
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'all'}
          className={filter === 'all' ? 'on' : ''}
          onClick={() => {
            onTap();
            setFilter('all');
          }}
        >
          All ({communityPhotos.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'favorites'}
          className={filter === 'favorites' ? 'on' : ''}
          onClick={() => {
            onTap();
            setFavVersion((v) => v + 1);
            setFilter('favorites');
          }}
        >
          <Bookmark size={12} /> Favorites ({favoritePhotos.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'by_county'}
          className={filter === 'by_county' ? 'on' : ''}
          onClick={() => {
            onTap();
            setFilter('by_county');
          }}
        >
          <MapPin size={12} /> By County ({countyGroups.length})
        </button>
      </div>

      {filter === 'by_county' ? (
        countyGroups.length === 0 ? (
          <div className="album-empty-note">
            <p>No county collections yet — share the first Iowa postcard from your hometown!</p>
            <button
              type="button"
              className="community-nudge-cta"
              onClick={() => {
                onTap();
                onSendPhoto(undefined, 'Start the 99-county scrapbook with a photo from your hometown!');
              }}
            >
              <Camera size={13} /> + Share a Postcard
            </button>
          </div>
        ) : (
          <div className="album-county-grid">
            {countyGroups.map((group) => (
              <button
                key={group.label}
                type="button"
                className="album-county-chip"
                onClick={() => {
                  onTap();
                  onOpenCountyGallery(group.label);
                }}
              >
                <span className="album-county-thumb" style={{ backgroundImage: `url(${group.cover})` }} />
                <span className="album-county-info">
                  <b>{group.label.replace(/ County$/i, '')}</b>
                  <small>
                    {group.count} {group.count === 1 ? 'photo' : 'photos'}
                    {group.hasFeatured ? ' · ★' : ''}
                  </small>
                </span>
              </button>
            ))}
          </div>
        )
      ) : visiblePhotos.length === 0 ? (
        <div className="album-empty-note">
          {filter === 'favorites' ? (
            <p>Tap the bookmark button on any neighbor postcard to save your favorites here.</p>
          ) : (
            <>
              <p>Neighbors&apos; approved Iowa postcards appear right here. Be among the first to share!</p>
              <button
                type="button"
                className="community-nudge-cta"
                onClick={() => {
                  onTap();
                  onSendPhoto();
                }}
              >
                <Camera size={13} /> + Share a Postcard
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="neighbors-row">
          {visiblePhotos.slice(0, 30).map((photo, idx) => {
            const thanks = resolvedThanksCount(
              photo.submissionId ? `sub:${photo.submissionId}` : `photo:${photo.id}`,
              photo.thanksCount ?? 0,
            );
            const isSaved = favIds.has(photo.submissionId || photo.id);
            return (
              <button
                key={photo.id}
                type="button"
                className="neighbor-card"
                onClick={() => {
                  onTap();
                  trackCommunityPostcardViewed({
                    source: 'album',
                    county: photo.county,
                    postcard_id: photo.id,
                  });
                  onInspectPhoto(visiblePhotos, idx);
                }}
                aria-label={`${photo.title}, ${photo.county}. Sent by ${photo.credit}. Tap to flip postcard.`}
              >
                <span className="neighbor-photo" style={{ backgroundImage: `url(${photo.photo})` }}>
                  {thanks > 0 && <span className="neighbor-card-hearts">♥ {thanks}</span>}
                  {isSaved && (
                    <span className="neighbor-card-saved" aria-hidden="true">
                      <Bookmark size={11} fill="currentColor" />
                    </span>
                  )}
                </span>
                <span className="neighbor-title">{photo.title}</span>
                <span className="neighbor-meta">
                  {photo.credit} · {photo.county.replace(/ County$/i, '')}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Past Weekly Spotlights Archive */}
      {pastWeeklies.length > 0 && (
        <div className="past-weekly-archive" aria-labelledby="past-weekly-title">
          <div className="past-weekly-head">
            <h4 id="past-weekly-title">
              <Award size={15} /> Past Weekly Spotlights
            </h4>
            <small>Replay for fun (no streak or Prize Board impact)</small>
          </div>
          <div className="past-weekly-list">
            {pastWeeklies.slice(0, 12).map((puzzle) => {
              const thanks = resolvedThanksCount(
                puzzle.submissionId ? `sub:${puzzle.submissionId}` : `featured:${puzzle.day}`,
                puzzle.thanksCount ?? 0,
              );
              const played = progress.neighborPostcards.includes(puzzle.day);
              return (
                <article key={puzzle.day} className="past-weekly-card">
                  <button
                    type="button"
                    className="past-weekly-thumb"
                    style={{ backgroundImage: `url(${puzzle.photo})` }}
                    onClick={() => {
                      onTap();
                      const asCommunity: CommunityPhoto = {
                        id: puzzle.submissionId ? `featured-sub-${puzzle.submissionId}` : `featured-${puzzle.day}`,
                        submissionId: puzzle.submissionId,
                        title: puzzle.title,
                        town: puzzle.town,
                        county: formatCommunityCountyLabel(puzzle.county),
                        story: puzzle.story,
                        credit: puzzle.credit,
                        photo: puzzle.photo,
                        width: 1080,
                        height: 810,
                        showOnHome: true,
                        showBetweenLevels: true,
                        publishedAt: `${puzzle.day}T12:00:00.000Z`,
                        thanksCount: puzzle.thanksCount ?? 0,
                        capturedSeason: puzzle.capturedSeason,
                        authorKey: puzzle.authorKey,
                        featuredDay: puzzle.day,
                      };
                      onInspectPhoto([asCommunity], 0);
                    }}
                    aria-label={`Inspect ${puzzle.title} postcard`}
                  />
                  <div className="past-weekly-body">
                    <span className="past-weekly-date">
                      {formatWeekRange(puzzle.day)} {played ? '· ✓ Played' : ''}
                    </span>
                    <b>{puzzle.title}</b>
                    <small>
                      {puzzle.credit} · {formatCommunityCountyLabel(puzzle.county)}
                    </small>
                    {puzzle.story && <p className="past-weekly-story">“{puzzle.story}”</p>}
                    <div className="past-weekly-actions">
                      <span className="past-weekly-thanks">
                        <Heart size={12} fill={thanks > 0 ? 'currentColor' : 'none'} /> {thanks}
                      </span>
                      <button
                        type="button"
                        className="past-weekly-btn"
                        disabled={sharingArchiveDay === puzzle.day}
                        onClick={() => void handleShareArchive(puzzle)}
                      >
                        <Share2 size={12} /> {sharedArchiveDay === puzzle.day ? 'Shared!' : 'Share'}
                      </button>
                      <button
                        type="button"
                        className="past-weekly-btn is-replay"
                        onClick={() => {
                          onTap();
                          trackCommunityPastWeeklyReplayed({ day: puzzle.day, county: puzzle.county });
                          onReplayPastWeekly(puzzle);
                        }}
                      >
                        <Play size={12} fill="currentColor" /> Replay for Fun
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

function PostcardsTab({
  progress,
  photoReward,
  communityPhotos,
  onOpen,
  onPlayLevel,
  onSendPhoto,
  onOpenEditions,
  onRedeemInviteCode,
  onTap,
  featured,
  onInspectCommunityPhotos,
  onOpenCountyGallery,
  onOpenMyPostcards,
  onReplayPastWeekly,
}: {
  progress: Progress;
  photoReward: number;
  communityPhotos: CommunityPhoto[];
  onOpen: (level: Level) => void;
  onPlayLevel: (levelId: number) => void;
  onSendPhoto: (county?: string, context?: string) => void;
  onOpenEditions: () => void;
  onRedeemInviteCode?: (rawCode: string) => { ok: boolean; error?: string; unlockedCoins: number };
  onTap: () => void;
  featured: FeaturedPuzzle[];
  onInspectCommunityPhotos: (list: CommunityPhoto[], index: number) => void;
  onOpenCountyGallery: (county: string, chapter?: Chapter) => void;
  onOpenMyPostcards: () => void;
  onReplayPastWeekly: (puzzle: FeaturedPuzzle) => void;
}) {
  const countiesDone = CHAPTERS.filter((chapter) => chapterComplete(progress, chapter)).length;
  const currentChapter = chapterOf(currentLevelId(progress)).index;
  const nextActiveId = currentLevelId(progress);
  const votedState = MIDWEST_STATES.find((item) => item.code === progress.votedNextState) ?? null;
  const representedCount = useMemo(() => representedCountyCount(communityPhotos), [communityPhotos]);

  return (
    <div className="postcards-tab">
      <div className="edition-pill-wrap">
        <button
          type="button"
          className="edition-pill-btn"
          onClick={onOpenEditions}
          aria-label="Active edition: Iowa Edition. Open Midwest Postcard Rack to vote on upcoming states."
        >
          <Mail size={13} />
          <span>{EDITION_NAME}</span>
          <span className="edition-pill-sub">
            {votedState ? `Next vote: ${votedState.code}` : 'Midwest Rack ▾'}
          </span>
        </button>
      </div>
      <h2 className="tab-title">Iowa Road Trip</h2>
      <p className="tab-sub">
        Chapter One: {countiesDone} of {CHAPTERS.length} Iowa Counties · {postcardsCollected(progress)}/{POSTCARD_LEVELS.length} postcards ·{' '}
        {totalStars(progress)}/{LEVELS.length * 3} ★
      </p>
      <div className="map-card">
        <div className="map-representation-head">
          <div className="map-representation-top">
            <b>
              <MapPin size={14} /> {representedCount} / 99 Iowa Counties Represented
            </b>
            <span>Tap any county to open its gallery</span>
          </div>
          <div className="map-representation-bar" aria-hidden="true">
            <span style={{ width: `${Math.max(3, Math.round((representedCount / 99) * 100))}%` }} />
          </div>
        </div>
        <IowaMap
          progress={progress}
          communityPhotos={communityPhotos}
          featured={featured}
          onSelectCounty={(countyName, chapter) => {
            onTap();
            onOpenCountyGallery(countyName, chapter);
          }}
        />
        <div className="map-legend">
          <span>
            <i className="lg-cov-none" /> Needs 1st photo
          </span>
          <span>
            <i className="lg-cov-growing" /> Growing
          </span>
          <span>
            <i className="lg-cov-featured" /> Featured
          </span>
          <span>
            <i className="lg-cov-thriving" /> Thriving (5+)
          </span>
        </div>
      </div>

      <button className="send-photo-card" onClick={() => onSendPhoto()}>
        <span className="send-photo-icon">
          <Camera size={24} />
        </span>
        <span className="send-photo-text">
          <b>+ Share a Hometown Postcard</b>
          <small>Help fill all 99 Iowa counties · +100 Coins + 1 Sweet Corn when approved!</small>
        </span>
        {photoReward > 0 && (
          <span className="send-photo-reward">
            <span className="coin-dot" /> +{photoReward}
          </span>
        )}
      </button>

      {onRedeemInviteCode && (
        <NeighborInviteCard progress={progress} onRedeemCode={onRedeemInviteCode} onTap={onTap} />
      )}

      <NeighborsAlbum
        progress={progress}
        featured={featured}
        communityPhotos={communityPhotos}
        inviteCode={progress.leaderboardProfile?.handle || progress.inviteCode}
        onInspectPhoto={onInspectCommunityPhotos}
        onOpenCountyGallery={(county) => onOpenCountyGallery(county)}
        onOpenMyPostcards={onOpenMyPostcards}
        onReplayPastWeekly={onReplayPastWeekly}
        onSendPhoto={onSendPhoto}
        onTap={onTap}
      />

      <div className="county-list">
        {CHAPTERS.map((chapter) => {
          const done = chapterProgress(progress, chapter);
          const stars = chapterStars(progress, chapter);
          const hasClearedInChapter = chapter.levelIds.some((id) => progress.cleared.includes(id));
          const locked = chapter.index > currentChapter && !hasClearedInChapter;
          return (
            <section key={chapter.index} id={`county-${chapter.index}`} className={`county-card ${locked ? 'locked' : ''}`}>
              <header>
                <span className="county-number">{chapter.index + 1}</span>
                <span className="county-title">
                  <b>{chapter.county}</b>
                  <small>
                    {chapter.seat} · {done}/{chapter.levelIds.length} levels · {stars}/{chapter.levelIds.length * 3} ★
                  </small>
                </span>
                {done === chapter.levelIds.length && <span className="county-check">Explored</span>}
              </header>
              <span className="county-bar">
                <span style={{ width: `${(done / chapter.levelIds.length) * 100}%` }} />
              </span>
              {!locked && (
                <div className="county-levels" aria-label={`${chapter.county} levels`}>
                  {chapter.levelIds.map((id) => {
                    const lvl = levelById(id);
                    const cleared = progress.cleared.includes(id);
                    const isNext = id === nextActiveId && !cleared;
                    const playable = id <= progress.unlockedLevel || cleared;
                    const earned = levelStars(progress, lvl);
                    return (
                      <button
                        key={id}
                        type="button"
                        className={`county-lvl-btn ${cleared ? 'is-cleared' : isNext ? 'is-next' : 'is-locked'}`}
                        disabled={!playable}
                        onClick={() => onPlayLevel(id)}
                        aria-label={
                          cleared
                            ? `Replay Level ${id}: ${lvl.name} (${earned} stars)`
                            : isNext
                              ? `Play Level ${id}: ${lvl.name}`
                              : `Level ${id} locked`
                        }
                      >
                        <span className="county-lvl-num">{id}</span>
                        {cleared ? (
                          <span className="county-lvl-stars" aria-hidden="true">
                            {'★'.repeat(earned)}
                            {earned < 3 ? '☆' : ''}
                          </span>
                        ) : isNext ? (
                          <span className="county-lvl-go">Play</span>
                        ) : (
                          <Lock size={11} />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="county-postcards">
                {chapter.postcardIds.map((id) => {
                  const level = levelById(id);
                  const owned = progress.cleared.includes(id);
                  const src = photoUrl(level);
                  return (
                    <button
                      key={id}
                      className={`mini-postcard ${owned ? 'owned' : 'locked'}`}
                      disabled={!owned}
                      onClick={() => onOpen(level)}
                      aria-label={owned ? `Open postcard: ${level.name}` : `Locked postcard in ${chapter.county}`}
                    >
                      <span className="mini-photo" style={owned && src ? { backgroundImage: `url(${src})` } : undefined}>
                        {!owned && <Lock size={18} />}
                      </span>
                      <span className="mini-name">{owned ? level.name : 'Postcard'}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
        <button className="county-more" onClick={() => onSendPhoto()}>
          Chapter One features 10 Iowa Counties — 89 more on the map! <u>Share a Hometown Photo</u>
        </button>
      </div>
    </div>
  );
}

/* ---------- modals ---------- */

export function PostcardViewer({
  level,
  inviteCode,
  onClose,
}: {
  level: Level;
  inviteCode?: string | null;
  onClose: () => void;
}) {
  const [shareOpen, setShareOpen] = useState(false);
  const src = photoUrl(level);
  const slug = level.photo?.replace(/^postcards\//, '').replace(/\.[a-z]+$/i, '') ?? '';
  const credit = level.photoCredit ?? CREDITS[slug]?.credit;

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="viewer-title" onClick={onClose}>
      <div className="postcard postcard-static" onClick={(event) => event.stopPropagation()}>
        <button className="sheet-close" onClick={onClose} aria-label="Close postcard">
          <X size={18} />
        </button>
        <div className="postcard-photo">
          <PostcardPhoto level={level} />
        </div>
        <div className="postcard-body">
          <span className="postcard-stamp">
            <Sparkles size={13} /> {level.county}
          </span>
          <h2 id="viewer-title">{level.name}</h2>
          <p className="postcard-place">
            {level.location} · {level.county}
          </p>
          <p className="postcard-history">{level.history}</p>
          <button
            type="button"
            className="chunky chunky-blue postcard-share-btn"
            onClick={() => setShareOpen(true)}
          >
            <Share2 size={16} /> Share Postcard
          </button>
        </div>
      </div>
      {shareOpen && src && (
        <PostcardShareSheet
          input={{
            photoUrl: src,
            title: level.name,
            town: level.location,
            county: level.county,
            credit,
            inviteCode,
            surface: 'postcard',
          }}
          onClose={() => setShareOpen(false)}
        />
      )}
    </div>
  );
}

export function NeighborPhotoModal({
  photos,
  allCommunityPhotos,
  featured,
  index,
  inviteCode,
  onChangeIndex,
  onViewAuthor,
  onSendPhoto,
  onTap,
  onClose,
}: {
  photos: CommunityPhoto[];
  allCommunityPhotos?: CommunityPhoto[];
  featured?: FeaturedPuzzle[];
  index: number;
  inviteCode?: string | null;
  onChangeIndex: (nextIndex: number) => void;
  onViewAuthor?: (authorKey: string | undefined, credit: string) => void;
  onSendPhoto: (county?: string, context?: string) => void;
  onTap?: () => void;
  onClose: () => void;
}) {
  const [promptDismissed, setPromptDismissed] = useState(false);
  const photo = photos[index] ?? photos[0];
  if (!photo) return null;
  const multiple = photos.length > 1;
  const badge = highestBadgeForPublicAuthor(
    photo.authorKey,
    photo.credit,
    allCommunityPhotos ?? photos,
    featured ?? [],
  );
  const showPrompt =
    !promptDismissed && canShowCommunityPrompt('neighbor_postcard_view', 'global');

  return (
    <div
      className="overlay neighbor-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="neighbor-snapshot-title"
      onClick={onClose}
    >
      <NeighborPostcardCard
        photo={photo}
        titleId="neighbor-snapshot-title"
        eyebrow="Neighbor Postcard"
        stampSublabel="NEIGHBOR"
        badge={badge}
        thanksTargetKind={photo.id.startsWith('featured-') && !photo.submissionId ? 'featured_puzzle' : 'community_photo'}
        thanksTargetKey={
          photo.submissionId
            ? photo.submissionId
            : photo.id.startsWith('featured-')
              ? photo.id.replace(/^featured-/, '')
              : photo.id
        }
        thanksLocalKey={photo.submissionId ? `sub:${photo.submissionId}` : `photo:${photo.id}`}
        inviteCode={inviteCode}
        onViewAuthor={onViewAuthor}
        onTap={onTap}
        onClose={onClose}
      >
        {multiple && (
          <div className="neighbor-polaroid-pager" aria-label="Browse neighbor postcards">
            <button
              type="button"
              className="neighbor-pager-btn"
              onClick={() => onChangeIndex((index - 1 + photos.length) % photos.length)}
              aria-label="Previous neighbor photo"
            >
              <ChevronLeft size={16} /> Prev
            </button>
            <span className="neighbor-pager-count">
              {index + 1} / {photos.length}
            </span>
            <button
              type="button"
              className="neighbor-pager-btn"
              onClick={() => onChangeIndex((index + 1) % photos.length)}
              aria-label="Next neighbor photo"
            >
              Next <ChevronRight size={16} />
            </button>
          </div>
        )}

        {showPrompt && (
          <div className="neighbor-modal-nudge">
            <button
              type="button"
              className="neighbor-send-own"
              onClick={() => {
                trackCommunityPhotoPromptTapped({ moment: 'neighbor_postcard_view', county: photo.county });
                dismissCommunityPrompt('neighbor_postcard_view', 'global');
                onSendPhoto(undefined, 'Inspired by a neighbor? Share a favorite view from your own Iowa town!');
              }}
            >
              <Mail size={14} /> Have a great spot in your town? Share a postcard
            </button>
            <button
              type="button"
              className="community-nudge-x"
              onClick={() => {
                dismissCommunityPrompt('neighbor_postcard_view', 'global');
                setPromptDismissed(true);
              }}
              aria-label="Dismiss prompt"
            >
              <X size={13} />
            </button>
          </div>
        )}
      </NeighborPostcardCard>
    </div>
  );
}

function PrizeWinLaunchPopup({
  award,
  onClaim,
  onRemindLater,
}: {
  award: PrizeAward;
  onClaim: () => void;
  onRemindLater: () => void;
}) {
  const periodBadge =
    award.periodKind === 'week'
      ? 'Weekly Prize Winner'
      : award.periodKind === 'month'
        ? 'Monthly Prize Winner'
        : 'Yearly Grand Prize Winner';
  const daysLeft = award.claimDeadline
    ? Math.max(1, Math.ceil((new Date(award.claimDeadline).getTime() - Date.now()) / 86_400_000))
    : 14;

  return (
    <div
      className="overlay photo-reward-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="prize-win-popup-title"
      onClick={onRemindLater}
    >
      <div className="photo-reward-card is-prize-winner" onClick={(event) => event.stopPropagation()}>
        <button type="button" className="sheet-close" onClick={onRemindLater} aria-label="Remind me later">
          <X size={18} />
        </button>

        <div className="photo-reward-ribbon" aria-hidden="true">
          <Trophy size={28} />
        </div>

        <span className="photo-reward-eyebrow">{periodBadge}</span>

        <h2 id="prize-win-popup-title" className="photo-reward-title">
          You Topped the Iowa Prize Board!
        </h2>

        <p className="photo-reward-desc">
          Congratulations! You finished <b>#{award.rankFinished}</b> and won <b>{award.prizeTitle}</b>
          {ENABLE_SPONSORS && award.sponsorName ? ` (presented by ${award.sponsorName})` : ''}. Claim within{' '}
          <b>
            {daysLeft} {daysLeft === 1 ? 'day' : 'days'}
          </b>{' '}
          to confirm your Iowa residency and payout!
        </p>

        <div className="photo-reward-actions">
          <button type="button" className="chunky chunky-green" onClick={onClaim}>
            <Gift size={18} /> Claim My Prize
          </button>
          <button type="button" className="link-button" onClick={onRemindLater}>
            Remind Me Later
          </button>
        </div>
      </div>
    </div>
  );
}

function PhotoRewardPopup({
  notice,
  inviteCode,
  onClose,
}: {
  notice: PhotoXpNotice;
  inviteCode?: string | null;
  onClose: () => void;
}) {
  const [sharedFeedback, setSharedFeedback] = useState(false);
  const isFeatured = notice.kind === 'featured';
  const shortCounty = notice.county.replace(/\s+County$/i, '').trim() || 'Iowa';

  const handleShare = async () => {
    const text = isFeatured
      ? buildNeighborFeaturedShareText({ title: notice.title, county: notice.county, inviteCode })
      : buildNeighborApprovedShareText({ title: notice.title, county: notice.county, inviteCode });
    const outcome = await shareContent({
      title: isFeatured ? "I'm This Week's Featured Neighbor!" : `My ${shortCounty} postcard is live!`,
      text,
      url: shareLinkWithInvite(inviteCode),
      dialogTitle: isFeatured ? 'Share Featured Neighbor Spotlight' : 'Share Live Postcard',
      surface: isFeatured ? 'photo_featured' : 'photo_approved',
    });
    if (outcome === 'copied' || outcome === 'shared') {
      setSharedFeedback(true);
      window.setTimeout(() => setSharedFeedback(false), 2400);
    }
  };

  return (
    <div
      className="overlay photo-reward-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="photo-reward-title"
      onClick={onClose}
    >
      <div
        className={`photo-reward-card ${isFeatured ? 'is-blue-ribbon' : 'is-approved'}`}
        onClick={(event) => event.stopPropagation()}
      >
        <button type="button" className="sheet-close" onClick={onClose} aria-label="Close reward popup">
          <X size={18} />
        </button>

        <div className="photo-reward-ribbon" aria-hidden="true">
          {isFeatured ? <Award size={26} /> : <Sparkles size={24} />}
        </div>

        <span className="photo-reward-eyebrow">
          {isFeatured ? 'Blue Ribbon Spotlight' : 'Iowa Neighbors Album'}
        </span>

        <h2 id="photo-reward-title" className="photo-reward-title">
          {isFeatured ? "You're This Week's Featured Neighbor!" : `Your ${shortCounty} postcard is live!`}
        </h2>

        {notice.photo && (
          <div className="photo-reward-thumb-wrap">
            <img src={notice.photo} alt={notice.title} className="photo-reward-thumb" />
          </div>
        )}

        <p className="photo-reward-desc">
          {isFeatured
            ? `"${notice.title}" was picked as this week's Weekly Neighbor Puzzle for players across Iowa!`
            : `"${notice.title}" has been approved and added to the Iowa Neighbors Album!`}
        </p>

        <div className="photo-reward-pills" aria-label="Rewards credited">
          {notice.coins > 0 && (
            <span className="photo-reward-pill">
              <span className="coin-dot" /> +{notice.coins} Coins
            </span>
          )}
          {notice.diesel > 0 && (
            <span className="photo-reward-pill is-corn">
              <DieselCan count={`+${notice.diesel}`} size={18} /> +{notice.diesel} Sweet Corn
            </span>
          )}
        </div>

        <div className="photo-reward-actions">
          <button type="button" className="chunky chunky-blue" onClick={() => void handleShare()}>
            <Share2 size={17} /> {sharedFeedback ? 'Shared!' : 'Share the News'}
          </button>
          <button type="button" className="chunky chunky-green" onClick={onClose}>
            <Check size={17} /> Awesome!
          </button>
        </div>
      </div>
    </div>
  );
}

function MidwestRackModal({
  votedNextState,
  onVote,
  onClose,
}: {
  votedNextState: string | null;
  onVote: (stateCode: string | null) => void;
  onClose: () => void;
}) {
  const liveEdition = MIDWEST_STATES[0];
  const upcomingStates = MIDWEST_STATES.slice(1);
  const votedName = upcomingStates.find((item) => item.code === votedNextState)?.name ?? null;

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="midwest-rack-title">
      <div className="settings-sheet midwest-rack-sheet">
        <div className="settings-head">
          <h2 id="midwest-rack-title">Midwest Postcard Rack</h2>
          <button className="sheet-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <p className="midwest-rack-lead">
          <b>{APP_NAME}</b> starts its road trip right here in <b>Iowa</b>! All 100 Chapter One puzzles and Prize Board
          giveaways feature real Iowa places first.
        </p>

        <div className="midwest-live-card" aria-current="true">
          <div className="midwest-live-stamp">{liveEdition.code}</div>
          <div className="midwest-live-copy">
            <b>
              {liveEdition.name} Edition <span className="midwest-live-pill">Playing Now</span>
            </b>
            <span>{liveEdition.summary}</span>
          </div>
          <Check size={20} strokeWidth={3} className="midwest-live-check" />
        </div>

        <div className="midwest-vote-head">
          <h3>Where Should Our Raccoons Road-Trip Next?</h3>
          <span>Tap a state to cast a vote for Chapter Two+</span>
        </div>

        {votedName && (
          <div className="midwest-vote-banner" role="status">
            <Sparkles size={15} />
            <span>
              Vote saved for <b>{votedName}</b> — thanks, neighbor!
            </span>
          </div>
        )}

        <div className="midwest-grid" role="group" aria-label="Upcoming Midwest state editions">
          {upcomingStates.map((state) => {
            const selected = votedNextState === state.code;
            return (
              <button
                key={state.code}
                type="button"
                className={`midwest-state-btn ${selected ? 'is-voted' : ''}`}
                aria-pressed={selected}
                onClick={() => onVote(selected ? null : state.code)}
              >
                <span className="midwest-state-code">{state.code}</span>
                <span className="midwest-state-info">
                  <b>{state.name}</b>
                  <small>{selected ? 'Voted next ✓' : state.nickname}</small>
                </span>
              </button>
            );
          })}
        </div>

        <div className="sheet-actions">
          <button className="chunky chunky-green" onClick={onClose}>
            <Check size={18} /> Back to {EDITION_NAME}
          </button>
        </div>
      </div>
    </div>
  );
}

function WelcomeIntro({ onClose }: { onClose: () => void }) {
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
      <div className="settings-sheet welcome-sheet">
        <div className="settings-head">
          <h2 id="welcome-title">Welcome, neighbor!</h2>
          <button type="button" className="sheet-close" onClick={onClose} aria-label="Skip introduction">
            <X size={18} />
          </button>
        </div>
        <p className="welcome-lead">A little road trip with a bigger purpose.</p>
        <div className="welcome-stories">
          <section>
            <span className="welcome-icon water"><SupporterWaterDropBadge size={24} /></span>
            <div>
              <h3>Play for clean water</h3>
              <p>Our optional Iowa Clean Water Pass supports the mission: 15% of net supporter proceeds go toward Iowa clean water initiatives. It is not required to play.</p>
            </div>
          </section>
          <section>
            <span className="welcome-icon ranks"><Trophy size={23} /></span>
            <div>
              <h3>Climb the leaderboard</h3>
              <p>Earn Pop Cans by playing puzzles. Reach Level {LEADERBOARD_UNLOCK} to unlock the Prize Board and choose whether to join.</p>
            </div>
          </section>
          <section>
            <span className="welcome-icon prizes"><Sparkles size={23} /></span>
            <div>
              <h3>Contests &amp; cash prizes</h3>
              <p>
                Compete for cash prizes—<b>$50 Weekly</b>, <b>$100 Monthly</b>, and a{' '}
                <b>$1,000 Yearly Grand Prize</b>! Subject to Iowa 18+ eligibility &amp; official rules. No purchase
                necessary, and purchases never improve your rank.
              </p>
            </div>
          </section>
        </div>
        <button type="button" className="chunky chunky-green welcome-start" onClick={onClose} autoFocus>
          Let&apos;s play!
        </button>
        <p className="welcome-revisit">Find this introduction again in Settings.</p>
      </div>
    </div>
  );
}

export type SettingsSubpanel = 'main' | 'privacy' | 'credits' | 'sponsors' | 'reset';

function SettingsModal({
  settings,
  hasSupporterPass,
  homeCounty,
  communityPhotos,
  mySubmissions,
  sponsorBundle,
  panel,
  onPanelChange,
  onChange,
  onSetHomeCounty,
  onShareForCounty,
  onOpenMyPostcards,
  onSupporterPassChange,
  onReset,
  onClose,
  onOpenRules,
  onOpenEditions,
  onOpenOffers,
  onOpenWelcome,
  onTap,
}: {
  settings: Settings;
  hasSupporterPass: boolean;
  homeCounty: string | null;
  communityPhotos: CommunityPhoto[];
  mySubmissions: PhotoSubmission[];
  sponsorBundle: LiveSponsorBundle;
  panel: SettingsSubpanel;
  onPanelChange: (panel: SettingsSubpanel) => void;
  onChange: (settings: Settings) => void;
  onSetHomeCounty?: (county: string | null) => void;
  onShareForCounty?: (county: string, context: string) => void;
  onOpenMyPostcards?: () => void;
  onSupporterPassChange?: (active: boolean) => void;
  onReset: () => void;
  onClose: () => void;
  onOpenRules: () => void;
  onOpenEditions: () => void;
  onOpenOffers: () => void;
  onOpenWelcome: () => void;
  onTap?: () => void;
}) {
  const inquiryHref = sponsorInquiryHref();
  const isExternalInquiry = /^https:\/\//i.test(inquiryHref);
  const [restoring, setRestoring] = useState(false);
  const [restoreNote, setRestoreNote] = useState<string | null>(null);

  const handleRestore = async () => {
    setRestoring(true);
    setRestoreNote(null);
    try {
      const res = await restorePurchases();
      if (res.status === 'restored' && res.active) {
        onSupporterPassChange?.(true);
        setRestoreNote('Iowa Clean Water Pass restored — forced ads are off.');
      } else if (res.status === 'none_found') {
        onSupporterPassChange?.(false);
        setRestoreNote('No active Iowa Clean Water Pass found on this account.');
      } else {
        setRestoreNote(res.message ?? 'Could not restore purchases right now.');
      }
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="settings-title">
      <div className="settings-sheet">
        <div className="settings-head">
          <h2 id="settings-title">
            {panel === 'main'
              ? 'Settings'
              : panel === 'privacy'
                ? 'Privacy'
                : panel === 'credits'
                  ? 'Photo Credits'
                  : panel === 'sponsors'
                    ? 'Our Iowa Sponsors'
                    : 'Reset Progress & Delete Data'}
          </h2>
          <button className="sheet-close" onClick={panel === 'main' ? onClose : () => onPanelChange('main')} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {panel === 'main' && (
          <>
            <div className="toggle-tray">
              <button
                className={`toggle-tile ${settings.sound ? '' : 'off'}`}
                onClick={() => onChange({ ...settings, sound: !settings.sound })}
                aria-pressed={settings.sound}
              >
                {settings.sound ? <Volume2 size={30} /> : <VolumeX size={30} />}
                <span>Sound</span>
              </button>
              <button
                className={`toggle-tile ${settings.vibration ? '' : 'off'}`}
                onClick={() => onChange({ ...settings, vibration: !settings.vibration })}
                aria-pressed={settings.vibration}
              >
                <Vibrate size={30} />
                <span>Vibration</span>
              </button>
            </div>
            <div className="sheet-actions">
              {onOpenMyPostcards && (
                <button
                  className="chunky chunky-green"
                  onClick={() => {
                    onTap?.();
                    onClose();
                    onOpenMyPostcards();
                  }}
                >
                  <Mail size={18} /> My Postcards ({mySubmissions.length})
                </button>
              )}
              <button
                className="chunky chunky-blue"
                onClick={() => {
                  onClose();
                  onOpenWelcome();
                }}
              >
                <Sparkles size={18} /> Welcome &amp; Our Mission
              </button>
              <button
                className="chunky chunky-green"
                onClick={() => {
                  onClose();
                  onOpenEditions();
                }}
              >
                <MapIcon size={18} /> Midwest Editions · Iowa
              </button>
              <button
                className="chunky chunky-blue"
                onClick={() => {
                  onClose();
                  onOpenRules();
                }}
              >
                <Trophy size={18} /> Pop Cans &amp; Prize Rules
              </button>
              {ENABLE_SPONSORS && (
                <>
                  <button className="chunky chunky-green" onClick={() => onPanelChange('sponsors')}>
                    <HeartHandshake size={18} /> Our Iowa Sponsors
                  </button>
                  <button
                    className="chunky chunky-green"
                    onClick={() => {
                      onClose();
                      onOpenOffers();
                    }}
                  >
                    <Ticket size={18} /> Neighbor Perks ({sponsorBundle.offers.length})
                  </button>
                </>
              )}
              <button className="chunky chunky-blue" onClick={() => onPanelChange('credits')}>
                <ScrollText size={18} /> Photo Credits
              </button>
              <button className="chunky chunky-green" onClick={() => onPanelChange('privacy')}>
                <ShieldCheck size={18} /> Privacy Policy
              </button>
              {ENABLE_SUPPORTER_PASS && (
                <button
                  className="chunky chunky-blue"
                  disabled={restoring}
                  onClick={() => void handleRestore()}
                >
                  <SupporterWaterDropBadge size={15} /> {restoring ? 'Restoring…' : 'Restore Purchases'}
                </button>
              )}
              {import.meta.env.DEV && (
                <button
                  className="chunky chunky-blue"
                  onClick={() => {
                    const next = !hasSupporterPass;
                    setDevMockSupporterPass(next);
                    onSupporterPassChange?.(next);
                    setRestoreNote(`Dev Mock: Clean Water Pass ${next ? 'ACTIVE' : 'OFF'}`);
                  }}
                >
                  <SupporterWaterDropBadge size={15} /> Dev: Clean Water Pass ({hasSupporterPass ? 'ON' : 'OFF'})
                </button>
              )}
              <button className="chunky chunky-orange" onClick={() => onPanelChange('reset')}>
                <RotateCcw size={18} /> Reset Progress &amp; Delete Data
              </button>
            </div>
            <div className="settings-community-section">
              {onSetHomeCounty && (
                <HomeCountyPickerCard
                  homeCounty={homeCounty}
                  communityPhotos={communityPhotos}
                  onSelectHomeCounty={onSetHomeCounty}
                  onShareForCounty={(county, context) => {
                    onClose();
                    onShareForCounty?.(county, context);
                  }}
                  onTap={onTap}
                />
              )}
              <ContributorBadgesSection submissions={mySubmissions} compact />
              <NotificationPrefsPanel onTap={onTap} />
            </div>

            {restoreNote && (
              <p className="settings-restore-note" role="status">
                {restoreNote}
              </p>
            )}
            <Logo className="settings-logo" />
            <p className="settings-version">
              {APP_NAME} · {EDITION_NAME} · v{APP_VERSION}
            </p>
            {!ENABLE_SPONSORS && (
              <p className="settings-sponsor-quiet">
                <a
                  className="settings-sponsor-quiet-link"
                  href={inquiryHref}
                  target={isExternalInquiry ? '_blank' : undefined}
                  rel={isExternalInquiry ? 'noopener noreferrer' : undefined}
                >
                  <HeartHandshake size={12} /> Become a Sponsor
                </a>
              </p>
            )}
          </>
        )}

        {ENABLE_SPONSORS && panel === 'sponsors' && <OurIowaSponsorsPanel bundle={sponsorBundle} />}

        {panel === 'privacy' && (
          <div className="settings-text">
            <p>
              {APP_NAME} stores your puzzle progress, coins, Pop Cans, and settings on your device. Joining the public
              Leaderboard at Level 10+ is optional and uses an anonymous ID plus the neighbor handle and home county you
              choose (never put real full names, emails, or phone numbers in your handle).
            </p>
            <p>
              If you win a Sponsored Prize on the Iowa 18+ Prize Board, we collect your name, email, and Iowa mailing
              address solely to verify eligibility, ship your prize, and fulfill any required tax reporting. Winner
              shipping details are never shown publicly or sold. Appearing on the Winners Wall (handle and county only)
              requires your separate opt-in when claiming.
            </p>
            <p>
              If you send us a photo, it is resized and its location data (GPS/EXIF) is removed on your device first. We
              keep the photo, the details you type and your credit name only to review it and, if selected, show it in
              the game with your credit. Ask us anytime to remove a photo or leaderboard profile.
            </p>
            <p>
              The {storeLabel()} version shows ads through Google AdMob (asking consent where required), processes
              optional Iowa Clean Water Pass subscriptions through {storeLabel()} billing and RevenueCat, and collects
              anonymous gameplay diagnostics (level clears, ad completions, and app opens) via PostHog without selling
              personal data.
            </p>
            <p>
              <b>Full Legal Documents:</b>{' '}
              <a href={PRIVACY_POLICY_URL} target="_blank" rel="noopener noreferrer">
                Privacy Policy
              </a>{' '}
              ·{' '}
              <a href={TERMS_URL} target="_blank" rel="noopener noreferrer">
                Terms &amp; Official Rules
              </a>{' '}
              ·{' '}
              <a href={DELETE_DATA_URL} target="_blank" rel="noopener noreferrer">
                Data Deletion Guide
              </a>
            </p>
          </div>
        )}

        {panel === 'credits' && (
          <div className="settings-text credits-list">
            <p>Photos come from Wikimedia Commons. Thank you to these photographers:</p>
            {Array.from(
              new Map(
                LEVELS.filter((level) => level.photo).map((level) => [
                  level.photo!.replace(/^postcards\//, '').replace(/\.[a-z]+$/i, ''),
                  level.name,
                ]),
              ),
            ).map(([slug, name]) => {
              const entry = CREDITS[slug];
              if (!entry) return null;
              return (
                <p key={slug}>
                  <b>{name}:</b>{' '}
                  {/^https?:/.test(entry.source) ? (
                    <a href={entry.source} target="_blank" rel="noreferrer">
                      {entry.credit.replace(/^Photo: /, '')}
                    </a>
                  ) : (
                    <span>{entry.credit.replace(/^Photo: /, '')} (player photo)</span>
                  )}
                </p>
              );
            })}
          </div>
        )}

        {panel === 'reset' && (
          <div className="settings-text">
            <p>
              This erases your levels, coins, Pop Cans, postcards, and any synced public leaderboard profile or referral
              links. It can&apos;t be undone.
            </p>
            <div className="sheet-actions">
              <button
                className="chunky chunky-orange"
                onClick={() => {
                  onReset();
                  onPanelChange('main');
                  onClose();
                }}
              >
                <RotateCcw size={18} /> Yes, start over
              </button>
              <button className="chunky chunky-green" onClick={() => onPanelChange('main')}>
                <Check size={18} /> Keep my progress
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- screen ---------- */

const NAV: { tab: Tab; label: string; icon: ReactNode }[] = [
  { tab: 'shop', label: 'Shop', icon: <ShoppingBasket size={30} /> },
  { tab: 'ranks', label: 'Ranks', icon: <Trophy size={30} /> },
  { tab: 'home', label: 'Home', icon: <HomeIcon size={30} /> },
  { tab: 'postcards', label: 'Map', icon: <MapIcon size={30} /> },
];

export function HomeScreen({
  progress,
  coinRollupFrom,
  harvestDrop,
  onHarvestComplete,
  onPlay,
  onPlayLevel,
  onPlayDaily,
  onSettingsChange,
  onReset,
  onTap,
  onBuyBooster,
  photoReward,
  onPhotoSubmitted,
  featured,
  featuredToday,
  communityPhotos,
  onViewCommunityPhoto,
  onPlayNeighbor,
  onReplayPastWeekly,
  onSetHomeCounty,
  onOpenDiesel,
  onProfileSaved,
  onVoteNextState,
  onRedeemInviteCode,
  onSupporterPassChange,
  onWelcomeDismiss,
  dailyClaiming,
  lastDailyBooster,
  onClaimDailyReward,
  onDailyRewardsShown,
  openRanksSignal,
  onStartShowdown,
  showdownMatching,
  onWatchAdShowdownTicket,
  onBuyCoinShowdownTicket,
  photoNotices,
  onDismissPhotoNotice,
  claimablePrizeAward,
  onPrizeAwardClaimed,
  onDismissPrizeAward,
  openSubmitSignal,
  openSubmitRequest,
  openCountyGallerySignal,
  backActionRef,
}: {
  progress: Progress;
  /** Previous coin balance before entering a puzzle so CoinPill smoothly rolls up on return. */
  coinRollupFrom?: number;
  /** Post-level harvest drop that flies earned Coins, Pop Cans, Postcards, and Diesel into the Home HUD. */
  harvestDrop?: HomeHarvestDrop | null;
  onHarvestComplete?: () => void;
  onPlay: () => void;
  onPlayLevel: (levelId: number) => void;
  onPlayDaily: () => void;
  onSettingsChange: (settings: Settings) => void;
  onReset: () => void;
  onTap: () => void;
  onBuyBooster: (id: BoosterId) => void;
  /** Coins the next photo submission earns today. */
  photoReward: number;
  /** Pays the submission thank-you and returns the coins paid. */
  onPhotoSubmitted: (opts?: { isResubmit?: boolean }) => number;
  /** Featured player-photo puzzles (newest first) and today's, if any. */
  featured: FeaturedPuzzle[];
  featuredToday: FeaturedPuzzle | null;
  /** Approved Neighbor Gallery snapshots (merged with neighbor Daily Puzzles). */
  communityPhotos: CommunityPhoto[];
  /** Marks a Neighbor Gallery photo as viewed for smart rotation. */
  onViewCommunityPhoto: (photoId: string) => void;
  onPlayNeighbor: (puzzle: FeaturedPuzzle) => void;
  /** Replays a past Weekly Neighbor Spotlight for fun (no streak or leaderboard impact). */
  onReplayPastWeekly?: (puzzle: FeaturedPuzzle) => void;
  /** Saves the player's voluntary Iowa Home County (zero GPS). */
  onSetHomeCounty?: (county: string | null) => void;
  /** Opens the Fuel Stop (diesel lives) sheet. */
  onOpenDiesel: () => void;
  /** Saves the player's public Leaderboard handle & county profile. */
  onProfileSaved: (profile: LeaderboardProfile) => void;
  /** Records a local smoke-test vote for the next Midwest state edition. */
  onVoteNextState?: (stateCode: string | null) => void;
  /** Links a neighbor's invite code (+75 Coins unlocked once Level 3 is cleared). */
  onRedeemInviteCode?: (rawCode: string) => { ok: boolean; error?: string; unlockedCoins: number };
  /** Updates local & synced Clean Water Pass supporter entitlement state. */
  onSupporterPassChange?: (active: boolean) => void;
  onWelcomeDismiss: () => void;
  /** Daily Rewards ladder claim state & callbacks. */
  dailyClaiming?: boolean;
  lastDailyBooster?: BoosterId | null;
  onClaimDailyReward?: () => void;
  onDailyRewardsShown?: () => void;
  /** Optional signal from GameApp to jump directly to Ranks -> Showdown (1v1) or Leaderboard. */
  openRanksSignal?: { subTab: RanksSubTab; nonce: number } | null;
  onStartShowdown: () => void;
  showdownMatching?: boolean;
  onWatchAdShowdownTicket: () => void;
  onBuyCoinShowdownTicket: () => void;
  /** Newly earned photo approval / Weekly Neighbor Puzzle feature reward popups. */
  photoNotices?: PhotoXpNotice[];
  onDismissPhotoNotice?: (notice: PhotoXpNotice) => void;
  /** Active unclaimed Weekly/Monthly/Yearly prize award waiting on this player. */
  claimablePrizeAward?: PrizeAward | null;
  onPrizeAwardClaimed?: (updated: PrizeAward) => void;
  onDismissPrizeAward?: (awardId: string) => void;
  /** Optional nonce signal from GameApp to open SubmitPhotoModal immediately on Home. */
  openSubmitSignal?: number;
  /** Optional targeted submit request (county + prompt context) from GameApp (e.g., County Complete). */
  openSubmitRequest?: { county?: string; context?: string; nonce: number } | null;
  /** Optional signal from GameApp to open a County Community Gallery immediately on Home/Map. */
  openCountyGallerySignal?: { county: string; nonce: number } | null;
  /** Optional ref allowing Android hardware back button to dismiss open Home modals/tabs cleanly. */
  backActionRef?: MutableRefObject<(() => boolean) | null>;
}) {
  const [tab, setTab] = useState<Tab>(() =>
    openRanksSignal ? (openRanksSignal.subTab === 'showdown' ? 'showdown' : 'ranks') : 'home',
  );

  useEffect(() => {
    if (!openRanksSignal) return;
    setTab(openRanksSignal.subTab === 'showdown' ? 'showdown' : 'ranks');
  }, [openRanksSignal]);
  const hadSeenWelcomeOnMount = useRef(progress.seenFeatures.includes(WELCOME_INTRO_FEATURE));
  const [welcomeOpen, setWelcomeOpen] = useState(() => !progress.seenFeatures.includes(WELCOME_INTRO_FEATURE));
  const [homeClaimingAward, setHomeClaimingAward] = useState<PrizeAward | null>(null);
  const [homeClaimRulesOpen, setHomeClaimRulesOpen] = useState(false);
  const [dailyRewardsOpen, setDailyRewardsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsPanel, setSettingsPanel] = useState<SettingsSubpanel>('main');
  const [editionsOpen, setEditionsOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [offersOpen, setOffersOpen] = useState(false);
  const [viewing, setViewing] = useState<Level | null>(null);
  const [neighborModal, setNeighborModal] = useState<{ list: CommunityPhoto[]; index: number } | null>(null);
  const [myPostcardsOpen, setMyPostcardsOpen] = useState(false);
  const [countyGallery, setCountyGallery] = useState<{ county: string; chapter?: Chapter } | null>(null);
  const [authorDrawer, setAuthorDrawer] = useState<{ authorKey?: string; credit: string } | null>(null);
  const [mySubmissions, setMySubmissions] = useState<PhotoSubmission[]>([]);
  const [badgeToast, setBadgeToast] = useState<{ icon: string; title: string } | null>(null);
  const [dieselOverride, setDieselOverride] = useState<number | undefined>(() =>
    harvestDrop && harvestDrop.dieselEarned > 0 ? harvestDrop.dieselBefore : undefined,
  );
  const [dieselRolling, setDieselRolling] = useState(false);
  const [dieselGain, setDieselGain] = useState<number | undefined>(undefined);
  const sponsorBundle = useLiveSponsors();
  // undefined = closed; object = open SubmitPhotoModal with optional county/context/resubmitFrom.
  const [submitModal, setSubmitModal] = useState<
    { county?: string; context?: string; resubmitFrom?: PhotoSubmission } | null
  >(null);
  const lastSubmitSignalRef = useRef(openSubmitSignal ?? 0);
  useEffect(() => {
    if (openSubmitSignal && openSubmitSignal !== lastSubmitSignalRef.current) {
      lastSubmitSignalRef.current = openSubmitSignal;
      setSubmitModal({});
    }
  }, [openSubmitSignal]);
  const lastSubmitReqRef = useRef(openSubmitRequest?.nonce ?? 0);
  useEffect(() => {
    if (openSubmitRequest && openSubmitRequest.nonce !== lastSubmitReqRef.current) {
      lastSubmitReqRef.current = openSubmitRequest.nonce;
      setSubmitModal({ county: openSubmitRequest.county, context: openSubmitRequest.context });
    }
  }, [openSubmitRequest]);
  const lastGallerySigRef = useRef(openCountyGallerySignal?.nonce ?? 0);
  useEffect(() => {
    if (openCountyGallerySignal && openCountyGallerySignal.nonce !== lastGallerySigRef.current) {
      lastGallerySigRef.current = openCountyGallerySignal.nonce;
      const targetKey = normalizeCommunityCountyKey(openCountyGallerySignal.county);
      const matchedChapter = CHAPTERS.find((c) => normalizeCommunityCountyKey(c.county) === targetKey);
      setTab('postcards');
      setCountyGallery({ county: openCountyGallerySignal.county, chapter: matchedChapter });
    }
  }, [openCountyGallerySignal]);

  const refreshMySubmissions = () => {
    void submissionService()
      .list()
      .then((list) => {
        setMySubmissions(list);
        const stats = computeContributorStatsFromSubmissions(list);
        const newly = consumeNewlyEarnedBadges(stats);
        if (newly.length > 0) {
          const top = newly[newly.length - 1];
          trackCommunityBadgeEarned({ badge_id: top.id, badge_title: top.title });
          setBadgeToast({ icon: top.icon, title: top.title });
          window.setTimeout(() => setBadgeToast((cur) => (cur?.title === top.title ? null : cur)), 3800);
        }
      })
      .catch(() => undefined);
  };

  useEffect(() => {
    refreshMySubmissions();
  }, [photoNotices?.length]);
  const go = (next: Tab) => {
    onTap();
    setTab(next);
  };

  useEffect(() => {
    if (!harvestDrop) {
      setDieselOverride(undefined);
      setDieselRolling(false);
      setDieselGain(undefined);
      return undefined;
    }
    let dieselImpactTimer = 0;
    let dieselFadeTimer = 0;
    let boosterChimeTimer = 0;
    let postcardOpenTimer = 0;

    if (harvestDrop.dieselEarned > 0) {
      setDieselOverride(harvestDrop.dieselBefore);
      dieselImpactTimer = window.setTimeout(() => {
        sfx.playMilestonePop(progress.settings);
        setDieselOverride(undefined);
        setDieselRolling(true);
        setDieselGain(harvestDrop.dieselEarned);
        dieselFadeTimer = window.setTimeout(() => {
          setDieselRolling(false);
          setDieselGain(undefined);
        }, 900);
      }, HARVEST_EXTRA_IMPACT_MS);
    }

    if (harvestDrop.bonusBooster && harvestDrop.dieselEarned <= 0 && harvestDrop.postcardsEarned <= 0) {
      boosterChimeTimer = window.setTimeout(() => {
        sfx.playMilestonePop(progress.settings);
      }, HARVEST_EXTRA_IMPACT_MS);
    }

    if (harvestDrop.unlockedPostcardLevel) {
      const unlocked = harvestDrop.unlockedPostcardLevel;
      postcardOpenTimer = window.setTimeout(() => {
        setViewing(unlocked);
      }, HARVEST_POSTCARD_OPEN_MS);
    }

    return () => {
      window.clearTimeout(dieselImpactTimer);
      window.clearTimeout(dieselFadeTimer);
      window.clearTimeout(boosterChimeTimer);
      window.clearTimeout(postcardOpenTimer);
    };
  }, [harvestDrop?.id]);

  // Auto-open Daily Rewards once per Central Time day for returning players who already saw the Welcome Intro.
  useEffect(() => {
    if (tab !== 'home' || welcomeOpen || harvestDrop || viewing !== null || !hadSeenWelcomeOnMount.current) return;
    const today = todayDateKey();
    if (progress.dailyRewardsAutoShownDay === today) return;
    if (!hasUnclaimedDailyReward(progress)) return;
    setDailyRewardsOpen(true);
    onDailyRewardsShown?.();
  }, [tab, welcomeOpen, harvestDrop, viewing, progress, onDailyRewardsShown]);

  useEffect(() => {
    if (!backActionRef) return undefined;
    backActionRef.current = () => {
      if (welcomeOpen) {
        setWelcomeOpen(false);
        onWelcomeDismiss();
        return true;
      }
      if (dailyRewardsOpen) {
        setDailyRewardsOpen(false);
        return true;
      }
      if (submitModal !== null) {
        setSubmitModal(null);
        return true;
      }
      if (authorDrawer !== null) {
        setAuthorDrawer(null);
        return true;
      }
      if (countyGallery !== null) {
        setCountyGallery(null);
        return true;
      }
      if (myPostcardsOpen) {
        setMyPostcardsOpen(false);
        return true;
      }
      if (neighborModal !== null) {
        setNeighborModal(null);
        return true;
      }
      if (viewing !== null) {
        setViewing(null);
        return true;
      }
      if (editionsOpen) {
        setEditionsOpen(false);
        return true;
      }
      if (rulesOpen) {
        setRulesOpen(false);
        return true;
      }
      if (offersOpen) {
        setOffersOpen(false);
        return true;
      }
      if (settingsOpen) {
        if (settingsPanel !== 'main') {
          setSettingsPanel('main');
        } else {
          setSettingsOpen(false);
        }
        return true;
      }
      if (tab !== 'home') {
        setTab('home');
        return true;
      }
      return false;
    };
    return () => {
      backActionRef.current = null;
    };
  }, [backActionRef, welcomeOpen, onWelcomeDismiss, dailyRewardsOpen, submitModal, authorDrawer, countyGallery, myPostcardsOpen, neighborModal, viewing, editionsOpen, rulesOpen, offersOpen, settingsOpen, settingsPanel, tab]);

  const handleInspectCommunityPhotos = (list: CommunityPhoto[], index: number) => {
    if (list.length === 0) return;
    setNeighborModal({ list, index });
    const target = list[index] ?? list[0];
    if (target) onViewCommunityPhoto(target.id);
  };
  const replayArchiveHandler = onReplayPastWeekly ?? onPlayNeighbor;
  const userHomeCounty = effectiveHomeCounty(progress);

  return (
    <div className={`home-screen tab-${tab}`}>
      {tab === 'home' && (
        <header className="home-top">
          <button
            type="button"
            className="avatar avatar-button"
            onClick={() => go('ranks')}
            aria-label="Open Leaderboard"
          >
            <TractorBadge />
          </button>
          <CoinPill
            coins={progress.coins}
            initialFromCoins={coinRollupFrom}
            rollupDelayMs={harvestDrop && harvestDrop.coinsEarned > 0 ? HARVEST_COIN_IMPACT_MS : 0}
            onAdd={() => go('shop')}
          />
          <DieselPill
            progress={progress}
            overrideCans={dieselOverride}
            rolling={dieselRolling}
            gainBadge={dieselGain}
            onClick={onOpenDiesel}
          />
          <button
            className="gear-button"
            onClick={() => {
              onTap();
              setSettingsPanel('main');
              setSettingsOpen(true);
            }}
            aria-label="Settings"
          >
            <SettingsIcon size={26} />
          </button>
        </header>
      )}

      <div className="tab-body">
        {tab === 'home' && (
          <HomeTab
            progress={progress}
            harvestDrop={harvestDrop}
            onPlay={onPlay}
            onPlayDaily={onPlayDaily}
            onOpenDailyRewards={() => {
              setDailyRewardsOpen(true);
              onDailyRewardsShown?.();
            }}
            onOpenPostcards={() => go('postcards')}
            onOpenRanks={() => go('ranks')}
            onOpenShowdown={() => go('showdown')}
            onSharePostcard={() => setSubmitModal({})}
            onTap={onTap}
            featuredToday={featuredToday}
          />
        )}
        {tab === 'shop' && (
          <ShopTab
            progress={progress}
            onBuyBooster={onBuyBooster}
            onSupporterPassChange={onSupporterPassChange}
          />
        )}
        {tab === 'ranks' && (
          <RanksTab
            progress={progress}
            mySubmissions={mySubmissions}
            onOpenMyPostcards={() => {
              onTap();
              setMyPostcardsOpen(true);
            }}
            onProfileSaved={onProfileSaved}
            onRedeemInviteCode={onRedeemInviteCode}
            onTap={onTap}
          />
        )}
        {tab === 'showdown' && (
          <ShowdownTab
            progress={progress}
            onTap={onTap}
            onBack={() => go('home')}
            onStartShowdown={onStartShowdown}
            showdownMatching={showdownMatching}
            onWatchAdShowdownTicket={onWatchAdShowdownTicket}
            onBuyCoinShowdownTicket={onBuyCoinShowdownTicket}
          />
        )}
        {tab === 'postcards' && (
          <PostcardsTab
            progress={progress}
            photoReward={photoReward}
            communityPhotos={communityPhotos}
            onOpen={setViewing}
            onPlayLevel={onPlayLevel}
            onSendPhoto={(county, context) => {
              onTap();
              setSubmitModal({ county: county || undefined, context });
            }}
            onOpenEditions={() => {
              onTap();
              setEditionsOpen(true);
            }}
            onRedeemInviteCode={onRedeemInviteCode}
            onTap={onTap}
            featured={featured}
            onInspectCommunityPhotos={handleInspectCommunityPhotos}
            onOpenCountyGallery={(county, chapter) => setCountyGallery({ county, chapter })}
            onOpenMyPostcards={() => setMyPostcardsOpen(true)}
            onReplayPastWeekly={replayArchiveHandler}
          />
        )}
      </div>

      {tab === 'home' && harvestDrop && (
        <HomeHarvestFlight key={harvestDrop.id} drop={harvestDrop} onDone={onHarvestComplete} />
      )}

      <nav className="bottom-nav" aria-label="Main menu">
        {NAV.map((item) => (
          <button
            key={item.tab}
            data-reward-target={item.tab === 'shop' ? 'shop' : undefined}
            className={`nav-item ${tab === item.tab ? 'active' : ''}`}
            onClick={() => go(item.tab)}
            aria-current={tab === item.tab ? 'page' : undefined}
          >
            <span className={`nav-icon nav-${item.tab}`}>{item.icon}</span>
            {tab === item.tab && <span className="nav-label">{item.label}</span>}
          </button>
        ))}
      </nav>

      {settingsOpen && (
        <SettingsModal
          settings={progress.settings}
          hasSupporterPass={progress.hasSupporterPass}
          homeCounty={userHomeCounty}
          communityPhotos={communityPhotos}
          mySubmissions={mySubmissions}
          sponsorBundle={sponsorBundle}
          panel={settingsPanel}
          onPanelChange={setSettingsPanel}
          onChange={onSettingsChange}
          onSetHomeCounty={onSetHomeCounty}
          onShareForCounty={(county, context) => setSubmitModal({ county, context })}
          onOpenMyPostcards={() => setMyPostcardsOpen(true)}
          onSupporterPassChange={onSupporterPassChange}
          onReset={onReset}
          onClose={() => {
            setSettingsPanel('main');
            setSettingsOpen(false);
          }}
          onOpenRules={() => setRulesOpen(true)}
          onOpenEditions={() => setEditionsOpen(true)}
          onOpenOffers={() => setOffersOpen(true)}
          onOpenWelcome={() => setWelcomeOpen(true)}
          onTap={onTap}
        />
      )}
      {welcomeOpen && (
        <WelcomeIntro
          onClose={() => {
            setWelcomeOpen(false);
            onWelcomeDismiss();
          }}
        />
      )}
      {dailyRewardsOpen && (
        <DailyRewardsModal
          progress={progress}
          claiming={Boolean(dailyClaiming)}
          lastGrantedBooster={lastDailyBooster ?? null}
          onClaim={() => onClaimDailyReward?.()}
          onClose={() => setDailyRewardsOpen(false)}
        />
      )}
      {editionsOpen && (
        <MidwestRackModal
          votedNextState={progress.votedNextState}
          onVote={(stateCode) => {
            onTap();
            onVoteNextState?.(stateCode);
          }}
          onClose={() => setEditionsOpen(false)}
        />
      )}
      {offersOpen && <OffersModal bundle={sponsorBundle} progress={progress} onClose={() => setOffersOpen(false)} />}
      {rulesOpen && (
        <OfficialRulesModal currentPopCans={progress.popCans} initialTab="guide" onClose={() => setRulesOpen(false)} />
      )}
      {viewing && (
        <PostcardViewer
          level={viewing}
          inviteCode={progress.leaderboardProfile?.handle || progress.inviteCode}
          onClose={() => setViewing(null)}
        />
      )}
      {neighborModal && (
        <NeighborPhotoModal
          photos={neighborModal.list}
          allCommunityPhotos={communityPhotos}
          featured={featured}
          index={neighborModal.index}
          inviteCode={progress.leaderboardProfile?.handle || progress.inviteCode}
          onChangeIndex={(nextIdx) => {
            onTap();
            const target = neighborModal.list[nextIdx];
            setNeighborModal({ list: neighborModal.list, index: nextIdx });
            if (target) onViewCommunityPhoto(target.id);
          }}
          onViewAuthor={(aKey, aCredit) => {
            setNeighborModal(null);
            setAuthorDrawer({ authorKey: aKey, credit: aCredit });
          }}
          onSendPhoto={(county, context) => {
            onTap();
            setNeighborModal(null);
            setSubmitModal({ county, context });
          }}
          onTap={onTap}
          onClose={() => setNeighborModal(null)}
        />
      )}
      {myPostcardsOpen && (
        <MyPostcardsModal
          featured={featured}
          communityPhotos={communityPhotos}
          inviteCode={progress.leaderboardProfile?.handle || progress.inviteCode}
          onSendNew={() => setSubmitModal({})}
          onFixResubmit={(sub) =>
            setSubmitModal({
              county: sub.county,
              resubmitFrom: sub,
              context: 'Update your photo or details and send it right back in!',
            })
          }
          onReplayFeatured={(puzzle) => replayArchiveHandler(puzzle)}
          onViewAuthor={(aKey, aCredit) => {
            setMyPostcardsOpen(false);
            setAuthorDrawer({ authorKey: aKey, credit: aCredit });
          }}
          onClose={() => {
            setMyPostcardsOpen(false);
            refreshMySubmissions();
          }}
          onTap={onTap}
        />
      )}
      {countyGallery && (
        <CountyGalleryModal
          county={countyGallery.county}
          communityPhotos={communityPhotos}
          featured={featured}
          inviteCode={progress.leaderboardProfile?.handle || progress.inviteCode}
          isPlayableChapter={Boolean(countyGallery.chapter)}
          onJumpToChapter={
            countyGallery.chapter
              ? () => {
                  const targetIdx = countyGallery.chapter!.index;
                  window.setTimeout(() => {
                    document.getElementById(`county-${targetIdx}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }, 60);
                }
              : undefined
          }
          onAddPhoto={(county, context) => setSubmitModal({ county, context })}
          onViewAuthor={(aKey, aCredit) => {
            setCountyGallery(null);
            setAuthorDrawer({ authorKey: aKey, credit: aCredit });
          }}
          onClose={() => setCountyGallery(null)}
          onTap={onTap}
        />
      )}
      {authorDrawer && (
        <AuthorPostcardsModal
          authorKey={authorDrawer.authorKey}
          credit={authorDrawer.credit}
          communityPhotos={communityPhotos}
          featured={featured}
          inviteCode={progress.leaderboardProfile?.handle || progress.inviteCode}
          onClose={() => setAuthorDrawer(null)}
          onTap={onTap}
        />
      )}
      {submitModal !== null && (
        <SubmitPhotoModal
          initialCounty={submitModal.county}
          promptContext={submitModal.context}
          resubmitFrom={submitModal.resubmitFrom}
          rewardCoins={photoReward}
          onSubmitted={(opts) => {
            const paid = onPhotoSubmitted(opts);
            refreshMySubmissions();
            return paid;
          }}
          onOpenMyPostcards={() => setMyPostcardsOpen(true)}
          onClose={() => {
            setSubmitModal(null);
            refreshMySubmissions();
          }}
          onTap={onTap}
        />
      )}
      {badgeToast && (
        <div className="badge-unlock-toast" role="status">
          <span className="badge-unlock-emoji" aria-hidden="true">
            {badgeToast.icon}
          </span>
          <div>
            <b>Community Badge Unlocked!</b>
            <span>{badgeToast.title} · pure recognition</span>
          </div>
        </div>
      )}
      {!welcomeOpen && claimablePrizeAward && !homeClaimingAward && (
        <PrizeWinLaunchPopup
          award={claimablePrizeAward}
          onClaim={() => {
            onTap();
            setHomeClaimingAward(claimablePrizeAward);
          }}
          onRemindLater={() => {
            onTap();
            onDismissPrizeAward?.(claimablePrizeAward.id);
          }}
        />
      )}
      {homeClaimingAward && (
        <PrizeClaimModal
          award={homeClaimingAward}
          progress={progress}
          onClaimed={(updated) => {
            onPrizeAwardClaimed?.(updated);
          }}
          onOpenRules={() => setHomeClaimRulesOpen(true)}
          onClose={() => setHomeClaimingAward(null)}
        />
      )}
      {homeClaimRulesOpen && (
        <OfficialRulesModal
          currentPopCans={progress.popCans}
          initialTab="rules"
          onClose={() => setHomeClaimRulesOpen(false)}
        />
      )}
      {!welcomeOpen && !claimablePrizeAward && !homeClaimingAward && photoNotices && photoNotices.length > 0 && (
        <PhotoRewardPopup
          notice={photoNotices[0]}
          inviteCode={progress.leaderboardProfile?.handle || progress.inviteCode}
          onClose={() => {
            onTap();
            onDismissPhotoNotice?.(photoNotices[0]);
          }}
        />
      )}
    </div>
  );
}
