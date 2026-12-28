/**
 * Unified Midwest Board Covers (`boardCovers`) architecture.
 *
 * Strict 1-to-1 mechanic-to-visual mapping (NO Grain Tarps):
 *  - `ANY_COLOR`    <-> `barn_doors`  (Weathered Barn Doors; 1 requirement with `color: 'any'`)
 *  - `SINGLE_COLOR` <-> `seed_sack`   (Sponsor-Ready Burlap Seed Sack; 1 requirement with specific cube color)
 *  - `MULTI_COLOR`  <-> `barn_quilt`  (Dual-Color Iowa Barn Quilt; 2 requirements with 2 distinct cube colors)
 */

export type BoardCoverMode = 'ANY_COLOR' | 'SINGLE_COLOR' | 'MULTI_COLOR';

export type BoardCoverKind = 'barn_doors' | 'seed_sack' | 'barn_quilt';

export const DEFAULT_SEED_SACK_BRAND_LABEL = 'POSTCARDS FROM THE MIDWEST SEED CO.';

export const COVER_MODE_TO_KIND: Readonly<Record<BoardCoverMode, BoardCoverKind>> = {
  ANY_COLOR: 'barn_doors',
  SINGLE_COLOR: 'seed_sack',
  MULTI_COLOR: 'barn_quilt',
};

export const COVER_KIND_TO_MODE: Readonly<Record<BoardCoverKind, BoardCoverMode>> = {
  barn_doors: 'ANY_COLOR',
  seed_sack: 'SINGLE_COLOR',
  barn_quilt: 'MULTI_COLOR',
};

export interface BoardCoverRect {
  /** Inclusive top row (0-based). */
  r0: number;
  /** Inclusive left column (0-based). */
  c0: number;
  /** Inclusive bottom row (0-based). */
  r1: number;
  /** Inclusive right column (0-based). */
  c1: number;
}

export interface BoardCoverRequirement {
  /** Exact palette hex color string (e.g. `'#3b82f6'`) or `'any'` for `ANY_COLOR` / `barn_doors`. */
  color: string | 'any';
  /** Optional canonical board `colorId` matching `level.palette[colorId]`. Resolved dynamically if omitted. */
  colorId?: number;
  target: number;
  remaining: number;
}

export interface BoardCover {
  id: string;
  mode: BoardCoverMode;
  kind: BoardCoverKind;
  rect: BoardCoverRect;
  requirements: BoardCoverRequirement[];
  /**
   * Optional sponsor/brand header label (for `seed_sack`, defaults to
   * `'POSTCARDS FROM THE MIDWEST SEED CO.'`). Structured as a clean config-driven slot.
   */
  brandLabel?: string;
  /** Optional future sponsor logo asset key (unused by default; keeps schema sponsor-ready). */
  brandLogoKey?: string;
  unlocked: boolean;
}

export interface CoverValidationIssue {
  coverId: string;
  code:
    | 'INVALID_MODE_KIND'
    | 'INVALID_RECT'
    | 'INVALID_FOOTPRINT'
    | 'OVERLAP_COVER'
    | 'OVERLAP_MECHANIC'
    | 'INVALID_REQUIREMENTS'
    | 'HEADROOM_EXCEEDED'
    | 'COVER_AREA_EXCEEDED'
    | 'CYCLIC_DEPENDENCY';
  message: string;
}

export interface CoverValidationResult {
  valid: boolean;
  totalCoveredCells: number;
  totalSolidCells: number;
  coveredShare: number;
  headroomRatios: Record<string, number[]>;
  issues: CoverValidationIssue[];
}

export function coverWidth(rect: BoardCoverRect): number {
  return rect.c1 - rect.c0 + 1;
}

export function coverHeight(rect: BoardCoverRect): number {
  return rect.r1 - rect.r0 + 1;
}

export function cellInsideCoverRect(rect: BoardCoverRect, r: number, c: number): boolean {
  return r >= rect.r0 && r <= rect.r1 && c >= rect.c0 && c <= rect.c1;
}

