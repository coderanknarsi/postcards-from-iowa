// Gameplay Project 6 automated verification suite (Mystery Baskets & Human-Solvable Verification):
// 1. 100-level placement schedule: 0 Mystery Baskets in Lv 1–20, introduced in Lv 21–30 (single-mechanic),
//    ramped in Lv 31–40, 0 on Easy openers / Step 5 Recovery / Step 10 County Finales.
// 2. Uncover-to-row-0 reveal trigger: Mystery Baskets spawn only at row >= 1 and reveal (`isMystery: false`)
//    the instant the blocking piece ahead clears, while deeper baskets stay hidden.
// 3. Human-information solvability: 100% of Mystery Basket campaign levels pass `solveQueueHumanInfo` with
//    zero blind-guess traps, AND an adversarial behind-blocker blind-dig trap is caught as `blind_guess_risk`.
// 4. Puzzle Resume persistence: revealed/hidden Mystery Basket states persist across checkpoints (no peek/rollback).
// 5. Final Harvest gating, booster (`SHUFFLE`, `CLEAR_COLOR`) compatibility, and deterministic `ReplayProof` parity.
// 6. Woven basket visuals, restrained reveal animation (`prefers-reduced-motion`), and single non-blocking tooltip.
// Usage: npm run gameplay:p6:verify
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildSync } from 'esbuild';

