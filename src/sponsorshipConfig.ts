/*
 * Single source of truth for Postcards from the Midwest sponsorship inventory rules,
 * half-open America/Chicago interval math (DST-safe), conflict checking, and
 * centralized placement resolution + ad-density guardrails.
 */
import type { LeaderboardPeriod } from './xp';
import { chicagoDateKey as chicagoDayKey, chicagoPeriodKey } from './xp';

export const DEFAULT_SPONSOR_STATE = 'IA';
export const DEFAULT_FEATURED_PERK_CAP_PER_COUNTY = 3;

export type CanonicalSponsorshipPlacement =
  | 'statewide_presenting_annual'
  | 'monthly_championship'
  | 'weekly_community'
  | 'county_presenting'
  | 'featured_neighbor_perk'
  | 'standard_neighbor_perk';

export type LegacySponsorshipPlacement =
  | 'prize_presenter'
  | 'fuel_stop'
  | 'county_postage'
  | 'sponsored_puzzle'
  | 'supporting'
  | 'offer';

export type SponsorshipPlacement = CanonicalSponsorshipPlacement | LegacySponsorshipPlacement;

export type CanonicalSponsorshipStatus =
  | 'draft'
  | 'pending'
  | 'reserved'
  | 'active'
  | 'paused'
  | 'completed'
  | 'expired'
  | 'cancelled';

export type LegacySponsorshipStatus = 'approved' | 'live' | 'ended';

export type SponsorshipStatus = CanonicalSponsorshipStatus | LegacySponsorshipStatus;

export type ExclusivityScope =
  | 'placement_default'
  | 'county_industry'
  | 'multi_county_industry'
  | 'statewide_industry';

export type SponsorshipPaymentStatus = 'unpaid' | 'invoiced' | 'partial' | 'paid' | 'comped' | 'refunded';

export type SponsorPlacementScope = 'state' | 'county';

export interface InventoryRule {
  placement: CanonicalSponsorshipPlacement;
  label: string;
  /** Maximum simultaneous active/reserved bookings per scope unit (null = unlimited / nonexclusive). */
  maxActive: number | null;
  scope: SponsorPlacementScope;
  defaultDurationDays: number;
  isPresenting: boolean;
  supportsMultiCounty: boolean;
  /** Optional standard multi-week presets (e.g. 1, 4, 13 weeks for Weekly Community). */
  multiWeekPresets?: readonly number[];
  description: string;
}

export const SPONSORSHIP_INVENTORY_RULES: Readonly<Record<CanonicalSponsorshipPlacement, InventoryRule>> = {
  statewide_presenting_annual: {
    placement: 'statewide_presenting_annual',
    label: 'Statewide Presenting + Annual Grand Prize',
    maxActive: 1,
    scope: 'state',
    defaultDurationDays: 365,
    isPresenting: true,
    supportsMultiCounty: false,
    description: 'Max 1 active per state (12-month default). Covers the Annual Grand Prize and statewide presenting recognition.',
  },
  monthly_championship: {
    placement: 'monthly_championship',
    label: 'Monthly Championship ($100 Prize)',
    maxActive: 1,
    scope: 'state',
    defaultDurationDays: 30,
    isPresenting: true,
    supportsMultiCounty: false,
    description: 'Max 1 active per state per calendar month (America/Chicago).',
  },
  weekly_community: {
    placement: 'weekly_community',
    label: 'Weekly Community Sponsor (Puzzle + $50 Prize)',
    maxActive: 1,
    scope: 'state',
    defaultDurationDays: 7,
    isPresenting: true,
    supportsMultiCounty: false,
    multiWeekPresets: [1, 4, 13],
    description:
      'Max 1 active per state per America/Chicago calendar week (Monday 00:00 to next Monday 00:00). Supports 1-, 4-, or 13-week bookings.',
  },
  county_presenting: {
    placement: 'county_presenting',
    label: 'County Presenting Sponsor',
    maxActive: 1,
    scope: 'county',
    defaultDurationDays: 90,
    isPresenting: true,
    supportsMultiCounty: true,
    description:
      'Max 1 active per county (90-day default, seasonal, 6-month, annual, or custom dates; supports multi-county agreements).',
  },
  featured_neighbor_perk: {
    placement: 'featured_neighbor_perk',
    label: 'Featured Neighbor Perk',
    maxActive: DEFAULT_FEATURED_PERK_CAP_PER_COUNTY,
    scope: 'county',
    defaultDurationDays: 90,
    isPresenting: false,
    supportsMultiCounty: true,
    description: 'Default cap of 3 featured perks per county (configurable).',
  },
  standard_neighbor_perk: {
    placement: 'standard_neighbor_perk',
    label: 'Standard Neighbor Perk',
    maxActive: null,
    scope: 'county',
    defaultDurationDays: 90,
    isPresenting: false,
    supportsMultiCounty: true,
    description: 'Nonexclusive local perk listing with no statewide or county cap.',
  },
};

