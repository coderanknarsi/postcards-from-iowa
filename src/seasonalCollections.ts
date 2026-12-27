/*
 * Reusable Yearly Seasonal Postcard Collections & Archive Engine (Gameplay Project 11).
 *
 * Non-negotiable safety rules:
 * - Zero duplicate first-clear Pop Cans: seasonal plays NEVER re-award campaign/weekly Pop Cans.
 * - America/Chicago calendar boundaries determine `scheduled` -> `active` -> `archived` visibility.
 * - Draft & future-scheduled collections remain strictly hidden from players.
 * - Live-event completion earns a dated Commemorative Stamp; Archive completion earns a distinct
 *   Archive Stamp (idempotent — replaying never downgrades live to archive or upgrades archive to live).
 * - Optional seasonal sponsors appear ONLY on seasonal album header/completion via the centralized
 *   resolver (never during active puzzle gameplay or on exported graphics) and collapse cleanly when unsponsored.
 */
import { STORAGE_PREFIX } from './brand';
import { pickFrozenCluster } from './campaignLayout';
import type { Level } from './game';
import { LEVELS, type ArtFile } from './levels';
import { makePhotoLevel, type StudioSettings } from './photoToLevel';
import { sanitizePostcardCounty } from './postcardAttribution';
import {
  isFlightActiveAt,
  isSponsorAllowedOnSurface,
  type LiveSponsorBundle,
  type PlayerSponsorScreen,
  type SponsorshipFlight,
} from './sponsors';
import { getSupabase, supabaseConfigured, withTimeout } from './supabase';
import { chicagoDateKey } from './xp';

export const SEASONAL_PROGRESS_KEY = `${STORAGE_PREFIX}:seasonal-progress:v1`;
export const SEASONAL_SANDBOX_KEY = `${STORAGE_PREFIX}:seasonal-collections-sandbox:v1`;

/** Locked Project 11 fair-play rule: seasonal collection plays award 0 competitive Pop Cans. */
export const SEASONAL_POP_CANS_AWARDED = 0 as const;
/** Modest non-competitive Coins for first-time seasonal postcard clear (idempotent per collection postcard). */
export const SEASONAL_POSTCARD_COINS = 15 as const;

export type SeasonalCollectionStatus = 'draft' | 'scheduled' | 'active' | 'archived';

export type SeasonalThemeId =
  | 'winter_frost'
  | 'holiday_evergreen'
  | 'autumn_harvest'
  | 'spring_blossom'
  | 'summer_lake'
  | 'fairground_gold';

export interface SeasonalThemePalette {
  readonly id: SeasonalThemeId;
  readonly label: string;
  readonly accent: string;
  readonly secondary: string;
  readonly headerBg: string;
  readonly surfaceBg: string;
  readonly badgeEmoji: string;
}

export const SEASONAL_THEMES: Readonly<Record<SeasonalThemeId, SeasonalThemePalette>> = {
  winter_frost: {
    id: 'winter_frost',
    label: 'Frozen Iowa Frost',
    accent: '#1d6fb8',
    secondary: '#0369a1',
    headerBg: 'linear-gradient(135deg, #1b4d7e 0%, #2b75b8 100%)',
    surfaceBg: '#f4f9ff',
    badgeEmoji: '❄️',
  },
  holiday_evergreen: {
    id: 'holiday_evergreen',
    label: 'Holiday Evergreen',
    accent: '#b83227',
    secondary: '#1f6f3b',
    headerBg: 'linear-gradient(135deg, #1e5c34 0%, #9f2a22 100%)',
    surfaceBg: '#fffaf0',
    badgeEmoji: '🌲',
  },
  autumn_harvest: {
    id: 'autumn_harvest',
    label: 'Autumn Harvest',
    accent: '#c2541c',
    secondary: '#92400e',
    headerBg: 'linear-gradient(135deg, #8b3614 0%, #c96e1c 100%)',
    surfaceBg: '#fff8ef',
    badgeEmoji: '🍂',
  },
  spring_blossom: {
    id: 'spring_blossom',
    label: 'Prairie Spring',
    accent: '#2f8541',
    secondary: '#9d3e72',
    headerBg: 'linear-gradient(135deg, #276e37 0%, #4b9c54 100%)',
    surfaceBg: '#f7fcf4',
    badgeEmoji: '🌼',
  },
  summer_lake: {
    id: 'summer_lake',
    label: 'Iowa Lakeshore',
    accent: '#1f6fb2',
    secondary: '#d97706',
    headerBg: 'linear-gradient(135deg, #1a5b94 0%, #2d8bc7 100%)',
    surfaceBg: '#f5fbff',
    badgeEmoji: '⛵',
  },
  fairground_gold: {
    id: 'fairground_gold',
    label: 'County Fair Gold',
    accent: '#c77710',
    secondary: '#b83227',
    headerBg: 'linear-gradient(135deg, #9c5308 0%, #d48917 100%)',
    surfaceBg: '#fffbf0',
    badgeEmoji: '🎡',
  },
};

