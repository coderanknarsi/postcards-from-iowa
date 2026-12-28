// Stage B1 Helper Module — Visible-Information Strategic Lookahead Bot,
// 7-Category Opening Move Classifier, Concealed-Info Fairness Regression Test,
// Real-Engine Opening Verifier, and Rule-Based Puzzle Archetype Tagger.
//
// Strictly Node tooling (never imported by the production player bundle).
// Calls ONLY real production functions exported from `src/game.ts`.
import assert from 'node:assert/strict';

/** Matches `const visibleRows = 3` in `src/GameApp.tsx`. Rows >= 3 are strictly hidden behind `+N`. */
export const VISIBLE_QUEUE_ROWS = 3;

/**
 * Diagnostic engine version:
 * - b1-v1.0.0: Initial B1 release (had 0.35/0.65 reward-blending Bellman inversion bug caught on boone-6).
 * - b2-v1.1.0: Fixed proper Bellman discounting (stepReward + 0.15*statePos + 0.85*childValue) so delaying a
 *              productive move never outscores taking it immediately; aligned minVisibleDepth with
 *              hasProductiveBoardEffect (frost cracks & keys count).
 */
export const STRATEGIC_BOT_VERSION = 'b2-v1.1.0';

const UNKNOWN_BOARD_COLOR = -1001;
const UNKNOWN_CONCEALED_BLOCK_COLOR = -2001;
const UNKNOWN_FUTURE_BLOCK_COLOR = -3001;

// ============================================================================
// 1. Strict Visible-Player-Information Masking (Fair Bot Guarantee)
// ============================================================================

/**
 * Produces a strictly player-visible clone of `(board, columns, slots)` so the Strategic bot
 * can NEVER inspect hidden `?` board colors, wax-sealed colors, unrevealed Mystery Basket
 * colors/counts, padlocked/key-locked/Field-Cache concealed colors/counts, or future queue rows >= 3.
 *
 * Because all internal lookahead clones derive exclusively from this masked view, concealed
 * information cannot leak even 2–3 plies deep in the search tree.
 */
export function createVisiblePlayerView(engine, level, board, columns, slots, boardCovers = undefined) {
  const lockedKeys = engine.remainingKeys(board);
  const awaitingPollen = Boolean(level.campaignLayout?.pollination?.cache) && engine.remainingPollen(board) > 0;

  const visibleBoard = board.map((row) =>
    row.map((tile) => {
      if (tile.state === 'EMPTY') return { ...tile };
      if (tile.isHidden || tile.isSealed) {
        return {
          ...tile,
          colorId: UNKNOWN_BOARD_COLOR,
        };
      }
      return { ...tile };
    }),
  );

  // Track which linkIds appear in visible rows (0..VISIBLE_QUEUE_ROWS-1) only;
  // row-3+ hidden blocks must never leak linkIds either.
  const visibleColumns = columns.map((col, colIdx) =>
    col.map((block, rowIdx) => {
      if (rowIdx >= VISIBLE_QUEUE_ROWS) {
        return {
          id: `opaque-c${colIdx}-r${rowIdx}`,
          colorId: UNKNOWN_FUTURE_BLOCK_COLOR,
          count: 0,
          isMystery: true,
          isFutureHidden: true,
        };
      }
      const sealedCache = Boolean(block.pollenCache && awaitingPollen);
      const keyLocked = engine.isBlockKeyLocked(block, lockedKeys);
      const locked = Boolean(block.isLocked) || sealedCache || keyLocked;
      const concealed = Boolean(block.isMystery) || locked;
      if (concealed) {
        return {
          id: block.id,
          colorId: UNKNOWN_CONCEALED_BLOCK_COLOR,
          count: 0,
          isMystery: Boolean(block.isMystery),
          isLocked: block.isLocked ? true : undefined,
          pollenCache: block.pollenCache ? true : undefined,
          lockKeyId: block.lockKeyId,
          lockHex: block.lockHex,
          linkId: block.linkId,
        };
      }
      return { ...block };
    }),
  );

  const visibleSlots = slots.map((s) => ({ ...s }));
  const visibleCovers = boardCovers ? engine.cloneBoardCovers(boardCovers) : undefined;
  return {
    board: visibleBoard,
    columns: visibleColumns,
    slots: visibleSlots,
    boardCovers: visibleCovers,
    lockedKeys,
    awaitingPollen,
  };
}

// ============================================================================
// 2. Shared Board/Progress Snapshot & Delta Measurement
// ============================================================================

export function measureBoardSnapshot(engine, level, board, boardCovers = undefined) {
  let solidTiles = 0;
  let intactFrozen = 0;
  let crackedFrozen = 0;
  let flowers = 0;
  let sealed = 0;
  const accessibleColors = new Set();
  const remainingKeyIds = engine.remainingKeys(board);
  const exposedKeyIds = new Set();

  for (let r = 0; r < board.length; r += 1) {
    const row = board[r];
    for (let c = 0; c < row.length; c += 1) {
      const t = row[c];
      if (t.state !== 'EMPTY') {
        solidTiles += 1;
        if (t.frostHealth === 2) intactFrozen += 1;
        else if (t.frostHealth === 1) crackedFrozen += 1;
        if (t.pollen) flowers += 1;
        if (t.isSealed) sealed += 1;
        if (t.state === 'SOLID' && t.isAccessible) {
          if (t.colorId > 0) accessibleColors.add(t.colorId);
          if (t.keyId) exposedKeyIds.add(t.keyId);
        }
      }
    }
  }
  const cacheLocked = Boolean(level.campaignLayout?.pollination?.cache) && flowers > 0;
  let lockedCoversCount = 0;
  let coverRemainingSum = 0;
  if (boardCovers?.length) {
    for (const cov of boardCovers) {
      if (!cov.unlocked) {
        lockedCoversCount += 1;
        for (const req of cov.requirements) coverRemainingSum += Math.max(0, req.remaining);
      }
    }
  }
  return {
    solidTiles,
    intactFrozen,
    crackedFrozen,
    flowers,
    sealed,
    lockedCoversCount,
    coverRemainingSum,
    accessibleColors,
    remainingKeyIds,
    exposedKeyIds,
    cacheLocked,
  };
}

