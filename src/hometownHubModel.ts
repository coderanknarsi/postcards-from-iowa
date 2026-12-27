/*
 * Pure domain logic for:
 * 1. Permanent Hometown Hub ("Greetings from [County]", What's New Near Home, Hometown Progress,
 *    anti-empty-state regional fallback with strict attribution & no stat/sponsor bleed).
 * 2. Regional Neighbor Perks Discovery (4 discovery filters + manual county browse without changing
 *    Home County + category chips + separated physical/service/redemption/paid-featured geography +
 *    deduplication + fair daily featured rotation + preserved historical claimed codes).
 */
import { STORAGE_PREFIX } from './brand';
import {
  formatCommunityCountyLabel,
  normalizeCommunityCountyKey,
  photosForCounty,
  type CommunityPhoto,
} from './communityPhotos';
import {
  classifyCountyProximity,
  DEFAULT_REGION_STATE,
  findIowaCounty,
  getBorderingCounties,
  type CountyRegionRecord,
} from './countyRegions';
import type { FeaturedPuzzle } from './featured';
import { CHAPTERS, type Chapter } from './game';
import { chapterComplete, chapterProgress, chapterStars, type Progress } from './progress';
import {
  normalizeCountyList,
  normalizeInventoryBucket,
  normalizeStateCode,
  resolveScreenPresentingSponsor,
  statusIsPubliclyActive,
  type ClaimedOfferRecord,
  type LiveSponsorBundle,
  type OfferServiceAreaMode,
  type SponsorCategory,
  type SponsorOffer,
  type SponsorshipFlight,
} from './sponsors';
import { chicagoDateKey } from './xp';

export const MIN_LOCAL_POSTCARDS = 3;
export const MIN_LOCAL_PERKS = 3;
export const RECENT_POSTCARD_WINDOW_DAYS = 30;

const HOMETOWN_LAST_SEEN_KEY = `${STORAGE_PREFIX}:hometown-last-seen:v1`;

/* ---------- Per-County lastSeen Storage (updated ONLY when Hometown Hub opens) ---------- */

function readLastSeenMap(): Record<string, string> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(HOMETOWN_LAST_SEEN_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string' && Number.isFinite(Date.parse(v))) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function getHometownLastSeen(county: string | CountyRegionRecord | null | undefined): string | null {
  const rec = typeof county === 'string' ? findIowaCounty(county) : county ?? null;
  if (!rec) return null;
  return readLastSeenMap()[rec.id] ?? null;
}

export function markHometownHubSeen(
  county: string | CountyRegionRecord | null | undefined,
  nowMs = Date.now(),
): string | null {
  const rec = typeof county === 'string' ? findIowaCounty(county) : county ?? null;
  if (!rec) return null;
  const stamp = new Date(nowMs).toISOString();
  if (typeof localStorage !== 'undefined') {
    try {
      const next = readLastSeenMap();
      next[rec.id] = stamp;
      localStorage.setItem(HOMETOWN_LAST_SEEN_KEY, JSON.stringify(next));
    } catch {
      // Storage unavailable; fail open.
    }
  }
  return stamp;
}

/* ---------- Deterministic Fair Rotation Hash (never permanently alphabetical) ---------- */

function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function rotationSortKey(seed: string, id: string): number {
  return fnv1a32(`${seed}::${id}`);
}

/* ---------- Hometown Presenting Sponsor (Zero Bordering-County Bleed) ---------- */

/**
 * Resolves the Home County's presenting sponsor via the centralized resolver.
 * Never lets a bordering county's county_presenting sponsor replace Home County's presenting sponsor.
 * Collapses cleanly to null when unsponsored.
 */
export function resolveHometownPresentingSponsor(
  bundle: LiveSponsorBundle | null | undefined,
  homeCounty: string | CountyRegionRecord | null | undefined,
  nowMs = Date.now(),
): SponsorshipFlight | null {
  const rec = typeof homeCounty === 'string' ? findIowaCounty(homeCounty) : homeCounty ?? null;
  if (!rec || !bundle) return null;
  return resolveScreenPresentingSponsor(bundle, {
    screen: 'hometown_hub',
    state: rec.state,
    county: rec.label,
    nowMs,
  }).flight;
}

/* ---------- Hometown Postcards Regional Fallback (Anti-Empty-State Rule) ---------- */

