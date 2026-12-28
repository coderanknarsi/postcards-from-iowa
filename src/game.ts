import { LEVELS } from './levels';
import type { BoardKeySpec, CampaignLayout } from './campaignLayout';
import type { LevelDifficultyTag } from './levelDifficulty';
import {
  applyCollectedCubesToCovers,
  cellInsideCoverRect,
  cloneInitialBoardCovers,
  coverStateSignature,
  hasLockedBoardCovers,
  type BoardCover,
} from './boardCovers';

export { CHAPTERS, dailyChallengeLevel, ILLUSTRATED_LEVEL_KEYS, LEGACY_CAMPAIGN_LEVELS, LEVELS, withBackground } from './levels';
export { SHOWCASE_CATEGORIES, STOP_CATEGORIES, showcaseCoverage } from './countyShowcase';
export {
  activeCoverColorIds,
  applyCollectedCubesToCovers,
  cellInsideCoverRect,
  cloneBoardCovers,
  cloneInitialBoardCovers,
  COVER_KIND_TO_MODE,
  COVER_MODE_TO_KIND,
  coverHeight,
  coverStateSignature,
  coverWidth,
  DEFAULT_SEED_SACK_BRAND_LABEL,
  hasLockedBoardCovers,
  rectsOverlap,
  requirementMatchesColor,
  resolveRequirementColorId,
  validateBoardCovers,
  type BoardCover,
  type BoardCoverKind,
  type BoardCoverMode,
  type BoardCoverRect,
  type BoardCoverRequirement,
  type CoverValidationIssue,
  type CoverValidationResult,
} from './boardCovers';

export type TileState = 'SOLID' | 'RESERVED' | 'EMPTY';
export type SlotStatus = 'SPAWNING' | 'PARKED';

export interface Point {
  x: number;
  y: number;
}

export interface Tile {
  colorId: number;
  state: TileState;
  isAccessible: boolean;
  /** Hidden "?" pixel on the board (from Lv.29); reveals its true color as soon as an adjacent tile clears. */
  isHidden?: boolean;
  pollen?: boolean;
  seal?: boolean;
  isSealed?: boolean;
  /** True while this cell lies inside a currently locked Midwest Board Cover (`boardCovers`). */
  isCovered?: boolean;
  /** Color-matched key sitting in a recessed keyhole on this tile; collected as soon as a path reaches it. */
  keyId?: string;
  keyHex?: string;
  /** Multi-hit frost durability (P8+ compatibility; default/undefined counts as 1 hit). */
  frostHealth?: 1 | 2;
}

export interface SupplyBlock {
  id: string;
  colorId: number;
  count: number;
  isMystery: boolean;
  /** Legacy passive padlocked crate: unlocks when another column is played at the top row or shuffled. */
  isLocked?: boolean;
  /** Spatial board-key padlock: stays locked until the matching colored key on the board is reached & collected. */
  lockKeyId?: string;
  lockHex?: string;
  pollenCache?: boolean;
  /** Shared id for a bundle that moves into holding slots together. */
  linkId?: string;
}

export interface HoldingSlot extends SupplyBlock {
  /** Fixed 0-based holding-box index (`0 .. slotCapacity - 1`); only compacted when needed for a bundle. */
  boxIndex: number;
  remainingCount: number;
  status: SlotStatus;
}

export interface Collector {
  id: number;
  slotId: string;
  colorId: number;
  target: Point;
  path: Point[];
  progress: number;
  phase: 'outbound' | 'returning';
  /** Project 8: true when this raccoon cracked a frozen tile (`frostHealth: 2 -> 1`) instead of carrying a collected tile. */
  crackedFrost?: boolean;
}

export interface Level {
  id: number;
  /** Stable identifier (e.g. 'madison-3') used for difficulty tuning; unaffected by level reordering. */
  key: string;
  name: string;
  location: string;
  county: string;
  /** Postcard history for landmark levels; a short Iowa fact for everyday picture levels. */
  history: string;
  palette: Record<number, string>;
  board: number[][];
  campaignLayout?: CampaignLayout;
  /** 0-based index into CHAPTERS (one Iowa county per chapter). */
  chapter: number;
  /** 1-based position of this level inside its chapter. */
  chapterStep: number;
  /** Landmark levels award a postcard with a real photo; everyday levels show a Victory screen. */
  postcard: boolean;
  /** Fallback drawn postcard when no photo is available. */
  landmark?: 'bridge' | 'lake' | 'goldfinch';
  difficulty: Difficulty;
  /** Optional real photo for the postcard reveal, relative to the `public/` folder (e.g. 'postcards/roseman-bridge.jpg'). */
  photo?: string;
  /** Required attribution when the photo is Creative Commons, e.g. 'Photo: Jane Doe / CC BY-SA 4.0'. */
  photoCredit?: string;
  /** Optional hand-verified Next-Level Mystery Clue shown on the preceding Victory screen. */
  mysteryClue?: string;
  /** Layout/rules revision (`1` = legacy, `2` = updated campaign board). */
  boardVersion?: 1 | 2;
  /** Project 5 additive 10-level county rhythm & pre-level stamp tag (`easy` | `normal` | `hard` | `very_hard` | `county_finale`). */
  difficultyTag?: LevelDifficultyTag;
}

export interface Chapter {
  index: number;
  county: string;
  seat: string;
  /** Level ids in this chapter, in play order. */
  levelIds: number[];
  /** Level ids that award a postcard (the county's landmarks). */
  postcardIds: number[];
}

export type Tier = 'Easy' | 'Normal' | 'Hard' | 'Super Hard';

export interface Difficulty {
  tier: Tier;
  /** How many positions a block may jump ahead of the solve order in the tray. */
  scramble: number;
  /** Chance that any given block jumps ahead. */
  scrambleRate: number;
  /** Deep-layer blocks pulled several rows forward. They park in a slot for a long time if picked early. */
  traps: number;
  minBlock: number;
  maxBlock: number;
  /** How many board layers a color can accumulate before its block is dealt. Bigger = blocks that wait longer in slots. */
  layerSpan: number;
  /** Chance that a non-top tray block is a hidden "?" mystery block. */
  mysteryRate: number;
  /** Number of tray columns (3-5). Small early boards use 3 so the first levels stay simple. */
  columns: number;
  /** Number of padlocked crates in the tray (introduced from Level 12). */
  lockedCount?: number;
  /** Number of twine-hitched box pairs in the tray (introduced from Level 14). */
  hitchPairs?: number;
  hitchTriples?: number;
  /** Share of buried interior pixels that start as hidden "?" board tiles (introduced from Level 29). */
  hiddenTileRate?: number;
  seed: number;
}

interface Snapshot {
  board: Tile[][];
  columns: SupplyBlock[][];
  slots: HoldingSlot[];
  collectors: Collector[];
  nextCollectorId: number;
  boardCovers?: BoardCover[];
}

export type LoggedAction =
  | { step: number; t: 'S'; c: number }
  | { step: number; t: 'P'; i: number }
  | { step: number; t: 'A' }
  | { step: number; t: 'H'; s: number }
  | { step: number; t: 'C'; k: number }
  | { step: number; t: 'R'; n: number }
  | { step: number; t: 'U' };

export interface GameState extends Snapshot {
  levelId: number;
  /** Present when playing a dynamically generated Daily Iowa Challenge level. */
  customLevel?: Level;
  undoStack: Snapshot[];
  /** Holding slots this level (5, or up to 7 after Extra Slot boosters). Not part of undo snapshots. */
  slotCapacity: number;
  /** Elapsed simulation seconds since the player's first move (normalized 1x sim clock). */
  elapsedSeconds: number;
  /** Becomes true once the player makes their first move on the level. */
  clockStarted: boolean;
  /** Deterministic 50 Hz fixed-step counter since clockStarted (used for anti-cheat replay proofs). */
  simSteps: number;
  /** Compact log of player taps and boosters for deterministic replay verification. */
  actionLog: LoggedAction[];
  /** Timing model version: `1` = legacy finishingFlight physics, `2` = strict 1x-normalized simulation clock. */
  timingVersion?: 1 | 2;
  /** Set when cleared via Dev Tools so dev shortcuts never submit prize-board XP. */
  devFinished?: boolean;
}

export const MAX_SLOTS = 7;
export const SPEED_BONUS_COINS = 0;
export const REVIVE_COIN_COST = 120;
export const SIM_STEP_SECONDS = 0.02;
export const SIM_STEPS_PER_SPAWN = 18;

export interface ScoreBreakdown {
  /** 3 stars for a clean booster-free clear, 2 stars if any booster/rescue was used. */
  stars: 2 | 3;
  clearSeconds: number;
  parSeconds: number;
  beatPar: boolean;
  basePoints: number;
  speedPoints: number;
  cleanPoints: number;
  totalPoints: number;
  baseCoins: number;
  speedCoins: number;
  totalCoins: number;
}

export type GameAction =
  | { type: 'SELECT'; column: number }
  /** Pitchfork (Pick Up) booster: recall a staged holding-slot box and return it to the supply grid. */
  | { type: 'PICK_UP_SLOT'; slotIndex: number }
  /** Extra Slot booster (usable up to MAX_SLOTS = 7). */
  | { type: 'ADD_SLOT' }
  /** Shuffle booster: deal the remaining queue boxes into new positions and uncover top-row locks. */
  | { type: 'SHUFFLE'; seed: number }
  /** Combine booster: harvest every tile of one color and drop that color's boxes. */
  | { type: 'CLEAR_COLOR'; colorId: number }
  /** Out of Slots rescue: return up to 2 parked slots back to the bottom of the queue. */
  | { type: 'REVIVE_CLEAR_SLOTS'; count?: number }
  | { type: 'STEP'; steps?: number }
  | { type: 'TICK' }
  | { type: 'ADVANCE'; deltaSeconds: number }
  | { type: 'UNDO' }
  | { type: 'RESTORE'; state: GameState }
  | { type: 'RESTART'; levelId: number; customLevel?: Level }
  /** Dev Tools only: clears the board instantly to preview the postcard reveal. */
  | { type: 'DEV_FINISH' };

export const SLOT_COUNT = 5;
export const COLLECTOR_SPEED = 3.24;

/**
 * Deterministic board-size bee speed (in cells/second): a calm ~55 px/s on screen so players can watch each bee
 * (December 2026: slowed to 60% of the original speed; all campaign tuning was redone at this speed).
 */
export function collectorSpeedForSize(size: number): number {
  if (size >= 36) return 6.24;
  if (size >= 30) return 5.28;
  if (size >= 26) return 4.44;
  return COLLECTOR_SPEED;
}

/**
 * Deterministic 50 Hz steps per bee dispatch from holding slots, so bees in a stream fly about 1.2 cells apart:
 * 18 steps (0.36s) up to 24x24, 13 on 26x26+, 12 on 30x30+, 10 on 36x36.
 */
export function spawnStepsForSize(size: number): number {
  if (size >= 36) return 10;
  if (size >= 30) return 12;
  if (size >= 26) return 13;
  return SIM_STEPS_PER_SPAWN;
}

/** Legacy v1-only finishing-flight 3.5x physics boost (v2 handles Final Harvest visually at 1x-normalized steps). */
function finishingFlight(state: GameState): boolean {
  return (
    state.timingVersion === 1 &&
    Boolean(activeLevel(state).campaignLayout) &&
    state.columns.every((column) => column.length === 0)
  );
}

export function collectorSpeedForState(state: GameState): number {
  const speed = collectorSpeedForSize(state.board.length);
  return finishingFlight(state) ? speed * 3.5 : speed;
}

const DIRECTIONS = [
  [0, 1],
  [1, 0],
  [-1, 0],
  [0, -1],
] as const;

/** Every board has one centered hive (twin hives were removed in December 2026). */
export function levelHasDualBarns(_level: Pick<Level, 'id' | 'board'>): boolean {
  return false;
}

export function homePoints(size: number, dual = false): Point[] {
  if (!dual) return [{ x: Math.floor(size / 2), y: size }];
  const inset = Math.max(2, Math.floor(size * 0.25));
  return [
    { x: inset, y: size },
    { x: Math.max(inset + 1, size - 1 - inset), y: size },
  ];
}

export function levelHomePoints(level: Pick<Level, 'id' | 'board'>): Point[] {
  return homePoints(level.board.length, levelHasDualBarns(level));
}

export function homePoint(size: number): Point {
  return homePoints(size, false)[0];
}

export interface Reach {
  size: number;
  paddedWidth: number;
  /** Shortest authoritative perimeter-road-first total steps (basket -> perimeter road -> shortest off-road segment -> tile), or -1 if blocked. */
  dist: Int32Array;
  /** Off-road steps from the perimeter road exit to the tile (1 = directly adjacent to perimeter road), or -1 if blocked. */
  offRoadDist: Int32Array;
  /** Padded-grid index of the adjacent passable cell from which the raccoon grabs each tile (-1 if unreachable). */
  approach: Int32Array;
  /** Padded-grid index of the perimeter road exit cell used to reach each tile (-1 if unreachable). */
  roadExit: Int32Array;
  /** Perimeter-road parent pointer on the `(size + 2) x (size + 2)` padded grid (`-1` at basket origins). */
  roadParent: Int32Array;
  /** Off-road parent pointer on the `(size + 2) x (size + 2)` padded grid (`-1` at perimeter road exit cells). */
  offParent: Int32Array;
}

export interface CollectorRouteBreakdown {
  roadEntry: Point;
  roadExit: Point;
  roadSegment: Point[];
  offRoadSegment: Point[];
  outboundRoute: Point[];
  returnRoute: Point[];
  roadSteps: number;
  offRoadSteps: number;
}

export function isPerimeterRoadPoint(pt: Point, size: number): boolean {
  return pt.x === -1 || pt.x === size || pt.y === -1 || pt.y === size;
}

/**
 * Splits an authoritative `Collector.path` into its perimeter-road segment, road exit,
 * off-road collection segment, and exact return route (for regression tests & dev overlay).
 */
export function inspectCollectorRoute(collector: Pick<Collector, 'path' | 'phase' | 'target'>, size: number): CollectorRouteBreakdown {
  const outboundRoute = collector.phase === 'returning' ? [...collector.path].reverse() : [...collector.path];
  const returnRoute = [...outboundRoute].reverse();
  let lastRoadIdx = 0;
  for (let i = 0; i < outboundRoute.length; i += 1) {
    if (isPerimeterRoadPoint(outboundRoute[i], size)) {
      lastRoadIdx = i;
    } else {
      break;
    }
  }
  const roadSegment = outboundRoute.slice(0, lastRoadIdx + 1);
  const offRoadSegment = outboundRoute.slice(lastRoadIdx);
  const roadEntry = outboundRoute[0] ?? homePoint(size);
  const roadExit = outboundRoute[lastRoadIdx] ?? roadEntry;
  return {
    roadEntry,
    roadExit,
    roadSegment,
    offRoadSegment,
    outboundRoute,
    returnRoute,
    roadSteps: Math.max(0, roadSegment.length - 1),
    offRoadSteps: Math.max(0, offRoadSegment.length - 1),
  };
}

const ROAD_NEIGHBORS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;

const PADDED_NEIGHBORS = [
  [0, 1],
  [-1, 0],
  [1, 0],
  [0, -1],
] as const;

/**
 * Authoritative perimeter-road-first routing:
 * 1. Computes shortest steps strictly around the 4-sided perimeter road from the picnic basket (`roadDist`, `roadParent`),
 *    preferring the left road on equidistant top-road ties (`viaLeft <= viaRight`).
 * 2. Runs a multi-source BFS seeded from ALL perimeter road cells (ordered by `roadDist` asc, left-to-right `px` asc,
 *    bottom-to-top `py` desc) into `EMPTY` interior cells ONLY.
 * 3. Every accessible `SOLID` cube picks the unobstructed approach with the SHORTEST off-road collection segment
 *    (`offRoadDist` min), breaking ties by perimeter road exit closest to the picnic basket (`roadDist` min), then
 *    left-to-right (`px` asc, `py` desc).
 *
 * Guarantees:
 * - The perimeter road remains the primary highway throughout the entire level (even at 95%+ cleared).
 * - Unobstructed cubes directly aligned with their nearest road edge receive a 100% straight perpendicular entry.
 * - Obstructed concave pockets remain accessible via shortest valid `EMPTY`-cell detour (never crossing occupied cubes).
 */
