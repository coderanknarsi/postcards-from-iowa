import { LEVELS } from './levels';
import type { BoardKeySpec, CampaignLayout } from './campaignLayout';

export { CHAPTERS, dailyChallengeLevel, ILLUSTRATED_LEVEL_KEYS, LEGACY_CAMPAIGN_LEVELS, LEVELS, withBackground } from './levels';
export { SHOWCASE_CATEGORIES, STOP_CATEGORIES, showcaseCoverage } from './countyShowcase';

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
  /** Color-matched key sitting in a recessed keyhole on this tile; collected as soon as a path reaches it. */
  keyId?: string;
  keyHex?: string;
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
}

export type LoggedAction =
  | { step: number; t: 'S'; c: number }
  | { step: number; t: 'P'; i: number }
  | { step: number; t: 'A' }
  | { step: number; t: 'H'; s: number }
  | { step: number; t: 'C'; k: number }
  | { step: number; t: 'R'; n: number };

export interface GameState extends Snapshot {
  levelId: number;
  /** Present when playing a dynamically generated Daily Iowa Challenge level. */
  customLevel?: Level;
  undoStack: Snapshot[];
  /** Holding slots this level (5, or up to 7 after Extra Slot boosters). Not part of undo snapshots. */
  slotCapacity: number;
  /** Elapsed simulation seconds since the player's first move (scales with 1x/2x so speed boost stays fair). */
  elapsedSeconds: number;
  /** Becomes true once the player makes their first move on the level. */
  clockStarted: boolean;
  /** Deterministic 50 Hz fixed-step counter since clockStarted (used for anti-cheat replay proofs). */
  simSteps: number;
  /** Compact log of player taps and boosters for deterministic replay verification. */
  actionLog: LoggedAction[];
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

function finishingFlight(state: GameState): boolean {
  return Boolean(activeLevel(state).campaignLayout) && state.columns.every((column) => column.length === 0);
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

interface Reach {
  size: number;
  paddedWidth: number;
  /** Shortest total steps (barn -> gravel road / cleared board path -> tile), or -1 if blocked. */
  dist: Int32Array;
  /** Padded-grid index of the adjacent passable cell from which the tractor grabs each tile (-1 if unreachable). */
  approach: Int32Array;
  /** BFS parent pointer on the `(size + 2) x (size + 2)` padded grid (`-1` at barn origins). */
  parent: Int32Array;
}

const PADDED_NEIGHBORS = [
  [0, 1],
  [-1, 0],
  [1, 0],
  [0, -1],
] as const;

// Tractors travel from the barn around the 4-sided perimeter gravel road AND through any cleared (`EMPTY`)
// orthogonal path on the board to reach any unblocked `SOLID` tile.
function computeReach(board: Tile[][], dual = false): Reach {
  const size = board.length;
  const homes = homePoints(size, dual);
  const paddedWidth = size + 2;
  const paddedTotal = paddedWidth * paddedWidth;
  const passDist = new Int32Array(paddedTotal).fill(-1);
  const parent = new Int32Array(paddedTotal).fill(-1);
  const queue = new Int32Array(paddedTotal);
  let head = 0;
  let tail = 0;

  for (let h = 0; h < homes.length; h += 1) {
    const startIdx = (size + 1) * paddedWidth + (homes[h].x + 1);
    if (passDist[startIdx] < 0) {
      passDist[startIdx] = 0;
      queue[tail++] = startIdx;
    }
  }

  const isRoad = (px: number, py: number) =>
    px === 0 || px === paddedWidth - 1 || py === 0 || py === paddedWidth - 1;

  while (head < tail) {
    const u = queue[head++];
    const ux = u % paddedWidth;
    const uy = (u - ux) / paddedWidth;
    const nextDist = passDist[u] + 1;

    // Prefer perimeter gravel-road cells on distance ties so tractors ride the road smoothly before turning in.
    for (let pass = 0; pass < 2; pass += 1) {
      for (const [dx, dy] of PADDED_NEIGHBORS) {
        const vx = ux + dx;
        const vy = uy + dy;
        if (vx < 0 || vx >= paddedWidth || vy < 0 || vy >= paddedWidth) continue;
        const vIdx = vy * paddedWidth + vx;
        if (passDist[vIdx] >= 0) continue;
        const road = isRoad(vx, vy);
        if (pass === 0 ? !road : road) continue;
        if (!road && board[vy - 1][vx - 1].state !== 'EMPTY') continue;
        passDist[vIdx] = nextDist;
        parent[vIdx] = u;
        queue[tail++] = vIdx;
      }
    }
  }

  const total = size * size;
  const dist = new Int32Array(total).fill(-1);
  const approach = new Int32Array(total).fill(-1);

  for (let ty = 0; ty < size; ty += 1) {
    for (let tx = 0; tx < size; tx += 1) {
      if (board[ty][tx].state !== 'SOLID') continue;
      const px = tx + 1;
      const py = ty + 1;
      let bestN = -1;
      let bestD = Number.POSITIVE_INFINITY;
      let bestIsRoad = false;
      for (const [dx, dy] of PADDED_NEIGHBORS) {
        const nx = px + dx;
        const ny = py + dy;
        const nIdx = ny * paddedWidth + nx;
        const d = passDist[nIdx];
        if (d < 0) continue;
        const road = isRoad(nx, ny);
        if (d < bestD || (d === bestD && road && !bestIsRoad)) {
          bestD = d;
          bestN = nIdx;
          bestIsRoad = road;
        }
      }
      if (bestN >= 0) {
        const idx = ty * size + tx;
        dist[idx] = bestD + 1;
        approach[idx] = bestN;
      }
    }
  }

  return { size, paddedWidth, dist, approach, parent };
}

function bestApproach(reach: Reach, target: Point): number {
  if (target.x < 0 || target.y < 0 || target.x >= reach.size || target.y >= reach.size) return -1;
  const idx = target.y * reach.size + target.x;
  return reach.dist[idx] >= 0 ? idx : -1;
}

function pathTo(reach: Reach, target: Point): Point[] | null {
  const idx = bestApproach(reach, target);
  if (idx < 0) return null;
  const { paddedWidth, approach, parent } = reach;
  const path: Point[] = [];
  let cur = approach[idx];
  while (cur >= 0) {
    const px = cur % paddedWidth;
    const py = (cur - px) / paddedWidth;
    path.push({ x: px - 1, y: py - 1 });
    cur = parent[cur];
  }
  path.reverse();
  path.push({ x: target.x, y: target.y });
  return path;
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

function refreshAccessibility(board: Tile[][], dual = false): Tile[][] {
  const reach = computeReach(board, dual);
  const pollenNeeded = remainingPollen(board);
  return board.map((row, r) =>
    row.map((tile, c) => {
      const isSealed = tile.seal ? pollenNeeded > 0 : undefined;
      const isAccessible = tile.state === 'SOLID' && !isSealed && bestApproach(reach, { x: c, y: r }) >= 0;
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
        tile.keyId === nextKeyId
      ) {
        return tile;
      }
      return { ...tile, isAccessible, isHidden: nextHidden, isSealed, keyId: nextKeyId, keyHex: nextKeyHex };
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

function seedHiddenBoardTiles(board: Tile[][], rate: number, seed: number): Tile[][] {
  if (rate <= 0) return board;
  const size = board.length;
  const eligible: Point[] = [];
  for (let r = 0; r < size - 1; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const tile = board[r][c];
      if (tile.state !== 'SOLID' || tile.isAccessible || tile.seal || tile.pollen || tile.keyId) continue;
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

function freshBoard(level: Level, withHidden = true): Tile[][] {
  const dual = levelHasDualBarns(level);
  const size = level.board.length;
  const objective = level.campaignLayout?.pollination;
  const flowers = new Set(objective?.flowers.map(({ x, y }) => y * size + x));
  const region = new Set(objective?.region.map(({ x, y }) => y * size + x));
  const keyMap = new Map<number, BoardKeySpec>();
  for (const k of level.campaignLayout?.keys ?? []) {
    keyMap.set(k.y * size + k.x, k);
  }
  const base = refreshAccessibility(
    level.board.map((row, y) =>
      row.map((colorId, x) => {
        const keySpec = keyMap.get(y * size + x);
        return {
          colorId,
          state: colorId === 0 ? ('EMPTY' as const) : ('SOLID' as const),
          isAccessible: false,
          ...(flowers.has(y * size + x) ? { pollen: true } : {}),
          ...(region.has(y * size + x) ? { seal: true } : {}),
          ...(keySpec && colorId > 0 ? { keyId: keySpec.id, keyHex: keySpec.hex } : {}),
        };
      }),
    ),
    dual,
  );
  if (!withHidden || !(level.difficulty.hiddenTileRate && level.difficulty.hiddenTileRate > 0)) return base;
  return seedHiddenBoardTiles(base, level.difficulty.hiddenTileRate, level.difficulty.seed);
}

function countColors(board: number[][]): Map<number, number> {
  const counts = new Map<number, number>();
  board.flat().forEach((colorId) => {
    if (colorId > 0) counts.set(colorId, (counts.get(colorId) ?? 0) + 1);
  });
  return counts;
}

function emitBlocks(level: Level, difficulty: Difficulty): SupplyBlock[] {
  const { minBlock, maxBlock, layerSpan } = difficulty;
  const dual = levelHasDualBarns(level);
  let board = freshBoard(level, false);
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
    board = refreshAccessibility(
      board.map((row, r) =>
        row.map((tile, c) =>
          peeled.has(r * board.length + c) ? { ...tile, state: 'EMPTY' as const, isAccessible: false } : tile,
        ),
      ),
      dual,
    );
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

  const expected = countColors(level.board);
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

interface PlanSlot {
  colorId: number;
  remaining: number;
}

function boardCleared(board: Tile[][]): boolean {
  return board.every((row) => row.every((tile) => tile.state === 'EMPTY'));
}

function reachableColors(board: Tile[][]): Set<number> {
  const colors = new Set<number>();
  board.forEach((row) => row.forEach((tile) => tile.state === 'SOLID' && tile.isAccessible && colors.add(tile.colorId)));
  return colors;
}

// Runs every holding slot to a standstill: the result of placing a block and waiting for the crews.
function settle(board: Tile[][], slots: PlanSlot[], dual = false): { board: Tile[][]; slots: PlanSlot[] } {
  let current = board;
  let active = slots.map((slot) => ({ ...slot }));
  for (;;) {
    const reach = computeReach(current, dual);
    let next: Tile[][] | null = null;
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
      candidates.sort((a, b) => a.d - b.d);
      const take = candidates.slice(0, slot.remaining);
      const grid: Tile[][] = next ?? current.map((row) => row.slice());
      next = grid;
      take.forEach(({ x, y }) => {
        grid[y][x] = { ...grid[y][x], state: 'EMPTY', isAccessible: false, isHidden: false };
      });
      slot.remaining -= take.length;
    }
    active = active.filter((slot) => slot.remaining > 0);
    if (!next) return { board: current, slots: active };
    current = refreshAccessibility(next, dual);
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

function normalizeColumns(columns: SupplyBlock[][], taper = false): SupplyBlock[][] {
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
function takeTopChoice(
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
    // A dispatch releases only legacy passive locks that were already exposed in other columns.
    const unlocked = top?.isLocked && !drop.has(top.id) ? [{ ...top, isLocked: false }, ...col.slice(1)] : col;
    return unlocked.filter((item) => !drop.has(item.id));
  });
  return { columns: normalizeColumns(popped, taper), taken };
}

// Depth-first search for a winning pick order. Returns the column picks, or null if none was found.
export function solveQueue(level: Level, columns: SupplyBlock[][], nodeBudget = 2500): number[] | null {
  const dual = levelHasDualBarns(level);
  const taper = Boolean(level.campaignLayout);
  const failed = new Set<string>();
  const picks: number[] = [];
  let nodes = 0;

  const search = (board: Tile[][], currentCols: SupplyBlock[][], slots: PlanSlot[]): boolean => {
    if (boardCleared(board)) return true;
    if (slots.length >= SLOT_COUNT || nodes > nodeBudget) return false;
    nodes += 1;
    const lockedKeys = remainingKeys(board);
    const colKey = currentCols
      .map((col) => col.map((b) => (b.isLocked ? `${b.id}!` : b.id)).join('.'))
      .join('/');
    const keyTag = lockedKeys.size > 0 ? `|k:${[...lockedKeys].sort().join(',')}` : '';
    const key = `${colKey}|${slots.map((slot) => `${slot.colorId}:${slot.remaining}`).sort().join(',')}${keyTag}`;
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
      const next = settle(board, [...slots, ...added], dual);
      if (search(next.board, move.columns, next.slots)) return true;
      picks.pop();
      if (nodes > nodeBudget) return false;
    }
    failed.add(key);
    return false;
  };

  return search(freshBoard(level), normalizeColumns(columns, taper), []) ? picks : null;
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
  let board = freshBoard(level);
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
    ({ board, slots } = settle(board, [...slots, ...added], dual));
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
  }

  const objective = level.campaignLayout?.pollination;
  if (objective?.cache) {
    columns = addPollenCache(level, columns, objective.region);
    if (!columns) return null;
  }

  const mysteryRandom = seededRandom(seed ^ 0x5bd1e995);
  return columns.map((column) =>
    column.map((block, row) => ({
      ...block,
      // Hitched and padlocked boxes stay distinct from "?" mystery cubes. Mystery cubes stay hidden until tapped!
      isMystery:
        row > 0 &&
        !block.linkId &&
        !block.isLocked &&
        !block.lockKeyId &&
        !block.pollenCache &&
        mysteryRandom() < difficulty.mysteryRate,
    })),
  );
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
  const board = freshBoard(level);
  return {
    board,
    columns: normalizeColumns(columns, Boolean(level.campaignLayout)),
    slots: [],
    collectors: [],
    nextCollectorId: 1,
    levelId: level.id,
    customLevel: level,
    undoStack: [],
    slotCapacity: SLOT_COUNT,
    elapsedSeconds: 0,
    clockStarted: false,
    simSteps: 0,
    actionLog: [],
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
    for (let chunks = 0; chunks < 240 && !isComplete(state) && !isJam(state) &&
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

  if (boardCopied) nextBoard = refreshAccessibility(nextBoard, dual);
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
  const recalled = recallSlotToColumns(state.board, state.columns, state.collectors, slot, levelHasDualBarns(level), Boolean(level.campaignLayout));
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
  // Shuffle uncovers any locked crate that lands on the top row for free (spec §3.10).
  const uncovered = columns.map((col) =>
    col[0]?.isLocked ? [{ ...col[0], isLocked: false }, ...col.slice(1)] : col,
  );
  return { ...state, columns: normalizeColumns(uncovered, Boolean(activeLevel(state).campaignLayout)), undoStack: [] };
}

export function canHarvestColor(board: Tile[][], colorId: number): boolean {
  return !board.some((row) => row.some((tile) => tile.colorId === colorId && tile.state !== 'EMPTY' && tile.isSealed));
}

function clearColor(state: GameState, colorId: number): GameState {
  // Harvest removes a whole color from the queue, so it cannot partially harvest a sealed color.
  if (!canHarvestColor(state.board, colorId)) return state;
  const level = activeLevel(state);
  const dual = levelHasDualBarns(level);
  const board = refreshAccessibility(
    state.board.map((row) =>
      row.map((tile) =>
        tile.colorId === colorId && tile.state !== 'EMPTY'
          ? { ...tile, state: 'EMPTY' as const, isAccessible: false, isHidden: false }
          : tile,
      ),
    ),
    dual,
  );
  const columns = normalizeColumns(
    state.columns.map((column) => column.filter((block) => block.colorId !== colorId)),
    Boolean(level.campaignLayout),
  );
  const slots = stripOrphanSlotHitches(state.slots.filter((slot) => slot.colorId !== colorId));
  return {
    ...state,
    board,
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
    ({ board, columns, collectors } = recallSlotToColumns(board, columns, collectors, slot, dual, Boolean(level.campaignLayout)));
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
    board.forEach((row, r) =>
      row.forEach((tile, c) => {
        if (tile.colorId !== slot.colorId || tile.state !== 'SOLID' || tile.isSealed) return;
        const approach = bestApproach(reach, { x: c, y: r });
        if (approach >= 0 && reach.dist[approach] < bestDistance) {
          bestDistance = reach.dist[approach];
          best = { x: c, y: r };
        }
      }),
    );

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
  const dual = levelHasDualBarns(activeLevel(state));
  const collectorSpeed = collectorSpeedForState(state);
  let board = state.board;
  let pickedUp = false;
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
    board[target.y][target.x] = { ...board[target.y][target.x], state: 'EMPTY', isAccessible: false, isHidden: false };
    pickedUp = true;
    progress -= pathLength;
    if (progress < pathLength) {
      collectors.push({ ...collector, path: [...collector.path].reverse(), progress, phase: 'returning' });
    } else {
      deliveredBySlot.set(collector.slotId, (deliveredBySlot.get(collector.slotId) ?? 0) + 1);
    }
  }

  if (pickedUp) {
    board = refreshAccessibility(board, dual);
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

  return { ...state, board, slots, collectors, elapsedSeconds };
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
        row.map((tile) => ({ ...tile, state: 'EMPTY' as const, isAccessible: false, isHidden: false })),
      ),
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
      return { ...state, ...previous, undoStack: state.undoStack.slice(0, -1) };
    }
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