export const EXCLUSIVITY_SCOPE_LABELS: Readonly<Record<ExclusivityScope, string>> = {
  placement_default: 'Placement + Geography + Dates (Default)',
  county_industry: 'County Industry Exclusivity',
  multi_county_industry: 'Multi-County Industry Exclusivity',
  statewide_industry: 'Statewide Industry Exclusivity',
};

export const SPONSORSHIP_STATUS_LABELS: Readonly<Record<SponsorshipStatus, string>> = {
  draft: 'Draft',
  pending: 'Pending',
  reserved: 'Reserved (Holds Slot)',
  active: 'Active (Live)',
  paused: 'Paused',
  completed: 'Completed',
  expired: 'Expired',
  cancelled: 'Cancelled',
  approved: 'Approved (Legacy)',
  live: 'Live (Legacy)',
  ended: 'Ended (Legacy)',
};

export const PAYMENT_STATUS_LABELS: Readonly<Record<SponsorshipPaymentStatus, string>> = {
  unpaid: 'Unpaid',
  invoiced: 'Invoiced',
  partial: 'Partial Payment',
  paid: 'Paid',
  comped: 'Comped / Launch',
  refunded: 'Refunded',
};

/** Surfaces where sponsor logos and branding are strictly forbidden by ad-density rules. */
export const FORBIDDEN_SPONSOR_SURFACES = [
  'active_gameplay',
  'puzzle_tile',
  'neighbor_photo_overlay',
  'exported_postcard',
] as const;

export type ForbiddenSponsorSurface = (typeof FORBIDDEN_SPONSOR_SURFACES)[number];

export const AD_DENSITY_RULES = {
  /** Maximum presenting sponsor lockups allowed simultaneously on any single player screen. */
  maxPresentingSponsorsPerScreen: 1,
  /** Zero sponsor logos during active puzzle play, on tiles, over neighbor photos, or on exported postcards. */
  forbiddenSurfaces: FORBIDDEN_SPONSOR_SURFACES,
  /** When no active sponsor matches, UI collapses cleanly and renders nothing (never placeholders). */
  collapseWhenUnsponsored: true,
  /** Sponsor network failures/timeouts must never block gameplay, progression, or postcards. */
  failOpen: true,
} as const;

export function isSponsorAllowedOnSurface(surface: string): boolean {
  return !(FORBIDDEN_SPONSOR_SURFACES as readonly string[]).includes(surface);
}

/* ---------- Normalization Helpers ---------- */

export function normalizeStateCode(state: string | null | undefined): string {
  const clean = (state ?? '').trim().toUpperCase();
  return /^[A-Z]{2}$/.test(clean) ? clean : DEFAULT_SPONSOR_STATE;
}

export function normalizeCountyName(county: string | null | undefined): string {
  if (!county) return '';
  return county.trim().toLowerCase().replace(/\s+county$/, '');
}