export function computeStepDelta(beforeSnap, afterSnap, takenCount, prevSlotsLen, afterSlotsLen) {
  const cubesRemoved = Math.max(0, beforeSnap.solidTiles - afterSnap.solidTiles);
  // Intact frozen tiles that transitioned 2 -> 1 (without being removed) OR cracked as part of a 2-hit removal:
  // Track net frost cracks separately from removed cubes:
  const totalIntactDrop = Math.max(0, beforeSnap.intactFrozen - afterSnap.intactFrozen);
  const frozenCracksOnly = Math.max(0, afterSnap.crackedFrozen - beforeSnap.crackedFrozen);
  const flowersCollected = Math.max(0, beforeSnap.flowers - afterSnap.flowers);
  const keysCollected = Math.max(0, beforeSnap.remainingKeyIds.size - afterSnap.remainingKeyIds.size);
  let keysExposed = 0;
  for (const k of afterSnap.exposedKeyIds) {
    if (!beforeSnap.exposedKeyIds.has(k)) keysExposed += 1;
  }
  const fieldCacheUnlocked = beforeSnap.cacheLocked && !afterSnap.cacheLocked;
  const sealOpened = beforeSnap.sealed > 0 && afterSnap.sealed === 0;
  const coversUnlocked = Math.max(0, (beforeSnap.lockedCoversCount ?? 0) - (afterSnap.lockedCoversCount ?? 0));
  const coverUnitsDecremented = Math.max(0, (beforeSnap.coverRemainingSum ?? 0) - (afterSnap.coverRemainingSum ?? 0));
  const newlyAccessibleColors = [];
  for (const c of afterSnap.accessibleColors) {
    if (!beforeSnap.accessibleColors.has(c)) newlyAccessibleColors.push(c);
  }
  const basketsCompleted = Math.max(0, prevSlotsLen + takenCount - afterSlotsLen);
  const hasProductiveBoardEffect =
    cubesRemoved > 0 ||
    totalIntactDrop > 0 ||
    flowersCollected > 0 ||
    keysCollected > 0 ||
    fieldCacheUnlocked ||
    sealOpened ||
    coversUnlocked > 0;

  return {
    cubesRemoved,
    frozenDamageHits: totalIntactDrop,
    frozenCracksOnly,
    flowersCollected,
    keysCollected,
    keysExposed,
    fieldCacheUnlocked,
    sealOpened,
    coversUnlocked,
    coverUnitsDecremented,
    newlyAccessibleColors,
    basketsCompleted,
    hasProductiveBoardEffect,
  };
}

/**
 * Enumerates distinct legal strategic decisions for a queue state:
 * Two columns that activate the exact same connected bundle (horizontal pair/triple)
 * are grouped into ONE distinct strategic decision so meaningful choices are never inflated.
 */
export function listDistinctLegalMoves(engine, level, board, columns, slots) {
  const taper = Boolean(level.campaignLayout);
  const lockedKeys = engine.remainingKeys(board);
  const awaitingPollen = Boolean(level.campaignLayout?.pollination?.cache) && engine.remainingPollen(board) > 0;
  const byBundleKey = new Map();
  let legalColumnCount = 0;

  for (let colIdx = 0; colIdx < columns.length; colIdx += 1) {
    const move = engine.takeTopChoice(
      columns,
      colIdx,
      engine.SLOT_COUNT,
      slots.length,
      taper,
      awaitingPollen,
      lockedKeys,
    );
    if (!move) continue;
    legalColumnCount += 1;
    const bundleKey = move.taken
      .map((b) => b.id)
      .sort()
      .join('+');
    const existing = byBundleKey.get(bundleKey);
    if (existing) {
      existing.columns.push(colIdx);
    } else {
      byBundleKey.set(bundleKey, {
        bundleKey,
        primaryColumn: colIdx,
        columns: [colIdx],
        move,
        taken: move.taken,
        bundleSize: move.taken.length,
        isConnected: move.taken.length > 1,
        hasConcealedTaken: move.taken.some((b) => b.colorId < 0 || b.isMystery),
      });
    }
  }

  return {
    legalColumnCount,
    decisions: Array.from(byBundleKey.values()),
  };
}

/**
 * Applies a single fast settled move using production `takeTopChoice` + `settle`.
 * Also measures how many pre-existing waiting holding slots resumed collecting.
 */
function applyFastSettledMove(
  engine,
  level,
  board,
  columns,
  slots,
  decision,
  precomputedBeforeSnap = null,
  boardCovers = undefined,
) {
  const dual = engine.levelHasDualBarns(level);
  const beforeSnap = precomputedBeforeSnap ?? measureBoardSnapshot(engine, level, board, boardCovers);
  const prevSlots = slots.map((s, idx) => ({
    ...s,
    _tag: `prev-${idx}`,
    _initialRem: s.remaining,
  }));
  const added = decision.taken.map((b, idx) => ({
    colorId: b.colorId,
    remaining: b.colorId > 0 ? b.count : Math.max(1, b.count),
    _tag: `new-${idx}`,
    _initialRem: b.count,
  }));
  const combined = [...prevSlots, ...added];

  // Run production `settle` on PlanSlot[] (note: unknown negative colorIds never match positive board tiles!)
  const settled = engine.settle(board, combined, dual, boardCovers, level.palette);

  // Determine how many pre-existing waiting slots changed remaining count or cleared
  const afterByTag = new Map();
  for (const s of settled.slots) {
    if (s._tag) afterByTag.set(s._tag, s.remaining);
  }
  let waitingBasketsResumed = 0;
  let waitingBasketsCleared = 0;
  for (const ps of prevSlots) {
    const afterRem = afterByTag.get(ps._tag);
    if (afterRem === undefined) {
      waitingBasketsResumed += 1;
      waitingBasketsCleared += 1;
    } else if (afterRem < ps._initialRem) {
      waitingBasketsResumed += 1;
    }
  }

  // Strip helper tags from slots
  const cleanSlots = settled.slots.map((s) => ({ colorId: s.colorId, remaining: s.remaining }));
  const afterSnap = measureBoardSnapshot(engine, level, settled.board, settled.boardCovers);
  const delta = computeStepDelta(beforeSnap, afterSnap, decision.taken.length, slots.length, cleanSlots.length);

  return {
    board: settled.board,
    columns: decision.move.columns,
    slots: cleanSlots,
    boardCovers: settled.boardCovers,
    beforeSnap,
    afterSnap,
    delta: {
      ...delta,
      waitingBasketsResumed,
      waitingBasketsCleared,
      breakthrough:
        waitingBasketsResumed >= 1 ||
        delta.basketsCompleted >= 2 ||
        delta.keysCollected > 0 ||
        delta.fieldCacheUnlocked ||
        delta.sealOpened ||
        delta.coversUnlocked > 0,
    },
  };
}

/**
 * Simulates one opening column selection through the REAL game engine (`gameReducer` SELECT + STEP until idle).
 */
export function simulateOpeningMoveRealEngine(engine, level, columnIndex, maxChunks = 800) {
  let state = engine.createGame(level);
  const beforeSnap = measureBoardSnapshot(engine, level, state.board);
  const beforeCols = state.columns;
  const block = beforeCols[columnIndex]?.[0];
  const bundleSize = block ? engine.supplyBundleSize(beforeCols, block) : 0;

  const afterSelect = engine.gameReducer(state, { type: 'SELECT', column: columnIndex });
  if (afterSelect === state) {
    return { legal: false, timedOut: false };
  }
  state = afterSelect;

  let chunks = 0;
  while (
    chunks < maxChunks &&
    !engine.isComplete(state) &&
    !engine.isJam(state) &&
    (state.collectors.length > 0 || state.slots.some((s) => s.status === 'SPAWNING'))
  ) {
    state = engine.gameReducer(state, { type: 'STEP', steps: 25 });
    chunks += 1;
  }

  const timedOut =
    chunks >= maxChunks &&
    !engine.isComplete(state) &&
    !engine.isJam(state) &&
    (state.collectors.length > 0 || state.slots.some((s) => s.status === 'SPAWNING'));

  const afterSnap = measureBoardSnapshot(engine, level, state.board);
  const delta = computeStepDelta(beforeSnap, afterSnap, bundleSize, 0, state.slots.length);

  return {
    legal: true,
    timedOut,
    stepsExecuted: state.simSteps,
    slotsAfter: state.slots.length,
    isComplete: engine.isComplete(state),
    isJam: engine.isJam(state),
    delta,
  };
}

