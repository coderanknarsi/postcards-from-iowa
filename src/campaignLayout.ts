import type { Level, Point } from './game';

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
  if (level.id < 24 || ![4, 8, 10].includes(level.chapterStep)) return undefined;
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
 * Places 1–3 Color-Matched Keys in buried interior pockets of the artwork (never on Pollination levels
 * or Easy chapter openers, preserving a crisp 1–2 mechanic spotlight per level).
 */
function boardKeysFor(level: Level, hasPollination: boolean): BoardKeySpec[] | undefined {
  if (hasPollination || level.id < 6 || level.difficulty.tier === 'Easy') return undefined;
  const step = level.chapterStep;
  let desiredCount = 0;
  if (level.id === 6) {
    desiredCount = 1; // Chapter 1 gentle Key & Padlock intro
  } else if (step === 4 && level.id < 24) {
    desiredCount = 2;
  } else if (step === 7) {
    desiredCount = level.id >= 47 ? 3 : 2;
  } else if (step === 9) {
    desiredCount = level.id >= 59 ? 3 : 2;
  } else if (step === 10 && level.id < 24) {
    desiredCount = 2;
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

export function generateCampaignLayout(level: Level): Level & { campaignLayout: CampaignLayout } {
  const pollination = pollinationFor(level);
  const keys = boardKeysFor(level, Boolean(pollination));
  const step = level.chapterStep;
  const isEasy = level.difficulty.tier === 'Easy';

  // Focused 0–2 mechanic identity per level (no mechanic soup):
  //   Step 1–2 (Easy): Pure spatial flow
  //   Step 3 (Normal): Pure spatial flow
  //   Step 4 (Normal): Color Keys (<Lv.24) OR Pollination (>=Lv.24)
  //   Step 5 (Normal): Linked pairs (+ Triple from Lv.45+)
  //   Step 6 (Normal): Color Key intro (Lv.6) OR Mystery "?" crates (Lv.16+)
  //   Step 7 (Hard):   Color Keys & Padlocks (2–3 keys)
  //   Step 8 (Hard):   Linked pairs + (Pollination Cache OR Hidden board tiles)
  //   Step 9 (Super Hard): Wide 5-col tray + Linked pairs + Color Keys (2–3 keys)
  //   Step 10 (Super Hard): Finale — Pollination+Cache (or Color Keys) + Triple (Lv.45+)
  let mysteryRate = 0;
  let hitchPairs = 0;
  let hitchTriples = 0;
  let hiddenTileRate = 0;

  if (!isEasy && level.id > 2) {
    if (step === 5) {
      hitchPairs = level.id >= 45 ? 0 : level.id >= 15 ? 2 : 1;
      hitchTriples = level.id >= 45 ? 1 : 0;
    } else if (step === 6 && level.id >= 16) {
      mysteryRate = 0.16;
    } else if (step === 8) {
      hitchPairs = 2;
      if (!pollination && level.id >= 18) hiddenTileRate = 0.14;
    } else if (step === 9) {
      hitchPairs = 2;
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
