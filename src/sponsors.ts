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
import { getSupabase, supabaseConfigured, withTimeout } from './supabase';
import { chicagoDateKey as chicagoDayKey, chicagoPeriodKey, type LeaderboardPeriod } from './xp';

export { ENABLE_SPONSORS };

export type SponsorCategory =
  | 'food_dining'
  | 'fuel_convenience'
  | 'farm_creamery'
  | 'local_retail'
  | 'tourism_lodging'
  | 'community_events'
  | 'hardware_ag'
  | 'other_local';

export const SPONSOR_CATEGORY_LABELS: Readonly<Record<SponsorCategory, string>> = {
  food_dining: 'Food, Bakery & Dining',
  fuel_convenience: 'Fuel & Country Store',
  farm_creamery: 'Farmstead & Creamery',
  local_retail: 'Main Street Shop & Mercantile',
  tourism_lodging: 'Scenic Byway & Lodging',
  community_events: 'County Fair & Community',
  hardware_ag: 'Hardware, Feed & Garden',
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

export type SponsorshipPlacement =
  | 'prize_presenter'
  | 'fuel_stop'
  | 'county_postage'
  | 'sponsored_puzzle'
  | 'supporting'
  | 'offer';

export type SponsorSurface =
  | 'home_prize_card'
  | 'ranks_banner'
  | 'victory_footer'
  | 'fuel_stop'
  | 'county_postage'
  | 'sponsored_puzzle'
  | 'winners_wall'
  | 'sponsors_roster'
  | 'offer_sheet';

export type SponsorshipStatus = 'draft' | 'approved' | 'live' | 'ended';

export type OfferUnlockRule = 'any_play' | 'daily_complete' | 'county_complete' | 'sponsored_puzzle';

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
  brandColor: string;
  homeTown: string;
  homeCounty: string;
  placement: SponsorshipPlacement;
  periodKind?: LeaderboardPeriod | null;
  periodKey?: string | null;
  /** Specific county name (e.g. 'Madison County') or null for statewide / adopt-all-counties. */
  county?: string | null;
  startsOn: string; // YYYY-MM-DD (America/Chicago)
  endsOn: string;   // YYYY-MM-DD (America/Chicago)
  status: SponsorshipStatus;
  creative: SponsorshipCreative;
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
  title: string;
  summary: string;
  terms: string;
  unlockRule: OfferUnlockRule;
  unlockCounty?: string | null;
  startsOn: string;
  endsOn: string;
  remainingCodes: number;
  claimedCode?: string | null;
}

export interface LiveSponsorBundle {
  day: string;
  sponsorships: SponsorshipFlight[];
  roster: SponsorPublic[];
  offers: SponsorOffer[];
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
  uniquePlayers: number;
}

export interface SponsorDayBreakdown {
  day: string;
  impressions: number;
  taps: number;
  uniquePlayers: number;
}

