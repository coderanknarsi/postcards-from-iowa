// Converts a pixel-art illustration into a campaign board (36x36 max for the campaign) with a tier-sized palette.
//
// Usage:
//   node scripts/illustration-to-board.mjs <image> <scene-id> [--width 40|native] [--height 32] [--max 36] [--colors 12]
//        [--key #ff00ff] [--key-tolerance 30] [--focus 0.5,0.5] [--merge 9] [--preview out.png]
//
// - --width native (recommended for AI pixel art) detects the illustration's own painted pixel grid and makes one
//   board tile per painted pixel, so shapes are never sliced; --max caps the result (nearest-neighbor shrink).
// - Otherwise the picture is cover-cropped to width:height and sampled into that many cells. Each cell takes the
//   medoid of its interior samples, so cells that straddle two painted pixels stay crisp instead of blending.
// - Colors are clustered with k-means++ in CIELAB, look-alike shades are merged, tiny clusters absorbed.
// - --key paints a flat background color (e.g. magenta) that becomes empty cells, giving the board the subject's
//   silhouette. Boards narrower or shorter than their square backing grid are centered with empty padding.
//
// Writes src/art/campaign-art.json[<scene-id>] = { rows, legend } (square, '.' = empty cell).
import sharp from 'sharp';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

const args = process.argv.slice(2);
const [input, id] = args;
if (!input || !id) {
  console.error('Usage: node scripts/illustration-to-board.mjs <image> <scene-id> [--width 40] [--height 40] [--colors 12] [--key #ff00ff]');
  process.exit(1);
}
const option = (flag, fallback) => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : fallback;
};
const MAX = 40;
// --width native: detect the illustration's own painted pixel grid and use one board tile per painted pixel.
// --width fit [--range 18,40]: like native, but picks the grid by cell color purity (more robust for AI art).
const fitGrid = option('--width', '') === 'fit';
const nativeGrid = option('--width', '') === 'native' || fitGrid;
const nativeMax = Math.max(8, Math.min(MAX, Number(option('--max', '36'))));
let W = nativeGrid ? 0 : Math.max(8, Math.min(MAX, Math.round(Number(option('--width', '40')))));
let H = nativeGrid ? 0 : Math.max(8, Math.min(MAX, Math.round(Number(option('--height', String(W))))));
const colorCount = Math.max(4, Math.min(16, Number(option('--colors', '12'))));
const mergeDistance = Number(option('--merge', '9'));
const [focusX, focusY] = option('--focus', '0.5,0.5').split(',').map(Number);
const meta = await sharp(input).metadata();
const transparent = meta.hasAlpha && !(await sharp(input).stats()).isOpaque;
const keyHex = args.includes('--no-key') ? null : (option('--key', null) ?? (transparent ? '#ff00ff' : null));
// CIELAB distance from the key color that still counts as background (lower when the subject has near-key tones).
const keyTolerance = Number(option('--key-tolerance', '30'));
const previewPath = option('--preview', null);
const OUT = 'src/art/campaign-art.json';

/* ---------- color math ---------- */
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
const hexRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const keyLab = keyHex ? rgbToLab(hexRgb(keyHex)) : null;

/* ---------- 1. sample cells ---------- */
const SUB = 8;

/** Medoid of a cell's samples (or null when mostly key color), so cells stay crisp instead of blending. */
function cellFromSamples(samples) {
  const labs = samples.map(rgbToLab);
  const keyed = keyLab ? labs.filter((lab) => distance(lab, keyLab) < keyTolerance).length : 0;
  if (keyed > labs.length / 2) return null;
  const pool = keyLab
    ? labs.map((lab, i) => [lab, samples[i]]).filter(([lab]) => distance(lab, keyLab) >= keyTolerance)
    : labs.map((lab, i) => [lab, samples[i]]);
  let best = 0;
  let bestScore = Infinity;
  pool.forEach(([lab], index) => {
    const score = pool.reduce((sum, [other]) => sum + distance(lab, other), 0);
    if (score < bestScore) {
      bestScore = score;
      best = index;
    }
  });
  return { lab: pool[best][0], rgb: pool[best][1] };
}

