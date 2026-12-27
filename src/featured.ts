/*
 * Featured Daily Puzzles: player photos chosen in the Level Studio and scheduled for a date.
 *
 * On a scheduled day the Daily Puzzle is that photo; on other days it falls back to the picture puzzles in
 * levels.ts (dailyChallengeLevel). Every featured photo also lives on in the Neighbors' Postcards album.
 *
 * Source: Supabase (`featured_puzzles` table + public `featured` bucket) when configured. Dev builds without
 * Supabase use this device's IndexedDB instead, so the whole flow can be tested offline. Release builds
 * without Supabase simply have no featured puzzles.
 */
import type { Level } from './game';
import { dailyChallengeLevel, type ArtFile } from './levels';
import { makePhotoLevel, type StudioSettings } from './photoToLevel';
import {
  formatCommunityPostcardCredit,
  isIncompletePlaceholderSpotlight,
  isPlaceholderCounty,
  sanitizePostcardCounty,
  sanitizePostcardText,
  sanitizePostcardTitle,
} from './postcardAttribution';
import { STORAGE_PREFIX } from './brand';
import { FEATURED_STORE, withStore } from './submissions';
import { getSupabase, supabaseConfigured, withTimeout } from './supabase';

export interface FeaturedPuzzle {
  /** YYYY-MM-DD (local Iowa date the puzzle is played). */
  day: string;
  title: string;
  town: string;
  county: string;
  story: string;
  /** Public credit, e.g. 'Jane from Winterset'. */
  credit: string;
  art: ArtFile;
  settings: StudioSettings;
  /** Tray seed verified by the solver and a real-engine replay in the Level Studio. */
  seed: number;
  /** Photo URL (public https URL, or a data URL in the local store). */
  photo: string;
  submissionId?: string;
  /** Number of neighbor thanks hearts received on this postcard. */
  thanksCount?: number;
  /** Optional month/season when the photo was taken, e.g. 'Fall 2026'. */
  capturedSeason?: string;
  /** Opaque public author key for 'More postcards by [Name]' (never raw user_id or email). */
  authorKey?: string;
  /** Optional sponsor attribution when scheduled as a Sponsored Weekly Puzzle. */
  sponsorId?: string;
  sponsorshipId?: string;
  sponsorName?: string;
  sponsorTagline?: string;
  sponsorUrl?: string;
  sponsorLogoUrl?: string;
}

export interface ScheduleInput extends Omit<FeaturedPuzzle, 'photo'> {
  /** JPEG data URL of the full postcard photo. */
  photoData: string;
}

interface FeaturedSource {
  /** Published puzzles on or before `today`, newest first. */
  list(today: string): Promise<FeaturedPuzzle[]>;
}

/* ---------- public credit ---------- */

/** "Jane Q. Iowan" + "Winterset" -> "Jane from Winterset". Only first names are shown publicly. */
export function publicCredit(name: string, town: string): string {
  const first = name.trim().split(/\s+/)[0] ?? '';
  const place = town.trim();
  if (first && place) return `${first} from ${place}`;
  return first || (place ? `A neighbor from ${place}` : 'An Iowa neighbor');
}

/* ---------- local (dev/offline) source ---------- */

/** Sanitizes all public-facing text fields on a FeaturedPuzzle so placeholders never leak. */
export function sanitizeFeaturedPuzzle(item: FeaturedPuzzle): FeaturedPuzzle {
  const cleanCounty = sanitizePostcardCounty(item.county, 'Iowa');
  const cleanTown = isPlaceholderCounty(item.town) ? 'Iowa' : item.town.trim();
  return {
    ...item,
    title: sanitizePostcardTitle(item.title, cleanTown, cleanCounty),
    town: cleanTown,
    county: cleanCounty,
    story: sanitizePostcardText(item.story, cleanCounty),
    credit: formatCommunityPostcardCredit(item.credit).label,
  };
}

