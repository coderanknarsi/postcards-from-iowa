// Stage D — Official County Geographic Verification Engine
// Uses official US Census Bureau TIGERweb EPSG:4326 county geometry cached at data/geo/ia-counties.geojson.
// NEVER uses simplified SVG display coordinates in src/iowa-map.json for GPS point-in-polygon checks.
import fs from 'node:fs';
import path from 'node:path';
import { HTTP_USER_AGENT, REPO_ROOT, STATE_CONFIGS, normalizeCountySlug } from './config.mjs';

export const GEO_STATUS = {
  VERIFIED: 'VERIFIED',
  NEEDS_LOCATION_REVIEW: 'NEEDS_LOCATION_REVIEW',
  WRONG_LOCATION: 'WRONG_LOCATION',
  WRONG_SUBJECT: 'WRONG_SUBJECT',
  WRONG_EVENT: 'WRONG_EVENT',
  INSUFFICIENT_EVIDENCE: 'INSUFFICIENT_EVIDENCE',
};

/**
 * Project G1.5 — Granular Geographic Verification Levels (Section 3).
 * Separates landmark-specific proof from county-wide proof and named-event proof
 * so county-verified wildlife or prairie photos never receive overstated landmark titles.
 */
export const GEO_VERIFICATION_LEVEL = {
  LANDMARK_VERIFIED: 'LANDMARK_VERIFIED',
  COUNTY_VERIFIED: 'COUNTY_VERIFIED',
  EVENT_VERIFIED: 'EVENT_VERIFIED',
  LOCATION_REVIEW_REQUIRED: 'LOCATION_REVIEW_REQUIRED',
  WRONG_LOCATION: 'WRONG_LOCATION',
};

// Known out-of-state and foreign geographic indicators that block Iowa acceptance when present in source metadata
const NON_IOWA_PLACES = [
  { pattern: /\bburgundy\b|\bcôte-d'or\b|\bbourgogne\b|\bfrance\b/i, label: 'France' },
  { pattern: /\byellowknife\b|\bnorthwest territories\b|\bontario\b|\bquebec\b|\balberta\b|\bbritish columbia\b|\bcanada\b/i, label: 'Canada' },
  { pattern: /\bnew glarus\b|\bgreen county,?\s*wisconsin\b|\bmadison,?\s*wi\b|\bjuneau county\b|\bnec?edah\b|\bwisconsin\b/i, label: 'Wisconsin' },
  { pattern: /\blake andes\b|\bsouth dakota\b/i, label: 'South Dakota' },
  { pattern: /\bnorth dakota\b/i, label: 'North Dakota' },
  { pattern: /\bminnesota\b/i, label: 'Minnesota' },
  { pattern: /\bmissouri\b|\bkansas city,?\s*mo\b|\bliberty,?\s*missouri\b/i, label: 'Missouri' },
  { pattern: /\bnebraska\b/i, label: 'Nebraska' },
  { pattern: /\billinois\b/i, label: 'Illinois' },
  { pattern: /\bindiana\b/i, label: 'Indiana' },
  { pattern: /\bkansas\b/i, label: 'Kansas' },
  { pattern: /\bflorida\b|\bgreen cove springs\b/i, label: 'Florida' },
  { pattern: /\btexas\b|\bcalifornia\b|\bcolorado\b|\balabama\b|\bgeorgia\b|\bnorth carolina\b|\bwest virginia\b|\bkentucky\b|\barkansas\b|\bmichigan\b|\bohi?o\b|\bpennsylvania\b|\bnew york\b|\bwashington,?\s*d\.?c\.?\b|\bbulgaria\b|\bpentagon\b/i, label: 'Outside Iowa' },
];

function roundCoords6(coords) {
  if (typeof coords[0] === 'number') {
    return [Number(coords[0].toFixed(6)), Number(coords[1].toFixed(6))];
  }
  return coords.map(roundCoords6);
}

export function pointInRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect =
      yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi || 1e-15) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function pointInPolygonRings(lon, lat, rings) {
  if (!Array.isArray(rings) || rings.length === 0) return false;
  if (!pointInRing(lon, lat, rings[0])) return false;
  for (let k = 1; k < rings.length; k += 1) {
    if (pointInRing(lon, lat, rings[k])) return false;
  }
  return true;
}

export function computeGeometryBbox(geometry) {
  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;
  const rings =
    geometry.type === 'Polygon'
      ? geometry.coordinates
      : geometry.type === 'MultiPolygon'
        ? geometry.coordinates.flat(1)
        : [];
  for (const ring of rings) {
    for (const pt of ring) {
      const lon = pt[0];
      const lat = pt[1];
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
  }
  return { minLon, minLat, maxLon, maxLat };
}

export function pointInGeometry(lon, lat, geometry, bbox = null) {
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || !geometry) return false;
  if (bbox && (lon < bbox.minLon || lon > bbox.maxLon || lat < bbox.minLat || lat > bbox.maxLat)) {
    return false;
  }
  if (geometry.type === 'Polygon') {
    return pointInPolygonRings(lon, lat, geometry.coordinates);
  }
  if (geometry.type === 'MultiPolygon') {
    return geometry.coordinates.some((poly) => pointInPolygonRings(lon, lat, poly));
  }
  return false;
}

