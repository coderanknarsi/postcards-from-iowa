/*
 * Privacy-safe PostHog product analytics (`posthog-js`) for closed testing & launch.
 *
 * - Safely initializes `posthog-js` ONLY when `VITE_POSTHOG_KEY` is present in a browser/WebView runtime.
 * - Silently no-ops in local dev, CI verifiers, or offline builds when `VITE_POSTHOG_KEY` is unset.
 * - Configured with `capture_pageview: false`, `persistence: 'localStorage'`, no DOM autocapture,
 *   no session recording, and `$ip` denylisted so no PII or raw IP addresses are collected.
 * - Resets the anonymous local PostHog identity whenever the player triggers Settings -> Reset Progress.
 */
import posthog from 'posthog-js';
import { Capacitor } from '@capacitor/core';
import { APP_VERSION, DEFAULT_STATE_CODE, LEGACY_STORAGE_PREFIX, STORAGE_PREFIX } from './brand';

const DISTINCT_ID_KEY = `${STORAGE_PREFIX}:analytics:distinct_id`;
const LEGACY_DISTINCT_ID_KEY = `${LEGACY_STORAGE_PREFIX}:analytics:distinct_id`;

const POSTHOG_KEY = ((import.meta.env?.VITE_POSTHOG_KEY as string | undefined) ?? '').trim();
const POSTHOG_HOST = (
  (import.meta.env?.VITE_POSTHOG_HOST as string | undefined)?.trim() || 'https://us.i.posthog.com'
).replace(/\/+$/, '');
const POSTHOG_ENABLE_DEV =
  ((import.meta.env?.VITE_POSTHOG_ENABLE_DEV as string | undefined) ?? '').trim().toLowerCase() === 'true';

export type AnalyticsEnvironment = 'production' | 'staging' | 'development' | 'test';

/**
 * Resolves the deployment environment tag attached to PostHog super-properties so dev/staging traffic
 * can always be filtered cleanly away from live players.
 */
export function resolveAnalyticsEnvironment(): AnalyticsEnvironment {
  const explicit = (
    (import.meta.env?.VITE_APP_ENV as string | undefined) ||
    (import.meta.env?.VITE_ADMIN_ENV as string | undefined) ||
    ''
  )
    .trim()
    .toLowerCase();
  if (explicit === 'production' || explicit === 'staging' || explicit === 'development' || explicit === 'test') {
    return explicit;
  }
  const mode = ((import.meta.env?.MODE as string | undefined) ?? '').trim().toLowerCase();
  if (mode === 'test') return 'test';
  if (import.meta.env?.DEV) return 'development';
  return 'production';
}

/**
 * Prevents automated test runners and local web dev servers from polluting production PostHog data,
 * while preserving full PostHog ingestion inside Capacitor Android/iOS native builds (whose WebView
 * origin is `https://localhost` or `capacitor://localhost`).
 */
export function shouldAllowPostHogRuntime(opts?: {
  hasKey?: boolean;
  isBrowser?: boolean;
  isNative?: boolean;
  isDev?: boolean;
  isWebdriver?: boolean;
  enableDev?: boolean;
}): boolean {
  const hasKey = opts?.hasKey ?? POSTHOG_KEY.length > 0;
  if (!hasKey) return false;
  const isBrowser = opts?.isBrowser ?? typeof window !== 'undefined';
  if (!isBrowser) return false;
  const isWebdriver =
    opts?.isWebdriver ?? (typeof navigator !== 'undefined' && Boolean(navigator.webdriver));
  if (isWebdriver) return false;
  const isNative = opts?.isNative ?? Capacitor.isNativePlatform();
  const isDev = opts?.isDev ?? Boolean(import.meta.env?.DEV);
  const enableDev = opts?.enableDev ?? POSTHOG_ENABLE_DEV;
  if (!isNative && isDev && !enableDev) return false;
  return true;
}

export const analyticsConfigured = POSTHOG_KEY.length > 0;

export type AnalyticsValue = string | number | boolean | null | undefined;
export type AnalyticsProps = Record<string, AnalyticsValue>;

/** Forbidden PII property keys that must NEVER leave the device to PostHog. */
const FORBIDDEN_PII_KEY_RE =
  /(?:^|_)(?:email|phone|mobile|address|street|zip|postal|full_?name|real_?name|first_?name|last_?name|lat|lng|latitude|longitude|gps|coords|ip|ip_?address|password|secret|token|ssn)(?:$|_)/i;
