// Stage B2 Real-Engine Strategic Runner & Review Diagnostics (versioned identically to strategic-bot.mjs)
// Collects:
//   1. Live Real-Engine Strategic re-selection (choosing from visible gameReducer state after every move)
//      compared against blind replay of the fast-settle Strategic plan.
//   2. Opening Decision Impact (first 3 selections: contrasting legal moves from the exact same state).
//   3. Earned Breakthroughs (>=2 waiting baskets reactivated, excluding Final Harvest cleanup, with
//      same-state alternative tap sampling to separate earned releases from routine ones).
//   4. Genuine Near-Jam Recovery (idle >=4 occupied slots with waiting baskets, recording exact denominator
//      and how often a visible decision frees holding space).
import {
  chooseStrategicMove,
  computeStepDelta,
  createVisiblePlayerView,
  listDistinctLegalMoves,
  measureBoardSnapshot,
  STRATEGIC_BOT_VERSION,
} from './strategic-bot.mjs';

export const B2_DIAGNOSTICS_VERSION = `${STRATEGIC_BOT_VERSION}-diag2`;

export function advanceRealUntilIdle(engine, state, maxChunks = 800) {
  let chunks = 0;
  let s = state;
  while (
    chunks < maxChunks &&
    !engine.isComplete(s) &&
    !engine.isJam(s) &&
    (s.collectors.length > 0 || s.slots.some((sl) => sl.status === 'SPAWNING'))
  ) {
    s = engine.gameReducer(s, { type: 'STEP', steps: 25 });
    chunks += 1;
  }
  const timedOut =
    chunks >= maxChunks &&
    !engine.isComplete(s) &&
    !engine.isJam(s) &&
    (s.collectors.length > 0 || s.slots.some((sl) => sl.status === 'SPAWNING'));
  return { state: s, timedOut, chunks };
}

function toPlanSlots(gameSlots) {
  return gameSlots.map((s) => ({ colorId: s.colorId, remaining: s.remainingCount }));
}

function fastEvalSingleMove(engine, level, board, columns, planSlots, decision) {
  const dual = engine.levelHasDualBarns(level);
  const beforeSnap = measureBoardSnapshot(engine, level, board);
  const prevTagged = planSlots.map((s, idx) => ({ ...s, _tag: `p-${idx}`, _init: s.remaining }));
  const added = decision.taken.map((b, idx) => ({
    colorId: b.colorId,
    remaining: b.colorId > 0 ? b.count : Math.max(1, b.count),
    _tag: `n-${idx}`,
    _init: b.count,
  }));
  const settled = engine.settle(board, [...prevTagged, ...added], dual);
  const afterByTag = new Map();
  for (const s of settled.slots) {
    if (s._tag) afterByTag.set(s._tag, s.remaining);
  }
  let waitingResumed = 0;
  for (const ps of prevTagged) {
    const rem = afterByTag.get(ps._tag);
    if (rem === undefined || rem < ps._init) waitingResumed += 1;
  }
  const cleanSlots = settled.slots.map((s) => ({ colorId: s.colorId, remaining: s.remaining }));
  const afterSnap = measureBoardSnapshot(engine, level, settled.board);
  const delta = computeStepDelta(beforeSnap, afterSnap, decision.taken.length, planSlots.length, cleanSlots.length);
  return {
    board: settled.board,
    columns: decision.move.columns,
    slots: cleanSlots,
    delta,
    waitingResumed,
  };
}

function countVisibleNextProductiveMoves(engine, level, board, columns, planSlots) {
  const vis = createVisiblePlayerView(engine, level, board, columns, planSlots);
  const { decisions } = listDistinctLegalMoves(engine, level, vis.board, vis.columns, vis.slots);
  let productive = 0;
  for (const d of decisions) {
    if (d.hasConcealedTaken) continue;
    const r = fastEvalSingleMove(engine, level, vis.board, vis.columns, vis.slots, d);
    if (r.delta.hasProductiveBoardEffect) productive += 1;
  }
  return { totalLegal: decisions.length, productive };
}

/**
 * Runs ONE full trial where Strategic chooses directly from the visible REAL gameReducer state
 * after each move settles, while collecting the 3 Stage B2 review diagnostics cleanly from the trace.
 */
