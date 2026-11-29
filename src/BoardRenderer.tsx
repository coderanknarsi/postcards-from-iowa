import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type Dispatch, type RefObject } from 'react';
import {
  activeLevel,
  collectorSpeedForSize,
  isComplete,
  levelHomePoints,
  SIM_STEP_SECONDS,
  type Collector,
  type GameAction,
  type GameState,
  type SlotStatus,
  type Tile,
} from './game';
import { sfx } from './sfx';

export type Sprite = 'bee' | 'goldfinch' | 'tractor';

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
const CANVAS_H = 446;
const GRID_LEFT = 42;
const GRID_TOP = 34;
const GRID_PX = 336;
const ROAD_LEFT_X = 23;
const ROAD_RIGHT_X = 397;
const ROAD_TOP_Y = 19;
const ROAD_BOTTOM_Y = 387;
const ROAD_WIDTH = 19;
const CARD = { x: 6, y: 4, w: 408, h: 404, r: 26, depth: 11 };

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

function syncCanvasDpr(canvas: HTMLCanvasElement, dpr: number): boolean {
  const targetW = Math.round(CANVAS_W * dpr);
  const targetH = Math.round(CANVAS_H * dpr);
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

  // Pasture-grass shoulder + 4-sided Iowa crushed-limestone gravel road where tractors travel.
  const roadW = ROAD_RIGHT_X - ROAD_LEFT_X;
  const roadH = ROAD_BOTTOM_Y - ROAD_TOP_Y;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  ctx.strokeStyle = '#92c65e';
  ctx.lineWidth = ROAD_WIDTH + 7;
  rr(ctx, ROAD_LEFT_X, ROAD_TOP_Y, roadW, roadH, 12);
  ctx.stroke();

  ctx.strokeStyle = '#ae956e';
  ctx.lineWidth = ROAD_WIDTH + 2.2;
  rr(ctx, ROAD_LEFT_X, ROAD_TOP_Y, roadW, roadH, 11);
  ctx.stroke();

  ctx.strokeStyle = '#ccb99a';
  ctx.lineWidth = ROAD_WIDTH;
  rr(ctx, ROAD_LEFT_X, ROAD_TOP_Y, roadW, roadH, 11);
  ctx.stroke();

  ctx.strokeStyle = '#dccdb2';
  ctx.lineWidth = ROAD_WIDTH * 0.52;
  rr(ctx, ROAD_LEFT_X, ROAD_TOP_Y, roadW, roadH, 10);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(146, 120, 86, 0.44)';
  ctx.lineWidth = 2;
  for (const offset of [-3.8, 3.8]) {
    rr(
      ctx,
      ROAD_LEFT_X - offset,
      ROAD_TOP_Y - offset,
      roadW + offset * 2,
      roadH + offset * 2,
      Math.max(6, 11 + offset),
    );
    ctx.stroke();
  }

  const gravelRng = seeded(size * 313 + 71);
  const pebblePalette = ['#f8f2e4', '#b8a383', '#968265', '#cbb899', '#efe6d2'];
  const perim = 2 * (roadW + roadH);
  for (let i = 0; i < 280; i += 1) {
    const along = gravelRng() * perim;
    const spread = (gravelRng() - 0.5) * (ROAD_WIDTH - 3.2);
    let gx = 0;
    let gy = 0;
    if (along < roadW) {
      gx = ROAD_LEFT_X + along;
      gy = ROAD_TOP_Y + spread;
    } else if (along < roadW + roadH) {
      gx = ROAD_RIGHT_X + spread;
      gy = ROAD_TOP_Y + (along - roadW);
    } else if (along < 2 * roadW + roadH) {
      gx = ROAD_LEFT_X + (along - roadW - roadH);
      gy = ROAD_BOTTOM_Y + spread;
    } else {
      gx = ROAD_LEFT_X + spread;
      gy = ROAD_TOP_Y + (along - 2 * roadW - roadH);
    }
    ctx.fillStyle = pebblePalette[i % pebblePalette.length];
    ctx.beginPath();
    ctx.arc(gx, gy, 0.65 + gravelRng() * 0.95, 0, Math.PI * 2);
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
  const wellGrad = ctx.createLinearGradient(0, GRID_TOP, 0, GRID_TOP + GRID_PX);
  wellGrad.addColorStop(0, '#7c83a3');
  wellGrad.addColorStop(1, '#848baa');
  ctx.fillStyle = wellGrad;
  ctx.fillRect(GRID_LEFT, GRID_TOP, GRID_PX, GRID_PX);

  ctx.strokeStyle = 'rgba(44, 49, 74, 0.12)';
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
  inner.addColorStop(0, 'rgba(30, 34, 58, .22)');
  inner.addColorStop(1, 'rgba(30, 34, 58, 0)');
  ctx.fillStyle = inner;
  ctx.fillRect(GRID_LEFT, GRID_TOP, GRID_PX, 8);
  ctx.restore();
}

/**
 * Draws a tactile, chiseled 3D toy cube in `color`:
 * deep extruded vertical front wall, 4-sided beveled top face, inner cushion sheen, and crisp front ridge highlight.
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
  const radius = Math.max(1.5, minDim * 0.21);
  const depth = Math.max(1.9, h * 0.265);
  const topH = Math.max(2.1, h - depth);
  const bevel = Math.max(0.68, minDim * 0.102);

  ctx.save();

  // 1. Deep extruded 3D front vertical wall with subtle cylinder-corner shading.
  const wallGrad = ctx.createLinearGradient(0, y + topH - 1, 0, y + h);
  wallGrad.addColorStop(0, color.midDark);
  wallGrad.addColorStop(0.55, color.dark);
  wallGrad.addColorStop(1, color.ink);
  ctx.fillStyle = wallGrad;
  rr(ctx, x, y, w, h, radius);
  ctx.fill();

  ctx.save();
  rr(ctx, x, y, w, h, radius);
  ctx.clip();
  const sideShade = ctx.createLinearGradient(x, 0, x + w, 0);
  sideShade.addColorStop(0, 'rgba(0, 0, 0, 0.2)');
  sideShade.addColorStop(0.18, 'rgba(255, 255, 255, 0.05)');
  sideShade.addColorStop(0.82, 'rgba(0, 0, 0, 0)');
  sideShade.addColorStop(1, 'rgba(0, 0, 0, 0.24)');
  ctx.fillStyle = sideShade;
  ctx.fillRect(x, y + topH * 0.5, w, h - topH * 0.5);
  ctx.restore();

  // 2. Chiseled 4-sided outer bevel rim on the elevated top face (lit from top-left).
  const bevelGrad = ctx.createLinearGradient(x, y, x + w, y + topH);
  bevelGrad.addColorStop(0, color.light);
  bevelGrad.addColorStop(0.45, color.rimLight);
  bevelGrad.addColorStop(1, color.midDark);
  ctx.fillStyle = bevelGrad;
  rr(ctx, x, y, w, topH, radius);
  ctx.fill();

  // 3. Saturated inner cube plateau + soft upper-left toy-plastic cushion sheen.
  const innerW = Math.max(1, w - bevel * 2);
  const innerH = Math.max(1, topH - bevel * 1.85);
  const innerR = Math.max(0.9, radius - bevel * 0.72);
  const ix = x + bevel;
  const iy = y + bevel * 0.82;

  ctx.fillStyle = color.base;
  rr(ctx, ix, iy, innerW, innerH, innerR);
  ctx.fill();

  ctx.save();
  rr(ctx, ix, iy, innerW, innerH, innerR);
  ctx.clip();
  const gloss = ctx.createLinearGradient(ix, iy, ix + innerW * 0.75, iy + innerH);
  gloss.addColorStop(0, 'rgba(255, 255, 255, 0.36)');
  gloss.addColorStop(0.38, 'rgba(255, 255, 255, 0.08)');
  gloss.addColorStop(1, 'rgba(0, 0, 0, 0.08)');
  ctx.fillStyle = gloss;
  ctx.fillRect(ix, iy, innerW, innerH);
  ctx.restore();

  // 4. Crisp specular ridge along the front edge where top face meets vertical front wall.
  ctx.save();
  rr(ctx, x, y, w, topH, radius);
  ctx.clip();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
  ctx.lineWidth = Math.max(0.55, minDim * 0.048);
  ctx.beginPath();
  ctx.moveTo(x + radius * 0.65, y + topH - 0.35);
  ctx.lineTo(x + w - radius * 0.65, y + topH - 0.35);
  ctx.stroke();
  ctx.restore();

  // 5. Crisp outer contour so adjacent cubes of the same color pop individually.
  ctx.strokeStyle = 'rgba(16, 20, 36, 0.34)';
  ctx.lineWidth = Math.max(0.44, minDim * 0.042);
  rr(ctx, x + 0.18, y + 0.18, w - 0.36, h - 0.36, radius);
  ctx.stroke();
  ctx.restore();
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
  const shadowOffsetY = Math.min(2.05, cell * 0.145);
  const shadowOffsetX = Math.min(0.55, cell * 0.042);
  syncCanvasDpr(layer, dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

  // Grounded 3D cube contact shadow cast onto the board well.
  ctx.fillStyle = 'rgba(14, 18, 36, 0.38)';
  board.forEach((row, r) =>
    row.forEach((tile, c) => {
      if (tile.state === 'EMPTY') return;
      rr(
        ctx,
        GRID_LEFT + c * cell + gap + shadowOffsetX,
        GRID_TOP + r * cell + gap + shadowOffsetY,
        face,
        face,
        Math.max(1.5, face * 0.21),
      );
      ctx.fill();
    }),
  );
  const hiddenShade = shades('#c29560');
  board.forEach((row, r) =>
    row.forEach((tile, c) => {
      if (tile.state === 'EMPTY') return;
      const x = GRID_LEFT + c * cell + gap;
      const y = GRID_TOP + r * cell + gap;
      if (tile.isHidden) {
        drawBlockTileAt(ctx, x, y, face, face, hiddenShade);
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
      drawBlockTileAt(ctx, x, y, face, face, shades(palette[tile.colorId]));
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

function drawBarn(ctx: CanvasRenderingContext2D, x: number, y: number, barnScale = 1) {
  const roofTop = y - 8;
  const knee = y - 1;
  const eave = y + 6;
  const base = y + 36;
  const half = 25;
  ctx.save();
  if (barnScale !== 1) {
    ctx.translate(x, y + 12);
    ctx.scale(barnScale, barnScale);
    ctx.translate(-x, -(y + 12));
  }

  ctx.fillStyle = 'rgba(90, 40, 10, .3)';
  ctx.beginPath();
  ctx.ellipse(x, base + 2, 38, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  const wall = ctx.createLinearGradient(0, eave, 0, base);
  wall.addColorStop(0, '#d8463a');
  wall.addColorStop(1, '#b0322a');
  ctx.fillStyle = wall;
  ctx.fillRect(x - half, eave - 1, half * 2, base - eave + 1);
  ctx.strokeStyle = 'rgba(110, 25, 18, .35)';
  ctx.lineWidth = 0.8;
  for (let bx = x - half + 5; bx < x + half; bx += 5) {
    ctx.beginPath();
    ctx.moveTo(bx, eave);
    ctx.lineTo(bx, base);
    ctx.stroke();
  }
  ctx.fillStyle = '#9aa0a6';
  ctx.fillRect(x - half - 1, base - 3, half * 2 + 2, 3);

  ctx.beginPath();
  ctx.moveTo(x - half - 4, eave);
  ctx.lineTo(x - half + 3, knee);
  ctx.lineTo(x, roofTop);
  ctx.lineTo(x + half - 3, knee);
  ctx.lineTo(x + half + 4, eave);
  ctx.closePath();
  ctx.fillStyle = '#5b5f66';
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - half + 3, eave);
  ctx.lineTo(x - half + 7, knee + 2);
  ctx.lineTo(x, roofTop + 4);
  ctx.lineTo(x + half - 7, knee + 2);
  ctx.lineTo(x + half - 3, eave);
  ctx.closePath();
  ctx.fillStyle = '#c93d33';
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x - 5, y - 3, 10, 8);
  ctx.fillStyle = '#4a2a1c';
  ctx.fillRect(x - 3.6, y - 1.6, 7.2, 5.2);
  ctx.fillStyle = '#f2c14e';
  ctx.fillRect(x - 3.6, y + 1.6, 7.2, 2);

  // Golden honeycomb crest above the barn doorway for the Prairie Honeybee apiary.
  ctx.fillStyle = '#ffd43b';
  ctx.strokeStyle = '#7c4a08';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  for (let i = 0; i < 6; i += 1) {
    const ang = (Math.PI / 3) * i - Math.PI / 6;
    const hx = x + Math.cos(ang) * 2.5;
    const hy = y + 9.4 + Math.sin(ang) * 2.5;
    if (i === 0) ctx.moveTo(hx, hy);
    else ctx.lineTo(hx, hy);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  const doorTop = y + 14;
  const doorW = 11;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x - doorW - 1.5, doorTop - 1.5, doorW * 2 + 3, base - doorTop - 1.5);
  ctx.fillStyle = '#2b1710';
  ctx.fillRect(x - doorW + 1, doorTop + 1, doorW * 2 - 2, base - doorTop - 4);
  for (const side of [-1, 1]) {
    const left = side < 0 ? x - half + 1 : x + doorW + 2;
    ctx.fillStyle = '#c63a31';
    ctx.fillRect(left, doorTop, half - doorW - 3, base - doorTop - 3);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(left, doorTop, half - doorW - 3, base - doorTop - 3);
    ctx.beginPath();
    ctx.moveTo(left, doorTop);
    ctx.lineTo(left + half - doorW - 3, base - 3);
    ctx.moveTo(left + half - doorW - 3, doorTop);
    ctx.lineTo(left, base - 3);
    ctx.stroke();
  }

  ctx.fillStyle = '#e9c46a';
  rr(ctx, x + half + 5, base - 9, 11, 8, 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(150, 105, 30, .6)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(x + half + 8, base - 9);
  ctx.lineTo(x + half + 8, base - 1);
  ctx.moveTo(x + half + 12.5, base - 9);
  ctx.lineTo(x + half + 12.5, base - 1);
  ctx.stroke();
  const silo = ctx.createLinearGradient(x - half - 15, 0, x - half - 4, 0);
  silo.addColorStop(0, '#b8bec5');
  silo.addColorStop(0.5, '#eef1f4');
  silo.addColorStop(1, '#a3a9b0');
  ctx.fillStyle = silo;
  ctx.fillRect(x - half - 15, eave - 4, 11, base - eave + 3);
  ctx.beginPath();
  ctx.arc(x - half - 9.5, eave - 4, 5.5, Math.PI, 0);
  ctx.fillStyle = '#7b8189';
  ctx.fill();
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

function hashSlotLaneOffset(slotId: string): number {
  let h = 0;
  for (let i = 0; i < slotId.length; i += 1) {
    h = (h * 31 + slotId.charCodeAt(i)) | 0;
  }
  return ((Math.abs(h) % 3) - 1) * 1.15;
}

/**
 * Evaluates a C1-smooth quadratic-Bezier corner-rounded position and analytical tangent
 * along `collector.path` so Prairie Honeybees bank gracefully around turns with zero 90° snaps.
 */
function smoothCollectorSample(
  collector: Collector,
  progressAt: number,
  size: number,
  hoverStandOffPx: number,
): { x: number; y: number; tx: number; ty: number; fromBarn: number; s: number; maxS: number } {
  const path = collector.path;
  const maxS = path.length - 1;
  if (maxS <= 0) {
    const only = boardPointToCanvas(path[0]?.x ?? 0, path[0]?.y ?? 0, size);
    return { x: only.x, y: only.y, tx: 0, ty: -1, fromBarn: 1, s: 0, maxS: 0 };
  }

  const wp = (k: number): { x: number; y: number } => {
    const pt = boardPointToCanvas(path[k].x, path[k].y, size);
    if (hoverStandOffPx > 0) {
      if (collector.phase === 'outbound' && k === maxS) {
        const prev = boardPointToCanvas(path[maxS - 1].x, path[maxS - 1].y, size);
        const dx = prev.x - pt.x;
        const dy = prev.y - pt.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.01) {
          const pull = Math.min(dist * 0.45, hoverStandOffPx);
          return { x: pt.x + (dx / dist) * pull, y: pt.y + (dy / dist) * pull };
        }
      } else if (collector.phase === 'returning' && k === 0) {
        const next = boardPointToCanvas(path[1].x, path[1].y, size);
        const dx = next.x - pt.x;
        const dy = next.y - pt.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.01) {
          const pull = Math.min(dist * 0.45, hoverStandOffPx);
          return { x: pt.x + (dx / dist) * pull, y: pt.y + (dy / dist) * pull };
        }
      }
    }
    return pt;
  };

  const s = Math.max(0, Math.min(maxS, progressAt));
  // Wide quadratic Bezier corner radius eliminates all 90° grid snaps on lane turns.
  const cornerR = 0.46;
  const nearK = Math.round(s);
  let bx = 0;
  let by = 0;
  let tx = 0;
  let ty = -1;

  if (nearK >= 1 && nearK <= maxS - 1 && Math.abs(s - nearK) < cornerR) {
    const dx1 = path[nearK].x - path[nearK - 1].x;
    const dy1 = path[nearK].y - path[nearK - 1].y;
    const dx2 = path[nearK + 1].x - path[nearK].x;
    const dy2 = path[nearK + 1].y - path[nearK].y;
    if (dx1 !== dx2 || dy1 !== dy2) {
      const pPrev = wp(nearK - 1);
      const pCorner = wp(nearK);
      const pNext = wp(nearK + 1);
      const ax = pPrev.x + (pCorner.x - pPrev.x) * (1 - cornerR);
      const ay = pPrev.y + (pCorner.y - pPrev.y) * (1 - cornerR);
      const cx = pCorner.x + (pNext.x - pCorner.x) * cornerR;
      const cy = pCorner.y + (pNext.y - pCorner.y) * cornerR;
      const u = (s - (nearK - cornerR)) / (2 * cornerR);
      const om = 1 - u;
      bx = om * om * ax + 2 * om * u * pCorner.x + u * u * cx;
      by = om * om * ay + 2 * om * u * pCorner.y + u * u * cy;
      tx = 2 * om * (pCorner.x - ax) + 2 * u * (cx - pCorner.x);
      ty = 2 * om * (pCorner.y - ay) + 2 * u * (cy - pCorner.y);
    } else {
      const seg = Math.min(Math.floor(s), maxS - 1);
      const frac = s - seg;
      const p0 = wp(seg);
      const p1 = wp(seg + 1);
      bx = p0.x + (p1.x - p0.x) * frac;
      by = p0.y + (p1.y - p0.y) * frac;
      tx = p1.x - p0.x;
      ty = p1.y - p0.y;
    }
  } else {
    const seg = Math.min(Math.floor(s), maxS - 1);
    const frac = s - seg;
    const p0 = wp(seg);
    const p1 = wp(seg + 1);
    bx = p0.x + (p1.x - p0.x) * frac;
    by = p0.y + (p1.y - p0.y) * frac;
    tx = p1.x - p0.x;
    ty = p1.y - p0.y;
  }

  const fromBarn = collector.phase === 'outbound' ? s : maxS - s;
  const uBarn = Math.max(0, Math.min(1, fromBarn / 0.55));
  const doorDip = (1 - uBarn) * (1 - uBarn) * 14;
  return { x: bx, y: by + doorDip, tx, ty, fromBarn, s, maxS };
}

