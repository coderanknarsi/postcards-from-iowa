/*
 * Safe PostHog Feature Flags & Experimentation Wrapper (Gameplay Project 12).
 *
 * Non-negotiable guardrails:
 * - PostHog is the single source of truth for feature flags / A/B tests (zero custom Supabase A/B tables).
 * - ONLY the explicit `SAFE_EXPERIMENT_KEYS` allowlist below can ever be overridden.
 * - Flags MUST NEVER alter competitive scoring, Pop Can formulas, prize eligibility, puzzle solvability,
 *   or grant unfair leaderboard advantages.
 * - Unknown flag keys or out-of-bounds / invalid-type values fall back strictly to hardcoded defaults.
 * - Caches last-known validated flags in localStorage for offline / cold-start consistency without
 *   blocking startup; fails open immediately if PostHog is disabled, uninitialized, or offline.
 */
import posthog from 'posthog-js';
import { INTERSTITIAL_EVERY_N_LEVELS, STORAGE_PREFIX } from './brand';
import { isAnalyticsInitialized, registerAnalyticsSuperProps } from './analytics';

export const EXPERIMENTS_CACHE_KEY = `${STORAGE_PREFIX}:experiments-cache:v1`;

export type WeeklyProgressSurface = 'both' | 'victory_only' | 'mailbox_only';

export interface SafeExperimentConfig {
  /** Minimum completed levels between automatic post-level interstitials (bounds: 2..5). */
  readonly interstitial_min_levels: number;
  /** Minimum active foreground gameplay minutes between automatic interstitials (bounds: 3..15). */
  readonly interstitial_cooldown_min: number;
  /** Total progressive Victory Reveal animation duration in ms (bounds: 1600..3600). */
  readonly victory_anim_ms: number;
  /** Number of complementary daily missions shown per day (bounds: 2..3). */
  readonly daily_mission_count: number;
  /** Whether the Next-Level Mystery Clue teaser renders on the Victory screen. */
  readonly mystery_clues_enabled: boolean;
  /** Where the weekly Road Trip progress track surfaces. */
  readonly weekly_progress_surface: WeeklyProgressSurface;
}

export type SafeExperimentKey = keyof SafeExperimentConfig;

export const SAFE_EXPERIMENT_DEFAULTS: Readonly<SafeExperimentConfig> = {
  interstitial_min_levels: Math.max(2, INTERSTITIAL_EVERY_N_LEVELS),
  interstitial_cooldown_min: 5,
  victory_anim_ms: 2800,
  daily_mission_count: 3,
  mystery_clues_enabled: true,
  weekly_progress_surface: 'both',
};

export const SAFE_EXPERIMENT_KEYS: readonly SafeExperimentKey[] = [
  'interstitial_min_levels',
  'interstitial_cooldown_min',
  'victory_anim_ms',
  'daily_mission_count',
  'mystery_clues_enabled',
  'weekly_progress_surface',
] as const;

export const SAFE_EXPERIMENT_BOUNDS = {
  interstitial_min_levels: { min: 2, max: 5 },
  interstitial_cooldown_min: { min: 3, max: 15 },
  victory_anim_ms: { min: 1600, max: 3600 },
  daily_mission_count: { min: 2, max: 3 },
  weekly_progress_surface: ['both', 'victory_only', 'mailbox_only'] as const,
} as const;

const ALLOWED_KEY_SET = new Set<string>(SAFE_EXPERIMENT_KEYS);

/** True ONLY for explicitly allowlisted UX/pacing experiment keys. Never allows scoring/prize/solvability keys. */
export function isAllowedExperimentKey(key: string): key is SafeExperimentKey {
  return ALLOWED_KEY_SET.has(key);
}

function parseBoundedInt(raw: unknown, min: number, max: number, fallback: number): number {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= min && raw <= max) {
    return raw;
  }
  if (typeof raw === 'string' && /^-?\d+$/.test(raw.trim())) {
    const parsed = Number.parseInt(raw.trim(), 10);
    if (Number.isInteger(parsed) && parsed >= min && parsed <= max) {
      return parsed;
    }
  }
  return fallback;
}

function parseStrictBool(raw: unknown, fallback: boolean): boolean {
  if (typeof raw === 'boolean') return raw;
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return fallback;
}

