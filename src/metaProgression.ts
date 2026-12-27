/*
 * Project 9 Meta-Progression Engine:
 *   1. Daily Mail — Non-Punitive 7-Day Stamp Collection + Unified Notification Inbox
 *   2. Complementary Daily Road Trip Missions (3 natural objectives resetting midnight America/Chicago)
 *   3. The Great Iowa Road Trip — 7-Day Weekly Track (resetting Monday 00:00 America/Chicago; permanent stamps)
 *   4. Victory Overlapping Progress Bars Selector (max 2 highest-priority bars)
 *
 * All resets use DST-safe `America/Chicago` calendar boundaries (`chicagoDateKey`, `chicagoWeekKey` from `src/xp.ts`).
 * All rewards strictly enforce `0 Pop Cans` and use canonical idempotent claim keys persisted locally
 * (and verified server-side via `public.claim_meta_reward` for synced Supabase accounts).
 */
import { BOOSTERS, type BoosterId } from './boosters';
import { STORAGE_PREFIX } from './brand';
import {
  commemorativeStampForMailCycle,
  DAILY_MAIL_DAYS,
  DAILY_MISSION_ECONOMY,
  dailyMailPayoutFor,
  WEEKLY_ROADTRIP_STOPS,
  weeklyStampForWeekKey,
  type EconomyPayout,
  type EconomyRewardCategory,
  type WeeklyRoadTripStopSpec,
} from './economyConfig';
import type { Chapter } from './game';
import { clearConfirmedServerMetaClaimKeys, readConfirmedServerMetaClaimKeys } from './metaRewardSync';
import { addDiesel, type PhotoXpNotice, type Progress } from './progress';
import { chicagoDateKey, chicagoWeekKey } from './xp';

export const META_STORAGE_KEY = `${STORAGE_PREFIX}:meta-progression:v1`;
const MAX_CLAIMED_KEYS = 240;
const MAX_READ_INBOX_IDS = 120;

export type DailyMissionKind =
  | 'complete_levels'
  | 'collect_tiles'
  | 'earn_stars'
  | 'clean_clears'
  | 'clear_colors'
  | 'dispatch_crates';

export interface DailyMissionItem {
  id: string;
  kind: DailyMissionKind;
  title: string;
  target: number;
  progress: number;
  rewardCoins: number;
  claimed: boolean;
}

export interface DailyMailState {
  /** 0..6 index of the NEXT day stamp to claim (0 = Day 1, 6 = Day 7). Never resets on missed days. */
  cycleDayIndex: number;
  /** 1-based cycle counter (increments each time Day 7 is claimed). */
  cycleNumber: number;
  /** America/Chicago YYYY-MM-DD of the most recent Daily Mail claim, or null. */
  lastClaimDayKey: string | null;
  /** America/Chicago YYYY-MM-DD when Daily Mail was last auto-opened/checked. */
  lastVisitedDayKey: string | null;
}

export interface DailyMissionsState {
  /** America/Chicago YYYY-MM-DD for this set of 3 complementary missions. */
  dayKey: string;
  missions: DailyMissionItem[];
  bonusClaimed: boolean;
}

export interface WeeklyRoadTripState {
  /** America/Chicago Monday YYYY-MM-DD for this weekly track. */
  weekKey: string;
  /** Eligible levels completed this week (campaign, replays, weekly neighbor puzzle, album, seasonal). */
  levelsCompleted: number;
  /** Stop IDs claimed during this week. */
  claimedStopIds: string[];
}

export interface CollectedStampRecord {
  id: string;
  earnedAt: string;
  source: 'daily_mail' | 'weekly_roadtrip';
  periodKey: string;
}

export interface MetaProgressionState {
  version: 1;
  dailyMail: DailyMailState;
  dailyMissions: DailyMissionsState;
  weeklyRoadTrip: WeeklyRoadTripState;
  /** Permanent collectible stamps earned from Daily Mail Day 7 and Weekly Road Trip Stop 5 (never reset). */
  collectedStamps: CollectedStampRecord[];
  /** Canonical idempotent claim keys already granted on this device (local or server-synced). */
  claimedRewardKeys: string[];
  /** Subset of `claimedRewardKeys` explicitly confirmed by Supabase `claim_meta_reward` / `list_my_meta_reward_claims`. */
  serverConfirmedClaimKeys?: string[];
  /** Read inbox item IDs so the red mailbox flag stays accurate and non-nagging. */
  readInboxIds: string[];
}

export interface MetaGameplayEvent {
  /** Number of tiles cleared on this completed puzzle. */
  tilesCollected: number;
  /** Stars earned on this clear (2 or 3). */
  starsEarned: 2 | 3;
  /** True when cleared cleanly with 3 stars and 0 boosters/rescues. */
  cleanClear: boolean;
  /** Distinct colors cleared on this board. */
  colorsCleared: number;
  /** Number of raccoon crews/crates dispatched during this puzzle. */
  cratesDispatched: number;
  /** Play mode (all eligible play modes advance missions & weekly road trip, including post-100 replays). */
  mode: 'campaign' | 'daily' | 'album' | 'seasonal';
  /** Dev finish shortcut never counts toward real progression. */
  devFinished?: boolean;
}

export interface MetaClaimDescriptor {
  claimKey: string;
  category: EconomyRewardCategory;
  periodKey: string;
  payout: EconomyPayout;
}

export interface MetaClaimResult {
  claimed: boolean;
  duplicate: boolean;
  meta: MetaProgressionState;
  progress: Progress;
  payout: EconomyPayout | null;
  grantedBooster: BoosterId | null;
  descriptor: MetaClaimDescriptor | null;
}

/* ---------- Canonical Idempotent Claim Key Builders ---------- */

export function dailyMailClaimKey(dayKey: string, cycleNumber: number, dayNumber: number): string {
  return `daily_mail:${dayKey}:c${cycleNumber}:d${dayNumber}`;
}

export function dailyMissionClaimKey(dayKey: string, missionId: string): string {
  return `daily_mission:${dayKey}:${missionId}`;
}

export function dailyMissionBonusClaimKey(dayKey: string): string {
  return `daily_mission_bonus:${dayKey}`;
}

export function weeklyRoadTripClaimKey(weekKey: string, stopId: string): string {
  return `weekly_roadtrip:${weekKey}:${stopId}`;
}

