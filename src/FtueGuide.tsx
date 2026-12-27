import { X } from 'lucide-react';
import type { BoosterDef } from './boosters';
import type { SupplyBlock } from './game';
import type { Progress } from './progress';

export type FtueStepId = 'ftue-lv1' | 'ftue-lv2' | 'ftue-lv3' | 'ftue-lv4' | 'ftue-lv5';

export type FtueHighlightTarget =
  | 'accessible-piece'
  | 'numbered-pieces'
  | 'front-vs-back'
  | 'holding-slots'
  | 'none';

export interface FtueStepDef {
  id: FtueStepId;
  levelId: 1 | 2 | 3 | 4 | 5;
  title: string;
  body: string;
  highlightTarget: FtueHighlightTarget;
  autoDismissOnFirstMove: boolean;
}

export const FTUE_STEPS: ReadonlyArray<FtueStepDef> = [
  {
    id: 'ftue-lv1',
    levelId: 1,
    title: 'Tap a front basket',
    body: 'Tap the glowing basket to send raccoons out to collect matching tiles.',
    highlightTarget: 'accessible-piece',
    autoDismissOnFirstMove: true,
  },
  {
    id: 'ftue-lv2',
    levelId: 2,
    title: 'Watch the numbers',
    body: 'Each basket number shows how many matching tiles its raccoons collect.',
    highlightTarget: 'numbered-pieces',
    autoDismissOnFirstMove: false,
  },
  {
    id: 'ftue-lv3',
    levelId: 3,
    title: 'Front vs. back baskets',
    body: 'Only front-row baskets can go now—clear them to reach baskets behind.',
    highlightTarget: 'front-vs-back',
    autoDismissOnFirstMove: false,
  },
  {
    id: 'ftue-lv4',
    levelId: 4,
    title: 'Keep a slot open',
    body: 'Waiting raccoons park in holding slots. Leave at least one slot open!',
    highlightTarget: 'holding-slots',
    autoDismissOnFirstMove: false,
  },
  {
    id: 'ftue-lv5',
    levelId: 5,
    title: 'Early training complete!',
    body: "You've got the basics down—keep an eye on your slots and enjoy the road trip!",
    highlightTarget: 'none',
    autoDismissOnFirstMove: false,
  },
];

export type FtueProgressSlice = Pick<Progress, 'unlockedLevel' | 'cleared' | 'seenFeatures'>;

/**
 * Retroactive suppression guard: FTUE only runs on campaign levels for first-time early-game players
 * (`unlockedLevel <= 10 && cleared.length <= 5 && !isCustom`). Existing players past Level 10 are never spammed.
 */
export function shouldSuppressFtue(progress: FtueProgressSlice, isCustom: boolean): boolean {
  if (isCustom) return true;
  if (progress.unlockedLevel > 10) return true;
  if (progress.cleared.length > 5) return true;
  return false;
}

export interface ResolveFtueParams {
  levelId: number;
  isCustom: boolean;
  isShowdown?: boolean;
  progress: FtueProgressSlice;
  hasActiveModal?: boolean;
  clockStarted?: boolean;
  gameOver?: boolean;
  complete?: boolean;
}

export function resolveFtueStep(params: ResolveFtueParams): FtueStepDef | null {
  const {
    levelId,
    isCustom,
    isShowdown = false,
    progress,
    hasActiveModal = false,
    clockStarted = false,
    gameOver = false,
    complete = false,
  } = params;

  if (shouldSuppressFtue(progress, isCustom || isShowdown)) return null;
  if (hasActiveModal || gameOver || complete) return null;

  const step = FTUE_STEPS.find((item) => item.levelId === levelId) ?? null;
  if (!step) return null;
  if (progress.cleared.includes(levelId)) return null;
  if (progress.seenFeatures.includes(step.id)) return null;
  if (step.autoDismissOnFirstMove && clockStarted) return null;
  return step;
}

export function shouldShowFtueStep(params: ResolveFtueParams): boolean {
  return resolveFtueStep(params) !== null;
}

export interface BoosterIntroParams {
  booster: Pick<BoosterDef, 'id' | 'unlockLevel'>;
  levelId: number;
  isCustom: boolean;
  isShowdown?: boolean;
  seenFeatures: ReadonlyArray<string>;
  screen?: 'home' | 'game';
  hasBlockingModal?: boolean;
}

