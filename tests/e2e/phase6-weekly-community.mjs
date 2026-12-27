import assert from 'node:assert/strict';
import {
  PROGRESS_KEY,
  dismissHomeModalsIfPresent,
  handleInGameOverlays,
  launchBrowser,
  readStorageJson,
  saveScreenshot,
  startViteServer,
  tapElement,
  writeStorageJson,
} from './helpers.mjs';

export async function runPhase6WeeklyCommunitySuite({ mode = 'dev' } = {}) {
  const server = await startViteServer({ mode });
  const browser = await launchBrowser();
  const failures = [];
  const check = (cond, msg) => {
    if (!cond) {
      console.log(`  [FAIL] ${msg}`);
      failures.push(msg);
    }
  };

  try {
    console.log(`\nPhase 6 Weekly Puzzle, Community & Hub E2E [${mode === 'dev' ? 'Dev StrictMode' : 'Production Preview'}] @ ${server.url}`);

    // -------------------------------------------------------------------------
    // 1. C6: Fresh Lv 1 player on Weekly Puzzle (no stacked modals, <= 1 tip, boosters locked)
    // -------------------------------------------------------------------------
    {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page = await context.newPage();
      try {
        await page.goto(server.url, { waitUntil: 'domcontentloaded' });
        await page.evaluate(() => window.localStorage.clear());
        await page.reload({ waitUntil: 'domcontentloaded' });
        await dismissHomeModalsIfPresent(page, 3000);

        await tapElement(page, page.locator('.daily-stop'), 5000);
        await page.waitForTimeout(400);
        while (await handleInGameOverlays(page, { dismissFtue: true, dismissMechanicTips: false })) {
          await page.waitForTimeout(150);
        }

        await page.locator('.hud').waitFor({ state: 'visible', timeout: 8000 });
        // Wait for brief tier-intro ribbon ("HARD LEVEL") to clear so candidateMechanicTip is eligible
        await page.locator('.tier-intro').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
        await page.waitForTimeout(300);

        // Zero stacked Feature Unlock or Booster Unlock modals on Weekly Puzzle
        assert.equal(
          await page.locator('#feature-title').count(),
          0,
          'Weekly Puzzle must NOT render blocking Feature Unlock modals',
        );
        assert.equal(
          await page.locator('#booster-unlock-title').count(),
          0,
          'Weekly Puzzle must NOT render Booster Unlock modals for Lv 1 player',
        );

        // At most ONE non-blocking contextual mechanic tip banner at a time
        const initialTipsCount = await page.locator('.mechanic-tip-banner').count();
        assert.ok(initialTipsCount <= 1, `Expected at most 1 mechanic tip banner, saw ${initialTipsCount}`);

        // Verify all 4 boosters stay locked for a Lv 1 player (unlock levels 3, 4, 6, 9)
        const boosterStates = await page.evaluate(() => {
          const btns = Array.from(document.querySelectorAll('.booster-bar .booster'));
          return btns.map((b) => ({
            locked: b.classList.contains('booster-locked'),
            disabled: b.hasAttribute('disabled'),
            lvText: b.querySelector('.booster-lv')?.textContent?.trim() ?? '',
          }));
        });
        assert.equal(boosterStates.length, 4, 'Expected 4 booster slots in booster-bar');
        for (const b of boosterStates) {
          assert.equal(
            b.locked && b.disabled,
            true,
            `Lv 1 player on Weekly Puzzle must have locked/disabled boosters: ${JSON.stringify(b)}`,
          );
        }

        await saveScreenshot(page, 'phase6-weekly-single-tip.png');

        // Dismiss first contextual tip (if shown now or on first move), then verify NO 2nd tip pops in the same run
        let tipDismissed = false;
        const firstTip = page.locator('.mechanic-tip-banner');
        if ((await firstTip.count()) > 0 && (await firstTip.first().isVisible())) {
          await tapElement(page, firstTip.locator('.ftue-guide-dismiss').first(), 4000);
          await page.waitForTimeout(200);
          tipDismissed = true;
        }
        for (let i = 0; i < 4; i += 1) {
          const selectable = page.locator('.tray-block.row-0.is-selectable:not(.is-locked)').first();
          if ((await selectable.count()) > 0 && (await selectable.isVisible())) {
            await tapElement(page, selectable, 3000);
            await page.waitForTimeout(200);
          }
          assert.equal(
            await page.locator('#feature-title').count(),
            0,
            'Feature Unlock modal must never appear mid-run on Weekly Puzzle',
          );
          const tipCountNow = await page.locator('.mechanic-tip-banner').count();
          assert.ok(tipCountNow <= 1, `Expected at most 1 mechanic tip banner at a time, saw ${tipCountNow}`);
          if (tipDismissed) {
            assert.equal(
              tipCountNow,
              0,
              'Dismissed mechanic tip must NOT stack a second tip in the same Weekly Puzzle run',
            );
          } else if (tipCountNow === 1) {
            await tapElement(page, page.locator('.mechanic-tip-banner .ftue-guide-dismiss').first(), 4000);
            await page.waitForTimeout(200);
            tipDismissed = true;
          }
        }

        console.log(`  [PASS] C6 Weekly Puzzle Lv 1: 0 blocking modals, ${initialTipsCount} initial non-blocking tip, tipDismissed=${tipDismissed}, all 4 boosters locked`);
      } finally {
        await context.close();
      }
    }

    // -------------------------------------------------------------------------
    // 2. Ranks -> Showdown Navigation before Level 10, Past Spotlights, Hometown Perks, Christmas Collection
    // -------------------------------------------------------------------------
    {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page = await context.newPage();
      try {
        await page.goto(server.url, { waitUntil: 'domcontentloaded' });
        await page.evaluate(() => window.localStorage.clear());
        await page.reload({ waitUntil: 'domcontentloaded' });
        const baseProg = await readStorageJson(page, PROGRESS_KEY);
        await writeStorageJson(page, PROGRESS_KEY, {
          ...(baseProg ?? {}),
          cleared: [],
          homeCounty: 'Clay County',
          seenFeatures: ['welcome-intro'],
        });
        await page.reload({ waitUntil: 'domcontentloaded' });
        await dismissHomeModalsIfPresent(page, 2500);

        // 2a. Ranks tab on Lv 1 player: Showdown navigation & eligibility messaging
        await tapElement(page, page.locator('.bottom-nav .nav-item:has(.nav-ranks)'), 5000);
        await page.waitForTimeout(400);

        const ranksText = (await page.locator('.tab-body').textContent()) ?? '';
        assert.ok(
          /Level 10|Lv\.?\s*10/i.test(ranksText),
          `Expected Level 10 Prize Board eligibility messaging on Ranks tab for Lv 1 player`,
        );

        const showdownSubTab = page.locator(
          '.ranks-subtabs button:has-text("Showdown"), [role="tab"]:has-text("Showdown"), button:has-text("Showdown")',
        ).first();
        await showdownSubTab.waitFor({ state: 'visible', timeout: 5000 });
        await tapElement(page, showdownSubTab, 5000);
        await page.locator('.showdown-panel').waitFor({ state: 'visible', timeout: 5000 });
        await saveScreenshot(page, 'phase6-ranks-showdown-lv1.png');
        console.log('  [PASS] Ranks sub-navigation: Showdown accessible inside Ranks before Level 10 with eligibility note');

        // 2b. Map tab -> Past Weekly Spotlights clean attribution & deduplication
        await tapElement(page, page.locator('.bottom-nav .nav-item:has(.nav-postcards)'), 5000);
        await page.waitForTimeout(1200);
        const pastCards = await page.evaluate(() => {
          return Array.from(document.querySelectorAll('.past-weekly-card')).map((card) => ({
            date: card.querySelector('.past-weekly-date')?.textContent?.trim() ?? '',
            title: card.querySelector('b')?.textContent?.trim() ?? '',
            meta: card.querySelector('small')?.textContent?.trim() ?? '',
            fullText: card.textContent?.trim() ?? '',
          }));
        });
        const seenKeys = new Set();
        let pastClean = true;
        for (const card of pastCards) {
          if (/unknown county/i.test(card.fullText)) {
            check(false, `Past Weekly Spotlight leaked "Unknown County": ${JSON.stringify(card)}`);
            pastClean = false;
          }
          if (/\bby studio\b|\bstudio\b/i.test(card.meta)) {
            check(false, `Past Weekly Spotlight leaked "Studio" neighbor attribution: ${JSON.stringify(card)}`);
            pastClean = false;
          }
          const dedupeKey = `${card.date}|${card.title}`.toLowerCase();
          if (seenKeys.has(dedupeKey)) {
            check(false, `Duplicate Past Weekly Spotlight entry found: ${JSON.stringify(card)}`);
            pastClean = false;
          }
          seenKeys.add(dedupeKey);
        }
        const archiveEl = page.locator('.past-weekly-archive');
        if ((await archiveEl.count()) > 0) {
          await archiveEl.first().scrollIntoViewIfNeeded().catch(() => {});
          await page.waitForTimeout(200);
        }
        await saveScreenshot(page, 'phase6-past-weekly-spotlights.png');
        if (pastClean) {
          console.log(`  [PASS] Past Weekly Spotlights (${pastCards.length} cards checked): deduplicated & clean attribution`);
        }

        // 2c. Home -> Hometown Hub Neighbor Perks + See All Nearby Perks -> OffersModal
        await tapElement(page, page.locator('.bottom-nav .nav-item:has(.nav-home)'), 5000);
        await page.waitForTimeout(300);
        await tapElement(page, page.locator('.hometown-home-pin'), 5000);
        await page.locator('#hometown-hub-title').waitFor({ state: 'visible', timeout: 5000 });
        await page.locator('#hometown-perks-heading').waitFor({ state: 'visible', timeout: 5000 });

        const perksSectionText = (await page.locator('section:has(#hometown-perks-heading)').textContent()) ?? '';
        const hasRealOrEmpty =
          /No active local perks around Clay County/i.test(perksSectionText) ||
          (await page.locator('.hometown-perk-card').count()) > 0;
        assert.equal(hasRealOrEmpty, true, `Expected eligible perks or honest empty state, got: ${perksSectionText}`);

        await page.waitForTimeout(350);
        await saveScreenshot(page, 'phase6-hometown-perks.png');

        const seeAllPerksBtn = page.locator('button:has-text("See All Nearby Perks")');
        await seeAllPerksBtn.waitFor({ state: 'visible', timeout: 5000 });
        await tapElement(page, seeAllPerksBtn, 5000);
        await page.locator('#offers-modal-title').waitFor({ state: 'visible', timeout: 5000 });
        await tapElement(page, page.locator('.offers-discovery-sheet .sheet-close, .overlay .sheet-close').first(), 4000);
        console.log('  [PASS] Hometown Hub Neighbor Perks visible & See All Nearby Perks opens OffersModal');

        // 2d. Seasonal Collection: Christmas Across Iowa verified winter imagery (no spring/summer leaks)
        await tapElement(page, page.locator('.home-seasonal-pill'), 5000);
        await page.locator('.seasonal-album-modal').waitFor({ state: 'visible', timeout: 5000 });
        await page.waitForTimeout(500);

        const seasonalAudit = await page.evaluate(() => {
          const title = document.querySelector('#seasonal-album-title')?.textContent?.trim() ?? '';
          const cards = Array.from(document.querySelectorAll('.sa-card')).map((card) => {
            const img = card.querySelector('.sa-card-photo img');
            return {
              text: card.textContent?.trim() ?? '',
              imgSrc: img?.getAttribute('src') ?? null,
              imgLoaded: Boolean(img && img.complete && img.naturalWidth > 0),
            };
          });
          return { title, cards };
        });
        assert.ok(/Christmas Across Iowa/i.test(seasonalAudit.title), `Expected Christmas Across Iowa, got ${seasonalAudit.title}`);
        assert.equal(seasonalAudit.cards.length, 8, `Expected 8 cards in Christmas Across Iowa, got ${seasonalAudit.cards.length}`);

        const forbiddenPatterns = [/tulip time/i, /pella/i, /effigy mounds/i, /american gothic/i];
        for (const card of seasonalAudit.cards) {
          for (const pat of forbiddenPatterns) {
            assert.equal(
              pat.test(card.text),
              false,
              `Christmas Across Iowa still contains spring/summer entry (${pat}): ${card.text}`,
            );
          }
          assert.equal(card.imgLoaded, true, `Seasonal card image failed to load: ${JSON.stringify(card)}`);
        }

        await saveScreenshot(page, 'phase6-christmas-collection.png');
        console.log('  [PASS] Christmas Across Iowa: 8 seasonally appropriate cards, all images loaded');
      } finally {
        await context.close();
      }
    }

    if (failures.length > 0) {
      throw new Error(`Phase 6 checks failed (${failures.length}):\n  - ${failures.join('\n  - ')}`);
    }
  } finally {
    await browser.close();
    await server.close();
  }
}

if (
  import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` ||
  process.argv[1]?.endsWith('phase6-weekly-community.mjs')
) {
  const modeArg = process.argv.find((a) => a.startsWith('--mode='));
  const mode = modeArg ? modeArg.split('=')[1] : 'dev';
  runPhase6WeeklyCommunitySuite({ mode }).catch((err) => {
    console.error('Phase 6 Weekly & Community E2E suite failed:', err);
    process.exitCode = 1;
  });
}