class LocalFeaturedSource implements FeaturedSource {
  async list(today: string) {
    const all = await withStore<(FeaturedPuzzle & { photoData?: string })[]>(FEATURED_STORE, 'readonly', (store) => store.getAll());
    return all
      .filter((item) => item.day <= today)
      .sort((a, b) => b.day.localeCompare(a.day));
  }
}

/* ---------- Supabase source ---------- */

interface FeaturedRow {
  day: string;
  title: string;
  town: string;
  county: string;
  story: string;
  credit: string;
  art: ArtFile;
  settings: StudioSettings;
  seed: number;
  photo_path: string;
  submission_id: string | null;
  thanks_count?: number | null;
  captured_season?: string | null;
  author_key?: string | null;
  sponsor_id?: string | null;
  sponsorship_id?: string | null;
  sponsor_name?: string | null;
  sponsor_tagline?: string | null;
  sponsor_url?: string | null;
  sponsor_logo_url?: string | null;
}

class SupabaseFeaturedSource implements FeaturedSource {
  private async toPuzzle(row: FeaturedRow): Promise<FeaturedPuzzle> {
    const supabase = await getSupabase();
    return {
      day: row.day,
      title: row.title,
      town: row.town,
      county: row.county,
      story: row.story,
      credit: row.credit,
      art: row.art,
      settings: row.settings,
      seed: row.seed,
      photo: supabase.storage.from('featured').getPublicUrl(row.photo_path).data.publicUrl,
      submissionId: row.submission_id ?? undefined,
      thanksCount: typeof row.thanks_count === 'number' ? row.thanks_count : 0,
      capturedSeason: (row.captured_season ?? '').trim() || undefined,
      authorKey: (row.author_key ?? '').trim() || undefined,
      sponsorId: row.sponsor_id ?? undefined,
      sponsorshipId: row.sponsorship_id ?? undefined,
      sponsorName: row.sponsor_name ?? undefined,
      sponsorTagline: row.sponsor_tagline ?? undefined,
      sponsorUrl: row.sponsor_url ?? undefined,
      sponsorLogoUrl: row.sponsor_logo_url ?? undefined,
    };
  }

  async list(today: string) {
    const supabase = await getSupabase();
    const coreColumns = ['day', 'title', 'town', 'county', 'story', 'credit', 'art', 'settings', 'seed', 'photo_path', 'submission_id'];
    let remainingOptional = [
      'thanks_count',
      'captured_season',
      'author_key',
      'sponsor_id',
      'sponsorship_id',
      'sponsor_name',
      'sponsor_tagline',
      'sponsor_url',
      'sponsor_logo_url',
    ];
    let rows: FeaturedRow[] = [];
    for (let attempt = 0; attempt <= 10; attempt += 1) {
      const selectCols = [...coreColumns, ...remainingOptional].join(', ');
      const res = await withTimeout(
        supabase
          .from('featured_puzzles')
          .select(selectCols)
          .lte('day', today)
          .order('day', { ascending: false })
          .limit(120),
      );
      if (!res.error) {
        rows = (res.data ?? []) as unknown as FeaturedRow[];
        break;
      }
      const msg = res.error.message ?? '';
      const isColErr = /column|schema cache/i.test(msg) || res.error.code === '42703' || res.error.code === 'PGRST204';
      if (!isColErr || remainingOptional.length === 0) {
        throw new Error(msg);
      }
      const namedMissing = remainingOptional.filter((col) => new RegExp(`\\b${col}\\b`, 'i').test(msg));
      if (namedMissing.length > 0) {
        remainingOptional = remainingOptional.filter((col) => !namedMissing.includes(col));
      } else if (remainingOptional.includes('captured_season') || remainingOptional.includes('author_key')) {
        remainingOptional = remainingOptional.filter((col) => col !== 'captured_season' && col !== 'author_key');
      } else {
        remainingOptional = remainingOptional.slice(0, -1);
      }
    }
    return Promise.all(rows.map((row) => this.toPuzzle(row)));
  }
}

