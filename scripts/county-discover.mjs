// CLI Entry Point: npm run county:discover -- --state IA --county Clay [--resume] [--no-vision] [--offline]
import fs from 'node:fs';
import { parseCliArgs } from './county-generation/config.mjs';
import { runCountyGenerationPipeline } from './county-generation/pipeline.mjs';

const args = parseCliArgs();
if (!args.county) {
  console.error('Usage: npm run county:discover -- --state IA --county <CountyName> [--resume] [--no-vision] [--import-scores file.json]');
  process.exit(1);
}

let importedScoresMap = null;
if (args.importScores) {
  const raw = JSON.parse(fs.readFileSync(args.importScores, 'utf8'));
  importedScoresMap = raw.scores || raw;
}

console.log(`\n=== Stage G1.5 County Research, Photography Recovery & Subject Intelligence: ${args.county} (${args.state}) ===`);
if (args.resume) console.log('  Mode: --resume (reusing cached checkpoints & completed Vision evaluations)');
if (args.refreshProviders?.length) console.log(`  Refreshing providers: ${args.refreshProviders.join(', ')}`);
if (importedScoresMap) console.log(`  Imported reviewed Vision scores: ${Object.keys(importedScoresMap).length} candidate(s)`);

const result = await runCountyGenerationPipeline({
  state: args.state,
  county: args.county,
  resume: args.resume,
  noVision: args.noVision,
  offline: args.offline,
  maxVision: args.maxVision,
  outDir: args.outDir,
  refreshProviders: args.refreshProviders,
  importedScoresMap,
  reconsiderIds: args.reconsider,
});

const readiness = result.collectionResult.productionReadiness;
console.log(`\nDiscovery & Evaluation Complete for ${result.countyRecord.label}, ${result.countyRecord.state} (FIPS ${result.countyRecord.fips}):`);
console.log(`  Subjects researched:       ${result.research.subjects.length}`);
console.log(`  Candidates discovered:     ${result.providerTable.reduce((a, r) => a + r.found, 0)}`);
console.log(`  Verified & tech-eligible:  ${result.verifiedEntries.length}`);
console.log(`  Rejected candidates:       ${result.rejectedEntries.length}`);
console.log(`  Permission-needed leads:   ${result.permissionLeads.length}`);
console.log(`  Vision model:              ${result.visionSummary.availability.model || 'Unavailable'} (${result.visionSummary.availability.reason})`);
console.log(`  Live Vision API requests:  ${result.visionSummary.ledger.liveRequestsConsumed} / ${result.visionSummary.ledger.maxLiveRequests} (cache hits: ${result.visionSummary.ledger.cacheHits})`);
console.log(`  Proposed County Lineup:    ${result.collectionResult.selectedCount} PHOTO_READY / ${readiness?.communityWantedCount ?? 0} COMMUNITY_WANTED / ${readiness?.blockedCount ?? 0} BLOCKED`);
if (readiness) {
  console.log(`  Production Readiness:      ${readiness.readinessStatus} (${readiness.photoCoveragePct}% photo coverage; needs ${readiness.photosStillNeededFor8of10} more photo(s) for 8/2 target)`);
}
console.log(`  HTML Visual Review Report: ${result.dirs.files.reviewHtml}`);
console.log(`  Portable HTML Report:      ${result.dirs.files.portableHtml}`);
console.log(`  G1.5 Contact Sheet (JPG):  ${result.dirs.files.g15ContactSheet}`);