export interface HometownPostcardsResolution {
  homeCounty: CountyRegionRecord;
  /** Approved postcards strictly from Home County ONLY. */
  homePhotos: CommunityPhoto[];
  /**
   * Supplemented bordering-county postcards ONLY when `homePhotos.length < minLocalPostcards`.
   * Every photo retains its true originating `photo.county` (never rewritten to Home County).
   */
  neighboringPhotos: CommunityPhoto[];
  /** True when bordering-county postcards were included because Home County has < MIN_LOCAL_POSTCARDS. */
  usedRegionalFallback: boolean;
  /** True when Home County itself has 0 approved neighbor photos (regardless of bordering photos). */
  homeCountyIsEmpty: boolean;
  /** Authentic Home County approved postcard count — NEVER inflated by bordering fallback photos. */
  authenticHomePhotoCount: number;
}

export function resolveHometownPostcards(
  allPhotos: ReadonlyArray<CommunityPhoto>,
  homeCountyInput: string | CountyRegionRecord,
  minLocalPostcards = MIN_LOCAL_POSTCARDS,
): HometownPostcardsResolution | null {
  const homeCounty = typeof homeCountyInput === 'string' ? findIowaCounty(homeCountyInput) : homeCountyInput;
  if (!homeCounty) return null;

  const sortedAll = [...allPhotos].sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
  const homePhotos = photosForCounty(sortedAll, homeCounty.label);
  const homeCountyIsEmpty = homePhotos.length === 0;
  const authenticHomePhotoCount = homePhotos.length;

  let neighboringPhotos: CommunityPhoto[] = [];
  if (homePhotos.length < minLocalPostcards) {
    const needed = Math.max(0, minLocalPostcards - homePhotos.length);
    const homeIds = new Set(homePhotos.map((p) => p.id));
    const borderingIdSet = new Set(homeCounty.borderingIds);
    const candidates = sortedAll.filter((photo) => {
      if (homeIds.has(photo.id)) return false;
      const rec = findIowaCounty(photo.county, homeCounty.state);
      return Boolean(rec && borderingIdSet.has(rec.id));
    });
    // Preserve original photo objects (and their real county) without mutation!
    neighboringPhotos = candidates.slice(0, Math.max(needed, 6));
  }

  return {
    homeCounty,
    homePhotos,
    neighboringPhotos,
    usedRegionalFallback: neighboringPhotos.length > 0,
    homeCountyIsEmpty,
    authenticHomePhotoCount,
  };
}

/* ---------- Hometown Authentic Progress ---------- */

export interface HometownProgressSummary {
  homeCounty: CountyRegionRecord;
  /** Matching playable road-trip chapter, or null if one of the 89 upcoming counties. */
  chapter: Chapter | null;
  levelsCleared: number;
  levelsTotal: number;
  starsEarned: number;
  starsTotal: number;
  chapterPostcardsCollected: number;
  chapterPostcardsTotal: number;
  chapterCompleted: boolean;
  /** Authentic approved neighbor postcard count strictly inside Home County (never includes bordering fallback). */
  approvedNeighborCount: number;
  /** Distinct neighbor contributors strictly inside Home County. */
  uniqueContributorsCount: number;
  /** Non-sponsored Weekly Neighbor Puzzles strictly from Home County. */
  featuredWeeksCount: number;
}

export function computeHometownProgress(
  progress: Progress,
  allPhotos: ReadonlyArray<CommunityPhoto>,
  featured: ReadonlyArray<FeaturedPuzzle>,
  homeCountyInput: string | CountyRegionRecord,
): HometownProgressSummary | null {
  const homeCounty = typeof homeCountyInput === 'string' ? findIowaCounty(homeCountyInput) : homeCountyInput;
  if (!homeCounty) return null;

  const chapter =
    CHAPTERS.find((c) => findIowaCounty(c.county, homeCounty.state)?.id === homeCounty.id) ?? null;

  const homePhotos = photosForCounty([...allPhotos], homeCounty.label);
  const contributorKeys = new Set<string>();
  for (const p of homePhotos) {
    const key = (p.authorKey || p.credit || '').trim().toLowerCase();
    if (key) contributorKeys.add(key);
  }
  const featuredWeeksCount = featured.filter(
    (f) =>
      !f.sponsorId &&
      !f.sponsorName &&
      findIowaCounty(f.county, homeCounty.state)?.id === homeCounty.id,
  ).length;

  return {
    homeCounty,
    chapter,
    levelsCleared: chapter ? chapterProgress(progress, chapter) : 0,
    levelsTotal: chapter ? chapter.levelIds.length : 0,
    starsEarned: chapter ? chapterStars(progress, chapter) : 0,
    starsTotal: chapter ? chapter.levelIds.length * 3 : 0,
    chapterPostcardsCollected: chapter
      ? chapter.postcardIds.filter((id) => progress.cleared.includes(id)).length
      : 0,
    chapterPostcardsTotal: chapter ? chapter.postcardIds.length : 0,
    chapterCompleted: chapter ? chapterComplete(progress, chapter) : false,
    approvedNeighborCount: homePhotos.length,
    uniqueContributorsCount: contributorKeys.size,
    featuredWeeksCount,
  };
}

