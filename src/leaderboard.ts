/*
 * Sponsored Prize Leaderboards & Pop Cans sync service.
 *
 * Follows the same adapter contract pattern as src/submissions.ts:
 * - SupabaseLeaderboardAdapter: anonymous auth, profile RPC, Edge Function `award-xp` sync, `leaderboard` RPC,
 *   winner prize claim RPC, and Level Studio admin management + deterministic replay verification.
 * - LocalMockLeaderboardAdapter: realistic Iowa neighbor standings persisted on-device when Supabase is not
 *   configured, so the full Ranks tab, enrollment, daily cap, sponsor banners, winner claims, and Studio Prizes
 *   tab can be exercised offline during development.
 */
import { STORAGE_PREFIX } from './brand';
import { getDeviceInstallHash, requestIntegrityToken } from './integrity';
import {
  acknowledgeSyncedXpEvents,
  lifetimeClearStats,
  periodTally,
  settleXpPeriods,
  type LeaderboardProfile,
  type Progress,
} from './progress';
import { sponsorTracker } from './sponsors';
import { getSupabase, supabaseConfigured, withTimeout } from './supabase';
import {
  chicagoPeriodKey,
  compareLeaderboardStanding,
  DAILY_COUNTED_CAP,
  periodResetInfo,
  validateHandle,
  type LeaderboardPeriod,
  type LeaderboardScope,
} from './xp';

export interface SelfFundedPrize {
  amountLabel: string;
  arvUsd: number;
  title: string;
  prizeDescription: string;
  resetDate: string;
}

/** Edit this to change the prize text shown on the Ranks tab and in the Official Rules while sponsors are off. */
export const SELF_FUNDED_PRIZES: Record<LeaderboardPeriod, SelfFundedPrize> = {
  week: {
    amountLabel: '$50',
    arvUsd: 50,
    title: '$50 Weekly Cash Prize',
    prizeDescription:
      'The #1 eligible player of the week on the Iowa 18+ Prize Board wins $50 cash (4-week winner cooldown applies).',
    resetDate: 'Resets Monday 12:00 AM (CT)',
  },
  month: {
    amountLabel: '$100',
    arvUsd: 100,
    title: '$100 Monthly Cash Prize',
    prizeDescription:
      'The #1 eligible player of the month on the Iowa 18+ Prize Board wins $100 cash (60-day winner cooldown applies).',
    resetDate: 'Resets the 1st of every month (CT)',
  },
  year: {
    amountLabel: '$1,000',
    arvUsd: 1000,
    title: '$1,000 Yearly Grand Prize',
    prizeDescription:
      'The #1 eligible player of the year on the Iowa 18+ Prize Board wins our $1,000 End-of-Year Cash Grand Prize.',
    resetDate: 'Resets January 1 (CT)',
  },
};

export interface SponsorPrize {
  id: string;
  periodKind: LeaderboardPeriod;
  periodKey: string;
  sponsorId?: string;
  sponsorshipId?: string;
  sponsorName: string;
  sponsorTagline: string;
  sponsorUrl?: string;
  title: string;
  description: string;
  arvUsd: number;
  imageUrl?: string;
  rulesUrl?: string;
  bannerImpressions?: number;
  bannerTaps?: number;
}

export interface LeaderboardEntry {
  rank: number;
  playerId: string;
  handle: string;
  homeCounty: string;
  prizeEligible: boolean;
  countedXp: number;
  threeStarClears: number;
  cleanDailyCount: number;
  cleanDailyTotalMs: number;
  levelsCleared: number;
  totalClearSeconds: number;
  playDays: number;
  reachedAt: string;
  hasSupporterPass?: boolean;
  prizeCooldownUntil?: string | null;
  isMe?: boolean;
}

export interface LeaderboardSnapshot {
  period: LeaderboardPeriod;
  periodKey: string;
  scope: LeaderboardScope;
  resetsAtMs: number;
  prize: SponsorPrize | null;
  rows: LeaderboardEntry[];
  me: LeaderboardEntry | null;
  todayCountedXp: number;
  dailyCap: number;
  isOfflinePreview: boolean;
}

export type PrizeAwardStatus =
  | 'pending_review'
  | 'notified'
  | 'claimed'
  | 'shipped'
  | 'forfeited'
  | 'disqualified';

export type PrizePayoutMethod = 'check' | 'venmo' | 'paypal' | 'zelle' | 'shipped';

export interface PrivatePrizeContact {
  contactEmail: string;
  socialHandle: string;
  publicityConsent: boolean;
}

export interface PrizeAward {
  id: string;
  periodKind: LeaderboardPeriod;
  periodKey: string;
  playerId: string;
  playerHandle?: string;
  homeCounty?: string;
  rankFinished: number;
  countedXp: number;
  status: PrizeAwardStatus;
  prizeTitle: string;
  sponsorName: string;
  arvUsd: number;
  claimDeadline?: string | null;
  claimedAt?: string | null;
  shippedAt?: string | null;
  trackingNote?: string | null;
  recipientName?: string | null;
  recipientEmail?: string | null;
  shippingCity?: string | null;
  shippingState?: string | null;
  shippingZip?: string | null;
  showcaseOk?: boolean;
  payoutMethod?: PrizePayoutMethod | null;
  payoutHandle?: string | null;
  socialHandle?: string | null;
  sharePledge?: boolean;
}

