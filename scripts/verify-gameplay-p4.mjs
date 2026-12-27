// Gameplay Project 4 automated verification suite:
// 1. Non-double-counting competitive timing parity across 1x, 2x, mid-run toggles & Final Harvest, while faster player decisions beat slower ones.
// 2. Strict pause / background / overlay clock freeze & Showdown 1x lock.
// 3. Deterministic 4-condition Final Harvest eligibility (blocks while columns remain, mystery/locked crates remain, sealed regions remain, or deadlock/booster risk exists; approves proven auto-clear).
// 4. Anti-rollback Puzzle Resume checkpointing (`src/runPersistence.ts`): per-tap save, restore exact moves/boosters/rescue/timing, reject tampered digest/schema/version mismatch & fail safe without touching `progress:v1`.
// 5. Additive `timingVersion` & `boardVersion` replay parity (v1 legacy vs v2 normalized) + duplicate reward commit protection + SQL migration contract.
// Usage: npm run gameplay:p4:verify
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
const persistMod = await loadTs('src/runPersistence.ts');
const replayMod = await loadTs('src/replayProof.ts');
const victoryMod = await loadTs('src/victoryCommit.ts');
const progMod = await loadTs('src/progress.ts');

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

console.log('Gameplay Project 4 Verification Suite');

/** Runs a solved pick list with scripted idle thinking pauses (ms) before each pick under a chosen speed profile. */
function runScriptedLevel(level, picks, decisionPausesMs, speedForPick, isShowdown = false) {
  let state = gameMod.createGame(level);
  let clock = gameMod.createCompetitiveClock(0, 0);
  let sawFinalHarvest = false;
  let totalWallMs = 0;

  let carryIdleMs = 0;

  for (let i = 0; i < picks.length; i += 1) {
    const speed = speedForPick(i);
    // Simulate real player thinking for exact `thinkMs` of idle time after simulation finishes
    // (subtracting any sub-frame idle tail already elapsed in the final simulation frame).
    const thinkMs = Math.max(0, (decisionPausesMs[i] ?? 0) - carryIdleMs);
    carryIdleMs = 0;
    if (thinkMs > 0 && clock.started) {
      let rem = thinkMs;
      while (rem > 0) {
        const dt = Math.min(20, rem);
        const adv = gameMod.advanceNormalizedClockAndSimulation(state, clock, dt, {
          speed,
          paused: false,
          isShowdown,
        });
        state = adv.state;
        clock = adv.clock;
        totalWallMs += dt;
        rem -= dt;
      }
    }

    // Commit tap
    state = gameMod.gameReducer(state, { type: 'SELECT', column: picks[i] });
    if (state.clockStarted && !clock.started) {
      clock = { ...clock, started: true };
    }

    // Advance simulation until idle (or complete) so next decision starts from identical board state
    let guard = 0;
    while (gameMod.hasActiveSimulationWork(state) && !gameMod.isComplete(state) && !gameMod.isJam(state) && guard < 12000) {
      const adv = gameMod.advanceNormalizedClockAndSimulation(state, clock, 20, {
        speed,
        paused: false,
        isShowdown,
      });
      state = adv.state;
      clock = adv.clock;
      carryIdleMs += adv.decisionMsAdded;
      if (clock.finalHarvestActive || adv.playbackSpeed === 3.5) {
        sawFinalHarvest = true;
      }
      totalWallMs += 20;
      guard += 1;
    }
  }

  return { state, clock, sawFinalHarvest, totalWallMs };
}

