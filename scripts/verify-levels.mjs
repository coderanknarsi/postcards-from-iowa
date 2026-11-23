// Verifies every level is winnable and reports how hard it is.
// Usage: npm run levels:verify
import { buildSync } from 'esbuild';

const bundle = buildSync({ entryPoints: ['src/game.ts'], bundle: true, format: 'esm', write: false, loader: { '.json': 'json' } });
const engine = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

const RUNS = 200;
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

function replayInRealEngine(levelId, picks) {
  let state = engine.createGame(levelId);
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

console.log('Level | Tier       | Blocks | Sizes  | ? | Solver | Real engine | Careful player loses | Casual player loses | Random tapper loses');
console.log('------|------------|--------|--------|---|--------|-------------|----------------------|---------------------|--------------------');
for (const level of engine.LEVELS) {
  const started = performance.now();
  const columns = engine.buildReversePeelQueue(level);
  const buildMs = performance.now() - started;
  const blocks = columns.flat();
  const sizes = blocks.map((block) => block.count);
  const picks = engine.solveQueue(level, columns, 20000);
  const realOk = picks ? replayInRealEngine(level.id, picks) : false;
  if (!picks || !realOk) failures += 1;

  const lossRate = (carefulness) => {
    const random = engine.seededRandom(level.id * 7919);
    let losses = 0;
    for (let run = 0; run < RUNS; run += 1) {
      if (!engine.simulateCasualPlayer(level, columns, random, carefulness)) losses += 1;
    }
    return Math.round((losses / RUNS) * 100);
  };
  const pct = (value) => `${value}%`.padStart(4);
  const careful = lossRate(0.9);
  const casual = lossRate(0.6);
  const randomTapper = lossRate(0);
  const bandName = level.id <= TUTORIAL ? 'Tutorial' : level.difficulty.tier;
  const bands = BANDS[bandName] ?? BANDS.Hard;
  const outside = (value, [lo, hi]) => value < lo - SLACK || value > hi + SLACK;
  const flag = outside(careful, bands.careful) || outside(randomTapper, bands.random);
  if (flag) offBand.push(`${level.id} ${level.key} (${bandName}): careful ${careful}%, random ${randomTapper}%`);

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

if (offBand.length > 0) {
  console.warn(`\n${offBand.length} level(s) outside their difficulty band (run npm run levels:tune):`);
  offBand.forEach((line) => console.warn(`  ${line}`));
}

if (failures > 0) {
  console.error(`\n${failures} level(s) could not be proven winnable.`);
  process.exitCode = 1;
}
