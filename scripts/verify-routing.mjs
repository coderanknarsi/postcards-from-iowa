// Permanent Deterministic Raccoon Routing & Cube Collection Regression Suite
// Tests all 24 required routing invariants + historical commit `8894a19` route fixtures
// + production renderer waypoint fidelity (`sampleAuthoritativeRoutePoint`).
// Uses ONLY real production functions from `src/game.ts`, `src/BoardRenderer.tsx`,
// `src/runPersistence.ts`, and `src/replayProof.ts` (zero duplicated routing algorithms).
//
// Usage: npm run routing:verify
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildSync } from 'esbuild';

const envDefines = {
  'import.meta.env.DEV': 'false',
  'import.meta.env.MODE': '"production"',
  'import.meta.env.BASE_URL': '"/"',
  'import.meta.env.VITE_POSTHOG_KEY': '""',
  'import.meta.env.VITE_POSTHOG_HOST': '"https://us.i.posthog.com"',
  'import.meta.env.VITE_SUPABASE_URL': '""',
  'import.meta.env.VITE_SUPABASE_ANON_KEY': '""',
};

async function loadTs(entryPoint) {
  const res = buildSync({
    entryPoints: [entryPoint],
    bundle: true,
    format: 'esm',
    write: false,
    loader: { '.json': 'json' },
    define: envDefines,
  });
  return import(
    `data:text/javascript;base64,${Buffer.from(res.outputFiles[0].text).toString('base64')}`
  );
}

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      map.set(k, String(v));
    },
    removeItem: (k) => {
      map.delete(k);
    },
    clear: () => map.clear(),
  };
}

globalThis.localStorage = createMemoryStorage();

