/*
 * Shared Pop Cans (XP) rules, rank thresholds, Central Time period math, tie-breakers, and handle checks.
 *
 * Pure TypeScript with zero browser/DOM imports so the client, CLI verifiers, and Supabase Edge Functions
 * run the exact same rules. Pop Cans are earn-only, never spent, never sold, and have no cash value.
 */

export type PuzzleTier = 'Easy' | 'Normal' | 'Hard' | 'Super Hard';
export type LeaderboardPeriod = 'week' | 'month' | 'year';
export type LeaderboardScope = 'prize' | 'everyone';

export type XpEventKind =
  | 'first_clear'
  | 'three_star_bonus'
  | 'replay_clear'
  | 'daily_clear'
  | 'neighbor_clear'
  | 'ad_reward'
  | 'county_complete'
  | 'photo_approved'
  | 'photo_featured';

export interface XpConfig {
  firstClear: number;
  threeStarBonus: number;
  replayByTier: Record<PuzzleTier, number>;
  replayMin: number;
  dailyBase: number;
  dailyStreakStep: number;
  dailyStreakMax: number;
  neighborClear: number;
  adReward: number;
  adDailyLimit: number;
  countyComplete: number;
  photoApproved: number;
  /** Additional Pop Cans on top of photoApproved when a photo is scheduled as a featured Daily Puzzle (250 + 500 = 750 total). */
  photoFeaturedBonus: number;
  /** Max non-milestone Pop Cans per America/Chicago calendar day that count toward Prize Boards. */
  dailyCountedCap: number;
}

export const DEFAULT_XP_CONFIG: XpConfig = {
  firstClear: 100,
  threeStarBonus: 50,
  replayByTier: {
    Easy: 10,
    Normal: 20,
    Hard: 30,
    'Super Hard': 40,
  },
  replayMin: 5,
  dailyBase: 150,
  dailyStreakStep: 10,
  dailyStreakMax: 70,
  neighborClear: 100,
  adReward: 10,
  adDailyLimit: 5,
  countyComplete: 300,
  photoApproved: 250,
  photoFeaturedBonus: 500,
  dailyCountedCap: 1000,
};

export const DAILY_COUNTED_CAP = DEFAULT_XP_CONFIG.dailyCountedCap;
export const AD_DAILY_XP_LIMIT = DEFAULT_XP_CONFIG.adDailyLimit;
export const CHICAGO_TZ = 'America/Chicago';

/** Milestones happen once and never eat into (or get clipped by) the 1,000/day gameplay cap. */
export function isMilestoneExempt(kind: XpEventKind): boolean {
  return kind === 'county_complete' || kind === 'photo_approved' || kind === 'photo_featured';
}

/**
 * Pop Cans for replaying an already-cleared campaign level.
 * Using a booster halves the payout, and each repeat of the same level on the same Chicago day halves it again (min 5).
 */
export function replayPopCans(
  tier: PuzzleTier,
  usedBooster: boolean,
  priorReplaysToday: number,
  config: XpConfig = DEFAULT_XP_CONFIG,
): number {
  const base = config.replayByTier[tier] ?? config.replayByTier.Easy;
  const afterBooster = usedBooster ? Math.floor(base / 2) : base;
  const repeats = Math.min(8, Math.max(0, Math.floor(priorReplaysToday)));
  const decayed = Math.floor(afterBooster / Math.pow(2, repeats));
  return Math.max(config.replayMin, decayed);
}

export interface CampaignClearXpBreakdown {
  firstClearXp: number;
  threeStarXp: number;
  replayXp: number;
  countyBonusXp: number;
  /** Non-exempt gameplay portion subject to the 1,000/day Prize Board cap. */
  gameplayXp: number;
  /** Exempt milestone portion (county completion). */
  milestoneXp: number;
  totalRawXp: number;
}

