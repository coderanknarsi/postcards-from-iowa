import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PROGRESS_KEY,
  ROOT_DIR,
  launchBrowser,
  playCurrentLevelOrganically,
  readStorageJson,
  saveScreenshot,
  startCampaignFromHome,
  startViteServer,
  tapElement,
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

/** Authentic full-detail mosaic dimensions for Madison County (no degraded <20x20 shrink). */
const EXPECTED_MADISON_BOARD_SIZES = {
  'madison-1': '26x26',
  'madison-2': '20x20',
  'madison-3': '28x28',
  'madison-4': '28x28',
  'madison-5': '27x27',
  'madison-6': '26x26',
  'madison-7': '24x24',
  'madison-8': '34x34',
  'madison-9': '35x35',
  'madison-10': '36x36',
};

function parseClockToSeconds(text) {
  const m = /(\d+):(\d{2})/.exec(text || '');
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

async function seedUpToLevel(page, baseUrl, targetLevelId) {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });
  const baseProgress = await readStorageJson(page, PROGRESS_KEY);

  const cleared = [];
  const stars = {};
  const bestTimes = {};
  const bestScores = {};
  const claimedMilestones = [];
  for (let id = 1; id < targetLevelId; id += 1) {
    const key = MADISON_KEYS[id - 1];
    cleared.push(key);
    stars[key] = 3;
    bestTimes[key] = 45;
    bestScores[key] = 3500;
    claimedMilestones.push(`first:${key}`, `star3:${key}`);
  }

  await writeStorageJson(page, PROGRESS_KEY, {
    ...(baseProgress ?? {}),
    cleared,
    coins: 500,
    popCans: cleared.length * 12,
    stars,
    bestTimes,
    bestScores,
    claimedMilestones,
    speedBoostMs: 15 * 60 * 1000,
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
}

/**
 * Verifies restored Madison County mosaic authenticity, rolling county progression,
 * and organic browser solvability (treating completion-time targets as flexible guidance
 * so visual identity and recognizable landmark mosaics always take precedence).
 */
export async function runPhase4PacingSuite({ mode = 'dev', onlyLevel = null, playAll = false } = {}) {
  // 1. Static authenticity check across ALL 10 Madison County levels from reports/level-audit.json
  const auditPath = path.join(ROOT_DIR, 'reports', 'level-audit.json');
  assert.ok(fs.existsSync(auditPath), 'reports/level-audit.json must exist before running Phase 4 suite');
  const audit = JSON.parse(fs.readFileSync(auditPath, 'utf8'));
  const madisonAudit = audit.levels.filter((l) => l.county === 'Madison County');
  assert.equal(madisonAudit.length, 10, 'Expected 10 Madison County levels in level-audit.json');

  for (const lvl of madisonAudit) {
    const expectedSize = EXPECTED_MADISON_BOARD_SIZES[lvl.key];
    assert.equal(
      lvl.boardSize,
      expectedSize,
      `${lvl.key} must preserve full recognizable mosaic resolution (${expectedSize}), got ${lvl.boardSize}`,
    );
    assert.ok(
      lvl.tileCount >= 200,
      `${lvl.key} must preserve full landmark detail (>= 200 tiles), got ${lvl.tileCount}`,
    );
    assert.equal(lvl.solverStatus, 'solved_booster_free', `${lvl.key} must remain booster-free solvable`);
    assert.equal(lvl.engineReplayOk, true, `${lvl.key} must replay cleanly in real engine`);
    assert.equal(lvl.humanSolvableStatus, 'human_solvable', `${lvl.key} must remain human_solvable`);
  }
  assert.equal(madisonAudit[0].difficultyTag, 'easy', 'Madison Step 1 must open Easy');
  assert.equal(madisonAudit[1].difficultyTag, 'easy', 'Madison Step 2 must remain Easy (rolling county opener)');
  assert.equal(madisonAudit[8].difficultyTag, 'very_hard', 'Madison Step 9 must reflect Super Hard / Very Hard');
  assert.equal(madisonAudit[9].difficultyTag, 'county_finale', 'Madison Step 10 must be County Finale');

  const server = await startViteServer({ mode });
  const browser = await launchBrowser();
  const measurements = [];
  const failures = [];

  // Default organic browser check covers early openers (Lv 1, 2, 3) cleanly; pass --all for all 10 stops.
  const targetLevels =
    onlyLevel !== null ? [onlyLevel] : playAll ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] : [1, 2, 3];

  try {
    console.log(
      `\nPhase 4 Restored Mosaic & Rolling Pacing E2E [${mode === 'dev' ? 'Dev StrictMode' : 'Production Preview'}] @ ${server.url}`,
    );
    console.log('  [PASS] All 10 Madison County mosaics verified at original full resolution (20x20..36x36) & rolling county tiers');

    for (const levelId of targetLevels) {
      const key = MADISON_KEYS[levelId - 1];
      const auditRow = madisonAudit[levelId - 1];
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page = await context.newPage();

      try {
        await seedUpToLevel(page, server.url, levelId);
        await startCampaignFromHome(page);

        let attempts = 1;
        let res = await playCurrentLevelOrganically(page, {
          speed: 2,
          maxDurationMs: 300_000,
          onZeroTilesWithoutVictoryScreenshot: `phase4-lv${levelId}-missing-victory.png`,
        });

        while (res.outcome !== 'victory' && attempts < 3) {
          attempts += 1;
          const retryBtn = page.locator('.failed-btn-primary');
          await tapElement(page, retryBtn, 5000);
          res = await playCurrentLevelOrganically(page, {
            speed: 2,
            maxDurationMs: 300_000,
          });
        }

        if (res.outcome !== 'victory') {
          const msg = `Level ${levelId} (${key}) failed to clear organically (outcome=${res.outcome})`;
          console.log(`  [FAIL] Lv.${String(levelId).padStart(2, ' ')} (${key.padEnd(10)}) | ${msg}`);
          failures.push(msg);
          continue;
        }

        const victoryTimeText = (await page.locator('.stat-time-pill').textContent().catch(() => '')) ?? '';
        const victoryClockSec = parseClockToSeconds(victoryTimeText);
        const prog = await readStorageJson(page, PROGRESS_KEY);
        const bestTimeSec = typeof prog?.bestTimes?.[key] === 'number' ? prog.bestTimes[key] : null;
        const normSec = bestTimeSec ?? victoryClockSec;
        const wallPlaySec = Number((res.playFromFirstMoveWallMs / 1000).toFixed(1));

        if (levelId === 1) {
          await saveScreenshot(page, 'phase4-lv1-restored.png');
        } else if (levelId === 2) {
          await saveScreenshot(page, 'phase4-lv2-restored.png');
        } else if (levelId === 10) {
          await saveScreenshot(page, 'phase4-lv10-restored.png');
        }

        const row = {
          levelId,
          key,
          boardSize: auditRow.boardSize,
          tileCount: auditRow.tileCount,
          tier: auditRow.tier,
          difficultyTag: auditRow.difficultyTag,
          moves: res.moves,
          attempts,
          wallPlaySec,
          normSec,
          victoryClockText: victoryTimeText.trim(),
          guidanceBand: auditRow.estimatedDurationBand,
          passed: true,
        };
        measurements.push(row);
        console.log(
          `  [PASS] Lv.${String(levelId).padStart(2, ' ')} (${key.padEnd(10)}) | ${auditRow.boardSize} (${auditRow.tileCount} tiles, ${auditRow.tier}) | norm=${normSec}s | wall2x=${wallPlaySec}s | moves=${res.moves} | guidance=${auditRow.estimatedDurationBand}`,
        );
      } finally {
        await context.close();
      }
    }

    if (failures.length > 0) {
      throw new Error(`Phase 4 restored-mosaic organic checks failed:\n  - ${failures.join('\n  - ')}`);
    }

    return measurements;
  } finally {
    await browser.close();
    await server.close();
  }
}

if (
  import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` ||
  process.argv[1]?.endsWith('phase4-pacing.mjs')
) {
  const levelArg = process.argv.find((a) => a.startsWith('--level='));
  const modeArg = process.argv.find((a) => a.startsWith('--mode='));
  const playAll = process.argv.includes('--all');
  const onlyLevel = levelArg ? Number(levelArg.split('=')[1]) : null;
  const mode = modeArg ? modeArg.split('=')[1] : 'dev';
  runPhase4PacingSuite({ mode, onlyLevel, playAll }).catch((err) => {
    console.error('Phase 4 Restored Mosaic & Rolling Pacing E2E suite failed:', err);
    process.exitCode = 1;
  });
}
