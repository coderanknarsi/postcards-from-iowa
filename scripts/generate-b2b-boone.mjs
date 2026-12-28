// Stage B2b — Targeted Boone County Strategic Retuning (boone-6 & boone-10 ONLY)
// Starts from reports/staged-pilot/warren-boone-candidates.json without modifying ANY B1 or B2 files.
// Preserves all 11 B2 PROPOSED levels + 6 B2 KEEP levels verbatim; accepts boone-2 as KEEP_EXCEPTION.
// Retains Strategic bot version b2-v1.1.0 unchanged. Writes strictly to reports/staged-pilot-b2b/.
//
// Usage:
//   node scripts/generate-b2b-boone.mjs --resume
//   node scripts/generate-b2b-boone.mjs --force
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
} from './staged-config.mjs';
import { B2_DIAGNOSTICS_VERSION, runStrategicOnRealEngine } from './b2-diagnostics.mjs';

const STAGE_VERSION = `b2b-gen-v1.0.0:${STRATEGIC_BOT_VERSION}`;
const B1_BASELINE_PATH = path.resolve('reports/b1-baseline-fingerprints.json');
const B2_MANIFEST_PATH = path.resolve('reports/staged-pilot/warren-boone-candidates.json');
const B2_INV_PATH = path.resolve('reports/staged-pilot/b2-investigations.json');
const OUT_DIR = path.resolve('reports/staged-pilot-b2b');
const CHECKPOINT_PATH = path.join(OUT_DIR, 'b2b-checkpoints.json');
const MANIFEST_PATH = path.join(OUT_DIR, 'warren-boone-candidates.json');
const COMPARISON_MD_PATH = path.join(OUT_DIR, 'warren-boone-comparison.md');

const TARGET_KEYS = ['boone-6', 'boone-10'];
const INNER_CANDIDATE_CAP = 160;
const INNER_TIME_CAP_MS = 120_000;
const MAX_FINALISTS = 5;
const CLASSIC_RUNS = 50;
const STRATEGIC_RUNS = 10;
const REAL_STRATEGIC_RUNS = 3;
const SEARCH_DEPTH = 2;
const BEAM_WIDTH = 4;
const MAX_NODES = 48;

const useResume = process.argv.includes('--resume');
const forceRun = process.argv.includes('--force');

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
// 1. Baseline Integrity Gate (Live Campaign Matches B1 100%)
// ============================================================================

function verifyLiveAgainstB1() {
  const b1 = JSON.parse(fs.readFileSync(B1_BASELINE_PATH, 'utf8'));
  const liveArtSha = createHash('sha256')
    .update(fs.readFileSync(path.resolve('src/art/campaign-art.json')))
    .digest('hex')
    .toUpperCase();
  assert.equal(liveArtSha, b1.files.artSha256, `Artwork SHA-256 differs from B1: ${liveArtSha}`);
  const levels = {};
  for (const lvl of engine.LEVELS) {
    const { fingerprint } = computeResolvedLevelFingerprint(engine, lvl);
    levels[lvl.key] = fingerprint;
    assert.equal(fingerprint, b1.levels[lvl.key], `Live campaign drifted from B1 on ${lvl.key}`);
  }
  const agg = createHash('sha256').update(JSON.stringify(levels)).digest('hex');
  assert.equal(agg, b1.aggregate100LevelsSha256, 'Aggregate 100-level SHA-256 drifted from B1');
  const daily = engine.dailyChallengeLevel('2026-12-03');
  const dailySha = createHash('sha256')
    .update(JSON.stringify([daily.board, engine.createGame(daily).columns]))
    .digest('hex');
  assert.equal(dailySha, b1.dailySha256, 'Daily Harvest SHA-256 drifted from B1');
  return { artSha256: liveArtSha, dailySha256: dailySha, aggregate100LevelsSha256: agg, levelFingerprints: levels };
}

// ============================================================================
// 2. Targeted 160-Candidate Deterministic Grids for boone-6 & boone-10
// ============================================================================

function buildBoone6Grid(baseLevel) {
  // Boone-6 (28x28, 541 cubes, 8 colors, 2 spatial keys c5 & c8, Normal target: Cas ~45-75%, Rand <= 50%, Strat > Cas, real win)
  // Calibrated sweet spot between layerSpan=1,traps=5 (Rand 60%, Cas 66%, Real 3/3) and live layerSpan=3,traps=28 (Rand 0%, Cas 14%, Real 0/3).
  const templates = [
    // Primary sweet spot: layerSpan 2, traps 8-18, scramble 2-5, scrambleRate 0.45-0.75
    { layerSpan: 2, scramble: 3, scrambleRate: 0.50, traps: 10, minBlock: 12, maxBlock: 40 },
    { layerSpan: 2, scramble: 3, scrambleRate: 0.55, traps: 12, minBlock: 12, maxBlock: 42 },
    { layerSpan: 2, scramble: 3, scrambleRate: 0.60, traps: 14, minBlock: 14, maxBlock: 44 },
    { layerSpan: 2, scramble: 4, scrambleRate: 0.55, traps: 12, minBlock: 11, maxBlock: 38 },
    { layerSpan: 2, scramble: 4, scrambleRate: 0.60, traps: 15, minBlock: 12, maxBlock: 42 },
    { layerSpan: 2, scramble: 4, scrambleRate: 0.65, traps: 16, minBlock: 14, maxBlock: 46 },
    { layerSpan: 2, scramble: 2, scrambleRate: 0.55, traps: 10, minBlock: 10, maxBlock: 34 },
    { layerSpan: 2, scramble: 2, scrambleRate: 0.65, traps: 14, minBlock: 11, maxBlock: 38 },
    { layerSpan: 2, scramble: 3, scrambleRate: 0.70, traps: 16, minBlock: 13, maxBlock: 44 },
    { layerSpan: 2, scramble: 5, scrambleRate: 0.55, traps: 14, minBlock: 12, maxBlock: 40 },
    { layerSpan: 2, scramble: 5, scrambleRate: 0.65, traps: 18, minBlock: 14, maxBlock: 46 },
    { layerSpan: 2, scramble: 3, scrambleRate: 0.45, traps: 8, minBlock: 10, maxBlock: 32 },
    // Moderate layerSpan 3 with gentle-to-mid traps (8-18)
    { layerSpan: 3, scramble: 2, scrambleRate: 0.45, traps: 8, minBlock: 12, maxBlock: 42 },
    { layerSpan: 3, scramble: 2, scrambleRate: 0.55, traps: 10, minBlock: 14, maxBlock: 44 },
    { layerSpan: 3, scramble: 3, scrambleRate: 0.50, traps: 10, minBlock: 12, maxBlock: 40 },
    { layerSpan: 3, scramble: 3, scrambleRate: 0.60, traps: 14, minBlock: 14, maxBlock: 46 },
    { layerSpan: 3, scramble: 3, scrambleRate: 0.65, traps: 16, minBlock: 12, maxBlock: 42 },
    { layerSpan: 3, scramble: 4, scrambleRate: 0.55, traps: 12, minBlock: 14, maxBlock: 44 },
    { layerSpan: 3, scramble: 4, scrambleRate: 0.65, traps: 16, minBlock: 15, maxBlock: 46 },
    { layerSpan: 3, scramble: 2, scrambleRate: 0.60, traps: 12, minBlock: 10, maxBlock: 36 },
    // Stronger layerSpan 1 (traps 10-20, smaller blocks to curb Random win rate below 45%)
    { layerSpan: 1, scramble: 4, scrambleRate: 0.60, traps: 12, minBlock: 10, maxBlock: 34 },
    { layerSpan: 1, scramble: 4, scrambleRate: 0.70, traps: 16, minBlock: 10, maxBlock: 36 },
    { layerSpan: 1, scramble: 5, scrambleRate: 0.65, traps: 14, minBlock: 12, maxBlock: 40 },
    { layerSpan: 1, scramble: 5, scrambleRate: 0.75, traps: 18, minBlock: 11, maxBlock: 38 },
    { layerSpan: 1, scramble: 3, scrambleRate: 0.65, traps: 14, minBlock: 9, maxBlock: 30 },
    { layerSpan: 1, scramble: 4, scrambleRate: 0.55, traps: 10, minBlock: 12, maxBlock: 38 },
    // Extended layerSpan 2 variations with tighter blocks & mid-high traps
    { layerSpan: 2, scramble: 3, scrambleRate: 0.75, traps: 20, minBlock: 15, maxBlock: 48 },
    { layerSpan: 2, scramble: 4, scrambleRate: 0.72, traps: 20, minBlock: 13, maxBlock: 44 },
    { layerSpan: 2, scramble: 5, scrambleRate: 0.60, traps: 16, minBlock: 10, maxBlock: 34 },
    { layerSpan: 2, scramble: 3, scrambleRate: 0.58, traps: 13, minBlock: 9, maxBlock: 32 },
    { layerSpan: 3, scramble: 3, scrambleRate: 0.55, traps: 12, minBlock: 10, maxBlock: 36 },
    { layerSpan: 3, scramble: 2, scrambleRate: 0.50, traps: 12, minBlock: 11, maxBlock: 38 },
  ];

  const candidates = [];
  let idx = 0;
  for (let round = 0; round < 5 && candidates.length < INNER_CANDIDATE_CAP; round += 1) {
    for (const tmpl of templates) {
      if (candidates.length >= INNER_CANDIDATE_CAP) break;
      idx += 1;
      const seed = (baseLevel.id * 11933 + idx * 5279 + round * 23819 + 4127) % 99991;
      candidates.push({
        candidateId: `boone-6-b2b-${idx}`,
        override: {
          seed,
          tier: 'Normal',
          ...tmpl,
          variant: 0,
          hitchPairs: 0,
          hitchTriples: 0,
        },
      });
    }
  }
  return candidates;
}