interface PerimeterRoadTemplate {
  paddedWidth: number;
  paddedTotal: number;
  roadDist: Int32Array;
  roadParent: Int32Array;
  roadSeeds: Int32Array;
}

const perimeterRoadCache = new Map<string, PerimeterRoadTemplate>();

function getPerimeterRoadTemplate(size: number, dual: boolean): PerimeterRoadTemplate {
  const key = `${size}:${dual ? 1 : 0}`;
  const cached = perimeterRoadCache.get(key);
  if (cached) return cached;

  const homes = homePoints(size, dual);
  const paddedWidth = size + 2;
  const paddedTotal = paddedWidth * paddedWidth;
  const isRoad = (px: number, py: number) =>
    px === 0 || px === paddedWidth - 1 || py === 0 || py === paddedWidth - 1;

  // Phase A: Perimeter road BFS from picnic basket(s)
  const roadDist = new Int32Array(paddedTotal).fill(-1);
  const roadParent = new Int32Array(paddedTotal).fill(-1);
  const roadQueue = new Int32Array(paddedTotal);
  let rHead = 0;
  let rTail = 0;

  for (let h = 0; h < homes.length; h += 1) {
    const startIdx = (size + 1) * paddedWidth + (homes[h].x + 1);
    if (roadDist[startIdx] < 0) {
      roadDist[startIdx] = 0;
      roadQueue[rTail++] = startIdx;
    }
  }

  while (rHead < rTail) {
    const u = roadQueue[rHead++];
    const ux = u % paddedWidth;
    const uy = (u - ux) / paddedWidth;
    const nextDist = roadDist[u] + 1;
    for (const [dx, dy] of ROAD_NEIGHBORS) {
      const vx = ux + dx;
      const vy = uy + dy;
      if (vx < 0 || vx >= paddedWidth || vy < 0 || vy >= paddedWidth) continue;
      if (!isRoad(vx, vy)) continue;
      const vIdx = vy * paddedWidth + vx;
      if (roadDist[vIdx] >= 0) continue;
      roadDist[vIdx] = nextDist;
      roadParent[vIdx] = u;
      roadQueue[rTail++] = vIdx;
    }
  }

  const seedList: number[] = [];
  for (let i = 0; i < rTail; i += 1) {
    seedList.push(roadQueue[i]);
  }
  seedList.sort((a, b) => {
    const dDiff = roadDist[a] - roadDist[b];
    if (dDiff !== 0) return dDiff;
    const ax = a % paddedWidth;
    const bx = b % paddedWidth;
    if (ax !== bx) return ax - bx;
    const ay = (a - ax) / paddedWidth;
    const by = (b - bx) / paddedWidth;
    return by - ay;
  });

  const template: PerimeterRoadTemplate = {
    paddedWidth,
    paddedTotal,
    roadDist,
    roadParent,
    roadSeeds: Int32Array.from(seedList),
  };
  perimeterRoadCache.set(key, template);
  return template;
}

export function computeReach(board: Tile[][], dual = false): Reach {
  const size = board.length;
  const { paddedWidth, paddedTotal, roadDist, roadParent, roadSeeds } = getPerimeterRoadTemplate(size, dual);

  // Phase B: Multi-source BFS from all perimeter road cells into EMPTY interior cells

  const offDist = new Int32Array(paddedTotal).fill(-1);
  const offParent = new Int32Array(paddedTotal).fill(-1);
  const exitRoad = new Int32Array(paddedTotal).fill(-1);
  const offQueue = new Int32Array(paddedTotal);
  let oHead = 0;
  let oTail = 0;

  for (let i = 0; i < roadSeeds.length; i += 1) {
    const rIdx = roadSeeds[i];
    offDist[rIdx] = 0;
    offParent[rIdx] = -1;
    exitRoad[rIdx] = rIdx;
    offQueue[oTail++] = rIdx;
  }

  while (oHead < oTail) {
    const u = offQueue[oHead++];
    const ux = u % paddedWidth;
    const uy = (u - ux) / paddedWidth;
    const nextOff = offDist[u] + 1;
    const uExit = exitRoad[u];

    for (const [dx, dy] of PADDED_NEIGHBORS) {
      const vx = ux + dx;
      const vy = uy + dy;
      if (vx <= 0 || vx >= paddedWidth - 1 || vy <= 0 || vy >= paddedWidth - 1) continue;
      if (board[vy - 1][vx - 1].state !== 'EMPTY') continue;
      const vIdx = vy * paddedWidth + vx;
      if (offDist[vIdx] >= 0) continue;
      offDist[vIdx] = nextOff;
      offParent[vIdx] = u;
      exitRoad[vIdx] = uExit;
      offQueue[oTail++] = vIdx;
    }
  }

  // Phase C: Assign each SOLID tile its shortest-off-road approach from the perimeter road
  const total = size * size;
  const dist = new Int32Array(total).fill(-1);
  const tileOffRoadDist = new Int32Array(total).fill(-1);
  const approach = new Int32Array(total).fill(-1);
  const tileRoadExit = new Int32Array(total).fill(-1);

  for (let ty = 0; ty < size; ty += 1) {
    for (let tx = 0; tx < size; tx += 1) {
      if (board[ty][tx].state !== 'SOLID') continue;
      const px = tx + 1;
      const py = ty + 1;
      let bestN = -1;
      let bestOff = Number.POSITIVE_INFINITY;
      let bestRoad = Number.POSITIVE_INFINITY;
      let bestExitX = Number.POSITIVE_INFINITY;
      let bestExitY = -1;

      for (const [dx, dy] of PADDED_NEIGHBORS) {
        const nx = px + dx;
        const ny = py + dy;
        const nIdx = ny * paddedWidth + nx;
        const od = offDist[nIdx];
        if (od < 0) continue;
        const ex = exitRoad[nIdx];
        if (ex < 0) continue;
        const rd = roadDist[ex];
        if (rd < 0) continue;
        const exX = ex % paddedWidth;
        const exY = (ex - exX) / paddedWidth;
        const better =
          od < bestOff ||
          (od === bestOff && rd < bestRoad) ||
          (od === bestOff && rd === bestRoad && exX < bestExitX) ||
          (od === bestOff && rd === bestRoad && exX === bestExitX && exY > bestExitY);
        if (better) {
          bestOff = od;
          bestRoad = rd;
          bestExitX = exX;
          bestExitY = exY;
          bestN = nIdx;
        }
      }

      if (bestN >= 0) {
        const idx = ty * size + tx;
        const ex = exitRoad[bestN];
        dist[idx] = bestRoad + bestOff + 1;
        tileOffRoadDist[idx] = bestOff + 1;
        approach[idx] = bestN;
        tileRoadExit[idx] = ex;
      }
    }
  }

  return {
    size,
    paddedWidth,
    dist,
    offRoadDist: tileOffRoadDist,
    approach,
    roadExit: tileRoadExit,
    roadParent,
    offParent,
  };
}

export function bestApproach(reach: Reach, target: Point): number {
  if (target.x < 0 || target.y < 0 || target.x >= reach.size || target.y >= reach.size) return -1;
  const idx = target.y * reach.size + target.x;
  return reach.dist[idx] >= 0 ? idx : -1;
}

export function pathTo(reach: Reach, target: Point): Point[] | null {
  const idx = bestApproach(reach, target);
  if (idx < 0) return null;
  const { paddedWidth, approach, roadExit, roadParent, offParent } = reach;
  const toPoint = (pIdx: number): Point => {
    const px = pIdx % paddedWidth;
    const py = (pIdx - px) / paddedWidth;
    return { x: px - 1, y: py - 1 };
  };

  // Off-road cells from exit -> approach (excluding the exit cell itself, which comes from the road segment)
  const offSegment: Point[] = [];
  let cur = approach[idx];
  const exit = roadExit[idx];
  while (cur >= 0 && cur !== exit) {
    offSegment.push(toPoint(cur));
    cur = offParent[cur];
  }
  offSegment.reverse();

  // Perimeter road cells from picnic basket -> exit
  const roadSegment: Point[] = [];
  let rCur = exit;
  while (rCur >= 0) {
    roadSegment.push(toPoint(rCur));
    rCur = roadParent[rCur];
  }
  roadSegment.reverse();

  return [...roadSegment, ...offSegment, { x: target.x, y: target.y }];
}

function hasClearedNeighbor(board: Tile[][], x: number, y: number): boolean {
  const size = board.length;
  for (const [dx, dy] of DIRECTIONS) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx >= 0 && nx < size && ny >= 0 && ny < size && board[ny][nx].state === 'EMPTY') return true;
  }
  return false;
}

export function refreshAccessibility(
  board: Tile[][],
  dual = false,
  boardCovers?: ReadonlyArray<BoardCover>,
): Tile[][] {
  const reach = computeReach(board, dual);
  const pollenNeeded = remainingPollen(board);
  const lockedCovers = boardCovers?.length ? boardCovers.filter((cover) => !cover.unlocked) : null;
  const hasCoversField = Boolean(boardCovers && boardCovers.length > 0);
  return board.map((row, r) =>
    row.map((tile, c) => {
      const isSealed = tile.seal ? pollenNeeded > 0 : undefined;
      const isCovered = hasCoversField
        ? Boolean(lockedCovers && lockedCovers.some((cover) => cellInsideCoverRect(cover.rect, r, c)))
        : undefined;
      const isAccessible =
        tile.state === 'SOLID' && !isSealed && !isCovered && bestApproach(reach, { x: c, y: r }) >= 0;
      const shouldReveal =
        Boolean(tile.isHidden) && (tile.state !== 'SOLID' || isAccessible || hasClearedNeighbor(board, c, r));
      const nextHidden = shouldReveal ? false : tile.isHidden;
      const collectKey = Boolean(tile.keyId) && (tile.state !== 'SOLID' || isAccessible);
      const nextKeyId = collectKey ? undefined : tile.keyId;
      const nextKeyHex = collectKey ? undefined : tile.keyHex;
      if (
        tile.isAccessible === isAccessible &&
        tile.isHidden === nextHidden &&
        tile.isSealed === isSealed &&
        tile.isCovered === isCovered &&
        tile.keyId === nextKeyId
      ) {
        return tile;
      }
      return {
        ...tile,
        isAccessible,
        isHidden: nextHidden,
        isSealed,
        ...(isCovered !== undefined ? { isCovered } : {}),
        keyId: nextKeyId,
        keyHex: nextKeyHex,
      };
    }),
  );
}

export function remainingPollen(board: Tile[][]): number {
  let count = 0;
  for (const row of board) for (const tile of row) if (tile.pollen && tile.state !== 'EMPTY') count += 1;
  return count;
}

export function remainingKeys(board: Tile[][]): Set<string> {
  const ids = new Set<string>();
  for (const row of board) {
    for (const tile of row) {
      if (tile.keyId && tile.state !== 'EMPTY') ids.add(tile.keyId);
    }
  }
  return ids;
}

export function remainingKeyCount(board: Tile[][]): number {
  return remainingKeys(board).size;
}

export function isBlockKeyLocked(block: SupplyBlock | undefined, lockedKeys: Set<string>): boolean {
  return Boolean(block?.lockKeyId && lockedKeys.has(block.lockKeyId));
}

export interface KeyLockGraphValidationResult {
  valid: boolean;
  keyIds: string[];
  lockIds: string[];
  orphanedLocks: string[];
  unmatchedKeys: string[];
  duplicateKeys: string[];
  duplicateLocks: string[];
  directCycles: string[];
  transitiveCycles: string[][];
}

/**
 * Project 7 static + dynamic Key & Lock dependency-graph validator:
 * 1. Verifies 1-to-1 integrity: every tray `lockKeyId` has a unique matching board `keyId` (zero orphans,
 *    zero unmatched keys, zero duplicate IDs).
 * 2. Detects direct self-cycles (`Lock A -> Key A`) where collecting `Key A` requires dispatching `Lock A`.
 * 3. Detects transitive multi-lock cycles (`Lock A -> Key B -> Lock B -> Key A`) via topological unlockability
 *    fixed-point reachability over the real puzzle settlement rules.
 */
export function validateKeyLockGraph(
  level: Level,
  columns: SupplyBlock[][],
  nodeBudgetPerKey = 4000,
): KeyLockGraphValidationResult {
  const board0 = freshBoard(level);
  const dual = levelHasDualBarns(level);
  const taper = Boolean(level.campaignLayout);
  const cols0 = normalizeColumns(columns, taper);

  const keyCounts = new Map<string, number>();
  for (const row of board0) {
    for (const tile of row) {
      if (tile.keyId && tile.state !== 'EMPTY') {
        keyCounts.set(tile.keyId, (keyCounts.get(tile.keyId) ?? 0) + 1);
      }
    }
  }

  const lockCounts = new Map<string, number>();
  for (const col of cols0) {
    for (const block of col) {
      if (block.lockKeyId) {
        lockCounts.set(block.lockKeyId, (lockCounts.get(block.lockKeyId) ?? 0) + 1);
      }
    }
  }

  const keyIds = [...keyCounts.keys()].sort();
  const lockIds = [...lockCounts.keys()].sort();
  const duplicateKeys = keyIds.filter((id) => (keyCounts.get(id) ?? 0) > 1);
  const duplicateLocks = lockIds.filter((id) => (lockCounts.get(id) ?? 0) > 1);
  const orphanedLocks = lockIds.filter((id) => !keyCounts.has(id));
  const unmatchedKeys = keyIds.filter((id) => !lockCounts.has(id));

  const directCycles: string[] = [];
  const transitiveCycles: string[][] = [];

  if (lockIds.length === 0 || orphanedLocks.length > 0 || unmatchedKeys.length > 0 || duplicateKeys.length > 0 || duplicateLocks.length > 0) {
    return {
      valid:
        orphanedLocks.length === 0 &&
        unmatchedKeys.length === 0 &&
        duplicateKeys.length === 0 &&
        duplicateLocks.length === 0,
      keyIds,
      lockIds,
      orphanedLocks,
      unmatchedKeys,
      duplicateKeys,
      duplicateLocks,
      directCycles,
      transitiveCycles,
    };
  }

  // Reachability search: can legal unlocked moves expose & collect `targetKeyId` while `blockedLocks` stay frozen?
  const canCollectKeyWhileLocked = (targetKeyId: string, blockedLocks: ReadonlySet<string>): boolean => {
    const visited = new Set<string>();
    let nodes = 0;
    const dfs = (
      board: Tile[][],
      currentCols: SupplyBlock[][],
      slots: PlanSlot[],
      covers?: BoardCover[],
    ): boolean => {
      if (!remainingKeys(board).has(targetKeyId)) return true;
      if (slots.length >= SLOT_COUNT) return false;
      if (nodes >= nodeBudgetPerKey) return false;
      nodes += 1;

      const colKey = currentCols.map((c) => c.map((b) => b.id).join('.')).join('/');
      const slotKey = slots.map((s) => `${s.colorId}:${s.remaining}`).sort().join(',');
      const covTag = covers?.length ? `|cov:${coverStateSignature(covers)}` : '';
      const stateKey = `${colKey}|${slotKey}${covTag}`;
      if (visited.has(stateKey)) return false;
      visited.add(stateKey);

      const awaitingPollen = Boolean(level.campaignLayout?.pollination?.cache) && remainingPollen(board) > 0;
      const lockedSet = new Set<string>(blockedLocks);
      const reachable = reachableColors(board);
      const options = currentCols
        .map((_, idx) => idx)
        .filter((idx) => takeTopChoice(currentCols, idx, SLOT_COUNT, slots.length, taper, awaitingPollen, lockedSet) !== null)
        .sort((a, b) => Number(reachable.has(currentCols[b][0].colorId)) - Number(reachable.has(currentCols[a][0].colorId)));

      for (const idx of options) {
        const move = takeTopChoice(currentCols, idx, SLOT_COUNT, slots.length, taper, awaitingPollen, lockedSet);
        if (!move) continue;
        const added = move.taken.map((item) => ({ colorId: item.colorId, remaining: item.count }));
        const next = settle(board, [...slots, ...added], dual, covers, level.palette);
        if (dfs(next.board, move.columns, next.slots, next.boardCovers)) return true;
      }
      return false;
    };

    const initialCovers = cloneInitialBoardCovers(level.campaignLayout?.boardCovers);
    return dfs(board0, cols0, [], initialCovers);
  };

  // 1. Direct cycle detection (`Lock A -> Key A` even if all other locks were freely open)
  for (const lockId of lockIds) {
    if (!canCollectKeyWhileLocked(lockId, new Set([lockId]))) {
      directCycles.push(lockId);
    }
  }

  // 2. Topological unlockability / transitive cycle detection (`Lock A -> Key B -> Lock B -> Key A`)
  const stillLocked = new Set<string>(lockIds);
  for (;;) {
    const unlockedThisPass: string[] = [];
    for (const lockId of stillLocked) {
      if (canCollectKeyWhileLocked(lockId, stillLocked)) {
        unlockedThisPass.push(lockId);
      }
    }
    if (unlockedThisPass.length === 0) break;
    for (const id of unlockedThisPass) stillLocked.delete(id);
  }

  if (stillLocked.size > 0) {
    const remainingNonDirect = [...stillLocked].filter((id) => !directCycles.includes(id)).sort();
    if (remainingNonDirect.length >= 2) {
      transitiveCycles.push(remainingNonDirect);
    } else if (remainingNonDirect.length === 1) {
      directCycles.push(remainingNonDirect[0]);
    }
  }

  return {
    valid:
      orphanedLocks.length === 0 &&
      unmatchedKeys.length === 0 &&
      duplicateKeys.length === 0 &&
      duplicateLocks.length === 0 &&
      directCycles.length === 0 &&
      transitiveCycles.length === 0,
    keyIds,
    lockIds,
    orphanedLocks,
    unmatchedKeys,
    duplicateKeys,
    duplicateLocks,
    directCycles,
    transitiveCycles,
  };
}

