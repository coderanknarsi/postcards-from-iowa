import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  PROGRESS_KEY,
  ROOT_DIR,
  STORAGE_PREFIX,
  dismissHomeModalsIfPresent,
  handleInGameOverlays,
  launchBrowser,
  readStorageJson,
  saveScreenshot,
  setHudSpeed,
  startCampaignFromHome,
  startViteServer,
  tapElement,
} from './helpers.mjs';

const DEV_BILLING_MOCK_KEY = `${STORAGE_PREFIX}:billing:dev_supporter_pass`;

function parseTimerSeconds(text) {
  const m = /(\d+):(\d{2})(?:\.(\d))?/.exec(text || '');
  if (!m) return null;
  const mins = Number(m[1]);
  const secs = Number(m[2]);
  const tenths = m[3] ? Number(m[3]) / 10 : 0;
  return mins * 60 + secs + tenths;
}

function ensureProductionBuild() {
  const distIndex = path.join(ROOT_DIR, 'dist', 'index.html');
  if (process.argv.includes('--skip-build') && fs.existsSync(distIndex)) {
    return;
  }
  console.log('  [BUILD] Running npm run build for production preview verification...');
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  execFileSync(npmCmd, ['run', 'build'], { cwd: ROOT_DIR, stdio: 'inherit', shell: process.platform === 'win32' });
}

export async function runPhase3ProductionBillingTest() {
  ensureProductionBuild();
  const server = await startViteServer({ mode: 'preview', port: 4174 });
  const browser = await launchBrowser();

  try {
    console.log(`\nPhase 3 Production Billing Gate [vite preview] @ ${server.url}`);
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();

    const pageErrors = [];
    const supporterSyncRequests = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('request', (req) => {
      const url = req.url();
      const body = req.postData() || '';
      if (
        url.includes('supporter') ||
        body.includes('has_supporter_pass') ||
        body.includes('supporter_pass')
      ) {
        supporterSyncRequests.push({ url, method: req.method(), body });
      }
    });

    // 1. Seed fake dev billing localStorage BEFORE loading production preview
    await page.goto(server.url, { waitUntil: 'domcontentloaded' });
    await page.evaluate(
      ([mockKey, progKey]) => {
        window.localStorage.clear();
        window.localStorage.setItem(
          mockKey,
          JSON.stringify({ active: true, plan: 'monthly', updatedAt: new Date().toISOString() }),
        );
        window.localStorage.setItem(
          progKey,
          JSON.stringify({
            cleared: [],
            coins: 100,
            hasSupporterPass: false,
            seenFeatures: ['welcome-intro'],
          }),
        );
      },
      [DEV_BILLING_MOCK_KEY, PROGRESS_KEY],
    );

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1000);
    await dismissHomeModalsIfPresent(page, 2000);

    // Verify seeded dev mock storage did NOT grant Clean Water Pass in production preview
    const progOnBoot = await readStorageJson(page, PROGRESS_KEY);
    assert.notEqual(
      progOnBoot?.hasSupporterPass,
      true,
      'Production preview must ignore dev billing mock storage and keep hasSupporterPass !== true',
    );

    // 2. Navigate to Shop tab and inspect Clean Water Pass card
    const shopNavBtn = page.locator('.bottom-nav .nav-item:has(.nav-shop)');
    await shopNavBtn.waitFor({ state: 'visible', timeout: 5000 });
    await shopNavBtn.click();
    await page.waitForTimeout(300);
    try {
      await page.locator('.clean-water-card').waitFor({ state: 'visible', timeout: 5000 });
    } catch (err) {
      await saveScreenshot(page, 'phase3-debug-shop-timeout.png');
      const domDebug = await page.evaluate(() => ({
        bodyClasses: document.body.className,
        homeClasses: document.querySelector('.home-screen')?.className ?? null,
        headings: Array.from(document.querySelectorAll('h2, h3')).map((h) => h.textContent?.trim()),
        overlays: document.querySelectorAll('.overlay').length,
      }));
      throw new Error(`${err.message} | domDebug=${JSON.stringify(domDebug)}`);
    }

    const activePillCount = await page.locator('.clean-water-active-pill').count();
    assert.equal(activePillCount, 0, 'Active supporter pill must NOT render in production web preview');

    // Attempt clicking Monthly, Annual, and Restore Purchases (if enabled)
    const planButtons = page.locator('.clean-water-plans button');
    const planCount = await planButtons.count();
    for (let i = 0; i < planCount; i += 1) {
      const btn = planButtons.nth(i);
      if (await btn.isEnabled()) {
        await tapElement(page, btn, 3000);
        await page.waitForTimeout(250);
      }
    }

    const restoreBtn = page.locator('.clean-water-card button:has-text("Restore Purchases")');
    if ((await restoreBtn.count()) > 0 && (await restoreBtn.first().isEnabled())) {
      await tapElement(page, restoreBtn.first(), 3000);
      await page.waitForTimeout(250);
    }

    const progAfterClicks = await readStorageJson(page, PROGRESS_KEY);
    assert.notEqual(
      progAfterClicks?.hasSupporterPass,
      true,
      'Production preview must never grant Clean Water Pass from simulated web purchase or restore',
    );
    assert.equal(
      await page.locator('.clean-water-active-pill').count(),
      0,
      'Clean Water Pass active badge must remain absent after web purchase attempts in preview',
    );
    assert.equal(
      supporterSyncRequests.filter((r) => !r.body.includes('false')).length,
      0,
      `Production preview must not sync active supporter_pass to Supabase: ${JSON.stringify(supporterSyncRequests)}`,
    );
    assert.equal(pageErrors.length, 0, `Unexpected page errors: ${pageErrors.join('; ')}`);

    await saveScreenshot(page, 'phase3-prod-billing-blocked.png');
    console.log('  [PASS] Production preview blocks simulated Clean Water Pass & sync');

    await context.close();
  } finally {
    await browser.close();
    await server.close();
  }
}