export type SeasonalPostcardSourceType =
  | 'official'
  | 'community'
  | 'weekly_archive'
  | 'seasonal_custom';

export interface SeasonalPostcardItem {
  readonly id: string;
  readonly order: number;
  readonly sourceType: SeasonalPostcardSourceType;
  /** Reference to an official campaign level key (e.g. 'madison-10') when sourceType === 'official'. */
  readonly officialLevelKey?: string;
  /** Reference to a community photo or past Weekly Neighbor Puzzle ID when applicable. */
  readonly sourceRefId?: string;
  readonly title: string;
  readonly town: string;
  readonly county: string;
  readonly caption: string;
  readonly credit: string;
  /** Verified relative (`postcards/...`) or public https photo URL. */
  readonly photo: string;
  /** Optional custom/generated playable board art + settings + solver-verified seed. */
  readonly art?: ArtFile;
  readonly settings?: StudioSettings;
  readonly seed?: number;
  readonly solverVerified?: boolean;
}

export interface SeasonalCollectionMetrics {
  readonly startsCount: number;
  readonly postcardClearsCount: number;
  readonly liveCompletionsCount: number;
  readonly archiveCompletionsCount: number;
}

export interface SeasonalCollection {
  /** Unique yearly ID (e.g. 'christmas-across-iowa-2026', 'frozen-iowa-2027'). */
  readonly id: string;
  readonly templateSlug: string;
  readonly year: number;
  readonly title: string;
  readonly subtitle: string;
  readonly description: string;
  readonly themeId: SeasonalThemeId;
  /** Inclusive America/Chicago YYYY-MM-DD start date. */
  readonly startsOn: string;
  /** Inclusive America/Chicago YYYY-MM-DD end date. */
  readonly endsOn: string;
  readonly status: SeasonalCollectionStatus;
  readonly stampId: string;
  readonly stampTitle: string;
  readonly stampSubtitle: string;
  /** Optional 100%-cosmetic wardrobe reward ID from `RACCOON_WARDROBE_CATALOG`. */
  readonly rewardCosmeticId?: string | null;
  /** Optional seasonal sponsor references resolved via the centralized sponsor resolver. */
  readonly sponsorId?: string | null;
  readonly sponsorshipId?: string | null;
  readonly postcards: readonly SeasonalPostcardItem[];
  readonly metrics?: SeasonalCollectionMetrics;
}

/* ---------- 12-Month Iowa Seasonal Calendar Templates ---------- */

export interface SeasonalCalendarTemplate {
  readonly month: number; // 1..12
  readonly templateSlug: string;
  readonly defaultTitle: string;
  readonly defaultSubtitle: string;
  readonly defaultDescription: string;
  readonly themeId: SeasonalThemeId;
  readonly defaultStartMmDd: string;
  readonly defaultEndMmDd: string;
  readonly suggestedCosmeticId: string | null;
}

