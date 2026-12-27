/*
 * Automated verification for PR 3:
 * 1. Programmatic 99-county Iowa adjacency derived from src/iowa-map.json (zero drift, 100% symmetry,
 *    zero self-borders, corner-only touches excluded, Clay/Dickinson/Madison/Polk spot-checks).
 * 2. Permanent Hometown Hub regional fallback (no misattribution, no stat inflation, no bordering-county
 *    sponsor bleed, independent postcard vs. perk fallback, 30-day What's New window & lastSeen).
 * 3. Regional Neighbor Perks discovery (deduplication across overlapping service areas, multi-county
 *    service area != auto-featured, fair daily featured rotation, active hiding of expired/paused/
 *    exhausted/unpublished offers, preserved historical claimed codes, and Claimed vs. POS Redeemed).
 *
 * Usage: npm run hometown:verify
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildSync } from 'esbuild';
import { deriveIowaCountyRegions, renderCountyRegionsTs } from './build-county-regions.mjs';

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

const regions = await loadTsModule('src/countyRegions.ts');
const hub = await loadTsModule('src/hometownHubModel.ts');
const prog = await loadTsModule('src/progress.ts');

// ---------- 1. 99-County Polygon Geometry, Symmetry & Spot-Checks ----------
{
  const derived = deriveIowaCountyRegions();
  const expectedFile = renderCountyRegionsTs(derived).replace(/\r\n/g, '\n');
  const actualFile = fs.readFileSync(path.join(process.cwd(), 'src', 'countyRegions.ts'), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(actualFile, expectedFile, 'src/countyRegions.ts must match src/iowa-map.json polygon geometry');

  assert.equal(regions.IOWA_COUNTY_REGIONS.length, 99, 'Must contain exactly 99 Iowa counties');
  assert.equal(
    new Set(regions.IOWA_COUNTY_REGIONS.map((c) => c.id)).size,
    99,
    'All 99 canonical county IDs must be unique',
  );
  assert.equal(
    new Set(regions.IOWA_COUNTY_REGIONS.map((c) => c.fips)).size,
    99,
    'All 99 county FIPS codes must be unique',
  );

  for (const c of regions.IOWA_COUNTY_REGIONS) {
    assert.equal(c.state, 'IA', `${c.label} must carry canonical state 'IA'`);
    assert.equal(c.borderingIds.includes(c.id), false, `${c.label} must have zero self-borders`);
    for (const nbrId of c.borderingIds) {
      const nbr = regions.IOWA_COUNTY_BY_ID[nbrId];
      assert.ok(nbr, `Unknown neighbor ${nbrId} on ${c.label}`);
      assert.equal(
        nbr.borderingIds.includes(c.id),
        true,
        `Adjacency must be 100% symmetrical (${c.label} <-> ${nbr.label})`,
      );
    }
  }

  // Spot-checks: Clay, Dickinson, Madison, Polk
  assert.deepEqual(
    [...regions.getBorderingCountyNames('Clay County')],
    ['Buena Vista County', 'Dickinson County', "O'Brien County", 'Palo Alto County'],
    'Clay County shared-edge borders must be exact',
  );
  assert.deepEqual(
    [...regions.getBorderingCountyNames('Dickinson County')],
    ['Clay County', 'Emmet County', 'Osceola County'],
    'Dickinson County shared-edge borders must be Clay, Emmet, Osceola (excluding diagonal corner-only touches)',
  );
  assert.equal(
    regions.getBorderingCountyNames('Dickinson County').includes("O'Brien County"),
    false,
    "Dickinson and O'Brien meet only at a single diagonal corner point and must be excluded",
  );
  assert.equal(
    regions.getBorderingCountyNames('Dickinson County').includes('Palo Alto County'),
    false,
    'Dickinson and Palo Alto meet only at a single diagonal corner point and must be excluded',
  );
  assert.deepEqual(
    [...regions.getBorderingCountyNames('Madison County')],
    ['Adair County', 'Clarke County', 'Dallas County', 'Union County', 'Warren County'],
    'Madison County shared-edge borders must be exact',
  );
  assert.deepEqual(
    [...regions.getBorderingCountyNames('Polk County')],
    ['Boone County', 'Dallas County', 'Jasper County', 'Marion County', 'Story County', 'Warren County'],
    'Polk County shared-edge borders must be exact',
  );

  // Flexible lookup checks
  assert.equal(regions.findIowaCounty('19041')?.id, 'IA:clay');
  assert.equal(regions.findIowaCounty('IA:clay')?.label, 'Clay County');
  assert.equal(regions.findIowaCounty("O'Brien")?.id, 'IA:obrien');
  assert.equal(regions.findIowaCounty("O'Brien County")?.fips, '19141');
  assert.equal(regions.classifyCountyProximity('Dickinson County', 'Clay County'), 'bordering');
  assert.equal(regions.classifyCountyProximity('Clay County', 'Clay County'), 'home');
  assert.equal(regions.classifyCountyProximity('Polk County', 'Clay County'), null);
}

// ---------- 2. Permanent Hometown Hub Regional Fallback, Progress & Zero Sponsor Bleed ----------
{
  const nowMs = Date.parse('2026-12-25T16:00:00Z');
  const makePhoto = (overrides) => ({
    id: overrides.id,
    title: overrides.title || 'Prairie View',
    town: overrides.town || 'Spencer',
    county: overrides.county,
    story: 'A favorite Iowa stop',
    credit: overrides.credit || 'Sam from Spencer',
    photo: `https://example.test/${overrides.id}.jpg`,
    width: 1080,
    height: 810,
    showOnHome: true,
    showBetweenLevels: true,
    publishedAt: overrides.publishedAt || '2026-12-20T12:00:00.000Z',
    thanksCount: 3,
    authorKey: overrides.authorKey || `auth-${overrides.id}`,
  });

  const samplePhotos = [
    makePhoto({ id: 'p-clay-1', county: 'Clay County', town: 'Spencer', publishedAt: '2026-12-24T12:00:00.000Z' }),
    makePhoto({ id: 'p-dick-1', county: 'Dickinson County', town: 'Okoboji', publishedAt: '2026-12-23T12:00:00.000Z' }),
    makePhoto({ id: 'p-dick-2', county: 'Dickinson County', town: 'Spirit Lake', publishedAt: '2026-12-22T12:00:00.000Z' }),
    makePhoto({ id: 'p-palo-1', county: 'Palo Alto County', town: 'Emmetsburg', publishedAt: '2026-12-21T12:00:00.000Z' }),
    makePhoto({ id: 'p-polk-1', county: 'Polk County', town: 'Des Moines', publishedAt: '2026-12-24T15:00:00.000Z' }),
    makePhoto({ id: 'p-old-clay', county: 'Clay County', town: 'Spencer', publishedAt: '2026-10-01T12:00:00.000Z' }),
  ];

  // Clay has 2 photos (< MIN_LOCAL_POSTCARDS = 3), so fallback pulls bordering Dickinson + Palo Alto (NOT Polk!)
  const clayRes = hub.resolveHometownPostcards(samplePhotos, 'Clay County');
  assert.equal(clayRes.homePhotos.length, 2);
  assert.equal(clayRes.authenticHomePhotoCount, 2, 'Home photo count must never include bordering fallback photos');
  assert.equal(clayRes.homeCountyIsEmpty, false);
  assert.equal(clayRes.usedRegionalFallback, true);
  assert.equal(clayRes.neighboringPhotos.length, 3);
  assert.equal(
    clayRes.neighboringPhotos.some((p) => p.county === 'Polk County'),
    false,
    'Non-bordering county photos must never enter regional fallback',
  );
  // Zero misattribution: every fallback photo preserves its true county
  for (const np of clayRes.neighboringPhotos) {
    assert.notEqual(np.county, 'Clay County', 'Bordering fallback photo must keep its real originating county');
    assert.ok(
      np.county === 'Dickinson County' || np.county === 'Palo Alto County',
      `Unexpected fallback county ${np.county}`,
    );
  }

  // Empty Home County (Buena Vista = 0 photos, borders Clay which has 2)
  const bvRes = hub.resolveHometownPostcards(samplePhotos, 'Buena Vista County');
  assert.equal(bvRes.homeCountyIsEmpty, true);
  assert.equal(bvRes.authenticHomePhotoCount, 0, 'Empty county authentic count must remain 0 even with fallback');
  assert.equal(bvRes.usedRegionalFallback, true);
  assert.equal(bvRes.neighboringPhotos.length, 2);
  assert.equal(bvRes.neighboringPhotos[0].county, 'Clay County');

  // Authentic Hometown Progress never inflates Home County stats with bordering photos
  const baseProgress = prog.defaultProgress(nowMs);
  const bvProgress = hub.computeHometownProgress(baseProgress, samplePhotos, [], 'Buena Vista County');
  assert.equal(bvProgress.approvedNeighborCount, 0, 'Hometown progress must NOT count bordering fallback photos');
  assert.equal(bvProgress.chapter, null);

  // Zero Bordering-County Sponsor Bleed: Dickinson presenting sponsor MUST NOT appear for Clay County!
  const bundleWithBorderingSponsor = {
    day: '2026-12-25',
    sponsorships: [
      {
        id: 'fl-dickinson-only',
        sponsorId: 'sp-lakes',
        sponsorName: 'Okoboji Lakes Bank',
        sponsorTagline: 'Serving Dickinson County',
        category: 'banking_credit',
        brandColor: '#1e40af',
        homeTown: 'Spirit Lake',
        homeCounty: 'Dickinson County',
        placement: 'county_presenting',
        state: 'IA',
        county: 'Dickinson County',
        counties: ['Dickinson County'],
        startsOn: '2026-12-01',
        endsOn: '2027-02-28',
        status: 'active',
        creative: {},
      },
    ],
    roster: [],
    offers: [],
  };
  assert.equal(
    hub.resolveHometownPresentingSponsor(bundleWithBorderingSponsor, 'Clay County', nowMs),
    null,
    'Bordering county presenting sponsor (Dickinson) MUST NEVER bleed into Home County (Clay)',
  );
  assert.equal(
    hub.resolveHometownPresentingSponsor(bundleWithBorderingSponsor, 'Dickinson County', nowMs)?.id,
    'fl-dickinson-only',
    'Dickinson County presenting sponsor resolves cleanly for Dickinson County itself',
  );

  // What's New Near Home: 30-day window & lastSeen check
  const whatsNew = hub.buildWhatsNewNearHome({
    homeCounty: 'Clay County',
    communityPhotos: samplePhotos,
    featured: [],
    bundle: bundleWithBorderingSponsor,
    lastSeenIso: '2026-12-22T20:00:00.000Z',
    nowMs,
  });
  // Includes p-clay-1 (Dec 24), p-dick-1 (Dec 23), p-dick-2 (Dec 22), p-palo-1 (Dec 21); excludes p-polk-1 & p-old-clay (>30d)
  assert.deepEqual(
    whatsNew.map((i) => i.id),
    ['photo:p-clay-1', 'photo:p-dick-1', 'photo:p-dick-2', 'photo:p-palo-1'],
  );
  assert.equal(whatsNew[0].isNewSinceLastSeen, true);
  assert.equal(whatsNew[1].isNewSinceLastSeen, true);
  assert.equal(whatsNew[2].isNewSinceLastSeen, false);
  assert.equal(whatsNew[3].isNewSinceLastSeen, false);
}

// ---------- 3. Regional Neighbor Perks: Deduplication, Featured Separation, Fair Rotation & Claim History ----------
{
  const nowMs = Date.parse('2026-12-25T16:00:00Z');
  const makeOffer = (overrides) => ({
    id: overrides.id,
    sponsorId: overrides.sponsorId || `sp-${overrides.id}`,
    sponsorshipId: overrides.sponsorshipId ?? null,
    sponsorName: overrides.sponsorName || overrides.id,
    sponsorTagline: 'Local Iowa partner',
    brandColor: '#b85a1a',
    category: overrides.category || 'food_dining',
    primaryCounty: overrides.primaryCounty ?? null,
    primaryTown: overrides.primaryTown ?? '',
    state: 'IA',
    serviceAreaMode: overrides.serviceAreaMode || 'single_county',
    serviceCounties: overrides.serviceCounties || [],
    redemptionLocations: overrides.redemptionLocations || 'Main Street counter',
    featuredCounties: overrides.featuredCounties || [],
    title: overrides.title || `Perk ${overrides.id}`,
    summary: 'Show code in store',
    terms: 'Iowa only',
    unlockRule: 'any_play',
    unlockCounty: null,
    startsOn: overrides.startsOn || '2026-12-01',
    endsOn: overrides.endsOn || '2027-01-31',
    publishedAt: overrides.publishedAt || '2026-12-20T12:00:00.000Z',
    status: overrides.status || 'active',
    active: overrides.active ?? true,
    remainingCodes: overrides.remainingCodes ?? 20,
    claimedCode: overrides.claimedCode ?? null,
    claimedAt: overrides.claimedAt ?? null,
    redeemedAt: overrides.redeemedAt ?? null,
  });

  const multiCountyOffer = makeOffer({
    id: 'of-multi-lakes',
    sponsorName: 'Lakes Auto & Tire',
    category: 'automotive',
    primaryCounty: 'Clay County',
    primaryTown: 'Spencer',
    serviceAreaMode: 'multi_county',
    serviceCounties: ['Clay County', 'Dickinson County', 'Palo Alto County'],
    redemptionLocations: 'Spencer Hwy 71 Service Center',
    featuredCounties: ['Clay County'], // Paid featured ONLY in Clay, NOT Dickinson or Palo Alto!
  });

  const clayLocalRegular = makeOffer({
    id: 'of-clay-coffee',
    sponsorName: 'Spencer Roasters',
    category: 'food_dining',
    primaryCounty: 'Clay County',
    primaryTown: 'Spencer',
    serviceAreaMode: 'single_county',
    redemptionLocations: 'Grand Ave, Spencer',
  });

  const dickinsonBorderOffer = makeOffer({
    id: 'of-dickinson-icecream',
    sponsorName: 'Okoboji Scoop Shop',
    category: 'farm_creamery',
    primaryCounty: 'Dickinson County',
    primaryTown: 'Arnolds Park',
    serviceAreaMode: 'single_county',
    featuredCounties: ['Dickinson County'],
    redemptionLocations: 'Lakefront Promenade, Arnolds Park',
  });

  const expiredOffer = makeOffer({
    id: 'of-expired',
    primaryCounty: 'Clay County',
    startsOn: '2026-10-01',
    endsOn: '2026-11-30',
    claimedCode: 'OLD-CLAIM-101',
    claimedAt: '2026-11-15T12:00:00.000Z',
  });
  const pausedOffer = makeOffer({
    id: 'of-paused',
    primaryCounty: 'Clay County',
    status: 'paused',
  });
  const exhaustedOffer = makeOffer({
    id: 'of-exhausted',
    primaryCounty: 'Clay County',
    remainingCodes: 0,
  });
  const draftOffer = makeOffer({
    id: 'of-draft',
    primaryCounty: 'Clay County',
    status: 'draft',
    active: false,
  });

  const testBundle = {
    day: '2026-12-25',
    sponsorships: [],
    roster: [],
    offers: [
      multiCountyOffer,
      multiCountyOffer, // Intentional duplicate row to verify strict deduplication
      clayLocalRegular,
      dickinsonBorderOffer,
      expiredOffer,
      pausedOffer,
      exhaustedOffer,
      draftOffer,
    ],
    claimedOffers: [
      {
        offerId: 'of-expired',
        code: 'OLD-CLAIM-101',
        claimedAt: '2026-11-15T12:00:00.000Z',
        redeemedAt: null,
        sponsorName: 'Past Spencer Bakery',
        title: 'Free Autumn Cider Donut',
        primaryCounty: 'Clay County',
        endsOn: '2026-11-30',
      },
      {
        offerId: 'of-exhausted',
        code: 'POS-CONFIRMED-88',
        claimedAt: '2026-12-10T12:00:00.000Z',
        redeemedAt: '2026-12-12T18:30:00.000Z',
        sponsorName: 'Spencer Hardware',
        title: '$5 Off Local Paint',
        primaryCounty: 'Clay County',
        endsOn: '2027-01-31',
      },
    ],
  };

  // Near Home (Clay): deduplicated, hides expired/paused/exhausted/draft, exact order:
  // Featured Clay (of-multi-lakes) -> Local Clay (of-clay-coffee) -> Bordering Dickinson (of-dickinson-icecream)
  const nearClay = hub.discoverNeighborPerks(testBundle, {
    filter: 'near_home',
    homeCounty: 'Clay County',
    nowMs,
  });
  assert.deepEqual(
    nearClay.map((x) => x.offer.id),
    ['of-multi-lakes', 'of-clay-coffee', 'of-dickinson-icecream'],
    'Near Home must deduplicate multi-county offer, hide inactive/exhausted, and order Featured -> Local -> Bordering',
  );
  assert.equal(nearClay[0].isFeaturedForView, true);
  assert.equal(nearClay[1].isFeaturedForView, false);
  assert.equal(nearClay[2].isFromNeighboringCounty, true);
  assert.equal(nearClay[2].originCountyLabel, 'Dickinson County');

  // CRITICAL: Multi-county service area covering Dickinson MUST NOT grant featured placement in Dickinson!
  const myDickinson = hub.discoverNeighborPerks(testBundle, {
    filter: 'my_county',
    homeCounty: 'Dickinson County',
    nowMs,
  });
  const multiInDickinson = myDickinson.find((x) => x.offer.id === 'of-multi-lakes');
  const dickinsonFeatured = myDickinson.find((x) => x.offer.id === 'of-dickinson-icecream');
  assert.ok(multiInDickinson, 'Multi-county offer serving Dickinson must be discoverable in Dickinson');
  assert.equal(
    multiInDickinson.isFeaturedForView,
    false,
    'Multi-county service area MUST NOT automatically grant featured placement in unpaid counties',
  );
  assert.equal(dickinsonFeatured?.isFeaturedForView, true, 'Paid featured county must stay featured in Dickinson');
  assert.equal(
    myDickinson[0].offer.id,
    'of-dickinson-icecream',
    'Paid Dickinson featured partner must rank ahead of non-featured multi-county service-area offer',
  );

  // Manual county browse works independently without mutating Home County
  const manualPalo = hub.discoverNeighborPerks(testBundle, {
    filter: 'my_county',
    homeCounty: 'Polk County',
    manualCounty: 'Palo Alto County',
    nowMs,
  });
  assert.ok(manualPalo.some((x) => x.offer.id === 'of-multi-lakes'));

  // Category filter chip check
  const autoOnly = hub.discoverNeighborPerks(testBundle, {
    filter: 'near_home',
    homeCounty: 'Clay County',
    category: 'automotive',
    nowMs,
  });
  assert.deepEqual(autoOnly.map((x) => x.offer.id), ['of-multi-lakes']);

  // Independent Hometown Hub Perks fallback: Clay has 2 local perks (< 3), so bordering Dickinson perk supplements!
  const hubPerks = hub.resolveHometownPerks(testBundle, 'Clay County', { nowMs });
  assert.equal(hubPerks.localPerks.length, 2);
  assert.equal(hubPerks.neighboringPerks.length, 1);
  assert.equal(hubPerks.neighboringPerks[0].offer.id, 'of-dickinson-icecream');
  assert.equal(hubPerks.usedRegionalFallback, true);

  // Fair Featured Partner Rotation (never permanently alphabetical)
  const threeFeaturedBundle = {
    day: '2026-12-25',
    sponsorships: [],
    roster: [],
    offers: [
      makeOffer({ id: 'feat-alpha', sponsorName: 'Alpha Cafe', primaryCounty: 'Clay County', featuredCounties: ['Clay County'] }),
      makeOffer({ id: 'feat-bravo', sponsorName: 'Bravo Bakery', primaryCounty: 'Clay County', featuredCounties: ['Clay County'] }),
      makeOffer({ id: 'feat-charlie', sponsorName: 'Charlie Coffee', primaryCounty: 'Clay County', featuredCounties: ['Clay County'] }),
    ],
  };
  const leaders = new Set();
  for (let d = 1; d <= 20; d += 1) {
    const seed = `2026-12-${String(d).padStart(2, '0')}`;
    const res = hub.discoverNeighborPerks(threeFeaturedBundle, {
      filter: 'my_county',
      homeCounty: 'Clay County',
      nowMs,
      rotationSeed: seed,
    });
    leaders.add(res[0].offer.id);
  }
  assert.ok(
    leaders.size >= 2,
    `Featured partners must rotate fairly across days instead of staying permanently alphabetical (saw leaders: ${[...leaders].join(', ')})`,
  );

  // Historical Claimed Codes preserved even when offer is expired or exhausted, and Claimed != POS Redeemed
  const localClaims = {
    'of-deleted-from-server': {
      offerId: 'of-deleted-from-server',
      code: 'LOCAL-KEEPSAKE-77',
      claimedAt: '2026-10-05T10:00:00.000Z',
      redeemedAt: null,
      sponsorName: 'Old Mill Diner',
      title: 'Free Pie Slice',
      primaryCounty: 'Clay County',
      endsOn: '2026-10-31',
    },
  };
  const history = hub.mergeHistoricalClaimedPerks(testBundle, localClaims, nowMs);
  assert.equal(history.length, 3, 'Expired, exhausted, and locally saved claimed codes must all remain intact');
  const expiredClaim = history.find((h) => h.offerId === 'of-expired');
  const redeemedClaim = history.find((h) => h.offerId === 'of-exhausted');
  const localClaim = history.find((h) => h.offerId === 'of-deleted-from-server');
  assert.equal(expiredClaim?.code, 'OLD-CLAIM-101');
  assert.equal(expiredClaim?.redemptionState, 'claimed', 'Claimed offer without POS redeemedAt must remain "claimed"');
  assert.equal(expiredClaim?.redeemedAt, null);
  assert.equal(redeemedClaim?.code, 'POS-CONFIRMED-88');
  assert.equal(redeemedClaim?.redemptionState, 'redeemed', 'POS-confirmed redeemedAt must show "redeemed"');
  assert.equal(localClaim?.code, 'LOCAL-KEEPSAKE-77');
  assert.equal(localClaim?.isOfferCurrentlyActive, false);
}

// ---------- 4. SQL Migration & schema.sql Mirror Structural Verification ----------
{
  const root = process.cwd();
  const migSql = fs.readFileSync(
    path.join(root, 'supabase', 'migrations', '20261225010000_offer_service_areas_and_history.sql'),
    'utf8',
  );
  const schemaSql = fs.readFileSync(path.join(root, 'supabase', 'schema.sql'), 'utf8');
  for (const [label, sql] of [
    ['migration 20261225010000', migSql],
    ['supabase/schema.sql', schemaSql],
  ]) {
    assert.match(sql, /service_area_mode/, `${label} must include service_area_mode`);
    assert.match(sql, /service_counties/, `${label} must include service_counties`);
    assert.match(sql, /redemption_locations/, `${label} must include redemption_locations`);
    assert.match(sql, /featured_counties/, `${label} must include featured_counties`);
    assert.match(sql, /'claimedOffers'/, `${label} must return preserved claimedOffers in get_live_sponsorships()`);
  }
  const liveRpcMatch = migSql.match(/create or replace function public\.get_live_sponsorships\(\)[\s\S]*?\$\$;/);
  assert.ok(liveRpcMatch, 'PR 3 migration must define updated get_live_sponsorships()');
  for (const secretCol of ['contract_value_cents', 'payment_status', 'internal_notes', 'sponsorship_contracts']) {
    assert.equal(
      liveRpcMatch[0].includes(secretCol),
      false,
      `Public get_live_sponsorships() must NEVER expose confidential field "${secretCol}"`,
    );
  }
}

console.log(
  '✓ Hometown Hub & Regional Perks verified (99 counties symmetrical, zero corner touches, fallback attribution, zero sponsor bleed, dedupe, featured separation, fair rotation & claim history).',
);
