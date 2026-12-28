// Section 15 — Campaign-Wide Variety Reference Index Across All 99 Counties
// Read-only analysis of existing campaign levels, showcase categories, visual archetypes,
// dominant board colors, photograph SHA-256 fingerprints, and mosaic fingerprints.
// NEVER modifies live campaign files and NEVER spends Vision budget on existing levels.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { buildSync } from 'esbuild';
import { REPO_ROOT } from './config.mjs';

const ARCHETYPE_RULES = [
  { tag: 'courthouse', pattern: /\bcourthouse\b/i },
  { tag: 'covered_or_truss_bridge', pattern: /\bbridge\b|\bviaduct\b|\btrestle\b/i },
  { tag: 'red_barn', pattern: /\bbarn\b/i },
  { tag: 'tractor_or_machinery', pattern: /\btractor\b|\bmachinery\b|\bfarm equipment\b/i },
  { tag: 'bird_or_eagle', pattern: /\beagle\b|\bgoldfinch\b|\bpelican\b|\bblackbird\b|\bgrebe\b|\bbobolink\b|\bchickadee\b|\bnuthatch\b/i },
  { tag: 'mammal_wildlife', pattern: /\bdeer\b|\botter\b|\bsquirrel\b|\bcalf\b|\bcattle\b|\bswine\b|\bpig\b|\bgoat\b/i },
  { tag: 'water_tower_or_elevator', pattern: /\bwater tower\b|\belevator\b|\bmill\b|\bshot tower\b|\bcampanile\b/i },
  { tag: 'lake_or_river_scenic', pattern: /\blake\b|\briver\b|\bslough\b|\bpond\b|\bstream\b/i },
  { tag: 'prairie_or_forest', pattern: /\bprairie\b|\barboretum\b|\bforest\b|\bsavanna\b|\bgarden\b/i },
  { tag: 'fair_or_festival', pattern: /\bfair\b|\bfestival\b|\bclassic\b|\bnationals\b|\btulip time\b|\bfish days\b|\bpufferbilly\b|\bflagfest\b/i },
  { tag: 'historic_house_or_cabin', pattern: /\bhouse\b|\bcabin\b|\bblockhouse\b|\bschool\b|\blibrary\b|\bchurch\b|\bbasilica\b/i },
  { tag: 'wind_energy', pattern: /\bwind\b|\bturbine\b/i },
];

export function classifySubjectArchetype(text) {
  const s = String(text || '');
  for (const rule of ARCHETYPE_RULES) {
    if (rule.pattern.test(s)) return rule.tag;
  }
  return 'distinct_local_feature';
}

function inferSeasonFromText(text) {
  const s = String(text || '').toLowerCase();
  if (/winter|snow|ice|december|january|february/.test(s)) return 'winter';
  if (/autumn|fall|october|september|harvest/.test(s)) return 'autumn';
  if (/spring|tulip|may|april|bloom/.test(s)) return 'spring';
  if (/summer|july|august|june|sailing/.test(s)) return 'summer';
  return 'unknown';
}

/**
 * Builds or loads the lightweight read-only reference index of the existing 100 campaign levels.
 */
