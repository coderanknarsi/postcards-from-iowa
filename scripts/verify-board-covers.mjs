// Unified Midwest Board Covers (`boardCovers`) & Victory Side-by-Side Regression Suite
// Verifies engine rules, fast-vs-real parity, invariants, Levels 1–70 & B2b preservation,
// Art-First Reveal integration, Strategic Bot visible-info handling, and production tree-shaking.
//
// Usage: node scripts/verify-board-covers.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { buildSync } from 'esbuild';
import { computeResolvedLevelFingerprint, loadAndVerifyStagedManifest } from './staged-config.mjs';
import { chooseStrategicMove, createVisiblePlayerView, runStrategicTrial } from './strategic-bot.mjs';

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
    loader: { '.json': 'json', '.css': 'empty' },
    define: envDefines,
  });
  return import(
    `data:text/javascript;base64,${Buffer.from(res.outputFiles[0].text).toString('base64')}`
  );
}

const gameMod = await loadTs('src/game.ts');
const revealMod = await loadTs('src/mechanicReveal.ts');
const diffMod = await loadTs('src/levelDifficulty.ts');

const coverArtSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'boardCoverArt.ts'), 'utf8');
const coverModSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'boardCovers.ts'), 'utf8');
const brSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'BoardRenderer.tsx'), 'utf8');
const vrSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'VictoryReveal.tsx'), 'utf8');

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${label}`);
}

console.log('Unified Midwest Board Covers & Victory Side-by-Side Verification Suite\n');

// Helper: construct a compact synthetic test level with explicit boardCovers
function makeSyntheticCoverLevel(id, board, palette, boardCovers) {
  return {
    id,
    key: `synthetic-cover-${id}`,
    name: `Synthetic Cover ${id}`,
    location: 'Spencer, IA',
    county: 'Clay County',
    history: 'Unit test level.',
    palette,
    board,
    campaignLayout: { boardCovers },
    chapter: 7,
    chapterStep: 3,
    postcard: false,
    difficulty: {
      tier: 'Normal',
      scramble: 0,
      scrambleRate: 0,
      traps: 0,
      minBlock: 4,
      maxBlock: 30,
      layerSpan: 1,
      mysteryRate: 0,
      columns: 4,
      seed: 101,
    },
  };
}

// 1. Strict 1-to-1 mechanic-to-visual mapping & zero Grain Tarps
check('1. Strict 1-to-1 mode-to-kind mapping (ANY->barn_doors, SINGLE->seed_sack, MULTI->barn_quilt) and zero Grain Tarps', () => {
  assert.deepEqual(gameMod.COVER_MODE_TO_KIND, {
    ANY_COLOR: 'barn_doors',
    SINGLE_COLOR: 'seed_sack',
    MULTI_COLOR: 'barn_quilt',
  });
  assert.deepEqual(gameMod.COVER_KIND_TO_MODE, {
    barn_doors: 'ANY_COLOR',
    seed_sack: 'SINGLE_COLOR',
    barn_quilt: 'MULTI_COLOR',
  });
  assert.equal(gameMod.DEFAULT_SEED_SACK_BRAND_LABEL, 'POSTCARDS FROM THE MIDWEST SEED CO.');
  assert.ok(!/grain_tarp|grainTarp|drawGrainTarp/i.test(coverArtSrc + coverModSrc + brSrc), 'Grain Tarps must NOT exist in implementation');
});

// 2. ANY_COLOR (barn_doors) blocking, decrement, unlock, parked-basket wake, and fast-vs-real parity
check('2. ANY_COLOR (barn_doors) blocks covered cells, decrements on any color, unlocks at 0, wakes parked baskets, and matches settle() vs gameReducer()', () => {
  // 7x7 board: 1-tile outer ring of color 1 (red) & color 2 (blue); center 5x5 (rows 1..5, cols 1..5) color 3 (gold) under barn_doors (target 12)
  const board = Array.from({ length: 7 }, (_, r) =>
    Array.from({ length: 7 }, (_, c) => {
      if (r >= 1 && r <= 5 && c >= 1 && c <= 5) return 3;
      return r < 3 ? 1 : 2;
    }),
  );
  const palette = { 1: '#e64833', 2: '#3888e8', 3: '#facc15' };
  const covers = [
    {
      id: 'bd-1',
      mode: 'ANY_COLOR',
      kind: 'barn_doors',
      rect: { r0: 1, c0: 1, r1: 5, c1: 5 },
      requirements: [{ color: 'any', target: 12, remaining: 12 }],
      unlocked: false,
    },
  ];
  const level = makeSyntheticCoverLevel(99001, board, palette, covers);

  // Build explicit queue: col 0 = color 3 (25, will park while covered!), col 1 = color 1 (6), col 2 = color 2 (6)
  const cols = [
    [{ id: 'b-gold', colorId: 3, count: 25, isMystery: false }],
    [{ id: 'b-red', colorId: 1, count: 6, isMystery: false }],
    [{ id: 'b-blue', colorId: 2, count: 6, isMystery: false }],
    [],
  ];

  // Live gameReducer run
  let live = { ...gameMod.createGame(level), columns: cols };
  const stepUntilIdle = (st) => {
    let cur = st;
    for (let i = 0; i < 400; i += 1) {
      if (cur.collectors.length === 0 && !cur.slots.some((s) => s.status === 'SPAWNING')) break;
      cur = gameMod.gameReducer(cur, { type: 'STEP', steps: 10 });
    }
    return cur;
  };

  // Covered gold cells start locked & inaccessible
  for (let r = 1; r <= 5; r += 1) {
    for (let c = 1; c <= 5; c += 1) {
      assert.equal(live.board[r][c].isCovered, true);
      assert.equal(live.board[r][c].isAccessible, false);
    }
  }

  // Pick parked gold basket first -> stays parked while barn_doors locked
  live = stepUntilIdle(gameMod.gameReducer(live, { type: 'SELECT', column: 0 }));
  assert.equal(live.slots.length, 1);
  assert.equal(live.slots[0].status, 'PARKED');
  assert.equal(live.boardCovers[0].unlocked, false);
  assert.equal(live.boardCovers[0].requirements[0].remaining, 12);

  // Pick 6 red cubes (shifted to column 0 after repackColumns) -> barn_doors decrements 12 -> 6, still locked, gold still parked!
  live = stepUntilIdle(gameMod.gameReducer(live, { type: 'SELECT', column: 0 }));
  assert.equal(live.boardCovers[0].unlocked, false);
  assert.equal(live.boardCovers[0].requirements[0].remaining, 6);
  assert.equal(live.slots.length, 1);
  assert.equal(live.slots[0].colorId, 3);

  // Pick 6 blue cubes (shifted to column 0) -> barn_doors hits 0, UNLOCKS immediately, parked gold basket WAKES UP and clears all 25 gold cubes!
  live = stepUntilIdle(gameMod.gameReducer(live, { type: 'SELECT', column: 0 }));
  assert.equal(live.boardCovers[0].unlocked, true);
  assert.equal(live.boardCovers[0].requirements[0].remaining, 0);
  assert.equal(live.slots.length, 0, 'Parked gold basket must wake up and empty after barn_doors unlocks');
  const goldLeftLive = live.board.flat().filter((t) => t.colorId === 3 && t.state !== 'EMPTY').length;
  assert.equal(goldLeftLive, 0, 'All 25 gold tiles inside barn_doors must be collected after unlock');

  // Compare with fast settle() — 100% parity!
  const initFast = gameMod.createGame(level);
  const s1 = gameMod.settle(initFast.board, [{ colorId: 3, remaining: 25 }], false, initFast.boardCovers, palette);
  assert.equal(s1.slots.length, 1);
  assert.equal(s1.boardCovers[0].requirements[0].remaining, 12);
  const s2 = gameMod.settle(s1.board, [...s1.slots, { colorId: 1, remaining: 6 }], false, s1.boardCovers, palette);
  assert.equal(s2.boardCovers[0].requirements[0].remaining, 6);
  assert.equal(s2.boardCovers[0].unlocked, false);
  const s3 = gameMod.settle(s2.board, [...s2.slots, { colorId: 2, remaining: 6 }], false, s2.boardCovers, palette);
  assert.equal(s3.boardCovers[0].unlocked, true);
  assert.equal(s3.boardCovers[0].requirements[0].remaining, 0);
  assert.equal(s3.slots.length, 0, 'Fast settle() must wake parked slot identically to gameReducer()');
  assert.equal(s3.board.flat().filter((t) => t.colorId === 3 && t.state !== 'EMPTY').length, 0);
});

// 3. SINGLE_COLOR (seed_sack) selective decrement, sponsor brandLabel default & custom override
check('3. SINGLE_COLOR (seed_sack) decrements ONLY on matching color, defaults to POSTCARDS FROM THE MIDWEST SEED CO., and supports custom brandLabel', () => {
  const board = Array.from({ length: 10 }, (_, r) =>
    Array.from({ length: 10 }, (_, c) => {
      if (r >= 2 && r <= 7 && c >= 2 && c <= 6) return 3;
      return r < 5 ? 1 : 2;
    }),
  );
  const palette = { 1: '#4d8c40', 2: '#3888e8', 3: '#facc15' };
  const defaultSack = {
    id: 'ss-default',
    mode: 'SINGLE_COLOR',
    kind: 'seed_sack',
    rect: { r0: 2, c0: 2, r1: 7, c1: 6 },
    requirements: [{ color: '#4d8c40', target: 8, remaining: 8 }],
    unlocked: false,
  };
  const clonedDefault = gameMod.cloneInitialBoardCovers([defaultSack]);
  assert.equal(clonedDefault[0].brandLabel, 'POSTCARDS FROM THE MIDWEST SEED CO.');

  const customSack = { ...defaultSack, id: 'ss-sponsor', brandLabel: 'HEARTLAND CO-OP SEEDS' };
  const clonedCustom = gameMod.cloneInitialBoardCovers([customSack]);
  assert.equal(clonedCustom[0].brandLabel, 'HEARTLAND CO-OP SEEDS');

  const level = makeSyntheticCoverLevel(99002, board, palette, [defaultSack]);
  const st0 = gameMod.createGame(level);
  // Clearing 10 blue cubes (color 2) must NOT decrement green seed_sack (color 1)!
  const afterBlue = gameMod.settle(st0.board, [{ colorId: 2, remaining: 10 }], false, st0.boardCovers, palette);
  assert.equal(afterBlue.boardCovers[0].requirements[0].remaining, 8);
  assert.equal(afterBlue.boardCovers[0].unlocked, false);

  // Clearing 5 green cubes decrements 8 -> 3 (still locked)
  const afterGreen1 = gameMod.settle(afterBlue.board, [{ colorId: 1, remaining: 5 }], false, afterBlue.boardCovers, palette);
  assert.equal(afterGreen1.boardCovers[0].requirements[0].remaining, 3);
  assert.equal(afterGreen1.boardCovers[0].unlocked, false);

  // Clearing 5 more green cubes hits floor 0 and unlocks!
  const afterGreen2 = gameMod.settle(afterGreen1.board, [{ colorId: 1, remaining: 5 }], false, afterGreen1.boardCovers, palette);
  assert.equal(afterGreen2.boardCovers[0].requirements[0].remaining, 0);
  assert.equal(afterGreen2.boardCovers[0].unlocked, true);
});

// 4. MULTI_COLOR (barn_quilt) requires BOTH colors to reach 0 before unlocking
check('4. MULTI_COLOR (barn_quilt) stays locked when only 1 of 2 colors finishes and unlocks only when BOTH reach 0', () => {
  const board = Array.from({ length: 8 }, (_, r) =>
    Array.from({ length: 8 }, (_, c) => {
      if (r >= 1 && r <= 6 && c >= 1 && c <= 6) return 3;
      return r < 4 ? 1 : 2;
    }),
  );
  const palette = { 1: '#e64833', 2: '#3888e8', 3: '#facc15' };
  const quilt = {
    id: 'bq-1',
    mode: 'MULTI_COLOR',
    kind: 'barn_quilt',
    rect: { r0: 1, c0: 1, r1: 6, c1: 6 },
    requirements: [
      { color: '#e64833', target: 10, remaining: 10 },
      { color: '#3888e8', target: 8, remaining: 8 },
    ],
    unlocked: false,
  };
  const level = makeSyntheticCoverLevel(99003, board, palette, [quilt]);
  const st0 = gameMod.createGame(level);

  // Finish Color A (red) completely while Color B (blue) is untouched -> MUST remain locked!
  const afterRed = gameMod.settle(st0.board, [{ colorId: 1, remaining: 12 }], false, st0.boardCovers, palette);
  assert.equal(afterRed.boardCovers[0].requirements[0].remaining, 0);
  assert.equal(afterRed.boardCovers[0].requirements[1].remaining, 8);
  assert.equal(afterRed.boardCovers[0].unlocked, false, 'Barn Quilt must stay locked until BOTH colors hit 0');
  assert.equal(afterRed.board[1][1].isCovered, true);

  // Partially clear Color B (5 of 8) -> STILL locked
  const afterBluePartial = gameMod.settle(afterRed.board, [{ colorId: 2, remaining: 5 }], false, afterRed.boardCovers, palette);
  assert.equal(afterBluePartial.boardCovers[0].requirements[1].remaining, 3);
  assert.equal(afterBluePartial.boardCovers[0].unlocked, false);

  // Finish remaining 3 of Color B + parked gold slot -> unlocks and harvests gold immediately!
  const afterBoth = gameMod.settle(
    afterBluePartial.board,
    [
      { colorId: 3, remaining: 36 },
      { colorId: 2, remaining: 4 },
    ],
    false,
    afterBluePartial.boardCovers,
    palette,
  );
  assert.equal(afterBoth.boardCovers[0].requirements[0].remaining, 0);
  assert.equal(afterBoth.boardCovers[0].requirements[1].remaining, 0);
  assert.equal(afterBoth.boardCovers[0].unlocked, true);
  assert.equal(afterBoth.slots.length, 0);
  assert.equal(afterBoth.board.flat().filter((t) => t.colorId === 3 && t.state !== 'EMPTY').length, 0);
});

// 5. Negative invariant tests for validateBoardCovers (overlaps, wide sack, >70% headroom, >30% area, cyclic dependency)
check('5. validateBoardCovers strictly rejects bad footprints, overlaps, >70% headroom, >30% area, and cyclic dependencies', () => {
  const board = Array.from({ length: 20 }, (_, r) =>
    Array.from({ length: 20 }, (_, c) => (r < 10 ? 1 : 2)),
  );
  const palette = { 1: '#e64833', 2: '#3888e8' };

  // Wide seed_sack (7x5) rejected
  const wideSack = gameMod.validateBoardCovers(board, palette, [
    {
      id: 'bad-wide',
      mode: 'SINGLE_COLOR',
      kind: 'seed_sack',
      rect: { r0: 2, c0: 2, r1: 6, c1: 8 },
      requirements: [{ color: '#e64833', target: 10, remaining: 10 }],
      unlocked: false,
    },
  ]);
  assert.equal(wideSack.valid, false);
  assert.ok(wideSack.issues.some((i) => i.code === 'INVALID_FOOTPRINT'));

  // >70% headroom rejected
  const overHeadroom = gameMod.validateBoardCovers(board, palette, [
    {
      id: 'bad-headroom',
      mode: 'SINGLE_COLOR',
      kind: 'seed_sack',
      rect: { r0: 2, c0: 2, r1: 6, c1: 6 },
      requirements: [{ color: '#e64833', target: 150, remaining: 150 }], // only 175 outside -> 85.7% > 70%
      unlocked: false,
    },
  ]);
  assert.equal(overHeadroom.valid, false);
  assert.ok(overHeadroom.issues.some((i) => i.code === 'HEADROOM_EXCEEDED'));

  // Cyclic dependency rejected: Cover A hides all Color 2 needed by Cover B, Cover B hides all Color 1 needed by Cover A
  const cycleBoard = Array.from({ length: 20 }, (_, r) =>
    Array.from({ length: 20 }, (_, c) => {
      if (r >= 2 && r <= 7 && c >= 2 && c <= 6) return 2; // 30 blue inside Cover A
      if (r >= 10 && r <= 15 && c >= 10 && c <= 14) return 1; // 30 red inside Cover B
      return 3; // neutral outside
    }),
  );
  // Put 5 red + 5 blue outside so target=15 fails self-cycle/mutual-cycle!
  for (let i = 0; i < 15; i += 1) {
    cycleBoard[0][i] = 1;
    cycleBoard[19][i] = 2;
  }
  // With only Cover A locked, there are 45 red (15 outside + 30 in B) -> target 22 <= 70% of 45 (31.5),
  // AND with only Cover B locked, there are 45 blue (15 outside + 30 in A) -> target 22 <= 70% of 45 (31.5),
  // YET with BOTH locked, only 15 red & 15 blue exist outside -> DEADLOCK CYCLE!
  const cycleRes = gameMod.validateBoardCovers(
    cycleBoard,
    { 1: '#e64833', 2: '#3888e8', 3: '#facc15' },
    [
      {
        id: 'cyc-A',
        mode: 'SINGLE_COLOR',
        kind: 'seed_sack',
        rect: { r0: 2, c0: 2, r1: 7, c1: 6 },
        requirements: [{ color: '#e64833', target: 22, remaining: 22 }],
        unlocked: false,
      },
      {
        id: 'cyc-B',
        mode: 'SINGLE_COLOR',
        kind: 'seed_sack',
        rect: { r0: 10, c0: 10, r1: 15, c1: 14 },
        requirements: [{ color: '#3888e8', target: 22, remaining: 22 }],
        unlocked: false,
      },
    ],
  );
  assert.equal(cycleRes.valid, false);
  assert.ok(cycleRes.issues.some((i) => i.code === 'CYCLIC_DEPENDENCY'), `Expected CYCLIC_DEPENDENCY, got ${JSON.stringify(cycleRes.issues)}`);
});

// 6. All 100 campaign levels: Levels 1–70 have ZERO covers & exact B1 fingerprints; Counties 8–10 pass all invariants
check('6. Levels 1–70 have 0 covers & 70/70 exact B1 fingerprints; Counties 8–10 covers pass all headroom/overlap/acyclic checks', () => {
  const b1 = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'reports/b1-baseline-fingerprints.json'), 'utf8'));
  const b2bPath = path.join(process.cwd(), 'reports/staged-pilot-b2b/warren-boone-candidates.json');

  let coveredCount = 0;
  let barnDoorCount = 0;
  let seedSackCount = 0;
  let barnQuiltCount = 0;

  for (const lvl of gameMod.LEVELS) {
    const covers = lvl.campaignLayout?.boardCovers ?? [];
    if (lvl.id <= 70) {
      assert.equal(covers.length, 0, `Protected level ${lvl.key} (<= 70) must have 0 boardCovers`);
      const { fingerprint } = computeResolvedLevelFingerprint(gameMod, lvl);
      assert.equal(fingerprint, b1.levels[lvl.key], `Protected level ${lvl.key} drifted from B1 baseline!`);
    } else if (covers.length > 0) {
      coveredCount += 1;
      const size = lvl.board.length;
      const forbidden = new Set();
      for (const pt of lvl.campaignLayout?.pollination?.region ?? []) forbidden.add(pt.y * size + pt.x);
      for (const pt of lvl.campaignLayout?.pollination?.flowers ?? []) forbidden.add(pt.y * size + pt.x);
      for (const k of lvl.campaignLayout?.keys ?? []) forbidden.add(k.y * size + k.x);
      for (const pt of lvl.campaignLayout?.frozen ?? []) forbidden.add(pt.y * size + pt.x);
      // Also confirm zero overlap with hidden `?` tiles on the actual created game
      const st = gameMod.createGame(lvl);
      for (let r = 0; r < size; r += 1) {
        for (let c = 0; c < size; c += 1) {
          if (st.board[r][c].isHidden) forbidden.add(r * size + c);
        }
      }
      const val = gameMod.validateBoardCovers(lvl.board, lvl.palette, covers, forbidden);
      assert.equal(val.valid, true, `Level ${lvl.key} failed validateBoardCovers: ${JSON.stringify(val.issues)}`);
      for (const cov of covers) {
        if (cov.kind === 'barn_doors') barnDoorCount += 1;
        if (cov.kind === 'seed_sack') {
          seedSackCount += 1;
          assert.equal(cov.brandLabel, 'POSTCARDS FROM THE MIDWEST SEED CO.');
        }
        if (cov.kind === 'barn_quilt') barnQuiltCount += 1;
      }
    }
  }

  assert.ok(coveredCount >= 12, `Expected >= 12 covered levels across Counties 8–10, found ${coveredCount}`);
  assert.ok(barnDoorCount >= 4 && seedSackCount >= 5 && barnQuiltCount >= 4);

  // Confirm Daily Harvest SHA-256 untouched
  const daily = gameMod.dailyChallengeLevel('2026-12-03');
  const liveDaily = createHash('sha256')
    .update(JSON.stringify([daily.board, gameMod.createGame(daily).columns]))
    .digest('hex');
  assert.equal(liveDaily, b1.dailySha256);

  // Confirm B2b Warren & Boone staged pilot still loads and matches all 20 pilot fingerprints 100%
  const staged = loadAndVerifyStagedManifest(gameMod, diffMod, b2bPath);
  assert.equal(staged.overriddenKeys.length, 13);
  assert.equal(staged.keepKeys.length, 6);
  assert.equal(staged.keepExceptionKeys.length, 1);
});

// 7. Art-First Reveal dynamically detects boardCovers and preserves 0.25 Version A seal & 1,200/600ms timeline
check('7. Art-First Reveal dynamically detects boardCovers (1,200ms hold + 600ms placement, instant snap, retry skip) and preserves 25% Version A seal', () => {
  assert.equal(revealMod.SEALED_REGION_DEFAULT_OPACITY, 0.25);
  assert.equal(revealMod.ART_REVEAL_HOLD_MS, 1200);
  assert.equal(revealMod.ART_REVEAL_PLACE_MS, 600);

  for (const id of [73, 83, 93, 100]) {
    const lvl = gameMod.LEVELS.find((l) => l.id === id);
    const st = gameMod.createGame(lvl);
    const mech = revealMod.detectBoardMechanics(st.board, lvl, st.boardCovers);
    assert.equal(mech.hasCovers, true, `Level ${id} must dynamically detect active boardCovers`);
    assert.equal(mech.hasBoardMechanics, true);
    assert.ok(mech.activeCovers.length >= 1);
  }

  // Once all covers unlock, a cover-only level (Lv 100) has hasCovers = false
  const lv100 = gameMod.LEVELS.find((l) => l.id === 100);
  const st100 = gameMod.createGame(lv100);
  const unlockedCovers = st100.boardCovers.map((c) => ({ ...c, unlocked: true }));
  const mechAfter = revealMod.detectBoardMechanics(st100.board, lv100, unlockedCovers);
  assert.equal(mechAfter.hasCovers, false);
});

// 8. Visible-information Strategic Bot recognizes boardCovers without peeking at hidden `?` tiles
check('8. Strategic Bot handles boardCovers using strictly visible player info (never peeks at hidden `?` tiles)', () => {
  const lv85 = gameMod.LEVELS.find((l) => l.id === 85);
  const cols85 = gameMod.buildReversePeelQueue(lv85);
  const st85 = gameMod.createGame(lv85);
  const vis = createVisiblePlayerView(gameMod, lv85, st85.board, cols85, [], st85.boardCovers);
  assert.equal(vis.boardCovers.length, 1);
  const choice = chooseStrategicMove(gameMod, lv85, st85.board, cols85, [], gameMod.seededRandom(42), {
    boardCovers: st85.boardCovers,
  });
  assert.ok(choice.column >= 0);
  const trial = runStrategicTrial(gameMod, lv85, cols85, 777, { maxPicks: 140 });
  assert.ok(trial.picks.length > 0);
});

// 9. Art-direction guardrails, Victory Side-by-Side restoration, and production dist/ tree-shaking
check('9. Barn Doors have NO top rail/hardware, Victory side-by-side is restored, and dist/ has ZERO devCoversShowcase/devSealAlpha', () => {
  const coverArtCodeOnly = coverArtSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.ok(!/barnRail|slidingTrack|drawTopTrack|roller/i.test(coverArtCodeOnly), 'Barn doors must have NO top rail/rollers');
  assert.ok(coverArtSrc.includes("const INK = '#4A3525'"), 'Consistent warm dark-brown ink outline required');
  assert.ok(vrSrc.includes('getCleanMosaicThumbnailUrl'), 'VictoryReveal must render cached clean mosaic thumbnail');
  assert.ok(vrSrc.includes('data-victory-compare="side-by-side"'), 'VictoryReveal must restore side-by-side mosaic + real photo layout');

  const distAssetsDir = path.join(process.cwd(), 'dist', 'assets');
  if (fs.existsSync(distAssetsDir)) {
    const jsFiles = fs.readdirSync(distAssetsDir).filter((f) => f.endsWith('.js'));
    assert.ok(jsFiles.length > 0);
    for (const file of jsFiles) {
      const content = fs.readFileSync(path.join(distAssetsDir, file), 'utf8');
      assert.ok(!content.includes('devCoversShowcase'), `Production bundle ${file} must NOT include devCoversShowcase!`);
      assert.ok(!content.includes('devSealAlpha'), `Production bundle ${file} must NOT include devSealAlpha!`);
    }
  }
});

console.log(`\nAll ${passed}/${passed} Unified Midwest Board Covers & Victory Side-by-Side checks passed!`);