export interface WinnersWallEntry {
  id: string;
  periodKind: LeaderboardPeriod;
  periodKey: string;
  handle: string;
  homeCounty: string;
  prizeTitle: string;
  sponsorName: string;
  countedXp: number;
  awardedAt: string;
}

export interface PrizeClaimInput {
  awardId: string;
  recipientName: string;
  recipientEmail: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  zip: string;
  attestedIowa18: true;
  showcaseOk: true;
  payoutMethod: PrizePayoutMethod;
  payoutHandle?: string;
  socialHandle?: string;
  sharePledge?: boolean;
}

export interface AnomalyFlag {
  id: number;
  createdAt: string;
  playerId: string;
  handle: string;
  severity: 'warn' | 'high';
  kind: string;
  detail: string;
  resolved: boolean;
}

export interface CandidateProofAudit {
  playerId: string;
  handle: string;
  totalChecked: number;
  verifiedCount: number;
  failedReasons: string[];
}

export interface LeaderboardService {
  fetchBoard(period: LeaderboardPeriod, scope: LeaderboardScope, progress: Progress): Promise<LeaderboardSnapshot>;
  joinOrUpdateProfile(
    input: {
      handle: string;
      homeCounty: string;
      age13Confirmed: boolean;
      prizeEligibleIowa18: boolean;
      contactEmail?: string;
      publicityConsent?: boolean;
      socialHandle?: string;
    },
    progress: Progress,
  ): Promise<LeaderboardProfile>;
  getMyPrivateContact?(progress: Progress): Promise<PrivatePrizeContact | null>;
  syncPendingXp(progress: Progress): Promise<Progress>;
  syncSupporterPass?(active: boolean, progress: Progress): Promise<void>;
  recordBannerMetric(sponsorshipId: string, kind: 'impression' | 'tap'): Promise<void>;
  listMyAwards(progress: Progress): Promise<PrizeAward[]>;
  submitPrizeClaim(input: PrizeClaimInput): Promise<PrizeAward>;
  fetchWinnersWall(): Promise<WinnersWallEntry[]>;
}

/* ---------- Default Sponsor Prizes (offline dev preview & initial template) ---------- */

function defaultPrizes(now = Date.now()): SponsorPrize[] {
  const wk = chicagoPeriodKey('week', now);
  const mo = chicagoPeriodKey('month', now);
  const yr = chicagoPeriodKey('year', now);
  return [
    {
      id: `dev-prize-week-${wk}`,
      periodKind: 'week',
      periodKey: wk,
      sponsorName: 'Heartland Farm & Creamery',
      sponsorTagline: 'Proudly crafted in small-town Iowa',
      title: 'Iowa Sweet Corn & Cheese Curd Box',
      description: 'Assorted Iowa creamery cheddar curds, honey butter, and a ceramic barn mug shipped to your door.',
      arvUsd: 45,
      bannerImpressions: 142,
      bannerTaps: 19,
    },
    {
      id: `dev-prize-month-${mo}`,
      periodKind: 'month',
      periodKey: mo,
      sponsorName: 'Prairie Heritage Goods',
      sponsorTagline: 'Supporting 99 counties of makers',
      title: 'Hand-Painted Barn Quilt & State Fair Basket',
      description: '2x2ft cedar barn quilt plaque plus artisan Iowa jam, popcorn, and roast coffee.',
      arvUsd: 150,
      bannerImpressions: 418,
      bannerTaps: 54,
    },
    {
      id: `dev-prize-year-${yr}`,
      periodKind: 'year',
      periodKey: yr,
      sponsorName: 'Visit Iowa Backroads Collective',
      sponsorTagline: 'Explore every scenic byway',
      title: 'Ultimate 99-County Weekend Getaway Package',
      description: 'Two-night historic Iowa cabin stay, scenic byway dining gift cards, and custom framed postcard set.',
      arvUsd: 550,
      bannerImpressions: 1290,
      bannerTaps: 164,
    },
  ];
}

const MOCK_NEIGHBORS: ReadonlyArray<{
  id: string;
  handle: string;
  county: string;
  eligible: boolean;
  weekBase: number;
  monthBase: number;
  yearBase: number;
  stars: number;
  days: number;
}> = [
  { id: 'n-1', handle: 'BarnQuiltBeth', county: 'Madison County', eligible: true, weekBase: 2840, monthBase: 8920, yearBase: 34200, stars: 16, days: 5 },
  { id: 'n-2', handle: 'PrairieTractorCy', county: 'Story County', eligible: true, weekBase: 2610, monthBase: 8450, yearBase: 31800, stars: 14, days: 5 },
  { id: 'n-3', handle: 'MorelSpotter51', county: 'Allamakee County', eligible: true, weekBase: 2290, monthBase: 7610, yearBase: 28950, stars: 12, days: 4 },
  { id: 'n-4', handle: 'TulipTimeJan', county: 'Marion County', eligible: true, weekBase: 1980, monthBase: 6940, yearBase: 25400, stars: 11, days: 4 },
  { id: 'n-5', handle: 'DriftlessDan', county: 'Winneshiek County', eligible: true, weekBase: 1740, monthBase: 6120, yearBase: 22100, stars: 9, days: 4 },
  { id: 'n-6', handle: 'ChiTownRoadTrip', county: 'Outside Iowa', eligible: false, weekBase: 1650, monthBase: 5880, yearBase: 19700, stars: 9, days: 3 },
  { id: 'n-7', handle: 'HighTrestleMeg', county: 'Boone County', eligible: true, weekBase: 1420, monthBase: 5190, yearBase: 18450, stars: 8, days: 3 },
  { id: 'n-8', handle: 'OkobojiBreeze', county: 'Dickinson County', eligible: true, weekBase: 1190, monthBase: 4620, yearBase: 16200, stars: 7, days: 3 },
  { id: 'n-9', handle: 'GrottoBuilderEd', county: 'Kossuth County', eligible: true, weekBase: 940, monthBase: 3810, yearBase: 13900, stars: 6, days: 2 },
  { id: 'n-10', handle: 'OmahaWeekend', county: 'Outside Iowa', eligible: false, weekBase: 810, monthBase: 3290, yearBase: 11400, stars: 5, days: 2 },
  { id: 'n-11', handle: 'SweetCornSam', county: 'Polk County', eligible: true, weekBase: 640, monthBase: 2740, yearBase: 9850, stars: 4, days: 2 },
  { id: 'n-12', handle: 'CoveredBridgeJo', county: 'Warren County', eligible: true, weekBase: 410, monthBase: 1920, yearBase: 7300, stars: 3, days: 1 },
];

