/*
 * Native & web sharing helpers for Postcard reveals, Wordle-style Daily Puzzle results,
 * and Neighbor Invites.
 *
 * Strictly zero Pop Cans or automatic currency on share-sheet open (prevents the tap-and-cancel exploit
 * and keeps Monthly/Yearly Prize Boards 100% skill-based).
 */
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { APP_NAME, PACKAGE_ID } from './brand';
import { trackCommunityPostcardShared, trackEvent } from './analytics';

export const PLAY_STORE_URL = `https://play.google.com/store/apps/details?id=${PACKAGE_ID}`;
export const APP_STORE_URL = 'https://apps.apple.com/app/id6840385676';
export const GAME_SITE_URL = 'https://postcardsfromthemidwest.com';
export const PLAY_DOWNLOAD_URL = 'https://postcardsfromthemidwest.com/play';
export const PRINTED_POSTCARD_FOOTER = 'Play free on iOS & Android • postcardsfromthemidwest.com/play';

/**
 * Builds the live public `/play` download & referral URL anchored to `postcardsfromthemidwest.com/play`.
 * Never uses `window.location.origin`, `127.0.0.1`, or `localhost`. Properly encodes special characters
 * and preserves any existing query parameters on `baseUrl`.
 */
export function buildPlayShareUrl(referralCode?: string | null, baseUrl: string = PLAY_DOWNLOAD_URL): string {
  const safeBase =
    /^https:\/\/postcardsfromthemidwest\.com\b/i.test(baseUrl) ? baseUrl : PLAY_DOWNLOAD_URL;
  const parsed = new URL(safeBase);
  const clean = (referralCode ?? '').trim();
  if (clean) {
    parsed.searchParams.set('ref', clean);
  }
  return parsed.toString();
}

export function postcardExportFilename(title: string, county?: string): string {
  const safeSlug =
    (title || county || 'iowa-postcard')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'iowa-postcard';
  return `postcard-${safeSlug}.jpg`;
}

export function isNativePlatformRuntime(): boolean {
  return Capacitor.isNativePlatform();
}

