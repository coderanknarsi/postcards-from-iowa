import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Flame,
  Lock,
  Mail,
  MapPin,
  Settings as SettingsIcon,
  ShieldCheck,
  ShoppingBasket,
  Trophy,
  Users,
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
import { CHAPTERS, dailyChallengeLevel, LEVELS, type Chapter, type Level } from './game';
import iowaMap from './iowa-map.json';
import { CREDITS, PostcardPhoto, PostmarkStamp, photoUrl } from './Postcard';
import { homeCommunityPhotos, type CommunityPhoto } from './communityPhotos';
import { SubmitPhotoModal } from './SubmitPhotoModal';
import { APP_NAME, APP_VERSION } from './brand';
import { Logo } from './Logo';
import { formatDay, type FeaturedPuzzle } from './featured';
import { DieselPill, useNow } from './diesel';
import { BOOSTER_ICONS, BOOSTERS, type BoosterId } from './boosters';
import { OffersModal, OurIowaSponsorsPanel } from './OffersModal';
import { PopCan } from './PopCan';
import { LEADERBOARD_UNLOCK, OfficialRulesModal, RanksTab } from './RanksTab';
import { SponsorLockup, useLiveSponsors } from './SponsorLockup';
import {
  resolvePrizePresenter,
  resolveSponsoredPuzzleFlight,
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
  levelById,
  levelStars,
  POSTCARD_LEVELS,
  postcardsCollected,
  todayDateKey,
  totalStars,
  type LeaderboardProfile,
  type Progress,
  type Settings,
} from './progress';

export type Tab = 'shop' | 'ranks' | 'home' | 'club' | 'postcards';

const CLUB_UNLOCK = 20;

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

function CoinPill({ coins, onAdd }: { coins: number; onAdd?: () => void }) {
  return (
    <button className="coin-pill" onClick={onAdd} aria-label={`${coins} coins. Open shop.`}>
      <Coin />
      <b>{coins.toLocaleString()}</b>
      {onAdd && (
        <span className="coin-plus">
          <Plus size={11} strokeWidth={4} />
        </span>
      )}
    </button>
  );
}

function LockedPanel({ title, art, message }: { title: string; art: ReactNode; message: string }) {
  return (
    <div className="tab-locked">
      <h2 className="tab-title">{title}</h2>
      <div className="locked-art">{art}</div>
      <p className="locked-message">{message}</p>
    </div>
  );
}

/* ---------- home scene (original Iowa farm art) ---------- */

