/*
 * Deterministic fixed-step replay proofs for Prize Board anti-cheat verification.
 *
 * Every XP-bearing puzzle clear records its compact action log against 50 Hz fixed steps (`SIM_STEP_SECONDS`).
 * Before prizes are released, top candidates' logs can be replayed through the real `gameReducer` to prove
 * the win actually happened and whether any boosters/revives were used.
 */
import {
  activeLevel,
  createGame,
  gameReducer,
  isComplete,
  isJam,
  SIM_STEP_SECONDS,
  type GameAction,
  type GameState,
  type Level,
  type LoggedAction,
} from './game';
import { LEGACY_CAMPAIGN_LEVELS } from './levels';

export interface ReplayProof {
  v: 1 | 2;
  levelKey: string;
  seed: number;
  totalSteps: number;
  actions: LoggedAction[];
}

export interface ReplayVerification {
  valid: boolean;
  reason?: string;
  clearSeconds: number;
  usedBooster: boolean;
}

const MAX_PROOF_ACTIONS = 600;
const MAX_PROOF_STEPS = 180_000; // 1 hour of simulation time at 50 Hz

export function buildReplayProof(state: GameState): ReplayProof | null {
  if (state.devFinished || !isComplete(state) || state.actionLog.length === 0) return null;
  const level = activeLevel(state);
  return {
    v: level.campaignLayout ? 2 : 1,
    levelKey: level.key,
    seed: level.difficulty.seed,
    totalSteps: state.simSteps,
    actions: state.actionLog,
  };
}

function toGameAction(entry: LoggedAction): GameAction {
  switch (entry.t) {
    case 'S':
      return { type: 'SELECT', column: entry.c };
    case 'P':
      return { type: 'PICK_UP_SLOT', slotIndex: entry.i };
    case 'A':
      return { type: 'ADD_SLOT' };
    case 'H':
      return { type: 'SHUFFLE', seed: entry.s };
    case 'C':
      return { type: 'CLEAR_COLOR', colorId: entry.k };
    case 'R':
      return { type: 'REVIVE_CLEAR_SLOTS', count: entry.n };
  }
}

function advanceToStep(initial: GameState, targetStep: number): GameState {
  let state = initial;
  while (state.simSteps < targetStep && !isComplete(state) && !isJam(state)) {
    const idle =
      state.clockStarted &&
      state.collectors.length === 0 &&
      !state.slots.some((slot) => slot.status === 'SPAWNING');
    if (idle) {
      const skip = targetStep - state.simSteps;
      state = {
        ...state,
        simSteps: targetStep,
        elapsedSeconds: state.elapsedSeconds + skip * SIM_STEP_SECONDS,
      };
      break;
    }
    const chunk = Math.min(25, targetStep - state.simSteps);
    state = gameReducer(state, { type: 'STEP', steps: chunk });
  }
  return state;
}

export function verifyReplayProof(level: Level, proof: ReplayProof): ReplayVerification {
  const replayLevel = proof?.v === 1 && level.campaignLayout
    ? LEGACY_CAMPAIGN_LEVELS.find((candidate) => candidate.key === level.key)
    : level;
  if (!replayLevel || !proof || proof.v !== (replayLevel.campaignLayout ? 2 : 1)) {
    return { valid: false, reason: 'Unsupported proof version.', clearSeconds: 0, usedBooster: false };
  }
  if (proof.levelKey !== replayLevel.key || proof.seed !== replayLevel.difficulty.seed) {
    return { valid: false, reason: 'Level key or seed mismatch.', clearSeconds: 0, usedBooster: false };
  }
  if (!Array.isArray(proof.actions) || proof.actions.length === 0 || proof.actions.length > MAX_PROOF_ACTIONS) {
    return { valid: false, reason: 'Invalid action count.', clearSeconds: 0, usedBooster: false };
  }
  if (!Number.isInteger(proof.totalSteps) || proof.totalSteps < 1 || proof.totalSteps > MAX_PROOF_STEPS) {
    return { valid: false, reason: 'Invalid step count.', clearSeconds: 0, usedBooster: false };
  }

  let state = createGame(replayLevel);
  let usedBooster = false;
  let prevStep = 0;

  for (const entry of proof.actions) {
    if (!Number.isInteger(entry.step) || entry.step < prevStep || entry.step > proof.totalSteps) {
      return { valid: false, reason: 'Out-of-order action step.', clearSeconds: 0, usedBooster };
    }
    prevStep = entry.step;
    state = advanceToStep(state, entry.step);
    if (entry.t !== 'S') usedBooster = true;
    const before = state;
    state = gameReducer(state, toGameAction(entry));
    if (entry.t === 'S' && state === before) {
      return { valid: false, reason: 'Illegal column tap in proof.', clearSeconds: 0, usedBooster };
    }
  }

  state = advanceToStep(state, proof.totalSteps);
  if (!isComplete(state)) {
    return { valid: false, reason: 'Board did not clear by end of proof.', clearSeconds: Math.round(state.elapsedSeconds), usedBooster };
  }

  return {
    valid: true,
    clearSeconds: Math.max(1, Math.round(state.elapsedSeconds)),
    usedBooster,
  };
}
