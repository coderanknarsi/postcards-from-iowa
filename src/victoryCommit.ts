/*
 * Animation-Independent, Idempotent Victory Reward Commit.
 *
 * Project 1 Locked Rule:
 * Level completion, stars, Coins, Pop Cans, Sweet Corn, and county progress MUST commit atomically
 * and idempotently BEFORE the Victory animation runs. Closing/killing the app mid-animation retains
 * every reward, and reopening or re-entering Victory can never double-award the same completion.
 */
import { STORAGE_PREFIX } from './brand';
import type { BoosterId } from './boosters';
import type { Level, ScoreBreakdown } from './game';
import type { ReplayProof } from './replayProof';
import {
  COUNTY_BONUS_COINS,
  COUNTY_BONUS_DIESEL,
  DAILY_BONUS_COINS,
  isWeeklyDone,
  levelStars,
  postcardsCollected,
  previewCampaignWinXp,
  previewDailyWinXp,
  previewNeighborWinXp,
  recordDailyWin,
  recordNeighborPostcard,
  recordWin,
  rollCleanBoosterDrop,
  saveProgress,
  willCompleteChapter,
  type Progress,
  type XpGrantSummary,
} from './progress';
import { dieselStatus } from './diesel';

export const COMMITTED_VICTORIES_KEY = `${STORAGE_PREFIX}:committed-victories:v1`;
const MAX_COMMITTED_HISTORY = 48;

const committedMemoryIds = new Set<string>();

function readCommittedIds(): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = JSON.parse(localStorage.getItem(COMMITTED_VICTORIES_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string' && v.length > 0) : [];
  } catch {
    return [];
  }
}

function writeCommittedIds(ids: string[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(COMMITTED_VICTORIES_KEY, JSON.stringify(ids.slice(-MAX_COMMITTED_HISTORY)));
  } catch {
    // Storage full or unavailable; in-memory set still protects the active session.
  }
}

/** True if a completion attempt with `commitId` has already committed its rewards. */
export function isVictoryAlreadyCommitted(commitId: string): boolean {
  const clean = commitId.trim();
  if (!clean) return false;
  if (committedMemoryIds.has(clean)) return true;
  const persisted = readCommittedIds();
  if (persisted.includes(clean)) {
    committedMemoryIds.add(clean);
    return true;
  }
  return false;
}

function markVictoryCommitted(commitId: string): void {
  const clean = commitId.trim();
  if (!clean) return;
  committedMemoryIds.add(clean);
  const existing = readCommittedIds().filter((id) => id !== clean);
  existing.push(clean);
  writeCommittedIds(existing);
}

/** Clears the in-memory and persisted idempotency ring buffer (used on Reset Progress or in unit tests). */
export function resetCommittedVictories(): void {
  committedMemoryIds.clear();
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(COMMITTED_VICTORIES_KEY);
    }
  } catch {
    // Ignore storage errors.
  }
}

/** Generates a unique completion attempt token when a level run begins. */
export function createVictoryCommitId(levelKey: string, attempt: number, now = Date.now()): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${levelKey}#${attempt}#${now.toString(36)}#${rand}`;
}

export interface VictoryCommitInput {
  /** Stable per-run completion token generated when the run starts. */
  commitId: string;
  mode: 'campaign' | 'daily' | 'album' | 'seasonal';
  level: Level;
  breakdown: ScoreBreakdown;
  activeWallMs: number;
  usedBooster: boolean;
  usedRescue: boolean;
  devFinished: boolean;
  proof: ReplayProof | null;
  /** Required for `mode === 'daily'`: current America/Chicago week key (YYYY-MM-DD). */
  activeWeek?: string;
  /** True when `mode === 'daily'` is a featured photo puzzle rather than Iowa Classics fallback. */
  isFeatured?: boolean;
  /** True when replaying a past weekly puzzle from the archive (0 Pop Cans / 0 Coins). */
  isArchiveReplay?: boolean;
  /** Idempotent non-competitive Coins for first-time seasonal postcard clear (always 0 Pop Cans). */
  seasonalCoinsAwarded?: number;
  /** Optional persistence hook; defaults to `saveProgress` when `persist !== false`. */
  persist?: boolean;
  now?: number;
}

export interface VictoryCommitSnapshot {
  commitId: string;
  coinsEarned: number;
  levelCoinsEarned: number;
  countyBonusCoins: number;
  popCansEarned: number;
  sweetCornEarned: number;
  postcardsEarned: number;
  stars: 2 | 3;
  breakdown: ScoreBreakdown;
  elapsedMs: number;
  prevBestSeconds?: number;
  bestTimeSeconds?: number;
  isNewBestTime: boolean;
  countyJustCompleted: boolean;
  bonusBooster: BoosterId | null;
  xpSummary?: XpGrantSummary;
  dailyCleanMs?: number;
  dailyBestCleanMs?: number;
  dailyImprovedBest?: boolean;
  dailyWasReplay?: boolean;
  resultingStreak: number;
  unlockedReferralNow: boolean;
  coinsBefore: number;
  popCansBefore: number;
  postcardsBefore: number;
  dieselBefore: number;
  wasClearedBefore: boolean;
}