const EMAIL_VALUE_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;
const GPS_PAIR_RE = /^-?\d{1,2}\.\d{3,},\s*-?\d{1,3}\.\d{3,}$/;

/**
 * Strips undefined entries, forbidden PII keys, email-like strings, and raw GPS coordinate pairs
 * before any event payload is sent to PostHog.
 */
export function sanitizeAnalyticsProps(
  props: AnalyticsProps = {},
): Record<string, string | number | boolean | null> {
  const cleaned: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined) continue;
    if (FORBIDDEN_PII_KEY_RE.test(key)) continue;
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (EMAIL_VALUE_RE.test(trimmed) || GPS_PAIR_RE.test(trimmed)) continue;
      cleaned[key] = trimmed;
    } else if (typeof value === 'number') {
      if (Number.isFinite(value)) cleaned[key] = value;
    } else {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

/** Canonical PostHog event catalog (Projects 1–12) for automated contract verification. */
export const POSTHOG_EVENT_CATALOG = [
  'app_opened',
  'app_backgrounded',
  'game_resumed',
  'level_started',
  'level_completed',
  'level_failed',
  'rescue_used',
  'victory_reveal_viewed',
  'postcard_enlarged',
  'postcard_flipped',
  'postcard_shared',
  'victory_continued',
  'next_level_started',
  'ad_requested',
  'ad_displayed',
  'ad_dismissed',
  'ad_failed',
  'ad_completed',
  'daily_reward_claimed',
  'daily_puzzle_completed',
  'showdown_started',
  'showdown_completed',
  'photo_submitted',
  'supporter_pass_viewed',
  'supporter_pass_purchased',
  'community_postcard_viewed',
  'community_postcard_flipped',
  'community_county_gallery_opened',
  'community_thanks_sent',
  'community_postcard_favorited',
  'community_postcard_shared',
  'community_photo_prompt_tapped',
  'community_past_weekly_replayed',
  'community_badge_earned',
  'community_home_county_set',
  'community_resubmit_started',
  'daily_mail_claimed',
  'daily_mission_claimed',
  'weekly_roadtrip_claimed',
  'iowa_passport_opened',
  'raccoon_wardrobe_equipped',
  'county_finale_completed',
  'seasonal_collection_opened',
  'seasonal_collection_started',
  'seasonal_postcard_cleared',
  'seasonal_collection_completed',
  'currency_earned',
  'currency_spent',
] as const;

export type TrackedCurrencyKind = 'coins' | 'boosters' | 'sweet_corn';
export type TrackedLevelMode = 'campaign' | 'daily' | 'neighbor' | 'album' | 'showdown' | 'seasonal' | 'custom';
export type TrackedAdPlacement =
  | 'rescue'
  | 'diesel'
  | 'speed'
  | 'double_coins'
  | 'interstitial'
  | 'booster'
  | 'daily_reward'
  | 'showdown_ticket';
export type TrackedPassPlan = 'monthly' | 'yearly';

let initialized = false;
let pendingSuperProps: Record<string, string | number | boolean | null> = {};

export function isAnalyticsInitialized(): boolean {
  return initialized;
}

/** Registers sanitized super-properties (e.g., active safe experiment variants) on PostHog. */
export function registerAnalyticsSuperProps(props: AnalyticsProps): void {
  const safe = sanitizeAnalyticsProps(props);
  pendingSuperProps = { ...pendingSuperProps, ...safe };
  if (!initialized) return;
  try {
    posthog.register(safe);
  } catch {
    // Telemetry must never interrupt gameplay.
  }
}

/**
 * Safely initializes PostHog once on app startup when `VITE_POSTHOG_KEY` is present and runtime allows it.
 * Silently no-ops when unset in local dev, automated tests, or non-browser runners.
 */
export function initAnalytics(): void {
  if (initialized || !shouldAllowPostHogRuntime()) return;
  try {
    posthog.init(POSTHOG_KEY, {
      api_host: POSTHOG_HOST,
      capture_pageview: false,
      capture_pageleave: false,
      autocapture: false,
      disable_session_recording: true,
      persistence: 'localStorage',
      ip: false,
      property_denylist: ['$ip'],
    });
    posthog.register({
      app_version: APP_VERSION,
      edition: DEFAULT_STATE_CODE,
      environment: resolveAnalyticsEnvironment(),
      platform: Capacitor.getPlatform(),
      native: Capacitor.isNativePlatform(),
      ...pendingSuperProps,
    });
    initialized = true;
  } catch {
    // Telemetry initialization must never block gameplay.
  }
}

/** Clears the stored anonymous PostHog identity on Settings -> Reset Progress. */
export function resetAnalyticsIdentity(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(DISTINCT_ID_KEY);
      localStorage.removeItem(LEGACY_STORAGE_PREFIX && LEGACY_DISTINCT_ID_KEY);
    }
    if (initialized) {
      posthog.reset(true);
      posthog.register({
        app_version: APP_VERSION,
        edition: DEFAULT_STATE_CODE,
        environment: resolveAnalyticsEnvironment(),
        platform: Capacitor.getPlatform(),
        native: Capacitor.isNativePlatform(),
        ...pendingSuperProps,
      });
    }
  } catch {
    // Ignore storage/telemetry errors.
  }
}