/* ---------- source selection + offline cache ---------- */

const source: FeaturedSource | null = supabaseConfigured
  ? new SupabaseFeaturedSource()
  : import.meta.env.DEV
    ? new LocalFeaturedSource()
    : null;

export const featuredAvailable = source !== null;

const CACHE_KEY = `${STORAGE_PREFIX}:featured-cache:v1`;

function readCache(): FeaturedPuzzle[] {
  try {
    const value = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function writeCache(items: FeaturedPuzzle[]) {
  try {
    // Data URLs (local dev source) are too big for localStorage; keep only https photos.
    localStorage.setItem(CACHE_KEY, JSON.stringify(items.filter((item) => !item.photo.startsWith('data:')).slice(0, 60)));
  } catch {
    // Storage full: the album just won't work offline.
  }
}

/** Cached puzzles available immediately (offline-friendly), before the network answers. */
export function cachedFeatured(today: string): FeaturedPuzzle[] {
  return readCache()
    .filter((item) => item.day <= today && !isIncompletePlaceholderSpotlight(item))
    .map((item) => sanitizeFeaturedPuzzle(item));
}

/** Published featured puzzles on or before `today`, newest first. Falls back to the cache when offline. */
export async function loadFeatured(today: string): Promise<FeaturedPuzzle[]> {
  if (!source) return [];
  try {
    const rawItems = await source.list(today);
    const items = rawItems.filter((item) => !isIncompletePlaceholderSpotlight(item)).map(sanitizeFeaturedPuzzle);
    writeCache(items);
    return items;
  } catch {
    return cachedFeatured(today);
  }
}

/** Monday YYYY-MM-DD of the Monday–Sunday week containing `dateKey` (YYYY-MM-DD). */
export function weekKeyForDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  const dowSunday0 = utc.getUTCDay();
  const mondayOffset = dowSunday0 === 0 ? 6 : dowSunday0 - 1;
  utc.setUTCDate(utc.getUTCDate() - mondayOffset);
  return utc.toISOString().slice(0, 10);
}

/** Sunday YYYY-MM-DD (end of the Monday–Sunday week) for a Monday `weekKey`. */
export function weekEndForKey(weekStart: string): string {
  const [y, m, d] = weekKeyForDate(weekStart).split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + 6));
  return utc.toISOString().slice(0, 10);
}

/** Previous week's Monday YYYY-MM-DD (-7 days). */
export function previousWeekKey(weekStart: string): string {
  const [y, m, d] = weekKeyForDate(weekStart).split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d - 7));
  return utc.toISOString().slice(0, 10);
}

/** Friendly range like "Week of Dec 7 – Dec 13" or "Dec 7 – Dec 13". */
export function formatWeekRange(dateKey: string, opts: { withPrefix?: boolean } = {}): string {
  const start = weekKeyForDate(dateKey);
  const end = weekEndForKey(start);
  const [sy, sm, sd] = start.split('-').map(Number);
  const [ey, em, ed] = end.split('-').map(Number);
  const startLabel = new Date(sy, sm - 1, sd).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const endLabel = new Date(ey, em - 1, ed).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const range = `${startLabel} – ${endLabel}`;
  return opts.withPrefix === false ? range : `Week of ${range}`;
}

/** Next Monday on or after the week of `from` (YYYY-MM-DD) that has no scheduled puzzle in that Monday–Sunday week. */
export function nextOpenWeek(from: string, takenDays: string[]): string {
  const takenWeeks = new Set(takenDays.map((d) => weekKeyForDate(d)));
  const start = weekKeyForDate(from);
  const [y, m, d] = start.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  for (let guard = 0; guard < 260; guard += 1) {
    const key = date.toISOString().slice(0, 10);
    if (!takenWeeks.has(key)) return key;
    date.setUTCDate(date.getUTCDate() + 7);
  }
  return start;
}

