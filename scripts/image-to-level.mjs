// Level builder: turns a postcard image into 8x8..32x32 board pixel art + an optimized postcard photo.
//
// Usage:
//   node scripts/image-to-level.mjs <image> <name> [--size 28] [--colors 8] [--focus 0.5] [--postcard painting.png] [--merge 14] [--preview out.png]
//
// <image> is converted to board art. Best results come from simple, flat pixel-art images.
// --postcard lets the reveal use a different (detailed) image; by default <image> is used.
//
// Writes:
//   public/postcards/<name>.jpg   the postcard photo shown when the level is cleared
//   src/art/<name>.json           { rows, legend } pixel art for the board (used by src/levels.ts)
import sharp from 'sharp';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const args = process.argv.slice(2);
const [input, name] = args;
if (!input || !name) {
  console.error('Usage: node scripts/image-to-level.mjs <image> <name> [--size 28] [--colors 8] [--focus 0.5] [--preview out.png]');
  process.exit(1);
}
const option = (flag, fallback) => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : fallback;
};
const SIZE = Math.max(8, Math.min(32, Math.round(Number(option('--size', '28')))));
const colorCount = Number(option('--colors', '8'));
const focus = Number(option('--focus', '0.5'));
const previewPath = option('--preview', null);
const postcardPath = option('--postcard', input);
// Colors closer than this (CIELAB distance) are merged. Lower keeps more detail.
const mergeDistance = Number(option('--merge', '14'));

/* ---------- color math (CIELAB for perceptual distances) ---------- */
const toLinear = (c) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
function rgbToLab([r, g, b]) {
  const [lr, lg, lb] = [toLinear(r), toLinear(g), toLinear(b)];
  const x = (lr * 0.4124 + lg * 0.3576 + lb * 0.1805) / 0.95047;
  const y = lr * 0.2126 + lg * 0.7152 + lb * 0.0722;
  const z = (lr * 0.0193 + lg * 0.1192 + lb * 0.9505) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/* ---------- 1. postcard photo ---------- */
const source = sharp(input);
const meta = await source.metadata();
await mkdir('public/postcards', { recursive: true });
await sharp(postcardPath)
  .resize({ width: 1280, withoutEnlargement: true })
  .jpeg({ quality: 80, mozjpeg: true })
  .toFile(`public/postcards/${name}.jpg`);

/* ---------- 2. sample a square crop into 24x24 cells ---------- */
const side = Math.min(meta.width, meta.height);
const left = Math.round((meta.width - side) * Math.max(0, Math.min(1, focus)));
const crop = { left, top: Math.round((meta.height - side) / 2), width: side, height: side };
const SUB = 6; // sample 6x6 points per cell and take a robust (median-ish) color
const { data } = await sharp(input)
  .extract(crop)
  .modulate({ saturation: 1.25 })
  .resize(SIZE * SUB, SIZE * SUB, { kernel: 'lanczos3' })
  .removeAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true });

const cells = [];
for (let r = 0; r < SIZE; r += 1) {
  for (let c = 0; c < SIZE; c += 1) {
    const samples = [];
    for (let dy = 1; dy < SUB - 1; dy += 1) {
      for (let dx = 1; dx < SUB - 1; dx += 1) {
        const i = ((r * SUB + dy) * SIZE * SUB + (c * SUB + dx)) * 3;
        samples.push([data[i], data[i + 1], data[i + 2]]);
      }
    }
    const labs = samples.map(rgbToLab);
    // Medoid: the sample closest to all others, which keeps colors crisp instead of blended.
    let best = 0;
    let bestScore = Infinity;
    labs.forEach((lab, index) => {
      const score = labs.reduce((sum, other) => sum + distance(lab, other), 0);
      if (score < bestScore) {
        bestScore = score;
        best = index;
      }
    });
    cells.push({ rgb: samples[best], lab: labs[best] });
  }
}