const gameMod = await loadTs('src/game.ts');
const boardMod = await loadTs('src/BoardRenderer.tsx');
const persistMod = await loadTs('src/runPersistence.ts');
const replayMod = await loadTs('src/replayProof.ts');

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${label}`);
}

async function checkAsync(label, fn) {
  await fn();
  passed += 1;
  console.log(`  [PASS] ${label}`);
}

// ---------- Helpers using ONLY production exports ----------

function makeSyntheticLevel(id, key, boardGrid, extra = {}) {
  const colors = new Set();
  for (const row of boardGrid) for (const c of row) if (c > 0) colors.add(c);
  const palette = {};
  const defaults = ['#e53935', '#1e88e5', '#43a047', '#fdd835', '#8e24aa', '#fb8c00'];
  for (const c of colors) palette[c] = defaults[(c - 1) % defaults.length];
  return {
    id,
    key,
    name: `Routing Test ${key}`,
    location: 'Iowa',
    county: 'Test County',
    history: 'Synthetic routing regression fixture.',
    palette,
    board: boardGrid,
    chapter: 0,
    chapterStep: 1,
    postcard: false,
    difficulty: {
      tier: 'Easy',
      scramble: 0,
      scrambleRate: 0,
      traps: 0,
      minBlock: 1,
      maxBlock: 40,
      layerSpan: 1,
      mysteryRate: 0,
      columns: 3,
      seed: 101 + id,
    },
    ...extra,
  };
}

function makeBoardFromNumbers(grid, frozenPoints = []) {
  const frozenSet = new Set(frozenPoints.map((p) => `${p.x},${p.y}`));
  const raw = grid.map((row, r) =>
    row.map((colorId, c) => ({
      colorId,
      state: colorId === 0 ? 'EMPTY' : 'SOLID',
      isAccessible: false,
      ...(frozenSet.has(`${c},${r}`) && colorId !== 0 ? { frostHealth: 2 } : {}),
    })),
  );
  return gameMod.refreshAccessibility(raw, false);
}

function makeStateWithSlots(level, board, slots, columns = [[], [], []]) {
  return {
    levelId: level.id,
    customLevel: level,
    board,
    columns,
    slots,
    collectors: [],
    nextCollectorId: 1,
    undoStack: [],
    slotCapacity: gameMod.SLOT_COUNT,
    elapsedSeconds: 0,
    clockStarted: true,
    simSteps: 0,
    actionLog: [],
    boardVersion: 2,
    timingVersion: 2,
    finalHarvestActive: false,
  };
}

function samePoint(a, b) {
  return Boolean(a && b && a.x === b.x && a.y === b.y);
}

/**
 * Validates all structural perimeter-road and occupied-cube invariants on a live collector
 * using production `inspectCollectorRoute`, `isPerimeterRoadPoint`, and `homePoints`.
 */
function assertValidAuthoritativeRoute(collector, board, size, dual, label) {
  const homes = gameMod.homePoints(size, dual);
  const info = gameMod.inspectCollectorRoute(collector, size);

  assert.ok(collector.path.length >= 2, `${label}: path must have >= 2 points`);
  assert.ok(
    homes.some((h) => samePoint(info.roadEntry, h)),
    `${label}: roadEntry (${info.roadEntry.x},${info.roadEntry.y}) must be a picnic basket homePoint`,
  );
  assert.ok(
    samePoint(info.outboundRoute[info.outboundRoute.length - 1], collector.target),
    `${label}: outboundRoute must terminate at collector.target`,
  );

  // Every consecutive step must be an orthogonal unit step (zero diagonals, zero teleports)
  for (let i = 1; i < collector.path.length; i += 1) {
    const dx = Math.abs(collector.path[i].x - collector.path[i - 1].x);
    const dy = Math.abs(collector.path[i].y - collector.path[i - 1].y);
    assert.equal(
      dx + dy,
      1,
      `${label}: non-unit or diagonal step at index ${i}: (${collector.path[i - 1].x},${collector.path[i - 1].y}) -> (${collector.path[i].x},${collector.path[i].y})`,
    );
  }

  // Contiguous perimeter road prefix followed strictly by interior off-road segment
  let leftRoad = false;
  for (let i = 0; i < info.outboundRoute.length; i += 1) {
    const pt = info.outboundRoute[i];
    const onRoad = gameMod.isPerimeterRoadPoint(pt, size);
    if (!onRoad) {
      leftRoad = true;
      assert.ok(
        pt.x >= 0 && pt.x < size && pt.y >= 0 && pt.y < size,
        `${label}: off-road point (${pt.x},${pt.y}) out of board bounds`,
      );
      if (i < info.outboundRoute.length - 1) {
        assert.equal(
          board[pt.y][pt.x].state,
          'EMPTY',
          `${label}: intermediate path point (${pt.x},${pt.y}) crosses occupied cube (${board[pt.y][pt.x].state})`,
        );
      }
    } else {
      assert.ok(
        !leftRoad,
        `${label}: route re-entered perimeter road at (${pt.x},${pt.y}) after leaving road`,
      );
    }
  }

  // Exact road exit adjacency & return route symmetry
  assert.ok(
    gameMod.isPerimeterRoadPoint(info.roadExit, size),
    `${label}: roadExit (${info.roadExit.x},${info.roadExit.y}) must lie on perimeter road`,
  );
  assert.equal(info.returnRoute.length, info.outboundRoute.length, `${label}: returnRoute length mismatch`);
  for (let i = 0; i < info.outboundRoute.length; i += 1) {
    assert.ok(
      samePoint(info.returnRoute[i], info.outboundRoute[info.outboundRoute.length - 1 - i]),
      `${label}: returnRoute must be exact mirror of outboundRoute`,
    );
  }

  if (collector.phase === 'returning') {
    assert.ok(samePoint(collector.path[0], collector.target), `${label}: returning collector must start at target`);
    assert.ok(
      homes.some((h) => samePoint(collector.path[collector.path.length - 1], h)),
      `${label}: returning collector must terminate at picnic basket`,
    );
  }
}

/**
 * Plays a real campaign level using `solveQueueDetailed` and records every spawned collector,
 * verifying routing invariants at every simulation tick.
 */
function traceRealCampaignLevel(levelId, opts = {}) {
  const { speed = 1, thinkMsPerPick = 0, captureCheckpoints = false } = opts;
  const level = gameMod.LEVELS.find((l) => l.id === levelId);
  assert.ok(level, `Level ${levelId} not found`);
  const init = gameMod.createGame(level);
  const solved = gameMod.solveQueueDetailed(level, init.columns, 15000);
  assert.ok(solved.picks, `Level ${levelId} (${level.key}) must have a booster-free solution`);
  const picks = solved.picks;
  const size = level.board.length;
  const dual = gameMod.levelHasDualBarns(level);

  let state = init;
  let clock = gameMod.createCompetitiveClock(0, 0);
  const seenCollectorIds = new Set();
  const collectorLog = [];
  const returningIds = new Set();
  const finalHarvestCollectorIds = new Set();
  const checkpoints = {};
  let sawFinalHarvest = false;
  let totalInitialTiles = 0;
  for (const row of init.board) for (const t of row) if (t.state !== 'EMPTY') totalInitialTiles += 1;

  const inspectStep = (s) => {
    for (const c of s.collectors) {
      assertValidAuthoritativeRoute(c, s.board, size, dual, `Lv${levelId}#${c.id}(${c.phase})`);
      if (!seenCollectorIds.has(c.id)) {
        seenCollectorIds.add(c.id);
        const info = gameMod.inspectCollectorRoute(c, size);
        collectorLog.push({
          id: c.id,
          colorId: c.colorId,
          target: { ...c.target },
          roadEntry: { ...info.roadEntry },
          roadExit: { ...info.roadExit },
          roadSteps: info.roadSteps,
          offRoadSteps: info.offRoadSteps,
          pathKey: c.path.map((p) => `${p.x},${p.y}`).join('>'),
          // Record whether straight perpendicular rays from target to each perimeter edge were clear at spawn
          clearTop: Array.from({ length: c.target.y }, (_, ry) => s.board[ry][c.target.x].state === 'EMPTY').every(Boolean),
          clearBottom: Array.from({ length: size - 1 - c.target.y }, (_, k) => s.board[c.target.y + 1 + k][c.target.x].state === 'EMPTY').every(Boolean),
          clearLeft: Array.from({ length: c.target.x }, (_, cx) => s.board[c.target.y][cx].state === 'EMPTY').every(Boolean),
          clearRight: Array.from({ length: size - 1 - c.target.x }, (_, k) => s.board[c.target.y][c.target.x + 1 + k].state === 'EMPTY').every(Boolean),
        });
      }
      if (c.phase === 'returning') returningIds.add(c.id);
      if (s.finalHarvestActive || clock.finalHarvestActive) finalHarvestCollectorIds.add(c.id);
    }

    if (captureCheckpoints) {
      let rem = 0;
      for (const row of s.board) for (const t of row) if (t.state !== 'EMPTY') rem += 1;
      const pctCleared = ((totalInitialTiles - rem) / Math.max(1, totalInitialTiles)) * 100;
      if (!checkpoints.pct50 && pctCleared >= 50 && s.collectors.length > 0) {
        checkpoints.pct50 = { state: s, pctCleared, remaining: rem };
      }
      if (!checkpoints.pct90 && pctCleared >= 90 && rem > 0 && s.collectors.length > 0) {
        checkpoints.pct90 = { state: s, pctCleared, remaining: rem };
      }
    }
  };

  let carryIdleMs = 0;
  for (let i = 0; i < picks.length; i += 1) {
    const thinkMs = Math.max(0, thinkMsPerPick - carryIdleMs);
    carryIdleMs = 0;
    if (thinkMs > 0 && clock.started) {
      let rem = thinkMs;
      while (rem > 0) {
        const dt = Math.min(20, rem);
        const adv = gameMod.advanceNormalizedClockAndSimulation(state, clock, dt, {
          speed,
          paused: false,
          isShowdown: false,
        });
        state = adv.state;
        clock = adv.clock;
        inspectStep(state);
        rem -= dt;
      }
    }

    state = gameMod.gameReducer(state, { type: 'SELECT', column: picks[i] });
    if (state.clockStarted && !clock.started) clock = { ...clock, started: true };
    inspectStep(state);

    let guard = 0;
    while (
      gameMod.hasActiveSimulationWork(state) &&
      !gameMod.isComplete(state) &&
      !gameMod.isJam(state) &&
      guard < 25000
    ) {
      const adv = gameMod.advanceNormalizedClockAndSimulation(state, clock, 20, {
        speed,
        paused: false,
        isShowdown: false,
      });
      state = adv.state;
      clock = adv.clock;
      if (clock.finalHarvestActive || state.finalHarvestActive) sawFinalHarvest = true;
      inspectStep(state);
      if (!gameMod.hasActiveSimulationWork(state)) {
        carryIdleMs += adv.decisionMsAdded;
      }
      guard += 1;
    }
  }

  return {
    level,
    init,
    picks,
    finalState: state,
    clock,
    collectorLog,
    returningIds,
    finalHarvestCollectorIds,
    sawFinalHarvest,
    checkpoints,
  };
}

console.log('Raccoon Routing & Cube Collection Regression Suite\n');

