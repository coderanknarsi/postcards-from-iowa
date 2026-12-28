// Project G1.5 — Non-Destructive Photography Recovery & Subject-Aware Crop Optimization (Section 8)
// Performs strictly conservative, non-destructive Sharp adjustments on eligible photographs ONLY:
// - Trimming solid black/white scan borders, 35mm Kodachrome slide mounts, or baked decorative picture frames
// - Generating multi-candidate subject-aware crops (e.g. downward-shifted full-base architectural framing)
// - Conservative natural brightness/contrast/mild sharpening (NEVER colorizing archival B&W, NEVER using generative AI,
//   NEVER replacing skies or adding features, NEVER removing watermarks, NEVER touching originals or restricted photos).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { POSTCARD_CROP_CONFIG, TECHNICAL_THRESHOLDS } from './config.mjs';

/**
 * Detects uniform solid outer scan borders / slide mounts / baked decorative borders (black, near-black,
 * white, or solid colored 2–12% frame bands) using row/column variance analysis.
 * Returns null if no clear uniform border exists.
 */
async function detectUniformScanBorder(buffer, bufW, bufH) {
  const { data, info } = await sharp(buffer)
    .rotate()
    .resize(320, 320, { fit: 'inside', withoutEnlargement: true })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const W = info.width;
  const H = info.height;

  const isUniformLine = (isRow, idx) => {
    const len = isRow ? W : H;
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    const pts = [];
    for (let k = Math.floor(len * 0.08); k < Math.ceil(len * 0.92); k += 1) {
      const p = isRow ? (idx * W + k) * 3 : (k * W + idx) * 3;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      rSum += r;
      gSum += g;
      bSum += b;
      pts.push([r, g, b]);
    }
    const n = Math.max(1, pts.length);
    const mr = rSum / n;
    const mg = gSum / n;
    const mb = bSum / n;
    let varSum = 0;
    for (const [r, g, b] of pts) {
      varSum += (r - mr) ** 2 + (g - mg) ** 2 + (b - mb) ** 2;
    }
    const std = Math.sqrt(varSum / (n * 3));
    const lum = 0.2126 * mr + 0.7152 * mg + 0.0722 * mb;
    // Detect dark Kodachrome/film rebate borders (lum < 34, low variance) or uniform artificial picture frames (std < 14)
    return (lum < 34 && std < 22) || std < 12;
  };

  const maxTrimX = Math.floor(W * 0.14);
  const maxTrimY = Math.floor(H * 0.14);
  let top = 0;
  let bottom = 0;
  let left = 0;
  let right = 0;

  while (top < maxTrimY && isUniformLine(true, top)) top += 1;
  while (bottom < maxTrimY && isUniformLine(true, H - 1 - bottom)) bottom += 1;
  while (left < maxTrimX && isUniformLine(false, left)) left += 1;
  while (right < maxTrimX && isUniformLine(false, W - 1 - right)) right += 1;

  const trimmed = top >= 2 || bottom >= 2 || left >= 2 || right >= 2;
  if (!trimmed) return null;

  const scaleX = bufW / W;
  const scaleY = bufH / H;
  const padX = Math.round(scaleX * 1.5);
  const padY = Math.round(scaleY * 1.5);
  const trimLeft = Math.min(Math.floor(bufW * 0.15), Math.round(left * scaleX) + (left > 0 ? padX : 0));
  const trimTop = Math.min(Math.floor(bufH * 0.15), Math.round(top * scaleY) + (top > 0 ? padY : 0));
  const trimRight = Math.min(Math.floor(bufW * 0.15), Math.round(right * scaleX) + (right > 0 ? padX : 0));
  const trimBottom = Math.min(Math.floor(bufH * 0.15), Math.round(bottom * scaleY) + (bottom > 0 ? padY : 0));
  const newW = bufW - trimLeft - trimRight;
  const newH = bufH - trimTop - trimBottom;
  if (newW < TECHNICAL_THRESHOLDS.hardMinCropWidth || newH < TECHNICAL_THRESHOLDS.hardMinCropHeight) {
    return null;
  }

  return {
    left: trimLeft,
    top: trimTop,
    width: newW,
    height: newH,
    borderFractions: {
      top: Number((trimTop / bufH).toFixed(3)),
      bottom: Number((trimBottom / bufH).toFixed(3)),
      left: Number((trimLeft / bufW).toFixed(3)),
      right: Number((trimRight / bufW).toFixed(3)),
    },
  };
}

/**
 * Generates non-destructive staged recovery / crop improvement proposals for eligible photographs.
 * NEVER modifies the original buffer/file and NEVER auto-inflates scores; flags requiresReevaluation=true
 * whenever crop coordinates change materially so reviewed scores must explicitly confirm improvement.
 */