/**
 * Top-down American Goldfinch (Dev Tools sprite option), consistent in all 360° travel directions.
 */
function drawGoldfinch(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  heading: number,
  time: number,
  id: number,
  carry: Shades | null,
) {
  const flap = Math.sin(time * 0.028 + id * 1.7);
  // World-space drop shadow beneath bird.
  ctx.save();
  ctx.translate(x + 1.4 * scale, y + 2.4 * scale);
  ctx.rotate(heading);
  ctx.scale(scale, scale);
  ctx.fillStyle = 'rgba(70, 35, 10, .22)';
  ctx.beginPath();
  ctx.ellipse(0, 0, 6.2, 4.4 + Math.abs(flap) * 1.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(heading);
  ctx.scale(scale, scale);

  if (carry) {
    drawBlockTileAt(ctx, 6.6, -2.6, 4.8, 5.2, carry);
  }

  // Forked black tail feathers.
  ctx.fillStyle = '#1f2229';
  ctx.beginPath();
  ctx.moveTo(-3.8, -1.6);
  ctx.lineTo(-9.6, -3.4);
  ctx.lineTo(-7.8, 0);
  ctx.lineTo(-9.6, 3.4);
  ctx.lineTo(-3.8, 1.6);
  ctx.closePath();
  ctx.fill();

  // Flapping black-and-white wings on left & right.
  for (const side of [-1, 1] as const) {
    ctx.save();
    ctx.scale(1, side);
    ctx.translate(-0.6, 2.3);
    ctx.rotate(0.28 + flap * 0.36);
    ctx.fillStyle = '#1f2229';
    ctx.beginPath();
    ctx.ellipse(0, 2.6, 3.2, 4.4, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-1.8, 1.9, 3.5, 1.0);
    ctx.restore();
  }

  // Plump yellow body & head from above.
  ctx.fillStyle = '#ffd21f';
  ctx.strokeStyle = '#b98500';
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.ellipse(0, 0, 5.6, 4.1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#fff07e';
  ctx.beginPath();
  ctx.ellipse(-0.4, 0, 3.4, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Head + black forehead cap + conical orange beak.
  ctx.fillStyle = '#ffd21f';
  ctx.beginPath();
  ctx.arc(4.2, 0, 3.0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#1f2229';
  ctx.beginPath();
  ctx.arc(4.8, 0, 2.6, -Math.PI * 0.44, Math.PI * 0.44);
  ctx.quadraticCurveTo(3.6, 0, 4.8 - Math.cos(Math.PI * 0.44) * 2.6, -Math.sin(Math.PI * 0.44) * 2.6);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#ff8a1f';
  ctx.beginPath();
  ctx.moveTo(6.8, -1.25);
  ctx.lineTo(9.5, 0);
  ctx.lineTo(6.8, 1.25);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Compact, high-readability top-down Prairie Honeybee rendered at 60fps on `<canvas>`:
 * - Offset grounded drop shadow beneath the bee for floating depth above the board
 * - Color-coded radial pollen glow + crisp assigned-color accent ring for instant lane readability
 * - Plump oval golden-yellow & dark-brown striped abdomen, warm fuzzy thorax, tiny bobbing antennae
 * - Rapidly fluttering translucent white wings (or shimmering sky-blue Clean Water Pass supporter wings)
 * - Plump color-coded pollen baskets + harvested cube parcel on the return trip
 */
function drawHoneybee(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  heading: number,
  bank: number,
  time: number,
  id: number,
  carry: Shades | null,
  laneColorHex: string,
  laneShades: Shades,
  cleanWaterSkin: boolean,
) {
  const wingPrimary = Math.sin(time * 0.058 + id * 1.93);
  const wingSecondary = Math.sin(time * 0.116 + id * 0.77);
  const flutter = wingPrimary * 0.78 + wingSecondary * 0.22;
  const hoverBob = Math.sin(time * 0.009 + id * 1.37) * 0.35;

  // 1. Grounded drop shadow offset below-right (world space) so the bee visibly floats above the puzzle board.
  ctx.save();
  ctx.translate(x + 2.1 * scale, y + (4.5 - hoverBob * 0.5) * scale);
  ctx.rotate(heading);
  ctx.scale(scale, scale);
  ctx.fillStyle = 'rgba(34, 20, 8, 0.23)';
  ctx.beginPath();
  ctx.ellipse(-0.4, 0, 6.4, 4.3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(34, 20, 8, 0.10)';
  ctx.beginPath();
  ctx.ellipse(0.4, 0, 4.4, 6.8 + Math.abs(flutter) * 1.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2. Color-coded pollen glow + crisp lane-color accent halo ring so players read assigned colors effortlessly.
  ctx.save();
  ctx.translate(x, y + hoverBob * scale);
  const glowR = (carry ? 11.4 : 9.6) * scale;
  const glow = ctx.createRadialGradient(0, 0, 1.2 * scale, 0, 0, glowR);
  glow.addColorStop(0, hexToRgba(laneColorHex, carry ? 0.44 : 0.34));
  glow.addColorStop(0.62, hexToRgba(laneColorHex, 0.16));
  glow.addColorStop(1, hexToRgba(laneColorHex, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, glowR, 0, Math.PI * 2);
  ctx.fill();

  // Crisp subtle color-coded accent ring around the hovering bee.
  ctx.strokeStyle = hexToRgba(laneShades.light, carry ? 0.88 : 0.72);
  ctx.lineWidth = Math.max(0.9, 1.15 * scale);
  ctx.beginPath();
  ctx.arc(0, 0, 6.9 * scale, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = hexToRgba(laneColorHex, 0.92);
  ctx.lineWidth = Math.max(0.65, 0.78 * scale);
  ctx.beginPath();
  ctx.arc(0, 0, 6.25 * scale, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // 3. Bee local space (aligned to smooth flight heading + gentle turn banking).
  ctx.save();
  ctx.translate(x, y + hoverBob * scale);
  ctx.rotate(heading);
  ctx.scale(scale, scale * (1 - Math.abs(bank) * 0.06));
  ctx.translate(0, bank * 0.7);

  // Harvested 3D color parcel tucked cleanly in front + plump color-coded pollen baskets on hind sides.
  if (carry) {
    drawBlockTileAt(ctx, 5.1, -2.35, 4.4, 4.7, carry);
    for (const side of [-1, 1] as const) {
      ctx.fillStyle = laneShades.base;
      ctx.strokeStyle = laneShades.ink;
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.ellipse(-2.1, side * 3.85, 1.85, 1.2, side * 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = laneShades.light;
      ctx.beginPath();
      ctx.arc(-1.85, side * 3.65, 0.58, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Outbound color-coded pollen-saddle dots so lane color is doubly clear even inside the body silhouette.
    for (const side of [-1, 1] as const) {
      ctx.fillStyle = laneShades.base;
      ctx.strokeStyle = '#2a170b';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.ellipse(-1.9, side * 3.35, 1.25, 0.82, side * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  // 4. Tiny delicate antennae at the front of the head.
  const antWiggle = Math.sin(time * 0.014 + id * 2.1) * 0.16;
  ctx.strokeStyle = '#24130a';
  ctx.lineWidth = 0.72;
  ctx.lineCap = 'round';
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(4.9, side * 0.95);
    ctx.quadraticCurveTo(6.7, side * (1.55 + antWiggle), 7.65, side * (2.55 + antWiggle));
    ctx.stroke();
    ctx.fillStyle = cleanWaterSkin ? '#7ce8ff' : '#f7b728';
    ctx.beginPath();
    ctx.arc(7.65, side * (2.55 + antWiggle), 0.52, 0, Math.PI * 2);
    ctx.fill();
  }

  // 5. Plump oval abdomen (golden-yellow with crisp dark-brown stripes).
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(-2.35, 0, 4.35, 3.35, 0, 0, Math.PI * 2);
  const abdGrad = ctx.createLinearGradient(-6.6, -2.5, 1.8, 2.5);
  abdGrad.addColorStop(0, '#eaa012');
  abdGrad.addColorStop(0.55, '#ffd43b');
  abdGrad.addColorStop(1, '#ffe474');
  ctx.fillStyle = abdGrad;
  ctx.fill();

  // Clip 3 warm dark-espresso honeybee stripes cleanly inside the oval abdomen.
  ctx.save();
  ctx.clip();
  ctx.fillStyle = '#331b0e';
  ctx.fillRect(-5.65, -4, 1.25, 8);
  ctx.fillRect(-3.35, -4, 1.35, 8);
  ctx.fillRect(-0.95, -4, 1.2, 8);

  // Subtle color-coded pollen band accent on the abdomen tip.
  ctx.fillStyle = hexToRgba(laneShades.light, 0.42);
  ctx.beginPath();
  ctx.ellipse(-2.4, -1.15, 2.8, 1.05, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = '#26140a';
  ctx.lineWidth = 0.82;
  ctx.beginPath();
  ctx.ellipse(-2.35, 0, 4.35, 3.35, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Tiny tucked tail tip.
  ctx.fillStyle = '#26140a';
  ctx.beginPath();
  ctx.moveTo(-6.45, -0.75);
  ctx.lineTo(-7.55, 0);
  ctx.lineTo(-6.45, 0.75);
  ctx.closePath();
  ctx.fill();

  // 6. Fuzzy warm honey-brown thorax + espresso head.
  ctx.fillStyle = '#593216';
  ctx.strokeStyle = '#24130a';
  ctx.lineWidth = 0.78;
  ctx.beginPath();
  ctx.ellipse(1.65, 0, 2.55, 2.65, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Golden-amber fuzzy collar on thorax (or subtle sky-aqua supporter collar for Clean Water Pass).
  ctx.fillStyle = cleanWaterSkin ? '#9beeff' : '#e89d1e';
  ctx.beginPath();
  ctx.ellipse(1.9, 0, 1.65, 1.95, 0, 0, Math.PI * 2);
  ctx.fill();

  // Lane-color nectar dot on top of thorax so players can spot assigned color directly on the bee too.
  ctx.fillStyle = laneShades.light;
  ctx.strokeStyle = laneShades.ink;
  ctx.lineWidth = 0.45;
  ctx.beginPath();
  ctx.arc(1.55, 0, 1.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Rounded dark head + glossy compound eyes.
  ctx.fillStyle = '#2a160c';
  ctx.strokeStyle = '#170b05';
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  ctx.ellipse(4.15, 0, 1.65, 2.05, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  for (const side of [-1, 1] as const) {
    ctx.fillStyle = '#fff6dc';
    ctx.beginPath();
    ctx.arc(4.55, side * 1.05, 0.36, 0, Math.PI * 2);
    ctx.fill();
  }

  // 7. Rapidly fluttering 60fps translucent double wings (white gossamer or shimmering Clean Water sky-blue!).
  for (const side of [-1, 1] as const) {
    const bankTilt = side * bank * 0.18;
    const sweep = -0.58 + flutter * 0.46 + bankTilt;
    const ghostSweep = -0.58 - flutter * 0.34 + bankTilt;

    // Motion-blur gossamer trailing wing pass for silky 60fps flutter.
    ctx.save();
    ctx.translate(1.35, side * 1.45);
    ctx.scale(1, side);
    ctx.rotate(ghostSweep);
    ctx.fillStyle = cleanWaterSkin ? 'rgba(150, 232, 255, 0.28)' : 'rgba(255, 255, 255, 0.28)';
    ctx.beginPath();
    ctx.ellipse(-1.4, 3.55, 2.15, 4.35, 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Primary forewing + smaller hindwing.
    ctx.save();
    ctx.translate(1.45, side * 1.45);
    ctx.scale(1, side);
    ctx.rotate(sweep);

    // Hindwing
    ctx.fillStyle = cleanWaterSkin ? 'rgba(176, 240, 255, 0.68)' : 'rgba(255, 253, 246, 0.68)';
    ctx.strokeStyle = cleanWaterSkin ? 'rgba(84, 198, 240, 0.72)' : 'rgba(198, 178, 146, 0.62)';
    ctx.lineWidth = 0.45;
    ctx.beginPath();
    ctx.ellipse(-2.45, 2.55, 1.45, 2.85, 0.38, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Forewing with translucent pearlescent / sky-blue shimmer
    const wingGrad = ctx.createLinearGradient(-2.6, 0.4, 0.8, 6.6);
    if (cleanWaterSkin) {
      const shimmer = 0.82 + 0.14 * Math.sin(time * 0.012 + id);
      wingGrad.addColorStop(0, `rgba(232, 252, 255, ${shimmer.toFixed(2)})`);
      wingGrad.addColorStop(0.55, 'rgba(154, 231, 255, 0.84)');
      wingGrad.addColorStop(1, 'rgba(104, 208, 250, 0.66)');
    } else {
      wingGrad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
      wingGrad.addColorStop(0.65, 'rgba(252, 249, 238, 0.78)');
      wingGrad.addColorStop(1, 'rgba(240, 232, 212, 0.54)');
    }
    ctx.fillStyle = wingGrad;
    ctx.strokeStyle = cleanWaterSkin ? 'rgba(72, 190, 238, 0.88)' : 'rgba(164, 142, 112, 0.72)';
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    ctx.ellipse(-1.1, 3.75, 2.15, 4.55, 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Delicate wing vein highlight
    ctx.strokeStyle = cleanWaterSkin ? 'rgba(255, 255, 255, 0.78)' : 'rgba(255, 255, 255, 0.82)';
    ctx.lineWidth = 0.42;
    ctx.beginPath();
    ctx.moveTo(-0.35, 0.85);
    ctx.quadraticCurveTo(-0.95, 3.2, -1.65, 6.2);
    ctx.stroke();

    ctx.restore();
  }

  ctx.restore();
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
  kind: 'pollen' | 'sparkle' | 'ring';
}

interface BeeFlightState {
  angle: number;
  bank: number;
  visualProg: number;
  phase: 'outbound' | 'returning';
  trail: Array<{ x: number; y: number }>;
  lastTrailAt: number;
}

export function GameBoard({
  game,
  showAccessible,
  sprite,
  speed,
  paused,
  hasSupporterPass = false,
  dispatch,
}: {
  game: GameState;
  showAccessible: boolean;
  sprite: Sprite;
  speed: number;
  paused: boolean;
  hasSupporterPass?: boolean;
  dispatch: Dispatch<GameAction>;
}) {
  const boardCanvasRef = useRef<HTMLCanvasElement>(null);
  const beeCanvasRef = useRef<HTMLCanvasElement>(null);
  const latest = useRef({ game, showAccessible, sprite, hasSupporterPass });
  latest.current = { game, showAccessible, sprite, hasSupporterPass };

  useEffect(() => {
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
    const prevReturning = new Map<number, { x: number; y: number; color: string }>();
    const seenCollectorIds = new Set<number>();
    let tileComboIndex = 0;
    let lastTilePickupAt = 0;
    const particles: Particle[] = [];
    const flightStates = new Map<number, BeeFlightState>();
    let previous = performance.now();
    let accum = 0;
    let frame = 0;

    const spawnPollenBurst = (
      x: number,
      y: number,
      tileHex: string,
      count: number,
      power: number,
      cleanWater: boolean,
    ) => {
      // Soft golden + tile-colored expanding pollen halo ring
      particles.push({
        x,
        y,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 0.36,
        size: 3.4,
        color: cleanWater ? '#9ceeff' : '#ffe066',
        kind: 'ring',
      });

      const paletteChoices = cleanWater
        ? [tileHex, '#ffe474', '#8cebff', '#fff9db']
        : [tileHex, '#ffd43b', '#ffe885', '#fff8dc'];

      for (let i = 0; i < count; i += 1) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.55;
        const speedPx = power * (0.35 + Math.random() * 0.65);
        particles.push({
          x: x + (Math.random() - 0.5) * 2.5,
          y: y + (Math.random() - 0.5) * 2.5,
          vx: Math.cos(angle) * speedPx,
          vy: Math.sin(angle) * speedPx - 14 - Math.random() * 14,
          life: 0,
          maxLife: 0.42 + Math.random() * 0.34,
          size: 1.5 + Math.random() * 1.8,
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
      const renderOffset = paused ? 0 : accum * collectorSpeedForSize(size);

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
        if (drawnBoard && drawnLevel === level.id && drawnBoard.length === size) {
          let newlyCleared = 0;
          const pickupParticles = size >= 28 ? 5 : 7;
          board.forEach((row, r) =>
            row.forEach((tile, c) => {
              if (tile.state === 'EMPTY' && drawnBoard![r][c].state !== 'EMPTY') {
                newlyCleared += 1;
                spawnPollenBurst(
                  GRID_LEFT + (c + 0.5) * cell,
                  GRID_TOP + (r + 0.5) * cell,
                  level.palette[tile.colorId],
                  pickupParticles,
                  42,
                  current.hasSupporterPass,
                );
              }
            }),
          );
          if (newlyCleared > 0) {
            if (now - lastTilePickupAt > 1200) {
              tileComboIndex = 0;
            }
            sfx.playTilePluck(tileComboIndex);
            tileComboIndex += newlyCleared;
            lastTilePickupAt = now;
            if (tileComboIndex >= 6 && tileComboIndex % 6 === 0) {
              sfx.playPollenChime();
            }
          }
        }
        if (drawnLevel !== level.id) {
          celebrated = false;
          tileComboIndex = 0;
          lastTilePickupAt = 0;
          seenCollectorIds.clear();
          flightStates.clear();
          sfx.resetTileCombo();
        }
        drawTileLayer(tiles, board, level.palette, current.showAccessible, activeDpr);
        drawnBoard = board;
        drawnLevel = level.id;
        drawnOverlay = current.showAccessible;
        drawnDpr = activeDpr;

        // Composite static board + apiary barns once onto `boardCanvas` (untouched on intermediate 60fps bee frames).
        boardCtx.setTransform(1, 0, 0, 1, 0, 0);
        boardCtx.clearRect(0, 0, boardCanvas.width, boardCanvas.height);
        boardCtx.drawImage(backdrop, 0, 0);
        boardCtx.drawImage(tiles, 0, 0);
        boardCtx.setTransform(activeDpr, 0, 0, activeDpr, 0, 0);

        const homes = levelHomePoints(level);
        const barnScale = homes.length > 1 ? 0.82 : 1;
        for (const home of homes) {
          const pt = boardPointToCanvas(home.x, home.y, size);
          boardCtx.fillStyle = '#626989';
          rr(boardCtx, pt.x - 13 * barnScale, ROAD_BOTTOM_Y, 26 * barnScale, 26, 5);
          boardCtx.fill();
          drawBarn(boardCtx, pt.x, ROAD_BOTTOM_Y + 4, barnScale);
        }
      }

      // Clear and paint the lightweight 60fps HTML5 `<canvas>` Honeybee overlay.
      beeCtx.setTransform(activeDpr, 0, 0, activeDpr, 0, 0);
      beeCtx.clearRect(0, 0, CANVAS_W, CANVAS_H);

      // Subtle warm pulsing highlight on tiles currently targeted by inbound honeybees.
      const pulse = 0.42 + Math.sin(now / 150) * 0.26;
      const pulseInset = Math.min(1.2, cell * 0.09);
      const pulseRadius = Math.min(3, Math.max(1.8, cell * 0.22));
      beeCtx.strokeStyle = `rgba(255, 248, 210, ${pulse})`;
      beeCtx.lineWidth = Math.min(1.45, Math.max(0.95, cell * 0.1));
      board.forEach((row, r) =>
        row.forEach((tile, c) => {
          if (tile.state !== 'RESERVED') return;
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

      const activeIds = new Set(current.game.collectors.map((c) => c.id));
      for (const [id, info] of prevReturning) {
        if (!activeIds.has(id)) {
          spawnPollenBurst(info.x, info.y, info.color, 4, 30, current.hasSupporterPass);
          prevReturning.delete(id);
        }
      }
      for (const collector of current.game.collectors) {
        if (!seenCollectorIds.has(collector.id)) {
          seenCollectorIds.add(collector.id);
          sfx.playBeeFlutter();
        }
        if (collector.phase === 'returning') {
          const dest = collector.path[collector.path.length - 1];
          const destPt = boardPointToCanvas(dest.x, dest.y, size);
          prevReturning.set(collector.id, {
            x: destPt.x,
            y: destPt.y + 16,
            color: level.palette[collector.colorId],
          });
        }
      }

      const scale = Math.min(1.16, Math.max(0.68, cell / 14.5));
      const beeScale = scale * (size >= 30 ? 1.04 : size >= 26 ? 1.08 : 1.14);
      const hoverStandOffPx = current.sprite === 'goldfinch' ? 7.2 * scale : 2.6 * beeScale;

      // Anti-clumping stream spacing: keep clean visual separation between bees in the same slot stream.
      const streamGroups = new Map<string, Array<{ collector: Collector; rawProg: number }>>();
      for (const collector of current.game.collectors) {
        const rawProg = collector.progress + renderOffset;
        const key = `${collector.slotId}:${collector.phase}`;
        let group = streamGroups.get(key);
        if (!group) {
          group = [];
          streamGroups.set(key, group);
        }
        group.push({ collector, rawProg });
      }

      const spacedProgById = new Map<number, number>();
      const minStreamGap = size >= 28 ? 0.84 : 0.92;
      for (const group of streamGroups.values()) {
        group.sort((a, b) => b.rawProg - a.rawProg);
        let leaderProg = Infinity;
        for (const item of group) {
          const maxS = Math.max(0, item.collector.path.length - 1);
          const desired = Math.max(0, Math.min(maxS, Math.min(item.rawProg, leaderProg - minStreamGap)));
          spacedProgById.set(item.collector.id, desired);
          leaderProg = desired;
        }
      }

      const poses = current.game.collectors
        .map((collector) => {
          const rawProg = collector.progress + renderOffset;
          const targetSpacedProg = spacedProgById.get(collector.id) ?? rawProg;
          let state = flightStates.get(collector.id);

          if (!state) {
            const initSample = smoothCollectorSample(collector, targetSpacedProg, size, hoverStandOffPx);
            const initAngle =
              Math.hypot(initSample.tx, initSample.ty) > 0.001
                ? Math.atan2(initSample.ty, initSample.tx)
                : -Math.PI / 2;
            state = {
              angle: initAngle,
              bank: 0,
              visualProg: targetSpacedProg,
              phase: collector.phase,
              trail: [],
              lastTrailAt: 0,
            };
            flightStates.set(collector.id, state);
          } else if (state.phase !== collector.phase) {
            state.phase = collector.phase;
            state.visualProg = targetSpacedProg;
          } else if (!paused && realDelta > 0) {
            const progBlend = 1 - Math.exp(-realDelta * 22 * speed);
            state.visualProg += (targetSpacedProg - state.visualProg) * progBlend;
          }

          const prog = paused ? targetSpacedProg : state.visualProg;
          const sample = smoothCollectorSample(collector, prog, size, hoverStandOffPx);

          const targetAngle =
            Math.hypot(sample.tx, sample.ty) > 0.001 ? Math.atan2(sample.ty, sample.tx) : state.angle;

          if (!paused && realDelta > 0) {
            const angleDiff = wrapAngle(targetAngle - state.angle);
            state.angle = lerpAngle(state.angle, targetAngle, 1 - Math.exp(-realDelta * 15 * speed));
            const targetBank = Math.max(-0.42, Math.min(0.42, angleDiff * 1.15));
            state.bank += (targetBank - state.bank) * (1 - Math.exp(-realDelta * 12));
          }

          // Calming lateral sine-wave flight weave + subtle per-slot lane offset (eased to 0 at barn & pickup).
          const distFromTile =
            collector.phase === 'outbound' ? Math.max(0, sample.maxS - sample.s) : sample.s;
          const weaveEnvelope =
            smoothstep(0.05, 0.8, sample.fromBarn) * smoothstep(0.05, 0.72, distFromTile);
          const weavePhase = now * 0.0044 + collector.id * 2.39996;
          const lateralOffset =
            (Math.sin(weavePhase) * 2.05 * beeScale + hashSlotLaneOffset(collector.slotId) * 0.55) *
            weaveEnvelope;

          const nx = -Math.sin(state.angle);
          const ny = Math.cos(state.angle);
          const renderX = sample.x + nx * lateralOffset;
          const renderY = sample.y + ny * lateralOffset;

          // Record silky pollen trail points along the curved flight path.
          if (!paused && sample.fromBarn > 0.25 && now - state.lastTrailAt >= 18) {
            state.trail.unshift({ x: renderX, y: renderY });
            if (state.trail.length > 9) state.trail.length = 9;
            state.lastTrailAt = now;
          }

          // Subtle Clean Water Pass or golden pollen ambient shimmer motes during flight.
          if (
            !paused &&
            realDelta > 0 &&
            particles.length < 260 &&
            sample.fromBarn > 0.55 &&
            Math.random() < Math.min(0.32, realDelta * speed * (current.hasSupporterPass ? 7.5 : 4.2))
          ) {
            const trailColor = current.hasSupporterPass
              ? collector.id % 2 === 0
                ? '#7ee8ff'
                : '#ffe474'
              : level.palette[collector.colorId];
            particles.push({
              x: renderX - Math.cos(state.angle) * 4.2 * beeScale + (Math.random() - 0.5) * 2.2,
              y: renderY - Math.sin(state.angle) * 4.2 * beeScale + (Math.random() - 0.5) * 2.2,
              vx: (Math.random() - 0.5) * 8,
              vy: -4 - Math.random() * 8,
              life: 0,
              maxLife: 0.34 + Math.random() * 0.22,
              size: 1.15 + Math.random() * 1.1,
              color: trailColor,
              kind: current.hasSupporterPass ? 'sparkle' : 'pollen',
            });
          }

          return { collector, sample, renderX, renderY, heading: state.angle, bank: state.bank, trail: state.trail };
        })
        .sort((a, b) => a.renderY - b.renderY);

      // 1. Draw soft fading color-coded pollen trails behind every bee (plus aqua-gold shimmer for Clean Water Pass).
      beeCtx.save();
      beeCtx.lineCap = 'round';
      beeCtx.lineJoin = 'round';
      for (const { collector, sample, trail } of poses) {
        if (trail.length < 2) continue;
        const barnAlpha = Math.max(0, Math.min(1, sample.fromBarn / 0.55));
        const laneHex = level.palette[collector.colorId];
        for (let i = 0; i < trail.length - 1; i += 1) {
          const tFrac = 1 - i / trail.length;
          const p0 = trail[i];
          const p1 = trail[i + 1];
          beeCtx.strokeStyle = hexToRgba(laneHex, 0.34 * tFrac * tFrac * barnAlpha);
          beeCtx.lineWidth = Math.max(0.8, 3.4 * beeScale * tFrac);
          beeCtx.beginPath();
          beeCtx.moveTo(p0.x, p0.y);
          beeCtx.lineTo(p1.x, p1.y);
          beeCtx.stroke();

          if (current.hasSupporterPass && i % 2 === 0) {
            beeCtx.strokeStyle =
              i % 4 === 0
                ? `rgba(130, 236, 255, ${(0.38 * tFrac * barnAlpha).toFixed(3)})`
                : `rgba(255, 226, 112, ${(0.34 * tFrac * barnAlpha).toFixed(3)})`;
            beeCtx.lineWidth = Math.max(0.6, 1.5 * beeScale * tFrac);
            beeCtx.beginPath();
            beeCtx.moveTo(p0.x, p0.y);
            beeCtx.lineTo(p1.x, p1.y);
            beeCtx.stroke();
          }
        }
      }
      beeCtx.restore();

      // 2. Draw all active 60fps Prairie Honeybees (or optional Goldfinch sprite).
      for (const { collector, sample, renderX, renderY, heading, bank } of poses) {
        const laneHex = level.palette[collector.colorId];
        const laneShades = shades(laneHex);
        const carry =
          collector.phase === 'returning' || (collector.phase === 'outbound' && sample.maxS - sample.s < 0.14)
            ? laneShades
            : null;
        beeCtx.globalAlpha = Math.max(0, Math.min(1, sample.fromBarn / 0.55));
        if (current.sprite === 'goldfinch') {
          drawGoldfinch(beeCtx, renderX, renderY, scale, heading, now, collector.id, carry);
        } else {
          drawHoneybee(
            beeCtx,
            renderX,
            renderY,
            beeScale,
            heading,
            bank,
            now,
            collector.id,
            carry,
            laneHex,
            laneShades,
            current.hasSupporterPass,
          );
        }
        beeCtx.globalAlpha = 1;
      }

      if (flightStates.size > 200) {
        for (const id of flightStates.keys()) {
          if (!activeIds.has(id)) flightStates.delete(id);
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

      // 3. Render buoyant golden pollen-sparkle bursts & soft expanding pickup rings.
      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const particle = particles[i];
        particle.life += realDelta;
        if (particle.life >= particle.maxLife) {
          particles.splice(i, 1);
          continue;
        }
        const t = particle.life / particle.maxLife;
        const fade = Math.pow(1 - t, 1.35);

        if (particle.kind === 'ring') {
          const ringR = particle.size + t * (cell * 0.62 + 6);
          beeCtx.globalAlpha = 0.62 * (1 - t);
          beeCtx.strokeStyle = particle.color;
          beeCtx.lineWidth = Math.max(0.7, 1.7 * (1 - t));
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

  return (
    <div className="board-stage">
      <canvas ref={boardCanvasRef} className="board-canvas" aria-hidden="true" />
      <canvas
        ref={beeCanvasRef}
        className="board-bee-canvas"
        role="img"
        aria-label="Puzzle board: Prairie Honeybees glide smoothly from the honey barn to gather matching 3D puzzle blocks"
      />
    </div>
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
      {status === 'SPAWNING' && (
        <svg className="cube-tractor" viewBox="0 0 36 26" aria-hidden="true">
          {/* Top-down mini Prairie Honeybee hovering above an active holding-slot cube */}
          <ellipse cx="15" cy="5.5" rx="7.2" ry="4.1" transform="rotate(-18 15 5.5)" fill="rgba(255,255,255,0.9)" stroke="#9a825e" strokeWidth="1" />
          <ellipse cx="15" cy="20.5" rx="7.2" ry="4.1" transform="rotate(18 15 20.5)" fill="rgba(255,255,255,0.9)" stroke="#9a825e" strokeWidth="1" />
          <path d="M27.5 10.5 Q31 8.5 33 7.2 M27.5 15.5 Q31 17.5 33 18.8" fill="none" stroke="#26140a" strokeWidth="1.4" strokeLinecap="round" />
          <ellipse cx="12.5" cy="13" rx="7.8" ry="5.6" fill="#ffd43b" stroke="#26140a" strokeWidth="1.4" />
          <path d="M8.5 8.1 V17.9 M12.5 7.6 V18.4 M16.5 8.2 V17.8" stroke="#331b0e" strokeWidth="2.1" />
          <circle cx="21.2" cy="13" r="4.1" fill="#593216" stroke="#26140a" strokeWidth="1.3" />
          <circle cx="21.2" cy="13" r="2.1" fill="var(--c)" stroke="#26140a" strokeWidth="0.8" />
          <ellipse cx="26.2" cy="13" rx="2.7" ry="3.2" fill="#2a160c" />
        </svg>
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

/** Draws split-color baling-twine bridges between hitched pairs in either the supply tray or holding slots. */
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
      for (const [key, pair] of groups) {
        if (pair.length !== 2 || rootRect.width === 0) continue;
        const [a, b] = pair;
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
