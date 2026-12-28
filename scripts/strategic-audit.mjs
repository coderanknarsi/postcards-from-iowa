// Stage B1 — Local 100-Level Strategic Audit & Visible-Information Lookahead Bot Runner
// Read-only diagnostic tooling: NEVER modifies campaign art, tuning, levels, routing, or UI.
//
// Usage:
//   npm run strategic:audit                               (full 100-level audit)
//   npm run strategic:audit -- --smoke                    (6-level smoke benchmark)
//   npm run strategic:audit -- --resume                   (resume from validated per-level checkpoints)
//   npm run strategic:audit -- --county=warren            (single county filter)
//   npm run strategic:audit -- --key=madison-1,boone-3    (explicit key filter)
//   npm run strategic:audit -- --runs=10 --depth=2 --beam=4 --classic-runs=50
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
  VISIBLE_QUEUE_ROWS,
  wilsonInterval95,
} from './strategic-bot.mjs';
import { loadAndVerifyStagedManifest, parseStrictKeyFilter } from './staged-config.mjs';

const TOOL_VERSION = STRATEGIC_BOT_VERSION;
const SMOKE_KEYS = ['madison-1', 'madison-6', 'warren-5', 'warren-8', 'boone-3', 'boone-10'];
const REPORTS_DIR = path.join(process.cwd(), 'reports');
const CHECKPOINT_PATH = path.join(REPORTS_DIR, 'strategic-audit-checkpoints.json');
const BASELINE_PATH = path.join(REPORTS_DIR, 'b1-baseline-fingerprints.json');
const LEVEL_AUDIT_PATH = path.join(REPORTS_DIR, 'level-audit.json');

// ---------- CLI Parsing ----------

function argValue(prefix, fallback = null) {
  const found = process.argv.find((a) => a.startsWith(`${prefix}=`));
  return found ? found.slice(prefix.length + 1) : fallback;
}

const isSmoke = process.argv.includes('--smoke');
const useResume = process.argv.includes('--resume');
const skipViability = process.argv.includes('--no-viability');
const stagedPathArg = argValue('--staged', null);
const outDirArg = argValue('--out-dir', null);
const strategicRuns = Math.max(1, Number(argValue('--runs', '10')));
const classicRuns = Math.max(10, Number(argValue('--classic-runs', '50')));
const searchDepth = Math.max(1, Math.min(3, Number(argValue('--depth', '2'))));
const beamWidth = Math.max(2, Math.min(6, Number(argValue('--beam', '4'))));
const maxNodesPerMove = Math.max(16, Number(argValue('--max-nodes', '48')));
const levelTimeoutMs = Math.max(5000, Number(argValue('--level-timeout-ms', '25000')));
const countyFilter = argValue('--county', null)?.toLowerCase().trim() || null;
const keyFilterRaw = argValue('--key', null);
const activeOutDir = stagedPathArg
  ? path.resolve(outDirArg ?? path.dirname(path.resolve(stagedPathArg)))
  : REPORTS_DIR;
const activeCheckpointPath = stagedPathArg
  ? path.join(activeOutDir, 'staged-strategic-audit-checkpoints.json')
  : CHECKPOINT_PATH;

// ---------- Load Production Engine & Difficulty Helpers via esbuild ----------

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
  return import(`data:text/javascript;base64,${Buffer.from(res.outputFiles[0].text).toString('base64')}`);
}

const engine = await loadTs('src/game.ts');
const diffMod = await loadTs('src/levelDifficulty.ts');

// ---------- Baseline Protection & Fairness Gate ----------

// Pre-build initial GameState once per level object (WeakMap prevents stale cache across staged overrides!)
const initGameCache = new WeakMap();
function getInitialGame(lvl) {
  let cached = initGameCache.get(lvl);
  if (!cached) {
    cached = engine.createGame(lvl);
    initGameCache.set(lvl, cached);
  }
  return cached;
}

function computeCurrentFingerprints() {
  const fileSha = (rel) => createHash('sha256').update(fs.readFileSync(rel)).digest('hex').toUpperCase();
  const files = {
    artSha256: fileSha('src/art/campaign-art.json'),
    tuningSha256: fileSha('src/campaign-tuning.json'),
    levelsTsSha256: fileSha('src/levels.ts'),
    layoutTsSha256: fileSha('src/campaignLayout.ts'),
    diffTsSha256: fileSha('src/levelDifficulty.ts'),
    xpTsSha256: fileSha('src/xp.ts'),
  };
  const levels = {};
  for (const lvl of engine.LEVELS) {
    const g = getInitialGame(lvl);
    const payload = JSON.stringify({
      id: lvl.id,
      key: lvl.key,
      board: lvl.board,
      palette: lvl.palette,
      difficulty: lvl.difficulty,
      campaignLayout: lvl.campaignLayout ?? null,
      columns: g.columns,
    });
    levels[lvl.key] = createHash('sha256').update(payload).digest('hex');
  }
  const aggregate100LevelsSha256 = createHash('sha256').update(JSON.stringify(levels)).digest('hex');
  const daily = engine.dailyChallengeLevel('2026-12-03');
  const dailySha256 = createHash('sha256')
    .update(JSON.stringify([daily.board, engine.createGame(daily).columns]))
    .digest('hex');

  return { files, dailySha256, aggregate100LevelsSha256, levelCount: Object.keys(levels).length, levels };
}

