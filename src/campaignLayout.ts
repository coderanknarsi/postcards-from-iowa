import type { Level, Point } from './game';
import {
  DEFAULT_SEED_SACK_BRAND_LABEL,
  rectsOverlap,
  validateBoardCovers,
  type BoardCover,
  type BoardCoverKind,
  type BoardCoverRect,
} from './boardCovers';

export type KeyLockColor = 'cyan' | 'gold' | 'emerald' | 'rose';

export interface BoardKeySpec {
  id: string;
  color: KeyLockColor;
  hex: string;
  x: number;
  y: number;
}

export interface CampaignLayout {
  pollination?: { flowers: Point[]; region: Point[]; cache?: boolean };
  keys?: BoardKeySpec[];
  /** Project 8: 2-hit Frozen Tiles (`frostHealth: 2 -> 1 -> 0`, 2 raccoon units total per tile). */
  frozen?: Point[];
  /** Unified Midwest Board Covers (Counties 8–10+): Barn Doors, Burlap Seed Sacks, Dual-Color Barn Quilts. */
  boardCovers?: BoardCover[];
  queueVariant?: number;
}

const KEY_STYLES: ReadonlyArray<{ color: KeyLockColor; hex: string }> = [
  { color: 'cyan', hex: '#28c8ff' },
  { color: 'gold', hex: '#ffd026' },
  { color: 'emerald', hex: '#2ad65b' },
  { color: 'rose', hex: '#ff5c8a' },
];

const ORTHO = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

/** Computes BFS layer depth from perimeter/empty edges for every solid cell (1 = exposed on turn 0). */
function computeTileDepths(board: number[][]): number[][] {
  const size = board.length;
  const depth = Array.from({ length: size }, () => Array<number>(size).fill(0));
  const queue: Point[] = [];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (board[y][x] <= 0) continue;
      const touchesEdge = ORTHO.some(([dx, dy]) => {
        const nx = x + dx;
        const ny = y + dy;
        return nx < 0 || ny < 0 || nx >= size || ny >= size || board[ny][nx] <= 0;
      });
      if (touchesEdge) {
        depth[y][x] = 1;
        queue.push({ x, y });
      }
    }
  }
  let head = 0;
  while (head < queue.length) {
    const { x, y } = queue[head++];
    const nextD = depth[y][x] + 1;
    for (const [dx, dy] of ORTHO) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      if (board[ny][nx] <= 0 || depth[ny][nx] > 0) continue;
      depth[ny][nx] = nextD;
      queue.push({ x: nx, y: ny });
    }
  }
  return depth;
}

function pollinationFor(level: Level): CampaignLayout['pollination'] {
  // Keep >= 20 pollination levels and >= 8 Field Caches across Chapters 3–10 while leaving
  // Level 44 (Ch 5 Key & Lock intro), Level 64 (Ch 7 Frozen intro), and Level 100 (Ch 10 3-Cover Finale) unstacked.
  if (level.id < 24 || ![4, 8, 10].includes(level.chapterStep)) return undefined;
  if (level.id === 44 || level.id === 64 || level.id === 100) return undefined;
  const { board } = level;
  const size = board.length;
  const mid = (size - 1) / 2;
  const solid: Point[] = [];
  board.forEach((row, y) =>
    row.forEach((color, x) => {
      if (color > 0) solid.push({ x, y });
    }),
  );
  const region = solid.filter(({ x, y }) => {
    const radius = level.chapterStep === 10 ? 0.5 : 0.36;
    return (x - mid) ** 2 + (y - mid * 0.94) ** 2 <= (mid * radius) ** 2;
  });
  // Mark small patches at different exposed edges, well away from their own seal.
  const edge = solid.filter(
    ({ x, y }) =>
      Math.abs(x - mid) > mid * 0.45 && ORTHO.some(([dx, dy]) => !board[y + dy]?.[x + dx]),
  );
  const anchors =
    level.chapterStep === 10
      ? [
          [-0.8, 0.45],
          [0.8, 0.45],
          [0.7, -0.6],
        ]
      : [
          [-0.8, 0.45],
          [0.8, -0.15],
        ];
  const flowers = anchors.flatMap(([ax, ay]) =>
    edge
      .filter(({ x, y }) => (x - mid) * ax > 0 && (anchors.length === 2 || ax < 0 || (y >= mid) === (ay > 0)))
      .sort((a, b) => distance(a, ax, ay) - distance(b, ax, ay))
      .slice(0, 3),
  );
  if (new Set(flowers).size !== anchors.length * 3 || region.length === 0) {
    throw new Error(`Not enough flower or seal cells for ${level.key}.`);
  }
  return { flowers, region, cache: level.id >= 58 && [8, 10].includes(level.chapterStep) };

  function distance(point: Point, x: number, y: number) {
    return (point.x - mid * (1 + x)) ** 2 + (point.y - mid * (1 + y)) ** 2;
  }
}

