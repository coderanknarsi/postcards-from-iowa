// Tunes every level's difficulty knobs so its tier is honest for two kinds of players:
//   - a careful player (taps a reachable color 90% of the time), and
//   - a random tapper (taps any available box without thinking).
// A level must be winnable (solver + real-engine replay), not too punishing for careful players, and
// impossible to breeze through by random tapping (except the first TUTORIAL levels).
// Writes src/campaign-tuning.json without altering legacy campaign or Showdown boards.
//
// Usage: npm run levels:tune                          (all levels)
//        npm run levels:tune -- polk                  (only keys starting with "polk")
//        npm run levels:tune -- polk-3,story-1 --deep (repair: wider search, keeps the old result unless better)
import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';

const SRC_TUNING = 'src/campaign-tuning.json';
const OUT = process.argv.find((arg) => arg.startsWith('--out='))?.slice(6) || SRC_TUNING;
const RUNS = 30;
const TUTORIAL = 2;

// Loss-rate bands [min, max] in percent, per design tier. Keep in sync with scripts/verify-levels.mjs.
const BANDS = {
  Tutorial: { careful: [0, 5], random: [0, 45] },
  Easy: { careful: [0, 15], random: [35, 100] },
  Normal: { careful: [16, 52], random: [70, 100] },
  Hard: { careful: [53, 76], random: [90, 100] },
  'Super Hard': { careful: [77, 95], random: [96, 100] },
};

// Knob ranges per tier. Full-canvas 20x20..32x32 boards scale crate sizes with board tile count
// so 28x28 (784 tiles) and 32x32 (1,024 tiles) stay brisk (~26-40 crates) rather than tedious.
const GRID = {
  Tutorial: { layerSpan: [1], scramble: [0, 1], scrambleRate: [0, 0.2], traps: [0, 1], minBlock: [14, 18], maxBlock: [40, 48] },
  Easy: { layerSpan: [1, 2, 3], scramble: [1, 3, 5], scrambleRate: [0.25, 0.5, 0.75], traps: [1, 4, 8, 12], minBlock: [7, 11, 16], maxBlock: [24, 36, 46] },
  Normal: { layerSpan: [1, 2, 3, 4], scramble: [3, 5, 7], scrambleRate: [0.4, 0.65, 0.85], traps: [3, 8, 14, 24], minBlock: [6, 9, 13], maxBlock: [24, 36, 52] },
  Hard: { layerSpan: [1, 2, 3, 4, 6], scramble: [3, 5, 7, 9], scrambleRate: [0.45, 0.68, 0.88], traps: [4, 10, 18, 28], minBlock: [6, 9, 12], maxBlock: [26, 38, 54] },
  'Super Hard': { layerSpan: [2, 3, 4, 6], scramble: [5, 8, 10, 12], scrambleRate: [0.6, 0.8, 0.95], traps: [10, 18, 28, 38], minBlock: [6, 8, 11], maxBlock: [24, 34, 50] },
};

function gridForSize(designTier, size) {
  const base = GRID[designTier];
  if (designTier === 'Tutorial' || size <= 24) return base;
  // Scale crate blocks gently on 30x30..36x36 showcases (~14-58 tiles per crate) so large boards
  // keep ~35-55 juicy crates and genuine Hard/Super Hard slot tension instead of 15 giant blocks.
  const mult = size >= 34 ? 1.35 : size >= 30 ? 1.25 : 1.15;
  const trapMult = size >= 34 ? 1.45 : size >= 30 ? 1.25 : 1.15;
  return {
    ...base,
    traps: [...new Set(base.traps.map((v) => Math.max(1, Math.round(v * trapMult))))],
    minBlock: [...new Set(base.minBlock.map((v) => Math.max(6, Math.round(v * mult))))],
    maxBlock: [...new Set(base.maxBlock.map((v) => Math.round(v * mult)))],
  };
}
const deep = process.argv.includes('--deep');
const MAX_CONFIGS = deep ? 128 : 64;
const SEEDS_PER_CONFIG = deep ? 3 : 2;
const LEVEL_BUDGET_MS = deep ? 45000 : 25000;