// ============================================================================
// 3. Expanded 7-Category Opening Move Classifier (Visible Info + Real Engine)
// ============================================================================

/**
 * Bounded visible-only search from an already-committed unproductive visible state
 * to determine whether a `strategic_dig` (depth 1) or `deep_strategic_dig` (depth 2–3)
 * leads to a deterministic visible productive action, or depends on concealed info (`uninformed_gamble`)
 * vs. budget exhaustion (`unresolved`).
 */
function searchVisibleFollowUpPayoff(engine, level, visBoard, visCols, visSlots, maxExtraDepth, maxNodes) {
  let nodes = 0;
  let budgetExhausted = false;
  let sawConcealedOpportunity = false;

  // Iterative deepening over extraDepth = 1 .. maxExtraDepth so depth-1 (`strategic_dig`) is always found first
  for (let depthLimit = 1; depthLimit <= maxExtraDepth; depthLimit += 1) {
    const dfs = (b, cols, slots, depth) => {
      if (nodes >= maxNodes) {
        budgetExhausted = true;
        return null;
      }
      nodes += 1;
      const { decisions } = listDistinctLegalMoves(engine, level, b, cols, slots);
      for (const dec of decisions) {
        if (dec.hasConcealedTaken) {
          sawConcealedOpportunity = true;
          continue; // Never claim concealed `?` move as deterministic visible payoff
        }
        const res = applyFastSettledMove(engine, level, b, cols, slots, dec);
        if (res.delta.hasProductiveBoardEffect) {
          return {
            found: true,
            extraDepth: depth,
            breakthrough: res.delta.breakthrough,
            cubesRemoved: res.delta.cubesRemoved,
            frozenDamageHits: res.delta.frozenDamageHits,
            flowersCollected: res.delta.flowersCollected,
            keysCollected: res.delta.keysCollected,
          };
        }
        if (depth < depthLimit && res.slots.length < engine.SLOT_COUNT) {
          const sub = dfs(res.board, res.columns, res.slots, depth + 1);
          if (sub?.found) return sub;
        }
      }
      return null;
    };

    const hit = dfs(visBoard, visCols, visSlots, 1);
    if (hit) return { ...hit, budgetExhausted, sawConcealedOpportunity };
  }

  return { found: false, extraDepth: null, budgetExhausted, sawConcealedOpportunity };
}

/**
 * Finds minimum visible-only planning depth (1..maxDepth) to:
 *  - first productive collection (`cubesRemoved > 0` or frost/flower/key progress)
 *  - first full basket completion (`basketsCompleted > 0`)
 * Uses strictly visible player information (never peeks at concealed blocks/tiles).
 */
export function computeMinVisibleOpeningDepths(engine, level, visView, maxDepth = 4, maxNodes = 250) {
  let minDepthToCollection = null;
  let minDepthToCompletion = null;
  let nodes = 0;
  let budgetExhausted = false;

  const queue = [{ board: visView.board, columns: visView.columns, slots: visView.slots, depth: 0 }];
  const seen = new Set();

  while (queue.length > 0) {
    if (minDepthToCollection !== null && minDepthToCompletion !== null) break;
    if (nodes >= maxNodes) {
      budgetExhausted = true;
      break;
    }
    const cur = queue.shift();
    if (cur.depth >= maxDepth) continue;
    nodes += 1;

    const { decisions } = listDistinctLegalMoves(engine, level, cur.board, cur.columns, cur.slots);
    for (const dec of decisions) {
      if (dec.hasConcealedTaken) continue; // Only deterministic visible plans count
      const res = applyFastSettledMove(engine, level, cur.board, cur.columns, cur.slots, dec);
      const nextDepth = cur.depth + 1;
      if (minDepthToCollection === null && res.delta.hasProductiveBoardEffect) {
        minDepthToCollection = nextDepth;
      }
      if (minDepthToCompletion === null && res.delta.basketsCompleted > 0) {
        minDepthToCompletion = nextDepth;
      }
      if (nextDepth < maxDepth && res.slots.length < engine.SLOT_COUNT) {
        const key = `${res.columns.map((c) => c.slice(0, 3).map((x) => x.id).join('.')).join('/')}|${res.slots.map((s) => `${s.colorId}:${s.remaining}`).sort().join(',')}`;
        if (!seen.has(key)) {
          seen.add(key);
          queue.push({ board: res.board, columns: res.columns, slots: res.slots, depth: nextDepth });
        }
      }
    }
  }

  return {
    minDepthToCollection,
    minDepthToCompletion,
    unresolvedCollection: minDepthToCollection === null && budgetExhausted,
    unresolvedCompletion: minDepthToCompletion === null && budgetExhausted,
  };
}

/**
 * Full authoritative opening audit for one campaign level:
 * - Classifies every distinct legal opening decision using visible-only player information
 * - Independently simulates EVERY legal opening decision in BOTH fast `settle()` AND real engine `gameReducer`
 * - Records any fast-vs-real discrepancies
 * - Optionally verifies how many distinct opening decisions remain booster-free solvable (distinct viable openings)
 */
