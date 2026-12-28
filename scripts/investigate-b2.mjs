// Stage B2 Pre-Retuning Investigations (Strictly Read-Only):
//   1. warren-9 (Lv 19): Why UG:5 while Strategic depth=2 wins 10/10
//   2. boone-6 (Lv 66) & boone-8 (Lv 68): Compare failing visible-info trace vs verified winning path,
//      identify first consequential decision, visible clues, slot cost, + bounded depth-3 sensitivity check
//   3. warren-3, warren-7, warren-8, boone-4: Fast-plan blind replay vs live real-engine Strategic re-selection
import fs from 'node:fs';
import path from 'node:path';
import { buildSync } from 'esbuild';
import {
  auditLevelOpening,
  chooseStrategicMove,
  createVisiblePlayerView,
  listDistinctLegalMoves,
  measureBoardSnapshot,
  runStrategicTrial,
  VISIBLE_QUEUE_ROWS,
} from './strategic-bot.mjs';

const envDefines = {
  'import.meta.env.DEV': 'false',
  'import.meta.env.MODE': '"production"',
  'import.meta.env.BASE_URL': '"/"',
};

const bundle = buildSync({
  entryPoints: ['src/game.ts'],
  bundle: true,
  format: 'esm',
  write: false,
  loader: { '.json': 'json' },
  define: envDefines,
});
const engine = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

const byKey = new Map(engine.LEVELS.map((l) => [l.key, l]));

function dumpQueueRows(cols, maxRows = 4) {
  return cols.map((col, ci) => ({
    col: ci,
    len: col.length,
    top: col.slice(0, maxRows).map((b, ri) => ({
      r: ri,
      id: b.id,
      c: b.colorId,
      n: b.count,
      link: b.linkId ?? null,
      myst: Boolean(b.isMystery),
      lockKey: b.lockKeyId ?? null,
      cache: Boolean(b.pollenCache),
    })),
  }));
}

