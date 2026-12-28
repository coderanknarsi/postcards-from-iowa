// Stage B — Source 3: Wikimedia Commons Discovery Adapter
// Reuses & strengthens scripts/commons.mjs license/extmetadata patterns while NEVER writing to
// public/postcards/ or src/photo-credits.json and NEVER auto-picking search result #1.
// Combines: (1) recursive county/city/NRHP category traversal, (2) multi-point county geosearch,
// and (3) geographically anchored subject search queries.
import { STATE_CONFIGS } from '../config.mjs';
import { cachedFetchJson, stableCandidateId, stripHtml } from './utils.mjs';

const COMMONS_API = 'https://commons.wikimedia.org/w/api.php';

export async function discoverWikimediaCommons({ countyRecord, research, cacheDir, offline = false }) {
  if (offline) {
    return {
      provider: 'wikimedia_commons',
      status: 'OFFLINE_SKIPPED',
      tested: false,
      note: 'Skipped live Wikimedia Commons queries in --offline mode',
      candidates: [],
    };
  }

  const stateName = STATE_CONFIGS[countyRecord.state]?.name || 'Iowa';
  const discoveredTitles = new Map(); // title -> Set<discoveryReason>
  const recordTitle = (title, reason, hintSubjectId = null, geoCoord = null) => {
    if (!title || !title.startsWith('File:')) return;
    if (!discoveredTitles.has(title)) {
      discoveredTitles.set(title, { reasons: new Set(), hintSubjectIds: new Set(), geoCoord: null });
    }
    const entry = discoveredTitles.get(title);
    entry.reasons.add(reason);
    if (hintSubjectId) entry.hintSubjectIds.add(hintSubjectId);
    if (geoCoord && !entry.geoCoord) entry.geoCoord = geoCoord;
  };

  // 1. Recursive county & community category tree traversal (depth <= 3, excluding map/plot categories)
  const rootCategories = [
    `Category:${countyRecord.name} County, ${stateName}`,
    `Category:National Register of Historic Places in ${countyRecord.name} County, ${stateName}`,
    ...(research.communities || []).slice(0, 8).map((town) => `Category:${town}, ${stateName}`),
  ];

  const visitedCats = new Set();
  async function crawlCategory(catTitle, depth) {
    if (depth > 3 || visitedCats.has(catTitle) || visitedCats.size >= 45) return;
    visitedCats.add(catTitle);
    try {
      const url = `${COMMONS_API}?` + new URLSearchParams({
        format: 'json',
        origin: '*',
        action: 'query',
        list: 'categorymembers',
        cmtitle: catTitle,
        cmtype: 'subcat|file',
        cmlimit: '200',
      });
      const data = await cachedFetchJson(url, { cacheDir, cacheKey: `wm_cat:${catTitle}`, minDelayMs: 180 });
      for (const m of data.query?.categorymembers || []) {
        if (m.title?.startsWith('File:')) {
          recordTitle(m.title, `category:${catTitle}`);
        } else if (
          m.title?.startsWith('Category:') &&
          !/maps|locator|age pyramid|sanborn|births|deaths|people of|politicians/i.test(m.title)
        ) {
          await crawlCategory(m.title, depth + 1);
        }
      }
    } catch {
      // Non-fatal if a specific category doesn't exist
    }
  }

  for (const rootCat of rootCategories) {
    await crawlCategory(rootCat, 0);
  }

  // 2. Geographically constrained Commons geosearch across county seat + outer towns + subject coordinates
  const geoPoints = [];
  const seenGrid = new Set();
  const addGeoPoint = (label, lat, lon, subjectId = null) => {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
    if (seenGrid.has(key)) return;
    seenGrid.add(key);
    geoPoints.push({ label, lat, lon, subjectId });
  };

  addGeoPoint(countyRecord.seat || countyRecord.name, countyRecord.centLat, countyRecord.centLon);
  // G1.5: Add evenly spaced 3x3 county-grid geosearch points across official county bbox to cover outer towns & parks
  if (countyRecord.bbox) {
    const { minLat, maxLat, minLon, maxLon } = countyRecord.bbox;
    for (const fy of [0.22, 0.5, 0.78]) {
      for (const fx of [0.22, 0.5, 0.78]) {
        const gLat = minLat + (maxLat - minLat) * fy;
        const gLon = minLon + (maxLon - minLon) * fx;
        addGeoPoint(`grid-${fy.toFixed(2)}-${fx.toFixed(2)}`, gLat, gLon);
      }
    }
  }
  for (const subj of research.subjects || []) {
    if (Number.isFinite(subj.lat) && Number.isFinite(subj.lon)) {
      addGeoPoint(subj.name, subj.lat, subj.lon, subj.id);
    }
  }

  for (const pt of geoPoints.slice(0, 24)) {
    try {
      const url = `${COMMONS_API}?` + new URLSearchParams({
        format: 'json',
        origin: '*',
        action: 'query',
        list: 'geosearch',
        gscoord: `${pt.lat}|${pt.lon}`,
        gsradius: '10000',
        gsnamespace: '6',
        gslimit: '80',
      });
      const data = await cachedFetchJson(url, {
        cacheDir,
        cacheKey: `wm_geo:${pt.lat.toFixed(3)},${pt.lon.toFixed(3)}`,
        minDelayMs: 180,
      });
      for (const item of data.query?.geosearch || []) {
        recordTitle(item.title, `geosearch:${pt.label}`, pt.subjectId, {
          lat: Number(item.lat),
          lon: Number(item.lon),
        });
      }
    } catch {
      // Continue with remaining points
    }
  }

  // 3. Targeted geographically anchored CirrusSearch queries per subject (capped cleanly for budget/speed)
  const executedQueries = new Set();
  const countyQueries = [
    `"${countyRecord.name} County, ${stateName}"`,
    `"${countyRecord.seat}, ${stateName}"`,
    `"${countyRecord.name} County Fair" "${countyRecord.seat}"`,
    `${countyRecord.name} County Fair ${stateName}`,
    `${countyRecord.seat} Municipal Airport ${stateName}`,
    `"${countyRecord.name} County" "US Fish and Wildlife" ${stateName}`,
    `Fortepan "${countyRecord.seat}" ${stateName}`,
    `Fortepan "${countyRecord.name} County" ${stateName}`,
    ...(research.communities || [])
      .filter((t) => t && t !== countyRecord.seat)
      .slice(0, 6)
      .map((town) => `"${town}" ${stateName}`),
  ];
  for (const subj of research.subjects || []) {
    for (const q of (subj.searchQueries || []).slice(0, 2)) {
      countyQueries.push({ q, subjectId: subj.id });
    }
  }

  for (const entry of countyQueries.slice(0, 85)) {
    const q = typeof entry === 'string' ? entry : entry.q;
    const subjId = typeof entry === 'string' ? null : entry.subjectId;
    if (!q || executedQueries.has(q)) continue;
    executedQueries.add(q);
    try {
      const url = `${COMMONS_API}?` + new URLSearchParams({
        format: 'json',
        origin: '*',
        action: 'query',
        list: 'search',
        srnamespace: '6',
        srlimit: '20',
        srsearch: q,
      });
      const data = await cachedFetchJson(url, { cacheDir, cacheKey: `wm_sr:${q}`, minDelayMs: 160 });
      for (const hit of data.query?.search || []) {
        recordTitle(hit.title, `query:${q}`, subjId);
      }
    } catch {
      // Continue on transient search error
    }
  }

  // 4. Hydrate imageinfo, extmetadata, categories, and coordinates in batches of 35 titles
  const allTitles = [...discoveredTitles.keys()];
  const candidates = [];

  for (let i = 0; i < allTitles.length; i += 35) {
    const batch = allTitles.slice(i, i + 35);
    try {
      const url = `${COMMONS_API}?` + new URLSearchParams({
        format: 'json',
        origin: '*',
        action: 'query',
        titles: batch.join('|'),
        prop: 'imageinfo|categories|coordinates',
        cllimit: 'max',
        colimit: 'max',
        iiprop: 'extmetadata|size|url|mime|sha1',
        iiurlwidth: '1280',
      });
      const data = await cachedFetchJson(url, {
        cacheDir,
        cacheKey: `wm_info:${batch.join('|')}`,
        minDelayMs: 200,
      });

      for (const page of Object.values(data.query?.pages || {})) {
        const info = page?.imageinfo?.[0];
        if (!info || !page.title) continue;
        const meta = info.extmetadata || {};
        const disc = discoveredTitles.get(page.title);

        const coordFromProp = page.coordinates?.[0];
        const gpsLatMeta = Number(meta.GPSLatitude?.value);
        const gpsLonMeta = Number(meta.GPSLongitude?.value);
        const lat = Number.isFinite(coordFromProp?.lat)
          ? Number(coordFromProp.lat)
          : Number.isFinite(gpsLatMeta)
            ? gpsLatMeta
            : disc?.geoCoord?.lat ?? null;
        const lon = Number.isFinite(coordFromProp?.lon)
          ? Number(coordFromProp.lon)
          : Number.isFinite(gpsLonMeta)
            ? gpsLonMeta
            : disc?.geoCoord?.lon ?? null;

        const categories = (page.categories || []).map((c) => String(c.title || '').replace(/^Category:/, ''));
        const description = [
          stripHtml(meta.ImageDescription?.value),
          stripHtml(meta.ObjectName?.value),
        ]
          .filter(Boolean)
          .join(' — ');
        const artist = stripHtml(meta.Artist?.value) || stripHtml(meta.Credit?.value) || 'Unknown author';
        const licenseShort = stripHtml(meta.LicenseShortName?.value) || stripHtml(meta.UsageTerms?.value) || 'Unknown';

        candidates.push({
          id: stableCandidateId('wikimedia_commons', page.title),
          provider: 'wikimedia_commons',
          providerPriority: 3,
          priorityFlag: false,
          filename: page.title.replace(/^File:/, ''),
          title: page.title,
          description,
          photographer: artist,
          author: artist,
          license: licenseShort,
          licenseUrl: meta.LicenseUrl?.value || null,
          sourceUrl: info.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`,
          imageUrl: info.thumburl || info.url,
          originalUrl: info.url,
          mime: info.mime || '',
          nativeWidth: Number(info.width) || 0,
          nativeHeight: Number(info.height) || 0,
          sourceSha1: info.sha1 || null,
          captureDate: stripHtml(meta.DateTimeOriginal?.value) || stripHtml(meta.DateTime?.value) || null,
          lat,
          lon,
          placeText: categories.filter((c) => /iowa|county|spencer|peterson|everly|fair/i.test(c)).join(', '),
          categories,
          discoveryReasons: [...(disc?.reasons || [])],
          hintSubjectIds: [...(disc?.hintSubjectIds || [])],
        });
      }
    } catch {
      // Non-fatal batch error
    }
  }

  return {
    provider: 'wikimedia_commons',
    status: 'IMPLEMENTED_ACTIVE',
    tested: true,
    note: `Crawled ${visitedCats.size} Commons categories, ${Math.min(geoPoints.length, 14)} geosearch radii, and ${executedQueries.size} anchored queries -> ${candidates.length} file records`,
    candidates,
  };
}
