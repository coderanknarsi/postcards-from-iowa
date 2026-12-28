import type { Level, Tile } from './game';
import type { BoardCover } from './boardCovers';

/** Phase A: Unobstructed publicly revealable mosaic appreciation window (ms). */
export const ART_REVEAL_HOLD_MS = 1200;

/** Phase B: Cohesive top-to-bottom board mechanic placement window (ms). */
export const ART_REVEAL_PLACE_MS = 600;

/** Total art-first opening sequence duration (ms): 1,200ms hold + 600ms placement = 1,800ms. */
export const ART_REVEAL_TOTAL_MS = ART_REVEAL_HOLD_MS + ART_REVEAL_PLACE_MS;

/** Approved default warm translucent fill opacity (25%, Version A) for Pollination / Field Cache sealed regions. */
export const SEALED_REGION_DEFAULT_OPACITY = 0.25;

/**
 * Neutral warm parchment placeholder color for intentionally concealed `?` board tiles during Phase A.
 * Completely independent of `tile.colorId` so secret colors are never leaked on any frame.
 */
export const HIDDEN_PLACEHOLDER_HEX = '#d9c49c';

/** Steady-state opaque cover tone for intentionally concealed `?` board tiles. */
export const HIDDEN_STEADY_HEX = '#c29560';

export type MechanicRevealStage = 'none' | 'hold' | 'placing' | 'complete';

export type MechanicPlacementKind = 'seal' | 'marker' | 'frost' | 'hidden';

export interface MechanicRevealState {
  stage: MechanicRevealStage;
  /** True only while Phase A (`hold`) or Phase B (`placing`) is actively animating. */
  active: boolean;
  elapsedMs: number;
  /** Normalized progress across Phase A (0..1 over 0..1,200ms). */
  holdProgress: number;
  /** Normalized progress across Phase B (0..1 over 1,200..1,800ms). */
  placeProgress: number;
  reducedMotion: boolean;
}

export interface ElementPlacementTransform {
  /** Opacity multiplier (0..1). */
  alpha: number;
  /** Scale multiplier (seal: 1.05 -> 1.0; keys/flowers: 0.8 -> 1.0; frost/hidden: 1.0). */
  scale: number;
  /** Eased settling progress (0..1). */
  progress: number;
}

export interface CellCoord {
  r: number;
  c: number;
}

export interface RegionPerimeterEdge {
  r: number;
  c: number;
  side: 'top' | 'right' | 'bottom' | 'left';
}

export interface SealedRegionGeometry {
  id: number;
  cells: CellCoord[];
  perimeterEdges: RegionPerimeterEdge[];
  minRow: number;
  maxRow: number;
  minCol: number;
  maxCol: number;
  /** Interior cell closest to the region's geometric centroid for placing a single lock emblem. */
  centroidCell: CellCoord;
  /** Exact geometric mean row/col across all sealed cells in the component. */
  meanRow: number;
  meanCol: number;
  /** Vertical stagger anchor in [0, 1]. */
  normalizedY: number;
  hasFieldCache: boolean;
}

export interface BoardMechanicsSummary {
  boardSize: number;
  hasBoardMechanics: boolean;
  hasSealed: boolean;
  hasCovers: boolean;
  hasFlowers: boolean;
  hasFrozen: boolean;
  hasKeys: boolean;
  hasHidden: boolean;
  sealedRegions: SealedRegionGeometry[];
  activeCovers: BoardCover[];
  flowerCells: CellCoord[];
  frozenCells: CellCoord[];
  keyCells: CellCoord[];
  hiddenCells: CellCoord[];
}

export interface RevealSessionOptions {
  /** True only on fresh level entry (Home, Map, Next Level, Level Select, explicit re-entry). */
  eligible: boolean;
  /** True while a covering modal (County Intro, Roadside Postcard, tutorial modal, pause, ad) obscures the board. */
  blocked: boolean;
  /** True as soon as any player gameplay action occurs (`clockStarted`, `actionLog`, booster, etc.). */
  interrupted: boolean;
  /** True when the user prefers reduced motion. */
  reducedMotion: boolean;
  /** Dynamic board mechanic presence from `detectBoardMechanics`. */
  hasBoardMechanics: boolean;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return value <= 0 ? 0 : value >= 1 ? 1 : value;
}