export function isMobileTouchWebShareAvailable(): boolean {
  if (Capacitor.isNativePlatform() || typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  if (typeof navigator.share !== 'function') return false;
  const coarsePointer = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
  const hasTouch = (navigator.maxTouchPoints ?? 0) > 0;
  return coarsePointer || hasTouch;
}

export type ShareOutcome = 'shared' | 'copied' | 'cancelled';

export interface SharePayload {
  title: string;
  text: string;
  url?: string;
  dialogTitle?: string;
  surface?:
    | 'postcard'
    | 'daily_result'
    | 'neighbor_invite'
    | 'roadside'
    | 'photo_approved'
    | 'photo_featured'
    | 'prize_win';
}

export function shareLinkWithInvite(inviteCode?: string | null): string {
  if (typeof window !== 'undefined' && Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios') {
    return APP_STORE_URL;
  }
  const clean = inviteCode?.trim();
  if (!clean) return PLAY_STORE_URL;
  return `${PLAY_STORE_URL}&referrer=${encodeURIComponent(`invite_${clean}`)}`;
}

export function buildLandmarkShareText(opts: {
  name: string;
  location: string;
  county: string;
  inviteCode?: string | null;
}): string {
  const place = opts.location ? `${opts.location} (${opts.county})` : opts.county;
  const inviteLine = opts.inviteCode?.trim()
    ? `\nUse my Neighbor Code ${opts.inviteCode.trim()} for +75 bonus Coins after Level 3!`
    : '';
  return `I just unlocked the ${opts.name} postcard in ${place} in ${APP_NAME}! 🚜📮 Can you beat my county?${inviteLine}`;
}

export function buildNeighborSnapshotShareText(opts: {
  title: string;
  town?: string;
  county: string;
  credit?: string;
}): string {
  const place = [opts.town?.trim(), opts.county.trim()].filter(Boolean).join(', ');
  return `Spotted a great hometown postcard from ${place || 'the Midwest'} — "${opts.title}" in ${APP_NAME}! 📸🌾`;
}

export function buildNeighborFeaturedShareText(opts: {
  title?: string;
  county?: string;
  inviteCode?: string | null;
}): string {
  const link = shareLinkWithInvite(opts.inviteCode);
  return `My Iowa photo is this week's Featured Neighbor Puzzle in ${APP_NAME}! Play it this week: ${link}`;
}

export function buildNeighborApprovedShareText(opts: {
  title?: string;
  county?: string;
  inviteCode?: string | null;
}): string {
  const cleanCounty = opts.county?.trim() || 'Iowa';
  const link = shareLinkWithInvite(opts.inviteCode);
  return `My ${cleanCounty} photo is live in the Neighbors' Postcards album in ${APP_NAME}! Check it out: ${link}`;
}

export function buildPrizeWinShareText(opts: {
  periodKind: 'week' | 'month' | 'year';
  prizeTitle: string;
  homeCounty?: string;
  inviteCode?: string | null;
}): string {
  const periodWord =
    opts.periodKind === 'week' ? 'Weekly' : opts.periodKind === 'month' ? 'Monthly' : 'Yearly Grand';
  const countyPart =
    opts.homeCounty && opts.homeCounty !== 'Outside Iowa' ? ` representing ${opts.homeCounty}` : '';
  const inviteLine = opts.inviteCode?.trim()
    ? `\nUse my Neighbor Code ${opts.inviteCode.trim()} for +75 bonus Coins after Level 3!`
    : '';
  return (
    `I just won the ${periodWord} Prize (${opts.prizeTitle}) in ${APP_NAME}${countyPart}! 🏆🌽` +
    `${inviteLine}\nCome play Iowa's puzzle road trip: ${shareLinkWithInvite(opts.inviteCode)}`
  );
}

/**
 * Wordle-style spoiler-free Weekly Puzzle share card.
 * Intentionally omits the puzzle's landmark name so friends in group chats don't get spoiled.
 */
export function buildDailyResultShareText(opts: {
  dateLabel?: string;
  stars: 2 | 3;
  usedBooster?: boolean;
  streak: number;
  inviteCode?: string | null;
}): string {
  const header = opts.dateLabel
    ? `${APP_NAME} • Weekly Puzzle (${opts.dateLabel})`
    : `${APP_NAME} • Weekly Puzzle`;
  const starBadge = opts.stars === 3 ? '★★★' : '★★☆';
  const clearLabel = opts.stars === 3 && !opts.usedBooster ? '3★ Clean Clear' : `${opts.stars}★ Clear`;
  const streakCount = Math.max(1, Math.floor(opts.streak));
  const streakPart = `🔥 ${streakCount}-Week Streak`;
  const inviteLine = opts.inviteCode?.trim() ? `\nNeighbor Code: ${opts.inviteCode.trim()} (+75 Coins)` : '';
  return `${header}\n🚜 ${starBadge} ${clearLabel} | ${streakPart}${inviteLine}\nPlay this week's puzzle: ${shareLinkWithInvite(opts.inviteCode)}`;
}

export function buildNeighborInviteShareText(inviteCode: string): string {
  const clean = inviteCode.trim();
  return (
    `Come road-trip across Iowa with me in ${APP_NAME}! 🚜🌽\n` +
    `Enter my Neighbor Code ${clean} and clear Level 3 so we both get +75 free Coins:`
  );
}

async function copyToClipboard(content: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(content);
      return true;
    } catch {
      // Fall through to legacy selection copy.
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const area = document.createElement('textarea');
    area.value = content;
    area.setAttribute('readonly', 'true');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

function isUserCancelError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof DOMException && err.name === 'AbortError') return true;
  const msg = err instanceof Error ? err.message : String(err);
  return /cancel|abort|dismissed|user did not share/i.test(msg);
}

/**
 * Shares via @capacitor/share on native Android/iOS, Web Share API on mobile web,
 * or clipboard copy on desktop browsers.
 */
