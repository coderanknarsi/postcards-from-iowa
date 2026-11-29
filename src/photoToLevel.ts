/*
 * Photo -> level pipeline that runs entirely in the browser.
 *
 * This is a port of scripts/image-to-level.mjs: a square crop is sampled into cells, each cell takes the
 * medoid of its sub-samples (crisp instead of blurry), colors are clustered with k-means++ in CIELAB,
 * look-alike colors are merged, tiny clusters absorbed and lone speckles smoothed away.
 */
import type { Level, Tier } from './game';
import { boardFromArt, hashLevelKey, presetForBoard, type ArtFile } from './levels';
import { APP_NAME } from './brand';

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

export interface StudioSettings extends QuantizeSettings {
  tier: Tier;
  /** Wrap the picture in a postcard border that seals the inner colors (harder). */
  frame: boolean;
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
  return /County$/.test(county) ? county : `${county} County`;
}

export function creditLine(credit: string): string {
  const name = credit.trim();
  return name ? `Photo: ${name}` : `Photo: ${APP_NAME} player`;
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