/** Fires an anonymous, PII-sanitized PostHog event when configured (no-ops otherwise). */
export function trackEvent(event: string, props: AnalyticsProps = {}): void {
  if (!shouldAllowPostHogRuntime()) return;
  try {
    if (!initialized) initAnalytics();
    if (!initialized) return;
    posthog.capture(event, sanitizeAnalyticsProps(props));
  } catch {
    // Telemetry must never interrupt gameplay.
  }
}

/* ---------- Required Product Analytics Event Helpers ---------- */

export function trackAppOpened(props: AnalyticsProps = {}): void {
  trackEvent('app_opened', props);
}

export function trackLevelStarted(params: {
  level_key: string;
  mode: TrackedLevelMode;
  difficulty: string;
  level_id?: number;
  county_id?: string;
  attempt_number?: number;
  resumed_checkpoint?: boolean;
}): void {
  trackEvent('level_started', params);
}

export function trackLevelCompleted(params: {
  level_key: string;
  mode: TrackedLevelMode;
  stars: 2 | 3;
  used_booster: boolean;
  elapsed_ms: number;
  level_id?: number;
  county_id?: string;
  difficulty?: string;
  attempt_number?: number;
  normalized_active_time_ms?: number;
  boosters_used?: number;
  rescue_used?: boolean;
  timing_version?: 1 | 2;
  final_harvest_triggered?: boolean;
}): void {
  trackEvent('level_completed', params);
}

export function trackLevelFailed(params: {
  level_key: string;
  mode: TrackedLevelMode;
  tiles_remaining: number;
  level_id?: number;
  county_id?: string;
  difficulty?: string;
  attempt_number?: number;
  failure_reason?: string;
  percent_cleared?: number;
  pct_collected?: number;
  remaining_tiles?: number;
  diagnosis_code?: string;
  rescue_available?: boolean;
}): void {
  trackEvent('level_failed', params);
}

export function trackAdCompleted(placement: TrackedAdPlacement): void {
  trackEvent('ad_completed', { placement });
}

export function trackDailyRewardClaimed(params: {
  step: number;
  kind: string;
  amount: number;
  via_ad: boolean;
}): void {
  trackEvent('daily_reward_claimed', params);
}

export function trackDailyPuzzleCompleted(params: {
  date_ct: string;
  stars: 2 | 3;
  streak: number;
  elapsed_ms: number;
  is_replay: boolean;
}): void {
  trackEvent('daily_puzzle_completed', params);
}

export function trackShowdownStarted(params: {
  board_seed: string;
  current_streak: number;
  is_fallback_ghost: boolean;
}): void {
  trackEvent('showdown_started', params);
}

export function trackShowdownCompleted(params: {
  result: 'win' | 'loss';
  cleared: boolean;
  elapsed_ms: number;
  opponent_elapsed_ms: number;
  new_streak: number;
}): void {
  trackEvent('showdown_completed', params);
}

export function trackPhotoSubmitted(params: { state: string; county: string }): void {
  trackEvent('photo_submitted', params);
}

