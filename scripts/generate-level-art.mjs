// AI-powered Level Art Generator (Colony-Flow Style Board + Gemini 3.8 Flash Vision -> Nano Banana 2.1 ->
// Staged Exact Pixel Grid Snap -> Deterministic Board-Health Gate + Blind Gemini Vision Critique -> Atomic Commit).
//
// Usage:
//   npm run art:generate -- madison-1,madison-2
//   npm run art:generate -- dickinson-9 --ref-image path/to/clear-tower.jpg --hint "iconic stone lookout tower on turquoise lake"
//   npm run art:generate -- allamakee-10 --stage-only --shape square --outline dark --hint "bold bear effigy mound in bright emerald grass"
//   npm run art:generate -- allamakee-2 --from-image reports/ai-art/allamakee-eagle.nb3.png --stage-only --shape cutout --outline dark
//   npm run art:generate -- --commit-staged all-passed
//   npm run art:generate -- --commit-staged allamakee-effigy,boone-coal
//   npm run art:generate -- --photo public/postcards/foo.jpg --scene my-scene --title "Title" --story "Story"
//
// Optional flags:
//   --from-image <path>     100% offline mode (no GEMINI_API_KEY needed): skip Steps 1, 2, and 4b and snap <path> directly
//                           with grid-fit snapping + deterministic board-health check into reports/ai-art/<sceneId>.*.
//   --stage-only            Run pipeline and save reports/ai-art/<sceneId>.staged.json WITHOUT touching src/art/campaign-art.json.
//   --commit-staged <list>  Merge staged boards into src/art/campaign-art.json in ONE atomic write. Accepts comma-separated
//                           sceneIds or level keys, or "all-passed" to commit every passing *.staged.json. Refuses passed=false
//                           unless --allow-low-score is also passed. Supports --dry-run to validate without writing.
//   --ref-image <path>      Use an alternate cleaner reference photo for inspiration without modifying public/postcards/.
//   --use-photo-ref         Allow passing the inspiration photo into Nano Banana (still style-anchored to style-board.jpg).
//   --no-photo-ref          Never pass the inspiration photo into Nano Banana (concept-only painting).
//   --style-board <path>    Override Colony Flow visual style sheet (default: docs/colony-flow-references/style-board.jpg).
//   --shape <mode>          auto | cutout | stamp | circle | square
//   --outline <mode>        auto | dark | colored | none
//   --colors <n>            Override target palette size (4..12; default 6-7 with dark outline).
//   --min-tiles <n>         Minimum tiles per color cluster in snapper (default: 8).
//   --hint <text>           Creative art-direction hint for Step 1 & Step 2 (or concept label in --from-image mode).
//   --size <n>              Override target board side length (e.g. 26..38, hard max 40).
//   --max-attempts <n>      Max generate + critique retry attempts (default: 3).
//   --min-score <n>         Minimum blind visual critique score (1-10) required to commit (default: 7.5).
//   --allow-low-score       Escape hatch: commit best attempt with a loud warning even if below quality gate.
//   --skip-critique         Skip blind Gemini Vision critique (still runs deterministic muddy-blob health gate).
//   --dry-run               Preview/validate without writing campaign-art.json or staged artifacts.
//   --skip-existing         Skip levels that already have reports/ai-art/<sceneId>.plan.json (or passed .staged.json in --stage-only).
//
// Reads GEMINI_API_KEY from environment or gitignored .env.local (never hardcoded).
// Writes raw Nano Banana images + board previews + critique plans to gitignored reports/ai-art/ and atomically
// updates src/art/campaign-art.json ONLY after passing the quality gate.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { buildSync } from 'esbuild';
import sharp from 'sharp';

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const VISION_MODEL = 'gemini-3.8-flash';
const IMAGE_MODEL = 'gemini-nano-banana-2.1';
const OUT_DIR = path.join('reports', 'ai-art');
const CAMPAIGN_ART_PATH = path.join('src', 'art', 'campaign-art.json');
const DEFAULT_STYLE_BOARD = path.join('docs', 'colony-flow-references', 'style-board.jpg');
const DEFAULT_DARK_OUTLINE_HEX = '#2a2233';

function loadApiKey() {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY.trim();
  for (const envFile of ['.env.local', '.env']) {
    if (!fs.existsSync(envFile)) continue;
    const text = fs.readFileSync(envFile, 'utf8');
    const m = text.match(/^GEMINI_API_KEY=(.+)$/m);
    if (m?.[1]?.trim()) return m[1].trim();
  }
  console.error('Error: GEMINI_API_KEY not found in environment or .env.local');
  process.exit(1);
}

const args = process.argv.slice(2);
const VALUE_FLAGS = new Set([
  '--shape',
  '--outline',
  '--colors',
  '--min-tiles',
  '--hint',
  '--size',
  '--photo',
  '--from-image',
  '--scene',
  '--title',
  '--location',
  '--county',
  '--story',
  '--tier',
  '--ref-image',
  '--style-board',
  '--max-attempts',
  '--min-score',
  '--commit-staged',
]);

const option = (flag, fallback = null) => {
  const idx = args.indexOf(flag);
  return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : fallback;
};

function firstPositionalArg() {
  for (let i = 0; i < args.length; i += 1) {
    const tok = args[i];
    if (VALUE_FLAGS.has(tok)) {
      i += 1;
      continue;
    }
    if (tok.startsWith('--')) continue;
    return tok;
  }
  return '';
}

const shapeOverride = option('--shape', 'auto'); // auto | cutout | stamp | circle | square
const outlineOverride = option('--outline', 'auto'); // auto | dark | colored | none
const colorsOverride = Number(option('--colors', '0')) || 0;
const minTilesOverride = Math.max(1, Math.min(40, Math.round(Number(option('--min-tiles', '8')) || 8)));
const hintOverride = option('--hint', '');
const sizeOverride = Number(option('--size', '0')) || 0;
const refImageOverride = option('--ref-image', null);
const fromImagePath = option('--from-image', null);
const styleBoardPath = option('--style-board', DEFAULT_STYLE_BOARD);
const forceUsePhotoRef = args.includes('--use-photo-ref');
const forceNoPhotoRef = args.includes('--no-photo-ref');
const maxAttempts = Math.max(1, Math.min(5, Math.round(Number(option('--max-attempts', '3')) || 3)));
const minCritiqueScore = Math.max(1, Math.min(10, Number(option('--min-score', '7.5')) || 7.5));
const allowLowScore = args.includes('--allow-low-score');
const skipCritique = args.includes('--skip-critique');
const dryRun = args.includes('--dry-run');
const skipExisting = args.includes('--skip-existing');
const stageOnly = args.includes('--stage-only');
const hasCommitStagedFlag = args.includes('--commit-staged');
const commitStagedArg = option('--commit-staged', null);
const standalonePhoto = option('--photo');

if (hasCommitStagedFlag && (!commitStagedArg || commitStagedArg.startsWith('--'))) {
  console.error('Error: --commit-staged requires a comma-separated list of sceneIds/keys or "all-passed".');
  process.exit(1);
}
if (refImageOverride && !fs.existsSync(refImageOverride)) {
  console.error(`Error: --ref-image file not found: ${refImageOverride}`);
  process.exit(1);
}
if (fromImagePath && !fs.existsSync(fromImagePath)) {
  console.error(`Error: --from-image file not found: ${fromImagePath}`);
  process.exit(1);
}

const API_KEY = hasCommitStagedFlag || Boolean(fromImagePath) ? '' : loadApiKey();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function extractJsonObject(rawText) {
  const trimmed = String(rawText ?? '').trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error(`Model did not return valid JSON: ${trimmed.slice(0, 220)}`);
  }
}

const RETRYABLE_HTTP_STATUSES = new Set([429, 500, 502, 503, 504]);
const MAX_GEMINI_RETRIES = 4;

function parseRetryAfterMs(headerVal) {
  if (!headerVal) return 0;
  const secs = Number(headerVal);
  if (Number.isFinite(secs) && secs > 0) return Math.min(60_000, Math.round(secs * 1000));
  const atMs = Date.parse(headerVal);
  if (Number.isFinite(atMs)) return Math.min(60_000, Math.max(0, atMs - Date.now()));
  return 0;
}

function backoffWithJitterMs(attempt, retryAfterMs = 0) {
  const baseMs = Math.min(32_000, 2500 * 2 ** attempt); // 2.5s, 5s, 10s, 20s
  const jitterMs = Math.round(Math.random() * 1800);
  return Math.max(baseMs, retryAfterMs) + jitterMs;
}

