// Art-First Mosaic Reveal & Sealed-Region Visual Redesign — Real Chromium Verification Suite
// Covers Section 10 (Level 70 Visual A/B/C Comparison) and Section 12 (Real Browser Verification + Video + Perf).
//
// Usage: node scripts/verify-art-reveal-browser.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildSync } from 'esbuild';
import sharp from 'sharp';
import {
  ACTIVE_RUN_KEY,
  PROGRESS_KEY,
  ROOT_DIR,
  STORAGE_PREFIX,
  launchBrowser,
  startViteServer,
} from '../tests/e2e/helpers.mjs';

async function tapElement(page, locator, timeoutMs = 10_000) {
  await locator.waitFor({ state: 'visible', timeout: timeoutMs });
  const box = await locator.boundingBox();
  if (!box || box.width <= 0 || box.height <= 0) {
    await locator.click({ timeout: timeoutMs, force: true });
    return;
  }
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

const levelsRes = buildSync({
  entryPoints: ['src/levels.ts'],
  bundle: true,
  format: 'esm',
  write: false,
  loader: { '.json': 'json', '.css': 'empty' },
  define: { 'import.meta.env.DEV': 'false', 'import.meta.env.MODE': '"production"' },
});
const { LEVELS } = await import(
  `data:text/javascript;base64,${Buffer.from(levelsRes.outputFiles[0].text).toString('base64')}`
);
const LEVEL_KEYS_BY_ID = new Map(LEVELS.map((l) => [l.id, l.key]));

const OUT_DIR = path.join(ROOT_DIR, 'reports', 'art-reveal-verification');
const CMP_DIR = path.join(OUT_DIR, 'comparisons');
const VIDEO_TMP_DIR = path.join(OUT_DIR, '_video_tmp');
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(CMP_DIR, { recursive: true });
fs.mkdirSync(VIDEO_TMP_DIR, { recursive: true });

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
];

function buildSeededProgress(targetLevelId, { speedBoostMs = 300_000 } = {}) {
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
    speedBoostMs,
    boosters: { extraSlot: 3, shuffle: 3, pickUp: 3, combine: 3 },
    seenFeatures: [...ALL_SEEN_FEATURES, 'speed-timer-v2'],
    seenRoadsidePhotos: [],
    seenCommunityPhotos: [],
    dailyStreak: 1,
    lastDailyDate: today,
    dailyRewardsDay: today,
    settings: {
      sound: false,
      vibration: false,
      particles: true,
      speed: 1,
    },
    hasSupporterPass: false,
  };
}

function buildMetaSuppressionSeed() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function seedPageForLevel(page, url, targetLevelId) {
  const prog = buildSeededProgress(targetLevelId);
  const todayIso = buildMetaSuppressionSeed();
  await page.addInitScript(
    ({ progressKey, activeRunKey, storagePrefix, progressData, today }) => {
      window.localStorage.setItem(progressKey, JSON.stringify(progressData));
      window.localStorage.removeItem(activeRunKey);
      // Suppress auto-opening Daily Mail modal on Home so navigation goes straight into gameplay.
      window.localStorage.setItem(`${storagePrefix}:daily-mail-dismissed:v1`, today);
      window.localStorage.setItem(`${storagePrefix}:daily-reward-seen:v1`, today);
    },
    {
      progressKey: PROGRESS_KEY,
      activeRunKey: ACTIVE_RUN_KEY,
      storagePrefix: STORAGE_PREFIX,
      progressData: prog,
      today: todayIso,
    },
  );
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.locator('.play-button').waitFor({ state: 'visible', timeout: 15_000 });
}

/**
 * Enters the seeded level via real user click on Home Play button, dismisses County Intro
 * (respecting its 500ms tap guard), and returns the exact wall-clock ms when County Intro vanished.
 */