// ============================================================================
// 1. Closest eligible matching cube selection
// ============================================================================
check('1. Closest eligible matching cube selection (never bypasses closer accessible cube)', () => {
  // 7x7 board, homePoint = (3, 7)
  // Row 6 (bottom edge): color 1 at x=3 (dist=1), x=0 (dist=4), and row 0 top at x=3 (far around perimeter)
  const grid = Array.from({ length: 7 }, () => Array(7).fill(0));
  grid[6][3] = 1; // closest: road=0, off=1 -> dist 1
  grid[6][0] = 1; // farther left: road=3, off=1 -> dist 4
  grid[0][3] = 1; // top edge: road=12, off=1 -> dist 13
  const level = makeSyntheticLevel(9901, 'test-closest', grid);
  const board = makeBoardFromNumbers(grid);
  const state = makeStateWithSlots(level, board, [
    { id: 'slot-1', colorId: 1, count: 3, remainingCount: 3, isMystery: false, status: 'SPAWNING' },
  ]);

  // Step 1: must pick (3,6)
  const s1 = gameMod.gameReducer(state, { type: 'STEP', steps: 1 });
  assert.equal(s1.collectors.length, 1);
  assert.deepEqual(s1.collectors[0].target, { x: 3, y: 6 });

  // Advance until 2nd spawns: must pick (0,6) before top-edge (3,0)
  let cur = s1;
  let secondTarget = null;
  for (let i = 0; i < 60 && !secondTarget; i += 1) {
    cur = gameMod.gameReducer(cur, { type: 'STEP', steps: 1 });
    if (cur.collectors.length >= 2) secondTarget = cur.collectors[1].target;
  }
  assert.deepEqual(secondTarget, { x: 0, y: 6 });
});

// ============================================================================
// 2. Original left-to-right collection ordering
// ============================================================================
check('2. Original left-to-right collection ordering on equidistant matching cubes', () => {
  // 7x7 board, homePoint = (3, 7). Place matching cubes symmetrically at x=1 and x=5 on bottom row (y=6).
  // Both have roadDist = 2, offRoadDist = 1, total dist = 3. Left (x=1) must be picked first.
  const grid = Array.from({ length: 7 }, () => Array(7).fill(0));
  grid[6][1] = 1;
  grid[6][5] = 1;
  const level = makeSyntheticLevel(9902, 'test-ltr', grid);
  const board = makeBoardFromNumbers(grid);
  const state = makeStateWithSlots(level, board, [
    { id: 'slot-1', colorId: 1, count: 2, remainingCount: 2, isMystery: false, status: 'SPAWNING' },
  ]);
  const s1 = gameMod.gameReducer(state, { type: 'STEP', steps: 1 });
  assert.deepEqual(s1.collectors[0].target, { x: 1, y: 6 });
});

// ============================================================================
// 3. Deterministic equal-distance tie-breaking (including top-center viaLeft <= viaRight)
// ============================================================================
check('3. Deterministic equal-distance tie-breaking & equidistant top-road left preference', () => {
  // Odd size 7 -> homePoint (3, 7) is exact horizontal center; top-center (3, 0) has viaLeft === viaRight === 12.
  const grid = Array.from({ length: 7 }, () => Array(7).fill(2));
  grid[0][3] = 1;
  const board = makeBoardFromNumbers(grid);
  const reach1 = gameMod.computeReach(board, false);
  const reach2 = gameMod.computeReach(board, false);
  const p1 = gameMod.pathTo(reach1, { x: 3, y: 0 });
  const p2 = gameMod.pathTo(reach2, { x: 3, y: 0 });
  assert.ok(p1 && p2);
  assert.deepEqual(p1, p2, 'pathTo must be 100% deterministic');
  // Must go via left vertical road (x = -1), matching historical commit 8894a19 `viaLeft <= viaRight`
  assert.ok(
    p1.some((pt) => pt.x === -1 && pt.y === 0),
    'Equidistant top-center target must prefer left perimeter road (matching 8894a19)',
  );
  assert.ok(
    !p1.some((pt) => pt.x === 7),
    'Equidistant top-center target must not bounce to right road',
  );
});

// ============================================================================
// 4, 5, 6, 7. Bottom-edge, Left-edge, Right-edge, and Top-edge (empty-center!) collection
// ============================================================================
check('4. Bottom-edge collection uses bottom perimeter road -> 1-step perpendicular entry', () => {
  const grid = Array.from({ length: 9 }, () => Array(9).fill(1));
  const board = makeBoardFromNumbers(grid);
  const reach = gameMod.computeReach(board, false);
  const target = { x: 2, y: 8 };
  const route = gameMod.pathTo(reach, target);
  assert.ok(route);
  const info = gameMod.inspectCollectorRoute({ path: route, phase: 'outbound', target }, 9);
  assert.deepEqual(info.roadEntry, { x: 4, y: 9 });
  assert.deepEqual(info.roadExit, { x: 2, y: 9 });
  assert.equal(info.offRoadSteps, 1);
  assert.ok(info.roadSegment.every((p) => p.y === 9));
});

check('5. Left-edge collection rides bottom -> left vertical perimeter road -> 1-step right', () => {
  const grid = Array.from({ length: 9 }, () => Array(9).fill(1));
  const board = makeBoardFromNumbers(grid);
  const reach = gameMod.computeReach(board, false);
  const target = { x: 0, y: 3 };
  const route = gameMod.pathTo(reach, target);
  assert.ok(route);
  const info = gameMod.inspectCollectorRoute({ path: route, phase: 'outbound', target }, 9);
  assert.deepEqual(info.roadEntry, { x: 4, y: 9 });
  assert.deepEqual(info.roadExit, { x: -1, y: 3 });
  assert.equal(info.offRoadSteps, 1);
  assert.ok(info.roadSegment.some((p) => p.x === -1 && p.y === 9), 'must turn at bottom-left road corner');
});

check('6. Right-edge collection rides bottom -> right vertical perimeter road -> 1-step left', () => {
  const grid = Array.from({ length: 9 }, () => Array(9).fill(1));
  const board = makeBoardFromNumbers(grid);
  const reach = gameMod.computeReach(board, false);
  const target = { x: 8, y: 3 };
  const route = gameMod.pathTo(reach, target);
  assert.ok(route);
  const info = gameMod.inspectCollectorRoute({ path: route, phase: 'outbound', target }, 9);
  assert.deepEqual(info.roadEntry, { x: 4, y: 9 });
  assert.deepEqual(info.roadExit, { x: 9, y: 3 });
  assert.equal(info.offRoadSteps, 1);
  assert.ok(info.roadSegment.some((p) => p.x === 9 && p.y === 9), 'must turn at bottom-right road corner');
});