export function trackSupporterPassViewed(surface: 'shop' | 'post_interstitial' | 'settings' = 'shop'): void {
  trackEvent('supporter_pass_viewed', { surface });
}

export function trackSupporterPassPurchased(plan: TrackedPassPlan): void {
  trackEvent('supporter_pass_purchased', { plan });
}

/* ---------- Community Postcards & Neighbor Loop Analytics ---------- */

export function trackCommunityPostcardViewed(params: {
  source:
    | 'album'
    | 'county_gallery'
    | 'my_postcards'
    | 'weekly_spotlight'
    | 'roadside'
    | 'post_win'
    | 'author_drawer'
    | 'hometown_hub'
    | 'hometown_hub_neighboring';
  county: string;
  postcard_id?: string;
}): void {
  trackEvent('community_postcard_viewed', params);
}

export function trackCommunityPostcardFlipped(params: {
  side: 'front' | 'back';
  county: string;
  postcard_id?: string;
}): void {
  trackEvent('community_postcard_flipped', params);
}

export function trackCommunityCountyGalleryOpened(params: {
  county: string;
  photo_count: number;
  source: 'map' | 'county_complete' | 'album_filter' | 'home_nudge';
}): void {
  trackEvent('community_county_gallery_opened', params);
}

export function trackCommunityThanksSent(params: {
  target_kind: 'community_photo' | 'featured_puzzle';
  county: string;
  new_count: number;
}): void {
  trackEvent('community_thanks_sent', params);
}

export function trackCommunityPostcardFavorited(params: {
  favorited: boolean;
  county: string;
  postcard_id: string;
}): void {
  trackEvent('community_postcard_favorited', params);
}

export function trackCommunityPostcardShared(params: {
  mode: 'image' | 'text';
  county: string;
  surface: string;
}): void {
  trackEvent('community_postcard_shared', params);
}

export function trackCommunityPhotoPromptTapped(params: {
  moment: string;
  county?: string;
}): void {
  trackEvent('community_photo_prompt_tapped', params);
}

export function trackCommunityPastWeeklyReplayed(params: {
  day: string;
  county: string;
}): void {
  trackEvent('community_past_weekly_replayed', params);
}

export function trackCommunityBadgeEarned(params: {
  badge_id: string;
  badge_title: string;
}): void {
  trackEvent('community_badge_earned', params);
}

export function trackCommunityHomeCountySet(params: { county: string }): void {
  trackEvent('community_home_county_set', params);
}

export function trackCommunityResubmitStarted(params: {
  county: string;
  had_reason: boolean;
}): void {
  trackEvent('community_resubmit_started', params);
}

/* ---------- Project 1 Baseline Gameplay, Victory & Ad Lifecycle Analytics ---------- */

export function trackVictoryRevealViewed(params: {
  level_key: string;
  mode: TrackedLevelMode;
  is_postcard: boolean;
  stars: 2 | 3;
  county: string;
}): void {
  trackEvent('victory_reveal_viewed', params);
}

export function trackPostcardEnlarged(params: {
  postcard_id: string;
  county: string;
  source: string;
}): void {
  trackEvent('postcard_enlarged', params);
}

export function trackPostcardFlipped(params: {
  postcard_id: string;
  county: string;
  side: 'front' | 'back';
  source: string;
}): void {
  trackEvent('postcard_flipped', params);
}

export function trackPostcardShared(params: {
  postcard_id: string;
  county: string;
  mode: 'image' | 'text';
  surface: string;
}): void {
  trackEvent('postcard_shared', params);
}

export function trackVictoryContinued(params: {
  level_key: string;
  mode: TrackedLevelMode;
  accelerated: boolean;
  reveal_duration_ms: number;
}): void {
  trackEvent('victory_continued', params);
}

export function trackNextLevelStarted(params: {
  from_level_key: string;
  to_level_id: number;
  county: string;
  had_interstitial: boolean;
  had_roadside_postcard: boolean;
}): void {
  trackEvent('next_level_started', params);
}

export function trackAdRequested(params: {
  ad_format: 'interstitial' | 'rewarded';
  placement: string;
}): void {
  trackEvent('ad_requested', params);
}

export function trackAdDisplayed(params: {
  ad_format: 'interstitial' | 'rewarded';
  placement: string;
}): void {
  trackEvent('ad_displayed', params);
}