async function callGemini(model, body, attempt = 0) {
  let res;
  try {
    res = await fetch(`${API_BASE}/${model}:generateContent`, {
      method: 'POST',
      headers: {
        'x-goog-api-key': API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  } catch (err) {
    if (attempt < MAX_GEMINI_RETRIES) {
      const wait = backoffWithJitterMs(attempt);
      const msg = err instanceof Error ? err.message : String(err);
      console.log(`  (${model} network error "${msg.slice(0, 80)}", retry ${attempt + 1}/${MAX_GEMINI_RETRIES} in ${(wait / 1000).toFixed(1)}s...)`);
      await sleep(wait);
      return callGemini(model, body, attempt + 1);
    }
    throw err;
  }
  if (RETRYABLE_HTTP_STATUSES.has(res.status) && attempt < MAX_GEMINI_RETRIES) {
    const retryAfterMs = parseRetryAfterMs(res.headers.get('retry-after'));
    const wait = backoffWithJitterMs(attempt, retryAfterMs);
    console.log(`  (${model} HTTP ${res.status}, retry ${attempt + 1}/${MAX_GEMINI_RETRIES} in ${(wait / 1000).toFixed(1)}s...)`);
    await sleep(wait);
    return callGemini(model, body, attempt + 1);
  }
  const text = await res.text();
  if (!res.ok) throw new Error(`${model} HTTP ${res.status}: ${text.slice(0, 320)}`);
  return JSON.parse(text);
}

async function encodePhotoForApi(photoPath, maxDim = 768, quality = 84) {
  const buf = await sharp(photoPath)
    .resize(maxDim, maxDim, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality })
    .toBuffer();
  return buf.toString('base64');
}

async function loadStyleBoardReference() {
  if (!styleBoardPath || !fs.existsSync(styleBoardPath)) return null;
  // Keep crisp up to 1200px so Gemini Vision & Nano Banana see the exact chunky pixel density and 1px dark plum outlines.
  const b64 = await encodePhotoForApi(styleBoardPath, 1200, 88);
  return { path: styleBoardPath, b64 };
}

function defaultSizeForTier(tier, step) {
  if (typeof step === 'number' && step >= 1 && step <= 10) {
    if (step <= 2) return 26;   // Steps 1-2: snappy Easy openers
    if (step <= 4) return 28;   // Steps 3-4: crisp early-Normal
    if (step <= 6) return 30;   // Steps 5-6: mid-county Normal
    if (step === 7) return 32;  // Step 7: ramp into late-county challenge
    if (step === 8) return 34;  // Step 8: large showcase (1,156 tiles)
    if (step === 9) return 35;  // Step 9: 35x35 showcase (1,225 tiles)
    return 36;                  // Step 10: 36x36 County Finale (1,296 tiles; --size 38 optional)
  }
  if (tier === 'Easy') return 26;
  if (tier === 'Normal') return 30;
  if (tier === 'Hard') return 34;
  return 36;
}

/* ---------- Deterministic Board-Health / Muddy-Blob Analyzer ---------- */
const toLinear = (c) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

function hexToRgb(hex) {
  const clean = String(hex ?? '#888888').replace(/^#/, '');
  if (clean.length === 3) return [0, 1, 2].map((i) => parseInt(clean[i] + clean[i], 16));
  return [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16) || 0);
}

function rgbToLab([r, g, b]) {
  const [lr, lg, lb] = [toLinear(r), toLinear(g), toLinear(b)];
  const x = (lr * 0.4124 + lg * 0.3576 + lb * 0.1805) / 0.95047;
  const y = lr * 0.2126 + lg * 0.7152 + lb * 0.0722;
  const z = (lr * 0.0193 + lg * 0.1192 + lb * 0.9505) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

const labDistance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function rgbToHsl([r, g, b]) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const mx = Math.max(rn, gn, bn);
  const mn = Math.min(rn, gn, bn);
  const d = mx - mn;
  const l = (mx + mn) / 2;
  let h = 0;
  let s = 0;
  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (mx === rn) h = ((gn - bn) / d) % 6;
    else if (mx === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h = Math.round(h * 60);
    if (h < 0) h += 360;
  }
  return [h, s, l];
}

function isDarkInkRgb(rgb) {
  const [L, a, b] = rgbToLab(rgb);
  const C = Math.hypot(a, b);
  if (L < 14 && C < 22) return true;
  if (L < 25 && C < 14) return true;
  if (L < 27 && C < 20 && a >= -2 && a <= 17 && b >= -16 && b <= 3) return true;
  return false;
}

function isMuddyRgb(rgb) {
  const [h, s, l] = rgbToHsl(rgb);
  const [L] = rgbToLab(rgb);
  if (isDarkInkRgb(rgb)) return false;
  if (L > 72) return false;
  if (h >= 5 && h <= 50 && l >= 0.12 && l <= 0.46 && s >= 0.14 && s <= 0.75) return true;
  if (h > 50 && h <= 78 && l <= 0.44 && s <= 0.60) return true;
  if ((h >= 325 || h < 5) && l >= 0.14 && l <= 0.34 && s <= 0.45) return true;
  if (s < 0.14 && L >= 20 && L <= 58) return true;
  return false;
}

function isCleanBackdropRgb(rgb) {
  if (isMuddyRgb(rgb)) return false;
  const [h, s, l] = rgbToHsl(rgb);
  const [L, a, b] = rgbToLab(rgb);
  if (L >= 76) return true;
  if (h >= 175 && h <= 245 && l >= 0.40 && s >= 0.25) return true;
  if (h >= 210 && h <= 285 && Math.hypot(a, b) >= 26 && l >= 0.15) return true;
  return false;
}

function isVividRgb(rgb) {
  if (isMuddyRgb(rgb)) return false;
  const [, s, l] = rgbToHsl(rgb);
  const [, a, b] = rgbToLab(rgb);
  return Math.hypot(a, b) >= 32 && l >= 0.28 && l <= 0.86 && s >= 0.32;
}

/** Deterministic board-health gate on the snapped { rows, legend } grid. */
function evaluateBoardHealth(rows, legend, expectedOutlineStyle) {
  const H = rows.length;
  const W = rows[0]?.length ?? 0;
  const grid = rows.map((row) => [...row]);
  const rgbMap = {};
  const labMap = {};
  for (const [k, hex] of Object.entries(legend)) {
    rgbMap[k] = hexToRgb(hex);
    labMap[k] = rgbToLab(rgbMap[k]);
  }

  let totalTiles = 0;
  for (let r = 0; r < H; r += 1) {
    for (let c = 0; c < W; c += 1) {
      if (grid[r][c] !== '.') totalTiles += 1;
    }
  }
  const colorCount = Object.keys(legend).length;

  // Strip procedural uniform 1px/2px outer border rim before measuring interior readability.
  const ext = Array.from({ length: H }, () => new Uint8Array(W));
  const eq = [];
  const pushExt = (r, c) => {
    if (r < 0 || c < 0 || r >= H || c >= W || ext[r][c] || grid[r][c] !== '.') return;
    ext[r][c] = 1;
    eq.push([r, c]);
  };
  for (let c = 0; c < W; c += 1) {
    pushExt(0, c);
    pushExt(H - 1, c);
  }
  for (let r = 0; r < H; r += 1) {
    pushExt(r, 0);
    pushExt(r, W - 1);
  }
  for (let qi = 0; qi < eq.length; qi += 1) {
    const [r, c] = eq[qi];
    pushExt(r - 1, c);
    pushExt(r + 1, c);
    pushExt(r, c - 1);
    pushExt(r, c + 1);
  }

  const exposed = [];
  for (let r = 0; r < H; r += 1) {
    for (let c = 0; c < W; c += 1) {
      const ch = grid[r][c];
      if (ch === '.') continue;
      const isExp =
        r === 0 || r === H - 1 || c === 0 || c === W - 1 ||
        ext[r - 1][c] || ext[r + 1][c] || ext[r][c - 1] || ext[r][c + 1];
      if (isExp) exposed.push([r, c, ch]);
    }
  }
  const expCounts = {};
  for (const [, , ch] of exposed) expCounts[ch] = (expCounts[ch] ?? 0) + 1;
  const topExp = Object.entries(expCounts).sort((a, b) => b[1] - a[1])[0];
  const isRim = Array.from({ length: H }, () => new Uint8Array(W));
  if (topExp && topExp[1] / Math.max(1, exposed.length) >= 0.72 && !isDarkInkRgb(rgbMap[topExp[0]])) {
    const rimCh = topExp[0];
    for (const [r, c, ch] of exposed) if (ch === rimCh) isRim[r][c] = 1;
    for (let r = 0; r < H; r += 1) {
      for (let c = 0; c < W; c += 1) {
        if (grid[r][c] === rimCh && !isRim[r][c] && (r <= 1 || r >= H - 2 || c <= 1 || c >= W - 2)) {
          isRim[r][c] = 1;
        }
      }
    }
  }

  const counts = {};
  const borderInteriorCounts = {};
  let interiorTotal = 0;
  let muddyTiles = 0;
  let darkInkTiles = 0;
  let darkDullTiles = 0;
  let veryDarkTiles = 0;
  let borderInteriorTotal = 0;

  for (let r = 0; r < H; r += 1) {
    for (let c = 0; c < W; c += 1) {
      const ch = grid[r][c];
      if (ch === '.' || isRim[r][c]) continue;
      interiorTotal += 1;
      counts[ch] = (counts[ch] ?? 0) + 1;
      const rgb = rgbMap[ch];
      const [L, a, b] = labMap[ch];
      const C = Math.hypot(a, b);
      if (isMuddyRgb(rgb)) muddyTiles += 1;
      if (isDarkInkRgb(rgb)) darkInkTiles += 1;
      if (L < 28 && C < 30) darkDullTiles += 1;
      if (L < 24) veryDarkTiles += 1;
      if (r <= 2 || r >= H - 3 || c <= 2 || c >= W - 3) {
        borderInteriorCounts[ch] = (borderInteriorCounts[ch] ?? 0) + 1;
        borderInteriorTotal += 1;
      }
    }
  }

  const denom = Math.max(1, interiorTotal);
  const bgChars = new Set();
  for (const [ch, cnt] of Object.entries(borderInteriorCounts)) {
    const share = cnt / Math.max(1, borderInteriorTotal);
    if ((cnt >= 10 && isCleanBackdropRgb(rgbMap[ch])) || (share >= 0.32 && !isMuddyRgb(rgbMap[ch]) && labMap[ch][0] >= 35)) {
      bgChars.add(ch);
    }
  }

  const darkOutlineShare = darkInkTiles / denom;
  const treatDarkAsOutline = darkOutlineShare <= 0.28;
  let fgTotal = 0;
  for (const [ch, cnt] of Object.entries(counts)) {
    if (!bgChars.has(ch) && !(treatDarkAsOutline && isDarkInkRgb(rgbMap[ch]))) {
      fgTotal += cnt;
    }
  }
  fgTotal = Math.max(1, fgTotal);

  const vis = new Uint8Array(H * W);
  let largestBlob = 0;
  let largestBlobHex = '';
  let largestMudBlob = 0;
  let largestMudBlobHex = '';
  for (let r = 0; r < H; r += 1) {
    for (let c = 0; c < W; c += 1) {
      const idx = r * W + c;
      const ch = grid[r][c];
      if (
        ch === '.' || isRim[r][c] || vis[idx] ||
        bgChars.has(ch) || (treatDarkAsOutline && isDarkInkRgb(rgbMap[ch]))
      ) continue;
      const q = [[r, c]];
      vis[idx] = 1;
      let sz = 0;
      for (let qi = 0; qi < q.length; qi += 1) {
        const [cr, cc] = q[qi];
        sz += 1;
        for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const nr = cr + dr;
          const nc = cc + dc;
          if (nr >= 0 && nc >= 0 && nr < H && nc < W && !isRim[nr][nc] && !vis[nr * W + nc] && grid[nr][nc] === ch) {
            vis[nr * W + nc] = 1;
            q.push([nr, nc]);
          }
        }
      }
      if (sz > largestBlob) {
        largestBlob = sz;
        largestBlobHex = legend[ch];
      }
      const [L, a, b] = labMap[ch];
      const isDarkGloom = !treatDarkAsOutline && L < 28 && Math.hypot(a, b) < 30;
      if ((isMuddyRgb(rgbMap[ch]) || isDarkGloom) && sz > largestMudBlob) {
        largestMudBlob = sz;
        largestMudBlobHex = legend[ch];
      }
    }
  }

  const vividBuckets = new Set();
  for (const [ch, cnt] of Object.entries(counts)) {
    if (cnt / denom >= 0.015 && isVividRgb(rgbMap[ch])) {
      const [h] = rgbToHsl(rgbMap[ch]);
      vividBuckets.add(Math.floor(((h + 15) % 360) / 36));
    }
  }

  let edgeSum = 0;
  let edgeCount = 0;
  let lowContrastEdges = 0;
  for (let r = 0; r < H; r += 1) {
    for (let c = 0; c < W; c += 1) {
      const ch = grid[r][c];
      if (ch === '.' || isRim[r][c]) continue;
      for (const [dr, dc] of [[0, 1], [1, 0]]) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < H && nc < W && !isRim[nr][nc] && grid[nr][nc] !== '.' && grid[nr][nc] !== ch) {
          const d = labDistance(labMap[ch], labMap[grid[nr][nc]]);
          edgeSum += d;
          edgeCount += 1;
          if (d < 22) lowContrastEdges += 1;
        }
      }
    }
  }

  const meanEdgeContrast = edgeCount ? edgeSum / edgeCount : 0;
  const lowContrastEdgeShare = edgeCount ? lowContrastEdges / edgeCount : 0;
  const mudShare = muddyTiles / denom;
  const darkGloomShare = Math.max(0, darkDullTiles / denom - (treatDarkAsOutline ? darkOutlineShare : 0));
  const excessVeryDark = Math.max(0, veryDarkTiles / denom - 0.35);
  const combinedMud = Math.min(1, mudShare + darkGloomShare * 0.55 + excessVeryDark * 0.5);
  const largestBlobShare = largestBlob / fgTotal;
  const largestMudBlobShare = largestMudBlob / fgTotal;
  const hasCutout = rows.some((row) => row.includes('.'));

  const silhouetteClarity = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        (Math.min(meanEdgeContrast, 55) / 55) * 35 +
          (1 - lowContrastEdgeShare) * 20 +
          (Math.min(vividBuckets.size, 3) / 3) * 15 +
          (1 - Math.min(1, combinedMud / 0.45)) * 30 -
          Math.max(0, largestMudBlobShare - 0.22) * 55 -
          Math.max(0, largestBlobShare - 0.42) * 30 +
          (hasCutout && combinedMud < 0.15 ? 10 : 0),
      ),
    ),
  );

  const failures = [];
  if (totalTiles < 130) {
    failures.push(`Too few tiles (${totalTiles} < 130; possible background wipeout)`);
  }
  if (colorCount < 4) {
    failures.push(`Too few distinct colors (${colorCount} < 4)`);
  }
  if (mudShare >= 0.30 || (mudShare >= 0.24 && largestMudBlobShare >= 0.25) || combinedMud >= 0.38) {
    failures.push(
      `Muddy/dark palette collapse (mudShare=${Math.round(mudShare * 100)}%, darkGloom=${Math.round(darkGloomShare * 100)}%, mudBlob=${Math.round(largestMudBlobShare * 100)}% ${largestMudBlobHex || largestBlobHex})`,
    );
  }
  if (largestMudBlobShare >= 0.30 || (largestBlobShare > 0.42 && silhouetteClarity < 85)) {
    failures.push(
      `Giant featureless foreground blob (${Math.round(largestBlobShare * 100)}% of foreground is ${largestBlobHex || 'one color'})`,
    );
  }
  if (vividBuckets.size < 2 && mudShare >= 0.15) {
    failures.push(`Too few vivid contrasting hues (${vividBuckets.size} vivid hue sector(s) with ${Math.round(mudShare * 100)}% mud)`);
  }
  if (silhouetteClarity < 62) {
    failures.push(`Low silhouette clarity (${silhouetteClarity}/100, meanEdgeΔE=${meanEdgeContrast.toFixed(1)})`);
  }
  if (expectedOutlineStyle === 'dark' && darkOutlineShare < 0.025) {
    failures.push(`Dark 1px outline vanished during snap (darkOutlineShare=${Math.round(darkOutlineShare * 100)}%)`);
  }
  if (expectedOutlineStyle === 'dark' && darkOutlineShare > 0.38) {
    failures.push(`Excessive dark ink fill (${Math.round(darkOutlineShare * 100)}% of interior tiles — use bright fills with thin 1px outlines)`);
  }

  return {
    passed: failures.length === 0,
    tiles: totalTiles,
    colors: colorCount,
    mudShare: Number(mudShare.toFixed(3)),
    darkGloomShare: Number(darkGloomShare.toFixed(3)),
    largestBlobShare: Number(largestBlobShare.toFixed(3)),
    largestMudBlobShare: Number(largestMudBlobShare.toFixed(3)),
    largestBlobHex,
    hueDiversity: vividBuckets.size,
    meanEdgeContrast: Number(meanEdgeContrast.toFixed(1)),
    darkOutlineShare: Number(darkOutlineShare.toFixed(3)),
    silhouetteClarity,
    failures,
  };
}

