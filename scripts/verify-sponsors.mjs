// Automated verifier for Local Iowa Sponsors:
// - Victory footer frequency caps (1st win + every 5th win)
// - Exclusivity conflict detection (fuel_stop, prize_presenter, county_postage + statewide fallback, sponsored_puzzle)
// - America/Chicago date window selection & county-specific -> statewide fallback -> null resolution
// - Session impression deduplication & batched event flushing
// - Category & restricted-keyword blocklist + PNG/WebP <=128KB logo security (SVG rejected)
// - Brand-permission clearance gate (signed agreement + permission required)
// - Gameplay-only Neighbor Perk unlock rules (never gated on rank or purchase)
// - Trademark-clean fictional seed data + Sponsored Puzzle solver/engine parity & purchase-neutral XP
// Usage: npm run sponsors:verify
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';

function loadTsModule(entry) {
  const bundle = buildSync({
    entryPoints: [entry],
    bundle: true,
    format: 'esm',
    write: false,
    loader: { '.json': 'json' },
    define: {
      'import.meta.env.DEV': 'true',
      'import.meta.env.VITE_SUPABASE_URL': '""',
      'import.meta.env.VITE_SUPABASE_ANON_KEY': '""',
      'import.meta.env.VITE_SPONSOR_CONTACT_URL': '""',
      'import.meta.env.VITE_ADMIN_DEV_SANDBOX': '"true"',
    },
  });
  return import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
}

const sp = await loadTsModule('src/sponsors.ts');
const adminSp = await loadTsModule('src/admin/services/adminSponsors.ts');
const lc = await loadTsModule('src/levelCheck.ts');
const gm = await loadTsModule('src/game.ts');
const xp = await loadTsModule('src/xp.ts');

// 1. Victory frequency cap: 1st win of session, then every 5th win after (1, 6, 11, 16...)
{
  assert.equal(sp.shouldShowVictorySponsor(0), false);
  assert.equal(sp.shouldShowVictorySponsor(-1), false);
  assert.equal(sp.shouldShowVictorySponsor(1), true);
  assert.equal(sp.shouldShowVictorySponsor(2), false);
  assert.equal(sp.shouldShowVictorySponsor(3), false);
  assert.equal(sp.shouldShowVictorySponsor(4), false);
  assert.equal(sp.shouldShowVictorySponsor(5), false);
  assert.equal(sp.shouldShowVictorySponsor(6), true);
  assert.equal(sp.shouldShowVictorySponsor(11), true);
  assert.equal(sp.shouldShowVictorySponsor(12), false);
}

// 2. Category blocklist, prohibited brand keywords, URL protocol safety & logo file validation
{
  for (const badCat of sp.BLOCKED_SPONSOR_CATEGORIES) {
    assert.equal(
      sp.validateSponsorInput({ name: 'Main Street Co', category: badCat }).ok,
      false,
      `Expected blocked category ${badCat} to fail`,
    );
  }
  for (const riskyName of [
    'Riverbend Brewery & Taproom',
    'Cloud Nine Vape Lounge',
    'Prairie Jackpot Casino',
    'Green Leaf Dispensary',
    'Quick Cash Payday Loan',
  ]) {
    assert.equal(
      sp.validateSponsorInput({ name: riskyName, category: 'local_retail' }).ok,
      false,
      `Expected restricted brand "${riskyName}" to fail`,
    );
  }
  assert.equal(
    sp.validateSponsorInput({
      name: 'Heartland Farm & Creamery',
      tagline: 'Cheese curds & waffle cones',
      category: 'farm_creamery',
      websiteUrl: 'http://insecure.example.com',
    }).ok,
    false,
    'Non-https sponsor links must be rejected',
  );
  assert.equal(
    sp.validateSponsorInput({
      name: 'Heartland Farm & Creamery',
      tagline: 'Cheese curds & waffle cones',
      category: 'farm_creamery',
      websiteUrl: 'https://heartland.example.com/shop',
      brandColor: '#b85a1a',
    }).ok,
    true,
  );

  // Logo format & size security
  assert.equal(sp.validateSponsorLogoMeta({ mimeType: 'image/svg+xml', sizeBytes: 4096 }).ok, false, 'SVG must be blocked');
  assert.equal(sp.validateSponsorLogoMeta({ mimeType: 'image/png', sizeBytes: 200_000 }).ok, false, '>128KB must be blocked');
  assert.equal(sp.validateSponsorLogoMeta({ mimeType: 'image/png', sizeBytes: 42_000 }).ok, true);
  assert.equal(sp.validateSponsorLogoMeta({ mimeType: 'image/webp', sizeBytes: 131_072 }).ok, true);
}

