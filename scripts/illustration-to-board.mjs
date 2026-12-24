// Converts a pixel-art illustration into a campaign board (38x38 default max, 40x40 hard cap) with a tier-sized palette.
//
// Usage:
//   node scripts/illustration-to-board.mjs <image> <scene-id> [--width 30|native|fit] [--height 30] [--max 38] [--colors 7]
//        [--key #ff00ff|auto] [--key-tolerance 26] [--focus 0.5,0.5] [--merge 18]
//        [--preserve-outline] [--outline-hex #241c2b] [--auto-outline] [--vivid]
//        [--shape square|cutout|stamp|circle] [--stamp-color #f5ebd6] [--circle-ring #c9963a|none]
//        [--ensure-peel] [--sticker-rim #f6efe0] [--min-tiles 8] [--preview out.png]
//        [--no-write] [--board-json staged.json] [--out path/to/campaign-art.json]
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
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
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
const nativeMax = Math.max(8, Math.min(MAX, Number(option('--max', '38'))));
const shapeMode = option('--shape', 'square'); // 'square' | 'cutout' | 'stamp' | 'circle'
const preserveOutline = args.includes('--preserve-outline');
const stampPad = shapeMode === 'stamp' ? (preserveOutline ? 3 : 2) : 0;
let W = nativeGrid ? 0 : Math.max(8, Math.min(MAX, Math.round(Number(option('--width', '40')))) - stampPad * 2);
let H = nativeGrid ? 0 : Math.max(8, Math.min(MAX, Math.round(Number(option('--height', String(Number(option('--width', '40'))))))) - stampPad * 2);
const colorCount = Math.max(4, Math.min(16, Number(option('--colors', '12'))));
const mergeDistance = Number(option('--merge', '9'));
const [focusX, focusY] = option('--focus', '0.5,0.5').split(',').map(Number);
const autoOutline = args.includes('--auto-outline');
const ensurePeel = args.includes('--ensure-peel');
const peelMax = Math.max(1, Number(option('--peel-max', '3')));
const outlineHex = option('--outline-hex', '#241d2e');
const stampBorderHex = option('--stamp-color', '#f4ead2');
const circleRingOpt = option('--circle-ring', '#c9963a');
const circleRingHex = circleRingOpt && circleRingOpt.toLowerCase() !== 'none' ? circleRingOpt : null;
const stickerRimHex = option('--sticker-rim', '#f6efe0');
const vividBoost = args.includes('--vivid');
const minTilesOpt = Number(option('--min-tiles', '0'));
const meta = await sharp(input).metadata();
const transparent = meta.hasAlpha && !(await sharp(input).stats()).isOpaque;
const rawKeyOpt = args.includes('--no-key') ? null : option('--key', null);
const keyAuto = rawKeyOpt === 'auto' || (shapeMode === 'cutout' && !rawKeyOpt && !transparent);
const keyHex = keyAuto ? null : (rawKeyOpt ?? (transparent ? '#ff00ff' : null));
// CIELAB distance from the key color that still counts as background (lower when the subject has near-key tones).
const keyTolerance = Number(option('--key-tolerance', keyAuto ? '24' : '30'));
const previewPath = option('--preview', null);
const boardJsonPath = option('--board-json', null);
const noWrite = args.includes('--no-write');
const OUT = option('--out', 'src/art/campaign-art.json');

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
const rgbToHex = (rgb) => `#${rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
const boostRgb = ([r, g, b], sat = 1.2) => {
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  // Skip near-neutrals (whites, creams, dark outlines, stone grays) so only true hues pop.
  if (max - min < 18) return [r, g, b];
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return [clamp(luma + (r - luma) * sat), clamp(luma + (g - luma) * sat), clamp(luma + (b - luma) * sat)];
};
// True dark plum / charcoal / near-black outline ink (excludes dark greens, deep navies, and warm medium browns).
const isOutlineLab = (lab) => {
  const [L, a, b] = lab;
  const chroma = Math.hypot(a, b);
  if (L < 14 && chroma < 22) return true;
  if (L < 25 && chroma < 14) return true;
  // Colony Flow dark plum ink (#241d2e, #2a2233, #2c1e2e, #46334a): dark L < 27, purple-leaning, non-warm.
  if (L < 27 && chroma < 20 && a >= -2 && a <= 17 && b >= -16 && b <= 3) return true;
  return false;
};
const isDarkNeutralCluster = (lab) => isOutlineLab(lab) || (lab[0] < 26 && Math.hypot(lab[1], lab[2]) < 16);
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
  if (preserveOutline) {
    const darks = pool.filter(([lab]) => isOutlineLab(lab));
    if (darks.length >= pool.length * 0.42) {
      // Pick the darkest ink sample so crisp outlines never wash out into surrounding warm tones.
      darks.sort((a, b) => a[0][0] - b[0][0]);
      return { lab: darks[0][0], rgb: darks[0][1] };
    }
  }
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
  // Shrink oversized grids (to --max minus stamp padding, or exactly --size) by area-majority vote: each board tile takes
  // the most common painted color in its block, keeping flat shapes clean and ensuring final SIDE <= nativeMax.
  const target = Number(option('--size', '')) || 0;
  const maxInner = Math.max(8, nativeMax - stampPad * 2);
  const scale = target
    ? Math.min(1, Math.max(8, target - stampPad * 2) / Math.max(grid.length, grid[0].length))
    : Math.min(1, maxInner / Math.max(grid.length, grid[0].length));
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
      let blockTotal = 0;
      let darkCount = 0;
      let darkestCell = null;
      for (let y = y0; y < y1; y += 1) {
        for (let x = x0; x < x1; x += 1) {
          const cell = grid[y]?.[x] ?? null;
          blockTotal += 1;
          if (preserveOutline && cell && isOutlineLab(cell.lab)) {
            darkCount += 1;
            if (!darkestCell || cell.lab[0] < darkestCell.lab[0]) darkestCell = cell;
          }
          const k = keyOf(cell);
          const entry = votes.get(k) ?? { cell, n: 0 };
          entry.n += 1;
          votes.set(k, entry);
        }
      }
      // Preserve crisp 1px dark outlines when shrinking oversized paintings (e.g. 2 of 4 cells in a 2x2 block).
      if (preserveOutline && darkestCell && blockTotal > 1 && darkCount >= blockTotal * 0.45) {
        cells.push(darkestCell);
      } else {
        cells.push([...votes.values()].sort((a, b) => b.n - a.n)[0].cell);
      }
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

/* ---------- 1b. exterior flood-fill cutout (--key auto) ---------- */
if (keyAuto) {
  const cornerIdx = [0, W - 1, (H - 1) * W, H * W - 1].filter((i) => cells[i]);
  // Pick the most common corner color as the exterior backdrop reference.
  let refLab = cells[cornerIdx[0]]?.lab ?? null;
  if (cornerIdx.length >= 2) {
    let bestScore = Infinity;
    for (const i of cornerIdx) {
      const score = cornerIdx.reduce((sum, j) => sum + distance(cells[i].lab, cells[j].lab), 0);
      if (score < bestScore) {
        bestScore = score;
        refLab = cells[i].lab;
      }
    }
  }
  if (refLab) {
    const visited = new Uint8Array(W * H);
    const queue = [];
    const pushIfBg = (r, c) => {
      if (r < 0 || c < 0 || r >= H || c >= W) return;
      const idx = r * W + c;
      if (visited[idx] || !cells[idx]) return;
      if (distance(cells[idx].lab, refLab) <= keyTolerance) {
        visited[idx] = 1;
        queue.push(idx);
      }
    };
    for (let c = 0; c < W; c += 1) { pushIfBg(0, c); pushIfBg(H - 1, c); }
    for (let r = 0; r < H; r += 1) { pushIfBg(r, 0); pushIfBg(r, W - 1); }
    let head = 0;
    while (head < queue.length) {
      const idx = queue[head++];
      const r = Math.floor(idx / W);
      const c = idx % W;
      pushIfBg(r - 1, c);
      pushIfBg(r + 1, c);
      pushIfBg(r, c - 1);
      pushIfBg(r, c + 1);
    }
    let removed = 0;
    for (let i = 0; i < visited.length; i += 1) {
      if (visited[i]) {
        cells[i] = null;
        removed += 1;
      }
    }
    // If the backdrop is pure chroma-key hot magenta (#FF00FF), also clear enclosed interior magenta holes
    // (e.g. gap between a flagpole and cottage, or inside a handle) so zero neon pink pixels remain.
    const cornerRgb = cells[cornerIdx[0]]?.rgb ?? (() => {
      // Fallback: check refLab's chroma (hot magenta has very high +a and strongly negative b)
      return null;
    })();
    const isChromaMagenta = refLab[1] > 60 && refLab[2] < -40;
    if (isChromaMagenta) {
      for (let i = 0; i < cells.length; i += 1) {
        if (cells[i] && distance(cells[i].lab, refLab) <= keyTolerance + 6) {
          cells[i] = null;
          removed += 1;
        }
      }
    }
    void cornerRgb;
    console.log(`auto-key flood-fill: cleared ${removed} background cells${isChromaMagenta ? ' (magenta chroma-key)' : ''}`);
  }
}

/* ---------- 1c. preserve dark ink outline pixels before k-means ---------- */
const OUTLINE_CLUSTER = 999;
const outlineMask = new Uint8Array(cells.length);
if (preserveOutline) {
  let inkCount = 0;
  let solidCount = 0;
  for (let i = 0; i < cells.length; i += 1) {
    if (!cells[i]) continue;
    solidCount += 1;
    if (isOutlineLab(cells[i].lab)) {
      outlineMask[i] = 1;
      inkCount += 1;
    }
  }
  // Reserve a dedicated crisp ink slot when meaningful linework is present (without swallowing a dark-background image).
  if (inkCount < 8 || inkCount > solidCount * 0.42) {
    outlineMask.fill(0);
    if (inkCount > solidCount * 0.42) {
      console.log(`skipped outline reservation (${inkCount}/${solidCount} dark cells exceed linework share)`);
    }
  } else {
    console.log(`preserved ${inkCount} crisp dark outline cells`);
  }
}
const hasReservedOutline = outlineMask.some((v) => v === 1);
const solid = cells
  .map((cell, index) => [cell, index])
  .filter(([cell, index]) => cell && !outlineMask[index]);
const targetColorSlots = Math.max(3, colorCount - (hasReservedOutline ? 1 : 0));

/* ---------- 2. k-means palette (deterministic k-means++) ---------- */
let seed = 1234;
const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const K = targetColorSlots + 4;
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
for (let i = 0; i < cells.length; i += 1) if (outlineMask[i]) assignment[i] = OUTLINE_CLUSTER;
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
    if (value >= 0 && value !== OUTLINE_CLUSTER) map.set(value, (map.get(value) ?? 0) + 1);
  });
  return map;
};
const remap = (from, to) => {
  assignment = assignment.map((value) => (value === from ? to : value));
  const members = solid.filter(([, index]) => assignment[index] === to);
  if (members.length > 0) {
    centers[to] = [0, 1, 2].map((k) => members.reduce((sum, [m]) => sum + m.lab[k], 0) / members.length);
  }
};
const closestPair = (allowDarkWarmMerge = false) => {
  const live = [...counts().keys()];
  let pair = null;
  let best = Infinity;
  for (const a of live) {
    for (const b of live) {
      if (a >= b) continue;
      if (!allowDarkWarmMerge && preserveOutline) {
        const aDark = isDarkNeutralCluster(centers[a]);
        const bDark = isDarkNeutralCluster(centers[b]);
        // Never fuse dark charcoal/plum outline tones into warm medium browns or brighter fills.
        if (aDark !== bDark) {
          const other = aDark ? centers[b] : centers[a];
          if (other[0] >= 28 || Math.hypot(other[1], other[2]) >= 18) continue;
        }
      }
      const d = distance(centers[a], centers[b]);
      if (d < best) {
        best = d;
        pair = [a, b];
      }
    }
  }
  return { pair, best };
};
const minCount = minTilesOpt > 0 ? minTilesOpt : Math.max(preserveOutline ? 8 : 5, Math.round(solid.length / 220));
for (let guard = 0; guard < 64; guard += 1) {
  const map = counts();
  const tiny = [...map.entries()].find(([, count]) => count < minCount);
  if (tiny && map.size > 2) {
    const [ci] = tiny;
    const others = [...map.keys()].filter((key) => key !== ci);
    const nearest = others.sort((a, b) => distance(centers[ci], centers[a]) - distance(centers[ci], centers[b]))[0];
    const bigger = (map.get(nearest) ?? 0) >= tiny[1] ? nearest : ci;
    remap(bigger === nearest ? ci : nearest, bigger);
    continue;
  }
  let { pair, best } = closestPair(false);
  // Only fall back to merging across the dark-outline barrier if we strictly exceed targetColorSlots.
  if (!pair && map.size > targetColorSlots) {
    ({ pair, best } = closestPair(true));
  }
  if (!pair) break;
  if (map.size > targetColorSlots || best < mergeDistance) {
    const [a, b] = pair;
    remap((map.get(a) ?? 0) >= (map.get(b) ?? 0) ? b : a, (map.get(a) ?? 0) >= (map.get(b) ?? 0) ? a : b);
    continue;
  }
  break;
}

/* ---------- 4. lone speckle cleanup (keeps 1-pixel lines & reserved outlines) ---------- */
const at = (r, c) => (r < 0 || c < 0 || r >= H || c >= W ? undefined : assignment[r * W + c]);
for (let r = 0; r < H; r += 1) {
  for (let c = 0; c < W; c += 1) {
    const self = at(r, c);
    if (self < 0 || self === OUTLINE_CLUSTER) continue;
    const around = [at(r - 1, c), at(r + 1, c), at(r, c - 1), at(r, c + 1), at(r - 1, c - 1), at(r - 1, c + 1), at(r + 1, c - 1), at(r + 1, c + 1)].filter(
      (v) => v !== undefined && v >= 0,
    );
    if (around.includes(self)) continue;
    const tally = new Map();
    around.forEach((v) => {
      if (v !== OUTLINE_CLUSTER) tally.set(v, (tally.get(v) ?? 0) + 1);
    });
    const [winner] = [...tally.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
    if (winner !== undefined) assignment[r * W + c] = winner;
  }
}

/* ---------- 5. palette, square backing grid, shape framing, output ---------- */
const chars = 'abcdefghijklmnopqrstuvwxyz';
const finalCounts = counts();
const used = [...finalCounts.keys()].sort((a, b) => finalCounts.get(b) - finalCounts.get(a));
const legend = {};
const charFor = new Map();
used.forEach((ci, index) => {
  const members = solid.filter(([, i]) => assignment[i] === ci);
  let avg = [0, 1, 2].map((k) => Math.round(members.reduce((sum, [m]) => sum + m.rgb[k], 0) / members.length));
  if (vividBoost) avg = boostRgb(avg, 1.18);
  legend[chars[index]] = rgbToHex(avg);
  charFor.set(ci, chars[index]);
});
let inkChar = null;
if (hasReservedOutline || autoOutline) {
  inkChar = chars[Object.keys(legend).length];
  legend[inkChar] = outlineHex;
  charFor.set(OUTLINE_CLUSTER, inkChar);
}
const SIDE = Math.max(W, H) + stampPad * 2;
const padTop = Math.floor((SIDE - H) / 2);
const padLeft = Math.floor((SIDE - W) / 2);
let gridChars = Array.from({ length: SIDE }, (_, r) =>
  Array.from({ length: SIDE }, (__, c) => {
    const y = r - padTop;
    const x = c - padLeft;
    if (y < 0 || x < 0 || y >= H || x >= W) return '.';
    const value = assignment[y * W + x];
    return value < 0 ? '.' : charFor.get(value);
  }),
);

// Optional --auto-outline: trace a clean 1px dark outline around cutout silhouette edges
if (autoOutline && inkChar) {
  const next = gridChars.map((row) => row.slice());
  for (let r = 0; r < SIDE; r += 1) {
    for (let c = 0; c < SIDE; c += 1) {
      if (gridChars[r][c] !== '.') continue;
      const touchesSolid =
        (r > 0 && gridChars[r - 1][c] !== '.') ||
        (r < SIDE - 1 && gridChars[r + 1][c] !== '.') ||
        (c > 0 && gridChars[r][c - 1] !== '.') ||
        (c < SIDE - 1 && gridChars[r][c + 1] !== '.');
      if (touchesSolid) next[r][c] = inkChar;
    }
  }
  gridChars = next;
}

// Optional --shape stamp: iconic scalloped postage-stamp border with perforated '.' edge notches
// Uses a soft warm inner border by default; only uses dark ink inner frame when --preserve-outline is explicitly passed.
if (shapeMode === 'stamp') {
  const stampChar = chars[Object.keys(legend).length];
  legend[stampChar] = stampBorderHex;
  const innerRimChar = preserveOutline && inkChar ? inkChar : stampChar;
  for (let r = 0; r < SIDE; r += 1) {
    for (let c = 0; c < SIDE; c += 1) {
      const onOuter = r === 0 || r === SIDE - 1 || c === 0 || c === SIDE - 1;
      const onPerforation = r === 1 || r === SIDE - 2 || c === 1 || c === SIDE - 2;
      const onInnerRim = r === 2 || r === SIDE - 3 || c === 2 || c === SIDE - 3;
      if (onOuter) {
        const isCorner = (r === 0 || r === SIDE - 1) && (c === 0 || c === SIDE - 1);
        const notch = ((r === 0 || r === SIDE - 1) && c % 2 === 1) || ((c === 0 || c === SIDE - 1) && r % 2 === 1);
        gridChars[r][c] = isCorner || notch ? '.' : stampChar;
      } else if (onPerforation) {
        gridChars[r][c] = stampChar;
      } else if (onInnerRim && preserveOutline && inkChar) {
        gridChars[r][c] = innerRimChar;
      }
    }
  }
}

// Helper to pick an existing close legend color or allocate a new one (prevents duplicate look-alike shades)
const getOrAddAccentChar = (hex, maxLabDist = 14) => {
  const targetLab = rgbToLab(hexRgb(hex));
  let bestKey = null;
  let bestDist = Infinity;
  for (const [k, existingHex] of Object.entries(legend)) {
    const d = distance(rgbToLab(hexRgb(existingHex)), targetLab);
    if (d < bestDist) {
      bestDist = d;
      bestKey = k;
    }
  }
  if (bestKey && bestDist < maxLabDist) return bestKey;
  const nextKey = chars[Object.keys(legend).length];
  if (!nextKey) return bestKey ?? Object.keys(legend)[0];
  legend[nextKey] = hex;
  return nextKey;
};

// Exterior empty flood-fill matching the game's perimeter accessibility
const findExteriorEmpty = (grid) => {
  const n = grid.length;
  const ext = Array.from({ length: n }, () => new Uint8Array(n));
  const q = [];
  const push = (r, c) => {
    if (r < 0 || c < 0 || r >= n || c >= n) return;
    if (ext[r][c] || grid[r][c] !== '.') return;
    ext[r][c] = 1;
    q.push([r, c]);
  };
  for (let i = 0; i < n; i += 1) {
    push(0, i);
    push(n - 1, i);
    push(i, 0);
    push(i, n - 1);
  }
  for (let head = 0; head < q.length; head += 1) {
    const [r, c] = q[head];
    push(r - 1, c);
    push(r + 1, c);
    push(r, c - 1);
    push(r, c + 1);
  }
  return ext;
};

// Optional --shape circle: crisp circular medallion cutout with a clean 1px topological rim (warm gold by default, dark only with --preserve-outline)
if (shapeMode === 'circle') {
  const mid = (SIDE - 1) / 2;
  const outerR = SIDE / 2 - 0.35;
  for (let r = 0; r < SIDE; r += 1) {
    for (let c = 0; c < SIDE; c += 1) {
      if (Math.hypot(r - mid, c - mid) > outerR) gridChars[r][c] = '.';
    }
  }
  const ringChar = preserveOutline && inkChar ? inkChar : (circleRingHex ? getOrAddAccentChar(circleRingHex, 12) : null);
  if (ringChar) {
    const next = gridChars.map((row) => row.slice());
    for (let r = 0; r < SIDE; r += 1) {
      for (let c = 0; c < SIDE; c += 1) {
        if (gridChars[r][c] === '.') continue;
        const onEdge =
          r === 0 || r === SIDE - 1 || c === 0 || c === SIDE - 1 ||
          gridChars[r - 1][c] === '.' || gridChars[r + 1][c] === '.' ||
          gridChars[r][c - 1] === '.' || gridChars[r][c + 1] === '.';
        if (onEdge) next[r][c] = ringChar;
      }
    }
    gridChars = next;
  }
}

// Optional --ensure-peel: when a non-Easy board exposes >3 distinct colors on turn 1, add a soft 1px warm cream
// die-cut sticker rim (cutouts) or vintage postcard print margin (squares) — zero harsh black walls!
if (ensurePeel && shapeMode !== 'stamp' && shapeMode !== 'circle') {
  let n = gridChars.length;
  let ext = findExteriorEmpty(gridChars);
  let hasExteriorEmpty = false;
  const perimSet = new Set();
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (ext[r][c]) hasExteriorEmpty = true;
      const ch = gridChars[r][c];
      if (ch === '.') continue;
      const exposed =
        r === 0 || r === n - 1 || c === 0 || c === n - 1 ||
        ext[r - 1][c] || ext[r + 1][c] || ext[r][c - 1] || ext[r][c + 1];
      if (exposed) perimSet.add(ch);
    }
  }
  if (perimSet.size > peelMax) {
    const rimChar = getOrAddAccentChar(stickerRimHex, 14);
    if (!hasExteriorEmpty) {
      // Full-bleed square: add 1px warm cream postcard print margin
      if (n + 2 <= 36) {
        const padded = Array.from({ length: n + 2 }, (_, r) =>
          Array.from({ length: n + 2 }, (__, c) =>
            r === 0 || r === n + 1 || c === 0 || c === n + 1 ? rimChar : gridChars[r - 1][c - 1],
          ),
        );
        gridChars = padded;
      } else {
        for (let i = 0; i < n; i += 1) {
          gridChars[0][i] = rimChar;
          gridChars[n - 1][i] = rimChar;
          gridChars[i][0] = rimChar;
          gridChars[i][n - 1] = rimChar;
        }
      }
    } else {
      // Cutout silhouette: add 1px soft cream die-cut sticker rim around outer contour
      let touchesEdge = false;
      for (let i = 0; i < n; i += 1) {
        if (gridChars[0][i] !== '.' || gridChars[n - 1][i] !== '.' || gridChars[i][0] !== '.' || gridChars[i][n - 1] !== '.') {
          touchesEdge = true;
          break;
        }
      }
      if (touchesEdge && n + 2 <= 36) {
        gridChars = Array.from({ length: n + 2 }, (_, r) =>
          Array.from({ length: n + 2 }, (__, c) =>
            r === 0 || r === n + 1 || c === 0 || c === n + 1 ? '.' : gridChars[r - 1][c - 1],
          ),
        );
        n = gridChars.length;
        ext = findExteriorEmpty(gridChars);
      }
      const next = gridChars.map((row) => row.slice());
      for (let r = 0; r < n; r += 1) {
        for (let c = 0; c < n; c += 1) {
          if (!ext[r][c]) continue;
          const touchesSolid =
            (r > 0 && gridChars[r - 1][c] !== '.') ||
            (r < n - 1 && gridChars[r + 1][c] !== '.') ||
            (c > 0 && gridChars[r][c - 1] !== '.') ||
            (c < n - 1 && gridChars[r][c + 1] !== '.');
          if (touchesSolid) next[r][c] = rimChar;
        }
      }
      // If cutout couldn't expand (already 35-36) and still had solid pixels on the border, seal those edge cells too
      if (touchesEdge && n >= 35) {
        for (let i = 0; i < n; i += 1) {
          if (next[0][i] !== '.') next[0][i] = rimChar;
          if (next[n - 1][i] !== '.') next[n - 1][i] = rimChar;
          if (next[i][0] !== '.') next[i][0] = rimChar;
          if (next[i][n - 1] !== '.') next[i][n - 1] = rimChar;
        }
      }
      gridChars = next;
    }
  }
}

// Drop any legend keys that became completely overwritten by stamp/circle mask
const liveKeys = new Set(gridChars.flat().filter((ch) => ch !== '.'));
for (const k of Object.keys(legend)) {
  if (!liveKeys.has(k)) delete legend[k];
}
const finalSide = gridChars.length;
const rows = gridChars.map((row) => row.join(''));
const tiles = rows.join('').replace(/\./g, '').length;

if (boardJsonPath) {
  await mkdir(path.dirname(boardJsonPath), { recursive: true });
  await writeFile(
    boardJsonPath,
    `${JSON.stringify({ id, width: W, height: H, side: finalSide, tiles, colors: Object.keys(legend).length, rows, legend }, null, 2)}\n`,
  );
}

if (!noWrite) {
  let library = {};
  try {
    library = JSON.parse(await readFile(OUT, 'utf8'));
  } catch {
    library = {};
  }
  library[id] = { rows, legend };
  const sorted = Object.fromEntries(Object.keys(library).sort().map((key) => [key, library[key]]));
  const tmpOut = `${OUT}.tmp.${process.pid}.${Date.now()}`;
  await writeFile(tmpOut, `${JSON.stringify(sorted, null, 1)}\n`);
  await rename(tmpOut, OUT);
}

if (previewPath) {
  const scale = 14;
  const px = finalSide * scale;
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

console.log(`${id}: ${W}x${H} in ${finalSide}x${finalSide}, ${Object.keys(legend).length} colors, ${tiles} tiles -> ${noWrite ? '(staged, --no-write)' : OUT}`);
