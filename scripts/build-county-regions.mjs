/*
 * Programmatically derives shared-edge bordering counties for all 99 Iowa counties directly from
 * `src/iowa-map.json` polygon geometry (strictly excluding corner-only diagonal touches) and
 * generates (or verifies with `--check`) `src/countyRegions.ts`.
 *
 * Usage:
 *   node scripts/build-county-regions.mjs          # generate src/countyRegions.ts
 *   node scripts/build-county-regions.mjs --check  # verify src/countyRegions.ts matches iowa-map.json
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const MAP_PATH = path.join(ROOT, 'src', 'iowa-map.json');
const OUT_PATH = path.join(ROOT, 'src', 'countyRegions.ts');

/** Minimum shared collinear edge length (in iowa-map.json 600x380 viewBox units) to count as a border. */
const MIN_SHARED_EDGE_LENGTH = 0.5;
/** Maximum perpendicular distance between collinear polygon edges (handles 0.1px coordinate rounding). */
const MAX_COLLINEAR_PERP_DIST = 0.35;

export function toCountySlug(name) {
  return String(name)
    .trim()
    .toLowerCase()
    .replace(/\s+county$/i, '')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Parses an SVG polygon path (`M...L...Z`) from src/iowa-map.json into closed edge segments. */
export function parsePolygonSegments(pathD) {
  const segments = [];
  // Support single or multi-subpath polygons (`M...Z M...Z`) just in case.
  const subpaths = String(pathD)
    .split(/[Zz]/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const sub of subpaths) {
    const pts = [];
    const re = /[ML]\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/g;
    let m;
    while ((m = re.exec(sub)) !== null) {
      pts.push([Number(m[1]), Number(m[2])]);
    }
    if (pts.length < 3) continue;
    for (let i = 0; i < pts.length; i += 1) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-6) {
        segments.push([a, b]);
      }
    }
  }
  return segments;
}

/**
 * Returns the overlapping collinear length between two line segments.
 * Corner-only touches (single shared vertex where edges meet at an angle or zero overlap length)
 * return 0.
 */
export function collinearOverlapLength(seg1, seg2) {
  const [p1, p2] = seg1;
  const [q1, q2] = seg2;
  const dx = p2[0] - p1[0];
  const dy = p2[1] - p1[1];
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return 0;

  const ux = dx / len;
  const uy = dy / len;

  // Perpendicular distance from q1 and q2 to the infinite line through p1 -> p2
  const d1 = Math.abs((q1[0] - p1[0]) * -uy + (q1[1] - p1[1]) * ux);
  const d2 = Math.abs((q2[0] - p1[0]) * -uy + (q2[1] - p1[1]) * ux);
  if (d1 > MAX_COLLINEAR_PERP_DIST || d2 > MAX_COLLINEAR_PERP_DIST) {
    return 0;
  }

  // Project q1, q2 onto p1 -> p2 and compute 1D interval overlap with [0, len]
  const t1 = (q1[0] - p1[0]) * ux + (q1[1] - p1[1]) * uy;
  const t2 = (q2[0] - p1[0]) * ux + (q2[1] - p1[1]) * uy;
  const lo = Math.max(0, Math.min(t1, t2));
  const hi = Math.min(len, Math.max(t1, t2));
  return Math.max(0, hi - lo);
}

