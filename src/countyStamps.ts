/*
 * 99-County Iowa Stamp Registry & Dynamic Passport Mastery Engine (Gameplay Project 10).
 *
 * Safety rules:
 * - NEVER hardcode 990, 100, or 10. All totals & percentages derive dynamically from the passed
 *   published `chapters` and `levels` catalog so expanding chapters or adding bonus levels never breaks math.
 * - Honest completion dates: retain actual stored completion timestamps; NEVER fabricate dates for
 *   counties completed before Passport tracking existed (render "Completed" cleanly when unknown).
 * - 100% cosmetic mastery: Bronze/Silver/Gold county stamps and grand seals award ZERO Pop Cans or gameplay perks.
 */
import {
  findIowaCounty,
  IOWA_COUNTY_REGIONS,
  type CountyRegionRecord,
} from './countyRegions';
import { CHAPTERS, LEVELS, type Chapter, type Level } from './game';
import { levelStars, type Progress } from './progress';

export type CountyStampMotif =
  // Signature bespoke county motifs
  | 'ferris_wheel'
  | 'riverboat'
  | 'hot_air_balloon'
  | 'covered_bridge'
  | 'state_capitol'
  | 'mississippi_river'
  | 'prairie_horizon'
  | 'loess_hills'
  | 'cedar_river'
  | 'historic_capitol'
  | 'windmill'
  | 'gothic_house'
  | 'campanile'
  | 'trestle_bridge'
  | 'river_bluffs'
  // Cohesive Iowa regional emblem families for all remaining counties
  | 'barn_silo'
  | 'prairie_wildflower'
  | 'oak_grove'
  | 'grain_elevator'
  | 'river_bend'
  | 'corn_stalk'
  | 'water_tower'
  | 'lighthouse_lake'
  | 'courthouse_clock'
  | 'railroad_depot'
  | 'goldfinch'
  | 'wind_turbine';

export type CountyStampShape =
  | 'perforated_rect'
  | 'classic_oval'
  | 'airmail_diamond'
  | 'hex_seal'
  | 'scalloped_ribbon';

export type CountyStampPaletteId =
  | 'crimson_airmail'
  | 'harvest_gold'
  | 'prairie_sage'
  | 'lake_cobalt'
  | 'bluff_terracotta'
  | 'heartland_plum';

export interface CountyStampPalette {
  id: CountyStampPaletteId;
  primary: string;
  secondary: string;
  paper: string;
  ink: string;
}

export const COUNTY_STAMP_PALETTES: Readonly<Record<CountyStampPaletteId, CountyStampPalette>> = {
  crimson_airmail: {
    id: 'crimson_airmail',
    primary: '#c43b2c',
    secondary: '#285e9c',
    paper: '#fff9ed',
    ink: '#4d2712',
  },
  harvest_gold: {
    id: 'harvest_gold',
    primary: '#c47b16',
    secondary: '#377334',
    paper: '#fffaf0',
    ink: '#4e2c0f',
  },
  prairie_sage: {
    id: 'prairie_sage',
    primary: '#357847',
    secondary: '#b85c27',
    paper: '#f8fbf2',
    ink: '#294426',
  },
  lake_cobalt: {
    id: 'lake_cobalt',
    primary: '#2466a8',
    secondary: '#d17b24',
    paper: '#f6faff',
    ink: '#1e3959',
  },
  bluff_terracotta: {
    id: 'bluff_terracotta',
    primary: '#b04d2c',
    secondary: '#4b6c42',
    paper: '#fff7ef',
    ink: '#512817',
  },
  heartland_plum: {
    id: 'heartland_plum',
    primary: '#7c3f6b',
    secondary: '#c28522',
    paper: '#fdf7fb',
    ink: '#422238',
  },
};

