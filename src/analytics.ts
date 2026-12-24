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

export const analyticsConfigured = POSTHOG_KEY.length > 0;

export type AnalyticsValue = string | number | boolean | null | undefined;
export type AnalyticsProps = Record<string, AnalyticsValue>;

export type TrackedLevelMode = 'campaign' | 'daily' | 'neighbor' | 'album' | 'showdown' | 'custom';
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

/**
 * Safely initializes PostHog once on app startup when `VITE_POSTHOG_KEY` is present.
 * Silently no-ops when unset in local dev or non-browser test runners.
 */
export function initAnalytics(): void {
  if (initialized || !analyticsConfigured || typeof window === 'undefined') return;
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
      platform: Capacitor.getPlatform(),
      native: Capacitor.isNativePlatform(),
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
        platform: Capacitor.getPlatform(),
        native: Capacitor.isNativePlatform(),
      });
    }
  } catch {
    // Ignore storage/telemetry errors.
  }
}

/** Fires an anonymous PostHog event when `VITE_POSTHOG_KEY` is configured (no-ops otherwise). */
export function trackEvent(event: string, props: AnalyticsProps = {}): void {
  if (!analyticsConfigured || typeof window === 'undefined') return;
  try {
    if (!initialized) initAnalytics();
    if (!initialized) return;
    const cleaned: Record<string, string | number | boolean | null> = {};
    for (const [key, value] of Object.entries(props)) {
      if (value !== undefined) cleaned[key] = value;
    }
    posthog.capture(event, cleaned);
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
}): void {
  trackEvent('level_started', params);
}

export function trackLevelCompleted(params: {
  level_key: string;
  mode: TrackedLevelMode;
  stars: 2 | 3;
  used_booster: boolean;
  elapsed_ms: number;
}): void {
  trackEvent('level_completed', params);
}

export function trackLevelFailed(params: {
  level_key: string;
  mode: TrackedLevelMode;
  tiles_remaining: number;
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
  source: 'album' | 'county_gallery' | 'my_postcards' | 'weekly_spotlight' | 'roadside' | 'post_win' | 'author_drawer';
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
