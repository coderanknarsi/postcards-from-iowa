/*
 * Unified Continuous Progressive Victory Reveal (Gameplay Project 1).
 *
 * Single smooth screen replacing the old disjointed two-path Victory/Postcard modals:
 *   0.0–0.5s (phase 0): Final tile & raccoon celebration; wooden board frame transitions toward postcard.
 *   0.5–1.2s (phase 1): Vintage airmail postcard frame opens; full-color photograph fills the primary upper area.
 *   1.2–1.8s (phase 2): County postmark stamps onto the postcard; landmark title, attribution & 1-sentence "Did you know?".
 *   1.8–2.3s (phase 3): Stars pop in sequentially; earned Coins, Pop Cans & Sweet Corn animate toward their counters.
 *   2.3–2.8s (phase 4): Compact miniature postcard county stamp strip, reserved slot for Project 9 progress bars, & Next-Level Mystery Clue.
 *   2.8s+    (phase 5): `Continue to Level X` button fully active.
 *
 * Tap-to-Accelerate:
 *   - One tap anywhere while `phase < 5` fast-forwards remaining phases cleanly (NEVER accidentally clicking Continue).
 *   - A second deliberate tap on Continue advances to the next level.
 *   - Honors `prefers-reduced-motion: reduce` (jumps straight to phase 5).
 *
 * Interactive Photograph:
 *   - Enlarge (PhotoLightbox), Flip (full story + vintage back), Save (favorites), or Share (PostcardShareSheet)
 *     and return cleanly to Victory without losing state or re-triggering rewards.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import {
  ArrowRight,
  Award,
  Bookmark,
  Camera,
  Compass,
  Flame,
  Gift,
  Home as HomeIcon,
  MapPin,
  RotateCcw,
  RotateCw,
  Share2,
  Sparkles,
  Star,
  Timer,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  trackCommunityPhotoPromptTapped,
  trackCommunityPostcardFavorited,
  trackCommunityPostcardFlipped,
  trackPostcardEnlarged,
  trackPostcardFlipped,
  trackVictoryContinued,
  trackVictoryRevealViewed,
  type TrackedLevelMode,
} from './analytics';
import { boosterById, type BoosterId } from './boosters';
import { ENABLE_SPONSORS } from './brand';
import {
  normalizeCommunityCountyKey,
  photosForCounty,
  type CommunityPhoto,
} from './communityPhotos';
import {
  canShowCommunityPrompt,
  dismissCommunityPrompt,
  markCountyVisited,
} from './communityPrompts';
import { highestBadgeForPublicAuthor, isPostcardDisplayBadge } from './contributorBadges';
import { DieselCan } from './diesel';
import { formatWeekRange, type FeaturedPuzzle } from './featured';
import { CHAPTERS, type Chapter, type Level } from './game';
import {
  CREDITS,
  IowaPostageStamp,
  NeighborThanksButton,
  PhotoLightbox,
  PixelPostcard,
  PostcardShareSheet,
  PostmarkStamp,
  photoUrl,
} from './Postcard';
import { PostcardArt } from './PostcardArt';
import {
  formatCommunityPostcardCredit,
  formatOfficialPostcardCredit,
  getNextLevelMysteryClue,
  sanitizePostcardCounty,
} from './postcardAttribution';
import { isFavoritePostcard, toggleFavoritePostcard } from './postcardFavorites';
import { PopCan, PopCanRewardPill } from './PopCan';
import {
  POSTCARD_LEVELS,
  postcardsCollected,
  type Progress,
  type XpGrantSummary,
} from './progress';
import { CountyFinaleCelebration } from './CountyFinaleCelebration';
import { RaccoonCompanion } from './RaccoonCompanion';
import { postcardFrameClassForWardrobe, type RaccoonWardrobeLoadout } from './raccoonWardrobe';
import {
  resolveScreenPresentingSponsor,
  resolveSponsoredPuzzleFlight,
  shouldShowVictorySponsor,
  type LiveSponsorBundle,
  type SponsorshipFlight,
} from './sponsors';
import { SponsorLockup } from './SponsorLockup';
import type { VictoryCommitSnapshot } from './victoryCommit';

function VictoryRaccoonIcon({ size = 18 }: { size?: number }) {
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

export interface VictoryContinueMeta {
  accelerated: boolean;
  revealDurationMs: number;
}

export interface VictoryRevealProps {
  level: Level;
  mode: TrackedLevelMode;
  chapter: Chapter;
  nextChapter: Chapter | null;
  upcomingLevel: Level | null;
  progress: Progress;
  snapshot: VictoryCommitSnapshot;
  isCustom: boolean;
  isDaily: boolean;
  isFeatured: boolean;
  isNeighborWeekly: boolean;
  isSponsoredPuzzle: boolean;
  isArchiveReplay: boolean;
  weekKey: string;
  activeFeaturedItem: FeaturedPuzzle | null;
  communityPhotos: CommunityPhoto[];
  featured: FeaturedPuzzle[];
  sponsorBundle: LiveSponsorBundle;
  victoryWinCount: number;
  inviteCode?: string | null;
  occluded?: boolean;
  countyVisitPromptDismissed: boolean;
  weeklyPromptDismissed: boolean;
  /** Reserved Project 9 slot: renders up to 2 highest-priority overlapping progress bars. */
  metaProgressSlot?: ReactNode;
  /** Project 10: Equipped cosmetic wardrobe (zero gameplay/scoring effect) & honest county completion timestamp. */
  wardrobe?: RaccoonWardrobeLoadout | null;
  countyCompletedAtIso?: string | null;
  /** Project 12 safe UX experiment overrides (never alters scoring/rewards). */
  victoryAnimMs?: number;
  mysteryCluesEnabled?: boolean;
  onOpenLocalPerk?: (county: string) => void;
  onContinue: (meta: VictoryContinueMeta) => void;
  onGoHome: () => void;
  onDismissToBoard: () => void;
  onReplayWeekly: () => void;
  onShareDailyResult: () => void;
  onFallbackShare: () => void;
  onOpenPopCanHelp: () => void;
  onOpenCountyGallery: (county: string) => void;
  onOpenSubmitPhoto: (county: string | undefined, context: string) => void;
  onDismissCountyVisitPrompt: () => void;
  onDismissWeeklyPrompt: () => void;
  onTap: () => void;
}