export const IOWA_SEASONAL_CALENDAR_TEMPLATES: readonly SeasonalCalendarTemplate[] = [
  {
    month: 1,
    templateSlug: 'frozen-iowa',
    defaultTitle: 'Frozen Iowa',
    defaultSubtitle: 'Winter lakeshores, frosty bluffs & quiet country roads',
    defaultDescription: 'Explore crisp winter scenes across Iowa and collect the Frozen Iowa Passport stamp.',
    themeId: 'winter_frost',
    defaultStartMmDd: '01-01',
    defaultEndMmDd: '01-31',
    suggestedCosmeticId: 'head_winter_hat',
  },
  {
    month: 2,
    templateSlug: 'winter-warmth-iowa',
    defaultTitle: 'Winter Warmth Across Iowa',
    defaultSubtitle: 'Historic town squares, cozy libraries & heartland landmarks',
    defaultDescription: 'Warm up with hometown main streets and beloved Iowa winter stops.',
    themeId: 'winter_frost',
    defaultStartMmDd: '02-01',
    defaultEndMmDd: '02-28',
    suggestedCosmeticId: 'frame_seasonal',
  },
  {
    month: 3,
    templateSlug: 'spring-thaw-rivers',
    defaultTitle: 'Iowa Spring Thaw',
    defaultSubtitle: 'Mississippi bluffs, river valleys & early spring crossings',
    defaultDescription: 'Follow Iowa rivers as ice gives way to spring along scenic bridges and overlooks.',
    themeId: 'spring_blossom',
    defaultStartMmDd: '03-01',
    defaultEndMmDd: '03-31',
    suggestedCosmeticId: null,
  },
  {
    month: 4,
    templateSlug: 'prairie-blossoms',
    defaultTitle: 'Prairie Blossoms',
    defaultSubtitle: 'Gardens, arboretums & woodland trails waking up',
    defaultDescription: 'Celebrate spring blooms and state parks from central prairies to eastern bluffs.',
    themeId: 'spring_blossom',
    defaultStartMmDd: '04-01',
    defaultEndMmDd: '04-30',
    suggestedCosmeticId: null,
  },
  {
    month: 5,
    templateSlug: 'tulips-and-town-squares',
    defaultTitle: 'Tulips & Town Squares',
    defaultSubtitle: 'Heritage festivals, windmills & courthouse lawns',
    defaultDescription: 'Stroll through May festivals and historic Iowa squares in full spring color.',
    themeId: 'spring_blossom',
    defaultStartMmDd: '05-01',
    defaultEndMmDd: '05-31',
    suggestedCosmeticId: null,
  },
  {
    month: 6,
    templateSlug: 'iowa-lakes-and-trails',
    defaultTitle: 'Iowa Lakes & Summer Trails',
    defaultSubtitle: 'Okoboji sails, Red Rock shores & rail-trail bridges',
    defaultDescription: 'Hit the water and bike trails on an early-summer postcard tour of Iowa.',
    themeId: 'summer_lake',
    defaultStartMmDd: '06-01',
    defaultEndMmDd: '06-30',
    suggestedCosmeticId: null,
  },
  {
    month: 7,
    templateSlug: 'summer-skies-iowa',
    defaultTitle: 'Summer Skies & Small Towns',
    defaultSubtitle: 'Hot air balloons, ballfields & July small-town celebrations',
    defaultDescription: 'From balloon launches in Indianola to baseball diamonds in Dyersville.',
    themeId: 'summer_lake',
    defaultStartMmDd: '07-01',
    defaultEndMmDd: '07-31',
    suggestedCosmeticId: null,
  },
  {
    month: 8,
    templateSlug: 'iowa-fairgrounds',
    defaultTitle: 'Iowa Fairgrounds',
    defaultSubtitle: 'State Fair traditions, county fairs & golden summer nights',
    defaultDescription: 'Celebrate blue-ribbon county fairs and late-summer traditions across Iowa.',
    themeId: 'fairground_gold',
    defaultStartMmDd: '08-01',
    defaultEndMmDd: '08-31',
    suggestedCosmeticId: null,
  },
  {
    month: 9,
    templateSlug: 'early-harvest-iowa',
    defaultTitle: 'Early Harvest Iowa',
    defaultSubtitle: 'Apple orchards, golden fields & country farmsteads',
    defaultDescription: 'Welcome early autumn with Iowa orchards, working farms, and harvest festivals.',
    themeId: 'autumn_harvest',
    defaultStartMmDd: '09-01',
    defaultEndMmDd: '09-30',
    suggestedCosmeticId: 'seasonal_autumn_leaf',
  },
  {
    month: 10,
    templateSlug: 'autumn-bridges-iowa',
    defaultTitle: 'Autumn Bridges & Bluffs',
    defaultSubtitle: 'Covered bridges, Driftless overlooks & crisp fall trails',
    defaultDescription: 'Drive Iowa backroads framed by covered bridges, limestone bluffs, and fall leaves.',
    themeId: 'autumn_harvest',
    defaultStartMmDd: '10-01',
    defaultEndMmDd: '10-31',
    suggestedCosmeticId: 'neck_autumn_scarf',
  },
  {
    month: 11,
    templateSlug: 'hometown-gratitude',
    defaultTitle: 'Hometown Gatherings',
    defaultSubtitle: 'Main Street diners, historic depots & community landmarks',
    defaultDescription: 'Celebrate the gathering places and small-town stories neighbors treasure most.',
    themeId: 'autumn_harvest',
    defaultStartMmDd: '11-01',
    defaultEndMmDd: '11-30',
    suggestedCosmeticId: null,
  },
  {
    month: 12,
    templateSlug: 'christmas-across-iowa',
    defaultTitle: 'Christmas Across Iowa',
    defaultSubtitle: 'Snowy landmarks, glowing bridges & cozy Midwest towns',
    defaultDescription: 'Collect 8 treasured Iowa winter & holiday-season postcards to earn your 2026 keepsake stamp.',
    themeId: 'holiday_evergreen',
    defaultStartMmDd: '12-01',
    defaultEndMmDd: '12-31',
    suggestedCosmeticId: 'head_winter_hat',
  },
];

/* ---------- Verified Starter Collections (100% Real Repo Levels & Photos) ---------- */

const LEVEL_BY_KEY = new Map<string, Level>(LEVELS.map((l) => [l.key, l]));

function officialPostcardEntry(
  id: string,
  order: number,
  levelKey: string,
): SeasonalPostcardItem | null {
  const lvl = LEVEL_BY_KEY.get(levelKey);
  if (!lvl) return null;
  return {
    id,
    order,
    sourceType: 'official',
    officialLevelKey: lvl.key,
    sourceRefId: lvl.key,
    title: lvl.name,
    town: lvl.location,
    county: sanitizePostcardCounty(lvl.county, 'Iowa'),
    caption: lvl.history,
    credit: lvl.photoCredit || 'Iowa Classics',
    photo: lvl.photo ?? '',
    solverVerified: true,
  };
}

function buildOfficialEntries(keys: readonly string[], prefix: string): SeasonalPostcardItem[] {
  const out: SeasonalPostcardItem[] = [];
  keys.forEach((key, idx) => {
    const entry = officialPostcardEntry(`${prefix}-${idx + 1}`, idx + 1, key);
    if (entry) out.push(entry);
  });
  return out;
}

