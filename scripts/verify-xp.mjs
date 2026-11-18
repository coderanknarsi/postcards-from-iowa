// Unit verifier for Pop Cans (XP) rules, daily cap, rank thresholds, Chicago period math, tie-breakers, and handles.
// Usage: npm run xp:verify
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';

const bundle = buildSync({ entryPoints: ['src/xp.ts'], bundle: true, format: 'esm', write: false });
const xp = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

const proofBundle = buildSync({
  entryPoints: ['src/replayProof.ts'],
  bundle: true,
  format: 'esm',
  write: false,
  loader: { '.json': 'json' },
});
const rp = await import(`data:text/javascript;base64,${Buffer.from(proofBundle.outputFiles[0].text).toString('base64')}`);
const gameBundle = buildSync({
  entryPoints: ['src/game.ts'],
  bundle: true,
  format: 'esm',
  write: false,
  loader: { '.json': 'json' },
});
const gm = await import(`data:text/javascript;base64,${Buffer.from(gameBundle.outputFiles[0].text).toString('base64')}`);
const progBundle = buildSync({
  entryPoints: ['src/progress.ts'],
  bundle: true,
  format: 'esm',
  write: false,
  loader: { '.json': 'json' },
});
const prog = await import(`data:text/javascript;base64,${Buffer.from(progBundle.outputFiles[0].text).toString('base64')}`);

// 1. First clear & 3-star upgrade math
{
  const cleanFirst = xp.campaignClearPopCans({
    alreadyCleared: false,
    prevStars: 0,
    stars: 3,
    tier: 'Normal',
    usedBooster: false,
    priorReplaysToday: 0,
    countyJustCompleted: false,
  });
  assert.equal(cleanFirst.firstClearXp, 100);
  assert.equal(cleanFirst.threeStarXp, 50);
  assert.equal(cleanFirst.replayXp, 0);
  assert.equal(cleanFirst.totalRawXp, 150);

  const boostedFirst = xp.campaignClearPopCans({
    alreadyCleared: false,
    prevStars: 0,
    stars: 2,
    tier: 'Hard',
    usedBooster: true,
    priorReplaysToday: 0,
    countyJustCompleted: true,
  });
  assert.equal(boostedFirst.gameplayXp, 100);
  assert.equal(boostedFirst.milestoneXp, 300);
  assert.equal(boostedFirst.totalRawXp, 400);

  const upgradeReplay = xp.campaignClearPopCans({
    alreadyCleared: true,
    prevStars: 2,
    stars: 3,
    tier: 'Hard',
    usedBooster: false,
    priorReplaysToday: 0,
    countyJustCompleted: false,
  });
  assert.equal(upgradeReplay.threeStarXp, 50);
  assert.equal(upgradeReplay.replayXp, 30);
  assert.equal(upgradeReplay.totalRawXp, 80);
}

// 2. Replay decay & booster halving (anti-bot spam)
assert.equal(xp.replayPopCans('Super Hard', false, 0), 40);
assert.equal(xp.replayPopCans('Super Hard', true, 0), 20);
assert.equal(xp.replayPopCans('Super Hard', false, 1), 20);
assert.equal(xp.replayPopCans('Super Hard', false, 2), 10);
assert.equal(xp.replayPopCans('Super Hard', false, 3), 5);
assert.equal(xp.replayPopCans('Easy', true, 4), 5);

// 3. Daily puzzle + streak & ads
assert.deepEqual(xp.dailyPuzzlePopCans(1, false), { baseXp: 150, streakXp: 10, totalRawXp: 160 });
assert.deepEqual(xp.dailyPuzzlePopCans(9, false), { baseXp: 150, streakXp: 70, totalRawXp: 220 });
assert.deepEqual(xp.dailyPuzzlePopCans(4, true), { baseXp: 0, streakXp: 0, totalRawXp: 0 });
assert.equal(xp.adWatchPopCans(0), 10);
assert.equal(xp.adWatchPopCans(4), 10);
assert.equal(xp.adWatchPopCans(5), 0);

// 4. Daily cap (1,000 counted) & milestone exemptions
{
  const clipped = xp.applyDailyCap(150, false, 920);
  assert.equal(clipped.rawXp, 150);
  assert.equal(clipped.countedXp, 80);
  assert.equal(clipped.nextCountedToday, 1000);
  assert.equal(clipped.cappedAmount, 70);

  const exempt = xp.applyDailyCap(300, true, 1000);
  assert.equal(exempt.countedXp, 300);
  assert.equal(exempt.nextCountedToday, 1000);
  assert.equal(exempt.cappedAmount, 0);
}

// 5. Rank thresholds
assert.equal(xp.rankForPopCans(0).title, 'Township Sprout');
assert.equal(xp.rankForPopCans(500).title, 'County Fair Rookie');
assert.equal(xp.rankForPopCans(75_000).title, '99-County Legend');
assert.equal(xp.rankForPopCans(75_000).nextTitle, null);