interface DevLeaderboardStore {
  prizes: SponsorPrize[];
  awards: PrizeAward[];
  flags: AnomalyFlag[];
  privateContact?: PrivatePrizeContact | null;
}

const DEV_STORE_KEY = `${STORAGE_PREFIX}:leaderboard-dev:v1`;

function readDevStore(): DevLeaderboardStore {
  try {
    const raw = JSON.parse(localStorage.getItem(DEV_STORE_KEY) ?? 'null') as Partial<DevLeaderboardStore> | null;
    const defaults = defaultPrizes();
    const savedPrizes = Array.isArray(raw?.prizes) ? raw!.prizes : [];
    const mergedPrizes = [...savedPrizes];
    for (const def of defaults) {
      if (!mergedPrizes.some((p) => p.periodKind === def.periodKind && p.periodKey === def.periodKey)) {
        mergedPrizes.push(def);
      }
    }
    return {
      prizes: mergedPrizes,
      awards: Array.isArray(raw?.awards) ? raw!.awards : [],
      flags: Array.isArray(raw?.flags) ? raw!.flags : [],
      privateContact: raw?.privateContact ?? null,
    };
  } catch {
    return { prizes: defaultPrizes(), awards: [], flags: [], privateContact: null };
  }
}

function writeDevStore(store: DevLeaderboardStore): void {
  try {
    localStorage.setItem(DEV_STORE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota issues.
  }
}

/* ---------- Offline / Dev Stand-In Adapter ---------- */

export class LocalMockLeaderboardAdapter implements LeaderboardService {
  private buildRows(period: LeaderboardPeriod, scope: LeaderboardScope, progress: Progress): {
    rows: LeaderboardEntry[];
    me: LeaderboardEntry | null;
  } {
    const settled = settleXpPeriods(progress);
    const tally = periodTally(settled, period);
    const profile = settled.leaderboardProfile;

    const rawEntries: Omit<LeaderboardEntry, 'rank'>[] = MOCK_NEIGHBORS.filter(
      (n) => scope !== 'prize' || n.eligible,
    ).map((n, index) => {
      const countedXp = period === 'week' ? n.weekBase : period === 'month' ? n.monthBase : n.yearBase;
      const threeStarClears = period === 'week' ? n.stars : period === 'month' ? n.stars * 3 : n.stars * 10;
      const cleanDailyCount = period === 'week' ? Math.min(7, n.days) : period === 'month' ? n.days * 3 : n.days * 12;
      const avgMs = 24_500 + index * 1_650;
      const levelsCleared = Math.max(threeStarClears, Math.round(countedXp / 130));
      const avgLevelSec = 41 + (index % 5) * 4;
      return {
        playerId: n.id,
        handle: n.handle,
        homeCounty: n.county,
        prizeEligible: n.eligible,
        countedXp,
        threeStarClears,
        cleanDailyCount,
        cleanDailyTotalMs: cleanDailyCount * avgMs,
        levelsCleared,
        totalClearSeconds: levelsCleared * avgLevelSec,
        playDays: period === 'week' ? n.days : period === 'month' ? n.days * 4 : n.days * 16,
        reachedAt: new Date(Date.now() - (index + 2) * 3_600_000).toISOString(),
        hasSupporterPass: index === 0 || index === 3,
        prizeCooldownUntil: null,
      };
    });

    if (profile && (scope !== 'prize' || profile.prizeEligibleIowa18)) {
      const fallbackStats =
        tally.totalClearSeconds === 0 && tally.countedXp > 0 ? lifetimeClearStats(settled) : null;
      rawEntries.push({
        playerId: profile.playerId ?? 'local-me',
        handle: profile.handle,
        homeCounty: profile.homeCounty,
        prizeEligible: profile.prizeEligibleIowa18,
        countedXp: tally.countedXp,
        threeStarClears: tally.threeStarClears,
        cleanDailyCount: tally.cleanDailyCount,
        cleanDailyTotalMs: tally.cleanDailyTotalMs,
        levelsCleared: fallbackStats ? fallbackStats.levelsCleared : tally.levelsCleared,
        totalClearSeconds: fallbackStats ? fallbackStats.totalClearSeconds : tally.totalClearSeconds,
        playDays: tally.playDays.length,
        reachedAt: tally.reachedAt,
        hasSupporterPass: settled.hasSupporterPass,
        prizeCooldownUntil: null,
        isMe: true,
      });
    }

    rawEntries.sort(compareLeaderboardStanding);
    const ranked: LeaderboardEntry[] = rawEntries.map((entry, idx) => ({ ...entry, rank: idx + 1 }));
    const me = ranked.find((r) => r.isMe) ?? null;
    return { rows: ranked.slice(0, 100), me };
  }

  async fetchBoard(period: LeaderboardPeriod, scope: LeaderboardScope, progress: Progress): Promise<LeaderboardSnapshot> {
    const reset = periodResetInfo(period);
    const settled = settleXpPeriods(progress);
    const store = readDevStore();
    const prize = store.prizes.find((p) => p.periodKind === period && p.periodKey === reset.periodKey) ?? null;
    const { rows, me } = this.buildRows(period, scope, settled);
    return {
      period,
      periodKey: reset.periodKey,
      scope,
      resetsAtMs: reset.resetsAtMs,
      prize,
      rows,
      me,
      todayCountedXp: settled.xpCountedToday,
      dailyCap: DAILY_COUNTED_CAP,
      isOfflinePreview: true,
    };
  }

  async joinOrUpdateProfile(
    input: {
      handle: string;
      homeCounty: string;
      age13Confirmed: boolean;
      prizeEligibleIowa18: boolean;
      contactEmail?: string;
      publicityConsent?: boolean;
      socialHandle?: string;
    },
    progress: Progress,
  ): Promise<LeaderboardProfile> {
    if (!input.age13Confirmed) throw new Error('You must be 13 or older to join the public leaderboard.');
    const checked = validateHandle(input.handle);
    if (!checked.ok) throw new Error(checked.reason);
    const taken = MOCK_NEIGHBORS.some((n) => n.handle.toLowerCase() === checked.handle.toLowerCase());
    if (taken) throw new Error('That handle is already taken by another neighbor.');
    const county = input.homeCounty || 'Outside Iowa';
    const eligible = Boolean(input.prizeEligibleIowa18) && county !== 'Outside Iowa';
    const cleanEmail = input.contactEmail?.trim() ?? '';
    if (eligible && cleanEmail) {
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
        throw new Error('Please enter a valid contact email address.');
      }
      const store = readDevStore();
      store.privateContact = {
        contactEmail: cleanEmail,
        socialHandle: input.socialHandle?.trim().slice(0, 80) ?? '',
        publicityConsent: Boolean(input.publicityConsent),
      };
      writeDevStore(store);
    }
    return {
      playerId: progress.leaderboardProfile?.playerId ?? 'local-me',
      handle: checked.handle,
      homeCounty: county,
      age13Confirmed: true,
      prizeEligibleIowa18: eligible,
      joinedAt: progress.leaderboardProfile?.joinedAt ?? new Date().toISOString(),
    };
  }

  async getMyPrivateContact(): Promise<PrivatePrizeContact | null> {
    return readDevStore().privateContact ?? null;
  }

  async syncPendingXp(progress: Progress): Promise<Progress> {
    // Offline mode keeps pending events ready for Supabase if connected later.
    return settleXpPeriods(progress);
  }

  async syncSupporterPass(): Promise<void> {
    boardCache.clear();
  }

  async recordBannerMetric(prizeId: string, kind: 'impression' | 'tap'): Promise<void> {
    const store = readDevStore();
    const target = store.prizes.find((p) => p.id === prizeId);
    if (!target) return;
    if (kind === 'impression') target.bannerImpressions = (target.bannerImpressions ?? 0) + 1;
    else target.bannerTaps = (target.bannerTaps ?? 0) + 1;
    writeDevStore(store);
  }

  async listMyAwards(progress: Progress): Promise<PrizeAward[]> {
    const myId = progress.leaderboardProfile?.playerId ?? 'local-me';
    return readDevStore().awards.filter((a) => a.playerId === myId);
  }

  async submitPrizeClaim(input: PrizeClaimInput): Promise<PrizeAward> {
    if (!input.attestedIowa18) throw new Error('You must confirm you are 18+ and live in Iowa.');
    if (!input.showcaseOk) throw new Error('Publicity release consent is required to claim a prize.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(input.recipientEmail.trim())) {
      throw new Error('Please enter a valid email address so we can confirm your prize.');
    }
    if (['venmo', 'paypal', 'zelle'].includes(input.payoutMethod) && (input.payoutHandle?.trim().length ?? 0) < 2) {
      throw new Error('Please enter your Venmo, PayPal, or Zelle handle/email for cash payout.');
    }
    if (!['IA', 'IOWA'].includes(input.state.trim().toUpperCase())) {
      throw new Error('Prize residency & mailing addresses must be in Iowa (IA).');
    }
    if (!/^(50|51|52)\d{3}(-\d{4})?$/.test(input.zip.trim())) {
      throw new Error('Enter a valid 5-digit Iowa ZIP code (50xxx–52xxx).');
    }
    const store = readDevStore();
    const award = store.awards.find((a) => a.id === input.awardId);
    if (!award || award.status !== 'notified') throw new Error('This prize claim is no longer active.');
    award.status = 'claimed';
    award.claimedAt = new Date().toISOString();
    award.recipientName = input.recipientName.trim();
    award.recipientEmail = input.recipientEmail.trim();
    award.shippingCity = input.city.trim();
    award.shippingState = 'IA';
    award.shippingZip = input.zip.trim();
    award.showcaseOk = true;
    award.payoutMethod = input.payoutMethod;
    award.payoutHandle = input.payoutHandle?.trim() || null;
    award.socialHandle = input.socialHandle?.trim() || null;
    award.sharePledge = Boolean(input.sharePledge);
    store.privateContact = {
      contactEmail: input.recipientEmail.trim(),
      socialHandle: input.socialHandle?.trim() || store.privateContact?.socialHandle || '',
      publicityConsent: true,
    };
    writeDevStore(store);
    return { ...award };
  }

  async fetchWinnersWall(): Promise<WinnersWallEntry[]> {
    const store = readDevStore();
    const claimedOptIns: WinnersWallEntry[] = store.awards
      .filter((a) => (a.status === 'claimed' || a.status === 'shipped') && a.showcaseOk)
      .map((a) => ({
        id: a.id,
        periodKind: a.periodKind,
        periodKey: a.periodKey,
        handle: a.playerHandle ?? 'IowaNeighbor',
        homeCounty: a.homeCounty ?? 'Polk County',
        prizeTitle: a.prizeTitle,
        sponsorName: a.sponsorName,
        countedXp: a.countedXp,
        awardedAt: a.shippedAt ?? a.claimedAt ?? new Date().toISOString(),
      }));
    const demoPastWinners: WinnersWallEntry[] = [
      {
        id: 'wall-demo-1',
        periodKind: 'week',
        periodKey: '2026-11-02',
        handle: 'BarnQuiltBeth',
        homeCounty: 'Madison County',
        prizeTitle: 'Iowa Sweet Corn & Cheese Curd Box',
        sponsorName: 'Heartland Farm & Creamery',
        countedXp: 3180,
        awardedAt: '2026-11-10T15:00:00Z',
      },
      {
        id: 'wall-demo-2',
        periodKind: 'month',
        periodKey: '2026-10',
        handle: 'PrairieTractorCy',
        homeCounty: 'Story County',
        prizeTitle: 'Hand-Painted Barn Quilt & Artisan Basket',
        sponsorName: 'Prairie Heritage Goods',
        countedXp: 11420,
        awardedAt: '2026-11-02T17:00:00Z',
      },
    ];
    return [...claimedOptIns, ...demoPastWinners];
  }
}

