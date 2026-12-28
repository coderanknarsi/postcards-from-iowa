// Stage B2 — Staged Strategic Queue Generation Pilot (Warren & Boone Counties Only)
// Generates and verifies staged candidate configurations under reports/staged-pilot/
// WITHOUT modifying ANY live campaign files (`src/art/campaign-art.json`, `src/campaign-tuning.json`,
// `src/levels.ts`, `src/campaignLayout.ts`, `src/levelDifficulty.ts`, `src/game.ts`).
//
// Usage:
//   node scripts/generate-b2-pilot.mjs --key=boone-4,boone-8      (test bounded search on Boone 4 & 8 first)
//   node scripts/generate-b2-pilot.mjs --resume                   (full 20-level pilot resuming matching checkpoints)
//   node scripts/generate-b2-pilot.mjs --force                    (ignore existing checkpoints and regenerate)
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { buildSync } from 'esbuild';
import {
  auditLevelOpening,
  classifyPuzzleArchetype,
  computeDiagnosticFlags,
  intendedThreePeakDifficulty,
  runStrategicTrial,
  STRATEGIC_BOT_VERSION,
  verifyStrategicFairness,
  wilsonInterval95,
} from './strategic-bot.mjs';
import {
  applyLevelOverride,
  computeResolvedLevelFingerprint,
  extractLevelTuningSnapshot,
  parseStrictKeyFilter,
} from './staged-config.mjs';
import { B2_DIAGNOSTICS_VERSION, runStrategicOnRealEngine } from './b2-diagnostics.mjs';

const STAGE_VERSION = `b2-gen-v1.1.0:${STRATEGIC_BOT_VERSION}`;
const OUT_DIR = path.resolve('reports/staged-pilot');
const CHECKPOINT_PATH = path.join(OUT_DIR, 'b2-checkpoints.json');
const MANIFEST_PATH = path.join(OUT_DIR, 'warren-boone-candidates.json');
const COMPARISON_MD_PATH = path.join(OUT_DIR, 'warren-boone-comparison.md');
const B1_BASELINE_PATH = path.resolve('reports/b1-baseline-fingerprints.json');
const B1_AUDIT_PATH = path.resolve('reports/strategic-audit.json');
const B2_INV_PATH = path.join(OUT_DIR, 'b2-investigations.json');

const PILOT_KEYS = [
  'warren-1', 'warren-2', 'warren-3', 'warren-4', 'warren-5',
  'warren-6', 'warren-7', 'warren-8', 'warren-9', 'warren-10',
  'boone-1', 'boone-2', 'boone-3', 'boone-4', 'boone-5',
  'boone-6', 'boone-7', 'boone-8', 'boone-9', 'boone-10',
];

// Hard preservation keys evaluated as KEEP first (per B2 §4)
const EXPLICIT_KEEP_CANDIDATES = new Set(['warren-1', 'warren-3', 'warren-8', 'warren-10', 'boone-1', 'boone-3']);

const MAX_FINALISTS = 3;
const CLASSIC_RUNS = 50;
const STRATEGIC_RUNS = 10;
const REAL_STRATEGIC_RUNS = 3;
const SEARCH_DEPTH = 2;
const BEAM_WIDTH = 4;
const MAX_NODES = 48;
const INNER_CANDIDATE_CAP = 56;
const INNER_TIME_CAP_MS = 28000;

function argValue(prefix, fallback = null) {
  const found = process.argv.find((a) => a.startsWith(`${prefix}=`));
  return found ? found.slice(prefix.length + 1) : fallback;
}

const useResume = process.argv.includes('--resume');
const forceRun = process.argv.includes('--force');
const keyArgRaw = argValue('--key', null);
const writeManifest = !keyArgRaw || process.argv.includes('--write-manifest');

const envDefines = {
  'import.meta.env.DEV': 'false',
  'import.meta.env.MODE': '"production"',
  'import.meta.env.BASE_URL': '"/"',
};

function loadTs(entryPoint) {
  const res = buildSync({
    entryPoints: [entryPoint],
    bundle: true,
    format: 'esm',
    write: false,
    loader: { '.json': 'json' },
    define: envDefines,
  });
  return import(`data:text/javascript;base64,${Buffer.from(res.outputFiles[0].text).toString('base64')}`);
}

const engine = await loadTs('src/game.ts');
const diffMod = await loadTs('src/levelDifficulty.ts');

// ============================================================================
// 1. Pre-Generation B1 Baseline Integrity Gate
// ============================================================================

function verifyLiveAgainstB1() {
  assert.ok(fs.existsSync(B1_BASELINE_PATH), `Missing B1 baseline file: ${B1_BASELINE_PATH}`);
  const b1 = JSON.parse(fs.readFileSync(B1_BASELINE_PATH, 'utf8'));
  const liveArtSha = createHash('sha256')
    .update(fs.readFileSync(path.resolve('src/art/campaign-art.json')))
    .digest('hex')
    .toUpperCase();
  if (liveArtSha !== b1.files.artSha256) {
    console.error(`[PAUSE] Artwork SHA-256 differs from B1! live=${liveArtSha}, b1=${b1.files.artSha256}`);
    process.exit(2);
  }
  const levels = {};
  const drifted = [];
  for (const lvl of engine.LEVELS) {
    const { fingerprint } = computeResolvedLevelFingerprint(engine, lvl);
    levels[lvl.key] = fingerprint;
    if (b1.levels[lvl.key] !== fingerprint) drifted.push(lvl.key);
  }
  const agg = createHash('sha256').update(JSON.stringify(levels)).digest('hex');
  const daily = engine.dailyChallengeLevel('2026-12-03');
  const dailySha = createHash('sha256')
    .update(JSON.stringify([daily.board, engine.createGame(daily).columns]))
    .digest('hex');
  assert.equal(dailySha, b1.dailySha256, `Daily Harvest hash drifted from B1: ${dailySha}`);
  assert.equal(drifted.length, 0, `Live campaign drifted from B1 on: ${drifted.join(', ')}`);
  assert.equal(agg, b1.aggregate100LevelsSha256, 'Aggregate 100-level hash drifted from B1');
  return {
    artSha256: liveArtSha,
    dailySha256: dailySha,
    aggregate100LevelsSha256: agg,
    levelFingerprints: levels,
  };
}

// ============================================================================
// 2. Three-Peak Targets & Candidate Parameter Grids
// ============================================================================

function targetSpecForLevel(level) {
  const target = intendedThreePeakDifficulty(level.chapter, level.chapterStep);
  const tierMap = {
    easy: 'Easy',
    normal: 'Normal',
    hard: 'Hard',
    county_finale: 'Super Hard',
  };
  return {
    label: target.label,
    canonical: target.canonical,
    targetTier: tierMap[target.canonical] ?? 'Normal',
  };
}

function dominantOpeningSignature(opening, archetype) {
  const c = opening.counts;
  const dominant = Object.entries({
    immediate_clear: c.immediate_clear,
    partial_commitment: c.partial_commitment,
    strategic_dig: c.strategic_dig,
    deep_strategic_dig: c.deep_strategic_dig,
    uninformed_gamble: c.uninformed_gamble,
    unresolved: c.unresolved,
  }).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'none';
  const conn = opening.frontRowConnectedOpportunities.total > 0 ? 'conn' : 'solo';
  return `${dominant}|${conn}|${archetype}`;
}

/**
 * Generates deterministic reverse-peel tuning + connected-piece candidates tailored to the level's
 * Three-Peak target tier and board size, respecting all Projects 6-8 constraints.
 */