function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

/**
 * Pure, deterministic evaluation of the Art-First Mosaic Reveal timeline.
 * Independent of simulation speed (1x/2x): uses real wall-clock elapsed milliseconds.
 */
export function computeMechanicRevealPhase(
  elapsedMs: number,
  hasBoardMechanics: boolean,
  interrupted: boolean,
  reducedMotion: boolean,
): MechanicRevealState {
  if (!hasBoardMechanics) {
    return {
      stage: 'none',
      active: false,
      elapsedMs: 0,
      holdProgress: 1,
      placeProgress: 1,
      reducedMotion,
    };
  }
  if (interrupted || reducedMotion) {
    return {
      stage: 'complete',
      active: false,
      elapsedMs: ART_REVEAL_TOTAL_MS,
      holdProgress: 1,
      placeProgress: 1,
      reducedMotion,
    };
  }
  const safeElapsed = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  if (safeElapsed < ART_REVEAL_HOLD_MS) {
    return {
      stage: 'hold',
      active: true,
      elapsedMs: safeElapsed,
      holdProgress: clamp01(safeElapsed / ART_REVEAL_HOLD_MS),
      placeProgress: 0,
      reducedMotion: false,
    };
  }
  if (safeElapsed < ART_REVEAL_TOTAL_MS) {
    return {
      stage: 'placing',
      active: true,
      elapsedMs: safeElapsed,
      holdProgress: 1,
      placeProgress: clamp01((safeElapsed - ART_REVEAL_HOLD_MS) / ART_REVEAL_PLACE_MS),
      reducedMotion: false,
    };
  }
  return {
    stage: 'complete',
    active: false,
    elapsedMs: ART_REVEAL_TOTAL_MS,
    holdProgress: 1,
    placeProgress: 1,
    reducedMotion: false,
  };
}

/**
 * Computes restrained, top-to-bottom staggered settling transform for one mechanic element inside Phase B.
 * Each element settles across ~210ms (`span = 0.35 * 600ms`), guaranteeing all elements complete by 1,800ms.
 */
export function computeElementPlacement(
  placeProgress: number,
  normalizedY: number,
  kind: MechanicPlacementKind,
): ElementPlacementTransform {
  const p = clamp01(placeProgress);
  if (p <= 0) {
    return {
      alpha: 0,
      scale: kind === 'seal' ? 1.05 : kind === 'marker' ? 0.8 : 1,
      progress: 0,
    };
  }
  if (p >= 1) {
    return { alpha: 1, scale: 1, progress: 1 };
  }
  // 210ms settling duration per element within the 600ms Phase B placement window.
  const span = 0.35;
  const start = clamp01(normalizedY) * (1 - span);
  const localT = clamp01((p - start) / span);
  const eased = easeOutCubic(localT);
  const scale =
    kind === 'seal'
      ? 1.05 - 0.05 * eased
      : kind === 'marker'
        ? 0.8 + 0.2 * eased
        : 1;
  return {
    alpha: eased,
    scale,
    progress: eased,
  };
}

/**
 * Single authoritative Category-B hidden-information guard for cube base color resolution.
 * Guarantees that any tile with `tile.isHidden` NEVER reads `palette[tile.colorId]` in any
 * reveal stage, hold frame, transition, reduced-motion state, or sealed overlap.
 */
export function resolveVisibleCubeBaseHex(
  tile: Tile,
  palette: Record<number, string>,
  revealStage: MechanicRevealStage,
): string {
  if (tile.isHidden) {
    return revealStage === 'hold' || revealStage === 'placing'
      ? HIDDEN_PLACEHOLDER_HEX
      : HIDDEN_STEADY_HEX;
  }
  return palette[tile.colorId] ?? '#d9c49c';
}

const ORTHO_DIRS: ReadonlyArray<{ dr: number; dc: number; side: RegionPerimeterEdge['side'] }> = [
  { dr: -1, dc: 0, side: 'top' },
  { dr: 0, dc: 1, side: 'right' },
  { dr: 1, dc: 0, side: 'bottom' },
  { dr: 0, dc: -1, side: 'left' },
];