/**
 * Verified starter collections using 100% real repo levels, captions, and postcard imagery:
 * 1. `christmas-across-iowa-2026` (active Dec 1–31, 2026) — full live play -> collect -> stamp -> cosmetic loop.
 * 2. `autumn-bridges-iowa-2026` (archived Oct 1–31, 2026) — full Passport Archive play -> archive stamp loop.
 */
export const BUILT_IN_SEASONAL_COLLECTIONS: readonly SeasonalCollection[] = [
  {
    id: 'christmas-across-iowa-2026',
    templateSlug: 'christmas-across-iowa',
    year: 2026,
    title: 'Christmas Across Iowa',
    subtitle: 'Snowy lakes, glowing bridges & hometown landmarks',
    description:
      'Tour 8 beloved Iowa landmarks this December to earn the 2026 Christmas Across Iowa Passport Stamp and unlock the Cozy Winter Beanie.',
    themeId: 'holiday_evergreen',
    startsOn: '2026-12-01',
    endsOn: '2026-12-31',
    status: 'active',
    stampId: 'seasonal-christmas-across-iowa-2026',
    stampTitle: 'Christmas Across Iowa',
    stampSubtitle: '2026 Winter Keepsake',
    rewardCosmeticId: 'head_winter_hat',
    sponsorId: null,
    sponsorshipId: null,
    postcards: buildOfficialEntries(
      [
        'dickinson-7',
        'dickinson-4',
        'boone-10',
        'madison-3',
        'dubuque-9',
        'boone-6',
        'allamakee-5',
        'madison-6',
      ],
      'xmas26',
    ),
    metrics: {
      startsCount: 0,
      postcardClearsCount: 0,
      liveCompletionsCount: 0,
      archiveCompletionsCount: 0,
    },
  },
  {
    id: 'autumn-bridges-iowa-2026',
    templateSlug: 'autumn-bridges-iowa',
    year: 2026,
    title: 'Autumn Bridges & Bluffs',
    subtitle: 'Covered bridges, wooded trails & Driftless overlooks',
    description:
      'Revisit our October 2026 Iowa backroads scrapbook in the Passport Archive to collect its Archive Stamp and Autumn Plaid Scarf.',
    themeId: 'autumn_harvest',
    startsOn: '2026-10-01',
    endsOn: '2026-10-31',
    status: 'archived',
    stampId: 'seasonal-autumn-bridges-iowa-2026',
    stampTitle: 'Autumn Bridges & Bluffs',
    stampSubtitle: '2026 Fall Scrapbook',
    rewardCosmeticId: 'neck_autumn_scarf',
    sponsorId: null,
    sponsorshipId: null,
    postcards: buildOfficialEntries(
      [
        'madison-1',
        'madison-4',
        'warren-10',
        'marion-8',
        'boone-1',
        'boone-8',
        'allamakee-4',
        'allamakee-8',
      ],
      'fall26',
    ),
    metrics: {
      startsCount: 0,
      postcardClearsCount: 0,
      liveCompletionsCount: 0,
      archiveCompletionsCount: 0,
    },
  },
];

/* ---------- America/Chicago Calendar Window & Visibility Logic ---------- */

/**
 * Evaluates a collection's effective player-facing status using America/Chicago calendar dates:
 * - `'draft'` stays `'draft'` (strictly hidden from players)
 * - `'archived'` stays `'archived'` (playable in Passport Archive)
 * - `'scheduled'` or `'active'`:
 *     - before `startsOn` -> `'scheduled'` (strictly hidden from players)
 *     - after `endsOn` -> `'archived'` (automatically enters Archive when live window closes)
 *     - `startsOn <= todayChicago <= endsOn` -> `'active'` (Live Event!)
 */
export function resolveEffectiveSeasonalStatus(
  collection: Pick<SeasonalCollection, 'status' | 'startsOn' | 'endsOn'>,
  nowOrDateKey: number | string = Date.now(),
): SeasonalCollectionStatus {
  if (collection.status === 'draft') return 'draft';
  if (collection.status === 'archived') return 'archived';
  const todayCt =
    typeof nowOrDateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(nowOrDateKey)
      ? nowOrDateKey
      : chicagoDateKey(typeof nowOrDateKey === 'number' ? nowOrDateKey : Date.now());
  if (todayCt < collection.startsOn) return 'scheduled';
  if (todayCt > collection.endsOn) return 'archived';
  return 'active';
}

export function isSeasonalCollectionVisibleToPlayers(
  collection: Pick<SeasonalCollection, 'status' | 'startsOn' | 'endsOn' | 'postcards'>,
  nowOrDateKey: number | string = Date.now(),
): boolean {
  if (!collection.postcards || collection.postcards.length === 0) return false;
  const eff = resolveEffectiveSeasonalStatus(collection, nowOrDateKey);
  return eff === 'active' || eff === 'archived';
}

