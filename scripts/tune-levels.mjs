// Tunes every level's difficulty knobs so its tier is honest for two kinds of players:
//   - a careful player (taps a reachable color 90% of the time), and
//   - a random tapper (taps any available box without thinking).
// A level must be winnable (solver + real-engine replay), not too punishing for careful players, and
// impossible to breeze through by random tapping (except the first TUTORIAL levels).
// Writes src/level-tuning.json.
//
// Usage: npm run levels:tune                          (all levels)
//        npm run levels:tune -- polk                  (only keys starting with "polk")
//        npm run levels:tune -- polk-3,story-1 --deep (repair: wider search, keeps the old result unless better)
import { buildSync } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';

const OUT = 'src/level-tuning.json';
const RUNS = 60;
const TUTORIAL = 3;

// Loss-rate bands [min, max] in percent, per design tier. Keep in sync with scripts/verify-levels.mjs.
const BANDS = {
  Tutorial: { careful: [0, 5], random: [0, 35] },
  Easy: { careful: [0, 15], random: [35, 100] },
  Normal: { careful: [16, 55], random: [70, 100] },
  Hard: { careful: [56, 90], random: [90, 100] },
};

// Knob ranges per tier. `maxBlock: 0` keeps the board's default box size cap; columns is the tray width.
const GRID = {
  Tutorial: { layerSpan: [1], scramble: [0, 1], scrambleRate: [0, 0.2], traps: [0, 1], minBlock: [4, 6], maxBlock: [0], columns: [3] },
  Easy: { layerSpan: [1, 2, 3], scramble: [3, 6], scrambleRate: [0.4, 0.7], traps: [2, 5, 8], minBlock: [4, 8], maxBlock: [0, 24, 40], columns: [3, 4, 5] },
  Normal: { layerSpan: [2, 3], scramble: [4, 6, 8], scrambleRate: [0.5, 0.7, 0.85], traps: [4, 8, 12], minBlock: [5, 9], maxBlock: [0, 24, 40], columns: [3, 4, 5] },
  Hard: { layerSpan: [2, 3, 4], scramble: [6, 8], scrambleRate: [0.6, 0.85], traps: [8, 14, 20], minBlock: [6, 10], maxBlock: [0, 40], columns: [4, 5] },
};
const deep = process.argv.includes('--deep');
const MAX_CONFIGS = deep ? 96 : 48;
const SEEDS_PER_CONFIG = deep ? 4 : 2;

const filters = (process.argv.slice(2).find((arg) => !arg.startsWith('--')) ?? '').split(',').filter(Boolean);
const wanted = (key) => filters.length === 0 || filters.some((prefix) => key === prefix || key.startsWith(`${prefix}-`));