/** Step 1: Gemini Vision analyzes the Colony Flow style sheet + inspiration photo + story and designs a crisp concept. */
async function analyzePhotoToConcept(item, styleBoard, retryFeedback = null) {
  const inspirationPath = item.refImagePath || item.photoPath;
  const photoB64 = await encodePhotoForApi(inspirationPath);
  const shapeRule =
    shapeOverride !== 'auto'
      ? `MUST use shape="${shapeOverride}".`
      : item.preferredShape
        ? `Strongly prefer shape="${item.preferredShape}" to keep chapter variety fresh.`
        : `Choose naturally between "cutout", "stamp", "circle", or "square".`;

  const outlineRule =
    outlineOverride !== 'auto'
      ? `MUST use outlineStyle="${outlineOverride}".`
      : `Choose outlineStyle following Colony Flow's actual ~75-80% dark-outline standard:
- "dark" (~75-80%, DEFAULT): crisp 1px dark plum/charcoal ink outline (#2a2233 / #2c1e2e) around the outer silhouette AND separating every major internal color zone so adjacent colors NEVER fuse into blobs! ALWAYS prefer "dark" for buildings, stone/timber landmarks, animals, mascots, food, vehicles, and objects.
- "colored" (~10-15%): deep saturated darker-hue edge lines ONLY when bright complementary colors naturally separate with zero brown/olive overlap.
- "none" (~10%): flat color blocks ONLY for ultra-graphic geometric motifs (stained-glass quilts, suns, rainbow stripes) where every adjacent zone has huge hue + luminance contrast.`;

  const retryBlock = retryFeedback
    ? `\nPREVIOUS ATTEMPT FAILED THE QUALITY GATE — YOU MUST FIX EVERY ISSUE BELOW ON THIS ATTEMPT:
- Previous concept: "${retryFeedback.previousConcept}"
- Blind viewer saw: "${retryFeedback.critique?.blindGuess ?? 'N/A'}" (score: ${retryFeedback.critique?.score ?? 'N/A'}/10, muddy: ${retryFeedback.critique?.isMuddyOrBlob ?? 'N/A'})
- Deterministic board-health issues: ${retryFeedback.health?.failures?.length ? retryFeedback.health.failures.join('; ') : 'none'}
- Visual critique issues: ${retryFeedback.critique?.issues?.length ? retryFeedback.critique.issues.join('; ') : 'none'}
- Mandatory fix advice: ${retryFeedback.critique?.fixAdvice || 'Simplify silhouette, switch to clean bright solid/sky backdrop, use crisp 1px dark plum outlines (#2a2233), brighten stone/wood to sunlit tan/cream, remove all muddy brown/olive zones and foreground clutter.'}\n`
    : '';

  const styleSheetIntro = styleBoard
    ? `IMAGE 1 is our Colony Flow Visual Style Reference Sheet (6 real top-performing puzzle boards). Study its EXACT visual DNA:
- True native ~24x24 to ~30x30 chunky mosaic pixel density (large crisp square pixel blocks — NEVER blurry 80x80 mini-paintings!).
- ONE unmistakable, centered hero subject occupying ~65-80% of the canvas.
- Clean, bright, airy or solid backgrounds (pure white, icy sky blue, turquoise sky, pastel pink, sunny coral, or shaped cutout medallion) with razor-sharp figure-ground separation.
- Crisp 1px dark plum/charcoal outlines (#2a2233 / #46334a) separating color regions so shapes NEVER merge into blobs.
- 5-7 vivid, high-contrast candy / toy-box colors — ZERO muddy browns, olive-on-brown, or overcast gloom!
(Ignore the small game-play UI overlays like numbers/keys/chests in the reference sheet; NEVER put text, numbers, locks, or grid lines in your artwork.)

IMAGE 2 is the real-life inspiration photo for this Iowa level — treat IMAGE 2 as THEMATIC INSPIRATION ONLY, NEVER copy its camera angle, foreground obstructions, dark shadows, or literal photographic clutter!`
    : `The attached image is the real-life inspiration photo for this Iowa level — treat it as THEMATIC INSPIRATION ONLY, NEVER copy its camera angle, foreground obstructions, dark shadows, or literal photographic clutter!`;

  const prompt = `You are the lead pixel-art director for "Postcards from the Midwest", a joyful pixel-art puzzle game matching Colony Flow's iconic 0.1-second readability.

${styleSheetIntro}

Level details:
- Level Title: ${item.name}
- Location: ${item.location}, ${item.county}
- Story: ${item.history}
- Difficulty Tier: ${item.tier}
- Target Board Size: ${item.targetSize}x${item.targetSize} pixels
${item.refImagePath ? '- Note: The designer supplied a curated landmark reference photo for IMAGE 2.' : ''}
${hintOverride ? `- Creative Direction Hint from designer (HIGH PRIORITY): ${hintOverride}` : ''}
${retryBlock}
CRITICAL ANTI-BLOB & COLONY-FLOW RULES:
1. ${shapeRule}
2. ${outlineRule}
3. STRICTLY FORBIDDEN (zero tolerance!):
   - NEVER copy foreground tree trunks, overhanging leafy branches, bushes, utility poles, power lines, parking lots, cars, or crowded horizon clutter from the photo!
   - NEVER use overcast gray skies, muddy brown-on-brown, dark olive-on-brown, or low-contrast dark shadows!
   - NEVER paint a dense 80x80 realistic mini-landscape — paint at TRUE NATIVE ~${Math.min(36, Math.max(24, item.targetSize - 2))}x${Math.min(36, Math.max(24, item.targetSize - 2))} chunky pixel density so every pixel block is big, bold, and unmistakable!
   - ZERO accidental tiny/garbled text, ZERO watermarks, ZERO game UI overlays, ZERO grid lines! (Deliberate bold chunky 3-5 letter graphic word-art like "IOWA", "1UP", "SURF", or "LOVE" paired with an emblem/character is allowed ONLY when explicitly requested in the Creative Direction Hint.)
4. SINGLE HERO SUBJECT + CLEAN BRIGHT BACKDROP:
   - Center ONE unmistakable, iconic hero subject filling ~68-82% of the square (e.g., an iconic stone lookout tower silhouette, cute Iowa mascot, cozy vintage object, vibrant food, or bold architectural landmark) with clean open breathing room around it.
   - Use a clean, bright, airy/solid backdrop (pure crisp white, sunny sky blue, turquoise lake & sky, pastel pink/mint, or hot-magenta #FF00FF for shape="cutout").
   - When depicting stone, brick, or timber landmarks, brighten stone to warm sunlit cream/sandstone (#f2dec0 / #e5c48c), make roofs/timber crisp deep chocolate or barn red, outline EVERY major edge in 1px dark plum (#2a2233), and pair with vivid turquoise water, sunny sky blue, or bright emerald grass!
5. PALETTE DISCIPLINE:
   - Choose 5 to 7 vivid, high-contrast candy/toy-box colors with wide perceptual separation (never 3 similar browns or 3 similar dull greens).
6. CRITICAL SHAPE & FRAMING RULES (NEVER double-frame!):
   - If shape="cutout": center ONE bold, chunky subject filling ~82-86% of the square on a completely FLAT, SOLID pure hot-magenta (#FF00FF) background with NO shadows or gradients on the magenta.
   - If shape="stamp" or shape="circle" or shape="square": paint a FULL-BLEED, EDGE-TO-EDGE 1:1 pixel-art scene filling 100% of the square — NEVER paint a postage stamp border, scalloped edge, circle frame, collage layout, or slate outer margin (our post-processor adds the stamp/circle mask cleanly!).
7. PHOTO REFERENCE POLICY ("usePhotoReference"):
   - First report "photoOcclusions" (list any foreground tree trunks, branches, shadows, poles, cars, overcast skies, or clutter in IMAGE 2, or "none") and "photoHasCleanSilhouette" (true ONLY if IMAGE 2 shows a single bright, unobstructed landmark/object silhouette with NO blocking foreground tree trunks or clutter).
   - Set "usePhotoReference": false by default! Set it to true ONLY when IMAGE 2 has a crystal-clear unobstructed iconic landmark silhouette ("photoHasCleanSilhouette": true) that Nano Banana needs for architectural shape accuracy.
8. In "imagePrompt", write a vivid, concrete 1:1 retro pixel-art prompt for Nano Banana specifying:
   - True chunky ~${Math.min(36, Math.max(24, item.targetSize - 2))}x${Math.min(36, Math.max(24, item.targetSize - 2))} native pixel-art grid feel (big flat square pixels, crisp nearest-neighbor look, NO tiny brick/shingle/leaf noise)
   - Exact centered hero silhouette and unobstructed composition (explicitly banning foreground trees/trunks/branches/clutter)
   - Exact 5-7 vivid colors by name (bright sunlit tones, ZERO muddy brown-on-brown)
   - Exact outline treatment ("crisp 1px dark plum-charcoal outlines (#2a2233) separating every color zone" / "vivid darker-hue colored edge outlines" / "crisp flat high-contrast color blocks, no outlines")
   - Explicit footer: "Single 1:1 FULL-BLEED edge-to-edge pixel illustration, ZERO borders, ZERO frames, ZERO collage panels, ZERO pixel grid lines, ZERO text, ZERO numbers."

Return ONLY valid JSON matching this schema:
{
  "photoElements": "brief list of main visual components seen in the real photo",
  "photoOcclusions": "foreground tree trunks, shadows, poles, overcast sky, clutter seen in the photo (or 'none')",
  "photoHasCleanSilhouette": false,
  "concept": "short catchy title of the creative pixel-art board concept (4-8 words)",
  "shape": "cutout" | "stamp" | "circle" | "square",
  "outlineStyle": "dark" | "colored" | "none",
  "targetColors": 6,
  "usePhotoReference": false,
  "imagePrompt": "full image generation prompt for Nano Banana"
}`;

  const parts = [];
  if (styleBoard) {
    parts.push({ inlineData: { mimeType: 'image/jpeg', data: styleBoard.b64 } });
  }
  parts.push({ inlineData: { mimeType: 'image/jpeg', data: photoB64 } });
  parts.push({ text: prompt });

  const data = await callGemini(VISION_MODEL, {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: retryFeedback ? 0.65 : 0.72,
    },
  });

  const rawText = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  const plan = extractJsonObject(rawText);

  if (shapeOverride !== 'auto') plan.shape = shapeOverride;
  if (outlineOverride !== 'auto') plan.outlineStyle = outlineOverride;
  if (!['cutout', 'stamp', 'circle', 'square'].includes(plan.shape)) plan.shape = item.preferredShape || 'square';
  if (!['dark', 'colored', 'none'].includes(plan.outlineStyle)) plan.outlineStyle = 'dark';
  plan.targetColors = Math.max(5, Math.min(7, Math.round(Number(plan.targetColors) || 6)));
  plan.photoHasCleanSilhouette = Boolean(plan.photoHasCleanSilhouette);
  plan.photoOcclusions = String(plan.photoOcclusions ?? 'none').trim() || 'none';

  // Enforce safe usePhotoReference policy: false by default unless explicitly opted in or crystal-clear silhouette.
  const noOcclusions = /^none\b/i.test(plan.photoOcclusions);
  if (forceNoPhotoRef) {
    plan.usePhotoReference = false;
  } else if (forceUsePhotoRef) {
    plan.usePhotoReference = true;
  } else if (item.refImagePath) {
    plan.usePhotoReference = Boolean(plan.usePhotoReference && plan.photoHasCleanSilhouette);
  } else {
    plan.usePhotoReference = Boolean(plan.usePhotoReference && plan.photoHasCleanSilhouette && noOcclusions);
  }

  return { plan, photoB64 };
}

