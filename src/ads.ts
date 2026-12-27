// Centralized AdMob service & hardened frequency-cap controller.
// Game code only talks to this module—never to an ad SDK directly.
//
// Project 1 Locked Ad Sequencing & Frequency Caps:
// 1. Optional Rewarded Ads (`showRewarded`) — player-initiated only; never awards Pop Cans or XP.
// 2. Automatic Post-Level Interstitials (`preloadInterstitial` / `showInterstitial`):
//    - Evaluated STRICTLY AFTER the player taps `Continue` on the Victory screen (NEVER between final tile & photo reveal).
//    - Never stacked with an automatic between-level community postcard (`roadsideSnapshot`).
//    - Levels 1–5: zero forced interstitials.
//    - First 5 minutes of a new player's first session: zero forced interstitials.
//    - Requires BOTH >= 2 completed levels AND >= 5 minutes of active foreground gameplay since last interstitial.
//    - Rolling hourly cap (default 4 per 60 minutes), persisted across app restarts.
//    - Zero forced interstitials after failing a level, immediately after a rewarded ad, immediately after OS resume,
//      or interrupting a County Finale (level 10) celebration.
//    - Strictly fail-open with monotonic transition cancellation tokens so a late-loading ad NEVER fires after the next puzzle starts.
// 3. Gameplay Bottom Adaptive Banner (`syncGameplayBanner`) — active puzzle play only; suppressed by Clean Water Pass.
import {
  AdMob,
  AdmobConsentStatus,
  BannerAdPluginEvents,
  BannerAdPosition,
  BannerAdSize,
  InterstitialAdPluginEvents,
  RewardAdPluginEvents,
} from '@capacitor-community/admob';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import {
  ENABLE_FORCED_ADS,
  ENABLE_GAMEPLAY_BANNER,
  INTERSTITIAL_EVERY_N_LEVELS,
  INTERSTITIAL_MIN_LEVEL,
  STORAGE_PREFIX,
} from './brand';
import {
  trackAdCompleted,
  trackAdDismissed,
  trackAdDisplayed,
  trackAdFailed,
  trackAdRequested,
  type TrackedAdPlacement,
} from './analytics';

export type RewardedResult = 'rewarded' | 'dismissed' | 'unavailable';
export type AdPlacement =
  | 'speed-boost'
  | 'continue'
  | 'double-coins'
  | 'booster'
  | 'diesel'
  | 'daily-reward'
  | 'showdown-ticket';

export type InterstitialPlacement = 'post-level';
export type InterstitialResult = 'shown' | 'skipped' | 'unavailable';

/** Official Google Android test App ID (configured in AndroidManifest.xml). */
export const GOOGLE_ANDROID_TEST_APP_ID = 'ca-app-pub-3940256099942544~3347511713';

/** Official Google Android test Rewarded Ad Unit ID for closed-test builds. */
export const GOOGLE_ANDROID_TEST_REWARDED_UNIT_ID = 'ca-app-pub-3940256099942544/5224354917';

/** Official Google Android test Interstitial Ad Unit ID for closed-test builds. */
export const GOOGLE_ANDROID_TEST_INTERSTITIAL_UNIT_ID = 'ca-app-pub-3940256099942544/1033173712';

/** Official Google Android test Anchored Adaptive Banner Ad Unit ID for closed-test builds. */
export const GOOGLE_ANDROID_TEST_BANNER_UNIT_ID = 'ca-app-pub-3940256099942544/9214589741';

/** Official Google iOS test App ID (configured in ios/App/App/Info.plist). */
export const GOOGLE_IOS_TEST_APP_ID = 'ca-app-pub-3940256099942544~1458002511';

/** Official Google iOS test Rewarded Ad Unit ID for TestFlight builds. */
export const GOOGLE_IOS_TEST_REWARDED_UNIT_ID = 'ca-app-pub-3940256099942544/1712485313';

/** Official Google iOS test Interstitial Ad Unit ID for TestFlight builds. */
export const GOOGLE_IOS_TEST_INTERSTITIAL_UNIT_ID = 'ca-app-pub-3940256099942544/4411468910';

/** Official Google iOS test Anchored Adaptive Banner Ad Unit ID for TestFlight builds. */
export const GOOGLE_IOS_TEST_BANNER_UNIT_ID = 'ca-app-pub-3940256099942544/2435281174';

/** Additive localStorage key persisting ad frequency timestamps & first-session start across app restarts. */
export const AD_FREQUENCY_STORAGE_KEY = `${STORAGE_PREFIX}:ad-frequency:v1`;

const ONE_HOUR_MS = 60 * 60_000;

/** Minimum active foreground gameplay gap between two forced interstitials (5 minutes). */
export const MIN_INTERSTITIAL_GAP_MS = 5 * 60_000;

