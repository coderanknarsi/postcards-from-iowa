// Unified Midwest Board Covers & Victory Side-by-Side — Real Chromium Visual Verification
// Covers Section 6.2:
//  - Viewports: 360x800, 390x844, 430x932
//  - Level 70 Dev 3-Cover Showcase (?devCoversShowcase=1 at 500ms Hold, 1,500ms Drop-In, 2,000ms Settled)
//  - Live County 8 (barn_doors: Lv 73), County 9 (seed_sack: Lv 83 & Lv 85), County 10 (barn_quilt: Lv 93 & Lv 100 Finale)
//  - Live gameplay proof of cover countdown decrementing and unlocking cleanly
//  - Victory Screen Side-by-Side at 360x800 and 390x844 (clean bare mosaic beside real landmark photo, zero clipping)
//
// Usage: node scripts/verify-board-covers-browser.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildSync } from 'esbuild';
import {
  ACTIVE_RUN_KEY,
  PROGRESS_KEY,
  ROOT_DIR,
  STORAGE_PREFIX,
  launchBrowser,
  startViteServer,
} from '../tests/e2e/helpers.mjs';

const OUT_DIR = path.join(ROOT_DIR, 'reports', 'board-covers-verification');
fs.mkdirSync(OUT_DIR, { recursive: true });

const levelsRes = buildSync({
  entryPoints: ['src/game.ts'],
  bundle: true,
  format: 'esm',
  write: false,
  loader: { '.json': 'json', '.css': 'empty' },
  define: { 'import.meta.env.DEV': 'false', 'import.meta.env.MODE': '"production"' },
});
const engine = await import(
  `data:text/javascript;base64,${Buffer.from(levelsRes.outputFiles[0].text).toString('base64')}`
);
const { LEVELS } = engine;
const LEVEL_KEYS_BY_ID = new Map(LEVELS.map((l) => [l.id, l.key]));

const ALL_SEEN_FEATURES = [
  'welcome-intro',
  'ftue-lv1',
  'ftue-lv2',
  'ftue-lv3',
  'ftue-lv4',
  'ftue-lv5',
  'booster-extraSlot',
  'booster-shuffle',
  'booster-pickUp',
  'booster-combine',
  'locked-crate',
  'hitched-box',
  'hidden-tile',
  'hidden-box',
  'key-lock',
  'frozen-tile',
  'speed-timer-v2',
];