/** Step 2: Nano Banana 2.1 paints the crisp chunky Colony-Flow pixel-art sprite. */
async function paintPixelArt(plan, photoB64, item, styleBoard, outBasePath, retryFeedback = null) {
  const nativeGridTarget = Math.min(36, Math.max(24, item.targetSize - 2));
  const outlineDirective =
    plan.outlineStyle === 'dark'
      ? 'Draw crisp 1-pixel-wide dark plum-charcoal outlines (#2a2233) separating the silhouette and all major color zones so neighboring regions NEVER blur or fuse.'
      : plan.outlineStyle === 'colored'
        ? 'Use crisp saturated darker-hue pixel outlines separating regions with strong hue contrast (no muddy browns).'
        : 'Use ultra-clean flat contrasting color blocks with razor-sharp pixel edges and huge luminance/hue contrast.';

  const retryDirective = retryFeedback?.critique?.fixAdvice
    ? `\nCRITICAL FIX FROM PREVIOUS REVIEW: ${retryFeedback.critique.fixAdvice}`
    : '';

  const styleAnchorText = styleBoard
    ? `IMAGE 1 is the Colony Flow pixel-art STYLE REFERENCE (6 individual game boards). Match its exact chunky ~${nativeGridTarget}x${nativeGridTarget} pixel density (large flat crisp square pixels, simple bold readable shapes), clean bright airy/solid backdrop, vivid 5-7 toy-box color separation, and crisp dark-plum outlines. Paint ONLY ONE single 1:1 full-bleed artwork — DO NOT copy the 3x2 grid layout, DO NOT draw tile bevels/grid lines, DO NOT draw any game UI keys, locks, chests, numbers, question marks, or borders!`
    : `Paint ONE single 1:1 full-bleed chunky ~${nativeGridTarget}x${nativeGridTarget} retro pixel-art game sprite matching Colony Flow's 0.1-second readability (large crisp square pixel blocks, clean bright background, 5-7 vivid high-contrast toy-box colors, ZERO borders, ZERO grid lines, ZERO text/numbers).`;

  const photoRefText =
    plan.usePhotoReference && photoB64
      ? `\n${styleBoard ? 'IMAGE 2' : 'The attached photo'} is ONLY a loose architectural silhouette reference for the hero subject — DO NOT copy its photorealistic textures, dark shadows, overcast lighting, foreground tree trunks, branches, or muddy browns! Translate the hero silhouette 100% into the clean chunky outlined candy-colored pixel art style of ${styleBoard ? 'IMAGE 1' : 'Colony Flow'}.`
      : '';

  const fullPrompt = `${styleAnchorText}${photoRefText}

ARTWORK BRIEF:
${plan.imagePrompt}

MANDATORY EXECUTION RULES:
- Native chunky ~${nativeGridTarget}x${nativeGridTarget} pixel-art feel: every painted pixel is large, flat, and cleanly aligned on a coarse pixel grid (NEVER 80x80 high-res pixel painting!).
- ${outlineDirective}
- Clean, bright, unobstructed backdrop — ZERO foreground tree trunks/branches blocking the subject, ZERO muddy brown-on-brown or dark olive blobs.
- Single centered 1:1 full-bleed illustration — ZERO frames, ZERO stamp borders, ZERO collage splits, ZERO tile grid lines, ZERO text, ZERO letters, ZERO numbers.${retryDirective}`;

  const parts = [];
  if (styleBoard) {
    parts.push({ inlineData: { mimeType: 'image/jpeg', data: styleBoard.b64 } });
  }
  if (plan.usePhotoReference && photoB64) {
    parts.push({ inlineData: { mimeType: 'image/jpeg', data: photoB64 } });
  }
  parts.push({ text: fullPrompt });

  const data = await callGemini(IMAGE_MODEL, {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      responseModalities: ['IMAGE'],
      imageConfig: { aspectRatio: '1:1' },
    },
  });

  const respParts = data.candidates?.[0]?.content?.parts || [];
  const imgPart = respParts.find((p) => p.inlineData?.data);
  if (!imgPart) {
    const txt = respParts.map((p) => p.text || '').join(' ');
    throw new Error(`Nano Banana returned no image (${txt.slice(0, 160)})`);
  }
  const ext = imgPart.inlineData.mimeType?.includes('png') ? 'png' : 'jpg';
  const rawPath = `${outBasePath}.${ext}`;
  fs.mkdirSync(path.dirname(rawPath), { recursive: true });
  fs.writeFileSync(rawPath, Buffer.from(imgPart.inlineData.data, 'base64'));
  return { rawPath, ext };
}