export async function runPhase3CompetitiveTimingTest({ mode = 'dev' } = {}) {
  const server = await startViteServer({ mode });
  const browser = await launchBrowser();

  try {
    console.log(`\nPhase 3 Competitive Timing E2E [${mode === 'dev' ? 'Dev StrictMode' : 'Production Preview'}] @ ${server.url}`);
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();

    await page.goto(server.url, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => window.localStorage.clear());
    await page.reload({ waitUntil: 'domcontentloaded' });

    // Start Level 1 cleanly
    await startCampaignFromHome(page);
    while (await handleInGameOverlays(page, { dismissFtue: true })) {
      await page.waitForTimeout(100);
    }
    await page.locator('.hud-timer').waitFor({ state: 'visible', timeout: 8000 });

    const waitForIdleBoard = async () => {
      const deadline = Date.now() + 25_000;
      while (Date.now() < deadline) {
        const occupied = await page.locator('.slots .slot-button').count();
        if (occupied === 0) return;
        await page.waitForTimeout(150);
      }
      throw new Error('Timed out waiting for collectors/slots to finish back to idle state');
    };

    const pickOneReachableFrontBlock = async () => {
      const idx = await page.evaluate(() => {
        const list = Array.from(document.querySelectorAll('.tray-block.row-0'));
        return list.findIndex(
          (el) =>
            el.classList.contains('is-selectable') &&
            !el.classList.contains('is-locked') &&
            Boolean(el.querySelector('.cube.cube-reachable')),
        );
      });
      const chosenIdx = idx >= 0 ? idx : 0;
      await tapElement(page, page.locator('.tray-block.row-0').nth(chosenIdx), 5000);
    };

    // 1. 1x mode: make 1 move to start clock, wait until idle, then measure 4s idle thinking
    await setHudSpeed(page, 1);
    await pickOneReachableFrontBlock();
    const move1Start = Date.now();
    await waitForIdleBoard();
    const move1WallMs = Date.now() - move1Start;

    const t0_1x = parseTimerSeconds(await page.locator('.hud-timer span').first().textContent());
    await page.waitForTimeout(4000);
    const t1_1x = parseTimerSeconds(await page.locator('.hud-timer span').first().textContent());
    const idleDelta1x = t1_1x - t0_1x;
    assert.ok(
      idleDelta1x >= 3 && idleDelta1x <= 5.5,
      `Expected ~4s idle thinking at 1x, measured ${idleDelta1x}s (${t0_1x}s -> ${t1_1x}s)`,
    );

    // 2. Verify Pause modal freezes the stopwatch cleanly
    await tapElement(page, page.locator('.hud button[aria-label="Pause"]'), 5000);
    await page.locator('#pause-title').waitFor({ state: 'visible', timeout: 4000 });
    const pausedTimerBefore = parseTimerSeconds(await page.locator('.hud-timer span').first().textContent());
    await page.waitForTimeout(3000);
    const pausedTimerAfter = parseTimerSeconds(await page.locator('.hud-timer span').first().textContent());
    assert.equal(
      pausedTimerAfter,
      pausedTimerBefore,
      `Pause modal must freeze competitive stopwatch (${pausedTimerBefore}s -> ${pausedTimerAfter}s)`,
    );

    // 3. Restart Level 1, switch to 2x speed, make 1 move to start clock, wait until idle, measure 4s idle thinking
    await tapElement(page, page.locator('.sheet-actions button:has-text("Restart")'), 4000);
    const confirmRestart = page.locator('#leave-title');
    if ((await confirmRestart.count()) > 0 && (await confirmRestart.isVisible())) {
      await tapElement(page, page.locator('.sheet-actions button:has-text("Restart")'), 4000);
    }
    await page.waitForTimeout(300);
    while (await handleInGameOverlays(page, { dismissFtue: true })) {
      await page.waitForTimeout(100);
    }

    await setHudSpeed(page, 2);
    const pressed2x = await page.locator('.hud-speed').getAttribute('aria-pressed');
    assert.equal(pressed2x, 'true', 'HUD speed toggle must switch cleanly to 2x');

    await pickOneReachableFrontBlock();
    const move2Start = Date.now();
    await waitForIdleBoard();
    const move2WallMs = Date.now() - move2Start;

    const t0_2x = parseTimerSeconds(await page.locator('.hud-timer span').first().textContent());
    await page.waitForTimeout(4000);
    const t1_2x = parseTimerSeconds(await page.locator('.hud-timer span').first().textContent());
    const idleDelta2x = t1_2x - t0_2x;
    assert.ok(
      idleDelta2x >= 3 && idleDelta2x <= 5.5,
      `Expected ~4s idle thinking at 2x (NOT 8s!), measured ${idleDelta2x}s (${t0_2x}s -> ${t1_2x}s)`,
    );

    // 4. Verify 2x move completed faster in wall clock while keeping normalized simulation time consistent
    assert.ok(
      move2WallMs < move1WallMs,
      `Expected 2x opening move wall time (${move2WallMs}ms) to be faster than 1x (${move1WallMs}ms)`,
    );
    assert.ok(
      Math.abs(t0_2x - t0_1x) <= 2,
      `Expected normalized sim time of same opening move to match at 1x (${t0_1x}s) vs 2x (${t0_2x}s)`,
    );
    console.log(
      `  [MEASURE] 1x idle(4s)=${idleDelta1x.toFixed(1)}s, 2x idle(4s)=${idleDelta2x.toFixed(1)}s, pauseDelta=${(pausedTimerAfter - pausedTimerBefore).toFixed(1)}s, 1xMove=${move1WallMs}ms (norm ${t0_1x}s), 2xMove=${move2WallMs}ms (norm ${t0_2x}s)`,
    );
    await saveScreenshot(page, 'phase3-competitive-timing.png');
    console.log('  [PASS] Competitive timing: idle thinking stays 1x at 2x speed & pause freezes stopwatch');

    await context.close();
  } finally {
    await browser.close();
    await server.close();
  }
}

export async function runPhase3Suite() {
  await runPhase3ProductionBillingTest();
  await runPhase3CompetitiveTimingTest({ mode: 'dev' });
}

if (
  import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` ||
  process.argv[1]?.endsWith('phase3-billing-timing.mjs')
) {
  runPhase3Suite().catch((err) => {
    console.error('Phase 3 Billing & Timing E2E suite failed:', err);
    process.exitCode = 1;
  });
}