/**
 * Places 1–3 Color-Matched Keys in buried interior pockets of the artwork following the 100-level
 * (and 990-level scalable) schedule:
 *   - Lv 1–40: ZERO Key & Lock (Lv 1–20 Core only; Lv 21–40 Mystery Baskets).
 *   - Lv 41–50: Introduce Key & Lock cleanly (Lv 43 single-key pure intro, Lv 44/47/49 2-key stops).
 *   - Lv 51–60: Combine Key & Lock with existing mechanics (Lv 53, 56, 57, 59).
 *   - Lv 61–70: Preserve clean room for Frozen Tiles intro on Lv 63–64 (Keys on Lv 66, 67, 69).
 *   - Lv 71–90: Selectively combine Key & Lock with Mystery/Frozen (Lv 73, 77, 79, 83, 86, 87).
 *   - Lv 91–100: Advanced strategic mastery combinations (Lv 93, 96, 97, 99).
 *   - Lv 101+: Repeats cleanly on non-Easy, non-Recovery, non-Finale steps across 99+ counties.
 * Never placed on Pollination stops, Easy openers (Steps 1–2), Recovery (Step 5), or County Finales (Step 10).
 */
function boardKeysFor(level: Level, hasPollination: boolean): BoardKeySpec[] | undefined {
  const step = level.chapterStep;
  if (hasPollination || level.id < 41 || step === 1 || step === 2 || step === 5 || step === 10) {
    return undefined;
  }
  let desiredCount = 0;
  if (level.id <= 50) {
    // Chapter 5 (Lv 41–50): Key & Lock intro band (4 stops: Lv 43, 44, 47, 49)
    if (step === 3) desiredCount = 1; // Gentle single-key pure intro on Level 43
    else if (step === 4 || step === 7 || step === 9) desiredCount = 2;
  } else if (level.id <= 60) {
    // Chapter 6 (Lv 51–60): Combine Key & Lock with Mystery Baskets (4 stops: Lv 53, 56, 57, 59)
    if (step === 3 || step === 6 || step === 7) desiredCount = 2;
    else if (step === 9) desiredCount = 3;
  } else if (level.id <= 70) {
    // Chapter 7 (Lv 61–70): Frozen Tiles intro on Steps 3–4; Key & Lock on Steps 6, 7, 9 (3 stops)
    if (step === 6) desiredCount = 2;
    else if (step === 7 || step === 9) desiredCount = 3;
  } else if (level.id <= 80) {
    // Chapter 8 (Lv 71–80): Selective combinations (3 stops: Lv 73, 77, 79)
    if (step === 3 || step === 7) desiredCount = 2;
    else if (step === 9) desiredCount = 3;
  } else if (level.id <= 90) {
    // Chapter 9 (Lv 81–90): Selective combinations (3 stops: Lv 83, 86, 87)
    if (step === 3 || step === 6) desiredCount = 2;
    else if (step === 7) desiredCount = 3;
  } else if (level.id <= 100) {
    // Chapter 10 (Lv 91–100): Mastery combinations (4 stops: Lv 93, 96, 97, 99)
    if (step === 3 || step === 6) desiredCount = 2;
    else if (step === 7 || step === 9) desiredCount = 3;
  } else {
    // Expanded chapters (Lv 101–990+): clean scalable cadence on non-recovery, non-finale stops
    if (step === 3 && level.chapter % 2 === 0) desiredCount = 2;
    else if (step === 6 && level.chapter % 2 === 1) desiredCount = 2;
    else if (step === 7) desiredCount = 3;
    else if (step === 9 && level.chapter % 3 !== 0) desiredCount = 3;
  }
  if (desiredCount <= 0) return undefined;

  const { board } = level;
  const size = board.length;
  const mid = (size - 1) / 2;
  const depths = computeTileDepths(board);

  // Eligible interior tiles: buried 3..6 layers in so the player must carve toward the key,
  // yet reachable well before the final 5% of the board.
  const minDepth = size >= 28 ? 3 : 2;
  const maxDepth = Math.max(minDepth + 2, Math.min(7, Math.floor(size * 0.24)));
  let candidates: Array<Point & { depth: number }> = [];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const d = depths[y][x];
      if (d >= minDepth && d <= maxDepth) {
        candidates.push({ x, y, depth: d });
      }
    }
  }
  if (candidates.length < desiredCount) {
    candidates = [];
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        if (depths[y][x] >= 2) candidates.push({ x, y, depth: depths[y][x] });
      }
    }
  }
  if (candidates.length === 0) return undefined;

  // Spread keys across distinct quadrants so each key creates a separate spatial carving target.
  const targetAnchors: Array<[number, number]> =
    desiredCount === 1
      ? [[0.35, -0.1]]
      : desiredCount === 2
        ? [
            [-0.45, -0.22],
            [0.48, 0.22],
          ]
        : [
            [-0.52, -0.12],
            [0.54, -0.25],
            [0.12, 0.52],
          ];

  const picked: BoardKeySpec[] = [];
  const minSeparation = Math.max(4, Math.floor(size * 0.22));
  for (let i = 0; i < Math.min(desiredCount, KEY_STYLES.length); i += 1) {
    const [ax, ay] = targetAnchors[i];
    const tx = mid * (1 + ax);
    const ty = mid * (1 + ay);
    const sorted = candidates
      .filter((pt) =>
        picked.every((prev) => Math.hypot(prev.x - pt.x, prev.y - pt.y) >= minSeparation),
      )
      .sort((a, b) => {
        const da = (a.x - tx) ** 2 + (a.y - ty) ** 2 + Math.abs(a.depth - (minDepth + 1)) * 4;
        const db = (b.x - tx) ** 2 + (b.y - ty) ** 2 + Math.abs(b.depth - (minDepth + 1)) * 4;
        return da - db;
      });
    const chosen = sorted[0];
    if (!chosen) break;
    const style = KEY_STYLES[i];
    picked.push({
      id: `${level.key}-key-${style.color}`,
      color: style.color,
      hex: style.hex,
      x: chosen.x,
      y: chosen.y,
    });
  }

  return picked.length > 0 ? picked : undefined;
}

