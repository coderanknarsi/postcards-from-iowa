// Generates an interactive Side-by-Side Level Art & Photo Audit HTML sheet + JSON summary across all levels.
// Usage: npm run levels:audit
import { buildSync } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = process.cwd();
const REPORTS_DIR = path.join(ROOT, 'reports');

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'into', 'over', 'near', 'view', 'old', 'new',
  'iowa', 'county', 'state', 'park', 'historic', 'historical', 'museum', 'city', 'town',
  'lake', 'river', 'creek', 'trail', 'file', 'jpg', 'jpeg', 'png', 'webp', 'gif', 'tif',
  'usa', 'lccn', 'area', 'site', 'center', 'hall', 'house', 'building', 'district',
  'national', 'preserve', 'monument', 'memorial', 'north', 'south', 'east', 'west',
  'upper', 'lower', 'little', 'big', 'great', 'des', 'moines', 'september', 'december',
  'october', 'november', 'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august',
]);

const CONFLICT_WORDS = [
  'bridge', 'mammoth', 'courthouse', 'cabin', 'lighthouse', 'waterfall', 'barn',
  'church', 'school', 'train', 'locomotive', 'depot', 'coaster', 'tulip', 'windmill',
  'prairie', 'tractor', 'corn', 'cemetery', 'capitol', 'theatre', 'theater', 'opera',
  'hotel', 'library', 'mill', 'dam', 'lock', 'boat', 'steamboat', 'sailboat', 'sailing',
  'houseboat', 'passengers', 'ferris', 'stadium', 'fair', 'village', 'grotto',
];

