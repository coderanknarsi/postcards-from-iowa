/*
 * Centralized Meta-Progression & Economy Configuration (Gameplay Project 9).
 *
 * Single source of truth reconciling existing Coins, Boosters, and Sweet Corn flows
 * with Daily Mail (non-punitive 7-day stamp collection), Complementary Daily Road Trip Missions,
 * and The Great Iowa Road Trip (7-day weekly track).
 *
 * Project 9 Non-Negotiable Rules:
 * - ZERO direct competitive Pop Cans (`popCans: 0` enforced statically and at runtime).
 * - Coins and permanent collectible stamps carry the bulk of meta rewards; free Boosters and
 *   Sweet Corn stay tightly capped so Dedicated (15 levels/day) players never experience runaway
 *   Sweet Corn or Booster inflation.
 * - Previously promised rewards (approved photo +100 Coins + 1 Sweet Corn, featured photo +250 Coins,
 *   daily photo submit +25 Coins, county bonus, neighbor invite) are preserved untouched and never capped here.
 * - Reconciles legacy `DAILY_REWARD_TIERS` (retired from active UI; superseded by Daily Mail so
 *   players are never double-paid by two daily login ladders).
 */

export type EconomyRewardCategory =
  | 'daily_mail'
  | 'daily_mission'
  | 'daily_mission_bonus'
  | 'weekly_roadtrip';

export interface CollectibleStampDef {
  id: string;
  title: string;
  subtitle: string;
  accentColor: string;
  source: 'daily_mail' | 'weekly_roadtrip';
}

export interface EconomyPayout {
  coins: number;
  boosters: number;
  sweetCorn: number;
  /** Strictly 0 for every meta-progression reward (Prize Boards remain 100% puzzle skill). */
  popCans: 0;
  stampId?: string;
}

export interface DailyMailDaySpec {
  /** 1..7 non-punitive progression day. */
  day: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  title: string;
  flavor: string;
  payout: EconomyPayout;
}

export interface WeeklyRoadTripStopSpec {
  id: 'first_stop' | 'country_store' | 'picnic_break' | 'scenic_overlook' | 'destination_reached';
  title: string;
  subtitle: string;
  levelsRequired: number;
  payout: EconomyPayout;
}

/**
 * Hard weekly & per-track caps enforced across meta-progression sources (excluding protected
 * one-time/previously promised community photo & invite rewards).
 */
export const META_ECONOMY_CAPS = {
  /** Legacy ad-gated Daily Rewards ladder retired from Home UI once Daily Mail is active. */
  legacyDailyLadderActiveInUi: false,
  /** Maximum free Boosters granted by a full 7-day Daily Mail stamp cycle. */
  maxDailyMailBoostersPerCycle: 1,
  /** Maximum free Sweet Corn ears granted by a full 7-day Daily Mail stamp cycle. */
  maxDailyMailSweetCornPerCycle: 1,
  /** Daily Road Trip Missions grant Coins only (0 free Boosters, 0 Sweet Corn, 0 Pop Cans). */
  maxDailyMissionBoostersPerDay: 0,
  maxDailyMissionSweetCornPerDay: 0,
  /** Maximum free Boosters granted by The Great Iowa Road Trip weekly track. */
  maxWeeklyTrackBoostersPerWeek: 1,
  /** Maximum free Sweet Corn ears granted by The Great Iowa Road Trip weekly track. */
  maxWeeklyTrackSweetCornPerWeek: 1,
  /** Combined ceiling of free meta Boosters per 7-day window (alternating Daily Mail Day 5 + Weekly Country Store). */
  maxCombinedMetaBoostersPerWeek: 2,
  /** Average free meta Boosters per 7-day window across repeat cycles (0.5 Daily Mail + 1 Weekly Country Store). */
  avgCombinedMetaBoostersPerWeek: 1.5,
  /** Combined ceiling of free meta Sweet Corn ears per 7-day window (bounded further by MAX_DIESEL = 5). */
  maxCombinedMetaSweetCornPerWeek: 2,
  /** Sweet Corn tank hard ceiling (matches `MAX_DIESEL` in `src/progress.ts`). */
  sweetCornTankCap: 5,
  /** Strictly zero competitive Pop Cans across all meta tracks. */
  maxMetaPopCans: 0 as const,
} as const;

