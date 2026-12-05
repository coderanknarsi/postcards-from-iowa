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
  /** 0-Pop-Can replay event that updates only the player's clean 3★ Daily Puzzle best time for tiebreakers. */
  | 'daily_speed'
  | 'neighbor_clear'
  /** Pure-skill 1v1 Iowa Showdown streak milestones (Win 3 = +75, Win 5 = +150 Pop Cans). */
  | 'showdown_win'
  /** Legacy kind from older builds. Rewarded ads never award Pop Cans; the server ignores these events. */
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
  countyComplete: 300,
  photoApproved: 0,
  photoFeaturedBonus: 0,
  dailyCountedCap: 1000,
};

export const DAILY_COUNTED_CAP = DEFAULT_XP_CONFIG.dailyCountedCap;
export const CHICAGO_TZ = 'America/Chicago';

/** Milestones happen once and never eat into (or get clipped by) the 1,000/day gameplay cap. */
export function isMilestoneExempt(kind: XpEventKind): boolean {
  return kind === 'county_complete';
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

/**
 * Pop Cans awarded on pure-skill 1v1 Iowa Showdown streak milestones:
 * Win 3 awards +75 Pop Cans; Win 5 (Blue Ribbon Streak) awards +150 Pop Cans.
 */
export function showdownWinPopCans(streakStep: number): number {
  if (streakStep === 3) return 75;
  if (streakStep === 5) return 150;
  return 0;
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

/** Computes the Central Time week/month/year period keys for an existing Central Time `YYYY-MM-DD` date string. */
export function periodKeysForDateKey(dateKey: string): { weekKey: string; monthKey: string; yearKey: string } {
  const [y, m, d] = dateKey.split('-').map(Number);
  const utcDate = new Date(Date.UTC(y, m - 1, d));
  const dowSunday0 = utcDate.getUTCDay();
  const mondayOffset = dowSunday0 === 0 ? 6 : dowSunday0 - 1;
  const mondayUtc = new Date(Date.UTC(y, m - 1, d - mondayOffset));
  return {
    weekKey: mondayUtc.toISOString().slice(0, 10),
    monthKey: `${y}-${pad2(m)}`,
    yearKey: String(y),
  };
}

/** Prize winner cooldown windows (days) — winners remain ranked for bragging rights & Yearly standings. */
export const WEEKLY_WINNER_COOLDOWN_DAYS = 28;
export const MONTHLY_WINNER_COOLDOWN_DAYS = 60;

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

export function dailyResetRemainingMs(now: number | Date = Date.now()): number {
  const nowMs = typeof now === 'number' ? now : now.getTime();
  const p = chicagoParts(nowMs);
  const tomorrow = new Date(Date.UTC(p.year, p.month - 1, p.day + 1));
  const resetsAtMs = chicagoMidnightUtcMs(
    tomorrow.getUTCFullYear(),
    tomorrow.getUTCMonth() + 1,
    tomorrow.getUTCDate(),
  );
  return Math.max(0, resetsAtMs - nowMs);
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

/**
 * Formats cumulative active seconds used to pass levels (e.g. "48s", "14m 22s", "1h 18m" compact / "1h 18m 05s" full).
 */
export function formatClearDuration(totalSeconds: number, compact = false): string {
  const whole = Math.max(0, Math.round(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  if (whole === 0) return '0s';
  const hours = Math.floor(whole / 3600);
  const mins = Math.floor((whole % 3600) / 60);
  const secs = whole % 60;
  if (hours > 0) {
    return compact ? `${hours}h ${pad2(mins)}m` : `${hours}h ${pad2(mins)}m ${pad2(secs)}s`;
  }
  if (mins > 0) {
    return `${mins}m ${pad2(secs)}s`;
  }
  return `${secs}s`;
}

/* ---------- Tie-Breakers & Plausibility ---------- */

export interface TieBreakCandidate {
  countedXp: number;
  threeStarClears: number;
  /** Number of clean 3★ Daily Puzzles recorded in the period. */
  cleanDailyCount?: number;
  /** Cumulative best active wall-clock milliseconds across clean 3★ Daily Puzzles in the period. */
  cleanDailyTotalMs?: number;
  /** Number of puzzle completions with recorded clear times in the period. */
  levelsCleared?: number;
  /** Cumulative active seconds used to pass levels in the period. */
  totalClearSeconds?: number;
  /** Optional activity days count (retained for display; not used in tiebreaker order). */
  playDays?: number;
  /** ISO timestamp when the player reached their current countedXp. */
  reachedAt: string;
}

/**
 * Negative when `a` ranks ahead of `b`:
 * 1. Most Counted Pop Cans (capped at 1,000/day CT)
 * 2. Most Clean 3★ Clears
 * 3. Fastest Cumulative Clean Daily Puzzle Time for the period
 *    (exact cumulative ms when Daily counts match; lowest average clean Daily clear time otherwise)
 * 4. Fastest Level Clear Time for the period
 *    (exact total clear seconds when passed level counts match; lowest average seconds per level otherwise)
 * 5. Earliest timestamp reaching the score
 */
export function compareLeaderboardStanding(a: TieBreakCandidate, b: TieBreakCandidate): number {
  if (b.countedXp !== a.countedXp) return b.countedXp - a.countedXp;
  if (b.threeStarClears !== a.threeStarClears) return b.threeStarClears - a.threeStarClears;
  const aCount = Math.max(0, Math.floor(a.cleanDailyCount ?? 0));
  const bCount = Math.max(0, Math.floor(b.cleanDailyCount ?? 0));
  const aTotal = Math.max(0, Math.floor(a.cleanDailyTotalMs ?? 0));
  const bTotal = Math.max(0, Math.floor(b.cleanDailyTotalMs ?? 0));
  const aHasSpeed = aCount > 0 && aTotal > 0;
  const bHasSpeed = bCount > 0 && bTotal > 0;
  if (aHasSpeed !== bHasSpeed) return aHasSpeed ? -1 : 1;
  if (aHasSpeed && bHasSpeed) {
    const avgCross = aTotal * bCount - bTotal * aCount;
    if (avgCross !== 0) return avgCross < 0 ? -1 : 1;
    if (bCount !== aCount) return bCount - aCount;
  }
  const aLvls = Math.max(0, Math.floor(a.levelsCleared ?? 0));
  const bLvls = Math.max(0, Math.floor(b.levelsCleared ?? 0));
  const aSec = Math.max(0, Math.floor(a.totalClearSeconds ?? 0));
  const bSec = Math.max(0, Math.floor(b.totalClearSeconds ?? 0));
  const aHasClearTime = aLvls > 0 && aSec > 0;
  const bHasClearTime = bLvls > 0 && bSec > 0;
  if (aHasClearTime !== bHasClearTime) return aHasClearTime ? -1 : 1;
  if (aHasClearTime && bHasClearTime) {
    const paceCross = aSec * bLvls - bSec * aLvls;
    if (paceCross !== 0) return paceCross < 0 ? -1 : 1;
    if (bLvls !== aLvls) return bLvls - aLvls;
  }
  return a.reachedAt.localeCompare(b.reachedAt);
}

/** Minimum physically plausible simulation clear time (in game seconds) for anti-cheat screening. */
export function minPlausibleClearSeconds(tiles: number, blocks: number): number {
  return Math.max(3, Math.floor(tiles * 0.04 + blocks * 0.16));
}

/**
 * Minimum physically possible active wall-clock clear time (ms) for a Daily Puzzle of `tileCount`
 * tiles at maximum 2x simulation speed. Rejects spoofed sub-floor clear times on client and server.
 */
export function minPhysicalDailyClearMs(tileCount: number): number {
  const safeTiles = Math.max(16, Math.floor(Number.isFinite(tileCount) ? tileCount : 16));
  return Math.max(2500, 1500 + safeTiles * 28);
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
