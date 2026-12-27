/*
 * Photo -> level pipeline that runs entirely in the browser.
 *
 * This is a port of scripts/image-to-level.mjs: a square crop is sampled into cells, each cell takes the
 * medoid of its sub-samples (crisp instead of blurry), colors are clustered with k-means++ in CIELAB,
 * look-alike colors are merged, tiny clusters absorbed and lone speckles smoothed away.
 */
import type { Level, Tier } from './game';
import { boardFromArt, CONTOUR_COLOR, FRAME_COLOR, hashLevelKey, inspirationArt, presetForBoard, type ArtFile } from './levels';
import { formatOfficialPostcardCredit, sanitizePostcardCounty } from './postcardAttribution';

export interface CropSettings {
  /** 0 = left edge, 1 = right edge of the available horizontal slack. */
  focusX: number;
  /** 0 = top edge, 1 = bottom edge of the available vertical slack. */
  focusY: number;
  /** 1 = largest square that fits; 2 = half as wide (zoomed in). */
  zoom: number;
}

export interface QuantizeSettings extends CropSettings {
  size: 16 | 20 | 24 | 28 | 32;
  colors: number;
  saturation: number;
  /** CIELAB distance under which two colors are merged. Lower keeps more detail. */
  mergeDistance: number;
}

export type AiBoardShape = 'cutout' | 'stamp' | 'circle' | 'square';
export type AiOutlineStyle = 'none' | 'colored' | 'dark';

export interface StudioSettings extends QuantizeSettings {
  tier: Tier;
  /** Wrap the picture in a postcard border that seals the inner colors (harder). */
  frame: boolean;
  /** Hand-made design (src/art/pictures.json id) the photo inspires; unset = auto-suggest from the photo. */
  design?: string;
  /** Color the design with the photo's own palette (default on). */
  photoColors?: boolean;
  /** Custom AI-generated pixel board (Gemini Vision + Nano Banana 2.1); overrides template design when present. */
  aiArt?: ArtFile;
  /** Short AI concept description for Admin Studio display. */
  aiConcept?: string;
  /** Shape chosen for the AI-generated board. */
  aiShape?: AiBoardShape;
  /** Outline style chosen for the AI-generated board. */
  aiOutlineStyle?: AiOutlineStyle;
}

export const DEFAULT_CROP: CropSettings = { focusX: 0.5, focusY: 0.5, zoom: 1 };

export const DEFAULT_STUDIO: StudioSettings = {
  ...DEFAULT_CROP,
  size: 20,
  colors: 7,
  saturation: 1.25,
  mergeDistance: 14,
  tier: 'Normal',
  frame: true,
};

/** Smallest photo side we accept: below this, the 24x24 sampler has too little detail. */
export const MIN_PHOTO_SIDE = 320;
/** Normalized photos are re-encoded at this max side (HD postcard reveal without bloating storage). */
export const MAX_PHOTO_SIDE = 1280;

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    // Remote photos (Supabase) must be CORS-enabled so the quantizer can read their pixels.
    if (/^https?:/.test(src)) image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('That file could not be opened as a photo.'));
    image.src = src;
  });
}