// ---------------------------------------------------------------------------
// 1. Competitive Timing Fairness: 1x vs 2x vs Mid-Run Toggle vs Final Harvest
// ---------------------------------------------------------------------------
check('Competitive timing gives identical clear times across 1x, 2x & mid-run toggles without double-counting, while faster decisions win', () => {
  const level = gameMod.LEVELS[1]; // madison-2 (quick, clean campaign level)
  const columns = gameMod.buildReversePeelQueue(level);
  const picks = gameMod.solveQueue(level, columns, 20000);
  assert.ok(picks && picks.length > 2, 'Expected valid booster-free picks for madison-2');

  // Deliberate 200ms decision pause before each subsequent tap
  const fastPauses = picks.map((_, idx) => (idx === 0 ? 0 : 200));
  const slowPauses = picks.map((_, idx) => (idx === 0 ? 0 : 800));

  const run1x = runScriptedLevel(level, picks, fastPauses, () => 1);
  const run2x = runScriptedLevel(level, picks, fastPauses, () => 2);
  const runToggle = runScriptedLevel(level, picks, fastPauses, (i) => (i % 2 === 0 ? 1 : 2));
  const runSlow = runScriptedLevel(level, picks, slowPauses, () => 2);

  assert.equal(gameMod.isComplete(run1x.state), true);
  assert.equal(gameMod.isComplete(run2x.state), true);
  assert.equal(gameMod.isComplete(runToggle.state), true);
  assert.equal(gameMod.isComplete(runSlow.state), true);

  // Visual wall-clock time is genuinely faster on 2x (pacing reward), while competitive time stays strictly equal!
  assert.ok(run2x.totalWallMs < run1x.totalWallMs, '2x visual playback must finish in less wall-clock time');
  assert.equal(
    Math.round(run1x.clock.competitiveTimeMs),
    Math.round(run2x.clock.competitiveTimeMs),
    '1x and 2x must produce identical competitiveTimeMs for identical decision timing',
  );
  assert.equal(
    Math.round(run1x.clock.competitiveTimeMs),
    Math.round(runToggle.clock.competitiveTimeMs),
    'Toggling 1x/2x mid-level must produce identical competitiveTimeMs',
  );
  assert.equal(run1x.clock.normalizedSimSteps, run2x.clock.normalizedSimSteps);
  assert.equal(run1x.sawFinalHarvest, true, 'Final Harvest should activate once final pick guarantees completion');

  // Faster strategic thinking produces strictly lower competitive time even when slower player uses 2x!
  const expectedDecisionDelta = (picks.length - 1) * (800 - 200);
  const actualDelta = Math.round(runSlow.clock.competitiveTimeMs - run1x.clock.competitiveTimeMs);
  assert.equal(
    actualDelta,
    expectedDecisionDelta,
    `Faster thinker advantage must match exact decision delta (${expectedDecisionDelta}ms), got ${actualDelta}ms`,
  );

  // Overlapping decision during active simulation does NOT double-count elapsed time
  let overlapState = gameMod.createGame(level);
  let overlapClock = gameMod.createCompetitiveClock(0, 0);
  overlapState = gameMod.gameReducer(overlapState, { type: 'SELECT', column: picks[0] });
  overlapClock = { ...overlapClock, started: true };
  const advActive = gameMod.advanceNormalizedClockAndSimulation(overlapState, overlapClock, 100, {
    speed: 1,
    paused: false,
  });
  assert.equal(advActive.stepsExecuted, 5);
  assert.equal(advActive.simMsAdded, 100);
  assert.equal(advActive.decisionMsAdded, 0, 'Active simulation frame must NOT double-count wall time as decision time');
  assert.equal(advActive.clock.competitiveTimeMs, 100);
});

// ---------------------------------------------------------------------------
// 2. Pause / Background Freeze & Showdown 1x Lock
// ---------------------------------------------------------------------------
check('Paused frames freeze competitiveTimeMs completely & Showdown locks visual playback to 1x (no Final Harvest)', () => {
  const level = gameMod.LEVELS[1];
  const columns = gameMod.buildReversePeelQueue(level);
  const picks = gameMod.solveQueue(level, columns, 20000);
  let state = gameMod.createGame(level);
  state = gameMod.gameReducer(state, { type: 'SELECT', column: picks[0] });
  const clock0 = gameMod.createCompetitiveClock(4200, 100);

  const pausedAdv = gameMod.advanceNormalizedClockAndSimulation(state, clock0, 15_000, {
    speed: 2,
    paused: true,
  });
  assert.equal(pausedAdv.clock.competitiveTimeMs, 4200, 'Paused/backgrounded time must be strictly excluded');
  assert.equal(pausedAdv.stepsExecuted, 0);
  assert.equal(pausedAdv.state, state);

  // Showdown mode strictly locks playbackMultiplier to 1x even when speed=2 & Final Harvest would be eligible
  assert.equal(gameMod.playbackMultiplier(2, true, true), 1);
  assert.equal(gameMod.playbackMultiplier(2, false, true), 1);
  const showdownRun = runScriptedLevel(level, picks, picks.map(() => 0), () => 2, true);
  assert.equal(showdownRun.sawFinalHarvest, false, 'Showdown must never trigger 3.5x Final Harvest');
});