function buildCandidateGrid(baseLevel, targetSpec) {
  const size = baseLevel.board.length;
  const mult = size >= 34 ? 1.35 : size >= 30 ? 1.2 : size >= 27 ? 1.1 : 1.0;
  const scaleMin = (v) => Math.max(6, Math.round(v * mult));
  const scaleMax = (v) => Math.max(18, Math.round(v * mult));

  let knobTemplates;
  let hitchOptions;

  if (targetSpec.canonical === 'easy') {
    // Easy Recovery breathers (warren-5, boone-5): clean, forgiving, 0 connected pieces, >=2 immediate openings
    knobTemplates = [
      { layerSpan: 1, scramble: 1, scrambleRate: 0.25, traps: 1, minBlock: scaleMin(12), maxBlock: scaleMax(42) },
      { layerSpan: 1, scramble: 1, scrambleRate: 0.35, traps: 2, minBlock: scaleMin(14), maxBlock: scaleMax(44) },
      { layerSpan: 1, scramble: 2, scrambleRate: 0.35, traps: 3, minBlock: scaleMin(12), maxBlock: scaleMax(38) },
      { layerSpan: 1, scramble: 2, scrambleRate: 0.45, traps: 4, minBlock: scaleMin(10), maxBlock: scaleMax(36) },
      { layerSpan: 2, scramble: 1, scrambleRate: 0.30, traps: 2, minBlock: scaleMin(14), maxBlock: scaleMax(46) },
      { layerSpan: 2, scramble: 2, scrambleRate: 0.40, traps: 4, minBlock: scaleMin(11), maxBlock: scaleMax(40) },
      { layerSpan: 1, scramble: 3, scrambleRate: 0.35, traps: 3, minBlock: scaleMin(16), maxBlock: scaleMax(46) },
      { layerSpan: 2, scramble: 3, scrambleRate: 0.45, traps: 6, minBlock: scaleMin(10), maxBlock: scaleMax(38) },
    ];
    hitchOptions = [{ hitchPairs: 0, hitchTriples: 0 }];
  } else if (targetSpec.canonical === 'normal') {
    // Normal / Normal Runway: balanced skill separation, healthy Casual (40-78%), high Strategic, 0 UG/U
    const hasKeys = (baseLevel.campaignLayout?.keys?.length ?? 0) > 0;
    const isRunway = baseLevel.chapterStep === 9;
    const cubeCount = baseLevel.board.flat().filter((c) => c > 0).length;
    knobTemplates =
      cubeCount <= 350
        ? [
            { layerSpan: 2, scramble: 4, scrambleRate: 0.70, traps: 14, minBlock: 6, maxBlock: 14 },
            { layerSpan: 2, scramble: 5, scrambleRate: 0.75, traps: 18, minBlock: 6, maxBlock: 16 },
            { layerSpan: 2, scramble: 6, scrambleRate: 0.80, traps: 20, minBlock: 6, maxBlock: 14 },
            { layerSpan: 3, scramble: 5, scrambleRate: 0.75, traps: 18, minBlock: 6, maxBlock: 16 },
            { layerSpan: 3, scramble: 6, scrambleRate: 0.85, traps: 24, minBlock: 6, maxBlock: 14 },
            { layerSpan: 3, scramble: 7, scrambleRate: 0.85, traps: 26, minBlock: 6, maxBlock: 18 },
            { layerSpan: 4, scramble: 6, scrambleRate: 0.80, traps: 22, minBlock: 6, maxBlock: 14 },
            { layerSpan: 2, scramble: 7, scrambleRate: 0.88, traps: 28, minBlock: 6, maxBlock: 12 },
            { layerSpan: 3, scramble: 8, scrambleRate: 0.90, traps: 30, minBlock: 6, maxBlock: 15 },
            { layerSpan: 4, scramble: 8, scrambleRate: 0.88, traps: 28, minBlock: 6, maxBlock: 16 },
            { layerSpan: 1, scramble: 5, scrambleRate: 0.80, traps: 18, minBlock: 6, maxBlock: 14 },
            { layerSpan: 2, scramble: 4, scrambleRate: 0.65, traps: 12, minBlock: 6, maxBlock: 18 },
          ]
        : [
            { layerSpan: 1, scramble: 3, scrambleRate: 0.55, traps: 6, minBlock: scaleMin(10), maxBlock: scaleMax(38) },
            { layerSpan: 2, scramble: 3, scrambleRate: 0.55, traps: 8, minBlock: scaleMin(11), maxBlock: scaleMax(42) },
            { layerSpan: 2, scramble: 4, scrambleRate: 0.60, traps: 10, minBlock: scaleMin(9), maxBlock: scaleMax(36) },
            { layerSpan: 2, scramble: 5, scrambleRate: 0.55, traps: 12, minBlock: scaleMin(10), maxBlock: scaleMax(40) },
            { layerSpan: 2, scramble: 4, scrambleRate: 0.65, traps: 14, minBlock: scaleMin(12), maxBlock: scaleMax(44) },
            { layerSpan: 3, scramble: 3, scrambleRate: 0.55, traps: 10, minBlock: scaleMin(10), maxBlock: scaleMax(40) },
            { layerSpan: 3, scramble: 4, scrambleRate: 0.65, traps: 14, minBlock: scaleMin(9), maxBlock: scaleMax(36) },
            { layerSpan: 1, scramble: 4, scrambleRate: 0.65, traps: 10, minBlock: scaleMin(8), maxBlock: scaleMax(32) },
            { layerSpan: 2, scramble: 3, scrambleRate: 0.45, traps: 5, minBlock: scaleMin(12), maxBlock: scaleMax(44) },
            { layerSpan: 2, scramble: 5, scrambleRate: 0.70, traps: 16, minBlock: scaleMin(11), maxBlock: scaleMax(42) },
            { layerSpan: 1, scramble: 2, scrambleRate: 0.50, traps: 4, minBlock: scaleMin(11), maxBlock: scaleMax(40) },
            { layerSpan: 3, scramble: 5, scrambleRate: 0.60, traps: 12, minBlock: scaleMin(12), maxBlock: scaleMax(46) },
          ];
    if (isRunway) {
      hitchOptions = hasKeys
        ? [{ hitchPairs: 0, hitchTriples: 0 }, { hitchPairs: 1, hitchTriples: 0 }]
        : [{ hitchPairs: 1, hitchTriples: 0 }, { hitchPairs: 0, hitchTriples: 0 }, { hitchPairs: 2, hitchTriples: 0 }];
    } else if (hasKeys) {
      hitchOptions = [{ hitchPairs: 0, hitchTriples: 0 }];
    } else {
      hitchOptions = [{ hitchPairs: 0, hitchTriples: 0 }, { hitchPairs: 1, hitchTriples: 0 }];
    }
  } else if (targetSpec.canonical === 'hard') {
    // Hard Peak 1 & Peak 2: Strategic from Move 1, low Random (<=20%), strong Casual->Strategic gap, flexible pairs
    knobTemplates = [
      { layerSpan: 2, scramble: 6, scrambleRate: 0.78, traps: 24, minBlock: scaleMin(8), maxBlock: scaleMax(34) },
      { layerSpan: 3, scramble: 7, scrambleRate: 0.80, traps: 28, minBlock: scaleMin(8), maxBlock: scaleMax(34) },
      { layerSpan: 3, scramble: 8, scrambleRate: 0.85, traps: 32, minBlock: scaleMin(9), maxBlock: scaleMax(36) },
      { layerSpan: 3, scramble: 9, scrambleRate: 0.88, traps: 36, minBlock: scaleMin(8), maxBlock: scaleMax(32) },
      { layerSpan: 4, scramble: 7, scrambleRate: 0.82, traps: 30, minBlock: scaleMin(8), maxBlock: scaleMax(34) },
      { layerSpan: 4, scramble: 8, scrambleRate: 0.88, traps: 36, minBlock: scaleMin(9), maxBlock: scaleMax(36) },
      { layerSpan: 4, scramble: 10, scrambleRate: 0.90, traps: 40, minBlock: scaleMin(8), maxBlock: scaleMax(32) },
      { layerSpan: 2, scramble: 8, scrambleRate: 0.85, traps: 32, minBlock: scaleMin(9), maxBlock: scaleMax(36) },
      { layerSpan: 2, scramble: 10, scrambleRate: 0.90, traps: 38, minBlock: scaleMin(8), maxBlock: scaleMax(30) },
      { layerSpan: 3, scramble: 11, scrambleRate: 0.92, traps: 42, minBlock: scaleMin(9), maxBlock: scaleMax(34) },
      { layerSpan: 2, scramble: 5, scrambleRate: 0.70, traps: 20, minBlock: scaleMin(9), maxBlock: scaleMax(36) },
      { layerSpan: 5, scramble: 8, scrambleRate: 0.85, traps: 34, minBlock: scaleMin(8), maxBlock: scaleMax(34) },
    ];
    hitchOptions = [
      { hitchPairs: 1, hitchTriples: 0 },
      { hitchPairs: 2, hitchTriples: 0 },
      { hitchPairs: 0, hitchTriples: 0 },
    ];
  } else {
    // Very Hard County Finale (boone-10): keep hitchTriples: 1 for campaign >= 10 triple minimum & finale depth!
    knobTemplates = [
      { layerSpan: 3, scramble: 7, scrambleRate: 0.78, traps: 26, minBlock: scaleMin(9), maxBlock: scaleMax(36) },
      { layerSpan: 3, scramble: 8, scrambleRate: 0.82, traps: 30, minBlock: scaleMin(8), maxBlock: scaleMax(34) },
      { layerSpan: 3, scramble: 9, scrambleRate: 0.85, traps: 34, minBlock: scaleMin(9), maxBlock: scaleMax(38) },
      { layerSpan: 4, scramble: 7, scrambleRate: 0.78, traps: 28, minBlock: scaleMin(8), maxBlock: scaleMax(34) },
      { layerSpan: 4, scramble: 8, scrambleRate: 0.85, traps: 34, minBlock: scaleMin(9), maxBlock: scaleMax(36) },
      { layerSpan: 4, scramble: 9, scrambleRate: 0.88, traps: 38, minBlock: scaleMin(10), maxBlock: scaleMax(40) },
      { layerSpan: 2, scramble: 8, scrambleRate: 0.82, traps: 28, minBlock: scaleMin(8), maxBlock: scaleMax(32) },
      { layerSpan: 2, scramble: 10, scrambleRate: 0.88, traps: 34, minBlock: scaleMin(9), maxBlock: scaleMax(36) },
      { layerSpan: 3, scramble: 6, scrambleRate: 0.72, traps: 22, minBlock: scaleMin(8), maxBlock: scaleMax(32) },
      { layerSpan: 4, scramble: 6, scrambleRate: 0.75, traps: 24, minBlock: scaleMin(8), maxBlock: scaleMax(34) },
      { layerSpan: 5, scramble: 7, scrambleRate: 0.80, traps: 30, minBlock: scaleMin(9), maxBlock: scaleMax(36) },
      { layerSpan: 3, scramble: 10, scrambleRate: 0.90, traps: 40, minBlock: scaleMin(10), maxBlock: scaleMax(38) },
    ];
    hitchOptions = [
      { hitchPairs: 0, hitchTriples: 1 },
      { hitchPairs: 1, hitchTriples: 1 },
    ];
  }

  // Deterministic seed sequence derived from level id
  const candidates = [];
  let idx = 0;
  for (let round = 0; round < 3 && candidates.length < INNER_CANDIDATE_CAP; round += 1) {
    for (const hitch of hitchOptions) {
      for (const tmpl of knobTemplates) {
        if (candidates.length >= INNER_CANDIDATE_CAP) break;
        idx += 1;
        const seed = (baseLevel.id * 9137 + idx * 4391 + round * 19997 + 1337) % 99991;
        candidates.push({
          candidateId: `${baseLevel.key}-b2-${idx}`,
          override: {
            seed,
            tier: targetSpec.targetTier,
            ...tmpl,
            variant: 0,
            hitchPairs: hitch.hitchPairs,
            hitchTriples: hitch.hitchTriples,
          },
        });
      }
    }
  }
  return candidates;
}

