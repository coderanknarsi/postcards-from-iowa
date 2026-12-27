import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { CHAPTERS, LEVELS, parSeconds, type Chapter, type Level } from './game';
import { BOOSTERS, type BoosterId } from './boosters';
import { DEFAULT_STATE_CODE, LEGACY_STORAGE_PREFIX, MIDWEST_STATES, STORAGE_PREFIX } from './brand';
import type { ReplayProof } from './replayProof';
import { ACTIVE_RUN_STORAGE_KEY, clearActiveRunCheckpoint } from './runPersistence';
import {
  applyDailyCap,
  campaignClearPopCans,
  chicagoDateKey,
  chicagoMonthKey,
  chicagoWeekKey,
  chicagoYearKey,
  DAILY_COUNTED_CAP,
  dailyPuzzlePopCans,
  DEFAULT_XP_CONFIG,
  isMilestoneExempt,
  minPhysicalDailyClearMs,
  neighborPostcardPopCans,
  periodKeysForDateKey,
  rankForPopCans,
  showdownWinPopCans,
  type LeaderboardPeriod,
  type PuzzleTier,
  type XpEventKind,
} from './xp';

// The Postcards from the Midwest save. Bump the version (and list old keys in LEGACY_KEYS) if the format changes.
const STORAGE_KEY = `${STORAGE_PREFIX}:progress:v1`;
const LEGACY_KEYS: string[] = [`${LEGACY_STORAGE_PREFIX}:progress:v1`];

const VALID_STATE_CODES = new Set(MIDWEST_STATES.map((s) => s.code));

function isNativeApp(): boolean {
  return typeof window !== 'undefined' && Capacitor.isNativePlatform();
}

function isStoredSaveObject(raw: string): boolean {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Boolean(parsed && typeof parsed === 'object' && !Array.isArray(parsed));
  } catch {
    return false;
  }
}

/**
 * Restores or seeds the player's save in @capacitor/preferences before the React tree mounts.
 * On Android, WebView localStorage can be evicted by OS cache cleanup, whereas Capacitor
 * Preferences persists in native SharedPreferences.
 */
export async function hydrateNativeProgress(): Promise<void> {
  if (!isNativeApp()) return;
  try {
    const localRaw = localStorage.getItem(STORAGE_KEY);
    if (!localRaw || !isStoredSaveObject(localRaw)) {
      const { value } = await Preferences.get({ key: STORAGE_KEY });
      if (value && isStoredSaveObject(value)) {
        localStorage.setItem(STORAGE_KEY, value);
        return;
      }
      for (const legacyKey of LEGACY_KEYS) {
        const localLegacy = localStorage.getItem(legacyKey);
        if (localLegacy && isStoredSaveObject(localLegacy)) {
          localStorage.setItem(STORAGE_KEY, localLegacy);
          await Preferences.set({ key: STORAGE_KEY, value: localLegacy });
          return;
        }
        const legacyPref = await Preferences.get({ key: legacyKey });
        if (legacyPref.value && isStoredSaveObject(legacyPref.value)) {
          localStorage.setItem(STORAGE_KEY, legacyPref.value);
          await Preferences.set({ key: STORAGE_KEY, value: legacyPref.value });
          return;
        }
      }
      return;
    }
    const { value } = await Preferences.get({ key: STORAGE_KEY });
    if (!value) {
      await Preferences.set({ key: STORAGE_KEY, value: localRaw });
    }
  } catch {
    // Native preferences or WebView storage unavailable; fall back to defaults cleanly.
  }
}

export interface Settings {
  sound: boolean;
  particles: boolean;
  vibration: boolean;
  /** Optional persisted 1x/2x speed toggle (omitted by default until set; clamps to 1 when speedBoostMs <= 0). */
  speed?: 1 | 2;
}

export function effectiveSpeedSetting(progress: Pick<Progress, 'settings' | 'speedBoostMs'>): 1 | 2 {
  return progress.settings.speed === 2 && progress.speedBoostMs > 0 ? 2 : 1;
}

export interface PeriodTally {
  key: string;
  countedXp: number;
  threeStarClears: number;
  cleanDailyCount: number;
  cleanDailyTotalMs: number;
  levelsCleared: number;
  totalClearSeconds: number;
  playDays: string[];
  reachedAt: string;
}

export interface PendingXpEvent {
  id: string;
  kind: XpEventKind;
  ref: string;
  rawXp: number;
  countedXp: number;
  createdAt: string;
  levelKey?: string;
  tier?: PuzzleTier;
  stars?: 2 | 3;
  usedBooster?: boolean;
  clearSeconds?: number;
  /** Active wall-clock milliseconds for clean 3★ Daily Puzzle clears (tiebreaker metric). */
  clearMs?: number;
  /** Board tile count used for server-side physical floor validation on Daily Puzzle clears. */
  tileCount?: number;
  streak?: number;
  timingVersion?: 1 | 2;
  boardVersion?: 1 | 2;
  proof?: ReplayProof | null;
}

export interface LeaderboardProfile {
  playerId?: string;
  handle: string;
  homeCounty: string;
  age13Confirmed: true;
  prizeEligibleIowa18: boolean;
  joinedAt: string;
}

export type ShowdownLeague = 'clover' | 'prairie' | 'heartland' | 'blue_ribbon';

export interface ShowdownState {
  /** Free Showdown Tickets currently held (0..MAX_SHOWDOWN_TICKETS). */
  tickets: number;
  /** Epoch ms when the next free ticket regenerates, or null while full. */
  ticketRefillAt: number | null;
  /** America/Chicago YYYY-MM-DD when tickets were last refilled to MAX_SHOWDOWN_TICKETS on daily reset. */
  ticketResetDay: string;
  /** Current 5-win streak progress (0..5; wraps to 0 after claiming Win 5). */
  currentStreak: number;
  /** All-time best Showdown win streak (0..5). */
  bestStreak: number;
  /** Arena Trophies earned during the current Central Time week (`chicagoWeekKey`). */
  weeklyTrophies: number;
  /** Central Time week key (`YYYY-Www`) for `weeklyTrophies`. */
  trophiesWeekKey: string;
  /** Current League tier derived from `weeklyTrophies`. */
  league: ShowdownLeague;
  /** Lifetime Showdown wins. */
  wins: number;
  /** Lifetime Showdown losses. */
  losses: number;
  /** Total Showdown duels launched. */
  duelsPlayed: number;
}

export interface ShowdownOutcomeSummary {
  won: boolean;
  /** 1..5 milestone step claimed on a win, or null on a loss. */
  milestoneStep: 1 | 2 | 3 | 4 | 5 | null;
  prevStreak: number;
  /** Stored streak after settlement (wraps to 0 after claiming Win 5; resets to 0 on loss). */
  newStreak: number;
  completedFullLadder: boolean;
  coinsGained: number;
  popCansRaw: number;
  popCansCounted: number;
  popCansCapped: number;
  boosterGranted: BoosterId | null;
  honeyJarsGained: number;
  trophiesGained: number;
  prevLeague: ShowdownLeague;
  newLeague: ShowdownLeague;
}

export interface XpGrantLine {
  label: string;
  xp: number;
  exempt?: boolean;
}

export interface XpGrantSummary {
  lines: XpGrantLine[];
  rawTotal: number;
  countedTotal: number;
  cappedAmount: number;
  countedTodayAfter: number;
}

export interface Progress {
  /** Highest level the player may play. Starts at 1 and grows by one per first-time clear. */
  unlockedLevel: number;
  coins: number;
  /** Level ids cleared at least once; each one is a postcard in the collection. */
  cleared: number[];
  settings: Settings;
  /** Remaining 2x Speed Boost time in milliseconds. It only drains while 2x is on during a level. */
  speedBoostMs: number;
  /** Feature tutorials the player has already claimed (e.g. 'hidden-box'). */
  seenFeatures: string[];
  /** Booster inventory. */
  boosters: Record<BoosterId, number>;
  /** Best star rating per level key (3 = clean clear with no boosters, 2 = booster/rescue used). */
  stars: Record<string, 2 | 3>;
  /** Fastest clear time (in simulation seconds) per level key. */
  bestTimes: Record<string, number>;
  /** Best clean 3★ active wall-clock milliseconds per Central Time Daily Puzzle date (`YYYY-MM-DD`). */
  bestCleanDailyMs: Record<string, number>;
  /** Highest score earned per level key. */
  bestScores: Record<string, number>;
  /** Consecutive days completing the Daily Iowa Harvest challenge. */
  dailyStreak: number;
  /** Local YYYY-MM-DD of the most recently completed Daily Iowa Harvest. */
  lastDailyDate: string | null;
  /** Local YYYY-MM-DD of the last photo submission that earned the thank-you coins. */
  lastPhotoSubmitDate: string | null;
  /** Days (YYYY-MM-DD) of featured Neighbors' Postcards the player has cleared. */
  neighborPostcards: string[];
  /** Neighbor Gallery photo ids already viewed, ordered oldest -> most-recently-seen. */
  seenCommunityPhotos: string[];
  /** Neighbor Gallery photo ids already shown as a Between-Level Roadside Snapshot card. */
  seenRoadsidePhotos: string[];
  /** Regular campaign level clears since the last Between-Level Roadside Snapshot card. */
  levelsSinceSnapshot: number;
  /** Passed levels since the last automatic post-level interstitial ad (persisted across sessions). */
  levelsSinceInterstitial: number;
  /** Gameplay-neutral Supporter Pass entitlement (removes forced banners & interstitials; zero gameplay perks). */
  hasSupporterPass: boolean;
  /** Active Midwest state edition code (defaults to 'IA' for the 100-Iowan pilot). */
  activeState: string;
  /** Optional local smoke-test vote for which Midwest state edition to build next. */
  votedNextState: string | null;
  /** Player's personal shareable Neighbor Invite code (e.g. 'IA-7K4M2'). */
  inviteCode: string;
  /** Invite code entered from a neighbor (unlocks +75 Coins for both once 3 campaign levels are cleared). */
  referredByCode: string | null;
  /** True once this player's own +75 Coin invitee bonus has been paid after clearing Level 3. */
  referredRewardClaimed: boolean;
  /** Verified neighbors who entered this player's code and cleared Level 3. */
  invitedNeighborsCount: number;
  /** Verified referral IDs already credited (+75 Coins each) on this device. */
  rewardedReferralIds: string[];
  /** Diesel (lives): cans in the tank, 0..MAX_DIESEL. A lost road-trip level burns one. */
  diesel: number;
  /** Epoch ms when the next can refills, or null while the tank is full. */
  dieselRefillAt: number | null;
  /** epoch ms until which diesel is unlimited (0 = off). */
  unlimitedDieselUntil: number;
  /** America/Chicago YYYY-MM-DD for `dailyRewardsClaimedStep`. */
  dailyRewardsDay: string | null;
  /** Sequential steps claimed today on the Daily Rewards ladder (0..DAILY_REWARD_TIERS.length). */
  dailyRewardsClaimedStep: number;
  /** America/Chicago YYYY-MM-DD when Daily Rewards was last auto-opened on Home. */
  dailyRewardsAutoShownDay: string | null;
  /** Lifetime uncapped Pop Cans (XP). Drives Iowa rank titles; never spent or bought. */
  popCans: number;
  /** America/Chicago YYYY-MM-DD for today's Pop Cans counters. */
  xpDay: string;
  xpRawToday: number;
  /** Non-exempt Pop Cans earned today that count toward Prize Boards (0..DAILY_COUNTED_CAP). */
  xpCountedToday: number;
  /** Same-day campaign replay counts by level key (drives halving decay). */
  replaysToday: Record<string, number>;
  xpWeek: PeriodTally;
  xpMonth: PeriodTally;
  xpYear: PeriodTally;
  /** One-time milestone ids already credited (first:<key>, star3:<key>, county:<idx>, photo_approved:<id>, ...). */
  claimedMilestones: string[];
  /** Offline-first queue of XP events awaiting server verification. */
  pendingXpQueue: PendingXpEvent[];
  /** Optional public Leaderboard profile created at Level 10+. */
  leaderboardProfile: LeaderboardProfile | null;
  /** Optional voluntary Iowa Home County (no GPS required) used for hometown scrapbook nudges. */
  homeCounty: string | null;
  /** 1v1 Iowa Showdown asynchronous duel tickets, streak ladder, trophies, and league standing. */
  showdown: ShowdownState;
}

export type BoosterCounts = Record<BoosterId, number>;
const emptyBoosters = (): BoosterCounts =>
  Object.fromEntries(BOOSTERS.map((booster) => [booster.id, 0])) as BoosterCounts;

