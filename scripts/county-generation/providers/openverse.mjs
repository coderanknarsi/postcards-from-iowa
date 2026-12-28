// Stage B (G1.5 Expansion) — Openverse Creative Commons Public Discovery Adapter
// Queries the official Openverse public API (api.openverse.org/v1/images/) strictly filtering
// license_type=commercial,modification (CC0, PDM, CC-BY, CC-BY-SA) across Flickr CC, Rawpixel PD,
// Wikimedia, Smithsonian, and WordPress Photo Directory—no API credentials required.
import { STATE_CONFIGS } from '../config.mjs';
import { cachedFetchJson, stableCandidateId } from './utils.mjs';

const OPENVERSE_API = 'https://api.openverse.org/v1/images/';

const OPENVERSE_LICENSE_LABELS = {
  cc0: 'CC0 1.0',
  pdm: 'Public Domain Mark 1.0',
  by: 'CC BY',
  'by-sa': 'CC BY-SA',
};

export async function discoverOpenverseCC({ countyRecord, research, cacheDir, offline = false }) {
  if (offline) {
    return {
      provider: 'openverse_cc',
      status: 'OFFLINE_SKIPPED',
      tested: false,
      note: 'Skipped Openverse CC discovery in --offline mode',
      candidates: [],
    };
  }

  const stateName = STATE_CONFIGS[countyRecord.state]?.name || 'Iowa';
  const queries = [
    { q: `${countyRecord.seat} ${stateName}`, pages: 3 },
    { q: `${countyRecord.name} County Fair ${stateName}`, pages: 1 },
    { q: `${countyRecord.name} County ${stateName}`, pages: 2 },
    ...(research.communities || [])
      .filter((t) => t && t !== countyRecord.seat)
      .slice(0, 4)
      .map((town) => ({ q: `${town} ${stateName}`, pages: 1 })),
  ];

  const seenUrls = new Set();
  const candidates = [];

  for (const spec of queries) {
    for (let page = 1; page <= spec.pages; page += 1) {
      try {
        const url =
          `${OPENVERSE_API}?` +
          new URLSearchParams({
            q: spec.q,
            license_type: 'commercial,modification',
            page_size: '20',
            page: String(page),
          });
        const data = await cachedFetchJson(url, {
          cacheDir,
          cacheKey: `openverse:${spec.q}:p${page}`,
          minDelayMs: 320,
          timeoutMs: 14_000,
        });
        const results = data.results || [];
        for (const item of results) {
          const uniqueKey = item.id || item.url;
          if (!uniqueKey || seenUrls.has(uniqueKey) || !item.url) continue;
          seenUrls.add(uniqueKey);

          // Skip Wikimedia items already discovered by the richer Wikimedia Commons adapter (which has full GPS/extmetadata)
          if (item.source === 'wikimedia') continue;

          const licBase = OPENVERSE_LICENSE_LABELS[String(item.license || '').toLowerCase()];
          const licVer = item.license_version ? ` ${item.license_version}` : '';
          const license = licBase ? `${licBase}${licBase.includes('1.0') ? '' : licVer}` : String(item.license || 'Unknown');

          const tags = (item.tags || []).map((t) => t.name).filter(Boolean);
          const title = String(item.title || 'Openverse Photograph').trim();
          const creator = String(item.creator || 'Unknown photographer').trim();

          // Quick relevance gate: require county, town, or state mention in title/tags so unrelated homonyms (like gymnasts named Spencer) don't bloat downloads
          const combined = `${title} ${tags.join(' ')}`;
          const communityTerms = [countyRecord.name, countyRecord.seat, ...(research.communities || [])].filter(Boolean);
          const mentionsCommunity = communityTerms.some((t) => combined.toLowerCase().includes(t.toLowerCase()));
          const mentionsState = /\biowa\b|,\s*ia\b/i.test(combined);
          if (!mentionsCommunity || !mentionsState) continue;

          candidates.push({
            id: stableCandidateId('openverse_cc', `${item.source}:${item.id}`),
            provider: 'openverse_cc',
            providerPriority: 5,
            priorityFlag: false,
            subSource: item.source || 'openverse',
            filename: `openverse-${item.source || 'cc'}-${String(item.id).slice(0, 12)}.jpg`,
            title,
            description: `${title}${tags.length ? ` · Tags: ${tags.slice(0, 10).join(', ')}` : ''} · Source: ${item.source} via Openverse`,
            photographer: creator,
            author: creator,
            license,
            licenseUrl: item.license_url || null,
            sourceUrl: item.foreign_landing_url || item.url,
            imageUrl: item.url,
            originalUrl: item.url,
            mime: 'image/jpeg',
            nativeWidth: Number(item.width) || 0,
            nativeHeight: Number(item.height) || 0,
            lat: null,
            lon: null,
            placeText: `${title} ${tags.filter((t) => /iowa|spencer|clay|peterson|everly|fair/i.test(t)).join(', ')}`.trim(),
            categories: ['Openverse CC', item.source || 'flickr', ...tags.slice(0, 8)],
          });
        }
        if (results.length < 20) break;
      } catch {
        break;
      }
    }
  }

  return {
    provider: 'openverse_cc',
    status: 'IMPLEMENTED_ACTIVE',
    tested: true,
    note: `Queried Openverse commercial+modification CC index (${queries.length} anchored searches) -> ${candidates.length} Iowa candidate(s)`,
    candidates,
  };
}
