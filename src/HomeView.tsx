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
  Check,
  ChevronLeft,
  ChevronRight,
  Flame,
  Lock,
  Mail,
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
import { CREDITS, NeighborPostcardCard, PostcardPhoto, photoUrl } from './Postcard';
import { homeCommunityPhotos, type CommunityPhoto } from './communityPhotos';
import { SubmitPhotoModal } from './SubmitPhotoModal';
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
import { trackSupporterPassViewed } from './analytics';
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
import { formatDay, type FeaturedPuzzle } from './featured';
import { DieselCan, DieselPill, useNow } from './diesel';
import { BOOSTER_ICONS, BOOSTERS, type BoosterId } from './boosters';
import { DailyRewardsButton, DailyRewardsModal } from './DailyRewardsModal';
import { OffersModal, OurIowaSponsorsPanel } from './OffersModal';
import { PopCan } from './PopCan';
import { sfx } from './sfx';
import { NeighborInviteCard } from './NeighborInviteCard';
import { LEADERBOARD_UNLOCK, OfficialRulesModal, RanksTab, SupporterWaterDropBadge, type RanksSubTab } from './RanksTab';
import {
  buildLandmarkShareText,
  buildNeighborSnapshotShareText,
  shareContent,
  shareLinkWithInvite,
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
  DAILY_BONUS_COINS,
  hasFreeDailyReward,
  hasUnclaimedDailyReward,
  levelById,
  levelStars,
  MAX_SHOWDOWN_TICKETS,
  POSTCARD_LEVELS,
  postcardsCollected,
  settleShowdown,
  todayDateKey,
  totalStars,
  type LeaderboardProfile,
  type Progress,
  type Settings,
} from './progress';

export type Tab = 'shop' | 'ranks' | 'home' | 'postcards';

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

/* ---------- home scene (original Iowa prairie apiary & wildflower meadow) ---------- */

type MeadowSpotId = 'center' | 'clover' | 'susan' | 'coneflower' | 'daisy' | 'hive';

interface MeadowSpot {
  id: MeadowSpotId;
  x: number;
  y: number;
  /** Preferred facing when settled at this spot: 1 = right, -1 = left. */
  restFacing: 1 | -1;
  isFlower: boolean;
}

const MEADOW_SPOTS: Record<MeadowSpotId, MeadowSpot> = {
  center: { id: 'center', x: 162, y: 78, restFacing: 1, isFlower: false },
  clover: { id: 'clover', x: 115, y: 112, restFacing: -1, isFlower: true },
  susan: { id: 'susan', x: 238, y: 88, restFacing: 1, isFlower: true },
  coneflower: { id: 'coneflower', x: 278, y: 74, restFacing: 1, isFlower: true },
  daisy: { id: 'daisy', x: 308, y: 106, restFacing: 1, isFlower: true },
  hive: { id: 'hive', x: 74, y: 128, restFacing: -1, isFlower: false },
};

const FLOWER_SPOT_IDS: MeadowSpotId[] = ['susan', 'coneflower', 'daisy', 'clover'];

const FLOWER_ROOTS: Record<'clover' | 'susan' | 'coneflower' | 'daisy', { x: number; y: number }> = {
  clover: { x: 115, y: 168 },
  susan: { x: 240, y: 169 },
  coneflower: { x: 276, y: 170 },
  daisy: { x: 304, y: 169 },
};

interface PollenSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  r: number;
  color: string;
}