/**
 * Deterministically picks a cohesive cluster of interior/mid-depth solid tiles for 2-hit Frozen Tiles
 * (avoiding seals, flowers, keys, and tiny colors with <4 tiles so crumb folding stays exact).
 * Reusable by both campaign levels (Lv 63–990+) and Project 11's Frozen Iowa seasonal collection.
 */
export function pickFrozenCluster(
  board: number[][],
  desiredCount: number,
  seed: number,
  forbiddenCoords?: ReadonlySet<number>,
): Point[] {
  if (desiredCount <= 0) return [];
  const size = board.length;
  const depths = computeTileDepths(board);
  const colorTotals = new Map<number, number>();
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const c = board[y][x];
      if (c > 0) colorTotals.set(c, (colorTotals.get(c) ?? 0) + 1);
    }
  }

  const eligible: Array<Point & { depth: number }> = [];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const c = board[y][x];
      if (c <= 0) continue;
      if ((colorTotals.get(c) ?? 0) < 4) continue;
      const idx = y * size + x;
      if (forbiddenCoords?.has(idx)) continue;
      const d = depths[y][x];
      if (d >= 1 && d <= Math.max(4, Math.floor(size * 0.22))) {
        eligible.push({ x, y, depth: d });
      }
    }
  }
  if (eligible.length === 0) return [];

  const eligibleMap = new Map<number, Point & { depth: number }>();
  for (const pt of eligible) eligibleMap.set(pt.y * size + pt.x, pt);

  const mid = (size - 1) / 2;
  const anchorOrder = [...eligible].sort((a, b) => {
    const scoreA = Math.abs(a.depth - 2) * 8 + ((a.x - mid) ** 2 + (a.y - mid) ** 2) * 0.05 + (((a.x * 31 + a.y * 17 + seed) >>> 0) % 7);
    const scoreB = Math.abs(b.depth - 2) * 8 + ((b.x - mid) ** 2 + (b.y - mid) ** 2) * 0.05 + (((b.x * 31 + b.y * 17 + seed) >>> 0) % 7);
    return scoreA - scoreB;
  });

  const picked: Point[] = [];
  const pickedSet = new Set<number>();
  const target = Math.min(desiredCount, Math.max(4, Math.floor(eligible.length * 0.14)));

  // Grow 1–2 cohesive frost patches via orthogonal BFS so frozen tiles read cleanly on the mosaic.
  for (const seedPt of anchorOrder) {
    if (picked.length >= target) break;
    const startIdx = seedPt.y * size + seedPt.x;
    if (pickedSet.has(startIdx)) continue;
    const patchCap = Math.min(target - picked.length, Math.max(6, Math.ceil(target * 0.55)));
    const q: Point[] = [{ x: seedPt.x, y: seedPt.y }];
    pickedSet.add(startIdx);
    let qHead = 0;
    let addedInPatch = 0;
    while (qHead < q.length && addedInPatch < patchCap && picked.length < target) {
      const cur = q[qHead++];
      picked.push(cur);
      addedInPatch += 1;
      for (const [dx, dy] of ORTHO) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        const nIdx = ny * size + nx;
        if (pickedSet.has(nIdx)) continue;
        if (!eligibleMap.has(nIdx)) continue;
        pickedSet.add(nIdx);
        q.push({ x: nx, y: ny });
      }
    }
  }

  return picked;
}