export function rectsOverlap(a: BoardCoverRect, b: BoardCoverRect): boolean {
  return a.r0 <= b.r1 && a.r1 >= b.r0 && a.c0 <= b.c1 && a.c1 >= b.c0;
}

/** Clones cover specs into fresh initial runtime cover states with `remaining = target`. */
export function cloneInitialBoardCovers(covers?: ReadonlyArray<BoardCover>): BoardCover[] | undefined {
  if (!covers || covers.length === 0) return undefined;
  return covers.map((cover) => {
    const reqs = cover.requirements.map((req) => ({
      ...req,
      remaining: Math.max(0, req.target),
    }));
    const unlocked = cover.unlocked || reqs.every((req) => req.remaining <= 0);
    return {
      ...cover,
      rect: { ...cover.rect },
      requirements: reqs,
      ...(cover.kind === 'seed_sack'
        ? { brandLabel: cover.brandLabel ?? DEFAULT_SEED_SACK_BRAND_LABEL }
        : {}),
      unlocked,
    };
  });
}

export function cloneBoardCovers(covers?: ReadonlyArray<BoardCover>): BoardCover[] | undefined {
  if (!covers || covers.length === 0) return undefined;
  return covers.map((cover) => ({
    ...cover,
    rect: { ...cover.rect },
    requirements: cover.requirements.map((req) => ({ ...req })),
  }));
}

export function resolveRequirementColorId(
  req: Pick<BoardCoverRequirement, 'color' | 'colorId'>,
  palette?: Record<number, string>,
): number | null {
  if (req.color === 'any') return null;
  if (typeof req.colorId === 'number' && req.colorId > 0) return req.colorId;
  if (!palette) return null;
  const targetHex = req.color.trim().toLowerCase();
  for (const [key, hex] of Object.entries(palette)) {
    if (hex.trim().toLowerCase() === targetHex) {
      const id = Number(key);
      if (Number.isInteger(id) && id > 0) return id;
    }
  }
  return null;
}

export function requirementMatchesColor(
  req: Pick<BoardCoverRequirement, 'color' | 'colorId'>,
  collectedColorId: number,
  palette?: Record<number, string>,
): boolean {
  if (req.color === 'any') return true;
  if (typeof req.colorId === 'number' && req.colorId > 0) {
    return req.colorId === collectedColorId;
  }
  if (!palette) return false;
  const hex = palette[collectedColorId];
  return Boolean(hex && hex.trim().toLowerCase() === req.color.trim().toLowerCase());
}

/**
 * Pure reducer helper: decrements matching requirements on all currently locked covers
 * when cubes are collected (cleared to `EMPTY`) anywhere on the board.
 * Returns the original array reference when nothing changed.
 */
export function applyCollectedCubesToCovers(
  covers: ReadonlyArray<BoardCover> | undefined,
  collectedByColor: ReadonlyMap<number, number>,
  palette?: Record<number, string>,
): BoardCover[] | undefined {
  if (!covers || covers.length === 0 || collectedByColor.size === 0) {
    return covers as BoardCover[] | undefined;
  }

  let totalAny = 0;
  for (const count of collectedByColor.values()) {
    if (count > 0) totalAny += count;
  }
  if (totalAny <= 0) return covers as BoardCover[];

  let anyChanged = false;
  const nextCovers = covers.map((cover) => {
    if (cover.unlocked) return cover;
    let coverChanged = false;
    const nextReqs = cover.requirements.map((req) => {
      if (req.remaining <= 0) return req;
      let delta = 0;
      if (req.color === 'any') {
        delta = totalAny;
      } else {
        for (const [colorId, count] of collectedByColor) {
          if (count > 0 && requirementMatchesColor(req, colorId, palette)) {
            delta += count;
          }
        }
      }
      if (delta <= 0) return req;
      const nextRemaining = Math.max(0, req.remaining - delta);
      if (nextRemaining === req.remaining) return req;
      coverChanged = true;
      return { ...req, remaining: nextRemaining };
    });
    if (!coverChanged) return cover;
    anyChanged = true;
    const unlocked = nextReqs.every((req) => req.remaining <= 0);
    return {
      ...cover,
      requirements: nextReqs,
      unlocked,
    };
  });

  return anyChanged ? nextCovers : (covers as BoardCover[]);
}