export interface CountyStampDefinition {
  /** Canonical state-qualified county ID (e.g., 'IA:clay'). */
  readonly id: string;
  readonly slug: string;
  readonly fips: string;
  readonly name: string;
  readonly label: string;
  readonly seat: string;
  readonly motif: CountyStampMotif;
  readonly motifTitle: string;
  readonly shape: CountyStampShape;
  readonly paletteId: CountyStampPaletteId;
  /** Short vintage postmark cancellation tag derived from official FIPS (e.g., 'IA-41'). */
  readonly postmarkCode: string;
  /** Slight hand-stamped rotation angle in degrees (-5 .. +5). */
  readonly tiltDeg: number;
  /** True when the county has a bespoke signature landmark motif. */
  readonly isSignature: boolean;
}

const SIGNATURE_COUNTY_STAMPS: Readonly<
  Record<
    string,
    {
      motif: CountyStampMotif;
      motifTitle: string;
      shape: CountyStampShape;
      paletteId: CountyStampPaletteId;
    }
  >
> = {
  clay: {
    motif: 'ferris_wheel',
    motifTitle: 'Clay County Fair Ferris Wheel',
    shape: 'scalloped_ribbon',
    paletteId: 'crimson_airmail',
  },
  dickinson: {
    motif: 'riverboat',
    motifTitle: 'Queen II Excursion Boat',
    shape: 'classic_oval',
    paletteId: 'lake_cobalt',
  },
  warren: {
    motif: 'hot_air_balloon',
    motifTitle: 'Indianola Hot Air Balloon',
    shape: 'perforated_rect',
    paletteId: 'crimson_airmail',
  },
  madison: {
    motif: 'covered_bridge',
    motifTitle: 'Madison County Covered Bridge',
    shape: 'perforated_rect',
    paletteId: 'bluff_terracotta',
  },
  polk: {
    motif: 'state_capitol',
    motifTitle: 'Iowa State Capitol Dome',
    shape: 'hex_seal',
    paletteId: 'harvest_gold',
  },
  dubuque: {
    motif: 'mississippi_river',
    motifTitle: 'Mississippi River Bluffs',
    shape: 'classic_oval',
    paletteId: 'lake_cobalt',
  },
  kossuth: {
    motif: 'prairie_horizon',
    motifTitle: 'Kossuth Heartland Fields',
    shape: 'airmail_diamond',
    paletteId: 'harvest_gold',
  },
  pottawattamie: {
    motif: 'loess_hills',
    motifTitle: 'Loess Hills Ridges',
    shape: 'scalloped_ribbon',
    paletteId: 'bluff_terracotta',
  },
  linn: {
    motif: 'cedar_river',
    motifTitle: 'Cedar River Crossing',
    shape: 'classic_oval',
    paletteId: 'lake_cobalt',
  },
  johnson: {
    motif: 'historic_capitol',
    motifTitle: 'Historic University Dome',
    shape: 'hex_seal',
    paletteId: 'harvest_gold',
  },
  marion: {
    motif: 'windmill',
    motifTitle: 'Dutch Windmill & Lake Red Rock',
    shape: 'scalloped_ribbon',
    paletteId: 'lake_cobalt',
  },
  wapello: {
    motif: 'gothic_house',
    motifTitle: 'American Gothic House',
    shape: 'perforated_rect',
    paletteId: 'heartland_plum',
  },
  story: {
    motif: 'campanile',
    motifTitle: 'Central Iowa Campanile',
    shape: 'hex_seal',
    paletteId: 'crimson_airmail',
  },
  boone: {
    motif: 'trestle_bridge',
    motifTitle: 'High Trestle Trail Bridge',
    shape: 'airmail_diamond',
    paletteId: 'bluff_terracotta',
  },
  allamakee: {
    motif: 'river_bluffs',
    motifTitle: 'Driftless River Bluffs',
    shape: 'classic_oval',
    paletteId: 'prairie_sage',
  },
};

