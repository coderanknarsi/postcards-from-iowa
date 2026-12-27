/*
 * Neighbor Gallery ("Neighbor Snapshots"): admin-approved hometown Iowa photos shared by players.
 *
 * Unlike Featured Daily Puzzles (src/featured.ts), Neighbor Snapshots are real photographs—not quantized
 * pixel-grid levels—surfaced in two warm moments:
 * 1. A tilted Polaroid pin on the Home screen (`showOnHome`).
 * 2. A quick "Roadside Snapshot" postcard card every ~3 campaign clears (`showBetweenLevels`), prioritizing
 *    photos from the Iowa county the player is currently touring.
 *
 * Source: Supabase (`community_photos` table + public `featured` bucket) when configured. Dev builds also
 * read this device's IndexedDB `GALLERY_STORE` so the whole flow can be tested offline in the Admin Dev
 * Sandbox. Release builds without Supabase return `[]` (never serving fictional neighbor photos).
 */
import { STORAGE_PREFIX } from './brand';
import { getBorderingCounties } from './countyRegions';
import type { FeaturedPuzzle } from './featured';
import { formatCommunityPostcardCredit, sanitizePostcardCounty } from './postcardAttribution';
import { GALLERY_STORE, withStore } from './submissions';
import { getSupabase, supabaseConfigured, withTimeout } from './supabase';

export interface CommunityPhoto {
  id: string;
  submissionId?: string;
  title: string;
  town: string;
  county: string;
  story: string;
  /** Sanitized public credit, e.g. 'Jane from Winterset'. */
  credit: string;
  /** Public https URL (or JPEG data URL in local dev IndexedDB). */
  photo: string;
  width: number;
  height: number;
  showOnHome: boolean;
  showBetweenLevels: boolean;
  publishedAt: string;
  /** Number of neighbor thanks hearts received on this postcard. */
  thanksCount?: number;
  /** Optional month/season when the photo was taken, e.g. 'Fall 2026'. */
  capturedSeason?: string;
  /** Opaque public author identifier for 'More postcards by [Name]' (never raw user_id/email). */
  authorKey?: string;
  /** YYYY-MM-DD if this postcard was also spotlighted as a Weekly Neighbor Puzzle. */
  featuredDay?: string;
}

interface CommunityRow {
  id: string;
  submission_id: string | null;
  title: string;
  town: string;
  county: string;
  story: string;
  credit: string;
  photo_path: string;
  width: number;
  height: number;
  show_on_home: boolean;
  show_between_levels: boolean;
  active: boolean;
  published_at: string;
  thanks_count?: number | null;
  captured_season?: string | null;
  author_key?: string | null;
}

interface CommunitySource {
  list(): Promise<CommunityPhoto[]>;
}

export function normalizeCommunityCountyKey(county: string | null | undefined): string {
  return (county ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+county$/i, '')
    .trim();
}

export function formatCommunityCountyLabel(county: string): string {
  return sanitizePostcardCounty(county, 'Iowa');
}

/**
 * Strips accidental raw image filenames, extensions, or pixel dimensions (e.g. `IMG_4021.JPG`,
 * `2048x1583`) and falls back to a warm `"Greetings from <Town/County>"` postcard heading.
 */
export function formatCommunityPhotoTitle(title: string, town: string, county: string): string {
  let cleaned = (title ?? '')
    .trim()
    .replace(/\.(?:jpe?g|png|webp|gif|heic|heif|avif|bmp|tiff?)$/i, '')
    .replace(/\s*\b\d{3,5}\s*[x×]\s*\d{3,5}\b/gi, '')
    .replace(/\s*\(\d+\)\s*$/, '')
    .trim();

  if (/^(?:img|dsc|pxl|dcim|mvimg|screenshot|screen\s*shot|photo|image|untitled|whatsapp|fb_img|signal)[\s_-]*\d*$/i.test(cleaned) || /^\d[\d\s_-]*$/.test(cleaned)) {
    cleaned = '';
  }

  if (cleaned) return cleaned;
  const place = (town ?? '').trim() || formatCommunityCountyLabel(county);
  return `Greetings from ${place || 'Iowa'}`;
}

class LocalCommunitySource implements CommunitySource {
  async list(): Promise<CommunityPhoto[]> {
    try {
      const all = await withStore<(CommunityPhoto & { active?: boolean })[]>(
        GALLERY_STORE,
        'readonly',
        (store) => store.getAll(),
      );
      return all
        .filter((item) => item.active !== false && Boolean(item.photo))
        .map((item) => {
          const county = formatCommunityCountyLabel(item.county);
          const formattedCredit = formatCommunityPostcardCredit(item.credit);
          return {
            ...item,
            county,
            credit: formattedCredit.label,
            title: formatCommunityPhotoTitle(item.title, item.town, county),
          };
        })
        .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
    } catch {
      return [];
    }
  }
}

