// Verifies every level is winnable and reports how hard it is.
// Usage: npm run levels:verify
import { buildSync } from 'esbuild';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { loadAndVerifyStagedManifest, parseStrictKeyFilter } from './staged-config.mjs';

const bundle = buildSync({ entryPoints: ['src/game.ts'], bundle: true, format: 'esm', write: false, loader: { '.json': 'json' } });
const engine = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
const diffBundle = buildSync({ entryPoints: ['src/levelDifficulty.ts'], bundle: true, format: 'esm', write: false, loader: { '.json': 'json' } });
const diffMod = await import(`data:text/javascript;base64,${Buffer.from(diffBundle.outputFiles[0].text).toString('base64')}`);
const mapBundle = buildSync({ entryPoints: ['src/countyIntroMap.ts'], bundle: true, format: 'esm', write: false, loader: { '.json': 'json' } });
const introMap = await import(`data:text/javascript;base64,${Buffer.from(mapBundle.outputFiles[0].text).toString('base64')}`);

const stagedArg = process.argv.find((arg) => arg.startsWith('--staged='))?.slice(9) ?? null;
const outDirArg = process.argv.find((arg) => arg.startsWith('--out-dir='))?.slice(10) ?? null;
const stagedContext = stagedArg ? loadAndVerifyStagedManifest(engine, diffMod, stagedArg) : null;
const sourceLevels = stagedContext ? stagedContext.resolvedLevels : engine.LEVELS;

const keyArgRaw = process.argv.find((arg) => arg.startsWith('--key='))?.slice(6) ?? null;
const filter = stagedContext
  ? parseStrictKeyFilter(keyArgRaw, new Set(sourceLevels.map((l) => l.key)))
  : keyArgRaw
    ? keyArgRaw.split(',')
    : null;
const levels = filter ? sourceLevels.filter((level) => filter.includes(level.key)) : sourceLevels;
assert.ok(levels.length, 'No matching campaign levels');
if (stagedContext && filter) {
  assert.equal(
    levels.length,
    filter.length,
    `Expected exactly ${filter.length} distinct requested keys, resolved ${levels.length}`,
  );
}

if (process.argv.includes('--recipes')) {
  const recipes = {};
  for (const level of levels) {
    const result = engine.findVerifiedCampaignQueue(level);
    assert.ok(result, `Could not find a runtime-verified queue for ${level.key}`);
    if (result.variant) recipes[level.key] = { variant: result.variant };
  }
  console.log(JSON.stringify(recipes, null, 2));
  process.exit(0);
}

const quick = process.argv.includes('--quick');
const RUNS = quick ? 0 : 200;
const TUTORIAL = 2;
// Loss-rate bands [min, max] in percent; keep in sync with scripts/tune-levels.mjs.
const BANDS = {
  Tutorial: { careful: [0, 5], random: [0, 45] },
  Easy: { careful: [0, 15], random: [35, 100] },
  Normal: { careful: [16, 52], random: [70, 100] },
  Hard: { careful: [53, 76], random: [90, 100] },
  'Super Hard': { careful: [77, 95], random: [96, 100] },
};
// Simulation noise: a level counts as in-band within this many points.
const SLACK = 8;
let failures = 0;
const offBand = [];

const cutoutKeys = new Set(['madison-6', 'warren-10', 'marion-9', 'polk-4']);
const legacyLevels = new Map(engine.LEGACY_CAMPAIGN_LEVELS.map((level) => [level.key, level]));
let cutoutLevels = 0;
let pollinationLevels = 0;
let cacheLevels = 0;
let keyLockLevels = 0;
let frozenLevels = 0;
let coverLevels = 0;
let quiltLevels = 0;
let tinyCrumbBlocks = 0;
const tails = [];
const auditLevels = [];

