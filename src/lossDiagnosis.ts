import { activeLevel, type GameState } from './game';

export type LossDiagnosisCode =
  | 'covered_tiles'
  | 'slots_full'
  | 'locked_supply'
  | 'fallback';

export interface AnalyzeLossOptions {
  rescued?: boolean;
  canRescue?: boolean;
  palette?: Record<number, string>;
}

export interface LossAnalysis {
  header: string;
  pctCollected: number;
  remainingTiles: number;
  totalTiles: number;
  progressText: string;
  closeCallText: string | null;
  diagnosis: string;
  diagnosisCode: LossDiagnosisCode;
  canOfferRescue: boolean;
}

export const LOSS_HEADER = "Looks like we're all backed up!";

function parseHexRgb(hex?: string): [number, number, number] | null {
  if (!hex || typeof hex !== 'string') return null;
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3 && /^[0-9a-fA-F]{3}$/.test(clean)) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return [r, g, b];
  }
  if (clean.length === 6 && /^[0-9a-fA-F]{6}$/.test(clean)) {
    const value = parseInt(clean, 16);
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  }
  return null;
}

function rgbToHslTuple(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
    else if (max === gn) h = ((bn - rn) / d + 2) * 60;
    else h = ((rn - gn) / d + 4) * 60;
  }
  return [h, s, l];
}

/** Converts a palette hex color into a clear, readable English color name for failure diagnosis copy. */
export function describeColorName(hex?: string): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return 'matching';
  const [r, g, b] = rgb;
  const [h, s, l] = rgbToHslTuple(r, g, b);

  if (s <= 0.14) {
    if (l >= 0.9) return 'White';
    if (l <= 0.18) return 'Black';
    if (l >= 0.65) return 'Silver';
    return 'Gray';
  }
  if (l >= 0.91 && s <= 0.3) return 'White';
  if (l <= 0.14) return 'Black';
  if (h >= 12 && h <= 45 && l < 0.5 && s < 0.78) return 'Brown';
  if (l >= 0.84 && h >= 25 && h <= 65 && s <= 0.42) return 'Cream';

  if (h < 15 || h >= 345) return l > 0.68 ? 'Pink' : 'Red';
  if (h < 40) return l > 0.74 && s < 0.75 ? 'Peach' : 'Orange';
  if (h < 68) return l < 0.54 ? 'Gold' : 'Yellow';
  if (h < 160) return 'Green';
  if (h < 195) return 'Teal';
  if (h < 252) return l > 0.68 ? 'Sky Blue' : 'Blue';
  if (h < 305) return 'Purple';
  return 'Pink';
}

/**
 * Pure failure diagnosis derived from real `GameState` (`board`, `slots`, `collectors`, `columns`).
 * Zero side effects and zero-safe when evaluating synthetic or empty states.
 */