const filters = (process.argv.slice(2).find((arg) => !arg.startsWith('--')) ?? '').split(',').filter(Boolean);
const wanted = (key) => filters.length === 0 || filters.some((prefix) => key === prefix || key.startsWith(`${prefix}-`));

async function loadEngine() {
  const cleanTuningPlugin = {
    name: 'clean-level-tuning',
    setup(b) {
      b.onLoad({ filter: /campaign-tuning\.json$/ }, () => ({ contents: '{}', loader: 'json' }));
    },
  };
  const bundle = await build({
    entryPoints: ['src/game.ts'],
    bundle: true,
    format: 'esm',
    write: false,
    loader: { '.json': 'json' },
    plugins: [cleanTuningPlugin],
  });
  return import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
}

function combos(grid) {
  let list = [{}];
  for (const [knob, values] of Object.entries(grid)) {
    list = list.flatMap((partial) => values.map((value) => ({ ...partial, [knob]: value })));
  }
  // Mild -> strong, so the first config that fits is the gentlest one that does.
  const strength = (c) => c.traps * 2 + c.scramble * c.scrambleRate * 6 + (c.layerSpan - 1) * 4 + c.minBlock * 0.6 + (c.maxBlock || 16) * 0.1;
  list.sort((a, b) => strength(a) - strength(b));
  if (list.length <= MAX_CONFIGS) return list;
  const step = list.length / MAX_CONFIGS;
  return Array.from({ length: MAX_CONFIGS }, (_, i) => list[Math.floor(i * step)]);
}

const bandDistance = (value, [lo, hi]) => (value < lo ? lo - value : value > hi ? value - hi : 0);
// The search aims a little inside each band (clamped to band width) so simulation noise doesn't push the final level out of it.
const MARGIN = 5;
const inner = ([lo, hi]) => {
  const m = Math.min(MARGIN, Math.floor((hi - lo) / 3));
  return [lo > 0 ? lo + m : lo, hi < 100 ? hi - m : hi];
};
const FINAL_RUNS = 200;
const SLACK = 8;

// Tune from a clean slate in-memory so old choices don't leak in and the live file stays intact until completion.
const previous = JSON.parse(await readFile(SRC_TUNING, 'utf8'));
const engine = await loadEngine();
const result = filters.length ? { ...previous } : {};
const levels = engine.LEVELS.filter((level) => wanted(level.key));
if (!levels.length) throw new Error('No matching campaign levels');

const lossRate = (level, columns, carefulness, salt) => {
  const random = engine.seededRandom(level.id * 7919 + salt);
  let losses = 0;
  for (let run = 0; run < RUNS; run += 1) if (!engine.simulateCasualPlayer(level, columns, random, carefulness)) losses += 1;
  return Math.round((losses * 100) / RUNS);
};

const classify = (careful) =>
  careful <= 15 ? 'Easy' : careful <= 52 ? 'Normal' : careful <= 76 ? 'Hard' : 'Super Hard';