export const STARTING_COINS = 80;
export const DAILY_BONUS_COINS = 35;
/** One-time milestone bonus when all levels in a county chapter are cleared. */
export const COUNTY_BONUS_COINS = 50;
export const COUNTY_BONUS_DIESEL = 1;
export const TOTAL_IOWA_COUNTIES = 99;
export const ROADSIDE_SNAPSHOT_CADENCE = 3;
/** Chance of finding 1 free unlocked booster on a first-time clean (3-star) campaign clear (spec §3.5, tunable). */
export const CLEAN_BOOSTER_DROP_CHANCE = 0.25;
/** Thank-you coins for sending a photo, paid at most once per day so uploads can't be farmed. */
export const SUBMISSION_BONUS_COINS = 25;
/** One-time Coin bonus when a submitted photo is approved for the Iowa Neighbors Album (0 Pop Cans — protects Prize Board). */
export const PHOTO_APPROVED_COINS = 100;
/** One-time Sweet Corn (diesel) bonus when a submitted photo is approved for the Iowa Neighbors Album. */
export const PHOTO_APPROVED_DIESEL = 1;
/** Additional Coin bonus when an approved photo is picked as the Weekly Neighbor Puzzle (+250 Coins, 0 Pop Cans). */
export const PHOTO_FEATURED_BONUS_COINS = 250;
/** Optional future weekly cap on paid photo approval rewards (null = uncapped while tuning the economy). */
export const MAX_PAID_APPROVALS_PER_WEEK: number | null = null;
/** Verified Neighbor Invite reward (+75 Coins for both neighbors once the new neighbor clears Level 3; 0 Pop Cans). */
export const REFERRAL_REWARD_COINS = 75;
export const REFERRAL_REQUIRED_CLEARS = 3;

export type DailyRewardKind = 'unlimited_diesel' | 'coins' | 'booster';

export interface DailyRewardTier {
  step: number;
  requiresAd: boolean;
  kind: DailyRewardKind;
  /** Minutes for `unlimited_diesel`, coin count for `coins`, item count for `booster`. */
  amount: number;
  label: string;
}

/**
 * Colony Flow-style sequential Daily Rewards ladder (resets at midnight America/Chicago; always 0 Pop Cans).
 * Step 0 is an instant free login gift; Steps 1..4 unlock sequentially via optional rewarded ads.
 */
export const DAILY_REWARD_TIERS: ReadonlyArray<DailyRewardTier> = [
  { step: 0, requiresAd: false, kind: 'unlimited_diesel', amount: 15, label: '15m Unlimited Sweet Corn' },
  { step: 1, requiresAd: true, kind: 'coins', amount: 50, label: '+50 Coins' },
  { step: 2, requiresAd: true, kind: 'coins', amount: 75, label: '+75 Coins' },
  { step: 3, requiresAd: true, kind: 'booster', amount: 1, label: '1 Booster' },
  { step: 4, requiresAd: true, kind: 'coins', amount: 125, label: '+125 Coins' },
];

const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateNeighborInviteCode(): string {
  let body = '';
  for (let i = 0; i < 5; i += 1) {
    const idx = Math.floor(Math.random() * INVITE_ALPHABET.length);
    body += INVITE_ALPHABET[idx];
  }
  return `IA-${body}`;
}

export function normalizeInviteCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}
const MINUTE = 60 * 1000;
/** Free 2x Speed Boost time for new players (15 minutes). */
export const FREE_SPEED_MS = 15 * MINUTE;
/** Legacy placeholder value before the 15-minute timed boost launched. */
const LEGACY_FREE_SPEED_MS = 30 * MINUTE;
const SPEED_TIMER_MIGRATION_TAG = 'speed-timer-v1';
/** Time added to 2x Speed Boost by watching one rewarded video ad (+8 minutes). */
export const SPEED_AD_TOPUP_MS = 8 * MINUTE;
/** Time added to 2x Speed Boost by one coin purchase (+25 minutes). */
export const SPEED_COIN_TOPUP_MS = 25 * MINUTE;
export const SPEED_TOPUP_MS = SPEED_COIN_TOPUP_MS;
export const SPEED_COIN_COST = 100;

/* ---------- Diesel (lives) ---------- */
/** Cans in a full tank. */
export const MAX_DIESEL = 5;
/** One can refills every 30 minutes, until the tank is full. */
export const DIESEL_REFILL_MS = 30 * MINUTE;
/** Coins to fill the tank right away. */
export const DIESEL_TANK_COST = 100;

/* ---------- Iowa Showdown (1v1 Arena) ---------- */
/** Maximum free Showdown Tickets held at once. */
export const MAX_SHOWDOWN_TICKETS = 3;
/** Free Showdown Ticket regeneration interval (1 ticket every 3 hours). */
export const SHOWDOWN_TICKET_REFILL_MS = 3 * 60 * MINUTE;
/** Coin cost to purchase +1 Showdown Ticket when out of tickets. */
export const SHOWDOWN_TICKET_COIN_COST = 40;

export function showdownLeagueForTrophies(weeklyTrophies: number): ShowdownLeague {
  if (weeklyTrophies >= 180) return 'blue_ribbon';
  if (weeklyTrophies >= 100) return 'heartland';
  if (weeklyTrophies >= 40) return 'prairie';
  return 'clover';
}

const emptyShowdownState = (now = Date.now()): ShowdownState => ({
  tickets: MAX_SHOWDOWN_TICKETS,
  ticketRefillAt: null,
  ticketResetDay: chicagoDateKey(now),
  currentStreak: 0,
  bestStreak: 0,
  weeklyTrophies: 0,
  trophiesWeekKey: chicagoWeekKey(now),
  league: 'clover',
  wins: 0,
  losses: 0,
  duelsPlayed: 0,
});

const emptyPeriodTally = (key: string): PeriodTally => ({
  key,
  countedXp: 0,
  threeStarClears: 0,
  cleanDailyCount: 0,
  cleanDailyTotalMs: 0,
  levelsCleared: 0,
  totalClearSeconds: 0,
  playDays: [],
  reachedAt: new Date(0).toISOString(),
});

export function defaultProgress(now = Date.now()): Progress {
  return {
    unlockedLevel: 1,
    coins: STARTING_COINS,
    cleared: [],
    settings: { sound: true, particles: true, vibration: true },
    speedBoostMs: FREE_SPEED_MS,
    seenFeatures: [SPEED_TIMER_MIGRATION_TAG],
    boosters: emptyBoosters(),
    stars: {},
    bestTimes: {},
    bestCleanDailyMs: {},
    bestScores: {},
    dailyStreak: 0,
    lastDailyDate: null,
    lastPhotoSubmitDate: null,
    neighborPostcards: [],
    seenCommunityPhotos: [],
    seenRoadsidePhotos: [],
    levelsSinceSnapshot: 0,
    levelsSinceInterstitial: 1,
    hasSupporterPass: false,
    activeState: DEFAULT_STATE_CODE,
    votedNextState: null,
    inviteCode: generateNeighborInviteCode(),
    referredByCode: null,
    referredRewardClaimed: false,
    invitedNeighborsCount: 0,
    rewardedReferralIds: [],
    diesel: MAX_DIESEL,
    dieselRefillAt: null,
    unlimitedDieselUntil: 0,
    dailyRewardsDay: chicagoDateKey(now),
    dailyRewardsClaimedStep: 0,
    dailyRewardsAutoShownDay: null,
    popCans: 0,
    xpDay: chicagoDateKey(now),
    xpRawToday: 0,
    xpCountedToday: 0,
    replaysToday: {},
    xpWeek: emptyPeriodTally(chicagoWeekKey(now)),
    xpMonth: emptyPeriodTally(chicagoMonthKey(now)),
    xpYear: emptyPeriodTally(chicagoYearKey(now)),
    claimedMilestones: [],
    pendingXpQueue: [],
    leaderboardProfile: null,
    homeCounty: null,
    showdown: emptyShowdownState(now),
  };
}

/** Coins for winning a level: base pay that grows every 5 levels, plus a bonus for a clean (booster-free) clear. */
export function coinsForWin(levelId: number, usedBooster = false): number {
  return 12 + Math.floor(levelId / 5) + (usedBooster ? 0 : 8);
}

const lastLevelId = () => LEVELS[LEVELS.length - 1].id;

function read(key: string): Record<string, unknown> | null {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null');
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

// On disk, levels are stored by their stable key (e.g. 'polk-3'), not their number, so adding or
// reordering county chapters in an update never scrambles a player's progress.
interface StoredProgress {
  cleared: string[];
  coins: number;
  settings: Settings;
  speedBoostMs: number;
  seenFeatures: string[];
  boosters: BoosterCounts;
  stars?: Record<string, 2 | 3>;
  bestTimes?: Record<string, number>;
  bestCleanDailyMs?: Record<string, number>;
  bestScores?: Record<string, number>;
  dailyStreak?: number;
  lastDailyDate?: string | null;
  lastPhotoSubmitDate?: string | null;
  neighborPostcards?: string[];
  seenCommunityPhotos?: string[];
  seenRoadsidePhotos?: string[];
  levelsSinceSnapshot?: number;
  levelsSinceInterstitial?: number;
  hasSupporterPass?: boolean;
  activeState?: string;
  votedNextState?: string | null;
  inviteCode?: string;
  referredByCode?: string | null;
  referredRewardClaimed?: boolean;
  invitedNeighborsCount?: number;
  rewardedReferralIds?: string[];
  diesel?: number;
  dieselRefillAt?: number | null;
  unlimitedDieselUntil?: number;
  dailyRewardsDay?: string | null;
  dailyRewardsClaimedStep?: number;
  dailyRewardsAutoShownDay?: string | null;
  popCans?: number;
  xpDay?: string;
  xpRawToday?: number;
  xpCountedToday?: number;
  replaysToday?: Record<string, number>;
  xpWeek?: PeriodTally;
  xpMonth?: PeriodTally;
  xpYear?: PeriodTally;
  claimedMilestones?: string[];
  pendingXpQueue?: PendingXpEvent[];
  leaderboardProfile?: LeaderboardProfile | null;
  homeCounty?: string | null;
  showdown?: Partial<ShowdownState> | null;
}

const idByKey = new Map(LEVELS.map((level) => [level.key, level.id]));
const keyById = new Map(LEVELS.map((level) => [level.id, level.key]));

function sanitizeStarsMap(raw: unknown, clearedIds: number[]): Record<string, 2 | 3> {
  const clean: Record<string, 2 | 3> = {};
  if (raw && typeof raw === 'object') {
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      if ((idByKey.has(key) || key.startsWith('daily-') || key.startsWith('featured-')) && (value === 2 || value === 3)) {
        clean[key] = value;
      }
    }
  }
  // Backfill 3 stars for any level cleared in an earlier save before stars were tracked.
  for (const id of clearedIds) {
    const key = keyById.get(id);
    if (key && !clean[key]) clean[key] = 3;
  }
  return clean;
}

function sanitizeNumberMap(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object') return {};
  const clean: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if ((idByKey.has(key) || key.startsWith('daily-') || key.startsWith('featured-')) && Number.isFinite(value) && (value as number) > 0) {
      clean[key] = Math.round(value as number);
    }
  }
  return clean;
}

function sanitizeCleanDailyMsMap(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object') return {};
  const entries = Object.entries(raw as Record<string, unknown>)
    .filter(
      ([key, value]) =>
        /^\d{4}-\d{2}-\d{2}$/.test(key) && Number.isFinite(value) && (value as number) > 0 && (value as number) <= 86_400_000,
    )
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-400);
  const clean: Record<string, number> = {};
  for (const [key, value] of entries) {
    clean[key] = Math.round(value as number);
  }
  return clean;
}

function syncPeriodCleanDailyStats(
  tally: PeriodTally,
  period: LeaderboardPeriod,
  bestCleanDailyMs: Record<string, number>,
): PeriodTally {
  let count = 0;
  let totalMs = 0;
  for (const [dateKey, ms] of Object.entries(bestCleanDailyMs)) {
    if (!Number.isFinite(ms) || ms <= 0) continue;
    const keys = periodKeysForDateKey(dateKey);
    const matches =
      period === 'week'
        ? keys.weekKey === tally.key
        : period === 'month'
          ? keys.monthKey === tally.key
          : keys.yearKey === tally.key;
    if (matches) {
      count += 1;
      totalMs += Math.round(ms);
    }
  }
  if (tally.cleanDailyCount === count && tally.cleanDailyTotalMs === totalMs) {
    return tally;
  }
  return {
    ...tally,
    cleanDailyCount: count,
    cleanDailyTotalMs: totalMs,
  };
}

function sanitizePeriodTally(raw: unknown, expectedKey: string): PeriodTally {
  if (!raw || typeof raw !== 'object') return emptyPeriodTally(expectedKey);
  const obj = raw as Partial<PeriodTally>;
  if (obj.key !== expectedKey) return emptyPeriodTally(expectedKey);
  return {
    key: expectedKey,
    countedXp: Number.isInteger(obj.countedXp) ? Math.max(0, obj.countedXp as number) : 0,
    threeStarClears: Number.isInteger(obj.threeStarClears) ? Math.max(0, obj.threeStarClears as number) : 0,
    cleanDailyCount: Number.isInteger(obj.cleanDailyCount) ? Math.max(0, obj.cleanDailyCount as number) : 0,
    cleanDailyTotalMs: Number.isInteger(obj.cleanDailyTotalMs) ? Math.max(0, obj.cleanDailyTotalMs as number) : 0,
    levelsCleared: Number.isInteger(obj.levelsCleared) ? Math.max(0, obj.levelsCleared as number) : 0,
    totalClearSeconds: Number.isInteger(obj.totalClearSeconds) ? Math.max(0, obj.totalClearSeconds as number) : 0,
    playDays: Array.isArray(obj.playDays)
      ? (obj.playDays as unknown[]).filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))
      : [],
    reachedAt: typeof obj.reachedAt === 'string' ? obj.reachedAt : new Date(0).toISOString(),
  };
}