export function normalizeCountyList(
  counties?: ReadonlyArray<string> | null,
  legacyCounty?: string | null,
): string[] {
  const raw: string[] = [];
  if (Array.isArray(counties)) {
    for (const c of counties) {
      if (typeof c === 'string' && c.trim()) raw.push(c.trim());
    }
  }
  if (raw.length === 0 && legacyCounty && legacyCounty.trim()) {
    raw.push(legacyCounty.trim());
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const key = normalizeCountyName(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

/**
 * Maps any canonical or legacy placement (+ optional periodKind) to its inventory bucket.
 * Legacy `fuel_stop` keeps its own exclusive bucket (`'fuel_stop'`) so existing rules stay intact.
 */
export type NormalizedInventoryBucket =
  | CanonicalSponsorshipPlacement
  | 'fuel_stop'
  | 'supporting';

export function normalizeInventoryBucket(
  placement: SponsorshipPlacement,
  periodKind?: LeaderboardPeriod | null,
): NormalizedInventoryBucket {
  switch (placement) {
    case 'statewide_presenting_annual':
    case 'monthly_championship':
    case 'weekly_community':
    case 'county_presenting':
    case 'featured_neighbor_perk':
    case 'standard_neighbor_perk':
    case 'fuel_stop':
    case 'supporting':
      return placement;
    case 'prize_presenter':
      if (periodKind === 'year') return 'statewide_presenting_annual';
      if (periodKind === 'month') return 'monthly_championship';
      return 'weekly_community';
    case 'sponsored_puzzle':
      return 'weekly_community';
    case 'county_postage':
      return 'county_presenting';
    case 'offer':
      return 'standard_neighbor_perk';
  }
}

/**
 * Only `reserved`, `active`, and `paused` (unless `pauseReleasesInventory === true`) consume inventory.
 * Legacy `approved` and `live` also consume inventory for backwards compatibility.
 * `draft`, `pending`, `completed`, `expired`, `cancelled`, and legacy `ended` NEVER consume inventory.
 */
export function statusConsumesInventory(
  status: SponsorshipStatus,
  pauseReleasesInventory = false,
): boolean {
  if (status === 'reserved' || status === 'active' || status === 'approved' || status === 'live') {
    return true;
  }
  if (status === 'paused') {
    return !pauseReleasesInventory;
  }
  return false;
}

/**
 * Only publicly live/active statuses may render to players.
 * `reserved` and `paused` hold inventory but NEVER appear publicly.
 */
export function statusIsPubliclyActive(status: SponsorshipStatus): boolean {
  return status === 'active' || status === 'live' || status === 'approved';
}

/* ---------- America/Chicago DST-Safe Half-Open Interval Helpers ---------- */

const CHICAGO_PARTS_FMT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Chicago',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function chicagoParts(ms: number): { y: number; m: number; d: number; h: number; min: number; s: number } {
  const parts = CHICAGO_PARTS_FMT.formatToParts(new Date(ms));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? '0');
  return {
    y: get('year'),
    m: get('month'),
    d: get('day'),
    h: get('hour'),
    min: get('minute'),
    s: get('second'),
  };
}

/**
 * Returns the exact UTC millisecond timestamp corresponding to `YYYY-MM-DD 00:00:00` in `America/Chicago`,
 * accounting cleanly for CST (UTC-6) and CDT (UTC-5) across Spring Forward & Fall Back DST boundaries.
 */
export function chicagoMidnightUtcMs(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  // Start with a UTC guess at 06:00 UTC (midnight CST) and converge using the observed Chicago wall-clock offset.
  let guess = Date.UTC(y, m - 1, d, 6, 0, 0, 0);
  const targetWallAsUtc = Date.UTC(y, m - 1, d, 0, 0, 0, 0);
  for (let i = 0; i < 3; i += 1) {
    const p = chicagoParts(guess);
    const observedWallAsUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s, 0);
    const diff = targetWallAsUtc - observedWallAsUtc;
    if (diff === 0) break;
    guess += diff;
  }
  return guess;
}

export function chicagoMidnightUtcIso(dateKey: string): string {
  return new Date(chicagoMidnightUtcMs(dateKey)).toISOString();
}

export function addCalendarDays(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0)).toISOString().slice(0, 10);
}

/** Monday `YYYY-MM-DD` for the `America/Chicago` calendar week containing `dateKey`. */
export function chicagoMondayForDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const dow = utc.getUTCDay(); // 0 = Sun, 1 = Mon, ...
  const offset = dow === 0 ? 6 : dow - 1;
  utc.setUTCDate(utc.getUTCDate() - offset);
  return utc.toISOString().slice(0, 10);
}

export interface HalfOpenWindow {
  startsAt: string; // ISO UTC (inclusive)
  endsAt: string;   // ISO UTC (exclusive)
  startsOn: string; // YYYY-MM-DD (inclusive CT date)
  endsOn: string;   // YYYY-MM-DD (inclusive CT date for legacy columns/UI)
}

/**
 * Builds an exact `America/Chicago` half-open `[Monday 00:00 CT, next Monday 00:00 CT)` window
 * for 1, 4, 13, or any positive integer number of weeks.
 */
export function chicagoWeekBounds(anyDateOrMonday: string, weekCount = 1): HalfOpenWindow {
  const weeks = Math.max(1, Math.floor(weekCount));
  const monday = chicagoMondayForDate(anyDateOrMonday);
  const nextMonday = addCalendarDays(monday, weeks * 7);
  const lastSunday = addCalendarDays(nextMonday, -1);
  return {
    startsAt: chicagoMidnightUtcIso(monday),
    endsAt: chicagoMidnightUtcIso(nextMonday),
    startsOn: monday,
    endsOn: lastSunday,
  };
}

