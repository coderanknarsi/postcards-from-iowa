// Gameplay Project 8 automated verification suite (Frozen Tiles — 1 Raccoon Unit Per Hit):
// 1. 100-level Frozen Tile schedule (0 in Lv 1–60, pure intro Lv 63–64, combined Lv 71–100, 0 on finales/Easy openers)
//    & descriptive 100-level campaign distribution reporting (no mandatory percentage-quota constraint).
// 2. LOCKED 2-unit capacity conservation (`units(C) === normal(C) + 2 * frozen(C)`) + real-engine solvability across ALL Frozen levels.
// 3. Exact 2-hit mechanics (`frostHealth: 2 -> 1 -> 0`), single-tick no-double-claim, and `crackedFrost` return state.
// 4. Accurate 2-unit HUD, postage-stamp progress border (`computeBoardProgress`), failure `% collected` (`analyzeLossState`),
//    and `isFinalHarvestEligible` 2-unit gating.
// 5. `CLEAR_COLOR` booster consistency, Puzzle Resume `frostHealth: 2 | 1` persistence & corruption rejection, and ReplayProof parity.
// 6. Frozen Iowa seasonal collection overlay compatibility & visual/audio/onboarding polish.
// Usage: npm run gameplay:p8:verify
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

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
  };
}

globalThis.localStorage = makeMemoryStorage();