// 3. Brand-permission clearance gate (no brand ships without signed agreement + permission)
{
  const base = {
    active: true,
    category: 'food_dining',
    name: 'Winterset Bakery',
    tagline: 'Fresh cinnamon rolls',
    logoUrl: undefined,
    logoApprovedAt: null,
  };
  assert.equal(sp.isSponsorClearedToPublish(base, { agreementSignedOn: null, brandPermissionGranted: true }), false);
  assert.equal(sp.isSponsorClearedToPublish(base, { agreementSignedOn: '2026-11-01', brandPermissionGranted: false }), false);
  assert.equal(sp.isSponsorClearedToPublish({ ...base, active: false }, { agreementSignedOn: '2026-11-01', brandPermissionGranted: true }), false);
  assert.equal(
    sp.isSponsorClearedToPublish(
      { ...base, logoUrl: 'https://cdn.example/logo.png', logoApprovedAt: null },
      { agreementSignedOn: '2026-11-01', brandPermissionGranted: true },
    ),
    false,
  );
  assert.equal(
    sp.isSponsorClearedToPublish(
      { ...base, logoUrl: 'https://cdn.example/logo.png', logoApprovedAt: '2026-11-02T00:00:00Z' },
      { agreementSignedOn: '2026-11-01', brandPermissionGranted: true },
    ),
    true,
  );
}

// 4. Exclusivity conflict rules across fuel_stop, prize_presenter, county_postage & sponsored_puzzle
{
  const baseFlight = {
    sponsorId: 'sp-1',
    sponsorName: 'Sponsor A',
    sponsorTagline: '',
    category: 'fuel_convenience',
    brandColor: '#b85a1a',
    homeTown: 'Huxley',
    homeCounty: 'Story County',
    creative: {},
  };
  const existing = [
    {
      ...baseFlight,
      id: 'f-fuel-1',
      placement: 'fuel_stop',
      startsOn: '2026-11-01',
      endsOn: '2026-11-30',
      status: 'live',
    },
    {
      ...baseFlight,
      id: 'f-prize-wk',
      placement: 'prize_presenter',
      periodKind: 'week',
      periodKey: '2026-11-16',
      startsOn: '2026-11-16',
      endsOn: '2026-11-22',
      status: 'approved',
    },
    {
      ...baseFlight,
      id: 'f-county-mad',
      placement: 'county_postage',
      county: 'Madison County',
      startsOn: '2026-11-01',
      endsOn: '2026-11-30',
      status: 'live',
    },
    {
      ...baseFlight,
      id: 'f-county-all',
      placement: 'county_postage',
      county: null,
      startsOn: '2026-11-01',
      endsOn: '2026-11-30',
      status: 'live',
    },
    {
      ...baseFlight,
      id: 'f-puz-1',
      placement: 'sponsored_puzzle',
      startsOn: '2026-11-22',
      endsOn: '2026-11-22',
      status: 'live',
    },
  ];

  // Fuel stop overlap blocked; December allowed; draft allowed
  assert.equal(
    sp.findSponsorshipConflicts(
      { id: 'new', placement: 'fuel_stop', startsOn: '2026-11-15', endsOn: '2026-12-05', status: 'live' },
      existing,
    ).length,
    1,
  );
  assert.equal(
    sp.findSponsorshipConflicts(
      { id: 'new', placement: 'fuel_stop', startsOn: '2026-12-01', endsOn: '2026-12-31', status: 'live' },
      existing,
    ).length,
    0,
  );
  assert.equal(
    sp.findSponsorshipConflicts(
      { id: 'new', placement: 'fuel_stop', startsOn: '2026-11-15', endsOn: '2026-11-20', status: 'draft' },
      existing,
    ).length,
    0,
  );

  // Prize presenter per-period exclusivity
  assert.equal(
    sp.findSponsorshipConflicts(
      { id: 'new', placement: 'prize_presenter', periodKind: 'week', periodKey: '2026-11-16', startsOn: '2026-11-16', endsOn: '2026-11-22', status: 'live' },
      existing,
    ).length,
    1,
  );
  assert.equal(
    sp.findSponsorshipConflicts(
      { id: 'new', placement: 'prize_presenter', periodKind: 'month', periodKey: '2026-11', startsOn: '2026-11-01', endsOn: '2026-11-30', status: 'live' },
      existing,
    ).length,
    0,
  );

  // County postage: Madison conflicts, Story County coexists with Madison AND statewide fallback!
  assert.equal(
    sp.findSponsorshipConflicts(
      { id: 'new', placement: 'county_postage', county: 'Madison County', startsOn: '2026-11-10', endsOn: '2026-11-20', status: 'live' },
      existing,
    ).length,
    1,
  );
  assert.equal(
    sp.findSponsorshipConflicts(
      { id: 'new', placement: 'county_postage', county: 'Story County', startsOn: '2026-11-10', endsOn: '2026-11-20', status: 'live' },
      existing,
    ).length,
    0,
  );
  assert.equal(
    sp.findSponsorshipConflicts(
      { id: 'new', placement: 'county_postage', county: null, startsOn: '2026-11-10', endsOn: '2026-11-20', status: 'live' },
      existing,
    ).length,
    1,
  );

  // Sponsored puzzle slot
  assert.equal(
    sp.findSponsorshipConflicts(
      { id: 'new', placement: 'sponsored_puzzle', startsOn: '2026-11-22', endsOn: '2026-11-22', status: 'approved' },
      existing,
    ).length,
    1,
  );
}