/** Builds an exact `America/Chicago` half-open calendar-month window `[YYYY-MM-01 00:00 CT, next 1st 00:00 CT)`. */
export function chicagoMonthBounds(yearMonth: string, monthCount = 1): HalfOpenWindow {
  const [y, m] = yearMonth.split('-').map(Number);
  const count = Math.max(1, Math.floor(monthCount));
  const startDate = new Date(Date.UTC(y, m - 1, 1, 12, 0, 0)).toISOString().slice(0, 10);
  const exclusiveEndDate = new Date(Date.UTC(y, m - 1 + count, 1, 12, 0, 0)).toISOString().slice(0, 10);
  return {
    startsAt: chicagoMidnightUtcIso(startDate),
    endsAt: chicagoMidnightUtcIso(exclusiveEndDate),
    startsOn: startDate,
    endsOn: addCalendarDays(exclusiveEndDate, -1),
  };
}

/** Builds an exact `America/Chicago` half-open calendar-year window `[Jan 1 00:00 CT, next Jan 1 00:00 CT)`. */
export function chicagoYearBounds(year: string | number): HalfOpenWindow {
  const y = typeof year === 'number' ? year : Number(String(year).slice(0, 4));
  const startDate = `${y}-01-01`;
  const exclusiveEndDate = `${y + 1}-01-01`;
  return {
    startsAt: chicagoMidnightUtcIso(startDate),
    endsAt: chicagoMidnightUtcIso(exclusiveEndDate),
    startsOn: startDate,
    endsOn: `${y}-12-31`,
  };
}

/** Converts inclusive `America/Chicago` calendar dates `[startsOn, endsOn]` into half-open `[startsAt, endsAt)`. */
export function chicagoDateRangeToHalfOpen(startsOn: string, endsOn: string): HalfOpenWindow {
  return {
    startsAt: chicagoMidnightUtcIso(startsOn),
    endsAt: chicagoMidnightUtcIso(addCalendarDays(endsOn, 1)),
    startsOn,
    endsOn,
  };
}

export interface SponsorshipScheduleLike {
  id: string;
  sponsorId?: string;
  sponsorName?: string;
  category?: string;
  industryCategory?: string | null;
  placement: SponsorshipPlacement;
  state?: string | null;
  periodKind?: LeaderboardPeriod | null;
  periodKey?: string | null;
  county?: string | null;
  counties?: ReadonlyArray<string> | null;
  startsOn: string;
  endsOn: string;
  startsAt?: string | null;
  endsAt?: string | null;
  status: SponsorshipStatus;
  exclusivityScope?: ExclusivityScope | null;
  pauseReleasesInventory?: boolean | null;
}

export function resolveHalfOpenIntervalMs(
  item: Pick<SponsorshipScheduleLike, 'startsAt' | 'endsAt' | 'startsOn' | 'endsOn'>,
): { startMs: number; endMs: number } {
  const startMs = item.startsAt ? Date.parse(item.startsAt) : chicagoMidnightUtcMs(item.startsOn);
  const endMs = item.endsAt
    ? Date.parse(item.endsAt)
    : chicagoMidnightUtcMs(addCalendarDays(item.endsOn, 1));
  return { startMs, endMs };
}

/** Half-open overlap check `[aStart, aEnd) ∩ [bStart, bEnd) ≠ ∅`. Adjacent `[A, B)` and `[B, C)` return `false`. */
export function intervalsOverlapHalfOpen(
  aStartMs: number,
  aEndMs: number,
  bStartMs: number,
  bEndMs: number,
): boolean {
  return aStartMs < bEndMs && bStartMs < aEndMs;
}

export function isFlightActiveAt(
  flight: Pick<SponsorshipScheduleLike, 'status' | 'startsAt' | 'endsAt' | 'startsOn' | 'endsOn'>,
  nowMs = Date.now(),
): boolean {
  if (!statusIsPubliclyActive(flight.status)) return false;
  const { startMs, endMs } = resolveHalfOpenIntervalMs(flight);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return false;
  return nowMs >= startMs && nowMs < endMs;
}

/* ---------- Conflict & Capacity Engine ---------- */

export type SponsorshipConflictCode =
  | 'INVALID_INTERVAL'
  | 'SLOT_OVERLAP'
  | 'COUNTY_OVERLAP'
  | 'FEATURED_PERK_CAP'
  | 'INDUSTRY_EXCLUSIVITY';

export interface SponsorshipConflict<T extends SponsorshipScheduleLike = SponsorshipScheduleLike> {
  code: SponsorshipConflictCode;
  conflictingFlight?: T;
  county?: string;
  reason: string;
}