/** Grace window during a brand-new player's first session before any forced interstitial may show (5 minutes). */
export const FIRST_SESSION_AD_GRACE_MS = 5 * 60_000;

/** Grace window after a player-initiated rewarded ad so players never hit back-to-back full-screen ads (2 minutes). */
export const REWARDED_TO_INTERSTITIAL_GRACE_MS = 2 * 60_000;

/** Grace window after returning from OS backgrounding before a forced interstitial may show (60 seconds). */
export const OS_RESUME_INTERSTITIAL_GRACE_MS = 60_000;

/** Default rolling-hour ceiling on forced interstitial ads. */
export const MAX_INTERSTITIALS_PER_HOUR = 4;

/** Maximum time to wait for an unprepared interstitial before failing open to the next level immediately. */
export const INTERSTITIAL_FAIL_OPEN_TIMEOUT_MS = 1_200;

export interface AdFrequencyConfig {
  minLevel: number;
  firstSessionGraceMs: number;
  minLevelsBetween: number;
  minActiveGameplayGapMs: number;
  maxPerRollingHour: number;
  rewardedGraceMs: number;
  osResumeGraceMs: number;
  failOpenLoadTimeoutMs: number;
}

export const DEFAULT_AD_FREQUENCY_CONFIG: Readonly<AdFrequencyConfig> = {
  minLevel: INTERSTITIAL_MIN_LEVEL,
  firstSessionGraceMs: FIRST_SESSION_AD_GRACE_MS,
  minLevelsBetween: INTERSTITIAL_EVERY_N_LEVELS,
  minActiveGameplayGapMs: MIN_INTERSTITIAL_GAP_MS,
  maxPerRollingHour: MAX_INTERSTITIALS_PER_HOUR,
  rewardedGraceMs: REWARDED_TO_INTERSTITIAL_GRACE_MS,
  osResumeGraceMs: OS_RESUME_INTERSTITIAL_GRACE_MS,
  failOpenLoadTimeoutMs: INTERSTITIAL_FAIL_OPEN_TIMEOUT_MS,
};

export interface AdFrequencyState {
  /** Epoch ms when this player's first session started (persisted across restarts). */
  firstSessionStartedAt: number;
  /** Rolling 1-hour history of forced interstitial close timestamps (epoch ms). */
  interstitialTimestamps: number[];
  /** Accumulated active foreground gameplay ms since last forced interstitial (or first session start). */
  activeGameplayMsSinceLastInterstitial: number;
  /** Most recent forced interstitial close timestamp (epoch ms). */
  lastInterstitialClosedAt: number;
  /** Most recent rewarded ad completion/close timestamp (epoch ms). */
  lastRewardedClosedAt: number;
}

export type InterstitialDecisionReason =
  | 'eligible'
  | 'suppressed_entitlement'
  | 'level_failed'
  | 'county_finale'
  | 'roadside_postcard_shown'
  | 'below_min_level'
  | 'first_session_grace'
  | 'level_cadence'
  | 'active_gameplay_cooldown'
  | 'hourly_cap'
  | 'rewarded_grace'
  | 'os_resume_grace';

export interface InterstitialEvaluationInput {
  levelId: number;
  isCustom: boolean;
  hasSupporterPass: boolean;
  levelsSinceInterstitial: number;
  /** True when this level ended in failure/deadlock (never show forced interstitials on failure). */
  levelFailed?: boolean;
  /** True when this level is the County Finale (step 10 / final stop of a county). */
  isCountyFinale?: boolean;
  /** True when an automatic community postcard modal is already scheduled for this level transition. */
  willShowRoadsidePostcard?: boolean;
  /** Optional explicit override for active gameplay ms since last interstitial (defaults to persisted tracker). */
  activeGameplayMs?: number;
  now?: number;
}

export interface InterstitialEvaluation {
  eligible: boolean;
  reason: InterstitialDecisionReason;
  hourlyCount: number;
  activeGameplayMs: number;
}

let activeConfig: AdFrequencyConfig = { ...DEFAULT_AD_FREQUENCY_CONFIG };
let cachedFrequencyState: AdFrequencyState | null = null;
let lastOsResumeAt = 0;
let activeTransitionToken = 1;
let activeAdDisplayCount = 0;