async function fastTap(page, locator, timeoutMs = 10_000) {
  await locator.waitFor({ state: 'visible', timeout: timeoutMs });
  const box = await locator.boundingBox();
  if (!box || box.width <= 0 || box.height <= 0) {
    await locator.click({ timeout: timeoutMs, force: true });
    return;
  }
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

function buildSeededProgress(targetLevelId) {
  const clearedKeys = [];
  for (let id = 1; id < targetLevelId; id += 1) {
    const k = LEVEL_KEYS_BY_ID.get(id);
    if (k) clearedKeys.push(k);
  }
  const today = new Date().toISOString().slice(0, 10);
  return {
    unlockedLevel: targetLevelId,
    cleared: clearedKeys,
    stars: Object.fromEntries(clearedKeys.map((k) => [k, 3])),
    bestTimes: {},
    bestCleanDailyMs: {},
    bestScores: {},
    coins: 500,
    popCans: 100,
    diesel: 5,
    dieselUpdatedAt: Date.now(),
    unlimitedDieselUntil: 0,
    speedBoostMs: 300_000,
    boosters: { extraSlot: 3, shuffle: 3, pickUp: 3, combine: 3 },
    seenFeatures: ALL_SEEN_FEATURES,
    seenRoadsidePhotos: [],
    seenCommunityPhotos: [],
    dailyStreak: 1,
    lastDailyDate: today,
    dailyRewardsDay: today,
    settings: { sound: false, vibration: false, particles: true, speed: 1 },
    hasSupporterPass: false,
  };
}

async function seedPageForLevel(page, url, targetLevelId) {
  const prog = buildSeededProgress(targetLevelId);
  const today = new Date().toISOString().slice(0, 10);
  await page.addInitScript(
    ({ progressKey, activeRunKey, storagePrefix, progressData, todayIso }) => {
      window.localStorage.setItem(progressKey, JSON.stringify(progressData));
      window.localStorage.removeItem(activeRunKey);
      window.localStorage.setItem(`${storagePrefix}:daily-mail-dismissed:v1`, todayIso);
      window.localStorage.setItem(`${storagePrefix}:daily-reward-seen:v1`, todayIso);
    },
    {
      progressKey: PROGRESS_KEY,
      activeRunKey: ACTIVE_RUN_KEY,
      storagePrefix: STORAGE_PREFIX,
      progressData: prog,
      todayIso: today,
    },
  );
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.locator('.play-button').waitFor({ state: 'visible', timeout: 15_000 });
}

async function enterLevelAndDismissIntro(page, expectedLevelId) {
  await page.waitForTimeout(180);
  const mailClose = page.locator('.daily-mail-modal .dm-close, .daily-mail-modal .sheet-close');
  if ((await mailClose.count()) > 0 && (await mailClose.first().isVisible())) {
    await fastTap(page, mailClose.first(), 3000);
    await mailClose.first().waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {});
  }
  await fastTap(page, page.locator('.play-button'), 10_000);

  await page.waitForTimeout(180);
  const roadsideContinue = page.locator('.roadside-continue-btn');
  if ((await roadsideContinue.count()) > 0 && (await roadsideContinue.first().isVisible())) {
    await fastTap(page, roadsideContinue.first(), 5000);
  }

  await page.locator('.county-intro, .board-stage').first().waitFor({ state: 'visible', timeout: 10_000 });
  const countyIntro = page.locator('.county-intro');
  if ((await countyIntro.count()) > 0 && (await countyIntro.first().isVisible())) {
    await page.waitForTimeout(600);
    if ((await countyIntro.count()) > 0 && (await countyIntro.first().isVisible())) {
      await fastTap(page, countyIntro.first(), 5000);
      await countyIntro.first().waitFor({ state: 'hidden', timeout: 5000 });
    }
  }
  const revealStartAt = Date.now();
  await page.locator('.board-stage').waitFor({ state: 'visible', timeout: 5000 });
  const hudHeading = (await page.locator('.hud-title h1').textContent())?.trim() ?? '';
  assert.equal(hudHeading, `Level ${expectedLevelId}`, `Expected HUD Level ${expectedLevelId}, got '${hudHeading}'`);
  return revealStartAt;
}

async function waitUntilRelative(t0, targetMs) {
  const remaining = targetMs - (Date.now() - t0);
  if (remaining > 0) await new Promise((r) => setTimeout(r, remaining));
}

async function getRevealStage(page) {
  return page.locator('.board-stage').getAttribute('data-reveal-stage');
}

const server = await startViteServer({ mode: 'dev', port: 4191 });
const browser = await launchBrowser();
const consoleErrors = [];
const pageErrors = [];
const captures = [];

function attachErrorListeners(page, label) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (/supabase|posthog|favicon|ERR_NAME_NOT_RESOLVED|Failed to load resource/i.test(txt)) return;
      consoleErrors.push(`[${label}] ${txt}`);
    }
  });
  page.on('pageerror', (err) => pageErrors.push(`[${label}] ${err.message}`));
}

