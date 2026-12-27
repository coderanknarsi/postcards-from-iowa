/*
 * Raccoon Multi-Slot Cosmetic Wardrobe & Honest Passport Persistence (Gameplay Project 10).
 *
 * Non-negotiable safety rules:
 * - 100% COSMETIC ONLY: equipping any item grants ZERO Pop Cans, speed boosts, boosters, or leaderboard perks.
 * - Additive localStorage key (`postcards-from-the-midwest:passport:v1`); never touches legacy save keys.
 * - Honest county completion timestamps: records genuine ISO timestamps when a county completes going forward;
 *   never fabricates timestamps for legacy already-completed counties.
 */
import { STORAGE_PREFIX } from './brand';
import { findIowaCounty } from './countyRegions';
import { getCountyStamp } from './countyStamps';

export const PASSPORT_STORAGE_KEY = `${STORAGE_PREFIX}:passport:v1`;

/** Locked invariant exported for tests: cosmetics never alter competitive scoring or gameplay math. */
export const WARDROBE_COSMETIC_ONLY = true as const;
export const WARDROBE_POP_CAN_BONUS = 0 as const;
export const WARDROBE_SPEED_MULTIPLIER = 1 as const;

export type WardrobeSlot =
  | 'headwear'
  | 'neckwear'
  | 'backpack'
  | 'basket'
  | 'seasonal'
  | 'postcard_frame';

export const WARDROBE_SLOT_LABELS: Readonly<Record<WardrobeSlot, string>> = {
  headwear: 'Headwear',
  neckwear: 'Neckwear',
  backpack: 'Backpack',
  basket: 'Basket',
  seasonal: 'Seasonal',
  postcard_frame: 'Postcard Frame',
};

export type WardrobeUnlockRule =
  | { kind: 'default' }
  | { kind: 'counties_completed'; count: number }
  | { kind: 'gold_stamps'; count: number }
  | { kind: 'seasonal_event'; eventTag: string };

export interface WardrobeItemSpec {
  readonly id: string;
  readonly slot: WardrobeSlot;
  readonly name: string;
  readonly description: string;
  readonly unlockRule: WardrobeUnlockRule;
  /** Clear visible unlock label shown on locked previews (e.g. "Complete 50 Counties"). */
  readonly unlockLabel: string;
  /** Visual swatch color used on wardrobe cards. */
  readonly swatch: string;
  /** True if part of the 99-county Iowa Champion Outfit. */
  readonly championSet?: boolean;
}