/* ---------- Regional Neighbor Perks Discovery & Service-Area Resolution ---------- */

export type PerkDiscoveryFilter = 'near_home' | 'my_county' | 'exploring' | 'all_iowa';

export type PerkMatchOrigin = 'home' | 'service_area' | 'bordering' | 'statewide';

export interface ResolvedOfferGeography {
  state: string;
  primaryCounty: CountyRegionRecord | null;
  primaryTown: string;
  serviceAreaMode: OfferServiceAreaMode;
  /** Explicit discovery service counties (includes primaryCounty when not statewide). */
  serviceCountyIds: readonly string[];
  serviceCountyLabels: readonly string[];
  isStatewide: boolean;
  redemptionLocations: string;
  /** Explicit paid featured county IDs (never auto-granted from serviceCounties!). */
  paidFeaturedCountyIds: readonly string[];
  paidFeaturedCountyLabels: readonly string[];
}

export interface DiscoveredPerkItem {
  offer: SponsorOffer;
  geo: ResolvedOfferGeography;
  /** True ONLY when this offer holds paid featured placement in the active county/view context. */
  isFeaturedForView: boolean;
  /** How this offer matched the active filter. */
  matchOrigin: PerkMatchOrigin;
  /** Real originating county label for display (e.g. 'Dickinson County' or 'Statewide Iowa'). */
  originCountyLabel: string;
  /** True when surfaced from a bordering county rather than the target/Home County. */
  isFromNeighboringCounty: boolean;
}

/**
 * Active discovery eligibility: hides expired, future-scheduled, paused, exhausted, or unpublished offers.
 * Claimed historical codes remain accessible separately via `mergeHistoricalClaimedPerks`.
 */
export function isOfferActiveForDiscovery(
  offer: SponsorOffer,
  todayChicago = chicagoDateKey(),
): boolean {
  if (offer.active === false) return false;
  if (offer.status && offer.status !== 'active') return false;
  if (!offer.startsOn || !offer.endsOn) return false;
  if (todayChicago < offer.startsOn || todayChicago > offer.endsOn) return false;
  if (!Number.isFinite(offer.remainingCodes) || offer.remainingCodes <= 0) return false;
  return true;
}

/**
 * Separates an offer's physical primary county, discovery service counties, redemption locations,
 * and paid featured counties (combining explicit `offer.featuredCounties` + active `featured_neighbor_perk`
 * flights in `bundle.sponsorships`). A multi-county service area NEVER auto-grants featured status.
 */
export function resolveOfferGeography(
  offer: SponsorOffer,
  bundle?: Pick<LiveSponsorBundle, 'sponsorships' | 'roster'> | null,
  nowMs = Date.now(),
): ResolvedOfferGeography {
  const state = normalizeStateCode(offer.state || DEFAULT_REGION_STATE);
  const rosterMatch = bundle?.roster?.find((sp) => sp.id === offer.sponsorId);
  const rawPrimaryCounty = offer.primaryCounty || offer.unlockCounty || rosterMatch?.homeCounty || null;
  const primaryCounty = findIowaCounty(rawPrimaryCounty, state);
  const primaryTown = (offer.primaryTown || rosterMatch?.homeTown || '').trim();

  const explicitService = normalizeCountyList(offer.serviceCounties, null)
    .map((c) => findIowaCounty(c, state))
    .filter((c): c is CountyRegionRecord => Boolean(c));

  const inferredMode: OfferServiceAreaMode = offer.serviceAreaMode
    ? offer.serviceAreaMode
    : explicitService.length > 1
      ? 'multi_county'
      : primaryCounty || explicitService.length === 1
        ? 'single_county'
        : 'statewide';

  const isStatewide = inferredMode === 'statewide';
  const serviceMap = new Map<string, CountyRegionRecord>();
  if (!isStatewide) {
    if (primaryCounty) serviceMap.set(primaryCounty.id, primaryCounty);
    if (inferredMode === 'multi_county') {
      for (const c of explicitService) serviceMap.set(c.id, c);
    } else if (serviceMap.size === 0 && explicitService[0]) {
      serviceMap.set(explicitService[0].id, explicitService[0]);
    }
  }

  // Paid featured counties: strictly explicit `offer.featuredCounties` plus active `featured_neighbor_perk` flights.
  const featuredMap = new Map<string, CountyRegionRecord>();
  for (const rawFc of normalizeCountyList(offer.featuredCounties, null)) {
    const rec = findIowaCounty(rawFc, state);
    if (rec) featuredMap.set(rec.id, rec);
  }

  const today = chicagoDateKey(nowMs);
  for (const flight of bundle?.sponsorships ?? []) {
    if (!statusIsPubliclyActive(flight.status)) continue;
    if (normalizeStateCode(flight.state) !== state) continue;
    if (normalizeInventoryBucket(flight.placement, flight.periodKind) !== 'featured_neighbor_perk') continue;
    const matchesOffer =
      (offer.sponsorshipId && flight.id === offer.sponsorshipId) || flight.sponsorId === offer.sponsorId;
    if (!matchesOffer) continue;
    if (flight.startsOn && flight.endsOn && (today < flight.startsOn || today > flight.endsOn)) continue;
    for (const rawFc of normalizeCountyList(flight.counties, flight.county)) {
      const rec = findIowaCounty(rawFc, state);
      if (rec) featuredMap.set(rec.id, rec);
    }
  }

  const serviceRecords = Array.from(serviceMap.values());
  const featuredRecords = Array.from(featuredMap.values());

  const redemptionLocations =
    (offer.redemptionLocations ?? '').trim() ||
    (primaryTown && primaryCounty
      ? `${primaryTown}, IA (${primaryCounty.label})`
      : primaryCounty
        ? `${primaryCounty.label}, Iowa`
        : 'Participating Iowa locations');

  return {
    state,
    primaryCounty,
    primaryTown,
    serviceAreaMode: inferredMode,
    serviceCountyIds: serviceRecords.map((r) => r.id),
    serviceCountyLabels: serviceRecords.map((r) => r.label),
    isStatewide,
    redemptionLocations,
    paidFeaturedCountyIds: featuredRecords.map((r) => r.id),
    paidFeaturedCountyLabels: featuredRecords.map((r) => r.label),
  };
}