/**
 * Pure single-level unlock check: prompts ONLY at the exact `booster.unlockLevel` when not yet seen,
 * preventing backlog unlock popups when jumping past earlier levels.
 */
export function shouldShowBoosterIntro(params: BoosterIntroParams): boolean {
  const {
    booster,
    levelId,
    isCustom,
    isShowdown = false,
    seenFeatures,
    screen = 'game',
    hasBlockingModal = false,
  } = params;
  if (screen !== 'game' || isCustom || isShowdown || hasBlockingModal) return false;
  if (levelId !== booster.unlockLevel) return false;
  return !seenFeatures.includes(`booster-${booster.id}`);
}

export function resolveBoosterIntro(params: {
  boosters: ReadonlyArray<BoosterDef>;
  levelId: number;
  isCustom: boolean;
  isShowdown?: boolean;
  seenFeatures: ReadonlyArray<string>;
  screen?: 'home' | 'game';
  hasBlockingModal?: boolean;
}): BoosterDef | null {
  for (const booster of params.boosters) {
    if (
      shouldShowBoosterIntro({
        booster,
        levelId: params.levelId,
        isCustom: params.isCustom,
        isShowdown: params.isShowdown,
        seenFeatures: params.seenFeatures,
        screen: params.screen,
        hasBlockingModal: params.hasBlockingModal,
      })
    ) {
      return booster;
    }
  }
  return null;
}

export type GameModalKind =
  | 'ad'
  | 'victory'
  | 'roadside'
  | 'gameover'
  | 'pause'
  | 'county-intro'
  | 'utility'
  | 'booster-intro'
  | 'feature-intro'
  | null;

export interface ActiveGameModalParams {
  screen: 'home' | 'game';
  hasAdOverlay: boolean;
  hasVictoryOverlay: boolean;
  hasRoadsideSnapshot: boolean;
  hasGameOver: boolean;
  hasPauseOrLeave: boolean;
  hasCountyIntro: boolean;
  hasUtilityModal: boolean;
  hasBoosterIntro: boolean;
  hasFeatureIntro: boolean;
}

/**
 * Single-modal exclusivity queue priority so booster unlocks, mechanic tooltips, intros,
 * and FTUE banners never stack on top of one another.
 */
export function resolveActiveGameModal(params: ActiveGameModalParams): GameModalKind {
  if (params.screen !== 'game') return null;
  if (params.hasAdOverlay) return 'ad';
  if (params.hasVictoryOverlay) return 'victory';
  if (params.hasRoadsideSnapshot) return 'roadside';
  if (params.hasGameOver) return 'gameover';
  if (params.hasPauseOrLeave) return 'pause';
  if (params.hasCountyIntro) return 'county-intro';
  if (params.hasUtilityModal) return 'utility';
  if (params.hasBoosterIntro) return 'booster-intro';
  if (params.hasFeatureIntro) return 'feature-intro';
  return null;
}

/** Picks the first selectable top-row column whose color currently matches reachable board tiles. */
export function findFtueHighlightColumn(
  columns: ReadonlyArray<ReadonlyArray<SupplyBlock>>,
  reachableColors: ReadonlySet<number>,
): number | null {
  let fallbackCol: number | null = null;
  for (let colIdx = 0; colIdx < columns.length; colIdx += 1) {
    const top = columns[colIdx]?.[0];
    if (!top || top.isMystery || top.isLocked || top.lockKeyId || top.pollenCache) continue;
    if (reachableColors.has(top.colorId)) return colIdx;
    if (fallbackCol === null) fallbackCol = colIdx;
  }
  return fallbackCol;
}

export function FtueGuide({
  step,
  onDismiss,
}: {
  step: FtueStepDef;
  onDismiss: (stepId: FtueStepId) => void;
}) {
  return (
    <aside
      className="ftue-guide"
      data-ftue-step={step.id}
      role="region"
      aria-label={`${step.title}. ${step.body}`}
    >
      <div className="ftue-guide-badge" aria-hidden="true">
        Lv.{step.levelId}
      </div>
      <div className="ftue-guide-copy">
        <strong className="ftue-guide-title">{step.title}</strong>
        <p className="ftue-guide-body">{step.body}</p>
      </div>
      <button
        type="button"
        className="ftue-guide-dismiss"
        onClick={() => onDismiss(step.id)}
        aria-label={`Dismiss ${step.title} tip`}
      >
        <X size={18} strokeWidth={2.8} />
      </button>
    </aside>
  );
}