const gameMod = await loadTs('src/game.ts');
const diffMod = await loadTs('src/levelDifficulty.ts');
const lossMod = await loadTs('src/lossDiagnosis.ts');
const boardMod = await loadTs('src/BoardRenderer.tsx');
const persistMod = await loadTs('src/runPersistence.ts');
const replayMod = await loadTs('src/replayProof.ts');
const seasonalMod = await loadTs('src/seasonalCollections.ts');

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${label}`);
}

console.log('Gameplay Project 8 Verification Suite');

// ---------------------------------------------------------------------------
// 1. 100-Level Frozen Schedule & Descriptive Campaign Distribution
// ---------------------------------------------------------------------------
check('Frozen Tiles honor 100-level schedule (0 in Lv 1-60, pure intro Lv 63-64, combined Lv 71-100, 0 on finales/Easy openers)', () => {
  const frozenLevels = [];
  for (const lvl of gameMod.LEVELS) {
    const fCount = lvl.campaignLayout?.frozen?.length ?? 0;
    if (lvl.id <= 60) {
      assert.equal(fCount, 0, `Level ${lvl.id} (${lvl.key}) in Lv 1–60 must have 0 Frozen Tiles`);
    }
    if (lvl.chapterStep === 1 || lvl.chapterStep === 2 || lvl.chapterStep === 5 || lvl.chapterStep === 10) {
      assert.equal(fCount, 0, `Level ${lvl.id} (${lvl.key}, step ${lvl.chapterStep}) must not carry Frozen Tiles`);
    }
    if (fCount > 0) frozenLevels.push({ lvl, fCount });
  }

  assert.ok(frozenLevels.length >= 8, `Expected >= 8 Frozen Tile campaign levels, got ${frozenLevels.length}`);

  // First Frozen level (Lv 63) must be a pure single-mechanic intro
  const firstIntro = frozenLevels[0].lvl;
  assert.equal(firstIntro.id, 63, `Expected first Frozen Tiles intro at Level 63, got ${firstIntro.id}`);
  assert.ok(!firstIntro.campaignLayout.keys?.length, 'Frozen intro must not stack Key & Lock');
  assert.ok(!firstIntro.campaignLayout.pollination, 'Frozen intro must not stack Pollination');
  assert.equal(
    gameMod.buildReversePeelQueue(firstIntro).flat().filter((b) => b.isMystery).length,
    0,
    'Frozen intro must not stack Mystery Baskets',
  );

  // Log campaign mechanic breakdown informatively (no mandatory percentage-based quotas)
  const categories = gameMod.LEVELS.map((lvl) =>
    diffMod.classifyLevelMechanicCategory(lvl, gameMod.buildReversePeelQueue(lvl)),
  );
  const dist = diffMod.summarizeCampaignDistribution(categories);
  assert.equal(dist.total, 100);
  assert.equal(dist.countyFinale, 10, '10 chapters must each have a County Finale');
  assert.equal(
    dist.traditional + dist.singleMechanic + dist.combinedMechanics + dist.countyFinale,
    100,
  );
  console.log(
    `    Campaign distribution (descriptive): traditional ${dist.traditionalPct}%, single ${dist.singleMechanicPct}%, combined ${dist.combinedMechanicsPct}%, finales ${dist.countyFinalePct}%`,
  );
});

// ---------------------------------------------------------------------------
// 2. LOCKED 2-Unit Capacity Conservation & Campaign Solvability
// ---------------------------------------------------------------------------
check('Every Frozen Tile campaign level conserves exact 2-unit capacity (normal + 2*frozen) and replays cleanly in real engine', () => {
  for (const lvl of gameMod.LEVELS) {
    if (!lvl.campaignLayout?.frozen?.length) continue;
    const init = gameMod.createGame(lvl);
    const cols = init.columns;
    const expected = new Map();
    let frozenTilesOnBoard = 0;
    for (const row of init.board) {
      for (const tile of row) {
        if (tile.state === 'EMPTY') continue;
        if (tile.frostHealth === 2) frozenTilesOnBoard += 1;
        expected.set(tile.colorId, (expected.get(tile.colorId) ?? 0) + gameMod.tileWorkUnits(tile));
      }
    }
    assert.ok(frozenTilesOnBoard > 0, `${lvl.key} must have active frostHealth=2 tiles on board`);

    const supplied = new Map();
    for (const blk of cols.flat()) {
      supplied.set(blk.colorId, (supplied.get(blk.colorId) ?? 0) + blk.count);
    }
    assert.deepEqual(supplied, expected, `2-unit Frozen Tile supply conservation mismatch on ${lvl.key}`);

    const solved = gameMod.solveQueueDetailed(lvl, cols, 20000);
    assert.equal(solved.status, 'solved_booster_free', `${lvl.key} must solve booster-free`);
    const replayed = gameMod.replaySettledPicks(lvl, cols, solved.picks);
    assert.ok(replayed && gameMod.isComplete(replayed), `${lvl.key} must replay cleanly in real engine`);
    const human = gameMod.solveQueueHumanInfo(lvl, cols, 20000);
    assert.equal(human.status, 'human_solvable', `${lvl.key} must remain human_solvable`);
    const keyGraph = gameMod.validateKeyLockGraph(lvl, cols, 4000);
    assert.equal(keyGraph.valid, true, `${lvl.key} Key & Lock graph must remain valid`);
  }
});

// ---------------------------------------------------------------------------
// 3. Exact 2-Hit Frozen Mechanics & No-Double-Claim Invariant
// ---------------------------------------------------------------------------
check('Frozen tile consumes exactly 1 raccoon unit to crack (2->1, stays SOLID) and 1 unit to collect (1->0, EMPTY) with zero same-tick double-claim', () => {
  const oneTileFrozenLevel = {
    ...gameMod.LEVELS[0],
    id: 99801,
    key: 'test-frozen-single',
    board: [
      [0, 0, 0],
      [0, 1, 0],
      [0, 0, 0],
    ],
    palette: { 1: '#e63946' },
    campaignLayout: { frozen: [{ x: 1, y: 1 }] },
  };

  // (a) With ONLY 1 unit, frost cracks 2 -> 1 and board does NOT clear!
  const base1 = gameMod.createGame({ ...oneTileFrozenLevel, campaignLayout: {} });
  const boardFrozen = base1.board.map((row, r) =>
    row.map((tile, c) => (r === 1 && c === 1 ? { ...tile, frostHealth: 2 } : tile)),
  );
  let state1 = {
    ...base1,
    customLevel: oneTileFrozenLevel,
    board: boardFrozen,
    columns: [[{ id: 'u1', colorId: 1, count: 1, isMystery: false }]],
  };
  state1 = gameMod.gameReducer(state1, { type: 'SELECT', column: 0 });
  let sawCrackedReturn = false;
  for (let i = 0; i < 400 && (state1.collectors.length > 0 || state1.slots.some((s) => s.status === 'SPAWNING')); i += 1) {
    state1 = gameMod.gameReducer(state1, { type: 'STEP', steps: 1 });
    if (state1.collectors.some((c) => c.phase === 'returning' && c.crackedFrost)) {
      sawCrackedReturn = true;
    }
  }
  assert.equal(sawCrackedReturn, true, 'First hit collector must mark crackedFrost=true while returning');
  assert.equal(state1.board[1][1].state, 'SOLID', '1 unit must leave frozen tile SOLID (cracked, not EMPTY)');
  assert.equal(state1.board[1][1].frostHealth, 1, '1 unit must reduce frostHealth strictly from 2 to 1');
  assert.equal(gameMod.isComplete(state1), false, '1 unit must never clear a 2-hit frozen tile');

  // (b) With 2 units, tile is reserved by raccoon #1 (zero same-tick double-claim), cracked to 1, then collected by raccoon #2!
  let state2 = {
    ...base1,
    customLevel: oneTileFrozenLevel,
    board: boardFrozen,
    columns: [[{ id: 'u2', colorId: 1, count: 2, isMystery: false }]],
  };
  state2 = gameMod.gameReducer(state2, { type: 'SELECT', column: 0 });
  // Step 1 spawns ONLY 1 raccoon (reserving the tile so a 2nd cannot double-claim on the same tick)
  state2 = gameMod.gameReducer(state2, { type: 'STEP', steps: 1 });
  assert.equal(state2.collectors.length, 1, 'Only 1 raccoon may claim an intact frozen tile on the same tick');
  assert.equal(state2.board[1][1].state, 'RESERVED');

  let sawHealth1 = false;
  for (let i = 0; i < 600 && !gameMod.isComplete(state2); i += 1) {
    state2 = gameMod.gameReducer(state2, { type: 'STEP', steps: 1 });
    if (state2.board[1][1].frostHealth === 1 && state2.board[1][1].state === 'SOLID') {
      sawHealth1 = true;
    }
  }
  assert.equal(sawHealth1, true, 'Tile must transition cleanly through frostHealth=1 SOLID between hit 1 and hit 2');
  assert.equal(gameMod.isComplete(state2), true, 'Exact 2 raccoon units must clear the frozen tile completely');
});

// ---------------------------------------------------------------------------
// 4. HUD, Progress Border, Loss Diagnosis & Final Harvest 2-Unit Accuracy
// ---------------------------------------------------------------------------
check('Progress border, HUD work units, failure % collected & Final Harvest strictly enforce 2-unit Frozen Tile accounting', () => {
  const oneTileFrozenLevel = {
    ...gameMod.LEVELS[0],
    id: 99802,
    key: 'test-frozen-hud',
    board: [
      [0, 0, 0],
      [0, 1, 0],
      [0, 0, 0],
    ],
    palette: { 1: '#e63946' },
    campaignLayout: { frozen: [{ x: 1, y: 1 }] },
  };
  const base = gameMod.createGame({ ...oneTileFrozenLevel, campaignLayout: {} });
  const boardIntact = base.board.map((row, r) =>
    row.map((tile, c) => (r === 1 && c === 1 ? { ...tile, frostHealth: 2 } : tile)),
  );
  const boardCracked = base.board.map((row, r) =>
    row.map((tile, c) => (r === 1 && c === 1 ? { ...tile, frostHealth: 1 } : tile)),
  );

  const intactState = { ...base, customLevel: oneTileFrozenLevel, board: boardIntact, columns: [] };
  const crackedState = { ...base, customLevel: oneTileFrozenLevel, board: boardCracked, columns: [] };

  assert.equal(gameMod.totalRemainingWorkUnits(intactState.board), 2);
  assert.equal(gameMod.totalRemainingWorkUnits(crackedState.board), 1);

  const progIntact = boardMod.computeBoardProgress(intactState);
  const progCracked = boardMod.computeBoardProgress(crackedState);
  assert.equal(progIntact.totalUnits, 2);
  assert.equal(progIntact.remainingUnits, 2);
  assert.equal(progIntact.percent, 0);
  assert.equal(progCracked.remainingUnits, 1);
  assert.equal(progCracked.percent, 50, 'Cracking frost must smoothly advance progress border to 50% without stall/jump');

  const lossCracked = lossMod.analyzeLossState(crackedState);
  assert.equal(lossCracked.pctCollected, 50, 'Failure screen % collected must credit cracked frost accurately');

  // Final Harvest gate: 1 unit for 1 intact frozen tile -> FALSE; 2 units -> TRUE!
  const fhUnderfunded = {
    ...intactState,
    clockStarted: true,
    slots: [{ id: 's1', colorId: 1, count: 1, remainingCount: 1, isMystery: false, boxIndex: 0, status: 'SPAWNING' }],
  };
  const fhFunded = {
    ...intactState,
    clockStarted: true,
    slots: [{ id: 's2', colorId: 1, count: 2, remainingCount: 2, isMystery: false, boxIndex: 0, status: 'SPAWNING' }],
  };
  assert.equal(gameMod.isFinalHarvestEligible(fhUnderfunded), false, 'Final Harvest MUST return false when only 1 unit covers a 2-hit frozen tile');
  assert.equal(gameMod.isFinalHarvestEligible(fhFunded), true, 'Final Harvest must trigger once 2 units cover both frost crack and collection');
});

// ---------------------------------------------------------------------------
// 5. CLEAR_COLOR Booster, Puzzle Resume Persistence & ReplayProof Determinism
// ---------------------------------------------------------------------------
check('CLEAR_COLOR clears frozen tiles cleanly, Puzzle Resume preserves frostHealth (2|1) & rejects tampered frostHealth, and ReplayProof verifies Frozen levels', () => {
  const lv63 = gameMod.LEVELS[62]; // Level 63: pure Frozen Tiles intro
  const cols63 = gameMod.buildReversePeelQueue(lv63);
  const start63 = gameMod.createGame(lv63);

  // CLEAR_COLOR on a color that has frozen tiles removes both intact frozen tiles and all tray blocks of that color
  const frozenTile = start63.board.flat().find((t) => t.frostHealth === 2);
  assert.ok(frozenTile, 'Level 63 must have frostHealth=2 tiles');
  const clearedColor = gameMod.gameReducer(start63, { type: 'CLEAR_COLOR', colorId: frozenTile.colorId });
  assert.equal(
    clearedColor.board.flat().filter((t) => t.colorId === frozenTile.colorId && t.state !== 'EMPTY').length,
    0,
    'CLEAR_COLOR must clear all intact/cracked frozen tiles of target color',
  );
  assert.equal(
    clearedColor.columns.flat().filter((b) => b.colorId === frozenTile.colorId).length,
    0,
    'CLEAR_COLOR must remove all tray supply blocks of target color',
  );

  // Replay Level 63 to capture a mid-game state with cracked frost (`frostHealth === 1`) for Puzzle Resume test
  const picks63 = gameMod.solveQueue(lv63, cols63, 20000);
  assert.ok(picks63 && picks63.length > 0);
  let midFrostState = null;
  const finished63 = gameMod.replaySettledPicks(lv63, cols63, picks63, (st) => {
    if (!midFrostState && !gameMod.isComplete(st) && st.board.flat().some((t) => t.frostHealth === 1)) {
      midFrostState = st;
    }
  });
  assert.ok(finished63 && gameMod.isComplete(finished63));
  const snapshotToSave = midFrostState ?? start63;
  const saved = persistMod.saveActiveRunCheckpoint({
    mode: 'campaign',
    levelId: lv63.id,
    levelKey: lv63.key,
    boardVersion: 2,
    timingVersion: 2,
    status: 'active',
    usedBooster: false,
    usedRescue: false,
    boostersUsedCount: 0,
    normalizedElapsedMs: 3100,
    speed: 1,
    gameStateSnapshot: snapshotToSave,
  });
  assert.ok(saved);
  const reloaded = persistMod.loadActiveRunCheckpoint({ mode: 'campaign', levelKey: lv63.key, boardVersion: 2 });
  assert.ok(reloaded);
  assert.deepEqual(
    reloaded.gameStateSnapshot.board.map((row) => row.map((t) => t.frostHealth ?? 0)),
    snapshotToSave.board.map((row) => row.map((t) => t.frostHealth ?? 0)),
    'Puzzle Resume must preserve exact frostHealth (2 | 1 | 0) per tile',
  );

  // Corrupted frostHealth (e.g. 99) must fail validation cleanly
  const tampered = JSON.parse(JSON.stringify(saved));
  tampered.gameStateSnapshot.board[0][0].frostHealth = 99;
  const tamperedRes = persistMod.validateActiveRunCheckpoint(tampered);
  assert.equal(tamperedRes.ok, false, 'Tampered frostHealth checkpoint must be rejected');
  persistMod.clearActiveRunCheckpoint();

  // ReplayProof determinism on Level 63 (pure Frozen) and Level 97 (Mastery: Key & Lock + Mystery + Frozen)
  const proof63 = replayMod.buildReplayProof(finished63);
  assert.ok(proof63);
  const ver63 = replayMod.verifyReplayProof(lv63, proof63);
  assert.equal(ver63.valid, true, `Level 63 ReplayProof must verify: ${ver63.reason ?? 'ok'}`);

  const lv97 = gameMod.LEVELS[96]; // Level 97: mastery combination
  const cols97 = gameMod.buildReversePeelQueue(lv97);
  const picks97 = gameMod.solveQueue(lv97, cols97, 20000);
  assert.ok(picks97 && picks97.length > 0);
  const finished97 = gameMod.replaySettledPicks(lv97, cols97, picks97);
  assert.ok(finished97 && gameMod.isComplete(finished97));
  const proof97 = replayMod.buildReplayProof(finished97);
  const ver97 = replayMod.verifyReplayProof(lv97, proof97);
  assert.equal(ver97.valid, true, `Level 97 mastery ReplayProof must verify: ${ver97.reason ?? 'ok'}`);
});

// ---------------------------------------------------------------------------
// 6. Frozen Iowa Seasonal Compatibility & Visual/Onboarding Polish
// ---------------------------------------------------------------------------
check('Frozen Iowa seasonal overlay integrates cleanly AND frost visuals, sound & single non-blocking tooltip exist cleanly', () => {
  const seasonalFrozen = seasonalMod.applyFrozenIowaOverlay(gameMod.LEVELS[0], 12);
  assert.ok((seasonalFrozen.campaignLayout?.frozen?.length ?? 0) >= 6, 'applyFrozenIowaOverlay must attach frost cluster');
  const sCols = gameMod.buildReversePeelQueue(seasonalFrozen);
  const sSolved = gameMod.solveQueueDetailed(seasonalFrozen, sCols, 20000);
  assert.equal(sSolved.status, 'solved_booster_free', 'Frozen Iowa seasonal board must solve booster-free');
  const sReplayed = gameMod.replaySettledPicks(seasonalFrozen, sCols, sSolved.picks);
  assert.ok(sReplayed && gameMod.isComplete(sReplayed), 'Frozen Iowa seasonal board must replay cleanly');

  const boardRenderer = fs.readFileSync(path.join(process.cwd(), 'src', 'BoardRenderer.tsx'), 'utf8');
  const sfxSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'sfx.ts'), 'utf8');
  const gameApp = fs.readFileSync(path.join(process.cwd(), 'src', 'GameApp.tsx'), 'utf8');

  assert.ok(boardRenderer.includes('tile.frostHealth === 2'), 'BoardRenderer must render intact frost state');
  assert.ok(boardRenderer.includes('tile.frostHealth === 1'), 'BoardRenderer must render cracked frost state');
  assert.ok(boardRenderer.includes('sfx.playFrostCrack()'), 'BoardRenderer must trigger crisp frost crack audio');
  assert.ok(sfxSrc.includes('export function playFrostCrack'), 'sfx.ts must export playFrostCrack');
  assert.ok(gameApp.includes("id: 'frozen-tile'"), 'GameApp must include single non-blocking Frozen Tiles onboarding tip');
});

console.log(`\nALL ${passed} GAMEPLAY PROJECT 8 VERIFICATION CHECKS PASSED!`);