function sanitizeProfile(raw: unknown): LeaderboardProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<LeaderboardProfile>;
  if (typeof obj.handle !== 'string' || !obj.handle.trim() || obj.age13Confirmed !== true) return null;
  return {
    playerId: typeof obj.playerId === 'string' ? obj.playerId : undefined,
    handle: obj.handle.trim(),
    homeCounty: typeof obj.homeCounty === 'string' && obj.homeCounty ? obj.homeCounty : 'Outside Iowa',
    age13Confirmed: true,
    prizeEligibleIowa18: Boolean(obj.prizeEligibleIowa18),
    joinedAt: typeof obj.joinedAt === 'string' ? obj.joinedAt : new Date().toISOString(),
  };
}

/** Cosmetic lifetime Pop Cans backfill for pre-XP saves (never added to period boards or server queue). */
function computeLegacyBackfill(cleared: number[], stars: Record<string, 2 | 3>): { popCans: number; milestones: string[] } {
  let popCans = 0;
  const milestones: string[] = [];
  for (const id of cleared) {
    const key = keyById.get(id);
    if (!key) continue;
    popCans += DEFAULT_XP_CONFIG.firstClear;
    milestones.push(`first:${key}`);
    if (stars[key] === 3) {
      popCans += DEFAULT_XP_CONFIG.threeStarBonus;
      milestones.push(`star3:${key}`);
    }
  }
  for (const chapter of CHAPTERS) {
    if (chapter.levelIds.every((id) => cleared.includes(id))) {
      popCans += DEFAULT_XP_CONFIG.countyComplete;
      milestones.push(`county:${chapter.index}`);
    }
  }
  return { popCans, milestones };
}

function sanitizeShowdownState(raw: unknown, now = Date.now()): ShowdownState {
  const fallback = emptyShowdownState(now);
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Partial<ShowdownState>;
  const tickets = Number.isInteger(obj.tickets)
    ? Math.max(0, Math.min(MAX_SHOWDOWN_TICKETS, obj.tickets as number))
    : fallback.tickets;
  const ticketRefillAt = Number.isFinite(obj.ticketRefillAt) ? (obj.ticketRefillAt as number) : null;
  const ticketResetDay =
    typeof obj.ticketResetDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.ticketResetDay)
      ? obj.ticketResetDay
      : fallback.ticketResetDay;
  const currentStreak = Number.isInteger(obj.currentStreak)
    ? Math.max(0, Math.min(5, obj.currentStreak as number))
    : 0;
  const bestStreak = Number.isInteger(obj.bestStreak)
    ? Math.max(currentStreak, obj.bestStreak as number)
    : currentStreak;
  const trophiesWeekKey =
    typeof obj.trophiesWeekKey === 'string' && obj.trophiesWeekKey.length > 0
      ? obj.trophiesWeekKey
      : fallback.trophiesWeekKey;
  const weeklyTrophies = Number.isInteger(obj.weeklyTrophies) ? Math.max(0, obj.weeklyTrophies as number) : 0;
  const wins = Number.isInteger(obj.wins) ? Math.max(0, obj.wins as number) : 0;
  const losses = Number.isInteger(obj.losses) ? Math.max(0, obj.losses as number) : 0;
  const duelsPlayed = Number.isInteger(obj.duelsPlayed)
    ? Math.max(wins + losses, obj.duelsPlayed as number)
    : wins + losses;
  return {
    tickets,
    ticketRefillAt,
    ticketResetDay,
    currentStreak,
    bestStreak,
    weeklyTrophies,
    trophiesWeekKey,
    league: showdownLeagueForTrophies(weeklyTrophies),
    wins,
    losses,
    duelsPlayed,
  };
}

/**
 * Applies Showdown 3-hour ticket regeneration, daily Central Time reset refill (to 3 tickets),
 * and Monday 12:00 AM CT weekly Arena Trophy / League rollover.
 */
export function settleShowdown(progress: Progress, now = Date.now()): Progress {
  const day = chicagoDateKey(now);
  const weekKey = chicagoWeekKey(now);
  const cur = progress.showdown;

  let tickets = cur.tickets;
  let ticketRefillAt = cur.ticketRefillAt;
  let ticketResetDay = cur.ticketResetDay;

  if (ticketResetDay !== day) {
    tickets = MAX_SHOWDOWN_TICKETS;
    ticketRefillAt = null;
    ticketResetDay = day;
  } else if (tickets >= MAX_SHOWDOWN_TICKETS) {
    tickets = MAX_SHOWDOWN_TICKETS;
    ticketRefillAt = null;
  } else if (ticketRefillAt === null || ticketRefillAt - now > SHOWDOWN_TICKET_REFILL_MS) {
    ticketRefillAt = now + SHOWDOWN_TICKET_REFILL_MS;
  } else if (now >= ticketRefillAt) {
    while (tickets < MAX_SHOWDOWN_TICKETS && now >= ticketRefillAt) {
      tickets += 1;
      ticketRefillAt += SHOWDOWN_TICKET_REFILL_MS;
    }
    if (tickets >= MAX_SHOWDOWN_TICKETS) {
      ticketRefillAt = null;
    }
  }

  const sameWeek = cur.trophiesWeekKey === weekKey;
  const weeklyTrophies = sameWeek ? cur.weeklyTrophies : 0;
  const trophiesWeekKey = weekKey;
  const league = showdownLeagueForTrophies(weeklyTrophies);

  if (
    tickets === cur.tickets &&
    ticketRefillAt === cur.ticketRefillAt &&
    ticketResetDay === cur.ticketResetDay &&
    weeklyTrophies === cur.weeklyTrophies &&
    trophiesWeekKey === cur.trophiesWeekKey &&
    league === cur.league
  ) {
    return progress;
  }

  return {
    ...progress,
    showdown: {
      ...cur,
      tickets,
      ticketRefillAt,
      ticketResetDay,
      weeklyTrophies,
      trophiesWeekKey,
      league,
    },
  };
}

/** Rolls over Central Time daily, weekly, monthly, and yearly Pop Cans counters when the calendar advances. */
export function settleXpPeriods(progress: Progress, now = Date.now()): Progress {
  const showdownSettled = settleShowdown(progress, now);
  const day = chicagoDateKey(now);
  const weekKey = chicagoWeekKey(now);
  const monthKey = chicagoMonthKey(now);
  const yearKey = chicagoYearKey(now);
  const baseWeek = showdownSettled.xpWeek.key === weekKey ? showdownSettled.xpWeek : emptyPeriodTally(weekKey);
  const baseMonth = showdownSettled.xpMonth.key === monthKey ? showdownSettled.xpMonth : emptyPeriodTally(monthKey);
  const baseYear = showdownSettled.xpYear.key === yearKey ? showdownSettled.xpYear : emptyPeriodTally(yearKey);
  const xpWeek = syncPeriodCleanDailyStats(baseWeek, 'week', showdownSettled.bestCleanDailyMs);
  const xpMonth = syncPeriodCleanDailyStats(baseMonth, 'month', showdownSettled.bestCleanDailyMs);
  const xpYear = syncPeriodCleanDailyStats(baseYear, 'year', showdownSettled.bestCleanDailyMs);
  if (
    showdownSettled.xpDay === day &&
    showdownSettled.dailyRewardsDay === day &&
    xpWeek === showdownSettled.xpWeek &&
    xpMonth === showdownSettled.xpMonth &&
    xpYear === showdownSettled.xpYear
  ) {
    return showdownSettled;
  }
  return {
    ...showdownSettled,
    xpDay: day,
    xpRawToday: showdownSettled.xpDay === day ? showdownSettled.xpRawToday : 0,
    xpCountedToday: showdownSettled.xpDay === day ? showdownSettled.xpCountedToday : 0,
    replaysToday: showdownSettled.xpDay === day ? showdownSettled.replaysToday : {},
    dailyRewardsDay: day,
    dailyRewardsClaimedStep: showdownSettled.dailyRewardsDay === day ? showdownSettled.dailyRewardsClaimedStep : 0,
    xpWeek,
    xpMonth,
    xpYear,
  };
}

/** The first level (in play order) the player hasn't cleared yet. */
function firstUnclearedId(cleared: number[]): number {
  return LEVELS.find((level) => !cleared.includes(level.id))?.id ?? LEVELS[LEVELS.length - 1].id;
}

/**
 * Safely reconciles inconsistent local progress caused by an interrupted victory commit.
 * If `stars`, `bestTimes`, `bestScores`, or `claimedMilestones` (`first:<key>`, `star3:<key>`)
 * are ahead of `cleared` or `unlockedLevel`, restores `cleared`, `stars`, `neighborPostcards`,
 * and `unlockedLevel` without double-awarding `claimedMilestones` or deleting player data.
 */
export function reconcileProgress(progress: Progress): Progress {
  const clearedSet = new Set<number>(progress.cleared.filter((id) => keyById.has(id)));
  const nextStars: Record<string, 2 | 3> = { ...progress.stars };
  let starsChanged = false;

  const ensureCampaignKey = (key: string, forceThreeStars = false) => {
    const id = idByKey.get(key);
    if (id === undefined) return;
    clearedSet.add(id);
    if (forceThreeStars) {
      if (nextStars[key] !== 3) {
        nextStars[key] = 3;
        starsChanged = true;
      }
    } else if (!nextStars[key]) {
      nextStars[key] = 3;
      starsChanged = true;
    }
  };

  for (const id of clearedSet) {
    const key = keyById.get(id);
    if (key && !nextStars[key]) {
      nextStars[key] = 3;
      starsChanged = true;
    }
  }
  for (const key of Object.keys(progress.stars)) {
    ensureCampaignKey(key);
  }
  for (const key of Object.keys(progress.bestTimes)) {
    if (Number.isFinite(progress.bestTimes[key]) && progress.bestTimes[key] > 0) {
      ensureCampaignKey(key);
    }
  }
  for (const key of Object.keys(progress.bestScores)) {
    if (Number.isFinite(progress.bestScores[key]) && progress.bestScores[key] > 0) {
      ensureCampaignKey(key);
    }
  }

  const neighborSet = new Set<string>(progress.neighborPostcards);
  let neighborsChanged = false;
  for (const milestone of progress.claimedMilestones) {
    if (milestone.startsWith('first:')) {
      ensureCampaignKey(milestone.slice(6));
    } else if (milestone.startsWith('star3:')) {
      ensureCampaignKey(milestone.slice(6), true);
    } else if (milestone.startsWith('neighbor:')) {
      const day = milestone.slice(9);
      if (/^\d{4}-\d{2}-\d{2}$/.test(day) && !neighborSet.has(day)) {
        neighborSet.add(day);
        neighborsChanged = true;
      }
    }
  }

  const nextCleared = [...clearedSet].sort((a, b) => a - b);
  const clearedChanged =
    nextCleared.length !== progress.cleared.length ||
    nextCleared.some((id, idx) => id !== progress.cleared[idx]);
  const nextUnlocked = Math.max(progress.unlockedLevel, firstUnclearedId(nextCleared));
  const unlockedChanged = nextUnlocked !== progress.unlockedLevel;

  if (!clearedChanged && !starsChanged && !neighborsChanged && !unlockedChanged) {
    return progress;
  }

  return {
    ...progress,
    cleared: clearedChanged ? nextCleared : progress.cleared,
    stars: starsChanged ? nextStars : progress.stars,
    neighborPostcards: neighborsChanged ? [...neighborSet].sort() : progress.neighborPostcards,
    unlockedLevel: nextUnlocked,
  };
}