export function listActiveSeasonalCollections(
  collections: readonly SeasonalCollection[],
  nowOrDateKey: number | string = Date.now(),
): SeasonalCollection[] {
  return collections
    .filter(
      (c) =>
        c.postcards.length > 0 && resolveEffectiveSeasonalStatus(c, nowOrDateKey) === 'active',
    )
    .sort((a, b) => a.endsOn.localeCompare(b.endsOn) || a.id.localeCompare(b.id));
}

export function listArchivedSeasonalCollections(
  collections: readonly SeasonalCollection[],
  nowOrDateKey: number | string = Date.now(),
): SeasonalCollection[] {
  return collections
    .filter(
      (c) =>
        c.postcards.length > 0 && resolveEffectiveSeasonalStatus(c, nowOrDateKey) === 'archived',
    )
    .sort((a, b) => b.startsOn.localeCompare(a.startsOn) || b.year - a.year);
}

/* ---------- Playable Level Construction (Reusing Core Engine, Zero Duplicate Pop Cans) ---------- */

const SEASONAL_LEVEL_ID_BASE = 900_000;

function stableHashInt(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % 90_000;
}

/**
 * Resolves a seasonal postcard into a standard `Level` playable by the existing puzzle engine.
 * Gives every seasonal board a distinct `seasonal:<collectionId>:<postcardId>` key so playing a reused
 * campaign or weekly level inside a seasonal collection NEVER duplicates one-time first-clear Pop Cans.
 */
export function buildSeasonalPlayableLevel(
  collection: SeasonalCollection,
  postcard: SeasonalPostcardItem,
  catalogLevels: readonly Level[] = LEVELS,
): Level | null {
  const seasonalKey = `seasonal:${collection.id}:${postcard.id}`;
  const seasonalId = SEASONAL_LEVEL_ID_BASE + stableHashInt(seasonalKey);

  if (postcard.art && postcard.settings) {
    const built = makePhotoLevel(
      postcard.art,
      {
        title: postcard.title,
        town: postcard.town || 'Iowa',
        county: sanitizePostcardCounty(postcard.county, 'Iowa'),
        story: postcard.caption,
        credit: postcard.credit,
        photo: postcard.photo,
      },
      postcard.settings,
      postcard.seed ?? 1,
    );
    return {
      ...built,
      id: seasonalId,
      key: seasonalKey,
      postcard: true,
      chapterStep: postcard.order,
    };
  }

  const refKey = postcard.officialLevelKey ?? postcard.sourceRefId;
  const official = refKey ? catalogLevels.find((l) => l.key === refKey) : null;
  if (!official) return null;

  return {
    ...official,
    id: seasonalId,
    key: seasonalKey,
    name: postcard.title || official.name,
    location: postcard.town || official.location,
    county: sanitizePostcardCounty(postcard.county || official.county, 'Iowa'),
    history: postcard.caption || official.history,
    photo: postcard.photo || official.photo,
    photoCredit: postcard.credit || official.photoCredit,
    postcard: true,
    chapterStep: postcard.order,
  };
}

/* ---------- Player Progress: Live-Event vs. Archive Stamp Distinction ---------- */

export type SeasonalCompletionMode = 'live' | 'archive';

export interface SeasonalCollectionPlayerRecord {
  readonly collectionId: string;
  readonly clearedPostcardIds: string[];
  readonly starsByPostcardId: Record<string, 2 | 3>;
  /** `'live'` if completed within the original America/Chicago live window; `'archive'` if finished in Archive. */
  readonly completionMode: SeasonalCompletionMode | null;
  readonly completedAtIso: string | null;
  readonly stampId: string | null;
  readonly unlockedCosmeticId: string | null;
  readonly startedAtIso: string | null;
}

export interface SeasonalProgressState {
  version: 1;
  collections: Record<string, SeasonalCollectionPlayerRecord>;
}

export function defaultSeasonalProgress(): SeasonalProgressState {
  return { version: 1, collections: {} };
}

export function loadSeasonalProgress(): SeasonalProgressState {
  if (typeof localStorage === 'undefined') return defaultSeasonalProgress();
  try {
    const raw = JSON.parse(localStorage.getItem(SEASONAL_PROGRESS_KEY) ?? 'null') as
      | Partial<SeasonalProgressState>
      | null;
    if (!raw || typeof raw !== 'object' || !raw.collections || typeof raw.collections !== 'object') {
      return defaultSeasonalProgress();
    }
    const clean: Record<string, SeasonalCollectionPlayerRecord> = {};
    for (const [cid, rec] of Object.entries(raw.collections)) {
      if (!rec || typeof rec !== 'object') continue;
      const r = rec as Partial<SeasonalCollectionPlayerRecord>;
      clean[cid] = {
        collectionId: cid,
        clearedPostcardIds: Array.isArray(r.clearedPostcardIds)
          ? Array.from(new Set(r.clearedPostcardIds.filter((x): x is string => typeof x === 'string')))
          : [],
        starsByPostcardId:
          r.starsByPostcardId && typeof r.starsByPostcardId === 'object'
            ? Object.fromEntries(
                Object.entries(r.starsByPostcardId).filter(([, v]) => v === 2 || v === 3),
              )
            : {},
        completionMode:
          r.completionMode === 'live' || r.completionMode === 'archive' ? r.completionMode : null,
        completedAtIso:
          typeof r.completedAtIso === 'string' && Number.isFinite(Date.parse(r.completedAtIso))
            ? r.completedAtIso
            : null,
        stampId: typeof r.stampId === 'string' ? r.stampId : null,
        unlockedCosmeticId: typeof r.unlockedCosmeticId === 'string' ? r.unlockedCosmeticId : null,
        startedAtIso:
          typeof r.startedAtIso === 'string' && Number.isFinite(Date.parse(r.startedAtIso))
            ? r.startedAtIso
            : null,
      };
    }
    return { version: 1, collections: clean };
  } catch {
    return defaultSeasonalProgress();
  }
}