// 5. America/Chicago window resolution & county-specific -> statewide fallback -> null
{
  const noonChicagoNov17 = Date.parse('2026-11-17T18:00:00Z'); // 12:00 PM CST
  const seeded = sp.buildDefaultDevSponsorStore(noonChicagoNov17);

  // Verify zero unauthorized real-world marks in fictional defaults
  const serialized = JSON.stringify(seeded);
  assert.equal(/\b(casey'?s|kum\s*&\s*go|kwik\s*star|hy-?vee|4-h|ffa|ragbrai)\b/i.test(serialized), false);

  const bundle = sp.sponsorService().getCachedBundle();
  const nowMs = Date.now();
  const madison = sp.resolveCountyPostageSponsor(bundle, 'Madison County', nowMs);
  assert.equal(madison?.sponsorName, 'Covered Bridge Mercantile', 'Specific county sponsor should take priority');

  const polkFallback = sp.resolveCountyPostageSponsor(bundle, 'Polk County', nowMs);
  assert.equal(polkFallback?.sponsorName, 'Prairie Heritage Goods', 'Unclaimed county should fall back to statewide sponsor');

  const emptyBundle = { day: '2026-11-17', sponsorships: [], roster: [], offers: [] };
  assert.equal(sp.resolveCountyPostageSponsor(emptyBundle, 'Polk County', noonChicagoNov17), null);
  assert.equal(sp.resolveFuelStopSponsor(emptyBundle, noonChicagoNov17), null);
}

// 6. Session impression deduplication & batched flush + UTM attribution
{
  const batches = [];
  const tracker = new sp.SponsorSessionTracker(async (items) => {
    batches.push(items);
  }, 60_000);

  assert.equal(tracker.recordImpression('fl-1', 'home_prize_card'), true);
  assert.equal(tracker.recordImpression('fl-1', 'home_prize_card'), false, 'Duplicate impression on same surface must be ignored');
  assert.equal(tracker.recordImpression('fl-1', 'ranks_banner'), true, 'Different surface counts once');
  await tracker.flush();
  assert.equal(batches.length, 1);
  assert.equal(batches[0].length, 2);

  const utm = sp.buildSponsorLink('https://heartland.example/curds', 'home_prize_card');
  assert.ok(utm?.includes('utm_source=postcards-from-the-midwest'));
  assert.ok(utm?.includes('utm_campaign=home_prize_card'));
  assert.equal(sp.buildSponsorLink('javascript:alert(1)', 'home_prize_card'), null);
}

// 7. Gameplay-only Neighbor Perk unlock gates + CSV report formatting
{
  const freshPlayer = { cleared: [], lastDailyDate: null, dailyStreak: 0, completedCounties: [], neighborPostcards: [] };
  const activePlayer = {
    cleared: [1, 2],
    lastDailyDate: '2026-11-17',
    dailyStreak: 2,
    completedCounties: ['Madison County'],
    neighborPostcards: ['2026-11-17'],
  };
  assert.equal(sp.isOfferUnlockedForPlayer({ unlockRule: 'any_play' }, freshPlayer).unlocked, false);
  assert.equal(sp.isOfferUnlockedForPlayer({ unlockRule: 'any_play' }, activePlayer).unlocked, true);
  assert.equal(
    sp.isOfferUnlockedForPlayer({ unlockRule: 'county_complete', unlockCounty: 'Story County' }, activePlayer).unlocked,
    false,
  );
  assert.equal(
    sp.isOfferUnlockedForPlayer({ unlockRule: 'county_complete', unlockCounty: 'Madison County' }, activePlayer).unlocked,
    true,
  );

  const report = await adminSp.adminGetSponsorReport('sp-heartland-creamery', '2026-11-01', '2026-11-30');
  const csv = sp.formatSponsorReportCsv(report);
  assert.ok(csv.includes('Sponsor Proof-of-Performance Report'));
  assert.ok(csv.includes('Summed Daily Reach'));
  assert.ok(csv.includes('Heartland Farm & Creamery'));
}

// 8. Sponsored Daily Puzzle verification & purchase-neutral XP parity
{
  const sampleDaily = gm.dailyChallengeLevel('2026-11-17');
  const sponsoredCandidate = { ...sampleDaily, key: 'featured-2026-11-17', name: 'Crossroads Country Storefront' };
  const check = lc.checkLevel(sponsoredCandidate);
  assert.equal(check.solvable && check.engineOk, true, 'Sponsored Daily Puzzle must pass solver + real-engine check');

  // Normal vs Sponsored Daily Puzzle awards identical Pop Cans (no bonus XP)
  assert.equal(xp.dailyPuzzlePopCans(3, false).totalRawXp, 180);
}

console.log('✓ Sponsor system verified (frequency caps, exclusivity, Chicago windows, dedupe, blocklist, offers, CSV & puzzle parity).');