let fakeId = 100000;
const started = Date.now();
const saveProgress = async () => {
  const sorted = Object.fromEntries(Object.entries(result).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true })));
  await writeFile(OUT, `${JSON.stringify(sorted, null, 2)}\n`);
};
for (const base of levels) {
  const levelStart = Date.now();
  const designTier = base.id <= TUTORIAL ? 'Tutorial' : base.difficulty.tier;
  const bands = BANDS[designTier];
  let best = null;
  let fallback = null;
  const cfgList = combos(gridForSize(designTier, base.board.length));
  const tried = new Set();
  const evaluateIdx = (idx) => {
    if (idx < 0 || idx >= cfgList.length || tried.has(idx)) return null;
    tried.add(idx);
    const config = cfgList[idx];
    let bestDir = 0; // +1 = too easy (need stronger), -1 = too hard (need milder)
    let anySolved = false;
    for (let attempt = 0; attempt < SEEDS_PER_CONFIG; attempt += 1) {
      if (best && Date.now() - levelStart > LEVEL_BUDGET_MS) break;
      const seed = (base.difficulty.seed + attempt * 7777 + fakeId * 13 + (deep ? 50021 : 0)) % 100000;
      fakeId += 1;
      const knobs = { ...config, maxBlock: config.maxBlock || base.difficulty.maxBlock };
      const level = { ...base, difficulty: { ...base.difficulty, ...knobs, seed } };
      let columns;
      try {
        columns = engine.buildReversePeelQueue(level);
      } catch {
        continue;
      }
      const plan = engine.solveQueue(level, columns, 3500);
      if (!plan) continue;
      anySolved = true;
      const random = lossRate(level, columns, 0, 31);
      if (random + 25 < bands.random[0]) {
        if (!fallback || random > fallback.random) fallback = { level, columns, knobs, variant: 0, seed, random };
        bestDir = 1;
        continue;
      }
      const careful = lossRate(level, columns, 0.9, 17);
      const penalty = bandDistance(careful, inner(bands.careful)) + bandDistance(random, inner(bands.random)) * 1.5;
      const actualPenalty = bandDistance(careful, bands.careful) + bandDistance(random, bands.random) * 1.5;
      bestDir =
        careful > bands.careful[1]
          ? -1
          : careful < bands.careful[0] || random < bands.random[0]
            ? 1
            : 0;
      if (penalty < (best?.penalty ?? Infinity)) {
        if (engine.replaySettledPicks(level, columns, plan)) {
          best = { config: { ...knobs, variant: 0 }, seed, random, careful, penalty, actualPenalty };
        } else {
          const alt = engine.findVerifiedCampaignQueue(level, 3);
          if (alt) {
            const altRandom = lossRate(level, alt.columns, 0, 31);
            const altCareful = lossRate(level, alt.columns, 0.9, 17);
            const altPenalty =
              bandDistance(altCareful, inner(bands.careful)) + bandDistance(altRandom, inner(bands.random)) * 1.5;
            const altActual = bandDistance(altCareful, bands.careful) + bandDistance(altRandom, bands.random) * 1.5;
            if (altPenalty < (best?.penalty ?? Infinity)) {
              best = { config: { ...knobs, variant: alt.variant }, seed, random: altRandom, careful: altCareful, penalty: altPenalty, actualPenalty: altActual };
            }
          }
        }
      }
      if (best && (best.penalty === 0 || (!deep && best.actualPenalty === 0))) break;
    }
    return { anySolved, dir: anySolved ? bestDir : -1 };
  };

  // Phase 1: Binary bracket across strength-sorted configs (hits bullseye in ~4-7 steps even on 32x32 Super Hard!).
  let lo = 0;
  let hi = cfgList.length - 1;
  while (lo <= hi) {
    if (best && (best.penalty === 0 || (!deep && best.actualPenalty === 0))) break;
    if (best && Date.now() - levelStart > LEVEL_BUDGET_MS) break;
    if (!best && Date.now() - levelStart > LEVEL_BUDGET_MS * 2) break;
    const mid = Math.floor((lo + hi) / 2);
    const probe = evaluateIdx(mid);
    if (!probe || probe.dir === 0) break;
    if (probe.dir > 0) lo = mid + 1;
    else hi = mid - 1;
  }

  // Phase 2: Local neighborhood + extreme probes if not yet cleanly in-band.
  if (!best || (deep ? best.penalty > 0 : best.actualPenalty > 0)) {
    const center = Math.max(0, Math.min(cfgList.length - 1, lo));
    const extras = [
      center - 2, center - 1, center, center + 1, center + 2, center - 4, center + 4,
      cfgList.length - 1, cfgList.length - 2, cfgList.length - 4,
      0, 2, 4,
      Math.floor(cfgList.length * 0.25), Math.floor(cfgList.length * 0.75), Math.floor(cfgList.length * 0.9),
    ];
    for (const idx of extras) {
      if (best && (best.penalty === 0 || (!deep && best.actualPenalty === 0))) break;
      if (best && Date.now() - levelStart > LEVEL_BUDGET_MS) break;
      if (!best && Date.now() - levelStart > LEVEL_BUDGET_MS * 2) break;
      evaluateIdx(idx);
    }
  }
  // Every config was far too easy: keep the hardest one we saw, verified in the real engine.
  if (!best && fallback) {
    const verified = engine.findVerifiedCampaignQueue(fallback.level, 12);
    if (verified) {
      const careful = lossRate(fallback.level, verified.columns, 0.9, 17);
      const random = lossRate(fallback.level, verified.columns, 0, 31);
      const penalty = bandDistance(careful, inner(bands.careful)) + bandDistance(random, inner(bands.random)) * 1.5;
      best = { config: { ...fallback.knobs, variant: verified.variant }, seed: fallback.seed, random, careful, penalty };
    }
  }
  if (!best) {
    console.error(`${base.key}: no winnable configuration found for ${designTier}`);
    process.exitCode = 1;
    continue;
  }
  // Final measurement exactly as levels:verify does it (same seed, 200 games), so the label matches the report.
  const finalMeasure = (config, seed) => {
    const { variant, ...knobs } = config;
    const finalLevel = {
      ...base,
      campaignLayout: { ...base.campaignLayout, queueVariant: variant },
      difficulty: { ...base.difficulty, ...knobs, seed: seed ?? base.difficulty.seed },
    };
    const finalColumns = engine.buildReversePeelQueue(finalLevel);
    const measure = (carefulness) => {
      const random = engine.seededRandom(base.id * 7919);
      let losses = 0;
      for (let run = 0; run < FINAL_RUNS; run += 1) if (!engine.simulateCasualPlayer(finalLevel, finalColumns, random, carefulness)) losses += 1;
      return Math.round((losses * 100) / FINAL_RUNS);
    };
    const careful = measure(0.9);
    const random = measure(0);
    return { careful, random, penalty: bandDistance(careful, bands.careful) + bandDistance(random, bands.random) * 1.5 };
  };
  const final = finalMeasure(best.config, best.seed);
  best.careful = final.careful;
  best.random = final.random;
  const targetTier = designTier === 'Tutorial' ? 'Easy' : designTier;
  const inTargetBand =
    best.careful >= bands.careful[0] - SLACK &&
    best.careful <= bands.careful[1] + SLACK &&
    best.random >= bands.random[0] - SLACK;
  // Preserve the chapter's 1->10 progression tier when within verification slack; never promote non-finale steps to Super Hard.
  const measuredTier = classify(best.careful);
  const tier =
    designTier === 'Tutorial'
      ? 'Easy'
      : inTargetBand
        ? targetTier
        : designTier !== 'Super Hard' && measuredTier === 'Super Hard'
          ? 'Hard'
          : measuredTier;
  if (deep && previous[base.key]) {
    const { seed: oldSeed, tier: _oldTier, ...oldConfig } = previous[base.key];
    const old = finalMeasure(oldConfig, oldSeed);
    if (old.penalty <= final.penalty) {
      console.log(`${base.key.padEnd(14)} kept the previous tuning: careful ${old.careful}%, random ${old.random}% (new try: ${final.careful}% / ${final.random}%)`);
      result[base.key] = previous[base.key];
      continue;
    }
  }
  result[base.key] = { seed: best.seed, tier, ...best.config };
  await saveProgress();
  const mark = best.penalty === 0 ? '' : `  (closest fit: ${designTier} bands missed by ${best.penalty.toFixed(0)})`;
  const relabel = designTier !== 'Tutorial' && tier !== designTier ? `  [labelled ${tier}]` : '';
  console.log(
    `${base.key.padEnd(14)} ${String(base.board.length).padStart(2)}x ${designTier.padEnd(10)} careful ${String(best.careful).padStart(3)}%  random ${String(best.random).padStart(3)}%${relabel}${mark}`,
  );
}

if (!process.exitCode) {
  await saveProgress();
  console.log(`\nWrote ${Object.keys(result).length} tuned levels to ${OUT} in ${Math.round((Date.now() - started) / 1000)}s`);
}
