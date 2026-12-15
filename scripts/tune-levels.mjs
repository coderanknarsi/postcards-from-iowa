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
const RUNS = 60;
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
  Normal: { layerSpan: [1, 2, 3], scramble: [3, 5, 7], scrambleRate: [0.4, 0.65, 0.85], traps: [3, 8, 14, 20], minBlock: [6, 9, 13], maxBlock: [20, 30, 42] },
  Hard: { layerSpan: [1, 2, 3, 4], scramble: [3, 5, 7, 9], scrambleRate: [0.45, 0.68, 0.88], traps: [4, 10, 16, 22], minBlock: [6, 9, 12], maxBlock: [24, 34, 44] },
  'Super Hard': { layerSpan: [2, 3, 4], scramble: [5, 8, 10, 12], scrambleRate: [0.6, 0.8, 0.95], traps: [10, 18, 26, 34], minBlock: [6, 8, 11], maxBlock: [22, 30, 40] },
};

function gridForSize(designTier, size) {
  const base = GRID[designTier];
  if (designTier === 'Tutorial' || size <= 24) return base;
  const mult = size >= 36 ? 2.1 : size >= 30 ? 1.55 : 1.25;
  const trapMult = size >= 36 ? 1.5 : size >= 30 ? 1.3 : 1.15;
  return {
    ...base,
    traps: [...new Set(base.traps.map((v) => Math.max(1, Math.round(v * trapMult))))],
    minBlock: [...new Set(base.minBlock.map((v) => Math.max(6, Math.round(v * mult))))],
    maxBlock: [...new Set(base.maxBlock.map((v) => Math.round(v * mult)))],
  };
}
const deep = process.argv.includes('--deep');
const MAX_CONFIGS = deep ? 96 : 48;
const SEEDS_PER_CONFIG = deep ? 4 : 2;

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
for (const base of levels) {
  const designTier = base.id <= TUTORIAL ? 'Tutorial' : base.difficulty.tier;
  const bands = BANDS[designTier];
  let best = null;
  let fallback = null;
  for (const config of combos(gridForSize(designTier, base.board.length))) {
    for (let attempt = 0; attempt < SEEDS_PER_CONFIG; attempt += 1) {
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
      const plan = engine.solveQueue(level, columns, 6000);
      if (!plan) continue;
      const random = lossRate(level, columns, 0, 31);
      // Cheap reject: far too easy for random tappers means careful players will also cruise.
      if (random + 25 < bands.random[0]) {
        if (!fallback || random > fallback.random) fallback = { level, columns, knobs, variant: 0, seed, random };
        continue;
      }
      const careful = lossRate(level, columns, 0.9, 17);
      const penalty = bandDistance(careful, inner(bands.careful)) + bandDistance(random, inner(bands.random)) * 1.5;
      if (penalty < (best?.penalty ?? Infinity)) {
        // Only pay for full real-engine replay verification when a candidate actually improves best!
        if (engine.replaySettledPicks(level, columns, plan)) {
          best = { config: { ...knobs, variant: 0 }, seed, random, careful, penalty };
        } else {
          const alt = engine.findVerifiedCampaignQueue(level, 6);
          if (alt) {
            const altRandom = lossRate(level, alt.columns, 0, 31);
            const altCareful = lossRate(level, alt.columns, 0.9, 17);
            const altPenalty =
              bandDistance(altCareful, inner(bands.careful)) + bandDistance(altRandom, inner(bands.random)) * 1.5;
            if (altPenalty < (best?.penalty ?? Infinity)) {
              best = { config: { ...knobs, variant: alt.variant }, seed, random: altRandom, careful: altCareful, penalty: altPenalty };
            }
          }
        }
      }
      if (best?.penalty === 0) break;
    }
    if (best?.penalty === 0) break;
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
  const mark = best.penalty === 0 ? '' : `  (closest fit: ${designTier} bands missed by ${best.penalty.toFixed(0)})`;
  const relabel = designTier !== 'Tutorial' && tier !== designTier ? `  [labelled ${tier}]` : '';
  console.log(
    `${base.key.padEnd(14)} ${String(base.board.length).padStart(2)}x ${designTier.padEnd(10)} careful ${String(best.careful).padStart(3)}%  random ${String(best.random).padStart(3)}%${relabel}${mark}`,
  );
}

if (!process.exitCode) {
  const sorted = Object.fromEntries(Object.entries(result).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true })));
  await writeFile(OUT, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(`\nWrote ${Object.keys(sorted).length} tuned levels to ${OUT} in ${Math.round((Date.now() - started) / 1000)}s`);
}
