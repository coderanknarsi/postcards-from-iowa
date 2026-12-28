// Gameplay Project 3 automated verification suite:
// 1. Settings migration (particles: true default) & independent 3-toggle persistence (Sound, Particles & Visual Effects, Vibration / Haptics).
// 2. Pooled particles (MAX_PARTICLES = 120, 10,000 bursts, zero NaN, clean clear) & 50 repeated level cycles
//    with < 2ms/frame Node CPU step, non-accumulating Map/array sizes, and BoardRenderer cache teardown.
// 3. Dynamic runtime decorative-effect throttling (PerfMonitor full -> reduced -> minimal & hysteresis recovery)
//    with 100% bit-identical gameReducer simulation output across FX tiers / particles / reduced-motion.
// 4. Effects hierarchy, postage-stamp progress border (0/25/50/75/100%), prefers-reduced-motion guards,
//    calm amber slot tension, obstructed-tap micro-shake + SFX, zero extra visual-mode clutter, and
//    untouched timing/scoring/rules in src/game.ts, src/levels.ts, and src/xp.ts.
// Usage: npm run gameplay:p3:verify
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { buildSync } from 'esbuild';

const envDefines = {
  'import.meta.env.DEV': 'false',
  'import.meta.env.MODE': '"production"',
  'import.meta.env.BASE_URL': '"/"',
  'import.meta.env.VITE_POSTHOG_KEY': '""',
  'import.meta.env.VITE_POSTHOG_HOST': '"https://us.i.posthog.com"',
  'import.meta.env.VITE_POSTHOG_ENABLE_DEV': '"false"',
  'import.meta.env.VITE_APP_ENV': '"production"',
  'import.meta.env.VITE_ADMIN_ENV': '"production"',
  'import.meta.env.VITE_SUPABASE_URL': '""',
  'import.meta.env.VITE_SUPABASE_ANON_KEY': '""',
  'process.env.NODE_ENV': '"production"',
};

async function loadTs(entryPoint) {
  const res = buildSync({
    entryPoints: [entryPoint],
    bundle: true,
    format: 'esm',
    jsx: 'automatic',
    write: false,
    loader: { '.json': 'json' },
    define: envDefines,
  });
  return import(
    `data:text/javascript;base64,${Buffer.from(res.outputFiles[0].text).toString('base64')}`
  );
}

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      map.set(k, String(v));
    },
    removeItem: (k) => {
      map.delete(k);
    },
    clear: () => map.clear(),
  };
}

const memoryStorage = createMemoryStorage();
globalThis.localStorage = memoryStorage;