export async function shareContent(payload: SharePayload): Promise<ShareOutcome> {
  const fullCopy = payload.url && !payload.text.includes(payload.url)
    ? `${payload.text}\n${payload.url}`
    : payload.text;

  if (Capacitor.isNativePlatform()) {
    try {
      const can = await Share.canShare();
      if (can.value) {
        await Share.share({
          title: payload.title,
          text: payload.text,
          url: payload.url,
          dialogTitle: payload.dialogTitle ?? payload.title,
        });
        trackEvent('share_triggered', { surface: payload.surface ?? 'postcard', method: 'native' });
        return 'shared';
      }
    } catch (err) {
      if (isUserCancelError(err)) return 'cancelled';
    }
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: payload.title,
        text: payload.text,
        url: payload.url,
      });
      trackEvent('share_triggered', { surface: payload.surface ?? 'postcard', method: 'web_share' });
      return 'shared';
    } catch (err) {
      if (isUserCancelError(err)) return 'cancelled';
    }
  }

  const copied = await copyToClipboard(fullCopy);
  if (copied) {
    trackEvent('share_triggered', { surface: payload.surface ?? 'postcard', method: 'clipboard' });
  }
  return copied ? 'copied' : 'cancelled';
}

export async function copyTextDirect(text: string): Promise<boolean> {
  return copyToClipboard(text);
}

/* ---------- Branded Digital Postcard PNG Renderer ---------- */

export interface ShareablePostcardInput {
  photoUrl: string;
  title: string;
  town?: string;
  county: string;
  story?: string;
  credit?: string;
  capturedSeason?: string;
  badgeLabel?: string;
  inviteCode?: string | null;
  surface?: SharePayload['surface'];
}

function loadCorsImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src || typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    if (/^https?:/.test(src)) {
      img.crossOrigin = 'anonymous';
    }
    const timer = window.setTimeout(() => resolve(null), 9000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines) {
    const consumed = lines.join(' ').split(/\s+/).length;
    if (consumed < words.length) {
      let last = lines[maxLines - 1];
      while (last.length > 4 && ctx.measureText(`${last}…`).width > maxWidth) {
        last = last.slice(0, -1).trimEnd();
      }
      lines[maxLines - 1] = `${last}…`;
    }
  }
  return lines;
}

/**
 * Renders a clean 1080x810 digital postcard JPEG onto an offscreen canvas.
 * Photograph-dominant with ZERO badges, coins, game stats, or promotional clutter —
 * just the photo, county tag, title, `Photo by [Name]`, subtle postmark, and clean download footer.
 * Returns `null` if CORS blocks pixel readback or Canvas is unavailable.
 */
