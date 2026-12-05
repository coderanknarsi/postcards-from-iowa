import type { Level, Point } from './game';

export interface CampaignLayout {
  pollination?: { flowers: Point[]; region: Point[]; cache?: boolean };
  queueVariant?: number;
}

function pollinationFor(level: Level): CampaignLayout['pollination'] {
  if (level.id < 24 || ![4, 8, 10].includes(level.chapterStep)) return undefined;
  const { board } = level;
  const size = board.length;
  const mid = (size - 1) / 2;
  const neighbors = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  const solid: Point[] = [];
  board.forEach((row, y) => row.forEach((color, x) => {
    if (color > 0) solid.push({ x, y });
  }));
  const region = solid.filter(({ x, y }) => {
    const radius = level.chapterStep === 10 ? 0.5 : 0.36;
    return (x - mid) ** 2 + (y - mid * 0.94) ** 2 <= (mid * radius) ** 2;
  });
  // Mark small patches at different exposed edges, well away from their own seal.
  const edge = solid.filter(({ x, y }) =>
    Math.abs(x - mid) > mid * 0.45 &&
    neighbors.some(([dx, dy]) => !board[y + dy]?.[x + dx]),
  );
  const anchors = level.chapterStep === 10 ? [[-0.8, 0.45], [0.8, 0.45], [0.7, -0.6]] : [[-0.8, 0.45], [0.8, -0.15]];
  const flowers = anchors.flatMap(([ax, ay]) =>
    edge.filter(({ x, y }) => (x - mid) * ax > 0 && (anchors.length === 2 || ax < 0 || (y >= mid) === (ay > 0)))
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

export function generateCampaignLayout(level: Level): Level & { campaignLayout: CampaignLayout } {
  return {
    ...level,
    campaignLayout: { pollination: pollinationFor(level) },
    difficulty: {
      ...level.difficulty,
      // Give each chapter an uncluttered opener, then reserve triples for later showcases.
      ...(level.chapterStep === 1 ? { hitchPairs: 0, lockedCount: 0, hiddenTileRate: 0, mysteryRate: 0 } : {}),
      ...(level.id >= 45 && [5, 10].includes(level.chapterStep) ? { hitchTriples: 1 } : {}),
    },
  };
}
