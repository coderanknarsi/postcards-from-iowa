/*
 * Local Iowa Sponsors, "Presented by" naming-rights placements, redeemable in-store offers,
 * zero-PII daily reach/impression/tap batching, and admin proof-of-performance reports.
 *
 * Guardrails enforced here (mirrored in supabase/schema.sql):
 * 1. No sponsor brand ships publicly unless `active === true`, `brandPermissionGranted === true`,
 *    and `agreementSignedOn` is set in admin-only `sponsor_private`.
 * 2. Prohibited categories & keywords (alcohol, tobacco/vape, cannabis, gambling, firearms, adult,
 *    political, payday lending) are rejected.
 * 3. Sponsor logos must be PNG or WebP <= 128 KB (never SVG, avoiding embedded script risk).
 * 4. Exclusivity rules prevent overlapping live Fuel Stop, Prize Presenter, County Postage, or
 *    Sponsored Puzzle flights.
 * 5. Demo/offline seed data uses 100% fictional Iowa businesses — never real third-party brands.
 */
import { APP_NAME, ENABLE_SPONSORS, STORAGE_PREFIX } from './brand';
import { CHAPTERS } from './game';
import { getDeviceInstallHash } from './integrity';
import type { Progress } from './progress';
import {
  AD_DENSITY_RULES,
  checkSponsorshipConflicts,
  chicagoDateRangeToHalfOpen,
  chicagoMidnightUtcMs,
  chicagoMonthBounds,
  chicagoWeekBounds,
  chicagoYearBounds,
  DEFAULT_FEATURED_PERK_CAP_PER_COUNTY,
  DEFAULT_SPONSOR_STATE,
  EXCLUSIVITY_SCOPE_LABELS,
  FORBIDDEN_SPONSOR_SURFACES,
  intervalsOverlapHalfOpen,
  isFlightActiveAt,
  isSponsorAllowedOnSurface,
  normalizeCountyList,
  normalizeCountyName,
  normalizeInventoryBucket,
  normalizeStateCode,
  PAYMENT_STATUS_LABELS,
  resolveHalfOpenIntervalMs,
  resolvePlacementSponsor,
  resolveScreenPresentingSponsor,
  SPONSORSHIP_INVENTORY_RULES,
  SPONSORSHIP_STATUS_LABELS,
  statusConsumesInventory,
  statusIsPubliclyActive,
  type CanonicalSponsorshipPlacement,
  type CanonicalSponsorshipStatus,
  type ConflictCheckOptions,
  type ExclusivityScope,
  type ForbiddenSponsorSurface,
  type HalfOpenWindow,
  type InventoryRule,
  type LegacySponsorshipPlacement,
  type LegacySponsorshipStatus,
  type NormalizedInventoryBucket,
  type PlacementResolveQuery,
  type PlayerSponsorScreen,
  type ScreenSponsorResolution,
  type SponsorshipConflict,
  type SponsorshipConflictCode,
  type SponsorshipPaymentStatus,
  type SponsorshipPlacement,
  type SponsorshipScheduleLike,
  type SponsorshipStatus,
} from './sponsorshipConfig';
import { ensureAnonymousAuth, getSupabase, supabaseConfigured, withTimeout } from './supabase';
import { chicagoDateKey as chicagoDayKey, chicagoPeriodKey, type LeaderboardPeriod } from './xp';

export {
  AD_DENSITY_RULES,
  checkSponsorshipConflicts,
  chicagoDateRangeToHalfOpen,
  chicagoMidnightUtcMs,
  chicagoMonthBounds,
  chicagoWeekBounds,
  chicagoYearBounds,
  DEFAULT_FEATURED_PERK_CAP_PER_COUNTY,
  DEFAULT_SPONSOR_STATE,
  ENABLE_SPONSORS,
  EXCLUSIVITY_SCOPE_LABELS,
  FORBIDDEN_SPONSOR_SURFACES,
  intervalsOverlapHalfOpen,
  isFlightActiveAt,
  isSponsorAllowedOnSurface,
  normalizeCountyList,
  normalizeCountyName,
  normalizeInventoryBucket,
  normalizeStateCode,
  PAYMENT_STATUS_LABELS,
  resolveHalfOpenIntervalMs,
  resolvePlacementSponsor,
  resolveScreenPresentingSponsor,
  SPONSORSHIP_INVENTORY_RULES,
  SPONSORSHIP_STATUS_LABELS,
  statusConsumesInventory,
  statusIsPubliclyActive,
  type CanonicalSponsorshipPlacement,
  type CanonicalSponsorshipStatus,
  type ConflictCheckOptions,
  type ExclusivityScope,
  type ForbiddenSponsorSurface,
  type HalfOpenWindow,
  type InventoryRule,
  type LegacySponsorshipPlacement,
  type LegacySponsorshipStatus,
  type NormalizedInventoryBucket,
  type PlacementResolveQuery,
  type PlayerSponsorScreen,
  type ScreenSponsorResolution,
  type SponsorshipConflict,
  type SponsorshipConflictCode,
  type SponsorshipPaymentStatus,
  type SponsorshipPlacement,
  type SponsorshipScheduleLike,
  type SponsorshipStatus,
};

export type SponsorCategory =
  | 'food_dining'
  | 'fuel_convenience'
  | 'farm_creamery'
  | 'local_retail'
  | 'tourism_lodging'
  | 'community_events'
  | 'hardware_ag'
  | 'banking_credit'
  | 'insurance'
  | 'automotive'
  | 'healthcare_wellness'
  | 'professional_services'
  | 'other_local';

export const SPONSOR_CATEGORY_LABELS: Readonly<Record<SponsorCategory, string>> = {
  food_dining: 'Food, Bakery & Dining',
  fuel_convenience: 'Fuel & Country Store',
  farm_creamery: 'Farmstead & Creamery',
  local_retail: 'Main Street Shop & Mercantile',
  tourism_lodging: 'Scenic Byway & Lodging',
  community_events: 'County Fair & Community',
  hardware_ag: 'Hardware, Feed & Garden',
  banking_credit: 'Banks & Credit Unions',
  insurance: 'Insurance Agencies',
  automotive: 'Automotive Sales & Service',
  healthcare_wellness: 'Healthcare & Wellness',
  professional_services: 'Professional Services',
  other_local: 'Local Iowa Business',
};

export const BLOCKED_SPONSOR_CATEGORIES = [
  'alcohol',
  'tobacco_vape',
  'cannabis',
  'gambling',
  'firearms',
  'adult',
  'political',
  'payday_lending',
] as const;

export const BLOCKED_BRAND_TERMS =
  /\b(alcohol|beer|brewery|brewing|taproom|winery|vineyard|vodka|whiskey|bourbon|liquor|distillery|tobacco|vape|vaping|cigar|cigarette|nicotine|cannabis|marijuana|dispensary|thc|cbd|kratom|casino|sportsbook|betting|wager|jackpot|slots|poker|lottery|firearm|gunshop|ammo|ammunition|adult|strip\s*club|escort|payday\s*loan|cash\s*advance|title\s*loan|pac|for\s+congress|for\s+senate|for\s+governor|political\s+action)\b/i;

export const MAX_SPONSOR_LOGO_BYTES = 131_072; // 128 KB
export const ALLOWED_SPONSOR_LOGO_MIMES = ['image/png', 'image/webp'] as const;

export type SponsorSurface =
  | 'home_prize_card'
  | 'ranks_banner'
  | 'victory_footer'
  | 'fuel_stop'
  | 'county_postage'
  | 'county_gallery'
  | 'hometown_hub'
  | 'sponsored_puzzle'
  | 'winners_wall'
  | 'sponsors_roster'
  | 'offer_sheet';

export const SPONSOR_SURFACE_LABELS: Readonly<Record<SponsorSurface, string>> = {
  home_prize_card: 'Home Prize Card',
  ranks_banner: 'Prize Board Banner',
  victory_footer: 'Post-Level Victory Footer',
  fuel_stop: 'Sweet Corn Stand',
  county_postage: 'County Completion Postcard',
  county_gallery: 'County Gallery',
  hometown_hub: 'Hometown Hub',
  sponsored_puzzle: 'Weekly Neighbor Puzzle',
  winners_wall: 'Winners Wall',
  sponsors_roster: 'Our Iowa Sponsors Roster',
  offer_sheet: 'Neighbor Perks Sheet',
};

export function formatSponsorSurfaceLabel(surface: string): string {
  return (SPONSOR_SURFACE_LABELS as Record<string, string>)[surface] ?? surface.replace(/_/g, ' ');
}

/** Industry-standard viewability qualification threshold preserved across all placements. */
export const IMPRESSION_MIN_VISIBLE_RATIO = 0.5;
export const IMPRESSION_MIN_DWELL_MS = 1000;

export type OfferUnlockRule = 'any_play' | 'daily_complete' | 'county_complete' | 'sponsored_puzzle';

export type OfferServiceAreaMode = 'single_county' | 'multi_county' | 'statewide';

export type OfferLifecycleStatus = 'draft' | 'active' | 'paused' | 'expired' | 'archived';

/** Historical claimed Neighbor Perk record preserved even after an offer expires, pauses, or runs out of codes. */
export interface ClaimedOfferRecord {
  offerId: string;
  code: string;
  claimedAt: string;
  /** Non-null ONLY when confirmed redeemed via sponsor POS reconciliation (strictly distinct from claim). */
  redeemedAt?: string | null;
  sponsorId?: string;
  sponsorName?: string;
  sponsorUrl?: string;
  brandColor?: string;
  title?: string;
  summary?: string;
  terms?: string;
  redemptionLocations?: string;
  primaryCounty?: string | null;
  primaryTown?: string | null;
  endsOn?: string;
}

/** Admin-only confidential sponsorship contract fields (stored in public.sponsorship_contracts, never returned publicly). */
export interface SponsorshipContractInfo {
  contractValueCents: number | null;
  paymentStatus: SponsorshipPaymentStatus;
  internalNotes: string;
}

