/*
 * Server-Authoritative Meta-Reward Claim Sync (Gameplay Project 9).
 *
 * Bridges local idempotent claim keys (`src/metaProgression.ts`) with the additive Supabase
 * `public.player_meta_reward_claims` table and `public.claim_meta_reward` /
 * `public.list_my_meta_reward_claims` RPCs so signed-in players cannot double-claim Daily Mail,
 * Daily Missions, or Weekly Road Trip rewards across reinstalls or multiple devices.
 *
 * Fails open gracefully for zero-login guest devices or offline sessions while strictly honoring
 * `alreadyClaimed: true` whenever the server reports a duplicate claim.
 */
import { STORAGE_PREFIX } from './brand';
import type { MetaClaimDescriptor } from './metaProgression';
import { getAuthenticatedUserId, getSupabase, supabaseConfigured, withTimeout } from './supabase';

const CONFIRMED_SERVER_CLAIMS_KEY = `${STORAGE_PREFIX}:meta-server-confirmed-claims:v1`;
const MAX_CONFIRMED_KEYS = 240;

export interface ServerMetaClaimOutcome {
  checkedServer: boolean;
  serverConfirmed: boolean;
  allowed: boolean;
  alreadyClaimed: boolean;
  reason?: string;
}

export interface ServerMetaClaimRecord {
  claimKey: string;
  category: string;
  periodKey: string;
}

export function readConfirmedServerMetaClaimKeys(): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = JSON.parse(localStorage.getItem(CONFIRMED_SERVER_CLAIMS_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((k): k is string => typeof k === 'string' && k.length > 0) : [];
  } catch {
    return [];
  }
}

export function recordConfirmedServerMetaClaimKeys(keys: ReadonlyArray<string>): void {
  const clean = keys.map((k) => k.trim()).filter((k) => k.length > 0);
  if (clean.length === 0) return;
  try {
    if (typeof localStorage === 'undefined') return;
    const merged = Array.from(new Set([...readConfirmedServerMetaClaimKeys(), ...clean])).slice(-MAX_CONFIRMED_KEYS);
    localStorage.setItem(CONFIRMED_SERVER_CLAIMS_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage errors.
  }
}

export function clearConfirmedServerMetaClaimKeys(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(CONFIRMED_SERVER_CLAIMS_KEY);
    }
  } catch {
    // Ignore.
  }
}

/**
 * Attempts to register a meta reward claim server-side for authenticated players.
 * - Offline / guest / unconfigured / unmigrated Supabase -> `{ checkedServer: false, serverConfirmed: false, allowed: true, alreadyClaimed: false }`.
 * - Authenticated & first claim -> `{ checkedServer: true, serverConfirmed: true, allowed: true, alreadyClaimed: false }`.
 * - Authenticated & already claimed on another device/install -> `{ checkedServer: true, serverConfirmed: true, allowed: false, alreadyClaimed: true }`.
 */
export async function syncMetaRewardClaimToServer(
  descriptor: MetaClaimDescriptor,
): Promise<ServerMetaClaimOutcome> {
  if (!supabaseConfigured) {
    return { checkedServer: false, serverConfirmed: false, allowed: true, alreadyClaimed: false, reason: 'unconfigured' };
  }
  try {
    const uid = await getAuthenticatedUserId(4000);
    if (!uid) {
      return { checkedServer: false, serverConfirmed: false, allowed: true, alreadyClaimed: false, reason: 'guest' };
    }
    const supabase = await getSupabase();

    const rpcRes = await withTimeout(
      supabase.rpc('claim_meta_reward', {
        p_claim_key: descriptor.claimKey,
        p_claim_category: descriptor.category,
        p_period_key: descriptor.periodKey,
        p_coins: descriptor.payout.coins,
        p_boosters: descriptor.payout.boosters,
        p_diesel: descriptor.payout.sweetCorn,
        p_stamp_id: descriptor.payout.stampId ?? null,
      }),
      6000,
    );

    if (rpcRes.error) {
      // Fail open on transient network/missing-migration errors; keep claim strictly local (serverConfirmed: false).
      return {
        checkedServer: false,
        serverConfirmed: false,
        allowed: true,
        alreadyClaimed: false,
        reason: rpcRes.error.message,
      };
    }

    const row = (rpcRes.data ?? {}) as {
      claimed?: boolean;
      alreadyClaimed?: boolean;
      reason?: string;
    };
    if (row.alreadyClaimed) {
      recordConfirmedServerMetaClaimKeys([descriptor.claimKey]);
      return { checkedServer: true, serverConfirmed: true, allowed: false, alreadyClaimed: true, reason: 'already_claimed' };
    }
    if (row.claimed === false) {
      return {
        checkedServer: true,
        serverConfirmed: false,
        allowed: false,
        alreadyClaimed: false,
        reason: row.reason ?? 'rejected',
      };
    }
    recordConfirmedServerMetaClaimKeys([descriptor.claimKey]);
    return { checkedServer: true, serverConfirmed: true, allowed: true, alreadyClaimed: false };
  } catch {
    return { checkedServer: false, serverConfirmed: false, allowed: true, alreadyClaimed: false, reason: 'offline' };
  }
}

/**
 * Fetches recent server-recorded meta reward claims for the authenticated user so a reinstalled
 * or secondary device immediately hydrates already-claimed Daily Mail / Mission / Weekly keys.
 */
export async function fetchMyServerMetaClaims(): Promise<ServerMetaClaimRecord[]> {
  if (!supabaseConfigured) return [];
  try {
    const uid = await getAuthenticatedUserId(4000);
    if (!uid) return [];
    const supabase = await getSupabase();

    const rpcRes = await withTimeout(supabase.rpc('list_my_meta_reward_claims', {}), 6000);
    if (rpcRes.error || !Array.isArray(rpcRes.data)) return [];

    const records = (rpcRes.data as Array<Record<string, unknown>>)
      .filter((r) => typeof r.claim_key === 'string' && typeof r.claim_category === 'string')
      .map((r) => ({
        claimKey: String(r.claim_key),
        category: String(r.claim_category),
        periodKey: String(r.period_key ?? ''),
      }));
    if (records.length > 0) {
      recordConfirmedServerMetaClaimKeys(records.map((r) => r.claimKey));
    }
    return records;
  } catch {
    return [];
  }
}