/** Derives all 99 Iowa CountyRegionRecord entries directly from src/iowa-map.json geometry. */
export function deriveIowaCountyRegions(mapJson = JSON.parse(fs.readFileSync(MAP_PATH, 'utf8'))) {
  const counties = [...mapJson.counties].sort((a, b) => a.name.localeCompare(b.name));
  assert.equal(counties.length, 99, `Expected 99 Iowa counties in iowa-map.json, got ${counties.length}`);

  const seatsByCounty = new Map();
  for (const place of mapJson.places ?? []) {
    if ((place.kind === 'seat' || place.kind === 'capital') && place.county && !seatsByCounty.has(place.county)) {
      seatsByCounty.set(place.county, place.name);
    }
  }

  const parsed = counties.map((c) => {
    const slug = toCountySlug(c.name);
    const id = `IA:${slug}`;
    return {
      id,
      state: 'IA',
      fips: String(c.fips),
      slug,
      name: String(c.name),
      label: `${c.name} County`,
      seat: seatsByCounty.get(c.name) ?? '',
      segs: parsePolygonSegments(c.d),
    };
  });

  // Assert unique IDs, slugs, and FIPS codes
  assert.equal(new Set(parsed.map((p) => p.id)).size, 99, 'County canonical IDs must be unique');
  assert.equal(new Set(parsed.map((p) => p.fips)).size, 99, 'County FIPS codes must be unique');

  const adjIds = new Map(parsed.map((p) => [p.id, new Set()]));
  for (let i = 0; i < parsed.length; i += 1) {
    for (let j = i + 1; j < parsed.length; j += 1) {
      let shared = 0;
      for (const s1 of parsed[i].segs) {
        for (const s2 of parsed[j].segs) {
          shared += collinearOverlapLength(s1, s2);
        }
      }
      if (shared >= MIN_SHARED_EDGE_LENGTH) {
        adjIds.get(parsed[i].id).add(parsed[j].id);
        adjIds.get(parsed[j].id).add(parsed[i].id);
      }
    }
  }

  const byId = new Map(parsed.map((p) => [p.id, p]));
  const records = parsed.map((p) => {
    const borderingIds = [...adjIds.get(p.id)].sort((a, b) =>
      byId.get(a).name.localeCompare(byId.get(b).name),
    );
    const borderingCounties = borderingIds.map((bid) => byId.get(bid).label);
    return {
      id: p.id,
      state: p.state,
      fips: p.fips,
      slug: p.slug,
      name: p.name,
      label: p.label,
      seat: p.seat,
      borderingIds,
      borderingCounties,
    };
  });

  // Verify symmetry & zero self-borders
  const recordById = new Map(records.map((r) => [r.id, r]));
  for (const r of records) {
    assert.equal(r.borderingIds.includes(r.id), false, `${r.label} must not border itself`);
    assert.ok(r.borderingIds.length >= 2, `${r.label} should have at least 2 bordering counties`);
    for (const nbrId of r.borderingIds) {
      const nbr = recordById.get(nbrId);
      assert.ok(nbr, `Unknown bordering county id ${nbrId}`);
      assert.equal(
        nbr.borderingIds.includes(r.id),
        true,
        `Asymmetric adjacency: ${r.label} borders ${nbr.label} but reverse is missing`,
      );
    }
  }

  return records;
}