function tokenizeKeywords(text) {
  if (!text) return [];
  return String(text)
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((tok) => tok.length >= 3 && !/^\d+$/.test(tok) && !STOPWORDS.has(tok));
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* ---------- Colony-Flow Board Readability / Muddy-Blob Analyzer ---------- */
const toLinear = (c) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

function hexToRgb(hex) {
  const clean = String(hex ?? '#888888').replace(/^#/, '');
  if (clean.length === 3) {
    return [0, 1, 2].map((i) => parseInt(clean[i] + clean[i], 16));
  }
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
  const [L, a, b] = rgbToLab(rgb);
  const C = Math.hypot(a, b);
  if (isDarkInkRgb(rgb)) return false; // crisp dark plum/charcoal outlines are not mud
  if (L > 72) return false; // clean white/cream/pastel
  // Muddy browns, dark russet, dingy taupe-browns
  if (h >= 5 && h <= 50 && l >= 0.12 && l <= 0.46 && s >= 0.14 && s <= 0.75) return true;
  // Murky olive / swampy yellow-green (exclude vivid sunlit lime)
  if (h > 50 && h <= 78 && l <= 0.44 && s <= 0.60) return true;
  // Dingy dark plum-brown (shadowed bark / logs)
  if ((h >= 325 || h < 5) && l >= 0.14 && l <= 0.34 && s <= 0.45) return true;
  // Overcast / gloomy mid-dark grays
  if (s < 0.14 && L >= 20 && L <= 58) return true;
  return false;
}

function isCleanBackdropRgb(rgb) {
  if (isMuddyRgb(rgb)) return false;
  const [h, s, l] = rgbToHsl(rgb);
  const [L, a, b] = rgbToLab(rgb);
  if (L >= 76) return true; // crisp white / cream / light pastel
  if (h >= 175 && h <= 245 && l >= 0.40 && s >= 0.25) return true; // bright sky / turquoise
  if (h >= 210 && h <= 285 && Math.hypot(a, b) >= 26 && l >= 0.15) return true; // vivid twilight sky
  return false;
}

function isVividRgb(rgb) {
  if (isMuddyRgb(rgb)) return false;
  const [, s, l] = rgbToHsl(rgb);
  const [, a, b] = rgbToLab(rgb);
  return Math.hypot(a, b) >= 32 && l >= 0.28 && l <= 0.86 && s >= 0.32;
}

function analyzeBoardReadability(board, palette) {
  const H = board.length;
  const W = board[0]?.length ?? 0;
  const rgbMap = new Map();
  const labMap = new Map();
  const hexMap = new Map();

  const ensureColor = (cid) => {
    if (rgbMap.has(cid)) return;
    const hex = palette[cid] ?? '#888888';
    const rgb = hexToRgb(hex);
    hexMap.set(cid, hex);
    rgbMap.set(cid, rgb);
    labMap.set(cid, rgbToLab(rgb));
  };

  // Flood-fill exterior empty cells (0) to detect uniform procedural peel/stamp/circle rims.
  const ext = Array.from({ length: H }, () => new Uint8Array(W));
  const eq = [];
  const pushExt = (r, c) => {
    if (r < 0 || c < 0 || r >= H || c >= W || ext[r][c] || board[r][c] > 0) return;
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
      const cid = board[r][c];
      if (!cid || cid <= 0) continue;
      ensureColor(cid);
      const isExp =
        r === 0 || r === H - 1 || c === 0 || c === W - 1 ||
        ext[r - 1][c] || ext[r + 1][c] || ext[r][c - 1] || ext[r][c + 1];
      if (isExp) exposed.push([r, c, cid]);
    }
  }
  const expCounts = new Map();
  for (const [, , cid] of exposed) expCounts.set(cid, (expCounts.get(cid) ?? 0) + 1);
  const topExp = [...expCounts.entries()].sort((a, b) => b[1] - a[1])[0];
  const isRim = Array.from({ length: H }, () => new Uint8Array(W));
  if (topExp && topExp[1] / Math.max(1, exposed.length) >= 0.72 && !isDarkInkRgb(rgbMap.get(topExp[0]))) {
    const rimCid = topExp[0];
    for (const [r, c, cid] of exposed) if (cid === rimCid) isRim[r][c] = 1;
    for (let r = 0; r < H; r += 1) {
      for (let c = 0; c < W; c += 1) {
        if (board[r][c] === rimCid && !isRim[r][c] && (r <= 1 || r >= H - 2 || c <= 1 || c >= W - 2)) {
          isRim[r][c] = 1;
        }
      }
    }
  }

  const counts = new Map();
  const borderInteriorCounts = new Map();
  let interiorTotal = 0;
  let muddyTiles = 0;
  let darkInkTiles = 0;
  let darkDullTiles = 0;
  let veryDarkTiles = 0;
  let borderInteriorTotal = 0;

  for (let r = 0; r < H; r += 1) {
    for (let c = 0; c < W; c += 1) {
      const cid = board[r][c];
      if (!cid || cid <= 0 || isRim[r][c]) continue;
      ensureColor(cid);
      interiorTotal += 1;
      counts.set(cid, (counts.get(cid) ?? 0) + 1);
      const rgb = rgbMap.get(cid);
      const [L, a, b] = labMap.get(cid);
      const C = Math.hypot(a, b);
      if (isMuddyRgb(rgb)) muddyTiles += 1;
      if (isDarkInkRgb(rgb)) darkInkTiles += 1;
      if (L < 28 && C < 30) darkDullTiles += 1;
      if (L < 24) veryDarkTiles += 1;
      if (r <= 2 || r >= H - 3 || c <= 2 || c >= W - 3) {
        borderInteriorCounts.set(cid, (borderInteriorCounts.get(cid) ?? 0) + 1);
        borderInteriorTotal += 1;
      }
    }
  }

  const denom = Math.max(1, interiorTotal);
  const bgIds = new Set();
  for (const [cid, cnt] of borderInteriorCounts.entries()) {
    const share = cnt / Math.max(1, borderInteriorTotal);
    const rgb = rgbMap.get(cid);
    const [L] = labMap.get(cid);
    if ((cnt >= 10 && isCleanBackdropRgb(rgb)) || (share >= 0.32 && !isMuddyRgb(rgb) && L >= 35)) {
      bgIds.add(cid);
    }
  }

  const darkOutlineShare = darkInkTiles / denom;
  const treatDarkAsOutline = darkOutlineShare <= 0.25;
  let fgTotal = 0;
  for (const [cid, cnt] of counts.entries()) {
    if (!bgIds.has(cid) && !(treatDarkAsOutline && isDarkInkRgb(rgbMap.get(cid)))) {
      fgTotal += cnt;
    }
  }
  fgTotal = Math.max(1, fgTotal);

  // Connected components for foreground non-outline colors
  const vis = new Uint8Array(H * W);
  let largestBlob = 0;
  let largestBlobHex = '';
  let largestMudBlob = 0;
  let largestMudBlobHex = '';
  for (let r = 0; r < H; r += 1) {
    for (let c = 0; c < W; c += 1) {
      const idx = r * W + c;
      const cid = board[r][c];
      if (
        !cid || cid <= 0 || isRim[r][c] || vis[idx] ||
        bgIds.has(cid) || (treatDarkAsOutline && isDarkInkRgb(rgbMap.get(cid)))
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
          if (nr >= 0 && nc >= 0 && nr < H && nc < W && !isRim[nr][nc] && !vis[nr * W + nc] && board[nr][nc] === cid) {
            vis[nr * W + nc] = 1;
            q.push([nr, nc]);
          }
        }
      }
      if (sz > largestBlob) {
        largestBlob = sz;
        largestBlobHex = hexMap.get(cid) ?? '';
      }
      const rgb = rgbMap.get(cid);
      const [L, a, b] = labMap.get(cid);
      const isDarkGloom = !treatDarkAsOutline && L < 28 && Math.hypot(a, b) < 30;
      if ((isMuddyRgb(rgb) || isDarkGloom) && sz > largestMudBlob) {
        largestMudBlob = sz;
        largestMudBlobHex = hexMap.get(cid) ?? '';
      }
    }
  }

  // Hue diversity: distinct vivid 36-degree hue sectors covering >= 1.5% of interior tiles
  const vividBuckets = new Set();
  for (const [cid, cnt] of counts.entries()) {
    if (cnt / denom >= 0.015 && isVividRgb(rgbMap.get(cid))) {
      const [h] = rgbToHsl(rgbMap.get(cid));
      vividBuckets.add(Math.floor(((h + 15) % 360) / 36));
    }
  }

  // Interior edge contrast across adjacent differing tiles
  let edgeSum = 0;
  let edgeCount = 0;
  let lowContrastEdges = 0;
  for (let r = 0; r < H; r += 1) {
    for (let c = 0; c < W; c += 1) {
      const cid = board[r][c];
      if (!cid || cid <= 0 || isRim[r][c]) continue;
      for (const [dr, dc] of [[0, 1], [1, 0]]) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < H && nc < W && !isRim[nr][nc] && board[nr][nc] > 0 && board[nr][nc] !== cid) {
          const d = labDistance(labMap.get(cid), labMap.get(board[nr][nc]));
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
  const hasCutout = board.some((row) => row.includes(0));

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
          Math.max(0, largestBlobShare - 0.44) * 30 +
          (hasCutout && combinedMud < 0.15 ? 10 : 0),
      ),
    ),
  );

  const readabilityFlags = [];
  const readabilityNotes = [];
  if (mudShare >= 0.30 || (mudShare >= 0.24 && largestMudBlobShare >= 0.25) || combinedMud >= 0.38) {
    readabilityFlags.push('MUDDY_BLOB');
    readabilityNotes.push(
      `Muddy/dark palette collapse (mudShare=${Math.round(mudShare * 100)}%, darkGloom=${Math.round(darkGloomShare * 100)}%, mudBlob=${Math.round(largestMudBlobShare * 100)}% ${largestMudBlobHex || largestBlobHex})`,
    );
  }
  if (largestMudBlobShare >= 0.30 || (largestBlobShare >= 0.48 && silhouetteClarity < 85)) {
    readabilityFlags.push('GIANT_BLOB');
    readabilityNotes.push(
      `Giant single-color foreground blob (${Math.round(largestBlobShare * 100)}% of foreground is ${largestBlobHex || 'one color'}, clarity=${silhouetteClarity}/100)`,
    );
  }
  if (silhouetteClarity < 60 || (lowContrastEdgeShare > 0.34 && combinedMud > 0.20)) {
    readabilityFlags.push('LOW_CONTRAST');
    readabilityNotes.push(
      `Low readability / palette separation (clarity=${silhouetteClarity}/100, meanEdgeΔE=${meanEdgeContrast.toFixed(1)}, vividHues=${vividBuckets.size})`,
    );
  }

  return {
    mudShare: Number(mudShare.toFixed(3)),
    darkGloomShare: Number(darkGloomShare.toFixed(3)),
    largestBlobShare: Number(largestBlobShare.toFixed(3)),
    largestMudBlobShare: Number(largestMudBlobShare.toFixed(3)),
    largestBlobHex,
    hueDiversity: vividBuckets.size,
    meanEdgeContrast: Number(meanEdgeContrast.toFixed(1)),
    lowContrastEdgeShare: Number(lowContrastEdgeShare.toFixed(3)),
    darkOutlineShare: Number(darkOutlineShare.toFixed(3)),
    silhouetteClarity,
    readabilityFlags,
    readabilityNotes,
  };
}