export interface DiscoverPerksOptions {
  filter: PerkDiscoveryFilter;
  homeCounty?: string | null;
  exploringCounty?: string | null;
  /** Optional manual county override — filters discovery WITHOUT mutating player's Home County. */
  manualCounty?: string | null;
  category?: SponsorCategory | 'all' | null;
  nowMs?: number;
  /** Override fair rotation seed (defaults to America/Chicago calendar day YYYY-MM-DD). */
  rotationSeed?: string;
}

/**
 * Discovers, deduplicates, filters, and orders active Neighbor Perks:
 * - Strictly hides expired, paused, exhausted, or unpublished offers.
 * - Deduplicates offers appearing across multiple overlapping service counties (once per `offer.id`).
 * - Orders: Eligible Featured Partners (fairly rotated, never alphabetical) -> local target/Home County
 *   offers -> bordering county offers -> statewide Iowa offers.
 */
export function discoverNeighborPerks(
  bundle: Pick<LiveSponsorBundle, 'offers' | 'sponsorships' | 'roster'>,
  opts: DiscoverPerksOptions,
): DiscoveredPerkItem[] {
  const nowMs = opts.nowMs ?? Date.now();
  const today = chicagoDateKey(nowMs);
  const rotationSeed = opts.rotationSeed ?? today;

  // Deduplicate active offers by offer.id up front
  const seenIds = new Set<string>();
  const activeOffers: SponsorOffer[] = [];
  for (const offer of bundle.offers ?? []) {
    if (!offer || !offer.id || seenIds.has(offer.id)) continue;
    if (!isOfferActiveForDiscovery(offer, today)) continue;
    if (opts.category && opts.category !== 'all' && offer.category && offer.category !== opts.category) {
      continue;
    }
    if (opts.category && opts.category !== 'all' && !offer.category) {
      const rosterCat = bundle.roster?.find((sp) => sp.id === offer.sponsorId)?.category;
      if (rosterCat !== opts.category) continue;
    }
    seenIds.add(offer.id);
    activeOffers.push(offer);
  }

  const manualRec = findIowaCounty(opts.manualCounty);
  const homeRec = findIowaCounty(opts.homeCounty);
  const exploringRec = findIowaCounty(opts.exploringCounty);

  const anchorCounty: CountyRegionRecord | null = manualRec
    ? manualRec
    : opts.filter === 'exploring'
      ? exploringRec
      : opts.filter === 'near_home' || opts.filter === 'my_county'
        ? homeRec
        : homeRec;

  const includeBordering = manualRec ? true : opts.filter === 'near_home';
  const borderingIds = new Set(anchorCounty ? anchorCounty.borderingIds : []);

  interface RankedItem {
    item: DiscoveredPerkItem;
    tier: number;
    subTier: number;
    rotKey: number;
  }

  const ranked: RankedItem[] = [];

  for (const offer of activeOffers) {
    const geo = resolveOfferGeography(offer, bundle, nowMs);

    // Determine geographic match & eligibility
    if (opts.filter === 'all_iowa' && !manualRec) {
      const isFeaturedAnywhere = geo.paidFeaturedCountyIds.length > 0;
      const servesHome =
        Boolean(homeRec) &&
        (geo.primaryCounty?.id === homeRec!.id || geo.serviceCountyIds.includes(homeRec!.id));
      const servesBordering =
        Boolean(homeRec) &&
        ((geo.primaryCounty !== null && borderingIds.has(geo.primaryCounty.id)) ||
          geo.serviceCountyIds.some((id) => borderingIds.has(id)));
      const matchOrigin: PerkMatchOrigin = servesHome
        ? geo.primaryCounty?.id === homeRec!.id
          ? 'home'
          : 'service_area'
        : servesBordering
          ? 'bordering'
          : 'statewide';
      const isFeaturedForHome = Boolean(homeRec && geo.paidFeaturedCountyIds.includes(homeRec.id));
      const tier = isFeaturedAnywhere ? 0 : servesHome ? 1 : servesBordering ? 2 : 3;
      const subTier = isFeaturedForHome ? 0 : geo.primaryCounty?.id === homeRec?.id ? 0 : 1;

      ranked.push({
        tier,
        subTier,
        rotKey: rotationSortKey(rotationSeed, offer.id),
        item: {
          offer,
          geo,
          isFeaturedForView: isFeaturedAnywhere,
          matchOrigin,
          originCountyLabel: geo.primaryCounty?.label ?? 'Statewide Iowa',
          isFromNeighboringCounty: Boolean(homeRec && !servesHome && servesBordering),
        },
      });
      continue;
    }

    // County-anchored filters (`near_home`, `my_county`, `exploring`, or manual county selection)
    if (!anchorCounty) {
      // No anchor county selected (e.g. Home County unset on Near Home / My County)
      continue;
    }

    const isPrimaryMatch = geo.primaryCounty?.id === anchorCounty.id;
    const isServiceMatch = geo.serviceCountyIds.includes(anchorCounty.id);
    const isLocalMatch = isPrimaryMatch || isServiceMatch;

    const borderingPrimary = Boolean(geo.primaryCounty && borderingIds.has(geo.primaryCounty.id));
    const borderingServiceId = geo.serviceCountyIds.find((id) => borderingIds.has(id)) ?? null;
    const isBorderingMatch = !isLocalMatch && (borderingPrimary || Boolean(borderingServiceId));

    const includeStatewide = geo.isStatewide && (opts.filter === 'near_home' || opts.filter === 'exploring' || Boolean(manualRec));

    if (!isLocalMatch && !(includeBordering && isBorderingMatch) && !includeStatewide) {
      continue;
    }

    // Featured status in this view: strictly paid featured in `anchorCounty` (never auto-granted from service area!)
    const isFeaturedInAnchor = geo.paidFeaturedCountyIds.includes(anchorCounty.id);
    const isFeaturedInBordering =
      includeBordering &&
      isBorderingMatch &&
      geo.paidFeaturedCountyIds.some((id) => borderingIds.has(id));

    let tier: number;
    let subTier: number;
    let matchOrigin: PerkMatchOrigin;
    let isFromNeighboringCounty = false;

    if (isFeaturedInAnchor) {
      tier = 0; // Eligible Featured Partners first (fairly rotated!)
      subTier = isPrimaryMatch ? 0 : 1;
      matchOrigin = isPrimaryMatch ? 'home' : 'service_area';
    } else if (isLocalMatch) {
      tier = 1; // Local Home / Target County offers second
      subTier = isPrimaryMatch ? 0 : 1;
      matchOrigin = isPrimaryMatch ? 'home' : 'service_area';
    } else if (isBorderingMatch) {
      tier = 2; // Bordering county offers third
      subTier = isFeaturedInBordering ? 0 : 1;
      matchOrigin = 'bordering';
      isFromNeighboringCounty = true;
    } else {
      tier = 3; // Statewide Iowa offers last
      subTier = 0;
      matchOrigin = 'statewide';
    }

    const originCountyLabel =
      geo.primaryCounty?.label ??
      (borderingServiceId ? findIowaCounty(borderingServiceId)?.label : null) ??
      'Statewide Iowa';

    ranked.push({
      tier,
      subTier,
      rotKey: rotationSortKey(rotationSeed, offer.id),
      item: {
        offer,
        geo,
        isFeaturedForView: isFeaturedInAnchor,
        matchOrigin,
        originCountyLabel,
        isFromNeighboringCounty,
      },
    });
  }

  ranked.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier;
    if (a.subTier !== b.subTier) return a.subTier - b.subTier;
    // Fair deterministic rotation across peers in the same tier (never permanently alphabetical)
    return a.rotKey - b.rotKey;
  });

  return ranked.map((r) => r.item);
}