export const RACCOON_WARDROBE_CATALOG: readonly WardrobeItemSpec[] = [
  // ---------- Headwear ----------
  {
    id: 'head_none',
    slot: 'headwear',
    name: 'Bare Ears',
    description: 'Classic Midwest trail look.',
    unlockRule: { kind: 'default' },
    unlockLabel: 'Unlocked by default',
    swatch: '#9c968e',
  },
  {
    id: 'head_straw_hat',
    slot: 'headwear',
    name: "Farmer's Straw Hat",
    description: 'Woven golden straw hat with a crimson ribbon.',
    unlockRule: { kind: 'counties_completed', count: 5 },
    unlockLabel: 'Complete 5 Counties',
    swatch: '#e8b94f',
  },
  {
    id: 'head_iowa_cap',
    slot: 'headwear',
    name: 'Iowa Baseball Cap',
    description: 'Field-of-Dreams stitched navy & cream ballcap.',
    unlockRule: { kind: 'counties_completed', count: 10 },
    unlockLabel: 'Complete 10 Counties',
    swatch: '#235596',
  },
  {
    id: 'head_winter_hat',
    slot: 'headwear',
    name: 'Cozy Winter Beanie',
    description: 'Pom-pom knit hat for snowy Iowa lakeshores.',
    unlockRule: { kind: 'seasonal_event', eventTag: 'frozen_iowa' },
    unlockLabel: 'Unlock in Seasonal Events',
    swatch: '#38bdf8',
  },
  {
    id: 'head_champion_hat',
    slot: 'headwear',
    name: 'Iowa Champion Hat',
    description: 'Gold-trimmed explorer hat honoring all 99 Iowa counties.',
    unlockRule: { kind: 'counties_completed', count: 99 },
    unlockLabel: 'Complete 99 Counties',
    swatch: '#eab308',
    championSet: true,
  },

  // ---------- Neckwear ----------
  {
    id: 'neck_classic_bandana',
    slot: 'neckwear',
    name: 'Classic Red Bandana',
    description: 'Trusted red-and-white country road-trip bandana.',
    unlockRule: { kind: 'default' },
    unlockLabel: 'Unlocked by default',
    swatch: '#dc2626',
  },
  {
    id: 'neck_prairie_scarf',
    slot: 'neckwear',
    name: 'Prairie Knit Scarf',
    description: 'Warm harvest-gold striped scarf for crisp mornings.',
    unlockRule: { kind: 'counties_completed', count: 3 },
    unlockLabel: 'Complete 3 Counties',
    swatch: '#d97706',
  },
  {
    id: 'neck_blue_ribbon_bandana',
    slot: 'neckwear',
    name: 'Blue Ribbon Bandana',
    description: 'County-fair royal blue bandana with gold trim.',
    unlockRule: { kind: 'gold_stamps', count: 3 },
    unlockLabel: 'Earn 3 Gold County Stamps',
    swatch: '#2563eb',
  },
  {
    id: 'neck_autumn_scarf',
    slot: 'neckwear',
    name: 'Autumn Plaid Scarf',
    description: 'Cozy cider-mill scarf unlocked during seasonal events.',
    unlockRule: { kind: 'seasonal_event', eventTag: 'autumn_harvest' },
    unlockLabel: 'Unlock in Seasonal Events',
    swatch: '#b45309',
  },
  {
    id: 'neck_champion_bandana',
    slot: 'neckwear',
    name: 'Champion Gold Bandana',
    description: 'Woven gold-star bandana from the Iowa Champion Outfit.',
    unlockRule: { kind: 'counties_completed', count: 99 },
    unlockLabel: 'Complete 99 Counties',
    swatch: '#f59e0b',
    championSet: true,
  },

  // ---------- Backpack ----------
  {
    id: 'pack_none',
    slot: 'backpack',
    name: 'Travel Light',
    description: 'No pack — ready for a quick stroll.',
    unlockRule: { kind: 'default' },
    unlockLabel: 'Unlocked by default',
    swatch: '#a8a29e',
  },
  {
    id: 'pack_picnic',
    slot: 'backpack',
    name: 'Picnic Backpack',
    description: 'Gingham-lined canvas daypack for county stops.',
    unlockRule: { kind: 'counties_completed', count: 1 },
    unlockLabel: 'Complete 1 County',
    swatch: '#c8432b',
  },
  {
    id: 'pack_explorer',
    slot: 'backpack',
    name: 'Explorer Backpack',
    description: 'Leather-strapped trail pack with rolled Iowa map.',
    unlockRule: { kind: 'counties_completed', count: 25 },
    unlockLabel: 'Complete 25 Counties',
    swatch: '#4d7c0f',
  },
  {
    id: 'pack_champion',
    slot: 'backpack',
    name: 'Champion Road Pack',
    description: 'Gilded 99-county collector pack from the Iowa Champion Outfit.',
    unlockRule: { kind: 'counties_completed', count: 99 },
    unlockLabel: 'Complete 99 Counties',
    swatch: '#ca8a04',
    championSet: true,
  },

  // ---------- Basket ----------
  {
    id: 'basket_classic',
    slot: 'basket',
    name: 'Classic Picnic Basket',
    description: 'Handwoven wicker with red-and-white gingham cloth.',
    unlockRule: { kind: 'default' },
    unlockLabel: 'Unlocked by default',
    swatch: '#d49348',
  },
  {
    id: 'basket_harvest',
    slot: 'basket',
    name: 'Harvest Picnic Basket',
    description: 'Rich cedar wicker draped in autumn harvest plaid.',
    unlockRule: { kind: 'counties_completed', count: 8 },
    unlockLabel: 'Complete 8 Counties',
    swatch: '#b45309',
  },
  {
    id: 'basket_golden',
    slot: 'basket',
    name: 'Golden Picnic Basket',
    description: 'Luminous gold-woven keepsake basket for half-state explorers.',
    unlockRule: { kind: 'counties_completed', count: 50 },
    unlockLabel: 'Complete 50 Counties',
    swatch: '#facc15',
  },

  // ---------- Seasonal ----------
  {
    id: 'seasonal_none',
    slot: 'seasonal',
    name: 'No Seasonal Pin',
    description: 'Everyday Midwest vest.',
    unlockRule: { kind: 'default' },
    unlockLabel: 'Unlocked by default',
    swatch: '#94a3b8',
  },
  {
    id: 'seasonal_autumn_leaf',
    slot: 'seasonal',
    name: 'Autumn Maple Pin',
    description: 'Crimson maple leaf lapel pin for Fall events.',
    unlockRule: { kind: 'seasonal_event', eventTag: 'autumn_harvest' },
    unlockLabel: 'Unlock in Seasonal Events',
    swatch: '#ea580c',
  },
  {
    id: 'seasonal_winter_snowflake',
    slot: 'seasonal',
    name: 'Frozen Iowa Snowflake',
    description: 'Glittering winter crystal pin for Frozen Iowa.',
    unlockRule: { kind: 'seasonal_event', eventTag: 'frozen_iowa' },
    unlockLabel: 'Unlock in Seasonal Events',
    swatch: '#38bdf8',
  },
  {
    id: 'seasonal_holiday_holly',
    slot: 'seasonal',
    name: 'Holiday Evergreen Pin',
    description: 'Festive prairie evergreen & berry brooch.',
    unlockRule: { kind: 'seasonal_event', eventTag: 'winter_holidays' },
    unlockLabel: 'Unlock in Seasonal Events',
    swatch: '#16a34a',
  },

  // ---------- Postcard Frame ----------
  {
    id: 'frame_classic',
    slot: 'postcard_frame',
    name: 'Classic Airmail Frame',
    description: 'Timeless cream postcard stock with red & blue airmail stripes.',
    unlockRule: { kind: 'default' },
    unlockLabel: 'Unlocked by default',
    swatch: '#c8432b',
  },
  {
    id: 'frame_vintage',
    slot: 'postcard_frame',
    name: 'Vintage Linen Frame',
    description: 'Warm sepia museum border with scalloped corners.',
    unlockRule: { kind: 'counties_completed', count: 2 },
    unlockLabel: 'Complete 2 Counties',
    swatch: '#9a6b38',
  },
  {
    id: 'frame_gold',
    slot: 'postcard_frame',
    name: 'Gold Passport Frame',
    description: 'Gilded collector border earned through Gold County mastery.',
    unlockRule: { kind: 'gold_stamps', count: 10 },
    unlockLabel: 'Earn 10 Gold County Stamps',
    swatch: '#d99b1e',
  },
  {
    id: 'frame_seasonal',
    slot: 'postcard_frame',
    name: 'Seasonal Frost Frame',
    description: 'Crisp wintry postcard frame for seasonal collections.',
    unlockRule: { kind: 'seasonal_event', eventTag: 'frozen_iowa' },
    unlockLabel: 'Unlock in Seasonal Events',
    swatch: '#0284c7',
  },
];

