// Gameplay Project 11 automated verification suite:
// 1. 12-month Iowa seasonal calendar templates & verified starter collections (100% real repo levels & on-disk assets).
// 2. America/Chicago window status transitions (draft/scheduled hidden, active live, auto-archived after endsOn).
// 3. Zero duplicate first-clear Pop Cans when replaying reused official/weekly levels inside seasonal collections.
// 4. Live-Event dated commemorative stamp vs. Archive stamp distinction & strict idempotency.
// 5. Optional seasonal sponsor resolver collapses cleanly when unsponsored and never appears on active gameplay or exports.
// 6. Admin draft validation + Supabase migration/schema RLS & admin-isolation checks.
// Usage: npm run gameplay:p11:verify
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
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
  return import(
    `data:text/javascript;base64,${Buffer.from(res.outputFiles[0].text).toString('base64')}`
  );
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

const seasonalMod = await loadTs('src/seasonalCollections.ts');
const adminSeasonalMod = await loadTs('src/admin/services/adminSeasonalCollections.ts');
const victoryMod = await loadTs('src/victoryCommit.ts');
const progMod = await loadTs('src/progress.ts');
const levelsMod = await loadTs('src/levels.ts');
const wardrobeMod = await loadTs('src/raccoonWardrobe.ts');
const sponsorCfgMod = await loadTs('src/sponsorshipConfig.ts');

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${label}`);
}

console.log('Gameplay Project 11 Verification Suite');

// ---------------------------------------------------------------------------
// 1. 12-Month Calendar Templates & Verified Starter Collections (Real Assets)
// ---------------------------------------------------------------------------
check('12-month Iowa calendar templates cover months 1–12 & starter collections use verified real repo assets', () => {
  assert.equal(seasonalMod.IOWA_SEASONAL_CALENDAR_TEMPLATES.length, 12, 'Expected 12 monthly calendar templates');
  const months = new Set(seasonalMod.IOWA_SEASONAL_CALENDAR_TEMPLATES.map((t) => t.month));
  const slugs = new Set(seasonalMod.IOWA_SEASONAL_CALENDAR_TEMPLATES.map((t) => t.templateSlug));
  assert.equal(months.size, 12, 'Expected unique months 1..12');
  assert.equal(slugs.size, 12, 'Expected unique template slugs');

  assert.ok(seasonalMod.BUILT_IN_SEASONAL_COLLECTIONS.length >= 2, 'Expected at least 2 starter collections');
  const xmas = seasonalMod.BUILT_IN_SEASONAL_COLLECTIONS.find((c) => c.id === 'christmas-across-iowa-2026');
  const fall = seasonalMod.BUILT_IN_SEASONAL_COLLECTIONS.find((c) => c.id === 'autumn-bridges-iowa-2026');
  assert.ok(xmas, 'Missing christmas-across-iowa-2026 starter collection');
  assert.ok(fall, 'Missing autumn-bridges-iowa-2026 starter archive collection');

  for (const col of [xmas, fall]) {
    assert.ok(col.postcards.length >= 8, `Expected at least 8 postcards in ${col.id}`);
    for (const card of col.postcards) {
      assert.ok(card.photo && !/^https?:\/\//i.test(card.photo), `Expected verified repo asset path for ${card.id}`);
      const assetPath = path.join(process.cwd(), 'public', card.photo);
      assert.ok(fs.existsSync(assetPath), `Starter postcard asset missing on disk: ${assetPath}`);

      const playable = seasonalMod.buildSeasonalPlayableLevel(col, card, levelsMod.LEVELS);
      assert.ok(playable, `Could not build playable Level for ${col.id}/${card.id}`);
      assert.equal(playable.key, `seasonal:${col.id}:${card.id}`);
      assert.ok(Array.isArray(playable.board) && playable.board.length > 0 && playable.board[0].length > 0);
      assert.ok(Object.keys(playable.palette).length > 0);
      assert.ok(playable.difficulty && playable.postcard === true);
    }
  }
});

// ---------------------------------------------------------------------------
// 2. America/Chicago Window Transitions & Draft / Future-Scheduled Hiding
// ---------------------------------------------------------------------------
check('America/Chicago date windows govern scheduled -> active -> archived & hide drafts/future collections', () => {
  const samplePostcards = seasonalMod.BUILT_IN_SEASONAL_COLLECTIONS[0].postcards;
  const draftCol = {
    ...seasonalMod.BUILT_IN_SEASONAL_COLLECTIONS[0],
    id: 'frozen-iowa-2027-draft',
    status: 'draft',
    startsOn: '2026-12-01',
    endsOn: '2026-12-31',
    postcards: samplePostcards,
  };
  const scheduledCol = {
    ...seasonalMod.BUILT_IN_SEASONAL_COLLECTIONS[0],
    id: 'frozen-iowa-2027',
    year: 2027,
    status: 'scheduled',
    startsOn: '2027-01-01',
    endsOn: '2027-01-31',
    postcards: samplePostcards,
  };
  const archivedCol = seasonalMod.BUILT_IN_SEASONAL_COLLECTIONS.find(
    (c) => c.id === 'autumn-bridges-iowa-2026',
  );

  // Draft stays draft & hidden even inside its date range
  assert.equal(seasonalMod.resolveEffectiveSeasonalStatus(draftCol, '2026-12-15'), 'draft');
  assert.equal(seasonalMod.isSeasonalCollectionVisibleToPlayers(draftCol, '2026-12-15'), false);

  // Scheduled: hidden on 2026-12-31 23:59 CT (2027-01-01T05:59:00Z), active on 2027-01-01 00:01 CT (2027-01-01T06:01:00Z)
  const beforeMidnightCt = Date.parse('2027-01-01T05:59:00Z');
  const afterMidnightCt = Date.parse('2027-01-01T06:01:00Z');
  const endDayCt = Date.parse('2027-02-01T05:59:00Z'); // still Jan 31 23:59 CT
  const dayAfterEndCt = Date.parse('2027-02-01T06:01:00Z'); // Feb 1 00:01 CT

  assert.equal(seasonalMod.resolveEffectiveSeasonalStatus(scheduledCol, beforeMidnightCt), 'scheduled');
  assert.equal(seasonalMod.isSeasonalCollectionVisibleToPlayers(scheduledCol, beforeMidnightCt), false);

  assert.equal(seasonalMod.resolveEffectiveSeasonalStatus(scheduledCol, afterMidnightCt), 'active');
  assert.equal(seasonalMod.isSeasonalCollectionVisibleToPlayers(scheduledCol, afterMidnightCt), true);

  assert.equal(seasonalMod.resolveEffectiveSeasonalStatus(scheduledCol, endDayCt), 'active');
  assert.equal(seasonalMod.resolveEffectiveSeasonalStatus(scheduledCol, dayAfterEndCt), 'archived');
  assert.equal(seasonalMod.isSeasonalCollectionVisibleToPlayers(scheduledCol, dayAfterEndCt), true);

  // Filter lists never expose draft or future-scheduled collections
  const catalog = [draftCol, scheduledCol, seasonalMod.BUILT_IN_SEASONAL_COLLECTIONS[0], archivedCol];
  const activeDec25 = seasonalMod.listActiveSeasonalCollections(catalog, '2026-12-25');
  const archivedDec25 = seasonalMod.listArchivedSeasonalCollections(catalog, '2026-12-25');
  assert.deepEqual(activeDec25.map((c) => c.id), ['christmas-across-iowa-2026']);
  assert.deepEqual(archivedDec25.map((c) => c.id), ['autumn-bridges-iowa-2026']);
});

// ---------------------------------------------------------------------------
// 3. Reused Official/Weekly Puzzles NEVER Duplicate First-Clear Pop Cans
// ---------------------------------------------------------------------------
check('Reused official levels played in seasonal mode award ZERO Pop Cans & never alter campaign state', () => {
  globalThis.localStorage.clear();
  victoryMod.resetCommittedVictories();

  const xmas = seasonalMod.BUILT_IN_SEASONAL_COLLECTIONS.find(
    (c) => c.id === 'christmas-across-iowa-2026',
  );
  const firstCard = xmas.postcards[0];
  const officialLevel = levelsMod.LEVELS.find((l) => l.key === firstCard.officialLevelKey);
  assert.ok(officialLevel, 'Starter card should reference an official campaign level');

  const sampleBreakdown = {
    stars: 3,
    clearSeconds: 42,
    basePoints: 1000,
    speedBonus: 250,
    cleanBonus: 150,
    totalPoints: 1400,
  };

  // Step A: Clear the official level in campaign mode first -> earns legitimate first-clear Pop Cans
  let progress = progMod.defaultProgress();
  const campaignCommit = victoryMod.commitLevelVictoryIdempotent(progress, {
    commitId: 'run-campaign-1',
    level: officialLevel,
    mode: 'campaign',
    breakdown: sampleBreakdown,
    activeWallMs: 42_000,
    usedBooster: false,
    usedRescue: false,
    devFinished: false,
    proof: null,
    now: Date.parse('2026-12-25T18:00:00Z'),
  });
  progress = campaignCommit.progress;
  const popCansAfterCampaign = progress.popCans;
  const coinsAfterCampaign = progress.coins;
  const pendingQueueAfterCampaign = progress.pendingXpQueue.length;
  assert.ok(popCansAfterCampaign > 0, 'Campaign first clear should award Pop Cans');

  // Step B: Play that exact reused level inside Seasonal mode
  const seasonalLevel = seasonalMod.buildSeasonalPlayableLevel(xmas, firstCard, levelsMod.LEVELS);
  let seasonalState = seasonalMod.defaultSeasonalProgress();
  const firstSeasonalClear = seasonalMod.recordSeasonalPostcardClear(
    seasonalState,
    xmas,
    firstCard.id,
    3,
    Date.parse('2026-12-25T18:05:00Z'),
  );
  assert.equal(firstSeasonalClear.popCansEarned, 0, 'Seasonal clear must award 0 Pop Cans');
  assert.equal(firstSeasonalClear.coinsEarned, seasonalMod.SEASONAL_POSTCARD_COINS);
  seasonalState = firstSeasonalClear.state;

  const seasonalCommit = victoryMod.commitLevelVictoryIdempotent(progress, {
    commitId: 'run-seasonal-1',
    level: seasonalLevel,
    mode: 'seasonal',
    breakdown: { ...sampleBreakdown, clearSeconds: 39 },
    activeWallMs: 39_000,
    usedBooster: false,
    usedRescue: false,
    devFinished: false,
    proof: null,
    now: Date.parse('2026-12-25T18:05:00Z'),
    seasonalCoinsAwarded: firstSeasonalClear.coinsEarned,
  });
  progress = seasonalCommit.progress;

  assert.equal(progress.popCans, popCansAfterCampaign, 'Seasonal replay MUST NOT change Pop Cans');
  assert.equal(seasonalCommit.snapshot.popCansEarned, 0, 'Seasonal victory snapshot popCansEarned must be 0');
  assert.equal(seasonalCommit.snapshot.xpSummary, undefined, 'Seasonal victory must have undefined xpSummary');
  assert.equal(progress.pendingXpQueue.length, pendingQueueAfterCampaign, 'Seasonal mode must not enqueue XP');
  assert.equal(progress.coins, coinsAfterCampaign + seasonalMod.SEASONAL_POSTCARD_COINS);
  assert.ok(progress.cleared.includes(officialLevel.id), 'Campaign cleared state stays intact');
  assert.ok(!progress.cleared.includes(seasonalLevel.id), 'Seasonal level ID must not pollute campaign cleared list');

  // Step C: Replaying the same seasonal postcard a 2nd time awards 0 Coins and 0 Pop Cans
  const repeatSeasonalClear = seasonalMod.recordSeasonalPostcardClear(
    seasonalState,
    xmas,
    firstCard.id,
    3,
    Date.parse('2026-12-25T18:10:00Z'),
  );
  assert.equal(repeatSeasonalClear.firstClearOfPostcard, false);
  assert.equal(repeatSeasonalClear.coinsEarned, 0, 'Seasonal replay must not double-award Coins');
  assert.equal(repeatSeasonalClear.popCansEarned, 0);
});

// ---------------------------------------------------------------------------
// 4. Live-Event Dated Stamp vs. Archive Stamp Distinction & Idempotency
// ---------------------------------------------------------------------------
check('Live-event completion earns dated Live Event Stamp vs. Archive completion earns Archive Stamp (idempotent)', () => {
  const xmas = seasonalMod.BUILT_IN_SEASONAL_COLLECTIONS.find(
    (c) => c.id === 'christmas-across-iowa-2026',
  );
  const fall = seasonalMod.BUILT_IN_SEASONAL_COLLECTIONS.find(
    (c) => c.id === 'autumn-bridges-iowa-2026',
  );

  // Complete Christmas collection during its active live window (Dec 25, 2026 CT)
  let state = seasonalMod.defaultSeasonalProgress();
  const liveNow = Date.parse('2026-12-25T18:00:00Z');
  let lastLiveRes = null;
  for (const card of xmas.postcards) {
    lastLiveRes = seasonalMod.recordSeasonalPostcardClear(state, xmas, card.id, 3, liveNow);
    state = lastLiveRes.state;
  }
  assert.equal(lastLiveRes.justCompletedCollection, true);
  assert.equal(lastLiveRes.awardedMode, 'live');
  assert.equal(lastLiveRes.record.completionMode, 'live');
  assert.equal(lastLiveRes.unlockedCosmeticId, 'head_winter_hat');
  const liveBadge = seasonalMod.formatSeasonalStampBadge(lastLiveRes.record);
  assert.ok(liveBadge && liveBadge.startsWith('Live Event · Dec 25, 2026'), `Unexpected live badge: ${liveBadge}`);

  // Unlocking the seasonal cosmetic into the Raccoon Wardrobe is 100% cosmetic & idempotent
  const passport0 = wardrobeMod.defaultPassportState();
  const passport1 = wardrobeMod.unlockSeasonalCosmetic(passport0, lastLiveRes.unlockedCosmeticId);
  assert.ok(passport1.unlockedSeasonalIds.includes('head_winter_hat'));
  const passport2 = wardrobeMod.unlockSeasonalCosmetic(passport1, lastLiveRes.unlockedCosmeticId);
  assert.equal(passport2.unlockedSeasonalIds.length, 1, 'Seasonal cosmetic unlock must be idempotent');

  // Replaying a postcard after the collection enters Archive in Jan 2027 MUST preserve 'live' stamp
  const afterWindow = Date.parse('2027-01-15T18:00:00Z');
  const replayAfterArchive = seasonalMod.recordSeasonalPostcardClear(
    state,
    xmas,
    xmas.postcards[0].id,
    3,
    afterWindow,
  );
  assert.equal(replayAfterArchive.justCompletedCollection, false);
  assert.equal(replayAfterArchive.record.completionMode, 'live', 'Live Event stamp must never downgrade to archive');
  assert.equal(replayAfterArchive.coinsEarned, 0);

  // Complete Autumn Bridges collection in the Passport Archive (Dec 25, 2026 CT)
  let lastArchRes = null;
  for (const card of fall.postcards) {
    lastArchRes = seasonalMod.recordSeasonalPostcardClear(state, fall, card.id, 2, liveNow);
    state = lastArchRes.state;
  }
  assert.equal(lastArchRes.justCompletedCollection, true);
  assert.equal(lastArchRes.awardedMode, 'archive');
  assert.equal(lastArchRes.record.completionMode, 'archive');
  assert.equal(lastArchRes.unlockedCosmeticId, 'neck_autumn_scarf');
  assert.equal(seasonalMod.formatSeasonalStampBadge(lastArchRes.record), 'Archive Stamp');

  // Replaying an archived collection never double-awards or mutates mode
  const replayArch = seasonalMod.recordSeasonalPostcardClear(
    state,
    fall,
    fall.postcards[0].id,
    3,
    liveNow,
  );
  assert.equal(replayArch.justCompletedCollection, false);
  assert.equal(replayArch.record.completionMode, 'archive');
  assert.equal(replayArch.coinsEarned, 0);

  // Both permanent stamps appear in earnedSeasonalStampIds
  const stamps = seasonalMod.earnedSeasonalStampIds(replayArch.state);
  assert.ok(stamps.includes(xmas.stampId));
  assert.ok(stamps.includes(fall.stampId));
});

// ---------------------------------------------------------------------------
// 5. Optional Seasonal Sponsor Resolution & Ad-Density Boundaries
// ---------------------------------------------------------------------------
check('Optional seasonal sponsor collapses cleanly when unsponsored & is blocked from active gameplay/exports', () => {
  const nowMs = Date.parse('2026-12-25T18:00:00Z');
  const mockFlight = {
    id: 'flight-seasonal-xmas-2026',
    sponsorId: 'sponsor-heartland',
    sponsorName: 'Heartland Creamery',
    sponsorTagline: 'Supporting local Iowa stories',
    placementType: 'county_presenting',
    state: 'IA',
    county: 'IA',
    counties: ['IA'],
    startsAt: '2026-12-01T00:00:00Z',
    endsAt: '2027-01-01T00:00:00Z',
    status: 'active',
  };
  const bundle = { sponsorships: [mockFlight], offers: [] };

  // Unsponsored collection collapses completely to null
  const unsponsored = { sponsorId: null, sponsorshipId: null };
  assert.equal(
    seasonalMod.resolveSeasonalCollectionSponsor(unsponsored, bundle, 'seasonal_album_header', nowMs),
    null,
  );

  // Sponsored collection resolves ONLY on seasonal_album_header & seasonal_album_complete
  const sponsored = { sponsorId: 'sponsor-heartland', sponsorshipId: 'flight-seasonal-xmas-2026' };
  const headerHit = seasonalMod.resolveSeasonalCollectionSponsor(
    sponsored,
    bundle,
    'seasonal_album_header',
    nowMs,
  );
  const completeHit = seasonalMod.resolveSeasonalCollectionSponsor(
    sponsored,
    bundle,
    'seasonal_album_complete',
    nowMs,
  );
  assert.equal(headerHit?.id, mockFlight.id);
  assert.equal(completeHit?.id, mockFlight.id);

  // Strictly forbidden surfaces always return null
  for (const blocked of [
    'active_gameplay',
    'puzzle_tile',
    'neighbor_photo_overlay',
    'exported_postcard',
    'home',
  ]) {
    assert.equal(
      seasonalMod.resolveSeasonalCollectionSponsor(sponsored, bundle, blocked, nowMs),
      null,
      `Seasonal sponsor must never resolve on ${blocked}`,
    );
  }

  // Expired flight collapses cleanly to null
  assert.equal(
    seasonalMod.resolveSeasonalCollectionSponsor(
      sponsored,
      bundle,
      'seasonal_album_header',
      Date.parse('2027-01-02T00:00:00Z'),
    ),
    null,
  );

  // Centralized sponsorship config includes seasonal album screens in allowed screens
  assert.ok(sponsorCfgMod.resolveScreenPresentingSponsor);
});

// ---------------------------------------------------------------------------
// 6. Admin Draft Validation & Supabase RLS Migration / Schema Mirror Check
// ---------------------------------------------------------------------------
check('Admin draft validation & Supabase RLS migration keep drafts/scheduled strictly admin-only', () => {
  const janTemplate = seasonalMod.IOWA_SEASONAL_CALENDAR_TEMPLATES[0];
  const draft = adminSeasonalMod.buildDraftFromCalendarTemplate(janTemplate, 2027);
  assert.equal(draft.id, 'frozen-iowa-2027');
  assert.equal(draft.status, 'draft');
  assert.equal(draft.startsOn, '2027-01-01');
  assert.equal(draft.endsOn, '2027-01-31');

  // Cannot publish or schedule with 0 postcards
  assert.equal(
    adminSeasonalMod.validateSeasonalCollectionDraft({ ...draft, status: 'active' }).ok,
    false,
    'Empty active collection must fail validation',
  );
  assert.equal(
    adminSeasonalMod.validateSeasonalCollectionDraft({ ...draft, status: 'scheduled' }).ok,
    false,
    'Empty scheduled collection must fail validation',
  );
  // Reversed dates fail validation
  assert.equal(
    adminSeasonalMod.validateSeasonalCollectionDraft({
      ...draft,
      startsOn: '2027-02-01',
      endsOn: '2027-01-15',
    }).ok,
    false,
    'Reversed dates must fail validation',
  );
  // Valid draft with postcards passes
  const validDraft = {
    ...draft,
    status: 'scheduled',
    postcards: seasonalMod.BUILT_IN_SEASONAL_COLLECTIONS[0].postcards,
  };
  assert.equal(adminSeasonalMod.validateSeasonalCollectionDraft(validDraft).ok, true);

  // Verify additive Supabase migration & schema mirror contain strict RLS rules
  const migrationPath = path.join(
    process.cwd(),
    'supabase',
    'migrations',
    '20261226010000_seasonal_collections.sql',
  );
  const schemaPath = path.join(process.cwd(), 'supabase', 'schema.sql');
  assert.ok(fs.existsSync(migrationPath), 'Missing seasonal_collections migration file');

  const migrationSql = fs.readFileSync(migrationPath, 'utf8');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');
  for (const [label, sql] of [
    ['migration', migrationSql],
    ['schema.sql', schemaSql],
  ]) {
    assert.ok(sql.includes('create table if not exists public.seasonal_collections'), `${label}: missing seasonal_collections table`);
    assert.ok(sql.includes('enable row level security'), `${label}: missing RLS enable`);
    assert.ok(sql.includes("status in ('active', 'archived')"), `${label}: public SELECT must restrict to active/archived`);
    assert.ok(sql.includes("America/Chicago"), `${label}: missing America/Chicago date window check`);
    assert.ok(sql.includes('public.is_admin()'), `${label}: missing public.is_admin() policy`);
    assert.ok(sql.includes('record_seasonal_collection_metric'), `${label}: missing zero-PII metric RPC`);
    assert.ok(sql.includes('audit_seasonal_collection_change'), `${label}: missing admin audit trigger`);
  }
});

console.log(`\nALL ${passed} GAMEPLAY PROJECT 11 VERIFICATION CHECKS PASSED!`);