export interface SponsorPublic {
  id: string;
  name: string;
  tagline: string;
  logoUrl?: string;
  websiteUrl?: string;
  category: SponsorCategory;
  brandColor: string;
  homeTown: string;
  homeCounty: string;
  logoApprovedAt?: string | null;
  active: boolean;
}

/** Stored in admin-only `sponsor_private` — never exposed to public readers. */
export interface SponsorPrivateInfo {
  sponsorId: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  agreementSignedOn: string | null; // YYYY-MM-DD
  brandPermissionGranted: boolean;
  prizeDeliveryNote: string;
  internalNotes: string;
}

export interface SponsorAdminRecord extends SponsorPublic {
  privateInfo: SponsorPrivateInfo;
}

export interface SponsorshipCreative {
  headline?: string;
  subline?: string;
  ctaLabel?: string;
  targetUrl?: string;
  prizeTitle?: string;
  prizeDescription?: string;
  arvUsd?: number;
}

export interface SponsorshipFlight {
  id: string;
  sponsorId: string;
  sponsorName: string;
  sponsorTagline: string;
  sponsorLogoUrl?: string;
  sponsorUrl?: string;
  category: SponsorCategory;
  /** Optional industry category override for explicit industry exclusivity checks. */
  industryCategory?: SponsorCategory | string | null;
  brandColor: string;
  homeTown: string;
  homeCounty: string;
  placement: SponsorshipPlacement;
  /** Two-letter US state code (defaults to 'IA' for Iowa; ready for Midwest expansion). */
  state?: string;
  periodKind?: LeaderboardPeriod | null;
  periodKey?: string | null;
  /** Specific county name (e.g. 'Madison County') or null for statewide / adopt-all-counties. */
  county?: string | null;
  /** Multi-county targeting list (e.g. ['Clay County', 'Dickinson County']); empty means statewide or single `county`. */
  counties?: string[];
  startsOn: string; // YYYY-MM-DD (America/Chicago)
  endsOn: string;   // YYYY-MM-DD (America/Chicago)
  /** Half-open UTC ISO start timestamp (inclusive). */
  startsAt?: string | null;
  /** Half-open UTC ISO end timestamp (exclusive). */
  endsAt?: string | null;
  status: SponsorshipStatus;
  exclusivityScope?: ExclusivityScope;
  /** When true, a paused campaign releases its inventory slot; defaults to false (paused holds slot). */
  pauseReleasesInventory?: boolean;
  creative: SponsorshipCreative;
  /** Confidential admin-only contract metadata (never populated by public RPCs). */
  contract?: SponsorshipContractInfo;
}

export interface SponsorOffer {
  id: string;
  sponsorId: string;
  sponsorshipId?: string | null;
  sponsorName: string;
  sponsorTagline: string;
  sponsorLogoUrl?: string;
  sponsorUrl?: string;
  brandColor: string;
  category?: SponsorCategory;
  /** Physical business county (e.g. 'Clay County'), strictly separate from discovery service counties. */
  primaryCounty?: string | null;
  /** Physical business town (e.g. 'Spencer'). */
  primaryTown?: string | null;
  /** Two-letter state code (defaults to 'IA'). */
  state?: string;
  /** Discovery coverage scope: primary county only, explicit multi-county service area, or statewide Iowa. */
  serviceAreaMode?: OfferServiceAreaMode;
  /** Explicit Iowa counties where the business serves customers for discovery (does NOT imply featured status). */
  serviceCounties?: string[];
  /** Human-readable physical redemption locations (separate from discovery service counties). */
  redemptionLocations?: string;
  /** Counties where this offer has PAID Featured Neighbor Perk placement (explicit only). */
  featuredCounties?: string[];
  title: string;
  summary: string;
  terms: string;
  unlockRule: OfferUnlockRule;
  unlockCounty?: string | null;
  startsOn: string;
  endsOn: string;
  publishedAt?: string | null;
  status?: OfferLifecycleStatus;
  active?: boolean;
  remainingCodes: number;
  claimedCode?: string | null;
  claimedAt?: string | null;
  /** Confirmed POS redemption timestamp — strictly distinct from `claimedAt` / `claimedCode`. */
  redeemedAt?: string | null;
}

export interface LiveSponsorBundle {
  day: string;
  sponsorships: SponsorshipFlight[];
  roster: SponsorPublic[];
  offers: SponsorOffer[];
  /** Player's historical claimed codes (preserved even when the parent offer expires, pauses, or exhausts). */
  claimedOffers?: ClaimedOfferRecord[];
}

export interface SponsorEventItem {
  sponsorshipId: string;
  surface: SponsorSurface;
  kind: 'impression' | 'tap';
}

export interface SponsorSurfaceBreakdown {
  surface: SponsorSurface | string;
  impressions: number;
  taps: number;
  /** Daily anonymous device-day reach sum (NOT unique multi-day or monthly campaign reach). */
  dailyReachSum?: number;
  /** Legacy alias for dailyReachSum; kept for backwards compatibility with older RPC payloads. */
  uniquePlayers: number;
}

export interface SponsorDayBreakdown {
  day: string;
  impressions: number;
  taps: number;
  dailyReachSum?: number;
  uniquePlayers: number;
}

export interface SponsorOfferSummary {
  id: string;
  title: string;
  totalCodes: number;
  /** Player in-app single-use code claims (strictly distinct from POS redemptions). */
  claimedCount: number;
  /** Confirmed in-store redemptions returned via sponsor POS reconciliation. */
  redeemedCount: number;
}

export interface SponsorOfferConversionSummary {
  totalCodesIssued: number;
  totalOffersClaimed: number;
  totalConfirmedPosRedemptions: number;
  /** Confirmed POS Redemptions / Offers Claimed * 100, or null when 0 offers have been claimed. */
  claimToRedemptionRatePct: number | null;
}

export interface SponsorCampaignSummary {
  id: string;
  campaignName: string;
  placement: SponsorshipPlacement;
  placementLabel: string;
  state: string;
  counties: string[];
  startsOn: string;
  endsOn: string;
  status: SponsorshipStatus;
}

/** Strictly admin-only billing metrics — NEVER included in sponsor-facing CSV or printed recaps. */
export interface SponsorAdminRevenueSummary {
  contractedRevenueCents: number;
  collectedRevenueCents: number;
  outstandingRevenueCents: number;
  compedCampaignCount: number;
  campaignCount: number;
}

export interface SponsorWinnerStory {
  periodKind: LeaderboardPeriod;
  periodKey: string;
  prizeTitle: string;
  handle: string;
  homeCounty: string;
  countedXp: number;
  status: string;
}

export interface SponsorMonthlyReport {
  sponsor: SponsorPublic;
  from: string;
  to: string;
  impressions: number;
  taps: number;
  ctrPct: number;
  /** Sum of daily anonymous device-day reach counts across [from..to] (NOT unique monthly/campaign reach). */
  dailyReachSum?: number;
  /** Legacy alias of dailyReachSum from older RPC payloads — never display as unique monthly reach. */
  uniquePlayers: number;
  bySurface: SponsorSurfaceBreakdown[];
  byDay: SponsorDayBreakdown[];
  offers: SponsorOfferSummary[];
  offerTotals?: SponsorOfferConversionSummary;
  /** Active, completed, and expired campaigns belonging to this sponsor (preserves historical reporting). */
  campaigns?: SponsorCampaignSummary[];
  /** Admin-only contracted vs. collected revenue summary (stripped from all sponsor-facing exports). */
  adminRevenue?: SponsorAdminRevenueSummary;
  activeBoardPlayers: number;
  boardPopCansEarned: number;
  winners: SponsorWinnerStory[];
}

export interface SponsorMetricDefinition {
  metric: string;
  definition: string;
}

export const SPONSOR_METRIC_DEFINITIONS: ReadonlyArray<SponsorMetricDefinition> = [
  {
    metric: 'Verified Impressions',
    definition:
      'Counted only when a sponsor placement is at least 50% visible on screen for 1 continuous second or longer while the app is open and unobstructed, deduplicated once per placement per session.',
  },
  {
    metric: 'Summed Daily Reach',
    definition:
      'Sum of anonymous daily device-day reach counts across the reporting window. Because reach tokens rotate daily to protect player privacy, this figure is NOT unique multi-day or monthly campaign reach.',
  },
  {
    metric: 'Sponsor Taps & CTR',
    definition:
      'Sponsor Taps counts direct taps on your sponsor placement or link. CTR (Tap-Through Rate) = Sponsor Taps divided by Verified Impressions.',
  },
  {
    metric: 'Offers Claimed vs. Confirmed POS Redemptions',
    definition:
      'Offers Claimed counts single-use codes unlocked and claimed by players in the app. Confirmed POS Redemptions counts only codes verified redeemed in-store through sponsor POS reconciliation. Claim-to-Redemption Rate = Confirmed POS Redemptions divided by Offers Claimed.',
  },
  {
    metric: 'Player Privacy',
    definition:
      'No personal player information (names, emails, phone numbers, street addresses, or GPS coordinates) is ever collected or included in sponsor reports.',
  },
];

/** Strictly allowlisted sponsor-safe recap containing zero internal notes, billing data, player PII, or other sponsors. */
export interface SponsorSafeRecap {
  appName: string;
  sponsorName: string;
  sponsorCategory: string;
  sponsorLocation: string;
  campaignName: string;
  activeDates: {
    from: string;
    to: string;
    campaigns: Array<{
      campaignName: string;
      placementLabel: string;
      geography: string;
      startsOn: string;
      endsOn: string;
      statusLabel: string;
    }>;
  };
  qualifiedMetrics: {
    verifiedImpressions: number;
    summedDailyReach: number;
    sponsorTaps: number;
    ctrPct: number;
  };
  placementBreakdown: Array<{
    surface: string;
    placementLabel: string;
    verifiedImpressions: number;
    sponsorTaps: number;
    ctrPct: number;
    summedDailyReach: number;
  }>;
  offerResults: Array<{
    title: string;
    codesIssued: number;
    offersClaimed: number;
    confirmedPosRedemptions: number;
    claimToRedemptionRatePct: number | null;
  }>;
  offerTotals: SponsorOfferConversionSummary;
  metricDefinitions: ReadonlyArray<SponsorMetricDefinition>;
}