export function saveSeasonalProgress(state: SeasonalProgressState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(SEASONAL_PROGRESS_KEY, JSON.stringify(state));
  } catch {
    // Storage unavailable; keep in-memory state working.
  }
}

export function resetSeasonalProgress(): SeasonalProgressState {
  const fresh = defaultSeasonalProgress();
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(SEASONAL_PROGRESS_KEY);
    } catch {
      // Ignore storage errors.
    }
  }
  return fresh;
}

export function getSeasonalCollectionRecord(
  state: SeasonalProgressState,
  collectionId: string,
): SeasonalCollectionPlayerRecord {
  return (
    state.collections[collectionId] ?? {
      collectionId,
      clearedPostcardIds: [],
      starsByPostcardId: {},
      completionMode: null,
      completedAtIso: null,
      stampId: null,
      unlockedCosmeticId: null,
      startedAtIso: null,
    }
  );
}

export function formatSeasonalStampBadge(record: SeasonalCollectionPlayerRecord): string | null {
  if (!record.completionMode) return null;
  if (record.completionMode === 'archive') {
    return 'Archive Stamp';
  }
  if (record.completedAtIso && Number.isFinite(Date.parse(record.completedAtIso))) {
    try {
      const formatted = new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'America/Chicago',
      }).format(new Date(record.completedAtIso));
      return `Live Event · ${formatted}`;
    } catch {
      return 'Live Event Stamp';
    }
  }
  return 'Live Event Stamp';
}

export interface SeasonalClearResult {
  state: SeasonalProgressState;
  record: SeasonalCollectionPlayerRecord;
  firstClearOfPostcard: boolean;
  firstStartOfCollection: boolean;
  justCompletedCollection: boolean;
  awardedMode: SeasonalCompletionMode | null;
  unlockedCosmeticId: string | null;
  coinsEarned: number;
  popCansEarned: 0;
}

/**
 * Records a completed seasonal postcard idempotently:
 * - Never awards competitive Pop Cans (`popCansEarned: 0`).
 * - Awards `SEASONAL_POSTCARD_COINS` at most once per postcard per yearly collection.
 * - On completing the final postcard, records `'live'` (dated commemorative stamp) when the collection's
 *   effective America/Chicago status is `'active'`, or `'archive'` when played in the Passport Archive.
 * - Strictly idempotent: once completed, replaying never changes `'live'` <-> `'archive'` or double-awards.
 */
export function recordSeasonalPostcardClear(
  state: SeasonalProgressState,
  collection: SeasonalCollection,
  postcardId: string,
  stars: 2 | 3,
  nowMs = Date.now(),
): SeasonalClearResult {
  const existing = getSeasonalCollectionRecord(state, collection.id);
  const validPostcardIds = new Set(collection.postcards.map((p) => p.id));
  if (!validPostcardIds.has(postcardId)) {
    return {
      state,
      record: existing,
      firstClearOfPostcard: false,
      firstStartOfCollection: false,
      justCompletedCollection: false,
      awardedMode: null,
      unlockedCosmeticId: null,
      coinsEarned: 0,
      popCansEarned: 0,
    };
  }

  const firstStartOfCollection = existing.clearedPostcardIds.length === 0 && !existing.startedAtIso;
  const firstClearOfPostcard = !existing.clearedPostcardIds.includes(postcardId);
  const nextCleared = firstClearOfPostcard
    ? [...existing.clearedPostcardIds, postcardId]
    : existing.clearedPostcardIds;
  const prevStars = existing.starsByPostcardId[postcardId] ?? 0;
  const nextStarsByPostcard =
    stars > prevStars
      ? { ...existing.starsByPostcardId, [postcardId]: stars }
      : existing.starsByPostcardId;

  const allCleared =
    collection.postcards.length > 0 &&
    collection.postcards.every((p) => nextCleared.includes(p.id));

  let completionMode = existing.completionMode;
  let completedAtIso = existing.completedAtIso;
  let stampId = existing.stampId;
  let unlockedCosmeticId = existing.unlockedCosmeticId;
  let justCompletedCollection = false;
  let awardedMode: SeasonalCompletionMode | null = null;

  if (allCleared && !existing.completionMode) {
    const effStatus = resolveEffectiveSeasonalStatus(collection, nowMs);
    awardedMode = effStatus === 'active' ? 'live' : 'archive';
    completionMode = awardedMode;
    completedAtIso = new Date(nowMs).toISOString();
    stampId = collection.stampId;
    unlockedCosmeticId = collection.rewardCosmeticId ?? null;
    justCompletedCollection = true;
  }

  const nextRecord: SeasonalCollectionPlayerRecord = {
    collectionId: collection.id,
    clearedPostcardIds: nextCleared,
    starsByPostcardId: nextStarsByPostcard,
    completionMode,
    completedAtIso,
    stampId,
    unlockedCosmeticId,
    startedAtIso: existing.startedAtIso ?? new Date(nowMs).toISOString(),
  };

  const nextState: SeasonalProgressState = {
    version: 1,
    collections: {
      ...state.collections,
      [collection.id]: nextRecord,
    },
  };

  return {
    state: nextState,
    record: nextRecord,
    firstClearOfPostcard,
    firstStartOfCollection,
    justCompletedCollection,
    awardedMode,
    unlockedCosmeticId: justCompletedCollection ? unlockedCosmeticId : null,
    coinsEarned: firstClearOfPostcard ? SEASONAL_POSTCARD_COINS : 0,
    popCansEarned: 0,
  };
}