const REGIONAL_EMBLEM_FAMILIES: ReadonlyArray<{
  motif: CountyStampMotif;
  motifTitle: string;
  paletteId: CountyStampPaletteId;
}> = [
  { motif: 'barn_silo', motifTitle: 'Iowa Barn & Silo', paletteId: 'crimson_airmail' },
  { motif: 'prairie_wildflower', motifTitle: 'Prairie Coneflower', paletteId: 'heartland_plum' },
  { motif: 'oak_grove', motifTitle: 'Bur Oak Woodland', paletteId: 'prairie_sage' },
  { motif: 'grain_elevator', motifTitle: 'Country Grain Elevator', paletteId: 'harvest_gold' },
  { motif: 'river_bend', motifTitle: 'Iowa River Valley', paletteId: 'lake_cobalt' },
  { motif: 'corn_stalk', motifTitle: 'Golden Harvest Corn', paletteId: 'harvest_gold' },
  { motif: 'water_tower', motifTitle: 'Hometown Water Tower', paletteId: 'lake_cobalt' },
  { motif: 'lighthouse_lake', motifTitle: 'Prairie Lakeshore', paletteId: 'lake_cobalt' },
  { motif: 'courthouse_clock', motifTitle: 'County Courthouse Square', paletteId: 'bluff_terracotta' },
  { motif: 'railroad_depot', motifTitle: 'Heartland Rail Depot', paletteId: 'bluff_terracotta' },
  { motif: 'goldfinch', motifTitle: 'Iowa Eastern Goldfinch', paletteId: 'prairie_sage' },
  { motif: 'wind_turbine', motifTitle: 'Prairie Wind Ridge', paletteId: 'prairie_sage' },
];

const STAMP_SHAPES: readonly CountyStampShape[] = [
  'perforated_rect',
  'classic_oval',
  'airmail_diamond',
  'hex_seal',
  'scalloped_ribbon',
];

function deterministicHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function buildCountyStampDefinition(region: CountyRegionRecord): CountyStampDefinition {
  const sig = SIGNATURE_COUNTY_STAMPS[region.slug];
  const hash = deterministicHash(`${region.fips}:${region.slug}`);
  const fipsTail = region.fips.slice(-2) || '00';
  const tiltOptions = [-4, -2.5, -1.5, 1.5, 2.5, 4];
  const tiltDeg = tiltOptions[hash % tiltOptions.length];

  if (sig) {
    return {
      id: region.id,
      slug: region.slug,
      fips: region.fips,
      name: region.name,
      label: region.label,
      seat: region.seat,
      motif: sig.motif,
      motifTitle: sig.motifTitle,
      shape: sig.shape,
      paletteId: sig.paletteId,
      postmarkCode: `IA-${fipsTail}`,
      tiltDeg,
      isSignature: true,
    };
  }

  const family = REGIONAL_EMBLEM_FAMILIES[hash % REGIONAL_EMBLEM_FAMILIES.length];
  const shape = STAMP_SHAPES[(hash >>> 4) % STAMP_SHAPES.length];
  return {
    id: region.id,
    slug: region.slug,
    fips: region.fips,
    name: region.name,
    label: region.label,
    seat: region.seat,
    motif: family.motif,
    motifTitle: family.motifTitle,
    shape,
    paletteId: family.paletteId,
    postmarkCode: `IA-${fipsTail}`,
    tiltDeg,
    isSignature: false,
  };
}

/** Complete, deterministic 99-county stamp registry covering every Iowa county. */
export const IOWA_COUNTY_STAMPS: readonly CountyStampDefinition[] = IOWA_COUNTY_REGIONS.map(
  buildCountyStampDefinition,
);

const STAMP_BY_ID = new Map<string, CountyStampDefinition>(
  IOWA_COUNTY_STAMPS.map((stamp) => [stamp.id, stamp]),
);
const STAMP_BY_SLUG = new Map<string, CountyStampDefinition>(
  IOWA_COUNTY_STAMPS.map((stamp) => [stamp.slug, stamp]),
);
const STAMP_BY_LABEL = new Map<string, CountyStampDefinition>(
  IOWA_COUNTY_STAMPS.map((stamp) => [stamp.label.toLowerCase(), stamp]),
);
const STAMP_BY_NAME = new Map<string, CountyStampDefinition>(
  IOWA_COUNTY_STAMPS.map((stamp) => [stamp.name.toLowerCase(), stamp]),
);

