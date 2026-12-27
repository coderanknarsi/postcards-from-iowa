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
const envDefines = {
  'import.meta.env.DEV': 'false',
  'import.meta.env.VITE_POSTHOG_KEY': '""',
  'import.meta.env.VITE_POSTHOG_HOST': '"https://us.i.posthog.com"',
  'import.meta.env.VITE_REVENUECAT_ANDROID_KEY': '""',
  'import.meta.env.VITE_ADMOB_BANNER_ID': '""',
  'import.meta.env.VITE_ADMOB_INTERSTITIAL_ID': '""',
  'import.meta.env.VITE_ADMOB_REWARDED_ID': '""',
  'import.meta.env.VITE_SUPABASE_URL': '""',
  'import.meta.env.VITE_SUPABASE_ANON_KEY': '""',
};
const adsBundle = buildSync({
  entryPoints: ['src/ads.ts'],
  bundle: true,
  format: 'esm',
  write: false,
  define: envDefines,
});
const ads = await import(`data:text/javascript;base64,${Buffer.from(adsBundle.outputFiles[0].text).toString('base64')}`);
const brandBundle = buildSync({
  entryPoints: ['src/brand.ts'],
  bundle: true,
  format: 'esm',
  write: false,
  define: envDefines,
});
const brand = await import(`data:text/javascript;base64,${Buffer.from(brandBundle.outputFiles[0].text).toString('base64')}`);
const shareBundle = buildSync({
  entryPoints: ['src/share.ts'],
  bundle: true,
  format: 'esm',
  write: false,
  define: envDefines,
});
const sh = await import(`data:text/javascript;base64,${Buffer.from(shareBundle.outputFiles[0].text).toString('base64')}`);
const showdownBundle = buildSync({
  entryPoints: ['src/showdown.ts'],
  bundle: true,
  format: 'esm',
  write: false,
  loader: { '.json': 'json' },
  define: envDefines,
});
const sd = await import(`data:text/javascript;base64,${Buffer.from(showdownBundle.outputFiles[0].text).toString('base64')}`);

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
  assert.equal(proof.v, 2);
  const checked = rp.verifyReplayProof(lvl, proof);
  assert.equal(checked.valid, true);
  assert.equal(checked.usedBooster, false);

  // Tampered proof must fail
  const tampered = { ...proof, actions: proof.actions.slice(0, 2) };
  assert.equal(rp.verifyReplayProof(lvl, tampered).valid, false);

  const legacy = gm.LEGACY_CAMPAIGN_LEVELS[0];
  const legacyColumns = gm.buildReversePeelQueue(legacy);
  const legacyPicks = gm.solveQueue(legacy, legacyColumns);
  assert.ok(legacyPicks);
  const legacyState = gm.replaySettledPicks(legacy, legacyColumns, legacyPicks);
  assert.ok(legacyState);
  const legacyProof = rp.buildReplayProof(legacyState);
  assert.equal(legacyProof?.v, 1);
  assert.equal(rp.verifyReplayProof(lvl, legacyProof).valid, true, 'An old campaign clear still verifies');
  assert.equal(rp.verifyReplayProof(legacy, proof).valid, false, 'A v2 proof is not accepted under legacy rules');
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

  // Photo approved (+100 Coins + 1 Sweet Corn) then featured (+250 Coins -> +350 Coins total), 0 Pop Cans to keep Prize Boards 100% puzzle skill
  const startDiesel = p.diesel;
  let res = prog.reconcilePhotoSubmissionXp(p, [{ id: 'sub-1', title: 'Covered Bridge', county: 'Madison County', status: 'approved' }], now);
  p = res.progress;
  assert.equal(res.notices[0].coins, 100);
  assert.equal(res.notices[0].diesel, 1);
  assert.equal(res.notices[0].xp, 0);
  assert.equal(p.coins, startCoins + 20 + 100);
  assert.equal(p.diesel, Math.min(prog.MAX_DIESEL, startDiesel + 1));
  assert.equal(p.popCans, 165);

  res = prog.reconcilePhotoSubmissionXp(
    p,
    [{ id: 'sub-1', title: 'Covered Bridge', county: 'Madison County', status: 'approved', featuredOn: '2026-11-23' }],
    now,
  );
  p = res.progress;
  assert.equal(res.notices[0].coins, 250);
  assert.equal(res.notices[0].diesel, 0);
  assert.equal(res.notices[0].xp, 0);
  assert.equal(p.coins, startCoins + 20 + 350);
  assert.equal(p.popCans, 165);

  // Project 1 hardened interstitial rules: Levels 1-5 exempt, first-session 5m grace, 2-level + 5m active play cooldown,
  // and Clean Water Pass suppresses forced ads without changing XP.
  const baseTime = Date.UTC(2026, 10, 16, 18, 0, 0);
  ads.resetAdFrequencyState({
    firstSessionStartedAt: baseTime - 10 * 60_000,
    activeGameplayMsSinceLastInterstitial: 6 * 60_000,
    resetConfig: true,
  });
  assert.equal(p.levelsSinceInterstitial, 1);
  // Levels 1-5 never show forced interstitials
  for (const earlyLevel of [1, 2, 3, 4, 5]) {
    assert.equal(
      ads.shouldShowPostLevelInterstitial({
        levelId: earlyLevel,
        isCustom: false,
        hasSupporterPass: false,
        levelsSinceInterstitial: 5,
        now: baseTime,
      }),
      false,
    );
  }
  // Level 6+ with >= 2 completed levels and >= 5m active play is eligible
  assert.equal(
    ads.shouldShowPostLevelInterstitial({
      levelId: 6,
      isCustom: false,
      hasSupporterPass: false,
      levelsSinceInterstitial: p.levelsSinceInterstitial,
      now: baseTime,
    }),
    true,
  );
  p = prog.advanceInterstitialCadence(p, true);
  assert.equal(p.levelsSinceInterstitial, 0);
  assert.equal(p.popCans, 165);
  // Immediately after an interstitial (0 levels since), level 7 is NOT eligible (< 2 levels)
  assert.equal(
    ads.shouldShowPostLevelInterstitial({
      levelId: 7,
      isCustom: false,
      hasSupporterPass: false,
      levelsSinceInterstitial: p.levelsSinceInterstitial,
      now: baseTime,
    }),
    false,
  );
  p = prog.advanceInterstitialCadence(p, false);
  assert.equal(p.levelsSinceInterstitial, 1);
  // After 2 completed levels, level 8 IS eligible when active gameplay >= 5m
  assert.equal(
    ads.shouldShowPostLevelInterstitial({
      levelId: 8,
      isCustom: false,
      hasSupporterPass: false,
      levelsSinceInterstitial: p.levelsSinceInterstitial,
      now: baseTime,
    }),
    true,
  );
  // Clean Water Pass suppresses forced ads without changing XP
  assert.equal(
    ads.shouldShowPostLevelInterstitial({
      levelId: 8,
      isCustom: false,
      hasSupporterPass: true,
      levelsSinceInterstitial: p.levelsSinceInterstitial,
      now: baseTime,
    }),
    false,
  );
  ads.registerInterstitialPresenter(async () => 'unavailable');
  assert.equal(await ads.showInterstitial('post-level', { now: baseTime }), 'unavailable');
  ads.registerInterstitialPresenter(async () => 'shown');
  assert.equal(await ads.showInterstitial('post-level', { now: baseTime }), 'shown');
  // After showing an interstitial, active gameplay resets to 0 so cooldown blocks until >= 5m active play accrues
  const eligible = { levelId: 12, isCustom: false, hasSupporterPass: false, levelsSinceInterstitial: 1 };
  assert.equal(ads.shouldShowPostLevelInterstitial({ ...eligible, now: baseTime + 1000 }), false);
  ads.recordActiveGameplayMs(ads.MIN_INTERSTITIAL_GAP_MS, baseTime + ads.MIN_INTERSTITIAL_GAP_MS);
  assert.equal(
    ads.shouldShowPostLevelInterstitial({ ...eligible, now: baseTime + ads.MIN_INTERSTITIAL_GAP_MS + 1 }),
    true,
  );
  ads.registerInterstitialPresenter(null);
  ads.resetAdFrequencyState({ resetConfig: true });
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

  // Viral share text builders (Wordle-style spoiler-free Weekly Puzzle + Landmark Postcard)
  const dailyShare = sh.buildDailyResultShareText({
    stars: 3,
    usedBooster: false,
    streak: 7,
    inviteCode: 'PolkFarmer',
  });
  assert.ok(dailyShare.includes('Weekly Puzzle'), 'Weekly share header includes Weekly Puzzle');
  assert.ok(dailyShare.includes('🚜 ★★★ 3★ Clean Clear | 🔥 7-Week Streak'), 'Weekly share includes spoiler-free 3★ + streak');
  assert.ok(dailyShare.includes('referrer=invite_PolkFarmer'), 'Weekly share link includes invite referrer');

  const landmarkShare = sh.buildLandmarkShareText({
    name: 'Roseman Covered Bridge',
    location: 'Winterset',
    county: 'Madison County',
    inviteCode: 'PolkFarmer',
  });
  assert.ok(landmarkShare.includes('Roseman Covered Bridge'), 'Landmark share includes landmark title');
  assert.ok(landmarkShare.includes('Can you beat my county?'), 'Landmark share includes neighbor challenge hook');

  // /play referral URL builder + clean printed postcard footer
  assert.equal(
    sh.buildPlayShareUrl(),
    'https://postcardsfromthemidwest.com/play',
    'buildPlayShareUrl without referral returns clean live /play URL',
  );
  assert.equal(
    sh.buildPlayShareUrl('PolkFarmer'),
    'https://postcardsfromthemidwest.com/play?ref=PolkFarmer',
    'buildPlayShareUrl appends valid ref query param',
  );
  assert.equal(
    sh.buildPlayShareUrl('IA-7K4M2', 'https://postcardsfromthemidwest.com/play?utm_source=postcard'),
    'https://postcardsfromthemidwest.com/play?utm_source=postcard&ref=IA-7K4M2',
    'buildPlayShareUrl preserves existing query params when adding ref',
  );
  const specialRef = 'Jane & Bob+1#Iowa';
  const specialUrl = sh.buildPlayShareUrl(specialRef);
  assert.ok(
    specialUrl.startsWith('https://postcardsfromthemidwest.com/play?ref='),
    'buildPlayShareUrl anchors to live postcardsfromthemidwest.com/play',
  );
  assert.equal(
    new URL(specialUrl).searchParams.get('ref'),
    specialRef,
    'buildPlayShareUrl properly encodes and round-trips special characters in referral codes',
  );
  assert.equal(
    sh.PRINTED_POSTCARD_FOOTER,
    'Play free on iOS & Android • postcardsfromthemidwest.com/play',
    'Printed postcard footer stays clean regardless of referral code',
  );
  assert.ok(
    !sh.PRINTED_POSTCARD_FOOTER.includes('ref=') && !sh.PRINTED_POSTCARD_FOOTER.includes('localhost'),
    'Printed postcard footer never leaks referral params or localhost',
  );

  // Cumulative photo submission rewards: approved + featured in a single admin action pays BOTH (+100 + 250 = +350 Coins, +1 Sweet Corn)
  const cumBaseProg = { ...prog.defaultProgress(), diesel: 2 };
  const cumBaseCoins = cumBaseProg.coins;
  const cumBaseDiesel = cumBaseProg.diesel;
  const cumulativeRes = prog.reconcilePhotoSubmissionXp(cumBaseProg, [
    {
      id: 'sub-cumulative-1',
      title: 'Loess Hills Sunset',
      county: 'Monona County',
      town: 'Onawa',
      status: 'approved',
      galleryPublished: true,
      featuredOn: '2026-12-21',
    },
  ]);
  assert.equal(cumulativeRes.notices.length, 2, 'Simultaneous approval + Weekly Feature emits both reward notices');
  assert.equal(
    cumulativeRes.progress.coins - cumBaseCoins,
    prog.PHOTO_APPROVED_COINS + prog.PHOTO_FEATURED_BONUS_COINS,
    'Player receives both +100 Coins (approved) and +250 Coins (featured) cumulatively',
  );
  assert.equal(
    cumulativeRes.progress.diesel - cumBaseDiesel,
    prog.PHOTO_APPROVED_DIESEL,
    'Player receives +1 Sweet Corn alongside cumulative Coins',
  );
  const repeatRes = prog.reconcilePhotoSubmissionXp(cumulativeRes.progress, [
    {
      id: 'sub-cumulative-1',
      title: 'Loess Hills Sunset',
      county: 'Monona County',
      town: 'Onawa',
      status: 'approved',
      galleryPublished: true,
      featuredOn: '2026-12-21',
    },
  ]);
  assert.equal(repeatRes.notices.length, 0, 'Idempotent reconciliation never double-pays cumulative photo rewards');
}