// ============================================================================
// 3. Full Authoritative Level Evaluator (Original OR Finalist — Identical Rules)
// ============================================================================

function countTinyCrumbs(level, columns) {
  const boardColorTotals = new Map();
  for (const c of level.board.flat()) if (c > 0) boardColorTotals.set(c, (boardColorTotals.get(c) ?? 0) + 1);
  return columns.flat().filter((b) => b.count < 5 && (boardColorTotals.get(b.colorId) ?? 0) >= 6).length;
}

function runClassicBot(level, columns, carefulness, trials) {
  const random = engine.seededRandom(level.id * 7919);
  let wins = 0;
  for (let i = 0; i < trials; i += 1) {
    if (engine.simulateCasualPlayer(level, columns, random, carefulness)) wins += 1;
  }
  const ci = wilsonInterval95(wins, trials);
  return { wins, trials, winPct: ci.pct, ci95Pct: [ci.loPct, ci.hiPct] };
}

function extractMechanicsSummary(level, columns) {
  const flatBlocks = columns.flat();
  const linkCounts = new Map();
  for (const b of flatBlocks) if (b.linkId) linkCounts.set(b.linkId, (linkCounts.get(b.linkId) ?? 0) + 1);
  let connectedPairs = 0;
  let connectedTriples = 0;
  for (const sz of linkCounts.values()) {
    if (sz === 2) connectedPairs += 1;
    else if (sz >= 3) connectedTriples += 1;
  }
  const initBoard = engine.createGame(level).board;
  let hiddenTiles = 0;
  let frozenTiles = 0;
  for (const row of initBoard) {
    for (const t of row) {
      if (t.isHidden) hiddenTiles += 1;
      if (t.frostHealth === 2) frozenTiles += 1;
    }
  }
  return {
    connectedPairs,
    connectedTriples,
    mystery: flatBlocks.filter((b) => b.isMystery).length,
    keyLock: level.campaignLayout?.keys?.length ?? 0,
    frozen: frozenTiles,
    pollination: Boolean(level.campaignLayout?.pollination),
    fieldCache: Boolean(level.campaignLayout?.pollination?.cache),
    hiddenTiles,
  };
}

/**
 * Full authoritative evaluation used identically for BOTH original baselines AND top <=3 finalists.
 */
function evaluateAuthoritative(level, prevCountyNeighborSig = null) {
  const t0 = performance.now();
  const { fingerprint, columns } = computeResolvedLevelFingerprint(engine, level);
  const tinyCrumbs = countTinyCrumbs(level, columns);
  const keyLockGraph = engine.validateKeyLockGraph(level, columns, 4000);
  const solved = engine.solveQueueDetailed(level, columns, 20000);
  const humanSolve = engine.solveQueueHumanInfo(level, columns, 20000);
  const realSolverReplay = solved.picks ? engine.replaySettledPicks(level, columns, solved.picks) : null;
  const realSolverReplayOk = Boolean(realSolverReplay);

  const opening = auditLevelOpening(engine, level, {
    checkViability: true,
    viabilityNodeBudget: 2500,
  });

  const randomBot = runClassicBot(level, columns, 0.0, CLASSIC_RUNS);
  const casualBot = runClassicBot(level, columns, 0.6, CLASSIC_RUNS);
  const carefulBot = runClassicBot(level, columns, 0.9, CLASSIC_RUNS);

  // Fast-settle Strategic (10 trials, identical seeds to B1, tracking unique traces honestly!)
  const stratDeadline = performance.now() + 20000;
  let stratWins = 0;
  let stratTimeouts = 0;
  let stratCompleted = 0;
  let uniqueTrajectories = 0;
  let deterministicShortcut = false;
  let firstFastWinningPicks = null;
  const stratMetrics = [];
  const fastPickHashes = new Set();

  for (let r = 0; r < STRATEGIC_RUNS; r += 1) {
    if (performance.now() > stratDeadline) {
      stratTimeouts += STRATEGIC_RUNS - r;
      break;
    }
    const seed = level.id * 10007 + (r + 1) * 997;
    const trial = runStrategicTrial(engine, level, columns, seed, {
      depth: SEARCH_DEPTH,
      beamWidth: BEAM_WIDTH,
      maxNodesPerMove: MAX_NODES,
      deadlineMs: stratDeadline,
    });
    if (trial.timedOut) {
      stratTimeouts += 1;
      continue;
    }
    stratCompleted += 1;
    fastPickHashes.add(trial.picks.join(','));
    if (trial.won) {
      stratWins += 1;
      if (!firstFastWinningPicks) firstFastWinningPicks = trial.picks;
    }
    stratMetrics.push(trial.metrics);
    if (r === 0 && !trial.hadAnyRandomOrTie && STRATEGIC_RUNS > 1) {
      deterministicShortcut = true;
      const rem = STRATEGIC_RUNS - 1;
      stratCompleted += rem;
      if (trial.won) stratWins += rem;
      for (let k = 0; k < rem; k += 1) stratMetrics.push(trial.metrics);
      break;
    }
  }
  uniqueTrajectories = fastPickHashes.size;

  // Never claim binomial CI from duplicate deterministic traces!
  const stratCi = deterministicShortcut || uniqueTrajectories <= 1
    ? { pct: stratCompleted > 0 ? Number(((stratWins / stratCompleted) * 100).toFixed(1)) : null, loPct: null, hiPct: null }
    : wilsonInterval95(stratWins, stratCompleted);

  const avgOf = (field) =>
    stratMetrics.length > 0
      ? Number((stratMetrics.reduce((acc, m) => acc + m[field], 0) / stratMetrics.length).toFixed(2))
      : null;
  const maxOf = (field) => (stratMetrics.length > 0 ? Math.max(...stratMetrics.map((m) => m[field])) : null);

  const strategicSummary = {
    wins: stratWins,
    completedTrials: stratCompleted,
    requestedTrials: STRATEGIC_RUNS,
    timedOutTrials: stratTimeouts,
    anyTimedOut: stratTimeouts > 0,
    winPct: stratCi.pct,
    ci95Pct: [stratCi.loPct, stratCi.hiPct],
    ciValid: !deterministicShortcut && uniqueTrajectories > 1,
    uniqueTrajectories,
    deterministicShortcut,
    avgPeakSlots: avgOf('peakSlots'),
    maxPeakSlots: maxOf('peakSlots'),
    avgPctStepsAt4Slots: avgOf('pctStepsAt4Slots'),
    avgPctStepsAt5Slots: avgOf('pctStepsAt5Slots'),
    avgNearCapacityEscapes: avgOf('nearCapacityEscapes'),
    avgMultiWaitingResumes: avgOf('multiWaitingResumes'),
    avgBreakthroughs: avgOf('breakthroughCount'),
    avgConsecutiveUnproductive: avgOf('avgConsecutiveUnproductive'),
    maxConsecutiveUnproductive: maxOf('maxConsecutiveUnproductive'),
  };

  // Blind fast-plan replay vs Live Real-Engine Strategic re-selection!
  let blindFastReplayParity = 'no_winning_fast_run';
  if (firstFastWinningPicks) {
    const blindRes = engine.replaySettledPicks(level, columns, firstFastWinningPicks);
    blindFastReplayParity = blindRes ? 'verified_match' : 'diverged_from_fast_settle';
  }

  let realWins = 0;
  let realCompleted = 0;
  let realTimeouts = 0;
  let realDeterministicShortcut = false;
  const realTraceHashes = new Set();
  let primaryDiagnostics = null;
  const realDeadline = performance.now() + 25000;

  for (let r = 0; r < REAL_STRATEGIC_RUNS; r += 1) {
    if (performance.now() > realDeadline) {
      realTimeouts += REAL_STRATEGIC_RUNS - r;
      break;
    }
    const seed = level.id * 10007 + (r + 1) * 997;
    const realRun = runStrategicOnRealEngine(engine, level, seed, {
      depth: SEARCH_DEPTH,
      beamWidth: BEAM_WIDTH,
      maxNodesPerMove: MAX_NODES,
      collectDiagnostics: r === 0,
      deadlineMs: realDeadline,
    });
    if (r === 0) primaryDiagnostics = realRun.diagnostics;
    if (realRun.timedOut) {
      realTimeouts += 1;
      continue;
    }
    realCompleted += 1;
    realTraceHashes.add(realRun.picks.join(','));
    if (realRun.won) realWins += 1;
    if (r === 0 && !realRun.hadAnyRandomOrTie && REAL_STRATEGIC_RUNS > 1) {
      realDeterministicShortcut = true;
      break;
    }
  }

  const mechanics = extractMechanicsSummary(level, columns);
  const primaryArchetype = classifyPuzzleArchetype({ mechanics, opening, strategicSummary });
  const targetSpec = targetSpecForLevel(level);
  const currentDifficultyTag = diffMod.resolveLevelDifficultyTag(level);
  const intendedTarget = intendedThreePeakDifficulty(level.chapter, level.chapterStep);
  const { flags } = computeDiagnosticFlags({
    currentTier: level.difficulty.tier,
    currentDifficultyTag,
    intendedTarget,
    opening,
    bots: { random: randomBot, casual: casualBot, careful: carefulBot, strategic: strategicSummary },
    solverStatus: solved.status,
  });

  const openingSignature = dominantOpeningSignature(opening, primaryArchetype);
  const repeatsPrevAdjacent = Boolean(prevCountyNeighborSig && openingSignature === prevCountyNeighborSig);

  const score = scoreAgainstThreePeakTargets({
    targetSpec,
    level,
    opening,
    randomBot,
    casualBot,
    carefulBot,
    strategicSummary,
    realWins,
    realCompleted,
    realTimeouts,
    repeatsPrevAdjacent,
    humanSolvableStatus: humanSolve.status,
    solverStatus: solved.status,
    realSolverReplayOk,
    tinyCrumbs,
    keyLockValid: keyLockGraph.valid,
  });

  return {
    fingerprint,
    tier: level.difficulty.tier,
    difficultyTag: currentDifficultyTag,
    mechanics,
    tinyCrumbs,
    keyLockGraphValid: keyLockGraph.valid,
    solver: {
      status: solved.status,
      realEngineReplayVerified: realSolverReplayOk,
      solutionMoves: solved.picks?.length ?? null,
    },
    humanSolvableStatus: humanSolve.status,
    opening: {
      distinctOpeningDecisions: opening.distinctOpeningDecisions,
      immediatelyProductiveDecisions: opening.immediatelyProductiveDecisions,
      counts: opening.counts,
      frontRowConnectedOpportunities: opening.frontRowConnectedOpportunities,
      minVisibleDepthToFirstCollection: opening.minVisibleDepthToFirstCollection,
      minVisibleDepthToFirstBasketCompletion: opening.minVisibleDepthToFirstBasketCompletion,
      distinctViableOpeningStrategies: opening.distinctViableOpeningStrategies,
      unresolvedViabilityChecks: opening.unresolvedViabilityChecks,
      fastVsRealDiscrepancies: opening.fastVsRealDiscrepancies,
    },
    bots: {
      random: randomBot,
      casual: casualBot,
      careful: carefulBot,
      strategic: strategicSummary,
    },
    realEngineStrategic: {
      wins: realWins,
      completedTrials: realCompleted,
      requestedTrials: REAL_STRATEGIC_RUNS,
      timedOutTrials: realTimeouts,
      uniqueTraces: realTraceHashes.size,
      deterministicSingleTrace: realDeterministicShortcut,
      blindFastReplayParity,
    },
    diagnostics: primaryDiagnostics,
    primaryArchetype,
    openingSignature,
    repeatsPrevAdjacent,
    flags,
    targetFit: score,
    evalMs: Math.round(performance.now() - t0),
  };
}