function buildBoone10Grid(baseLevel) {
  // Boone-10 (32x32, 1024 cubes, 9 colors, Pollination + Field Cache + 1 connected triple, Super Hard / County Finale)
  // Starts with exploratory ranges traps: 14-24, maxBlock: 44-56 + compatible minBlock, layerSpan, scramble, scrambleRate.
  // Preserves hitchTriples: 1, hitchPairs: 0 (or 0), columns: 4, Pollination, Field Cache, 0 Mystery/Keys/Frost.
  const templates = [
    // Core exploratory band: traps 14-24, maxBlock 44-56
    { layerSpan: 2, scramble: 4, scrambleRate: 0.55, traps: 14, minBlock: 12, maxBlock: 48 },
    { layerSpan: 2, scramble: 5, scrambleRate: 0.60, traps: 16, minBlock: 12, maxBlock: 48 },
    { layerSpan: 2, scramble: 5, scrambleRate: 0.65, traps: 18, minBlock: 10, maxBlock: 46 },
    { layerSpan: 2, scramble: 6, scrambleRate: 0.65, traps: 20, minBlock: 12, maxBlock: 52 },
    { layerSpan: 2, scramble: 6, scrambleRate: 0.72, traps: 22, minBlock: 14, maxBlock: 56 },
    { layerSpan: 2, scramble: 7, scrambleRate: 0.75, traps: 24, minBlock: 12, maxBlock: 50 },
    { layerSpan: 3, scramble: 4, scrambleRate: 0.55, traps: 14, minBlock: 12, maxBlock: 50 },
    { layerSpan: 3, scramble: 5, scrambleRate: 0.60, traps: 16, minBlock: 14, maxBlock: 52 },
    { layerSpan: 3, scramble: 5, scrambleRate: 0.68, traps: 18, minBlock: 12, maxBlock: 48 },
    { layerSpan: 3, scramble: 6, scrambleRate: 0.65, traps: 20, minBlock: 10, maxBlock: 44 },
    { layerSpan: 3, scramble: 6, scrambleRate: 0.72, traps: 22, minBlock: 12, maxBlock: 48 },
    { layerSpan: 3, scramble: 7, scrambleRate: 0.75, traps: 24, minBlock: 14, maxBlock: 54 },
    { layerSpan: 3, scramble: 4, scrambleRate: 0.60, traps: 16, minBlock: 10, maxBlock: 44 },
    { layerSpan: 3, scramble: 5, scrambleRate: 0.75, traps: 20, minBlock: 16, maxBlock: 56 },
    { layerSpan: 2, scramble: 4, scrambleRate: 0.70, traps: 18, minBlock: 14, maxBlock: 54 },
    { layerSpan: 2, scramble: 8, scrambleRate: 0.75, traps: 22, minBlock: 10, maxBlock: 46 },
    { layerSpan: 4, scramble: 4, scrambleRate: 0.55, traps: 14, minBlock: 14, maxBlock: 52 },
    { layerSpan: 4, scramble: 5, scrambleRate: 0.65, traps: 18, minBlock: 12, maxBlock: 48 },
    { layerSpan: 4, scramble: 6, scrambleRate: 0.70, traps: 20, minBlock: 14, maxBlock: 56 },
    { layerSpan: 4, scramble: 7, scrambleRate: 0.75, traps: 24, minBlock: 12, maxBlock: 50 },
    // Extended compatible block & scramble combinations inside traps 14-24 & maxBlock 44-56
    { layerSpan: 2, scramble: 3, scrambleRate: 0.50, traps: 14, minBlock: 10, maxBlock: 44 },
    { layerSpan: 2, scramble: 5, scrambleRate: 0.70, traps: 20, minBlock: 8, maxBlock: 44 },
    { layerSpan: 3, scramble: 3, scrambleRate: 0.55, traps: 16, minBlock: 10, maxBlock: 46 },
    { layerSpan: 3, scramble: 7, scrambleRate: 0.80, traps: 22, minBlock: 16, maxBlock: 56 },
    { layerSpan: 3, scramble: 8, scrambleRate: 0.80, traps: 18, minBlock: 12, maxBlock: 52 },
    { layerSpan: 2, scramble: 6, scrambleRate: 0.80, traps: 16, minBlock: 14, maxBlock: 56 },
    { layerSpan: 4, scramble: 5, scrambleRate: 0.60, traps: 16, minBlock: 10, maxBlock: 44 },
    { layerSpan: 3, scramble: 6, scrambleRate: 0.78, traps: 24, minBlock: 10, maxBlock: 46 },
    // Milder/broader sensitivity edges (slightly larger maxBlock or lower traps in case 9-color cache needs breathing room)
    { layerSpan: 2, scramble: 4, scrambleRate: 0.50, traps: 12, minBlock: 14, maxBlock: 56 },
    { layerSpan: 3, scramble: 4, scrambleRate: 0.62, traps: 15, minBlock: 16, maxBlock: 58 },
    { layerSpan: 2, scramble: 5, scrambleRate: 0.65, traps: 14, minBlock: 18, maxBlock: 60 },
    { layerSpan: 3, scramble: 5, scrambleRate: 0.70, traps: 18, minBlock: 16, maxBlock: 62 },
  ];

  const candidates = [];
  let idx = 0;
  for (let round = 0; round < 5 && candidates.length < INNER_CANDIDATE_CAP; round += 1) {
    for (const tmpl of templates) {
      if (candidates.length >= INNER_CANDIDATE_CAP) break;
      idx += 1;
      const seed = (baseLevel.id * 13007 + idx * 6131 + round * 27941 + 7919) % 99991;
      candidates.push({
        candidateId: `boone-10-b2b-${idx}`,
        override: {
          seed,
          tier: 'Super Hard',
          ...tmpl,
          variant: 0,
          hitchPairs: 0,
          hitchTriples: 1,
        },
      });
    }
  }
  return candidates;
}