function MascotTractor({
  hasSupporterPass = false,
  zipNonce = 0,
}: {
  hasSupporterPass?: boolean;
  /** Incremented when the player taps the meadow so Sunny immediately zips to a flower! */
  zipNonce?: number;
}) {
  const beeGroupRef = useRef<SVGGElement | null>(null);
  const beeBodyFlipRef = useRef<SVGGElement | null>(null);
  const wingBackRef = useRef<SVGEllipseElement | null>(null);
  const wingFrontRef = useRef<SVGEllipseElement | null>(null);
  const beeShadowRef = useRef<SVGEllipseElement | null>(null);
  const flightTrailRef = useRef<SVGPathElement | null>(null);
  const sparkGroupRef = useRef<SVGGElement | null>(null);
  const hiveGlowRef = useRef<SVGCircleElement | null>(null);
  const flowerRefs = useRef<Record<string, SVGGElement | null>>({
    clover: null,
    susan: null,
    coneflower: null,
    daisy: null,
  });

  const flightStateRef = useRef({
    mode: 'hover' as 'hover' | 'zip',
    spot: 'center' as MeadowSpotId,
    fromX: MEADOW_SPOTS.center.x,
    fromY: MEADOW_SPOTS.center.y,
    ctrlX: MEADOW_SPOTS.center.x,
    ctrlY: MEADOW_SPOTS.center.y - 34,
    toSpot: 'susan' as MeadowSpotId,
    x: MEADOW_SPOTS.center.x,
    y: MEADOW_SPOTS.center.y,
    facing: 1 as number, // smoothly interpolated between -1 and 1
    tiltDeg: -4,
    timer: 0,
    duration: 2.4,
    hopsRemaining: 0,
    pollenLoad: 0,
    trail: [] as Array<{ x: number; y: number }>,
    sparks: [] as PollenSpark[],
    flowerDip: { clover: 0, susan: 0, coneflower: 0, daisy: 0 } as Record<string, number>,
    sparkAccumulator: 0,
  });

  const triggerZipRef = useRef<((preferFlower?: boolean) => void) | null>(null);

  useEffect(() => {
    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const st = flightStateRef.current;

    const spawnPollenBurst = (bx: number, by: number, count: number) => {
      const palette = hasSupporterPass
        ? ['#7dd3fc', '#fde047', '#bae6fd', '#fef08a']
        : ['#fde047', '#fbbf24', '#fef08a', '#f9a8d4'];
      for (let i = 0; i < count; i += 1) {
        const angle = -Math.PI * (0.15 + Math.random() * 0.7);
        const speed = 14 + Math.random() * 24;
        st.sparks.push({
          x: bx + (Math.random() - 0.5) * 14,
          y: by + (Math.random() - 0.5) * 10,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 8,
          age: 0,
          life: 0.55 + Math.random() * 0.45,
          r: 1.8 + Math.random() * 1.9,
          color: palette[i % palette.length],
        });
      }
      if (st.sparks.length > 24) {
        st.sparks.splice(0, st.sparks.length - 24);
      }
    };

    const startZipTo = (nextSpotId: MeadowSpotId, extraArc = 0) => {
      const dest = MEADOW_SPOTS[nextSpotId];
      st.mode = 'zip';
      st.fromX = st.x;
      st.fromY = st.y;
      st.toSpot = nextSpotId;
      const dx = dest.x - st.x;
      const dy = dest.y - st.y;
      const dist = Math.hypot(dx, dy);
      // Playful swooping arc above the meadow (with occasional high loop when tapped or crossing wide!)
      const arcLift = Math.min(58, Math.max(22, dist * 0.32)) + extraArc;
      st.ctrlX = (st.x + dest.x) * 0.5 + (Math.random() - 0.5) * 24;
      st.ctrlY = Math.min(st.y, dest.y) - arcLift;
      st.timer = 0;
      st.duration = Math.max(0.46, Math.min(0.88, 0.36 + dist * 0.0024));
    };

    triggerZipRef.current = (preferFlower = false) => {
      if (reducedMotion) return;
      const candidates = FLOWER_SPOT_IDS.filter((id) => id !== st.spot && id !== st.toSpot);
      const pick = candidates[Math.floor(Math.random() * candidates.length)] ?? 'coneflower';
      st.hopsRemaining = preferFlower ? 1 : 0;
      spawnPollenBurst(st.x, st.y, 5);
      startZipTo(pick, 16);
    };

    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const tSec = now * 0.001;

      if (!document.hidden && !reducedMotion) {
        st.timer += dt;

        if (st.mode === 'hover') {
          const anchor = MEADOW_SPOTS[st.spot];
          let bobX = Math.sin(tSec * 2.2) * 5.2 + Math.cos(tSec * 1.3) * 2.4;
          let bobY = Math.sin(tSec * 3.5) * 4.2;

          if (anchor.isFlower) {
            // Gentle nectar-sipping dips right into the blossom crown
            const sipWave = Math.max(0, Math.sin(st.timer * 5.2));
            bobX = Math.sin(tSec * 3.1) * 2.2;
            bobY = -3 + sipWave * 5.5;
            st.flowerDip[st.spot] = Math.min(1, st.flowerDip[st.spot] + dt * 6) * (0.45 + sipWave * 0.55);
            st.sparkAccumulator += dt;
            if (st.sparkAccumulator > 0.34) {
              st.sparkAccumulator = 0;
              spawnPollenBurst(anchor.x, anchor.y + 8, 2);
            }
          } else if (st.spot === 'hive') {
            bobX = Math.sin(tSec * 3.0) * 2.5;
            bobY = Math.sin(tSec * 4.2) * 2.6;
          }

          const targetX = anchor.x + bobX;
          const targetY = anchor.y + bobY;
          st.x += (targetX - st.x) * Math.min(1, dt * 10);
          st.y += (targetY - st.y) * Math.min(1, dt * 10);

          const desiredFacing = anchor.restFacing;
          st.facing += (desiredFacing - st.facing) * Math.min(1, dt * 9);
          const desiredTilt = anchor.isFlower ? 8 * desiredFacing : -4 * desiredFacing;
          st.tiltDeg += (desiredTilt - st.tiltDeg) * Math.min(1, dt * 8);

          // Decay trail smoothly while hovering
          if (st.trail.length > 0) {
            st.trail.shift();
          }

          if (st.timer >= st.duration) {
            if (st.spot === 'center') {
              // Zip out to the flower patch (1–2 blossoms in a trip!)
              const firstFlower = FLOWER_SPOT_IDS[Math.floor(Math.random() * FLOWER_SPOT_IDS.length)];
              st.hopsRemaining = Math.random() < 0.6 ? 1 : 0;
              startZipTo(firstFlower);
            } else if (st.hopsRemaining > 0) {
              st.hopsRemaining -= 1;
              const others = FLOWER_SPOT_IDS.filter((id) => id !== st.spot);
              const nextFlower = others[Math.floor(Math.random() * others.length)] ?? 'susan';
              startZipTo(nextFlower, 6);
            } else if (st.pollenLoad >= 2 && st.spot !== 'hive') {
              // Drop gathered pollen off at the cozy hive porch!
              st.pollenLoad = 0;
              startZipTo('hive', 10);
            } else {
              startZipTo('center', 8);
            }
          }
        } else {
          // 'zip' along quadratic Bezier curve with smooth ease-in-out
          const dest = MEADOW_SPOTS[st.toSpot];
          const rawU = Math.min(1, st.timer / st.duration);
          const u = rawU < 0.5 ? 2 * rawU * rawU : 1 - Math.pow(-2 * rawU + 2, 2) / 2;
          const oneMinusU = 1 - u;

          const nextX =
            oneMinusU * oneMinusU * st.fromX +
            2 * oneMinusU * u * st.ctrlX +
            u * u * dest.x;
          const nextY =
            oneMinusU * oneMinusU * st.fromY +
            2 * oneMinusU * u * st.ctrlY +
            u * u * dest.y;

          // Analytical tangent for nose-first banking
          const tx = 2 * oneMinusU * (st.ctrlX - st.fromX) + 2 * u * (dest.x - st.ctrlX);
          const ty = 2 * oneMinusU * (st.ctrlY - st.fromY) + 2 * u * (dest.y - st.ctrlY);

          st.x = nextX;
          st.y = nextY;

          const dirSign = Math.abs(tx) > 1.5 ? (tx >= 0 ? 1 : -1) : dest.restFacing;
          st.facing += (dirSign - st.facing) * Math.min(1, dt * 14);

          const flightPitch = Math.max(-24, Math.min(24, (ty / (Math.abs(tx) + 28)) * 34));
          const bankDeg = flightPitch * (dirSign >= 0 ? 1 : -1);
          st.tiltDeg += (bankDeg - st.tiltDeg) * Math.min(1, dt * 12);

          st.trail.push({ x: st.x - dirSign * 14, y: st.y + 2 });
          if (st.trail.length > 14) st.trail.shift();

          if (rawU >= 1) {
            st.mode = 'hover';
            st.spot = st.toSpot;
            st.timer = 0;
            st.sparkAccumulator = 0;
            if (dest.isFlower) {
              st.pollenLoad += 1;
              st.duration = 1.45 + Math.random() * 0.85;
              st.flowerDip[dest.id] = 1;
              spawnPollenBurst(dest.x, dest.y + 6, 5);
            } else if (dest.id === 'hive') {
              st.duration = 1.35 + Math.random() * 0.5;
              spawnPollenBurst(dest.x - 10, dest.y + 8, 4);
            } else {
              st.duration = 2.5 + Math.random() * 1.7;
            }
          }
        }

        // Relax flower landing dips when Sunny isn't perched on them
        for (const fid of FLOWER_SPOT_IDS) {
          if (st.mode !== 'hover' || st.spot !== fid) {
            st.flowerDip[fid] = Math.max(0, (st.flowerDip[fid] ?? 0) - dt * 4.5);
          }
          const el = flowerRefs.current[fid];
          if (el) {
            const dip = st.flowerDip[fid] ?? 0;
            if (dip > 0.005) {
              const root = FLOWER_ROOTS[fid as keyof typeof FLOWER_ROOTS];
              const bendDeg = (fid === 'clover' ? -4.2 : 4.2) * dip;
              el.setAttribute(
                'transform',
                `translate(0 ${(dip * 2.2).toFixed(2)}) rotate(${bendDeg.toFixed(2)} ${root.x} ${root.y})`,
              );
            } else if (el.hasAttribute('transform')) {
              el.removeAttribute('transform');
            }
          }
        }

        // Update pollen sparkles
        for (let i = st.sparks.length - 1; i >= 0; i -= 1) {
          const sp = st.sparks[i];
          sp.age += dt;
          if (sp.age >= sp.life) {
            st.sparks.splice(i, 1);
          } else {
            sp.x += sp.vx * dt;
            sp.y += sp.vy * dt;
            sp.vy -= 6 * dt;
          }
        }
      }

      // Apply transforms to DOM SVG nodes without React re-renders (60fps zero-GC!)
      if (beeGroupRef.current) {
        beeGroupRef.current.setAttribute(
          'transform',
          `translate(${st.x.toFixed(2)} ${st.y.toFixed(2)}) rotate(${st.tiltDeg.toFixed(2)})`,
        );
      }
      if (beeBodyFlipRef.current) {
        const sx = Math.abs(st.facing) < 0.18 ? (st.facing >= 0 ? 0.18 : -0.18) : st.facing;
        beeBodyFlipRef.current.setAttribute('transform', `scale(${sx.toFixed(3)} 1)`);
      }

      // Rapid 60fps translucent wing flutter (faster while zipping!)
      const wingFreq = st.mode === 'zip' ? 68 : 48;
      const flap = reducedMotion ? 0 : Math.sin(tSec * wingFreq);
      if (wingBackRef.current) {
        const a1 = -24 + flap * 18;
        const ry1 = 9.2 - Math.abs(flap) * 2.4;
        wingBackRef.current.setAttribute('ry', ry1.toFixed(2));
        wingBackRef.current.setAttribute('transform', `rotate(${a1.toFixed(1)} -7 -17)`);
      }
      if (wingFrontRef.current) {
        const a2 = 18 - flap * 20;
        const ry2 = 8.6 - Math.abs(flap) * 2.2;
        wingFrontRef.current.setAttribute('ry', ry2.toFixed(2));
        wingFrontRef.current.setAttribute('transform', `rotate(${a2.toFixed(1)} 7 -19)`);
      }

      // Grounded bee shadow tracks Sunny's X along the grass and scales with altitude!
      if (beeShadowRef.current) {
        const heightAboveGrass = Math.max(12, 168 - st.y);
        const altitudeFactor = Math.max(0.42, Math.min(1.05, 1.18 - heightAboveGrass / 145));
        beeShadowRef.current.setAttribute('cx', st.x.toFixed(1));
        beeShadowRef.current.setAttribute('rx', (22 * altitudeFactor).toFixed(1));
        beeShadowRef.current.setAttribute('ry', (4.4 * altitudeFactor).toFixed(1));
        beeShadowRef.current.setAttribute('opacity', (0.28 * altitudeFactor).toFixed(2));
      }

      // Soft golden swoop trail during zips
      if (flightTrailRef.current) {
        if (st.trail.length >= 3) {
          let d = `M ${st.trail[0].x.toFixed(1)} ${st.trail[0].y.toFixed(1)}`;
          for (let i = 1; i < st.trail.length; i += 1) {
            d += ` L ${st.trail[i].x.toFixed(1)} ${st.trail[i].y.toFixed(1)}`;
          }
          flightTrailRef.current.setAttribute('d', d);
          flightTrailRef.current.setAttribute('opacity', st.mode === 'zip' ? '0.68' : '0.3');
        } else {
          flightTrailRef.current.setAttribute('d', '');
        }
      }

      // Warm hive-entrance glow when Sunny drops off pollen
      if (hiveGlowRef.current) {
        const atHive = st.mode === 'hover' && st.spot === 'hive';
        const pulse = atHive ? 0.55 + 0.3 * Math.sin(tSec * 8) : 0;
        hiveGlowRef.current.setAttribute('opacity', pulse.toFixed(2));
      }

      // Render active pollen sparkles
      if (sparkGroupRef.current) {
        const group = sparkGroupRef.current;
        while (group.childNodes.length < st.sparks.length) {
          const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
          group.appendChild(c);
        }
        while (group.childNodes.length > st.sparks.length) {
          group.removeChild(group.lastChild!);
        }
        for (let i = 0; i < st.sparks.length; i += 1) {
          const sp = st.sparks[i];
          const alpha = Math.max(0, 1 - sp.age / sp.life);
          const node = group.childNodes[i] as SVGCircleElement;
          node.setAttribute('cx', sp.x.toFixed(1));
          node.setAttribute('cy', sp.y.toFixed(1));
          node.setAttribute('r', (sp.r * (0.6 + 0.4 * alpha)).toFixed(2));
          node.setAttribute('fill', sp.color);
          node.setAttribute('opacity', alpha.toFixed(2));
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [hasSupporterPass]);

  // When tapped, send Sunny on an immediate joyful zip to a flower!
  useEffect(() => {
    if (zipNonce > 0) {
      triggerZipRef.current?.(true);
    }
  }, [zipNonce]);

  const wingFill = hasSupporterPass ? 'rgba(205, 243, 255, 0.92)' : 'rgba(255, 255, 255, 0.9)';
  const wingStroke = hasSupporterPass ? '#38bdf8' : '#93c5fd';
  const trailStroke = hasSupporterPass ? '#7dd3fc' : '#fde047';

  return (
    <svg className="mascot" viewBox="0 0 340 185" role="img" aria-label="Sunny the prairie honeybee">
      {/* Stationary shadows anchored firmly under the beehive and wildflower patch */}
      <ellipse cx="58" cy="169" rx="38" ry="6.5" fill="rgba(52, 28, 8, 0.24)" />
      <ellipse cx="115" cy="168" rx="16" ry="3.6" fill="rgba(52, 28, 8, 0.16)" />
      <ellipse cx="274" cy="169" rx="52" ry="6.8" fill="rgba(52, 28, 8, 0.22)" />

      {/* Sunny's independent ground shadow that follows Sunny across the meadow */}
      <ellipse ref={beeShadowRef} cx="162" cy="169" rx="20" ry="4" fill="rgba(52, 28, 8, 0.24)" />

      {/* ---------- Cozy Painted Prairie Beehive (Stationary) ---------- */}
      <g transform="translate(20 68)">
        {/* wooden hive stand */}
        <rect x="10" y="88" width="56" height="10" rx="3.5" fill="#7c4a1d" stroke="#451a03" strokeWidth="2" />
        <rect x="15" y="96" width="8" height="7" rx="2" fill="#5c3415" />
        <rect x="53" y="96" width="8" height="7" rx="2" fill="#5c3415" />
        {/* bottom brood box */}
        <rect x="13" y="64" width="50" height="25" rx="4.5" fill="#fffbeb" stroke="#92400e" strokeWidth="2.4" />
        <rect x="29" y="71" width="18" height="3.2" rx="1.6" fill="#d97706" opacity="0.55" />
        {/* upper honey super */}
        <rect x="13" y="40" width="50" height="24" rx="4.5" fill="#fef3c7" stroke="#92400e" strokeWidth="2.4" />
        <rect x="29" y="49" width="18" height="3.2" rx="1.6" fill="#d97706" opacity="0.55" />
        {/* warm cedar gable roof + honeycomb emblem */}
        <path d="M6 43 L38 18 L70 43 Z" fill="#d97706" stroke="#78350f" strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M12 41 L38 21.5 L64 41" fill="none" stroke="#fbbf24" strokeWidth="1.6" opacity="0.55" />
        <polygon
          points="38,26 42.5,28.6 42.5,33.8 38,36.4 33.5,33.8 33.5,28.6"
          fill="#fde047"
          stroke="#78350f"
          strokeWidth="1.5"
        />
        {/* hive entrance + landing board */}
        <ellipse cx="38" cy="83" rx="8.5" ry="5" fill="#451a03" />
        <circle ref={hiveGlowRef} cx="38" cy="83" r="11" fill="#fde047" opacity="0" />
        <rect x="27" y="87" width="22" height="3.8" rx="1.9" fill="#b45309" />
        {/* cute amber honey jar tucked beside the hive */}
        <g transform="translate(64 78)">
          <rect x="1" y="7" width="14" height="15" rx="4.5" fill="#f59e0b" stroke="#78350f" strokeWidth="1.8" />
          <path d="M3.5 11 Q8 13 12.5 11" stroke="#fde68a" strokeWidth="1.6" fill="none" strokeLinecap="round" />
          <path d="M0 7 Q8 3 16 7 L14 10 H2 Z" fill="#fef3c7" stroke="#78350f" strokeWidth="1.5" />
        </g>
        {/* grounded grass tufts at the hive base */}
        <path
          d="M6 102 Q3 93 0 89 M10 102 Q10 92 14 88 M68 102 Q72 93 77 90"
          stroke="#35822b"
          strokeWidth="2.6"
          strokeLinecap="round"
          fill="none"
        />
      </g>

      {/* ---------- Left Sweet Pink Prairie Clover ---------- */}
      <g className="meadow-sway meadow-sway-1" style={{ transformOrigin: '115px 168px' }}>
        <g
          ref={(el) => {
            flowerRefs.current.clover = el;
          }}
          style={{ transformOrigin: '115px 168px' }}
        >
          <path d="M115 168 Q112 150 115 130" stroke="#35822b" strokeWidth="3.4" strokeLinecap="round" fill="none" />
          <ellipse cx="107" cy="154" rx="7" ry="4" transform="rotate(-24 107 154)" fill="#49a838" />
          <ellipse cx="123" cy="151" rx="7" ry="4" transform="rotate(24 123 151)" fill="#49a838" />
          <circle cx="115" cy="127" r="9.5" fill="#ec4899" stroke="#9d174d" strokeWidth="1.6" />
          <circle cx="111.5" cy="124" r="5.2" fill="#f472b6" />
          <circle cx="118.5" cy="125" r="4.6" fill="#f9a8d4" opacity="0.85" />
          <circle cx="115" cy="121.5" r="3.4" fill="#fbcfe8" opacity="0.85" />
        </g>
      </g>

      {/* ---------- Right Iowa Prairie Wildflower Patch (3 Blossoms + Lush Foliage) ---------- */}
      <g>
        {/* Back foliage & prairie grass blades */}
        <path
          d="M224 170 Q216 146 210 132 M258 170 Q256 142 262 124 M296 170 Q302 146 312 134 M322 170 Q328 154 333 144"
          stroke="#2f7d28"
          strokeWidth="3"
          strokeLinecap="round"
          fill="none"
        />

        {/* 1. Golden Black-Eyed Susan (x=238, y=110) */}
        <g className="meadow-sway meadow-sway-2" style={{ transformOrigin: '240px 169px' }}>
          <g
            ref={(el) => {
              flowerRefs.current.susan = el;
            }}
            style={{ transformOrigin: '240px 169px' }}
          >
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
        </g>

        {/* 2. Tall Purple Prairie Coneflower (x=278, y=96) */}
        <g className="meadow-sway meadow-sway-3" style={{ transformOrigin: '276px 170px' }}>
          <g
            ref={(el) => {
              flowerRefs.current.coneflower = el;
            }}
            style={{ transformOrigin: '276px 170px' }}
          >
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
        </g>

        {/* 3. Sunny Prairie Daisy (x=308, y=128) */}
        <g className="meadow-sway meadow-sway-1" style={{ transformOrigin: '304px 169px' }}>
          <g
            ref={(el) => {
              flowerRefs.current.daisy = el;
            }}
            style={{ transformOrigin: '304px 169px' }}
          >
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
      </g>

      {/* Fading golden flight ribbon & floating pollen sparkles */}
      <path
        ref={flightTrailRef}
        d=""
        fill="none"
        stroke={trailStroke}
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeDasharray="3 5"
        opacity="0"
      />
      <g ref={sparkGroupRef} />

      {/* ---------- Sunny the Prairie Honeybee (Autonomous 60fps Flyer) ---------- */}
      <g ref={beeGroupRef} transform="translate(162 78) rotate(-4)">
        <g ref={beeBodyFlipRef}>
          {/* Back fluttering wing */}
          <ellipse
            ref={wingBackRef}
            cx="-7"
            cy="-17"
            rx="17"
            ry="8.5"
            transform="rotate(-22 -7 -17)"
            fill={wingFill}
            stroke={wingStroke}
            strokeWidth="1.6"
          />
          {/* Front fluttering wing */}
          <ellipse
            ref={wingFrontRef}
            cx="7"
            cy="-19"
            rx="15.5"
            ry="8"
            transform="rotate(18 7 -19)"
            fill={wingFill}
            stroke={wingStroke}
            strokeWidth="1.6"
          />
          {/* Plump striped honeybee abdomen */}
          <ellipse cx="-6" cy="0" rx="22" ry="15.5" fill="#fbbf24" stroke="#3b200c" strokeWidth="2.4" />
          <path d="M-17 -13 Q-20 0 -17 13" stroke="#3b200c" strokeWidth="5.2" strokeLinecap="round" fill="none" />
          <path d="M-4 -14.5 Q-7 0 -4 14.5" stroke="#3b200c" strokeWidth="5.5" strokeLinecap="round" fill="none" />
          {/* Little stinger tip */}
          <path d="M-28 -1.5 L-34 0.5 L-28 2.5 Z" fill="#3b200c" />
          {/* Warm sunlit back highlight */}
          <ellipse cx="-10" cy="-7" rx="10.5" ry="3.6" fill="#fef08a" opacity="0.62" />
          {/* Golden pollen basket on hind leg */}
          <circle cx="-8" cy="14" r="4.2" fill="#f59e0b" stroke="#78350f" strokeWidth="1.2" />
          {/* Cheerful fuzzy head + antennae */}
          <circle cx="15" cy="-2.5" r="12.8" fill="#6b3d17" stroke="#3b200c" strokeWidth="2.2" />
          <path d="M11 -14 Q16 -25 24 -26.5" stroke="#3b200c" strokeWidth="2.1" strokeLinecap="round" fill="none" />
          <path d="M18 -13 Q24 -22.5 32 -22.5" stroke="#3b200c" strokeWidth="2.1" strokeLinecap="round" fill="none" />
          <circle cx="24" cy="-26.5" r="2.4" fill="#fbbf24" />
          <circle cx="32" cy="-22.5" r="2.4" fill="#fbbf24" />
          {/* Friendly eyes, rosy cheeks & smile */}
          <circle cx="14.5" cy="-5" r="3.9" fill="#fff" />
          <circle cx="23.5" cy="-5" r="3.9" fill="#fff" />
          <circle cx="15.8" cy="-4.7" r="2" fill="#26323a" />
          <circle cx="24.8" cy="-4.7" r="2" fill="#26323a" />
          <circle cx="16.4" cy="-5.6" r="0.8" fill="#fff" />
          <circle cx="25.4" cy="-5.6" r="0.8" fill="#fff" />
          <circle cx="10.8" cy="1.2" r="2.4" fill="#ff8aa0" opacity="0.65" />
          <circle cx="26.8" cy="1.2" r="2.4" fill="#ff8aa0" opacity="0.65" />
          <path d="M15 3.2 q4.4 3.8 8.8 0" stroke="#fde68a" strokeWidth="2" fill="none" strokeLinecap="round" />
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
  'Ope! Ready to buzz, neighbor?',
  'Clover honey’s sweet after a summer rain!',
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
  onTap,
  featuredToday,
  pinnedNeighborPhoto,
  onOpenNeighborPhoto,
}: {
  progress: Progress;
  harvestDrop?: HomeHarvestDrop | null;
  onPlay: () => void;
  onPlayDaily: () => void;
  onOpenDailyRewards: () => void;
  onOpenPostcards: () => void;
  onOpenRanks: () => void;
  onOpenShowdown: () => void;
  onTap: () => void;
  /** Today's featured player photo, if one is scheduled. */
  featuredToday: FeaturedPuzzle | null;
  /** Current Neighbor Gallery snapshot pinned on the farm screen, if any. */
  pinnedNeighborPhoto: CommunityPhoto | null;
  onOpenNeighborPhoto: () => void;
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

  const today = todayDateKey();
  const dailyDone = progress.lastDailyDate === today;
  const todayBestCleanMs = progress.bestCleanDailyMs[today];
  const todayBestLabel =
    todayBestCleanMs !== undefined
      ? todayBestCleanMs < 60_000
        ? `${Math.max(0.1, todayBestCleanMs / 1000).toFixed(1)}s`
        : `${Math.floor(todayBestCleanMs / 60_000)}:${((todayBestCleanMs % 60_000) / 1000).toFixed(1).padStart(4, '0')}`
      : null;
  const now = useNow(15_000);
  const showdownState = settleShowdown(progress, now).showdown;
  const sponsorBundle = useLiveSponsors();
  const weeklyPresenter = ENABLE_SPONSORS ? resolvePrizePresenter(sponsorBundle, 'week', now) : null;
  const weekReset = periodResetInfo('week', now);
  const sponsoredDaily =
    ENABLE_SPONSORS && featuredToday
      ? (featuredToday.sponsorName ??
        (featuredToday.sponsorshipId || featuredToday.sponsorId
          ? resolveSponsoredPuzzleFlight(sponsorBundle, today)?.sponsorName
          : null) ??
        null)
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
        className={`daily-stop ${dailyDone ? 'is-done' : ''} ${featuredToday ? 'is-featured' : ''}`}
        onClick={onPlayDaily}
        aria-label={`Daily Puzzle${sponsoredDaily ? ` (Sponsored by ${sponsoredDaily})` : featuredToday ? `: a neighbor's photo, ${featuredToday.title}` : ''}${dailyDone ? ', completed today — tap to replay for a faster clean 3-star time (0 Pop Cans)' : `, earn +${DAILY_BONUS_COINS} bonus coins`}. Streak: ${progress.dailyStreak} days.`}
      >
        <span className="daily-stop-emblem">
          <DailyRibbonBadge done={dailyDone} featured={Boolean(featuredToday)} />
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
            ? 'Sponsored Daily'
            : dailyDone
              ? todayBestLabel
                ? `Daily · ⏱ ${todayBestLabel}`
                : 'Daily · Replay Time'
              : 'Daily Puzzle'}
        </span>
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

      <button
        type="button"
        className={`home-region-sign ${weeklyPresenter ? 'has-sponsor-above' : ''}`}
        onClick={() => {
          onTap();
          onOpenPostcards();
        }}
        aria-label={
          allDone
            ? `Iowa Counties: all ${CHAPTERS.length} counties explored. Open the Iowa map.`
            : `Iowa Levels: touring ${chapter.county}, county ${chapter.index + 1} of ${CHAPTERS.length}. Open the Iowa map.`
        }
      >
        <span className="home-region-kicker">
          <svg className="home-region-iowa" viewBox="0 0 36 24" width="20" height="14" aria-hidden="true">
            <path
              d="M 2 3 L 30 3 L 33 7 L 31 12 L 34 15 L 30 19 L 27 22 L 7 22 L 5 15 L 2 9 Z"
              fill="#f59e0b"
              stroke="#78350f"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
          </svg>
          <span>Iowa Counties</span>
        </span>
        <span className="home-region-sub">
          {allDone
            ? `All ${CHAPTERS.length} Counties Explored`
            : `Iowa Levels · County ${chapter.index + 1} of ${CHAPTERS.length}`}
        </span>
      </button>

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

      {pinnedNeighborPhoto && (
        <button
          type="button"
          className={`neighbor-polaroid-pin ${weeklyPresenter ? 'has-sponsor-above' : ''}`}
          onClick={() => {
            onTap();
            onOpenNeighborPhoto();
          }}
          aria-label={`Neighbor Photo: ${pinnedNeighborPhoto.title} (${pinnedNeighborPhoto.county}). Tap to view postcard.`}
        >
          <span className="neighbor-polaroid-card">
            <span className="neighbor-polaroid-tape" aria-hidden="true" />
            <span
              className="neighbor-polaroid-thumb"
              style={{ backgroundImage: `url(${pinnedNeighborPhoto.photo})` }}
            >
              <span className="neighbor-polaroid-cam" aria-hidden="true">
                <Camera size={10} />
              </span>
            </span>
            <span className="neighbor-polaroid-caption">
              {pinnedNeighborPhoto.town ||
                pinnedNeighborPhoto.county.replace(/ County$/i, '').replace(/^Unknown$/i, 'Iowa')}
            </span>
          </span>
          <span className="neighbor-polaroid-label">Neighbor Photo</span>
        </button>
      )}

      <button
        type="button"
        className="mascot-button"
        onClick={() => {
          onTap();
          if (quipVisible) setQuipIndex((index) => (index + 1) % TILLY_QUIPS.length);
          setQuipVisible(true);
          setBeeZipNonce((n) => n + 1);
        }}
        aria-label="Tap Sunny the honeybee for an Iowa saying"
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
            <b>Clean Water Bee Flair</b> — shimmering sky-blue honeybee wings &amp; aqua-gold pollen trail in puzzles
          </span>
        </li>
        <li>
          <Check size={14} strokeWidth={3} />
          <span>
            <b>100% Fair Play</b> — zero Pop Cans, coins, boosters, Honey Jars, or speed advantages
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
            Coins are earned by playing. Clear new levels, finish counties, and play the Daily Puzzle to earn more.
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
      <ellipse cx="13" cy="18" rx="8.5" ry="5" transform="rotate(-24 13 18)" fill="rgba(255,255,255,0.9)" stroke="#93c5fd" strokeWidth="1.4" />
      <ellipse cx="27" cy="18" rx="8.5" ry="5" transform="rotate(24 27 18)" fill="rgba(255,255,255,0.9)" stroke="#93c5fd" strokeWidth="1.4" />
      <ellipse cx="20" cy="24" rx="7.6" ry="9.4" fill="#fbbf24" stroke="#3b200c" strokeWidth="2" />
      <path d="M13.4 22 Q20 23.6 26.6 22 M13.8 26.8 Q20 28.4 26.2 26.8" stroke="#3b200c" strokeWidth="2.6" strokeLinecap="round" fill="none" />
      <circle cx="20" cy="13.5" r="5" fill="#6b3d17" stroke="#3b200c" strokeWidth="1.6" />
      <path d="M17.5 9.2 Q15.5 5.6 13.2 5.4 M22.5 9.2 Q24.5 5.6 26.8 5.4" stroke="#3b200c" strokeWidth="1.8" strokeLinecap="round" fill="none" />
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
  onPick,
  onPickFuture,
}: {
  progress: Progress;
  onPick: (chapter: Chapter) => void;
  onPickFuture: (county: string) => void;
}) {
  const currentChapter = chapterOf(currentLevelId(progress)).index;
  const byName = new Map(CHAPTERS.map((chapter) => [chapter.county.replace(/ County$/, ''), chapter]));
  return (
    <svg className="iowa-map" viewBox={`0 0 ${MAP.width} ${MAP.height}`} role="img" aria-label="Chapter One map of 10 playable Iowa counties and 89 photo-submission counties">
      {MAP.counties.map((county) => {
        const chapter = byName.get(county.name);
        const state = countyState(progress, chapter, currentChapter);
        return (
          <path
            key={county.fips}
            d={county.d}
            className={`county county-${state}`}
            onClick={chapter ? () => onPick(chapter) : () => onPickFuture(county.name)}
          >
            <title>{chapter ? `${county.name} County (Chapter One)` : `${county.name} County · tap to send an Iowa photo`}</title>
          </path>
        );
      })}
      {MAP.counties
        .filter((county) => byName.has(county.name))
        .map((county) => {
          const chapter = byName.get(county.name)!;
          const state = countyState(progress, chapter, currentChapter);
          return (
            <g key={county.fips} className={`map-pin pin-${state}`} transform={`translate(${county.cx} ${county.cy})`}>
              {state === 'current' && <circle className="pin-pulse" r="14" />}
              <circle r="9" />
              <text y="4">{chapter.index + 1}</text>
            </g>
          );
        })}
    </svg>
  );
}

function NeighborsAlbum({
  progress,
  featured,
  onPlay,
}: {
  progress: Progress;
  featured: FeaturedPuzzle[];
  onPlay: (puzzle: FeaturedPuzzle) => void;
}) {
  if (featured.length === 0) return null;
  return (
    <section className="neighbors" aria-labelledby="neighbors-title">
      <header className="neighbors-head">
        <h3 id="neighbors-title">
          <Star size={16} fill="currentColor" /> Neighbors&apos; Postcards
        </h3>
        <small>
          {featured.filter((item) => progress.neighborPostcards.includes(item.day)).length}/{featured.length} played · photos
          from players
        </small>
      </header>
      <div className="neighbors-row">
        {featured.map((puzzle) => {
          const played = progress.neighborPostcards.includes(puzzle.day);
          return (
            <button
              key={puzzle.day}
              className={`neighbor-card ${played ? 'played' : ''}`}
              onClick={() => onPlay(puzzle)}
              aria-label={`${puzzle.title}, ${puzzle.county}. Photo by ${puzzle.credit}. ${formatDay(puzzle.day)}. ${played ? 'Played. Tap to replay.' : 'Tap to play.'}`}
            >
              <span className="neighbor-photo" style={{ backgroundImage: `url(${puzzle.photo})` }}>
                {played && (
                  <span className="neighbor-check">
                    <Check size={12} strokeWidth={3} />
                  </span>
                )}
              </span>
              <span className="neighbor-title">{puzzle.title}</span>
              <span className="neighbor-meta">
                {puzzle.credit} · {formatDay(puzzle.day)}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function PostcardsTab({
  progress,
  photoReward,
  onOpen,
  onPlayLevel,
  onSendPhoto,
  onOpenEditions,
  onRedeemInviteCode,
  onTap,
  featured,
  onPlayNeighbor,
}: {
  progress: Progress;
  photoReward: number;
  onOpen: (level: Level) => void;
  onPlayLevel: (levelId: number) => void;
  onSendPhoto: (county?: string) => void;
  onOpenEditions: () => void;
  onRedeemInviteCode?: (rawCode: string) => { ok: boolean; error?: string; unlockedCoins: number };
  onTap: () => void;
  featured: FeaturedPuzzle[];
  onPlayNeighbor: (puzzle: FeaturedPuzzle) => void;
}) {
  const countiesDone = CHAPTERS.filter((chapter) => chapterComplete(progress, chapter)).length;
  const currentChapter = chapterOf(currentLevelId(progress)).index;
  const nextActiveId = currentLevelId(progress);
  const votedState = MIDWEST_STATES.find((item) => item.code === progress.votedNextState) ?? null;
  const scrollTo = (chapter: Chapter) =>
    document.getElementById(`county-${chapter.index}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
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
        <IowaMap progress={progress} onPick={scrollTo} onPickFuture={(county) => onSendPhoto(county)} />
        <div className="map-legend">
          <span>
            <i className="lg-done" /> Explored
          </span>
          <span>
            <i className="lg-current" /> Touring now
          </span>
          <span>
            <i className="lg-planned" /> Chapter 1 route
          </span>
          <span>
            <i className="lg-future" /> Send a photo (89)
          </span>
        </div>
      </div>

      <button className="send-photo-card" onClick={() => onSendPhoto()}>
        <span className="send-photo-icon">
          <Camera size={24} />
        </span>
        <span className="send-photo-text">
          <b>Share a Hometown Photo</b>
          <small>Show off your home state in the Neighbor Gallery &amp; inspire new puzzle art!</small>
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

      <NeighborsAlbum progress={progress} featured={featured} onPlay={onPlayNeighbor} />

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
  const [copied, setCopied] = useState(false);

  const handleShare = async () => {
    const outcome = await shareContent({
      title: `${level.name} — ${APP_NAME}`,
      text: buildLandmarkShareText({
        name: level.name,
        location: level.location,
        county: level.county,
        inviteCode,
      }),
      url: shareLinkWithInvite(inviteCode),
      dialogTitle: 'Send Postcard',
    });
    if (outcome === 'copied') {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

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
          <button type="button" className="chunky chunky-blue postcard-share-btn" onClick={() => void handleShare()}>
            <Share2 size={16} /> {copied ? 'Postcard Link Copied!' : 'Send Postcard'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function NeighborPhotoModal({
  photos,
  index,
  inviteCode,
  onChangeIndex,
  onSendPhoto,
  onClose,
}: {
  photos: CommunityPhoto[];
  index: number;
  inviteCode?: string | null;
  onChangeIndex: (nextIndex: number) => void;
  onSendPhoto: () => void;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const photo = photos[index] ?? photos[0];
  if (!photo) return null;
  const multiple = photos.length > 1;

  const handleShare = async () => {
    const outcome = await shareContent({
      title: `${photo.title} — ${APP_NAME}`,
      text: buildNeighborSnapshotShareText({
        title: photo.title,
        town: photo.town,
        county: photo.county,
        credit: photo.credit,
      }),
      url: shareLinkWithInvite(inviteCode),
      dialogTitle: 'Share Neighbor Postcard',
    });
    if (outcome === 'copied') {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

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
        onClose={onClose}
      >
        {multiple && (
          <div className="neighbor-polaroid-pager" aria-label="Browse neighbor snapshots">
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

        <div className="neighbor-modal-actions">
          <button type="button" className="neighbor-share-btn" onClick={() => void handleShare()}>
            <Share2 size={14} /> {copied ? 'Copied!' : 'Share Postcard'}
          </button>
          <button type="button" className="neighbor-send-own" onClick={onSendPhoto}>
            <Mail size={14} /> Share a photo from your town
          </button>
        </div>
      </NeighborPostcardCard>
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
          <h3>Where Should Our Honeybees Buzz Next?</h3>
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
                Compete for self-funded cash prizes—<b>$50 Weekly</b>, <b>$100 Monthly</b>, and a{' '}
                <b>$1,000 Yearly Grand Prize</b>—until local sponsors join! Subject to Iowa 18+ eligibility &amp;
                official rules. No purchase necessary, and purchases never improve your rank.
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
  sponsorBundle,
  panel,
  onPanelChange,
  onChange,
  onSupporterPassChange,
  onReset,
  onClose,
  onOpenRules,
  onOpenEditions,
  onOpenOffers,
  onOpenWelcome,
}: {
  settings: Settings;
  hasSupporterPass: boolean;
  sponsorBundle: LiveSponsorBundle;
  panel: SettingsSubpanel;
  onPanelChange: (panel: SettingsSubpanel) => void;
  onChange: (settings: Settings) => void;
  onSupporterPassChange?: (active: boolean) => void;
  onReset: () => void;
  onClose: () => void;
  onOpenRules: () => void;
  onOpenEditions: () => void;
  onOpenOffers: () => void;
  onOpenWelcome: () => void;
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
                    : 'Reset?'}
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
                <RotateCcw size={18} /> Reset Progress
              </button>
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
  onPhotoSubmitted: () => number;
  /** Featured player-photo puzzles (newest first) and today's, if any. */
  featured: FeaturedPuzzle[];
  featuredToday: FeaturedPuzzle | null;
  /** Approved Neighbor Gallery snapshots (merged with neighbor Daily Puzzles). */
  communityPhotos: CommunityPhoto[];
  /** Marks a Neighbor Gallery photo as viewed for smart rotation. */
  onViewCommunityPhoto: (photoId: string) => void;
  onPlayNeighbor: (puzzle: FeaturedPuzzle) => void;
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
  /** Optional ref allowing Android hardware back button to dismiss open Home modals/tabs cleanly. */
  backActionRef?: MutableRefObject<(() => boolean) | null>;
}) {
  const [tab, setTab] = useState<Tab>(() => (openRanksSignal ? 'ranks' : 'home'));
  const [ranksTarget, setRanksTarget] = useState<{ subTab: RanksSubTab; nonce: number } | null>(
    openRanksSignal ?? null,
  );

  useEffect(() => {
    if (!openRanksSignal) return;
    setRanksTarget(openRanksSignal);
    setTab('ranks');
  }, [openRanksSignal]);
  const hadSeenWelcomeOnMount = useRef(progress.seenFeatures.includes(WELCOME_INTRO_FEATURE));
  const [welcomeOpen, setWelcomeOpen] = useState(() => !progress.seenFeatures.includes(WELCOME_INTRO_FEATURE));
  const [dailyRewardsOpen, setDailyRewardsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsPanel, setSettingsPanel] = useState<SettingsSubpanel>('main');
  const [editionsOpen, setEditionsOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [offersOpen, setOffersOpen] = useState(false);
  const [viewing, setViewing] = useState<Level | null>(null);
  const [neighborModal, setNeighborModal] = useState<{ list: CommunityPhoto[]; index: number } | null>(null);
  const [dieselOverride, setDieselOverride] = useState<number | undefined>(() =>
    harvestDrop && harvestDrop.dieselEarned > 0 ? harvestDrop.dieselBefore : undefined,
  );
  const [dieselRolling, setDieselRolling] = useState(false);
  const [dieselGain, setDieselGain] = useState<number | undefined>(undefined);
  const sponsorBundle = useLiveSponsors();
  const homePhotos = useMemo(
    () => homeCommunityPhotos(communityPhotos, progress.seenCommunityPhotos),
    [communityPhotos, progress.seenCommunityPhotos],
  );
  // undefined = closed; '' = open without a county; otherwise the county tapped on the map.
  const [sendCounty, setSendCounty] = useState<string | undefined>(undefined);
  const go = (next: Tab) => {
    onTap();
    if (next === 'ranks') {
      setRanksTarget(null);
    }
    setTab(next);
  };
  const openRanksSubTab = (subTab: RanksSubTab) => {
    setRanksTarget((prev) => ({ subTab, nonce: (prev?.nonce ?? 0) + 1 }));
    setTab('ranks');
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
      if (sendCounty !== undefined) {
        setSendCounty(undefined);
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
  }, [backActionRef, welcomeOpen, onWelcomeDismiss, dailyRewardsOpen, sendCounty, neighborModal, viewing, editionsOpen, rulesOpen, offersOpen, settingsOpen, settingsPanel, tab]);

  const openNeighborModal = () => {
    if (homePhotos.length === 0) return;
    setNeighborModal({ list: homePhotos, index: 0 });
    onViewCommunityPhoto(homePhotos[0].id);
  };

  return (
    <div className={`home-screen tab-${tab}`}>
      {tab === 'home' && (
        <header className="home-top">
          <button
            type="button"
            className="avatar avatar-button"
            onClick={() => {
              onTap();
              openRanksSubTab('leaderboard');
            }}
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
            onOpenRanks={() => {
              onTap();
              openRanksSubTab('leaderboard');
            }}
            onOpenShowdown={() => openRanksSubTab('showdown')}
            onTap={onTap}
            featuredToday={featuredToday}
            pinnedNeighborPhoto={homePhotos[0] ?? null}
            onOpenNeighborPhoto={openNeighborModal}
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
            onProfileSaved={onProfileSaved}
            onRedeemInviteCode={onRedeemInviteCode}
            onTap={onTap}
            initialSubTab={ranksTarget?.subTab}
            subTabSignalNonce={ranksTarget?.nonce}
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
            onOpen={setViewing}
            onPlayLevel={onPlayLevel}
            onSendPhoto={(county) => {
              onTap();
              setSendCounty(county ?? '');
            }}
            onOpenEditions={() => {
              onTap();
              setEditionsOpen(true);
            }}
            onRedeemInviteCode={onRedeemInviteCode}
            onTap={onTap}
            featured={featured}
            onPlayNeighbor={onPlayNeighbor}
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
          sponsorBundle={sponsorBundle}
          panel={settingsPanel}
          onPanelChange={setSettingsPanel}
          onChange={onSettingsChange}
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
          index={neighborModal.index}
          inviteCode={progress.leaderboardProfile?.handle || progress.inviteCode}
          onChangeIndex={(nextIdx) => {
            onTap();
            const target = neighborModal.list[nextIdx];
            setNeighborModal({ list: neighborModal.list, index: nextIdx });
            if (target) onViewCommunityPhoto(target.id);
          }}
          onSendPhoto={() => {
            onTap();
            setNeighborModal(null);
            setSendCounty('');
          }}
          onClose={() => setNeighborModal(null)}
        />
      )}
      {sendCounty !== undefined && (
        <SubmitPhotoModal
          initialCounty={sendCounty || undefined}
          rewardCoins={photoReward}
          onSubmitted={onPhotoSubmitted}
          onClose={() => setSendCounty(undefined)}
          onTap={onTap}
        />
      )}
    </div>
  );
}