/**
 * Project 8 Frozen Tiles schedule (100-level campaign + 990-level scalable):
 *   - Lv 1–60: ZERO Frozen Tiles.
 *   - Lv 61–70: Introduce Frozen Tiles cleanly (Lv 63 pure single-mechanic intro, Lv 64 pure Frozen).
 *   - Lv 71–90: Selectively combine Frozen Tiles with Mystery Baskets & Key & Lock (Lv 76, 79, 87, 89).
 *   - Lv 91–100: Mastery combinations (Lv 93, 97, 99).
 *   - Lv 101–990+: Repeats cleanly on selective non-Easy, non-Recovery, non-Pollination, non-Finale stops.
 */
function frozenTilesFor(
  level: Level,
  hasPollination: boolean,
  keys?: BoardKeySpec[],
): Point[] | undefined {
  const step = level.chapterStep;
  if (hasPollination || level.id < 61 || step === 1 || step === 2 || step === 5 || step === 10) {
    return undefined;
  }

  let desiredCount = 0;
  if (level.id <= 70) {
    // Chapter 7 (Lv 61–70): Pure Frozen Tiles intro band (Lv 63 & Lv 64)
    if (step === 3) desiredCount = 12; // Gentle pure Frozen intro on Level 63
    else if (step === 4) desiredCount = 16;
  } else if (level.id <= 80) {
    // Chapter 8 (Lv 71–80): Selective combinations (Lv 76 Mystery+Frozen, Lv 79 Key+Frozen)
    if (step === 6) desiredCount = 14;
    else if (step === 9) desiredCount = 18;
  } else if (level.id <= 90) {
    // Chapter 9 (Lv 81–90): Selective combinations (Lv 87 Key+Frozen, Lv 89 Mystery+Frozen)
    if (step === 7) desiredCount = 16;
    else if (step === 9) desiredCount = 18;
  } else if (level.id <= 100) {
    // Chapter 10 (Lv 91–100): Mastery combinations (Lv 93 Key+Frozen, Lv 97 & 99 Key+Mystery+Frozen)
    if (step === 3) desiredCount = 16;
    else if (step === 7 || step === 9) desiredCount = 20;
  } else {
    // Expanded chapters (Lv 101–990+): clean scalable cadence
    if (step === 4 || (step === 7 && level.chapter % 2 === 0) || (step === 9 && level.chapter % 2 === 1)) {
      desiredCount = 18;
    }
  }

  if (desiredCount <= 0) return undefined;

  const size = level.board.length;
  const forbidden = new Set<number>();
  for (const k of keys ?? []) forbidden.add(k.y * size + k.x);
  const picked = pickFrozenCluster(level.board, desiredCount, level.difficulty.seed ^ 0x51f2a9, forbidden);
  return picked.length > 0 ? picked : undefined;
}

interface CoverBlueprint {
  kind: BoardCoverKind;
  w: number;
  h: number;
  /** Target center anchor as [colFrac, rowFrac] in [0, 1]. */
  anchor: [number, number];
  /** Target fraction of available outside cubes (strictly <= 0.65 so headroom stays <= 70%). */
  ratio: number;
}