export interface SponsorOfferSummary {
  id: string;
  title: string;
  totalCodes: number;
  claimedCount: number;
  redeemedCount: number;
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
  /** Sum of daily unique reach tokens across days in [from..to]. */
  dailyReachSum?: number;
  uniquePlayers: number;
  bySurface: SponsorSurfaceBreakdown[];
  byDay: SponsorDayBreakdown[];
  offers: SponsorOfferSummary[];
  activeBoardPlayers: number;
  boardPopCansEarned: number;
  winners: SponsorWinnerStory[];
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

function normalizeCountyKey(county: string | null | undefined): string {
  if (!county) return '__ALL__';
  const trimmed = county.trim().toLowerCase().replace(/\s+county$/, '');
  return trimmed || '__ALL__';
}

export function dateRangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

/**
 * Checks exclusivity rules across scheduled flights before marking a flight approved/live:
 * - 1 `fuel_stop` sponsor at a time
 * - 1 `prize_presenter` per `(periodKind, periodKey)`
 * - 1 `county_postage` sponsor per specific county (or 1 statewide adopt-all-counties fallback) at a time
 * - 1 `sponsored_puzzle` slot on any overlapping date
 */
export function findSponsorshipConflicts(
  candidate: Pick<
    SponsorshipFlight,
    'id' | 'placement' | 'periodKind' | 'periodKey' | 'county' | 'startsOn' | 'endsOn' | 'status'
  >,
  existing: ReadonlyArray<SponsorshipFlight>,
): SponsorshipFlight[] {
  if (candidate.status !== 'approved' && candidate.status !== 'live') return [];
  return existing.filter((other) => {
    if (other.id === candidate.id) return false;
    if (other.status !== 'approved' && other.status !== 'live') return false;
    if (other.placement !== candidate.placement) return false;

    if (candidate.placement === 'prize_presenter') {
      return (
        Boolean(candidate.periodKind) &&
        candidate.periodKind === other.periodKind &&
        candidate.periodKey === other.periodKey
      );
    }

    if (!dateRangesOverlap(candidate.startsOn, candidate.endsOn, other.startsOn, other.endsOn)) {
      return false;
    }

    if (candidate.placement === 'fuel_stop' || candidate.placement === 'sponsored_puzzle') {
      return true;
    }

    if (candidate.placement === 'county_postage') {
      return normalizeCountyKey(candidate.county) === normalizeCountyKey(other.county);
    }

    return false;
  });
}

export function isFlightLiveOnDay(
  flight: Pick<SponsorshipFlight, 'status' | 'startsOn' | 'endsOn'>,
  chicagoDay: string,
): boolean {
  if (flight.status !== 'approved' && flight.status !== 'live') return false;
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

/* ---------- Surface Resolvers ---------- */

export function resolvePrizePresenter(
  bundle: LiveSponsorBundle | null,
  periodKind: LeaderboardPeriod = 'week',
  nowMs = Date.now(),
): SponsorshipFlight | null {
  if (!bundle) return null;
  const day = chicagoDayKey(nowMs);
  const key = chicagoPeriodKey(periodKind, nowMs);
  return (
    bundle.sponsorships.find(
      (s) =>
        s.placement === 'prize_presenter' &&
        isFlightLiveOnDay(s, day) &&
        (!s.periodKind || (s.periodKind === periodKind && (!s.periodKey || s.periodKey === key))),
    ) ?? null
  );
}

export function resolveFuelStopSponsor(bundle: LiveSponsorBundle | null, nowMs = Date.now()): SponsorshipFlight | null {
  if (!bundle) return null;
  const day = chicagoDayKey(nowMs);
  return bundle.sponsorships.find((s) => s.placement === 'fuel_stop' && isFlightLiveOnDay(s, day)) ?? null;
}

/**
 * Resolves a County Complete postcard postage sponsor:
 * 1. Exact county sponsor (e.g. 'Madison County') if active
 * 2. Statewide adopt-all-counties sponsor (`county === null`) if active
 * 3. `null` (renders nothing)
 */
export function resolveCountyPostageSponsor(
  bundle: LiveSponsorBundle | null,
  countyName: string,
  nowMs = Date.now(),
): SponsorshipFlight | null {
  if (!bundle) return null;
  const day = chicagoDayKey(nowMs);
  const normalized = normalizeCountyKey(countyName);
  const live = bundle.sponsorships.filter((s) => s.placement === 'county_postage' && isFlightLiveOnDay(s, day));
  const exact = live.find((s) => s.county && normalizeCountyKey(s.county) === normalized);
  if (exact) return exact;
  return live.find((s) => !s.county) ?? null;
}

export function resolveSponsoredPuzzleFlight(
  bundle: LiveSponsorBundle | null,
  puzzleDay: string,
): SponsorshipFlight | null {
  if (!bundle) return null;
  return (
    bundle.sponsorships.find((s) => s.placement === 'sponsored_puzzle' && isFlightLiveOnDay(s, puzzleDay)) ?? null
  );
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

/* ---------- Session Impression Dedupe & Event Batcher ---------- */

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
    if (!sponsorshipId) return false;
    const key = `${sponsorshipId}:${surface}`;
    if (this.impressed.has(key)) return false;
    this.impressed.add(key);
    this.enqueue({ sponsorshipId, surface, kind: 'impression' });
    return true;
  }

  recordTap(sponsorshipId: string, surface: SponsorSurface): void {
    if (!sponsorshipId) return;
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
  const subject = encodeURIComponent(`Sponsoring ${APP_NAME}`);
  const body = encodeURIComponent(
    `Hi ${APP_NAME} team,\n\nOur local business is interested in sponsoring a Monthly Prize, Fuel Stop, or County Postcard!\n\nBusiness name:\nTown / county & state:\nPackage of interest:\n`,
  );
  return `mailto:sponsors@postcardsfromthemidwest.com?subject=${subject}&body=${body}`;
}

/* ---------- CSV Formatter for Monthly Sponsor Proof-of-Performance Report ---------- */

function csvCell(val: string | number | null | undefined): string {
  const str = String(val ?? '');
  return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

export function formatSponsorReportCsv(report: SponsorMonthlyReport): string {
  const lines: string[] = [
    [`${APP_NAME} — Sponsor Proof-of-Performance Report`].map(csvCell).join(','),
    ['Sponsor', report.sponsor.name, 'Category', SPONSOR_CATEGORY_LABELS[report.sponsor.category]].map(csvCell).join(','),
    ['Window (America/Chicago)', `${report.from} to ${report.to}`].map(csvCell).join(','),
    [
      'Total Impressions',
      report.impressions,
      'Total Taps',
      report.taps,
      'CTR (%)',
      report.ctrPct,
      'Summed Daily Reach',
      report.dailyReachSum ?? report.uniquePlayers,
    ]
      .map(csvCell)
      .join(','),
    ['Active Prize Board Players', report.activeBoardPlayers, 'Board Pop Cans Earned', report.boardPopCansEarned]
      .map(csvCell)
      .join(','),
    '',
    ['Placement Surface', 'Impressions', 'Taps', 'CTR (%)', 'Unique Players'].map(csvCell).join(','),
    ...report.bySurface.map((row) =>
      [
        row.surface,
        row.impressions,
        row.taps,
        row.impressions > 0 ? ((row.taps * 100) / row.impressions).toFixed(2) : '0.00',
        row.uniquePlayers,
      ]
        .map(csvCell)
        .join(','),
    ),
    '',
    ['Date (CT)', 'Impressions', 'Taps', 'Unique Players'].map(csvCell).join(','),
    ...report.byDay.map((row) => [row.day, row.impressions, row.taps, row.uniquePlayers].map(csvCell).join(',')),
    '',
    ['In-Store Offer', 'Total Codes', 'Claimed', 'Redeemed'].map(csvCell).join(','),
    ...report.offers.map((o) => [o.title, o.totalCodes, o.claimedCount, o.redeemedCount].map(csvCell).join(',')),
    '',
    ['Sponsored Prize Period', 'Key', 'Prize', 'Winner', 'County', 'Pop Cans', 'Status'].map(csvCell).join(','),
    ...report.winners.map((w) =>
      [w.periodKind, w.periodKey, w.prizeTitle, w.handle, w.homeCounty, w.countedXp, w.status].map(csvCell).join(','),
    ),
  ];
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
  title: string;
  summary: string;
  terms: string;
  unlockRule: OfferUnlockRule;
  unlockCounty?: string | null;
  startsOn: string;
  endsOn: string;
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
      title: 'Free Warm Cinnamon Roll or Large Fountain Pop',
      summary: 'Show your single-use neighbor code at any participating Iowa Crossroads Country Stop counter.',
      terms: 'Valid at participating Iowa locations only. No purchase necessary. Limit 1 code per player while supplies last.',
      unlockRule: 'any_play',
      unlockCounty: null,
      startsOn: startWindow,
      endsOn: endWindow,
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
      title: 'Free Single Waffle Cone Scoop in Decorah',
      summary: 'Earned by completing any Weekly Puzzle — redeemable at the Heartland Creamery farm store.',
      terms: 'Valid at Heartland Farm & Creamery (Decorah, IA). No purchase required. One per neighbor.',
      unlockRule: 'daily_complete',
      unlockCounty: null,
      startsOn: startWindow,
      endsOn: endWindow,
      active: true,
      codes: [
        { code: 'CURD-CONE-1104', claimedAt: shiftDays(today, -4), redeemedAt: shiftDays(today, -1) },
        { code: 'CURD-CONE-2289' },
        { code: 'CURD-CONE-3341' },
        { code: 'CURD-CONE-4490' },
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

function readClaimedDevOffers(): Record<string, { code: string; claimedAt: string }> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}:my-offer-claims:v1`);
    return raw ? (JSON.parse(raw) as Record<string, { code: string; claimedAt: string }>) : {};
  } catch {
    return {};
  }
}

function writeClaimedDevOffers(claims: Record<string, { code: string; claimedAt: string }>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(`${STORAGE_PREFIX}:my-offer-claims:v1`, JSON.stringify(claims));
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

  const myClaims = readClaimedDevOffers();
  const bySponsor = new Map(store.sponsors.map((s) => [s.id, s]));
  const offers: SponsorOffer[] = store.offers
    .filter((o) => o.active && clearedIds.has(o.sponsorId) && day >= o.startsOn && day <= o.endsOn)
    .map((o) => {
      const sp = bySponsor.get(o.sponsorId)!;
      const remaining = o.codes.filter((c) => !c.claimedAt).length;
      return {
        id: o.id,
        sponsorId: o.sponsorId,
        sponsorshipId: o.sponsorshipId ?? null,
        sponsorName: sp.name,
        sponsorTagline: sp.tagline,
        sponsorLogoUrl: sp.logoUrl,
        sponsorUrl: sp.websiteUrl,
        brandColor: sp.brandColor,
        title: o.title,
        summary: o.summary,
        terms: o.terms,
        unlockRule: o.unlockRule,
        unlockCounty: o.unlockCounty ?? null,
        startsOn: o.startsOn,
        endsOn: o.endsOn,
        remainingCodes: remaining,
        claimedCode: myClaims[o.id]?.code ?? null,
      };
    });

  return { day, sponsorships, roster, offers };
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
    const myClaims = readClaimedDevOffers();
    if (myClaims[offerId]) {
      return { offerId, ...myClaims[offerId] };
    }
    const store = readDevSponsorStore();
    const offer = store.offers.find((o) => o.id === offerId && o.active);
    if (!offer) throw new Error('This sponsor offer is no longer active.');
    const openCode = offer.codes.find((c) => !c.claimedAt);
    if (!openCode) throw new Error('All codes for this offer have been claimed!');
    const claimedAt = new Date().toISOString();
    openCode.claimedAt = claimedAt;
    writeDevSponsorStore(store);
    myClaims[offerId] = { code: openCode.code, claimedAt };
    writeClaimedDevOffers(myClaims);
    return { offerId, code: openCode.code, claimedAt };
  }
}

export function emptyLiveSponsorBundle(nowMs = Date.now()): LiveSponsorBundle {
  return {
    day: chicagoDayKey(nowMs),
    sponsorships: [],
    roster: [],
    offers: [],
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
      };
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
    const supabase = await getSupabase();
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) {
      await supabase.auth.signInAnonymously();
    }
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

export function sponsorService(): SponsorService {
  if (!activeSponsorService) {
    activeSponsorService = supabaseConfigured
      ? new SupabaseSponsorAdapter()
      : import.meta.env?.DEV !== false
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