export function loadProgress(now = Date.now()): Progress {
  const base = defaultProgress(now);
  let saved = read(STORAGE_KEY);
  if (!saved) {
    for (const legacyKey of LEGACY_KEYS) {
      const legacySaved = read(legacyKey);
      if (legacySaved) {
        saved = legacySaved;
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(legacySaved));
        } catch {
          // Ignore storage quota errors during one-time prefix migration.
        }
        break;
      }
    }
  }
  if (!saved) return base;
  const clearedFromKeys = Array.isArray(saved.cleared)
    ? (saved.cleared as unknown[])
        .map((key) => (typeof key === 'string' ? idByKey.get(key) : undefined))
        .filter((id): id is number => id !== undefined)
    : [];
  const bestTimes = sanitizeNumberMap(saved.bestTimes);
  const bestScores = sanitizeNumberMap(saved.bestScores);
  const rawClaimedMilestones = Array.isArray(saved.claimedMilestones)
    ? (saved.claimedMilestones as unknown[]).filter((item): item is string => typeof item === 'string')
    : null;
  const stars = sanitizeStarsMap(saved.stars, clearedFromKeys);
  const clearedSet = new Set<number>(clearedFromKeys);
  const reconcileCampaignKey = (key: string, forceThreeStars = false) => {
    const id = idByKey.get(key);
    if (id === undefined) return;
    clearedSet.add(id);
    if (forceThreeStars || !stars[key]) {
      stars[key] = 3;
    }
  };
  for (const key of Object.keys(stars)) {
    reconcileCampaignKey(key);
  }
  for (const key of Object.keys(bestTimes)) {
    reconcileCampaignKey(key);
  }
  for (const key of Object.keys(bestScores)) {
    reconcileCampaignKey(key);
  }
  if (rawClaimedMilestones) {
    for (const milestone of rawClaimedMilestones) {
      if (milestone.startsWith('first:')) {
        reconcileCampaignKey(milestone.slice(6));
      } else if (milestone.startsWith('star3:')) {
        reconcileCampaignKey(milestone.slice(6), true);
      }
    }
  }
  const cleared = [...clearedSet].sort((a, b) => a - b);
  const settings = (saved.settings ?? {}) as Partial<Settings>;
  const hasStoredPopCans = Number.isInteger(saved.popCans);
  const backfill = hasStoredPopCans ? null : computeLegacyBackfill(cleared, stars);
  const xpDay = chicagoDateKey(now);
  const sameXpDay = saved.xpDay === xpDay;
  const savedRewardsDay =
    typeof saved.dailyRewardsDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(saved.dailyRewardsDay)
      ? saved.dailyRewardsDay
      : null;
  const sameRewardsDay = savedRewardsDay === xpDay;

  const rawSeenFeatures = Array.isArray(saved.seenFeatures)
    ? (saved.seenFeatures as unknown[]).filter((item): item is string => typeof item === 'string')
    : [];
  const hasSpeedMigration = rawSeenFeatures.includes(SPEED_TIMER_MIGRATION_TAG);
  const seenFeatures = hasSpeedMigration ? rawSeenFeatures : [...rawSeenFeatures, SPEED_TIMER_MIGRATION_TAG];
  const rawSpeedBoostMs = Number.isFinite(saved.speedBoostMs) ? Math.max(0, saved.speedBoostMs as number) : base.speedBoostMs;
  const speedBoostMs =
    !hasSpeedMigration && rawSpeedBoostMs === LEGACY_FREE_SPEED_MS ? FREE_SPEED_MS : rawSpeedBoostMs;

  const savedSpeed =
    settings.speed === 2 && speedBoostMs > 0
      ? 2
      : settings.speed === 1 || settings.speed === 2
        ? 1
        : undefined;

  // Refills that happened while the app was closed are applied by settleDiesel below.
  const loaded: Progress = {
    unlockedLevel: firstUnclearedId(cleared),
    coins: Number.isFinite(saved.coins) ? Math.max(0, Math.floor(saved.coins as number)) : base.coins,
    cleared,
    settings: {
      sound: settings.sound ?? base.settings.sound,
      particles: settings.particles ?? base.settings.particles,
      vibration: settings.vibration ?? base.settings.vibration,
      ...(savedSpeed !== undefined ? { speed: savedSpeed } : {}),
    },
    speedBoostMs,
    seenFeatures,
    boosters: Object.fromEntries(
      BOOSTERS.map((booster) => {
        const value = (saved.boosters as Record<string, unknown> | undefined)?.[booster.id];
        return [booster.id, Number.isInteger(value) ? Math.max(0, value as number) : 0];
      }),
    ) as BoosterCounts,
    stars,
    bestTimes,
    bestCleanDailyMs: sanitizeCleanDailyMsMap(saved.bestCleanDailyMs),
    bestScores,
    dailyStreak: Number.isInteger(saved.dailyStreak) ? Math.max(0, saved.dailyStreak as number) : 0,
    lastDailyDate: typeof saved.lastDailyDate === 'string' ? saved.lastDailyDate : null,
    lastPhotoSubmitDate: typeof saved.lastPhotoSubmitDate === 'string' ? saved.lastPhotoSubmitDate : null,
    neighborPostcards: Array.isArray(saved.neighborPostcards)
      ? (saved.neighborPostcards as unknown[]).filter((day): day is string => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day))
      : [],
    seenCommunityPhotos: Array.isArray(saved.seenCommunityPhotos)
      ? (saved.seenCommunityPhotos as unknown[])
          .filter((id): id is string => typeof id === 'string' && id.length > 0)
          .slice(-120)
      : [],
    seenRoadsidePhotos: Array.isArray(saved.seenRoadsidePhotos)
      ? (saved.seenRoadsidePhotos as unknown[])
          .filter((id): id is string => typeof id === 'string' && id.length > 0)
          .slice(-120)
      : [],
    levelsSinceSnapshot: Number.isInteger(saved.levelsSinceSnapshot)
      ? Math.max(0, saved.levelsSinceSnapshot as number)
      : 0,
    levelsSinceInterstitial: Number.isInteger(saved.levelsSinceInterstitial)
      ? Math.max(0, saved.levelsSinceInterstitial as number)
      : base.levelsSinceInterstitial,
    hasSupporterPass: Boolean(saved.hasSupporterPass),
    activeState:
      typeof saved.activeState === 'string' && VALID_STATE_CODES.has(saved.activeState)
        ? saved.activeState
        : DEFAULT_STATE_CODE,
    votedNextState:
      typeof saved.votedNextState === 'string' &&
      saved.votedNextState !== DEFAULT_STATE_CODE &&
      VALID_STATE_CODES.has(saved.votedNextState)
        ? saved.votedNextState
        : null,
    inviteCode:
      typeof saved.inviteCode === 'string' && /^[A-Z0-9_-]{3,20}$/i.test(saved.inviteCode.trim())
        ? normalizeInviteCode(saved.inviteCode)
        : base.inviteCode,
    referredByCode:
      typeof saved.referredByCode === 'string' && /^[A-Z0-9_-]{3,20}$/i.test(saved.referredByCode.trim())
        ? normalizeInviteCode(saved.referredByCode)
        : null,
    referredRewardClaimed: Boolean(saved.referredRewardClaimed),
    invitedNeighborsCount: Number.isInteger(saved.invitedNeighborsCount)
      ? Math.max(0, saved.invitedNeighborsCount as number)
      : 0,
    rewardedReferralIds: Array.isArray(saved.rewardedReferralIds)
      ? (saved.rewardedReferralIds as unknown[])
          .filter((id): id is string => typeof id === 'string' && id.length > 0)
          .slice(-500)
      : [],
    diesel: Number.isInteger(saved.diesel) ? Math.max(0, Math.min(MAX_DIESEL, saved.diesel as number)) : base.diesel,
    dieselRefillAt: Number.isFinite(saved.dieselRefillAt) ? (saved.dieselRefillAt as number) : null,
    unlimitedDieselUntil: Number.isFinite(saved.unlimitedDieselUntil) ? (saved.unlimitedDieselUntil as number) : 0,
    dailyRewardsDay: xpDay,
    dailyRewardsClaimedStep:
      sameRewardsDay && Number.isInteger(saved.dailyRewardsClaimedStep)
        ? Math.max(0, Math.min(DAILY_REWARD_TIERS.length, saved.dailyRewardsClaimedStep as number))
        : 0,
    dailyRewardsAutoShownDay:
      typeof saved.dailyRewardsAutoShownDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(saved.dailyRewardsAutoShownDay)
        ? saved.dailyRewardsAutoShownDay
        : null,
    popCans: hasStoredPopCans ? Math.max(0, saved.popCans as number) : backfill!.popCans,
    xpDay,
    xpRawToday: sameXpDay && Number.isInteger(saved.xpRawToday) ? Math.max(0, saved.xpRawToday as number) : 0,
    xpCountedToday:
      sameXpDay && Number.isInteger(saved.xpCountedToday)
        ? Math.max(0, Math.min(DAILY_COUNTED_CAP, saved.xpCountedToday as number))
        : 0,
    replaysToday: sameXpDay ? sanitizeNumberMap(saved.replaysToday) : {},
    xpWeek: sanitizePeriodTally(saved.xpWeek, chicagoWeekKey(now)),
    xpMonth: sanitizePeriodTally(saved.xpMonth, chicagoMonthKey(now)),
    xpYear: sanitizePeriodTally(saved.xpYear, chicagoYearKey(now)),
    claimedMilestones: rawClaimedMilestones ?? backfill?.milestones ?? [],
    pendingXpQueue: Array.isArray(saved.pendingXpQueue)
      ? (saved.pendingXpQueue as PendingXpEvent[]).filter((event) => event?.kind !== 'ad_reward').slice(-250)
      : [],
    leaderboardProfile: sanitizeProfile(saved.leaderboardProfile),
    homeCounty:
      typeof saved.homeCounty === 'string' && saved.homeCounty.trim().length >= 3 && saved.homeCounty.trim().length <= 40
        ? saved.homeCounty.trim()
        : null,
    showdown: sanitizeShowdownState(saved.showdown, now),
  };
  return settleXpPeriods(settleDiesel(reconcileProgress(loaded), now), now);
}

export function saveProgress(progress: Progress): void {
  const stored: StoredProgress = {
    cleared: progress.cleared.map((id) => keyById.get(id)).filter((key): key is string => key !== undefined),
    coins: progress.coins,
    settings: progress.settings,
    speedBoostMs: Math.round(progress.speedBoostMs),
    seenFeatures: progress.seenFeatures,
    boosters: progress.boosters,
    stars: progress.stars,
    bestTimes: progress.bestTimes,
    bestCleanDailyMs: progress.bestCleanDailyMs,
    bestScores: progress.bestScores,
    dailyStreak: progress.dailyStreak,
    lastDailyDate: progress.lastDailyDate,
    lastPhotoSubmitDate: progress.lastPhotoSubmitDate,
    neighborPostcards: progress.neighborPostcards,
    seenCommunityPhotos: progress.seenCommunityPhotos.slice(-120),
    seenRoadsidePhotos: progress.seenRoadsidePhotos.slice(-120),
    levelsSinceSnapshot: progress.levelsSinceSnapshot,
    levelsSinceInterstitial: progress.levelsSinceInterstitial,
    hasSupporterPass: progress.hasSupporterPass,
    homeCounty: progress.homeCounty,
    activeState: progress.activeState,
    votedNextState: progress.votedNextState,
    inviteCode: progress.inviteCode,
    referredByCode: progress.referredByCode,
    referredRewardClaimed: progress.referredRewardClaimed,
    invitedNeighborsCount: progress.invitedNeighborsCount,
    rewardedReferralIds: progress.rewardedReferralIds.slice(-500),
    diesel: progress.diesel,
    dieselRefillAt: progress.dieselRefillAt,
    unlimitedDieselUntil: progress.unlimitedDieselUntil,
    dailyRewardsDay: progress.dailyRewardsDay,
    dailyRewardsClaimedStep: progress.dailyRewardsClaimedStep,
    dailyRewardsAutoShownDay: progress.dailyRewardsAutoShownDay,
    popCans: progress.popCans,
    xpDay: progress.xpDay,
    xpRawToday: progress.xpRawToday,
    xpCountedToday: progress.xpCountedToday,
    replaysToday: progress.replaysToday,
    xpWeek: progress.xpWeek,
    xpMonth: progress.xpMonth,
    xpYear: progress.xpYear,
    claimedMilestones: progress.claimedMilestones,
    pendingXpQueue: progress.pendingXpQueue.slice(-250),
    leaderboardProfile: progress.leaderboardProfile,
    showdown: progress.showdown,
  };
  const serialized = JSON.stringify(stored);
  try {
    localStorage.setItem(STORAGE_KEY, serialized);
  } catch {
    // Storage full or disabled; native preferences may still persist below.
  }
  if (isNativeApp()) {
    void Preferences.set({ key: STORAGE_KEY, value: serialized }).catch(() => undefined);
  }
}

export function clearProgress(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
    LEGACY_KEYS.forEach((key) => localStorage.removeItem(key));
  } catch {
    // Ignore.
  }
  clearActiveRunCheckpoint();
  if (isNativeApp()) {
    void Preferences.remove({ key: STORAGE_KEY }).catch(() => undefined);
    void Preferences.remove({ key: ACTIVE_RUN_STORAGE_KEY }).catch(() => undefined);
    LEGACY_KEYS.forEach((key) => {
      void Preferences.remove({ key }).catch(() => undefined);
    });
  }
}

/** The level to open: the player's furthest unlocked level (capped at the last level that exists). */
export function currentLevelId(progress: Progress): number {
  return Math.min(progress.unlockedLevel, lastLevelId());
}

export function nextLevelId(levelId: number): number | null {
  const index = LEVELS.findIndex((level) => level.id === levelId);
  return index >= 0 && index < LEVELS.length - 1 ? LEVELS[index + 1].id : null;
}