// 6. Central Time period keys & DST midnight check
{
  // Sun Nov 15, 2026 22:30 CST (04:30 UTC Nov 16) -> still Sunday Nov 15 in Iowa, week of Mon Nov 9!
  const sunNightUtc = Date.UTC(2026, 10, 16, 4, 30, 0);
  assert.equal(xp.chicagoDateKey(sunNightUtc), '2026-11-15');
  assert.equal(xp.chicagoWeekKey(sunNightUtc), '2026-11-09');
  const reset = xp.periodResetInfo('week', sunNightUtc);
  assert.equal(xp.chicagoDateKey(reset.resetsAtMs), '2026-11-16');
  assert.equal(xp.chicagoParts(reset.resetsAtMs).hour, 0);
  assert.equal(xp.chicagoParts(reset.resetsAtMs).minute, 0);
}

// 7. Tie-breakers & handle checks
{
  const rows = [
    { id: 'late', countedXp: 1000, threeStarClears: 5, playDays: 2, reachedAt: '2026-11-12T15:00:00Z' },
    { id: 'early', countedXp: 1000, threeStarClears: 5, playDays: 2, reachedAt: '2026-11-12T11:00:00Z' },
    { id: 'stars', countedXp: 1000, threeStarClears: 6, playDays: 1, reachedAt: '2026-11-14T20:00:00Z' },
  ];
  rows.sort(xp.compareLeaderboardStanding);
  assert.deepEqual(rows.map((r) => r.id), ['stars', 'early', 'late']);

  assert.equal(xp.validateHandle('CornFedFox42').ok, true);
  assert.equal(xp.validateHandle('ab').ok, false);
  assert.equal(xp.validateHandle('5155550199').ok, false);
  assert.equal(xp.validateHandle('official_admin').ok, false);
}

// 8. Deterministic fixed-step replay proof round-trip & tamper rejection
{
  const lvl = gm.LEVELS[0];
  const picks = gm.solveQueue(lvl, gm.buildReversePeelQueue(lvl), 5000);
  assert.ok(picks, 'Level 1 should be solvable');
  let state = gm.createGame(lvl);
  for (const col of picks) {
    state = gm.gameReducer(state, { type: 'SELECT', column: col });
    while (state.collectors.length > 0 || state.slots.some((s) => s.status === 'SPAWNING')) {
      state = gm.gameReducer(state, { type: 'STEP', steps: 10 });
    }
  }
  assert.equal(gm.isComplete(state), true);
  const proof = rp.buildReplayProof(state);
  assert.ok(proof);
  const checked = rp.verifyReplayProof(lvl, proof);
  assert.equal(checked.valid, true);
  assert.equal(checked.usedBooster, false);

  // Tampered proof must fail
  const tampered = { ...proof, actions: proof.actions.slice(0, 2) };
  assert.equal(rp.verifyReplayProof(lvl, tampered).valid, false);
}

// 9. Progress Pop Cans recording (first clear, replay decay, daily streak, ads, photo approved -> featured 250 -> 750)
{
  const now = Date.UTC(2026, 10, 16, 18, 0, 0);
  let p = prog.defaultProgress(now);
  p = prog.recordWin(p, 1, 20, 40, 600, 3, null, { usedBooster: false, now });
  assert.equal(p.popCans, 150);
  assert.equal(p.xpCountedToday, 150);
  assert.equal(p.xpWeek.countedXp, 150);
  assert.equal(p.xpWeek.threeStarClears, 1);

  // Replay same Easy level twice: +10 then +5
  p = prog.recordWin(p, 1, 0, 38, 600, 3, null, { usedBooster: false, now });
  assert.equal(p.popCans, 160);
  p = prog.recordWin(p, 1, 0, 38, 600, 3, null, { usedBooster: false, now });
  assert.equal(p.popCans, 165);

  // Ad watch: +10 up to 5 times
  for (let i = 0; i < 6; i += 1) {
    p = prog.recordAdWatchXp(p, `n-${i}`, now).progress;
  }
  assert.equal(p.adsWatchedToday, 5);
  assert.equal(p.popCans, 215);

  // Photo approved (+250) then featured (+500 -> +750 total), both exempt from daily cap
  let res = prog.reconcilePhotoSubmissionXp(p, [{ id: 'sub-1', title: 'Covered Bridge', status: 'approved' }], now);
  p = res.progress;
  assert.equal(res.notices[0].xp, 250);
  assert.equal(p.popCans, 465);

  res = prog.reconcilePhotoSubmissionXp(
    p,
    [{ id: 'sub-1', title: 'Covered Bridge', status: 'approved', featuredOn: '2026-11-22' }],
    now,
  );
  p = res.progress;
  assert.equal(res.notices[0].xp, 500);
  assert.equal(p.popCans, 965);
}

console.log('xp:verify passed — earning rules, daily cap, Chicago periods, tie-breakers, handles, replay proofs, and progress verified.');