/* ---------- Complementary Daily Mission Generator & Safety Guard ---------- */

const FORBIDDEN_MISSION_PATTERNS: readonly RegExp[] = [
  /\bwatch\b.*\bad\b|\bad\s+video\b|\brewarded\s+ad\b/i,
  /\bbuy\b|\bpurchase\b|\bspend\b|\bshop\b|\bstore\b|\bsupporter\s+pass\b/i,
  /\bsubmit\b.*\bphoto\b|\bupload\b.*\bphoto\b|\bthank\b|\bneighbor\s+photo\b|\bshare\b/i,
  /\bpersonal\s+best\b|\bfaster\s+time\b|\bbeat\s+your\b|\bnew\s+record\b/i,
  /\brepeat\b.*\bweekly\b|\bweekly\s+puzzle\s+again\b/i,
  /\buse\s+a\s+booster\b|\bown\b.*\bcosmetic\b|\bequip\b/i,
];

const ALLOWED_MISSION_KINDS = new Set<DailyMissionKind>([
  'complete_levels',
  'collect_tiles',
  'earn_stars',
  'clean_clears',
  'clear_colors',
  'dispatch_crates',
]);

/** Validates that a generated mission is strictly non-coercive, always playable, and awards 0 Pop Cans. */
export function isSafeDailyMission(mission: DailyMissionItem): boolean {
  if (!ALLOWED_MISSION_KINDS.has(mission.kind)) return false;
  if (!Number.isInteger(mission.target) || mission.target <= 0) return false;
  if (!Number.isInteger(mission.rewardCoins) || mission.rewardCoins <= 0) return false;
  for (const pattern of FORBIDDEN_MISSION_PATTERNS) {
    if (pattern.test(mission.title)) return false;
  }
  return true;
}