export function getCountyStamp(countyOrId: string | null | undefined): CountyStampDefinition | null {
  if (!countyOrId) return null;
  const trimmed = countyOrId.trim();
  const lower = trimmed.toLowerCase();
  const direct =
    STAMP_BY_ID.get(trimmed) ??
    STAMP_BY_SLUG.get(lower) ??
    STAMP_BY_LABEL.get(lower) ??
    STAMP_BY_NAME.get(lower);
  if (direct) return direct;
  const region = findIowaCounty(trimmed);
  return region ? (STAMP_BY_ID.get(region.id) ?? null) : null;
}

/* ---------- Dynamic County Mastery & Honest Completion Dates ---------- */

export type CountyMasteryTier = 'none' | 'bronze' | 'silver' | 'gold';

/** Silver threshold: >= 83% of a county's total stars (exact 25/30 for 10-level counties). */
export const SILVER_MASTERY_MIN_RATIO = 0.83;

/** Computes the exact Silver star threshold dynamically for any county level count. */
export function silverStarThresholdForMaxStars(maxStars: number): number {
  if (maxStars <= 0) return 0;
  return Math.min(maxStars, Math.ceil(maxStars * SILVER_MASTERY_MIN_RATIO));
}

/**
 * Computes Bronze / Silver / Gold mastery dynamically for any county level count.
 * - Bronze: every level in the county completed.
 * - Silver: completed AND starsEarned >= ceil(maxStars * 0.83) (exact 25/30 for 10 levels).
 * - Gold: completed AND starsEarned >= maxStars (100%, e.g. 30/30).
 */
export function computeMasteryTier(
  levelsCleared: number,
  totalLevels: number,
  starsEarned: number,
): CountyMasteryTier {
  if (totalLevels <= 0 || levelsCleared < totalLevels) return 'none';
  const maxStars = totalLevels * 3;
  if (starsEarned >= maxStars) return 'gold';
  if (starsEarned >= silverStarThresholdForMaxStars(maxStars)) return 'silver';
  return 'bronze';
}

export function masteryTierLabel(tier: CountyMasteryTier): string {
  switch (tier) {
    case 'gold':
      return 'Gold Stamp';
    case 'silver':
      return 'Silver Stamp';
    case 'bronze':
      return 'Bronze Stamp';
    default:
      return 'In Progress';
  }
}

/**
 * Formats an honest county completion date label:
 * - Not completed -> `null`
 * - Completed with a genuine stored timestamp -> formatted date (e.g., "Dec 25, 2026")
 * - Completed before Passport tracking existed (no stored timestamp) -> `"Completed"` (NEVER fabricates a date)
 */
export function formatCountyCompletionDate(
  completed: boolean,
  completedAtIso?: string | null,
): string | null {
  if (!completed) return null;
  if (!completedAtIso) return 'Completed';
  const parsed = Date.parse(completedAtIso);
  if (!Number.isFinite(parsed)) return 'Completed';
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'America/Chicago',
    }).format(new Date(parsed));
  } catch {
    return 'Completed';
  }
}

export interface CountyPassportEntry {
  readonly stamp: CountyStampDefinition;
  readonly region: CountyRegionRecord;
  readonly chapter: Chapter | null;
  readonly published: boolean;
  readonly visited: boolean;
  readonly completed: boolean;
  readonly levelsCleared: number;
  readonly totalLevels: number;
  readonly starsEarned: number;
  readonly maxStars: number;
  readonly silverThresholdStars: number;
  readonly masteryTier: CountyMasteryTier;
  readonly completedAtIso: string | null;
  readonly completionDateLabel: string | null;
  readonly officialPostcardsCollected: number;
  readonly officialPostcardsTotal: number;
}