export interface ConflictCheckOptions {
  /** Override the default cap of 3 featured neighbor perks per county. */
  featuredPerkCapPerCounty?: number;
}

function formatRangeShort(item: Pick<SponsorshipScheduleLike, 'startsOn' | 'endsOn' | 'startsAt' | 'endsAt'>): string {
  if (item.startsOn && item.endsOn) return `${item.startsOn} to ${item.endsOn}`;
  const s = item.startsAt ? item.startsAt.slice(0, 10) : '?';
  const e = item.endsAt ? item.endsAt.slice(0, 10) : '?';
  return `${s} to ${e}`;
}

function getEffectiveIndustry(item: Pick<SponsorshipScheduleLike, 'industryCategory' | 'category'>): string {
  return (item.industryCategory ?? item.category ?? '').trim().toLowerCase();
}

function getEffectiveExclusivity(item: Pick<SponsorshipScheduleLike, 'exclusivityScope'>): ExclusivityScope {
  return item.exclusivityScope ?? 'placement_default';
}

function countyKeysFor(item: Pick<SponsorshipScheduleLike, 'counties' | 'county'>): string[] {
  const list = normalizeCountyList(item.counties, item.county);
  return list.length > 0 ? list.map(normalizeCountyName) : ['__ALL__'];
}

function prettyCountyMap(item: Pick<SponsorshipScheduleLike, 'counties' | 'county'>): Map<string, string> {
  const map = new Map<string, string>();
  for (const label of normalizeCountyList(item.counties, item.county)) {
    map.set(normalizeCountyName(label), label);
  }
  if (map.size === 0) map.set('__ALL__', 'Statewide');
  return map;
}

/**
 * Checks slot exclusivity, featured-perk county caps, and explicit industry exclusivity
 * using half-open intervals `[startsAt, endsAt)` in `America/Chicago`.
 *
 * Key invariants:
 * - Only `reserved`, `active`, `paused` (unless `pauseReleasesInventory`), and legacy `approved`/`live` consume inventory.
 * - Editing an existing record excludes `other.id === candidate.id`.
 * - Adjacent intervals `[A, B)` and `[B, C)` do NOT conflict.
 * - Default exclusivity (`placement_default`) is strictly PLACEMENT + GEOGRAPHY + DATES:
 *   a statewide bank presenting sponsor does NOT block a county bank presenting sponsor
 *   unless explicit industry exclusivity is deliberately enabled.
 */
