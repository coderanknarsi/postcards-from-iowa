import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = path.resolve(__dirname, '../..');
export const SCREENSHOT_DIR = path.join(ROOT_DIR, 'reports', 'screenshots');
export const STORAGE_PREFIX = 'postcards-from-the-midwest';
export const PROGRESS_KEY = `${STORAGE_PREFIX}:progress:v1`;
export const COMMITTED_VICTORIES_KEY = `${STORAGE_PREFIX}:committed-victories:v1`;
export const META_KEY = `${STORAGE_PREFIX}:meta-progression:v1`;
export const ACTIVE_RUN_KEY = `${STORAGE_PREFIX}:active-run:v1`;

export function ensureScreenshotDir() {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

export async function saveScreenshot(page, fileName) {
  ensureScreenshotDir();
  const fullPath = path.join(SCREENSHOT_DIR, fileName);
  await page.screenshot({ path: fullPath, fullPage: false });
  return fullPath;
}

async function waitForHttpReady(url, timeoutMs = 25_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server still starting.
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for server at ${url}`);
}

/**
 * Starts Vite (`dev` StrictMode or `preview` production-equivalent) on an explicit port.
 */
export async function startViteServer({ mode = 'dev', port = mode === 'preview' ? 4174 : 4173 } = {}) {
  const viteBin = path.join(ROOT_DIR, 'node_modules', 'vite', 'bin', 'vite.js');
  const args =
    mode === 'preview'
      ? [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort']
      : [viteBin, '--host', '127.0.0.1', '--port', String(port), '--strictPort'];

  const child = spawn(process.execPath, args, {
    cwd: ROOT_DIR,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env },
  });

  let logs = '';
  child.stdout?.on('data', (chunk) => {
    logs += chunk.toString();
  });
  child.stderr?.on('data', (chunk) => {
    logs += chunk.toString();
  });

  const url = `http://127.0.0.1:${port}/`;
  try {
    await waitForHttpReady(url, 30_000);
  } catch (err) {
    child.kill();
    throw new Error(`${err instanceof Error ? err.message : String(err)}\nVite logs:\n${logs}`);
  }

  return {
    url,
    mode,
    close: async () => {
      if (!child.killed) {
        child.kill('SIGTERM');
        await new Promise((r) => setTimeout(r, 250));
        if (!child.killed) child.kill('SIGKILL');
      }
    },
  };
}

export async function launchBrowser() {
  const headless = process.env.PLAYWRIGHT_HEADLESS !== '0';
  return chromium.launch({ headless });
}

export async function readStorageJson(page, key) {
  return page.evaluate((k) => {
    const raw = window.localStorage.getItem(k);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }, key);
}

export async function writeStorageJson(page, key, value) {
  await page.evaluate(
    ([k, v]) => {
      window.localStorage.setItem(k, JSON.stringify(v));
    },
    [key, value],
  );
}

export async function tapElement(page, locator, timeoutMs = 10_000) {
  await locator.waitFor({ state: 'visible', timeout: timeoutMs });
  await locator.scrollIntoViewIfNeeded().catch(() => {});
  const box = await locator.boundingBox();
  if (!box || box.width <= 0 || box.height <= 0) {
    await locator.click({ timeout: timeoutMs });
    return;
  }
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

export async function dismissHomeWelcomeIfPresent(page, timeoutMs = 4000) {
  const welcomeBtn = page.locator('.welcome-start');
  try {
    await welcomeBtn.waitFor({ state: 'visible', timeout: timeoutMs });
    await tapElement(page, welcomeBtn, 3000);
    await welcomeBtn.waitFor({ state: 'hidden', timeout: 3000 });
    return true;
  } catch {
    return false;
  }
}

export async function dismissHomeModalsIfPresent(page, waitMs = 1500) {
  await dismissHomeWelcomeIfPresent(page, waitMs);
  await page.waitForTimeout(400);
  const dailyMailClose = page.locator('.daily-mail-modal .dm-close, .daily-mail-modal .sheet-close');
  if ((await dailyMailClose.count()) > 0 && (await dailyMailClose.first().isVisible())) {
    await tapElement(page, dailyMailClose.first(), 3000);
    await dailyMailClose.first().waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {});
    return true;
  }
  return false;
}

export async function startCampaignFromHome(page) {
  await dismissHomeModalsIfPresent(page, 2500);
  const playBtn = page.locator('.play-button');
  await playBtn.waitFor({ state: 'visible', timeout: 10_000 });
  const label = (await playBtn.textContent())?.trim() ?? '';
  await tapElement(page, playBtn, 10_000);
  // If Daily Mail auto-opened right as we tapped Play, close it and tap Play again.
  await page.waitForTimeout(250);
  const mailClose = page.locator('.daily-mail-modal .dm-close, .daily-mail-modal .sheet-close');
  if ((await mailClose.count()) > 0 && (await mailClose.first().isVisible())) {
    await tapElement(page, mailClose.first(), 3000);
    await page.waitForTimeout(150);
    await tapElement(page, playBtn, 10_000);
  }
  await page.locator('.hud, .county-intro').first().waitFor({ state: 'visible', timeout: 10_000 });
  return label;
}

export async function replayCampaignLevelFromMap(page, levelId) {
  const mapNavBtn = page.locator('.bottom-nav .nav-item:has(.nav-postcards)');
  await mapNavBtn.waitFor({ state: 'visible', timeout: 10_000 });
  await dismissHomeModalsIfPresent(page, 1800);
  await tapElement(page, mapNavBtn, 10_000);
  await page.waitForTimeout(250);
  // If Daily Mail auto-opened right as we tapped Map, close it and tap Map again.
  const mailClose = page.locator('.daily-mail-modal .dm-close, .daily-mail-modal .sheet-close');
  if ((await mailClose.count()) > 0 && (await mailClose.first().isVisible())) {
    await tapElement(page, mailClose.first(), 3000);
    await page.waitForTimeout(150);
    await tapElement(page, mapNavBtn, 10_000);
  }

  const levelBtn = page
    .locator(`.county-lvl-btn[aria-label*="Level ${levelId}:"], .county-lvl-btn[aria-label*="Level ${levelId} "]`)
    .first();
  await tapElement(page, levelBtn, 10_000);
}

export async function setHudSpeed(page, targetSpeed) {
  const speedBtn = page.locator('.hud-speed');
  if ((await speedBtn.count()) === 0) return false;
  const pressed = await speedBtn.getAttribute('aria-pressed');
  const isTwoX = pressed === 'true';
  if ((targetSpeed === 2 && !isTwoX) || (targetSpeed === 1 && isTwoX)) {
    await tapElement(page, speedBtn, 5000);
    await page.waitForTimeout(100);
  }
  return true;
}

/**
 * Dismisses blocking overlays inside a level via real user clicks:
 * CountyIntro (respecting its 500ms tap guard), Booster Unlock, Feature Unlock, FTUE tips, Test Ads.
 */
export async function handleInGameOverlays(page, { dismissFtue = true, dismissMechanicTips = false } = {}) {
  const countyIntro = page.locator('.county-intro');
  if ((await countyIntro.count()) > 0 && (await countyIntro.first().isVisible())) {
    // CountyIntro ignores taps within 500ms of opening (TAP_GUARD_MS).
    await page.waitForTimeout(650);
    if ((await countyIntro.count()) > 0 && (await countyIntro.first().isVisible())) {
      await tapElement(page, countyIntro.first(), 4000);
      await countyIntro.first().waitFor({ state: 'hidden', timeout: 4000 }).catch(() => {});
      return true;
    }
  }

  const boosterTitle = page.locator('#booster-unlock-title');
  if ((await boosterTitle.count()) > 0 && (await boosterTitle.first().isVisible())) {
    const claimBtn = page.locator('.feature-sheet .feature-claim');
    if ((await claimBtn.count()) > 0) {
      await tapElement(page, claimBtn.first(), 4000);
      await page.waitForTimeout(150);
      return true;
    }
  }

  const featureTitle = page.locator('#feature-title');
  if ((await featureTitle.count()) > 0 && (await featureTitle.first().isVisible())) {
    const claimBtn = page.locator('.feature-sheet .feature-claim');
    if ((await claimBtn.count()) > 0) {
      await tapElement(page, claimBtn.first(), 4000);
      await page.waitForTimeout(150);
      return true;
    }
  }

  const testAdBtn = page.locator('.test-ad .chunky-green');
  if ((await testAdBtn.count()) > 0 && (await testAdBtn.first().isVisible())) {
    await tapElement(page, testAdBtn.first(), 4000);
    await page.waitForTimeout(200);
    return true;
  }

  if (dismissFtue) {
    const ftueDismiss = page.locator('.ftue-guide:not(.mechanic-tip-banner) .ftue-guide-dismiss');
    if ((await ftueDismiss.count()) > 0 && (await ftueDismiss.first().isVisible())) {
      await tapElement(page, ftueDismiss.first(), 4000);
      await page.waitForTimeout(100);
      return true;
    }
  }

  if (dismissMechanicTips) {
    const tipDismiss = page.locator('.mechanic-tip-banner .ftue-guide-dismiss');
    if ((await tipDismiss.count()) > 0 && (await tipDismiss.first().isVisible())) {
      await tapElement(page, tipDismiss.first(), 4000);
      await page.waitForTimeout(100);
      return true;
    }
  }

  return false;
}

/**
 * Plays the active level organically via real DOM pointer clicks on `.tray-block` elements,
 * using only visible DOM cues (`.cube-reachable`, `.cube-number`, `.slots`, `.is-hitched`).
 */
export async function playCurrentLevelOrganically(
  page,
  {
    speed = 2,
    usePicnicBasket = false,
    useCombineWhenOneColorLeft = false,
    allowRescue = false,
    maxDurationMs = 360_000,
    onZeroTilesWithoutVictoryScreenshot = 'c1-before-victory-missing.png',
  } = {},
) {
  const startedAt = Date.now();
  let sawFinalHarvest = false;
  let finalHarvestTriggeredWithNonEmptyTray = false;
  let usedPicnic = false;
  let usedCombine = false;
  let speedConfigured = false;
  let waitCycles = 0;
  let zeroTilesSince = null;
  let moves = 0;
  let firstMoveAt = null;

  while (Date.now() - startedAt < maxDurationMs) {
    // 1. Check VictoryReveal
    const victoryHeading = page.locator('#victory-reveal-heading');
    if ((await victoryHeading.count()) > 0 && (await victoryHeading.first().isVisible())) {
      const victoryVisibleAt = Date.now();
      // Fast-forward reveal animation if still priming (like a player tap-to-accelerate)
      const continueBtn = page.locator('.vr-continue-btn');
      if ((await continueBtn.count()) > 0) {
        const isActive = await continueBtn.evaluate((el) => el.classList.contains('is-active'));
        if (!isActive) {
          await page.locator('.vr-overlay').click({ position: { x: 20, y: 20 } }).catch(() => {});
          await page.waitForTimeout(150);
        }
        await page.locator('.vr-continue-btn.is-active').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
      }
      return {
        outcome: 'victory',
        moves,
        elapsedWallMs: victoryVisibleAt - startedAt,
        playFromFirstMoveWallMs: firstMoveAt ? victoryVisibleAt - firstMoveAt : victoryVisibleAt - startedAt,
        sawFinalHarvest,
        finalHarvestTriggeredWithNonEmptyTray,
        usedPicnic,
        usedCombine,
      };
    }

    // 2. Check Rescue / Failure overlays
    const rescueHeading = page.locator('#jam-title');
    if ((await rescueHeading.count()) > 0 && (await rescueHeading.first().isVisible())) {
      if (allowRescue) {
        const coinRevive = page.locator('.rescue-sheet .chunky-orange');
        if ((await coinRevive.count()) > 0 && (await coinRevive.isEnabled())) {
          await coinRevive.click();
          await page.waitForTimeout(250);
          continue;
        }
      }
      const declineBtn = page.locator('.rescue-sheet .sheet-close');
      if ((await declineBtn.count()) > 0) {
        await declineBtn.click();
        await page.waitForTimeout(200);
      }
      return { outcome: 'jammed', moves, elapsedWallMs: Date.now() - startedAt, sawFinalHarvest };
    }

    const failedHeading = page.locator('#failed-title');
    if ((await failedHeading.count()) > 0 && (await failedHeading.first().isVisible())) {
      return { outcome: 'failed', moves, elapsedWallMs: Date.now() - startedAt, sawFinalHarvest };
    }

    // 3. Handle intros/modals
    const handled = await handleInGameOverlays(page, { dismissFtue: true, dismissMechanicTips: false });
    if (handled) continue;

    // 4. Configure desired speed once HUD is visible
    if (!speedConfigured && (await page.locator('.hud-speed').count()) > 0) {
      await setHudSpeed(page, speed);
      speedConfigured = true;
    }

    // 5. Optional Picnic Basket booster usage (e.g., Scenario 6 on Level 3)
    if (usePicnicBasket && !usedPicnic) {
      const picnicBtn = page.locator('.booster[aria-label*="Picnic Basket"]:not(:disabled)');
      if ((await picnicBtn.count()) > 0) {
        await picnicBtn.click();
        await page.waitForTimeout(200);
        const cap = await page.locator('.slots').getAttribute('data-slots');
        assert.equal(cap, '6', 'Picnic Basket booster should expand holding slots to 6');
        usedPicnic = true;
      }
    }

    // 6. Track Final Harvest banner visibility & verify tray is empty when active
    const fhCount = await page.locator('.final-harvest-banner').count();
    if (fhCount > 0 && (await page.locator('.final-harvest-banner').first().isVisible())) {
      sawFinalHarvest = true;
      const trayCount = await page.locator('.tray-block').count();
      if (trayCount > 0) {
        finalHarvestTriggeredWithNonEmptyTray = true;
      }
    }

    // 7. Read visible tray/slot state
    const snapshot = await page.evaluate(() => {
      const hudTilesText = document.querySelector('.hud-tiles')?.textContent?.trim() ?? '';
      const remainingMatch = /^(\d+)/.exec(hudTilesText);
      const remainingUnits = remainingMatch ? Number(remainingMatch[1]) : null;
      const slotsEl = document.querySelector('.slots');
      const slotCapacity = Number(slotsEl?.getAttribute('data-slots') || 5);
      const slotsOccupied = document.querySelectorAll('.slots .slot-button').length;
      const parkedSlots = document.querySelectorAll('.slots .slot-button .cube-zzz').length;
      const frontBlocks = Array.from(document.querySelectorAll('.tray-block.row-0')).map((el, idx) => {
        const selectable =
          el.classList.contains('is-selectable') &&
          !el.classList.contains('is-locked') &&
          el.getAttribute('aria-disabled') !== 'true';
        const reachable = Boolean(el.querySelector('.cube.cube-reachable'));
        const mystery = Boolean(el.querySelector('.cube.cube-mystery'));
        const hitched = el.classList.contains('is-hitched');
        const aria = el.getAttribute('aria-label') || '';
        const bundleMatch = /uses (\d+) slots/.exec(aria);
        const bundleNeed = hitched ? (bundleMatch ? Number(bundleMatch[1]) : 2) : 1;
        const numText = el.querySelector('.cube-number')?.textContent?.trim() ?? '';
        const count = numText ? Number(numText) : 999;
        return { idx, selectable, reachable, mystery, hitched, bundleNeed, count };
      });
      const totalTrayBlocks = document.querySelectorAll('.tray-block').length;
      return { remainingUnits, slotCapacity, slotsOccupied, parkedSlots, frontBlocks, totalTrayBlocks };
    });

    // Optional Harvest All booster (Scenario 3: finish without Final Harvest before final dispatch)
    if (
      useCombineWhenOneColorLeft &&
      !usedCombine &&
      snapshot.remainingUnits !== null &&
      snapshot.remainingUnits > 0 &&
      snapshot.totalTrayBlocks === 1
    ) {
      if (snapshot.slotsOccupied > 0) {
        await page.waitForTimeout(200);
        continue;
      }
      const combineBtn = page.locator('.booster[aria-label*="Porch Broom"]:not(:disabled)');
      const targetBlocks = snapshot.frontBlocks.filter((b) => b.selectable && !b.mystery);
      if ((await combineBtn.count()) > 0 && targetBlocks.length === 1) {
        await tapElement(page, combineBtn, 4000);
        await page.waitForTimeout(150);
        await tapElement(page, page.locator('.tray-block.row-0').nth(targetBlocks[0].idx), 4000);
        usedCombine = true;
        await page.waitForTimeout(250);
        continue;
      }
    }

    // Detect board finished (0 left, 0 slots, 0 tray) without Victory rendering (C1 failure mode)
    if (snapshot.remainingUnits === 0 && snapshot.slotsOccupied === 0 && snapshot.totalTrayBlocks === 0) {
      if (zeroTilesSince === null) {
        zeroTilesSince = Date.now();
      } else if (Date.now() - zeroTilesSince > 6000) {
        if (onZeroTilesWithoutVictoryScreenshot) {
          await saveScreenshot(page, onZeroTilesWithoutVictoryScreenshot);
        }
        return {
          outcome: 'victory_missing_c1',
          moves,
          elapsedWallMs: Date.now() - startedAt,
          sawFinalHarvest,
          finalHarvestTriggeredWithNonEmptyTray,
        };
      }
      await page.waitForTimeout(200);
      continue;
    } else {
      zeroTilesSince = null;
    }

    const freeSlots = snapshot.slotCapacity - snapshot.slotsOccupied;
    const candidates = snapshot.frontBlocks.filter((b) => b.selectable && b.bundleNeed <= freeSlots);
    const reachableCandidates = candidates.filter((b) => b.reachable);

    let chosen = null;
    if (reachableCandidates.length > 0) {
      // Prefer hitched pairs early when testing Porch Broom so the final tray block is a single un-hitched block,
      // otherwise prefer smallest count among reachable blocks (clears quickly and frees holding slots).
      reachableCandidates.sort((a, b) => {
        if (useCombineWhenOneColorLeft && a.hitched !== b.hitched) return a.hitched ? -1 : 1;
        return a.count - b.count;
      });
      chosen = reachableCandidates[0];
      waitCycles = 0;
    } else if (candidates.length > 0) {
      // Wait briefly if collectors are actively flying so exposed colors register before spending a slot.
      if (snapshot.slotsOccupied > 0 && waitCycles < 5) {
        waitCycles += 1;
        await page.waitForTimeout(180);
        continue;
      }
      // Keep at least 1 emergency slot open while slots are still spawning; if every held slot is parked,
      // allow using the final open slot instead of sitting frozen forever.
      const allSlotsParked = snapshot.slotsOccupied > 0 && snapshot.parkedSlots >= snapshot.slotsOccupied;
      if (freeSlots >= 2 || snapshot.slotsOccupied === 0 || (allSlotsParked && waitCycles >= 8)) {
        const nonMystery = candidates.filter((b) => !b.mystery);
        const pool = nonMystery.length > 0 ? nonMystery : candidates;
        pool.sort((a, b) => a.count - b.count);
        chosen = pool[0];
        waitCycles = 0;
      } else {
        waitCycles += 1;
        await page.waitForTimeout(200);
        continue;
      }
    } else {
      await page.waitForTimeout(180);
      continue;
    }

    await tapElement(page, page.locator('.tray-block.row-0').nth(chosen.idx), 5000);
    if (firstMoveAt === null) firstMoveAt = Date.now();
    moves += 1;
    await page.waitForTimeout(120);
  }

  throw new Error(`Timed out after ${maxDurationMs}ms playing level organically (moves=${moves})`);
}

/**
 * Clicks `Continue to Level X` on VictoryReveal (and handles Roadside Snapshot if it appears).
 */
export async function continueFromVictory(page) {
  const continueBtn = page.locator('.vr-continue-btn');
  await continueBtn.waitFor({ state: 'visible', timeout: 10_000 });
  const active = await continueBtn.evaluate((el) => el.classList.contains('is-active'));
  if (!active) {
    await page.locator('.vr-overlay').click({ position: { x: 20, y: 20 } });
    await page.locator('.vr-continue-btn.is-active').waitFor({ state: 'visible', timeout: 5000 });
  }
  await tapElement(page, page.locator('.vr-continue-btn.is-active'), 5000);

  // Optional Roadside Snapshot modal after Continue
  await page.waitForTimeout(300);
  const roadsideContinue = page.locator('.roadside-continue-btn');
  if ((await roadsideContinue.count()) > 0 && (await roadsideContinue.first().isVisible())) {
    await tapElement(page, roadsideContinue.first(), 5000);
  }
}