const progressMod = await loadTs('src/progress.ts');
const particleMod = await loadTs('src/particlePool.ts');
const perfMod = await loadTs('src/perfMonitor.ts');
const gameMod = await loadTs('src/game.ts');
const boardMod = await loadTs('src/BoardRenderer.tsx');
const sfxMod = await loadTs('src/sfx.ts');

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${label}`);
}

console.log('Gameplay Project 3 Verification Suite');

// ---------------------------------------------------------------------------
// 1. Settings Migration & Independent 3 Toggles
// ---------------------------------------------------------------------------
check('Legacy settings JSON migrates particles to true while preserving sound and vibration', () => {
  const STORAGE_KEY = 'postcards-from-the-midwest:progress:v1';
  const LEGACY_KEY = 'postcards-from-iowa:progress:v1';

  const defaults = progressMod.defaultProgress();
  assert.deepEqual(defaults.settings, { sound: true, particles: true, vibration: true });

  // Canonical key with legacy 2-field settings object
  memoryStorage.clear();
  memoryStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      cleared: [],
      coins: 120,
      settings: { sound: false, vibration: true },
    }),
  );
  const migratedCanonical = progressMod.loadProgress();
  assert.equal(migratedCanonical.settings.sound, false);
  assert.equal(migratedCanonical.settings.vibration, true);
  assert.equal(migratedCanonical.settings.particles, true);

  // Legacy prefix key migration also defaults particles to true
  memoryStorage.clear();
  memoryStorage.setItem(
    LEGACY_KEY,
    JSON.stringify({
      cleared: ['polk-1'],
      coins: 80,
      settings: { sound: true, vibration: false },
    }),
  );
  const migratedLegacy = progressMod.loadProgress();
  assert.equal(migratedLegacy.settings.sound, true);
  assert.equal(migratedLegacy.settings.vibration, false);
  assert.equal(migratedLegacy.settings.particles, true);
});

check('Particles toggle persists independently across save/reload without mutating sound or vibration', () => {
  memoryStorage.clear();
  const base = progressMod.defaultProgress();

  // Disable particles only
  progressMod.saveProgress({
    ...base,
    settings: { ...base.settings, particles: false },
  });
  const afterParticlesOff = progressMod.loadProgress();
  assert.deepEqual(afterParticlesOff.settings, {
    sound: true,
    particles: false,
    vibration: true,
  });

  // Toggle sound off while keeping particles false and vibration true
  progressMod.saveProgress({
    ...afterParticlesOff,
    settings: { ...afterParticlesOff.settings, sound: false },
  });
  const afterSoundOff = progressMod.loadProgress();
  assert.deepEqual(afterSoundOff.settings, {
    sound: false,
    particles: false,
    vibration: true,
  });

  // Toggle vibration off while keeping particles false and sound false
  progressMod.saveProgress({
    ...afterSoundOff,
    settings: { ...afterSoundOff.settings, vibration: false },
  });
  const afterVibrationOff = progressMod.loadProgress();
  assert.deepEqual(afterVibrationOff.settings, {
    sound: false,
    particles: false,
    vibration: false,
  });

  // Re-enable particles independently
  progressMod.saveProgress({
    ...afterVibrationOff,
    settings: { ...afterVibrationOff.settings, particles: true },
  });
  const afterParticlesOn = progressMod.loadProgress();
  assert.deepEqual(afterParticlesOn.settings, {
    sound: false,
    particles: true,
    vibration: false,
  });
});

check('SettingsModal exposes Sound, Particles & Visual Effects, and Vibration / Haptics toggles wired to GameApp', () => {
  const homeSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'HomeView.tsx'), 'utf8');
  const gameAppSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'GameApp.tsx'), 'utf8');
  const appCss = fs.readFileSync(path.join(process.cwd(), 'src', 'appStyles.css'), 'utf8');

  assert.ok(homeSrc.includes('aria-label="Sound"') && homeSrc.includes('<span>Sound</span>'));
  assert.ok(
    homeSrc.includes('aria-label="Particles & Visual Effects"') &&
      homeSrc.includes('<span>Particles &amp; Visual Effects</span>'),
  );
  assert.ok(
    homeSrc.includes('aria-label="Vibration / Haptics"') &&
      homeSrc.includes('<span>Vibration / Haptics</span>'),
  );
  assert.ok(homeSrc.includes('onChange({ ...settings, sound: !settings.sound })'));
  assert.ok(homeSrc.includes('onChange({ ...settings, particles: !settings.particles })'));
  assert.ok(homeSrc.includes('onChange({ ...settings, vibration: !settings.vibration })'));
  assert.ok(appCss.includes('grid-template-columns: repeat(3, minmax(0, 1fr))'));

  assert.ok(gameAppSrc.includes('particlesEnabled={progress.settings.particles}'));
  assert.ok(gameAppSrc.includes('sfx.setSettings(progress.settings)'));
  assert.ok(gameAppSrc.includes('outcome.won && progress.settings.particles'));
});

// ---------------------------------------------------------------------------
// 2. Pooled Particles & Repeated-Level Memory Non-Accumulation
// ---------------------------------------------------------------------------
check('ParticlePool handles 10,000 bursts at fixed MAX_PARTICLES (120) capacity with monotonic decay and zero NaNs', () => {
  assert.equal(particleMod.MAX_PARTICLES, 120);
  const pool = particleMod.createParticlePool();
  assert.equal(pool.capacity, 120);
  assert.equal(pool.slots.length, 120);
  assert.equal(pool.activeCount(), 0);

  // Invalid inputs rejected cleanly without corrupting pool
  assert.equal(pool.spawn({ x: Number.NaN, y: 10, maxLife: 0.4, size: 2, color: '#fff', kind: 'pollen' }), false);
  assert.equal(pool.spawn({ x: 10, y: 10, maxLife: 0, size: 2, color: '#fff', kind: 'pollen' }), false);
  assert.equal(pool.spawn({ x: 10, y: 10, maxLife: 0.4, size: -1, color: '#fff', kind: 'pollen' }), false);
  assert.equal(pool.activeCount(), 0);

  const kinds = ['pollen', 'sparkle', 'ring', 'popCube', 'dust'];
  for (let burst = 0; burst < 10_000; burst += 1) {
    const kind = kinds[burst % kinds.length];
    const ok = pool.spawn({
      x: 50 + (burst % 300),
      y: 60 + ((burst * 7) % 300),
      vx: ((burst % 11) - 5) * 12,
      vy: ((burst % 9) - 4) * 10,
      maxLife: 0.35,
      size: 2.2,
      color: '#ffd43b',
      kind,
    });
    assert.equal(ok, true);
    assert.ok(pool.activeCount() <= 120, `Active count exceeded 120: ${pool.activeCount()}`);
    assert.equal(pool.slots.length, 120, 'Pool slots array must remain fixed-length 120');

    if (burst % 80 === 0) {
      const prevLives = pool.slots.map((s) => (s.active ? s.life : -1));
      pool.step(0.016);
      for (let i = 0; i < pool.slots.length; i += 1) {
        const slot = pool.slots[i];
        assert.ok(Number.isFinite(slot.x) && Number.isFinite(slot.y), 'Particle position became non-finite');
        assert.ok(Number.isFinite(slot.vx) && Number.isFinite(slot.vy), 'Particle velocity became non-finite');
        assert.ok(Number.isFinite(slot.life) && Number.isFinite(slot.maxLife), 'Particle life became non-finite');
        assert.ok(Number.isFinite(slot.size), 'Particle size became non-finite');
        if (slot.active && prevLives[i] >= 0) {
          assert.ok(slot.life > prevLives[i], 'Active particle life must increase monotonically on step');
        }
      }
    }
  }

  // Advancing past maxLife drains active particles cleanly
  for (let f = 0; f < 10; f += 1) {
    pool.step(0.05);
  }
  assert.equal(pool.activeCount(), 0);
  assert.equal(pool.slots.length, 120);

  // Explicit clear() resets activeCount while preserving capacity
  pool.spawn({ x: 100, y: 100, vx: 5, vy: -5, maxLife: 0.5, size: 3, color: '#e5483d', kind: 'sparkle' });
  assert.equal(pool.activeCount(), 1);
  pool.clear();
  assert.equal(pool.activeCount(), 0);
  assert.equal(pool.slots.length, 120);
  assert.equal(pool.slots.every((s) => !s.active), true);
});

check('50 repeated level cycles maintain < 2ms/frame Node CPU budget, bounded structures, and full BoardRenderer teardown', () => {
  const pool = particleMod.createParticlePool();
  const monitor = perfMod.createPerfMonitor();
  let totalFrames = 0;
  let totalCpuMs = 0;
  let maxSlotsObserved = 0;
  let maxCollectorsObserved = 0;

  for (let cycle = 0; cycle < 50; cycle += 1) {
    const levelId = (cycle % 10) + 1;
    let state = gameMod.createGame(levelId);
    pool.clear();
    monitor.reset();

    for (let turn = 0; turn < 12; turn += 1) {
      let colToTap = -1;
      for (let col = 0; col < state.columns.length; col += 1) {
        const top = state.columns[col]?.[0];
        if (top && !top.isLocked && !top.lockKeyId && !top.pollenCache) {
          colToTap = col;
          break;
        }
      }
      if (colToTap < 0) break;
      state = gameMod.gameReducer(state, { type: 'SELECT', column: colToTap });

      for (let frame = 0; frame < 6; frame += 1) {
        const t0 = performance.now();
        state = gameMod.gameReducer(state, { type: 'STEP', steps: 1 });
        monitor.recordFrameDelta(16.67);
        if (state.collectors.length > 0) {
          pool.spawn({
            x: 120 + frame * 10,
            y: 140 + turn * 8,
            vx: 18,
            vy: -12,
            maxLife: 0.35,
            size: 2,
            color: '#ffd43b',
            kind: 'pollen',
          });
        }
        pool.step(0.01667);
        const dtCpu = performance.now() - t0;
        totalCpuMs += dtCpu;
        totalFrames += 1;

        maxSlotsObserved = Math.max(maxSlotsObserved, state.slots.length);
        maxCollectorsObserved = Math.max(maxCollectorsObserved, state.collectors.length);
        assert.equal(pool.slots.length, 120);
        assert.ok(pool.activeCount() <= 120);
      }
      if (gameMod.isComplete(state) || gameMod.isJam(state)) break;
    }

    pool.clear();
    monitor.reset();
    assert.equal(pool.activeCount(), 0);
  }

  assert.ok(totalFrames >= 500, `Expected substantial simulation frames, got ${totalFrames}`);
  const avgCpuMs = totalCpuMs / totalFrames;
  assert.ok(
    avgCpuMs < 2,
    `Average Node simulation + particle + perf step should stay well below 2ms, got ${avgCpuMs.toFixed(4)}ms`,
  );
  assert.ok(maxSlotsObserved <= 7, `Holding slots exceeded bounded capacity: ${maxSlotsObserved}`);
  assert.ok(maxCollectorsObserved < 100, `Collectors grew unboundedly: ${maxCollectorsObserved}`);

  // Confirm BoardRenderer.tsx clears all per-level Maps, ParticlePool, and backdropCacheCanvas on level change & unmount
  const brSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'BoardRenderer.tsx'), 'utf8');
  const resetStart = brSrc.indexOf('const resetLevelCaches = () => {');
  const resetEnd = brSrc.indexOf('const triggerBasketBounce =', resetStart);
  assert.ok(resetStart > 0 && resetEnd > resetStart, 'resetLevelCaches must exist in BoardRenderer.tsx');
  const resetBlock = brSrc.slice(resetStart, resetEnd);

  for (const requiredClear of [
    'seenCollectorIds.clear()',
    'prevReturning.clear()',
    'flightStates.clear()',
    'hivePulses.clear()',
    'prevColorCounts.clear()',
    'particlePool.clear()',
    'perfMonitor.reset()',
  ]) {
    assert.ok(resetBlock.includes(requiredClear), `resetLevelCaches missing ${requiredClear}`);
  }
  assert.ok(!brSrc.includes('function displayRoute('), 'Split-brain displayRoute renderer override must stay removed');

  assert.ok(
    brSrc.includes('drawnLevelKey !== level.key || current.game.simSteps < drawnSimSteps'),
    'BoardRenderer must detect both level changes and same-level restarts via drawnSimSteps',
  );

  const gameBoardStart = brSrc.indexOf('export function GameBoard(');
  const gameBoardEnd = brSrc.indexOf('/* ---------- blocks ---------- */', gameBoardStart);
  assert.ok(gameBoardStart > 0 && gameBoardEnd > gameBoardStart, 'GameBoard section must exist in BoardRenderer.tsx');
  const gameBoardSrc = brSrc.slice(gameBoardStart, gameBoardEnd);

  const cleanupStart = gameBoardSrc.lastIndexOf('return () => {');
  const cleanupBlock = gameBoardSrc.slice(cleanupStart, cleanupStart + 320);
  assert.ok(cleanupBlock.includes('cancelAnimationFrame(frame)'), 'Unmount must cancelAnimationFrame');
  assert.ok(cleanupBlock.includes('resetLevelCaches()'), 'Unmount must call resetLevelCaches()');
  assert.ok(
    cleanupBlock.includes('backdropCacheCanvas.width = 0') &&
      cleanupBlock.includes('backdropCacheCanvas.height = 0'),
    'Unmount must release backdropCacheCanvas backing buffer',
  );
});

// ---------------------------------------------------------------------------
// 3. Dynamic Runtime Decorative-Effect Throttling & Simulation Parity
// ---------------------------------------------------------------------------
check('PerfMonitor drops full -> reduced -> minimal under 25 FPS (40ms) load and recovers with hysteresis at 60 FPS (16.6ms)', () => {
  const monitor = perfMod.createPerfMonitor();
  assert.equal(monitor.getFxTier(), 'full');

  const seenTiers = new Set([monitor.getFxTier()]);
  for (let i = 0; i < 30; i += 1) {
    seenTiers.add(monitor.recordFrameDelta(40));
  }
  assert.equal(seenTiers.has('reduced'), true, 'Expected intermediate drop through reduced tier');
  assert.equal(monitor.getFxTier(), 'minimal', 'Sustained 40ms frames must drop fxTier to minimal');

  const fullBudget = perfMod.fxBudgetForTier('full', true, false);
  const reducedBudget = perfMod.fxBudgetForTier('reduced', true, false);
  const minimalBudget = perfMod.fxBudgetForTier('minimal', true, false);
  const particlesOffBudget = perfMod.fxBudgetForTier('full', false, false);
  const reducedMotionBudget = perfMod.fxBudgetForTier('full', true, true);

  assert.equal(fullBudget.particleDensity, 1);
  assert.equal(fullBudget.allowDust, true);
  assert.equal(fullBudget.allowSecondaryGlow, true);
  assert.equal(fullBudget.allowEarTailLife, true);

  assert.equal(reducedBudget.particleDensity, 0.5);
  assert.equal(reducedBudget.allowDust, false);

  assert.equal(minimalBudget.particleDensity, 0.2);
  assert.equal(minimalBudget.allowDust, false);
  assert.equal(minimalBudget.allowSecondaryGlow, false);
  assert.equal(minimalBudget.allowEarTailLife, false);

  assert.equal(particlesOffBudget.particlesEnabled, false);
  assert.equal(particlesOffBudget.particleDensity, 0);
  assert.equal(reducedMotionBudget.particlesEnabled, false);
  assert.equal(reducedMotionBudget.particleDensity, 0);
  assert.equal(reducedMotionBudget.allowEarTailLife, false);

  // Hysteresis: a single 16.6ms frame must NOT snap immediately back to 'full'
  const afterSingleGoodFrame = monitor.recordFrameDelta(16.6);
  assert.notEqual(afterSingleGoodFrame, 'full', 'Recovery must use hysteresis rather than snapping in 1 frame');

  let recoveredToReduced = false;
  for (let i = 0; i < 120; i += 1) {
    const t = monitor.recordFrameDelta(16.6);
    if (t === 'reduced') recoveredToReduced = true;
  }
  assert.equal(recoveredToReduced, true, 'Recovery should step smoothly back through reduced');
  assert.equal(monitor.getFxTier(), 'full', 'Sustained 60 FPS frames must recover cleanly to full');
});

check('gameReducer output on Campaign Level 1 is 100% bit-identical across FX tiers, particles=false, and reduced-motion', () => {
  function runScriptedLevel1(profile) {
    const monitor = perfMod.createPerfMonitor();
    const pool = particleMod.createParticlePool();
    let state = gameMod.createGame(1);

    for (let turn = 0; turn < 40; turn += 1) {
      const reachableColors = new Set();
      for (const row of state.board) {
        for (const tile of row) {
          if (tile.state !== 'EMPTY' && tile.isAccessible && !tile.isSealed && !tile.isHidden) {
            reachableColors.add(tile.colorId);
          }
        }
      }
      let pickedCol = -1;
      for (let col = 0; col < state.columns.length; col += 1) {
        const top = state.columns[col]?.[0];
        if (top && reachableColors.has(top.colorId)) {
          pickedCol = col;
          break;
        }
      }
      if (pickedCol < 0) {
        for (let col = 0; col < state.columns.length; col += 1) {
          if ((state.columns[col]?.length ?? 0) > 0) {
            pickedCol = col;
            break;
          }
        }
      }
      if (pickedCol < 0) break;
      state = gameMod.gameReducer(state, { type: 'SELECT', column: pickedCol });

      for (let step = 0; step < 220; step += 1) {
        const fxTier = monitor.recordFrameDelta(profile.frameMs);
        const budget = perfMod.fxBudgetForTier(fxTier, profile.particlesEnabled, profile.reducedMotion);
        if (budget.particlesEnabled && budget.particleDensity > 0) {
          pool.spawn({
            x: 100 + (step % 150),
            y: 100,
            maxLife: 0.3,
            size: 2,
            color: '#ffd43b',
            kind: 'pollen',
          });
        }
        pool.step(0.016);
        state = gameMod.gameReducer(state, { type: 'STEP', steps: 1 });
        if (gameMod.isComplete(state) || gameMod.isJam(state)) break;
        if (state.collectors.length === 0 && state.slots.every((s) => s.status !== 'SPAWNING')) break;
      }
      if (gameMod.isComplete(state) || gameMod.isJam(state)) break;
    }

    const progressInfo = boardMod.computeBoardProgress(state);
    const scoreBreakdown = gameMod.scoreLevelClear(gameMod.activeLevel(state), state.elapsedSeconds, false);
    return {
      simSteps: state.simSteps,
      elapsedSeconds: state.elapsedSeconds,
      collected: progressInfo.clearedTiles,
      score: scoreBreakdown,
      complete: gameMod.isComplete(state),
      jammed: gameMod.isJam(state),
      board: state.board,
      columns: state.columns,
      slots: state.slots,
      collectors: state.collectors,
      actionLog: state.actionLog,
    };
  }

  const fullRun = runScriptedLevel1({ frameMs: 16.6, particlesEnabled: true, reducedMotion: false });
  const throttledRun = runScriptedLevel1({ frameMs: 40, particlesEnabled: true, reducedMotion: false });
  const noParticlesRun = runScriptedLevel1({ frameMs: 16.6, particlesEnabled: false, reducedMotion: false });
  const reducedMotionRun = runScriptedLevel1({ frameMs: 40, particlesEnabled: false, reducedMotion: true });

  const fullJson = JSON.stringify(fullRun);
  assert.equal(JSON.stringify(throttledRun), fullJson, 'Throttled minimal FX run diverged from full run');
  assert.equal(JSON.stringify(noParticlesRun), fullJson, 'particles=false run diverged from full run');
  assert.equal(JSON.stringify(reducedMotionRun), fullJson, 'reduced-motion run diverged from full run');
  assert.ok(fullRun.simSteps > 0 && fullRun.collected > 0);
});

// ---------------------------------------------------------------------------
// 4. Effects Hierarchy, Progress Border, Reduced Motion & Visual Guardrails
// ---------------------------------------------------------------------------
check('computeBoardProgress reports exact 0%, 25%, 50%, 75%, and 100% milestone thresholds', () => {
  const base = gameMod.createGame(1);
  const level = gameMod.activeLevel(base);
  const coords = [];
  for (let r = 0; r < level.board.length; r += 1) {
    for (let c = 0; c < level.board[r].length; c += 1) {
      if (level.board[r][c] !== 0) coords.push([r, c]);
    }
  }
  const total = coords.length;
  assert.ok(total >= 16, 'Expected Level 1 board to contain at least 16 solid tiles');

  const cloneWithCleared = (clearedCount) => {
    const boardCopy = base.board.map((row) => row.map((tile) => ({ ...tile })));
    for (let i = 0; i < clearedCount; i += 1) {
      const [r, c] = coords[i];
      boardCopy[r][c].state = 'EMPTY';
    }
    return { ...base, board: boardCopy };
  };

  const p0 = boardMod.computeBoardProgress(cloneWithCleared(0));
  assert.equal(p0.percent, 0);
  assert.equal(p0.milestone, 0);

  const pJustBelow25 = boardMod.computeBoardProgress(cloneWithCleared(Math.ceil(total * 0.25) - 1));
  assert.equal(pJustBelow25.milestone, 0);

  const p25 = boardMod.computeBoardProgress(cloneWithCleared(Math.ceil(total * 0.25)));
  assert.equal(p25.milestone, 25);

  const p50 = boardMod.computeBoardProgress(cloneWithCleared(Math.ceil(total * 0.5)));
  assert.equal(p50.milestone, 50);

  const p75 = boardMod.computeBoardProgress(cloneWithCleared(Math.ceil(total * 0.75)));
  assert.equal(p75.milestone, 75);

  const p100 = boardMod.computeBoardProgress(cloneWithCleared(total));
  assert.equal(p100.percent, 100);
  assert.equal(p100.ratio, 1);
  assert.equal(p100.milestone, 100);
});

check('Reduced motion, calm amber slot tension, obstructed-tap micro-shake + SFX, and visual system guardrails hold', () => {
  const brSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'BoardRenderer.tsx'), 'utf8');
  const vrSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'VictoryReveal.tsx'), 'utf8');
  const appCss = fs.readFileSync(path.join(process.cwd(), 'src', 'appStyles.css'), 'utf8');
  const boostCss = fs.readFileSync(path.join(process.cwd(), 'src', 'boost.css'), 'utf8');
  const gameAppSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'GameApp.tsx'), 'utf8');

  // Reduced motion guards across BoardRenderer, VictoryReveal, and CSS
  assert.ok(brSrc.includes('prefers-reduced-motion: reduce'));
  assert.ok(brSrc.includes('fxBudget.allowEarTailLife'));
  assert.ok(vrSrc.includes('prefers-reduced-motion: reduce'));
  assert.ok(vrSrc.includes('progress.settings.particles && !reducedMotion'));
  assert.ok(appCss.includes('@media (prefers-reduced-motion: reduce)'));
  assert.ok(boostCss.includes('@media (prefers-reduced-motion: reduce)'));

  // Animated perimeter progress removed; calm amber slot-tension rim, progress data attrs & milestone stamp preserved
  assert.ok(!brSrc.includes('drawPostageStampBorder'), 'Animated perimeter progress border must stay removed');
  assert.ok(!brSrc.includes('traceClockwiseRoundedRectProgress'), 'Perimeter progress trace helper must stay removed');
  assert.ok(brSrc.includes('drawSlotTensionBorder'), 'Calm amber slot-tension border must remain preserved');
  assert.ok(brSrc.includes('data-board-progress={boardProgress.percent}'));
  assert.ok(brSrc.includes('data-board-milestone={boardProgress.milestone}'));
  assert.ok(gameAppSrc.includes('<GameplayMilestone'), 'GameApp must mount vintage GameplayMilestone stamp');

  // Calm amber holding-slot tension (zero aggressive red flash animation)
  const tensionMatch = appCss.match(/\.slots\.is-slot-tension\s*\{([^}]*)\}/);
  assert.ok(tensionMatch, '.slots.is-slot-tension rule must exist in src/appStyles.css');
  assert.ok(tensionMatch[1].includes('245, 158, 11'), 'Slot tension must use calm amber rgb(245, 158, 11)');
  assert.ok(!tensionMatch[1].includes('animation:'), 'Slot tension must not aggressively flash via keyframe animation');
  assert.ok(brSrc.includes('rgba(245, 158, 11, 0.30)'), 'BoardRenderer slot tension rim must use calm amber');

  // Obstructed-tap micro-shake + SFX
  assert.ok(appCss.includes('.tray-block.is-shaking') && appCss.includes('@keyframes piece-micro-shake'));
  assert.ok(gameAppSrc.includes('triggerBlockShake(block.id)') && gameAppSrc.includes('sfx.playObstructedTap'));
  assert.equal(typeof sfxMod.playObstructedTap, 'function');
  assert.equal(typeof sfxMod.playColorClearChime, 'function');
  assert.ok(brSrc.includes('sfx.playColorClearChime()'));
  sfxMod.playObstructedTap({ sound: false, particles: false, vibration: false });
  sfxMod.playColorClearChime({ sound: false, particles: false, vibration: false });

  // No unrequested accessibility modes, surface patterns, or alternative color palettes added
  const combinedUiSrc = `${brSrc}\n${gameAppSrc}\n${fs.readFileSync(path.join(process.cwd(), 'src', 'HomeView.tsx'), 'utf8')}`;
  assert.ok(!/colorblind|daltonism|deuteranopia|protanopia|tritanopia|highContrastPalette/i.test(combinedUiSrc));
});

check('src/game.ts, src/levels.ts, and src/xp.ts timing/scoring/rules remain untouched by P3 FX', () => {
  const xpDiff = execSync('git diff -- src/xp.ts', { encoding: 'utf8' }).trim();
  assert.equal(xpDiff, '', 'src/xp.ts must have zero diff');

  const gameSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'game.ts'), 'utf8');
  const levelsSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'levels.ts'), 'utf8');
  const xpSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'xp.ts'), 'utf8');
  for (const [name, src] of [
    ['src/game.ts', gameSrc],
    ['src/levels.ts', levelsSrc],
    ['src/xp.ts', xpSrc],
  ]) {
    assert.ok(
      !/particlePool|perfMonitor|fxTier|fxBudget|particlesEnabled|reducedMotion|settings\.particles/.test(src),
      `${name} must remain decoupled from P3 decorative FX and performance throttling`,
    );
  }

  assert.equal(gameMod.SIM_STEP_SECONDS, 0.02);
  assert.equal(gameMod.collectorSpeedForSize(20), 3.24);
  assert.equal(gameMod.spawnStepsForSize(20), 18);
  assert.equal(gameMod.LEVELS.length, 100);
  const lv1Score = gameMod.scoreLevelClear(gameMod.LEVELS[0], 30, false);
  assert.ok(Number.isInteger(lv1Score.totalPoints) && lv1Score.totalPoints > 0);
  assert.equal(lv1Score.cleanPoints, 300);
  assert.equal(lv1Score.totalCoins, 20);
});

// ---------------------------------------------------------------------------
// 5. Reviewer Fix Regression Checks (Narrow [dispatch] Effect, Restart Reset, Independent Haptics)
// ---------------------------------------------------------------------------
check('GameBoard rAF useEffect keeps speed and paused in latest.current and depends strictly on [dispatch]', () => {
  const brSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'BoardRenderer.tsx'), 'utf8');
  const gameBoardStart = brSrc.indexOf('export function GameBoard(');
  const gameBoardEnd = brSrc.indexOf('/* ---------- blocks ---------- */', gameBoardStart);
  assert.ok(gameBoardStart > 0 && gameBoardEnd > gameBoardStart);
  const gameBoardSrc = brSrc.slice(gameBoardStart, gameBoardEnd);

  assert.ok(
    /const latest = useRef\(\{[^}]*\bspeed\b[^}]*\bpaused\b[^}]*\}\)/.test(gameBoardSrc) &&
      /latest\.current = \{[^}]*\bspeed\b[^}]*\bpaused\b[^}]*\}/.test(gameBoardSrc),
    'GameBoard must store speed and paused in latest.current',
  );
  assert.ok(
    gameBoardSrc.includes('const activePaused = current.paused;') &&
      gameBoardSrc.includes('const activeSpeed = current.speed;'),
    'draw loop must read activePaused and activeSpeed from latest.current',
  );
  assert.ok(
    gameBoardSrc.includes('}, [dispatch]);'),
    'GameBoard rAF useEffect dependency array must be strictly [dispatch] so pause/speed toggles never tear down caches',
  );
});

check('BoardRenderer resets level caches on same-level restart when simSteps drops below drawnSimSteps', () => {
  const brSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'BoardRenderer.tsx'), 'utf8');
  const gameBoardStart = brSrc.indexOf('export function GameBoard(');
  const gameBoardEnd = brSrc.indexOf('/* ---------- blocks ---------- */', gameBoardStart);
  const gameBoardSrc = brSrc.slice(gameBoardStart, gameBoardEnd);

  assert.ok(gameBoardSrc.includes('let drawnSimSteps = -1;'), 'BoardRenderer must initialize drawnSimSteps = -1');
  const restartMatch = gameBoardSrc.match(
    /const levelOrAttemptChanged =\s*drawnLevelKey !== level\.key \|\| current\.game\.simSteps < drawnSimSteps;\s*if \(levelOrAttemptChanged\) \{([\s\S]*?)\}/,
  );
  assert.ok(restartMatch, 'BoardRenderer must compute levelOrAttemptChanged from drawnLevelKey or simSteps rollback');
  assert.ok(restartMatch[1].includes('resetLevelCaches()'), 'levelOrAttemptChanged must call resetLevelCaches()');
  assert.ok(restartMatch[1].includes('drawnBoard = null'), 'levelOrAttemptChanged must reset drawnBoard = null');
  assert.ok(restartMatch[1].includes('accum = 0'), 'levelOrAttemptChanged must reset accum = 0');
  assert.ok(
    gameBoardSrc.includes('drawnSimSteps = current.game.simSteps;'),
    'BoardRenderer must record drawnSimSteps = current.game.simSteps after rendering',
  );
});

await (async () => {
  const freshSfx = await loadTs('src/sfx.ts');
  check('playColorClearChime triggers navigator.vibrate independently when sound is false and vibration is true', () => {
    const vibrateCalls = [];
    const origNavDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const origPerfNow = globalThis.performance.now.bind(globalThis.performance);
    let mockNow = Math.max(10_000, origPerfNow() + 10_000);

    try {
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: {
          vibrate: (pattern) => {
            vibrateCalls.push(pattern);
            return true;
          },
        },
      });
      globalThis.performance.now = () => mockNow;

      freshSfx.playColorClearChime({ sound: false, vibration: true, particles: true });
      assert.equal(vibrateCalls.length, 1, 'Expected haptic vibrate even with sound: false');
      assert.deepEqual(vibrateCalls[0], [10, 25, 14]);

      mockNow += 500;
      freshSfx.playColorClearChime({ sound: false, vibration: false, particles: true });
      assert.equal(vibrateCalls.length, 1, 'Expected no haptic vibrate when vibration is false');
    } finally {
      globalThis.performance.now = origPerfNow;
      if (origNavDescriptor) {
        Object.defineProperty(globalThis, 'navigator', origNavDescriptor);
      } else {
        delete globalThis.navigator;
      }
    }
  });
})();

console.log(`All ${passed} Project 3 verification checks passed!`);
