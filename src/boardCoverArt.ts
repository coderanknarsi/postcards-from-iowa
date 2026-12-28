/**
 * Cozy 2D-illustrated procedural Canvas renderers for Unified Midwest Board Covers (`boardCovers`).
 *
 * Strictly flat-shaded 2D casual-game illustration style matching the picnic basket & UI:
 *  - Warm dark-brown ink outlines (`#4A3525`), gentle cel highlights & shading
 *  - Pixel-aligned strictly flush to `cover.rect` (zero overhang onto adjacent active cubes)
 *  - Zero photorealistic textures, zero stretched PNG sprites, zero Grain Tarps
 *  - Cover 1 (`barn_doors`): Weathered neutral gray-brown wood, X-braces, center handles, NO top rail/hardware
 *  - Cover 2 (`seed_sack`):  Tan stitched burlap sack, sponsor-ready header label, exact-color horizontal band
 *  - Cover 3 (`barn_quilt`): Natural cedar frame, 2-color Ohio Star quilt border, cream plaque with stacked counters
 */
import {
  DEFAULT_SEED_SACK_BRAND_LABEL,
  type BoardCover,
  type BoardCoverKind,
} from './boardCovers';

const INK = '#4A3525';
const DARK_INK = '#362315';
const CREAM = '#FDF6E3';

