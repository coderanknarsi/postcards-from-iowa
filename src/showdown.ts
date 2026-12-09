/*
 * Iowa Showdown — 1v1 Asynchronous Pure-Skill Duel Mode
 *
 * - Fair-play rules: 0 boosters, 0 rescues, locked 1x clock.
 * - Clearing beats jamming; between two clears the faster time wins; between two jams more tiles wins.
 * - Deterministic daily rotating boards from a curated pool of demanding, verified solvable levels.
 * - Asynchronous ghost matchmaking by clear time via Supabase `showdown_runs` (`match_showdown_ghost` RPC),
 *   with calibrated Iowa neighbor fallback ghosts when offline or during closed testing.
 * - 5-step Win Streak Ladder & Weekly Arena League helpers.
 */
import { parSeconds, type Level } from './game';
import { hashLevelKey, LEGACY_CAMPAIGN_LEVELS } from './levels';
import {
  showdownLeagueForTrophies,
  todayDateKey,
  type Progress,
  type ShowdownLeague,
} from './progress';
import { getSupabase, supabaseConfigured, withTimeout } from './supabase';

export interface ShowdownStreakStepInfo {
  step: 1 | 2 | 3 | 4 | 5;
  title: string;
  shortReward: string;
  detailReward: string;
  coins: number;
  popCans: number;
  boosters: number;
  honeyJars: number;
  trophies: number;
  isBlueRibbon?: boolean;
}

export const SHOWDOWN_STREAK_LADDER: ReadonlyArray<ShowdownStreakStepInfo> = [
  {
    step: 1,
    title: 'Win 1',
    shortReward: '+30 Coins',
    detailReward: '+30 Coins · +10 Trophies',
    coins: 30,
    popCans: 0,
    boosters: 0,
    honeyJars: 0,
    trophies: 10,
  },
  {
    step: 2,
    title: 'Win 2',
    shortReward: '+50 Coins + 1 Booster',
    detailReward: '+50 Coins · +1 Booster · +10 Trophies',
    coins: 50,
    popCans: 0,
    boosters: 1,
    honeyJars: 0,
    trophies: 10,
  },
  {
    step: 3,
    title: 'Win 3',
    shortReward: '+75 Pop Cans',
    detailReward: '+75 Pop Cans (Leaderboard) · +10 Trophies',
    coins: 0,
    popCans: 75,
    boosters: 0,
    honeyJars: 0,
    trophies: 10,
  },
  {
    step: 4,
    title: 'Win 4',
    shortReward: '+100 Coins + 1 Sweet Corn',
    detailReward: '+100 Coins · +1 Sweet Corn · +10 Trophies',
    coins: 100,
    popCans: 0,
    boosters: 0,
    honeyJars: 1,
    trophies: 10,
  },
  {
    step: 5,
    title: 'Win 5 · Blue Ribbon',
    shortReward: '+150 Pop Cans + 200 Coins',
    detailReward: '+150 Pop Cans (Leaderboard) · +200 Coins · +15 Trophies',
    coins: 200,
    popCans: 150,
    boosters: 0,
    honeyJars: 0,
    trophies: 15,
    isBlueRibbon: true,
  },
];

export interface ShowdownLeagueMeta {
  id: ShowdownLeague;
  label: string;
  shortName: string;
  badge: string;
  minTrophies: number;
  nextTrophies: number | null;
}

export const SHOWDOWN_LEAGUES: ReadonlyArray<ShowdownLeagueMeta> = [
  {
    id: 'clover',
    label: 'Clover League',
    shortName: 'Clover',
    badge: '🍀',
    minTrophies: 0,
    nextTrophies: 40,
  },
  {
    id: 'prairie',
    label: 'Prairie League',
    shortName: 'Prairie',
    badge: '🌾',
    minTrophies: 40,
    nextTrophies: 100,
  },
  {
    id: 'heartland',
    label: 'Heartland League',
    shortName: 'Heartland',
    badge: '🌻',
    minTrophies: 100,
    nextTrophies: 180,
  },
  {
    id: 'blue_ribbon',
    label: 'Blue Ribbon League',
    shortName: 'Blue Ribbon',
    badge: '🏵️',
    minTrophies: 180,
    nextTrophies: null,
  },
];

export interface ShowdownBoardSpec {
  boardSeed: string;
  duelIndex: number;
  level: Level;
  totalTiles: number;
  parSec: number;
}