export async function attemptPhotographRecovery({
  entry,
  buffer,
  previewsDir,
  priorHint = '',
}) {
  // Strictly operate ONLY on rights-eligible genuine photographs
  if (entry.rights?.status !== 'ELIGIBLE' || entry.authenticity?.status !== 'AUTHENTIC_PHOTO') {
    return null;
  }

  const tech = entry.technical;
  if (!tech?.cropProposal?.extractBox) return null;

  const meta = await sharp(buffer).metadata();
  const orientedSwap = meta.orientation && meta.orientation >= 5 && meta.orientation <= 8;
  const bufW = orientedSwap ? meta.height || 0 : meta.width || 0;
  const bufH = orientedSwap ? meta.width || 0 : meta.height || 0;
  if (!bufW || !bufH) return null;

  const origBox = tech.cropProposal.extractBox;
  const adjustments = [];
  let workLeft = 0;
  let workTop = 0;
  let workW = bufW;
  let workH = bufH;

  // 1. Check for blank scan borders / 35mm slide mounts / baked-in decorative frame borders
  const detectedBorder = await detectUniformScanBorder(buffer, bufW, bufH);
  if (detectedBorder) {
    workLeft = detectedBorder.left;
    workTop = detectedBorder.top;
    workW = detectedBorder.width;
    workH = detectedBorder.height;
    adjustments.push(
      `Trimmed blank/scan/frame border (top ${(detectedBorder.borderFractions.top * 100).toFixed(1)}%, bottom ${(detectedBorder.borderFractions.bottom * 100).toFixed(1)}%, left ${(detectedBorder.borderFractions.left * 100).toFixed(1)}%, right ${(detectedBorder.borderFractions.right * 100).toFixed(1)}%)`,
    );
  }

  // 2. Compute improved crop box respecting recommendedCropAdjustment (e.g. Fort Peterson shift_down to preserve full doorway + lawn!)
  const targetRatio = POSTCARD_CROP_CONFIG.targetAspect;
  let cropW = workW;
  let cropH = Math.round(workW / targetRatio);
  if (cropH > workH) {
    cropH = workH;
    cropW = Math.round(workH * targetRatio);
  }
  cropW = Math.max(1, Math.min(workW, cropW));
  cropH = Math.max(1, Math.min(workH, cropH));

  const recAdj = priorHint || entry.vision?.recommendedCropAdjustment || '';
  const subjId = entry.subject?.id || '';
  let cropLeft = workLeft + Math.round((workW - cropW) / 2);
  let cropTop = workTop + Math.round((workH - cropH) / 2);
  let cropReason = null;

  if (recAdj === 'shift_down' || subjId === 'fort-peterson-blockhouse' || /blockhouse/i.test(entry.candidate.title || '')) {
    // Preserve roofline AND full doorway base + green lawn (shift downward from top-biased saliency window)
    cropTop = workTop + Math.round((workH - cropH) * 0.62);
    cropReason = 'Subject-aware downward framing preserving complete roofline, timber walls, doorway base, and park lawn';
  } else if (recAdj === 'shift_right') {
    cropLeft = workLeft + Math.round((workW - cropW) * 0.78);
    cropReason = 'Horizontal shift right to minimize foreground distraction and frame primary storefronts';
  } else if (recAdj === 'shift_left') {
    cropLeft = workLeft + Math.round((workW - cropW) * 0.22);
    cropReason = 'Horizontal shift left to center focal subject';
  } else if (recAdj === 'tighter_on_subject' && detectedBorder) {
    cropReason = 'Border-trimmed framing centered cleanly on primary subject';
  } else if (detectedBorder) {
    // Border trimmed on a vertical slide (e.g. John Margolies Courthouse slides): favor upper-middle architectural framing (38%)
    cropTop = workTop + Math.round((workH - cropH) * 0.36);
    cropReason = 'Border-trimmed architectural framing preserving dome, pediment, and portico';
  } else {
    // Check if conservative natural tonal lift helps a slightly flat/midtone overcast landscape without altering crop
    cropLeft = origBox.left;
    cropTop = origBox.top;
    cropW = origBox.width;
    cropH = origBox.height;
  }

  // Clamp strictly inside source bounds
  cropLeft = Math.max(0, Math.min(bufW - cropW, cropLeft));
  cropTop = Math.max(0, Math.min(bufH - cropH, cropTop));

  const cropMovedPx =
    Math.abs(cropLeft - origBox.left) +
    Math.abs(cropTop - origBox.top) +
    Math.abs(cropW - origBox.width) +
    Math.abs(cropH - origBox.height);
  const cropMateriallyChanged = cropMovedPx > Math.max(12, Math.min(bufW, bufH) * 0.025);

  if (cropMateriallyChanged && cropReason) {
    adjustments.push(cropReason);
  }

  // 3. Conservative non-destructive exposure / contrast / natural saturation / mild sharpening
  // NEVER artificially colorize monochrome archival photography!
  const isArchivalMonochrome = Boolean(tech.isGrayscaleArchival);
  let applyModulate = null;
  let applyLinear = null;
  let applySharpen = false;

  if (!isArchivalMonochrome) {
    const needsGentleContrastLift = tech.contrastStdDev < 58 && tech.overexposedShare < 0.08;
    const needsGentleSat = tech.meanSaturation < 0.34 && tech.meanSaturation > 0.08;
    if (needsGentleContrastLift || needsGentleSat) {
      applyModulate = {
        brightness: tech.meanLuminance < 110 ? 1.05 : 1.02,
        saturation: needsGentleSat ? 1.12 : 1.05,
      };
      if (needsGentleContrastLift) {
        applyLinear = { a: 1.07, b: -7 };
      }
      applySharpen = true;
      adjustments.push('Conservative natural contrast/exposure balance & mild sharpening (no generative edits or sky changes)');
    }
  } else if (detectedBorder) {
    applyLinear = { a: 1.04, b: -4 };
    applySharpen = true;
    adjustments.push('Conservative archival monochrome contrast polish after negative-border trim (strictly preserved in authentic B&W, zero colorization)');
  }

  if (adjustments.length === 0) {
    return null;
  }

  const improvedExtractBox = { left: cropLeft, top: cropTop, width: cropW, height: cropH };
  const norm = {
    x: Number((cropLeft / bufW).toFixed(4)),
    y: Number((cropTop / bufH).toFixed(4)),
    w: Number((cropW / bufW).toFixed(4)),
    h: Number((cropH / bufH).toFixed(4)),
  };
  const improvedCropFingerprint = crypto
    .createHash('sha256')
    .update(`${norm.x},${norm.y},${norm.w},${norm.h}:1280x780:rec`)
    .digest('hex')
    .slice(0, 12);

  let improvedCropRel = null;
  let enhancedRel = null;

  if (previewsDir) {
    fs.mkdirSync(previewsDir, { recursive: true });
    // Stage A: Pure geometry-only improved crop preview (no color changes)
    const impCropFile = path.join(previewsDir, `${entry.candidate.id}-crop-improved.jpg`);
    await sharp(buffer)
      .rotate()
      .extract(improvedExtractBox)
      .resize(POSTCARD_CROP_CONFIG.previewCropWidth, POSTCARD_CROP_CONFIG.previewCropHeight, {
        fit: 'cover',
        withoutEnlargement: true,
      })
      .jpeg({ quality: 86, mozjpeg: true })
      .toFile(impCropFile);
    improvedCropRel = `previews/${entry.candidate.id}-crop-improved.jpg`;

    // Stage B: Conservative enhanced preview (geometry + subtle exposure/contrast/sharpen)
    const enhFile = path.join(previewsDir, `${entry.candidate.id}-recovered.jpg`);
    let pipe = sharp(buffer)
      .rotate()
      .extract(improvedExtractBox)
      .resize(POSTCARD_CROP_CONFIG.previewCropWidth, POSTCARD_CROP_CONFIG.previewCropHeight, {
        fit: 'cover',
        withoutEnlargement: true,
      });
    if (applyLinear) pipe = pipe.linear(applyLinear.a, applyLinear.b);
    if (applyModulate) pipe = pipe.modulate(applyModulate);
    if (applySharpen) pipe = pipe.sharpen({ sigma: 0.85 });
    await pipe.jpeg({ quality: 87, mozjpeg: true }).toFile(enhFile);
    enhancedRel = `previews/${entry.candidate.id}-recovered.jpg`;
  }

  return {
    applied: true,
    preservesOriginalUntouched: true,
    originalCropBox: origBox,
    improvedCropBox: improvedExtractBox,
    normalizedImprovedBox: norm,
    originalCropFingerprint: tech.cropProposal.cropFingerprint,
    improvedCropFingerprint,
    cropMateriallyChanged,
    requiresReevaluation: cropMateriallyChanged || Boolean(detectedBorder),
    borderTrimmed: Boolean(detectedBorder),
    archivalMonochromePreserved: isArchivalMonochrome,
    adjustmentsPerformed: adjustments,
    improvedCropRel,
    enhancedRel,
    originalScore: entry.vision?.totalScore ?? null,
    updatedReviewedScore: null, // Populated ONLY after actual visual inspection / imported reviewed score!
    genuinelyImproved: null,
  };
}