/**
 * Counties 8–10 (Levels 71–100) rollout plan for Unified Midwest Board Covers.
 * Strictly leaves Counties 1–7 (Levels 1–70) and Level 75 (Queen II routing benchmark) 100% untouched.
 *   - County 8 (Dickinson, Lv 71–80): Weathered Barn Doors (`barn_doors` / `ANY_COLOR`) on Lv 73, 76, 77, 79.
 *   - County 9 (Allamakee, Lv 81–90): Burlap Seed Sacks (`seed_sack` / `SINGLE_COLOR`) on Lv 83, 85, 86, 87, 89.
 *   - County 10 (Dubuque, Lv 91–100): Dual-Color Barn Quilts (`barn_quilt` / `MULTI_COLOR`) & combos on Lv 93, 95, 96, 97, 99, 100.
 */
function coverBlueprintsFor(level: Level): CoverBlueprint[] | undefined {
  if (level.id <= 70) return undefined;
  switch (level.id) {
    // County 8 — Dickinson: Weathered Barn Doors introduction
    case 73:
      return [{ kind: 'barn_doors', w: 5, h: 5, anchor: [0.5, 0.5], ratio: 0.34 }];
    case 76:
      return [{ kind: 'barn_doors', w: 6, h: 6, anchor: [0.54, 0.5], ratio: 0.38 }];
    case 77:
      return [{ kind: 'barn_doors', w: 6, h: 6, anchor: [0.48, 0.52], ratio: 0.42 }];
    case 79:
      return [
        { kind: 'barn_doors', w: 6, h: 6, anchor: [0.3, 0.36], ratio: 0.28 },
        { kind: 'barn_doors', w: 6, h: 6, anchor: [0.7, 0.64], ratio: 0.5 },
      ];

    // County 9 — Allamakee: Sponsor-Ready Burlap Seed Sacks introduction
    case 83:
      return [{ kind: 'seed_sack', w: 5, h: 6, anchor: [0.52, 0.52], ratio: 0.48 }];
    case 85:
      return [{ kind: 'seed_sack', w: 5, h: 6, anchor: [0.5, 0.5], ratio: 0.52 }];
    case 86:
      return [
        { kind: 'seed_sack', w: 6, h: 6, anchor: [0.32, 0.36], ratio: 0.48 },
        { kind: 'seed_sack', w: 5, h: 6, anchor: [0.7, 0.64], ratio: 0.55 },
      ];
    case 87:
      return [{ kind: 'seed_sack', w: 5, h: 5, anchor: [0.5, 0.52], ratio: 0.52 }];
    case 89:
      return [
        { kind: 'barn_doors', w: 6, h: 6, anchor: [0.3, 0.38], ratio: 0.36 },
        { kind: 'seed_sack', w: 5, h: 6, anchor: [0.7, 0.64], ratio: 0.54 },
      ];

    // County 10 — Dubuque: Dual-Color Barn Quilts & strategic combinations + Level 100 Finale Showcase
    case 93:
      return [{ kind: 'barn_quilt', w: 6, h: 6, anchor: [0.5, 0.5], ratio: 0.48 }];
    case 95:
      return [{ kind: 'barn_quilt', w: 6, h: 6, anchor: [0.5, 0.5], ratio: 0.52 }];
    case 96:
      return [
        { kind: 'barn_doors', w: 5, h: 5, anchor: [0.32, 0.4], ratio: 0.36 },
        { kind: 'seed_sack', w: 5, h: 5, anchor: [0.68, 0.62], ratio: 0.52 },
      ];
    case 97:
      return [
        { kind: 'barn_quilt', w: 6, h: 6, anchor: [0.32, 0.38], ratio: 0.5 },
        { kind: 'seed_sack', w: 5, h: 6, anchor: [0.7, 0.64], ratio: 0.54 },
      ];
    case 99:
      return [
        { kind: 'barn_doors', w: 5, h: 5, anchor: [0.3, 0.36], ratio: 0.36 },
        { kind: 'barn_quilt', w: 6, h: 6, anchor: [0.68, 0.64], ratio: 0.52 },
      ];
    case 100:
      return [
        { kind: 'barn_doors', w: 6, h: 6, anchor: [0.27, 0.33], ratio: 0.34 },
        { kind: 'barn_quilt', w: 7, h: 7, anchor: [0.74, 0.43], ratio: 0.5 },
        { kind: 'seed_sack', w: 6, h: 7, anchor: [0.56, 0.72], ratio: 0.54 },
      ];
    default:
      return undefined;
  }
}

