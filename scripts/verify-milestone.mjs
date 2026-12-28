// Gameplay Progress Milestone Celebration Regression Suite
// Verifies removal of animated perimeter progress, preservation of perimeter road & amber slot tension,
// vintage postal-stamp milestone state machine (25% / 50% / 75%), Frozen Tile exclusion via real
// computeBoardProgress().clearedTiles/totalTiles, suppression/dismissal priority, StrictMode safety,
// and prefers-reduced-motion CSS guardrails.
//
// Usage: npm run milestone:verify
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

const milestoneMod = await loadTs('src/milestoneState.ts');
const boardMod = await loadTs('src/BoardRenderer.tsx');
const gameMod = await loadTs('src/game.ts');

const brSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'BoardRenderer.tsx'), 'utf8');
const gameAppSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'GameApp.tsx'), 'utf8');
const stampTsx = fs.readFileSync(path.join(process.cwd(), 'src', 'GameplayMilestone.tsx'), 'utf8');
const stampCss = fs.readFileSync(path.join(process.cwd(), 'src', 'gameplayMilestone.css'), 'utf8');
const appCss = fs.readFileSync(path.join(process.cwd(), 'src', 'appStyles.css'), 'utf8');

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${label}`);
}

const unsuppressedCtx = {
  screen: 'game',
  isShowdown: false,
  complete: false,
  hasVictoryOverlay: false,
  gameOver: false,
  finalHarvestActive: false,
  paused: false,
  frozen: false,
  hasActiveModal: false,
  hasCountyIntro: false,
  hasActiveTutorial: false,
};

console.log('Gameplay Progress Milestone Celebration Verification Suite\n');

// 1. Animated perimeter progress, leading dot, pulses, and border sparkles are removed
check('1. Animated perimeter progress line, leading dot, pulses, and border sparkles are removed', () => {
  assert.ok(!brSrc.includes('drawPostageStampBorder'), 'drawPostageStampBorder must be removed');
  assert.ok(!brSrc.includes('traceClockwiseRoundedRectProgress'), 'traceClockwiseRoundedRectProgress must be removed');
  assert.ok(!brSrc.includes('displayedProgress'), 'displayedProgress animation state must be removed');
  assert.ok(!brSrc.includes('borderPulse'), 'borderPulse state must be removed');
  assert.ok(!brSrc.includes('lastMilestoneReached'), 'lastMilestoneReached state must be removed');
  assert.ok(!brSrc.includes('borderTip'), 'border-tip sparkle spawner must be removed');
});

// 2. Existing perimeter road rendering remains intact
check('2. Existing perimeter road rendering, geometry, and road styling remain intact', () => {
  assert.ok(brSrc.includes('const ROAD_LEFT_X = 17;'));
  assert.ok(brSrc.includes('const ROAD_RIGHT_X = 403;'));
  assert.ok(brSrc.includes('const ROAD_TOP_Y = 17;'));
  assert.ok(brSrc.includes('const ROAD_BOTTOM_Y = 403;'));
  assert.ok(brSrc.includes('const ROAD_WIDTH = 13;'));
  assert.ok(brSrc.includes('function drawBackdrop('));
  assert.ok(brSrc.includes("ctx.strokeStyle = '#d7b079';"), 'Perimeter road outer track bed preserved');
  assert.ok(brSrc.includes("ctx.strokeStyle = '#f6e6c4';"), 'Perimeter road inner lane preserved');
  assert.ok(brSrc.includes("ctx.strokeStyle = 'rgba(180, 124, 52, 0.24)';"), 'Perimeter road center dash preserved');
});

// 3. Existing amber holding-slot tension rendering remains intact
check('3. Existing amber holding-slot tension border and holding-slot CSS remain intact', () => {
  assert.ok(brSrc.includes('function drawSlotTensionBorder('), 'drawSlotTensionBorder must preserve amber rim');
  assert.ok(brSrc.includes("ctx.strokeStyle = 'rgba(245, 158, 11, 0.30)';"), 'Amber slot tension stroke color preserved');
  assert.ok(brSrc.includes('drawSlotTensionBorder(beeCtx, isSlotTension);'), 'draw() must invoke drawSlotTensionBorder');
  assert.ok(brSrc.includes('data-board-progress={boardProgress.percent}'), 'data-board-progress attribute preserved');
  assert.ok(brSrc.includes('data-board-milestone={boardProgress.milestone}'), 'data-board-milestone attribute preserved');
  const tensionMatch = appCss.match(/\.slots\.is-slot-tension\s*\{([^}]*)\}/);
  assert.ok(tensionMatch && tensionMatch[1].includes('245, 158, 11'), '.slots.is-slot-tension amber styling preserved');
});

// 4. Correct threshold crossings at 25%, 50%, and 75% (and clean vintage stamp markup with zero stars/sparkles/icons/emojis)
check('4. Correct 25%, 50%, and 75% threshold crossings & understated vintage postal-stamp markup', () => {
  assert.deepEqual(milestoneMod.MILESTONE_THRESHOLDS, [25, 50, 75]);
  assert.equal(milestoneMod.MILESTONE_LABELS[25], '25% Cleared!');
  assert.equal(milestoneMod.MILESTONE_LABELS[50], 'Halfway There!');
  assert.equal(milestoneMod.MILESTONE_LABELS[75], 'Almost There!');
  assert.ok(
    milestoneMod.MILESTONE_DURATION_MS >= 900 && milestoneMod.MILESTONE_DURATION_MS < 1200,
    'Milestone duration must be ~1.0s and strictly under 1.2s',
  );

  // Zero / invalid totals handled safely
  assert.equal(milestoneMod.computeTileMilestoneRatio(0, 0), 0);
  assert.equal(milestoneMod.computeTileMilestoneRatio(10, -5), 0);
  assert.equal(milestoneMod.computeTileMilestoneRatio(Number.NaN, 100), 0);

  let st = milestoneMod.createMilestoneState(0, 100);
  assert.equal(st.active, null);
  assert.equal(st.consumed.size, 0);

  // 24/100 -> below 25%
  st = milestoneMod.evaluateMilestoneTransition(st, { clearedTiles: 24, totalTiles: 100, suppressed: false });
  assert.equal(st.active, null);

  // 25/100 -> crosses 25%
  st = milestoneMod.evaluateMilestoneTransition(st, { clearedTiles: 25, totalTiles: 100, suppressed: false });
  assert.equal(st.active, 25);
  assert.equal(st.consumed.has(25), true);
  st = milestoneMod.dismissActiveMilestone(st, st.activeId);
  assert.equal(st.active, null);

  // 49/100 -> below 50%
  st = milestoneMod.evaluateMilestoneTransition(st, { clearedTiles: 49, totalTiles: 100, suppressed: false });
  assert.equal(st.active, null);

  // 50/100 -> crosses 50%
  st = milestoneMod.evaluateMilestoneTransition(st, { clearedTiles: 50, totalTiles: 100, suppressed: false });
  assert.equal(st.active, 50);
  st = milestoneMod.dismissActiveMilestone(st, st.activeId);

  // 75/100 -> crosses 75%
  st = milestoneMod.evaluateMilestoneTransition(st, { clearedTiles: 75, totalTiles: 100, suppressed: false });
  assert.equal(st.active, 75);
  st = milestoneMod.dismissActiveMilestone(st, st.activeId);

  // 90%, 95%, 100% -> NO additional milestones exist
  for (const c of [90, 95, 100]) {
    const next = milestoneMod.evaluateMilestoneTransition(st, { clearedTiles: c, totalTiles: 100, suppressed: false });
    assert.equal(next.active, null, `No milestone should trigger at ${c}%`);
    assert.equal(next, st);
  }

  // Vintage postal-stamp markup & CSS guardrails: no stars, sparkles, particles, icons, emojis, bounce, rotate, SFX, haptics
  const stampCode = stampTsx.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const stampCssCode = stampCss.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/<svg|Sparkles|Star|Award|Trophy|sfx\.|vibrate/i.test(stampCode), 'Stamp must contain no icons, stars, sparkles, SFX, or haptics');
  assert.ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(stampCode), 'Stamp must contain no browser emojis');
  assert.ok(!/rotate\(|scale\(1\.[1-9]|bounce/i.test(stampCssCode), 'Stamp CSS must not bounce or rotate');
  assert.ok(stampCssCode.includes('pointer-events: none;'), 'Stamp must be non-blocking (pointer-events: none)');
});

// 5. No duplicate celebrations (including under StrictMode / re-renders)
check('5. No duplicate celebrations under repeated evaluations, re-renders, or StrictMode double-invocations', () => {
  let st = milestoneMod.createMilestoneState(0, 100);
  const first = milestoneMod.evaluateMilestoneTransition(st, { clearedTiles: 25, totalTiles: 100, suppressed: false });
  assert.equal(first.active, 25);
  assert.equal(first.activeId, 1);

  // Simulated StrictMode double-invocation & repeated renders at 25%, 26%, 30%
  const dup1 = milestoneMod.evaluateMilestoneTransition(first, { clearedTiles: 25, totalTiles: 100, suppressed: false });
  assert.equal(dup1, first, 'StrictMode re-evaluation at 25% must return identical state without re-triggering');

  const dismissed = milestoneMod.dismissActiveMilestone(first, first.activeId);
  const dup2 = milestoneMod.evaluateMilestoneTransition(dismissed, { clearedTiles: 28, totalTiles: 100, suppressed: false });
  assert.equal(dup2, dismissed, 'Already-consumed 25% must never fire a second time');
});

// 6. Multiple thresholds crossed in one update show only the highest and consume earlier ones
check('6. Multiple thresholds crossed in a single update show ONLY the highest and consume earlier ones', () => {
  // Single sweep jumps 10% -> 60% (crosses both 25% and 50%)
  let st = milestoneMod.createMilestoneState(10, 100);
  st = milestoneMod.evaluateMilestoneTransition(st, { clearedTiles: 60, totalTiles: 100, suppressed: false });
  assert.equal(st.active, 50, 'Must display only the highest newly crossed milestone (50%)');
  assert.equal(st.consumed.has(25), true, 'Earlier crossed milestone (25%) must be marked consumed');
  assert.equal(st.consumed.has(50), true);
  assert.equal(st.consumed.has(75), false);

  // Dismissing 50% must NOT pop a queued 25% stamp
  st = milestoneMod.dismissActiveMilestone(st, st.activeId);
  assert.equal(st.active, null);
  const after = milestoneMod.evaluateMilestoneTransition(st, { clearedTiles: 62, totalTiles: 100, suppressed: false });
  assert.equal(after.active, null);

  // Single jump from 0% -> 85% (crosses 25%, 50%, and 75% at once) -> shows ONLY 75%
  let stAll = milestoneMod.createMilestoneState(0, 100);
  stAll = milestoneMod.evaluateMilestoneTransition(stAll, { clearedTiles: 85, totalTiles: 100, suppressed: false });
  assert.equal(stAll.active, 75);
  assert.deepEqual([...stAll.consumed].sort((a, b) => a - b), [25, 50, 75]);
});

// 7. Restart and replay reset milestone state
check('7. Restart and replay cleanly reset milestone state for fresh attempt', () => {
  let attempt1 = milestoneMod.createMilestoneState(0, 100);
  attempt1 = milestoneMod.evaluateMilestoneTransition(attempt1, { clearedTiles: 75, totalTiles: 100, suppressed: false });
  assert.equal(attempt1.active, 75);
  assert.equal(attempt1.consumed.size, 3);

  // Fresh attempt (restart or replay of completed level)
  let attempt2 = milestoneMod.createMilestoneState(0, 100);
  assert.equal(attempt2.consumed.size, 0);
  assert.equal(attempt2.active, null);
  attempt2 = milestoneMod.evaluateMilestoneTransition(attempt2, { clearedTiles: 25, totalTiles: 100, suppressed: false });
  assert.equal(attempt2.active, 25, '25% milestone must trigger cleanly again after restart/replay');

  // Verify GameApp keys milestone lifecycle to level.key + attempt (resetting on restart/replay)
  assert.ok(gameAppSrc.includes('const milestoneRunKey = `${level.key}:${attempt}`;'));
});

// 8. Pause/resume, 1x/2x toggle, and saved-game restoration preserve consumed milestones without replaying historical ones
check('8. Pause/resume, 1x/2x toggle, and saved-game restoration preserve consumed milestones without historical replay', () => {
  // 8a. Saved-game restoration at 58% cleared pre-consumes 25% & 50% with active === null
  let restored = milestoneMod.createMilestoneState(58, 100);
  assert.equal(restored.active, null, 'Restoring a saved game must never immediately replay historical stamps');
  assert.equal(restored.consumed.has(25), true);
  assert.equal(restored.consumed.has(50), true);
  assert.equal(restored.consumed.has(75), false);

  restored = milestoneMod.evaluateMilestoneTransition(restored, { clearedTiles: 60, totalTiles: 100, suppressed: false });
  assert.equal(restored.active, null);

  // Remaining future threshold (75%) still triggers normally
  restored = milestoneMod.evaluateMilestoneTransition(restored, { clearedTiles: 75, totalTiles: 100, suppressed: false });
  assert.equal(restored.active, 75);

  // 8b. Pause dismisses an active stamp & never replays on resume; consumed thresholds stay intact
  let live = milestoneMod.createMilestoneState(0, 100);
  live = milestoneMod.evaluateMilestoneTransition(live, { clearedTiles: 25, totalTiles: 100, suppressed: false });
  assert.equal(live.active, 25);
  const pausedSuppressed = milestoneMod.isMilestoneSuppressed({ ...unsuppressedCtx, paused: true });
  assert.equal(pausedSuppressed, true);
  live = milestoneMod.evaluateMilestoneTransition(live, { clearedTiles: 25, totalTiles: 100, suppressed: pausedSuppressed });
  assert.equal(live.active, null, 'Opening pause while milestone is visible must immediately dismiss it');
  assert.equal(live.consumed.has(25), true);

  // Resume (and 1x/2x toggles do not affect suppression or consumed set)
  const resumedSuppressed = milestoneMod.isMilestoneSuppressed(unsuppressedCtx);
  assert.equal(resumedSuppressed, false);
  live = milestoneMod.evaluateMilestoneTransition(live, { clearedTiles: 25, totalTiles: 100, suppressed: resumedSuppressed });
  assert.equal(live.active, null, 'Dismissed 25% milestone must never resume after closing pause');
});

// 9. Active tutorials, County Intro, unlock dialogs, blocking modals & Showdown suppress and consume milestones
check('9. Active tutorials, County Intro, blocking modals, and Showdown suppress & consume milestones', () => {
  const blockers = [
    { name: 'active tutorial / FTUE / mechanic tip', patch: { hasActiveTutorial: true } },
    { name: 'County Intro', patch: { hasCountyIntro: true } },
    { name: 'active modal (unlock / ad / offer / rescue)', patch: { hasActiveModal: true } },
    { name: 'frozen overlay / ad', patch: { frozen: true } },
    { name: 'gameOver / jam rescue', patch: { gameOver: true } },
    { name: 'Showdown competitive HUD', patch: { isShowdown: true } },
    { name: 'non-game screen', patch: { screen: 'home' } },
  ];

  for (const { name, patch } of blockers) {
    const suppressed = milestoneMod.isMilestoneSuppressed({ ...unsuppressedCtx, ...patch });
    assert.equal(suppressed, true, `Expected suppression for ${name}`);

    // Crossing 25% while suppressed consumes 25% without displaying
    let st = milestoneMod.createMilestoneState(0, 100);
    st = milestoneMod.evaluateMilestoneTransition(st, { clearedTiles: 26, totalTiles: 100, suppressed: true });
    assert.equal(st.active, null, `${name} must suppress newly crossed milestone`);
    assert.equal(st.consumed.has(25), true, `${name} must mark crossed milestone consumed`);

    // Once blocker clears, 25% must NOT replay late
    const afterClear = milestoneMod.evaluateMilestoneTransition(st, { clearedTiles: 26, totalTiles: 100, suppressed: false });
    assert.equal(afterClear.active, null, `${name}: suppressed milestone must never replay after dismissal`);

    // If 50% was already visible when blocker begins, it must immediately dismiss and stay consumed
    let visible = milestoneMod.evaluateMilestoneTransition(afterClear, { clearedTiles: 50, totalTiles: 100, suppressed: false });
    assert.equal(visible.active, 50);
    const interrupted = milestoneMod.evaluateMilestoneTransition(visible, { clearedTiles: 50, totalTiles: 100, suppressed: true });
    assert.equal(interrupted.active, null, `${name} beginning while visible must immediately dismiss stamp`);
    assert.equal(interrupted.consumed.has(50), true);
  }
});

// 10. Final Harvest suppresses and immediately dismisses milestones
check('10. Final Harvest suppresses newly crossed milestones and immediately dismisses any visible stamp', () => {
  assert.equal(milestoneMod.isMilestoneSuppressed({ ...unsuppressedCtx, finalHarvestActive: true }), true);

  let st = milestoneMod.createMilestoneState(0, 100);
  st = milestoneMod.evaluateMilestoneTransition(st, { clearedTiles: 75, totalTiles: 100, suppressed: false });
  assert.equal(st.active, 75);

  // Final Harvest starts immediately after 75% -> dismisses stamp immediately
  st = milestoneMod.evaluateMilestoneTransition(st, { clearedTiles: 76, totalTiles: 100, suppressed: true });
  assert.equal(st.active, null);
  assert.equal(st.consumed.has(75), true);

  // Verify GameApp checks finalHarvestBanner / finalHarvestActive AND guards render with !milestoneSuppressed
  assert.ok(gameAppSrc.includes('finalHarvestBanner'));
  assert.ok(gameAppSrc.includes('{!milestoneSuppressed && activeMilestone && ('));
});

// 11. Victory immediately dismisses milestones and never blocks/delays completion
check('11. Victory immediately dismisses milestones and never blocks or delays completion', () => {
  assert.equal(milestoneMod.isMilestoneSuppressed({ ...unsuppressedCtx, complete: true }), true);
  assert.equal(milestoneMod.isMilestoneSuppressed({ ...unsuppressedCtx, hasVictoryOverlay: true }), true);

  let st = milestoneMod.createMilestoneState(0, 100);
  st = milestoneMod.evaluateMilestoneTransition(st, { clearedTiles: 75, totalTiles: 100, suppressed: false });
  assert.equal(st.active, 75);

  st = milestoneMod.evaluateMilestoneTransition(st, { clearedTiles: 100, totalTiles: 100, suppressed: true });
  assert.equal(st.active, null, 'Victory must immediately dismiss any visible milestone');
});

// 12. Frozen tile cracks do NOT trigger premature collection milestones (real computeBoardProgress integration!)
check('12. Frozen tile cracks (frostHealth 2 -> 1) do NOT trigger premature milestones via computeBoardProgress', () => {
  // Build a real GameState on Level 63 (boone-3, Frozen Tiles) or synthetic 4-tile all-frozen board:
  // 4 intact frozen tiles = 4 tiles, 8 work units.
  // Cracking 2 frozen tiles (2 -> 1) leaves 4 tiles (0 clearedTiles, 6 remainingUnits -> weighted ratio = 25%!).
  // Weighted `computeBoardProgress().milestone` becomes 25, while `clearedTiles / totalTiles` is STILL 0%!
  const base = gameMod.createGame(gameMod.LEVELS.find((l) => l.id === 63));
  const syntheticBoard = [
    [
      { colorId: 1, state: 'SOLID', isAccessible: true, frostHealth: 2 },
      { colorId: 1, state: 'SOLID', isAccessible: true, frostHealth: 2 },
    ],
    [
      { colorId: 1, state: 'SOLID', isAccessible: true, frostHealth: 2 },
      { colorId: 1, state: 'SOLID', isAccessible: true, frostHealth: 2 },
    ],
  ];
  const syntheticLevel = {
    ...gameMod.activeLevel(base),
    board: [
      [1, 1],
      [1, 1],
    ],
    campaignLayout: {
      frozen: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 0, y: 1 },
        { x: 1, y: 1 },
      ],
    },
  };
  const intactState = { ...base, customLevel: syntheticLevel, board: syntheticBoard };
  const progIntact = boardMod.computeBoardProgress(intactState);
  assert.equal(progIntact.totalTiles, 4);
  assert.equal(progIntact.clearedTiles, 0);
  assert.equal(progIntact.totalUnits, 8);

  // Crack TWO frozen tiles (frostHealth 2 -> 1): weighted ratio reaches 2/8 = 25%, clearedTiles is STILL 0/4 = 0%!
  const crackedBoard = syntheticBoard.map((row, r) =>
    row.map((t, c) => (r === 0 ? { ...t, frostHealth: 1 } : t)),
  );
  const crackedState = { ...intactState, board: crackedBoard };
  const progCracked = boardMod.computeBoardProgress(crackedState);
  assert.equal(progCracked.ratio, 0.25, 'Weighted ratio preserves existing 2-unit semantics (25%)');
  assert.equal(progCracked.milestone, 25, 'Weighted milestone preserves existing 2-unit semantics');
  assert.equal(progCracked.clearedTiles, 0, 'Cracking frost must NOT count as collected tiles');

  let ms = milestoneMod.createMilestoneState(progIntact.clearedTiles, progIntact.totalTiles);
  ms = milestoneMod.evaluateMilestoneTransition(ms, {
    clearedTiles: progCracked.clearedTiles,
    totalTiles: progCracked.totalTiles,
    suppressed: false,
  });
  assert.equal(ms.active, null, 'Cracking Frozen Tiles alone MUST NOT trigger 25% milestone!');
  assert.equal(ms.consumed.size, 0);

  // Also ensure RESERVED (uncollected, raccoon in transit) tiles do NOT count as collected!
  const reservedBoard = crackedBoard.map((row, r) =>
    row.map((t, c) => (r === 0 && c === 0 ? { ...t, state: 'RESERVED' } : t)),
  );
  const progReserved = boardMod.computeBoardProgress({ ...intactState, board: reservedBoard });
  assert.equal(progReserved.clearedTiles, 0, 'Reserved in-transit tiles must NOT count as collected');
  ms = milestoneMod.evaluateMilestoneTransition(ms, {
    clearedTiles: progReserved.clearedTiles,
    totalTiles: progReserved.totalTiles,
    suppressed: false,
  });
  assert.equal(ms.active, null);

  // Now actually collect 1 tile (state -> 'EMPTY'): clearedTiles = 1/4 = 25% -> NOW 25% milestone fires!
  const collectedBoard = crackedBoard.map((row, r) =>
    row.map((t, c) => (r === 0 && c === 0 ? { ...t, state: 'EMPTY', frostHealth: 0 } : t)),
  );
  const progCollected = boardMod.computeBoardProgress({ ...intactState, board: collectedBoard });
  assert.equal(progCollected.clearedTiles, 1);
  ms = milestoneMod.evaluateMilestoneTransition(ms, {
    clearedTiles: progCollected.clearedTiles,
    totalTiles: progCollected.totalTiles,
    suppressed: false,
  });
  assert.equal(ms.active, 25, '25% milestone must trigger once 1 of 4 tiles is actually collected');

  // Verify GameApp wires strictly clearedTiles & totalTiles (never weighted ratio/percent/milestone)
  assert.ok(gameAppSrc.includes('clearedTiles: milestoneBoardProgress.clearedTiles'));
  assert.ok(gameAppSrc.includes('totalTiles: milestoneBoardProgress.totalTiles'));
});

// 13. prefers-reduced-motion & responsive safe-area layout rules
check('13. prefers-reduced-motion uses simple opacity fade (no vertical motion) and safe-area insets are honored', () => {
  assert.ok(stampCss.includes('@media (prefers-reduced-motion: reduce)'));
  const reducedBlock = stampCss.match(/@keyframes gameplay-milestone-fade-reduced\s*\{([\s\S]*?)\n\}/);
  assert.ok(reducedBlock, 'Must define dedicated reduced-motion opacity fade keyframes');
  assert.ok(!reducedBlock[1].includes('translateY'), 'Reduced-motion keyframes must have zero vertical motion');
  assert.ok(stampCss.includes('env(safe-area-inset-left'), 'Stamp width must respect safe-area-inset-left');
  assert.ok(stampCss.includes('env(safe-area-inset-right'), 'Stamp width must respect safe-area-inset-right');
  assert.ok(stampCss.includes('1000ms'), 'Animation duration must stay ~1.0s (< 1.2s)');
});

console.log(`\nAll ${passed} milestone regression checks passed!`);
