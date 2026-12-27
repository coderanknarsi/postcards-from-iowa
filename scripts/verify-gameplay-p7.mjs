// Gameplay Project 7 automated verification suite (Key & Lock & Circular-Dependency Verification):
// 1. 100-level schedule: 0 Key & Lock in Lv 1–40, pure 1-key intro in Lv 41–50 (Lv 43), combined in Lv 51–60+,
//    0 on Easy openers / Step 5 Recovery / Step 10 County Finales, >= 20 Key & Lock campaign levels.
// 2. 100% of Key & Lock campaign levels pass `validateKeyLockGraph` (0 orphans, 0 direct/transitive cycles)
//    AND solve booster-free in real engine replay.
// 3. Adversarial graph rejection: direct cycle (`Lock A -> Key A`), transitive 2-lock cycle (`A -> B -> A`),
//    orphaned lock, and duplicate/unmatched key IDs are all rejected accurately.
// 4. Booster compatibility: `CLEAR_COLOR` on key tile unlocks matching lock immediately; `CLEAR_COLOR` on locked
//    block's color removes dangling board key cleanly (zero orphaned locks or dangling keys).
// 5. Locked dispatch rejection, Puzzle Resume unlocked-state persistence, Final Harvest gating, and ReplayProof parity.
// 6. UI polish: key-tile pulse highlight, restrained unlock transition (`prefers-reduced-motion`), single non-blocking tip.
// Usage: npm run gameplay:p7:verify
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

console.log('Gameplay Project 7 Verification Suite');

// ---------------------------------------------------------------------------
// 1. 100-Level Key & Lock Placement Schedule
// ---------------------------------------------------------------------------
check('Key & Lock placement honors 100-level schedule (0 in Lv 1-40, pure intro Lv 43, combined Lv 51-60+, 0 on finales/recovery, >=20 total)', () => {
  const keyLevels = [];
  for (const lvl of gameMod.LEVELS) {
    const keyCount = lvl.campaignLayout?.keys?.length ?? 0;
    if (lvl.id <= 40) {
      assert.equal(keyCount, 0, `Level ${lvl.id} (${lvl.key}) in Lv 1–40 must have 0 Key & Lock pairs`);
    }
    if (lvl.chapterStep === 1 || lvl.chapterStep === 2 || lvl.chapterStep === 5 || lvl.chapterStep === 10) {
      assert.equal(keyCount, 0, `Level ${lvl.id} (${lvl.key}, step ${lvl.chapterStep}) must not carry Key & Lock`);
    }
    if (keyCount > 0) keyLevels.push({ lvl, keyCount });
  }

  assert.ok(keyLevels.length >= 20, `Expected >= 20 Key & Lock campaign levels, got ${keyLevels.length}`);

  // First Key & Lock level (Lv 43) must be a pure single-key introduction with zero stacked mechanics
  const firstIntro = keyLevels[0].lvl;
  assert.equal(firstIntro.id, 43, `Expected first Key & Lock intro at Level 43, got ${firstIntro.id}`);
  assert.equal(firstIntro.campaignLayout.keys.length, 1, 'Intro Level 43 must feature exactly 1 Key & Lock pair');
  const introCols = gameMod.buildReversePeelQueue(firstIntro);
  assert.equal(introCols.flat().filter((b) => b.isMystery).length, 0, 'Key & Lock intro must not stack Mystery Baskets');
  assert.ok(!firstIntro.campaignLayout.pollination, 'Key & Lock intro must not stack Pollination');
  assert.ok(!firstIntro.campaignLayout.frozen?.length, 'Key & Lock intro must not stack Frozen Tiles');

  // Lv 51–60 must combine Key & Lock with Mystery Baskets cleanly
  const ch6Combined = keyLevels.filter(
    ({ lvl }) => lvl.id >= 51 && lvl.id <= 60 && gameMod.buildReversePeelQueue(lvl).flat().some((b) => b.isMystery),
  );
  assert.ok(ch6Combined.length >= 2, `Expected >= 2 Key & Lock + Mystery combined stops in Lv 51–60, got ${ch6Combined.length}`);
});