function seedHiddenBoardTiles(board: Tile[][], rate: number, seed: number): Tile[][] {
  if (rate <= 0) return board;
  const size = board.length;
  const eligible: Point[] = [];
  for (let r = 0; r < size - 1; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const tile = board[r][c];
      if (tile.state !== 'SOLID' || tile.isAccessible || tile.seal || tile.isCovered || tile.pollen || tile.keyId || tile.frostHealth) continue;
      if (hasClearedNeighbor(board, c, r)) continue;
      eligible.push({ x: c, y: r });
    }
  }
  const targetCount = Math.min(eligible.length, Math.max(2, Math.round(eligible.length * rate)));
  if (targetCount < 2) return board;
  const eligibleSet = new Set(eligible.map((p) => p.y * size + p.x));
  const hiddenSet = new Set<number>();
  const random = seededRandom(seed ^ 0x27d4eb2d);
  // Stamp small 2x2 / cross clusters so "?" pixels read as cohesive mystery patches on the picture.
  for (let guard = 0; guard < eligible.length * 3 && hiddenSet.size < targetCount; guard += 1) {
    const anchor = eligible[Math.floor(random() * eligible.length)];
    for (const [dx, dy] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ]) {
      if (hiddenSet.size >= targetCount) break;
      const key = (anchor.y + dy) * size + (anchor.x + dx);
      if (eligibleSet.has(key)) hiddenSet.add(key);
    }
  }
  if (hiddenSet.size === 0) return board;
  return board.map((row, r) =>
    row.map((tile, c) => (hiddenSet.has(r * size + c) ? { ...tile, isHidden: true } : tile)),
  );
}

function freshBoard(level: Level, withHidden = true, boardCovers?: ReadonlyArray<BoardCover>): Tile[][] {
  const dual = levelHasDualBarns(level);
  const size = level.board.length;
  const objective = level.campaignLayout?.pollination;
  const flowers = new Set(objective?.flowers.map(({ x, y }) => y * size + x));
  const region = new Set(objective?.region.map(({ x, y }) => y * size + x));
  const keyMap = new Map<number, BoardKeySpec>();
  for (const k of level.campaignLayout?.keys ?? []) {
    keyMap.set(k.y * size + k.x, k);
  }
  const frozenSet = new Set<number>();
  for (const pt of level.campaignLayout?.frozen ?? []) {
    frozenSet.add(pt.y * size + pt.x);
  }
  const initialCovers = boardCovers ?? cloneInitialBoardCovers(level.campaignLayout?.boardCovers);
  const base = refreshAccessibility(
    level.board.map((row, y) =>
      row.map((colorId, x) => {
        const idx = y * size + x;
        const keySpec = keyMap.get(idx);
        const isFlower = flowers.has(idx);
        const isSeal = region.has(idx);
        const isFrozen = colorId > 0 && frozenSet.has(idx) && !isFlower && !isSeal && !keySpec;
        return {
          colorId,
          state: colorId === 0 ? ('EMPTY' as const) : ('SOLID' as const),
          isAccessible: false,
          ...(isFlower ? { pollen: true } : {}),
          ...(isSeal ? { seal: true } : {}),
          ...(keySpec && colorId > 0 ? { keyId: keySpec.id, keyHex: keySpec.hex } : {}),
          ...(isFrozen ? { frostHealth: 2 as const } : {}),
        };
      }),
    ),
    dual,
    initialCovers,
  );
  if (!withHidden || !(level.difficulty.hiddenTileRate && level.difficulty.hiddenTileRate > 0)) return base;
  return seedHiddenBoardTiles(base, level.difficulty.hiddenTileRate, level.difficulty.seed);
}

/**
 * Project 8 LOCKED FROZEN TILE UNIT RULE:
 * - Empty tile = 0 units
 * - Normal or cracked frozen tile (`frostHealth: undefined | 1`) = 1 raccoon unit
 * - Intact frozen tile (`frostHealth: 2`) = 2 raccoon units (1 to crack frost + 1 to collect)
 */
export function tileWorkUnits(tile: Pick<Tile, 'state' | 'frostHealth'>): number {
  if (tile.state === 'EMPTY') return 0;
  return tile.frostHealth === 2 ? 2 : 1;
}

export function totalRemainingWorkUnits(board: Tile[][]): number {
  let total = 0;
  for (const row of board) {
    for (const tile of row) {
      total += tileWorkUnits(tile);
    }
  }
  return total;
}

export function remainingFrozenCount(board: Tile[][]): number {
  let count = 0;
  for (const row of board) {
    for (const tile of row) {
      if (tile.state !== 'EMPTY' && tile.frostHealth === 2) count += 1;
    }
  }
  return count;
}

export function hasFrozenTiles(level: Level): boolean {
  return Boolean(level.campaignLayout?.frozen?.length);
}

function expectedColorUnits(level: Level): Map<number, number> {
  const counts = new Map<number, number>();
  const initialBoard = freshBoard(level, false);
  for (const row of initialBoard) {
    for (const tile of row) {
      if (tile.colorId > 0 && tile.state !== 'EMPTY') {
        counts.set(tile.colorId, (counts.get(tile.colorId) ?? 0) + tileWorkUnits(tile));
      }
    }
  }
  return counts;
}

function emitBlocks(level: Level, difficulty: Difficulty): SupplyBlock[] {
  const { minBlock, maxBlock, layerSpan } = difficulty;
  const dual = levelHasDualBarns(level);
  let covers = cloneInitialBoardCovers(level.campaignLayout?.boardCovers);
  let board = freshBoard(level, false, covers);
  const ordered: SupplyBlock[] = [];
  const pending = new Map<number, { count: number; age: number }>();
  let serial = 0;

  const emit = (colorId: number, total: number) => {
    const chunks = Math.ceil(total / maxBlock);
    for (let chunk = 0; chunk < chunks; chunk += 1) {
      const count = Math.floor(total / chunks) + (chunk < total % chunks ? 1 : 0);
      serial += 1;
      ordered.push({ id: `level-${level.id}-block-${serial}`, colorId, count, isMystery: false });
    }
  };

  while (board.some((row) => row.some((tile) => tile.state === 'SOLID'))) {
    const frontier: Point[] = [];
    board.forEach((row, r) =>
      row.forEach((tile, c) => {
        if (tile.state === 'SOLID' && tile.isAccessible) frontier.push({ x: c, y: r });
      }),
    );
    if (frontier.length === 0) throw new Error(`Reverse-peel builder stalled on level ${level.id}.`);

    frontier.forEach(({ x, y }) => {
      const colorId = board[y][x].colorId;
      const entry = pending.get(colorId) ?? { count: 0, age: 0 };
      entry.count += 1;
      pending.set(colorId, entry);
    });

    // A color accumulates across up to `layerSpan` layers before being dealt. Wider spans make
    // blocks that include buried tiles, so they park in a slot longer and squeeze the player.
    const entries = [...pending.entries()].sort((a, b) => b[1].age - a[1].age);
    for (const [colorId, entry] of entries) {
      if ((entry.count >= minBlock && entry.age >= layerSpan - 1) || entry.age >= layerSpan || entry.count >= maxBlock) {
        emit(colorId, entry.count);
        pending.delete(colorId);
      } else {
        entry.age += 1;
      }
    }

    const peeled = new Set(frontier.map(({ x, y }) => y * board.length + x));
    const clearedByColor = new Map<number, number>();
    const nextBoard = board.map((row, r) =>
      row.map((tile, c) => {
        if (!peeled.has(r * board.length + c)) return tile;
        // Project 8: first hit cracks intact frost (2 -> 1) and keeps the tile SOLID blocking tiles behind it;
        // second hit clears the thawed tile cleanly to EMPTY.
        if (tile.frostHealth === 2) {
          return { ...tile, frostHealth: 1 as const };
        }
        clearedByColor.set(tile.colorId, (clearedByColor.get(tile.colorId) ?? 0) + 1);
        return { ...tile, state: 'EMPTY' as const, isAccessible: false, frostHealth: undefined };
      }),
    );
    covers = applyCollectedCubesToCovers(covers, clearedByColor, level.palette);
    board = refreshAccessibility(nextBoard, dual, covers);
  }
  for (const [colorId, entry] of pending) emit(colorId, entry.count);

  // Eliminate 1–5 tile "crumb" blocks on campaign levels by folding tiny remainders into the nearest
  // same-color crate so every tap feels juicy and substantial while preserving exact color conservation.
  if (level.campaignLayout) {
    const minCrumb = 6;
    for (let i = ordered.length - 1; i >= 0; i -= 1) {
      if (ordered[i].count >= minCrumb) continue;
      const colorId = ordered[i].colorId;
      let targetIdx = -1;
      for (let j = i - 1; j >= 0; j -= 1) {
        if (ordered[j].colorId === colorId) {
          targetIdx = j;
          break;
        }
      }
      if (targetIdx < 0) {
        for (let j = i + 1; j < ordered.length; j += 1) {
          if (ordered[j].colorId === colorId) {
            targetIdx = j;
            break;
          }
        }
      }
      if (targetIdx >= 0) {
        ordered[targetIdx] = { ...ordered[targetIdx], count: ordered[targetIdx].count + ordered[i].count };
        ordered.splice(i, 1);
      }
    }
  }

  const expected = expectedColorUnits(level);
  const actual = new Map<number, number>();
  ordered.forEach((block) => actual.set(block.colorId, (actual.get(block.colorId) ?? 0) + block.count));
  for (const [colorId, count] of expected) {
    if (actual.get(colorId) !== count) {
      throw new Error(`Reverse-peel count mismatch for color ${colorId} on level ${level.id}.`);
    }
  }
  return ordered;
}

export function seededRandom(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) | 0;
    let v = Math.imul(t ^ (t >>> 15), 1 | t);
    v = (v + Math.imul(v ^ (v >>> 7), 61 | v)) ^ v;
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
  };
}

// Pulls some blocks ahead of solve order so the reachable colors are no longer always on top.
function scrambleOrder(order: SupplyBlock[], difficulty: Difficulty, random: () => number): SupplyBlock[] {
  const result = order.slice();
  for (let i = 1; i < result.length; i += 1) {
    if (random() >= difficulty.scrambleRate) continue;
    const target = Math.max(0, i - 1 - Math.floor(random() * difficulty.scramble));
    const [block] = result.splice(i, 1);
    result.splice(target, 0, block);
  }
  // Traps: a deep-layer box pulled far forward. It parks in a slot until its color surfaces, so it only
  // hurts players who send it early. Scales to small trays so early boards get real decisions too.
  const minTrayForTraps = 5;
  for (let trap = 0; trap < difficulty.traps && result.length >= minTrayForTraps; trap += 1) {
    const deepest = Math.max(2, Math.floor(result.length * 0.4));
    const from = deepest + Math.floor(random() * (result.length - deepest));
    const reach = Math.max(2, Math.min(16, Math.floor(result.length / 2)));
    const to = Math.max(0, from - Math.max(2, Math.floor(reach / 2)) - Math.floor(random() * reach));
    const [block] = result.splice(from, 1);
    result.splice(to, 0, block);
  }
  return result;
}

function deal(order: SupplyBlock[], count: number): SupplyBlock[][] {
  const columns = Array.from({ length: Math.max(3, Math.min(5, count)) }, () => [] as SupplyBlock[]);
  order.forEach((block, index) => columns[index % columns.length].push(block));
  return columns;
}

/**
 * Deals crates into columns with organic varied heights (Colony Flow style), so each column holds a
 * different number of crates and the tray naturally narrows down from 4/5 -> 3 -> 2 -> 1 at the end.
 */
function dealVaried(order: SupplyBlock[], count: number, random: () => number): SupplyBlock[][] {
  const width = Math.max(3, Math.min(5, count));
  if (order.length <= width * 2) return deal(order, width);
  const columns = Array.from({ length: width }, () => [] as SupplyBlock[]);
  // Asymmetric height profile (e.g. shorter outer columns, taller varied inner columns) rotated by seed.
  const baseWeights =
    width === 5 ? [0.72, 1.08, 1.32, 1.12, 0.76] : width === 4 ? [0.74, 1.22, 1.26, 0.78] : [0.8, 1.3, 0.9];
  const shift = Math.floor(random() * width);
  const weights = baseWeights.map((_, idx) => baseWeights[(idx + shift) % width]);
  const weightSum = weights.reduce((a, b) => a + b, 0);
  const caps = weights.map((w) => Math.max(2, Math.round((order.length * w) / weightSum)));
  let diff = order.length - caps.reduce((a, b) => a + b, 0);
  let cursor = 0;
  while (diff !== 0) {
    const idx = cursor % width;
    if (diff > 0) {
      caps[idx] += 1;
      diff -= 1;
    } else if (caps[idx] > 2) {
      caps[idx] -= 1;
      diff += 1;
    }
    cursor += 1;
  }
  // Fill row-by-row across columns that still have capacity so solve order stays front-loaded while heights vary.
  let colCursor = 0;
  for (const block of order) {
    for (let guard = 0; guard < width; guard += 1) {
      const c = (colCursor + guard) % width;
      if (columns[c].length < caps[c]) {
        columns[c].push(block);
        colCursor = (c + 1) % width;
        break;
      }
    }
  }
  return columns;
}

/* ---------- abstract model: used to prove solvability and to measure difficulty ---------- */

export interface PlanSlot {
  colorId: number;
  remaining: number;
}

function boardCleared(board: Tile[][]): boolean {
  return board.every((row) => row.every((tile) => tile.state === 'EMPTY'));
}

export function reachableColors(board: Tile[][]): Set<number> {
  const colors = new Set<number>();
  board.forEach((row) => row.forEach((tile) => tile.state === 'SOLID' && tile.isAccessible && colors.add(tile.colorId)));
  return colors;
}