const envDefines = {
  'import.meta.env.DEV': 'false',
  'import.meta.env.MODE': '"production"',
  'import.meta.env.BASE_URL': '"/"',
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
const persistMod = await loadTs('src/runPersistence.ts');
const replayMod = await loadTs('src/replayProof.ts');

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${label}`);
}

console.log('Gameplay Project 6 Verification Suite');

// ---------------------------------------------------------------------------
// 1. 100-Level Mystery Basket Placement Schedule
// ---------------------------------------------------------------------------
check('Mystery Basket placement honors 100-level schedule (0 in Lv 1-20, intro Lv 21-30, ramped Lv 31-40, 0 on finales/recovery)', () => {
  const mysteryLevels = [];
  for (const lvl of gameMod.LEVELS) {
    const cols = gameMod.buildReversePeelQueue(lvl);
    const mCount = cols.flat().filter((b) => b.isMystery).length;
    // No Mystery Basket may ever start uncovered at row 0
    for (const col of cols) {
      if (col[0]) {
        assert.equal(col[0].isMystery, false, `${lvl.key} must not spawn an unrevealed Mystery Basket at row 0`);
      }
    }
    if (lvl.id <= 20) {
      assert.equal(mCount, 0, `Level ${lvl.id} (${lvl.key}) in Lv 1–20 must have 0 Mystery Baskets`);
    }
    if (lvl.chapterStep === 1 || lvl.chapterStep === 2 || lvl.chapterStep === 5 || lvl.chapterStep === 10) {
      assert.equal(mCount, 0, `Level ${lvl.id} (${lvl.key}, step ${lvl.chapterStep}) must not carry Mystery Baskets`);
    }
    if (mCount > 0) mysteryLevels.push({ lvl, mCount });
  }

  const introBand = mysteryLevels.filter(({ lvl }) => lvl.id >= 21 && lvl.id <= 30);
  const rampBand = mysteryLevels.filter(({ lvl }) => lvl.id >= 31 && lvl.id <= 40);
  assert.ok(introBand.length >= 2, `Expected >= 2 Mystery Basket intro levels in Lv 21–30, got ${introBand.length}`);
  assert.ok(rampBand.length >= 2, `Expected >= 2 Mystery Basket ramp levels in Lv 31–40, got ${rampBand.length}`);

  // First Mystery Basket level (Lv 23) must be pure single-mechanic (no keys, no pollination, no hitches, no frozen)
  const firstIntro = introBand[0].lvl;
  assert.equal(firstIntro.id, 23, `Expected first Mystery Basket intro at Level 23, got ${firstIntro.id}`);
  assert.ok(!firstIntro.campaignLayout?.keys?.length, 'Mystery Basket intro must not stack Key & Lock');
  assert.ok(!firstIntro.campaignLayout?.pollination, 'Mystery Basket intro must not stack Pollination');
  assert.ok(!firstIntro.campaignLayout?.frozen?.length, 'Mystery Basket intro must not stack Frozen Tiles');
  assert.equal(firstIntro.difficulty.hitchPairs ?? 0, 0, 'Mystery Basket intro must not stack Hitched Pairs');
});

// ---------------------------------------------------------------------------
// 2. Uncover-to-Row-0 Reveal Trigger
// ---------------------------------------------------------------------------
check('Uncovering a covered Mystery Basket to row 0 immediately reveals its true color while deeper baskets stay hidden', () => {
  const synthLevel = {
    ...gameMod.LEVELS[0],
    id: 99601,
    key: 'test-mystery-reveal',
    board: [
      [1, 1, 1],
      [1, 2, 1],
      [1, 1, 1],
    ],
    palette: { 1: '#e63946', 2: '#2a9d8f' },
    campaignLayout: {},
  };
  const state0 = {
    ...gameMod.createGame(synthLevel),
    columns: [
      [
        { id: 'front-1', colorId: 1, count: 4, isMystery: false },
        { id: 'mid-mystery', colorId: 1, count: 4, isMystery: true },
        { id: 'deep-mystery', colorId: 2, count: 1, isMystery: true },
      ],
      [
        { id: 'other-front', colorId: 2, count: 1, isMystery: false },
        { id: 'other-mystery', colorId: 1, count: 1, isMystery: true },
      ],
    ],
  };

  const state1 = gameMod.gameReducer(state0, { type: 'SELECT', column: 0 });
  assert.equal(state1.columns[0][0].id, 'mid-mystery');
  assert.equal(state1.columns[0][0].isMystery, false, 'Newly uncovered row-0 Mystery Basket must reveal immediately');
  assert.equal(state1.columns[0][1].id, 'deep-mystery');
  assert.equal(state1.columns[0][1].isMystery, true, 'Covered row-1 Mystery Basket must stay hidden');
  assert.equal(state1.columns[1][1].isMystery, true, 'Mystery Basket in untouched column must stay hidden');
});

// ---------------------------------------------------------------------------
// 3. Human-Information Solvability (Campaign + Adversarial Blind-Dig Rejection)
// ---------------------------------------------------------------------------
check('All Mystery Basket campaign levels pass human-information solver AND behind-blocker blind-dig traps are rejected', () => {
  let checkedMysteryLevels = 0;
  for (const lvl of gameMod.LEVELS) {
    const cols = gameMod.buildReversePeelQueue(lvl);
    if (!cols.some((col) => col.some((b) => b.isMystery))) continue;
    checkedMysteryLevels += 1;
    const mathRes = gameMod.solveQueueDetailed(lvl, cols, 20000);
    assert.equal(mathRes.status, 'solved_booster_free', `${lvl.key} must be booster-free solvable`);
    const replayed = gameMod.replaySettledPicks(lvl, cols, mathRes.picks);
    assert.ok(replayed && gameMod.isComplete(replayed), `${lvl.key} must replay cleanly in real engine`);
    const humanRes = gameMod.solveQueueHumanInfo(lvl, cols, 20000);
    assert.equal(
      humanRes.status,
      'human_solvable',
      `${lvl.key} must pass human-information solver without blind-guess deadlock (got ${humanRes.status})`,
    );
  }
  assert.ok(checkedMysteryLevels >= 10, `Expected >= 10 Mystery Basket campaign levels, got ${checkedMysteryLevels}`);

  // Adversarial behind-blocker blind-dig trap:
  // 3x3 board with 8 outer Color 1 tiles and 1 buried inner Color 2 tile.
  // All 5 columns start with identical non-matching Color 2 front pieces (count=1) covering `?` Mystery Baskets:
  //   - Col 0 hides Color 1 (count=8) -> wins immediately after spending 1 slot!
  //   - Cols 1..4 hide dead Color 3 (count=1) -> picking all 4 wrong blind digs + 1 more fills all 5 slots -> fatal deadlock!
  const blindDigLevel = {
    id: 99602,
    key: 'test-blind-dig-trap',
    name: 'Test Blind Dig Trap',
    location: 'Iowa',
    county: 'Madison County',
    history: 'Unit test level',
    palette: { 1: '#e63946', 2: '#1d3557', 3: '#f4a261' },
    board: [
      [1, 1, 1],
      [1, 2, 1],
      [1, 1, 1],
    ],
    chapter: 0,
    chapterStep: 3,
    postcard: false,
    difficulty: { ...gameMod.LEVELS[0].difficulty, columns: 6, seed: 2 },
  };
  const blindDigCols = [
    [
      { id: 'd0-front', colorId: 2, count: 1, isMystery: false },
      { id: 'd0-m', colorId: 1, count: 8, isMystery: true },
    ],
    [
      { id: 'd1-front', colorId: 2, count: 1, isMystery: false },
      { id: 'd1-m', colorId: 3, count: 1, isMystery: true },
    ],
    [
      { id: 'd2-front', colorId: 2, count: 1, isMystery: false },
      { id: 'd2-m', colorId: 3, count: 1, isMystery: true },
    ],
    [
      { id: 'd3-front', colorId: 2, count: 1, isMystery: false },
      { id: 'd3-m', colorId: 3, count: 1, isMystery: true },
    ],
    [
      { id: 'd4-front', colorId: 2, count: 1, isMystery: false },
      { id: 'd4-m', colorId: 3, count: 1, isMystery: true },
    ],
    [
      { id: 'd5-front', colorId: 2, count: 1, isMystery: false },
      { id: 'd5-m', colorId: 3, count: 1, isMystery: true },
    ],
  ];
  const mathTrap = gameMod.solveQueueDetailed(blindDigLevel, blindDigCols, 5000);
  const humanTrap = gameMod.solveQueueHumanInfo(blindDigLevel, blindDigCols, 5000);
  assert.equal(mathTrap.status, 'solved_booster_free', 'Omniscient solver can peek behind front blocker and win');
  assert.equal(humanTrap.status, 'blind_guess_risk', 'Human-info solver MUST reject behind-blocker blind-dig trap');
});

// ---------------------------------------------------------------------------
// 4. Puzzle Resume Anti-Peek & Anti-Rollback Persistence
// ---------------------------------------------------------------------------
check('Puzzle Resume persists revealed and still-hidden Mystery Basket states accurately across reload', () => {
  const lv23 = gameMod.LEVELS[22]; // Level 23 (first Mystery Basket intro)
  let state = gameMod.createGame(lv23);
  const targetCol = state.columns.findIndex((col) => col.length >= 2 && col[1].isMystery);
  assert.ok(targetCol >= 0, 'Level 23 should have a column with a row-1 Mystery Basket');
  const mysteryId = state.columns[targetCol][1].id;

  // Dispatch row-0 blocker -> reveals mysteryId at row 0
  state = gameMod.gameReducer(state, { type: 'SELECT', column: targetCol });
  const revealedBlock = state.columns.flat().find((b) => b.id === mysteryId);
  assert.ok(revealedBlock && revealedBlock.isMystery === false, 'Uncovered Mystery Basket must be revealed before save');

  const saved = persistMod.saveActiveRunCheckpoint({
    mode: 'campaign',
    levelId: lv23.id,
    levelKey: lv23.key,
    boardVersion: 2,
    timingVersion: 2,
    status: 'active',
    usedBooster: false,
    usedRescue: false,
    boostersUsedCount: 0,
    normalizedElapsedMs: 1400,
    speed: 1,
    gameStateSnapshot: state,
  });
  assert.ok(saved, 'Checkpoint must save cleanly');

  const loaded = persistMod.loadActiveRunCheckpoint({ mode: 'campaign', levelKey: lv23.key, boardVersion: 2 });
  assert.ok(loaded, 'Checkpoint must reload cleanly');
  const reloadedBlock = loaded.gameStateSnapshot.columns.flat().find((b) => b.id === mysteryId);
  assert.ok(reloadedBlock && reloadedBlock.isMystery === false, 'Revealed Mystery Basket stays revealed after resume');
  const originalHiddenCount = state.columns.flat().filter((b) => b.isMystery).length;
  const reloadedHiddenCount = loaded.gameStateSnapshot.columns.flat().filter((b) => b.isMystery).length;
  assert.equal(reloadedHiddenCount, originalHiddenCount, 'Still-covered Mystery Baskets stay hidden after resume');
  persistMod.clearActiveRunCheckpoint();
});

// ---------------------------------------------------------------------------
// 5. Final Harvest Gating, Boosters & Replay Proof Determinism
// ---------------------------------------------------------------------------
check('Final Harvest blocks while Mystery Baskets remain, SHUFFLE/CLEAR_COLOR uncover row-0 mysteries, and ReplayProof verifies cleanly', () => {
  const lv23 = gameMod.LEVELS[22];
  const cols = gameMod.buildReversePeelQueue(lv23);
  const start = gameMod.createGame(lv23);
  assert.equal(gameMod.isFinalHarvestEligible(start), false, 'Final Harvest must never trigger while Mystery Baskets remain');

  // SHUFFLE must leave zero unrevealed Mystery Baskets on row 0
  const shuffled = gameMod.gameReducer(start, { type: 'SHUFFLE', seed: 12345 });
  for (const col of shuffled.columns) {
    if (col[0]) {
      assert.equal(col[0].isMystery, false, 'SHUFFLE must uncover any Mystery Basket landing at row 0');
    }
  }

  // CLEAR_COLOR removing a row-0 blocker must uncover any row-1 Mystery Basket that slides to row 0
  const colWithRow1Mystery = start.columns.findIndex((col) => col.length >= 2 && col[1].isMystery && col[0].colorId !== col[1].colorId);
  if (colWithRow1Mystery >= 0) {
    const blockerColor = start.columns[colWithRow1Mystery][0].colorId;
    const mysteryId = start.columns[colWithRow1Mystery][1].id;
    const afterClear = gameMod.gameReducer(start, { type: 'CLEAR_COLOR', colorId: blockerColor });
    const moved = afterClear.columns.flat().find((b) => b.id === mysteryId);
    if (moved) {
      const colContaining = afterClear.columns.find((c) => c.some((b) => b.id === mysteryId));
      if (colContaining?.[0]?.id === mysteryId) {
        assert.equal(moved.isMystery, false, 'CLEAR_COLOR uncovering a Mystery Basket to row 0 must reveal it');
      }
    }
  }

  // Full deterministic ReplayProof on Level 23
  const picks = gameMod.solveQueue(lv23, cols, 20000);
  assert.ok(picks && picks.length > 0);
  const finished = gameMod.replaySettledPicks(lv23, cols, picks);
  assert.ok(finished && gameMod.isComplete(finished));
  const proof = replayMod.buildReplayProof(finished);
  assert.ok(proof);
  const verified = replayMod.verifyReplayProof(lv23, proof);
  assert.equal(verified.valid, true, `ReplayProof on Mystery Basket level must verify: ${verified.reason ?? 'ok'}`);
  assert.equal(verified.usedBooster, false);
});

// ---------------------------------------------------------------------------
// 6. Visual & Non-Blocking Onboarding Polish (No Colorblind Mode)
// ---------------------------------------------------------------------------
check('Woven Mystery Basket visuals, restrained reveal animation, reduced-motion guard & single non-blocking tooltip exist cleanly', () => {
  const boardRenderer = fs.readFileSync(path.join(process.cwd(), 'src', 'BoardRenderer.tsx'), 'utf8');
  const gameApp = fs.readFileSync(path.join(process.cwd(), 'src', 'GameApp.tsx'), 'utf8');
  const css = fs.readFileSync(path.join(process.cwd(), 'src', 'appStyles.css'), 'utf8');

  assert.ok(boardRenderer.includes('cube-basket-rim'), 'Cube must render woven picnic basket rim for Mystery Baskets');
  assert.ok(boardRenderer.includes('cube-mystery-revealing'), 'Cube must support smooth reveal animation class');
  assert.ok(css.includes('@keyframes mystery-basket-reveal'), 'CSS must define restrained reveal animation');
  assert.ok(
    /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\.cube-mystery-revealing[\s\S]*?animation:\s*none;/.test(css),
    'Reduced-motion media query must disable reveal animation',
  );
  assert.ok(gameApp.includes('data-mechanic-tip={activeMechanicTip.id}'), 'GameApp must render single non-blocking mechanic tooltip banner');
  assert.ok(!gameApp.includes('colorblind'), 'No colorblind accessibility mode should be added');
});

console.log(`\nALL ${passed} GAMEPLAY PROJECT 6 VERIFICATION CHECKS PASSED!`);