check('7. Top-edge collection uses upper perimeter road even when entire board center is EMPTY', () => {
  // 11x11 board where ONLY a single top-edge cube at (5, 0) remains; entire interior y=1..10 is EMPTY!
  const grid = Array.from({ length: 11 }, () => Array(11).fill(0));
  grid[0][5] = 1;
  const board = makeBoardFromNumbers(grid);
  const reach = gameMod.computeReach(board, false);
  const target = { x: 5, y: 0 };
  const route = gameMod.pathTo(reach, target);
  assert.ok(route);
  const info = gameMod.inspectCollectorRoute({ path: route, phase: 'outbound', target }, 11);
  assert.deepEqual(info.roadExit, { x: 5, y: -1 }, 'MUST exit from top perimeter road (y = -1), NEVER bottom center');
  assert.equal(info.offRoadSteps, 1, 'Off-road segment must be 1 step straight down from top road');
  assert.ok(
    info.roadSegment.every((p) => gameMod.isPerimeterRoadPoint(p, 11)),
    'Entire approach before exit must stay on perimeter road',
  );
  // Also test top-half interior cube (5, 2) with empty center below: must exit top road (offRoad=3), NOT bottom (offRoad=9)
  grid[2][5] = 2;
  const board2 = makeBoardFromNumbers(grid);
  const reach2 = gameMod.computeReach(board2, false);
  const route2 = gameMod.pathTo(reach2, { x: 5, y: 2 });
  const info2 = gameMod.inspectCollectorRoute({ path: route2, phase: 'outbound', target: { x: 5, y: 2 } }, 11);
  // (5,0) blocks straight down column 5 from top road, so shortest valid perimeter detour still enters from top road (4,-1)->(4,0)->(4,1)->(4,2)->(5,2) OR left road (off=6) — top detour offRoad=4 < left=6 < bottom=9!
  assert.equal(info2.roadExit.y, -1, 'Upper-interior cube must still exit from top road around blocker, never bottom road');
  assert.ok(info2.offRoadSteps <= 5, `Expected short off-road entry (<=5), got ${info2.offRoadSteps}`);
});

// ============================================================================
// 8. Interior exposed cube collection (straight unobstructed + obstructed concave pocket)
// ============================================================================
check('8. Interior exposed cube collection (straight perpendicular + valid obstructed concave detour)', () => {
  // 8a: Unobstructed interior cube at (2, 4) on 11x11 empty board -> closest road is left (-1, 4), offRoadSteps = 3
  const gridA = Array.from({ length: 11 }, () => Array(11).fill(0));
  gridA[4][2] = 1;
  const boardA = makeBoardFromNumbers(gridA);
  const routeA = gameMod.pathTo(gameMod.computeReach(boardA, false), { x: 2, y: 4 });
  assert.ok(routeA);
  const infoA = gameMod.inspectCollectorRoute({ path: routeA, phase: 'outbound', target: { x: 2, y: 4 } }, 11);
  assert.deepEqual(infoA.roadExit, { x: -1, y: 4 });
  assert.equal(infoA.offRoadSteps, 3);
  assert.ok(infoA.offRoadSegment.every((p) => p.y === 4), 'Unobstructed interior approach must be straight horizontal');

  // 8b: Concave L-shaped pocket: target (3, 3) blocked on N, W, E, S straight rays from perimeter,
  // open only through an L-corridor (3,4) -> (4,4) -> (5,4) -> (6,4) to right road (7,4).
  const gridB = Array.from({ length: 7 }, () => Array(7).fill(2));
  gridB[3][3] = 1; // target inside concave pocket
  gridB[4][3] = 0;
  gridB[4][4] = 0;
  gridB[4][5] = 0;
  gridB[4][6] = 0;
  const boardB = makeBoardFromNumbers(gridB);
  assert.equal(boardB[3][3].isAccessible, true, 'Concave pocket tile must remain accessible via EMPTY corridor');
  const routeB = gameMod.pathTo(gameMod.computeReach(boardB, false), { x: 3, y: 3 });
  assert.ok(routeB);
  assertValidAuthoritativeRoute({ path: routeB, phase: 'outbound', target: { x: 3, y: 3 } }, boardB, 7, false, 'concave-8b');
  const infoB = gameMod.inspectCollectorRoute({ path: routeB, phase: 'outbound', target: { x: 3, y: 3 } }, 7);
  assert.deepEqual(infoB.roadExit, { x: 7, y: 4 }, 'Concave pocket must enter from right road corridor opening (7,4)');
});

// ============================================================================
// 9, 10, 11. Perimeter road entry/exit, exact return to road, and return to picnic basket
// ============================================================================
check('9-11. Full collector lifecycle: road entry -> road exit -> pickup -> exact return to road -> basket deposit', () => {
  const grid = Array.from({ length: 7 }, () => Array(7).fill(0));
  grid[2][0] = 1; // Left edge target (0, 2)
  const level = makeSyntheticLevel(9909, 'test-lifecycle', grid);
  const board = makeBoardFromNumbers(grid);
  let state = makeStateWithSlots(level, board, [
    { id: 'slot-1', colorId: 1, count: 1, remainingCount: 1, isMystery: false, status: 'SPAWNING' },
  ]);

  // Spawn raccoon
  state = gameMod.gameReducer(state, { type: 'STEP', steps: 1 });
  assert.equal(state.collectors.length, 1);
  const outbound = state.collectors[0];
  const outInfo = gameMod.inspectCollectorRoute(outbound, 7);
  assert.deepEqual(outInfo.roadEntry, { x: 3, y: 7 });
  assert.deepEqual(outInfo.roadExit, { x: -1, y: 2 });
  assert.equal(outbound.phase, 'outbound');

  // Step until pickup flips phase to 'returning'
  let flipped = null;
  for (let i = 0; i < 600 && !flipped; i += 1) {
    state = gameMod.gameReducer(state, { type: 'STEP', steps: 1 });
    if (state.collectors[0]?.phase === 'returning') flipped = state.collectors[0];
  }
  assert.ok(flipped, 'Collector must transition from outbound to returning upon cube pickup');
  assert.equal(state.board[2][0].state, 'EMPTY', 'Target cube must clear to EMPTY on pickup');
  // Exact reverse path back to the exact same roadExit (-1, 2) and basket (3, 7)
  assert.deepEqual(flipped.path, [...outbound.path].reverse(), 'Return route must be exact mirror of outbound route');
  assert.deepEqual(flipped.path[1], outInfo.roadExit, 'First return step must re-enter perimeter road at exact roadExit');
  assert.deepEqual(flipped.path[flipped.path.length - 1], outInfo.roadEntry, 'Final return step must arrive at picnic basket');

  // Step until basket deposit completes
  let guard = 0;
  while (state.collectors.length > 0 && guard < 600) {
    state = gameMod.gameReducer(state, { type: 'STEP', steps: 1 });
    guard += 1;
  }
  assert.equal(state.collectors.length, 0, 'Collector must complete after returning to picnic basket');
  assert.equal(state.slots.length, 0, 'Holding slot must retire once cube is deposited at basket');
  assert.equal(gameMod.isComplete(state), true);
});

