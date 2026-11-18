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