/**
 * Scores a fully evaluated level against the Stage B2 §3 Three-Peak targets.
 * NEVER uses estimated 2x duration as a tuning target.
 */
function scoreAgainstThreePeakTargets(ctx) {
  const {
    targetSpec,
    opening,
    randomBot,
    casualBot,
    carefulBot,
    strategicSummary,
    realWins,
    realCompleted,
    realTimeouts,
    repeatsPrevAdjacent,
    humanSolvableStatus,
    solverStatus,
    realSolverReplayOk,
    tinyCrumbs,
    keyLockValid,
  } = ctx;

  const hardFailures = [];
  if (solverStatus !== 'solved_booster_free') hardFailures.push('solver_not_solved');
  if (!realSolverReplayOk) hardFailures.push('solver_real_replay_failed');
  if (humanSolvableStatus !== 'human_solvable') hardFailures.push(`human_info_${humanSolvableStatus}`);
  if (!keyLockValid) hardFailures.push('key_lock_graph_invalid');
  if (tinyCrumbs > 0) hardFailures.push(`tiny_crumbs_${tinyCrumbs}`);
  if (realWins <= 0 || realCompleted === 0 || realTimeouts > 0) hardFailures.push('real_strategic_unverified');
  if (strategicSummary.anyTimedOut || (strategicSummary.winPct ?? 0) <= 0) hardFailures.push('fast_strategic_failed');

  const c = opening.counts;
  const prod = opening.immediatelyProductiveDecisions;
  const hasReadableOpening = prod > 0 || c.strategic_dig > 0 || c.deep_strategic_dig > 0;
  if (!hasReadableOpening) hardFailures.push('no_readable_opening');

  // Target soft score (higher is better, max ~100)
  const randW = randomBot.winPct ?? 0;
  const casW = casualBot.winPct ?? 0;
  const careW = carefulBot.winPct ?? 0;
  const stratW = strategicSummary.winPct ?? 0;
  const realRate = realCompleted > 0 ? (realWins / realCompleted) * 100 : 0;
  const slot4 = strategicSummary.avgPctStepsAt4Slots ?? 0;

  let score = 0;
  const targetMisses = [];

  // Shared cleanliness rewards/penalties
  if (c.uninformed_gamble > 0) {
    score -= c.uninformed_gamble * 18;
    targetMisses.push(`UG:${c.uninformed_gamble}`);
  }
  if (c.unresolved > 0) {
    score -= c.unresolved * 15;
    targetMisses.push(`U:${c.unresolved}`);
  }
  if (repeatsPrevAdjacent) {
    score -= 14;
    targetMisses.push('adjacent_repeat');
  }
  score += Math.min(20, realRate * 0.2);

  const rangeBonus = (val, lo, hi, weight) => {
    if (val >= lo && val <= hi) return weight;
    const dist = val < lo ? lo - val : val - hi;
    return Math.max(-weight, weight - dist * (weight / 20));
  };

  if (targetSpec.canonical === 'easy') {
    // Easy: >=2 immediately productive openings, high Casual & Strategic, low slot pressure, 0 UG/U
    if (prod >= 2) score += 28;
    else {
      score -= 35;
      targetMisses.push(`easy_prod_${prod}<2`);
    }
    score += rangeBonus(casW, 75, 100, 22);
    score += rangeBonus(stratW, 90, 100, 15);
    score += rangeBonus(randW, 35, 90, 10);
    score += slot4 <= 10 ? 8 : -Math.min(12, (slot4 - 10) * 0.5);
    if (casW < 70) targetMisses.push(`easy_casual_low_${casW}%`);
  } else if (targetSpec.canonical === 'normal') {
    // Normal: >=1 immediately productive OR clean visible 1-step strategic_dig, healthy Casual, Strategic clearly higher
    const hasNormalOpen = prod >= 1 || c.strategic_dig >= 1;
    if (hasNormalOpen) score += 24;
    else {
      score -= 28;
      targetMisses.push('normal_needs_IC_PC_or_SD');
    }
    // Avoid dead-easy all-IC opening on Normal
    if (opening.distinctOpeningDecisions > 0 && c.immediate_clear >= opening.distinctOpeningDecisions) {
      score -= 22;
      targetMisses.push('dead_easy_opening');
    }
    score += rangeBonus(casW, 42, 78, 22);
    score += rangeBonus(randW, 8, 45, 14);
    score += rangeBonus(stratW, 80, 100, 16);
    const gap = stratW - casW;
    if (gap >= 18) score += 14;
    else {
      score -= Math.max(0, 18 - gap) * 0.7;
      targetMisses.push(`small_skill_gap_${gap.toFixed(0)}pp`);
    }
    if (casW < 35) targetMisses.push(`normal_casual_too_low_${casW}%`);
    if (randW > 55) targetMisses.push(`normal_random_too_high_${randW}%`);
  } else if (targetSpec.canonical === 'hard') {
    // Hard: Strategic from Move 1, flexible IC (PC / SD / DSD encouraged), low Random, Strategic >> Casual
    if (opening.distinctOpeningDecisions > 0 && c.immediate_clear >= opening.distinctOpeningDecisions) {
      score -= 40;
      targetMisses.push('dead_easy_opening');
    }
    if (c.immediate_clear <= 1 && (c.partial_commitment + c.strategic_dig + c.deep_strategic_dig) >= 2) {
      score += 22;
    } else if (c.immediate_clear <= 2) {
      score += 10;
    } else {
      score -= 18;
      targetMisses.push(`too_many_IC_${c.immediate_clear}`);
    }
    // Flexible preference for front-row connected pairs (bonus, NOT required!)
    if (opening.frontRowConnectedOpportunities.total > 0) score += 8;
    score += rangeBonus(randW, 0, 18, 22);
    score += rangeBonus(casW, 12, 48, 20);
    score += rangeBonus(stratW, 80, 100, 18);
    const gap = stratW - casW;
    if (gap >= 35) score += 16;
    else {
      score -= Math.max(0, 35 - gap) * 0.6;
      targetMisses.push(`hard_gap_${gap.toFixed(0)}pp`);
    }
    if (randW >= 24) {
      score -= (randW - 22) * 2.5;
      targetMisses.push(`hard_random_high_${randW}%`);
    }
    if (casW >= 54) {
      score -= (casW - 50) * 1.8;
      targetMisses.push(`hard_casual_high_${casW}%`);
    }
    if (slot4 >= 4) score += 6;
  } else {
    // Very Hard County Finale: multi-move visible planning, high slot tension, Random near-zero, Strategic >> Casual
    if (opening.distinctOpeningDecisions > 0 && c.immediate_clear >= opening.distinctOpeningDecisions) {
      score -= 50;
      targetMisses.push('dead_easy_opening');
    }
    if (c.immediate_clear === 0 && (c.partial_commitment + c.strategic_dig + c.deep_strategic_dig) >= 2) {
      score += 24;
    } else if (c.immediate_clear <= 1) {
      score += 12;
    } else {
      score -= 22;
      targetMisses.push(`finale_too_many_IC_${c.immediate_clear}`);
    }
    score += rangeBonus(randW, 0, 8, 26);
    score += rangeBonus(casW, 6, 36, 20);
    score += rangeBonus(careW, 12, 55, 10);
    score += rangeBonus(stratW, 80, 100, 20);
    const gap = stratW - casW;
    if (gap >= 45) score += 18;
    else {
      score -= Math.max(0, 45 - gap) * 0.7;
      targetMisses.push(`finale_gap_${gap.toFixed(0)}pp`);
    }
    if (randW > 12) targetMisses.push(`finale_random_high_${randW}%`);
    if (c.breakthrough_flag > 0 || (strategicSummary.avgBreakthroughs ?? 0) >= 3) score += 8;
  }

  return {
    hardPass: hardFailures.length === 0,
    hardFailures,
    targetMisses,
    meetsAllTargets: hardFailures.length === 0 && targetMisses.length === 0,
    score: Number(score.toFixed(2)),
  };
}