export function analyzeLossState(
  state: GameState,
  options?: AnalyzeLossOptions,
): LossAnalysis {
  const level = activeLevel(state);
  const palette = options?.palette ?? level.palette ?? {};
  const boardSize = state.board.length;
  const frozenCoords = new Set<number>();
  for (const pt of level.campaignLayout?.frozen ?? []) {
    frozenCoords.add(pt.y * boardSize + pt.x);
  }

  let totalTiles = 0;
  let remainingTiles = 0;
  let totalWorkUnits = 0;
  let remainingWorkUnits = 0;
  const accessibleColors = new Set<number>();
  const coveredColors = new Set<number>();

  for (let r = 0; r < state.board.length; r += 1) {
    const row = state.board[r];
    for (let c = 0; c < row.length; c += 1) {
      const tile = row[c];
      const isRemaining = tile.state !== 'EMPTY';
      if (tile.colorId > 0 || isRemaining) {
        totalTiles += 1;
        const wasInitiallyFrozen =
          tile.frostHealth === 2 || (frozenCoords.has(r * boardSize + c) && !tile.seal && !tile.pollen && !tile.keyId);
        totalWorkUnits += wasInitiallyFrozen ? 2 : 1;
      }
      if (isRemaining) {
        remainingTiles += 1;
        remainingWorkUnits += tile.frostHealth === 2 ? 2 : 1;
        if (tile.colorId > 0) {
          if (tile.isAccessible && !tile.isSealed && !tile.isHidden) {
            accessibleColors.add(tile.colorId);
          } else {
            coveredColors.add(tile.colorId);
          }
        }
      }
    }
  }

  const collectedWorkUnits = Math.max(0, totalWorkUnits - remainingWorkUnits);
  const pctCollected =
    totalWorkUnits > 0
      ? Math.max(0, Math.min(100, Math.round((collectedWorkUnits / totalWorkUnits) * 100)))
      : 0;

  const progressText = `You collected ${pctCollected}% of this postcard`;
  const closeCallText =
    remainingTiles > 0 && remainingTiles <= 20
      ? remainingTiles === 1
        ? 'You were only 1 tile away!'
        : `You were only ${remainingTiles} tiles away!`
      : null;

  const canOfferRescue =
    options?.canRescue !== undefined
      ? Boolean(options.canRescue)
      : options?.rescued !== undefined
        ? !options.rescued
        : true;

  // Inspect waiting slots and active collectors to see what color(s) were stranded.
  const waitingByColor = new Map<number, number>();
  for (const slot of state.slots) {
    if (slot.remainingCount > 0) {
      waitingByColor.set(slot.colorId, (waitingByColor.get(slot.colorId) ?? 0) + slot.remainingCount);
    }
  }
  for (const collector of state.collectors) {
    waitingByColor.set(collector.colorId, (waitingByColor.get(collector.colorId) ?? 0) + 1);
  }

  const coveredWaiting: Array<{ colorId: number; count: number }> = [];
  for (const [colorId, count] of waitingByColor.entries()) {
    if (!accessibleColors.has(colorId) && coveredColors.has(colorId)) {
      coveredWaiting.push({ colorId, count });
    }
  }
  coveredWaiting.sort((a, b) => b.count - a.count);

  const slotsFull = state.slotCapacity > 0 && state.slots.length >= state.slotCapacity;
  const distinctSlotColors = new Set(state.slots.map((slot) => slot.colorId)).size;

  const hasReachableTopMove = state.columns.some((col) => {
    const top = col[0];
    if (!top || top.isLocked || top.lockKeyId || top.pollenCache || top.isMystery) return false;
    return accessibleColors.has(top.colorId);
  });

  const hasMatchingBlockInQueue = state.columns.some((col) =>
    col.some(
      (block) =>
        !block.isLocked &&
        !block.lockKeyId &&
        !block.pollenCache &&
        !block.isMystery &&
        accessibleColors.has(block.colorId),
    ),
  );

  const hasLockedTop = state.columns.some((col) => {
    const top = col[0];
    return Boolean(top && (top.isLocked || top.lockKeyId || top.pollenCache));
  });

  let diagnosisCode: LossDiagnosisCode;
  let diagnosis: string;

  if (
    slotsFull &&
    (hasReachableTopMove ||
      coveredWaiting.length === 0 ||
      (distinctSlotColors >= Math.min(3, state.slotCapacity) && hasMatchingBlockInQueue))
  ) {
    diagnosisCode = 'slots_full';
    diagnosis =
      'Your holding slots filled up before matching colors opened up—try keeping an extra slot free.';
  } else if (coveredWaiting.length > 0) {
    diagnosisCode = 'covered_tiles';
    const colorName = describeColorName(palette[coveredWaiting[0].colorId]);
    diagnosis = `Your ${colorName} raccoons were waiting for tiles that were still covered.`;
  } else if (slotsFull) {
    diagnosisCode = 'slots_full';
    diagnosis =
      'Your holding slots filled up before matching colors opened up—try keeping an extra slot free.';
  } else if (hasLockedTop) {
    diagnosisCode = 'locked_supply';
    diagnosis =
      'Some supply baskets were still locked—clear open colors or keys to free up your queue.';
  } else {
    diagnosisCode = 'fallback';
    diagnosis =
      'The raccoons got boxed in before the last tiles cleared—give it another try!';
  }

  return {
    header: LOSS_HEADER,
    pctCollected,
    remainingTiles,
    totalTiles,
    progressText,
    closeCallText,
    diagnosis,
    diagnosisCode,
    canOfferRescue,
  };
}