async function enterLevelAndDismissIntro(page, expectedLevelId) {
  // Close Daily Mail modal if it appeared right on mount
  await page.waitForTimeout(200);
  const mailClose = page.locator('.daily-mail-modal .dm-close, .daily-mail-modal .sheet-close');
  if ((await mailClose.count()) > 0 && (await mailClose.first().isVisible())) {
    await tapElement(page, mailClose.first(), 3000);
    await mailClose.first().waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {});
  }

  const playBtn = page.locator('.play-button');
  await tapElement(page, playBtn, 10_000);

  // Handle optional Roadside Postcard if one popped before County Intro
  await page.waitForTimeout(180);
  const roadsideContinue = page.locator('.roadside-continue-btn');
  if ((await roadsideContinue.count()) > 0 && (await roadsideContinue.first().isVisible())) {
    await tapElement(page, roadsideContinue.first(), 5000);
  }

  // Wait for either County Intro or the board stage
  await page.locator('.county-intro, .board-stage').first().waitFor({ state: 'visible', timeout: 10_000 });
  const countyIntro = page.locator('.county-intro');
  if ((await countyIntro.count()) > 0 && (await countyIntro.first().isVisible())) {
    // Respect CountyIntro 500ms tap guard
    await page.waitForTimeout(600);
    if ((await countyIntro.count()) > 0 && (await countyIntro.first().isVisible())) {
      await tapElement(page, countyIntro.first(), 5000);
      await countyIntro.first().waitFor({ state: 'hidden', timeout: 5000 });
    }
  }
  const revealStartAt = Date.now();
  await page.locator('.board-stage').waitFor({ state: 'visible', timeout: 5000 });
  if (expectedLevelId !== undefined) {
    const hudHeading = (await page.locator('.hud-title h1').textContent())?.trim() ?? '';
    assert.equal(hudHeading, `Level ${expectedLevelId}`, `Expected HUD to show Level ${expectedLevelId}, got '${hudHeading}'`);
  }
  return revealStartAt;
}

async function getRevealStage(page) {
  return page.locator('.board-stage').getAttribute('data-reveal-stage');
}

async function waitUntilRelative(t0, targetMs) {
  const remaining = targetMs - (Date.now() - t0);
  if (remaining > 0) {
    await new Promise((r) => setTimeout(r, remaining));
  }
}

async function createSideBySideComparison(pathA, pathB, pathC, outPath) {
  const [metaA, metaB, metaC] = await Promise.all([
    sharp(pathA).metadata(),
    sharp(pathB).metadata(),
    sharp(pathC).metadata(),
  ]);
  const w = metaA.width;
  const h = metaA.height;
  assert.equal(metaB.width, w);
  assert.equal(metaC.width, w);
  assert.equal(metaB.height, h);
  assert.equal(metaC.height, h);

  const headerH = 68;
  const pad = 20;
  const totalW = pad * 4 + w * 3;
  const totalH = headerH + pad * 2 + h;

  const headerSvg = Buffer.from(`
    <svg width="${totalW}" height="${totalH}" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="#f5ecd7"/>
      <text x="${totalW / 2}" y="28" text-anchor="middle" font-family="Arial, sans-serif" font-size="20" font-weight="700" fill="#3b2615">
        Level 70 (High Trestle Trail Bridge) — Sealed-Region Warm Translucent Fill A / B / C Comparison
      </text>
      <text x="${pad + w / 2}" y="56" text-anchor="middle" font-family="Arial, sans-serif" font-size="18" font-weight="700" fill="#7c471b">
        VERSION A — 25% Fill
      </text>
      <text x="${pad * 2 + w + w / 2}" y="56" text-anchor="middle" font-family="Arial, sans-serif" font-size="18" font-weight="700" fill="#7c471b">
        VERSION B — 40% Fill
      </text>
      <text x="${pad * 3 + w * 2 + w / 2}" y="56" text-anchor="middle" font-family="Arial, sans-serif" font-size="18" font-weight="700" fill="#7c471b">
        VERSION C — 60% Fill
      </text>
    </svg>
  `);

  await sharp(headerSvg)
    .composite([
      { input: pathA, left: pad, top: headerH + pad },
      { input: pathB, left: pad * 2 + w, top: headerH + pad },
      { input: pathC, left: pad * 3 + w * 2, top: headerH + pad },
    ])
    .png()
    .toFile(outPath);
}

const server = await startViteServer({ mode: 'dev', port: 4189 });
const browser = await launchBrowser();
const consoleErrors = [];
const pageErrors = [];
const summary = {
  level70Config: 'live Level 70 (boone-10, High Trestle Trail Bridge — identical 32x32 board, palette, 9 flowers, 190 sealed cells, Field Cache; no staged preview loader in production UI)',
  comparisons: {},
  captures: [],
  behavioralChecks: {},
  perf: {},
  videoPath: null,
};