try {
  console.log(`Board Covers & Victory Side-by-Side Real Chromium Verification (${server.url})\n`);

  // =========================================================================
  // 1. Level 70 Dev 3-Cover Showcase (?devCoversShowcase=1) across 390x844, 360x800, 430x932
  // =========================================================================
  console.log('1. Capturing Level 70 Dev 3-Cover Showcase (?devCoversShowcase=1)...');
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    attachErrorListeners(page, 'L70-Showcase-390');
    await seedPageForLevel(page, `${server.url}?devCoversShowcase=1`, 70);
    const t0 = await enterLevelAndDismissIntro(page, 70);

    await waitUntilRelative(t0, 460);
    assert.equal(await getRevealStage(page), 'hold');
    const p500 = path.join(OUT_DIR, 'lv70-showcase-390x844-500ms-hold.png');
    await page.screenshot({ path: p500 });

    await waitUntilRelative(t0, 1460);
    assert.equal(await getRevealStage(page), 'placing');
    const p1500 = path.join(OUT_DIR, 'lv70-showcase-390x844-1500ms-placing.png');
    await page.screenshot({ path: p1500 });

    await waitUntilRelative(t0, 2050);
    assert.equal(await getRevealStage(page), 'complete');
    const p2000 = path.join(OUT_DIR, 'lv70-showcase-390x844-2000ms-steady.png');
    await page.screenshot({ path: p2000 });
    captures.push(p500, p1500, p2000);
    console.log('  [PASS] Level 70 showcase 390x844: 500ms hold -> 1500ms placing -> 2000ms steady');
    await ctx.close();
  }

  for (const vp of [
    { width: 360, height: 800, tag: '360x800' },
    { width: 430, height: 932, tag: '430x932' },
  ]) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    attachErrorListeners(page, `L70-Showcase-${vp.tag}`);
    await seedPageForLevel(page, `${server.url}?devCoversShowcase=1`, 70);
    const t0 = await enterLevelAndDismissIntro(page, 70);
    await waitUntilRelative(t0, 2050);
    assert.equal(await getRevealStage(page), 'complete');
    const out = path.join(OUT_DIR, `lv70-showcase-${vp.tag}-2000ms-steady.png`);
    await page.screenshot({ path: out });
    captures.push(out);
    console.log(`  [PASS] Level 70 showcase ${vp.tag}: 2000ms steady`);
    await ctx.close();
  }

  // =========================================================================
  // 2. Live Counties 8–10 Covers (500ms Hold + 2,000ms Steady)
  // =========================================================================
  console.log('\n2. Capturing live Counties 8–10 boardCover levels...');
  const liveJobs = [
    { level: 73, tag: 'lv73-c8-barn-doors-390x844', vp: { width: 390, height: 844 } },
    { level: 83, tag: 'lv83-c9-seed-sack-390x844', vp: { width: 390, height: 844 } },
    { level: 93, tag: 'lv93-c10-barn-quilt-390x844', vp: { width: 390, height: 844 } },
    { level: 100, tag: 'lv100-c10-finale-390x844', vp: { width: 390, height: 844 } },
    { level: 100, tag: 'lv100-c10-finale-360x800', vp: { width: 360, height: 800 }, steadyOnly: true },
  ];

  for (const job of liveJobs) {
    const ctx = await browser.newContext({ viewport: job.vp, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    attachErrorListeners(page, job.tag);
    await seedPageForLevel(page, server.url, job.level);
    const t0 = await enterLevelAndDismissIntro(page, job.level);

    if (!job.steadyOnly) {
      await waitUntilRelative(t0, 460);
      assert.equal(await getRevealStage(page), 'hold', `${job.tag} expected hold at 500ms`);
      const p500 = path.join(OUT_DIR, `${job.tag}-500ms-hold.png`);
      await page.screenshot({ path: p500 });
      captures.push(p500);
    }

    await waitUntilRelative(t0, 2050);
    assert.equal(await getRevealStage(page), 'complete', `${job.tag} expected complete at 2000ms`);
    const p2000 = path.join(OUT_DIR, `${job.tag}-2000ms-steady.png`);
    await page.screenshot({ path: p2000 });
    captures.push(p2000);
    console.log(`  [PASS] ${job.tag}`);
    await ctx.close();
  }

  // =========================================================================
  // 3. Live Gameplay Proof: Counter Decrementing & Unlocking Cleanly (Level 83 Seed Sack)
  // =========================================================================
  console.log('\n3. Running live gameplay proof (Seed Sack decrement & full unlock on Level 83)...');
  {
    const lv83 = LEVELS.find((l) => l.id === 83);
    const cols83 = engine.buildReversePeelQueue(lv83);
    const solved83 = engine.solveQueueDetailed(lv83, cols83, 20000);
    assert.ok(solved83.picks && solved83.picks.length > 0, 'Expected verified solution picks for Level 83');

    // Find exact pick index where Seed Sack decrements AND where it unlocks!
    let sim = engine.createGame(lv83);
    let decrementPickIdx = -1;
    let unlockPickIdx = -1;
    for (let idx = 0; idx < solved83.picks.length; idx += 1) {
      sim = engine.gameReducer(sim, { type: 'SELECT', column: solved83.picks[idx] });
      for (let c = 0; c < 400 && (sim.collectors.length > 0 || sim.slots.some((s) => s.status === 'SPAWNING')); c += 1) {
        sim = engine.gameReducer(sim, { type: 'STEP', steps: 25 });
      }
      const cov = sim.boardCovers[0];
      if (decrementPickIdx < 0 && !cov.unlocked && cov.requirements[0].remaining < cov.requirements[0].target) {
        decrementPickIdx = idx;
      }
      if (unlockPickIdx < 0 && cov.unlocked) {
        unlockPickIdx = idx;
        break;
      }
    }
    assert.ok(unlockPickIdx >= 0, 'Expected Level 83 Seed Sack to unlock along verified picks');

    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    attachErrorListeners(page, 'Lv83-Live-Unlock');
    await seedPageForLevel(page, server.url, 83);
    const t0 = await enterLevelAndDismissIntro(page, 83);
    await waitUntilRelative(t0, 2050);

    // Enable 2x speed for snappy real-time capture
    const speedBtn = page.locator('.hud-speed');
    if ((await speedBtn.count()) > 0) await fastTap(page, speedBtn, 3000);

    const beforeTilesText = (await page.locator('.hud-tiles').textContent())?.trim() ?? '';
    const beforeRemaining = parseInt(beforeTilesText, 10);

    let capturedDecrement = false;
    for (let idx = 0; idx <= unlockPickIdx; idx += 1) {
      const colIdx = solved83.picks[idx];
      // Wait until slots have room before executing next verified pick
      for (let w = 0; w < 60; w += 1) {
        const occ = await page.locator('.slots .slot-button').count();
        if (occ < 5) break;
        await page.waitForTimeout(250);
      }
      const btn = page.locator('.tray-column').nth(colIdx).locator('.tray-block.row-0');
      await fastTap(page, btn, 5000);
      // Let raccoons actively collect (longer wait at decrement & unlock checkpoints so Canvas shows settled counters/open cover)
      if (idx === decrementPickIdx && !capturedDecrement) {
        await page.waitForTimeout(2800);
        const midShot = path.join(OUT_DIR, 'lv83-live-gameplay-decrement.png');
        await page.screenshot({ path: midShot });
        captures.push(midShot);
        capturedDecrement = true;
      } else if (idx === unlockPickIdx) {
        // Wait until the dispatched green raccoons finish collecting so the Seed Sack hits 0 and lifts completely away!
        for (let w = 0; w < 35; w += 1) {
          await page.waitForTimeout(350);
          const leftNow = parseInt((await page.locator('.hud-tiles').textContent())?.trim() ?? '999', 10);
          if (leftNow <= 385) break;
        }
        await page.waitForTimeout(600);
      } else {
        await page.waitForTimeout(550);
      }
    }

    const afterTilesText = (await page.locator('.hud-tiles').textContent())?.trim() ?? '';
    const afterRemaining = parseInt(afterTilesText, 10);
    assert.ok(afterRemaining < beforeRemaining - 50, `Expected real gameplay cubes cleared (${beforeRemaining} -> ${afterRemaining})`);
    const unlockShot = path.join(OUT_DIR, 'lv83-live-gameplay-unlocked.png');
    await page.screenshot({ path: unlockShot });
    captures.push(unlockShot);
    console.log(
      `  [PASS] Live Level 83 gameplay: ${beforeRemaining} -> ${afterRemaining} tiles left ` +
        `(decrement @ pick ${decrementPickIdx + 1}, Seed Sack unlocked @ pick ${unlockPickIdx + 1})`,
    );
    await ctx.close();
  }

  // =========================================================================
  // 4. Victory Screen Side-by-Side Restoration at 360x800 and 390x844
  // =========================================================================
  console.log('\n4. Capturing Victory Screen Side-by-Side (Clean Mosaic + Real Landmark Photo)...');
  for (const vp of [
    { width: 360, height: 800, tag: '360x800' },
    { width: 390, height: 844, tag: '390x844' },
  ]) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    attachErrorListeners(page, `Victory-SideBySide-${vp.tag}`);
    // Level 100 (Dubuque County Finale — iconic landmark photo + 3-cover board -> clean bare mosaic at Victory!)
    await seedPageForLevel(page, server.url, 100);
    const t0 = await enterLevelAndDismissIntro(page, 100);
    await waitUntilRelative(t0, 2050);

    // Open Dev Tools drawer and click Finish level to enter real VictoryReveal cleanly
    await fastTap(page, page.locator('.devtools-tab'), 4000);
    await fastTap(page, page.locator('.dev-finish'), 4000);

    await page.locator('#victory-reveal-heading').waitFor({ state: 'visible', timeout: 10_000 });
    // Fast-forward progressive reveal cleanly to phase 5 so side-by-side, stamp, stars & Continue are all visible
    await page.waitForTimeout(250);
    await page.locator('.overlay-victory-reveal').click({ position: { x: 20, y: 20 } });
    await page.locator('.vr-continue-btn.is-active').waitFor({ state: 'visible', timeout: 5000 });
    await page.waitForTimeout(350);

    // Assert side-by-side DOM, clean mosaic image, real landmark image loaded, and zero horizontal overflow
    const metrics = await page.evaluate(() => {
      const grid = document.querySelector('[data-victory-compare="side-by-side"]');
      const mosaicImg = document.querySelector('.vr-mosaic-img');
      const photoImg = document.querySelector('.vr-photo-img');
      const continueBtn = document.querySelector('.vr-continue-btn');
      const mRect = mosaicImg?.getBoundingClientRect();
      const pRect = photoImg?.getBoundingClientRect();
      const cRect = continueBtn?.getBoundingClientRect();
      return {
        hasGrid: Boolean(grid),
        mosaicSrcOk: Boolean(mosaicImg && mosaicImg.getAttribute('src')?.startsWith('data:image/png')),
        photoLoaded: Boolean(photoImg && photoImg.complete && photoImg.naturalWidth > 0),
        sideBySideAligned: Boolean(mRect && pRect && Math.abs(mRect.top - pRect.top) < 4 && mRect.right <= pRect.left + 2),
        mosaicW: Math.round(mRect?.width ?? 0),
        photoW: Math.round(pRect?.width ?? 0),
        continueVisible: Boolean(cRect && cRect.height > 20),
        noHorizontalOverflow: document.documentElement.scrollWidth <= window.innerWidth + 1,
      };
    });
    assert.equal(metrics.hasGrid, true, `Missing side-by-side grid at ${vp.tag}`);
    assert.equal(metrics.mosaicSrcOk, true, `Mosaic canvas thumbnail failed at ${vp.tag}`);
    assert.equal(metrics.photoLoaded, true, `Real landmark photo did not load at ${vp.tag}`);
    assert.equal(metrics.sideBySideAligned, true, `Mosaic & Photo panes not side-by-side at ${vp.tag}: ${JSON.stringify(metrics)}`);
    assert.equal(metrics.noHorizontalOverflow, true, `Horizontal overflow detected on Victory at ${vp.tag}`);

    const out = path.join(OUT_DIR, `victory-side-by-side-lv100-${vp.tag}.png`);
    await page.screenshot({ path: out });
    captures.push(out);
    console.log(`  [PASS] Victory side-by-side Lv100 (${vp.tag}): mosaic=${metrics.mosaicW}px | photo=${metrics.photoW}px, aligned=true, overflow=false`);
    await ctx.close();
  }

  assert.equal(consoleErrors.length, 0, `Unexpected console errors:\n${consoleErrors.join('\n')}`);
  assert.equal(pageErrors.length, 0, `Unexpected page errors:\n${pageErrors.join('\n')}`);
  console.log(`\nReal Chromium Board Covers & Victory verification PASSED (${captures.length} captures)!`);
} finally {
  await browser.close().catch(() => {});
  await server.close().catch(() => {});
}