export function checkSponsorshipConflicts<T extends SponsorshipScheduleLike>(
  candidate: SponsorshipScheduleLike,
  existing: ReadonlyArray<T>,
  options: ConflictCheckOptions = {},
): SponsorshipConflict<T>[] {
  const candInterval = resolveHalfOpenIntervalMs(candidate);
  if (
    !Number.isFinite(candInterval.startMs) ||
    !Number.isFinite(candInterval.endMs) ||
    candInterval.endMs <= candInterval.startMs
  ) {
    return [
      {
        code: 'INVALID_INTERVAL',
        reason: 'End time must be strictly after start time.',
      },
    ];
  }

  if (!statusConsumesInventory(candidate.status, Boolean(candidate.pauseReleasesInventory))) {
    return [];
  }

  const candState = normalizeStateCode(candidate.state);
  const candBucket = normalizeInventoryBucket(candidate.placement, candidate.periodKind);
  const candCounties = countyKeysFor(candidate);
  const candPretty = prettyCountyMap(candidate);
  const candIndustry = getEffectiveIndustry(candidate);
  const candScope = getEffectiveExclusivity(candidate);
  const featuredCap = Math.max(
    0,
    options.featuredPerkCapPerCounty ?? DEFAULT_FEATURED_PERK_CAP_PER_COUNTY,
  );

  const conflicts: SponsorshipConflict<T>[] = [];
  const overlappingFeaturedByCounty = new Map<string, Array<{ item: T; startMs: number; endMs: number }>>();

  for (const other of existing) {
    if (other.id === candidate.id) continue;
    if (!statusConsumesInventory(other.status, Boolean(other.pauseReleasesInventory))) continue;
    if (normalizeStateCode(other.state) !== candState) continue;

    const otherInterval = resolveHalfOpenIntervalMs(other);
    const otherBucket = normalizeInventoryBucket(other.placement, other.periodKind);
    const otherName = other.sponsorName || other.sponsorId || other.id;

    // Legacy period_kind + period_key match for prize_presenter even if date fields differ slightly
    const sameLegacyPrizePeriod =
      candidate.placement === 'prize_presenter' &&
      other.placement === 'prize_presenter' &&
      Boolean(candidate.periodKind) &&
      Boolean(candidate.periodKey) &&
      candidate.periodKind === other.periodKind &&
      candidate.periodKey === other.periodKey;

    const timeOverlaps =
      sameLegacyPrizePeriod ||
      intervalsOverlapHalfOpen(
        candInterval.startMs,
        candInterval.endMs,
        otherInterval.startMs,
        otherInterval.endMs,
      );

    if (!timeOverlaps) continue;

    const otherCounties = countyKeysFor(other);

    // 1. Placement + Geography slot exclusivity checks
    if (candBucket === otherBucket) {
      if (
        candBucket === 'statewide_presenting_annual' ||
        candBucket === 'monthly_championship' ||
        candBucket === 'weekly_community' ||
        candBucket === 'fuel_stop'
      ) {
        conflicts.push({
          code: 'SLOT_OVERLAP',
          conflictingFlight: other,
          reason: `Conflict in ${candState}: ${otherName} already holds ${candBucket.replace(/_/g, ' ')} (${formatRangeShort(other)}).`,
        });
        continue;
      }

      if (candBucket === 'county_presenting') {
        const overlappingCounty = candCounties.find((c) => otherCounties.includes(c));
        if (overlappingCounty) {
          const pretty = candPretty.get(overlappingCounty) ?? overlappingCounty;
          conflicts.push({
            code: 'COUNTY_OVERLAP',
            conflictingFlight: other,
            county: pretty,
            reason: `County conflict (${pretty}, ${candState}): ${otherName} already holds County Presenting (${formatRangeShort(other)}).`,
          });
          continue;
        }
      }

      if (candBucket === 'featured_neighbor_perk') {
        for (const cKey of candCounties) {
          if (otherCounties.includes(cKey)) {
            const list = overlappingFeaturedByCounty.get(cKey) ?? [];
            list.push({ item: other, startMs: otherInterval.startMs, endMs: otherInterval.endMs });
            overlappingFeaturedByCounty.set(cKey, list);
          }
        }
      }
    }

    // 2. Explicit industry exclusivity checks (ONLY when either side explicitly requests it)
    const otherScope = getEffectiveExclusivity(other);
    const otherIndustry = getEffectiveIndustry(other);
    if (
      candIndustry &&
      otherIndustry &&
      candIndustry === otherIndustry &&
      (candScope !== 'placement_default' || otherScope !== 'placement_default')
    ) {
      const eitherStatewide = candScope === 'statewide_industry' || otherScope === 'statewide_industry';
      const candHasAll = candCounties.includes('__ALL__');
      const otherHasAll = otherCounties.includes('__ALL__');
      const sharedCounty = candCounties.find((c) => otherCounties.includes(c));
      const countyOverlap = candHasAll || otherHasAll || Boolean(sharedCounty);

      if (eitherStatewide || countyOverlap) {
        const geoLabel = eitherStatewide
          ? `${candState} (statewide)`
          : sharedCounty && sharedCounty !== '__ALL__'
            ? `${candPretty.get(sharedCounty) ?? sharedCounty}, ${candState}`
            : candState;
        conflicts.push({
          code: 'INDUSTRY_EXCLUSIVITY',
          conflictingFlight: other,
          county: sharedCounty && sharedCounty !== '__ALL__' ? (candPretty.get(sharedCounty) ?? sharedCounty) : undefined,
          reason: `Industry exclusivity conflict (${candIndustry} in ${geoLabel}): ${otherName} (${formatRangeShort(other)}) holds explicit industry exclusivity.`,
        });
      }
    }
  }

  // 3. Featured Neighbor Perk peak simultaneous capacity check per county
  if (candBucket === 'featured_neighbor_perk') {
    for (const cKey of candCounties) {
      const peers = overlappingFeaturedByCounty.get(cKey) ?? [];
      if (featuredCap === 0) {
        const pretty = candPretty.get(cKey) ?? cKey;
        conflicts.push({
          code: 'FEATURED_PERK_CAP',
          county: pretty,
          reason: `Featured Neighbor Perk capacity in ${pretty} (${candState}) is currently set to 0.`,
        });
        continue;
      }
      if (peers.length < featuredCap) continue;

      // Sweep candidate-clamped start instants to compute exact peak simultaneous overlap
      const checkPoints = new Set<number>([candInterval.startMs]);
      for (const p of peers) {
        const clamped = Math.max(candInterval.startMs, p.startMs);
        if (clamped < candInterval.endMs) checkPoints.add(clamped);
      }

      let peak = 0;
      let sampleConflict: T | undefined;
      for (const t of checkPoints) {
        const activeAtT = peers.filter((p) => p.startMs <= t && t < p.endMs);
        if (activeAtT.length > peak) {
          peak = activeAtT.length;
          sampleConflict = activeAtT[0]?.item;
        }
      }

      if (peak >= featuredCap) {
        const pretty = candPretty.get(cKey) ?? cKey;
        conflicts.push({
          code: 'FEATURED_PERK_CAP',
          conflictingFlight: sampleConflict,
          county: pretty,
          reason: `Featured Neighbor Perk cap reached in ${pretty} (${candState}): ${peak}/${featuredCap} slots already booked during ${formatRangeShort(candidate)}.`,
        });
      }
    }
  }

  return conflicts;
}