console.log('Level | Tier       | Blocks | Sizes  | ? | Solver | Real engine | Careful player loses | Casual player loses | Random tapper loses');
console.log('------|------------|--------|--------|---|--------|-------------|----------------------|---------------------|--------------------');
for (const level of levels) {
  if (engine.ILLUSTRATED_LEVEL_KEYS.has(level.key)) {
    const colors = new Set(level.board.flat().filter((cell) => cell > 0)).size;
    // Authentic vivid artwork colors without forcing muddy 10-15 color inflation on Hard/Super Hard.
    // Lower bound 4 allows punchy Colony-Flow-style outlined icons on any tier; upper bounds stay backwards-compatible.
    const [minColors, maxColors] = { Easy: [4, 9], Normal: [4, 11], Hard: [4, 13], 'Super Hard': [4, 15] }[level.difficulty.tier];
    assert.ok(level.board.length <= 36, `Illustrated board exceeds 36x36: ${level.key}`);
    assert.ok(colors >= minColors && colors <= maxColors, `${level.difficulty.tier} board uses ${colors} colors: ${level.key}`);
  } else if (cutoutKeys.has(level.key)) {
    assert.ok(level.board.some((row) => row.includes(0)), `Missing artwork cutout: ${level.key}`);
    cutoutLevels += 1;
  } else {
    const legacy = legacyLevels.get(level.key);
    assert.deepEqual(level.board, legacy.board, `Scenic board must retain its authored tiles: ${level.key}`);
    assert.deepEqual(level.palette, legacy.palette, `Scenic board must retain its authored colors: ${level.key}`);
  }
  const started = performance.now();
  const columns = engine.buildReversePeelQueue(level);
  const buildMs = performance.now() - started;
  const blocks = columns.flat();
  const sizes = blocks.map((block) => block.count);
  const boardColorTotals = new Map();
  for (const c of level.board.flat()) if (c > 0) boardColorTotals.set(c, (boardColorTotals.get(c) ?? 0) + 1);
  // Count splinter crumbs: any <5 tile block produced from a color that has >=6 tiles on the board.
  tinyCrumbBlocks += blocks.filter((b) => b.count < 5 && (boardColorTotals.get(b.colorId) ?? 0) >= 6).length;
  const solveDetailed = engine.solveQueueDetailed(level, columns, 20000);
  const picks = solveDetailed.picks;
  const humanSolve = engine.solveQueueHumanInfo(level, columns, 20000);
  const keyLockGraph = engine.validateKeyLockGraph(level, columns, 4000);
  assert.equal(
    keyLockGraph.valid,
    true,
    `Key & Lock dependency graph invalid on ${level.key}: ${JSON.stringify(keyLockGraph)}`,
  );
  const layout = level.campaignLayout;
  if (layout?.boardCovers?.length) {
    const size = level.board.length;
    const forbidden = new Set();
    for (const pt of layout.pollination?.region ?? []) forbidden.add(pt.y * size + pt.x);
    for (const pt of layout.pollination?.flowers ?? []) forbidden.add(pt.y * size + pt.x);
    for (const k of layout.keys ?? []) forbidden.add(k.y * size + k.x);
    for (const pt of layout.frozen ?? []) forbidden.add(pt.y * size + pt.x);
    const coverValidation = engine.validateBoardCovers(level.board, level.palette, layout.boardCovers, forbidden);
    assert.equal(
      coverValidation.valid,
      true,
      `Invalid boardCovers on ${level.key}: ${JSON.stringify(coverValidation.issues)}`,
    );
  }
  const colorCounts = (colors) => {
    const counts = new Map();
    for (const { color, units } of colors) counts.set(color, (counts.get(color) ?? 0) + units);
    return counts;
  };
  const initialBoard = engine.createGame(level).board;
  assert.deepEqual(
    colorCounts(blocks.map((block) => ({ color: block.colorId, units: block.count }))),
    colorCounts(
      initialBoard
        .flat()
        .filter((tile) => tile.state !== 'EMPTY')
        .map((tile) => ({ color: tile.colorId, units: engine.tileWorkUnits(tile) })),
    ),
    `Supply conservation (including 2-unit Frozen Tiles): ${level.key}`,
  );
  const activeColCounts = new Set();
  let sealOpened = false;
  let cacheDispatched = false;
  let allKeysCollected = false;
  let allCoversUnlocked = false;
  let lastPickStep = 0;
  let finalHarvestStartStep = null;
  let testedBundleCapacity = false;
  let peakSlots = 0;
  let maxSlotCapacity = 5;
  const real = picks && engine.replaySettledPicks(level, columns, picks, (state) => {
    peakSlots = Math.max(peakSlots, state.slots.length);
    maxSlotCapacity = Math.max(maxSlotCapacity, state.slotCapacity);
    const activeCols = state.columns.filter((column) => column.length > 0).length;
    if (activeCols > 0) activeColCounts.add(activeCols);
    if (finalHarvestStartStep === null && activeCols === 0 && engine.isFinalHarvestEligible(state)) {
      finalHarvestStartStep = state.simSteps;
    }
    if (layout.keys?.length) {
      const remainingKeyIds = engine.remainingKeys(state.board);
      const keyBlockedCol = state.columns.findIndex((column) => engine.isBlockKeyLocked(column[0], remainingKeyIds));
      if (keyBlockedCol >= 0) {
        assert.equal(engine.gameReducer(state, { type: 'SELECT', column: keyBlockedCol }), state, `Key padlock blocked dispatch: ${level.key}`);
      }
      if (remainingKeyIds.size === 0) allKeysCollected = true;
    }
    if (layout.pollination) {
      const needed = engine.remainingPollen(state.board);
      for (const { x, y } of layout.pollination.region) {
        const tile = state.board[y][x];
        if (needed > 0) assert.ok(tile.isSealed && tile.state === 'SOLID' && !tile.isAccessible, level.key);
        else assert.equal(tile.isSealed, false, level.key);
      }
      if (!needed) sealOpened = true;
      if (layout.pollination.cache) {
        const index = state.columns.findIndex((column) => column[0]?.pollenCache);
        if (index >= 0 && needed > 0) assert.equal(engine.gameReducer(state, { type: 'SELECT', column: index }), state);
        if (!needed && state.slots.some((slot) => slot.pollenCache)) cacheDispatched = true;
      }
    }
    if (layout.boardCovers?.length && state.boardCovers?.length) {
      for (const cov of state.boardCovers) {
        if (!cov.unlocked) {
          for (let r = cov.rect.r0; r <= cov.rect.r1; r += 1) {
            for (let c = cov.rect.c0; c <= cov.rect.c1; c += 1) {
              const t = state.board[r][c];
              if (t.state !== 'EMPTY') {
                assert.ok(t.isCovered && !t.isAccessible, `Locked cover ${cov.id} leaked accessibility on ${level.key}`);
              }
            }
          }
        }
      }
      if (state.boardCovers.every((c) => c.unlocked)) allCoversUnlocked = true;
    }
    if (level.difficulty.hitchTriples && !testedBundleCapacity && !engine.isJam(state)) {
      const index = state.columns.findIndex((column) => column[0] && engine.supplyBundleSize(state.columns, column[0]) === 3);
      if (index >= 0 && state.slots.length <= 2) {
        assert.equal(engine.gameReducer(state, { type: 'SELECT', column: index }).slots.length, state.slots.length + 3);
        const full = { ...state, slotCapacity: state.slots.length + 2 };
        assert.equal(engine.gameReducer(full, { type: 'SELECT', column: index }), full);
        testedBundleCapacity = true;
      }
    }
    lastPickStep = state.actionLog.at(-1)?.step ?? 0;
  });
  const realOk = Boolean(real);
  let visualTailSec = null;
  if (real) {
    assert.ok(activeColCounts.has(1), `Queue should narrow down to 1 active column at the end: ${level.key}`);
    const fhStart = finalHarvestStartStep !== null ? Math.max(lastPickStep, finalHarvestStartStep) : real.simSteps;
    const normalTailSteps = Math.max(0, fhStart - lastPickStep);
    const fhTailSteps = Math.max(0, real.simSteps - fhStart);
    const fhMult = engine.playbackMultiplier(1, true, false);
    visualTailSec = normalTailSteps * engine.SIM_STEP_SECONDS + (fhTailSteps * engine.SIM_STEP_SECONDS) / fhMult;
    tails.push(visualTailSec);
    if (layout.pollination) {
      assert.ok(sealOpened, `Seal never opened: ${level.key}`);
      pollinationLevels += 1;
      if (layout.pollination.cache) {
        assert.ok(cacheDispatched, `Field Cache was not used after opening: ${level.key}`);
        cacheLevels += 1;
      }
    }
    if (layout.keys?.length) {
      assert.ok(allKeysCollected, `Board keys never collected: ${level.key}`);
      keyLockLevels += 1;
    }
    if (layout.frozen?.length) {
      frozenLevels += 1;
    }
    if (layout.boardCovers?.length) {
      assert.ok(allCoversUnlocked, `Board covers never unlocked: ${level.key}`);
      coverLevels += 1;
    }
    if (level.difficulty.hitchTriples) {
      assert.ok(testedBundleCapacity, `Triple never became a legal choice: ${level.key}`);
      quiltLevels += 1;
    }
  }
  if (!picks || !realOk) failures += 1;

  const lossRate = (carefulness) => {
    const random = engine.seededRandom(level.id * 7919);
    let losses = 0;
    for (let run = 0; run < RUNS; run += 1) {
      if (!engine.simulateCasualPlayer(level, columns, random, carefulness)) losses += 1;
    }
    return Math.round((losses / RUNS) * 100);
  };
  const pct = (value) => quick ? ' — '.padStart(4) : `${value}%`.padStart(4);
  const careful = quick ? NaN : lossRate(0.9);
  const casual = quick ? NaN : lossRate(0.6);
  const randomTapper = quick ? NaN : lossRate(0);
  const bandName = level.id <= TUTORIAL ? 'Tutorial' : level.difficulty.tier;
  const bands = BANDS[bandName] ?? BANDS.Hard;
  const outside = (value, [lo, hi]) => value < lo - SLACK || value > hi + SLACK;
  const flag = outside(careful, bands.careful) || outside(randomTapper, bands.random);
  if (flag) offBand.push(`${level.id} ${level.key} (${bandName}): careful ${careful}%, random ${randomTapper}%`);

  const tileCount = level.board.flat().filter((cell) => cell > 0).length;
  const colorCount = boardColorTotals.size;
  const mysteryCount = blocks.filter((block) => block.isMystery).length;
  const tailSec = visualTailSec !== null ? Number(visualTailSec.toFixed(2)) : null;
  const solverStatus =
    solveDetailed.status === 'solved_booster_free' && realOk
      ? 'solved_booster_free'
      : solveDetailed.status === 'unverified_timeout'
        ? 'unverified_timeout'
        : 'unsolvable';
  const humanSolvableStatus =
    solverStatus === 'unverified_timeout'
      ? 'unverified_timeout'
      : solverStatus === 'unsolvable'
        ? 'unsolvable'
        : humanSolve.status;
  const intel = engine.analyzeLevelIntelligence(level, columns, picks, {
    carefulLossPct: Number.isNaN(careful) ? null : careful,
    casualLossPct: Number.isNaN(casual) ? null : casual,
    randomLossPct: Number.isNaN(randomTapper) ? null : randomTapper,
    peakSlotsOverride: peakSlots,
    slotCapacityOverride: maxSlotCapacity,
  });
  const difficultyTag = diffMod.resolveLevelDifficultyTag(level);
  const mechanicCategory = diffMod.classifyLevelMechanicCategory(level, columns);
  const levelFlags = [];
  if (solverStatus === 'unverified_timeout') levelFlags.push('unverified_timeout');
  if (solverStatus === 'unsolvable') levelFlags.push('unsolvable');
  if (humanSolvableStatus === 'blind_guess_risk') levelFlags.push('blind_guess_risk');
  if (flag) levelFlags.push('outside_tier_band');
  if (peakSlots >= maxSlotCapacity) levelFlags.push('high_slot_pressure');
  if (intel.meaningfulDecisionCount <= 1 && intel.totalMoves > 2) levelFlags.push('zero_choice_trivial');
  if (intel.suboptimalRecoveryDifficulty === 'punishing' && difficultyTag === 'easy') levelFlags.push('punishing_trap');
  if (tailSec !== null && tailSec > 9) levelFlags.push('long_endgame_tail');
  auditLevels.push({
    id: level.id,
    key: level.key,
    name: level.name,
    county: level.county,
    chapter: level.chapter,
    chapterStep: level.chapterStep,
    tier: level.difficulty.tier,
    difficultyTag,
    mechanicCategory,
    boardSize: `${level.board.length}x${level.board[0]?.length ?? level.board.length}`,
    tileCount,
    colorCount,
    blockCount: blocks.length,
    minBlockSize: Math.min(...sizes),
    maxBlockSize: Math.max(...sizes),
    mysteryCount,
    hasKeys: Boolean(layout.keys?.length),
    keyLockGraphValid: keyLockGraph.valid,
    hasPollination: Boolean(layout.pollination),
    hasFieldCache: Boolean(layout.pollination?.cache),
    hasTripleBundles: Boolean(level.difficulty.hitchTriples),
    hasFrozen: Boolean(layout.frozen?.length),
    frozenCount: layout.frozen?.length ?? 0,
    solverStatus,
    humanSolvableStatus,
    engineReplayOk: realOk,
    openingMoves: intel.openingMoves,
    peakSlots: intel.peakSlots,
    slotCapacity: intel.slotCapacity,
    peakHoldingSlotPressure: intel.peakHoldingSlotPressure,
    forcedMoveRatio: intel.forcedMoveRatio,
    meaningfulDecisionCount: intel.meaningfulDecisionCount,
    suboptimalRecoveryDifficulty: intel.suboptimalRecoveryDifficulty,
    carefulLossPct: Number.isNaN(careful) ? null : careful,
    casualLossPct: Number.isNaN(casual) ? null : casual,
    randomLossPct: Number.isNaN(randomTapper) ? null : randomTapper,
    outsideTierBand: Boolean(flag),
    finalTapToClearSec: tailSec,
    buildMs: Math.round(buildMs),
    estimatedDurationBand: intel.estimatedDurationBand,
    flags: levelFlags,
  });

  console.log(
    [
      String(level.id).padEnd(5),
      level.difficulty.tier.padEnd(10),
      String(blocks.length).padEnd(6),
      `${Math.min(...sizes)}-${Math.max(...sizes)}`.padEnd(6),
      String(blocks.filter((block) => block.isMystery).length),
      (picks ? 'win' : 'NONE').padEnd(6),
      (realOk ? 'win' : 'FAIL').padEnd(11),
      pct(careful).padEnd(20),
      pct(casual).padEnd(19),
      `${pct(randomTapper)}${flag ? ' <- outside tier band' : ''}   (built in ${buildMs.toFixed(0)}ms)`,
    ].join(' | '),
  );
}