/** Step 3: Stage-snap generated pixel art via illustration-to-board.mjs (--no-write) so campaign-art.json stays untouched until validated. */
function snapToStagedBoard(rawPath, plan, item, previewPath, boardJsonPath) {
  const targetSize = sizeOverride || item.targetSize;
  const cmdArgs = ['scripts/illustration-to-board.mjs', rawPath, item.sceneId];
  const minFit = item.tier === 'Easy' ? Math.max(22, targetSize - 4) : Math.max(24, targetSize - 4);
  const maxFit = item.tier === 'Easy' ? Math.min(36, Math.max(targetSize, 28)) : Math.min(38, Math.max(targetSize, 34));

  if (plan.shape === 'stamp') {
    // Grid-fit inner illustration first so 1px dark outlines stay grid-aligned instead of aliasing on fixed widths.
    const stampPad = plan.outlineStyle === 'dark' ? 3 : 2;
    const outerMax = sizeOverride ? Math.min(40, sizeOverride) : Math.min(38, Math.max(targetSize, 34));
    const innerMax = Math.max(18, outerMax - stampPad * 2);
    const innerMin = Math.max(18, Math.min(innerMax - 2, innerMax - 6));
    cmdArgs.push('--width', 'fit', '--range', `${innerMin},${Math.min(34, innerMax)}`, '--max', String(outerMax), '--shape', 'stamp', '--no-key');
  } else if (plan.shape === 'circle') {
    // Grid-fit inner illustration first before circular masking so 1px dark outlines remain unbroken.
    const circleMax = sizeOverride ? Math.min(40, sizeOverride) : Math.min(38, Math.max(targetSize, 34));
    const circleMin = Math.max(24, circleMax - 6);
    cmdArgs.push('--width', 'fit', '--range', `${circleMin},${Math.min(38, circleMax + 2)}`, '--max', String(circleMax), '--shape', 'circle', '--no-key');
  } else if (plan.shape === 'cutout') {
    cmdArgs.push('--width', 'fit', '--range', `${minFit},${Math.min(38, maxFit + 2)}`, '--max', String(maxFit), '--shape', 'cutout', '--key', 'auto');
  } else {
    cmdArgs.push('--width', 'fit', '--range', `${minFit},${Math.min(38, maxFit + 2)}`, '--max', String(maxFit), '--no-key');
  }

  const maxBaseColors = item.tier === 'Easy' ? 7 : 8;
  const extraSlot = plan.outlineStyle === 'dark' || plan.outlineStyle === 'colored' ? 1 : 0;
  const snapColors =
    colorsOverride > 0
      ? Math.max(4, Math.min(12, Math.round(colorsOverride)))
      : Math.min(maxBaseColors, Math.max(5, plan.targetColors + extraSlot));
  cmdArgs.push('--colors', String(snapColors));
  cmdArgs.push('--merge', plan.outlineStyle === 'colored' ? '13' : plan.outlineStyle === 'dark' ? '14' : '15');
  cmdArgs.push('--vivid', '--min-tiles', String(minTilesOverride), '--preview', previewPath, '--board-json', boardJsonPath, '--no-write');

  if (item.tier !== 'Easy') {
    cmdArgs.push('--ensure-peel');
    if (item.tier === 'Hard' || item.tier === 'Super Hard') {
      cmdArgs.push('--peel-max', '2');
    }
  }
  if (plan.outlineStyle === 'dark') {
    cmdArgs.push('--preserve-outline', '--outline-hex', DEFAULT_DARK_OUTLINE_HEX);
  }

  const out = execFileSync(process.execPath, cmdArgs, { encoding: 'utf8' });
  const staged = JSON.parse(fs.readFileSync(boardJsonPath, 'utf8'));
  return { previewPath, boardJsonPath, out: out.trim(), staged };
}

/** Step 4b: Blind Gemini Vision Critique on the actual snapped *-board.png (WITHOUT telling it the level title or concept!). */
async function blindCritiqueBoard(previewPath, styleBoard) {
  const boardB64 = await encodePhotoForApi(previewPath, 768, 92);
  const parts = [{ inlineData: { mimeType: 'image/jpeg', data: boardB64 } }];
  if (styleBoard) {
    parts.push({ inlineData: { mimeType: 'image/jpeg', data: styleBoard.b64 } });
  }

  const prompt = `You are a brutally honest mobile puzzle-game art QA reviewer.

IMAGE 1 is an ACTUAL final snapped pixel-art puzzle board (~24x24 to 34x34 tiles) that players will see on a phone screen.
${styleBoard ? 'IMAGE 2 is our Colony Flow quality bar (6 crisp, joyful, instant-read boards).' : ''}

You are NOT told what IMAGE 1 is supposed to depict — this is a BLIND 0.5-second recognition test!
Judge IMAGE 1 strictly on what your eyes ACTUALLY see:
1. "blindGuess": In 2 to 6 concrete words, what specific object, animal, landmark, food, or scene do you unmistakably recognize in 0.5 seconds? If it looks like a muddy blob, abstract patch, noisy mess, or you have to squint/guess, say "unreadable blob" or "unclear muddy shapes"!
2. "instantReadability": true ONLY if a casual player recognizes a clear, charming subject in under 0.5 seconds.
3. "isMuddyOrBlob": true if browns/olives/dark colors fuse together into a blob, foreground trees/clutter obscure the subject, or adjacent colors bleed together without separation.
4. "hasCleanBackground": true if the background is clean, bright, airy, or a crisp cutout with strong figure-ground contrast.
5. "score": strict 1.0 to 10.0 quality score against Colony Flow clarity:
   - 9.0–10.0: Iconic instant-read gem matching Colony Flow's best boards (crisp outlines, vivid candy colors, unmistakable silhouette, zero mud).
   - 7.5–8.9: Clean, charming, clearly recognizable in 0.5s, bright palette, passes quality bar.
   - 5.0–7.4: Recognizable only after squinting, cluttered, dull/muddy colors, noisy edges, or weak silhouette (REJECT & RETRY).
   - 1.0–4.9: Muddy brown/dark blob, fused colors, or unreadable mess (HARD REJECT).
6. "issues": array of 0-4 short concrete visual defects (e.g., "brown roof and brown tree fused into one blob", "no dark outline separating roof from walls", "too noisy/cluttered").
7. "fixAdvice": 1-2 concrete visual art-direction instructions for regenerating a dramatically clearer board (empty string if score >= 9).

Return ONLY valid JSON:
{
  "blindGuess": "concrete 2-6 word identification",
  "instantReadability": true,
  "isMuddyOrBlob": false,
  "hasCleanBackground": true,
  "score": 8.0,
  "issues": [],
  "fixAdvice": ""
}`;

  parts.push({ text: prompt });

  const data = await callGemini(VISION_MODEL, {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.15,
    },
  });

  const rawText = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  const critique = extractJsonObject(rawText);
  return {
    blindGuess: String(critique.blindGuess ?? 'unreadable blob').trim(),
    instantReadability: Boolean(critique.instantReadability),
    isMuddyOrBlob: Boolean(critique.isMuddyOrBlob),
    hasCleanBackground: Boolean(critique.hasCleanBackground),
    score: Math.max(1, Math.min(10, Number(critique.score) || 1)),
    issues: Array.isArray(critique.issues) ? critique.issues.map(String).slice(0, 6) : [],
    fixAdvice: String(critique.fixAdvice ?? '').trim(),
  };
}