export interface ShowdownRunResult {
  cleared: boolean;
  tilesCleared: number;
  totalTiles: number;
  elapsedMs: number;
}

export interface ShowdownGhostRun {
  id: string;
  handle: string;
  county: string;
  boardSeed: string;
  elapsedMs: number;
  isFallbackGhost: boolean;
}

export interface ActiveShowdownMatch {
  duelId: string;
  board: ShowdownBoardSpec;
  opponent: ShowdownGhostRun;
  startedStreak: number;
}

const DAILY_ROTATION_COUNT = 6;

const FALLBACK_NEIGHBORS: ReadonlyArray<{ handle: string; county: string }> = [
  { handle: 'Sarah_DSM', county: 'Polk County' },
  { handle: 'Jake_Ames', county: 'Story County' },
  { handle: 'Marge_Pella', county: 'Marion County' },
  { handle: 'Cody_Okoboji', county: 'Dickinson County' },
  { handle: 'Brett_Decorah', county: 'Winneshiek County' },
  { handle: 'Kelsey_CR', county: 'Linn County' },
  { handle: 'Nolan_Dubuque', county: 'Dubuque County' },
  { handle: 'Hannah_IC', county: 'Johnson County' },
];

/**
 * Curated duel pool: 20x20–24x24 boards where a careful simulated player still jams roughly half the
 * time and random tapping almost always fails, so the race rewards reading the board, not just fast taps.
 * scripts/verify-xp.mjs re-measures these. They use the stable legacy layouts so recorded ghost runs stay comparable.
 */
export const SHOWDOWN_POOL_KEYS: ReadonlyArray<string> = [
  'madison-7',
  'madison-8',
  'warren-5',
  'warren-7',
  'warren-8',
  'warren-9',
  'marion-7',
  'marion-8',
  'marion-9',
  'wapello-7',
  'wapello-8',
  'boone-7',
  'dickinson-5',
  'dickinson-7',
  'allamakee-3',
  'allamakee-7',
  'dubuque-6',
];

function showdownLevelPool(): Level[] {
  return SHOWDOWN_POOL_KEYS.map((key) => {
    const level = LEGACY_CAMPAIGN_LEVELS.find((candidate) => candidate.key === key);
    if (!level) throw new Error(`Missing Showdown pool level ${key}.`);
    return level;
  });
}

function countBoardTiles(level: Level): number {
  let count = 0;
  for (const row of level.board) {
    for (const cell of row) {
      if (cell !== 0) count += 1;
    }
  }
  return Math.max(1, count);
}

/**
 * Deterministically selects today's rotating Showdown board so real players dueling on the same
 * day collide on shared `board_seed` keys (`YYYY-MM-DD-d0..<key>` through `d5`).
 */
export function selectShowdownBoard(dateKey: string, duelIndex: number): ShowdownBoardSpec {
  const pool = showdownLevelPool();
  const rotationSlot = ((Math.floor(duelIndex) % DAILY_ROTATION_COUNT) + DAILY_ROTATION_COUNT) % DAILY_ROTATION_COUNT;
  const dayHash = hashLevelKey(`iowa-showdown-${dateKey}`);
  // Step through pool using a coprime stride so all 6 daily slots are distinct boards.
  const stride = 7;
  const pickIdx = (dayHash + rotationSlot * stride) % pool.length;
  const source = pool[pickIdx];
  const boardSeed = `${dateKey}-d${rotationSlot}-${source.key}`;

  const duelLevel: Level = {
    ...source,
    id: 9500 + ((dayHash + rotationSlot) % 400),
    key: `showdown-${boardSeed}`,
    name: `Showdown: ${source.name}`,
    postcard: false,
  };

  return {
    boardSeed,
    duelIndex: Math.max(0, Math.floor(duelIndex)),
    level: duelLevel,
    totalTiles: countBoardTiles(duelLevel),
    parSec: parSeconds(duelLevel),
  };
}

/**
 * A clear beats a jam; two clears go to the faster time; two jams go to the larger share of tiles cleared,
 * then the faster time. Exact ties go to the player.
 */