function parseWeeklySurface(raw: unknown, fallback: WeeklyProgressSurface): WeeklyProgressSurface {
  if (raw === 'both' || raw === 'victory_only' || raw === 'mailbox_only') {
    return raw;
  }
  return fallback;
}

export interface ExperimentEvaluationResult {
  config: SafeExperimentConfig;
  /** Keys from the input payload that were rejected because they are outside the strict safe allowlist. */
  rejectedKeys: string[];
  /** Allowlisted keys whose values failed type/bounds validation and fell back to hardcoded defaults. */
  clampedOrInvalidKeys: SafeExperimentKey[];
}

/**
 * Validates raw flag payloads (from PostHog or localStorage cache) against the strict allowlist and bounds.
 * Any unknown key (e.g., scoring, Pop Cans, prizes, solvability) is ignored and recorded in `rejectedKeys`.
 * Any out-of-bounds value falls back strictly to `SAFE_EXPERIMENT_DEFAULTS`.
 */
export function evaluateSafeExperimentFlags(
  rawFlags: Record<string, unknown> | null | undefined,
): ExperimentEvaluationResult {
  if (!rawFlags || typeof rawFlags !== 'object') {
    return {
      config: { ...SAFE_EXPERIMENT_DEFAULTS },
      rejectedKeys: [],
      clampedOrInvalidKeys: [],
    };
  }

  const rejectedKeys: string[] = [];
  const clampedOrInvalidKeys: SafeExperimentKey[] = [];

  for (const key of Object.keys(rawFlags)) {
    if (!isAllowedExperimentKey(key)) {
      rejectedKeys.push(key);
    }
  }

  const checkInt = (
    key: 'interstitial_min_levels' | 'interstitial_cooldown_min' | 'victory_anim_ms' | 'daily_mission_count',
  ): number => {
    const raw = rawFlags[key];
    const fallback = SAFE_EXPERIMENT_DEFAULTS[key];
    if (raw === undefined || raw === null) return fallback;
    const { min, max } = SAFE_EXPERIMENT_BOUNDS[key];
    const parsed = parseBoundedInt(raw, min, max, Number.NaN);
    if (Number.isNaN(parsed)) {
      clampedOrInvalidKeys.push(key);
      return fallback;
    }
    return parsed;
  };

  let mysteryCluesEnabled = SAFE_EXPERIMENT_DEFAULTS.mystery_clues_enabled;
  if (rawFlags.mystery_clues_enabled !== undefined && rawFlags.mystery_clues_enabled !== null) {
    const rawBool = rawFlags.mystery_clues_enabled;
    if (typeof rawBool === 'boolean' || rawBool === 'true' || rawBool === 'false') {
      mysteryCluesEnabled = parseStrictBool(rawBool, SAFE_EXPERIMENT_DEFAULTS.mystery_clues_enabled);
    } else {
      clampedOrInvalidKeys.push('mystery_clues_enabled');
    }
  }

  let weeklySurface = SAFE_EXPERIMENT_DEFAULTS.weekly_progress_surface;
  if (rawFlags.weekly_progress_surface !== undefined && rawFlags.weekly_progress_surface !== null) {
    const rawSurface = rawFlags.weekly_progress_surface;
    if (rawSurface === 'both' || rawSurface === 'victory_only' || rawSurface === 'mailbox_only') {
      weeklySurface = parseWeeklySurface(rawSurface, SAFE_EXPERIMENT_DEFAULTS.weekly_progress_surface);
    } else {
      clampedOrInvalidKeys.push('weekly_progress_surface');
    }
  }

  return {
    config: {
      interstitial_min_levels: checkInt('interstitial_min_levels'),
      interstitial_cooldown_min: checkInt('interstitial_cooldown_min'),
      victory_anim_ms: checkInt('victory_anim_ms'),
      daily_mission_count: checkInt('daily_mission_count'),
      mystery_clues_enabled: mysteryCluesEnabled,
      weekly_progress_surface: weeklySurface,
    },
    rejectedKeys,
    clampedOrInvalidKeys,
  };
}

let cachedConfig: SafeExperimentConfig | null = null;
let listenerRegistered = false;
const subscribers = new Set<(config: SafeExperimentConfig) => void>();

