/*
 * Rotating Seasonal Photo Prompts (America/Chicago time) & Rate-Limited Contextual Submission Prompts.
 *
 * Surfaces gentle, dismissible invitations to share an Iowa photo at 5 natural moments without nagging:
 * 1. First visit to a county
 * 2. Viewing a low-coverage / empty county (< 3 photos)
 * 3. County completion screen
 * 4. Viewing another neighbor's postcard
 * 5. Completing the Weekly Neighbor Puzzle
 */
import { STORAGE_PREFIX } from './brand';

export const COMMUNITY_PROMPTS_STORAGE_KEY = `${STORAGE_PREFIX}:community-prompts:v1`;

export type CommunityPromptMoment =
  | 'county_first_visit'
  | 'low_coverage_county'
  | 'county_complete'
  | 'neighbor_postcard_view'
  | 'weekly_puzzle_complete'
  | 'home_county_nudge';

export interface SeasonalPrompt {
  seasonLabel: string;
  headline: string;
  suggestion: string;
}

/** Returns the current month (1..12) and year in America/Chicago (Iowa Central Time). */
export function chicagoMonthAndYear(nowMs = Date.now()): { month: number; year: number } {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Chicago',
      month: 'numeric',
      year: 'numeric',
    }).formatToParts(new Date(nowMs));
    const month = Number(parts.find((p) => p.type === 'month')?.value ?? new Date(nowMs).getMonth() + 1);
    const year = Number(parts.find((p) => p.type === 'year')?.value ?? new Date(nowMs).getFullYear());
    return { month, year };
  } catch {
    const d = new Date(nowMs);
    return { month: d.getMonth() + 1, year: d.getFullYear() };
  }
}

export function currentIowaSeasonLabel(nowMs = Date.now()): string {
  const { month, year } = chicagoMonthAndYear(nowMs);
  if (month === 12 || month <= 2) return `Winter ${year}`;
  if (month <= 5) return `Spring ${year}`;
  if (month <= 8) return `Summer ${year}`;
  return `Fall ${year}`;
}

export const CAPTURED_SEASON_OPTIONS: readonly string[] = [
  'Spring',
  'Summer',
  'Fall',
  'Winter',
];

const MONTHLY_PROMPTS: Record<number, SeasonalPrompt> = {
  1: {
    seasonLabel: 'Winter in Iowa',
    headline: 'Snowy barns, frosted pines, or a warm Main Street window?',
    suggestion: 'Share a crisp winter morning from your corner of Iowa.',
  },
  2: {
    seasonLabel: 'Late Winter',
    headline: 'Golden winter light over quiet gravel roads or river bluffs?',
    suggestion: 'Snap a peaceful February view from your county.',
  },
  3: {
    seasonLabel: 'Early Spring',
    headline: 'Thawing creeks, returning robins, or courthouse squares?',
    suggestion: 'Show neighbors how spring wakes up in your town.',
  },
  4: {
    seasonLabel: 'Spring Bloom',
    headline: 'Tulips, budding orchards, or fresh green rolling hills?',
    suggestion: 'Capture a bright April afternoon in Iowa.',
  },
  5: {
    seasonLabel: 'Late Spring',
    headline: 'Freshly planted rows, lilacs, or a classic water tower?',
    suggestion: 'Share a favorite hometown landmark this May.',
  },
  6: {
    seasonLabel: 'Early Summer',
    headline: 'County fairs, lake docks, or blue-sky prairie trails?',
    suggestion: 'Send a sunny June postcard from your county.',
  },
  7: {
    seasonLabel: 'High Summer',
    headline: 'Sweet corn stands, golden sunsets, or fireworks over the lake?',
    suggestion: 'Share what summer feels like in your Iowa town.',
  },
  8: {
    seasonLabel: 'Late Summer',
    headline: 'Fairground lights, sunflower fields, or creekside bridges?',
    suggestion: 'Drop a warm August snapshot into the 99-county scrapbook.',
  },
  9: {
    seasonLabel: 'Early Fall',
    headline: 'Apple orchards, Friday lights, or turning maple trees?',
    suggestion: 'Show off early autumn colors in your county.',
  },
  10: {
    seasonLabel: 'Harvest & Foliage',
    headline: 'Amber river bluffs, pumpkin patches, or harvest sunsets?',
    suggestion: 'October in Iowa makes unforgettable postcards!',
  },
  11: {
    seasonLabel: 'Late Autumn',
    headline: 'Covered bridges, misty mornings, or cozy town squares?',
    suggestion: 'Share a quiet November scene from your hometown.',
  },
  12: {
    seasonLabel: 'Holiday & Winter',
    headline: 'Main Street lights, snowy silos, or evergreen trails?',
    suggestion: 'Send a cozy December postcard to your Iowa neighbors.',
  },
};

