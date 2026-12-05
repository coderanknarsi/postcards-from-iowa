// Centralized AdMob service. Game code only talks to this module—never to an ad SDK directly.
//
// Formats supported:
// 1. Optional Rewarded Ads (`showRewarded`) — player-initiated for 1 booster, 2 rescue slots, 1 Honey Jar (`diesel` key), or +8m 2x speed.
//    Never awards Pop Cans or XP (Google Play Contest & AdMob policy).
// 2. Automatic Post-Level Interstitials (`preloadInterstitial` / `showInterstitial`) — preloaded during gameplay and
//    shown at natural level-complete breaks BEFORE returning Home for the reward tally (per AdMob answer/6201350).
// 3. Gameplay Bottom Adaptive Banner (`syncGameplayBanner`) — anchored at bottom during active puzzle play only,
//    with reserved non-overlapping UI space below the booster bar.
//
// Both forced formats (2 & 3) check `shouldSuppressForcedAds(hasSupporterPass)` so the upcoming gameplay-neutral
// Supporter Pass suppresses all forced ads with a single flag.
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
} from './brand';
import { trackAdCompleted, type TrackedAdPlacement } from './analytics';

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

/** Minimum cooldown between two forced interstitials to protect AdMob traffic quality on fast replays. */
export const MIN_INTERSTITIAL_GAP_MS = 45_000;

/** Grace window after a voluntary rewarded ad so players never get hit with back-to-back full-screen ads. */
export const REWARDED_TO_INTERSTITIAL_GRACE_MS = 40_000;

type RewardedPresenter = (placement: AdPlacement) => Promise<RewardedResult>;
type InterstitialPresenter = (placement: InterstitialPlacement) => Promise<InterstitialResult>;

let presenter: RewardedPresenter | null = null;
let interstitialPresenter: InterstitialPresenter | null = null;
let admobInitPromise: Promise<boolean> | null = null;

let preparedInterstitialAdId: string | null = null;
let interstitialPreparePromise: Promise<string | null> | null = null;
let lastInterstitialClosedAt = 0;
let lastRewardedClosedAt = 0;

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
 * Evaluates whether a completed puzzle should automatically transition into a post-level interstitial
 * before returning Home for the reward tally.
 */
export function shouldShowPostLevelInterstitial(opts: {
  levelId: number;
  isCustom: boolean;
  hasSupporterPass: boolean;
  levelsSinceInterstitial: number;
  now?: number;
}): boolean {
  if (shouldSuppressForcedAds(opts.hasSupporterPass)) return false;
  if (!opts.isCustom && opts.levelId < INTERSTITIAL_MIN_LEVEL) return false;
  if (opts.levelsSinceInterstitial + 1 < INTERSTITIAL_EVERY_N_LEVELS) return false;
  const now = opts.now ?? Date.now();
  if (lastInterstitialClosedAt > 0 && now - lastInterstitialClosedAt < MIN_INTERSTITIAL_GAP_MS) return false;
  if (lastRewardedClosedAt > 0 && now - lastRewardedClosedAt < REWARDED_TO_INTERSTITIAL_GRACE_MS) return false;
  return true;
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
 * eliminating carrier-latency pop-in at the end of the level (AdMob answer/6201350).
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
    const timer = window.setTimeout(() => resolve(fallback), ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      () => {
        window.clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

async function showNativeAndroidInterstitial(): Promise<InterstitialResult> {
  const ready = await ensureAdMobInitialized();
  if (!ready) return 'unavailable';

  const adId = preparedInterstitialAdId ?? (await withTimeout(preloadInterstitial(false), 3500, null));
  if (!adId) return 'unavailable';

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

    preparedInterstitialAdId = null;
    await AdMob.showInterstitial({ adId });
    const outcome = await withTimeout(closedPromise, 60_000, 'shown');
    if (outcome === 'shown') {
      lastInterstitialClosedAt = Date.now();
    }
    return outcome;
  } catch {
    preparedInterstitialAdId = null;
    return 'unavailable';
  } finally {
    await Promise.all(handles.map((handle) => handle.remove().catch(() => undefined)));
    void preloadInterstitial(false);
  }
}

async function showNativeAndroidRewarded(): Promise<RewardedResult> {
  const ready = await ensureAdMobInitialized();
  if (!ready) return 'unavailable';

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
      await AdMob.showRewardVideoAd({ adId: loaded.adUnitId });
      return 'rewarded';
    } catch (showError) {
      if (earnedReward) return 'rewarded';
      const code =
        showError && typeof showError === 'object' && 'code' in showError
          ? String((showError as { code?: unknown }).code)
          : '';
      if (dismissedBeforeReward || code === 'REWARDED_AD_CANCELLED') {
        return 'dismissed';
      }
      return 'unavailable';
    }
  } catch {
    return earnedReward ? 'rewarded' : 'unavailable';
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
  const result = isNativeMobile()
    ? await showNativeAndroidRewarded()
    : presenter
      ? await presenter(placement)
      : 'unavailable';
  if (result === 'rewarded') {
    lastRewardedClosedAt = Date.now();
    trackAdCompleted(toTrackedAdPlacement(placement));
  }
  return result;
}

export async function showInterstitial(
  placement: InterstitialPlacement = 'post-level',
  opts?: { hasSupporterPass?: boolean; force?: boolean },
): Promise<InterstitialResult> {
  if (!opts?.force && shouldSuppressForcedAds(Boolean(opts?.hasSupporterPass))) {
    return 'skipped';
  }
  const result = isNativeMobile()
    ? await showNativeAndroidInterstitial()
    : interstitialPresenter
      ? await interstitialPresenter(placement)
      : 'unavailable';
  if (result === 'shown') {
    lastInterstitialClosedAt = Date.now();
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