class SupabaseCommunitySource implements CommunitySource {
  private async toPhoto(row: CommunityRow): Promise<CommunityPhoto> {
    const supabase = await getSupabase();
    const county = formatCommunityCountyLabel(row.county);
    const formattedCredit = formatCommunityPostcardCredit(row.credit);
    return {
      id: row.id,
      submissionId: row.submission_id ?? undefined,
      title: formatCommunityPhotoTitle(row.title, row.town, county),
      town: row.town,
      county,
      story: row.story,
      credit: formattedCredit.label,
      photo: supabase.storage.from('featured').getPublicUrl(row.photo_path).data.publicUrl,
      width: row.width || 1080,
      height: row.height || 1080,
      showOnHome: row.show_on_home,
      showBetweenLevels: row.show_between_levels,
      publishedAt: row.published_at,
      thanksCount: typeof row.thanks_count === 'number' ? row.thanks_count : 0,
      capturedSeason: (row.captured_season ?? '').trim() || undefined,
      authorKey: (row.author_key ?? '').trim() || undefined,
    };
  }

  async list(): Promise<CommunityPhoto[]> {
    const supabase = await getSupabase();
    const coreColumns = [
      'id',
      'submission_id',
      'title',
      'town',
      'county',
      'story',
      'credit',
      'photo_path',
      'width',
      'height',
      'show_on_home',
      'show_between_levels',
      'active',
      'published_at',
    ];
    let remainingOptional = ['thanks_count', 'captured_season', 'author_key'];

    let rows: CommunityRow[] = [];
    for (let attempt = 0; attempt <= 4; attempt += 1) {
      const selectCols = [...coreColumns, ...remainingOptional].join(', ');
      const res = await withTimeout(
        supabase
          .from('community_photos')
          .select(selectCols)
          .eq('active', true)
          .order('published_at', { ascending: false })
          .limit(120),
      );
      if (!res.error) {
        rows = (res.data ?? []) as unknown as CommunityRow[];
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
    return Promise.all(rows.map((row) => this.toPhoto(row)));
  }
}

const isDevBuild = Boolean(import.meta.env?.DEV);

const remoteSource: CommunitySource | null = supabaseConfigured ? new SupabaseCommunitySource() : null;
const localDevSource: CommunitySource | null = isDevBuild ? new LocalCommunitySource() : null;

export const communityPhotosAvailable = remoteSource !== null || localDevSource !== null;

const CACHE_KEY = `${STORAGE_PREFIX}:community-photos-cache:v1`;

function readCache(): CommunityPhoto[] {
  try {
    const value = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function writeCache(items: CommunityPhoto[]): void {
  try {
    // Keep only HTTPS URLs in localStorage so dev data URLs never blow storage quota.
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify(items.filter((item) => !item.photo.startsWith('data:')).slice(0, 60)),
    );
  } catch {
    // Storage full or unavailable.
  }
}

function dedupeCommunityPhotos(items: CommunityPhoto[]): CommunityPhoto[] {
  const seenIds = new Set<string>();
  const seenSubmissions = new Set<string>();
  const seenUrls = new Set<string>();
  const result: CommunityPhoto[] = [];

  for (const item of items) {
    if (!item.photo) continue;
    if (seenIds.has(item.id)) continue;
    if (item.submissionId && seenSubmissions.has(item.submissionId)) continue;
    if (!item.photo.startsWith('data:') && seenUrls.has(item.photo)) continue;

    seenIds.add(item.id);
    if (item.submissionId) seenSubmissions.add(item.submissionId);
    if (!item.photo.startsWith('data:')) seenUrls.add(item.photo);
    result.push(item);
  }
  return result;
}

/** Cached Neighbor Gallery photos available synchronously before network response. */
export function cachedCommunityPhotos(): CommunityPhoto[] {
  if (!communityPhotosAvailable) return [];
  return readCache();
}

/**
 * Loads active Neighbor Gallery photos, newest first.
 * Release builds (`import.meta.env.DEV === false`) without Supabase always return `[]`.
 */
export async function loadCommunityPhotos(): Promise<CommunityPhoto[]> {
  if (!remoteSource && !localDevSource) return [];

  let remoteItems: CommunityPhoto[] = [];
  if (remoteSource) {
    try {
      remoteItems = await remoteSource.list();
      writeCache(remoteItems);
    } catch {
      remoteItems = readCache();
    }
  }

  const localItems = localDevSource ? await localDevSource.list() : [];
  return dedupeCommunityPhotos([...localItems, ...remoteItems]).sort((a, b) =>
    b.publishedAt.localeCompare(a.publishedAt),
  );
}

/**
 * Merges dedicated Neighbor Gallery photos with already-published unsponsored neighbor Daily Puzzles
 * (`day <= today`) so featured neighbor postcards automatically enrich the gallery without duplicate uploads.
 */
export function mergeCommunityWithFeatured(
  galleryPhotos: CommunityPhoto[],
  featuredPuzzles: FeaturedPuzzle[],
): CommunityPhoto[] {
  const fromFeatured: CommunityPhoto[] = featuredPuzzles
    .filter((puzzle) => !puzzle.sponsorId && !puzzle.sponsorName && Boolean(puzzle.photo))
    .map((puzzle) => ({
      id: puzzle.submissionId ? `featured-sub-${puzzle.submissionId}` : `featured-${puzzle.day}`,
      submissionId: puzzle.submissionId,
      title: puzzle.title,
      town: puzzle.town,
      county: formatCommunityCountyLabel(puzzle.county),
      story: puzzle.story,
      credit: formatCommunityPostcardCredit(puzzle.credit).label,
      photo: puzzle.photo,
      width: 1080,
      height: 1080,
      showOnHome: true,
      showBetweenLevels: true,
      publishedAt: `${puzzle.day}T12:00:00.000Z`,
      thanksCount: puzzle.thanksCount ?? 0,
      capturedSeason: puzzle.capturedSeason,
      authorKey: puzzle.authorKey,
      featuredDay: puzzle.day,
    }));

  const featuredBySub = new Map<string, string>();
  for (const puzzle of featuredPuzzles) {
    if (puzzle.submissionId && !puzzle.sponsorId && !puzzle.sponsorName) {
      featuredBySub.set(puzzle.submissionId, puzzle.day);
    }
  }
  const enrichedGallery = galleryPhotos.map((photo) =>
    photo.submissionId && featuredBySub.has(photo.submissionId) && !photo.featuredDay
      ? { ...photo, featuredDay: featuredBySub.get(photo.submissionId) }
      : photo,
  );

  return dedupeCommunityPhotos([...enrichedGallery, ...fromFeatured]);
}

export type CountyCoverageTier = 'none' | 'growing' | 'featured' | 'thriving';

/** Returns all approved community postcards belonging to the given Iowa county (normalized). */
export function photosForCounty(photos: CommunityPhoto[], county: string): CommunityPhoto[] {
  const key = normalizeCommunityCountyKey(county);
  if (!key) return [];
  return photos.filter((photo) => normalizeCommunityCountyKey(photo.county) === key);
}

/** Map of normalized county key (e.g. 'polk', 'madison') -> count of approved postcards. */
export function countyPhotoCounts(photos: CommunityPhoto[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const photo of photos) {
    const key = normalizeCommunityCountyKey(photo.county);
    if (!key || key === 'outside iowa' || key === 'iowa') continue;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

/** Number of unique Iowa counties with at least one approved neighbor postcard (0..99). */
export function representedCountyCount(photos: CommunityPhoto[]): number {
  return Math.min(99, Object.keys(countyPhotoCounts(photos)).length);
}

/** Cooperative coverage tier for the 99-county representation map. */
export function countyCoverageTier(count: number, hasFeatured: boolean): CountyCoverageTier {
  if (count <= 0) return 'none';
  if (count >= 5) return 'thriving';
  if (hasFeatured) return 'featured';
  return 'growing';
}

/** Filters community postcards by opaque public authorKey (falling back to sanitized credit match on legacy rows). */
export function photosByAuthor(
  photos: CommunityPhoto[],
  opts: { authorKey?: string; credit?: string },
): CommunityPhoto[] {
  const cleanKey = (opts.authorKey ?? '').trim();
  const cleanCredit = (opts.credit ?? '').trim().toLowerCase();
  if (!cleanKey && !cleanCredit) return [];
  return photos.filter((photo) => {
    if (cleanKey && photo.authorKey) return photo.authorKey === cleanKey;
    return Boolean(cleanCredit && photo.credit.trim().toLowerCase() === cleanCredit);
  });
}

/**
 * Orders candidate photos so unseen items come first, followed by seen items in least-recently-seen order.
 */
function orderByUnseenFirst(candidates: CommunityPhoto[], seenIds: string[]): CommunityPhoto[] {
  if (candidates.length <= 1) return candidates;
  const seenOrder = new Map<string, number>();
  seenIds.forEach((id, idx) => seenOrder.set(id, idx));
  const unseen = candidates.filter((item) => !seenOrder.has(item.id));
  const seen = candidates
    .filter((item) => seenOrder.has(item.id))
    .sort((a, b) => (seenOrder.get(a.id) ?? 0) - (seenOrder.get(b.id) ?? 0));
  return [...unseen, ...seen];
}

/** Returns Home Polaroid candidates (`showOnHome`), unseen newest first. */
export function homeCommunityPhotos(allPhotos: CommunityPhoto[], seenIds: string[] = []): CommunityPhoto[] {
  return orderByUnseenFirst(
    allPhotos.filter((photo) => photo.showOnHome),
    seenIds,
  );
}

export interface RoadsideSnapshotMatch {
  photo: CommunityPhoto;
  countyMatched: boolean;
  /** Geographic scope of this match so UI frames neighboring/statewide postcards honestly. */
  matchScope: 'same_county' | 'neighboring_county' | 'statewide_discovery';
}

/**
 * Picks the best geographically relevant Between-Levels "Roadside Snapshot" for the touring county:
 * 1. Unseen photo from `touringCounty` (`same_county`)
 * 2. Unseen photo from a bordering Iowa county (`neighboring_county`)
 * 3. Least-recently-seen photo from `touringCounty` (`same_county`)
 * 4. Least-recently-seen photo from a bordering Iowa county (`neighboring_county`)
 *
 * Project 1 Attribution & Relevance Rule:
 * By default (`allowStatewideFallback = false`), NEVER automatically pushes an unrelated county's
 * community postcard between levels when neither the touring county nor a bordering county has one.
 */
export function pickRoadsideSnapshot(
  allPhotos: CommunityPhoto[],
  touringCounty: string | null | undefined,
  seenIds: string[] = [],
  opts: { allowStatewideFallback?: boolean } = {},
): RoadsideSnapshotMatch | null {
  const pool = allPhotos.filter((photo) => photo.showBetweenLevels);
  if (pool.length === 0) return null;

  const targetCountyKey = normalizeCommunityCountyKey(touringCounty);
  const seenSet = new Set(seenIds);

  if (targetCountyKey) {
    const countyPool = pool.filter((photo) => normalizeCommunityCountyKey(photo.county) === targetCountyKey);
    const unseenCounty = countyPool.find((photo) => !seenSet.has(photo.id));
    if (unseenCounty) {
      return { photo: unseenCounty, countyMatched: true, matchScope: 'same_county' };
    }

    const borderingKeys = new Set(
      getBorderingCounties(touringCounty ?? '').map((c) => normalizeCommunityCountyKey(c.label)),
    );
    const neighboringPool =
      borderingKeys.size > 0
        ? pool.filter((photo) => borderingKeys.has(normalizeCommunityCountyKey(photo.county)))
        : [];
    const unseenNeighbor = neighboringPool.find((photo) => !seenSet.has(photo.id));
    if (unseenNeighbor) {
      return { photo: unseenNeighbor, countyMatched: false, matchScope: 'neighboring_county' };
    }

    if (countyPool.length > 0) {
      const orderedCounty = orderByUnseenFirst(countyPool, seenIds);
      return { photo: orderedCounty[0], countyMatched: true, matchScope: 'same_county' };
    }

    if (neighboringPool.length > 0) {
      const orderedNeighbor = orderByUnseenFirst(neighboringPool, seenIds);
      return { photo: orderedNeighbor[0], countyMatched: false, matchScope: 'neighboring_county' };
    }

    if (!opts.allowStatewideFallback) {
      return null;
    }
  } else if (!opts.allowStatewideFallback) {
    return null;
  }

  const unseenStatewide = pool.find((photo) => !seenSet.has(photo.id));
  if (unseenStatewide) {
    return {
      photo: unseenStatewide,
      countyMatched:
        Boolean(targetCountyKey) && normalizeCommunityCountyKey(unseenStatewide.county) === targetCountyKey,
      matchScope: 'statewide_discovery',
    };
  }

  const orderedAll = orderByUnseenFirst(pool, seenIds);
  const chosen = orderedAll[0];
  return {
    photo: chosen,
    countyMatched: Boolean(targetCountyKey) && normalizeCommunityCountyKey(chosen.county) === targetCountyKey,
    matchScope: 'statewide_discovery',
  };
}