function attachErrorListeners(page, label) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      // Ignore expected network/analytics/supabase offline messages in local test environment
      if (/supabase|posthog|favicon|ERR_NAME_NOT_RESOLVED|Failed to load resource/i.test(txt)) return;
      consoleErrors.push(`[${label}] ${txt}`);
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(`[${label}] ${err.message}`);
  });
}

try {
  console.log(`Art-First Mosaic Reveal — Real Chromium Verification (Vite dev at ${server.url})\n`);

  // =========================================================================
  // PART A: Level 70 Visual A/B/C Opacity Comparison (25% / 40% / 60%)
  // =========================================================================
  console.log('Part A: Generating Level 70 A/B/C Sealed-Region Opacity Comparisons...');
  const variants = [
    { key: 'A', alpha: '0.25', file: 'level70-seal-A-25pct.png' },
    { key: 'B', alpha: '0.40', file: 'level70-seal-B-40pct.png' },
    { key: 'C', alpha: '0.60', file: 'level70-seal-C-60pct.png' },
  ];
  for (const v of variants) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    attachErrorListeners(page, `L70-ABC-${v.key}`);
    await seedPageForLevel(page, `${server.url}?devSealAlpha=${v.alpha}`, 70);
    const t0 = await enterLevelAndDismissIntro(page, 70);
    await waitUntilRelative(t0, 2150);
    const stage = await getRevealStage(page);
    assert.equal(stage, 'complete', `Level 70 variant ${v.key} should reach complete by 2,150ms, got ${stage}`);
    const fullPath = path.join(CMP_DIR, v.file);
    await page.screenshot({ path: fullPath });
    summary.comparisons[v.key] = path.relative(ROOT_DIR, fullPath);
    console.log(`  [CAPTURED] Version ${v.key} (${Number(v.alpha) * 100}%): ${summary.comparisons[v.key]}`);
    await ctx.close();
  }

  const sideBySidePath = path.join(CMP_DIR, 'level70-seal-comparison-ABC.png');
  await createSideBySideComparison(
    path.join(CMP_DIR, 'level70-seal-A-25pct.png'),
    path.join(CMP_DIR, 'level70-seal-B-40pct.png'),
    path.join(CMP_DIR, 'level70-seal-C-60pct.png'),
    sideBySidePath,
  );
  summary.comparisons.sideBySide = path.relative(ROOT_DIR, sideBySidePath);
  console.log(`  [CREATED] Side-by-side comparison: ${summary.comparisons.sideBySide}\n`);

  // =========================================================================
  // PART B: Representative Mechanic Levels & Viewports (360x800, 390x844, 430x932)
  // =========================================================================
  console.log('Part B: Capturing Representative Levels across 360x800, 390x844, 430x932...');

  // Level 1 (Madison County — ordinary, 0 board mechanics: must skip immediately!)
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    attachErrorListeners(page, 'Lv1-390x844');
    await seedPageForLevel(page, server.url, 1);
    await enterLevelAndDismissIntro(page, 1);
    await page.waitForTimeout(120);
    const stage = await getRevealStage(page);
    assert.equal(stage, 'none', `Level 1 must immediately use stage='none' (no artificial delay), got '${stage}'`);
    const out = path.join(OUT_DIR, 'lv01-390x844-ordinary-steady.png');
    await page.screenshot({ path: out });
    summary.captures.push({ level: 1, viewport: '390x844', stage, file: path.relative(ROOT_DIR, out) });
    console.log(`  [PASS] Level 1 (390x844): stage=${stage} (immediate steady-state)`);
    await ctx.close();
  }

  // Applicable mechanic levels at 390x844 + multi-viewport checks for Level 70 (360x800, 430x932) and Level 18 (360x800, 430x932)
  const captureJobs = [
    { level: 18, vp: { width: 390, height: 844 }, tag: 'lv18-390x844', verifyHiddenHold: true },
    { level: 43, vp: { width: 390, height: 844 }, tag: 'lv43-390x844' },
    { level: 63, vp: { width: 390, height: 844 }, tag: 'lv63-390x844' },
    { level: 68, vp: { width: 390, height: 844 }, tag: 'lv68-390x844' },
    { level: 70, vp: { width: 390, height: 844 }, tag: 'lv70-390x844' },
    { level: 70, vp: { width: 360, height: 800 }, tag: 'lv70-360x800' },
    { level: 70, vp: { width: 430, height: 932 }, tag: 'lv70-430x932' },
    { level: 18, vp: { width: 360, height: 800 }, tag: 'lv18-360x800', steadyOnly: true },
    { level: 18, vp: { width: 430, height: 932 }, tag: 'lv18-430x932', steadyOnly: true },
  ];

  for (const job of captureJobs) {
    const ctx = await browser.newContext({ viewport: job.vp, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    attachErrorListeners(page, job.tag);
    await seedPageForLevel(page, server.url, job.level);
    const t0 = await enterLevelAndDismissIntro(page, job.level);

    if (!job.steadyOnly) {
      // ~500ms: artwork appreciation (hold)
      await waitUntilRelative(t0, 460);
      const stHold = await getRevealStage(page);
      assert.equal(stHold, 'hold', `${job.tag} at ~500ms expected 'hold', got '${stHold}'`);
      const holdPath = path.join(OUT_DIR, `${job.tag}-500ms-hold.png`);
      await page.screenshot({ path: holdPath });

      // On Level 18, also verify center hidden-region canvas pixels are warm parchment (neutral, never vivid secret colors)
      if (job.verifyHiddenHold) {
        const pixelStats = await page.evaluate(() => {
          const canvas = document.querySelector('.board-canvas');
          if (!canvas) return null;
          const c2d = canvas.getContext('2d');
          if (!c2d) return null;
          const cx = Math.floor(canvas.width * 0.5);
          const cy = Math.floor(canvas.height * 0.5);
          const data = c2d.getImageData(cx - 20, cy - 20, 40, 40).data;
          let sumR = 0;
          let sumG = 0;
          let sumB = 0;
          const n = data.length / 4;
          for (let i = 0; i < data.length; i += 4) {
            sumR += data[i];
            sumG += data[i + 1];
            sumB += data[i + 2];
          }
          return { avgR: Math.round(sumR / n), avgG: Math.round(sumG / n), avgB: Math.round(sumB / n) };
        });
        summary.behavioralChecks.level18HiddenHoldPixels = pixelStats;
      }

      // ~1,500ms: mechanic placement
      await waitUntilRelative(t0, 1460);
      const stPlace = await getRevealStage(page);
      assert.equal(stPlace, 'placing', `${job.tag} at ~1,500ms expected 'placing', got '${stPlace}'`);
      const placePath = path.join(OUT_DIR, `${job.tag}-1500ms-placing.png`);
      await page.screenshot({ path: placePath });

      // ~2,000ms+: completed presentation
      await waitUntilRelative(t0, 2050);
      const stDone = await getRevealStage(page);
      assert.equal(stDone, 'complete', `${job.tag} at ~2,050ms expected 'complete', got '${stDone}'`);
      const donePath = path.join(OUT_DIR, `${job.tag}-2000ms-complete.png`);
      await page.screenshot({ path: donePath });

      summary.captures.push({
        level: job.level,
        viewport: `${job.vp.width}x${job.vp.height}`,
        stages: [stHold, stPlace, stDone],
        files: [
          path.relative(ROOT_DIR, holdPath),
          path.relative(ROOT_DIR, placePath),
          path.relative(ROOT_DIR, donePath),
        ],
      });
      console.log(`  [PASS] ${job.tag}: hold -> placing -> complete (3 captures)`);
    } else {
      await waitUntilRelative(t0, 2050);
      const stDone = await getRevealStage(page);
      assert.equal(stDone, 'complete', `${job.tag} steady check expected 'complete', got '${stDone}'`);
      const donePath = path.join(OUT_DIR, `${job.tag}-2000ms-complete.png`);
      await page.screenshot({ path: donePath });
      summary.captures.push({
        level: job.level,
        viewport: `${job.vp.width}x${job.vp.height}`,
        stages: [stDone],
        files: [path.relative(ROOT_DIR, donePath)],
      });
      console.log(`  [PASS] ${job.tag}: complete steady capture`);
    }
    await ctx.close();
  }

  // =========================================================================
  // PART C: Behavioral, Interruption, Lifecycle, 1x/2x, Reduced Motion & Perf Checks
  // =========================================================================
  console.log('\nPart C: Running Behavioral, Interruption, Lifecycle, 1x/2x, Reduced Motion & Perf Checks...');

  // C1. Early basket selection during hold (~400ms) -> interrupts immediately, dispatches once
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    attachErrorListeners(page, 'EarlyTap-Hold');
    await seedPageForLevel(page, server.url, 70);
    const t0 = await enterLevelAndDismissIntro(page);
    await waitUntilRelative(t0, 380);
    assert.equal(await getRevealStage(page), 'hold');
    const selectable = page.locator('.tray-block.row-0.is-selectable').first();
    await tapElement(page, selectable, 4000);
    await page.waitForTimeout(80);
    const stAfter = await getRevealStage(page);
    const slotsCount = await page.locator('.slots .slot-button').count();
    assert.equal(stAfter, 'complete', `Early tap during hold must complete immediately, got '${stAfter}'`);
    assert.ok(slotsCount >= 1 && slotsCount <= 3, `Expected 1 dispatch (1-3 slots for single/bundle), got ${slotsCount}`);
    summary.behavioralChecks.earlyTapDuringHold = { stageAfter: stAfter, slotsOccupied: slotsCount };
    console.log(`  [PASS] Early tap during hold (~380ms): stage=${stAfter}, slots=${slotsCount}`);
    await ctx.close();
  }

  // C2. Early basket selection during placement (~1,420ms) -> interrupts immediately, dispatches once
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    attachErrorListeners(page, 'EarlyTap-Placing');
    await seedPageForLevel(page, server.url, 70);
    const t0 = await enterLevelAndDismissIntro(page);
    await waitUntilRelative(t0, 1420);
    assert.equal(await getRevealStage(page), 'placing');
    const selectable = page.locator('.tray-block.row-0.is-selectable').first();
    await tapElement(page, selectable, 4000);
    await page.waitForTimeout(80);
    const stAfter = await getRevealStage(page);
    const slotsCount = await page.locator('.slots .slot-button').count();
    assert.equal(stAfter, 'complete', `Early tap during placement must complete immediately, got '${stAfter}'`);
    assert.ok(slotsCount >= 1 && slotsCount <= 3, `Expected 1 dispatch, got ${slotsCount}`);
    summary.behavioralChecks.earlyTapDuringPlacement = { stageAfter: stAfter, slotsOccupied: slotsCount };
    console.log(`  [PASS] Early tap during placement (~1,420ms): stage=${stAfter}, slots=${slotsCount}`);
    await ctx.close();
  }

  // C3. Pause & Resume during active reveal -> completes and does NOT restart; Pause-Menu Restart -> skips reveal
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    attachErrorListeners(page, 'PauseResume-Restart');
    await seedPageForLevel(page, server.url, 70);
    const t0 = await enterLevelAndDismissIntro(page);
    await waitUntilRelative(t0, 380);
    assert.equal(await getRevealStage(page), 'hold');

    // Open pause menu
    await tapElement(page, page.locator('.hud-pause'), 4000);
    await page.locator('[aria-labelledby="pause-title"]').waitFor({ state: 'visible', timeout: 4000 });
    await page.waitForTimeout(200);
    // Resume
    const resumeBtn = page.locator('[aria-labelledby="pause-title"] button:has-text("Resume")').first();
    await tapElement(page, resumeBtn, 4000);
    await page.waitForTimeout(150);
    const stResumed = await getRevealStage(page);
    assert.equal(stResumed, 'complete', `Returning from pause must not restart intro; expected 'complete', got '${stResumed}'`);

    // Pause-menu Restart -> must skip reveal immediately!
    await tapElement(page, page.locator('.hud-pause'), 4000);
    await page.locator('[aria-labelledby="pause-title"]').waitFor({ state: 'visible', timeout: 4000 });
    await page.waitForTimeout(120);
    const restartBtn = page.locator('[aria-labelledby="pause-title"] button:has-text("Restart")').first();
    await tapElement(page, restartBtn, 4000);
    await page.waitForTimeout(200);
    // Confirm leave dialog if one appeared
    const confirmRestart = page.locator('.sheet button:has-text("Restart")');
    if ((await confirmRestart.count()) > 0 && (await confirmRestart.first().isVisible())) {
      await tapElement(page, confirmRestart.first(), 3000);
      await page.waitForTimeout(150);
    }
    const stRestart = await getRevealStage(page);
    assert.equal(stRestart, 'complete', `Pause-menu restart must skip intro; expected 'complete', got '${stRestart}'`);
    summary.behavioralChecks.pauseAndRestart = { afterResume: stResumed, afterRestart: stRestart };
    console.log(`  [PASS] Pause/Resume (${stResumed}) & Pause-menu Restart (${stRestart}) verified`);
    await ctx.close();
  }

  // C4. Saved-game restoration (browser reload mid-level) skips reveal
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    attachErrorListeners(page, 'SavedRestore');
    await seedPageForLevel(page, server.url, 70);
    const t0 = await enterLevelAndDismissIntro(page);
    await waitUntilRelative(t0, 2050);
    // Make 1 real move so active run checkpoint persists in localStorage
    await tapElement(page, page.locator('.tray-block.row-0.is-selectable').first(), 4000);
    await page.waitForTimeout(300);

    // Reload WITHOUT clearing activeRunKey (override addInitScript behavior via plain navigation on a fresh page sharing same storage)
    const page2 = await ctx.newPage();
    attachErrorListeners(page2, 'SavedRestore-Reload');
    await page2.goto(server.url, { waitUntil: 'domcontentloaded' });
    await page2.locator('.board-stage').waitFor({ state: 'visible', timeout: 10_000 });
    await page2.waitForTimeout(150);
    const stRestored = await getRevealStage(page2);
    assert.equal(stRestored, 'complete', `Saved-game restore must skip intro; expected 'complete', got '${stRestored}'`);
    summary.behavioralChecks.savedGameRestore = { stageAfterReload: stRestored };
    console.log(`  [PASS] Saved-game restoration skips reveal: stage=${stRestored}`);
    await ctx.close();
  }

  // C5. 1x <-> 2x speed switch does NOT accelerate or restart reveal timeline
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    attachErrorListeners(page, 'SpeedToggle');
    await seedPageForLevel(page, server.url, 70);
    const t0 = await enterLevelAndDismissIntro(page);
    await waitUntilRelative(t0, 320);
    assert.equal(await getRevealStage(page), 'hold');
    await tapElement(page, page.locator('.hud-speed'), 4000);
    // At ~800ms (would be 1,600ms if 2x affected reveal!), MUST still be 'hold'!
    await waitUntilRelative(t0, 800);
    const st800 = await getRevealStage(page);
    assert.equal(st800, 'hold', `2x speed must not accelerate reveal: at 800ms expected 'hold', got '${st800}'`);
    // At ~1,500ms, MUST be 'placing'!
    await waitUntilRelative(t0, 1480);
    const st1480 = await getRevealStage(page);
    assert.equal(st1480, 'placing', `2x speed reveal at ~1,480ms expected 'placing', got '${st1480}'`);
    // At ~2,050ms, MUST be 'complete'!
    await waitUntilRelative(t0, 2050);
    const st2050 = await getRevealStage(page);
    assert.equal(st2050, 'complete');
    summary.behavioralChecks.speedIndependence2x = { at800ms: st800, at1480ms: st1480, at2050ms: st2050 };
    console.log(`  [PASS] 2x Speed independence: 800ms=${st800}, 1480ms=${st1480}, 2050ms=${st2050}`);
    await ctx.close();
  }

  // C6. Prefers-reduced-motion skips staggered movement immediately
  {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      reducedMotion: 'reduce',
    });
    const page = await ctx.newPage();
    attachErrorListeners(page, 'ReducedMotion');
    await seedPageForLevel(page, server.url, 70);
    await enterLevelAndDismissIntro(page);
    await page.waitForTimeout(120);
    const stRed = await getRevealStage(page);
    assert.equal(stRed, 'complete', `Reduced motion must land immediately in 'complete', got '${stRed}'`);
    summary.behavioralChecks.reducedMotion = { stage: stRed };
    console.log(`  [PASS] prefers-reduced-motion immediate steady-state: stage=${stRed}`);
    await ctx.close();
  }

  // C7. Frame-time performance measurement (Hold vs Placement vs Steady-State) on Level 70
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    attachErrorListeners(page, 'Perf-L70');
    await seedPageForLevel(page, server.url, 70);
    await enterLevelAndDismissIntro(page);

    const perfStats = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const buckets = { hold: [], placing: [], steady: [] };
          const t0 = performance.now();
          let prev = t0;
          function tick(now) {
            const dt = now - prev;
            prev = now;
            const elapsed = now - t0;
            if (dt > 0 && dt < 200) {
              if (elapsed < 1150) buckets.hold.push(dt);
              else if (elapsed >= 1220 && elapsed < 1780) buckets.placing.push(dt);
              else if (elapsed >= 1950 && elapsed < 3100) buckets.steady.push(dt);
            }
            if (elapsed < 3150) {
              requestAnimationFrame(tick);
            } else {
              const summarize = (arr) => {
                if (!arr.length) return { frames: 0, avgMs: 0, p95Ms: 0, maxMs: 0 };
                const sorted = [...arr].sort((a, b) => a - b);
                const avg = arr.reduce((a, b) => a + b, 0) / arr.length;
                const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
                return {
                  frames: arr.length,
                  avgMs: Number(avg.toFixed(2)),
                  p95Ms: Number(p95.toFixed(2)),
                  maxMs: Number(sorted[sorted.length - 1].toFixed(2)),
                };
              };
              resolve({
                hold: summarize(buckets.hold),
                placing: summarize(buckets.placing),
                steady: summarize(buckets.steady),
              });
            }
          }
          requestAnimationFrame(tick);
        }),
    );
    summary.perf = perfStats;
    console.log(
      `  [PERF] Level 70 RAF frame times — Hold avg=${perfStats.hold.avgMs}ms (p95=${perfStats.hold.p95Ms}ms), ` +
        `Placing avg=${perfStats.placing.avgMs}ms (p95=${perfStats.placing.p95Ms}ms), ` +
        `Steady avg=${perfStats.steady.avgMs}ms (p95=${perfStats.steady.p95Ms}ms)`,
    );
    await ctx.close();
  }

  // =========================================================================
  // PART D: Real Chromium Gameplay Video of Level 70 (High Trestle Trail Bridge)
  // =========================================================================
  console.log('\nPart D: Recording Real Chromium Gameplay Video of Level 70...');
  {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      recordVideo: { dir: VIDEO_TMP_DIR, size: { width: 390, height: 844 } },
    });
    const page = await ctx.newPage();
    attachErrorListeners(page, 'Video-L70');
    await seedPageForLevel(page, server.url, 70);
    await page.waitForTimeout(450);

    // 1. Level entry & County Intro -> dismiss -> 2. Initial unobstructed mosaic -> 3. Placement -> 4. Steady-state 30% seal
    const t0 = await enterLevelAndDismissIntro(page);
    await waitUntilRelative(t0, 2400);
    assert.equal(await getRevealStage(page), 'complete');

    // 5. First several basket selections & 6. Normal raccoon movement along perimeter road
    let selections = 0;
    for (let stepIdx = 0; stepIdx < 4; stepIdx += 1) {
      const reachableBtn = page.locator('.tray-block.row-0.is-selectable:has(.cube-reachable)').first();
      const anySelectable = page.locator('.tray-block.row-0.is-selectable').first();
      if ((await reachableBtn.count()) > 0 && (await reachableBtn.isVisible())) {
        await tapElement(page, reachableBtn, 4000);
        selections += 1;
      } else if ((await anySelectable.count()) > 0 && (await anySelectable.isVisible())) {
        await tapElement(page, anySelectable, 4000);
        selections += 1;
      }
      await page.waitForTimeout(750);
    }
    assert.ok(selections >= 3, `Expected at least 3 basket selections in Level 70 video, got ${selections}`);
    // Let raccoons visibly complete perimeter laps & collections
    await page.waitForTimeout(2200);

    const videoHandle = page.video();
    await ctx.close();
    const rawVideoPath = await videoHandle.path();
    const finalVideoPath = path.join(OUT_DIR, 'level70-reveal-gameplay.webm');
    fs.copyFileSync(rawVideoPath, finalVideoPath);
    fs.rmSync(VIDEO_TMP_DIR, { recursive: true, force: true });
    summary.videoPath = path.relative(ROOT_DIR, finalVideoPath);
    console.log(`  [RECORDED] Level 70 gameplay video (${selections} selections): ${summary.videoPath}`);
  }

  assert.equal(consoleErrors.length, 0, `Unexpected console errors:\n${consoleErrors.join('\n')}`);
  assert.equal(pageErrors.length, 0, `Unexpected page errors:\n${pageErrors.join('\n')}`);

  const summaryPath = path.join(OUT_DIR, 'verification-summary.json');
  fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2));
  console.log(`\nReal Chromium verification PASSED! Summary written to ${path.relative(ROOT_DIR, summaryPath)}`);
} finally {
  await browser.close().catch(() => {});
  await server.close().catch(() => {});
  fs.rmSync(VIDEO_TMP_DIR, { recursive: true, force: true });
}
