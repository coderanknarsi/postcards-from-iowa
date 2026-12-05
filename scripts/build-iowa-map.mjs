// Builds src/iowa-map.json: SVG outlines of Iowa's 99 counties (US Census data via us-atlas, public domain),
// plus projected county seats, towns, landmarks, and rivers from scripts/iowa-places.json.
// Usage: node scripts/build-iowa-map.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { geoConicConformal, geoContains, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';

const require = createRequire(import.meta.url);
const topology = JSON.parse(await readFile(require.resolve('us-atlas/counties-10m.json'), 'utf8'));
const all = feature(topology, topology.objects.counties);
const iowa = { type: 'FeatureCollection', features: all.features.filter((f) => String(f.id).startsWith('19')) };
if (iowa.features.length !== 99) throw new Error(`Expected 99 Iowa counties, found ${iowa.features.length}`);

const WIDTH = 600;
const HEIGHT = 380;
const projection = geoConicConformal().parallels([42.07, 43.27]).rotate([93.5, 0]).fitExtent(
  [
    [6, 6],
    [WIDTH - 6, HEIGHT - 6],
  ],
  iowa,
);
const path = geoPath(projection).digits(1);

// Labels for the county intro: county seats, other towns, landmarks, and border rivers (see scripts/iowa-places.json).
const placesData = JSON.parse(await readFile(new URL('./iowa-places.json', import.meta.url), 'utf8'));
const round1 = (value) => Math.round(value * 10) / 10;
const project = ({ lat, lon }) => {
  const [x, y] = projection([lon, lat]);
  return { x: round1(x), y: round1(y) };
};
const major = new Set(placesData.major);
const seats = placesData.seats.map((seat) => ({ ...seat, ...project(seat) }));

const counties = iowa.features
  .map((f) => {
    const [cx, cy] = path.centroid(f);
    const name = f.properties.name;
    // Keep the county name clear of its seat's dot and label.
    let labelY = cy;
    for (const seat of seats.filter((s) => s.county === name)) {
      if (Math.abs(seat.y - labelY) < 8 && Math.abs(seat.x - cx) < 24) labelY = seat.y >= cy ? seat.y - 6.5 : seat.y + 10;
    }
    return { fips: String(f.id), name, d: path(f), cx: Math.round(cx), cy: Math.round(cy), labelY: round1(labelY) };
  })
  .sort((a, b) => a.name.localeCompare(b.name));
const countyNames = new Set(counties.map((c) => c.name));
for (const seat of seats) if (!countyNames.has(seat.county)) throw new Error(`Unknown county for seat ${seat.name}`);

const places = [
  ...seats.map((s) => ({
    name: s.name,
    kind: s.name === placesData.capital ? 'capital' : 'seat',
    county: s.county,
    major: major.has(s.name),
    x: s.x,
    y: s.y,
  })),
  ...placesData.towns.map((t) => ({ name: t.name, kind: 'town', major: major.has(t.name), ...project(t) })),
  ...placesData.landmarks.map((l) => ({ name: l.name, kind: 'landmark', major: false, ...project(l) })),
];
const rivers = placesData.rivers.map((r) => ({ name: r.name, angle: r.angle, ...project(r) }));
// Which county each point really falls in, so a mistyped coordinate is caught instead of drawn in the wrong place.
const countyAt = ({ lat, lon }) => iowa.features.find((f) => geoContains(f, [lon, lat]))?.properties.name;
for (const item of [...placesData.towns, ...placesData.landmarks]) {
  const actual = countyAt(item);
  if (!actual) throw new Error(`${item.name} is outside Iowa`);
  if (item.county && item.county !== actual) throw new Error(`${item.name} is in ${actual} County, not ${item.county}`);
  item.county = actual;
}
for (const place of places) place.county ??= [...placesData.towns, ...placesData.landmarks].find((p) => p.name === place.name).county;

await writeFile('src/iowa-map.json', `${JSON.stringify({ width: WIDTH, height: HEIGHT, counties, places, rivers })}\n`);
console.log(`Wrote ${counties.length} counties and ${places.length} places to src/iowa-map.json`);