/* ---------- Centralized Placement Resolver ---------- */

export interface PlacementResolveQuery {
  placement: SponsorshipPlacement;
  state?: string | null;
  county?: string | null;
  periodKind?: LeaderboardPeriod | null;
  nowMs?: number;
  /** Optional surface name to enforce AD_DENSITY_RULES forbidden-surface guardrails. */
  surface?: string;
}

export interface SponsorBundleLike<T extends SponsorshipScheduleLike = SponsorshipScheduleLike> {
  sponsorships: ReadonlyArray<T>;
}

/**
 * Single shared placement resolver used across player screens.
 * Selects at most ONE eligible active sponsor for `(placement, state, county, nowMs)`.
 * Returns `null` cleanly when unsponsored or on forbidden gameplay/photo/export surfaces.
 */
export function resolvePlacementSponsor<T extends SponsorshipScheduleLike>(
  bundle: SponsorBundleLike<T> | null | undefined,
  query: PlacementResolveQuery,
): T | null {
  if (!bundle || !Array.isArray(bundle.sponsorships) || bundle.sponsorships.length === 0) {
    return null;
  }
  if (query.surface && !isSponsorAllowedOnSurface(query.surface)) {
    return null;
  }

  const nowMs = query.nowMs ?? Date.now();
  const targetState = normalizeStateCode(query.state);
  const targetBucket = normalizeInventoryBucket(query.placement, query.periodKind);
  const targetCountyKey = normalizeCountyName(query.county);

  const eligible = bundle.sponsorships.filter((item) => {
    if (!isFlightActiveAt(item, nowMs)) return false;
    if (normalizeStateCode(item.state) !== targetState) return false;
    return normalizeInventoryBucket(item.placement, item.periodKind) === targetBucket;
  });

  if (eligible.length === 0) return null;

  // Prize / period-specific matching (e.g. weekly_community, monthly_championship, statewide_presenting_annual)
  if (
    targetBucket === 'weekly_community' ||
    targetBucket === 'monthly_championship' ||
    targetBucket === 'statewide_presenting_annual'
  ) {
    const periodKind: LeaderboardPeriod =
      query.periodKind ??
      (targetBucket === 'statewide_presenting_annual'
        ? 'year'
        : targetBucket === 'monthly_championship'
          ? 'month'
          : 'week');
    const periodKey = chicagoPeriodKey(periodKind, nowMs);
    const exactPeriod = eligible.find(
      (s) => s.periodKind === periodKind && s.periodKey === periodKey,
    );
    if (exactPeriod) return exactPeriod;
    return eligible.find((s) => !s.periodKey || s.periodKey === periodKey) ?? eligible[0] ?? null;
  }

  // County presenting: exact county match first, then statewide fallback (never returns both!)
  if (targetBucket === 'county_presenting') {
    if (targetCountyKey) {
      const exactCounty = eligible.find((s) => {
        const keys = countyKeysFor(s);
        return !keys.includes('__ALL__') && keys.includes(targetCountyKey);
      });
      if (exactCounty) return exactCounty;
    }
    return eligible.find((s) => countyKeysFor(s).includes('__ALL__')) ?? null;
  }

  // Featured / standard perks filtered by county if supplied
  if (targetBucket === 'featured_neighbor_perk' || targetBucket === 'standard_neighbor_perk') {
    if (targetCountyKey) {
      const exact = eligible.find((s) => countyKeysFor(s).includes(targetCountyKey));
      if (exact) return exact;
    }
    return eligible[0] ?? null;
  }

  return eligible[0] ?? null;
}

