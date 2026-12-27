import assert from 'node:assert/strict';
import {
  ACTIVE_RUN_KEY,
  COMMITTED_VICTORIES_KEY,
  META_KEY,
  PROGRESS_KEY,
  continueFromVictory,
  handleInGameOverlays,
  launchBrowser,
  playCurrentLevelOrganically,
  readStorageJson,
  replayCampaignLevelFromMap,
  saveScreenshot,
  startCampaignFromHome,
  startViteServer,
  writeStorageJson,
} from './helpers.mjs';

const MADISON_KEYS = [
  'madison-1',
  'madison-2',
  'madison-3',
  'madison-4',
  'madison-5',
  'madison-6',
  'madison-7',
  'madison-8',
  'madison-9',
  'madison-10',
];

async function createCleanPage(browser, baseUrl, { viewport = { width: 390, height: 844 } } = {}) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });
  return { context, page, pageErrors };
}

/**
 * Seeds a valid prior campaign progress up to `unlockedLevel` (clearing 1..unlockedLevel-1)
 * using the app's existing defaultProgress shape so Levels 3/9/10 can be tested in isolation
 * while playing the target level 100% organically via real DOM clicks.
 */
async function seedCampaignProgress(page, baseUrl, unlockedLevel, extra = {}) {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  const baseProgress = await readStorageJson(page, PROGRESS_KEY);
  const clearedIds = Array.from({ length: unlockedLevel - 1 }, (_, i) => i + 1);
  const cleared = clearedIds.map((id) => MADISON_KEYS[id - 1]);
  const stars = {};
  const bestTimes = {};
  const bestScores = {};
  const claimedMilestones = [];
  for (const key of cleared) {
    stars[key] = 3;
    bestTimes[key] = 28;
    bestScores[key] = 3500;
    claimedMilestones.push(`first:${key}`, `star3:${key}`);
  }
  const seenFeatures = [
    'welcome-intro',
    'ftue-lv1',
    'ftue-lv2',
    'ftue-lv3',
    'ftue-lv4',
    'ftue-lv5',
  ];
  if (unlockedLevel > 3) seenFeatures.push('booster-extraSlot');
  if (unlockedLevel > 4) seenFeatures.push('booster-pickUp');
  if (unlockedLevel > 6) seenFeatures.push('booster-shuffle');
  if (unlockedLevel > 9) seenFeatures.push('booster-combine');

  const seeded = {
    ...(baseProgress ?? {}),
    cleared,
    coins: 500,
    popCans: cleared.length * 12,
    stars,
    bestTimes,
    bestScores,
    claimedMilestones,
    seenFeatures,
    speedBoostMs: 15 * 60 * 1000,
    boosters: {
      pickUp: 3,
      extraSlot: 3,
      shuffle: 3,
      combine: 3,
      ...(extra.boosters ?? {}),
    },
    ...extra,
  };
  await writeStorageJson(page, PROGRESS_KEY, seeded);
  await page.reload({ waitUntil: 'domcontentloaded' });
}