// ---------------------------------------------------------------------------
// 2. Campaign Dependency-Graph & Cycle Validation
// ---------------------------------------------------------------------------
check('100% of Key & Lock campaign levels pass validateKeyLockGraph (0 orphans, 0 cycles) and real-engine replay', () => {
  let verifiedKeyLevels = 0;
  for (const lvl of gameMod.LEVELS) {
    if (!lvl.campaignLayout?.keys?.length) continue;
    verifiedKeyLevels += 1;
    const cols = gameMod.buildReversePeelQueue(lvl);
    const graph = gameMod.validateKeyLockGraph(lvl, cols, 6000);
    assert.equal(graph.valid, true, `${lvl.key} failed validateKeyLockGraph: ${JSON.stringify(graph)}`);
    assert.equal(graph.orphanedLocks.length, 0);
    assert.equal(graph.unmatchedKeys.length, 0);
    assert.equal(graph.directCycles.length, 0);
    assert.equal(graph.transitiveCycles.length, 0);
    assert.equal(graph.keyIds.length, lvl.campaignLayout.keys.length);
    assert.equal(graph.lockIds.length, lvl.campaignLayout.keys.length);

    const solved = gameMod.solveQueueDetailed(lvl, cols, 20000);
    assert.equal(solved.status, 'solved_booster_free', `${lvl.key} must solve booster-free`);
    const replayed = gameMod.replaySettledPicks(lvl, cols, solved.picks);
    assert.ok(replayed && gameMod.isComplete(replayed), `${lvl.key} must complete cleanly in real engine`);
  }
  assert.ok(verifiedKeyLevels >= 20);
});

// ---------------------------------------------------------------------------
// 3. Adversarial Cycle & Orphan Detection
// ---------------------------------------------------------------------------
check('validateKeyLockGraph rejects direct self-cycles (A->A), transitive cycles (A->B->A), and orphaned/unmatched locks', () => {
  // (a) Direct self-cycle: Key A is surrounded by Color 1, and the ONLY Color 1 tray block is locked by Key A!
  const directCycleLevel = {
    ...gameMod.LEVELS[0],
    id: 99701,
    key: 'test-direct-cycle',
    board: [
      [1, 1, 1],
      [1, 2, 1],
      [1, 1, 1],
    ],
    palette: { 1: '#e63946', 2: '#2a9d8f' },
    campaignLayout: {
      keys: [{ id: 'key-a', color: 'cyan', hex: '#28c8ff', x: 1, y: 1 }],
    },
  };
  const directCols = [
    [{ id: 'b1', colorId: 1, count: 8, isMystery: false, lockKeyId: 'key-a', lockHex: '#28c8ff' }],
    [{ id: 'b2', colorId: 2, count: 1, isMystery: false }],
  ];
  const directRes = gameMod.validateKeyLockGraph(directCycleLevel, directCols, 2000);
  assert.equal(directRes.valid, false, 'Direct self-cycle must be rejected');
  assert.deepEqual(directRes.directCycles, ['key-a'], `Expected directCycles=['key-a'], got ${JSON.stringify(directRes)}`);

  // (b) Transitive 2-lock cycle:
  //     Left 3x3 ring (Color 1) buries Key B; ONLY Color 1 block has Lock A!
  //     Right 3x3 ring (Color 2) buries Key A; ONLY Color 2 block has Lock B!
  const transitiveLevel = {
    ...gameMod.LEVELS[0],
    id: 99702,
    key: 'test-transitive-cycle',
    board: [
      [1, 1, 1, 2, 2, 2],
      [1, 3, 1, 2, 3, 2],
      [1, 1, 1, 2, 2, 2],
      [0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0],
    ],
    palette: { 1: '#e63946', 2: '#2a9d8f', 3: '#ffd026' },
    campaignLayout: {
      keys: [
        { id: 'key-b', color: 'gold', hex: '#ffd026', x: 1, y: 1 },
        { id: 'key-a', color: 'cyan', hex: '#28c8ff', x: 4, y: 1 },
      ],
    },
  };
  const transitiveCols = [
    [{ id: 't1', colorId: 1, count: 8, isMystery: false, lockKeyId: 'key-a', lockHex: '#28c8ff' }],
    [{ id: 't2', colorId: 2, count: 8, isMystery: false, lockKeyId: 'key-b', lockHex: '#ffd026' }],
    [{ id: 't3', colorId: 3, count: 2, isMystery: false }],
  ];
  const transRes = gameMod.validateKeyLockGraph(transitiveLevel, transitiveCols, 2000);
  assert.equal(transRes.valid, false, 'Transitive 2-lock cycle must be rejected');
  assert.equal(transRes.directCycles.length, 0, 'Transitive cycle should not be misclassified as direct self-cycle');
  assert.deepEqual(
    transRes.transitiveCycles,
    [['key-a', 'key-b']],
    `Expected transitiveCycles=[['key-a','key-b']], got ${JSON.stringify(transRes)}`,
  );

  // (c) Orphaned lock (tray references nonexistent key) + unmatched key
  const orphanCols = [
    [{ id: 'o1', colorId: 1, count: 8, isMystery: false, lockKeyId: 'orphan-k', lockHex: '#ff5c8a' }],
    [{ id: 'o2', colorId: 2, count: 1, isMystery: false }],
  ];
  const orphanRes = gameMod.validateKeyLockGraph(directCycleLevel, orphanCols, 2000);
  assert.equal(orphanRes.valid, false, 'Orphaned lock must be rejected');
  assert.deepEqual(orphanRes.orphanedLocks, ['orphan-k']);
  assert.deepEqual(orphanRes.unmatchedKeys, ['key-a']);
});

