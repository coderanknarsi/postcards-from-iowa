import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type Dispatch, type RefObject } from 'react';
import {
  activeLevel,
  COLLECTOR_SPEED,
  collectorPosition,
  isComplete,
  levelHomePoints,
  SIM_STEP_SECONDS,
  type Collector,
  type GameAction,
  type GameState,
  type SlotStatus,
  type Tile,
} from './game';

export type Sprite = 'goldfinch' | 'tractor';

/* ---------- color helpers ---------- */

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
  dark: string;
  ink: string;
}

const shadeCache = new Map<string, Shades>();
export function shades(hex: string): Shades {
  let entry = shadeCache.get(hex);
  if (!entry) {
    entry = {
      base: hex,
      light: mixHex(hex, 255, 0.36),
      dark: mixHex(hex, 0, 0.34),
      ink: mixHex(hex, 0, 0.58),
    };
    shadeCache.set(hex, entry);
  }
  return entry;
}

export function cubeVars(hex: string): CSSProperties {
  const s = shades(hex);
  return { '--c': s.base, '--c-light': s.light, '--c-dark': s.dark, '--c-ink': s.ink } as CSSProperties;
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

function makeLayer(): HTMLCanvasElement {
  const layer = document.createElement('canvas');
  layer.width = CANVAS_W * SCALE;
  layer.height = CANVAS_H * SCALE;
  return layer;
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

function drawBackdrop(layer: HTMLCanvasElement, size: number) {
  const ctx = layer.getContext('2d')!;
  const cell = GRID_PX / size;
  ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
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
 * Draws a crisp, untextured 3D glossy/matte puzzle block in `color`:
 * smooth saturated top face, subtle upper bevel highlight, and distinct darker extruded 3D lip.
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
  const radius = Math.max(1.5, minDim * 0.2);
  const depth = Math.max(1.25, h * 0.17);
  const topH = Math.max(1.5, h - depth);

  ctx.save();
  // 1. Extruded 3D dark base lip.
  ctx.fillStyle = color.dark;
  rr(ctx, x, y, w, h, radius);
  ctx.fill();

  // 2. Smooth saturated top face.
  ctx.fillStyle = color.base;
  rr(ctx, x, y, w, topH, radius);
  ctx.fill();

  // 3. Crisp top specular bevel along the upper edge.
  ctx.save();
  rr(ctx, x, y, w, topH, radius);
  ctx.clip();
  const gloss = ctx.createLinearGradient(0, y, 0, y + topH);
  gloss.addColorStop(0, 'rgba(255, 255, 255, 0.32)');
  gloss.addColorStop(0.28, 'rgba(255, 255, 255, 0.08)');
  gloss.addColorStop(1, 'rgba(0, 0, 0, 0.04)');
  ctx.fillStyle = gloss;
  ctx.fillRect(x, y, w, topH);
  ctx.restore();

  // 4. Hairline seam so neighboring blocks of the same color stay crisp and distinct.
  ctx.strokeStyle = 'rgba(18, 22, 38, 0.16)';
  ctx.lineWidth = Math.max(0.45, minDim * 0.032);
  rr(ctx, x + 0.15, y + 0.15, w - 0.3, h - 0.3, radius);
  ctx.stroke();
  ctx.restore();
}

function drawTileLayer(
  layer: HTMLCanvasElement,
  board: Tile[][],
  palette: Record<number, string>,
  showAccessible: boolean,
) {
  const ctx = layer.getContext('2d')!;
  const size = board.length;
  const cell = GRID_PX / size;
  const gap = Math.max(0.45, cell * 0.048);
  const face = cell - gap * 2;
  ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

  ctx.fillStyle = 'rgba(24, 28, 48, .26)';
  board.forEach((row, r) =>
    row.forEach((tile, c) => {
      if (tile.state === 'EMPTY') return;
      rr(ctx, GRID_LEFT + c * cell + gap + 0.25, GRID_TOP + r * cell + gap + 1.35, face, face, Math.max(1.5, face * 0.2));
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
        ctx.font = `800 ${Math.max(8, face * 0.62)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.strokeStyle = 'rgba(66, 36, 14, 0.92)';
        ctx.lineWidth = Math.max(1.2, face * 0.12);
        ctx.strokeText('?', x + face / 2, y + face * 0.46);
        ctx.fillStyle = '#ffffff';
        ctx.fillText('?', x + face / 2, y + face * 0.46);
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

/**
 * Evaluates a C1-smooth corner-rounded screen position along `collector.path`.
 * Pulls the target endpoint back by `grappleStandOffPx` so the tractor's front bale-grapple
 * lands directly over the target hay bale and transitions into `returning` with zero position jump.
 */
function smoothCollectorSample(
  collector: Collector,
  progressAt: number,
  size: number,
  grappleStandOffPx: number,
): { x: number; y: number; fromBarn: number; s: number; maxS: number } {
  const path = collector.path;
  const maxS = path.length - 1;
  if (maxS <= 0) {
    const only = boardPointToCanvas(path[0]?.x ?? 0, path[0]?.y ?? 0, size);
    return { x: only.x, y: only.y, fromBarn: 1, s: 0, maxS: 0 };
  }

  const wp = (k: number): { x: number; y: number } => {
    const pt = boardPointToCanvas(path[k].x, path[k].y, size);
    if (grappleStandOffPx > 0) {
      if (collector.phase === 'outbound' && k === maxS) {
        const prev = boardPointToCanvas(path[maxS - 1].x, path[maxS - 1].y, size);
        const dx = prev.x - pt.x;
        const dy = prev.y - pt.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.01) {
          const pull = Math.min(dist * 0.65, grappleStandOffPx);
          return { x: pt.x + (dx / dist) * pull, y: pt.y + (dy / dist) * pull };
        }
      } else if (collector.phase === 'returning' && k === 0) {
        const next = boardPointToCanvas(path[1].x, path[1].y, size);
        const dx = next.x - pt.x;
        const dy = next.y - pt.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.01) {
          const pull = Math.min(dist * 0.65, grappleStandOffPx);
          return { x: pt.x + (dx / dist) * pull, y: pt.y + (dy / dist) * pull };
        }
      }
    }
    return pt;
  };

  const s = Math.max(0, Math.min(maxS, progressAt));
  const cornerR = 0.42;
  const nearK = Math.round(s);
  let bx = 0;
  let by = 0;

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
    } else {
      const seg = Math.min(Math.floor(s), maxS - 1);
      const frac = s - seg;
      const p0 = wp(seg);
      const p1 = wp(seg + 1);
      bx = p0.x + (p1.x - p0.x) * frac;
      by = p0.y + (p1.y - p0.y) * frac;
    }
  } else {
    const seg = Math.min(Math.floor(s), maxS - 1);
    const frac = s - seg;
    const p0 = wp(seg);
    const p1 = wp(seg + 1);
    bx = p0.x + (p1.x - p0.x) * frac;
    by = p0.y + (p1.y - p0.y) * frac;
  }

  const fromBarn = collector.phase === 'outbound' ? s : maxS - s;
  const uBarn = Math.max(0, Math.min(1, fromBarn / 0.55));
  const doorDip = (1 - uBarn) * (1 - uBarn) * 14;
  return { x: bx, y: by + doorDip, fromBarn, s, maxS };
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
 * Overhead / top-down farm tractor with a front-end hydraulic hay-bale grapple attachment.
 * Rotates smoothly through all 360° like Colony Flow's ants, steering its front tires into
 * corners, spreading its grapple jaws to grab puzzle hay bales, and hauling them into the barn.
 */
function drawTractor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  heading: number,
  steer: number,
  wheelPhase: number,
  grappleOpen: number,
  time: number,
  id: number,
  carry: Shades | null,
  body: Shades,
  speed = 1,
) {
  const rumble = Math.sin(time * 0.055 * speed + id * 2.3) * 0.13;

  // 1. World-space ground shadow (light from top-left regardless of travel heading).
  ctx.save();
  ctx.translate(x + 1.35 * scale, y + 2.3 * scale);
  ctx.rotate(heading);
  ctx.scale(scale, scale);
  ctx.fillStyle = 'rgba(58, 28, 8, 0.25)';
  rr(ctx, -7.6, -6.4, 14.4, 12.8, 3.6);
  ctx.fill();
  rr(ctx, 5.4, -4.4, carry ? 7.8 : 5.8, 8.8, 2.4);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(heading);
  ctx.scale(scale, scale);
  ctx.translate(0, rumble);

  // 2. Twin front-end loader boom arms & hydraulic rams extending ahead of the hood.
  for (const side of [-1, 1] as const) {
    // Silver hydraulic piston cylinder.
    ctx.strokeStyle = '#cfd7e3';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(2.2, side * 2.35);
    ctx.lineTo(6.9, side * 2.85);
    ctx.stroke();

    // Heavy steel loader boom arm.
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#1b1e24';
    ctx.lineWidth = 2.05;
    ctx.beginPath();
    ctx.moveTo(0.6, side * 3.0);
    ctx.lineTo(7.25, side * 3.15);
    ctx.stroke();

    ctx.strokeStyle = '#4e5563';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(0.6, side * 3.0);
    ctx.lineTo(7.25, side * 3.15);
    ctx.stroke();

    ctx.strokeStyle = '#9aa3b2';
    ctx.lineWidth = 0.42;
    ctx.beginPath();
    ctx.moveTo(1.1, side * 2.85);
    ctx.lineTo(6.9, side * 3.0);
    ctx.stroke();

    // Tractor-painted loader mounting bracket on chassis flank.
    ctx.fillStyle = body.dark;
    ctx.strokeStyle = body.ink;
    ctx.lineWidth = 0.55;
    rr(ctx, 0.1, side > 0 ? 2.35 : -3.65, 2.1, 1.3, 0.45);
    ctx.fill();
    ctx.stroke();
  }

  // Heavy steel grapple crossbar / hay-bale cradle backstop.
  ctx.fillStyle = '#323741';
  ctx.strokeStyle = '#181b20';
  ctx.lineWidth = 0.7;
  rr(ctx, 6.75, -4.3, 1.35, 8.6, 0.6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#7c8596';
  ctx.fillRect(7.05, -3.7, 0.45, 7.4);

  // 3. Carried 3D puzzle block nestled cleanly on the front loader forks.
  if (carry) {
    drawBlockTileAt(ctx, 7.55, -3.45, 5.8, 6.9, carry);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 0.48;
    rr(ctx, 7.65, -3.35, 5.6, 6.7, 1.25);
    ctx.stroke();
  }

  // 4. Clean front-loader clamp arms.
  const jawAngle = carry
    ? 0.03 + Math.sin(time * 0.022 + id) * 0.01
    : 0.1 + grappleOpen * 0.42;
  for (const side of [-1, 1] as const) {
    ctx.save();
    ctx.translate(7.5, side * 3.9);
    ctx.scale(1, side);
    ctx.rotate(jawAngle);

    ctx.beginPath();
    ctx.moveTo(-0.2, -0.55);
    ctx.lineTo(4.8, -0.45);
    ctx.quadraticCurveTo(5.6, -0.45, 5.6, -1.2);
    ctx.lineTo(0.1, -1.25);
    ctx.closePath();
    ctx.fillStyle = '#474e5c';
    ctx.fill();
    ctx.strokeStyle = '#181b21';
    ctx.lineWidth = 0.65;
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.strokeStyle = '#b4bfd1';
    ctx.lineWidth = 0.45;
    ctx.beginPath();
    ctx.moveTo(0.35, -0.7);
    ctx.lineTo(4.7, -0.62);
    ctx.stroke();

    ctx.fillStyle = '#f5be36';
    ctx.strokeStyle = '#23262d';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.arc(0, -0.35, 0.78, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // 5. Rear drawbar hitch & front/rear steel axles.
  ctx.fillStyle = '#3d434f';
  ctx.strokeStyle = '#1a1d22';
  ctx.lineWidth = 0.6;
  rr(ctx, -8.15, -1.05, 1.5, 2.1, 0.5);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#262a32';
  ctx.fillRect(-4.9, -5.8, 1.8, 11.6);
  ctx.fillRect(3.55, -4.65, 1.1, 9.3);

  // 6. Four agricultural tires from above (steerable front wheels + wide chevron-lugged rear wheels).
  for (const side of [-1, 1] as const) {
    // Steerable front wheel.
    ctx.save();
    ctx.translate(4.1, side * 4.65);
    ctx.rotate(steer);
    ctx.fillStyle = '#1f2228';
    ctx.strokeStyle = '#101216';
    ctx.lineWidth = 0.65;
    rr(ctx, -2.15, -1.05, 4.3, 2.1, 0.72);
    ctx.fill();
    ctx.stroke();

    ctx.save();
    rr(ctx, -1.95, -0.9, 3.9, 1.8, 0.55);
    ctx.clip();
    ctx.strokeStyle = '#474e5c';
    ctx.lineWidth = 0.7;
    const frontShift = ((wheelPhase * 1.2) % 1.4 + 1.4) % 1.4;
    for (let tx = -2.4 + frontShift; tx <= 2.4; tx += 1.4) {
      ctx.beginPath();
      ctx.moveTo(tx, -1.0);
      ctx.lineTo(tx - 0.25 * side, 1.0);
      ctx.stroke();
    }
    ctx.restore();

    // Yellow outer wheel rim peek.
    ctx.fillStyle = '#f2c438';
    ctx.fillRect(-0.95, side > 0 ? 0.68 : -0.95, 1.9, 0.28);
    ctx.restore();

    // Wide rear tractor tire with angled chevron lugs.
    ctx.save();
    ctx.translate(-4.05, side * 5.6);
    ctx.fillStyle = '#1e2127';
    ctx.strokeStyle = '#0f1115';
    ctx.lineWidth = 0.75;
    rr(ctx, -3.45, -1.52, 6.9, 3.04, 1.05);
    ctx.fill();
    ctx.stroke();

    ctx.save();
    rr(ctx, -3.2, -1.35, 6.4, 2.7, 0.85);
    ctx.clip();
    ctx.strokeStyle = '#49505e';
    ctx.lineWidth = 0.88;
    const rearShift = ((wheelPhase * 1.45) % 1.75 + 1.75) % 1.75;
    for (let tx = -4.0 + rearShift; tx <= 4.2; tx += 1.75) {
      ctx.beginPath();
      ctx.moveTo(tx + 0.35, 0);
      ctx.lineTo(tx - 0.3, -1.4);
      ctx.moveTo(tx + 0.35, 0);
      ctx.lineTo(tx - 0.3, 1.4);
      ctx.stroke();
    }
    ctx.restore();

    // Classic yellow rear wheel dish edge on outer face.
    ctx.fillStyle = '#f2c438';
    rr(ctx, -1.65, side > 0 ? 1.06 : -1.42, 3.3, 0.36, 0.18);
    ctx.fill();
    ctx.restore();
  }

  // 7. Painted rear fenders flanking the cab.
  for (const side of [-1, 1] as const) {
    ctx.fillStyle = body.dark;
    ctx.strokeStyle = body.ink;
    ctx.lineWidth = 0.72;
    rr(ctx, -6.95, side > 0 ? 2.7 : -4.85, 5.8, 2.15, 0.85);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = body.base;
    rr(ctx, -6.45, side > 0 ? 2.9 : -4.45, 4.8, 1.35, 0.55);
    ctx.fill();
  }

  // 8. Tapered tractor engine hood, racing stripe, grille vents, headlights & exhaust stack.
  ctx.beginPath();
  ctx.moveTo(-1.35, -3.05);
  ctx.lineTo(5.15, -2.35);
  ctx.quadraticCurveTo(6.45, -2.2, 6.45, -1.15);
  ctx.lineTo(6.45, 1.15);
  ctx.quadraticCurveTo(6.45, 2.2, 5.15, 2.35);
  ctx.lineTo(-1.35, 3.05);
  ctx.closePath();
  ctx.fillStyle = body.dark;
  ctx.fill();
  ctx.strokeStyle = body.ink;
  ctx.lineWidth = 0.82;
  ctx.stroke();

  // Raised center hood crown.
  ctx.beginPath();
  ctx.moveTo(-1.15, -2.35);
  ctx.lineTo(5.35, -1.75);
  ctx.quadraticCurveTo(6.1, -1.65, 6.1, 0);
  ctx.quadraticCurveTo(6.1, 1.65, 5.35, 1.75);
  ctx.lineTo(-1.15, 2.35);
  ctx.closePath();
  ctx.fillStyle = body.base;
  ctx.fill();

  ctx.fillStyle = body.light;
  ctx.globalAlpha = 0.45;
  rr(ctx, -0.85, -1.2, 6.1, 2.4, 0.9);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Cream-gold farm hood stripe.
  ctx.fillStyle = 'rgba(255, 246, 206, 0.9)';
  rr(ctx, -0.75, -0.44, 5.45, 0.88, 0.42);
  ctx.fill();

  // Front grille louver vents.
  ctx.strokeStyle = body.ink;
  ctx.lineWidth = 0.58;
  for (const gx of [4.85, 5.45]) {
    ctx.beginPath();
    ctx.moveTo(gx, -1.35);
    ctx.lineTo(gx, 1.35);
    ctx.stroke();
  }

  // Twin warm front headlights.
  for (const side of [-1, 1] as const) {
    ctx.fillStyle = 'rgba(255, 244, 180, 0.24)';
    ctx.beginPath();
    ctx.ellipse(7.0, side * 1.55, 1.3, 0.75, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fff6b8';
    ctx.strokeStyle = '#4a3610';
    ctx.lineWidth = 0.45;
    ctx.beginPath();
    ctx.ellipse(6.15, side * 1.52, 0.55, 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Vertical exhaust stack cap seen from above.
  ctx.fillStyle = '#5c6472';
  ctx.strokeStyle = '#171a20';
  ctx.lineWidth = 0.55;
  ctx.beginPath();
  ctx.arc(2.55, -1.78, 1.02, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#1b1e24';
  ctx.beginPath();
  ctx.arc(2.55, -1.78, 0.52, 0, Math.PI * 2);
  ctx.fill();

  // 9. Overhead operator cab: wraparound tinted glass + painted ribbed roof canopy.
  ctx.fillStyle = '#a4e1ff';
  ctx.strokeStyle = '#25313f';
  ctx.lineWidth = 0.78;
  rr(ctx, -6.75, -3.65, 6.2, 7.3, 1.5);
  ctx.fill();
  ctx.stroke();

  // Front windshield reflection glint.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  ctx.moveTo(-1.05, -2.55);
  ctx.lineTo(-1.05, -0.55);
  ctx.stroke();

  // Painted cab roof canopy.
  ctx.fillStyle = body.base;
  ctx.strokeStyle = body.ink;
  ctx.lineWidth = 0.8;
  rr(ctx, -6.3, -3.08, 4.95, 6.16, 1.25);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = body.light;
  ctx.globalAlpha = 0.5;
  rr(ctx, -5.75, -2.45, 3.85, 4.9, 0.9);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Stamped longitudinal cab roof ribs.
  ctx.strokeStyle = body.dark;
  ctx.lineWidth = 0.65;
  ctx.lineCap = 'round';
  for (const ry of [-1.15, 1.15]) {
    ctx.beginPath();
    ctx.moveTo(-5.35, ry);
    ctx.lineTo(-2.25, ry);
    ctx.stroke();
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
  kind?: 'spark' | 'dust';
}

export function GameBoard({
  game,
  showAccessible,
  sprite,
  speed,
  paused,
  dispatch,
}: {
  game: GameState;
  showAccessible: boolean;
  sprite: Sprite;
  speed: number;
  paused: boolean;
  dispatch: Dispatch<GameAction>;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const latest = useRef({ game, showAccessible, sprite });
  latest.current = { game, showAccessible, sprite };

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.width = CANVAS_W * SCALE;
    canvas.height = CANVAS_H * SCALE;
    const backdrop = makeLayer();
    const tiles = makeLayer();
    let backdropSize = -1;
    let drawnBoard: Tile[][] | null = null;
    let drawnLevel = -1;
    let drawnOverlay = false;
    let celebrated = false;
    const prevReturning = new Map<number, { x: number; y: number; color: string }>();
    const particles: Particle[] = [];
    const headings = new Map<number, { angle: number; spinBias: 1 | -1 }>();
    let previous = performance.now();
    let accum = 0;
    let frame = 0;

    const burst = (x: number, y: number, color: string, count: number, power: number) => {
      for (let i = 0; i < count; i += 1) {
        const angle = Math.random() * Math.PI * 2;
        const speedPx = power * (0.4 + Math.random() * 0.8);
        particles.push({
          x,
          y,
          vx: Math.cos(angle) * speedPx,
          vy: Math.sin(angle) * speedPx - power * 0.6,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.45,
          size: 1.4 + Math.random() * 2.2,
          color,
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
      const renderOffset = paused ? 0 : accum * COLLECTOR_SPEED;

      const current = latest.current;
      const level = activeLevel(current.game);
      const board = current.game.board;
      const size = board.length;
      const cell = GRID_PX / size;

      if (backdropSize !== size) {
        drawBackdrop(backdrop, size);
        backdropSize = size;
      }
      if (board !== drawnBoard || drawnLevel !== level.id || drawnOverlay !== current.showAccessible) {
        if (drawnBoard && drawnLevel === level.id && drawnBoard.length === size) {
          board.forEach((row, r) =>
            row.forEach((tile, c) => {
              if (tile.state === 'EMPTY' && drawnBoard![r][c].state !== 'EMPTY') {
                burst(
                  GRID_LEFT + (c + 0.5) * cell,
                  GRID_TOP + (r + 0.5) * cell,
                  level.palette[tile.colorId],
                  6,
                  54,
                );
              }
            }),
          );
        }
        if (drawnLevel !== level.id) celebrated = false;
        drawTileLayer(tiles, board, level.palette, current.showAccessible);
        drawnBoard = board;
        drawnLevel = level.id;
        drawnOverlay = current.showAccessible;
      }

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(backdrop, 0, 0);
      ctx.drawImage(tiles, 0, 0);
      ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);

      const pulse = 0.55 + Math.sin(now / 120) * 0.35;
      ctx.strokeStyle = `rgba(255, 255, 255, ${pulse})`;
      ctx.lineWidth = 1.6;
      board.forEach((row, r) =>
        row.forEach((tile, c) => {
          if (tile.state !== 'RESERVED') return;
          rr(ctx, GRID_LEFT + c * cell + 1.2, GRID_TOP + r * cell + 1.2, cell - 2.4, cell - 2.4, 3);
          ctx.stroke();
        }),
      );

      const homes = levelHomePoints(level);
      const barnScale = homes.length > 1 ? 0.82 : 1;
      for (const home of homes) {
        const pt = boardPointToCanvas(home.x, home.y, size);
        ctx.fillStyle = '#626989';
        rr(ctx, pt.x - 13 * barnScale, ROAD_BOTTOM_Y, 26 * barnScale, 26, 5);
        ctx.fill();
        drawBarn(ctx, pt.x, ROAD_BOTTOM_Y + 4, barnScale);
      }

      const activeIds = new Set(current.game.collectors.map((c) => c.id));
      for (const [id, info] of prevReturning) {
        if (!activeIds.has(id)) {
          burst(info.x, info.y, info.color, 5, 44);
          prevReturning.delete(id);
        }
      }
      for (const collector of current.game.collectors) {
        if (collector.phase === 'returning') {
          const dest = collector.path[collector.path.length - 1];
          const destPt = boardPointToCanvas(dest.x, dest.y, size);
          prevReturning.set(collector.id, {
            x: destPt.x,
            y: destPt.y + 20,
            color: level.palette[collector.colorId],
          });
        }
      }

      const scale = Math.min(1.2, Math.max(0.82, (cell / 15) * 1.0));
      const tractorScale = scale * 1.04;
      const grappleStandOffPx = current.sprite === 'tractor' ? 9.8 * tractorScale : 7.5 * scale;
      const dustColors = ['#ffffff', '#e8ecfa', '#cfd6ee', '#b7c0de'];
      const ordered = current.game.collectors
        .map((collector) => {
          const prog = collector.progress + renderOffset;
          return {
            collector,
            position: collectorPosition(collector, renderOffset),
            sample: smoothCollectorSample(collector, prog, size, grappleStandOffPx),
            prog,
          };
        })
        .sort((a, b) => a.sample.y - b.sample.y);

      const poses = ordered.map((entry) => {
        const { collector, sample, prog } = entry;
        const eps = 0.045;
        const ptBack = smoothCollectorSample(collector, Math.max(0, prog - eps), size, grappleStandOffPx);
        const ptFwd = smoothCollectorSample(collector, Math.min(sample.maxS, prog + eps), size, grappleStandOffPx);
        const vx = ptFwd.x - ptBack.x;
        const vy = ptFwd.y - ptBack.y;
        const prevState = headings.get(collector.id);
        const targetAngle = Math.hypot(vx, vy) > 0.001 ? Math.atan2(vy, vx) : prevState?.angle ?? -Math.PI / 2;

        let state = prevState;
        if (!state) {
          state = { angle: targetAngle, spinBias: collector.id % 2 === 0 ? 1 : -1 };
          headings.set(collector.id, state);
        } else if (!paused && realDelta > 0) {
          let diff = wrapAngle(targetAngle - state.angle);
          if (Math.abs(diff) > 2.65) {
            diff = state.spinBias * Math.abs(diff);
          }
          const blend = 1 - Math.exp(-realDelta * 18 * speed);
          const maxTurn = realDelta * 22 * speed;
          const stepAngle =
            Math.abs(diff) > 1.15
              ? Math.sign(diff) * Math.min(Math.abs(diff), Math.max(Math.abs(diff) * blend, maxTurn * 0.78))
              : diff * blend;
          state.angle = wrapAngle(state.angle + stepAngle);
        }

        const ptLook = smoothCollectorSample(collector, Math.min(sample.maxS, prog + 0.34), size, grappleStandOffPx);
        const lx = ptLook.x - sample.x;
        const ly = ptLook.y - sample.y;
        const lookAngle = Math.hypot(lx, ly) > 0.08 ? Math.atan2(ly, lx) : targetAngle;
        const steerRaw = wrapAngle(lookAngle - state.angle) * 0.85;
        const steer = Math.max(-0.48, Math.min(0.48, steerRaw));

        let grappleOpen = 0.05;
        if (collector.phase === 'outbound') {
          const distToTarget = Math.max(0, sample.maxS - sample.s);
          if (distToTarget >= 1.35) {
            grappleOpen = 0.24;
          } else if (distToTarget >= 0.18) {
            const tOpen = 1 - (distToTarget - 0.18) / (1.35 - 0.18);
            grappleOpen = 0.24 + 0.76 * Math.sin(tOpen * Math.PI * 0.5);
          } else {
            const tSnap = 1 - distToTarget / 0.18;
            grappleOpen = 1.0 - 0.92 * tSnap;
          }
        }

        const wheelPhase =
          collector.phase === 'outbound' ? prog * 2.5 : (sample.maxS + prog) * 2.5;

        return { ...entry, heading: state.angle, steer, grappleOpen, wheelPhase };
      });

      if (!paused && realDelta > 0) {
        for (const { collector, position, sample, heading } of poses) {
          const onRoad =
            position.x < -0.28 ||
            position.x > size - 0.72 ||
            position.y < -0.28 ||
            position.y > size - 0.72;
          if (!onRoad || particles.length > 320 || sample.fromBarn < 0.45) continue;
          const ux = Math.cos(heading);
          const uy = Math.sin(heading);
          const nx = -uy;
          const ny = ux;
          const puffs = Math.random() < Math.min(0.95, realDelta * speed * 22) ? (speed === 2 ? 2 : 1) : 0;
          for (let p = 0; p < puffs; p += 1) {
            const isPebble = Math.random() < 0.18;
            const tireSide = (collector.id + p) % 2 === 0 ? -1 : 1;
            const rearBack = 6.6 * tractorScale;
            const rearSpread = 4.6 * tractorScale * tireSide;
            particles.push({
              x: sample.x - ux * rearBack + nx * rearSpread + (Math.random() - 0.5) * 2.4,
              y: sample.y - uy * rearBack + ny * rearSpread + (Math.random() - 0.5) * 2.4,
              vx: -ux * (16 + Math.random() * 20) + (Math.random() - 0.5) * 14,
              vy: -uy * (14 + Math.random() * 18) - (2 + Math.random() * 7),
              life: 0,
              maxLife: isPebble ? 0.3 + Math.random() * 0.2 : 0.62 + Math.random() * 0.42,
              size: isPebble ? 1.5 + Math.random() * 0.9 : 3.0 + Math.random() * 2.4,
              color: isPebble ? '#8f7755' : dustColors[(collector.id + p) % dustColors.length],
              kind: isPebble ? 'spark' : 'dust',
            });
          }
        }
      }

      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const particle = particles[i];
        if (particle.kind !== 'dust') continue;
        particle.life += realDelta;
        if (particle.life >= particle.maxLife) {
          particles.splice(i, 1);
          continue;
        }
        const t = particle.life / particle.maxLife;
        const drag = Math.pow(0.22, realDelta);
        particle.vx *= drag;
        particle.vy = particle.vy * drag - 6 * realDelta;
        particle.x += particle.vx * realDelta;
        particle.y += particle.vy * realDelta;
        const radius = particle.size * (0.85 + 1.75 * t);
        ctx.globalAlpha = 0.68 * Math.pow(1 - t, 1.25);
        ctx.fillStyle = particle.color;
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      for (const { collector, sample, heading, steer, grappleOpen, wheelPhase } of poses) {
        const carry = collector.phase === 'returning' ? shades(level.palette[collector.colorId]) : null;
        ctx.globalAlpha = Math.max(0, Math.min(1, sample.fromBarn / 0.55));
        if (current.sprite === 'goldfinch') {
          drawGoldfinch(ctx, sample.x, sample.y, scale, heading, now, collector.id, carry);
        } else {
          drawTractor(
            ctx,
            sample.x,
            sample.y,
            tractorScale,
            heading,
            steer,
            wheelPhase,
            grappleOpen,
            now,
            collector.id,
            carry,
            shades(level.palette[collector.colorId]),
            speed,
          );
        }
        ctx.globalAlpha = 1;
      }
      if (headings.size > 400) {
        for (const id of headings.keys()) if (!activeIds.has(id)) headings.delete(id);
      }

      if (!celebrated && isComplete(current.game)) {
        celebrated = true;
        const colors = Object.values(level.palette);
        for (let i = 0; i < 26; i += 1) {
          burst(
            GRID_LEFT + Math.random() * GRID_PX,
            GRID_TOP + Math.random() * GRID_PX,
            colors[i % colors.length],
            8,
            120,
          );
        }
      }

      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const particle = particles[i];
        if (particle.kind === 'dust') continue;
        particle.life += realDelta;
        if (particle.life >= particle.maxLife) {
          particles.splice(i, 1);
          continue;
        }
        particle.vy += 260 * realDelta;
        particle.x += particle.vx * realDelta;
        particle.y += particle.vy * realDelta;
        ctx.globalAlpha = 1 - particle.life / particle.maxLife;
        ctx.fillStyle = particle.color;
        rr(ctx, particle.x, particle.y, particle.size, particle.size, particle.size * 0.3);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [dispatch, speed, paused]);

  return (
    <canvas
      ref={canvasRef}
      className="board-canvas"
      aria-label="Puzzle board: top-down collectors roll out from the barn to clear matching 3D puzzle blocks"
    />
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
        <svg className="cube-tractor" viewBox="0 0 32 22" aria-hidden="true">
          {/* Top-down mini tractor with front hay-bale grapple */}
          <path d="M21 5 L27 5 Q30 5 30 8.5 M21 17 L27 17 Q30 17 30 13.5" fill="none" stroke="#474e5c" strokeWidth="2.1" strokeLinecap="round" />
          <rect x="20" y="4" width="2.2" height="14" rx="1" fill="#2f343e" />
          <rect x="3" y="2" width="9" height="4" rx="1.6" fill="#1e2127" />
          <rect x="3" y="16" width="9" height="4" rx="1.6" fill="#1e2127" />
          <rect x="14" y="3.2" width="5.5" height="2.8" rx="1.2" fill="#1e2127" />
          <rect x="14" y="16" width="5.5" height="2.8" rx="1.2" fill="#1e2127" />
          <rect x="4" y="5" width="16.5" height="12" rx="3" fill="var(--c)" stroke="#2b1b10" strokeWidth="1.2" />
          <rect x="12" y="10.2" width="7.5" height="1.6" rx="0.8" fill="#fff6ce" opacity="0.9" />
          <rect x="4.8" y="6.2" width="7" height="9.6" rx="1.8" fill="#a4e1ff" stroke="#25313f" strokeWidth="0.9" />
          <rect x="5.6" y="7.1" width="5.2" height="7.8" rx="1.4" fill="var(--c-light)" stroke="#2b1b10" strokeWidth="0.8" />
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