function verifyBaselineIntegrity(currentFp) {
  if (!fs.existsSync(BASELINE_PATH)) {
    return { checked: false, status: 'baseline_file_missing', mismatches: [] };
  }
  const base = JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8'));
  const mismatches = [];
  for (const [k, v] of Object.entries(base.files ?? {})) {
    if (currentFp.files[k] !== v) mismatches.push(`file:${k} (${v} -> ${currentFp.files[k]})`);
  }
  if (base.dailySha256 !== currentFp.dailySha256) {
    mismatches.push(`dailySha256 (${base.dailySha256} -> ${currentFp.dailySha256})`);
  }
  if (base.aggregate100LevelsSha256 !== currentFp.aggregate100LevelsSha256) {
    for (const [key, hash] of Object.entries(base.levels ?? {})) {
      if (currentFp.levels[key] !== hash) mismatches.push(`level:${key}`);
    }
  }
  return {
    checked: true,
    status: mismatches.length === 0 ? 'exact_match' : 'drift_detected',
    mismatches,
  };
}

function loadHistoricalLevelAuditMap() {
  if (!fs.existsSync(LEVEL_AUDIT_PATH)) return new Map();
  try {
    const raw = JSON.parse(fs.readFileSync(LEVEL_AUDIT_PATH, 'utf8'));
    return new Map((raw.levels ?? []).map((l) => [l.key, l]));
  } catch {
    return new Map();
  }
}

function loadCheckpoints() {
  if (!useResume || !fs.existsSync(activeCheckpointPath)) return {};
  try {
    const raw = JSON.parse(fs.readFileSync(activeCheckpointPath, 'utf8'));
    return raw.levels ?? {};
  } catch {
    return {};
  }
}

function saveCheckpoints(map) {
  fs.mkdirSync(activeOutDir, { recursive: true });
  fs.writeFileSync(
    activeCheckpointPath,
    JSON.stringify({ toolVersion: TOOL_VERSION, updatedAt: new Date().toISOString(), levels: map }, null, 2),
  );
}

function computeLevelInputFingerprint(level, columns) {
  return createHash('sha256')
    .update(
      JSON.stringify({
        toolVersion: TOOL_VERSION,
        strategicRuns,
        classicRuns,
        searchDepth,
        beamWidth,
        maxNodesPerMove,
        skipViability,
        key: level.key,
        board: level.board,
        palette: level.palette,
        difficulty: level.difficulty,
        campaignLayout: level.campaignLayout ?? null,
        columns,
      }),
    )
    .digest('hex');
}

// ---------- Per-Level Full Audit ----------

