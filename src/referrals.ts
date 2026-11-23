/*
 * Verified Neighbor Referrals ("Invite a Neighbor").
 *
 * Fairness & Play Store contest compliance:
 * - Sharing or inviting NEVER grants Pop Cans (XP) and never affects Monthly or End-of-Year Prize Boards.
 * - Both neighbors earn +75 Coins ONLY after the invited neighbor clears Level 3 (REFERRAL_REQUIRED_CLEARS).
 * - Syncs with Supabase RPCs when configured, while gracefully running offline/locally when unconfigured.
 */
import {
  activeInviteCode,
  normalizeInviteCode,
  REFERRAL_REQUIRED_CLEARS,
  type Progress,
} from './progress';
import { getSupabase, supabaseConfigured, withTimeout } from './supabase';

/**
 * Extracts `?invite=CODE` or `?referrer=invite_CODE` from the page URL when a web player
 * opens a shared link, then strips the query param cleanly so reloads don't re-prompt.
 */
export function consumeUrlInviteCode(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const url = new URL(window.location.href);
    let found = url.searchParams.get('invite') ?? '';
    if (!found) {
      const ref = url.searchParams.get('referrer') ?? '';
      if (ref.toLowerCase().startsWith('invite_')) {
        found = ref.slice('invite_'.length);
      }
    }
    const clean = normalizeInviteCode(found);
    if (!clean || clean.length < 3 || clean.length > 20 || !/^[A-Z0-9_-]+$/.test(clean)) {
      return null;
    }
    url.searchParams.delete('invite');
    url.searchParams.delete('referrer');
    window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    return clean;
  } catch {
    return null;
  }
}

async function ensureAnonymousSession() {
  const sb = await getSupabase();
  const { data: sessionData } = await sb.auth.getSession();
  if (sessionData.session?.user) return sb;
  await sb.auth.signInAnonymously();
  return sb;
}

export interface ReferralSyncOutcome {
  verifiedReferralIds: string[];
}

/**
 * Syncs this player's shareable Neighbor Code(s), submits any linked `referredByCode` with their
 * current campaign clear count (verifying once cleared >= 3), and fetches verified referral IDs
 * where friends entered this player's code and cleared Level 3.
 */
export async function syncNeighborReferrals(progress: Progress): Promise<ReferralSyncOutcome> {
  if (!supabaseConfigured) {
    return { verifiedReferralIds: [] };
  }
  try {
    const sb = await ensureAnonymousSession();

    const codesToRegister = new Set<string>([normalizeInviteCode(progress.inviteCode)]);
    const handleCode = normalizeInviteCode(activeInviteCode(progress));
    if (handleCode) codesToRegister.add(handleCode);

    for (const code of codesToRegister) {
      if (code.length >= 3 && code.length <= 20) {
        await withTimeout(sb.rpc('register_invite_code', { p_code: code }), 8000).catch(() => undefined);
      }
    }

    if (progress.referredByCode) {
      await withTimeout(
        sb.rpc('claim_neighbor_invite', {
          p_code: normalizeInviteCode(progress.referredByCode),
          p_cleared_count: progress.cleared.length,
        }),
        8000,
      ).catch(() => undefined);
    }

    if (progress.cleared.length >= 0) {
      const { data, error } = await withTimeout(sb.rpc('my_verified_referrals'), 8000);
      if (!error && Array.isArray(data)) {
        const ids = (data as Array<{ id?: string }>)
          .map((row) => (typeof row?.id === 'string' ? row.id : ''))
          .filter((id) => id.length > 0);
        return { verifiedReferralIds: ids };
      }
    }
  } catch {
    // Offline or RPC not yet migrated — safe no-op; local progress stays intact.
  }
  return { verifiedReferralIds: [] };
}

export function referralStatusLine(progress: Progress): string {
  if (!progress.referredByCode) {
    return `Enter a neighbor's code & clear Level ${REFERRAL_REQUIRED_CLEARS} so you both get +75 Coins!`;
  }
  if (progress.referredRewardClaimed || progress.cleared.length >= REFERRAL_REQUIRED_CLEARS) {
    return `Neighbor Code ${progress.referredByCode} verified — +75 Coins unlocked!`;
  }
  const left = Math.max(1, REFERRAL_REQUIRED_CLEARS - progress.cleared.length);
  return `Linked to ${progress.referredByCode} · Clear ${left} more level${left === 1 ? '' : 's'} to unlock +75 Coins!`;
}
