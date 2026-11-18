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
import type { ArtFile } from './levels';
import { makePhotoLevel, type StudioSettings } from './photoToLevel';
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
  /** Optional sponsor attribution when scheduled as a Sponsored Daily Puzzle. */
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

class LocalFeaturedSource implements FeaturedSource {
  async list(today: string) {
    const all = await withStore<(FeaturedPuzzle & { photoData?: string })[]>(FEATURED_STORE, 'readonly', (store) => store.getAll());
    return all.filter((item) => item.day <= today).sort((a, b) => b.day.localeCompare(a.day));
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
    const { data, error } = await withTimeout(
      supabase.from('featured_puzzles').select('*').lte('day', today).order('day', { ascending: false }).limit(120),
    );
    if (error) throw new Error(error.message);
    return Promise.all(((data ?? []) as FeaturedRow[]).map((row) => this.toPuzzle(row)));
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
  return readCache().filter((item) => item.day <= today);
}

/** Published featured puzzles on or before `today`, newest first. Falls back to the cache when offline. */
export async function loadFeatured(today: string): Promise<FeaturedPuzzle[]> {
  if (!source) return [];
  try {
    const items = await source.list(today);
    writeCache(items);
    return items;
  } catch {
    return cachedFeatured(today);
  }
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
  const level = makePhotoLevel(
    puzzle.art,
    { title: puzzle.title, town: puzzle.town, county: puzzle.county, story: puzzle.story, credit: puzzle.credit, photo: puzzle.photo },
    puzzle.settings,
    puzzle.seed,
  );
  return { ...level, key: featuredKey(puzzle.day) };
}

/** Friendly date like "Sun, Nov 23". */
export function formatDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}