// Runs every holding slot to a standstill: the result of placing a block and waiting for the crews.
export function settle(
  board: Tile[][],
  slots: PlanSlot[],
  dual = false,
  boardCovers?: BoardCover[],
  palette?: Record<number, string>,
): { board: Tile[][]; slots: PlanSlot[]; boardCovers?: BoardCover[] } {
  let current = board;
  let currentCovers = boardCovers;
  let active = slots.map((slot) => ({ ...slot }));
  for (;;) {
    const reach = computeReach(current, dual);
    let next: Tile[][] | null = null;
    const collectedByColor = new Map<number, number>();
    for (const slot of active) {
      const candidates: { x: number; y: number; d: number }[] = [];
      current.forEach((row, r) =>
        row.forEach((tile, c) => {
          if (tile.colorId !== slot.colorId || tile.state !== 'SOLID' || !tile.isAccessible) return;
          if (next && next[r][c].state === 'EMPTY') return;
          const approach = bestApproach(reach, { x: c, y: r });
          if (approach >= 0) candidates.push({ x: c, y: r, d: reach.dist[approach] });
        }),
      );
      if (candidates.length === 0) continue;
      candidates.sort((a, b) => a.d - b.d || b.y - a.y || a.x - b.x);
      const take = candidates.slice(0, slot.remaining);
      const grid: Tile[][] = next ?? current.map((row) => row.slice());
      next = grid;
      take.forEach(({ x, y }) => {
        const hit = grid[y][x];
        if (hit.frostHealth === 2) {
          // Project 8: cracking intact frost consumes 1 unit and leaves the thawed tile SOLID (frostHealth: 1).
          grid[y][x] = { ...hit, frostHealth: 1 as const, isHidden: false };
        } else {
          grid[y][x] = { ...hit, state: 'EMPTY', isAccessible: false, isHidden: false, frostHealth: undefined };
          collectedByColor.set(hit.colorId, (collectedByColor.get(hit.colorId) ?? 0) + 1);
        }
      });
      slot.remaining -= take.length;
    }
    active = active.filter((slot) => slot.remaining > 0);
    if (!next) return { board: current, slots: active, ...(currentCovers ? { boardCovers: currentCovers } : {}) };
    currentCovers = applyCollectedCubesToCovers(currentCovers, collectedByColor, palette);
    current = refreshAccessibility(next, dual, currentCovers);
  }
}

/** Shifts non-empty columns left so empty columns collect on the right near the end of a level. */
function repackColumns(columns: SupplyBlock[][]): SupplyBlock[][] {
  const nonEmpty = columns.filter((col) => col.length > 0);
  if (nonEmpty.length === columns.length) return columns;
  if (columns.slice(0, nonEmpty.length).every((col) => col.length > 0)) return columns;
  const emptyCount = columns.length - nonEmpty.length;
  return [...nonEmpty, ...Array.from({ length: emptyCount }, () => [] as SupplyBlock[])];
}

function stageQueueTail(columns: SupplyBlock[][], _enabled: boolean): SupplyBlock[][] {
  // Let columns drain naturally and narrow down (4 -> 3 -> 2 -> 1) without forcibly re-spreading the tail.
  return repackColumns(columns);
}

/** Prevents soft-locks when only legacy passive locked top-row crates remain across non-empty columns. */
function ensurePlayableLocks(columns: SupplyBlock[][]): SupplyBlock[][] {
  const nonEmpty = columns.filter((col) => col.length > 0);
  if (
    nonEmpty.length === 0 ||
    nonEmpty.some((col) => !col[0].isLocked && !col[0].pollenCache && !col[0].lockKeyId)
  ) {
    return columns;
  }
  return columns.map((col) => (col[0]?.isLocked ? [{ ...col[0], isLocked: false }, ...col.slice(1)] : col));
}

/** Strips linkId from any box whose hitched partner is no longer in the queue. */
function stripOrphanHitches(columns: SupplyBlock[][]): SupplyBlock[][] {
  const counts = new Map<string, number>();
  columns.forEach((column) =>
    column.forEach((block) => {
      if (block.linkId) counts.set(block.linkId, (counts.get(block.linkId) ?? 0) + 1);
    }),
  );
  let changed = false;
  const cleaned = columns.map((column) =>
    column.map((block) => {
      if (!block.linkId || (counts.get(block.linkId) ?? 0) >= 2) return block;
      changed = true;
      return { ...block, linkId: undefined };
    }),
  );
  return changed ? cleaned : columns;
}

export function normalizeColumns(columns: SupplyBlock[][], taper = false): SupplyBlock[][] {
  return ensurePlayableLocks(stageQueueTail(stripOrphanHitches(columns), taper));
}

export function supplyBundleSize(columns: SupplyBlock[][], block: SupplyBlock): number {
  if (!block.linkId) return 1;
  let count = 0;
  for (const column of columns) for (const item of column) if (item.linkId === block.linkId) count += 1;
  return count;
}

/**
 * Picks the top box of `columnIndex` and any other crates in its bundle.
 * Returns null if the box is padlocked or there aren't enough free holding slots for the selection.
 */
export function takeTopChoice(
  columns: SupplyBlock[][],
  columnIndex: number,
  slotLimit: number,
  occupiedSlots: number,
  taper = false,
  awaitingPollen = false,
  lockedKeys: Set<string> = new Set(),
): { columns: SupplyBlock[][]; taken: SupplyBlock[] } | null {
  const block = columns[columnIndex]?.[0];
  if (
    !block ||
    block.isLocked ||
    (block.pollenCache && awaitingPollen) ||
    isBlockKeyLocked(block, lockedKeys)
  ) {
    return null;
  }
  const partners = block.linkId
    ? columns.flat().filter((item) => item.linkId === block.linkId && item.id !== block.id)
    : [];
  const taken = [block, ...partners];
  if (taken.some((item) => isBlockKeyLocked(item, lockedKeys))) return null;
  if (occupiedSlots + taken.length > slotLimit) return null;
  const drop = new Set(taken.map((item) => item.id));
  const popped = columns.map((col) => {
    const top = col[0];
    if (!col.some((item) => drop.has(item.id)) && !top?.isLocked) return col;
    const topRemoved = Boolean(top && drop.has(top.id));
    // A dispatch releases only legacy passive locks that were already exposed in other columns.
    const unlocked = top?.isLocked && !drop.has(top.id) ? [{ ...top, isLocked: false }, ...col.slice(1)] : col;
    const remaining = unlocked.filter((item) => !drop.has(item.id));
    // Project 6: on modern campaign boards (taper/boardVersion 2), uncovering a Mystery Basket
    // behind a cleared piece reveals its true color smoothly at row 0. Legacy v1/Showdown boards keep v1 parity.
    if (taper && topRemoved && remaining[0]?.isMystery) {
      return [{ ...remaining[0], isMystery: false }, ...remaining.slice(1)];
    }
    return remaining;
  });
  return { columns: normalizeColumns(popped, taper), taken };
}

// Depth-first search for a winning pick order. Returns the column picks, or null if none was found.
export type SolverSolvabilityStatus = 'solved_booster_free' | 'unverified_timeout' | 'unsolvable';
export type HumanSolvabilityStatus = 'human_solvable' | 'blind_guess_risk' | 'unverified_timeout' | 'unsolvable';

export interface DetailedSolveResult {
  status: SolverSolvabilityStatus;
  picks: number[] | null;
  nodesVisited: number;
  timedOut: boolean;
}

export interface HumanSolveResult {
  status: HumanSolvabilityStatus;
  picks: number[] | null;
  nodesVisited: number;
  blindGuessChoices: number;
}

export interface LevelIntelligenceMetrics {
  openingMoves: number;
  peakSlots: number;
  slotCapacity: number;
  peakHoldingSlotPressure: number;
  forcedMoveCount: number;
  totalMoves: number;
  forcedMoveRatio: number;
  meaningfulDecisionCount: number;
  suboptimalRecoveryDifficulty: 'forgiving' | 'moderate' | 'punishing';
  estimatedDurationBand: string;
}

/**
 * Honest booster-free solver distinguishing solved boards, budget timeouts (`unverified_timeout`),
 * and exhaustively unsolvable boards (`unsolvable`). Never classifies a timeout as solved.
 */
export function solveQueueDetailed(
  level: Level,
  columns: SupplyBlock[][],
  nodeBudget = 20000,
): DetailedSolveResult {
  const dual = levelHasDualBarns(level);
  const taper = Boolean(level.campaignLayout);
  const failed = new Set<string>();
  const picks: number[] = [];
  let nodes = 0;
  let timedOut = false;

  const search = (
    board: Tile[][],
    currentCols: SupplyBlock[][],
    slots: PlanSlot[],
    covers?: BoardCover[],
  ): boolean => {
    if (boardCleared(board)) return true;
    if (slots.length >= SLOT_COUNT) return false;
    if (nodes >= nodeBudget) {
      timedOut = true;
      return false;
    }
    nodes += 1;
    const lockedKeys = remainingKeys(board);
    const colKey = currentCols
      .map((col) => col.map((b) => (b.isLocked ? `${b.id}!` : b.id)).join('.'))
      .join('/');
    const keyTag = lockedKeys.size > 0 ? `|k:${[...lockedKeys].sort().join(',')}` : '';
    const covTag = covers?.length ? `|cov:${coverStateSignature(covers)}` : '';
    const key = `${colKey}|${slots.map((slot) => `${slot.colorId}:${slot.remaining}`).sort().join(',')}${keyTag}${covTag}`;
    if (failed.has(key)) return false;
    const reachable = reachableColors(board);
    const awaitingPollen = Boolean(level.campaignLayout?.pollination?.cache) && remainingPollen(board) > 0;
    const options = currentCols
      .map((_, index) => index)
      .filter((index) => takeTopChoice(currentCols, index, SLOT_COUNT, slots.length, taper, awaitingPollen, lockedKeys) !== null)
      .sort(
        (a, b) =>
          Number(reachable.has(currentCols[b][0].colorId)) - Number(reachable.has(currentCols[a][0].colorId)),
      );
    for (const index of options) {
      const move = takeTopChoice(currentCols, index, SLOT_COUNT, slots.length, taper, awaitingPollen, lockedKeys);
      if (!move) continue;
      picks.push(index);
      const added = move.taken.map((item) => ({ colorId: item.colorId, remaining: item.count }));
      const next = settle(board, [...slots, ...added], dual, covers, level.palette);
      if (search(next.board, move.columns, next.slots, next.boardCovers)) return true;
      picks.pop();
      if (timedOut) return false;
    }
    failed.add(key);
    return false;
  };

  const initialCovers = cloneInitialBoardCovers(level.campaignLayout?.boardCovers);
  const ok = search(freshBoard(level, true, initialCovers), normalizeColumns(columns, taper), [], initialCovers);
  if (ok) {
    if (nodeBudget >= 10000 && !replaySettledPicks(level, columns, picks)) {
      const realPicks = solveQueueRealEngine(level, columns, 800);
      if (realPicks) {
        return { status: 'solved_booster_free', picks: realPicks, nodesVisited: nodes, timedOut: false };
      }
    }
    return { status: 'solved_booster_free', picks, nodesVisited: nodes, timedOut: false };
  }
  return {
    status: timedOut ? 'unverified_timeout' : 'unsolvable',
    picks: null,
    nodesVisited: nodes,
    timedOut,
  };
}

/**
 * Real-engine bounded DFS fallback used strictly when abstract batch `settle()` finds a
 * candidate plan whose wave-arrival timing diverges from real-time perimeter-road stepping.
 */
function solveQueueRealEngine(level: Level, columns: SupplyBlock[][], maxNodes = 800): number[] | null {
  const visited = new Set<string>();
  let nodes = 0;

  const dfs = (state: GameState): number[] | null => {
    if (isComplete(state)) return [];
    if (isJam(state) || nodes >= maxNodes) return null;
    nodes += 1;

    const key =
      state.columns.map((col) => col.length).join(',') +
      '|' +
      state.slots
        .map((slot) => `${slot.colorId}:${slot.remainingCount}`)
        .sort()
        .join(',') +
      '|' +
      totalRemainingTiles(state.board) +
      '|' +
      remainingKeys(state.board).size +
      '|' +
      remainingPollen(state.board) +
      (state.boardCovers?.length ? `|cov:${coverStateSignature(state.boardCovers)}` : '');
    if (visited.has(key)) return null;
    visited.add(key);

    const open = reachableColors(state.board);
    const options = state.columns
      .map((_, index) => index)
      .filter((index) => state.columns[index].length > 0)
      .sort(
        (a, b) =>
          Number(open.has(state.columns[b][0].colorId)) - Number(open.has(state.columns[a][0].colorId)),
      );

    for (const column of options) {
      let next = gameReducer(state, { type: 'SELECT', column });
      if (next === state) continue;
      for (
        let chunks = 0;
        chunks < 800 &&
        !isComplete(next) &&
        !isJam(next) &&
        (next.collectors.length > 0 || next.slots.some((slot) => slot.status === 'SPAWNING'));
        chunks += 1
      ) {
        next = stepSimulation(next, 25);
      }
      if (isJam(next) || (!isComplete(next) && (next.collectors.length > 0 || next.slots.some((slot) => slot.status === 'SPAWNING')))) {
        continue;
      }
      const sub = dfs(next);
      if (sub) return [column, ...sub];
    }
    return null;
  };

  return dfs(initialGame(level, columns));
}

/**
 * Human-information solver: only observes revealed (non-mystery) colors when choosing moves.
 * Whenever >= 2 opaque mystery blocks are indistinguishable at row 0 and no revealed move is available,
 * EVERY indistinguishable mystery choice must remain winnable (zero unavoidable blind-guess coin-flip).
 */