export const COVER_UNLOCK_DURATION_MS: Readonly<Record<BoardCoverKind, number>> = {
  barn_doors: 320,
  seed_sack: 300,
  barn_quilt: 300,
};

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (clean.length !== 6) return [128, 128, 128];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [Number.isFinite(r) ? r : 128, Number.isFinite(g) ? g : 128, Number.isFinite(b) ? b : 128];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHexRgb(hex);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function adjustRgb(hex: string, factor: number): string {
  const [r, g, b] = parseHexRgb(hex);
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  if (factor >= 1) {
    const t = Math.min(1, factor - 1);
    return `rgb(${clamp(r + (255 - r) * t)}, ${clamp(g + (255 - g) * t)}, ${clamp(b + (255 - b) * t)})`;
  }
  return `rgb(${clamp(r * factor)}, ${clamp(g * factor)}, ${clamp(b * factor)})`;
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawOutlinedNumber(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  fontSize: number,
  lightOnDark = true,
) {
  ctx.save();
  ctx.font = `800 ${fontSize.toFixed(1)}px "Fredoka", "Nunito", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  ctx.lineWidth = Math.max(2.6, fontSize * 0.22);
  ctx.strokeStyle = lightOnDark ? DARK_INK : '#FFFDF7';
  ctx.fillStyle = lightOnDark ? '#FFFDF7' : DARK_INK;
  ctx.strokeText(text, cx, cy);
  ctx.fillText(text, cx, cy);
  ctx.restore();
}

function drawMiniCubeIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  hex: string,
  muted = false,
) {
  const half = size * 0.5;
  const x = cx - half;
  const y = cy - half;
  const r = Math.max(2, size * 0.24);
  ctx.save();
  if (muted) ctx.globalAlpha *= 0.6;

  // Base rounded square cushion in exact cube color
  roundedRectPath(ctx, x, y, size, size, r);
  ctx.fillStyle = hex;
  ctx.fill();

  // Top-left glossy highlight + bottom-right soft shade (cozy 2D cushion cube)
  ctx.save();
  roundedRectPath(ctx, x, y, size, size, r);
  ctx.clip();
  ctx.fillStyle = adjustRgb(hex, 1.32);
  ctx.fillRect(x, y, size, size * 0.34);
  ctx.fillStyle = adjustRgb(hex, 0.78);
  ctx.fillRect(x, y + size * 0.72, size, size * 0.28);
  // Subtle crisp top-left shine dot
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  roundedRectPath(ctx, x + size * 0.16, y + size * 0.14, size * 0.32, size * 0.18, r * 0.5);
  ctx.fill();
  ctx.restore();

  // Warm dark-brown ink outline so white/light colors always read crisply
  roundedRectPath(ctx, x, y, size, size, r);
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(1.1, size * 0.11);
  ctx.stroke();
  ctx.restore();
}

function drawCheckmark(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
  ctx.save();
  ctx.strokeStyle = '#15803d';
  ctx.lineWidth = Math.max(2.2, size * 0.24);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - size * 0.42, cy + size * 0.04);
  ctx.lineTo(cx - size * 0.1, cy + size * 0.36);
  ctx.lineTo(cx + size * 0.46, cy - size * 0.32);
  ctx.stroke();
  ctx.restore();
}

// ============================================================================
// COVER 1 — Weathered Barn Doors (`barn_doors` / `ANY_COLOR`)
// ============================================================================

function drawOneBarnDoorHalf(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  side: 'left' | 'right',
) {
  const frameT = Math.max(3.2, Math.min(w, h) * 0.115);
  const innerX = x + frameT;
  const innerY = y + frameT;
  const innerW = Math.max(2, w - frameT * 2);
  const innerH = Math.max(2, h - frameT * 2);

  // Recessed interior vertical planks (color-neutral weathered gray-brown wood, NEVER barn red!)
  const plankCount = 3;
  const plankW = innerW / plankCount;
  const plankShades = ['#978673', '#8c7b69', '#9d8c78'];
  for (let i = 0; i < plankCount; i += 1) {
    ctx.fillStyle = plankShades[i % plankShades.length];
    ctx.fillRect(innerX + i * plankW, innerY, plankW + 0.4, innerH);
    if (i > 0) {
      ctx.strokeStyle = 'rgba(74, 53, 37, 0.48)';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(innerX + i * plankW, innerY);
      ctx.lineTo(innerX + i * plankW, innerY + innerH);
      ctx.stroke();
    }
  }

  // Subtle flat-illustrated weathered wood grain notches (2-3 tiny minimalist strokes per door)
  ctx.save();
  ctx.strokeStyle = 'rgba(74, 53, 37, 0.22)';
  ctx.lineWidth = 0.75;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(innerX + innerW * 0.22, innerY + innerH * 0.18);
  ctx.lineTo(innerX + innerW * 0.22, innerY + innerH * 0.34);
  ctx.moveTo(innerX + innerW * 0.72, innerY + innerH * 0.62);
  ctx.lineTo(innerX + innerW * 0.72, innerY + innerH * 0.82);
  ctx.stroke();
  ctx.restore();

  // Diagonal X-brace cross planks (clipped cleanly inside the door bay)
  ctx.save();
  ctx.beginPath();
  ctx.rect(innerX, innerY, innerW, innerH);
  ctx.clip();

  const braceW = Math.max(3.4, frameT * 0.82);
  const drawDiag = (x1: number, y1: number, x2: number, y2: number) => {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const len = Math.hypot(x2 - x1, y2 - y1) + braceW;
    ctx.save();
    ctx.translate((x1 + x2) * 0.5, (y1 + y2) * 0.5);
    ctx.rotate(angle);
    ctx.fillStyle = '#a59480';
    ctx.fillRect(-len * 0.5, -braceW * 0.5, len, braceW);
    // Soft top highlight edge on brace
    ctx.fillStyle = 'rgba(255, 248, 235, 0.16)';
    ctx.fillRect(-len * 0.5, -braceW * 0.5, len, braceW * 0.3);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.9;
    ctx.strokeRect(-len * 0.5, -braceW * 0.5, len, braceW);
    ctx.restore();
  };

  // Classic barn-door double X-brace (upper half & lower half separated by horizontal center rail)
  const midY = y + h * 0.5;
  const midRailH = Math.max(3.2, frameT * 0.88);
  drawDiag(innerX, innerY, innerX + innerW, midY - midRailH * 0.5);
  drawDiag(innerX + innerW, innerY, innerX, midY - midRailH * 0.5);
  drawDiag(innerX, midY + midRailH * 0.5, innerX + innerW, innerY + innerH);
  drawDiag(innerX + innerW, midY + midRailH * 0.5, innerX, innerY + innerH);

  // Horizontal middle rail across the door
  ctx.fillStyle = '#ab9a86';
  ctx.fillRect(x, midY - midRailH * 0.5, w, midRailH);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.9;
  ctx.strokeRect(x, midY - midRailH * 0.5, w, midRailH);
  ctx.restore();

  // Wooden outer perimeter frame rails of this door half (flush to rect, NO top sliding track/rollers!)
  ctx.fillStyle = '#aa9985';
  // Top rail
  ctx.fillRect(x, y, w, frameT);
  // Bottom rail
  ctx.fillRect(x, y + h - frameT, w, frameT);
  // Left stile
  ctx.fillRect(x, y, frameT, h);
  // Right stile
  ctx.fillRect(x + w - frameT, y, frameT, h);

  // Subtle top-left cel highlight & bottom-right shadow inside outer frame
  ctx.fillStyle = 'rgba(255, 248, 232, 0.18)';
  ctx.fillRect(x + 0.8, y + 0.8, w - 1.6, Math.max(1.2, frameT * 0.34));
  ctx.fillStyle = 'rgba(54, 35, 21, 0.16)';
  ctx.fillRect(x + 0.8, y + h - Math.max(1.4, frameT * 0.35), w - 1.6, Math.max(1.4, frameT * 0.35));

  // Inner frame ink rectangle
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.95;
  ctx.strokeRect(innerX, innerY, innerW, innerH);

  // Outer door half ink rectangle
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.3;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

  // Small dark-iron vertical door handle near center seam
  const handleW = Math.max(2.2, w * 0.085);
  const handleH = Math.max(7.5, h * 0.165);
  const handleX =
    side === 'left'
      ? x + w - frameT * 0.55 - handleW * 0.5
      : x + frameT * 0.55 - handleW * 0.5;
  const handleY = midY + midRailH * 0.55;
  roundedRectPath(ctx, handleX, handleY, handleW, handleH, handleW * 0.45);
  ctx.fillStyle = '#574c44';
  ctx.fill();
  ctx.strokeStyle = DARK_INK;
  ctx.lineWidth = 0.85;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.fillRect(handleX + handleW * 0.25, handleY + 1.4, Math.max(0.7, handleW * 0.24), handleH * 0.42);
}

function drawBarnDoorsCover(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  remaining: number,
  unlockT: number,
  reducedMotion: boolean,
) {
  const halfW = w * 0.5;
  const slideOffset = reducedMotion ? 0 : halfW * 0.86 * (unlockT * unlockT);

  ctx.save();
  // Clip strictly to the cover's exact flush grid footprint so opening doors never bleed over adjacent cubes
  ctx.beginPath();
  ctx.rect(x - 0.5, y - 0.5, w + 1, h + 1);
  ctx.clip();

  // Subtle inset backing shadow when doors begin sliding apart
  if (unlockT > 0.01 && !reducedMotion) {
    ctx.fillStyle = `rgba(54, 35, 21, ${(0.22 * (1 - unlockT)).toFixed(3)})`;
    ctx.fillRect(x, y, w, h);
  }

  // Left door half
  drawOneBarnDoorHalf(ctx, x - slideOffset, y, halfW, h, 'left');
  // Right door half
  drawOneBarnDoorHalf(ctx, x + halfW + slideOffset, y, halfW, h, 'right');

  // Crisp center seam emphasis while closed
  if (unlockT < 0.02) {
    ctx.strokeStyle = DARK_INK;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x + halfW, y + 0.5);
    ctx.lineTo(x + halfW, y + h - 0.5);
    ctx.stroke();
  }

  // Centered bold cream countdown number with crisp dark-brown outline (fades cleanly as doors open)
  if (remaining > 0 && unlockT < 0.65) {
    const numAlpha = Math.max(0, 1 - unlockT * 1.8);
    ctx.save();
    ctx.globalAlpha *= numAlpha;
    const label = String(remaining);
    const baseFont = Math.min(w, h) * (label.length >= 3 ? 0.31 : 0.36);
    drawOutlinedNumber(ctx, label, x + w * 0.5, y + h * 0.5, Math.max(12, baseFont), true);
    ctx.restore();
  }
  ctx.restore();
}

// ============================================================================
// COVER 2 — Sponsor-Ready Burlap Seed Sack (`seed_sack` / `SINGLE_COLOR`)
// ============================================================================

function traceSackSilhouette(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const padX = Math.max(1.2, w * 0.032);
  const padY = Math.max(1.2, h * 0.025);
  const left = x + padX;
  const right = x + w - padX;
  const top = y + padY;
  const bottom = y + h - padY;
  const earW = Math.min(w * 0.14, 9);
  const earH = Math.min(h * 0.09, 6);
  const waistInset = w * 0.045;

  ctx.beginPath();
  // Top pinched sack ear (top-left -> slightly dipped stitched top edge -> top-right ear)
  ctx.moveTo(left + earW * 0.25, top);
  ctx.quadraticCurveTo(x + w * 0.5, top + earH * 0.72, right - earW * 0.25, top);
  // Top-right folded corner
  ctx.quadraticCurveTo(right + padX * 0.3, top + earH * 0.35, right - waistInset, top + earH * 1.35);
  // Right gently bulging sack belly
  ctx.bezierCurveTo(
    right + padX * 0.2,
    y + h * 0.42,
    right + padX * 0.3,
    y + h * 0.72,
    right - earW * 0.15,
    bottom - earH * 0.4,
  );
  // Bottom-right corner ear -> slightly curved heavy bottom hem -> bottom-left corner ear
  ctx.quadraticCurveTo(right, bottom, right - earW * 0.75, bottom - earH * 0.22);
  ctx.quadraticCurveTo(x + w * 0.5, bottom + padY * 0.2, left + earW * 0.75, bottom - earH * 0.22);
  ctx.quadraticCurveTo(left, bottom, left + earW * 0.15, bottom - earH * 0.4);
  // Left gently bulging sack belly back to top-left corner
  ctx.bezierCurveTo(
    left - padX * 0.3,
    y + h * 0.72,
    left - padX * 0.2,
    y + h * 0.42,
    left + waistInset,
    top + earH * 1.35,
  );
  ctx.quadraticCurveTo(left - padX * 0.3, top + earH * 0.35, left + earW * 0.25, top);
  ctx.closePath();
}

function wrapSponsorHeaderLines(
  ctx: CanvasRenderingContext2D,
  rawLabel: string,
  maxWidth: number,
  isTightCell: boolean,
): { lines: string[]; fontSize: number } {
  const clean = (rawLabel || DEFAULT_SEED_SACK_BRAND_LABEL).trim().toUpperCase();
  const isDefaultBrand = clean === DEFAULT_SEED_SACK_BRAND_LABEL;

  // Compact gracefully on tight 360px / 5-cell sacks so text never clips or looks cramped
  let candidateLines: string[];
  if (isDefaultBrand) {
    candidateLines = isTightCell
      ? ['MIDWEST', 'SEED CO.']
      : ['POSTCARDS', 'FROM THE MIDWEST', 'SEED CO.'];
  } else {
    const words = clean.split(/\s+/).filter(Boolean);
    if (words.length <= 2) {
      candidateLines = words.length === 2 ? [words[0], words[1]] : [clean];
    } else {
      const mid = Math.ceil(words.length / 2);
      candidateLines = [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
    }
  }

  let fontSize = candidateLines.length >= 3 ? Math.max(4.8, maxWidth * 0.115) : Math.max(5.5, maxWidth * 0.145);
  for (let guard = 0; guard < 12; guard += 1) {
    ctx.font = `700 ${fontSize.toFixed(1)}px "Oswald", "Fredoka", system-ui, sans-serif`;
    const widest = Math.max(...candidateLines.map((line) => ctx.measureText(line).width));
    if (widest <= maxWidth || fontSize <= 4.4) break;
    fontSize *= Math.min(0.92, (maxWidth / Math.max(1, widest)) * 0.98);
  }

  // Fallback to crisp 2-line compact brand if default 3-line text still became too tiny
  if (isDefaultBrand && candidateLines.length === 3 && fontSize < 5.0) {
    candidateLines = ['MIDWEST', 'SEED CO.'];
    fontSize = Math.max(5.6, maxWidth * 0.15);
    for (let guard = 0; guard < 10; guard += 1) {
      ctx.font = `700 ${fontSize.toFixed(1)}px "Oswald", "Fredoka", system-ui, sans-serif`;
      const widest = Math.max(...candidateLines.map((line) => ctx.measureText(line).width));
      if (widest <= maxWidth || fontSize <= 4.8) break;
      fontSize *= 0.92;
    }
  }

  return { lines: candidateLines, fontSize };
}

function drawSeedSackCover(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  bandHex: string,
  brandLabel: string,
  remaining: number,
  unlockT: number,
  reducedMotion: boolean,
) {
  const liftY = reducedMotion ? 0 : -h * 0.16 * (1 - (1 - unlockT) * (1 - unlockT));
  const scale = reducedMotion ? 1 : 1 + 0.04 * unlockT;
  const cx = x + w * 0.5;
  const cy = y + h * 0.5 + liftY;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.translate(-w * 0.5, -h * 0.5);

  // 1. Cozy cartoon tan burlap fill
  traceSackSilhouette(ctx, 0, 0, w, h);
  const bodyGrad = ctx.createLinearGradient(0, 0, w, h);
  bodyGrad.addColorStop(0, '#e2cba2');
  bodyGrad.addColorStop(0.45, '#d5b98e');
  bodyGrad.addColorStop(1, '#c09f72');
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Clip interior features cleanly inside the sack silhouette
  ctx.save();
  traceSackSilhouette(ctx, 0, 0, w, h);
  ctx.clip();

  // Soft cel shadow along right/bottom sack contour
  ctx.fillStyle = 'rgba(110, 74, 38, 0.16)';
  ctx.fillRect(w * 0.84, 0, w * 0.2, h);
  ctx.fillRect(0, h * 0.86, w, h * 0.18);

  // Subtle flat-illustrated burlap stitch weave accents (minimalist, never photographic!)
  ctx.strokeStyle = 'rgba(122, 92, 60, 0.16)';
  ctx.lineWidth = 0.7;
  const weaveStep = Math.max(5.5, w * 0.12);
  for (let wy = h * 0.14; wy < h * 0.9; wy += weaveStep) {
    ctx.beginPath();
    ctx.moveTo(w * 0.08, wy);
    ctx.lineTo(w * 0.92, wy);
    ctx.stroke();
  }

  // Pinched top & bottom stitched hem lines
  ctx.strokeStyle = 'rgba(92, 63, 38, 0.55)';
  ctx.lineWidth = 0.95;
  ctx.setLineDash([2.4, 2.2]);
  ctx.beginPath();
  ctx.moveTo(w * 0.11, h * 0.105);
  ctx.quadraticCurveTo(w * 0.5, h * 0.135, w * 0.89, h * 0.105);
  ctx.moveTo(w * 0.12, h * 0.905);
  ctx.quadraticCurveTo(w * 0.5, h * 0.885, w * 0.88, h * 0.905);
  ctx.stroke();
  ctx.setLineDash([]);

  // 2. Bold horizontal colored band matching the exact required cube palette color
  const bandTop = h * 0.49;
  const bandH = h * 0.33;
  const lum = relativeLuminance(bandHex);
  const isVeryLightBand = lum > 0.78;

  ctx.fillStyle = bandHex;
  ctx.fillRect(0, bandTop, w, bandH);

  // Subtle cel sheen along top of band & depth along bottom of band
  ctx.fillStyle = isVeryLightBand ? 'rgba(160, 130, 96, 0.12)' : 'rgba(255, 255, 255, 0.14)';
  ctx.fillRect(0, bandTop, w, bandH * 0.24);
  ctx.fillStyle = 'rgba(42, 24, 10, 0.14)';
  ctx.fillRect(0, bandTop + bandH * 0.78, w, bandH * 0.22);

  // Crisp top & bottom dark-brown seams framing the band (keeps white/cream bands sharply distinct!)
  ctx.strokeStyle = isVeryLightBand ? INK : 'rgba(74, 53, 37, 0.65)';
  ctx.lineWidth = isVeryLightBand ? 1.25 : 0.95;
  ctx.beginPath();
  ctx.moveTo(0, bandTop);
  ctx.lineTo(w, bandTop);
  ctx.moveTo(0, bandTop + bandH);
  ctx.lineTo(w, bandTop + bandH);
  ctx.stroke();

  // 3. Sponsor-ready stacked header lettering above the colored band
  const headerMaxW = w * 0.76;
  const isTightCell = w < 58;
  const { lines, fontSize } = wrapSponsorHeaderLines(ctx, brandLabel, headerMaxW, isTightCell);
  ctx.font = `700 ${fontSize.toFixed(1)}px "Oswald", "Fredoka", system-ui, sans-serif`;
  ctx.fillStyle = DARK_INK;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lineH = fontSize * 1.16;
  const headerCenterY = h * 0.305;
  const startY = headerCenterY - ((lines.length - 1) * lineH) * 0.5;
  for (let i = 0; i < lines.length; i += 1) {
    ctx.fillText(lines[i], w * 0.5, startY + i * lineH);
  }

  // 4. Bold centered countdown number inside the colored horizontal band
  if (remaining > 0) {
    const label = String(remaining);
    const numSize = Math.min(bandH * 0.74, w * (label.length >= 3 ? 0.31 : 0.36));
    drawOutlinedNumber(ctx, label, w * 0.5, bandTop + bandH * 0.52, Math.max(11, numSize), !isVeryLightBand);
  }

  ctx.restore();

  // Crisp warm dark-brown outer ink outline of the sack
  traceSackSilhouette(ctx, 0, 0, w, h);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.45;
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.restore();
}

// ============================================================================
// COVER 3 — Dual-Color Iowa Barn Quilt (`barn_quilt` / `MULTI_COLOR`)
// ============================================================================

function drawBarnQuiltCover(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  colorA: string,
  remA: number,
  colorB: string,
  remB: number,
  unlockT: number,
  reducedMotion: boolean,
) {
  const scale = reducedMotion ? 1 : 1 - 0.1 * unlockT;
  const liftY = reducedMotion ? 0 : -h * 0.08 * unlockT;
  const cx = x + w * 0.5;
  const cy = y + h * 0.5 + liftY;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.translate(-w * 0.5, -h * 0.5);

  const frameT = Math.max(3.2, Math.min(w, h) * 0.068);
  const qx = frameT;
  const qy = frameT;
  const qw = w - frameT * 2;
  const qh = h - frameT * 2;

  // 1. Natural warm cedar wood outer frame
  ctx.fillStyle = '#a47041';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#be8a58';
  ctx.fillRect(0, 0, w, frameT * 0.45);
  ctx.fillRect(0, 0, frameT * 0.45, h);
  ctx.fillStyle = '#82552e';
  ctx.fillRect(0, h - frameT * 0.4, w, frameT * 0.4);
  ctx.fillRect(w - frameT * 0.4, 0, frameT * 0.4, h);

  // Subtle corner miter joints
  ctx.strokeStyle = 'rgba(74, 53, 37, 0.55)';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(qx, qy);
  ctx.moveTo(w, 0);
  ctx.lineTo(qx + qw, qy);
  ctx.moveTo(0, h);
  ctx.lineTo(qx, qy + qh);
  ctx.moveTo(w, h);
  ctx.lineTo(qx + qw, qy + qh);
  ctx.stroke();

  // 2. Bold geometric Ohio Star / pinwheel quilt border in exact 2 required colors + warm cream
  ctx.save();
  ctx.beginPath();
  ctx.rect(qx, qy, qw, qh);
  ctx.clip();

  ctx.fillStyle = CREAM;
  ctx.fillRect(qx, qy, qw, qh);

  // Plaque bounds centered inside quilt (spacious ~58% width/height for crystal-clear stacked counters on 360px!)
  const plaqueFrac = 0.58;
  const pw = qw * plaqueFrac;
  const ph = qh * plaqueFrac;
  const px = qx + (qw - pw) * 0.5;
  const py = qy + (qh - ph) * 0.5;
  const qMidX = qx + qw * 0.5;
  const qMidY = qy + qh * 0.5;
  const bW = px - qx; // border band width
  const bH = py - qy; // border band height

  const fillTri = (x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, fill: string) => {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.72;
    ctx.lineJoin = 'round';
    ctx.stroke();
  };

  // Four corner half-square triangles (crisp pinwheel symmetry: Color B top-left/bottom-right, Color A top-right/bottom-left)
  // Top-left corner
  fillTri(qx, qy, px, qy, qx, py, colorB);
  fillTri(px, qy, px, py, qx, py, colorA);
  // Top-right corner
  fillTri(px + pw, qy, qx + qw, qy, qx + qw, py, colorA);
  fillTri(px + pw, qy, qx + qw, py, px + pw, py, colorB);
  // Bottom-right corner
  fillTri(qx + qw, py + ph, qx + qw, qy + qh, px + pw, qy + qh, colorB);
  fillTri(px + pw, py + ph, qx + qw, py + ph, px + pw, qy + qh, colorA);
  // Bottom-left corner
  fillTri(qx, py + ph, px, qy + qh, qx, qy + qh, colorA);
  fillTri(qx, py + ph, px, py + ph, px, qy + qh, colorB);

  // Top center star chevron band (between px and px+pw)
  const topThird = pw * 0.33;
  fillTri(px, qy, px + topThird, py, px, py, colorA);
  fillTri(px + pw, qy, px + pw, py, px + pw - topThird, py, colorA);
  fillTri(qMidX, qy, px + pw - topThird, py, px + topThird, py, colorB);

  // Bottom center star chevron band
  fillTri(px, qy + qh, px, py + ph, px + topThird, py + ph, colorA);
  fillTri(px + pw, qy + qh, px + pw - topThird, py + ph, px + pw, py + ph, colorA);
  fillTri(qMidX, qy + qh, px + topThird, py + ph, px + pw - topThird, py + ph, colorB);

  // Left center star chevron band (between py and py+ph)
  const sideThird = ph * 0.33;
  fillTri(qx, py, px, py, px, py + sideThird, colorB);
  fillTri(qx, py + ph, px, py + ph - sideThird, px, py + ph, colorB);
  fillTri(qx, qMidY, px, py + sideThird, px, py + ph - sideThird, colorA);

  // Right center star chevron band
  fillTri(qx + qw, py, px + pw, py + sideThird, px + pw, py, colorB);
  fillTri(qx + qw, py + ph, px + pw, py + ph, px + pw, py + ph - sideThird, colorB);
  fillTri(qx + qw, qMidY, px + pw, py + ph - sideThird, px + pw, py + sideThird, colorA);

  // 3. Solid warm cream inner square plaque separating counters cleanly from the quilt pattern
  const plaqueRadius = Math.max(2.2, Math.min(bW, bH) * 0.16);
  roundedRectPath(ctx, px, py, pw, ph, plaqueRadius);
  ctx.fillStyle = CREAM;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Subtle horizontal divider rule between the two stacked rows
  ctx.strokeStyle = 'rgba(74, 53, 37, 0.16)';
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.moveTo(px + pw * 0.12, qMidY);
  ctx.lineTo(px + pw * 0.88, qMidY);
  ctx.stroke();

  // 4. Two vertically stacked counter rows inside the cream plaque: [colored cube icon] [bold dark-brown count]
  const rows: Array<{ hex: string; rem: number; rowY: number }> = [
    { hex: colorA, rem: remA, rowY: py + ph * 0.275 },
    { hex: colorB, rem: remB, rowY: py + ph * 0.735 },
  ];
  const iconSize = Math.max(8.5, Math.min(ph * 0.32, pw * 0.27));
  const numFont = Math.max(9.5, Math.min(ph * 0.34, pw * 0.31));
  const iconX = px + pw * 0.26;
  const textX = px + pw * 0.68;

  for (const row of rows) {
    const done = row.rem <= 0;
    drawMiniCubeIcon(ctx, iconX, row.rowY, iconSize, row.hex, done);
    if (done) {
      drawCheckmark(ctx, textX, row.rowY, iconSize * 0.9);
    } else {
      const remLabel = String(row.rem);
      const fitFont = remLabel.length >= 3 ? numFont * 0.86 : numFont;
      ctx.save();
      ctx.font = `800 ${fitFont.toFixed(1)}px "Fredoka", "Nunito", system-ui, sans-serif`;
      ctx.fillStyle = DARK_INK;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(remLabel, textX, row.rowY + 0.5);
      ctx.restore();
    }
  }

  ctx.restore();

  // Inner & outer wooden frame ink outlines
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.0;
  ctx.strokeRect(qx, qy, qw, qh);
  ctx.lineWidth = 1.45;
  ctx.strokeRect(0.6, 0.6, w - 1.2, h - 1.2);

  ctx.restore();
}

// ============================================================================
// Public Entrypoint: Renders One Midwest Board Cover Flush to `cover.rect`
// ============================================================================

export function drawBoardCover(
  ctx: CanvasRenderingContext2D,
  cover: BoardCover,
  gridLeft: number,
  gridTop: number,
  cell: number,
  lift: number,
  options?: {
    alpha?: number;
    scale?: number;
    unlockProgress?: number;
    reducedMotion?: boolean;
  },
) {
  const alpha = options?.alpha ?? 1;
  if (alpha <= 0.005) return;
  const scale = options?.scale ?? 1;
  const unlockT = Math.max(0, Math.min(1, options?.unlockProgress ?? 0));
  const reducedMotion = Boolean(options?.reducedMotion);

  const x = gridLeft + cover.rect.c0 * cell;
  const y = gridTop + cover.rect.r0 * cell - lift;
  const w = (cover.rect.c1 - cover.rect.c0 + 1) * cell;
  const h = (cover.rect.r1 - cover.rect.r0 + 1) * cell;
  const cx = x + w * 0.5;
  const cy = y + h * 0.5;

  ctx.save();
  ctx.globalAlpha *= alpha * (1 - unlockT);

  if (Math.abs(scale - 1) > 0.0005) {
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.translate(-cx, -cy);
  }

  // Soft flush grounding rim beneath bottom edge (strictly inside horizontal width)
  if (unlockT < 0.15) {
    ctx.fillStyle = 'rgba(54, 35, 21, 0.2)';
    ctx.fillRect(x + 1.2, y + h - 0.6, Math.max(0, w - 2.4), 2.1);
  }

  if (cover.kind === 'barn_doors') {
    const rem = cover.requirements[0]?.remaining ?? 0;
    drawBarnDoorsCover(ctx, x, y, w, h, rem, unlockT, reducedMotion);
  } else if (cover.kind === 'seed_sack') {
    const req = cover.requirements[0];
    const bandHex = req && req.color !== 'any' ? req.color : '#4d8c40';
    drawSeedSackCover(
      ctx,
      x,
      y,
      w,
      h,
      bandHex,
      cover.brandLabel ?? DEFAULT_SEED_SACK_BRAND_LABEL,
      req?.remaining ?? 0,
      unlockT,
      reducedMotion,
    );
  } else {
    const reqA = cover.requirements[0];
    const reqB = cover.requirements[1];
    const colorA = reqA && reqA.color !== 'any' ? reqA.color : '#e64833';
    const colorB = reqB && reqB.color !== 'any' ? reqB.color : '#3888e8';
    drawBarnQuiltCover(
      ctx,
      x,
      y,
      w,
      h,
      colorA,
      reqA?.remaining ?? 0,
      colorB,
      reqB?.remaining ?? 0,
      unlockT,
      reducedMotion,
    );
  }

  ctx.restore();
}