/** Finds the painted pixel pitch and phase along one axis from an edge-strength profile (18-48 cells across). */
function detectPitch(profile, fixedPitch) {
  const at = (pos) => {
    const i = Math.round(pos);
    return Math.max(profile[i - 1] ?? 0, profile[i] ?? 0, profile[i + 1] ?? 0);
  };
  let best = { pitch: 32, phase: 0, score: -Infinity };
  const from = fixedPitch ?? profile.length / 48;
  const to = fixedPitch ?? profile.length / 18;
  for (let pitch = from; pitch <= to; pitch += 0.1) {
    for (let phase = 0; phase < pitch; phase += 1) {
      let onGrid = 0;
      let between = 0;
      let count = 0;
      for (let pos = phase; pos + pitch / 2 < profile.length; pos += pitch) {
        onGrid += at(pos);
        between += at(pos + pitch / 2);
        count += 1;
      }
      // A multiple of the true pitch also has edges halfway between its lines, so it scores low here.
      const score = (onGrid - between) / count;
      if (score > best.score) best = { pitch, phase, score };
    }
  }
  return best;
}

let cells = [];
if (nativeGrid) {
  const { data: full, info } = await sharp(input)
    .flatten({ background: keyHex ?? '#ffffff' })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const px = (x, y) => {
    const i = (y * info.width + x) * info.channels;
    return [full[i], full[i + 1], full[i + 2]];
  };
  const diff = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
  const colProfile = Array.from({ length: info.width }, (_, x) => {
    if (x === 0) return 0;
    let sum = 0;
    for (let y = 0; y < info.height; y += 2) sum += diff(px(x, y), px(x - 1, y));
    return sum;
  });
  const rowProfile = Array.from({ length: info.height }, (_, y) => {
    if (y === 0) return 0;
    let sum = 0;
    for (let x = 0; x < info.width; x += 2) sum += diff(px(x, y), px(x, y - 1));
    return sum;
  });
  const fixedPitch = Number(option('--pitch', '')) || undefined;
  const gx = detectPitch(colProfile, fixedPitch);
  const gy = detectPitch(rowProfile, fixedPitch);
  // Square pixels: use the more confident axis's pitch for both so they stay aligned.
  let pitch = gx.score >= gy.score ? gx.pitch : gy.pitch;
  gx.phase = detectPitch(colProfile, pitch).phase;
  gy.phase = detectPitch(rowProfile, pitch).phase;
  if (fitGrid && !fixedPitch) {
    // Purity search: the right grid puts each cell inside one painted pixel, so its samples share one color.
    // Multiples of the true grid are just as pure, so take the coarsest grid that is nearly as pure as the best.
    const purity = (p, phx, phy) => {
      let pure = 0;
      let total = 0;
      for (let y0 = phy; y0 + p <= info.height; y0 += p) {
        for (let x0 = phx; x0 + p <= info.width; x0 += p) {
          const counts = new Map();
          for (let fy = 0.25; fy <= 0.75; fy += 0.125) {
            for (let fx = 0.25; fx <= 0.75; fx += 0.125) {
              const [r, g, b] = px(Math.round(x0 + fx * p), Math.round(y0 + fy * p));
              const k = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
              counts.set(k, (counts.get(k) ?? 0) + 1);
            }
          }
          pure += Math.max(...counts.values()) / 25;
          total += 1;
        }
      }
      return pure / total;
    };
    const [lo, hi] = option('--range', '18,40').split(',').map(Number);
    const candidates = [];
    for (let n = lo; n <= hi; n += 1) {
      const p = Math.min(info.width, info.height) / n;
      let best = { n, p, score: -1, phx: 0, phy: 0 };
      for (let phx = 0; phx < p; phx += p / 4) {
        for (let phy = 0; phy < p; phy += p / 4) {
          const score = purity(p, phx, phy);
          if (score > best.score) best = { n, p, score, phx, phy };
        }
      }
      candidates.push(best);
    }
    const top = Math.max(...candidates.map((c) => c.score));
    const chosen = candidates.find((c) => c.score >= top - 0.015);
    pitch = chosen.p;
    gx.phase = chosen.phx;
    gy.phase = chosen.phy;
    console.log(`grid fit: ${chosen.n} cells (purity ${(chosen.score * 100).toFixed(1)}%, best ${(top * 100).toFixed(1)}%)`);
  }
  const cols = [];
  for (let x = gx.phase - pitch * Math.ceil(gx.phase / pitch); x + pitch <= info.width + 1; x += pitch) if (x >= -pitch * 0.3) cols.push(x);
  const rowsAt = [];
  for (let y = gy.phase - pitch * Math.ceil(gy.phase / pitch); y + pitch <= info.height + 1; y += pitch) if (y >= -pitch * 0.3) rowsAt.push(y);
  let grid = rowsAt.map((y0) =>
    cols.map((x0) => {
      const samples = [];
      for (let fy = 0.3; fy <= 0.7; fy += 0.1) {
        for (let fx = 0.3; fx <= 0.7; fx += 0.1) {
          const x = Math.min(info.width - 1, Math.max(0, Math.round(x0 + fx * pitch)));
          const y = Math.min(info.height - 1, Math.max(0, Math.round(y0 + fy * pitch)));
          samples.push(px(x, y));
        }
      }
      return cellFromSamples(samples);
    }),
  );
  // Silhouettes: drop empty margins around the subject.
  if (keyLab) {
    while (grid.length && grid[0].every((cell) => !cell)) grid.shift();
    while (grid.length && grid[grid.length - 1].every((cell) => !cell)) grid.pop();
    const used = (c) => grid.some((row) => row[c]);
    while (grid[0]?.length && !used(0)) grid = grid.map((row) => row.slice(1));
    while (grid[0]?.length && !used(grid[0].length - 1)) grid = grid.map((row) => row.slice(0, -1));
  } else {
    // Scenes fill the whole board: trim a stray partial row/column so the grid is square (no empty padding).
    const side = Math.min(grid.length, grid[0].length);
    const top = Math.floor((grid.length - side) / 2);
    const left = Math.floor((grid[0].length - side) / 2);
    grid = grid.slice(top, top + side).map((row) => row.slice(left, left + side));
  }
  // Shrink oversized grids (to --max, or exactly --size) by area-majority vote: each board tile takes the most
  // common painted color in its block, which keeps flat shapes clean instead of aliasing like point sampling.
  const target = Number(option('--size', '')) || 0;
  const scale = target ? Math.min(1, target / Math.max(grid.length, grid[0].length)) : Math.min(1, nativeMax / Math.max(grid.length, grid[0].length));
  H = Math.max(1, Math.round(grid.length * scale));
  W = Math.max(1, Math.round(grid[0].length * scale));
  console.log(`detected ${grid[0].length}x${grid.length} painted pixels (pitch ${pitch.toFixed(1)}px)${scale < 1 ? `, shrunk to ${W}x${H}` : ''}`);
  const keyOf = (cell) => (cell ? ((cell.rgb[0] >> 4) << 8) | ((cell.rgb[1] >> 4) << 4) | (cell.rgb[2] >> 4) : -1);
  for (let r = 0; r < H; r += 1) {
    for (let c = 0; c < W; c += 1) {
      const y0 = Math.floor((r * grid.length) / H);
      const y1 = Math.max(y0 + 1, Math.floor(((r + 1) * grid.length) / H));
      const x0 = Math.floor((c * grid[0].length) / W);
      const x1 = Math.max(x0 + 1, Math.floor(((c + 1) * grid[0].length) / W));
      const votes = new Map();
      for (let y = y0; y < y1; y += 1) {
        for (let x = x0; x < x1; x += 1) {
          const cell = grid[y]?.[x] ?? null;
          const k = keyOf(cell);
          const entry = votes.get(k) ?? { cell, n: 0 };
          entry.n += 1;
          votes.set(k, entry);
        }
      }
      cells.push([...votes.values()].sort((a, b) => b.n - a.n)[0].cell);
    }
  }
} else {
  const targetRatio = W / H;
  let cropW = meta.width;
  let cropH = Math.round(cropW / targetRatio);
  if (cropH > meta.height) {
    cropH = meta.height;
    cropW = Math.round(cropH * targetRatio);
  }
  const crop = {
    left: Math.round((meta.width - cropW) * Math.max(0, Math.min(1, focusX))),
    top: Math.round((meta.height - cropH) * Math.max(0, Math.min(1, focusY))),
    width: cropW,
    height: cropH,
  };
  // Silhouettes: trim the key-colored margin and fit the whole subject; scenes: cover-crop to the board's aspect.
  const pipeline = keyHex
    ? sharp(await sharp(await sharp(input).flatten({ background: keyHex }).png().toBuffer()).trim({ background: keyHex, threshold: 40 }).toBuffer())
        .resize(W * SUB, H * SUB, { fit: 'contain', background: keyHex, kernel: 'nearest' })
    : sharp(input).extract(crop).resize(W * SUB, H * SUB, { kernel: 'nearest' });
  const { data } = await pipeline
    .flatten({ background: keyHex ?? '#ffffff' })
    .raw()
    .toBuffer({ resolveWithObject: true });
  for (let r = 0; r < H; r += 1) {
    for (let c = 0; c < W; c += 1) {
      const samples = [];
      for (let dy = 1; dy < SUB - 1; dy += 1) {
        for (let dx = 1; dx < SUB - 1; dx += 1) {
          const i = ((r * SUB + dy) * W * SUB + (c * SUB + dx)) * 3;
          samples.push([data[i], data[i + 1], data[i + 2]]);
        }
      }
      cells.push(cellFromSamples(samples));
    }
  }
}
const solid = cells.map((cell, index) => [cell, index]).filter(([cell]) => cell);