export function auditLevelOpening(engine, level, opts = {}) {
  const { checkViability = true, viabilityNodeBudget = 3000, checkRealEngine = true } = opts;
  const initState = engine.createGame(level);
  const trueBoard = initState.board;
  const trueCols = initState.columns;
  const visView = createVisiblePlayerView(engine, level, trueBoard, trueCols, []);

  // Count front-row & buried connected groups
  const linkRowMap = new Map();
  trueCols.forEach((col) =>
    col.forEach((block, rowIdx) => {
      if (!block.linkId) return;
      const cur = linkRowMap.get(block.linkId) ?? { size: 0, minRow: 99, maxRow: -1 };
      cur.size += 1;
      cur.minRow = Math.min(cur.minRow, rowIdx);
      cur.maxRow = Math.max(cur.maxRow, rowIdx);
      linkRowMap.set(block.linkId, cur);
    }),
  );

  const { legalColumnCount, decisions: visDecisions } = listDistinctLegalMoves(
    engine,
    level,
    visView.board,
    visView.columns,
    [],
  );
  const { decisions: trueDecisions } = listDistinctLegalMoves(engine, level, trueBoard, trueCols, []);
  const trueDecByKey = new Map(trueDecisions.map((d) => [d.bundleKey, d]));

  const frontRowConnectedPairs = visDecisions.filter((d) => d.bundleSize === 2).length;
  const frontRowConnectedTriples = visDecisions.filter((d) => d.bundleSize === 3).length;
  const buriedConnectedGroups = Array.from(linkRowMap.values()).filter((g) => g.minRow > 0).length;

  const counts = {
    immediate_clear: 0,
    partial_commitment: 0,
    strategic_dig: 0,
    deep_strategic_dig: 0,
    uninformed_gamble: 0,
    unresolved: 0,
    breakthrough_flag: 0,
  };

  const evaluatedDecisions = [];
  const fastVsRealDiscrepancies = [];
  let viableOpeningStrategies = 0;
  let unresolvedViabilityChecks = 0;

  for (const visDec of visDecisions) {
    const trueDec = trueDecByKey.get(visDec.bundleKey);
    const visFast = applyFastSettledMove(engine, level, visView.board, visView.columns, [], visDec);
    const trueFast = applyFastSettledMove(engine, level, trueBoard, trueCols, [], trueDec);
    const realSim = checkRealEngine
      ? simulateOpeningMoveRealEngine(engine, level, visDec.primaryColumn, 800)
      : null;

    // Record discrepancy between fast settle() and actual real game engine
    if (
      realSim &&
      !realSim.timedOut &&
      (realSim.delta.cubesRemoved !== trueFast.delta.cubesRemoved ||
        realSim.delta.frozenDamageHits !== trueFast.delta.frozenDamageHits ||
        realSim.delta.flowersCollected !== trueFast.delta.flowersCollected ||
        realSim.delta.keysCollected !== trueFast.delta.keysCollected ||
        realSim.slotsAfter !== trueFast.slots.length)
    ) {
      fastVsRealDiscrepancies.push({
        bundleKey: visDec.bundleKey,
        column: visDec.primaryColumn,
        fast: {
          cubesRemoved: trueFast.delta.cubesRemoved,
          frozenDamageHits: trueFast.delta.frozenDamageHits,
          flowersCollected: trueFast.delta.flowersCollected,
          keysCollected: trueFast.delta.keysCollected,
          slotsAfter: trueFast.slots.length,
        },
        real: {
          cubesRemoved: realSim.delta.cubesRemoved,
          frozenDamageHits: realSim.delta.frozenDamageHits,
          flowersCollected: realSim.delta.flowersCollected,
          keysCollected: realSim.delta.keysCollected,
          slotsAfter: realSim.slotsAfter,
        },
      });
    }

    // Determine expanded visible-only classification (Override #1)
    let classification = 'unresolved';
    let breakthrough = Boolean(visFast.delta.breakthrough);
    let digDepth = null;

    if (visDec.hasConcealedTaken) {
      // Selecting an opaque Mystery Basket directly depends on information unavailable to the player
      classification = 'uninformed_gamble';
    } else if (visFast.delta.hasProductiveBoardEffect && visFast.slots.length === 0) {
      classification = 'immediate_clear';
    } else if (visFast.delta.hasProductiveBoardEffect) {
      classification = 'partial_commitment';
    } else {
      // Zero immediate visible board effect: test whether visible rows underneath yield depth-1 or depth-2..3 dig
      const dig = searchVisibleFollowUpPayoff(
        engine,
        level,
        visFast.board,
        visFast.columns,
        visFast.slots,
        3,
        160,
      );
      if (dig.found) {
        digDepth = dig.extraDepth;
        classification = dig.extraDepth === 1 ? 'strategic_dig' : 'deep_strategic_dig';
        if (dig.breakthrough) breakthrough = true;
      } else {
        // Check if uncovering exposed a concealed block (mystery / locked / row-3+ opaque)
        const exposedConcealed = visDec.columns.some((c) => {
          const nextTop = visFast.columns[c]?.[0];
          return nextTop && (nextTop.colorId < 0 || nextTop.isMystery || nextTop.isFutureHidden);
        });
        if (exposedConcealed || dig.sawConcealedOpportunity) {
          classification = 'uninformed_gamble';
        } else if (dig.budgetExhausted) {
          classification = 'unresolved';
        } else {
          // Even deeper visible-only paths beyond depth 3 cannot be established within depth=3 budget
          classification = 'unresolved';
        }
      }
    }

    counts[classification] += 1;
    if (breakthrough) counts.breakthrough_flag += 1;

    // Optional viability check: after making this opening decision, can the remaining queue still be solved booster-free?
    let viableStatus = 'not_checked';
    if (checkViability) {
      // Build a synthetic post-opening state check using solveQueueDetailed-compatible bounded search?
      // Note: solveQueueDetailed starts from freshBoard(level), so we check via a fast bounded settled DFS from post-move state!
      viableStatus = checkPostOpeningViable(engine, level, trueFast.board, trueFast.columns, trueFast.slots, viabilityNodeBudget);
      if (viableStatus === 'viable') viableOpeningStrategies += 1;
      else if (viableStatus === 'unresolved') unresolvedViabilityChecks += 1;
    }

    evaluatedDecisions.push({
      bundleKey: visDec.bundleKey,
      columns: visDec.columns,
      bundleSize: visDec.bundleSize,
      isConnected: visDec.isConnected,
      classification,
      breakthrough,
      digDepth,
      viableStatus,
      visibleFastDelta: {
        cubesRemoved: visFast.delta.cubesRemoved,
        frozenDamageHits: visFast.delta.frozenDamageHits,
        frozenCracksOnly: visFast.delta.frozenCracksOnly,
        flowersCollected: visFast.delta.flowersCollected,
        keysCollected: visFast.delta.keysCollected,
        keysExposed: visFast.delta.keysExposed,
        fieldCacheUnlocked: visFast.delta.fieldCacheUnlocked,
        newlyAccessibleColorsCount: visFast.delta.newlyAccessibleColors.length,
        basketsCompleted: visFast.delta.basketsCompleted,
        slotsAfter: visFast.slots.length,
      },
      realEngineDelta: realSim
        ? {
            timedOut: realSim.timedOut,
            cubesRemoved: realSim.delta.cubesRemoved,
            frozenDamageHits: realSim.delta.frozenDamageHits,
            flowersCollected: realSim.delta.flowersCollected,
            keysCollected: realSim.delta.keysCollected,
            fieldCacheUnlocked: realSim.delta.fieldCacheUnlocked,
            basketsCompleted: realSim.delta.basketsCompleted,
            slotsAfter: realSim.slotsAfter,
            stepsExecuted: realSim.stepsExecuted,
          }
        : null,
    });
  }

  const depths = computeMinVisibleOpeningDepths(engine, level, visView, 4, 250);
  const immediatelyProductiveDecisions = counts.immediate_clear + counts.partial_commitment;

  return {
    legalOpeningColumns: legalColumnCount,
    distinctOpeningDecisions: visDecisions.length,
    immediatelyProductiveDecisions,
    immediatelyCompletableOpeningBaskets: counts.immediate_clear,
    productivePartialCommitments: counts.partial_commitment,
    counts,
    frontRowConnectedOpportunities: {
      pairs: frontRowConnectedPairs,
      triples: frontRowConnectedTriples,
      total: frontRowConnectedPairs + frontRowConnectedTriples,
      buriedConnectedGroups,
    },
    minVisibleDepthToFirstCollection: depths.minDepthToCollection,
    minVisibleDepthToFirstBasketCompletion: depths.minDepthToCompletion,
    unresolvedDepthSearch: depths.unresolvedCollection || depths.unresolvedCompletion,
    distinctViableOpeningStrategies: checkViability ? viableOpeningStrategies : null,
    unresolvedViabilityChecks,
    fastVsRealDiscrepancies,
    decisions: evaluatedDecisions,
  };
}