/* ---------- Pure Policy, Validation, Exclusivity & Frequency Rules ---------- */

export function validateSponsorInput(input: {
  name: string;
  tagline?: string;
  category: string;
  websiteUrl?: string;
  brandColor?: string;
}): { ok: boolean; reason?: string } {
  const name = input.name.trim();
  if (name.length < 2 || name.length > 80) {
    return { ok: false, reason: 'Sponsor name must be between 2 and 80 characters.' };
  }
  if ((BLOCKED_SPONSOR_CATEGORIES as readonly string[]).includes(input.category)) {
    return { ok: false, reason: `Category "${input.category}" is blocked under Google Play & contest rules.` };
  }
  if (!(input.category in SPONSOR_CATEGORY_LABELS)) {
    return { ok: false, reason: 'Choose an approved local Iowa business category.' };
  }
  const combined = `${name} ${input.tagline ?? ''}`;
  if (BLOCKED_BRAND_TERMS.test(combined)) {
    return {
      ok: false,
      reason:
        'Sponsor name or tagline references a restricted category (alcohol, tobacco/vape, cannabis, gambling, firearms, adult, political, or payday lending).',
    };
  }
  if (input.websiteUrl && input.websiteUrl.trim()) {
    const clean = input.websiteUrl.trim();
    if (!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(clean)) {
      return { ok: false, reason: 'Sponsor website must be a valid https:// URL.' };
    }
  }
  if (input.brandColor && !/^#[0-9a-fA-F]{6}$/.test(input.brandColor)) {
    return { ok: false, reason: 'Brand accent color must be a 6-digit hex color (e.g. #b85a1a).' };
  }
  return { ok: true };
}

export function validateSponsorLogoMeta(meta: { mimeType: string; sizeBytes: number }): {
  ok: boolean;
  reason?: string;
} {
  if (!(ALLOWED_SPONSOR_LOGO_MIMES as readonly string[]).includes(meta.mimeType.toLowerCase())) {
    return {
      ok: false,
      reason: 'Sponsor logos must be PNG or WebP images (SVG and other formats are blocked for security).',
    };
  }
  if (meta.sizeBytes <= 0 || meta.sizeBytes > MAX_SPONSOR_LOGO_BYTES) {
    return {
      ok: false,
      reason: `Sponsor logo must be 128 KB or smaller (got ${Math.ceil(meta.sizeBytes / 1024)} KB).`,
    };
  }
  return { ok: true };
}

export function isSponsorClearedToPublish(
  sponsor: Pick<SponsorPublic, 'active' | 'category' | 'name' | 'tagline' | 'logoUrl' | 'logoApprovedAt'>,
  privateInfo: Pick<SponsorPrivateInfo, 'agreementSignedOn' | 'brandPermissionGranted'> | null | undefined,
): boolean {
  if (!sponsor.active || !privateInfo) return false;
  if (!privateInfo.brandPermissionGranted || !privateInfo.agreementSignedOn) return false;
  if (!validateSponsorInput({ name: sponsor.name, tagline: sponsor.tagline, category: sponsor.category }).ok) {
    return false;
  }
  if (sponsor.logoUrl && !sponsor.logoApprovedAt) return false;
  return true;
}

export function dateRangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

/**
 * Checks exclusivity & capacity rules across scheduled campaigns via the centralized
 * `checkSponsorshipConflicts` engine (half-open `[startsAt, endsAt)`, per-state & per-county caps,
 * default placement-only exclusivity vs. explicit industry exclusivity).
 */
export function findSponsorshipConflicts(
  candidate: Pick<
    SponsorshipFlight,
    | 'id'
    | 'placement'
    | 'periodKind'
    | 'periodKey'
    | 'county'
    | 'counties'
    | 'state'
    | 'category'
    | 'industryCategory'
    | 'startsOn'
    | 'endsOn'
    | 'startsAt'
    | 'endsAt'
    | 'status'
    | 'exclusivityScope'
    | 'pauseReleasesInventory'
  >,
  existing: ReadonlyArray<SponsorshipFlight>,
  options?: ConflictCheckOptions,
): SponsorshipFlight[] {
  const conflicts = checkSponsorshipConflicts(candidate, existing, options);
  const seen = new Set<string>();
  const out: SponsorshipFlight[] = [];
  for (const c of conflicts) {
    if (c.conflictingFlight && !seen.has(c.conflictingFlight.id)) {
      seen.add(c.conflictingFlight.id);
      out.push(c.conflictingFlight);
    }
  }
  return out;
}

export function isFlightLiveOnDay(
  flight: Pick<SponsorshipFlight, 'status' | 'startsOn' | 'endsOn' | 'startsAt' | 'endsAt'>,
  chicagoDay: string,
): boolean {
  if (!statusIsPubliclyActive(flight.status)) return false;
  if (flight.startsAt && flight.endsAt) {
    // Check midday Chicago on `chicagoDay` against half-open [startsAt, endsAt)
    const middayMs = chicagoMidnightUtcMs(chicagoDay) + 12 * 60 * 60 * 1000;
    return isFlightActiveAt(flight, middayMs);
  }
  return chicagoDay >= flight.startsOn && chicagoDay <= flight.endsOn;
}

/** Victory footer frequency cap: first win of a session, then every 5th win after (wins 1, 6, 11, 16, ...). */
export function shouldShowVictorySponsor(sessionWinCount: number): boolean {
  if (!Number.isFinite(sessionWinCount) || sessionWinCount < 1) return false;
  const whole = Math.floor(sessionWinCount);
  return whole === 1 || (whole - 1) % 5 === 0;
}

/** Builds a safe outbound https link with UTM attribution; returns null if missing or non-https. */
export function buildSponsorLink(rawUrl: string | undefined | null, surface: SponsorSurface): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    parsed.searchParams.set('utm_source', STORAGE_PREFIX);
    parsed.searchParams.set('utm_medium', 'app');
    parsed.searchParams.set('utm_campaign', surface);
    return parsed.toString();
  } catch {
    return null;
  }
}

/* ---------- Surface Resolvers (delegating to centralized resolvePlacementSponsor) ---------- */

export function resolvePrizePresenter(
  bundle: LiveSponsorBundle | null,
  periodKind: LeaderboardPeriod = 'week',
  nowMs = Date.now(),
  state = DEFAULT_SPONSOR_STATE,
): SponsorshipFlight | null {
  const placement: CanonicalSponsorshipPlacement =
    periodKind === 'year'
      ? 'statewide_presenting_annual'
      : periodKind === 'month'
        ? 'monthly_championship'
        : 'weekly_community';
  return resolvePlacementSponsor(bundle, { placement, state, periodKind, nowMs });
}

export function resolveFuelStopSponsor(
  bundle: LiveSponsorBundle | null,
  nowMs = Date.now(),
  state = DEFAULT_SPONSOR_STATE,
): SponsorshipFlight | null {
  return resolvePlacementSponsor(bundle, { placement: 'fuel_stop', state, nowMs });
}

/**
 * Resolves a County Presenting / County Complete postcard sponsor:
 * 1. Exact county sponsor (e.g. 'Madison County') if active
 * 2. Statewide adopt-all-counties sponsor (`county === null` / empty `counties`) if active
 * 3. `null` (renders nothing)
 */
export function resolveCountyPostageSponsor(
  bundle: LiveSponsorBundle | null,
  countyName: string,
  nowMs = Date.now(),
  state = DEFAULT_SPONSOR_STATE,
): SponsorshipFlight | null {
  return resolvePlacementSponsor(bundle, {
    placement: 'county_presenting',
    state,
    county: countyName,
    nowMs,
  });
}

export function resolveSponsoredPuzzleFlight(
  bundle: LiveSponsorBundle | null,
  puzzleDay: string,
  state = DEFAULT_SPONSOR_STATE,
): SponsorshipFlight | null {
  if (!bundle) return null;
  const middayMs = chicagoMidnightUtcMs(puzzleDay) + 12 * 60 * 60 * 1000;
  return resolvePlacementSponsor(bundle, {
    placement: 'weekly_community',
    state,
    periodKind: 'week',
    nowMs: middayMs,
  });
}

/** Offer eligibility is gameplay-only — never gated on leaderboard rank or real-money purchases. */
export function isOfferUnlockedForPlayer(
  offer: Pick<SponsorOffer, 'unlockRule' | 'unlockCounty'>,
  progress: Pick<Progress, 'cleared' | 'lastDailyDate' | 'dailyStreak' | 'neighborPostcards'> & {
    completedCounties?: string[];
  },
): { unlocked: boolean; requirementText: string } {
  switch (offer.unlockRule) {
    case 'any_play':
      return {
        unlocked: progress.cleared.length >= 1 || progress.dailyStreak >= 1,
        requirementText: 'Clear any puzzle to unlock',
      };
    case 'daily_complete':
      return {
        unlocked: Boolean(progress.lastDailyDate) || progress.dailyStreak >= 1,
        requirementText: 'Complete any Weekly Puzzle to unlock',
      };
    case 'county_complete': {
      const target = offer.unlockCounty?.trim();
      const completedNames =
        progress.completedCounties ??
        CHAPTERS.filter((ch) => ch.levelIds.every((id) => progress.cleared.includes(id))).map((ch) => ch.county);
      const done = target
        ? completedNames.some((c: string) => c.toLowerCase() === target.toLowerCase())
        : completedNames.length >= 1;
      return {
        unlocked: done,
        requirementText: target ? `Complete ${target} on your road trip to unlock` : 'Complete any Iowa county to unlock',
      };
    }
    case 'sponsored_puzzle':
      return {
        unlocked: progress.neighborPostcards.length >= 1 || Boolean(progress.lastDailyDate),
        requirementText: 'Play this week’s Featured or Weekly Puzzle to unlock',
      };
  }
}

/* ---------- Session Impression Qualification, Dedupe & Event Batcher ---------- */