// ---------------------------------------------------------------------------
// 3. Deterministic 4-Condition Final Harvest Gate
// ---------------------------------------------------------------------------
check('isFinalHarvestEligible strictly enforces all 4 deterministic safety conditions', () => {
  const level = gameMod.LEVELS[1];
  const columns = gameMod.buildReversePeelQueue(level);
  const picks = gameMod.solveQueue(level, columns, 20000);

  // Before any pick or while queue columns still have pieces: NEVER eligible
  let state = gameMod.createGame(level);
  assert.equal(gameMod.isFinalHarvestEligible(state), false, 'Initial board is not Final Harvest eligible');

  for (let i = 0; i < picks.length - 1; i += 1) {
    state = gameMod.gameReducer(state, { type: 'SELECT', column: picks[i] });
    assert.equal(
      gameMod.isFinalHarvestEligible(state),
      false,
      `Must not trigger Final Harvest while pieces remain in columns (pick ${i + 1}/${picks.length})`,
    );
    while (gameMod.hasActiveSimulationWork(state) && !gameMod.isComplete(state)) {
      state = gameMod.gameReducer(state, { type: 'STEP', steps: 1 });
    }
  }

  // Final pick empties all columns & leaves proven auto-completion -> eligible!
  state = gameMod.gameReducer(state, { type: 'SELECT', column: picks[picks.length - 1] });
  assert.equal(gameMod.isFinalHarvestEligible(state), true, 'Proven auto-clearing final state must trigger Final Harvest');

  // Injecting a mystery or locked flag on a slot immediately disqualifies Final Harvest
  const withMystery = {
    ...state,
    slots: state.slots.map((s, idx) => (idx === 0 ? { ...s, isMystery: true } : s)),
  };
  assert.equal(gameMod.isFinalHarvestEligible(withMystery), false, 'Mystery slot must block Final Harvest');

  const withLock = {
    ...state,
    slots: state.slots.map((s, idx) => (idx === 0 ? { ...s, lockKeyId: 'k1' } : s)),
  };
  assert.equal(gameMod.isFinalHarvestEligible(withLock), false, 'Key-locked slot must block Final Harvest');

  // Removing capacity so tiles cannot all be collected disqualifies Final Harvest
  const insufficient = {
    ...state,
    slots: state.slots.map((s) => ({ ...s, remainingCount: 0 })),
  };
  assert.equal(gameMod.isFinalHarvestEligible(insufficient), false, 'Insufficient remaining units must block Final Harvest');
});