// ============================================================================
// 3. Shared Evaluation Helpers (Identical to B2, Bot Version b2-v1.1.0 Untouched)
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

function evaluateAuthoritative(level, prevCountyNeighborSig, targetCanonical) {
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
    checkRealEngine: true,
  });

  const randomBot = runClassicBot(level, columns, 0.0, CLASSIC_RUNS);
  const casualBot = runClassicBot(level, columns, 0.6, CLASSIC_RUNS);
  const carefulBot = runClassicBot(level, columns, 0.9, CLASSIC_RUNS);

  // Fast Strategic (10 trials, identical seeds to B1/B2, separating unique vs repeated deterministic paths)
  const stratDeadline = performance.now() + 25000;
  let stratWins = 0;
  let stratTimeouts = 0;
  let stratCompleted = 0;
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
  const uniqueTrajectories = fastPickHashes.size;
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

  let blindFastReplayParity = 'no_winning_fast_run';
  if (firstFastWinningPicks) {
    const blindRes = engine.replaySettledPicks(level, columns, firstFastWinningPicks);
    blindFastReplayParity = blindRes ? 'verified_match' : 'diverged_from_fast_settle';
  }

  // Live Real-Engine Strategic replanning (3 seeds, collecting diagnostics across runs)
  let realWins = 0;
  let realCompleted = 0;
  let realTimeouts = 0;
  let realDeterministicShortcut = false;
  const realTraceHashes = new Set();
  const realRunsDiag = [];
  const realDeadline = performance.now() + 35000;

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
      collectDiagnostics: true,
      deadlineMs: realDeadline,
    });
    realRunsDiag.push({ seed, won: realRun.won, pickCount: realRun.pickCount, diagnostics: realRun.diagnostics });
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

  // Pick the richest winning real-engine trace (preferring one with observed breakthroughs/near-jams) as primary diagnostic
  const winningDiags = realRunsDiag.filter((x) => x.won);
  const pickDiagPool = winningDiags.length > 0 ? winningDiags : realRunsDiag;
  pickDiagPool.sort(
    (a, b) =>
      (b.diagnostics.breakthroughs.earnedReleases * 5 + b.diagnostics.nearJamRecovery.genuineNearJams * 4) -
      (a.diagnostics.breakthroughs.earnedReleases * 5 + a.diagnostics.nearJamRecovery.genuineNearJams * 4),
  );
  const primaryDiagnostics = pickDiagPool[0]?.diagnostics ?? null;

  const mechanics = extractMechanicsSummary(level, columns);
  const primaryArchetype = classifyPuzzleArchetype({ mechanics, opening, strategicSummary });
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

  // Hard verification & scoring specifically calibrated for B2b §3 (boone-6 Normal) and §4 (boone-10 Finale)
  const hardFailures = [];
  if (solved.status !== 'solved_booster_free') hardFailures.push('solver_not_solved');
  if (!realSolverReplayOk) hardFailures.push('solver_real_replay_failed');
  if (humanSolve.status !== 'human_solvable') hardFailures.push(`human_info_${humanSolve.status}`);
  if (!keyLockGraph.valid) hardFailures.push('key_lock_graph_invalid');
  if (tinyCrumbs > 0) hardFailures.push(`tiny_crumbs_${tinyCrumbs}`);
  if (realWins <= 0 || realCompleted === 0 || realTimeouts > 0) hardFailures.push('real_strategic_unverified');
  if (strategicSummary.anyTimedOut || (strategicSummary.winPct ?? 0) <= 0) hardFailures.push('fast_strategic_failed');

  const c = opening.counts;
  const prod = opening.immediatelyProductiveDecisions;
  if (c.uninformed_gamble > 0) hardFailures.push(`UG:${c.uninformed_gamble}`);
  if (c.unresolved > 0) hardFailures.push(`U:${c.unresolved}`);
  if (prod === 0 && c.strategic_dig === 0 && c.deep_strategic_dig === 0) hardFailures.push('no_readable_opening');

  const randW = randomBot.winPct ?? 0;
  const casW = casualBot.winPct ?? 0;
  const careW = carefulBot.winPct ?? 0;
  const stratW = strategicSummary.winPct ?? 0;
  const realRate = realCompleted > 0 ? (realWins / realCompleted) * 100 : 0;
  const targetMisses = [];
  let score = 0;

  const rangeBonus = (val, lo, hi, weight) => {
    if (val >= lo && val <= hi) return weight;
    const dist = val < lo ? lo - val : val - hi;
    return Math.max(-weight, weight - dist * (weight / 18));
  };

  if (targetCanonical === 'normal') {
    // Boone-6 Normal target (§3): >=1 IC/PC or clean 1-step SD, 0 UG/U, Cas ~45-75%, Strat meaningfully > Cas, real Strategic wins
    const hasNormalOpen = prod >= 1 || c.strategic_dig >= 1;
    if (!hasNormalOpen) hardFailures.push('normal_needs_IC_PC_or_SD');
    if (opening.distinctOpeningDecisions > 0 && c.immediate_clear >= opening.distinctOpeningDecisions) {
      hardFailures.push('dead_easy_opening');
    }
    if (casW < 35) targetMisses.push(`casual_below_35%_${casW}%`);
    if (casW > 82) targetMisses.push(`casual_above_82%_${casW}%`);
    if (randW > 55) targetMisses.push(`random_high_${randW}%`);
    if (stratW - casW < 15) targetMisses.push(`small_skill_gap_${(stratW - casW).toFixed(0)}pp`);
    if (realRate < 66) targetMisses.push(`real_strat_partial_${realWins}/${realCompleted}`);
    if (repeatsPrevAdjacent) targetMisses.push('adjacent_repeat');

    score += hasNormalOpen ? 24 : -30;
    score += rangeBonus(casW, 45, 75, 30);
    score += rangeBonus(randW, 8, 42, 16);
    score += rangeBonus(stratW, 85, 100, 18);
    score += Math.min(20, realRate * 0.2);
    score += Math.min(18, Math.max(-20, (stratW - casW) * 0.5));
    score += (primaryDiagnostics?.breakthroughs?.earnedReleases ?? 0) > 0 ? 6 : 0;
    if (repeatsPrevAdjacent) score -= 12;
  } else {
    // Boone-10 Very Hard County Finale (§4): Rand ~0-15%, Cas ~10-35%, Strat substantially > Cas, real Strategic wins,
    // >=1 identifiable strategic breakthrough, deliberate multi-move planning, 0 UG/U, triple preserved.
    if (opening.distinctOpeningDecisions > 0 && c.immediate_clear >= opening.distinctOpeningDecisions) {
      hardFailures.push('dead_easy_opening');
    }
    if (randW > 18) targetMisses.push(`finale_random_high_${randW}%`);
    if (casW < 6) targetMisses.push(`finale_casual_too_low_${casW}%`);
    if (casW > 42) targetMisses.push(`finale_casual_too_high_${casW}%`);
    if (stratW < 70) targetMisses.push(`finale_strat_low_${stratW}%`);
    if (stratW - casW < 35) targetMisses.push(`finale_gap_${(stratW - casW).toFixed(0)}pp`);
    if (realRate < 66) targetMisses.push(`real_strat_partial_${realWins}/${realCompleted}`);
    const hasBT =
      (primaryDiagnostics?.breakthroughs?.earnedReleases ?? 0) > 0 ||
      c.breakthrough_flag > 0 ||
      (strategicSummary.avgBreakthroughs ?? 0) >= 2;
    if (!hasBT) targetMisses.push('no_identifiable_breakthrough');

    score += c.immediate_clear === 0 ? 22 : c.immediate_clear === 1 ? 14 : -10;
    score += rangeBonus(randW, 0, 15, 28);
    score += rangeBonus(casW, 10, 35, 24);
    score += rangeBonus(careW, 18, 60, 10);
    score += rangeBonus(stratW, 80, 100, 22);
    score += Math.min(22, realRate * 0.22);
    score += Math.min(20, Math.max(-20, (stratW - casW - 25) * 0.5));
    score += (primaryDiagnostics?.breakthroughs?.earnedReleases ?? 0) > 0 ? 12 : c.breakthrough_flag > 0 ? 6 : -6;
    score += (primaryDiagnostics?.nearJamRecovery?.freedSpaceCount ?? 0) > 0 ? 6 : 0;
  }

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
    targetFit: {
      hardPass: hardFailures.length === 0,
      hardFailures,
      targetMisses,
      meetsAllTargets: hardFailures.length === 0 && targetMisses.length === 0,
      score: Number(score.toFixed(2)),
    },
    evalMs: Math.round(performance.now() - t0),
  };
}