export interface ImpressionQualificationInput {
  sponsorshipId: string | null | undefined;
  surface: SponsorSurface | string;
  flight?: Pick<SponsorshipScheduleLike, 'status' | 'startsAt' | 'endsAt' | 'startsOn' | 'endsOn'> | null;
  previewMode?: boolean;
  occluded?: boolean;
  documentVisible?: boolean;
  elementVisible?: boolean;
  intersectionRatio?: number;
  dwellMs?: number;
  nowMs?: number;
}

export function qualifySponsorImpression(
  input: ImpressionQualificationInput,
): { ok: true } | { ok: false; reason: string } {
  if (!input.sponsorshipId || !input.sponsorshipId.trim()) {
    return { ok: false, reason: 'missing_sponsorship_id' };
  }
  if (input.previewMode) {
    return { ok: false, reason: 'preview_mode' };
  }
  if (!isSponsorAllowedOnSurface(input.surface)) {
    return { ok: false, reason: 'forbidden_surface' };
  }
  if (input.flight && !isFlightActiveAt(input.flight, input.nowMs ?? Date.now())) {
    return { ok: false, reason: 'inactive_flight' };
  }
  if (input.occluded) {
    return { ok: false, reason: 'occluded' };
  }
  if (input.documentVisible === false) {
    return { ok: false, reason: 'document_hidden' };
  }
  if (input.elementVisible === false) {
    return { ok: false, reason: 'element_hidden' };
  }
  if (
    typeof input.intersectionRatio === 'number' &&
    (!Number.isFinite(input.intersectionRatio) || input.intersectionRatio < IMPRESSION_MIN_VISIBLE_RATIO)
  ) {
    return { ok: false, reason: 'below_viewability_threshold' };
  }
  if (
    typeof input.dwellMs === 'number' &&
    (!Number.isFinite(input.dwellMs) || input.dwellMs < IMPRESSION_MIN_DWELL_MS)
  ) {
    return { ok: false, reason: 'insufficient_dwell_time' };
  }
  return { ok: true };
}

export class SponsorSessionTracker {
  private readonly impressed = new Set<string>();
  private queue: SponsorEventItem[] = [];
  private flushTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly sendBatch: (events: SponsorEventItem[]) => Promise<void>,
    private readonly flushDelayMs = 2200,
  ) {}

  hasImpressed(sponsorshipId: string, surface: SponsorSurface): boolean {
    return this.impressed.has(`${sponsorshipId}:${surface}`);
  }

  recordImpression(sponsorshipId: string, surface: SponsorSurface): boolean {
    if (!sponsorshipId || !isSponsorAllowedOnSurface(surface)) return false;
    const key = `${sponsorshipId}:${surface}`;
    if (this.impressed.has(key)) return false;
    this.impressed.add(key);
    this.enqueue({ sponsorshipId, surface, kind: 'impression' });
    return true;
  }

  recordQualifiedImpression(
    input: ImpressionQualificationInput,
  ): { recorded: boolean; reason?: string } {
    const verdict = qualifySponsorImpression(input);
    if (!verdict.ok) {
      return { recorded: false, reason: verdict.reason };
    }
    const id = input.sponsorshipId!.trim();
    const surface = input.surface as SponsorSurface;
    if (this.hasImpressed(id, surface)) {
      return { recorded: false, reason: 'duplicate_session_impression' };
    }
    const recorded = this.recordImpression(id, surface);
    return recorded ? { recorded: true } : { recorded: false, reason: 'duplicate_session_impression' };
  }

  recordTap(sponsorshipId: string, surface: SponsorSurface): void {
    if (!sponsorshipId || !isSponsorAllowedOnSurface(surface)) return;
    this.enqueue({ sponsorshipId, surface, kind: 'tap' });
    void this.flush();
  }

  private enqueue(item: SponsorEventItem): void {
    this.queue.push(item);
    if (this.queue.length >= 10) {
      void this.flush();
      return;
    }
    if (!this.flushTimer) {
      this.flushTimer = setTimeout(() => {
        this.flushTimer = null;
        void this.flush();
      }, this.flushDelayMs);
    }
  }

  async flush(): Promise<number> {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.queue.length === 0) return 0;
    const batch = this.queue.splice(0, 25);
    try {
      await this.sendBatch(batch);
      return batch.length;
    } catch {
      return 0;
    }
  }

  resetForTests(): void {
    this.impressed.clear();
    this.queue = [];
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
  }
}

/* ---------- Contact Link ("Become a Sponsor") ---------- */