if (!filter) {
  assert.ok(pollinationLevels >= 20 && cacheLevels >= 8 && keyLockLevels >= 20 && quiltLevels >= 10, 'Missing campaign mechanics');
  assert.equal(tinyCrumbBlocks, 0, `Expected 0 tiny (<5 tile) crumb blocks across campaign, found ${tinyCrumbBlocks}`);
}
const daily = engine.dailyChallengeLevel('2026-12-03');
assert.equal(
  createHash('sha256').update(JSON.stringify([daily.board, engine.createGame(daily).columns])).digest('hex'),
  'cba3cda20faefff3724ac282359143bad0484c3356a53bf1f45160d97815ce89',
  'The campaign redesign must not change Daily Harvest',
);
tails.sort((a, b) => a - b);
console.log(`\n${cutoutLevels} authored cutouts, ${keyLockLevels} Color Key & Padlock levels, ${frozenLevels} Frozen Tile levels, ${coverLevels} Board Cover levels, ${pollinationLevels} pollination levels (${cacheLevels} with Field Caches), ${quiltLevels} triple-bundle levels, ${tinyCrumbBlocks} crumb blocks (<5 tiles).`);
if (tails.length) console.log(`Settled-plan final tap to clear: median ${tails[Math.floor(tails.length / 2)]?.toFixed(2)}s; p90 ${tails[Math.floor(tails.length * 0.9)]?.toFixed(2)}s.`);
if (!filter) assert.ok(tails[Math.floor(tails.length / 2)] <= 6, 'The typical settled-plan finale must finish within six seconds.');