function hashDateSeed(seedText: string): number {
  let h = 2166136261;
  for (let i = 0; i < seedText.length; i += 1) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Generates 3 complementary daily objectives designed to progress together naturally in 2–3 levels (~5–15 min).
 * Adapts gently to early players (`unlockedLevel <= 5`) and stays 100% playable for players who beat all 100 levels.
 */
export function generateComplementaryDailyMissions(
  dayKey: string,
  unlockedLevel = 1,
  missionCount: number = DAILY_MISSION_ECONOMY.missionsPerDay,
): DailyMissionItem[] {
  const safeCount = Math.max(2, Math.min(DAILY_MISSION_ECONOMY.missionsPerDay, Math.floor(missionCount)));
  const isEarlyPlayer = unlockedLevel <= 5;
  const rewardCoins = DAILY_MISSION_ECONOMY.perMissionPayout.coins;
  const seed = hashDateSeed(`daily-missions:${dayKey}`);

  // Slot A: Postcards / Levels cleared (always achievable via campaign, replays, Weekly Puzzle, or seasonal)
  const levelTarget = isEarlyPlayer ? 2 : 3;
  const slotA: DailyMissionItem = {
    id: 'm_levels',
    kind: 'complete_levels',
    title: `Complete ${levelTarget} postcards`,
    target: levelTarget,
    progress: 0,
    rewardCoins,
    claimed: false,
  };

  // Slot B: Tiles collected naturally across those 2–3 boards
  const tileTarget = isEarlyPlayer ? 450 : 750;
  const slotB: DailyMissionItem = {
    id: 'm_tiles',
    kind: 'collect_tiles',
    title: `Collect ${tileTarget.toLocaleString()} tiles`,
    target: tileTarget,
    progress: 0,
    rewardCoins,
    claimed: false,
  };

  // Slot C: Orthogonal natural skill/harvest goal that progresses on the exact same 2–3 levels
  const slotCPool: DailyMissionItem[] = [
    {
      id: 'm_stars',
      kind: 'earn_stars',
      title: `Earn ${isEarlyPlayer ? 4 : 5} stars`,
      target: isEarlyPlayer ? 4 : 5,
      progress: 0,
      rewardCoins,
      claimed: false,
    },
    {
      id: 'm_clean',
      kind: 'clean_clears',
      title: `Earn 3 stars on ${isEarlyPlayer ? 1 : 2} ${isEarlyPlayer ? 'puzzle' : 'puzzles'}`,
      target: isEarlyPlayer ? 1 : 2,
      progress: 0,
      rewardCoins,
      claimed: false,
    },
    {
      id: 'm_colors',
      kind: 'clear_colors',
      title: `Clear ${isEarlyPlayer ? 8 : 12} color groups`,
      target: isEarlyPlayer ? 8 : 12,
      progress: 0,
      rewardCoins,
      claimed: false,
    },
    {
      id: 'm_crates',
      kind: 'dispatch_crates',
      title: `Send ${isEarlyPlayer ? 20 : 30} raccoon crews`,
      target: isEarlyPlayer ? 20 : 30,
      progress: 0,
      rewardCoins,
      claimed: false,
    },
  ];
  const slotC = slotCPool[seed % slotCPool.length];

  return [slotA, slotB, slotC].slice(0, safeCount);
}

/* ---------- Defaults, Sanitization, Settlement & Persistence ---------- */

export function defaultMetaProgression(
  now = Date.now(),
  unlockedLevel = 1,
  missionCount: number = DAILY_MISSION_ECONOMY.missionsPerDay,
): MetaProgressionState {
  const dayKey = chicagoDateKey(now);
  const weekKey = chicagoWeekKey(now);
  return {
    version: 1,
    dailyMail: {
      cycleDayIndex: 0,
      cycleNumber: 1,
      lastClaimDayKey: null,
      lastVisitedDayKey: null,
    },
    dailyMissions: {
      dayKey,
      missions: generateComplementaryDailyMissions(dayKey, unlockedLevel, missionCount),
      bonusClaimed: false,
    },
    weeklyRoadTrip: {
      weekKey,
      levelsCompleted: 0,
      claimedStopIds: [],
    },
    collectedStamps: [],
    claimedRewardKeys: [],
    serverConfirmedClaimKeys: [],
    readInboxIds: [],
  };
}

/**
 * Rolls Daily Missions at midnight `America/Chicago` and Weekly Road Trip at Monday 00:00 `America/Chicago`.
 * Daily Mail progression NEVER resets on missed days, and `collectedStamps` remain permanent forever.
 */
export function settleMetaPeriods(
  meta: MetaProgressionState,
  now = Date.now(),
  unlockedLevel = 1,
  missionCount: number = DAILY_MISSION_ECONOMY.missionsPerDay,
): MetaProgressionState {
  const safeMissionCount = Math.max(2, Math.min(DAILY_MISSION_ECONOMY.missionsPerDay, Math.floor(missionCount)));
  const dayKey = chicagoDateKey(now);
  const weekKey = chicagoWeekKey(now);
  let next = meta;

  if (next.dailyMissions.dayKey !== dayKey || next.dailyMissions.missions.length !== safeMissionCount) {
    const freshMissions = generateComplementaryDailyMissions(dayKey, unlockedLevel, safeMissionCount).map((m) => ({
      ...m,
      claimed: next.claimedRewardKeys.includes(dailyMissionClaimKey(dayKey, m.id)),
    }));
    next = {
      ...next,
      dailyMissions: {
        dayKey,
        missions: freshMissions,
        bonusClaimed: next.claimedRewardKeys.includes(dailyMissionBonusClaimKey(dayKey)),
      },
    };
  }

  if (next.weeklyRoadTrip.weekKey !== weekKey) {
    const alreadyClaimedForWeek = WEEKLY_ROADTRIP_STOPS
      .filter((stop) => next.claimedRewardKeys.includes(weeklyRoadTripClaimKey(weekKey, stop.id)))
      .map((stop) => stop.id);
    next = {
      ...next,
      weeklyRoadTrip: {
        weekKey,
        levelsCompleted: 0,
        claimedStopIds: alreadyClaimedForWeek,
      },
    };
  }

  return next;
}

export function loadMetaProgression(now = Date.now(), unlockedLevel = 1): MetaProgressionState {
  const fallback = defaultMetaProgression(now, unlockedLevel);
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(META_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<MetaProgressionState> | null;
    if (!parsed || typeof parsed !== 'object') return fallback;

    const claimedRewardKeys = Array.isArray(parsed.claimedRewardKeys)
      ? parsed.claimedRewardKeys
          .filter((k): k is string => typeof k === 'string' && k.length > 0)
          .slice(-MAX_CLAIMED_KEYS)
      : [];
    const persistedConfirmed = Array.isArray(parsed.serverConfirmedClaimKeys)
      ? parsed.serverConfirmedClaimKeys.filter((k): k is string => typeof k === 'string' && k.length > 0)
      : [];
    const serverConfirmedClaimKeys = Array.from(
      new Set([...persistedConfirmed, ...readConfirmedServerMetaClaimKeys()]),
    ).slice(-MAX_CLAIMED_KEYS);
    const readInboxIds = Array.isArray(parsed.readInboxIds)
      ? parsed.readInboxIds
          .filter((id): id is string => typeof id === 'string' && id.length > 0)
          .slice(-MAX_READ_INBOX_IDS)
      : [];
    const collectedStamps: CollectedStampRecord[] = Array.isArray(parsed.collectedStamps)
      ? parsed.collectedStamps.filter(
          (s): s is CollectedStampRecord =>
            Boolean(s && typeof s.id === 'string' && typeof s.earnedAt === 'string' && (s.source === 'daily_mail' || s.source === 'weekly_roadtrip')),
        )
      : [];

    const dmRaw = parsed.dailyMail;
    const dailyMail: DailyMailState = {
      cycleDayIndex:
        typeof dmRaw?.cycleDayIndex === 'number' && Number.isInteger(dmRaw.cycleDayIndex)
          ? ((dmRaw.cycleDayIndex % 7) + 7) % 7
          : 0,
      cycleNumber:
        typeof dmRaw?.cycleNumber === 'number' && Number.isInteger(dmRaw.cycleNumber) && dmRaw.cycleNumber >= 1
          ? dmRaw.cycleNumber
          : 1,
      lastClaimDayKey:
        typeof dmRaw?.lastClaimDayKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dmRaw.lastClaimDayKey)
          ? dmRaw.lastClaimDayKey
          : null,
      lastVisitedDayKey:
        typeof dmRaw?.lastVisitedDayKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dmRaw.lastVisitedDayKey)
          ? dmRaw.lastVisitedDayKey
          : null,
    };

    const mRaw = parsed.dailyMissions;
    const validMissions =
      mRaw &&
      typeof mRaw.dayKey === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(mRaw.dayKey) &&
      Array.isArray(mRaw.missions) &&
      mRaw.missions.length === DAILY_MISSION_ECONOMY.missionsPerDay &&
      mRaw.missions.every((m) => m && typeof m.id === 'string' && isSafeDailyMission(m))
        ? mRaw.missions.map((m) => ({
            ...m,
            progress: Math.max(0, Math.floor(Number(m.progress) || 0)),
            claimed: Boolean(m.claimed || claimedRewardKeys.includes(dailyMissionClaimKey(mRaw.dayKey, m.id))),
          }))
        : null;

    const dailyMissions: DailyMissionsState = validMissions
      ? {
          dayKey: mRaw!.dayKey,
          missions: validMissions,
          bonusClaimed: Boolean(
            mRaw!.bonusClaimed || claimedRewardKeys.includes(dailyMissionBonusClaimKey(mRaw!.dayKey)),
          ),
        }
      : fallback.dailyMissions;

    const wRaw = parsed.weeklyRoadTrip;
    const weeklyRoadTrip: WeeklyRoadTripState =
      wRaw && typeof wRaw.weekKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(wRaw.weekKey)
        ? {
            weekKey: wRaw.weekKey,
            levelsCompleted: Math.max(0, Math.floor(Number(wRaw.levelsCompleted) || 0)),
            claimedStopIds: Array.isArray(wRaw.claimedStopIds)
              ? wRaw.claimedStopIds.filter((s): s is string => typeof s === 'string')
              : [],
          }
        : fallback.weeklyRoadTrip;

    return settleMetaPeriods(
      {
        version: 1,
        dailyMail,
        dailyMissions,
        weeklyRoadTrip,
        collectedStamps,
        claimedRewardKeys,
        serverConfirmedClaimKeys,
        readInboxIds,
      },
      now,
      unlockedLevel,
    );
  } catch {
    return fallback;
  }
}

export function saveMetaProgression(meta: MetaProgressionState): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(META_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // Storage quota or unavailable.
  }
}