// ============================================================================
// 4. Stage 1 Fast Screening (120s / 160 Candidates) -> Stage 2 Top-5 Finalists
// ============================================================================

function screenCandidateB2b(baseLevel, cand, targetCanonical, seenQueueHashes, rejectCounts) {
  const bump = (reason) => {
    rejectCounts[reason] = (rejectCounts[reason] ?? 0) + 1;
  };
  let baseTry;
  try {
    baseTry = applyLevelOverride(baseLevel, cand.override, diffMod);
  } catch {
    bump('invalid_override');
    return null;
  }

  let chosenVariant = null;
  let columns = null;
  let lvl = null;
  let cols0Json = null;

  for (let v = 0; v < 5; v += 1) {
    const tryLvl = v === 0 ? baseTry : applyLevelOverride(baseLevel, { ...cand.override, variant: v }, diffMod);
    let cols;
    try {
      cols = engine.buildReversePeelQueue(tryLvl);
    } catch {
      continue;
    }
    const colsJson = JSON.stringify(cols);
    if (v === 0) cols0Json = colsJson;
    else if (cols0Json && colsJson === cols0Json) continue; // Reject silent fallback to variant 0

    if (countTinyCrumbs(tryLvl, cols) > 0) continue;
    if (tryLvl.difficulty.hitchTriples) {
      const lc = new Map();
      for (const b of cols.flat()) if (b.linkId) lc.set(b.linkId, (lc.get(b.linkId) ?? 0) + 1);
      if (!Array.from(lc.values()).some((n) => n >= 3)) continue;
    }
    const qHash = createHash('sha256').update(colsJson).digest('hex');
    if (seenQueueHashes.has(qHash)) {
      bump('duplicate_queue');
      return null;
    }
    const solved = engine.solveQueueDetailed(tryLvl, cols, 14000);
    if (solved.status !== 'solved_booster_free' || !solved.picks) continue;
    const kl = engine.validateKeyLockGraph(tryLvl, cols, 3500);
    if (!kl.valid) continue;
    // Skip redundant 14k-node human-info solver in Stage 1 when queue has 0 mystery baskets (Stage 2 still verifies it!)
    const hasAnyMystery = (tryLvl.difficulty.mysteryRate ?? 0) > 0 || cols.some((col) => col.some((b) => b.isMystery));
    if (hasAnyMystery) {
      const hum = engine.solveQueueHumanInfo(tryLvl, cols, 14000);
      if (hum.status !== 'human_solvable') continue;
    }

    seenQueueHashes.add(qHash);
    chosenVariant = v;
    columns = cols;
    lvl = tryLvl;
    break;
  }

  if (chosenVariant === null || !columns || !lvl) {
    bump('unbuildable_or_unsolvable_or_crumbs');
    return null;
  }

  // Lightweight 20-trial Random/Casual screen
  const rand20 = runClassicBot(lvl, columns, 0.0, 20).winPct;
  const cas20 = runClassicBot(lvl, columns, 0.6, 20).winPct;

  if (targetCanonical === 'normal') {
    if (cas20 < 30 || cas20 > 85 || rand20 > 65) {
      bump(cas20 < 30 ? 'casual_too_low' : cas20 > 85 ? 'casual_too_high' : 'random_too_high');
      return null;
    }
  } else {
    if (rand20 > 20 || cas20 > 45 || cas20 < 5) {
      bump(rand20 > 20 ? 'random_too_high' : cas20 > 45 ? 'casual_too_high' : 'casual_too_low');
      return null;
    }
  }

  // Visible-only fast opening readability check (no real-engine sim in Stage 1!)
  const open = auditLevelOpening(engine, lvl, { checkViability: false, checkRealEngine: false });
  const c = open.counts;
  const prod = open.immediatelyProductiveDecisions;
  if (c.uninformed_gamble > 0 || c.unresolved > 0) {
    bump('ug_or_u_opening');
    return null;
  }
  if (open.distinctOpeningDecisions > 0 && c.immediate_clear >= open.distinctOpeningDecisions) {
    bump('dead_easy_opening');
    return null;
  }
  if (targetCanonical === 'normal' && prod === 0 && c.strategic_dig === 0) {
    bump('no_normal_opening');
    return null;
  }
  if (prod === 0 && c.strategic_dig === 0 && c.deep_strategic_dig === 0) {
    bump('no_readable_opening');
    return null;
  }

  // Quick 1-seed fast Strategic check (identical b2-v1.1.0!) so Stage 2's <=5 finalist slots go to Strategic-winnable queues
  const seed1 = lvl.id * 10007 + 997;
  const quickStrat = runStrategicTrial(engine, lvl, columns, seed1, {
    depth: SEARCH_DEPTH,
    beamWidth: BEAM_WIDTH,
    maxNodesPerMove: MAX_NODES,
    deadlineMs: performance.now() + 4500,
  });
  if (quickStrat.timedOut || !quickStrat.won) {
    bump(quickStrat.timedOut ? 'quick_strat_timeout' : 'quick_strat_lost');
    return null;
  }

  let innerScore = 0;
  if (targetCanonical === 'normal') {
    innerScore =
      60 -
      Math.abs(cas20 - 58) * 0.9 -
      Math.abs(rand20 - 22) * 0.6 +
      (prod >= 1 ? 12 : 8) +
      Math.min(12, (quickStrat.metrics.multiWaitingResumes ?? 0) * 4) +
      (quickStrat.metrics.peakSlots <= 4 ? 6 : 0);
  } else {
    innerScore =
      70 -
      rand20 * 1.8 -
      Math.abs(cas20 - 20) * 1.0 +
      (c.immediate_clear === 0 ? 16 : c.immediate_clear === 1 ? 10 : -8) +
      c.breakthrough_flag * 5 +
      Math.min(16, (quickStrat.metrics.multiWaitingResumes ?? 0) * 5) +
      Math.min(10, (quickStrat.metrics.nearCapacityEscapes ?? 0) * 4);
  }

  return {
    candidateId: cand.candidateId,
    override: { ...cand.override, variant: chosenVariant },
    level: lvl,
    innerScore: Number(innerScore.toFixed(2)),
    quickStats: {
      rand20,
      cas20,
      prod,
      sd: c.strategic_dig,
      dsd: c.deep_strategic_dig,
      bt: c.breakthrough_flag,
      quickStratWon: true,
      quickMultiRes: quickStrat.metrics.multiWaitingResumes,
      quickPeakSlots: quickStrat.metrics.peakSlots,
    },
  };
}

