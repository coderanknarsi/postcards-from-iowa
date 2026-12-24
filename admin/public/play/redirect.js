/* Smart /play redirect for Postcards from the Midwest.
 * Loaded externally to comply with the site's strict `script-src 'self'` CSP.
 * Fill in IOS_STORE_URL and ANDROID_STORE_URL as soon as store listings go live.
 */
(function () {
  'use strict';

  const IOS_STORE_URL = '';
  const ANDROID_STORE_URL = '';
  const FALLBACK_URL = 'https://postcardsfromthemidwest.com/#get-the-game';

  function appendRef(targetUrl, refValue) {
    if (!targetUrl) return '';
    try {
      const parsed = new URL(targetUrl);
      if (refValue && !parsed.searchParams.has('ref')) {
        parsed.searchParams.set('ref', refValue);
      }
      return parsed.toString();
    } catch {
      return targetUrl;
    }
  }

  function detectPlatform() {
    const ua = navigator.userAgent || '';
    const platform = navigator.platform || '';
    const maxTouchPoints = typeof navigator.maxTouchPoints === 'number' ? navigator.maxTouchPoints : 0;

    if (/android/i.test(ua)) return 'android';
    const isClassicIOS = /iPhone|iPad|iPod/i.test(ua);
    const isIPadOS = platform === 'MacIntel' && maxTouchPoints > 1;
    if (isClassicIOS || isIPadOS) return 'ios';
    return 'desktop';
  }

  const currentParams = new URLSearchParams(window.location.search);
  const rawRef = (currentParams.get('ref') || '').trim();
  const platform = detectPlatform();

  const iosHref = appendRef(IOS_STORE_URL || FALLBACK_URL, rawRef);
  const androidHref = appendRef(ANDROID_STORE_URL || FALLBACK_URL, rawRef);
  const fallbackHref = appendRef(FALLBACK_URL, rawRef);

  if (platform === 'ios') {
    window.location.replace(iosHref);
    return;
  }

  if (platform === 'android') {
    window.location.replace(androidHref);
    return;
  }

  // Desktop: populate the cozy landing card buttons and show referral note if present.
  const iosBtn = document.getElementById('play-ios-btn');
  const androidBtn = document.getElementById('play-android-btn');
  const fallbackLink = document.getElementById('play-fallback-link');
  const statusEl = document.getElementById('play-status');
  const refBadge = document.getElementById('play-ref-badge');

  if (iosBtn) {
    iosBtn.setAttribute('href', iosHref);
    if (!IOS_STORE_URL) {
      iosBtn.textContent = 'iOS Early Access';
    }
  }
  if (androidBtn) {
    androidBtn.setAttribute('href', androidHref);
    if (!ANDROID_STORE_URL) {
      androidBtn.textContent = 'Android Early Access';
    }
  }
  if (fallbackLink) {
    fallbackLink.setAttribute('href', fallbackHref);
  }
  if (statusEl) {
    statusEl.textContent =
      IOS_STORE_URL || ANDROID_STORE_URL
        ? 'Pick your device below to download Postcards from the Midwest.'
        : 'Launching soon on iOS & Android — join the Early Access list for launch day!';
  }
  if (refBadge && rawRef) {
    refBadge.textContent = 'Neighbor invite: ' + rawRef;
    refBadge.hidden = false;
  }
})();