function writeFileAtomic(targetPath, content) {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.tmp.${process.pid}.${Date.now()}.${Math.floor(Math.random() * 1e6)}`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  fs.renameSync(tmpPath, targetPath);
}

/** Validate a staged board payload before committing it into src/art/campaign-art.json. */
function validateStagedBoard(staged, sourceLabel) {
  if (!staged || typeof staged !== 'object') {
    throw new Error(`${sourceLabel}: staged JSON is not an object`);
  }
  const sceneId = typeof staged.sceneId === 'string' ? staged.sceneId.trim() : '';
  if (!sceneId) {
    throw new Error(`${sourceLabel}: missing non-empty sceneId`);
  }
  const { rows, legend } = staged;
  if (!Array.isArray(rows) || rows.length < 8 || rows.length > 40) {
    throw new Error(`${sourceLabel} (${sceneId}): rows must be an array of 8..40 strings`);
  }
  const side = rows.length;
  if (!legend || typeof legend !== 'object' || Array.isArray(legend)) {
    throw new Error(`${sourceLabel} (${sceneId}): legend must be a plain object`);
  }
  const usedChars = new Set();
  let tiles = 0;
  for (let r = 0; r < side; r += 1) {
    const row = rows[r];
    if (typeof row !== 'string' || row.length !== side) {
      throw new Error(`${sourceLabel} (${sceneId}): row ${r} must be a string of length ${side}`);
    }
    for (const ch of row) {
      if (ch === '.') continue;
      tiles += 1;
      usedChars.add(ch);
      const hex = legend[ch];
      if (typeof hex !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(hex)) {
        throw new Error(`${sourceLabel} (${sceneId}): legend['${ch}'] is missing or not a valid #rrggbb hex`);
      }
    }
  }
  if (tiles < 1) {
    throw new Error(`${sourceLabel} (${sceneId}): board has 0 non-empty tiles`);
  }
  if (usedChars.size < 4) {
    throw new Error(`${sourceLabel} (${sceneId}): board uses only ${usedChars.size} color(s) (minimum 4)`);
  }
  const cleanLegend = Object.fromEntries([...usedChars].map((ch) => [ch, legend[ch]]));
  return {
    sceneId,
    key: typeof staged.key === 'string' && staged.key ? staged.key : sceneId,
    rows,
    legend: cleanLegend,
    side,
    tiles,
    colors: usedChars.size,
    passed: Boolean(staged.passed),
    health: staged.health ?? null,
    critique: staged.critique ?? null,
    attemptUsed: staged.attemptUsed ?? null,
    sourceLabel,
  };
}

/** Atomically merge one or more validated boards into src/art/campaign-art.json in a single write. */
function commitBoardsToCampaignArt(entries) {
  let library = {};
  if (fs.existsSync(CAMPAIGN_ART_PATH)) {
    library = JSON.parse(fs.readFileSync(CAMPAIGN_ART_PATH, 'utf8'));
  }
  for (const entry of entries) {
    library[entry.sceneId] = { rows: entry.rows, legend: entry.legend };
  }
  const sorted = Object.fromEntries(Object.keys(library).sort().map((key) => [key, library[key]]));
  writeFileAtomic(CAMPAIGN_ART_PATH, `${JSON.stringify(sorted, null, 1)}\n`);
}

/** Atomically commit a single validated board entry into src/art/campaign-art.json. */
function commitBoardToCampaignArt(sceneId, rows, legend) {
  commitBoardsToCampaignArt([{ sceneId, rows, legend }]);
}

/** Load and atomically merge staged boards from reports/ai-art/*.staged.json into src/art/campaign-art.json. */
function runCommitStaged(spec) {
  if (!fs.existsSync(OUT_DIR)) {
    console.error(`Error: staged directory not found: ${OUT_DIR}`);
    process.exit(1);
  }
  const allStagedFiles = fs
    .readdirSync(OUT_DIR)
    .filter((name) => name.endsWith('.staged.json'))
    .sort()
    .map((name) => path.join(OUT_DIR, name));

  const parsedAll = [];
  for (const filePath of allStagedFiles) {
    try {
      const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      parsedAll.push({ filePath, raw });
    } catch (err) {
      if (spec === 'all-passed') {
        console.error(`Error reading ${filePath}: ${err instanceof Error ? err.message : String(err)}`);
        process.exit(1);
      }
    }
  }

  const selected = [];
  if (spec === 'all-passed') {
    const skipped = [];
    for (const item of parsedAll) {
      if (item.raw?.passed === true) selected.push(item);
      else skipped.push(`${item.raw?.sceneId || path.basename(item.filePath)} (passed=false)`);
    }
    if (skipped.length) {
      console.log(`Skipping ${skipped.length} non-passing staged file(s): ${skipped.join(', ')}`);
    }
    if (selected.length === 0) {
      console.error(`No passing *.staged.json files found in ${OUT_DIR}.`);
      process.exit(1);
    }
  } else {
    const tokens = [...new Set(spec.split(',').map((s) => s.trim()).filter(Boolean))];
    if (tokens.length === 0) {
      console.error('Error: --commit-staged list is empty.');
      process.exit(1);
    }
    const missing = [];
    for (const tok of tokens) {
      const directPath = path.join(OUT_DIR, `${tok}.staged.json`);
      let match = null;
      if (fs.existsSync(directPath)) {
        match = { filePath: directPath, raw: JSON.parse(fs.readFileSync(directPath, 'utf8')) };
      } else {
        match = parsedAll.find((item) => item.raw?.sceneId === tok || item.raw?.key === tok) ?? null;
      }
      if (!match) {
        missing.push(tok);
      } else {
        selected.push(match);
      }
    }
    if (missing.length) {
      console.error(`Error: missing staged file(s) in ${OUT_DIR} for: ${missing.join(', ')}`);
      process.exit(1);
    }
  }

  const validated = [];
  const refused = [];
  for (const item of selected) {
    const entry = validateStagedBoard(item.raw, item.filePath);
    if (!entry.passed && !allowLowScore) {
      refused.push(
        `${entry.sceneId} (key=${entry.key}, clarity=${entry.health?.silhouetteClarity ?? '?'}/100, critique=${entry.critique?.score ?? '?'}/10)`,
      );
      continue;
    }
    validated.push(entry);
  }

  if (refused.length) {
    console.error(
      `Refused to commit ${refused.length} non-passing staged board(s) (pass --allow-low-score to override):\n  - ${refused.join('\n  - ')}`,
    );
    process.exit(1);
  }

  // Deduplicate by sceneId in case both a key and sceneId were listed
  const uniqueMap = new Map();
  for (const entry of validated) uniqueMap.set(entry.sceneId, entry);
  const toCommit = [...uniqueMap.values()];

  console.log(`${dryRun ? '[DRY-RUN] Validated' : 'Committing'} ${toCommit.length} staged board(s) -> ${CAMPAIGN_ART_PATH}:`);
  for (const entry of toCommit) {
    const warn = !entry.passed ? ' [WARNING: BELOW QUALITY GATE via --allow-low-score]' : '';
    const clarityStr = entry.health?.silhouetteClarity != null ? `clarity=${entry.health.silhouetteClarity}/100` : 'clarity=?';
    const scoreStr =
      entry.critique?.score != null
        ? `critique=${Number(entry.critique.score).toFixed(1)}/10`
        : entry.critique?.mode
          ? `critique=${entry.critique.mode}`
          : 'critique=skipped';
    console.log(`  - ${entry.sceneId} (${entry.key}): ${entry.side}x${entry.side}, ${entry.colors} colors, ${entry.tiles} tiles, ${clarityStr}, ${scoreStr}${warn}`);
  }

  if (dryRun) {
    console.log('\nDry-run complete — src/art/campaign-art.json untouched.');
    return;
  }

  commitBoardsToCampaignArt(toCommit);

  const committedAt = new Date().toISOString();
  for (const entry of toCommit) {
    const planFile = path.join(OUT_DIR, `${entry.sceneId}.plan.json`);
    if (fs.existsSync(planFile)) {
      try {
        const planData = JSON.parse(fs.readFileSync(planFile, 'utf8'));
        planData.committed = true;
        planData.committedAt = committedAt;
        writeFileAtomic(planFile, `${JSON.stringify(planData, null, 2)}\n`);
      } catch {
        // leave plan file intact if unreadable
      }
    }
  }

  console.log(`\nAtomically committed ${toCommit.length} board(s) into ${CAMPAIGN_ART_PATH}.`);
}

function safeUnlink(filePath) {
  try {
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // ignore temp cleanup errors
  }
}

function attemptRank(rec) {
  const passBonus = rec.passed ? 1000 : 0;
  const healthBonus = rec.health.passed ? 200 : 0;
  const critiqueScore = rec.critique ? rec.critique.score * 10 : rec.health.silhouetteClarity;
  return passBonus + healthBonus + critiqueScore + rec.health.silhouetteClarity * 0.25;
}