function checkPostOpeningViable(engine, level, board, columns, slots, nodeBudget = 3000) {
  const dual = engine.levelHasDualBarns(level);
  const taper = Boolean(level.campaignLayout);
  const failed = new Set();
  let nodes = 0;
  let timedOut = false;

  const isBoardCleared = (b) => b.every((row) => row.every((t) => t.state === 'EMPTY'));

  const dfs = (b, cols, sl) => {
    if (isBoardCleared(b)) return true;
    if (sl.length >= engine.SLOT_COUNT) return false;
    if (nodes >= nodeBudget) {
      timedOut = true;
      return false;
    }
    nodes += 1;
    const key =
      cols.map((c) => c.map((x) => `${x.id}${x.isLocked ? '!' : ''}`).join('.')).join('/') +
      '|' +
      sl
        .map((s) => `${s.colorId}:${s.remaining}`)
        .sort()
        .join(',');
    if (failed.has(key)) return false;

    const open = engine.reachableColors(b);
    const awaitingPollen = Boolean(level.campaignLayout?.pollination?.cache) && engine.remainingPollen(b) > 0;
    const lockedKeys = engine.remainingKeys(b);
    const seenBundles = new Set();
    const options = [];
    for (let i = 0; i < cols.length; i += 1) {
      const move = engine.takeTopChoice(cols, i, engine.SLOT_COUNT, sl.length, taper, awaitingPollen, lockedKeys);
      if (!move) continue;
      const bk = move.taken.map((x) => x.id).sort().join('+');
      if (seenBundles.has(bk)) continue;
      seenBundles.add(bk);
      const score = move.taken.some((x) => open.has(x.colorId)) ? 1 : 0;
      options.push({ move, score });
    }
    options.sort((a, b2) => b2.score - a.score);

    for (const { move } of options) {
      const added = move.taken.map((item) => ({ colorId: item.colorId, remaining: item.count }));
      const next = engine.settle(b, [...sl, ...added], dual);
      if (dfs(next.board, move.columns, next.slots)) return true;
      if (timedOut) return false;
    }
    failed.add(key);
    return false;
  };

  const ok = dfs(board, columns, slots);
  if (ok) return 'viable';
  return timedOut ? 'unresolved' : 'dead_end';
}

// ============================================================================
// 4. Beam-Bounded Visible-Information Strategic Lookahead Bot
// ============================================================================

function evaluateStepReward(lastDelta) {
  if (!lastDelta) return 0;
  let reward = 0;
  reward += lastDelta.cubesRemoved * 11;
  reward += lastDelta.frozenDamageHits * 9;
  reward += lastDelta.flowersCollected * 65;
  reward += lastDelta.keysCollected * 185;
  reward += lastDelta.keysExposed * 55;
  if (lastDelta.fieldCacheUnlocked) reward += 155;
  if (lastDelta.sealOpened) reward += 260;
  reward += (lastDelta.coversUnlocked ?? 0) * 240;
  reward += (lastDelta.coverUnitsDecremented ?? 0) * 7;
  reward += lastDelta.basketsCompleted * 95;
  reward += lastDelta.waitingBasketsResumed * 85;
  if (lastDelta.waitingBasketsResumed >= 2) reward += 130;
  reward += lastDelta.newlyAccessibleColors.length * 18;
  return reward;
}

function evaluateVisibleStatePosition(engine, level, board, columns, slots, boardCovers = undefined) {
  let solidRemaining = 0;
  for (let r = 0; r < board.length; r += 1) {
    const row = board[r];
    for (let c = 0; c < row.length; c += 1) {
      if (row[c].state !== 'EMPTY') solidRemaining += 1;
    }
  }
  if (solidRemaining === 0) return { score: 1_000_000, terminal: 'win' };

  const freeSlots = engine.SLOT_COUNT - slots.length;
  if (freeSlots <= 0) return { score: -500_000, terminal: 'jam' };

  let score = 0;
  // 1. Holding-slot safety (strongest non-terminal driver)
  if (slots.length === 0) score += 160;
  else if (slots.length === 1) score += 110;
  else if (slots.length === 2) score += 50;
  else if (slots.length === 3) score -= 35;
  else if (slots.length === 4) score -= 185;

  // 2. Visible future opportunity in front row (row 0) and visible queue rows (1..2)
  const visibleReachable = new Set();
  for (let r = 0; r < board.length; r += 1) {
    for (let c = 0; c < board[r].length; c += 1) {
      const t = board[r][c];
      if (t.state === 'SOLID' && t.isAccessible && t.colorId > 0) visibleReachable.add(t.colorId);
    }
  }
  const slotColors = new Set(slots.map((s) => s.colorId).filter((c) => c > 0));
  let reachableFrontMoves = 0;
  let visibleDigNextCount = 0;

  const { decisions } = listDistinctLegalMoves(engine, level, board, columns, slots);
  if (decisions.length === 0) return { score: -450_000, terminal: 'jam' };

  const coverNeeds = boardCovers?.length
    ? engine.activeCoverColorIds(boardCovers, level.palette)
    : null;

  for (const dec of decisions) {
    const anyReachable = dec.taken.some((b) => b.colorId > 0 && visibleReachable.has(b.colorId));
    if (anyReachable) {
      reachableFrontMoves += 1;
      if (dec.taken.every((b) => b.colorId > 0 && visibleReachable.has(b.colorId))) {
        score += 32;
      }
      if (
        coverNeeds &&
        dec.taken.some((b) => b.colorId > 0 && visibleReachable.has(b.colorId) && coverNeeds.neededColorIds.has(b.colorId))
      ) {
        score += 24;
      }
    }
  }
  for (let c = 0; c < columns.length; c += 1) {
    const row1 = columns[c]?.[1];
    if (row1 && row1.colorId > 0 && visibleReachable.has(row1.colorId)) {
      visibleDigNextCount += 1;
    }
    const row0 = columns[c]?.[0];
    if (row0 && row0.colorId > 0 && slotColors.has(row0.colorId) && !visibleReachable.has(row0.colorId)) {
      score -= 10;
    }
  }
  score += reachableFrontMoves * 26 + visibleDigNextCount * 10;
  score -= solidRemaining * 0.6;
  return { score, terminal: null };
}

/**
 * Selects a move for the Strategic bot using ONLY `createVisiblePlayerView`.
 * Uses proper Bellman discounting (`stepReward + 0.15 * statePos + 0.85 * bestFuture`) so
 * taking a productive breakthrough immediately always outscores delaying it via a dead move.
 * Returns `{ column, score, hadTieOrRandom, nodesVisited, timedOut }`.
 */