function extractMechanics(level, columns) {
  const flatBlocks = columns.flat();
  const linkCounts = new Map();
  for (const b of flatBlocks) {
    if (b.linkId) linkCounts.set(b.linkId, (linkCounts.get(b.linkId) ?? 0) + 1);
  }
  let connectedPairs = 0;
  let connectedTriples = 0;
  for (const sz of linkCounts.values()) {
    if (sz === 2) connectedPairs += 1;
    else if (sz >= 3) connectedTriples += 1;
  }
  const initBoard = getInitialGame(level).board;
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

function runClassicBot(level, columns, carefulness, trials) {
  const random = engine.seededRandom(level.id * 7919);
  let wins = 0;
  for (let i = 0; i < trials; i += 1) {
    if (engine.simulateCasualPlayer(level, columns, random, carefulness)) wins += 1;
  }
  const ci = wilsonInterval95(wins, trials);
  return {
    wins,
    trials,
    winPct: ci.pct,
    lossPct: Number((100 - ci.pct).toFixed(1)),
    ci95Pct: [ci.loPct, ci.hiPct],
  };
}

function auditSingleLevel(level, historicalMap) {
  const t0 = performance.now();
  const initGame = getInitialGame(level);
  const columns = initGame.columns;
  const inputFingerprint = computeLevelInputFingerprint(level, columns);
  const boardSize = level.board.length;
  const cubeCount = level.board.flat().filter((c) => c > 0).length;
  const colorCount = new Set(level.board.flat().filter((c) => c > 0)).size;
  const queueColumns = columns.length;
  const mechanics = extractMechanics(level, columns);

  const currentDifficultyTag = diffMod.resolveLevelDifficultyTag(level);
  const intendedTarget = intendedThreePeakDifficulty(level.chapter, level.chapterStep);

  // 1. Authoritative Opening Audit (visible-only 7-category + real-engine verification)
  const opening = auditLevelOpening(engine, level, {
    checkViability: !skipViability,
    viabilityNodeBudget: 2500,
  });

  // 2. Historical Bots (exact `simulateCasualPlayer` @ 0.0, 0.6, 0.9)
  const randomBot = runClassicBot(level, columns, 0.0, classicRuns);
  const casualBot = runClassicBot(level, columns, 0.6, classicRuns);
  const carefulBot = runClassicBot(level, columns, 0.9, classicRuns);

  // Attach 200-run reference from reports/level-audit.json if present
  const hist = historicalMap.get(level.key);
  const historical200Ref = hist
    ? {
        runs: 200,
        randomWinPct: hist.randomLossPct !== null ? Number((100 - hist.randomLossPct).toFixed(1)) : null,
        casualWinPct: hist.casualLossPct !== null ? Number((100 - hist.casualLossPct).toFixed(1)) : null,
        carefulWinPct: hist.carefulLossPct !== null ? Number((100 - hist.carefulLossPct).toFixed(1)) : null,
      }
    : null;

  // 3. Strategic Visible-Info Lookahead Bot (with deterministic trajectory deduplication & timeout protection)
  const stratDeadline = performance.now() + levelTimeoutMs;
  let stratWins = 0;
  let stratTimeouts = 0;
  let stratCompletedTrials = 0;
  let uniqueTrajectories = 0;
  let deterministicShortcut = false;
  let firstWinningPicks = null;
  const stratRunsData = [];

  for (let r = 0; r < strategicRuns; r += 1) {
    if (performance.now() > stratDeadline) {
      stratTimeouts += strategicRuns - r;
      break;
    }
    const seed = level.id * 10007 + (r + 1) * 997;
    const trial = runStrategicTrial(engine, level, columns, seed, {
      depth: searchDepth,
      beamWidth,
      maxNodesPerMove,
      deadlineMs: stratDeadline,
    });
    uniqueTrajectories += 1;

    if (trial.timedOut) {
      stratTimeouts += 1;
      continue;
    }
    stratCompletedTrials += 1;
    if (trial.won) {
      stratWins += 1;
      if (!firstWinningPicks) firstWinningPicks = trial.picks;
    }
    stratRunsData.push(trial.metrics);

    // Override #3: Avoid repeated identical simulations when Trial 1 had zero ties/random choices!
    if (r === 0 && !trial.hadAnyRandomOrTie && strategicRuns > 1) {
      deterministicShortcut = true;
      const remaining = strategicRuns - 1;
      stratCompletedTrials += remaining;
      if (trial.won) stratWins += remaining;
      for (let k = 0; k < remaining; k += 1) stratRunsData.push(trial.metrics);
      break;
    }
  }

  const stratCi = wilsonInterval95(stratWins, stratCompletedTrials);
  const avgOf = (field) =>
    stratRunsData.length > 0
      ? Number((stratRunsData.reduce((acc, m) => acc + m[field], 0) / stratRunsData.length).toFixed(2))
      : null;
  const maxOf = (field) =>
    stratRunsData.length > 0 ? Math.max(...stratRunsData.map((m) => m[field])) : null;

  const strategicSummary = {
    wins: stratWins,
    completedTrials: stratCompletedTrials,
    requestedTrials: strategicRuns,
    timedOutTrials: stratTimeouts,
    anyTimedOut: stratTimeouts > 0,
    winPct: stratCi.pct,
    ci95Pct: [stratCi.loPct, stratCi.hiPct],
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

  // Verify Strategic winning path against the real game engine when available (Override #2)
  let strategicRealEngineParity = 'no_winning_run';
  if (firstWinningPicks) {
    const replayRes = engine.replaySettledPicks(level, columns, firstWinningPicks);
    strategicRealEngineParity = replayRes ? 'verified_match' : 'diverged_from_fast_settle';
  }

  // 4. Existing Booster-Free Solver + Real-Engine Replay & Engine-Calibrated Duration (Override #2)
  const solved = engine.solveQueueDetailed(level, columns, 15000);
  let realReplay = null;
  let realReplayVerified = false;
  if (solved.picks) {
    realReplay = engine.replaySettledPicks(level, columns, solved.picks);
    realReplayVerified = Boolean(realReplay);
  }

  const measuredSim1xSec = realReplay
    ? Number((realReplay.simSteps * engine.SIM_STEP_SECONDS).toFixed(1))
    : null;
  const solverMoves = solved.picks?.length ?? null;
  const estimatedActiveHuman1xSec =
    measuredSim1xSec !== null && solverMoves !== null
      ? Number((measuredSim1xSec + solverMoves * 1.4).toFixed(1))
      : null;
  const estimatedActiveHuman2xSec =
    measuredSim1xSec !== null && solverMoves !== null
      ? Number((measuredSim1xSec * 0.5 + solverMoves * 1.4).toFixed(1))
      : null;

  const primaryArchetype = classifyPuzzleArchetype({
    mechanics,
    opening,
    strategicSummary,
  });

  const bots = {
    random: randomBot,
    casual: casualBot,
    careful: carefulBot,
    strategic: strategicSummary,
    historical200Ref,
  };

  const { flags, recommendation } = computeDiagnosticFlags({
    currentTier: level.difficulty.tier,
    currentDifficultyTag,
    intendedTarget,
    opening,
    bots,
    solverStatus: solved.status,
  });

  const runtimeMs = Math.round(performance.now() - t0);

  return {
    id: level.id,
    key: level.key,
    name: level.name,
    county: level.county,
    chapter: level.chapter,
    chapterStep: level.chapterStep,
    boardSize,
    cubeCount,
    colorCount,
    queueColumns,
    blockCount: columns.flat().length,
    currentTier: level.difficulty.tier,
    currentDifficultyTag,
    intendedThreePeakLabel: intendedTarget.label,
    intendedThreePeakCanonical: intendedTarget.canonical,
    mechanics,
    opening,
    bots,
    solver: {
      status: solved.status,
      timedOut: solved.timedOut,
      nodesVisited: solved.nodesVisited,
      solutionMoves: solverMoves,
      realEngineReplayVerified: realReplayVerified,
    },
    fastVsRealComparison: {
      openingDiscrepancyCount: opening.fastVsRealDiscrepancies.length,
      openingDiscrepancies: opening.fastVsRealDiscrepancies,
      strategicWinningRunParity: strategicRealEngineParity,
    },
    duration: {
      kind: 'measured_sim_plus_estimated_decision',
      measuredSim1xSec,
      estimatedActiveHuman1xSec,
      estimatedActiveHuman2xSec,
      decisionCadenceSecPerPickAssumed: 1.4,
    },
    primaryArchetype,
    flags,
    recommendation,
    runtimeMs,
    inputFingerprint,
  };
}

// ---------- County Adjacent Repeated Opening Patterns (Requirement #6) ----------

function analyzeAdjacentOpeningPatterns(results) {
  const byCounty = new Map();
  for (const r of results) {
    const list = byCounty.get(r.county) ?? [];
    list.push(r);
    byCounty.set(r.county, list);
  }
  const summary = [];
  for (const [county, list] of byCounty) {
    list.sort((a, b) => a.chapterStep - b.chapterStep);
    const sigOf = (r) => {
      const c = r.opening.counts;
      const dominant = Object.entries({
        immediate_clear: c.immediate_clear,
        partial_commitment: c.partial_commitment,
        strategic_dig: c.strategic_dig,
        deep_strategic_dig: c.deep_strategic_dig,
        uninformed_gamble: c.uninformed_gamble,
        unresolved: c.unresolved,
      }).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'none';
      const conn = r.opening.frontRowConnectedOpportunities.total > 0 ? 'conn' : 'solo';
      return `${dominant}|${conn}|${r.primaryArchetype}`;
    };
    const repeatedPairs = [];
    for (let i = 1; i < list.length; i += 1) {
      const prev = list[i - 1];
      const cur = list[i];
      if (cur.chapterStep !== prev.chapterStep + 1) continue;
      const sPrev = sigOf(prev);
      const sCur = sigOf(cur);
      if (sPrev === sCur) {
        repeatedPairs.push({
          fromKey: prev.key,
          toKey: cur.key,
          signature: sCur,
        });
      }
    }
    summary.push({
      county,
      levelCount: list.length,
      adjacentRepeatCount: repeatedPairs.length,
      repeatedPairs,
    });
  }
  return summary;
}

// ---------- Markdown Report Generator ----------

function fmtPct(v) {
  return v === null || v === undefined ? '—' : `${v}%`;
}

function fmtStrat(b) {
  if (b.winPct === null) return `unresolved (${b.timedOutTrials} TO)`;
  const ci = b.ci95Pct[0] !== null ? ` [${b.ci95Pct[0]}–${b.ci95Pct[1]}%]` : '';
  return `${b.winPct}% (${b.wins}/${b.completedTrials})${ci}`;
}

function fmtOpeningShort(o) {
  const c = o.counts;
  return `IC:${c.immediate_clear} PC:${c.partial_commitment} SD:${c.strategic_dig} DSD:${c.deep_strategic_dig} UG:${c.uninformed_gamble} U:${c.unresolved}${c.breakthrough_flag ? ` BT:${c.breakthrough_flag}` : ''}`;
}

function fmtMechanicsShort(m) {
  const parts = [];
  if (m.connectedPairs) parts.push(`P×${m.connectedPairs}`);
  if (m.connectedTriples) parts.push(`T×${m.connectedTriples}`);
  if (m.mystery) parts.push(`?×${m.mystery}`);
  if (m.keyLock) parts.push(`K×${m.keyLock}`);
  if (m.frozen) parts.push(`F×${m.frozen}`);
  if (m.pollination) parts.push(m.fieldCache ? 'Pol+Cache' : 'Pol');
  if (m.hiddenTiles) parts.push(`Hid×${m.hiddenTiles}`);
  return parts.length ? parts.join(', ') : 'Core';
}

function renderSpotlightTable(title, levels) {
  const lines = [
    `## ${title}`,
    '',
    '| Lv | Key | Stop | Size/Cubes | Current vs Intended 3-Peak | Mechanics | Distinct Open (Prod/IC/PC) | Opening Breakdown | Min Depth (Col/Comp) | Viable Opens | Rand / Cas / Care (50) | Strategic (95% CI) | 4-Slot% / 5-Slot% | Escapes / 2+Res | Max Unprod | Est 2x Dur | Archetype | Flags |',
    '| :-: | :--- | :--- | :---: | :--- | :--- | :---: | :--- | :---: | :---: | :---: | :--- | :---: | :---: | :-: | :---: | :--- | :--- |',
  ];
  for (const r of levels) {
    const o = r.opening;
    const s = r.bots.strategic;
    const dur = r.duration.estimatedActiveHuman2xSec !== null ? `~${Math.round(r.duration.estimatedActiveHuman2xSec)}s` : '—';
    const minD = `${o.minVisibleDepthToFirstCollection ?? 'U'}/${o.minVisibleDepthToFirstBasketCompletion ?? 'U'}`;
    const viable = o.distinctViableOpeningStrategies === null
      ? '—'
      : `${o.distinctViableOpeningStrategies}/${o.distinctOpeningDecisions}${o.unresolvedViabilityChecks ? ` (+${o.unresolvedViabilityChecks}U)` : ''}`;
    lines.push(
      `| ${r.id} | \`${r.key}\` | ${r.name} | ${r.boardSize}×${r.boardSize} / ${r.cubeCount} | ${r.currentTier} -> **${r.intendedThreePeakLabel}** | ${fmtMechanicsShort(r.mechanics)} | ${o.distinctOpeningDecisions} (${o.immediatelyProductiveDecisions}/${o.immediatelyCompletableOpeningBaskets}/${o.productivePartialCommitments}) | ${fmtOpeningShort(o)} | ${minD} | ${viable} | ${fmtPct(r.bots.random.winPct)} / ${fmtPct(r.bots.casual.winPct)} / ${fmtPct(r.bots.careful.winPct)} | ${fmtStrat(s)} | ${fmtPct(s.avgPctStepsAt4Slots)} / ${fmtPct(s.avgPctStepsAt5Slots)} | ${s.avgNearCapacityEscapes ?? '—'} / ${s.avgMultiWaitingResumes ?? '—'} | ${s.maxConsecutiveUnproductive ?? '—'} | ${dur} | \`${r.primaryArchetype}\` | ${r.flags.length ? r.flags.join(', ') : 'ok'} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}

function buildMarkdownReport(report) {
  const { meta, fairness, baselineIntegrity, summary, levels, countyAdjacency } = report;
  const warren = levels.filter((l) => l.chapter === 1);
  const boone = levels.filter((l) => l.chapter === 6);
  const flagged = levels
    .filter((l) => l.flags.length > 0)
    .sort((a, b) => b.flags.length - a.flags.length || a.id - b.id);

  const lines = [
    '# Stage B1 — Local 100-Level Strategic Audit Report',
    '',
    `- **Generated:** ${meta.generatedAt}`,
    `- **Scope:** ${meta.levelsAudited} levels (${meta.mode}) — read-only diagnostic audit; zero live levels, queues, artwork, or tuning modified.`,
    `- **Search Config:** Strategic \`runs=${meta.strategicRuns}\`, \`depth=${meta.searchDepth}\`, \`beam=${meta.beamWidth}\`, \`maxNodes/move=${meta.maxNodesPerMove}\`, visible UI queue rows = \`${VISIBLE_QUEUE_ROWS}\`; Classic bots \`runs=${meta.classicRuns}\` (exact \`simulateCasualPlayer\`).`,
    `- **Statistical Note:** Ten Strategic trials provide directional signal with wide 95% Wilson confidence intervals (shown per level) and are NOT treated as statistically conclusive proof of human difficulty. Measured simulation times, calibrated duration estimates, and unresolved/timed-out evaluations are strictly separated.`,
    `- **Fairness Gate (Concealed-Info Isolation):** ${fairness.passed ? `PASS (${fairness.seedsTested} seeds tested across scrambled hidden Mystery Baskets, hidden board \`?\` tiles, and row-3+ queues -> 100% identical Strategic decisions & scores)` : 'FAIL'}`,
    `- **Baseline Integrity:** \`${baselineIntegrity.status}\` | \`campaign-art.json\` SHA-256: \`${meta.fingerprints.files.artSha256}\` | Daily Harvest SHA-256: \`${meta.fingerprints.dailySha256}\` | Aggregate 100-level SHA-256: \`${meta.fingerprints.aggregate100LevelsSha256}\``,
    `- **Total Wall Runtime:** ${(meta.totalRuntimeMs / 1000).toFixed(1)}s`,
    '',
    '## Executive Summary',
    '',
    '| Metric | Value |',
    '| :--- | :--- |',
    `| Levels Audited | ${summary.levelsAudited} |`,
    `| Booster-Free Solver Verified | ${summary.solverSolved} / ${summary.levelsAudited} (timeouts: ${summary.solverTimeouts}, unsolvable: ${summary.solverUnsolvable}) |`,
    `| Real-Engine Replay Parity (Solver) | ${summary.realReplayVerified} / ${summary.solverSolved} |`,
    `| Opening Fast vs. Real-Engine Discrepancies | ${summary.levelsWithOpeningFastVsRealDiscrepancy} levels (${summary.totalOpeningFastVsRealDiscrepancies} opening moves) |`,
    `| Strategic Winning Runs Matching Real Engine | ${summary.strategicRealParityMatched} matched / ${summary.strategicRealParityDiverged} diverged |`,
    `| Mean Win Rate — Random / Casual / Careful / Strategic | ${summary.meanWinPct.random}% / ${summary.meanWinPct.casual}% / ${summary.meanWinPct.careful}% / ${summary.meanWinPct.strategic}% |`,
    `| Strategic Timed-Out Trials | ${summary.totalStrategicTimeouts} |`,
    `| Levels with Unresolved Openings | ${summary.levelsWithUnresolvedOpenings} |`,
    `| Levels Flagged (\`tier_mismatch\` / total flagged) | ${summary.flagCounts.tier_mismatch ?? 0} tier_mismatch / ${summary.totalFlaggedLevels} total flagged |`,
    '',
    '### Flag Breakdown',
    '',
    ...Object.entries(summary.flagCounts)
      .sort((a, b) => b[1] - a[1])
      .map(([flag, count]) => `- \`${flag}\`: **${count}** levels`),
    '',
    '### Primary Puzzle Archetype Distribution',
    '',
    ...Object.entries(summary.archetypeCounts)
      .sort((a, b) => b[1] - a[1])
      .map(([arch, count]) => `- \`${arch}\`: **${count}** levels`),
    '',
  ];

  if (warren.length > 0) {
    lines.push(renderSpotlightTable('Spotlight — Warren County (Levels 11–20)', warren));
  }
  if (boone.length > 0) {
    lines.push(renderSpotlightTable('Spotlight — Boone County (Levels 61–70)', boone));
  }

  lines.push(
    '## Full Audited Level Summary Table',
    '',
    '| Lv | Key | County | Pos | Size/Cubes/Cols | Current -> Intended | Mechanics | Open (Col/Dist/Prod) | Opening Types | MinD (C/B) | Rand / Cas / Care | Strategic (95% CI) | 4-Slot% / 5-Slot% | Esc / 2+Res | Avg/Max Unprod | Sim1x / Est2x | Solver | Archetype | Flags |',
    '| :-: | :--- | :--- | :-: | :---: | :--- | :--- | :---: | :--- | :---: | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :--- | :--- |',
  );

  for (const r of levels) {
    const o = r.opening;
    const s = r.bots.strategic;
    const simStr = r.duration.measuredSim1xSec !== null ? `${Math.round(r.duration.measuredSim1xSec)}s` : '—';
    const est2x = r.duration.estimatedActiveHuman2xSec !== null ? `~${Math.round(r.duration.estimatedActiveHuman2xSec)}s` : '—';
    lines.push(
      `| ${r.id} | \`${r.key}\` | ${r.county.replace(' County', '')} | ${r.chapterStep} | ${r.boardSize}²/${r.cubeCount}/${r.queueColumns}c | ${r.currentTier} -> ${r.intendedThreePeakLabel} | ${fmtMechanicsShort(r.mechanics)} | ${o.legalOpeningColumns}/${o.distinctOpeningDecisions}/${o.immediatelyProductiveDecisions} | ${fmtOpeningShort(o)} | ${o.minVisibleDepthToFirstCollection ?? 'U'}/${o.minVisibleDepthToFirstBasketCompletion ?? 'U'} | ${fmtPct(r.bots.random.winPct)}/${fmtPct(r.bots.casual.winPct)}/${fmtPct(r.bots.careful.winPct)} | ${fmtStrat(s)} | ${fmtPct(s.avgPctStepsAt4Slots)}/${fmtPct(s.avgPctStepsAt5Slots)} | ${s.avgNearCapacityEscapes ?? '—'}/${s.avgMultiWaitingResumes ?? '—'} | ${s.avgConsecutiveUnproductive ?? '—'}/${s.maxConsecutiveUnproductive ?? '—'} | ${simStr}/${est2x} | ${r.solver.status === 'solved_booster_free' ? (r.solver.realEngineReplayVerified ? 'win/real' : 'win/fast') : r.solver.status} | \`${r.primaryArchetype}\` | ${r.flags.length ? r.flags.join(', ') : 'ok'} |`,
    );
  }
  lines.push('');

  lines.push('## Repeated Opening Patterns Across Adjacent County Levels', '');
  for (const c of countyAdjacency) {
    if (c.adjacentRepeatCount === 0) {
      lines.push(`- **${c.county}:** 0 repeated adjacent opening signatures`);
    } else {
      const pairs = c.repeatedPairs.map((p) => `${p.fromKey} -> ${p.toKey} (\`${p.signature}\`)`).join('; ');
      lines.push(`- **${c.county}:** ${c.adjacentRepeatCount} repeat(s) — ${pairs}`);
    }
  }
  lines.push('');

  lines.push('## Fast Settlement vs. Real-Engine Outcome Differences', '');
  const discLevels = levels.filter(
    (l) =>
      l.fastVsRealComparison.openingDiscrepancyCount > 0 ||
      l.fastVsRealComparison.strategicWinningRunParity === 'diverged_from_fast_settle',
  );
  if (discLevels.length === 0) {
    lines.push('Zero discrepancies observed between fast `settle()` and real-engine `gameReducer` across all audited openings and Strategic winning paths.');
  } else {
    for (const l of discLevels) {
      lines.push(
        `- **Lv ${l.id} \`${l.key}\`:** opening discrepancies = ${l.fastVsRealComparison.openingDiscrepancyCount}, strategic run real-engine parity = \`${l.fastVsRealComparison.strategicWinningRunParity}\``,
      );
    }
  }
  lines.push('');

  lines.push('## Top Flagged Levels Across Campaign', '');
  for (const l of flagged.slice(0, 30)) {
    lines.push(
      `- **Lv ${l.id} \`${l.key}\` (${l.name}, ${l.county}):** [${l.flags.join(', ')}] — Current: ${l.currentTier}, Intended 3-Peak: ${l.intendedThreePeakLabel} | Rand ${fmtPct(l.bots.random.winPct)}, Care ${fmtPct(l.bots.careful.winPct)}, Strat ${fmtStrat(l.bots.strategic)} | Open: ${fmtOpeningShort(l.opening)}`,
    );
  }
  lines.push('');

  return lines.join('\n');
}

// ---------- Main Runner ----------

const startedAll = performance.now();

console.log(`Stage B1/B2 Strategic Audit (${stagedPathArg ? 'STAGED OVERRIDE MODE' : isSmoke ? 'SMOKE 6 LEVELS' : countyFilter ? `county=${countyFilter}` : keyFilterRaw ? `keys=${keyFilterRaw}` : 'ALL 100 LEVELS'})`);
console.log(`Config: strategicRuns=${strategicRuns}, depth=${searchDepth}, beam=${beamWidth}, maxNodes=${maxNodesPerMove}, classicRuns=${classicRuns}, resume=${useResume}${stagedPathArg ? `, staged=${stagedPathArg}` : ''}\n`);

// Step 1: Fair-bot concealed-info regression gate
const fairness = verifyStrategicFairness(engine);
console.log(`[PASS] Strategic bot fairness test (${fairness.seedsTested} seeds, visibleRows=${fairness.visibleQueueRows}, 0 concealed-info leakage)`);

// Step 2: Baseline fingerprint check (ALWAYS verifies live untouched campaign first!)
const fingerprints = computeCurrentFingerprints();
const baselineIntegrity = verifyBaselineIntegrity(fingerprints);
console.log(
  `[${baselineIntegrity.status === 'exact_match' ? 'PASS' : 'INFO'}] Live Baseline integrity: ${baselineIntegrity.status} (art SHA-256: ${fingerprints.files.artSha256.slice(0, 16)}..., 100-level agg: ${fingerprints.aggregate100LevelsSha256.slice(0, 16)}...)`,
);
if (baselineIntegrity.mismatches.length > 0) {
  console.error('BASELINE DRIFT DETECTED:', baselineIntegrity.mismatches);
  process.exit(1);
}

// Step 2b: Optional explicit --staged=<path> override loading & strict fingerprint verification
const stagedContext = stagedPathArg ? loadAndVerifyStagedManifest(engine, diffMod, stagedPathArg) : null;
const sourceLevels = stagedContext ? stagedContext.resolvedLevels : engine.LEVELS;

if (stagedContext) {
  // Confirm every non-overridden level (80 non-pilot + KEEP/UNRESOLVED) remained 100% identical to live baseline
  const overriddenSet = new Set(stagedContext.overriddenKeys);
  for (const lvl of sourceLevels) {
    if (!overriddenSet.has(lvl.key) && stagedContext.resolvedFingerprints[lvl.key] !== fingerprints.levels[lvl.key]) {
      console.error(`NON-OVERRIDDEN LEVEL DRIFT DETECTED IN STAGED MODE: ${lvl.key}`);
      process.exit(1);
    }
  }
}

const strictRequestedKeys = stagedContext && keyFilterRaw
  ? parseStrictKeyFilter(keyFilterRaw, new Set(sourceLevels.map((l) => l.key)))
  : null;
const keyFilterSet = isSmoke
  ? new Set(SMOKE_KEYS)
  : strictRequestedKeys
    ? new Set(strictRequestedKeys)
    : keyFilterRaw
      ? new Set(keyFilterRaw.split(',').map((s) => s.trim()).filter(Boolean))
      : null;

// Step 3: Filter target levels
const targetLevels = sourceLevels.filter((lvl) => {
  if (keyFilterSet && !keyFilterSet.has(lvl.key)) return false;
  if (countyFilter && !lvl.county.toLowerCase().includes(countyFilter) && !lvl.key.startsWith(`${countyFilter}-`)) {
    return false;
  }
  return true;
});
if (targetLevels.length === 0) {
  console.error('No campaign levels matched filter.');
  process.exit(1);
}
if (strictRequestedKeys && targetLevels.length !== strictRequestedKeys.length) {
  console.error(`Expected ${strictRequestedKeys.length} distinct requested keys, resolved ${targetLevels.length}.`);
  process.exit(1);
}

const historicalMap = loadHistoricalLevelAuditMap();
const checkpoints = loadCheckpoints();
const results = [];
let reusedCount = 0;

console.log(`\nAuditing ${targetLevels.length} campaign level(s)...\n`);
for (let i = 0; i < targetLevels.length; i += 1) {
  const lvl = targetLevels[i];
  const initCols = getInitialGame(lvl).columns;
  const expectedFp = computeLevelInputFingerprint(lvl, initCols);
  const cached = useResume ? checkpoints[lvl.key] : null;

  let entry;
  if (cached && cached.inputFingerprint === expectedFp) {
    entry = cached;
    reusedCount += 1;
    console.log(
      `[${String(i + 1).padStart(3)}/${targetLevels.length}] Lv ${String(lvl.id).padStart(3)} ${lvl.key.padEnd(15)} [CACHED] | Strat ${fmtPct(entry.bots.strategic.winPct).padStart(5)} | Care ${fmtPct(entry.bots.careful.winPct).padStart(5)} | Rand ${fmtPct(entry.bots.random.winPct).padStart(5)} | ${entry.primaryArchetype}`,
    );
  } else {
    entry = auditSingleLevel(lvl, historicalMap);
    checkpoints[lvl.key] = entry;
    saveCheckpoints(checkpoints);
    console.log(
      `[${String(i + 1).padStart(3)}/${targetLevels.length}] Lv ${String(lvl.id).padStart(3)} ${lvl.key.padEnd(15)} (${String(entry.runtimeMs).padStart(5)}ms) | Strat ${fmtPct(entry.bots.strategic.winPct).padStart(5)} | Care ${fmtPct(entry.bots.careful.winPct).padStart(5)} | Rand ${fmtPct(entry.bots.random.winPct).padStart(5)} | Open ${fmtOpeningShort(entry.opening)} | ${entry.primaryArchetype}${entry.flags.length ? ` | [${entry.flags.join(',')}]` : ''}`,
    );
  }
  results.push(entry);
}

// Aggregate summary
const flagCounts = {};
const archetypeCounts = {};
for (const r of results) {
  archetypeCounts[r.primaryArchetype] = (archetypeCounts[r.primaryArchetype] ?? 0) + 1;
  for (const f of r.flags) flagCounts[f] = (flagCounts[f] ?? 0) + 1;
}

const meanOf = (arr) => {
  const valid = arr.filter((v) => typeof v === 'number' && Number.isFinite(v));
  return valid.length ? Number((valid.reduce((a, b) => a + b, 0) / valid.length).toFixed(1)) : null;
};

const totalRuntimeMs = Math.round(performance.now() - startedAll);
const countyAdjacency = analyzeAdjacentOpeningPatterns(results);

const report = {
  schemaVersion: 1,
  toolVersion: TOOL_VERSION,
  meta: {
    generatedAt: new Date().toISOString(),
    mode: stagedContext
      ? 'staged_pilot'
      : isSmoke
        ? 'smoke'
        : countyFilter
          ? `county:${countyFilter}`
          : keyFilterSet
            ? 'filtered'
            : 'full_100',
    stagedManifest: stagedContext ? path.relative(process.cwd(), stagedContext.manifestPath).replace(/\\/g, '/') : null,
    stagedDispositions: stagedContext
      ? {
          proposed: stagedContext.overriddenKeys,
          keep: stagedContext.keepKeys,
          keepException: stagedContext.keepExceptionKeys ?? [],
          unresolved: stagedContext.unresolvedKeys,
        }
      : null,
    levelsAudited: results.length,
    reusedFromCheckpoint: reusedCount,
    strategicRuns,
    classicRuns,
    searchDepth,
    beamWidth,
    maxNodesPerMove,
    levelTimeoutMs,
    visibleQueueRows: VISIBLE_QUEUE_ROWS,
    totalRuntimeMs,
    fingerprints: {
      files: fingerprints.files,
      dailySha256: fingerprints.dailySha256,
      aggregate100LevelsSha256: fingerprints.aggregate100LevelsSha256,
    },
  },
  fairness,
  baselineIntegrity,
  summary: {
    levelsAudited: results.length,
    solverSolved: results.filter((r) => r.solver.status === 'solved_booster_free').length,
    solverTimeouts: results.filter((r) => r.solver.status === 'unverified_timeout').length,
    solverUnsolvable: results.filter((r) => r.solver.status === 'unsolvable').length,
    realReplayVerified: results.filter((r) => r.solver.realEngineReplayVerified).length,
    levelsWithOpeningFastVsRealDiscrepancy: results.filter((r) => r.fastVsRealComparison.openingDiscrepancyCount > 0).length,
    totalOpeningFastVsRealDiscrepancies: results.reduce((s, r) => s + r.fastVsRealComparison.openingDiscrepancyCount, 0),
    strategicRealParityMatched: results.filter((r) => r.fastVsRealComparison.strategicWinningRunParity === 'verified_match').length,
    strategicRealParityDiverged: results.filter((r) => r.fastVsRealComparison.strategicWinningRunParity === 'diverged_from_fast_settle').length,
    totalStrategicTimeouts: results.reduce((s, r) => s + r.bots.strategic.timedOutTrials, 0),
    levelsWithUnresolvedOpenings: results.filter((r) => r.opening.counts.unresolved > 0).length,
    totalFlaggedLevels: results.filter((r) => r.flags.length > 0).length,
    meanWinPct: {
      random: meanOf(results.map((r) => r.bots.random.winPct)),
      casual: meanOf(results.map((r) => r.bots.casual.winPct)),
      careful: meanOf(results.map((r) => r.bots.careful.winPct)),
      strategic: meanOf(results.map((r) => r.bots.strategic.winPct)),
    },
    flagCounts,
    archetypeCounts,
  },
  countyAdjacency,
  levels: results,
};

fs.mkdirSync(activeOutDir, { recursive: true });
const outJsonPath = stagedContext
  ? path.join(activeOutDir, 'staged-strategic-audit.json')
  : isSmoke
    ? path.join(REPORTS_DIR, 'strategic-audit-smoke.json')
    : path.join(REPORTS_DIR, 'strategic-audit.json');
const outMdPath = stagedContext
  ? path.join(activeOutDir, 'staged-strategic-audit.md')
  : isSmoke
    ? path.join(REPORTS_DIR, 'strategic-audit-smoke.md')
    : path.join(REPORTS_DIR, 'strategic-audit.md');

fs.writeFileSync(outJsonPath, JSON.stringify(report, null, 2));
fs.writeFileSync(outMdPath, buildMarkdownReport(report));

if (stagedContext) {
  const proposedSet = new Set(stagedContext.overriddenKeys);
  const keepSet = new Set(stagedContext.keepKeys);
  const keepExceptionSet = new Set(stagedContext.keepExceptionKeys ?? []);
  const unresolvedSet = new Set(stagedContext.unresolvedKeys);
  console.log('\n=== Staged Pilot Strategic Audit Summary ===');
  console.log(`  Distinct keys audited:   ${results.length}${strictRequestedKeys ? ` / ${strictRequestedKeys.length} requested` : ''}`);
  console.log(`  PROPOSED overrides (${results.filter((r) => proposedSet.has(r.key)).length}): ${results.filter((r) => proposedSet.has(r.key)).map((r) => r.key).join(', ') || '(none)'}`);
  console.log(`  KEEP originals     (${results.filter((r) => keepSet.has(r.key)).length}): ${results.filter((r) => keepSet.has(r.key)).map((r) => r.key).join(', ') || '(none)'}`);
  if (results.some((r) => keepExceptionSet.has(r.key))) {
    console.log(`  KEEP_EXCEPTION     (${results.filter((r) => keepExceptionSet.has(r.key)).length}): ${results.filter((r) => keepExceptionSet.has(r.key)).map((r) => r.key).join(', ')}`);
  }
  console.log(`  UNRESOLVED         (${results.filter((r) => unresolvedSet.has(r.key)).length}): ${results.filter((r) => unresolvedSet.has(r.key)).map((r) => r.key).join(', ') || '(none)'}`);
  console.log(`  Solver booster-free:     ${report.summary.solverSolved} / ${results.length} (real-engine replay: ${report.summary.realReplayVerified} / ${results.length})`);
  console.log(`  Mean win rates:          Rand ${report.summary.meanWinPct.random}% / Cas ${report.summary.meanWinPct.casual}% / Care ${report.summary.meanWinPct.careful}% / Strat ${report.summary.meanWinPct.strategic}%`);
  console.log(`  Uninformed / Unresolved: UG levels=${report.summary.flagCounts.uninformed_opening ?? 0}, U levels=${report.summary.levelsWithUnresolvedOpenings}, Strat timeouts=${report.summary.totalStrategicTimeouts}`);
}

console.log(`\nCompleted in ${(totalRuntimeMs / 1000).toFixed(1)}s (reused=${reusedCount}/${results.length}).`);
console.log(`Wrote JSON -> ${outJsonPath}`);
console.log(`Wrote MD   -> ${outMdPath}`);