export function hasLockedBoardCovers(covers?: ReadonlyArray<BoardCover>): boolean {
  return Boolean(covers && covers.some((cover) => !cover.unlocked));
}

export function activeCoverColorIds(
  covers: ReadonlyArray<BoardCover> | undefined,
  palette?: Record<number, string>,
): { hasAnyColorCover: boolean; neededColorIds: Set<number> } {
  const neededColorIds = new Set<number>();
  let hasAnyColorCover = false;
  if (!covers) return { hasAnyColorCover, neededColorIds };
  for (const cover of covers) {
    if (cover.unlocked) continue;
    for (const req of cover.requirements) {
      if (req.remaining <= 0) continue;
      if (req.color === 'any') {
        hasAnyColorCover = true;
      } else {
        const cid = resolveRequirementColorId(req, palette);
        if (cid !== null) neededColorIds.add(cid);
      }
    }
  }
  return { hasAnyColorCover, neededColorIds };
}

export function coverStateSignature(covers?: ReadonlyArray<BoardCover>): string {
  if (!covers || covers.length === 0) return '';
  return covers
    .map((c) => (c.unlocked ? `${c.id}:U` : `${c.id}:${c.requirements.map((r) => r.remaining).join('+')}`))
    .join(';');
}

/**
 * Validates all strict `boardCovers` placement, proportion, overlap, headroom (`<= 70%`),
 * covered-area (`<= 30%`), and acyclic topological unlockability invariants.
 */