// 12. Clean Daily Puzzle Speed Tiebreaker, 0-Pop-Can Replays, Central Time Daily Key & Supporter Pass Fairness
{
  // Central Time Daily Puzzle key matches Pop Can reset boundary (Sunday 22:30 CST = Monday 04:30 UTC)
  const lateSundayCst = new Date(Date.UTC(2026, 10, 16, 4, 30, 0));
  assert.equal(prog.todayDateKey(lateSundayCst), '2026-11-15');

  // Strict monetization & Clean Water Pass fairness flags
  assert.equal(brand.ENABLE_REAL_MONEY_PURCHASES, false, 'Real-money coins/boosters must remain strictly disabled');
  assert.equal(brand.ENABLE_SUPPORTER_PASS, true, 'Iowa Clean Water Pass supporter subscription enabled');
  assert.equal(ads.shouldSuppressForcedAds(true), true, 'Supporter Pass suppresses forced banner & interstitial ads');
  assert.equal(ads.shouldSuppressForcedAds(false), false, 'Free tier shows normal ad cadence');

  // Minimum physical clear-time floor (based on board tile count at 2x speed)
  const floor120 = xp.minPhysicalDailyClearMs(120);
  assert.ok(floor120 >= 3000 && floor120 < 15_000, `Expected reasonable 2x floor for 120 tiles, got ${floor120}ms`);

  // 4-step tiebreaker order:
  // 1) Counted Pop Cans -> 2) Clean 3★ Clears -> 3) Clean Daily Puzzle Speed -> 4) Earliest timestamp
  const speedRows = [
    {
      id: 'slower_earlier',
      countedXp: 2000,
      threeStarClears: 10,
      cleanDailyCount: 2,
      cleanDailyTotalMs: 92_000,
      reachedAt: '2026-11-16T12:00:00Z',
    },
    {
      id: 'faster_later',
      countedXp: 2000,
      threeStarClears: 10,
      cleanDailyCount: 2,
      cleanDailyTotalMs: 74_500,
      reachedAt: '2026-11-16T18:00:00Z',
    },
    {
      id: 'no_clean_daily',
      countedXp: 2000,
      threeStarClears: 10,
      cleanDailyCount: 0,
      cleanDailyTotalMs: 0,
      reachedAt: '2026-11-16T09:00:00Z',
    },
  ];
  speedRows.sort(xp.compareLeaderboardStanding);
  assert.deepEqual(
    speedRows.map((r) => r.id),
    ['faster_later', 'slower_earlier', 'no_clean_daily'],
    'Faster cumulative clean 3★ Daily Puzzle clear time wins tiebreaker before timestamp',
  );

  // Daily Puzzle play & replay rules:
  // - Boosted/rescued Daily clear awards normal first-play Pop Cans but records NO clean speed time
  // - Clean 3★ replay awards 0 extra Pop Cans and records clean speed time
  // - Faster clean 3★ replay awards 0 extra Pop Cans and updates bestCleanDailyMs + queues daily_speed (0 Pop Cans)
  // - Slower replay keeps faster bestCleanDailyMs
  // - Spoofed sub-floor time is rejected
  const now = Date.UTC(2026, 10, 16, 18, 0, 0);
  const today = xp.chicagoDateKey(now);
  let p = prog.defaultProgress(now);

  // First clear of today's Daily WITH a booster (2★): earns 160 Pop Cans, NO clean Daily time
  p = prog.recordDailyWin(p, today, prog.DAILY_BONUS_COINS, 55, 800, false, {
    stars: 2,
    usedBooster: true,
    usedRescue: false,
    clearMs: 55_000,
    tileCount: 100,
    now,
  });
  const popAfterFirstDaily = p.popCans;
  assert.equal(popAfterFirstDaily, 160);
  assert.equal(p.bestCleanDailyMs[today], undefined, 'Boosted Daily clear must not record clean speed time');
  assert.equal(p.xpWeek.cleanDailyCount ?? 0, 0);

  // Replay #1: Clean 3★ clear in 48.2s -> 0 extra Pop Cans, records 48,200ms clean time & queues daily_speed (0 Pop Cans)
  p = prog.recordDailyWin(p, today, 0, 48.2, 950, false, {
    stars: 3,
    usedBooster: false,
    usedRescue: false,
    clearMs: 48_200,
    tileCount: 100,
    now: now + 60_000,
  });
  assert.equal(p.popCans, popAfterFirstDaily, 'Daily replay must award 0 extra Pop Cans');
  assert.equal(p.xpWeek.countedXp, popAfterFirstDaily, 'Daily replay must add 0 counted Pop Cans');
  assert.equal(p.bestCleanDailyMs[today], 48_200);
  assert.equal(p.xpWeek.cleanDailyCount, 1);
  assert.equal(p.xpWeek.cleanDailyTotalMs, 48_200);
  const speedEvt1 = p.pendingXpQueue[p.pendingXpQueue.length - 1];
  assert.equal(speedEvt1.kind, 'daily_speed');
  assert.equal(speedEvt1.rawXp, 0);
  assert.equal(speedEvt1.countedXp, 0);
  assert.equal(speedEvt1.clearMs, 48_200);

  // Replay #2: Clean 3★ faster clear in 39.4s -> 0 extra Pop Cans, lowers bestCleanDailyMs & period total to 39,400ms
  p = prog.recordDailyWin(p, today, 0, 39.4, 990, false, {
    stars: 3,
    usedBooster: false,
    usedRescue: false,
    clearMs: 39_400,
    tileCount: 100,
    now: now + 120_000,
  });
  assert.equal(p.popCans, popAfterFirstDaily, 'Faster Daily replay still awards 0 extra Pop Cans');
  assert.equal(p.bestCleanDailyMs[today], 39_400);
  assert.equal(p.xpWeek.cleanDailyCount, 1);
  assert.equal(p.xpWeek.cleanDailyTotalMs, 39_400);

  // Replay #3: Slower clean clear (51.0s) -> keeps 39,400ms
  const queueLenBeforeSlow = p.pendingXpQueue.length;
  p = prog.recordDailyWin(p, today, 0, 51.0, 910, false, {
    stars: 3,
    usedBooster: false,
    usedRescue: false,
    clearMs: 51_000,
    tileCount: 100,
    now: now + 180_000,
  });
  assert.equal(p.bestCleanDailyMs[today], 39_400);
  assert.equal(p.pendingXpQueue.length, queueLenBeforeSlow, 'Slower replay should not enqueue a speed update');

  // Replay #4: Impossibly fast spoofed time (500ms for 100 tiles) -> rejected by physical floor
  p = prog.recordDailyWin(p, today, 0, 0.5, 999, false, {
    stars: 3,
    usedBooster: false,
    usedRescue: false,
    clearMs: 500,
    tileCount: 100,
    now: now + 240_000,
  });
  assert.equal(p.bestCleanDailyMs[today], 39_400, 'Impossibly fast spoofed time must be ignored');
}