/**
 * Protected previously promised rewards (documented here for economy simulation visibility;
 * NEVER capped or reduced by meta-progression rules).
 */
export const PROTECTED_PROMISED_REWARDS = {
  campaignFirstClearAvgCoins: 28,
  campaignCleanBoosterDropChance: 0.25,
  countyCompleteCoins: 50,
  countyCompleteSweetCorn: 1,
  weeklyPuzzleCoins: 35,
  photoSubmitDailyCoins: 25,
  photoApprovedCoins: 100,
  photoApprovedSweetCorn: 1,
  photoFeaturedBonusCoins: 250,
  neighborInviteCoins: 75,
} as const;

/** Standard Coin sinks (matches `src/boosters.tsx`, `src/game.ts`, `src/progress.ts`). */
export const ECONOMY_SINKS = {
  boosterCosts: {
    extraSlot: 40,
    shuffle: 40,
    pickUp: 50,
    combine: 60,
  },
  avgBoosterCoinCost: 47.5,
  reviveSlotsCoinCost: 90,
  sweetCornTankRefillCost: 100,
  speedBoostCoinCost: 100,
  showdownTicketCoinCost: 40,
} as const;

/** Permanent commemorative stamps awarded on Daily Mail Day 7 (cosmetic keepsakes, 0 Pop Cans). */
export const DAILY_MAIL_COMMEMORATIVE_STAMPS: readonly CollectibleStampDef[] = [
  {
    id: 'mail-stamp-golden-corn',
    title: 'Golden Sweet Corn',
    subtitle: '7-Day Rural Route Commemorative',
    accentColor: '#d97706',
    source: 'daily_mail',
  },
  {
    id: 'mail-stamp-covered-bridge',
    title: 'Covered Bridge',
    subtitle: 'Madison County Keepsake',
    accentColor: '#b91c1c',
    source: 'daily_mail',
  },
  {
    id: 'mail-stamp-goldfinch',
    title: 'Eastern Goldfinch',
    subtitle: 'Iowa State Bird Edition',
    accentColor: '#ca8a04',
    source: 'daily_mail',
  },
  {
    id: 'mail-stamp-red-barn',
    title: 'Prairie Red Barn',
    subtitle: 'Heartland Harvest Keepsake',
    accentColor: '#991b1b',
    source: 'daily_mail',
  },
  {
    id: 'mail-stamp-prairie-rose',
    title: 'Wild Prairie Rose',
    subtitle: 'Iowa State Flower Edition',
    accentColor: '#be185d',
    source: 'daily_mail',
  },
  {
    id: 'mail-stamp-river-bluff',
    title: 'Driftless River Bluff',
    subtitle: 'Upper Mississippi Keepsake',
    accentColor: '#1d4ed8',
    source: 'daily_mail',
  },
];

/** Permanent collectible stamps awarded upon reaching Stop 5 (`Destination Reached`, 30 levels) of the Weekly Track. */
export const WEEKLY_ROADTRIP_STAMPS: readonly CollectibleStampDef[] = [
  {
    id: 'trip-stamp-highway-20',
    title: 'Scenic Highway 20',
    subtitle: 'Great Iowa Road Trip Finisher',
    accentColor: '#15803d',
    source: 'weekly_roadtrip',
  },
  {
    id: 'trip-stamp-great-river-road',
    title: 'Great River Road',
    subtitle: 'Great Iowa Road Trip Finisher',
    accentColor: '#1d4ed8',
    source: 'weekly_roadtrip',
  },
  {
    id: 'trip-stamp-loess-hills',
    title: 'Loess Hills Byway',
    subtitle: 'Great Iowa Road Trip Finisher',
    accentColor: '#b45309',
    source: 'weekly_roadtrip',
  },
  {
    id: 'trip-stamp-okoboji-summer',
    title: 'Iowa Great Lakes',
    subtitle: 'Great Iowa Road Trip Finisher',
    accentColor: '#0369a1',
    source: 'weekly_roadtrip',
  },
  {
    id: 'trip-stamp-county-fair',
    title: 'Blue Ribbon Fair',
    subtitle: 'Great Iowa Road Trip Finisher',
    accentColor: '#b91c1c',
    source: 'weekly_roadtrip',
  },
  {
    id: 'trip-stamp-autumn-byway',
    title: 'Autumn Gravel Loop',
    subtitle: 'Great Iowa Road Trip Finisher',
    accentColor: '#9a3412',
    source: 'weekly_roadtrip',
  },
];