export function campaignClearPopCans(
  opts: {
    alreadyCleared: boolean;
    prevStars: 0 | 2 | 3;
    stars: 2 | 3;
    tier: PuzzleTier;
    usedBooster: boolean;
    priorReplaysToday: number;
    countyJustCompleted: boolean;
  },
  config: XpConfig = DEFAULT_XP_CONFIG,
): CampaignClearXpBreakdown {
  const firstClearXp = opts.alreadyCleared ? 0 : config.firstClear;
  const earnedNewThreeStar = opts.stars === 3 && opts.prevStars < 3;
  const threeStarXp = earnedNewThreeStar ? config.threeStarBonus : 0;
  const replayXp = opts.alreadyCleared ? replayPopCans(opts.tier, opts.usedBooster, opts.priorReplaysToday, config) : 0;
  const countyBonusXp = opts.countyJustCompleted ? config.countyComplete : 0;
  const gameplayXp = firstClearXp + threeStarXp + replayXp;
  const milestoneXp = countyBonusXp;
  return {
    firstClearXp,
    threeStarXp,
    replayXp,
    countyBonusXp,
    gameplayXp,
    milestoneXp,
    totalRawXp: gameplayXp + milestoneXp,
  };
}

export interface DailyClearXpBreakdown {
  baseXp: number;
  streakXp: number;
  totalRawXp: number;
}

export function dailyPuzzlePopCans(
  newStreak: number,
  alreadyDoneToday: boolean,
  config: XpConfig = DEFAULT_XP_CONFIG,
): DailyClearXpBreakdown {
  if (alreadyDoneToday) return { baseXp: 0, streakXp: 0, totalRawXp: 0 };
  const baseXp = config.dailyBase;
  const streakDays = Math.max(1, Math.floor(newStreak));
  const streakXp = Math.min(config.dailyStreakMax, streakDays * config.dailyStreakStep);
  return { baseXp, streakXp, totalRawXp: baseXp + streakXp };
}

export function neighborPostcardPopCans(alreadyCollected: boolean, config: XpConfig = DEFAULT_XP_CONFIG): number {
  return alreadyCollected ? 0 : config.neighborClear;
}

export function adWatchPopCans(adsWatchedToday: number, config: XpConfig = DEFAULT_XP_CONFIG): number {
  return adsWatchedToday >= config.adDailyLimit ? 0 : config.adReward;
}

export interface CapApplication {
  rawXp: number;
  countedXp: number;
  nextCountedToday: number;
  cappedAmount: number;
}

export function applyDailyCap(
  rawXp: number,
  exemptFromCap: boolean,
  alreadyCountedToday: number,
  cap = DEFAULT_XP_CONFIG.dailyCountedCap,
): CapApplication {
  const safeRaw = Math.max(0, Math.floor(rawXp));
  const safeCounted = Math.max(0, Math.floor(alreadyCountedToday));
  if (exemptFromCap) {
    return {
      rawXp: safeRaw,
      countedXp: safeRaw,
      nextCountedToday: safeCounted,
      cappedAmount: 0,
    };
  }
  const room = Math.max(0, cap - safeCounted);
  const countedXp = Math.min(safeRaw, room);
  return {
    rawXp: safeRaw,
    countedXp,
    nextCountedToday: safeCounted + countedXp,
    cappedAmount: safeRaw - countedXp,
  };
}

/* ---------- Rank Titles (Lifetime Pop Cans) ---------- */

export interface RankTier {
  minPopCans: number;
  title: string;
}

export const RANK_TIERS: readonly RankTier[] = [
  { minPopCans: 0, title: 'Township Sprout' },
  { minPopCans: 500, title: 'County Fair Rookie' },
  { minPopCans: 2_000, title: 'Gravel Road Cruiser' },
  { minPopCans: 5_000, title: 'Morel Spotter' },
  { minPopCans: 10_000, title: 'Barn Quilt Crafter' },
  { minPopCans: 20_000, title: 'Scenic Byway Rider' },
  { minPopCans: 40_000, title: 'Blue Ribbon Champ' },
  { minPopCans: 75_000, title: '99-County Legend' },
];

export interface RankStanding {
  index: number;
  title: string;
  minPopCans: number;
  nextTitle: string | null;
  nextMinPopCans: number | null;
  progressFraction: number;
}