function buildBoardSvg(board, palette) {
  const size = board.length;
  const rects = [];
  for (let r = 0; r < size; r += 1) {
    const row = board[r];
    let c = 0;
    while (c < row.length) {
      const colorId = row[c];
      if (!colorId || colorId <= 0) {
        c += 1;
        continue;
      }
      let end = c + 1;
      while (end < row.length && row[end] === colorId) {
        end += 1;
      }
      const fill = palette[colorId] ?? '#888888';
      rects.push(`<rect x="${c}" y="${r}" width="${end - c}" height="1" fill="${escapeHtml(fill)}"/>`);
      c = end;
    }
  }
  return (
    `<svg class="board-svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="${size} by ${size} pixel board">` +
    `<rect width="${size}" height="${size}" fill="#f3e3c3"/>` +
    rects.join('') +
    `</svg>`
  );
}

const bundle = buildSync({
  entryPoints: [path.join(ROOT, 'src', 'game.ts')],
  bundle: true,
  format: 'esm',
  write: false,
  loader: { '.json': 'json' },
});
const engine = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`
);

const creditsPath = path.join(ROOT, 'src', 'photo-credits.json');
const photoCredits = JSON.parse(fs.readFileSync(creditsPath, 'utf8'));

const LEVELS = engine.LEVELS ?? [];
const CHAPTERS = engine.CHAPTERS ?? [];

// First pass: map photo path -> list of levels sharing it
const photoUsage = new Map();
for (const level of LEVELS) {
  if (!level.photo) continue;
  const list = photoUsage.get(level.photo) ?? [];
  list.push({ id: level.id, key: level.key, name: level.name });
  photoUsage.set(level.photo, list);
}

const records = [];

for (const level of LEVELS) {
  const photo = level.photo ?? null;
  const photoSlug = photo ? photo.replace(/^postcards\//, '').replace(/\.[a-z0-9]+$/i, '') : '';
  const creditInfo = photoSlug ? photoCredits[photoSlug] ?? null : null;
  const wikimediaTitle = creditInfo?.title ?? null;
  const creditText = creditInfo?.credit ?? level.photoCredit ?? null;
  const license = creditInfo?.license ?? null;
  const sourceUrl = creditInfo?.source ?? null;

  const countyClean = String(level.county ?? '').replace(/\s+County$/i, '').toLowerCase();
  const boardSize = level.board.length;
  const colorCount = new Set(level.board.flat().filter((c) => c > 0)).size;
  const hasCutout = level.board.some((row) => row.includes(0));
  const readability = analyzeBoardReadability(level.board, level.palette);

  const flags = [...readability.readabilityFlags];
  const notes = [...readability.readabilityNotes];

  let photoExists = false;
  let width = null;
  let height = null;
  let meanSat = null;

  if (!photo) {
    flags.push('MISSING_PHOTO');
    notes.push('No photo path set on level');
  } else {
    const absPhotoPath = path.join(ROOT, 'public', photo.replace(/^\/+/, ''));
    if (!fs.existsSync(absPhotoPath)) {
      flags.push('MISSING_PHOTO');
      notes.push(`File missing at public/${photo}`);
    } else {
      photoExists = true;
      try {
        const img = sharp(absPhotoPath);
        const meta = await img.metadata();
        width = meta.width ?? null;
        height = meta.height ?? null;

        // Compute mean HSV saturation on 64x64 RGB sample
        const { data, info } = await sharp(absPhotoPath)
          .resize(64, 64, { fit: 'fill' })
          .removeAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });

        let satSum = 0;
        const pxCount = info.width * info.height;
        for (let i = 0; i < data.length; i += 3) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const mx = Math.max(r, g, b);
          const mn = Math.min(r, g, b);
          satSum += (mx - mn) / Math.max(1, mx);
        }
        meanSat = Number((satSum / Math.max(1, pxCount)).toFixed(4));
        if (meanSat < 0.085) {
          flags.push('BW_PHOTO');
          notes.push(`Low color saturation (meanSat=${meanSat.toFixed(3)}) — likely B&W / archival`);
        }
      } catch (err) {
        notes.push(`Could not analyze image with sharp: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  // Duplicate photo check
  const siblings = photo ? (photoUsage.get(photo) ?? []).filter((s) => s.id !== level.id) : [];
  if (siblings.length > 0) {
    flags.push('DUPLICATE_PHOTO');
    notes.push(`Shared with ${siblings.map((s) => `#${s.id} ${s.name}`).join(', ')}`);
  }

  // Title / slug mismatch checks (exclude county/town words when checking subject overlap so
  // e.g. "Sailing West Okoboji" doesn't pass on "File:Okoboji Bridge..." just for sharing "Okoboji").
  const locationOnlyTokens = new Set([
    ...tokenizeKeywords(level.location),
    ...(countyClean ? countyClean.split(/\s+/).filter((t) => t.length >= 3) : []),
    'okoboji', 'des', 'moines', 'iowa',
  ]);
  const levelNameTokens = tokenizeKeywords(level.name);
  const levelSubjectTokens = levelNameTokens.filter((t) => !locationOnlyTokens.has(t));
  const checkTokens = levelSubjectTokens.length > 0 ? levelSubjectTokens : levelNameTokens;

  if (wikimediaTitle && wikimediaTitle !== 'Original illustration') {
    const wikiTokens = tokenizeKeywords(wikimediaTitle);
    const slugTokens = tokenizeKeywords(photoSlug);
    const combinedTargetTokens = new Set([...wikiTokens, ...slugTokens]);
    const wikiJoined = wikimediaTitle.toLowerCase().replace(/[^a-z0-9]/g, '');

    // Check substring against squashed filename too (handles CamelCase like BooneCountyCourthouse.jpg)
    const wikiMatchesToken = (t) => wikiTokens.includes(t) || wikiJoined.includes(t);
    const anyMatchesToken = (t) => combinedTargetTokens.has(t) || wikiJoined.includes(t);

    const subjectOverlap = checkTokens.filter(anyMatchesToken);
    const wikiOnlyOverlap = checkTokens.filter(wikiMatchesToken);

    // Check explicit conflicting subject words when the Wikimedia title misses primary landmark words
    const wikiLower = wikimediaTitle.toLowerCase();
    const levelLower = `${level.name} ${level.location} ${level.history ?? ''}`.toLowerCase();
    const conflictingSubjects = CONFLICT_WORDS.filter((word) => {
      if (word === 'mill' && levelLower.includes('windmill')) return false;
      const inWiki = new RegExp(`\\b${word}\\b`, 'i').test(wikiLower);
      const inLevel = new RegExp(`\\b${word}\\b`, 'i').test(levelLower);
      return inWiki && !inLevel;
    });

    if (
      wikiOnlyOverlap.length === 0 ||
      (subjectOverlap.length === 0 && checkTokens.length > 0) ||
      (conflictingSubjects.length > 0 && wikiOnlyOverlap.length < Math.min(2, checkTokens.length))
    ) {
      flags.push('TITLE_MISMATCH');
      if (conflictingSubjects.length > 0) {
        notes.push(
          `Wikimedia title "${wikimediaTitle}" mentions "${conflictingSubjects.join(', ')}" not in "${level.name}"`,
        );
      } else {
        notes.push(`Subject keywords (${checkTokens.join(', ')}) do not appear in Wikimedia "${wikimediaTitle}"`);
      }
    }
  }

  if (photoSlug) {
    const slugSubjectTokens = tokenizeKeywords(photoSlug).filter((t) => !locationOnlyTokens.has(t));
    if (slugSubjectTokens.length > 0 && checkTokens.length > 0) {
      const slugOverlap = checkTokens.filter((t) => slugSubjectTokens.includes(t));
      const cleanNameLower = level.name.toLowerCase();
      const slugConflicts = CONFLICT_WORDS.filter(
        (w) => new RegExp(`\\b${w}\\b`, 'i').test(photoSlug.replace(/-/g, ' ')) && !new RegExp(`\\b${w}\\b`, 'i').test(cleanNameLower),
      );
      if (slugOverlap.length === 0 && (slugConflicts.length > 0 || flags.includes('TITLE_MISMATCH') || flags.includes('DUPLICATE_PHOTO'))) {
        flags.push('SLUG_MISMATCH');
        notes.push(`Photo slug "${photoSlug}" does not match "${level.name}"`);
      }
    }
  }

  records.push({
    id: level.id,
    key: level.key,
    name: level.name,
    location: level.location,
    county: level.county,
    tier: level.difficulty?.tier ?? 'Normal',
    history: level.history ?? '',
    photo,
    photoSlug,
    photoExists,
    width,
    height,
    meanSat,
    wikimediaTitle,
    credit: creditText,
    license,
    sourceUrl,
    boardSize,
    colorCount,
    hasCutout,
    mudShare: readability.mudShare,
    largestBlobShare: readability.largestBlobShare,
    hueDiversity: readability.hueDiversity,
    silhouetteClarity: readability.silhouetteClarity,
    readability,
    duplicateWith: siblings,
    flags,
    notes,
  });
}