export type PlayerSponsorScreen =
  | 'home'
  | 'ranks_prize_board'
  | 'weekly_puzzle_victory'
  | 'county_complete'
  | 'county_gallery'
  | 'hometown_hub'
  | 'victory_footer'
  | 'fuel_stop'
  | 'seasonal_album_header'
  | 'seasonal_album_complete'
  | ForbiddenSponsorSurface;

export interface ScreenSponsorResolution<T extends SponsorshipScheduleLike = SponsorshipScheduleLike> {
  flight: T | null;
  slot: CanonicalSponsorshipPlacement | 'fuel_stop' | null;
}

/**
 * Enforces AD_DENSITY_RULES: at most ONE presenting sponsor per screen.
 * - Never renders statewide and county presenting lockups simultaneously on the same screen.
 * - Always returns `{ flight: null, slot: null }` on forbidden surfaces (active gameplay,
 *   puzzle tiles, neighbor photo overlays, exported postcards) and during unsponsored periods.
 */
export function resolveScreenPresentingSponsor<T extends SponsorshipScheduleLike>(
  bundle: SponsorBundleLike<T> | null | undefined,
  opts: {
    screen: PlayerSponsorScreen;
    state?: string | null;
    county?: string | null;
    periodKind?: LeaderboardPeriod;
    nowMs?: number;
  },
): ScreenSponsorResolution<T> {
  if (!isSponsorAllowedOnSurface(opts.screen)) {
    return { flight: null, slot: null };
  }

  const { state, county, nowMs } = opts;

  switch (opts.screen) {
    case 'home':
    case 'victory_footer': {
      const weekly = resolvePlacementSponsor(bundle, {
        placement: 'weekly_community',
        state,
        periodKind: 'week',
        nowMs,
      });
      if (weekly) return { flight: weekly, slot: 'weekly_community' };
      const monthly = resolvePlacementSponsor(bundle, {
        placement: 'monthly_championship',
        state,
        periodKind: 'month',
        nowMs,
      });
      if (monthly) return { flight: monthly, slot: 'monthly_championship' };
      const annual = resolvePlacementSponsor(bundle, {
        placement: 'statewide_presenting_annual',
        state,
        periodKind: 'year',
        nowMs,
      });
      return annual ? { flight: annual, slot: 'statewide_presenting_annual' } : { flight: null, slot: null };
    }

    case 'ranks_prize_board': {
      const pk = opts.periodKind ?? 'week';
      const placement: CanonicalSponsorshipPlacement =
        pk === 'year'
          ? 'statewide_presenting_annual'
          : pk === 'month'
            ? 'monthly_championship'
            : 'weekly_community';
      const match = resolvePlacementSponsor(bundle, { placement, state, periodKind: pk, nowMs });
      return match ? { flight: match, slot: placement } : { flight: null, slot: null };
    }

    case 'weekly_puzzle_victory': {
      const weekly = resolvePlacementSponsor(bundle, {
        placement: 'weekly_community',
        state,
        periodKind: 'week',
        nowMs,
      });
      return weekly ? { flight: weekly, slot: 'weekly_community' } : { flight: null, slot: null };
    }

    case 'county_complete':
    case 'county_gallery':
    case 'hometown_hub': {
      const countyFlight = resolvePlacementSponsor(bundle, {
        placement: 'county_presenting',
        state,
        county,
        nowMs,
      });
      return countyFlight ? { flight: countyFlight, slot: 'county_presenting' } : { flight: null, slot: null };
    }

    case 'fuel_stop': {
      const fuel = resolvePlacementSponsor(bundle, { placement: 'fuel_stop', state, nowMs });
      return fuel ? { flight: fuel, slot: 'fuel_stop' } : { flight: null, slot: null };
    }

    case 'seasonal_album_header':
    case 'seasonal_album_complete': {
      const statewide = resolvePlacementSponsor(bundle, {
        placement: 'statewide_presenting_annual',
        state,
        periodKind: 'year',
        nowMs,
      });
      if (statewide) return { flight: statewide, slot: 'statewide_presenting_annual' };
      const monthly = resolvePlacementSponsor(bundle, {
        placement: 'monthly_championship',
        state,
        periodKind: 'month',
        nowMs,
      });
      return monthly ? { flight: monthly, slot: 'monthly_championship' } : { flight: null, slot: null };
    }

    default:
      return { flight: null, slot: null };
  }
}

/**
 * Helper to determine if a county/weekly screen is currently sponsored using the same CT clock.
 */
export function chicagoTodayKey(nowMs = Date.now()): string {
  return chicagoDayKey(nowMs);
}