if (offBand.length > 0) {
  console.warn(`\n${offBand.length} level(s) outside their difficulty band (run npm run levels:tune):`);
  offBand.forEach((line) => console.warn(`  ${line}`));
}

// County Showcase: every stop is tagged, and each county's stops are spread across categories (see COUNTY_SHOWCASE.md).
for (const level of engine.LEVELS) assert.ok(engine.STOP_CATEGORIES[level.key], `Missing showcase category: ${level.key}`);
if (!filter) {
  console.log('\nCounty showcase spread:');
  for (const chapter of engine.CHAPTERS) {
    const keys = chapter.levelIds.map((id) => engine.LEVELS.find((level) => level.id === id).key);
    const coverage = engine.showcaseCoverage(chapter.county, keys);
    const spread = Object.entries(coverage.counts)
      .sort((a, b) => b[1] - a[1])
      .map(([category, count]) => `${category}${count > 1 ? `×${count}` : ''}`)
      .join(', ');
    const flag = coverage.warnings.length ? `  <- ${coverage.warnings.join('; ')}` : '';
    console.log(`  ${chapter.county.padEnd(17)} ${spread}${flag}`);
  }
}

// County intro map: every campaign county is on the map, and once zoomed in its own name, county seat, and at
// least one of its landmarks are labeled (add landmarks to scripts/iowa-places.json, then node scripts/build-iowa-map.mjs).
if (!filter) console.log('\nCounty intro map labels:');
for (const chapter of engine.CHAPTERS) {
  const target = introMap.findMapCounty(chapter.county);
  assert.ok(target, `County intro: ${chapter.county} is not on the Iowa map`);
  const { counties, places } = introMap.introLabels(target);
  const own = places.filter(({ place }) => place.county === target.name);
  assert.ok(counties.some((label) => label.county === target), `County intro: ${chapter.county} name label is crowded out`);
  assert.ok(
    own.some(({ place }) => place.kind === 'seat' || place.kind === 'capital'),
    `County intro: ${chapter.county} seat label is missing or crowded out`,
  );
  assert.ok(
    own.some(({ place }) => place.kind === 'landmark'),
    `County intro: ${chapter.county} has no labeled landmark (add one to scripts/iowa-places.json)`,
  );
  if (!filter) {
    const names = own.map(({ place }) => place.name).join(', ');
    console.log(`  ${chapter.county.padEnd(17)} ${names}  (+${places.length - own.length} nearby, ${counties.length - 1} neighbors)`);
  }
}