function retuneTargetLevel(baseLevel, b2Entry, prevNeighborSig, checkpoints, baselineFp) {
  const t0 = performance.now();
  const targetCanonical = baseLevel.key === 'boone-6' ? 'normal' : 'county_finale';
  const targetSpec = {
    label: targetCanonical === 'normal' ? 'Normal' : 'Very Hard (County Finale)',
    canonical: targetCanonical,
    targetTier: targetCanonical === 'normal' ? 'Normal' : 'Super Hard',
  };
  const origFp = baselineFp.levelFingerprints[baseLevel.key];
  const origSnapshot = extractLevelTuningSnapshot(baseLevel);

  const ckHash = createHash('sha256')
    .update(
      JSON.stringify({
        stageVersion: STAGE_VERSION,
        diagVersion: B2_DIAGNOSTICS_VERSION,
        key: baseLevel.key,
        origFp,
        targetSpec,
        prevNeighborSig,
        caps: { INNER_CANDIDATE_CAP, INNER_TIME_CAP_MS, MAX_FINALISTS, CLASSIC_RUNS, STRATEGIC_RUNS, REAL_STRATEGIC_RUNS },
      }),
    )
    .digest('hex');

  if (useResume && !forceRun && checkpoints[baseLevel.key]?.checkpointHash === ckHash) {
    console.log(`[CACHED] ${baseLevel.key} -> ${checkpoints[baseLevel.key].disposition}`);
    return checkpoints[baseLevel.key];
  }

  console.log(`\n=== Stage B2b Retuning: ${baseLevel.key} (Lv ${baseLevel.id}, target=${targetSpec.label}) ===`);

  // Authoritatively re-evaluate original baseline under identical B2b diagnostics (with nearJamSamples!)
  const beforeEval = evaluateAuthoritative(baseLevel, prevNeighborSig, targetCanonical);
  console.log(
    `  [BEFORE] ${beforeEval.tier} | Rand ${beforeEval.bots.random.winPct}% Cas ${beforeEval.bots.casual.winPct}% Care ${beforeEval.bots.careful.winPct}% Strat ${beforeEval.bots.strategic.winPct}% | Real ${beforeEval.realEngineStrategic.wins}/${beforeEval.realEngineStrategic.completedTrials} | score=${beforeEval.targetFit.score}`,
  );

  // Stage 1: Fast bounded inner screening (120s / 160 candidates)
  const grid = baseLevel.key === 'boone-6' ? buildBoone6Grid(baseLevel) : buildBoone10Grid(baseLevel);
  const seenQueueHashes = new Set([
    createHash('sha256').update(JSON.stringify(engine.createGame(baseLevel).columns)).digest('hex'),
  ]);
  const rejectCounts = {};
  const survivors = [];
  let screenedCount = 0;
  const innerStart = performance.now();

  for (const cand of grid) {
    const elapsed = performance.now() - innerStart;
    if (elapsed >= INNER_TIME_CAP_MS) {
      console.log(`  [Stage 1] Reached 120s inner time budget after ${screenedCount}/${grid.length} candidates (${survivors.length} survivors).`);
      break;
    }
    screenedCount += 1;
    const hit = screenCandidateB2b(baseLevel, cand, targetCanonical, seenQueueHashes, rejectCounts);
    if (hit) {
      survivors.push(hit);
      console.log(
        `  [Stage 1 HIT #${survivors.length}] ${hit.candidateId} (${(elapsed / 1000).toFixed(1)}s, #${screenedCount}/${grid.length}) | score=${hit.innerScore} | r20=${hit.quickStats.rand20}% c20=${hit.quickStats.cas20}% prod=${hit.quickStats.prod} sd=${hit.quickStats.sd} dsd=${hit.quickStats.dsd} bt=${hit.quickStats.bt} mRes=${hit.quickStats.quickMultiRes} | span=${hit.override.layerSpan} scr=${hit.override.scramble}@${hit.override.scrambleRate} traps=${hit.override.traps} blk=${hit.override.minBlock}-${hit.override.maxBlock} v=${hit.override.variant}`,
      );
    } else if (screenedCount % 25 === 0) {
      console.log(`  [Stage 1] ${screenedCount}/${grid.length} screened in ${(elapsed / 1000).toFixed(1)}s (${survivors.length} survivors)`);
    }
  }
  const stage1Ms = Math.round(performance.now() - innerStart);
  console.log(`  [Stage 1 DONE] screened=${screenedCount}, survivors=${survivors.length} in ${(stage1Ms / 1000).toFixed(1)}s | rejects=${JSON.stringify(rejectCounts)}`);

  // Select at most 5 distinct top finalists (preferring parameter diversity across top scorers!)
  survivors.sort((a, b) => b.innerScore - a.innerScore);
  const finalists = [];
  const seenFp = new Set([origFp]);
  for (const s of survivors) {
    if (finalists.length >= MAX_FINALISTS) break;
    const { fingerprint } = computeResolvedLevelFingerprint(engine, s.level);
    if (seenFp.has(fingerprint)) continue;
    seenFp.add(fingerprint);
    finalists.push(s);
  }

  // Stage 2: Authoritative verification of <=5 finalists
  const stage2Start = performance.now();
  const finalistSummaries = [];
  let bestPassing = null;

  for (let i = 0; i < finalists.length; i += 1) {
    const fin = finalists[i];
    console.log(`  [Stage 2 Finalist ${i + 1}/${finalists.length}] Evaluating ${fin.candidateId}...`);
    const evalRes = evaluateAuthoritative(fin.level, prevNeighborSig, targetCanonical);

    // Honest quality gate matching §3 / §4
    const randW = evalRes.bots.random.winPct ?? 100;
    const casW = evalRes.bots.casual.winPct ?? 0;
    const stratW = evalRes.bots.strategic.winPct ?? 0;
    const realOk = evalRes.realEngineStrategic.wins > 0 && evalRes.realEngineStrategic.timedOutTrials === 0;
    const realStrong =
      evalRes.realEngineStrategic.completedTrials > 0 &&
      evalRes.realEngineStrategic.wins / evalRes.realEngineStrategic.completedTrials >= 0.66;

    const qualityRejects = [...evalRes.targetFit.hardFailures];
    if (!realOk) qualityRejects.push('no_real_strategic_win');
    if (targetCanonical === 'normal') {
      if (casW < 35) qualityRejects.push(`cas_too_low_${casW}%`);
      if (casW > 84) qualityRejects.push(`cas_too_high_${casW}%`);
      if (randW > 58) qualityRejects.push(`rand_too_high_${randW}%`);
      if (stratW - casW < 12) qualityRejects.push(`insufficient_skill_gap_${(stratW - casW).toFixed(0)}pp`);
      if (!realStrong) qualityRejects.push(`real_strat_weak_${evalRes.realEngineStrategic.wins}/${evalRes.realEngineStrategic.completedTrials}`);
    } else {
      if (randW > 18) qualityRejects.push(`finale_rand_too_high_${randW}%`);
      if (casW > 42) qualityRejects.push(`finale_cas_too_high_${casW}%`);
      if (stratW < 70) qualityRejects.push(`finale_strat_too_low_${stratW}%`);
      if (stratW - casW < 30) qualityRejects.push(`finale_insufficient_gap_${(stratW - casW).toFixed(0)}pp`);
      if (!realStrong) qualityRejects.push(`real_strat_weak_${evalRes.realEngineStrategic.wins}/${evalRes.realEngineStrategic.completedTrials}`);
    }

    const accepted = qualityRejects.length === 0;
    finalistSummaries.push({
      candidateId: fin.candidateId,
      override: fin.override,
      accepted,
      rejectionReasons: qualityRejects,
      targetMisses: evalRes.targetFit.targetMisses,
      score: evalRes.targetFit.score,
      randPct: randW,
      casPct: casW,
      carePct: evalRes.bots.careful.winPct,
      stratPct: stratW,
      stratUniqueTraces: evalRes.bots.strategic.uniqueTrajectories,
      realWins: `${evalRes.realEngineStrategic.wins}/${evalRes.realEngineStrategic.completedTrials}`,
      realUniqueTraces: evalRes.realEngineStrategic.uniqueTraces,
      blindFastReplayParity: evalRes.realEngineStrategic.blindFastReplayParity,
      openingCounts: evalRes.opening.counts,
      earnedBreakthroughs: evalRes.diagnostics?.breakthroughs?.earnedReleases ?? 0,
      nearJamRecovered: `${evalRes.diagnostics?.nearJamRecovery?.freedSpaceCount ?? 0}/${evalRes.diagnostics?.nearJamRecovery?.genuineNearJams ?? 0}`,
      sig: evalRes.openingSignature,
    });

    console.log(
      `    -> ${accepted ? 'ACCEPT' : 'REJECT'} | Rand ${randW}% Cas ${casW}% Care ${evalRes.bots.careful.winPct}% Strat ${stratW}% (${evalRes.bots.strategic.uniqueTrajectories}u) | Real ${evalRes.realEngineStrategic.wins}/${evalRes.realEngineStrategic.completedTrials} (blind=${evalRes.realEngineStrategic.blindFastReplayParity}) | BT=${evalRes.diagnostics?.breakthroughs?.earnedReleases ?? 0}e | score=${evalRes.targetFit.score}${qualityRejects.length ? ` | rejects=[${qualityRejects.join(',')}]` : ''}`,
    );

    if (accepted && (!bestPassing || evalRes.targetFit.score > bestPassing.evalRes.targetFit.score)) {
      bestPassing = { fin, evalRes };
    }
  }
  const stage2Ms = Math.round(performance.now() - stage2Start);

  let disposition = 'UNRESOLVED';
  let chosenOverride = null;
  let chosenCandidateId = 'live-original';
  let afterEval = beforeEval;
  let rationale = '';

  if (bestPassing) {
    const a = bestPassing.evalRes;
    disposition = 'PROPOSED';
    chosenOverride = bestPassing.fin.override;
    chosenCandidateId = bestPassing.fin.candidateId;
    afterEval = a;
    rationale = `Stage B2b targeted ${targetSpec.label} candidate (${chosenCandidateId}): Rand ${beforeEval.bots.random.winPct}%->${a.bots.random.winPct}%, Cas ${beforeEval.bots.casual.winPct}%->${a.bots.casual.winPct}%, Care ${beforeEval.bots.careful.winPct}%->${a.bots.careful.winPct}%, Strat ${beforeEval.bots.strategic.winPct}%->${a.bots.strategic.winPct}%, Real ${beforeEval.realEngineStrategic.wins}/${beforeEval.realEngineStrategic.completedTrials}->${a.realEngineStrategic.wins}/${a.realEngineStrategic.completedTrials}, UG=0, U=0, 100% real-engine solver verified.`;
  } else {
    rationale = `Stage B2b expanded search (screened=${screenedCount}, survivors=${survivors.length}, finalists=${finalists.length}) produced 0 candidates passing all strict ${targetSpec.label} + real-engine Strategic gates; retained original unchanged.`;
  }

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
      stage: 'B2b',
      innerBudgetMs: INNER_TIME_CAP_MS,
      innerCandidateCap: INNER_CANDIDATE_CAP,
      innerEvaluated: screenedCount,
      screenedSurvivors: survivors.length,
      stage1RejectCounts: rejectCounts,
      finalistsEvaluated: finalists.length,
      finalistSummaries,
      stage1Ms,
      stage2Ms,
      elapsedMs: Math.round(performance.now() - t0),
    },
    evidence: { before: beforeEval, after: afterEval },
    checkpointHash: ckHash,
  };

  console.log(`  [RESULT ${baseLevel.key}] ${disposition} (${chosenCandidateId}) in ${(entry.searchStats.elapsedMs / 1000).toFixed(1)}s`);
  return entry;
}