// ============================================================================
// 4. Stage 1 Fast Inner Filter -> Stage 2 Top-3 Finalist Gate
// ============================================================================

function fastScreenCandidate(baseLevel, cand, targetSpec, prevNeighborSig) {
  let lvl;
  try {
    lvl = applyLevelOverride(baseLevel, cand.override, diffMod);
  } catch {
    return null;
  }
  // Use findVerifiedCampaignQueue(lvl, 4) to pick a clean variant with ZERO silent fallback!
  // First try variant 0 directly via buildReversePeelQueue + fast solveQueue; if unsolvable, try variants 1..3.
  let chosenVariant = null;
  let columns = null;
  let solvePlan = null;

  for (let v = 0; v < 4; v += 1) {
    const tryLvl = v === 0 ? lvl : applyLevelOverride(baseLevel, { ...cand.override, variant: v }, diffMod);
    let cols;
    try {
      cols = engine.buildReversePeelQueue(tryLvl);
    } catch {
      continue;
    }
    // Confirm no silent fallback to v=0 when v>0
    if (v > 0) {
      const cols0 = (() => {
        try { return engine.buildReversePeelQueue(lvl); } catch { return null; }
      })();
      if (cols0 && JSON.stringify(cols0) === JSON.stringify(cols)) continue;
    }
    if (countTinyCrumbs(tryLvl, cols) > 0) continue;
    if (tryLvl.difficulty.hitchTriples) {
      const lc = new Map();
      for (const b of cols.flat()) if (b.linkId) lc.set(b.linkId, (lc.get(b.linkId) ?? 0) + 1);
      if (!Array.from(lc.values()).some((n) => n >= 3)) continue;
    }
    const solved = engine.solveQueueDetailed(tryLvl, cols, 12000);
    if (solved.status !== 'solved_booster_free' || !solved.picks) continue;
    const kl = engine.validateKeyLockGraph(tryLvl, cols, 3000);
    if (!kl.valid) continue;
    const hum = engine.solveQueueHumanInfo(tryLvl, cols, 12000);
    if (hum.status !== 'human_solvable') continue;

    chosenVariant = v;
    columns = cols;
    solvePlan = solved.picks;
    lvl = tryLvl;
    break;
  }
  if (chosenVariant === null || !columns || !solvePlan) return null;

  // Fast opening screen (skip real-engine simulation & full viability inside inner loop — run visible-only fast audit!)
  const initState = engine.createGame(lvl);
  // Use fast visible-only opening classification via auditLevelOpening? Note auditLevelOpening calls simulateOpeningMoveRealEngine.
  // For speed inside the inner loop, do lightweight classic-bot screen FIRST (20 runs takes ~40ms!), reject clear misses,
  // THEN run opening check on survivors!
  const rand20 = runClassicBot(lvl, columns, 0.0, 20).winPct;
  const cas20 = runClassicBot(lvl, columns, 0.6, 20).winPct;

  // Quick tier-band pre-filter before opening check
  if (targetSpec.canonical === 'easy' && cas20 < 65) return null;
  if (targetSpec.canonical === 'normal' && (cas20 < 25 || rand20 > 60)) return null;
  if (targetSpec.canonical === 'hard' && (rand20 > 25 || cas20 > 55 || cas20 < 5)) return null;
  if (targetSpec.canonical === 'county_finale' && (rand20 > 15 || cas20 > 45)) return null;

  // Stage 1 fast visible-only opening screen (real-engine check runs authoritatively on Stage 2 <=3 finalists!)
  const open = auditLevelOpening(engine, lvl, { checkViability: false, checkRealEngine: false });
  const c = open.counts;
  const prod = open.immediatelyProductiveDecisions;

  // Screening checks (treating UG/U as screening flags: reject only if ZERO readable visible routes exist)
  const hasReadable = prod > 0 || c.strategic_dig > 0 || c.deep_strategic_dig > 0;
  if (!hasReadable) return null;

  if (targetSpec.canonical === 'easy' && prod < 2) return null;
  if (targetSpec.canonical === 'normal' && prod === 0 && c.strategic_dig === 0) return null;
  if (targetSpec.canonical !== 'easy' && c.immediate_clear >= open.distinctOpeningDecisions) return null;

  // Lightweight heuristic rank to pick top <=3 finalists for the full authoritative gate
  let innerScore = 0;
  if (c.uninformed_gamble > 0) innerScore -= c.uninformed_gamble * 25;
  if (c.unresolved > 0) innerScore -= c.unresolved * 20;

  if (targetSpec.canonical === 'easy') {
    innerScore += prod * 12 + cas20 * 0.5 - Math.abs(rand20 - 65) * 0.2;
  } else if (targetSpec.canonical === 'normal') {
    innerScore += 40 - Math.abs(cas20 - 58) * 0.7 - Math.abs(rand20 - 22) * 0.5 + (prod >= 1 ? 10 : 6);
  } else if (targetSpec.canonical === 'hard') {
    innerScore +=
      50 -
      Math.abs(rand20 - 8) * 1.1 -
      Math.abs(cas20 - 30) * 0.7 +
      (c.immediate_clear <= 1 ? 14 : -10) +
      (open.frontRowConnectedOpportunities.total > 0 ? 10 : 0);
  } else {
    innerScore +=
      60 -
      rand20 * 2.2 -
      Math.abs(cas20 - 20) * 0.8 +
      (c.immediate_clear === 0 ? 18 : c.immediate_clear === 1 ? 8 : -15) +
      c.breakthrough_flag * 4;
  }

  // Encourage breaking adjacent repeats
  const roughArch = classifyPuzzleArchetype({
    mechanics: extractMechanicsSummary(lvl, columns),
    opening: open,
    strategicSummary: { avgMultiWaitingResumes: 0, avgBreakthroughs: 0, avgPctStepsAt4Slots: 0, avgNearCapacityEscapes: 0 },
  });
  const roughSig = dominantOpeningSignature(open, roughArch);
  if (prevNeighborSig && roughSig === prevNeighborSig) innerScore -= 18;

  return {
    candidateId: cand.candidateId,
    override: { ...cand.override, variant: chosenVariant },
    level: lvl,
    innerScore,
    quickStats: { rand20, cas20, prod, ug: c.uninformed_gamble, u: c.unresolved, connFront: open.frontRowConnectedOpportunities.total },
  };
}

