import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type Dispatch, type RefObject } from 'react';
import {
  activeLevel,
  advanceNormalizedClockAndSimulation,
  collectorSpeedForState,
  coverStateSignature,
  DEFAULT_SEED_SACK_BRAND_LABEL,
  hasActiveSimulationWork,
  inspectCollectorRoute,
  isComplete,
  levelHomePoints,
  remainingKeyCount,
  remainingPollen,
  SIM_STEP_SECONDS,
  type BoardCover,
  type Collector,
  type CompetitiveClockState,
  type GameAction,
  type GameState,
  type Point,
  type SlotStatus,
  type Tile,
} from './game';
import { COVER_UNLOCK_DURATION_MS, drawBoardCover } from './boardCoverArt';
import { createParticlePool, MAX_PARTICLES } from './particlePool';
import { createPerfMonitor, fxBudgetForTier, type FxTier } from './perfMonitor';
import {
  computeElementPlacement,
  computeSealedRegions,
  detectBoardMechanics,
  HIDDEN_STEADY_HEX,
  resolveVisibleCubeBaseHex,
  SEALED_REGION_DEFAULT_OPACITY,
  stepRevealRuntimeTracker,
  type BoardMechanicsSummary,
  type MechanicRevealStage,
  type RevealRuntimeTracker,
  type SealedRegionGeometry,
} from './mechanicReveal';
import { sfx } from './sfx';

export interface BoardProgressInfo {
  totalTiles: number;
  remainingTiles: number;
  clearedTiles: number;
  totalUnits: number;
  remainingUnits: number;
  ratio: number;
  percent: number;
  milestone: 0 | 25 | 50 | 75 | 100;
}

export function computeBoardProgress(game: GameState): BoardProgressInfo {
  const level = activeLevel(game);
  const size = level.board.length;
  const frozenCoords = new Set<number>();
  for (const pt of level.campaignLayout?.frozen ?? []) {
    frozenCoords.add(pt.y * size + pt.x);
  }
  const excludedFrost = new Set<number>();
  for (const pt of level.campaignLayout?.pollination?.flowers ?? []) excludedFrost.add(pt.y * size + pt.x);
  for (const pt of level.campaignLayout?.pollination?.region ?? []) excludedFrost.add(pt.y * size + pt.x);
  for (const k of level.campaignLayout?.keys ?? []) excludedFrost.add(k.y * size + k.x);

  let totalTiles = 0;
  let totalUnits = 0;
  for (let r = 0; r < size; r += 1) {
    const row = level.board[r];
    for (let c = 0; c < row.length; c += 1) {
      if (row[c] !== 0) {
        totalTiles += 1;
        const idx = r * size + c;
        const isInitiallyFrozen =
          (frozenCoords.has(idx) && !excludedFrost.has(idx)) || game.board[r]?.[c]?.frostHealth === 2;
        totalUnits += isInitiallyFrozen ? 2 : 1;
      }
    }
  }
  const safeTotal = Math.max(1, totalTiles);
  const safeUnits = Math.max(1, totalUnits);
  let remainingTiles = 0;
  let remainingUnits = 0;
  for (let r = 0; r < game.board.length; r += 1) {
    const row = game.board[r];
    for (let c = 0; c < row.length; c += 1) {
      const tile = row[c];
      if (tile.state !== 'EMPTY') {
        remainingTiles += 1;
        remainingUnits += tile.frostHealth === 2 ? 2 : 1;
      }
    }
  }
  const clearedTiles = Math.max(0, safeTotal - remainingTiles);
  const clearedUnits = Math.max(0, safeUnits - remainingUnits);
  const ratio = Math.max(0, Math.min(1, clearedUnits / safeUnits));
  const percent = Math.round(ratio * 100);
  const milestone: 0 | 25 | 50 | 75 | 100 =
    ratio >= 1 ? 100 : ratio >= 0.75 ? 75 : ratio >= 0.5 ? 50 : ratio >= 0.25 ? 25 : 0;
  return {
    totalTiles: safeTotal,
    remainingTiles,
    clearedTiles,
    totalUnits: safeUnits,
    remainingUnits,
    ratio,
    percent,
    milestone,
  };
}

function usePrefersReducedMotion(override?: boolean): boolean {
  const [matches, setMatches] = useState<boolean>(() => {
    if (override !== undefined) return override;
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (override !== undefined) {
      setMatches(override);
      return undefined;
    }
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    setMatches(mql.matches);
    const onChange = (event: MediaQueryListEvent) => setMatches(event.matches);
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    }
    if (typeof mql.addListener === 'function') {
      mql.addListener(onChange);
      return () => mql.removeListener(onChange);
    }
    return undefined;
  }, [override]);

  return override ?? matches;
}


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

export interface VoxelShades {
  coreGlow: string;
  topMid: string;
  rimRich: string;
  bevelDark: string;
  bevelDarkRgb: [number, number, number];
  wallTop: string;
  wallBot: string;
  topHighlightAlpha: number;
  beadAlpha: number;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
    else if (max === gn) h = ((bn - rn) / d + 2) * 60;
    else h = ((rn - gn) / d + 4) * 60;
  }
  return [h, s, l];
}

