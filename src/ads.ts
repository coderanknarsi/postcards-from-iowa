// Rewarded-ad service. Game code only ever calls showRewarded(); it never talks to an ad SDK directly.
//
// Today (web/dev builds) a presenter registered by the UI shows an on-screen *test* ad.
// When the game is wrapped with Capacitor, replace the body of showRewarded() with
// @capacitor-community/admob (prepareRewardVideoAd / showRewardVideoAd) after the UMP consent flow.
export type RewardedResult = 'rewarded' | 'dismissed' | 'unavailable';
export type AdPlacement = 'speed-boost' | 'continue' | 'double-coins' | 'booster' | 'diesel';

type Presenter = (placement: AdPlacement) => Promise<RewardedResult>;
let presenter: Presenter | null = null;

export function registerAdPresenter(next: Presenter | null): void {
  presenter = next;
}

export async function showRewarded(placement: AdPlacement): Promise<RewardedResult> {
  if (!presenter) return 'unavailable';
  return presenter(placement);
}