export function solveQueueHumanInfo(
  level: Level,
  columns: SupplyBlock[][],
  nodeBudget = 20000,
): HumanSolveResult {
  const dual = levelHasDualBarns(level);
  const taper = Boolean(level.campaignLayout);
  const failed = new Set<string>();
  const picks: number[] = [];
  let nodes = 0;
  let timedOut = false;
  let blindGuessChoices = 0;

  const search = (
    board: Tile[][],
    currentCols: SupplyBlock[][],
    slots: PlanSlot[],
    covers?: BoardCover[],
  ): boolean => {
    if (boardCleared(board)) return true;
    if (slots.length >= SLOT_COUNT) return false;
    if (nodes >= nodeBudget) {
      timedOut = true;
      return false;
    }
    nodes += 1;
    const lockedKeys = remainingKeys(board);
    const colKey = currentCols
      .map((col) => col.map((b) => (b.isLocked ? `${b.id}!` : b.id)).join('.'))
      .join('/');
    const keyTag = lockedKeys.size > 0 ? `|k:${[...lockedKeys].sort().join(',')}` : '';
    const covTag = covers?.length ? `|cov:${coverStateSignature(covers)}` : '';
    const key = `${colKey}|${slots.map((slot) => `${slot.colorId}:${slot.remaining}`).sort().join(',')}${keyTag}${covTag}`;
    if (failed.has(key)) return false;

    const reachable = reachableColors(board);
    const awaitingPollen = Boolean(level.campaignLayout?.pollination?.cache) && remainingPollen(board) > 0;
    const options = currentCols
      .map((_, index) => index)
      .filter((index) => takeTopChoice(currentCols, index, SLOT_COUNT, slots.length, taper, awaitingPollen, lockedKeys) !== null);

    // Separate visibly revealed pieces from opaque mystery pieces (never peek at mystery colorId!)
    const isDirectlyUseful = (idx: number): boolean => {
      const top = currentCols[idx][0];
      if (top.isMystery) return false;
      if (reachable.has(top.colorId)) return true;
      if (top.linkId) {
        return currentCols.some((column) =>
          column.some((block) => block.linkId === top.linkId && !block.isMystery && reachable.has(block.colorId)),
        );
      }
      return false;
    };
    const revealedOptions = options.filter((index) => !currentCols[index][0].isMystery);
    const usefulRevealed = revealedOptions.filter((index) => isDirectlyUseful(index));
    const knownUncoverRevealed = revealedOptions.filter(
      (index) => !isDirectlyUseful(index) && !currentCols[index][1]?.isMystery,
    );
    const blindDigRevealed = revealedOptions.filter(
      (index) => !isDirectlyUseful(index) && Boolean(currentCols[index][1]?.isMystery),
    );
    const opaqueMysteryOptions = options.filter((index) => currentCols[index][0].isMystery);

    // 1. Try visibly board-matching choices first, then revealed choices whose uncovered next piece is visibly known.
    for (const index of [...usefulRevealed, ...knownUncoverRevealed]) {
      const move = takeTopChoice(currentCols, index, SLOT_COUNT, slots.length, taper, awaitingPollen, lockedKeys);
      if (!move) continue;
      picks.push(index);
      const added = move.taken.map((item) => ({ colorId: item.colorId, remaining: item.count }));
      const next = settle(board, [...slots, ...added], dual, covers, level.palette);
      if (search(next.board, move.columns, next.slots, next.boardCovers)) return true;
      picks.pop();
      if (timedOut) return false;
    }

    // 2. If only non-matching blockers covering hidden `?` Mystery Baskets can advance the board:
    //    - If 1 blind-dig column exists, there is no coin-flip choice.
    //    - If >= 2 blind-dig columns hide `?` behind indistinguishable non-matching front blockers,
    //      ALL equivalent blind-dig columns must remain solvable so uncovering a Mystery Basket is never a fatal guess!
    if (blindDigRevealed.length > 0) {
      const byFrontSig = new Map<string, number[]>();
      for (const idx of blindDigRevealed) {
        const top = currentCols[idx][0];
        // Front blockers with identical visible non-matching color/count look equally risky to dig through.
        const sig = `${top.colorId}:${top.count}:${Boolean(top.linkId)}`;
        const group = byFrontSig.get(sig) ?? [];
        group.push(idx);
        byFrontSig.set(sig, group);
      }
      for (const group of byFrontSig.values()) {
        if (group.length === 1) {
          const index = group[0];
          const move = takeTopChoice(currentCols, index, SLOT_COUNT, slots.length, taper, awaitingPollen, lockedKeys);
          if (!move) continue;
          picks.push(index);
          const added = move.taken.map((item) => ({ colorId: item.colorId, remaining: item.count }));
          const next = settle(board, [...slots, ...added], dual, covers, level.palette);
          if (search(next.board, move.columns, next.slots, next.boardCovers)) return true;
          picks.pop();
          if (timedOut) return false;
        } else {
          let allSafe = true;
          let savedPick: number | null = null;
          for (const index of group) {
            const move = takeTopChoice(currentCols, index, SLOT_COUNT, slots.length, taper, awaitingPollen, lockedKeys);
            if (!move) {
              allSafe = false;
              break;
            }
            const added = move.taken.map((item) => ({ colorId: item.colorId, remaining: item.count }));
            const next = settle(board, [...slots, ...added], dual, covers, level.palette);
            const subOk = search(next.board, move.columns, next.slots, next.boardCovers);
            if (timedOut) return false;
            if (!subOk) {
              allSafe = false;
              blindGuessChoices += 1;
              break;
            }
            if (savedPick === null) savedPick = index;
          }
          if (allSafe && savedPick !== null) {
            const move = takeTopChoice(currentCols, savedPick, SLOT_COUNT, slots.length, taper, awaitingPollen, lockedKeys);
            if (move) {
              picks.push(savedPick);
              const added = move.taken.map((item) => ({ colorId: item.colorId, remaining: item.count }));
              const next = settle(board, [...slots, ...added], dual, covers, level.palette);
              if (search(next.board, move.columns, next.slots, next.boardCovers)) return true;
              picks.pop();
            }
          }
        }
      }
    }

    // 3. If only opaque row-0 mystery blocks can advance the board (e.g. legacy/synthetic row-0 `?`):
    //    - If 1 opaque option exists, there is no blind guess between identical unknowns.
    //    - If >= 2 opaque options exist with identical count (indistinguishable to a human),
    //      ALL of them must lead to a solvable continuation so the human is never forced into a fatal coin-flip!
    if (opaqueMysteryOptions.length > 0) {
      const byCount = new Map<number, number[]>();
      for (const idx of opaqueMysteryOptions) {
        const cnt = currentCols[idx][0].count;
        const group = byCount.get(cnt) ?? [];
        group.push(idx);
        byCount.set(cnt, group);
      }

      for (const group of byCount.values()) {
        if (group.length === 1) {
          const index = group[0];
          const move = takeTopChoice(currentCols, index, SLOT_COUNT, slots.length, taper, awaitingPollen, lockedKeys);
          if (!move) continue;
          picks.push(index);
          const added = move.taken.map((item) => ({ colorId: item.colorId, remaining: item.count }));
          const next = settle(board, [...slots, ...added], dual, covers, level.palette);
          if (search(next.board, move.columns, next.slots, next.boardCovers)) return true;
          picks.pop();
          if (timedOut) return false;
        } else {
          // Every indistinguishable mystery piece in the group must survive without deadlocking!
          let allSafe = true;
          let savedPick: number | null = null;
          for (const index of group) {
            const move = takeTopChoice(currentCols, index, SLOT_COUNT, slots.length, taper, awaitingPollen, lockedKeys);
            if (!move) {
              allSafe = false;
              break;
            }
            const added = move.taken.map((item) => ({ colorId: item.colorId, remaining: item.count }));
            const next = settle(board, [...slots, ...added], dual, covers, level.palette);
            const subOk = search(next.board, move.columns, next.slots, next.boardCovers);
            if (timedOut) return false;
            if (!subOk) {
              allSafe = false;
              blindGuessChoices += 1;
              break;
            }
            if (savedPick === null) savedPick = index;
          }
          if (allSafe && savedPick !== null) {
            // Re-run savedPick cleanly to populate `picks` deterministically
            const move = takeTopChoice(currentCols, savedPick, SLOT_COUNT, slots.length, taper, awaitingPollen, lockedKeys);
            if (move) {
              picks.push(savedPick);
              const added = move.taken.map((item) => ({ colorId: item.colorId, remaining: item.count }));
              const next = settle(board, [...slots, ...added], dual, covers, level.palette);
              if (search(next.board, move.columns, next.slots, next.boardCovers)) return true;
              picks.pop();
            }
          }
        }
      }
    }

    failed.add(key);
    return false;
  };

  const initialCovers = cloneInitialBoardCovers(level.campaignLayout?.boardCovers);
  const ok = search(freshBoard(level, true, initialCovers), normalizeColumns(columns, taper), [], initialCovers);
  if (ok) {
    return { status: 'human_solvable', picks, nodesVisited: nodes, blindGuessChoices };
  }
  if (timedOut) {
    return { status: 'unverified_timeout', picks: null, nodesVisited: nodes, blindGuessChoices };
  }
  return {
    status: blindGuessChoices > 0 ? 'blind_guess_risk' : 'unsolvable',
    picks: null,
    nodesVisited: nodes,
    blindGuessChoices,
  };
}

/**
 * Computes automated Level Intelligence metrics along a verified solution path.
 */
export function analyzeLevelIntelligence(
  level: Level,
  columns: SupplyBlock[][],
  picks: number[] | null,
  opts: {
    carefulLossPct: number | null;
    casualLossPct: number | null;
    randomLossPct: number | null;
    peakSlotsOverride?: number;
    slotCapacityOverride?: number;
  },
): LevelIntelligenceMetrics {
  const dual = levelHasDualBarns(level);
  const taper = Boolean(level.campaignLayout);
  let covers = cloneInitialBoardCovers(level.campaignLayout?.boardCovers);
  let board = freshBoard(level, true, covers);
  let cols = normalizeColumns(columns, taper);
  let slots: PlanSlot[] = [];

  const legalOptionsFor = (b: Tile[][], c: SupplyBlock[][], s: PlanSlot[]): number[] => {
    const lockedKeys = remainingKeys(b);
    const awaitingPollen = Boolean(level.campaignLayout?.pollination?.cache) && remainingPollen(b) > 0;
    return c
      .map((_, index) => index)
      .filter((index) => takeTopChoice(c, index, SLOT_COUNT, s.length, taper, awaitingPollen, lockedKeys) !== null);
  };

  const openingMoves = legalOptionsFor(board, cols, slots).length;
  let peakSlots = opts.peakSlotsOverride ?? 0;
  const slotCapacity = opts.slotCapacityOverride ?? SLOT_COUNT;
  let forcedMoveCount = 0;
  let meaningfulDecisionCount = 0;
  let totalMoves = 0;

  if (picks && picks.length > 0) {
    for (const pick of picks) {
      const options = legalOptionsFor(board, cols, slots);
      totalMoves += 1;
      if (options.length <= 1) {
        forcedMoveCount += 1;
      } else {
        const distinctChoices = new Set(
          options.map((idx) => {
            const top = cols[idx][0];
            return top.isMystery ? `mystery:${top.count}` : `c:${top.colorId}`;
          }),
        );
        if (distinctChoices.size >= 2) {
          meaningfulDecisionCount += 1;
        }
      }
      const lockedKeys = remainingKeys(board);
      const awaitingPollen = Boolean(level.campaignLayout?.pollination?.cache) && remainingPollen(board) > 0;
      const move = takeTopChoice(cols, pick, SLOT_COUNT, slots.length, taper, awaitingPollen, lockedKeys);
      if (!move) break;
      const added = move.taken.map((item) => ({ colorId: item.colorId, remaining: item.count }));
      const nextSlots = [...slots, ...added];
      peakSlots = Math.max(peakSlots, nextSlots.length);
      const next = settle(board, nextSlots, dual, covers, level.palette);
      board = next.board;
      covers = next.boardCovers;
      cols = move.columns;
      slots = next.slots;
    }
  }

  const tileCount = level.board.flat().filter((cell) => cell > 0).length;
  const estimatedDurationBand =
    tileCount <= 420
      ? '20–40s'
      : tileCount <= 680
        ? '30–60s'
        : tileCount <= 960
          ? '45–120s'
          : tileCount <= 1225
            ? '2–4m'
            : '4m+';

  const careful = opts.carefulLossPct ?? 0;
  const casual = opts.casualLossPct ?? 0;
  const spread = Math.max(0, casual - careful);
  const suboptimalRecoveryDifficulty: 'forgiving' | 'moderate' | 'punishing' =
    careful >= 70 || spread >= 22 ? 'punishing' : careful >= 25 || spread >= 12 ? 'moderate' : 'forgiving';

  return {
    openingMoves,
    peakSlots,
    slotCapacity,
    peakHoldingSlotPressure: Number((peakSlots / Math.max(1, slotCapacity)).toFixed(2)),
    forcedMoveCount,
    totalMoves,
    forcedMoveRatio: totalMoves > 0 ? Number((forcedMoveCount / totalMoves).toFixed(2)) : 0,
    meaningfulDecisionCount,
    suboptimalRecoveryDifficulty,
    estimatedDurationBand,
  };
}

export function solveQueue(level: Level, columns: SupplyBlock[][], nodeBudget = 2500): number[] | null {
  return solveQueueDetailed(level, columns, nodeBudget).picks;
}

// A casual player: taps a visibly reachable top block when available, probes "?" only with room to spare, or guesses.
export function simulateCasualPlayer(
  level: Level,
  columns: SupplyBlock[][],
  random: () => number,
  carefulness = 0.75,
): boolean {
  const dual = levelHasDualBarns(level);
  const taper = Boolean(level.campaignLayout);
  let covers = cloneInitialBoardCovers(level.campaignLayout?.boardCovers);
  let board = freshBoard(level, true, covers);
  let slots: PlanSlot[] = [];
  let currentCols = normalizeColumns(columns, taper);
  for (;;) {
    if (boardCleared(board)) return true;
    if (slots.length >= SLOT_COUNT) return false;
    const awaitingPollen = Boolean(level.campaignLayout?.pollination?.cache) && remainingPollen(board) > 0;
    const lockedKeys = remainingKeys(board);
    const options = currentCols
      .map((_, index) => index)
      .filter((index) => takeTopChoice(currentCols, index, SLOT_COUNT, slots.length, taper, awaitingPollen, lockedKeys) !== null);
    if (options.length === 0) return false;
    const reachable = reachableColors(board);
    // Visible white-ring choices (for hitched pairs, a careful player prefers pairs where at least one box can start working).
    const good = options.filter((index) => {
      const top = currentCols[index][0];
      if (top.isMystery) return false;
      if (reachable.has(top.colorId)) return true;
      if (top.linkId) {
        return currentCols.some((column) => column.some(
          (block) => block.linkId === top.linkId && !block.isMystery && reachable.has(block.colorId),
        ));
      }
      return false;
    });
    const safeMystery =
      SLOT_COUNT - slots.length >= 2 ? options.filter((index) => currentCols[index][0].isMystery) : [];
    const carefulPool = good.length > 0 ? good : safeMystery.length > 0 ? safeMystery : options;
    const pool = random() < carefulness ? carefulPool : options;
    const index = pool[Math.floor(random() * pool.length)];
    const move = takeTopChoice(currentCols, index, SLOT_COUNT, slots.length, taper, awaitingPollen, lockedKeys);
    if (!move) return false;
    currentCols = move.columns;
    const added = move.taken.map((item) => ({ colorId: item.colorId, remaining: item.count }));
    const settled = settle(board, [...slots, ...added], dual, covers, level.palette);
    board = settled.board;
    slots = settled.slots;
    covers = settled.boardCovers;
  }
}

function addHitchPairs(
  level: Level,
  columns: SupplyBlock[][],
  pairCount: number,
  random: () => number,
): SupplyBlock[][] {
  if (pairCount <= 0 || columns.length === 0) return columns;
  let current = columns.map((col) => col.map((block) => ({ ...block })));
  let placed = 0;
  for (let attempt = 0; attempt < 32 && placed < pairCount; attempt += 1) {
    const vertical = current.length < 2 || random() < 0.45;
    let colA = 0;
    let rowA = 0;
    let colB = 0;
    let rowB = 0;
    if (vertical) {
      colA = Math.floor(random() * current.length);
      colB = colA;
      const maxRow = Math.min(3, current[colA].length - 1);
      if (maxRow <= 0) continue;
      rowA = Math.floor(random() * maxRow);
      rowB = rowA + 1;
    } else {
      colA = Math.floor(random() * (current.length - 1));
      colB = colA + 1;
      const maxRowA = Math.min(4, current[colA].length);
      if (maxRowA === 0 || current[colB].length === 0) continue;
      rowA = Math.floor(random() * maxRowA);
      const offsets = random() < 0.7 ? [0, 1, -1] : [1, 0, -1];
      const match = offsets.map((d) => rowA + d).find((r) => r >= 0 && r < Math.min(4, current[colB].length));
      if (match === undefined) continue;
      rowB = match;
    }
    const blockA = current[colA][rowA];
    const blockB = current[colB][rowB];
    if (!blockA || !blockB || blockA.linkId || blockB.linkId || blockA.isLocked || blockB.isLocked) continue;
    const linkId = `${level.key}-hitch-${placed + 1}`;
    const candidate = current.map((col, c) =>
      col.map((block, r) =>
        (c === colA && r === rowA) || (c === colB && r === rowB) ? { ...block, linkId } : block,
      ),
    );
    if (solveQueue(level, candidate)) {
      current = candidate;
      placed += 1;
    }
  }
  return current;
}

function addLockedCrates(
  level: Level,
  columns: SupplyBlock[][],
  lockCount: number,
  random: () => number,
): SupplyBlock[][] {
  if (lockCount <= 0) return columns;
  let current = columns.map((col) => col.map((block) => ({ ...block })));
  let placed = 0;
  for (let attempt = 0; attempt < 28 && placed < lockCount; attempt += 1) {
    const colIdx = Math.floor(random() * current.length);
    const col = current[colIdx];
    // Place in rows 1..3 so the player sees the padlocked crate below the top cube before uncovering it.
    const maxRow = Math.min(4, col.length);
    if (maxRow <= 1) continue;
    const rowIdx = 1 + Math.floor(random() * (maxRow - 1));
    const target = col[rowIdx];
    if (!target || target.isLocked || target.linkId || target.isMystery) continue;
    const candidate = current.map((items, c) =>
      items.map((block, r) => (c === colIdx && r === rowIdx ? { ...block, isLocked: true } : block)),
    );
    if (solveQueue(level, candidate)) {
      current = candidate;
      placed += 1;
    }
  }
  return ensurePlayableLocks(current);
}

