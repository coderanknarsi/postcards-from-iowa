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
const adsBundle = buildSync({
  entryPoints: ['src/ads.ts'],
  bundle: true,
  format: 'esm',
  write: false,
});
const ads = await import(`data:text/javascript;base64,${Buffer.from(adsBundle.outputFiles[0].text).toString('base64')}`);
const shareBundle = buildSync({
  entryPoints: ['src/share.ts'],
  bundle: true,
  format: 'esm',
  write: false,
});
const sh = await import(`data:text/javascript;base64,${Buffer.from(shareBundle.outputFiles[0].text).toString('base64')}`);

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

// 3. Daily puzzle + streak
assert.deepEqual(xp.dailyPuzzlePopCans(1, false), { baseXp: 150, streakXp: 10, totalRawXp: 160 });
assert.deepEqual(xp.dailyPuzzlePopCans(9, false), { baseXp: 150, streakXp: 70, totalRawXp: 220 });
assert.deepEqual(xp.dailyPuzzlePopCans(4, true), { baseXp: 0, streakXp: 0, totalRawXp: 0 });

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

// 9. Progress Pop Cans recording (first clear, replay decay, no ad XP, photo approved/featured pays Coins only)
{
  const now = Date.UTC(2026, 10, 16, 18, 0, 0);
  let p = prog.defaultProgress(now);
  const startCoins = p.coins;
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
  assert.equal(p.coins, startCoins + 20);

  // Photo approved (+50 Coins) then featured (+100 Coins -> +150 Coins total), 0 Pop Cans to keep Prize Boards 100% puzzle skill
  let res = prog.reconcilePhotoSubmissionXp(p, [{ id: 'sub-1', title: 'Covered Bridge', status: 'approved' }], now);
  p = res.progress;
  assert.equal(res.notices[0].coins, 50);
  assert.equal(res.notices[0].xp, 0);
  assert.equal(p.coins, startCoins + 20 + 50);
  assert.equal(p.popCans, 165);

  res = prog.reconcilePhotoSubmissionXp(
    p,
    [{ id: 'sub-1', title: 'Covered Bridge', status: 'approved', featuredOn: '2026-11-22' }],
    now,
  );
  p = res.progress;
  assert.equal(res.notices[0].coins, 100);
  assert.equal(res.notices[0].xp, 0);
  assert.equal(p.coins, startCoins + 20 + 150);
  assert.equal(p.popCans, 165);

  // Post-level interstitial cadence: Level 1 onboarding exempt, every 2nd passed level eligible, Supporter Pass suppresses, 0 Pop Cans impact
  assert.equal(p.levelsSinceInterstitial, 1);
  assert.equal(
    ads.shouldShowPostLevelInterstitial({
      levelId: 1,
      isCustom: false,
      hasSupporterPass: false,
      levelsSinceInterstitial: p.levelsSinceInterstitial,
    }),
    false,
  );
  assert.equal(
    ads.shouldShowPostLevelInterstitial({
      levelId: 2,
      isCustom: false,
      hasSupporterPass: false,
      levelsSinceInterstitial: p.levelsSinceInterstitial,
    }),
    true,
  );
  p = prog.advanceInterstitialCadence(p, true);
  assert.equal(p.levelsSinceInterstitial, 0);
  assert.equal(p.popCans, 165);
  assert.equal(
    ads.shouldShowPostLevelInterstitial({
      levelId: 3,
      isCustom: false,
      hasSupporterPass: false,
      levelsSinceInterstitial: p.levelsSinceInterstitial,
    }),
    false,
  );
  p = prog.advanceInterstitialCadence(p, false);
  assert.equal(p.levelsSinceInterstitial, 1);
  assert.equal(
    ads.shouldShowPostLevelInterstitial({
      levelId: 4,
      isCustom: false,
      hasSupporterPass: false,
      levelsSinceInterstitial: p.levelsSinceInterstitial,
    }),
    true,
  );
  assert.equal(
    ads.shouldShowPostLevelInterstitial({
      levelId: 4,
      isCustom: false,
      hasSupporterPass: true,
      levelsSinceInterstitial: p.levelsSinceInterstitial,
    }),
    false,
  );
}

// 10. Midwest rebrand: legacy localStorage migration + activeState default + next-state vote persistence
{
  const memoryStore = new Map();
  const prevStorage = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (memoryStore.has(k) ? memoryStore.get(k) : null),
    setItem: (k, v) => {
      memoryStore.set(k, String(v));
    },
    removeItem: (k) => {
      memoryStore.delete(k);
    },
  };
  try {
    memoryStore.set(
      'postcards-from-iowa:progress:v1',
      JSON.stringify({
        cleared: [gm.LEVELS[0].key, gm.LEVELS[1].key, gm.LEVELS[2].key],
        coins: 245,
        popCans: 320,
      }),
    );
    const migrated = prog.loadProgress();
    assert.deepEqual(migrated.cleared, [1, 2, 3]);
    assert.equal(migrated.coins, 245);
    assert.equal(migrated.popCans, 320);
    assert.equal(migrated.activeState, 'IA');
    assert.equal(migrated.votedNextState, null);
    assert.ok(
      memoryStore.has('postcards-from-the-midwest:progress:v1'),
      'Legacy Iowa save should forward-migrate to postcards-from-the-midwest:progress:v1',
    );

    const voted = prog.recordNextStateVote(migrated, 'MN');
    assert.equal(voted.votedNextState, 'MN');
    assert.equal(voted.activeState, 'IA');
    prog.saveProgress(voted);
    assert.equal(prog.loadProgress().votedNextState, 'MN');
  } finally {
    globalThis.localStorage = prevStorage;
  }
}