export function runStrategicOnRealEngine(engine, level, seed, opts = {}) {
  const {
    depth = 2,
    beamWidth = 4,
    maxNodesPerMove = 48,
    maxPicks = 220,
    collectDiagnostics = true,
    deadlineMs = Infinity,
  } = opts;
  const random = engine.seededRandom(seed);
  let state = engine.createGame(level);
  const picks = [];
  let hadAnyRandomOrTie = false;
  let timedOut = false;

  // Diagnostic 1: Opening Decision Impact (steps 0..2)
  const openingExamples = [];

  // Diagnostic 2: Earned Breakthroughs (>=2 waiting baskets reactivated, excluding Final Harvest)
  let earnedBreakthroughs = 0;
  let routineBreakthroughs = 0;
  const breakthroughSamples = [];

  // Diagnostic 3: Genuine Near-Jam Recovery (idle >=4 slots with parked waiting baskets)
  let genuineNearJams = 0;
  let nearJamFreedSpace = 0;
  let nearJamStrongEscapes = 0;
  const nearJamSamples = [];

  for (let step = 0; step < maxPicks; step += 1) {
    if (engine.isComplete(state)) {
        return buildRealRunResult({
        won: true,
        timedOut: false,
        picks,
        simSteps: state.simSteps,
        finalSlots: state.slots.length,
        hadAnyRandomOrTie,
        openingExamples,
        earnedBreakthroughs,
        routineBreakthroughs,
        breakthroughSamples,
        genuineNearJams,
        nearJamFreedSpace,
        nearJamStrongEscapes,
        nearJamSamples,
      });
    }
    if (engine.isJam(state)) break;
    if (performance.now() > deadlineMs) {
      timedOut = true;
      break;
    }

    const planSlots = toPlanSlots(state.slots);
    const activeColsRemaining = state.columns.filter((c) => c.length > 0).length;
    const isFinalHarvestPhase = activeColsRemaining === 0 && engine.isFinalHarvestEligible(state);

    // Genuine near-jam check: idle (no in-flight collectors), >=4 occupied slots, parked waiting baskets present
    const isGenuineNearJam =
      !isFinalHarvestPhase &&
      state.collectors.length === 0 &&
      state.slots.length >= 4 &&
      state.slots.some((s) => s.status === 'PARKED');

    const prevSlotsBefore = state.slots.map((s) => ({ id: s.id, colorId: s.colorId, remainingCount: s.remainingCount, status: s.status }));
    const beforeSnap = measureBoardSnapshot(engine, level, state.board);

    const choice = chooseStrategicMove(engine, level, state.board, state.columns, planSlots, random, {
      depth,
      beamWidth,
      maxNodes: maxNodesPerMove,
    });
    if (choice.hadTieOrRandom) hadAnyRandomOrTie = true;
    if (choice.column < 0) break;

    // Collect Diagnostic 1 (Opening Decision Impact on steps 0..2) from the exact same visible state
    if (collectDiagnostics && step < 3 && openingExamples.length < 3) {
      const vis = createVisiblePlayerView(engine, level, state.board, state.columns, planSlots);
      const { decisions: visDecs } = listDistinctLegalMoves(engine, level, vis.board, vis.columns, vis.slots);
      if (visDecs.length >= 2) {
        const chosenVis = visDecs.find((d) => d.columns.includes(choice.column));
        // Pick the highest-contrasting alternative legal move (preferring one that differs in slots/cubes/access)
        const alts = visDecs.filter((d) => d !== chosenVis);
        if (chosenVis && alts.length > 0) {
          const chosenFast = fastEvalSingleMove(engine, level, vis.board, vis.columns, vis.slots, chosenVis);
          const chosenNext = countVisibleNextProductiveMoves(engine, level, chosenFast.board, chosenFast.columns, chosenFast.slots);
          let bestAlt = null;
          let bestAltFast = null;
          let bestAltNext = null;
          let bestContrast = -1;
          for (const alt of alts) {
            const af = fastEvalSingleMove(engine, level, vis.board, vis.columns, vis.slots, alt);
            const an = countVisibleNextProductiveMoves(engine, level, af.board, af.columns, af.slots);
            const contrast =
              Math.abs(chosenFast.slots.length - af.slots.length) * 30 +
              Math.abs(chosenFast.delta.cubesRemoved - af.delta.cubesRemoved) +
              Math.abs(chosenNext.productive - an.productive) * 15;
            if (contrast > bestContrast) {
              bestContrast = contrast;
              bestAlt = alt;
              bestAltFast = af;
              bestAltNext = an;
            }
          }
          if (bestAlt && bestContrast > 0) {
            openingExamples.push({
              step,
              slotsBefore: planSlots.length,
              chosen: {
                col: chosenVis.primaryColumn,
                isConnected: chosenVis.isConnected,
                slotsAfter: chosenFast.slots.length,
                cubesRemoved: chosenFast.delta.cubesRemoved,
                newlyAccessibleColors: chosenFast.delta.newlyAccessibleColors.length,
                nextVisibleProductiveMoves: chosenNext.productive,
              },
              alternative: {
                col: bestAlt.primaryColumn,
                isConnected: bestAlt.isConnected,
                slotsAfter: bestAltFast.slots.length,
                cubesRemoved: bestAltFast.delta.cubesRemoved,
                newlyAccessibleColors: bestAltFast.delta.newlyAccessibleColors.length,
                nextVisibleProductiveMoves: bestAltNext.productive,
              },
            });
          }
        }
      }
    }

    // Apply chosen column in REAL gameReducer
    const nextSel = engine.gameReducer(state, { type: 'SELECT', column: choice.column });
    if (nextSel === state) break;
    const adv = advanceRealUntilIdle(engine, nextSel, 800);
    const nextState = adv.state;
    const afterSnap = measureBoardSnapshot(engine, level, nextState.board);
    picks.push(choice.column);

    if (collectDiagnostics) {
      // Diagnostic 3: Genuine Near-Jam Recovery outcome
      if (isGenuineNearJam) {
        genuineNearJams += 1;
        const freed = nextState.slots.length < state.slots.length || nextState.slots.length <= 3;
        if (freed) {
          nearJamFreedSpace += 1;
        }
        if (nextState.slots.length <= 2) {
          nearJamStrongEscapes += 1;
        }
        if (nearJamSamples.length < 3) {
          nearJamSamples.push({
            step,
            chosenCol: choice.column,
            slotsBefore: state.slots.length,
            slotsAfter: nextState.slots.length,
            freedSpace: freed,
            cubesRemoved: Math.max(0, beforeSnap.solidTiles - afterSnap.solidTiles),
            keysCollected: Math.max(0, beforeSnap.remainingKeyIds.size - afterSnap.remainingKeyIds.size),
            flowersCollected: Math.max(0, beforeSnap.flowers - afterSnap.flowers),
          });
        }
      }

      // Diagnostic 2: Breakthroughs (>=2 previously parked waiting baskets reactivated, excluding Final Harvest)
      if (!isFinalHarvestPhase && prevSlotsBefore.length >= 2) {
        const afterSlotMap = new Map(nextState.slots.map((s) => [s.id, s.remainingCount]));
        let waitingReactivated = 0;
        for (const ps of prevSlotsBefore) {
          if (ps.status !== 'PARKED') continue;
          const afterRem = afterSlotMap.get(ps.id);
          if (afterRem === undefined || afterRem < ps.remainingCount) {
            waitingReactivated += 1;
          }
        }
        if (waitingReactivated >= 2) {
          // Sample alternative legal taps from the exact same pre-move state to classify earned vs routine!
          const { decisions: trueDecs } = listDistinctLegalMoves(engine, level, state.board, state.columns, planSlots);
          const altDecs = trueDecs.filter((d) => !d.columns.includes(choice.column));
          let altAlso2Plus = 0;
          for (const alt of altDecs) {
            const af = fastEvalSingleMove(engine, level, state.board, state.columns, planSlots, alt);
            if (af.waitingResumed >= 2) altAlso2Plus += 1;
          }
          const totalSampledAlts = altDecs.length;
          // Earned release = fewer than 50% of alternative legal taps also reactivate >=2 waiting baskets
          const isEarned = totalSampledAlts > 0 ? altAlso2Plus / totalSampledAlts < 0.5 : true;
          if (isEarned) earnedBreakthroughs += 1;
          else routineBreakthroughs += 1;
          if (breakthroughSamples.length < 3) {
            breakthroughSamples.push({
              step,
              chosenCol: choice.column,
              waitingReactivated,
              cubesRemoved: Math.max(0, beforeSnap.solidTiles - afterSnap.solidTiles),
              alternativesAlsoReactivating2Plus: altAlso2Plus,
              totalAlternativeLegalMoves: totalSampledAlts,
              classification: totalSampledAlts === 0 ? 'forced_single_move' : isEarned ? 'earned_release' : 'routine_ambient',
            });
          }
        }
      }
    }

    state = nextState;
    if (adv.timedOut) {
      timedOut = true;
      break;
    }
  }

  return buildRealRunResult({
    won: !timedOut && engine.isComplete(state),
    timedOut,
    picks,
    simSteps: state.simSteps,
    finalSlots: state.slots.length,
    hadAnyRandomOrTie,
    openingExamples,
    earnedBreakthroughs,
    routineBreakthroughs,
    breakthroughSamples,
    genuineNearJams,
    nearJamFreedSpace,
    nearJamStrongEscapes,
    nearJamSamples,
  });
}