function addHitchTriple(level: Level, columns: SupplyBlock[][], random: () => number): SupplyBlock[][] | null {
  const choices: string[][] = [];
  for (let c = 0; c <= columns.length - 3; c += 1) {
    for (const row of [1, 2, 0]) {
      const blocks = [columns[c][row], columns[c + 1][row], columns[c + 2][row]];
      if (blocks.every((block) => block && !block.linkId)) choices.push(blocks.map((block) => block.id));
    }
  }
  while (choices.length) {
    const [ids] = choices.splice(Math.floor(random() * choices.length), 1);
    const candidate = columns.map((col) => col.map((block) =>
      ids.includes(block.id) ? { ...block, linkId: `${level.key}-quilt` } : block,
    ));
    if (solveQueue(level, candidate)) return candidate;
  }
  return null;
}

function addColorKeyLocks(
  level: Level,
  columns: SupplyBlock[][],
  keys: BoardKeySpec[],
  random: () => number,
): SupplyBlock[][] | null {
  if (keys.length === 0) return columns;
  let current = columns.map((col) => col.map((block) => ({ ...block })));
  const usedCols = new Set<number>();

  for (const key of keys) {
    // Prefer visible rows 1..2 in distinct columns so the bright colored padlocks read clearly in the tray.
    const slots: Array<{ c: number; r: number; score: number }> = [];
    for (let c = 0; c < current.length; c += 1) {
      const col = current[c];
      for (let r = 1; r < col.length; r += 1) {
        const block = col[r];
        if (!block || block.linkId || block.isLocked || block.lockKeyId || block.pollenCache || block.isMystery) continue;
        const visBonus = r <= 2 ? 0 : r === 3 ? 2 : 5;
        const colPenalty = usedCols.has(c) ? 3 : 0;
        slots.push({ c, r, score: visBonus + colPenalty + random() });
      }
    }
    slots.sort((a, b) => a.score - b.score);

    let placed = false;
    for (const pick of slots.slice(0, 18)) {
      const candidate = current.map((col, c) =>
        col.map((block, r) =>
          c === pick.c && r === pick.r ? { ...block, lockKeyId: key.id, lockHex: key.hex } : block,
        ),
      );
      if (solveQueue(level, candidate, 4000)) {
        current = candidate;
        usedCols.add(pick.c);
        placed = true;
        break;
      }
    }
    if (!placed) return null;
  }

  return current;
}

function addPollenCache(level: Level, columns: SupplyBlock[][], region: Point[]): SupplyBlock[][] | null {
  const colors = new Set(region.map(({ x, y }) => level.board[y][x]));
  const eligible = columns.flatMap((column) => column.slice(1).reverse())
    .filter((block) => !block.linkId && !block.isLocked && colors.has(block.colorId));
  for (const crate of eligible) {
    const candidate = columns.map((column) => column.map((block) =>
      block.id === crate.id ? { ...block, pollenCache: true } : block,
    ));
    if (solveQueue(level, candidate)) return candidate;
  }
  return null;
}

const queueCache = new WeakMap<Level, SupplyBlock[][]>();

function buildQueueCandidate(level: Level, solveOrder: SupplyBlock[], variant: number): SupplyBlock[][] | null {
  const difficulty = level.difficulty;
  const seed = difficulty.seed ^ Math.imul(variant, 0x7f4a7c15);
  const random = seededRandom(seed);
  let columns: SupplyBlock[][] | null = null;
  const dealQueue = (order: SupplyBlock[]) =>
    level.campaignLayout ? dealVaried(order, difficulty.columns, random) : deal(order, difficulty.columns);
  for (let attempt = 0; attempt < 40 && !columns; attempt += 1) {
    const candidate = dealQueue(attempt === 0 ? solveOrder : scrambleOrder(solveOrder, difficulty, random));
    if ((difficulty.scrambleRate > 0 || difficulty.traps > 0 || variant > 0) && attempt === 0) continue;
    if (solveQueue(level, candidate)) columns = candidate;
  }
  if (!columns && solveQueue(level, dealQueue(solveOrder))) columns = dealQueue(solveOrder);
  if (!columns) {
    columns = dealQueue(emitBlocks(level, { ...difficulty, layerSpan: 1, minBlock: 6 }));
    if (level.campaignLayout && !solveQueue(level, columns, 20000)) return null;
  }
  columns = repackColumns(columns);

  if (difficulty.hitchTriples) {
    columns = addHitchTriple(level, columns, seededRandom(seed ^ 0x7f4a7c15));
    if (!columns) return null;
  }

  if (difficulty.hitchPairs && difficulty.hitchPairs > 0) {
    const hitchRandom = seededRandom(seed ^ 0x9e3779b9);
    columns = addHitchPairs(level, columns, difficulty.hitchPairs, hitchRandom);
  }

  if (difficulty.lockedCount && difficulty.lockedCount > 0) {
    const lockRandom = seededRandom(seed ^ 0x85ebca6b);
    columns = addLockedCrates(level, columns, difficulty.lockedCount, lockRandom);
  }

  const boardKeys = level.campaignLayout?.keys;
  if (boardKeys && boardKeys.length > 0) {
    columns = addColorKeyLocks(level, columns, boardKeys, seededRandom(seed ^ 0x3c6ef372));
    if (!columns) return null;
    const graphCheck = validateKeyLockGraph(level, columns, 4000);
    if (!graphCheck.valid) return null;
  }

  const objective = level.campaignLayout?.pollination;
  if (objective?.cache) {
    columns = addPollenCache(level, columns, objective.region);
    if (!columns) return null;
  }

  const mysteryRandom = seededRandom(seed ^ 0x5bd1e995);
  let withMystery = columns.map((column) =>
    column.map((block, row) => ({
      ...block,
      // Hitched and padlocked boxes stay distinct from "?" Mystery Baskets; row 0 is always visible at start.
      isMystery:
        row > 0 &&
        !block.linkId &&
        !block.isLocked &&
        !block.lockKeyId &&
        !block.pollenCache &&
        mysteryRandom() < difficulty.mysteryRate,
    })),
  );

  // For campaign Mystery Basket levels, guarantee at least 1 Mystery Basket (preferring visible row 1
  // so players immediately spot it on turn 0) AND human-information solvability (zero forced blind-guess deadlocks).
  // Daily Harvest (no campaignLayout) remains bit-for-bit untouched.
  if (level.campaignLayout && difficulty.mysteryRate > 0) {
    const hasVisibleRow1Mystery = withMystery.some((col) => Boolean(col[1]?.isMystery));
    if (!hasVisibleRow1Mystery) {
      let placed = false;
      for (const targetRow of [1, 2, 3]) {
        for (let c = 0; c < withMystery.length && !placed; c += 1) {
          const blk = withMystery[c][targetRow];
          if (blk && !blk.isMystery && !blk.linkId && !blk.isLocked && !blk.lockKeyId && !blk.pollenCache) {
            withMystery = withMystery.map((col, ci) =>
              ci === c ? col.map((b, ri) => (ri === targetRow ? { ...b, isMystery: true } : b)) : col,
            );
            placed = true;
          }
        }
        if (placed) break;
      }
    }

    // Enforce human-information solvability (no unavoidable blind-guess risk)
    let humanCheck = solveQueueHumanInfo(level, withMystery, 20000);
    if (humanCheck.status !== 'human_solvable') {
      const mysteryCoords: Array<{ c: number; r: number }> = [];
      withMystery.forEach((col, c) =>
        col.forEach((b, r) => {
          if (b.isMystery) mysteryCoords.push({ c, r });
        }),
      );
      for (const coord of mysteryCoords) {
        withMystery = withMystery.map((col, ci) =>
          ci === coord.c ? col.map((b, ri) => (ri === coord.r ? { ...b, isMystery: false } : b)) : col,
        );
        humanCheck = solveQueueHumanInfo(level, withMystery, 20000);
        if (humanCheck.status === 'human_solvable') break;
      }
    }
  }

  return withMystery;
}

export function findVerifiedCampaignQueue(level: Level, attempts = 12): { columns: SupplyBlock[][]; variant: number } | null {
  const solveOrder = emitBlocks(level, level.difficulty);
  for (let variant = 0; variant < attempts; variant += 1) {
    const columns = buildQueueCandidate(level, solveOrder, variant);
    if (!columns) continue;
    const plan = solveQueue(level, columns, 20000);
    if (plan && replaySettledPicks(level, columns, plan)) return { columns, variant };
  }
  return null;
}

export function buildReversePeelQueue(level: Level): SupplyBlock[][] {
  const cached = queueCache.get(level);
  if (cached) return cached;
  const solveOrder = emitBlocks(level, level.difficulty);
  const preferred = level.campaignLayout?.queueVariant ?? 0;
  let columns = buildQueueCandidate(level, solveOrder, preferred);
  if (!columns && level.campaignLayout) {
    for (let variant = 0; variant < 12 && !columns; variant += 1) {
      if (variant === preferred) continue;
      columns = buildQueueCandidate(level, solveOrder, variant);
    }
  }
  if (!columns) throw new Error(`Could not generate a playable supply queue for ${level.key}.`);
  queueCache.set(level, columns);
  return columns;
}

export function hasHiddenBoxes(level: Level): boolean {
  return buildReversePeelQueue(level).some((column) => column.some((block) => block.isMystery));
}

export function hasLockedCrates(level: Level): boolean {
  return buildReversePeelQueue(level).some((column) =>
    column.some((block) => Boolean(block.isLocked || block.lockKeyId)),
  );
}

export function hasHiddenBoardTiles(level: Level): boolean {
  return freshBoard(level).some((row) => row.some((tile) => Boolean(tile.isHidden)));
}

export function activeLevel(state: GameState): Level {
  return state.customLevel ?? LEVELS[state.levelId - 1] ?? LEVELS[0];
}

export function createGame(levelOrId: number | Level = 1): GameState {
  const customLevel = typeof levelOrId === 'object' ? levelOrId : undefined;
  const level = customLevel ?? LEVELS.find((item) => item.id === levelOrId) ?? LEVELS[0];
  const state = initialGame(level, buildReversePeelQueue(level));
  return { ...state, customLevel };
}

function initialGame(level: Level, columns: SupplyBlock[][]): GameState {
  const boardCovers = cloneInitialBoardCovers(level.campaignLayout?.boardCovers);
  const board = freshBoard(level, true, boardCovers);
  return {
    board,
    columns: normalizeColumns(columns, Boolean(level.campaignLayout)),
    slots: [],
    collectors: [],
    nextCollectorId: 1,
    ...(boardCovers ? { boardCovers } : {}),
    levelId: level.id,
    customLevel: level,
    undoStack: [],
    slotCapacity: SLOT_COUNT,
    elapsedSeconds: 0,
    clockStarted: false,
    simSteps: 0,
    actionLog: [],
    timingVersion: 2,
  };
}

export function replaySettledPicks(
  level: Level,
  columns: SupplyBlock[][],
  picks: number[],
  onStep?: (state: GameState) => void,
): GameState | null {
  let state = initialGame(level, columns);
  onStep?.(state);
  for (const column of picks) {
    const next = gameReducer(state, { type: 'SELECT', column });
    if (next === state) return null;
    state = next;
    onStep?.(state);
    for (let chunks = 0; chunks < 800 && !isComplete(state) && !isJam(state) &&
      (state.collectors.length > 0 || state.slots.some((slot) => slot.status === 'SPAWNING')); chunks += 1) {
      state = stepSimulation(state, 25);
      onStep?.(state);
    }
    if (isComplete(state)) return state;
    if (isJam(state) || state.collectors.length > 0 || state.slots.some((slot) => slot.status === 'SPAWNING')) return null;
  }
  return null;
}

function snapshot(state: GameState): Snapshot {
  return {
    board: state.board,
    columns: state.columns,
    slots: state.slots,
    collectors: state.collectors,
    nextCollectorId: state.nextCollectorId,
    ...(state.boardCovers ? { boardCovers: state.boardCovers } : {}),
  };
}

/** Keep existing boxes in place unless a bundle needs contiguous space. */
function placeIntoHoldingSlots(
  existing: HoldingSlot[],
  incoming: Omit<HoldingSlot, 'boxIndex'>[],
  slotCapacity: number,
): HoldingSlot[] {
  const used = new Set(existing.map((slot) => slot.boxIndex));

  for (let box = 0; box <= slotCapacity - incoming.length; box += 1) {
    if (incoming.every((_, index) => !used.has(box + index))) {
      return [...existing, ...incoming.map((item, index) => ({ ...item, boxIndex: box + index }))];
    }
  }
  const visualOrder = [...existing].sort((a, b) => a.boxIndex - b.boxIndex);
  const nextBoxById = new Map(visualOrder.map((slot, idx) => [slot.id, idx]));
  const compacted = existing.map((slot) => {
    const boxIndex = nextBoxById.get(slot.id) ?? slot.boxIndex;
    return slot.boxIndex === boxIndex ? slot : { ...slot, boxIndex };
  });
  return [...compacted, ...incoming.map((item, index) => ({ ...item, boxIndex: existing.length + index }))];
}

function selectBlock(state: GameState, column: number): GameState {
  const layout = activeLevel(state).campaignLayout;
  const awaitingPollen = Boolean(layout?.pollination?.cache) && remainingPollen(state.board) > 0;
  const lockedKeys = remainingKeys(state.board);
  const move = takeTopChoice(
    state.columns,
    column,
    state.slotCapacity,
    state.slots.length,
    Boolean(layout),
    awaitingPollen,
    lockedKeys,
  );
  if (!move) return state;
  const undoStack = [...state.undoStack, snapshot(state)].slice(-12);
  const keepLink = move.taken.length > 1;
  const added: Omit<HoldingSlot, 'boxIndex'>[] = move.taken.map((item) => ({
    ...item,
    isMystery: false,
    isLocked: false,
    lockKeyId: undefined,
    lockHex: undefined,
    linkId: keepLink ? item.linkId : undefined,
    remainingCount: item.count,
    status: 'SPAWNING' as const,
  }));
  return {
    ...state,
    columns: move.columns,
    slots: placeIntoHoldingSlots(state.slots, added, state.slotCapacity),
    undoStack,
    clockStarted: true,
  };
}

/** True when the holding box at `boxIndex` has undelivered tiles not already riding home on returning tractors. */
export function canPickUpSlot(state: GameState, boxIndex: number): boolean {
  const slot = state.slots.find((item) => item.boxIndex === boxIndex);
  if (!slot) return false;
  const returning = state.collectors.filter((c) => c.slotId === slot.id && c.phase === 'returning').length;
  return slot.remainingCount - returning > 0;
}