// ---------------------------------------------------------------------------
// 4. Anti-Rollback Puzzle Resume Checkpoints & Corruption Fail-Safe
// ---------------------------------------------------------------------------
check('Puzzle Resume persists committed moves/boosters/timing & clears corrupted checkpoints without touching progress:v1', () => {
  globalThis.localStorage.clear();
  const baseProgress = progMod.defaultProgress();
  baseProgress.coins = 777;
  baseProgress.cleared = Array.from({ length: 13 }, (_, idx) => idx + 1);
  baseProgress.unlockedLevel = 14;
  progMod.saveProgress(baseProgress);

  const level = gameMod.LEVELS[1];
  let state = gameMod.createGame(level);
  const columns = gameMod.buildReversePeelQueue(level);
  const picks = gameMod.solveQueue(level, columns, 20000);
  state = gameMod.gameReducer(state, { type: 'SELECT', column: picks[0] });

  const saved = persistMod.saveActiveRunCheckpoint({
    mode: 'campaign',
    levelId: level.id,
    levelKey: level.key,
    boardVersion: 2,
    timingVersion: 2,
    status: 'active',
    usedBooster: true,
    usedRescue: false,
    boostersUsedCount: 1,
    dieselCommitted: false,
    normalizedElapsedMs: 12_340,
    speed: 2,
    gameStateSnapshot: state,
  });
  assert.ok(saved && saved.integrityDigest.length === 16, 'Expected valid signed checkpoint');

  // Round-trip restore preserves exact committed actionLog, booster consumption & timing
  const restored = persistMod.loadActiveRunCheckpoint({ mode: 'campaign', levelKey: level.key, boardVersion: 2 });
  assert.ok(restored, 'Valid checkpoint must restore cleanly');
  assert.equal(restored.normalizedElapsedMs, 12_340);
  assert.equal(restored.usedBooster, true);
  assert.equal(restored.boostersUsedCount, 1);
  assert.equal(restored.gameStateSnapshot.actionLog.length, state.actionLog.length);

  // Tampering with timing or booster flag triggers digest_mismatch and clears ONLY active-run key
  const tampered = { ...restored, normalizedElapsedMs: 100, usedBooster: false };
  globalThis.localStorage.setItem(persistMod.ACTIVE_RUN_STORAGE_KEY, JSON.stringify(tampered));
  const inspected = persistMod.inspectActiveRunCheckpoint();
  assert.equal(inspected.status, 'corrupted');
  assert.equal(inspected.reason, 'digest_mismatch');

  const loadedAfterTamper = persistMod.loadActiveRunCheckpoint();
  assert.equal(loadedAfterTamper, null, 'Tampered checkpoint must fail safe to null');
  assert.equal(globalThis.localStorage.getItem(persistMod.ACTIVE_RUN_STORAGE_KEY), null, 'Corrupted checkpoint cleared');

  // Campaign progress MUST remain 100% untouched!
  const afterProgress = progMod.loadProgress();
  assert.equal(afterProgress.coins, 777, 'Corrupted checkpoint must never wipe campaign coins');
  assert.equal(afterProgress.unlockedLevel, 14, 'Corrupted checkpoint must never reset campaign unlockedLevel');

  // Corrupted JSON also fails safe cleanly
  globalThis.localStorage.setItem(persistMod.ACTIVE_RUN_STORAGE_KEY, '{not-valid-json');
  assert.equal(persistMod.loadActiveRunCheckpoint(), null);
  assert.equal(globalThis.localStorage.getItem(persistMod.ACTIVE_RUN_STORAGE_KEY), null);
  assert.equal(progMod.loadProgress().unlockedLevel, 14);

  // Board version mismatch invalidates stale checkpoint cleanly
  persistMod.saveActiveRunCheckpoint({
    mode: 'campaign',
    levelId: level.id,
    levelKey: level.key,
    boardVersion: 1,
    timingVersion: 2,
    status: 'active',
    usedBooster: false,
    usedRescue: false,
    boostersUsedCount: 0,
    normalizedElapsedMs: 5000,
    speed: 1,
    gameStateSnapshot: state,
  });
  const mismatch = persistMod.loadActiveRunCheckpoint({ mode: 'campaign', levelKey: level.key, boardVersion: 2 });
  assert.equal(mismatch, null, 'Board version mismatch must not resume incompatible checkpoint');
  assert.equal(globalThis.localStorage.getItem(persistMod.ACTIVE_RUN_STORAGE_KEY), null);
});