function loadEngine() {
  const bundle = buildSync({ entryPoints: ['src/game.ts'], bundle: true, format: 'esm', write: false, loader: { '.json': 'json' } });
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
// The search aims a little inside each band so simulation noise doesn't push the final level out of it.
const MARGIN = 6;
const inner = ([lo, hi]) => [lo > 0 ? lo + MARGIN : lo, hi < 100 ? hi - MARGIN : hi];
const FINAL_RUNS = 200;

// Tune from a clean slate so old choices don't leak in.
const previous = JSON.parse(await readFile(OUT, 'utf8').catch(() => '{}'));
await writeFile(OUT, '{}\n');
const engine = await loadEngine();
const result = filters.length ? { ...previous } : {};

function replayInRealEngine(level, picks) {
  let state = engine.createGame(level);
  const settle = () => {
    for (let guard = 0; guard < 5000; guard += 1) {
      const busy = state.collectors.length > 0 || state.slots.some((slot) => slot.status === 'SPAWNING');
      if (!busy) return;
      state = engine.gameReducer(state, { type: 'TICK' });
      state = engine.gameReducer(state, { type: 'ADVANCE', deltaSeconds: 0.14 });
    }
  };
  for (const column of picks) {
    state = engine.gameReducer(state, { type: 'SELECT', column });
    state = engine.gameReducer(state, { type: 'TICK' });
    settle();
    if (engine.isJam(state)) return false;
  }
  settle();
  return engine.isComplete(state);
}

const lossRate = (level, columns, carefulness, salt) => {
  const random = engine.seededRandom(level.id * 7919 + salt);
  let losses = 0;
  for (let run = 0; run < RUNS; run += 1) if (!engine.simulateCasualPlayer(level, columns, random, carefulness)) losses += 1;
  return Math.round((losses * 100) / RUNS);
};

const classify = (careful) => (careful <= 15 ? 'Easy' : careful < 56 ? 'Normal' : 'Hard');

let fakeId = 100000;
const started = Date.now();
for (const base of engine.LEVELS) {
  if (!wanted(base.key)) continue;
  const designTier = base.id <= TUTORIAL ? 'Tutorial' : base.difficulty.tier;
  const bands = BANDS[designTier];
  const isCutout = base.board.some((row) => row.includes(0));
  let best = null;
  let fallback = null;
  // Pass 1: the picture as drawn. Pass 2 (only if that can't reach the band): fill the silhouette's background.
  const passes = isCutout && designTier !== 'Tutorial' ? [false, true] : [false];
  for (const fill of passes) {
  if (best?.penalty === 0) break;
  const source = fill ? engine.withBackground(base) : base;
  for (const config of combos(GRID[designTier])) {
    for (let attempt = 0; attempt < SEEDS_PER_CONFIG; attempt += 1) {
      const seed = (base.difficulty.seed + attempt * 7777 + fakeId * 13 + (deep ? 50021 : 0)) % 100000;
      const trial = fakeId++;
      const knobs = { ...config, maxBlock: config.maxBlock || base.difficulty.maxBlock, ...(fill ? { fill: true } : {}) };
      const level = { ...source, key: `${base.key}-try-${trial}`, difficulty: { ...base.difficulty, ...knobs, seed } };
      const columns = engine.buildReversePeelQueue(level);
      const picks = engine.solveQueue(level, columns, 20000);
      if (!picks) continue;
      const random = lossRate(level, columns, 0, 31);
      // Cheap reject: far too easy for random tappers means careful players will also cruise.
      if (random + 25 < bands.random[0]) {
        if (!fallback || random > fallback.random) fallback = { level, picks, knobs, seed, random };
        continue;
      }
      const careful = lossRate(level, columns, 0.9, 17);
      const penalty = bandDistance(careful, inner(bands.careful)) + bandDistance(random, inner(bands.random)) * 1.5;
      if (penalty < (best?.penalty ?? Infinity) && replayInRealEngine(level, picks)) {
        best = { config: knobs, seed, random, careful, penalty };
      }
      if (best?.penalty === 0) break;
    }
    if (best?.penalty === 0) break;
  }
  }
  // Every config was far too easy: keep the hardest one we saw, measured properly.
  if (!best && fallback && replayInRealEngine(fallback.level, fallback.picks)) {
    const careful = lossRate(fallback.level, engine.buildReversePeelQueue(fallback.level), 0.9, 17);
    const penalty = bandDistance(careful, inner(bands.careful)) + bandDistance(fallback.random, inner(bands.random)) * 1.5;
    best = { config: fallback.knobs, seed: fallback.seed, random: fallback.random, careful, penalty };
  }
  if (!best) {
    console.error(`${base.key}: no winnable configuration near the ${designTier} bands (best random loss ${best?.random ?? '-'}%)`);
    process.exitCode = 1;
    continue;
  }
  // Final measurement exactly as levels:verify does it (same seed, 200 games), so the label matches the report.
  const finalMeasure = (config, seed) => {
    const finalLevel = { ...(config.fill ? engine.withBackground(base) : base), key: `${base.key}-final-${fakeId++}`, difficulty: { ...base.difficulty, ...config, seed } };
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
  const tier = designTier === 'Tutorial' ? 'Easy' : classify(best.careful);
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
  const mark = (best.config.fill ? '  [background filled]' : '') + (best.penalty === 0 ? '' : `  (closest fit: ${designTier} bands missed by ${best.penalty.toFixed(0)})`);
  const relabel = designTier !== 'Tutorial' && tier !== designTier ? `  [labelled ${tier}]` : '';
  console.log(
    `${base.key.padEnd(14)} ${String(base.board.length).padStart(2)}x ${designTier.padEnd(8)} careful ${String(best.careful).padStart(3)}%  random ${String(best.random).padStart(3)}%${relabel}${mark}`,
  );
}

const sorted = Object.fromEntries(Object.entries(result).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true })));
await writeFile(OUT, `${JSON.stringify(sorted, null, 2)}\n`);
console.log(`\nWrote ${Object.keys(sorted).length} tuned levels to ${OUT} in ${Math.round((Date.now() - started) / 1000)}s`);