export function computeCountyPassportEntry(opts: {
  region: CountyRegionRecord;
  chapter: Chapter | null;
  levelsById: ReadonlyMap<number, Level>;
  progress: Progress;
  completedAtIso?: string | null;
}): CountyPassportEntry {
  const { region, chapter, levelsById, progress, completedAtIso } = opts;
  const stamp = STAMP_BY_ID.get(region.id) ?? buildCountyStampDefinition(region);
  if (!chapter) {
    return {
      stamp,
      region,
      chapter: null,
      published: false,
      visited: false,
      completed: false,
      levelsCleared: 0,
      totalLevels: 0,
      starsEarned: 0,
      maxStars: 0,
      silverThresholdStars: 0,
      masteryTier: 'none',
      completedAtIso: null,
      completionDateLabel: null,
      officialPostcardsCollected: 0,
      officialPostcardsTotal: 0,
    };
  }

  const clearedSet = new Set(progress.cleared);
  let levelsCleared = 0;
  let starsEarned = 0;
  let officialPostcardsCollected = 0;
  for (const lvlId of chapter.levelIds) {
    const lvl = levelsById.get(lvlId);
    if (clearedSet.has(lvlId)) {
      levelsCleared += 1;
      if (lvl) {
        starsEarned += levelStars(progress, lvl);
        if (lvl.postcard) officialPostcardsCollected += 1;
      }
    }
  }
  const totalLevels = chapter.levelIds.length;
  const maxStars = totalLevels * 3;
  const officialPostcardsTotal = chapter.postcardIds.length;
  const visited = levelsCleared > 0;
  const completed = totalLevels > 0 && levelsCleared >= totalLevels;
  const masteryTier = computeMasteryTier(levelsCleared, totalLevels, starsEarned);
  const validIso = completed && completedAtIso && Number.isFinite(Date.parse(completedAtIso))
    ? completedAtIso
    : null;

  return {
    stamp,
    region,
    chapter,
    published: true,
    visited,
    completed,
    levelsCleared,
    totalLevels,
    starsEarned,
    maxStars,
    silverThresholdStars: silverStarThresholdForMaxStars(maxStars),
    masteryTier,
    completedAtIso: validIso,
    completionDateLabel: formatCountyCompletionDate(completed, validIso),
    officialPostcardsCollected,
    officialPostcardsTotal,
  };
}

export interface PassportOverview {
  readonly countiesVisited: number;
  readonly countiesCompleted: number;
  readonly totalPublishedCounties: number;
  readonly totalIowaCounties: number;
  readonly bronzeCounties: number;
  readonly silverCounties: number;
  readonly goldCounties: number;
  readonly officialPostcardsCollected: number;
  readonly totalOfficialPostcards: number;
  readonly threeStarPostcards: number;
  readonly totalPublishedLevels: number;
  readonly totalStarsEarned: number;
  readonly totalPossibleStars: number;
  readonly weeklyPuzzlesCompleted: number;
  readonly seasonalStampsCount: number;
  readonly hometownContributions: number;
  readonly savedNeighborPostcards: number;
  /** Completion % derived dynamically from published campaign counties (never hardcoded to 990). */
  readonly countyCompletionPct: number;
  /** Star % derived dynamically from published campaign levels (never hardcoded to 990). */
  readonly starMasteryPct: number;
  /** Permanent seal awarded when every published county in the campaign catalog is completed. */
  readonly iowaRoadTripChampion: boolean;
  /** Permanent seal awarded when every published county achieves a Gold Stamp (100% stars). */
  readonly goldenIowaPassport: boolean;
  /** All 99 Iowa county entries in canonical region order. */
  readonly counties: readonly CountyPassportEntry[];
}

export interface ComputePassportOverviewInput {
  progress: Progress;
  chapters?: readonly Chapter[];
  levels?: readonly Level[];
  countyCompletedAt?: Readonly<Record<string, string>>;
  seasonalStampIds?: readonly string[];
  hometownContributions?: number;
  savedNeighborPostcards?: number;
  permanentSeals?: readonly string[];
}

/**
 * Dynamically computes the full Iowa Passport overview from the actual published campaign catalog.
 * Zero hardcoded level counts (never assumes 100 or 990 levels).
 */