// ---------------------------------------------------------------------------
// 5. Replay Proof Versioning (`timingVersion`, `boardVersion`), Duplicate Reward Guard & SQL Parity
// ---------------------------------------------------------------------------
check('Replay proofs preserve timingVersion/boardVersion, reject illegal tampering, prevent duplicate rewards & align with SQL migration', () => {
  globalThis.localStorage.clear();
  victoryMod.resetCommittedVictories();

  const level = gameMod.LEVELS[1];
  const columns = gameMod.buildReversePeelQueue(level);
  const picks = gameMod.solveQueue(level, columns, 20000);
  const run = runScriptedLevel(level, picks, picks.map(() => 0), () => 2);

  const proof = replayMod.buildReplayProof(run.state);
  assert.ok(proof, 'Completed run must build a valid ReplayProof');
  assert.equal(proof.timingVersion, 2, 'New runs must record timingVersion=2');
  assert.ok(proof.boardVersion === 1 || proof.boardVersion === 2);

  const verified = replayMod.verifyReplayProof(level, proof);
  assert.equal(verified.valid, true, `Expected valid replay proof, got: ${verified.reason}`);
  assert.equal(verified.timingVersion, 2);
  assert.equal(verified.usedBooster, false);

  // Unsupported timingVersion rejected
  const badVer = replayMod.verifyReplayProof(level, { ...proof, timingVersion: 99 });
  assert.equal(badVer.valid, false);

  // Duplicate victory commit guard prevents double-rewarding after resume/interruption
  const startProg = progMod.defaultProgress();
  const commitInput = {
    commitId: 'p4-idempotent-run-1',
    mode: 'campaign',
    level,
    breakdown: gameMod.scoreLevelClear(level, run.clock.competitiveTimeMs / 1000, false),
    activeWallMs: Math.round(run.clock.competitiveTimeMs),
    usedBooster: false,
    usedRescue: false,
    devFinished: false,
    proof,
    now: Date.parse('2026-12-26T12:00:00Z'),
  };
  const firstCommit = victoryMod.commitLevelVictoryIdempotent(startProg, commitInput);
  assert.equal(firstCommit.committed, true);
  assert.equal(firstCommit.duplicate, false);

  const dupCommit = victoryMod.commitLevelVictoryIdempotent(firstCommit.progress, commitInput);
  assert.equal(dupCommit.committed, false);
  assert.equal(dupCommit.duplicate, true);
  assert.equal(dupCommit.progress.coins, firstCommit.progress.coins);
  assert.equal(dupCommit.progress.popCans, firstCommit.progress.popCans);

  // Additive SQL migration & schema mirror + Edge Function parity
  const migPath = path.join(process.cwd(), 'supabase', 'migrations', '20261227000000_timing_and_board_versions.sql');
  assert.ok(fs.existsSync(migPath), 'Expected additive timing/board version migration');
  const migSql = fs.readFileSync(migPath, 'utf8');
  const schemaSql = fs.readFileSync(path.join(process.cwd(), 'supabase', 'schema.sql'), 'utf8');
  const edgeSrc = fs.readFileSync(path.join(process.cwd(), 'supabase', 'functions', 'award-xp', 'index.ts'), 'utf8');
  assert.ok(migSql.includes('timing_version') && migSql.includes('board_version'));
  assert.ok(schemaSql.includes('timing_version') && schemaSql.includes('board_version'));
  assert.ok(edgeSrc.includes('timing_version') && edgeSrc.includes('board_version'));
});