export interface VictoryCommitResult {
  committed: boolean;
  duplicate: boolean;
  progress: Progress;
  snapshot: VictoryCommitSnapshot | null;
}

/**
 * Builds a safe 0-new-reward presentation snapshot when a completion's rewards were already
 * committed earlier (e.g., StrictMode double-invocation or an already-processed claim), so
 * Victory presentation is never suppressed.
 */
export function createFallbackVictorySnapshot(
  current: Progress,
  input: Pick<VictoryCommitInput, 'commitId' | 'mode' | 'level' | 'breakdown' | 'activeWallMs' | 'activeWeek' | 'now'>,
  opts: { wasClearedBefore?: boolean; countyJustCompleted?: boolean } = {},
): VictoryCommitSnapshot {
  const now = input.now ?? Date.now();
  const prevBestSeconds = current.bestTimes[input.level.key];
  const activeWeek = input.activeWeek ?? '';
  return {
    commitId: input.commitId,
    coinsEarned: 0,
    levelCoinsEarned: 0,
    countyBonusCoins: 0,
    popCansEarned: 0,
    sweetCornEarned: 0,
    postcardsEarned: 0,
    stars: input.breakdown.stars === 2 ? 2 : 3,
    breakdown: input.breakdown,
    elapsedMs: input.activeWallMs,
    prevBestSeconds,
    bestTimeSeconds: prevBestSeconds,
    isNewBestTime: false,
    countyJustCompleted: Boolean(opts.countyJustCompleted),
    bonusBooster: null,
    xpSummary: undefined,
    dailyCleanMs: undefined,
    dailyBestCleanMs: activeWeek ? current.bestCleanDailyMs[activeWeek] : undefined,
    dailyImprovedBest: false,
    dailyWasReplay: input.mode === 'daily' ? isWeeklyDone(current, activeWeek) : undefined,
    resultingStreak: current.dailyStreak,
    unlockedReferralNow: false,
    coinsBefore: current.coins,
    popCansBefore: current.popCans,
    postcardsBefore: postcardsCollected(current),
    dieselBefore: dieselStatus(current, now).cans,
    wasClearedBefore: opts.wasClearedBefore ?? current.cleared.includes(input.level.id),
  };
}

/**
 * Atomically and idempotently commits all rewards for a completed level run BEFORE the Victory animation starts.
 * Calling this again with the same `commitId` (even after an app restart or re-render) is a safe no-op.
 */