export function rankForPopCans(popCans: number): RankStanding {
  const safe = Math.max(0, Math.floor(popCans));
  let index = 0;
  for (let i = 0; i < RANK_TIERS.length; i += 1) {
    if (safe >= RANK_TIERS[i].minPopCans) index = i;
  }
  const current = RANK_TIERS[index];
  const next = RANK_TIERS[index + 1] ?? null;
  if (!next) {
    return {
      index,
      title: current.title,
      minPopCans: current.minPopCans,
      nextTitle: null,
      nextMinPopCans: null,
      progressFraction: 1,
    };
  }
  const span = Math.max(1, next.minPopCans - current.minPopCans);
  const progressFraction = Math.max(0, Math.min(1, (safe - current.minPopCans) / span));
  return {
    index,
    title: current.title,
    minPopCans: current.minPopCans,
    nextTitle: next.title,
    nextMinPopCans: next.minPopCans,
    progressFraction,
  };
}

/* ---------- America/Chicago (Iowa Central Time) Periods ---------- */

const WEEKDAY_INDEX: Record<string, number> = {
  Mon: 0,
  Tue: 1,
  Wed: 2,
  Thu: 3,
  Fri: 4,
  Sat: 5,
  Sun: 6,
};

const chicagoFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: CHICAGO_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export interface ChicagoDateParts {
  year: number;
  month: number;
  day: number;
  /** 0 = Monday .. 6 = Sunday */
  weekday: number;
  hour: number;
  minute: number;
  second: number;
}

export function chicagoParts(now: number | Date = Date.now()): ChicagoDateParts {
  const date = typeof now === 'number' ? new Date(now) : now;
  const parts = chicagoFormatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') map[part.type] = part.value;
  }
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    weekday: WEEKDAY_INDEX[map.weekday] ?? 0,
    hour: Number(map.hour),
    minute: Number(map.minute),
    second: Number(map.second),
  };
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** YYYY-MM-DD in America/Chicago. */
export function chicagoDateKey(now: number | Date = Date.now()): string {
  const p = chicagoParts(now);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
}

/** Monday YYYY-MM-DD of the current week in America/Chicago. */
export function chicagoWeekKey(now: number | Date = Date.now()): string {
  const p = chicagoParts(now);
  const mondayUtc = new Date(Date.UTC(p.year, p.month - 1, p.day - p.weekday));
  return mondayUtc.toISOString().slice(0, 10);
}

/** YYYY-MM in America/Chicago. */
export function chicagoMonthKey(now: number | Date = Date.now()): string {
  const p = chicagoParts(now);
  return `${p.year}-${pad2(p.month)}`;
}

/** YYYY in America/Chicago. */
export function chicagoYearKey(now: number | Date = Date.now()): string {
  return String(chicagoParts(now).year);
}

export function chicagoPeriodKey(period: LeaderboardPeriod, now: number | Date = Date.now()): string {
  if (period === 'week') return chicagoWeekKey(now);
  if (period === 'month') return chicagoMonthKey(now);
  return chicagoYearKey(now);
}

/** Converts a local midnight (00:00:00) in America/Chicago on (year, month 1..12, day) to exact UTC epoch ms. */
export function chicagoMidnightUtcMs(year: number, month: number, day: number): number {
  // Guess 06:00 UTC (CST midnight), then refine twice using the actual Chicago offset at that date (handles CDT/CST transitions).
  let guess = Date.UTC(year, month - 1, day, 6, 0, 0);
  for (let pass = 0; pass < 2; pass += 1) {
    const p = chicagoParts(guess);
    const actualDayUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const targetDayUtc = Date.UTC(year, month - 1, day, 0, 0, 0);
    guess -= actualDayUtc - targetDayUtc;
  }
  return guess;
}

export interface PeriodResetInfo {
  periodKey: string;
  resetsAtMs: number;
  remainingMs: number;
}

export function periodResetInfo(period: LeaderboardPeriod, now: number | Date = Date.now()): PeriodResetInfo {
  const nowMs = typeof now === 'number' ? now : now.getTime();
  const p = chicagoParts(nowMs);
  let resetsAtMs: number;
  if (period === 'week') {
    const daysUntilMonday = 7 - p.weekday;
    const nextMon = new Date(Date.UTC(p.year, p.month - 1, p.day + daysUntilMonday));
    resetsAtMs = chicagoMidnightUtcMs(nextMon.getUTCFullYear(), nextMon.getUTCMonth() + 1, nextMon.getUTCDate());
  } else if (period === 'month') {
    const nextMonthYear = p.month === 12 ? p.year + 1 : p.year;
    const nextMonth = p.month === 12 ? 1 : p.month + 1;
    resetsAtMs = chicagoMidnightUtcMs(nextMonthYear, nextMonth, 1);
  } else {
    resetsAtMs = chicagoMidnightUtcMs(p.year + 1, 1, 1);
  }
  return {
    periodKey: chicagoPeriodKey(period, nowMs),
    resetsAtMs,
    remainingMs: Math.max(0, resetsAtMs - nowMs),
  };
}