export function sponsorInquiryHref(): string {
  const configured = (import.meta.env?.VITE_SPONSOR_CONTACT_URL as string | undefined)?.trim();
  if (configured && /^https:\/\//i.test(configured)) return configured;
  return 'https://postcardsfromthemidwest.com/partners/contact';
}

/* ---------- Metric Calculations & Clean Sponsor-Facing Export (CSV + Recap) ---------- */

export function computeOfferRedemptionMetrics(
  offers: ReadonlyArray<SponsorOfferSummary>,
): SponsorOfferConversionSummary {
  const totalCodesIssued = offers.reduce((sum, o) => sum + Math.max(0, o.totalCodes || 0), 0);
  const totalOffersClaimed = offers.reduce((sum, o) => sum + Math.max(0, o.claimedCount || 0), 0);
  const totalConfirmedPosRedemptions = offers.reduce((sum, o) => sum + Math.max(0, o.redeemedCount || 0), 0);
  const claimToRedemptionRatePct =
    totalOffersClaimed > 0
      ? Number(((totalConfirmedPosRedemptions * 100) / totalOffersClaimed).toFixed(2))
      : null;
  return {
    totalCodesIssued,
    totalOffersClaimed,
    totalConfirmedPosRedemptions,
    claimToRedemptionRatePct,
  };
}

/**
 * Computes admin-only Contracted Revenue vs. Collected Revenue across a sponsor's flights overlapping [from, to].
 * Preserves historical completed/expired campaigns while excluding draft/cancelled bookings.
 */
export function computeAdminRevenueSummary(
  flights: ReadonlyArray<SponsorshipFlight>,
  from: string,
  to: string,
): SponsorAdminRevenueSummary {
  let contractedRevenueCents = 0;
  let collectedRevenueCents = 0;
  let outstandingRevenueCents = 0;
  let compedCampaignCount = 0;
  let campaignCount = 0;

  for (const f of flights) {
    if (f.status === 'draft' || f.status === 'cancelled') continue;
    if (!dateRangesOverlap(f.startsOn, f.endsOn, from, to)) continue;
    campaignCount += 1;
    const cents = Math.max(0, f.contract?.contractValueCents ?? 0);
    const payStatus = f.contract?.paymentStatus ?? 'unpaid';
    if (payStatus === 'comped') {
      compedCampaignCount += 1;
      continue;
    }
    if (payStatus === 'refunded') {
      continue;
    }
    contractedRevenueCents += cents;
    if (payStatus === 'paid') {
      collectedRevenueCents += cents;
    } else {
      outstandingRevenueCents += cents;
    }
  }

  return {
    contractedRevenueCents,
    collectedRevenueCents,
    outstandingRevenueCents,
    compedCampaignCount,
    campaignCount,
  };
}

export function formatCampaignDisplayName(flight: Pick<SponsorshipFlight, 'creative' | 'placement' | 'periodKind' | 'county' | 'counties'>): string {
  const custom = (flight.creative?.prizeTitle || flight.creative?.headline || '').trim();
  if (custom) return custom;
  const bucket = normalizeInventoryBucket(flight.placement, flight.periodKind);
  if (bucket in SPONSORSHIP_INVENTORY_RULES) {
    const ruleLabel = SPONSORSHIP_INVENTORY_RULES[bucket as CanonicalSponsorshipPlacement].label;
    const counties = normalizeCountyList(flight.counties, flight.county);
    return counties.length > 0 ? `${ruleLabel} (${counties.join(', ')})` : ruleLabel;
  }
  return flight.placement.replace(/_/g, ' ');
}

/**
 * Strictly allowlisted sponsor-safe recap builder.
 * Strips all admin-only contract revenue, payment status, internal notes, private sponsor contacts,
 * player PII (handles/emails/addresses/GPS), and unrelated sponsor records.
 */
export function buildSponsorSafeRecap(
  report: SponsorMonthlyReport,
  opts: { selectedCampaignId?: string | null } = {},
): SponsorSafeRecap {
  const allCampaigns = report.campaigns ?? [];
  const filteredCampaigns = opts.selectedCampaignId
    ? allCampaigns.filter((c) => c.id === opts.selectedCampaignId)
    : allCampaigns;

  const campaignName =
    filteredCampaigns.length === 1
      ? filteredCampaigns[0].campaignName
      : filteredCampaigns.length > 1
        ? filteredCampaigns.map((c) => c.campaignName).slice(0, 3).join(' · ')
        : `${report.sponsor.name} Iowa Sponsorship`;

  const summedDailyReach = report.dailyReachSum ?? report.uniquePlayers ?? 0;
  const offerTotals = report.offerTotals ?? computeOfferRedemptionMetrics(report.offers);
  const ctrPct =
    report.impressions > 0 ? Number(((report.taps * 100) / report.impressions).toFixed(2)) : 0;

  return {
    appName: APP_NAME,
    sponsorName: report.sponsor.name,
    sponsorCategory: SPONSOR_CATEGORY_LABELS[report.sponsor.category] ?? 'Local Iowa Business',
    sponsorLocation: [report.sponsor.homeTown, report.sponsor.homeCounty].filter(Boolean).join(', ') || 'Iowa',
    campaignName,
    activeDates: {
      from: report.from,
      to: report.to,
      campaigns: filteredCampaigns.map((c) => ({
        campaignName: c.campaignName,
        placementLabel: c.placementLabel,
        geography: c.counties.length > 0 ? `${c.counties.join(', ')} (${c.state})` : `Statewide (${c.state})`,
        startsOn: c.startsOn,
        endsOn: c.endsOn,
        statusLabel: SPONSORSHIP_STATUS_LABELS[c.status] ?? c.status,
      })),
    },
    qualifiedMetrics: {
      verifiedImpressions: report.impressions,
      summedDailyReach,
      sponsorTaps: report.taps,
      ctrPct,
    },
    placementBreakdown: report.bySurface.map((row) => ({
      surface: row.surface,
      placementLabel: formatSponsorSurfaceLabel(row.surface),
      verifiedImpressions: row.impressions,
      sponsorTaps: row.taps,
      ctrPct: row.impressions > 0 ? Number(((row.taps * 100) / row.impressions).toFixed(2)) : 0,
      summedDailyReach: row.dailyReachSum ?? row.uniquePlayers ?? 0,
    })),
    offerResults: report.offers.map((o) => ({
      title: o.title,
      codesIssued: o.totalCodes,
      offersClaimed: o.claimedCount,
      confirmedPosRedemptions: o.redeemedCount,
      claimToRedemptionRatePct:
        o.claimedCount > 0 ? Number(((o.redeemedCount * 100) / o.claimedCount).toFixed(2)) : null,
    })),
    offerTotals,
    metricDefinitions: SPONSOR_METRIC_DEFINITIONS,
  };
}

function csvCell(val: string | number | null | undefined): string {
  const str = String(val ?? '');
  return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

/**
 * Generates a clean, sponsor-safe CSV recap built strictly from `buildSponsorSafeRecap`.
 * Contains ONLY sponsor name, campaign name, active dates, placement breakdown, qualified metrics,
 * recorded offer results, and plain-English metric definitions.
 * Zero internal notes, payment/revenue metadata, player PII, or unrelated sponsors.
 */
export function formatSponsorReportCsv(
  report: SponsorMonthlyReport,
  opts: { selectedCampaignId?: string | null } = {},
): string {
  const safe = buildSponsorSafeRecap(report, opts);
  const lines: string[] = [
    [`${safe.appName} — Sponsor Proof-of-Performance Report`].map(csvCell).join(','),
    ['Sponsor Name', safe.sponsorName, 'Category', safe.sponsorCategory, 'Location', safe.sponsorLocation]
      .map(csvCell)
      .join(','),
    ['Campaign Name', safe.campaignName].map(csvCell).join(','),
    ['Active Reporting Dates (America/Chicago)', `${safe.activeDates.from} to ${safe.activeDates.to}`]
      .map(csvCell)
      .join(','),
    '',
    [
      'Verified Impressions (>=50% visible / 1s)',
      safe.qualifiedMetrics.verifiedImpressions,
      'Summed Daily Reach (Not Unique Campaign Reach)',
      safe.qualifiedMetrics.summedDailyReach,
      'Sponsor Taps',
      safe.qualifiedMetrics.sponsorTaps,
      'CTR (%)',
      safe.qualifiedMetrics.ctrPct.toFixed(2),
    ]
      .map(csvCell)
      .join(','),
    [
      'Offers Claimed (In-App)',
      safe.offerTotals.totalOffersClaimed,
      'Confirmed POS Redemptions (In-Store)',
      safe.offerTotals.totalConfirmedPosRedemptions,
      'Claim-to-Redemption Rate (%)',
      safe.offerTotals.claimToRedemptionRatePct !== null
        ? safe.offerTotals.claimToRedemptionRatePct.toFixed(2)
        : 'N/A',
    ]
      .map(csvCell)
      .join(','),
  ];

  if (safe.activeDates.campaigns.length > 0) {
    lines.push(
      '',
      ['Campaign Name', 'Placement', 'Geography', 'Start Date (CT)', 'End Date (CT)', 'Status'].map(csvCell).join(','),
      ...safe.activeDates.campaigns.map((c) =>
        [c.campaignName, c.placementLabel, c.geography, c.startsOn, c.endsOn, c.statusLabel].map(csvCell).join(','),
      ),
    );
  }

  lines.push(
    '',
    ['Placement Surface', 'Verified Impressions', 'Sponsor Taps', 'CTR (%)', 'Summed Daily Reach'].map(csvCell).join(','),
    ...safe.placementBreakdown.map((row) =>
      [
        row.placementLabel,
        row.verifiedImpressions,
        row.sponsorTaps,
        row.ctrPct.toFixed(2),
        row.summedDailyReach,
      ]
        .map(csvCell)
        .join(','),
    ),
    '',
    [
      'Neighbor Perk Offer',
      'Codes Issued',
      'Offers Claimed (In-App)',
      'Confirmed POS Redemptions',
      'Claim-to-Redemption Rate (%)',
    ]
      .map(csvCell)
      .join(','),
    ...safe.offerResults.map((o) =>
      [
        o.title,
        o.codesIssued,
        o.offersClaimed,
        o.confirmedPosRedemptions,
        o.claimToRedemptionRatePct !== null ? o.claimToRedemptionRatePct.toFixed(2) : 'N/A',
      ]
        .map(csvCell)
        .join(','),
    ),
    '',
    ['Metric', 'Plain-English Definition'].map(csvCell).join(','),
    ...safe.metricDefinitions.map((d) => [d.metric, d.definition].map(csvCell).join(',')),
  );

  return lines.join('\n');
}

/* ---------- Service Contract + Offline Fictional Seed Store + Supabase Adapter ---------- */

export interface SponsorService {
  getLiveBundle(forceRefresh?: boolean): Promise<LiveSponsorBundle>;
  getCachedBundle(): LiveSponsorBundle;
  recordEvents(events: SponsorEventItem[]): Promise<void>;
  claimOffer(offerId: string, iowaConfirmed: boolean): Promise<{ offerId: string; code: string; claimedAt: string }>;
}

const DEV_SPONSORS_KEY = `${STORAGE_PREFIX}:sponsors-dev:v1`;
const LIVE_CACHE_KEY = `${STORAGE_PREFIX}:sponsors-live-cache:v1`;

interface DevOfferStored {
  id: string;
  sponsorId: string;
  sponsorshipId?: string | null;
  primaryCounty?: string | null;
  primaryTown?: string | null;
  state?: string;
  serviceAreaMode?: OfferServiceAreaMode;
  serviceCounties?: string[];
  redemptionLocations?: string;
  featuredCounties?: string[];
  title: string;
  summary: string;
  terms: string;
  unlockRule: OfferUnlockRule;
  unlockCounty?: string | null;
  startsOn: string;
  endsOn: string;
  publishedAt?: string | null;
  status?: OfferLifecycleStatus;
  active: boolean;
  codes: Array<{ code: string; claimedAt?: string; redeemedAt?: string }>;
}

interface DevSponsorStore {
  sponsors: SponsorAdminRecord[];
  flights: SponsorshipFlight[];
  offers: DevOfferStored[];
  stats: Array<{
    sponsorId: string;
    sponsorshipId: string;
    surface: SponsorSurface;
    day: string;
    impressions: number;
    taps: number;
    uniquePlayers: number;
  }>;
}

function shiftDays(dayStr: string, deltaDays: number): string {
  const [y, m, d] = dayStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0));
  return dt.toISOString().slice(0, 10);
}