/* ---------- 2. k-means palette (deterministic k-means++) ---------- */
let seed = 1234;
const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const K = colorCount + 4;
const centers = [solid[Math.floor(random() * solid.length)][0].lab];
while (centers.length < K) {
  const weights = solid.map(([cell]) => Math.min(...centers.map((center) => distance(cell.lab, center))) ** 2);
  const total = weights.reduce((a, b) => a + b, 0);
  if (total === 0) break;
  let pick = random() * total;
  let index = 0;
  while (pick > weights[index]) pick -= weights[index++];
  centers.push(solid[Math.min(index, solid.length - 1)][0].lab);
}
let assignment = new Array(cells.length).fill(-1);
const nearestCenter = (lab) => {
  let bestIndex = 0;
  centers.forEach((center, index) => {
    if (distance(lab, center) < distance(lab, centers[bestIndex])) bestIndex = index;
  });
  return bestIndex;
};
for (let iteration = 0; iteration < 40; iteration += 1) {
  solid.forEach(([cell, index]) => {
    assignment[index] = nearestCenter(cell.lab);
  });
  centers.forEach((_, ci) => {
    const members = solid.filter(([, index]) => assignment[index] === ci);
    if (members.length === 0) return;
    centers[ci] = [0, 1, 2].map((k) => members.reduce((sum, [m]) => sum + m.lab[k], 0) / members.length);
  });
}