/** Formats whole seconds as m:ss (e.g. 0:42, 2:05). */
export function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/** True when clearing `levelId` completes its county chapter for the very first time. */
export function willCompleteChapter(progress: Progress, levelId: number): boolean {
  const chapter = chapterOf(levelId);
  if (chapterComplete(progress, chapter)) return false;
  return chapter.levelIds.every((id) => id === levelId || progress.cleared.includes(id));
}

/** Rolls for a free booster drop on a first-time clean (booster-free) campaign clear once boosters unlock. */
export function rollCleanBoosterDrop(
  progress: Progress,
  levelId: number,
  usedBooster: boolean,
  random: () => number = Math.random,
): BoosterId | null {
  if (usedBooster || progress.cleared.includes(levelId)) return null;
  const unlocked = BOOSTERS.filter((booster) => levelId >= booster.unlockLevel);
  if (unlocked.length === 0 || random() >= CLEAN_BOOSTER_DROP_CHANCE) return null;
  return unlocked[Math.floor(random() * unlocked.length)].id;
}

const newEventId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `xp-${Date.now()}-${Math.floor(Math.random() * 1e9)}`;

function isLevelCompletionEvent(kind: XpEventKind): boolean {
  return kind === 'first_clear' || kind === 'replay_clear' || kind === 'daily_clear' || kind === 'neighbor_clear';
}

function addPeriodActivity(
  tally: PeriodTally,
  countedXp: number,
  earnedThreeStar: boolean,
  day: string,
  isoNow: string,
  clearSeconds = 0,
): PeriodTally {
  const playDays = tally.playDays.includes(day) ? tally.playDays : [...tally.playDays, day];
  const safeClearSec = Number.isFinite(clearSeconds) && clearSeconds > 0 ? Math.max(1, Math.round(clearSeconds)) : 0;
  return {
    ...tally,
    countedXp: tally.countedXp + countedXp,
    threeStarClears: tally.threeStarClears + (earnedThreeStar ? 1 : 0),
    levelsCleared: tally.levelsCleared + (safeClearSec > 0 ? 1 : 0),
    totalClearSeconds: tally.totalClearSeconds + safeClearSec,
    playDays,
    reachedAt: countedXp > 0 ? isoNow : tally.reachedAt,
  };
}

interface InternalXpEventSpec {
  kind: XpEventKind;
  ref: string;
  rawXp: number;
  milestoneKey?: string;
  earnedThreeStar?: boolean;
  levelKey?: string;
  tier?: PuzzleTier;
  stars?: 2 | 3;
  usedBooster?: boolean;
  clearSeconds?: number;
  clearMs?: number;
  tileCount?: number;
  streak?: number;
  timingVersion?: 1 | 2;
  boardVersion?: 1 | 2;
  proof?: ReplayProof | null;
}

/** Applies a batch of Pop Cans events atomically (cap, period tallies, milestones, and offline sync queue). */
function applyXpBatch(
  initial: Progress,
  specs: InternalXpEventSpec[],
  opts: { skipServerQueue?: boolean; now?: number } = {},
): Progress {
  const now = opts.now ?? Date.now();
  const isoNow = new Date(now).toISOString();
  let state = settleXpPeriods(initial, now);
  const claimed = new Set(state.claimedMilestones);
  const queued = [...state.pendingXpQueue];

  for (const spec of specs) {
    if (spec.rawXp <= 0) continue;
    if (spec.milestoneKey && claimed.has(spec.milestoneKey)) continue;
    if (spec.milestoneKey) claimed.add(spec.milestoneKey);

    const exempt = isMilestoneExempt(spec.kind);
    const cap = applyDailyCap(spec.rawXp, exempt, state.xpCountedToday);
    const completionSeconds = isLevelCompletionEvent(spec.kind) ? (spec.clearSeconds ?? 0) : 0;
    state = {
      ...state,
      popCans: state.popCans + cap.rawXp,
      xpRawToday: state.xpRawToday + cap.rawXp,
      xpCountedToday: cap.nextCountedToday,
      xpWeek: addPeriodActivity(
        state.xpWeek,
        cap.countedXp,
        Boolean(spec.earnedThreeStar),
        state.xpDay,
        isoNow,
        completionSeconds,
      ),
      xpMonth: addPeriodActivity(
        state.xpMonth,
        cap.countedXp,
        Boolean(spec.earnedThreeStar),
        state.xpDay,
        isoNow,
        completionSeconds,
      ),
      xpYear: addPeriodActivity(
        state.xpYear,
        cap.countedXp,
        Boolean(spec.earnedThreeStar),
        state.xpDay,
        isoNow,
        completionSeconds,
      ),
    };
    if (!opts.skipServerQueue) {
      queued.push({
        id: newEventId(),
        kind: spec.kind,
        ref: spec.ref,
        rawXp: cap.rawXp,
        countedXp: cap.countedXp,
        createdAt: isoNow,
        levelKey: spec.levelKey,
        tier: spec.tier,
        stars: spec.stars,
        usedBooster: spec.usedBooster,
        clearSeconds: spec.clearSeconds,
        clearMs: spec.clearMs,
        tileCount: spec.tileCount,
        streak: spec.streak,
        timingVersion: spec.timingVersion ?? spec.proof?.timingVersion,
        boardVersion: spec.boardVersion ?? spec.proof?.boardVersion,
        proof: spec.proof ?? null,
      });
    }
  }

  return {
    ...state,
    claimedMilestones: Array.from(claimed),
    pendingXpQueue: queued.slice(-250),
  };
}

function summarizeGrantLines(progress: Progress, lines: XpGrantLine[], now = Date.now()): XpGrantSummary {
  const settled = settleXpPeriods(progress, now);
  let countedToday = settled.xpCountedToday;
  let rawTotal = 0;
  let countedTotal = 0;
  let cappedAmount = 0;
  const activeLines = lines.filter((line) => line.xp > 0);
  for (const line of activeLines) {
    const cap = applyDailyCap(line.xp, Boolean(line.exempt), countedToday);
    rawTotal += cap.rawXp;
    countedTotal += cap.countedXp;
    cappedAmount += cap.cappedAmount;
    countedToday = cap.nextCountedToday;
  }
  return {
    lines: activeLines,
    rawTotal,
    countedTotal,
    cappedAmount,
    countedTodayAfter: countedToday,
  };
}

export function previewCampaignWinXp(
  progress: Progress,
  level: Level,
  earnedStars: 2 | 3,
  usedBooster: boolean,
  now = Date.now(),
): XpGrantSummary {
  const settled = settleXpPeriods(progress, now);
  const alreadyCleared = settled.cleared.includes(level.id);
  const prevStars = levelStars(settled, level);
  const countyJustCompleted = willCompleteChapter(settled, level.id);
  const priorReplays = settled.replaysToday[level.key] ?? 0;
  const calc = campaignClearPopCans({
    alreadyCleared,
    prevStars,
    stars: earnedStars,
    tier: level.difficulty.tier,
    usedBooster,
    priorReplaysToday: priorReplays,
    countyJustCompleted,
  });
  const lines: XpGrantLine[] = [];
  if (calc.firstClearXp > 0) lines.push({ label: 'First clear', xp: calc.firstClearXp });
  if (calc.replayXp > 0) lines.push({ label: 'Replay clear', xp: calc.replayXp });
  if (calc.threeStarXp > 0) lines.push({ label: '3★ Clean Harvest', xp: calc.threeStarXp });
  if (calc.countyBonusXp > 0) lines.push({ label: 'County Complete', xp: calc.countyBonusXp, exempt: true });
  return summarizeGrantLines(settled, lines, now);
}

export function previewDailyWinXp(
  progress: Progress,
  dateKey: string,
  now = Date.now(),
): XpGrantSummary {
  const settled = settleXpPeriods(progress, now);
  const alreadyDone = isWeeklyDone(settled, dateKey);
  const continuesStreak = continuesWeeklyStreak(settled.lastDailyDate, dateKey);
  const nextStreak = continuesStreak ? settled.dailyStreak + 1 : 1;
  const calc = dailyPuzzlePopCans(nextStreak, alreadyDone);
  const lines: XpGrantLine[] = [];
  if (calc.baseXp > 0) lines.push({ label: 'Weekly Puzzle', xp: calc.baseXp });
  if (calc.streakXp > 0) lines.push({ label: `${nextStreak}-week streak`, xp: calc.streakXp });
  return summarizeGrantLines(settled, lines, now);
}

export function previewNeighborWinXp(
  progress: Progress,
  day: string,
  now = Date.now(),
): XpGrantSummary {
  const settled = settleXpPeriods(progress, now);
  const already = settled.neighborPostcards.includes(day) || settled.claimedMilestones.includes(`neighbor:${day}`);
  const xp = neighborPostcardPopCans(already);
  return summarizeGrantLines(settled, xp > 0 ? [{ label: "Neighbor's Postcard", xp }] : [], now);
}

/** Records a win: coins (plus county milestone bonus), Pop Cans XP, stars, best time/score, optional booster drop, and next unlock. */
export function recordWin(
  progress: Progress,
  levelId: number,
  reward: number,
  clearSeconds?: number,
  score?: number,
  earnedStars: 2 | 3 = 3,
  bonusBooster: BoosterId | null = null,
  opts: { usedBooster?: boolean; proof?: ReplayProof | null; devFinished?: boolean; now?: number } = {},
): Progress {
  const now = opts.now ?? Date.now();
  const settled = settleXpPeriods(progress, now);
  const level = levelById(levelId);
  const next = nextLevelId(levelId);
  const key = keyById.get(levelId);
  const alreadyCleared = settled.cleared.includes(levelId);
  const prevStars = levelStars(settled, level);
  const countyJustCompleted = willCompleteChapter(settled, levelId);
  const usedBooster = opts.usedBooster ?? earnedStars < 3;
  const priorReplays = key ? (settled.replaysToday[key] ?? 0) : 0;

  const stars = { ...settled.stars };
  const bestTimes = { ...settled.bestTimes };
  const bestScores = { ...settled.bestScores };
  if (key) {
    stars[key] = (Math.max(stars[key] ?? 0, earnedStars) as 2 | 3);
  }
  if (key && !opts.devFinished && clearSeconds !== undefined && clearSeconds > 0) {
    const prev = bestTimes[key];
    if (prev === undefined || clearSeconds < prev) bestTimes[key] = Math.round(clearSeconds);
  }
  if (key && !opts.devFinished && score !== undefined && score > prevOrZero(bestScores[key])) {
    bestScores[key] = Math.round(score);
  }
  const boosters = bonusBooster
    ? { ...settled.boosters, [bonusBooster]: settled.boosters[bonusBooster] + 1 }
    : settled.boosters;

  const replaysToday =
    alreadyCleared && key ? { ...settled.replaysToday, [key]: priorReplays + 1 } : settled.replaysToday;

  let updated: Progress = {
    ...settled,
    coins: settled.coins + reward + (countyJustCompleted ? COUNTY_BONUS_COINS : 0),
    cleared: alreadyCleared ? settled.cleared : [...settled.cleared, levelId].sort((a, b) => a - b),
    unlockedLevel: next && next > settled.unlockedLevel ? next : settled.unlockedLevel,
    levelsSinceSnapshot: level.postcard ? settled.levelsSinceSnapshot : settled.levelsSinceSnapshot + 1,
    boosters,
    stars,
    bestTimes,
    bestScores,
    replaysToday,
  };

  if (key && !opts.devFinished) {
    const xpCalc = campaignClearPopCans({
      alreadyCleared,
      prevStars,
      stars: earnedStars,
      tier: level.difficulty.tier,
      usedBooster,
      priorReplaysToday: priorReplays,
      countyJustCompleted,
    });
    const specs: InternalXpEventSpec[] = [];
    if (xpCalc.firstClearXp > 0) {
      specs.push({
        kind: 'first_clear',
        ref: key,
        rawXp: xpCalc.firstClearXp,
        milestoneKey: `first:${key}`,
        earnedThreeStar: xpCalc.threeStarXp === 0 && earnedStars === 3,
        levelKey: key,
        tier: level.difficulty.tier,
        stars: earnedStars,
        usedBooster,
        clearSeconds,
        timingVersion: opts.proof?.timingVersion,
        boardVersion: opts.proof?.boardVersion,
        proof: opts.proof,
      });
    }
    if (xpCalc.replayXp > 0) {
      specs.push({
        kind: 'replay_clear',
        ref: `${key}:${settled.xpDay}:${priorReplays}`,
        rawXp: xpCalc.replayXp,
        levelKey: key,
        tier: level.difficulty.tier,
        stars: earnedStars,
        usedBooster,
        clearSeconds,
        timingVersion: opts.proof?.timingVersion,
        boardVersion: opts.proof?.boardVersion,
        proof: opts.proof,
      });
    }
    if (xpCalc.threeStarXp > 0) {
      specs.push({
        kind: 'three_star_bonus',
        ref: key,
        rawXp: xpCalc.threeStarXp,
        milestoneKey: `star3:${key}`,
        earnedThreeStar: true,
        levelKey: key,
        tier: level.difficulty.tier,
        stars: 3,
        usedBooster: false,
        clearSeconds,
        timingVersion: opts.proof?.timingVersion,
        boardVersion: opts.proof?.boardVersion,
        proof: opts.proof,
      });
    }
    if (xpCalc.countyBonusXp > 0) {
      specs.push({
        kind: 'county_complete',
        ref: `county-${level.chapter}`,
        rawXp: xpCalc.countyBonusXp,
        milestoneKey: `county:${level.chapter}`,
        levelKey: key,
      });
    }
    updated = applyXpBatch(updated, specs, { now });
  }

  // Unlock verified Neighbor Invite (+75 Coins, 0 Pop Cans) once the player clears Level 3.
  if (
    !opts.devFinished &&
    updated.referredByCode &&
    !updated.referredRewardClaimed &&
    updated.cleared.length >= REFERRAL_REQUIRED_CLEARS
  ) {
    updated = {
      ...updated,
      coins: updated.coins + REFERRAL_REWARD_COINS,
      referredRewardClaimed: true,
    };
  }

  return countyJustCompleted ? addDiesel(updated, COUNTY_BONUS_DIESEL, now) : updated;
}