export function trackAdDismissed(params: {
  ad_format: 'interstitial' | 'rewarded';
  placement: string;
  rewarded?: boolean;
}): void {
  trackEvent('ad_dismissed', params);
}

export function trackAdFailed(params: {
  ad_format: 'interstitial' | 'rewarded';
  placement: string;
  reason: string;
}): void {
  trackEvent('ad_failed', params);
}

export function trackAppBackgrounded(params: {
  during_ad_display: boolean;
  screen: 'home' | 'game';
  level_id?: number;
}): void {
  trackEvent('app_backgrounded', params);
}

export function trackGameResumed(params: {
  source: 'ad_return' | 'os_background';
  away_ms: number;
  screen: 'home' | 'game';
  during_ad_display?: boolean;
}): void {
  trackEvent('game_resumed', {
    ...params,
    during_ad_display: params.during_ad_display ?? params.source === 'ad_return',
  });
}

/* ---------- Project 9 Meta-Progression (Daily Mail, Missions, Weekly Road Trip) Analytics ---------- */

export function trackDailyMailClaimed(params: {
  day_number: number;
  cycle_number: number;
  coins: number;
  boosters: number;
  sweet_corn: number;
  stamp_id?: string;
}): void {
  trackEvent('daily_mail_claimed', params);
}

export function trackDailyMissionClaimed(params: {
  mission_id: string;
  mission_kind: string;
  coins: number;
  is_all_complete_bonus?: boolean;
}): void {
  trackEvent('daily_mission_claimed', params);
}

export function trackWeeklyRoadTripClaimed(params: {
  stop_id: string;
  levels_required: number;
  coins: number;
  boosters: number;
  sweet_corn: number;
  stamp_id?: string;
}): void {
  trackEvent('weekly_roadtrip_claimed', params);
}

/* ---------- Project 10 Iowa Passport, County Mastery & Raccoon Wardrobe Analytics ---------- */

export function trackPassportOpened(params: {
  source: 'home' | 'map' | 'profile';
  tab: 'overview' | 'stamps' | 'seasonal' | 'wardrobe';
  counties_completed: number;
}): void {
  trackEvent('iowa_passport_opened', params);
}

export function trackWardrobeEquipped(params: {
  slot: string;
  item_id: string;
}): void {
  trackEvent('raccoon_wardrobe_equipped', params);
}

export function trackCountyFinaleCompleted(params: {
  county: string;
  mastery_tier: string;
  stars_earned: number;
  max_stars: number;
}): void {
  trackEvent('county_finale_completed', params);
}

/* ---------- Project 11 Seasonal Collections & Archive Analytics ---------- */

export function trackSeasonalCollectionOpened(params: {
  collection_id: string;
  status: string;
  source: 'home' | 'daily_mail' | 'passport' | 'victory';
}): void {
  trackEvent('seasonal_collection_opened', params);
}

export function trackSeasonalCollectionStarted(params: {
  collection_id: string;
  mode: 'live' | 'archive';
  source: 'album' | 'home' | 'daily_mail' | 'passport';
}): void {
  trackEvent('seasonal_collection_started', params);
}

export function trackSeasonalPostcardCleared(params: {
  collection_id: string;
  postcard_id: string;
  stars: 2 | 3;
  mode: 'live' | 'archive';
}): void {
  trackEvent('seasonal_postcard_cleared', params);
}

export function trackSeasonalCollectionCompleted(params: {
  collection_id: string;
  completion_mode: 'live' | 'archive';
  stamp_id: string;
  cosmetic_id?: string | null;
}): void {
  trackEvent('seasonal_collection_completed', params);
}

/* ---------- Project 12 Economy Sink/Source Monitoring (Coins, Boosters, Sweet Corn) ---------- */

export function trackCurrencyEarned(params: {
  currency: TrackedCurrencyKind;
  amount: number;
  source: string;
  balance_after?: number;
}): void {
  if (!Number.isFinite(params.amount) || params.amount <= 0) return;
  trackEvent('currency_earned', params);
}

export function trackCurrencySpent(params: {
  currency: TrackedCurrencyKind;
  amount: number;
  source: string;
  balance_after?: number;
}): void {
  if (!Number.isFinite(params.amount) || params.amount <= 0) return;
  trackEvent('currency_spent', params);
}
