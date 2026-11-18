import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type Dispatch, type RefObject } from 'react';
import {
  activeLevel,
  COLLECTOR_SPEED,
  collectorPosition,
  isComplete,
  levelHomePoints,
  SIM_STEP_SECONDS,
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
      light: mixHex(hex, 255, 0.42),
      dark: mixHex(hex, 0, 0.3),
      ink: mixHex(hex, 0, 0.52),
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

function seeded(seed: number) {
  let t = seed;
  return () => {
    t = (t + 0x6d2b79f5) | 0;
    let v = Math.imul(t ^ (t >>> 15), 1 | t);
    v = (v + Math.imul(v ^ (v >>> 7), 61 | v)) ^ v;
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
  };
}

function makeLayer(): HTMLCanvasElement {
  const layer = document.createElement('canvas');
  layer.width = CANVAS_W * SCALE;
  layer.height = CANVAS_H * SCALE;
  return layer;
}

function drawBackdrop(layer: HTMLCanvasElement, size: number) {
  const ctx = layer.getContext('2d')!;
  const cell = GRID_PX / size;
  ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

  // Card plate with a chunky 3D edge.
  ctx.save();
  ctx.shadowColor = 'rgba(122, 52, 10, .35)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = '#d98d4a';
  rr(ctx, CARD.x, CARD.y + CARD.depth, CARD.w, CARD.h, CARD.r);
  ctx.fill();
  ctx.restore();
  const edge = ctx.createLinearGradient(0, CARD.y + CARD.h - 20, 0, CARD.y + CARD.h + CARD.depth);
  edge.addColorStop(0, '#e9a560');
  edge.addColorStop(1, '#c97a3a');
  ctx.fillStyle = edge;
  rr(ctx, CARD.x, CARD.y + CARD.depth, CARD.w, CARD.h, CARD.r);
  ctx.fill();
  const face = ctx.createLinearGradient(0, CARD.y, 0, CARD.y + CARD.h);
  face.addColorStop(0, '#fffaf0');
  face.addColorStop(1, '#fbe6c3');
  ctx.fillStyle = face;
  rr(ctx, CARD.x, CARD.y, CARD.w, CARD.h, CARD.r);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.95)';
  ctx.lineWidth = 2;
  rr(ctx, CARD.x + 3, CARD.y + 3, CARD.w - 6, CARD.h - 6, CARD.r - 3);
  ctx.stroke();

  // Soft pasture-grass shoulder framing the 4-sided Iowa country gravel road around the puzzle.
  const roadW = ROAD_RIGHT_X - ROAD_LEFT_X;
  const roadH = ROAD_BOTTOM_Y - ROAD_TOP_Y;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  ctx.strokeStyle = '#9bcf68';
  ctx.lineWidth = ROAD_WIDTH + 7;
  rr(ctx, ROAD_LEFT_X, ROAD_TOP_Y, roadW, roadH, 12);
  ctx.stroke();

  ctx.strokeStyle = '#b09872';
  ctx.lineWidth = ROAD_WIDTH + 2.2;
  rr(ctx, ROAD_LEFT_X, ROAD_TOP_Y, roadW, roadH, 11);
  ctx.stroke();

  ctx.strokeStyle = '#cbb99c';
  ctx.lineWidth = ROAD_WIDTH;
  rr(ctx, ROAD_LEFT_X, ROAD_TOP_Y, roadW, roadH, 11);
  ctx.stroke();

  ctx.strokeStyle = '#d9cab0';
  ctx.lineWidth = ROAD_WIDTH * 0.52;
  rr(ctx, ROAD_LEFT_X, ROAD_TOP_Y, roadW, roadH, 10);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(150, 126, 92, 0.42)';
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

  // Recessed barnwood well that shows through as tiles are collected.
  ctx.fillStyle = '#c98d52';
  rr(ctx, GRID_LEFT - 3, GRID_TOP - 3, GRID_PX + 6, GRID_PX + 6, 7);
  ctx.fill();
  ctx.save();
  rr(ctx, GRID_LEFT, GRID_TOP, GRID_PX, GRID_PX, 4);
  ctx.clip();
  const random = seeded(size * 97);
  const plankColors = ['#ecd2a4', '#e6c995', '#efd8ae'];
  const plankHeight = cell * 2;
  for (let p = 0; p * plankHeight < GRID_PX; p += 1) {
    const y = GRID_TOP + p * plankHeight;
    ctx.fillStyle = plankColors[p % plankColors.length];
    ctx.fillRect(GRID_LEFT, y, GRID_PX, plankHeight);
    ctx.strokeStyle = 'rgba(150, 98, 48, .16)';
    ctx.lineWidth = 0.7;
    for (let g = 0; g < 3; g += 1) {
      const gy = y + plankHeight * (0.25 + g * 0.25) + (random() - 0.5) * 3;
      ctx.beginPath();
      ctx.moveTo(GRID_LEFT, gy);
      ctx.bezierCurveTo(
        GRID_LEFT + GRID_PX * 0.3, gy + (random() - 0.5) * 4,
        GRID_LEFT + GRID_PX * 0.7, gy + (random() - 0.5) * 4,
        GRID_LEFT + GRID_PX, gy,
      );
      ctx.stroke();
    }
    const joint = GRID_LEFT + 40 + random() * (GRID_PX - 80);
    ctx.strokeStyle = 'rgba(140, 88, 40, .32)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(joint, y);
    ctx.lineTo(joint, y + plankHeight);
    ctx.stroke();
    ctx.fillStyle = 'rgba(140, 88, 40, .2)';
    ctx.beginPath();
    ctx.ellipse(GRID_LEFT + random() * GRID_PX, y + plankHeight / 2, 3.5, 1.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(120, 72, 32, .3)';
    ctx.fillRect(GRID_LEFT, y + plankHeight - 0.8, GRID_PX, 0.8);
  }
  const inner = ctx.createLinearGradient(0, GRID_TOP, 0, GRID_TOP + 10);
  inner.addColorStop(0, 'rgba(90, 50, 20, .25)');
  inner.addColorStop(1, 'rgba(90, 50, 20, 0)');
  ctx.fillStyle = inner;
  ctx.fillRect(GRID_LEFT, GRID_TOP, GRID_PX, 10);
  ctx.restore();
}

function drawCubeAt(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: Shades) {
  const radius = Math.max(1.4, size * 0.2);
  ctx.fillStyle = color.dark;
  rr(ctx, x, y, size, size, radius);
  ctx.fill();
  ctx.fillStyle = color.base;
  rr(ctx, x, y, size, size - Math.max(1.6, size * 0.16), radius);
  ctx.fill();
  ctx.fillStyle = color.light;
  rr(ctx, x + size * 0.14, y + size * 0.1, size * 0.42, Math.max(1, size * 0.12), size * 0.06);
  ctx.fill();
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
  const gap = cell * 0.06;
  const face = cell - gap * 2;
  ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

  ctx.fillStyle = 'rgba(92, 48, 14, .26)';
  board.forEach((row, r) =>
    row.forEach((tile, c) => {
      if (tile.state === 'EMPTY') return;
      rr(ctx, GRID_LEFT + c * cell + gap + 0.4, GRID_TOP + r * cell + gap + 1.6, face, face, 3);
      ctx.fill();
    }),
  );
  const hiddenShade = shades('#7d8796');
  board.forEach((row, r) =>
    row.forEach((tile, c) => {
      if (tile.state === 'EMPTY') return;
      const x = GRID_LEFT + c * cell + gap;
      const y = GRID_TOP + r * cell + gap;
      if (tile.isHidden) {
        drawCubeAt(ctx, x, y, face, hiddenShade);
        ctx.save();
        ctx.font = `800 ${Math.max(8, face * 0.62)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.strokeStyle = 'rgba(42, 48, 60, 0.85)';
        ctx.lineWidth = Math.max(1.2, face * 0.12);
        ctx.strokeText('?', x + face / 2, y + face * 0.48);
        ctx.fillStyle = '#ffffff';
        ctx.fillText('?', x + face / 2, y + face * 0.48);
        ctx.restore();
        return;
      }
      drawCubeAt(ctx, x, y, face, shades(palette[tile.colorId]));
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

function drawGoldfinch(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  facing: number,
  time: number,
  id: number,
  carry: Shades | null,
) {
  const step = time * 0.016 + id * 1.7;
  const hop = Math.abs(Math.sin(step)) * 2.2 * scale;
  ctx.save();
  ctx.fillStyle = 'rgba(70, 35, 10, .22)';
  ctx.beginPath();
  ctx.ellipse(x, y + 6 * scale, 6.5 * scale, 2 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.translate(x, y - hop);
  ctx.scale(facing * scale, scale);

  ctx.fillStyle = '#1f2229';
  ctx.beginPath();
  ctx.moveTo(-5, -1);
  ctx.lineTo(-11, -4.5);
  ctx.lineTo(-9.6, 0.3);
  ctx.lineTo(-11, 3);
  ctx.lineTo(-5, 1.6);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#ffd21f';
  ctx.strokeStyle = '#c99400';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.ellipse(0, 0, 7, 5.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fff07e';
  ctx.beginPath();
  ctx.ellipse(1.6, 2, 4.2, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(-1.5, -0.6);
  ctx.rotate(-0.25 + Math.sin(step * 2) * 0.22);
  ctx.fillStyle = '#1f2229';
  ctx.beginPath();
  ctx.ellipse(0, 0, 4.8, 2.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-3, -0.4, 4.2, 0.9);
  ctx.restore();

  ctx.fillStyle = '#ffd21f';
  ctx.strokeStyle = '#c99400';
  ctx.beginPath();
  ctx.arc(4.6, -3.4, 3.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#1f2229';
  ctx.beginPath();
  ctx.arc(4.6, -3.4, 3.7, Math.PI * 1.02, Math.PI * 1.62);
  ctx.lineTo(4.6, -3.4);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.arc(6.1, -3.7, 1, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(6.4, -4, 0.38, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ff8a1f';
  ctx.beginPath();
  ctx.moveTo(7.9, -3.6);
  ctx.lineTo(10.8, -2.5);
  ctx.lineTo(7.9, -1.4);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#e07a1f';
  ctx.lineWidth = 0.9;
  const leg = Math.sin(step) * 0.9;
  ctx.beginPath();
  ctx.moveTo(0, 5);
  ctx.lineTo(-0.6 + leg, 7);
  ctx.moveTo(2.2, 5);
  ctx.lineTo(2.8 - leg, 7);
  ctx.stroke();

  if (carry) drawCubeAt(ctx, 8.6, -2.2, 5.2, carry);
  ctx.restore();
}

function drawTractor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  facing: number,
  time: number,
  id: number,
  carry: Shades | null,
  body: Shades,
  pitch = 0,
  speed = 1,
) {
  const bounce = Math.abs(Math.sin(time * 0.017 * speed + id)) * 0.65 * scale;
  ctx.save();
  ctx.fillStyle = 'rgba(70, 35, 10, .22)';
  ctx.beginPath();
  ctx.ellipse(x, y + 6.8 * scale, 9 * scale, 2.3 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.translate(x, y - bounce);
  if (pitch !== 0) ctx.rotate(pitch);
  ctx.scale(facing * scale, scale);

  ctx.fillStyle = '#3d3d3d';
  ctx.fillRect(3.2, -8.2, 1.2, 5);
  ctx.fillStyle = '#2a2a2a';
  ctx.fillRect(2.9, -8.6, 1.8, 0.8);
  ctx.strokeStyle = 'rgba(40, 25, 15, .45)';
  ctx.lineWidth = 0.8;
  rr(ctx, -6.4, -3.6, 11.5, 5.6, 1.6);
  ctx.stroke();
  rr(ctx, -6.6, -9, 6.2, 6, 1.2);
  ctx.stroke();
  ctx.fillStyle = body.dark;
  rr(ctx, -6.4, -3.6, 11.5, 5.6, 1.6);
  ctx.fill();
  ctx.fillStyle = body.base;
  rr(ctx, 0.2, -2.9, 7, 4.2, 1.4);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  ctx.fillRect(0.6, -0.2, 6.2, 0.9);
  ctx.fillStyle = body.ink;
  ctx.fillRect(6.4, -2.4, 0.9, 3.2);
  ctx.fillStyle = body.base;
  rr(ctx, -6.6, -9, 6.2, 6, 1.2);
  ctx.fill();
  ctx.fillStyle = body.light;
  rr(ctx, -7.2, -10, 7.4, 1.6, 0.6);
  ctx.fill();
  ctx.fillStyle = '#c9ecff';
  rr(ctx, -5.6, -7.9, 4.2, 3, 0.6);
  ctx.fill();

  const spin = time * 0.0075 * speed * facing;
  const wheel = (wx: number, wy: number, radius: number) => {
    ctx.fillStyle = '#26282c';
    ctx.beginPath();
    ctx.arc(wx, wy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3b3e44';
    ctx.lineWidth = 0.9;
    ctx.setLineDash([1.2, 1.1]);
    ctx.beginPath();
    ctx.arc(wx, wy, radius - 0.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#e8e4da';
    ctx.beginPath();
    ctx.arc(wx, wy, radius * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#8d8f94';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(wx + Math.cos(spin) * radius * 0.45, wy + Math.sin(spin) * radius * 0.45);
    ctx.lineTo(wx - Math.cos(spin) * radius * 0.45, wy - Math.sin(spin) * radius * 0.45);
    ctx.stroke();
  };
  wheel(-3.8, 2.4, 4.4);
  wheel(5.2, 3.6, 2.6);

  if (carry) {
    ctx.fillStyle = '#5c5f66';
    ctx.fillRect(5.5, -1.6, 3.6, 1);
    ctx.fillStyle = '#8d8f94';
    ctx.fillRect(8.4, -1.8, 1, 3.4);
    drawCubeAt(ctx, 8.6, -6.2, 5.4, carry);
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
    const facing = new Map<number, number>();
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
                  55,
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
        ctx.fillStyle = '#cbb99c';
        rr(ctx, pt.x - 13 * barnScale, ROAD_BOTTOM_Y, 26 * barnScale, 26, 5);
        ctx.fill();
        drawBarn(ctx, pt.x, ROAD_BOTTOM_Y + 4, barnScale);
      }

      const activeIds = new Set(current.game.collectors.map((c) => c.id));
      for (const [id, info] of prevReturning) {
        if (!activeIds.has(id)) {
          burst(info.x, info.y, info.color, 4, 42);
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

      const scale = Math.min(1.22, Math.max(0.84, (cell / 14.5) * 1.0));
      const dustColors = ['#fffdf7', '#f7eed8', '#ead9ba', '#d6be96'];
      const ordered = current.game.collectors
        .map((collector) => ({ collector, position: collectorPosition(collector, renderOffset) }))
        .sort((a, b) => a.position.y - b.position.y);

      const collectorScreenPoint = (collector: typeof ordered[number]['collector'], pos: { x: number; y: number }) => {
        const base = boardPointToCanvas(pos.x, pos.y, size);
        const fromBarn =
          collector.phase === 'outbound' ? collector.progress : collector.path.length - 1 - collector.progress;
        const doorDip = fromBarn < 0.85 ? (1 - fromBarn / 0.85) * 22 : 0;
        return { x: base.x, y: base.y + doorDip, fromBarn };
      };

      if (!paused && realDelta > 0) {
        for (const { collector, position } of ordered) {
          const onRoad =
            position.x < -0.28 ||
            position.x > size - 0.72 ||
            position.y < -0.28 ||
            position.y > size - 0.72;
          if (!onRoad || particles.length > 320) continue;
          const ptNow = collectorScreenPoint(collector, position);
          if (ptNow.fromBarn < 0.45) continue;
          const ptAhead = collectorScreenPoint(collector, collectorPosition(collector, renderOffset + 0.18));
          const pdx = ptAhead.x - ptNow.x;
          const pdy = ptAhead.y - ptNow.y;
          const mag = Math.hypot(pdx, pdy);
          if (mag < 0.05) continue;
          const ux = pdx / mag;
          const uy = pdy / mag;
          const puffs = Math.random() < Math.min(0.95, realDelta * speed * 22) ? (speed === 2 ? 2 : 1) : 0;
          for (let p = 0; p < puffs; p += 1) {
            const isPebble = Math.random() < 0.18;
            particles.push({
              x: ptNow.x - ux * 7.5 * scale + (Math.random() - 0.5) * 4.5,
              y: ptNow.y - uy * 7.5 * scale + (Math.random() - 0.5) * 4.5,
              vx: -ux * (16 + Math.random() * 20) + (Math.random() - 0.5) * 15,
              vy: -uy * (14 + Math.random() * 18) - (3 + Math.random() * 9),
              life: 0,
              maxLife: isPebble ? 0.3 + Math.random() * 0.2 : 0.62 + Math.random() * 0.42,
              size: isPebble ? 1.5 + Math.random() * 0.9 : 3.2 + Math.random() * 2.6,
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

      for (const { collector, position } of ordered) {
        const ptNow = collectorScreenPoint(collector, position);
        const ptAhead = collectorScreenPoint(
          collector,
          collectorPosition(collector, collector.phase === 'returning' ? Math.max(0, renderOffset - 0.01) + 0.16 : renderOffset + 0.16),
        );
        const pdx = ptAhead.x - ptNow.x;
        const pdy = ptAhead.y - ptNow.y;
        let face = facing.get(collector.id) ?? 1;
        let pitch = 0;
        if (Math.hypot(pdx, pdy) > 0.04) {
          const safeDx = Math.abs(pdx) > 0.04 ? pdx : ptNow.x < CANVAS_W / 2 ? 0.05 : -0.05;
          const theta = Math.atan2(pdy, safeDx);
          if (Math.cos(theta) >= 0) {
            face = 1;
            pitch = theta;
          } else {
            face = -1;
            pitch = theta - Math.PI;
          }
          facing.set(collector.id, face);
        }
        const carry = collector.phase === 'returning' ? shades(level.palette[collector.colorId]) : null;
        ctx.globalAlpha = Math.max(0, Math.min(1, ptNow.fromBarn / 0.55));
        if (current.sprite === 'goldfinch') drawGoldfinch(ctx, ptNow.x, ptNow.y, scale, face, now, collector.id, carry);
        else drawTractor(ctx, ptNow.x, ptNow.y, scale * 1.06, face, now, collector.id, carry, shades(level.palette[collector.colorId]), pitch, speed);
        ctx.globalAlpha = 1;
      }
      if (facing.size > 400) {
        const active = new Set(current.game.collectors.map((collector) => collector.id));
        for (const id of facing.keys()) if (!active.has(id)) facing.delete(id);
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
      aria-label="Puzzle board: tractors painted in each tile color drive out of the barn to collect matching tiles"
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
      style={cubeVars(locked ? '#4b5262' : mystery ? '#7d8796' : color)}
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
        <svg className="cube-tractor" viewBox="0 0 28 20" aria-hidden="true">
          <rect x="4" y="8" width="18" height="7" rx="2.5" fill="var(--c)" stroke="#2b1b10" strokeWidth="1.2" />
          <rect x="5" y="2" width="9" height="8" rx="2" fill="var(--c-dark)" stroke="#2b1b10" strokeWidth="1.2" />
          <rect x="7" y="4" width="5" height="4" rx="1" fill="#c9ecff" />
          <circle cx="9" cy="15.5" r="4" fill="#26282c" />
          <circle cx="9" cy="15.5" r="1.6" fill="#ffd23f" />
          <circle cx="20" cy="16.5" r="3" fill="#26282c" />
          <circle cx="20" cy="16.5" r="1.2" fill="#ffd23f" />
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
          ) - 3,
        );
        const edgeB = Math.max(
          0,
          Math.min(
            Math.abs(ux) > 0.2 ? rb.width / 2 / Math.abs(ux) : rb.width,
            Math.abs(uy) > 0.2 ? rb.height / 2 / Math.abs(uy) : rb.height,
          ) - 3,
        );
        next.push({
          key,
          x1: cx1 + ux * edgeA,
          y1: cy1 + uy * edgeA,
          x2: cx2 - ux * edgeB,
          y2: cy2 - uy * edgeB,
          colorA: a.dataset.linkColor ?? '#d9963c',
          colorB: b.dataset.linkColor ?? '#d9963c',
        });
      }
      setLines(next);
    };
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(root);
    return () => observer?.disconnect();
  }, [rootRef, watch, palette]);

  if (lines.length === 0) return null;
  return (
    <svg className="tray-hitches" aria-hidden="true">
      {lines.map((line) => {
        const mx = (line.x1 + line.x2) / 2;
        const my = (line.y1 + line.y2) / 2;
        return (
          <g key={line.key}>
            <line x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2} stroke="#4a2810" strokeWidth="14" strokeLinecap="round" />
            <line x1={line.x1} y1={line.y1} x2={mx} y2={my} stroke={line.colorA} strokeWidth="9" strokeLinecap="round" />
            <line x1={mx} y1={my} x2={line.x2} y2={line.y2} stroke={line.colorB} strokeWidth="9" strokeLinecap="round" />
            <circle cx={mx} cy={my} r="5.5" fill="#f5d17a" stroke="#6b3e14" strokeWidth="1.8" />
          </g>
        );
      })}
    </svg>
  );
}