/* ---------- 3. k-means palette in Lab (deterministic k-means++ seeding) ---------- */
let seed = 1234;
const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const centers = [cells[Math.floor(random() * cells.length)].lab];
while (centers.length < colorCount) {
  const weights = cells.map((cell) => Math.min(...centers.map((center) => distance(cell.lab, center))) ** 2);
  const total = weights.reduce((a, b) => a + b, 0);
  let pick = random() * total;
  let index = 0;
  while (pick > weights[index]) pick -= weights[index++];
  centers.push(cells[Math.min(index, cells.length - 1)].lab);
}
let assignment = new Array(cells.length).fill(0);
for (let iteration = 0; iteration < 30; iteration += 1) {
  assignment = cells.map((cell) => {
    let bestIndex = 0;
    centers.forEach((center, index) => {
      if (distance(cell.lab, center) < distance(cell.lab, centers[bestIndex])) bestIndex = index;
    });
    return bestIndex;
  });
  centers.forEach((_, index) => {
    const members = cells.filter((__, cellIndex) => assignment[cellIndex] === index);
    if (members.length === 0) return;
    centers[index] = [0, 1, 2].map((k) => members.reduce((sum, member) => sum + member.lab[k], 0) / members.length);
  });
}

/* ---------- 4. cleanup: merge look-alike colors, remove tiny clusters and lone speckles ---------- */
const grid = () => Array.from({ length: SIZE }, (_, r) => assignment.slice(r * SIZE, r * SIZE + SIZE));
const remap = (from, to) => {
  assignment = assignment.map((value) => (value === from ? to : value));
};
const counts = () => {
  const map = new Map();
  assignment.forEach((value) => map.set(value, (map.get(value) ?? 0) + 1));
  return map;
};
for (let changed = true; changed; ) {
  changed = false;
  const live = [...counts().keys()];
  outer: for (const a of live) {
    for (const b of live) {
      if (a < b && distance(centers[a], centers[b]) < mergeDistance) {
        remap(b, a);
        changed = true;
        break outer;
      }
    }
  }
}
for (const [colorIndex, count] of counts()) {
  if (count >= 6) continue;
  const others = [...counts().keys()].filter((key) => key !== colorIndex);
  const nearest = others.sort((a, b) => distance(centers[colorIndex], centers[a]) - distance(centers[colorIndex], centers[b]))[0];
  if (nearest !== undefined) remap(colorIndex, nearest);
}
for (let pass = 0; pass < 2; pass += 1) {
  const g = grid();
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const neighbors = [g[r - 1]?.[c], g[r + 1]?.[c], g[r]?.[c - 1], g[r]?.[c + 1]].filter((v) => v !== undefined);
      if (neighbors.includes(g[r][c])) continue;
      const tally = new Map();
      neighbors.forEach((v) => tally.set(v, (tally.get(v) ?? 0) + 1));
      const [winner, votes] = [...tally.entries()].sort((a, b) => b[1] - a[1])[0];
      if (votes >= 2) assignment[r * SIZE + c] = winner;
    }
  }
}

/* ---------- 5. palette hex = average real RGB of each final cluster ---------- */
const chars = 'abcdefghijklmnopqrstuvwxyz';
const used = [...counts().keys()].sort((a, b) => counts().get(b) - counts().get(a));
const legend = {};
const charFor = new Map();
used.forEach((colorIndex, index) => {
  const members = cells.filter((_, cellIndex) => assignment[cellIndex] === colorIndex);
  const avg = [0, 1, 2].map((k) => Math.round(members.reduce((sum, m) => sum + m.rgb[k], 0) / members.length));
  legend[chars[index]] = `#${avg.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  charFor.set(colorIndex, chars[index]);
});
const rows = grid().map((row) => row.map((value) => charFor.get(value)).join(''));

await mkdir('src/art', { recursive: true });
await writeFile(`src/art/${name}.json`, `${JSON.stringify({ rows, legend }, null, 2)}\n`);

if (previewPath) {
  const scale = 16;
  const pixels = Buffer.alloc(SIZE * scale * SIZE * scale * 3);
  rows.forEach((row, r) =>
    [...row].forEach((char, c) => {
      const hex = legend[char];
      const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      for (let y = 0; y < scale; y += 1) {
        for (let x = 0; x < scale; x += 1) {
          const edge = x === 0 || y === 0;
          const i = ((r * scale + y) * SIZE * scale + (c * scale + x)) * 3;
          pixels[i] = edge ? rgb[0] * 0.8 : rgb[0];
          pixels[i + 1] = edge ? rgb[1] * 0.8 : rgb[1];
          pixels[i + 2] = edge ? rgb[2] * 0.8 : rgb[2];
        }
      }
    }),
  );
  await mkdir(path.dirname(previewPath), { recursive: true });
  await sharp(pixels, { raw: { width: SIZE * scale, height: SIZE * scale, channels: 3 } }).png().toFile(previewPath);
}

console.log(`${name}: ${Object.keys(legend).length} colors -> src/art/${name}.json, public/postcards/${name}.jpg`);
