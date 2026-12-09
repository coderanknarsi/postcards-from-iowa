/*
 * Neighbor Thanks ("Send Thanks ♥") store & Supabase RPC helper.
 *
 * Prevents duplicate thanks per device per photo via an additive localStorage key
 * and falls back gracefully to optimistic local counts when offline or in local dev.
 */
import { STORAGE_PREFIX } from './brand';
import { getSupabase, supabaseConfigured, withTimeout } from './supabase';

const THANKS_STORAGE_KEY = `${STORAGE_PREFIX}:neighbor-thanks:v1`;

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
      const { data, error } = await withTimeout(
        supabase.rpc('increment_neighbor_thanks', {
          p_target_kind: targetKind,
          p_target_key: targetKey,
        }),
        8000,
      );
      if (!error && typeof data === 'number' && Number.isFinite(data) && data > 0) {
        const synced = Math.max(optimistic, Math.floor(data));
        const latest = readState();
        latest.counts[localKey] = synced;
        writeState(latest);
        return { thanked: true, count: synced, alreadyThanked: false };
      }
    } catch {
      // Offline or migration not yet pushed: keep optimistic local count cleanly.
    }
  }

  return { thanked: true, count: optimistic, alreadyThanked: false };
}