export function chooseStrategicMove(engine, level, board, columns, slots, random, opts = {}) {
  const { depth = 2, beamWidth = 4, maxNodes = 48, boardCovers = undefined } = opts;
  // STRICT FAIRNESS BOUNDARY: mask all concealed information BEFORE any evaluation or lookahead cloning!
  const vis = createVisiblePlayerView(engine, level, board, columns, slots, boardCovers);
  const { decisions } = listDistinctLegalMoves(engine, level, vis.board, vis.columns, vis.slots);
  if (decisions.length === 0) {
    return { column: -1, score: -Infinity, hadTieOrRandom: false, nodesVisited: 0, timedOut: false };
  }
  if (decisions.length === 1) {
    return {
      column: decisions[0].primaryColumn,
      score: 0,
      hadTieOrRandom: false,
      nodesVisited: 1,
      timedOut: false,
    };
  }

  let nodesVisited = 0;
  const GAMMA = 0.85;

  const scoreTransition = (b, cols, sl, dec, parentSnap, covs) => {
    nodesVisited += 1;
    const res = applyFastSettledMove(engine, level, b, cols, sl, dec, parentSnap, covs);
    const pos = evaluateVisibleStatePosition(engine, level, res.board, res.columns, res.slots, res.boardCovers);
    let stepRew = evaluateStepReward(res.delta);
    if (dec.hasConcealedTaken) {
      stepRew -= sl.length >= 3 ? 220 : 65;
    }
    let digHint = 0;
    if (!res.delta.hasProductiveBoardEffect && !dec.hasConcealedTaken) {
      const nextOpen = new Set();
      for (let r = 0; r < res.board.length; r += 1) {
        for (let c = 0; c < res.board[r].length; c += 1) {
          const t = res.board[r][c];
          if (t.state === 'SOLID' && t.isAccessible && t.colorId > 0) nextOpen.add(t.colorId);
        }
      }
      for (const colIdx of dec.columns) {
        const exposed = res.columns[colIdx]?.[0];
        if (exposed && exposed.colorId > 0 && nextOpen.has(exposed.colorId)) {
          digHint += 42;
        }
      }
    }
    const leafScore = pos.terminal ? pos.score : stepRew + digHint + pos.score;
    return { dec, res, pos, stepRew, digHint, leafScore };
  };

  const expandBeam = (b, cols, sl, covs, remainingDepth) => {
    const { decisions: decs } = listDistinctLegalMoves(engine, level, b, cols, sl);
    if (decs.length === 0) return -450_000;

    const parentSnap = measureBoardSnapshot(engine, level, b, covs);
    const scored = decs.map((dec) => scoreTransition(b, cols, sl, dec, parentSnap, covs));
    scored.sort((a, b2) => b2.leafScore - a.leafScore);

    if (remainingDepth <= 1 || nodesVisited >= maxNodes) {
      return scored[0].leafScore;
    }

    const topBeam = scored.slice(0, beamWidth);
    let best = -Infinity;
    for (const item of topBeam) {
      if (item.pos.terminal === 'win') return item.pos.score;
      if (item.pos.terminal === 'jam' || nodesVisited >= maxNodes) {
        best = Math.max(best, item.leafScore);
        continue;
      }
      const future = expandBeam(item.res.board, item.res.columns, item.res.slots, item.res.boardCovers, remainingDepth - 1);
      const val =
        future <= -400_000
          ? future
          : future >= 900_000
            ? future * GAMMA + item.stepRew
            : item.stepRew + 0.15 * item.pos.score + GAMMA * future;
      if (val > best) best = val;
    }
    return best;
  };

  // Root-level beam evaluation
  const rootSnap = measureBoardSnapshot(engine, level, vis.board, vis.boardCovers);
  const rootScored = decisions.map((dec) => {
    const t = scoreTransition(vis.board, vis.columns, vis.slots, dec, rootSnap, vis.boardCovers);
    return { ...t, finalScore: t.leafScore };
  });
  rootScored.sort((a, b) => b.leafScore - a.leafScore);

  const rootBeam = rootScored.slice(0, Math.max(beamWidth, 4));
  for (const item of rootBeam) {
    if (item.pos.terminal || depth <= 1 || nodesVisited >= maxNodes) {
      item.finalScore = item.leafScore;
      continue;
    }
    const future = expandBeam(item.res.board, item.res.columns, item.res.slots, item.res.boardCovers, depth - 1);
    item.finalScore =
      future <= -400_000
        ? future
        : future >= 900_000
          ? future * GAMMA + item.stepRew
          : item.stepRew + 0.15 * item.pos.score + GAMMA * future;
  }

  rootBeam.sort((a, b) => b.finalScore - a.finalScore);
  const topScore = rootBeam[0].finalScore;
  const nearTies = rootBeam.filter((item) => topScore - item.finalScore <= 2.0);
  const hadTieOrRandom = nearTies.length > 1 || rootBeam[0].dec.hasConcealedTaken;
  const picked = nearTies.length > 1 ? nearTies[Math.floor(random() * nearTies.length)] : rootBeam[0];

  return {
    column: picked.dec.primaryColumn,
    score: Number(picked.finalScore.toFixed(2)),
    hadTieOrRandom,
    nodesVisited,
    timedOut: nodesVisited >= maxNodes,
    allRootScores: rootBeam.map((r) => ({ col: r.dec.primaryColumn, score: Number(r.finalScore.toFixed(2)) })),
  };
}

/**
 * Plays ONE complete trial of a level with the visible-only Strategic bot on the true board/queue,
 * collecting rich holding-slot, breakthrough, escape, and consecutive-unproductive telemetry.
 */