export async function loadImageFile(file: File): Promise<HTMLImageElement> {
  if (!file.type.startsWith('image/')) throw new Error('Please choose a photo (JPG, PNG, HEIC or WebP).');
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url);
    await image.decode?.().catch(() => undefined);
    return image;
  } finally {
    // The decoded image stays drawable after the object URL is revoked.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

/**
 * Re-encodes the photo through a canvas: resizes to <= 1280px and drops all EXIF metadata
 * (GPS location, camera serials) before anything is stored or uploaded.
 */
export function normalizePhoto(image: HTMLImageElement, quality = 0.85) {
  const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.round(image.naturalWidth * scale);
  const height = Math.round(image.naturalHeight * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This device cannot process photos.');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, width, height);
  return { dataUrl: canvas.toDataURL('image/jpeg', quality), width, height };
}

export function cropRect(width: number, height: number, crop: CropSettings) {
  const side = Math.min(width, height) / Math.max(1, crop.zoom);
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  return {
    x: (width - side) * clamp(crop.focusX),
    y: (height - side) * clamp(crop.focusY),
    side,
  };
}

/* ---------- color math ---------- */

type Lab = [number, number, number];
type Rgb = [number, number, number];

const toLinear = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

function rgbToLab([r, g, b]: Rgb): Lab {
  const [lr, lg, lb] = [toLinear(r), toLinear(g), toLinear(b)];
  const x = (lr * 0.4124 + lg * 0.3576 + lb * 0.1805) / 0.95047;
  const y = lr * 0.2126 + lg * 0.7152 + lb * 0.0722;
  const z = (lr * 0.0193 + lg * 0.1192 + lb * 0.9505) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

const distance = (a: Lab, b: Lab) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function saturate([r, g, b]: Rgb, amount: number): Rgb {
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return [clamp(luma + (r - luma) * amount), clamp(luma + (g - luma) * amount), clamp(luma + (b - luma) * amount)];
}

/* ---------- quantizer ---------- */

const SUB = 6;
const CHARS = 'abcdefghijklmnopqrstuvwxyz';

/** Converts a photo into square pixel art ({ rows, legend }), the same format as src/art/*.json. */
export function quantizePhoto(image: HTMLImageElement | HTMLCanvasElement, settings: QuantizeSettings): ArtFile {
  const SIZE = settings.size;
  const width = image instanceof HTMLImageElement ? image.naturalWidth : image.width;
  const height = image instanceof HTMLImageElement ? image.naturalHeight : image.height;
  const crop = cropRect(width, height, settings);
  const px = SIZE * SUB;
  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = px;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('This device cannot process photos.');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, crop.x, crop.y, crop.side, crop.side, 0, 0, px, px);
  const data = ctx.getImageData(0, 0, px, px).data;

  // 1. one medoid color per cell
  const cells: { rgb: Rgb; lab: Lab }[] = [];
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const samples: Rgb[] = [];
      for (let dy = 1; dy < SUB - 1; dy += 1) {
        for (let dx = 1; dx < SUB - 1; dx += 1) {
          const i = ((r * SUB + dy) * px + (c * SUB + dx)) * 4;
          samples.push(saturate([data[i], data[i + 1], data[i + 2]], settings.saturation));
        }
      }
      const labs = samples.map(rgbToLab);
      let best = 0;
      let bestScore = Infinity;
      labs.forEach((lab, index) => {
        let score = 0;
        for (const other of labs) score += distance(lab, other);
        if (score < bestScore) {
          bestScore = score;
          best = index;
        }
      });
      cells.push({ rgb: samples[best], lab: labs[best] });
    }
  }

  // 2. deterministic k-means++ in Lab
  let seed = 1234;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const colorCount = Math.max(2, Math.min(12, Math.round(settings.colors)));
  const centers: Lab[] = [cells[Math.floor(random() * cells.length)].lab];
  while (centers.length < colorCount) {
    const weights = cells.map((cell) => Math.min(...centers.map((center) => distance(cell.lab, center))) ** 2);
    const total = weights.reduce((a, b) => a + b, 0);
    if (total === 0) break;
    let pick = random() * total;
    let index = 0;
    while (index < weights.length - 1 && pick > weights[index]) pick -= weights[index++];
    centers.push(cells[index].lab);
  }
  let assignment = new Array<number>(cells.length).fill(0);
  for (let iteration = 0; iteration < 24; iteration += 1) {
    assignment = cells.map((cell) => {
      let bestIndex = 0;
      let bestDistance = Infinity;
      centers.forEach((center, index) => {
        const d = distance(cell.lab, center);
        if (d < bestDistance) {
          bestDistance = d;
          bestIndex = index;
        }
      });
      return bestIndex;
    });
    const sums = centers.map(() => [0, 0, 0, 0]);
    cells.forEach((cell, index) => {
      const sum = sums[assignment[index]];
      sum[0] += cell.lab[0];
      sum[1] += cell.lab[1];
      sum[2] += cell.lab[2];
      sum[3] += 1;
    });
    sums.forEach((sum, index) => {
      if (sum[3] > 0) centers[index] = [sum[0] / sum[3], sum[1] / sum[3], sum[2] / sum[3]];
    });
  }

  // 3. cleanup: merge look-alikes, absorb tiny clusters, smooth lone speckles
  const remap = (from: number, to: number) => {
    assignment = assignment.map((value) => (value === from ? to : value));
  };
  const counts = () => {
    const map = new Map<number, number>();
    assignment.forEach((value) => map.set(value, (map.get(value) ?? 0) + 1));
    return map;
  };
  for (let changed = true; changed; ) {
    changed = false;
    const live = [...counts().keys()];
    outer: for (const a of live) {
      for (const b of live) {
        if (a < b && distance(centers[a], centers[b]) < settings.mergeDistance) {
          remap(b, a);
          changed = true;
          break outer;
        }
      }
    }
  }
  const minCluster = Math.max(4, Math.round((SIZE * SIZE) / 96));
  for (const [colorIndex, count] of counts()) {
    if (count >= minCluster) continue;
    const others = [...counts().keys()].filter((key) => key !== colorIndex);
    const nearest = others.sort((a, b) => distance(centers[colorIndex], centers[a]) - distance(centers[colorIndex], centers[b]))[0];
    if (nearest !== undefined) remap(colorIndex, nearest);
  }
  for (let pass = 0; pass < 2; pass += 1) {
    const grid = Array.from({ length: SIZE }, (_, r) => assignment.slice(r * SIZE, r * SIZE + SIZE));
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        const neighbors = [grid[r - 1]?.[c], grid[r + 1]?.[c], grid[r][c - 1], grid[r][c + 1]].filter(
          (v): v is number => v !== undefined,
        );
        if (neighbors.includes(grid[r][c])) continue;
        const tally = new Map<number, number>();
        neighbors.forEach((v) => tally.set(v, (tally.get(v) ?? 0) + 1));
        const [winner, votes] = [...tally.entries()].sort((a, b) => b[1] - a[1])[0];
        if (votes >= 2) assignment[r * SIZE + c] = winner;
      }
    }
  }

  // 4. palette = average real RGB of each final cluster, most common color first
  const finalCounts = counts();
  const used = [...finalCounts.keys()].sort((a, b) => finalCounts.get(b)! - finalCounts.get(a)!);
  const legend: Record<string, string> = {};
  const charFor = new Map<number, string>();
  used.forEach((colorIndex, index) => {
    const members = cells.filter((_, cellIndex) => assignment[cellIndex] === colorIndex);
    const avg = [0, 1, 2].map((k) => Math.round(members.reduce((sum, m) => sum + m.rgb[k], 0) / members.length));
    legend[CHARS[index]] = `#${avg.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
    charFor.set(colorIndex, CHARS[index]);
  });
  const rows = Array.from({ length: SIZE }, (_, r) =>
    assignment
      .slice(r * SIZE, r * SIZE + SIZE)
      .map((value) => charFor.get(value))
      .join(''),
  );
  return { rows, legend };
}

/**
 * Snaps an AI-generated pixel-art illustration (e.g. from Nano Banana 2.1) cleanly into a playable
 * square pixel-art board ({ rows, legend }) in the browser:
 * - Supports exterior flood-fill `cutout` (auto-detects corner backdrop like #FF00FF so interior highlights stay intact)
 * - Supports scalloped cream `stamp` and clean `circle` medallion masks
 * - Only preserves dark ink lines when `outlineStyle === 'dark'` (so soft/colored-shading art stays airy & vibrant)
 */
export function snapAiPixelArtToBoard(
  image: HTMLImageElement | HTMLCanvasElement,
  opts: {
    size: number;
    colors: number;
    shape: AiBoardShape;
    outlineStyle: AiOutlineStyle;
    ensurePeel?: boolean;
    peelMax?: number;
  },
): ArtFile {
  const preserveDark = opts.outlineStyle === 'dark';
  const stampPad = opts.shape === 'stamp' ? (preserveDark ? 3 : 2) : 0;
  const SIDE = Math.max(16, Math.min(36, Math.round(opts.size)));
  const INNER = Math.max(10, SIDE - stampPad * 2);
  const SUB_N = 6;
  const px = INNER * SUB_N;

  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = px;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('This device cannot process images.');
  ctx.imageSmoothingQuality = 'high';
  const w = image instanceof HTMLImageElement ? image.naturalWidth : image.width;
  const h = image instanceof HTMLImageElement ? image.naturalHeight : image.height;
  const cropSide = Math.min(w, h);
  ctx.drawImage(image, (w - cropSide) / 2, (h - cropSide) / 2, cropSide, cropSide, 0, 0, px, px);
  const data = ctx.getImageData(0, 0, px, px).data;

  const isDarkInk = (lab: Lab) => lab[0] < 27 && Math.hypot(lab[1], lab[2]) < 24;
  const cells: Array<{ rgb: Rgb; lab: Lab } | null> = [];
  for (let r = 0; r < INNER; r += 1) {
    for (let c = 0; c < INNER; c += 1) {
      const samples: Rgb[] = [];
      for (let dy = 1; dy < SUB_N - 1; dy += 1) {
        for (let dx = 1; dx < SUB_N - 1; dx += 1) {
          const i = ((r * SUB_N + dy) * px + (c * SUB_N + dx)) * 4;
          samples.push([data[i], data[i + 1], data[i + 2]]);
        }
      }
      const labs = samples.map(rgbToLab);
      if (preserveDark) {
        const darkIdx = labs.findIndex(isDarkInk);
        const darkCount = labs.filter(isDarkInk).length;
        if (darkIdx >= 0 && darkCount >= labs.length * 0.55) {
          cells.push({ rgb: samples[darkIdx], lab: labs[darkIdx] });
          continue;
        }
      }
      let best = 0;
      let bestScore = Infinity;
      labs.forEach((lab, index) => {
        let score = 0;
        for (const other of labs) score += distance(lab, other);
        if (score < bestScore) {
          bestScore = score;
          best = index;
        }
      });
      cells.push({ rgb: samples[best], lab: labs[best] });
    }
  }

  // Exterior flood-fill background removal for cutouts (never punches out interior white/highlights)
  if (opts.shape === 'cutout') {
    const corners = [0, INNER - 1, (INNER - 1) * INNER, INNER * INNER - 1].filter((idx) => cells[idx]);
    let refLab: Lab | null = corners.length ? cells[corners[0]]!.lab : null;
    if (corners.length >= 2) {
      let bestScore = Infinity;
      for (const i of corners) {
        const score = corners.reduce((sum, j) => sum + distance(cells[i]!.lab, cells[j]!.lab), 0);
        if (score < bestScore) {
          bestScore = score;
          refLab = cells[i]!.lab;
        }
      }
    }
    if (refLab) {
      const visited = new Uint8Array(INNER * INNER);
      const queue: number[] = [];
      const pushIfBg = (r: number, c: number) => {
        if (r < 0 || c < 0 || r >= INNER || c >= INNER) return;
        const idx = r * INNER + c;
        if (visited[idx] || !cells[idx]) return;
        if (distance(cells[idx]!.lab, refLab!) <= 26) {
          visited[idx] = 1;
          queue.push(idx);
        }
      };
      for (let c = 0; c < INNER; c += 1) {
        pushIfBg(0, c);
        pushIfBg(INNER - 1, c);
      }
      for (let r = 0; r < INNER; r += 1) {
        pushIfBg(r, 0);
        pushIfBg(r, INNER - 1);
      }
      let head = 0;
      while (head < queue.length) {
        const idx = queue[head++];
        const r = Math.floor(idx / INNER);
        const c = idx % INNER;
        pushIfBg(r - 1, c);
        pushIfBg(r + 1, c);
        pushIfBg(r, c - 1);
        pushIfBg(r, c + 1);
      }
      for (let i = 0; i < visited.length; i += 1) if (visited[i]) cells[i] = null;
      // Clear enclosed interior holes too when using hot-magenta chroma-key (#FF00FF)
      if (refLab[1] > 60 && refLab[2] < -40) {
        for (let i = 0; i < cells.length; i += 1) {
          if (cells[i] && distance(cells[i]!.lab, refLab) <= 32) cells[i] = null;
        }
      }
    }
  }

  const OUTLINE_CLUSTER = 999;
  const outlineMask = new Uint8Array(cells.length);
  if (preserveDark) {
    let inkCount = 0;
    for (let i = 0; i < cells.length; i += 1) {
      if (cells[i] && isDarkInk(cells[i]!.lab)) {
        outlineMask[i] = 1;
        inkCount += 1;
      }
    }
    if (inkCount < 8) outlineMask.fill(0);
  }
  const hasInk = outlineMask.some((v) => v === 1);
  const solid = cells
    .map((cell, index) => [cell, index] as const)
    .filter((entry): entry is [{ rgb: Rgb; lab: Lab }, number] => Boolean(entry[0]) && !outlineMask[entry[1]]);

  const targetColors = Math.max(4, Math.min(9, Math.round(opts.colors)));
  const kSlots = Math.max(3, targetColors - (hasInk ? 1 : 0));

  let seed = 1234;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const K = kSlots + 3;
  const centers: Lab[] = solid.length ? [solid[Math.floor(random() * solid.length)][0].lab] : [[50, 0, 0]];
  while (centers.length < K && solid.length > 0) {
    const weights = solid.map(([cell]) => Math.min(...centers.map((c) => distance(cell.lab, c))) ** 2);
    const total = weights.reduce((a, b) => a + b, 0);
    if (total === 0) break;
    let pick = random() * total;
    let index = 0;
    while (index < weights.length - 1 && pick > weights[index]) pick -= weights[index++];
    centers.push(solid[index][0].lab);
  }

  let assignment = new Array<number>(cells.length).fill(-1);
  for (let i = 0; i < cells.length; i += 1) if (outlineMask[i]) assignment[i] = OUTLINE_CLUSTER;

  for (let iter = 0; iter < 28; iter += 1) {
    for (const [cell, idx] of solid) {
      let bestIdx = 0;
      let bestDist = Infinity;
      centers.forEach((center, ci) => {
        const d = distance(cell.lab, center);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = ci;
        }
      });
      assignment[idx] = bestIdx;
    }
    const sums = centers.map(() => [0, 0, 0, 0]);
    for (const [cell, idx] of solid) {
      const s = sums[assignment[idx]];
      if (!s) continue;
      s[0] += cell.lab[0];
      s[1] += cell.lab[1];
      s[2] += cell.lab[2];
      s[3] += 1;
    }
    sums.forEach((s, ci) => {
      if (s[3] > 0) centers[ci] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]];
    });
  }

  const counts = () => {
    const map = new Map<number, number>();
    assignment.forEach((v) => {
      if (v >= 0 && v !== OUTLINE_CLUSTER) map.set(v, (map.get(v) ?? 0) + 1);
    });
    return map;
  };
  const remap = (from: number, to: number) => {
    assignment = assignment.map((v) => (v === from ? to : v));
  };

  const mergeDist = preserveDark ? 15 : 16;
  for (let guard = 0; guard < 48; guard += 1) {
    const map = counts();
    const tiny = [...map.entries()].find(([, n]) => n < 7);
    if (tiny && map.size > 3) {
      const [ci] = tiny;
      const nearest = [...map.keys()]
        .filter((k) => k !== ci)
        .sort((a, b) => distance(centers[ci], centers[a]) - distance(centers[ci], centers[b]))[0];
      if (nearest !== undefined) {
        remap(ci, nearest);
        continue;
      }
    }
    const live = [...map.keys()];
    let bestPair: [number, number] | null = null;
    let bestD = Infinity;
    for (const a of live) {
      for (const b of live) {
        if (a >= b) continue;
        const d = distance(centers[a], centers[b]);
        if (d < bestD) {
          bestD = d;
          bestPair = [a, b];
        }
      }
    }
    if (!bestPair) break;
    if (map.size > kSlots || bestD < mergeDist) {
      const [a, b] = bestPair;
      const keep = (map.get(a) ?? 0) >= (map.get(b) ?? 0) ? a : b;
      remap(keep === a ? b : a, keep);
      continue;
    }
    break;
  }

  const finalCounts = counts();
  const used = [...finalCounts.keys()].sort((a, b) => (finalCounts.get(b) ?? 0) - (finalCounts.get(a) ?? 0));
  const legend: Record<string, string> = {};
  const charFor = new Map<number, string>();
  used.forEach((ci, idx) => {
    const members = solid.filter(([, cellIdx]) => assignment[cellIdx] === ci);
    const avg = [0, 1, 2].map((k) => Math.round(members.reduce((sum, [m]) => sum + m.rgb[k], 0) / members.length)) as Rgb;
    const isNeutral = Math.max(...avg) - Math.min(...avg) < 18;
    legend[CHARS[idx]] = rgbToHex(isNeutral ? avg : saturate(avg, 1.15));
    charFor.set(ci, CHARS[idx]);
  });

  let inkChar: string | null = null;
  if (hasInk) {
    inkChar = CHARS[Object.keys(legend).length];
    legend[inkChar] = '#241d2e';
    charFor.set(OUTLINE_CLUSTER, inkChar);
  }

  let gridChars = Array.from({ length: SIDE }, (_, r) =>
    Array.from({ length: SIDE }, (__, c) => {
      const y = r - stampPad;
      const x = c - stampPad;
      if (y < 0 || x < 0 || y >= INNER || x >= INNER) return '.';
      const val = assignment[y * INNER + x];
      return val < 0 ? '.' : (charFor.get(val) ?? '.');
    }),
  );

  const getOrAddAccentChar = (hex: string, maxLabDist = 14) => {
    const targetLab = rgbToLab(hexToRgb(hex));
    let bestKey: string | null = null;
    let bestDist = Infinity;
    for (const [k, existingHex] of Object.entries(legend)) {
      const d = distance(rgbToLab(hexToRgb(existingHex)), targetLab);
      if (d < bestDist) {
        bestDist = d;
        bestKey = k;
      }
    }
    if (bestKey && bestDist < maxLabDist) return bestKey;
    const nextKey = CHARS[Object.keys(legend).length];
    if (!nextKey) return bestKey ?? Object.keys(legend)[0];
    legend[nextKey] = hex;
    return nextKey;
  };

  if (opts.shape === 'stamp') {
    const stampChar = getOrAddAccentChar('#f4ead2', 10);
    for (let r = 0; r < SIDE; r += 1) {
      for (let c = 0; c < SIDE; c += 1) {
        const onOuter = r === 0 || r === SIDE - 1 || c === 0 || c === SIDE - 1;
        const onPerf = r === 1 || r === SIDE - 2 || c === 1 || c === SIDE - 2;
        const onInner = r === 2 || r === SIDE - 3 || c === 2 || c === SIDE - 3;
        if (onOuter) {
          const corner = (r === 0 || r === SIDE - 1) && (c === 0 || c === SIDE - 1);
          const notch = ((r === 0 || r === SIDE - 1) && c % 2 === 1) || ((c === 0 || c === SIDE - 1) && r % 2 === 1);
          gridChars[r][c] = corner || notch ? '.' : stampChar;
        } else if (onPerf) {
          gridChars[r][c] = stampChar;
        } else if (onInner && preserveDark && inkChar) {
          gridChars[r][c] = inkChar;
        }
      }
    }
  } else if (opts.shape === 'circle') {
    const mid = (SIDE - 1) / 2;
    const outerR = SIDE / 2 - 0.35;
    for (let r = 0; r < SIDE; r += 1) {
      for (let c = 0; c < SIDE; c += 1) {
        if (Math.hypot(r - mid, c - mid) > outerR) gridChars[r][c] = '.';
      }
    }
    const ringChar = preserveDark && inkChar ? inkChar : getOrAddAccentChar('#c9963a', 12);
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
  } else if (opts.ensurePeel) {
    const findExt = (g: string[][]) => {
      const n = g.length;
      const ext = Array.from({ length: n }, () => new Uint8Array(n));
      const q: [number, number][] = [];
      const push = (r: number, c: number) => {
        if (r < 0 || c < 0 || r >= n || c >= n || ext[r][c] || g[r][c] !== '.') return;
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
    let n = gridChars.length;
    let ext = findExt(gridChars);
    let hasExt = false;
    const perimSet = new Set<string>();
    for (let r = 0; r < n; r += 1) {
      for (let c = 0; c < n; c += 1) {
        if (ext[r][c]) hasExt = true;
        const ch = gridChars[r][c];
        if (ch === '.') continue;
        if (
          r === 0 || r === n - 1 || c === 0 || c === n - 1 ||
          ext[r - 1][c] || ext[r + 1][c] || ext[r][c - 1] || ext[r][c + 1]
        ) {
          perimSet.add(ch);
        }
      }
    }
    if (perimSet.size > (opts.peelMax ?? 3)) {
      const rimChar = getOrAddAccentChar('#f6efe0', 14);
      if (!hasExt) {
        if (n + 2 <= 36) {
          gridChars = Array.from({ length: n + 2 }, (_, r) =>
            Array.from({ length: n + 2 }, (__, c) =>
              r === 0 || r === n + 1 || c === 0 || c === n + 1 ? rimChar : gridChars[r - 1][c - 1],
            ),
          );
        } else {
          for (let i = 0; i < n; i += 1) {
            gridChars[0][i] = rimChar;
            gridChars[n - 1][i] = rimChar;
            gridChars[i][0] = rimChar;
            gridChars[i][n - 1] = rimChar;
          }
        }
      } else {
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
          ext = findExt(gridChars);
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
        gridChars = next;
      }
    }
  }

  const liveKeys = new Set(gridChars.flat().filter((ch) => ch !== '.'));
  for (const k of Object.keys(legend)) if (!liveKeys.has(k)) delete legend[k];
  return { rows: gridChars.map((row) => row.join('')), legend };
}

/* ---------- level construction ---------- */

export interface PhotoLevelMeta {
  title: string;
  town: string;
  county: string;
  story: string;
  credit: string;
  /** Photo URL: a data:/blob: URL while reviewing, or 'postcards/<slug>.jpg' once published. */
  photo: string;
}

export function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'iowa-photo'
  );
}

export function countyLabel(county: string): string {
  return sanitizePostcardCounty(county, 'Iowa');
}

// First matching theme wins, so specific words come before broad ones like "farm" or "lake".
const DESIGN_KEYWORDS: [RegExp, string][] = [
  [/corn ?dog|midway|carnival/, 'corn-dog'],
  [/butter cow/, 'butter-cow'],
  [/\bfair|fairground|4-h|ribbon|rodeo/, 'ribbon'],
  [/covered bridge|\bbridge/, 'covered-bridge'],
  [/quilt/, 'barn-quilt'],
  [/\bbarn/, 'barn'],
  [/tulip|pella|dutch/, 'tulip'],
  [/windmill/, 'windmill'],
  [/turbine|wind farm/, 'wind-turbine'],
  [/water tower/, 'water-tower'],
  [/balloon/, 'balloon'],
  [/train|depot|rail|locomotive/, 'train'],
  [/riverboat|paddle|mississippi|steamboat/, 'riverboat'],
  [/eagle/, 'eagle'],
  [/goldfinch|\bbird/, 'goldfinch'],
  [/monarch|butterfl/, 'monarch'],
  [/prairie|wildflower|\brose\b|garden|flower/, 'rose'],
  [/baseball|ballfield|field of dreams|stadium/, 'baseball'],
  [/bike|bicycle|ragbrai|trail/, 'bicycle'],
  [/lake|fish|walleye|pond|okoboji/, 'walleye'],
  [/orchard|apple/, 'apple'],
  [/pumpkin|harvest|autumn|\bfall\b/, 'pumpkin'],
  [/snow|winter|sled/, 'snowman'],
  [/morel|mushroom|woods|forest/, 'morel'],
  [/pioneer|wagon|homestead/, 'wagon'],
  [/tractor/, 'tractor'],
  [/pickup|truck/, 'pickup'],
  [/dairy|\bcows?\b/, 'cow'],
  [/\bpigs?\b|\bhogs?\b|pork/, 'pig'],
  [/sheep|lamb/, 'sheep'],
  [/chicken|\bhens?\b/, 'hen'],
  [/hay|bale/, 'hay-bales'],
  [/ice cream|creamery/, 'ice-cream'],
  [/\bpie\b|bakery/, 'pie'],
  [/strawberr/, 'strawberry'],
  [/popcorn/, 'popcorn'],
  [/\bcorn|farm|field/, 'corn'],
];
const FALLBACK_DESIGNS = ['barn', 'covered-bridge', 'goldfinch', 'barn-quilt', 'windmill', 'hay-bales', 'corn'];

/* ---------- photo inspiration: the photo shapes a hand-made design instead of becoming the board ---------- */

export interface PhotoSwatch {
  hex: string;
  /** Fraction of the photo covered by this color (0–1). */
  share: number;
}

const hexToRgb = (hex: string): Rgb => {
  const value = parseInt(hex.replace('#', '').slice(0, 6), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
};
const rgbToHex = (rgb: Rgb) =>
  `#${rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;

function rgbToHsl([r, g, b]: Rgb) {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255];
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === rn ? ((gn - bn) / d + 6) % 6 : max === gn ? (bn - rn) / d + 2 : (rn - gn) / d + 4;
  return { h: h * 60, s, l };
}

/** Reads the photo's dominant colors, most common first. The photo is only sampled, never used as the board. */
export function photoSwatches(image: HTMLImageElement | HTMLCanvasElement): PhotoSwatch[] {
  const sample = quantizePhoto(image, { ...DEFAULT_CROP, size: 24, colors: 8, saturation: 1.1, mergeDistance: 12 });
  const counts = new Map<string, number>();
  for (const row of sample.rows) for (const ch of row) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  const total = sample.rows.length * sample.rows[0].length;
  return Object.entries(sample.legend)
    .map(([ch, hex]) => ({ hex, share: (counts.get(ch) ?? 0) / total }))
    .filter((swatch) => swatch.share > 0)
    .sort((a, b) => b.share - a.share);
}

export type PhotoMood = 'water' | 'green' | 'gold' | 'red' | 'blossom' | 'snow' | 'stone';

const MOOD_DESIGNS: Record<PhotoMood, string[]> = {
  water: ['walleye', 'riverboat', 'covered-bridge', 'water-tower'],
  green: ['corn', 'wind-turbine', 'sheep', 'tractor'],
  gold: ['hay-bales', 'pumpkin', 'goldfinch', 'butter-cow'],
  red: ['barn', 'apple', 'tulip', 'barn-quilt'],
  blossom: ['rose', 'tulip', 'pig'],
  snow: ['snowman'],
  stone: ['train', 'water-tower', 'bicycle'],
};

/** Summarizes the photo's overall look (lake blues, field greens, harvest golds…); null when nothing stands out. */
export function photoMood(swatches: PhotoSwatch[]): PhotoMood | null {
  const tally: Record<PhotoMood, number> = { water: 0, green: 0, gold: 0, red: 0, blossom: 0, snow: 0, stone: 0 };
  for (const { hex, share } of swatches) {
    const { h, s, l } = rgbToHsl(hexToRgb(hex));
    if (l > 0.82 && s < 0.3) tally.snow += share;
    else if (s < 0.18 || l < 0.12 || l > 0.94) tally.stone += share;
    else if (h < 15 || h >= 340) tally.red += share;
    else if (h < 65) tally.gold += share;
    else if (h < 170) tally.green += share;
    else if (h < 260) tally.water += share;
    else tally.blossom += share;
  }
  // Colorful areas say more about a scene than white paper or gray pavement, so they win at a lower share.
  const chromatic = (['water', 'green', 'gold', 'red', 'blossom'] as const)
    .map((mood) => [mood, tally[mood]] as const)
    .sort((a, b) => b[1] - a[1])[0];
  if (chromatic[1] >= 0.15) return chromatic[0];
  if (tally.snow >= 0.45) return 'snow';
  if (tally.stone >= 0.45) return 'stone';
  return null;
}

export interface DesignSuggestion {
  id: string;
  /** Why it was picked: words in the title/story, the photo's colors, or a default. */
  source: 'words' | 'photo' | 'default';
  mood: PhotoMood | null;
}

/** Picks a hand-made design inspired by the photo: what it's about first, then what it looks like. */
export function suggestInspirationDesign(
  meta: Pick<PhotoLevelMeta, 'title' | 'town' | 'story'>,
  swatches: PhotoSwatch[] = [],
): DesignSuggestion {
  const text = `${meta.title} ${meta.town} ${meta.story}`.toLowerCase();
  const mood = photoMood(swatches);
  const match = DESIGN_KEYWORDS.find(([pattern]) => pattern.test(text));
  if (match) return { id: match[1], source: 'words', mood };
  if (mood) {
    const options = MOOD_DESIGNS[mood];
    return { id: options[hashLevelKey(`${text.trim()}|${mood}`) % options.length], source: 'photo', mood };
  }
  return { id: FALLBACK_DESIGNS[hashLevelKey(text.trim() || 'iowa') % FALLBACK_DESIGNS.length], source: 'default', mood };
}

export interface TintResult {
  art: ArtFile;
  /** How many of the design's colors were drawn from the photo. */
  matched: number;
}

// A design color only borrows a photo color that is already in the same family (e.g. grass → the photo's grass).
const MAX_TINT_MATCH = 55;
const MIN_TILE_GAP = 18;

/**
 * Recolors a hand-made design with the photo's own palette: each design color is paired with its closest
 * photo color and shifted toward it. Tile colors must stay tellable-apart, so the shift backs off until every
 * pair is at least as distinct as before (or MIN_TILE_GAP apart), including the frame/outline colors.
 */
export function tintArtWithPhoto(art: ArtFile, swatches: PhotoSwatch[]): TintResult {
  const photo = swatches
    .filter((swatch) => swatch.share >= 0.02)
    .map((swatch) => ({ rgb: hexToRgb(swatch.hex), lab: rgbToLab(hexToRgb(swatch.hex)) }));
  const keys = Object.keys(art.legend);
  const design = keys.map((key) => ({ key, rgb: hexToRgb(art.legend[key]), lab: rgbToLab(hexToRgb(art.legend[key])) }));
  if (photo.length === 0) return { art, matched: 0 };

  const pairs: { d: number; i: number; j: number }[] = [];
  design.forEach((color, i) =>
    photo.forEach((swatch, j) => {
      const d = distance(color.lab, swatch.lab);
      if (d <= MAX_TINT_MATCH) pairs.push({ d, i, j });
    }),
  );
  pairs.sort((a, b) => a.d - b.d);
  const partner = new Map<number, number>();
  const usedPhoto = new Set<number>();
  for (const { i, j } of pairs) {
    if (partner.has(i) || usedPhoto.has(j)) continue;
    partner.set(i, j);
    usedPhoto.add(j);
  }
  if (partner.size === 0) return { art, matched: 0 };

  const reserved = [FRAME_COLOR, CONTOUR_COLOR].map((hex) => rgbToLab(hexToRgb(hex)));
  for (const strength of [0.75, 0.55, 0.35]) {
    const colors = design.map((color, i) => {
      const j = partner.get(i);
      if (j === undefined) return color.rgb;
      const target = photo[j].rgb;
      return color.rgb.map((v, k) => v + (target[k] - v) * strength) as Rgb;
    });
    const labs = colors.map(rgbToLab);
    const keepsApart = (a: Lab, b: Lab, before: number) => distance(a, b) >= Math.min(MIN_TILE_GAP, before * 0.9);
    const distinct = labs.every(
      (lab, a) =>
        labs.every((other, b) => b <= a || keepsApart(lab, other, distance(design[a].lab, design[b].lab))) &&
        reserved.every((other) => keepsApart(lab, other, distance(design[a].lab, other))),
    );
    if (distinct) {
      const legend: Record<string, string> = {};
      design.forEach((color, i) => (legend[color.key] = rgbToHex(colors[i])));
      return { art: { rows: art.rows, legend }, matched: partner.size };
    }
  }
  return { art, matched: 0 };
}

export interface InspiredArt extends TintResult {
  designId: string;
}

/** The board a photo inspires: a hand-made design (chosen or suggested), colored with the photo's palette. */
export function inspiredArt(designId: string, size: number, swatches: PhotoSwatch[], usePhotoColors: boolean): InspiredArt {
  const base = inspirationArt(designId, size);
  if (!usePhotoColors) return { art: base, matched: 0, designId };
  return { ...tintArtWithPhoto(base, swatches), designId };
}

export function creditLine(credit: string): string {
  const formatted = formatOfficialPostcardCredit(credit);
  return formatted === 'Iowa Classics' ? formatted : `Photo: ${formatted}`;
}

/** Builds a playable postcard level. Pass a seed found by levelCheck.tuneSeed to get a verified tray. */
export function makePhotoLevel(art: ArtFile, meta: PhotoLevelMeta, settings: StudioSettings, seed?: number): Level {
  // The key must change whenever the board, settings or seed change: the engine caches tray queues by key.
  const fingerprint = hashLevelKey(`${art.rows.join('')}|${Object.values(art.legend).join('')}|${settings.tier}|${settings.frame}`);
  const size = art.rows.length;
  const levelSeed = seed ?? fingerprint;
  return {
    id: 8000 + (fingerprint % 999),
    key: `studio-${slugify(meta.title)}-${fingerprint}-${levelSeed}`,
    name: meta.title.trim() || 'Iowa Photo',
    location: meta.town.trim() || 'Iowa',
    county: countyLabel(meta.county || 'Iowa'),
    history: meta.story.trim() || `A player-submitted postcard from ${countyLabel(meta.county || 'Iowa')}.`,
    ...boardFromArt(art, settings.frame),
    chapter: 0,
    chapterStep: 1,
    postcard: true,
    photo: meta.photo,
    photoCredit: creditLine(meta.credit),
    difficulty: presetForBoard(settings.tier, levelSeed, size),
  };
}