// ============================================================================
// 12, 13, 14. No occupied crossings, no duplicate normal reservations, simultaneous colors
// ============================================================================
check('13. No duplicate normal-cube reservations across simultaneous same-color holding slots', () => {
  const grid = Array.from({ length: 7 }, () => Array(7).fill(2));
  grid[6][2] = 1;
  grid[6][4] = 1;
  const level = makeSyntheticLevel(9913, 'test-no-dup-res', grid);
  const board = makeBoardFromNumbers(grid);
  let state = makeStateWithSlots(level, board, [
    { id: 'slot-a', colorId: 1, count: 2, remainingCount: 2, isMystery: false, status: 'SPAWNING' },
    { id: 'slot-b', colorId: 1, count: 2, remainingCount: 2, isMystery: false, status: 'SPAWNING' },
  ]);

  state = gameMod.gameReducer(state, { type: 'STEP', steps: 1 });
  assert.equal(state.collectors.length, 2, 'Two slots should claim the two distinct accessible matching cubes');
  assert.notDeepEqual(
    state.collectors[0].target,
    state.collectors[1].target,
    'Two raccoons must NEVER reserve the same normal cube',
  );
  assert.equal(state.board[6][2].state, 'RESERVED');
  assert.equal(state.board[6][4].state, 'RESERVED');

  // Next spawn tick must NOT spawn a third raccoon for those already-reserved cubes
  let nextSpawnTick = state;
  for (let i = 0; i < 30; i += 1) {
    nextSpawnTick = gameMod.gameReducer(nextSpawnTick, { type: 'STEP', steps: 1 });
  }
  assert.equal(nextSpawnTick.collectors.length, 2, 'No duplicate collectors allowed while only 2 matching cubes exist');
});

check('14. Multiple simultaneous raccoon colors route independently without cross-color interference', () => {
  const grid = Array.from({ length: 9 }, () => Array(9).fill(4));
  grid[8][2] = 1;
  grid[8][6] = 2;
  grid[4][0] = 3;
  grid[4][8] = 1;
  grid[0][4] = 2;
  const level = makeSyntheticLevel(9914, 'test-multicolor', grid);
  const board = makeBoardFromNumbers(grid);
  let state = makeStateWithSlots(level, board, [
    { id: 'slot-1', colorId: 1, count: 2, remainingCount: 2, isMystery: false, status: 'SPAWNING' },
    { id: 'slot-2', colorId: 2, count: 2, remainingCount: 2, isMystery: false, status: 'SPAWNING' },
    { id: 'slot-3', colorId: 3, count: 1, remainingCount: 1, isMystery: false, status: 'SPAWNING' },
  ]);

  state = gameMod.gameReducer(state, { type: 'STEP', steps: 1 });
  assert.equal(state.collectors.length, 3);
  for (const c of state.collectors) {
    assert.equal(board[c.target.y][c.target.x].colorId, c.colorId, 'Raccoon color must match target cube color');
    assertValidAuthoritativeRoute(c, state.board, 9, false, `multicolor#${c.id}`);
  }
});

// ============================================================================
// 12, 15, 16, 17, 23, 24. Real Level 75 (Queen II) full run: 0%, 50%, 90%+ empty-center,
// Final Harvest, Victory & ReplayProof
// ============================================================================
let lv75Trace1x = null;
let lv1Trace1x = null;

check('12, 15, 16, 17. Level 75 (Queen II, 34x34) full 1,156-tile trace: populated, ~50%, >=90% empty-center, zero occupied crossings', () => {
  lv75Trace1x = traceRealCampaignLevel(75, { speed: 1, thinkMsPerPick: 100, captureCheckpoints: true });
  assert.equal(lv75Trace1x.collectorLog.length, 1156, 'All 1,156 tiles on Level 75 must be collected');
  assert.equal(gameMod.isComplete(lv75Trace1x.finalState), true, 'Level 75 must complete cleanly');
  assert.ok(lv75Trace1x.checkpoints.pct50, 'Must observe partially cleared (~50%) checkpoint with active collectors');
  assert.ok(lv75Trace1x.checkpoints.pct90, 'Must observe nearly empty (>=90%) checkpoint with active collectors');

  // Verify initial populated board only accesses perimeter tiles (offRoadSteps === 1)
  const initialBoard = lv75Trace1x.init.board;
  const size = initialBoard.length;
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const isEdge = r === 0 || r === size - 1 || c === 0 || c === size - 1;
      assert.equal(
        initialBoard[r][c].isAccessible,
        isEdge,
        `Fully populated Level 75 tile (${c},${r}) accessibility mismatch`,
      );
    }
  }

  // Verify final 80 collectors (nearly empty board with cleared center!) NEVER cut across the board:
  // Whenever any straight perpendicular ray to a perimeter road edge is unobstructed, `offRoadSteps`
  // MUST equal or beat the shortest unobstructed edge distance (never crossing empty space from a farther edge).
  const lateCollectors = lv75Trace1x.collectorLog.slice(-80);
  let verifiedUnobstructedTopHalf = 0;
  for (const entry of lateCollectors) {
    const clearDists = [];
    if (entry.clearTop) clearDists.push(entry.target.y + 1);
    if (entry.clearBottom) clearDists.push(size - entry.target.y);
    if (entry.clearLeft) clearDists.push(entry.target.x + 1);
    if (entry.clearRight) clearDists.push(size - entry.target.x);
    if (clearDists.length > 0) {
      const bestStraight = Math.min(...clearDists);
      assert.ok(
        entry.offRoadSteps <= bestStraight,
        `Late-game Level 75 collector #${entry.id} targeting (${entry.target.x},${entry.target.y}) exceeded shortest unobstructed perimeter distance (offRoadSteps=${entry.offRoadSteps}, bestStraight=${bestStraight}, exit=(${entry.roadExit.x},${entry.roadExit.y}))`,
      );
      if (entry.target.y < size / 2 && entry.clearTop && entry.clearBottom) {
        // Upper-half cube with empty space both above AND below MUST exit upper/side road, NEVER bottom road!
        assert.notEqual(
          entry.roadExit.y,
          size,
          `Upper-half target (${entry.target.x},${entry.target.y}) illegally cut across empty bottom center`,
        );
        verifiedUnobstructedTopHalf += 1;
      }
    }
  }
  assert.ok(
    verifiedUnobstructedTopHalf > 0,
    'Expected late-game upper-half targets with empty space below to confirm zero center-cutting',
  );
});

