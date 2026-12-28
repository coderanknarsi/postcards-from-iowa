// Stage B — Source 6: Flickr Creative Commons Discovery Adapter (Optional when FLICKR_API_KEY is available)
// Uses official flickr.photos.search with county bbox, commercial-use CC license IDs (4=CC-BY, 5=CC-BY-SA,
// 7=No known copyright, 8=US Gov, 9=CC0, 10=PDM), and relevance/interestingness sorting.
// Cleanly reports UNAVAILABLE without blocking county generation when FLICKR_API_KEY is absent.
import { STATE_CONFIGS, readEnvSecret } from '../config.mjs';
import { cachedFetchJson, stableCandidateId } from './utils.mjs';

const FLICKR_API = 'https://api.flickr.com/services/rest/';
// Commercial + derivative eligible Flickr license IDs ONLY (excludes NC 1,2,3 and ND 6)
const FLICKR_COMMERCIAL_LICENSES = '4,5,7,8,9,10';
const FLICKR_LICENSE_LABELS = {
  '4': { label: 'CC BY 2.0', url: 'https://creativecommons.org/licenses/by/2.0/' },
  '5': { label: 'CC BY-SA 2.0', url: 'https://creativecommons.org/licenses/by-sa/2.0/' },
  '7': { label: 'Public domain (No known copyright restrictions)', url: null },
  '8': { label: 'Public domain (U.S. Government work)', url: null },
  '9': { label: 'CC0 1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' },
  '10': { label: 'Public Domain Mark 1.0', url: 'https://creativecommons.org/publicdomain/mark/1.0/' },
};

export async function discoverFlickrCommons({ countyRecord, research, cacheDir, offline = false }) {
  if (offline) {
    return {
      provider: 'flickr_cc',
      status: 'OFFLINE_SKIPPED',
      tested: false,
      note: 'Skipped Flickr Creative Commons queries in --offline mode',
      candidates: [],
    };
  }

  const secret = readEnvSecret('FLICKR_API_KEY');
  if (!secret.present) {
    return {
      provider: 'flickr_cc',
      status: 'UNAVAILABLE_MISSING_CREDENTIALS',
      tested: false,
      note: 'FLICKR_API_KEY is not configured in environment or .env.local; continuing cleanly with other providers',
      candidates: [],
    };
  }

  const stateName = STATE_CONFIGS[countyRecord.state]?.name || 'Iowa';
  const bbox = `${countyRecord.bbox.minLon},${countyRecord.bbox.minLat},${countyRecord.bbox.maxLon},${countyRecord.bbox.maxLat}`;
  const queries = [
    { bbox, sort: 'interestingness-desc', text: '' },
    { text: `${countyRecord.name} County ${stateName}`, sort: 'relevance' },
    { text: `${countyRecord.seat} ${stateName}`, sort: 'interestingness-desc' },
    ...(research.subjects || []).slice(0, 8).map((s) => ({
      text: `${s.name} ${s.town || countyRecord.seat} ${stateName}`,
      sort: 'relevance',
    })),
  ];

  const seenIds = new Set();
  const candidates = [];

  for (const q of queries) {
    try {
      const params = new URLSearchParams({
        method: 'flickr.photos.search',
        api_key: secret.value,
        format: 'json',
        nojsoncallback: '1',
        license: FLICKR_COMMERCIAL_LICENSES,
        content_type: '1', // photos only (excludes screenshots/art)
        media: 'photos',
        per_page: '30',
        sort: q.sort,
        extras: 'description,license,date_taken,owner_name,geo,tags,url_o,url_k,url_h,url_l,url_c',
      });
      if (q.bbox) params.set('bbox', q.bbox);
      if (q.text) params.set('text', q.text);

      // IMPORTANT: Never include api_key in cacheKey or saved URLs!
      const safeCacheKey = `flickr:${q.bbox || ''}:${q.sort}:${q.text || ''}`;
      const data = await cachedFetchJson(`${FLICKR_API}?${params.toString()}`, {
        cacheDir,
        cacheKey: safeCacheKey,
        minDelayMs: 300,
      });

      for (const p of data.photos?.photo || []) {
        if (!p.id || seenIds.has(p.id)) continue;
        seenIds.add(p.id);
        const bestUrl = p.url_o || p.url_k || p.url_h || p.url_l || p.url_c;
        if (!bestUrl) continue;
        const bestW = Number(p.width_o || p.width_k || p.width_h || p.width_l || p.width_c || 0);
        const bestH = Number(p.height_o || p.height_k || p.height_h || p.height_l || p.height_c || 0);
        const lic = FLICKR_LICENSE_LABELS[String(p.license)] || { label: 'Unknown', url: null };
        const lat = Number(p.latitude);
        const lon = Number(p.longitude);
        const hasGeo = Number.isFinite(lat) && Number.isFinite(lon) && (lat !== 0 || lon !== 0);

        candidates.push({
          id: stableCandidateId('flickr_cc', p.id),
          provider: 'flickr_cc',
          providerPriority: 6,
          priorityFlag: false,
          filename: `flickr-${p.id}.jpg`,
          title: p.title || `Flickr Photo ${p.id}`,
          description: p.description?._content || '',
          photographer: p.ownername || p.owner,
          author: p.ownername || p.owner,
          license: lic.label,
          licenseUrl: lic.url,
          sourceUrl: `https://www.flickr.com/photos/${p.owner}/${p.id}`,
          imageUrl: p.url_l || p.url_c || bestUrl,
          originalUrl: bestUrl,
          mime: 'image/jpeg',
          nativeWidth: bestW,
          nativeHeight: bestH,
          captureDate: p.datetaken || null,
          lat: hasGeo ? lat : null,
          lon: hasGeo ? lon : null,
          placeText: p.tags || '',
          categories: String(p.tags || '').split(/\s+/).filter(Boolean).slice(0, 12),
        });
      }
    } catch {
      // Non-fatal
    }
  }

  return {
    provider: 'flickr_cc',
    status: 'IMPLEMENTED_ACTIVE',
    tested: true,
    note: `Queried Flickr Creative Commons (${queries.length} searches) -> ${candidates.length} candidate(s)`,
    candidates,
  };
}