export function resetMetaProgression(): void {
  clearConfirmedServerMetaClaimKeys();
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(META_STORAGE_KEY);
    }
  } catch {
    // Ignore.
  }
}

/* ---------- Gameplay Event Auto-Tracking ---------- */

/**
 * Updates Daily Road Trip Missions and The Great Iowa Road Trip weekly track from a real completed puzzle.
 * Works identically for campaign clears, post-100 replays, Weekly Neighbor Puzzles, and seasonal puzzles.
 */
export function recordMetaGameplayEvent(
  meta: MetaProgressionState,
  event: MetaGameplayEvent,
  opts: { now?: number; unlockedLevel?: number; missionCount?: number } = {},
): MetaProgressionState {
  if (event.devFinished) return meta;
  const now = opts.now ?? Date.now();
  const settled = settleMetaPeriods(meta, now, opts.unlockedLevel ?? 1, opts.missionCount);

  const nextMissions = settled.dailyMissions.missions.map((mission) => {
    let delta = 0;
    switch (mission.kind) {
      case 'complete_levels':
        delta = 1;
        break;
      case 'collect_tiles':
        delta = Math.max(0, Math.floor(event.tilesCollected));
        break;
      case 'earn_stars':
        delta = event.starsEarned;
        break;
      case 'clean_clears':
        delta = event.cleanClear ? 1 : 0;
        break;
      case 'clear_colors':
        delta = Math.max(0, Math.floor(event.colorsCleared));
        break;
      case 'dispatch_crates':
        delta = Math.max(0, Math.floor(event.cratesDispatched));
        break;
    }
    if (delta <= 0) return mission;
    return {
      ...mission,
      progress: Math.min(mission.target, mission.progress + delta),
    };
  });

  return {
    ...settled,
    dailyMissions: {
      ...settled.dailyMissions,
      missions: nextMissions,
    },
    weeklyRoadTrip: {
      ...settled.weeklyRoadTrip,
      levelsCompleted: settled.weeklyRoadTrip.levelsCompleted + 1,
    },
  };
}

/* ---------- Shared Payout Applier (STRICTLY 0 Pop Cans) ---------- */

function pickUnlockedBooster(progress: Progress, random: () => number): BoosterId {
  const unlocked = BOOSTERS.filter((b) => progress.unlockedLevel >= b.unlockLevel);
  const pool = unlocked.length > 0 ? unlocked : [BOOSTERS[0]];
  const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(random() * pool.length)));
  return pool[idx].id;
}

function applyEconomyPayout(
  progress: Progress,
  payout: EconomyPayout,
  now: number,
  random: () => number,
): { progress: Progress; grantedBooster: BoosterId | null } {
  // Defensive runtime assertion: meta-progression NEVER modifies Pop Cans.
  if (payout.popCans !== 0) {
    throw new Error('Fair Play Violation: meta-progression payout attempted to grant Pop Cans.');
  }
  let next: Progress = {
    ...progress,
    coins: progress.coins + Math.max(0, Math.floor(payout.coins)),
  };
  let grantedBooster: BoosterId | null = null;
  if (payout.boosters > 0) {
    grantedBooster = pickUnlockedBooster(next, random);
    next = {
      ...next,
      boosters: {
        ...next.boosters,
        [grantedBooster]: next.boosters[grantedBooster] + Math.max(0, Math.floor(payout.boosters)),
      },
    };
  }
  if (payout.sweetCorn > 0) {
    next = addDiesel(next, Math.max(0, Math.floor(payout.sweetCorn)), now);
  }
  return { progress: next, grantedBooster };
}

function appendClaimKey(keys: string[], claimKey: string): string[] {
  if (keys.includes(claimKey)) return keys;
  return [...keys, claimKey].slice(-MAX_CLAIMED_KEYS);
}

function appendStamp(
  stamps: CollectedStampRecord[],
  stampId: string | undefined,
  source: 'daily_mail' | 'weekly_roadtrip',
  periodKey: string,
  now: number,
): CollectedStampRecord[] {
  if (!stampId) return stamps;
  const uniqueId = source === 'weekly_roadtrip' ? `${stampId}@${periodKey}` : `${stampId}@${periodKey}`;
  if (stamps.some((s) => s.id === uniqueId)) return stamps;
  return [
    ...stamps,
    {
      id: uniqueId,
      earnedAt: new Date(now).toISOString(),
      source,
      periodKey,
    },
  ];
}

/* ---------- Daily Mail Claims ---------- */

export function canClaimDailyMailToday(meta: MetaProgressionState, now = Date.now()): boolean {
  const dayKey = chicagoDateKey(now);
  if (meta.dailyMail.lastClaimDayKey === dayKey) return false;
  // Also protect against duplicate key if hydrated from server
  const dayNum = (meta.dailyMail.cycleDayIndex % 7) + 1;
  const key = dailyMailClaimKey(dayKey, meta.dailyMail.cycleNumber, dayNum);
  if (meta.claimedRewardKeys.includes(key)) return false;
  if (meta.claimedRewardKeys.some((k) => k.startsWith(`daily_mail:${dayKey}:`))) return false;
  return true;
}

export function previewTodayDailyMail(meta: MetaProgressionState): {
  dayNumber: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  cycleNumber: number;
  title: string;
  flavor: string;
  payout: EconomyPayout;
} {
  const dayNumber = (((meta.dailyMail.cycleDayIndex % 7) + 7) % 7 + 1) as 1 | 2 | 3 | 4 | 5 | 6 | 7;
  const spec = DAILY_MAIL_DAYS[dayNumber - 1];
  const payout = dailyMailPayoutFor(dayNumber, meta.dailyMail.cycleNumber);
  return {
    dayNumber,
    cycleNumber: meta.dailyMail.cycleNumber,
    title: dayNumber === 5 && payout.boosters === 0 ? 'Prairie Coin Parcel' : spec.title,
    flavor:
      dayNumber === 7
        ? `Earn the permanent ${commemorativeStampForMailCycle(meta.dailyMail.cycleNumber).title} stamp plus bonus Coins!`
        : spec.flavor,
    payout,
  };
}

/**
 * Claims today's non-punitive Daily Mail stamp (max once per America/Chicago calendar day).
 * Advances `cycleDayIndex` cleanly without punishing missed days, and stores Day 7 stamps permanently.
 */
