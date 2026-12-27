import assert from 'node:assert/strict';
import {
  PROGRESS_KEY,
  dismissHomeModalsIfPresent,
  handleInGameOverlays,
  launchBrowser,
  readStorageJson,
  saveScreenshot,
  startCampaignFromHome,
  startViteServer,
  tapElement,
  writeStorageJson,
} from './helpers.mjs';

const VIEWPORTS = [
  { name: '375x667', width: 375, height: 667 },
  { name: '390x844', width: 390, height: 844 },
  { name: '430x932', width: 430, height: 932 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '1280x800', width: 1280, height: 800 },
];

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

function rectsOverlap(a, b, pad = 0) {
  return !(
    a.right <= b.left + pad ||
    a.left >= b.right - pad ||
    a.bottom <= b.top + pad ||
    a.top >= b.bottom - pad
  );
}

async function seedProgressForVisualQa(page, baseUrl, unlockedLevel = 9) {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });
  const baseProgress = await readStorageJson(page, PROGRESS_KEY);

  const cleared = MADISON_KEYS.slice(0, unlockedLevel - 1);
  const stars = {};
  const bestTimes = {};
  const bestScores = {};
  const claimedMilestones = [];
  for (const key of cleared) {
    stars[key] = 3;
    bestTimes[key] = 32;
    bestScores[key] = 3500;
    claimedMilestones.push(`first:${key}`, `star3:${key}`);
  }

  await writeStorageJson(page, PROGRESS_KEY, {
    ...(baseProgress ?? {}),
    cleared,
    coins: 500,
    popCans: 120,
    homeCounty: 'Clay County',
    stars,
    bestTimes,
    bestScores,
    claimedMilestones,
    seenFeatures: [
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
    ],
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await dismissHomeModalsIfPresent(page, 2500);
}

async function checkVisibleInputsHaveIdAndName(page, contextLabel) {
  const missing = await page.evaluate(() => {
    const fields = Array.from(document.querySelectorAll('input, select, textarea'));
    const bad = [];
    for (const el of fields) {
      const style = window.getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      if (style.display === 'none' || style.visibility === 'hidden' || rect.width === 0 || rect.height === 0) {
        continue;
      }
      const id = el.getAttribute('id')?.trim();
      const name = el.getAttribute('name')?.trim();
      if (!id || !name) {
        bad.push({
          tag: el.tagName.toLowerCase(),
          type: el.getAttribute('type') ?? '',
          id: id ?? null,
          name: name ?? null,
          ariaLabel: el.getAttribute('aria-label') ?? null,
          placeholder: el.getAttribute('placeholder') ?? null,
        });
      }
    }
    return bad;
  });
  assert.equal(
    missing.length,
    0,
    `Form fields missing explicit id/name in ${contextLabel}: ${JSON.stringify(missing)}`,
  );
}

async function checkMultiLineChunkyNoClip(page, containerSelector, contextLabel) {
  const clipped = await page.evaluate((sel) => {
    const root = document.querySelector(sel);
    if (!root) return [];
    const btns = Array.from(root.querySelectorAll('button.chunky'));
    const issues = [];
    for (const btn of btns) {
      const rect = btn.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (btn.scrollHeight > btn.clientHeight + 2) {
        issues.push({
          text: btn.textContent?.trim(),
          scrollHeight: btn.scrollHeight,
          clientHeight: btn.clientHeight,
        });
      }
    }
    return issues;
  }, containerSelector);
  assert.equal(
    clipped.length,
    0,
    `Multi-line .chunky buttons clipped in ${contextLabel}: ${JSON.stringify(clipped)}`,
  );
}

export async function runPhase5VisualA11ySuite({ mode = 'dev' } = {}) {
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
    console.log(`\nPhase 5 Visual, Navigation & A11y E2E [${mode === 'dev' ? 'Dev StrictMode' : 'Production Preview'}] @ ${server.url}`);

    // 1. Multi-viewport Home, Navigation (C2), Scroll Reset, Raccoon Bubble (C4), Overlaps, and A11y
    for (const vp of VIEWPORTS) {
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await context.newPage();

      try {
        await seedProgressForVisualQa(page, server.url, 9);

        // Check bottom-nav aria-labels on ALL nav items (including inactive tabs)
        const navInfo = await page.evaluate(() => {
          const items = Array.from(document.querySelectorAll('.bottom-nav .nav-item'));
          return items.map((btn) => ({
            ariaLabel: btn.getAttribute('aria-label')?.trim() ?? '',
            active: btn.classList.contains('active'),
            rect: btn.getBoundingClientRect().toJSON(),
          }));
        });
        assert.equal(navInfo.length, 4, 'Expected 4 bottom-nav buttons');
        for (const item of navInfo) {
          assert.ok(item.ariaLabel.length > 0, `Bottom nav button missing aria-label (${vp.name})`);
        }

        // Check C2: bottom nav visible on Home, Shop, Ranks, Map + internal scroll + scrollTop reset
        const tabsToCheck = [
          { sel: '.nav-home', name: 'Home' },
          { sel: '.nav-shop', name: 'Shop' },
          { sel: '.nav-ranks', name: 'Ranks' },
          { sel: '.nav-postcards', name: 'Map' },
        ];
        for (const t of tabsToCheck) {
          await tapElement(page, page.locator(`.bottom-nav .nav-item:has(${t.sel})`), 5000);
          await page.waitForTimeout(200);

          const navRect = await page.locator('.bottom-nav').boundingBox();
          assert.ok(navRect, `Bottom nav missing on ${t.name} (${vp.name})`);
          assert.ok(
            navRect.y >= 0 && navRect.y + navRect.height <= vp.height + 1,
            `Bottom nav off-screen on ${t.name} (${vp.name}): y=${navRect.y}, h=${navRect.height}, vpH=${vp.height}`,
          );

          // Verify scrollTop resets to 0 when switching into this tab
          const scrollTopOnEnter = await page.evaluate(() => {
            const tb = document.querySelector('.tab-body');
            return tb ? tb.scrollTop : 0;
          });
          assert.equal(
            scrollTopOnEnter,
            0,
            `Expected .tab-body scrollTop === 0 on switching to ${t.name} (${vp.name}), got ${scrollTopOnEnter}`,
          );

          // Scroll down internally if scrollable, then verify bottom-nav stays visible & no stale scroll on switch
          const scrollMetrics = await page.evaluate(() => {
            const tb = document.querySelector('.tab-body');
            if (!tb) return { scrollHeight: 0, clientHeight: 0, scrollTop: 0 };
            tb.scrollTop = tb.scrollHeight;
            return {
              scrollHeight: tb.scrollHeight,
              clientHeight: tb.clientHeight,
              scrollTop: tb.scrollTop,
            };
          });
          if (t.name === 'Shop') {
            await page.waitForTimeout(100);
            const footerCheck = await page.evaluate(() => {
              const nav = document.querySelector('.bottom-nav')?.getBoundingClientRect();
              const disc = document.querySelector('.shop-tab .noads-disclaimer')?.getBoundingClientRect();
              return { navTop: nav?.top ?? null, discBottom: disc?.bottom ?? null };
            });
            if (footerCheck.navTop !== null && footerCheck.discBottom !== null) {
              assert.ok(
                footerCheck.discBottom <= footerCheck.navTop + 1,
                `Shop footer overlaps bottom nav (${vp.name}): discBottom=${footerCheck.discBottom}, navTop=${footerCheck.navTop}`,
              );
            }
          }
          if (t.name === 'Ranks' || t.name === 'Map') {
            await checkVisibleInputsHaveIdAndName(page, `${t.name} (${vp.name})`);
          }
          assert.ok(scrollMetrics.clientHeight > 0, `Tab body missing clientHeight on ${t.name}`);
        }

        // Return to Home tab for C4 & Home layout checks
        await tapElement(page, page.locator('.bottom-nav .nav-item:has(.nav-home)'), 5000);
        await page.waitForTimeout(200);

        // C4: Tap raccoon mascot -> speech bubble visible, in viewport, unobstructed
        await tapElement(page, page.locator('.mascot-button'), 5000);
        const quip = page.locator('.tilly-quip');
        await quip.waitFor({ state: 'visible', timeout: 4000 });
        // Allow quip-fade (0% -> 8% of 3.2s = 256ms) to reach full opacity plateau
        await page.waitForTimeout(400);
        const quipCheck = await page.evaluate((viewport) => {
          const el = document.querySelector('.tilly-quip');
          const mascotBtn = document.querySelector('.mascot-button');
          if (!el || !mascotBtn) return { found: false };
          const r = el.getBoundingClientRect();
          const style = window.getComputedStyle(el);
          const mascotZ = Number(window.getComputedStyle(mascotBtn).zIndex) || 0;
          const sign = document.querySelector('.home-region-sign');
          const signZ = sign ? Number(window.getComputedStyle(sign).zIndex) || 0 : 0;
          const signRect = sign ? sign.getBoundingClientRect() : null;
          const overlapsSign = signRect
            ? !(r.right <= signRect.left || r.left >= signRect.right || r.bottom <= signRect.top || r.top >= signRect.bottom)
            : false;
          const unobstructed = !overlapsSign || mascotZ > signZ;
          return {
            found: true,
            text: el.textContent?.trim() ?? '',
            opacity: Number(style.opacity),
            visibility: style.visibility,
            rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height },
            mascotZ,
            signZ,
            overlapsSign,
            unobstructed,
          };
        }, vp);
        assert.equal(quipCheck.found, true, `Speech bubble missing (${vp.name})`);
        assert.ok(quipCheck.text.length > 0, `Speech bubble empty (${vp.name})`);
        assert.ok(quipCheck.opacity > 0.9 && quipCheck.visibility === 'visible', `Speech bubble hidden (${vp.name}): ${JSON.stringify(quipCheck)}`);
        assert.ok(
          quipCheck.rect.left >= 0 &&
            quipCheck.rect.top >= 0 &&
            quipCheck.rect.right <= vp.width &&
            quipCheck.rect.bottom <= vp.height,
          `Speech bubble clipped outside viewport (${vp.name}): ${JSON.stringify(quipCheck.rect)}`,
        );
        assert.equal(
          quipCheck.unobstructed,
          true,
          `Speech bubble occluded by home sign (${vp.name}): ${JSON.stringify(quipCheck)}`,
        );

        // Save screenshot right while speech bubble is visible so all 5 viewports have visual evidence
        await saveScreenshot(page, `phase5-home-${vp.name}.png`);

        // Home pins & red barn + meadow foreground props non-overlap checks
        const homeLayout = await page.evaluate(() => {
          const box = (sel) => {
            const el = document.querySelector(sel);
            return el ? el.getBoundingClientRect().toJSON() : null;
          };
          const barnRectEl = document.querySelector('.farm-scene rect[fill="#d23c32"]');
          const barnGroup = barnRectEl?.parentElement;
          const picnicBasket = document.querySelector('.mascot g[transform*="14 96"]');
          const daisy = document.querySelector('.mascot g[style*="304px 169px"]');
          const coneflower = document.querySelector('.mascot .meadow-sway-3');
          return {
            passport: box('.home-passport-chip'),
            seasonal: box('.home-seasonal-pill'),
            nextStop: box('.next-stop'),
            dailyStop: box('.daily-stop'),
            sharePin: box('.share-postcard-pin'),
            hometownPin: box('.hometown-home-pin'),
            barn: barnGroup ? barnGroup.getBoundingClientRect().toJSON() : null,
            picnicBasket: picnicBasket ? picnicBasket.getBoundingClientRect().toJSON() : null,
            daisy: daisy ? daisy.getBoundingClientRect().toJSON() : null,
            coneflower: coneflower ? coneflower.getBoundingClientRect().toJSON() : null,
          };
        });
        if (homeLayout.passport && homeLayout.seasonal) {
          check(
            !rectsOverlap(homeLayout.passport, homeLayout.seasonal, 2),
            `Passport & seasonal pill overlap (${vp.name}): passport=${JSON.stringify(homeLayout.passport)}, seasonal=${JSON.stringify(homeLayout.seasonal)}`,
          );
        }
        if (homeLayout.seasonal && homeLayout.dailyStop) {
          check(
            !rectsOverlap(homeLayout.seasonal, homeLayout.dailyStop, 2),
            `Seasonal pill & Weekly Puzzle overlap (${vp.name}): seasonal=${JSON.stringify(homeLayout.seasonal)}, daily=${JSON.stringify(homeLayout.dailyStop)}`,
          );
        }
        if (homeLayout.hometownPin && homeLayout.barn) {
          check(
            !rectsOverlap(homeLayout.hometownPin, homeLayout.barn, 2),
            `Clay County pin & red barn overlap (${vp.name}): pin=${JSON.stringify(homeLayout.hometownPin)}, barn=${JSON.stringify(homeLayout.barn)}`,
          );
        }
        if (vp.width <= 390) {
          if (homeLayout.sharePin && homeLayout.picnicBasket) {
            check(
              !rectsOverlap(homeLayout.sharePin, homeLayout.picnicBasket, 1),
              `+ Postcard pin & picnic basket overlap (${vp.name}): pin=${JSON.stringify(homeLayout.sharePin)}, basket=${JSON.stringify(homeLayout.picnicBasket)}`,
            );
          }
          if (homeLayout.hometownPin && homeLayout.daisy) {
            check(
              !rectsOverlap(homeLayout.hometownPin, homeLayout.daisy, 1),
              `Clay County pin & prairie daisy overlap (${vp.name}): pin=${JSON.stringify(homeLayout.hometownPin)}, daisy=${JSON.stringify(homeLayout.daisy)}`,
            );
          }
          if (homeLayout.hometownPin && homeLayout.coneflower) {
            check(
              !rectsOverlap(homeLayout.hometownPin, homeLayout.coneflower, 1),
              `Clay County pin & coneflower overlap (${vp.name}): pin=${JSON.stringify(homeLayout.hometownPin)}, flower=${JSON.stringify(homeLayout.coneflower)}`,
            );
          }
        }

        console.log(`  [CHECK] Viewport ${vp.name}: C2 bottom-nav/scroll, C4 raccoon bubble, Home layout & nav A11y`);
      } finally {
        await context.close();
      }
    }

    // 2. Detailed Component, Contrast (C3), Copy, C5 Difficulty Consistency, Modals & AdMob Checks at 390x844
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();

    try {
      await seedProgressForVisualQa(page, server.url, 9);

      // C3 & Map checks: inactive Postcards filter pills, Map ★ orphan wrap, <svg class="iowa-map"> A11y
      await tapElement(page, page.locator('.bottom-nav .nav-item:has(.nav-postcards)'), 5000);
      await page.locator('.album-filter-pills').waitFor({ state: 'visible', timeout: 5000 });

      const filterContrast = await page.evaluate(() => {
        const parseRgb = (str) => {
          const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(str || '');
          if (!m) return { r: 0, g: 0, b: 0, a: 0 };
          return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: m[4] === undefined ? 1 : Number(m[4]) };
        };
        const lum = ({ r, g, b }) => {
          const f = (c) => {
            const s = c / 255;
            return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
          };
          return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
        };
        const buttons = Array.from(document.querySelectorAll('.album-filter-pills button'));
        return buttons.map((btn) => {
          const cs = window.getComputedStyle(btn);
          const fg = parseRgb(cs.color);
          const bg = parseRgb(cs.backgroundColor);
          const l1 = lum(fg);
          const l2 = lum(bg);
          const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
          return {
            text: btn.textContent?.trim(),
            active: btn.classList.contains('on'),
            bgAlpha: bg.a,
            contrastRatio: Number(ratio.toFixed(2)),
          };
        });
      });
      assert.equal(filterContrast.length, 3, 'Expected All, Favorites, By County tabs');
      for (const tab of filterContrast) {
        assert.ok(tab.bgAlpha >= 0.85, `Postcard tab "${tab.text}" background too transparent (a=${tab.bgAlpha})`);
        assert.ok(tab.contrastRatio >= 4.5, `Postcard tab "${tab.text}" contrast too low (${tab.contrastRatio}:1)`);
      }

      // Check <svg class="iowa-map"> does NOT have role="img"
      const iowaMapRole = await page.locator('svg.iowa-map').getAttribute('role');
      assert.notEqual(iowaMapRole, 'img', '<svg class="iowa-map"> must not use role="img" over interactive county buttons');

      // Check Map ★ orphan wrapping
      const starWrapCheck = await page.evaluate(() => {
        const sub = document.querySelector('.tab-sub');
        if (!sub) return { ok: true };
        const walker = document.createTreeWalker(sub, NodeFilter.SHOW_TEXT);
        let node;
        while ((node = walker.nextNode())) {
          const text = node.textContent || '';
          const idx = text.indexOf('★');
          if (idx > 0) {
            const rangeStar = document.createRange();
            rangeStar.setStart(node, idx);
            rangeStar.setEnd(node, idx + 1);
            const rangePrev = document.createRange();
            rangePrev.setStart(node, Math.max(0, idx - 2));
            rangePrev.setEnd(node, idx);
            const starRect = rangeStar.getBoundingClientRect();
            const prevRect = rangePrev.getBoundingClientRect();
            return {
              ok: Math.abs(starRect.top - prevRect.top) < 4,
              starTop: starRect.top,
              prevTop: prevRect.top,
            };
          }
        }
        return { ok: true };
      });
      assert.equal(starWrapCheck.ok, true, `Map header ★ wrapped onto orphan line: ${JSON.stringify(starWrapCheck)}`);
      await saveScreenshot(page, 'phase5-map-tabs-390x844.png');

      // Return to Home to test Modals: Seasonal Collection, Settings, Sweet Corn, Passport
      await tapElement(page, page.locator('.bottom-nav .nav-item:has(.nav-home)'), 5000);
      await page.waitForTimeout(200);

      // Seasonal Collection modal
      const seasonalPill = page.locator('.home-seasonal-pill');
      if ((await seasonalPill.count()) > 0 && (await seasonalPill.first().isVisible())) {
        await tapElement(page, seasonalPill.first(), 5000);
        await page.locator('.seasonal-album-modal').waitFor({ state: 'visible', timeout: 5000 });
        await page.waitForTimeout(350);
        const saMetrics = await page.evaluate(() => {
          const modal = document.querySelector('.seasonal-album-modal')?.getBoundingClientRect();
          const switcher = document.querySelector('.sa-switcher')?.getBoundingClientRect();
          const body = document.querySelector('.sa-body');
          return {
            modalHeight: modal?.height ?? 0,
            leftGap: modal?.left ?? 0,
            rightGap: modal ? window.innerWidth - modal.right : 0,
            switcherHeight: switcher?.height ?? 0,
            bodyClientHeight: body?.clientHeight ?? 0,
          };
        });
        check(saMetrics.switcherHeight >= 28, `Seasonal tab strip collapsed (h=${saMetrics.switcherHeight})`);
        check(saMetrics.bodyClientHeight >= 120, `Seasonal body collapsed (h=${saMetrics.bodyClientHeight})`);
        check(
          Math.abs(saMetrics.leftGap - saMetrics.rightGap) <= 4,
          `Seasonal modal not horizontally centered: leftGap=${saMetrics.leftGap.toFixed(1)}, rightGap=${saMetrics.rightGap.toFixed(1)}`,
        );
        await saveScreenshot(page, 'phase5-seasonal-390x844.png');
        await tapElement(page, page.locator('.seasonal-album-modal .sheet-close'), 4000);
      }

      // Settings modal: multi-line .chunky non-clipping + settings-body wrapper + inputs
      await tapElement(page, page.locator('button[aria-label="Settings"]'), 5000);
      await page.locator('.settings-sheet').waitFor({ state: 'visible', timeout: 5000 });
      await page.waitForTimeout(300);
      await checkMultiLineChunkyNoClip(page, '.settings-sheet', 'Settings');
      await checkVisibleInputsHaveIdAndName(page, 'Settings');
      await saveScreenshot(page, 'phase5-settings-390x844.png');
      await tapElement(page, page.locator('.settings-sheet .sheet-close'), 4000);

      // Sweet Corn modal: Weekly Puzzle copy + multi-line .chunky non-clipping
      await tapElement(page, page.locator('.diesel-pill'), 5000);
      await page.locator('.diesel-sheet, .sheet').first().waitFor({ state: 'visible', timeout: 5000 });
      await page.waitForTimeout(300);
      const dieselCopy = (await page.locator('.overlay .sheet, .overlay .diesel-sheet').first().textContent()) ?? '';
      check(!/Daily Puzzle/i.test(dieselCopy), `Sweet Corn modal still says "Daily Puzzle": ${dieselCopy}`);
      check(/Weekly Puzzle/i.test(dieselCopy), 'Sweet Corn modal should say "Weekly Puzzle"');
      await checkMultiLineChunkyNoClip(page, '.overlay', 'Sweet Corn modal');
      await tapElement(page, page.locator('.overlay .sheet-close').first(), 4000);

      // Passport modal: horizontal centering + Seasonal tab icon/text alignment
      await tapElement(page, page.locator('.home-passport-chip'), 5000);
      await page.locator('.ip-tabs').waitFor({ state: 'visible', timeout: 5000 });
      await page.waitForTimeout(300);
      const passportMetrics = await page.evaluate(() => {
        const modal = document.querySelector('.iowa-passport-modal')?.getBoundingClientRect();
        const tabs = Array.from(document.querySelectorAll('.ip-tabs .ip-tab'));
        const bad = [];
        for (const tab of tabs) {
          const icon = tab.querySelector('svg');
          const span = tab.querySelector('span');
          if (!icon || !span) continue;
          const ir = icon.getBoundingClientRect();
          const sr = span.getBoundingClientRect();
          const overlap = !(ir.right <= sr.left + 1 || ir.left >= sr.right - 1 || ir.bottom <= sr.top + 1 || ir.top >= sr.bottom - 1);
          if (overlap) {
            bad.push({ text: span.textContent?.trim(), ir: ir.toJSON(), sr: sr.toJSON() });
          }
        }
        return {
          leftGap: modal?.left ?? 0,
          rightGap: modal ? window.innerWidth - modal.right : 0,
          bad,
        };
      });
      check(
        Math.abs(passportMetrics.leftGap - passportMetrics.rightGap) <= 4,
        `Passport modal not horizontally centered: leftGap=${passportMetrics.leftGap.toFixed(1)}, rightGap=${passportMetrics.rightGap.toFixed(1)}`,
      );
      check(passportMetrics.bad.length === 0, `Passport tab icons overlap text: ${JSON.stringify(passportMetrics.bad)}`);
      await saveScreenshot(page, 'phase5-passport-390x844.png');
      await tapElement(page, page.locator('.iowa-passport-modal .sheet-close, .overlay .sheet-close').first(), 4000);

      // C5: Difficulty consistency on Level 9 (Home -> CountyIntro -> Gameplay HUD) + no AdMob banner in gameplay
      const homeDiff = (await page.locator('.play-level-meta').textContent())?.trim() ?? '';
      const playAria = (await page.locator('.play-button').getAttribute('aria-label')) ?? '';
      await startCampaignFromHome(page);

      await page.locator('.county-intro').waitFor({ state: 'visible', timeout: 5000 });
      const introDiff = (await page.locator('.county-intro-postmark').textContent())?.trim() ?? '';
      const introAria = (await page.locator('.county-intro').getAttribute('aria-label')) ?? '';

      while (await handleInGameOverlays(page, { dismissFtue: true })) {
        await page.waitForTimeout(100);
      }
      await page.locator('.hud .tier-badge').waitFor({ state: 'visible', timeout: 5000 });
      const hudDiff = (await page.locator('.hud .tier-badge').textContent())?.trim() ?? '';

      const norm = (s) => s.toLowerCase().replace(/\s+/g, ' ').trim();
      assert.ok(
        norm(homeDiff).includes(norm(hudDiff)) && norm(introDiff).includes(norm(hudDiff)),
        `C5 Difficulty mismatch on Level 9: home="${homeDiff}", playAria="${playAria}", intro="${introDiff}", introAria="${introAria}", hud="${hudDiff}"`,
      );
      assert.ok(
        norm(playAria).includes(norm(hudDiff)) && norm(introAria).includes(norm(hudDiff)),
        `C5 Difficulty aria-label mismatch on Level 9: playAria="${playAria}", introAria="${introAria}", hud="${hudDiff}"`,
      );

      // Verify persistent AdMob banner is absent during active puzzle gameplay
      const gameplayBannerCount = await page.locator('.gameplay-banner-slot').count();
      assert.equal(gameplayBannerCount, 0, 'Persistent AdMob gameplay banner must NOT appear in active puzzle gameplay');

      await saveScreenshot(page, 'phase5-game-no-adbanner-390x844.png');
      console.log(`  [CHECK] 390x844 QA checks: C3 filter contrast, C5 difficulty consistency ("${hudDiff}"), Seasonal/Settings/Passport/Sweet Corn layout, AdMob absent, A11y`);
    } finally {
      await context.close();
    }

    if (failures.length > 0) {
      throw new Error(`Phase 5 checks failed (${failures.length}):\n  - ${failures.join('\n  - ')}`);
    }
    console.log('  [PASS] All Phase 5 Visual, Navigation & A11y checks passed');
  } finally {
    await browser.close();
    await server.close();
  }
}

if (
  import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` ||
  process.argv[1]?.endsWith('phase5-visual-a11y.mjs')
) {
  const modeArg = process.argv.find((a) => a.startsWith('--mode='));
  const mode = modeArg ? modeArg.split('=')[1] : 'dev';
  runPhase5VisualA11ySuite({ mode }).catch((err) => {
    console.error('Phase 5 Visual & A11y E2E suite failed:', err);
    process.exitCode = 1;
  });
}