export function rotatingSeasonalPrompt(nowMs = Date.now()): SeasonalPrompt {
  const { month } = chicagoMonthAndYear(nowMs);
  return MONTHLY_PROMPTS[month] ?? MONTHLY_PROMPTS[7];
}

/* ---------- Rate-limited dismissible contextual prompts ---------- */

interface PromptState {
  dismissedAt: Record<string, number>;
  visitedCounties: string[];
}

const DEFAULT_COOLDOWN_MS: Record<CommunityPromptMoment, number> = {
  county_first_visit: 1000 * 60 * 60 * 24 * 7, // 7 days per county
  low_coverage_county: 1000 * 60 * 60 * 24 * 3, // 3 days per county
  county_complete: 1000 * 60 * 60 * 24 * 14, // 14 days per county
  neighbor_postcard_view: 1000 * 60 * 60 * 24 * 5, // 5 days globally
  weekly_puzzle_complete: 1000 * 60 * 60 * 24 * 6, // once per weekly cycle
  home_county_nudge: 1000 * 60 * 60 * 24 * 7, // 7 days
};

function readPromptState(): PromptState {
  try {
    const raw = JSON.parse(localStorage.getItem(COMMUNITY_PROMPTS_STORAGE_KEY) ?? 'null');
    if (!raw || typeof raw !== 'object') return { dismissedAt: {}, visitedCounties: [] };
    const dismissedAt: Record<string, number> = {};
    if (raw.dismissedAt && typeof raw.dismissedAt === 'object') {
      for (const [k, v] of Object.entries(raw.dismissedAt)) {
        if (typeof v === 'number' && Number.isFinite(v)) dismissedAt[k] = v;
      }
    }
    const visitedCounties = Array.isArray(raw.visitedCounties)
      ? raw.visitedCounties.filter((c: unknown): c is string => typeof c === 'string')
      : [];
    return { dismissedAt, visitedCounties };
  } catch {
    return { dismissedAt: {}, visitedCounties: [] };
  }
}

function writePromptState(state: PromptState): void {
  try {
    localStorage.setItem(
      COMMUNITY_PROMPTS_STORAGE_KEY,
      JSON.stringify({
        dismissedAt: state.dismissedAt,
        visitedCounties: Array.from(new Set(state.visitedCounties)).slice(-120),
      }),
    );
  } catch {
    // Ignore storage errors.
  }
}

function promptKey(moment: CommunityPromptMoment, scope = 'global'): string {
  return `${moment}:${scope.trim().toLowerCase()}`;
}

/** Returns true if this contextual submission prompt is eligible to display right now. */
export function canShowCommunityPrompt(
  moment: CommunityPromptMoment,
  scope = 'global',
  nowMs = Date.now(),
): boolean {
  const state = readPromptState();
  const key = promptKey(moment, scope);
  const last = state.dismissedAt[key];
  if (typeof last !== 'number') return true;
  return nowMs - last >= DEFAULT_COOLDOWN_MS[moment];
}

/** Records a dismissal or completion so the prompt stays quiet for its cooldown window. */
export function dismissCommunityPrompt(
  moment: CommunityPromptMoment,
  scope = 'global',
  nowMs = Date.now(),
): void {
  const state = readPromptState();
  state.dismissedAt[promptKey(moment, scope)] = nowMs;
  writePromptState(state);
}

/** Marks a county as visited and returns true if this was the player's first visit to that county. */
export function markCountyVisited(countyKey: string): boolean {
  const clean = countyKey.trim().toLowerCase();
  if (!clean) return false;
  const state = readPromptState();
  if (state.visitedCounties.includes(clean)) return false;
  state.visitedCounties.push(clean);
  writePromptState(state);
  return true;
}

export function hasVisitedCounty(countyKey: string): boolean {
  const clean = countyKey.trim().toLowerCase();
  if (!clean) return false;
  return readPromptState().visitedCounties.includes(clean);
}
