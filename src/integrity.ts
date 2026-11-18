/*
 * Play Integrity & anonymous installation hash helpers.
 *
 * Mirrors src/ads.ts: game code calls requestIntegrityToken() and never imports a Capacitor plugin directly.
 * When wrapped with Capacitor for Google Play, register the native Play Integrity token provider at boot.
 */
import { STORAGE_PREFIX } from './brand';

type IntegrityProvider = (requestHash: string) => Promise<string | null>;

let provider: IntegrityProvider | null = null;

export function registerIntegrityProvider(next: IntegrityProvider | null): void {
  provider = next;
}

export async function requestIntegrityToken(requestHash: string): Promise<string | null> {
  if (provider) {
    try {
      return await provider(requestHash);
    } catch {
      return null;
    }
  }
  return `dev-${requestHash.slice(0, 24)}`;
}

const INSTALL_KEY = `${STORAGE_PREFIX}:install-id`;

/** Random per-install token (no hardware IDs or PII) used only to flag 4+ leaderboard accounts on one device. */
export function getDeviceInstallHash(): string {
  try {
    const existing = localStorage.getItem(INSTALL_KEY);
    if (existing && existing.length >= 16) return existing;
    const bytes = new Uint8Array(12);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
    }
    const token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(INSTALL_KEY, token);
    return token;
  } catch {
    return 'ephemeral-device-id';
  }
}