export function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * Shortest approximate distance in kilometers from (lon, lat) to a county's outer boundary vertices/segments.
 */
export function distanceToGeometryKm(lon, lat, geometry) {
  if (pointInGeometry(lon, lat, geometry)) return 0;
  const rings =
    geometry.type === 'Polygon'
      ? geometry.coordinates
      : geometry.type === 'MultiPolygon'
        ? geometry.coordinates.flat(1)
        : [];
  let minKm = Infinity;
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i += 1) {
      const d = haversineKm(lat, lon, ring[i][1], ring[i][0]);
      if (d < minKm) minKm = d;
    }
  }
  return minKm;
}

/**
 * Validates the cached TIGERweb Iowa county GeoJSON per Section 8 requirements.
 */
export function validateIowaGeoJson(geoJson) {
  const errors = [];
  if (!geoJson || geoJson.type !== 'FeatureCollection' || !Array.isArray(geoJson.features)) {
    return { valid: false, errors: ['GeoJSON is not a valid FeatureCollection'] };
  }
  if (!geoJson.metadata?.source || !geoJson.metadata?.vintage) {
    errors.push('Missing boundary source or vintage metadata');
  }
  if (geoJson.features.length !== 99) {
    errors.push(`Expected 99 unique Iowa counties, found ${geoJson.features.length}`);
  }

  const fipsSet = new Set();
  const slugSet = new Set();
  for (const f of geoJson.features) {
    const p = f.properties ?? {};
    const geoid = String(p.GEOID ?? '');
    const basename = String(p.BASENAME ?? '').trim();
    if (!/^19\d{3}$/.test(geoid)) errors.push(`Invalid Iowa county FIPS: ${geoid}`);
    if (!basename) errors.push(`Missing county BASENAME for ${geoid}`);
    fipsSet.add(geoid);
    slugSet.add(normalizeCountySlug(basename));

    if (!f.geometry || (f.geometry.type !== 'Polygon' && f.geometry.type !== 'MultiPolygon')) {
      errors.push(`Invalid geometry type for ${basename}: ${f.geometry?.type}`);
      continue;
    }
    const rings =
      f.geometry.type === 'Polygon' ? f.geometry.coordinates : f.geometry.coordinates.flat(1);
    for (const ring of rings) {
      if (!Array.isArray(ring) || ring.length < 4) {
        errors.push(`Degenerate ring in ${basename}`);
        continue;
      }
      for (const coord of ring) {
        const [lon, lat] = coord;
        if (!Number.isFinite(lon) || !Number.isFinite(lat) || lon < -97.0 || lon > -89.8 || lat < 40.2 || lat > 43.7) {
          errors.push(`Out-of-bounds [lon, lat] in ${basename}: [${lon}, ${lat}]`);
          break;
        }
      }
    }
  }

  if (fipsSet.size !== 99) errors.push(`Expected 99 unique FIPS codes, got ${fipsSet.size}`);
  if (slugSet.size !== 99) errors.push(`Expected 99 unique county names, got ${slugSet.size}`);

  const clay = geoJson.features.find((f) => String(f.properties?.GEOID) === '19041');
  if (!clay || normalizeCountySlug(clay.properties?.BASENAME) !== 'clay') {
    errors.push('Clay County FIPS 19041 missing or mismatched');
  } else if (!pointInGeometry(-95.1527, 43.147, clay.geometry)) {
    errors.push('Spencer, IA (-95.1527, 43.147) did not fall inside Clay County (19041)');
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Loads official Iowa county boundaries from data/geo/ia-counties.geojson, fetching once from
 * US Census TIGERweb if not yet cached (unless offline=true).
 */
export async function loadOfficialCountyBoundaries(stateCode = 'IA', { offline = false } = {}) {
  const st = STATE_CONFIGS[stateCode];
  if (!st || !st.countiesGeoJsonPath) {
    throw new Error(`State ${stateCode} official GeoJSON path is not configured yet.`);
  }

  let geoJson = null;
  if (fs.existsSync(st.countiesGeoJsonPath)) {
    geoJson = JSON.parse(fs.readFileSync(st.countiesGeoJsonPath, 'utf8'));
    const check = validateIowaGeoJson(geoJson);
    if (!check.valid) {
      throw new Error(`Cached ${st.countiesGeoJsonPath} failed validation: ${check.errors.join('; ')}`);
    }
  } else {
    if (offline) {
      throw new Error(`Official boundary cache missing at ${st.countiesGeoJsonPath} in offline mode.`);
    }
    const metaRes = await fetch(`${st.tigerwebEndpoint}?f=pjson`, {
      headers: { 'User-Agent': HTTP_USER_AGENT },
      signal: AbortSignal.timeout(25_000),
    });
    const layerMeta = metaRes.ok ? await metaRes.json() : {};
    const queryUrl =
      `${st.tigerwebEndpoint}/query?` +
      new URLSearchParams({
        where: `STATE='${st.fips}'`,
        outFields: 'STATE,COUNTY,GEOID,BASENAME,NAME,CENTLAT,CENTLON,AREALAND,AREAWATER',
        outSR: '4326',
        returnGeometry: 'true',
        f: 'geojson',
      }).toString();
    const res = await fetch(queryUrl, {
      headers: { 'User-Agent': HTTP_USER_AGENT },
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`TIGERweb HTTP ${res.status}`);
    const raw = await res.json();
    const features = (raw.features || [])
      .map((f) => ({
        ...f,
        geometry: {
          ...f.geometry,
          coordinates: roundCoords6(f.geometry.coordinates),
        },
      }))
      .sort((a, b) => String(a.properties.GEOID).localeCompare(String(b.properties.GEOID)));
    geoJson = {
      type: 'FeatureCollection',
      metadata: {
        source: 'US Census Bureau TIGERweb REST Service (State_County/MapServer/1)',
        endpoint: st.tigerwebEndpoint,
        crs: 'EPSG:4326',
        stateFips: st.fips,
        stateCode: st.code,
        stateName: st.name,
        layerName: layerMeta.name || 'Counties',
        layerDescription: layerMeta.description || 'US Census TIGERweb Counties',
        vintage: (layerMeta.description || '').match(/20\d{2}/)?.[0] || 'Current TIGERweb Vintage',
        retrievedAt: new Date().toISOString(),
        countyCount: features.length,
      },
      features,
    };
    const check = validateIowaGeoJson(geoJson);
    if (!check.valid) {
      throw new Error(`Downloaded TIGERweb GeoJSON failed validation: ${check.errors.join('; ')}`);
    }
    fs.mkdirSync(path.dirname(st.countiesGeoJsonPath), { recursive: true });
    fs.writeFileSync(st.countiesGeoJsonPath, JSON.stringify(geoJson), 'utf8');
  }

  // Enrich with precomputed bounding boxes, slugs, seats/towns from iowa-places.json, and bordering county slugs
  const placesPath = st.placesJsonPath;
  const places = placesPath && fs.existsSync(placesPath)
    ? JSON.parse(fs.readFileSync(placesPath, 'utf8'))
    : { seats: [], towns: [], landmarks: [] };

  // Parse bordering counties from src/countyRegions.ts (read-only lookup of bordering slugs)
  const borderingBySlug = loadBorderingSlugsFromRegionsTs();

  const counties = geoJson.features.map((f) => {
    const name = String(f.properties.BASENAME).trim();
    const slug = normalizeCountySlug(name);
    const fips = String(f.properties.GEOID);
    const bbox = computeGeometryBbox(f.geometry);
    const seatEntry = (places.seats || []).find((s) => normalizeCountySlug(s.county) === slug);
    const countyTowns = [
      ...(seatEntry ? [seatEntry.name] : []),
      ...(places.towns || [])
        .filter((t) => pointInGeometry(t.lon, t.lat, f.geometry, bbox))
        .map((t) => t.name),
    ];
    return {
      state: st.code,
      fips,
      slug,
      name,
      label: `${name} County`,
      seat: seatEntry?.name ?? '',
      centLat: Number(f.properties.CENTLAT),
      centLon: Number(f.properties.CENTLON),
      bbox,
      geometry: f.geometry,
      knownTowns: [...new Set(countyTowns)],
      borderingSlugs: borderingBySlug.get(slug) ?? [],
    };
  });

  const bySlug = new Map(counties.map((c) => [c.slug, c]));
  const byFips = new Map(counties.map((c) => [c.fips, c]));

  return {
    metadata: geoJson.metadata,
    counties,
    findCounty(input) {
      if (!input) return null;
      const trimmed = String(input).trim();
      if (byFips.has(trimmed)) return byFips.get(trimmed);
      return bySlug.get(normalizeCountySlug(trimmed)) ?? null;
    },
    locatePoint(lon, lat) {
      for (const c of counties) {
        if (pointInGeometry(lon, lat, c.geometry, c.bbox)) return c;
      }
      return null;
    },
  };
}

function loadBorderingSlugsFromRegionsTs() {
  const map = new Map();
  const regionsPath = path.join(REPO_ROOT, 'src', 'countyRegions.ts');
  if (!fs.existsSync(regionsPath)) return map;
  const text = fs.readFileSync(regionsPath, 'utf8');
  const declIdx = text.indexOf('export const IOWA_COUNTY_REGIONS');
  const eqIdx = declIdx >= 0 ? text.indexOf('=', declIdx) : -1;
  const startIdx = eqIdx >= 0 ? text.indexOf('[', eqIdx) : -1;
  const endIdx = text.lastIndexOf('] as const;');
  if (startIdx < 0 || endIdx <= startIdx) return map;
  try {
    const arr = JSON.parse(text.slice(startIdx, endIdx + 1));
    for (const entry of arr) {
      map.set(
        entry.slug,
        (entry.borderingIds || []).map((id) => String(id).replace(/^[A-Z]{2}:/, '')),
      );
    }
  } catch {
    // Non-fatal fallback
  }
  return map;
}

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Stage D — Strict multi-factor geographic & subject/event authenticity verifier.
 * Separates camera location, photographed subject location, claimed event/landmark identity,
 * and intended campaign county location.
 */
export function verifyCandidateGeography(candidate, subject, targetCounty, geoIndex) {
  const evidence = [];
  const contradictions = [];

  const title = String(candidate.title ?? '');
  const description = String(candidate.description ?? '');
  const placeText = String(candidate.placeText ?? '');
  const categoriesText = (candidate.categories ?? []).join(' | ');
  const authorLocation = String(candidate.author ?? '');
  const combinedSourceText = `${title} ${description} ${placeText} ${categoriesText}`;
  // Authoritative non-category provenance text (excluding Wikimedia category guesses & bare filenames!)
  const substantiveProvenanceText = `${description} ${placeText} ${candidate.actualSubject ?? ''}`.trim();
  const lowerCombined = combinedSourceText.toLowerCase();

  const makeFailure = (status, level, ev, contra) => ({
    status,
    verificationLevel: level,
    isCountyEligible: false,
    resolvedDisplayTitle: subject?.name || title,
    resolvedDisplayTown: subject?.town || targetCounty.seat,
    geographicOverstatementPrevented: false,
    concepts,
    evidence: ev,
    contradictions: contra,
  });

  // 1. Separate the 4 core geographic concepts
  const cameraCoords =
    Number.isFinite(candidate.lat) && Number.isFinite(candidate.lon)
      ? { lat: Number(candidate.lat), lon: Number(candidate.lon) }
      : null;
  const subjectCoords =
    Number.isFinite(candidate.subjectLat) && Number.isFinite(candidate.subjectLon)
      ? { lat: Number(candidate.subjectLat), lon: Number(candidate.subjectLon) }
      : Number.isFinite(subject?.lat) && Number.isFinite(subject?.lon)
        ? { lat: Number(subject.lat), lon: Number(subject.lon) }
        : null;

  const concepts = {
    cameraLocation: cameraCoords
      ? { ...cameraCoords, county: geoIndex.locatePoint(cameraCoords.lon, cameraCoords.lat)?.label ?? 'Outside Iowa' }
      : { lat: null, lon: null, county: candidate.obscured ? 'Obscured / Geoprivacy Protected' : 'Unrecorded' },
    photographedSubjectLocation: {
      claimedPlace: placeText || subject?.town || targetCounty.label,
      subjectCoords,
    },
    claimedIdentity: {
      subjectId: subject?.id ?? null,
      subjectName: subject?.name ?? candidate.actualSubject ?? title,
      isNamedEvent: Boolean(subject?.isNamedEvent || subject?.category === 'festival'),
    },
    intendedCampaignLocation: {
      state: targetCounty.state,
      county: targetCounty.label,
      countyFips: targetCounty.fips,
      town: subject?.town ?? targetCounty.seat,
    },
  };

  // 2. Obscured / sensitive geoprivacy check (iNaturalist etc.) — never reconstruct hidden coordinates
  if (candidate.obscured || (candidate.geoprivacy && candidate.geoprivacy !== 'open')) {
    return makeFailure(
      GEO_STATUS.INSUFFICIENT_EVIDENCE,
      GEO_VERIFICATION_LEVEL.LOCATION_REVIEW_REQUIRED,
      ['Coordinates are intentionally obscured for geoprivacy or sensitive species protection'],
      ['Geoprivacy obscured — precise county/site provenance cannot be confirmed without violating geoprivacy rules'],
    );
  }

  // 3. Explicit out-of-state / foreign country contradiction check (e.g. Burgundy France, Yellowknife Canada, New Glarus WI, Lake Andes SD)
  const mentionsIowaExplicitly =
    /\biowa\b|,\s*ia\b|\bia\s+\d{5}\b/i.test(combinedSourceText) ||
    (candidate.provider === 'local_developer' && normalizeCountySlug(candidate.county) === targetCounty.slug);

  for (const foreign of NON_IOWA_PLACES) {
    if (foreign.pattern.test(combinedSourceText)) {
      const inTitleOrPlaceOrCat = foreign.pattern.test(`${title} ${placeText} ${categoriesText}`);
      if (inTitleOrPlaceOrCat || !mentionsIowaExplicitly) {
        contradictions.push(`Source text identifies non-Iowa location (${foreign.label}): "${title || placeText}"`);
        return makeFailure(GEO_STATUS.WRONG_LOCATION, GEO_VERIFICATION_LEVEL.WRONG_LOCATION, evidence, contradictions);
      }
    }
  }

  // Check author string warning only when combined with zero Iowa evidence (e.g., "Joshua Mayer from Madison, WI" + "Yellow River Floodplain Forest" with no Iowa tag)
  if (!mentionsIowaExplicitly && !cameraCoords && /\b(wi|wisconsin|mn|minnesota|canada|france|uk|germany)\b/i.test(authorLocation)) {
    contradictions.push(`No Iowa provenance in metadata and photographer location suggests outside Iowa (${authorLocation})`);
  }

  // 4. Same-state OTHER Iowa county contradiction check (e.g. Clayton County vs Clay County, Professor Peterson in Ames/Story County, Cherokee County on Little Sioux River)
  const allKnownTownsInTarget = new Set(
    [
      targetCounty.seat,
      ...(targetCounty.knownTowns ?? []),
      ...(subject?.town ? [subject.town] : []),
      ...(targetCounty.extraCommunities ?? []),
    ]
      .filter(Boolean)
      .map((t) => t.toLowerCase()),
  );

  let mentionedOtherIowaCounty = null;
  for (const other of geoIndex.counties) {
    if (other.slug === targetCounty.slug) continue;
    // Word-boundary exact match for "<OtherName> County" (ensuring "Clayton County" does NOT match "Clay County"!)
    const countyRegex = new RegExp(`\\b${escapeRegExp(other.name)}\\s+county\\b`, 'i');
    if (countyRegex.test(combinedSourceText)) {
      mentionedOtherIowaCounty = other;
      break;
    }
    // Check if another county's major seat is explicitly named with ", Iowa" or ", IA" when it's not a town in targetCounty
    if (other.seat && !allKnownTownsInTarget.has(other.seat.toLowerCase()) && other.seat.toLowerCase() !== other.name.toLowerCase()) {
      const seatRegex = new RegExp(`\\b${escapeRegExp(other.seat)},\\s*(?:iowa|ia)\\b`, 'i');
      if (seatRegex.test(`${title} ${placeText} ${description}`)) {
        mentionedOtherIowaCounty = other;
        break;
      }
    }
  }

  // 5. Evaluate GPS coordinates against official TIGERweb county polygons
  let cameraInsideTarget = false;
  let cameraInsideBordering = false;
  let cameraCounty = null;
  if (cameraCoords) {
    cameraCounty = geoIndex.locatePoint(cameraCoords.lon, cameraCoords.lat);
    if (cameraCounty?.slug === targetCounty.slug) {
      cameraInsideTarget = true;
      evidence.push(`GPS (${cameraCoords.lat.toFixed(5)}, ${cameraCoords.lon.toFixed(5)}) verified inside ${targetCounty.label} (FIPS ${targetCounty.fips})`);
    } else if (cameraCounty && targetCounty.borderingSlugs.includes(cameraCounty.slug)) {
      cameraInsideBordering = true;
      const distToBorderKm = distanceToGeometryKm(cameraCoords.lon, cameraCoords.lat, targetCounty.geometry);
      const distToSubjectKm = subjectCoords
        ? haversineKm(cameraCoords.lat, cameraCoords.lon, subjectCoords.lat, subjectCoords.lon)
        : Infinity;
      // Camera across a county boundary legitimately depicting a verified landmark near the border!
      if ((distToBorderKm <= 3.5 || distToSubjectKm <= 4.0) && subjectMatchesText(combinedSourceText, subject)) {
        evidence.push(
          `Camera viewpoint in bordering ${cameraCounty.label} (${distToBorderKm.toFixed(2)} km from ${targetCounty.label} line) explicitly depicts ${subject.name}`,
        );
      } else {
        contradictions.push(
          `GPS (${cameraCoords.lat.toFixed(5)}, ${cameraCoords.lon.toFixed(5)}) falls in bordering ${cameraCounty.label}, not ${targetCounty.label}`,
        );
        return makeFailure(GEO_STATUS.WRONG_LOCATION, GEO_VERIFICATION_LEVEL.WRONG_LOCATION, evidence, contradictions);
      }
    } else {
      const whereLabel = cameraCounty ? `${cameraCounty.label}, IA` : 'outside Iowa boundaries';
      contradictions.push(`GPS (${cameraCoords.lat.toFixed(5)}, ${cameraCoords.lon.toFixed(5)}) falls ${whereLabel}`);
      return makeFailure(GEO_STATUS.WRONG_LOCATION, GEO_VERIFICATION_LEVEL.WRONG_LOCATION, evidence, contradictions);
    }
  }

  // If another Iowa county was explicitly named and camera is NOT inside targetCounty (or title explicitly places subject in that other county)
  if (mentionedOtherIowaCounty) {
    const targetCountyRegex = new RegExp(`\\b${escapeRegExp(targetCounty.name)}\\s+county\\b`, 'i');
    const alsoMentionsTarget = targetCountyRegex.test(combinedSourceText);
    if (!alsoMentionsTarget && !(cameraInsideBordering && subjectMatchesText(combinedSourceText, subject))) {
      if (subject?.town && new RegExp(`\\bprofessor\\s+${escapeRegExp(subject.town)}\\b`, 'i').test(combinedSourceText)) {
        contradictions.push(`Homonym collision: "${subject.town}" refers to a person in ${mentionedOtherIowaCounty.label}, not ${subject.town}, ${targetCounty.label}`);
        return makeFailure(GEO_STATUS.WRONG_SUBJECT, GEO_VERIFICATION_LEVEL.WRONG_LOCATION, evidence, contradictions);
      }
      contradictions.push(`Source places subject in ${mentionedOtherIowaCounty.label}, Iowa rather than ${targetCounty.label}`);
      return makeFailure(GEO_STATUS.WRONG_LOCATION, GEO_VERIFICATION_LEVEL.WRONG_LOCATION, evidence, contradictions);
    }
  }

  // 6. Same-name county in another state guard! ("Clay County" exists in MO, MN, SD, NE, KS, IL, IN, FL, AL, GA, TX, WV, NC, KY, AR, MS)
  const exactTargetCountyWithState = new RegExp(
    `\\b${escapeRegExp(targetCounty.name)}\\s+county(?:,?\\s+|\\s+[^(]{0,40}\\()(?:iowa|ia)\\b|\\b${escapeRegExp(targetCounty.name)},\\s*iowa\\b`,
    'i',
  ).test(combinedSourceText);

  const matchedTowns = [...allKnownTownsInTarget].filter((town) => {
    if (town.length < 3) return false;
    return new RegExp(`\\b${escapeRegExp(town)}\\b`, 'i').test(combinedSourceText);
  });
  const townWithIowa = matchedTowns.some((town) =>
    new RegExp(`\\b${escapeRegExp(town)}(?:,\\s*|\\s+in\\s+|\\s+)(?:clay\\s+county,?\\s*)?(?:iowa|ia)\\b`, 'i').test(combinedSourceText),
  );

  if (exactTargetCountyWithState) {
    evidence.push(`Source explicitly cites "${targetCounty.name} County, Iowa"`);
  }
  if (townWithIowa) {
    evidence.push(`Source explicitly cites ${targetCounty.label} community (${matchedTowns.join(', ')}) in Iowa`);
  } else if (matchedTowns.length > 0 && mentionsIowaExplicitly) {
    evidence.push(`Source cites ${targetCounty.label} community (${matchedTowns.join(', ')}) alongside Iowa context`);
  }

  // Verified local developer provenance (documented county + town + actualSubject without GPS)
  if (
    candidate.provider === 'local_developer' &&
    candidate.documentedProvenance &&
    normalizeCountySlug(candidate.county) === targetCounty.slug &&
    String(candidate.state || 'IA').toUpperCase() === targetCounty.state
  ) {
    evidence.push(`Verified local developer manifest provenance (${candidate.town || targetCounty.seat}, ${targetCounty.label})`);
  }

  // Verified community manifest provenance
  if (
    candidate.provider === 'community_manifest' &&
    candidate.documentedProvenance &&
    normalizeCountySlug(candidate.county) === targetCounty.slug
  ) {
    evidence.push(`Verified approved community postcard provenance (${candidate.town || targetCounty.label})`);
  }

  // 7. Subject & Named-Event verification (taking a photo inside the county does NOT automatically prove it shows the requested landmark or named event!)
  let hasLandmarkSpecificProof = false;
  let hasEventSpecificProof = false;

  if (subject) {
    if (Array.isArray(subject.conflictingEvents) && subject.conflictingEvents.length > 0) {
      for (const badEvent of subject.conflictingEvents) {
        if (new RegExp(`\\b${escapeRegExp(badEvent)}\\b`, 'i').test(combinedSourceText)) {
          contradictions.push(`Photograph depicts "${badEvent}" rather than the target event "${subject.name}"`);
          return makeFailure(GEO_STATUS.WRONG_EVENT, GEO_VERIFICATION_LEVEL.LOCATION_REVIEW_REQUIRED, evidence, contradictions);
        }
      }
    }

    const hasSubjectMatch = subjectMatchesText(combinedSourceText, subject);
    // Strict G1.5 check: landmark verification requires substantive description/official provenance/site GPS, NOT solely a filename or Wikimedia category tag!
    const hasSubstantiveLandmarkMatch =
      (substantiveProvenanceText.length > 0 && subjectMatchesText(substantiveProvenanceText, subject)) ||
      (candidate.provider === 'local_developer' && Boolean(candidate.documentedProvenance)) ||
      (candidate.provider === 'community_manifest' && Boolean(candidate.documentedProvenance)) ||
      (candidate.provider === 'gov_collection' && subjectMatchesText(`${title} ${description}`, subject)) ||
      (candidate.provider === 'openverse_cc' && subjectMatchesText(`${title} ${description}`, subject) && mentionsIowaExplicitly);

    const hasAssignedSubject =
      candidate.preferredSubjectId === subject.id ||
      (candidate.provider === 'local_developer' &&
        normalizeCountySlug(candidate.actualSubject || '') === normalizeCountySlug(subject.name));

    if (concepts.claimedIdentity.isNamedEvent) {
      if (candidate.provider === 'inaturalist' || candidate.taxonName) {
        contradictions.push(`Biological wildlife/plant observation cannot depict named event "${subject.name}"`);
        return makeFailure(GEO_STATUS.WRONG_SUBJECT, GEO_VERIFICATION_LEVEL.LOCATION_REVIEW_REQUIRED, evidence, contradictions);
      }
      const collapsedSource = `${title} ${description} ${placeText}`.toLowerCase().replace(/[^a-z0-9]+/g, '');
      const eventTerms = [subject.name, ...(subject.aliases ?? []), ...(subject.requiredEventTerms ?? [])].filter(Boolean);
      const matchedEvent = eventTerms.some((term) => {
        const clean = String(term).trim();
        const collapsedTerm = clean.toLowerCase().replace(/[^a-z0-9]+/g, '');
        return (
          new RegExp(escapeRegExp(clean).replace(/\s+/g, '\\s+'), 'i').test(`${title} ${description} ${placeText}`) ||
          (collapsedTerm.length >= 10 && collapsedSource.includes(collapsedTerm))
        );
      });
      if (!matchedEvent && !hasAssignedSubject) {
        contradictions.push(
          `Named event "${subject.name}" is not corroborated by photograph description, title, or provenance`,
        );
        return makeFailure(
          cameraInsideTarget || exactTargetCountyWithState ? GEO_STATUS.WRONG_EVENT : GEO_STATUS.INSUFFICIENT_EVIDENCE,
          GEO_VERIFICATION_LEVEL.LOCATION_REVIEW_REQUIRED,
          evidence,
          contradictions,
        );
      }
      hasEventSpecificProof = true;
      evidence.push(`Named event identity confirmed for "${subject.name}"`);
    } else if (!hasSubjectMatch && !hasAssignedSubject) {
      if (candidate.provider === 'inaturalist' || candidate.taxonName) {
        const taxonMatch =
          subject.category === 'nature' &&
          Array.isArray(subject.acceptedTaxa) &&
          subject.acceptedTaxa.some(
            (t) =>
              lowerCombined.includes(t.toLowerCase()) ||
              String(candidate.taxonName || '').toLowerCase().includes(t.toLowerCase()),
          );
        if (taxonMatch) {
          evidence.push(`Taxon "${candidate.taxonName}" matches county wildlife/flora subject (county-level provenance only unless specific site is named)`);
        } else {
          contradictions.push(`Organism "${candidate.taxonName || candidate.title}" does not match target subject "${subject.name}"`);
          return makeFailure(GEO_STATUS.WRONG_SUBJECT, GEO_VERIFICATION_LEVEL.LOCATION_REVIEW_REQUIRED, evidence, contradictions);
        }
      } else {
        const closeLandmarkGps =
          cameraInsideTarget &&
          subjectCoords &&
          !subject.isAreaWide &&
          haversineKm(cameraCoords.lat, cameraCoords.lon, subjectCoords.lat, subjectCoords.lon) <= 0.55;
        if (closeLandmarkGps) {
          hasLandmarkSpecificProof = true;
          evidence.push(`GPS is within 550m of landmark "${subject.name}" coordinates`);
        } else {
          contradictions.push(`Source metadata does not establish that photograph depicts "${subject.name}"`);
          return makeFailure(
            cameraInsideTarget || exactTargetCountyWithState ? GEO_STATUS.WRONG_SUBJECT : GEO_STATUS.INSUFFICIENT_EVIDENCE,
            GEO_VERIFICATION_LEVEL.LOCATION_REVIEW_REQUIRED,
            evidence,
            contradictions,
          );
        }
      }
    } else {
      // Distinguish specific landmark proof from county-wide / wildlife / generic habitat matches!
      const isAreaOrWildlife = Boolean(subject.isAreaWide || candidate.provider === 'inaturalist' || candidate.taxonName);
      const specificSiteTerms = (subject.specificSiteNames || []).filter(Boolean);
      const explicitlyNamesSpecificSite =
        specificSiteTerms.length > 0 &&
        specificSiteTerms.some((site) =>
          new RegExp(escapeRegExp(site).replace(/\s+/g, '\\s+'), 'i').test(substantiveProvenanceText),
        );

      if (isAreaOrWildlife && !explicitlyNamesSpecificSite) {
        hasLandmarkSpecificProof = false;
        evidence.push(`County-level subject match confirmed (specific park/lake/prairie site not independently established in source)`);
      } else if (hasSubstantiveLandmarkMatch || hasAssignedSubject) {
        hasLandmarkSpecificProof = true;
        evidence.push(`Landmark-specific identity corroborated for "${subject.name}"`);
      } else {
        // Matched only via Wikimedia category or bare filename token without substantive description!
        hasLandmarkSpecificProof = false;
        evidence.push(`County provenance matched; filename/category keyword alone is insufficient for LANDMARK_VERIFIED`);
      }
    }
  }

  // 8. Final granular geographic determination (Section 3)
  if (contradictions.length > 0) {
    return makeFailure(GEO_STATUS.NEEDS_LOCATION_REVIEW, GEO_VERIFICATION_LEVEL.LOCATION_REVIEW_REQUIRED, evidence, contradictions);
  }

  const hasStrongCountyProof =
    cameraInsideTarget ||
    (cameraInsideBordering && evidence.length >= 2) ||
    exactTargetCountyWithState ||
    townWithIowa ||
    (matchedTowns.length > 0 && mentionsIowaExplicitly) ||
    (candidate.provider === 'local_developer' && candidate.documentedProvenance) ||
    (candidate.provider === 'community_manifest' && candidate.documentedProvenance);

  // Do NOT allow Wikimedia category alone without any county/state text or GPS to verify!
  const categoryOnlyMention =
    hasStrongCountyProof &&
    !cameraCoords &&
    candidate.provider === 'wikimedia_commons' &&
    !new RegExp(`\\b(?:iowa|ia|${escapeRegExp(targetCounty.name)}|${escapeRegExp(targetCounty.seat || '___')}|${[...allKnownTownsInTarget].map(escapeRegExp).join('|') || '___'})\\b`, 'i').test(
      `${description} ${title}`,
    );

  if (hasStrongCountyProof && !categoryOnlyMention) {
    let verificationLevel = GEO_VERIFICATION_LEVEL.COUNTY_VERIFIED;
    if (hasEventSpecificProof) {
      verificationLevel = GEO_VERIFICATION_LEVEL.EVENT_VERIFIED;
    } else if (hasLandmarkSpecificProof) {
      verificationLevel = GEO_VERIFICATION_LEVEL.LANDMARK_VERIFIED;
    }

    // Resolve honest title & town: prevent geographic overstatement whenever verification is COUNTY_VERIFIED!
    let resolvedDisplayTitle = subject?.name || title;
    let resolvedDisplayTown = subject?.town || targetCounty.seat;
    let geographicOverstatementPrevented = false;

    if (verificationLevel === GEO_VERIFICATION_LEVEL.COUNTY_VERIFIED) {
      if (subject?.countyFallbackTitle) {
        const commonTaxon = String(candidate.title || candidate.taxonName || '')
          .split(/[—(]/)[0]
          .trim()
          .toLowerCase();
        const fallbackMatchesSpecies =
          !commonTaxon || subject.countyFallbackTitle.toLowerCase().includes(commonTaxon);
        if (candidate.taxonName && !fallbackMatchesSpecies) {
          const cleanSpecies = String(candidate.title || candidate.taxonName).split(/[—(]/)[0].trim();
          resolvedDisplayTitle = `${targetCounty.label} Wildlife — ${cleanSpecies}`;
        } else {
          resolvedDisplayTitle = subject.countyFallbackTitle;
        }
      } else if (candidate.taxonName) {
        const cleanSpecies = String(candidate.title || candidate.taxonName).split(/[—(]/)[0].trim();
        resolvedDisplayTitle = `${targetCounty.label} Wildlife — ${cleanSpecies}`;
      } else if (subject?.name) {
        resolvedDisplayTitle = subject.name.toLowerCase().startsWith(targetCounty.label.toLowerCase())
          ? subject.name
          : `${targetCounty.label} — ${subject.name}`;
      }
      if (resolvedDisplayTitle !== subject?.name) {
        geographicOverstatementPrevented = true;
      }
      // Also flag geographicOverstatementPrevented when countyFallbackTitle prevented an unsupported named site claim
      if (subject?.specificSiteNames?.length > 0 && !subject.specificSiteNames.some((s) => resolvedDisplayTitle.toLowerCase().includes(s.toLowerCase()))) {
        geographicOverstatementPrevented = true;
      }
      // Do not claim a specific town unless the source itself explicitly establishes that town!
      const sourceProvesTown =
        subject?.town &&
        new RegExp(`\\b${escapeRegExp(subject.town)}\\b`, 'i').test(`${description} ${placeText}`);
      if (!sourceProvesTown) {
        resolvedDisplayTown = targetCounty.label;
        if (subject?.town && subject.town !== targetCounty.label) {
          geographicOverstatementPrevented = true;
        }
      }
    }

    return {
      status: GEO_STATUS.VERIFIED,
      verificationLevel,
      isCountyEligible: true,
      resolvedDisplayTitle,
      resolvedDisplayTown,
      geographicOverstatementPrevented,
      concepts,
      evidence,
      contradictions: [],
    };
  }

  // Mentions county name WITHOUT state (e.g. "Clay County" with no "Iowa" and no GPS) -> hold for review because 18 states have a Clay County!
  const mentionsBareCounty = new RegExp(`\\b${escapeRegExp(targetCounty.name)}\\s+county\\b`, 'i').test(combinedSourceText);
  if (mentionsBareCounty || mentionsIowaExplicitly || categoryOnlyMention) {
    return makeFailure(
      GEO_STATUS.NEEDS_LOCATION_REVIEW,
      GEO_VERIFICATION_LEVEL.LOCATION_REVIEW_REQUIRED,
      [...evidence, 'Partial or category-only geographic mention found without definitive independent county+state or GPS proof'],
      ['Same-name county ambiguity or category-only provenance requires manual location review'],
    );
  }

  return makeFailure(
    GEO_STATUS.INSUFFICIENT_EVIDENCE,
    GEO_VERIFICATION_LEVEL.LOCATION_REVIEW_REQUIRED,
    evidence,
    ['Missing GPS coordinates, county+state attribution, and documented local provenance'],
  );
}

function subjectMatchesText(text, subject) {
  if (!subject) return true;
  const terms = [
    subject.name,
    ...(subject.aliases ?? []),
    ...(subject.matchKeywords ?? []),
  ].filter((t) => t && String(t).trim().length >= 3);

  for (const term of terms) {
    const clean = String(term).trim();
    if (new RegExp(escapeRegExp(clean).replace(/\s+/g, '\\s+'), 'i').test(text)) {
      return true;
    }
  }
  return false;
}