export function runStrategicTrial(engine, level, columns, seed, opts = {}) {
  const { depth = 2, beamWidth = 4, maxNodesPerMove = 48, maxPicks = 220, deadlineMs = Infinity } = opts;
  const random = engine.seededRandom(seed);
  const taper = Boolean(level.campaignLayout);
  const initState = engine.createGame(level);
  let board = initState.board;
  let boardCovers = initState.boardCovers;
  let currentCols = engine.normalizeColumns(columns, taper);
  let slots = [];

  const picks = [];
  let peakSlots = 0;
  let stepsAt4Slots = 0;
  let stepsAt5Slots = 0;
  let nearCapacityEscapes = 0;
  let multiWaitingResumes = 0;
  let breakthroughCount = 0;
  let consecutiveUnproductive = 0;
  let maxConsecutiveUnproductive = 0;
  const unproductiveStreaks = [];
  let hadAnyRandomOrTie = false;
  let timedOut = false;

  const isBoardCleared = (b) => b.every((row) => row.every((t) => t.state === 'EMPTY'));

  for (let step = 0; step < maxPicks; step += 1) {
    if (isBoardCleared(board)) {
      if (consecutiveUnproductive > 0) unproductiveStreaks.push(consecutiveUnproductive);
      return {
        won: true,
        timedOut: false,
        picks,
        hadAnyRandomOrTie,
        metrics: summarizeRunMetrics({
          stepCount: picks.length,
          peakSlots,
          stepsAt4Slots,
          stepsAt5Slots,
          nearCapacityEscapes,
          multiWaitingResumes,
          breakthroughCount,
          maxConsecutiveUnproductive,
          unproductiveStreaks,
        }),
      };
    }
    if (slots.length >= engine.SLOT_COUNT) break;
    if (performance.now() > deadlineMs) {
      timedOut = true;
      break;
    }

    const choice = chooseStrategicMove(engine, level, board, currentCols, slots, random, {
      depth,
      beamWidth,
      maxNodes: maxNodesPerMove,
      boardCovers,
    });
    if (choice.hadTieOrRandom) hadAnyRandomOrTie = true;
    if (choice.column < 0) break;

    // Apply the chosen column on the TRUE state
    const { decisions } = listDistinctLegalMoves(engine, level, board, currentCols, slots);
    const trueDec = decisions.find((d) => d.columns.includes(choice.column));
    if (!trueDec) break;

    const prevSlotsLen = slots.length;
    const res = applyFastSettledMove(engine, level, board, currentCols, slots, trueDec, null, boardCovers);
    picks.push(choice.column);

    const peakThisMove = Math.max(prevSlotsLen + trueDec.bundleSize, res.slots.length);
    peakSlots = Math.max(peakSlots, peakThisMove);
    if (res.slots.length === 4) stepsAt4Slots += 1;
    if (res.slots.length >= 5) stepsAt5Slots += 1;
    if (prevSlotsLen >= 4 && res.slots.length <= 2) nearCapacityEscapes += 1;
    if (res.delta.waitingBasketsResumed >= 2) multiWaitingResumes += 1;
    if (res.delta.breakthrough) breakthroughCount += 1;

    if (res.delta.hasProductiveBoardEffect) {
      if (consecutiveUnproductive > 0) {
        unproductiveStreaks.push(consecutiveUnproductive);
        consecutiveUnproductive = 0;
      }
    } else {
      consecutiveUnproductive += 1;
      if (consecutiveUnproductive > maxConsecutiveUnproductive) {
        maxConsecutiveUnproductive = consecutiveUnproductive;
      }
    }

    board = res.board;
    boardCovers = res.boardCovers;
    currentCols = res.columns;
    slots = res.slots;
  }

  if (consecutiveUnproductive > 0) unproductiveStreaks.push(consecutiveUnproductive);
  return {
    won: !timedOut && isBoardCleared(board),
    timedOut,
    picks,
    hadAnyRandomOrTie,
    metrics: summarizeRunMetrics({
      stepCount: picks.length,
      peakSlots,
      stepsAt4Slots,
      stepsAt5Slots,
      nearCapacityEscapes,
      multiWaitingResumes,
      breakthroughCount,
      maxConsecutiveUnproductive,
      unproductiveStreaks,
    }),
  };
}

function summarizeRunMetrics({
  stepCount,
  peakSlots,
  stepsAt4Slots,
  stepsAt5Slots,
  nearCapacityEscapes,
  multiWaitingResumes,
  breakthroughCount,
  maxConsecutiveUnproductive,
  unproductiveStreaks,
}) {
  const denom = Math.max(1, stepCount);
  const avgConsecutiveUnproductive =
    unproductiveStreaks.length > 0
      ? Number((unproductiveStreaks.reduce((a, b) => a + b, 0) / unproductiveStreaks.length).toFixed(2))
      : 0;
  return {
    totalPicks: stepCount,
    peakSlots,
    pctStepsAt4Slots: Number(((stepsAt4Slots / denom) * 100).toFixed(1)),
    pctStepsAt5Slots: Number(((stepsAt5Slots / denom) * 100).toFixed(1)),
    nearCapacityEscapes,
    multiWaitingResumes,
    breakthroughCount,
    avgConsecutiveUnproductive,
    maxConsecutiveUnproductive,
  };
}

// ============================================================================
// 5. Fair-Bot Concealed-Information Parity Regression Test (Requirement #4)
// ============================================================================

/**
 * Verifies that two visually identical game states containing DIFFERENT concealed information
 * (different hidden Mystery Basket colors/counts, different hidden `?` board tile colors,
 * and different row-3+ hidden queue baskets) produce the EXACT SAME Strategic decision & scores!
 */
export function verifyStrategicFairness(engine) {
  const level = engine.LEVELS.find((l) => l.id === 23); // Marion 3 (Mystery Baskets + full queue)
  assert.ok(level, 'Fairness test requires Level 23');
  const init = engine.createGame(level);

  const cloneBoard = (b) => b.map((row) => row.map((t) => ({ ...t })));
  const cloneCols = (cols) => cols.map((col) => col.map((blk) => ({ ...blk })));

  // Construct State A and State B: visually 100% identical, concealed data radically different
  const boardA = cloneBoard(init.board);
  const boardB = cloneBoard(init.board);
  // Mark several interior tiles as hidden `?` with completely different underlying colorIds
  const paletteIds = Object.keys(level.palette).map(Number);
  const c1 = paletteIds[0];
  const c2 = paletteIds[paletteIds.length - 1];
  for (let r = 3; r < 8; r += 1) {
    for (let c = 3; c < 8; c += 1) {
      if (boardA[r][c].state === 'SOLID') {
        boardA[r][c] = { ...boardA[r][c], isHidden: true, colorId: c1 };
        boardB[r][c] = { ...boardB[r][c], isHidden: true, colorId: c2 };
      }
    }
  }

  const colsA = cloneCols(init.columns);
  const colsB = cloneCols(init.columns);
  // Force row-0 of col 0 to be a visible Mystery Basket with DIFFERENT concealed colors & counts
  if (colsA[0]?.[0]) {
    colsA[0][0] = { ...colsA[0][0], isMystery: true, colorId: c1, count: 9 };
    colsB[0][0] = { ...colsB[0][0], isMystery: true, colorId: c2, count: 41 };
  }
  // Force row-1 of col 1 to be a visible Mystery Basket with DIFFERENT concealed colors & counts
  if (colsA[1]?.[1]) {
    colsA[1][1] = { ...colsA[1][1], isMystery: true, colorId: c1, count: 7 };
    colsB[1][1] = { ...colsB[1][1], isMystery: true, colorId: c2, count: 38 };
  }
  // Scramble ALL future queue rows >= VISIBLE_QUEUE_ROWS (row 3+) completely between A and B
  for (let colIdx = 0; colIdx < colsA.length; colIdx += 1) {
    for (let rowIdx = VISIBLE_QUEUE_ROWS; rowIdx < colsA[colIdx].length; rowIdx += 1) {
      colsA[colIdx][rowIdx] = { ...colsA[colIdx][rowIdx], colorId: c1, count: 5 };
      colsB[colIdx][rowIdx] = { ...colsB[colIdx][rowIdx], colorId: c2, count: 60 };
    }
  }

  for (const testSeed of [101, 202, 303, 404, 505]) {
    const pickA = chooseStrategicMove(engine, level, boardA, colsA, [], engine.seededRandom(testSeed), {
      depth: 2,
      beamWidth: 4,
      maxNodes: 48,
    });
    const pickB = chooseStrategicMove(engine, level, boardB, colsB, [], engine.seededRandom(testSeed), {
      depth: 2,
      beamWidth: 4,
      maxNodes: 48,
    });
    assert.equal(
      pickA.column,
      pickB.column,
      `Fairness violation (seed ${testSeed}): concealed state altered Strategic pick (${pickA.column} vs ${pickB.column})`,
    );
    assert.deepEqual(
      pickA.allRootScores,
      pickB.allRootScores,
      `Fairness violation (seed ${testSeed}): concealed state leaked into lookahead scores`,
    );
  }

  return { passed: true, seedsTested: 5, visibleQueueRows: VISIBLE_QUEUE_ROWS };
}