/** 100% fictional Iowa demo sponsors so dev & previews never use unauthorized third-party marks. */
export function buildDefaultDevSponsorStore(nowMs = Date.now()): DevSponsorStore {
  const today = chicagoDayKey(nowMs);
  const startWindow = shiftDays(today, -14);
  const endWindow = shiftDays(today, 45);
  const wk = chicagoPeriodKey('week', nowMs);
  const mo = chicagoPeriodKey('month', nowMs);
  const yr = chicagoPeriodKey('year', nowMs);

  const sponsors: SponsorAdminRecord[] = [
    {
      id: 'sp-heartland-creamery',
      name: 'Heartland Farm & Creamery',
      tagline: 'Small-batch cheese curds & sweet corn ice cream in Winneshiek County',
      websiteUrl: 'https://heartlandcreamery-iowa-demo.example/visit',
      category: 'farm_creamery',
      brandColor: '#b85a1a',
      homeTown: 'Decorah',
      homeCounty: 'Winneshiek County',
      logoApprovedAt: '2026-10-15T14:00:00Z',
      active: true,
      privateInfo: {
        sponsorId: 'sp-heartland-creamery',
        contactName: 'Clara Lindholm',
        contactEmail: 'clara@heartlandcreamery-iowa-demo.example',
        contactPhone: '563-555-0142',
        agreementSignedOn: '2026-10-12',
        brandPermissionGranted: true,
        prizeDeliveryNote: 'Delivers insulated gift vouchers in batches of 4 weeks for us to ship to verified winners.',
        internalNotes: 'Fictional founding Weekly Prize Presenter demo record.',
      },
    },
    {
      id: 'sp-crossroads-stop',
      name: 'Crossroads Country Stop',
      tagline: 'Fresh farmhouse breakfast pizza, coffee & clean fuel across Iowa highways',
      websiteUrl: 'https://crossroadsstop-iowa-demo.example/deals',
      category: 'fuel_convenience',
      brandColor: '#c4452b',
      homeTown: 'Huxley',
      homeCounty: 'Story County',
      logoApprovedAt: '2026-10-18T14:00:00Z',
      active: true,
      privateInfo: {
        sponsorId: 'sp-crossroads-stop',
        contactName: 'Walt Henderson',
        contactEmail: 'walt@crossroadsstop-iowa-demo.example',
        contactPhone: '515-555-0188',
        agreementSignedOn: '2026-10-16',
        brandPermissionGranted: true,
        prizeDeliveryNote: 'Provides $50 gift cards + single-use pastry/fountain coupon codes.',
        internalNotes: 'Fictional convenience/fuel stop sponsor demonstrating Fuel Stop + In-Store Offers.',
      },
    },
    {
      id: 'sp-covered-bridge-merc',
      name: 'Covered Bridge Mercantile',
      tagline: 'Quilts, local wildflower honey & fudge on the Winterset square',
      websiteUrl: 'https://coveredbridgemerc-iowa-demo.example/shop',
      category: 'local_retail',
      brandColor: '#7a4b2a',
      homeTown: 'Winterset',
      homeCounty: 'Madison County',
      logoApprovedAt: '2026-10-20T14:00:00Z',
      active: true,
      privateInfo: {
        sponsorId: 'sp-covered-bridge-merc',
        contactName: 'Evelyn Mercer',
        contactEmail: 'evelyn@coveredbridgemerc-iowa-demo.example',
        contactPhone: '515-555-0119',
        agreementSignedOn: '2026-10-19',
        brandPermissionGranted: true,
        prizeDeliveryNote: 'County sponsor for Madison County postcards.',
        internalNotes: 'Fictional county-tier local Main Street sponsor.',
      },
    },
    {
      id: 'sp-prairie-heritage',
      name: 'Prairie Heritage Goods',
      tagline: 'Handcrafted cedar barn quilts & Iowa pantry baskets',
      websiteUrl: 'https://prairieheritage-iowa-demo.example/quilts',
      category: 'local_retail',
      brandColor: '#6d4c3d',
      homeTown: 'Amana',
      homeCounty: 'Iowa County',
      logoApprovedAt: '2026-10-10T14:00:00Z',
      active: true,
      privateInfo: {
        sponsorId: 'sp-prairie-heritage',
        contactName: 'Martin Becker',
        contactEmail: 'martin@prairieheritage-iowa-demo.example',
        contactPhone: '319-555-0164',
        agreementSignedOn: '2026-10-08',
        brandPermissionGranted: true,
        prizeDeliveryNote: 'Ships 2x2ft barn quilt plaques to our Des Moines fulfillment shelf.',
        internalNotes: 'Fictional Monthly Prize Presenter + statewide county postage fallback.',
      },
    },
    {
      id: 'sp-backroads-collective',
      name: 'Visit Iowa Backroads Collective',
      tagline: 'Historic cabins, scenic byways & small-town main streets',
      websiteUrl: 'https://iowabackroads-demo.example/byways',
      category: 'tourism_lodging',
      brandColor: '#2f6f4e',
      homeTown: 'McGregor',
      homeCounty: 'Clayton County',
      logoApprovedAt: '2026-10-05T14:00:00Z',
      active: true,
      privateInfo: {
        sponsorId: 'sp-backroads-collective',
        contactName: 'Nora Halvorson',
        contactEmail: 'nora@iowabackroads-demo.example',
        contactPhone: '563-555-0193',
        agreementSignedOn: '2026-10-01',
        brandPermissionGranted: true,
        prizeDeliveryNote: '2-night cabin certificate held in escrow for Year-End Grand Prize.',
        internalNotes: 'Fictional Year-End Grand Presenter.',
      },
    },
  ];

  const byId = new Map(sponsors.map((s) => [s.id, s]));
  const hydrate = (
    partial: Omit<
      SponsorshipFlight,
      'sponsorName' | 'sponsorTagline' | 'sponsorLogoUrl' | 'sponsorUrl' | 'category' | 'brandColor' | 'homeTown' | 'homeCounty'
    >,
  ): SponsorshipFlight => {
    const sp = byId.get(partial.sponsorId)!;
    return {
      ...partial,
      sponsorName: sp.name,
      sponsorTagline: sp.tagline,
      sponsorLogoUrl: sp.logoUrl,
      sponsorUrl: sp.websiteUrl,
      category: sp.category,
      brandColor: sp.brandColor,
      homeTown: sp.homeTown,
      homeCounty: sp.homeCounty,
    };
  };

  const flights: SponsorshipFlight[] = [
    hydrate({
      id: 'fl-week-presenter',
      sponsorId: 'sp-heartland-creamery',
      placement: 'prize_presenter',
      periodKind: 'week',
      periodKey: wk,
      county: null,
      startsOn: startWindow,
      endsOn: endWindow,
      status: 'live',
      creative: {
        headline: 'Iowa Sweet Corn & Cheese Curd Box',
        subline: 'Assorted creamery cheddar curds, honey butter & barn mug shipped to #1 on the Iowa 18+ board.',
        ctaLabel: 'Visit Creamery',
        prizeTitle: 'Iowa Sweet Corn & Cheese Curd Box',
        prizeDescription: 'Assorted Iowa creamery cheddar curds, honey butter, and a ceramic barn mug shipped to your door.',
        arvUsd: 45,
      },
      contract: {
        contractValueCents: 25000,
        paymentStatus: 'invoiced',
        internalNotes: 'INTERNAL-ONLY: Founding partner launch rate; invoice due Friday.',
      },
    }),
    hydrate({
      id: 'fl-creamery-expired-autumn',
      sponsorId: 'sp-heartland-creamery',
      placement: 'county_presenting',
      county: 'Winneshiek County',
      counties: ['Winneshiek County'],
      startsOn: shiftDays(today, -60),
      endsOn: shiftDays(today, -20),
      status: 'expired',
      creative: {
        headline: 'Autumn Harvest in Winneshiek County',
        ctaLabel: 'Visit Creamery',
      },
      contract: {
        contractValueCents: 40000,
        paymentStatus: 'paid',
        internalNotes: 'INTERNAL-ONLY: Paid via ACH check #4412; renewal call scheduled.',
      },
    }),
    hydrate({
      id: 'fl-month-presenter',
      sponsorId: 'sp-prairie-heritage',
      placement: 'prize_presenter',
      periodKind: 'month',
      periodKey: mo,
      county: null,
      startsOn: startWindow,
      endsOn: endWindow,
      status: 'live',
      creative: {
        headline: 'Hand-Painted Barn Quilt & Artisan Basket',
        subline: '2x2ft cedar barn quilt plaque plus small-town Iowa jam, popcorn & roast coffee.',
        ctaLabel: 'See Barn Quilts',
        prizeTitle: 'Hand-Painted Barn Quilt & State Fair Basket',
        prizeDescription: '2x2ft cedar barn quilt plaque plus artisan Iowa jam, popcorn, and roast coffee.',
        arvUsd: 150,
      },
    }),
    hydrate({
      id: 'fl-year-presenter',
      sponsorId: 'sp-backroads-collective',
      placement: 'prize_presenter',
      periodKind: 'year',
      periodKey: yr,
      county: null,
      startsOn: startWindow,
      endsOn: endWindow,
      status: 'live',
      creative: {
        headline: 'Ultimate 99-County Weekend Cabin Getaway',
        subline: 'Two-night historic Iowa cabin stay, scenic byway dining cards & framed postcard print.',
        ctaLabel: 'Explore Byways',
        prizeTitle: 'Ultimate 99-County Weekend Getaway Package',
        prizeDescription: 'Two-night historic Iowa cabin stay, scenic byway dining gift cards, and custom framed postcard set.',
        arvUsd: 550,
      },
    }),
    hydrate({
      id: 'fl-fuel-stop',
      sponsorId: 'sp-crossroads-stop',
      placement: 'fuel_stop',
      county: null,
      startsOn: startWindow,
      endsOn: endWindow,
      status: 'live',
      creative: {
        headline: 'Warm Farmhouse Breakfast Slice & Coffee on Every Backroad',
        ctaLabel: 'Perks & Stops',
      },
    }),
    hydrate({
      id: 'fl-county-madison',
      sponsorId: 'sp-covered-bridge-merc',
      placement: 'county_postage',
      county: 'Madison County',
      startsOn: startWindow,
      endsOn: endWindow,
      status: 'live',
      creative: {
        headline: 'Quilts, Honey & Fudge on the Winterset Courthouse Square',
        ctaLabel: 'Winterset Shop',
      },
    }),
    hydrate({
      id: 'fl-county-statewide',
      sponsorId: 'sp-prairie-heritage',
      placement: 'county_postage',
      county: null,
      startsOn: startWindow,
      endsOn: endWindow,
      status: 'live',
      creative: {
        headline: 'Celebrating 99 Counties of Iowa Makers',
        ctaLabel: 'Iowa Makers',
      },
    }),
  ];

  const offers: DevOfferStored[] = [
    {
      id: 'of-crossroads-roll',
      sponsorId: 'sp-crossroads-stop',
      sponsorshipId: 'fl-fuel-stop',
      primaryCounty: 'Story County',
      primaryTown: 'Huxley',
      state: 'IA',
      serviceAreaMode: 'statewide',
      serviceCounties: [],
      redemptionLocations: 'Any participating Iowa Crossroads Country Stop counter',
      featuredCounties: ['Story County', 'Polk County'],
      title: 'Free Warm Cinnamon Roll or Large Fountain Pop',
      summary: 'Show your single-use neighbor code at any participating Iowa Crossroads Country Stop counter.',
      terms: 'Valid at participating Iowa locations only. No purchase necessary. Limit 1 code per player while supplies last.',
      unlockRule: 'any_play',
      unlockCounty: null,
      startsOn: startWindow,
      endsOn: endWindow,
      publishedAt: `${startWindow}T12:00:00.000Z`,
      status: 'active',
      active: true,
      codes: [
        { code: 'IOWA-STOP-4821', claimedAt: shiftDays(today, -3), redeemedAt: shiftDays(today, -2) },
        { code: 'IOWA-STOP-5190', claimedAt: shiftDays(today, -2) },
        { code: 'IOWA-STOP-6344' },
        { code: 'IOWA-STOP-7712' },
        { code: 'IOWA-STOP-8905' },
        { code: 'IOWA-STOP-9231' },
      ],
    },
    {
      id: 'of-creamery-scoop',
      sponsorId: 'sp-heartland-creamery',
      sponsorshipId: 'fl-week-presenter',
      primaryCounty: 'Winneshiek County',
      primaryTown: 'Decorah',
      state: 'IA',
      serviceAreaMode: 'multi_county',
      serviceCounties: ['Winneshiek County', 'Allamakee County', 'Fayette County'],
      redemptionLocations: 'Heartland Farm & Creamery Farm Store (Decorah, IA)',
      featuredCounties: ['Winneshiek County'],
      title: 'Free Single Waffle Cone Scoop in Decorah',
      summary: 'Earned by completing any Weekly Puzzle — redeemable at the Heartland Creamery farm store.',
      terms: 'Valid at Heartland Farm & Creamery (Decorah, IA). No purchase required. One per neighbor.',
      unlockRule: 'daily_complete',
      unlockCounty: null,
      startsOn: startWindow,
      endsOn: endWindow,
      publishedAt: `${startWindow}T12:00:00.000Z`,
      status: 'active',
      active: true,
      codes: [
        { code: 'CURD-CONE-1104', claimedAt: shiftDays(today, -4), redeemedAt: shiftDays(today, -1) },
        { code: 'CURD-CONE-2289' },
        { code: 'CURD-CONE-3341' },
        { code: 'CURD-CONE-4490' },
      ],
    },
    {
      id: 'of-winterset-fudge',
      sponsorId: 'sp-covered-bridge-merc',
      sponsorshipId: 'fl-county-madison',
      primaryCounty: 'Madison County',
      primaryTown: 'Winterset',
      state: 'IA',
      serviceAreaMode: 'multi_county',
      serviceCounties: ['Madison County', 'Warren County', 'Dallas County'],
      redemptionLocations: 'Covered Bridge Mercantile (Winterset Courthouse Square)',
      featuredCounties: ['Madison County'],
      title: 'Free Sample Slice of Homemade Wildflower Fudge',
      summary: 'Show your single-use code on the Winterset square after clearing any puzzle.',
      terms: 'Valid in store at Covered Bridge Mercantile in Winterset, IA. No purchase necessary. Limit 1 per player.',
      unlockRule: 'any_play',
      unlockCounty: null,
      startsOn: startWindow,
      endsOn: endWindow,
      publishedAt: `${today}T12:00:00.000Z`,
      status: 'active',
      active: true,
      codes: [
        { code: 'BRIDGE-FUDGE-101' },
        { code: 'BRIDGE-FUDGE-102' },
        { code: 'BRIDGE-FUDGE-103' },
      ],
    },
  ];

  const stats: DevSponsorStore['stats'] = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = shiftDays(today, -i);
    stats.push(
      {
        sponsorId: 'sp-heartland-creamery',
        sponsorshipId: 'fl-week-presenter',
        surface: 'home_prize_card',
        day: d,
        impressions: 92 + i * 7,
        taps: 8 + (i % 4),
        uniquePlayers: 64 + i * 4,
      },
      {
        sponsorId: 'sp-heartland-creamery',
        sponsorshipId: 'fl-week-presenter',
        surface: 'ranks_banner',
        day: d,
        impressions: 38 + i * 3,
        taps: 5 + (i % 3),
        uniquePlayers: 29 + i * 2,
      },
      {
        sponsorId: 'sp-heartland-creamery',
        sponsorshipId: 'fl-week-presenter',
        surface: 'victory_footer',
        day: d,
        impressions: 51 + i * 4,
        taps: 3 + (i % 2),
        uniquePlayers: 44 + i * 3,
      },
      {
        sponsorId: 'sp-crossroads-stop',
        sponsorshipId: 'fl-fuel-stop',
        surface: 'fuel_stop',
        day: d,
        impressions: 46 + i * 5,
        taps: 7 + (i % 3),
        uniquePlayers: 35 + i * 3,
      },
      {
        sponsorId: 'sp-covered-bridge-merc',
        sponsorshipId: 'fl-county-madison',
        surface: 'county_postage',
        day: d,
        impressions: 24 + i * 2,
        taps: 4 + (i % 2),
        uniquePlayers: 22 + i * 2,
      },
    );
  }

  return { sponsors, flights, offers, stats };
}