/* ---------- Hometown Hub Perks Resolution (Independent Anti-Empty-State Fallback) ---------- */

export interface HometownPerksResolution {
  homeCounty: CountyRegionRecord;
  /** Active perks serving Home County directly (featured Home County partners first). */
  localPerks: DiscoveredPerkItem[];
  /** Supplemented active perks from bordering counties ONLY when `localPerks.length < MIN_LOCAL_PERKS`. */
  neighboringPerks: DiscoveredPerkItem[];
  /** Supplemented statewide perks ONLY when local + bordering still < MIN_LOCAL_PERKS. */
  statewidePerks: DiscoveredPerkItem[];
  /** True when bordering-county or statewide perks were included because Home County has < MIN_LOCAL_PERKS. */
  usedRegionalFallback: boolean;
  /** Total active perks discovered across Home County + bordering counties (for "See All Nearby Perks"). */
  totalNearbyCount: number;
}

export function resolveHometownPerks(
  bundle: Pick<LiveSponsorBundle, 'offers' | 'sponsorships' | 'roster'>,
  homeCountyInput: string | CountyRegionRecord,
  opts: { nowMs?: number; minLocalPerks?: number; rotationSeed?: string } = {},
): HometownPerksResolution | null {
  const homeCounty = typeof homeCountyInput === 'string' ? findIowaCounty(homeCountyInput) : homeCountyInput;
  if (!homeCounty) return null;

  const minLocalPerks = opts.minLocalPerks ?? MIN_LOCAL_PERKS;
  const allNear = discoverNeighborPerks(bundle, {
    filter: 'near_home',
    homeCounty: homeCounty.label,
    nowMs: opts.nowMs,
    rotationSeed: opts.rotationSeed,
  });

  const localPerks = allNear.filter((p) => p.matchOrigin === 'home' || p.matchOrigin === 'service_area');
  const borderingAll = allNear.filter((p) => p.matchOrigin === 'bordering');
  const statewideAll = allNear.filter((p) => p.matchOrigin === 'statewide');

  let neighboringPerks: DiscoveredPerkItem[] = [];
  let statewidePerks: DiscoveredPerkItem[] = [];

  if (localPerks.length < minLocalPerks) {
    const neededAfterLocal = minLocalPerks - localPerks.length;
    neighboringPerks = borderingAll.slice(0, Math.max(neededAfterLocal, 3));
    if (localPerks.length + neighboringPerks.length < minLocalPerks) {
      const stillNeeded = minLocalPerks - (localPerks.length + neighboringPerks.length);
      statewidePerks = statewideAll.slice(0, stillNeeded);
    }
  }

  return {
    homeCounty,
    localPerks,
    neighboringPerks,
    statewidePerks,
    usedRegionalFallback: neighboringPerks.length > 0 || statewidePerks.length > 0,
    totalNearbyCount: allNear.length,
  };
}