const PHASE_TIMINGS_MS: readonly number[] = [500, 1200, 1800, 2300, 2800];

const mosaicThumbCache = new Map<string, string>();

/**
 * Renders the level's pure completed pixel-art mosaic once to an offscreen canvas data URL
 * (cached per level; zero covers, Pollination seals, frost, keys, or `?` overlays; zero per-frame overhead).
 */
export function getCleanMosaicThumbnailUrl(level: Level): string | null {
  const size = level.board.length;
  if (size <= 0 || typeof document === 'undefined') return null;
  const cacheKey = `${level.key}:${size}`;
  const cached = mosaicThumbCache.get(cacheKey);
  if (cached) return cached;
  try {
    const canvas = document.createElement('canvas');
    const px = 256;
    canvas.width = px;
    canvas.height = px;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Warm cream tabletop background matching the puzzle frame
    ctx.fillStyle = '#f5e6c8';
    ctx.fillRect(0, 0, px, px);

    const pad = 6;
    const cell = (px - pad * 2) / size;
    const radius = Math.max(0.8, Math.min(2.4, cell * 0.2));

    for (let r = 0; r < size; r += 1) {
      const row = level.board[r];
      for (let c = 0; c < row.length; c += 1) {
        const colorId = row[c];
        if (colorId <= 0) continue;
        const hex = level.palette[colorId] ?? '#d9c49c';
        const x = pad + c * cell;
        const y = pad + r * cell;
        const w = cell + 0.15;
        const h = cell + 0.15;
        ctx.fillStyle = hex;
        ctx.beginPath();
        ctx.moveTo(x + radius, y);
        ctx.arcTo(x + w, y, x + w, y + h, radius);
        ctx.arcTo(x + w, y + h, x, y + h, radius);
        ctx.arcTo(x, y + h, x, y, radius);
        ctx.arcTo(x, y, x + w, y, radius);
        ctx.closePath();
        ctx.fill();

        // Subtle soft cushion sheen on each tile so thumbnail matches the game's tactile mosaic feel
        ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.fillRect(x + cell * 0.12, y + cell * 0.1, cell * 0.72, Math.max(0.8, cell * 0.22));
      }
    }

    const url = canvas.toDataURL('image/png');
    mosaicThumbCache.set(cacheKey, url);
    return url;
  } catch {
    return null;
  }
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => prefersReducedMotion());

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mql.matches);
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    }
    if (typeof mql.addListener === 'function') {
      mql.addListener(onChange);
      return () => mql.removeListener(onChange);
    }
    return undefined;
  }, []);

  return reduced;
}