// Daily Rewards ladder: 1 free Unlimited Diesel gift + 4 sequential ad steps, strictly 0 Pop Cans, resets next CT day
{
  const day1 = Date.parse('2026-07-21T16:00:00Z'); // Tuesday CT
  let p = prog.defaultProgress(day1);
  const startCoins = p.coins;
  assert.equal(prog.hasFreeDailyReward(p, day1), true);
  assert.equal(prog.hasUnclaimedDailyReward(p, day1), true);

  // Step 0: Free 15m Unlimited Diesel
  let res = prog.claimNextDailyReward(p, { now: day1, random: () => 0 });
  assert.equal(res.claimed?.step, 0);
  assert.equal(res.claimed?.requiresAd, false);
  assert.equal(res.claimed?.kind, 'unlimited_diesel');
  p = res.progress;
  assert.equal(prog.hasUnlimitedDiesel(p, day1 + 60_000), true);
  assert.equal(prog.hasFreeDailyReward(p, day1), false);

  // Steps 1..4: +50 Coins, +75 Coins, 1 Booster, +125 Coins
  for (let expectedStep = 1; expectedStep <= 4; expectedStep += 1) {
    res = prog.claimNextDailyReward(p, { now: day1 + expectedStep * 1000, random: () => 0 });
    assert.equal(res.claimed?.step, expectedStep);
    assert.equal(res.claimed?.requiresAd, true);
    p = res.progress;
  }

  assert.equal(p.coins - startCoins, 250, 'Full daily ladder grants +250 Coins (enough for a 120-coin Continue + boosters)');
  assert.equal(p.boosters.extraSlot, 1, 'Step 3 grants 1 unlocked/starter booster');
  assert.equal(prog.hasUnclaimedDailyReward(p, day1), false);

  // Step 5 same day: no-op
  const extra = prog.claimNextDailyReward(p, { now: day1 + 10_000 });
  assert.equal(extra.claimed, null);

  // Fair-play check: 0 Pop Cans across the entire ladder
  assert.equal(p.popCans, 0, 'Daily Rewards must never award Pop Cans');
  assert.equal(p.xpCountedToday, 0, 'Daily Rewards must never count toward daily Pop Can cap');
  assert.equal(p.xpWeek.countedXp, 0);
  assert.equal(p.xpMonth.countedXp, 0);
  assert.equal(p.xpYear.countedXp, 0);
  assert.equal(p.pendingXpQueue.length, 0, 'Daily Rewards must never enqueue server XP events');

  // Next Central Time day resets ladder back to Step 0
  const day2 = day1 + 24 * 60 * 60 * 1000;
  assert.equal(prog.currentDailyRewardStep(p, day2), 0);
  assert.equal(prog.hasFreeDailyReward(p, day2), true);
}