export function computePassportOverview(input: ComputePassportOverviewInput): PassportOverview {
  const chapters = input.chapters ?? CHAPTERS;
  const levels = input.levels ?? LEVELS;
  const completedAtMap = input.countyCompletedAt ?? {};
  const permanentSeals = new Set(input.permanentSeals ?? []);

  const levelsById = new Map<number, Level>(levels.map((l) => [l.id, l]));
  const chapterByRegionId = new Map<string, Chapter>();
  for (const ch of chapters) {
    const stamp = getCountyStamp(ch.county);
    if (stamp) chapterByRegionId.set(stamp.id, ch);
  }

  const counties: CountyPassportEntry[] = IOWA_COUNTY_REGIONS.map((region) => {
    const chapter = chapterByRegionId.get(region.id) ?? null;
    const rawDate = completedAtMap[region.id] ?? completedAtMap[region.slug] ?? null;
    return computeCountyPassportEntry({
      region,
      chapter,
      levelsById,
      progress: input.progress,
      completedAtIso: rawDate,
    });
  });

  // Also tolerate custom test chapters that don't match an Iowa region name by counting directly from `chapters`
  let countiesVisited = 0;
  let countiesCompleted = 0;
  let bronzeCounties = 0;
  let silverCounties = 0;
  let goldCounties = 0;
  const clearedSet = new Set(input.progress.cleared);

  for (const ch of chapters) {
    let chCleared = 0;
    let chStars = 0;
    for (const lvlId of ch.levelIds) {
      if (clearedSet.has(lvlId)) {
        chCleared += 1;
        const lvl = levelsById.get(lvlId);
        if (lvl) chStars += levelStars(input.progress, lvl);
      }
    }
    if (chCleared > 0) countiesVisited += 1;
    const tier = computeMasteryTier(chCleared, ch.levelIds.length, chStars);
    if (tier !== 'none') countiesCompleted += 1;
    if (tier === 'bronze') bronzeCounties += 1;
    if (tier === 'silver') silverCounties += 1;
    if (tier === 'gold') goldCounties += 1;
  }

  const totalPublishedCounties = chapters.length;
  const totalPublishedLevels = levels.length;
  const totalPossibleStars = totalPublishedLevels * 3;
  const totalOfficialPostcards = levels.filter((l) => l.postcard).length;

  let officialPostcardsCollected = 0;
  let threeStarPostcards = 0;
  let totalStarsEarned = 0;
  for (const lvl of levels) {
    if (clearedSet.has(lvl.id)) {
      const s = levelStars(input.progress, lvl);
      totalStarsEarned += s;
      if (s === 3) threeStarPostcards += 1;
      if (lvl.postcard) officialPostcardsCollected += 1;
    }
  }

  // Weekly Neighbor Puzzles completed: unique days cleared in `neighborPostcards` + `bestCleanDailyMs`
  const weeklyKeys = new Set<string>([
    ...input.progress.neighborPostcards,
    ...Object.keys(input.progress.bestCleanDailyMs),
  ]);
  const weeklyPuzzlesCompleted = weeklyKeys.size;
  const seasonalStampsCount = new Set(input.seasonalStampIds ?? []).size;
  const hometownContributions = Math.max(0, Math.floor(input.hometownContributions ?? 0));
  const savedNeighborPostcards = Math.max(0, Math.floor(input.savedNeighborPostcards ?? 0));

  const countyCompletionPct =
    totalPublishedCounties > 0
      ? Math.round((countiesCompleted / totalPublishedCounties) * 100)
      : 0;
  const starMasteryPct =
    totalPossibleStars > 0 ? Math.round((totalStarsEarned / totalPossibleStars) * 100) : 0;

  const iowaRoadTripChampion =
    (totalPublishedCounties > 0 && countiesCompleted >= totalPublishedCounties) ||
    permanentSeals.has('iowa_road_trip_champion');
  const goldenIowaPassport =
    (totalPublishedCounties > 0 && goldCounties >= totalPublishedCounties) ||
    permanentSeals.has('golden_iowa_passport');

  return {
    countiesVisited,
    countiesCompleted,
    totalPublishedCounties,
    totalIowaCounties: IOWA_COUNTY_REGIONS.length,
    bronzeCounties,
    silverCounties,
    goldCounties,
    officialPostcardsCollected,
    totalOfficialPostcards,
    threeStarPostcards,
    totalPublishedLevels,
    totalStarsEarned,
    totalPossibleStars,
    weeklyPuzzlesCompleted,
    seasonalStampsCount,
    hometownContributions,
    savedNeighborPostcards,
    countyCompletionPct,
    starMasteryPct,
    iowaRoadTripChampion,
    goldenIowaPassport,
    counties,
  };
}