function prevOrZero(value: number | undefined): number {
  return value ?? 0;
}

export function levelStars(progress: Progress, level: Pick<Level, 'id' | 'key'>): 0 | 2 | 3 {
  if (progress.stars[level.key]) return progress.stars[level.key];
  return progress.cleared.includes(level.id) ? 3 : 0;
}

/** Updates the persisted post-level interstitial counter after a level clear. */
export function advanceInterstitialCadence(progress: Progress, showedInterstitial: boolean): Progress {
  return {
    ...progress,
    levelsSinceInterstitial: showedInterstitial ? 0 : progress.levelsSinceInterstitial + 1,
  };
}

/** Records a player's 1-tap local vote for which Midwest state edition to expand to next. */
export function recordNextStateVote(progress: Progress, stateCode: string | null): Progress {
  const nextVote =
    stateCode && stateCode !== DEFAULT_STATE_CODE && VALID_STATE_CODES.has(stateCode) ? stateCode : null;
  return {
    ...progress,
    votedNextState: nextVote,
  };
}

export function totalStars(progress: Progress): number {
  return LEVELS.reduce((sum, level) => sum + levelStars(progress, level), 0);
}

export function chapterStars(progress: Progress, chapter: Chapter): number {
  return chapter.levelIds.reduce((sum, id) => sum + levelStars(progress, levelById(id)), 0);
}

export function hasGoldRibbon(progress: Progress, level: Level): boolean {
  const best = progress.bestTimes[level.key];
  return best !== undefined && best <= parSeconds(level);
}

export function goldRibbonCount(progress: Progress): number {
  return LEVELS.filter((level) => hasGoldRibbon(progress, level)).length;
}

export function chapterRibbons(progress: Progress, chapter: Chapter): number {
  return chapter.levelIds.filter((id) => hasGoldRibbon(progress, levelById(id))).length;
}

export function totalScore(progress: Progress): number {
  return Object.values(progress.bestScores).reduce((sum, pts) => sum + pts, 0);
}

/** Cumulative best clear seconds across all distinct puzzles the player has passed so far. */
export function lifetimeClearStats(progress: Progress): { levelsCleared: number; totalClearSeconds: number } {
  let levelsCleared = 0;
  let totalClearSeconds = 0;
  for (const sec of Object.values(progress.bestTimes)) {
    if (Number.isFinite(sec) && sec > 0) {
      levelsCleared += 1;
      totalClearSeconds += Math.round(sec);
    }
  }
  return { levelsCleared, totalClearSeconds };
}

/** Updates the persisted gameplay-neutral Supporter Pass flag after billing startup/purchase/restore. */
export function setSupporterPassStatus(progress: Progress, hasSupporterPass: boolean): Progress {
  if (progress.hasSupporterPass === hasSupporterPass) return progress;
  return {
    ...progress,
    hasSupporterPass,
  };
}

/** Central Time (`America/Chicago`) calendar date as YYYY-MM-DD (matches Pop Cans & Daily Rewards rollover). */
export function todayDateKey(now: number | Date = Date.now()): string {
  return chicagoDateKey(now);
}

/** Central Time (`America/Chicago`) Monday YYYY-MM-DD for the current Monday–Sunday Weekly Puzzle. */
export function currentWeekKey(now: number | Date = Date.now()): string {
  return chicagoWeekKey(now);
}

function previousDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d - 1));
  return utc.toISOString().slice(0, 10);
}

function mondayWeekStartForDateKey(dateKey: string): string {
  return periodKeysForDateKey(dateKey).weekKey;
}

function previousMondayWeekKey(dateKey: string): string {
  const start = mondayWeekStartForDateKey(dateKey);
  const [y, m, d] = start.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d - 7));
  return utc.toISOString().slice(0, 10);
}

/** True when the player has already completed the Weekly Puzzle for `weekOrDateKey` (backwards compatible with legacy mid-week dates). */
export function isWeeklyDone(progress: Progress, weekOrDateKey: string): boolean {
  if (!progress.lastDailyDate) return false;
  if (progress.lastDailyDate === weekOrDateKey) return true;
  return mondayWeekStartForDateKey(progress.lastDailyDate) === mondayWeekStartForDateKey(weekOrDateKey);
}

function continuesWeeklyStreak(lastDate: string | null, weekOrDateKey: string): boolean {
  if (!lastDate) return false;
  if (lastDate === previousDateKey(weekOrDateKey)) return true;
  return mondayWeekStartForDateKey(lastDate) === previousMondayWeekKey(weekOrDateKey);
}

export function recordDailyWin(
  progress: Progress,
  dateKey: string,
  reward: number,
  clearSeconds: number,
  score: number,
  /** Set when today's Daily Puzzle was a featured player photo. */
  featured = false,
  opts: {
    stars?: 2 | 3;
    usedBooster?: boolean;
    usedRescue?: boolean;
    /** Active wall-clock milliseconds (pausing when backgrounded or modal open). */
    elapsedMs?: number;
    clearMs?: number;
    tileCount?: number;
    proof?: ReplayProof | null;
    devFinished?: boolean;
    now?: number;
  } = {},
): Progress {
  const now = opts.now ?? Date.now();
  const isoNow = new Date(now).toISOString();
  let settled = settleXpPeriods(progress, now);
  const key = featured ? `featured-${dateKey}` : `daily-${dateKey}`;
  if (featured) settled = recordNeighborPostcard(settled, dateKey, 0, 0, { awardXp: false, now });

  const earnedStars = opts.stars ?? 3;
  const usedBooster = Boolean(opts.usedBooster || opts.usedRescue || earnedStars < 3);
  const isCleanThreeStar = earnedStars === 3 && !usedBooster && !opts.usedRescue;

  const suppliedMs = opts.elapsedMs ?? opts.clearMs;
  const rawElapsedMs =
    suppliedMs !== undefined && Number.isFinite(suppliedMs) && suppliedMs > 0
      ? Math.round(suppliedMs)
      : clearSeconds > 0
        ? Math.round(clearSeconds * 1000)
        : 0;
  const floorMs = minPhysicalDailyClearMs(opts.tileCount ?? 16);
  const validCleanMs = !opts.devFinished && isCleanThreeStar && rawElapsedMs >= floorMs ? rawElapsedMs : null;

  const prevCleanBest = settled.bestCleanDailyMs[dateKey];
  const improvedCleanTime =
    validCleanMs !== null && (prevCleanBest === undefined || validCleanMs < prevCleanBest);
  const bestCleanDailyMs = improvedCleanTime
    ? sanitizeCleanDailyMsMap({ ...settled.bestCleanDailyMs, [dateKey]: validCleanMs })
    : settled.bestCleanDailyMs;

  const bestTimes = { ...settled.bestTimes };
  const bestScores = { ...settled.bestScores };
  const stars = { ...settled.stars };
  stars[key] = (Math.max(stars[key] ?? 0, earnedStars) as 2 | 3);
  if (clearSeconds > 0 && (bestTimes[key] === undefined || clearSeconds < bestTimes[key])) {
    bestTimes[key] = Math.round(clearSeconds);
  }
  if (score > 0 && (bestScores[key] === undefined || score > bestScores[key])) {
    bestScores[key] = Math.round(score);
  }

  // Same-week replay: 0 extra Pop Cans and 0 bonus coins; only updates clean 3★ best time if faster & clean.
  if (isWeeklyDone(settled, dateKey)) {
    let replayNext: Progress = settleXpPeriods(
      {
        ...settled,
        stars,
        bestTimes,
        bestCleanDailyMs,
        bestScores,
      },
      now,
    );
    if (improvedCleanTime && validCleanMs !== null && !opts.devFinished) {
      const speedEvent: PendingXpEvent = {
        id: newEventId(),
        kind: 'daily_speed',
        ref: `${dateKey}:${validCleanMs}`,
        rawXp: 0,
        countedXp: 0,
        createdAt: isoNow,
        levelKey: key,
        stars: 3,
        usedBooster: false,
        clearSeconds,
        clearMs: validCleanMs,
        tileCount: opts.tileCount,
        proof: opts.proof ?? null,
      };
      const queued: PendingXpEvent[] = [...replayNext.pendingXpQueue, speedEvent].slice(-250);
      replayNext = { ...replayNext, pendingXpQueue: queued };
    }
    return replayNext;
  }

  const continuesStreak = continuesWeeklyStreak(settled.lastDailyDate, dateKey);
  const nextStreak = continuesStreak ? settled.dailyStreak + 1 : 1;
  let updated: Progress = settleXpPeriods(
    {
      ...settled,
      coins: settled.coins + reward,
      dailyStreak: nextStreak,
      lastDailyDate: dateKey,
      stars,
      bestTimes,
      bestCleanDailyMs,
      bestScores,
    },
    now,
  );
  if (!opts.devFinished) {
    const calc = dailyPuzzlePopCans(nextStreak, false);
    updated = applyXpBatch(
      updated,
      [
        {
          kind: 'daily_clear',
          ref: dateKey,
          rawXp: calc.totalRawXp,
          milestoneKey: `daily:${dateKey}`,
          earnedThreeStar: isCleanThreeStar,
          levelKey: key,
          stars: earnedStars,
          usedBooster,
          clearSeconds,
          clearMs: validCleanMs ?? undefined,
          tileCount: opts.tileCount,
          streak: nextStreak,
          timingVersion: opts.proof?.timingVersion,
          boardVersion: opts.proof?.boardVersion,
          proof: opts.proof,
        },
      ],
      { now },
    );
  }
  return updated;
}

export function countiesCompleted(progress: Progress): number {
  return CHAPTERS.filter((chapter) => chapterComplete(progress, chapter)).length;
}

export function iowaRankTitle(progress: Progress): string {
  return rankForPopCans(progress.popCans).title;
}

export function periodTally(progress: Progress, period: LeaderboardPeriod, now = Date.now()): PeriodTally {
  const settled = settleXpPeriods(progress, now);
  if (period === 'week') return settled.xpWeek;
  if (period === 'month') return settled.xpMonth;
  return settled.xpYear;
}

export function levelById(levelId: number): Level {
  return LEVELS.find((level) => level.id === levelId) ?? LEVELS[0];
}

export function chapterOf(levelId: number): Chapter {
  return CHAPTERS[levelById(levelId).chapter];
}

export const POSTCARD_LEVELS = LEVELS.filter((level) => level.postcard);

export function postcardsCollected(progress: Progress): number {
  return POSTCARD_LEVELS.filter((level) => progress.cleared.includes(level.id)).length;
}

export function chapterProgress(progress: Progress, chapter: Chapter): number {
  return chapter.levelIds.filter((id) => progress.cleared.includes(id)).length;
}

export function chapterComplete(progress: Progress, chapter: Chapter): boolean {
  return chapterProgress(progress, chapter) === chapter.levelIds.length;
}

/** Coins earned for a photo submission today (0 if today's America/Chicago thank-you was already paid or on resubmission). */
export function photoSubmissionReward(progress: Progress, dateKey: string, isResubmit = false): number {
  if (isResubmit) return 0;
  return progress.lastPhotoSubmitDate === dateKey ? 0 : SUBMISSION_BONUS_COINS;
}

export function recordPhotoSubmission(progress: Progress, dateKey: string, isResubmit = false): Progress {
  if (isResubmit) return progress;
  const coins = photoSubmissionReward(progress, dateKey, false);
  return { ...progress, coins: progress.coins + coins, lastPhotoSubmitDate: dateKey };
}

/** Marks a Neighbor Gallery photo as recently seen (moving it to the end of the ring buffer). */
export function markCommunityPhotoSeen(progress: Progress, photoId: string): Progress {
  if (!photoId) return progress;
  const filtered = progress.seenCommunityPhotos.filter((id) => id !== photoId);
  return {
    ...progress,
    seenCommunityPhotos: [...filtered, photoId].slice(-120),
  };
}

