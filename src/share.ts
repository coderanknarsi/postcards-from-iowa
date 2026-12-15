/*
 * Native & web sharing helpers for Postcard reveals, Wordle-style Daily Puzzle results,
 * and Neighbor Invites.
 *
 * Strictly zero Pop Cans or automatic currency on share-sheet open (prevents the tap-and-cancel exploit
 * and keeps Monthly/Yearly Prize Boards 100% skill-based).
 */
import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import { APP_NAME, PACKAGE_ID } from './brand';
import { trackEvent } from './analytics';

export const PLAY_STORE_URL = `https://play.google.com/store/apps/details?id=${PACKAGE_ID}`;
export const APP_STORE_URL = 'https://apps.apple.com/app/id6840385676';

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