export function claimDailyMail(
  meta: MetaProgressionState,
  progress: Progress,
  opts: { now?: number; random?: () => number } = {},
): MetaClaimResult {
  const now = opts.now ?? Date.now();
  const random = opts.random ?? Math.random;
  const settled = settleMetaPeriods(meta, now, progress.unlockedLevel);
  const dayKey = chicagoDateKey(now);
  const preview = previewTodayDailyMail(settled);
  const claimKey = dailyMailClaimKey(dayKey, preview.cycleNumber, preview.dayNumber);

  if (!canClaimDailyMailToday(settled, now)) {
    return {
      claimed: false,
      duplicate: true,
      meta: settled,
      progress,
      payout: null,
      grantedBooster: null,
      descriptor: { claimKey, category: 'daily_mail', periodKey: dayKey, payout: preview.payout },
    };
  }

  const applied = applyEconomyPayout(progress, preview.payout, now, random);
  const nextDayIndex = (settled.dailyMail.cycleDayIndex + 1) % 7;
  const nextCycleNumber = nextDayIndex === 0 ? settled.dailyMail.cycleNumber + 1 : settled.dailyMail.cycleNumber;
  const nextStamps = appendStamp(settled.collectedStamps, preview.payout.stampId, 'daily_mail', dayKey, now);

  const nextMeta: MetaProgressionState = {
    ...settled,
    dailyMail: {
      cycleDayIndex: nextDayIndex,
      cycleNumber: nextCycleNumber,
      lastClaimDayKey: dayKey,
      lastVisitedDayKey: dayKey,
    },
    collectedStamps: nextStamps,
    claimedRewardKeys: appendClaimKey(settled.claimedRewardKeys, claimKey),
  };

  return {
    claimed: true,
    duplicate: false,
    meta: nextMeta,
    progress: applied.progress,
    payout: preview.payout,
    grantedBooster: applied.grantedBooster,
    descriptor: { claimKey, category: 'daily_mail', periodKey: dayKey, payout: preview.payout },
  };
}

/* ---------- Daily Road Trip Mission Claims ---------- */

export function claimDailyMission(
  meta: MetaProgressionState,
  progress: Progress,
  missionId: string,
  opts: { now?: number; random?: () => number } = {},
): MetaClaimResult {
  const now = opts.now ?? Date.now();
  const random = opts.random ?? Math.random;
  const settled = settleMetaPeriods(meta, now, progress.unlockedLevel);
  const dayKey = settled.dailyMissions.dayKey;
  const target = settled.dailyMissions.missions.find((m) => m.id === missionId);
  if (!target || target.progress < target.target) {
    return { claimed: false, duplicate: false, meta: settled, progress, payout: null, grantedBooster: null, descriptor: null };
  }

  const claimKey = dailyMissionClaimKey(dayKey, missionId);
  const payout: EconomyPayout = {
    coins: target.rewardCoins,
    boosters: 0,
    sweetCorn: 0,
    popCans: 0,
  };
  if (target.claimed || settled.claimedRewardKeys.includes(claimKey)) {
    return {
      claimed: false,
      duplicate: true,
      meta: settled,
      progress,
      payout: null,
      grantedBooster: null,
      descriptor: { claimKey, category: 'daily_mission', periodKey: dayKey, payout },
    };
  }

  const applied = applyEconomyPayout(progress, payout, now, random);
  const nextMissions = settled.dailyMissions.missions.map((m) =>
    m.id === missionId ? { ...m, claimed: true } : m,
  );
  const nextMeta: MetaProgressionState = {
    ...settled,
    dailyMissions: {
      ...settled.dailyMissions,
      missions: nextMissions,
    },
    claimedRewardKeys: appendClaimKey(settled.claimedRewardKeys, claimKey),
  };

  return {
    claimed: true,
    duplicate: false,
    meta: nextMeta,
    progress: applied.progress,
    payout,
    grantedBooster: applied.grantedBooster,
    descriptor: { claimKey, category: 'daily_mission', periodKey: dayKey, payout },
  };
}

export function canClaimDailyMissionBonus(meta: MetaProgressionState, now = Date.now()): boolean {
  const settled = settleMetaPeriods(meta, now);
  if (settled.dailyMissions.bonusClaimed) return false;
  if (settled.claimedRewardKeys.includes(dailyMissionBonusClaimKey(settled.dailyMissions.dayKey))) return false;
  return settled.dailyMissions.missions.every((m) => m.progress >= m.target);
}

export function claimDailyMissionBonus(
  meta: MetaProgressionState,
  progress: Progress,
  opts: { now?: number; random?: () => number } = {},
): MetaClaimResult {
  const now = opts.now ?? Date.now();
  const random = opts.random ?? Math.random;
  const settled = settleMetaPeriods(meta, now, progress.unlockedLevel);
  const dayKey = settled.dailyMissions.dayKey;
  const claimKey = dailyMissionBonusClaimKey(dayKey);
  const payout = DAILY_MISSION_ECONOMY.allCompleteBonusPayout;

  const allCompleted = settled.dailyMissions.missions.every((m) => m.progress >= m.target);
  if (!allCompleted) {
    return { claimed: false, duplicate: false, meta: settled, progress, payout: null, grantedBooster: null, descriptor: null };
  }
  if (settled.dailyMissions.bonusClaimed || settled.claimedRewardKeys.includes(claimKey)) {
    return {
      claimed: false,
      duplicate: true,
      meta: settled,
      progress,
      payout: null,
      grantedBooster: null,
      descriptor: { claimKey, category: 'daily_mission_bonus', periodKey: dayKey, payout },
    };
  }

  const applied = applyEconomyPayout(progress, payout, now, random);
  const nextMeta: MetaProgressionState = {
    ...settled,
    dailyMissions: {
      ...settled.dailyMissions,
      bonusClaimed: true,
    },
    claimedRewardKeys: appendClaimKey(settled.claimedRewardKeys, claimKey),
  };

  return {
    claimed: true,
    duplicate: false,
    meta: nextMeta,
    progress: applied.progress,
    payout,
    grantedBooster: applied.grantedBooster,
    descriptor: { claimKey, category: 'daily_mission_bonus', periodKey: dayKey, payout },
  };
}

/* ---------- The Great Iowa Road Trip (7-Day Weekly Track) Claims ---------- */