function readDevSponsorStore(): DevSponsorStore {
  if (typeof localStorage === 'undefined') return buildDefaultDevSponsorStore();
  try {
    const raw = localStorage.getItem(DEV_SPONSORS_KEY);
    if (!raw) {
      const seeded = buildDefaultDevSponsorStore();
      localStorage.setItem(DEV_SPONSORS_KEY, JSON.stringify(seeded));
      return seeded;
    }
    return JSON.parse(raw) as DevSponsorStore;
  } catch {
    return buildDefaultDevSponsorStore();
  }
}

function writeDevSponsorStore(store: DevSponsorStore): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(DEV_SPONSORS_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota issues.
  }
}

const MY_OFFER_CLAIMS_KEY = `${STORAGE_PREFIX}:my-offer-claims:v1`;

/** Reads locally persisted historical claimed Neighbor Perks (backwards-compatible with { code, claimedAt }). */
export function readLocalClaimedOffers(): Record<string, ClaimedOfferRecord> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(MY_OFFER_CLAIMS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Partial<ClaimedOfferRecord>>;
    const out: Record<string, ClaimedOfferRecord> = {};
    for (const [offerId, val] of Object.entries(parsed)) {
      if (!val || typeof val.code !== 'string' || !val.code) continue;
      out[offerId] = {
        offerId: val.offerId || offerId,
        code: val.code,
        claimedAt: val.claimedAt || new Date(0).toISOString(),
        redeemedAt: val.redeemedAt ?? null,
        sponsorId: val.sponsorId,
        sponsorName: val.sponsorName,
        sponsorUrl: val.sponsorUrl,
        brandColor: val.brandColor,
        title: val.title,
        summary: val.summary,
        terms: val.terms,
        redemptionLocations: val.redemptionLocations,
        primaryCounty: val.primaryCounty ?? null,
        primaryTown: val.primaryTown ?? null,
        endsOn: val.endsOn,
      };
    }
    return out;
  } catch {
    return {};
  }
}

/** Saves/updates a historical claimed perk snapshot in localStorage so claimed codes remain intact forever. */
export function saveLocalClaimedOffer(record: ClaimedOfferRecord): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const current = readLocalClaimedOffers();
    const prev = current[record.offerId];
    current[record.offerId] = {
      ...prev,
      ...record,
      redeemedAt: record.redeemedAt ?? prev?.redeemedAt ?? null,
    };
    localStorage.setItem(MY_OFFER_CLAIMS_KEY, JSON.stringify(current));
  } catch {
    // Ignore quota issues.
  }
}

function toLiveBundleFromDevStore(store: DevSponsorStore, nowMs = Date.now()): LiveSponsorBundle {
  const day = chicagoDayKey(nowMs);
  const clearedIds = new Set(
    store.sponsors.filter((s) => isSponsorClearedToPublish(s, s.privateInfo)).map((s) => s.id),
  );
  const sponsorships = store.flights.filter(
    (f) => clearedIds.has(f.sponsorId) && isFlightLiveOnDay(f, day),
  );
  const liveSponsorIds = new Set(sponsorships.map((f) => f.sponsorId));
  const roster: SponsorPublic[] = store.sponsors
    .filter((s) => clearedIds.has(s.id) && liveSponsorIds.has(s.id))
    .map(({ privateInfo: _priv, ...pub }) => pub)
    .sort((a, b) => a.name.localeCompare(b.name));

  const myClaims = readLocalClaimedOffers();
  const bySponsor = new Map(store.sponsors.map((s) => [s.id, s]));
  const offers: SponsorOffer[] = store.offers
    .filter(
      (o) =>
        o.active &&
        (o.status ?? 'active') === 'active' &&
        clearedIds.has(o.sponsorId) &&
        day >= o.startsOn &&
        day <= o.endsOn,
    )
    .map((o) => {
      const sp = bySponsor.get(o.sponsorId)!;
      const remaining = o.codes.filter((c) => !c.claimedAt).length;
      const claim = myClaims[o.id];
      const matchedCode = claim ? o.codes.find((c) => c.code === claim.code) : undefined;
      return {
        id: o.id,
        sponsorId: o.sponsorId,
        sponsorshipId: o.sponsorshipId ?? null,
        sponsorName: sp.name,
        sponsorTagline: sp.tagline,
        sponsorLogoUrl: sp.logoUrl,
        sponsorUrl: sp.websiteUrl,
        brandColor: sp.brandColor,
        category: sp.category,
        primaryCounty: o.primaryCounty ?? sp.homeCounty ?? null,
        primaryTown: o.primaryTown ?? sp.homeTown ?? null,
        state: normalizeStateCode(o.state),
        serviceAreaMode:
          o.serviceAreaMode ?? (o.serviceCounties && o.serviceCounties.length > 1 ? 'multi_county' : 'single_county'),
        serviceCounties: normalizeCountyList(o.serviceCounties, null),
        redemptionLocations: o.redemptionLocations ?? '',
        featuredCounties: normalizeCountyList(o.featuredCounties, null),
        title: o.title,
        summary: o.summary,
        terms: o.terms,
        unlockRule: o.unlockRule,
        unlockCounty: o.unlockCounty ?? null,
        startsOn: o.startsOn,
        endsOn: o.endsOn,
        publishedAt: o.publishedAt ?? `${o.startsOn}T12:00:00.000Z`,
        status: o.status ?? 'active',
        active: o.active,
        remainingCodes: remaining,
        claimedCode: claim?.code ?? null,
        claimedAt: claim?.claimedAt ?? null,
        redeemedAt: matchedCode?.redeemedAt ?? claim?.redeemedAt ?? null,
      };
    });

  // Preserve historical claimed codes even if the parent offer expired, paused, exhausted, or became inactive.
  const claimedOffers: ClaimedOfferRecord[] = Object.values(myClaims).map((claim) => {
    const storedOffer = store.offers.find((o) => o.id === claim.offerId);
    const sp = storedOffer ? bySponsor.get(storedOffer.sponsorId) : undefined;
    const matchedCode = storedOffer?.codes.find((c) => c.code === claim.code);
    return {
      ...claim,
      sponsorId: claim.sponsorId ?? storedOffer?.sponsorId,
      sponsorName: claim.sponsorName ?? sp?.name,
      sponsorUrl: claim.sponsorUrl ?? sp?.websiteUrl,
      brandColor: claim.brandColor ?? sp?.brandColor,
      title: claim.title ?? storedOffer?.title,
      summary: claim.summary ?? storedOffer?.summary,
      terms: claim.terms ?? storedOffer?.terms,
      redemptionLocations: claim.redemptionLocations ?? storedOffer?.redemptionLocations,
      primaryCounty: claim.primaryCounty ?? storedOffer?.primaryCounty ?? sp?.homeCounty ?? null,
      primaryTown: claim.primaryTown ?? storedOffer?.primaryTown ?? sp?.homeTown ?? null,
      endsOn: claim.endsOn ?? storedOffer?.endsOn,
      redeemedAt: matchedCode?.redeemedAt ?? claim.redeemedAt ?? null,
    };
  });

  return { day, sponsorships, roster, offers, claimedOffers };
}

