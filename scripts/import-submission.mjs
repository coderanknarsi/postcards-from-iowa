// Publishes a Level Studio export (player photo submission) into the game's assets.
//
// Usage:
//   node scripts/import-submission.mjs <slug>.submission.json [--force]
//
// Writes:
//   public/postcards/<slug>.jpg   the postcard photo (already EXIF-stripped and <= 1280px)
//   src/art/<slug>.json           { rows, legend } pixel art for the board
//   src/photo-credits.json        photographer credit (shown on the postcard and in Settings > Photo Credits)
// Then prints the snippet to paste into src/levels.ts.
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';

const [input, ...flags] = process.argv.slice(2);
const force = flags.includes('--force');
if (!input) {
  console.error('Usage: node scripts/import-submission.mjs <bundle.submission.json> [--force]');
  process.exit(1);
}

// Strip a UTF-8 byte-order mark (added by some Windows editors) before parsing.
const bundle = JSON.parse((await readFile(input, 'utf8')).replace(/^\uFEFF/, ''));
const ACCEPTED_FORMATS = new Set([
  'postcards-from-the-midwest-submission@1',
  'postcards-from-iowa-submission@1',
]);
if (!ACCEPTED_FORMATS.has(bundle.format)) {
  console.error('Not a Level Studio export (expected format postcards-from-the-midwest-submission@1).');
  process.exit(1);
}
const slug = String(bundle.slug ?? '');
if (!/^[a-z0-9][a-z0-9-]{1,47}$/.test(slug)) {
  console.error(`Invalid slug "${slug}". Use lowercase letters, numbers and dashes.`);
  process.exit(1);
}
const { rows, legend } = bundle.art ?? {};
const size = Array.isArray(rows) ? rows.length : 0;
if (size < 8 || size > 32 || !rows.every((row) => typeof row === 'string' && row.length === size)) {
  console.error('Bundle art must be a square grid of 8-32 rows.');
  process.exit(1);
}
for (const char of new Set(rows.join(''))) {
  if (!/^#[0-9a-f]{6}$/i.test(legend?.[char] ?? '')) {
    console.error(`Bundle art uses color "${char}" with no hex value in its legend.`);
    process.exit(1);
  }
}
const match = /^data:image\/jpeg;base64,(.+)$/.exec(bundle.photo ?? '');
if (!match) {
  console.error('Bundle photo must be a JPEG data URL.');
  process.exit(1);
}
if (!bundle.credit || !String(bundle.credit).trim()) {
  console.error('Bundle has no photographer credit; every published photo must be credited.');
  process.exit(1);
}

const photoPath = `public/postcards/${slug}.jpg`;
const artPath = `src/art/${slug}.json`;
const exists = async (path) => stat(path).then(() => true, () => false);
if (!force && ((await exists(photoPath)) || (await exists(artPath)))) {
  console.error(`${photoPath} or ${artPath} already exists. Pick another slug or pass --force.`);
  process.exit(1);
}

await mkdir('public/postcards', { recursive: true });
await mkdir('src/art', { recursive: true });
await writeFile(photoPath, Buffer.from(match[1], 'base64'));
await writeFile(artPath, `${JSON.stringify({ rows, legend }, null, 2)}\n`);

const creditsPath = 'src/photo-credits.json';
const credits = JSON.parse(await readFile(creditsPath, 'utf8'));
credits[slug] = {
  title: bundle.title,
  author: String(bundle.credit).trim(),
  license: 'Player submission: permission granted to Postcards from Iowa',
  licenseUrl: '',
  source: `submission:${bundle.id}`,
  submittedAt: bundle.submittedAt,
  credit: bundle.creditLine ?? `Photo: ${String(bundle.credit).trim()}`,
};
await writeFile(creditsPath, `${JSON.stringify(credits, null, 2)}\n`);

console.log(`Imported "${bundle.title}" (${bundle.county}) as ${slug}:`);
console.log(`  ${photoPath}\n  ${artPath}\n  ${creditsPath} (+${slug})\n`);
console.log(bundle.snippet ?? '');
