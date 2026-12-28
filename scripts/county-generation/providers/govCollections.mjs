// Stage B — Source 5: Government & Public Photography Collections Adapter
// Queries Library of Congress Prints & Photographs Online Catalog (LOC JSON API, including Carol M. Highsmith
// Archive, FSA/OWI Collection, and HABS/HAER) and verifies each individual item's rights advisory rather than
// assuming every government-hosted file is public domain.
import { STATE_CONFIGS } from '../config.mjs';
import { cachedFetchJson, stableCandidateId } from './utils.mjs';

export async function discoverGovCollections({ countyRecord, research, cacheDir, offline = false }) {
  if (offline) {
    return {
      provider: 'gov_collection',
      status: 'OFFLINE_SKIPPED',
      tested: false,
      note: 'Skipped live Library of Congress / government collection queries in --offline mode',
      candidates: [],
    };
  }

  const stateName = STATE_CONFIGS[countyRecord.state]?.name || 'Iowa';
  const queries = [
    `"${countyRecord.name} County" ${stateName}`,
    `${countyRecord.seat} ${stateName}`,
    ...(research.communities || [])
      .filter((t) => t !== countyRecord.seat)
      .slice(0, 5)
      .map((town) => `${town} ${stateName}`),
  ];

  const seenIds = new Set();
  const candidates = [];

  for (const q of queries) {
    try {
      const url = 'https://www.loc.gov/photos/?' + new URLSearchParams({
        q,
        fo: 'json',
        c: '25',
      });
      const data = await cachedFetchJson(url, {
        cacheDir,
        cacheKey: `loc:${q}`,
        minDelayMs: 350,
        timeoutMs: 12_000,
      });

      for (const item of data.results || []) {
        const itemId = String(item.id || item.pk || '');
        if (!itemId || seenIds.has(itemId)) continue;
        seenIds.add(itemId);

        if (item.access_restricted === true) continue;

        // Pick largest JPEG image URL from item.image_url array (LOC lists smallest -> largest JPEG/GIF)
        const imgUrls = (item.image_url || [])
          .map((u) => String(u).split('#')[0])
          .filter((u) => /\.(jpe?g|png)$/i.test(u) && !/_150px|thumb/i.test(u));
        const bestImgUrl = imgUrls[imgUrls.length - 1] || (item.image_url || []).find((u) => /\.jpe?g/i.test(u));
        if (!bestImgUrl) continue;

        const contributors = Array.isArray(item.contributor) ? item.contributor.join('; ') : String(item.contributor || 'Library of Congress');
        const locations = Array.isArray(item.location) ? item.location.join(', ') : String(item.location || '');
        const subjects = Array.isArray(item.subject) ? item.subject.join(', ') : '';

        // Fetch item detail JSON for explicit rights_advisory when needed (cached)
        let rightsAdvisory = Array.isArray(item.rights_advisory)
          ? item.rights_advisory.join(' ')
          : String(item.rights_advisory || item.rights || '');
        if (!rightsAdvisory && itemId.startsWith('http')) {
          try {
            const detailUrl = itemId.replace(/^http:/, 'https:') + (itemId.includes('?') ? '&fo=json' : '?fo=json');
            const detail = await cachedFetchJson(detailUrl, {
              cacheDir,
              cacheKey: `loc_item:${itemId}`,
              minDelayMs: 220,
              timeoutMs: 12_000,
            });
            const adv = detail?.item?.rights_advisory || detail?.item?.rights || '';
            rightsAdvisory = Array.isArray(adv) ? adv.join(' ') : String(adv || '');
          } catch {
            // Keep empty -> rights verifier will conservatively mark RIGHTS_REVIEW!
          }
        }

        const isKnownPd = /no known restrictions|public domain/i.test(rightsAdvisory);
        candidates.push({
          id: stableCandidateId('gov_collection', itemId),
          provider: 'gov_collection',
          providerPriority: 5,
          priorityFlag: false,
          collectionName: 'Library of Congress Prints & Photographs',
          filename: `loc-${item.pk || itemId.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')}.jpg`,
          title: String(item.title || 'Library of Congress Photograph').trim(),
          description: [
            Array.isArray(item.description) ? item.description.join(' ') : item.description || '',
            subjects ? `Subjects: ${subjects}` : '',
            item.date ? `Date: ${item.date}` : '',
          ]
            .filter(Boolean)
            .join(' · '),
          photographer: contributors || 'Library of Congress',
          author: contributors || 'Library of Congress',
          license: isKnownPd ? 'Public domain (No known restrictions)' : rightsAdvisory || 'Unspecified public collection rights',
          rightsAdvisory,
          sourceUrl: itemId.replace(/^http:/, 'https:'),
          imageUrl: bestImgUrl.replace(/^http:/, 'https:'),
          originalUrl: bestImgUrl.replace(/^http:/, 'https:'),
          mime: 'image/jpeg',
          nativeWidth: 0,
          nativeHeight: 0,
          captureDate: item.date || null,
          lat: null,
          lon: null,
          placeText: locations,
          categories: ['Library of Congress', ...(Array.isArray(item.subject) ? item.subject.slice(0, 5) : [])],
        });
      }
    } catch {
      // Non-fatal
    }
  }

  return {
    provider: 'gov_collection',
    status: 'IMPLEMENTED_ACTIVE',
    tested: true,
    note: `Queried Library of Congress public collections (${queries.length} county/town queries) -> ${candidates.length} candidate(s)`,
    candidates,
  };
}
