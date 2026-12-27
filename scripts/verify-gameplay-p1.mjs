// Gameplay Project 1 automated verification suite:
// - Hardened ad sequencing & frequency caps (Levels 1-5, first-session 5m grace, 2-level + 5m active play cooldown,
//   rolling hourly cap, no-stacking with Roadside Postcards, County Finale/fail/rewarded/OS-resume suppression,
//   Clean Water Pass entitlement, persistence across restarts, fail-open & stale-transition cancellation).
// - Animation-independent, idempotent Victory reward commit (no double-award on re-entry or simulated restart).
// - Zero "Unknown County" / "Sent by Studio" attribution, Featured Neighbor reserved for real contributors,
//   accurate Next-Level Mystery Clue fallback, and geographically relevant Roadside Postcards.
// - Baseline Project 1 analytics hooks exist and execute non-blockingly.
// Usage: npm run gameplay:p1:verify
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';

const envDefines = {
  'import.meta.env.DEV': 'false',
  'import.meta.env.BASE_URL': '"/"',
  'import.meta.env.VITE_POSTHOG_KEY': '""',
  'import.meta.env.VITE_POSTHOG_HOST': '"https://us.i.posthog.com"',
  'import.meta.env.VITE_REVENUECAT_ANDROID_KEY': '""',
  'import.meta.env.VITE_ADMOB_ANDROID_BANNER_ID': '""',
  'import.meta.env.VITE_ADMOB_ANDROID_INTERSTITIAL_ID': '""',
  'import.meta.env.VITE_ADMOB_ANDROID_REWARDED_ID': '""',
  'import.meta.env.VITE_ADMOB_IOS_BANNER_ID': '""',
  'import.meta.env.VITE_ADMOB_IOS_INTERSTITIAL_ID': '""',
  'import.meta.env.VITE_ADMOB_IOS_REWARDED_ID': '""',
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
    _map: map,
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

const storage = createMemoryStorage();
globalThis.localStorage = storage;

const ads = await loadTs('src/ads.ts');
const victoryCommit = await loadTs('src/victoryCommit.ts');
const progressMod = await loadTs('src/progress.ts');
const gameMod = await loadTs('src/game.ts');
const attribution = await loadTs('src/postcardAttribution.ts');
const community = await loadTs('src/communityPhotos.ts');
const badges = await loadTs('src/contributorBadges.ts');
const photoToLevel = await loadTs('src/photoToLevel.ts');
const analytics = await loadTs('src/analytics.ts');

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${label}`);
}

async function checkAsync(label, fn) {
  await fn();
  passed += 1;
  console.log(`  [PASS] ${label}`);
}

console.log('Gameplay Project 1 Verification Suite');

// ---------------------------------------------------------------------------
// 1. Hardened Ad Sequencing & Frequency Caps
// ---------------------------------------------------------------------------
check('Levels 1–5 have zero forced interstitials', () => {
  const now = Date.UTC(2026, 11, 25, 18, 0, 0);
  ads.resetAdFrequencyState({
    firstSessionStartedAt: now - 30 * 60_000,
    activeGameplayMsSinceLastInterstitial: 15 * 60_000,
    resetConfig: true,
  });
  for (let lv = 1; lv <= 5; lv += 1) {
    const res = ads.evaluatePostLevelInterstitial({
      levelId: lv,
      isCustom: false,
      hasSupporterPass: false,
      levelsSinceInterstitial: 5,
      now,
    });
    assert.equal(res.eligible, false, `Level ${lv} must not show forced interstitial`);
    assert.equal(res.reason, 'below_min_level');
  }
});

check('First 5 minutes of a new player first session have zero forced interstitials', () => {
  const start = Date.UTC(2026, 11, 25, 18, 0, 0);
  ads.resetAdFrequencyState({
    firstSessionStartedAt: start,
    activeGameplayMsSinceLastInterstitial: 6 * 60_000,
    resetConfig: true,
  });
  const early = ads.evaluatePostLevelInterstitial({
    levelId: 6,
    isCustom: false,
    hasSupporterPass: false,
    levelsSinceInterstitial: 5,
    now: start + 4 * 60_000 + 59_000,
  });
  assert.equal(early.eligible, false);
  assert.equal(early.reason, 'first_session_grace');

  const afterGrace = ads.evaluatePostLevelInterstitial({
    levelId: 6,
    isCustom: false,
    hasSupporterPass: false,
    levelsSinceInterstitial: 5,
    now: start + 5 * 60_000 + 1,
  });
  assert.equal(afterGrace.eligible, true);
  assert.equal(afterGrace.reason, 'eligible');
});

check('Requires BOTH >= 2 completed levels AND >= 5 minutes of active gameplay between interstitials', () => {
  const now = Date.UTC(2026, 11, 25, 19, 0, 0);
  ads.resetAdFrequencyState({
    firstSessionStartedAt: now - 60 * 60_000,
    activeGameplayMsSinceLastInterstitial: 6 * 60_000,
    resetConfig: true,
  });

  // Only 1 level completed since last interstitial -> blocked by level_cadence even with 6m active play
  const onlyOneLevel = ads.evaluatePostLevelInterstitial({
    levelId: 8,
    isCustom: false,
    hasSupporterPass: false,
    levelsSinceInterstitial: 0,
    now,
  });
  assert.equal(onlyOneLevel.eligible, false);
  assert.equal(onlyOneLevel.reason, 'level_cadence');

  // 2 levels completed, but only 4m59s active gameplay -> blocked by active_gameplay_cooldown
  ads.resetAdFrequencyState({
    firstSessionStartedAt: now - 60 * 60_000,
    activeGameplayMsSinceLastInterstitial: 4 * 60_000 + 59_000,
    resetConfig: true,
  });
  const shortPlay = ads.evaluatePostLevelInterstitial({
    levelId: 8,
    isCustom: false,
    hasSupporterPass: false,
    levelsSinceInterstitial: 1,
    now,
  });
  assert.equal(shortPlay.eligible, false);
  assert.equal(shortPlay.reason, 'active_gameplay_cooldown');

  // Add 2 more seconds of active play -> eligible
  ads.recordActiveGameplayMs(2_000, now);
  const bothMet = ads.evaluatePostLevelInterstitial({
    levelId: 8,
    isCustom: false,
    hasSupporterPass: false,
    levelsSinceInterstitial: 1,
    now,
  });
  assert.equal(bothMet.eligible, true);
});

check('Enforces rolling hourly cap (default 4) and unlocks after 60-minute window slides', () => {
  const base = Date.UTC(2026, 11, 25, 20, 0, 0);
  ads.resetAdFrequencyState({
    firstSessionStartedAt: base - 120 * 60_000,
    interstitialTimestamps: [
      base - 50 * 60_000,
      base - 35 * 60_000,
      base - 20 * 60_000,
      base - 6 * 60_000,
    ],
    activeGameplayMsSinceLastInterstitial: 6 * 60_000,
    lastInterstitialClosedAt: base - 6 * 60_000,
    resetConfig: true,
  });

  const capped = ads.evaluatePostLevelInterstitial({
    levelId: 14,
    isCustom: false,
    hasSupporterPass: false,
    levelsSinceInterstitial: 2,
    now: base,
  });
  assert.equal(capped.eligible, false);
  assert.equal(capped.reason, 'hourly_cap');
  assert.equal(capped.hourlyCount, 4);

  // 11 minutes later, the oldest timestamp (base - 50m) is now 61 minutes old -> 3 in last hour -> eligible
  const freed = ads.evaluatePostLevelInterstitial({
    levelId: 14,
    isCustom: false,
    hasSupporterPass: false,
    levelsSinceInterstitial: 2,
    now: base + 11 * 60_000,
  });
  assert.equal(freed.eligible, true);
  assert.equal(freed.hourlyCount, 3);
});

check('Blocks forced interstitials on failure, County Finale, Roadside Postcard, rewarded grace, OS resume, and Supporter Pass', () => {
  const now = Date.UTC(2026, 11, 25, 21, 0, 0);
  ads.resetAdFrequencyState({
    firstSessionStartedAt: now - 60 * 60_000,
    activeGameplayMsSinceLastInterstitial: 10 * 60_000,
    resetConfig: true,
  });
  const baseInput = {
    levelId: 10,
    isCustom: false,
    hasSupporterPass: false,
    levelsSinceInterstitial: 3,
    now,
  };

  assert.equal(ads.evaluatePostLevelInterstitial({ ...baseInput, levelFailed: true }).reason, 'level_failed');
  assert.equal(ads.evaluatePostLevelInterstitial({ ...baseInput, isCountyFinale: true }).reason, 'county_finale');
  assert.equal(
    ads.evaluatePostLevelInterstitial({ ...baseInput, willShowRoadsidePostcard: true }).reason,
    'roadside_postcard_shown',
  );
  assert.equal(
    ads.evaluatePostLevelInterstitial({ ...baseInput, hasSupporterPass: true }).reason,
    'suppressed_entitlement',
  );

  // Rewarded ad grace
  ads.recordRewardedClosed(now - 30_000);
  assert.equal(ads.evaluatePostLevelInterstitial(baseInput).reason, 'rewarded_grace');

  // Clear rewarded grace, trigger OS resume grace
  ads.resetAdFrequencyState({
    firstSessionStartedAt: now - 60 * 60_000,
    activeGameplayMsSinceLastInterstitial: 10 * 60_000,
    resetConfig: true,
  });
  ads.recordOsAppResume(now - 10_000);
  assert.equal(ads.evaluatePostLevelInterstitial(baseInput).reason, 'os_resume_grace');

  // After OS resume grace expires -> eligible
  assert.equal(
    ads.evaluatePostLevelInterstitial({ ...baseInput, now: now + ads.OS_RESUME_INTERSTITIAL_GRACE_MS + 1 }).eligible,
    true,
  );
});

await checkAsync('Persists ad frequency timestamps across simulated app restarts (fresh module reload)', async () => {
  storage.clear();
  const now = Date.UTC(2026, 11, 25, 22, 0, 0);
  ads.resetAdFrequencyState({
    firstSessionStartedAt: now - 60 * 60_000,
    activeGameplayMsSinceLastInterstitial: 6 * 60_000,
    resetConfig: true,
  });
  ads.recordInterstitialShown(now);
  assert.ok(storage.getItem(ads.AD_FREQUENCY_STORAGE_KEY), 'ad frequency state should persist in localStorage');

  // Fresh module load simulates cold app restart reading the same localStorage
  const adsReloaded = await loadTs('src/ads.ts');
  const reloadedState = adsReloaded.getAdFrequencyState(now + 10_000);
  assert.equal(reloadedState.interstitialTimestamps.length, 1);
  assert.equal(reloadedState.activeGameplayMsSinceLastInterstitial, 0);
  const res = adsReloaded.evaluatePostLevelInterstitial({
    levelId: 12,
    isCustom: false,
    hasSupporterPass: false,
    levelsSinceInterstitial: 2,
    now: now + 10_000,
  });
  assert.equal(res.eligible, false);
  assert.equal(res.reason, 'active_gameplay_cooldown');
});

await checkAsync('Fail-open on unavailable/throwing ads AND cancels late-loading ads after next level starts', async () => {
  ads.resetAdFrequencyState({
    firstSessionStartedAt: Date.now() - 60 * 60_000,
    activeGameplayMsSinceLastInterstitial: 10 * 60_000,
    resetConfig: true,
  });

  // Failing presenter -> fail-open 'unavailable' without throwing
  ads.registerInterstitialPresenter(async () => {
    throw new Error('network error');
  });
  const failRes = await ads.showInterstitial('post-level');
  assert.equal(failRes, 'unavailable');

  // Late-loading ad whose transition token is invalidated when the next puzzle starts -> 'skipped' & never recorded
  let resolveLateAd;
  ads.registerInterstitialPresenter(
    () =>
      new Promise((resolve) => {
        resolveLateAd = resolve;
      }),
  );
  const token = ads.beginAdTransitionToken();
  const pendingPromise = ads.showInterstitial('post-level', { transitionToken: token });
  // Simulate player starting the next level before the ad resolves
  ads.cancelPendingInterstitial();
  resolveLateAd('shown');
  const lateRes = await pendingPromise;
  assert.equal(lateRes, 'skipped', 'Stale ad resolving after next level starts must be skipped');
  assert.equal(
    ads.getAdFrequencyState().interstitialTimestamps.length,
    0,
    'Cancelled stale ad must not be counted as shown',
  );
  ads.registerInterstitialPresenter(null);
});

// ---------------------------------------------------------------------------
// 2. Animation-Independent, Idempotent Victory Reward Commit
// ---------------------------------------------------------------------------
await checkAsync('Commits rewards atomically before animation and never double-awards on re-entry or app restart', async () => {
  storage.clear();
  victoryCommit.resetCommittedVictories();
  const now = Date.UTC(2026, 11, 25, 18, 30, 0);
  const start = progressMod.defaultProgress(now);
  const level1 = gameMod.LEVELS[0];
  const breakdown = gameMod.scoreLevelClear(level1, 28, false);
  const commitId = victoryCommit.createVictoryCommitId(level1.key, 1, now);

  // First commit (runs BEFORE Victory animation)
  const first = victoryCommit.commitLevelVictoryIdempotent(start, {
    commitId,
    mode: 'campaign',
    level: level1,
    breakdown,
    activeWallMs: 28_000,
    usedBooster: false,
    usedRescue: false,
    devFinished: false,
    proof: null,
    now,
  });
  assert.equal(first.committed, true);
  assert.equal(first.duplicate, false);
  assert.ok(first.snapshot);
  assert.ok(first.snapshot.coinsEarned > 0, 'First clear awards Coins');
  assert.ok(first.snapshot.popCansEarned > 0, 'First clear awards Pop Cans');
  assert.ok(first.progress.cleared.includes(level1.id), 'Level marked cleared immediately');
  assert.equal(first.progress.unlockedLevel, 2, 'Next level unlocked immediately');

  // Verify persisted immediately in localStorage (closing app at 0.1s mid-animation preserves everything)
  const persisted = progressMod.loadProgress();
  assert.equal(persisted.coins, first.progress.coins);
  assert.equal(persisted.popCans, first.progress.popCans);
  assert.ok(persisted.cleared.includes(level1.id));

  // Re-entry with same commitId in same session -> strict no-op
  const dupInMemory = victoryCommit.commitLevelVictoryIdempotent(first.progress, {
    commitId,
    mode: 'campaign',
    level: level1,
    breakdown,
    activeWallMs: 28_000,
    usedBooster: false,
    usedRescue: false,
    devFinished: false,
    proof: null,
    now: now + 500,
  });
  assert.equal(dupInMemory.committed, false);
  assert.equal(dupInMemory.duplicate, true);
  assert.equal(dupInMemory.progress.coins, first.progress.coins);
  assert.equal(dupInMemory.progress.popCans, first.progress.popCans);

  // Cold app reopen (fresh module load reading localStorage) -> STILL strictly idempotent!
  const victoryCommitReloaded = await loadTs('src/victoryCommit.ts');
  const dupAfterReopen = victoryCommitReloaded.commitLevelVictoryIdempotent(persisted, {
    commitId,
    mode: 'campaign',
    level: level1,
    breakdown,
    activeWallMs: 28_000,
    usedBooster: false,
    usedRescue: false,
    devFinished: false,
    proof: null,
    now: now + 5000,
  });
  assert.equal(dupAfterReopen.committed, false);
  assert.equal(dupAfterReopen.duplicate, true);
  assert.equal(dupAfterReopen.progress.coins, persisted.coins);
  assert.equal(dupAfterReopen.progress.popCans, persisted.popCans);
});

// ---------------------------------------------------------------------------
// 3. Zero "Unknown County" / "Sent by Studio" Attribution & Geographic Relevance
// ---------------------------------------------------------------------------
check('Eliminates Unknown County and Sent by Studio across all sanitizers and credit helpers', () => {
  for (const badCounty of ['', ' ', 'Unknown', 'unknown county', 'UNKNOWN', 'N/A', 'null']) {
    const out = attribution.sanitizePostcardCounty(badCounty);
    assert.ok(!/unknown/i.test(out), `County sanitizer leaked Unknown for "${badCounty}": ${out}`);
    assert.equal(out, 'Iowa');
    assert.ok(!/unknown/i.test(community.formatCommunityCountyLabel(badCounty)));
    assert.ok(!/unknown/i.test(photoToLevel.countyLabel(badCounty)));
  }
  assert.equal(attribution.sanitizePostcardCounty('Dickinson'), 'Dickinson County');
  assert.equal(attribution.sanitizePostcardCounty('Dickinson County'), 'Dickinson County');
  assert.equal(attribution.sanitizePostcardCounty('Iowa'), 'Iowa');

  for (const studioCredit of ['', 'Studio', 'studio', 'Admin', 'Staff', 'Iowa Classics', 'Postcards from the Midwest player']) {
    const formatted = attribution.formatCommunityPostcardCredit(studioCredit);
    assert.equal(formatted.isOfficial, true, `"${studioCredit}" must be recognized as official`);
    assert.equal(formatted.prefix, null, `"${studioCredit}" must not have "Sent by" prefix`);
    assert.ok(!/sent by\s+studio/i.test(formatted.fullText), `Leaked Sent by Studio for "${studioCredit}"`);
    assert.equal(formatted.label, 'Iowa Classics');
    assert.equal(attribution.formatOfficialPostcardCredit(studioCredit), 'Iowa Classics');
    assert.equal(photoToLevel.creditLine(studioCredit), 'Iowa Classics');
  }

  // Real community contributor preserves "Sent by [Name]"
  const neighbor = attribution.formatCommunityPostcardCredit('Jane from Winterset');
  assert.equal(neighbor.isOfficial, false);
  assert.equal(neighbor.prefix, 'Sent by');
  assert.equal(neighbor.fullText, 'Sent by Jane from Winterset');

  // Actual photographer credit preserved cleanly for official photos
  assert.equal(
    attribution.formatOfficialPostcardCredit('Photo: John Doe / CC BY-SA 4.0'),
    'John Doe / CC BY-SA 4.0',
  );
});

check('Reserves Featured Neighbor strictly for real approved community contributors', () => {
  const studioFeatured = [
    {
      day: '2026-12-21',
      title: 'Winter Bridge',
      town: 'Winterset',
      county: 'Madison County',
      story: 'Test',
      credit: 'Studio',
      photo: 'https://example.com/1.jpg',
      authorKey: 'studio-key',
    },
    {
      day: '2026-12-14',
      title: 'Okoboji Sunset',
      town: 'Arnolds Park',
      county: 'Dickinson County',
      story: 'Sunset by the pier',
      credit: 'Sarah from Spirit Lake',
      photo: 'https://example.com/2.jpg',
      authorKey: 'neighbor-sarah',
    },
  ];
  assert.equal(
    badges.highestBadgeForPublicAuthor('studio-key', 'Studio', [], studioFeatured),
    null,
    'Studio must NEVER receive Featured Neighbor badge',
  );
  assert.equal(
    badges.highestBadgeForPublicAuthor(undefined, 'Iowa Classics', [], studioFeatured),
    null,
    'Iowa Classics must NEVER receive Featured Neighbor badge',
  );
  const realBadge = badges.highestBadgeForPublicAuthor(
    'neighbor-sarah',
    'Sarah from Spirit Lake',
    [],
    studioFeatured,
  );
  assert.ok(realBadge && realBadge.id === 'featured_neighbor', 'Real featured contributor earns Featured Neighbor');
});

check('Every campaign level has real county attribution and accurate Next-Level Mystery Clue fallback', () => {
  for (const lv of gameMod.LEVELS) {
    assert.ok(lv.county && !/unknown/i.test(lv.county), `Level ${lv.id} (${lv.key}) has invalid county "${lv.county}"`);
    assert.ok(!/studio/i.test(lv.photoCredit ?? ''), `Level ${lv.id} (${lv.key}) has studio credit "${lv.photoCredit}"`);
  }
  const lv1 = gameMod.LEVELS[0];
  const lv2 = gameMod.LEVELS[1];
  const ch0 = gameMod.CHAPTERS[0];
  const fallbackClue = attribution.getNextLevelMysteryClue(lv2, ch0, ch0);
  assert.ok(fallbackClue && fallbackClue.text.includes(ch0.county) && !fallbackClue.isCustomClue);

  const customClue = attribution.getNextLevelMysteryClue(
    { ...lv2, mysteryClue: 'Look for a historic stone bridge over a winding river.' },
    ch0,
    ch0,
  );
  assert.ok(customClue && customClue.isCustomClue && customClue.text.includes('historic stone bridge'));
});

check('Roadside Snapshots prefer same/bordering county and never auto-push unrelated counties by default', () => {
  const samplePhotos = [
    {
      id: 'p-polk',
      title: 'Capitol Dome',
      town: 'Des Moines',
      county: 'Polk County',
      story: 'Golden dome',
      credit: 'Sam from Des Moines',
      photo: 'https://example.com/polk.jpg',
      width: 1080,
      height: 810,
      showOnHome: true,
      showBetweenLevels: true,
      publishedAt: '2026-12-20T12:00:00Z',
    },
    {
      id: 'p-clay',
      title: 'Clay County Fair',
      town: 'Spencer',
      county: 'Clay County',
      story: 'Fair lights',
      credit: 'Alex from Spencer',
      photo: 'https://example.com/clay.jpg',
      width: 1080,
      height: 810,
      showOnHome: true,
      showBetweenLevels: true,
      publishedAt: '2026-12-21T12:00:00Z',
    },
  ];

  // Touring Dickinson County (borders Clay County, NOT Polk County): picks Clay County as neighboring_county
  const nearMatch = community.pickRoadsideSnapshot(samplePhotos, 'Dickinson County', []);
  assert.ok(nearMatch);
  assert.equal(nearMatch.photo.id, 'p-clay');
  assert.equal(nearMatch.matchScope, 'neighboring_county');

  // Touring Dubuque County (far from both Polk and Clay): default returns null instead of unrelated county
  const unrelatedDefault = community.pickRoadsideSnapshot(samplePhotos, 'Dubuque County', []);
  assert.equal(unrelatedDefault, null, 'Must not auto-push an unrelated county photo by default');

  // Explicit opt-in statewide discovery works when requested
  const explicitStatewide = community.pickRoadsideSnapshot(samplePhotos, 'Dubuque County', [], {
    allowStatewideFallback: true,
  });
  assert.ok(explicitStatewide && explicitStatewide.matchScope === 'statewide_discovery');
});

// ---------------------------------------------------------------------------
// 4. Baseline Analytics Event Contract
// ---------------------------------------------------------------------------
check('All Project 1 baseline analytics helpers are exported and non-blocking', () => {
  const requiredHelpers = [
    'trackVictoryRevealViewed',
    'trackPostcardEnlarged',
    'trackPostcardFlipped',
    'trackPostcardShared',
    'trackVictoryContinued',
    'trackNextLevelStarted',
    'trackAdRequested',
    'trackAdDisplayed',
    'trackAdDismissed',
    'trackAdFailed',
    'trackGameResumed',
  ];
  for (const name of requiredHelpers) {
    assert.equal(typeof analytics[name], 'function', `Missing analytics export ${name}`);
  }
  analytics.trackVictoryRevealViewed({ level_key: 'madison-1', mode: 'campaign', is_postcard: false, stars: 3, county: 'Madison County' });
  analytics.trackPostcardEnlarged({ postcard_id: 'campaign-madison-1', county: 'Madison County', source: 'victory_reveal' });
  analytics.trackPostcardFlipped({ postcard_id: 'campaign-madison-1', county: 'Madison County', side: 'back', source: 'victory_reveal' });
  analytics.trackPostcardShared({ postcard_id: 'campaign-madison-1', county: 'Madison County', mode: 'image', surface: 'postcard' });
  analytics.trackVictoryContinued({ level_key: 'madison-1', mode: 'campaign', accelerated: false, reveal_duration_ms: 2900 });
  analytics.trackNextLevelStarted({ from_level_key: 'madison-1', to_level_id: 2, county: 'Madison County', had_interstitial: false, had_roadside_postcard: false });
  analytics.trackAdRequested({ ad_format: 'interstitial', placement: 'post-level' });
  analytics.trackAdDisplayed({ ad_format: 'interstitial', placement: 'post-level' });
  analytics.trackAdDismissed({ ad_format: 'interstitial', placement: 'post-level' });
  analytics.trackAdFailed({ ad_format: 'interstitial', placement: 'post-level', reason: 'load_timeout_fail_open' });
  analytics.trackGameResumed({ source: 'os_background', away_ms: 4200, screen: 'game' });
});

console.log(`\nGameplay Project 1 verification passed (${passed} checks).`);