/** Collects all permanent seasonal stamp IDs earned across live and archive seasonal collections. */
export function earnedSeasonalStampIds(state: SeasonalProgressState): string[] {
  return Object.values(state.collections)
    .map((r) => r.stampId)
    .filter((id): id is string => Boolean(id));
}

/* ---------- Optional Seasonal Sponsor Resolution (Centralized & Ad-Density Safe) ---------- */

/**
 * Resolves an optional seasonal sponsor lockup ONLY on `seasonal_album_header` or `seasonal_album_complete`.
 * Strictly returns `null` during active gameplay, on exported postcards, or when unsponsored (clean collapse).
 */
export function resolveSeasonalCollectionSponsor(
  collection: Pick<SeasonalCollection, 'sponsorId' | 'sponsorshipId'>,
  bundle: LiveSponsorBundle | null | undefined,
  surface: PlayerSponsorScreen,
  nowMs = Date.now(),
): SponsorshipFlight | null {
  if (surface !== 'seasonal_album_header' && surface !== 'seasonal_album_complete') return null;
  if (!isSponsorAllowedOnSurface(surface)) return null;
  if (!bundle || !Array.isArray(bundle.sponsorships)) return null;
  if (!collection.sponsorshipId && !collection.sponsorId) return null;

  const matched = bundle.sponsorships.find((f) => {
    if (!isFlightActiveAt(f, nowMs)) return false;
    if (collection.sponsorshipId && f.id === collection.sponsorshipId) return true;
    if (collection.sponsorId && f.sponsorId === collection.sponsorId) return true;
    return false;
  });
  return matched ?? null;
}

/* ---------- Public Collection Loader (Supabase + Sandbox + Built-In Starter Collections) ---------- */

function mapRowToSeasonalCollection(row: Record<string, unknown>): SeasonalCollection {
  const rawPostcards = Array.isArray(row.postcards) ? (row.postcards as SeasonalPostcardItem[]) : [];
  const themeCandidate = String(row.theme_id ?? 'winter_frost') as SeasonalThemeId;
  const themeId: SeasonalThemeId = SEASONAL_THEMES[themeCandidate] ? themeCandidate : 'winter_frost';
  const statusCandidate = String(row.status ?? 'draft') as SeasonalCollectionStatus;
  const status: SeasonalCollectionStatus = ['draft', 'scheduled', 'active', 'archived'].includes(
    statusCandidate,
  )
    ? statusCandidate
    : 'draft';

  return {
    id: String(row.id),
    templateSlug: String(row.template_slug ?? row.id),
    year: Number(row.year ?? 2026),
    title: String(row.title ?? 'Iowa Seasonal Collection'),
    subtitle: String(row.subtitle ?? ''),
    description: String(row.description ?? ''),
    themeId,
    startsOn: String(row.starts_on ?? '2026-01-01'),
    endsOn: String(row.ends_on ?? '2026-01-31'),
    status,
    stampId: String(row.stamp_id ?? `seasonal-${String(row.id)}`),
    stampTitle: String(row.stamp_title ?? String(row.title ?? 'Iowa Stamp')),
    stampSubtitle: String(row.stamp_subtitle ?? ''),
    rewardCosmeticId: row.reward_cosmetic_id ? String(row.reward_cosmetic_id) : null,
    sponsorId: row.sponsor_id ? String(row.sponsor_id) : null,
    sponsorshipId: row.sponsorship_id ? String(row.sponsorship_id) : null,
    postcards: rawPostcards
      .map((p, idx) => ({ ...p, order: Number.isFinite(p.order) ? p.order : idx + 1 }))
      .sort((a, b) => a.order - b.order),
    metrics: {
      startsCount: Number(row.starts_count ?? 0),
      postcardClearsCount: Number(row.postcard_clears_count ?? 0),
      liveCompletionsCount: Number(row.live_completions_count ?? 0),
      archiveCompletionsCount: Number(row.archive_completions_count ?? 0),
    },
  };
}