export interface RaccoonWardrobeLoadout {
  headwear: string;
  neckwear: string;
  backpack: string;
  basket: string;
  seasonal: string;
  postcard_frame: string;
}

export const DEFAULT_WARDROBE_LOADOUT: Readonly<RaccoonWardrobeLoadout> = {
  headwear: 'head_none',
  neckwear: 'neck_classic_bandana',
  backpack: 'pack_none',
  basket: 'basket_classic',
  seasonal: 'seasonal_none',
  postcard_frame: 'frame_classic',
};

export const IOWA_CHAMPION_OUTFIT: Readonly<Partial<RaccoonWardrobeLoadout>> = {
  headwear: 'head_champion_hat',
  neckwear: 'neck_champion_bandana',
  backpack: 'pack_champion',
  basket: 'basket_golden',
  postcard_frame: 'frame_gold',
};

export interface PassportPersistenceState {
  version: 1;
  /** Authentic ISO timestamps for counties completed from Project 10 onward (keyed by canonical `IA:<slug>`). */
  countyCompletedAt: Record<string, string>;
  /** Equipped 100%-cosmetic raccoon accessories and postcard frame style. */
  equipped: RaccoonWardrobeLoadout;
  /** Seasonal cosmetic item IDs unlocked via Project 11 live seasonal collections. */
  unlockedSeasonalIds: string[];
  /** Permanent grand milestone seals earned (e.g. 'iowa_road_trip_champion', 'golden_iowa_passport'). */
  permanentSeals: string[];
}

export function defaultPassportState(): PassportPersistenceState {
  return {
    version: 1,
    countyCompletedAt: {},
    equipped: { ...DEFAULT_WARDROBE_LOADOUT },
    unlockedSeasonalIds: [],
    permanentSeals: [],
  };
}

