// Gameplay Project 9 automated verification suite:
// 1. America/Chicago daily/weekly reset logic across Spring-Forward and Fall-Back DST transitions.
// 2. Idempotent claim protection (local claim keys + server claim hydration + SQL migration structural constraints).
// 3. Zero Pop Can leakage from any Daily Mail, Daily Mission, Daily Mission Bonus, or Weekly Road Trip reward.
// 4. Complementary Daily Mission generator never emits forbidden/coercive/unplayable objectives across 365+ days & all progression levels.
// 5. Non-punitive 7-day Daily Mail progression (missed days pause cleanly, never reset) & permanent stamps persist across weekly resets.
// 6. All-cleared campaign players (100/100) still progress Daily Missions and Weekly Road Trip via replays/Weekly Puzzles.
// 7. Victory overlapping progress bars never exceed 2 bars and prioritize newly completed / closest-to-complete milestones.
// Usage: npm run gameplay:p9:verify
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildSync } from 'esbuild';

const envDefines = {
  'import.meta.env.DEV': 'false',
  'import.meta.env.BASE_URL': '"/"',
  'import.meta.env.VITE_POSTHOG_KEY': '""',
  'import.meta.env.VITE_POSTHOG_HOST': '"https://us.i.posthog.com"',
  'import.meta.env.VITE_SUPABASE_URL': '""',
  'import.meta.env.VITE_SUPABASE_ANON_KEY': '""',
};