class EmptyLeaderboardAdapter implements LeaderboardService {
  async fetchBoard(period: LeaderboardPeriod, scope: LeaderboardScope, progress: Progress): Promise<LeaderboardSnapshot> {
    const reset = periodResetInfo(period);
    return {
      period,
      periodKey: reset.periodKey,
      scope,
      resetsAtMs: reset.resetsAtMs,
      prize: null,
      rows: [],
      me: null,
      todayCountedXp: progress.xpCountedToday,
      dailyCap: DAILY_COUNTED_CAP,
      isOfflinePreview: true,
    };
  }
  async joinOrUpdateProfile(): Promise<LeaderboardProfile> {
    throw new Error('Live leaderboards are currently unavailable offline.');
  }
  async syncPendingXp(progress: Progress): Promise<Progress> {
    return settleXpPeriods(progress);
  }
  async syncSupporterPass(): Promise<void> {}
  async recordBannerMetric(): Promise<void> {}
  async listMyAwards(): Promise<PrizeAward[]> {
    return [];
  }
  async submitPrizeClaim(): Promise<PrizeAward> {
    throw new Error('Prize claims require an active internet connection.');
  }
  async fetchWinnersWall(): Promise<WinnersWallEntry[]> {
    return [];
  }
}

/* ---------- Live Supabase Adapter ---------- */