function MascotTractor() {
  return (
    <svg className="mascot" viewBox="0 0 220 170" role="img" aria-label="Tilly the tractor">
      <ellipse cx="110" cy="160" rx="92" ry="9" fill="rgba(60,30,10,.25)" />
      <rect x="128" y="34" width="9" height="40" rx="3" fill="#3d3d3d" />
      <rect x="125" y="28" width="15" height="8" rx="3" fill="#2a2a2a" />
      <rect x="40" y="70" width="140" height="50" rx="14" fill="#2e8b3e" />
      <rect x="96" y="76" width="92" height="40" rx="12" fill="#43a94f" />
      <rect x="100" y="98" width="84" height="6" rx="3" fill="#ffd23f" />
      <rect x="36" y="18" width="62" height="64" rx="10" fill="#2e8b3e" />
      <rect x="30" y="10" width="74" height="13" rx="6" fill="#ffd23f" />
      <rect x="46" y="28" width="42" height="34" rx="6" fill="#bfe8ff" />
      <path d="M50 32h12l-14 22v-14z" fill="#fff" opacity=".6" />
      {/* friendly face on the grille */}
      <circle cx="160" cy="87" r="8" fill="#fff" />
      <circle cx="184" cy="87" r="8" fill="#fff" />
      <circle cx="162" cy="88" r="4" fill="#26323a" />
      <circle cx="185" cy="88" r="4" fill="#26323a" />
      <circle cx="163.5" cy="86.5" r="1.4" fill="#fff" />
      <circle cx="186.5" cy="86.5" r="1.4" fill="#fff" />
      <path d="M163 108q10 8 20 0" stroke="#1e5e28" strokeWidth="3.5" fill="none" strokeLinecap="round" />
      <circle cx="154" cy="102" r="4" fill="#ff8aa0" opacity=".6" />
      <circle cx="191" cy="102" r="4" fill="#ff8aa0" opacity=".6" />
      {/* wheels */}
      <circle cx="70" cy="125" r="36" fill="#26282c" />
      <circle cx="70" cy="125" r="31" fill="none" stroke="#3c3f45" strokeWidth="5" strokeDasharray="6 5" />
      <circle cx="70" cy="125" r="17" fill="#ffd23f" />
      <circle cx="70" cy="125" r="6" fill="#d99c12" />
      <circle cx="170" cy="138" r="21" fill="#26282c" />
      <circle cx="170" cy="138" r="10" fill="#ffd23f" />
      <circle cx="170" cy="138" r="4" fill="#d99c12" />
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
  'Ope! Ready to roll, neighbor?',
  'Knee-high by the Fourth of July!',
  'Save room for gas-station breakfast pizza!',
  'Found any spring morels in the timber?',
  'Pork tenderloin bigger than the plate!',
  'Two-finger wave on every gravel road!',
  'Meet ya by the Butter Cow at the Fair!',
  'Watch for deer along Highway 30!',
];

function HomeTab({
  progress,
  onPlay,
  onPlayDaily,
  onOpenPostcards,
  onOpenRanks,
  onTap,
  featuredToday,
  pinnedNeighborPhoto,
  onOpenNeighborPhoto,
}: {
  progress: Progress;
  onPlay: () => void;
  onPlayDaily: () => void;
  onOpenPostcards: () => void;
  onOpenRanks: () => void;
  onTap: () => void;
  /** Today's featured player photo, if one is scheduled. */
  featuredToday: FeaturedPuzzle | null;
  /** Current Neighbor Gallery snapshot pinned on the farm screen, if any. */
  pinnedNeighborPhoto: CommunityPhoto | null;
  onOpenNeighborPhoto: () => void;
}) {
  const [quipIndex, setQuipIndex] = useState(() => progress.cleared.length % TILLY_QUIPS.length);
  // Tilly only talks when tapped, then the bubble fades away so the farm stays calm.
  const [quipVisible, setQuipVisible] = useState(false);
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
  const nextPhoto = nextPostcard ? photoUrl(nextPostcard) : null;
  const standing = rankForPopCans(progress.popCans);

  const today = todayDateKey();
  const dailyDone = progress.lastDailyDate === today;
  const dailyPreview = featuredToday ? featuredToday.photo : photoUrl(dailyChallengeLevel(today));
  const now = useNow(15_000);
  const sponsorBundle = useLiveSponsors();
  const weeklyPresenter = resolvePrizePresenter(sponsorBundle, 'week', now);
  const weekReset = periodResetInfo('week', now);
  const sponsoredDaily = featuredToday
    ? (featuredToday.sponsorName ??
      (featuredToday.sponsorshipId || featuredToday.sponsorId
        ? resolveSponsoredPuzzleFlight(sponsorBundle, today)?.sponsorName
        : null) ??
      null)
    : null;

  return (
    <div className="home-tab">
      <FarmScene />
      <button className="collection-banner" onClick={onOpenPostcards} aria-label={`Postcards ${collected} of ${POSTCARD_LEVELS.length}. Open the Iowa map.`}>
        <span className="banner-icon">
          <Mail size={16} />
        </span>
        <span className="banner-track">
          <span className="banner-fill" style={{ width: `${(collected / POSTCARD_LEVELS.length) * 100}%` }} />
          <span className="banner-text">
            Postcards {collected} / {POSTCARD_LEVELS.length}
          </span>
        </span>
      </button>

      <button
        type="button"
        className="home-rank-chip"
        onClick={onOpenRanks}
        aria-label={`Rank: ${standing.title}, ${progress.popCans} Pop Cans. Open Leaderboard.`}
      >
        <span className="home-rank-row">
          <PopCan size={13} />
          <span>{standing.title}</span>
          <span className="home-rank-count">{progress.popCans.toLocaleString()}</span>
        </span>
        <span className="home-rank-bar" aria-hidden="true">
          <span className="home-rank-fill" style={{ width: `${Math.round(standing.progressFraction * 100)}%` }} />
        </span>
      </button>

      {!allDone && (
        <button
          className="next-stop"
          onClick={onOpenPostcards}
          aria-label={`Now touring ${chapter.county}, level ${level.chapterStep} of ${chapter.levelIds.length}. Open the Iowa map.`}
        >
          <span className="next-stop-photo" style={nextPhoto ? { backgroundImage: `url(${nextPhoto})` } : undefined}>
            <Lock size={14} />
          </span>
          <span className="next-stop-label">
            {chapter.county.replace(/ County$/, '')} {level.chapterStep}/{chapter.levelIds.length}
          </span>
        </button>
      )}

      <button
        className={`daily-stop ${dailyDone ? 'is-done' : ''} ${featuredToday ? 'is-featured' : ''}`}
        onClick={onPlayDaily}
        aria-label={`Daily Puzzle${sponsoredDaily ? ` (Sponsored by ${sponsoredDaily})` : featuredToday ? `: a neighbor's photo, ${featuredToday.title}` : ''}${dailyDone ? ', completed today' : `, earn +${DAILY_BONUS_COINS} bonus coins`}. Streak: ${progress.dailyStreak} days.`}
      >
        <span className="daily-stop-photo" style={dailyPreview ? { backgroundImage: `url(${dailyPreview})` } : undefined}>
          {dailyDone ? <Check size={16} strokeWidth={3} /> : <Calendar size={14} />}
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
        <span className="daily-stop-label">{sponsoredDaily ? 'Sponsored Daily' : 'Daily Puzzle'}</span>
      </button>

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

      {pinnedNeighborPhoto && (
        <button
          type="button"
          className={`neighbor-polaroid-pin ${weeklyPresenter ? 'has-sponsor-above' : ''}`}
          onClick={() => {
            onTap();
            onOpenNeighborPhoto();
          }}
          aria-label={`Neighbor Snapshot: ${pinnedNeighborPhoto.title} (${pinnedNeighborPhoto.county}). Tap to view postcard.`}
        >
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
            {pinnedNeighborPhoto.town || pinnedNeighborPhoto.county.replace(/ County$/i, '')}
          </span>
        </button>
      )}

      <button
        type="button"
        className="mascot-button"
        onClick={() => {
          onTap();
          if (quipVisible) setQuipIndex((index) => (index + 1) % TILLY_QUIPS.length);
          setQuipVisible(true);
        }}
        aria-label="Tap Tilly the tractor for an Iowa saying"
      >
        {quipVisible && (
          <span className="tilly-quip" key={quipIndex} role="status">
            {TILLY_QUIPS[quipIndex]}
          </span>
        )}
        <MascotTractor />
      </button>

      <div className="play-area">
        <button className="play-button" onClick={onPlay}>
          {allDone ? 'Play Again' : `Level ${levelId}`}
        </button>
        {/* Only flag the difficulty spikes; easy and normal levels just say "Level N". */}
        {!allDone && (level.difficulty.tier === 'Hard' || level.difficulty.tier === 'Super Hard') && (
          <span className={`tier-badge tier-${level.difficulty.tier.toLowerCase().replace(' ', '-')}`}>
            {level.difficulty.tier} level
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

function ShopTab({
  progress,
  onBuyBooster,
}: {
  progress: Progress;
  onBuyBooster: (id: BoosterId) => void;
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
      </div>
      {notice && (
        <div className="toast" role="status" onClick={() => setNotice(false)}>
          Purchases open with the Google Play version of the game.
        </div>
      )}
    </div>
  );
}

function TractorBadge() {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <rect x="6" y="18" width="26" height="10" rx="3" fill="#43a94f" />
      <rect x="8" y="8" width="12" height="13" rx="2" fill="#2e8b3e" />
      <rect x="10" y="11" width="8" height="6" rx="1" fill="#bfe8ff" />
      <circle cx="13" cy="29" r="7" fill="#26282c" />
      <circle cx="13" cy="29" r="3" fill="#ffd23f" />
      <circle cx="29" cy="31" r="4.5" fill="#26282c" />
      <circle cx="29" cy="31" r="2" fill="#ffd23f" />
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
    <svg className="iowa-map" viewBox={`0 0 ${MAP.width} ${MAP.height}`} role="img" aria-label="Map of Iowa's 99 counties">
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
            <title>{chapter ? `${county.name} County` : `${county.name} County (coming soon) · tap to send a photo`}</title>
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
          <Star size={16} fill="currentColor" /> Neighbors' Postcards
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
  featured,
  onPlayNeighbor,
}: {
  progress: Progress;
  photoReward: number;
  onOpen: (level: Level) => void;
  onPlayLevel: (levelId: number) => void;
  onSendPhoto: (county?: string) => void;
  featured: FeaturedPuzzle[];
  onPlayNeighbor: (puzzle: FeaturedPuzzle) => void;
}) {
  const countiesDone = CHAPTERS.filter((chapter) => chapterComplete(progress, chapter)).length;
  const currentChapter = chapterOf(currentLevelId(progress)).index;
  const nextActiveId = currentLevelId(progress);
  const scrollTo = (chapter: Chapter) =>
    document.getElementById(`county-${chapter.index}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  return (
    <div className="postcards-tab">
      <h2 className="tab-title">Iowa Road Trip</h2>
      <p className="tab-sub">
        {countiesDone} of 99 counties · {postcardsCollected(progress)}/{POSTCARD_LEVELS.length} postcards ·{' '}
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
            <i className="lg-planned" /> On the route
          </span>
          <span>
            <i className="lg-future" /> Coming soon
          </span>
        </div>
      </div>

      <button className="send-photo-card" onClick={() => onSendPhoto()}>
        <span className="send-photo-icon">
          <Camera size={24} />
        </span>
        <span className="send-photo-text">
          <b>Send an Iowa Photo</b>
          <small>Your hometown could be a Daily Puzzle! Tap any gray county.</small>
        </span>
        {photoReward > 0 && (
          <span className="send-photo-reward">
            <span className="coin-dot" /> +{photoReward}
          </span>
        )}
      </button>

      <NeighborsAlbum progress={progress} featured={featured} onPlay={onPlayNeighbor} />

      <div className="county-list">
        {CHAPTERS.map((chapter) => {
          const done = chapterProgress(progress, chapter);
          const stars = chapterStars(progress, chapter);
          const locked = chapter.index > currentChapter;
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
                    const playable = id <= progress.unlockedLevel;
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
          89 more counties are coming in future updates! <u>Send a photo from yours.</u>
        </button>
      </div>
    </div>
  );
}

/* ---------- modals ---------- */

export function PostcardViewer({ level, onClose }: { level: Level; onClose: () => void }) {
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
        </div>
      </div>
    </div>
  );
}

export function NeighborPhotoModal({
  photos,
  index,
  onChangeIndex,
  onSendPhoto,
  onClose,
}: {
  photos: CommunityPhoto[];
  index: number;
  onChangeIndex: (nextIndex: number) => void;
  onSendPhoto: () => void;
  onClose: () => void;
}) {
  const photo = photos[index] ?? photos[0];
  if (!photo) return null;
  const multiple = photos.length > 1;
  const placeLabel = photo.town ? `${photo.town} · ${photo.county}` : photo.county;
  const stampTown = photo.town || photo.county.replace(/ County$/i, '') || 'IOWA';

  return (
    <div
      className="overlay neighbor-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="neighbor-snapshot-title"
      onClick={onClose}
    >
      <div className="neighbor-polaroid-card" onClick={(event) => event.stopPropagation()}>
        <span className="neighbor-card-tape" aria-hidden="true" />
        <button className="sheet-close" onClick={onClose} aria-label="Close neighbor snapshot">
          <X size={18} />
        </button>

        <div className="neighbor-card-eyebrow">
          <Camera size={13} /> Neighbor Snapshot
        </div>

        <div className="neighbor-polaroid-frame">
          <div className="neighbor-polaroid-img-wrap">
            <img
              className="neighbor-polaroid-img"
              src={photo.photo}
              alt={`${photo.title} in ${placeLabel}`}
            />
            <PostmarkStamp town={stampTown} sublabel="NEIGHBOR" />
          </div>
          <div className="neighbor-polaroid-notes">
            <h2 id="neighbor-snapshot-title">{photo.title}</h2>
            <p className="neighbor-polaroid-place">
              <MapPin size={13} /> {placeLabel}
            </p>
            {photo.story && <p className="neighbor-polaroid-story">{photo.story}</p>}
            <p className="neighbor-polaroid-credit">
              Photo by <b>{photo.credit}</b>
            </p>
          </div>
        </div>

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

        <button type="button" className="neighbor-send-own" onClick={onSendPhoto}>
          <Mail size={14} /> Send a photo from your town
        </button>
      </div>
    </div>
  );
}

function SettingsModal({
  settings,
  sponsorBundle,
  onChange,
  onReset,
  onClose,
  onOpenRules,
  onOpenOffers,
}: {
  settings: Settings;
  sponsorBundle: LiveSponsorBundle;
  onChange: (settings: Settings) => void;
  onReset: () => void;
  onClose: () => void;
  onOpenRules: () => void;
  onOpenOffers: () => void;
}) {
  const [panel, setPanel] = useState<'main' | 'privacy' | 'credits' | 'sponsors' | 'reset'>('main');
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
          <button className="sheet-close" onClick={panel === 'main' ? onClose : () => setPanel('main')} aria-label="Close">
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
                  onOpenRules();
                }}
              >
                <Trophy size={18} /> Pop Cans &amp; Prize Rules
              </button>
              <button className="chunky chunky-green" onClick={() => setPanel('sponsors')}>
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
              <button className="chunky chunky-blue" onClick={() => setPanel('credits')}>
                <ScrollText size={18} /> Photo Credits
              </button>
              <button className="chunky chunky-green" onClick={() => setPanel('privacy')}>
                <ShieldCheck size={18} /> Privacy Policy
              </button>
              <button className="chunky chunky-orange" onClick={() => setPanel('reset')}>
                <RotateCcw size={18} /> Reset Progress
              </button>
            </div>
            <Logo className="settings-logo" />
            <p className="settings-version">
              {APP_NAME} · v{APP_VERSION}
            </p>
          </>
        )}

        {panel === 'sponsors' && <OurIowaSponsorsPanel bundle={sponsorBundle} />}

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
              The Google Play version shows ads through Google AdMob and asks for your consent where required. Direct
              Iowa sponsor signs (Home prize card, Prize Board, Victory footer, Fuel Stop, and County Postcard stamps)
              record aggregate view, tap, and salted daily unique-reach counts only, without personal tracking or
              cross-app profiling. If you claim an optional in-store Neighbor Perk, your anonymous player ID and
              assigned single-use coupon code are stored to prevent duplicate claims.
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
            <p>This erases your levels, coins, Pop Cans, and postcards on this device. It can&apos;t be undone.</p>
            <div className="sheet-actions">
              <button
                className="chunky chunky-orange"
                onClick={() => {
                  onReset();
                  setPanel('main');
                  onClose();
                }}
              >
                <RotateCcw size={18} /> Yes, start over
              </button>
              <button className="chunky chunky-green" onClick={() => setPanel('main')}>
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
  { tab: 'club', label: 'Club', icon: <Users size={30} /> },
  { tab: 'postcards', label: 'Iowa Map', icon: <MapIcon size={30} /> },
];

export function HomeScreen({
  progress,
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
}: {
  progress: Progress;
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
}) {
  const [tab, setTab] = useState<Tab>('home');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [offersOpen, setOffersOpen] = useState(false);
  const [viewing, setViewing] = useState<Level | null>(null);
  const [neighborModal, setNeighborModal] = useState<{ list: CommunityPhoto[]; index: number } | null>(null);
  const sponsorBundle = useLiveSponsors();
  const homePhotos = useMemo(
    () => homeCommunityPhotos(communityPhotos, progress.seenCommunityPhotos),
    [communityPhotos, progress.seenCommunityPhotos],
  );
  // undefined = closed; '' = open without a county; otherwise the county tapped on the map.
  const [sendCounty, setSendCounty] = useState<string | undefined>(undefined);
  const go = (next: Tab) => {
    onTap();
    setTab(next);
  };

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
            onClick={() => go('ranks')}
            aria-label="Open Leaderboard"
          >
            <TractorBadge />
          </button>
          <CoinPill coins={progress.coins} onAdd={() => go('shop')} />
          <DieselPill progress={progress} onClick={onOpenDiesel} />
          <button
            className="gear-button"
            onClick={() => {
              onTap();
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
            onPlay={onPlay}
            onPlayDaily={onPlayDaily}
            onOpenPostcards={() => go('postcards')}
            onOpenRanks={() => go('ranks')}
            onTap={onTap}
            featuredToday={featuredToday}
            pinnedNeighborPhoto={homePhotos[0] ?? null}
            onOpenNeighborPhoto={openNeighborModal}
          />
        )}
        {tab === 'shop' && <ShopTab progress={progress} onBuyBooster={onBuyBooster} />}
        {tab === 'ranks' && <RanksTab progress={progress} onProfileSaved={onProfileSaved} onTap={onTap} />}
        {tab === 'club' && (
          <LockedPanel
            title="Neighbor Club"
            art={
              <span className="club-art">
                <TractorBadge />
                <TractorBadge />
                <TractorBadge />
              </span>
            }
            message={
              progress.unlockedLevel >= CLUB_UNLOCK
                ? 'Clubs are coming soon: team up with friends across Iowa!'
                : `Unlock at Level ${CLUB_UNLOCK}! Team up with friends and share boosters.`
            }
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
            featured={featured}
            onPlayNeighbor={onPlayNeighbor}
          />
        )}
      </div>

      <nav className="bottom-nav" aria-label="Main menu">
        {NAV.map((item) => (
          <button
            key={item.tab}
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
          sponsorBundle={sponsorBundle}
          onChange={onSettingsChange}
          onReset={onReset}
          onClose={() => setSettingsOpen(false)}
          onOpenRules={() => setRulesOpen(true)}
          onOpenOffers={() => setOffersOpen(true)}
        />
      )}
      {offersOpen && <OffersModal bundle={sponsorBundle} progress={progress} onClose={() => setOffersOpen(false)} />}
      {rulesOpen && (
        <OfficialRulesModal currentPopCans={progress.popCans} initialTab="guide" onClose={() => setRulesOpen(false)} />
      )}
      {viewing && <PostcardViewer level={viewing} onClose={() => setViewing(null)} />}
      {neighborModal && (
        <NeighborPhotoModal
          photos={neighborModal.list}
          index={neighborModal.index}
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
