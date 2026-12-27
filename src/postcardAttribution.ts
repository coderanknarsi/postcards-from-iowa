/*
 * Public-facing Postcard & Community Attribution Sanitizer.
 *
 * Guarantees that placeholder/internal labels ("Unknown", "Unknown County", "Studio", "Admin")
 * never leak onto public postcards, Victory reveals, galleries, lightboxes, or exported images.
 * Strictly reserves "Featured Neighbor" and neighbor contributor badges for real community members.
 */
import type { Chapter, Level } from './game';

export const OFFICIAL_PHOTO_LABEL = 'Iowa Classics';

const PLACEHOLDER_COUNTY_RE = /^(?:unknown(?:\s+county)?|n\/?a|none|null|undefined|tbd|unspecified|test)$/i;

const OFFICIAL_CREDIT_RE =
  /^(?:studio|admin|staff|editorial|official|team|system|iowa\s+classics|travel\s+iowa|wikimedia(?:\s+commons)?|public\s+domain|iowa\s+dnr|postcards\s+from(?:\s+the\s+midwest|\s+iowa)?(?:\s+player)?|unknown)$/i;

const OFFICIAL_CREDIT_PREFIX_RE =
  /^(?:travel\s+iowa|wikimedia|public\s+domain|iowa\s+dnr|iowa\s+classics|postcards\s+from(?:\s+the\s+midwest|\s+iowa)?)\b/i;

function stripPhotoPrefix(value: string): string {
  return value.replace(/^photo(?:\s+by)?:\s*/i, '').trim();
}

/** True when a county field is blank or an internal placeholder like "Unknown" / "Unknown County". */
export function isPlaceholderCounty(county: string | null | undefined): boolean {
  const clean = (county ?? '').trim();
  if (!clean) return true;
  return PLACEHOLDER_COUNTY_RE.test(clean);
}

/**
 * Sanitizes a county string for public postcard display.
 * Never returns "Unknown County" or "Iowa County".
 */
export function sanitizePostcardCounty(county: string | null | undefined, fallback = 'Iowa'): string {
  const clean = (county ?? '').trim();
  if (!clean || PLACEHOLDER_COUNTY_RE.test(clean)) {
    return fallback;
  }
  if (/^iowa\s+daily$/i.test(clean)) return OFFICIAL_PHOTO_LABEL;
  if (
    /county$/i.test(clean) ||
    /^iowa$/i.test(clean) ||
    /^iowa\s+classics$/i.test(clean) ||
    /outside\s+iowa/i.test(clean) ||
    /^statewide/i.test(clean)
  ) {
    return clean;
  }
  return `${clean} County`;
}

/**
 * Replaces placeholder county/studio strings inside postcard stories/captions so
 * "Unknown County" or "Sent by Studio" never appear in player-facing copy.
 */
export function sanitizePostcardText(text: string | null | undefined, countyLabel = 'Iowa'): string {
  const raw = (text ?? '').trim();
  if (!raw) return '';
  const safePlace = isPlaceholderCounty(countyLabel) ? 'Iowa' : countyLabel.trim();
  return raw
    .replace(/\bunknown\s+county\b/gi, safePlace)
    .replace(/\bsent\s+by\s+studio\b/gi, OFFICIAL_PHOTO_LABEL)
    .replace(/\bphoto(?:\s+by)?:\s*studio\b/gi, OFFICIAL_PHOTO_LABEL);
}

/**
 * Normalizes generic placeholder spotlight titles (e.g. "Iowa photo") when county/town are known,
 * or detects incomplete placeholder rows that shouldn't be promoted as Past Weekly Spotlights.
 */
export function sanitizePostcardTitle(
  title: string | null | undefined,
  town?: string | null,
  county?: string | null,
): string {
  const raw = (title ?? '').trim();
  const cleanTown = (town ?? '').trim();
  const safeCounty = sanitizePostcardCounty(county, 'Iowa');
  if (!raw || /^(?:iowa\s+photo|untitled|test(?:\s+photo)?)$/i.test(raw)) {
    if (cleanTown && !PLACEHOLDER_COUNTY_RE.test(cleanTown) && !/^iowa$/i.test(cleanTown)) {
      return `${cleanTown} Postcard`;
    }
    if (safeCounty !== 'Iowa') {
      return `${safeCounty} Postcard`;
    }
    return 'Iowa Neighbor Postcard';
  }
  return raw.replace(/\bunknown\s+county\b/gi, safeCounty);
}

/**
 * True when a featured row is an incomplete placeholder/test artifact (e.g. "Iowa photo" +
 * "Unknown County" + no real contributor credit) and should be omitted from Past Weekly Spotlights.
 */
export function isIncompletePlaceholderSpotlight(item: {
  title?: string | null;
  county?: string | null;
  credit?: string | null;
  story?: string | null;
}): boolean {
  const rawTitle = (item.title ?? '').trim();
  const hasPlaceholderTitle = !rawTitle || /^(?:iowa\s+photo|untitled|test(?:\s+photo)?)$/i.test(rawTitle);
  const hasPlaceholderCounty =
    isPlaceholderCounty(item.county) || /\bunknown\s+county\b/i.test(item.story ?? '');
  return hasPlaceholderTitle && hasPlaceholderCounty && isOfficialCredit(item.credit);
}