function findCoverRect(
  board: number[][],
  w: number,
  h: number,
  anchor: [number, number],
  forbidden: ReadonlySet<number>,
  existingRects: ReadonlyArray<BoardCoverRect>,
): BoardCoverRect | null {
  const size = board.length;
  const targetC = anchor[0] * (size - w);
  const targetR = anchor[1] * (size - h);
  const minSolid = Math.ceil(w * h * 0.85);

  const tryMargin = (edgeMargin: number, gap: number): BoardCoverRect | null => {
    let best: BoardCoverRect | null = null;
    let bestScore = Number.POSITIVE_INFINITY;
    const rMin = edgeMargin;
    const cMin = edgeMargin;
    const rMax = size - h - edgeMargin;
    const cMax = size - w - edgeMargin;

    for (let r0 = rMin; r0 <= rMax; r0 += 1) {
      for (let c0 = cMin; c0 <= cMax; c0 += 1) {
        const rect: BoardCoverRect = { r0, c0, r1: r0 + h - 1, c1: c0 + w - 1 };
        const padded: BoardCoverRect = {
          r0: rect.r0 - gap,
          c0: rect.c0 - gap,
          r1: rect.r1 + gap,
          c1: rect.c1 + gap,
        };
        if (existingRects.some((other) => rectsOverlap(padded, other))) continue;

        let blocked = false;
        let solidCount = 0;
        for (let r = rect.r0; r <= rect.r1 && !blocked; r += 1) {
          for (let c = rect.c0; c <= rect.c1; c += 1) {
            if (forbidden.has(r * size + c)) {
              blocked = true;
              break;
            }
            if (board[r][c] > 0) solidCount += 1;
          }
        }
        if (blocked || solidCount < minSolid) continue;

        const distSq = (r0 - targetR) ** 2 + (c0 - targetC) ** 2;
        const emptyPenalty = (w * h - solidCount) * 20;
        const score = distSq + emptyPenalty;
        if (score < bestScore) {
          bestScore = score;
          best = rect;
        }
      }
    }
    return best;
  };

  return (
    tryMargin(2, 2) ??
    tryMargin(2, 1) ??
    tryMargin(1, 1) ??
    tryMargin(1, 0) ??
    tryMargin(0, 0)
  );
}