/* ---------- Preserved Historical Claimed Perks (Claims vs. POS Redemptions Kept Distinct) ---------- */

export interface HistoricalClaimedPerk {
  offerId: string;
  code: string;
  claimedAt: string;
  /** Strictly non-null ONLY when confirmed redeemed at a sponsor POS (never inferred from claiming). */
  redeemedAt: string | null;
  redemptionState: 'claimed' | 'redeemed';
  sponsorName: string;
  sponsorUrl?: string;
  brandColor: string;
  title: string;
  summary: string;
  terms: string;
  redemptionLocations: string;
  primaryCounty: string | null;
  primaryTown: string | null;
  endsOn?: string;
  /** True when the underlying offer is still active for discovery; false if expired/paused/exhausted/unpublished. */
  isOfferCurrentlyActive: boolean;
}

/**
 * Merges live claimed offers, server historical `bundle.claimedOffers`, and local persisted claim snapshots
 * so players NEVER lose their claimed codes when an offer expires, pauses, exhausts, or is unpublished.
 */
export function mergeHistoricalClaimedPerks(
  bundle: Pick<LiveSponsorBundle, 'offers' | 'claimedOffers' | 'roster' | 'sponsorships'>,
  localClaims: Readonly<Record<string, ClaimedOfferRecord>>,
  nowMs = Date.now(),
): HistoricalClaimedPerk[] {
  const today = chicagoDateKey(nowMs);
  const byOfferId = new Map<string, HistoricalClaimedPerk>();

  const upsert = (
    offerId: string,
    code: string,
    claimedAt: string,
    redeemedAt: string | null | undefined,
    meta: Partial<HistoricalClaimedPerk>,
  ) => {
    if (!offerId || !code) return;
    const prev = byOfferId.get(offerId);
    const resolvedRedeemed = redeemedAt || prev?.redeemedAt || null;
    byOfferId.set(offerId, {
      offerId,
      code,
      claimedAt: claimedAt || prev?.claimedAt || new Date(0).toISOString(),
      redeemedAt: resolvedRedeemed,
      redemptionState: resolvedRedeemed ? 'redeemed' : 'claimed',
      sponsorName: meta.sponsorName || prev?.sponsorName || 'Iowa Neighbor Partner',
      sponsorUrl: meta.sponsorUrl ?? prev?.sponsorUrl,
      brandColor: meta.brandColor || prev?.brandColor || '#b85a1a',
      title: meta.title || prev?.title || 'Neighbor Perk',
      summary: meta.summary ?? prev?.summary ?? '',
      terms: meta.terms ?? prev?.terms ?? 'Valid at participating Iowa locations.',
      redemptionLocations: meta.redemptionLocations || prev?.redemptionLocations || 'Participating Iowa locations',
      primaryCounty: meta.primaryCounty ?? prev?.primaryCounty ?? null,
      primaryTown: meta.primaryTown ?? prev?.primaryTown ?? null,
      endsOn: meta.endsOn ?? prev?.endsOn,
      isOfferCurrentlyActive: meta.isOfferCurrentlyActive ?? prev?.isOfferCurrentlyActive ?? false,
    });
  };

  // 1. Local saved claim snapshots (always survives expired/paused/exhausted/offline offers)
  for (const rec of Object.values(localClaims)) {
    upsert(rec.offerId, rec.code, rec.claimedAt, rec.redeemedAt, {
      sponsorName: rec.sponsorName,
      sponsorUrl: rec.sponsorUrl,
      brandColor: rec.brandColor,
      title: rec.title,
      summary: rec.summary,
      terms: rec.terms,
      redemptionLocations: rec.redemptionLocations,
      primaryCounty: rec.primaryCounty ?? null,
      primaryTown: rec.primaryTown ?? null,
      endsOn: rec.endsOn,
      isOfferCurrentlyActive: false,
    });
  }

  // 2. Server-returned historical claimed offers (may include expired/paused/exhausted offers)
  for (const rec of bundle.claimedOffers ?? []) {
    upsert(rec.offerId, rec.code, rec.claimedAt, rec.redeemedAt, {
      sponsorName: rec.sponsorName,
      sponsorUrl: rec.sponsorUrl,
      brandColor: rec.brandColor,
      title: rec.title,
      summary: rec.summary,
      terms: rec.terms,
      redemptionLocations: rec.redemptionLocations,
      primaryCounty: rec.primaryCounty ?? null,
      primaryTown: rec.primaryTown ?? null,
      endsOn: rec.endsOn,
    });
  }

  // 3. Live offers with `claimedCode`
  for (const offer of bundle.offers ?? []) {
    if (!offer.claimedCode) continue;
    const geo = resolveOfferGeography(offer, bundle, nowMs);
    upsert(offer.id, offer.claimedCode, offer.claimedAt ?? new Date(0).toISOString(), offer.redeemedAt, {
      sponsorName: offer.sponsorName,
      sponsorUrl: offer.sponsorUrl,
      brandColor: offer.brandColor,
      title: offer.title,
      summary: offer.summary,
      terms: offer.terms,
      redemptionLocations: geo.redemptionLocations,
      primaryCounty: geo.primaryCounty?.label ?? offer.primaryCounty ?? null,
      primaryTown: geo.primaryTown || offer.primaryTown || null,
      endsOn: offer.endsOn,
      isOfferCurrentlyActive: isOfferActiveForDiscovery(offer, today),
    });
  }

  return Array.from(byOfferId.values()).sort((a, b) => b.claimedAt.localeCompare(a.claimedAt));
}