/** Lists `count` upcoming Monday week keys starting from the week of `from`. */
export function upcomingWeekKeys(from: string, count = 16): string[] {
  const start = weekKeyForDate(from);
  const [y, m, d] = start.split('-').map(Number);
  const out: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const date = new Date(Date.UTC(y, m - 1, d + i * 7));
    out.push(date.toISOString().slice(0, 10));
  }
  return out;
}

/** Finds the featured puzzle scheduled for the Monday–Sunday week of `weekKey` (prefers exact Monday match). */
export function featuredForWeek(items: FeaturedPuzzle[], weekKey: string): FeaturedPuzzle | null {
  const start = weekKeyForDate(weekKey);
  const end = weekEndForKey(start);
  const exact = items.find((item) => item.day === start);
  if (exact) return exact;
  return items.find((item) => item.day >= start && item.day <= end) ?? null;
}

/** Past admin-featured neighbor spotlights strictly before the active week, newest first & deduplicated. */
export function pastFeaturedNeighbors(items: FeaturedPuzzle[], activeWeekKey: string): FeaturedPuzzle[] {
  const activeStart = weekKeyForDate(activeWeekKey);
  const sorted = items
    .filter(
      (item) =>
        !item.sponsorId &&
        !item.sponsorName &&
        Boolean(item.photo) &&
        weekKeyForDate(item.day) < activeStart &&
        !isIncompletePlaceholderSpotlight(item),
    )
    .sort((a, b) => b.day.localeCompare(a.day));
  const seenKeys = new Set<string>();
  const deduped: FeaturedPuzzle[] = [];
  for (const item of sorted) {
    const subKey = item.submissionId ? `sub:${item.submissionId}` : null;
    const weekKey = item.day ? `week:${weekKeyForDate(item.day)}` : null;
    const photoNorm = item.photo.trim().toLowerCase();
    const photoKey = photoNorm ? `photo:${photoNorm}` : null;
    if (
      (subKey && seenKeys.has(subKey)) ||
      (weekKey && seenKeys.has(weekKey)) ||
      (photoKey && seenKeys.has(photoKey))
    ) {
      continue;
    }
    if (subKey) seenKeys.add(subKey);
    if (weekKey) seenKeys.add(weekKey);
    if (photoKey) seenKeys.add(photoKey);
    deduped.push(sanitizeFeaturedPuzzle(item));
  }
  return deduped;
}

/** Next Sunday on or after `from` (YYYY-MM-DD) that has no puzzle yet. */
export function nextOpenSunday(from: string, taken: string[]): string {
  const [y, m, d] = from.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCDate(date.getUTCDate() + ((7 - date.getUTCDay()) % 7));
  for (let guard = 0; guard < 520; guard += 1) {
    const key = date.toISOString().slice(0, 10);
    if (!taken.includes(key)) return key;
    date.setUTCDate(date.getUTCDate() + 7);
  }
  return from;
}

export const featuredKey = (day: string) => `featured-${day}`;

/** The playable level for a featured puzzle (key `featured-<day>`). */
export function featuredLevel(puzzle: FeaturedPuzzle): Level {
  const safe = sanitizeFeaturedPuzzle(puzzle);
  const level = makePhotoLevel(
    safe.art,
    { title: safe.title, town: safe.town, county: safe.county, story: safe.story, credit: safe.credit, photo: safe.photo },
    safe.settings,
    safe.seed,
  );
  return { ...level, key: featuredKey(safe.day) };
}

/**
 * Curated Iowa Classics fallback level for a week without a scheduled neighbor photo.
 * Wraps `dailyChallengeLevel(weekKey)` without altering `src/levels.ts`, giving a clean postcard reveal
 * with landmark title and county and no fake neighbor attribution.
 */
export function weeklyFallbackLevel(weekKey: string): Level {
  const base = dailyChallengeLevel(weekKey);
  return {
    ...base,
    name: base.name.replace(/^Daily Harvest:\s*/i, ''),
    county: 'Iowa Classics',
    postcard: true,
  };
}

/** Friendly date like "Sun, Nov 23". */
export function formatDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}