/**
 * True when a credit belongs to internal studio/editorial/stock/official sources rather than a real community neighbor.
 */
export function isOfficialCredit(credit: string | null | undefined): boolean {
  const clean = stripPhotoPrefix((credit ?? '').trim());
  if (!clean) return true;
  if (OFFICIAL_CREDIT_RE.test(clean)) return true;
  if (OFFICIAL_CREDIT_PREFIX_RE.test(clean)) return true;
  return false;
}

/**
 * True ONLY for real approved community contributors (never Studio, Iowa Classics, official/stock photography, or sponsors).
 */
export function isRealCommunityContributor(opts: {
  credit?: string | null;
  isOfficial?: boolean;
  isSponsored?: boolean;
}): boolean {
  if (opts.isOfficial || opts.isSponsored) return false;
  const clean = stripPhotoPrefix((opts.credit ?? '').trim());
  if (!clean) return false;
  return !isOfficialCredit(clean);
}

/**
 * Formats an official/campaign postcard credit label.
 * Returns actual photographer credit if present (e.g. "Jane Doe / CC BY-SA 4.0"), or "Iowa Classics" otherwise.
 * Never outputs "Studio" or "Sent by Studio".
 */
export function formatOfficialPostcardCredit(rawCredit: string | null | undefined): string {
  const clean = stripPhotoPrefix((rawCredit ?? '').trim());
  if (!clean || /^(?:studio|admin|staff|editorial|official|team|system|unknown|postcards\s+from(?:\s+the\s+midwest|\s+iowa)?\s+player)$/i.test(clean)) {
    return OFFICIAL_PHOTO_LABEL;
  }
  return clean;
}

export interface FormattedCommunityCredit {
  /** "Sent by" for real community contributors; null for official/Iowa Classics labels. */
  prefix: 'Sent by' | null;
  /** Sanitized display label (never "Studio"). */
  label: string;
  /** Full readable text line, e.g. "Sent by Jane from Winterset" or "Iowa Classics". */
  fullText: string;
  /** True when the entry is official/editorial rather than a real neighbor contributor. */
  isOfficial: boolean;
}

/**
 * Formats credit attribution for community/featured postcard cards.
 * Eliminates "Sent by Studio" everywhere while preserving "Sent by [Neighbor]" for real contributors.
 */
export function formatCommunityPostcardCredit(rawCredit: string | null | undefined): FormattedCommunityCredit {
  const clean = stripPhotoPrefix((rawCredit ?? '').trim());
  if (!clean || isOfficialCredit(clean)) {
    const label =
      clean && !/^(?:studio|admin|staff|editorial|official|team|system|unknown|postcards\s+from(?:\s+the\s+midwest|\s+iowa)?(?:\s+player)?)$/i.test(clean)
        ? clean
        : OFFICIAL_PHOTO_LABEL;
    return {
      prefix: null,
      label,
      fullText: label,
      isOfficial: true,
    };
  }
  return {
    prefix: 'Sent by',
    label: clean,
    fullText: `Sent by ${clean}`,
    isOfficial: false,
  };
}

export interface MysteryClueDisplay {
  label: string;
  text: string;
  isCustomClue: boolean;
}

/**
 * Returns the Next-Level Mystery Clue for the Victory screen.
 * Uses the level's optional hand-verified `mysteryClue` when present; otherwise displays an accurate
 * county-level road-trip teaser (never hallucinating landmark trivia).
 */
export function getNextLevelMysteryClue(
  upcomingLevel: Level | null,
  currentChapter: Chapter | null,
  nextChapter: Chapter | null,
): MysteryClueDisplay | null {
  if (!upcomingLevel) {
    return {
      label: 'Chapter One Complete',
      text: 'You explored all 10 opening Iowa counties — replay any stop or share a hometown photo for future chapters!',
      isCustomClue: false,
    };
  }
  const custom = upcomingLevel.mysteryClue?.trim();
  if (custom) {
    return {
      label: 'Next Stop Clue',
      text: custom,
      isCustomClue: true,
    };
  }
  const targetCounty = sanitizePostcardCounty(
    nextChapter?.county ?? upcomingLevel.county ?? currentChapter?.county,
    'Iowa',
  );
  const enteringNewCounty = Boolean(
    currentChapter && nextChapter && nextChapter.index !== currentChapter.index,
  );
  if (enteringNewCounty && nextChapter) {
    const seatSuffix = nextChapter.seat ? ` (${nextChapter.seat})` : '';
    return {
      label: `Next County: ${targetCounty}`,
      text: `Crossing into ${targetCounty}${seatSuffix} — Stop 1 of ${nextChapter.levelIds.length} awaits next!`,
      isCustomClue: false,
    };
  }
  const totalInCounty = nextChapter?.levelIds.length ?? currentChapter?.levelIds.length ?? 10;
  if (upcomingLevel.postcard) {
    return {
      label: `Up Next in ${targetCounty}`,
      text: `A ${targetCounty} Landmark Postcard awaits on Stop ${upcomingLevel.chapterStep} of ${totalInCounty}.`,
      isCustomClue: false,
    };
  }
  return {
    label: `Up Next in ${targetCounty}`,
    text: `Stop ${upcomingLevel.chapterStep} of ${totalInCounty} on your ${targetCounty} road trip.`,
    isCustomClue: false,
  };
}