/**
 * Computes coherent 4-connected sealed regions directly from the authoritative board state.
 * Each region records its exact cell list, exact outer perimeter edge segments (no oversized box),
 * and an interior centroid cell for a single central lock emblem.
 */
export function computeSealedRegions(board: Tile[][], hasFieldCache: boolean): SealedRegionGeometry[] {
  const size = board.length;
  if (size === 0) return [];
  const visited = new Uint8Array(size * size);
  const regions: SealedRegionGeometry[] = [];
  const denom = Math.max(1, size - 1);

  const isSealedSolid = (r: number, c: number): boolean =>
    r >= 0 &&
    r < size &&
    c >= 0 &&
    c < size &&
    board[r][c].state !== 'EMPTY' &&
    Boolean(board[r][c].isSealed);

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const startIdx = r * size + c;
      if (visited[startIdx] || !isSealedSolid(r, c)) continue;

      const queue: CellCoord[] = [{ r, c }];
      visited[startIdx] = 1;
      const cells: CellCoord[] = [];
      let head = 0;
      let minRow = r;
      let maxRow = r;
      let minCol = c;
      let maxCol = c;
      let sumRow = 0;
      let sumCol = 0;

      while (head < queue.length) {
        const cur = queue[head++];
        cells.push(cur);
        if (cur.r < minRow) minRow = cur.r;
        if (cur.r > maxRow) maxRow = cur.r;
        if (cur.c < minCol) minCol = cur.c;
        if (cur.c > maxCol) maxCol = cur.c;
        sumRow += cur.r;
        sumCol += cur.c;

        for (const dir of ORTHO_DIRS) {
          const nr = cur.r + dir.dr;
          const nc = cur.c + dir.dc;
          if (!isSealedSolid(nr, nc)) continue;
          const nIdx = nr * size + nc;
          if (visited[nIdx]) continue;
          visited[nIdx] = 1;
          queue.push({ r: nr, c: nc });
        }
      }

      const perimeterEdges: RegionPerimeterEdge[] = [];
      for (const cell of cells) {
        for (const dir of ORTHO_DIRS) {
          if (!isSealedSolid(cell.r + dir.dr, cell.c + dir.dc)) {
            perimeterEdges.push({ r: cell.r, c: cell.c, side: dir.side });
          }
        }
      }

      const meanRow = sumRow / cells.length;
      const meanCol = sumCol / cells.length;
      let centroidCell = cells[0];
      let bestDistSq = Infinity;
      for (const cell of cells) {
        const dr = cell.r - meanRow;
        const dc = cell.c - meanCol;
        const d2 = dr * dr + dc * dc;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          centroidCell = cell;
        }
      }

      regions.push({
        id: regions.length,
        cells,
        perimeterEdges,
        minRow,
        maxRow,
        minCol,
        maxCol,
        centroidCell,
        meanRow,
        meanCol,
        normalizedY: clamp01((minRow + maxRow) / (2 * denom)),
        hasFieldCache,
      });
    }
  }

  regions.sort((a, b) => a.minRow - b.minRow || a.minCol - b.minCol);
  return regions;
}

/**
 * Dynamically detects all applicable board-level mechanics from the initialized level, board,
 * and active board covers. Never hardcodes level IDs, county names, or campaign indices.
 */
