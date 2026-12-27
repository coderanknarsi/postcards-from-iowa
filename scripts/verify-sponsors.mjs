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
import fs from 'node:fs';
import path from 'node:path';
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
      startsOn: '2026-11-25',
      endsOn: '2026-11-25',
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

  // Sponsored puzzle slot (consolidated with weekly_community)
  assert.equal(
    sp.findSponsorshipConflicts(
      { id: 'new', placement: 'sponsored_puzzle', startsOn: '2026-11-25', endsOn: '2026-11-25', status: 'approved' },
      existing,
    ).length,
    1,
  );
  // Consolidating Weekly Prize + Sponsored Weekly Puzzle blocks double-booking the same week across legacy types
  assert.equal(
    sp.findSponsorshipConflicts(
      { id: 'new-cross', placement: 'sponsored_puzzle', startsOn: '2026-11-22', endsOn: '2026-11-22', status: 'approved' },
      existing,
    ).length,
    1,
    'Legacy sponsored_puzzle must collide with weekly prize_presenter in the same week',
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

// 9. PR 2 — Centralized inventory limits, half-open intervals, multi-week & multi-county conflict protection
{
  const makeBooking = (overrides) => ({
    id: overrides.id ?? 'bk-new',
    sponsorId: overrides.sponsorId ?? 'sp-a',
    sponsorName: overrides.sponsorName ?? 'Sponsor A',
    category: overrides.category ?? 'banking_credit',
    industryCategory: overrides.industryCategory ?? overrides.category ?? 'banking_credit',
    placement: overrides.placement ?? 'weekly_community',
    state: overrides.state ?? 'IA',
    county: overrides.county ?? null,
    counties: overrides.counties ?? [],
    startsOn: overrides.startsOn ?? '2026-06-01',
    endsOn: overrides.endsOn ?? '2026-06-07',
    startsAt: overrides.startsAt ?? null,
    endsAt: overrides.endsAt ?? null,
    status: overrides.status ?? 'active',
    exclusivityScope: overrides.exclusivityScope ?? 'placement_default',
    pauseReleasesInventory: overrides.pauseReleasesInventory ?? false,
  });

  // 9a. Overlapping Annual, Monthly, Weekly (1/4/13-week), and Same-County bookings are rejected
  const yr2026 = sp.chicagoYearBounds(2026);
  const existingAnnual = [
    makeBooking({ id: 'ann-1', placement: 'statewide_presenting_annual', ...yr2026, status: 'active' }),
  ];
  assert.equal(
    sp.checkSponsorshipConflicts(
      makeBooking({ id: 'ann-2', placement: 'statewide_presenting_annual', ...sp.chicagoMonthBounds('2026-07') }),
      existingAnnual,
    ).length,
    1,
    'Overlapping annual statewide presenting booking must be rejected',
  );
  // Adjacent 2027 annual booking succeeds (half-open [2026, 2027) vs [2027, 2028))
  assert.equal(
    sp.checkSponsorshipConflicts(
      makeBooking({ id: 'ann-2027', placement: 'statewide_presenting_annual', ...sp.chicagoYearBounds(2027) }),
      existingAnnual,
    ).length,
    0,
    'Adjacent 2027 annual booking must succeed',
  );

  // Monthly Championship overlap vs adjacent
  const jun2026 = sp.chicagoMonthBounds('2026-06');
  const jul2026 = sp.chicagoMonthBounds('2026-07');
  const existingMonth = [
    makeBooking({ id: 'mo-jun', placement: 'monthly_championship', ...jun2026, status: 'reserved' }),
  ];
  assert.equal(
    sp.checkSponsorshipConflicts(
      makeBooking({ id: 'mo-jun-dup', placement: 'monthly_championship', ...jun2026, status: 'active' }),
      existingMonth,
    ).length,
    1,
    'Overlapping monthly championship (against reserved slot) must be rejected',
  );
  assert.equal(
    sp.checkSponsorshipConflicts(
      makeBooking({ id: 'mo-jul', placement: 'monthly_championship', ...jul2026, status: 'active' }),
      existingMonth,
    ).length,
    0,
    'Adjacent July monthly championship must succeed',
  );

  // Weekly Community: 1-week, 4-week, and 13-week bookings
  const wk1 = sp.chicagoWeekBounds('2026-06-01', 1);
  const wk4 = sp.chicagoWeekBounds('2026-06-08', 4); // June 8 -> July 5
  const wk13 = sp.chicagoWeekBounds('2026-07-06', 13); // July 6 -> Oct 4
  const existingWeeks = [
    makeBooking({ id: 'wk-1', placement: 'weekly_community', ...wk1, status: 'active' }),
    makeBooking({ id: 'wk-4', placement: 'weekly_community', ...wk4, status: 'reserved' }),
    makeBooking({ id: 'wk-13', placement: 'weekly_community', ...wk13, status: 'paused', pauseReleasesInventory: false }),
  ];
  // Overlaps week 2 inside the 4-week booking
  assert.equal(
    sp.checkSponsorshipConflicts(
      makeBooking({ id: 'wk-bad-1', placement: 'weekly_community', ...sp.chicagoWeekBounds('2026-06-15', 1) }),
      existingWeeks,
    ).length,
    1,
    '1-week booking overlapping a reserved 4-week Weekly Community booking must be rejected',
  );
  // Overlaps inside paused (inventory-holding) 13-week booking
  assert.equal(
    sp.checkSponsorshipConflicts(
      makeBooking({ id: 'wk-bad-2', placement: 'weekly_community', ...sp.chicagoWeekBounds('2026-08-03', 4) }),
      existingWeeks,
    ).length,
    1,
    '4-week booking overlapping a paused (non-released) 13-week booking must be rejected',
  );
  // Adjacent 13-week booking starting Oct 5 succeeds
  assert.equal(
    sp.checkSponsorshipConflicts(
      makeBooking({ id: 'wk-ok-next', placement: 'weekly_community', ...sp.chicagoWeekBounds('2026-10-05', 13) }),
      existingWeeks,
    ).length,
    0,
    'Adjacent 13-week booking starting at exact half-open end boundary must succeed',
  );
  // Self-edit on wk-4 succeeds
  assert.equal(
    sp.checkSponsorshipConflicts(
      makeBooking({ id: 'wk-4', placement: 'weekly_community', ...wk4, status: 'active' }),
      existingWeeks,
    ).length,
    0,
    'Editing an existing booking (same id) must exclude itself from conflicts',
  );

  // County Presenting: single-county, multi-county, different county, and different state
  const q3 = sp.chicagoDateRangeToHalfOpen('2026-07-01', '2026-09-30');
  const q4 = sp.chicagoDateRangeToHalfOpen('2026-10-01', '2026-12-31');
  const existingCounty = [
    makeBooking({
      id: 'cty-multi',
      placement: 'county_presenting',
      counties: ['Clay County', 'Dickinson County'],
      ...q3,
      status: 'active',
    }),
  ];
  assert.equal(
    sp.checkSponsorshipConflicts(
      makeBooking({ id: 'cty-collide', placement: 'county_presenting', counties: ['Dickinson County', 'Emmet County'], ...q3 }),
      existingCounty,
    ).length,
    1,
    'Overlapping county in a multi-county agreement must be rejected',
  );
  assert.equal(
    sp.checkSponsorshipConflicts(
      makeBooking({ id: 'cty-other', placement: 'county_presenting', counties: ['Polk County'], ...q3 }),
      existingCounty,
    ).length,
    0,
    'Different county during same dates must succeed',
  );
  assert.equal(
    sp.checkSponsorshipConflicts(
      makeBooking({ id: 'cty-mn', placement: 'county_presenting', state: 'MN', counties: ['Clay County'], ...q3 }),
      existingCounty,
    ).length,
    0,
    'Same county name in a different state (MN vs IA) must succeed',
  );
  assert.equal(
    sp.checkSponsorshipConflicts(
      makeBooking({ id: 'cty-q4', placement: 'county_presenting', counties: ['Clay County'], ...q4 }),
      existingCounty,
    ).length,
    0,
    'Adjacent Q4 booking in same county must succeed',
  );

  // 9b. Non-consuming statuses (draft, pending, completed, expired, cancelled, paused+released) do not conflict
  const nonConsumingExisting = [
    makeBooking({ id: 'nc-1', status: 'draft', ...wk1 }),
    makeBooking({ id: 'nc-2', status: 'pending', ...wk1 }),
    makeBooking({ id: 'nc-3', status: 'completed', ...wk1 }),
    makeBooking({ id: 'nc-4', status: 'expired', ...wk1 }),
    makeBooking({ id: 'nc-5', status: 'cancelled', ...wk1 }),
    makeBooking({ id: 'nc-6', status: 'paused', pauseReleasesInventory: true, ...wk1 }),
  ];
  assert.equal(
    sp.checkSponsorshipConflicts(
      makeBooking({ id: 'wk-into-freed', placement: 'weekly_community', ...wk1, status: 'active' }),
      nonConsumingExisting,
    ).length,
    0,
    'Draft, pending, completed, expired, cancelled, and released paused rows must not consume inventory',
  );

  // 9c. Default placement exclusivity vs. explicit industry exclusivity
  const statewideBankDefault = makeBooking({
    id: 'bank-state',
    sponsorName: 'Heartland State Bank',
    category: 'banking_credit',
    placement: 'statewide_presenting_annual',
    exclusivityScope: 'placement_default',
    ...yr2026,
  });
  const countyBankDefault = makeBooking({
    id: 'bank-clay',
    sponsorName: 'Spencer Community Bank',
    category: 'banking_credit',
    placement: 'county_presenting',
    counties: ['Clay County'],
    exclusivityScope: 'placement_default',
    ...q3,
  });
  assert.equal(
    sp.checkSponsorshipConflicts(countyBankDefault, [statewideBankDefault]).length,
    0,
    'Default statewide bank sponsor must NOT block a same-industry county bank sponsor',
  );

  // Explicit statewide_industry exclusivity DOES block same-industry county sponsor (bidirectionally)
  const statewideBankExclusive = { ...statewideBankDefault, exclusivityScope: 'statewide_industry' };
  const indConflicts = sp.checkSponsorshipConflicts(countyBankDefault, [statewideBankExclusive]);
  assert.equal(indConflicts.length, 1, 'Explicit statewide_industry exclusivity must block same-industry county sponsor');
  assert.equal(indConflicts[0].code, 'INDUSTRY_EXCLUSIVITY');

  // Explicit county_industry exclusivity blocks same-industry in same county, but allows different county
  const countyBankExclusive = { ...countyBankDefault, exclusivityScope: 'county_industry' };
  const clayPerkBank = makeBooking({
    id: 'perk-clay-bank',
    sponsorName: 'Clay Credit Union',
    category: 'banking_credit',
    placement: 'featured_neighbor_perk',
    counties: ['Clay County'],
    ...q3,
  });
  const polkPerkBank = { ...clayPerkBank, id: 'perk-polk-bank', counties: ['Polk County'] };
  assert.equal(
    sp.checkSponsorshipConflicts(clayPerkBank, [countyBankExclusive]).length,
    1,
    'Explicit county_industry exclusivity must block same-industry perk in that county',
  );
  assert.equal(
    sp.checkSponsorshipConflicts(polkPerkBank, [countyBankExclusive]).length,
    0,
    'Explicit county_industry exclusivity must allow same-industry business in another county',
  );

  // 9d. Featured Neighbor Perk cap (default 3 per county, configurable) & Standard Neighbor Perk uncapped
  const featuredPerks = [
    makeBooking({ id: 'fp-1', placement: 'featured_neighbor_perk', category: 'food_dining', counties: ['Clay County'], ...q3 }),
    makeBooking({ id: 'fp-2', placement: 'featured_neighbor_perk', category: 'local_retail', counties: ['Clay County'], ...q3 }),
    makeBooking({ id: 'fp-3', placement: 'featured_neighbor_perk', category: 'automotive', counties: ['Clay County'], ...q3 }),
  ];
  const fp4 = makeBooking({
    id: 'fp-4',
    placement: 'featured_neighbor_perk',
    category: 'tourism_lodging',
    counties: ['Clay County'],
    ...q3,
  });
  const capRes = sp.checkSponsorshipConflicts(fp4, featuredPerks);
  assert.equal(capRes.length, 1, '4th overlapping Featured Neighbor Perk in same county must exceed default cap of 3');
  assert.equal(capRes[0].code, 'FEATURED_PERK_CAP');
  assert.equal(
    sp.checkSponsorshipConflicts(fp4, featuredPerks, { featuredPerkCapPerCounty: 4 }).length,
    0,
    'Raising configurable featured perk cap to 4 must allow 4th booking',
  );
  assert.equal(
    sp.checkSponsorshipConflicts({ ...fp4, ...q4 }, featuredPerks).length,
    0,
    '4th Featured Neighbor Perk in adjacent Q4 window must succeed',
  );
  assert.equal(
    sp.checkSponsorshipConflicts({ ...fp4, counties: ['Story County'] }, featuredPerks).length,
    0,
    'Featured Neighbor Perk in a different county must succeed',
  );
  // Standard Neighbor Perks are uncapped
  const stdPerks = [1, 2, 3, 4, 5].map((n) =>
    makeBooking({ id: `sp-${n}`, placement: 'standard_neighbor_perk', category: 'local_retail', counties: ['Clay County'], ...q3 }),
  );
  assert.equal(
    sp.checkSponsorshipConflicts(
      makeBooking({ id: 'sp-6', placement: 'standard_neighbor_perk', category: 'local_retail', counties: ['Clay County'], ...q3 }),
      stdPerks,
    ).length,
    0,
    'Standard Neighbor Perks must have no statewide or county cap',
  );

  // 9e. America/Chicago DST week boundaries (Spring Forward 167h & Fall Back 169h)
  const springDstWeek = sp.chicagoWeekBounds('2026-03-04', 1); // Mon 2026-03-02 CST -> Mon 2026-03-09 CDT
  assert.equal(springDstWeek.startsOn, '2026-03-02');
  assert.equal(springDstWeek.endsOn, '2026-03-08');
  assert.equal(springDstWeek.startsAt, '2026-03-02T06:00:00.000Z');
  assert.equal(springDstWeek.endsAt, '2026-03-09T05:00:00.000Z');
  assert.equal(
    (Date.parse(springDstWeek.endsAt) - Date.parse(springDstWeek.startsAt)) / 3_600_000,
    167,
    'Spring Forward week in America/Chicago must be exactly 167 hours',
  );
  const afterSpringWeek = sp.chicagoWeekBounds('2026-03-09', 1);
  assert.equal(afterSpringWeek.startsAt, springDstWeek.endsAt, 'Adjacent DST weeks must meet at exact instant');
  assert.equal(
    sp.checkSponsorshipConflicts(
      makeBooking({ id: 'dst-next', placement: 'weekly_community', ...afterSpringWeek }),
      [makeBooking({ id: 'dst-spring', placement: 'weekly_community', ...springDstWeek })],
    ).length,
    0,
    'Adjacent Spring Forward DST weeks must not overlap',
  );

  const fallDstWeek = sp.chicagoWeekBounds('2026-10-30', 1); // Mon 2026-10-26 CDT -> Mon 2026-11-02 CST
  assert.equal(fallDstWeek.startsOn, '2026-10-26');
  assert.equal(fallDstWeek.endsOn, '2026-11-01');
  assert.equal(fallDstWeek.startsAt, '2026-10-26T05:00:00.000Z');
  assert.equal(fallDstWeek.endsAt, '2026-11-02T06:00:00.000Z');
  assert.equal(
    (Date.parse(fallDstWeek.endsAt) - Date.parse(fallDstWeek.startsAt)) / 3_600_000,
    169,
    'Fall Back week in America/Chicago must be exactly 169 hours',
  );

  // 9f. Centralized Placement Resolver & Ad-Density Rules
  const liveNowMs = Date.parse('2026-07-15T18:00:00Z'); // Mid-July CT
  const mixedBundle = {
    sponsorships: [
      makeBooking({ id: 'live-annual', sponsorName: 'State Bank', placement: 'statewide_presenting_annual', ...yr2026, status: 'active' }),
      makeBooking({ id: 'live-clay', sponsorName: 'Clay Hardware', placement: 'county_presenting', counties: ['Clay County'], ...q3, status: 'active' }),
      makeBooking({ id: 'reserved-wk', sponsorName: 'Reserved Co', placement: 'weekly_community', ...sp.chicagoWeekBounds('2026-07-13', 1), status: 'reserved' }),
      makeBooking({ id: 'paused-mo', sponsorName: 'Paused Co', placement: 'monthly_championship', ...jul2026, status: 'paused' }),
    ],
  };

  // Reserved & paused hold inventory, but NEVER resolve publicly
  assert.equal(
    sp.resolvePlacementSponsor(mixedBundle, { placement: 'weekly_community', state: 'IA', nowMs: liveNowMs }),
    null,
    'Reserved weekly sponsor must NOT render publicly (clean unsponsored collapse)',
  );
  assert.equal(
    sp.resolvePlacementSponsor(mixedBundle, { placement: 'monthly_championship', state: 'IA', nowMs: liveNowMs }),
    null,
    'Paused monthly sponsor must NOT render publicly',
  );
  // County screen resolves ONLY county sponsor (never statewide + county simultaneously)
  const clayRes = sp.resolveScreenPresentingSponsor(mixedBundle, {
    screen: 'county_complete',
    state: 'IA',
    county: 'Clay County',
    nowMs: liveNowMs,
  });
  assert.equal(clayRes.flight?.id, 'live-clay');
  assert.equal(clayRes.slot, 'county_presenting');

  // Unsponsored county returns null cleanly (zero placeholders)
  const unsponsoredCountyRes = sp.resolveScreenPresentingSponsor(mixedBundle, {
    screen: 'county_complete',
    state: 'IA',
    county: 'Story County',
    nowMs: liveNowMs,
  });
  assert.equal(unsponsoredCountyRes.flight, null, 'Unsponsored county must collapse cleanly to null');

  // Forbidden gameplay/tile/photo/export surfaces ALWAYS blocked
  for (const forbidden of ['active_gameplay', 'puzzle_tile', 'neighbor_photo_overlay', 'exported_postcard']) {
    assert.equal(sp.isSponsorAllowedOnSurface(forbidden), false);
    assert.equal(
      sp.resolvePlacementSponsor(mixedBundle, {
        placement: 'statewide_presenting_annual',
        state: 'IA',
        nowMs: liveNowMs,
        surface: forbidden,
      }),
      null,
      `Forbidden surface "${forbidden}" must never return a sponsor`,
    );
    assert.equal(
      sp.resolveScreenPresentingSponsor(mixedBundle, { screen: forbidden, state: 'IA', nowMs: liveNowMs }).flight,
      null,
    );
  }

  // 9g. SQL migration & schema.sql structural checks
  const root = process.cwd();
  const migSql = fs.readFileSync(
    path.join(root, 'supabase', 'migrations', '20261225000000_sponsorship_inventory_and_conflicts.sql'),
    'utf8',
  );
  const schemaSql = fs.readFileSync(path.join(root, 'supabase', 'schema.sql'), 'utf8');
  for (const [label, sql] of [
    ['migration 20261225000000', migSql],
    ['supabase/schema.sql', schemaSql],
  ]) {
    assert.match(sql, /pg_advisory_xact_lock/, `${label} must serialize state inventory writes with pg_advisory_xact_lock`);
    assert.match(sql, /tstzrange\(.*'\[\)'\)/, `${label} must enforce half-open '[)' timestamptz intervals`);
    assert.match(sql, /create table if not exists public\.sponsorship_contracts/, `${label} must isolate confidential contract fields`);
    assert.match(sql, /admins manage sponsorship_contracts/, `${label} must lock sponsorship_contracts to admin RLS`);
    assert.match(sql, /check_sponsorship_inventory_readiness/, `${label} must expose non-destructive readiness RPC`);
  }
  // Verify get_live_sponsorships never selects confidential contract columns
  const liveRpcMatch = migSql.match(/create or replace function public\.get_live_sponsorships\(\)[\s\S]*?\$\$;/);
  assert.ok(liveRpcMatch, 'Migration must update get_live_sponsorships()');
  for (const confidentialCol of ['contract_value_cents', 'payment_status', 'internal_notes', 'sponsorship_contracts']) {
    assert.equal(
      liveRpcMatch[0].includes(confidentialCol),
      false,
      `Public get_live_sponsorships() must NEVER reference confidential field "${confidentialCol}"`,
    );
  }
}

// 10. PR 4 — Impression integrity, strict Claims vs. POS Redemptions, Admin Revenue vs. Clean Sponsor-Safe Export
{
  const nowMs = Date.parse('2026-07-15T18:00:00Z');
  const activeFlight = {
    id: 'fl-active-1',
    status: 'active',
    startsOn: '2026-07-01',
    endsOn: '2026-07-31',
    startsAt: '2026-07-01T05:00:00.000Z',
    endsAt: '2026-08-01T05:00:00.000Z',
  };
  const pausedFlight = { ...activeFlight, id: 'fl-paused-1', status: 'paused' };
  const expiredFlight = {
    id: 'fl-expired-1',
    status: 'expired',
    startsOn: '2026-05-01',
    endsOn: '2026-05-31',
    startsAt: '2026-05-01T05:00:00.000Z',
    endsAt: '2026-06-01T05:00:00.000Z',
  };

  const recordedEvents = [];
  const tracker = new sp.SponsorSessionTracker(async (batch) => {
    recordedEvents.push(...batch);
  }, 5000);

  // 10a. Hidden, off-screen, occluded, below-threshold, short-dwell, preview, forbidden & inactive flights MUST NOT record
  const blockedCases = [
    { label: 'hidden tab', input: { sponsorshipId: 'fl-active-1', surface: 'hometown_hub', flight: activeFlight, documentVisible: false, elementVisible: true, intersectionRatio: 1, dwellMs: 1200, nowMs } },
    { label: 'off-screen element', input: { sponsorshipId: 'fl-active-1', surface: 'hometown_hub', flight: activeFlight, documentVisible: true, elementVisible: false, intersectionRatio: 0, dwellMs: 1200, nowMs } },
    { label: 'occluded behind modal', input: { sponsorshipId: 'fl-active-1', surface: 'home_prize_card', flight: activeFlight, occluded: true, documentVisible: true, elementVisible: true, intersectionRatio: 1, dwellMs: 1500, nowMs } },
    { label: 'below 50% visible', input: { sponsorshipId: 'fl-active-1', surface: 'county_gallery', flight: activeFlight, documentVisible: true, elementVisible: true, intersectionRatio: 0.49, dwellMs: 1500, nowMs } },
    { label: 'dwell under 1000ms', input: { sponsorshipId: 'fl-active-1', surface: 'ranks_banner', flight: activeFlight, documentVisible: true, elementVisible: true, intersectionRatio: 0.85, dwellMs: 999, nowMs } },
    { label: 'preview mode', input: { sponsorshipId: 'fl-active-1', surface: 'ranks_banner', flight: activeFlight, previewMode: true, documentVisible: true, elementVisible: true, intersectionRatio: 1, dwellMs: 1500, nowMs } },
    { label: 'paused flight', input: { sponsorshipId: 'fl-paused-1', surface: 'county_postage', flight: pausedFlight, documentVisible: true, elementVisible: true, intersectionRatio: 1, dwellMs: 1500, nowMs } },
    { label: 'expired flight', input: { sponsorshipId: 'fl-expired-1', surface: 'sponsored_puzzle', flight: expiredFlight, documentVisible: true, elementVisible: true, intersectionRatio: 1, dwellMs: 1500, nowMs } },
    { label: 'forbidden gameplay surface', input: { sponsorshipId: 'fl-active-1', surface: 'active_gameplay', flight: activeFlight, documentVisible: true, elementVisible: true, intersectionRatio: 1, dwellMs: 1500, nowMs } },
  ];
  for (const tc of blockedCases) {
    const res = tracker.recordQualifiedImpression(tc.input);
    assert.equal(res.recorded, false, `Blocked impression case "${tc.label}" must NOT record`);
  }

  // 10b. Qualified impressions record ONCE per (sponsorshipId, surface) across rerenders & navigation
  for (const surf of ['hometown_hub', 'county_gallery', 'county_postage', 'sponsored_puzzle', 'ranks_banner']) {
    const first = tracker.recordQualifiedImpression({
      sponsorshipId: 'fl-active-1',
      surface: surf,
      flight: activeFlight,
      occluded: false,
      documentVisible: true,
      elementVisible: true,
      intersectionRatio: 0.5,
      dwellMs: 1000,
      nowMs,
    });
    assert.equal(first.recorded, true, `First qualified impression on ${surf} must record`);

    // Simulated React rerender / remount / navigation return
    const dup1 = tracker.recordQualifiedImpression({
      sponsorshipId: 'fl-active-1',
      surface: surf,
      flight: activeFlight,
      occluded: false,
      documentVisible: true,
      elementVisible: true,
      intersectionRatio: 1,
      dwellMs: 2500,
      nowMs,
    });
    const dup2 = tracker.recordImpression('fl-active-1', surf);
    assert.equal(dup1.recorded, false, `Rerender duplicate on ${surf} must be suppressed`);
    assert.equal(dup1.reason, 'duplicate_session_impression');
    assert.equal(dup2, false, `Direct duplicate on ${surf} must be suppressed`);
  }
  const flushed = await tracker.flush();
  assert.equal(flushed, 5, 'Exactly 5 unique qualified surface impressions should flush');
  assert.equal(recordedEvents.length, 5);

  // 10c. Claims vs. Confirmed POS Redemptions kept strictly distinct + Claim-to-Redemption Rate
  const offerMetrics = sp.computeOfferRedemptionMetrics([
    { id: 'o1', title: 'Free Coffee', totalCodes: 100, claimedCount: 40, redeemedCount: 15 },
    { id: 'o2', title: '10% Off Bakery', totalCodes: 50, claimedCount: 10, redeemedCount: 5 },
  ]);
  assert.equal(offerMetrics.totalCodesIssued, 150);
  assert.equal(offerMetrics.totalOffersClaimed, 50);
  assert.equal(offerMetrics.totalConfirmedPosRedemptions, 20);
  assert.equal(offerMetrics.claimToRedemptionRatePct, 40);
  assert.equal(
    sp.computeOfferRedemptionMetrics([{ id: 'o3', title: 'New Offer', totalCodes: 25, claimedCount: 0, redeemedCount: 0 }])
      .claimToRedemptionRatePct,
    null,
    'Zero claims must return null (N/A) instead of dividing by zero',
  );

  // 10d. Historical expired campaigns & Admin-only Contracted vs. Collected Revenue
  const histFlights = [
    {
      id: 'fl-paid-expired',
      sponsorId: 'sp-heartland-creamery',
      placement: 'county_presenting',
      startsOn: '2026-09-01',
      endsOn: '2026-11-30',
      status: 'expired',
      creative: { headline: 'Autumn County Showcase' },
      contract: { contractValueCents: 40000, paymentStatus: 'paid', internalNotes: 'SECRET-NOTE-ACH-991' },
    },
    {
      id: 'fl-invoiced-active',
      sponsorId: 'sp-heartland-creamery',
      placement: 'weekly_community',
      startsOn: '2026-11-15',
      endsOn: '2026-12-31',
      status: 'active',
      creative: { headline: 'Holiday Weekly Spotlight' },
      contract: { contractValueCents: 25000, paymentStatus: 'invoiced', internalNotes: 'SECRET-NOTE-CALL-FRIDAY' },
    },
    {
      id: 'fl-comped',
      sponsorId: 'sp-heartland-creamery',
      placement: 'featured_neighbor_perk',
      startsOn: '2026-11-01',
      endsOn: '2026-12-31',
      status: 'active',
      creative: {},
      contract: { contractValueCents: 10000, paymentStatus: 'comped', internalNotes: 'SECRET-COMPED' },
    },
    {
      id: 'fl-cancelled',
      sponsorId: 'sp-heartland-creamery',
      placement: 'county_presenting',
      startsOn: '2026-11-01',
      endsOn: '2026-12-31',
      status: 'cancelled',
      creative: {},
      contract: { contractValueCents: 99900, paymentStatus: 'unpaid', internalNotes: 'SECRET-CANCELLED' },
    },
  ];
  const rev = sp.computeAdminRevenueSummary(histFlights, '2026-10-01', '2026-12-31');
  assert.equal(rev.contractedRevenueCents, 65000, 'Contracted revenue must include expired paid + active invoiced (exclude comped/cancelled)');
  assert.equal(rev.collectedRevenueCents, 40000, 'Collected revenue must include paid contracts only');
  assert.equal(rev.outstandingRevenueCents, 25000, 'Outstanding revenue must track invoiced/unpaid balance separately');
  assert.equal(rev.compedCampaignCount, 1);

  // Dev Sandbox report preserves expired historical campaign in campaigns list
  const sandboxReport = await adminSp.adminGetSponsorReport('sp-heartland-creamery', '2026-09-01', '2026-12-31');
  assert.ok(
    sandboxReport.campaigns?.some((c) => c.status === 'expired'),
    'Historical expired campaigns must remain reportable in sponsor reports',
  );
  assert.ok(sandboxReport.adminRevenue, 'Admin report must include admin-only revenue summary');

  // 10e. Clean Sponsor-Facing Export (CSV & Recap) strips ALL internal notes, revenue, player PII & unrelated sponsors
  const sensitiveReport = {
    ...sandboxReport,
    sponsor: {
      ...sandboxReport.sponsor,
      privateInfo: {
        contactEmail: 'PRIVATE-SPONSOR-EMAIL@example.com',
        contactPhone: '555-0199-SECRET',
        internalNotes: 'CONFIDENTIAL-ADMIN-NOTE-DO-NOT-EXPORT',
      },
    },
    adminRevenue: {
      contractedRevenueCents: 65000,
      collectedRevenueCents: 40000,
      outstandingRevenueCents: 25000,
      compedCampaignCount: 1,
      campaignCount: 3,
    },
    winners: [
      {
        periodKind: 'week',
        periodKey: '2026-12-21',
        prizeTitle: 'Cheese Curd Box',
        handle: 'PRIVATE-PLAYER-HANDLE-99',
        homeCounty: 'Polk County',
        countedXp: 4000,
        status: 'shipped',
        email: 'player-pii@example.com',
        address: '123 Secret Farm Rd',
        gps: '41.5868,-93.6250',
      },
    ],
  };

  const safeRecap = sp.buildSponsorSafeRecap(sensitiveReport);
  const safeCsv = sp.formatSponsorReportCsv(sensitiveReport);
  const combinedExportText = `${JSON.stringify(safeRecap)}\n${safeCsv}`;

  // Required sponsor-safe content present
  assert.ok(safeCsv.includes('Heartland Farm & Creamery'));
  assert.ok(safeCsv.includes('Campaign Name'));
  assert.ok(safeCsv.includes('Verified Impressions'));
  assert.ok(safeCsv.includes('Summed Daily Reach'));
  assert.ok(safeCsv.includes('Offers Claimed (In-App)'));
  assert.ok(safeCsv.includes('Confirmed POS Redemptions'));
  assert.ok(safeCsv.includes('Claim-to-Redemption Rate'));
  assert.ok(safeCsv.includes('Plain-English Definition'));

  // Zero fabricated unique monthly reach / unique players columns
  assert.equal(safeCsv.includes('Unique Players'), false, 'Sponsor CSV must NEVER claim "Unique Players" for summed daily reach');
  assert.equal(/unique\s+monthly\s+reach/i.test(safeCsv), false, 'Sponsor CSV must NEVER fabricate unique monthly reach');

  // Zero internal admin notes, payment/revenue figures, private contacts, player PII, or unrelated sponsors
  for (const forbidden of [
    'CONFIDENTIAL-ADMIN-NOTE-DO-NOT-EXPORT',
    'INTERNAL-ONLY',
    'PRIVATE-SPONSOR-EMAIL@example.com',
    '555-0199-SECRET',
    'PRIVATE-PLAYER-HANDLE-99',
    'player-pii@example.com',
    '123 Secret Farm Rd',
    '41.5868,-93.6250',
    'contractedRevenue',
    'collectedRevenue',
    '65000',
    'Crossroads Country Stop',
    'Covered Bridge Mercantile',
  ]) {
    assert.equal(
      combinedExportText.includes(forbidden),
      false,
      `Sponsor-safe recap/CSV MUST NEVER leak "${forbidden}"`,
    );
  }
}

console.log('✓ Sponsor system verified (inventory caps, half-open DST intervals, conflict protection, exclusivity, resolver, ad-density, impression integrity, clean sponsor-safe exports, offers & puzzle parity).');
