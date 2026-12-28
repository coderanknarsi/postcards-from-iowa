// Stage B — Modular Multi-Source Photograph Discovery Orchestrator
// Runs all 8 photography providers in priority order with resumable per-provider checkpoints.
import fs from 'node:fs';
import { discoverLocalDeveloperPhotos } from './localDeveloper.mjs';
import { discoverCommunityPhotos } from './communityManifest.mjs';
import { discoverWikimediaCommons } from './wikimediaCommons.mjs';
import { discoverINaturalist } from './inaturalist.mjs';
import { discoverGovCollections } from './govCollections.mjs';
import { discoverOpenverseCC } from './openverse.mjs';
import { discoverFlickrCommons } from './flickrCommons.mjs';
import { discoverTourismLeads } from './tourismLeads.mjs';

export const PROVIDER_PIPELINE = [
  { key: 'local_developer', priority: 1, label: 'Local Developer Photography', fn: discoverLocalDeveloperPhotos },
  { key: 'community_manifest', priority: 2, label: 'Approved Community Photography', fn: discoverCommunityPhotos },
  { key: 'wikimedia_commons', priority: 3, label: 'Wikimedia Commons', fn: discoverWikimediaCommons },
  { key: 'inaturalist', priority: 4, label: 'iNaturalist', fn: discoverINaturalist },
  { key: 'gov_collection', priority: 5, label: 'Government & Public Collections (LOC)', fn: discoverGovCollections },
  { key: 'openverse_cc', priority: 5, label: 'Openverse Creative Commons (Flickr/PDM)', fn: discoverOpenverseCC },
  { key: 'flickr_cc', priority: 6, label: 'Flickr Creative Commons', fn: discoverFlickrCommons },
  { key: 'tourism_lead', priority: 7, label: 'Tourism & Local Photography Leads', fn: discoverTourismLeads },
];

export async function runMultiSourceDiscovery({
  countyRecord,
  research,
  dirs,
  resume = false,
  offline = false,
  customLocalDir = null,
  customCommunityManifest = null,
  providerOverrides = null,
  refreshProviders = [],
}) {
  const refreshSet = new Set(refreshProviders || []);
  let checkpoint = { completedProviders: {}, providerSummaries: [], candidatesByProvider: {} };
  if (resume && dirs?.files?.checkpoint && fs.existsSync(dirs.files.checkpoint)) {
    try {
      const saved = JSON.parse(fs.readFileSync(dirs.files.checkpoint, 'utf8'));
      if (saved.discovery) checkpoint = saved.discovery;
    } catch {
      // Fresh discovery checkpoint
    }
  }

  const pipeline = providerOverrides || PROVIDER_PIPELINE;
  const providerSummaries = [];
  const allCandidates = [];

  for (const entry of pipeline) {
    const t0 = Date.now();
    if (
      resume &&
      !refreshSet.has(entry.key) &&
      checkpoint.completedProviders[entry.key] &&
      Array.isArray(checkpoint.candidatesByProvider[entry.key])
    ) {
      const cachedCands = checkpoint.candidatesByProvider[entry.key];
      const cachedSummary = checkpoint.completedProviders[entry.key];
      providerSummaries.push({ ...cachedSummary, resumedFromCheckpoint: true });
      allCandidates.push(...cachedCands);
      continue;
    }

    try {
      const result = await entry.fn({
        countyRecord,
        research,
        cacheDir: dirs?.providerCacheDir || null,
        offline,
        customLocalDir,
        customManifestPath: customCommunityManifest,
      });
      const summary = {
        provider: entry.key,
        label: entry.label,
        priority: entry.priority,
        status: result.status,
        tested: Boolean(result.tested),
        candidatesFound: (result.candidates || []).length,
        note: result.note || '',
        durationMs: Date.now() - t0,
        resumedFromCheckpoint: false,
      };
      providerSummaries.push(summary);
      allCandidates.push(...(result.candidates || []));

      checkpoint.completedProviders[entry.key] = summary;
      checkpoint.candidatesByProvider[entry.key] = result.candidates || [];
      persistDiscoveryCheckpoint(dirs, checkpoint);
    } catch (err) {
      const failSummary = {
        provider: entry.key,
        label: entry.label,
        priority: entry.priority,
        status: 'PROVIDER_ERROR_CONTINUED',
        tested: true,
        candidatesFound: 0,
        note: `Provider error (continued safely): ${err.message}`,
        durationMs: Date.now() - t0,
        resumedFromCheckpoint: false,
      };
      providerSummaries.push(failSummary);
    }
  }

  return {
    providerSummaries,
    candidates: allCandidates,
  };
}

function persistDiscoveryCheckpoint(dirs, discoveryState) {
  if (!dirs?.files?.checkpoint) return;
  fs.mkdirSync(dirs.cacheDir, { recursive: true });
  let full = {};
  if (fs.existsSync(dirs.files.checkpoint)) {
    try {
      full = JSON.parse(fs.readFileSync(dirs.files.checkpoint, 'utf8'));
    } catch {
      full = {};
    }
  }
  full.discovery = discoveryState;
  full.updatedAt = new Date().toISOString();
  fs.writeFileSync(dirs.files.checkpoint, JSON.stringify(full, null, 2), 'utf8');
}