export function claimWeeklyRoadTripStop(
  meta: MetaProgressionState,
  progress: Progress,
  stopId: WeeklyRoadTripStopSpec['id'],
  opts: { now?: number; random?: () => number } = {},
): MetaClaimResult {
  const now = opts.now ?? Date.now();
  const random = opts.random ?? Math.random;
  const settled = settleMetaPeriods(meta, now, progress.unlockedLevel);
  const weekKey = settled.weeklyRoadTrip.weekKey;
  const stop = WEEKLY_ROADTRIP_STOPS.find((s) => s.id === stopId);
  if (!stop || settled.weeklyRoadTrip.levelsCompleted < stop.levelsRequired) {
    return { claimed: false, duplicate: false, meta: settled, progress, payout: null, grantedBooster: null, descriptor: null };
  }

  const claimKey = weeklyRoadTripClaimKey(weekKey, stop.id);
  const stamp = stop.id === 'destination_reached' ? weeklyStampForWeekKey(weekKey) : null;
  const payout: EconomyPayout = stamp ? { ...stop.payout, stampId: stamp.id } : { ...stop.payout };

  if (settled.weeklyRoadTrip.claimedStopIds.includes(stop.id) || settled.claimedRewardKeys.includes(claimKey)) {
    return {
      claimed: false,
      duplicate: true,
      meta: settled,
      progress,
      payout: null,
      grantedBooster: null,
      descriptor: { claimKey, category: 'weekly_roadtrip', periodKey: weekKey, payout },
    };
  }

  const applied = applyEconomyPayout(progress, payout, now, random);
  const nextStamps = appendStamp(settled.collectedStamps, payout.stampId, 'weekly_roadtrip', weekKey, now);
  const nextMeta: MetaProgressionState = {
    ...settled,
    weeklyRoadTrip: {
      ...settled.weeklyRoadTrip,
      claimedStopIds: [...settled.weeklyRoadTrip.claimedStopIds, stop.id],
    },
    collectedStamps: nextStamps,
    claimedRewardKeys: appendClaimKey(settled.claimedRewardKeys, claimKey),
  };

  return {
    claimed: true,
    duplicate: false,
    meta: nextMeta,
    progress: applied.progress,
    payout,
    grantedBooster: applied.grantedBooster,
    descriptor: { claimKey, category: 'weekly_roadtrip', periodKey: weekKey, payout },
  };
}

/** Merges server-confirmed claim keys (for cross-device / reinstall duplicate prevention). */
export function mergeServerClaimKeys(
  meta: MetaProgressionState,
  serverClaims: ReadonlyArray<{ claimKey: string; category: string; periodKey: string }>,
  now = Date.now(),
): MetaProgressionState {
  if (serverClaims.length === 0) return meta;
  const today = chicagoDateKey(now);
  const weekKey = chicagoWeekKey(now);
  let nextKeys = [...meta.claimedRewardKeys];
  let nextServerConfirmed = [...(meta.serverConfirmedClaimKeys ?? [])];
  let dailyMailClaimedToday = meta.dailyMail.lastClaimDayKey === today;

  for (const row of serverClaims) {
    nextKeys = appendClaimKey(nextKeys, row.claimKey);
    nextServerConfirmed = appendClaimKey(nextServerConfirmed, row.claimKey);
    if (row.category === 'daily_mail' && row.periodKey === today) {
      dailyMailClaimedToday = true;
    }
  }

  const nextMissions = meta.dailyMissions.missions.map((m) => ({
    ...m,
    claimed: m.claimed || nextKeys.includes(dailyMissionClaimKey(meta.dailyMissions.dayKey, m.id)),
  }));
  const nextWeeklyClaimed = Array.from(
    new Set([
      ...meta.weeklyRoadTrip.claimedStopIds,
      ...WEEKLY_ROADTRIP_STOPS.filter((s) => nextKeys.includes(weeklyRoadTripClaimKey(weekKey, s.id))).map(
        (s) => s.id,
      ),
    ]),
  );

  return {
    ...meta,
    dailyMail: {
      ...meta.dailyMail,
      lastClaimDayKey: dailyMailClaimedToday ? today : meta.dailyMail.lastClaimDayKey,
    },
    dailyMissions: {
      ...meta.dailyMissions,
      missions: nextMissions,
      bonusClaimed:
        meta.dailyMissions.bonusClaimed || nextKeys.includes(dailyMissionBonusClaimKey(meta.dailyMissions.dayKey)),
    },
    weeklyRoadTrip: {
      ...meta.weeklyRoadTrip,
      claimedStopIds: nextWeeklyClaimed,
    },
    claimedRewardKeys: nextKeys,
    serverConfirmedClaimKeys: nextServerConfirmed,
  };
}

/** Returns the set of claim keys confirmed by the Supabase server (`claim_meta_reward` / `list_my_meta_reward_claims`). */
export function resolvedServerConfirmedClaimKeys(meta: MetaProgressionState): Set<string> {
  return new Set([
    ...(meta.serverConfirmedClaimKeys ?? []),
    ...readConfirmedServerMetaClaimKeys(),
  ]);
}

/** True when `claimKey` is confirmed persisted on the Supabase server rather than stored locally only. */
export function isMetaClaimServerConfirmed(meta: MetaProgressionState, claimKey: string): boolean {
  return resolvedServerConfirmedClaimKeys(meta).has(claimKey);
}

/** Counts locally recorded meta claims not yet confirmed on the Supabase server. */
export function countUnconfirmedLocalMetaClaims(meta: MetaProgressionState): number {
  const confirmed = resolvedServerConfirmedClaimKeys(meta);
  return meta.claimedRewardKeys.filter((k) => !confirmed.has(k)).length;
}

/* ---------- Unified Daily Mail Inbox & Mailbox Flag Helpers ---------- */

export interface DailyMailInboxItem {
  id: string;
  kind: 'photo_approved' | 'photo_featured' | 'weekly_spotlight' | 'seasonal_event' | 'hometown_milestone';
  title: string;
  body: string;
  badge: string;
  unread: boolean;
  coins?: number;
  sweetCorn?: number;
  photoUrl?: string;
  photoNotice?: PhotoXpNotice;
  seasonalCollectionId?: string;
  actionLabel?: string;
  actionKind?: 'open_weekly' | 'open_hometown' | 'share_photo_notice' | 'open_seasonal';
}