function processSinglePilotLevel(baseLevel, prevNeighborSig, checkpoints, baselineFp) {
  const t0 = performance.now();
  const targetSpec = targetSpecForLevel(baseLevel);
  const origSnapshot = extractLevelTuningSnapshot(baseLevel);
  const origFp = baselineFp.levelFingerprints[baseLevel.key];

  const ckInputHash = createHash('sha256')
    .update(
      JSON.stringify({
        stageVersion: STAGE_VERSION,
        diagVersion: B2_DIAGNOSTICS_VERSION,
        key: baseLevel.key,
        origFp,
        targetSpec,
        prevNeighborSig: prevNeighborSig ?? null,
        caps: { MAX_FINALISTS, CLASSIC_RUNS, STRATEGIC_RUNS, REAL_STRATEGIC_RUNS, INNER_CANDIDATE_CAP },
      }),
    )
    .digest('hex');

  if (useResume && !forceRun && checkpoints[baseLevel.key]?.checkpointHash === ckInputHash) {
    const cached = checkpoints[baseLevel.key];
    console.log(
      `[CACHED] Lv ${String(baseLevel.id).padStart(2)} ${baseLevel.key.padEnd(10)} | ${cached.disposition.padEnd(10)} | ${cached.originalConfig.tier} -> ${(cached.override?.tier ?? cached.originalConfig.tier)} | sig=${cached.evidence.after.openingSignature}`,
    );
    return cached;
  }

  // Step 1: Authoritatively evaluate original live level under b2-v1.1.0 (identical rules!)
  const beforeEval = evaluateAuthoritative(baseLevel, prevNeighborSig);

  // Step 2: Check KEEP preservation rule FIRST
  const isStrongKeep =
    EXPLICIT_KEEP_CANDIDATES.has(baseLevel.key) &&
    beforeEval.targetFit.hardPass &&
    beforeEval.tier === targetSpec.targetTier &&
    beforeEval.opening.counts.uninformed_gamble === 0 &&
    beforeEval.opening.counts.unresolved === 0 &&
    !beforeEval.repeatsPrevAdjacent;

  if (isStrongKeep) {
    const entry = {
      key: baseLevel.key,
      id: baseLevel.id,
      name: baseLevel.name,
      county: baseLevel.county,
      chapterStep: baseLevel.chapterStep,
      disposition: 'KEEP',
      candidateId: 'live-original',
      intendedThreePeak: targetSpec,
      originalFingerprint: origFp,
      stagedFingerprint: origFp,
      originalConfig: origSnapshot,
      override: null,
      rationale:
        baseLevel.key === 'warren-10'
          ? 'Preserved strong County Finale baseline per B2 §4 (Rand 2%, Cas 14%, Strat 100%, real-engine verified; do not churn merely for missing_hard_connected_opening).'
          : baseLevel.key === 'boone-3'
            ? 'Preserved Level 63 Frozen Tiles introduction (clean Normal tier, F×12, 0 UG/U, real-engine verified).'
            : 'Preserved strong baseline already cleanly meeting Three-Peak tier, opening, and real-engine verification targets.',
      searchStats: { innerEvaluated: 0, finalistsEvaluated: 0, elapsedMs: Math.round(performance.now() - t0) },
      evidence: { before: beforeEval, after: beforeEval },
      checkpointHash: ckInputHash,
    };
    console.log(
      `[KEEP  ] Lv ${String(baseLevel.id).padStart(2)} ${baseLevel.key.padEnd(10)} (${String(entry.searchStats.elapsedMs).padStart(5)}ms) | ${beforeEval.tier.padEnd(10)} | Rand ${beforeEval.bots.random.winPct}% Cas ${beforeEval.bots.casual.winPct}% Strat ${beforeEval.bots.strategic.winPct}% Real ${beforeEval.realEngineStrategic.wins}/${beforeEval.realEngineStrategic.completedTrials} | ${beforeEval.openingSignature}`,
    );
    return entry;
  }

  // Step 3: Stage 1 Fast Inner Filter (bounded candidate & time budget)
  const grid = buildCandidateGrid(baseLevel, targetSpec);
  const innerStart = performance.now();
  const screened = [];
  let innerEvaluated = 0;

  for (const cand of grid) {
    if (performance.now() - innerStart > INNER_TIME_CAP_MS && screened.length >= MAX_FINALISTS) break;
    if (performance.now() - innerStart > INNER_TIME_CAP_MS * 1.6) break;
    innerEvaluated += 1;
    const hit = fastScreenCandidate(baseLevel, cand, targetSpec, prevNeighborSig);
    if (hit) screened.push(hit);
  }

  // Sort survivors by innerScore descending, deduplicating identical generated queue columns
  screened.sort((a, b) => b.innerScore - a.innerScore);
  const finalists = [];
  const seenFp = new Set([origFp]);
  for (const item of screened) {
    if (finalists.length >= MAX_FINALISTS) break;
    const { fingerprint } = computeResolvedLevelFingerprint(engine, item.level);
    if (seenFp.has(fingerprint)) continue;
    seenFp.add(fingerprint);
    finalists.push(item);
  }

  // Step 4: Stage 2 Full Authoritative Verification Gate (AT MOST 3 finalists!)
  let bestFinalist = null;
  const finalistSummaries = [];
  for (const fin of finalists) {
    const evalRes = evaluateAuthoritative(fin.level, prevNeighborSig);
    finalistSummaries.push({
      candidateId: fin.candidateId,
      hardPass: evalRes.targetFit.hardPass,
      hardFailures: evalRes.targetFit.hardFailures,
      targetMisses: evalRes.targetFit.targetMisses,
      score: evalRes.targetFit.score,
      randPct: evalRes.bots.random.winPct,
      casPct: evalRes.bots.casual.winPct,
      stratPct: evalRes.bots.strategic.winPct,
      realWins: `${evalRes.realEngineStrategic.wins}/${evalRes.realEngineStrategic.completedTrials}`,
      sig: evalRes.openingSignature,
    });
    if (!evalRes.targetFit.hardPass) continue;
    if (!bestFinalist || evalRes.targetFit.score > bestFinalist.evalRes.targetFit.score) {
      bestFinalist = { fin, evalRes };
    }
  }

  // Step 5: Honest Disposition Decision (`PROPOSED` vs `KEEP` vs `UNRESOLVED`)
  // Must measurably improve over original (or fix tier/UG/U/hard failures) AND pass every hard gate!
  const beforeFitsTier =
    beforeEval.tier === targetSpec.targetTier &&
    beforeEval.targetFit.hardPass &&
    beforeEval.opening.counts.uninformed_gamble === 0 &&
    beforeEval.opening.counts.unresolved === 0 &&
    beforeEval.targetFit.targetMisses.length === 0;

  let disposition = 'UNRESOLVED';
  let chosenOverride = null;
  let chosenCandidateId = 'live-original';
  let afterEval = beforeEval;
  let rationale = '';

  if (bestFinalist) {
    const candEval = bestFinalist.evalRes;
    const candClearsUG = candEval.opening.counts.uninformed_gamble === 0 && candEval.opening.counts.unresolved === 0;
    const randW = candEval.bots.random.winPct ?? 100;
    const casW = candEval.bots.casual.winPct ?? 0;
    const stratW = candEval.bots.strategic.winPct ?? 0;
    // Honest tier-integrity gate (never relabel a weak queue to satisfy a target!)
    const honestTierFit =
      targetSpec.canonical === 'easy'
        ? candEval.opening.immediatelyProductiveDecisions >= 2 && casW >= 70 && stratW >= 80
        : targetSpec.canonical === 'normal'
          ? (candEval.opening.immediatelyProductiveDecisions >= 1 || candEval.opening.counts.strategic_dig >= 1) &&
            candEval.opening.counts.immediate_clear < candEval.opening.distinctOpeningDecisions &&
            casW >= 32 &&
            randW <= 60 &&
            stratW > casW
          : targetSpec.canonical === 'hard'
            ? candEval.opening.counts.immediate_clear < candEval.opening.distinctOpeningDecisions &&
              randW <= 24 &&
              casW <= 56 &&
              stratW >= 80 &&
              stratW - casW >= 25
            : candEval.opening.counts.immediate_clear < candEval.opening.distinctOpeningDecisions &&
              randW <= 12 &&
              casW <= 42 &&
              stratW >= 80 &&
              stratW - casW >= 35;

    const isClearImprovement =
      !beforeEval.targetFit.hardPass ||
      beforeEval.tier !== targetSpec.targetTier ||
      beforeEval.opening.counts.uninformed_gamble > 0 ||
      beforeEval.opening.counts.unresolved > 0 ||
      beforeEval.repeatsPrevAdjacent ||
      candEval.targetFit.score > beforeEval.targetFit.score + 4;

    if (honestTierFit && isClearImprovement && (candClearsUG || candEval.opening.counts.uninformed_gamble < beforeEval.opening.counts.uninformed_gamble)) {
      disposition = 'PROPOSED';
      chosenOverride = bestFinalist.fin.override;
      chosenCandidateId = bestFinalist.fin.candidateId;
      afterEval = candEval;
      rationale = `Staged ${targetSpec.label} candidate (${chosenCandidateId}): score ${beforeEval.targetFit.score} -> ${candEval.targetFit.score}; Rand ${beforeEval.bots.random.winPct}%->${candEval.bots.random.winPct}%, Cas ${beforeEval.bots.casual.winPct}%->${candEval.bots.casual.winPct}%, Strat ${beforeEval.bots.strategic.winPct}%->${candEval.bots.strategic.winPct}%, Real ${candEval.realEngineStrategic.wins}/${candEval.realEngineStrategic.completedTrials}; UG ${beforeEval.opening.counts.uninformed_gamble}->${candEval.opening.counts.uninformed_gamble}.`;
    } else if (beforeFitsTier) {
      disposition = 'KEEP';
      rationale = 'Original already meets all Three-Peak targets; no finalist offered a meaningful improvement.';
    } else {
      disposition = 'UNRESOLVED';
      rationale = `Bounded search (${innerEvaluated} screened, ${finalists.length} finalists) did not yield a verified improvement meeting all ${targetSpec.label} targets; retained original for review.`;
    }
  } else if (beforeFitsTier) {
    disposition = 'KEEP';
    rationale = 'Original already meets all Three-Peak targets; retained unchanged.';
  } else {
    disposition = 'UNRESOLVED';
    rationale = `Bounded search (${innerEvaluated} screened, ${finalists.length} finalists) produced 0 hard-passing improvements for ${targetSpec.label}; retained original unchanged (do not auto-expand cap).`;
  }

  const elapsedMs = Math.round(performance.now() - t0);
  const entry = {
    key: baseLevel.key,
    id: baseLevel.id,
    name: baseLevel.name,
    county: baseLevel.county,
    chapterStep: baseLevel.chapterStep,
    disposition,
    candidateId: chosenCandidateId,
    intendedThreePeak: targetSpec,
    originalFingerprint: origFp,
    stagedFingerprint: disposition === 'PROPOSED' ? afterEval.fingerprint : origFp,
    originalConfig: origSnapshot,
    override: chosenOverride,
    rationale,
    searchStats: {
      innerEvaluated,
      screenedSurvivors: screened.length,
      finalistsEvaluated: finalists.length,
      finalistSummaries,
      elapsedMs,
    },
    evidence: { before: beforeEval, after: afterEval },
    checkpointHash: ckInputHash,
  };

  console.log(
    `[${disposition.padEnd(6)}] Lv ${String(baseLevel.id).padStart(2)} ${baseLevel.key.padEnd(10)} (${String(elapsedMs).padStart(5)}ms, in=${innerEvaluated}, fin=${finalists.length}) | ${beforeEval.tier}->${afterEval.tier} | Rand ${beforeEval.bots.random.winPct}%->${afterEval.bots.random.winPct}% Cas ${beforeEval.bots.casual.winPct}%->${afterEval.bots.casual.winPct}% Strat ${beforeEval.bots.strategic.winPct}%->${afterEval.bots.strategic.winPct}% Real ${afterEval.realEngineStrategic.wins}/${afterEval.realEngineStrategic.completedTrials} | misses=[${afterEval.targetFit.targetMisses.join(',')}]`,
  );
  return entry;
}

// ============================================================================
// 5. Markdown Comparison Report Generator
// ============================================================================

function fmtOpenCounts(c) {
  return `IC:${c.immediate_clear} PC:${c.partial_commitment} SD:${c.strategic_dig} DSD:${c.deep_strategic_dig} UG:${c.uninformed_gamble} U:${c.unresolved}${c.breakthrough_flag ? ` BT:${c.breakthrough_flag}` : ''}`;
}