/* ---------- 3. merge to the target palette size, absorb tiny clusters ---------- */
const counts = () => {
  const map = new Map();
  assignment.forEach((value) => {
    if (value >= 0) map.set(value, (map.get(value) ?? 0) + 1);
  });
  return map;
};
const remap = (from, to) => {
  assignment = assignment.map((value) => (value === from ? to : value));
  const members = solid.filter(([, index]) => assignment[index] === to);
  centers[to] = [0, 1, 2].map((k) => members.reduce((sum, [m]) => sum + m.lab[k], 0) / members.length);
};
const closestPair = () => {
  const live = [...counts().keys()];
  let pair = null;
  let best = Infinity;
  for (const a of live) {
    for (const b of live) {
      if (a >= b) continue;
      const d = distance(centers[a], centers[b]);
      if (d < best) {
        best = d;
        pair = [a, b];
      }
    }
  }
  return { pair, best };
};
const minCount = Math.max(5, Math.round(solid.length / 220));
for (let guard = 0; guard < 64; guard += 1) {
  const map = counts();
  const tiny = [...map.entries()].find(([, count]) => count < minCount);
  if (tiny) {
    const [ci] = tiny;
    const others = [...map.keys()].filter((key) => key !== ci);
    const nearest = others.sort((a, b) => distance(centers[ci], centers[a]) - distance(centers[ci], centers[b]))[0];
    const bigger = (map.get(nearest) ?? 0) >= tiny[1] ? nearest : ci;
    remap(bigger === nearest ? ci : nearest, bigger);
    continue;
  }
  const { pair, best } = closestPair();
  if (!pair) break;
  if (map.size > colorCount || best < mergeDistance) {
    const [a, b] = pair;
    remap((map.get(a) ?? 0) >= (map.get(b) ?? 0) ? b : a, (map.get(a) ?? 0) >= (map.get(b) ?? 0) ? a : b);
    continue;
  }
  break;
}