// Total level clear time formatting, single-count period tracking, and tie-breaking
{
  assert.equal(xp.formatClearDuration(0), '0s');
  assert.equal(xp.formatClearDuration(48), '48s');
  assert.equal(xp.formatClearDuration(862), '14m 22s');
  assert.equal(xp.formatClearDuration(4685, true), '1h 18m');
  assert.equal(xp.formatClearDuration(4685, false), '1h 18m 05s');

  const now = Date.UTC(2026, 10, 17, 17, 0, 0);
  let p = prog.defaultProgress(now);
  // 3★ first clear emits both first_clear and three_star_bonus — must count as 1 passed level & 42s (not 84s)
  p = prog.recordWin(p, 1, 20, 42, 600, 3, null, { usedBooster: false, now });
  assert.equal(p.xpWeek.levelsCleared, 1);
  assert.equal(p.xpWeek.totalClearSeconds, 42);
  assert.equal(p.xpMonth.levelsCleared, 1);
  assert.equal(p.xpMonth.totalClearSeconds, 42);
  assert.equal(p.xpYear.levelsCleared, 1);
  assert.equal(p.xpYear.totalClearSeconds, 42);

  // 2★ first clear on Level 2 (55s), then 3★ upgrade replay on Level 2 (38s) -> 3 total passed levels, 42 + 55 + 38 = 135s
  p = prog.recordWin(p, 2, 12, 55, 500, 2, null, { usedBooster: true, now: now + 60_000 });
  p = prog.recordWin(p, 2, 20, 38, 650, 3, null, { usedBooster: false, now: now + 120_000 });
  assert.equal(p.xpWeek.levelsCleared, 3);
  assert.equal(p.xpWeek.totalClearSeconds, 135);

  const tiedOnDaily = [
    {
      id: 'slower_levels_earlier',
      countedXp: 1000,
      threeStarClears: 7,
      levelsCleared: 7,
      totalClearSeconds: 410,
      reachedAt: '2026-11-17T12:00:00Z',
    },
    {
      id: 'faster_levels_later',
      countedXp: 1000,
      threeStarClears: 7,
      levelsCleared: 7,
      totalClearSeconds: 318,
      reachedAt: '2026-11-17T16:00:00Z',
    },
    {
      id: 'no_level_time',
      countedXp: 1000,
      threeStarClears: 7,
      levelsCleared: 0,
      totalClearSeconds: 0,
      reachedAt: '2026-11-17T08:00:00Z',
    },
  ];
  tiedOnDaily.sort(xp.compareLeaderboardStanding);
  assert.deepEqual(
    tiedOnDaily.map((r) => r.id),
    ['faster_levels_later', 'slower_levels_earlier', 'no_level_time'],
    'Faster total level clear time wins tiebreaker when Pop Cans, 3★, and Daily speed are tied',
  );
}