const boardCache = new Map<string, { at: number; data: LeaderboardSnapshot }>();
const BOARD_CACHE_TTL_MS = 15_000;

export class SupabaseLeaderboardAdapter implements LeaderboardService {
  private async ensureAnonymousSession(): Promise<string> {
    const supabase = await getSupabase();
    const { data: existing } = await supabase.auth.getSession();
    if (existing.session?.user) return existing.session.user.id;
    const { data, error } = await withTimeout(supabase.auth.signInAnonymously());
    if (error || !data.user) {
      throw new Error(error?.message ?? 'Could not create an anonymous leaderboard session.');
    }
    return data.user.id;
  }

  async joinOrUpdateProfile(
    input: {
      handle: string;
      homeCounty: string;
      age13Confirmed: boolean;
      prizeEligibleIowa18: boolean;
      contactEmail?: string;
      publicityConsent?: boolean;
      socialHandle?: string;
    },
    progress: Progress,
  ): Promise<LeaderboardProfile> {
    const checked = validateHandle(input.handle);
    if (!checked.ok) throw new Error(checked.reason);
    const uid = await this.ensureAnonymousSession();
    const supabase = await getSupabase();

    if (input.prizeEligibleIowa18) {
      const token = await requestIntegrityToken(`enroll:${uid}`);
      if (token) {
        await supabase.functions.invoke('verify-integrity', { body: { integrityToken: token, requestHash: `enroll:${uid}` } }).catch(() => undefined);
      }
    }

    const { data, error } = await withTimeout(
      supabase.rpc('upsert_player_profile', {
        p_handle: checked.handle,
        p_home_county: input.homeCounty || 'Outside Iowa',
        p_age_13: input.age13Confirmed,
        p_prize_eligible: input.prizeEligibleIowa18,
        p_has_supporter_pass: progress.hasSupporterPass,
        p_contact_email: input.contactEmail?.trim() || null,
        p_publicity_consent: Boolean(input.publicityConsent),
        p_social_handle: input.socialHandle?.trim() || null,
      }),
    );
    if (error) throw new Error(error.message);
    boardCache.clear();
    const row = data as { id: string; handle: string; home_county: string; prize_eligible: boolean; created_at: string };
    return {
      playerId: row.id,
      handle: row.handle,
      homeCounty: row.home_county,
      age13Confirmed: true,
      prizeEligibleIowa18: row.prize_eligible,
      joinedAt: row.created_at ?? progress.leaderboardProfile?.joinedAt ?? new Date().toISOString(),
    };
  }