// ============================================================================
// 5. Merged 20-Level Markdown Report Generator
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

function renderCountyTable(title, entries) {
  const lines = [
    `## ${title}`,
    '',
    '| Lv | Key | Disp | Tier (Before → After) | Opening (Before → After) | Front Conn (B→A) | Rand / Cas / Care (Before → After) | Strategic b2-v1.1.0 (Before → After) | Real-Engine Strat (B→A) | Archetype (B→A) | Adj Rep | Solver / Real | Fast-vs-Real Notes |',
    '| :-: | :--- | :---: | :--- | :--- | :---: | :--- | :--- | :---: | :--- | :---: | :---: | :--- |',
  ];
  for (const e of entries) {
    const b = e.evidence.before;
    const a = e.evidence.after;
    const bBots = `${b.bots.random.winPct}%/${b.bots.casual.winPct}%/${b.bots.careful.winPct}%`;
    const aBots = `${a.bots.random.winPct}%/${a.bots.casual.winPct}%/${a.bots.careful.winPct}%`;
    const bReal = `${b.realEngineStrategic.wins}/${b.realEngineStrategic.completedTrials}`;
    const aReal = `${a.realEngineStrategic.wins}/${a.realEngineStrategic.completedTrials}`;
    const openDiffs = a.opening.fastVsRealDiscrepancies.length;
    const fvrNote = `${openDiffs} open diff; blind=${a.realEngineStrategic.blindFastReplayParity}`;
    lines.push(
      `| ${e.id} | \`${e.key}\` | **${e.disposition}** | ${b.tier} → **${a.tier}** (${e.intendedThreePeak.label}) | ${fmtOpenCounts(b.opening.counts)} → ${fmtOpenCounts(a.opening.counts)} | ${b.opening.frontRowConnectedOpportunities.total}→${a.opening.frontRowConnectedOpportunities.total} | ${bBots} → ${aBots} | ${fmtStratCell(b.bots.strategic)} → ${fmtStratCell(a.bots.strategic)} | ${bReal} → ${aReal} | \`${b.primaryArchetype}\` → \`${a.primaryArchetype}\` | ${a.repeatsPrevAdjacent ? 'YES' : 'no'} | ${a.solver.status === 'solved_booster_free' && a.solver.realEngineReplayVerified ? 'win/real' : 'FAIL'} | ${fvrNote} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}

function buildB2bComparisonMarkdown(manifest) {
  const entries = manifest.pilotKeys.map((k) => manifest.levels[k]);
  const warren = entries.filter((e) => e.key.startsWith('warren-'));
  const boone = entries.filter((e) => e.key.startsWith('boone-'));
  const byDisp = (d) => entries.filter((e) => e.disposition === d);

  const lines = [
    '# Stage B2b — Merged Warren & Boone Staged Pilot Comparison',
    '',
    `- **Generated:** ${manifest.generatedAt}`,
    `- **Stage:** B2b Targeted Boone County Retuning (\`boone-6\` & \`boone-10\` only; \`boone-2\` accepted as \`KEEP_EXCEPTION\`; all other 17 pilot entries preserved byte-for-byte from Stage B2).`,
    `- **Strategic Bot Version:** \`${manifest.diagnosticVersion}\` (unchanged from Stage B2; no algorithm changes made to force passes).`,
    `- **Live Campaign Status:** 100% UNCHANGED — art SHA-256 \`${manifest.baseline.artSha256}\`, Daily Harvest \`${manifest.baseline.dailySha256}\`, aggregate 100-level \`${manifest.baseline.aggregate100LevelsSha256}\`.`,
    `- **Final 20-Level Dispositions:** **${byDisp('PROPOSED').length} PROPOSED** (${byDisp('PROPOSED').map((e) => `\`${e.key}\``).join(', ') || 'none'}) | **${byDisp('KEEP').length} KEEP** (${byDisp('KEEP').map((e) => `\`${e.key}\``).join(', ') || 'none'}) | **${byDisp('KEEP_EXCEPTION').length} KEEP_EXCEPTION** (${byDisp('KEEP_EXCEPTION').map((e) => `\`${e.key}\``).join(', ') || 'none'}) | **${byDisp('UNRESOLVED').length} UNRESOLVED** (${byDisp('UNRESOLVED').map((e) => `\`${e.key}\``).join(', ') || 'none'})`,
    '',
    renderCountyTable('Warren County (Levels 11–20) — Preserved Exact from B2', warren),
    renderCountyTable('Boone County (Levels 61–70) — B2b Targeted Retuning Merged', boone),
    '## Stage B2b Targeted Level Deep Dives (`boone-6` & `boone-10`)',
    '',
  ];

  for (const key of TARGET_KEYS) {
    const e = manifest.levels[key];
    const b = e.evidence.before;
    const a = e.evidence.after;
    const st = e.searchStats;
    lines.push(
      `### Lv ${e.id} \`${e.key}\` (${e.name}) — **${e.disposition}**`,
      '',
      `- **Target:** ${e.intendedThreePeak.label} (\`${e.intendedThreePeak.targetTier}\`)`,
      `- **Search Stats:** Screened \`${st.innerEvaluated}/${st.innerCandidateCap}\` candidates in \`${(st.stage1Ms / 1000).toFixed(1)}s\` (\`${st.screenedSurvivors}\` Stage-1 survivors) -> Evaluated \`${st.finalistsEvaluated}\` finalists in \`${(st.stage2Ms / 1000).toFixed(1)}s\`.`,
      `- **Stage-1 Rejections:** \`${JSON.stringify(st.stage1RejectCounts)}\``,
      `- **Tuning (Before → After):** \`${JSON.stringify(e.originalConfig)}\` → \`${JSON.stringify(e.override ?? e.originalConfig)}\``,
      `- **Metrics (Before → After):**`,
      `  - Random / Casual / Careful (50 runs): \`${b.bots.random.winPct}% / ${b.bots.casual.winPct}% / ${b.bots.careful.winPct}%\` → **\`${a.bots.random.winPct}% / ${a.bots.casual.winPct}% / ${a.bots.careful.winPct}%\`**`,
      `  - Strategic \`b2-v1.1.0\` (10 runs): \`${fmtStratCell(b.bots.strategic)}\` → **\`${fmtStratCell(a.bots.strategic)}\`**`,
      `  - Real-Engine Strategic replanning: \`${b.realEngineStrategic.wins}/${b.realEngineStrategic.completedTrials}\` (\`${b.realEngineStrategic.uniqueTraces}\` unique traces) → **\`${a.realEngineStrategic.wins}/${a.realEngineStrategic.completedTrials}\`** (\`${a.realEngineStrategic.uniqueTraces}\` unique traces; blind fast replay: \`${a.realEngineStrategic.blindFastReplayParity}\`)`,
      `  - Opening: \`${fmtOpenCounts(b.opening.counts)}\` → **\`${fmtOpenCounts(a.opening.counts)}\`** (fast-vs-real opening diffs: \`${a.opening.fastVsRealDiscrepancies.length}\`)`,
      `- **Three Strategic Metrics (After, observed on real-engine trace):**`,
      `  - **A. Opening Decision Impact:** \`${JSON.stringify(a.diagnostics?.openingDecisionImpact?.examples ?? [])}\``,
      `  - **B. Earned Breakthroughs:** \`${a.diagnostics?.breakthroughs?.earnedReleases ?? 0}\` earned / \`${a.diagnostics?.breakthroughs?.routineAmbientReleases ?? 0}\` routine — samples: \`${JSON.stringify(a.diagnostics?.breakthroughs?.samples ?? [])}\``,
      `  - **C. Recovery Opportunities (Genuine Near-Jams >=4 idle parked slots):** \`${a.diagnostics?.nearJamRecovery?.freedSpaceCount ?? 0}/${a.diagnostics?.nearJamRecovery?.genuineNearJams ?? 0}\` — samples: \`${JSON.stringify(a.diagnostics?.nearJamRecovery?.samples ?? [])}\``,
      `- **Finalists Evaluated (${st.finalistSummaries.length}):**`,
    );
    for (const f of st.finalistSummaries) {
      lines.push(
        `  - \`${f.candidateId}\`: **${f.accepted ? 'ACCEPTED' : 'REJECTED'}** | score=${f.score} | Rand ${f.randPct}% Cas ${f.casPct}% Care ${f.carePct}% Strat ${f.stratPct}% (${f.stratUniqueTraces}u) | Real ${f.realWins} (${f.realUniqueTraces}u, blind=${f.blindFastReplayParity}) | BT=${f.earnedBreakthroughs}e | NJ=${f.nearJamRecovered}${f.rejectionReasons.length ? ` | rejections: \`${f.rejectionReasons.join(', ')}\`` : ''}`,
      );
    }
    lines.push('');
  }

  lines.push(
    '### Intentional Exception — Lv 62 `boone-2` (`KEEP_EXCEPTION`)',
    '',
    `- **Disposition:** \`KEEP_EXCEPTION\` (gameplay configuration 100% unchanged from live campaign; fingerprint \`${manifest.levels['boone-2'].originalFingerprint}\`).`,
    '- **Reason:** Existing 198-cube, 4-color open-perimeter mosaic naturally produces high Random win rates without altering artwork or board geometry, so it is explicitly accepted as an Easy exception while preserving original artwork.',
    '',
  );

  return lines.join('\n');
}