if (!filter && !stagedContext) {
  const auditDir = path.join(process.cwd(), 'reports');
  fs.mkdirSync(auditDir, { recursive: true });
  const medianTail = tails.length ? Number(tails[Math.floor(tails.length / 2)].toFixed(2)) : null;
  const p90Tail = tails.length ? Number(tails[Math.floor(tails.length * 0.9)].toFixed(2)) : null;
  const auditReport = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    quickMode: quick,
    simulationRunsPerLevel: RUNS,
    summary: {
      totalLevels: auditLevels.length,
      solvedBoosterFree: auditLevels.filter((l) => l.solverStatus === 'solved_booster_free').length,
      unverifiedTimeout: auditLevels.filter((l) => l.solverStatus === 'unverified_timeout').length,
      unsolvable: auditLevels.filter((l) => l.solverStatus === 'unsolvable').length,
      humanSolvable: auditLevels.filter((l) => l.humanSolvableStatus === 'human_solvable').length,
      blindGuessRisk: auditLevels.filter((l) => l.humanSolvableStatus === 'blind_guess_risk').length,
      outsideTierBand: auditLevels.filter((l) => l.outsideTierBand).length,
      highSlotPressure: auditLevels.filter((l) => l.flags.includes('high_slot_pressure')).length,
      longEndgameTail: auditLevels.filter((l) => l.flags.includes('long_endgame_tail')).length,
      medianFinalTapToClearSec: medianTail,
      p90FinalTapToClearSec: p90Tail,
      tinyCrumbBlocks,
      distribution: diffMod.summarizeCampaignDistribution(auditLevels.map((l) => l.mechanicCategory)),
    },
    levels: auditLevels,
  };
  const auditPath = path.join(auditDir, 'level-audit.json');
  fs.writeFileSync(auditPath, JSON.stringify(auditReport, null, 2) + '\n', 'utf8');
  console.log(`\nWrote static level quality audit to ${auditPath}`);
}