function buildRealRunResult({
  won,
  timedOut,
  picks,
  simSteps,
  finalSlots,
  hadAnyRandomOrTie,
  openingExamples,
  earnedBreakthroughs,
  routineBreakthroughs,
  breakthroughSamples,
  genuineNearJams,
  nearJamFreedSpace,
  nearJamStrongEscapes,
  nearJamSamples,
}) {
  return {
    won,
    timedOut,
    picks,
    pickCount: picks.length,
    simSteps,
    finalSlots,
    hadAnyRandomOrTie,
    diagnostics: {
      openingDecisionImpact: {
        status: openingExamples.length > 0 ? 'measured' : 'insufficient_evidence',
        examplesCount: openingExamples.length,
        examples: openingExamples,
      },
      breakthroughs: {
        total2PlusWaitingReactivations: earnedBreakthroughs + routineBreakthroughs,
        earnedReleases: earnedBreakthroughs,
        routineAmbientReleases: routineBreakthroughs,
        samples: breakthroughSamples,
      },
      nearJamRecovery: {
        status: genuineNearJams > 0 ? 'measured' : 'no_near_jams_observed',
        genuineNearJams,
        freedSpaceCount: nearJamFreedSpace,
        strongEscapeTo2OrLessCount: nearJamStrongEscapes,
        recoveryRatePct:
          genuineNearJams > 0 ? Number(((nearJamFreedSpace / genuineNearJams) * 100).toFixed(1)) : null,
        samples: nearJamSamples ?? [],
      },
    },
  };
}
