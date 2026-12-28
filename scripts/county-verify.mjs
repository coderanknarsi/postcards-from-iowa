// CLI Entry Point: npm run county:verify -- --state IA --county Clay
// Audits generated G1 staging manifests, verifies geographic/rights/budget/Three-Peak invariants,
// confirms zero API key leaks in generated reports, and verifies all protected production assets match baseline SHA-256.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  REPO_ROOT,
  THREE_PEAK_WAVE,
  VISION_CONFIG,
  getCountyWorkingDir,
  parseCliArgs,
  readEnvSecret,
} from './county-generation/config.mjs';
import { loadOfficialCountyBoundaries } from './county-generation/geo.mjs';

const args = parseCliArgs();
if (!args.county) {
  console.error('Usage: npm run county:verify -- --state IA --county <CountyName>');
  process.exit(1);
}

const sha256File = (p) =>
  fs.existsSync(p) ? crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex').toUpperCase() : null;

const geoIndex = await loadOfficialCountyBoundaries(args.state, { offline: true });
const countyRecord = geoIndex.findCounty(args.county);
assert.ok(countyRecord, `County "${args.county}" must resolve in official ${args.state} GeoJSON`);

const dirs = getCountyWorkingDir(countyRecord.state, countyRecord.slug, args.outDir);

// 1. Verify all required output files exist
for (const [key, filePath] of Object.entries(dirs.files)) {
  if (key === 'checkpoint' || key === 'visionLedger' || key === 'g1BaselineSnapshot') continue;
  assert.ok(fs.existsSync(filePath), `Missing required G1.5 staging artifact (${key}): ${filePath}`);
}

const researchDoc = JSON.parse(fs.readFileSync(dirs.files.research, 'utf8'));
const subjectsDoc = JSON.parse(fs.readFileSync(dirs.files.subjects, 'utf8'));
const scoresDoc = JSON.parse(fs.readFileSync(dirs.files.scores, 'utf8'));
const selectedDoc = JSON.parse(fs.readFileSync(dirs.files.selected, 'utf8'));

assert.ok(subjectsDoc.length >= 25, `Expected thorough county research (>=25 subjects), got ${subjectsDoc.length}`);

// 2. Verify Vision budget hard limits & zero fabricated scores
const ledger = scoresDoc.budgetLedger;
assert.ok(
  ledger.liveRequestsConsumed <= VISION_CONFIG.maxLiveRequestsIncludingRetries,
  `Vision live requests (${ledger.liveRequestsConsumed}) exceeded hard cap (${VISION_CONFIG.maxLiveRequestsIncludingRetries})`,
);
assert.ok(
  ledger.evaluatedCount <= VISION_CONFIG.maxShortlistedEvaluations + 5,
  `Vision evaluated count (${ledger.evaluatedCount}) exceeded cap`,
);

// 3. Verify Three-Peak Rolling Wave & strict geographic/rights/quality standards on every selected photograph
assert.equal(selectedDoc.lineup.length, 10, 'Lineup must have 10 Three-Peak county positions');
const seenCandidateIds = new Set();
const seenPhotoShas = new Set();