/* ---------- "What's New Near Home" (30-Day Publication Window + lastSeen) ---------- */

export type WhatsNewItemKind = 'postcard' | 'weekly_puzzle' | 'offer';

export interface WhatsNewItem {
  id: string;
  kind: WhatsNewItemKind;
  title: string;
  subtitle: string;
  countyLabel: string;
  proximity: 'home' | 'bordering';
  publishedAt: string;
  publishedAtMs: number;
  isNewSinceLastSeen: boolean;
  photo?: CommunityPhoto;
  puzzle?: FeaturedPuzzle;
  offer?: DiscoveredPerkItem;
}

export function buildWhatsNewNearHome(params: {
  homeCounty: string | CountyRegionRecord | null | undefined;
  communityPhotos: ReadonlyArray<CommunityPhoto>;
  featured: ReadonlyArray<FeaturedPuzzle>;
  bundle: Pick<LiveSponsorBundle, 'offers' | 'sponsorships' | 'roster'>;
  lastSeenIso: string | null;
  nowMs?: number;
  windowDays?: number;
}): WhatsNewItem[] {
  const home =
    typeof params.homeCounty === 'string'
      ? findIowaCounty(params.homeCounty)
      : params.homeCounty ?? null;
  if (!home) return [];

  const nowMs = params.nowMs ?? Date.now();
  const windowDays = params.windowDays ?? RECENT_POSTCARD_WINDOW_DAYS;
  const cutoffMs = nowMs - windowDays * 86_400_000;
  const lastSeenMs = params.lastSeenIso && Number.isFinite(Date.parse(params.lastSeenIso))
    ? Date.parse(params.lastSeenIso)
    : null;

  const items: WhatsNewItem[] = [];

  // 1. Approved community postcards from Home County + bordering counties in last 30 days
  for (const photo of params.communityPhotos) {
    const prox = classifyCountyProximity(photo.county, home.label, home.state);
    if (!prox) continue;
    const ts = Date.parse(photo.publishedAt);
    if (!Number.isFinite(ts) || ts < cutoffMs || ts > nowMs + 86_400_000) continue;
    const realCounty = formatCommunityCountyLabel(photo.county);
    items.push({
      id: `photo:${photo.id}`,
      kind: 'postcard',
      title: photo.title,
      subtitle: `${photo.credit} · ${realCounty}`,
      countyLabel: realCounty,
      proximity: prox,
      publishedAt: photo.publishedAt,
      publishedAtMs: ts,
      isNewSinceLastSeen: lastSeenMs === null || ts > lastSeenMs,
      photo,
    });
  }

  // 2. Relevant Weekly Neighbor Puzzles from Home County + bordering counties in last 30 days
  for (const puzzle of params.featured) {
    const prox = classifyCountyProximity(puzzle.county, home.label, home.state);
    if (!prox) continue;
    const publishedAt = `${puzzle.day}T12:00:00.000Z`;
    const ts = Date.parse(publishedAt);
    if (!Number.isFinite(ts) || ts < cutoffMs || ts > nowMs + 86_400_000) continue;
    const realCounty = formatCommunityCountyLabel(puzzle.county);
    items.push({
      id: `weekly:${puzzle.day}`,
      kind: 'weekly_puzzle',
      title: `Weekly Puzzle: ${puzzle.title}`,
      subtitle: `${puzzle.credit} · ${realCounty}`,
      countyLabel: realCounty,
      proximity: prox,
      publishedAt,
      publishedAtMs: ts,
      isNewSinceLastSeen: lastSeenMs === null || ts > lastSeenMs,
      puzzle,
    });
  }

  // 3. Local Neighbor Perks published/started in the last 30 days (Home County + bordering counties)
  const nearbyPerks = discoverNeighborPerks(params.bundle, {
    filter: 'near_home',
    homeCounty: home.label,
    nowMs,
  });
  for (const perk of nearbyPerks) {
    if (perk.matchOrigin === 'statewide') continue;
    const rawDate = perk.offer.publishedAt || `${perk.offer.startsOn}T12:00:00.000Z`;
    const ts = Date.parse(rawDate);
    if (!Number.isFinite(ts) || ts < cutoffMs || ts > nowMs + 86_400_000) continue;
    const prox: 'home' | 'bordering' = perk.isFromNeighboringCounty ? 'bordering' : 'home';
    items.push({
      id: `offer:${perk.offer.id}`,
      kind: 'offer',
      title: perk.offer.title,
      subtitle: `${perk.offer.sponsorName} · ${perk.originCountyLabel}`,
      countyLabel: perk.originCountyLabel,
      proximity: prox,
      publishedAt: rawDate,
      publishedAtMs: ts,
      isNewSinceLastSeen: lastSeenMs === null || ts > lastSeenMs,
      offer: perk,
    });
  }

  items.sort((a, b) => b.publishedAtMs - a.publishedAtMs);
  return items;
}

/** Convenience helper listing bordering county short names for UI captions. */
export function formatBorderingCountiesSummary(county: string | CountyRegionRecord | null | undefined): string {
  const borders = getBorderingCounties(typeof county === 'string' ? county : county?.label);
  if (borders.length === 0) return '';
  const names = borders.map((b) => b.name);
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} & ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;
}

export function normalizeRegionCountyKey(county: string | null | undefined): string {
  return normalizeCommunityCountyKey(county);
}
