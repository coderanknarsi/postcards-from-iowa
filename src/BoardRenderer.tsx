import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type Dispatch, type RefObject } from 'react';
import {
  activeLevel,
  collectorSpeedForState,
  isComplete,
  levelHomePoints,
  remainingPollen,
  SIM_STEP_SECONDS,
  type Collector,
  type GameAction,
  type GameState,
  type Point,
  type SlotStatus,
  type Tile,
} from './game';
import { sfx } from './sfx';


/* ---------- color helpers ---------- */

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const value = parseInt(clean, 16);
  if (!Number.isFinite(value)) return `rgba(255, 212, 59, ${alpha})`;
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Adds alpha to a `#rrggbb` or `rgb(r, g, b)` color (Shades entries use the `rgb()` form). */
function colorWithAlpha(color: string, alpha: number): string {
  const m = /^rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)$/.exec(color);
  return m ? `rgba(${m[1]}, ${m[2]}, ${m[3]}, ${alpha})` : hexToRgba(color, alpha);
}

function mixHex(hex: string, target: number, amount: number): string {
  const value = parseInt(hex.slice(1), 16);
  const channel = (shift: number) => {
    const c = (value >> shift) & 255;
    return Math.round(c + (target - c) * amount);
  };
  return `rgb(${channel(16)}, ${channel(8)}, ${channel(0)})`;
}

export interface Shades {
  base: string;
  light: string;
  rimLight: string;
  midDark: string;
  dark: string;
  ink: string;
}

export interface BeeColorProfile {
  hex: string;
  shades: Shades;
  luminance: number;
  saturation: number;
  isVeryLight: boolean;
  isVeryDark: boolean;
  outlineColor: string;
  wingTint: string;
  wingEdge: string;
  trailCore: string;
  trailUnder: string;
}

const shadeCache = new Map<string, Shades>();
export function shades(hex: string): Shades {
  let entry = shadeCache.get(hex);
  if (!entry) {
    entry = {
      base: hex,
      light: mixHex(hex, 255, 0.46),
      rimLight: mixHex(hex, 255, 0.24),
      midDark: mixHex(hex, 0, 0.24),
      dark: mixHex(hex, 0, 0.42),
      ink: mixHex(hex, 0, 0.64),
    };
    shadeCache.set(hex, entry);
  }
  return entry;
}

const beeProfileCache = new Map<string, BeeColorProfile>();
function getBeeColorProfile(hex: string): BeeColorProfile {
  let profile = beeProfileCache.get(hex);
  if (profile) return profile;

  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const rgb = parseInt(clean, 16);
  const r = Number.isFinite(rgb) ? (rgb >> 16) & 255 : 255;
  const g = Number.isFinite(rgb) ? (rgb >> 8) & 255 : 212;
  const b = Number.isFinite(rgb) ? rgb & 255 : 59;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const saturation = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
  const s = shades(hex);

  const isVeryLight = luminance > 0.77;
  const isVeryDark = luminance < 0.20;

  if (isVeryLight) {
    // Clean dark silhouette outline so white/cream bees stand out sharply against light cubes & track.
    profile = {
      hex,
      shades: s,
      luminance,
      saturation,
      isVeryLight,
      isVeryDark,
      outlineColor: '#1c0f08',
      wingTint: 'rgba(241, 245, 249, 0.92)',
      wingEdge: 'rgba(28, 15, 8, 0.82)',
      trailCore: '#ffffff',
      trailUnder: 'rgba(37, 76, 138, 0.42)',
    };
  } else if (isVeryDark) {
    // Clean dark silhouette outline + lifted hue highlights so dark-slate/plum bees stay crisp and readable.
    profile = {
      hex,
      shades: s,
      luminance,
      saturation,
      isVeryLight,
      isVeryDark,
      outlineColor: '#140a05',
      wingTint: hexToRgba(s.light, 0.78),
      wingEdge: 'rgba(28, 15, 8, 0.84)',
      trailCore: s.light,
      trailUnder: 'rgba(248, 250, 252, 0.45)',
    };
  } else {
    profile = {
      hex,
      shades: s,
      luminance,
      saturation,
      isVeryLight,
      isVeryDark,
      outlineColor: '#1c0f08',
      wingTint: hexToRgba(hex, 0.72),
      wingEdge: 'rgba(28, 15, 8, 0.82)',
      trailCore: hex,
      trailUnder: 'rgba(255, 252, 240, 0.40)',
    };
  }

  beeProfileCache.set(hex, profile);
  return profile;
}

export function cubeVars(hex: string): CSSProperties {
  const s = shades(hex);
  return {
    '--c': s.base,
    '--c-light': s.light,
    '--c-mid-dark': s.midDark,
    '--c-dark': s.dark,
    '--c-ink': s.ink,
  } as CSSProperties;
}

/* ---------- canvas board ---------- */

const SCALE = 2;
const CANVAS_W = 420;
/** Taller than the card so the hive has room under the board. */
const CANVAS_H = 476;
// The picture fills ~91% of the board width (like Colony Flow), with a slim road and frame around it.
const GRID_LEFT = 27;
const GRID_TOP = 27;
const GRID_PX = 366;
const ROAD_LEFT_X = 17;
const ROAD_RIGHT_X = 403;
const ROAD_TOP_Y = 17;
const ROAD_BOTTOM_Y = 403;
const ROAD_WIDTH = 13;
const CARD = { x: 1, y: 1, w: 418, h: 418, r: 20, depth: 9 };

/** Maps logical grid/road coordinates (-1..size) so perimeter lane (-1 or size) rides the center of the gravel road. */
function boardAxisToCanvas(coord: number, size: number, gridStart: number, roadLow: number, roadHigh: number): number {
  const cell = GRID_PX / size;
  const firstCenter = gridStart + 0.5 * cell;
  const lastCenter = gridStart + (size - 0.5) * cell;
  if (coord < 0) return firstCenter + coord * (firstCenter - roadLow);
  if (coord > size - 1) return lastCenter + (coord - (size - 1)) * (roadHigh - lastCenter);
  return gridStart + (coord + 0.5) * cell;
}