function readPersistedFrequencyState(now = Date.now()): AdFrequencyState {
  if (cachedFrequencyState) return cachedFrequencyState;
  const fallback: AdFrequencyState = {
    firstSessionStartedAt: now,
    interstitialTimestamps: [],
    activeGameplayMsSinceLastInterstitial: 0,
    lastInterstitialClosedAt: 0,
    lastRewardedClosedAt: 0,
  };
  try {
    if (typeof localStorage === 'undefined') {
      cachedFrequencyState = fallback;
      return fallback;
    }
    const raw = localStorage.getItem(AD_FREQUENCY_STORAGE_KEY);
    if (!raw) {
      cachedFrequencyState = fallback;
      writePersistedFrequencyState(fallback);
      return fallback;
    }
    const parsed = JSON.parse(raw) as Partial<AdFrequencyState>;
    const firstSessionStartedAt =
      typeof parsed.firstSessionStartedAt === 'number' && Number.isFinite(parsed.firstSessionStartedAt) && parsed.firstSessionStartedAt > 0
        ? parsed.firstSessionStartedAt
        : now;
    const interstitialTimestamps = Array.isArray(parsed.interstitialTimestamps)
      ? parsed.interstitialTimestamps.filter(
          (ts): ts is number => typeof ts === 'number' && Number.isFinite(ts) && ts > 0 && now - ts <= ONE_HOUR_MS,
        )
      : [];
    const activeGameplayMsSinceLastInterstitial =
      typeof parsed.activeGameplayMsSinceLastInterstitial === 'number' &&
      Number.isFinite(parsed.activeGameplayMsSinceLastInterstitial) &&
      parsed.activeGameplayMsSinceLastInterstitial >= 0
        ? parsed.activeGameplayMsSinceLastInterstitial
        : 0;
    const lastInterstitialClosedAt =
      typeof parsed.lastInterstitialClosedAt === 'number' && Number.isFinite(parsed.lastInterstitialClosedAt) && parsed.lastInterstitialClosedAt >= 0
        ? parsed.lastInterstitialClosedAt
        : interstitialTimestamps[interstitialTimestamps.length - 1] ?? 0;
    const lastRewardedClosedAt =
      typeof parsed.lastRewardedClosedAt === 'number' && Number.isFinite(parsed.lastRewardedClosedAt) && parsed.lastRewardedClosedAt >= 0
        ? parsed.lastRewardedClosedAt
        : 0;

    cachedFrequencyState = {
      firstSessionStartedAt,
      interstitialTimestamps,
      activeGameplayMsSinceLastInterstitial,
      lastInterstitialClosedAt,
      lastRewardedClosedAt,
    };
    return cachedFrequencyState;
  } catch {
    cachedFrequencyState = fallback;
    return fallback;
  }
}

function writePersistedFrequencyState(state: AdFrequencyState): void {
  cachedFrequencyState = state;
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(AD_FREQUENCY_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota/availability errors.
  }
}

/** Updates configurable ad frequency caps at runtime (returns the effective config). */
export function configureAdFrequency(overrides: Partial<AdFrequencyConfig>): AdFrequencyConfig {
  activeConfig = { ...activeConfig, ...overrides };
  return { ...activeConfig };
}

/** Returns the active ad frequency configuration. */
export function getAdFrequencyConfig(): AdFrequencyConfig {
  return { ...activeConfig };
}

/** Ensures the player's first-session start timestamp is recorded (call once on app boot). */
export function ensureFirstSessionStarted(now = Date.now()): AdFrequencyState {
  return readPersistedFrequencyState(now);
}

/** Returns a snapshot of the persisted ad frequency state. */
export function getAdFrequencyState(now = Date.now()): AdFrequencyState {
  const s = readPersistedFrequencyState(now);
  return { ...s, interstitialTimestamps: [...s.interstitialTimestamps] };
}

/**
 * Adds verified active foreground gameplay time (ms) toward the 5-minute active-play interstitial cooldown.
 * Excludes pause menus, OS backgrounding, ad display, and victory animations.
 */
export function recordActiveGameplayMs(deltaMs: number, now = Date.now()): AdFrequencyState {
  const safeDelta = Number.isFinite(deltaMs) && deltaMs > 0 ? Math.round(deltaMs) : 0;
  const current = readPersistedFrequencyState(now);
  if (safeDelta <= 0) return current;
  const next: AdFrequencyState = {
    ...current,
    activeGameplayMsSinceLastInterstitial: current.activeGameplayMsSinceLastInterstitial + safeDelta,
  };
  writePersistedFrequencyState(next);
  return next;
}

/** Records that a forced interstitial was shown and dismissed, resetting active gameplay cooldown and updating rolling hourly count. */
export function recordInterstitialShown(now = Date.now()): AdFrequencyState {
  const current = readPersistedFrequencyState(now);
  const recent = current.interstitialTimestamps.filter((ts) => now - ts < ONE_HOUR_MS && ts <= now);
  recent.push(now);
  const next: AdFrequencyState = {
    ...current,
    interstitialTimestamps: recent,
    activeGameplayMsSinceLastInterstitial: 0,
    lastInterstitialClosedAt: now,
  };
  writePersistedFrequencyState(next);
  return next;
}

