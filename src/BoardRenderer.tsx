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

export interface BeeColorProfile {
  hex: string;
  shades: Shades;
  luminance: number;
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
  const s = shades(hex);

  const isVeryLight = luminance > 0.77;
  const isVeryDark = luminance < 0.20;

  if (isVeryLight) {
    // Clean dark silhouette outline so white/cream bees stand out sharply against light cubes & track.
    profile = {
      hex,
      shades: s,
      luminance,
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
  const waxShade = shades('#ad6b30');
  board.forEach((row, r) =>
    row.forEach((tile, c) => {
      if (tile.state === 'EMPTY') return;
      const x = GRID_LEFT + c * cell + gap;
      const y = GRID_TOP + r * cell + gap;
      if (tile.isSealed) {
        drawBlockTileAt(ctx, x, y, face, face, waxShade);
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

function computeHiveAnchors(homes: Array<{ x: number; y: number }>, size: number): HiveAnchor[] {
  const hiveScale = homes.length > 1 ? 0.86 : 1.12;
  // The hive sits in its own strip under the board card (the canvas is taller than the card for this).
  const baseY = 466;
  // Dark arched entrance slot sits 11.5 * scale above the stand base.
  const entranceY = baseY - 11.5 * hiveScale;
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
 * Cozy wooden Prairie Beehive matching `HomeView.tsx`:
 * - Warm copper/cedar gable roof with sunlit ridge trim & golden hexagonal honeycomb emblem
 * - Two stacked cream/butter-yellow painted wooden supers with recessed amber hand-grip bars
 * - Sturdy cedar hive stand, beveled landing board porch, and dark arched entrance slot
 * - Subtle golden entrance glow + springy bounce pulse whenever a bee launches or drops off a cube
 */
function drawBeehive(
  ctx: CanvasRenderingContext2D,
  anchor: HiveAnchor,
  bouncePhase: number,
  glowIntensity: number,
  accentHex: string,
) {
  const { x, baseY, scale } = anchor;
  // Springy damped bounce anchored cleanly at the hive stand base
  const bounceWave = bouncePhase > 0 ? Math.sin(bouncePhase * Math.PI) : 0;
  const sx = scale * (1 + bounceWave * 0.052);
  const sy = scale * (1 - bounceWave * 0.036);
  const hopY = -bounceWave * 1.8 * scale;

  ctx.save();
  // Grounded pasture shadow stays anchored under the hive stand
  ctx.fillStyle = 'rgba(68, 34, 8, 0.28)';
  ctx.beginPath();
  ctx.ellipse(x, baseY + 2, 33 * scale, 5.8 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(x, baseY + hopY);
  ctx.scale(sx, sy);

  // Soft warm ambient halo behind hive when active
  if (glowIntensity > 0.02) {
    const aura = ctx.createRadialGradient(0, -20, 3, 0, -20, 34);
    aura.addColorStop(0, `rgba(253, 224, 71, ${(0.34 * glowIntensity).toFixed(3)})`);
    aura.addColorStop(0.6, hexToRgba(accentHex, 0.16 * glowIntensity));
    aura.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -20, 34, 0, Math.PI * 2);
    ctx.fill();
  }

  // Little pasture grass tufts flanking the wooden stand
  ctx.strokeStyle = '#4d9b2a';
  ctx.lineWidth = 1.9;
  ctx.lineCap = 'round';
  for (const [gx, tipX, tipY] of [
    [-25, -29, -8],
    [-22, -23, -10],
    [22, 23, -10],
    [25, 29, -8],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.quadraticCurveTo((gx + tipX) * 0.5, tipY * 0.6, tipX, tipY);
    ctx.stroke();
  }

  // Sturdy dark-cedar wooden hive stand & legs
  ctx.fillStyle = '#5c3415';
  rr(ctx, -19, -4, 6.5, 5.5, 1.6);
  ctx.fill();
  rr(ctx, 12.5, -4, 6.5, 5.5, 1.6);
  ctx.fill();

  ctx.fillStyle = '#7c4a1d';
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 1.6;
  rr(ctx, -23.5, -9, 47, 6.4, 2.6);
  ctx.fill();
  ctx.stroke();

  // Bottom Brood Box (warm cream painted wood)
  const broodGrad = ctx.createLinearGradient(0, -25.5, 0, -8.5);
  broodGrad.addColorStop(0, '#fffdf4');
  broodGrad.addColorStop(1, '#fef3c7');
  ctx.fillStyle = broodGrad;
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 1.85;
  rr(ctx, -21, -25.5, 42, 17, 3.6);
  ctx.fill();
  ctx.stroke();

  // Recessed brood-box handle bar
  ctx.fillStyle = 'rgba(217, 119, 6, 0.52)';
  rr(ctx, -7.5, -21.5, 15, 2.5, 1.25);
  ctx.fill();

  // Upper Honey Super (warm butter-gold wood)
  const superGrad = ctx.createLinearGradient(0, -40, 0, -24.5);
  superGrad.addColorStop(0, '#fef3c7');
  superGrad.addColorStop(1, '#fde68a');
  ctx.fillStyle = superGrad;
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 1.85;
  rr(ctx, -21, -40, 42, 15.5, 3.6);
  ctx.fill();
  ctx.stroke();

  // Subtle horizontal shadow under the roof eave
  ctx.fillStyle = 'rgba(120, 53, 15, 0.16)';
  ctx.fillRect(-19.5, -39, 39, 2.4);

  // Recessed honey-super handle bar
  ctx.fillStyle = 'rgba(217, 119, 6, 0.56)';
  rr(ctx, -7.5, -33.5, 15, 2.5, 1.25);
  ctx.fill();

  // Warm Cedar / Copper Gable Roof (matching HomeView.tsx)
  const roofGrad = ctx.createLinearGradient(0, -56, 0, -37);
  roofGrad.addColorStop(0, '#ea8a1a');
  roofGrad.addColorStop(0.58, '#d97706');
  roofGrad.addColorStop(1, '#b45309');
  ctx.fillStyle = roofGrad;
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 2.05;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-27, -37.5);
  ctx.lineTo(0, -56);
  ctx.lineTo(27, -37.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Sunlit copper inner roof trim
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.62)';
  ctx.lineWidth = 1.35;
  ctx.beginPath();
  ctx.moveTo(-21.5, -39);
  ctx.lineTo(0, -53.2);
  ctx.lineTo(21.5, -39);
  ctx.stroke();

  // Golden Hexagonal Honeycomb Crest on the gable
  ctx.fillStyle = glowIntensity > 0.1 ? '#fef08a' : '#fde047';
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let i = 0; i < 6; i += 1) {
    const ang = (Math.PI / 3) * i - Math.PI / 6;
    const hx = Math.cos(ang) * 4.1;
    const hy = -45 + Math.sin(ang) * 4.1;
    if (i === 0) ctx.moveTo(hx, hy);
    else ctx.lineTo(hx, hy);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Beveled Cedar Landing Board (alighting porch right below entrance)
  const porchGrad = ctx.createLinearGradient(0, -10.2, 0, -6.4);
  porchGrad.addColorStop(0, '#f59e0b');
  porchGrad.addColorStop(1, '#b45309');
  ctx.fillStyle = porchGrad;
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 1.25;
  rr(ctx, -13.5, -10.2, 27, 4.0, 1.8);
  ctx.fill();
  ctx.stroke();

  // Dark Arched Entrance Slot
  ctx.fillStyle = '#3b1504';
  ctx.beginPath();
  ctx.ellipse(0, -12.2, 7.6, 4.4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Golden Entrance Glow whenever a bee launches out or returns with a cube!
  if (glowIntensity > 0.01) {
    const entranceGlow = ctx.createRadialGradient(0, -12.2, 1.2, 0, -12.2, 13.5);
    entranceGlow.addColorStop(0, `rgba(255, 247, 178, ${(0.92 * glowIntensity).toFixed(3)})`);
    entranceGlow.addColorStop(0.45, `rgba(251, 191, 36, ${(0.68 * glowIntensity).toFixed(3)})`);
    entranceGlow.addColorStop(0.8, hexToRgba(accentHex, 0.34 * glowIntensity));
    entranceGlow.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = entranceGlow;
    ctx.beginPath();
    ctx.arc(0, -12.2, 13.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Tiny cozy amber honey jar tucked beside the right leg on single-hive boards
  if (scale >= 0.95) {
    ctx.fillStyle = '#f59e0b';
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1.2;
    rr(ctx, 24.5, -9.5, 8.2, 9.2, 2.4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fef3c7';
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1.05;
    rr(ctx, 23.8, -11.5, 9.6, 2.8, 1.2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(254, 240, 138, 0.8)';
    ctx.beginPath();
    ctx.arc(27.2, -5.2, 1.3, 0, Math.PI * 2);
    ctx.fill();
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
  /** Distance (in grid steps) from the Beehive end of the path */
  fromHive: number;
  /** Distance (in grid steps) from the exposed target cube */
  distFromTile: number;
  /** Subtle glide height above the perimeter track (tightens on inward cube dip) */
  altitude: number;
  /** ~1.04x on perimeter glide, 0.94x on crisp inward harvest dip, ~0.58x tucking into hive slot */
  scaleMult: number;
  /** Opacity fade only inside the innermost edge of the dark hive entrance slot */
  alpha: number;
  /** True during the quick inward dip/hover at the exposed target cube */
  isLandingHover: boolean;
  /** 0..1 highlight ring alpha on the exposed target cube during the inward dip */
  landingRingAlpha: number;
  /** Target cube center on canvas */
  cubeX: number;
  cubeTopY: number;
}

/**
 * The route a bee is drawn flying (the engine's own route is only used for timing). Bees stay on the road as long
 * as possible: they ride it from the hive to the road spot with the shortest open-air hop to their tile, then fly
 * straight in through the cleared area instead of weaving along tile edges. Returning bees fly the same way back.
 * The result has the same number of points as the engine route, evenly spaced, so the bee's progress and timing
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
 * Evaluates smooth Colony Flow-style flight along `collector.path`:
 * - Starts from and returns to the wooden Beehive entrance (`hive.x, hive.entranceY`) at bottom center
 * - Glides smoothly around the outer perimeter track (and open cleared channels) with quadratic Bezier
 *   corner rounding (`cornerR = 0.46`) and analytical curve tangents — zero 90-degree snaps
 * - Performs a quick, crisp inward dip/hover right at the exposed outer-edge cube to harvest it,
 *   then glides around the perimeter track carrying a color-matched nectar orb home into the beehive
 */
function samplePerimeterTrackFlight(
  collector: Collector,
  progressAt: number,
  size: number,
  cell: number,
  hoverStandOffPx: number,
  hive: HiveAnchor,
): PerimeterFlightSample {
  const path = collector.path;
  const cubeX = GRID_LEFT + (collector.target.x + 0.5) * cell;
  const cubeTopY = GRID_TOP + (collector.target.y + 0.41) * cell;

  if (path.length < 2) {
    const pt = path[0] ? boardPointToCanvas(path[0].x, path[0].y, size) : { x: hive.x, y: hive.entranceY };
    return {
      x: pt.x,
      y: pt.y,
      tx: 0,
      ty: -1,
      fromHive: 0,
      distFromTile: 1,
      altitude: 0.25,
      scaleMult: 1,
      alpha: 1,
      isLandingHover: false,
      landingRingAlpha: 0,
      cubeX,
      cubeTopY,
    };
  }

  const maxS = path.length - 1;
  const s = Math.max(0, Math.min(maxS, progressAt));

  // Map grid path nodes to canvas coordinates, pulling the exposed-cube endpoint back slightly
  // toward its approach cell so the bee performs a crisp inward dip/hover right at the exposed edge!
  const wp = (idx: number): { x: number; y: number } => {
    const k = Math.max(0, Math.min(maxS, idx));
    const p = boardPointToCanvas(path[k].x, path[k].y, size);
    if (hoverStandOffPx <= 0) return p;

    if (collector.phase === 'outbound' && k === maxS) {
      const prev = boardPointToCanvas(path[maxS - 1].x, path[maxS - 1].y, size);
      const dx = p.x - prev.x;
      const dy = p.y - prev.y;
      const len = Math.hypot(dx, dy);
      if (len > 0.001) {
        const pull = Math.min(hoverStandOffPx, len * 0.48);
        return { x: p.x - (dx / len) * pull, y: p.y - (dy / len) * pull };
      }
    } else if (collector.phase === 'returning' && k === 0) {
      const next = boardPointToCanvas(path[1].x, path[1].y, size);
      const dx = p.x - next.x;
      const dy = p.y - next.y;
      const len = Math.hypot(dx, dy);
      if (len > 0.001) {
        const pull = Math.min(hoverStandOffPx, len * 0.48);
        return { x: p.x - (dx / len) * pull, y: p.y - (dy / len) * pull };
      }
    }
    return p;
  };

  const cornerR = 0.46;
  const nearestCorner = Math.round(s);
  let bx: number;
  let by: number;
  let tx: number;
  let ty: number;

  if (nearestCorner >= 1 && nearestCorner <= maxS - 1 && Math.abs(s - nearestCorner) < cornerR) {
    // Quadratic Bezier corner rounding across waypoint `nearestCorner` for silky zero-snap banking!
    const pPrev = wp(nearestCorner - 1);
    const pCurr = wp(nearestCorner);
    const pNext = wp(nearestCorner + 1);

    const aX = pCurr.x + (pPrev.x - pCurr.x) * cornerR;
    const aY = pCurr.y + (pPrev.y - pCurr.y) * cornerR;
    const bX = pCurr.x + (pNext.x - pCurr.x) * cornerR;
    const bY = pCurr.y + (pNext.y - pCurr.y) * cornerR;

    const u = (s - (nearestCorner - cornerR)) / (2 * cornerR);
    const oneMinusU = 1 - u;

    bx = oneMinusU * oneMinusU * aX + 2 * oneMinusU * u * pCurr.x + u * u * bX;
    by = oneMinusU * oneMinusU * aY + 2 * oneMinusU * u * pCurr.y + u * u * bY;

    tx = 2 * oneMinusU * (pCurr.x - aX) + 2 * u * (bX - pCurr.x);
    ty = 2 * oneMinusU * (pCurr.y - aY) + 2 * u * (bY - pCurr.y);

    if (Math.hypot(tx, ty) < 0.001) {
      tx = pNext.x - pPrev.x;
      ty = pNext.y - pPrev.y;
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

  const fromHive = collector.phase === 'outbound' ? s : maxS - s;
  const distFromTile = collector.phase === 'outbound' ? maxS - s : s;

  // Smoothly connect the bottom perimeter track directly into the Beehive's dark arched entrance slot!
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

  // Crisp inward dip/hover right at the exposed cube edge on harvest & initial lift-off
  const dipWindow = 0.88;
  const isNearTile = distFromTile < dipWindow;
  const dip = isNearTile ? smoothstep(dipWindow, 0, distFromTile) : 0;

  const cruiseAlt = 0.34;
  const altitude = (cruiseAlt * (1 - dip) + 0.06 * dip) * smoothstep(0, 0.35, fromHive);
  const hiveScale = 0.58 + (1.04 - 0.58) * smoothstep(0, 0.45, fromHive);
  const scaleMult = hiveScale - (1.04 - 0.94) * dip * smoothstep(0, 0.45, fromHive);
  const alpha = smoothstep(0.01, 0.14, fromHive);
  const isLandingHover = collector.phase === 'outbound' && distFromTile < 0.65;
  const landingRingAlpha =
    collector.phase === 'outbound' && distFromTile < 0.8
      ? Math.sin(smoothstep(0.8, 0, distFromTile) * Math.PI * 0.92) * 0.72
      : 0;

  return {
    x,
    y,
    tx,
    ty,
    fromHive,
    distFromTile,
    altitude,
    scaleMult,
    alpha,
    isLandingHover,
    landingRingAlpha,
    cubeX,
    cubeTopY,
  };
}

/**
 * Top-down American Goldfinch (Dev Tools sprite option), adapted for 3D airborne altitude & glowing cube payload.
 */
function drawGoldfinch(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  altitude: number,
  heading: number,
  time: number,
  id: number,
  carry: Shades | null,
) {
  const flap = Math.sin(time * 0.032 + id * 1.7);
  const shadowDx = (0.9 + 3.8 * altitude) * scale;
  const shadowDy = (1.6 + 7.2 * altitude) * scale;
  ctx.save();
  ctx.translate(x + shadowDx, y + shadowDy);
  ctx.rotate(heading);
  ctx.scale(scale, scale);
  ctx.fillStyle = `rgba(42, 24, 8, ${(0.30 - 0.11 * altitude).toFixed(2)})`;
  ctx.beginPath();
  ctx.ellipse(0, 0, 6.2, 4.4 + Math.abs(flap) * 1.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(heading);
  ctx.scale(scale, scale);

  if (carry) {
    drawBlockTileAt(ctx, 5.4, -2.5, 4.8, 5.0, carry);
  }

  ctx.fillStyle = '#1f2229';
  ctx.beginPath();
  ctx.moveTo(-3.8, -1.6);
  ctx.lineTo(-9.6, -3.4);
  ctx.lineTo(-7.8, 0);
  ctx.lineTo(-9.6, 3.4);
  ctx.lineTo(-3.8, 1.6);
  ctx.closePath();
  ctx.fill();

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
 * Draws the tiny color-matched nectar orb carried home along the perimeter track by a returning honeybee
 * (clean dark outline, no outer glow circle).
 */
function drawCarriedCubeOrb(ctx: CanvasRenderingContext2D, profile: BeeColorProfile) {
  ctx.save();
  // Tucked right in front of the bee's head so the harvested color orb reads cleanly along the track
  ctx.translate(5.95, 0);

  // Glossy spherical color-matched nectar orb with a clean thin dark outline
  const orbFill = ctx.createRadialGradient(-0.7, -0.8, 0.25, 0, 0, 2.35);
  orbFill.addColorStop(0, '#ffffff');
  orbFill.addColorStop(0.32, profile.shades.light);
  orbFill.addColorStop(0.78, profile.hex);
  orbFill.addColorStop(1, profile.shades.dark);
  ctx.fillStyle = orbFill;
  ctx.strokeStyle = '#1c0f08';
  ctx.lineWidth = 0.76;
  ctx.beginPath();
  ctx.arc(0, 0, 2.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Crisp dewdrop specular highlight
  ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.beginPath();
  ctx.arc(-0.7, -0.75, 0.65, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Strongly color-coordinated 60fps top-down Prairie Honeybee (zero background circle/halo):
 * - Soft grounded drop shadow underneath the bee
 * - Clean, thin dark outline directly around the bee's silhouette (body and wings)
 * - Body stripes, thorax collar, hind pollen baskets, and carried nectar orb colored to match the assigned tile color
 * - Rapidly fluttering translucent wings with crisp dark wing-edge outlines
 */
function drawHoneybee(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  altitude: number,
  isLandingHover: boolean,
  heading: number,
  bank: number,
  time: number,
  id: number,
  carry: boolean,
  profile: BeeColorProfile,
  cleanWaterSkin: boolean,
) {
  const wingSpeed = isLandingHover ? 0.074 : 0.060;
  const wingPrimary = Math.sin(time * wingSpeed + id * 1.93);
  const wingSecondary = Math.sin(time * wingSpeed * 2 + id * 0.77);
  const flutter = wingPrimary * 0.78 + wingSecondary * 0.22;
  const hoverBob = Math.sin(time * 0.010 + id * 1.37) * 0.32 * altitude;

  // 1. Soft ground shadow underneath the bee.
  const shadowDx = (0.85 + 3.6 * altitude) * scale;
  const shadowDy = (1.55 + 6.8 * altitude - hoverBob * 0.4) * scale;
  const shadowAlpha = 0.29 - 0.11 * altitude;
  const shadowSpread = 0.92 + 0.14 * altitude;

  ctx.save();
  ctx.translate(x + shadowDx, y + shadowDy);
  ctx.rotate(heading);
  ctx.scale(scale * shadowSpread, scale * shadowSpread);
  ctx.fillStyle = `rgba(28, 16, 6, ${shadowAlpha.toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(-0.3, 0, 6.0, 3.9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = `rgba(28, 16, 6, ${(shadowAlpha * 0.40).toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(0.5, 0, 4.0, 6.3 + Math.abs(flutter) * 1.0, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2. Bee local space (aligned to smooth flight heading + gentle turn banking).
  ctx.save();
  ctx.translate(x, y + hoverBob * scale);
  ctx.rotate(heading);
  ctx.scale(scale, scale * (1 - Math.abs(bank) * 0.06));
  ctx.translate(0, bank * 0.65);

  // Six little legs dangling under the body, swinging gently as the bee flies.
  ctx.strokeStyle = '#1c0f08';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let pair = 0; pair < 3; pair += 1) {
    const baseX = 2.5 - pair * 1.15;
    for (const side of [-1, 1] as const) {
      const swing = Math.sin(time * 0.013 + id * 1.7 + pair * 1.25 + (side > 0 ? 0 : Math.PI)) * 0.55;
      const kneeX = baseX - 0.5 - pair * 0.55 + swing;
      const kneeY = side * (3.5 + pair * 0.35);
      const footX = kneeX - 1.3 - pair * 0.45 + swing * 0.6;
      const footY = side * (4.4 + pair * 0.45);
      ctx.lineWidth = 0.62;
      ctx.beginPath();
      ctx.moveTo(baseX, side * 1.5);
      ctx.lineTo(kneeX, kneeY);
      ctx.lineTo(footX, footY);
      ctx.stroke();
      ctx.fillStyle = '#1c0f08';
      ctx.beginPath();
      ctx.arc(footX, footY, 0.34, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Returning payload: tiny color-matched nectar orb carried at the front of the bee.
  if (carry) {
    drawCarriedCubeOrb(ctx, profile);
  }

  // Clean, thin dark silhouette under-stroke around the bee's body contour so every color pops with zero halo circle.
  const silhouetteInk = '#1c0f08';
  const silLine = 1.65;
  ctx.strokeStyle = silhouetteInk;
  ctx.lineWidth = silLine;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.ellipse(
      -2.05,
      side * (carry ? 3.85 : 3.55),
      carry ? 1.95 : 1.55,
      carry ? 1.28 : 1.04,
      side * 0.22,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.ellipse(-2.4, 0, 4.6, 3.58, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(1.65, 0, 2.65, 2.75, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(4.35, 0, 1.95, 2.35, 0, 0, Math.PI * 2);
  ctx.stroke();

  // 3. Plump color-matched pollen baskets on both hind sides.
  for (const side of [-1, 1] as const) {
    const basketRx = carry ? 1.95 : 1.55;
    const basketRy = carry ? 1.28 : 1.04;
    ctx.fillStyle = profile.isVeryDark ? profile.shades.light : profile.shades.base;
    ctx.strokeStyle = silhouetteInk;
    ctx.lineWidth = 0.68;
    ctx.beginPath();
    ctx.ellipse(-2.05, side * (carry ? 3.85 : 3.55), basketRx, basketRy, side * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = profile.isVeryLight ? '#ffffff' : profile.shades.light;
    ctx.beginPath();
    ctx.arc(-1.85, side * (carry ? 3.68 : 3.38), 0.52, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. Tiny delicate antennae at the front of the head (tips tinted to assigned cube color).
  const antWiggle = Math.sin(time * 0.015 + id * 2.1) * 0.16;
  ctx.strokeStyle = silhouetteInk;
  ctx.lineWidth = 0.72;
  ctx.lineCap = 'round';
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(4.9, side * 0.95);
    ctx.quadraticCurveTo(6.7, side * (1.55 + antWiggle), 7.55, side * (2.5 + antWiggle));
    ctx.stroke();
    ctx.fillStyle = profile.isVeryDark ? profile.shades.light : profile.shades.base;
    ctx.strokeStyle = silhouetteInk;
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    ctx.arc(7.55, side * (2.5 + antWiggle), 0.66, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = silhouetteInk;
    ctx.lineWidth = 0.72;
  }

  // Tiny tucked stinger tip
  ctx.fillStyle = silhouetteInk;
  ctx.beginPath();
  ctx.moveTo(-6.65, -0.72);
  ctx.lineTo(-7.75, 0);
  ctx.lineTo(-6.65, 0.72);
  ctx.closePath();
  ctx.fill();

  // 5. Plump oval honeybee abdomen: assigned-tile-color stripes framed by crisp dark bee stripes!
  const bodyBandBase = profile.isVeryDark ? profile.shades.light : profile.shades.base;
  const bodyBandHighlight = profile.isVeryLight ? '#ffffff' : profile.shades.light;
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(-2.4, 0, 4.6, 3.58, 0, 0, Math.PI * 2);
  ctx.fillStyle = bodyBandBase;
  ctx.fill();

  ctx.save();
  ctx.clip();
  // Brightened dorsal sheen along the assigned-color bands so every tile hue pops vividly
  ctx.fillStyle = hexToRgba(bodyBandHighlight, profile.isVeryLight ? 0.85 : 0.55);
  ctx.fillRect(-5.8, -3.6, 6.8, 2.2);

  // Crisp dark-espresso honeybee stripes (tail tip, center band, and waist)
  ctx.fillStyle = silhouetteInk;
  ctx.fillRect(-7.1, -4, 1.45, 8);
  ctx.fillRect(-3.05, -4, 1.22, 8);
  ctx.fillRect(0.32, -4, 1.15, 8);

  // Subtle warm golden-honey edge pinstripes flanking the center dark stripe so dark/white bees stay unmistakably bee-like
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(-3.38, -4, 0.33, 8);
  ctx.fillRect(-1.83, -4, 0.33, 8);

  // Glossy dorsal highlight so the abdomen looks plump and 3D
  ctx.fillStyle = 'rgba(255, 255, 255, 0.30)';
  ctx.beginPath();
  ctx.ellipse(-2.35, -1.36, 3.2, 0.92, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = silhouetteInk;
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.ellipse(-2.4, 0, 4.6, 3.58, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // 6. Fuzzy thorax: soft golden tufts peeking out around it.
  ctx.fillStyle = 'rgba(255, 224, 150, 0.7)';
  for (let tuft = 0; tuft < 12; tuft += 1) {
    const angle = (tuft / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(1.65 + Math.cos(angle) * 2.55, Math.sin(angle) * 2.65, 0.62, 0, Math.PI * 2);
    ctx.fill();
  }

  // Thorax + bold assigned-color collar/vest with clean dark outline.
  ctx.fillStyle = '#3b1f0e';
  ctx.strokeStyle = silhouetteInk;
  ctx.lineWidth = 0.78;
  ctx.beginPath();
  ctx.ellipse(1.65, 0, 2.65, 2.75, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const collarGrad = ctx.createRadialGradient(1.45, -0.55, 0.3, 1.65, 0, 2.5);
  collarGrad.addColorStop(0, profile.isVeryLight ? '#ffffff' : profile.shades.light);
  collarGrad.addColorStop(0.58, bodyBandBase);
  collarGrad.addColorStop(1, profile.isVeryLight ? '#cbd5e1' : profile.shades.midDark);
  ctx.fillStyle = collarGrad;
  ctx.strokeStyle = silhouetteInk;
  ctx.lineWidth = 0.78;
  ctx.beginPath();
  ctx.ellipse(1.7, 0, 2.15, 2.42, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Optional subtle Clean Water supporter aqua pinpoint jewel at front of collar
  if (cleanWaterSkin) {
    ctx.fillStyle = '#a5f3fc';
    ctx.beginPath();
    ctx.arc(2.65, 0, 0.58, 0, Math.PI * 2);
    ctx.fill();
  }

  // Rounded dark honeybee head + cute glossy eyes
  ctx.fillStyle = '#26140b';
  ctx.strokeStyle = silhouetteInk;
  ctx.lineWidth = 0.76;
  ctx.beginPath();
  ctx.ellipse(4.35, 0, 1.95, 2.35, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Big glossy cartoon eyes with sparkle highlights.
  for (const side of [-1, 1] as const) {
    ctx.fillStyle = '#0b0603';
    ctx.strokeStyle = '#fff3d6';
    ctx.lineWidth = 0.28;
    ctx.beginPath();
    ctx.ellipse(4.75, side * 1.12, 0.95, 0.82, side * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(5.05, side * 0.9, 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(4.5, side * 1.38, 0.15, 0, Math.PI * 2);
    ctx.fill();
  }

  // 7. Rapidly fluttering 60fps translucent wings with a clean, thin dark silhouette outline!
  for (const side of [-1, 1] as const) {
    const bankTilt = side * bank * 0.18;
    const sweep = -0.58 + flutter * 0.47 + bankTilt;

    ctx.save();
    ctx.translate(1.45, side * 1.45);
    ctx.scale(1, side);
    ctx.rotate(sweep);

    // Hindwing with clean thin dark outline
    ctx.fillStyle = cleanWaterSkin ? 'rgba(196, 244, 255, 0.80)' : 'rgba(255, 253, 248, 0.82)';
    ctx.strokeStyle = profile.wingEdge;
    ctx.lineWidth = 0.65;
    ctx.beginPath();
    ctx.ellipse(-2.45, 2.55, 1.45, 2.85, 0.38, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Forewing: pearlescent white base blending into subtle assigned-color tip, framed by a clean thin dark outline
    const wingGrad = ctx.createLinearGradient(-2.4, 0.4, 0.8, 6.6);
    wingGrad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    wingGrad.addColorStop(
      0.5,
      cleanWaterSkin
        ? 'rgba(208, 247, 255, 0.88)'
        : profile.isVeryLight
          ? 'rgba(241, 245, 249, 0.90)'
          : hexToRgba(profile.shades.light, 0.78),
    );
    wingGrad.addColorStop(1, profile.wingTint);
    ctx.fillStyle = wingGrad;
    ctx.strokeStyle = profile.wingEdge;
    ctx.lineWidth = 0.74;
    ctx.beginPath();
    ctx.ellipse(-1.1, 3.75, 2.18, 4.58, 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Delicate wing vein highlight
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.86)';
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
  kind: 'pollen' | 'sparkle' | 'ring' | 'popCube';
}

interface BeeFlightState {
  angle: number;
  bank: number;
  visualProg: number;
  phase: 'outbound' | 'returning';
  trail: Array<{ x: number; y: number }>;
  lastTrailAt: number;
}

interface HivePulseState {
  bounce: number;
  glow: number;
  accentHex: string;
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
    const prevReturning = new Map<number, { hiveIndex: number; x: number; y: number; color: string }>();
    const seenCollectorIds = new Set<number>();
    let tileComboIndex = 0;
    let lastTilePickupAt = 0;
    const particles: Particle[] = [];
    const flightStates = new Map<number, BeeFlightState>();
    const displayRoutes = new Map<string, Point[]>();
    const hivePulses = new Map<number, HivePulseState>();
    let previous = performance.now();
    let accum = 0;
    let frame = 0;

    const triggerHivePulse = (hiveIndex: number, accentHex: string, strength = 1) => {
      const existing = hivePulses.get(hiveIndex);
      hivePulses.set(hiveIndex, {
        bounce: Math.min(1, Math.max(existing?.bounce ?? 0, 0.85 * strength)),
        glow: Math.min(1.15, Math.max(existing?.glow ?? 0, strength)),
        accentHex,
      });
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

      // Clear and paint the lightweight 60fps HTML5 `<canvas>` Beehive + Airborne Honeybee overlay.
      beeCtx.setTransform(activeDpr, 0, 0, activeDpr, 0, 0);
      beeCtx.clearRect(0, 0, CANVAS_W, CANVAS_H);

      // Subtle color-coordinated highlight on exposed 3D cubes currently targeted by airborne bees.
      const pulse = 0.44 + Math.sin(now / 145) * 0.24;
      const pulseInset = Math.min(1.1, cell * 0.08);
      const pulseRadius = Math.min(3, Math.max(1.8, cell * 0.22));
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

      // Detect hive launches & return drop-offs so the wooden Beehive pulses golden & bounces gently!
      const activeIds = new Set(current.game.collectors.map((c) => c.id));
      for (const [id, info] of prevReturning) {
        if (!activeIds.has(id)) {
          triggerHivePulse(info.hiveIndex, info.color, 1.0);
          spawnPollenBurst(info.x, info.y, info.color, 5, 28, current.hasSupporterPass);
          prevReturning.delete(id);
        }
      }
      for (const collector of current.game.collectors) {
        const hive = resolveHiveForCollector(collector, hiveAnchors);
        const laneHex = level.palette[collector.colorId];
        if (!seenCollectorIds.has(collector.id)) {
          seenCollectorIds.add(collector.id);
          triggerHivePulse(hive.index, laneHex, 0.78);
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

      // Decay beehive bounce & entrance glow smoothly (scaling cleanly with 2x speed)
      if (!paused && realDelta > 0) {
        for (const [idx, hp] of hivePulses) {
          hp.bounce = Math.max(0, hp.bounce - realDelta * 4.2 * Math.max(1, speed * 0.75));
          hp.glow = Math.max(0, hp.glow - realDelta * 2.6 * Math.max(1, speed * 0.75));
          if (hp.bounce <= 0.001 && hp.glow <= 0.001) {
            hivePulses.delete(idx);
          }
        }
      }

      // 1. Render Cozy Wooden Beehive(s) centered below the puzzle board with dynamic entrance glow & bounce!
      const idleHiveGlow = 0.14 + 0.06 * Math.sin(now * 0.003);
      for (const anchor of hiveAnchors) {
        const hp = hivePulses.get(anchor.index);
        drawBeehive(
          beeCtx,
          anchor,
          hp?.bounce ?? 0,
          Math.min(1.15, idleHiveGlow + (hp?.glow ?? 0)),
          hp?.accentHex ?? '#fbbf24',
        );
      }

      const scale = Math.min(1.16, Math.max(0.68, cell / 14.5));
      // Big enough to see legs, eyes, and wingbeats (December 2026: 1.6x the original size).
      const BEE_SIZE = 1.6;
      const baseBeeScale = scale * (size >= 30 ? 0.98 : size >= 26 ? 1.02 : 1.08) * BEE_SIZE;
      const trailScale = baseBeeScale / BEE_SIZE;
      const hoverStandOffPx =
        current.sprite === 'goldfinch' ? 7.0 * scale : Math.max(2.8, cell * 0.28);

      // Anti-clumping stream spacing along the perimeter track so bees in a slot stream never pile up.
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
      const minStreamGap = size >= 28 ? 1.05 : 1.1;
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
        .map((engineCollector) => {
          const routeKey = `${engineCollector.id}:${engineCollector.phase}`;
          let route = displayRoutes.get(routeKey);
          if (!route) {
            route = displayRoute(engineCollector, board);
            displayRoutes.set(routeKey, route);
          }
          const collector: Collector = { ...engineCollector, path: route };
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
              hoverStandOffPx,
              hive,
            );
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
            // Seamless handoff from inward harvest dip -> perimeter return glide!
            state.phase = collector.phase;
            state.visualProg = targetSpacedProg;
          } else if (!paused && realDelta > 0) {
            const progBlend = 1 - Math.exp(-realDelta * 22 * speed);
            state.visualProg += (targetSpacedProg - state.visualProg) * progBlend;
          }

          const prog = paused ? targetSpacedProg : state.visualProg;
          const sample = samplePerimeterTrackFlight(collector, prog, size, cell, hoverStandOffPx, hive);

          const targetAngle =
            Math.hypot(sample.tx, sample.ty) > 0.001 ? Math.atan2(sample.ty, sample.tx) : state.angle;

          if (!paused && realDelta > 0) {
            const angleDiff = wrapAngle(targetAngle - state.angle);
            state.angle = lerpAngle(state.angle, targetAngle, 1 - Math.exp(-realDelta * 16 * speed));
            const targetBank = Math.max(-0.4, Math.min(0.4, angleDiff * 1.15));
            state.bank += (targetBank - state.bank) * (1 - Math.exp(-realDelta * 13));
          }

          // Calming subtle lateral hover weave along the perimeter track, zeroed cleanly at hive & inward cube dip!
          const weaveEnvelope =
            smoothstep(0.15, 0.9, sample.fromHive) * smoothstep(0.15, 0.85, sample.distFromTile);
          const weavePhase = now * 0.0046 + collector.id * 2.39996;
          let slotHash = 0;
          for (let i = 0; i < collector.slotId.length; i += 1) {
            slotHash = (slotHash * 31 + collector.slotId.charCodeAt(i)) | 0;
          }
          const slotLaneOffset = ((Math.abs(slotHash) % 5) - 2) * 0.55;
          const lateralWeave =
            (Math.sin(weavePhase) * 1.45 * baseBeeScale + slotLaneOffset) * weaveEnvelope;
          const nx = -Math.sin(state.angle);
          const ny = Math.cos(state.angle);
          const renderX = sample.x + nx * lateralWeave;
          const renderY = sample.y + ny * lateralWeave;

          if (!paused && sample.alpha > 0.25 && sample.fromHive > 0.25 && now - state.lastTrailAt >= 18) {
            state.trail.unshift({ x: renderX, y: renderY });
            if (state.trail.length > 8) state.trail.length = 8;
            state.lastTrailAt = now;
          }

          const laneHex = level.palette[collector.colorId];
          const profile = getBeeColorProfile(laneHex);

          // Subtle golden/color pollen motes along the perimeter track
          if (
            !paused &&
            realDelta > 0 &&
            particles.length < 240 &&
            sample.fromHive > 0.55 &&
            Math.random() < Math.min(0.28, realDelta * speed * (current.hasSupporterPass ? 6.5 : 3.8))
          ) {
            const trailColor = current.hasSupporterPass && collector.id % 3 === 0 ? '#7ee8ff' : laneHex;
            particles.push({
              x: renderX - Math.cos(state.angle) * 4.2 * baseBeeScale + (Math.random() - 0.5) * 2.0,
              y: renderY - Math.sin(state.angle) * 4.2 * baseBeeScale + (Math.random() - 0.5) * 2.0,
              vx: (Math.random() - 0.5) * 7,
              vy: -3.5 - Math.random() * 7,
              life: 0,
              maxLife: 0.3 + Math.random() * 0.2,
              size: 1.1 + Math.random() * 1.0,
              color: trailColor,
              kind: current.hasSupporterPass ? 'sparkle' : 'pollen',
            });
          }

          return {
            collector,
            profile,
            sample,
            renderX,
            renderY,
            heading: state.angle,
            bank: state.bank,
            trail: state.trail,
          };
        })
        .sort((a, b) => a.renderY - b.renderY);

      // 2. Draw fading color-coordinated flight trails.
      beeCtx.save();
      beeCtx.lineCap = 'round';
      beeCtx.lineJoin = 'round';
      for (const { profile, sample, trail } of poses) {
        if (trail.length < 2 || sample.alpha <= 0.05) continue;
        for (let i = 0; i < trail.length - 1; i += 1) {
          const tFrac = 1 - i / trail.length;
          const fade = tFrac * tFrac * sample.alpha;
          const p0 = trail[i];
          const p1 = trail[i + 1];

          // Outer contrast ribbon
          beeCtx.globalAlpha = fade;
          beeCtx.strokeStyle = profile.trailUnder;
          beeCtx.lineWidth = Math.max(1.2, 4.4 * trailScale * tFrac);
          beeCtx.beginPath();
          beeCtx.moveTo(p0.x, p0.y);
          beeCtx.lineTo(p1.x, p1.y);
          beeCtx.stroke();

          // Softly glowing color-matched inner ribbon core
          beeCtx.globalAlpha = 0.58 * fade;
          beeCtx.strokeStyle = profile.trailCore;
          beeCtx.lineWidth = Math.max(0.75, 2.35 * trailScale * tFrac);
          beeCtx.beginPath();
          beeCtx.moveTo(p0.x, p0.y);
          beeCtx.lineTo(p1.x, p1.y);
          beeCtx.stroke();

          if (current.hasSupporterPass && i % 3 === 0) {
            beeCtx.strokeStyle = 'rgba(130, 236, 255, 0.55)';
            beeCtx.lineWidth = Math.max(0.55, 1.2 * trailScale * tFrac);
            beeCtx.beginPath();
            beeCtx.moveTo(p0.x, p0.y);
            beeCtx.lineTo(p1.x, p1.y);
            beeCtx.stroke();
          }
        }
      }
      beeCtx.globalAlpha = 1;
      beeCtx.restore();

      // 4. Draw all active 60fps airborne Prairie Honeybees (1.15x cruise -> 0.95x touchdown -> 1.15x carrying orb!).
      for (const { collector, profile, sample, renderX, renderY, heading, bank } of poses) {
        if (sample.alpha <= 0.02) continue;
        const carry = collector.phase === 'returning';
        const effectiveScale = baseBeeScale * sample.scaleMult;
        beeCtx.globalAlpha = sample.alpha;
        if (current.sprite === 'goldfinch') {
          drawGoldfinch(
            beeCtx,
            renderX,
            renderY,
            scale * sample.scaleMult,
            sample.altitude,
            heading,
            now,
            collector.id,
            carry ? profile.shades : null,
          );
        } else {
          drawHoneybee(
            beeCtx,
            renderX,
            renderY,
            effectiveScale,
            sample.altitude,
            sample.isLandingHover,
            heading,
            bank,
            now,
            collector.id,
            carry,
            profile,
            current.hasSupporterPass,
          );
        }
        beeCtx.globalAlpha = 1;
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
          aria-label="Puzzle board: honeybees fly out of the beehive, around the track to their matching cubes, and carry them home"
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
      {status === 'SPAWNING' && (
        <svg className="cube-tractor" viewBox="0 0 36 26" aria-hidden="true">
          {/* Top-down color-coordinated mini Prairie Honeybee hovering above an active holding-slot cube */}
          <ellipse cx="15" cy="5.5" rx="7.2" ry="4.1" transform="rotate(-18 15 5.5)" fill="rgba(255,255,255,0.92)" stroke="#785e3a" strokeWidth="1" />
          <ellipse cx="15" cy="20.5" rx="7.2" ry="4.1" transform="rotate(18 15 20.5)" fill="rgba(255,255,255,0.92)" stroke="#785e3a" strokeWidth="1" />
          <path d="M27.5 10.5 Q31 8.5 33 7.2 M27.5 15.5 Q31 17.5 33 18.8" fill="none" stroke="#26140a" strokeWidth="1.4" strokeLinecap="round" />
          <ellipse cx="12.5" cy="13" rx="7.8" ry="5.6" fill="#ffd43b" stroke="#26140a" strokeWidth="1.4" />
          <rect x="8.2" y="7.8" width="4.4" height="10.4" rx="1.6" fill="var(--c)" />
          <path d="M7.6 8.3 V17.7 M12.8 7.6 V18.4 M16.8 8.2 V17.8" stroke="#2b160b" strokeWidth="1.9" />
          <circle cx="21.4" cy="13" r="4.2" fill="#4e2b13" stroke="#26140a" strokeWidth="1.3" />
          <circle cx="21.4" cy="13" r="2.8" fill="var(--c)" stroke="#26140a" strokeWidth="0.9" />
          <ellipse cx="26.3" cy="13" rx="2.7" ry="3.2" fill="#2a160c" />
          <circle cx="27.0" cy="11.5" r="0.65" fill="#fff8e1" />
          <circle cx="27.0" cy="14.5" r="0.65" fill="#fff8e1" />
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