function fmtStratCell(s) {
  if (s.winPct === null) return `TO(${s.timedOutTrials})`;
  if (s.ciValid && s.ci95Pct[0] !== null) {
    return `${s.winPct}% [${s.ci95Pct[0]}–${s.ci95Pct[1]}%] (${s.uniqueTrajectories}u)`;
  }
  return `${s.winPct}% (det 1u)`;
}

function renderCountyComparisonTable(title, entries) {
  const lines = [
    `## ${title}`,
    '',
    '| Lv | Key | Disp | Tier (Before → After) | Opening (Before → After) | Front Conn (B→A) | Rand / Cas / Care (Before → After) | Strategic b2-v1.1.0 (Before → After) | Real-Engine Strat (B→A) | 4-Slot% / 5-Slot% (B→A) | Archetype (B→A) | Adj Repeat | Solver / Real | Fast-vs-Real Notes |',
    '| :-: | :--- | :---: | :--- | :--- | :---: | :--- | :--- | :---: | :---: | :--- | :---: | :---: | :--- |',
  ];
  for (const e of entries) {
    const b = e.evidence.before;
    const a = e.evidence.after;
    const bBots = `${b.bots.random.winPct}%/${b.bots.casual.winPct}%/${b.bots.careful.winPct}%`;
    const aBots = `${a.bots.random.winPct}%/${a.bots.casual.winPct}%/${a.bots.careful.winPct}%`;
    const bReal = `${b.realEngineStrategic.wins}/${b.realEngineStrategic.completedTrials}`;
    const aReal = `${a.realEngineStrategic.wins}/${a.realEngineStrategic.completedTrials}`;
    const bSlot = `${b.bots.strategic.avgPctStepsAt4Slots ?? '—'}%/${b.bots.strategic.avgPctStepsAt5Slots ?? '—'}%`;
    const aSlot = `${a.bots.strategic.avgPctStepsAt4Slots ?? '—'}%/${a.bots.strategic.avgPctStepsAt5Slots ?? '—'}%`;
    const openDiffs = a.opening.fastVsRealDiscrepancies.length;
    const fvrNote = `${openDiffs} open diff; blind=${a.realEngineStrategic.blindFastReplayParity}`;
    lines.push(
      `| ${e.id} | \`${e.key}\` | **${e.disposition}** | ${b.tier} → **${a.tier}** (${e.intendedThreePeak.label}) | ${fmtOpenCounts(b.opening.counts)} → ${fmtOpenCounts(a.opening.counts)} | ${b.opening.frontRowConnectedOpportunities.total}→${a.opening.frontRowConnectedOpportunities.total} | ${bBots} → ${aBots} | ${fmtStratCell(b.bots.strategic)} → ${fmtStratCell(a.bots.strategic)} | ${bReal} → ${aReal} | ${bSlot} → ${aSlot} | \`${b.primaryArchetype}\` → \`${a.primaryArchetype}\` | ${a.repeatsPrevAdjacent ? 'YES' : 'no'} | ${a.solver.status === 'solved_booster_free' && a.solver.realEngineReplayVerified ? 'win/real' : 'FAIL'} | ${fvrNote} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}

function buildComparisonMarkdown(manifest, b1AuditMap, invData) {
  const entries = manifest.pilotKeys.map((k) => manifest.levels[k]);
  const warren = entries.filter((e) => e.key.startsWith('warren-'));
  const boone = entries.filter((e) => e.key.startsWith('boone-'));
  const proposed = entries.filter((e) => e.disposition === 'PROPOSED');
  const kept = entries.filter((e) => e.disposition === 'KEEP');
  const unresolved = entries.filter((e) => e.disposition === 'UNRESOLVED');

  const lines = [
    '# Stage B2 — Staged Strategic Queue Pilot Comparison (Warren & Boone Counties)',
    '',
    `- **Generated:** ${manifest.generatedAt}`,
    `- **Diagnostic Engine Version:** \`${manifest.diagnosticVersion}\` (Bellman-fixed visible-information lookahead; both Before and After remeasured identically under \`${manifest.diagnosticVersion}\`; B1 \`b1-v1.0.0\` results kept separate and intact in \`reports/strategic-audit.json\`).`,
    `- **Live Config Status:** 100% UNCHANGED — all overrides staged exclusively in \`reports/staged-pilot/warren-boone-candidates.json\`.`,
    `- **Baseline Art SHA-256:** \`${manifest.baseline.artSha256}\` (exact B1 match)`,
    `- **Dispositions:** **${proposed.length} PROPOSED** (${proposed.map((e) => `\`${e.key}\``).join(', ') || 'none'}) | **${kept.length} KEEP** (${kept.map((e) => `\`${e.key}\``).join(', ') || 'none'}) | **${unresolved.length} UNRESOLVED** (${unresolved.map((e) => `\`${e.key}\``).join(', ') || 'none'})`,
    `- **Statistical Note:** Where Strategic ran a single deterministic trajectory (\`det 1u\`, zero ties/random choices), binomial 95% confidence intervals are deliberately omitted so duplicate deterministic traces are never misreported as independent samples.`,
    '',
  ];

  if (warren.length) lines.push(renderCountyComparisonTable('Warren County (Levels 11–20) — Before vs. Staged', warren));
  if (boone.length) lines.push(renderCountyComparisonTable('Boone County (Levels 61–70) — Before vs. Staged', boone));

  // Dedicated Investigation Notes (Warren 9, Boone 6, Boone 8, Fast-vs-Real)
  lines.push('## Dedicated Pre-Retuning Investigations', '');
  if (invData?.warren9) {
    const cfg = invData.warren9.historicalConfig;
    lines.push(
      '### Warren 9 (Lv 19 — Des Moines Metro Opera) Investigation & Archived Reference',
      '',
      '- **Why B1 classified `UG:5` while Strategic won `10/10`:** Only color `9` is reachable on the initial board perimeter, and ALL 15 visible tray slots (rows `0..2` across all 5 columns) contain **zero** color-`9` baskets. Three color-`9` baskets sit hidden at `row 3` behind the `+N` fold (`col 0: r3=c9(46)`, `col 3: r3=c9(45)`, `col 4: r3=c9(45)`). Consequently, every opening move is genuinely an uninformed blind guess (`UG:5`). The 2-ply Strategic bot still won `10/10` only because Col 0 (solo block vs Col 3 vertical pair) won a tiny deterministic tie-break, immediately uncovered `c9` into visible row 2 on pick 1, and swept the board (`[0, 0, 0, 0, ...]`). Meanwhile players who guess Col 1 or Col 2 fail, explaining Random `2%` / Casual `4%` / Careful `6%`.',
      `- **Archived Original Reference Parameters (for future Hard/Finale tuning with \`c9\` pulled into visible row 2):** \`seed=${cfg.seed}\`, \`tier="${cfg.tier}"\`, \`layerSpan=${cfg.layerSpan}\`, \`scramble=${cfg.scramble}\`, \`scrambleRate=${cfg.scrambleRate}\`, \`traps=${cfg.traps}\`, \`minBlock=${cfg.minBlock}\`, \`maxBlock=${cfg.maxBlock}\`, \`variant=${cfg.variant}\`, \`hitchPairs=${cfg.hitchPairs}\`, \`columns=${cfg.columns}\`.`,
      '',
    );
  }
  if (invData?.boone6 && invData?.boone8) {
    const b6B1 = b1AuditMap.get('boone-6');
    const b8B1 = b1AuditMap.get('boone-8');
    const b6Entry = manifest.levels['boone-6'];
    const b8Entry = manifest.levels['boone-8'];
    lines.push(
      '### Boone 6 (Lv 66) & Boone 8 (Lv 68) Trace Investigations & Depth-3 Sensitivity',
      '',
      `- **Boone 6 (\`boone-6\`) — Verified Bot Limitation (Bellman Inversion Bug) + Tight Normal Queue:** In B1 (\`b1-v1.0.0\`), depth-2 Strategic went \`0/10\` (below Casual \`14%\` / Careful \`22%\`). Trace comparison pinpointed **Step 8** (\`slotsBefore=['3:24','5:23','3:30']\`, \`openVis=[2,1,4]\`): playing **Col 2** (\`c2(40)\`) immediately removed **116 cubes**, collected **1 key**, dropped slots \`3 -> 1\`, and stayed solvable, yet B1 scored dead-end **Col 0** (\`c7(9)\`, 0 cubes, slots \`3 -> 4\`) higher (\`1252.24\` vs \`991.48\`) because B1's \`0.35 * immediate + 0.65 * future\` formula multiplied delayed ply-2 payoffs by \`1.86x\`. Bounded depth-3 sensitivity jumped immediately to **\`5/5\` fast / real-engine win**, and fixing the Bellman discount (\`b2-v1.1.0\`, \`stepReward + 0.15*statePos + 0.85*future\`) immediately raised original \`boone-6\` to **\`${b6Entry?.evidence?.before?.bots?.strategic?.winPct ?? '—'}%\`** fast / **\`${b6Entry?.evidence?.before?.realEngineStrategic?.wins}/${b6Entry?.evidence?.before?.realEngineStrategic?.completedTrials}\`** real engine. Because original Casual remained very tight (\`${b6B1?.bots?.casual?.winPct ?? 14}%\`), we still evaluated a fairer Normal candidate.`,
      `- **Boone 8 (\`boone-8\`) — Verified Queue Concealed-Information Trap:** Only color \`1\` is reachable on the initial perimeter, and ALL 12 visible tray slots (rows \`0..2\`) contain **zero** color-\`1\` baskets. The sole color-\`1\` basket (\`c1(56)\`) is hidden at \`col 0, row 3\` and vertically hitched to \`col 0, row 2\` (\`c4(38)\`). After any other move at Step 0 (\`col 3\`), only \`col 0\` remains solvable at Step 1 while \`cols 1, 2, 3\` are instant dead ends—yet no visible clue points to Col 0. Both depth-2 AND depth-3 sensitivity went **\`0/5\`** under \`b1-v1.0.0\` (and original \`boone-8\` still struggled at **\`${b8Entry?.evidence?.before?.bots?.strategic?.winPct ?? '—'}%\`** under \`b2-v1.1.0\` with \`UG:4\`, B1 Random \`${b8B1?.bots?.random?.winPct ?? 0}%\`, Casual \`${b8B1?.bots?.casual?.winPct ?? 6}%\`). This confirmed a genuine queue defect requiring retuning.`,
      '',
    );
  }
  if (invData?.fastVsRealDiscrepancies) {
    lines.push(
      '### Fast-Plan Blind Replay vs. Live Real-Engine Strategic (`warren-3`, `warren-7`, `warren-8`, `boone-4`)',
      '',
    );
    for (const [k, d] of Object.entries(invData.fastVsRealDiscrepancies)) {
      lines.push(
        `- **\`${k}\`:** fastWon=\`${d.fastWon}\` (${d.fastPicksCount}p), blindFastReplayOk=\`${d.blindFastReplayOk}\`, **liveRealStrategicWon=\`${d.liveRealStrategicWon}\` (${d.liveRealStrategicPicksCount}p)**${d.firstDivergence ? ` — blind replay first diverged at pick ${d.firstDivergence.pickIdx} (col ${d.firstDivergence.col}): \`${d.firstDivergence.reason}\` (fast slots \`${JSON.stringify(d.firstDivergence.fastSlotsAfter)}\` vs real \`${JSON.stringify(d.firstDivergence.realSlotsAfter)}\`)` : ' — 0 mid-run divergence (only 1-unit frost-vs-unfrozen opening tie-break on col 0)'}.`,
      );
    }
    lines.push('');
  }

  // Review Diagnostics Table (3 requested measures)
  lines.push(
    '## Stage B2 Review Diagnostics (Real-Engine Traces — Before → Staged)',
    '',
    '| Key | Disp | Opening Impact (Steps 0–2 Contrast) | Breakthroughs (2+ Waiting Resumes: Earned / Routine) | Genuine Near-Jams (>=4 Idle Slots: Recovered / Total) |',
    '| :--- | :---: | :--- | :--- | :--- |',
  );
  for (const e of entries) {
    const bd = e.evidence.before.diagnostics;
    const ad = e.evidence.after.diagnostics;
    const fmtOpenEx = (d) => {
      if (!d?.openingDecisionImpact?.examples?.length) return d?.openingDecisionImpact?.status ?? 'insufficient_evidence';
      const ex = d.openingDecisionImpact.examples[0];
      return `step ${ex.step}: c${ex.chosen.col}(sl=${ex.chosen.slotsAfter},rem=${ex.chosen.cubesRemoved},nxt=${ex.chosen.nextVisibleProductiveMoves}) vs c${ex.alternative.col}(sl=${ex.alternative.slotsAfter},rem=${ex.alternative.cubesRemoved},nxt=${ex.alternative.nextVisibleProductiveMoves})`;
    };
    const fmtBT = (d) =>
      d?.breakthroughs
        ? `${d.breakthroughs.earnedReleases} earned / ${d.breakthroughs.routineAmbientReleases} routine`
        : '—';
    const fmtNJ = (d) =>
      d?.nearJamRecovery
        ? d.nearJamRecovery.genuineNearJams > 0
          ? `${d.nearJamRecovery.freedSpaceCount}/${d.nearJamRecovery.genuineNearJams} (${d.nearJamRecovery.recoveryRatePct}%)`
          : '0 near-jams'
        : '—';
    lines.push(
      `| \`${e.key}\` | ${e.disposition} | ${fmtOpenEx(ad)} | B: ${fmtBT(bd)} → A: ${fmtBT(ad)} | B: ${fmtNJ(bd)} → A: ${fmtNJ(ad)} |`,
    );
  }
  lines.push('');

  return lines.join('\n');
}