/** Records a player-initiated rewarded ad close so forced interstitials respect the rewarded grace window. */
export function recordRewardedClosed(now = Date.now()): AdFrequencyState {
  const current = readPersistedFrequencyState(now);
  const next: AdFrequencyState = {
    ...current,
    lastRewardedClosedAt: now,
  };
  writePersistedFrequencyState(next);
  return next;
}

/**
 * Records an OS app foreground resume. Call ONLY when returning from real OS backgrounding
 * (not when closing an in-app or native ad overlay).
 */
export function recordOsAppResume(now = Date.now()): void {
  lastOsResumeAt = now;
}

/** True while any rewarded or interstitial ad overlay is actively displayed (prevents misclassifying ad return as OS exit). */
export function isAdCurrentlyDisplaying(): boolean {
  return activeAdDisplayCount > 0;
}

/**
 * Issues a fresh monotonic transition token for a post-Continue ad transition.
 * Any earlier in-flight interstitial load immediately becomes stale and will never display.
 */
export function beginAdTransitionToken(): number {
  activeTransitionToken += 1;
  return activeTransitionToken;
}

/**
 * Invalidates all pending/late-loading interstitial transitions when the next puzzle starts or player returns Home.
 * Guarantees a late-loading ad can NEVER pop up after active gameplay has begun.
 */
export function cancelPendingInterstitial(): number {
  activeTransitionToken += 1;
  return activeTransitionToken;
}

/** Resets persisted & in-memory ad frequency state (used on Reset Progress and automated tests). */
export function resetAdFrequencyState(opts?: {
  firstSessionStartedAt?: number;
  activeGameplayMsSinceLastInterstitial?: number;
  interstitialTimestamps?: number[];
  lastInterstitialClosedAt?: number;
  lastRewardedClosedAt?: number;
  lastOsResumeAt?: number;
  resetConfig?: boolean;
}): void {
  if (opts?.resetConfig) {
    activeConfig = { ...DEFAULT_AD_FREQUENCY_CONFIG };
  }
  lastOsResumeAt = opts?.lastOsResumeAt ?? 0;
  activeAdDisplayCount = 0;
  activeTransitionToken += 1;
  if (!opts || (opts.firstSessionStartedAt === undefined && opts.activeGameplayMsSinceLastInterstitial === undefined && opts.interstitialTimestamps === undefined && opts.lastInterstitialClosedAt === undefined && opts.lastRewardedClosedAt === undefined)) {
    cachedFrequencyState = null;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(AD_FREQUENCY_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors.
    }
    return;
  }
  const now = Date.now();
  writePersistedFrequencyState({
    firstSessionStartedAt: opts.firstSessionStartedAt ?? now,
    interstitialTimestamps: opts.interstitialTimestamps ?? [],
    activeGameplayMsSinceLastInterstitial: opts.activeGameplayMsSinceLastInterstitial ?? 0,
    lastInterstitialClosedAt: opts.lastInterstitialClosedAt ?? 0,
    lastRewardedClosedAt: opts.lastRewardedClosedAt ?? 0,
  });
}

function envAdUnit(key: string, fallback: string): { adId: string; isTesting: boolean } {
  const custom = ((import.meta.env?.[key] as string | undefined) ?? '').trim();
  return custom ? { adId: custom, isTesting: false } : { adId: fallback, isTesting: true };
}

function activeAdUnits(): {
  rewarded: { adId: string; isTesting: boolean };
  interstitial: { adId: string; isTesting: boolean };
  banner: { adId: string; isTesting: boolean };
} {
  if (isNativeIos()) {
    return {
      rewarded: envAdUnit('VITE_ADMOB_IOS_REWARDED_ID', GOOGLE_IOS_TEST_REWARDED_UNIT_ID),
      interstitial: envAdUnit('VITE_ADMOB_IOS_INTERSTITIAL_ID', GOOGLE_IOS_TEST_INTERSTITIAL_UNIT_ID),
      banner: envAdUnit('VITE_ADMOB_IOS_BANNER_ID', GOOGLE_IOS_TEST_BANNER_UNIT_ID),
    };
  }
  return {
    rewarded: envAdUnit('VITE_ADMOB_ANDROID_REWARDED_ID', GOOGLE_ANDROID_TEST_REWARDED_UNIT_ID),
    interstitial: envAdUnit('VITE_ADMOB_ANDROID_INTERSTITIAL_ID', GOOGLE_ANDROID_TEST_INTERSTITIAL_UNIT_ID),
    banner: envAdUnit('VITE_ADMOB_ANDROID_BANNER_ID', GOOGLE_ANDROID_TEST_BANNER_UNIT_ID),
  };
}