/** Extracts a clean single sentence for the front-of-postcard "Did you know?" teaser while keeping full history on the back. */
export function extractFirstSentence(text: string): string {
  const cleaned = (text ?? '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  const match = cleaned.match(/^.+?[.!?](?:\s|$)/);
  if (match && match[0].trim().length >= 18) {
    return match[0].trim();
  }
  return cleaned;
}

function formatClearClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function formatCleanMs(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const totalSec = Math.floor(clamped / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const tenths = Math.floor((clamped % 1000) / 100);
  return `${mins}:${String(secs).padStart(2, '0')}.${tenths}`;
}

function AnimatedRewardCount({
  value,
  active,
  instant,
}: {
  value: number;
  active: boolean;
  instant: boolean;
}) {
  const [shown, setShown] = useState(() => (instant ? value : 0));

  useEffect(() => {
    if (!active) {
      setShown(0);
      return undefined;
    }
    if (instant || value <= 0) {
      setShown(value);
      return undefined;
    }
    let raf = 0;
    const start = performance.now();
    const duration = Math.min(480, Math.max(240, value * 8));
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
    return () => window.cancelAnimationFrame(raf);
  }, [value, active, instant]);

  return <>{shown.toLocaleString()}</>;
}

export function VictoryReveal({
  level,
  mode,
  chapter,
  nextChapter,
  upcomingLevel,
  progress,
  snapshot,
  isCustom,
  isDaily,
  isFeatured,
  isNeighborWeekly,
  isSponsoredPuzzle,
  isArchiveReplay,
  weekKey,
  activeFeaturedItem,
  communityPhotos,
  featured,
  sponsorBundle,
  victoryWinCount,
  inviteCode,
  occluded = false,
  countyVisitPromptDismissed,
  weeklyPromptDismissed,
  metaProgressSlot,
  wardrobe,
  countyCompletedAtIso,
  victoryAnimMs = 2800,
  mysteryCluesEnabled = true,
  onOpenLocalPerk,
  onContinue,
  onGoHome,
  onDismissToBoard,
  onReplayWeekly,
  onShareDailyResult,
  onFallbackShare,
  onOpenPopCanHelp,
  onOpenCountyGallery,
  onOpenSubmitPhoto,
  onDismissCountyVisitPrompt,
  onDismissWeeklyPrompt,
  onTap,
}: VictoryRevealProps) {
  const reducedMotion = usePrefersReducedMotion();
  const [phase, setPhase] = useState<number>(() => (reducedMotion ? 5 : 0));
  const [accelerated, setAccelerated] = useState<boolean>(reducedMotion);
  const [flipped, setFlipped] = useState(false);
  const [enlarged, setEnlarged] = useState(false);
  const [shareSheetOpen, setShareSheetOpen] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);

  const mountedAtRef = useRef<number>(Date.now());
  const timersRef = useRef<number[]>([]);
  const viewedCommitRef = useRef<string | null>(null);
  const acceleratedRef = useRef<boolean>(reducedMotion);

  const safeCounty = sanitizePostcardCounty(
    isFeatured && activeFeaturedItem
      ? activeFeaturedItem.county
      : isCustom
        ? level.county
        : chapter.county,
    'Iowa',
  );
  const townLabel = (
    (isFeatured && activeFeaturedItem ? activeFeaturedItem.town : level.location) || ''
  ).trim();
  const placeLabel =
    townLabel && townLabel.toLowerCase() !== 'statewide' && townLabel.toLowerCase() !== safeCounty.toLowerCase()
      ? `${townLabel} · ${safeCounty}`
      : safeCounty;
  const stampTown = townLabel && townLabel.toLowerCase() !== 'statewide'
    ? townLabel
    : safeCounty.replace(/ County$/i, '') || 'IOWA';

  const imgSrc = photoUrl(level);
  const photoSlug = level.photo?.replace(/^postcards\//, '').replace(/\.[a-z]+$/i, '') ?? '';
  const mosaicThumbUrl = useMemo(() => getCleanMosaicThumbnailUrl(level), [level]);
  const hasRealPhoto = Boolean(imgSrc && !photoFailed);
  const hasSideBySide = hasRealPhoto || Boolean(level.landmark);

  const isRealNeighborCard = Boolean(
    isFeatured &&
      activeFeaturedItem &&
      !isSponsoredPuzzle &&
      !formatCommunityPostcardCredit(activeFeaturedItem.credit).isOfficial,
  );
  const communityCredit = isFeatured && activeFeaturedItem
    ? formatCommunityPostcardCredit(activeFeaturedItem.credit)
    : null;
  const officialCreditLabel = formatOfficialPostcardCredit(
    level.photoCredit ?? CREDITS[photoSlug]?.credit,
  );
  const displayCreditLine = isRealNeighborCard && communityCredit
    ? communityCredit.fullText
    : officialCreditLabel;
  const shareCreditName = isRealNeighborCard && communityCredit
    ? communityCredit.label
    : officialCreditLabel;

  const neighborBadge = useMemo(() => {
    if (!isRealNeighborCard || !activeFeaturedItem) return null;
    const raw = highestBadgeForPublicAuthor(
      activeFeaturedItem.authorKey,
      activeFeaturedItem.credit,
      communityPhotos,
      featured,
    );
    return isPostcardDisplayBadge(raw) ? raw : null;
  }, [isRealNeighborCard, activeFeaturedItem, communityPhotos, featured]);

  const postcardId = isFeatured && activeFeaturedItem
    ? activeFeaturedItem.submissionId || `featured-${activeFeaturedItem.day}`
    : `campaign-${level.key}`;
  const [favorited, setFavorited] = useState<boolean>(() => isFavoritePostcard(postcardId));

  useEffect(() => {
    setFavorited(isFavoritePostcard(postcardId));
  }, [postcardId]);

  const fullStoryText = (
    (isFeatured && activeFeaturedItem?.story?.trim()) ||
    level.history?.trim() ||
    `A postcard view from ${safeCounty}, Iowa.`
  );
  const frontFactText = extractFirstSentence(fullStoryText);

  const chapterStep = level.chapterStep;
  const chapterTotal = chapter.levelIds.length;
  const chapterDone = !isCustom && chapterStep === chapterTotal;
  const enteringNewCounty = Boolean(!isCustom && nextChapter && nextChapter.index !== chapter.index);
  const countyClearedCount = useMemo(
    () => chapter.levelIds.filter((id) => progress.cleared.includes(id) || id === level.id).length,
    [chapter.levelIds, progress.cleared, level.id],
  );
  const mysteryClue = useMemo(
    () =>
      isCustom || !mysteryCluesEnabled
        ? null
        : getNextLevelMysteryClue(upcomingLevel, chapter, nextChapter),
    [isCustom, mysteryCluesEnabled, upcomingLevel, chapter, nextChapter],
  );

  const continueReady = phase >= 5;

  // Schedule progressive reveal phases (0 -> 1 -> 2 -> 3 -> 4 -> 5, scaled cleanly by `victoryAnimMs`) unless reduced motion.
  useEffect(() => {
    mountedAtRef.current = Date.now();
    if (viewedCommitRef.current !== snapshot.commitId) {
      viewedCommitRef.current = snapshot.commitId;
      trackVictoryRevealViewed({
        level_key: level.key,
        mode,
        is_postcard: Boolean(level.postcard),
        stars: snapshot.stars,
        county: safeCounty,
      });
    }

    if (reducedMotion) {
      setPhase(5);
      setAccelerated(true);
      acceleratedRef.current = true;
      return undefined;
    }

    const scale = Math.max(1600, Math.min(3600, victoryAnimMs)) / 2800;
    const scaledTimings = PHASE_TIMINGS_MS.map((ms) => Math.round(ms * scale));

    setPhase(0);
    setAccelerated(false);
    acceleratedRef.current = false;
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = scaledTimings.map((delayMs, idx) =>
      window.setTimeout(() => {
        setPhase((current) => Math.max(current, idx + 1));
      }, delayMs),
    );

    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
    };
  }, [snapshot.commitId, reducedMotion, victoryAnimMs, level.key, level.postcard, mode, snapshot.stars, safeCounty]);

  const fastForwardReveal = () => {
    if (phase >= 5) return;
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    acceleratedRef.current = true;
    setAccelerated(true);
    setPhase(5);
  };

  // First tap anywhere during animation accelerates cleanly and consumes the tap.
  const handleOverlayTap = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (phase < 5) {
      event.preventDefault();
      event.stopPropagation();
      fastForwardReveal();
    }
  };

  const handleOpenLightbox = (event: ReactMouseEvent) => {
    event.stopPropagation();
    if (phase < 5) {
      fastForwardReveal();
      return;
    }
    if (!imgSrc || photoFailed) return;
    onTap();
    setEnlarged(true);
    trackPostcardEnlarged({
      postcard_id: postcardId,
      county: safeCounty,
      source: 'victory_reveal',
    });
  };

  const handleToggleFlip = (event: ReactMouseEvent) => {
    event.stopPropagation();
    if (phase < 5) {
      fastForwardReveal();
      return;
    }
    onTap();
    const next = !flipped;
    setFlipped(next);
    trackPostcardFlipped({
      postcard_id: postcardId,
      county: safeCounty,
      side: next ? 'back' : 'front',
      source: 'victory_reveal',
    });
    if (isRealNeighborCard) {
      trackCommunityPostcardFlipped({
        side: next ? 'back' : 'front',
        county: safeCounty,
        postcard_id: postcardId,
      });
    }
  };

  const handleToggleSave = (event: ReactMouseEvent) => {
    event.stopPropagation();
    if (phase < 5) {
      fastForwardReveal();
      return;
    }
    onTap();
    const res = toggleFavoritePostcard(postcardId);
    setFavorited(res.favorited);
    trackCommunityPostcardFavorited({
      favorited: res.favorited,
      county: safeCounty,
      postcard_id: postcardId,
    });
  };

  const handleOpenShare = (event: ReactMouseEvent) => {
    event.stopPropagation();
    if (phase < 5) {
      fastForwardReveal();
      return;
    }
    onTap();
    if (imgSrc && !photoFailed) {
      setShareSheetOpen(true);
    } else {
      onFallbackShare();
    }
  };

  const handleContinueClick = (event: ReactMouseEvent) => {
    event.stopPropagation();
    if (!continueReady) {
      // Tap-to-accelerate protection: first tap finishes animation; second deliberate tap advances.
      fastForwardReveal();
      return;
    }
    const revealDurationMs = Math.max(0, Date.now() - mountedAtRef.current);
    trackVictoryContinued({
      level_key: level.key,
      mode,
      accelerated: acceleratedRef.current,
      reveal_duration_ms: revealDurationMs,
    });
    onContinue({
      accelerated: acceleratedRef.current,
      revealDurationMs,
    });
  };

  const eyebrowLabel = !isCustom && chapterDone
    ? `County #${chapter.index + 1} of ${CHAPTERS.length} · Chapter One`
    : isSponsoredPuzzle
      ? 'Sponsored Weekly Puzzle'
      : isArchiveReplay
        ? 'Past Weekly Spotlight'
        : isNeighborWeekly && isRealNeighborCard
          ? 'Weekly Neighbor Spotlight'
          : isFeatured && isRealNeighborCard
            ? "Neighbor's Postcard"
            : isDaily
              ? `Weekly Puzzle · ${formatWeekRange(weekKey, { withPrefix: false })}`
              : level.postcard
                ? `${safeCounty} Landmark`
                : `Level ${level.id} · ${safeCounty}`;

  const headingLabel = !isCustom && chapterDone
    ? `${safeCounty} Complete!`
    : isDaily
      ? 'Weekly Postcard Stamped!'
      : level.postcard
        ? 'Postcard Collected!'
        : `Level ${level.id} Clear!`;

  const continueLabel = isCustom
    ? 'Back to the farm'
    : enteringNewCounty && nextChapter
      ? `Head to ${nextChapter.county}`
      : upcomingLevel
        ? `Continue to Level ${upcomingLevel.id}`
        : 'Play From Level 1';

  const clearSec = Math.max(1, Math.round((snapshot.elapsedMs || snapshot.breakdown.clearSeconds * 1000) / 1000));
  const bestSec = snapshot.bestTimeSeconds ?? progress.bestTimes[level.key];
  const shavedSec =
    snapshot.prevBestSeconds !== undefined && snapshot.prevBestSeconds > clearSec
      ? snapshot.prevBestSeconds - clearSec
      : 0;
  const xpSummary: XpGrantSummary | undefined = snapshot.xpSummary;
  const popCansCount = xpSummary ? xpSummary.rawTotal : snapshot.popCansEarned;
  const countyNeighbors = !isCustom && snapshot.countyJustCompleted
    ? photosForCounty(communityPhotos, chapter.county)
    : [];
  const shortCountyName = safeCounty.replace(/ County$/i, '');

  const sponsorElement = useMemo(() => {
    if (!ENABLE_SPONSORS) return null;
    if (isFeatured) {
      const puzzleDay = level.key.replace(/^featured-/, '');
      const matchedPuzzle = featured.find((f) => f.day === puzzleDay);
      const hasAttribution = Boolean(
        matchedPuzzle && (matchedPuzzle.sponsorName || matchedPuzzle.sponsorshipId || matchedPuzzle.sponsorId),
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
              homeCounty: sanitizePostcardCounty(matchedPuzzle.county, 'Iowa'),
              placement: 'weekly_community',
              startsOn: puzzleDay,
              endsOn: puzzleDay,
              status: 'active',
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
          occluded={occluded || enlarged || shareSheetOpen}
          prefixLabel="Weekly Puzzle presented by"
        />
      ) : null;
    }
    if (!isCustom && chapterDone) {
      const countyFlight = resolveScreenPresentingSponsor(sponsorBundle, {
        screen: 'county_complete',
        county: chapter.county,
      }).flight;
      return countyFlight ? (
        <SponsorLockup
          flight={countyFlight}
          surface="county_postage"
          variant="postage"
          occluded={occluded || enlarged || shareSheetOpen}
        />
      ) : null;
    }
    if (!level.postcard && shouldShowVictorySponsor(victoryWinCount)) {
      const quietFlight = resolveScreenPresentingSponsor(sponsorBundle, {
        screen: 'victory_footer',
      }).flight;
      return quietFlight ? (
        <SponsorLockup
          flight={quietFlight}
          surface="victory_footer"
          variant="quiet-line"
          occluded={occluded || enlarged || shareSheetOpen}
        />
      ) : null;
    }
    return null;
  }, [
    isFeatured,
    level.key,
    level.postcard,
    featured,
    sponsorBundle,
    occluded,
    enlarged,
    shareSheetOpen,
    isCustom,
    chapterDone,
    chapter.county,
    victoryWinCount,
  ]);

  const showFirstVisitPrompt = useMemo(() => {
    if (isCustom || snapshot.countyJustCompleted || countyVisitPromptDismissed || level.chapterStep !== 1) {
      return false;
    }
    const cKey = normalizeCommunityCountyKey(chapter.county);
    const isFirstVisit = markCountyVisited(cKey);
    const lowCoverage = photosForCounty(communityPhotos, chapter.county).length < 3;
    if (!isFirstVisit && !lowCoverage) return false;
    return canShowCommunityPrompt('county_first_visit', cKey);
  }, [isCustom, snapshot.countyJustCompleted, countyVisitPromptDismissed, level.chapterStep, chapter.county, communityPhotos]);

  const showWeeklyPrompt = Boolean(
    isDaily &&
      isFeatured &&
      !isSponsoredPuzzle &&
      !weeklyPromptDismissed &&
      canShowCommunityPrompt('weekly_puzzle_complete', weekKey),
  );

  const confettiCount = level.postcard || chapterDone ? 30 : 18;

  const showCelebrationParticles = progress.settings.particles && !reducedMotion;

  return (
    <div
      className={`overlay overlay-victory-reveal phase-${phase} ${accelerated ? 'is-accelerated' : ''} ${level.postcard || chapterDone ? 'is-grand' : ''} ${!showCelebrationParticles ? 'is-particles-off' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="victory-reveal-heading"
      onClick={handleOverlayTap}
    >
      {showCelebrationParticles && (
        <>
          <div className="vr-rays" aria-hidden="true" />
          <div className="confetti vr-confetti" aria-hidden="true">
            {Array.from({ length: confettiCount }, (_, index) => (
              <i key={index} style={{ '--i': index } as CSSProperties} />
            ))}
          </div>
        </>
      )}

      <div className="vr-stage">
        {/* Phase 0 (0.0–0.5s): Final tile & raccoon celebration banner */}
        <header className="vr-banner">
          <div className="vr-eyebrow-row">
            <span className="vr-raccoon-cheer" aria-hidden="true">
              <RaccoonCompanion
                variant="portrait"
                mood={snapshot.stars === 3 ? 'celebrate' : 'happy'}
                wardrobe={wardrobe}
                hasSupporterPass={progress.hasSupporterPass}
                size={34}
              />
            </span>
            <span className="vr-eyebrow">
              {chapterDone ? <Award size={13} /> : <Sparkles size={13} />} {eyebrowLabel}
            </span>
            <button
              type="button"
              className="vr-close-btn"
              onClick={(event) => {
                event.stopPropagation();
                onDismissToBoard();
              }}
              aria-label="Hide victory to view finished board"
            >
              <X size={16} />
            </button>
          </div>
          <h2 id="victory-reveal-heading" className="vr-title">
            {headingLabel}
          </h2>
        </header>

        {/* Phase 1 (0.5–1.2s): Wooden board transitions smoothly into large vintage postcard frame */}
        <section className={`vr-postcard-shell ${postcardFrameClassForWardrobe(wardrobe)} ${phase >= 1 ? 'is-revealed' : ''}`}>
          <div className="postcard-airmail" aria-hidden="true" />

          <div className={`vr-flip-scene ${flipped ? 'is-flipped' : ''}`}>
            <div className="vr-flip-inner">
              {/* FRONT: Restored Side-by-Side (Clean Completed Pixel Mosaic + Real Landmark Photo) + Phase 2 stamp + rim controls */}
              <div className="vr-face vr-face-front" aria-hidden={flipped}>
                {hasSideBySide ? (
                  <div className="vr-compare-grid" data-victory-compare="side-by-side">
                    {/* Left: Pure completed bare pixel-art mosaic (ZERO covers, seals, frost, keys, or `?`) */}
                    <div className="vr-compare-pane vr-mosaic-pane">
                      {mosaicThumbUrl ? (
                        <img
                          className="vr-mosaic-img"
                          src={mosaicThumbUrl}
                          alt={`Completed pixel mosaic of ${level.name}`}
                        />
                      ) : (
                        <PixelPostcard level={level} />
                      )}
                      <span className="vr-pane-pill vr-pane-pill-mosaic">Your Mosaic</span>
                    </div>

                    {/* Right: Real Iowa landmark photograph (strictly concealed until Victory) */}
                    <div
                      className="vr-compare-pane vr-photo-pane"
                      onClick={hasRealPhoto ? handleOpenLightbox : undefined}
                      role={hasRealPhoto ? 'button' : undefined}
                      tabIndex={hasRealPhoto ? 0 : undefined}
                      aria-label={hasRealPhoto ? `Enlarge postcard photo of ${level.name}` : undefined}
                      onKeyDown={(e) => {
                        if ((e.key === 'Enter' || e.key === ' ') && hasRealPhoto) {
                          e.preventDefault();
                          handleOpenLightbox(e as unknown as ReactMouseEvent);
                        }
                      }}
                    >
                      {hasRealPhoto && imgSrc ? (
                        <img
                          className="vr-photo-img"
                          src={imgSrc}
                          alt={`${level.name} in ${placeLabel}`}
                          onError={() => setPhotoFailed(true)}
                        />
                      ) : (
                        <PostcardArt level={level} />
                      )}
                      <span className="vr-pane-pill vr-pane-pill-photo">
                        {isRealNeighborCard ? 'Neighbor Photo' : 'Real Landmark'}
                      </span>

                      {/* Phase 2 (1.2–1.8s): County postmark stamps onto the real postcard photograph */}
                      <div className={`vr-postmark-wrap vr-postmark-compact ${phase >= 2 ? 'is-stamped' : ''}`} aria-hidden="true">
                        <PostmarkStamp
                          town={stampTown}
                          countyNumber={!isCustom ? chapter.index + 1 : undefined}
                          sublabel={isDaily ? 'WEEKLY ★' : !isCustom ? `STOP ${chapterStep}/${chapterTotal}` : 'POSTCARD'}
                        />
                      </div>

                      {hasRealPhoto && (
                        <span className="vr-pane-zoom-hint" aria-hidden="true">
                          <ZoomIn size={12} />
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="vr-photo-frame">
                    {mosaicThumbUrl ? (
                      <img
                        className="vr-mosaic-img"
                        src={mosaicThumbUrl}
                        alt={`Completed pixel mosaic of ${level.name}`}
                      />
                    ) : (
                      <PixelPostcard level={level} />
                    )}
                    <div className={`vr-postmark-wrap ${phase >= 2 ? 'is-stamped' : ''}`} aria-hidden="true">
                      <PostmarkStamp
                        town={stampTown}
                        countyNumber={!isCustom ? chapter.index + 1 : undefined}
                        sublabel={isDaily ? 'WEEKLY ★' : !isCustom ? `STOP ${chapterStep}/${chapterTotal}` : 'POSTCARD'}
                      />
                    </div>
                  </div>
                )}

                {/* Compact non-overlapping bar beneath side-by-side: County Place + Enlarge / Story / Save / Share */}
                <div className={`vr-compare-toolbar ${phase >= 2 ? 'is-visible' : ''}`}>
                  <span className="vr-toolbar-place">
                    <MapPin size={11} /> <span>{placeLabel}</span>
                  </span>
                  <div className="vr-toolbar-actions">
                    {hasRealPhoto && (
                      <button
                        type="button"
                        className="vr-photo-action-btn vr-toolbar-btn"
                        onClick={handleOpenLightbox}
                        aria-label="Enlarge photograph"
                        title="Enlarge"
                      >
                        <ZoomIn size={13} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="vr-photo-action-btn vr-toolbar-btn"
                      onClick={handleToggleFlip}
                      aria-pressed={flipped}
                      aria-label="Flip postcard to read full story"
                      title="Flip"
                    >
                      <RotateCw size={13} />
                      <span>Story</span>
                    </button>
                    <button
                      type="button"
                      className={`vr-photo-action-btn vr-toolbar-btn ${favorited ? 'is-saved' : ''}`}
                      onClick={handleToggleSave}
                      aria-pressed={favorited}
                      aria-label={favorited ? 'Remove from favorites' : 'Save to favorites'}
                      title={favorited ? 'Saved' : 'Save'}
                    >
                      <Bookmark size={13} fill={favorited ? 'currentColor' : 'none'} />
                    </button>
                    <button
                      type="button"
                      className="vr-photo-action-btn vr-toolbar-btn"
                      onClick={handleOpenShare}
                      aria-label="Share postcard"
                      title="Share"
                    >
                      <Share2 size={13} />
                    </button>
                  </div>
                </div>

                {/* Phase 2: Landmark title, clean attribution, and 1-sentence "Did you know?" fact */}
                <div className={`vr-caption-block ${phase >= 2 ? 'is-visible' : ''}`}>
                  <div className="vr-caption-top">
                    <h3 className="vr-landmark-title">{level.name}</h3>
                    <div className="vr-credit-row">
                      <span className="vr-credit-label">{displayCreditLine}</span>
                      {neighborBadge && (
                        <span className="contributor-badge-pill" title={neighborBadge.description}>
                          <span aria-hidden="true">{neighborBadge.icon}</span> {neighborBadge.shortLabel}
                        </span>
                      )}
                    </div>
                  </div>
                  {frontFactText && (
                    <p className="vr-did-you-know">
                      <b>{isRealNeighborCard ? 'Postcard note:' : 'Did you know?'}</b> {frontFactText}
                    </p>
                  )}
                </div>
              </div>

              {/* BACK FACE: Classic airmail postcard with full story, postage stamp, and neighbor actions */}
              <div className="vr-face vr-face-back" aria-hidden={!flipped}>
                <div className="vr-back-card">
                  <div className="vr-back-top">
                    <span className="vr-back-rule">✦ POST CARD ✦</span>
                    <button
                      type="button"
                      className="vr-back-flip-btn"
                      onClick={handleToggleFlip}
                      aria-label="Flip back to photograph"
                    >
                      <RotateCw size={12} /> Photo
                    </button>
                  </div>
                  <div className="vr-back-cols">
                    <div className="vr-back-story-col">
                      <span className="vr-back-kicker">Greetings from {safeCounty}</span>
                      <h3 className="vr-back-title">{level.name}</h3>
                      <p className="vr-back-place">
                        <MapPin size={12} /> {placeLabel}
                        {isFeatured && activeFeaturedItem?.capturedSeason
                          ? ` · ${activeFeaturedItem.capturedSeason}`
                          : ''}
                      </p>
                      <p className="vr-back-story">{fullStoryText}</p>
                      <div className="vr-back-credit-row">
                        <span className="vr-credit-label">{displayCreditLine}</span>
                        {neighborBadge && (
                          <span className="contributor-badge-pill" title={neighborBadge.description}>
                            <span aria-hidden="true">{neighborBadge.icon}</span> {neighborBadge.shortLabel}
                          </span>
                        )}
                      </div>
                      <div className="vr-back-actions">
                        {isRealNeighborCard && activeFeaturedItem && (
                          <NeighborThanksButton
                            targetKind="featured_puzzle"
                            targetKey={activeFeaturedItem.day}
                            localKey={
                              activeFeaturedItem.submissionId
                                ? `sub:${activeFeaturedItem.submissionId}`
                                : `featured:${activeFeaturedItem.day}`
                            }
                            initialCount={activeFeaturedItem.thanksCount ?? 0}
                            credit={shareCreditName}
                            county={safeCounty}
                            onTap={onTap}
                            compact
                          />
                        )}
                        <button
                          type="button"
                          className={`postcard-action-pill ${favorited ? 'is-saved' : ''}`}
                          onClick={handleToggleSave}
                        >
                          <Bookmark size={14} fill={favorited ? 'currentColor' : 'none'} />
                          <span>{favorited ? 'Saved' : 'Save'}</span>
                        </button>
                        <button
                          type="button"
                          className="postcard-action-pill is-share"
                          onClick={handleOpenShare}
                        >
                          <Share2 size={14} />
                          <span>Share</span>
                        </button>
                      </div>
                      {isRealNeighborCard && activeFeaturedItem && (
                        <a
                          className="postcard-report-link"
                          href={`mailto:midwestpostcards@gmail.com?subject=${encodeURIComponent(
                            `Report Postcard: ${activeFeaturedItem.title} (${safeCounty})`,
                          )}&body=${encodeURIComponent(
                            `Postcard ID: ${postcardId}\nCounty: ${safeCounty}\nTitle: ${activeFeaturedItem.title}\nCredit: ${shareCreditName}\n\nReason for report:\n`,
                          )}`}
                          onClick={(event) => event.stopPropagation()}
                        >
                          Report
                        </a>
                      )}
                    </div>
                    <div className="vr-back-postage" aria-hidden="true">
                      <IowaPostageStamp />
                      <PostmarkStamp town={stampTown} sublabel="STAMPED ★" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Phase 3 (1.8–2.3s): Sequential stars + earned Coins, Pop Cans, Sweet Corn animating toward counters */}
          <div className={`vr-rewards-band ${phase >= 3 ? 'is-visible' : ''}`}>
            <div className="vr-stars-row" aria-label={`${snapshot.stars} of 3 stars`}>
              {[1, 2, 3].map((n) => (
                <Star
                  key={n}
                  size={28}
                  className={`vr-star ${n <= snapshot.stars ? 'is-earned' : 'is-empty'} ${phase >= 3 ? 'is-popped' : ''}`}
                  style={{ '--star-idx': n - 1 } as CSSProperties}
                  fill={n <= snapshot.stars ? 'currentColor' : 'none'}
                  strokeWidth={2.3}
                />
              ))}
            </div>

            <div className="vr-stats-pills">
              <span className={`stat-pill ${snapshot.stars === 3 ? 'stat-ribbon-gold' : ''}`}>
                <Sparkles size={12} />
                {snapshot.stars === 3 ? (
                  <b>Clean Harvest{snapshot.levelCoinsEarned > 0 ? ' · +8 bonus' : ''}</b>
                ) : (
                  <span>Booster used · 2★</span>
                )}
              </span>
              {!isDaily && (
                <span className="stat-pill stat-time-pill">
                  <Timer size={12} />
                  <b>{formatClearClock(clearSec)}</b>
                  {snapshot.isNewBestTime ? (
                    <em className="best-tag">{shavedSec > 0 ? `New Best −${shavedSec}s` : 'New Best!'}</em>
                  ) : bestSec !== undefined ? (
                    <small>· Best {formatClearClock(bestSec)}</small>
                  ) : null}
                </span>
              )}
              {snapshot.bonusBooster && (
                <span className="stat-pill stat-booster-drop">
                  <Gift size={12} />
                  <b>+1 {boosterById(snapshot.bonusBooster as BoosterId).name}!</b>
                </span>
              )}
            </div>

            <div className="vr-counter-strip" aria-label="Rewards earned">
              {snapshot.coinsEarned > 0 && (
                <div className={`vr-reward-chip vr-chip-coins ${phase >= 3 ? 'is-flying' : ''}`}>
                  <span className="coin-dot" />
                  <b>
                    +<AnimatedRewardCount value={snapshot.coinsEarned} active={phase >= 3} instant={accelerated} />
                  </b>
                  <small>Coins</small>
                </div>
              )}
              {popCansCount > 0 && (
                <button
                  type="button"
                  className={`vr-reward-chip vr-chip-popcans ${phase >= 3 ? 'is-flying' : ''}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    onOpenPopCanHelp();
                  }}
                  aria-label={`Earned ${popCansCount} Pop Cans. Tap for rules.`}
                >
                  <PopCan size={16} />
                  <b>
                    +<AnimatedRewardCount value={popCansCount} active={phase >= 3} instant={accelerated} />
                  </b>
                  <small>Pop Cans</small>
                </button>
              )}
              {snapshot.sweetCornEarned > 0 && (
                <div className={`vr-reward-chip vr-chip-corn ${phase >= 3 ? 'is-flying' : ''}`}>
                  <DieselCan count={`+${snapshot.sweetCornEarned}`} size={18} />
                  <b>+{snapshot.sweetCornEarned}</b>
                  <small>Sweet Corn</small>
                </div>
              )}
            </div>

            {xpSummary && xpSummary.cappedAmount > 0 && (
              <PopCanRewardPill summary={xpSummary} onHelp={onOpenPopCanHelp} />
            )}

            {isDaily && (
              <div className="vr-daily-meta">
                <span className="vr-daily-streak">
                  <Flame size={13} /> {snapshot.resultingStreak || progress.dailyStreak} week streak
                  {isFeatured ? " · saved to Neighbors' Postcards" : ''}
                </span>
                <div className="daily-speed-badge daily-speed-badge-card" role="status">
                  {snapshot.dailyCleanMs !== undefined ? (
                    <>
                      <span>
                        ⏱ Clean 3★: <b>{formatCleanMs(snapshot.dailyCleanMs)}</b>
                      </span>
                      {snapshot.dailyImprovedBest ? (
                        <span className="daily-speed-pb">New Best!</span>
                      ) : snapshot.dailyBestCleanMs !== undefined ? (
                        <span className="daily-speed-best">
                          Best: {formatCleanMs(snapshot.dailyBestCleanMs)}
                        </span>
                      ) : null}
                    </>
                  ) : (
                    <span>
                      ⏱ Clear Time: <b>{formatCleanMs(snapshot.elapsedMs)}</b> (2★) · Replay clean (3★) for a
                      tiebreaker time!
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Phase 4 (2.3–2.8s): Miniature county stamp progress strip, Project 9 progress slot, & Next-Level Mystery Clue */}
          <div className={`vr-progress-band ${phase >= 4 ? 'is-visible' : ''}`}>
            {!isCustom && (
              <div
                className="vr-county-stamps"
                aria-label={`${safeCounty} — ${countyClearedCount} of ${chapterTotal} Postcards`}
              >
                <div className="vr-county-stamps-head">
                  <span className="vr-county-stamps-label">
                    {safeCounty} — <b>{countyClearedCount} of {chapterTotal}</b> Postcards
                  </span>
                  <span className="vr-county-stamps-album">
                    {postcardsCollected(progress)}/{POSTCARD_LEVELS.length} Landmarks
                  </span>
                </div>
                <div className="vr-stamp-strip" role="list">
                  {chapter.levelIds.map((stopId, idx) => {
                    const isCleared = progress.cleared.includes(stopId) || stopId === level.id;
                    const isCurrent = stopId === level.id;
                    const isLandmarkStop = chapter.postcardIds.includes(stopId);
                    return (
                      <span
                        key={stopId}
                        role="listitem"
                        className={`vr-mini-stamp ${isCleared ? 'is-stamped' : ''} ${isCurrent ? 'is-current' : ''} ${isLandmarkStop ? 'is-landmark' : ''}`}
                        title={`Stop ${idx + 1}${isLandmarkStop ? ' (County Landmark)' : ''}${isCleared ? ' — Collected' : ''}`}
                      >
                        {isLandmarkStop ? <Sparkles size={10} /> : <span>{idx + 1}</span>}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Reserved slot for up to 2 highest-priority overlapping progress bars (populated in Project 9) */}
            <div
              className="victory-meta-progress-slot"
              data-slot="victory-progress-bars"
              data-max-bars="2"
            >
              {metaProgressSlot ?? null}
            </div>

            {/* Project 10 Upgraded County Completion Celebration (Level-10 Finale) */}
            {snapshot.countyJustCompleted && (
              <CountyFinaleCelebration
                chapter={chapter}
                nextChapter={nextChapter}
                progress={progress}
                completedAtIso={countyCompletedAtIso}
                countyNeighbors={countyNeighbors}
                sponsorBundle={sponsorBundle}
                hasPresentingSponsorOnScreen={Boolean(sponsorElement)}
                wardrobe={wardrobe}
                inviteCode={inviteCode}
                onOpenCountyGallery={onOpenCountyGallery}
                onOpenSubmitPhoto={onOpenSubmitPhoto}
                onOpenLocalPerk={onOpenLocalPerk}
                onTap={onTap}
              />
            )}

            {/* Next-Level Mystery Clue (optional hand-verified clue or accurate county teaser) */}
            {mysteryClue && (
              <div className="vr-mystery-clue" aria-label="Next stop preview">
                <span className="vr-mystery-icon" aria-hidden="true">
                  <Compass size={15} />
                </span>
                <div className="vr-mystery-copy">
                  <b>{mysteryClue.label}</b>
                  <span>{mysteryClue.text}</span>
                </div>
              </div>
            )}

            {showFirstVisitPrompt && (
              <div className="victory-community-nudge" role="status">
                <span>Welcome to {safeCounty}! Got a favorite photo from around here?</span>
                <div className="victory-community-nudge-btns">
                  <button
                    type="button"
                    className="community-nudge-cta"
                    onClick={(event) => {
                      event.stopPropagation();
                      onTap();
                      trackCommunityPhotoPromptTapped({ moment: 'county_first_visit', county: chapter.county });
                      dismissCommunityPrompt('county_first_visit', normalizeCommunityCountyKey(chapter.county));
                      onOpenSubmitPhoto(chapter.county, `Just arrived in ${safeCounty}? Share a local postcard!`);
                    }}
                  >
                    <Camera size={13} /> + Add {shortCountyName} Photo
                  </button>
                  <button
                    type="button"
                    className="community-nudge-dismiss"
                    onClick={(event) => {
                      event.stopPropagation();
                      dismissCommunityPrompt('county_first_visit', normalizeCommunityCountyKey(chapter.county));
                      onDismissCountyVisitPrompt();
                    }}
                  >
                    Not now
                  </button>
                </div>
              </div>
            )}

            {showWeeklyPrompt && (
              <div className="victory-community-nudge" role="status">
                <span>Loved playing a neighbor&apos;s Iowa photo? Send yours for a future Weekly Spotlight!</span>
                <div className="victory-community-nudge-btns">
                  <button
                    type="button"
                    className="community-nudge-cta"
                    onClick={(event) => {
                      event.stopPropagation();
                      onTap();
                      trackCommunityPhotoPromptTapped({ moment: 'weekly_puzzle_complete', county: safeCounty });
                      dismissCommunityPrompt('weekly_puzzle_complete', weekKey);
                      onOpenSubmitPhoto(
                        undefined,
                        'Submit a photo for a chance to be featured as the Weekly Neighbor Puzzle!',
                      );
                    }}
                  >
                    <Camera size={13} /> Share Your Own Iowa
                  </button>
                  <button
                    type="button"
                    className="community-nudge-dismiss"
                    onClick={(event) => {
                      event.stopPropagation();
                      dismissCommunityPrompt('weekly_puzzle_complete', weekKey);
                      onDismissWeeklyPrompt();
                    }}
                  >
                    Later
                  </button>
                </div>
              </div>
            )}

            {sponsorElement}
          </div>

          {/* Phase 5 (2.8s): Primary Continue CTA + Secondary Actions */}
          <div className={`vr-footer-actions ${continueReady ? 'is-ready' : 'is-priming'}`}>
            {isDaily && (
              <div className="vr-daily-action-row">
                <button
                  type="button"
                  className="chunky chunky-blue vr-daily-mini-btn"
                  onClick={(event) => {
                    event.stopPropagation();
                    if (!continueReady) {
                      fastForwardReveal();
                      return;
                    }
                    onShareDailyResult();
                  }}
                >
                  <Share2 size={15} /> Share Result
                </button>
                <button
                  type="button"
                  className="chunky chunky-orange vr-daily-mini-btn"
                  onClick={(event) => {
                    event.stopPropagation();
                    if (!continueReady) {
                      fastForwardReveal();
                      return;
                    }
                    onReplayWeekly();
                  }}
                >
                  <RotateCcw size={15} /> Replay Faster
                </button>
              </div>
            )}

            <button
              type="button"
              className={`chunky chunky-green vr-continue-btn ${continueReady ? 'is-active' : 'is-waiting'}`}
              onClick={handleContinueClick}
              aria-disabled={!continueReady}
            >
              {enteringNewCounty && nextChapter && <VictoryRaccoonIcon size={18} />}
              <span>{continueLabel}</span>
              {!isCustom && <ArrowRight size={18} />}
            </button>

            {!continueReady ? (
              <span className="vr-skip-hint" aria-live="polite">
                Tap anywhere to fast-forward
              </span>
            ) : !isCustom ? (
              <button
                type="button"
                className="link-button vr-home-link"
                onClick={(event) => {
                  event.stopPropagation();
                  onGoHome();
                }}
              >
                <HomeIcon size={14} /> Back to the farm
              </button>
            ) : null}
          </div>

          <div className="postcard-airmail" aria-hidden="true" />
        </section>
      </div>

      {/* Interactive Enlarge Lightbox (returns cleanly to Victory without re-triggering rewards) */}
      {enlarged && imgSrc && !photoFailed && (
        <PhotoLightbox
          src={imgSrc}
          alt={`${level.name} in ${placeLabel}`}
          title={level.name}
          subtitle={placeLabel}
          credit={isRealNeighborCard ? displayCreditLine : displayCreditLine === 'Iowa Classics' ? displayCreditLine : `Photo: ${displayCreditLine}`}
          onClose={() => setEnlarged(false)}
        />
      )}

      {/* Interactive Share Sheet (reusing Postcard.tsx rendered 1080px JPEG exporter) */}
      {shareSheetOpen && imgSrc && !photoFailed && (
        <PostcardShareSheet
          input={{
            photoUrl: imgSrc,
            title: level.name,
            town: townLabel,
            county: safeCounty,
            credit: shareCreditName,
            inviteCode,
            surface: 'postcard',
          }}
          onTap={onTap}
          onClose={() => setShareSheetOpen(false)}
        />
      )}
    </div>
  );
}