export function didPlayerWinShowdown(player: ShowdownRunResult, opponent: ShowdownRunResult): boolean {
  if (player.cleared !== opponent.cleared) return player.cleared;
  if (!player.cleared) {
    const playerShare = player.tilesCleared / Math.max(1, player.totalTiles);
    const opponentShare = opponent.tilesCleared / Math.max(1, opponent.totalTiles);
    if (playerShare !== opponentShare) return playerShare > opponentShare;
  }
  return player.elapsedMs <= opponent.elapsedMs;
}

/** Ghost runs are recorded only for clears. */
export function ghostRunResult(board: ShowdownBoardSpec, ghost: ShowdownGhostRun): ShowdownRunResult {
  return { cleared: true, tilesCleared: board.totalTiles, totalTiles: board.totalTiles, elapsedMs: ghost.elapsedMs };
}

/** Formats wall-clock milliseconds as `m:ss.t` (e.g. `0:42.6`) for crisp tiebreaker comparison. */
export function formatShowdownTime(elapsedMs: number): string {
  const clamped = Math.max(0, Math.round(elapsedMs));
  const tenthsTotal = Math.floor(clamped / 100);
  const tenths = tenthsTotal % 10;
  const wholeSec = Math.floor(tenthsTotal / 10);
  const mins = Math.floor(wholeSec / 60);
  const secs = wholeSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}.${tenths}`;
}

/**
 * Generates a realistic, deterministic Iowa neighbor ghost run calibrated to the board's par time
 * and the player's current streak/league so closed-test & offline duels always feel lively and fair.
 */
export function generateFallbackGhostRun(
  board: ShowdownBoardSpec,
  currentStreak: number,
  league: ShowdownLeague,
  salt = 0,
): ShowdownGhostRun {
  const h = hashLevelKey(`ghost-${board.boardSeed}-s${currentStreak}-${league}-${salt}`);
  const ownIdx = h % FALLBACK_NEIGHBORS.length;
  const neighbor = FALLBACK_NEIGHBORS[ownIdx];

  const leagueFactor =
    league === 'blue_ribbon' ? -0.08 : league === 'heartland' ? -0.04 : league === 'prairie' ? 0.0 : 0.06;
  const streakFactor = 0.08 - Math.min(4, Math.max(0, currentStreak)) * 0.04;
  const jitter = ((h >>> 4) % 13 - 6) * 0.01; // -0.06 .. +0.06
  // Par is a relaxed clear; a sharp player finishes in roughly two thirds of it.
  const paceMultiplier = Math.max(0.6, Math.min(1.0, 0.78 + leagueFactor + streakFactor + jitter));

  const elapsedMs = Math.max(14_000, Math.round(board.parSec * 1000 * paceMultiplier));

  return {
    id: `fallback-${board.boardSeed}-${ownIdx}`,
    handle: neighbor.handle,
    county: neighbor.county,
    boardSeed: board.boardSeed,
    elapsedMs,
    isFallbackGhost: true,
  };
}

function targetMatchmakingMs(board: ShowdownBoardSpec, currentStreak: number, league: ShowdownLeague): number {
  return generateFallbackGhostRun(board, currentStreak, league).elapsedMs;
}

async function ensureShowdownAuthUserId(): Promise<string | null> {
  if (!supabaseConfigured) return null;
  try {
    const supabase = await getSupabase();
    const { data: existing } = await supabase.auth.getSession();
    if (existing.session?.user?.id) return existing.session.user.id;
    const { data, error } = await withTimeout(supabase.auth.signInAnonymously(), 3500);
    if (error || !data.user) return null;
    return data.user.id;
  } catch {
    return null;
  }
}

/**
 * Matches the player against a real recorded ghost run for the same `board_seed` near their target clear time,
 * falling back cleanly to a calibrated Iowa neighbor ghost run when no real run exists yet or offline.
 */
export async function matchShowdownDuel(
  progress: Progress,
  now = Date.now(),
): Promise<ActiveShowdownMatch> {
  const dateKey = todayDateKey(now);
  const duelNumber = progress.showdown.duelsPlayed;
  const board = selectShowdownBoard(dateKey, duelNumber);
  const startedStreak = progress.showdown.currentStreak;
  const league = progress.showdown.league;
  const targetMs = targetMatchmakingMs(board, startedStreak, league);
  const duelId = `sd-${board.boardSeed}-${now}`;

  if (supabaseConfigured) {
    try {
      const uid = await ensureShowdownAuthUserId();
      const supabase = await getSupabase();
      const { data: rpcRow, error: rpcErr } = await withTimeout(
        supabase.rpc('match_showdown_ghost', {
          p_board_seed: board.boardSeed,
          p_target_ms: targetMs,
        }),
        3500,
      );

      if (!rpcErr && rpcRow && typeof rpcRow === 'object') {
        const r = rpcRow as Record<string, unknown>;
        if (typeof r.handle === 'string' && typeof r.elapsed_ms === 'number') {
          return {
            duelId,
            board,
            startedStreak,
            opponent: {
              id: String(r.id ?? `ghost-${Date.now()}`),
              handle: r.handle,
              county: typeof r.county === 'string' && r.county ? r.county : 'Polk County',
              boardSeed: board.boardSeed,
              elapsedMs: Math.max(1000, Math.round(r.elapsed_ms)),
              isFallbackGhost: false,
            },
          };
        }
      }

      // Direct RLS fallback if RPC isn't deployed yet.
      let query = supabase
        .from('showdown_runs')
        .select('id, player_id, handle, county, board_seed, elapsed_ms')
        .eq('board_seed', board.boardSeed)
        .order('created_at', { ascending: false })
        .limit(12);
      if (uid) {
        query = query.neq('player_id', uid);
      }
      const { data: rows } = await withTimeout(query, 3000);
      if (Array.isArray(rows) && rows.length > 0) {
        const sorted = [...rows].sort(
          (a, b) => Math.abs(Number(a.elapsed_ms) - targetMs) - Math.abs(Number(b.elapsed_ms) - targetMs),
        );
        const pick = sorted[0];
        return {
          duelId,
          board,
          startedStreak,
          opponent: {
            id: String(pick.id),
            handle: String(pick.handle || 'IowaNeighbor'),
            county: String(pick.county || 'Polk County'),
            boardSeed: board.boardSeed,
            elapsedMs: Math.max(1000, Math.round(Number(pick.elapsed_ms) || targetMs)),
            isFallbackGhost: false,
          },
        };
      }
    } catch {
      // Offline or timeout — use calibrated fallback neighbor ghost run immediately.
    }
  }

  let fallback = generateFallbackGhostRun(board, startedStreak, league, duelNumber);
  if (
    progress.leaderboardProfile &&
    fallback.handle.toLowerCase() === progress.leaderboardProfile.handle.toLowerCase()
  ) {
    fallback = generateFallbackGhostRun(board, startedStreak, league, duelNumber + 1);
  }

  return {
    duelId,
    board,
    startedStreak,
    opponent: fallback,
  };
}

/**
 * Uploads the player's completed Showdown ghost run (when cleared) and syncs `showdown_profiles`
 * to Supabase in the background. Safe no-op when offline or in dev-finished runs.
 */
export async function syncShowdownResultToCloud(params: {
  progress: Progress;
  boardSeed: string;
  elapsedMs: number;
  recordRun: boolean;
}): Promise<void> {
  if (!supabaseConfigured) return;
  try {
    const uid = await ensureShowdownAuthUserId();
    if (!uid) return;
    const supabase = await getSupabase();
    const sd = params.progress.showdown;
    const handle = (params.progress.leaderboardProfile?.handle || `Iowan_${uid.slice(0, 5)}`).slice(0, 24);
    const county = (params.progress.leaderboardProfile?.homeCounty || 'Polk County').slice(0, 40);

    const tasks: PromiseLike<unknown>[] = [
      supabase.from('showdown_profiles').upsert(
        {
          player_id: uid,
          current_streak: Math.max(0, Math.min(5, sd.currentStreak)),
          best_streak: Math.max(0, sd.bestStreak),
          weekly_trophies: Math.max(0, sd.weeklyTrophies),
          league: showdownLeagueForTrophies(sd.weeklyTrophies),
          wins: Math.max(0, sd.wins),
          losses: Math.max(0, sd.losses),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'player_id' },
      ),
    ];

    if (params.recordRun) {
      tasks.push(
        supabase.from('showdown_runs').insert({
          player_id: uid,
          handle,
          county,
          board_seed: params.boardSeed.slice(0, 80),
          elapsed_ms: Math.max(1000, Math.min(3_600_000, Math.round(params.elapsedMs))),
        }),
      );
    }

    await withTimeout(Promise.all(tasks), 5000);
  } catch {
    // Non-blocking cloud sync; local Showdown state and pendingXpQueue remain authoritative.
  }
}
