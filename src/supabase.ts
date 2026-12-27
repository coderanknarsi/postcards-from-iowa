/*
 * Optional Supabase backend (player photo submissions + featured Daily Puzzles). See supabase/README.md.
 *
 * Configured with VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY. Without them the game runs fully offline,
 * and supabase-js is never downloaded (it is loaded with a dynamic import on first use).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { STORAGE_PREFIX } from './brand';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabaseConfigured = Boolean(url && anonKey);

let client: Promise<SupabaseClient> | null = null;

export function getSupabase(): Promise<SupabaseClient> {
  if (!supabaseConfigured) return Promise.reject(new Error('Supabase is not configured.'));
  client ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(url!, anonKey!, {
      // Only the Level Studio signs in; players stay anonymous.
      auth: { persistSession: true, autoRefreshToken: true, storageKey: `${STORAGE_PREFIX}:auth` },
    }),
  );
  return client;
}

interface AuthInitResult {
  userId: string | null;
  error?: string;
}

// Module-level singleton lock so concurrent startup/StrictMode calls never issue duplicate signInAnonymously() requests.
let inFlightAuthPromise: Promise<AuthInitResult> | null = null;

/**
 * Waits for any active anonymous-auth initialization and returns the current authenticated user ID
 * without triggering a new anonymous signup if the player is still a local guest.
 */
export async function getAuthenticatedUserId(timeoutMs = 5000): Promise<string | null> {
  if (!supabaseConfigured) return null;
  try {
    if (inFlightAuthPromise) {
      const pending = await inFlightAuthPromise;
      if (pending.userId) return pending.userId;
    }
    const supabase = await getSupabase();
    const { data } = await withTimeout(supabase.auth.getSession(), timeoutMs);
    return data.session?.user?.id ?? null;
  } catch {
    return null;
  }
}

/**
 * Shared concurrency-safe anonymous authentication initializer.
 * Reuses an existing persisted session when available and coalesces concurrent callers
 * (including React StrictMode double-mounts) onto a single `signInAnonymously()` request.
 */
export async function ensureAuthSession(opts?: {
  timeoutMs?: number;
  throwOnError?: boolean;
}): Promise<string | null> {
  const timeoutMs = opts?.timeoutMs ?? 8000;
  const throwOnError = Boolean(opts?.throwOnError);
  if (!supabaseConfigured) {
    if (throwOnError) throw new Error('Supabase is not configured.');
    return null;
  }

  try {
    const supabase = await getSupabase();
    const { data: existing } = await withTimeout(supabase.auth.getSession(), timeoutMs);
    if (existing.session?.user?.id) {
      return existing.session.user.id;
    }

    if (!inFlightAuthPromise) {
      inFlightAuthPromise = (async (): Promise<AuthInitResult> => {
        try {
          const { data: recheck } = await withTimeout(supabase.auth.getSession(), timeoutMs);
          if (recheck.session?.user?.id) {
            return { userId: recheck.session.user.id };
          }
          const { data, error } = await withTimeout(supabase.auth.signInAnonymously(), timeoutMs);
          if (error || !data.user?.id) {
            return { userId: null, error: error?.message ?? 'Could not create an anonymous session.' };
          }
          return { userId: data.user.id };
        } catch (err) {
          return {
            userId: null,
            error: err instanceof Error ? err.message : 'Could not create an anonymous session.',
          };
        }
      })().finally(() => {
        inFlightAuthPromise = null;
      });
    }

    const result = await inFlightAuthPromise;
    if (!result.userId && throwOnError) {
      throw new Error(result.error ?? 'Could not create an anonymous session.');
    }
    return result.userId;
  } catch (err) {
    if (throwOnError) {
      throw err instanceof Error ? err : new Error('Could not create an anonymous session.');
    }
    return null;
  }
}

export const ensureAnonymousAuth = ensureAuthSession;

export function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',');
  const type = /data:([^;]+)/.exec(header)?.[1] ?? 'image/jpeg';
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  return new Blob([bytes], { type });
}

/** Turns any photo URL (data:, blob:, https:) into a JPEG data URL. */
export async function toDataUrl(src: string): Promise<string> {
  if (src.startsWith('data:')) return src;
  const blob = await (await fetch(src)).blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the photo.'));
    reader.readAsDataURL(blob);
  });
}

/** Rejects if `work` takes longer than `ms` (slow rural connections shouldn't hang the UI). Accepts Supabase query builders. */
export function withTimeout<T>(work: PromiseLike<T>, ms = 8000): Promise<T> {
  return Promise.race([
    Promise.resolve(work),
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error('The network is slow right now.')), ms)),
  ]);
}