export async function renderShareablePostcardBlob(input: ShareablePostcardInput): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;
  const img = await loadCorsImage(input.photoUrl);
  if (!img || !img.naturalWidth || !img.naturalHeight) return null;

  try {
    const width = 1080;
    const height = 810;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Warm cream postcard stock background
    ctx.fillStyle = '#fffaf0';
    ctx.fillRect(0, 0, width, height);

    // Subtle paper frame outline
    ctx.strokeStyle = '#e5cfa8';
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, width - 16, height - 16);

    // Classic red & blue airmail stripes along top and bottom
    const stripeH = 12;
    const drawAirmailBar = (y: number) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(12, y, width - 24, stripeH);
      ctx.clip();
      ctx.fillStyle = '#fffaf0';
      ctx.fillRect(12, y, width - 24, stripeH);
      for (let x = -36; x < width + 36; x += 42) {
        ctx.fillStyle = '#cf3f32';
        ctx.beginPath();
        ctx.moveTo(x, y + stripeH);
        ctx.lineTo(x + 12, y);
        ctx.lineTo(x + 26, y);
        ctx.lineTo(x + 14, y + stripeH);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#2d6eb5';
        ctx.beginPath();
        ctx.moveTo(x + 21, y + stripeH);
        ctx.lineTo(x + 33, y);
        ctx.lineTo(x + 47, y);
        ctx.lineTo(x + 35, y + stripeH);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    };
    drawAirmailBar(12);
    drawAirmailBar(height - 12 - stripeH);

    // Dominant photograph frame (~72% of postcard height)
    const frameX = 36;
    const frameY = 38;
    const frameW = width - 72;
    const frameH = 576;

    ctx.save();
    ctx.shadowColor = 'rgba(72, 42, 16, 0.16)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 5;
    drawRoundedRectPath(ctx, frameX - 6, frameY - 6, frameW + 12, frameH + 12, 18);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();

    ctx.save();
    drawRoundedRectPath(ctx, frameX, frameY, frameW, frameH, 12);
    ctx.clip();
    const imgRatio = img.naturalWidth / img.naturalHeight;
    const boxRatio = frameW / frameH;
    let drawW = frameW;
    let drawH = frameH;
    let drawX = frameX;
    let drawY = frameY;
    if (imgRatio > boxRatio) {
      drawW = frameH * imgRatio;
      drawX = frameX - (drawW - frameW) / 2;
    } else {
      drawH = frameW / imgRatio;
      drawY = frameY - (drawH - frameH) / 2;
    }
    ctx.drawImage(img, drawX, drawY, drawW, drawH);
    ctx.restore();

    // Clean county tag pill on photo corner
    const countyTag = [input.town?.trim(), input.county.trim()].filter(Boolean).join(' · ') || 'Iowa';
    ctx.save();
    ctx.font = '700 20px "Fredoka", "Nunito", system-ui, sans-serif';
    const pillPadX = 18;
    const pillW = Math.min(frameW - 36, ctx.measureText(countyTag).width + pillPadX * 2);
    const pillX = frameX + 18;
    const pillY = frameY + 18;
    drawRoundedRectPath(ctx, pillX, pillY, pillW, 38, 19);
    ctx.fillStyle = 'rgba(46, 26, 12, 0.78)';
    ctx.fill();
    ctx.fillStyle = '#fffaf0';
    ctx.textBaseline = 'middle';
    ctx.fillText(countyTag, pillX + pillPadX, pillY + 20, pillW - pillPadX * 2);
    ctx.restore();

    // Bottom clean typography strip (Title + Photo by [Name] + clean download footer)
    const textX = 42;
    const maxTextW = 790;

    ctx.fillStyle = '#4a2910';
    ctx.font = '800 34px "Fredoka", "Nunito", system-ui, sans-serif';
    ctx.textBaseline = 'alphabetic';
    const titleLines = wrapCanvasText(ctx, input.title || `Greetings from ${countyTag}`, maxTextW, 1);
    ctx.fillText(titleLines[0] ?? input.title, textX, 666);

    if (input.credit?.trim()) {
      ctx.fillStyle = '#7c4f24';
      ctx.font = '700 21px "Fredoka", "Nunito", system-ui, sans-serif';
      ctx.fillText(`Photo by ${input.credit.trim()}`, textX, 702, maxTextW);
    }

    // Clean download footer (always clean regardless of referral code)
    ctx.fillStyle = '#9a5b18';
    ctx.font = '700 18px "Fredoka", "Nunito", system-ui, sans-serif';
    ctx.fillText(PRINTED_POSTCARD_FOOTER, textX, 756, maxTextW);

    // Subtle red postmark circle on bottom-right
    const stampCx = width - 118;
    const stampCy = 696;
    ctx.save();
    ctx.translate(stampCx, stampCy);
    ctx.rotate(-0.11);
    ctx.strokeStyle = 'rgba(196, 56, 44, 0.58)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 56, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 46, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(180, 42, 32, 0.72)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 11.5px system-ui, sans-serif';
    const stampPlace = (input.town?.trim() || input.county.replace(/ County$/i, '') || 'IOWA')
      .toUpperCase()
      .slice(0, 13);
    ctx.fillText(stampPlace, 0, -18);
    ctx.font = '900 13.5px system-ui, sans-serif';
    ctx.fillText('IOWA ★ USA', 0, 1);
    ctx.font = '800 10px system-ui, sans-serif';
    ctx.fillText('POSTCARD', 0, 19);
    ctx.restore();

    return await new Promise<Blob | null>((resolve) => {
      try {
        canvas.toBlob((blob) => resolve(blob), 'image/jpeg', 0.9);
      } catch {
        resolve(null);
      }
    });
  } catch {
    return null;
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read image blob.'));
    reader.readAsDataURL(blob);
  });
}

/** Triggers a direct JPEG file download on web/desktop browsers (no surprise share sheet). */
export function downloadPostcardJpeg(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}