function hslToRgbTuple(h: number, s: number, l: number): [number, number, number] {
  const hn = ((h % 360) + 360) % 360;
  const sn = Math.max(0, Math.min(1, s));
  const ln = Math.max(0, Math.min(1, l));
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hn < 60) [r, g, b] = [c, x, 0];
  else if (hn < 120) [r, g, b] = [x, c, 0];
  else if (hn < 180) [r, g, b] = [0, c, x];
  else if (hn < 240) [r, g, b] = [0, x, c];
  else if (hn < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

function hslStr(h: number, s: number, l: number): string {
  const [r, g, b] = hslToRgbTuple(h, s, l);
  return `rgb(${r}, ${g}, ${b})`;
}

/** Perceptual hue shift so 3D shadow walls stay jewel-rich instead of turning muddy (yellow->amber, cyan->azure). */
function shiftShadowHue(h: number, s: number): number {
  if (s < 0.12) return h;
  if (h >= 30 && h <= 78) return h - 13;
  if (h > 78 && h <= 165) return h + 11;
  if (h > 165 && h <= 228) return h + 12;
  if (h > 280 && h <= 345) return h - 8;
  if (h > 345 || h < 30) return h - 6;
  return h + 5;
}

const voxelShadeCache = new Map<string, VoxelShades>();
function voxelShades(hex: string): VoxelShades {
  let entry = voxelShadeCache.get(hex);
  if (entry) return entry;
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const value = parseInt(clean, 16);
  const r = Number.isFinite(value) ? (value >> 16) & 255 : 220;
  const g = Number.isFinite(value) ? (value >> 8) & 255 : 180;
  const b = Number.isFinite(value) ? value & 255 : 120;
  const [h, s, l] = rgbToHsl(r, g, b);
  const isVeryLight = l > 0.85;
  const isVeryDark = l < 0.24;
  const sh = shiftShadowHue(h, s);
  const shadowSat = s < 0.1 ? s : Math.min(1, s + 0.14);

  const bevelDarkRgb = isVeryLight
    ? hslToRgbTuple(216, Math.min(0.26, s * 0.45 + 0.14), Math.max(0.62, Math.min(0.80, l - 0.16)))
    : isVeryDark
      ? hslToRgbTuple(sh, shadowSat, Math.max(0.03, l - 0.08))
      : hslToRgbTuple(sh, shadowSat, Math.max(0.07, Math.min(0.74, l - 0.17)));

  entry = {
    // Creamy frosted subsurface glow in the plump center of each NeeDoh cube.
    coreGlow: isVeryLight
      ? hslStr(h, s * 0.35, Math.min(0.99, l + 0.08))
      : isVeryDark
        ? hslStr(h, Math.min(1, s + 0.08), l + 0.17)
        : hslStr(h, Math.max(0, s - 0.05), Math.min(0.94, l + 0.15)),
    topMid: isVeryDark ? hslStr(h, Math.min(1, s + 0.04), l + 0.07) : hex,
    // Richer translucent silicone perimeter (icy pearl on white/cream so light cubes stay frosty, never muddy).
    rimRich: isVeryLight
      ? hslStr(216, Math.min(0.22, s * 0.45 + 0.11), Math.max(0.74, Math.min(0.88, l - 0.10)))
      : isVeryDark
        ? hslStr(sh, shadowSat, Math.max(0.04, l - 0.05))
        : hslStr(sh, Math.min(1, s + 0.15), Math.max(0.09, Math.min(0.82, l - 0.11))),
    bevelDark: `rgb(${bevelDarkRgb[0]}, ${bevelDarkRgb[1]}, ${bevelDarkRgb[2]})`,
    bevelDarkRgb,
    wallTop: isVeryLight
      ? hslStr(216, Math.min(0.24, s * 0.5 + 0.13), Math.max(0.64, Math.min(0.82, l - 0.16)))
      : isVeryDark
        ? hslStr(sh, shadowSat, Math.max(0.05, l - 0.05))
        : hslStr(sh, shadowSat, Math.max(0.09, Math.min(0.76, l - 0.14))),
    wallBot: isVeryLight
      ? hslStr(216, Math.min(0.28, s * 0.55 + 0.16), Math.max(0.52, Math.min(0.72, l - 0.26)))
      : isVeryDark
        ? hslStr(sh, shadowSat, Math.max(0.02, l - 0.10))
        : hslStr(sh, shadowSat, Math.max(0.06, Math.min(0.66, l - 0.22))),
    topHighlightAlpha: isVeryDark ? 0.36 : isVeryLight ? 0.85 : 0.62,
    beadAlpha: isVeryDark ? 0.48 : isVeryLight ? 0.72 : 0.64,
  };
  voxelShadeCache.set(hex, entry);
  return entry;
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
// Caps cube size on smaller grids (e.g. 20x20 Easy cutouts) so cubes stay compact & NeeDoh-sized instead of giant bricks.
const MAX_CELL_PX = 14.8;
const ROAD_LEFT_X = 17;
const ROAD_RIGHT_X = 403;
const ROAD_TOP_Y = 17;
const ROAD_BOTTOM_Y = 403;
const ROAD_WIDTH = 13;
const CARD = { x: 1, y: 1, w: 418, h: 418, r: 20, depth: 9 };

export function boardMetrics(size: number): { cell: number; left: number; top: number; used: number } {
  const cell = Math.min(MAX_CELL_PX, GRID_PX / size);
  const used = cell * size;
  const pad = (GRID_PX - used) / 2;
  return { cell, left: GRID_LEFT + pad, top: GRID_TOP + pad, used };
}

/** Maps logical grid/road coordinates (-1..size) so perimeter lane (-1 or size) rides the center of the gravel road. */
function boardAxisToCanvas(coord: number, size: number, gridStart: number, roadLow: number, roadHigh: number): number {
  const { cell, left } = boardMetrics(size);
  const origin = gridStart + (left - GRID_LEFT);
  const firstCenter = origin + 0.5 * cell;
  const lastCenter = origin + (size - 0.5) * cell;
  if (coord < 0) return firstCenter + coord * (firstCenter - roadLow);
  if (coord > size - 1) return lastCenter + (coord - (size - 1)) * (roadHigh - lastCenter);
  return origin + (coord + 0.5) * cell;
}

export function boardPointToCanvas(gx: number, gy: number, size: number): { x: number; y: number } {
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
  const ctx = layer.getContext('2d');
  if (!ctx) return;
  const { cell, left, top } = boardMetrics(size);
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

  ctx.strokeStyle = 'rgba(146, 98, 44, 0.085)';
  ctx.lineWidth = 0.55;
  const startX = left - Math.ceil((left - GRID_LEFT) / cell) * cell;
  for (let gx = startX; gx < GRID_LEFT + GRID_PX; gx += cell) {
    if (gx <= GRID_LEFT + 0.5) continue;
    ctx.beginPath();
    ctx.moveTo(gx, GRID_TOP);
    ctx.lineTo(gx, GRID_TOP + GRID_PX);
    ctx.stroke();
  }
  const startY = top - Math.ceil((top - GRID_TOP) / cell) * cell;
  for (let gy = startY; gy < GRID_TOP + GRID_PX; gy += cell) {
    if (gy <= GRID_TOP + 0.5) continue;
    ctx.beginPath();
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
  return Math.max(1.5, Math.min(Math.min(w, h) * 0.21, 3.6));
}

function tileGap(_cell: number): number {
  return 0;
}

function tileExtrude(cell: number): number {
  return Math.max(1.6, Math.min(3.0, cell * 0.21));
}

function tileLift(cell: number): number {
  return Math.min(1.4, tileExtrude(cell) * 0.45);
}

/**
 * Plump, cheek-to-cheek NeeDoh / Colony-Flow squishy jelly cube:
 * - Zero cell gap (`gap = 0`) with full-cell translucent backing so zero tabletop holes peek between 4 corners
 * - Soft pillowy cube corners (~21% radius — unmistakably a squishy cube, never sharp Lego or round marbles)
 * - Frosted translucent silicone cushion: luminous creamy-pastel top plateau, curved top-left frosted shoulder,
 *   rich jewel-toned bottom-right translucent cushion, and a tiny glossy caustic bead glint
 */
function drawVoxelCubeAt(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  extrude: number,
  vs: VoxelShades,
) {
  const minDim = Math.min(w, h);
  const radius = chicletRadius(w, h);
  const [br, bg, bb] = vs.bevelDarkRgb;

  ctx.save();

  // 1. Compact, softly rounded translucent lower cushion lip (ONLY on exposed bottom cliffs / carried cubes).
  if (extrude > 0.15) {
    const wallY = y + h * 0.45;
    const wallH = h * 0.55 + extrude;
    const wallGrad = ctx.createLinearGradient(0, y + h - 0.5, 0, y + h + extrude);
    wallGrad.addColorStop(0, vs.wallTop);
    wallGrad.addColorStop(1, vs.wallBot);
    ctx.fillStyle = wallGrad;
    rr(ctx, x, wallY, w, wallH, radius);
    ctx.fill();

    if (extrude >= 1.2) {
      const wrapGrad = ctx.createLinearGradient(x, 0, x + w, 0);
      wrapGrad.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
      wrapGrad.addColorStop(0.28, 'rgba(255, 255, 255, 0)');
      wrapGrad.addColorStop(0.72, 'rgba(12, 6, 24, 0)');
      wrapGrad.addColorStop(1, 'rgba(12, 6, 24, 0.18)');
      ctx.fillStyle = wrapGrad;
      rr(ctx, x, wallY, w, wallH, radius);
      ctx.fill();
    }
  }

  // 2. Full-cell tight squishy cushion fill (slight 0.25px bleed keeps touching cubes completely seamless with zero cream holes).
  const pad = 0.12;
  const fx = x - pad;
  const fy = y - pad;
  const fw = w + pad * 2;
  const fh = h + pad * 2;
  const bodyGrad = ctx.createLinearGradient(fx, fy, fx + fw * 0.85, fy + fh);
  bodyGrad.addColorStop(0, vs.coreGlow);
  bodyGrad.addColorStop(0.32, vs.topMid);
  bodyGrad.addColorStop(0.78, vs.topMid);
  bodyGrad.addColorStop(1, vs.rimRich);
  ctx.fillStyle = bodyGrad;
  rr(ctx, fx, fy, fw, fh, radius);
  ctx.fill();

  // 3. Soft translucent NeeDoh pillow shading clipped cleanly inside the rounded cube silhouette.
  ctx.save();
  rr(ctx, fx, fy, fw, fh, radius);
  ctx.clip();

  // 3a. Soft frosted inner cushion rim — smoothly wraps the top-left rounded cube corner (never flat bevel bars).
  const edgeW = Math.max(1.1, minDim * 0.16);
  const rimInset = edgeW * 0.5;
  const innerR = Math.max(1.0, radius - rimInset * 0.45);
  const topLeftRim = ctx.createLinearGradient(fx, fy, fx + fw * 0.78, fy + fh * 0.78);
  topLeftRim.addColorStop(0, `rgba(255, 255, 255, ${(vs.topHighlightAlpha * 0.78).toFixed(2)})`);
  topLeftRim.addColorStop(0.42, `rgba(255, 255, 255, ${(vs.topHighlightAlpha * 0.22).toFixed(2)})`);
  topLeftRim.addColorStop(0.68, 'rgba(255, 255, 255, 0)');
  ctx.strokeStyle = topLeftRim;
  ctx.lineWidth = edgeW;
  rr(ctx, fx + rimInset, fy + rimInset, fw - rimInset * 2, fh - rimInset * 2, innerR);
  ctx.stroke();

  // 3b. Soft jewel-toned bottom-right silicone cushion curve (gives plump 3D pillow tuck between touching cubes).
  const botRightRim = ctx.createLinearGradient(fx + fw * 0.26, fy + fh * 0.26, fx + fw, fy + fh);
  botRightRim.addColorStop(0, `rgba(${br}, ${bg}, ${bb}, 0)`);
  botRightRim.addColorStop(0.55, `rgba(${br}, ${bg}, ${bb}, 0.12)`);
  botRightRim.addColorStop(1, `rgba(${br}, ${bg}, ${bb}, 0.46)`);
  ctx.strokeStyle = botRightRim;
  ctx.lineWidth = edgeW;
  rr(ctx, fx + rimInset * 0.85, fy + rimInset * 0.85, fw - rimInset * 1.7, fh - rimInset * 1.7, innerR);
  ctx.stroke();

  // 3c. Creamy frosted subsurface pillow core in the center-top of the cube (square-ish soft plateau, not a circle!).
  const corePad = Math.max(1.4, minDim * 0.17);
  const coreGrad = ctx.createLinearGradient(fx + corePad, fy + corePad, fx + fw - corePad, fy + fh - corePad);
  coreGrad.addColorStop(0, `rgba(255, 255, 255, ${(vs.topHighlightAlpha * 0.34).toFixed(2)})`);
  coreGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.04)');
  coreGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = coreGrad;
  rr(ctx, fx + corePad, fy + corePad, fw - corePad * 2, fh - corePad * 2, Math.max(0.8, radius * 0.6));
  ctx.fill();

  // 3d. Subtle tiny glossy jelly bead glint in the lower-right caustic corner (clean from afar, squishy up close!).
  if (minDim >= 6) {
    const beadX = fx + fw * 0.78;
    const beadY = fy + fh * 0.77;
    const beadR = Math.max(0.95, minDim * 0.105);
    const bead = ctx.createRadialGradient(beadX, beadY, 0, beadX, beadY, beadR);
    bead.addColorStop(0, `rgba(255, 255, 255, ${(vs.beadAlpha * 0.68).toFixed(2)})`);
    bead.addColorStop(0.55, `rgba(255, 255, 255, ${(vs.beadAlpha * 0.22).toFixed(2)})`);
    bead.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = bead;
    ctx.beginPath();
    ctx.arc(beadX, beadY, beadR, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();

  // 4. Whisper-soft color-matched cushion crease where adjacent cubes press gently together.
  ctx.strokeStyle = `rgba(${br}, ${bg}, ${bb}, 0.24)`;
  ctx.lineWidth = Math.max(0.4, minDim * 0.032);
  rr(ctx, fx + 0.2, fy + 0.2, fw - 0.4, fh - 0.4, radius);
  ctx.stroke();
  ctx.restore();
}

/**
 * Standalone glossy 3D cube fitting strictly inside `(x, y, w, h)` (used for chest-carried cubes & pop particles).
 */
function drawBlockTileAt(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: Shades,
) {
  const extrude = Math.max(1.5, Math.min(4.2, h * 0.24));
  const topH = Math.max(2, h - extrude);
  drawVoxelCubeAt(ctx, x, y, w, topH, extrude, voxelShades(color.base));
}

/** Pre-rendered 3D voxel cubes keyed by color + face + extrude + DPR for single-blit board & carry rendering. */
const chicletCache = new Map<string, HTMLCanvasElement>();
const CHICLET_PAD = 1;
function getBoardCubeSprite(color: Shades, face: number, extrude: number, dpr: number): HTMLCanvasElement {
  const key = `v|${color.base}|${face.toFixed(2)}|${extrude.toFixed(2)}|${dpr}`;
  let sprite = chicletCache.get(key);
  if (!sprite) {
    if (chicletCache.size > 900) chicletCache.clear();
    sprite = document.createElement('canvas');
    sprite.width = Math.ceil((face + CHICLET_PAD * 2) * dpr);
    sprite.height = Math.ceil((face + extrude + CHICLET_PAD * 2) * dpr);
    const sctx = sprite.getContext('2d');
    if (sctx) {
      sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawVoxelCubeAt(sctx, CHICLET_PAD, CHICLET_PAD, face, face, extrude, voxelShades(color.base));
    }
    chicletCache.set(key, sprite);
  }
  return sprite;
}

function drawBoardCubeCached(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  face: number,
  extrude: number,
  color: Shades,
  dpr: number,
) {
  const sprite = getBoardCubeSprite(color, face, extrude, dpr);
  ctx.drawImage(sprite, x - CHICLET_PAD, y - CHICLET_PAD, sprite.width / dpr, sprite.height / dpr);
}

function getChicletSprite(color: Shades, w: number, h: number, dpr: number): HTMLCanvasElement {
  const key = `c|${color.base}|${w.toFixed(2)}|${h.toFixed(2)}|${dpr}`;
  let sprite = chicletCache.get(key);
  if (!sprite) {
    if (chicletCache.size > 900) chicletCache.clear();
    sprite = document.createElement('canvas');
    sprite.width = Math.ceil((w + CHICLET_PAD * 2) * dpr);
    sprite.height = Math.ceil((h + CHICLET_PAD * 2) * dpr);
    const sctx = sprite.getContext('2d');
    if (sctx) {
      sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawBlockTileAt(sctx, CHICLET_PAD, CHICLET_PAD, w, h, color);
    }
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
    [spread, 0.11],
    [spread * 0.55, 0.15],
    [0, 0.24],
  ];
  for (const [grow, alpha] of passes) {
    ctx.fillStyle = `rgba(74, 40, 12, ${alpha})`;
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

/**
 * Resolves the translucent fill opacity for Pollination / Field Cache sealed regions.
 * Production builds always use `SEALED_REGION_DEFAULT_OPACITY` (25%, Version A); DEV builds allow an
 * optional `?devSealAlpha=` query parameter purely for visual comparison captures.
 */
function resolveSealedRegionOpacity(): number {
  if (typeof import.meta.env !== 'undefined' && import.meta.env.DEV && typeof window !== 'undefined') {
    const raw = new URLSearchParams(window.location.search).get('devSealAlpha');
    if (raw !== null) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed) && parsed >= 0.05 && parsed <= 0.9) {
        return parsed;
      }
    }
  }
  return SEALED_REGION_DEFAULT_OPACITY;
}

/**
 * DEV-ONLY visual showcase helper (`?devCoversShowcase=1` on Level 70):
 * Non-destructively previews all three illustrated Midwest covers on the High Trestle Trail Bridge
 * without altering live Level 70. Completely dead-code eliminated in production `vite build`.
 */
function resolveDevCoversShowcase(levelId: number): BoardCover[] | null {
  if (typeof import.meta.env !== 'undefined' && import.meta.env.DEV && typeof window !== 'undefined') {
    if (levelId === 70 && new URLSearchParams(window.location.search).get('devCoversShowcase') === '1') {
      return [
        {
          id: 'dev-showcase-barn-doors',
          mode: 'ANY_COLOR',
          kind: 'barn_doors',
          rect: { r0: 4, c0: 4, r1: 9, c1: 9 },
          requirements: [{ color: 'any', target: 200, remaining: 200 }],
          unlocked: false,
        },
        {
          id: 'dev-showcase-barn-quilt',
          mode: 'MULTI_COLOR',
          kind: 'barn_quilt',
          rect: { r0: 9, c0: 21, r1: 15, c1: 27 },
          requirements: [
            { color: '#e64833', target: 50, remaining: 50 },
            { color: '#3888e8', target: 75, remaining: 75 },
          ],
          unlocked: false,
        },
        {
          id: 'dev-showcase-seed-sack',
          mode: 'SINGLE_COLOR',
          kind: 'seed_sack',
          rect: { r0: 20, c0: 16, r1: 26, c1: 21 },
          requirements: [{ color: '#4d8c40', target: 60, remaining: 60 }],
          brandLabel: DEFAULT_SEED_SACK_BRAND_LABEL,
          unlocked: false,
        },
      ];
    }
  }
  return null;
}

function drawFrostOverlayAt(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  face: number,
  frostHealth: 1 | 2,
  alpha = 1,
) {
  if (alpha <= 0.005) return;
  const inset = Math.max(0.5, face * 0.06);
  const fx = x + inset;
  const fy = y + inset;
  const fw = face - inset * 2;
  const fh = face - inset * 2;
  const fr = Math.max(1.5, fw * 0.22);
  ctx.save();
  ctx.globalAlpha *= alpha;
  if (frostHealth === 2) {
    ctx.fillStyle = 'rgba(218, 244, 255, 0.44)';
    ctx.beginPath();
    ctx.roundRect(fx, fy, fw, fh, fr);
    ctx.fill();
    ctx.strokeStyle = 'rgba(235, 250, 255, 0.92)';
    ctx.lineWidth = Math.max(1.1, face * 0.11);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = Math.max(0.85, face * 0.085);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(fx + fw * 0.2, fy + fh * 0.45);
    ctx.lineTo(fx + fw * 0.45, fy + fh * 0.2);
    ctx.moveTo(fx + fw * 0.52, fy + fh * 0.8);
    ctx.lineTo(fx + fw * 0.8, fy + fh * 0.52);
    ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(218, 244, 255, 0.18)';
    ctx.beginPath();
    ctx.roundRect(fx, fy, fw, fh, fr);
    ctx.fill();
    ctx.strokeStyle = 'rgba(230, 248, 255, 0.65)';
    ctx.lineWidth = Math.max(0.75, face * 0.075);
    ctx.stroke();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(18, 52, 82, 0.72)';
    ctx.lineWidth = Math.max(1.2, face * 0.12);
    ctx.beginPath();
    ctx.moveTo(fx + fw * 0.18, fy + fh * 0.22);
    ctx.lineTo(fx + fw * 0.48, fy + fh * 0.46);
    ctx.lineTo(fx + fw * 0.36, fy + fh * 0.78);
    ctx.moveTo(fx + fw * 0.48, fy + fh * 0.46);
    ctx.lineTo(fx + fw * 0.82, fy + fh * 0.62);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.lineWidth = Math.max(0.7, face * 0.065);
    ctx.beginPath();
    ctx.moveTo(fx + fw * 0.18, fy + fh * 0.22);
    ctx.lineTo(fx + fw * 0.48, fy + fh * 0.46);
    ctx.lineTo(fx + fw * 0.36, fy + fh * 0.78);
    ctx.moveTo(fx + fw * 0.48, fy + fh * 0.46);
    ctx.lineTo(fx + fw * 0.82, fy + fh * 0.62);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBoardKeyAt(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  face: number,
  keyHex: string,
  alpha = 1,
  scale = 1,
) {
  if (alpha <= 0.005) return;
  const cx = x + face * 0.5;
  const cy = y + face * 0.5;
  ctx.save();
  ctx.globalAlpha *= alpha;
  if (Math.abs(scale - 1) > 0.001) {
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.translate(-cx, -cy);
  }
  const pad = Math.max(0.6, face * 0.06);
  const kx = x + pad;
  const ky = y + pad;
  const kw = face - pad * 2;
  const kh = face - pad * 2;
  const kr = Math.max(2.2, kw * 0.28);
  ctx.shadowColor = 'rgba(255, 245, 190, 0.55)';
  ctx.shadowBlur = Math.max(3, face * 0.25);
  ctx.fillStyle = '#18111f';
  ctx.beginPath();
  ctx.roundRect(kx, ky, kw, kh, kr);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255, 247, 214, 0.92)';
  ctx.lineWidth = Math.max(1.1, face * 0.09);
  ctx.stroke();
  ctx.strokeStyle = keyHex;
  ctx.lineWidth = Math.max(0.7, face * 0.055);
  ctx.beginPath();
  ctx.roundRect(kx + 1, ky + 1, Math.max(2, kw - 2), Math.max(2, kh - 2), Math.max(1.5, kr - 1));
  ctx.stroke();

  const s = Math.max(5.5, face * 0.72);
  ctx.translate(cx, cy);
  ctx.rotate(-0.42);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.strokeStyle = '#1e1624';
  ctx.lineWidth = Math.max(2.2, s * 0.34);
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.14);
  ctx.lineTo(0, s * 0.58);
  ctx.moveTo(0, s * 0.26);
  ctx.lineTo(s * 0.3, s * 0.26);
  ctx.moveTo(0, s * 0.48);
  ctx.lineTo(s * 0.24, s * 0.48);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -s * 0.32, s * 0.3, 0, Math.PI * 2);
  ctx.fillStyle = '#1e1624';
  ctx.fill();

  ctx.strokeStyle = keyHex;
  ctx.lineWidth = Math.max(1.3, s * 0.19);
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.14);
  ctx.lineTo(0, s * 0.56);
  ctx.moveTo(0, s * 0.26);
  ctx.lineTo(s * 0.28, s * 0.26);
  ctx.moveTo(0, s * 0.48);
  ctx.lineTo(s * 0.22, s * 0.48);
  ctx.stroke();

  ctx.fillStyle = keyHex;
  ctx.beginPath();
  ctx.arc(0, -s * 0.32, s * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1e1624';
  ctx.beginPath();
  ctx.arc(0, -s * 0.32, s * 0.09, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.beginPath();
  ctx.arc(-s * 0.08, -s * 0.4, Math.max(0.8, s * 0.055), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawFlowerMarkerAt(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  face: number,
  alpha = 1,
  scale = 1,
) {
  if (alpha <= 0.005) return;
  const cx = x + face * 0.5;
  const cy = y + face * 0.48;
  ctx.save();
  ctx.globalAlpha *= alpha;
  if (Math.abs(scale - 1) > 0.001) {
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.translate(-cx, -cy);
  }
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
  ctx.restore();
}

function drawHiddenTileCoverAt(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  face: number,
  tileExt: number,
  dpr: number,
  alpha = 1,
) {
  if (alpha <= 0.005) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  drawBoardCubeCached(ctx, x, y, face, tileExt, shades(HIDDEN_STEADY_HEX), dpr);
  ctx.font = `800 ${Math.max(6.2, face * 0.6)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = 'rgba(66, 36, 14, 0.92)';
  ctx.lineWidth = Math.max(1.0, face * 0.12);
  ctx.strokeText('?', x + face / 2, y + face * 0.48);
  ctx.fillStyle = '#ffffff';
  ctx.fillText('?', x + face / 2, y + face * 0.48);
  ctx.restore();
}

/**
 * Cohesive, restrained sealed-region overlay for Pollination seals & Field Caches:
 * - Warm translucent fill strictly over the actual sealed cells (preserving recognizable mosaic artwork).
 * - Thin, clearly defined wooden / twine perimeter traced along the exact cell-contour edges.
 * - Single recognizable central lock/seal medallion per coherent region (zero per-cube brown hatch clutter).
 */
function drawSealedRegionOverlay(
  ctx: CanvasRenderingContext2D,
  region: SealedRegionGeometry,
  size: number,
  fillOpacity: number,
  alpha = 1,
  scale = 1,
) {
  if (alpha <= 0.005 || region.cells.length === 0) return;
  const { cell, left, top } = boardMetrics(size);
  const lift = tileLift(cell);
  const pivotX = left + (region.meanCol + 0.5) * cell;
  const pivotY = top + (region.meanRow + 0.5) * cell - lift;

  ctx.save();
  ctx.globalAlpha *= alpha;
  if (Math.abs(scale - 1) > 0.0005) {
    ctx.translate(pivotX, pivotY);
    ctx.scale(scale, scale);
    ctx.translate(-pivotX, -pivotY);
  }

  // 1. Unified warm translucent fill covering strictly the exact sealed cells (zero oversized bounding box).
  ctx.beginPath();
  for (const pt of region.cells) {
    ctx.rect(left + pt.c * cell - 0.12, top + pt.r * cell - lift - 0.12, cell + 0.24, cell + 0.24);
  }
  ctx.fillStyle = `rgba(136, 74, 22, ${fillOpacity.toFixed(3)})`;
  ctx.fill();

  // 2. Crisp wooden / twine perimeter strictly following the region's outer cell-edge contour.
  const tracePerimeter = (insetPx = 0) => {
    ctx.beginPath();
    for (const edge of region.perimeterEdges) {
      const x0 = left + edge.c * cell;
      const y0 = top + edge.r * cell - lift;
      const x1 = x0 + cell;
      const y1 = y0 + cell;
      if (edge.side === 'top') {
        ctx.moveTo(x0, y0 + insetPx);
        ctx.lineTo(x1, y0 + insetPx);
      } else if (edge.side === 'bottom') {
        ctx.moveTo(x0, y1 - insetPx);
        ctx.lineTo(x1, y1 - insetPx);
      } else if (edge.side === 'left') {
        ctx.moveTo(x0 + insetPx, y0);
        ctx.lineTo(x0 + insetPx, y1);
      } else {
        ctx.moveTo(x1 - insetPx, y0);
        ctx.lineTo(x1 - insetPx, y1);
      }
    }
  };

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Subtle warm inner glass highlight right inside the perimeter edge
  tracePerimeter(1.15);
  ctx.strokeStyle = `rgba(255, 244, 212, ${Math.min(0.46, 0.18 + fillOpacity * 0.55).toFixed(2)})`;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // Dark cedar/walnut outer border for crisp separation on small 360px mobile screens
  tracePerimeter(0);
  ctx.strokeStyle = '#5a2e10';
  ctx.lineWidth = Math.max(2.3, cell * 0.21);
  ctx.stroke();

  // Warm twine-wood mid stroke
  tracePerimeter(0);
  ctx.strokeStyle = '#dfa154';
  ctx.lineWidth = Math.max(1.25, cell * 0.115);
  ctx.stroke();

  // Subtle stitched twine highlight dash
  ctx.save();
  tracePerimeter(0);
  ctx.strokeStyle = 'rgba(255, 247, 224, 0.78)';
  ctx.lineWidth = 0.75;
  ctx.setLineDash([2.8, 3.2]);
  ctx.stroke();
  ctx.restore();

  // 3. One recognizable central lock / seal medallion per coherent region.
  if (region.cells.length >= 4) {
    const cx = left + (region.centroidCell.c + 0.5) * cell;
    const cy = top + (region.centroidCell.r + 0.5) * cell - lift;
    const r = Math.max(10.5, Math.min(15.5, cell * 1.25));

    // Soft grounded shadow beneath the medallion
    ctx.save();
    ctx.shadowColor = 'rgba(46, 22, 6, 0.38)';
    ctx.shadowBlur = 5;
    ctx.shadowOffsetY = 2;
    ctx.fillStyle = '#5a2e10';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Warm cream postal-seal face with thin cedar rim
    ctx.fillStyle = '#fff8e7';
    ctx.beginPath();
    ctx.arc(cx, cy, r - 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = region.hasFieldCache ? '#c97b28' : '#d89a52';
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 2.6, 0, Math.PI * 2);
    ctx.stroke();

    // Crisp central padlock icon
    const ls = r * 0.58;
    const lockTop = cy - ls * 0.08;
    const lockW = ls * 1.28;
    const lockH = ls * 1.02;
    const lockX = cx - lockW * 0.5;
    const shackleR = ls * 0.36;

    // Padlock shackle
    ctx.strokeStyle = '#5a2e10';
    ctx.lineWidth = Math.max(2.0, r * 0.18);
    ctx.beginPath();
    ctx.arc(cx, lockTop - ls * 0.04, shackleR, Math.PI, 0, false);
    ctx.stroke();
    ctx.strokeStyle = '#f3d299';
    ctx.lineWidth = Math.max(0.9, r * 0.07);
    ctx.beginPath();
    ctx.arc(cx, lockTop - ls * 0.04, shackleR, Math.PI, 0, false);
    ctx.stroke();

    // Padlock body
    ctx.fillStyle = region.hasFieldCache ? '#e59a24' : '#d98c2b';
    ctx.strokeStyle = '#5a2e10';
    ctx.lineWidth = Math.max(1.2, r * 0.1);
    rr(ctx, lockX, lockTop, lockW, lockH, Math.max(1.8, r * 0.16));
    ctx.fill();
    ctx.stroke();

    // Keyhole silhouette inside lock body
    ctx.fillStyle = '#47220a';
    ctx.beginPath();
    ctx.arc(cx, lockTop + lockH * 0.42, Math.max(1.2, ls * 0.14), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(cx - ls * 0.06, lockTop + lockH * 0.46, ls * 0.12, lockH * 0.3);

    // Subtle visual distinction: Field Cache regions carry a tiny warm blossom crest at the top rim
    if (region.hasFieldCache) {
      const fx = cx;
      const fy = cy - r + 1.2;
      const fr = Math.max(2.1, r * 0.17);
      ctx.fillStyle = '#fff5ce';
      ctx.strokeStyle = '#5a2e10';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      for (let p = 0; p < 5; p += 1) {
        const a = p * Math.PI * 0.4 - Math.PI * 0.5;
        const px = fx + Math.cos(a) * fr * 0.85;
        const py = fy + Math.sin(a) * fr * 0.85;
        ctx.moveTo(px + fr * 0.65, py);
        ctx.arc(px, py, fr * 0.65, 0, Math.PI * 2);
      }
      ctx.stroke();
      ctx.fill();
      ctx.fillStyle = '#ed940d';
      ctx.beginPath();
      ctx.arc(fx, fy, fr * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

function drawTileLayer(
  layer: HTMLCanvasElement,
  board: Tile[][],
  palette: Record<number, string>,
  showAccessible: boolean,
  dpr = SCALE,
  options?: {
    mode?: 'steady' | 'base_reveal';
    sealedRegions?: SealedRegionGeometry[];
    sealOpacity?: number;
    boardCovers?: ReadonlyArray<BoardCover>;
    suppressPollinationSeal?: boolean;
  },
) {
  const ctx = layer.getContext('2d');
  if (!ctx) return;
  const mode = options?.mode ?? 'steady';
  const isBaseReveal = mode === 'base_reveal';
  const revealStage: MechanicRevealStage = isBaseReveal ? 'hold' : 'complete';
  const size = board.length;
  const { cell, left, top } = boardMetrics(size);
  const gap = tileGap(cell);
  const face = cell - gap * 2;
  const extrude = tileExtrude(cell);
  const seamExtrude = 0;
  const lift = tileLift(cell);
  const radius = chicletRadius(face, face);
  syncCanvasDpr(layer, dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

  // 1. Soft grounded ambient shadow cast gently beneath each cube's cushion footprint.
  const shadowRects: Array<{ x: number; y: number; w: number; h: number; r: number }> = [];
  board.forEach((row, r) =>
    row.forEach((tile, c) => {
      if (tile.state === 'EMPTY') return;
      const bottomExposed = r === size - 1 || board[r + 1][c].state === 'EMPTY';
      shadowRects.push({
        x: left + c * cell + gap,
        y: top + r * cell + gap - lift + (bottomExposed ? extrude : 0.4),
        w: face,
        h: face,
        r: radius,
      });
    }),
  );
  fillSoftShadow(
    ctx,
    shadowRects,
    Math.min(1.0, cell * 0.055),
    Math.min(2.2, cell * 0.12),
    Math.min(1.9, cell * 0.11),
  );

  // 1b. Seal tiny 4-way corner pinpricks where 2x2 solid cubes press together so zero tabletop peeks through,
  //     strictly respecting Category-B hidden-information protection (never leaks hidden colorId).
  const sealR = Math.max(1.5, radius * 0.95);
  for (let r = 0; r < size - 1; r += 1) {
    for (let c = 0; c < size - 1; c += 1) {
      const t00 = board[r][c];
      if (
        t00.state === 'EMPTY' ||
        board[r][c + 1].state === 'EMPTY' ||
        board[r + 1][c].state === 'EMPTY' ||
        board[r + 1][c + 1].state === 'EMPTY'
      ) {
        continue;
      }
      const hex = resolveVisibleCubeBaseHex(t00, palette, revealStage);
      ctx.fillStyle = voxelShades(hex).bevelDark;
      ctx.fillRect(left + (c + 1) * cell - sealR, top + (r + 1) * cell - lift - sealR, sealR * 2, sealR * 2);
    }
  }

  // 2. Render squishy NeeDoh cubes in strict top-to-bottom order.
  //    - Category A (`isSealed` without `isHidden`, frost, keys, flowers): renders original mosaic artwork cleanly.
  //    - Category B (`isHidden`): renders neutral parchment placeholder during base_reveal, opaque `?` in steady state.
  board.forEach((row, r) =>
    row.forEach((tile, c) => {
      if (tile.state === 'EMPTY') return;
      const x = left + c * cell + gap;
      const y = top + r * cell + gap - lift;
      const bottomExposed = r === size - 1 || board[r + 1][c].state === 'EMPTY';
      const tileExt = bottomExposed ? extrude : seamExtrude;

      if (tile.isHidden) {
        if (isBaseReveal) {
          drawBoardCubeCached(ctx, x, y, face, tileExt, shades(resolveVisibleCubeBaseHex(tile, palette, 'hold')), dpr);
        } else {
          drawHiddenTileCoverAt(ctx, x, y, face, tileExt, dpr, 1);
        }
        return;
      }

      const baseHex = resolveVisibleCubeBaseHex(tile, palette, revealStage);
      drawBoardCubeCached(ctx, x, y, face, tileExt, shades(baseHex), dpr);

      if (isBaseReveal) return;

      // Steady-state per-tile overlays (frost glaze, board keys, pollination flowers, accessible indicator).
      if (tile.frostHealth === 2 || tile.frostHealth === 1) {
        drawFrostOverlayAt(ctx, x, y, face, tile.frostHealth, 1);
      }
      if (tile.keyHex) {
        drawBoardKeyAt(ctx, x, y, face, tile.keyHex, 1, 1);
        return;
      }
      if (tile.pollen) {
        drawFlowerMarkerAt(ctx, x, y, face, 1, 1);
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

  // 3. Steady-state cohesive sealed-region overlay + illustrated Midwest Board Covers.
  if (!isBaseReveal) {
    const regions = options?.suppressPollinationSeal
      ? []
      : (options?.sealedRegions ?? computeSealedRegions(board, false));
    const fillOpacity = options?.sealOpacity ?? resolveSealedRegionOpacity();
    for (const region of regions) {
      drawSealedRegionOverlay(ctx, region, size, fillOpacity, 1, 1);
    }
    // Re-assert any Category-B hidden tile that overlaps a sealed region so secret colors stay 100% opaque.
    if (regions.length > 0) {
      for (const region of regions) {
        for (const pt of region.cells) {
          const tile = board[pt.r]?.[pt.c];
          if (!tile || tile.state === 'EMPTY' || !tile.isHidden) continue;
          const x = left + pt.c * cell + gap;
          const y = top + pt.r * cell + gap - lift;
          const bottomExposed = pt.r === size - 1 || board[pt.r + 1][pt.c].state === 'EMPTY';
          drawHiddenTileCoverAt(ctx, x, y, face, bottomExposed ? extrude : seamExtrude, dpr, 1);
        }
      }
    }
    // Unified Midwest Board Covers (Barn Doors, Burlap Seed Sacks, Dual-Color Barn Quilts)
    if (options?.boardCovers?.length) {
      for (const cover of options.boardCovers) {
        if (cover.unlocked) continue;
        drawBoardCover(ctx, cover, left, top, cell, lift);
      }
    }
  }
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

/** Tight corner-rounding radius (in grid steps) applied strictly at 90-degree path turns. */
const ROUTE_CORNER_RADIUS = 0.36;

/**
 * Pure renderer-level waypoint sampler for an authoritative engine route (`collector.path`).
 * Straight perimeter-road and off-road runs stay 100% locked onto grid/road centerlines,
 * while genuine 90-degree turns curve cleanly inside +/-0.36 steps of the turn waypoint
 * (restored from commit `06ff335`, replacing the 5-waypoint box-prefilter B-spline that cut corners).
 */
export function sampleAuthoritativeRoutePoint(
  path: readonly Point[],
  progressAt: number,
  size: number,
): { x: number; y: number; tx: number; ty: number } {
  const maxS = path.length - 1;
  if (maxS < 1) {
    const pt = path[0] ? boardPointToCanvas(path[0].x, path[0].y, size) : { x: CANVAS_W * 0.5, y: ROAD_BOTTOM_Y };
    return { x: pt.x, y: pt.y, tx: 0, ty: -1 };
  }
  const s = Math.max(0, Math.min(maxS, progressAt));
  const wp = (index: number) => {
    const pt = path[Math.max(0, Math.min(maxS, index))];
    return boardPointToCanvas(pt.x, pt.y, size);
  };

  const nearK = Math.round(s);
  if (nearK >= 1 && nearK <= maxS - 1 && Math.abs(s - nearK) < ROUTE_CORNER_RADIUS) {
    const dx1 = path[nearK].x - path[nearK - 1].x;
    const dy1 = path[nearK].y - path[nearK - 1].y;
    const dx2 = path[nearK + 1].x - path[nearK].x;
    const dy2 = path[nearK + 1].y - path[nearK].y;
    if (dx1 !== dx2 || dy1 !== dy2) {
      const pPrev = wp(nearK - 1);
      const pCorner = wp(nearK);
      const pNext = wp(nearK + 1);
      const ax = pPrev.x + (pCorner.x - pPrev.x) * (1 - ROUTE_CORNER_RADIUS);
      const ay = pPrev.y + (pCorner.y - pPrev.y) * (1 - ROUTE_CORNER_RADIUS);
      const cx = pCorner.x + (pNext.x - pCorner.x) * ROUTE_CORNER_RADIUS;
      const cy = pCorner.y + (pNext.y - pCorner.y) * ROUTE_CORNER_RADIUS;
      const u = (s - (nearK - ROUTE_CORNER_RADIUS)) / (2 * ROUTE_CORNER_RADIUS);
      const om = 1 - u;
      const x = om * om * ax + 2 * om * u * pCorner.x + u * u * cx;
      const y = om * om * ay + 2 * om * u * pCorner.y + u * u * cy;
      const tx = 2 * om * (pCorner.x - ax) + 2 * u * (cx - pCorner.x);
      const ty = 2 * om * (pCorner.y - ay) + 2 * u * (cy - pCorner.y);
      return { x, y, tx, ty };
    }
  }

  const seg = Math.min(Math.floor(s), maxS - 1);
  const frac = s - seg;
  const p0 = wp(seg);
  const p1 = wp(seg + 1);
  return {
    x: p0.x + (p1.x - p0.x) * frac,
    y: p0.y + (p1.y - p0.y) * frac,
    tx: p1.x - p0.x,
    ty: p1.y - p0.y,
  };
}

/**
 * Evaluates a raccoon's grounded walk faithfully along the authoritative `collector.path`:
 * - Follows exact perimeter road waypoints and orthogonal off-road collection segments with tight
 *   quadratic corner arcs (`+/-0.36` steps) that never skip waypoints or cut across occupied cubes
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
  const { left, top } = boardMetrics(size);
  const cubeX = left + (collector.target.x + 0.5) * cell;
  const cubeTopY = top + (collector.target.y + 0.41) * cell;

  if (path.length < 2) {
    const pt = path[0] ? boardPointToCanvas(path[0].x, path[0].y, size) : { x: hive.x, y: hive.entranceY };
    return { x: pt.x, y: pt.y, tx: 0, ty: -1, fromHive: 0, distFromTile: 1, scaleMult: 1, alpha: 1, cubeX, cubeTopY };
  }

  const maxS = path.length - 1;
  // Hold back from the tile so the raccoon reaches it with its head instead of standing on it.
  const tileEnd = collector.phase === 'outbound' ? maxS : 0;
  const nearTile = collector.phase === 'outbound' ? maxS - 1 : 1;
  const a = boardPointToCanvas(path[tileEnd].x, path[tileEnd].y, size);
  const b = boardPointToCanvas(path[nearTile].x, path[nearTile].y, size);
  const reachS = Math.min(maxS * 0.35, reachPx / Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)));
  const clamped = Math.max(0, Math.min(maxS, progressAt));
  const s = collector.phase === 'outbound' ? Math.min(clamped, maxS - reachS) : Math.max(clamped, reachS);

  const sampled = sampleAuthoritativeRoutePoint(path, s, size);
  const bx = sampled.x;
  const by = sampled.y;
  let tx = sampled.tx;
  let ty = sampled.ty;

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
  /** Number of horizontal animation frames in the sprite strip (defaults to `RACCOON_WALK_FRAMES = 4`). */
  frames?: number;
  k: number;
  /** Stitched vest center row (frame px). */
  vestCy: number;
  /** Horizontal offset of the untinted face region from frame center (frame px). */
  faceCxOffset?: number;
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
/** 8-frame 3/4 upright bipedal chest-carry sprite (256x256 frames, alternating 2-bone legs, chest arms). */
const RACCOON_UPRIGHT_LAYOUT: RaccoonSheetLayout = {
  frame: 256,
  frames: 8,
  k: 1.6,
  vestCy: 138,
  faceCxOffset: 20,
  faceCy: 68,
};
/** Carry frames are drawn this much larger than walk frames for identical head/torso scale. */
const RACCOON_CARRY_DRAW_SCALE = CARRY_WALK_EQUIV / RACCOON_FRAME_SIZE;

type RaccoonSheetKind = 'walk' | 'carry' | 'upright' | 'uprightPaw';

let raccoonSheetImg: HTMLImageElement | null = null;
let raccoonCarryImg: HTMLImageElement | null = null;
let raccoonCarryBlockMask: HTMLImageElement | null = null;
let raccoonUprightImg: HTMLImageElement | null = null;
let raccoonUprightPawImg: HTMLImageElement | null = null;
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
  loadRaccoonSprite('raccoon-carry-upright.png', (img) => {
    raccoonUprightImg = img;
  });
  loadRaccoonSprite('raccoon-carry-upright-paw.png', (img) => {
    raccoonUprightPawImg = img;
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
  const g = out.getContext('2d');
  if (!g) return source;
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
  const sheet =
    kind === 'upright'
      ? raccoonUprightImg
      : kind === 'uprightPaw'
        ? raccoonUprightPawImg
        : kind === 'carry'
          ? raccoonCarryImg
          : raccoonSheetImg;
  const blockMask = kind === 'carry' ? raccoonCarryBlockMask : null;
  if (!sheet || (kind === 'carry' && !blockMask)) return null;
  const key = `${kind}:${profile.hex}`;
  const cached = tintedRaccoonCache.get(key);
  if (cached) return cached;
  if (tintedRaccoonCache.size > 256) tintedRaccoonCache.clear();

  const layout =
    kind === 'upright' || kind === 'uprightPaw'
      ? RACCOON_UPRIGHT_LAYOUT
      : kind === 'carry'
        ? RACCOON_CARRY_LAYOUT
        : RACCOON_WALK_LAYOUT;
  const { frame, k } = layout;
  const frameCount = layout.frames ?? RACCOON_WALK_FRAMES;
  const SW = frame * frameCount;
  const SH = frame;
  const canvas = document.createElement('canvas');
  canvas.width = SW;
  canvas.height = SH;
  const g = canvas.getContext('2d');
  if (!g) return null;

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
    const rg = rimCanvas.getContext('2d');
    if (rg) {
      rg.drawImage(sheet, 0, 0, SW, SH);
      rg.globalCompositeOperation = 'destination-out';
      rg.drawImage(sheet, 2.2 * k, 2.6 * k, SW, SH);
      rg.globalCompositeOperation = 'source-in';
      rg.fillStyle = mixHex(profile.hex, 255, 0.78);
      rg.fillRect(0, 0, SW, SH);

      g.globalCompositeOperation = 'screen';
      g.globalAlpha = 0.56;
      g.drawImage(rimCanvas, 0, 0);
    }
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
  if (!profile.isVeryDark && kind !== 'uprightPaw') {
    const vestCanvas = document.createElement('canvas');
    vestCanvas.width = SW;
    vestCanvas.height = SH;
    const vg = vestCanvas.getContext('2d');
    if (vg) {
      for (let i = 0; i < frameCount; i += 1) {
        const fx = i * frame + cx + (kind === 'upright' ? 12 : 0);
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
  }

  // 3. Re-sharpen dark sculpt crevices, vest stitching, and ringed tail stripes via soft overlay.
  g.globalCompositeOperation = 'overlay';
  g.globalAlpha = isWhiteOrCream ? 0.38 : 0.34;
  g.drawImage(sheet, 0, 0, SW, SH);

  // 4. Preserve natural dark bandit mask, glossy eyes, dark nose, and crisp white eye-mask arcs.
  if (kind !== 'uprightPaw') {
    const faceCanvas = document.createElement('canvas');
    faceCanvas.width = SW;
    faceCanvas.height = SH;
    const fg = faceCanvas.getContext('2d');
    if (fg) {
      const faceCxOff = layout.faceCxOffset ?? 0;
      for (let i = 0; i < frameCount; i += 1) {
        fg.save();
        fg.translate(i * frame + cx + faceCxOff, layout.faceCy);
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
    }
  }

  // 5. Carry sheet only: repaint the held clay block in vivid candy tile color (after the face pass on purpose).
  if (blockMask && layout.block) {
    const s = profile.shades;
    // Raw block clay averages ~67% grey; multiplying by 0.75 re-centers it on neutral 50% so the soft-light
    // pass below keeps the sculpted shading without washing the tile color out.
    const shading = document.createElement('canvas');
    shading.width = SW;
    shading.height = SH;
    const sg = shading.getContext('2d');
    const blockCanvas = document.createElement('canvas');
    blockCanvas.width = SW;
    blockCanvas.height = SH;
    const bg = blockCanvas.getContext('2d');
    if (sg && bg) {
      sg.drawImage(sheet, 0, 0, SW, SH);
      sg.globalCompositeOperation = 'multiply';
      sg.fillStyle = '#bfbfbf';
      sg.fillRect(0, 0, SW, SH);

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
  }

  // 6. Mask cleanly back to the exact anti-aliased sprite alpha silhouette.
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(sheet, 0, 0, SW, SH);
  g.globalCompositeOperation = 'source-over';

  // 7. Crisp subtle warm-dark rim keeps white, cream, and bright yellow raccoons popping on the cream board.
  const finalSheet =
    kind === 'uprightPaw'
      ? canvas
      : isWhiteOrCream
        ? addSubtleEdgeRim(canvas, 'rgba(54, 30, 12, 0.72)', 2.4 * k)
        : lum > 0.66
          ? addSubtleEdgeRim(canvas, 'rgba(58, 32, 12, 0.56)', 2.0 * k)
          : canvas;

  tintedRaccoonCache.set(key, finalSheet);
  return finalSheet;
}

function getRaccoonShadowSprite(): HTMLCanvasElement | null {
  if (raccoonShadowSprite) return raccoonShadowSprite;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const g = canvas.getContext('2d');
  if (!g) return null;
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
  allowEarTailLife = true,
  allowSecondaryGlow = true,
) {
  const tau = Math.PI * 2;
  const phase = ((stride % tau) + tau) % tau;
  const frame = Math.floor(phase / (tau / RACCOON_WALK_FRAMES)) % RACCOON_WALK_FRAMES;
  const uprightSheet = carry ? getTintedRaccoonSheet(profile, 'upright') : null;
  const carrySheet = carry && !uprightSheet ? getTintedRaccoonSheet(profile, 'carry') : null;
  const earTailHarmonic = allowEarTailLife ? Math.sin(stride * 2) * 0.026 : 0;
  // Soothing ±7° (0.122 rad) waddle rock synced to the walk cycle; upright carriers rock cheerfully on two legs.
  const waddleSin = Math.sin(stride);
  const waddle = waddleSin * (uprightSheet ? 0.175 : carrySheet ? 0.166 : 0.122) + earTailHarmonic;
  const perpX = -Math.sin(heading);
  const perpY = Math.cos(heading);
  const swayPx = waddleSin * sizePx * (carrySheet ? 0.03 : 0.024);
  const rx = uprightSheet ? x : x + perpX * swayPx;
  const ry = uprightSheet ? y : y + perpY * swayPx;
  const spriteAngle = heading + Math.PI * 0.5 + waddle;
  const shadowSprite = getRaccoonShadowSprite();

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

  // Upright two-legged returning raccoon: stands upright on two alternating legs with realistic 2-bone stride,
  // flips left/right toward its walking direction / picnic basket, and hugs a glossy 3D cube at chest height!
  if (uprightSheet) {
    const uprightFrames = RACCOON_UPRIGHT_LAYOUT.frames ?? RACCOON_WALK_FRAMES;
    // Match the 8-frame bipedal stride length (~0.57 * sizePx per full 2-step cycle) so feet stay planted with zero slip.
    const uprightPhase = (((stride * 0.95) % tau) + tau) % tau;
    const uprightFrame = Math.floor(uprightPhase / (tau / uprightFrames)) % uprightFrames;
    const frameTheta = (uprightFrame / uprightFrames) * tau;
    const gentleSway = Math.sin(uprightPhase) * 0.052 + earTailHarmonic * 0.7;
    const faceLeft =
      Math.cos(heading) < -0.15 || (Math.abs(Math.cos(heading)) <= 0.15 && rx > CANVAS_W * 0.5);
    // 1.08x matches the crawling raccoon's exact head, vest, and body scale 1:1.
    const uw = sizePx * 1.08 * squashX;
    const uh = sizePx * 1.08 * squashY;
    const uf = RACCOON_UPRIGHT_LAYOUT.frame;
    const uprightPawSheet = getTintedRaccoonSheet(profile, 'uprightPaw');
    // Keep ears cleanly unclipped on the top road while centering feet neatly on the rail everywhere else.
    const anchorY = Math.max(uh * 0.49, ry - sizePx * 0.08);

    // 1. Compact grounded shadow locked right beneath the soles of its two striding feet.
    if (shadowSprite) {
      ctx.save();
      ctx.translate(rx, anchorY + uh * 0.44);
      ctx.drawImage(shadowSprite, -sizePx * 0.36, -sizePx * 0.15, sizePx * 0.72, sizePx * 0.3);
      ctx.restore();
    }

    // 2. Upright bipedal raccoon + bright glossy 3D cube hugged snugly against its chest between both paws.
    ctx.save();
    ctx.translate(rx, anchorY + hopLiftY);
    ctx.rotate(gentleSway * (faceLeft ? -1 : 1));
    ctx.save();
    if (faceLeft) ctx.scale(-1, 1);
    ctx.drawImage(uprightSheet, uprightFrame * uf, 0, uf, uf, -uw * 0.5, -uh * 0.5, uw, uh);
    ctx.restore();

    // Draw the exact glossy 3D game chiclet cradled at chest height right between the two clay paws.
    const scaleRatio = sizePx / baseSizePx;
    const grabTileScale =
      grabPop > 0.001 ? 0.72 + 0.28 * (1 - grabPop) + Math.sin((1 - grabPop) * Math.PI) * 0.16 : 1;
    const baseChestBlock = Math.max(uw * 0.22, Math.min(uw * 0.26, tileFacePx * 0.88 * scaleRatio));
    const blockPx = baseChestBlock * grabTileScale;
    // Sync cube vertical bob to the exact torso bounce baked into the 8-frame sprite sheet (+3.8px * cos(2*theta) / 256).
    const torsoBobNorm = (Math.cos(frameTheta * 2) * 3.8) / uf;
    const cubeCx = (faceLeft ? -1 : 1) * uw * 0.164;
    const cubeCy = uh * (0.078 + torsoBobNorm);
    const blockR = chicletRadius(blockPx, blockPx);

    // Subtle crisp outline halo so even same-color cubes pop cleanly against the stitched chest vest.
    if (allowSecondaryGlow) {
      ctx.fillStyle = hexToRgba(profile.hex, 0.22);
      rr(ctx, cubeCx - blockPx * 0.5 - 2.3, cubeCy - blockPx * 0.5 - 2.1, blockPx + 4.6, blockPx + 4.6, blockR + 2.3);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(34, 18, 8, 0.36)';
    rr(ctx, cubeCx - blockPx * 0.5 - 1.1, cubeCy - blockPx * 0.5 - 0.9, blockPx + 2.2, blockPx + 2.2, blockR + 1.1);
    ctx.fill();
    drawChicletCached(ctx, cubeCx - blockPx * 0.5, cubeCy - blockPx * 0.5, blockPx, blockPx, profile.shades, dpr);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.62)';
    ctx.lineWidth = 0.95;
    rr(ctx, cubeCx - blockPx * 0.5 + 0.5, cubeCy - blockPx * 0.5 + 0.5, blockPx - 1, blockPx - 1, Math.max(1, blockR - 0.5));
    ctx.stroke();

    // 3. Draw the raccoon's sculpted gripping fingers right OVER the left & right cube edges so it physically hugs it!
    if (uprightPawSheet) {
      ctx.save();
      if (faceLeft) ctx.scale(-1, 1);
      ctx.drawImage(uprightPawSheet, uprightFrame * uf, 0, uf, uf, -uw * 0.5, -uh * 0.5, uw, uh);
      ctx.restore();
    }
    ctx.restore();
    return;
  }

  // Plumper/wider toy silhouette (+14% wider across the torso).
  const drawW = sizePx * 1.14 * squashX;
  const drawH = sizePx * squashY;

  // 1. Soft grounded drop shadow directly underneath, offset slightly down-right (reaching under the held tile).
  const shadowLead = carrySheet ? sizePx * 0.06 : 0;
  if (shadowSprite) {
    ctx.save();
    ctx.translate(
      rx + sizePx * 0.045 + Math.cos(heading) * shadowLead,
      ry + sizePx * 0.08 + Math.sin(heading) * shadowLead,
    );
    ctx.rotate(heading + Math.PI * 0.5);
    const shadowW = sizePx * 0.66;
    const shadowH = sizePx * (carrySheet ? 1.04 : 0.92);
    ctx.drawImage(shadowSprite, -shadowW * 0.5, -shadowH * 0.5, shadowW, shadowH);
    ctx.restore();
  }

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

/**
 * Calm amber inner rim cue when holding slots are nearly full (never aggressive red flashing).
 * Preserved independently after removing the animated perimeter progress border.
 */
function drawSlotTensionBorder(
  ctx: CanvasRenderingContext2D,
  slotTension: boolean,
): void {
  if (!slotTension) return;
  const bx = CARD.x + 5.5;
  const by = CARD.y + 5.5;
  const bw = CARD.w - 11;
  const bh = CARD.h - 11;
  const br = 15;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.30)';
  ctx.lineWidth = 3.2;
  rr(ctx, bx + 2.5, by + 2.5, bw - 5, bh - 5, Math.max(8, br - 2.5));
  ctx.stroke();
  ctx.restore();
}

interface RaccoonWalkState {
  angle: number;
  phase: 'outbound' | 'returning';
  /** Trot cycle phase, advanced by distance walked so paws stop when the raccoon stops. */
  stride: number;
  /** 1 -> 0 over ~140ms for a snappy squash-and-stretch grab hop on tile pickup. */
  grabPop: number;
  lastX: number;
  lastY: number;
  /** Tracks whether the subtle emergence dust puff was spawned for this collector. */
  emergeDustDone: boolean;
}

interface BasketPulseState {
  bounce: number;
}

/** Dev-only diagnostic overlay drawing authoritative routes, road exits, reserved cubes, and inspected raccoon state. */
function drawDevRoutingOverlay(
  ctx: CanvasRenderingContext2D,
  board: Tile[][],
  collectors: readonly Collector[],
  selectedCollectorId: number | null,
  size: number,
  cell: number,
  left: number,
  top: number,
) {
  ctx.save();
  // 1. Highlight all reserved cubes with an amber dashed box
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.92)';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([2.5, 2]);
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (board[r][c].state === 'RESERVED') {
        ctx.strokeRect(left + c * cell + 0.5, top + r * cell + 0.5, cell - 1, cell - 1);
      }
    }
  }
  ctx.setLineDash([]);

  const inspected =
    selectedCollectorId !== null
      ? collectors.filter((c) => c.id === selectedCollectorId)
      : collectors.slice(0, 12);

  for (const collector of inspected) {
    const info = inspectCollectorRoute(collector, size);
    const isPrimary = selectedCollectorId === collector.id || inspected.length === 1;
    const alpha = isPrimary ? 0.95 : 0.6;

    // 2. Perimeter road segment (blue dashed)
    if (info.roadSegment.length >= 2) {
      ctx.strokeStyle = `rgba(37, 99, 235, ${alpha})`;
      ctx.lineWidth = isPrimary ? 2.6 : 1.7;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      info.roadSegment.forEach((pt, idx) => {
        const cp = boardPointToCanvas(pt.x, pt.y, size);
        if (idx === 0) ctx.moveTo(cp.x, cp.y);
        else ctx.lineTo(cp.x, cp.y);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 3. Off-road collection segment (crimson solid outbound / emerald returning)
    if (info.offRoadSegment.length >= 2) {
      ctx.strokeStyle =
        collector.phase === 'returning' ? `rgba(16, 185, 129, ${alpha})` : `rgba(220, 38, 38, ${alpha})`;
      ctx.lineWidth = isPrimary ? 2.8 : 1.8;
      ctx.beginPath();
      info.offRoadSegment.forEach((pt, idx) => {
        const cp = boardPointToCanvas(pt.x, pt.y, size);
        if (idx === 0) ctx.moveTo(cp.x, cp.y);
        else ctx.lineTo(cp.x, cp.y);
      });
      ctx.stroke();
    }

    // 4. Road entry marker (green dot at picnic basket road entry)
    const entryPt = boardPointToCanvas(info.roadEntry.x, info.roadEntry.y, size);
    ctx.fillStyle = '#16a34a';
    ctx.beginPath();
    ctx.arc(entryPt.x, entryPt.y, isPrimary ? 4.2 : 3, 0, Math.PI * 2);
    ctx.fill();

    // 5. Road exit marker (gold diamond on perimeter road)
    const exitPt = boardPointToCanvas(info.roadExit.x, info.roadExit.y, size);
    const dr = isPrimary ? 5.2 : 3.8;
    ctx.fillStyle = '#f59e0b';
    ctx.strokeStyle = '#1c1917';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(exitPt.x, exitPt.y - dr);
    ctx.lineTo(exitPt.x + dr, exitPt.y);
    ctx.lineTo(exitPt.x, exitPt.y + dr);
    ctx.lineTo(exitPt.x - dr, exitPt.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 6. Assigned target cube crosshair
    const tx = left + (collector.target.x + 0.5) * cell;
    const ty = top + (collector.target.y + 0.5) * cell;
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = isPrimary ? 2 : 1.3;
    ctx.strokeRect(left + collector.target.x * cell - 1, top + collector.target.y * cell - 1, cell + 2, cell + 2);
    if (isPrimary) {
      ctx.beginPath();
      ctx.moveTo(tx - 5, ty);
      ctx.lineTo(tx + 5, ty);
      ctx.moveTo(tx, ty - 5);
      ctx.lineTo(tx, ty + 5);
      ctx.stroke();
    }
  }

  // 7. Compact top-left inspector badge (dev only)
  const focus = inspected[0];
  const label = focus
    ? (() => {
        const info = inspectCollectorRoute(focus, size);
        return `#${focus.id} ${focus.phase} | tgt(${focus.target.x},${focus.target.y}) | exit(${info.roadExit.x},${info.roadExit.y}) | road:${info.roadSteps} off:${info.offRoadSteps}`;
      })()
    : `Routing Debug: ${collectors.length} active`;
  ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  const tw = Math.min(CANVAS_W - 24, ctx.measureText(label).width + 14);
  ctx.fillStyle = 'rgba(24, 18, 14, 0.84)';
  rr(ctx, 12, 10, tw, 20, 6);
  ctx.fill();
  ctx.fillStyle = '#fef3c7';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 19, 20.5, CANVAS_W - 38);
  ctx.restore();
}

export function GameBoard({
  game,
  showAccessible,
  showRoutingDebug = false,
  selectedDebugCollectorId = null,
  onSelectDebugCollector,
  speed,
  paused,
  hasSupporterPass = false,
  particlesEnabled = true,
  reducedMotionOverride,
  pulsedKeyId = null,
  competitiveClockRef,
  gameRef,
  isShowdown = false,
  onFinalHarvestChange,
  revealSessionId = 0,
  revealEligible = false,
  revealBlocked = false,
  revealInterrupted = false,
  dispatch,
}: {
  game: GameState;
  showAccessible: boolean;
  showRoutingDebug?: boolean;
  selectedDebugCollectorId?: number | null;
  onSelectDebugCollector?: (id: number | null) => void;
  speed: number;
  paused: boolean;
  hasSupporterPass?: boolean;
  particlesEnabled?: boolean;
  reducedMotionOverride?: boolean;
  pulsedKeyId?: string | null;
  competitiveClockRef?: { current: CompetitiveClockState };
  gameRef?: { current: GameState };
  isShowdown?: boolean;
  onFinalHarvestChange?: (active: boolean) => void;
  revealSessionId?: number;
  revealEligible?: boolean;
  revealBlocked?: boolean;
  revealInterrupted?: boolean;
  dispatch: Dispatch<GameAction>;
}) {
  const boardStageRef = useRef<HTMLDivElement>(null);
  const boardCanvasRef = useRef<HTMLCanvasElement>(null);
  const beeCanvasRef = useRef<HTMLCanvasElement>(null);
  // Persists across React StrictMode effect remounts & canvas resizes so the opening reveal never accidentally restarts.
  const revealRuntimeRef = useRef<RevealRuntimeTracker>({
    sessionId: -1,
    startedAtMs: null,
    completed: true,
  });
  const reducedMotion = usePrefersReducedMotion(reducedMotionOverride);
  const boardProgress = computeBoardProgress(game);
  const slotTension = !isComplete(game) && game.slots.length >= Math.max(1, game.slotCapacity - 1);
  const [fxTierBadge, setFxTierBadge] = useState<FxTier>('full');
  const latest = useRef({
    game,
    showAccessible,
    showRoutingDebug,
    selectedDebugCollectorId,
    onSelectDebugCollector,
    speed,
    paused,
    hasSupporterPass,
    particlesEnabled,
    reducedMotion,
    pulsedKeyId,
    competitiveClockRef,
    gameRef,
    isShowdown,
    onFinalHarvestChange,
    revealSessionId,
    revealEligible,
    revealBlocked,
    revealInterrupted,
  });
  latest.current = {
    game,
    showAccessible,
    showRoutingDebug,
    selectedDebugCollectorId,
    onSelectDebugCollector,
    speed,
    paused,
    hasSupporterPass,
    particlesEnabled,
    reducedMotion,
    pulsedKeyId,
    competitiveClockRef,
    gameRef,
    isShowdown,
    onFinalHarvestChange,
    revealSessionId,
    revealEligible,
    revealBlocked,
    revealInterrupted,
  };

  useEffect(() => {
    ensureRaccoonSheetLoaded();
    const boardCanvas = boardCanvasRef.current;
    const beeCanvas = beeCanvasRef.current;
    const boardCtx = boardCanvas?.getContext('2d');
    const beeCtx = beeCanvas?.getContext('2d');
    if (!boardCanvas || !beeCanvas || !boardCtx || !beeCtx) return;

    const getDpr = () =>
      typeof window !== 'undefined' ? Math.min(2, Math.max(1, window.devicePixelRatio || 1)) : SCALE;

    let activeDpr = getDpr();
    syncCanvasDpr(boardCanvas, activeDpr);
    syncCanvasDpr(beeCanvas, activeDpr);

    const backdropCacheCanvas = makeLayer(activeDpr);
    const tiles = makeLayer(activeDpr);
    let backdropCacheKey = '';
    let drawnBoard: Tile[][] | null = null;
    let drawnLevelKey = '';
    let drawnSimSteps = -1;
    let drawnOverlay = false;
    let drawnDpr = -1;
    let drawnBoardMode: 'steady' | 'base_reveal' = 'steady';
    let drawnCoverSig = '';
    let cachedMechanicsBoard: Tile[][] | null = null;
    let cachedMechanicsLevelKey = '';
    let cachedMechanicsCoverSig = '';
    let cachedMechanics: BoardMechanicsSummary | null = null;
    let lastPublishedRevealStage: MechanicRevealStage | '' = '';
    let celebrated = false;
    let tileComboIndex = 0;
    let lastTilePickupAt = 0;

    const prevReturning = new Map<number, { hiveIndex: number; x: number; y: number; color: string }>();
    const seenCollectorIds = new Set<number>();
    const flightStates = new Map<number, RaccoonWalkState>();
    const hivePulses = new Map<number, BasketPulseState>();
    const prevColorCounts = new Map<number, number>();
    const prevLockedCovers = new Map<string, BoardCover>();
    const unlockingCovers = new Map<string, { cover: BoardCover; startedAtMs: number; durationMs: number }>();
    const particlePool = createParticlePool(MAX_PARTICLES);
    const perfMonitor = createPerfMonitor();
    let reportedTier: FxTier = 'full';
    let previous = performance.now();
    let accum = 0;
    let frame = 0;

    const resetLevelCaches = () => {
      celebrated = false;
      tileComboIndex = 0;
      lastTilePickupAt = 0;
      drawnCoverSig = '';
      seenCollectorIds.clear();
      prevReturning.clear();
      flightStates.clear();
      hivePulses.clear();
      prevColorCounts.clear();
      prevLockedCovers.clear();
      unlockingCovers.clear();
      particlePool.clear();
      perfMonitor.reset();
      sfx.resetTileCombo();
    };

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
      allowRing = true,
    ) => {
      const profile = getBeeColorProfile(tileHex);
      if (withPopCube) {
        particlePool.spawn({
          x,
          y,
          maxLife: 0.16,
          size: popSize,
          color: tileHex,
          kind: 'popCube',
        });
      }

      if (allowRing) {
        particlePool.spawn({
          x,
          y,
          maxLife: 0.30,
          size: Math.max(3.0, popSize * 0.34),
          color: profile.isVeryLight ? '#38bdf8' : profile.shades.light,
          kind: 'ring',
        });
      }

      const paletteChoices = cleanWater
        ? [tileHex, profile.shades.light, '#8cebff', '#ffe474']
        : [tileHex, profile.shades.light, '#ffd43b', '#fff9db'];

      for (let i = 0; i < count; i += 1) {
        const angle = (Math.PI * 2 * i) / Math.max(1, count) + (Math.random() - 0.5) * 0.55;
        const speedPx = power * (0.35 + Math.random() * 0.55);
        particlePool.spawn({
          x: x + (Math.random() - 0.5) * 2.0,
          y: y + (Math.random() - 0.5) * 2.0,
          vx: Math.cos(angle) * speedPx,
          vy: Math.sin(angle) * speedPx - 12 - Math.random() * 10,
          maxLife: 0.34 + Math.random() * 0.22,
          size: 1.35 + Math.random() * 1.45,
          color: paletteChoices[i % paletteChoices.length],
          kind: i % 2 === 0 ? 'sparkle' : 'pollen',
        });
      }
    };

    const draw = (now: number) => {
      let current = latest.current;
      const activePaused = current.paused;
      const activeSpeed = current.speed;
      const effectivePaused = activePaused || (typeof document !== 'undefined' && document.hidden);
      const rawDeltaMs = Math.max(0, now - previous);
      const realDelta = Math.min(rawDeltaMs / 1000, 0.05);
      previous = now;

      const liveGame = current.gameRef?.current ?? current.game;
      const speedSetting: 1 | 2 = activeSpeed >= 2 && !current.isShowdown ? 2 : 1;
      let playbackSpeed: number = speedSetting;
      let renderGame = liveGame;

      if (current.competitiveClockRef) {
        const wallDeltaCapMs = hasActiveSimulationWork(liveGame) ? 100 : 250;
        const res = advanceNormalizedClockAndSimulation(
          liveGame,
          current.competitiveClockRef.current,
          effectivePaused ? 0 : Math.min(rawDeltaMs, wallDeltaCapMs),
          {
            speed: speedSetting,
            paused: effectivePaused,
            isShowdown: Boolean(current.isShowdown),
            maxStepsPerTick: 36,
          },
        );
        current.competitiveClockRef.current = res.clock;
        accum = res.clock.accumSimMs / 1000;
        playbackSpeed = res.playbackSpeed;
        if (current.onFinalHarvestChange) {
          current.onFinalHarvestChange(res.clock.finalHarvestActive);
        }
        if (res.stepsExecuted > 0) {
          renderGame = res.state;
          if (current.gameRef) {
            current.gameRef.current = res.state;
          }
          dispatch({ type: 'RESTORE', state: res.state });
        }
        if (!effectivePaused && rawDeltaMs > 0 && rawDeltaMs < 200) {
          perfMonitor.recordFrameDelta(rawDeltaMs);
        }
      } else {
        renderGame = current.game;
        if (!effectivePaused) {
          accum += realDelta * activeSpeed;
          const steps = Math.floor(accum / SIM_STEP_SECONDS);
          if (steps > 0) {
            accum -= steps * SIM_STEP_SECONDS;
            dispatch({ type: 'STEP', steps });
          }
          if (rawDeltaMs > 0 && rawDeltaMs < 200) {
            perfMonitor.recordFrameDelta(rawDeltaMs);
          }
        }
      }

      // Frame-synchronized state view: guarantees collectors, board tiles, and sub-step `accum`
      // always match the exact same simulation step (eliminating 1x/2x/Final Harvest sawtooth jitter).
      if (renderGame !== current.game) {
        current = { ...current, game: renderGame };
      }

      const fxTier = perfMonitor.getFxTier();
      if (fxTier !== reportedTier) {
        reportedTier = fxTier;
        setFxTierBadge(fxTier);
      }
      const fxBudget = fxBudgetForTier(fxTier, current.particlesEnabled, current.reducedMotion);
      if (!fxBudget.particlesEnabled && particlePool.activeCount() > 0) {
        particlePool.clear();
      }

      const level = activeLevel(current.game);
      const board = current.game.board;
      const size = board.length;
      const { cell, left, top } = boardMetrics(size);
      const renderOffset = effectivePaused ? 0 : accum * collectorSpeedForState(current.game);
      const hiveAnchors = computeHiveAnchors(levelHomePoints(level), size);

      // Keep both canvases sharp up to 2x DPR for mobile battery & crispness.
      const nextDpr = getDpr();
      if (nextDpr !== activeDpr) {
        activeDpr = nextDpr;
        syncCanvasDpr(boardCanvas, activeDpr);
        syncCanvasDpr(beeCanvas, activeDpr);
      }

      const nextBackdropKey = `${level.key}:${size}:${activeDpr}`;
      if (backdropCacheKey !== nextBackdropKey) {
        drawBackdrop(backdropCacheCanvas, size, activeDpr);
        backdropCacheKey = nextBackdropKey;
      }

      const levelOrAttemptChanged =
        drawnLevelKey !== level.key || current.game.simSteps < drawnSimSteps;
      if (levelOrAttemptChanged) {
        resetLevelCaches();
        drawnBoard = null;
        accum = 0;
      }

      const devShowcaseCovers = resolveDevCoversShowcase(level.id);
      const effectiveCovers = devShowcaseCovers ?? current.game.boardCovers;
      const currentCoverSig = coverStateSignature(effectiveCovers);

      // Precompute dynamic board mechanics & coherent sealed-region geometry only when the board/covers change.
      if (
        cachedMechanicsBoard !== board ||
        cachedMechanicsLevelKey !== level.key ||
        cachedMechanicsCoverSig !== currentCoverSig ||
        !cachedMechanics
      ) {
        const rawSummary = detectBoardMechanics(board, level, effectiveCovers);
        cachedMechanics = devShowcaseCovers
          ? {
              ...rawSummary,
              hasSealed: false,
              sealedRegions: [],
              hasBoardMechanics: true,
            }
          : rawSummary;
        cachedMechanicsBoard = board;
        cachedMechanicsLevelKey = level.key;
        cachedMechanicsCoverSig = currentCoverSig;
      }

      const liveRevealInterrupted =
        current.revealInterrupted ||
        current.game.clockStarted ||
        current.game.actionLog.length > 0 ||
        current.game.slots.length > 0 ||
        current.game.collectors.length > 0;

      const revealStep = stepRevealRuntimeTracker(
        revealRuntimeRef.current,
        current.revealSessionId,
        now,
        {
          eligible: current.revealEligible,
          blocked: current.revealBlocked,
          interrupted: liveRevealInterrupted,
          reducedMotion: current.reducedMotion,
          hasBoardMechanics: cachedMechanics.hasBoardMechanics,
        },
      );
      revealRuntimeRef.current = revealStep.tracker;
      const revealPhase = revealStep.phase;
      if (boardStageRef.current && lastPublishedRevealStage !== revealPhase.stage) {
        boardStageRef.current.dataset.revealStage = revealPhase.stage;
        lastPublishedRevealStage = revealPhase.stage;
      }

      const desiredBoardMode: 'steady' | 'base_reveal' = revealPhase.active ? 'base_reveal' : 'steady';
      const activeSealOpacity = resolveSealedRegionOpacity();

      const needsBoardComposite =
        levelOrAttemptChanged ||
        board !== drawnBoard ||
        drawnOverlay !== current.showAccessible ||
        drawnDpr !== activeDpr ||
        drawnBoardMode !== desiredBoardMode ||
        drawnCoverSig !== currentCoverSig;

      if (needsBoardComposite) {

        // Count remaining tiles per color to detect Tier 4 full color clears.
        const currentColorCounts = new Map<number, number>();
        const clearedColorSumX = new Map<number, number>();
        const clearedColorSumY = new Map<number, number>();
        const clearedColorCount = new Map<number, number>();

        let newlyCleared = 0;
        let newlyCrackedFrost = 0;
        const basePickupCount = size >= 28 ? 2 : 3;
        const pickupParticles = fxBudget.particlesEnabled
          ? Math.max(0, Math.round(basePickupCount * fxBudget.particleDensity))
          : 0;
        const faceSize = Math.max(5.5, cell * 0.88);
        const canCompareBoard =
          Boolean(drawnBoard) && drawnLevelKey === level.key && drawnBoard!.length === size;

        for (let r = 0; r < size; r += 1) {
          const row = board[r];
          for (let c = 0; c < size; c += 1) {
            const tile = row[c];
            if (tile.state !== 'EMPTY') {
              currentColorCounts.set(tile.colorId, (currentColorCounts.get(tile.colorId) ?? 0) + 1);
              // Project 8: detect intact frost cracked (`frostHealth: 2 -> 1`) for restrained icy micro-shatter!
              if (canCompareBoard && drawnBoard![r][c].frostHealth === 2 && tile.frostHealth === 1) {
                newlyCrackedFrost += 1;
                if (fxBudget.particlesEnabled) {
                  const cx = left + (c + 0.5) * cell;
                  const cy = top + (r + 0.44) * cell;
                  spawnPollenBurst(
                    cx,
                    cy,
                    '#cceeff',
                    Math.max(1, pickupParticles),
                    36,
                    current.hasSupporterPass,
                    false,
                    faceSize,
                    false,
                  );
                }
              }
              continue;
            }
            if (canCompareBoard && drawnBoard![r][c].state !== 'EMPTY') {
              newlyCleared += 1;
              const cx = left + (c + 0.5) * cell;
              const cy = top + (r + 0.44) * cell;
              clearedColorSumX.set(tile.colorId, (clearedColorSumX.get(tile.colorId) ?? 0) + cx);
              clearedColorSumY.set(tile.colorId, (clearedColorSumY.get(tile.colorId) ?? 0) + cy);
              clearedColorCount.set(tile.colorId, (clearedColorCount.get(tile.colorId) ?? 0) + 1);

              // Tier 1: Individual tile pickup — very subtle micro pop + tiny pooled color puff.
              if (fxBudget.particlesEnabled) {
                spawnPollenBurst(
                  cx,
                  cy,
                  level.palette[tile.colorId],
                  pickupParticles,
                  32,
                  current.hasSupporterPass,
                  !fxBudget.reducedMotion,
                  faceSize,
                  fxBudget.allowSecondaryGlow,
                );
              }
            }
          }
        }

        if (canCompareBoard) {
          if (newlyCrackedFrost > 0) {
            sfx.playFrostCrack();
          }
          if (newlyCleared > 0) {
            if (now - lastTilePickupAt > 900) {
              tileComboIndex = 0;
            }
            sfx.playTilePluck(tileComboIndex);
            tileComboIndex += newlyCleared;
            lastTilePickupAt = now;
          }

          // Tier 4: Full color clear — moderate celebratory ring & glow accent + chime.
          let clearedFullColor = false;
          for (const [colorId, prevCount] of prevColorCounts) {
            if (prevCount > 0 && (currentColorCounts.get(colorId) ?? 0) === 0) {
              clearedFullColor = true;
              const n = clearedColorCount.get(colorId) ?? 0;
              if (n > 0 && fxBudget.particlesEnabled) {
                const avgX = (clearedColorSumX.get(colorId) ?? GRID_LEFT + GRID_PX * 0.5) / n;
                const avgY = (clearedColorSumY.get(colorId) ?? GRID_TOP + GRID_PX * 0.5) / n;
                const accentHex = level.palette[colorId] ?? '#ffd43b';
                const burstCount = Math.max(0, Math.round(10 * fxBudget.particleDensity));
                spawnPollenBurst(
                  avgX,
                  avgY,
                  accentHex,
                  burstCount,
                  64,
                  current.hasSupporterPass,
                  false,
                  Math.max(12, cell * 1.45),
                  true,
                );
              }
            }
          }
          if (clearedFullColor) {
            sfx.playColorClearChime();
          }
        }

        prevColorCounts.clear();
        for (const [cid, count] of currentColorCounts) {
          prevColorCounts.set(cid, count);
        }

        // Track freshly unlocked Midwest Board Covers for calm ~300–320ms unlock animations (zero particle spam)
        if (canCompareBoard && effectiveCovers?.length) {
          for (const cover of effectiveCovers) {
            const wasLocked = prevLockedCovers.get(cover.id);
            if (wasLocked && cover.unlocked) {
              unlockingCovers.set(cover.id, {
                cover: { ...wasLocked, requirements: wasLocked.requirements.map((r) => ({ ...r, remaining: 0 })) },
                startedAtMs: now,
                durationMs: COVER_UNLOCK_DURATION_MS[cover.kind],
              });
            }
          }
        }
        prevLockedCovers.clear();
        if (effectiveCovers?.length) {
          for (const cover of effectiveCovers) {
            if (!cover.unlocked) prevLockedCovers.set(cover.id, cover);
          }
        }

        drawTileLayer(tiles, board, level.palette, current.showAccessible, activeDpr, {
          mode: desiredBoardMode,
          sealedRegions: cachedMechanics.sealedRegions,
          sealOpacity: activeSealOpacity,
          boardCovers: effectiveCovers,
          suppressPollinationSeal: Boolean(devShowcaseCovers),
        });
        drawnBoard = board;
        drawnLevelKey = level.key;
        drawnOverlay = current.showAccessible;
        drawnDpr = activeDpr;
        drawnBoardMode = desiredBoardMode;
        drawnCoverSig = currentCoverSig;

        // Composite static perimeter-track frame + 3D cube layer + hive stone aprons onto `boardCanvas`.
        boardCtx.setTransform(1, 0, 0, 1, 0, 0);
        boardCtx.clearRect(0, 0, boardCanvas.width, boardCanvas.height);
        boardCtx.drawImage(backdropCacheCanvas, 0, 0);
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

      // Clear and paint the lightweight 60fps overlay: amber slot-tension rim + Phase B reveal placement + picnic basket + grounded raccoons + particles.
      beeCtx.setTransform(activeDpr, 0, 0, activeDpr, 0, 0);
      beeCtx.clearRect(0, 0, CANVAS_W, CANVAS_H);

      // Phase B (1,200-1,800ms): Cohesive top-to-bottom mechanic placement rendered directly on beeCanvas
      // over the cached base_reveal mosaic (zero per-frame full-board redraws, automatically off after 1,800ms).
      if (revealPhase.stage === 'placing' && cachedMechanics.hasBoardMechanics) {
        const placeP = revealPhase.placeProgress;
        const denomY = Math.max(1, size - 1);
        const gap = tileGap(cell);
        const face = cell - gap * 2;
        const lift = tileLift(cell);
        const extrude = tileExtrude(cell);

        // 1. Pollination / Field Cache cohesive sealed regions (scale 1.05 -> 1.0 + fade)
        for (const region of cachedMechanics.sealedRegions) {
          const tr = computeElementPlacement(placeP, region.normalizedY, 'seal');
          if (tr.alpha > 0.005) {
            drawSealedRegionOverlay(beeCtx, region, size, activeSealOpacity, tr.alpha, tr.scale);
          }
        }

        // 2. Frozen tiles (natural translucent ice settle, preserving underlying public cube colors)
        for (const pt of cachedMechanics.frozenCells) {
          const tile = board[pt.r]?.[pt.c];
          if (!tile || tile.state === 'EMPTY' || (tile.frostHealth !== 2 && tile.frostHealth !== 1)) continue;
          const tr = computeElementPlacement(placeP, pt.r / denomY, 'frost');
          if (tr.alpha > 0.005) {
            drawFrostOverlayAt(beeCtx, left + pt.c * cell + gap, top + pt.r * cell + gap - lift, face, tile.frostHealth, tr.alpha);
          }
        }

        // 3. Category-B hidden `?` covers settling cleanly over the already-safe neutral parchment placeholders
        for (const pt of cachedMechanics.hiddenCells) {
          const tile = board[pt.r]?.[pt.c];
          if (!tile || tile.state === 'EMPTY' || !tile.isHidden) continue;
          const tr = computeElementPlacement(placeP, pt.r / denomY, 'hidden');
          if (tr.alpha > 0.005) {
            const bottomExposed = pt.r === size - 1 || board[pt.r + 1][pt.c].state === 'EMPTY';
            drawHiddenTileCoverAt(
              beeCtx,
              left + pt.c * cell + gap,
              top + pt.r * cell + gap - lift,
              face,
              bottomExposed ? extrude : 0,
              activeDpr,
              tr.alpha,
            );
          }
        }

        // 4. Embedded board keys (scale 0.8 -> 1.0 + fade)
        for (const pt of cachedMechanics.keyCells) {
          const tile = board[pt.r]?.[pt.c];
          if (!tile || tile.state === 'EMPTY' || !tile.keyHex) continue;
          const tr = computeElementPlacement(placeP, pt.r / denomY, 'marker');
          if (tr.alpha > 0.005) {
            drawBoardKeyAt(beeCtx, left + pt.c * cell + gap, top + pt.r * cell + gap - lift, face, tile.keyHex, tr.alpha, tr.scale);
          }
        }

        // 5. Pollination flowers (scale 0.8 -> 1.0 + fade)
        for (const pt of cachedMechanics.flowerCells) {
          const tile = board[pt.r]?.[pt.c];
          if (!tile || tile.state === 'EMPTY' || !tile.pollen) continue;
          const tr = computeElementPlacement(placeP, pt.r / denomY, 'marker');
          if (tr.alpha > 0.005) {
            drawFlowerMarkerAt(beeCtx, left + pt.c * cell + gap, top + pt.r * cell + gap - lift, face, tr.alpha, tr.scale);
          }
        }

        // 6. Unified Midwest Board Covers (cohesive scale 1.05 -> 1.0 + opacity 0 -> 1 staggered top-to-bottom)
        for (const cover of cachedMechanics.activeCovers) {
          const normalizedY = ((cover.rect.r0 + cover.rect.r1) * 0.5) / denomY;
          const tr = computeElementPlacement(placeP, normalizedY, 'seal');
          if (tr.alpha > 0.005) {
            drawBoardCover(beeCtx, cover, left, top, cell, lift, {
              alpha: tr.alpha,
              scale: tr.scale,
            });
          }
        }
      }

      // Calm, crisp ~300–320ms cover unlock animations (doors slide open, sack lifts, quilt recedes; zero particles)
      if (unlockingCovers.size > 0) {
        const unlockLift = tileLift(cell);
        for (const [id, anim] of unlockingCovers) {
          const t = (now - anim.startedAtMs) / Math.max(1, anim.durationMs);
          if (t >= 1) {
            unlockingCovers.delete(id);
            continue;
          }
          drawBoardCover(beeCtx, anim.cover, left, top, cell, unlockLift, {
            alpha: 1,
            scale: 1,
            unlockProgress: Math.max(0, t),
            reducedMotion: current.reducedMotion,
          });
        }
      }

      const isSlotTension =
        !isComplete(current.game) &&
        current.game.slots.length >= Math.max(1, current.game.slotCapacity - 1);

      drawSlotTensionBorder(beeCtx, isSlotTension);

      // Subtle color-coordinated highlight on exposed tiles a raccoon is walking over to collect.
      const pulse = fxBudget.reducedMotion ? 0.5 : 0.44 + Math.sin(now / 145) * 0.24;
      const pulseInset = Math.min(1.0, cell * 0.06);
      const pulseLift = tileLift(cell);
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
            left + c * cell + pulseInset,
            top + r * cell + pulseInset - pulseLift,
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
      // Immediately prune finished collectors so Maps never accumulate across long or repeated levels.
      for (const id of flightStates.keys()) {
        if (!activeIds.has(id)) {
          flightStates.delete(id);
          seenCollectorIds.delete(id);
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

      if (!effectivePaused && realDelta > 0) {
        for (const [idx, hp] of hivePulses) {
          hp.bounce = Math.max(0, hp.bounce - realDelta * 3.2 * Math.max(1, playbackSpeed * 0.75));
          if (hp.bounce <= 0.001) hivePulses.delete(idx);
        }
      }

      // 1. Back half of the glossy picnic basket(s) (shadow, grass tufts, dark arched opening) centered below board.
      for (const anchor of hiveAnchors) {
        drawPicnicBasket(beeCtx, anchor, hivePulses.get(anchor.index)?.bounce ?? 0, 'back');
      }

      // Chunky clay-toy proportions: ~2.45x single tile width, naturally overlapping the cream wooden rail.
      const tileFacePx = cell - tileGap(cell) * 2;
      const raccoonSizePx = Math.max(32, Math.min(54, cell * 2.45));
      const halfStepPx = raccoonSizePx * 0.28;
      const reachPx = raccoonSizePx * 0.42;

      // Follow authoritative engine routes (`collector.path`) directly at exact `collector.progress + renderOffset`:
      // zero route overrides, zero diagonal shortcuts, zero cross-route lag clumping, and zero phase-flip snapping.
      const poses = current.game.collectors
        .map((collector) => {
          const hive = resolveHiveForCollector(collector, hiveAnchors);
          const maxS = Math.max(0, collector.path.length - 1);
          const prog = Math.max(0, Math.min(maxS, collector.progress + renderOffset));
          const sample = samplePerimeterTrackFlight(collector, prog, size, cell, reachPx, hive);

          let state = flightStates.get(collector.id);
          if (!state) {
            const initAngle =
              Math.hypot(sample.tx, sample.ty) > 0.001
                ? Math.atan2(sample.ty, sample.tx)
                : -Math.PI / 2;
            state = {
              angle: initAngle,
              phase: collector.phase,
              stride: collector.id * 1.7,
              grabPop: 0,
              lastX: sample.x,
              lastY: sample.y,
              emergeDustDone: false,
            };
            flightStates.set(collector.id, state);
          } else if (state.phase !== collector.phase) {
            // Harvested: trigger snappy 140ms squash-and-stretch grab hop and head home along the exact reverse route.
            state.phase = collector.phase;
            if (collector.phase === 'returning') {
              state.grabPop = 1;
            }
          }

          if (!effectivePaused && realDelta > 0 && state.grabPop > 0) {
            state.grabPop = Math.max(0, state.grabPop - realDelta / 0.14);
          }

          // Subtle basket-exit dust puff when a searching raccoon accelerates onto the rail (suppressed in reduced/minimal).
          if (
            !state.emergeDustDone &&
            collector.phase === 'outbound' &&
            sample.fromHive >= 0.65 &&
            fxBudget.particlesEnabled &&
            fxBudget.allowDust
          ) {
            state.emergeDustDone = true;
            particlePool.spawn({
              x: sample.x,
              y: sample.y + 4,
              vx: -Math.cos(state.angle) * 14,
              vy: -6,
              maxLife: 0.28,
              size: 2.3,
              color: 'rgba(246, 230, 196, 0.85)',
              kind: 'dust',
            });
          }

          const targetAngle =
            Math.hypot(sample.tx, sample.ty) > 0.001 ? Math.atan2(sample.ty, sample.tx) : state.angle;
          if (!effectivePaused && realDelta > 0) {
            state.angle = lerpAngle(state.angle, targetAngle, 1 - Math.exp(-realDelta * 20 * playbackSpeed));
          }

          // Locked to the authoritative route centerline: no lateral weave, hover, or drift.
          const renderX = sample.x;
          const renderY = sample.y;
          const walked = Math.hypot(renderX - state.lastX, renderY - state.lastY);
          if (!effectivePaused && walked < cell * 3) {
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
          collector.phase === 'returning' && !collector.crackedFrost,
          profile,
          activeDpr,
          fxBudget.allowEarTailLife,
          fxBudget.allowSecondaryGlow,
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

      if (!celebrated && isComplete(current.game)) {
        celebrated = true;
        if (fxBudget.particlesEnabled) {
          const colors = Object.values(level.palette);
          const count = Math.max(2, Math.round(14 * fxBudget.particleDensity));
          for (let i = 0; i < count; i += 1) {
            spawnPollenBurst(
              GRID_LEFT + Math.random() * GRID_PX,
              GRID_TOP + Math.random() * GRID_PX,
              colors[i % colors.length],
              Math.max(1, Math.round(3 * fxBudget.particleDensity)),
              75,
              current.hasSupporterPass,
              false,
              9,
              fxBudget.allowSecondaryGlow,
            );
          }
        }
      }

      // 5. Step and render pooled particles in-place (zero per-frame allocations).
      if (!activePaused) {
        particlePool.step(realDelta);
      }
      drawnSimSteps = current.game.simSteps;

      const poolSlots = particlePool.slots;
      for (let i = 0; i < particlePool.capacity; i += 1) {
        const particle = poolSlots[i];
        if (!particle.active) continue;
        const t = particle.life / particle.maxLife;
        const fade = Math.pow(1 - t, 1.35);

        if (particle.kind === 'popCube') {
          const popScale = 1.03 + 0.28 * Math.sin(t * Math.PI * 0.82);
          const w = particle.size * popScale;
          beeCtx.save();
          beeCtx.globalAlpha = 0.82 * (1 - t);
          drawBlockTileAt(beeCtx, particle.x - w * 0.5, particle.y - w * 0.5, w, w, shades(particle.color));
          beeCtx.restore();
          continue;
        }

        if (particle.kind === 'ring') {
          const ringR = particle.size + t * (cell * 0.65 + 6.5);
          beeCtx.globalAlpha = 0.68 * (1 - t);
          beeCtx.strokeStyle = particle.color;
          beeCtx.lineWidth = Math.max(0.8, 1.8 * (1 - t));
          beeCtx.beginPath();
          beeCtx.arc(particle.x, particle.y, ringR, 0, Math.PI * 2);
          beeCtx.stroke();
          continue;
        }

        if (particle.kind === 'dust') {
          beeCtx.globalAlpha = 0.45 * (1 - t);
          beeCtx.fillStyle = particle.color;
          const dr = particle.size * (1 + t * 0.45);
          beeCtx.beginPath();
          beeCtx.arc(particle.x, particle.y, dr, 0, Math.PI * 2);
          beeCtx.fill();
          continue;
        }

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
      // Project 7: Subtle non-punishing key-tile pulse highlight when player taps a matching padlocked tray block.
      if (current.pulsedKeyId) {
        const lift = Math.max(0.45, Math.min(2.6, cell * 0.145));
        for (let r = 0; r < current.game.board.length; r += 1) {
          const row = current.game.board[r];
          for (let c = 0; c < row.length; c += 1) {
            const tile = row[c];
            if (tile.keyId !== current.pulsedKeyId || tile.state === 'EMPTY') continue;
            const cx = GRID_LEFT + (c + 0.5) * cell;
            const cy = GRID_TOP + (r + 0.5) * cell - lift;
            const wave = current.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(now * 0.015);
            const ringR = cell * (0.68 + wave * 0.45);
            beeCtx.save();
            beeCtx.strokeStyle = tile.keyHex ?? '#ffd026';
            beeCtx.lineWidth = Math.max(2.2, cell * 0.16);
            beeCtx.globalAlpha = 0.92 - wave * 0.28;
            beeCtx.beginPath();
            beeCtx.arc(cx, cy, ringR, 0, Math.PI * 2);
            beeCtx.stroke();
            beeCtx.strokeStyle = '#ffffff';
            beeCtx.lineWidth = Math.max(1.2, cell * 0.08);
            beeCtx.globalAlpha = 0.85;
            beeCtx.beginPath();
            beeCtx.arc(cx, cy, cell * (0.55 + wave * 0.14), 0, Math.PI * 2);
            beeCtx.stroke();
            beeCtx.restore();
          }
        }
      }

      if (typeof import.meta.env !== 'undefined' && import.meta.env.DEV && current.showRoutingDebug) {
        drawDevRoutingOverlay(
          beeCtx,
          board,
          current.game.collectors,
          current.selectedDebugCollectorId ?? null,
          size,
          cell,
          left,
          top,
        );
      }

      beeCtx.globalAlpha = 1;

      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      resetLevelCaches();
      backdropCacheCanvas.width = 0;
      backdropCacheCanvas.height = 0;
      tiles.width = 0;
      tiles.height = 0;
    };
  }, [dispatch]);

  const layout = activeLevel(game).campaignLayout;
  const devShowcase = resolveDevCoversShowcase(activeLevel(game).id);
  const pollination = devShowcase ? undefined : layout?.pollination;
  const pollen = pollination ? remainingPollen(game.board) : 0;
  const boardKeys = layout?.keys;
  const keysLeft = boardKeys?.length ? remainingKeyCount(game.board) : 0;
  const liveCovers = devShowcase ?? game.boardCovers;
  const coversLeft = liveCovers ? liveCovers.filter((c) => !c.unlocked).length : 0;
  return (
    <>
      <div
        ref={boardStageRef}
        className={`board-stage ${slotTension ? 'is-slot-tension' : ''}`}
        data-board-progress={boardProgress.percent}
        data-board-milestone={boardProgress.milestone}
        data-fx-tier={fxTierBadge}
      >
        <canvas ref={boardCanvasRef} className="board-canvas" aria-hidden="true" />
        {/* Sits in the open strip beside the hive under the board, so it doesn't take a row of screen height. */}
        {pollination && (
          <p className="pollination-goal" role="status">
            {pollen > 0
              ? `Clear ${pollen} marked ${pollen === 1 ? 'flower' : 'flowers'} to open the seal${pollination.cache ? ' & Field Cache' : ''}`
              : `Seal${pollination.cache ? ' & Field Cache' : ''} open!`}
          </p>
        )}
        {!pollination && boardKeys && boardKeys.length > 0 && (
          <p className="pollination-goal" role="status">
            {keysLeft > 0
              ? `Carve to ${keysLeft} ${keysLeft === 1 ? 'key' : 'keys'} on the board to unlock ${keysLeft === 1 ? 'padlock' : 'padlocks'}`
              : 'All padlocks unlocked!'}
          </p>
        )}
        {!pollination && !(boardKeys && boardKeys.length > 0) && liveCovers && liveCovers.length > 0 && (
          <p className="pollination-goal" role="status">
            {coversLeft > 0
              ? `Clear cubes to open ${coversLeft === 1 ? 'the countdown cover' : `${coversLeft} countdown covers`}`
              : 'All covers open!'}
          </p>
        )}
        <canvas
          ref={beeCanvasRef}
          className="board-bee-canvas"
          role="img"
          aria-label="Puzzle board: raccoons trot out of the picnic basket, around the wooden rail to their matching tiles, and carry them home"
          onClick={
            typeof import.meta.env !== 'undefined' && import.meta.env.DEV && showRoutingDebug && onSelectDebugCollector
              ? (event) => {
                  const canvas = beeCanvasRef.current;
                  if (!canvas) return;
                  const rect = canvas.getBoundingClientRect();
                  const cx = ((event.clientX - rect.left) / Math.max(1, rect.width)) * CANVAS_W;
                  const cy = ((event.clientY - rect.top) / Math.max(1, rect.height)) * CANVAS_H;
                  const activeGame = gameRef?.current ?? game;
                  const bSize = activeGame.board.length;
                  let nearestId: number | null = null;
                  let nearestDist = 28;
                  for (const c of activeGame.collectors) {
                    const pt = sampleAuthoritativeRoutePoint(c.path, c.progress, bSize);
                    const d = Math.hypot(pt.x - cx, pt.y - cy);
                    if (d < nearestDist) {
                      nearestDist = d;
                      nearestId = c.id;
                    }
                  }
                  onSelectDebugCollector(nearestId);
                }
              : undefined
          }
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
  revealing = false,
  unlocking = false,
  locked = false,
  lockColor,
  status,
  reachable = false,
}: {
  color: string;
  count: number;
  mystery?: boolean;
  revealing?: boolean;
  unlocking?: boolean;
  locked?: boolean;
  lockColor?: string;
  status?: SlotStatus;
  reachable?: boolean;
}) {
  const concealed = mystery || locked;
  const padlockFill = lockColor ?? '#f2c230';
  const padlockStroke = lockColor ? '#2c1f14' : '#7a4c10';
  const crateTint = locked ? (lockColor ? '#4a3d4e' : '#63574d') : mystery ? '#c89b66' : color;
  return (
    <span
      className={`cube ${mystery ? 'cube-mystery' : ''} ${revealing ? 'cube-mystery-revealing' : ''} ${unlocking ? 'cube-key-unlocking' : ''} ${locked ? 'cube-locked' : ''} ${locked && lockColor ? 'cube-key-locked' : ''} ${status ? `cube-${status.toLowerCase()}` : ''} ${reachable && !concealed ? 'cube-reachable' : ''}`}
      style={cubeVars(crateTint)}
    >
      {locked ? (
        <svg className="cube-padlock" viewBox="0 0 36 40" aria-hidden="true">
          <path
            d="M11 17 V12 a7 7 0 0 1 14 0 v5"
            fill="none"
            stroke="#241b15"
            strokeWidth="5.4"
            strokeLinecap="round"
          />
          <path
            d="M11 17 V12 a7 7 0 0 1 14 0 v5"
            fill="none"
            stroke={lockColor ? padlockFill : '#e8eef7'}
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <rect x="7" y="16" width="22" height="19" rx="5.5" fill={padlockFill} stroke={padlockStroke} strokeWidth="2.4" />
          <rect x="9.5" y="18.2" width="17" height="4.2" rx="2.1" fill="rgba(255, 255, 255, 0.52)" />
          <circle cx="18" cy="24.5" r="2.6" fill="#1e1510" />
          <path d="M18 26 v4.6" stroke="#1e1510" strokeWidth="2.6" strokeLinecap="round" />
        </svg>
      ) : mystery ? (
        <>
          <span className="cube-basket-rim" aria-hidden="true" />
          <span className="cube-question">?</span>
        </>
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

export function SlotTornadoLayer({
  game,
  palette,
  particlesEnabled = true,
}: {
  game: GameState;
  palette: Record<number, string>;
  particlesEnabled?: boolean;
}) {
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
    sfx.playTornadoWhirl();
    if (!particlesEnabled) return;
    setExits((current) => [...current, ...finished.map((slot) => ({
      id: slot.id,
      boxIndex: slot.boxIndex,
      color: palette[slot.colorId],
    }))]);
  }, [game, palette, particlesEnabled]);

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
            {/* Clean glossy two-tone rigid connector tube matching Box A & Box B colors */}
            <line x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2} stroke="#2a190c" strokeWidth="15.5" strokeLinecap="round" />
            <line x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2} stroke="#fffaf0" strokeWidth="11.8" strokeLinecap="round" />
            <line x1={line.x1} y1={line.y1} x2={mx} y2={my} stroke={line.colorA} strokeWidth="9" strokeLinecap="round" />
            <line x1={mx} y1={my} x2={line.x2} y2={line.y2} stroke={line.colorB} strokeWidth="9" strokeLinecap="round" />
            <line x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2} stroke="rgba(255,255,255,0.34)" strokeWidth="2.4" strokeLinecap="round" />
          </g>
        );
      })}
    </svg>
  );
}
