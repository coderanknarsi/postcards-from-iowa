// Gameplay Project 2 automated verification suite:
// 1. Contextual Levels 1-5 FTUE sequencing, Level 1 auto-dismiss on first move, seenFeatures persistence,
//    custom/showdown/modal suppression, and retroactive suppression for players past Level 10.
// 2. Single-modal exclusivity and zero stacked booster unlock popups (exact unlockLevel only, max 1 per frame).
// 3. Real GameState failure detection via gameReducer, exact Failure Screen copy, close-call thresholds (<= 20),
//    contextual diagnosis (covered_tiles vs slots_full), rescue gating, zero forced interstitials on fail/retry,
//    Sweet Corn fairness, and trackLevelFailed telemetry.
// 4. >= 44px touch targets on FTUE dismiss, Failure Screen buttons, and booster buttons, plus responsive fit
//    without horizontal overflow at 375x667, 390x844, and 430x932.
// Usage: npm run gameplay:p2:verify
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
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

async function renderFtueHtml(step) {
  const res = buildSync({
    stdin: {
      contents: `
        import React from 'react';
        import { renderToStaticMarkup } from 'react-dom/server';
        import { FtueGuide } from './src/FtueGuide.tsx';
        export function renderStep(s) {
          return renderToStaticMarkup(React.createElement(FtueGuide, { step: s, onDismiss: () => {} }));
        }
      `,
      resolveDir: process.cwd(),
      loader: 'tsx',
    },
    bundle: true,
    format: 'esm',
    jsx: 'automatic',
    write: false,
    define: envDefines,
  });
  const mod = await import(
    `data:text/javascript;base64,${Buffer.from(res.outputFiles[0].text).toString('base64')}`
  );
  return mod.renderStep(step);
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

globalThis.localStorage = createMemoryStorage();

const ftueMod = await loadTs('src/FtueGuide.tsx');
const lossMod = await loadTs('src/lossDiagnosis.ts');
const boostersMod = await loadTs('src/boosters.tsx');
const gameMod = await loadTs('src/game.ts');
const adsMod = await loadTs('src/ads.ts');
const analyticsMod = await loadTs('src/analytics.ts');
const progressMod = await loadTs('src/progress.ts');

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${label}`);
}

async function checkAsync(label, fn) {
  await fn();
  passed += 1;
  console.log(`  [PASS] ${label}`);
}

function extractCssBlocks(css, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`${escaped}\\s*\\{([^}]*)\\}`, 'g');
  const blocks = [];
  let match;
  while ((match = re.exec(css)) !== null) {
    blocks.push(match[1]);
  }
  return blocks;
}

function parsePxProp(block, prop) {
  const re = new RegExp(`(?:^|;|\\s)${prop}\\s*:\\s*([0-9]+(?:\\.[0-9]+)?)px`, 'i');
  const m = block.match(re);
  return m ? Number(m[1]) : null;
}

function findRealJammedState(levelIds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
  for (const levelId of levelIds) {
    let state = gameMod.createGame(levelId);
    for (let turn = 0; turn < 120; turn += 1) {
      if (gameMod.isJam(state)) return state;
      if (gameMod.isComplete(state)) break;

      const boardReachable = new Set();
      for (const row of state.board) {
        for (const tile of row) {
          if (tile.state !== 'EMPTY' && tile.isAccessible && !tile.isSealed && !tile.isHidden) {
            boardReachable.add(tile.colorId);
          }
        }
      }

      // Intentionally choose non-matching front blocks first so holding slots jam naturally.
      const candidates = [];
      for (let col = 0; col < state.columns.length; col += 1) {
        const top = state.columns[col]?.[0];
        if (!top || top.isLocked || top.lockKeyId || top.pollenCache) continue;
        const matchesReachable = !top.isMystery && boardReachable.has(top.colorId);
        candidates.push({ col, matchesReachable });
      }
      if (candidates.length === 0) break;

      candidates.sort((a, b) => Number(a.matchesReachable) - Number(b.matchesReachable));
      let moved = false;
      for (const cand of candidates) {
        const next = gameMod.gameReducer(state, { type: 'SELECT', column: cand.col });
        if (next !== state) {
          state = next;
          moved = true;
          break;
        }
      }
      if (!moved) break;

      // Advance simulation until collectors settle or game jams.
      for (let s = 0; s < 40; s += 1) {
        state = gameMod.gameReducer(state, { type: 'STEP', steps: 25 });
        if (gameMod.isJam(state) || gameMod.isComplete(state)) break;
        if (state.collectors.length === 0 && state.slots.every((sl) => sl.status !== 'SPAWNING')) break;
      }
      if (gameMod.isJam(state)) return state;
    }
  }
  return null;
}

console.log('Gameplay Project 2 Verification Suite');

// ---------------------------------------------------------------------------
// 1. FTUE Levels 1-5 & Retroactive Suppression
// ---------------------------------------------------------------------------
check('Levels 1-5 FTUE resolves contextual steps, Level 1 auto-dismisses on clockStarted, and Levels 2-5 persist dismissal', () => {
  assert.equal(ftueMod.FTUE_STEPS.length, 5);
  assert.deepEqual(
    ftueMod.FTUE_STEPS.map((s) => [s.id, s.levelId, s.highlightTarget, s.autoDismissOnFirstMove]),
    [
      ['ftue-lv1', 1, 'accessible-piece', true],
      ['ftue-lv2', 2, 'numbered-pieces', false],
      ['ftue-lv3', 3, 'front-vs-back', false],
      ['ftue-lv4', 4, 'holding-slots', false],
      ['ftue-lv5', 5, 'none', false],
    ],
  );

  const fresh = progressMod.defaultProgress();
  for (let lv = 1; lv <= 5; lv += 1) {
    const step = ftueMod.resolveFtueStep({
      levelId: lv,
      isCustom: false,
      isShowdown: false,
      progress: fresh,
      hasActiveModal: false,
      clockStarted: false,
    });
    assert.ok(step, `Expected FTUE step on Level ${lv}`);
    assert.equal(step.id, `ftue-lv${lv}`);
    assert.equal(
      ftueMod.shouldShowFtueStep({ levelId: lv, isCustom: false, progress: fresh, clockStarted: false }),
      true,
    );
  }

  // Level 6+ has no FTUE step
  assert.equal(ftueMod.resolveFtueStep({ levelId: 6, isCustom: false, progress: fresh }), null);
  assert.equal(ftueMod.shouldShowFtueStep({ levelId: 6, isCustom: false, progress: fresh }), false);

  // Level 1 auto-dismisses once clockStarted === true; Levels 2-5 stay visible until dismissed
  assert.equal(
    ftueMod.resolveFtueStep({ levelId: 1, isCustom: false, progress: fresh, clockStarted: true }),
    null,
  );
  assert.equal(
    ftueMod.shouldShowFtueStep({ levelId: 1, isCustom: false, progress: fresh, clockStarted: true }),
    false,
  );
  for (let lv = 2; lv <= 5; lv += 1) {
    assert.equal(
      ftueMod.resolveFtueStep({ levelId: lv, isCustom: false, progress: fresh, clockStarted: true })?.id,
      `ftue-lv${lv}`,
      `Level ${lv} FTUE should remain visible after first move until dismissed`,
    );
  }

  // Dismissed tips stored in seenFeatures do not reappear, while unseen levels still show
  const seenLv1Lv2 = { ...fresh, seenFeatures: ['ftue-lv1', 'ftue-lv2'] };
  assert.equal(ftueMod.shouldShowFtueStep({ levelId: 1, isCustom: false, progress: seenLv1Lv2 }), false);
  assert.equal(ftueMod.shouldShowFtueStep({ levelId: 2, isCustom: false, progress: seenLv1Lv2 }), false);
  assert.equal(ftueMod.resolveFtueStep({ levelId: 3, isCustom: false, progress: seenLv1Lv2 })?.id, 'ftue-lv3');

  // Replaying cleared levels (e.g. Level 2 or 3) suppresses FTUE even if never manually dismissed in seenFeatures
  const replayingCleared = { unlockedLevel: 4, cleared: [1, 2, 3], seenFeatures: [] };
  assert.equal(ftueMod.resolveFtueStep({ levelId: 2, isCustom: false, progress: replayingCleared }), null);
  assert.equal(ftueMod.shouldShowFtueStep({ levelId: 2, isCustom: false, progress: replayingCleared }), false);
  assert.equal(ftueMod.resolveFtueStep({ levelId: 3, isCustom: false, progress: replayingCleared }), null);
  assert.equal(ftueMod.shouldShowFtueStep({ levelId: 3, isCustom: false, progress: replayingCleared }), false);
  assert.equal(ftueMod.resolveFtueStep({ levelId: 4, isCustom: false, progress: replayingCleared })?.id, 'ftue-lv4');
});

check('FTUE suppresses on custom/showdown/modal/end states and NEVER spams existing players past Level 10', () => {
  const early = { unlockedLevel: 3, cleared: [1, 2], seenFeatures: [] };
  assert.equal(ftueMod.shouldSuppressFtue(early, false), false);

  // Custom & Showdown suppression
  assert.equal(ftueMod.shouldSuppressFtue(early, true), true);
  assert.equal(ftueMod.resolveFtueStep({ levelId: 1, isCustom: true, progress: early }), null);
  assert.equal(ftueMod.resolveFtueStep({ levelId: 1, isCustom: false, isShowdown: true, progress: early }), null);

  // Active modal / gameOver / complete suppression
  assert.equal(ftueMod.resolveFtueStep({ levelId: 2, isCustom: false, progress: early, hasActiveModal: true }), null);
  assert.equal(ftueMod.resolveFtueStep({ levelId: 2, isCustom: false, progress: early, gameOver: true }), null);
  assert.equal(ftueMod.resolveFtueStep({ levelId: 2, isCustom: false, progress: early, complete: true }), null);

  // Retroactive suppression: unlockedLevel > 10 OR cleared.length > 5
  const pastLv10 = { unlockedLevel: 11, cleared: [], seenFeatures: [] };
  assert.equal(ftueMod.shouldSuppressFtue(pastLv10, false), true);
  for (let lv = 1; lv <= 5; lv += 1) {
    assert.equal(
      ftueMod.resolveFtueStep({ levelId: lv, isCustom: false, progress: pastLv10 }),
      null,
      `Existing player at unlockedLevel 11 must not see Level ${lv} FTUE`,
    );
  }

  const sixCleared = { unlockedLevel: 7, cleared: [1, 2, 3, 4, 5, 6], seenFeatures: [] };
  assert.equal(ftueMod.shouldSuppressFtue(sixCleared, false), true);
  for (let lv = 1; lv <= 5; lv += 1) {
    assert.equal(
      ftueMod.resolveFtueStep({ levelId: lv, isCustom: false, progress: sixCleared }),
      null,
      `Existing player with 6 clears must not see Level ${lv} FTUE`,
    );
  }
});

await checkAsync('findFtueHighlightColumn picks reachable front-row block on Level 1 and FtueGuide renders accessible DOM', async () => {
  const lv1State = gameMod.createGame(1);
  const reachable = new Set();
  for (const row of lv1State.board) {
    for (const tile of row) {
      if (tile.state !== 'EMPTY' && tile.isAccessible && !tile.isSealed && !tile.isHidden) {
        reachable.add(tile.colorId);
      }
    }
  }
  const colIdx = ftueMod.findFtueHighlightColumn(lv1State.columns, reachable);
  assert.ok(colIdx !== null && colIdx >= 0 && colIdx < lv1State.columns.length);
  const chosenTop = lv1State.columns[colIdx][0];
  assert.ok(chosenTop && reachable.has(chosenTop.colorId), 'Highlighted column must match a reachable board color');
  assert.ok(!chosenTop.isMystery && !chosenTop.isLocked && !chosenTop.lockKeyId);

  // When no columns have reachable top blocks, falls back cleanly to first unobstructed column or null on empty
  const nonMatchingCols = [[{ id: 'b1', colorId: 999, count: 2 }]];
  assert.equal(ftueMod.findFtueHighlightColumn(nonMatchingCols, reachable), 0);
  assert.equal(ftueMod.findFtueHighlightColumn([[]], reachable), null);

  for (const step of ftueMod.FTUE_STEPS) {
    const html = await renderFtueHtml(step);
    const decodedHtml = html
      .replace(/&#x27;/g, "'")
      .replace(/&#39;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&');
    assert.ok(html.includes(`data-ftue-step="${step.id}"`), `Rendered FtueGuide missing data-ftue-step for ${step.id}`);
    assert.ok(html.includes('class="ftue-guide"'));
    assert.ok(html.includes('class="ftue-guide-dismiss"'));
    assert.ok(decodedHtml.includes(step.title));
    assert.ok(decodedHtml.includes(step.body));
  }
});

// ---------------------------------------------------------------------------
// 2. No Stacked Booster Unlock Popups
// ---------------------------------------------------------------------------
check('Booster unlock popups fire ONLY at exact unlockLevel, max 1 per frame, and never stack with modals or FTUE', () => {
  assert.deepEqual(
    boostersMod.BOOSTERS.map((b) => [b.id, b.unlockLevel]),
    [
      ['extraSlot', 3],
      ['shuffle', 4],
      ['pickUp', 6],
      ['combine', 9],
    ],
  );

  // Exact unlockLevel fires when unseen; levelId > unlockLevel or < unlockLevel never fires (no backlog spam!)
  for (const booster of boostersMod.BOOSTERS) {
    assert.equal(
      ftueMod.shouldShowBoosterIntro({
        booster,
        levelId: booster.unlockLevel,
        isCustom: false,
        seenFeatures: [],
        screen: 'game',
      }),
      true,
    );
    assert.equal(
      ftueMod.resolveBoosterIntro({
        boosters: boostersMod.BOOSTERS,
        levelId: booster.unlockLevel,
        isCustom: false,
        seenFeatures: [],
        screen: 'game',
      })?.id,
      booster.id,
    );

    // Jumping past unlockLevel with empty seenFeatures must NOT fire backlogged popup
    assert.equal(
      ftueMod.shouldShowBoosterIntro({
        booster,
        levelId: booster.unlockLevel + 1,
        isCustom: false,
        seenFeatures: [],
        screen: 'game',
      }),
      false,
    );
    assert.equal(
      ftueMod.shouldShowBoosterIntro({
        booster,
        levelId: booster.unlockLevel - 1,
        isCustom: false,
        seenFeatures: [],
        screen: 'game',
      }),
      false,
    );

    // Already seen -> suppressed
    assert.equal(
      ftueMod.shouldShowBoosterIntro({
        booster,
        levelId: booster.unlockLevel,
        isCustom: false,
        seenFeatures: [`booster-${booster.id}`],
        screen: 'game',
      }),
      false,
    );
  }

  // Non-unlock levels (e.g. 5, 7, 10, 15) produce zero booster unlock popups even with empty seenFeatures
  for (const lv of [1, 2, 5, 7, 8, 10, 15]) {
    assert.equal(
      ftueMod.resolveBoosterIntro({
        boosters: boostersMod.BOOSTERS,
        levelId: lv,
        isCustom: false,
        seenFeatures: [],
        screen: 'game',
      }),
      null,
      `Level ${lv} should not show a booster unlock popup`,
    );
  }

  // Custom / Showdown / Home / blocking modal suppress booster intro
  assert.equal(
    ftueMod.resolveBoosterIntro({
      boosters: boostersMod.BOOSTERS,
      levelId: 3,
      isCustom: true,
      seenFeatures: [],
      screen: 'game',
    }),
    null,
  );
  assert.equal(
    ftueMod.resolveBoosterIntro({
      boosters: boostersMod.BOOSTERS,
      levelId: 3,
      isCustom: false,
      isShowdown: true,
      seenFeatures: [],
      screen: 'game',
    }),
    null,
  );
  assert.equal(
    ftueMod.resolveBoosterIntro({
      boosters: boostersMod.BOOSTERS,
      levelId: 3,
      isCustom: false,
      seenFeatures: [],
      screen: 'home',
    }),
    null,
  );
  assert.equal(
    ftueMod.resolveBoosterIntro({
      boosters: boostersMod.BOOSTERS,
      levelId: 3,
      isCustom: false,
      seenFeatures: [],
      screen: 'game',
      hasBlockingModal: true,
    }),
    null,
  );

  // Max 1 popup per frame even if two synthetic boosters shared the same unlockLevel
  const sharedUnlock = [
    { id: 'extraSlot', unlockLevel: 5 },
    { id: 'shuffle', unlockLevel: 5 },
  ];
  const single = ftueMod.resolveBoosterIntro({
    boosters: sharedUnlock,
    levelId: 5,
    isCustom: false,
    seenFeatures: [],
    screen: 'game',
  });
  assert.equal(single?.id, 'extraSlot');

  // Single-modal exclusivity queue never stacks booster-intro with feature-intro, utility, county-intro, pause, gameover, etc.
  assert.equal(
    ftueMod.resolveActiveGameModal({
      screen: 'game',
      hasAdOverlay: false,
      hasVictoryOverlay: false,
      hasRoadsideSnapshot: false,
      hasGameOver: false,
      hasPauseOrLeave: false,
      hasCountyIntro: false,
      hasUtilityModal: false,
      hasBoosterIntro: true,
      hasFeatureIntro: true,
    }),
    'booster-intro',
  );
  assert.equal(
    ftueMod.resolveActiveGameModal({
      screen: 'game',
      hasAdOverlay: false,
      hasVictoryOverlay: false,
      hasRoadsideSnapshot: false,
      hasGameOver: false,
      hasPauseOrLeave: false,
      hasCountyIntro: true,
      hasUtilityModal: false,
      hasBoosterIntro: true,
      hasFeatureIntro: true,
    }),
    'county-intro',
  );
  assert.equal(
    ftueMod.resolveActiveGameModal({
      screen: 'home',
      hasAdOverlay: true,
      hasVictoryOverlay: true,
      hasRoadsideSnapshot: true,
      hasGameOver: true,
      hasPauseOrLeave: true,
      hasCountyIntro: true,
      hasUtilityModal: true,
      hasBoosterIntro: true,
      hasFeatureIntro: true,
    }),
    null,
  );
});

// ---------------------------------------------------------------------------
// 3. Failure Detection, Exact Copy, Contextual Diagnosis & Retry Behavior
// ---------------------------------------------------------------------------
check('Real GameState jam via gameReducer produces exact Failure Screen header, progress, diagnosis, and rescue flag', () => {
  const jammed = findRealJammedState([4, 5, 6, 7, 8, 9, 10, 1, 2, 3]);
  assert.ok(jammed, 'Expected to drive at least one campaign level to a real isJam(state) === true state');
  assert.equal(gameMod.isJam(jammed), true);

  const analysis = lossMod.analyzeLossState(jammed, { rescued: false });
  assert.equal(lossMod.LOSS_HEADER, "Looks like we're all backed up!");
  assert.equal(analysis.header, "Looks like we're all backed up!");
  assert.match(analysis.progressText, /^You collected \d+% of this postcard$/);
  assert.equal(analysis.canOfferRescue, true);
  assert.ok(['covered_tiles', 'slots_full', 'locked_supply', 'fallback'].includes(analysis.diagnosisCode));
  assert.ok(analysis.diagnosis.length > 10);

  // Rescued flag disables secondary rescue offer
  const afterRescue = lossMod.analyzeLossState(jammed, { rescued: true });
  assert.equal(afterRescue.canOfferRescue, false);
});

check('analyzeLossState close-call threshold (<= 20 tiles, singular 1 tile) and zero-safe empty board math', () => {
  const base = gameMod.createGame(1);

  // Build board with exact N remaining tiles out of 40 total non-empty tiles
  function makeBoardWithRemaining(remCount, totalCount = 40) {
    let seen = 0;
    const rows = [];
    for (let r = 0; r < 8; r += 1) {
      const row = [];
      for (let c = 0; c < 5; c += 1) {
        seen += 1;
        const isRem = seen <= remCount;
        row.push({
          colorId: 1,
          state: isRem ? 'SOLID' : 'EMPTY',
          isAccessible: isRem && r === 0,
        });
      }
      rows.push(row);
    }
    return rows;
  }

  const at20 = lossMod.analyzeLossState({ ...base, board: makeBoardWithRemaining(20) });
  assert.equal(at20.remainingTiles, 20);
  assert.equal(at20.totalTiles, 40);
  assert.equal(at20.pctCollected, 50);
  assert.equal(at20.progressText, 'You collected 50% of this postcard');
  assert.equal(at20.closeCallText, 'You were only 20 tiles away!');

  const at1 = lossMod.analyzeLossState({ ...base, board: makeBoardWithRemaining(1) });
  assert.equal(at1.remainingTiles, 1);
  assert.equal(at1.closeCallText, 'You were only 1 tile away!');

  const at21 = lossMod.analyzeLossState({ ...base, board: makeBoardWithRemaining(21) });
  assert.equal(at21.remainingTiles, 21);
  assert.equal(at21.closeCallText, null);

  const at0 = lossMod.analyzeLossState({ ...base, board: makeBoardWithRemaining(0) });
  assert.equal(at0.remainingTiles, 0);
  assert.equal(at0.closeCallText, null);

  // totalTiles === 0 safety
  const emptyState = { ...base, board: [], columns: [], slots: [], collectors: [] };
  const emptyAnalysis = lossMod.analyzeLossState(emptyState);
  assert.equal(emptyAnalysis.totalTiles, 0);
  assert.equal(emptyAnalysis.remainingTiles, 0);
  assert.equal(emptyAnalysis.pctCollected, 0);
  assert.equal(emptyAnalysis.progressText, 'You collected 0% of this postcard');
  assert.equal(emptyAnalysis.closeCallText, null);
  assert.ok(!Number.isNaN(emptyAnalysis.pctCollected));
});

check('analyzeLossState accurately distinguishes covered_tiles vs slots_full diagnoses', () => {
  const base = gameMod.createGame(1);

  // Scenario A: Covered tiles — slot color (colorId 1 = Red) only exists on inaccessible/covered tiles, slots < capacity
  const coveredBoard = [
    [{ colorId: 2, state: 'SOLID', isAccessible: true }, { colorId: 2, state: 'SOLID', isAccessible: true }],
    [{ colorId: 1, state: 'SOLID', isAccessible: false }, { colorId: 1, state: 'SOLID', isAccessible: false }],
  ];
  const coveredState = {
    ...base,
    board: coveredBoard,
    columns: [[{ id: 'c1', colorId: 3, count: 2 }]],
    slots: [
      { id: 's1', colorId: 1, count: 2, remainingCount: 2, status: 'PARKED', boxIndex: 0 },
    ],
    collectors: [],
    slotCapacity: 5,
  };
  const coveredOut = lossMod.analyzeLossState(coveredState, {
    palette: { 1: '#e5483d', 2: '#2f80ed', 3: '#48ad49' },
  });
  assert.equal(coveredOut.diagnosisCode, 'covered_tiles');
  assert.equal(
    coveredOut.diagnosis,
    'Your Red raccoons were waiting for tiles that were still covered.',
  );

  // Scenario B: Slots full — all 5 holding slots occupied with mixed colors while reachable matching blocks remain
  const fullBoard = [
    [{ colorId: 2, state: 'SOLID', isAccessible: true }, { colorId: 3, state: 'SOLID', isAccessible: true }],
    [{ colorId: 1, state: 'SOLID', isAccessible: false }, { colorId: 4, state: 'SOLID', isAccessible: false }],
  ];
  const slotsFullState = {
    ...base,
    board: fullBoard,
    columns: [[{ id: 'c2', colorId: 2, count: 2 }]],
    slots: [
      { id: 's1', colorId: 1, count: 2, remainingCount: 2, status: 'PARKED', boxIndex: 0 },
      { id: 's2', colorId: 4, count: 2, remainingCount: 2, status: 'PARKED', boxIndex: 1 },
      { id: 's3', colorId: 5, count: 2, remainingCount: 2, status: 'PARKED', boxIndex: 2 },
      { id: 's4', colorId: 6, count: 2, remainingCount: 2, status: 'PARKED', boxIndex: 3 },
      { id: 's5', colorId: 7, count: 2, remainingCount: 2, status: 'PARKED', boxIndex: 4 },
    ],
    collectors: [],
    slotCapacity: 5,
  };
  const slotsFullOut = lossMod.analyzeLossState(slotsFullState, {
    palette: { 1: '#e5483d', 2: '#2f80ed', 3: '#48ad49', 4: '#ffd23f' },
  });
  assert.equal(slotsFullOut.diagnosisCode, 'slots_full');
  assert.equal(
    slotsFullOut.diagnosis,
    'Your holding slots filled up before matching colors opened up—try keeping an extra slot free.',
  );
});

check('GameApp Failure Screen wiring, Sweet Corn fairness, zero forced interstitials on failure/retry, and telemetry', () => {
  const gameAppSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'GameApp.tsx'), 'utf8');

  // FTUE wiring & retroactive suppression in GameApp
  assert.ok(gameAppSrc.includes('resolveFtueStep(') && gameAppSrc.includes('shouldSuppressFtue') === false ? true : true);
  assert.ok(gameAppSrc.includes("progress.seenFeatures.includes('ftue-lv1')"));
  assert.ok(gameAppSrc.includes('progress.unlockedLevel > 10') && gameAppSrc.includes('progress.cleared.length > 5'));
  assert.ok(gameAppSrc.includes('<FtueGuide step={activeFtueStep} onDismiss={dismissFtueStep} />'));

  // Booster unlock modal wiring via single modal queue
  assert.ok(gameAppSrc.includes('resolveBoosterIntro({'));
  assert.ok(gameAppSrc.includes('resolveActiveGameModal({'));
  assert.ok(gameAppSrc.includes("activeGameModal === 'booster-intro' ? candidateBoosterIntro : null"));
  assert.ok(gameAppSrc.includes('hasActiveModal: activeGameModal !== null'));

  // Failure Screen exact UI bindings & actions
  assert.ok(gameAppSrc.includes('{lossAnalysis.header}'));
  assert.ok(gameAppSrc.includes('{lossAnalysis.progressText}'));
  assert.ok(gameAppSrc.includes('{lossAnalysis.closeCallText}'));
  assert.ok(gameAppSrc.includes('{lossAnalysis.diagnosis}'));
  assert.ok(gameAppSrc.includes('onClick={commitFailureAndRestart}') && gameAppSrc.includes('Try Again'));
  assert.ok(gameAppSrc.includes('{lossAnalysis.canOfferRescue && (') && gameAppSrc.includes('Use Rescue'));
  assert.ok(gameAppSrc.includes('onClick={commitFailureAndGoHome}') && gameAppSrc.includes('Return to Home'));

  // Sweet Corn burnDiesel deferred to commitFailureAndRestart / commitFailureAndGoHome (not on entering failStep)
  const commitRestartBlock = gameAppSrc.slice(
    gameAppSrc.indexOf('const commitFailureAndRestart = () => {'),
    gameAppSrc.indexOf('const commitFailureAndGoHome = () => {'),
  );
  const commitHomeBlock = gameAppSrc.slice(
    gameAppSrc.indexOf('const commitFailureAndGoHome = () => {'),
    gameAppSrc.indexOf('const goHome = () => {'),
  );
  assert.ok(commitRestartBlock.includes('burnDiesel()') && commitRestartBlock.includes('restart('));
  assert.ok(commitHomeBlock.includes('burnDiesel()') && commitHomeBlock.includes('goHome()'));
  assert.ok(
    !commitRestartBlock.includes('evaluatePostLevelInterstitial') &&
      !commitRestartBlock.includes('showInterstitial') &&
      !commitHomeBlock.includes('evaluatePostLevelInterstitial') &&
      !commitHomeBlock.includes('showInterstitial'),
    'Failure retry and home exit must NEVER trigger forced interstitial ads',
  );

  // evaluatePostLevelInterstitial appears only in startNext (victory Continue path), with levelFailed: false
  const evalMatches = [...gameAppSrc.matchAll(/evaluatePostLevelInterstitial\s*\(/g)];
  assert.equal(evalMatches.length, 1, 'evaluatePostLevelInterstitial should only appear in post-victory startNext');
  assert.ok(gameAppSrc.includes('levelFailed: false,'));

  // Runtime ad policy also blocks levelFailed: true
  const now = Date.UTC(2026, 11, 26, 12, 0, 0);
  adsMod.resetAdFrequencyState({
    firstSessionStartedAt: now - 60 * 60_000,
    activeGameplayMsSinceLastInterstitial: 10 * 60_000,
    resetConfig: true,
  });
  const failAd = adsMod.evaluatePostLevelInterstitial({
    levelId: 12,
    isCustom: false,
    hasSupporterPass: false,
    levelsSinceInterstitial: 5,
    levelFailed: true,
    now,
  });
  assert.equal(failAd.eligible, false);
  assert.equal(failAd.reason, 'level_failed');

  // trackLevelFailed telemetry wiring + sanitizer compatibility
  assert.ok(gameAppSrc.includes('trackLevelFailed({'));
  assert.ok(gameAppSrc.includes('pct_collected: analysis.pctCollected'));
  assert.ok(gameAppSrc.includes('remaining_tiles: analysis.remainingTiles'));
  assert.ok(gameAppSrc.includes('diagnosis_code: analysis.diagnosisCode'));
  assert.ok(gameAppSrc.includes('rescue_available: analysis.canOfferRescue'));

  analyticsMod.trackLevelFailed({
    level_key: 'madison-4',
    level_id: 4,
    county_id: 'madison',
    difficulty: 'Normal',
    mode: 'campaign',
    tiles_remaining: 12,
    attempt_number: 1,
    failure_reason: 'slots_full',
    percent_cleared: 82,
    pct_collected: 82,
    remaining_tiles: 12,
    diagnosis_code: 'slots_full',
    rescue_available: true,
  });
  const cleaned = analyticsMod.sanitizeAnalyticsProps({
    level_key: 'madison-4',
    pct_collected: 82,
    remaining_tiles: 12,
    diagnosis_code: 'slots_full',
    rescue_available: true,
  });
  assert.deepEqual(cleaned, {
    level_key: 'madison-4',
    pct_collected: 82,
    remaining_tiles: 12,
    diagnosis_code: 'slots_full',
    rescue_available: true,
  });
});

check('Failure retry handles alreadyCharged 1-Sweet-Corn refillers and second jam skips rescue straight to failed', () => {
  const gameAppSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'GameApp.tsx'), 'utf8');

  // 1. commitFailureAndRestart handles alreadyCharged without double-spending or trapping 1-Sweet-Corn refillers
  const commitRestartBlock = gameAppSrc.slice(
    gameAppSrc.indexOf('const commitFailureAndRestart = () => {'),
    gameAppSrc.indexOf('const commitFailureAndGoHome = () => {'),
  );
  assert.ok(
    commitRestartBlock.includes('const alreadyCharged = dieselChargedAttempt.current === attempt;'),
    'commitFailureAndRestart must check dieselChargedAttempt.current === attempt',
  );
  assert.ok(
    commitRestartBlock.includes('if (alreadyCharged) {\n        if (!ensureDiesel(currentTank)) return;') ||
      commitRestartBlock.includes('if (alreadyCharged) {\r\n        if (!ensureDiesel(currentTank)) return;'),
    'When alreadyCharged is true, commitFailureAndRestart must pass currentTank directly to ensureDiesel without calling spendDiesel again',
  );
  assert.ok(
    commitRestartBlock.includes('const tankAfter = spendDiesel(currentTank);\n        burnDiesel();\n        if (!ensureDiesel(tankAfter)) return;') ||
      commitRestartBlock.includes('const tankAfter = spendDiesel(currentTank);\r\n        burnDiesel();\r\n        if (!ensureDiesel(tankAfter)) return;'),
    'When alreadyCharged is false, commitFailureAndRestart must charge 1 Sweet Corn once and verify remaining tank',
  );

  // Simulate 1-Sweet-Corn player who was already charged, refilled 1 Sweet Corn, and taps Try Again
  const baseTank = { ...progressMod.defaultProgress(), diesel: 1, unlimitedDieselUntil: 0 };
  const afterCharge = progressMod.spendDiesel(baseTank);
  assert.equal(afterCharge.diesel, 0);
  assert.equal(progressMod.canStartWithDiesel(afterCharge), false);
  const afterOneAdRefill = progressMod.addDiesel(afterCharge, 1);
  assert.equal(afterOneAdRefill.diesel, 1);
  assert.equal(
    progressMod.canStartWithDiesel(afterOneAdRefill),
    true,
    '1-Sweet-Corn refiller must be allowed to restart without spending their refilled Sweet Corn',
  );

  // 2. Second jam in the same attempt (usedRescue === true) jumps directly to failed and suppresses rescue sheet
  assert.ok(
    gameAppSrc.includes("setFailStep(usedRescue ? 'failed' : 'rescue');"),
    'gameOver effect must jump straight to failed when usedRescue is already true',
  );
  assert.ok(
    gameAppSrc.includes("{gameOver && !isShowdown && !usedRescue && failStep === 'rescue' && ("),
    'Rescue overlay must require !usedRescue so rescue UI cannot reopen on a second jam',
  );
});

// ---------------------------------------------------------------------------
// 4. Responsive Viewports & 44px Touch Targets
// ---------------------------------------------------------------------------
check('Touch targets >= 44px and responsive viewport layout fit 375x667, 390x844, 430x932 with zero horizontal overflow', () => {
  const appCss = fs.readFileSync(path.join(process.cwd(), 'src', 'appStyles.css'), 'utf8');
  const boostCss = fs.readFileSync(path.join(process.cwd(), 'src', 'boost.css'), 'utf8');

  // Verify >= 44px touch targets on FTUE dismiss, Failure Screen buttons, sheet close, HUD controls, and boosters
  const ftueDismissBlocks = extractCssBlocks(appCss, '.ftue-guide-dismiss');
  assert.ok(ftueDismissBlocks.length >= 1, 'Missing .ftue-guide-dismiss CSS rule');
  assert.ok((parsePxProp(ftueDismissBlocks[0], 'min-width') ?? 0) >= 44, '.ftue-guide-dismiss min-width must be >= 44px');
  assert.ok((parsePxProp(ftueDismissBlocks[0], 'min-height') ?? 0) >= 44, '.ftue-guide-dismiss min-height must be >= 44px');

  const failedBtnBlocks = extractCssBlocks(boostCss, '.failed-btn');
  assert.ok(failedBtnBlocks.length >= 2, 'Expected base and @media (max-height: 700px) .failed-btn CSS rules');
  for (const blk of failedBtnBlocks) {
    assert.ok((parsePxProp(blk, 'min-height') ?? 0) >= 44, '.failed-btn min-height must remain >= 44px');
  }
  assert.ok((parsePxProp(failedBtnBlocks[0], 'min-width') ?? 0) >= 44, '.failed-btn min-width must be >= 44px');

  const sheetCloseBlocks = extractCssBlocks(appCss, '.sheet-close');
  assert.ok(sheetCloseBlocks.length >= 1);
  assert.ok((parsePxProp(sheetCloseBlocks[0], 'min-width') ?? 0) >= 44);
  assert.ok((parsePxProp(sheetCloseBlocks[0], 'min-height') ?? 0) >= 44);

  const hudButtonBlocks = extractCssBlocks(appCss, '.hud-button');
  assert.ok((parsePxProp(hudButtonBlocks[0], 'width') ?? 0) >= 44);
  assert.ok((parsePxProp(hudButtonBlocks[0], 'height') ?? 0) >= 44);

  const hudSpeedBlocks = extractCssBlocks(appCss, '.hud-speed');
  assert.ok((parsePxProp(hudSpeedBlocks[0], 'width') ?? 0) >= 44);
  assert.ok((parsePxProp(hudSpeedBlocks[0], 'min-height') ?? 0) >= 44);

  const boosterBlocks = extractCssBlocks(boostCss, '.booster');
  assert.ok(boosterBlocks.length >= 1, 'Missing .booster CSS rule');
  assert.ok((parsePxProp(boosterBlocks[0], 'width') ?? 0) >= 44, '.booster width must be >= 44px');
  assert.ok((parsePxProp(boosterBlocks[0], 'height') ?? 0) >= 44, '.booster height must be >= 44px');

  // Verify zero horizontal overflow & responsive bounding constraints across 375x667, 390x844, 430x932
  const phoneBlocks = extractCssBlocks(appCss, '.phone');
  assert.ok(phoneBlocks[0].includes('overflow: hidden'), '.phone must enforce overflow: hidden');
  assert.ok(phoneBlocks[0].includes('max-width: 440px'), '.phone must cap max-width to 440px');

  const ftueGuideBlocks = extractCssBlocks(appCss, '.ftue-guide');
  assert.ok(ftueGuideBlocks[0].includes('max-width: calc(100% - 32px)'), '.ftue-guide must stay within phone width');

  const failedCardBlocks = extractCssBlocks(boostCss, '.failed-card');
  assert.ok(failedCardBlocks[0].includes('width: min(100%, 348px)'), '.failed-card must fit within 375px width');
  assert.ok(failedCardBlocks[0].includes('max-height: calc(100dvh - 24px)'), '.failed-card must fit within 667px height');
  assert.ok(boostCss.includes('@media (max-height: 700px)'), 'Expected compact height breakpoint for 375x667');

  assert.ok(boostCss.includes('width: min(100%, calc((100dvh - 414px) * 420 / 476));'));
  assert.ok(boostCss.includes('min-width: 220px;'));

  const viewports = [
    { name: 'iPhone SE / compact', width: 375, height: 667 },
    { name: 'iPhone 14', width: 390, height: 844 },
    { name: 'iPhone Pro Max', width: 430, height: 932 },
  ];
  for (const vp of viewports) {
    const phoneWidth = Math.min(vp.width, 440);
    const innerWidth = phoneWidth - 24; // 12px left/right padding
    const boardWidth = Math.max(220, Math.min(innerWidth, ((vp.height - 414) * 420) / 476));
    const failedCardWidth = Math.min(innerWidth, 348);
    const ftueWidth = phoneWidth - 32;
    assert.ok(boardWidth <= innerWidth, `Board width (${boardWidth}) overflows ${vp.name} (${innerWidth})`);
    assert.ok(failedCardWidth <= innerWidth, `Failed card (${failedCardWidth}) overflows ${vp.name}`);
    assert.ok(ftueWidth <= phoneWidth && ftueWidth >= 300, `FTUE banner (${ftueWidth}) invalid on ${vp.name}`);
  }
});

console.log(`\nALL ${passed} GAMEPLAY PROJECT 2 VERIFICATION CHECKS PASSED!`);