// Resolve targets: either standalone --photo or campaign level keys/prefixes
async function resolveTargets() {
  if (standalonePhoto || (fromImagePath && !firstPositionalArg())) {
    const srcImg = standalonePhoto || fromImagePath;
    const sceneId = option('--scene') || path.basename(srcImg, path.extname(srcImg)).replace(/\.nb\d+$/i, '');
    return [
      {
        key: sceneId,
        sceneId,
        name: option('--title', sceneId),
        location: option('--location', 'Iowa'),
        county: option('--county', 'Iowa'),
        history: option('--story', ''),
        tier: option('--tier', 'Normal'),
        photoPath: srcImg,
        refImagePath: refImageOverride,
        targetSize: sizeOverride || 28,
        preferredShape: null,
      },
    ];
  }

  const filterArg = firstPositionalArg();
  if (!filterArg) {
    console.error('Usage: npm run art:generate -- madison-1,madison-2  OR  npm run art:generate -- madison');
    process.exit(1);
  }
  const filters = filterArg.split(',').filter(Boolean);

  // Load campaign levels & ILLUSTRATED art map from src/levels.ts
  const levelsSrc = fs.readFileSync('src/levels.ts', 'utf8');
  const artKeyMap = new Map();
  for (const m of levelsSrc.matchAll(/'([a-z]+-\d+)':\s*\{\s*art:\s*'([^']+)'/g)) {
    artKeyMap.set(m[1], m[2]);
  }
  const bundle = buildSync({
    entryPoints: ['src/game.ts'],
    bundle: true,
    format: 'esm',
    write: false,
    loader: { '.json': 'json' },
  });
  const engine = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

  // Balanced shape rhythm per 10-step chapter, gently rotated by chapter so every county feels fresh
  const CHAPTER_RHYTHMS = [
    ['stamp', 'cutout', 'square', 'square', 'cutout', 'cutout', 'cutout', 'square', 'circle', 'stamp'],
    ['cutout', 'stamp', 'cutout', 'square', 'circle', 'square', 'cutout', 'stamp', 'square', 'circle'],
    ['stamp', 'cutout', 'circle', 'cutout', 'square', 'stamp', 'square', 'cutout', 'circle', 'stamp'],
  ];

  return engine.LEVELS.filter((lv) => filters.some((f) => lv.key === f || lv.key.startsWith(`${f}-`))).map((lv) => {
    const rhythm = CHAPTER_RHYTHMS[(lv.chapter ?? 0) % CHAPTER_RHYTHMS.length];
    return {
      key: lv.key,
      sceneId: artKeyMap.get(lv.key) || lv.key,
      name: lv.name,
      location: lv.location,
      county: lv.county,
      history: lv.history,
      tier: lv.difficulty.tier,
      photoPath: path.join('public', lv.photo),
      refImagePath: refImageOverride,
      targetSize: sizeOverride || defaultSizeForTier(lv.difficulty.tier, lv.chapterStep),
      preferredShape: rhythm[(lv.chapterStep - 1) % rhythm.length],
    };
  });
}

if (hasCommitStagedFlag) {
  runCommitStaged(commitStagedArg);
  process.exit(0);
}

const targets = await resolveTargets();
if (targets.length === 0) {
  console.error('No matching campaign levels found.');
  process.exit(1);
}