export function buildDailyMailInbox(input: {
  meta: MetaProgressionState;
  photoNotices: PhotoXpNotice[];
  weeklySpotlightTitle?: string | null;
  weeklySpotlightCounty?: string | null;
  activeSeasonal?: {
    id: string;
    title: string;
    endsOn: string;
    clearedCount: number;
    totalCount: number;
  } | null;
  weekKey: string;
  homeCounty?: string | null;
  hometownUnreadCount?: number;
  completedCountiesCount: number;
}): DailyMailInboxItem[] {
  const readSet = new Set(input.meta.readInboxIds);
  const items: DailyMailInboxItem[] = [];

  // 1. Approved photo & Featured Neighbor alerts (previously promised rewards — always surfaced prominently!)
  for (const notice of input.photoNotices) {
    const isFeatured = notice.kind === 'featured';
    const id = `photo:${notice.kind}:${notice.id}`;
    items.push({
      id,
      kind: isFeatured ? 'photo_featured' : 'photo_approved',
      title: isFeatured
        ? "You're This Week's Featured Neighbor!"
        : `Your ${notice.county.replace(/\s+County$/i, '')} postcard is live!`,
      body: isFeatured
        ? `"${notice.title}" was selected as this week's Weekly Neighbor Puzzle across Iowa!`
        : `"${notice.title}" has been approved and added to Neighbors' Postcards!`,
      badge: isFeatured ? 'Blue Ribbon' : 'Approved',
      unread: !readSet.has(id),
      coins: notice.coins,
      sweetCorn: notice.diesel,
      photoUrl: notice.photo,
      photoNotice: notice,
      actionLabel: 'Share News',
      actionKind: 'share_photo_notice',
    });
  }

  // 2. Live Weekly Neighbor Puzzle / Seasonal event notice
  if (input.weeklySpotlightTitle) {
    const id = `weekly-live:${input.weekKey}`;
    items.push({
      id,
      kind: 'weekly_spotlight',
      title: `New Weekly Neighbor Puzzle`,
      body: `"${input.weeklySpotlightTitle}"${input.weeklySpotlightCounty ? ` from ${input.weeklySpotlightCounty}` : ''} is live through Sunday midnight CT.`,
      badge: 'This Week',
      unread: !readSet.has(id),
      actionLabel: 'Play Weekly',
      actionKind: 'open_weekly',
    });
  }

  // 2b. Live Seasonal Postcard Collection notice
  if (input.activeSeasonal) {
    const id = `seasonal-live:${input.activeSeasonal.id}`;
    items.push({
      id,
      kind: 'seasonal_event',
      title: `Seasonal Collection: ${input.activeSeasonal.title}`,
      body: `${input.activeSeasonal.clearedCount} of ${input.activeSeasonal.totalCount} themed postcards collected — live through ${input.activeSeasonal.endsOn} CT for the dated Passport stamp.`,
      badge: 'Seasonal Event',
      unread: !readSet.has(id),
      seasonalCollectionId: input.activeSeasonal.id,
      actionLabel: 'Open Collection',
      actionKind: 'open_seasonal',
    });
  }

  // 3. Hometown milestones & nearby postcards
  if (input.homeCounty && (input.hometownUnreadCount ?? 0) > 0) {
    const id = `hometown-updates:${input.homeCounty}:${input.hometownUnreadCount}`;
    items.push({
      id,
      kind: 'hometown_milestone',
      title: `New Postcards Near ${input.homeCounty}`,
      body: `${input.hometownUnreadCount} new hometown update${input.hometownUnreadCount === 1 ? '' : 's'} arrived near your home county.`,
      badge: 'Hometown',
      unread: !readSet.has(id),
      actionLabel: 'Open Hub',
      actionKind: 'open_hometown',
    });
  } else if (input.completedCountiesCount > 0) {
    const id = `county-milestone:${input.completedCountiesCount}`;
    items.push({
      id,
      kind: 'hometown_milestone',
      title:
        input.completedCountiesCount === 1
          ? 'First Iowa County Completed!'
          : `${input.completedCountiesCount} Iowa Counties Completed!`,
      body: 'Your county postcards and collectible stamps are preserved permanently in your Iowa Road Trip album.',
      badge: 'Milestone',
      unread: !readSet.has(id),
    });
  }

  return items;
}

export function markInboxItemsRead(meta: MetaProgressionState, ids: string[]): MetaProgressionState {
  if (ids.length === 0) return meta;
  const merged = Array.from(new Set([...meta.readInboxIds, ...ids])).slice(-MAX_READ_INBOX_IDS);
  return { ...meta, readInboxIds: merged };
}

/** Counts claimable meta rewards + unread inbox letters (drives the Rural Mailbox raised red flag). */
export function countWaitingMailAlerts(
  meta: MetaProgressionState,
  inbox: DailyMailInboxItem[],
  now = Date.now(),
): {
  total: number;
  dailyMailReady: boolean;
  missionsClaimable: number;
  weeklyStopsClaimable: number;
  unreadInbox: number;
} {
  const settled = settleMetaPeriods(meta, now);
  const dailyMailReady = canClaimDailyMailToday(settled, now);
  const missionsClaimable =
    settled.dailyMissions.missions.filter((m) => !m.claimed && m.progress >= m.target).length +
    (canClaimDailyMissionBonus(settled, now) ? 1 : 0);
  const weeklyStopsClaimable = WEEKLY_ROADTRIP_STOPS.filter(
    (s) =>
      settled.weeklyRoadTrip.levelsCompleted >= s.levelsRequired &&
      !settled.weeklyRoadTrip.claimedStopIds.includes(s.id),
  ).length;
  const unreadInbox = inbox.filter((i) => i.unread).length;
  return {
    total: (dailyMailReady ? 1 : 0) + missionsClaimable + weeklyStopsClaimable + unreadInbox,
    dailyMailReady,
    missionsClaimable,
    weeklyStopsClaimable,
    unreadInbox,
  };
}

/* ---------- Overlapping Progression Bars for Victory Screen (Max 2) ---------- */

export interface VictoryProgressBar {
  id: string;
  track: 'daily_mission' | 'weekly_roadtrip' | 'county_collection' | 'seasonal_collection';
  label: string;
  detail: string;
  current: number;
  target: number;
  fraction: number;
  justCompleted: boolean;
  rewardHint: string;
}

