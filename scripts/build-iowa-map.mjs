// Builds src/iowa-map.json: SVG outlines of Iowa's 99 counties (US Census data via us-atlas, public domain).
// Usage: node scripts/build-iowa-map.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { geoConicConformal, geoPath } from 'd3-geo';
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

const counties = iowa.features
  .map((f) => {
    const [cx, cy] = path.centroid(f);
    return { fips: String(f.id), name: f.properties.name, d: path(f), cx: Math.round(cx), cy: Math.round(cy) };
  })
  .sort((a, b) => a.name.localeCompare(b.name));

await writeFile('src/iowa-map.json', `${JSON.stringify({ width: WIDTH, height: HEIGHT, counties })}\n`);
console.log(`Wrote ${counties.length} counties to src/iowa-map.json`);