export function commitLevelVictoryIdempotent(
  current: Progress,
  input: VictoryCommitInput,
): VictoryCommitResult {
  const cleanCommitId = input.commitId.trim() || createVictoryCommitId(input.level.key, 0, input.now);
  if (isVictoryAlreadyCommitted(cleanCommitId)) {
    return {
      committed: false,
      duplicate: true,
      progress: current,
      snapshot: null,
    };
  }

  const now = input.now ?? Date.now();
  const { level, breakdown, activeWallMs, usedBooster, usedRescue, devFinished, proof } = input;
  const anyAssist = usedBooster || usedRescue;
  const coinsBefore = current.coins;
  const popCansBefore = current.popCans;
  const postcardsBefore = postcardsCollected(current);
  const dieselBefore = dieselStatus(current, now).cans;
  const wasClearedBefore = current.cleared.includes(level.id);

  let nextProgress: Progress = current;
  let levelCoinsEarned = 0;
  let countyBonusCoins = 0;
  let countyJustCompleted = false;
  let bonusBooster: BoosterId | null = null;
  let xpSummary: XpGrantSummary | undefined;
  let prevBestSeconds: number | undefined;
  let bestTimeSeconds: number | undefined;
  let isNewBestTime = false;
  let dailyCleanMs: number | undefined;
  let dailyBestCleanMs: number | undefined;
  let dailyImprovedBest: boolean | undefined;
  let dailyWasReplay: boolean | undefined;
  let resultingStreak = current.dailyStreak;
  let unlockedReferralNow = false;

  if (input.mode === 'seasonal') {
    // Project 11 safety invariant: seasonal plays NEVER duplicate campaign/weekly first-clear Pop Cans
    // or distort competitive leaderboards. Only modest idempotent seasonal Coins are credited.
    const seasonalCoins = !devFinished ? Math.max(0, Math.floor(input.seasonalCoinsAwarded ?? 0)) : 0;
    levelCoinsEarned = seasonalCoins;
    xpSummary = undefined;
    nextProgress = seasonalCoins > 0 ? { ...current, coins: current.coins + seasonalCoins } : current;
  } else if (input.mode === 'album') {
    const day = level.key.replace(/^featured-/, '');
    xpSummary = devFinished || input.isArchiveReplay ? undefined : previewNeighborWinXp(current, day, now);
    prevBestSeconds = current.bestTimes[level.key];
    isNewBestTime = !devFinished && (prevBestSeconds === undefined || breakdown.clearSeconds < prevBestSeconds);
    bestTimeSeconds = devFinished
      ? prevBestSeconds
      : prevBestSeconds === undefined
        ? breakdown.clearSeconds
        : Math.min(prevBestSeconds, breakdown.clearSeconds);
    nextProgress = recordNeighborPostcard(current, day, breakdown.clearSeconds, breakdown.totalPoints, {
      stars: breakdown.stars,
      usedBooster: anyAssist,
      proof,
      devFinished,
      awardXp: !input.isArchiveReplay,
      now,
    });
  } else if (input.mode === 'daily') {
    const activeWeek = input.activeWeek ?? '';
    const alreadyDoneThisWeek = isWeeklyDone(current, activeWeek);
    levelCoinsEarned = alreadyDoneThisWeek ? 0 : DAILY_BONUS_COINS;
    xpSummary = devFinished ? undefined : previewDailyWinXp(current, activeWeek, now);
    const boardTileCount = level.board.reduce(
      (sum, row) => sum + row.filter((colorId) => colorId !== 0).length,
      0,
    );
    const cleanDailyRun = breakdown.stars === 3 && !anyAssist && !devFinished;
    const prevBestCleanMs = current.bestCleanDailyMs[activeWeek];
    dailyBestCleanMs = cleanDailyRun
      ? prevBestCleanMs === undefined
        ? activeWallMs
        : Math.min(prevBestCleanMs, activeWallMs)
      : prevBestCleanMs;
    dailyImprovedBest = cleanDailyRun && (prevBestCleanMs === undefined || activeWallMs < prevBestCleanMs);
    dailyCleanMs = cleanDailyRun ? activeWallMs : undefined;
    dailyWasReplay = alreadyDoneThisWeek;

    nextProgress = recordDailyWin(
      current,
      activeWeek,
      levelCoinsEarned,
      breakdown.clearSeconds,
      breakdown.totalPoints,
      Boolean(input.isFeatured),
      {
        stars: breakdown.stars,
        usedBooster,
        usedRescue,
        elapsedMs: activeWallMs,
        tileCount: boardTileCount,
        proof,
        devFinished,
        now,
      },
    );
    resultingStreak = nextProgress.dailyStreak;
  } else {
    const alreadyCleared = current.cleared.includes(level.id);
    const prevStars = levelStars(current, level);
    levelCoinsEarned = !alreadyCleared ? breakdown.totalCoins : prevStars === 2 && breakdown.stars === 3 ? 8 : 0;
    countyJustCompleted = willCompleteChapter(current, level.id);
    countyBonusCoins = countyJustCompleted ? COUNTY_BONUS_COINS : 0;
    bonusBooster = rollCleanBoosterDrop(current, level.id, anyAssist);
    xpSummary = devFinished ? undefined : previewCampaignWinXp(current, level, breakdown.stars, anyAssist, now);
    prevBestSeconds = current.bestTimes[level.key];
    isNewBestTime = !devFinished && (prevBestSeconds === undefined || breakdown.clearSeconds < prevBestSeconds);
    bestTimeSeconds = devFinished
      ? prevBestSeconds
      : prevBestSeconds === undefined
        ? breakdown.clearSeconds
        : Math.min(prevBestSeconds, breakdown.clearSeconds);

    nextProgress = recordWin(
      current,
      level.id,
      levelCoinsEarned,
      breakdown.clearSeconds,
      breakdown.totalPoints,
      breakdown.stars,
      bonusBooster,
      { usedBooster: anyAssist, proof, devFinished, now },
    );
    if (!current.referredRewardClaimed && nextProgress.referredRewardClaimed) {
      unlockedReferralNow = true;
    }
  }

  // Persist progress atomically BEFORE recording the idempotency token and before Victory renders.
  if (input.persist !== false) {
    saveProgress(nextProgress);
  }
  markVictoryCommitted(cleanCommitId);

  const coinsEarned = Math.max(0, nextProgress.coins - coinsBefore);
  const popCansEarned = Math.max(0, nextProgress.popCans - popCansBefore);
  const sweetCornEarned = Math.max(
    countyJustCompleted ? COUNTY_BONUS_DIESEL : 0,
    Math.max(0, dieselStatus(nextProgress, now).cans - dieselBefore),
  );
  const postcardsEarned = Math.max(0, postcardsCollected(nextProgress) - postcardsBefore);

  return {
    committed: true,
    duplicate: false,
    progress: nextProgress,
    snapshot: {
      commitId: cleanCommitId,
      coinsEarned,
      levelCoinsEarned,
      countyBonusCoins,
      popCansEarned,
      sweetCornEarned,
      postcardsEarned,
      stars: breakdown.stars === 2 ? 2 : 3,
      breakdown,
      elapsedMs: activeWallMs,
      prevBestSeconds,
      bestTimeSeconds,
      isNewBestTime,
      countyJustCompleted,
      bonusBooster,
      xpSummary,
      dailyCleanMs,
      dailyBestCleanMs,
      dailyImprovedBest,
      dailyWasReplay,
      resultingStreak,
      unlockedReferralNow,
      coinsBefore,
      popCansBefore,
      postcardsBefore,
      dieselBefore,
      wasClearedBefore,
    },
  };
}