export function readLocalSandboxSeasonalCollections(): SeasonalCollection[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = JSON.parse(localStorage.getItem(SEASONAL_SANDBOX_KEY) ?? 'null');
    if (!Array.isArray(raw)) return [];
    return raw as SeasonalCollection[];
  } catch {
    return [];
  }
}

/**
 * Loads all player-visible seasonal collections (active & archived ONLY — drafts & future-scheduled are filtered out).
 * Merges live Supabase records with verified built-in starter collections so the seasonal loop always works offline/online.
 */
export async function loadPublishedSeasonalCollections(
  nowMs = Date.now(),
): Promise<SeasonalCollection[]> {
  const merged = new Map<string, SeasonalCollection>();
  for (const col of BUILT_IN_SEASONAL_COLLECTIONS) {
    merged.set(col.id, col);
  }
  if (import.meta.env.DEV) {
    for (const col of readLocalSandboxSeasonalCollections()) {
      merged.set(col.id, col);
    }
  }
  if (supabaseConfigured) {
    try {
      const sb = await getSupabase();
      const { data, error } = await withTimeout(
        sb
          .from('seasonal_collections')
          .select('*')
          .in('status', ['active', 'archived'])
          .order('starts_on', { ascending: false })
          .limit(60),
      );
      if (!error && Array.isArray(data)) {
        for (const row of data as Record<string, unknown>[]) {
          const parsed = mapRowToSeasonalCollection(row);
          merged.set(parsed.id, parsed);
        }
      }
    } catch {
      // Fail open to built-in verified collections.
    }
  }
  return Array.from(merged.values()).filter((c) => isSeasonalCollectionVisibleToPlayers(c, nowMs));
}

export function cachedPublishedSeasonalCollections(nowMs = Date.now()): SeasonalCollection[] {
  const merged = new Map<string, SeasonalCollection>();
  for (const col of BUILT_IN_SEASONAL_COLLECTIONS) {
    merged.set(col.id, col);
  }
  if (import.meta.env.DEV) {
    for (const col of readLocalSandboxSeasonalCollections()) {
      merged.set(col.id, col);
    }
  }
  return Array.from(merged.values()).filter((c) => isSeasonalCollectionVisibleToPlayers(c, nowMs));
}

/**
 * Project 8 + Project 11 bridge: applies an additive Frozen Iowa frost patch (`campaignLayout.frozen`,
 * 2 raccoon units per frozen tile) to any seasonal puzzle board without mutating the original level.
 */
export function applyFrozenIowaOverlay(level: Level, desiredFrozenTiles = 14): Level {
  const size = level.board.length;
  const forbidden = new Set<number>();
  for (const pt of level.campaignLayout?.pollination?.flowers ?? []) forbidden.add(pt.y * size + pt.x);
  for (const pt of level.campaignLayout?.pollination?.region ?? []) forbidden.add(pt.y * size + pt.x);
  for (const k of level.campaignLayout?.keys ?? []) forbidden.add(k.y * size + k.x);
  const frozen = pickFrozenCluster(level.board, desiredFrozenTiles, level.difficulty.seed ^ 0xf0571a, forbidden);
  return {
    ...level,
    boardVersion: 2,
    campaignLayout: {
      ...(level.campaignLayout ?? {}),
      ...(frozen.length > 0 ? { frozen } : {}),
    },
  };
}

export async function recordSeasonalCollectionMetric(
  collectionId: string,
  event: 'start' | 'postcard_clear' | 'live_complete' | 'archive_complete',
): Promise<void> {
  // In local dev sandbox, also increment cached sandbox metrics cleanly
  if (import.meta.env.DEV && typeof localStorage !== 'undefined') {
    try {
      const list = readLocalSandboxSeasonalCollections();
      const idx = list.findIndex((c) => c.id === collectionId);
      if (idx >= 0) {
        const cur = list[idx];
        const m = cur.metrics ?? {
          startsCount: 0,
          postcardClearsCount: 0,
          liveCompletionsCount: 0,
          archiveCompletionsCount: 0,
        };
        list[idx] = {
          ...cur,
          metrics: {
            startsCount: m.startsCount + (event === 'start' ? 1 : 0),
            postcardClearsCount: m.postcardClearsCount + (event === 'postcard_clear' ? 1 : 0),
            liveCompletionsCount: m.liveCompletionsCount + (event === 'live_complete' ? 1 : 0),
            archiveCompletionsCount: m.archiveCompletionsCount + (event === 'archive_complete' ? 1 : 0),
          },
        };
        localStorage.setItem(SEASONAL_SANDBOX_KEY, JSON.stringify(list));
      }
    } catch {
      // Ignore sandbox storage issues.
    }
  }
  if (!supabaseConfigured) return;
  try {
    const sb = await getSupabase();
    await withTimeout(
      sb.rpc('record_seasonal_collection_metric', {
        p_collection_id: collectionId,
        p_event: event,
      }),
    );
  } catch {
    // Fire-and-forget zero-PII metric; never blocks gameplay.
  }
}