function boardCoversFor(
  level: Level,
  pollination?: CampaignLayout['pollination'],
  keys?: BoardKeySpec[],
  frozen?: Point[],
): BoardCover[] | undefined {
  const blueprints = coverBlueprintsFor(level);
  if (!blueprints || blueprints.length === 0) return undefined;

  const size = level.board.length;
  const forbidden = new Set<number>();
  for (const pt of pollination?.region ?? []) forbidden.add(pt.y * size + pt.x);
  for (const pt of pollination?.flowers ?? []) forbidden.add(pt.y * size + pt.x);
  for (const k of keys ?? []) forbidden.add(k.y * size + k.x);
  for (const pt of frozen ?? []) forbidden.add(pt.y * size + pt.x);

  const placed: Array<{ bp: CoverBlueprint; rect: BoardCoverRect }> = [];
  for (const bp of blueprints) {
    const rect = findCoverRect(
      level.board,
      bp.w,
      bp.h,
      bp.anchor,
      forbidden,
      placed.map((p) => p.rect),
    );
    if (!rect) {
      throw new Error(`Could not place ${bp.kind} (${bp.w}x${bp.h}) without overlap on ${level.key}`);
    }
    placed.push({ bp, rect });
  }

  // Count cubes available OUTSIDE all placed covers so every target satisfies <= 70% headroom
  // AND the multi-cover unlock graph is guaranteed acyclic on turn 0.
  let totalOutside = 0;
  const byColorOutside = new Map<number, number>();
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const cid = level.board[r][c];
      if (cid <= 0) continue;
      if (placed.some(({ rect }) => r >= rect.r0 && r <= rect.r1 && c >= rect.c0 && c <= rect.c1)) {
        continue;
      }
      totalOutside += 1;
      byColorOutside.set(cid, (byColorOutside.get(cid) ?? 0) + 1);
    }
  }

  // Sort abundant colors descending; prefer rich/saturated non-cream colors & distinct RGB contrast on Barn Quilts.
  const parseRgb = (hex: string): [number, number, number] => {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return [128, 128, 128];
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  };
  const colorDist = (hexA: string, hexB: string): number => {
    const [r1, g1, b1] = parseRgb(hexA);
    const [r2, g2, b2] = parseRgb(hexB);
    return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
  };
  const colorChroma = (hex: string): number => {
    const [r, g, b] = parseRgb(hex);
    return Math.max(r, g, b) - Math.min(r, g, b);
  };

  const rankedColors = [...byColorOutside.entries()]
    .filter(([, count]) => count >= 18)
    .sort((a, b) => b[1] - a[1] || a[0] - b[0]);

  const usedColorIds = new Set<number>();
  const pickNextColor = (
    exclude: ReadonlySet<number>,
    contrastAgainstHex?: string,
  ): [number, number] => {
    const scorePool = (pool: Array<[number, number]>) =>
      [...pool].sort((a, b) => {
        const hexA = level.palette[a[0]] ?? '#888888';
        const hexB = level.palette[b[0]] ?? '#888888';
        // Avoid near-cream colors when vibrant abundant alternatives exist
        const creamPenA = colorDist(hexA, '#fdf6e3') < 42 ? 1 : 0;
        const creamPenB = colorDist(hexB, '#fdf6e3') < 42 ? 1 : 0;
        // Prefer high visual contrast against partner quilt color
        const distPenA = contrastAgainstHex && colorDist(hexA, contrastAgainstHex) < 95 ? 1 : 0;
        const distPenB = contrastAgainstHex && colorDist(hexB, contrastAgainstHex) < 95 ? 1 : 0;
        if (distPenA !== distPenB) return distPenA - distPenB;
        if (creamPenA !== creamPenB) return creamPenA - creamPenB;
        // Favor saturated colors among reasonably abundant options (>= 30 cubes)
        const vividA = a[1] >= 30 && colorChroma(hexA) >= 48 ? 1 : 0;
        const vividB = b[1] >= 30 && colorChroma(hexB) >= 48 ? 1 : 0;
        if (vividA !== vividB) return vividB - vividA;
        return b[1] - a[1] || a[0] - b[0];
      });

    const freshPool = rankedColors.filter(([cid]) => !exclude.has(cid) && !usedColorIds.has(cid));
    if (freshPool.length > 0) {
      const chosen = scorePool(freshPool)[0];
      usedColorIds.add(chosen[0]);
      return chosen;
    }
    const fallbackPool = rankedColors.filter(([cid]) => !exclude.has(cid));
    if (fallbackPool.length === 0) {
      throw new Error(`Insufficient abundant outside colors for boardCovers on ${level.key}`);
    }
    return scorePool(fallbackPool)[0];
  };

  const clampHeadroomTarget = (supply: number, ratio: number, step = 1): number => {
    const maxSafe = Math.max(1, Math.floor(supply * 0.65));
    const raw = Math.max(8, Math.round((supply * Math.min(ratio, 0.62)) / step) * step);
    return Math.min(maxSafe, Math.max(1, raw));
  };

  const covers: BoardCover[] = placed.map(({ bp, rect }, idx) => {
    const id = `${level.key}-cover-${idx + 1}`;
    if (bp.kind === 'barn_doors') {
      const target = clampHeadroomTarget(totalOutside, bp.ratio, 5);
      return {
        id,
        mode: 'ANY_COLOR',
        kind: 'barn_doors',
        rect,
        requirements: [{ color: 'any', target, remaining: target }],
        unlocked: false,
      };
    }
    if (bp.kind === 'seed_sack') {
      const [cid, avail] = pickNextColor(new Set());
      const target = clampHeadroomTarget(avail, bp.ratio, 1);
      return {
        id,
        mode: 'SINGLE_COLOR',
        kind: 'seed_sack',
        rect,
        requirements: [{ color: level.palette[cid], colorId: cid, target, remaining: target }],
        brandLabel: DEFAULT_SEED_SACK_BRAND_LABEL,
        unlocked: false,
      };
    }
    // barn_quilt (MULTI_COLOR: 2 distinct cube colors with strong visual contrast)
    const [cidA, availA] = pickNextColor(new Set());
    const [cidB, availB] = pickNextColor(new Set([cidA]), level.palette[cidA]);
    const targetA = clampHeadroomTarget(availA, bp.ratio, 1);
    const targetB = clampHeadroomTarget(availB, Math.min(0.6, bp.ratio + 0.04), 1);
    return {
      id,
      mode: 'MULTI_COLOR',
      kind: 'barn_quilt',
      rect,
      requirements: [
        { color: level.palette[cidA], colorId: cidA, target: targetA, remaining: targetA },
        { color: level.palette[cidB], colorId: cidB, target: targetB, remaining: targetB },
      ],
      unlocked: false,
    };
  });

  const validation = validateBoardCovers(level.board, level.palette, covers, forbidden);
  if (!validation.valid) {
    throw new Error(
      `Invalid boardCovers on ${level.key}: ${validation.issues.map((i) => `${i.code}: ${i.message}`).join(' | ')}`,
    );
  }
  return covers;
}

