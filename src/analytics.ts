/*
 * Lightweight, privacy-safe PostHog telemetry client for the 100-Iowan pilot.
 *
 * Uses PostHog's stateless `/capture/` HTTP endpoint instead of the full browser SDK:
 * - Zero bundle bloat, zero DOM autocapture, zero session recording, zero third-party script injection.
 * - Silent no-op when `VITE_POSTHOG_KEY` is unset (dev/offline builds stay 100% quiet).
 * - Never transmits PII (handles, emails, addresses, captions) and sets `$ip: null` so raw IPs aren't stored.
 * - Rotates the local anonymous `distinct_id` whenever the player uses Settings -> Reset Progress.
 */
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

function randomUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `anon-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

let sessionId = randomUuid();
let cachedDistinctId: string | null = null;

function getDistinctId(): string {
  if (cachedDistinctId) return cachedDistinctId;
  try {
    const existing = localStorage.getItem(DISTINCT_ID_KEY);
    if (existing) {
      cachedDistinctId = existing;
      return existing;
    }
  } catch {
    // Fall through to ephemeral ID when storage is unavailable.
  }
  const fresh = randomUuid();
  cachedDistinctId = fresh;
  try {
    localStorage.setItem(DISTINCT_ID_KEY, fresh);
  } catch {
    // Ignore quota/storage failures.
  }
  return fresh;
}

/** Clears the stored anonymous analytics identifier and rotates the session ID on Reset Progress. */
export function resetAnalyticsIdentity(): void {
  cachedDistinctId = null;
  sessionId = randomUuid();
  try {
    localStorage.removeItem(DISTINCT_ID_KEY);
    localStorage.removeItem(LEGACY_DISTINCT_ID_KEY);
  } catch {
    // Ignore storage errors.
  }
}

/** Fires a single anonymous product-analytics event when `VITE_POSTHOG_KEY` is configured. */
export function trackEvent(event: string, props: AnalyticsProps = {}): void {
  if (!analyticsConfigured || typeof fetch !== 'function') return;
  try {
    const cleaned: Record<string, string | number | boolean | null> = {};
    for (const [key, value] of Object.entries(props)) {
      if (value !== undefined) cleaned[key] = value;
    }
    const payload = {
      api_key: POSTHOG_KEY,
      event,
      distinct_id: getDistinctId(),
      timestamp: new Date().toISOString(),
      properties: {
        ...cleaned,
        $lib: 'midwest-lite',
        $session_id: sessionId,
        $ip: null,
        app_version: APP_VERSION,
        edition: DEFAULT_STATE_CODE,
        platform: Capacitor.getPlatform(),
        native: Capacitor.isNativePlatform(),
      },
    };
    void fetch(`${POSTHOG_HOST}/capture/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Telemetry must never interrupt gameplay.
  }
}
