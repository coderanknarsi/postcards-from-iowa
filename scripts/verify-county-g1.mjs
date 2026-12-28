// Section 23 & G1.5 Section 14 — Project G1 + G1.5 Automated Deterministic Offline Regression Suite (58 Cases: 35 G1 + 23 G1.5)
// Usage: npm run county:test
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import {
  REPO_ROOT,
  THREE_PEAK_WAVE,
  readEnvSecret,
} from './county-generation/config.mjs';
import {
  GEO_STATUS,
  GEO_VERIFICATION_LEVEL,
  loadOfficialCountyBoundaries,
  validateIowaGeoJson,
  verifyCandidateGeography,
} from './county-generation/geo.mjs';
import {
  AUTHENTICITY_STATUS,
  RIGHTS_STATUS,
  verifyPhotographAuthenticity,
  verifyPhotographRights,
} from './county-generation/rights.mjs';
import { discoverLocalDeveloperPhotos } from './county-generation/providers/localDeveloper.mjs';
import { discoverCommunityPhotos } from './county-generation/providers/communityManifest.mjs';
import { discoverFlickrCommons } from './county-generation/providers/flickrCommons.mjs';
import { runMultiSourceDiscovery } from './county-generation/providers/index.mjs';
import {
  TECH_STATUS,
  evaluateTechnicalQualityAndCrop,
} from './county-generation/technicalQuality.mjs';
import { attemptPhotographRecovery } from './county-generation/photoRecovery.mjs';
import {
  APPROVAL_STATUS,
  CONTENT_STATUS,
  classifySubjectContentStatus,
  evaluateCountyProductionReadiness,
  scoreSubjectPotential,
} from './county-generation/subjectScoring.mjs';
import {
  VISION_STATUS,
  checkGeminiVisionAvailability,
  evaluateShortlistWithVision,
  validateAndComputeVisionScore,
} from './county-generation/visionEvaluator.mjs';
import {
  REVIEW_DECISION_TYPES,
  buildOriginalResearchedMosaicBrief,
  buildPostcardsWantedMetadata,
  deduplicateCandidates,
  reconcileReviewDecisions,
  selectOptimalCountyCollection,
} from './county-generation/collectionOptimizer.mjs';
import { runCountyGenerationPipeline } from './county-generation/pipeline.mjs';

const passed = [];
async function runCase(num, title, fn) {
  await fn();
  passed.push(`${String(num).padStart(2, '0')}. ${title}`);
  console.log(`  [PASS] #${String(num).padStart(2, '0')} ${title}`);
}

/**
 * Generates a realistic high-resolution synthetic test photograph buffer (landscape or panoramic)
 * with textured gradient sky, grass, and a high-contrast focal landmark tower at (focalXNorm, focalYNorm).
 */