export function loadCachedExperimentConfig(): SafeExperimentConfig {
  if (typeof localStorage === 'undefined') return { ...SAFE_EXPERIMENT_DEFAULTS };
  try {
    const raw = JSON.parse(localStorage.getItem(EXPERIMENTS_CACHE_KEY) ?? 'null') as Record<string, unknown> | null;
    if (!raw || typeof raw !== 'object') return { ...SAFE_EXPERIMENT_DEFAULTS };
    return evaluateSafeExperimentFlags(raw).config;
  } catch {
    return { ...SAFE_EXPERIMENT_DEFAULTS };
  }
}

export function saveCachedExperimentConfig(config: SafeExperimentConfig): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(EXPERIMENTS_CACHE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors.
  }
}

export function resetExperimentCache(): void {
  cachedConfig = { ...SAFE_EXPERIMENT_DEFAULTS };
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(EXPERIMENTS_CACHE_KEY);
    } catch {
      // Ignore storage errors.
    }
  }
}

/** Returns current validated experiment config synchronously (from cache or defaults; never blocks). */
export function getExperimentConfig(): SafeExperimentConfig {
  if (!cachedConfig) {
    cachedConfig = loadCachedExperimentConfig();
  }
  return { ...cachedConfig };
}

/** Typed accessor for a single allowlisted experiment flag. */
export function getExperimentFlag<K extends SafeExperimentKey>(key: K): SafeExperimentConfig[K] {
  return getExperimentConfig()[key];
}

/** Builds clean PostHog super-properties (`exp_<flag>`) so all captured events auto-segment by active variant. */
export function getActiveExperimentSuperProps(
  config: SafeExperimentConfig = getExperimentConfig(),
): Record<string, string | number | boolean> {
  return {
    exp_interstitial_min_levels: config.interstitial_min_levels,
    exp_interstitial_cooldown_min: config.interstitial_cooldown_min,
    exp_victory_anim_ms: config.victory_anim_ms,
    exp_daily_mission_count: config.daily_mission_count,
    exp_mystery_clues_enabled: config.mystery_clues_enabled,
    exp_weekly_progress_surface: config.weekly_progress_surface,
  };
}

function readLivePostHogFlags(): Record<string, unknown> | null {
  if (!isAnalyticsInitialized()) return null;
  try {
    const out: Record<string, unknown> = {};
    for (const key of SAFE_EXPERIMENT_KEYS) {
      const val = posthog.getFeatureFlag(key);
      if (val !== undefined && val !== null) {
        out[key] = val;
      }
    }
    return out;
  } catch {
    return null;
  }
}

function applyValidatedConfig(next: SafeExperimentConfig): void {
  const prev = cachedConfig;
  cachedConfig = next;
  saveCachedExperimentConfig(next);
  registerAnalyticsSuperProps(getActiveExperimentSuperProps(next));
  const changed =
    !prev ||
    SAFE_EXPERIMENT_KEYS.some((key) => prev[key] !== next[key]);
  if (changed) {
    subscribers.forEach((fn) => {
      try {
        fn({ ...next });
      } catch {
        // Subscriber failure must never break startup or gameplay.
      }
    });
  }
}

/**
 * Hydrates cached flags immediately (zero startup delay) and subscribes to PostHog feature flag
 * updates when PostHog is initialized. Fails open to hardcoded defaults when offline or unconfigured.
 */
export function initExperiments(
  onUpdate?: (config: SafeExperimentConfig) => void,
): () => void {
  if (onUpdate) {
    subscribers.add(onUpdate);
  }
  const initial = getExperimentConfig();
  registerAnalyticsSuperProps(getActiveExperimentSuperProps(initial));
  onUpdate?.({ ...initial });

  if (!listenerRegistered && isAnalyticsInitialized() && typeof window !== 'undefined') {
    listenerRegistered = true;
    try {
      posthog.onFeatureFlags(() => {
        const live = readLivePostHogFlags();
        if (!live) return;
        const evaluated = evaluateSafeExperimentFlags(live);
        applyValidatedConfig(evaluated.config);
      });
    } catch {
      // Fail open: keep cached/default config.
    }
  }

  return () => {
    if (onUpdate) {
      subscribers.delete(onUpdate);
    }
  };
}
