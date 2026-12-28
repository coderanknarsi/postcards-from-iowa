/**
 * Pure gameplay progress milestone state machine (25%, 50%, 75%).
 *
 * Strictly isolated from React/DOM presentation and puzzle simulation logic:
 * - Uses ONLY actual fully-collected tiles (`clearedTiles / totalTiles`) from `computeBoardProgress`.
 *   Frozen-tile cracks (`frostHealth: 2 -> 1`) do NOT advance `clearedTiles` and therefore never
 *   trigger premature milestones.
 * - Each threshold (25%, 50%, 75%) can trigger at most once per legitimate attempt.
 * - Crossing multiple thresholds in a single update displays ONLY the highest newly crossed
 *   milestone and marks earlier ones consumed (zero queueing).
 * - Any higher-priority announcement, tutorial, pause, Final Harvest, Victory, or blocking modal
 *   immediately dismisses an active milestone and consumes any threshold crossed while suppressed.
 */

export type MilestoneThreshold = 25 | 50 | 75;

export const MILESTONE_THRESHOLDS: readonly MilestoneThreshold[] = [25, 50, 75] as const;

/** Total visible duration in real wall-clock milliseconds (~1.0s, strictly under 1.2s; identical at 1x and 2x). */
export const MILESTONE_DURATION_MS = 1000;

export const MILESTONE_LABELS: Readonly<Record<MilestoneThreshold, string>> = {
  25: '25% Cleared!',
  50: 'Halfway There!',
  75: 'Almost There!',
};

export interface MilestoneSuppressionContext {
  screen: string;
  isShowdown: boolean;
  complete: boolean;
  hasVictoryOverlay: boolean;
  gameOver: boolean;
  finalHarvestActive: boolean;
  paused: boolean;
  frozen: boolean;
  hasActiveModal: boolean;
  hasCountyIntro: boolean;
  hasActiveTutorial: boolean;
}

export interface GameplayMilestoneState {
  consumed: ReadonlySet<MilestoneThreshold>;
  active: MilestoneThreshold | null;
  activeId: number;
}

export interface MilestoneTransitionInput {
  clearedTiles: number;
  totalTiles: number;
  suppressed: boolean;
}

/**
 * Tile-only completion ratio strictly derived from actual collected tiles (`clearedTiles / totalTiles`).
 * Handles 0, negative, or non-finite totals safely without throwing.
 */
export function computeTileMilestoneRatio(clearedTiles: number, totalTiles: number): number {
  if (!Number.isFinite(totalTiles) || totalTiles <= 0 || !Number.isFinite(clearedTiles)) {
    return 0;
  }
  return Math.max(0, Math.min(1, clearedTiles / totalTiles));
}

/**
 * Milestones are the lowest-priority gameplay announcement:
 * 1. Victory & postcard reveal
 * 2. Loss, deadlock & rescue dialogs
 * 3. Final Harvest
 * 4. Mandatory tutorials & mechanic instructions
 * 5. Important gameplay warnings / blocking modals / pause / ads / County Intro / Showdown HUD
 * 6. Milestone stamps
 */
export function isMilestoneSuppressed(ctx: MilestoneSuppressionContext): boolean {
  return (
    ctx.screen !== 'game' ||
    ctx.isShowdown ||
    ctx.complete ||
    ctx.hasVictoryOverlay ||
    ctx.gameOver ||
    ctx.finalHarvestActive ||
    ctx.paused ||
    ctx.frozen ||
    ctx.hasActiveModal ||
    ctx.hasCountyIntro ||
    ctx.hasActiveTutorial
  );
}

/**
 * Initializes milestone state for a fresh attempt or a restored saved-game checkpoint.
 * Any threshold already reached at initialization is pre-marked consumed so restored saves
 * never replay historical milestones on reload.
 */
export function createMilestoneState(
  initialClearedTiles = 0,
  initialTotalTiles = 0,
): GameplayMilestoneState {
  const ratio = computeTileMilestoneRatio(initialClearedTiles, initialTotalTiles);
  const consumed = new Set<MilestoneThreshold>();
  for (const threshold of MILESTONE_THRESHOLDS) {
    if (ratio >= threshold / 100) {
      consumed.add(threshold);
    }
  }
  return {
    consumed,
    active: null,
    activeId: 0,
  };
}

/**
 * Pure transition step evaluated when tile counts or suppression state change.
 * Returns the exact previous state reference when nothing changes (avoiding unnecessary re-renders).
 */
export function evaluateMilestoneTransition(
  state: GameplayMilestoneState,
  input: MilestoneTransitionInput,
): GameplayMilestoneState {
  const ratio = computeTileMilestoneRatio(input.clearedTiles, input.totalTiles);
  const newlyCrossed: MilestoneThreshold[] = [];
  for (const threshold of MILESTONE_THRESHOLDS) {
    if (ratio >= threshold / 100 && !state.consumed.has(threshold)) {
      newlyCrossed.push(threshold);
    }
  }

  if (input.suppressed) {
    if (newlyCrossed.length === 0 && state.active === null) {
      return state;
    }
    const nextConsumed =
      newlyCrossed.length > 0 ? new Set<MilestoneThreshold>([...state.consumed, ...newlyCrossed]) : state.consumed;
    return {
      consumed: nextConsumed,
      active: null,
      activeId: state.activeId,
    };
  }

  if (newlyCrossed.length === 0) {
    return state;
  }

  const nextConsumed = new Set<MilestoneThreshold>([...state.consumed, ...newlyCrossed]);
  // If multiple thresholds are crossed in one update, show ONLY the highest and consume earlier ones.
  const highest = newlyCrossed[newlyCrossed.length - 1];
  return {
    consumed: nextConsumed,
    active: highest,
    activeId: state.activeId + 1,
  };
}

/** Dismisses the currently visible milestone stamp while preserving all consumed thresholds. */
export function dismissActiveMilestone(
  state: GameplayMilestoneState,
  expectedActiveId?: number,
): GameplayMilestoneState {
  if (state.active === null) return state;
  if (expectedActiveId !== undefined && state.activeId !== expectedActiveId) return state;
  return {
    consumed: state.consumed,
    active: null,
    activeId: state.activeId,
  };
}