/* ---------- 4. lone speckle cleanup (keeps 1-pixel lines that touch their own color) ---------- */
const at = (r, c) => (r < 0 || c < 0 || r >= H || c >= W ? undefined : assignment[r * W + c]);
for (let r = 0; r < H; r += 1) {
  for (let c = 0; c < W; c += 1) {
    const self = at(r, c);
    if (self < 0) continue;
    const around = [at(r - 1, c), at(r + 1, c), at(r, c - 1), at(r, c + 1), at(r - 1, c - 1), at(r - 1, c + 1), at(r + 1, c - 1), at(r + 1, c + 1)].filter(
      (v) => v !== undefined && v >= 0,
    );
    if (around.includes(self)) continue;
    const tally = new Map();
    around.forEach((v) => tally.set(v, (tally.get(v) ?? 0) + 1));
    const [winner] = [...tally.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
    if (winner !== undefined) assignment[r * W + c] = winner;
  }
}

/* ---------- 5. palette, square backing grid, output ---------- */
const chars = 'abcdefghijklmnopqrstuvwxyz';
const finalCounts = counts();
const used = [...finalCounts.keys()].sort((a, b) => finalCounts.get(b) - finalCounts.get(a));
const legend = {};
const charFor = new Map();
used.forEach((ci, index) => {
  const members = solid.filter(([, i]) => assignment[i] === ci);
  const avg = [0, 1, 2].map((k) => Math.round(members.reduce((sum, [m]) => sum + m.rgb[k], 0) / members.length));
  legend[chars[index]] = `#${avg.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  charFor.set(ci, chars[index]);
});
const SIDE = Math.max(W, H);
const padTop = Math.floor((SIDE - H) / 2);
const padLeft = Math.floor((SIDE - W) / 2);
const rows = Array.from({ length: SIDE }, (_, r) =>
  Array.from({ length: SIDE }, (__, c) => {
    const y = r - padTop;
    const x = c - padLeft;
    if (y < 0 || x < 0 || y >= H || x >= W) return '.';
    const value = assignment[y * W + x];
    return value < 0 ? '.' : charFor.get(value);
  }).join(''),
);

let library = {};
try {
  library = JSON.parse(await readFile(OUT, 'utf8'));
} catch {
  library = {};
}
library[id] = { rows, legend };
const sorted = Object.fromEntries(Object.keys(library).sort().map((key) => [key, library[key]]));
await writeFile(OUT, `${JSON.stringify(sorted, null, 1)}\n`);

if (previewPath) {
  const scale = 14;
  const px = SIDE * scale;
  const pixels = Buffer.alloc(px * px * 3, 0xf3);
  rows.forEach((row, r) =>
    [...row].forEach((char, c) => {
      if (char === '.') return;
      const rgb = hexRgb(legend[char]);
      for (let y = 0; y < scale; y += 1) {
        for (let x = 0; x < scale; x += 1) {
          const edge = x === scale - 1 || y === scale - 1;
          const i = ((r * scale + y) * px + (c * scale + x)) * 3;
          pixels[i] = edge ? rgb[0] * 0.75 : rgb[0];
          pixels[i + 1] = edge ? rgb[1] * 0.75 : rgb[1];
          pixels[i + 2] = edge ? rgb[2] * 0.75 : rgb[2];
        }
      }
    }),
  );
  await mkdir(path.dirname(previewPath), { recursive: true });
  await sharp(pixels, { raw: { width: px, height: px, channels: 3 } }).png().toFile(previewPath);
}

const tiles = rows.join('').replace(/\./g, '').length;
console.log(`${id}: ${W}x${H} in ${SIDE}x${SIDE}, ${Object.keys(legend).length} colors, ${tiles} tiles -> ${OUT}`);