// ============================================================================
// 18. Frozen Tile collection accounting (synthetic + real Level 63 boone-3)
// ============================================================================
check('18. Frozen Tile 2-unit accounting (synthetic + Campaign Level 63 boone-3)', () => {
  // 18a: Synthetic intact frozen tile (frostHealth === 2) must consume 1 unit to crack to 1, then 2nd unit to collect to EMPTY
  const grid = Array.from({ length: 7 }, () => Array(7).fill(0));
  grid[6][3] = 1;
  const level = makeSyntheticLevel(9918, 'test-frozen', grid);
  const board = makeBoardFromNumbers(grid, [{ x: 3, y: 6 }]);
  assert.equal(board[6][3].frostHealth, 2);
  let state = makeStateWithSlots(level, board, [
    { id: 'slot-f1', colorId: 1, count: 2, remainingCount: 2, isMystery: false, status: 'SPAWNING' },
    { id: 'slot-f2', colorId: 1, count: 1, remainingCount: 1, isMystery: false, status: 'SPAWNING' },
  ]);

  // First tick: only ONE raccoon may reserve the intact frozen tile at a time (no premature double-crack!)
  state = gameMod.gameReducer(state, { type: 'STEP', steps: 1 });
  assert.equal(state.collectors.length, 1, 'Intact frozen tile must not be simultaneously double-reserved');
  assert.equal(state.board[6][3].state, 'RESERVED');
  assertValidAuthoritativeRoute(state.collectors[0], state.board, 7, false, 'frozen-hit1');

  // Step until first raccoon hits the tile: frostHealth drops 2 -> 1 and state returns to SOLID (not EMPTY!)
  let sawCracked = false;
  for (let i = 0; i < 400 && !sawCracked; i += 1) {
    state = gameMod.gameReducer(state, { type: 'STEP', steps: 1 });
    if (state.board[6][3].frostHealth === 1 && state.board[6][3].state !== 'EMPTY') {
      sawCracked = true;
    }
  }
  assert.ok(sawCracked, 'First raccoon hit must crack frostHealth 2 -> 1 without prematurely clearing tile');

  // Step until second raccoon collects the cracked tile cleanly to EMPTY
  let guard = 0;
  while (state.board[6][3].state !== 'EMPTY' && guard < 400) {
    state = gameMod.gameReducer(state, { type: 'STEP', steps: 1 });
    guard += 1;
  }
  assert.equal(state.board[6][3].state, 'EMPTY', 'Second raccoon hit must collect cracked frozen tile cleanly');

  // 18b: Full campaign Level 63 (boone-3, Frozen Tiles) routing verification
  const lv63 = traceRealCampaignLevel(63, { speed: 2 });
  assert.equal(gameMod.isComplete(lv63.finalState), true, 'Level 63 (Frozen Tiles) must complete with valid perimeter routing');
  let frozenTilesInLv63 = 0;
  let totalTilesInLv63 = 0;
  for (const row of lv63.init.board) {
    for (const t of row) {
      if (t.state !== 'EMPTY') {
        totalTilesInLv63 += 1;
        if (t.frostHealth === 2) frozenTilesInLv63 += 1;
      }
    }
  }
  assert.ok(frozenTilesInLv63 > 0, 'Level 63 must contain frozen tiles');
  assert.equal(
    lv63.collectorLog.length,
    totalTilesInLv63 + frozenTilesInLv63,
    'Total dispatched collectors on Level 63 must equal normalTiles + 2 * frozenTiles',
  );
});

// ============================================================================
// 19. Key & Lock interactions (Campaign Level 43 polk-3)
// ============================================================================
check('19. Key & Lock interactions (Campaign Level 43 polk-3)', () => {
  const lv43 = traceRealCampaignLevel(43, { speed: 2 });
  const initialKeys = gameMod.remainingKeys(lv43.init.board).size;
  assert.ok(initialKeys > 0, 'Level 43 must contain Color Keys');
  assert.equal(gameMod.remainingKeys(lv43.finalState.board).size, 0, 'All Color Keys must be collected');
  assert.equal(gameMod.isComplete(lv43.finalState), true, 'Level 43 (Key & Lock) must complete with valid routing');
});

// ============================================================================
// 20. Mystery Basket interactions (Campaign Level 23 marion-3)
// ============================================================================
check('20. Mystery Basket interactions (Campaign Level 23 marion-3)', () => {
  const lv23 = traceRealCampaignLevel(23, { speed: 2 });
  const initialMystery = lv23.init.columns.flat().filter((b) => b.isMystery).length;
  assert.ok(initialMystery > 0, 'Level 23 must contain Mystery Baskets');
  assert.equal(gameMod.isComplete(lv23.finalState), true, 'Level 23 (Mystery Baskets) must complete with valid routing');
});

// ============================================================================
// 21. Pause and resume (checkpoint round-trip preserving active collector routes)
// ============================================================================
check('21. Pause and resume preserves exact active collector routes & deterministic completion', () => {
  const level = gameMod.LEVELS.find((l) => l.id === 1);
  let state = gameMod.createGame(level);
  const solved = gameMod.solveQueueDetailed(level, state.columns, 10000);
  assert.ok(solved.picks && solved.picks.length >= 2);
  let clock = gameMod.createCompetitiveClock(0, 0);

  // Dispatch first two crates and advance mid-flight while collectors are actively moving
  state = gameMod.gameReducer(state, { type: 'SELECT', column: solved.picks[0] });
  clock = { ...clock, started: true };
  for (let i = 0; i < 15; i += 1) {
    const adv = gameMod.advanceNormalizedClockAndSimulation(state, clock, 20, {
      speed: 1,
      paused: false,
      isShowdown: false,
    });
    state = adv.state;
    clock = adv.clock;
  }
  assert.ok(state.collectors.length > 0, 'Expected active collectors mid-flight before pause/resume');

  // Pause must freeze collectors and clock completely
  const pausedAdv = gameMod.advanceNormalizedClockAndSimulation(state, clock, 500, {
    speed: 1,
    paused: true,
    isShowdown: false,
  });
  assert.equal(pausedAdv.stepsExecuted, 0);
  assert.equal(pausedAdv.clock.competitiveTimeMs, clock.competitiveTimeMs);
  assert.deepEqual(pausedAdv.state.collectors, state.collectors);

  // Save checkpoint & restore via production `runPersistence.ts`
  persistMod.clearActiveRunCheckpoint();
  const saved = persistMod.saveActiveRunCheckpoint({
    mode: 'campaign',
    levelId: level.id,
    levelKey: level.key,
    boardVersion: state.boardVersion ?? 2,
    timingVersion: state.timingVersion ?? 2,
    status: 'active',
    usedBooster: false,
    usedRescue: false,
    boostersUsedCount: 0,
    normalizedElapsedMs: clock.competitiveTimeMs,
    speed: 1,
    gameStateSnapshot: state,
  });
  assert.ok(saved, 'Checkpoint must save cleanly');
  const loaded = persistMod.loadActiveRunCheckpoint({
    mode: 'campaign',
    levelKey: level.key,
    boardVersion: state.boardVersion ?? 2,
  });
  assert.ok(loaded, 'Checkpoint must reload and validate integrity digest');
  const resumed = loaded.gameStateSnapshot;
  assert.deepEqual(
    resumed.collectors,
    state.collectors,
    'Resumed collectors must preserve exact path, progress, phase, and target',
  );

  // Advance both original and resumed states 60 steps -> must stay 100% identical
  let sOrig = state;
  let sRes = resumed;
  for (let i = 0; i < 60; i += 1) {
    sOrig = gameMod.gameReducer(sOrig, { type: 'STEP', steps: 1 });
    sRes = gameMod.gameReducer(sRes, { type: 'STEP', steps: 1 });
  }
  assert.deepEqual(sRes.collectors, sOrig.collectors, 'Resumed simulation must match uninterrupted routing exactly');
  assert.deepEqual(
    JSON.parse(JSON.stringify(sRes.board)),
    JSON.parse(JSON.stringify(sOrig.board)),
    'Resumed board state must match uninterrupted state exactly',
  );
  persistMod.clearActiveRunCheckpoint();
});