export const ALL_COLLECTIBLE_STAMPS: readonly CollectibleStampDef[] = [
  ...DAILY_MAIL_COMMEMORATIVE_STAMPS,
  ...WEEKLY_ROADTRIP_STAMPS,
];

export function stampById(stampId: string | undefined): CollectibleStampDef | null {
  if (!stampId) return null;
  // Weekly stamps can carry a week suffix (`trip-stamp-highway-20@2026-12-21`); match base id cleanly.
  const baseId = stampId.split('@')[0];
  return ALL_COLLECTIBLE_STAMPS.find((s) => s.id === baseId) ?? null;
}

/**
 * Non-punitive 7-Day Daily Mail Stamp Collection (Cycle 1 / odd cycles).
 * Missing a day pauses cleanly on the next unclaimed stamp without resetting progress.
 * On even cycles (`cycleNumber % 2 === 0`), Day 5 substitutes +30 Coins for the Booster via
 * `dailyMailPayoutFor(day, cycleNumber)` to prevent long-term free booster stockpiling.
 * Total per 7-day cycle: 145–175 Coins, 0–1 Booster (avg 0.5), 1 Sweet Corn, 1 Commemorative Stamp, 0 Pop Cans.
 */
export const DAILY_MAIL_DAYS: readonly DailyMailDaySpec[] = [
  {
    day: 1,
    title: 'First Postmark',
    flavor: 'A fresh welcome note in your rural mailbox.',
    payout: { coins: 15, boosters: 0, sweetCorn: 0, popCans: 0 },
  },
  {
    day: 2,
    title: 'Gravel Road Postcard',
    flavor: 'Pocket change for the next county stop.',
    payout: { coins: 20, boosters: 0, sweetCorn: 0, popCans: 0 },
  },
  {
    day: 3,
    title: 'Sweet Corn Delivery',
    flavor: 'Fresh ear of Iowa Sweet Corn right to your porch.',
    payout: { coins: 10, boosters: 0, sweetCorn: 1, popCans: 0 },
  },
  {
    day: 4,
    title: 'Front Porch Letter',
    flavor: 'Halfway to your commemorative stamp!',
    payout: { coins: 25, boosters: 0, sweetCorn: 0, popCans: 0 },
  },
  {
    day: 5,
    title: 'Barn Tool Parcel',
    flavor: 'A handy unlocked farm tool (or Coin parcel on alternating cycles).',
    payout: { coins: 0, boosters: 1, sweetCorn: 0, popCans: 0 },
  },
  {
    day: 6,
    title: 'Prairie Express',
    flavor: 'Almost stamped out for the week!',
    payout: { coins: 30, boosters: 0, sweetCorn: 0, popCans: 0 },
  },
  {
    day: 7,
    title: 'Commemorative Stamp',
    flavor: 'A permanent keepsake Iowa stamp plus bonus Coins!',
    payout: { coins: 45, boosters: 0, sweetCorn: 0, popCans: 0, stampId: DAILY_MAIL_COMMEMORATIVE_STAMPS[0].id },
  },
];

/** Returns the exact Daily Mail payout for `(day 1..7, cycleNumber 1..)`, alternating Day 5 booster/coins to curb inflation. */
export function dailyMailPayoutFor(day: 1 | 2 | 3 | 4 | 5 | 6 | 7, cycleNumber: number): EconomyPayout {
  const spec = DAILY_MAIL_DAYS[day - 1] ?? DAILY_MAIL_DAYS[0];
  if (day === 5 && cycleNumber % 2 === 0) {
    return { coins: 30, boosters: 0, sweetCorn: 0, popCans: 0 };
  }
  if (day === 7) {
    return {
      ...spec.payout,
      stampId: commemorativeStampForMailCycle(cycleNumber).id,
    };
  }
  return { ...spec.payout };
}