export function validateBoardCovers(
  board: number[][],
  palette: Record<number, string>,
  covers: ReadonlyArray<BoardCover> | undefined,
  forbiddenCoords?: ReadonlySet<number>,
): CoverValidationResult {
  const size = board.length;
  let totalSolidCells = 0;
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (board[r][c] > 0) totalSolidCells += 1;
    }
  }

  if (!covers || covers.length === 0) {
    return {
      valid: true,
      totalCoveredCells: 0,
      totalSolidCells,
      coveredShare: 0,
      headroomRatios: {},
      issues: [],
    };
  }

  const issues: CoverValidationIssue[] = [];
  const coveredCellSet = new Set<number>();

  // 1. Mode/kind 1-to-1 mapping, rect bounds, compact footprints, requirements structure, and overlaps
  for (let i = 0; i < covers.length; i += 1) {
    const cover = covers[i];
    if (COVER_MODE_TO_KIND[cover.mode] !== cover.kind) {
      issues.push({
        coverId: cover.id,
        code: 'INVALID_MODE_KIND',
        message: `Mode ${cover.mode} must map 1-to-1 to ${COVER_MODE_TO_KIND[cover.mode]}, got ${cover.kind}.`,
      });
    }

    const { r0, c0, r1, c1 } = cover.rect;
    if (
      !Number.isInteger(r0) ||
      !Number.isInteger(c0) ||
      !Number.isInteger(r1) ||
      !Number.isInteger(c1) ||
      r0 < 0 ||
      c0 < 0 ||
      r1 >= size ||
      c1 >= size ||
      r1 < r0 ||
      c1 < c0
    ) {
      issues.push({
        coverId: cover.id,
        code: 'INVALID_RECT',
        message: `Rect (${r0},${c0})..(${r1},${c1}) out of bounds for ${size}x${size} board.`,
      });
      continue;
    }

    const w = coverWidth(cover.rect);
    const h = coverHeight(cover.rect);
    if (cover.kind === 'barn_doors') {
      if (w < 5 || w > 7 || h < 5 || h > 7 || Math.abs(w - h) > 1) {
        issues.push({
          coverId: cover.id,
          code: 'INVALID_FOOTPRINT',
          message: `barn_doors footprint ${w}x${h} must be square-ish 5x5 to 7x7.`,
        });
      }
    } else if (cover.kind === 'seed_sack') {
      const validSack =
        (w === 5 && (h === 5 || h === 6)) ||
        (w === 6 && (h === 6 || h === 7));
      if (!validSack) {
        issues.push({
          coverId: cover.id,
          code: 'INVALID_FOOTPRINT',
          message: `seed_sack footprint ${w}x${h} must be 5x5, 5x6, 6x6, or 6x7 (square or slightly portrait).`,
        });
      }
    } else if (cover.kind === 'barn_quilt') {
      if (w !== h || w < 6 || w > 7) {
        issues.push({
          coverId: cover.id,
          code: 'INVALID_FOOTPRINT',
          message: `barn_quilt footprint ${w}x${h} must be square 6x6 or 7x7.`,
        });
      }
    }

    // Check pairwise cover overlap
    for (let j = i + 1; j < covers.length; j += 1) {
      if (rectsOverlap(cover.rect, covers[j].rect)) {
        issues.push({
          coverId: cover.id,
          code: 'OVERLAP_COVER',
          message: `Overlaps cover ${covers[j].id}.`,
        });
      }
    }

    // Check cells inside cover: no forbidden mechanics and must cover solid tiles
    for (let r = r0; r <= r1; r += 1) {
      for (let c = c0; c <= c1; c += 1) {
        const idx = r * size + c;
        if (forbiddenCoords?.has(idx)) {
          issues.push({
            coverId: cover.id,
            code: 'OVERLAP_MECHANIC',
            message: `Cell (${r},${c}) overlaps forbidden mechanic (pollination/flower/key/hidden/frozen).`,
          });
        }
        if (board[r][c] > 0) coveredCellSet.add(idx);
      }
    }

    // Requirements structural validation
    if (cover.mode === 'ANY_COLOR') {
      if (cover.requirements.length !== 1 || cover.requirements[0].color !== 'any' || cover.requirements[0].target <= 0) {
        issues.push({
          coverId: cover.id,
          code: 'INVALID_REQUIREMENTS',
          message: `ANY_COLOR cover must have 1 requirement with color='any' and target > 0.`,
        });
      }
    } else if (cover.mode === 'SINGLE_COLOR') {
      const req = cover.requirements[0];
      const cid = req ? resolveRequirementColorId(req, palette) : null;
      if (cover.requirements.length !== 1 || !req || req.color === 'any' || cid === null || req.target <= 0) {
        issues.push({
          coverId: cover.id,
          code: 'INVALID_REQUIREMENTS',
          message: `SINGLE_COLOR cover must have 1 valid palette color requirement with target > 0.`,
        });
      }
    } else if (cover.mode === 'MULTI_COLOR') {
      const [rA, rB] = cover.requirements;
      const cidA = rA ? resolveRequirementColorId(rA, palette) : null;
      const cidB = rB ? resolveRequirementColorId(rB, palette) : null;
      if (
        cover.requirements.length !== 2 ||
        cidA === null ||
        cidB === null ||
        cidA === cidB ||
        rA.target <= 0 ||
        rB.target <= 0
      ) {
        issues.push({
          coverId: cover.id,
          code: 'INVALID_REQUIREMENTS',
          message: `MULTI_COLOR cover must have 2 distinct valid palette color requirements with target > 0.`,
        });
      }
    }
  }

  // 2. Total covered area <= 30% of active mosaic tiles
  const totalCoveredCells = coveredCellSet.size;
  const coveredShare = totalSolidCells > 0 ? totalCoveredCells / totalSolidCells : 0;
  if (coveredShare > 0.300001) {
    issues.push({
      coverId: covers[0].id,
      code: 'COVER_AREA_EXCEEDED',
      message: `Combined covered area ${(coveredShare * 100).toFixed(1)}% exceeds 30% limit.`,
    });
  }

  // 3. Topological acyclic unlock order & strict <= 70% headroom verification
  // A cover can unlock in topological wave k iff every requirement has
  // target <= 0.70 * available cubes outside ALL currently locked covers!
  // If every cover unlocks in some finite wave, the dependency graph is guaranteed acyclic AND
  // every requirement satisfies the <= 70% headroom cap outside covers that depend on it.
  const unlockedSet = new Set<string>();
  const headroomRatios: Record<string, number[]> = {};

  const countAvailableOutside = (lockedIds: ReadonlySet<string>): { total: number; byColor: Map<number, number> } => {
    const byColor = new Map<number, number>();
    let total = 0;
    const lockedCovers = covers.filter((c) => lockedIds.has(c.id));
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        const cid = board[r][c];
        if (cid <= 0) continue;
        const trapped = lockedCovers.some((cov) => cellInsideCoverRect(cov.rect, r, c));
        if (trapped) continue;
        total += 1;
        byColor.set(cid, (byColor.get(cid) ?? 0) + 1);
      }
    }
    return { total, byColor };
  };

  for (let pass = 0; pass < covers.length; pass += 1) {
    const lockedIds = new Set(covers.filter((c) => !unlockedSet.has(c.id)).map((c) => c.id));
    if (lockedIds.size === 0) break;
    const avail = countAvailableOutside(lockedIds);
    let progressed = false;

    for (const cover of covers) {
      if (unlockedSet.has(cover.id)) continue;
      const ratios: number[] = [];
      let allWithin70 = true;
      for (const req of cover.requirements) {
        let supply = 0;
        if (req.color === 'any') {
          supply = avail.total;
        } else {
          const cid = resolveRequirementColorId(req, palette);
          supply = cid !== null ? (avail.byColor.get(cid) ?? 0) : 0;
        }
        const ratio = supply > 0 ? req.target / supply : Number.POSITIVE_INFINITY;
        ratios.push(ratio);
        if (ratio > 0.700001) {
          allWithin70 = false;
        }
      }
      if (allWithin70) {
        unlockedSet.add(cover.id);
        headroomRatios[cover.id] = ratios;
        progressed = true;
      }
    }

    if (!progressed) break;
  }

  // Any cover still locked after fixed-point either exceeds 70% headroom or participates in a cycle
  if (unlockedSet.size < covers.length) {
    const remainingIds = new Set(covers.filter((c) => !unlockedSet.has(c.id)).map((c) => c.id));
    const availAll = countAvailableOutside(remainingIds);
    for (const cover of covers) {
      if (unlockedSet.has(cover.id)) continue;
      // Check if it would even pass with only itself locked (distinguishes headroom cap vs multi-cover cycle)
      const availSelf = countAvailableOutside(new Set([cover.id]));
      let failsSelf = false;
      const ratios: number[] = [];
      for (const req of cover.requirements) {
        const cid = req.color === 'any' ? null : resolveRequirementColorId(req, palette);
        const supplySelf = req.color === 'any' ? availSelf.total : cid !== null ? (availSelf.byColor.get(cid) ?? 0) : 0;
        const supplyCur = req.color === 'any' ? availAll.total : cid !== null ? (availAll.byColor.get(cid) ?? 0) : 0;
        ratios.push(supplyCur > 0 ? req.target / supplyCur : Number.POSITIVE_INFINITY);
        if (supplySelf <= 0 || req.target / supplySelf > 0.700001) {
          failsSelf = true;
        }
      }
      headroomRatios[cover.id] = ratios;
      issues.push({
        coverId: cover.id,
        code: failsSelf ? 'HEADROOM_EXCEEDED' : 'CYCLIC_DEPENDENCY',
        message: failsSelf
          ? `Cover ${cover.id} exceeds 70% headroom cap (${ratios.map((r) => `${(r * 100).toFixed(1)}%`).join(', ')}).`
          : `Cover ${cover.id} participates in a circular unlock dependency with remaining locked covers.`,
      });
    }
  }

  return {
    valid: issues.length === 0,
    totalCoveredCells,
    totalSolidCells,
    coveredShare,
    headroomRatios,
    issues,
  };
}