// ============================================================================
// 22. 1x and 2x equivalent logical routing + normalized competitive timing parity
// ============================================================================
check('22. 1x and 2x produce 100% identical logical routes, targets, road exits & normalized time', () => {
  lv1Trace1x = traceRealCampaignLevel(1, { speed: 1, thinkMsPerPick: 120 });
  const lv1Trace2x = traceRealCampaignLevel(1, { speed: 2, thinkMsPerPick: 120 });
  assert.equal(lv1Trace1x.collectorLog.length, lv1Trace2x.collectorLog.length);
  assert.deepEqual(
    lv1Trace1x.collectorLog,
    lv1Trace2x.collectorLog,
    'Level 1 collector targets, road exits, and full paths must be 100% identical at 1x and 2x',
  );
  assert.ok(
    Math.abs(lv1Trace1x.clock.competitiveTimeMs - lv1Trace2x.clock.competitiveTimeMs) <= 25,
    `Level 1 normalized time mismatch: 1x=${lv1Trace1x.clock.competitiveTimeMs}ms vs 2x=${lv1Trace2x.clock.competitiveTimeMs}ms`,
  );

  // Also verify Level 75 (Queen II) 1x vs 2x route parity!
  const lv75Trace2x = traceRealCampaignLevel(75, { speed: 2, thinkMsPerPick: 100 });
  assert.equal(lv75Trace1x.collectorLog.length, lv75Trace2x.collectorLog.length);
  assert.deepEqual(
    lv75Trace1x.collectorLog,
    lv75Trace2x.collectorLog,
    'Level 75 (Queen II) collector targets, road exits, and full paths must be 100% identical at 1x and 2x',
  );
  assert.equal(
    lv75Trace1x.clock.normalizedSimSteps,
    lv75Trace2x.clock.normalizedSimSteps,
    'Level 75 normalizedSimSteps must be strictly identical at 1x and 2x',
  );
  assert.equal(
    Math.round(lv75Trace1x.clock.competitiveTimeMs),
    Math.round(lv75Trace2x.clock.competitiveTimeMs),
    `Level 75 normalized time mismatch: 1x=${lv75Trace1x.clock.competitiveTimeMs}ms vs 2x=${lv75Trace2x.clock.competitiveTimeMs}ms`,
  );
});

// ============================================================================
// 23 & 24. Final Harvest routing + Complete Victory transition & ReplayProof verification
// ============================================================================
await checkAsync('23 & 24. Final Harvest obeys perimeter road + basket returns & completes Victory + ReplayProof', async () => {
  assert.ok(lv1Trace1x.sawFinalHarvest, 'Level 1 settled run must trigger Final Harvest');
  assert.ok(lv75Trace1x.sawFinalHarvest, 'Level 75 settled run must trigger Final Harvest');
  assert.ok(lv1Trace1x.finalHarvestCollectorIds.size > 0, 'Final Harvest must actually dispatch/animate collectors');
  assert.ok(lv75Trace1x.finalHarvestCollectorIds.size > 0, 'Level 75 Final Harvest must animate collectors');

  // Every collector active during Final Harvest must have entered returning phase (never vanished on pickup)
  for (const id of lv1Trace1x.finalHarvestCollectorIds) {
    assert.ok(lv1Trace1x.returningIds.has(id), `Level 1 Final Harvest collector #${id} must return to basket`);
  }
  for (const id of lv75Trace1x.finalHarvestCollectorIds) {
    assert.ok(lv75Trace1x.returningIds.has(id), `Level 75 Final Harvest collector #${id} must return to basket`);
  }

  // Clean completion (zero leftover tiles, slots, or collectors)
  for (const [label, tr] of [
    ['Level 1', lv1Trace1x],
    ['Level 75', lv75Trace1x],
  ]) {
    assert.equal(gameMod.isComplete(tr.finalState), true, `${label} must reach complete Victory`);
    assert.equal(tr.finalState.collectors.length, 0, `${label} must have 0 lingering collectors`);
    assert.equal(tr.finalState.slots.length, 0, `${label} must have 0 lingering slots`);
    const proof = replayMod.buildReplayProof(tr.finalState);
    assert.ok(proof, `${label} must build a valid ReplayProof`);
    const verified = replayMod.verifyReplayProof(tr.level, proof);
    assert.equal(verified.valid, true, `${label} ReplayProof must validate cleanly: ${verified.reason ?? ''}`);
  }
});