/** True when clearing `clearedLevelId` qualifies for a Between-Level Roadside Snapshot card. */
export function shouldShowRoadsideSnapshot(
  progress: Progress,
  clearedLevelId: number,
  hasUnseenRoadside = false,
): boolean {
  const level = levelById(clearedLevelId);
  if (level.postcard) return false;
  if (hasUnseenRoadside && progress.levelsSinceSnapshot >= 1) return true;
  return progress.levelsSinceSnapshot >= ROADSIDE_SNAPSHOT_CADENCE;
}

/** Resets the between-level counter and records the displayed Neighbor Snapshot as seen. */
export function markRoadsideSnapshotShown(progress: Progress, photoId: string): Progress {
  const updated = markCommunityPhotoSeen(progress, photoId);
  const filteredRoadside = updated.seenRoadsidePhotos.filter((id) => id !== photoId);
  return {
    ...updated,
    seenRoadsidePhotos: photoId ? [...filteredRoadside, photoId].slice(-120) : updated.seenRoadsidePhotos,
    levelsSinceSnapshot: 0,
  };
}

/** Adds a featured day to the Neighbors' Postcards album (+100 Pop Cans the first time that day is collected). */
export function recordNeighborPostcard(
  progress: Progress,
  day: string,
  clearSeconds = 0,
  score = 0,
  opts: { awardXp?: boolean; stars?: 2 | 3; usedBooster?: boolean; proof?: ReplayProof | null; devFinished?: boolean; now?: number } = {},
): Progress {
  const now = opts.now ?? Date.now();
  const settled = settleXpPeriods(progress, now);
  const key = `featured-${day}`;
  const alreadyCollected = settled.neighborPostcards.includes(day) || settled.claimedMilestones.includes(`neighbor:${day}`);
  const bestTimes = { ...settled.bestTimes };
  const bestScores = { ...settled.bestScores };
  if (!opts.devFinished && clearSeconds > 0 && (bestTimes[key] === undefined || clearSeconds < bestTimes[key])) {
    bestTimes[key] = Math.round(clearSeconds);
  }
  if (!opts.devFinished && score > 0 && (bestScores[key] === undefined || score > bestScores[key])) {
    bestScores[key] = Math.round(score);
  }
  const neighborPostcards = settled.neighborPostcards.includes(day)
    ? settled.neighborPostcards
    : [...settled.neighborPostcards, day].sort();

  let updated: Progress = {
    ...settled,
    neighborPostcards,
    claimedMilestones: settled.claimedMilestones.includes(`neighbor:${day}`)
      ? settled.claimedMilestones
      : [...settled.claimedMilestones, `neighbor:${day}`],
    bestTimes,
    bestScores,
  };

  if (opts.awardXp !== false && !alreadyCollected && !opts.devFinished) {
    const rawXp = neighborPostcardPopCans(false);
    const earnedStars = opts.stars ?? 3;
    // Remove pre-added milestone so applyXpBatch records it cleanly.
    updated = applyXpBatch(
      { ...updated, claimedMilestones: settled.claimedMilestones },
      [
        {
          kind: 'neighbor_clear',
          ref: day,
          rawXp,
          milestoneKey: `neighbor:${day}`,
          earnedThreeStar: earnedStars === 3,
          levelKey: key,
          stars: earnedStars,
          usedBooster: opts.usedBooster ?? earnedStars < 3,
          clearSeconds,
          proof: opts.proof,
        },
      ],
      { now },
    );
  }
  return updated;
}

export interface PhotoXpNotice {
  id: string;
  title: string;
  county: string;
  town: string;
  photo?: string;
  credit?: string;
  featuredOn?: string;
  kind: 'approved' | 'featured';
  coins: number;
  /** Sweet Corn (diesel) granted alongside Coins on approval. */
  diesel: number;
  /** Always 0 — photo approvals reward Coins & Sweet Corn rather than Pop Cans so Monthly/Yearly Prize Boards stay 100% puzzle skill. */
  xp: number;
}

/**
 * Pays one-time two-tier rewards when any of the player's submitted photos become approved
 * (+100 Coins + 1 Sweet Corn) or picked as the Weekly Neighbor Puzzle (+250 Coins).
 * Never awards Pop Cans so Monthly & Yearly Prize Boards cannot be skewed by photo uploads.
 */
export function reconcilePhotoSubmissionXp(
  progress: Progress,
  submissions: ReadonlyArray<{
    id: string;
    title: string;
    county?: string;
    town?: string;
    photo?: string;
    credit?: string;
    status: string;
    featuredOn?: string;
    galleryPublished?: boolean;
  }>,
  now = Date.now(),
): { progress: Progress; notices: PhotoXpNotice[] } {
  const settled = settleXpPeriods(progress, now);
  const notices: PhotoXpNotice[] = [];
  let bonusCoins = 0;
  let bonusDiesel = 0;
  const nextMilestones = [...settled.claimedMilestones];

  for (const item of submissions) {
    const approvedKey = `photo_approved:${item.id}`;
    const featuredKey = `photo_featured:${item.id}`;
    const isFeatured = Boolean(item.featuredOn);
    const isApproved = item.status === 'approved' || Boolean(item.galleryPublished) || isFeatured;
    const cleanCounty = (item.county ?? 'Iowa').trim() || 'Iowa';
    const cleanTown = (item.town ?? '').trim();

    if (isApproved && !nextMilestones.includes(approvedKey)) {
      nextMilestones.push(approvedKey);
      bonusCoins += PHOTO_APPROVED_COINS;
      bonusDiesel += PHOTO_APPROVED_DIESEL;
      notices.push({
        id: item.id,
        title: item.title || 'Your hometown photo',
        county: cleanCounty,
        town: cleanTown,
        photo: item.photo,
        credit: item.credit,
        featuredOn: item.featuredOn,
        kind: 'approved',
        coins: PHOTO_APPROVED_COINS,
        diesel: PHOTO_APPROVED_DIESEL,
        xp: 0,
      });
    }
    if (isFeatured && !nextMilestones.includes(featuredKey)) {
      nextMilestones.push(featuredKey);
      bonusCoins += PHOTO_FEATURED_BONUS_COINS;
      notices.push({
        id: item.id,
        title: item.title || 'Your hometown photo',
        county: cleanCounty,
        town: cleanTown,
        photo: item.photo,
        credit: item.credit,
        featuredOn: item.featuredOn,
        kind: 'featured',
        coins: PHOTO_FEATURED_BONUS_COINS,
        diesel: 0,
        xp: 0,
      });
    }
  }

  if (bonusCoins === 0 && bonusDiesel === 0) return { progress: settled, notices: [] };
  let updated: Progress = {
    ...settled,
    coins: settled.coins + bonusCoins,
    claimedMilestones: nextMilestones,
  };
  if (bonusDiesel > 0) {
    updated = addDiesel(updated, bonusDiesel, now);
  }
  return {
    progress: updated,
    notices,
  };
}

export function activeInviteCode(progress: Progress): string {
  return progress.leaderboardProfile?.handle || progress.inviteCode;
}

/** Returns the player's voluntary Iowa Home County (prefers explicit homeCounty, falling back to leaderboardProfile). */
export function effectiveHomeCounty(progress: Progress): string | null {
  const direct = (progress.homeCounty ?? '').trim();
  if (direct && direct !== 'Outside Iowa') return direct;
  const fromProfile = (progress.leaderboardProfile?.homeCounty ?? '').trim();
  if (fromProfile && fromProfile !== 'Outside Iowa') return fromProfile;
  return null;
}

/** Updates the player's voluntary Home County without requiring GPS or leaderboard enrollment. */
export function setHomeCounty(progress: Progress, county: string | null): Progress {
  const clean = (county ?? '').trim();
  return {
    ...progress,
    homeCounty: clean.length >= 3 ? clean : null,
  };
}

export function validateInviteCodeInput(
  progress: Progress,
  rawCode: string,
): { ok: true; code: string } | { ok: false; reason: string } {
  if (progress.referredByCode) {
    return { ok: false, reason: `You already linked Neighbor Code ${progress.referredByCode}.` };
  }
  const clean = normalizeInviteCode(rawCode);
  if (clean.length < 3 || clean.length > 20 || !/^[A-Z0-9_-]+$/.test(clean)) {
    return { ok: false, reason: 'Enter a 3–20 character Neighbor Code or Leaderboard handle.' };
  }
  const ownCode = normalizeInviteCode(progress.inviteCode);
  const ownHandle = progress.leaderboardProfile ? normalizeInviteCode(progress.leaderboardProfile.handle) : '';
  if (clean === ownCode || (ownHandle && clean === ownHandle)) {
    return { ok: false, reason: "You can't enter your own Neighbor Code — share it with a friend!" };
  }
  return { ok: true, code: clean };
}

/**
 * Links a neighbor's invite code. If the player has already cleared 3+ campaign levels,
 * immediately unlocks +75 Coins (0 Pop Cans); otherwise holds pending until Level 3 is cleared.
 */
export function applyNeighborInviteCode(
  progress: Progress,
  rawCode: string,
): { progress: Progress; ok: boolean; error?: string; unlockedCoins: number } {
  const check = validateInviteCodeInput(progress, rawCode);
  if (!check.ok) return { progress, ok: false, error: check.reason, unlockedCoins: 0 };

  const eligibleNow = progress.cleared.length >= REFERRAL_REQUIRED_CLEARS;
  const unlockedCoins = eligibleNow ? REFERRAL_REWARD_COINS : 0;
  return {
    ok: true,
    unlockedCoins,
    progress: {
      ...progress,
      referredByCode: check.code,
      referredRewardClaimed: eligibleNow,
      coins: progress.coins + unlockedCoins,
    },
  };
}

/**
 * Credits +75 Coins per newly verified neighbor referral (0 Pop Cans) on the inviter's device.
 */
export function reconcileInviterReferrals(
  progress: Progress,
  verifiedReferralIds: ReadonlyArray<string>,
): { progress: Progress; gainedCoins: number; newlyVerifiedCount: number } {
  const seen = new Set(progress.rewardedReferralIds);
  const fresh: string[] = [];
  for (const id of verifiedReferralIds) {
    const clean = id.trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      fresh.push(clean);
    }
  }
  const nextCount = Math.max(progress.invitedNeighborsCount, seen.size);
  if (fresh.length === 0 && nextCount === progress.invitedNeighborsCount) {
    return { progress, gainedCoins: 0, newlyVerifiedCount: 0 };
  }
  const gainedCoins = fresh.length * REFERRAL_REWARD_COINS;
  return {
    gainedCoins,
    newlyVerifiedCount: fresh.length,
    progress: {
      ...progress,
      coins: progress.coins + gainedCoins,
      invitedNeighborsCount: nextCount,
      rewardedReferralIds: [...progress.rewardedReferralIds, ...fresh].slice(-500),
    },
  };
}

/** Drops synced XP events from the offline queue and reconciles to authoritative server totals when provided. */
export function acknowledgeSyncedXpEvents(
  progress: Progress,
  syncedIds: string[],
  serverTotals?: {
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
  },
): Progress {
  const drop = new Set(syncedIds);
  const pendingXpQueue = progress.pendingXpQueue.filter((item) => !drop.has(item.id));
  return {
    ...progress,
    pendingXpQueue,
    popCans: serverTotals?.popCans !== undefined ? Math.max(progress.popCans, serverTotals.popCans) : progress.popCans,
    xpCountedToday: serverTotals?.xpCountedToday ?? progress.xpCountedToday,
    xpWeek:
      serverTotals?.weekCounted !== undefined
        ? {
            ...progress.xpWeek,
            countedXp: serverTotals.weekCounted,
            levelsCleared: serverTotals.weekLevelsCleared ?? progress.xpWeek.levelsCleared,
            totalClearSeconds: serverTotals.weekClearSeconds ?? progress.xpWeek.totalClearSeconds,
          }
        : progress.xpWeek,
    xpMonth:
      serverTotals?.monthCounted !== undefined
        ? {
            ...progress.xpMonth,
            countedXp: serverTotals.monthCounted,
            levelsCleared: serverTotals.monthLevelsCleared ?? progress.xpMonth.levelsCleared,
            totalClearSeconds: serverTotals.monthClearSeconds ?? progress.xpMonth.totalClearSeconds,
          }
        : progress.xpMonth,
    xpYear:
      serverTotals?.yearCounted !== undefined
        ? {
            ...progress.xpYear,
            countedXp: serverTotals.yearCounted,
            levelsCleared: serverTotals.yearLevelsCleared ?? progress.xpYear.levelsCleared,
            totalClearSeconds: serverTotals.yearClearSeconds ?? progress.xpYear.totalClearSeconds,
          }
        : progress.xpYear,
  };
}

/* ---------- Diesel (lives) ---------- */

