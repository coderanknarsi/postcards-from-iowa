// Stage F — Technical Photograph Quality, Perceptual Deduplication & Subject-Aware Crop Engine
// Evaluates native photographs BEFORE resizing, computes SHA-256 + 64-bit dHash + dominant CIELAB palette,
// generates subject-aware crop proposals (protecting rooflines, towers, blades, wheels, faces, reflections),
// and writes isolated previews under reports/county-generation/<state>/<county>/previews/.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { HTTP_USER_AGENT, POSTCARD_CROP_CONFIG, TECHNICAL_THRESHOLDS } from './config.mjs';

export const TECH_STATUS = {
  ELIGIBLE: 'ELIGIBLE',
  ACCEPTABLE_WITH_NOTES: 'ACCEPTABLE_WITH_NOTES',
  REJECTED_LOW_RESOLUTION: 'REJECTED_LOW_RESOLUTION',
  REJECTED_TECHNICAL: 'REJECTED_TECHNICAL',
  DOWNLOAD_FAILED: 'DOWNLOAD_FAILED',
};

const toLinear = (c) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

export function rgbToLab([r, g, b]) {
  const [lr, lg, lb] = [toLinear(r), toLinear(g), toLinear(b)];
  const x = (lr * 0.4124 + lg * 0.3576 + lb * 0.1805) / 0.95047;
  const y = lr * 0.2126 + lg * 0.7152 + lb * 0.0722;
  const z = (lr * 0.0193 + lg * 0.1192 + lb * 0.9505) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

export function labDistance(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function rgbToHex([r, g, b]) {
  return `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Computes 64-bit horizontal gradient difference hash (dHash) as a 16-char hex string.
 */
export async function computePerceptualDHash(buffer) {
  const { data } = await sharp(buffer)
    .rotate()
    .grayscale()
    .resize(9, 8, { fit: 'fill' })
    .raw()
    .toBuffer({ resolveWithObject: true });

  let bits = '';
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const left = data[r * 9 + c];
      const right = data[r * 9 + c + 1];
      bits += left > right ? '1' : '0';
    }
  }
  let hex = '';
  for (let i = 0; i < 64; i += 4) {
    hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  }
  return hex;
}

export function hammingDistanceHex(hexA, hexB) {
  if (!hexA || !hexB || hexA.length !== hexB.length) return 64;
  let dist = 0;
  for (let i = 0; i < hexA.length; i += 1) {
    let xor = (parseInt(hexA[i], 16) ^ parseInt(hexB[i], 16)) & 0xf;
    while (xor) {
      dist += xor & 1;
      xor >>= 1;
    }
  }
  return dist;
}

/**
 * Downloads or reads a candidate's image bytes into the isolated staging cache (NEVER writes to public/).
 */
export async function acquireCandidateBuffer(candidate, imageCacheDir, { offline = false } = {}) {
  if (candidate.imageBuffer && Buffer.isBuffer(candidate.imageBuffer)) {
    return candidate.imageBuffer;
  }
  if (candidate.localFilePath && fs.existsSync(candidate.localFilePath)) {
    return fs.readFileSync(candidate.localFilePath);
  }

  const ext = '.img';
  const cachePath = imageCacheDir ? path.join(imageCacheDir, `${candidate.id}${ext}`) : null;
  if (cachePath && fs.existsSync(cachePath)) {
    return fs.readFileSync(cachePath);
  }
  if (offline) {
    throw new Error(`Image not cached for ${candidate.id} in offline mode`);
  }

  const mime = String(candidate.mime || '').toLowerCase();
  const isHugeOrTiff =
    /tiff/.test(mime) ||
    /\.tiff?$/i.test(String(candidate.originalUrl || '')) ||
    (candidate.nativeWidth > 3200 && candidate.imageUrl && candidate.imageUrl !== candidate.originalUrl);

  const primaryUrl = !isHugeOrTiff && candidate.originalUrl ? candidate.originalUrl : candidate.imageUrl || candidate.originalUrl;
  const fallbackUrl = primaryUrl === candidate.originalUrl ? candidate.imageUrl : candidate.originalUrl;
  if (!primaryUrl) {
    throw new Error(`No downloadable image URL for ${candidate.id}`);
  }

  let lastErr = null;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const urlToFetch = attempt >= 2 && fallbackUrl ? fallbackUrl : primaryUrl;
    const waitMs = attempt === 0 ? 550 : 2400 * attempt;
    await new Promise((r) => setTimeout(r, waitMs));
    try {
      const res = await fetch(urlToFetch, {
        headers: { 'User-Agent': HTTP_USER_AGENT },
        signal: AbortSignal.timeout(25_000),
      });
      if (res.status === 429 || res.status === 503) {
        const retryHeader = Number(res.headers.get('retry-after'));
        if (Number.isFinite(retryHeader) && retryHeader > 0) {
          await new Promise((r) => setTimeout(r, Math.min(15_000, retryHeader * 1000)));
        }
        lastErr = new Error(`HTTP ${res.status}`);
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (cachePath) {
        fs.mkdirSync(path.dirname(cachePath), { recursive: true });
        fs.writeFileSync(cachePath, buf);
      }
      return buf;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error(`Failed downloading ${primaryUrl}`);
}

/**
 * Evaluates native image technical metrics and proposes a subject-aware 1280x780 postcard crop
 * that preserves important architectural rooflines/towers/focal points AND checks the 1:1 Victory window.
 */
export async function evaluateTechnicalQualityAndCrop(candidate, buffer, { previewsDir = null } = {}) {
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();
  const meta = await sharp(buffer).metadata();

  // Respect EXIF orientation for true display width/height, and keep known provider nativeWidth if we fetched a 1280px preview of a huge TIFF
  const orientedSwap = meta.orientation && meta.orientation >= 5 && meta.orientation <= 8;
  const actualBufW = orientedSwap ? meta.height || 0 : meta.width || 0;
  const actualBufH = orientedSwap ? meta.width || 0 : meta.height || 0;
  const nativeWidth = Math.max(actualBufW, Number(candidate.nativeWidth) || 0);
  const nativeHeight = Math.max(actualBufH, Number(candidate.nativeHeight) || 0);

  if (!actualBufW || !actualBufH) {
    return {
      status: TECH_STATUS.REJECTED_TECHNICAL,
      sha256,
      reasons: ['Unreadable image dimensions'],
    };
  }

  const dHash = await computePerceptualDHash(buffer);

  // Sample a normalized analysis grid (max 320px) for sharpness, exposure, saturation, focal saliency, and dominant colors
  const analysisMax = 320;
  const { data, info } = await sharp(buffer)
    .rotate()
    .resize(analysisMax, analysisMax, { fit: 'inside', withoutEnlargement: true })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const W = info.width;
  const H = info.height;
  const lum = new Float32Array(W * H);
  const sat = new Float32Array(W * H);

  let overCount = 0;
  let underCount = 0;
  let satSum = 0;
  let lumSum = 0;
  let lumSqSum = 0;

  // 4x4 spatial color bins for dominant palette
  const colorBins = [];
  for (let i = 0; i < W * H; i += 1) {
    const r = data[i * 3];
    const g = data[i * 3 + 1];
    const b = data[i * 3 + 2];
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    lum[i] = y;
    lumSum += y;
    lumSqSum += y * y;
    if (y >= 247) overCount += 1;
    if (y <= 14) underCount += 1;

    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    const s = mx === 0 ? 0 : (mx - mn) / mx;
    sat[i] = s;
    satSum += s;

    if (i % 19 === 0) colorBins.push([r, g, b]);
  }

  const totalPx = W * H;
  const meanLum = lumSum / totalPx;
  const stdLum = Math.sqrt(Math.max(0, lumSqSum / totalPx - meanLum * meanLum));
  const overexposedShare = overCount / totalPx;
  const underexposedShare = underCount / totalPx;
  const meanSaturation = satSum / totalPx;

  // Laplacian variance / mean absolute Laplacian for sharpness + 2D saliency map + Red/Cyan 3D Anaglyph Stereogram check
  const edgeSal = new Float32Array(W * H);
  const dRed = new Float32Array(W * H);
  const dCyan = new Float32Array(W * H);
  let anaglyphFringePairs = 0;
  let lapAbsSum = 0;
  let lapCount = 0;
  for (let r = 1; r < H - 1; r += 1) {
    for (let c = 1; c < W - 1; c += 1) {
      const idx = r * W + c;
      const lap = Math.abs(
        4 * lum[idx] - lum[idx - 1] - lum[idx + 1] - lum[idx - W] - lum[idx + W],
      );
      lapAbsSum += lap;
      lapCount += 1;
      // Saliency combines crisp edge detail + vibrant chroma + non-blown midtones
      const midWeight = lum[idx] > 20 && lum[idx] < 242 ? 1.0 : 0.35;
      edgeSal[idx] = (lap * 0.7 + sat[idx] * 55) * midWeight;

      const R0 = data[idx * 3];
      const G0 = data[idx * 3 + 1];
      const B0 = data[idx * 3 + 2];
      dRed[idx] = Math.abs(data[(idx + 1) * 3] - data[(idx - 1) * 3]);
      const cp = 0.5 * (data[(idx + 1) * 3 + 1] + data[(idx + 1) * 3 + 2]);
      const cm = 0.5 * (data[(idx - 1) * 3 + 1] + data[(idx - 1) * 3 + 2]);
      dCyan[idx] = Math.abs(cp - cm);
      if (R0 - Math.max(G0, B0) > 38) {
        for (let dx = -12; dx <= 12; dx += 1) {
          if (dx === 0 || c + dx < 0 || c + dx >= W) continue;
          const j = (r * W + c + dx) * 3;
          if (Math.min(data[j + 1], data[j + 2]) - data[j] > 28) {
            anaglyphFringePairs += 1;
            break;
          }
        }
      }
    }
  }
  const sharpnessScore = lapCount > 0 ? Number((lapAbsSum / lapCount).toFixed(2)) : 0;

  let anaglyphCorr0 = 0;
  let anaglyphBestShiftCorr = 0;
  for (let dx = -12; dx <= 12; dx += 1) {
    let sum = 0;
    for (let r = 4; r < H - 4; r += 1) {
      for (let c = 14; c < W - 14; c += 1) {
        sum += dRed[r * W + c + dx] * dCyan[r * W + c];
      }
    }
    if (dx === 0) anaglyphCorr0 = sum;
    else if (Math.abs(dx) >= 2 && sum > anaglyphBestShiftCorr) anaglyphBestShiftCorr = sum;
  }
  const anaglyphShiftRatio = anaglyphCorr0 > 0 ? anaglyphBestShiftCorr / anaglyphCorr0 : 0;
  const anaglyphFringeRate = anaglyphFringePairs / Math.max(1, W * H);
  const isAnaglyphStereogram =
    (anaglyphShiftRatio > 1.06 && anaglyphFringeRate > 0.008) || anaglyphFringeRate > 0.035;

  // Extract 4 dominant colors via deterministic medoid bucketing
  const dominantColors = extractDominantColors(colorBins, 4);

  // Propose subject-aware 1280x780 crop on actualBufW x actualBufH
  const cropProposal = proposeSubjectAwareCrop({
    bufW: actualBufW,
    bufH: actualBufH,
    nativeWidth,
    nativeHeight,
    gridW: W,
    gridH: H,
    edgeSal,
    lum,
    focalPoint: candidate.focalPoint || null,
    preferredCrop: candidate.preferredCrop || null,
  });

  const aspect = nativeWidth / Math.max(1, nativeHeight);
  const notes = [];
  const rejectReasons = [];

  if (isAnaglyphStereogram) {
    rejectReasons.push(
      `Red/cyan 3D anaglyph stereogram detected (shiftRatio=${anaglyphShiftRatio.toFixed(2)}, fringeRate=${anaglyphFringeRate.toFixed(3)}) — unsuitable for 2D postcard reveal`,
    );
  }

  // Native resolution checks — never upscale low-res and pretend it is high-res!
  if (
    cropProposal.nativeCropWidth < TECHNICAL_THRESHOLDS.hardMinCropWidth ||
    cropProposal.nativeCropHeight < TECHNICAL_THRESHOLDS.hardMinCropHeight
  ) {
    rejectReasons.push(
      `Insufficient native crop resolution (${cropProposal.nativeCropWidth}x${cropProposal.nativeCropHeight} from ${nativeWidth}x${nativeHeight}; minimum ${TECHNICAL_THRESHOLDS.hardMinCropWidth}x${TECHNICAL_THRESHOLDS.hardMinCropHeight})`,
    );
  } else if (nativeWidth < TECHNICAL_THRESHOLDS.preferredMinWidth) {
    notes.push(`Moderate native width (${nativeWidth}px; 1600–3000px+ preferred)`);
  }

  if (aspect > TECHNICAL_THRESHOLDS.maxAspectRatio || aspect < TECHNICAL_THRESHOLDS.minAspectRatio) {
    const cropAreaShare = (cropProposal.extractBox.width * cropProposal.extractBox.height) / Math.max(1, actualBufW * actualBufH);
    const minRetention = Math.min(0.42, cropAreaShare * 0.92);
    if (cropProposal.saliencyRetention < minRetention) {
      rejectReasons.push(`Extreme aspect ratio (${aspect.toFixed(2)}:1) cannot frame focal subject cleanly`);
    } else {
      notes.push(`Recovered balanced postcard crop from ${aspect < 1 ? 'portrait' : 'wide panoramic'} original (${aspect.toFixed(2)}:1)`);
    }
  } else if (aspect < 1.0) {
    notes.push(`Portrait original (${nativeWidth}x${nativeHeight}) — recovered subject-aware landscape crop (${cropProposal.nativeCropWidth}x${cropProposal.nativeCropHeight})`);
  }

  if (sharpnessScore < TECHNICAL_THRESHOLDS.minLaplacianSharpness) {
    // Allow soft sunrise/sunset/fog scenes if contrast & chroma indicate intentional atmosphere, otherwise flag blur
    if (meanSaturation < 0.18 && stdLum < 32) {
      rejectReasons.push(`Excessively blurry or flat image (sharpness=${sharpnessScore}, contrast=${stdLum.toFixed(1)})`);
    } else {
      notes.push(`Soft atmospheric texture (sharpness=${sharpnessScore})`);
    }
  }

  if (overexposedShare > TECHNICAL_THRESHOLDS.maxOverexposedShare && meanLum > 205) {
    rejectReasons.push(`Severe highlight blowout (${(overexposedShare * 100).toFixed(0)}% clipped highlights)`);
  } else if (underexposedShare > TECHNICAL_THRESHOLDS.maxUnderexposedShare && meanLum < 42) {
    rejectReasons.push(`Severely underexposed (${(underexposedShare * 100).toFixed(0)}% crushed shadows)`);
  }

  if (meanSaturation > 0.82) {
    notes.push(`Unusually high color saturation (${meanSaturation.toFixed(2)})`);
  }

  // Deterministic preliminary technical score (0..100) used ONLY to rank eligible items before spending Vision budget
  const resScore = Math.min(30, (cropProposal.nativeCropWidth / 2200) * 30);
  const sharpComponent = Math.min(25, (sharpnessScore / 14) * 25);
  const exposureComponent =
    20 - Math.min(12, overexposedShare * 25) - Math.min(10, underexposedShare * 18);
  const contrastComponent = Math.min(15, (stdLum / 58) * 15);
  const cropComponent = Math.min(10, cropProposal.saliencyRetention * 11);
  const technicalScore = Number(
    Math.max(0, Math.min(100, resScore + sharpComponent + exposureComponent + contrastComponent + cropComponent)).toFixed(1),
  );

  // Write isolated staging previews when eligible/acceptable and previewsDir is provided
  let previewOrigRel = null;
  let previewCropRel = null;
  const status =
    rejectReasons.length > 0
      ? rejectReasons.some((r) => /resolution/i.test(r))
        ? TECH_STATUS.REJECTED_LOW_RESOLUTION
        : TECH_STATUS.REJECTED_TECHNICAL
      : notes.length > 0
        ? TECH_STATUS.ACCEPTABLE_WITH_NOTES
        : TECH_STATUS.ELIGIBLE;

  if (previewsDir && (status === TECH_STATUS.ELIGIBLE || status === TECH_STATUS.ACCEPTABLE_WITH_NOTES)) {
    fs.mkdirSync(previewsDir, { recursive: true });
    const origOut = path.join(previewsDir, `${candidate.id}-orig.jpg`);
    const cropOut = path.join(previewsDir, `${candidate.id}-crop.jpg`);

    if (!fs.existsSync(origOut)) {
      await sharp(buffer)
        .rotate()
        .resize(POSTCARD_CROP_CONFIG.previewOrigMaxDim, POSTCARD_CROP_CONFIG.previewOrigMaxDim, {
          fit: 'inside',
          withoutEnlargement: true,
        })
        .jpeg({ quality: 83, mozjpeg: true })
        .toFile(origOut);
    }

    if (!fs.existsSync(cropOut)) {
      await sharp(buffer)
        .rotate()
        .extract({
          left: cropProposal.extractBox.left,
          top: cropProposal.extractBox.top,
          width: cropProposal.extractBox.width,
          height: cropProposal.extractBox.height,
        })
        .resize(POSTCARD_CROP_CONFIG.previewCropWidth, POSTCARD_CROP_CONFIG.previewCropHeight, {
          fit: 'cover',
          withoutEnlargement: true,
        })
        .jpeg({ quality: 85, mozjpeg: true })
        .toFile(cropOut);
    }

    previewOrigRel = `previews/${candidate.id}-orig.jpg`;
    previewCropRel = `previews/${candidate.id}-crop.jpg`;
  }

  return {
    status,
    sha256,
    dHash,
    nativeWidth,
    nativeHeight,
    aspectRatio: Number(aspect.toFixed(3)),
    sharpnessScore,
    meanLuminance: Number(meanLum.toFixed(1)),
    contrastStdDev: Number(stdLum.toFixed(1)),
    overexposedShare: Number(overexposedShare.toFixed(3)),
    underexposedShare: Number(underexposedShare.toFixed(3)),
    meanSaturation: Number(meanSaturation.toFixed(3)),
    isGrayscaleArchival: meanSaturation < 0.06,
    dominantColors,
    cropProposal,
    technicalScore,
    notes,
    reasons: rejectReasons,
    previewOrigRel,
    previewCropRel,
  };
}

/**
 * Subject-aware crop optimizer: evaluates candidate 1.641:1 landscape windows across the photograph,
 * maximizing focal saliency inside both the 1280x780 postcard frame and its inner 1:1 Victory square,
 * while penalizing top-edge cuts through architectural rooflines, towers, or wheel rims!
 */
function proposeSubjectAwareCrop({
  bufW,
  bufH,
  nativeWidth,
  nativeHeight,
  gridW,
  gridH,
  edgeSal,
  lum,
  focalPoint,
  preferredCrop,
}) {
  const targetRatio = POSTCARD_CROP_CONFIG.targetAspect; // 1280 / 780 = 1.6410

  if (preferredCrop && preferredCrop.width > 0 && preferredCrop.height > 0) {
    const left = Math.max(0, Math.min(bufW - 1, Math.round(preferredCrop.left || 0)));
    const top = Math.max(0, Math.min(bufH - 1, Math.round(preferredCrop.top || 0)));
    const width = Math.min(bufW - left, Math.round(preferredCrop.width));
    const height = Math.min(bufH - top, Math.round(preferredCrop.height));
    return buildCropResult({ left, top, width, height }, bufW, bufH, nativeWidth, nativeHeight, 0.9, 'manifest_preferred_crop');
  }

  let cropW = bufW;
  let cropH = Math.round(bufW / targetRatio);
  if (cropH > bufH) {
    cropH = bufH;
    cropW = Math.round(bufH * targetRatio);
  }
  cropW = Math.max(1, Math.min(bufW, cropW));
  cropH = Math.max(1, Math.min(bufH, cropH));

  // Total image saliency
  let totalSal = 0;
  for (let i = 0; i < edgeSal.length; i += 1) totalSal += edgeSal[i];
  totalSal = Math.max(1e-6, totalSal);

  const scaleX = gridW / bufW;
  const scaleY = gridH / bufH;
  const gCropW = Math.max(2, Math.round(cropW * scaleX));
  const gCropH = Math.max(2, Math.round(cropH * scaleY));

  const stepsX = bufW > cropW ? 9 : 1;
  const stepsY = bufH > cropH ? 9 : 1;

  let bestBox = {
    left: Math.round((bufW - cropW) / 2),
    top: Math.round((bufH - cropH) / 2),
    width: cropW,
    height: cropH,
  };
  let bestScore = -Infinity;
  let bestRetention = 0.75;

  for (let sy = 0; sy < stepsY; sy += 1) {
    const tNorm = stepsY === 1 ? 0.5 : sy / (stepsY - 1);
    const top = Math.round((bufH - cropH) * tNorm);
    const gTop = Math.min(gridH - gCropH, Math.max(0, Math.round(top * scaleY)));

    for (let sx = 0; sx < stepsX; sx += 1) {
      const lNorm = stepsX === 1 ? 0.5 : sx / (stepsX - 1);
      const left = Math.round((bufW - cropW) * lNorm);
      const gLeft = Math.min(gridW - gCropW, Math.max(0, Math.round(left * scaleX)));

      // Measure saliency inside full postcard crop AND inner 1:1 Victory square
      let winSal = 0;
      let innerSqSal = 0;
      const sqSide = gCropH;
      const sqLeft = gLeft + Math.round((gCropW - sqSide) / 2);

      for (let r = gTop; r < gTop + gCropH; r += 1) {
        for (let c = gLeft; c < gLeft + gCropW; c += 1) {
          const val = edgeSal[r * gridW + c];
          winSal += val;
          if (c >= sqLeft && c < sqLeft + sqSide) innerSqSal += val;
        }
      }

      // Roofline / tower / spire protection: penalize windows whose top boundary slices directly through high-edge structures
      let topCutPenalty = 0;
      if (gTop > 1) {
        let topBorderEdge = 0;
        for (let c = gLeft; c < gLeft + gCropW; c += 1) {
          topBorderEdge += edgeSal[gTop * gridW + c];
          // Extra penalty for high dark-against-sky contrast right on the cut line
          const skyDiff = Math.abs(lum[gTop * gridW + c] - lum[Math.max(0, gTop - 2) * gridW + c]);
          topBorderEdge += skyDiff * 0.35;
        }
        topCutPenalty = (topBorderEdge / Math.max(1, gCropW)) * 1.4;
      }

      const retention = winSal / totalSal;
      const victoryRetention = innerSqSal / Math.max(1e-6, winSal);
      let score = retention * 100 + victoryRetention * 28 - topCutPenalty;

      // If focalPoint was supplied, strongly reward keeping focalPoint centered inside both postcard & 1:1 window
      if (focalPoint && Number.isFinite(focalPoint.x) && Number.isFinite(focalPoint.y)) {
        const fx = focalPoint.x * bufW;
        const fy = focalPoint.y * bufH;
        const cx = left + cropW / 2;
        const cy = top + cropH / 2;
        const distNorm = Math.hypot((fx - cx) / bufW, (fy - cy) / bufH);
        score -= distNorm * 95;
      } else {
        // Gentle upper-middle horizon bias (protects spires/rooflines over empty foreground pavement)
        score -= Math.abs(tNorm - 0.38) * 4.5 + Math.abs(lNorm - 0.5) * 3.0;
      }

      if (score > bestScore) {
        bestScore = score;
        bestRetention = Number(Math.min(1, retention).toFixed(3));
        bestBox = { left, top, width: cropW, height: cropH };
      }
    }
  }

  return buildCropResult(
    bestBox,
    bufW,
    bufH,
    nativeWidth,
    nativeHeight,
    bestRetention,
    focalPoint ? 'focal_point_guided_saliency' : 'subject_aware_roofline_safe_saliency',
  );
}

function buildCropResult(extractBox, bufW, bufH, nativeWidth, nativeHeight, saliencyRetention, strategy) {
  const norm = {
    x: Number((extractBox.left / bufW).toFixed(4)),
    y: Number((extractBox.top / bufH).toFixed(4)),
    w: Number((extractBox.width / bufW).toFixed(4)),
    h: Number((extractBox.height / bufH).toFixed(4)),
  };
  const nativeCropWidth = Math.round(norm.w * nativeWidth);
  const nativeCropHeight = Math.round(norm.h * nativeHeight);
  const cropFingerprint = crypto
    .createHash('sha256')
    .update(`${norm.x},${norm.y},${norm.w},${norm.h}:1280x780`)
    .digest('hex')
    .slice(0, 12);

  return {
    strategy,
    targetDimensions: `${POSTCARD_CROP_CONFIG.targetWidth}x${POSTCARD_CROP_CONFIG.targetHeight}`,
    shareExportFrame: `${POSTCARD_CROP_CONFIG.shareFrameWidth}x${POSTCARD_CROP_CONFIG.shareFrameHeight}`,
    victorySquareWindowChecked: true,
    extractBox,
    normalizedBox: norm,
    nativeCropWidth,
    nativeCropHeight,
    saliencyRetention,
    cropFingerprint,
  };
}

function extractDominantColors(rgbSamples, k = 4) {
  if (!rgbSamples.length) return [];
  // Bucket by quantized 4-bit RGB and pick top distinct CIELAB clusters
  const buckets = new Map();
  for (const rgb of rgbSamples) {
    const key = `${rgb[0] >> 5},${rgb[1] >> 5},${rgb[2] >> 5}`;
    const cur = buckets.get(key) || { count: 0, sum: [0, 0, 0] };
    cur.count += 1;
    cur.sum[0] += rgb[0];
    cur.sum[1] += rgb[1];
    cur.sum[2] += rgb[2];
    buckets.set(key, cur);
  }
  const sorted = [...buckets.values()]
    .map((b) => {
      const avg = [b.sum[0] / b.count, b.sum[1] / b.count, b.sum[2] / b.count];
      return { count: b.count, rgb: avg, lab: rgbToLab(avg), hex: rgbToHex(avg) };
    })
    .sort((a, b) => b.count - a.count);

  const chosen = [];
  for (const item of sorted) {
    if (chosen.every((c) => labDistance(c.lab, item.lab) >= 18)) {
      chosen.push(item);
      if (chosen.length >= k) break;
    }
  }
  const total = rgbSamples.length;
  return chosen.map((c) => ({
    hex: c.hex,
    share: Number((c.count / total).toFixed(3)),
    lab: c.lab.map((v) => Number(v.toFixed(1))),
  }));
}