/** Returns one staged slot back to the supply grid, recalling any outbound tractors and banking returning ones. */
function recallSlotToColumns(
  board: Tile[][],
  columns: SupplyBlock[][],
  collectors: Collector[],
  slot: HoldingSlot,
  dual: boolean,
  taper: boolean,
  boardCovers?: ReadonlyArray<BoardCover>,
): { board: Tile[][]; columns: SupplyBlock[][]; collectors: Collector[] } {
  let nextBoard = board;
  let boardCopied = false;
  let returningCount = 0;
  const keptCollectors: Collector[] = [];

  for (const collector of collectors) {
    if (collector.slotId !== slot.id) {
      keptCollectors.push(collector);
      continue;
    }
    if (collector.phase === 'outbound') {
      const { x, y } = collector.target;
      if (nextBoard[y]?.[x]?.state === 'RESERVED') {
        if (!boardCopied) {
          nextBoard = nextBoard.map((row) => row.slice());
          boardCopied = true;
        }
        nextBoard[y][x] = { ...nextBoard[y][x], state: 'SOLID' };
      }
    } else {
      returningCount += 1;
    }
  }

  if (boardCopied) nextBoard = refreshAccessibility(nextBoard, dual, boardCovers);
  const returnedCount = slot.remainingCount - returningCount;
  if (returnedCount <= 0) {
    return { board: nextBoard, columns, collectors: keptCollectors };
  }

  const nextCols = columns.map((col) => col.slice());
  // Append to the shortest active column (or column 0) so current top-row choices stay visible, then repack.
  let targetCol = 0;
  const nonEmptyIndices = nextCols.map((col, idx) => (col.length > 0 ? idx : -1)).filter((idx) => idx >= 0);
  if (nonEmptyIndices.length > 0) {
    targetCol = nonEmptyIndices[0];
    for (const idx of nonEmptyIndices) {
      if (nextCols[idx].length < nextCols[targetCol].length) targetCol = idx;
    }
  }
  nextCols[targetCol].push({
    id: slot.id,
    colorId: slot.colorId,
    count: returnedCount,
    isMystery: false,
    isLocked: false,
  });

  return {
    board: nextBoard,
    columns: normalizeColumns(nextCols, taper),
    collectors: keptCollectors,
  };
}

function stripOrphanSlotHitches(slots: HoldingSlot[]): HoldingSlot[] {
  const counts = new Map<string, number>();
  slots.forEach((slot) => {
    if (slot.linkId) counts.set(slot.linkId, (counts.get(slot.linkId) ?? 0) + 1);
  });
  return slots.map((slot) =>
    slot.linkId && (counts.get(slot.linkId) ?? 0) < 2 ? { ...slot, linkId: undefined } : slot,
  );
}

function pickUpSlot(state: GameState, boxIndex: number): GameState {
  if (!canPickUpSlot(state, boxIndex)) return state;
  const slot = state.slots.find((item) => item.boxIndex === boxIndex);
  if (!slot) return state;
  const level = activeLevel(state);
  const recalled = recallSlotToColumns(
    state.board,
    state.columns,
    state.collectors,
    slot,
    levelHasDualBarns(level),
    Boolean(level.campaignLayout),
    state.boardCovers,
  );
  const slots = stripOrphanSlotHitches(state.slots.filter((item) => item.id !== slot.id));
  return {
    ...state,
    board: recalled.board,
    columns: recalled.columns,
    collectors: recalled.collectors,
    slots,
    undoStack: [],
    clockStarted: true,
  };
}

function shuffleQueue(state: GameState, seed: number): GameState {
  const random = seededRandom(seed);
  const blocks = state.columns.flat().map((block) => ({ ...block, linkId: undefined }));
  if (blocks.length < 2) {
    // Even with 1 box left, Shuffle uncovers a padlock if needed.
    const unlocked = state.columns.map((col) =>
      col[0]?.isLocked ? [{ ...col[0], isLocked: false }, ...col.slice(1)] : col,
    );
    return { ...state, columns: unlocked, undoStack: [] };
  }
  for (let i = blocks.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [blocks[i], blocks[j]] = [blocks[j], blocks[i]];
  }
  const activeCount = Math.max(1, state.columns.filter((col) => col.length > 0).length);
  const columns = state.columns.map(() => [] as SupplyBlock[]);
  blocks.forEach((block, index) => columns[index % activeCount].push(block));
  const revealOnRow0 = Boolean(activeLevel(state).campaignLayout);
  // Shuffle uncovers any locked crate (and on campaign boards, any Mystery Basket) that lands on row 0 for free.
  const uncovered = columns.map((col) => {
    if (!col[0]) return col;
    const clearLock = Boolean(col[0].isLocked);
    const clearMystery = revealOnRow0 && Boolean(col[0].isMystery);
    if (!clearLock && !clearMystery) return col;
    return [
      { ...col[0], ...(clearLock ? { isLocked: false } : {}), ...(clearMystery ? { isMystery: false } : {}) },
      ...col.slice(1),
    ];
  });
  return { ...state, columns: normalizeColumns(uncovered, revealOnRow0), undoStack: [] };
}

export function canHarvestColor(board: Tile[][], colorId: number): boolean {
  return !board.some((row) =>
    row.some((tile) => tile.colorId === colorId && tile.state !== 'EMPTY' && (tile.isSealed || tile.isCovered)),
  );
}

function clearColor(state: GameState, colorId: number): GameState {
  // Harvest removes a whole color from the queue, so it cannot partially harvest a sealed or covered color.
  if (!canHarvestColor(state.board, colorId)) return state;
  const level = activeLevel(state);
  const dual = levelHasDualBarns(level);
  let clearedCount = 0;
  const clearedGrid = state.board.map((row) =>
    row.map((tile) => {
      if (tile.colorId === colorId && tile.state !== 'EMPTY') {
        clearedCount += 1;
        return { ...tile, state: 'EMPTY' as const, isAccessible: false, isHidden: false, frostHealth: undefined };
      }
      return tile;
    }),
  );
  const nextCovers =
    clearedCount > 0 && state.boardCovers?.length
      ? applyCollectedCubesToCovers(state.boardCovers, new Map([[colorId, clearedCount]]), level.palette)
      : state.boardCovers;
  const board = refreshAccessibility(clearedGrid, dual, nextCovers);
  const revealOnRow0 = Boolean(level.campaignLayout);
  const columns = normalizeColumns(
    state.columns.map((column) => {
      const topRemoved = Boolean(column[0] && column[0].colorId === colorId);
      const remaining = column.filter((block) => block.colorId !== colorId);
      if (revealOnRow0 && topRemoved && remaining[0]?.isMystery) {
        return [{ ...remaining[0], isMystery: false }, ...remaining.slice(1)];
      }
      return remaining;
    }),
    revealOnRow0,
  );
  // Keep board keys strictly matched to remaining locked tray pieces (zero dangling keys or orphaned locks).
  const activeLockIds = new Set<string>();
  for (const col of columns) {
    for (const block of col) {
      if (block.lockKeyId) activeLockIds.add(block.lockKeyId);
    }
  }
  const cleanedBoard = board.map((row) =>
    row.map((tile) =>
      tile.keyId && !activeLockIds.has(tile.keyId) ? { ...tile, keyId: undefined, keyHex: undefined } : tile,
    ),
  );
  const slots = stripOrphanSlotHitches(state.slots.filter((slot) => slot.colorId !== colorId));
  return {
    ...state,
    board: cleanedBoard,
    ...(nextCovers ? { boardCovers: nextCovers } : {}),
    columns,
    slots,
    collectors: state.collectors.filter((collector) => collector.colorId !== colorId),
    undoStack: [],
    clockStarted: true,
  };
}

function reviveClearSlots(state: GameState, count = 2): GameState {
  if (state.slots.length === 0) return state;
  const level = activeLevel(state);
  const dual = levelHasDualBarns(level);
  const takeCount = Math.min(count, state.slots.length);
  const returning = state.slots.slice(-takeCount);
  let board = state.board;
  let columns = state.columns;
  let collectors = state.collectors;
  for (const slot of returning) {
    ({ board, columns, collectors } = recallSlotToColumns(
      board,
      columns,
      collectors,
      slot,
      dual,
      Boolean(level.campaignLayout),
      state.boardCovers,
    ));
  }
  const slots = stripOrphanSlotHitches(state.slots.slice(0, state.slots.length - takeCount));
  return { ...state, board, slots, columns, collectors, undoStack: [] };
}

function spawnTick(state: GameState): GameState {
  if (state.slots.length === 0) return state;
  const dual = levelHasDualBarns(activeLevel(state));
  // Reserving tiles never changes the EMPTY set, so one BFS serves the whole tick.
  const reach = computeReach(state.board, dual);
  const board = state.board.map((row) => row.slice());
  const collectors = [...state.collectors];
  const slots: HoldingSlot[] = [];
  let nextCollectorId = state.nextCollectorId;
  let changed = false;

  const inFlightBySlot = new Map<string, number>();
  for (const collector of state.collectors) {
    inFlightBySlot.set(collector.slotId, (inFlightBySlot.get(collector.slotId) ?? 0) + 1);
  }

  for (const slot of state.slots) {
    const inFlight = inFlightBySlot.get(slot.id) ?? 0;
    const unassigned = slot.remainingCount - inFlight;
    if (unassigned <= 0) {
      // All remaining tiles for this slot are already on outbound/returning tractors.
      const nextStatus: SlotStatus = 'SPAWNING';
      if (slot.status !== nextStatus) changed = true;
      slots.push(slot.status === nextStatus ? slot : { ...slot, status: nextStatus });
      continue;
    }

    let best: Point | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    // Closest accessible matching cube first; break equal-distance ties closer to the basket (bottom-up) then left-to-right.
    for (let r = board.length - 1; r >= 0; r -= 1) {
      const row = board[r];
      for (let c = 0; c < row.length; c += 1) {
        const tile = row[c];
        if (tile.colorId !== slot.colorId || tile.state !== 'SOLID' || !tile.isAccessible || tile.isSealed || tile.isCovered) continue;
        const approach = bestApproach(reach, { x: c, y: r });
        if (approach >= 0 && reach.dist[approach] < bestDistance) {
          bestDistance = reach.dist[approach];
          best = { x: c, y: r };
        }
      }
    }

    const target = best as Point | null;
    const path = target ? pathTo(reach, target) : null;
    if (!target || !path) {
      const nextStatus: SlotStatus = inFlight > 0 ? 'SPAWNING' : 'PARKED';
      if (slot.status !== nextStatus) changed = true;
      slots.push(slot.status === nextStatus ? slot : { ...slot, status: nextStatus });
      continue;
    }

    changed = true;
    board[target.y][target.x] = { ...board[target.y][target.x], state: 'RESERVED', isAccessible: false, isHidden: false };
    collectors.push({
      id: nextCollectorId++,
      slotId: slot.id,
      colorId: slot.colorId,
      target,
      path,
      progress: 0,
      phase: 'outbound',
    });
    inFlightBySlot.set(slot.id, inFlight + 1);
    slots.push(slot.status === 'SPAWNING' ? slot : { ...slot, status: 'SPAWNING' });
  }

  if (!changed) return state;
  return { ...state, board, slots, collectors, nextCollectorId };
}

function advanceCollectors(state: GameState, deltaSeconds: number): GameState {
  if (deltaSeconds <= 0) return state;
  const clockActive = state.clockStarted && !isComplete(state) && !isJam(state);
  const elapsedSeconds = clockActive ? state.elapsedSeconds + deltaSeconds : state.elapsedSeconds;
  if (state.collectors.length === 0) {
    return clockActive ? { ...state, elapsedSeconds } : state;
  }
  const level = activeLevel(state);
  const dual = levelHasDualBarns(level);
  const collectorSpeed = collectorSpeedForState(state);
  let board = state.board;
  let boardCovers = state.boardCovers;
  let pickedUp = false;
  const collectedByColor = new Map<number, number>();
  const deliveredBySlot = new Map<string, number>();
  const collectors: Collector[] = [];

  for (const collector of state.collectors) {
    let progress = collector.progress + deltaSeconds * collectorSpeed;
    const pathLength = collector.path.length - 1;
    if (progress < pathLength) {
      collectors.push({ ...collector, progress });
      continue;
    }
    if (collector.phase === 'returning') {
      deliveredBySlot.set(collector.slotId, (deliveredBySlot.get(collector.slotId) ?? 0) + 1);
      continue;
    }

    const target = collector.target;
    if (!pickedUp) board = board.map((row) => row.slice());
    const hitTile = board[target.y][target.x];
    const crackedFrost = hitTile.frostHealth === 2;
    if (crackedFrost) {
      // Project 8: 1st raccoon unit cracks intact frost (2 -> 1) and releases the tile as SOLID for a 2nd raccoon unit.
      board[target.y][target.x] = { ...hitTile, state: 'SOLID', frostHealth: 1 as const, isHidden: false };
    } else {
      board[target.y][target.x] = {
        ...hitTile,
        state: 'EMPTY',
        isAccessible: false,
        isHidden: false,
        frostHealth: undefined,
      };
      collectedByColor.set(hitTile.colorId, (collectedByColor.get(hitTile.colorId) ?? 0) + 1);
    }
    pickedUp = true;
    progress -= pathLength;
    if (progress < pathLength) {
      collectors.push({ ...collector, path: [...collector.path].reverse(), progress, phase: 'returning', crackedFrost });
    } else {
      deliveredBySlot.set(collector.slotId, (deliveredBySlot.get(collector.slotId) ?? 0) + 1);
    }
  }

  if (pickedUp) {
    if (boardCovers?.length && collectedByColor.size > 0) {
      boardCovers = applyCollectedCubesToCovers(boardCovers, collectedByColor, level.palette);
    }
    board = refreshAccessibility(board, dual, boardCovers);
  }

  let slots = state.slots;
  if (deliveredBySlot.size > 0 || pickedUp) {
    const open = pickedUp ? reachableColors(board) : null;
    const inFlightAfter = new Map<string, number>();
    for (const c of collectors) {
      inFlightAfter.set(c.slotId, (inFlightAfter.get(c.slotId) ?? 0) + 1);
    }
    const updatedSlots: HoldingSlot[] = [];
    for (const slot of state.slots) {
      const delivered = deliveredBySlot.get(slot.id) ?? 0;
      const remainingCount = slot.remainingCount - delivered;
      if (remainingCount <= 0) continue;
      const inFlight = inFlightAfter.get(slot.id) ?? 0;
      const wokeUp = open !== null && slot.status === 'PARKED' && remainingCount - inFlight > 0 && open.has(slot.colorId);
      const nextStatus: SlotStatus = wokeUp ? 'SPAWNING' : inFlight === 0 && open !== null && !open.has(slot.colorId) ? 'PARKED' : slot.status;
      if (delivered > 0 || nextStatus !== slot.status) {
        updatedSlots.push({ ...slot, remainingCount, status: nextStatus });
      } else {
        updatedSlots.push(slot);
      }
    }
    slots = stripOrphanSlotHitches(updatedSlots);
  }

  return { ...state, board, ...(boardCovers ? { boardCovers } : {}), slots, collectors, elapsedSeconds };
}

function stepSimulation(state: GameState, steps = 1): GameState {
  const count = Math.min(25, Math.max(1, Math.floor(steps)));
  let curr = state;
  const spawnSteps = finishingFlight(curr) ? 4 : spawnStepsForSize(curr.board.length);
  for (let i = 0; i < count; i += 1) {
    if (!curr.clockStarted && curr.slots.length === 0 && curr.collectors.length === 0) break;
    if (isComplete(curr) || isJam(curr)) break;
    if (curr.simSteps % spawnSteps === 0) {
      curr = spawnTick(curr);
    }
    curr = advanceCollectors(curr, SIM_STEP_SECONDS);
    curr = { ...curr, simSteps: curr.simSteps + 1 };
  }
  return curr;
}