class LocalSponsorAdapter implements SponsorService {
  getCachedBundle(): LiveSponsorBundle {
    return toLiveBundleFromDevStore(readDevSponsorStore());
  }

  async getLiveBundle(): Promise<LiveSponsorBundle> {
    return this.getCachedBundle();
  }

  async recordEvents(events: SponsorEventItem[]): Promise<void> {
    if (events.length === 0) return;
    const store = readDevSponsorStore();
    const today = chicagoDayKey();
    for (const ev of events.slice(0, 25)) {
      const flight = store.flights.find((f) => f.id === ev.sponsorshipId);
      if (!flight || !isFlightLiveOnDay(flight, today)) continue;
      let row = store.stats.find(
        (s) => s.sponsorshipId === ev.sponsorshipId && s.surface === ev.surface && s.day === today,
      );
      if (!row) {
        row = {
          sponsorId: flight.sponsorId,
          sponsorshipId: flight.id,
          surface: ev.surface,
          day: today,
          impressions: 0,
          taps: 0,
          uniquePlayers: 1,
        };
        store.stats.push(row);
      }
      if (ev.kind === 'impression') row.impressions += 1;
      else row.taps += 1;
    }
    writeDevSponsorStore(store);
  }

  async claimOffer(offerId: string, iowaConfirmed: boolean): Promise<{ offerId: string; code: string; claimedAt: string }> {
    if (!iowaConfirmed) {
      throw new Error('Please confirm you will redeem this offer at a participating Iowa location.');
    }
    const myClaims = readLocalClaimedOffers();
    if (myClaims[offerId]) {
      return { offerId, code: myClaims[offerId].code, claimedAt: myClaims[offerId].claimedAt };
    }
    const store = readDevSponsorStore();
    const offer = store.offers.find(
      (o) => o.id === offerId && o.active && (o.status ?? 'active') === 'active',
    );
    if (!offer) throw new Error('This sponsor offer is no longer active.');
    const openCode = offer.codes.find((c) => !c.claimedAt);
    if (!openCode) throw new Error('All codes for this offer have been claimed!');
    const claimedAt = new Date().toISOString();
    openCode.claimedAt = claimedAt;
    writeDevSponsorStore(store);
    const sp = store.sponsors.find((s) => s.id === offer.sponsorId);
    saveLocalClaimedOffer({
      offerId,
      code: openCode.code,
      claimedAt,
      redeemedAt: null,
      sponsorId: offer.sponsorId,
      sponsorName: sp?.name,
      sponsorUrl: sp?.websiteUrl,
      brandColor: sp?.brandColor,
      title: offer.title,
      summary: offer.summary,
      terms: offer.terms,
      redemptionLocations: offer.redemptionLocations,
      primaryCounty: offer.primaryCounty ?? sp?.homeCounty ?? null,
      primaryTown: offer.primaryTown ?? sp?.homeTown ?? null,
      endsOn: offer.endsOn,
    });
    return { offerId, code: openCode.code, claimedAt };
  }
}

export function emptyLiveSponsorBundle(nowMs = Date.now()): LiveSponsorBundle {
  return {
    day: chicagoDayKey(nowMs),
    sponsorships: [],
    roster: [],
    offers: [],
    claimedOffers: Object.values(readLocalClaimedOffers()),
  };
}

class EmptySponsorAdapter implements SponsorService {
  getCachedBundle(): LiveSponsorBundle {
    return emptyLiveSponsorBundle();
  }
  async getLiveBundle(): Promise<LiveSponsorBundle> {
    return emptyLiveSponsorBundle();
  }
  async recordEvents(): Promise<void> {}
  async claimOffer(): Promise<{ offerId: string; code: string; claimedAt: string }> {
    throw new Error('Live sponsor offers are currently unavailable offline.');
  }
}

class SupabaseSponsorAdapter implements SponsorService {
  getCachedBundle(): LiveSponsorBundle {
    if (typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(LIVE_CACHE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as LiveSponsorBundle;
          return {
            day: String(parsed.day ?? chicagoDayKey()),
            sponsorships: Array.isArray(parsed.sponsorships)
              ? parsed.sponsorships.map((f) => ({ ...f, status: f.status ?? 'live' }))
              : [],
            roster: Array.isArray(parsed.roster) ? parsed.roster : [],
            offers: Array.isArray(parsed.offers) ? parsed.offers : [],
            claimedOffers: Array.isArray(parsed.claimedOffers)
              ? parsed.claimedOffers
              : Object.values(readLocalClaimedOffers()),
          };
        }
      } catch {
        // Return empty live bundle — never fall back to fictional demo sponsors when Supabase is configured.
      }
    }
    return emptyLiveSponsorBundle();
  }

  async getLiveBundle(forceRefresh = false): Promise<LiveSponsorBundle> {
    if (!forceRefresh && typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(LIVE_CACHE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as LiveSponsorBundle & { _fetchedAt?: number };
          if (parsed._fetchedAt && Date.now() - parsed._fetchedAt < 90_000) {
            return this.getCachedBundle();
          }
        }
      } catch {
        // Ignore stale cache errors.
      }
    }
    try {
      const supabase = await getSupabase();
      const { data, error } = await withTimeout(supabase.rpc('get_live_sponsorships'));
      if (error || !data) return this.getCachedBundle();
      const raw = data as LiveSponsorBundle;
      const bundle: LiveSponsorBundle = {
        day: String(raw.day ?? chicagoDayKey()),
        sponsorships: Array.isArray(raw.sponsorships)
          ? raw.sponsorships.map((f) => ({ ...f, status: f.status ?? 'live' }))
          : [],
        roster: Array.isArray(raw.roster) ? raw.roster : [],
        offers: Array.isArray(raw.offers) ? raw.offers : [],
        claimedOffers: Array.isArray(raw.claimedOffers) ? raw.claimedOffers : [],
      };
      // Sync any server-returned claimed codes into local history so they remain intact offline.
      for (const co of bundle.claimedOffers ?? []) {
        if (co.offerId && co.code) saveLocalClaimedOffer(co);
      }
      for (const ofr of bundle.offers) {
        if (ofr.claimedCode) {
          saveLocalClaimedOffer({
            offerId: ofr.id,
            code: ofr.claimedCode,
            claimedAt: ofr.claimedAt ?? new Date().toISOString(),
            redeemedAt: ofr.redeemedAt ?? null,
            sponsorId: ofr.sponsorId,
            sponsorName: ofr.sponsorName,
            sponsorUrl: ofr.sponsorUrl,
            brandColor: ofr.brandColor,
            title: ofr.title,
            summary: ofr.summary,
            terms: ofr.terms,
            redemptionLocations: ofr.redemptionLocations,
            primaryCounty: ofr.primaryCounty ?? null,
            primaryTown: ofr.primaryTown ?? null,
            endsOn: ofr.endsOn,
          });
        }
      }
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LIVE_CACHE_KEY, JSON.stringify({ ...bundle, _fetchedAt: Date.now() }));
      }
      return bundle;
    } catch {
      return this.getCachedBundle();
    }
  }

  async recordEvents(events: SponsorEventItem[]): Promise<void> {
    const realEvents = events.filter((e) => !e.sponsorshipId.startsWith('fl-') && !e.sponsorshipId.startsWith('dev-'));
    if (realEvents.length === 0) return;
    try {
      const supabase = await getSupabase();
      const reachToken = await getDeviceInstallHash();
      await supabase.rpc('record_sponsor_events', { p_events: realEvents, p_reach_token: reachToken });
    } catch {
      // Non-blocking telemetry.
    }
  }

  async claimOffer(offerId: string, iowaConfirmed: boolean): Promise<{ offerId: string; code: string; claimedAt: string }> {
    await ensureAnonymousAuth({ throwOnError: true });
    const supabase = await getSupabase();
    const { data, error } = await withTimeout(
      supabase.rpc('claim_sponsor_offer', { p_offer_id: offerId, p_iowa_confirmed: iowaConfirmed }),
    );
    if (error || !data) throw new Error(error?.message ?? 'Could not claim sponsor offer.');
    const obj = data as Record<string, unknown>;
    notifySponsorBundleChanged();
    return {
      offerId: String(obj.offerId ?? offerId),
      code: String(obj.code),
      claimedAt: String(obj.claimedAt ?? new Date().toISOString()),
    };
  }
}

let activeSponsorService: SponsorService | null = null;

const allowDevSponsorSandbox =
  import.meta.env?.VITE_ADMIN_DEV_SANDBOX === 'true' ||
  import.meta.env?.VITE_SPONSOR_SANDBOX === 'true';

export function sponsorService(): SponsorService {
  if (!activeSponsorService) {
    activeSponsorService = supabaseConfigured
      ? new SupabaseSponsorAdapter()
      : import.meta.env?.DEV !== false && (ENABLE_SPONSORS || allowDevSponsorSandbox)
        ? new LocalSponsorAdapter()
        : new EmptySponsorAdapter();
  }
  return activeSponsorService;
}

export const sponsorTracker = new SponsorSessionTracker((batch) => sponsorService().recordEvents(batch));

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      void sponsorTracker.flush();
    }
  });
}

const listeners = new Set<() => void>();
export function subscribeSponsorBundle(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
export function notifySponsorBundleChanged(): void {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(LIVE_CACHE_KEY);
    } catch {
      // Ignore.
    }
  }
  for (const cb of listeners) cb();
}
