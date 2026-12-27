/*
 * Automated Level Intelligence, County-Based Rolling Difficulty Progression & Scalable 990-Level Bands
 * (Gameplay Project 5, restored to original rolling county progression and extended cleanly by Projects 6–8).
 *
 * - Strictly additive `LevelDifficultyTag` aligned with each level's actual rolling `level.difficulty.tier`
 *   (plus `county_finale` on Step 10; zero `src/xp.ts` changes).
 * - Preserves the original rolling county cadence: every county opens with Easy levels (natural recovery
 *   reset), ramps gradually through Normal and Hard toward its Super Hard / County Finale climax, and resets
 *   to Easy in the following county.
 * - Scales cleanly from the 100-level Chapter 1–10 launch catalog to the full 99-county / 990-level
 *   Iowa campaign and future Midwest state editions.
 */
import type { Level, SupplyBlock, Tier } from './game';

export type LevelDifficultyTag = 'easy' | 'normal' | 'hard' | 'very_hard' | 'county_finale';

export type LevelMechanicCategory =
  | 'traditional'
  | 'single_mechanic'
  | 'combined_mechanics'
  | 'county_finale';

export type DifficultyStampIconKind = 'clover' | 'postcard' | 'harvest' | 'ribbon' | 'finale';

export interface DifficultyStampMeta {
  readonly tag: LevelDifficultyTag;
  readonly label: string;
  readonly shortLabel: string;
  readonly icon: DifficultyStampIconKind;
  readonly accent: string;
  readonly bg: string;
  readonly border: string;
  readonly textColor: string;
}

/**
 * Default county-based rolling difficulty progression (1-indexed step 1..10):
 * Each county begins with Easy levels (natural recovery reset), ramps gradually through Normal
 * and Hard toward its Super Hard / County Finale climax, and resets to Easy in the next county.
 *
 * Note: This curve is the default template for untuned/future counties. Individual authored levels
 * always honor their actual tuned `tier` on Steps 1–9 (and `county_finale` on Step 10) rather than
 * forcing a rigid universal override.
 */
export const COUNTY_RHYTHM_10_STEP: readonly LevelDifficultyTag[] = [
  'easy',          // Step 1: County Welcome (natural Easy recovery reset)
  'easy',          // Step 2: Early Easy opener
  'normal',        // Step 3: Normal ramp
  'normal',        // Step 4: Normal
  'normal',        // Step 5: Mid-county Normal
  'normal',        // Step 6: Mid-county Normal
  'hard',          // Step 7: Late-county Hard
  'hard',          // Step 8: Late-county Hard
  'very_hard',     // Step 9: Super Hard climax
  'county_finale', // Step 10: County Finale (Memorable landmark)
] as const;

export const DIFFICULTY_STAMP_META: Readonly<Record<LevelDifficultyTag, DifficultyStampMeta>> = {
  easy: {
    tag: 'easy',
    label: 'Easy',
    shortLabel: 'Easy',
    icon: 'clover',
    accent: '#2e8b47',
    bg: '#ecfdf0',
    border: '#3fa45a',
    textColor: '#1b5e2d',
  },
  normal: {
    tag: 'normal',
    label: 'Normal',
    shortLabel: 'Normal',
    icon: 'postcard',
    accent: '#2563a8',
    bg: '#eef6ff',
    border: '#3b82d6',
    textColor: '#1b477d',
  },
  hard: {
    tag: 'hard',
    label: 'Hard',
    shortLabel: 'Hard',
    icon: 'harvest',
    accent: '#c86416',
    bg: '#fff4e6',
    border: '#de7c2a',
    textColor: '#8c3f09',
  },
  very_hard: {
    tag: 'very_hard',
    label: 'Very Hard',
    shortLabel: 'Very Hard',
    icon: 'ribbon',
    accent: '#b42c24',
    bg: '#fef0ee',
    border: '#d6453b',
    textColor: '#7f1b15',
  },
  county_finale: {
    tag: 'county_finale',
    label: 'County Finale',
    shortLabel: 'Finale',
    icon: 'finale',
    accent: '#b47a10',
    bg: '#fff9e6',
    border: '#d49a24',
    textColor: '#754b04',
  },
};

/**
 * Resolves a level's rolling county difficulty tag:
 * - Step 10 of any county is `county_finale`.
 * - Steps 1–9 honor the level's actual rolling county `tier` when provided, falling back to
 *   `COUNTY_RHYTHM_10_STEP` for untuned/projected future chapters.
 */
export function rollingCountyDifficultyTag(
  chapterStep: number,
  tier?: Tier,
): LevelDifficultyTag {
  if (chapterStep === 10) {
    return 'county_finale';
  }
  if (tier) {
    return tierToDifficultyTag(tier);
  }
  if (Number.isInteger(chapterStep) && chapterStep >= 1 && chapterStep <= COUNTY_RHYTHM_10_STEP.length) {
    return COUNTY_RHYTHM_10_STEP[chapterStep - 1];
  }
  return 'normal';
}

/** Backwards-compatible alias for `rollingCountyDifficultyTag`. */
export function countyRhythmTagForStep(
  chapterStep: number,
  fallbackTier?: Tier,
): LevelDifficultyTag {
  return rollingCountyDifficultyTag(chapterStep, fallbackTier);
}

export function tierToDifficultyTag(tier: Tier): LevelDifficultyTag {
  switch (tier) {
    case 'Easy':
      return 'easy';
    case 'Normal':
      return 'normal';
    case 'Hard':
      return 'hard';
    case 'Super Hard':
      return 'very_hard';
  }
}

/**
 * Resolves a safe `LevelDifficultyTag` for any level (campaign, Daily Harvest, Weekly Puzzle, seasonal, or custom).
 */