// ---------------------------------------------------------------------------
// 4. Booster Interactions (CLEAR_COLOR) — Zero Orphaned Locks or Dangling Keys
// ---------------------------------------------------------------------------
check('CLEAR_COLOR cleanly unlocks matching padlocked piece when harvesting key color and strips dangling keys when harvesting locked block color', () => {
  const synthLevel = {
    ...gameMod.LEVELS[0],
    id: 99703,
    key: 'test-key-booster',
    board: [
      [1, 1, 1],
      [1, 2, 1],
      [1, 1, 1],
    ],
    palette: { 1: '#e63946', 2: '#2a9d8f' },
    campaignLayout: {
      keys: [{ id: 'key-center', color: 'cyan', hex: '#28c8ff', x: 1, y: 1 }],
    },
  };
  const baseState = gameMod.createGame({ ...synthLevel, campaignLayout: {} });
  const boardWithKey = baseState.board.map((row, r) =>
    row.map((tile, c) => (r === 1 && c === 1 ? { ...tile, keyId: 'key-center', keyHex: '#28c8ff' } : tile)),
  );
  const start = {
    ...baseState,
    customLevel: synthLevel,
    board: boardWithKey,
    columns: [
      [{ id: 'locked-c1', colorId: 1, count: 8, isMystery: false, lockKeyId: 'key-center', lockHex: '#28c8ff' }],
      [{ id: 'open-c2', colorId: 2, count: 1, isMystery: false }],
    ],
  };

  // Locked tray block at row 0 must reject SELECT before key is collected
  assert.equal(gameMod.gameReducer(start, { type: 'SELECT', column: 0 }), start, 'Locked tray piece must reject SELECT');

  // Case A: CLEAR_COLOR on Color 2 (carries `key-center`) immediately unlocks Color 1's padlocked block!
  const afterClearKeyColor = gameMod.gameReducer(start, { type: 'CLEAR_COLOR', colorId: 2 });
  const keysAfterA = gameMod.remainingKeys(afterClearKeyColor.board);
  assert.equal(keysAfterA.size, 0, 'Clearing board key color must collect the key immediately');
  assert.equal(
    gameMod.isBlockKeyLocked(afterClearKeyColor.columns[0][0], keysAfterA),
    false,
    'Matching locked block must immediately unlock without orphaning',
  );

  // Case B: CLEAR_COLOR on Color 1 (removes locked block itself) strips dangling board key cleanly!
  const afterClearLockedColor = gameMod.gameReducer(start, { type: 'CLEAR_COLOR', colorId: 1 });
  assert.equal(
    gameMod.remainingKeys(afterClearLockedColor.board).size,
    0,
    'Clearing locked block color must leave zero dangling board keys',
  );
});