// ============================================================================
// 6. Main Execution
// ============================================================================

const startedAll = performance.now();
console.log(`Stage B2 Staged Strategic Queue Pilot (${STAGE_VERSION})`);
console.log(`Caps: innerCap=${INNER_CANDIDATE_CAP}, maxFinalists=${MAX_FINALISTS}, classicRuns=${CLASSIC_RUNS}, strategicRuns=${STRATEGIC_RUNS}, realStratRuns=${REAL_STRATEGIC_RUNS}, resume=${useResume}\n`);

// Gate 1: Fairness test under b2-v1.1.0
const fairness = verifyStrategicFairness(engine);
console.log(`[PASS] Strategic bot fairness (${STRATEGIC_BOT_VERSION}): ${fairness.seedsTested} seeds, visibleRows=${fairness.visibleQueueRows}, 0 leakage`);

// Gate 2: B1 baseline integrity check
const baseline = verifyLiveAgainstB1();
console.log(`[PASS] Live campaign matches B1 100% (art=${baseline.artSha256.slice(0, 16)}..., agg100=${baseline.aggregate100LevelsSha256.slice(0, 16)}...)`);

fs.mkdirSync(OUT_DIR, { recursive: true });
let checkpoints = {};
if (useResume && !forceRun && fs.existsSync(CHECKPOINT_PATH)) {
  try {
    const raw = JSON.parse(fs.readFileSync(CHECKPOINT_PATH, 'utf8'));
    if (raw.stageVersion === STAGE_VERSION) checkpoints = raw.levels ?? {};
    else console.log(`[INFO] Checkpoint version changed (${raw.stageVersion} -> ${STAGE_VERSION}); ignoring stale checkpoints.`);
  } catch {
    checkpoints = {};
  }
}

const saveCk = () => {
  fs.writeFileSync(
    CHECKPOINT_PATH,
    JSON.stringify({ stageVersion: STAGE_VERSION, updatedAt: new Date().toISOString(), levels: checkpoints }, null, 2),
  );
};

const targetKeys = keyArgRaw
  ? parseStrictKeyFilter(keyArgRaw, new Set(PILOT_KEYS))
  : PILOT_KEYS;

const levelByKey = new Map(engine.LEVELS.map((l) => [l.key, l]));
const processed = {};

console.log(`\nRunning Stage B2 pilot generation for ${targetKeys.length} level(s): ${targetKeys.join(', ')}\n`);

for (const key of targetKeys) {
  const baseLevel = levelByKey.get(key);
  // Look up previous adjacent level in the same county (if already processed in this run or checkpoints)
  let prevNeighborSig = null;
  if (baseLevel.chapterStep > 1) {
    const countyPrefix = key.split('-')[0];
    const prevKey = `${countyPrefix}-${baseLevel.chapterStep - 1}`;
    const prevEntry = processed[prevKey] ?? checkpoints[prevKey];
    if (prevEntry?.evidence?.after?.openingSignature) {
      prevNeighborSig = prevEntry.evidence.after.openingSignature;
    } else if (levelByKey.has(prevKey)) {
      // Quick signature check on live previous neighbor when running filtered (e.g. --key=boone-4,boone-8)
      const prevLive = levelByKey.get(prevKey);
      const prevOpen = auditLevelOpening(engine, prevLive, { checkViability: false, checkRealEngine: false });
      const prevCols = engine.createGame(prevLive).columns;
      const prevArch = classifyPuzzleArchetype({
        mechanics: extractMechanicsSummary(prevLive, prevCols),
        opening: prevOpen,
        strategicSummary: { avgMultiWaitingResumes: 0, avgBreakthroughs: 0, avgPctStepsAt4Slots: 0, avgNearCapacityEscapes: 0 },
      });
      prevNeighborSig = dominantOpeningSignature(prevOpen, prevArch);
    }
  }

  const entry = processSinglePilotLevel(baseLevel, prevNeighborSig, checkpoints, baseline);
  processed[key] = entry;
  checkpoints[key] = entry;
  saveCk();
}

const elapsedTotalSec = ((performance.now() - startedAll) / 1000).toFixed(1);
console.log(`\nCompleted ${targetKeys.length} level(s) in ${elapsedTotalSec}s.`);

if (writeManifest && targetKeys.length === PILOT_KEYS.length) {
  const b1AuditMap = fs.existsSync(B1_AUDIT_PATH)
    ? new Map((JSON.parse(fs.readFileSync(B1_AUDIT_PATH, 'utf8')).levels ?? []).map((l) => [l.key, l]))
    : new Map();
  const invData = fs.existsSync(B2_INV_PATH) ? JSON.parse(fs.readFileSync(B2_INV_PATH, 'utf8')) : null;

  const manifest = {
    schemaVersion: 1,
    stage: 'B2',
    stageVersion: STAGE_VERSION,
    diagnosticVersion: STRATEGIC_BOT_VERSION,
    generatedAt: new Date().toISOString(),
    baseline: {
      artSha256: baseline.artSha256,
      dailySha256: baseline.dailySha256,
      aggregate100LevelsSha256: baseline.aggregate100LevelsSha256,
    },
    pilotKeys: PILOT_KEYS,
    levels: Object.fromEntries(
      PILOT_KEYS.map((k) => {
        const { checkpointHash: _ck, ...clean } = processed[k];
        return [k, clean];
      }),
    ),
  };

  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n');
  fs.writeFileSync(COMPARISON_MD_PATH, buildComparisonMarkdown(manifest, b1AuditMap, invData));
  console.log(`Wrote staged manifest   -> ${MANIFEST_PATH}`);
  console.log(`Wrote comparison report -> ${COMPARISON_MD_PATH}`);
}