  async getMyPrivateContact(progress: Progress): Promise<PrivatePrizeContact | null> {
    if (!progress.leaderboardProfile) return null;
    try {
      const supabase = await getSupabase();
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session?.user) return null;
      const { data, error } = await withTimeout(supabase.rpc('get_my_private_contact'));
      if (error || !data || typeof data !== 'object') return null;
      const raw = data as Record<string, unknown>;
      return {
        contactEmail: String(raw.contactEmail ?? ''),
        socialHandle: String(raw.socialHandle ?? ''),
        publicityConsent: Boolean(raw.publicityConsent),
      };
    } catch {
      return null;
    }
  }

  async syncPendingXp(progress: Progress): Promise<Progress> {
    const settled = settleXpPeriods(progress);
    if (!settled.leaderboardProfile || settled.pendingXpQueue.length === 0) return settled;
    try {
      await this.ensureAnonymousSession();
      const supabase = await getSupabase();
      const batch = settled.pendingXpQueue.slice(0, 35);
      const { data, error } = await withTimeout(
        supabase.functions.invoke('award-xp', {
          body: { events: batch, deviceHash: getDeviceInstallHash() },
        }),
        12_000,
      );
      if (error || !data) return settled;
      boardCache.clear();
      const payload = data as {
        acceptedIds?: string[];
        totals?: {
          popCans?: number;
          xpCountedToday?: number;
          weekCounted?: number;
          weekLevelsCleared?: number;
          weekClearSeconds?: number;
          monthCounted?: number;
          monthLevelsCleared?: number;
          monthClearSeconds?: number;
          yearCounted?: number;
          yearLevelsCleared?: number;
          yearClearSeconds?: number;
        };
      };
      return acknowledgeSyncedXpEvents(settled, payload.acceptedIds ?? [], payload.totals);
    } catch {
      return settled;
    }
  }

  async syncSupporterPass(active: boolean, progress: Progress): Promise<void> {
    if (!progress.leaderboardProfile) return;
    try {
      await this.ensureAnonymousSession();
      const supabase = await getSupabase();
      await withTimeout(supabase.rpc('set_my_supporter_pass', { p_active: Boolean(active) }), 8_000);
      boardCache.clear();
    } catch {
      // Non-fatal offline/network error.
    }
  }

  async fetchBoard(period: LeaderboardPeriod, scope: LeaderboardScope, progress: Progress): Promise<LeaderboardSnapshot> {
    const cacheKey = `${period}:${scope}:${progress.leaderboardProfile?.handle ?? 'anon'}:${progress.hasSupporterPass ? '1' : '0'}`;
    const cached = boardCache.get(cacheKey);
    if (cached && Date.now() - cached.at < BOARD_CACHE_TTL_MS) return cached.data;

    try {
      const supabase = await getSupabase();
      const { data, error } = await withTimeout(
        supabase.rpc('leaderboard', { p_period: period, p_scope: scope, p_limit: 100 }),
      );
      if (error || !data) throw error ?? new Error('No leaderboard response.');
      const reset = periodResetInfo(period);
      const raw = data as {
        periodKey: string;
        prize: Record<string, unknown> | null;
        rows: Record<string, unknown>[];
        me: Record<string, unknown> | null;
        todayCountedXp: number;
      };
      const settled = settleXpPeriods(progress);
      const localTally =
        period === 'week' ? settled.xpWeek : period === 'month' ? settled.xpMonth : settled.xpYear;
      const lifeStats = lifetimeClearStats(settled);
      const localMeClearStats =
        localTally.totalClearSeconds > 0 ? localTally : lifeStats;
      const mapEntry = (r: Record<string, unknown>, isMe = false): LeaderboardEntry => {
        const serverLevels = Number(r.levels_cleared ?? 0);
        const serverClearSec = Number(r.total_clear_seconds ?? 0);
        const useLocalMeClear = isMe && serverClearSec === 0 && localMeClearStats.totalClearSeconds > 0;
        return {
          rank: Number(r.rank),
          playerId: String(r.player_id),
          handle: String(r.handle),
          homeCounty: String(r.home_county),
          prizeEligible: Boolean(r.prize_eligible),
          countedXp: Number(r.counted_xp),
          threeStarClears: Number(r.three_star_clears ?? 0),
          cleanDailyCount: Number(r.clean_daily_count ?? 0),
          cleanDailyTotalMs: Number(r.clean_daily_total_ms ?? 0),
          levelsCleared: useLocalMeClear
            ? localMeClearStats.levelsCleared
            : isMe
              ? Math.max(serverLevels, localTally.levelsCleared)
              : serverLevels,
          totalClearSeconds: useLocalMeClear
            ? localMeClearStats.totalClearSeconds
            : isMe
              ? Math.max(serverClearSec, localTally.totalClearSeconds)
              : serverClearSec,
          playDays: Number(r.play_days ?? 1),
          reachedAt: String(r.reached_at ?? ''),
          hasSupporterPass: isMe
            ? Boolean(r.has_supporter_pass ?? progress.hasSupporterPass)
            : Boolean(r.has_supporter_pass),
          prizeCooldownUntil: typeof r.prize_cooldown_until === 'string' ? r.prize_cooldown_until : null,
          isMe,
        };
      };
      const meId = raw.me ? String(raw.me.player_id) : progress.leaderboardProfile?.playerId;
      const snapshot: LeaderboardSnapshot = {
        period,
        periodKey: raw.periodKey ?? reset.periodKey,
        scope,
        resetsAtMs: reset.resetsAtMs,
        prize: raw.prize
          ? {
              id: String(raw.prize.id),
              periodKind: period,
              periodKey: String(raw.prize.period_key),
              sponsorId: raw.prize.sponsor_id ? String(raw.prize.sponsor_id) : undefined,
              sponsorshipId: raw.prize.sponsorship_id ? String(raw.prize.sponsorship_id) : undefined,
              sponsorName: String(raw.prize.sponsor_name),
              sponsorTagline: String(raw.prize.sponsor_tagline ?? ''),
              sponsorUrl: raw.prize.sponsor_url ? String(raw.prize.sponsor_url) : undefined,
              title: String(raw.prize.title),
              description: String(raw.prize.description ?? ''),
              arvUsd: Number(raw.prize.arv_usd ?? 0),
              imageUrl: raw.prize.image_url ? String(raw.prize.image_url) : undefined,
              rulesUrl: raw.prize.rules_url ? String(raw.prize.rules_url) : undefined,
              bannerImpressions: Number(raw.prize.banner_impressions ?? 0),
              bannerTaps: Number(raw.prize.banner_taps ?? 0),
            }
          : null,
        rows: (raw.rows ?? []).map((r) => mapEntry(r, String(r.player_id) === meId)),
        me: raw.me ? mapEntry(raw.me, true) : null,
        todayCountedXp: Number(raw.todayCountedXp ?? progress.xpCountedToday),
        dailyCap: DAILY_COUNTED_CAP,
        isOfflinePreview: false,
      };
      boardCache.set(cacheKey, { at: Date.now(), data: snapshot });
      return snapshot;
    } catch {
      if (cached) return { ...cached.data, isOfflinePreview: true };
      const reset = periodResetInfo(period);
      return {
        period,
        periodKey: reset.periodKey,
        scope,
        resetsAtMs: reset.resetsAtMs,
        prize: null,
        rows: [],
        me: null,
        todayCountedXp: progress.xpCountedToday,
        dailyCap: DAILY_COUNTED_CAP,
        isOfflinePreview: true,
      };
    }
  }

  async recordBannerMetric(sponsorshipId: string, kind: 'impression' | 'tap'): Promise<void> {
    if (!sponsorshipId || sponsorshipId.startsWith('dev-') || sponsorshipId.startsWith('fl-')) return;
    if (kind === 'impression') sponsorTracker.recordImpression(sponsorshipId, 'ranks_banner');
    else sponsorTracker.recordTap(sponsorshipId, 'ranks_banner');
  }

  async listMyAwards(progress: Progress): Promise<PrizeAward[]> {
    if (!progress.leaderboardProfile) return [];
    try {
      const supabase = await getSupabase();
      const { data: sessionData } = await supabase.auth.getSession();
      const uid = sessionData.session?.user.id;
      if (!uid) return [];
      const { data, error } = await withTimeout(
        supabase
          .from('prize_awards')
          .select('*, prizes(title, sponsor_name, arv_usd)')
          .eq('player_id', uid)
          .order('created_at', { ascending: false }),
      );
      if (error || !data) return [];
      return (data as Record<string, unknown>[]).map((row) => {
        const pr = (row.prizes ?? {}) as Record<string, unknown>;
        const periodKind = (row.period_kind as LeaderboardPeriod) ?? 'week';
        const fallbackPrize = SELF_FUNDED_PRIZES[periodKind];
        return {
          id: String(row.id),
          periodKind,
          periodKey: String(row.period_key),
          playerId: String(row.player_id),
          rankFinished: Number(row.rank_finished),
          countedXp: Number(row.counted_xp),
          status: row.status as PrizeAwardStatus,
          prizeTitle: String(pr.title ?? fallbackPrize.title),
          sponsorName: String(pr.sponsor_name ?? 'Postcards from Iowa'),
          arvUsd: Number(pr.arv_usd ?? fallbackPrize.arvUsd),
          claimDeadline: row.claim_deadline ? String(row.claim_deadline) : null,
          claimedAt: row.claimed_at ? String(row.claimed_at) : null,
          shippedAt: row.shipped_at ? String(row.shipped_at) : null,
          trackingNote: row.tracking_note ? String(row.tracking_note) : null,
          recipientName: row.recipient_name ? String(row.recipient_name) : null,
          recipientEmail: row.recipient_email ? String(row.recipient_email) : null,
          shippingCity: row.shipping_city ? String(row.shipping_city) : null,
          shippingState: row.shipping_state ? String(row.shipping_state) : null,
          shippingZip: row.shipping_zip ? String(row.shipping_zip) : null,
          showcaseOk: Boolean(row.showcase_ok),
          payoutMethod: (row.payout_method as PrizePayoutMethod | null) ?? null,
          payoutHandle: row.payout_handle ? String(row.payout_handle) : null,
          socialHandle: row.social_handle ? String(row.social_handle) : null,
          sharePledge: Boolean(row.share_pledge),
        };
      });
    } catch {
      return [];
    }
  }

  async submitPrizeClaim(input: PrizeClaimInput): Promise<PrizeAward> {
    const supabase = await getSupabase();
    const token = await requestIntegrityToken(`claim:${input.awardId}`);
    if (token) {
      await supabase.functions
        .invoke('verify-integrity', { body: { integrityToken: token, requestHash: `claim:${input.awardId}` } })
        .catch(() => undefined);
    }
    // Link winner email for account recovery (non-blocking if already linked).
    if (input.recipientEmail.trim()) {
      await supabase.auth.updateUser({ email: input.recipientEmail.trim() }).catch(() => undefined);
    }
    const { data, error } = await withTimeout(
      supabase.rpc('submit_prize_claim', {
        p_award_id: input.awardId,
        p_name: input.recipientName,
        p_email: input.recipientEmail,
        p_line1: input.line1,
        p_line2: input.line2,
        p_city: input.city,
        p_state: input.state,
        p_zip: input.zip,
        p_attested_iowa_18: input.attestedIowa18,
        p_showcase_ok: true,
        p_payout_method: input.payoutMethod,
        p_payout_handle: input.payoutHandle?.trim() ?? '',
        p_social_handle: input.socialHandle?.trim() ?? '',
        p_share_pledge: Boolean(input.sharePledge),
      }),
    );
    if (error || !data) throw new Error(error?.message ?? 'Could not submit prize claim.');
    const row = data as Record<string, unknown>;
    const periodKind = (row.period_kind as LeaderboardPeriod) ?? 'week';
    const fallbackPrize = SELF_FUNDED_PRIZES[periodKind];
    return {
      id: String(row.id),
      periodKind,
      periodKey: String(row.period_key),
      playerId: String(row.player_id),
      rankFinished: Number(row.rank_finished),
      countedXp: Number(row.counted_xp),
      status: row.status as PrizeAwardStatus,
      prizeTitle: fallbackPrize.title,
      sponsorName: 'Postcards from Iowa',
      arvUsd: fallbackPrize.arvUsd,
      claimedAt: row.claimed_at ? String(row.claimed_at) : null,
      showcaseOk: Boolean(row.showcase_ok),
      payoutMethod: (row.payout_method as PrizePayoutMethod | null) ?? input.payoutMethod,
      payoutHandle: row.payout_handle ? String(row.payout_handle) : input.payoutHandle?.trim() || null,
      socialHandle: row.social_handle ? String(row.social_handle) : input.socialHandle?.trim() || null,
      sharePledge: Boolean(row.share_pledge),
    };
  }

  async fetchWinnersWall(): Promise<WinnersWallEntry[]> {
    try {
      const supabase = await getSupabase();
      const { data, error } = await withTimeout(supabase.rpc('winners_wall', { p_limit: 20 }));
      if (error || !Array.isArray(data)) return [];
      return (data as Record<string, unknown>[]).map((row) => ({
        id: String(row.id),
        periodKind: row.period_kind as LeaderboardPeriod ?? (row.periodKind as LeaderboardPeriod) ?? 'week',
        periodKey: String(row.periodKey ?? row.period_key ?? ''),
        handle: String(row.handle ?? 'IowaNeighbor'),
        homeCounty: String(row.homeCounty ?? row.home_county ?? ''),
        prizeTitle: String(row.prizeTitle ?? 'Sponsored Iowa Prize'),
        sponsorName: String(row.sponsorName ?? 'Iowa Sponsor'),
        countedXp: Number(row.countedXp ?? 0),
        awardedAt: String(row.awardedAt ?? ''),
      }));
    } catch {
      return [];
    }
  }
}

let activeService: LeaderboardService = supabaseConfigured
  ? new SupabaseLeaderboardAdapter()
  : import.meta.env?.DEV !== false
    ? new LocalMockLeaderboardAdapter()
    : new EmptyLeaderboardAdapter();

export function leaderboardService(): LeaderboardService {
  return activeService;
}

export function setLeaderboardService(next: LeaderboardService): void {
  activeService = next;
}

/**
 * Best-effort self-service erasure of the caller's server-side leaderboard profile, Pop Cans history,
 * and neighbor referral records (Google Play Data Safety compliance). Signs out the anonymous session
 * afterward so any future enrollment starts with a clean anonymous UID.
 */
export async function deleteRemotePlayerData(): Promise<boolean> {
  if (!supabaseConfigured) return false;
  try {
    const supabase = await getSupabase();
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session?.user) return false;
    await withTimeout(supabase.rpc('delete_my_player_data'));
    await supabase.auth.signOut().catch(() => undefined);
    return true;
  } catch {
    return false;
  }
}