// ============================================================================
// 6. Statistical Uncertainty (95% Wilson CI) & Three-Peak Rolling Wave Target
// ============================================================================

export function wilsonInterval95(wins, trials) {
  if (trials <= 0) return { pct: null, loPct: null, hiPct: null };
  const z = 1.959963984540054;
  const p = wins / trials;
  const z2 = z * z;
  const denom = 1 + z2 / trials;
  const center = (p + z2 / (2 * trials)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p) + z2 / (4 * trials)) / trials)) / denom;
  return {
    pct: Number((p * 100).toFixed(1)),
    loPct: Number((Math.max(0, center - margin) * 100).toFixed(1)),
    hiPct: Number((Math.min(1, center + margin) * 100).toFixed(1)),
  };
}

/**
 * Intended Three-Peak Rolling Wave difficulty target (Base §4):
 * - Madison County (Chapter 0 / IDs 1–10):
 *   1: Tutorial, 2: Easy, 3: Easy, 4: Normal, 5: Normal, 6: Normal, 7: Hard, 8: Normal, 9: Hard, 10: County Finale
 * - Standard Counties (Chapters 1–9 / IDs 11–100):
 *   1: Easy, 2: Normal, 3: Normal, 4: Hard, 5: Easy (Recovery), 6: Normal, 7: Normal, 8: Hard, 9: Normal (Runway), 10: Very Hard (County Finale)
 */
export function intendedThreePeakDifficulty(chapterIndex, chapterStep) {
  if (chapterIndex === 0) {
    const madison = [
      { label: 'Tutorial', canonical: 'easy' },
      { label: 'Easy', canonical: 'easy' },
      { label: 'Easy', canonical: 'easy' },
      { label: 'Normal', canonical: 'normal' },
      { label: 'Normal', canonical: 'normal' },
      { label: 'Normal', canonical: 'normal' },
      { label: 'Hard', canonical: 'hard' },
      { label: 'Normal', canonical: 'normal' },
      { label: 'Hard', canonical: 'hard' },
      { label: 'County Finale', canonical: 'county_finale' },
    ];
    return madison[chapterStep - 1] ?? { label: 'Normal', canonical: 'normal' };
  }
  const standard = [
    { label: 'Easy', canonical: 'easy' },
    { label: 'Normal', canonical: 'normal' },
    { label: 'Normal', canonical: 'normal' },
    { label: 'Hard', canonical: 'hard' },
    { label: 'Easy (Recovery)', canonical: 'easy' },
    { label: 'Normal', canonical: 'normal' },
    { label: 'Normal', canonical: 'normal' },
    { label: 'Hard', canonical: 'hard' },
    { label: 'Normal (Runway)', canonical: 'normal' },
    { label: 'Very Hard (County Finale)', canonical: 'county_finale' },
  ];
  return standard[chapterStep - 1] ?? { label: 'Normal', canonical: 'normal' };
}

// ============================================================================
// 7. Rule-Based Primary Puzzle Archetype Tagger & Diagnostic Flags
// ============================================================================

export function classifyPuzzleArchetype({ mechanics, opening, strategicSummary }) {
  const activeMechanicCount =
    Number(mechanics.mystery > 0) +
    Number(mechanics.keyLock > 0) +
    Number(mechanics.frozen > 0) +
    Number(mechanics.pollination) +
    Number(mechanics.connectedPairs + mechanics.connectedTriples > 0);

  if (activeMechanicCount >= 3 || (mechanics.keyLock > 0 && mechanics.frozen > 0)) {
    return 'combination_puzzle';
  }
  if (mechanics.pollination) return 'pollination';
  if (mechanics.frozen > 0) return 'frozen_barrier';
  if (mechanics.keyLock > 0) return 'lock_sequencing';
  if (opening.frontRowConnectedOpportunities.total > 0 && opening.counts.partial_commitment + opening.counts.strategic_dig + opening.counts.deep_strategic_dig > 0) {
    return 'connected_sacrifice';
  }
  if ((strategicSummary.avgMultiWaitingResumes ?? 0) >= 1.5 || (strategicSummary.avgBreakthroughs ?? 0) >= 6) {
    return 'chain_reaction';
  }
  if (opening.counts.strategic_dig + opening.counts.deep_strategic_dig >= 1 && opening.immediatelyProductiveDecisions <= 1) {
    return 'buried_opportunity';
  }
  if ((strategicSummary.avgPctStepsAt4Slots ?? 0) >= 22 || (strategicSummary.avgNearCapacityEscapes ?? 0) >= 2) {
    return 'slot_management';
  }
  if (opening.counts.immediate_clear === 0 && opening.counts.partial_commitment >= 1) {
    return 'opening_commitment';
  }
  return 'color_dependency';
}

export function computeDiagnosticFlags({
  currentTier,
  currentDifficultyTag,
  intendedTarget,
  opening,
  bots,
  solverStatus,
}) {
  const flags = [];
  const isFinaleUnderTuned =
    intendedTarget.canonical === 'county_finale' &&
    currentTier !== 'Super Hard' &&
    currentTier !== 'Hard';
  if (currentDifficultyTag !== intendedTarget.canonical || isFinaleUnderTuned) {
    flags.push('tier_mismatch');
  }
  if (
    opening.distinctOpeningDecisions > 0 &&
    opening.immediatelyCompletableOpeningBaskets >= opening.distinctOpeningDecisions &&
    intendedTarget.canonical !== 'easy'
  ) {
    flags.push('dead_easy_opening');
  }
  if (
    opening.immediatelyProductiveDecisions === 0 &&
    opening.counts.strategic_dig === 0 &&
    opening.counts.deep_strategic_dig === 0 &&
    opening.counts.uninformed_gamble > 0
  ) {
    flags.push('uninformed_opening');
  }
  if (
    (intendedTarget.canonical === 'hard' || intendedTarget.canonical === 'county_finale') &&
    opening.frontRowConnectedOpportunities.total === 0
  ) {
    flags.push('missing_hard_connected_opening');
  }
  if (
    (intendedTarget.canonical === 'hard' || intendedTarget.canonical === 'county_finale') &&
    bots.random.winPct !== null &&
    bots.random.winPct >= 30
  ) {
    flags.push('random_too_easy_on_hard');
  }
  if (
    solverStatus === 'solved_booster_free' &&
    bots.strategic.winPct !== null &&
    bots.strategic.winPct < 20 &&
    !bots.strategic.anyTimedOut
  ) {
    flags.push('strategic_fails_solvable');
  }
  if (opening.fastVsRealDiscrepancies.length > 0) {
    flags.push('fast_vs_real_discrepancy');
  }
  if (opening.counts.unresolved > 0) {
    flags.push('unresolved_opening');
  }

  return {
    flags,
    recommendation: flags.length === 0 ? 'ok' : flags[0],
  };
}