// ---------------------------------------------------------------------------
// 6. Measured Competitive Timing Evidence Across All 6 Scenarios (Phase 3 R3 Audit)
// ---------------------------------------------------------------------------
check('Measured timing evidence: 1x/2x idle, 1x/2x active, mixed-speed, Final Harvest, concurrent boundary, and replay/award-xp compatibility', () => {
  const level = gameMod.LEVELS[1];
  const columns = gameMod.buildReversePeelQueue(level);
  const picks = gameMod.solveQueue(level, columns, 20000);
  assert.ok(picks && picks.length > 2);

  // Scenario A: 1x idle vs 2x idle (5,000ms pure human thinking time after first tap, speed=1 vs speed=2)
  let idleState1 = gameMod.gameReducer(gameMod.createGame(level), { type: 'SELECT', column: picks[0] });
  let idleClock1 = gameMod.createCompetitiveClock(0, 0);
  idleClock1 = { ...idleClock1, started: true };
  // Drain first pick simulation to idle
  while (gameMod.hasActiveSimulationWork(idleState1)) {
    const a = gameMod.advanceNormalizedClockAndSimulation(idleState1, idleClock1, 20, { speed: 1, paused: false });
    idleState1 = a.state;
    idleClock1 = a.clock;
  }
  const baseMs = idleClock1.competitiveTimeMs;
  const idle1x = gameMod.advanceNormalizedClockAndSimulation(idleState1, idleClock1, 250, { speed: 1, paused: false });
  const idle2x = gameMod.advanceNormalizedClockAndSimulation(idleState1, idleClock1, 250, { speed: 2, paused: false });
  assert.equal(idle1x.decisionMsAdded, 250);
  assert.equal(idle2x.decisionMsAdded, 250, '2x speed MUST NOT multiply idle thinking time');
  assert.equal(idle1x.clock.competitiveTimeMs - baseMs, 250);
  assert.equal(idle2x.clock.competitiveTimeMs - baseMs, 250);

  // Scenario B & C & D: Full run comparison across 1x, 2x, mixed-speed (1x -> 2x -> 1x), and Final Harvest
  const pauses = picks.map((_, idx) => (idx === 0 ? 0 : 200));
  const run1x = runScriptedLevel(level, picks, pauses, () => 1);
  const run2x = runScriptedLevel(level, picks, pauses, () => 2);
  const runMixed = runScriptedLevel(level, picks, pauses, (i) => (i % 3 === 0 ? 1 : 2));
  const runShowdown1x = runScriptedLevel(level, picks, pauses, () => 2, true); // no Final Harvest (1x locked)

  const comp1x = Math.round(run1x.clock.competitiveTimeMs);
  const comp2x = Math.round(run2x.clock.competitiveTimeMs);
  const compMixed = Math.round(runMixed.clock.competitiveTimeMs);
  const compNoFH = Math.round(runShowdown1x.clock.competitiveTimeMs);

  assert.equal(comp1x, comp2x);
  assert.equal(comp1x, compMixed);
  assert.equal(comp1x, compNoFH, 'Final Harvest 3.5x visual sweep must produce identical 1x-normalized competitiveTimeMs');
  assert.ok(run2x.totalWallMs < run1x.totalWallMs);

  // Scenario E: Concurrent decision + simulation boundary split (mid-frame completion credits only unused idle fraction)
  // Find exact last step before idle
  let preIdle = gameMod.gameReducer(gameMod.createGame(level), { type: 'SELECT', column: picks[0] });
  let preClock = gameMod.createCompetitiveClock(0, 0);
  preClock = { ...preClock, started: true };
  let stepsToFinish = 0;
  while (gameMod.hasActiveSimulationWork(preIdle)) {
    const step = gameMod.advanceNormalizedClockAndSimulation(preIdle, preClock, 20, { speed: 1, paused: false });
    preIdle = step.state;
    preClock = step.clock;
    stepsToFinish += step.stepsExecuted;
  }
  assert.ok(stepsToFinish >= 2);
  // Replay up to stepsToFinish - 1 steps, then advance one 50ms frame at 2x (need 1 sim step = 10ms wall at 2x -> 40ms idle remaining!)
  let boundaryState = gameMod.gameReducer(gameMod.createGame(level), { type: 'SELECT', column: picks[0] });
  let boundaryClock = gameMod.createCompetitiveClock(0, 0);
  boundaryClock = { ...boundaryClock, started: true };
  for (let s = 0; s < stepsToFinish - 1; s += 1) {
    const step = gameMod.advanceNormalizedClockAndSimulation(boundaryState, boundaryClock, 20, { speed: 1, paused: false });
    boundaryState = step.state;
    boundaryClock = step.clock;
  }
  const splitAdv = gameMod.advanceNormalizedClockAndSimulation(boundaryState, boundaryClock, 50, { speed: 2, paused: false });
  assert.equal(splitAdv.stepsExecuted, 1);
  assert.equal(splitAdv.simMsAdded, 20);
  assert.equal(splitAdv.decisionMsAdded, 40, 'Unused idle fraction (50ms - 10ms) must be credited without double-counting');

  // Scenario F: verifyReplayProof & award-xp physical floor compatibility
  const proof2x = replayMod.buildReplayProof(run2x.state);
  const verified2x = replayMod.verifyReplayProof(level, proof2x);
  assert.equal(verified2x.valid, true);
  const minNormalizedSec = Math.floor((proof2x.totalSteps * 20) / 1000) - 1;
  const clearSeconds = Math.round(comp2x / 1000);
  assert.ok(clearSeconds >= minNormalizedSec, 'clearSeconds must satisfy award-xp timingVersion=2 floor');
  assert.ok(comp2x >= proof2x.totalSteps * 19, 'clearMs must satisfy award-xp daily_clean_times floor');

  // Also measure Level 1 (madison-1) to document why ~100s at 2x displays ~3:20
  const lv1 = gameMod.LEVELS[0];
  const lv1Cols = gameMod.buildReversePeelQueue(lv1);
  const lv1Picks = gameMod.solveQueue(lv1, lv1Cols, 30000);
  assert.ok(lv1Picks && lv1Picks.length > 0);
  const lv1_2x = runScriptedLevel(lv1, lv1Picks, lv1Picks.map(() => 0), () => 2);

  console.log(
    `    Measured Timing (${level.key}): idle1x=${idle1x.decisionMsAdded}ms idle2x=${idle2x.decisionMsAdded}ms | ` +
      `comp1x=${comp1x}ms (wall=${run1x.totalWallMs}ms) comp2x=${comp2x}ms (wall=${run2x.totalWallMs}ms) ` +
      `compMixed=${compMixed}ms compNoFH=${compNoFH}ms | splitSim=${splitAdv.simMsAdded}ms+idle=${splitAdv.decisionMsAdded}ms`,
  );
  console.log(
    `    Measured Baseline (${lv1.key}): realWall2x=${lv1_2x.totalWallMs}ms (~${Math.round(lv1_2x.totalWallMs / 1000)}s) -> ` +
      `normalizedComp=${Math.round(lv1_2x.clock.competitiveTimeMs)}ms (~${Math.round(lv1_2x.clock.competitiveTimeMs / 1000)}s, ` +
      `steps=${lv1_2x.clock.normalizedSimSteps})`,
  );
});