function boardPointToCanvas(gx: number, gy: number, size: number): { x: number; y: number } {
  return {
    x: boardAxisToCanvas(gx, size, GRID_LEFT, ROAD_LEFT_X, ROAD_RIGHT_X),
    y: boardAxisToCanvas(gy, size, GRID_TOP, ROAD_TOP_Y, ROAD_BOTTOM_Y),
  };
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function makeLayer(dpr = SCALE): HTMLCanvasElement {
  const layer = document.createElement('canvas');
  layer.width = Math.round(CANVAS_W * dpr);
  layer.height = Math.round(CANVAS_H * dpr);
  return layer;
}


function syncCanvasDpr(canvas: HTMLCanvasElement, dpr: number, height = CANVAS_H): boolean {
  const targetW = Math.round(CANVAS_W * dpr);
  const targetH = Math.round(height * dpr);
  if (canvas.width === targetW && canvas.height === targetH) return false;
  canvas.width = targetW;
  canvas.height = targetH;
  return true;
}

function seeded(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawBackdrop(layer: HTMLCanvasElement, size: number, dpr = SCALE) {
  const ctx = layer.getContext('2d')!;
  const cell = GRID_PX / size;
  syncCanvasDpr(layer, dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

  // Warm country wood-and-cream postcard frame holding the gravel tractor loop + crisp mosaic board.
  ctx.save();
  ctx.shadowColor = 'rgba(78, 36, 8, .32)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = '#a86228';
  rr(ctx, CARD.x, CARD.y + CARD.depth - 2, CARD.w, CARD.h, CARD.r);
  ctx.fill();
  ctx.restore();

  const edge = ctx.createLinearGradient(0, CARD.y + CARD.h - 20, 0, CARD.y + CARD.h + CARD.depth - 2);
  edge.addColorStop(0, '#dc9650');
  edge.addColorStop(1, '#b4692b');
  ctx.fillStyle = edge;
  rr(ctx, CARD.x, CARD.y + CARD.depth - 2, CARD.w, CARD.h, CARD.r);
  ctx.fill();

  const face = ctx.createLinearGradient(0, CARD.y, 0, CARD.y + CARD.h);
  face.addColorStop(0, '#fffaf0');
  face.addColorStop(1, '#f7e0bc');
  ctx.fillStyle = face;
  rr(ctx, CARD.x, CARD.y, CARD.w, CARD.h, CARD.r);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.lineWidth = 2;
  rr(ctx, CARD.x + 2.5, CARD.y + 2.5, CARD.w - 5, CARD.h - 5, CARD.r - 2.5);
  ctx.stroke();

  // Cozy sunny clover-verge & warm honey-stone outer perimeter track around the puzzle board.
  const roadW = ROAD_RIGHT_X - ROAD_LEFT_X;
  const roadH = ROAD_BOTTOM_Y - ROAD_TOP_Y;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Soft clover-grass outer shoulder framing the perimeter track
  ctx.strokeStyle = '#7bb44a';
  ctx.lineWidth = ROAD_WIDTH + 6.5;
  rr(ctx, ROAD_LEFT_X, ROAD_TOP_Y, roadW, roadH, 13.5);
  ctx.stroke();

  ctx.strokeStyle = '#97cf62';
  ctx.lineWidth = ROAD_WIDTH + 3.2;
  rr(ctx, ROAD_LEFT_X, ROAD_TOP_Y, roadW, roadH, 13);
  ctx.stroke();

  // Warm sandstone / honey-stone perimeter track bed
  ctx.strokeStyle = '#d7b079';
  ctx.lineWidth = ROAD_WIDTH;
  rr(ctx, ROAD_LEFT_X, ROAD_TOP_Y, roadW, roadH, 12);
  ctx.stroke();

  ctx.strokeStyle = '#f6e6c4';
  ctx.lineWidth = ROAD_WIDTH - 3.2;
  rr(ctx, ROAD_LEFT_X, ROAD_TOP_Y, roadW, roadH, 11);
  ctx.stroke();

  // Subtle warm golden center guide along the perimeter track so the flight lane reads effortlessly
  ctx.save();
  ctx.strokeStyle = 'rgba(180, 124, 52, 0.24)';
  ctx.lineWidth = 1.25;
  ctx.setLineDash([5.5, 6.5]);
  rr(ctx, ROAD_LEFT_X, ROAD_TOP_Y, roadW, roadH, 11);
  ctx.stroke();
  ctx.restore();

  // Tiny wildflower & clover accents tucked strictly on the outer grass verge (never cluttering the track)
  const meadowRng = seeded(size * 313 + 71);
  const blossomPalette = ['#fde047', '#fffbeb', '#f472b6', '#c084fc', '#fde68a', '#6eb83b'];
  const perim = 2 * (roadW + roadH);
  for (let i = 0; i < 64; i += 1) {
    const along = meadowRng() * perim;
    const vergeOffset = ROAD_WIDTH * 0.5 + 1.1 + meadowRng() * 1.6;
    let gx = 0;
    let gy = 0;
    if (along < roadW) {
      gx = ROAD_LEFT_X + along;
      gy = ROAD_TOP_Y - vergeOffset;
    } else if (along < roadW + roadH) {
      gx = ROAD_RIGHT_X + vergeOffset;
      gy = ROAD_TOP_Y + (along - roadW);
    } else if (along < 2 * roadW + roadH) {
      gx = ROAD_LEFT_X + (along - roadW - roadH);
      gy = ROAD_BOTTOM_Y + vergeOffset;
    } else {
      gx = ROAD_LEFT_X - vergeOffset;
      gy = ROAD_TOP_Y + (along - 2 * roadW - roadH);
    }
    const color = blossomPalette[i % blossomPalette.length];
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(gx, gy, color === '#6eb83b' ? 0.75 + meadowRng() * 0.65 : 0.9 + meadowRng() * 0.75, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Warm cedar inner curb framing the crisp matte mosaic puzzle board.
  ctx.fillStyle = '#8b572a';
  rr(ctx, GRID_LEFT - 3, GRID_TOP - 3, GRID_PX + 6, GRID_PX + 6, 7);
  ctx.fill();
  ctx.save();
  rr(ctx, GRID_LEFT, GRID_TOP, GRID_PX, GRID_PX, 5);
  ctx.clip();
  // Warm cream tabletop the chiclet tiles sit on (their soft drop shadows read against it).
  const wellGrad = ctx.createLinearGradient(0, GRID_TOP, 0, GRID_TOP + GRID_PX);
  wellGrad.addColorStop(0, '#f3e3c3');
  wellGrad.addColorStop(1, '#e6cfa6');
  ctx.fillStyle = wellGrad;
  ctx.fillRect(GRID_LEFT, GRID_TOP, GRID_PX, GRID_PX);

  ctx.strokeStyle = 'rgba(146, 98, 44, 0.12)';
  ctx.lineWidth = 0.6;
  for (let i = 1; i < size; i += 1) {
    const gx = GRID_LEFT + i * cell;
    const gy = GRID_TOP + i * cell;
    ctx.beginPath();
    ctx.moveTo(gx, GRID_TOP);
    ctx.lineTo(gx, GRID_TOP + GRID_PX);
    ctx.moveTo(GRID_LEFT, gy);
    ctx.lineTo(GRID_LEFT + GRID_PX, gy);
    ctx.stroke();
  }

  const inner = ctx.createLinearGradient(0, GRID_TOP, 0, GRID_TOP + 8);
  inner.addColorStop(0, 'rgba(96, 56, 18, .22)');
  inner.addColorStop(1, 'rgba(96, 56, 18, 0)');
  ctx.fillStyle = inner;
  ctx.fillRect(GRID_LEFT, GRID_TOP, GRID_PX, 8);
  ctx.restore();
}

function chicletRadius(w: number, h: number): number {
  return Math.max(1.2, Math.min(Math.min(w, h) * 0.27, 7));
}

/**
 * Glossy 2.5D toy "chiclet" block in `color`:
 * rounded top face with a rich saturated midtone, a darker 2–3px base lip for physical thickness,
 * a subtle inner bevel, and a crisp top-left specular highlight.
 */
function drawBlockTileAt(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: Shades,
) {
  const minDim = Math.min(w, h);
  const radius = chicletRadius(w, h);
  const lip = Math.max(0.9, Math.min(3, h * 0.17));
  const topH = Math.max(1.5, h - lip);
  const bevel = Math.max(0.45, Math.min(1.6, minDim * 0.075));

  ctx.save();

  // 1. Darker base lip (the block's thickness) peeking out under the top face.
  const lipGrad = ctx.createLinearGradient(0, y + topH * 0.5, 0, y + h);
  lipGrad.addColorStop(0, color.dark);
  lipGrad.addColorStop(1, color.ink);
  ctx.fillStyle = lipGrad;
  rr(ctx, x, y, w, h, radius);
  ctx.fill();

  // 2. Rounded top face: bright upper-left, saturated midtone, shaded lower-right.
  const faceGrad = ctx.createLinearGradient(x, y, x + w * 0.85, y + topH);
  faceGrad.addColorStop(0, color.rimLight);
  faceGrad.addColorStop(0.3, color.base);
  faceGrad.addColorStop(0.72, color.base);
  faceGrad.addColorStop(1, color.midDark);
  ctx.fillStyle = faceGrad;
  rr(ctx, x, y, w, topH, radius);
  ctx.fill();

  // 3. Subtle inner bevel: lit top-left rim, shaded bottom-right rim.
  const bevelGrad = ctx.createLinearGradient(x, y, x + w, y + topH);
  bevelGrad.addColorStop(0, 'rgba(255, 255, 255, 0.62)');
  bevelGrad.addColorStop(0.45, 'rgba(255, 255, 255, 0.08)');
  bevelGrad.addColorStop(0.6, 'rgba(0, 0, 0, 0.02)');
  bevelGrad.addColorStop(1, 'rgba(0, 0, 0, 0.22)');
  ctx.strokeStyle = bevelGrad;
  ctx.lineWidth = bevel;
  rr(ctx, x + bevel * 0.5, y + bevel * 0.5, w - bevel, topH - bevel, Math.max(0.6, radius - bevel * 0.5));
  ctx.stroke();

  // 4. Crisp glossy top-left highlight + tiny specular sparkle.
  if (minDim >= 4) {
    const hx = x + w * 0.16;
    const hy = y + topH * 0.12;
    const hw = w * 0.5;
    const hh = Math.max(0.8, topH * 0.22);
    const sheen = ctx.createLinearGradient(0, hy, 0, hy + hh);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.78)');
    sheen.addColorStop(1, 'rgba(255, 255, 255, 0.08)');
    ctx.fillStyle = sheen;
    rr(ctx, hx, hy, hw, hh, hh * 0.5);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.beginPath();
    ctx.arc(x + w * 0.76, y + topH * 0.24, Math.max(0.35, minDim * 0.055), 0, Math.PI * 2);
    ctx.fill();
  }

  // 5. Crisp outer contour so adjacent blocks of the same color pop individually.
  ctx.strokeStyle = 'rgba(40, 22, 8, 0.38)';
  ctx.lineWidth = Math.max(0.4, minDim * 0.04);
  rr(ctx, x + 0.18, y + 0.18, w - 0.36, h - 0.36, radius);
  ctx.stroke();
  ctx.restore();
}

/** Pre-rendered chiclets keyed by color + size + DPR so tile-layer rebuilds and carried blocks are a single blit. */
const chicletCache = new Map<string, HTMLCanvasElement>();
const CHICLET_PAD = 1;
function getChicletSprite(color: Shades, w: number, h: number, dpr: number): HTMLCanvasElement {
  const key = `${color.base}|${w.toFixed(2)}|${h.toFixed(2)}|${dpr}`;
  let sprite = chicletCache.get(key);
  if (!sprite) {
    if (chicletCache.size > 600) chicletCache.clear();
    sprite = document.createElement('canvas');
    sprite.width = Math.ceil((w + CHICLET_PAD * 2) * dpr);
    sprite.height = Math.ceil((h + CHICLET_PAD * 2) * dpr);
    const sctx = sprite.getContext('2d')!;
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawBlockTileAt(sctx, CHICLET_PAD, CHICLET_PAD, w, h, color);
    chicletCache.set(key, sprite);
  }
  return sprite;
}

function drawChicletCached(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: Shades,
  dpr: number,
) {
  const sprite = getChicletSprite(color, w, h, dpr);
  ctx.drawImage(sprite, x - CHICLET_PAD, y - CHICLET_PAD, sprite.width / dpr, sprite.height / dpr);
}

/** Soft tabletop drop shadow (offset down-right) under a set of rounded rects, built from a few feathered passes. */
function fillSoftShadow(
  ctx: CanvasRenderingContext2D,
  rects: Array<{ x: number; y: number; w: number; h: number; r: number }>,
  offsetX: number,
  offsetY: number,
  spread: number,
) {
  if (rects.length === 0) return;
  const passes: Array<[number, number]> = [
    [spread, 0.09],
    [spread * 0.55, 0.12],
    [0, 0.2],
  ];
  for (const [grow, alpha] of passes) {
    ctx.fillStyle = `rgba(92, 52, 18, ${alpha})`;
    ctx.beginPath();
    for (const rect of rects) {
      ctx.roundRect(
        rect.x + offsetX - grow,
        rect.y + offsetY - grow,
        rect.w + grow * 2,
        rect.h + grow * 2,
        rect.r + grow,
      );
    }
    ctx.fill();
  }
}

function drawTileLayer(
  layer: HTMLCanvasElement,
  board: Tile[][],
  palette: Record<number, string>,
  showAccessible: boolean,
  dpr = SCALE,
) {
  const ctx = layer.getContext('2d')!;
  const size = board.length;
  const cell = GRID_PX / size;
  const gap = Math.max(0.42, cell * 0.048);
  const face = cell - gap * 2;
  const radius = chicletRadius(face, face);
  syncCanvasDpr(layer, dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

  // Soft grounded tabletop shadow cast down-right onto the warm cream board.
  const shadowRects: Array<{ x: number; y: number; w: number; h: number; r: number }> = [];
  board.forEach((row, r) =>
    row.forEach((tile, c) => {
      if (tile.state === 'EMPTY') return;
      shadowRects.push({ x: GRID_LEFT + c * cell + gap, y: GRID_TOP + r * cell + gap, w: face, h: face, r: radius });
    }),
  );
  fillSoftShadow(
    ctx,
    shadowRects,
    Math.min(1.1, cell * 0.06),
    Math.min(2.2, cell * 0.12),
    Math.min(1.8, cell * 0.1),
  );
  const hiddenShade = shades('#c29560');
  const waxShade = shades('#ad6b30');
  board.forEach((row, r) =>
    row.forEach((tile, c) => {
      if (tile.state === 'EMPTY') return;
      const x = GRID_LEFT + c * cell + gap;
      const y = GRID_TOP + r * cell + gap;
      if (tile.isSealed) {
        drawChicletCached(ctx, x, y, face, face, waxShade, dpr);
        ctx.strokeStyle = '#ffe5a0';
        ctx.lineWidth = Math.max(0.7, face * 0.11);
        ctx.beginPath();
        ctx.moveTo(x + face * 0.22, y + face * 0.64);
        ctx.lineTo(x + face * 0.64, y + face * 0.22);
        ctx.moveTo(x + face * 0.43, y + face * 0.76);
        ctx.lineTo(x + face * 0.76, y + face * 0.43);
        ctx.stroke();
        return;
      }
      if (tile.isHidden) {
        drawChicletCached(ctx, x, y, face, face, hiddenShade, dpr);
        ctx.save();
        ctx.font = `800 ${Math.max(6.2, face * 0.6)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.strokeStyle = 'rgba(66, 36, 14, 0.92)';
        ctx.lineWidth = Math.max(1.0, face * 0.12);
        ctx.strokeText('?', x + face / 2, y + face * 0.45);
        ctx.fillStyle = '#ffffff';
        ctx.fillText('?', x + face / 2, y + face * 0.45);
        ctx.restore();
        return;
      }
      drawChicletCached(ctx, x, y, face, face, shades(palette[tile.colorId]), dpr);
      if (tile.pollen) {
        const cx = x + face * 0.5;
        const cy = y + face * 0.48;
        ctx.fillStyle = '#fff5ce';
        ctx.strokeStyle = '#542817';
        ctx.lineWidth = Math.max(0.65, face * 0.08);
        ctx.beginPath();
        for (let petal = 0; petal < 5; petal += 1) {
          const angle = petal * Math.PI * 0.4;
          const px = cx + Math.cos(angle) * face * 0.17;
          const py = cy + Math.sin(angle) * face * 0.17;
          ctx.moveTo(px + face * 0.14, py);
          ctx.arc(px, py, face * 0.14, 0, Math.PI * 2);
        }
        ctx.stroke();
        ctx.fill();
        ctx.fillStyle = '#ed940d';
        ctx.beginPath();
        ctx.arc(cx, cy, face * 0.13, 0, Math.PI * 2);
        ctx.fill();
        return;
      }
      if (showAccessible && tile.isAccessible) {
        ctx.fillStyle = 'rgba(255,255,255,.95)';
        ctx.strokeStyle = 'rgba(0,0,0,.35)';
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        ctx.arc(x + face / 2, y + face / 2 - 0.8, face * 0.17, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }),
  );
}

interface HiveAnchor {
  index: number;
  gridX: number;
  x: number;
  baseY: number;
  entranceY: number;
  scale: number;
}

/** Height (unscaled, above the base) of the picnic basket's open-top rim. */
const BASKET_OPENING_Y = 30;

function computeHiveAnchors(homes: Array<{ x: number; y: number }>, size: number): HiveAnchor[] {
  const hiveScale = homes.length > 1 ? 0.86 : 1.12;
  // The basket sits in its own strip under the board card (the canvas is taller than the card for this).
  const baseY = 466;
  // Raccoons climb in and out through the basket's open top (center of the rim ellipse).
  const entranceY = baseY - BASKET_OPENING_Y * hiveScale;
  if (homes.length === 1) {
    return [
      {
        index: 0,
        gridX: homes[0].x,
        x: CANVAS_W * 0.5,
        baseY,
        entranceY,
        scale: hiveScale,
      },
    ];
  }
  return homes.map((home, index) => {
    const pt = boardPointToCanvas(home.x, home.y, size);
    return {
      index,
      gridX: home.x,
      x: pt.x,
      baseY,
      entranceY,
      scale: hiveScale,
    };
  });
}

function resolveHiveForCollector(collector: Collector, anchors: HiveAnchor[]): HiveAnchor {
  if (anchors.length <= 1) return anchors[0];
  const homePt =
    collector.phase === 'outbound'
      ? collector.path[0]
      : collector.path[collector.path.length - 1];
  const gx = homePt?.x ?? anchors[0].gridX;
  let best = anchors[0];
  let bestDist = Math.abs(gx - best.gridX);
  for (let i = 1; i < anchors.length; i += 1) {
    const d = Math.abs(gx - anchors[i].gridX);
    if (d < bestDist) {
      best = anchors[i];
      bestDist = d;
    }
  }
  return best;
}

/**
 * Glossy 2.5D woven picnic basket home base under the board:
 * - Soft tabletop drop shadow, shaded wicker body with a top-left specular sheen and rolled glossy rim
 * - Red gingham cloth lining the open top, arched handle, leather straps with brass buckles
 * - Drawn in two layers ('back' before the raccoons, 'front' after) so raccoons visibly climb in and out
 * - Squash-and-stretch bounce whenever a raccoon drops off its tile
 */
function drawPicnicBasket(
  ctx: CanvasRenderingContext2D,
  anchor: HiveAnchor,
  bouncePhase: number,
  layer: 'back' | 'front',
) {
  const { x, baseY, scale } = anchor;
  const t = 1 - Math.max(0, Math.min(1, bouncePhase));
  // Squash first, then a smaller springy stretch, decaying to rest.
  const wave = bouncePhase > 0 ? Math.sin(t * Math.PI * 2) * bouncePhase : 0;
  const sx = scale * (1 + wave * 0.09);
  const sy = scale * (1 - wave * 0.09);
  const hopY = wave < 0 ? wave * 2.4 * scale : 0;
  const tau = Math.PI * 2;
  const rimY = -BASKET_OPENING_Y;

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (layer === 'back') {
    // Soft grounded tabletop shadow, offset down-right, stays put while the basket bounces.
    ctx.save();
    ctx.translate(x + 4 * scale, baseY + 1.5);
    ctx.scale(1, 0.2);
    const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 36 * scale);
    shadow.addColorStop(0, 'rgba(92, 52, 18, 0.42)');
    shadow.addColorStop(0.6, 'rgba(92, 52, 18, 0.2)');
    shadow.addColorStop(1, 'rgba(92, 52, 18, 0)');
    ctx.fillStyle = shadow;
    ctx.beginPath();
    ctx.arc(0, 0, 36 * scale, 0, tau);
    ctx.fill();
    ctx.restore();
  }

  ctx.translate(x, baseY + hopY);
  ctx.scale(sx, sy);

  if (layer === 'back') {
    // Pasture grass tufts flanking the basket
    ctx.strokeStyle = '#4d9b2a';
    ctx.lineWidth = 1.9;
    for (const [gx, tipX, tipY] of [
      [-25, -31, -8],
      [-22, -25, -11],
      [22, 25, -11],
      [25, 31, -8],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.quadraticCurveTo((gx + tipX) * 0.5, tipY * 0.6, tipX, tipY);
      ctx.stroke();
    }

    // Back half of the rolled rim + shadowy interior opening (raccoons emerge from / duck into here)
    ctx.fillStyle = '#b8743a';
    ctx.beginPath();
    ctx.ellipse(0, rimY, 27, 7.5, 0, 0, tau);
    ctx.fill();
    const interior = ctx.createRadialGradient(0, rimY + 1.5, 1, 0, rimY + 1, 24);
    interior.addColorStop(0, '#3a1f0b');
    interior.addColorStop(1, '#180b05');
    ctx.fillStyle = interior;
    ctx.beginPath();
    ctx.ellipse(0, rimY + 0.8, 23.8, 5.8, 0, 0, tau);
    ctx.fill();

    // Back arc of the glossy rolled rim
    ctx.beginPath();
    ctx.ellipse(0, rimY, 25.5, 6.6, 0, Math.PI, 0);
    ctx.strokeStyle = '#7a431b';
    ctx.lineWidth = 4.2;
    ctx.stroke();
    ctx.strokeStyle = '#d99a52';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.restore();
    return;
  }

  // ---- front layer (drawn over emerging/ducking raccoons so none walk on top of the lid or handle) ----
  // Overhanging red gingham cloth lining + arched handle framing the dark entrance archway
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-24, rimY - 0.5);
  ctx.quadraticCurveTo(-18.5, rimY - 10.5, -9, rimY - 8);
  ctx.quadraticCurveTo(0, rimY - 11.5, 9, rimY - 8.2);
  ctx.quadraticCurveTo(18.5, rimY - 10.5, 24, rimY - 0.5);
  ctx.quadraticCurveTo(13, rimY - 5.2, 0, rimY - 5.8);
  ctx.quadraticCurveTo(-13, rimY - 5.2, -24, rimY - 0.5);
  ctx.closePath();
  ctx.fillStyle = '#fff7ed';
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(220, 38, 38, 0.58)';
  for (let gx = -26; gx < 26; gx += 5) ctx.fillRect(gx, rimY - 13, 2.5, 15);
  for (let gy = rimY - 13; gy < rimY + 1; gy += 5) ctx.fillRect(-26, gy, 52, 2.5);
  const clothShade = ctx.createLinearGradient(0, rimY - 12, 0, rimY);
  clothShade.addColorStop(0, 'rgba(255, 255, 255, 0.35)');
  clothShade.addColorStop(1, 'rgba(60, 20, 8, 0.28)');
  ctx.fillStyle = clothShade;
  ctx.fillRect(-26, rimY - 13, 52, 15);
  ctx.restore();
  ctx.strokeStyle = '#7f1d1d';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  // Arched glossy wicker handle framing the entrance archway
  ctx.beginPath();
  ctx.moveTo(-20, rimY);
  ctx.bezierCurveTo(-20, rimY - 15.5, 20, rimY - 15.5, 20, rimY);
  ctx.strokeStyle = '#5c3415';
  ctx.lineWidth = 4.6;
  ctx.stroke();
  ctx.strokeStyle = '#cf914b';
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-18.5, rimY - 1);
  ctx.bezierCurveTo(-18.5, rimY - 13.8, 4, rimY - 14.8, 10.5, rimY - 11.8);
  ctx.strokeStyle = 'rgba(255, 238, 204, 0.8)';
  ctx.lineWidth = 0.9;
  ctx.stroke();

  const bodyPath = () => {
    ctx.beginPath();
    ctx.moveTo(-27, rimY);
    ctx.ellipse(0, rimY, 27, 7.5, 0, Math.PI, 0, true);
    ctx.lineTo(23, -3.5);
    ctx.quadraticCurveTo(22.5, 0, 19.5, 0);
    ctx.lineTo(-19.5, 0);
    ctx.quadraticCurveTo(-22.5, 0, -23, -3.5);
    ctx.closePath();
  };
  const wicker = ctx.createLinearGradient(0, rimY, 0, 0);
  wicker.addColorStop(0, '#f2c27a');
  wicker.addColorStop(0.55, '#d39247');
  wicker.addColorStop(1, '#985722');
  bodyPath();
  ctx.fillStyle = wicker;
  ctx.fill();

  ctx.save();
  bodyPath();
  ctx.clip();
  // Interlaced weave following the curve of the rim
  let row = 0;
  for (let wy = rimY + 3; wy < 2; wy += 4.4) {
    const offset = row % 2 === 0 ? 0 : 3.2;
    for (let wx = -29 + offset; wx < 29; wx += 6.4) {
      const curve = Math.sqrt(Math.max(0, 1 - ((wx + 3) / 28) ** 2)) * 5.5 * (1 - (wy - rimY) / 36);
      ctx.fillStyle = 'rgba(255, 236, 200, 0.42)';
      rr(ctx, wx + 0.5, wy + curve + 0.7, 4.6, 2.3, 1.15);
      ctx.fill();
      ctx.fillStyle = 'rgba(101, 56, 20, 0.45)';
      ctx.fillRect(wx + 5.4, wy + curve - 0.4, 0.9, 4.8);
    }
    row += 1;
  }
  // Side shading (lit from the left) + darker underside for a rounded, tactile body
  const side = ctx.createLinearGradient(-27, 0, 27, 0);
  side.addColorStop(0, 'rgba(255, 255, 255, 0.2)');
  side.addColorStop(0.4, 'rgba(255, 255, 255, 0)');
  side.addColorStop(1, 'rgba(60, 28, 6, 0.34)');
  ctx.fillStyle = side;
  ctx.fillRect(-28, rimY - 8, 56, 42);
  const under = ctx.createLinearGradient(0, -10, 0, 0);
  under.addColorStop(0, 'rgba(60, 28, 6, 0)');
  under.addColorStop(1, 'rgba(60, 28, 6, 0.3)');
  ctx.fillStyle = under;
  ctx.fillRect(-28, -10, 56, 10);
  // Top-left specular sheen
  const sheen = ctx.createRadialGradient(-12, -22, 0, -12, -22, 13);
  sheen.addColorStop(0, 'rgba(255, 252, 240, 0.55)');
  sheen.addColorStop(1, 'rgba(255, 252, 240, 0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(-28, rimY - 8, 56, 42);
  ctx.restore();
  bodyPath();
  ctx.strokeStyle = '#5c3415';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Front arc of the glossy rolled rim
  ctx.beginPath();
  ctx.ellipse(0, rimY, 25.5, 6.6, 0, Math.PI, 0, true);
  ctx.strokeStyle = '#7a431b';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = '#d99a52';
  ctx.lineWidth = 3.1;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, rimY - 0.9, 25.5, 6.6, 0, Math.PI * 0.92, Math.PI * 0.45, true);
  ctx.strokeStyle = 'rgba(255, 240, 210, 0.85)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Gingham flap hanging over the front-left of the rim
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-21, rimY + 4);
  ctx.quadraticCurveTo(-14, rimY + 7.8, -6.5, rimY + 7.2);
  ctx.lineTo(-12.5, rimY + 16.5);
  ctx.closePath();
  ctx.fillStyle = '#fff7ed';
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(220, 38, 38, 0.6)';
  for (let gx = -22; gx < -5; gx += 4.4) ctx.fillRect(gx, rimY + 3, 2.2, 15);
  for (let gy = rimY + 3; gy < rimY + 18; gy += 4.4) ctx.fillRect(-22, gy, 17, 2.2);
  ctx.restore();
  ctx.strokeStyle = '#7f1d1d';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  // Glossy leather straps with brass buckles
  for (const lx of [6.5, 15]) {
    const strapTop = rimY + 6.2 - lx * 0.08;
    const strap = ctx.createLinearGradient(lx, 0, lx + 3.4, 0);
    strap.addColorStop(0, '#a3461c');
    strap.addColorStop(1, '#6b2410');
    ctx.fillStyle = strap;
    ctx.strokeStyle = '#431407';
    ctx.lineWidth = 0.9;
    rr(ctx, lx, strapTop, 3.4, 10, 1.1);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fbbf24';
    ctx.strokeStyle = '#7c4a03';
    ctx.lineWidth = 0.6;
    rr(ctx, lx + 0.4, strapTop + 6, 2.6, 2.2, 0.6);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

function lerpAngle(current: number, target: number, t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return wrapAngle(current + wrapAngle(target - current) * clamped);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const u = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-5, edge1 - edge0)));
  return u * u * (3 - 2 * u);
}

interface PerimeterFlightSample {
  x: number;
  y: number;
  tx: number;
  ty: number;
  /** Distance (in grid steps) from the basket end of the path */
  fromHive: number;
  /** Distance (in grid steps) from the exposed target tile */
  distFromTile: number;
  /** 1x on the rail, tucking down to ~0.55x while climbing into the basket */
  scaleMult: number;
  /** Opacity fade only inside the basket opening */
  alpha: number;
  /** Target cube center on canvas */
  cubeX: number;
  cubeTopY: number;
}

/**
 * The route a raccoon walks (the engine's own route is only used for timing). Raccoons stay on the rail as long
 * as possible: they ride it from the basket to the rail spot with the shortest open hop to their tile, then cut
 * straight in through the cleared area instead of weaving along tile edges. Returning raccoons walk the same way back.
 * The result has the same number of points as the engine route, evenly spaced, so progress and timing
 * along it are unchanged.
 */
function displayRoute(collector: Collector, board: Tile[][]): Point[] {
  const size = board.length;
  const enginePath = collector.path;
  const steps = enginePath.length - 1;
  if (steps < 1) return enginePath;
  const target = collector.target;
  const w = size + 2;
  const idx = (x: number, y: number) => (y + 1) * w + (x + 1);
  const onRoad = (x: number, y: number) => x === -1 || y === -1 || x === size || y === size;
  const inBounds = (x: number, y: number) => x >= -1 && y >= -1 && x <= size && y <= size;
  const open = (x: number, y: number) =>
    onRoad(x, y) || (inBounds(x, y) && board[y]?.[x]?.state === 'EMPTY');

  // Road distance from the hive around the ring.
  const home = { x: Math.floor(size / 2), y: size };
  const roadDist = new Int32Array(w * w).fill(-1);
  const roadParent = new Int32Array(w * w).fill(-1);
  const ring: number[] = [idx(home.x, home.y)];
  roadDist[ring[0]] = 0;
  for (let h = 0; h < ring.length; h += 1) {
    const u = ring[h];
    const ux = (u % w) - 1;
    const uy = Math.floor(u / w) - 1;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const vx = ux + dx;
      const vy = uy + dy;
      if (!inBounds(vx, vy) || !onRoad(vx, vy)) continue;
      const v = idx(vx, vy);
      if (roadDist[v] >= 0) continue;
      roadDist[v] = roadDist[u] + 1;
      roadParent[v] = u;
      ring.push(v);
    }
  }

  // Fewest open-air cells from the tile out to the road; ties go to the road spot nearest the hive.
  const airDist = new Int32Array(w * w).fill(-1);
  const airParent = new Int32Array(w * w).fill(-1);
  const queue: number[] = [];
  for (const [dx, dy] of [[0, 1], [-1, 0], [1, 0], [0, -1]]) {
    const x = target.x + dx;
    const y = target.y + dy;
    if (!open(x, y)) continue;
    const v = idx(x, y);
    if (airDist[v] >= 0) continue;
    airDist[v] = 0;
    queue.push(v);
  }
  let exit = -1;
  for (let h = 0; h < queue.length; h += 1) {
    const u = queue[h];
    const ux = (u % w) - 1;
    const uy = Math.floor(u / w) - 1;
    if (exit >= 0 && airDist[u] > airDist[exit]) break;
    if (onRoad(ux, uy)) {
      if (exit < 0 || roadDist[u] < roadDist[exit]) exit = u;
      continue;
    }
    for (const [dx, dy] of [[0, 1], [-1, 0], [1, 0], [0, -1]]) {
      const vx = ux + dx;
      const vy = uy + dy;
      if (!open(vx, vy)) continue;
      const v = idx(vx, vy);
      if (airDist[v] >= 0) continue;
      airDist[v] = airDist[u] + 1;
      airParent[v] = u;
      queue.push(v);
    }
  }
  if (exit < 0 || roadDist[exit] < 0) return enginePath;

  const toPoint = (v: number): Point => ({ x: (v % w) - 1, y: Math.floor(v / w) - 1 });
  const road: Point[] = [];
  for (let v = exit; v >= 0; v = roadParent[v]) road.push(toPoint(v));
  road.reverse();
  const air: Point[] = [];
  for (let v = airParent[exit]; v >= 0; v = airParent[v]) air.push(toPoint(v));
  air.push({ x: target.x, y: target.y });

  // Fly straight wherever the line between two points only crosses open air.
  const clear = (a: Point, b: Point) => {
    const n = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 4));
    for (let i = 1; i < n; i += 1) {
      const x = Math.round(a.x + ((b.x - a.x) * i) / n);
      const y = Math.round(a.y + ((b.y - a.y) * i) / n);
      if ((x !== target.x || y !== target.y) && !open(x, y)) return false;
    }
    return true;
  };
  const straight: Point[] = [road[road.length - 1]];
  let from = road[road.length - 1];
  let k = 0;
  while (k < air.length) {
    let far = k;
    for (let j = air.length - 1; j > k; j -= 1) {
      if (clear(from, air[j])) {
        far = j;
        break;
      }
    }
    from = air[far];
    straight.push(from);
    k = far + 1;
  }
  const outbound = [...road, ...straight.slice(1)];
  const line = collector.phase === 'returning' ? outbound.slice().reverse() : outbound;

  // Resample to the engine's point count so progress maps one-to-one.
  const lengths = [0];
  for (let i = 1; i < line.length; i += 1) {
    lengths.push(lengths[i - 1] + Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y));
  }
  const total = lengths[lengths.length - 1];
  if (total <= 0) return enginePath;
  const out: Point[] = [];
  let seg = 1;
  for (let i = 0; i <= steps; i += 1) {
    const d = (total * i) / steps;
    while (seg < line.length - 1 && lengths[seg] < d) seg += 1;
    const t = (d - lengths[seg - 1]) / Math.max(1e-6, lengths[seg] - lengths[seg - 1]);
    const a = line[seg - 1];
    const b = line[seg];
    out.push({ x: a.x + (b.x - a.x) * Math.min(1, t), y: a.y + (b.y - a.y) * Math.min(1, t) });
  }
  return out;
}

/**
 * Evaluates a raccoon's grounded walk along `collector.path` (the display route):
 * - Uniform cubic B-spline through box-filtered waypoints, so rail corners and peel-offs toward a tile become gentle,
 *   organic rounded curves with continuous tangents (straight runs stay straight and evenly paced)
 * - Stops `reachPx` short of the target tile so the raccoon's head and paws, not its body, land on the tile
 * - Climbs in and out of the picnic basket's open top (`hive.x, hive.entranceY`) at the home end
 */
function samplePerimeterTrackFlight(
  collector: Collector,
  progressAt: number,
  size: number,
  cell: number,
  reachPx: number,
  hive: HiveAnchor,
): PerimeterFlightSample {
  const path = collector.path;
  const cubeX = GRID_LEFT + (collector.target.x + 0.5) * cell;
  const cubeTopY = GRID_TOP + (collector.target.y + 0.41) * cell;

  if (path.length < 2) {
    const pt = path[0] ? boardPointToCanvas(path[0].x, path[0].y, size) : { x: hive.x, y: hive.entranceY };
    return { x: pt.x, y: pt.y, tx: 0, ty: -1, fromHive: 0, distFromTile: 1, scaleMult: 1, alpha: 1, cubeX, cubeTopY };
  }

  const maxS = path.length - 1;
  const raw = (i: number): { x: number; y: number } => {
    if (i < 0) {
      const a = boardPointToCanvas(path[0].x, path[0].y, size);
      const b = raw(Math.min(maxS, -i));
      return { x: 2 * a.x - b.x, y: 2 * a.y - b.y };
    }
    if (i > maxS) {
      const a = boardPointToCanvas(path[maxS].x, path[maxS].y, size);
      const b = raw(Math.max(0, 2 * maxS - i));
      return { x: 2 * a.x - b.x, y: 2 * a.y - b.y };
    }
    return boardPointToCanvas(path[i].x, path[i].y, size);
  };
  // Box prefilter widens each turn over ~2 steps; point reflection keeps both endpoints exact.
  const ctrl = (i: number): { x: number; y: number } => {
    const a = raw(i - 1);
    const b = raw(i);
    const c = raw(i + 1);
    return { x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3 };
  };

  // Hold back from the tile so the raccoon reaches it with its head instead of standing on it.
  const tileEnd = collector.phase === 'outbound' ? maxS : 0;
  const nearTile = collector.phase === 'outbound' ? maxS - 1 : 1;
  const a = raw(tileEnd);
  const b = raw(nearTile);
  const reachS = Math.min(maxS * 0.35, reachPx / Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)));
  const clamped = Math.max(0, Math.min(maxS, progressAt));
  const s = collector.phase === 'outbound' ? Math.min(clamped, maxS - reachS) : Math.max(clamped, reachS);

  const seg = Math.min(Math.floor(s), maxS - 1);
  const u = s - seg;
  const p0 = ctrl(seg - 1);
  const p1 = ctrl(seg);
  const p2 = ctrl(seg + 1);
  const p3 = ctrl(seg + 2);
  const iu = 1 - u;
  const b0 = (iu * iu * iu) / 6;
  const b1 = (3 * u * u * u - 6 * u * u + 4) / 6;
  const b2 = (-3 * u * u * u + 3 * u * u + 3 * u + 1) / 6;
  const b3 = (u * u * u) / 6;
  const d0 = -(iu * iu) / 2;
  const d1 = (3 * u * u - 4 * u) / 2;
  const d2 = (-3 * u * u + 2 * u + 1) / 2;
  const d3 = (u * u) / 2;
  const bx = b0 * p0.x + b1 * p1.x + b2 * p2.x + b3 * p3.x;
  const by = b0 * p0.y + b1 * p1.y + b2 * p2.y + b3 * p3.y;
  let tx = d0 * p0.x + d1 * p1.x + d2 * p2.x + d3 * p3.x;
  let ty = d0 * p0.y + d1 * p1.y + d2 * p2.y + d3 * p3.y;
  if (Math.hypot(tx, ty) < 0.001) {
    tx = p2.x - p1.x;
    ty = p2.y - p1.y;
  }

  const fromHive = collector.phase === 'outbound' ? s : maxS - s;
  const distFromTile = collector.phase === 'outbound' ? maxS - s : s;

  // Ease off the bottom rail and into the picnic basket's open top.
  const hiveSpan = Math.min(0.82, maxS * 0.55);
  const uHive = smoothstep(0, hiveSpan, fromHive);
  const x = hive.x + (bx - hive.x) * uHive;
  const y = hive.entranceY + (by - hive.entranceY) * uHive;

  if (uHive < 0.999) {
    const hiveDirSign = collector.phase === 'outbound' ? 1 : -1;
    const hdx = (bx - hive.x) * hiveDirSign;
    const hdy = (by - hive.entranceY) * hiveDirSign;
    tx = hdx * (1 - uHive) + tx * uHive;
    ty = hdy * (1 - uHive) + ty * uHive;
  }

  // Grounded on the track; quick scale-up pop (0.4 -> 1.0) emerging from the basket & matching shrink-in returning.
  const emergeT = smoothstep(0, 0.58, fromHive);
  const popOvershoot = collector.phase === 'outbound' ? Math.sin(emergeT * Math.PI) * 0.07 : 0;
  const scaleMult = 0.4 + 0.6 * emergeT + popOvershoot;
  const alpha = smoothstep(0.02, 0.16, fromHive);

  return { x, y, tx, ty, fromHive, distFromTile, scaleMult, alpha, cubeX, cubeTopY };
}

/* ---------- 3D clay-toy raccoon sprite sheets & color-tinted offscreen cache ---------- */

const RACCOON_FRAME_SIZE = 128;
const RACCOON_WALK_FRAMES = 4;
const SPRITE_BASE_URL = `${(typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/'}sprites/`;

/**
 * Frame geometry for each 4-frame sheet. `k` = sheet px per raccoon-walk.png px, so every tint feature (face,
 * vest, rim blur) lands on the same body part at the same physical size. The carry sheet's 256 px frames cover
 * 168 walk px (head cheek width and cheek row match the walk sheet exactly), so it's drawn 1.3125x larger and
 * the raccoon never shrinks when it picks up a tile. Both sheets keep the raccoon anchor at the frame center.
 */
interface RaccoonSheetLayout {
  frame: number;
  k: number;
  /** Stitched vest center row (frame px). */
  vestCy: number;
  /** Center row of the untinted face region: eyes, white eye rings, bandit mask, nose (frame px). */
  faceCy: number;
  /** Rounded rect of the held block in every frame (frame px), for its candy gloss highlight. */
  block?: { x0: number; y0: number; x1: number; y1: number };
}

const RACCOON_WALK_LAYOUT: RaccoonSheetLayout = { frame: 128, k: 1, vestCy: 66, faceCy: 16.5 };
const CARRY_WALK_EQUIV = 168;
const RACCOON_CARRY_LAYOUT: RaccoonSheetLayout = {
  frame: 256,
  k: 256 / CARRY_WALK_EQUIV,
  // Cheek row sits at 75.7 (walk: 30); vest and face keep the walk sheet's offsets from it (+36 / -13.5 walk px).
  vestCy: 75.7 + 36 * (256 / CARRY_WALK_EQUIV),
  faceCy: 75.7 - 13.5 * (256 / CARRY_WALK_EQUIV),
  block: { x0: 108.2, y0: 8.6, x1: 147.1, y1: 43.2 },
};
/** Carry frames are drawn this much larger than walk frames for identical head/torso scale. */
const RACCOON_CARRY_DRAW_SCALE = CARRY_WALK_EQUIV / RACCOON_FRAME_SIZE;

type RaccoonSheetKind = 'walk' | 'carry';

let raccoonSheetImg: HTMLImageElement | null = null;
let raccoonCarryImg: HTMLImageElement | null = null;
let raccoonCarryBlockMask: HTMLImageElement | null = null;
let raccoonSheetStarted = false;

const tintedRaccoonCache = new Map<string, HTMLCanvasElement>();
let raccoonShadowSprite: HTMLCanvasElement | null = null;

function loadRaccoonSprite(file: string, onReady: (img: HTMLImageElement) => void) {
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      onReady(img);
      tintedRaccoonCache.clear();
    }
  };
  img.src = `${SPRITE_BASE_URL}${file}`;
}

function ensureRaccoonSheetLoaded() {
  if (raccoonSheetStarted || typeof Image === 'undefined') return;
  raccoonSheetStarted = true;
  loadRaccoonSprite('raccoon-walk.png', (img) => {
    raccoonSheetImg = img;
  });
  loadRaccoonSprite('raccoon-carry.png', (img) => {
    raccoonCarryImg = img;
  });
  loadRaccoonSprite('raccoon-carry-block.png', (img) => {
    raccoonCarryBlockMask = img;
  });
}

// Kick off decoding immediately in browser environments so sprites are ready before first dispatch.
if (typeof window !== 'undefined') {
  ensureRaccoonSheetLoaded();
}

function addSubtleEdgeRim(source: HTMLCanvasElement, rimColor: string, blur: number): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = source.width;
  out.height = source.height;
  const g = out.getContext('2d')!;
  g.save();
  g.shadowColor = rimColor;
  g.shadowBlur = blur;
  g.shadowOffsetX = 0;
  g.shadowOffsetY = 0;
  g.drawImage(source, 0, 0);
  g.restore();
  g.drawImage(source, 0, 0);
  return out;
}

/**
 * Pre-renders and caches a color-matched offscreen copy of a raccoon sheet for `profile.hex`.
 * Uses luminance-preserving `color` + `overlay` + subtle `multiply` compositing over the neutral
 * grey clay sprite, boosts vest color readability, and preserves crisp contrast on the dark bandit
 * mask, glossy eyes, white eye-mask arcs, snout, and ringed tail stripes across all tile colors.
 * The carry sheet additionally gets its held clay block re-painted in vivid candy tile color, after the
 * face pass, so the untinted face region can never leave the block grey.
 */
function getTintedRaccoonSheet(profile: BeeColorProfile, kind: RaccoonSheetKind = 'walk'): HTMLCanvasElement | null {
  const sheet = kind === 'carry' ? raccoonCarryImg : raccoonSheetImg;
  const blockMask = kind === 'carry' ? raccoonCarryBlockMask : null;
  if (!sheet || (kind === 'carry' && !blockMask)) return null;
  const key = `${kind}:${profile.hex}`;
  const cached = tintedRaccoonCache.get(key);
  if (cached) return cached;
  if (tintedRaccoonCache.size > 192) tintedRaccoonCache.clear();

  const layout = kind === 'carry' ? RACCOON_CARRY_LAYOUT : RACCOON_WALK_LAYOUT;
  const { frame, k } = layout;
  const SW = frame * RACCOON_WALK_FRAMES;
  const SH = frame;
  const canvas = document.createElement('canvas');
  canvas.width = SW;
  canvas.height = SH;
  const g = canvas.getContext('2d')!;

  const lum = profile.luminance;
  const sat = profile.saturation;
  const isWhiteOrCream = (profile.isVeryLight && sat < 0.34) || (lum > 0.84 && sat < 0.42);

  // 1. Base neutral grey clay sprite sheet.
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;
  g.drawImage(sheet, 0, 0, SW, SH);

  if (isWhiteOrCream) {
    // Lift neutral clay into crisp bright white/cream instead of flat grey.
    g.globalCompositeOperation = 'screen';
    g.globalAlpha = 0.82;
    g.drawImage(sheet, 0, 0, SW, SH);
    g.globalAlpha = 0.56;
    g.drawImage(sheet, 0, 0, SW, SH);

    g.globalCompositeOperation = 'color';
    g.globalAlpha = 0.88;
    g.fillStyle = profile.hex;
    g.fillRect(0, 0, SW, SH);

    g.globalCompositeOperation = 'soft-light';
    g.globalAlpha = 0.45;
    g.fillStyle = profile.hex;
    g.fillRect(0, 0, SW, SH);
  } else if (profile.isVeryDark) {
    // Rich glossy charcoal/espresso clay without crushing details into a flat dark blob.
    g.globalCompositeOperation = 'color';
    g.globalAlpha = 0.92;
    g.fillStyle = profile.hex;
    g.fillRect(0, 0, SW, SH);

    g.globalCompositeOperation = 'multiply';
    g.globalAlpha = 0.62;
    g.fillStyle = mixHex(profile.hex, 255, 0.28);
    g.fillRect(0, 0, SW, SH);

    g.globalCompositeOperation = 'overlay';
    g.globalAlpha = 0.32;
    g.fillStyle = mixHex(profile.hex, 255, 0.24);
    g.fillRect(0, 0, SW, SH);

    // Subtle top-left studio rim light so dark clay contours stay clearly sculpted.
    const rimCanvas = document.createElement('canvas');
    rimCanvas.width = SW;
    rimCanvas.height = SH;
    const rg = rimCanvas.getContext('2d')!;
    rg.drawImage(sheet, 0, 0, SW, SH);
    rg.globalCompositeOperation = 'destination-out';
    rg.drawImage(sheet, 2.2 * k, 2.6 * k, SW, SH);
    rg.globalCompositeOperation = 'source-in';
    rg.fillStyle = mixHex(profile.hex, 255, 0.78);
    rg.fillRect(0, 0, SW, SH);

    g.globalCompositeOperation = 'screen';
    g.globalAlpha = 0.56;
    g.drawImage(rimCanvas, 0, 0);
  } else {
    // Vivid & midtone clay tinting: lift base clay gently for bright hues without washing out dark stripes.
    if (lum > 0.38) {
      g.globalCompositeOperation = 'soft-light';
      g.globalAlpha = Math.min(0.95, (lum - 0.3) * 1.55);
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, SW, SH);
      if (lum > 0.64) {
        g.globalCompositeOperation = 'screen';
        g.globalAlpha = Math.min(0.38, (lum - 0.6) * 1.2);
        g.drawImage(sheet, 0, 0, SW, SH);
      }
    }

    // Lock hue & saturation to the exact tile color while preserving 3D clay luminance.
    g.globalCompositeOperation = 'color';
    g.globalAlpha = 0.9;
    g.fillStyle = profile.hex;
    g.fillRect(0, 0, SW, SH);

    // Overlay enriches midtone clay pigment while keeping dark shadows dark and bright highlights bright.
    g.globalCompositeOperation = 'overlay';
    g.globalAlpha = 0.44 + sat * 0.16;
    g.fillStyle = profile.hex;
    g.fillRect(0, 0, SW, SH);

    // Subtle multiply glazes the clay so rich hues read solid and appetizing.
    g.globalCompositeOperation = 'multiply';
    g.globalAlpha = lum > 0.68 ? 0.08 : lum > 0.45 ? 0.16 : 0.24;
    g.fillStyle = profile.hex;
    g.fillRect(0, 0, SW, SH);
  }

  const cx = frame / 2;

  // 2. Boost exact tile-color richness on the stitched clay vest for instant color readability.
  if (!profile.isVeryDark) {
    const vestCanvas = document.createElement('canvas');
    vestCanvas.width = SW;
    vestCanvas.height = SH;
    const vg = vestCanvas.getContext('2d')!;
    for (let i = 0; i < RACCOON_WALK_FRAMES; i += 1) {
      const fx = i * frame + cx;
      const cy = layout.vestCy;
      const grad = vg.createRadialGradient(fx, cy, 4 * k, fx, cy, 24 * k);
      grad.addColorStop(0, isWhiteOrCream ? 'rgba(255,255,255,0.44)' : hexToRgba(profile.hex, 0.36));
      grad.addColorStop(0.65, isWhiteOrCream ? 'rgba(255,255,255,0.24)' : hexToRgba(profile.hex, 0.2));
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      vg.fillStyle = grad;
      vg.beginPath();
      vg.ellipse(fx, cy, 26 * k, 20 * k, 0, 0, Math.PI * 2);
      vg.fill();
    }
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.drawImage(vestCanvas, 0, 0);
  }

  // 3. Re-sharpen dark sculpt crevices, vest stitching, and ringed tail stripes via soft overlay.
  g.globalCompositeOperation = 'overlay';
  g.globalAlpha = isWhiteOrCream ? 0.38 : 0.34;
  g.drawImage(sheet, 0, 0, SW, SH);

  // 4. Preserve natural dark bandit mask, glossy eyes, dark nose, and crisp white eye-mask arcs.
  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = SW;
  faceCanvas.height = SH;
  const fg = faceCanvas.getContext('2d')!;
  for (let i = 0; i < RACCOON_WALK_FRAMES; i += 1) {
    fg.save();
    fg.translate(i * frame + cx, layout.faceCy);
    fg.scale(1.55, 1);
    const maskGrad = fg.createRadialGradient(0, 0, 5 * k, 0, 0, 14.5 * k);
    maskGrad.addColorStop(0, 'rgba(255,255,255,0.92)');
    maskGrad.addColorStop(0.65, 'rgba(255,255,255,0.78)');
    maskGrad.addColorStop(1, 'rgba(255,255,255,0)');
    fg.fillStyle = maskGrad;
    fg.beginPath();
    fg.arc(0, 0, 14.5 * k, 0, Math.PI * 2);
    fg.fill();
    fg.restore();
  }
  fg.globalCompositeOperation = 'source-in';
  fg.drawImage(sheet, 0, 0, SW, SH);
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;
  g.drawImage(faceCanvas, 0, 0);

  // 5. Carry sheet only: repaint the held clay block in vivid candy tile color (after the face pass on purpose).
  if (blockMask && layout.block) {
    const s = profile.shades;
    // Raw block clay averages ~67% grey; multiplying by 0.75 re-centers it on neutral 50% so the soft-light
    // pass below keeps the sculpted shading without washing the tile color out.
    const shading = document.createElement('canvas');
    shading.width = SW;
    shading.height = SH;
    const sg = shading.getContext('2d')!;
    sg.drawImage(sheet, 0, 0, SW, SH);
    sg.globalCompositeOperation = 'multiply';
    sg.fillStyle = '#bfbfbf';
    sg.fillRect(0, 0, SW, SH);

    const blockCanvas = document.createElement('canvas');
    blockCanvas.width = SW;
    blockCanvas.height = SH;
    const bg = blockCanvas.getContext('2d')!;
    bg.drawImage(blockMask, 0, 0, SW, SH);
    bg.globalCompositeOperation = 'source-in';
    bg.fillStyle = profile.hex;
    bg.fillRect(0, 0, SW, SH);
    bg.globalCompositeOperation = 'soft-light';
    bg.globalAlpha = profile.isVeryDark ? 0.7 : 0.9;
    bg.drawImage(shading, 0, 0);
    bg.globalAlpha = 1;
    bg.globalCompositeOperation = 'destination-in';
    bg.drawImage(blockMask, 0, 0, SW, SH);
    // Glossy chiclet lighting matching the board tiles: soft top-left lift, shaded lower-right, crisp contour.
    bg.globalCompositeOperation = 'source-atop';
    const { x0, y0, x1, y1 } = layout.block;
    const bw = x1 - x0;
    const bh = y1 - y0;
    for (let i = 0; i < RACCOON_WALK_FRAMES; i += 1) {
      const ox = i * frame;
      const shade = bg.createLinearGradient(ox + x0, y0, ox + x1, y1);
      shade.addColorStop(0, colorWithAlpha(s.rimLight, profile.isVeryDark ? 0.5 : 0.32));
      shade.addColorStop(0.35, colorWithAlpha(s.rimLight, 0));
      shade.addColorStop(0.68, 'rgba(0,0,0,0)');
      shade.addColorStop(1, profile.isVeryLight ? 'rgba(60,40,20,0.2)' : colorWithAlpha(s.ink, 0.32));
      bg.fillStyle = shade;
      bg.fillRect(ox + x0 - 2, y0 - 2, bw + 4, bh + 4);
      const hx = ox + x0 + bw * 0.3;
      const hy = y0 + bh * 0.25;
      const spec = bg.createRadialGradient(hx, hy, 0, hx, hy, bw * 0.26);
      spec.addColorStop(0, 'rgba(255,255,255,0.72)');
      spec.addColorStop(0.5, 'rgba(255,255,255,0.18)');
      spec.addColorStop(1, 'rgba(255,255,255,0)');
      bg.fillStyle = spec;
      bg.fillRect(ox + x0 - 2, y0 - 2, bw + 4, bh + 4);
      bg.strokeStyle = profile.isVeryLight ? 'rgba(70,46,24,0.5)' : colorWithAlpha(s.ink, 0.55);
      bg.lineWidth = 1.6 * k;
      rr(bg, ox + x0 + 0.4, y0 + 0.4, bw - 0.8, bh - 0.8, bw * 0.16);
      bg.stroke();
    }
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.drawImage(blockCanvas, 0, 0);
  }

  // 6. Mask cleanly back to the exact anti-aliased sprite alpha silhouette.
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(sheet, 0, 0, SW, SH);
  g.globalCompositeOperation = 'source-over';

  // 7. Crisp subtle warm-dark rim keeps white, cream, and bright yellow raccoons popping on the cream board.
  const finalSheet = isWhiteOrCream
    ? addSubtleEdgeRim(canvas, 'rgba(54, 30, 12, 0.72)', 2.4 * k)
    : lum > 0.66
      ? addSubtleEdgeRim(canvas, 'rgba(58, 32, 12, 0.56)', 2.0 * k)
      : canvas;

  tintedRaccoonCache.set(key, finalSheet);
  return finalSheet;
}

function getRaccoonShadowSprite(): HTMLCanvasElement {
  if (raccoonShadowSprite) return raccoonShadowSprite;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const g = canvas.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(72, 38, 12, 0.48)');
  grad.addColorStop(0.55, 'rgba(72, 38, 12, 0.28)');
  grad.addColorStop(1, 'rgba(72, 38, 12, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  raccoonShadowSprite = canvas;
  return canvas;
}

/** Compact fallback drawn only for the brief moment before `/sprites/raccoon-walk.png` finishes decoding. */
function drawRaccoonFallback(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  sizePx: number,
  heading: number,
  profile: BeeColorProfile,
) {
  const r = sizePx * 0.24;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(heading + Math.PI / 2);
  const body = ctx.createRadialGradient(-r * 0.3, -r * 0.2, r * 0.1, 0, r * 0.15, r * 1.4);
  body.addColorStop(0, profile.isVeryLight ? '#ffffff' : profile.shades.light);
  body.addColorStop(0.55, profile.hex);
  body.addColorStop(1, profile.shades.dark);
  ctx.fillStyle = body;
  ctx.strokeStyle = '#2b180d';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(0, r * 0.15, r * 0.92, r * 1.15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#2b2420';
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.95, r * 0.65, r * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Grounded 3D clay-toy raccoon blitted from the cached color-tinted 4-frame sprite sheets:
 * - Soft blurred warm-dark oval shadow directly underneath on the board
 * - Plumper (+14% wider) chunky clay proportion, rotated `heading + Math.PI / 2` with a soothing ±7° waddle rock
 * - Snappy 140ms squash-and-stretch grab hop on tile pickup
 * - Returning raccoons switch to the upright carry sheet (tile held in both paws, ~±9.5° two-legged waddle);
 *   until that sheet loads they fall back to the walk sprite plus a code-drawn chiclet in front of the snout
 */
function drawClayRaccoon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  sizePx: number,
  baseSizePx: number,
  tileFacePx: number,
  heading: number,
  stride: number,
  grabPop: number,
  carry: boolean,
  profile: BeeColorProfile,
  dpr: number,
) {
  const tau = Math.PI * 2;
  const phase = ((stride % tau) + tau) % tau;
  const frame = Math.floor(phase / (tau / RACCOON_WALK_FRAMES)) % RACCOON_WALK_FRAMES;
  const carrySheet = carry ? getTintedRaccoonSheet(profile, 'carry') : null;
  // Soothing ±7° (0.122 rad) waddle rock synced to the walk cycle; upright carriers rock ~2.5° more on two legs.
  const waddleSin = Math.sin(stride);
  const waddle = waddleSin * (carrySheet ? 0.166 : 0.122);
  const perpX = -Math.sin(heading);
  const perpY = Math.cos(heading);
  const swayPx = waddleSin * sizePx * (carrySheet ? 0.03 : 0.024);
  const rx = x + perpX * swayPx;
  const ry = y + perpY * swayPx;
  const spriteAngle = heading + Math.PI * 0.5 + waddle;

  // Brief snappy squash-and-stretch grab hop (~140ms) right when a tile is harvested.
  let squashX = 1;
  let squashY = 1;
  let hopLiftY = 0;
  if (grabPop > 0.001) {
    const u = 1 - Math.max(0, Math.min(1, grabPop));
    if (u < 0.35) {
      const k = Math.sin((u / 0.35) * Math.PI);
      squashX = 1 + 0.17 * k;
      squashY = 1 - 0.14 * k;
    } else {
      const k = Math.sin(((u - 0.35) / 0.65) * Math.PI);
      squashX = 1 - 0.09 * k;
      squashY = 1 + 0.14 * k;
      hopLiftY = -sizePx * 0.09 * k;
    }
  }

  // Plumper/wider toy silhouette (+14% wider across the torso).
  const drawW = sizePx * 1.14 * squashX;
  const drawH = sizePx * squashY;

  // 1. Soft grounded drop shadow directly underneath, offset slightly down-right (reaching under the held tile).
  const shadowLead = carrySheet ? sizePx * 0.06 : 0;
  ctx.save();
  ctx.translate(
    rx + sizePx * 0.045 + Math.cos(heading) * shadowLead,
    ry + sizePx * 0.08 + Math.sin(heading) * shadowLead,
  );
  ctx.rotate(heading + Math.PI * 0.5);
  const shadowW = sizePx * 0.66;
  const shadowH = sizePx * (carrySheet ? 1.04 : 0.92);
  ctx.drawImage(getRaccoonShadowSprite(), -shadowW * 0.5, -shadowH * 0.5, shadowW, shadowH);
  ctx.restore();

  // 2. Color-tinted 3D clay raccoon sprite (or compact fallback while image decodes).
  const tintedSheet = carrySheet ? null : getTintedRaccoonSheet(profile);
  if (carrySheet) {
    // Same anchor and same head/torso scale as the walk frames, just a larger frame to fit the raised tile.
    const cw = drawW * RACCOON_CARRY_DRAW_SCALE;
    const ch = drawH * RACCOON_CARRY_DRAW_SCALE;
    const cf = RACCOON_CARRY_LAYOUT.frame;
    ctx.save();
    ctx.translate(rx, ry + hopLiftY);
    ctx.rotate(spriteAngle);
    ctx.drawImage(carrySheet, frame * cf, 0, cf, cf, -cw * 0.5, -ch * 0.5, cw, ch);
    ctx.restore();
  } else if (tintedSheet) {
    ctx.save();
    ctx.translate(rx, ry + hopLiftY);
    ctx.rotate(spriteAngle);
    ctx.drawImage(
      tintedSheet,
      frame * RACCOON_FRAME_SIZE,
      0,
      RACCOON_FRAME_SIZE,
      RACCOON_FRAME_SIZE,
      -drawW * 0.5,
      -drawH * 0.5,
      drawW,
      drawH,
    );
    ctx.restore();
  } else {
    drawRaccoonFallback(ctx, rx, ry + hopLiftY, sizePx, heading, profile);
  }

  // 3. Fallback carrying state (carry sheet not decoded yet): glossy 3D chiclet held out in front of the snout.
  if (carry && !carrySheet) {
    const scaleRatio = sizePx / baseSizePx;
    const baseBlock = Math.max(9.5, Math.min(16.5, tileFacePx * 0.92));
    const grabTileScale = grabPop > 0.001 ? 0.72 + 0.28 * (1 - grabPop) + Math.sin((1 - grabPop) * Math.PI) * 0.14 : 1;
    const blockPx = baseBlock * scaleRatio * grabTileScale;
    // Positioned cleanly out ahead of the raccoon's nose tip (~0.47*sizePx) so it never overlaps the head/body.
    const holdDist = sizePx * 0.45 + blockPx * 0.55;
    const bx = rx + Math.cos(heading) * holdDist;
    const by = ry + Math.sin(heading) * holdDist + hopLiftY * 0.7;
    const blockR = chicletRadius(blockPx, blockPx);

    // Soft tabletop drop shadow beneath the carried chiclet (two feathered warm-dark passes).
    ctx.fillStyle = 'rgba(72, 38, 12, 0.14)';
    rr(
      ctx,
      bx - blockPx * 0.5 + blockPx * 0.08 - 1.2,
      by - blockPx * 0.5 + blockPx * 0.18 - 1.2,
      blockPx + 2.4,
      blockPx + 2.4,
      blockR + 1.2,
    );
    ctx.fill();
    ctx.fillStyle = 'rgba(72, 38, 12, 0.30)';
    rr(
      ctx,
      bx - blockPx * 0.5 + blockPx * 0.1,
      by - blockPx * 0.5 + blockPx * 0.19,
      blockPx,
      blockPx,
      blockR,
    );
    ctx.fill();

    // Crisp light outer rim so the carried block pops unmistakably even against a matching-colored raccoon.
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.lineWidth = Math.max(1.3, blockPx * 0.12);
    rr(ctx, bx - blockPx * 0.5, by - blockPx * 0.5, blockPx, blockPx, blockR);
    ctx.stroke();

    const chiclet = getChicletSprite(profile.shades, baseBlock, baseBlock, dpr);
    const k = blockPx / baseBlock;
    ctx.drawImage(
      chiclet,
      bx - (blockPx * 0.5 + CHICLET_PAD * k),
      by - (blockPx * 0.5 + CHICLET_PAD * k),
      (chiclet.width / dpr) * k,
      (chiclet.height / dpr) * k,
    );
  }
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  kind: 'pollen' | 'sparkle' | 'ring' | 'popCube';
}

interface RaccoonWalkState {
  angle: number;
  visualProg: number;
  phase: 'outbound' | 'returning';
  /** Trot cycle phase, advanced by distance walked so paws stop when the raccoon stops. */
  stride: number;
  /** 1 -> 0 over ~140ms for a snappy squash-and-stretch grab hop on tile pickup. */
  grabPop: number;
  lastX: number;
  lastY: number;
}

interface BasketPulseState {
  bounce: number;
}

export function GameBoard({
  game,
  showAccessible,
  speed,
  paused,
  hasSupporterPass = false,
  dispatch,
}: {
  game: GameState;
  showAccessible: boolean;
  speed: number;
  paused: boolean;
  hasSupporterPass?: boolean;
  dispatch: Dispatch<GameAction>;
}) {
  const boardCanvasRef = useRef<HTMLCanvasElement>(null);
  const beeCanvasRef = useRef<HTMLCanvasElement>(null);
  const latest = useRef({ game, showAccessible, hasSupporterPass });
  latest.current = { game, showAccessible, hasSupporterPass };

  useEffect(() => {
    ensureRaccoonSheetLoaded();
    const boardCanvas = boardCanvasRef.current;
    const beeCanvas = beeCanvasRef.current;
    const boardCtx = boardCanvas?.getContext('2d');
    const beeCtx = beeCanvas?.getContext('2d');
    if (!boardCanvas || !beeCanvas || !boardCtx || !beeCtx) return;

    const getDpr = () =>
      typeof window !== 'undefined' ? Math.min(3, Math.max(1, window.devicePixelRatio || 1)) : SCALE;

    let activeDpr = getDpr();
    syncCanvasDpr(boardCanvas, activeDpr);
    syncCanvasDpr(beeCanvas, activeDpr);

    const backdrop = makeLayer(activeDpr);
    const tiles = makeLayer(activeDpr);
    let backdropSize = -1;
    let backdropDpr = -1;
    let drawnBoard: Tile[][] | null = null;
    let drawnLevel = -1;
    let drawnOverlay = false;
    let drawnDpr = -1;
    let celebrated = false;
    const prevReturning = new Map<number, { hiveIndex: number; x: number; y: number; color: string }>();
    const seenCollectorIds = new Set<number>();
    let tileComboIndex = 0;
    let lastTilePickupAt = 0;
    const particles: Particle[] = [];
    const flightStates = new Map<number, RaccoonWalkState>();
    const displayRoutes = new Map<string, Point[]>();
    const hivePulses = new Map<number, BasketPulseState>();
    let previous = performance.now();
    let accum = 0;
    let frame = 0;

    const triggerBasketBounce = (hiveIndex: number) => {
      hivePulses.set(hiveIndex, { bounce: 1 });
    };

    const spawnPollenBurst = (
      x: number,
      y: number,
      tileHex: string,
      count: number,
      power: number,
      cleanWater: boolean,
      withPopCube = false,
      popSize = 8,
    ) => {
      const profile = getBeeColorProfile(tileHex);
      if (withPopCube) {
        particles.push({
          x,
          y,
          vx: 0,
          vy: 0,
          life: 0,
          maxLife: 0.20,
          size: popSize,
          color: tileHex,
          kind: 'popCube',
        });
      }

      // Color-matched expanding harvest ring
      particles.push({
        x,
        y,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 0.34,
        size: Math.max(3.2, popSize * 0.36),
        color: profile.isVeryLight ? '#38bdf8' : profile.shades.light,
        kind: 'ring',
      });

      const paletteChoices = cleanWater
        ? [tileHex, profile.shades.light, '#8cebff', '#ffe474']
        : [tileHex, profile.shades.light, '#ffd43b', '#fff9db'];

      for (let i = 0; i < count; i += 1) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.55;
        const speedPx = power * (0.38 + Math.random() * 0.65);
        particles.push({
          x: x + (Math.random() - 0.5) * 2.4,
          y: y + (Math.random() - 0.5) * 2.4,
          vx: Math.cos(angle) * speedPx,
          vy: Math.sin(angle) * speedPx - 15 - Math.random() * 14,
          life: 0,
          maxLife: 0.40 + Math.random() * 0.32,
          size: 1.55 + Math.random() * 1.85,
          color: paletteChoices[i % paletteChoices.length],
          kind: i % 2 === 0 ? 'sparkle' : 'pollen',
        });
      }
    };

    const draw = (now: number) => {
      const realDelta = Math.min((now - previous) / 1000, 0.05);
      previous = now;
      if (!paused) {
        accum += realDelta * speed;
        const steps = Math.floor(accum / SIM_STEP_SECONDS);
        if (steps > 0) {
          accum -= steps * SIM_STEP_SECONDS;
          dispatch({ type: 'STEP', steps });
        }
      }

      const current = latest.current;
      const level = activeLevel(current.game);
      const board = current.game.board;
      const size = board.length;
      const cell = GRID_PX / size;
      const renderOffset = paused ? 0 : accum * collectorSpeedForState(current.game);
      const hiveAnchors = computeHiveAnchors(levelHomePoints(level), size);

      // Keep both canvases razor-sharp on high-DPI mobile WebViews (Android + iOS).
      const nextDpr = getDpr();
      if (nextDpr !== activeDpr) {
        activeDpr = nextDpr;
        syncCanvasDpr(boardCanvas, activeDpr);
        syncCanvasDpr(beeCanvas, activeDpr);
      }

      if (backdropSize !== size || backdropDpr !== activeDpr) {
        drawBackdrop(backdrop, size, activeDpr);
        backdropSize = size;
        backdropDpr = activeDpr;
      }

      const needsBoardComposite =
        board !== drawnBoard ||
        drawnLevel !== level.id ||
        drawnOverlay !== current.showAccessible ||
        drawnDpr !== activeDpr;

      if (needsBoardComposite) {
        // Phase 3: Harvest Pop — on touchdown, pop/clear the 3D cube with color-matched pollen sparkles & pluck!
        if (drawnBoard && drawnLevel === level.id && drawnBoard.length === size) {
          let newlyCleared = 0;
          const pickupParticles = size >= 28 ? 6 : 8;
          const faceSize = Math.max(5.5, cell * 0.88);
          board.forEach((row, r) =>
            row.forEach((tile, c) => {
              if (tile.state === 'EMPTY' && drawnBoard![r][c].state !== 'EMPTY') {
                newlyCleared += 1;
                spawnPollenBurst(
                  GRID_LEFT + (c + 0.5) * cell,
                  GRID_TOP + (r + 0.44) * cell,
                  level.palette[tile.colorId],
                  pickupParticles,
                  44,
                  current.hasSupporterPass,
                  true,
                  faceSize,
                );
              }
            }),
          );
          if (newlyCleared > 0) {
            if (now - lastTilePickupAt > 900) {
              tileComboIndex = 0;
            }
            sfx.playTilePluck(tileComboIndex);
            tileComboIndex += newlyCleared;
            lastTilePickupAt = now;
          }
        }
        if (drawnLevel !== level.id) {
          celebrated = false;
          tileComboIndex = 0;
          lastTilePickupAt = 0;
          seenCollectorIds.clear();
          prevReturning.clear();
          flightStates.clear();
          hivePulses.clear();
          sfx.resetTileCombo();
        }
        drawTileLayer(tiles, board, level.palette, current.showAccessible, activeDpr);
        drawnBoard = board;
        drawnLevel = level.id;
        drawnOverlay = current.showAccessible;
        drawnDpr = activeDpr;

        // Composite static perimeter-track frame + 3D cube layer + hive stone aprons onto `boardCanvas`.
        boardCtx.setTransform(1, 0, 0, 1, 0, 0);
        boardCtx.clearRect(0, 0, boardCanvas.width, boardCanvas.height);
        boardCtx.drawImage(backdrop, 0, 0);
        boardCtx.drawImage(tiles, 0, 0);
        boardCtx.setTransform(activeDpr, 0, 0, activeDpr, 0, 0);
        for (const anchor of hiveAnchors) {
          const apronW = 24 * anchor.scale;
          const apronH = Math.max(16, anchor.entranceY - ROAD_BOTTOM_Y + 5);
          boardCtx.fillStyle = '#d7b079';
          rr(boardCtx, anchor.x - apronW * 0.5 - 1.6, ROAD_BOTTOM_Y - 2, apronW + 3.2, apronH, 6);
          boardCtx.fill();
          boardCtx.fillStyle = '#f6e6c4';
          rr(boardCtx, anchor.x - apronW * 0.5, ROAD_BOTTOM_Y - 3, apronW, apronH, 5);
          boardCtx.fill();
        }
      }

      // Clear and paint the lightweight 60fps overlay: picnic basket + grounded raccoons + particles.
      beeCtx.setTransform(activeDpr, 0, 0, activeDpr, 0, 0);
      beeCtx.clearRect(0, 0, CANVAS_W, CANVAS_H);

      // Subtle color-coordinated highlight on exposed tiles a raccoon is walking over to collect.
      const pulse = 0.44 + Math.sin(now / 145) * 0.24;
      const pulseInset = Math.min(1.1, cell * 0.08);
      const pulseRadius = chicletRadius(cell - pulseInset * 2, cell - pulseInset * 2);
      beeCtx.lineWidth = Math.min(1.5, Math.max(0.95, cell * 0.1));
      board.forEach((row, r) =>
        row.forEach((tile, c) => {
          if (tile.state !== 'RESERVED') return;
          const tileProfile = getBeeColorProfile(level.palette[tile.colorId]);
          beeCtx.strokeStyle = tileProfile.isVeryLight
            ? `rgba(56, 189, 248, ${pulse.toFixed(2)})`
            : `rgba(255, 250, 218, ${pulse.toFixed(2)})`;
          rr(
            beeCtx,
            GRID_LEFT + c * cell + pulseInset,
            GRID_TOP + r * cell + pulseInset,
            cell - pulseInset * 2,
            cell - pulseInset * 2,
            pulseRadius,
          );
          beeCtx.stroke();
        }),
      );

      // A raccoon dropping its tile off at the basket gives the basket a gentle bounce.
      const activeIds = new Set(current.game.collectors.map((c) => c.id));
      for (const [id, info] of prevReturning) {
        if (!activeIds.has(id)) {
          triggerBasketBounce(info.hiveIndex);
          prevReturning.delete(id);
        }
      }
      for (const collector of current.game.collectors) {
        const hive = resolveHiveForCollector(collector, hiveAnchors);
        const laneHex = level.palette[collector.colorId];
        if (!seenCollectorIds.has(collector.id)) {
          seenCollectorIds.add(collector.id);
          sfx.playBeeFlutter();
        }
        if (collector.phase === 'returning') {
          prevReturning.set(collector.id, {
            hiveIndex: hive.index,
            x: hive.x,
            y: hive.entranceY,
            color: laneHex,
          });
        }
      }

      if (!paused && realDelta > 0) {
        for (const [idx, hp] of hivePulses) {
          hp.bounce = Math.max(0, hp.bounce - realDelta * 3.2 * Math.max(1, speed * 0.75));
          if (hp.bounce <= 0.001) hivePulses.delete(idx);
        }
      }

      // 1. Back half of the glossy picnic basket(s) (shadow, grass tufts, dark arched opening) centered below board.
      for (const anchor of hiveAnchors) {
        drawPicnicBasket(beeCtx, anchor, hivePulses.get(anchor.index)?.bounce ?? 0, 'back');
      }

      // Chunky clay-toy proportions: ~2.45x single tile width, naturally overlapping the cream wooden rail.
      const tileFacePx = cell - Math.max(0.42, cell * 0.048) * 2;
      const raccoonSizePx = Math.max(32, Math.min(54, cell * 2.45));
      const halfStepPx = raccoonSizePx * 0.28;
      const reachPx = raccoonSizePx * 0.42;

      // Resolve cached display routes first so we can separate consecutive raccoons cleanly along each rail stream.
      const routedCollectors = current.game.collectors.map((engineCollector) => {
        const routeKey = `${engineCollector.id}:${engineCollector.phase}`;
        let route = displayRoutes.get(routeKey);
        if (!route) {
          route = displayRoute(engineCollector, board);
          displayRoutes.set(routeKey, route);
        }
        return { ...engineCollector, path: route };
      });

      // Calming parade spacing along the perimeter track: separate consecutive raccoons in the same travel
      // direction while tapering lag smoothly to 0 near the tile & basket so none vanish early or miss pickups.
      const streamGroups = new Map<string, Array<{ collector: Collector; rawProg: number }>>();
      for (const collector of routedCollectors) {
        const rawProg = collector.progress + renderOffset;
        const p0 = collector.path[0];
        const p1 = collector.path[Math.min(1, collector.path.length - 1)];
        const pEnd = collector.path[collector.path.length - 1];
        const pPrev = collector.path[Math.max(0, collector.path.length - 2)];
        const homeDx =
          collector.phase === 'outbound'
            ? (p1?.x ?? 0) - (p0?.x ?? 0)
            : (pPrev?.x ?? 0) - (pEnd?.x ?? 0);
        const sideKey = homeDx < -0.1 ? 'L' : homeDx > 0.1 ? 'R' : 'C';
        const key = `${collector.phase}:${sideKey}`;
        let group = streamGroups.get(key);
        if (!group) {
          group = [];
          streamGroups.set(key, group);
        }
        group.push({ collector, rawProg });
      }

      const spacedProgById = new Map<number, number>();
      const maxVisualLag = size >= 28 ? 3.4 : 2.8;
      for (const group of streamGroups.values()) {
        group.sort((a, b) => b.rawProg - a.rawProg);
        let leaderProg = Infinity;
        for (const item of group) {
          const maxS = Math.max(0, item.collector.path.length - 1);
          const minGap =
            item.collector.phase === 'returning'
              ? size >= 28
                ? 2.05
                : 1.85
              : size >= 28
                ? 1.75
                : 1.6;
          const clampedRaw = Math.max(0, Math.min(maxS, item.rawProg));
          const unclampedTarget = Math.min(clampedRaw, leaderProg - minGap);
          const requestedLag = Math.max(0, clampedRaw - unclampedTarget);
          // Smoothly relax separation near the destination so every raccoon reaches its tile and basket on cue,
          // while keeping newly spawned outbound raccoons neatly spaced right out of the picnic basket.
          const endEase =
            item.collector.phase === 'outbound'
              ? smoothstep(0, 3.6, maxS - clampedRaw)
              : smoothstep(0, 3.2, maxS - clampedRaw) * smoothstep(0, 1.5, clampedRaw);
          const appliedLag = Math.min(requestedLag, maxVisualLag * endEase);
          const desired = Math.max(0, Math.min(maxS, clampedRaw - appliedLag));
          spacedProgById.set(item.collector.id, desired);
          leaderProg = desired;
        }
      }

      const poses = routedCollectors
        .map((collector) => {
          const hive = resolveHiveForCollector(collector, hiveAnchors);
          const rawProg = collector.progress + renderOffset;
          const targetSpacedProg = spacedProgById.get(collector.id) ?? rawProg;

          let state = flightStates.get(collector.id);
          if (!state) {
            const initSample = samplePerimeterTrackFlight(
              collector,
              targetSpacedProg,
              size,
              cell,
              reachPx,
              hive,
            );
            const initAngle =
              Math.hypot(initSample.tx, initSample.ty) > 0.001
                ? Math.atan2(initSample.ty, initSample.tx)
                : -Math.PI / 2;
            state = {
              angle: initAngle,
              visualProg: targetSpacedProg,
              phase: collector.phase,
              stride: collector.id * 1.7,
              grabPop: 0,
              lastX: initSample.x,
              lastY: initSample.y,
            };
            flightStates.set(collector.id, state);
          } else if (state.phase !== collector.phase) {
            // Harvested: trigger snappy 140ms squash-and-stretch grab hop and head home along the rail.
            state.phase = collector.phase;
            state.visualProg = targetSpacedProg;
            if (collector.phase === 'returning') {
              state.grabPop = 1;
            }
          } else if (!paused && realDelta > 0) {
            const progBlend = 1 - Math.exp(-realDelta * 22 * speed);
            state.visualProg += (targetSpacedProg - state.visualProg) * progBlend;
          }

          if (!paused && realDelta > 0 && state.grabPop > 0) {
            state.grabPop = Math.max(0, state.grabPop - realDelta / 0.14);
          }

          const prog = paused ? targetSpacedProg : state.visualProg;
          const sample = samplePerimeterTrackFlight(collector, prog, size, cell, reachPx, hive);

          const targetAngle =
            Math.hypot(sample.tx, sample.ty) > 0.001 ? Math.atan2(sample.ty, sample.tx) : state.angle;
          if (!paused && realDelta > 0) {
            state.angle = lerpAngle(state.angle, targetAngle, 1 - Math.exp(-realDelta * 16 * speed));
          }

          // Locked to the rail centerline: no lateral weave, hover, or drift.
          const renderX = sample.x;
          const renderY = sample.y;
          const walked = Math.hypot(renderX - state.lastX, renderY - state.lastY);
          if (!paused && walked < cell * 3) {
            state.stride += (walked / halfStepPx) * Math.PI;
          }
          state.lastX = renderX;
          state.lastY = renderY;

          return {
            collector,
            hive,
            profile: getBeeColorProfile(level.palette[collector.colorId]),
            sample,
            renderX,
            renderY,
            heading: state.angle,
            stride: state.stride,
            grabPop: state.grabPop,
          };
        })
        .sort((a, b) => a.renderY - b.renderY);

      const drawPose = ({
        collector,
        hive,
        profile,
        sample,
        renderX,
        renderY,
        heading,
        stride,
        grabPop,
      }: (typeof poses)[number]) => {
        if (sample.alpha <= 0.02) return;
        beeCtx.save();
        // Clip deep-inside basket raccoons cleanly at the front rim line so tails never poke through the wicker body.
        if (sample.fromHive < 0.56) {
          beeCtx.beginPath();
          beeCtx.rect(0, 0, CANVAS_W, hive.entranceY + 5 * hive.scale);
          beeCtx.clip();
        }
        beeCtx.globalAlpha = sample.alpha;
        drawClayRaccoon(
          beeCtx,
          renderX,
          renderY,
          raccoonSizePx * sample.scaleMult,
          raccoonSizePx,
          tileFacePx,
          heading,
          stride,
          grabPop,
          collector.phase === 'returning',
          profile,
          activeDpr,
        );
        beeCtx.restore();
      };

      // 2. Raccoons emerging from or ducking into the basket opening render BEHIND the front rim, gingham lid & handle.
      for (const pose of poses) {
        if (pose.sample.fromHive < 0.72) drawPose(pose);
      }

      // 3. Front wall, rolled rim, overhanging red gingham lid & arched handle of the picnic basket(s).
      for (const anchor of hiveAnchors) {
        drawPicnicBasket(beeCtx, anchor, hivePulses.get(anchor.index)?.bounce ?? 0, 'front');
      }

      // 4. Raccoons trotting freely along the perimeter rail & board render cleanly above the basket rim/handle.
      for (const pose of poses) {
        if (pose.sample.fromHive >= 0.72) drawPose(pose);
      }

      if (flightStates.size > 200) {
        for (const id of flightStates.keys()) {
          if (!activeIds.has(id)) flightStates.delete(id);
        }
        for (const key of displayRoutes.keys()) {
          if (!activeIds.has(Number(key.split(':')[0]))) displayRoutes.delete(key);
        }
      }
      if (seenCollectorIds.size > 600) {
        for (const id of seenCollectorIds) {
          if (!activeIds.has(id)) seenCollectorIds.delete(id);
        }
      }

      if (!celebrated && isComplete(current.game)) {
        celebrated = true;
        const colors = Object.values(level.palette);
        for (let i = 0; i < 22; i += 1) {
          spawnPollenBurst(
            GRID_LEFT + Math.random() * GRID_PX,
            GRID_TOP + Math.random() * GRID_PX,
            colors[i % colors.length],
            6,
            90,
            current.hasSupporterPass,
          );
        }
      }

      // 5. Render harvest-pop 3D cube flashes, expanding rings & color-matched pollen sparkle bursts.
      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const particle = particles[i];
        particle.life += realDelta;
        if (particle.life >= particle.maxLife) {
          particles.splice(i, 1);
          continue;
        }
        const t = particle.life / particle.maxLife;
        const fade = Math.pow(1 - t, 1.35);

        if (particle.kind === 'popCube') {
          const popScale = 1.04 + 0.36 * Math.sin(t * Math.PI * 0.82);
          const w = particle.size * popScale;
          beeCtx.save();
          beeCtx.globalAlpha = 0.88 * (1 - t);
          drawBlockTileAt(beeCtx, particle.x - w * 0.5, particle.y - w * 0.5, w, w, shades(particle.color));
          beeCtx.restore();
          continue;
        }

        if (particle.kind === 'ring') {
          const ringR = particle.size + t * (cell * 0.65 + 6.5);
          beeCtx.globalAlpha = 0.72 * (1 - t);
          beeCtx.strokeStyle = particle.color;
          beeCtx.lineWidth = Math.max(0.8, 1.85 * (1 - t));
          beeCtx.beginPath();
          beeCtx.arc(particle.x, particle.y, ringR, 0, Math.PI * 2);
          beeCtx.stroke();
          continue;
        }

        const drag = Math.pow(0.18, realDelta);
        particle.vx *= drag;
        particle.vy = particle.vy * drag - 12 * realDelta;
        particle.x += particle.vx * realDelta;
        particle.y += particle.vy * realDelta;

        beeCtx.globalAlpha = fade;
        beeCtx.fillStyle = particle.color;
        const r = particle.size * (1 - t * 0.32);

        if (particle.kind === 'sparkle') {
          beeCtx.save();
          beeCtx.translate(particle.x, particle.y);
          beeCtx.rotate(t * 2.2);
          beeCtx.beginPath();
          beeCtx.moveTo(0, -r * 1.45);
          beeCtx.quadraticCurveTo(r * 0.25, -r * 0.25, r * 1.45, 0);
          beeCtx.quadraticCurveTo(r * 0.25, r * 0.25, 0, r * 1.45);
          beeCtx.quadraticCurveTo(-r * 0.25, r * 0.25, -r * 1.45, 0);
          beeCtx.quadraticCurveTo(-r * 0.25, -r * 0.25, 0, -r * 1.45);
          beeCtx.closePath();
          beeCtx.fill();
          beeCtx.restore();
        } else {
          beeCtx.beginPath();
          beeCtx.arc(particle.x, particle.y, r, 0, Math.PI * 2);
          beeCtx.fill();
        }
      }
      beeCtx.globalAlpha = 1;

      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [dispatch, speed, paused]);

  const pollination = activeLevel(game).campaignLayout?.pollination;
  const pollen = pollination ? remainingPollen(game.board) : 0;
  return (
    <>
      <div className="board-stage">
        <canvas ref={boardCanvasRef} className="board-canvas" aria-hidden="true" />
        {/* Sits in the open strip beside the hive under the board, so it doesn't take a row of screen height. */}
        {pollination && (
          <p className="pollination-goal" role="status">
            {pollen > 0
              ? `Clear ${pollen} marked ${pollen === 1 ? 'flower' : 'flowers'} to open the seal${pollination.cache ? ' & Field Cache' : ''}`
              : `Seal${pollination.cache ? ' & Field Cache' : ''} open!`}
          </p>
        )}
        <canvas
          ref={beeCanvasRef}
          className="board-bee-canvas"
          role="img"
          aria-label="Puzzle board: raccoons trot out of the picnic basket, around the wooden rail to their matching tiles, and carry them home"
        />
      </div>
    </>
  );
}

/* ---------- blocks ---------- */

export function Cube({
  color,
  count,
  mystery = false,
  locked = false,
  status,
  reachable = false,
}: {
  color: string;
  count: number;
  mystery?: boolean;
  locked?: boolean;
  status?: SlotStatus;
  reachable?: boolean;
}) {
  const concealed = mystery || locked;
  return (
    <span
      className={`cube ${mystery ? 'cube-mystery' : ''} ${locked ? 'cube-locked' : ''} ${status ? `cube-${status.toLowerCase()}` : ''} ${reachable && !concealed ? 'cube-reachable' : ''}`}
      style={cubeVars(locked ? '#63574d' : mystery ? '#c89b66' : color)}
    >
      {locked ? (
        <svg className="cube-padlock" viewBox="0 0 36 40" aria-hidden="true">
          <path
            d="M11 17 V12 a7 7 0 0 1 14 0 v5"
            fill="none"
            stroke="#e8eef7"
            strokeWidth="3.6"
            strokeLinecap="round"
          />
          <rect x="7" y="16" width="22" height="18" rx="4.5" fill="#f2c230" stroke="#7a4c10" strokeWidth="2.2" />
          <rect x="9" y="18" width="18" height="4" rx="2" fill="#ffe794" opacity="0.8" />
          <circle cx="18" cy="24.2" r="2.4" fill="#5a3408" />
          <path d="M18 25.5 v4.2" stroke="#5a3408" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      ) : mystery ? (
        <span className="cube-question">?</span>
      ) : (
        <span className="cube-number">{count}</span>
      )}
      {status === 'PARKED' && (
        <span className="cube-zzz" aria-hidden="true">
          z<i>z</i>
        </span>
      )}
    </span>
  );
}

/**
 * Playful Midwest mini-tornado ("twister") exit animation rendered over a holding-slot well
 * the instant an active block's remaining count hits 0: swirling vortex rings yank the 3D cube
 * upward in a corkscrew spiral out of play without blocking the slot for new taps.
 */
export function SlotTornado({ color }: { color: string }) {
  const gradientId = useId();
  return (
    <div className="slot-tornado" style={cubeVars(color)} aria-hidden="true">
      <svg className="slot-tornado-funnel" viewBox="0 0 76 108">
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#e6eef8" stopOpacity="0.72" />
            <stop offset="55%" stopColor="#cbd7e8" stopOpacity="0.48" />
            <stop offset="100%" stopColor="#d9c3a3" stopOpacity="0.18" />
          </linearGradient>
        </defs>
        <path
          className="slot-tornado-cone"
          d="M12 12 Q38 4 64 12 L47 96 Q38 102 29 96 Z"
          fill={`url(#${gradientId})`}
        />
        <ellipse className="twister-ring twister-ring-1" cx="38" cy="15" rx="26" ry="6.5" />
        <ellipse className="twister-ring twister-ring-2" cx="38" cy="31" rx="22" ry="5.6" />
        <ellipse className="twister-ring twister-ring-3" cx="38" cy="48" rx="17.5" ry="4.8" />
        <ellipse className="twister-ring twister-ring-4" cx="38" cy="65" rx="13.5" ry="4.0" />
        <ellipse className="twister-ring twister-ring-5" cx="38" cy="82" rx="9.5" ry="3.2" />
        <circle className="twister-fleck twister-fleck-1" cx="16" cy="24" r="2.2" />
        <circle className="twister-fleck twister-fleck-2" cx="61" cy="20" r="1.9" />
        <circle className="twister-fleck twister-fleck-3" cx="54" cy="46" r="2.1" />
        <circle className="twister-fleck twister-fleck-4" cx="22" cy="56" r="1.8" />
      </svg>
      <div className="slot-tornado-cube">
        <span className="cube">
          <span className="cube-number">0</span>
        </span>
      </div>
    </div>
  );
}

export function SlotTornadoLayer({ game, palette }: { game: GameState; palette: Record<number, string> }) {
  const previous = useRef(game);
  const [exits, setExits] = useState<{ id: string; boxIndex: number; color: string }[]>([]);

  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = game;
    if (game.levelId !== before.levelId || game.simSteps < before.simSteps) {
      setExits([]);
      return;
    }
    if (game.simSteps <= before.simSteps) return;
    const activeIds = new Set(game.collectors.map((collector) => collector.id));
    const finished = before.slots.filter((slot) => {
      if (game.slots.some((current) => current.id === slot.id)) return false;
      const deliveries = before.collectors.filter(
        (collector) => collector.slotId === slot.id && collector.phase === 'returning' && !activeIds.has(collector.id),
      ).length;
      return deliveries >= slot.remainingCount;
    });
    if (finished.length === 0) return;
    setExits((current) => [...current, ...finished.map((slot) => ({
      id: slot.id,
      boxIndex: slot.boxIndex,
      color: palette[slot.colorId],
    }))]);
    sfx.playTornadoWhirl();
  }, [game, palette]);

  return <div className="slot-exit-layer" aria-hidden="true">
    {exits.map((exit) => <div
      key={exit.id}
      className="slot-exit-position"
      style={{ left: `${(exit.boxIndex + 0.5) / game.slotCapacity * 100}%`, width: `${100 / game.slotCapacity}%` }}
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget) setExits((current) => current.filter((item) => item.id !== exit.id));
      }}
    ><SlotTornado color={exit.color} /></div>)}
  </div>;
}

interface HitchLine {
  key: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  colorA: string;
  colorB: string;
}

/** Draws split-color twine along each visible supply or holding-slot bundle. */
export function HitchLinks({
  rootRef,
  watch,
  palette,
}: {
  rootRef: RefObject<HTMLElement | null>;
  watch: unknown;
  palette: Record<number, string>;
}) {
  const [lines, setLines] = useState<HitchLine[]>([]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const measure = () => {
      const nodes = root.querySelectorAll<HTMLElement>('[data-link-id]');
      const groups = new Map<string, HTMLElement[]>();
      nodes.forEach((node) => {
        const id = node.dataset.linkId!;
        groups.set(id, [...(groups.get(id) ?? []), node]);
      });
      const rootRect = root.getBoundingClientRect();
      const next: HitchLine[] = [];
      const segments = Array.from(groups).flatMap(([id, nodes]) =>
        nodes.slice(1).map((b, index) => ({ key: `${id}-${index}`, a: nodes[index], b })),
      );
      for (const { key, a, b } of segments) {
        if (rootRect.width === 0) continue;
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        const cx1 = ra.left - rootRect.left + ra.width / 2;
        const cy1 = ra.top - rootRect.top + ra.height / 2;
        const cx2 = rb.left - rootRect.left + rb.width / 2;
        const cy2 = rb.top - rootRect.top + rb.height / 2;
        const dx = cx2 - cx1;
        const dy = cy2 - cy1;
        const dist = Math.hypot(dx, dy);
        if (dist < 4) continue;
        const ux = dx / dist;
        const uy = dy / dist;
        const edgeA = Math.max(
          0,
          Math.min(
            Math.abs(ux) > 0.2 ? ra.width / 2 / Math.abs(ux) : ra.width,
            Math.abs(uy) > 0.2 ? ra.height / 2 / Math.abs(uy) : ra.height,
          ) - 4.5,
        );
        const edgeB = Math.max(
          0,
          Math.min(
            Math.abs(ux) > 0.2 ? rb.width / 2 / Math.abs(ux) : rb.width,
            Math.abs(uy) > 0.2 ? rb.height / 2 / Math.abs(uy) : rb.height,
          ) - 4.5,
        );
        const faceLift = Math.abs(uy) < 0.35 ? -2 : 0;
        next.push({
          key,
          x1: cx1 + ux * edgeA,
          y1: cy1 + uy * edgeA + faceLift,
          x2: cx2 - ux * edgeB,
          y2: cy2 - uy * edgeB + faceLift,
          colorA: a.dataset.linkColor ?? '#d9963c',
          colorB: b.dataset.linkColor ?? '#d9963c',
        });
      }
      setLines(next);
    };
    measure();
    let raf = 0;
    const until = performance.now() + 380;
    const follow = (now: number) => {
      measure();
      if (now < until) raf = requestAnimationFrame(follow);
    };
    raf = requestAnimationFrame(follow);
    root.addEventListener('animationend', measure);
    root.addEventListener('transitionend', measure);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(root);
    return () => {
      cancelAnimationFrame(raf);
      root.removeEventListener('animationend', measure);
      root.removeEventListener('transitionend', measure);
      observer?.disconnect();
    };
  }, [rootRef, watch, palette]);

  if (lines.length === 0) return null;
  return (
    <svg className="tray-hitches" aria-hidden="true">
      {lines.map((line) => {
        const mx = (line.x1 + line.x2) / 2;
        const my = (line.y1 + line.y2) / 2;
        return (
          <g key={line.key}>
            <line x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2} stroke="#3b200d" strokeWidth="15" strokeLinecap="round" />
            <line x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2} stroke="#fffaf0" strokeWidth="11.2" strokeLinecap="round" />
            <line x1={line.x1} y1={line.y1} x2={mx} y2={my} stroke={line.colorA} strokeWidth="7.4" strokeLinecap="round" />
            <line x1={mx} y1={my} x2={line.x2} y2={line.y2} stroke={line.colorB} strokeWidth="7.4" strokeLinecap="round" />
            <circle cx={line.x1} cy={line.y1} r="2.3" fill="#ffe08a" stroke="#3b200d" strokeWidth="1.2" />
            <circle cx={line.x2} cy={line.y2} r="2.3" fill="#ffe08a" stroke="#3b200d" strokeWidth="1.2" />
            <circle cx={mx} cy={my} r="4.6" fill="#fffaf0" stroke="#3b200d" strokeWidth="1.8" />
            <circle cx={mx} cy={my} r="2" fill="#d4922a" />
          </g>
        );
      })}
    </svg>
  );
}