const VALID_ITEM_BY_ID = new Map<string, WardrobeItemSpec>(
  RACCOON_WARDROBE_CATALOG.map((item) => [item.id, item]),
);

function sanitizeEquipped(raw: unknown): RaccoonWardrobeLoadout {
  const base: RaccoonWardrobeLoadout = { ...DEFAULT_WARDROBE_LOADOUT };
  if (!raw || typeof raw !== 'object') return base;
  const rec = raw as Record<string, unknown>;
  for (const slot of Object.keys(DEFAULT_WARDROBE_LOADOUT) as WardrobeSlot[]) {
    const val = rec[slot];
    if (typeof val === 'string') {
      const spec = VALID_ITEM_BY_ID.get(val);
      if (spec && spec.slot === slot) {
        base[slot] = val;
      }
    }
  }
  return base;
}

export function loadPassportState(): PassportPersistenceState {
  if (typeof localStorage === 'undefined') return defaultPassportState();
  try {
    const raw = JSON.parse(localStorage.getItem(PASSPORT_STORAGE_KEY) ?? 'null') as
      | Partial<PassportPersistenceState>
      | null;
    if (!raw || typeof raw !== 'object') return defaultPassportState();
    const countyCompletedAt: Record<string, string> = {};
    if (raw.countyCompletedAt && typeof raw.countyCompletedAt === 'object') {
      for (const [k, v] of Object.entries(raw.countyCompletedAt)) {
        if (typeof v === 'string' && Number.isFinite(Date.parse(v))) {
          const region = findIowaCounty(k);
          countyCompletedAt[region ? region.id : k] = v;
        }
      }
    }
    const unlockedSeasonalIds = Array.isArray(raw.unlockedSeasonalIds)
      ? raw.unlockedSeasonalIds.filter((id): id is string => typeof id === 'string' && VALID_ITEM_BY_ID.has(id))
      : [];
    const permanentSeals = Array.isArray(raw.permanentSeals)
      ? raw.permanentSeals.filter((s): s is string => typeof s === 'string' && s.length > 0)
      : [];
    return {
      version: 1,
      countyCompletedAt,
      equipped: sanitizeEquipped(raw.equipped),
      unlockedSeasonalIds,
      permanentSeals,
    };
  } catch {
    return defaultPassportState();
  }
}

export function savePassportState(state: PassportPersistenceState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(PASSPORT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage unavailable or full; keep in-memory state working cleanly.
  }
}

export function resetPassportState(): PassportPersistenceState {
  const fresh = defaultPassportState();
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(PASSPORT_STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }
  }
  return fresh;
}

/**
 * Records an authentic county completion ISO timestamp when a county is completed.
 * Idempotent: never overwrites an existing historical completion timestamp.
 */
export function recordCountyCompletionTimestamp(
  state: PassportPersistenceState,
  countyNameOrId: string,
  nowMs = Date.now(),
): PassportPersistenceState {
  const stamp = getCountyStamp(countyNameOrId);
  const region = stamp ? null : findIowaCounty(countyNameOrId);
  const key = stamp ? stamp.id : region ? region.id : countyNameOrId;
  if (!key || state.countyCompletedAt[key]) return state;
  return {
    ...state,
    countyCompletedAt: {
      ...state.countyCompletedAt,
      [key]: new Date(nowMs).toISOString(),
    },
  };
}

export function recordPermanentSeal(
  state: PassportPersistenceState,
  sealId: 'iowa_road_trip_champion' | 'golden_iowa_passport',
): PassportPersistenceState {
  if (state.permanentSeals.includes(sealId)) return state;
  return {
    ...state,
    permanentSeals: [...state.permanentSeals, sealId],
  };
}

/**
 * Unlocks a 100%-cosmetic seasonal wardrobe item earned from completing a Seasonal Collection.
 * Idempotent and strictly cosmetic (zero Pop Cans, speed, or scoring changes).
 */
export function unlockSeasonalCosmetic(
  state: PassportPersistenceState,
  cosmeticId: string | null | undefined,
): PassportPersistenceState {
  if (!cosmeticId || !VALID_ITEM_BY_ID.has(cosmeticId)) return state;
  if (state.unlockedSeasonalIds.includes(cosmeticId)) return state;
  return {
    ...state,
    unlockedSeasonalIds: [...state.unlockedSeasonalIds, cosmeticId],
  };
}