export async function runPhase1Suite({ mode = 'dev', onlyScenario = null, scenarios = null } = {}) {
  const server = await startViteServer({ mode });
  const browser = await launchBrowser();
  const results = [];

  async function runScenario(num, name, fn) {
    if (onlyScenario !== null && num !== onlyScenario) return;
    if (Array.isArray(scenarios) && scenarios.length > 0 && !scenarios.includes(num)) return;
    process.stdout.write(`  [RUN ${num}/11] ${name}... `);
    const t0 = Date.now();
    try {
      const detail = await fn();
      const sec = ((Date.now() - t0) / 1000).toFixed(1);
      console.log(`PASS (${sec}s)${detail ? ` — ${detail}` : ''}`);
      results.push({ num, name, passed: true, detail });
    } catch (err) {
      const sec = ((Date.now() - t0) / 1000).toFixed(1);
      console.log(`FAIL (${sec}s)`);
      console.error(`    ${err instanceof Error ? err.stack || err.message : String(err)}`);
      results.push({ num, name, passed: false, error: err instanceof Error ? err.message : String(err) });
      throw err;
    }
  }

  try {
    console.log(`\nPhase 1 E2E Victory Suite [${mode === 'dev' ? 'Dev StrictMode' : 'Production Preview'}] @ ${server.url}`);

    // Scenario 1: First-time Level 1 organic completion (StrictMode)
    await runScenario(1, 'First-time Level 1 organic completion (StrictMode)', async () => {
      const { context, page, pageErrors } = await createCleanPage(browser, server.url);
      try {
        await startCampaignFromHome(page);
        const res = await playCurrentLevelOrganically(page, {
          speed: 2,
          onZeroTilesWithoutVictoryScreenshot: 'phase1-c1-before-missing-victory.png',
        });
        assert.equal(res.outcome, 'victory', `Expected victory, got ${res.outcome}`);
        assert.equal(res.finalHarvestTriggeredWithNonEmptyTray, false, 'Final Harvest must not trigger while tray has blocks');

        // Verify visible Victory UI & photograph reveal
        await page.locator('#victory-reveal-heading').waitFor({ state: 'visible', timeout: 5000 });
        const photoLoaded = await page.evaluate(() => {
          const img = document.querySelector('.vr-photo-img');
          return Boolean(img && img.complete && img.naturalWidth > 0);
        });
        assert.equal(photoLoaded, true, 'Victory photograph must be visible and loaded');
        const coinsText = await page.locator('.vr-chip-coins').textContent();
        const popCansText = await page.locator('.vr-chip-popcans').textContent();
        assert.ok(coinsText && /\+\d+/.test(coinsText), `Expected visible coins reward, got: ${coinsText}`);
        assert.ok(popCansText && /\+\d+/.test(popCansText), `Expected visible pop cans reward, got: ${popCansText}`);
        const starsEarned = await page.locator('.vr-star.is-earned').count();
        assert.equal(starsEarned, 3, 'Clean organic Level 1 clear should display 3 earned stars');

        // Verify Continue button unlocks Level 2 and persisted state matches
        const continueText = (await page.locator('.vr-continue-btn').textContent())?.trim() ?? '';
        assert.ok(continueText.includes('Level 2'), `Expected Continue to Level 2, got: ${continueText}`);

        const prog = await readStorageJson(page, PROGRESS_KEY);
        assert.ok(Array.isArray(prog.cleared) && prog.cleared.includes('madison-1'), 'madison-1 must be in cleared[]');
        assert.ok(prog.claimedMilestones.includes('first:madison-1'), 'First-clear milestone must be claimed');
        assert.ok(prog.claimedMilestones.includes('star3:madison-1'), '3-star milestone must be claimed');

        const meta = await readStorageJson(page, META_KEY);
        assert.ok(meta && meta.weeklyRoadTrip.levelsCompleted >= 1, 'Weekly Road Trip should advance after Level 1 clear');
        assert.ok(
          meta.dailyMissions.missions.some((m) => m.progress > 0),
          'At least one Daily Mission should advance after Level 1 clear',
        );

        const committed = await readStorageJson(page, COMMITTED_VICTORIES_KEY);
        assert.ok(Array.isArray(committed) && committed.length === 1, 'Exactly 1 victory commit recorded');
        assert.equal(pageErrors.length, 0, `Unexpected page errors: ${pageErrors.join('; ')}`);

        await saveScreenshot(page, 'phase1-s1-lv1-victory.png');
        return `${res.moves} moves, 3★, Level 2 unlocked`;
      } finally {
        await context.close();
      }
    });

    // Scenario 2: Level 1 replay organic completion (no duplicate first-clear rewards)
    await runScenario(2, 'Level 1 replay organic completion (no duplicate first-clear rewards)', async () => {
      const { context, page } = await createCleanPage(browser, server.url);
      try {
        await startCampaignFromHome(page);
        const first = await playCurrentLevelOrganically(page, { speed: 2 });
        assert.equal(first.outcome, 'victory');
        await continueFromVictory(page);

        // Return Home via Pause -> Home before replaying Level 1 from Map tab
        while (await handleInGameOverlays(page)) {
          await page.waitForTimeout(100);
        }
        await page.locator('.hud button[aria-label="Pause"]').click();
        await page.locator('.sheet-actions button:has-text("Home")').click();
        await page.waitForTimeout(250);

        const beforeReplay = await readStorageJson(page, PROGRESS_KEY);
        await replayCampaignLevelFromMap(page, 1);
        const replay = await playCurrentLevelOrganically(page, { speed: 2 });
        assert.equal(replay.outcome, 'victory', 'Replay VictoryReveal must render');
        await page.locator('#victory-reveal-heading').waitFor({ state: 'visible', timeout: 5000 });

        const afterReplay = await readStorageJson(page, PROGRESS_KEY);
        const firstMilestones = afterReplay.claimedMilestones.filter((m) => m === 'first:madison-1');
        assert.equal(firstMilestones.length, 1, 'first:madison-1 must never be duplicated');
        assert.deepEqual(afterReplay.cleared, ['madison-1'], 'cleared[] must remain only madison-1');
        const coinDelta = afterReplay.coins - beforeReplay.coins;
        // Replay clean harvest awards only 8 clean bonus coins (never 20+ first-clear coins)
        assert.ok(coinDelta <= 8, `Replay must not award first-clear coins (delta=${coinDelta})`);
        return `replay coinDelta=+${coinDelta} (no duplicate first-clear)`;
      } finally {
        await context.close();
      }
    });

    // Scenario 3: Normal completion without Final Harvest (plus guard check on non-trivial choices)
    await runScenario(3, 'Normal completion without Final Harvest', async () => {
      const { context, page } = await createCleanPage(browser, server.url);
      try {
        await seedCampaignProgress(page, server.url, 9);
        await startCampaignFromHome(page);
        const res = await playCurrentLevelOrganically(page, {
          speed: 2,
          useCombineWhenOneColorLeft: true,
        });
        assert.equal(res.outcome, 'victory');
        assert.equal(res.usedCombine, true, 'Harvest All should clear the final color before Final Harvest');
        assert.equal(res.finalHarvestTriggeredWithNonEmptyTray, false, 'Final Harvest must not trigger while tray has blocks');
        assert.equal(res.sawFinalHarvest, false, 'Completion via Harvest All with blocks remaining must finish without Final Harvest');
        return `usedCombine=${res.usedCombine}, sawFinalHarvest=${res.sawFinalHarvest}`;
      } finally {
        await context.close();
      }
    });

    // Scenario 4: Final Harvest organic completion
    await runScenario(4, 'Final Harvest organic completion', async () => {
      const { context, page } = await createCleanPage(browser, server.url);
      try {
        await seedCampaignProgress(page, server.url, 2);
        await startCampaignFromHome(page);
        const res = await playCurrentLevelOrganically(page, { speed: 2 });
        assert.equal(res.outcome, 'victory');
        assert.equal(res.finalHarvestTriggeredWithNonEmptyTray, false, 'Final Harvest must only start once tray is empty');
        assert.equal(res.sawFinalHarvest, true, 'Final Harvest banner must appear on normal organic tail');
        await saveScreenshot(page, 'phase1-s4-final-harvest-victory.png');
        return `sawFinalHarvest=${res.sawFinalHarvest}`;
      } finally {
        await context.close();
      }
    });

    // Scenario 5: 1x speed completion and 2x speed completion
    await runScenario(5, '1x speed completion and 2x speed completion', async () => {
      const { context, page } = await createCleanPage(browser, server.url);
      try {
        await seedCampaignProgress(page, server.url, 2);
        await startCampaignFromHome(page);
        const run1x = await playCurrentLevelOrganically(page, { speed: 1 });
        assert.equal(run1x.outcome, 'victory');
        await continueFromVictory(page);

        // Replay Level 2 at 2x speed
        while (await handleInGameOverlays(page)) {
          await page.waitForTimeout(100);
        }
        await page.locator('.hud button[aria-label="Pause"]').click();
        await page.locator('.sheet-actions button:has-text("Home")').click();
        await page.waitForTimeout(250);
        await replayCampaignLevelFromMap(page, 2);
        const before2x = await readStorageJson(page, PROGRESS_KEY);
        const run2x = await playCurrentLevelOrganically(page, { speed: 2 });
        assert.equal(run2x.outcome, 'victory');
        const after2x = await readStorageJson(page, PROGRESS_KEY);
        assert.ok(after2x.speedBoostMs < before2x.speedBoostMs, '2x speed run should consume speedBoostMs');
        return `1x=${(run1x.elapsedWallMs / 1000).toFixed(1)}s, 2x=${(run2x.elapsedWallMs / 1000).toFixed(1)}s`;
      } finally {
        await context.close();
      }
    });

    // Scenario 6: Booster-assisted completion (Lv 3 Picnic Basket unlock + use)
    await runScenario(6, 'Booster-assisted completion (Lv 3 Picnic Basket)', async () => {
      const { context, page } = await createCleanPage(browser, server.url);
      try {
        await seedCampaignProgress(page, server.url, 3);
        await startCampaignFromHome(page);
        const res = await playCurrentLevelOrganically(page, {
          speed: 2,
          usePicnicBasket: true,
        });
        assert.equal(res.outcome, 'victory');
        assert.equal(res.usedPicnic, true, 'Picnic Basket booster should be activated');
        const badgeText = await page.locator('.vr-stats-pills').textContent();
        assert.ok(badgeText && /Booster used\s*·\s*2★/.test(badgeText), `Expected 2★ booster badge, got: ${badgeText}`);
        const continueText = (await page.locator('.vr-continue-btn').textContent())?.trim() ?? '';
        assert.ok(continueText.includes('Level 4'), `Expected Continue to Level 4, got: ${continueText}`);
        const prog = await readStorageJson(page, PROGRESS_KEY);
        assert.ok(prog.cleared.includes('madison-3'), 'madison-3 must be in cleared[]');
        await saveScreenshot(page, 'phase1-s6-booster-victory.png');
        return 'Picnic Basket 6th slot -> 2★ Victory, Lv 4 unlocked';
      } finally {
        await context.close();
      }
    });

    // Scenario 7: Refresh immediately following Victory completion
    await runScenario(7, 'Refresh immediately following Victory completion', async () => {
      const { context, page } = await createCleanPage(browser, server.url);
      try {
        await startCampaignFromHome(page);
        const res = await playCurrentLevelOrganically(page, { speed: 2 });
        assert.equal(res.outcome, 'victory');
        const beforeReload = await readStorageJson(page, PROGRESS_KEY);

        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.locator('.play-button').waitFor({ state: 'visible', timeout: 10_000 });
        const playBtnText = (await page.locator('.play-button').textContent())?.trim() ?? '';
        assert.ok(playBtnText.includes('Level 2'), `Expected Play button to show Level 2 after reload, got: ${playBtnText}`);

        const afterReload = await readStorageJson(page, PROGRESS_KEY);
        assert.ok(afterReload.cleared.includes('madison-1'), 'madison-1 must remain cleared after reload');
        assert.equal(afterReload.coins, beforeReload.coins, 'Reload must not duplicate or lose coins');
        assert.equal(afterReload.popCans, beforeReload.popCans, 'Reload must not duplicate or lose popCans');
        const activeRun = await readStorageJson(page, ACTIVE_RUN_KEY);
        assert.equal(activeRun, null, 'Completed run checkpoint should be cleared');
        return 'Level 2 preserved across immediate reload, exact rewards';
      } finally {
        await context.close();
      }
    });

    // Scenario 8: Offline completion
    await runScenario(8, 'Offline completion', async () => {
      const { context, page } = await createCleanPage(browser, server.url);
      try {
        await startCampaignFromHome(page);
        await handleInGameOverlays(page);
        await context.setOffline(true);
        const res = await playCurrentLevelOrganically(page, { speed: 2 });
        assert.equal(res.outcome, 'victory', 'Offline completion must render Victory');
        await page.locator('#victory-reveal-heading').waitFor({ state: 'visible', timeout: 5000 });
        const continueText = (await page.locator('.vr-continue-btn').textContent())?.trim() ?? '';
        assert.ok(continueText.includes('Level 2'), `Expected Continue to Level 2, got: ${continueText}`);
        const prog = await readStorageJson(page, PROGRESS_KEY);
        assert.ok(prog.cleared.includes('madison-1'), 'Offline completion must commit madison-1 locally');
        await context.setOffline(false);
        return 'Victory & local unlock committed cleanly while offline';
      } finally {
        await context.close();
      }
    });

    // Scenario 9: Failed photograph loading fallback
    await runScenario(9, 'Failed photograph loading fallback', async () => {
      const { context, page } = await createCleanPage(browser, server.url);
      try {
        await page.route('**/postcards/**', (route) => route.abort('failed'));
        await startCampaignFromHome(page);
        const res = await playCurrentLevelOrganically(page, { speed: 2 });
        assert.equal(res.outcome, 'victory', 'Victory must render even when postcard image fails to load');
        await page.locator('#victory-reveal-heading').waitFor({ state: 'visible', timeout: 5000 });
        await page.waitForTimeout(400);
        const hasFallbackSvg = await page.evaluate(() => {
          const frame = document.querySelector('.vr-photo-frame');
          if (!frame) return false;
          const img = frame.querySelector('.vr-photo-img');
          const svg = frame.querySelector('svg');
          return !img && Boolean(svg);
        });
        assert.equal(hasFallbackSvg, true, 'Postcard fallback artwork SVG should render when photo fails');
        await saveScreenshot(page, 'phase1-s9-failed-photo-fallback.png');
        return 'Fallback SVG rendered inside VictoryReveal cleanly';
      } finally {
        await context.close();
      }
    });

    // Scenario 10: Continuing from Victory into Level 2 -> unlocking Level 3 -> completing Level 3
    await runScenario(10, 'Continue Level 1 -> Level 2 -> Level 3 (unlockedLevel === 4)', async () => {
      const { context, page } = await createCleanPage(browser, server.url);
      try {
        await startCampaignFromHome(page);
        const r1 = await playCurrentLevelOrganically(page, { speed: 2 });
        assert.equal(r1.outcome, 'victory');
        await continueFromVictory(page);

        const r2 = await playCurrentLevelOrganically(page, { speed: 2 });
        assert.equal(r2.outcome, 'victory');
        await continueFromVictory(page);

        // On Level 3, dismiss Booster Unlock (if shown) without spending the booster
        let r3 = await playCurrentLevelOrganically(page, { speed: 2, usePicnicBasket: false });
        if (r3.outcome !== 'victory') {
          // If pre-Phase-4 Lv3 jammed on a tight queue, retry cleanly once via Try Again
          await page.locator('.failed-btn-primary').click();
          r3 = await playCurrentLevelOrganically(page, { speed: 2, usePicnicBasket: false });
        }
        assert.equal(r3.outcome, 'victory');

        const continueText = (await page.locator('.vr-continue-btn').textContent())?.trim() ?? '';
        assert.ok(continueText.includes('Level 4'), `Expected Continue to Level 4, got: ${continueText}`);
        const prog = await readStorageJson(page, PROGRESS_KEY);
        assert.ok(
          prog.cleared.includes('madison-1') &&
            prog.cleared.includes('madison-2') &&
            prog.cleared.includes('madison-3'),
          'Levels 1-3 keys must be in cleared[]',
        );
        return 'Levels 1->2->3 cleared organically, unlockedLevel=4';
      } finally {
        await context.close();
      }
    });

    // Scenario 11: Actual county finale completion (Level 10 organic final moves)
    await runScenario(11, 'County Finale organic completion (Level 10)', async () => {
      const { context, page } = await createCleanPage(browser, server.url);
      try {
        await seedCampaignProgress(page, server.url, 10);
        await startCampaignFromHome(page);
        const res = await playCurrentLevelOrganically(page, { speed: 2, maxDurationMs: 420_000 });
        assert.equal(res.outcome, 'victory', `Level 10 finale must complete, got ${res.outcome}`);
        await page.locator('.county-finale-showcase').waitFor({ state: 'visible', timeout: 5000 });
        const finaleTitle = (await page.locator('.cf-title').textContent())?.trim() ?? '';
        assert.ok(finaleTitle.includes('Madison County Complete!'), `Unexpected finale title: ${finaleTitle}`);
        const continueText = (await page.locator('.vr-continue-btn').textContent())?.trim() ?? '';
        assert.ok(
          continueText.includes('Level 11') || continueText.includes('Warren'),
          `Expected Level 11 / Warren County unlock, got: ${continueText}`,
        );
        const prog = await readStorageJson(page, PROGRESS_KEY);
        assert.ok(prog.cleared.includes('madison-10'), 'madison-10 must be in cleared[]');
        assert.ok(prog.claimedMilestones.includes('county:0'), 'County 0 finale milestone must be claimed');
        await saveScreenshot(page, 'phase1-s11-county-finale.png');
        return `${finaleTitle}, Level 11 unlocked`;
      } finally {
        await context.close();
      }
    });

    return results;
  } finally {
    await browser.close();
    await server.close();
  }
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('phase1-victory.mjs')) {
  const scenarioArg = process.argv.find((a) => a.startsWith('--scenario='));
  const scenariosArg = process.argv.find((a) => a.startsWith('--scenarios='));
  const modeArg = process.argv.find((a) => a.startsWith('--mode='));
  const onlyScenario = scenarioArg ? Number(scenarioArg.split('=')[1]) : null;
  const scenarios = scenariosArg
    ? scenariosArg
        .split('=')[1]
        .split(',')
        .map((n) => Number(n.trim()))
        .filter((n) => Number.isFinite(n))
    : null;
  const mode = modeArg ? modeArg.split('=')[1] : 'dev';
  runPhase1Suite({ mode, onlyScenario, scenarios }).catch((err) => {
    console.error('Phase 1 E2E suite failed:', err);
    process.exitCode = 1;
  });
}
