// CLI Entry Point: npm run county:review -- --state IA --county Clay [--import decisions.json] [--set cand_id=APPROVE]
// Displays current staged county lineup, imports/records developer review decisions without overwriting prior decisions,
// and refreshes staged selection manifests + county-review.html offline (0 live Vision calls).
import fs from 'node:fs';
import { getCountyWorkingDir, parseCliArgs } from './county-generation/config.mjs';
import { loadOfficialCountyBoundaries } from './county-generation/geo.mjs';
import { REVIEW_DECISION_TYPES } from './county-generation/collectionOptimizer.mjs';
import { runCountyGenerationPipeline } from './county-generation/pipeline.mjs';

const args = parseCliArgs();
if (!args.county) {
  console.error('Usage: npm run county:review -- --state IA --county <CountyName> [--import file.json] [--set <candId>=APPROVE]');
  process.exit(1);
}

const geoIndex = await loadOfficialCountyBoundaries(args.state, { offline: true });
const countyRecord = geoIndex.findCounty(args.county);
if (!countyRecord) {
  console.error(`Unknown county "${args.county}" in ${args.state}`);
  process.exit(1);
}

const dirs = getCountyWorkingDir(countyRecord.state, countyRecord.slug, args.outDir);
if (!fs.existsSync(dirs.files.selected)) {
  console.error(`No staged discovery output found at ${dirs.root}. Run "npm run county:discover -- --state ${args.state} --county ${countyRecord.name}" first.`);
  process.exit(1);
}

let decisionsDoc = { schemaVersion: '1.0.0', updatedAt: new Date().toISOString(), decisions: {}, calibrationHistory: [] };
if (fs.existsSync(dirs.files.decisions)) {
  decisionsDoc = JSON.parse(fs.readFileSync(dirs.files.decisions, 'utf8'));
  decisionsDoc.decisions = decisionsDoc.decisions || {};
  decisionsDoc.calibrationHistory = decisionsDoc.calibrationHistory || [];
}

const verifiedList = fs.existsSync(dirs.files.verified)
  ? JSON.parse(fs.readFileSync(dirs.files.verified, 'utf8'))
  : [];
const verifiedById = new Map(verifiedList.map((v) => [v.candidate.id, v]));

let mutated = false;

if (args.importDecisions) {
  const imported = JSON.parse(fs.readFileSync(args.importDecisions, 'utf8'));
  const incoming = imported.decisions || imported;
  for (const [cid, dec] of Object.entries(incoming)) {
    decisionsDoc.decisions[cid] = { ...decisionsDoc.decisions[cid], ...dec, updatedAt: new Date().toISOString() };
    decisionsDoc.calibrationHistory.push({ at: new Date().toISOString(), source: 'import', candidateId: cid, decision: dec.decision });
    mutated = true;
  }
}

for (const expr of args.setDecisions) {
  const [cid, rawDec, ...noteParts] = expr.split(/[:=]/);
  const decType = String(rawDec || '').trim().toUpperCase();
  if (!Object.values(REVIEW_DECISION_TYPES).includes(decType)) {
    console.error(`Invalid decision "${rawDec}". Valid: ${Object.values(REVIEW_DECISION_TYPES).join(', ')}`);
    process.exit(1);
  }
  const entry = verifiedById.get(cid);
  decisionsDoc.decisions[cid] = {
    candidateId: cid,
    subjectId: entry?.subject?.id || null,
    decision: decType,
    note: noteParts.join(':').trim(),
    lockedPhotoSha256: entry?.technical?.sha256 || null,
    lockedCropFingerprint: entry?.technical?.cropProposal?.cropFingerprint || null,
    lockedAttribution: entry?.rights?.record?.requiredAttribution || null,
    decidedAt: new Date().toISOString(),
  };
  decisionsDoc.calibrationHistory.push({
    at: new Date().toISOString(),
    source: 'cli',
    candidateId: cid,
    decision: decType,
    automatedVisionScore: entry?.vision?.totalScore ?? null,
  });
  mutated = true;
}

if (mutated) {
  decisionsDoc.updatedAt = new Date().toISOString();
  fs.writeFileSync(dirs.files.decisions, JSON.stringify(decisionsDoc, null, 2), 'utf8');
  console.log(`Saved updated developer decisions -> ${dirs.files.decisions}`);
  await runCountyGenerationPipeline({
    state: args.state,
    county: countyRecord.name,
    resume: true,
    noVision: true, // Re-optimize collection using cached Vision evaluations (0 new API calls)
    outDir: args.outDir,
    reconsiderIds: args.reconsider,
  });
}

const selectedDoc = JSON.parse(fs.readFileSync(dirs.files.selected, 'utf8'));
const readiness = selectedDoc.productionReadiness;
console.log(`\n=== Stage G1.5 Photography Review: ${selectedDoc.county}, ${selectedDoc.state} (${selectedDoc.selectedCount} PHOTO_READY / ${readiness?.communityWantedCount ?? 0} COMMUNITY_WANTED / ${readiness?.blockedCount ?? 0} BLOCKED) ===`);
if (readiness) {
  console.log(`  Production Readiness: ${readiness.readinessStatus} (${readiness.photoCoveragePct}% coverage · needs ${readiness.photosStillNeededFor8of10} more photo(s) for 8/2 target)`);
}
for (const slot of selectedDoc.lineup) {
  const title = slot.displayTitle || slot.proposedSubject?.displayTitle || slot.selected?.subject?.name || 'NEEDS_LOCAL_PHOTO';
  const town = slot.displayTown || slot.proposedSubject?.town || slot.selected?.subject?.town || '—';
  const subjSc = slot.subjectScore?.totalScore != null ? `${slot.subjectScore.totalScore}/100` : '—';
  if (slot.selected) {
    const s = slot.selected;
    const score = s.vision?.totalScore != null ? `${s.vision.totalScore}/100` : 'Approved';
    const geoLvl = s.geography?.verificationLevel || s.geography?.status;
    console.log(
      `  Lv ${String(slot.position).padStart(2)} [${slot.difficulty.padEnd(10)} | ${slot.intendedBoardSize}] ${title} (${town}) — Subj ${subjSc} | Photo ${score} | ${geoLvl} | ${slot.contentStatus} | ${slot.mosaicBrief?.briefType || 'PHOTO_REFERENCE'}`,
    );
  } else {
    console.log(
      `  Lv ${String(slot.position).padStart(2)} [${slot.difficulty.padEnd(10)} | ${slot.intendedBoardSize}] ${title} (${town}) — Subj ${subjSc} | Photo Unavailable | ${slot.contentStatus || slot.status} | ${slot.mosaicBrief?.briefType || 'NONE'}`,
    );
  }
}
console.log(`\nOffline HTML Review Report: ${dirs.files.reviewHtml}`);
console.log(`Portable HTML Report:       ${dirs.files.portableHtml}`);
console.log(`G1.5 Contact Sheet (JPG):   ${dirs.files.g15ContactSheet}`);
console.log(`Photography Requests:       ${dirs.files.requestsMd}`);
console.log(`Review Decisions Manifest:  ${dirs.files.decisions}`);