// ============================================================================
// 25. Historical commit `8894a19` Reference Route Fixtures Comparison
// ============================================================================
check('25. Historical commit 8894a19 fixture parity on all line-of-sight targets (and documented concave improvement)', () => {
  // Exact straight-perimeter-road path fixtures from original commit `8894a19` on an 11x11 board (home = (5,11)):
  const size = 11;
  const grid = Array.from({ length: size }, () => Array(size).fill(1));
  // Clear an unobstructed straight interior channel from left road to (2, 5)
  grid[5][0] = 0;
  grid[5][1] = 0;
  const board = makeBoardFromNumbers(grid);
  const reach = gameMod.computeReach(board, false);

  const fixtures8894a19 = [
    {
      name: 'bottom-edge (3,10)',
      target: { x: 3, y: 10 },
      expected: [
        { x: 5, y: 11 },
        { x: 4, y: 11 },
        { x: 3, y: 11 },
        { x: 3, y: 10 },
      ],
    },
    {
      name: 'left-edge (0,9)',
      target: { x: 0, y: 9 },
      expected: [
        { x: 5, y: 11 },
        { x: 4, y: 11 },
        { x: 3, y: 11 },
        { x: 2, y: 11 },
        { x: 1, y: 11 },
        { x: 0, y: 11 },
        { x: -1, y: 11 },
        { x: -1, y: 10 },
        { x: -1, y: 9 },
        { x: 0, y: 9 },
      ],
    },
    {
      name: 'right-edge (10,9)',
      target: { x: 10, y: 9 },
      expected: [
        { x: 5, y: 11 },
        { x: 6, y: 11 },
        { x: 7, y: 11 },
        { x: 8, y: 11 },
        { x: 9, y: 11 },
        { x: 10, y: 11 },
        { x: 11, y: 11 },
        { x: 11, y: 10 },
        { x: 11, y: 9 },
        { x: 10, y: 9 },
      ],
    },
    {
      name: 'unobstructed interior (2,5) via left road',
      target: { x: 2, y: 5 },
      expected: [
        { x: 5, y: 11 },
        { x: 4, y: 11 },
        { x: 3, y: 11 },
        { x: 2, y: 11 },
        { x: 1, y: 11 },
        { x: 0, y: 11 },
        { x: -1, y: 11 },
        { x: -1, y: 10 },
        { x: -1, y: 9 },
        { x: -1, y: 8 },
        { x: -1, y: 7 },
        { x: -1, y: 6 },
        { x: -1, y: 5 },
        { x: 0, y: 5 },
        { x: 1, y: 5 },
        { x: 2, y: 5 },
      ],
    },
  ];

  for (const fx of fixtures8894a19) {
    const actual = gameMod.pathTo(reach, fx.target);
    assert.deepEqual(actual, fx.expected, `Fixture mismatch vs 8894a19 for ${fx.name}`);
  }

  // Top-center equidistant tie (5,0): 8894a19 goes viaLeft (x=-1 -> top y=-1 -> (5,-1) -> (5,0))
  const topRoute = gameMod.pathTo(reach, { x: 5, y: 0 });
  assert.ok(topRoute);
  assert.deepEqual(topRoute[topRoute.length - 2], { x: 5, y: -1 });
  assert.ok(topRoute.some((p) => p.x === -1 && p.y === -1), 'Top-center tie must pass top-left corner (-1,-1) like 8894a19');
});

// ============================================================================
// 26. Renderer-Level Waypoint Fidelity (`sampleAuthoritativeRoutePoint` in BoardRenderer.tsx)
// ============================================================================
check('26. Renderer waypoint sampler follows exact perimeter road centerlines, mirrors return & avoids occupied cubes', () => {
  assert.equal(typeof boardMod.sampleAuthoritativeRoutePoint, 'function');
  assert.equal(typeof boardMod.boardPointToCanvas, 'function');
  assert.equal(typeof boardMod.boardMetrics, 'function');

  // Verify deleted split-brain overrides stay deleted in BoardRenderer.tsx
  const brSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'BoardRenderer.tsx'), 'utf8');
  assert.ok(!brSrc.includes('function displayRoute('), 'Split-brain displayRoute() override must stay removed');
  assert.ok(!brSrc.includes('streamGroups'), 'Cross-route streamGroups lag distortion must stay removed');

  // Sample real Level 75 routes across all 4 edges + late-game cleared-center routes
  const size = 34;
  const { cell, left, top } = boardMod.boardMetrics(size);
  const sampleBoards = [
    { label: 'populated', board: lv75Trace1x.init.board },
    { label: '50pct', board: lv75Trace1x.checkpoints.pct50.state.board },
    { label: '90pct', board: lv75Trace1x.checkpoints.pct90.state.board },
  ];

  for (const { label, board } of sampleBoards) {
    const reach = gameMod.computeReach(board, false);
    const accessibleTargets = [];
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        if (board[r][c].state === 'SOLID' && board[r][c].isAccessible) {
          accessibleTargets.push({ x: c, y: r });
        }
      }
    }
    // Sample up to 16 evenly spaced accessible targets around the board
    const stride = Math.max(1, Math.floor(accessibleTargets.length / 16));
    for (let idx = 0; idx < accessibleTargets.length; idx += stride) {
      const target = accessibleTargets[idx];
      const outPath = gameMod.pathTo(reach, target);
      assert.ok(outPath);
      const retPath = [...outPath].reverse();
      const maxS = outPath.length - 1;

      for (let step10 = 0; step10 <= maxS * 10; step10 += 1) {
        const s = step10 / 10;
        const pOut = boardMod.sampleAuthoritativeRoutePoint(outPath, s, size);
        const pRet = boardMod.sampleAuthoritativeRoutePoint(retPath, maxS - s, size);

        // 1. Outbound and return canvas positions must be exact spatial mirrors
        assert.ok(
          Math.hypot(pOut.x - pRet.x, pOut.y - pRet.y) < 0.05,
          `${label} target (${target.x},${target.y}) s=${s}: outbound/return canvas mirror drift`,
        );

        // 2. Straight perimeter-road segments (outside +/-0.36 corner arc) must ride exact road centerline
        const seg = Math.min(Math.floor(s), maxS - 1);
        const nearK = Math.round(s);
        const inCornerArc =
          nearK >= 1 &&
          nearK <= maxS - 1 &&
          Math.abs(s - nearK) < 0.36 &&
          (outPath[nearK].x - outPath[nearK - 1].x !== outPath[nearK + 1].x - outPath[nearK].x ||
            outPath[nearK].y - outPath[nearK - 1].y !== outPath[nearK + 1].y - outPath[nearK].y);

        if (!inCornerArc && gameMod.isPerimeterRoadPoint(outPath[seg], size) && gameMod.isPerimeterRoadPoint(outPath[seg + 1], size)) {
          const onRoadLine =
            Math.abs(pOut.x - 17) < 0.02 ||
            Math.abs(pOut.x - 403) < 0.02 ||
            Math.abs(pOut.y - 17) < 0.02 ||
            Math.abs(pOut.y - 403) < 0.02;
          assert.ok(
            onRoadLine,
            `${label} s=${s}: straight perimeter road sample (${pOut.x.toFixed(2)},${pOut.y.toFixed(2)}) strayed off road centerline`,
          );
        }

        // 3. Displayed canvas position must NEVER penetrate the interior of any occupied (SOLID/RESERVED) cube
        // (excluding the final 1.0 step directly approaching the assigned target cube itself)
        if (s <= maxS - 1.0) {
          const col = Math.floor((pOut.x - left) / cell);
          const row = Math.floor((pOut.y - top) / cell);
          if (col >= 0 && col < size && row >= 0 && row < size) {
            const tile = board[row][col];
            const insetX = (pOut.x - (left + col * cell)) / cell;
            const insetY = (pOut.y - (top + row * cell)) / cell;
            const strictlyInside = insetX > 0.12 && insetX < 0.88 && insetY > 0.12 && insetY < 0.88;
            if (strictlyInside) {
              assert.equal(
                tile.state,
                'EMPTY',
                `${label} target (${target.x},${target.y}) s=${s}: rendered position (${pOut.x.toFixed(1)},${pOut.y.toFixed(1)}) cuts inside occupied cube (${col},${row}) [${tile.state}]`,
              );
            }
          }
        }
      }
    }
  }
});

console.log(`\nAll ${passed} routing regression checks passed!`);
