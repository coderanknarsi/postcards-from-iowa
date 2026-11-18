/*
 * Winnability checks shared by the Level Studio (mirrors scripts/verify-levels.mjs).
 *
 * The solver plans on an idealized model, so a plan is also replayed through the real game reducer.
 * A level only counts as winnable when both agree, exactly like the campaign's `npm run levels:verify`.
 */
import {
  buildReversePeelQueue,
  createGame,
  gameReducer,
  isComplete,
  isJam,
  seededRandom,
  simulateCasualPlayer,
  solveQueue,
  type GameState,
  type Level,
} from './game';

export interface LevelCheck {
  /** The solver found a winning pick order. */
  solvable: boolean;
  /** Replaying that pick order in the real engine clears the board. */
  engineOk: boolean;
  /** Share of simulated casual players (60% careful) who win. */
  winRate: number;
  blocks: number;
  tiles: number;
}

export function replayInRealEngine(level: Level, picks: number[]): boolean {
  let state: GameState = createGame(level);
  const settle = () => {
    for (let guard = 0; guard < 5000; guard += 1) {
      const busy = state.collectors.length > 0 || state.slots.some((slot) => slot.status === 'SPAWNING');
      if (!busy) return;
      state = gameReducer(state, { type: 'TICK' });
      state = gameReducer(state, { type: 'ADVANCE', deltaSeconds: 0.14 });
    }
  };
  for (const column of picks) {
    state = gameReducer(state, { type: 'SELECT', column });
    state = gameReducer(state, { type: 'TICK' });
    settle();
    if (isJam(state)) return false;
  }
  settle();
  return isComplete(state);
}

export function checkLevel(level: Level, runs = 30): LevelCheck {
  const queue = buildReversePeelQueue(level);
  const picks = solveQueue(level, queue, 20000);
  const engineOk = picks ? replayInRealEngine(level, picks) : false;
  let wins = 0;
  for (let run = 0; run < runs; run += 1) {
    if (simulateCasualPlayer(level, queue, seededRandom(run * 7919 + 17), 0.6)) wins += 1;
  }
  return {
    solvable: picks !== null,
    engineOk,
    winRate: wins / runs,
    blocks: queue.reduce((sum, column) => sum + column.length, 0),
    tiles: level.board.reduce((sum, row) => sum + row.filter((value) => value > 0).length, 0),
  };
}

/**
 * Tries a few seeds (the same stepping as `npm run levels:tune`) and returns the first level that
 * passes both the solver and the real-engine replay. Falls back to the best effort if none does.
 */
export function tuneSeed(build: (seed: number) => Level, baseSeed: number, tries = 12) {
  let fallback: { level: Level; check: LevelCheck; seed: number } | null = null;
  for (let attempt = 0; attempt < tries; attempt += 1) {
    const seed = (baseSeed + attempt * 7777) % 100000;
    const level = build(seed);
    const check = checkLevel(level);
    if (check.solvable && check.engineOk) return { level, check, seed, attempts: attempt + 1 };
    fallback ??= { level, check, seed };
  }
  return { ...fallback!, attempts: tries };
}