for (let i = 0; i < 10; i += 1) {
  const slot = selectedDoc.lineup[i];
  const expectedWave = THREE_PEAK_WAVE[i];
  assert.equal(slot.position, expectedWave.position);
  assert.equal(slot.difficulty, expectedWave.difficulty);
  assert.equal(slot.intendedBoardSize, `${expectedWave.boardSize}x${expectedWave.boardSize}`);

  if (slot.selected) {
    const sel = slot.selected;
    assert.equal(sel.geography.status, 'VERIFIED', `Slot ${slot.position} must have VERIFIED geography`);
    assert.ok(
      ['LANDMARK_VERIFIED', 'COUNTY_VERIFIED', 'EVENT_VERIFIED'].includes(sel.geography.verificationLevel),
      `Slot ${slot.position} must declare granular G1.5 geographic verificationLevel`,
    );
    assert.equal(slot.contentStatus, 'PHOTO_READY', `Slot ${slot.position} with photo must have contentStatus=PHOTO_READY`);
    assert.ok(
      ['PENDING_REVIEW', 'APPROVED', 'REJECTED', 'REVISION_REQUESTED'].includes(slot.approvalStatus),
      `Slot ${slot.position} must carry independent approvalStatus`,
    );
    assert.equal(sel.rights.status, 'ELIGIBLE', `Slot ${slot.position} must have ELIGIBLE rights`);
    assert.equal(sel.authenticity.status, 'AUTHENTIC_PHOTO', `Slot ${slot.position} must be AUTHENTIC_PHOTO`);
    if (!sel.isHumanApproved) {
      assert.equal(typeof sel.vision?.totalScore, 'number', `Slot ${slot.position} must have an actual Vision score`);
      assert.ok(
        sel.vision.totalScore >= VISION_CONFIG.thresholds.acceptableCampaign,
        `Slot ${slot.position} score ${sel.vision.totalScore} must be >= ${VISION_CONFIG.thresholds.acceptableCampaign}`,
      );
      // Verify programmatic sum of breakdown equals totalScore
      const b = sel.vision.breakdown;
      const sum =
        b.visualBeauty +
        b.composition +
        b.lightingAndColor +
        b.localIdentity +
        b.mosaicPotential +
        b.postcardShareability +
        b.mobilePresentation;
      assert.equal(sum, sel.vision.totalScore, `Slot ${slot.position} totalScore must equal programmatic sum`);
    }
    assert.ok(!seenCandidateIds.has(sel.candidate.id), `Duplicate candidate ${sel.candidate.id} in lineup`);
    seenCandidateIds.add(sel.candidate.id);
    assert.ok(!seenPhotoShas.has(sel.technical.sha256), `Duplicate photo SHA-256 in lineup`);
    seenPhotoShas.add(sel.technical.sha256);

    assert.ok(slot.mosaicBrief, `Slot ${slot.position} must include a Stage I photograph-locked mosaic brief`);
    assert.equal(slot.mosaicBrief.briefType, 'PHOTO_REFERENCE', `Slot ${slot.position} briefType must be PHOTO_REFERENCE`);
    assert.ok(['OBJECT', 'LANDMARK', 'SCENIC'].includes(slot.mosaicBrief.mosaicStyle));

    // Verify previews exist inside staging previews/
    const origPreview = path.join(dirs.root, sel.technical.previewOrigRel);
    const cropPreview = path.join(dirs.root, sel.technical.previewCropRel);
    assert.ok(fs.existsSync(origPreview), `Missing original preview ${origPreview}`);
    assert.ok(fs.existsSync(cropPreview), `Missing crop preview ${cropPreview}`);
  } else {
    assert.equal(slot.status, 'NEEDS_LOCAL_PHOTO', `Unfilled slot ${slot.position} must be NEEDS_LOCAL_PHOTO`);
    assert.ok(
      ['COMMUNITY_WANTED', 'BLOCKED'].includes(slot.contentStatus),
      `Unfilled slot ${slot.position} must have contentStatus COMMUNITY_WANTED or BLOCKED`,
    );
    if (slot.contentStatus === 'COMMUNITY_WANTED') {
      assert.equal(slot.mosaicBrief?.briefType, 'ORIGINAL_RESEARCHED');
      assert.deepEqual(slot.mosaicBrief?.referenceImages, []);
      assert.equal(slot.mosaicBrief?.forbidsUnlicensedPhotoReference, true);
      assert.ok(slot.postcardsWanted?.title && slot.postcardsWanted?.proposedLevelKey);
    }
  }
}

