// Art-First Mosaic Reveal & Sealed Region Redesign — Deterministic Regression Suite (Section 11)
//
// Usage: node scripts/verify-art-reveal.mjs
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
    loader: { '.json': 'json', '.css': 'empty' },
    define: envDefines,
  });
  return import(
    `data:text/javascript;base64,${Buffer.from(res.outputFiles[0].text).toString('base64')}`
  );
}

const revealMod = await loadTs('src/mechanicReveal.ts');
const gameMod = await loadTs('src/game.ts');
const levelsMod = await loadTs('src/levels.ts');

const revealSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'mechanicReveal.ts'), 'utf8');
const brSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'BoardRenderer.tsx'), 'utf8');
const gameAppSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'GameApp.tsx'), 'utf8');

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${label}`);
}

console.log('Art-First Mosaic Reveal & Sealed-Region Regression Suite\n');

// 1. Constants & timeline boundaries
check('1. Timeline constants are locked to 1,200ms hold + 600ms placement = 1,800ms total and 25% Version A seal', () => {
  assert.equal(revealMod.ART_REVEAL_HOLD_MS, 1200);
  assert.equal(revealMod.ART_REVEAL_PLACE_MS, 600);
  assert.equal(revealMod.ART_REVEAL_TOTAL_MS, 1800);
  assert.equal(revealMod.SEALED_REGION_DEFAULT_OPACITY, 0.25);
  assert.equal(revealMod.HIDDEN_PLACEHOLDER_HEX, '#d9c49c');
  assert.equal(revealMod.HIDDEN_STEADY_HEX, '#c29560');
});

// 2. Ordinary levels skip immediately
check('2. Ordinary levels (hasBoardMechanics=false) skip introduction immediately at all timestamps', () => {
  for (const t of [-50, 0, 500, 1200, 1500, 1800, 5000]) {
    const p = revealMod.computeMechanicRevealPhase(t, false, false, false);
    assert.equal(p.stage, 'none');
    assert.equal(p.active, false);
    assert.equal(p.holdProgress, 1);
    assert.equal(p.placeProgress, 1);
  }
});

// 3. Applicable levels hold cleanly from 0..1,199ms, place from 1,200..1,799ms, finish at >= 1,800ms
check('3. Applicable levels suppress overlays before 1,200ms, place during 1,200–1,800ms, and complete by 1,800ms', () => {
  // Hold phase
  const p0 = revealMod.computeMechanicRevealPhase(0, true, false, false);
  assert.equal(p0.stage, 'hold');
  assert.equal(p0.active, true);
  assert.equal(p0.holdProgress, 0);
  assert.equal(p0.placeProgress, 0);

  const p500 = revealMod.computeMechanicRevealPhase(500, true, false, false);
  assert.equal(p500.stage, 'hold');
  assert.equal(p500.active, true);
  assert.ok(p500.holdProgress > 0.4 && p500.holdProgress < 0.43);
  assert.equal(p500.placeProgress, 0);

  const p1199 = revealMod.computeMechanicRevealPhase(1199, true, false, false);
  assert.equal(p1199.stage, 'hold');
  assert.equal(p1199.active, true);
  assert.equal(p1199.placeProgress, 0);

  // Placement begins strictly at 1,200ms
  const p1200 = revealMod.computeMechanicRevealPhase(1200, true, false, false);
  assert.equal(p1200.stage, 'placing');
  assert.equal(p1200.active, true);
  assert.equal(p1200.holdProgress, 1);
  assert.equal(p1200.placeProgress, 0);

  // Mid-animation progress stays strictly within valid bounds
  for (let ms = 1201; ms < 1800; ms += 37) {
    const pm = revealMod.computeMechanicRevealPhase(ms, true, false, false);
    assert.equal(pm.stage, 'placing');
    assert.equal(pm.active, true);
    assert.ok(pm.placeProgress > 0 && pm.placeProgress < 1, `placeProgress out of bounds at ${ms}ms`);
  }

  // Completed by 1,800ms
  for (const ms of [1800, 1801, 2500, 99999]) {
    const pc = revealMod.computeMechanicRevealPhase(ms, true, false, false);
    assert.equal(pc.stage, 'complete');
    assert.equal(pc.active, false);
    assert.equal(pc.holdProgress, 1);
    assert.equal(pc.placeProgress, 1);
  }

  // Safe handling of negative / NaN values
  const pNeg = revealMod.computeMechanicRevealPhase(-100, true, false, false);
  assert.equal(pNeg.stage, 'hold');
  assert.equal(pNeg.elapsedMs, 0);
  const pNan = revealMod.computeMechanicRevealPhase(Number.NaN, true, false, false);
  assert.equal(pNan.stage, 'hold');
  assert.equal(pNan.elapsedMs, 0);
});

// 4. Per-element placement transforms stay bounded, staggered top-to-bottom, and exact at endpoints
check('4. Element placement transforms stay bounded, stagger top-to-bottom, and settle cleanly by 1,800ms', () => {
  for (const kind of ['seal', 'marker', 'frost', 'hidden']) {
    const atStart = revealMod.computeElementPlacement(0, 0.5, kind);
    assert.equal(atStart.alpha, 0);
    assert.equal(atStart.progress, 0);
    if (kind === 'seal') assert.equal(atStart.scale, 1.05);
    if (kind === 'marker') assert.equal(atStart.scale, 0.8);
    if (kind === 'frost' || kind === 'hidden') assert.equal(atStart.scale, 1);

    const atEnd = revealMod.computeElementPlacement(1, 0.99, kind);
    assert.equal(atEnd.alpha, 1);
    assert.equal(atEnd.scale, 1);
    assert.equal(atEnd.progress, 1);

    // Top element (y=0.05) settles ahead of bottom element (y=0.95) at midpoint p=0.4
    const topMid = revealMod.computeElementPlacement(0.4, 0.05, kind);
    const botMid = revealMod.computeElementPlacement(0.4, 0.95, kind);
    assert.ok(topMid.alpha > botMid.alpha, `${kind}: top should settle before bottom`);

    // Every sample across [0, 1] stays cleanly bounded
    for (let p = 0; p <= 1; p += 0.05) {
      for (const ny of [0, 0.25, 0.5, 0.75, 1]) {
        const tf = revealMod.computeElementPlacement(p, ny, kind);
        assert.ok(tf.alpha >= 0 && tf.alpha <= 1);
        assert.ok(tf.progress >= 0 && tf.progress <= 1);
        if (kind === 'seal') assert.ok(tf.scale >= 1.0 && tf.scale <= 1.050001);
        if (kind === 'marker') assert.ok(tf.scale >= 0.799999 && tf.scale <= 1.0);
        if (kind === 'frost' || kind === 'hidden') assert.equal(tf.scale, 1);
      }
    }
  }
});

// 5. Early interruption & reduced motion complete immediately
check('5. Early input interruption and prefers-reduced-motion complete immediately without motion', () => {
  for (const ms of [0, 400, 1200, 1500]) {
    const intr = revealMod.computeMechanicRevealPhase(ms, true, true, false);
    assert.equal(intr.stage, 'complete');
    assert.equal(intr.active, false);
    assert.equal(intr.placeProgress, 1);

    const red = revealMod.computeMechanicRevealPhase(ms, true, false, true);
    assert.equal(red.stage, 'complete');
    assert.equal(red.active, false);
    assert.equal(red.reducedMotion, true);
    assert.equal(red.placeProgress, 1);
  }
});

// 6. Lifecycle tracker rules: waiting behind pre-board modals, skipping retries/restores, no restart on pause/resize, level changes reset
check('6. Runtime lifecycle tracker honors pre-board blocking, immediate interruption, retry/restart/resume skip, pause non-restart, speed independence, and level change reset', () => {
  let tracker = { sessionId: -1, startedAtMs: null, completed: false };

  // A. Fresh entry behind County Intro (blocked=true before start): holds at elapsed=0 without consuming intro window
  let step = revealMod.stepRevealRuntimeTracker(tracker, 1, 1000, {
    eligible: true,
    blocked: true,
    interrupted: false,
    reducedMotion: false,
    hasBoardMechanics: true,
  });
  tracker = step.tracker;
  assert.equal(step.phase.stage, 'hold');
  assert.equal(step.phase.elapsedMs, 0);
  assert.equal(tracker.startedAtMs, null);

  // Still behind County Intro 4 seconds later -> still hasn't started or expired
  step = revealMod.stepRevealRuntimeTracker(tracker, 1, 5000, {
    eligible: true,
    blocked: true,
    interrupted: false,
    reducedMotion: false,
    hasBoardMechanics: true,
  });
  tracker = step.tracker;
  assert.equal(step.phase.stage, 'hold');
  assert.equal(step.phase.elapsedMs, 0);
  assert.equal(tracker.startedAtMs, null);

  // County Intro dismissed at t=5000 -> locks startedAtMs=5000
  step = revealMod.stepRevealRuntimeTracker(tracker, 1, 5000, {
    eligible: true,
    blocked: false,
    interrupted: false,
    reducedMotion: false,
    hasBoardMechanics: true,
  });
  tracker = step.tracker;
  assert.equal(tracker.startedAtMs, 5000);
  assert.equal(step.phase.stage, 'hold');
  assert.equal(step.phase.elapsedMs, 0);

  // 500ms later -> hold
  step = revealMod.stepRevealRuntimeTracker(tracker, 1, 5500, {
    eligible: true,
    blocked: false,
    interrupted: false,
    reducedMotion: false,
    hasBoardMechanics: true,
  });
  tracker = step.tracker;
  assert.equal(step.phase.stage, 'hold');
  assert.equal(step.phase.elapsedMs, 500);

  // 1,500ms after dismissal -> placing (independent of 1x/2x: tracker has no speed parameter!)
  step = revealMod.stepRevealRuntimeTracker(tracker, 1, 6500, {
    eligible: true,
    blocked: false,
    interrupted: false,
    reducedMotion: false,
    hasBoardMechanics: true,
  });
  tracker = step.tracker;
  assert.equal(step.phase.stage, 'placing');
  assert.equal(step.phase.placeProgress, 0.5);

  // 1,800ms after dismissal -> complete
  step = revealMod.stepRevealRuntimeTracker(tracker, 1, 6800, {
    eligible: true,
    blocked: false,
    interrupted: false,
    reducedMotion: false,
    hasBoardMechanics: true,
  });
  tracker = step.tracker;
  assert.equal(step.phase.stage, 'complete');
  assert.equal(tracker.completed, true);

  // B. Pausing during active reveal completes and resuming does NOT restart
  let pauseTracker = { sessionId: -1, startedAtMs: null, completed: false };
  pauseTracker = revealMod.stepRevealRuntimeTracker(pauseTracker, 2, 10_000, {
    eligible: true,
    blocked: false,
    interrupted: false,
    reducedMotion: false,
    hasBoardMechanics: true,
  }).tracker;
  assert.equal(pauseTracker.startedAtMs, 10_000);
  const pausedStep = revealMod.stepRevealRuntimeTracker(pauseTracker, 2, 10_400, {
    eligible: true,
    blocked: true,
    interrupted: false,
    reducedMotion: false,
    hasBoardMechanics: true,
  });
  pauseTracker = pausedStep.tracker;
  assert.equal(pausedStep.phase.stage, 'complete');
  assert.equal(pauseTracker.completed, true);
  // Resume from pause -> stays complete, never restarts!
  const resumedStep = revealMod.stepRevealRuntimeTracker(pauseTracker, 2, 11_000, {
    eligible: true,
    blocked: false,
    interrupted: false,
    reducedMotion: false,
    hasBoardMechanics: true,
  });
  assert.equal(resumedStep.phase.stage, 'complete');
  assert.equal(resumedStep.phase.active, false);

  // C. Immediate retry / pause-menu restart / saved-game restore (eligible=false) skips immediately
  const retryStep = revealMod.stepRevealRuntimeTracker(pauseTracker, 3, 12_000, {
    eligible: false,
    blocked: false,
    interrupted: false,
    reducedMotion: false,
    hasBoardMechanics: true,
  });
  assert.equal(retryStep.phase.stage, 'complete');
  assert.equal(retryStep.phase.active, false);
  assert.equal(retryStep.tracker.completed, true);

  // D. Changing level (new sessionId=4, eligible=true) cleanly resets presentation state
  const nextLevelStep = revealMod.stepRevealRuntimeTracker(retryStep.tracker, 4, 15_000, {
    eligible: true,
    blocked: false,
    interrupted: false,
    reducedMotion: false,
    hasBoardMechanics: true,
  });
  assert.equal(nextLevelStep.phase.stage, 'hold');
  assert.equal(nextLevelStep.phase.active, true);
  assert.equal(nextLevelStep.tracker.startedAtMs, 15_000);
  assert.equal(nextLevelStep.tracker.completed, false);

  // E. First input interruption during hold completes immediately
  const earlyTapStep = revealMod.stepRevealRuntimeTracker(nextLevelStep.tracker, 4, 15_350, {
    eligible: true,
    blocked: false,
    interrupted: true,
    reducedMotion: false,
    hasBoardMechanics: true,
  });
  assert.equal(earlyTapStep.phase.stage, 'complete');
  assert.equal(earlyTapStep.phase.active, false);
  assert.equal(earlyTapStep.tracker.completed, true);
});

// 7. Dynamic board mechanic detection across all 100 campaign levels + representative verification levels
check('7. Dynamic mechanic detection works across all 100 campaign levels with exact sealed contours and zero hardcoded IDs', () => {
  // Confirm zero hardcoded level IDs or county names in mechanicReveal.ts
  assert.ok(!/boone|madison|warren|polk|levelId\s*===|id\s*===\s*(18|43|63|68|70)/i.test(revealSrc));

  const representative = {
    1: { hasBoardMechanics: false, hasSealed: false, hasFlowers: false, hasFrozen: false, hasKeys: false, hasHidden: false },
    18: { hasBoardMechanics: true, hasHidden: true },
    43: { hasBoardMechanics: true, hasKeys: true },
    63: { hasBoardMechanics: true, hasFrozen: true },
    68: { hasBoardMechanics: true, hasSealed: true, hasFlowers: true },
    70: { hasBoardMechanics: true, hasSealed: true, hasFlowers: true },
  };

  let withMechanicsCount = 0;
  let ordinaryCount = 0;

  for (const level of levelsMod.LEVELS) {
    const state = gameMod.createGame(level.id);
    const summary = revealMod.detectBoardMechanics(state.board, level);
    if (summary.hasBoardMechanics) withMechanicsCount += 1;
    else ordinaryCount += 1;

    if (representative[level.id]) {
      for (const [k, expected] of Object.entries(representative[level.id])) {
        assert.equal(summary[k], expected, `Level ${level.id} (${level.key}) expected ${k}=${expected}, got ${summary[k]}`);
      }
    }

    // Validate exact sealed-region contours (no oversized rectangular box, every edge is an exact boundary!)
    const size = state.board.length;
    for (const region of summary.sealedRegions) {
      assert.ok(region.cells.length > 0);
      assert.ok(region.perimeterEdges.length >= 4);
      const cellSet = new Set(region.cells.map((c) => `${c.r},${c.c}`));
      assert.ok(cellSet.has(`${region.centroidCell.r},${region.centroidCell.c}`), 'Centroid cell must lie inside region');
      for (const cell of region.cells) {
        assert.ok(state.board[cell.r][cell.c].isSealed, `Region cell (${cell.r},${cell.c}) in L${level.id} must be sealed`);
      }
      for (const edge of region.perimeterEdges) {
        assert.ok(cellSet.has(`${edge.r},${edge.c}`), 'Perimeter edge must belong to a sealed cell');
        const nr = edge.r + (edge.side === 'top' ? -1 : edge.side === 'bottom' ? 1 : 0);
        const nc = edge.c + (edge.side === 'left' ? -1 : edge.side === 'right' ? 1 : 0);
        const neighborSealed =
          nr >= 0 && nr < size && nc >= 0 && nc < size && state.board[nr][nc].state !== 'EMPTY' && Boolean(state.board[nr][nc].isSealed);
        assert.equal(neighborSealed, false, 'Perimeter edge must border a non-sealed cell or edge');
      }
    }
  }

  assert.equal(withMechanicsCount + ordinaryCount, 100);
  assert.ok(ordinaryCount > 0 && withMechanicsCount > 0);

  // Confirm Level 70 has Field Cache flag on its sealed region(s)
  const g70 = gameMod.createGame(70);
  const s70 = revealMod.detectBoardMechanics(g70.board, levelsMod.LEVELS.find((l) => l.id === 70));
  assert.ok(s70.sealedRegions.length >= 1);
  assert.equal(s70.sealedRegions[0].hasFieldCache, true);
  assert.equal(s70.flowerCells.length, 9);
});

// 8. HIDDEN-INFORMATION FAIRNESS PARITY TEST (Section 5 & Section 11)
check('8. Hidden-information parity test: identical boards with radically different secret colors render identically across every reveal stage', () => {
  const makeTestBoard = (secretColorMatrix) =>
    secretColorMatrix.map((row, r) =>
      row.map((colorId, c) => ({
        state: 'SOLID',
        colorId,
        isAccessible: r === 0 || c === 0,
        // Center 3x3 is Category-B intentionally concealed (`isHidden: true`),
        // with one row also overlapping `isSealed: true` to test hidden+sealed precedence.
        isHidden: r >= 1 && r <= 3 && c >= 1 && c <= 3,
        isSealed: r >= 2 && r <= 4 && c >= 2 && c <= 4,
      })),
    );

  const boardA = makeTestBoard([
    [0, 0, 1, 1, 2],
    [0, 0, 1, 2, 2],
    [1, 2, 0, 1, 2],
    [1, 1, 2, 0, 0],
    [2, 2, 0, 1, 1],
  ]);
  // Radically different secret colors in the hidden 3x3 region (rows 1..3, cols 1..3),
  // identical public tiles outside the hidden 3x3 region!
  const boardB = makeTestBoard([
    [0, 0, 1, 1, 2],
    [0, 3, 4, 5, 2],
    [1, 5, 3, 4, 2],
    [1, 4, 5, 3, 0],
    [2, 2, 0, 1, 1],
  ]);

  const paletteA = { 0: '#ff00ff', 1: '#00ffff', 2: '#ffff00', 3: '#111111', 4: '#ff2200', 5: '#0033ff' };
  const paletteB = { 0: '#ff00ff', 1: '#00ffff', 2: '#ffff00', 3: '#0a2e14', 4: '#7c0a02', 5: '#0b1d51' };

  const secretHexes = new Set(['#111111', '#ff2200', '#0033ff', '#0a2e14', '#7c0a02', '#0b1d51']);

  for (const stage of ['hold', 'placing', 'complete', 'none']) {
    for (let r = 0; r < 5; r += 1) {
      for (let c = 0; c < 5; c += 1) {
        const hexA = revealMod.resolveVisibleCubeBaseHex(boardA[r][c], paletteA, stage);
        const hexB = revealMod.resolveVisibleCubeBaseHex(boardB[r][c], paletteB, stage);
        assert.equal(
          hexA,
          hexB,
          `Hidden-information parity broken at (${r},${c}) in stage=${stage}: ${hexA} vs ${hexB}`,
        );
        if (boardA[r][c].isHidden) {
          assert.ok(!secretHexes.has(hexA), `Secret color leaked at (${r},${c}) in stage=${stage}: ${hexA}`);
          if (stage === 'hold' || stage === 'placing') {
            assert.equal(hexA, revealMod.HIDDEN_PLACEHOLDER_HEX);
          } else {
            assert.equal(hexA, revealMod.HIDDEN_STEADY_HEX);
          }
        } else if (boardA[r][c].isSealed) {
          // Category-A public sealed tiles reveal their public color
          assert.equal(hexA, paletteA[boardA[r][c].colorId]);
        }
      }
    }
  }

  // Also test real Level 18 (`warren-8`) with mutated secret colors on all 143 hidden tiles
  const g18A = gameMod.createGame(18);
  const g18B = gameMod.createGame(18);
  const lvl18 = levelsMod.LEVELS.find((l) => l.id === 18);
  const palette18Keys = Object.keys(lvl18.palette).map(Number);
  let hiddenCount = 0;
  for (let r = 0; r < g18B.board.length; r += 1) {
    for (let c = 0; c < g18B.board[r].length; c += 1) {
      if (g18B.board[r][c].isHidden) {
        hiddenCount += 1;
        // Shift every secret tile's colorId to a different color in the palette
        const idx = palette18Keys.indexOf(g18B.board[r][c].colorId);
        g18B.board[r][c] = {
          ...g18B.board[r][c],
          colorId: palette18Keys[(idx + 1) % palette18Keys.length],
        };
      }
    }
  }
  assert.ok(hiddenCount > 100, `Expected >100 hidden tiles on Level 18, found ${hiddenCount}`);
  for (const stage of ['hold', 'placing', 'complete']) {
    for (let r = 0; r < g18A.board.length; r += 1) {
      for (let c = 0; c < g18A.board[r].length; c += 1) {
        const hexA = revealMod.resolveVisibleCubeBaseHex(g18A.board[r][c], lvl18.palette, stage);
        const hexB = revealMod.resolveVisibleCubeBaseHex(g18B.board[r][c], lvl18.palette, stage);
        assert.equal(hexA, hexB, `Level 18 hidden parity mismatch at (${r},${c}) stage=${stage}`);
      }
    }
  }
});

// 9. Gameplay simulation & competitive timing parity
check('9. Gameplay simulation, action count, authoritative seal enforcement, and competitive clock are 100% unchanged', () => {
  // Waiting 1,800ms before first player move adds 0ms to competitive timer and executes 0 simSteps
  const g70 = gameMod.createGame(70);
  assert.equal(g70.clockStarted, false);
  let clock = gameMod.createCompetitiveClock();
  let state = g70;
  for (let i = 0; i < 120; i += 1) {
    const res = gameMod.advanceNormalizedClockAndSimulation(state, clock, 16.667, {
      speed: 1,
      paused: false,
      isShowdown: false,
    });
    clock = res.clock;
    state = res.state;
    assert.equal(res.stepsExecuted, 0);
  }
  assert.equal(clock.competitiveTimeMs, 0);
  assert.equal(state.simSteps, 0);

  // First move executes exactly once and produces identical state whether reveal played or was skipped
  const selectableCol = state.columns.findIndex((col) => col.length > 0 && !col[0].isLocked && !col[0].pollenCache);
  assert.ok(selectableCol >= 0, 'Expected at least one immediately selectable opening column on Level 70');

  const afterWaitSelect = gameMod.gameReducer(state, { type: 'SELECT', column: selectableCol });
  const immediateSelect = gameMod.gameReducer(gameMod.createGame(70), { type: 'SELECT', column: selectableCol });
  assert.equal(afterWaitSelect.clockStarted, true);
  assert.equal(afterWaitSelect.actionLog.length, 1);
  assert.equal(immediateSelect.actionLog.length, 1);
  assert.deepEqual(afterWaitSelect.slots, immediateSelect.slots);
  assert.deepEqual(afterWaitSelect.columns, immediateSelect.columns);

  // Authoritative seals remain active from tick zero: step 60 ticks and verify ZERO sealed cubes are collected while pollen remains
  let stepped = immediateSelect;
  for (let i = 0; i < 60; i += 1) {
    stepped = gameMod.gameReducer(stepped, { type: 'STEP', steps: 1 });
  }
  const initialSealedCount = g70.board.flat().filter((t) => t.isSealed && t.state !== 'EMPTY').length;
  const remainingPollenNow = stepped.board.flat().filter((t) => t.pollen && t.state !== 'EMPTY').length;
  const sealedAfter60 = stepped.board.flat().filter((t) => t.isSealed && t.state !== 'EMPTY').length;
  if (remainingPollenNow > 0) {
    assert.equal(sealedAfter60, initialSealedCount, 'Sealed cubes must remain uncollectable while pollen flowers remain');
  }
});

// 10. Renderer, GameApp wiring, and production bundle safety checks
check('10. BoardRenderer, GameApp wiring, and production bundle tree-shaking checks pass', () => {
  // BoardRenderer uses resolveVisibleCubeBaseHex and cohesive sealed region drawing (no old diagonal cross-hatch)
  assert.ok(brSrc.includes('resolveVisibleCubeBaseHex('));
  assert.ok(brSrc.includes('drawSealedRegionOverlay('));
  assert.ok(brSrc.includes('stepRevealRuntimeTracker('));
  assert.ok(brSrc.includes('SEALED_REGION_DEFAULT_OPACITY'));
  assert.ok(brSrc.includes('import.meta.env.DEV'), 'devSealAlpha override must be strictly behind import.meta.env.DEV');

  // GameApp passes playReveal: true on fresh entries and omits it on retries/pause-restarts/showdown
  assert.ok(gameAppSrc.includes('restart(targetLevelId, undefined, null, { playReveal: true })'));
  assert.ok(gameAppSrc.includes('restart(levelId, undefined, null, { playReveal: true })'));
  assert.ok(gameAppSrc.includes('setRevealInterruptedManual(true);'));
  assert.ok(!/commitFailureAndRestart[\s\S]{0,600}playReveal:\s*true/.test(gameAppSrc), 'Immediate retry must skip reveal');
  assert.ok(!/doLeave[\s\S]{0,400}playReveal:\s*true/.test(gameAppSrc), 'Pause-menu restart must skip reveal');

  // Production dist/ must not contain devSealAlpha override string
  const distAssetsDir = path.join(process.cwd(), 'dist', 'assets');
  if (fs.existsSync(distAssetsDir)) {
    const jsFiles = fs.readdirSync(distAssetsDir).filter((f) => f.endsWith('.js'));
    assert.ok(jsFiles.length > 0, 'Expected production JS assets in dist/assets');
    for (const file of jsFiles) {
      const content = fs.readFileSync(path.join(distAssetsDir, file), 'utf8');
      assert.ok(!content.includes('devSealAlpha'), `Production bundle ${file} must NOT include devSealAlpha override!`);
    }
  }
});

console.log(`\nAll ${passed}/${passed} Art-First Mosaic Reveal regression checks passed!`);