/**
 * Selects AT MOST 2 highest-priority overlapping progress bars for the Project 1 Victory screen slot.
 * Prioritizes newly completed milestones first, then closest-to-complete milestones across:
 * Active Seasonal Collection (when playing a seasonal level), Daily Road Trip Missions,
 * Great Iowa Road Trip (weekly), and County Collection.
 */
export function selectVictoryProgressBars(input: {
  beforeMeta: MetaProgressionState;
  afterMeta: MetaProgressionState;
  chapter?: Chapter | null;
  countyClearedBefore?: number;
  countyClearedAfter?: number;
  isCustom?: boolean;
  /** Safe experiment toggle (`weekly_progress_surface !== 'mailbox_only'`). Defaults to true. */
  includeWeeklyRoadTrip?: boolean;
  seasonalProgressBar?: {
    collectionId: string;
    collectionTitle: string;
    beforeCleared: number;
    afterCleared: number;
    total: number;
    rewardHint?: string;
  } | null;
}): VictoryProgressBar[] {
  const candidates: (VictoryProgressBar & { tieOrder: number })[] = [];

  // 0. Active Seasonal Collection candidate (highest priority tie-break when playing a seasonal level!)
  if (input.seasonalProgressBar && input.seasonalProgressBar.total > 0) {
    const s = input.seasonalProgressBar;
    const afterClamped = Math.min(s.total, s.afterCleared);
    const beforeClamped = Math.min(s.total, s.beforeCleared);
    const justCompleted = beforeClamped < s.total && afterClamped >= s.total;
    candidates.push({
      id: `seasonal:${s.collectionId}`,
      track: 'seasonal_collection',
      label: s.collectionTitle,
      detail: `${afterClamped} / ${s.total} postcards`,
      current: afterClamped,
      target: s.total,
      fraction: Math.min(1, afterClamped / Math.max(1, s.total)),
      justCompleted,
      rewardHint: s.rewardHint ?? 'Passport Stamp',
      tieOrder: 0,
    });
  }

  // 1. Daily Road Trip Mission candidate (newly completed or closest active mission)
  const beforeMissionMap = new Map(input.beforeMeta.dailyMissions.missions.map((m) => [m.id, m]));
  const missionCandidates = input.afterMeta.dailyMissions.missions
    .filter((m) => !m.claimed)
    .map((m) => {
      const prev = beforeMissionMap.get(m.id);
      const justCompleted = m.progress >= m.target && (!prev || prev.progress < prev.target);
      const fraction = Math.min(1, m.progress / Math.max(1, m.target));
      return {
        id: `mission:${m.id}`,
        track: 'daily_mission' as const,
        label: m.title,
        detail: `${Math.min(m.progress, m.target).toLocaleString()} / ${m.target.toLocaleString()}`,
        current: Math.min(m.progress, m.target),
        target: m.target,
        fraction,
        justCompleted,
        rewardHint: `+${m.rewardCoins} Coins`,
        tieOrder: 1,
      };
    });
  if (missionCandidates.length > 0) {
    missionCandidates.sort((a, b) => {
      if (a.justCompleted !== b.justCompleted) return a.justCompleted ? -1 : 1;
      return b.fraction - a.fraction;
    });
    candidates.push(missionCandidates[0]);
  }

  // 2. Great Iowa Road Trip (Weekly Track) candidate
  const beforeWeekly = input.beforeMeta.weeklyRoadTrip.levelsCompleted;
  const afterWeekly = input.afterMeta.weeklyRoadTrip.levelsCompleted;
  const justCompletedStop = WEEKLY_ROADTRIP_STOPS.find(
    (s) =>
      beforeWeekly < s.levelsRequired &&
      afterWeekly >= s.levelsRequired &&
      !input.afterMeta.weeklyRoadTrip.claimedStopIds.includes(s.id),
  );
  const nextStop =
    justCompletedStop ??
    WEEKLY_ROADTRIP_STOPS.find((s) => afterWeekly < s.levelsRequired) ??
    WEEKLY_ROADTRIP_STOPS.find((s) => !input.afterMeta.weeklyRoadTrip.claimedStopIds.includes(s.id));

  if (nextStop && input.includeWeeklyRoadTrip !== false) {
    const rewardHint = nextStop.payout.stampId
      ? `+${nextStop.payout.coins} Coins & Stamp`
      : nextStop.payout.boosters > 0
        ? '+1 Booster'
        : nextStop.payout.sweetCorn > 0
          ? '+1 Sweet Corn'
          : `+${nextStop.payout.coins} Coins`;
    const clamped = Math.min(afterWeekly, nextStop.levelsRequired);
    candidates.push({
      id: `weekly:${nextStop.id}`,
      track: 'weekly_roadtrip',
      label: `Road Trip · ${nextStop.title}`,
      detail: `${clamped} / ${nextStop.levelsRequired} levels`,
      current: clamped,
      target: nextStop.levelsRequired,
      fraction: Math.min(1, clamped / Math.max(1, nextStop.levelsRequired)),
      justCompleted: Boolean(justCompletedStop),
      rewardHint,
      tieOrder: 2,
    });
  }

  // 3. County Collection candidate (for campaign levels when not yet finished)
  if (!input.isCustom && input.chapter && input.countyClearedAfter !== undefined) {
    const total = input.chapter.levelIds.length;
    const afterCount = Math.min(total, input.countyClearedAfter);
    const beforeCount = Math.min(total, input.countyClearedBefore ?? afterCount);
    const justCompleted = beforeCount < total && afterCount >= total;
    if (justCompleted || afterCount < total) {
      candidates.push({
        id: `county:${input.chapter.index}`,
        track: 'county_collection',
        label: `${input.chapter.county} Collection`,
        detail: `${afterCount} / ${total} postcards`,
        current: afterCount,
        target: total,
        fraction: Math.min(1, afterCount / Math.max(1, total)),
        justCompleted,
        rewardHint: '+50 Coins & Sweet Corn',
        tieOrder: 3,
      });
    }
  }

  candidates.sort((a, b) => {
    if (a.justCompleted !== b.justCompleted) return a.justCompleted ? -1 : 1;
    if (Math.abs(b.fraction - a.fraction) > 0.001) return b.fraction - a.fraction;
    return a.tieOrder - b.tieOrder;
  });

  return candidates.slice(0, 2).map(({ tieOrder: _t, ...bar }) => bar);
}