if (stagedContext) {
  const stagedOutDir = path.resolve(outDirArg ?? path.dirname(stagedContext.manifestPath));
  fs.mkdirSync(stagedOutDir, { recursive: true });
  const proposedSet = new Set(stagedContext.overriddenKeys);
  const keepSet = new Set(stagedContext.keepKeys);
  const keepExceptionSet = new Set(stagedContext.keepExceptionKeys ?? []);
  const unresolvedSet = new Set(stagedContext.unresolvedKeys);
  const proposedAudits = auditLevels.filter((l) => proposedSet.has(l.key));
  const keepAudits = auditLevels.filter((l) => keepSet.has(l.key));
  const keepExceptionAudits = auditLevels.filter((l) => keepExceptionSet.has(l.key));
  const unresolvedAudits = auditLevels.filter((l) => unresolvedSet.has(l.key));
  const blindGuessKeys = auditLevels.filter((l) => l.humanSolvableStatus === 'blind_guess_risk').map((l) => l.key);
  const timeoutKeys = auditLevels
    .filter((l) => l.solverStatus === 'unverified_timeout' || l.humanSolvableStatus === 'unverified_timeout')
    .map((l) => l.key);
  const failedProposed = proposedAudits.filter(
    (l) => l.solverStatus !== 'solved_booster_free' || !l.engineReplayOk || l.humanSolvableStatus === 'blind_guess_risk',
  );
  if (failedProposed.length > 0) {
    failures += failedProposed.length;
    console.error(`\n[STAGED FAIL] ${failedProposed.length} proposed override(s) failed solver/replay/fairness gate: ${failedProposed.map((l) => l.key).join(', ')}`);
  }
  if (tinyCrumbBlocks > 0) {
    failures += 1;
    console.error(`\n[STAGED FAIL] Found ${tinyCrumbBlocks} tiny (<5 tile) crumb block(s) in staged pilot run.`);
  }
  const stagedSummary = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    stagedManifest: path.relative(process.cwd(), stagedContext.manifestPath).replace(/\\/g, '/'),
    requestedKeyCount: filter ? filter.length : auditLevels.length,
    verifiedDistinctKeys: auditLevels.length,
    dispositions: {
      proposed: proposedAudits.map((l) => l.key),
      keep: keepAudits.map((l) => l.key),
      keepException: keepExceptionAudits.map((l) => l.key),
      unresolved: unresolvedAudits.map((l) => l.key),
    },
    totals: {
      solvedBoosterFree: auditLevels.filter((l) => l.solverStatus === 'solved_booster_free').length,
      realEngineReplayVerified: auditLevels.filter((l) => l.engineReplayOk).length,
      humanSolvable: auditLevels.filter((l) => l.humanSolvableStatus === 'human_solvable').length,
      blindGuessRisk: blindGuessKeys.length,
      blindGuessKeys,
      timeouts: timeoutKeys.length,
      timeoutKeys,
      tinyCrumbBlocks,
    },
    campaignMechanicCounts: stagedContext.campaignMechanicCounts,
    levels: auditLevels,
  };
  const stagedVerifyPath = path.join(stagedOutDir, 'staged-verify-levels.json');
  fs.writeFileSync(stagedVerifyPath, JSON.stringify(stagedSummary, null, 2) + '\n', 'utf8');
  console.log('\n=== Staged Pilot Verification Summary (verify-levels) ===');
  console.log(`  Distinct keys verified:  ${auditLevels.length}${filter ? ` / ${filter.length} requested` : ''}`);
  console.log(`  PROPOSED overrides (${proposedAudits.length}): ${proposedAudits.map((l) => l.key).join(', ') || '(none)'}`);
  console.log(`  KEEP originals     (${keepAudits.length}): ${keepAudits.map((l) => l.key).join(', ') || '(none)'}`);
  if (keepExceptionAudits.length > 0) {
    console.log(`  KEEP_EXCEPTION     (${keepExceptionAudits.length}): ${keepExceptionAudits.map((l) => l.key).join(', ')}`);
  }
  console.log(`  UNRESOLVED         (${unresolvedAudits.length}): ${unresolvedAudits.map((l) => l.key).join(', ') || '(none)'}`);
  console.log(`  Booster-free solved:     ${stagedSummary.totals.solvedBoosterFree} / ${auditLevels.length}`);
  console.log(`  Real-engine replay OK:   ${stagedSummary.totals.realEngineReplayVerified} / ${auditLevels.length}`);
  console.log(`  Human-info solvable:     ${stagedSummary.totals.humanSolvable} / ${auditLevels.length} (blind_guess_risk=${blindGuessKeys.length}, timeouts=${timeoutKeys.length})`);
  console.log(`  Wrote pilot summary ->   ${stagedVerifyPath}`);
}

if (failures > 0) {
  console.error(`\n${failures} level(s) could not be proven winnable.`);
  process.exitCode = 1;
}