// ============================================================================
// 6. Main Runner
// ============================================================================

const startedAll = performance.now();
console.log(`Stage B2b Targeted Boone Retuning (${STAGE_VERSION})`);
console.log(`Targets: ${TARGET_KEYS.join(', ')} | Budget: ${INNER_TIME_CAP_MS / 1000}s / ${INNER_CANDIDATE_CAP} candidates / max ${MAX_FINALISTS} finalists | resume=${useResume}\n`);

// Gate 1: Fairness check on unchanged b2-v1.1.0 bot
const fairness = verifyStrategicFairness(engine);
console.log(`[PASS] Strategic bot fairness (${STRATEGIC_BOT_VERSION}): ${fairness.seedsTested} seeds, visibleRows=${fairness.visibleQueueRows}, 0 leakage`);

// Gate 2: Live campaign matches B1 100%
const baseline = verifyLiveAgainstB1();
console.log(`[PASS] Live campaign matches B1 100% (art=${baseline.artSha256.slice(0, 16)}..., agg100=${baseline.aggregate100LevelsSha256.slice(0, 16)}...)`);

// Gate 3: Load original B2 manifest (read-only!)
assert.ok(fs.existsSync(B2_MANIFEST_PATH), `Missing Stage B2 manifest: ${B2_MANIFEST_PATH}`);
const b2Manifest = JSON.parse(fs.readFileSync(B2_MANIFEST_PATH, 'utf8'));
assert.equal(b2Manifest.pilotKeys.length, 20, 'Expected 20 pilot keys in B2 manifest');