export function gameReducer(state: GameState, action: GameAction): GameState {
  if (typeof import.meta.env !== 'undefined' && import.meta.env.DEV && action.type === 'DEV_FINISH') {
    const level = activeLevel(state);
    return {
      ...state,
      board: state.board.map((row) =>
        row.map((tile) => ({ ...tile, state: 'EMPTY' as const, isAccessible: false, isHidden: false, isCovered: false, frostHealth: undefined })),
      ),
      ...(state.boardCovers
        ? {
            boardCovers: state.boardCovers.map((cover) => ({
              ...cover,
              unlocked: true,
              requirements: cover.requirements.map((req) => ({ ...req, remaining: 0 })),
            })),
          }
        : {}),
      columns: state.columns.map(() => []),
      slots: [],
      collectors: [],
      clockStarted: true,
      devFinished: true,
      elapsedSeconds: state.clockStarted && state.elapsedSeconds >= 1 ? state.elapsedSeconds : Math.round(parSeconds(level) * 0.72),
    };
  }
  switch (action.type) {
    case 'SELECT': {
      const next = selectBlock(state, action.column);
      if (next === state) return state;
      return { ...next, actionLog: [...state.actionLog, { step: state.simSteps, t: 'S', c: action.column }] };
    }
    case 'PICK_UP_SLOT': {
      const next = pickUpSlot(state, action.slotIndex);
      if (next === state) return state;
      return { ...next, actionLog: [...state.actionLog, { step: state.simSteps, t: 'P', i: action.slotIndex }] };
    }
    case 'ADD_SLOT':
      return state.slotCapacity >= MAX_SLOTS
        ? state
        : {
            ...state,
            slotCapacity: state.slotCapacity + 1,
            actionLog: [...state.actionLog, { step: state.simSteps, t: 'A' }],
          };
    case 'SHUFFLE': {
      const next = shuffleQueue(state, action.seed);
      return { ...next, actionLog: [...state.actionLog, { step: state.simSteps, t: 'H', s: action.seed }] };
    }
    case 'CLEAR_COLOR': {
      const next = clearColor(state, action.colorId);
      if (next === state) return state;
      return { ...next, actionLog: [...state.actionLog, { step: state.simSteps, t: 'C', k: action.colorId }] };
    }
    case 'REVIVE_CLEAR_SLOTS': {
      const count = action.count ?? 2;
      const next = reviveClearSlots(state, count);
      if (next === state) return state;
      return { ...next, actionLog: [...state.actionLog, { step: state.simSteps, t: 'R', n: count }] };
    }
    case 'STEP':
      return stepSimulation(state, action.steps);
    case 'TICK':
      return spawnTick(state);
    case 'ADVANCE':
      return advanceCollectors(state, action.deltaSeconds);
    case 'UNDO': {
      const previous = state.undoStack[state.undoStack.length - 1];
      if (!previous) return state;
      return {
        ...state,
        ...previous,
        undoStack: state.undoStack.slice(0, -1),
        actionLog: [...state.actionLog, { step: state.simSteps, t: 'U' }],
      };
    }
    case 'RESTORE':
      return action.state;
    case 'RESTART': {
      const nextCustom = action.customLevel ?? (state.customLevel?.id === action.levelId ? state.customLevel : undefined);
      return createGame(nextCustom ?? action.levelId);
    }
    default:
      return state;
  }
}

/** Cozy target time (in simulation seconds, rounded to 5s) kept for Level Studio heuristics. */
export function parSeconds(level: Level): number {
  const size = level.board.length;
  const tiles = level.board.reduce((sum, row) => sum + row.filter((colorId) => colorId > 0).length, 0);
  const blocks = buildReversePeelQueue(level).reduce((sum, column) => sum + column.length, 0);
  const tierAllowance =
    level.difficulty.tier === 'Easy' ? 0 : level.difficulty.tier === 'Normal' ? 10 : level.difficulty.tier === 'Hard' ? 20 : 25;
  const perTileSec = size >= 30 ? 0.145 : size >= 26 ? 0.175 : 0.22;
  const raw = tiles * perTileSec + blocks * 1.2 + tierAllowance;
  return Math.max(35, Math.round(raw / 5) * 5);
}

/** Computes stars (3 clean / 2 booster), points, and exact Colony Flow coin payout: 12 + floor(level/5) + 8 clean. */
export function scoreLevelClear(level: Level, elapsedSeconds: number, usedBooster = false): ScoreBreakdown {
  const stars: 2 | 3 = usedBooster ? 2 : 3;
  const clearSeconds = Math.max(1, Math.round(elapsedSeconds));
  const par = parSeconds(level);
  const beatPar = clearSeconds <= par;
  const tiles = level.board.reduce((sum, row) => sum + row.filter((colorId) => colorId > 0).length, 0);
  const basePoints = tiles * 10;
  const speedPoints = 0;
  const cleanPoints = usedBooster ? 0 : 300;
  const totalPoints = basePoints + cleanPoints;
  const baseCoins = 12 + Math.floor(level.id / 5) + (usedBooster ? 0 : 8);
  const speedCoins = 0;
  return {
    stars,
    clearSeconds,
    parSeconds: par,
    beatPar,
    basePoints,
    speedPoints,
    cleanPoints,
    totalPoints,
    baseCoins,
    speedCoins,
    totalCoins: baseCoins,
  };
}

export function collectorPosition(collector: Collector, progressOffset = 0): Point {
  const progress = Math.max(0, Math.min(collector.path.length - 1, collector.progress + progressOffset));
  const segment = Math.min(Math.floor(progress), collector.path.length - 2);
  const fraction = Math.max(0, Math.min(1, progress - segment));
  const start = collector.path[Math.max(0, segment)];
  const end = collector.path[segment + 1] ?? start;
  return { x: start.x + (end.x - start.x) * fraction, y: start.y + (end.y - start.y) * fraction };
}

export function totalRemainingTiles(board: Tile[][]): number {
  return board.reduce((total, row) => total + row.filter((tile) => tile.state !== 'EMPTY').length, 0);
}

export function isJam(state: GameState): boolean {
  if (state.collectors.length > 0) return false;
  if (state.slots.length < state.slotCapacity) {
    const layout = activeLevel(state).campaignLayout;
    const lockedKeys = remainingKeys(state.board);
    if (
      !layout ||
      (state.slots.length === 0 &&
        !state.columns.some((column) => column[0]?.pollenCache || isBlockKeyLocked(column[0], lockedKeys)))
    ) {
      return false;
    }
    const awaitingPollen = Boolean(layout.pollination?.cache) && remainingPollen(state.board) > 0;
    const canDispatch = state.columns.some((column) => {
      const top = column[0];
      return (
        top &&
        !top.isLocked &&
        !(top.pollenCache && awaitingPollen) &&
        !isBlockKeyLocked(top, lockedKeys) &&
        state.slots.length + supplyBundleSize(state.columns, top) <= state.slotCapacity
      );
    });
    if (canDispatch) return false;
  }
  const open = reachableColors(state.board);
  return !state.slots.some((slot) => open.has(slot.colorId));
}

export function isComplete(state: GameState): boolean {
  return totalRemainingTiles(state.board) === 0 && state.collectors.length === 0 && state.slots.length === 0;
}

export const SIM_STEP_MS = SIM_STEP_SECONDS * 1000;

export interface CompetitiveClockState {
  /** Authoritative competitive clear time in ms = real decision time + normalized 1x simulation time. */
  competitiveTimeMs: number;
  /** Sub-step simulation accumulator in ms (already multiplied by playback multiplier). */
  accumSimMs: number;
  /** Becomes true after the player's first committed move or resumed nonzero clock. */
  started: boolean;
  /** Normalized 50 Hz simulation steps advanced under this clock. */
  normalizedSimSteps: number;
  /** Whether visual playback was in 3.5x Final Harvest mode on the last advance. */
  finalHarvestActive: boolean;
}

export function createCompetitiveClock(initialElapsedMs = 0, normalizedSimSteps = 0): CompetitiveClockState {
  const safeMs = Number.isFinite(initialElapsedMs) ? Math.max(0, initialElapsedMs) : 0;
  return {
    competitiveTimeMs: safeMs,
    accumSimMs: 0,
    started: safeMs > 0 || normalizedSimSteps > 0,
    normalizedSimSteps: Math.max(0, Math.floor(normalizedSimSteps)),
    finalHarvestActive: false,
  };
}

/** True whenever bees/tractors are actively spawning from slots or flying on the board. */
export function hasActiveSimulationWork(state: Pick<GameState, 'slots' | 'collectors'>): boolean {
  return state.slots.some((slot) => slot.status === 'SPAWNING') || state.collectors.length > 0;
}

/** Visual playback multiplier during active simulation work (`6x` Final Harvest sweep around full perimeter road, `1x`/`2x` otherwise; `1x` in Showdown). Competitive timing always records exact `1x`-normalized steps. */
export function playbackMultiplier(speed: 1 | 2, finalHarvestActive: boolean, isShowdown = false): number {
  if (isShowdown) return 1;
  if (finalHarvestActive) return 6;
  return speed === 2 ? 2 : 1;
}

/**
 * 4-condition deterministic Final Harvest gate:
 * 1. Zero further player decisions required (columns empty, zero unrevealed mystery blocks, zero locked key crates).
 * 2. Every remaining active board tile (respecting `frostHealth === 2 ? 2 : 1`) is covered by queued slots + outbound collectors.
 * 3. Zero holding-slot deadlock possible (verified via pure bounded lookahead proving `isComplete && !isJam`).
 * 4. Zero boosters required.
 */
export function isFinalHarvestEligible(state: GameState): boolean {
  if (isComplete(state) || isJam(state)) return false;
  if (!hasActiveSimulationWork(state)) return false;

  // Condition 1: zero remaining queue choices, unrevealed Mystery Baskets, or locked crates.
  if (state.columns.some((col) => col.length > 0 || col.some((block) => block.isMystery))) return false;
  const pollenPending = remainingPollen(state.board) > 0;
  if (
    state.slots.some(
      (slot) => slot.isMystery || slot.isLocked || Boolean(slot.lockKeyId) || (Boolean(slot.pollenCache) && pollenPending),
    )
  ) {
    return false;
  }

  // Condition 2: count remaining tile hits needed by color and confirm active slots cover all of them.
  if (hasLockedBoardCovers(state.boardCovers)) return false;
  const neededHitsByColor = new Map<number, number>();
  let sealedActiveCount = 0;
  for (let r = 0; r < state.board.length; r += 1) {
    const row = state.board[r];
    for (let c = 0; c < row.length; c += 1) {
      const tile = row[c];
      if (tile.state === 'EMPTY') continue;
      if (tile.isSealed || tile.isCovered) {
        sealedActiveCount += 1;
      }
      const hits = tile.frostHealth === 2 ? 2 : 1;
      neededHitsByColor.set(tile.colorId, (neededHitsByColor.get(tile.colorId) ?? 0) + hits);
    }
  }
  if (sealedActiveCount > 0) return false;

  const returningBySlot = new Map<string, number>();
  for (const collector of state.collectors) {
    if (collector.phase === 'returning') {
      returningBySlot.set(collector.slotId, (returningBySlot.get(collector.slotId) ?? 0) + 1);
    }
  }

  const availableHitsByColor = new Map<number, number>();
  for (const slot of state.slots) {
    const returning = returningBySlot.get(slot.id) ?? 0;
    const uncollectedHits = Math.max(0, slot.remainingCount - returning);
    if (uncollectedHits > 0) {
      availableHitsByColor.set(slot.colorId, (availableHitsByColor.get(slot.colorId) ?? 0) + uncollectedHits);
    }
  }

  for (const [colorId, needed] of neededHitsByColor) {
    if ((availableHitsByColor.get(colorId) ?? 0) < needed) {
      return false;
    }
  }

  // Conditions 3 & 4: pure bounded lookahead proving auto-completion without deadlock or boosters.
  let sim: GameState = { ...state, undoStack: [] };
  const maxChunks = 320; // up to 8,000 normalized steps (160 simulated seconds)
  for (let chunk = 0; chunk < maxChunks; chunk += 1) {
    if (isComplete(sim)) return true;
    if (isJam(sim)) return false;
    if (!hasActiveSimulationWork(sim)) return false;
    const next = stepSimulation(sim, 25);
    if (next === sim || next.simSteps === sim.simSteps) break;
    sim = next;
  }
  return isComplete(sim) && !isJam(sim);
}

export interface NormalizedClockAdvanceResult {
  state: GameState;
  clock: CompetitiveClockState;
  stepsExecuted: number;
  decisionMsAdded: number;
  simMsAdded: number;
  playbackSpeed: number;
}

/**
 * Advances simulation and competitive clock using a single non-double-counting model:
 * - While idle (`!hasActiveSimulationWork`), `competitiveTimeMs` advances by `dtWallMs` (`1x` decision time).
 * - While active (`hasActiveSimulationWork`), visual playback runs at `1x`, `2x`, or `3.5x` (Final Harvest),
 *   executing discrete `1x`-normalized 20ms steps (`SIM_STEP_MS`) and adding exact `stepsExecuted * 20ms`
 *   to `competitiveTimeMs`. If simulation finishes mid-frame at step `k < targetSteps`, only the remaining
 *   idle fraction of wall time accrues `1x` decision time — zero double-counting and zero speed drift.
 */
export function advanceNormalizedClockAndSimulation(
  state: GameState,
  clock: CompetitiveClockState,
  dtWallMs: number,
  options: {
    speed: 1 | 2;
    paused: boolean;
    isShowdown?: boolean;
    maxStepsPerTick?: number;
  },
): NormalizedClockAdvanceResult {
  const started = clock.started || state.clockStarted || clock.competitiveTimeMs > 0 || state.simSteps > 0;
  const wallMs = Number.isFinite(dtWallMs) ? Math.max(0, dtWallMs) : 0;

  if (options.paused || !started || isComplete(state) || isJam(state)) {
    const nextClock: CompetitiveClockState = {
      ...clock,
      started,
      finalHarvestActive: false,
    };
    return {
      state,
      clock: nextClock,
      stepsExecuted: 0,
      decisionMsAdded: 0,
      simMsAdded: 0,
      playbackSpeed: playbackMultiplier(options.speed, false, options.isShowdown),
    };
  }

  if (!hasActiveSimulationWork(state)) {
    const nextClock: CompetitiveClockState = {
      competitiveTimeMs: clock.competitiveTimeMs + wallMs,
      accumSimMs: 0,
      started: true,
      normalizedSimSteps: clock.normalizedSimSteps,
      finalHarvestActive: false,
    };
    return {
      state,
      clock: nextClock,
      stepsExecuted: 0,
      decisionMsAdded: wallMs,
      simMsAdded: 0,
      playbackSpeed: 1,
    };
  }

  const finalHarvestActive =
    !options.isShowdown &&
    ((clock.finalHarvestActive && state.columns.every((col) => col.length === 0)) || isFinalHarvestEligible(state));
  const mult = playbackMultiplier(options.speed, finalHarvestActive, options.isShowdown);
  const prevAccumSimMs = Math.max(0, clock.accumSimMs);
  const totalAccumSimMs = prevAccumSimMs + wallMs * mult;
  const maxSteps = Math.max(1, options.maxStepsPerTick ?? 500);
  const targetSteps = Math.min(maxSteps, Math.floor(totalAccumSimMs / SIM_STEP_MS));

  let curr = state;
  let stepsExecuted = 0;

  for (let i = 0; i < targetSteps; i += 1) {
    if (isComplete(curr) || isJam(curr) || !hasActiveSimulationWork(curr)) break;
    const next = stepSimulation(curr, 1);
    if (next === curr || next.simSteps === curr.simSteps) break;
    curr = next;
    stepsExecuted += 1;
  }

  const simMsAdded = stepsExecuted * SIM_STEP_MS;
  const finishedMidFrame =
    stepsExecuted > 0 && (isComplete(curr) || isJam(curr) || !hasActiveSimulationWork(curr));

  let decisionMsAdded = 0;
  let nextAccumSimMs = Math.max(0, totalAccumSimMs - simMsAdded);

  if (finishedMidFrame) {
    const simNeededFromFrameMs = Math.max(0, simMsAdded - prevAccumSimMs);
    const usedWallMs = Math.min(wallMs, simNeededFromFrameMs / mult);
    const remainingIdleWallMs = Math.max(0, wallMs - usedWallMs);
    if (!isComplete(curr) && !isJam(curr)) {
      decisionMsAdded = remainingIdleWallMs;
    }
    nextAccumSimMs = 0;
  }

  const nextClock: CompetitiveClockState = {
    competitiveTimeMs: clock.competitiveTimeMs + simMsAdded + decisionMsAdded,
    accumSimMs: nextAccumSimMs,
    started: true,
    normalizedSimSteps: clock.normalizedSimSteps + stepsExecuted,
    finalHarvestActive: finalHarvestActive && !isComplete(curr) && !isJam(curr) && hasActiveSimulationWork(curr),
  };

  return {
    state: curr,
    clock: nextClock,
    stepsExecuted,
    decisionMsAdded,
    simMsAdded,
    playbackSpeed: mult,
  };
}