async function loadTs(entryPoint) {
  const res = buildSync({
    entryPoints: [entryPoint],
    bundle: true,
    format: 'esm',
    write: false,
    loader: { '.json': 'json' },
    define: envDefines,
  });
  return import(`data:text/javascript;base64,${Buffer.from(res.outputFiles[0].text).toString('base64')}`);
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

const eco = await loadTs('src/economyConfig.ts');
const metaMod = await loadTs('src/metaProgression.ts');
const prog = await loadTs('src/progress.ts');
const gameMod = await loadTs('src/game.ts');
const xp = await loadTs('src/xp.ts');

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${label}`);
}

console.log('Gameplay Project 9 Verification Suite');

// ---------------------------------------------------------------------------
// 1. America/Chicago Daily & Weekly Reset Logic Across DST Transitions
// ---------------------------------------------------------------------------
check('America/Chicago daily & weekly resets handle Spring-Forward (2026-03-08) and Fall-Back (2026-11-01) DST boundaries', () => {
  // Spring-Forward in 2026 is Sunday March 8 at 2:00 AM CST -> 3:00 AM CDT.
  // Sunday March 8, 2026 23:59:30 CDT = Monday March 9, 2026 04:59:30 UTC
  const beforeSpringMonday = Date.UTC(2026, 2, 9, 4, 59, 30);
  // Monday March 9, 2026 00:00:30 CDT = Monday March 9, 2026 05:00:30 UTC
  const afterSpringMonday = Date.UTC(2026, 2, 9, 5, 0, 30);

  assert.equal(xp.chicagoDateKey(beforeSpringMonday), '2026-03-08');
  assert.equal(xp.chicagoWeekKey(beforeSpringMonday), '2026-03-02');
  assert.equal(xp.chicagoDateKey(afterSpringMonday), '2026-03-09');
  assert.equal(xp.chicagoWeekKey(afterSpringMonday), '2026-03-09');

  let m = metaMod.defaultMetaProgression(beforeSpringMonday, 12);
  m = metaMod.recordMetaGameplayEvent(
    m,
    { tilesCollected: 800, starsEarned: 3, cleanClear: true, colorsCleared: 7, cratesDispatched: 20, mode: 'campaign' },
    { now: beforeSpringMonday, unlockedLevel: 12 },
  );
  assert.equal(m.weeklyRoadTrip.levelsCompleted, 1);
  assert.equal(m.dailyMissions.dayKey, '2026-03-08');

  // Crossing Monday 12:00 AM CDT resets both Daily Missions and Weekly Road Trip cleanly!
  const afterSpringSettle = metaMod.settleMetaPeriods(m, afterSpringMonday, 12);
  assert.equal(afterSpringSettle.dailyMissions.dayKey, '2026-03-09');
  assert.equal(afterSpringSettle.dailyMissions.missions[0].progress, 0);
  assert.equal(afterSpringSettle.weeklyRoadTrip.weekKey, '2026-03-09');
  assert.equal(afterSpringSettle.weeklyRoadTrip.levelsCompleted, 0);

  // Fall-Back in 2026 is Sunday November 1 at 2:00 AM CDT -> 1:00 AM CST (UTC-6).
  // Sunday Nov 1, 2026 23:59:30 CST = Monday Nov 2, 2026 05:59:30 UTC
  const beforeFallMonday = Date.UTC(2026, 10, 2, 5, 59, 30);
  // Monday Nov 2, 2026 00:00:30 CST = Monday Nov 2, 2026 06:00:30 UTC
  const afterFallMonday = Date.UTC(2026, 10, 2, 6, 0, 30);

  assert.equal(xp.chicagoDateKey(beforeFallMonday), '2026-11-01');
  assert.equal(xp.chicagoWeekKey(beforeFallMonday), '2026-10-26');
  assert.equal(xp.chicagoDateKey(afterFallMonday), '2026-11-02');
  assert.equal(xp.chicagoWeekKey(afterFallMonday), '2026-11-02');

  let mf = metaMod.defaultMetaProgression(beforeFallMonday, 25);
  mf = metaMod.recordMetaGameplayEvent(
    mf,
    { tilesCollected: 900, starsEarned: 3, cleanClear: true, colorsCleared: 8, cratesDispatched: 25, mode: 'campaign' },
    { now: beforeFallMonday, unlockedLevel: 25 },
  );
  const settledFall = metaMod.settleMetaPeriods(mf, afterFallMonday, 25);
  assert.equal(settledFall.dailyMissions.dayKey, '2026-11-02');
  assert.equal(settledFall.weeklyRoadTrip.weekKey, '2026-11-02');
  assert.equal(settledFall.weeklyRoadTrip.levelsCompleted, 0);
});

// ---------------------------------------------------------------------------
// 2. Non-Punitive Daily Mail, Permanent Stamps, and Idempotent Claims
// ---------------------------------------------------------------------------
check('Daily Mail pauses without resetting on missed days, awards permanent Day 7 stamp, and blocks duplicate claims', () => {
  const day1 = Date.UTC(2026, 5, 1, 18, 0, 0); // 2026-06-01 CT
  let p = prog.defaultProgress(day1);
  let m = metaMod.defaultMetaProgression(day1, 10);
  const startPopCans = p.popCans;

  // Claim Day 1
  const c1 = metaMod.claimDailyMail(m, p, { now: day1, random: () => 0 });
  assert.equal(c1.claimed, true);
  assert.equal(c1.duplicate, false);
  assert.equal(c1.progress.coins, p.coins + eco.DAILY_MAIL_DAYS[0].payout.coins);
  assert.equal(c1.progress.popCans, startPopCans, 'Daily Mail must award 0 Pop Cans');
  m = c1.meta;
  p = c1.progress;

  // Duplicate claim same Chicago day -> strictly blocked
  const dup1 = metaMod.claimDailyMail(m, p, { now: day1 + 60_000, random: () => 0 });
  assert.equal(dup1.claimed, false);
  assert.equal(dup1.duplicate, true);
  assert.equal(dup1.progress.coins, p.coins);

  // Skip 5 full days (non-punitive!) -> player resumes on Day 2, NOT reset to Day 1
  const day6Later = day1 + 5 * 86_400_000;
  assert.equal(metaMod.canClaimDailyMailToday(m, day6Later), true);
  assert.equal(metaMod.previewTodayDailyMail(m).dayNumber, 2);

  // Finish Days 2 through 7
  for (let i = 0; i < 6; i += 1) {
    const ts = day6Later + i * 86_400_000;
    const res = metaMod.claimDailyMail(m, p, { now: ts, random: () => 0 });
    assert.equal(res.claimed, true);
    assert.equal(res.progress.popCans, startPopCans, 'Zero Pop Cans on every Daily Mail day');
    m = res.meta;
    p = res.progress;
  }
  assert.equal(m.dailyMail.cycleNumber, 2, 'Advances to Cycle 2 after Day 7');
  assert.equal(m.dailyMail.cycleDayIndex, 0, 'Wraps back to Day 1 for next cycle');
  assert.equal(m.collectedStamps.length, 1, 'Day 7 permanently recorded commemorative stamp');
});

check('Weekly Road Trip grants all 5 stops, supports post-100 players via replays, and keeps stamps permanent after Monday reset', () => {
  const tue = Date.UTC(2026, 6, 7, 18, 0, 0); // Tuesday 2026-07-07 CT (week 2026-07-06)
  let p = prog.defaultProgress(tue);
  p = { ...p, unlockedLevel: 100, cleared: gameMod.LEVELS.map((l) => l.id), diesel: 3 };
  let m = metaMod.defaultMetaProgression(tue, 100);
  const startPopCans = p.popCans;

  // Simulate 30 clears via post-100 replays & weekly puzzles
  for (let i = 0; i < 30; i += 1) {
    m = metaMod.recordMetaGameplayEvent(
      m,
      {
        tilesCollected: 300,
        starsEarned: 3,
        cleanClear: true,
        colorsCleared: 6,
        cratesDispatched: 15,
        mode: i === 0 ? 'daily' : 'campaign',
      },
      { now: tue + i * 60_000, unlockedLevel: 100 },
    );
  }
  assert.equal(m.weeklyRoadTrip.levelsCompleted, 30);

  for (const stop of eco.WEEKLY_ROADTRIP_STOPS) {
    const claim = metaMod.claimWeeklyRoadTripStop(m, p, stop.id, { now: tue + 3_600_000, random: () => 0 });
    assert.equal(claim.claimed, true, `Stop ${stop.id} should be claimable at 30 levels`);
    assert.equal(claim.progress.popCans, startPopCans, `Stop ${stop.id} must grant 0 Pop Cans`);
    m = claim.meta;
    p = claim.progress;

    // Duplicate claim on same stop -> blocked
    const dup = metaMod.claimWeeklyRoadTripStop(m, p, stop.id, { now: tue + 3_660_000, random: () => 0 });
    assert.equal(dup.claimed, false);
    assert.equal(dup.duplicate, true);
    assert.equal(dup.progress.coins, p.coins);
  }
  assert.equal(m.collectedStamps.length, 1, 'Stop 5 Destination Reached earned permanent weekly stamp');

  // Next Monday reset clears weekly counter & claimed stops, while keeping earned stamp forever
  const nextMon = Date.UTC(2026, 6, 13, 12, 0, 0); // 2026-07-13 CT
  const settled = metaMod.settleMetaPeriods(m, nextMon, 100);
  assert.equal(settled.weeklyRoadTrip.weekKey, '2026-07-13');
  assert.equal(settled.weeklyRoadTrip.levelsCompleted, 0);
  assert.equal(settled.weeklyRoadTrip.claimedStopIds.length, 0);
  assert.equal(settled.collectedStamps.length, 1, 'Permanent weekly stamp MUST survive Monday reset');
});

check('Server claim hydration (`mergeServerClaimKeys`) prevents double-claim after device reinstall', () => {
  const now = Date.UTC(2026, 7, 10, 18, 0, 0); // Monday 2026-08-10 CT
  const dayKey = xp.chicagoDateKey(now);
  const weekKey = xp.chicagoWeekKey(now);
  let p = prog.defaultProgress(now);
  // Fresh device after reinstall has blank local meta state
  let freshMeta = metaMod.defaultMetaProgression(now, 10);
  assert.equal(metaMod.canClaimDailyMailToday(freshMeta, now), true);

  // Hydrate server claims from player_meta_reward_claims
  freshMeta = metaMod.mergeServerClaimKeys(
    freshMeta,
    [
      { claimKey: metaMod.dailyMailClaimKey(dayKey, 1, 1), category: 'daily_mail', periodKey: dayKey },
      { claimKey: metaMod.dailyMissionBonusClaimKey(dayKey), category: 'daily_mission_bonus', periodKey: dayKey },
      { claimKey: metaMod.weeklyRoadTripClaimKey(weekKey, 'first_stop'), category: 'weekly_roadtrip', periodKey: weekKey },
    ],
    now,
  );

  // Attempt to double-claim Daily Mail on reinstalled device -> blocked!
  assert.equal(metaMod.canClaimDailyMailToday(freshMeta, now), false);
  const blockedMail = metaMod.claimDailyMail(freshMeta, p, { now });
  assert.equal(blockedMail.claimed, false);
  assert.equal(blockedMail.duplicate, true);
  assert.equal(blockedMail.progress.coins, p.coins);
  assert.ok(freshMeta.weeklyRoadTrip.claimedStopIds.includes('first_stop'));
  assert.equal(freshMeta.dailyMissions.bonusClaimed, true);
});

// ---------------------------------------------------------------------------
// 3. Zero Pop Can Leakage Across Economy Config, Missions, Mail, Weekly & SQL
// ---------------------------------------------------------------------------
check('Zero Pop Can leakage across all economy configs, claims, and SQL migration constraints', () => {
  assert.equal(eco.META_ECONOMY_CAPS.maxMetaPopCans, 0);
  for (const d of eco.DAILY_MAIL_DAYS) {
    assert.equal(d.payout.popCans, 0);
    for (const cycle of [1, 2, 3, 4]) {
      assert.equal(eco.dailyMailPayoutFor(d.day, cycle).popCans, 0);
    }
  }
  assert.equal(eco.DAILY_MISSION_ECONOMY.perMissionPayout.popCans, 0);
  assert.equal(eco.DAILY_MISSION_ECONOMY.allCompleteBonusPayout.popCans, 0);
  for (const s of eco.WEEKLY_ROADTRIP_STOPS) {
    assert.equal(s.payout.popCans, 0);
  }

  // Verify SQL migration enforces unique(player_id, claim_key), daily_mail unique day index, and pop_cans_awarded = 0
  const migrationSql = fs.readFileSync('supabase/migrations/20261226000000_meta_reward_claims.sql', 'utf8');
  assert.match(migrationSql, /unique\s*\(\s*player_id\s*,\s*claim_key\s*\)/i);
  assert.match(migrationSql, /player_meta_reward_claims_daily_mail_day_uidx/i);
  assert.match(migrationSql, /check\s*\(\s*pop_cans_awarded\s*=\s*0\s*\)/i);
  assert.match(migrationSql, /create or replace function public\.claim_meta_reward/i);
  assert.match(migrationSql, /public\.chicago_today\(\)/i);
  assert.match(migrationSql, /public\.chicago_week_start\(/i);

  const schemaSql = fs.readFileSync('supabase/schema.sql', 'utf8');
  assert.match(schemaSql, /create table if not exists public\.player_meta_reward_claims/i);
  assert.match(schemaSql, /create or replace function public\.claim_meta_reward/i);
});

// ---------------------------------------------------------------------------
// 4. Complementary Daily Mission Generator Safety (365 Days x All Progress Bands)
// ---------------------------------------------------------------------------
check('Complementary mission generator emits 3 safe non-coercive objectives across 365 days & all progression bands', () => {
  const startMs = Date.UTC(2026, 0, 1, 18, 0, 0);
  for (const unlockedLevel of [1, 3, 5, 10, 50, 100]) {
    for (let dayOffset = 0; dayOffset < 365; dayOffset += 1) {
      const dayKey = xp.chicagoDateKey(startMs + dayOffset * 86_400_000);
      const missions = metaMod.generateComplementaryDailyMissions(dayKey, unlockedLevel);
      assert.equal(missions.length, 3, `Expected 3 missions for ${dayKey}`);
      const kinds = new Set(missions.map((m) => m.kind));
      assert.equal(kinds.size, 3, 'All 3 missions must be complementary distinct kinds');
      for (const m of missions) {
        assert.equal(
          metaMod.isSafeDailyMission(m),
          true,
          `Unsafe or coercive mission generated: ${JSON.stringify(m)}`,
        );
      }
    }
  }

  // Negative check: validator catches forbidden coercive missions
  const forbiddenSamples = [
    { id: 'bad1', kind: 'complete_levels', title: 'Watch 2 rewarded ad videos', target: 2, progress: 0, rewardCoins: 10, claimed: false },
    { id: 'bad2', kind: 'complete_levels', title: 'Buy a booster in the shop', target: 1, progress: 0, rewardCoins: 10, claimed: false },
    { id: 'bad3', kind: 'complete_levels', title: 'Submit a neighbor photo', target: 1, progress: 0, rewardCoins: 10, claimed: false },
    { id: 'bad4', kind: 'complete_levels', title: 'Beat your personal best time', target: 1, progress: 0, rewardCoins: 10, claimed: false },
    { id: 'bad5', kind: 'complete_levels', title: 'Use a booster on 2 puzzles', target: 2, progress: 0, rewardCoins: 10, claimed: false },
  ];
  for (const bad of forbiddenSamples) {
    assert.equal(metaMod.isSafeDailyMission(bad), false, `Validator must reject forbidden mission: "${bad.title}"`);
  }

  // Verify 3 complementary missions naturally complete within 3 normal levels and pay 0 Pop Cans
  const now = Date.UTC(2026, 4, 15, 18, 0, 0);
  let p = prog.defaultProgress(now);
  let m = metaMod.defaultMetaProgression(now, 15);
  const startPopCans = p.popCans;
  for (let i = 0; i < 3; i += 1) {
    m = metaMod.recordMetaGameplayEvent(
      m,
      { tilesCollected: 300, starsEarned: 3, cleanClear: true, colorsCleared: 6, cratesDispatched: 15, mode: 'campaign' },
      { now, unlockedLevel: 15 },
    );
  }
  assert.equal(
    m.dailyMissions.missions.every((item) => item.progress >= item.target),
    true,
    'All 3 complementary missions should complete together naturally within 3 levels',
  );
  for (const item of m.dailyMissions.missions) {
    const c = metaMod.claimDailyMission(m, p, item.id, { now });
    assert.equal(c.claimed, true);
    assert.equal(c.progress.popCans, startPopCans);
    m = c.meta;
    p = c.progress;
  }
  const bonus = metaMod.claimDailyMissionBonus(m, p, { now });
  assert.equal(bonus.claimed, true);
  assert.equal(bonus.progress.coins, p.coins + eco.DAILY_MISSION_ECONOMY.allCompleteBonusPayout.coins);
  assert.equal(bonus.progress.popCans, startPopCans);
  // Duplicate bonus claim -> blocked
  const dupBonus = metaMod.claimDailyMissionBonus(bonus.meta, bonus.progress, { now });
  assert.equal(dupBonus.claimed, false);
  assert.equal(dupBonus.duplicate, true);
});

// ---------------------------------------------------------------------------
// 5. Victory Overlapping Progress Bars (Max 2, Priority Ordering)
// ---------------------------------------------------------------------------
check('Victory overlapping progress selector caps at max 2 bars and prioritizes newly completed milestones', () => {
  const now = Date.UTC(2026, 8, 2, 18, 0, 0);
  const before = metaMod.defaultMetaProgression(now, 12);
  // Advance 2 levels first so level 3 triggers BOTH Weekly First Stop (3/3) AND Daily Mission (3/3)
  let preClear = metaMod.recordMetaGameplayEvent(
    before,
    { tilesCollected: 280, starsEarned: 3, cleanClear: true, colorsCleared: 5, cratesDispatched: 12, mode: 'campaign' },
    { now, unlockedLevel: 12 },
  );
  preClear = metaMod.recordMetaGameplayEvent(
    preClear,
    { tilesCollected: 280, starsEarned: 3, cleanClear: true, colorsCleared: 5, cratesDispatched: 12, mode: 'campaign' },
    { now, unlockedLevel: 12 },
  );
  const afterClear = metaMod.recordMetaGameplayEvent(
    preClear,
    { tilesCollected: 280, starsEarned: 3, cleanClear: true, colorsCleared: 5, cratesDispatched: 12, mode: 'campaign' },
    { now, unlockedLevel: 12 },
  );

  const bars = metaMod.selectVictoryProgressBars({
    beforeMeta: preClear,
    afterMeta: afterClear,
    chapter: gameMod.CHAPTERS[1],
    countyClearedBefore: 2,
    countyClearedAfter: 3,
    isCustom: false,
  });

  assert.ok(bars.length > 0 && bars.length <= 2, `Must return at most 2 bars, got ${bars.length}`);
  assert.equal(bars[0].justCompleted, true, 'Newly completed milestone must rank #1');
  assert.equal(bars[1].justCompleted, true, 'Second newly completed milestone must rank #2 over 30% county bar');
});

console.log(`\nGameplay Project 9 verification passed (${passed} checks).`);