fs.mkdirSync(OUT_DIR, { recursive: true });
let checkpoints = {};
if (useResume && !forceRun && fs.existsSync(CHECKPOINT_PATH)) {
  try {
    const raw = JSON.parse(fs.readFileSync(CHECKPOINT_PATH, 'utf8'));
    if (raw.stageVersion === STAGE_VERSION) checkpoints = raw.levels ?? {};
    else console.log(`[INFO] Ignoring stale B2b checkpoints (${raw.stageVersion} != ${STAGE_VERSION}).`);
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

const levelByKey = new Map(engine.LEVELS.map((l) => [l.key, l]));
const mergedLevels = {};

for (const key of b2Manifest.pilotKeys) {
  if (key === 'boone-2') {
    const orig = structuredClone(b2Manifest.levels[key]);
    mergedLevels[key] = {
      ...orig,
      disposition: 'KEEP_EXCEPTION',
      override: null,
      stagedFingerprint: orig.originalFingerprint,
      rationale:
        'Accepted intentional Easy difficulty exception due to existing 198-cube, 4-color open-perimeter mosaic; gameplay configuration unchanged from live campaign.',
    };
  } else if (!TARGET_KEYS.includes(key)) {
    // Preserve exact B2 entry byte-for-byte!
    mergedLevels[key] = structuredClone(b2Manifest.levels[key]);
  }
}

// Retune ONLY boone-6 and boone-10
const prevSigFor = {
  'boone-6': mergedLevels['boone-5']?.evidence?.after?.openingSignature ?? null,
  'boone-10': mergedLevels['boone-9']?.evidence?.after?.openingSignature ?? null,
};

for (const key of TARGET_KEYS) {
  const baseLevel = levelByKey.get(key);
  const entry = retuneTargetLevel(baseLevel, b2Manifest.levels[key], prevSigFor[key], checkpoints, baseline);
  checkpoints[key] = entry;
  saveCk();
  const { checkpointHash: _ck, ...clean } = entry;
  mergedLevels[key] = clean;
}

const mergedManifest = {
  schemaVersion: 1,
  stage: 'B2b',
  baseStageManifest: 'reports/staged-pilot/warren-boone-candidates.json',
  stageVersion: STAGE_VERSION,
  diagnosticVersion: STRATEGIC_BOT_VERSION,
  diagnosticsCollectorVersion: B2_DIAGNOSTICS_VERSION,
  generatedAt: new Date().toISOString(),
  baseline: {
    artSha256: baseline.artSha256,
    dailySha256: baseline.dailySha256,
    aggregate100LevelsSha256: baseline.aggregate100LevelsSha256,
  },
  pilotKeys: b2Manifest.pilotKeys,
  levels: Object.fromEntries(b2Manifest.pilotKeys.map((k) => [k, mergedLevels[k]])),
};

fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(mergedManifest, null, 2)}\n`);
fs.writeFileSync(COMPARISON_MD_PATH, buildB2bComparisonMarkdown(mergedManifest));

const totalSec = ((performance.now() - startedAll) / 1000).toFixed(1);
console.log(`\nStage B2b completed in ${totalSec}s.`);
console.log(`Wrote merged manifest -> ${MANIFEST_PATH}`);
console.log(`Wrote comparison MD   -> ${COMPARISON_MD_PATH}`);