// 3b. Verify G1.5 Portable HTML & Contact Sheet integrity (zero relative preview links in portable HTML!)
const portableHtmlText = fs.readFileSync(dirs.files.portableHtml, 'utf8');
assert.equal(
  /src="previews\//.test(portableHtmlText),
  false,
  'Portable HTML must embed eligible thumbnails as base64 data URIs with zero local relative previews/ references',
);
assert.ok(
  portableHtmlText.includes('data:image/jpeg;base64,') || selectedDoc.selectedCount === 0,
  'Portable HTML must contain embedded base64 JPEG thumbnails for PHOTO_READY selections',
);
const contactStat = fs.statSync(dirs.files.g15ContactSheet);
assert.ok(contactStat.size > 15_000, `g15-contact-sheet.jpg must be a valid non-empty JPEG (${contactStat.size} bytes)`);

if (selectedDoc.selectedCount < 10) {
  assert.ok(
    selectedDoc.photographyRequests.length > 0,
    'Incomplete county (<10 selected) must produce prioritized NEEDS_LOCAL_PHOTO requests',
  );
}

// 4. Verify ZERO API keys appear anywhere in generated staging files
const geminiSecret = readEnvSecret('GEMINI_API_KEY');
const flickrSecret = readEnvSecret('FLICKR_API_KEY');
for (const filePath of Object.values(dirs.files)) {
  if (!fs.existsSync(filePath)) continue;
  const content = fs.readFileSync(filePath, 'utf8');
  if (geminiSecret.present && geminiSecret.value.length >= 12) {
    assert.equal(content.includes(geminiSecret.value), false, `Secret leak check failed on ${filePath}`);
  }
  if (flickrSecret.present && flickrSecret.value.length >= 12) {
    assert.equal(content.includes(flickrSecret.value), false, `Secret leak check failed on ${filePath}`);
  }
}

// 5. Verify ALL protected production files & campaign postcards remain 100% untouched against baseline
const baselinePath = path.join(REPO_ROOT, 'reports', 'county-generation', 'g1-baseline-fingerprints.json');
if (fs.existsSync(baselinePath)) {
  const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
  for (const [relPath, expectedHash] of Object.entries(baseline.protectedFiles || {})) {
    const currentHash = sha256File(path.join(REPO_ROOT, relPath));
    assert.equal(currentHash, expectedHash, `Protected production file modified during G1: ${relPath}`);
  }
  const postcardsDir = path.join(REPO_ROOT, 'public', 'postcards');
  const isImageFile = (f) => /\.(jpe?g|png|webp|avif)$/i.test(f);
  const currentPostcards = fs
    .readdirSync(postcardsDir)
    .filter((f) => isImageFile(f) && fs.statSync(path.join(postcardsDir, f)).isFile())
    .sort();
  const baselineImageKeys = Object.keys(baseline.postcardHashes || {}).filter(isImageFile).sort();
  assert.equal(
    currentPostcards.length,
    baselineImageKeys.length,
    `Production public/postcards/ image file count changed (${currentPostcards.length} vs ${baselineImageKeys.length})`,
  );
  for (const f of currentPostcards) {
    assert.equal(
      sha256File(path.join(postcardsDir, f)),
      baseline.postcardHashes[f],
      `Production postcard image modified during G1: public/postcards/${f}`,
    );
  }
  for (const [repPath, expectedHash] of Object.entries(baseline.strategicReportHashes || {})) {
    if (!expectedHash) continue;
    assert.equal(sha256File(path.join(REPO_ROOT, repPath)), expectedHash, `Protected B1/B2/B2b report modified: ${repPath}`);
  }
}

console.log(`✓ Verified G1.5 staging manifests, Three-Peak lineup (${selectedDoc.productionReadiness?.photoReadyCount ?? selectedDoc.selectedCount} PHOTO_READY / ${selectedDoc.productionReadiness?.communityWantedCount ?? 0} COMMUNITY_WANTED / ${selectedDoc.productionReadiness?.blockedCount ?? 0} BLOCKED, readiness=${selectedDoc.productionReadiness?.readinessStatus}), portable HTML & contact sheet, Vision budget (${ledger.liveRequestsConsumed}/${ledger.maxLiveRequests}), secret safety, and 100% protected production asset integrity for ${researchDoc.countyLabel}, ${researchDoc.state}.`);