if (fromImagePath) {
  if (targets.length !== 1) {
    console.error(`Error: --from-image expects exactly 1 target level, matched ${targets.length}.`);
    process.exit(1);
  }
  const item = targets[0];
  const resolvedShape = shapeOverride !== 'auto' ? shapeOverride : item.preferredShape || 'square';
  const resolvedOutline = outlineOverride !== 'auto' ? outlineOverride : 'dark';
  const targetColors = colorsOverride > 0 ? Math.max(4, Math.min(12, Math.round(colorsOverride))) : 6;
  const plan = {
    mode: 'from-image',
    sourceImage: fromImagePath,
    concept: hintOverride || item.name,
    shape: resolvedShape,
    outlineStyle: resolvedOutline,
    targetColors,
    usePhotoReference: false,
  };

  console.log(
    `Offline Image Snapper (--from-image, zero API calls): ${item.key} (${item.sceneId}) — ${item.name}\n` +
      `  Source image   : ${fromImagePath}\n` +
      `  Style          : shape=${plan.shape}, outline=${plan.outlineStyle}, colors=${colorsOverride > 0 ? colorsOverride : `${targetColors}${resolvedOutline === 'dark' ? '+1' : ''}`}, minTiles=${minTilesOverride}${stageOnly ? ', stageOnly' : ''}${dryRun ? ', dryRun' : ''}`,
  );

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const tmpPrefix = path.join(OUT_DIR, `${item.sceneId}.p${process.pid}.from-image`);
  const tmpPreview = `${tmpPrefix}-board.png`;
  const tmpBoardJson = `${tmpPrefix}-board.json`;
  const tempFiles = [tmpPreview, tmpBoardJson];

  try {
    const snapped = snapToStagedBoard(fromImagePath, plan, item, tmpPreview, tmpBoardJson);
    console.log(`  Snapped staged : ${snapped.out.replace(/\n/g, ' | ')}`);

    const health = evaluateBoardHealth(snapped.staged.rows, snapped.staged.legend, plan.outlineStyle);
    console.log(
      `  Board health   : ${health.passed ? 'PASS' : 'FAIL'} (clarity=${health.silhouetteClarity}/100, mud=${Math.round(health.mudShare * 100)}%, maxBlob=${Math.round(health.largestBlobShare * 100)}%, hues=${health.hueDiversity}, outline=${Math.round(health.darkOutlineShare * 100)}%)`,
    );
    if (!health.passed) {
      console.log(`  Health issues  : ${health.failures.join(' | ')}`);
    }

    const passed = health.passed;
    const critique = {
      mode: 'offline-visual-qa',
      score: null,
      blindGuess: '(visual QA)',
      passed,
    };

    if (dryRun) {
      console.log(
        `  DRY-RUN        : ${passed ? 'PASS' : 'FAIL'} (${snapped.staged.side}x${snapped.staged.side}, ${snapped.staged.colors} colors, ${snapped.staged.tiles} tiles) — no staged files or ${CAMPAIGN_ART_PATH} written.`,
      );
      for (const tmp of tempFiles) safeUnlink(tmp);
      process.exit(passed || allowLowScore ? 0 : 1);
    }

    const finalPreview = path.join(OUT_DIR, `${item.sceneId}-board.png`);
    const planPath = path.join(OUT_DIR, `${item.sceneId}.plan.json`);
    const stagedPath = path.join(OUT_DIR, `${item.sceneId}.staged.json`);
    fs.copyFileSync(tmpPreview, finalPreview);

    const committedNow = !stageOnly && Boolean(passed || allowLowScore);
    writeFileAtomic(
      planPath,
      `${JSON.stringify(
        {
          key: item.key,
          sceneId: item.sceneId,
          targetSize: sizeOverride || item.targetSize,
          mode: 'from-image',
          fromImage: fromImagePath,
          attemptUsed: 1,
          passed,
          staged: stageOnly,
          committed: committedNow,
          plan,
          health,
          critique,
        },
        null,
        2,
      )}\n`,
    );

    if (stageOnly) {
      writeFileAtomic(
        stagedPath,
        `${JSON.stringify(
          {
            sceneId: item.sceneId,
            key: item.key,
            rows: snapped.staged.rows,
            legend: snapped.staged.legend,
            health,
            critique,
            attemptUsed: 1,
            passed,
            stagedAt: new Date().toISOString(),
          },
          null,
          2,
        )}\n`,
      );
      if (passed) {
        console.log(
          `  STAGED PASS    : ${stagedPath} (preview: ${finalPreview}; ${CAMPAIGN_ART_PATH} untouched — commit via --commit-staged ${item.sceneId})`,
        );
      } else if (allowLowScore) {
        console.warn(
          `  STAGED LOW     : ${stagedPath} saved with passed=false via --allow-low-score (clarity=${health.silhouetteClarity}/100).`,
        );
      } else {
        console.error(
          `  STAGED REJECT  : ${stagedPath} saved with passed=false; ${CAMPAIGN_ART_PATH} untouched. Inspect ${finalPreview} and adjust --shape/--colors/--size.`,
        );
      }
    } else if (passed) {
      commitBoardToCampaignArt(item.sceneId, snapped.staged.rows, snapped.staged.legend);
      console.log(`  COMMITTED      : ${item.sceneId} -> ${CAMPAIGN_ART_PATH} (preview: ${finalPreview})`);
    } else if (allowLowScore) {
      commitBoardToCampaignArt(item.sceneId, snapped.staged.rows, snapped.staged.legend);
      console.warn(
        `  WARNING        : Committed ${item.sceneId} BELOW health gate via --allow-low-score (clarity=${health.silhouetteClarity}/100).`,
      );
    } else {
      console.error(
        `  REJECTED       : ${item.sceneId} failed deterministic board-health gate; ${CAMPAIGN_ART_PATH} left untouched. Inspect ${finalPreview} (or pass --allow-low-score).`,
      );
    }

    for (const tmp of tempFiles) safeUnlink(tmp);
    process.exit(passed || allowLowScore ? 0 : 1);
  } catch (err) {
    for (const tmp of tempFiles) safeUnlink(tmp);
    console.error(`Error snapping --from-image: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}

const styleBoard = await loadStyleBoardReference();
console.log(
  `AI Art Generator: ${targets.length} level(s) via ${VISION_MODEL} -> ${IMAGE_MODEL} ` +
    `(styleBoard=${styleBoard ? styleBoard.path : 'none'}, maxAttempts=${maxAttempts}, minScore=${minCritiqueScore}${stageOnly ? ', stageOnly' : ''}${skipCritique ? ', skipCritique' : ''})`,
);

const failed = [];
for (let i = 0; i < targets.length; i += 1) {
  const item = targets[i];
  const planPath = path.join(OUT_DIR, `${item.sceneId}.plan.json`);
  const stagedPathCheck = path.join(OUT_DIR, `${item.sceneId}.staged.json`);
  const existingRaw = [path.join(OUT_DIR, `${item.sceneId}.jpg`), path.join(OUT_DIR, `${item.sceneId}.png`)].find((p) => fs.existsSync(p));
  if (skipExisting) {
    if (stageOnly) {
      let alreadyPassed = false;
      if (fs.existsSync(stagedPathCheck)) {
        try {
          alreadyPassed = JSON.parse(fs.readFileSync(stagedPathCheck, 'utf8'))?.passed === true;
        } catch {
          alreadyPassed = false;
        }
      }
      if (alreadyPassed) {
        console.log(`[${i + 1}/${targets.length}] ${item.key} (${item.sceneId}) — skipped (already staged & passed)`);
        continue;
      }
    } else if (existingRaw && fs.existsSync(planPath)) {
      console.log(`[${i + 1}/${targets.length}] ${item.key} (${item.sceneId}) — skipped (already generated)`);
      continue;
    }
  }

  console.log(`\n[${i + 1}/${targets.length}] ${item.key} (${item.sceneId}) — ${item.name}`);
  if (item.refImagePath) console.log(`  Ref image      : ${item.refImagePath} (postcard photo untouched)`);

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const tempFiles = [];
  let retryFeedback = null;
  let bestAttempt = null;
  let accepted = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      if (attempt > 1) console.log(`  --- Retry attempt ${attempt}/${maxAttempts} ---`);
      const { plan, photoB64 } = await analyzePhotoToConcept(item, styleBoard, retryFeedback);
      console.log(`  Photo elements : ${plan.photoElements}`);
      console.log(`  Occlusions     : ${plan.photoOcclusions} (cleanSilhouette=${plan.photoHasCleanSilhouette})`);
      console.log(`  AI Concept     : ${plan.concept}`);
      console.log(`  Style          : shape=${plan.shape}, outline=${plan.outlineStyle}, colors=${plan.targetColors}, usePhotoRef=${plan.usePhotoReference}`);
      if (dryRun) {
        console.log(`  Prompt         : ${plan.imagePrompt}`);
        accepted = { dryRun: true };
        break;
      }

      const attemptPrefix = path.join(OUT_DIR, `${item.sceneId}.p${process.pid}.attempt-${attempt}`);
      const { rawPath, ext } = await paintPixelArt(plan, photoB64, item, styleBoard, attemptPrefix, retryFeedback);
      tempFiles.push(rawPath);
      console.log(`  Painted raw    : ${rawPath}`);

      const attemptPreview = `${attemptPrefix}-board.png`;
      const attemptBoardJson = `${attemptPrefix}-board.json`;
      tempFiles.push(attemptPreview, attemptBoardJson);

      const snapped = snapToStagedBoard(rawPath, plan, item, attemptPreview, attemptBoardJson);
      console.log(`  Snapped staged : ${snapped.out.replace(/\n/g, ' | ')}`);

      const health = evaluateBoardHealth(snapped.staged.rows, snapped.staged.legend, plan.outlineStyle);
      console.log(
        `  Board health   : ${health.passed ? 'PASS' : 'FAIL'} (clarity=${health.silhouetteClarity}/100, mud=${Math.round(health.mudShare * 100)}%, maxBlob=${Math.round(health.largestBlobShare * 100)}%, hues=${health.hueDiversity}, outline=${Math.round(health.darkOutlineShare * 100)}%)`,
      );
      if (!health.passed) {
        console.log(`  Health issues  : ${health.failures.join(' | ')}`);
      }

      let critique = null;
      if (!skipCritique) {
        critique = await blindCritiqueBoard(attemptPreview, styleBoard);
        const blindUnreadable = /unreadable|muddy blob|abstract|unclear|nonsense|nothing|mess/i.test(critique.blindGuess);
        const critiquePassed =
          critique.score >= minCritiqueScore &&
          critique.instantReadability &&
          !critique.isMuddyOrBlob &&
          !blindUnreadable;
        critique.passed = critiquePassed;
        console.log(
          `  Blind critique : ${critiquePassed ? 'PASS' : 'FAIL'} (${critique.score.toFixed(1)}/10) | saw: "${critique.blindGuess}" | muddy=${critique.isMuddyOrBlob}, cleanBg=${critique.hasCleanBackground}`,
        );
        if (critique.issues.length) console.log(`  Critique notes : ${critique.issues.join(' | ')}`);
        if (!critiquePassed && critique.fixAdvice) console.log(`  Fix advice     : ${critique.fixAdvice}`);
      }

      const passed = health.passed && (skipCritique || Boolean(critique?.passed));
      const record = {
        attempt,
        plan,
        rawPath,
        ext,
        previewPath: attemptPreview,
        staged: snapped.staged,
        health,
        critique,
        passed,
      };
      if (!bestAttempt || attemptRank(record) > attemptRank(bestAttempt)) {
        bestAttempt = record;
      }

      if (passed) {
        accepted = record;
        break;
      }

      retryFeedback = {
        previousConcept: plan.concept,
        health,
        critique,
      };
      if (attempt < maxAttempts) await sleep(1500);
    } catch (err) {
      console.error(`  Attempt ${attempt} error: ${err instanceof Error ? err.message : String(err)}`);
      if (attempt < maxAttempts) await sleep(3000);
    }
  }

  if (dryRun) {
    if (i < targets.length - 1) await sleep(600);
    continue;
  }

  const chosen = accepted || bestAttempt;
  if (chosen) {
    const finalRaw = path.join(OUT_DIR, `${item.sceneId}.${chosen.ext}`);
    const finalPreview = path.join(OUT_DIR, `${item.sceneId}-board.png`);
    // Clean stale raw extension if previous run used png and new run used jpg (or vice versa)
    const altRaw = path.join(OUT_DIR, `${item.sceneId}.${chosen.ext === 'png' ? 'jpg' : 'png'}`);
    safeUnlink(altRaw);
    fs.copyFileSync(chosen.rawPath, finalRaw);
    fs.copyFileSync(chosen.previewPath, finalPreview);

    const stagedPath = path.join(OUT_DIR, `${item.sceneId}.staged.json`);
    const committedNow = !stageOnly && Boolean(accepted || allowLowScore);

    writeFileAtomic(
      planPath,
      `${JSON.stringify(
        {
          key: item.key,
          sceneId: item.sceneId,
          targetSize: item.targetSize,
          styleBoard: styleBoard?.path ?? null,
          refImage: item.refImagePath ?? null,
          attemptUsed: chosen.attempt,
          passed: chosen.passed,
          staged: stageOnly,
          committed: committedNow,
          plan: chosen.plan,
          health: chosen.health,
          critique: chosen.critique,
        },
        null,
        2,
      )}\n`,
    );

    if (stageOnly) {
      writeFileAtomic(
        stagedPath,
        `${JSON.stringify(
          {
            sceneId: item.sceneId,
            key: item.key,
            rows: chosen.staged.rows,
            legend: chosen.staged.legend,
            health: chosen.health,
            critique: chosen.critique,
            attemptUsed: chosen.attempt,
            passed: chosen.passed,
            stagedAt: new Date().toISOString(),
          },
          null,
          2,
        )}\n`,
      );
      if (accepted) {
        console.log(
          `  STAGED PASS    : ${stagedPath} (preview: ${finalPreview}; ${CAMPAIGN_ART_PATH} untouched — commit via --commit-staged ${item.sceneId})`,
        );
      } else if (allowLowScore) {
        console.warn(
          `  STAGED LOW     : ${stagedPath} saved with passed=false via --allow-low-score ` +
            `(attempt ${chosen.attempt}, clarity=${chosen.health.silhouetteClarity}/100, critique=${chosen.critique?.score ?? 'N/A'}/10).`,
        );
      } else {
        console.error(
          `  STAGED REJECT  : ${stagedPath} saved with passed=false after ${maxAttempts} attempt(s); ` +
            `${CAMPAIGN_ART_PATH} untouched. Inspect ${finalPreview} and iterate with --hint / --ref-image.`,
        );
        failed.push(item.key);
      }
    } else if (accepted) {
      commitBoardToCampaignArt(item.sceneId, chosen.staged.rows, chosen.staged.legend);
      console.log(`  COMMITTED      : ${item.sceneId} -> ${CAMPAIGN_ART_PATH} (preview: ${finalPreview})`);
    } else if (allowLowScore) {
      commitBoardToCampaignArt(item.sceneId, chosen.staged.rows, chosen.staged.legend);
      console.warn(
        `  WARNING        : Committed ${item.sceneId} BELOW quality gate via --allow-low-score ` +
          `(attempt ${chosen.attempt}, clarity=${chosen.health.silhouetteClarity}/100, critique=${chosen.critique?.score ?? 'N/A'}/10).`,
      );
    } else {
      console.error(
        `  REJECTED       : ${item.sceneId} did NOT pass quality gate after ${maxAttempts} attempt(s); ` +
          `${CAMPAIGN_ART_PATH} left untouched. Inspect ${finalPreview} and iterate with --hint / --ref-image (or pass --allow-low-score).`,
      );
      failed.push(item.key);
    }
  } else {
    failed.push(item.key);
  }

  for (const tmp of tempFiles) safeUnlink(tmp);
  if (i < targets.length - 1) await sleep(1200);
}

if (failed.length) {
  console.error(`\nFinished with ${failed.length} rejected/failed level(s): ${failed.join(', ')}`);
  process.exit(1);
}
console.log('\nDone!');