export function detectBoardMechanics(
  board: Tile[][],
  level?: Pick<Level, 'campaignLayout'>,
  boardCovers?: ReadonlyArray<BoardCover>,
): BoardMechanicsSummary {
  const size = board.length;
  const hasFieldCache = Boolean(level?.campaignLayout?.pollination?.cache);
  const sealedRegions = computeSealedRegions(board, hasFieldCache);
  const sourceCovers = boardCovers ?? level?.campaignLayout?.boardCovers ?? [];
  const activeCovers = sourceCovers.filter((cover) => !cover.unlocked);
  const flowerCells: CellCoord[] = [];
  const frozenCells: CellCoord[] = [];
  const keyCells: CellCoord[] = [];
  const hiddenCells: CellCoord[] = [];

  for (let r = 0; r < size; r += 1) {
    const row = board[r];
    for (let c = 0; c < row.length; c += 1) {
      const tile = row[c];
      if (tile.state === 'EMPTY') continue;
      if (tile.pollen) flowerCells.push({ r, c });
      if (tile.frostHealth === 2 || tile.frostHealth === 1) frozenCells.push({ r, c });
      if (tile.keyHex || tile.keyId) keyCells.push({ r, c });
      if (tile.isHidden) hiddenCells.push({ r, c });
    }
  }

  const hasSealed = sealedRegions.length > 0;
  const hasCovers = activeCovers.length > 0;
  const hasFlowers = flowerCells.length > 0;
  const hasFrozen = frozenCells.length > 0;
  const hasKeys = keyCells.length > 0;
  const hasHidden = hiddenCells.length > 0;

  return {
    boardSize: size,
    hasBoardMechanics: hasSealed || hasCovers || hasFlowers || hasFrozen || hasKeys || hasHidden,
    hasSealed,
    hasCovers,
    hasFlowers,
    hasFrozen,
    hasKeys,
    hasHidden,
    sealedRegions,
    activeCovers,
    flowerCells,
    frozenCells,
    keyCells,
    hiddenCells,
  };
}

/**
 * Pure helper computing whether a reveal runtime session should be waiting, animating, or complete.
 * Guarantees:
 *  - Waiting while covered by a pre-board modal (`blocked && startedAt === null`)
 *  - Starting exactly once when board becomes genuinely visible (`startedAt = nowMs`)
 *  - Completing immediately on player input, pause/background after start, reduced motion, or non-eligible restart/retry/resume
 */
export interface RevealRuntimeTracker {
  sessionId: number;
  startedAtMs: number | null;
  completed: boolean;
}

export function stepRevealRuntimeTracker(
  tracker: RevealRuntimeTracker,
  sessionId: number,
  nowMs: number,
  opts: RevealSessionOptions,
): { tracker: RevealRuntimeTracker; phase: MechanicRevealState } {
  let next = tracker;
  if (next.sessionId !== sessionId) {
    next = {
      sessionId,
      startedAtMs: null,
      completed: !opts.eligible || !opts.hasBoardMechanics || opts.interrupted || opts.reducedMotion,
    };
  }

  if (!opts.hasBoardMechanics) {
    const done: RevealRuntimeTracker = { ...next, completed: true };
    return {
      tracker: done,
      phase: computeMechanicRevealPhase(0, false, false, opts.reducedMotion),
    };
  }

  if (next.completed || !opts.eligible || opts.interrupted || opts.reducedMotion) {
    const done: RevealRuntimeTracker = { ...next, completed: true };
    return {
      tracker: done,
      phase: computeMechanicRevealPhase(ART_REVEAL_TOTAL_MS, true, true, opts.reducedMotion),
    };
  }

  // Board obscured before reveal started (e.g., County Intro, Roadside Postcard, tutorial modal):
  // hold cleanly on the safe base mosaic until the board becomes genuinely visible.
  if (opts.blocked && next.startedAtMs === null) {
    return {
      tracker: next,
      phase: computeMechanicRevealPhase(0, true, false, false),
    };
  }

  // If paused / backgrounded / modal opened AFTER reveal already started, complete immediately
  // so returning from pause, ad, modal, or OS backgrounding never replays or restarts the intro.
  if (opts.blocked && next.startedAtMs !== null) {
    const done: RevealRuntimeTracker = { ...next, completed: true };
    return {
      tracker: done,
      phase: computeMechanicRevealPhase(ART_REVEAL_TOTAL_MS, true, true, false),
    };
  }

  // Genuine first visible frame of an eligible level: lock real wall-clock start timestamp once.
  const startedAtMs = next.startedAtMs ?? nowMs;
  const elapsedMs = Math.max(0, nowMs - startedAtMs);
  const phase = computeMechanicRevealPhase(elapsedMs, true, false, false);
  const completed = !phase.active;

  return {
    tracker: {
      sessionId,
      startedAtMs,
      completed,
    },
    phase,
  };
}