const flagCounts = {
  MISSING_PHOTO: 0,
  DUPLICATE_PHOTO: 0,
  BW_PHOTO: 0,
  TITLE_MISMATCH: 0,
  SLUG_MISMATCH: 0,
  MUDDY_BLOB: 0,
  GIANT_BLOB: 0,
  LOW_CONTRAST: 0,
};
for (const r of records) {
  for (const f of r.flags) {
    flagCounts[f] = (flagCounts[f] ?? 0) + 1;
  }
}

const flaggedCount = records.filter((r) => r.flags.length > 0).length;

const auditJson = {
  generatedAt: new Date().toISOString(),
  total: records.length,
  chapters: CHAPTERS.length,
  flaggedCount,
  countsByFlag: flagCounts,
  levels: records,
};

fs.mkdirSync(REPORTS_DIR, { recursive: true });
const jsonOutPath = path.join(REPORTS_DIR, 'level-art-audit.json');
fs.writeFileSync(jsonOutPath, JSON.stringify(auditJson, null, 2), 'utf8');

// Build interactive HTML audit sheet using relative ../public/ image paths
const counties = Array.from(new Set(records.map((r) => r.county)));

const cardsHtml = records
  .map((rec, idx) => {
    const level = LEVELS[idx];
    const relPhotoSrc = rec.photoExists && rec.photo ? `../public/${rec.photo.replace(/^\/+/, '')}` : '';
    const thumb = relPhotoSrc;
    const large = relPhotoSrc;
    const svg = buildBoardSvg(level.board, level.palette);

    const badgeMap = {
      MISSING_PHOTO: { label: 'Missing Photo', cls: 'badge-red' },
      DUPLICATE_PHOTO: {
        label: `Duplicate (${rec.duplicateWith.map((s) => `#${s.id}`).join(', ')})`,
        cls: 'badge-amber',
      },
      BW_PHOTO: { label: `B&W / Low Sat (${rec.meanSat?.toFixed(2) ?? '?'})`, cls: 'badge-gray' },
      TITLE_MISMATCH: { label: 'Title Mismatch', cls: 'badge-red' },
      SLUG_MISMATCH: { label: 'Slug Mismatch', cls: 'badge-amber' },
      MUDDY_BLOB: { label: `Muddy Blob (${Math.round(rec.mudShare * 100)}%)`, cls: 'badge-red' },
      GIANT_BLOB: { label: `Giant Blob (${Math.round(rec.largestBlobShare * 100)}%)`, cls: 'badge-amber' },
      LOW_CONTRAST: { label: `Low Clarity (${rec.silhouetteClarity}/100)`, cls: 'badge-red' },
    };

    const badgesHtml = rec.flags
      .map((f) => {
        const info = badgeMap[f] ?? { label: f, cls: 'badge-amber' };
        return `<span class="badge ${info.cls}" title="${escapeHtml(rec.notes.join(' | '))}">${escapeHtml(info.label)}</span>`;
      })
      .join('');

    const tierCls = String(rec.tier).toLowerCase().replace(/\s+/g, '-');
    const wikiHtml = rec.wikimediaTitle
      ? rec.sourceUrl
        ? `<a href="${escapeHtml(rec.sourceUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(rec.wikimediaTitle)}</a>`
        : escapeHtml(rec.wikimediaTitle)
      : '<em>No Wikimedia metadata entry</em>';

    return `
      <article class="card ${rec.flags.length > 0 ? 'has-auto-flag' : ''}"
        data-id="${rec.id}"
        data-key="${escapeHtml(rec.key)}"
        data-name="${escapeHtml(rec.name)}"
        data-county="${escapeHtml(rec.county)}"
        data-flags="${escapeHtml(rec.flags.join(','))}"
        data-search="${escapeHtml(`${rec.id} ${rec.name} ${rec.location} ${rec.county} ${rec.photo ?? ''} ${rec.wikimediaTitle ?? ''} ${rec.notes.join(' ')}`.toLowerCase())}"
        data-large="${escapeHtml(large)}"
      >
        <div class="card-head">
          <div class="card-title-group">
            <div class="card-meta">
              <span class="lvl-num">#${rec.id}</span>
              <span class="county-pill">${escapeHtml(rec.county)}</span>
              <span class="tier-pill tier-${escapeHtml(tierCls)}">${escapeHtml(rec.tier)}</span>
            </div>
            <h3>${escapeHtml(rec.name)}</h3>
            <div class="loc">${escapeHtml(rec.location)} · <code>${escapeHtml(rec.key)}</code></div>
          </div>
          <div class="badges">${badgesHtml || '<span class="badge badge-ok">Clean Match</span>'}</div>
        </div>

        <p class="history">${escapeHtml(rec.history)}</p>

        <div class="compare-grid">
          <div class="pane">
            <div class="pane-label">Real-Life Reference Photo</div>
            <div class="media-box">
              ${
                thumb
                  ? `<button type="button" class="thumb-btn" data-zoom-id="${rec.id}" title="Click to enlarge photo"><img src="${thumb}" alt="${escapeHtml(rec.name)}" loading="lazy"/></button>`
                  : `<div class="missing-box">No image file found</div>`
              }
            </div>
            <div class="pane-foot">
              <div><b>Path:</b> <code>${escapeHtml(rec.photo ?? 'none')}</code></div>
              <div><b>Wikimedia:</b> ${wikiHtml}</div>
              ${rec.width ? `<div><b>Size:</b> ${rec.width}×${rec.height} · Sat ${rec.meanSat?.toFixed(3)}</div>` : ''}
            </div>
          </div>

          <div class="pane">
            <div class="pane-label">Generated Pixel-Art Board</div>
            <div class="media-box board-wrap">${svg}</div>
            <div class="pane-foot">
              <div><b>Grid:</b> ${rec.boardSize}×${rec.boardSize} · <b>Colors:</b> ${rec.colorCount} · <b>Clarity:</b> ${rec.silhouetteClarity}/100</div>
              <div><b>Mud:</b> ${Math.round(rec.mudShare * 100)}% · <b>Max Blob:</b> ${Math.round(rec.largestBlobShare * 100)}% · <b>Vivid Hues:</b> ${rec.hueDiversity}</div>
              <div><b>Cutout:</b> ${rec.hasCutout ? 'Yes' : 'No (Full Grid)'}</div>
            </div>
          </div>
        </div>

        ${rec.notes.length > 0 ? `<ul class="auto-notes">${rec.notes.map((n) => `<li>${escapeHtml(n)}</li>`).join('')}</ul>` : ''}

        <div class="triage-bar">
          <div class="triage-btns" role="group" aria-label="Flag mismatch reason">
            <button type="button" class="triage-btn" data-triage="Bad Photo">Bad Photo</button>
            <button type="button" class="triage-btn" data-triage="Bad Pixel Art">Bad Pixel Art</button>
            <button type="button" class="triage-btn" data-triage="Both Wrong">Both Wrong</button>
          </div>
          <input type="text" class="note-input" placeholder="Optional fix note (saved automatically)..." />
        </div>
      </article>
    `;
  })
  .join('\n');

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Postcards from Iowa — Level Art & Photo Audit (${records.length} Levels)</title>
  <style>
    :root {
      --bg: #f6efe2;
      --card: #fffdf8;
      --ink: #2a1e12;
      --muted: #6e5a46;
      --border: #dfd1b8;
      --accent: #b45309;
      --red-bg: #fee2e2;
      --red-ink: #991b1b;
      --amber-bg: #fef3c7;
      --amber-ink: #92400e;
      --gray-bg: #e5e7eb;
      --gray-ink: #374151;
      --ok-bg: #dcfce7;
      --ok-ink: #166534;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      background: var(--bg);
      color: var(--ink);
    }
    header {
      position: sticky;
      top: 0;
      z-index: 20;
      background: rgba(255, 250, 240, 0.96);
      backdrop-filter: blur(8px);
      border-bottom: 2px solid var(--border);
      padding: 12px 20px;
      box-shadow: 0 4px 16px rgba(42, 30, 18, 0.08);
    }
    .head-top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 10px;
    }
    h1 {
      margin: 0;
      font-size: 19px;
      font-weight: 800;
    }
    .sub {
      font-size: 12.5px;
      color: var(--muted);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }
    .btn {
      border: 1.5px solid var(--border);
      background: #fff;
      color: var(--ink);
      border-radius: 10px;
      padding: 7px 12px;
      font-size: 12.5px;
      font-weight: 700;
      cursor: pointer;
    }
    .btn:hover { background: #fdf4e3; }
    .btn-primary {
      background: #15803d;
      border-color: #166534;
      color: #fff;
    }
    .btn-primary:hover { background: #166534; }
    .controls {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }
    .filter-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .pill {
      border: 1.5px solid var(--border);
      background: #fff;
      color: var(--ink);
      border-radius: 999px;
      padding: 5px 11px;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
    }
    .pill.active {
      background: var(--accent);
      border-color: #92400e;
      color: #fff;
    }
    select, input[type="search"] {
      border: 1.5px solid var(--border);
      border-radius: 10px;
      padding: 6px 10px;
      font-size: 12.5px;
      background: #fff;
      color: var(--ink);
    }
    input[type="search"] { min-width: 220px; }
    main {
      max-width: 1520px;
      margin: 0 auto;
      padding: 18px 20px 60px;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(430px, 1fr));
      gap: 16px;
    }
    .card {
      background: var(--card);
      border: 2px solid var(--border);
      border-radius: 16px;
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      box-shadow: 0 3px 10px rgba(42, 30, 18, 0.05);
    }
    .card.has-auto-flag {
      border-color: #eab308;
    }
    .card.user-flagged {
      border-color: #dc2626;
      box-shadow: 0 0 0 2px rgba(220, 38, 38, 0.16);
    }
    .card.hidden { display: none; }
    .card-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 8px;
    }
    .card-meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      margin-bottom: 4px;
    }
    .lvl-num {
      font-weight: 900;
      font-size: 13px;
      background: #2a1e12;
      color: #fff;
      padding: 2px 7px;
      border-radius: 7px;
    }
    .county-pill, .tier-pill {
      font-size: 11px;
      font-weight: 800;
      padding: 2px 7px;
      border-radius: 999px;
      background: #f3e8d2;
      color: #5c3d1e;
    }
    .tier-easy { background: #dcfce7; color: #166534; }
    .tier-normal { background: #dbeafe; color: #1e40af; }
    .tier-hard { background: #f3e8ff; color: #6b21a8; }
    .tier-super-hard { background: #fee2e2; color: #991b1b; }
    h3 { margin: 0; font-size: 16px; font-weight: 800; }
    .loc { font-size: 12px; color: var(--muted); }
    .badges {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      justify-content: flex-end;
      max-width: 48%;
    }
    .badge {
      font-size: 10.5px;
      font-weight: 800;
      padding: 3px 7px;
      border-radius: 999px;
      white-space: nowrap;
    }
    .badge-red { background: var(--red-bg); color: var(--red-ink); }
    .badge-amber { background: var(--amber-bg); color: var(--amber-ink); }
    .badge-gray { background: var(--gray-bg); color: var(--gray-ink); }
    .badge-ok { background: var(--ok-bg); color: var(--ok-ink); }
    .history {
      margin: 0;
      font-size: 12px;
      line-height: 1.4;
      color: var(--muted);
    }
    .compare-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }
    .pane {
      background: #faf3e4;
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 8px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .pane-label {
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--muted);
    }
    .media-box {
      aspect-ratio: 1 / 1;
      width: 100%;
      border-radius: 9px;
      overflow: hidden;
      background: #e9dec9;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .thumb-btn {
      width: 100%;
      height: 100%;
      padding: 0;
      border: 0;
      background: none;
      cursor: zoom-in;
    }
    .thumb-btn img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .board-wrap {
      padding: 4px;
      background: #e5d2b0;
    }
    .board-svg {
      width: 100%;
      height: 100%;
      display: block;
      border-radius: 6px;
    }
    .missing-box {
      font-size: 12px;
      font-weight: 700;
      color: var(--red-ink);
      padding: 12px;
      text-align: center;
    }
    .pane-foot {
      font-size: 11px;
      color: var(--muted);
      line-height: 1.35;
      word-break: break-word;
    }
    .pane-foot a { color: #1d4ed8; }
    code {
      font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
      font-size: 10.5px;
      background: rgba(42, 30, 18, 0.07);
      padding: 1px 4px;
      border-radius: 4px;
    }
    .auto-notes {
      margin: 0;
      padding: 6px 10px 6px 24px;
      background: #fff7ed;
      border: 1px solid #fed7aa;
      border-radius: 10px;
      font-size: 11.5px;
      color: #9a3412;
    }
    .triage-bar {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding-top: 6px;
      border-top: 1px dashed var(--border);
    }
    .triage-btns {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
    }
    .triage-btn {
      flex: 1;
      border: 1.5px solid var(--border);
      background: #fff;
      color: var(--ink);
      border-radius: 8px;
      padding: 5px 8px;
      font-size: 11.5px;
      font-weight: 700;
      cursor: pointer;
    }
    .triage-btn.on {
      background: #dc2626;
      border-color: #991b1b;
      color: #fff;
    }
    .note-input {
      width: 100%;
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 6px 8px;
      font-size: 12px;
      background: #fff;
    }
    .lightbox {
      position: fixed;
      inset: 0;
      z-index: 100;
      background: rgba(15, 10, 5, 0.84);
      display: none;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }
    .lightbox.open { display: flex; }
    .lightbox-inner {
      background: #fffdf8;
      border-radius: 16px;
      padding: 16px;
      max-width: 760px;
      width: 100%;
      text-align: center;
    }
    .lightbox-inner img {
      max-width: 100%;
      max-height: 75vh;
      border-radius: 10px;
      display: block;
      margin: 0 auto 10px;
    }
    @media (max-width: 520px) {
      main { grid-template-columns: 1fr; padding: 12px; }
    }
  </style>
</head>
<body>
  <header>
    <div class="head-top">
      <div>
        <h1>Postcards from Iowa — Level Art &amp; Photo Audit</h1>
        <div class="sub">
          ${records.length} levels · <b>${flaggedCount} auto-flagged</b> (${flagCounts.MUDDY_BLOB} muddy blobs · ${flagCounts.GIANT_BLOB} giant blobs · ${flagCounts.LOW_CONTRAST} low clarity · ${flagCounts.DUPLICATE_PHOTO} duplicate photos · ${flagCounts.BW_PHOTO} B&amp;W · ${flagCounts.TITLE_MISMATCH} title mismatches · ${flagCounts.MISSING_PHOTO} missing) · <span id="visible-count">${records.length} shown</span>
        </div>
      </div>
      <div class="actions">
        <button type="button" class="btn btn-primary" id="copy-fix-btn"><span id="copy-fix-label">Copy Fix List</span> (<span id="user-flag-count">0</span>)</button>
        <button type="button" class="btn" id="reset-flags-btn">Reset My Flags</button>
      </div>
    </div>
    <div class="controls">
      <div class="filter-pills">
        <button type="button" class="pill active" data-filter="all">All (${records.length})</button>
        <button type="button" class="pill" data-filter="flagged">Auto-Flagged (${flaggedCount})</button>
        <button type="button" class="pill" data-filter="MUDDY_BLOB">Muddy Blobs (${flagCounts.MUDDY_BLOB})</button>
        <button type="button" class="pill" data-filter="GIANT_BLOB">Giant Blobs (${flagCounts.GIANT_BLOB})</button>
        <button type="button" class="pill" data-filter="LOW_CONTRAST">Low Clarity (${flagCounts.LOW_CONTRAST})</button>
        <button type="button" class="pill" data-filter="DUPLICATE_PHOTO">Duplicates (${flagCounts.DUPLICATE_PHOTO})</button>
        <button type="button" class="pill" data-filter="BW_PHOTO">B&amp;W Photos (${flagCounts.BW_PHOTO})</button>
        <button type="button" class="pill" data-filter="TITLE_MISMATCH">Title Mismatches (${flagCounts.TITLE_MISMATCH})</button>
        <button type="button" class="pill" data-filter="mine">My Flagged Fixes (<span id="mine-pill-count">0</span>)</button>
      </div>
      <select id="county-select" aria-label="Filter by county">
        <option value="">All Counties</option>
        ${counties.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('')}
      </select>
      <input type="search" id="search-box" placeholder="Search title, filename, Wikimedia..." />
    </div>
  </header>

  <main id="grid">${cardsHtml}</main>

  <div class="lightbox" id="lightbox" role="dialog" aria-modal="true">
    <div class="lightbox-inner">
      <img id="lb-img" src="" alt="" />
      <div id="lb-caption" style="font-weight:800;margin-bottom:8px;"></div>
      <button type="button" class="btn" id="lb-close">Close</button>
    </div>
  </div>

  <script>
    const STORAGE_KEY = 'iowa-level-art-audit-v1';
    const cards = Array.from(document.querySelectorAll('.card'));
    const filterPills = Array.from(document.querySelectorAll('.pill'));
    const countySelect = document.getElementById('county-select');
    const searchBox = document.getElementById('search-box');
    const visibleCountEl = document.getElementById('visible-count');
    const userFlagCountEl = document.getElementById('user-flag-count');
    const minePillCountEl = document.getElementById('mine-pill-count');
    const copyFixBtn = document.getElementById('copy-fix-btn');
    const copyFixLabel = document.getElementById('copy-fix-label');
    const resetFlagsBtn = document.getElementById('reset-flags-btn');
    const lightbox = document.getElementById('lightbox');
    const lbImg = document.getElementById('lb-img');
    const lbCaption = document.getElementById('lb-caption');
    const lbClose = document.getElementById('lb-close');

    let activeFilter = 'all';
    let savedState = {};
    try {
      savedState = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {};
    } catch {
      savedState = {};
    }

    function persist() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(savedState));
      } catch {}
    }

    function updateCounts() {
      const flaggedTotal = Object.values(savedState).filter((v) => v && (v.kind || (v.note && v.note.trim()))).length;
      userFlagCountEl.textContent = String(flaggedTotal);
      minePillCountEl.textContent = String(flaggedTotal);
    }

    function applyFilters() {
      const county = countySelect.value;
      const q = searchBox.value.trim().toLowerCase();
      let shown = 0;

      for (const card of cards) {
        const id = card.dataset.id;
        const flags = (card.dataset.flags || '').split(',').filter(Boolean);
        const cardCounty = card.dataset.county || '';
        const haystack = card.dataset.search || '';
        const userEntry = savedState[id];
        const hasUserFlag = Boolean(userEntry && (userEntry.kind || (userEntry.note && userEntry.note.trim())));

        let matchesFilter = true;
        if (activeFilter === 'flagged') matchesFilter = flags.length > 0;
        else if (activeFilter === 'mine') matchesFilter = hasUserFlag;
        else if (activeFilter !== 'all') matchesFilter = flags.includes(activeFilter);

        const matchesCounty = !county || cardCounty === county;
        const matchesQuery = !q || haystack.includes(q);
        const visible = matchesFilter && matchesCounty && matchesQuery;
        card.classList.toggle('hidden', !visible);
        if (visible) shown += 1;
      }
      visibleCountEl.textContent = shown + ' shown';
    }

    for (const card of cards) {
      const id = card.dataset.id;
      const entry = savedState[id] || {};
      const buttons = Array.from(card.querySelectorAll('.triage-btn'));
      const noteInput = card.querySelector('.note-input');

      const syncCardUi = () => {
        const cur = savedState[id] || {};
        for (const btn of buttons) {
          btn.classList.toggle('on', cur.kind === btn.dataset.triage);
        }
        card.classList.toggle('user-flagged', Boolean(cur.kind || (cur.note && cur.note.trim())));
      };

      if (entry.note) noteInput.value = entry.note;
      syncCardUi();

      for (const btn of buttons) {
        btn.addEventListener('click', () => {
          const cur = savedState[id] || {};
          const nextKind = cur.kind === btn.dataset.triage ? '' : btn.dataset.triage;
          if (!nextKind && !(cur.note && cur.note.trim())) delete savedState[id];
          else savedState[id] = { kind: nextKind, note: cur.note || '' };
          persist();
          syncCardUi();
          updateCounts();
          if (activeFilter === 'mine') applyFilters();
        });
      }

      noteInput.addEventListener('input', () => {
        const cur = savedState[id] || {};
        const note = noteInput.value;
        if (!cur.kind && !note.trim()) delete savedState[id];
        else savedState[id] = { kind: cur.kind || '', note };
        persist();
        syncCardUi();
        updateCounts();
      });

      const zoomBtn = card.querySelector('[data-zoom-id]');
      if (zoomBtn) {
        zoomBtn.addEventListener('click', () => {
          lbImg.src = card.dataset.large || zoomBtn.querySelector('img').src;
          lbCaption.textContent = '#' + id + ' · ' + card.dataset.name + ' (' + card.dataset.county + ')';
          lightbox.classList.add('open');
        });
      }
    }

    for (const pill of filterPills) {
      pill.addEventListener('click', () => {
        activeFilter = pill.dataset.filter;
        for (const p of filterPills) p.classList.toggle('active', p === pill);
        applyFilters();
      });
    }

    countySelect.addEventListener('change', applyFilters);
    searchBox.addEventListener('input', applyFilters);

    copyFixBtn.addEventListener('click', async () => {
      const lines = ['# Level Art & Photo Fix List', ''];
      for (const card of cards) {
        const id = card.dataset.id;
        const entry = savedState[id];
        if (!entry || (!entry.kind && !(entry.note && entry.note.trim()))) continue;
        const kindLabel = entry.kind || 'Note';
        const notePart = entry.note && entry.note.trim() ? ' — ' + entry.note.trim() : '';
        lines.push('- **Level #' + id + ' (' + card.dataset.key + ')** — ' + card.dataset.name + ' (' + card.dataset.county + '): [' + kindLabel + ']' + notePart);
      }
      if (lines.length === 2) {
        alert('No levels flagged yet. Click "Bad Photo", "Bad Pixel Art", or "Both Wrong" on any level first.');
        return;
      }
      const md = lines.join('\\n');
      try {
        await navigator.clipboard.writeText(md);
        copyFixLabel.textContent = 'Copied Fix List!';
        setTimeout(() => {
          copyFixLabel.textContent = 'Copy Fix List';
        }, 1800);
      } catch {
        prompt('Copy this Markdown fix list:', md);
      }
    });

    resetFlagsBtn.addEventListener('click', () => {
      if (!confirm('Clear all your local flags and notes?')) return;
      savedState = {};
      persist();
      for (const card of cards) {
        card.classList.remove('user-flagged');
        for (const btn of card.querySelectorAll('.triage-btn')) btn.classList.remove('on');
        card.querySelector('.note-input').value = '';
      }
      updateCounts();
      applyFilters();
    });

    lbClose.addEventListener('click', () => lightbox.classList.remove('open'));
    lightbox.addEventListener('click', (e) => {
      if (e.target === lightbox) lightbox.classList.remove('open');
    });

    updateCounts();
    applyFilters();
  </script>
</body>
</html>
`;

const htmlOutPath = path.join(REPORTS_DIR, 'level-art-audit.html');
fs.writeFileSync(htmlOutPath, html, 'utf8');

console.log(`Audited ${records.length} levels (${flaggedCount} auto-flagged):`);
console.log(`  MUDDY_BLOB      : ${flagCounts.MUDDY_BLOB}`);
console.log(`  GIANT_BLOB      : ${flagCounts.GIANT_BLOB}`);
console.log(`  LOW_CONTRAST    : ${flagCounts.LOW_CONTRAST}`);
console.log(`  MISSING_PHOTO   : ${flagCounts.MISSING_PHOTO}`);
console.log(`  DUPLICATE_PHOTO : ${flagCounts.DUPLICATE_PHOTO}`);
console.log(`  BW_PHOTO        : ${flagCounts.BW_PHOTO}`);
console.log(`  TITLE_MISMATCH  : ${flagCounts.TITLE_MISMATCH}`);
console.log(`  SLUG_MISMATCH   : ${flagCounts.SLUG_MISMATCH}`);

const readabilityFlagged = records
  .filter((r) => r.flags.some((f) => f === 'MUDDY_BLOB' || f === 'GIANT_BLOB' || f === 'LOW_CONTRAST'))
  .sort((a, b) => a.silhouetteClarity - b.silhouetteClarity || b.mudShare - a.mudShare);
if (readabilityFlagged.length > 0) {
  console.log(`\nTop flagged muddy / low-clarity boards (${readabilityFlagged.length} total):`);
  for (const r of readabilityFlagged.slice(0, 15)) {
    const rFlags = r.flags.filter((f) => f === 'MUDDY_BLOB' || f === 'GIANT_BLOB' || f === 'LOW_CONTRAST').join(',');
    console.log(
      `  #${String(r.id).padStart(2)} ${r.key.padEnd(13)} ${r.name.padEnd(32)} clarity=${String(r.silhouetteClarity).padStart(3)}/100  mud=${String(Math.round(r.mudShare * 100)).padStart(2)}%  blob=${String(Math.round(r.largestBlobShare * 100)).padStart(2)}%  hues=${r.hueDiversity}  [${rFlags}]`,
    );
  }
}
console.log(`Wrote:`);
console.log(`  ${jsonOutPath}`);
console.log(`  ${htmlOutPath}`);