// ---------------------------------------------------------------------------
// 7. Production Billing Guard Verification (Phase 3 R3)
// ---------------------------------------------------------------------------
await checkAsync('Production web build blocks simulated Clean Water Pass purchases, restore, and stored mock bypass', async () => {
  globalThis.localStorage.clear();
  // Seed a stale dev mock entry in localStorage to ensure production ignores it
  globalThis.localStorage.setItem(
    'postcards-from-the-midwest:billing:dev_supporter_pass',
    JSON.stringify({ active: true, plan: 'yearly', updatedAt: new Date().toISOString() }),
  );
  const billingMod = await loadTs('src/billing.ts');
  assert.equal(billingMod.isBillingSimulated(), false);
  assert.equal(await billingMod.checkSupporterPass(), false);
  assert.equal(billingMod.setDevMockSupporterPass(true, 'monthly'), false);

  const offerings = await billingMod.getPassOfferings();
  assert.equal(offerings.isLiveStore, false);
  assert.equal(offerings.isDevMock, false);
  assert.equal(offerings.monthly.available, false);
  assert.equal(offerings.yearly.available, false);

  const buyRes = await billingMod.purchasePass('monthly');
  assert.equal(buyRes.status, 'unavailable');
  assert.equal(buyRes.active, false);

  const restoreRes = await billingMod.restorePurchases();
  assert.equal(restoreRes.status, 'unavailable');
  assert.equal(restoreRes.active, false);
});

console.log(`\nALL ${passed} GAMEPLAY PROJECT 4 VERIFICATION CHECKS PASSED!`);