/** Applies every can that has refilled by `now`. Returns the same object when nothing changed. */
export function settleDiesel(progress: Progress, now = Date.now()): Progress {
  if (progress.diesel >= MAX_DIESEL) {
    return progress.dieselRefillAt === null && progress.diesel === MAX_DIESEL
      ? progress
      : { ...progress, diesel: MAX_DIESEL, dieselRefillAt: null };
  }
  // A missing timer (old save) or one set suspiciously far ahead (clock changed) restarts from now.
  let refillAt = progress.dieselRefillAt;
  if (refillAt === null || refillAt - now > DIESEL_REFILL_MS) {
    return { ...progress, dieselRefillAt: now + DIESEL_REFILL_MS };
  }
  if (now < refillAt) return progress;
  let diesel = progress.diesel;
  while (diesel < MAX_DIESEL && now >= refillAt) {
    diesel += 1;
    refillAt += DIESEL_REFILL_MS;
  }
  return { ...progress, diesel, dieselRefillAt: diesel >= MAX_DIESEL ? null : refillAt };
}

export function hasUnlimitedDiesel(progress: Progress, now = Date.now()): boolean {
  return progress.unlimitedDieselUntil > now;
}

/** True when the player can start a road-trip level. */
export function canStartWithDiesel(progress: Progress, now = Date.now()): boolean {
  return hasUnlimitedDiesel(progress, now) || settleDiesel(progress, now).diesel > 0;
}

/** Burns one can (a lost or abandoned road-trip level). Unlimited diesel burns nothing. */
export function spendDiesel(progress: Progress, now = Date.now()): Progress {
  const settled = settleDiesel(progress, now);
  if (hasUnlimitedDiesel(settled, now) || settled.diesel <= 0) return settled;
  return {
    ...settled,
    diesel: settled.diesel - 1,
    // The refill clock starts when the tank stops being full.
    dieselRefillAt: settled.dieselRefillAt ?? now + DIESEL_REFILL_MS,
  };
}

/** Adds cans (rewarded ad, coin purchase, rewards). */
export function addDiesel(progress: Progress, cans: number, now = Date.now()): Progress {
  const settled = settleDiesel(progress, now);
  const diesel = Math.min(MAX_DIESEL, settled.diesel + cans);
  return { ...settled, diesel, dieselRefillAt: diesel >= MAX_DIESEL ? null : settled.dieselRefillAt };
}

/** Grants unlimited diesel for `ms` (stacks with any time already left). */
export function grantUnlimitedDiesel(progress: Progress, ms: number, now = Date.now()): Progress {
  return { ...progress, unlimitedDieselUntil: Math.max(progress.unlimitedDieselUntil, now) + ms };
}

/** "12:05" or "1:02:05" countdown. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/* ---------- Daily Rewards Ladder (0 Pop Cans — Fair-Play Safe) ---------- */

export function settleDailyRewards(progress: Progress, now = Date.now()): Progress {
  const day = chicagoDateKey(now);
  if (progress.dailyRewardsDay === day) return progress;
  return {
    ...progress,
    dailyRewardsDay: day,
    dailyRewardsClaimedStep: 0,
  };
}

export function currentDailyRewardStep(progress: Progress, now = Date.now()): number {
  const day = chicagoDateKey(now);
  if (progress.dailyRewardsDay !== day) return 0;
  return Math.max(0, Math.min(DAILY_REWARD_TIERS.length, progress.dailyRewardsClaimedStep));
}

export function hasUnclaimedDailyReward(progress: Progress, now = Date.now()): boolean {
  return currentDailyRewardStep(progress, now) < DAILY_REWARD_TIERS.length;
}

export function hasFreeDailyReward(progress: Progress, now = Date.now()): boolean {
  return currentDailyRewardStep(progress, now) === 0;
}

export function markDailyRewardsAutoShown(progress: Progress, now = Date.now()): Progress {
  const day = chicagoDateKey(now);
  if (progress.dailyRewardsAutoShownDay === day && progress.dailyRewardsDay === day) return progress;
  const settled = settleDailyRewards(progress, now);
  return {
    ...settled,
    dailyRewardsAutoShownDay: day,
  };
}

/**
 * Claims the next available step on today's Daily Rewards ladder.
 * Grants Coins, Unlimited Diesel, or 1 unlocked Booster — strictly 0 Pop Cans so Prize Boards stay 100% skill-based.
 */
export function claimNextDailyReward(
  progress: Progress,
  opts: { now?: number; random?: () => number } = {},
): { progress: Progress; claimed: DailyRewardTier | null; grantedBooster: BoosterId | null } {
  const now = opts.now ?? Date.now();
  const random = opts.random ?? Math.random;
  const day = chicagoDateKey(now);
  const settled = settleDailyRewards(progress, now);
  const step = currentDailyRewardStep(settled, now);
  if (step >= DAILY_REWARD_TIERS.length) {
    return { progress: settled, claimed: null, grantedBooster: null };
  }

  const tier = DAILY_REWARD_TIERS[step];
  let updated: Progress = {
    ...settled,
    dailyRewardsDay: day,
    dailyRewardsClaimedStep: step + 1,
    dailyRewardsAutoShownDay: day,
  };
  let grantedBooster: BoosterId | null = null;

  if (tier.kind === 'unlimited_diesel') {
    updated = grantUnlimitedDiesel(updated, tier.amount * MINUTE, now);
  } else if (tier.kind === 'coins') {
    updated = { ...updated, coins: updated.coins + tier.amount };
  } else if (tier.kind === 'booster') {
    const unlocked = BOOSTERS.filter((b) => updated.unlockedLevel >= b.unlockLevel);
    const pool = unlocked.length > 0 ? unlocked : [BOOSTERS[0]];
    const picked = pool[Math.min(pool.length - 1, Math.max(0, Math.floor(random() * pool.length)))];
    grantedBooster = picked.id;
    updated = {
      ...updated,
      boosters: {
        ...updated.boosters,
        [picked.id]: updated.boosters[picked.id] + tier.amount,
      },
    };
  }

  return { progress: updated, claimed: tier, grantedBooster };
}

/* ---------- Iowa Showdown (1v1 Pure-Skill Arena) ---------- */

export function canStartShowdown(progress: Progress, now = Date.now()): boolean {
  return settleShowdown(progress, now).showdown.tickets > 0;
}

/** Spends 1 Showdown Ticket when launching a 1v1 duel and starts the 3-hour regen timer if needed. */
export function spendShowdownTicket(progress: Progress, now = Date.now()): Progress {
  const settled = settleShowdown(progress, now);
  if (settled.showdown.tickets <= 0) return settled;
  const nextTickets = settled.showdown.tickets - 1;
  return {
    ...settled,
    showdown: {
      ...settled.showdown,
      tickets: nextTickets,
      ticketRefillAt: settled.showdown.ticketRefillAt ?? now + SHOWDOWN_TICKET_REFILL_MS,
      duelsPlayed: settled.showdown.duelsPlayed + 1,
    },
  };
}

/** Grants Showdown Tickets (e.g. +1 from rewarded ad or Dev Tools), capped at MAX_SHOWDOWN_TICKETS. */
export function addShowdownTickets(progress: Progress, count = 1, now = Date.now()): Progress {
  const settled = settleShowdown(progress, now);
  const nextTickets = Math.max(0, Math.min(MAX_SHOWDOWN_TICKETS, settled.showdown.tickets + Math.max(0, Math.floor(count))));
  return {
    ...settled,
    showdown: {
      ...settled.showdown,
      tickets: nextTickets,
      ticketRefillAt: nextTickets >= MAX_SHOWDOWN_TICKETS ? null : settled.showdown.ticketRefillAt,
    },
  };
}

/** Spends 40 Coins for +1 Showdown Ticket when below MAX_SHOWDOWN_TICKETS. */
export function buyShowdownTicketWithCoins(
  progress: Progress,
  now = Date.now(),
): { ok: boolean; progress: Progress } {
  const settled = settleShowdown(progress, now);
  if (settled.coins < SHOWDOWN_TICKET_COIN_COST || settled.showdown.tickets >= MAX_SHOWDOWN_TICKETS) {
    return { ok: false, progress: settled };
  }
  const withTicket = addShowdownTickets(settled, 1, now);
  return {
    ok: true,
    progress: {
      ...withTicket,
      coins: settled.coins - SHOWDOWN_TICKET_COIN_COST,
    },
  };
}

/**
 * Settles a completed (or forfeited) 1v1 Iowa Showdown duel:
 * - Winning advances `currentStreak` (`1..5`), awards the 5-step milestone reward, grants `+10` (`+15` on Win 5)
 *   Weekly Trophies, updates League standing, and wraps `currentStreak` back to `0` after claiming Win 5.
 * - Losing resets `currentStreak` to `0` and increments `losses`.
 */
export function recordShowdownOutcome(
  progress: Progress,
  params: {
    won: boolean;
    boardSeed: string;
    duelRef?: string;
    proof?: ReplayProof | null;
    devFinished?: boolean;
    now?: number;
    random?: () => number;
  },
): { progress: Progress; summary: ShowdownOutcomeSummary } {
  const now = params.now ?? Date.now();
  const random = params.random ?? Math.random;
  let state = settleXpPeriods(settleDiesel(progress, now), now);
  const prevShowdown = state.showdown;
  const prevStreak = prevShowdown.currentStreak >= 5 ? 0 : prevShowdown.currentStreak;
  const prevLeague = prevShowdown.league;

  if (!params.won) {
    const updated: Progress = {
      ...state,
      showdown: {
        ...prevShowdown,
        currentStreak: 0,
        losses: prevShowdown.losses + 1,
      },
    };
    return {
      progress: updated,
      summary: {
        won: false,
        milestoneStep: null,
        prevStreak,
        newStreak: 0,
        completedFullLadder: false,
        coinsGained: 0,
        popCansRaw: 0,
        popCansCounted: 0,
        popCansCapped: 0,
        boosterGranted: null,
        honeyJarsGained: 0,
        trophiesGained: 0,
        prevLeague,
        newLeague: prevLeague,
      },
    };
  }

  const milestoneStep = Math.min(5, Math.max(1, prevStreak + 1)) as 1 | 2 | 3 | 4 | 5;
  const completedFullLadder = milestoneStep === 5;
  const newStreak = completedFullLadder ? 0 : milestoneStep;
  const bestStreak = Math.max(prevShowdown.bestStreak, milestoneStep);
  const trophiesGained = completedFullLadder ? 15 : 10;
  const weeklyTrophies = prevShowdown.weeklyTrophies + trophiesGained;
  const newLeague = showdownLeagueForTrophies(weeklyTrophies);

  let coinsGained = 0;
  let boosterGranted: BoosterId | null = null;
  let honeyJarsGained = 0;
  const rawPopCans = showdownWinPopCans(milestoneStep);

  if (milestoneStep === 1) {
    coinsGained = 30;
  } else if (milestoneStep === 2) {
    coinsGained = 50;
    const unlocked = BOOSTERS.filter((b) => state.unlockedLevel >= b.unlockLevel);
    const pool = unlocked.length > 0 ? unlocked : [BOOSTERS[0]];
    const picked = pool[Math.min(pool.length - 1, Math.max(0, Math.floor(random() * pool.length)))];
    boosterGranted = picked.id;
  } else if (milestoneStep === 4) {
    coinsGained = 100;
    honeyJarsGained = 1;
  } else if (milestoneStep === 5) {
    coinsGained = 200;
  }

  const nextBoosters = boosterGranted
    ? { ...state.boosters, [boosterGranted]: state.boosters[boosterGranted] + 1 }
    : state.boosters;

  state = {
    ...state,
    coins: state.coins + coinsGained,
    boosters: nextBoosters,
    showdown: {
      ...prevShowdown,
      currentStreak: newStreak,
      bestStreak,
      weeklyTrophies,
      league: newLeague,
      wins: prevShowdown.wins + 1,
    },
  };

  if (honeyJarsGained > 0) {
    state = addDiesel(state, honeyJarsGained, now);
  }

  let popCansRaw = 0;
  let popCansCounted = 0;
  let popCansCapped = 0;

  if (rawPopCans > 0) {
    const beforeCounted = state.xpCountedToday;
    const capPreview = applyDailyCap(rawPopCans, false, beforeCounted);
    popCansRaw = capPreview.rawXp;
    popCansCounted = capPreview.countedXp;
    popCansCapped = capPreview.cappedAmount;
    const ref = (params.duelRef ?? `${params.boardSeed}:${now}:w${milestoneStep}`).slice(0, 118);
    state = applyXpBatch(
      state,
      [
        {
          kind: 'showdown_win',
          ref,
          rawXp: rawPopCans,
          levelKey: `showdown-${params.boardSeed}`.slice(0, 60),
          streak: milestoneStep,
          stars: 3,
          usedBooster: false,
          proof: params.proof ?? null,
        },
      ],
      { now, skipServerQueue: Boolean(params.devFinished) },
    );
  }

  return {
    progress: state,
    summary: {
      won: true,
      milestoneStep,
      prevStreak,
      newStreak,
      completedFullLadder,
      coinsGained,
      popCansRaw,
      popCansCounted,
      popCansCapped,
      boosterGranted,
      honeyJarsGained,
      trophiesGained,
      prevLeague,
      newLeague,
    },
  };
}