/** Human-friendly countdown such as "3d 14h" or "5h 22m" or "18m 09s". */
export function formatPeriodCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSec / 86_400);
  const hours = Math.floor((totalSec % 86_400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${pad2(mins)}m`;
  return `${mins}m ${pad2(secs)}s`;
}

/* ---------- Tie-Breakers & Plausibility ---------- */

export interface TieBreakCandidate {
  countedXp: number;
  threeStarClears: number;
  playDays: number;
  /** ISO timestamp when the player reached their current countedXp. */
  reachedAt: string;
}

/** Negative when `a` ranks ahead of `b`: higher countedXp -> more 3★ clears -> more play days -> reached score earlier. */
export function compareLeaderboardStanding(a: TieBreakCandidate, b: TieBreakCandidate): number {
  if (b.countedXp !== a.countedXp) return b.countedXp - a.countedXp;
  if (b.threeStarClears !== a.threeStarClears) return b.threeStarClears - a.threeStarClears;
  if (b.playDays !== a.playDays) return b.playDays - a.playDays;
  return a.reachedAt.localeCompare(b.reachedAt);
}

/** Minimum physically plausible simulation clear time (in game seconds) for anti-cheat screening. */
export function minPlausibleClearSeconds(tiles: number, blocks: number): number {
  return Math.max(3, Math.floor(tiles * 0.04 + blocks * 0.16));
}

/* ---------- Iowa Player Handles ---------- */

const HANDLE_ADJECTIVES = [
  'CornFed',
  'Prairie',
  'Heartland',
  'BarnQuilt',
  'GravelRoad',
  'BlueRibbon',
  'SweetCorn',
  'Clover',
  'Sunlit',
  'Timber',
  'Creekside',
  'ButterCow',
];

const HANDLE_NOUNS = [
  'Tractor',
  'Goldfinch',
  'Morel',
  'Fox',
  'Badger',
  'Hawk',
  'Harvester',
  'Cruiser',
  'Puzzler',
  'BarnOwl',
  'Firefly',
  'Meadowlark',
];

const BLOCKED_HANDLE_TERMS = [
  'admin',
  'moderator',
  'official',
  'support',
  'sponsor',
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'cunt',
  'dick',
  'piss',
  'slut',
  'whore',
  'nazi',
  'nigger',
  'nigga',
  'faggot',
  'retard',
  'casino',
  'betting',
  'jackpot',
];

export function suggestIowaHandle(seed = Math.floor(Math.random() * 1_000_000)): string {
  const s = Math.abs(Math.floor(seed));
  const adj = HANDLE_ADJECTIVES[s % HANDLE_ADJECTIVES.length];
  const noun = HANDLE_NOUNS[Math.floor(s / HANDLE_ADJECTIVES.length) % HANDLE_NOUNS.length];
  const num = 10 + (Math.floor(s / 144) % 90);
  return `${adj}${noun}${num}`.slice(0, 20);
}

export type HandleValidation = { ok: true; handle: string } | { ok: false; reason: string };

export function validateHandle(raw: string): HandleValidation {
  const handle = raw.trim();
  if (handle.length < 3 || handle.length > 20) {
    return { ok: false, reason: 'Pick a handle between 3 and 20 characters.' };
  }
  if (!/^[A-Za-z0-9_]+$/.test(handle)) {
    return { ok: false, reason: 'Use letters, numbers, or underscores only (no spaces or emails).' };
  }
  if (/^\d+$/.test(handle) || /\d{7,}/.test(handle)) {
    return { ok: false, reason: 'Include letters and avoid phone numbers for your privacy.' };
  }
  const lower = handle.toLowerCase();
  if (BLOCKED_HANDLE_TERMS.some((term) => lower.includes(term))) {
    return { ok: false, reason: 'Please choose a family-friendly neighbor handle.' };
  }
  return { ok: true, handle };
}