export function generateCampaignLayout(level: Level): Level & { campaignLayout: CampaignLayout } {
  const pollination = pollinationFor(level);
  const keys = boardKeysFor(level, Boolean(pollination));
  const frozen = frozenTilesFor(level, Boolean(pollination), keys);
  const boardCovers = boardCoversFor(level, pollination, keys, frozen);
  const step = level.chapterStep;
  const isEasy = level.difficulty.tier === 'Easy';

  // Focused 0–2 mechanic identity per level (no mechanic soup):
  //   Lv 1–20: Core mechanics ONLY (0 Mystery Baskets, 0 Key & Lock, 0 Frozen Tiles).
  //   Lv 21–30: Introduce Mystery Baskets cleanly (Steps 3 & 6 — pure single-mechanic).
  //   Lv 31–40: Gradually ramp Mystery Baskets (Steps 3, 6, 7).
  //   Lv 41–50: Introduce Key & Lock cleanly (Lv 43 pure 1-key intro, Lv 44/47/49 2-key; Lv 46 Mystery).
  //   Lv 51–60: Combine Key & Lock + Mystery Baskets (Lv 56, 57).
  //   Lv 61–70: Frozen Tiles intro band (Steps 3–4 reserved for P8; no Mystery on Lv 66).
  //   Lv 71–100+ (scales to 990 levels): Selective combinations while preserving Easy/Recovery (Steps 1, 2, 5)
  //     and clean County Finales (Step 10 — zero Mystery, zero Key & Lock, zero Frozen).
  let mysteryRate = 0;
  let hitchPairs = 0;
  let hitchTriples = 0;
  let hiddenTileRate = 0;

  if (step !== 1 && step !== 2 && level.id > 2) {
    if (step === 3 && level.id >= 21 && level.id <= 40 && !keys && !pollination) {
      mysteryRate = level.id <= 30 ? 0.14 : 0.18;
    } else if (step === 5) {
      hitchPairs = level.id >= 45 ? 0 : level.id >= 15 ? 2 : 1;
      hitchTriples = level.id >= 45 ? 1 : 0;
    } else if (step === 6 && level.id >= 21) {
      // Keep Lv 66 pure Key & Lock during Frozen intro chapter; combine Mystery cleanly elsewhere
      if (level.id !== 66) {
        mysteryRate = level.id <= 30 ? 0.18 : level.id <= 40 ? 0.22 : 0.18;
      }
    } else if (step === 7) {
      if (level.id >= 31 && level.id <= 40 && !keys) {
        mysteryRate = 0.22;
      } else if (level.id === 57 || level.id === 77 || level.id === 97 || (level.id > 100 && level.chapter % 2 === 1)) {
        mysteryRate = 0.16;
      }
    } else if (step === 8) {
      hitchPairs = 2;
      if (!pollination && level.id >= 18) hiddenTileRate = 0.14;
    } else if (step === 9) {
      hitchPairs = 2;
      if (level.id === 89 || level.id === 99 || (level.id > 100 && level.chapter % 3 === 0)) {
        mysteryRate = 0.16;
      }
    } else if (step === 10) {
      hitchTriples = level.id >= 45 ? 1 : 0;
      if (!hitchTriples) hitchPairs = 1;
    }
  }

  // 4-column workhorse default (~75% of levels) with 5-column wide-tray spice on Step 9 and odd-county Steps 8/10.
  const wideTray = !isEasy && (step === 9 || ((step === 8 || step === 10) && level.chapter % 2 === 1));
  const columns = wideTray ? 5 : 4;

  return {
    ...level,
    campaignLayout: {
      ...(pollination ? { pollination } : {}),
      ...(keys ? { keys } : {}),
      ...(frozen ? { frozen } : {}),
      ...(boardCovers ? { boardCovers } : {}),
    },
    difficulty: {
      ...level.difficulty,
      columns,
      lockedCount: 0, // Live campaign uses spatial Color Keys & Padlocks instead of passive locks
      mysteryRate,
      hitchPairs,
      hitchTriples: hitchTriples || undefined,
      hiddenTileRate,
    },
  };
}