type RewardedPresenter = (placement: AdPlacement) => Promise<RewardedResult>;
type InterstitialPresenter = (placement: InterstitialPlacement) => Promise<InterstitialResult>;

let presenter: RewardedPresenter | null = null;
let interstitialPresenter: InterstitialPresenter | null = null;
let admobInitPromise: Promise<boolean> | null = null;

let preparedInterstitialAdId: string | null = null;
let interstitialPreparePromise: Promise<string | null> | null = null;

let bannerCreated = false;
let bannerDisplayed = false;
let lastBannerHeightDp = 54;
let bannerSizeListenerPromise: Promise<PluginListenerHandle> | null = null;
let activeBannerHeightCallback: ((heightPx: number) => void) | null = null;
let bannerChain: Promise<void> = Promise.resolve();

export function isNativeAndroid(): boolean {
  return typeof window !== 'undefined' && Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function isNativeIos(): boolean {
  return typeof window !== 'undefined' && Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';
}

export function isNativeMobile(): boolean {
  return isNativeAndroid() || isNativeIos();
}

/** Single entitlement gate for all forced ads (post-level interstitials + gameplay bottom banner). */
export function shouldSuppressForcedAds(hasSupporterPass: boolean): boolean {
  return !ENABLE_FORCED_ADS || hasSupporterPass;
}

/**
 * Evaluates full Project 1 post-Continue interstitial eligibility with an explicit diagnostic reason.
 * Never call between final tile and postcard reveal—ONLY after the player taps `Continue` on Victory.
 */
export function evaluatePostLevelInterstitial(
  opts: InterstitialEvaluationInput,
  configOverride?: Partial<AdFrequencyConfig>,
): InterstitialEvaluation {
  const cfg: AdFrequencyConfig = configOverride ? { ...activeConfig, ...configOverride } : activeConfig;
  const now = opts.now ?? Date.now();
  const state = readPersistedFrequencyState(now);
  const recentHour = state.interstitialTimestamps.filter((ts) => now - ts < ONE_HOUR_MS && ts <= now);
  const activeGameplayMs = opts.activeGameplayMs ?? state.activeGameplayMsSinceLastInterstitial;

  const deny = (reason: InterstitialDecisionReason): InterstitialEvaluation => ({
    eligible: false,
    reason,
    hourlyCount: recentHour.length,
    activeGameplayMs,
  });

  if (shouldSuppressForcedAds(opts.hasSupporterPass)) return deny('suppressed_entitlement');
  if (opts.levelFailed) return deny('level_failed');
  if (opts.isCountyFinale) return deny('county_finale');
  if (opts.willShowRoadsidePostcard) return deny('roadside_postcard_shown');
  if (!opts.isCustom && opts.levelId < cfg.minLevel) return deny('below_min_level');
  if (now - state.firstSessionStartedAt < cfg.firstSessionGraceMs) return deny('first_session_grace');
  if (opts.levelsSinceInterstitial + 1 < cfg.minLevelsBetween) return deny('level_cadence');
  if (activeGameplayMs < cfg.minActiveGameplayGapMs) return deny('active_gameplay_cooldown');
  if (recentHour.length >= cfg.maxPerRollingHour) return deny('hourly_cap');
  if (state.lastRewardedClosedAt > 0 && now - state.lastRewardedClosedAt < cfg.rewardedGraceMs) {
    return deny('rewarded_grace');
  }
  if (lastOsResumeAt > 0 && now - lastOsResumeAt < cfg.osResumeGraceMs) {
    return deny('os_resume_grace');
  }

  return {
    eligible: true,
    reason: 'eligible',
    hourlyCount: recentHour.length,
    activeGameplayMs,
  };
}

/**
 * Boolean convenience wrapper around `evaluatePostLevelInterstitial`.
 */
export function shouldShowPostLevelInterstitial(
  opts: InterstitialEvaluationInput,
  configOverride?: Partial<AdFrequencyConfig>,
): boolean {
  return evaluatePostLevelInterstitial(opts, configOverride).eligible;
}

/**
 * Runs Google UMP consent checks before initializing the Mobile Ads SDK.
 * Safe to call repeatedly; shares a single in-flight initialization promise and retries if an offline attempt fails.
 */
export async function ensureAdMobInitialized(): Promise<boolean> {
  if (!isNativeMobile()) return false;
  if (admobInitPromise) return admobInitPromise;

  admobInitPromise = (async () => {
    let canRequestAds = true;
    try {
      if (isNativeIos()) {
        await AdMob.requestTrackingAuthorization().catch(() => undefined);
      }
      let consentInfo = await AdMob.requestConsentInfo();
      if (consentInfo.isConsentFormAvailable && consentInfo.status === AdmobConsentStatus.REQUIRED) {
        consentInfo = await AdMob.showConsentForm();
      }
      canRequestAds = consentInfo.canRequestAds;
    } catch {
      // UMP may fail when offline or before a consent message is published; proceed to SDK init.
    }

    if (!canRequestAds) {
      admobInitPromise = null;
      return false;
    }

    try {
      const units = activeAdUnits();
      const usingTestIds = units.rewarded.isTesting && units.interstitial.isTesting && units.banner.isTesting;
      await AdMob.initialize({
        initializeForTesting: usingTestIds,
      });
      return true;
    } catch {
      admobInitPromise = null;
      return false;
    }
  })();

  return admobInitPromise;
}

/**
 * Pre-loads the next native interstitial while the player is solving the puzzle,
 * eliminating carrier-latency pop-in after the player taps Continue on Victory.
 */
export async function preloadInterstitial(hasSupporterPass = false): Promise<string | null> {
  if (!isNativeMobile() || shouldSuppressForcedAds(hasSupporterPass)) return null;
  if (preparedInterstitialAdId) return preparedInterstitialAdId;
  if (interstitialPreparePromise) return interstitialPreparePromise;

  interstitialPreparePromise = (async () => {
    const ready = await ensureAdMobInitialized();
    if (!ready) return null;
    try {
      const unit = activeAdUnits().interstitial;
      const loaded = await AdMob.prepareInterstitial({
        adId: unit.adId,
        isTesting: unit.isTesting,
        immersiveMode: true,
      });
      preparedInterstitialAdId = loaded.adUnitId;
      return preparedInterstitialAdId;
    } catch {
      preparedInterstitialAdId = null;
      return null;
    } finally {
      interstitialPreparePromise = null;
    }
  })();

  return interstitialPreparePromise;
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

async function showNativeAndroidInterstitial(
  placement: InterstitialPlacement,
  transitionToken: number,
  timeoutMs: number,
): Promise<InterstitialResult> {
  const ready = await ensureAdMobInitialized();
  if (!ready || transitionToken !== activeTransitionToken) {
    trackAdFailed({
      ad_format: 'interstitial',
      placement,
      reason: transitionToken !== activeTransitionToken ? 'stale_transition' : 'sdk_not_ready',
    });
    return transitionToken !== activeTransitionToken ? 'skipped' : 'unavailable';
  }

  const adId =
    preparedInterstitialAdId ?? (await withTimeout(preloadInterstitial(false), timeoutMs, null));
  if (transitionToken !== activeTransitionToken) {
    trackAdFailed({ ad_format: 'interstitial', placement, reason: 'stale_transition' });
    return 'skipped';
  }
  if (!adId) {
    trackAdFailed({ ad_format: 'interstitial', placement, reason: 'load_timeout_fail_open' });
    return 'unavailable';
  }

  const handles: PluginListenerHandle[] = [];
  let settleClosed: ((res: InterstitialResult) => void) | null = null;
  const closedPromise = new Promise<InterstitialResult>((resolve) => {
    settleClosed = resolve;
  });

  try {
    handles.push(
      await AdMob.addListener(InterstitialAdPluginEvents.Dismissed, () => {
        settleClosed?.('shown');
      }),
    );
    handles.push(
      await AdMob.addListener(InterstitialAdPluginEvents.FailedToShow, () => {
        settleClosed?.('unavailable');
      }),
    );

    if (transitionToken !== activeTransitionToken) {
      trackAdFailed({ ad_format: 'interstitial', placement, reason: 'stale_transition' });
      return 'skipped';
    }

    preparedInterstitialAdId = null;
    activeAdDisplayCount += 1;
    trackAdDisplayed({ ad_format: 'interstitial', placement });
    await AdMob.showInterstitial({ adId });
    const outcome = await withTimeout(closedPromise, 60_000, 'shown');
    if (outcome === 'shown') {
      trackAdDismissed({ ad_format: 'interstitial', placement });
    } else {
      trackAdFailed({ ad_format: 'interstitial', placement, reason: 'failed_to_show' });
    }
    return outcome;
  } catch {
    preparedInterstitialAdId = null;
    trackAdFailed({ ad_format: 'interstitial', placement, reason: 'show_exception' });
    return 'unavailable';
  } finally {
    activeAdDisplayCount = Math.max(0, activeAdDisplayCount - 1);
    await Promise.all(handles.map((handle) => handle.remove().catch(() => undefined)));
    void preloadInterstitial(false);
  }
}

async function showNativeAndroidRewarded(placement: AdPlacement): Promise<RewardedResult> {
  const ready = await ensureAdMobInitialized();
  if (!ready) {
    trackAdFailed({ ad_format: 'rewarded', placement, reason: 'sdk_not_ready' });
    return 'unavailable';
  }

  const handles: PluginListenerHandle[] = [];
  let earnedReward = false;
  let dismissedBeforeReward = false;

  try {
    handles.push(
      await AdMob.addListener(RewardAdPluginEvents.Rewarded, () => {
        earnedReward = true;
      }),
    );
    handles.push(
      await AdMob.addListener(RewardAdPluginEvents.Dismissed, () => {
        if (!earnedReward) dismissedBeforeReward = true;
      }),
    );

    const unit = activeAdUnits().rewarded;
    const loaded = await AdMob.prepareRewardVideoAd({
      adId: unit.adId,
      isTesting: unit.isTesting,
      immersiveMode: true,
    });

    try {
      activeAdDisplayCount += 1;
      trackAdDisplayed({ ad_format: 'rewarded', placement });
      await AdMob.showRewardVideoAd({ adId: loaded.adUnitId });
      trackAdDismissed({ ad_format: 'rewarded', placement, rewarded: true });
      return 'rewarded';
    } catch (showError) {
      if (earnedReward) {
        trackAdDismissed({ ad_format: 'rewarded', placement, rewarded: true });
        return 'rewarded';
      }
      const code =
        showError && typeof showError === 'object' && 'code' in showError
          ? String((showError as { code?: unknown }).code)
          : '';
      if (dismissedBeforeReward || code === 'REWARDED_AD_CANCELLED') {
        trackAdDismissed({ ad_format: 'rewarded', placement, rewarded: false });
        return 'dismissed';
      }
      trackAdFailed({ ad_format: 'rewarded', placement, reason: code || 'show_error' });
      return 'unavailable';
    } finally {
      activeAdDisplayCount = Math.max(0, activeAdDisplayCount - 1);
    }
  } catch {
    if (earnedReward) {
      trackAdDismissed({ ad_format: 'rewarded', placement, rewarded: true });
      return 'rewarded';
    }
    trackAdFailed({ ad_format: 'rewarded', placement, reason: 'prepare_error' });
    return 'unavailable';
  } finally {
    await Promise.all(handles.map((handle) => handle.remove().catch(() => undefined)));
  }
}

export function registerAdPresenter(next: RewardedPresenter | null): void {
  presenter = next;
}

export function registerInterstitialPresenter(next: InterstitialPresenter | null): void {
  interstitialPresenter = next;
}

function toTrackedAdPlacement(placement: AdPlacement): TrackedAdPlacement {
  switch (placement) {
    case 'continue':
      return 'rescue';
    case 'speed-boost':
      return 'speed';
    case 'double-coins':
      return 'double_coins';
    case 'diesel':
      return 'diesel';
    case 'booster':
      return 'booster';
    case 'daily-reward':
      return 'daily_reward';
    case 'showdown-ticket':
      return 'showdown_ticket';
  }
}

export async function showRewarded(placement: AdPlacement): Promise<RewardedResult> {
  trackAdRequested({ ad_format: 'rewarded', placement });
  let result: RewardedResult;
  if (isNativeMobile()) {
    result = await showNativeAndroidRewarded(placement);
  } else if (presenter) {
    activeAdDisplayCount += 1;
    trackAdDisplayed({ ad_format: 'rewarded', placement });
    try {
      result = await presenter(placement);
    } catch {
      result = 'unavailable';
    } finally {
      activeAdDisplayCount = Math.max(0, activeAdDisplayCount - 1);
    }
    if (result === 'unavailable') {
      trackAdFailed({ ad_format: 'rewarded', placement, reason: 'presenter_unavailable' });
    } else {
      trackAdDismissed({ ad_format: 'rewarded', placement, rewarded: result === 'rewarded' });
    }
  } else {
    trackAdFailed({ ad_format: 'rewarded', placement, reason: 'no_presenter' });
    result = 'unavailable';
  }

  if (result === 'rewarded' || result === 'dismissed') {
    recordRewardedClosed(Date.now());
  }
  if (result === 'rewarded') {
    trackAdCompleted(toTrackedAdPlacement(placement));
  }
  return result;
}

export async function showInterstitial(
  placement: InterstitialPlacement = 'post-level',
  opts?: {
    hasSupporterPass?: boolean;
    force?: boolean;
    transitionToken?: number;
    timeoutMs?: number;
    now?: number;
  },
): Promise<InterstitialResult> {
  if (!opts?.force && shouldSuppressForcedAds(Boolean(opts?.hasSupporterPass))) {
    return 'skipped';
  }
  const token = opts?.transitionToken ?? activeTransitionToken;
  if (token !== activeTransitionToken) {
    trackAdFailed({ ad_format: 'interstitial', placement, reason: 'stale_transition' });
    return 'skipped';
  }

  const timeoutMs = opts?.timeoutMs ?? activeConfig.failOpenLoadTimeoutMs;
  trackAdRequested({ ad_format: 'interstitial', placement });

  let result: InterstitialResult;
  if (isNativeMobile()) {
    result = await showNativeAndroidInterstitial(placement, token, timeoutMs);
  } else if (interstitialPresenter) {
    activeAdDisplayCount += 1;
    trackAdDisplayed({ ad_format: 'interstitial', placement });
    try {
      const outcome = await withTimeout(
        interstitialPresenter(placement).catch(() => 'unavailable' as InterstitialResult),
        Math.max(timeoutMs, 15_000),
        'unavailable' as InterstitialResult,
      );
      if (token !== activeTransitionToken) {
        trackAdFailed({ ad_format: 'interstitial', placement, reason: 'stale_transition' });
        result = 'skipped';
      } else {
        result = outcome;
      }
    } finally {
      activeAdDisplayCount = Math.max(0, activeAdDisplayCount - 1);
    }
    if (result === 'shown') {
      trackAdDismissed({ ad_format: 'interstitial', placement });
    } else if (result === 'unavailable') {
      trackAdFailed({ ad_format: 'interstitial', placement, reason: 'presenter_unavailable' });
    }
  } else {
    trackAdFailed({ ad_format: 'interstitial', placement, reason: 'no_presenter' });
    result = 'unavailable';
  }

  if (result === 'shown') {
    recordInterstitialShown(opts?.now ?? Date.now());
    trackAdCompleted('interstitial');
  }
  return result;
}

/**
 * Shows or hides the bottom anchored adaptive banner during active puzzle play.
 * Calls are serialized so rapid overlay/navigation changes never race `showBanner` and `hideBanner`.
 */
export function syncGameplayBanner(opts: {
  visible: boolean;
  hasSupporterPass: boolean;
  onHeightChange?: (heightPx: number) => void;
}): Promise<void> {
  const shouldShow = opts.visible && ENABLE_GAMEPLAY_BANNER && !shouldSuppressForcedAds(opts.hasSupporterPass);
  activeBannerHeightCallback = opts.onHeightChange ?? null;

  if (!isNativeMobile()) {
    opts.onHeightChange?.(shouldShow ? 52 : 0);
    return Promise.resolve();
  }

  bannerChain = bannerChain
    .then(async () => {
      if (shouldSuppressForcedAds(opts.hasSupporterPass) || !ENABLE_GAMEPLAY_BANNER) {
        if (bannerCreated) {
          await AdMob.removeBanner().catch(() => undefined);
          bannerCreated = false;
          bannerDisplayed = false;
        }
        activeBannerHeightCallback?.(0);
        return;
      }

      if (!shouldShow) {
        if (bannerCreated && bannerDisplayed) {
          await AdMob.hideBanner().catch(() => undefined);
          bannerDisplayed = false;
        }
        activeBannerHeightCallback?.(0);
        return;
      }

      const ready = await ensureAdMobInitialized();
      if (!ready) {
        activeBannerHeightCallback?.(0);
        return;
      }

      if (!bannerSizeListenerPromise) {
        bannerSizeListenerPromise = AdMob.addListener(BannerAdPluginEvents.SizeChanged, (info) => {
          if (info && info.height > 0) {
            lastBannerHeightDp = Math.ceil(info.height);
            if (bannerDisplayed) {
              activeBannerHeightCallback?.(lastBannerHeightDp);
            }
          }
        });
      }

      if (!bannerCreated) {
        try {
          const adaptive = await AdMob.getAdaptiveBannerSize().catch(() => null);
          if (adaptive && adaptive.height > 0) {
            lastBannerHeightDp = Math.ceil(adaptive.height);
          }
          const bannerUnit = activeAdUnits().banner;
          await AdMob.showBanner({
            adId: bannerUnit.adId,
            adSize: BannerAdSize.ADAPTIVE_BANNER,
            position: BannerAdPosition.BOTTOM_CENTER,
            margin: 0,
            isTesting: bannerUnit.isTesting,
          });
          bannerCreated = true;
          bannerDisplayed = true;
          activeBannerHeightCallback?.(lastBannerHeightDp);
        } catch {
          activeBannerHeightCallback?.(0);
        }
      } else if (!bannerDisplayed) {
        try {
          await AdMob.resumeBanner();
          bannerDisplayed = true;
          activeBannerHeightCallback?.(lastBannerHeightDp);
        } catch {
          activeBannerHeightCallback?.(0);
        }
      } else {
        activeBannerHeightCallback?.(lastBannerHeightDp);
      }
    })
    .catch(() => undefined);

  return bannerChain;
}