/** Copies warm postcard caption + live `/play` referral URL to clipboard. */
export async function copyPostcardShareLink(input: {
  title: string;
  town?: string;
  county: string;
  credit?: string;
  inviteCode?: string | null;
  surface?: SharePayload['surface'];
}): Promise<boolean> {
  const url = buildPlayShareUrl(input.inviteCode);
  const text = buildNeighborSnapshotShareText({
    title: input.title,
    town: input.town,
    county: input.county,
    credit: input.credit,
  });
  const ok = await copyToClipboard(`${text}\n${url}`);
  if (ok) {
    trackCommunityPostcardShared({
      mode: 'text',
      county: input.county,
      surface: input.surface ?? 'postcard',
    });
  }
  return ok;
}

/**
 * Shares a rendered branded postcard JPEG via Capacitor Filesystem + Share on native Android/iOS
 * (writing to `Directory.Cache` and passing `url` separately so Android doesn't duplicate links),
 * via Web Share API (`navigator.share({ files })`) on mobile web, or direct JPEG download on desktop.
 * Gracefully falls back to text + `/play` URL if JPEG export fails.
 */
export async function sharePostcardImageOrText(
  input: ShareablePostcardInput,
  preRenderedBlob?: Blob | null,
): Promise<{ outcome: ShareOutcome; mode: 'image' | 'text' }> {
  const url = buildPlayShareUrl(input.inviteCode);
  const text = buildNeighborSnapshotShareText({
    title: input.title,
    town: input.town,
    county: input.county,
    credit: input.credit,
  });
  const surface = input.surface ?? 'postcard';
  const filename = postcardExportFilename(input.title, input.county);
  const blob = preRenderedBlob !== undefined ? preRenderedBlob : await renderShareablePostcardBlob(input);

  if (Capacitor.isNativePlatform()) {
    try {
      const can = await Share.canShare();
      if (can.value) {
        if (blob) {
          try {
            const base64 = await blobToBase64(blob);
            const written = await Filesystem.writeFile({
              path: filename,
              data: base64,
              directory: Directory.Cache,
            });
            await Share.share({
              title: `${input.title} — ${APP_NAME}`,
              text,
              url,
              files: [written.uri],
              dialogTitle: 'Share Iowa Postcard',
            });
            trackCommunityPostcardShared({ mode: 'image', county: input.county, surface });
            return { outcome: 'shared', mode: 'image' };
          } catch (err) {
            if (isUserCancelError(err)) return { outcome: 'cancelled', mode: 'image' };
            // Fall through to native text + url share below.
          }
        }
        await Share.share({
          title: `${input.title} — ${APP_NAME}`,
          text,
          url,
          dialogTitle: 'Share Iowa Postcard',
        });
        trackCommunityPostcardShared({ mode: 'text', county: input.county, surface });
        return { outcome: 'shared', mode: 'text' };
      }
    } catch (err) {
      if (isUserCancelError(err)) return { outcome: 'cancelled', mode: 'text' };
    }
  }

  if (blob) {
    const file = new File([blob], filename, { type: 'image/jpeg' });
    if (isMobileTouchWebShareAvailable() && typeof navigator.share === 'function') {
      const canShareFiles =
        typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : false;
      if (canShareFiles) {
        try {
          await navigator.share({
            files: [file],
            title: `${input.title} — ${APP_NAME}`,
            text: `${text}\n${url}`,
          });
          trackCommunityPostcardShared({ mode: 'image', county: input.county, surface });
          return { outcome: 'shared', mode: 'image' };
        } catch (err) {
          if (isUserCancelError(err)) return { outcome: 'cancelled', mode: 'image' };
        }
      }
    }

    try {
      downloadPostcardJpeg(blob, filename);
      trackCommunityPostcardShared({ mode: 'image', county: input.county, surface });
      return { outcome: 'shared', mode: 'image' };
    } catch {
      // Fall through to text share below.
    }
  }

  const outcome = await shareContent({
    title: `${input.title} — ${APP_NAME}`,
    text,
    url,
    dialogTitle: 'Share Iowa Postcard',
    surface,
  });
  if (outcome === 'shared' || outcome === 'copied') {
    trackCommunityPostcardShared({ mode: 'text', county: input.county, surface });
  }
  return { outcome, mode: 'text' };
}
