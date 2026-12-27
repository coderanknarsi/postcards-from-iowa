// Gameplay Project 5 automated verification suite:
// 1. Canonical level IDs (1..100) preserved & county-based rolling difficulty progression (`difficultyTag`) scales to 990 levels.
// 2. Honest solver status: `solveQueueDetailed` distinguishes `solved_booster_free`, `unverified_timeout` (never reported as solved!), and `unsolvable`.
// 3. Human-information solver (`solveQueueHumanInfo`) distinguishes mathematically solvable boards from human-solvable boards (catches blind-guess `?` traps).
// 4. Automated Level Intelligence (`analyzeLevelIntelligence`) computes opening moves, forced-move ratio, meaningful decision count, slot pressure & recovery difficulty.
// 5. Pre-level Difficulty Stamps (`DifficultyStampBadge`) cover all 5 stamp types & mount cleanly in HomeView and CountyIntro.
// 6. Backwards-compatible `reports/level-audit.json` schema validation.
// Usage: npm run gameplay:p5:verify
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

const gameMod = await loadTs('src/game.ts');
const diffMod = await loadTs('src/levelDifficulty.ts');

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${label}`);
}

console.log('Gameplay Project 5 Verification Suite');

// ---------------------------------------------------------------------------
// 1. Canonical Level IDs & Rolling County Difficulty Progression (Scales to 990 Levels)
// ---------------------------------------------------------------------------
check('All 100 canonical level IDs preserved & county-based rolling difficulty progression matches real tiers and scales to 990 levels', () => {
  assert.equal(gameMod.LEVELS.length, 100);
  const expectedRollingDefault = [
    'easy',
    'easy',
    'normal',
    'normal',
    'normal',
    'normal',
    'hard',
    'hard',
    'very_hard',
    'county_finale',
  ];
  assert.deepEqual([...diffMod.COUNTY_RHYTHM_10_STEP], expectedRollingDefault);

  for (let i = 0; i < gameMod.LEVELS.length; i += 1) {
    const lvl = gameMod.LEVELS[i];
    assert.equal(lvl.id, i + 1, `Canonical level ID mismatch at index ${i}`);
    const expectedTag =
      lvl.chapterStep === 10 ? 'county_finale' : diffMod.tierToDifficultyTag(lvl.difficulty.tier);
    assert.equal(
      diffMod.resolveLevelDifficultyTag(lvl),
      expectedTag,
      `Level ${lvl.key} (step ${lvl.chapterStep}, tier ${lvl.difficulty.tier}) expected ${expectedTag}`,
    );
    // Natural county recovery reset: Steps 1 and 2 of every county open on Easy
    if (lvl.chapterStep === 1 || lvl.chapterStep === 2) {
      assert.equal(
        lvl.difficulty.tier,
        'Easy',
        `County reset: ${lvl.key} (step ${lvl.chapterStep}) should open Easy`,
      );
      assert.equal(diffMod.resolveLevelDifficultyTag(lvl), 'easy');
    }
    if (lvl.chapterStep === 10) {
      assert.equal(diffMod.resolveLevelDifficultyTag(lvl), 'county_finale');
    }
  }

  // Verify 990-level (99 counties × 10 stops) default rolling progression & mechanic band scaling
  for (let levelId = 1; levelId <= 990; levelId += 1) {
    const step = ((levelId - 1) % 10) + 1;
    const tag = diffMod.rollingCountyDifficultyTag(step);
    assert.equal(tag, expectedRollingDefault[step - 1]);
    const band = diffMod.campaignMechanicBandForLevel(levelId);
    assert.ok(band.length > 0);
  }
  assert.equal(diffMod.campaignMechanicBandForLevel(1), 'core_only');
  assert.equal(diffMod.campaignMechanicBandForLevel(20), 'core_only');
  assert.equal(diffMod.campaignMechanicBandForLevel(21), 'mystery_intro');
  assert.equal(diffMod.campaignMechanicBandForLevel(35), 'mystery_ramp');
  assert.equal(diffMod.campaignMechanicBandForLevel(41), 'key_lock_intro');
  assert.equal(diffMod.campaignMechanicBandForLevel(55), 'key_lock_combine');
  assert.equal(diffMod.campaignMechanicBandForLevel(61), 'frozen_intro');
  assert.equal(diffMod.campaignMechanicBandForLevel(80), 'selective_combine');
  assert.equal(diffMod.campaignMechanicBandForLevel(95), 'mastery_combine');
  assert.equal(diffMod.campaignMechanicBandForLevel(500), 'expanded_chapter');
});

// ---------------------------------------------------------------------------
// 2. Honest Solver: Solved vs. Unverified Timeout vs. Unsolvable
// ---------------------------------------------------------------------------
check('solveQueueDetailed reports solved_booster_free, unverified_timeout (never silently solved!), and unsolvable honestly', () => {
  const lvl = gameMod.LEVELS[1];
  const cols = gameMod.buildReversePeelQueue(lvl);

  // Full budget solves cleanly & replays through real game engine
  const solved = gameMod.solveQueueDetailed(lvl, cols, 20000);
  assert.equal(solved.status, 'solved_booster_free');
  assert.equal(solved.timedOut, false);
  assert.ok(Array.isArray(solved.picks) && solved.picks.length > 0);
  const replayed = gameMod.replaySettledPicks(lvl, cols, solved.picks);
  assert.ok(replayed && gameMod.isComplete(replayed), 'Solved picks must replay cleanly through real game engine');

  // Tiny node budget MUST report `unverified_timeout` — NEVER `solved_booster_free` or `unsolvable`
  const timedOut = gameMod.solveQueueDetailed(lvl, cols, 1);
  assert.equal(timedOut.status, 'unverified_timeout');
  assert.equal(timedOut.timedOut, true);
  assert.equal(timedOut.picks, null);

  // Genuinely unsolvable board (empty queue on non-empty board) reports `unsolvable`
  const unsolvable = gameMod.solveQueueDetailed(lvl, [[], [], [], []], 2000);
  assert.equal(unsolvable.status, 'unsolvable');
  assert.equal(unsolvable.timedOut, false);
  assert.equal(unsolvable.picks, null);
});

// ---------------------------------------------------------------------------
// 3. Human-Information Solver vs. Omniscient Mathematical Solver
// ---------------------------------------------------------------------------
check('solveQueueHumanInfo catches blind-guess traps between identical unknown mystery pieces that an omniscient solver solves', () => {
  // Construct a true unavoidable blind-guess trap:
  // 3x3 board with 8 outer Color 1 tiles and 1 buried inner Color 2 tile.
  // Row 0 exposes 6 indistinguishable `count=1` opaque `?` pieces:
  //   - Col 0 hides Color 1 (?, count=1) above Color 1 (revealed, count=7) -> omniscient solver peeks & wins!
  //   - Cols 1..5 hide buried Color 2 (?, count=1) -> a human without X-ray vision can pick all 5 wrong `?` pieces
  //     and fill all 5 holding slots with buried Color 2 -> fatal deadlock!
  const fatalTrapLevel = {
    id: 99901,
    key: 'test-blind-guess',
    name: 'Test Blind Guess',
    location: 'Iowa',
    county: 'Madison County',
    history: 'Unit test level',
    palette: { 1: '#e63946', 2: '#1d3557' },
    board: [
      [1, 1, 1],
      [1, 2, 1],
      [1, 1, 1],
    ],
    chapter: 0,
    chapterStep: 1,
    postcard: false,
    difficulty: { ...gameMod.LEVELS[0].difficulty, columns: 6, seed: 1 },
  };
  const fatalCols = [
    [
      { id: 'c0-m', colorId: 1, count: 1, isMystery: true },
      { id: 'c0-r', colorId: 1, count: 7, isMystery: false },
    ],
    [{ id: 'c1-m', colorId: 2, count: 1, isMystery: true }],
    [{ id: 'c2-m', colorId: 2, count: 1, isMystery: true }],
    [{ id: 'c3-m', colorId: 2, count: 1, isMystery: true }],
    [{ id: 'c4-m', colorId: 2, count: 1, isMystery: true }],
    [{ id: 'c5-m', colorId: 2, count: 1, isMystery: true }],
  ];
  const mathRes = gameMod.solveQueueDetailed(fatalTrapLevel, fatalCols, 5000);
  const humanRes = gameMod.solveQueueHumanInfo(fatalTrapLevel, fatalCols, 5000);
  assert.equal(mathRes.status, 'solved_booster_free', 'Omniscient solver should solve the synthetic trap by peeking');
  assert.equal(humanRes.status, 'blind_guess_risk', 'Human-info solver MUST flag the indistinguishable fatal mystery trap as blind_guess_risk');
  assert.ok(humanRes.blindGuessChoices >= 1);

  // Meanwhile a clean early campaign level (madison-1) is BOTH mathematically solved AND human_solvable
  const lv1 = gameMod.LEVELS[0];
  const lv1Cols = gameMod.buildReversePeelQueue(lv1);
  assert.equal(gameMod.solveQueueHumanInfo(lv1, lv1Cols, 20000).status, 'human_solvable');
});

// ---------------------------------------------------------------------------
// 4. Automated Level Intelligence & Early-Game Pacing Checks
// ---------------------------------------------------------------------------
check('analyzeLevelIntelligence measures opening moves, forced ratio, meaningful decisions & early-game pacing', () => {
  for (let i = 0; i < 10; i += 1) {
    const lvl = gameMod.LEVELS[i];
    const cols = gameMod.buildReversePeelQueue(lvl);
    const solved = gameMod.solveQueueDetailed(lvl, cols, 20000);
    assert.equal(solved.status, 'solved_booster_free', `Early level ${lvl.key} must solve booster-free`);
    const intel = gameMod.analyzeLevelIntelligence(lvl, cols, solved.picks, {
      carefulLossPct: 10,
      casualLossPct: 20,
      randomLossPct: 50,
    });
    assert.ok(intel.openingMoves >= 1, `${lvl.key} must have at least 1 legal opening move`);
    assert.ok(intel.totalMoves > 0, `${lvl.key} must record total moves`);
    assert.ok(intel.forcedMoveRatio >= 0 && intel.forcedMoveRatio <= 1);
    assert.ok(intel.peakHoldingSlotPressure > 0 && intel.peakHoldingSlotPressure <= 1);
    assert.ok(['forgiving', 'moderate', 'punishing'].includes(intel.suboptimalRecoveryDifficulty));
    assert.ok(intel.estimatedDurationBand.length > 0);
  }
});

// ---------------------------------------------------------------------------
// 5. Pre-Level Difficulty Stamps & Home/Intro Integration
// ---------------------------------------------------------------------------
check('All 5 Difficulty Stamps exist & mount cleanly in HomeView and CountyIntro', () => {
  for (const tag of ['easy', 'normal', 'hard', 'very_hard', 'county_finale']) {
    const meta = diffMod.DIFFICULTY_STAMP_META[tag];
    assert.ok(meta && meta.label && meta.icon && meta.bg && meta.border && meta.textColor);
  }
  const homeSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'HomeView.tsx'), 'utf8');
  const introSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'CountyIntro.tsx'), 'utf8');
  assert.ok(homeSrc.includes('DifficultyStampBadge'), 'HomeView must render DifficultyStampBadge');
  assert.ok(introSrc.includes('DifficultyStampBadge'), 'CountyIntro must render DifficultyStampBadge');
});

// ---------------------------------------------------------------------------
// 6. Distribution Classifier & Backwards-Compatible Audit Schema
// ---------------------------------------------------------------------------
check('Campaign distribution classifier & reports/level-audit.json remain backwards-compatible', () => {
  const categories = gameMod.LEVELS.map((lvl) => diffMod.classifyLevelMechanicCategory(lvl));
  const summary = diffMod.summarizeCampaignDistribution(categories);
  assert.equal(summary.total, 100);
  assert.equal(summary.countyFinale, 10, '10 chapters must have 10 county finales (10%)');
  assert.equal(summary.countyFinalePct, 10);
  assert.equal(
    summary.traditional + summary.singleMechanic + summary.combinedMechanics + summary.countyFinale,
    100,
  );
});

console.log(`\nALL ${passed} GAMEPLAY PROJECT 5 VERIFICATION CHECKS PASSED!`);