export interface WardrobeUnlockContext {
  countiesCompleted: number;
  goldCounties: number;
  unlockedSeasonalIds?: readonly string[];
}

export interface WardrobeItemStatus {
  item: WardrobeItemSpec;
  unlocked: boolean;
  progressText: string | null;
}

export function evaluateWardrobeItem(
  item: WardrobeItemSpec,
  ctx: WardrobeUnlockContext,
): WardrobeItemStatus {
  const rule = item.unlockRule;
  if (rule.kind === 'default') {
    return { item, unlocked: true, progressText: null };
  }
  if (rule.kind === 'counties_completed') {
    const unlocked = ctx.countiesCompleted >= rule.count;
    return {
      item,
      unlocked,
      progressText: unlocked
        ? null
        : `${Math.min(ctx.countiesCompleted, rule.count)} / ${rule.count} Counties`,
    };
  }
  if (rule.kind === 'gold_stamps') {
    const unlocked = ctx.goldCounties >= rule.count;
    return {
      item,
      unlocked,
      progressText: unlocked
        ? null
        : `${Math.min(ctx.goldCounties, rule.count)} / ${rule.count} Gold Stamps`,
    };
  }
  const unlocked = Boolean(ctx.unlockedSeasonalIds?.includes(item.id));
  return {
    item,
    unlocked,
    progressText: unlocked ? null : 'Seasonal Collection',
  };
}

export function isWardrobeItemUnlocked(
  itemId: string,
  ctx: WardrobeUnlockContext,
): boolean {
  const spec = VALID_ITEM_BY_ID.get(itemId);
  if (!spec) return false;
  return evaluateWardrobeItem(spec, ctx).unlocked;
}

/**
 * Pure cosmetic equip helper. Never mutates game Progress or scoring.
 * Rejects locked items cleanly by returning the state unchanged.
 */
export function equipWardrobeItem(
  state: PassportPersistenceState,
  itemId: string,
  ctx: WardrobeUnlockContext,
): PassportPersistenceState {
  const spec = VALID_ITEM_BY_ID.get(itemId);
  if (!spec) return state;
  const mergedCtx: WardrobeUnlockContext = {
    ...ctx,
    unlockedSeasonalIds: ctx.unlockedSeasonalIds ?? state.unlockedSeasonalIds,
  };
  if (!evaluateWardrobeItem(spec, mergedCtx).unlocked) return state;
  if (state.equipped[spec.slot] === spec.id) return state;
  return {
    ...state,
    equipped: {
      ...state.equipped,
      [spec.slot]: spec.id,
    },
  };
}

export function equipIowaChampionOutfit(
  state: PassportPersistenceState,
  ctx: WardrobeUnlockContext,
): PassportPersistenceState {
  if (ctx.countiesCompleted < 99) return state;
  let next = state;
  for (const itemId of Object.values(IOWA_CHAMPION_OUTFIT)) {
    if (itemId) {
      next = equipWardrobeItem(next, itemId, ctx);
    }
  }
  return next;
}

/** Resolves effective loadout ensuring any item whose unlock isn't met falls back cleanly to default. */
export function resolveEffectiveWardrobe(
  state: PassportPersistenceState,
  ctx: WardrobeUnlockContext,
): RaccoonWardrobeLoadout {
  const mergedCtx: WardrobeUnlockContext = {
    ...ctx,
    unlockedSeasonalIds: ctx.unlockedSeasonalIds ?? state.unlockedSeasonalIds,
  };
  const out: RaccoonWardrobeLoadout = { ...DEFAULT_WARDROBE_LOADOUT };
  for (const slot of Object.keys(DEFAULT_WARDROBE_LOADOUT) as WardrobeSlot[]) {
    const candidate = state.equipped[slot];
    if (isWardrobeItemUnlocked(candidate, mergedCtx)) {
      out[slot] = candidate;
    }
  }
  return out;
}

/** Maps equipped `postcard_frame` ID to a subtle CSS modifier class for postcard frames. */
export function postcardFrameClassForWardrobe(loadout?: RaccoonWardrobeLoadout | null): string {
  switch (loadout?.postcard_frame) {
    case 'frame_vintage':
      return 'pc-frame-vintage';
    case 'frame_gold':
      return 'pc-frame-gold';
    case 'frame_seasonal':
      return 'pc-frame-seasonal';
    default:
      return '';
  }
}