function advanceRealUntilIdle(state, maxChunks = 800) {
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

/**
 * Runs Strategic bot choosing directly from the visible REAL gameReducer state after each move.
 */
function runStrategicOnRealEngine(level, seed, opts = {}) {
  const { depth = 2, beamWidth = 4, maxNodesPerMove = 48, maxPicks = 220 } = opts;
  const random = engine.seededRandom(seed);
  let state = engine.createGame(level);
  const picks = [];
  const trace = [];
  let timedOut = false;

  for (let step = 0; step < maxPicks; step += 1) {
    if (engine.isComplete(state)) {
      return { won: true, timedOut: false, picks, trace, simSteps: state.simSteps, finalSlots: state.slots.length };
    }
    if (engine.isJam(state)) {
      return { won: false, timedOut: false, picks, trace, simSteps: state.simSteps, finalSlots: state.slots.length };
    }
    const planSlots = state.slots.map((s) => ({ colorId: s.colorId, remaining: s.remainingCount }));
    const choice = chooseStrategicMove(engine, level, state.board, state.columns, planSlots, random, {
      depth,
      beamWidth,
      maxNodes: maxNodesPerMove,
    });
    if (choice.column < 0) {
      return { won: false, timedOut: false, picks, trace, simSteps: state.simSteps, finalSlots: state.slots.length };
    }
    const beforeSnap = measureBoardSnapshot(engine, level, state.board);
    const nextSel = engine.gameReducer(state, { type: 'SELECT', column: choice.column });
    if (nextSel === state) {
      return { won: false, timedOut: false, picks, trace, simSteps: state.simSteps, finalSlots: state.slots.length, illegalPick: choice.column };
    }
    const adv = advanceRealUntilIdle(nextSel, 800);
    state = adv.state;
    const afterSnap = measureBoardSnapshot(engine, level, state.board);
    picks.push(choice.column);
    trace.push({
      pickIdx: step,
      col: choice.column,
      score: choice.score,
      allRootScores: choice.allRootScores,
      slotsBefore: planSlots.length,
      slotsAfter: state.slots.length,
      cubesRemoved: beforeSnap.solidTiles - afterSnap.solidTiles,
      keysLeft: afterSnap.remainingKeyIds.size,
      flowersLeft: afterSnap.flowers,
    });
    if (adv.timedOut) {
      timedOut = true;
      break;
    }
  }
  return {
    won: !timedOut && engine.isComplete(state),
    timedOut,
    picks,
    trace,
    simSteps: state.simSteps,
    finalSlots: state.slots.length,
  };
}

/**
 * Traces a Strategic run step-by-step on fast settle AND compares against a verified booster-free solver plan.
 */
function traceFailureVsSolver(level, seed, depth = 2, beamWidth = 4, maxNodesPerMove = 48) {
  const init = engine.createGame(level);
  const cols0 = init.columns;
  const solved = engine.solveQueueDetailed(level, cols0, 20000);
  const taper = Boolean(level.campaignLayout);
  const dual = engine.levelHasDualBarns(level);

  const random = engine.seededRandom(seed);
  let board = init.board;
  let cols = engine.normalizeColumns(cols0, taper);
  let slots = [];
  const steps = [];
  let firstLosingMove = null;

  for (let step = 0; step < 120; step += 1) {
    if (board.every((row) => row.every((t) => t.state === 'EMPTY'))) {
      return { won: true, stepsCount: steps.length, firstLosingMove, steps, solverMoves: solved.picks?.length ?? null };
    }
    if (slots.length >= engine.SLOT_COUNT) break;

    const vis = createVisiblePlayerView(engine, level, board, cols, slots);
    const openVis = [];
    for (let r = 0; r < vis.board.length; r += 1) {
      for (let c = 0; c < vis.board[r].length; c += 1) {
        const t = vis.board[r][c];
        if (t.state === 'SOLID' && t.isAccessible && t.colorId > 0 && !openVis.includes(t.colorId)) openVis.push(t.colorId);
      }
    }
    const choice = chooseStrategicMove(engine, level, board, cols, slots, random, {
      depth,
      beamWidth,
      maxNodes: maxNodesPerMove,
    });
    if (choice.column < 0) break;

    const { decisions } = listDistinctLegalMoves(engine, level, board, cols, slots);
    const chosenDec = decisions.find((d) => d.columns.includes(choice.column));
    if (!chosenDec) break;

    // Check if the state BEFORE this move was still solvable vs AFTER this move!
    const checkSolvable = (b, c, sl, budget = 6000) => {
      const failed = new Set();
      let nodes = 0;
      let to = false;
      const dfs = (bb, cc, ss) => {
        if (bb.every((row) => row.every((t) => t.state === 'EMPTY'))) return true;
        if (ss.length >= engine.SLOT_COUNT) return false;
        if (nodes >= budget) { to = true; return false; }
        nodes += 1;
        const k = cc.map((col) => col.map((x) => `${x.id}${x.isLocked ? '!' : ''}`).join('.')).join('/') + '|' + ss.map((s) => `${s.colorId}:${s.remaining}`).sort().join(',');
        if (failed.has(k)) return false;
        const { decisions: ds } = listDistinctLegalMoves(engine, level, bb, cc, ss);
        const open = engine.reachableColors(bb);
        ds.sort((a, b2) => Number(b2.taken.some((x) => open.has(x.colorId))) - Number(a.taken.some((x) => open.has(x.colorId))));
        for (const d of ds) {
          const added = d.taken.map((x) => ({ colorId: x.colorId, remaining: x.count }));
          const nxt = engine.settle(bb, [...ss, ...added], dual);
          if (dfs(nxt.board, d.move.columns, nxt.slots)) return true;
          if (to) return false;
        }
        failed.add(k);
        return false;
      };
      const ok = dfs(b, c, sl);
      return ok ? 'solvable' : to ? 'timeout' : 'dead_end';
    };

    const beforeSnap = measureBoardSnapshot(engine, level, board);
    const added = chosenDec.taken.map((x) => ({ colorId: x.colorId, remaining: x.count }));
    const next = engine.settle(board, [...slots, ...added], dual);
    const afterSnap = measureBoardSnapshot(engine, level, next.board);
    const afterStatus = checkSolvable(next.board, chosenDec.move.columns, next.slots, 6000);

    const stepRecord = {
      step,
      pickedCol: choice.column,
      taken: chosenDec.taken.map((b) => ({ id: b.id, c: b.colorId, n: b.count, link: b.linkId ?? null, myst: Boolean(b.isMystery) })),
      slotsBefore: slots.map((s) => `${s.colorId}:${s.remaining}`),
      slotsAfter: next.slots.map((s) => `${s.colorId}:${s.remaining}`),
      openVisColors: openVis,
      cubesRemoved: beforeSnap.solidTiles - afterSnap.solidTiles,
      keysLeft: afterSnap.remainingKeyIds.size,
      flowersLeft: afterSnap.flowers,
      allRootScores: choice.allRootScores,
      afterStatus,
    };

    if (!firstLosingMove && afterStatus === 'dead_end') {
      // Check which alternative decisions from THIS exact state were still solvable!
      const alternatives = [];
      for (const alt of decisions) {
        const altAdded = alt.taken.map((x) => ({ colorId: x.colorId, remaining: x.count }));
        const altNext = engine.settle(board, [...slots, ...altAdded], dual);
        const altSnap = measureBoardSnapshot(engine, level, altNext.board);
        const altStatus = checkSolvable(altNext.board, alt.move.columns, altNext.slots, 6000);
        alternatives.push({
          cols: alt.columns,
          taken: alt.taken.map((b) => ({ id: b.id, c: b.colorId, n: b.count, link: b.linkId ?? null })),
          slotsAfterCount: altNext.slots.length,
          cubesRemoved: beforeSnap.solidTiles - altSnap.solidTiles,
          keysLeft: altSnap.remainingKeyIds.size,
          flowersLeft: altSnap.flowers,
          status: altStatus,
        });
      }
      firstLosingMove = {
        ...stepRecord,
        visibleTopRowsBefore: dumpQueueRows(vis.columns, 3),
        trueTopRowsBefore: dumpQueueRows(cols, 4),
        alternatives,
      };
    }

    steps.push(stepRecord);
    board = next.board;
    cols = chosenDec.move.columns;
    slots = next.slots;
  }

  return {
    won: board.every((row) => row.every((t) => t.state === 'EMPTY')),
    stepsCount: steps.length,
    finalSlots: slots.length,
    firstLosingMove,
    steps: steps.slice(0, 20),
    solverMoves: solved.picks?.length ?? null,
    solverFirst6Picks: solved.picks?.slice(0, 6) ?? null,
  };
}

// ============================================================================
// 1. Warren-9 Investigation
// ============================================================================
console.log('=== 1. WARREN-9 INVESTIGATION ===');
const w9 = byKey.get('warren-9');
const w9Init = engine.createGame(w9);
const w9Open = auditLevelOpening(engine, w9, { checkViability: true, viabilityNodeBudget: 3000 });
const w9Reachable = [...engine.reachableColors(w9Init.board)];
const w9Trial = runStrategicTrial(engine, w9, w9Init.columns, w9.id * 10007 + 997, { depth: 2, beamWidth: 4, maxNodesPerMove: 48 });
const w9RealStrat = runStrategicOnRealEngine(w9, w9.id * 10007 + 997, { depth: 2, beamWidth: 4, maxNodesPerMove: 48 });
console.log('warren-9 reachable initial colors:', w9Reachable);
console.log('warren-9 top 4 rows:', JSON.stringify(dumpQueueRows(w9Init.columns, 4)));
console.log('warren-9 opening counts:', w9Open.counts);
console.log('warren-9 opening decisions:', JSON.stringify(w9Open.decisions.map((d) => ({
  cols: d.columns,
  cls: d.classification,
  digDepth: d.digDepth,
  viable: d.viableStatus,
  fast: d.visibleFastDelta,
  real: d.realEngineDelta,
})), null, 2));
console.log('warren-9 Strategic fast trial 1 won:', w9Trial.won, 'picks[0..6]:', w9Trial.picks.slice(0, 7));
console.log('warren-9 Strategic REAL engine trial 1 won:', w9RealStrat.won, 'picks[0..6]:', w9RealStrat.picks.slice(0, 7));
console.log('warren-9 REAL engine first 6 trace steps:', JSON.stringify(w9RealStrat.trace.slice(0, 6), null, 2));

// ============================================================================
// 2. Boone-6 & Boone-8 Deep Investigation + Depth-3 Sensitivity
// ============================================================================
const booneInvestigations = {};
for (const key of ['boone-6', 'boone-8']) {
  console.log(`\n=== 2. ${key.toUpperCase()} INVESTIGATION ===`);
  const lvl = byKey.get(key);
  const init = engine.createGame(lvl);
  const open = auditLevelOpening(engine, lvl, { checkViability: true, viabilityNodeBudget: 3000 });
  const reach = [...engine.reachableColors(init.board)];
  console.log(`${key} reachable initial colors:`, reach);
  console.log(`${key} top 4 rows:`, JSON.stringify(dumpQueueRows(init.columns, 4)));
  console.log(`${key} opening counts:`, open.counts);

  const traceD2 = traceFailureVsSolver(lvl, lvl.id * 10007 + 997, 2, 4, 48);
  console.log(`${key} depth=2 fast trace: won=${traceD2.won}, steps=${traceD2.stepsCount}, solverMoves=${traceD2.solverMoves}`);
  console.log(`${key} firstLosingMove (depth=2):`, JSON.stringify(traceD2.firstLosingMove, null, 2));

  // Bounded depth-3 sensitivity check (5 seeds, beam=4, maxNodes=140) vs B1 depth=2 (5 seeds)
  let d2Wins = 0;
  let d3Wins = 0;
  let d3Timeouts = 0;
  let realD2Wins = 0;
  let realD3Wins = 0;
  const d3Traces = [];
  for (let r = 0; r < 5; r += 1) {
    const seed = lvl.id * 10007 + (r + 1) * 997;
    const t2 = runStrategicTrial(engine, lvl, init.columns, seed, { depth: 2, beamWidth: 4, maxNodesPerMove: 48 });
    if (t2.won) d2Wins += 1;
    const t3 = runStrategicTrial(engine, lvl, init.columns, seed, { depth: 3, beamWidth: 4, maxNodesPerMove: 140, deadlineMs: performance.now() + 12000 });
    if (t3.timedOut) d3Timeouts += 1;
    else if (t3.won) d3Wins += 1;
    if (r === 0) {
      d3Traces.push({ won: t3.won, timedOut: t3.timedOut, picks: t3.picks.slice(0, 12), metrics: t3.metrics });
    }
  }
  // Check 1 real-engine trial at depth 2 and depth 3
  const rt2 = runStrategicOnRealEngine(lvl, lvl.id * 10007 + 997, { depth: 2, beamWidth: 4, maxNodesPerMove: 48 });
  if (rt2.won) realD2Wins += 1;
  const rt3 = runStrategicOnRealEngine(lvl, lvl.id * 10007 + 997, { depth: 3, beamWidth: 4, maxNodesPerMove: 140 });
  if (rt3.won) realD3Wins += 1;

  console.log(`${key} sensitivity (5 seeds): depth2=${d2Wins}/5, depth3=${d3Wins}/5 (TO=${d3Timeouts}) | realEngine seed1: d2=${rt2.won}, d3=${rt3.won}`);
  booneInvestigations[key] = {
    reachableInitialColors: reach,
    top4Rows: dumpQueueRows(init.columns, 4),
    openingCounts: open.counts,
    openingDecisions: open.decisions,
    traceD2,
    depthSensitivity: {
      seeds: 5,
      depth2FastWins: d2Wins,
      depth3FastWins: d3Wins,
      depth3Timeouts: d3Timeouts,
      depth2RealSeed1Won: rt2.won,
      depth3RealSeed1Won: rt3.won,
      depth3Seed1Summary: d3Traces[0],
    },
  };
}

// ============================================================================
// 3. Fast-Plan Blind Replay vs Live Real-Engine Strategic on Warren 3, 7, 8 & Boone 4
// ============================================================================
console.log('\n=== 3. FAST-VS-REAL DISCREPANCY INVESTIGATION (WARREN 3, 7, 8 & BOONE 4) ===');
const discrepancyInvestigation = {};
for (const key of ['warren-3', 'warren-7', 'warren-8', 'boone-4']) {
  const lvl = byKey.get(key);
  const init = engine.createGame(lvl);
  const seed = lvl.id * 10007 + 997;
  const fastRun = runStrategicTrial(engine, lvl, init.columns, seed, { depth: 2, beamWidth: 4, maxNodesPerMove: 48 });
  const blindReplay = fastRun.won ? engine.replaySettledPicks(lvl, init.columns, fastRun.picks) : null;
  const liveRealRun = runStrategicOnRealEngine(lvl, seed, { depth: 2, beamWidth: 4, maxNodesPerMove: 48 });

  // Find first step where blind replay of fastRun.picks diverges from fast settle!
  let firstDivergence = null;
  if (fastRun.won && !blindReplay) {
    let realState = engine.createGame(lvl);
    let fastBoard = init.board;
    let fastCols = engine.normalizeColumns(init.columns, Boolean(lvl.campaignLayout));
    let fastSlots = [];
    const dual = engine.levelHasDualBarns(lvl);
    const taper = Boolean(lvl.campaignLayout);
    for (let i = 0; i < fastRun.picks.length; i += 1) {
      const col = fastRun.picks[i];
      // Fast step
      const lockedKeys = engine.remainingKeys(fastBoard);
      const awaitingPollen = Boolean(lvl.campaignLayout?.pollination?.cache) && engine.remainingPollen(fastBoard) > 0;
      const mv = engine.takeTopChoice(fastCols, col, engine.SLOT_COUNT, fastSlots.length, taper, awaitingPollen, lockedKeys);
      if (!mv) break;
      const added = mv.taken.map((x) => ({ colorId: x.colorId, remaining: x.count }));
      const nextFast = engine.settle(fastBoard, [...fastSlots, ...added], dual);

      // Real step
      const nextRealSel = engine.gameReducer(realState, { type: 'SELECT', column: col });
      if (nextRealSel === realState) {
        firstDivergence = {
          pickIdx: i,
          col,
          reason: 'select_rejected_in_real_engine',
          fastSlotsAfter: nextFast.slots.length,
          realSlotsBefore: realState.slots.length,
          realJam: engine.isJam(realState),
        };
        break;
      }
      const adv = advanceRealUntilIdle(nextRealSel, 800);
      const fSnap = measureBoardSnapshot(engine, lvl, nextFast.board);
      const rSnap = measureBoardSnapshot(engine, lvl, adv.state.board);
      if (
        fSnap.solidTiles !== rSnap.solidTiles ||
        nextFast.slots.length !== adv.state.slots.length ||
        engine.isJam(adv.state)
      ) {
        firstDivergence = {
          pickIdx: i,
          col,
          reason: engine.isJam(adv.state) ? 'real_engine_jam' : 'tile_or_slot_divergence',
          fastSolidLeft: fSnap.solidTiles,
          realSolidLeft: rSnap.solidTiles,
          fastSlotsAfter: nextFast.slots.map((s) => `${s.colorId}:${s.remaining}`),
          realSlotsAfter: adv.state.slots.map((s) => `${s.colorId}:${s.remainingCount}`),
          realJam: engine.isJam(adv.state),
        };
        break;
      }
      fastBoard = nextFast.board;
      fastCols = mv.columns;
      fastSlots = nextFast.slots;
      realState = adv.state;
    }
  }

  console.log(
    `${key.padEnd(10)} fastWon=${fastRun.won} (${fastRun.picks.length}p) | blindReplayOk=${Boolean(blindReplay)} | liveRealStratWon=${liveRealRun.won} (${liveRealRun.picks.length}p, TO=${liveRealRun.timedOut}) | firstDiv=${JSON.stringify(firstDivergence)}`,
  );
  discrepancyInvestigation[key] = {
    seed,
    fastWon: fastRun.won,
    fastPicksCount: fastRun.picks.length,
    blindFastReplayOk: Boolean(blindReplay),
    liveRealStrategicWon: liveRealRun.won,
    liveRealStrategicPicksCount: liveRealRun.picks.length,
    liveRealTimedOut: liveRealRun.timedOut,
    firstDivergence,
  };
}

fs.mkdirSync(path.join('reports', 'staged-pilot'), { recursive: true });
const outPath = path.join('reports', 'staged-pilot', 'b2-investigations.json');
fs.writeFileSync(
  outPath,
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      warren9: {
        historicalConfig: {
          seed: w9.difficulty.seed,
          tier: w9.difficulty.tier,
          layerSpan: w9.difficulty.layerSpan,
          scramble: w9.difficulty.scramble,
          scrambleRate: w9.difficulty.scrambleRate,
          traps: w9.difficulty.traps,
          minBlock: w9.difficulty.minBlock,
          maxBlock: w9.difficulty.maxBlock,
          variant: w9.campaignLayout?.queueVariant ?? 0,
          hitchPairs: w9.difficulty.hitchPairs ?? 0,
          hitchTriples: w9.difficulty.hitchTriples ?? 0,
          columns: w9.difficulty.columns,
        },
        reachableInitialColors: w9Reachable,
        top4Rows: dumpQueueRows(w9Init.columns, 4),
        openingCounts: w9Open.counts,
        openingDecisions: w9Open.decisions,
        fastTrial1Won: w9Trial.won,
        fastTrial1First8Picks: w9Trial.picks.slice(0, 8),
        realEngineTrial1Won: w9RealStrat.won,
        realEngineFirst6Trace: w9RealStrat.trace.slice(0, 6),
      },
      boone6: booneInvestigations['boone-6'],
      boone8: booneInvestigations['boone-8'],
      fastVsRealDiscrepancies: discrepancyInvestigation,
    },
    null,
    2,
  ),
);
console.log(`\nWrote investigation artifact -> ${outPath}`);