async function makeTestPhotoBuffer({ width = 1800, height = 1100, focalXNorm = 0.5, focalYNorm = 0.45, tint = [45, 130, 215] } = {}) {
  const w = width;
  const h = height;
  // Build at 1/4 resolution with crisp pixel detail then upscale + overlay sharp vector shapes via SVG so Laplacian sharpness is realistic
  const fx = Math.round(w * focalXNorm);
  const fy = Math.round(h * focalYNorm);
  const svg = `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="rgb(${tint[0]},${tint[1]},${tint[2]})"/>
        <stop offset="65%" stop-color="#bfe3ff"/>
        <stop offset="66%" stop-color="#4e9e3a"/>
        <stop offset="100%" stop-color="#2c6b22"/>
      </linearGradient>
    </defs>
    <rect width="${w}" height="${h}" fill="url(#sky)"/>
    <g transform="translate(${fx - 130}, ${fy - 160})">
      <rect x="30" y="90" width="200" height="190" fill="#c64333" stroke="#2c1d14" stroke-width="6"/>
      <polygon points="15,90 130,10 245,90" fill="#4f3629" stroke="#1e1410" stroke-width="6"/>
      <rect x="65" y="130" width="42" height="55" fill="#fff8e8" stroke="#2c1d14" stroke-width="4"/>
      <rect x="150" y="130" width="42" height="55" fill="#fff8e8" stroke="#2c1d14" stroke-width="4"/>
      <rect x="108" y="200" width="46" height="80" fill="#3a2316"/>
      <circle cx="130" cy="58" r="18" fill="#ffd23f" stroke="#2c1d14" stroke-width="4"/>
    </g>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer();
}

console.log('Running Project G1 (35 cases) + G1.5 (23 cases) = 58-Case Deterministic Regression Suite...\n');

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'iowa-g1-test-'));

try {
  const geoIndex = await loadOfficialCountyBoundaries('IA', { offline: true });
  const clay = geoIndex.findCounty('Clay');
  const dickinson = geoIndex.findCounty('Dickinson');
  const warren = geoIndex.findCounty('Warren');
  const allamakee = geoIndex.findCounty('Allamakee');

  // 33. Validated Iowa county geometry and Clay County identification
  await runCase(33, 'Validated official Iowa county GeoJSON (99 counties, FIPS 19041 = Clay, Spencer inside)', async () => {
    const rawGeo = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data', 'geo', 'ia-counties.geojson'), 'utf8'));
    const check = validateIowaGeoJson(rawGeo);
    assert.equal(check.valid, true, check.errors.join('; '));
    assert.equal(geoIndex.counties.length, 99);
    assert.equal(clay.fips, '19041');
    assert.equal(geoIndex.locatePoint(-95.1527, 43.147)?.slug, 'clay');
  });

  // 1. Canadian photograph rejected for Okoboji Winter Games
  await runCase(1, 'Canadian photograph (Yellowknife Bay, NWT) rejected for Okoboji Winter Games', async () => {
    const cand = {
      id: 'cand_wm_houseboats',
      provider: 'wikimedia_commons',
      title: 'File:Houseboats in ice.JPG',
      description: 'Colorful houseboats frozen in winter ice on Yellowknife Bay, Northwest Territories, Canada.',
      categories: ['Yellowknife Bay', 'Houseboats in Canada'],
      author: 'Madereugeneandrew',
      lat: 62.454,
      lon: -114.371,
    };
    const subj = { id: 'okoboji-winter-games', name: 'University of Okoboji Winter Games', town: 'Arnolds Park', category: 'festival', isNamedEvent: true };
    const res = verifyCandidateGeography(cand, subj, dickinson, geoIndex);
    assert.equal(res.status, GEO_STATUS.WRONG_LOCATION);
  });

  // 2. French vineyard rejected for Summerset Winery
  await runCase(2, 'French vineyard (Burgundy, France) rejected for Summerset Winery', async () => {
    const cand = {
      id: 'cand_wm_grapevines',
      provider: 'wikimedia_commons',
      title: 'File:Autumn grapevines.jpg',
      description: 'Autumn grapevines in Burgundy, Côte-d\'Or, France.',
      categories: ['Vineyards in Burgundy', 'Autumn in France'],
      author: 'Balise42',
    };
    const subj = { id: 'summerset-winery', name: 'Summerset Winery', town: 'Indianola', category: 'food-farm' };
    const res = verifyCandidateGeography(cand, subj, warren, geoIndex);
    assert.equal(res.status, GEO_STATUS.WRONG_LOCATION);
  });

  // 3. Wisconsin dairy farm rejected for Waukon
  await runCase(3, 'Wisconsin dairy farm (New Glarus, WI) rejected for Waukon Dairy Farms', async () => {
    const cand = {
      id: 'cand_wm_krieg_dairy',
      provider: 'wikimedia_commons',
      title: 'File:Krieg Valley Dairy Farm - panoramio.jpg',
      description: 'Krieg Valley Dairy Farm near New Glarus, Green County, Wisconsin.',
      categories: ['Farms in Green County, Wisconsin', 'New Glarus, Wisconsin'],
      author: 'Corey Coyle',
      lat: 42.812,
      lon: -89.635,
    };
    const subj = { id: 'waukon-dairy', name: 'Waukon Dairy Farms', town: 'Waukon', category: 'food-farm' };
    const res = verifyCandidateGeography(cand, subj, allamakee, geoIndex);
    assert.equal(res.status, GEO_STATUS.WRONG_LOCATION);
  });

  // 4. Wisconsin Yellow River Forest rejected for Iowa
  await runCase(4, 'Wisconsin Yellow River Floodplain Forest rejected for Allamakee County, Iowa', async () => {
    const cand = {
      id: 'cand_wm_yellow_river_wi',
      provider: 'wikimedia_commons',
      title: 'File:Yellow River Floodplain Forest.jpg',
      description: 'Yellow River floodplain forest near Necedah in Juneau County, Wisconsin.',
      categories: ['Forests in Wisconsin', 'Juneau County, Wisconsin'],
      author: 'Joshua Mayer from Madison, WI, USA',
    };
    const subj = { id: 'yellow-river-ia', name: 'Yellow River State Forest', town: 'Harpers Ferry', category: 'nature' };
    const res = verifyCandidateGeography(cand, subj, allamakee, geoIndex);
    assert.equal(res.status, GEO_STATUS.WRONG_LOCATION);
  });

  // 5. Illustrated reveal rejected as genuine photography
  await runCase(5, 'Illustrated artwork substitute rejected as genuine Victory photograph', async () => {
    const auth = verifyPhotographAuthenticity({
      title: 'Original illustration',
      license: 'Original artwork',
      credit: 'Illustration: Postcards from the Midwest',
      filename: 'allamakee-lansing-fish-days.jpg',
    });
    assert.equal(auth.status, AUTHENTICITY_STATUS.REJECTED_NON_PHOTO);
    assert.equal(auth.isGenuinePhotograph, false);
  });

  // 6. Valid local photograph without GPS and with documented provenance
  await runCase(6, 'Valid local developer photograph without GPS/EXIF accepted with documented provenance', async () => {
    const localDir = path.join(tmpRoot, 'local-clay');
    fs.mkdirSync(localDir, { recursive: true });
    const imgBuf = await makeTestPhotoBuffer({ width: 2000, height: 1250 });
    fs.writeFileSync(path.join(localDir, 'spencer-fair.jpg'), imgBuf);
    fs.writeFileSync(
      path.join(localDir, 'manifest.json'),
      JSON.stringify([
        {
          filename: 'spencer-fair.jpg',
          photographer: 'Spencer Developer',
          publicCredit: 'Photo: Postcards from the Midwest',
          actualSubject: 'Clay County Fair Midway & Illuminated Ferris Wheel',
          county: 'Clay',
          state: 'IA',
          town: 'Spencer',
          season: 'autumn',
          permissionStatus: 'approved',
          preferredSubjectId: 'clay-fair-midway-dusk',
          priority: true,
        },
      ]),
    );
    const disc = await discoverLocalDeveloperPhotos({ countyRecord: clay, customLocalDir: localDir });
    assert.equal(disc.candidates.length, 1);
    const cand = disc.candidates[0];
    assert.equal(cand.lat, null);
    const subj = { id: 'clay-fair-midway-dusk', name: 'Clay County Fair Midway & Illuminated Ferris Wheel', town: 'Spencer', category: 'festival', isNamedEvent: true };
    const geo = verifyCandidateGeography(cand, subj, clay, geoIndex);
    const rights = verifyPhotographRights(cand);
    assert.equal(geo.status, GEO_STATUS.VERIFIED);
    assert.equal(rights.status, RIGHTS_STATUS.ELIGIBLE);
  });

  // 7. Missing geographic evidence held for review / blocked
  await runCase(7, 'Photograph with missing geographic provenance blocked from automatic acceptance', async () => {
    const cand = {
      id: 'cand_generic_barn',
      provider: 'wikimedia_commons',
      title: 'File:Red barn at sunset.jpg',
      description: 'A red wooden barn in a cornfield at sunset.',
      categories: ['Barns', 'Sunsets'],
    };
    const subj = { id: 'grandpas-barn', name: "Grandpa's Barn", town: 'Spencer', category: 'only-here', matchKeywords: ['barn'] };
    const geo = verifyCandidateGeography(cand, subj, clay, geoIndex);
    assert.equal(geo.status, GEO_STATUS.INSUFFICIENT_EVIDENCE);
  });

  // 8. Same-name attractions / counties in different states
  await runCase(8, 'Same-name Clay County in Missouri & Clayton County in Iowa rejected/held', async () => {
    const moCand = {
      id: 'cand_clay_mo',
      provider: 'wikimedia_commons',
      title: 'File:Clay County Courthouse Liberty Missouri.jpg',
      description: 'Historic Clay County Courthouse on the square in Liberty, Missouri.',
      categories: ['Clay County, Missouri'],
    };
    const subj = { id: 'clay-courthouse', name: 'Clay County Courthouse', town: 'Spencer', category: 'landmark' };
    assert.equal(verifyCandidateGeography(moCand, subj, clay, geoIndex).status, GEO_STATUS.WRONG_LOCATION);

    const claytonCand = {
      id: 'cand_clayton_ia',
      provider: 'wikimedia_commons',
      title: 'File:Lock and dam 10 by Guttenberg, Iowa.jpg',
      description: 'Mississippi River Lock and Dam 10 at Guttenberg in Clayton County, Iowa.',
      categories: ['Clayton County, Iowa'],
    };
    assert.equal(verifyCandidateGeography(claytonCand, subj, clay, geoIndex).status, GEO_STATUS.WRONG_LOCATION);

    const bareClay = {
      id: 'cand_bare_clay',
      provider: 'wikimedia_commons',
      title: 'File:Clay County Courthouse exterior.jpg',
      description: 'Front steps of the Clay County Courthouse.',
      categories: ['Courthouses'],
    };
    assert.equal(verifyCandidateGeography(bareClay, subj, clay, geoIndex).status, GEO_STATUS.NEEDS_LOCATION_REVIEW);
  });

  // 9. Incorrect event photographed at the correct location
  await runCase(9, 'Incorrect event photographed at the correct Spencer location rejected as WRONG_EVENT', async () => {
    const cand = {
      id: 'cand_flagfest_at_fairgrounds',
      provider: 'wikimedia_commons',
      title: 'File:Spencer Flagfest June Parade Grand Avenue.jpg',
      description: 'Summer Flagfest parade floats in Spencer, Clay County, Iowa.',
      lat: 43.1523,
      lon: -95.1573,
      categories: ['Spencer, Iowa'],
    };
    const fairSubj = {
      id: 'clay-fair-midway-dusk',
      name: 'Clay County Fair Midway',
      town: 'Spencer',
      category: 'festival',
      isNamedEvent: true,
      requiredEventTerms: ['Clay County Fair'],
      conflictingEvents: ['Flagfest'],
    };
    const res = verifyCandidateGeography(cand, fairSubj, clay, geoIndex);
    assert.equal(res.status, GEO_STATUS.WRONG_EVENT);
  });

  // 10. Camera viewpoint across a county boundary
  await runCase(10, 'Camera viewpoint just across a bordering county line depicting verified border landmark accepted', async () => {
    // Dan Green Slough / Trumbull wetland sits near the northern Clay/Dickinson & Clay/Palo Alto border.
    // Camera 0.8 km north of Clay County line in Dickinson County (43.262, -95.012) explicitly photographing Dan Green Slough in Clay County:
    const borderCand = {
      id: 'cand_border_view',
      provider: 'wikimedia_commons',
      title: 'File:Dan Green Slough Waterfowl Clay County Iowa.jpg',
      description: 'Looking south across Dan Green Slough in northern Clay County, Iowa.',
      lat: 43.262,
      lon: -95.012,
      categories: ['Wetlands of Iowa'],
    };
    const borderSubj = {
      id: 'dan-green-slough',
      name: 'Dan Green Slough',
      town: 'Dickens',
      category: 'nature',
      lat: 43.245,
      lon: -95.012,
      matchKeywords: ['Dan Green Slough'],
    };
    const res = verifyCandidateGeography(borderCand, borderSubj, clay, geoIndex);
    assert.equal(res.status, GEO_STATUS.VERIFIED);
  });

  // 11. Noncommercial photograph excluded
  await runCase(11, 'NonCommercial (CC BY-NC) and NoDerivatives (CC BY-ND) photographs excluded', async () => {
    const nc = verifyPhotographRights({ provider: 'inaturalist', license: 'CC BY-NC 4.0', photographer: 'Jane Doe', sourceUrl: 'https://inaturalist.org/observations/1' });
    const nd = verifyPhotographRights({ provider: 'wikimedia_commons', license: 'CC BY-ND 3.0', photographer: 'Jane Doe', sourceUrl: 'https://commons.wikimedia.org/wiki/File:A.jpg' });
    assert.equal(nc.status, RIGHTS_STATUS.INCOMPATIBLE_LICENSE);
    assert.equal(nd.status, RIGHTS_STATUS.INCOMPATIBLE_LICENSE);
  });

  // 12. Unverified photography permissions held (tourism lead & gallery-only community photo)
  await runCase(12, 'Community gallery-only photo and tourism leads held as PERMISSION_NEEDED', async () => {
    const commManifest = path.join(tmpRoot, 'comm.json');
    fs.writeFileSync(
      commManifest,
      JSON.stringify([
        {
          id: 'sub-1',
          county: 'Clay',
          town: 'Spencer',
          title: 'Sunset on Grand Ave',
          publicDisplayName: 'Neighbor Pat',
          email: 'private@example.com',
          campaignRightsGranted: false,
        },
      ]),
    );
    const disc = await discoverCommunityPhotos({ countyRecord: clay, customManifestPath: commManifest });
    assert.equal(disc.candidates.length, 1);
    assert.equal(JSON.stringify(disc.candidates[0]).includes('private@example.com'), false, 'Private email must never leak');
    const rights = verifyPhotographRights(disc.candidates[0]);
    assert.equal(rights.status, RIGHTS_STATUS.PERMISSION_NEEDED);
  });

  // 13. Unknown-license photograph held
  await runCase(13, 'Unknown-license and ambiguous government rights photographs held as RIGHTS_REVIEW', async () => {
    const unk = verifyPhotographRights({ provider: 'wikimedia_commons', license: 'Custom Archive License', photographer: 'Archivist', sourceUrl: 'https://example.org/1' });
    const govRestricted = verifyPhotographRights({
      provider: 'gov_collection',
      license: 'Rights may be restricted by donor',
      rightsAdvisory: 'Restricted: donor copyright applies',
      photographer: 'Donor',
      sourceUrl: 'https://www.loc.gov/item/1/',
    });
    assert.equal(unk.status, RIGHTS_STATUS.RIGHTS_REVIEW);
    assert.equal(govRestricted.status, RIGHTS_STATUS.RIGHTS_REVIEW);
  });

  // 14 & 15. Exact duplicate rejection & near-duplicate detection
  const baseBuf = await makeTestPhotoBuffer({ width: 1800, height: 1100, focalXNorm: 0.5 });
  const nearBuf = await sharp(baseBuf).modulate({ brightness: 1.03 }).jpeg({ quality: 82 }).toBuffer();
  const diffBuf = await makeTestPhotoBuffer({ width: 1800, height: 1100, focalXNorm: 0.18, tint: [220, 110, 40] });

  const tech1 = await evaluateTechnicalQualityAndCrop({ id: 'c1' }, baseBuf);
  const tech1Dup = await evaluateTechnicalQualityAndCrop({ id: 'c1_dup' }, Buffer.from(baseBuf));
  const techNear = await evaluateTechnicalQualityAndCrop({ id: 'c_near' }, nearBuf);
  const techDiff = await evaluateTechnicalQualityAndCrop({ id: 'c_diff' }, diffBuf);

  const dedupRes = deduplicateCandidates([
    { candidate: { id: 'c1' }, technical: tech1, vision: { totalScore: 88 } },
    { candidate: { id: 'c1_dup' }, technical: tech1Dup, vision: { totalScore: 86 } },
    { candidate: { id: 'c_near' }, technical: techNear, vision: { totalScore: 85 } },
    { candidate: { id: 'c_diff' }, technical: techDiff, vision: { totalScore: 84 } },
  ]);

  await runCase(14, 'Exact SHA-256 duplicate photograph rejected cleanly', async () => {
    assert.equal(dedupRes.exactDuplicatesRejected.length, 1);
    assert.equal(dedupRes.exactDuplicatesRejected[0].candidate.id, 'c1_dup');
  });

  await runCase(15, 'Perceptual near-duplicate photograph detected via 64-bit dHash', async () => {
    assert.ok(dedupRes.nearDuplicateGroups.some((g) => g.primaryId === 'c1' && g.nearDuplicateId === 'c_near'));
  });

  // 16. Low-resolution photograph handling
  await runCase(16, 'Low-resolution photograph rejected without deceptive upscaling', async () => {
    const tinyBuf = await makeTestPhotoBuffer({ width: 520, height: 340 });
    const tinyTech = await evaluateTechnicalQualityAndCrop({ id: 'c_tiny' }, tinyBuf);
    assert.equal(tinyTech.status, TECH_STATUS.REJECTED_LOW_RESOLUTION);
    assert.equal(tinyTech.nativeWidth, 520);
  });

  // 17. Panorama crop protecting the focal subject
  await runCase(17, 'Wide panorama crop tracks off-center focal landmark instead of blind center cropping', async () => {
    const panoBuf = await makeTestPhotoBuffer({ width: 4000, height: 950, focalXNorm: 0.82, focalYNorm: 0.45 });
    const panoTech = await evaluateTechnicalQualityAndCrop({ id: 'c_pano' }, panoBuf);
    assert.equal(panoTech.status, TECH_STATUS.ACCEPTABLE_WITH_NOTES);
    const cropCenterXNorm = panoTech.cropProposal.normalizedBox.x + panoTech.cropProposal.normalizedBox.w / 2;
    assert.ok(cropCenterXNorm > 0.65, `Expected crop to shift right toward 0.82 focal tower, got center=${cropCenterXNorm}`);
  });

  // 18 & 34. Vision evaluation unavailable -> VISUAL_REVIEW_PENDING, contact sheet generated, ZERO fabricated scores
  const pendingOutDir = path.join(tmpRoot, 'no-vision-run');
  const mockProvidersForOffline = [
    {
      key: 'local_developer',
      priority: 1,
      label: 'Local Developer Photography',
      fn: async () => ({
        status: 'IMPLEMENTED_ACTIVE',
        tested: true,
        candidates: [
          {
            id: 'cand_local_1',
            provider: 'local_developer',
            providerPriority: 1,
            priorityFlag: true,
            filename: 'fair.jpg',
            imageBuffer: baseBuf,
            title: 'Clay County Fair Midway',
            actualSubject: 'Clay County Fair Midway & Illuminated Ferris Wheel',
            photographer: 'Dev',
            county: 'Clay',
            state: 'IA',
            town: 'Spencer',
            permissionStatus: 'approved',
            preferredSubjectId: 'clay-fair-midway-dusk',
            documentedProvenance: true,
          },
        ],
      }),
    },
  ];

  const noVisRun = await runCountyGenerationPipeline({
    state: 'IA',
    county: 'Clay',
    noVision: true,
    offline: true,
    outDir: pendingOutDir,
    providerOverrides: mockProvidersForOffline,
    skipCampaignIndex: true,
  });

  await runCase(18, 'Vision evaluation unavailable marks candidates VISUAL_REVIEW_PENDING & creates contact sheet', async () => {
    assert.equal(noVisRun.verifiedEntries[0].vision.status, VISION_STATUS.VISUAL_REVIEW_PENDING);
    assert.ok(noVisRun.visionSummary.contactSheetPath && fs.existsSync(noVisRun.visionSummary.contactSheetPath));
  });

  await runCase(34, 'No fabricated visual scores or auto-selections when Vision evaluation is pending', async () => {
    assert.equal(noVisRun.verifiedEntries[0].vision.totalScore, null);
    assert.equal(noVisRun.collectionResult.selectedCount, 0);
  });

  // 19. Provider timeout and resume
  await runCase(19, 'Provider timeout continues gracefully and --resume reuses completed provider checkpoints', async () => {
    const resumeDir = path.join(tmpRoot, 'resume-test');
    let fastCalls = 0;
    const providers = [
      {
        key: 'fast_provider',
        priority: 1,
        label: 'Fast Provider',
        fn: async () => {
          fastCalls += 1;
          return { status: 'IMPLEMENTED_ACTIVE', tested: true, candidates: [{ id: 'c_fast', provider: 'fast_provider' }] };
        },
      },
      {
        key: 'timeout_provider',
        priority: 2,
        label: 'Timeout Provider',
        fn: async () => {
          throw new Error('Request timed out after 15000ms');
        },
      },
    ];
    const dirs = {
      cacheDir: path.join(resumeDir, 'cache'),
      files: { checkpoint: path.join(resumeDir, 'cache', 'checkpoint.json') },
    };
    const r1 = await runMultiSourceDiscovery({ countyRecord: clay, research: { subjects: [] }, dirs, resume: false, providerOverrides: providers });
    assert.equal(r1.candidates.length, 1);
    assert.equal(r1.providerSummaries[1].status, 'PROVIDER_ERROR_CONTINUED');

    const r2 = await runMultiSourceDiscovery({ countyRecord: clay, research: { subjects: [] }, dirs, resume: true, providerOverrides: providers });
    assert.equal(fastCalls, 1, 'Completed provider must be loaded from checkpoint on --resume without re-running');
    assert.equal(r2.providerSummaries[0].resumedFromCheckpoint, true);
  });

  // 20. Missing API credentials handled cleanly
  await runCase(20, 'Missing FLICKR_API_KEY and GEMINI_API_KEY handled cleanly without throwing', async () => {
    const savedGemini = process.env.GEMINI_API_KEY;
    const savedFlickr = process.env.FLICKR_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.FLICKR_API_KEY;
    try {
      const emptyEnvDir = path.join(tmpRoot, 'empty-env');
      fs.mkdirSync(emptyEnvDir, { recursive: true });
      const gemCheck = await checkGeminiVisionAvailability({ customEnvDir: emptyEnvDir });
      assert.equal(gemCheck.available, false);
      assert.equal(gemCheck.credentialPresent, false);
      if (!readEnvSecret('FLICKR_API_KEY').present) {
        const fl = await discoverFlickrCommons({ countyRecord: clay, research: { subjects: [] }, cacheDir: tmpRoot });
        assert.equal(fl.status, 'UNAVAILABLE_MISSING_CREDENTIALS');
      }
    } finally {
      if (savedGemini !== undefined) process.env.GEMINI_API_KEY = savedGemini;
      if (savedFlickr !== undefined) process.env.FLICKR_API_KEY = savedFlickr;
    }
  });

  // Build synthetic multi-subject scored pool for collection, priority, diversity, determinism, budget, caching, and review tests
  const mkEntry = (id, subjectId, subjectName, category, town, score, opts = {}) => ({
    candidate: {
      id,
      provider: opts.provider || 'wikimedia_commons',
      providerPriority: opts.provider === 'local_developer' ? 1 : 3,
      priorityFlag: Boolean(opts.priorityFlag),
      title: subjectName,
      sourceUrl: `https://example.org/${id}`,
    },
    subject: {
      id: subjectId,
      name: subjectName,
      town,
      category,
      season: opts.season || 'summer',
      finaleCandidate: Boolean(opts.finaleCandidate),
      mosaicStyle: opts.mosaicStyle || 'LANDMARK',
      localSignificance: `${subjectName} in ${town}, Clay County.`,
    },
    geography: { status: 'VERIFIED', evidence: ['Verified inside Clay County (19041)'] },
    authenticity: { status: 'AUTHENTIC_PHOTO', isGenuinePhotograph: true },
    rights: {
      status: 'ELIGIBLE',
      record: {
        originalPhotographer: 'Tester',
        license: 'CC BY 4.0',
        requiredAttribution: `Photo: Tester / CC BY 4.0 (${id})`,
      },
    },
    technical: {
      status: 'ELIGIBLE',
      sha256: opts.sha256 || crypto.createHash('sha256').update(id).digest('hex').toUpperCase(),
      dHash: opts.dHash || crypto.createHash('md5').update(id).digest('hex').slice(0, 16),
      nativeWidth: 2400,
      nativeHeight: 1500,
      technicalScore: 86,
      dominantColors: [{ hex: '#3388dd', share: 0.4, lab: [55, -5, -38] }],
      cropProposal: { strategy: 'saliency', cropFingerprint: `crop_${id}` },
      previewOrigRel: null,
      previewCropRel: null,
    },
    vision: {
      status: 'EVALUATED',
      totalScore: score,
      isGenuinePhotographConfirmed: true,
      recommendedMosaicStyle: opts.mosaicStyle || 'LANDMARK',
      breakdown: {
        visualBeauty: 22,
        composition: 13,
        lightingAndColor: 13,
        localIdentity: 13,
        mosaicPotential: 13,
        postcardShareability: 8,
        mobilePresentation: score - 82,
      },
    },
  });

  // 21. Local photography priority
  await runCase(21, 'Priority local developer photograph outranks equal-scoring public candidate for same subject', async () => {
    const pub = mkEntry('cand_pub', 's_fair', 'Clay County Fair', 'festival', 'Spencer', 86);
    const loc = mkEntry('cand_loc', 's_fair', 'Clay County Fair', 'festival', 'Spencer', 85, {
      provider: 'local_developer',
      priorityFlag: true,
    });
    const sel = selectOptimalCountyCollection({
      uniqueCandidates: [pub, loc],
      research: { subjects: [pub.subject], tourismLeads: [] },
      countyRecord: clay,
    });
    assert.equal(sel.orderedLineup.find((s) => s.selected)?.selected.candidate.id, 'cand_loc');
  });

  // 22 & 24 & 26. County-wide diversity selection, deterministic ordering, and Three-Peak wave
  const richPool = [
    // 5 high-scoring 'nature' subjects (cap is 3, so optimizer must diversify across categories & outer towns!)
    mkEntry('n1', 'sn1', 'Oneota Park', 'nature', 'Spencer', 90, { season: 'autumn', mosaicStyle: 'SCENIC' }),
    mkEntry('n2', 'sn2', 'Scharnberg Park', 'nature', 'Everly', 89, { season: 'summer', mosaicStyle: 'SCENIC' }),
    mkEntry('n3', 'sn3', 'Wanata Woods', 'nature', 'Peterson', 88, { season: 'autumn', mosaicStyle: 'SCENIC' }),
    mkEntry('n4', 'sn4', 'Barringer Slough', 'nature', 'Dickens', 88, { season: 'spring', mosaicStyle: 'SCENIC' }),
    mkEntry('n5', 'sn5', 'Trumbull Marsh', 'nature', 'Dickens', 87, { season: 'summer', mosaicStyle: 'SCENIC' }),
    // Diverse categories across the county
    mkEntry('f1', 'sf1', 'Clay County Fair Ferris Wheel', 'festival', 'Spencer', 94, { finaleCandidate: true, season: 'autumn', mosaicStyle: 'SCENIC' }),
    mkEntry('h1', 'sh1', 'Fort Peterson Blockhouse', 'history', 'Peterson', 86, { mosaicStyle: 'LANDMARK' }),
    mkEntry('h2', 'sh2', 'Logan Center School No. 5', 'history', 'Dickens', 84, { mosaicStyle: 'LANDMARK' }),
    mkEntry('m1', 'sm1', 'Grand Avenue Art Deco', 'main-street', 'Spencer', 87, { mosaicStyle: 'LANDMARK' }),
    mkEntry('l1', 'sl1', 'Clay County Courthouse', 'landmark', 'Spencer', 85, { mosaicStyle: 'LANDMARK' }),
    mkEntry('a1', 'sa1', 'Fair Livestock Show', 'food-farm', 'Spencer', 85, { mosaicStyle: 'OBJECT' }),
    mkEntry('o1', 'so1', 'Everly Freedom Rock', 'only-here', 'Everly', 86, { mosaicStyle: 'LANDMARK' }),
    mkEntry('i1', 'si1', 'Prairie Wind Turbines', 'industry', 'Fostoria', 84, { mosaicStyle: 'SCENIC' }),
    mkEntry('c1', 'sc1', 'Chainsaw Woodcarving', 'culture', 'Spencer', 83, { mosaicStyle: 'OBJECT' }),
  ];

  const colA = selectOptimalCountyCollection({
    uniqueCandidates: richPool,
    research: { subjects: richPool.map((x) => x.subject), tourismLeads: [] },
    countyRecord: clay,
  });
  const colB = selectOptimalCountyCollection({
    uniqueCandidates: [...richPool].reverse(),
    research: { subjects: richPool.map((x) => x.subject), tourismLeads: [] },
    countyRecord: clay,
  });

  await runCase(22, 'County-wide collection optimizer enforces category diversity (>=6 categories, <=3 per category)', async () => {
    assert.equal(colA.selectedCount, 10);
    assert.ok(colA.collectionDiagnostics.distinctCategories >= 6);
    for (const cnt of Object.values(colA.collectionDiagnostics.categoryDistribution)) {
      assert.ok(cnt <= 3, `Expected <=3 per category, got ${cnt}`);
    }
    assert.ok(colA.passedOverHighScorers.length >= 2);
  });

  await runCase(24, 'Deterministic scoring and collection selection regardless of input candidate order', async () => {
    const idsA = colA.orderedLineup.map((s) => s.selected?.candidate.id);
    const idsB = colB.orderedLineup.map((s) => s.selected?.candidate.id);
    assert.deepEqual(idsA, idsB);
  });

  await runCase(26, 'Three-Peak Rolling Wave difficulty ordering and progressive 26x26->36x36 board sizes', async () => {
    const diffs = colA.orderedLineup.map((s) => s.difficulty);
    assert.deepEqual(diffs, ['Easy', 'Normal', 'Normal', 'Hard', 'Easy', 'Normal', 'Normal', 'Hard', 'Normal', 'Super Hard']);
    const grids = colA.orderedLineup.map((s) => s.intendedBoardSize);
    assert.deepEqual(grids, THREE_PEAK_WAVE.map((w) => `${w.boardSize}x${w.boardSize}`));
    assert.equal(colA.orderedLineup[9].selected?.candidate.id, 'f1', 'County Finale reserved for top signature event');
  });

  // 23. Incomplete county producing photography requests
  await runCase(23, 'Incomplete county (<10 qualifying photos) leaves honest gaps and generates NEEDS_LOCAL_PHOTO requests', async () => {
    const partialPool = richPool.slice(5, 11); // 6 subjects
    const partialCol = selectOptimalCountyCollection({
      uniqueCandidates: partialPool,
      research: { subjects: richPool.map((x) => x.subject), tourismLeads: [] },
      countyRecord: clay,
    });
    assert.equal(partialCol.selectedCount, 6);
    assert.equal(partialCol.orderedLineup.filter((s) => s.status === 'NEEDS_LOCAL_PHOTO').length, 4);
    assert.ok(partialCol.photographyRequests.length >= 4);
    assert.equal(partialCol.photographyRequests[0].status, 'NEEDS_LOCAL_PHOTO');
  });

  // 29 & 30. Vision request budget enforcement & cached evaluations reused with 0 new API calls
  await runCase(29, 'Vision evaluator enforces strict hard request budget (including retries)', async () => {
    const visDir = path.join(tmpRoot, 'vision-budget-test');
    const entries = await Promise.all(
      Array.from({ length: 8 }, async (_, idx) => ({
        candidate: { id: `vb_${idx}`, provider: 'wikimedia_commons', providerPriority: 3, title: `Photo ${idx}` },
        subject: { id: `sub_${idx}`, name: `Subject ${idx}`, town: 'Spencer', category: 'landmark' },
        technical: {
          sha256: `SHA_BUDGET_${idx}`,
          nativeWidth: 1800,
          nativeHeight: 1100,
          technicalScore: 90 - idx,
          cropProposal: { extractBox: { left: 0, top: 0, width: 800, height: 488 }, cropFingerprint: `cf_${idx}` },
        },
        buffer: baseBuf,
      })),
    );
    let httpCalls = 0;
    const mockFetch = async () => {
      httpCalls += 1;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      isGenuinePhotograph: true,
                      scores: { visualBeauty: 21, composition: 13, lightingAndColor: 13, localIdentity: 13, mosaicPotential: 13, postcardShareability: 8, mobilePresentation: 4 },
                      recommendedMosaicStyle: 'LANDMARK',
                    }),
                  },
                ],
              },
            },
          ],
        }),
      };
    };

    const out = await evaluateShortlistWithVision({
      eligibleEntries: entries,
      countyRecord: clay,
      dirs: {
        visionCacheDir: path.join(visDir, 'cache'),
        previewsDir: path.join(visDir, 'previews'),
        files: { visionLedger: path.join(visDir, 'ledger.json') },
      },
      visionAvailability: { available: true, model: 'gemini-2.5-flash', _apiKey: 'mock-key' },
      maxEvaluations: 5,
      maxLiveRequests: 3,
      fetchImpl: mockFetch,
    });
    assert.equal(httpCalls, 3);
    assert.equal(out.ledger.liveRequestsConsumed, 3);
    assert.equal(out.ledger.evaluatedCount, 3);
    assert.equal(out.ledger.pendingCount, 2);

    // Verify programmatic score total validation (21+13+13+13+13+8+4 = 85)
    const first = out.resultsById.get('vb_0');
    assert.equal(first.totalScore, 85);

    // 30. Second run reuses disk cache with ZERO new HTTP calls!
    await runCase(30, 'Cached Vision evaluations reused on rerun with zero new API calls', async () => {
      let secondRunCalls = 0;
      const out2 = await evaluateShortlistWithVision({
        eligibleEntries: entries.slice(0, 3),
        countyRecord: clay,
        dirs: {
          visionCacheDir: path.join(visDir, 'cache'),
          previewsDir: path.join(visDir, 'previews'),
          files: { visionLedger: path.join(visDir, 'ledger2.json') },
        },
        visionAvailability: { available: true, model: 'gemini-2.5-flash', _apiKey: 'mock-key' },
        maxEvaluations: 3,
        maxLiveRequests: 3,
        fetchImpl: async () => {
          secondRunCalls += 1;
          throw new Error('Should not be called when cached');
        },
      });
      assert.equal(secondRunCalls, 0);
      assert.equal(out2.ledger.cacheHits, 3);
    });
  });

  // Also test programmatic clamping against miscalculated model totals
  const clamped = validateAndComputeVisionScore({
    totalScore: 999,
    scores: { visualBeauty: 20, composition: 12, lightingAndColor: 12, localIdentity: 12, mosaicPotential: 12, postcardShareability: 8, mobilePresentation: 4 },
  });
  assert.equal(clamped.totalScore, 80);

  // 25, 31, 32, 35. Developer preference calibration: preserve approvals, exclude rejections, retain feedback, invalidate changed photo
  const decPath = path.join(tmpRoot, 'review-decisions.json');
  const poolForRev = [
    mkEntry('cand_app', 's_app', 'Approved Landmark', 'landmark', 'Spencer', 78), // Below 80, but human APPROVED!
    mkEntry('cand_rej', 's_rej', 'Rejected Landmark', 'history', 'Spencer', 92), // High auto score, but human REJECTED!
    mkEntry('cand_mut', 's_mut', 'Changed Photo Landmark', 'culture', 'Spencer', 85, { sha256: 'OLD_SHA_111' }),
  ];

  fs.writeFileSync(
    decPath,
    JSON.stringify({
      schemaVersion: '1.0.0',
      updatedAt: '2026-12-27T00:00:00.000Z',
      decisions: {
        cand_app: {
          candidateId: 'cand_app',
          subjectId: 's_app',
          decision: REVIEW_DECISION_TYPES.APPROVE,
          note: 'Love this Spencer angle!',
          lockedPhotoSha256: poolForRev[0].technical.sha256,
          lockedCropFingerprint: poolForRev[0].technical.cropProposal.cropFingerprint,
          lockedAttribution: poolForRev[0].rights.record.requiredAttribution,
        },
        cand_rej: {
          candidateId: 'cand_rej',
          subjectId: 's_rej',
          decision: REVIEW_DECISION_TYPES.REJECT,
          note: 'Too many parked trucks in front',
        },
        cand_mut: {
          candidateId: 'cand_mut',
          subjectId: 's_mut',
          decision: REVIEW_DECISION_TYPES.APPROVE,
          note: 'Approved earlier',
          lockedPhotoSha256: 'DIFFERENT_PREVIOUS_SHA',
          lockedCropFingerprint: poolForRev[2].technical.cropProposal.cropFingerprint,
          lockedAttribution: poolForRev[2].rights.record.requiredAttribution,
        },
      },
      calibrationHistory: [{ at: '2026-12-27T00:00:00.000Z', candidateId: 'cand_app', decision: 'APPROVE' }],
    }),
  );

  const recon = reconcileReviewDecisions({ decisionsPath: decPath, evaluatedPool: poolForRev });
  const revCol = selectOptimalCountyCollection({
    uniqueCandidates: poolForRev,
    research: { subjects: poolForRev.map((x) => x.subject), tourismLeads: [] },
    countyRecord: clay,
    reviewManifest: recon.manifest,
  });

  await runCase(25, 'Changed photograph SHA-256 automatically invalidates stale cached approval', async () => {
    assert.ok(recon.invalidatedApprovals.some((x) => x.candidateId === 'cand_mut'));
    assert.equal(recon.manifest.decisions.cand_mut.decision, 'APPROVAL_INVALIDATED');
  });

  await runCase(31, 'Human-approved selections preserved during reruns', async () => {
    const appSlot = revCol.orderedLineup.find((s) => s.selected?.candidate.id === 'cand_app');
    assert.ok(appSlot, 'Human-approved candidate must remain selected');
    assert.equal(appSlot.status, 'HUMAN_APPROVED');
  });

  await runCase(32, 'Human-rejected photographs excluded during reruns even with high automated score', async () => {
    const rejSlot = revCol.orderedLineup.find((s) => s.selected?.candidate.id === 'cand_rej');
    assert.equal(rejSlot, undefined);
  });

  await runCase(35, 'Existing developer feedback notes and calibration history retained across reruns', async () => {
    assert.equal(recon.manifest.decisions.cand_app.note, 'Love this Spencer angle!');
    assert.equal(recon.manifest.calibrationHistory.length, 1);
  });

  // 27 & 28. Protected campaign fingerprints & zero production asset writes
  await runCase(27, 'Protected campaign fingerprints match baseline SHA-256 checksums', async () => {
    const baselinePath = path.join(REPO_ROOT, 'reports', 'county-generation', 'g1-baseline-fingerprints.json');
    assert.ok(fs.existsSync(baselinePath));
    const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
    for (const [relPath, expectedSha] of Object.entries(baseline.protectedFiles)) {
      const actualSha = crypto
        .createHash('sha256')
        .update(fs.readFileSync(path.join(REPO_ROOT, relPath)))
        .digest('hex')
        .toUpperCase();
      assert.equal(actualSha, expectedSha, `Fingerprint drift detected in ${relPath}`);
    }
  });

  await runCase(28, 'Zero production asset writes into public/postcards/ or src/photo-credits.json', async () => {
    const baseline = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'reports', 'county-generation', 'g1-baseline-fingerprints.json'), 'utf8'),
    );
    const postcardsDir = path.join(REPO_ROOT, 'public', 'postcards');
    const files = fs.readdirSync(postcardsDir).filter((f) => fs.statSync(path.join(postcardsDir, f)).isFile()).sort();
    assert.equal(files.length, baseline.postcardCount);
  });

  console.log('\n--- Project G1.5 Regression Suite (23 Focused Checks) ---\n');

  const clayResearch = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, 'data', 'county-research', 'ia', 'clay.json'), 'utf8'),
  );
  const findClaySubj = (id) => clayResearch.subjects.find((s) => s.id === id);

  // 36 (G1.5 #1). County verification does not imply named landmark verification
  await runCase(36, 'G1.5 #1: County verification does not imply named landmark verification (category/filename alone blocked)', async () => {
    const categoryOnlyCand = {
      id: 'cand_cat_only',
      provider: 'wikimedia_commons',
      title: 'File:Random sunset photo.jpg',
      description: 'Evening sky.',
      categories: ['Clay County, Iowa', 'Oneota Park'],
    };
    const oneotaSubj = findClaySubj('oneota-park-little-sioux');
    const catGeo = verifyCandidateGeography(categoryOnlyCand, oneotaSubj, clay, geoIndex);
    assert.notEqual(catGeo.verificationLevel, GEO_VERIFICATION_LEVEL.LANDMARK_VERIFIED);

    const filenameOnlyCand = {
      id: 'cand_fname_only',
      provider: 'wikimedia_commons',
      title: 'File:Oneota Park Clay County Iowa.jpg',
      description: '',
      placeText: '',
      lat: 43.133,
      lon: -95.145,
      categories: ['Clay County, Iowa'],
    };
    const fnameGeo = verifyCandidateGeography(filenameOnlyCand, { ...oneotaSubj, isAreaWide: true }, clay, geoIndex);
    assert.equal(fnameGeo.verificationLevel, GEO_VERIFICATION_LEVEL.COUNTY_VERIFIED);
    assert.notEqual(fnameGeo.verificationLevel, GEO_VERIFICATION_LEVEL.LANDMARK_VERIFIED);
  });

  // 37 (G1.5 #2). County-level wildlife photography receives an accurate county-level title
  await runCase(37, 'G1.5 #2: County-level wildlife photography receives accurate county-level title without claiming unsupported lake/town', async () => {
    const birdCand = {
      id: 'cand_inat_yhb',
      provider: 'inaturalist',
      title: 'Yellow-headed Blackbird (Xanthocephalus xanthocephalus) — Clay County, IA, USA',
      taxonName: 'Yellow-headed Blackbird Xanthocephalus xanthocephalus',
      placeText: 'Clay County, IA, USA',
      description: 'Research-grade iNaturalist observation in Clay County, IA, USA',
      lat: 43.18567,
      lon: -94.9439,
    };
    const wetlandsSubj = findClaySubj('clay-wetlands-wildlife');
    const geo = verifyCandidateGeography(birdCand, wetlandsSubj, clay, geoIndex);
    assert.equal(geo.status, GEO_STATUS.VERIFIED);
    assert.equal(geo.verificationLevel, GEO_VERIFICATION_LEVEL.COUNTY_VERIFIED);
    assert.equal(geo.resolvedDisplayTitle, 'Clay County Wetlands — Yellow-headed Blackbird');
    assert.equal(geo.resolvedDisplayTown, 'Clay County');
    assert.equal(/trumbull|dan green|dickens/i.test(`${geo.resolvedDisplayTitle} ${geo.resolvedDisplayTown}`), false);
  });

  // 38 (G1.5 #3). Unsupported specific prairie attribution is removed
  await runCase(38, 'G1.5 #3: Unsupported specific prairie attribution (Mori Prairie) is removed for county-level USFWS restoration photo', async () => {
    const prairieCand = {
      id: 'cand_dwight_prairie',
      provider: 'wikimedia_commons',
      title: 'File:Dwight Prairie restoration 1 June 2025.png',
      description: 'Dwight Prairie restoration in Clay County, Iowa (US Fish and Wildlife Service)',
      placeText: 'Clay County, Iowa',
      lat: 43.112,
      lon: -95.141,
      categories: ['Clay County, Iowa', 'Prairies in Iowa'],
    };
    const prairieSubj = findClaySubj('clay-tallgrass-prairie');
    const geo = verifyCandidateGeography(prairieCand, prairieSubj, clay, geoIndex);
    assert.equal(geo.status, GEO_STATUS.VERIFIED);
    assert.equal(geo.verificationLevel, GEO_VERIFICATION_LEVEL.COUNTY_VERIFIED);
    assert.equal(geo.resolvedDisplayTitle, 'Clay County Tallgrass Prairie');
    assert.equal(geo.resolvedDisplayTown, 'Clay County');
    assert.equal(geo.geographicOverstatementPrevented, true);
    assert.equal(/mori/i.test(geo.resolvedDisplayTitle), false);
  });

  // 39 (G1.5 #4). Named events require event evidence
  await runCase(39, 'G1.5 #4: Named events require explicit event evidence (permanent gateway sign rejected for Flagfest)', async () => {
    const signCand = {
      id: 'cand_spencer_sign',
      provider: 'wikimedia_commons',
      title: 'File:Spencer sign and flag poles.jpg',
      description: 'Granite welcome sign and flags at entrance to Spencer, Iowa.',
      placeText: 'Spencer, Iowa',
      lat: 43.141,
      lon: -95.144,
      categories: ['Spencer, Iowa'],
    };
    const flagfestSubj = findClaySubj('spencer-flagfest');
    const signGeo = verifyCandidateGeography(signCand, flagfestSubj, clay, geoIndex);
    assert.notEqual(signGeo.status, GEO_STATUS.VERIFIED);
    assert.notEqual(signGeo.verificationLevel, GEO_VERIFICATION_LEVEL.EVENT_VERIFIED);

    const realFairCand = {
      id: 'cand_real_fair',
      provider: 'local_developer',
      documentedProvenance: true,
      county: 'Clay',
      state: 'IA',
      town: 'Spencer',
      title: 'Clay County Fair Midway Dusk',
      actualSubject: 'Clay County Fair Midway & Illuminated Ferris Wheel',
      description: 'Illuminated Ferris wheel at the Clay County Fair in Spencer, Iowa.',
    };
    const fairSubj = findClaySubj('clay-fair-midway-dusk');
    const fairGeo = verifyCandidateGeography(realFairCand, fairSubj, clay, geoIndex);
    assert.equal(fairGeo.verificationLevel, GEO_VERIFICATION_LEVEL.EVENT_VERIFIED);
  });

  // 40 (G1.5 #5). Exceptional subject potential survives a missing photograph
  await runCase(40, 'G1.5 #5: Exceptional subject potential (Clay County Fair Midway) survives missing photograph', async () => {
    const fairSubj = findClaySubj('clay-fair-midway-dusk');
    const sScore = scoreSubjectPotential(fairSubj, clay, null);
    assert.ok(sScore.totalScore >= 90, `Expected signature score >= 90, got ${sScore.totalScore}`);
    assert.equal(sScore.tier, 'SIGNATURE_SHOWCASE');
    assert.ok(sScore.reasoning.length >= 1);
  });

  // 41 (G1.5 #6). Photo quality and subject potential remain independent
  await runCase(41, 'G1.5 #6: Photography quality and subject potential remain completely independent', async () => {
    const fairSubj = findClaySubj('clay-fair-midway-dusk');
    const deweySubj = findClaySubj('dewey-readmore-books');
    const ordinarySubj = {
      id: 'ordinary-annex',
      name: 'Municipal Utility Annex Building',
      town: 'Spencer',
      category: 'landmark',
      localSignificance: 'Local municipal annex.',
      mosaicStyle: 'LANDMARK',
      mosaicSubject: 'Plain brick utility office',
      supportingUrls: ['https://example.org/annex'],
    };
    const fairPotential = scoreSubjectPotential(fairSubj, clay, null);
    const deweyPotential = scoreSubjectPotential(deweySubj, clay, null);
    const ordPotential = scoreSubjectPotential(ordinarySubj, clay, null);
    assert.ok(fairPotential.totalScore > ordPotential.totalScore);
    assert.ok(deweyPotential.totalScore > ordPotential.totalScore);

    // Verify selectOptimalCountyCollection preserves high Subject Potential for Clay Fair even with 0 photos while ordinary photo stays independent
    const ordPhoto = mkEntry('cand_ord', ordinarySubj.id, ordinarySubj.name, 'landmark', 'Spencer', 84);
    ordPhoto.subject = ordinarySubj;
    const col = selectOptimalCountyCollection({
      uniqueCandidates: [ordPhoto],
      research: { subjects: [fairSubj, deweySubj, ordinarySubj], tourismLeads: [] },
      countyRecord: clay,
    });
    const fairInv = col.subjectInventory.find((x) => x.subjectId === fairSubj.id);
    assert.equal(fairInv.subjectPotentialScore, fairPotential.totalScore);
    assert.equal(fairInv.photographyQualityScore, null);
    assert.equal(fairInv.contentStatus, CONTENT_STATUS.COMMUNITY_WANTED);
  });

  // 42, 43, 44, 45 (G1.5 #7, #8, #9, #10). PHOTO_READY, COMMUNITY_WANTED, BLOCKED, and independent Approval Status
  await runCase(42, 'G1.5 #7: Correct PHOTO_READY status for verified eligible >=80 photograph', async () => {
    const blockhouse = findClaySubj('fort-peterson-blockhouse');
    const sScore = scoreSubjectPotential(blockhouse, clay, null);
    const goodPhoto = mkEntry('cand_bh_ok', blockhouse.id, blockhouse.name, 'history', 'Peterson', 87);
    goodPhoto.geography.verificationLevel = GEO_VERIFICATION_LEVEL.LANDMARK_VERIFIED;
    const cls = classifySubjectContentStatus({ subject: blockhouse, subjectScore: sScore, bestEligiblePhoto: goodPhoto });
    assert.equal(cls.contentStatus, CONTENT_STATUS.PHOTO_READY);
  });

  await runCase(43, 'G1.5 #8: Correct COMMUNITY_WANTED status for strong verified subject without eligible photograph', async () => {
    const freedomRock = findClaySubj('everly-freedom-rock');
    const sScore = scoreSubjectPotential(freedomRock, clay, null);
    const cls = classifySubjectContentStatus({ subject: freedomRock, subjectScore: sScore, bestEligiblePhoto: null });
    assert.equal(cls.contentStatus, CONTENT_STATUS.COMMUNITY_WANTED);
  });

  await runCase(44, 'G1.5 #9: Correct BLOCKED status when factual verification missing or blocker present', async () => {
    const unverifiedSubj = { id: 'unverified-rumor', name: 'Unverified Rumor Spot', supportingUrls: [], authenticityConfidence: 'low' };
    const sScore = scoreSubjectPotential(unverifiedSubj, clay, null);
    const cls1 = classifySubjectContentStatus({ subject: unverifiedSubj, subjectScore: sScore, bestEligiblePhoto: null });
    assert.equal(cls1.contentStatus, CONTENT_STATUS.BLOCKED);

    const fairSubj = findClaySubj('clay-fair-midway-dusk');
    const cls2 = classifySubjectContentStatus({
      subject: fairSubj,
      subjectScore: scoreSubjectPotential(fairSubj, clay, null),
      hasGeoOrRightsBlocker: true,
      blockReason: 'Unresolved rights contradiction',
    });
    assert.equal(cls2.contentStatus, CONTENT_STATUS.BLOCKED);
  });

  await runCase(45, 'G1.5 #10: Developer approval status remains independent of PHOTO_READY / COMMUNITY_WANTED content status', async () => {
    const blockhouse = findClaySubj('fort-peterson-blockhouse');
    const goodPhoto = mkEntry('cand_bh_pending', blockhouse.id, blockhouse.name, 'history', 'Peterson', 87);
    goodPhoto.geography.verificationLevel = GEO_VERIFICATION_LEVEL.LANDMARK_VERIFIED;
    goodPhoto.isHumanApproved = false;
    const prCls = classifySubjectContentStatus({
      subject: blockhouse,
      subjectScore: scoreSubjectPotential(blockhouse, clay, null),
      bestEligiblePhoto: goodPhoto,
    });
    assert.equal(prCls.contentStatus, CONTENT_STATUS.PHOTO_READY);
    assert.equal(prCls.approvalStatus, APPROVAL_STATUS.PENDING_REVIEW);

    const cwCls = classifySubjectContentStatus({
      subject: findClaySubj('everly-freedom-rock'),
      subjectScore: scoreSubjectPotential(findClaySubj('everly-freedom-rock'), clay, null),
      bestEligiblePhoto: null,
    });
    assert.equal(cwCls.contentStatus, CONTENT_STATUS.COMMUNITY_WANTED);
    assert.equal(cwCls.approvalStatus, APPROVAL_STATUS.PENDING_REVIEW);
  });

  // 46, 47, 48 (G1.5 #11, #12, #13). County production readiness 8/2 rules (no adjacent COMMUNITY_WANTED, Lv 1 & Lv 10 PHOTO_READY)
  const makeReadinessLineup = (wantedPositions) =>
    Array.from({ length: 10 }, (_, idx) => ({
      position: idx + 1,
      contentStatus: wantedPositions.includes(idx + 1) ? CONTENT_STATUS.COMMUNITY_WANTED : CONTENT_STATUS.PHOTO_READY,
    }));

  await runCase(46, 'G1.5 #11: No adjacent COMMUNITY_WANTED levels permitted in a production-ready county', async () => {
    const valid82 = evaluateCountyProductionReadiness(makeReadinessLineup([3, 7]));
    assert.equal(valid82.isProductionReady, true);
    assert.equal(valid82.readinessStatus, 'PRODUCTION_READY');

    const adjacent82 = evaluateCountyProductionReadiness(makeReadinessLineup([4, 5]));
    assert.equal(adjacent82.isProductionReady, false);
    assert.ok(adjacent82.ruleViolations.some((v) => /Adjacent COMMUNITY_WANTED/i.test(v)));
  });

  await runCase(47, 'G1.5 #12: Production-ready Level 1 requires a PHOTO_READY photographic reward', async () => {
    const lv1Wanted = evaluateCountyProductionReadiness(makeReadinessLineup([1, 6]));
    assert.equal(lv1Wanted.isProductionReady, false);
    assert.ok(lv1Wanted.ruleViolations.some((v) => /Level 1 requires a PHOTO_READY/i.test(v)));
  });

  await runCase(48, 'G1.5 #13: Production-ready Level 10 County Finale requires a PHOTO_READY photographic reward', async () => {
    const lv10Wanted = evaluateCountyProductionReadiness(makeReadinessLineup([3, 10]));
    assert.equal(lv10Wanted.isProductionReady, false);
    assert.ok(lv10Wanted.ruleViolations.some((v) => /Level 10 County Finale requires a PHOTO_READY/i.test(v)));
  });

  // 49 (G1.5 #14). Incomplete counties remain reviewable without weakening quality requirements
  await runCase(49, 'G1.5 #14: Incomplete counties remain reviewable without lowering >=80 quality bar', async () => {
    const weakPhoto = mkEntry('cand_weak72', 'everly-freedom-rock', 'Clay County Freedom Rock in Everly', 'only-here', 'Everly', 72);
    weakPhoto.subject = findClaySubj('everly-freedom-rock');
    const strong5 = richPool.slice(5, 10);
    const incCol = selectOptimalCountyCollection({
      uniqueCandidates: [...strong5, weakPhoto],
      research: { subjects: [...strong5.map((x) => x.subject), ...clayResearch.subjects.slice(0, 12)], tourismLeads: [] },
      countyRecord: clay,
    });
    assert.equal(incCol.selectedCount, 5, '72/100 photo must NOT be promoted to satisfy 8/2 quota');
    assert.equal(incCol.productionReadiness.isProductionReady, false);
    assert.equal(incCol.productionReadiness.readinessStatus, 'INCOMPLETE_NEEDS_PHOTOS');
    assert.equal(incCol.productionReadiness.photosStillNeededFor8of10, 3);
    assert.equal(incCol.orderedLineup.filter((s) => s.contentStatus === CONTENT_STATUS.COMMUNITY_WANTED).length, 5);
  });

  // 50 (G1.5 #15). Crop improvements preserve originals & never modify restricted photos
  await runCase(50, 'G1.5 #15: Non-destructive crop improvements preserve original bytes/SHA-256 and skip restricted photos', async () => {
    // Build a framed synthetic image with solid black 35mm slide borders
    const framedBuf = await sharp(baseBuf)
      .extend({ top: 90, bottom: 90, left: 90, right: 90, background: { r: 6, g: 6, b: 6, alpha: 1 } })
      .jpeg({ quality: 90 })
      .toBuffer();
    const beforeSha = crypto.createHash('sha256').update(framedBuf).digest('hex');
    const framedTech = await evaluateTechnicalQualityAndCrop({ id: 'cand_framed_slide' }, framedBuf, {
      previewsDir: path.join(tmpRoot, 'rec-previews'),
    });
    const framedEntry = {
      candidate: { id: 'cand_framed_slide', title: 'Slide Test' },
      subject: { id: 'fort-peterson-blockhouse', name: '1862 Fort Peterson Pioneer Blockhouse' },
      rights: { status: RIGHTS_STATUS.ELIGIBLE },
      authenticity: { status: AUTHENTICITY_STATUS.AUTHENTIC_PHOTO },
      technical: framedTech,
      vision: { totalScore: 78, recommendedCropAdjustment: 'shift_down' },
    };
    const rec = await attemptPhotographRecovery({
      entry: framedEntry,
      buffer: framedBuf,
      previewsDir: path.join(tmpRoot, 'rec-previews'),
      priorHint: 'shift_down',
    });
    const afterSha = crypto.createHash('sha256').update(framedBuf).digest('hex');
    assert.equal(afterSha, beforeSha, 'Original photograph bytes must remain 100% untouched');
    assert.ok(rec && rec.applied && rec.preservesOriginalUntouched);
    assert.equal(rec.borderTrimmed, true);
    assert.equal(rec.requiresReevaluation, true);
    assert.notEqual(rec.improvedCropFingerprint, framedTech.cropProposal.cropFingerprint);
    assert.ok(fs.existsSync(path.join(tmpRoot, 'rec-previews', 'cand_framed_slide-crop-improved.jpg')));
    assert.ok(fs.existsSync(path.join(tmpRoot, 'rec-previews', 'cand_framed_slide-recovered.jpg')));

    // Restricted photo must NEVER be modified or recovered
    const restrictedRec = await attemptPhotographRecovery({
      entry: { ...framedEntry, rights: { status: RIGHTS_STATUS.PERMISSION_NEEDED } },
      buffer: framedBuf,
      previewsDir: path.join(tmpRoot, 'rec-previews'),
    });
    assert.equal(restrictedRec, null);
  });

  // 51 & 52 (G1.5 #16 & #17). Unchanged photos reuse existing scores; materially changed crops require reevaluation
  await runCase(51, 'G1.5 #16: Existing reviewed/cached scores are reused for unchanged photographs with zero paid API calls', async () => {
    const unchangedEntry = {
      candidate: { id: 'cand_unchanged', provider: 'wikimedia_commons', providerPriority: 3, title: 'Unchanged' },
      subject: { id: 'sub_u', name: 'Unchanged Subject', town: 'Spencer', category: 'landmark' },
      technical: {
        sha256: 'SHA_UNCHANGED_1',
        nativeWidth: 1800,
        nativeHeight: 1100,
        technicalScore: 88,
        cropProposal: { extractBox: { left: 0, top: 0, width: 800, height: 488 }, cropFingerprint: 'cf_same_01' },
      },
      recovery: null,
      buffer: baseBuf,
    };
    let calls = 0;
    const imported = {
      cand_unchanged: {
        isGenuinePhotograph: true,
        scores: { visualBeauty: 22, composition: 13, lightingAndColor: 13, localIdentity: 14, mosaicPotential: 13, postcardShareability: 8, mobilePresentation: 4 },
      },
    };
    const out = await evaluateShortlistWithVision({
      eligibleEntries: [unchangedEntry],
      countyRecord: clay,
      dirs: {
        visionCacheDir: path.join(tmpRoot, 'g15-cache-16'),
        previewsDir: path.join(tmpRoot, 'g15-prev-16'),
        files: { visionLedger: path.join(tmpRoot, 'g15-ledger-16.json') },
      },
      visionAvailability: { available: false, reason: 'Offline' },
      importedScoresMap: imported,
      fetchImpl: async () => {
        calls += 1;
        throw new Error('Should not make live call for unchanged imported score');
      },
    });
    assert.equal(calls, 0);
    assert.equal(out.resultsById.get('cand_unchanged').totalScore, 87);
    assert.equal(out.resultsById.get('cand_unchanged').status, VISION_STATUS.EVALUATED);
  });

  await runCase(52, 'G1.5 #17: Materially changed crops require fresh reevaluation rather than reusing stale pre-recovery score', async () => {
    const changedEntry = {
      candidate: { id: 'cand_recrop', provider: 'wikimedia_commons', providerPriority: 3, title: 'Recropped' },
      subject: { id: 'sub_rc', name: 'Recropped Subject', town: 'Peterson', category: 'history' },
      technical: {
        sha256: 'SHA_RECROP_1',
        nativeWidth: 1800,
        nativeHeight: 1100,
        technicalScore: 86,
        cropProposal: { extractBox: { left: 0, top: 0, width: 800, height: 488 }, cropFingerprint: 'cf_old_orig' },
      },
      recovery: {
        applied: true,
        requiresReevaluation: true,
        cropMateriallyChanged: true,
        originalCropFingerprint: 'cf_old_orig',
        improvedCropFingerprint: 'cf_new_shifted',
        improvedCropBox: { left: 0, top: 120, width: 800, height: 488 },
      },
      buffer: baseBuf,
    };
    // Only the OLD pre-recovery score exists in importedScoresMap (no :recovered entry!)
    const staleImported = {
      cand_recrop: {
        isGenuinePhotograph: true,
        scores: { visualBeauty: 19, composition: 12, lightingAndColor: 12, localIdentity: 15, mosaicPotential: 14, postcardShareability: 7, mobilePresentation: 4 },
      },
    };
    const out = await evaluateShortlistWithVision({
      eligibleEntries: [changedEntry],
      countyRecord: clay,
      dirs: {
        visionCacheDir: path.join(tmpRoot, 'g15-cache-17'),
        previewsDir: path.join(tmpRoot, 'g15-prev-17'),
        files: { visionLedger: path.join(tmpRoot, 'g15-ledger-17.json') },
      },
      visionAvailability: { available: false, reason: 'Offline' },
      importedScoresMap: staleImported,
    });
    const res = out.resultsById.get('cand_recrop');
    assert.equal(res.status, VISION_STATUS.VISUAL_REVIEW_PENDING);
    assert.equal(res.reevaluationRequired, true);
    assert.equal(res.totalScore, null, 'Stale pre-recovery score must NOT be reused silently on materially changed crop');
    assert.equal(changedEntry.recovery.originalScore, 83);
  });

  // 53 (G1.5 #18). Existing developer decisions survive reruns
  await runCase(53, 'G1.5 #18: Existing developer approval decisions and notes survive G1.5 reruns intact', async () => {
    const recon2 = reconcileReviewDecisions({ decisionsPath: decPath, evaluatedPool: poolForRev });
    assert.equal(recon2.manifest.decisions.cand_app.decision, REVIEW_DECISION_TYPES.APPROVE);
    assert.equal(recon2.manifest.decisions.cand_app.note, 'Love this Spencer angle!');
    assert.equal(recon2.manifest.decisions.cand_rej.decision, REVIEW_DECISION_TYPES.REJECT);
  });

  // 54 (G1.5 #19). Original researched mosaic briefs exclude unlicensed direct photograph references
  await runCase(54, 'G1.5 #19: ORIGINAL_RESEARCHED mosaic briefs strictly exclude unlicensed direct photograph references', async () => {
    const freedomRock = findClaySubj('everly-freedom-rock');
    const slot3 = { position: 3, difficulty: 'Normal', intendedBoardSize: '28x28', boardDimension: 28 };
    const brief = buildOriginalResearchedMosaicBrief(freedomRock, slot3, clay);
    assert.equal(brief.briefType, 'ORIGINAL_RESEARCHED');
    assert.equal(brief.forbidsUnlicensedPhotoReference, true);
    assert.deepEqual(brief.referenceImages, []);
    assert.equal(brief.sourcePhotographSha256, null);
    assert.ok(brief.supportingFactualSources.length >= 1);

    const pw = buildPostcardsWantedMetadata(freedomRock, slot3, clay);
    assert.equal(pw.title, 'Help us complete this postcard!');
    assert.equal(pw.canonicalCountyId, 'IA:clay');
    assert.equal(pw.proposedLevelKey, 'clay-3');
    assert.equal(pw.inPlaceAttachmentContract.preservesLevelQueueAndPlayerProgress, true);
  });

  // 55 (G1.5 #20). Portable HTML previews load without the original local image directory
  await runCase(55, 'G1.5 #20: Portable HTML report embeds eligible thumbnails and loads cleanly after deleting local previews directory', async () => {
    const portDir = path.join(tmpRoot, 'portable-src');
    const isolatedDir = path.join(tmpRoot, 'portable-isolated');
    fs.mkdirSync(isolatedDir, { recursive: true });
    const runRes = await runCountyGenerationPipeline({
      state: 'IA',
      county: 'Clay',
      noVision: true,
      offline: true,
      outDir: portDir,
      providerOverrides: mockProvidersForOffline,
      importedScoresMap: {
        cand_local_1: {
          isGenuinePhotograph: true,
          evaluatedRecovery: true,
          scores: { visualBeauty: 23, composition: 14, lightingAndColor: 14, localIdentity: 15, mosaicPotential: 14, postcardShareability: 9, mobilePresentation: 5 },
        },
      },
      skipCampaignIndex: true,
    });
    assert.ok(fs.existsSync(runRes.dirs.files.portableHtml));
    assert.ok(fs.existsSync(runRes.dirs.files.g15ContactSheet));

    // Copy ONLY the portable HTML file to an isolated directory and delete the entire source staging folder!
    const isolatedHtmlPath = path.join(isolatedDir, 'standalone-review.html');
    fs.copyFileSync(runRes.dirs.files.portableHtml, isolatedHtmlPath);
    fs.rmSync(portDir, { recursive: true, force: true });

    const html = fs.readFileSync(isolatedHtmlPath, 'utf8');
    assert.equal(/src="previews\//.test(html), false, 'Portable HTML must have zero relative previews/ references');
    assert.ok(html.includes('data:image/jpeg;base64,'), 'Portable HTML must embed eligible thumbnails as base64 data URIs');
    assert.equal(html.includes('PERMISSION_NEEDED_IMAGE_EMBED'), false);
  });

  // 56 (G1.5 #21). Existing production campaign content remains unchanged
  await runCase(56, 'G1.5 #21: Existing production campaign content, mechanics, and gameplay files remain 100% unchanged', async () => {
    const baseline = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'reports', 'county-generation', 'g1-baseline-fingerprints.json'), 'utf8'),
    );
    for (const reqFile of [
      'src/art/campaign-art.json',
      'src/campaign-tuning.json',
      'src/levels.ts',
      'src/levelDifficulty.ts',
      'src/campaignLayout.ts',
      'src/game.ts',
      'src/xp.ts',
      'src/BoardRenderer.tsx',
      'src/VictoryReveal.tsx',
      'src/boardCovers.ts',
      'src/boardCoverArt.ts',
    ]) {
      assert.ok(baseline.protectedFiles[reqFile], `Expected ${reqFile} in baseline fingerprints`);
      const actual = crypto
        .createHash('sha256')
        .update(fs.readFileSync(path.join(REPO_ROOT, reqFile)))
        .digest('hex')
        .toUpperCase();
      assert.equal(actual, baseline.protectedFiles[reqFile], `Protected file changed: ${reqFile}`);
    }
    assert.ok(fs.existsSync(path.join(REPO_ROOT, 'src', 'mechanicReveal.ts')), 'src/mechanicReveal.ts must remain intact');
  });

  // 57 (G1.5 #22). An unavailable vision API does not cause repeated paid requests
  await runCase(57, 'G1.5 #22: Unavailable/402 Vision API circuit-breaks immediately and incurs zero repeated paid requests on rerun', async () => {
    const cbDir = path.join(tmpRoot, 'circuit-breaker-test');
    const cbLedger = path.join(cbDir, 'vision-ledger.json');
    const batch = Array.from({ length: 4 }, (_, i) => ({
      candidate: { id: `cb_${i}`, provider: 'wikimedia_commons', providerPriority: 3, title: `CB ${i}` },
      subject: { id: `cbs_${i}`, name: `CB Subject ${i}`, town: 'Spencer', category: 'landmark' },
      technical: {
        sha256: `SHA_CB_${i}`,
        nativeWidth: 1800,
        nativeHeight: 1100,
        technicalScore: 88,
        cropProposal: { extractBox: { left: 0, top: 0, width: 800, height: 488 }, cropFingerprint: `cf_cb_${i}` },
      },
      buffer: baseBuf,
    }));
    let paidCallsRun1 = 0;
    const out1 = await evaluateShortlistWithVision({
      eligibleEntries: batch,
      countyRecord: clay,
      dirs: { visionCacheDir: path.join(cbDir, 'vcache'), previewsDir: path.join(cbDir, 'prev'), files: { visionLedger: cbLedger } },
      visionAvailability: { available: true, model: 'gemini-2.5-flash', _apiKey: 'mock-key' },
      fetchImpl: async () => {
        paidCallsRun1 += 1;
        return { ok: false, status: 402, text: async () => 'Prepayment credits depleted' };
      },
    });
    assert.equal(paidCallsRun1, 1, 'HTTP 402 must circuit-break after first failure instead of hitting remaining candidates');
    assert.ok(out1.ledger.apiCircuitBrokenReason && out1.ledger.apiCircuitBrokenReason.includes('402'));

    // Second run MUST see persisted apiCircuitBrokenReason and make ZERO paid requests!
    let paidCallsRun2 = 0;
    const avail2 = await checkGeminiVisionAvailability({ visionLedgerPath: cbLedger });
    assert.equal(avail2.available, false);
    assert.equal(avail2.circuitBroken, true);
    await evaluateShortlistWithVision({
      eligibleEntries: batch,
      countyRecord: clay,
      dirs: { visionCacheDir: path.join(cbDir, 'vcache'), previewsDir: path.join(cbDir, 'prev'), files: { visionLedger: cbLedger } },
      visionAvailability: { available: true, model: 'gemini-2.5-flash', _apiKey: 'mock-key' },
      fetchImpl: async () => {
        paidCallsRun2 += 1;
        throw new Error('Should NEVER be called once circuit breaker is persisted in visionLedger');
      },
    });
    assert.equal(paidCallsRun2, 0, 'Rerun after HTTP 402 must make 0 paid API requests');
  });

  // 58 (G1.5 #23). Existing source and credit records are preserved
  await runCase(58, 'G1.5 #23: Existing src/photo-credits.json and preserved Clay County G1 baseline snapshot remain intact', async () => {
    const baseline = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'reports', 'county-generation', 'g1-baseline-fingerprints.json'), 'utf8'),
    );
    const creditsActual = crypto
      .createHash('sha256')
      .update(fs.readFileSync(path.join(REPO_ROOT, 'src', 'photo-credits.json')))
      .digest('hex')
      .toUpperCase();
    assert.equal(creditsActual, baseline.protectedFiles['src/photo-credits.json']);

    const g1SnapPath = path.join(REPO_ROOT, 'reports', 'county-generation', 'ia', 'clay', 'g1-baseline-snapshot.json');
    assert.ok(fs.existsSync(g1SnapPath), 'Preserved G1 Clay County baseline snapshot must exist');
    const g1Snap = JSON.parse(fs.readFileSync(g1SnapPath, 'utf8'));
    assert.equal(g1Snap.selectedCount, 5);
    assert.equal(g1Snap.discoveredTotal, 418);
  });

  console.log(`\n✓ All ${passed.length}/58 Project G1 + G1.5 regression checks PASSED!`);
} finally {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}
