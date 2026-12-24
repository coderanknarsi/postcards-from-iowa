/*
 * Neighbor Thanks ("Send Thanks ♥") store & Supabase RPC helper.
 *
 * Prevents duplicate thanks per device per photo via an additive localStorage key
 * and falls back gracefully to optimistic local counts when offline or in local dev.
 */
import { STORAGE_PREFIX } from './brand';
import { getSupabase, supabaseConfigured, withTimeout } from './supabase';

const THANKS_STORAGE_KEY = `${STORAGE_PREFIX}:neighbor-thanks:v1`;
export const THANKS_ACTOR_STORAGE_KEY = `${STORAGE_PREFIX}:thanks-actor:v1`;

function thanksActorKey(): string {
  try {
    const existing = localStorage.getItem(THANKS_ACTOR_STORAGE_KEY);
    if (existing && existing.length >= 8) return existing;
    const raw =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? `dev_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`
        : `dev_${Math.random().toString(36).slice(2, 14)}${Date.now().toString(36)}`;
    localStorage.setItem(THANKS_ACTOR_STORAGE_KEY, raw);
    return raw;
  } catch {
    return 'dev_anonymous_neighbor';
  }
}

function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

/** Extracts the public first name from a postcard credit like "Sarah from Decorah" -> "Sarah". */
export function neighborDisplayName(credit?: string): string {
  const clean = (credit ?? '').trim();
  if (!clean) return 'this neighbor';
  const beforeFrom = clean.split(/\s+from\s+/i)[0]?.trim() || clean;
  if (/^an?\s+/i.test(beforeFrom)) return 'this neighbor';
  return beforeFrom;
}

/** Warm feedback string after sending thanks, e.g. "You're the 15th neighbor to thank Sarah!". */
export function formatThanksFeedback(count: number, credit?: string): string {
  const safeCount = Math.max(1, Math.floor(count || 1));
  const who = neighborDisplayName(credit);
  if (safeCount === 1) {
    return who === 'this neighbor'
      ? "You're the 1st neighbor to send thanks!"
      : `You're the 1st neighbor to thank ${who}!`;
  }
  return who === 'this neighbor'
    ? `You're the ${ordinal(safeCount)} neighbor to send thanks!`
    : `You're the ${ordinal(safeCount)} neighbor to thank ${who}!`;
}

interface StoredThanksState {
  thankedKeys: string[];
  counts: Record<string, number>;
}

function readState(): StoredThanksState {
  try {
    const raw = JSON.parse(localStorage.getItem(THANKS_STORAGE_KEY) ?? 'null');
    if (!raw || typeof raw !== 'object') return { thankedKeys: [], counts: {} };
    const thankedKeys = Array.isArray(raw.thankedKeys)
      ? raw.thankedKeys.filter((k: unknown): k is string => typeof k === 'string')
      : [];
    const counts: Record<string, number> = {};
    if (raw.counts && typeof raw.counts === 'object') {
      for (const [k, v] of Object.entries(raw.counts)) {
        if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
          counts[k] = Math.floor(v);
        }
      }
    }
    return { thankedKeys, counts };
  } catch {
    return { thankedKeys: [], counts: {} };
  }
}

function writeState(state: StoredThanksState): void {
  try {
    localStorage.setItem(
      THANKS_STORAGE_KEY,
      JSON.stringify({
        thankedKeys: state.thankedKeys.slice(-500),
        counts: state.counts,
      }),
    );
  } catch {
    // Ignore quota/storage errors.
  }
}

export function hasThankedPhoto(localKey: string): boolean {
  if (!localKey) return false;
  return readState().thankedKeys.includes(localKey);
}

export function resolvedThanksCount(localKey: string, serverCount = 0): number {
  const safeServer = Math.max(0, Math.floor(serverCount || 0));
  if (!localKey) return safeServer;
  const state = readState();
  const localCount = state.counts[localKey] ?? 0;
  const minIfThanked = state.thankedKeys.includes(localKey) ? Math.max(1, localCount) : localCount;
  return Math.max(safeServer, minIfThanked);
}

export async function sendNeighborThanks(opts: {
  targetKind: 'community_photo' | 'featured_puzzle';
  targetKey: string;
  localKey: string;
  currentCount?: number;
}): Promise<{ thanked: boolean; count: number; alreadyThanked: boolean }> {
  const { targetKind, targetKey, localKey } = opts;
  const state = readState();
  const current = resolvedThanksCount(localKey, opts.currentCount ?? 0);

  if (state.thankedKeys.includes(localKey)) {
    return { thanked: true, count: current, alreadyThanked: true };
  }

  const optimistic = current + 1;
  const nextState: StoredThanksState = {
    thankedKeys: [...state.thankedKeys, localKey],
    counts: { ...state.counts, [localKey]: optimistic },
  };
  writeState(nextState);

  if (supabaseConfigured && targetKey) {
    try {
      const supabase = await getSupabase();
      const actorKey = thanksActorKey();
      let res = await withTimeout(
        supabase.rpc('increment_neighbor_thanks', {
          p_target_kind: targetKind,
          p_target_key: targetKey,
          p_actor_key: actorKey,
        }),
        8000,
      );
      if (res.error && /function|argument|signature|schema cache/i.test(res.error.message)) {
        res = await withTimeout(
          supabase.rpc('increment_neighbor_thanks', {
            p_target_kind: targetKind,
            p_target_key: targetKey,
          }),
          8000,
        );
      }
      if (!res.error && typeof res.data === 'number' && Number.isFinite(res.data) && res.data > 0) {
        const synced = Math.max(optimistic, Math.floor(res.data));
        const latest = readState();
        latest.counts[localKey] = synced;
        writeState(latest);
        return { thanked: true, count: synced, alreadyThanked: false };
      }
    } catch {
      // Offline, rate-limited, or migration not yet pushed: keep optimistic local count cleanly.
    }
  }

  return { thanked: true, count: optimistic, alreadyThanked: false };
}