export function renderCountyRegionsTs(records) {
  const jsonRecords = JSON.stringify(records, null, 2);
  return `/*
 * AUTO-GENERATED from src/iowa-map.json polygon geometry by scripts/build-county-regions.mjs.
 * Do NOT hand-edit adjacency lists — run \`npm run build:county-regions\` after any map geometry change.
 *
 * Adjacency rule: Two counties border iff their SVG polygons in src/iowa-map.json share a collinear
 * boundary edge of length >= ${MIN_SHARED_EDGE_LENGTH} viewBox units (strictly excluding corner-only diagonal touches).
 */

export const DEFAULT_REGION_STATE = 'IA';

export interface CountyRegionRecord {
  /** Canonical state-qualified county identifier (e.g. 'IA:clay', 'IA:obrien'). */
  readonly id: string;
  /** Two-letter US state code ('IA'; extensible to future Midwest states). */
  readonly state: string;
  /** Official 5-digit Census FIPS code matching src/iowa-map.json (e.g. '19041'). */
  readonly fips: string;
  /** Normalized slug (e.g. 'clay', 'obrien', 'buena-vista'). */
  readonly slug: string;
  /** Short county name matching src/iowa-map.json (e.g. 'Clay', "O'Brien"). */
  readonly name: string;
  /** Full display county label (e.g. 'Clay County', "O'Brien County"). */
  readonly label: string;
  /** County seat name from src/iowa-map.json (e.g. 'Spencer'). */
  readonly seat: string;
  /** Canonical IDs of shared-edge bordering counties in the same state (no corner-only touches). */
  readonly borderingIds: readonly string[];
  /** Full display labels of shared-edge bordering counties in the same state. */
  readonly borderingCounties: readonly string[];
}

export const IOWA_COUNTY_REGIONS: readonly CountyRegionRecord[] = ${jsonRecords} as const;

export const IOWA_COUNTY_BY_ID: Readonly<Record<string, CountyRegionRecord>> = Object.fromEntries(
  IOWA_COUNTY_REGIONS.map((c) => [c.id, c]),
);

export const IOWA_COUNTY_BY_FIPS: Readonly<Record<string, CountyRegionRecord>> = Object.fromEntries(
  IOWA_COUNTY_REGIONS.map((c) => [c.fips, c]),
);

export const IOWA_COUNTY_BY_SLUG: Readonly<Record<string, CountyRegionRecord>> = Object.fromEntries(
  IOWA_COUNTY_REGIONS.map((c) => [c.slug, c]),
);

/** Normalizes any county name, label, or state-qualified ID into a canonical slug (e.g. "O'Brien County" -> 'obrien'). */
export function canonicalCountySlug(raw: string | null | undefined): string {
  const clean = (raw ?? '')
    .trim()
    .replace(/^[A-Za-z]{2}:/, '')
    .toLowerCase()
    .replace(/\\s+county$/i, '')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean;
}

/** Resolves an Iowa CountyRegionRecord by canonical ID ('IA:clay'), FIPS ('19041'), slug ('clay'), name ('Clay'), or label ('Clay County'). */
export function findIowaCounty(
  input: string | null | undefined,
  state = DEFAULT_REGION_STATE,
): CountyRegionRecord | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  const upperState = (state || DEFAULT_REGION_STATE).trim().toUpperCase();
  if (upperState !== 'IA') return null;

  if (IOWA_COUNTY_BY_FIPS[trimmed]) return IOWA_COUNTY_BY_FIPS[trimmed];
  const upperIdPrefix = trimmed.replace(/^([a-z]{2}):/i, (_, st: string) => \`\${st.toUpperCase()}:\`);
  if (IOWA_COUNTY_BY_ID[upperIdPrefix]) return IOWA_COUNTY_BY_ID[upperIdPrefix];

  const slug = canonicalCountySlug(trimmed);
  if (!slug || slug === 'iowa' || slug === 'outside-iowa') return null;
  return IOWA_COUNTY_BY_SLUG[slug] ?? null;
}

/** Returns all shared-edge bordering CountyRegionRecords for the given Iowa county. */
export function getBorderingCounties(
  county: string | null | undefined,
  state = DEFAULT_REGION_STATE,
): readonly CountyRegionRecord[] {
  const rec = findIowaCounty(county, state);
  if (!rec) return [];
  return rec.borderingIds
    .map((id) => IOWA_COUNTY_BY_ID[id])
    .filter((entry): entry is CountyRegionRecord => Boolean(entry));
}

/** Returns full display labels (e.g. ['Buena Vista County', 'Dickinson County', ...]) for all bordering counties. */
export function getBorderingCountyNames(
  county: string | null | undefined,
  state = DEFAULT_REGION_STATE,
): readonly string[] {
  const rec = findIowaCounty(county, state);
  return rec ? rec.borderingCounties : [];
}

/** Classifies a candidate county relative to a Home County ('home', 'bordering', or null). */
export function classifyCountyProximity(
  candidateCounty: string | null | undefined,
  homeCounty: string | null | undefined,
  state = DEFAULT_REGION_STATE,
): 'home' | 'bordering' | null {
  const home = findIowaCounty(homeCounty, state);
  const cand = findIowaCounty(candidateCounty, state);
  if (!home || !cand) return null;
  if (home.id === cand.id) return 'home';
  return home.borderingIds.includes(cand.id) ? 'bordering' : null;
}
`;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const checkOnly = process.argv.includes('--check');
  const records = deriveIowaCountyRegions();
  const rendered = renderCountyRegionsTs(records);

  if (checkOnly) {
    assert.ok(fs.existsSync(OUT_PATH), 'src/countyRegions.ts is missing — run npm run build:county-regions');
    const existing = fs.readFileSync(OUT_PATH, 'utf8').replace(/\r\n/g, '\n');
    assert.equal(
      existing,
      rendered.replace(/\r\n/g, '\n'),
      'src/countyRegions.ts is out of sync with src/iowa-map.json — run npm run build:county-regions',
    );
    console.log('✓ src/countyRegions.ts matches src/iowa-map.json polygon geometry (99 counties, 100% symmetrical).');
  } else {
    fs.writeFileSync(OUT_PATH, rendered, 'utf8');
    console.log(`✓ Generated src/countyRegions.ts (${records.length} Iowa counties derived from src/iowa-map.json).`);
  }
}