export function buildCampaignVarietyIndex({ cacheOutPath = null } = {}) {
  const outPath =
    cacheOutPath || path.join(REPO_ROOT, 'reports', 'county-generation', 'campaign-variety-index.json');

  // Bundle levels.ts + countyShowcase.ts in memory via esbuild (0 disk edits to src/)
  const entryCode = `
    import { LEVELS } from './src/levels.ts';
    import { STOP_CATEGORIES } from './src/countyShowcase.ts';
    export { LEVELS, STOP_CATEGORIES };
  `;
  const built = buildSync({
    stdin: {
      contents: entryCode,
      resolveDir: REPO_ROOT,
      sourcefile: 'g1-index-entry.ts',
      loader: 'ts',
    },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    logLevel: 'silent',
  });

  const dataUrl = `data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString('base64')}`;
  return import(dataUrl).then(({ LEVELS, STOP_CATEGORIES }) => {
    const archetypeCounts = {};
    const photoShaToKeys = {};
    const entries = LEVELS.map((lvl) => {
      const photoRel = lvl.photo ? path.join(REPO_ROOT, 'public', lvl.photo) : null;
      const photoSha256 =
        photoRel && fs.existsSync(photoRel)
          ? crypto.createHash('sha256').update(fs.readFileSync(photoRel)).digest('hex').toUpperCase()
          : null;
      if (photoSha256) {
        photoShaToKeys[photoSha256] = photoShaToKeys[photoSha256] || [];
        photoShaToKeys[photoSha256].push(lvl.key);
      }

      const mosaicSha256 = crypto
        .createHash('sha256')
        .update(JSON.stringify({ board: lvl.board, palette: lvl.palette }))
        .digest('hex')
        .slice(0, 16)
        .toUpperCase();

      const archetype = classifySubjectArchetype(`${lvl.name} ${lvl.history || ''}`);
      archetypeCounts[archetype] = (archetypeCounts[archetype] || 0) + 1;

      const dominantColors = Object.values(lvl.palette || {}).slice(0, 5);
      const category = STOP_CATEGORIES[lvl.key] || 'landmark';

      return {
        id: lvl.id,
        key: lvl.key,
        county: lvl.county,
        name: lvl.name,
        location: lvl.location,
        category,
        archetype,
        season: inferSeasonFromText(`${lvl.name} ${lvl.history || ''}`),
        dominantColors,
        photoPath: lvl.photo || null,
        photoSha256,
        mosaicFingerprint: mosaicSha256,
        similarityWarnings: [],
      };
    });

    for (const item of entries) {
      if (item.photoSha256 && photoShaToKeys[item.photoSha256]?.length > 1) {
        item.similarityWarnings.push(
          `Shares identical reveal photograph file with ${photoShaToKeys[item.photoSha256].filter((k) => k !== item.key).join(', ')}`,
        );
      }
      if ((archetypeCounts[item.archetype] || 0) >= 8 && item.archetype !== 'distinct_local_feature') {
        item.similarityWarnings.push(
          `Archetype "${item.archetype}" already appears ${archetypeCounts[item.archetype]} times across campaign`,
        );
      }
    }

    const indexDoc = {
      generatedAt: new Date().toISOString(),
      totalIndexedLevels: entries.length,
      archetypeCounts,
      entries,
    };

    if (outPath) {
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, JSON.stringify(indexDoc, null, 2), 'utf8');
    }
    return indexDoc;
  });
}

/**
 * Computes a soft variety adjustment (-6..+2 points) based on campaign-wide archetype saturation
 * and blocks exact reuse of an existing campaign photograph SHA-256.
 */
export function evaluateCampaignVarietyImpact(subject, photoSha256, campaignIndex) {
  if (!campaignIndex) return { exactCampaignPhotoReuse: false, varietyAdjustment: 0, warnings: [] };
  const exactMatch = (campaignIndex.entries || []).find(
    (e) => photoSha256 && e.photoSha256 && e.photoSha256 === photoSha256,
  );
  if (exactMatch) {
    return {
      exactCampaignPhotoReuse: true,
      varietyAdjustment: -100,
      warnings: [`Exact photograph already used in live campaign level ${exactMatch.key} (${exactMatch.name})`],
    };
  }

  const archetype = classifySubjectArchetype(`${subject?.name || ''} ${subject?.mosaicSubject || ''}`);
  const count = campaignIndex.archetypeCounts?.[archetype] || 0;
  const warnings = [];
  let adj = 0;

  if (archetype === 'courthouse' && count >= 7) {
    adj = -3.5;
    warnings.push(`Campaign already includes ${count} county courthouses — include only if visually distinctive`);
  } else if (count >= 12 && archetype !== 'distinct_local_feature') {
    adj = -2.0;
    warnings.push(`Archetype "${archetype}" appears ${count} times across existing chapters`);
  } else if (count <= 2 || archetype === 'distinct_local_feature') {
    adj = 1.5;
  }

  return {
    exactCampaignPhotoReuse: false,
    archetype,
    existingCount: count,
    varietyAdjustment: adj,
    warnings,
  };
}