// 13. Iowa Showdown (1v1 Arena): Ticket regen + CT refill, pure-skill scoring + tiebreaker, 5-win streak ladder & Pop Cans
{
  assert.equal(xp.showdownWinPopCans(1), 0);
  assert.equal(xp.showdownWinPopCans(2), 0);
  assert.equal(xp.showdownWinPopCans(3), 75);
  assert.equal(xp.showdownWinPopCans(4), 0);
  assert.equal(xp.showdownWinPopCans(5), 150);

  const now = Date.UTC(2026, 10, 17, 17, 0, 0); // Tue Nov 17, 2026 11:00 CST
  let p = prog.defaultProgress(now);
  assert.equal(p.showdown.tickets, 3);
  assert.equal(p.showdown.currentStreak, 0);
  assert.equal(p.showdown.league, 'clover');

  // Spend all 3 free tickets
  for (let i = 0; i < 3; i += 1) {
    assert.equal(prog.canStartShowdown(p, now + i * 1000), true);
    p = prog.spendShowdownTicket(p, now + i * 1000);
  }
  assert.equal(p.showdown.tickets, 0);
  assert.equal(p.showdown.duelsPlayed, 3);
  assert.equal(prog.canStartShowdown(p, now + 5000), false);
  assert.equal(prog.spendShowdownTicket(p, now + 5000).showdown.tickets, 0);

  // Regenerates +1 ticket every 3 hours
  const after3h = now + prog.SHOWDOWN_TICKET_REFILL_MS + 1000;
  const settled3h = prog.settleShowdown(p, after3h);
  assert.equal(settled3h.showdown.tickets, 1);

  // Central Time midnight reset refills tickets back to 3
  const nextDayCt = now + 24 * 60 * 60 * 1000;
  const settledNextDay = prog.settleShowdown(p, nextDayCt);
  assert.equal(settledNextDay.showdown.tickets, 3);

  // Spend 40 Coins for +1 Ticket & Watch Ad (+1 Ticket), capped cleanly at MAX_SHOWDOWN_TICKETS when full or above
  p = { ...p, coins: 100 };
  const bought = prog.buyShowdownTicketWithCoins(p, now + 10_000);
  assert.equal(bought.ok, true);
  p = bought.progress;
  assert.equal(p.coins, 60);
  assert.equal(p.showdown.tickets, 1);
  p = prog.addShowdownTickets(p, 1, now + 12_000);
  assert.equal(p.showdown.tickets, 2);

  // Time-based duels: a clear beats a jam, the faster clear wins, and two jams go to more tiles cleared.
  const board = sd.selectShowdownBoard(xp.chicagoDateKey(now), 0);
  assert.ok(board.level.key.startsWith('showdown-'));
  assert.ok(sd.SHOWDOWN_POOL_KEYS.some((key) => board.boardSeed.endsWith(key)));
  const ghost = sd.generateFallbackGhostRun(board, 2, 'clover');
  assert.equal(ghost.isFallbackGhost, true);
  assert.equal('score' in ghost, false, 'Ghost runs carry only a clear time');
  assert.ok(ghost.elapsedMs >= board.parSec * 600 && ghost.elapsedMs <= board.parSec * 1000);

  const total = board.totalTiles;
  const clear = (elapsedMs) => ({ cleared: true, tilesCleared: total, totalTiles: total, elapsedMs });
  const jam = (tilesCleared, elapsedMs) => ({ cleared: false, tilesCleared, totalTiles: total, elapsedMs });
  assert.equal(sd.didPlayerWinShowdown(clear(31_200), clear(34_800)), true, 'Faster clear wins');
  assert.equal(sd.didPlayerWinShowdown(clear(36_000), clear(34_800)), false, 'Slower clear loses');
  assert.equal(sd.didPlayerWinShowdown(clear(34_800), clear(34_800)), true, 'Exact tie goes to the player');
  assert.equal(sd.didPlayerWinShowdown(clear(600_000), jam(total - 1, 20_000)), true, 'Any clear beats a jam');
  assert.equal(sd.didPlayerWinShowdown(jam(total - 1, 20_000), clear(600_000)), false, 'A jam never beats a clear');
  assert.equal(sd.didPlayerWinShowdown(jam(300, 90_000), jam(200, 40_000)), true, 'More tiles wins between jams');
  assert.equal(sd.didPlayerWinShowdown(jam(200, 50_000), jam(200, 40_000)), false, 'Equal jams go to the faster time');

  // Every duel board must actually punish careless play.
  for (const key of sd.SHOWDOWN_POOL_KEYS) {
    const level = gm.LEGACY_CAMPAIGN_LEVELS.find((candidate) => candidate.key === key);
    const columns = gm.buildReversePeelQueue(level);
    const loss = (carefulness) => {
      const random = gm.seededRandom(level.id * 7919);
      let losses = 0;
      for (let run = 0; run < 60; run += 1) if (!gm.simulateCasualPlayer(level, columns, random, carefulness)) losses += 1;
      return (losses * 100) / 60;
    };
    assert.ok(loss(0.9) >= 35 && loss(0) >= 75, `Showdown board ${key} is too forgiving`);
  }

  // Full 5-Win Streak Ladder rewards & Pop Cans:
  // Win 1: +30 Coins | Win 2: +50 Coins + 1 Booster | Win 3: +75 Pop Cans | Win 4: +100 Coins + 1 Honey Jar | Win 5: +150 Pop Cans + 200 Coins
  let s = prog.defaultProgress(now);
  s = prog.spendDiesel(prog.spendDiesel(s, now), now); // 5 -> 3 Honey Jars (next refill in +30m)
  const baseCoins = s.coins;
  const baseBoosters = Object.values(s.boosters).reduce((a, b) => a + b, 0);

  // Win 1
  let r = prog.recordShowdownOutcome(s, { won: true, boardSeed: 'seed-1', duelRef: 'd1', now });
  s = r.progress;
  assert.equal(r.summary.milestoneStep, 1);
  assert.equal(r.summary.newStreak, 1);
  assert.equal(r.summary.coinsGained, 30);
  assert.equal(r.summary.popCansRaw, 0);
  assert.equal(r.summary.trophiesGained, 10);

  // Win 2
  r = prog.recordShowdownOutcome(s, { won: true, boardSeed: 'seed-2', duelRef: 'd2', now: now + 1000, random: () => 0 });
  s = r.progress;
  assert.equal(r.summary.milestoneStep, 2);
  assert.equal(r.summary.newStreak, 2);
  assert.equal(r.summary.coinsGained, 50);
  assert.ok(r.summary.boosterGranted, 'Win 2 grants +1 Booster');
  assert.equal(Object.values(s.boosters).reduce((a, b) => a + b, 0), baseBoosters + 1);

  // Win 3 (+75 Pop Cans toward leaderboard!)
  r = prog.recordShowdownOutcome(s, { won: true, boardSeed: 'seed-3', duelRef: 'd3', now: now + 2000 });
  s = r.progress;
  assert.equal(r.summary.milestoneStep, 3);
  assert.equal(r.summary.newStreak, 3);
  assert.equal(r.summary.popCansRaw, 75);
  assert.equal(r.summary.popCansCounted, 75);
  assert.equal(s.popCans, 75);
  assert.equal(s.xpWeek.countedXp, 75);
  assert.equal(s.pendingXpQueue[s.pendingXpQueue.length - 1].kind, 'showdown_win');

  // Win 4 (+100 Coins + 1 Honey Jar)
  r = prog.recordShowdownOutcome(s, { won: true, boardSeed: 'seed-4', duelRef: 'd4', now: now + 3000 });
  s = r.progress;
  assert.equal(r.summary.milestoneStep, 4);
  assert.equal(r.summary.newStreak, 4);
  assert.equal(r.summary.coinsGained, 100);
  assert.equal(r.summary.honeyJarsGained, 1);
  assert.equal(s.diesel, 4);

  // Win 5 (Blue Ribbon Streak: +150 Pop Cans + 200 Coins, +15 Trophies, wraps currentStreak back to 0)
  r = prog.recordShowdownOutcome(s, { won: true, boardSeed: 'seed-5', duelRef: 'd5', now: now + 4000 });
  s = r.progress;
  assert.equal(r.summary.milestoneStep, 5);
  assert.equal(r.summary.completedFullLadder, true);
  assert.equal(r.summary.newStreak, 0, 'Current streak wraps to 0 after claiming Win 5');
  assert.equal(s.showdown.bestStreak, 5);
  assert.equal(r.summary.popCansRaw, 150);
  assert.equal(r.summary.coinsGained, 200);
  assert.equal(r.summary.trophiesGained, 15);
  assert.equal(s.popCans, 225, 'Full 5-win ladder awards 75 + 150 = 225 Pop Cans');
  assert.equal(s.coins - baseCoins, 30 + 50 + 100 + 200, 'Full 5-win ladder awards 380 Coins');
  assert.equal(s.showdown.weeklyTrophies, 55, '4×10 + 15 = 55 Weekly Arena Trophies -> Prairie League');
  assert.equal(s.showdown.league, 'prairie');

  // Loss resets active streak back to 0 while preserving bestStreak & trophies
  r = prog.recordShowdownOutcome(s, { won: true, boardSeed: 'seed-6', duelRef: 'd6', now: now + 5000 });
  s = r.progress;
  assert.equal(s.showdown.currentStreak, 1);
  r = prog.recordShowdownOutcome(s, { won: false, boardSeed: 'seed-7', duelRef: 'd7', now: now + 6000 });
  s = r.progress;
  assert.equal(r.summary.prevStreak, 1);
  assert.equal(r.summary.newStreak, 0);
  assert.equal(s.showdown.bestStreak, 5);
  assert.equal(s.showdown.losses, 1);
}

console.log('xp:verify passed — earning rules, daily cap, Chicago periods, clean Daily & level clear time tie-breakers, 0-Pop-Can replays, daily rewards, Iowa Showdown 1v1 ladder, handles, replay proofs, referrals, share builders, and progress verified.');