// 11. Verified Neighbor Invites (+75 Coins after Level 3, 0 Pop Cans) & Viral Share Builders
{
  const now = Date.UTC(2026, 10, 16, 18, 0, 0);
  let p = prog.defaultProgress(now);
  assert.ok(p.inviteCode.startsWith('IA-'), 'Generated invite code starts with IA-');

  // Cannot redeem own invite code or own handle
  assert.equal(prog.applyNeighborInviteCode(p, p.inviteCode).ok, false);
  const withHandle = {
    ...p,
    leaderboardProfile: { handle: 'PolkFarmer', county: 'Polk County', joinedAt: '2026-11-16' },
  };
  assert.equal(prog.applyNeighborInviteCode(withHandle, 'polkfarmer').ok, false);

  // Valid neighbor code links before Level 3 with 0 immediate coins & 0 Pop Cans
  const linked = prog.applyNeighborInviteCode(p, 'BarnOwl99');
  assert.equal(linked.ok, true);
  assert.equal(linked.unlockedCoins, 0);
  p = linked.progress;
  assert.equal(p.referredByCode, 'BARNOWL99');
  assert.equal(p.referredRewardClaimed, false);
  assert.equal(p.popCans, 0);

  // Cannot redeem a second invite code
  assert.equal(prog.applyNeighborInviteCode(p, 'CornKing').ok, false);

  // Clearing Levels 1 and 2 does not unlock referral bonus yet; clearing Level 3 unlocks +75 Coins & 0 extra Pop Cans
  const baseCoins = p.coins;
  p = prog.recordWin(p, 1, 10, 40, 500, 3, null, { usedBooster: false, now });
  assert.equal(p.referredRewardClaimed, false);
  p = prog.recordWin(p, 2, 10, 40, 500, 3, null, { usedBooster: false, now });
  assert.equal(p.referredRewardClaimed, false);
  assert.equal(p.coins, baseCoins + 20);
  const popBeforeL3 = p.popCans;
  p = prog.recordWin(p, 3, 10, 40, 500, 3, null, { usedBooster: false, now });
  assert.equal(p.referredRewardClaimed, true);
  assert.equal(p.coins, baseCoins + 30 + prog.REFERRAL_REWARD_COINS);
  assert.equal(p.popCans - popBeforeL3, 150, 'Level 3 awards only gameplay Pop Cans (150), 0 referral Pop Cans');

  // Inviter reconciliation pays +75 Coins per verified referral idempotently, 0 Pop Cans
  const inviterStartCoins = p.coins;
  const inviterStartPop = p.popCans;
  const inv1 = prog.reconcileInviterReferrals(p, ['ref-a', 'ref-b']);
  assert.equal(inv1.gainedCoins, 150);
  assert.equal(inv1.newlyVerifiedCount, 2);
  assert.equal(inv1.progress.coins, inviterStartCoins + 150);
  assert.equal(inv1.progress.invitedNeighborsCount, 2);
  assert.equal(inv1.progress.popCans, inviterStartPop);
  const inv2 = prog.reconcileInviterReferrals(inv1.progress, ['ref-a', 'ref-b']);
  assert.equal(inv2.gainedCoins, 0);

  // Viral share text builders (Wordle-style spoiler-free Daily Puzzle + Landmark Postcard)
  const dailyShare = sh.buildDailyResultShareText({
    stars: 3,
    usedBooster: false,
    streak: 7,
    inviteCode: 'PolkFarmer',
  });
  assert.ok(dailyShare.includes('Daily Puzzle'), 'Daily share header includes Daily Puzzle');
  assert.ok(dailyShare.includes('🚜 ★★★ 3★ Clean Clear | 🔥 7-Day Streak'), 'Daily share includes spoiler-free 3★ + streak');
  assert.ok(dailyShare.includes('referrer=invite_PolkFarmer'), 'Daily share link includes invite referrer');

  const landmarkShare = sh.buildLandmarkShareText({
    name: 'Roseman Covered Bridge',
    location: 'Winterset',
    county: 'Madison County',
    inviteCode: 'PolkFarmer',
  });
  assert.ok(landmarkShare.includes('Roseman Covered Bridge'), 'Landmark share includes landmark title');
  assert.ok(landmarkShare.includes('Can you beat my county?'), 'Landmark share includes neighbor challenge hook');
}

console.log('xp:verify passed — earning rules, daily cap, Chicago periods, tie-breakers, handles, replay proofs, referrals, share builders, and progress verified.');