/**
 * Complementary Daily Road Trip Mission payouts (resets midnight America/Chicago).
 * Coins only (0 free Boosters, 0 Sweet Corn, 0 Pop Cans) so Dedicated players earn flexible
 * Coins without inflating free booster or Sweet Corn stockpiles.
 * Daily total for all 3 missions + bonus: 55 Coins.
 */
export const DAILY_MISSION_ECONOMY = {
  missionsPerDay: 3,
  perMissionPayout: { coins: 10, boosters: 0, sweetCorn: 0, popCans: 0 } as EconomyPayout,
  allCompleteBonusPayout: { coins: 25, boosters: 0, sweetCorn: 0, popCans: 0 } as EconomyPayout,
} as const;

/**
 * The Great Iowa Road Trip — 7-Day Weekly Track (resets Monday 00:00 America/Chicago).
 * Total if all 30 levels completed in a week: 135 Coins, 1 Booster, 1 Sweet Corn, 1 Permanent Stamp, 0 Pop Cans.
 */
export const WEEKLY_ROADTRIP_STOPS: readonly WeeklyRoadTripStopSpec[] = [
  {
    id: 'first_stop',
    title: 'First Stop',
    subtitle: 'Clear 3 puzzles this week',
    levelsRequired: 3,
    payout: { coins: 30, boosters: 0, sweetCorn: 0, popCans: 0 },
  },
  {
    id: 'country_store',
    title: 'Country Store',
    subtitle: 'Clear 7 puzzles this week',
    levelsRequired: 7,
    payout: { coins: 0, boosters: 1, sweetCorn: 0, popCans: 0 },
  },
  {
    id: 'picnic_break',
    title: 'Picnic Break',
    subtitle: 'Clear 12 puzzles this week',
    levelsRequired: 12,
    payout: { coins: 0, boosters: 0, sweetCorn: 1, popCans: 0 },
  },
  {
    id: 'scenic_overlook',
    title: 'Scenic Overlook',
    subtitle: 'Clear 20 puzzles this week',
    levelsRequired: 20,
    payout: { coins: 65, boosters: 0, sweetCorn: 0, popCans: 0 },
  },
  {
    id: 'destination_reached',
    title: 'Destination Reached',
    subtitle: 'Clear 30 puzzles for a permanent weekly stamp',
    levelsRequired: 30,
    payout: {
      coins: 40,
      boosters: 0,
      sweetCorn: 0,
      popCans: 0,
      stampId: WEEKLY_ROADTRIP_STAMPS[0].id,
    },
  },
];

/** Picks the rotating commemorative stamp for a given 1-based Daily Mail cycle number. */
export function commemorativeStampForMailCycle(cycleNumber: number): CollectibleStampDef {
  const idx = Math.max(0, Math.floor(cycleNumber - 1)) % DAILY_MAIL_COMMEMORATIVE_STAMPS.length;
  return DAILY_MAIL_COMMEMORATIVE_STAMPS[idx];
}

/** Picks the deterministic weekly keepsake stamp for a Monday YYYY-MM-DD week key. */
export function weeklyStampForWeekKey(weekKey: string): CollectibleStampDef {
  let hash = 0;
  for (let i = 0; i < weekKey.length; i += 1) {
    hash = (hash * 31 + weekKey.charCodeAt(i)) >>> 0;
  }
  return WEEKLY_ROADTRIP_STAMPS[hash % WEEKLY_ROADTRIP_STAMPS.length];
}

/** Returns exact per-category max bounds (mirrored in SQL `claim_meta_reward`). */
export function maxBoundsForCategory(category: EconomyRewardCategory): {
  maxCoins: number;
  maxBoosters: number;
  maxSweetCorn: number;
  maxPopCans: 0;
} {
  switch (category) {
    case 'daily_mail':
      return { maxCoins: 60, maxBoosters: 1, maxSweetCorn: 1, maxPopCans: 0 };
    case 'daily_mission':
      return { maxCoins: 20, maxBoosters: 0, maxSweetCorn: 0, maxPopCans: 0 };
    case 'daily_mission_bonus':
      return { maxCoins: 40, maxBoosters: 0, maxSweetCorn: 0, maxPopCans: 0 };
    case 'weekly_roadtrip':
      return { maxCoins: 100, maxBoosters: 1, maxSweetCorn: 1, maxPopCans: 0 };
  }
}