export function resolveLevelDifficultyTag(
  level: Pick<Level, 'difficultyTag' | 'chapterStep' | 'chapter'> & {
    difficulty: Pick<Level['difficulty'], 'tier'>;
  },
): LevelDifficultyTag {
  if (level.difficultyTag && DIFFICULTY_STAMP_META[level.difficultyTag]) {
    return level.difficultyTag;
  }
  if (level.chapterStep === 10 && level.chapter >= 0) {
    return 'county_finale';
  }
  return tierToDifficultyTag(level.difficulty.tier);
}

export interface DisplayDifficulty {
  readonly tag: LevelDifficultyTag;
  readonly label: string;
  readonly shortLabel: string;
  readonly tierClass: string;
  readonly badge: string;
}

/**
 * Single centralized difficulty resolver used across Home, County Intro, tier sweep,
 * Gameplay HUD, and accessibility labels so visual badges and spoken labels always agree.
 * Leaves `level.difficulty.tier` untouched for backend `xp.ts` / `level_meta` parity.
 */
export function resolveDisplayDifficulty(
  level: Pick<Level, 'difficultyTag' | 'chapterStep' | 'chapter'> & {
    difficulty: Pick<Level['difficulty'], 'tier'>;
  },
): DisplayDifficulty {
  const tag = resolveLevelDifficultyTag(level);
  const meta = DIFFICULTY_STAMP_META[tag];
  const tierClass =
    tag === 'very_hard'
      ? 'super-hard'
      : tag === 'county_finale'
        ? 'county-finale'
        : tag;
  return {
    tag,
    label: meta.label,
    shortLabel: meta.shortLabel,
    tierClass,
    badge: meta.label,
  };
}

/**
 * Scalable campaign mechanic progression schedule (Levels 1–100 + repeatable 990-level template):
 * - Lv 1–20: Core mechanics only
 * - Lv 21–30: Introduce Mystery Baskets
 * - Lv 31–40: Gradually increase Mystery Basket complexity
 * - Lv 41–50: Introduce Key & Lock
 * - Lv 51–60: Gradually combine Key & Lock with existing mechanics
 * - Lv 61–70: Introduce Frozen Tiles
 * - Lv 71–90: Selectively combine previously introduced mechanics
 * - Lv 91–100: Advanced strategic combinations and mastery challenges
 * - Lv 101+: Repeatable county bands with natural Easy openers at each new county
 */
export type CampaignMechanicBandId =
  | 'core_only'
  | 'mystery_intro'
  | 'mystery_ramp'
  | 'key_lock_intro'
  | 'key_lock_combine'
  | 'frozen_intro'
  | 'selective_combine'
  | 'mastery_combine'
  | 'expanded_chapter';

export function campaignMechanicBandForLevel(levelId: number): CampaignMechanicBandId {
  if (levelId <= 20) return 'core_only';
  if (levelId <= 30) return 'mystery_intro';
  if (levelId <= 40) return 'mystery_ramp';
  if (levelId <= 50) return 'key_lock_intro';
  if (levelId <= 60) return 'key_lock_combine';
  if (levelId <= 70) return 'frozen_intro';
  if (levelId <= 90) return 'selective_combine';
  if (levelId <= 100) return 'mastery_combine';
  return 'expanded_chapter';
}

/**
 * Classifies a level into descriptive mechanic categories for audit reporting
 * (informational only — not a mandatory percentage quota).
 */
export function classifyLevelMechanicCategory(
  level: Pick<Level, 'chapterStep' | 'difficultyTag' | 'campaignLayout' | 'difficulty'>,
  columns?: SupplyBlock[][],
): LevelMechanicCategory {
  if (level.difficultyTag === 'county_finale' || level.chapterStep === 10) {
    return 'county_finale';
  }
  const hasMystery =
    columns
      ? columns.some((col) => col.some((b) => b.isMystery))
      : (level.difficulty.mysteryRate ?? 0) > 0;
  const hasKeyLock = Boolean(level.campaignLayout?.keys && level.campaignLayout.keys.length > 0);
  const hasFrozen = Boolean(level.campaignLayout?.frozen && level.campaignLayout.frozen.length > 0);
  const hasPollination = Boolean(level.campaignLayout?.pollination);
  const specialCount = Number(hasMystery) + Number(hasKeyLock) + Number(hasFrozen) + Number(hasPollination);
  if (specialCount >= 2) return 'combined_mechanics';
  if (specialCount === 1) return 'single_mechanic';
  return 'traditional';
}

export interface CampaignDistributionSummary {
  total: number;
  traditional: number;
  singleMechanic: number;
  combinedMechanics: number;
  countyFinale: number;
  traditionalPct: number;
  singleMechanicPct: number;
  combinedMechanicsPct: number;
  countyFinalePct: number;
}

export function summarizeCampaignDistribution(
  categories: readonly LevelMechanicCategory[],
): CampaignDistributionSummary {
  const total = categories.length;
  const traditional = categories.filter((c) => c === 'traditional').length;
  const singleMechanic = categories.filter((c) => c === 'single_mechanic').length;
  const combinedMechanics = categories.filter((c) => c === 'combined_mechanics').length;
  const countyFinale = categories.filter((c) => c === 'county_finale').length;
  const pct = (n: number) => (total > 0 ? Math.round((n / total) * 100) : 0);
  return {
    total,
    traditional,
    singleMechanic,
    combinedMechanics,
    countyFinale,
    traditionalPct: pct(traditional),
    singleMechanicPct: pct(singleMechanic),
    combinedMechanicsPct: pct(combinedMechanics),
    countyFinalePct: pct(countyFinale),
  };
}