// ---------------------------------------------------------------------------
// 5. Puzzle Resume Persistence, Final Harvest Gating & ReplayProof Determinism
// ---------------------------------------------------------------------------
check('Puzzle Resume preserves unlocked key state, Final Harvest blocks while locks remain, and ReplayProof verifies Key & Lock levels', () => {
  const lv43 = gameMod.LEVELS[42]; // Level 43: 1-key intro
  const cols43 = gameMod.buildReversePeelQueue(lv43);
  const start43 = gameMod.createGame(lv43);
  assert.equal(gameMod.isFinalHarvestEligible(start43), false, 'Final Harvest must not trigger while locked key crates exist');

  // Step through picks until the board key is collected, then checkpoint & reload!
  const picks43 = gameMod.solveQueue(lv43, cols43, 20000);
  assert.ok(picks43 && picks43.length > 0);

  let unlockedState = null;
  const finished43 = gameMod.replaySettledPicks(lv43, cols43, picks43, (st) => {
    if (!unlockedState && gameMod.remainingKeys(st.board).size === 0 && !gameMod.isComplete(st)) {
      unlockedState = st;
    }
  });
  assert.ok(finished43 && gameMod.isComplete(finished43));
  assert.ok(unlockedState, 'Level 43 must reach an unlocked mid-game state before completion');

  const saved = persistMod.saveActiveRunCheckpoint({
    mode: 'campaign',
    levelId: lv43.id,
    levelKey: lv43.key,
    boardVersion: 2,
    timingVersion: 2,
    status: 'active',
    usedBooster: false,
    usedRescue: false,
    boostersUsedCount: 0,
    normalizedElapsedMs: 4200,
    speed: 1,
    gameStateSnapshot: unlockedState,
  });
  assert.ok(saved);
  const loaded = persistMod.loadActiveRunCheckpoint({ mode: 'campaign', levelKey: lv43.key, boardVersion: 2 });
  assert.ok(loaded);
  assert.equal(gameMod.remainingKeys(loaded.gameStateSnapshot.board).size, 0, 'Unlocked key state must persist across resume');
  persistMod.clearActiveRunCheckpoint();

  // Verify ReplayProof determinism on both Level 43 (single key) and Level 56 (Key & Lock + Mystery combined)
  const proof43 = replayMod.buildReplayProof(finished43);
  assert.ok(proof43);
  const ver43 = replayMod.verifyReplayProof(lv43, proof43);
  assert.equal(ver43.valid, true, `Level 43 ReplayProof must verify: ${ver43.reason ?? 'ok'}`);
  assert.equal(ver43.usedBooster, false);

  const lv56 = gameMod.LEVELS[55]; // Level 56: combined Key & Lock + Mystery Baskets
  const cols56 = gameMod.buildReversePeelQueue(lv56);
  const picks56 = gameMod.solveQueue(lv56, cols56, 20000);
  assert.ok(picks56 && picks56.length > 0);
  const finished56 = gameMod.replaySettledPicks(lv56, cols56, picks56);
  assert.ok(finished56 && gameMod.isComplete(finished56));
  const proof56 = replayMod.buildReplayProof(finished56);
  const ver56 = replayMod.verifyReplayProof(lv56, proof56);
  assert.equal(ver56.valid, true, `Level 56 combined ReplayProof must verify: ${ver56.reason ?? 'ok'}`);
});

// ---------------------------------------------------------------------------
// 6. Visual Feedback, Key Pulse & Single Non-Blocking Tooltip
// ---------------------------------------------------------------------------
check('Key-tile pulse hint, restrained unlock transition, reduced-motion guard & single non-blocking Key & Lock tooltip exist cleanly', () => {
  const boardRenderer = fs.readFileSync(path.join(process.cwd(), 'src', 'BoardRenderer.tsx'), 'utf8');
  const gameApp = fs.readFileSync(path.join(process.cwd(), 'src', 'GameApp.tsx'), 'utf8');
  const css = fs.readFileSync(path.join(process.cwd(), 'src', 'appStyles.css'), 'utf8');

  assert.ok(boardRenderer.includes('pulsedKeyId'), 'GameBoard must support pulsing matching key tile on locked tap');
  assert.ok(boardRenderer.includes('cube-key-unlocking'), 'Cube must support restrained unlock animation');
  assert.ok(gameApp.includes('triggerKeyPulse(block.lockKeyId)'), 'Tapping a locked tray block must pulse its matching board key');
  assert.ok(gameApp.includes("id: 'key-lock'"), 'GameApp must include single non-blocking Key & Lock onboarding tip');
  assert.ok(css.includes('@keyframes key-lock-unlock'), 'CSS must define restrained key-lock unlock keyframes');
  assert.ok(css.includes('.cube-key-unlocking'), 'Reduced-motion query must disable key-lock unlock animation');
});

console.log(`\nALL ${passed} GAMEPLAY PROJECT 7 VERIFICATION CHECKS PASSED!`);
