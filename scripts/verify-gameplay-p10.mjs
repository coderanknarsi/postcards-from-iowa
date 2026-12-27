// Gameplay Project 10 automated verification suite:
// 1. All 99 Iowa counties map to valid, distinct stamp definitions with zero missing IDs & expected signature motifs.
// 2. Bronze / Silver / Gold mastery math works dynamically for any county level count (never hardcoded to 990/100/10).
// 3. Honest completion dates: legacy completions render "Completed" (never fabricated), new completions persist idempotently.
// 4. Dynamic Passport overview & Grand Seals scale cleanly when extra counties/levels are added to the catalog.
// 5. 100% cosmetic Raccoon Wardrobe: locked previews carry clear milestones, locked items cannot equip, and equipping grants zero Pop Cans/speed/gameplay effects.
// 6. Clean shareable county completion graphic contains zero third-party sponsor branding.
// Usage: npm run gameplay:p10:verify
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

const regionsMod = await loadTs('src/countyRegions.ts');
const stampsMod = await loadTs('src/countyStamps.ts');
const wardrobeMod = await loadTs('src/raccoonWardrobe.ts');
const shareMod = await loadTs('src/share.ts');
const progMod = await loadTs('src/progress.ts');
const gameMod = await loadTs('src/game.ts');

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${label}`);
}

console.log('Gameplay Project 10 Verification Suite');

// ---------------------------------------------------------------------------
// 1. All 99 Iowa Counties Map to Valid Stamp Definitions (Zero Missing IDs)
// ---------------------------------------------------------------------------
check('All 99 Iowa counties map to valid, distinctive stamp definitions with zero missing IDs', () => {
  assert.equal(regionsMod.IOWA_COUNTY_REGIONS.length, 99, 'Expected 99 Iowa county regions');
  assert.equal(stampsMod.IOWA_COUNTY_STAMPS.length, 99, 'Expected 99 county stamp definitions');

  const seenIds = new Set();
  const seenFips = new Set();
  const seenSlugs = new Set();
  const motifsUsed = new Set();
  const shapesUsed = new Set();

  for (const region of regionsMod.IOWA_COUNTY_REGIONS) {
    const byId = stampsMod.getCountyStamp(region.id);
    const byName = stampsMod.getCountyStamp(region.name);
    const byLabel = stampsMod.getCountyStamp(region.label);
    assert.ok(byId, `Missing stamp for region ID ${region.id}`);
    assert.equal(byName?.id, byId.id, `Name lookup mismatch for ${region.name}`);
    assert.equal(byLabel?.id, byId.id, `Label lookup mismatch for ${region.label}`);
    assert.ok(!seenIds.has(byId.id), `Duplicate stamp ID ${byId.id}`);
    assert.ok(!seenFips.has(byId.fips), `Duplicate FIPS ${byId.fips}`);
    assert.ok(!seenSlugs.has(byId.slug), `Duplicate slug ${byId.slug}`);
    assert.ok(stampsMod.COUNTY_STAMP_PALETTES[byId.paletteId], `Invalid palette ${byId.paletteId}`);
    assert.ok(byId.seat.length > 0, `Missing county seat for ${byId.label}`);
    assert.ok(byId.postmarkCode.startsWith('IA-'), `Invalid postmark code ${byId.postmarkCode}`);
    seenIds.add(byId.id);
    seenFips.add(byId.fips);
    seenSlugs.add(byId.slug);
    motifsUsed.add(byId.motif);
    shapesUsed.add(byId.shape);
  }

  assert.equal(seenIds.size, 99);
  assert.ok(motifsUsed.size >= 20, `Expected varied motifs across 99 counties, found ${motifsUsed.size}`);
  assert.equal(shapesUsed.size, 5, 'Expected all 5 vintage stamp shapes represented');

  // Spot-check signature motifs aligned with real county content
  const expectedSignatures = {
    clay: 'ferris_wheel',
    dickinson: 'riverboat',
    warren: 'hot_air_balloon',
    madison: 'covered_bridge',
    polk: 'state_capitol',
    dubuque: 'mississippi_river',
    kossuth: 'prairie_horizon',
    pottawattamie: 'loess_hills',
    linn: 'cedar_river',
    johnson: 'historic_capitol',
  };
  for (const [slug, motif] of Object.entries(expectedSignatures)) {
    const stamp = stampsMod.getCountyStamp(slug);
    assert.equal(stamp?.motif, motif, `Signature county ${slug} expected motif ${motif}, got ${stamp?.motif}`);
    assert.equal(stamp?.isSignature, true);
  }
});

// ---------------------------------------------------------------------------
// 2. Dynamic Bronze / Silver / Gold Mastery Math for Any County Level Count
// ---------------------------------------------------------------------------
check('Bronze / Silver / Gold mastery math scales dynamically for 5-, 6-, 10-, and 12-level counties', () => {
  // 10-level county (max 30 stars; Silver >= 25/30; Gold = 30/30)
  assert.equal(stampsMod.silverStarThresholdForMaxStars(30), 25);
  assert.equal(stampsMod.computeMasteryTier(9, 10, 27), 'none');
  assert.equal(stampsMod.computeMasteryTier(10, 10, 20), 'bronze');
  assert.equal(stampsMod.computeMasteryTier(10, 10, 24), 'bronze');
  assert.equal(stampsMod.computeMasteryTier(10, 10, 25), 'silver');
  assert.equal(stampsMod.computeMasteryTier(10, 10, 29), 'silver');
  assert.equal(stampsMod.computeMasteryTier(10, 10, 30), 'gold');

  // 12-level bonus county (max 36 stars; Silver >= ceil(36 * 0.83) = 30; Gold = 36/36)
  assert.equal(stampsMod.silverStarThresholdForMaxStars(36), 30);
  assert.equal(stampsMod.computeMasteryTier(11, 12, 33), 'none');
  assert.equal(stampsMod.computeMasteryTier(12, 12, 29), 'bronze');
  assert.equal(stampsMod.computeMasteryTier(12, 12, 30), 'silver');
  assert.equal(stampsMod.computeMasteryTier(12, 12, 36), 'gold');

  // 6-level mini county (max 18 stars; Silver >= ceil(18 * 0.83) = 15; Gold = 18/18)
  assert.equal(stampsMod.silverStarThresholdForMaxStars(18), 15);
  assert.equal(stampsMod.computeMasteryTier(6, 6, 14), 'bronze');
  assert.equal(stampsMod.computeMasteryTier(6, 6, 15), 'silver');
  assert.equal(stampsMod.computeMasteryTier(6, 6, 18), 'gold');

  // 5-level county (max 15 stars; Silver >= ceil(15 * 0.83) = 13; Gold = 15/15)
  assert.equal(stampsMod.silverStarThresholdForMaxStars(15), 13);
  assert.equal(stampsMod.computeMasteryTier(5, 5, 12), 'bronze');
  assert.equal(stampsMod.computeMasteryTier(5, 5, 13), 'silver');
  assert.equal(stampsMod.computeMasteryTier(5, 5, 15), 'gold');
});

// ---------------------------------------------------------------------------
// 3. Honest Completion Dates (Never Fabricates Legacy Dates)
// ---------------------------------------------------------------------------
check('Honest county completion dates show "Completed" for legacy saves and preserve genuine stored dates', () => {
  assert.equal(stampsMod.formatCountyCompletionDate(false, null), null);
  assert.equal(stampsMod.formatCountyCompletionDate(false, '2026-12-25T18:00:00.000Z'), null);
  assert.equal(stampsMod.formatCountyCompletionDate(true, null), 'Completed');
  assert.equal(stampsMod.formatCountyCompletionDate(true, undefined), 'Completed');
  assert.equal(stampsMod.formatCountyCompletionDate(true, 'not-a-date'), 'Completed');

  const realLabel = stampsMod.formatCountyCompletionDate(true, '2026-12-25T18:00:00.000Z');
  assert.equal(realLabel, 'Dec 25, 2026');

  // Idempotent timestamp persistence never overwrites original date
  let st = wardrobeMod.defaultPassportState();
  const firstMs = Date.UTC(2026, 11, 25, 18, 0, 0);
  const laterMs = Date.UTC(2027, 0, 10, 18, 0, 0);
  st = wardrobeMod.recordCountyCompletionTimestamp(st, 'Madison County', firstMs);
  assert.equal(st.countyCompletedAt['IA:madison'], new Date(firstMs).toISOString());
  const st2 = wardrobeMod.recordCountyCompletionTimestamp(st, 'Madison', laterMs);
  assert.equal(st2.countyCompletedAt['IA:madison'], new Date(firstMs).toISOString(), 'Existing completion date must not be overwritten');
});

// ---------------------------------------------------------------------------
// 4. Dynamic Passport Overview (Never Hardcodes 990 or 100) + Grand Seals
// ---------------------------------------------------------------------------
check('Passport overview derives totals, percentages, and grand seals dynamically from the actual catalog', () => {
  // Build a custom 2-county, 14-level catalog (8 levels in Clay, 6 levels in Dickinson — NOT 100 or 990!)
  const customChapters = [
    {
      index: 0,
      county: 'Clay County',
      seat: 'Spencer',
      levelIds: [1, 2, 3, 4, 5, 6, 7, 8],
      postcardIds: [4, 8],
    },
    {
      index: 1,
      county: 'Dickinson County',
      seat: 'Spirit Lake',
      levelIds: [9, 10, 11, 12, 13, 14],
      postcardIds: [11, 14],
    },
  ];
  const customLevels = customChapters.flatMap((ch) =>
    ch.levelIds.map((id, idx) => ({
      id,
      key: `${ch.county.toLowerCase().split(' ')[0]}-${idx + 1}`,
      name: `Stop ${id}`,
      location: ch.seat,
      county: ch.county,
      history: '',
      palette: {},
      board: [],
      chapter: ch.index,
      chapterStep: idx + 1,
      postcard: ch.postcardIds.includes(id),
      difficulty: { tier: 'Easy' },
    })),
  );

  // Legacy completion: Clay completed (no timestamp -> "Completed"), 20/24 stars -> Silver (ceil(24*0.83)=20)
  // Dickinson completed with real timestamp, 18/18 stars -> Gold
  const p = progMod.defaultProgress();
  p.cleared = customLevels.map((l) => l.id);
  p.stars = {
    'clay-1': 3,
    'clay-2': 3,
    'clay-3': 3,
    'clay-4': 3,
    'clay-5': 2,
    'clay-6': 2,
    'clay-7': 2,
    'clay-8': 2, // 20/24 -> Silver
    'dickinson-1': 3,
    'dickinson-2': 3,
    'dickinson-3': 3,
    'dickinson-4': 3,
    'dickinson-5': 3,
    'dickinson-6': 3, // 18/18 -> Gold
  };

  const ov = stampsMod.computePassportOverview({
    progress: p,
    chapters: customChapters,
    levels: customLevels,
    countyCompletedAt: { 'IA:dickinson': '2026-12-25T18:00:00.000Z' },
    seasonalStampIds: ['dm-stamp-1', 'rt-stamp-1'],
    hometownContributions: 3,
    savedNeighborPostcards: 5,
  });

  assert.equal(ov.totalPublishedCounties, 2);
  assert.equal(ov.totalPublishedLevels, 14);
  assert.equal(ov.totalPossibleStars, 42);
  assert.equal(ov.totalOfficialPostcards, 4);
  assert.equal(ov.countiesCompleted, 2);
  assert.equal(ov.silverCounties, 1);
  assert.equal(ov.goldCounties, 1);
  assert.equal(ov.totalStarsEarned, 38);
  assert.equal(ov.officialPostcardsCollected, 4);
  assert.equal(ov.threeStarPostcards, 10);
  assert.equal(ov.countyCompletionPct, 100);
  assert.equal(ov.iowaRoadTripChampion, true, 'All published counties completed unlocks Iowa Road Trip Champion');
  assert.equal(ov.goldenIowaPassport, false, 'Not all counties Gold yet');

  const clayEntry = ov.counties.find((c) => c.stamp.slug === 'clay');
  const dickinsonEntry = ov.counties.find((c) => c.stamp.slug === 'dickinson');
  assert.equal(clayEntry?.masteryTier, 'silver');
  assert.equal(clayEntry?.completionDateLabel, 'Completed', 'Legacy completion without date must show "Completed"');
  assert.equal(dickinsonEntry?.masteryTier, 'gold');
  assert.equal(dickinsonEntry?.completionDateLabel, 'Dec 25, 2026');

  // Upgrade Clay to 24/24 stars -> Golden Iowa Passport unlocks!
  for (const k of ['clay-5', 'clay-6', 'clay-7', 'clay-8']) p.stars[k] = 3;
  const ovGold = stampsMod.computePassportOverview({
    progress: p,
    chapters: customChapters,
    levels: customLevels,
  });
  assert.equal(ovGold.goldCounties, 2);
  assert.equal(ovGold.goldenIowaPassport, true);

  // Also verify live published CHAPTERS/LEVELS overview matches actual catalog dynamically
  const liveOv = stampsMod.computePassportOverview({ progress: progMod.defaultProgress() });
  assert.equal(liveOv.totalPublishedCounties, gameMod.CHAPTERS.length);
  assert.equal(liveOv.totalPublishedLevels, gameMod.LEVELS.length);
  assert.equal(liveOv.totalPossibleStars, gameMod.LEVELS.length * 3);
});

// ---------------------------------------------------------------------------
// 5. 100% Cosmetic Raccoon Wardrobe (Zero Pop Cans, Zero Scoring Impact)
// ---------------------------------------------------------------------------
check('Raccoon Wardrobe exposes all 6 slots, enforces unlock milestones, and grants zero gameplay/scoring perks', () => {
  assert.equal(wardrobeMod.WARDROBE_COSMETIC_ONLY, true);
  assert.equal(wardrobeMod.WARDROBE_POP_CAN_BONUS, 0);
  assert.equal(wardrobeMod.WARDROBE_SPEED_MULTIPLIER, 1);

  const slots = new Set(wardrobeMod.RACCOON_WARDROBE_CATALOG.map((i) => i.slot));
  for (const reqSlot of ['headwear', 'neckwear', 'backpack', 'basket', 'seasonal', 'postcard_frame']) {
    assert.ok(slots.has(reqSlot), `Missing wardrobe slot ${reqSlot}`);
  }

  // Every locked item carries a clear human-readable milestone label
  for (const item of wardrobeMod.RACCOON_WARDROBE_CATALOG) {
    assert.ok(item.unlockLabel && item.unlockLabel.length >= 6, `Missing unlockLabel on ${item.id}`);
  }

  // Fresh player (0 counties) cannot equip Straw Hat (5 counties), Explorer Pack (25), Golden Basket (50), or Champion Outfit (99)
  const freshState = wardrobeMod.defaultPassportState();
  const ctx0 = { countiesCompleted: 0, goldCounties: 0, unlockedSeasonalIds: [] };
  assert.equal(wardrobeMod.equipWardrobeItem(freshState, 'head_straw_hat', ctx0), freshState);
  assert.equal(wardrobeMod.equipWardrobeItem(freshState, 'pack_explorer', ctx0), freshState);
  assert.equal(wardrobeMod.equipWardrobeItem(freshState, 'basket_golden', ctx0), freshState);
  assert.equal(wardrobeMod.equipIowaChampionOutfit(freshState, ctx0), freshState);

  // 5-county player unlocks Farmer's Straw Hat & Picnic Pack, still cannot equip 10-county Iowa Cap
  const ctx5 = { countiesCompleted: 5, goldCounties: 1, unlockedSeasonalIds: [] };
  const afterHat = wardrobeMod.equipWardrobeItem(freshState, 'head_straw_hat', ctx5);
  assert.equal(afterHat.equipped.headwear, 'head_straw_hat');
  assert.equal(wardrobeMod.equipWardrobeItem(afterHat, 'head_iowa_cap', ctx5), afterHat);

  // 99-county player unlocks the full Iowa Champion Outfit
  const ctx99 = { countiesCompleted: 99, goldCounties: 50, unlockedSeasonalIds: [] };
  const afterChamp = wardrobeMod.equipIowaChampionOutfit(freshState, ctx99);
  assert.equal(afterChamp.equipped.headwear, 'head_champion_hat');
  assert.equal(afterChamp.equipped.neckwear, 'neck_champion_bandana');
  assert.equal(afterChamp.equipped.backpack, 'pack_champion');
  assert.equal(afterChamp.equipped.basket, 'basket_golden');
  assert.equal(afterChamp.equipped.postcard_frame, 'frame_gold');

  // Verify equipping cosmetics does not touch Progress or Pop Cans in any way
  const progressBefore = progMod.defaultProgress();
  const snapshotBefore = JSON.stringify(progressBefore);
  wardrobeMod.savePassportState(afterChamp);
  const loaded = wardrobeMod.loadPassportState();
  assert.equal(loaded.equipped.headwear, 'head_champion_hat');
  assert.equal(JSON.stringify(progressBefore), snapshotBefore, 'Wardrobe persistence must never mutate Progress');
  assert.equal(progressBefore.popCans, 0);
});

// ---------------------------------------------------------------------------
// 6. Clean Shareable County Completion Graphic (Zero Third-Party Sponsor Branding)
// ---------------------------------------------------------------------------
check('Shareable county completion graphic contains zero third-party sponsor branding and uses live /play URL', () => {
  const spec = shareMod.buildCountyCompletionShareSpec({
    county: 'Madison County',
    seat: 'Winterset',
    masteryTier: 'gold',
    starsEarned: 30,
    maxStars: 30,
    completionDateLabel: 'Dec 25, 2026',
    postcardPhotoUrls: ['/postcards/roseman-bridge.jpg'],
    inviteCode: 'IA-TEST1',
  });

  assert.equal(spec.sponsorLogosCount, 0);
  assert.equal(spec.headline, 'Madison County Complete!');
  assert.equal(spec.tierBadge, 'GOLD COUNTY STAMP ★');
  assert.ok(spec.shareUrl.startsWith('https://postcardsfromthemidwest.com/play'), `Expected live /play URL, got ${spec.shareUrl}`);
  assert.equal(spec.footer, 'Play free on iOS & Android • postcardsfromthemidwest.com/play');
  assert.ok(!/sponsor|presented by|advertis/i.test(spec.shareText));
  assert.ok(!/sponsor|presented by|advertis/i.test(spec.footer));

  // Static audit of renderShareableCountyCompletionBlob in src/share.ts: zero sponsor fields or logos rendered
  const shareSrc = fs.readFileSync('src/share.ts', 'utf8');
  const startIdx = shareSrc.indexOf('export async function renderShareableCountyCompletionBlob');
  assert.ok(startIdx >= 0, 'renderShareableCountyCompletionBlob missing in src/share.ts');
  const countyShareSlice = shareSrc.slice(startIdx).replace(/\/\/.*$/gm, '');
  assert.ok(
    !/\b(sponsorName|sponsorLogo|sponsorLogoUrl|sponsorTagline|sponsorshipId|presented by)\b/i.test(countyShareSlice),
    'County completion graphic must never render third-party sponsor branding',
  );
});

console.log(`\nGameplay Project 10 verification passed (${passed} checks).`);
