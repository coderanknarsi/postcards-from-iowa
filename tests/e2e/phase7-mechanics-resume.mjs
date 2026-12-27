import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ACTIVE_RUN_KEY,
  PROGRESS_KEY,
  ROOT_DIR,
  handleInGameOverlays,
  launchBrowser,
  readStorageJson,
  saveScreenshot,
  setHudSpeed,
  startCampaignFromHome,
  startViteServer,
  tapElement,
  writeStorageJson,
} from './helpers.mjs';

function loadCampaignKeys() {
  const auditPath = path.join(ROOT_DIR, 'reports', 'level-audit.json');
  const raw = JSON.parse(fs.readFileSync(auditPath, 'utf8'));
  return raw.levels.map((l) => l.key);
}

const ALL_KEYS = loadCampaignKeys();

async function seedCampaignUpTo(page, baseUrl, targetLevelId, { omitSeen = [] } = {}) {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });
  const baseProg = await readStorageJson(page, PROGRESS_KEY);

  const cleared = ALL_KEYS.slice(0, targetLevelId - 1);
  const stars = {};
  const bestTimes = {};
  const bestScores = {};
  const claimedMilestones = [];
  for (const key of cleared) {
    stars[key] = 3;
    bestTimes[key] = 35;
    bestScores[key] = 3500;
    claimedMilestones.push(`first:${key}`, `star3:${key}`);
  }

  const allSeen = [
    'welcome-intro',
    'ftue-lv1',
    'ftue-lv2',
    'ftue-lv3',
    'ftue-lv4',
    'ftue-lv5',
    'booster-extraSlot',
    'booster-pickUp',
    'booster-shuffle',
    'booster-combine',
    'hidden-box',
    'key-lock',
    'frozen-tile',
  ].filter((id) => !omitSeen.includes(id));

  await writeStorageJson(page, PROGRESS_KEY, {
    ...(baseProg ?? {}),
    cleared,
    coins: 500,
    popCans: cleared.length * 10,
    stars,
    bestTimes,
    bestScores,
    claimedMilestones,
    seenFeatures: allSeen,
    speedBoostMs: 15 * 60 * 1000,
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
}

function parseHudTilesAria(ariaLabel) {
  const frozenMatch = /(\d+) hits remaining \((\d+) tiles, (\d+) frozen\)/.exec(ariaLabel || '');
  if (frozenMatch) {
    return {
      units: Number(frozenMatch[1]),
      tiles: Number(frozenMatch[2]),
      frozen: Number(frozenMatch[3]),
    };
  }
  const normalMatch = /(\d+) tiles remaining/.exec(ariaLabel || '');
  if (normalMatch) {
    const n = Number(normalMatch[1]);
    return { units: n, tiles: n, frozen: 0 };
  }
  return null;
}

export async function runPhase7MechanicsAndResumeSuite({ mode = 'dev' } = {}) {
  const server = await startViteServer({ mode });
  const browser = await launchBrowser();

  try {
    console.log(`\nPhase 7 Mechanics & Resume E2E [${mode === 'dev' ? 'Dev StrictMode' : 'Production Preview'}] @ ${server.url}`);

    // -------------------------------------------------------------------------
    // 1. Failure & Retry (Out of Slots -> Rescue -> Decline -> Failed -> Retry & Sweet Corn deferral)
    // -------------------------------------------------------------------------
    {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page = await context.newPage();
      try {
        await seedCampaignUpTo(page, server.url, 4);
        await startCampaignFromHome(page);
        while (await handleInGameOverlays(page, { dismissFtue: true, dismissMechanicTips: true })) {
          await page.waitForTimeout(100);
        }
        await setHudSpeed(page, 2);

        const initialDiesel = (await readStorageJson(page, PROGRESS_KEY))?.diesel;

        // Deliberately pick non-reachable blocks first (or largest blocks) to jam all 5 holding slots
        let jammed = false;
        for (let step = 0; step < 30; step += 1) {
          if ((await page.locator('#jam-title').count()) > 0 && (await page.locator('#jam-title').isVisible())) {
            jammed = true;
            break;
          }
          const idx = await page.evaluate(() => {
            const blocks = Array.from(document.querySelectorAll('.tray-block.row-0')).map((el, i) => ({
              i,
              selectable:
                el.classList.contains('is-selectable') &&
                !el.classList.contains('is-locked') &&
                el.getAttribute('aria-disabled') !== 'true',
              reachable: Boolean(el.querySelector('.cube.cube-reachable')),
              count: Number(el.querySelector('.cube-number')?.textContent?.trim() || '0'),
            }));
            const valid = blocks.filter((b) => b.selectable);
            if (valid.length === 0) return -1;
            const nonReachable = valid.filter((b) => !b.reachable);
            const pool = nonReachable.length > 0 ? nonReachable : valid;
            pool.sort((a, b) => b.count - a.count);
            return pool[0].i;
          });
          if (idx >= 0) {
            await tapElement(page, page.locator('.tray-block.row-0').nth(idx), 4000);
          }
          await page.waitForTimeout(250);
        }

        await page.locator('#jam-title').waitFor({ state: 'visible', timeout: 8000 });
        assert.equal(jammed || (await page.locator('#jam-title').isVisible()), true, 'Expected Out of Slots rescue modal');
        await saveScreenshot(page, 'phase7-rescue-out-of-slots.png');

        // Sweet Corn must NOT be deducted before player chooses Try Again / Return to Home
        const dieselAtRescue = (await readStorageJson(page, PROGRESS_KEY))?.diesel;
        assert.equal(dieselAtRescue, initialDiesel, 'Sweet Corn must not be spent before confirming give-up/retry');

        await tapElement(page, page.locator('.rescue-sheet .sheet-close'), 4000);
        await page.locator('#failed-title').waitFor({ state: 'visible', timeout: 5000 });
        const diagnosis = (await page.locator('.failed-diagnosis').textContent())?.trim() ?? '';
        assert.ok(diagnosis.length > 10, `Expected warm deadlock diagnosis, got: "${diagnosis}"`);
        await saveScreenshot(page, 'phase7-failed-diagnosis.png');

        const dieselBeforeRetry = (await readStorageJson(page, PROGRESS_KEY))?.diesel;
        assert.equal(dieselBeforeRetry, initialDiesel, 'Sweet Corn must remain intact until Retry is clicked');

        await tapElement(page, page.locator('.failed-btn-primary'), 5000);
        await page.locator('#failed-title').waitFor({ state: 'hidden', timeout: 5000 });
        await page.waitForTimeout(300);

        const slotsAfterRetry = await page.locator('.slots .slot-button').count();
        assert.equal(slotsAfterRetry, 0, 'Retry must clear holding slots cleanly');
        const dieselAfterRetry = (await readStorageJson(page, PROGRESS_KEY))?.diesel;
        assert.equal(dieselAfterRetry, initialDiesel - 1, 'Retry must deduct exactly 1 Sweet Corn');
        console.log('  [PASS] Failure & Retry: Out-of-Slots -> diagnosis -> Try Again restarts cleanly (-1 Sweet Corn deferred)');
      } finally {
        await context.close();
      }
    }

    // -------------------------------------------------------------------------
    // 2. Mid-Level Refresh Resume (anti-rollback via active-run:v1)
    // -------------------------------------------------------------------------
    {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page = await context.newPage();
      try {
        await seedCampaignUpTo(page, server.url, 2);
        await startCampaignFromHome(page);
        while (await handleInGameOverlays(page, { dismissFtue: true, dismissMechanicTips: true })) {
          await page.waitForTimeout(100);
        }

        const initialHud = parseHudTilesAria(await page.locator('.hud-tiles').getAttribute('aria-label'));
        assert.ok(initialHud && initialHud.units > 0);

        // Make 3 real moves and let collectors clear tiles
        for (let m = 0; m < 3; m += 1) {
          const idx = await page.evaluate(() => {
            const list = Array.from(document.querySelectorAll('.tray-block.row-0'));
            const rIdx = list.findIndex(
              (el) =>
                el.classList.contains('is-selectable') &&
                !el.classList.contains('is-locked') &&
                Boolean(el.querySelector('.cube.cube-reachable')),
            );
            return rIdx >= 0 ? rIdx : 0;
          });
          await tapElement(page, page.locator('.tray-block.row-0').nth(idx), 4000);
          await page.waitForTimeout(500);
        }
        await page.waitForTimeout(2000);

        const beforeReloadHud = parseHudTilesAria(await page.locator('.hud-tiles').getAttribute('aria-label'));
        const beforeTrayCount = await page.locator('.tray-block').count();
        const activeRun = await readStorageJson(page, ACTIVE_RUN_KEY);
        assert.ok(activeRun && activeRun.status === 'active', 'Expected active-run:v1 checkpoint to persist mid-level');
        assert.ok(beforeReloadHud.units < initialHud.units, 'Expected tiles to be collected before reload');
        await saveScreenshot(page, 'phase7-before-reload.png');

        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.locator('.hud').waitFor({ state: 'visible', timeout: 8000 });
        await page.waitForTimeout(400);

        const afterReloadHud = parseHudTilesAria(await page.locator('.hud-tiles').getAttribute('aria-label'));
        const afterTrayCount = await page.locator('.tray-block').count();
        assert.ok(
          afterReloadHud.units <= beforeReloadHud.units && afterReloadHud.units < initialHud.units,
          `Mid-level refresh must resume progress without rollback (initial=${initialHud.units}, before=${beforeReloadHud.units}, after=${afterReloadHud.units})`,
        );
        assert.ok(afterTrayCount <= beforeTrayCount, 'Resumed tray must not reset to full initial queue');
        await saveScreenshot(page, 'phase7-after-reload-resume.png');
        console.log(`  [PASS] Mid-Level Refresh Resume: initial=${initialHud.units} -> before=${beforeReloadHud.units} -> resumed=${afterReloadHud.units}`);
      } finally {
        await context.close();
      }
    }

    // -------------------------------------------------------------------------
    // 3. Mystery Basket (Lv 23): `?` basket uncovered to row 0 flips & reveals color/number
    // -------------------------------------------------------------------------
    {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page = await context.newPage();
      try {
        await seedCampaignUpTo(page, server.url, 23, { omitSeen: ['hidden-box'] });
        await startCampaignFromHome(page);
        while (await handleInGameOverlays(page, { dismissFtue: true, dismissMechanicTips: false })) {
          await page.waitForTimeout(100);
        }
        await page.locator('.tier-intro').waitFor({ state: 'hidden', timeout: 4000 }).catch(() => {});
        await page.waitForTimeout(300);

        const mysteryTip = page.locator('.mechanic-tip-banner[data-mechanic-tip="hidden-box"]');
        await mysteryTip.waitFor({ state: 'visible', timeout: 5000 });
        const mysteryCountBefore = await page.locator('.tray-block .cube.cube-mystery').count();
        assert.ok(mysteryCountBefore >= 1, `Expected Mystery Baskets on Lv 23, found ${mysteryCountBefore}`);
        await saveScreenshot(page, 'phase7-mystery-basket-before.png');

        // Dismiss tip and uncover a column whose row-1 block is a Mystery Basket
        await tapElement(page, mysteryTip.locator('.ftue-guide-dismiss'), 4000);

        const targetColFrontIdx = await page.evaluate(() => {
          const cols = Array.from(document.querySelectorAll('.tray-column'));
          const colIdx = cols.findIndex((col) => {
            const blocks = col.querySelectorAll('.tray-block');
            return blocks.length >= 2 && Boolean(blocks[1].querySelector('.cube.cube-mystery'));
          });
          return colIdx;
        });
        assert.ok(targetColFrontIdx >= 0, 'Expected a column with a row-1 Mystery Basket on Lv 23');

        const frontInCol = page.locator('.tray-column').nth(targetColFrontIdx).locator('.tray-block.row-0');
        await tapElement(page, frontInCol, 4000);
        await page.waitForTimeout(450);

        const newRow0IsMystery = await page
          .locator('.tray-column')
          .nth(targetColFrontIdx)
          .locator('.tray-block.row-0 .cube.cube-mystery')
          .count();
        assert.equal(newRow0IsMystery, 0, 'Uncovered Mystery Basket moving to row-0 must reveal its color & number');
        const mysteryCountAfter = await page.locator('.tray-block .cube.cube-mystery').count();
        assert.ok(mysteryCountAfter < mysteryCountBefore, 'Total mystery count should decrease after reveal');
        await saveScreenshot(page, 'phase7-mystery-basket-revealed.png');
        console.log(`  [PASS] Mystery Basket (Lv 23): mystery count ${mysteryCountBefore} -> ${mysteryCountAfter}, revealed on row-0`);
      } finally {
        await context.close();
      }
    }

    // -------------------------------------------------------------------------
    // 4. Key & Lock (Lv 43): locked basket toast/pulse + board key collection unlocks basket
    // -------------------------------------------------------------------------
    {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page = await context.newPage();
      try {
        await seedCampaignUpTo(page, server.url, 43, { omitSeen: ['key-lock'] });
        await startCampaignFromHome(page);
        while (await handleInGameOverlays(page, { dismissFtue: true, dismissMechanicTips: false })) {
          await page.waitForTimeout(100);
        }
        await page.locator('.tier-intro').waitFor({ state: 'hidden', timeout: 4000 }).catch(() => {});
        await page.waitForTimeout(300);

        const keyTip = page.locator('.mechanic-tip-banner[data-mechanic-tip="key-lock"]');
        await keyTip.waitFor({ state: 'visible', timeout: 5000 });
        const lockedBefore = await page.locator('.tray-block.is-locked .cube.cube-key-locked').count();
        assert.ok(lockedBefore >= 1, `Expected key-locked basket on Lv 43, found ${lockedBefore}`);

        // Tap locked basket to verify helpful toast feedback
        await tapElement(page, page.locator('.tray-block.is-locked').first(), 4000);
        await page.locator('.toast').waitFor({ state: 'visible', timeout: 4000 });
        const toastText = (await page.locator('.toast').textContent())?.trim() ?? '';
        assert.ok(/locked|key/i.test(toastText), `Expected key-lock toast, got: ${toastText}`);
        await saveScreenshot(page, 'phase7-key-lock-locked.png');

        await tapElement(page, keyTip.locator('.ftue-guide-dismiss'), 4000);
        await setHudSpeed(page, 2);

        // Play organically until the matching key is collected on the board & locked basket unlocks
        let unlocked = false;
        for (let step = 0; step < 180; step += 1) {
          const lockedNow = await page.locator('.tray-block.is-locked .cube.cube-key-locked').count();
          if (lockedNow < lockedBefore) {
            unlocked = true;
            break;
          }
          const idx = await page.evaluate(() => {
            const slotsEl = document.querySelector('.slots');
            const cap = Number(slotsEl?.getAttribute('data-slots') || 5);
            const occ = document.querySelectorAll('.slots .slot-button').length;
            const free = cap - occ;
            if (free <= 0) return -1;
            const blocks = Array.from(document.querySelectorAll('.tray-block.row-0')).map((el, i) => ({
              i,
              selectable:
                el.classList.contains('is-selectable') &&
                !el.classList.contains('is-locked') &&
                el.getAttribute('aria-disabled') !== 'true',
              reachable: Boolean(el.querySelector('.cube.cube-reachable')),
              count: Number(el.querySelector('.cube-number')?.textContent?.trim() || '999'),
            }));
            const reach = blocks.filter((b) => b.selectable && b.reachable);
            if (reach.length > 0) {
              reach.sort((a, b) => a.count - b.count);
              return reach[0].i;
            }
            const cand = blocks.filter((b) => b.selectable);
            if (cand.length > 0 && free >= 2) {
              cand.sort((a, b) => a.count - b.count);
              return cand[0].i;
            }
            return -1;
          });
          if (idx >= 0) {
            await tapElement(page, page.locator('.tray-block.row-0').nth(idx), 4000);
          }
          await page.waitForTimeout(260);
        }

        assert.equal(unlocked, true, 'Collecting matching board key organically must unlock the key-locked basket');
        await saveScreenshot(page, 'phase7-key-lock-unlocked.png');
        console.log(`  [PASS] Key & Lock (Lv 43): key-locked basket unlocked organically (${lockedBefore} -> 0)`);
      } finally {
        await context.close();
      }
    }

    // -------------------------------------------------------------------------
    // 5. Frozen Tile (Lv 63): 2-hit frost crack reduces frozen count & auto-dismisses tip
    // -------------------------------------------------------------------------
    {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page = await context.newPage();
      try {
        await seedCampaignUpTo(page, server.url, 63, { omitSeen: ['frozen-tile'] });
        await startCampaignFromHome(page);
        while (await handleInGameOverlays(page, { dismissFtue: true, dismissMechanicTips: false })) {
          await page.waitForTimeout(100);
        }
        await page.locator('.tier-intro').waitFor({ state: 'hidden', timeout: 4000 }).catch(() => {});
        await page.waitForTimeout(300);

        const frozenTip = page.locator('.mechanic-tip-banner[data-mechanic-tip="frozen-tile"]');
        await frozenTip.waitFor({ state: 'visible', timeout: 5000 });
        const initialHud = parseHudTilesAria(await page.locator('.hud-tiles').getAttribute('aria-label'));
        assert.ok(initialHud && initialHud.frozen > 0, `Expected frozen tiles on Lv 63, got: ${JSON.stringify(initialHud)}`);
        assert.ok(initialHud.units > initialHud.tiles, 'Total work units must exceed tile count when 2-hit frozen tiles exist');
        await saveScreenshot(page, 'phase7-frozen-before.png');

        await setHudSpeed(page, 2);

        let cracked = false;
        let lastHud = initialHud;
        for (let step = 0; step < 30; step += 1) {
          const curHud = parseHudTilesAria(await page.locator('.hud-tiles').getAttribute('aria-label'));
          if (curHud && curHud.frozen < initialHud.frozen) {
            lastHud = curHud;
            cracked = true;
            break;
          }
          const idx = await page.evaluate(() => {
            const slotsEl = document.querySelector('.slots');
            const cap = Number(slotsEl?.getAttribute('data-slots') || 5);
            const occ = document.querySelectorAll('.slots .slot-button').length;
            if (cap - occ <= 0) return -1;
            const blocks = Array.from(document.querySelectorAll('.tray-block.row-0')).map((el, i) => ({
              i,
              selectable:
                el.classList.contains('is-selectable') &&
                !el.classList.contains('is-locked') &&
                el.getAttribute('aria-disabled') !== 'true',
              reachable: Boolean(el.querySelector('.cube.cube-reachable')),
            }));
            const r = blocks.find((b) => b.selectable && b.reachable);
            return r ? r.i : (blocks.find((b) => b.selectable)?.i ?? -1);
          });
          if (idx >= 0) {
            await tapElement(page, page.locator('.tray-block.row-0').nth(idx), 4000);
          }
          await page.waitForTimeout(350);
        }

        assert.equal(cracked, true, 'Expected frozen tile count to decrease as raccoons crack frost');
        const tipAfterCrack = await frozenTip.count();
        assert.equal(tipAfterCrack, 0, 'Frozen Tiles tip must auto-dismiss once first frost cracks');
        await saveScreenshot(page, 'phase7-frozen-cracked.png');
        console.log(`  [PASS] Frozen Tile (Lv 63): frozen ${initialHud.frozen} -> ${lastHud.frozen}, units ${initialHud.units} -> ${lastHud.units}, tip auto-dismissed`);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
    await server.close();
  }
}

if (
  import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` ||
  process.argv[1]?.endsWith('phase7-mechanics-resume.mjs')
) {
  const modeArg = process.argv.find((a) => a.startsWith('--mode='));
  const mode = modeArg ? modeArg.split('=')[1] : 'dev';
  runPhase7MechanicsAndResumeSuite({ mode }).catch((err) => {
    console.error('Phase 7 Mechanics & Resume E2E suite failed:', err);
    process.exitCode = 1;
  });
}
