import { STORAGE_PREFIX } from '../../brand';
import {
  SELF_FUNDED_PRIZES,
  type AnomalyFlag,
  type CandidateProofAudit,
  type LeaderboardEntry,
  type LeaderboardSnapshot,
  type PrizeAward,
  type PrizeAwardStatus,
  type PrizePayoutMethod,
  type SponsorPrize,
} from '../../leaderboard';
import { LEVELS, dailyChallengeLevel } from '../../levels';
import { withTimeout } from '../../supabase';
import { verifyReplayProof, type ReplayProof } from '../../replayProof';
import {
  DAILY_COUNTED_CAP,
  chicagoPeriodKey,
  periodResetInfo,
  type LeaderboardPeriod,
  type LeaderboardScope,
} from '../../xp';
import { getAdminSupabase, isAdminDevSandboxActive } from '../supabaseAdmin';
import { recordSandboxAudit } from './adminAudit';

export interface AdminPrizeAward extends PrizeAward {
  shippingLine1?: string | null;
  shippingLine2?: string | null;
  contactEmail?: string | null;
  contactSocialHandle?: string | null;
  contactPublicityConsent?: boolean;
}

export interface AdminSavePrizeInput {
  periodKind: LeaderboardPeriod;
  periodKey: string;
  sponsorId?: string | null;
  sponsorshipId?: string | null;
  sponsorName: string;
  sponsorTagline: string;
  sponsorUrl?: string;
  title: string;
  description: string;
  arvUsd: number;
  imageUrl?: string;
  rulesUrl?: string;
}

interface SandboxPrizeStore {
  prizes: SponsorPrize[];
  awards: AdminPrizeAward[];
  flags: AnomalyFlag[];
}

const SANDBOX_PRIZE_KEY = `${STORAGE_PREFIX}:admin-sandbox-prizes:v1`;

function defaultSandboxPrizes(): SandboxPrizeStore {
  return {
    prizes: [
      {
        id: 'sandbox-prize-week',
        periodKind: 'week',
        periodKey: chicagoPeriodKey('week'),
        sponsorId: 'sp-heartland-creamery',
        sponsorshipId: 'fl-week-presenter',
        sponsorName: 'Heartland Farm & Creamery',
        sponsorTagline: 'Small-batch cheese curds & sweet corn ice cream in Winneshiek County',
        sponsorUrl: 'https://heartlandcreamery-iowa-demo.example/visit',
        title: 'Iowa Sweet Corn & Cheese Curd Box',
        description: 'Assorted creamery cheddar curds, honey butter & ceramic barn mug.',
        arvUsd: 45,
        bannerImpressions: 181,
        bannerTaps: 16,
      },
      {
        id: 'sandbox-prize-month',
        periodKind: 'month',
        periodKey: chicagoPeriodKey('month'),
        sponsorId: 'sp-prairie-heritage',
        sponsorshipId: 'fl-month-presenter',
        sponsorName: 'Prairie Heritage Goods',
        sponsorTagline: 'Handcrafted cedar barn quilts & Iowa pantry baskets',
        sponsorUrl: 'https://prairieheritage-iowa-demo.example/quilts',
        title: 'Hand-Painted Barn Quilt & State Fair Basket',
        description: '2x2ft cedar barn quilt plaque plus artisan Iowa jam, popcorn & roast coffee.',
        arvUsd: 150,
        bannerImpressions: 420,
        bannerTaps: 38,
      },
    ],
    awards: [
      {
        id: 'sandbox-award-1',
        periodKind: 'week',
        periodKey: '2026-03-23',
        playerId: 'sandbox-player-1',
        playerHandle: 'BarnQuiltBeth',
        homeCounty: 'Madison County',
        rankFinished: 1,
        countedXp: 2840,
        status: 'claimed',
        prizeTitle: 'Iowa Sweet Corn & Cheese Curd Box',
        sponsorName: 'Heartland Farm & Creamery',
        arvUsd: 45,
        claimedAt: '2026-03-31T15:12:00Z',
        recipientName: 'Beth Demo Neighbor',
        recipientEmail: 'beth@iowa-sandbox.example',
        shippingLine1: '104 W Court Ave',
        shippingLine2: 'Apt 2B',
        shippingCity: 'Winterset',
        shippingState: 'IA',
        shippingZip: '50273',
        showcaseOk: true,
        payoutMethod: 'venmo',
        payoutHandle: '@BarnQuiltBeth',
        socialHandle: '@beth_in_winterset',
        sharePledge: true,
        contactEmail: 'beth@iowa-sandbox.example',
        contactSocialHandle: '@beth_in_winterset',
        contactPublicityConsent: true,
      },
    ],
    flags: [],
  };
}

function readSandboxStore(): SandboxPrizeStore {
  try {
    const raw = localStorage.getItem(SANDBOX_PRIZE_KEY);
    if (!raw) {
      const init = defaultSandboxPrizes();
      localStorage.setItem(SANDBOX_PRIZE_KEY, JSON.stringify(init));
      return init;
    }
    return JSON.parse(raw) as SandboxPrizeStore;
  } catch {
    return defaultSandboxPrizes();
  }
}

function writeSandboxStore(store: SandboxPrizeStore): void {
  try {
    localStorage.setItem(SANDBOX_PRIZE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota issues in dev sandbox.
  }
}

function resolveLevelForAudit(levelKey: string) {
  if (levelKey.startsWith('level:')) {
    const id = Number(levelKey.slice('level:'.length));
    return LEVELS.find((l) => l.id === id) ?? null;
  }
  if (levelKey.startsWith('daily:')) {
    const day = levelKey.slice('daily:'.length);
    return dailyChallengeLevel(day);
  }
  return null;
}

export async function fetchAdminLeaderboard(
  period: LeaderboardPeriod,
  scope: LeaderboardScope = 'prize',
): Promise<LeaderboardSnapshot> {
  const reset = periodResetInfo(period);
  if (isAdminDevSandboxActive()) {
    const store = readSandboxStore();
    const prize = store.prizes.find((p) => p.periodKind === period && p.periodKey === reset.periodKey) ?? null;
    const sampleRows: LeaderboardEntry[] = [
      {
        rank: 1,
        playerId: 'sandbox-player-1',
        handle: 'BarnQuiltBeth',
        homeCounty: 'Madison County',
        prizeEligible: true,
        hasSupporterPass: true,
        countedXp: 2420,
        threeStarClears: 19,
        cleanDailyCount: 4,
        cleanDailyTotalMs: 168_400,
        levelsCleared: 20,
        totalClearSeconds: 842,
        playDays: 6,
        reachedAt: new Date().toISOString(),
      },
      {
        rank: 2,
        playerId: 'sandbox-player-2',
        handle: 'PrairieTractorCy',
        homeCounty: 'Story County',
        prizeEligible: true,
        hasSupporterPass: false,
        countedXp: 2180,
        threeStarClears: 16,
        cleanDailyCount: 3,
        cleanDailyTotalMs: 139_200,
        levelsCleared: 18,
        totalClearSeconds: 804,
        playDays: 5,
        reachedAt: new Date().toISOString(),
      },
    ];
    return {
      period,
      periodKey: reset.periodKey,
      scope,
      resetsAtMs: reset.resetsAtMs,
      prize,
      rows: sampleRows,
      me: null,
      todayCountedXp: 0,
      dailyCap: DAILY_COUNTED_CAP,
      isOfflinePreview: true,
    };
  }

  const sb = getAdminSupabase();
  const { data, error } = await withTimeout(
    sb.rpc('leaderboard', { p_period: period, p_scope: scope, p_limit: 100 }),
  );
  if (error || !data) throw new Error(error?.message ?? 'Could not fetch leaderboard standings.');
  const raw = data as {
    periodKey?: string;
    prize: Record<string, unknown> | null;
    rows: Record<string, unknown>[];
  };
  const rows: LeaderboardEntry[] = (raw.rows ?? []).map((r) => ({
    rank: Number(r.rank),
    playerId: String(r.player_id),
    handle: String(r.handle),
    homeCounty: String(r.home_county),
    prizeEligible: Boolean(r.prize_eligible),
    hasSupporterPass: Boolean(r.has_supporter_pass),
    prizeCooldownUntil: typeof r.prize_cooldown_until === 'string' ? r.prize_cooldown_until : null,
    countedXp: Number(r.counted_xp),
    threeStarClears: Number(r.three_star_clears ?? 0),
    cleanDailyCount: Number(r.clean_daily_count ?? 0),
    cleanDailyTotalMs: Number(r.clean_daily_total_ms ?? 0),
    levelsCleared: Number(r.levels_cleared ?? 0),
    totalClearSeconds: Number(r.total_clear_seconds ?? 0),
    playDays: Number(r.play_days ?? 1),
    reachedAt: String(r.reached_at ?? ''),
  }));
  return {
    period,
    periodKey: raw.periodKey ?? reset.periodKey,
    scope,
    resetsAtMs: reset.resetsAtMs,
    prize: raw.prize
      ? {
          id: String(raw.prize.id),
          periodKind: period,
          periodKey: String(raw.prize.period_key),
          sponsorId: raw.prize.sponsor_id ? String(raw.prize.sponsor_id) : undefined,
          sponsorshipId: raw.prize.sponsorship_id ? String(raw.prize.sponsorship_id) : undefined,
          sponsorName: String(raw.prize.sponsor_name),
          sponsorTagline: String(raw.prize.sponsor_tagline ?? ''),
          sponsorUrl: raw.prize.sponsor_url ? String(raw.prize.sponsor_url) : undefined,
          title: String(raw.prize.title),
          description: String(raw.prize.description ?? ''),
          arvUsd: Number(raw.prize.arv_usd ?? 0),
          imageUrl: raw.prize.image_url ? String(raw.prize.image_url) : undefined,
          rulesUrl: raw.prize.rules_url ? String(raw.prize.rules_url) : undefined,
          bannerImpressions: Number(raw.prize.banner_impressions ?? 0),
          bannerTaps: Number(raw.prize.banner_taps ?? 0),
        }
      : null,
    rows,
    me: null,
    todayCountedXp: 0,
    dailyCap: DAILY_COUNTED_CAP,
    isOfflinePreview: false,
  };
}

export async function listAdminPrizes(): Promise<SponsorPrize[]> {
  if (isAdminDevSandboxActive()) {
    return readSandboxStore().prizes;
  }

  const sb = getAdminSupabase();
  const { data, error } = await withTimeout(
    sb.from('prizes').select('*').order('created_at', { ascending: false }).limit(100),
  );
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    periodKind: r.period_kind as LeaderboardPeriod,
    periodKey: String(r.period_key),
    sponsorId: r.sponsor_id ? String(r.sponsor_id) : undefined,
    sponsorshipId: r.sponsorship_id ? String(r.sponsorship_id) : undefined,
    sponsorName: String(r.sponsor_name),
    sponsorTagline: String(r.sponsor_tagline ?? ''),
    sponsorUrl: r.sponsor_url ? String(r.sponsor_url) : undefined,
    title: String(r.title),
    description: String(r.description ?? ''),
    arvUsd: Number(r.arv_usd ?? 0),
    imageUrl: r.image_url ? String(r.image_url) : undefined,
    rulesUrl: r.rules_url ? String(r.rules_url) : undefined,
    bannerImpressions: Number(r.banner_impressions ?? 0),
    bannerTaps: Number(r.banner_taps ?? 0),
  }));
}

export async function saveAdminPrize(input: AdminSavePrizeInput): Promise<SponsorPrize> {
  if (!input.sponsorName.trim() || !input.title.trim()) {
    throw new Error('Sponsor name and prize title are required.');
  }

  if (isAdminDevSandboxActive()) {
    const store = readSandboxStore();
    const idx = store.prizes.findIndex(
      (p) => p.periodKind === input.periodKind && p.periodKey === input.periodKey,
    );
    const saved: SponsorPrize = {
      id: idx >= 0 ? store.prizes[idx].id : `sandbox-prize-${Date.now()}`,
      periodKind: input.periodKind,
      periodKey: input.periodKey.trim(),
      sponsorId: input.sponsorId ?? undefined,
      sponsorshipId: input.sponsorshipId ?? undefined,
      sponsorName: input.sponsorName.trim(),
      sponsorTagline: input.sponsorTagline.trim(),
      sponsorUrl: input.sponsorUrl?.trim() || undefined,
      title: input.title.trim(),
      description: input.description.trim(),
      arvUsd: Math.max(0, Number(input.arvUsd) || 0),
      imageUrl: input.imageUrl?.trim() || undefined,
      rulesUrl: input.rulesUrl?.trim() || undefined,
      bannerImpressions: idx >= 0 ? store.prizes[idx].bannerImpressions : 0,
      bannerTaps: idx >= 0 ? store.prizes[idx].bannerTaps : 0,
    };
    if (idx >= 0) store.prizes[idx] = saved;
    else store.prizes.unshift(saved);
    writeSandboxStore(store);
    recordSandboxAudit('prize.save', 'prize', saved.id, {
      periodKind: saved.periodKind,
      periodKey: saved.periodKey,
      arvUsd: saved.arvUsd,
      linkedSponsorship: Boolean(saved.sponsorshipId),
    });
    return saved;
  }

  const sb = getAdminSupabase();
  const { data, error } = await withTimeout(
    sb.rpc('admin_save_prize', {
      p_period_kind: input.periodKind,
      p_period_key: input.periodKey.trim(),
      p_title: input.title.trim(),
      p_description: input.description.trim(),
      p_arv_usd: Math.max(0, Number(input.arvUsd) || 0),
      p_sponsor_id: input.sponsorId ?? null,
      p_sponsor_name: input.sponsorName.trim(),
      p_sponsor_tagline: input.sponsorTagline.trim(),
      p_sponsor_url: input.sponsorUrl?.trim() || null,
      p_image_url: input.imageUrl?.trim() || null,
      p_rules_url: input.rulesUrl?.trim() || null,
      p_sync_flight: true,
    }),
  );
  if (error || !data) throw new Error(error?.message ?? 'Could not save prize.');
  const r = data as Record<string, unknown>;
  return {
    id: String(r.id),
    periodKind: r.period_kind as LeaderboardPeriod,
    periodKey: String(r.period_key),
    sponsorId: r.sponsor_id ? String(r.sponsor_id) : undefined,
    sponsorshipId: r.sponsorship_id ? String(r.sponsorship_id) : undefined,
    sponsorName: String(r.sponsor_name),
    sponsorTagline: String(r.sponsor_tagline ?? ''),
    sponsorUrl: r.sponsor_url ? String(r.sponsor_url) : undefined,
    title: String(r.title),
    description: String(r.description ?? ''),
    arvUsd: Number(r.arv_usd ?? 0),
    imageUrl: r.image_url ? String(r.image_url) : undefined,
    rulesUrl: r.rules_url ? String(r.rules_url) : undefined,
    bannerImpressions: Number(r.banner_impressions ?? 0),
    bannerTaps: Number(r.banner_taps ?? 0),
  };
}

/**
 * Fetches prize awards including full winner shipping lines (`shipping_line1`, `shipping_line2`)
 * in memory only — live Supabase responses are never cached in localStorage.
 */
export async function listAdminAwards(): Promise<AdminPrizeAward[]> {
  if (isAdminDevSandboxActive()) {
    return readSandboxStore().awards;
  }

  const sb = getAdminSupabase();
  const { data, error } = await withTimeout(
    sb
      .from('prize_awards')
      .select('*, players(handle, home_county), prizes(title, sponsor_name, arv_usd)')
      .order('created_at', { ascending: false })
      .limit(80),
  );
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Record<string, unknown>[];

  // Load private prize contact emails in memory only for winner outreach (never cached in storage).
  const playerIds = Array.from(new Set(rows.map((r) => String(r.player_id)).filter(Boolean)));
  const contactMap = new Map<string, { email: string; social: string; consent: boolean }>();
  if (playerIds.length > 0) {
    try {
      const { data: contacts } = await withTimeout(
        sb
          .from('player_private_contact')
          .select('player_id, contact_email, social_handle, publicity_consent')
          .in('player_id', playerIds),
      );
      for (const c of (contacts ?? []) as Record<string, unknown>[]) {
        contactMap.set(String(c.player_id), {
          email: c.contact_email ? String(c.contact_email) : '',
          social: c.social_handle ? String(c.social_handle) : '',
          consent: Boolean(c.publicity_consent),
        });
      }
    } catch {
      // Gracefully continue if private contact table is not yet populated.
    }
  }

  return rows.map((row) => {
    const pl = (row.players ?? {}) as Record<string, unknown>;
    const pr = (row.prizes ?? {}) as Record<string, unknown>;
    const periodKind = (row.period_kind as LeaderboardPeriod) ?? 'week';
    const fallbackPrize = SELF_FUNDED_PRIZES[periodKind];
    const contact = contactMap.get(String(row.player_id));
    return {
      id: String(row.id),
      periodKind,
      periodKey: String(row.period_key),
      playerId: String(row.player_id),
      playerHandle: pl.handle ? String(pl.handle) : undefined,
      homeCounty: pl.home_county ? String(pl.home_county) : undefined,
      rankFinished: Number(row.rank_finished),
      countedXp: Number(row.counted_xp),
      status: row.status as PrizeAwardStatus,
      prizeTitle: String(pr.title ?? fallbackPrize.title),
      sponsorName: String(pr.sponsor_name ?? 'Postcards from Iowa'),
      arvUsd: Number(pr.arv_usd ?? fallbackPrize.arvUsd),
      claimDeadline: row.claim_deadline ? String(row.claim_deadline) : null,
      claimedAt: row.claimed_at ? String(row.claimed_at) : null,
      shippedAt: row.shipped_at ? String(row.shipped_at) : null,
      trackingNote: row.tracking_note ? String(row.tracking_note) : null,
      recipientName: row.recipient_name ? String(row.recipient_name) : null,
      recipientEmail: row.recipient_email ? String(row.recipient_email) : null,
      shippingLine1: row.shipping_line1 ? String(row.shipping_line1) : null,
      shippingLine2: row.shipping_line2 ? String(row.shipping_line2) : null,
      shippingCity: row.shipping_city ? String(row.shipping_city) : null,
      shippingState: row.shipping_state ? String(row.shipping_state) : null,
      shippingZip: row.shipping_zip ? String(row.shipping_zip) : null,
      showcaseOk: Boolean(row.showcase_ok),
      payoutMethod: (row.payout_method as PrizePayoutMethod | null) ?? null,
      payoutHandle: row.payout_handle ? String(row.payout_handle) : null,
      socialHandle: row.social_handle ? String(row.social_handle) : null,
      sharePledge: Boolean(row.share_pledge),
      contactEmail: contact?.email || null,
      contactSocialHandle: contact?.social || null,
      contactPublicityConsent: contact?.consent ?? false,
    };
  });
}

export async function closeAdminLeaderboardPeriod(
  period: LeaderboardPeriod,
  periodKey: string,
): Promise<number> {
  if (isAdminDevSandboxActive()) {
    const store = readSandboxStore();
    if (store.awards.some((a) => a.periodKind === period && a.periodKey === periodKey)) return 0;
    const prize = store.prizes.find((p) => p.periodKind === period && p.periodKey === periodKey);
    const id = `sandbox-award-${Date.now()}`;
    store.awards.unshift({
      id,
      periodKind: period,
      periodKey,
      playerId: 'sandbox-player-1',
      playerHandle: 'BarnQuiltBeth',
      homeCounty: 'Madison County',
      rankFinished: 1,
      countedXp: 2420,
      status: 'pending_review',
      prizeTitle: prize?.title ?? 'Sponsored Iowa Prize',
      sponsorName: prize?.sponsorName ?? 'Iowa Sponsor',
      arvUsd: prize?.arvUsd ?? 45,
    });
    writeSandboxStore(store);
    recordSandboxAudit('period.close', 'leaderboard_period', `${period}:${periodKey}`, { snapshotted: 2 });
    return 2;
  }

  const sb = getAdminSupabase();
  const { data, error } = await withTimeout(
    sb.rpc('close_leaderboard_period', { p_period_kind: period, p_period_key: periodKey }),
  );
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
}

export async function approveAdminAward(awardId: string): Promise<void> {
  if (isAdminDevSandboxActive()) {
    const store = readSandboxStore();
    const award = store.awards.find((a) => a.id === awardId);
    if (!award) return;
    award.status = 'notified';
    award.claimDeadline = new Date(Date.now() + 14 * 86_400_000).toISOString();
    writeSandboxStore(store);
    recordSandboxAudit('prize_award.status_change', 'prize_award', awardId, { toStatus: 'notified' });
    return;
  }

  const sb = getAdminSupabase();
  const { error } = await withTimeout(sb.rpc('approve_prize_award', { p_award_id: awardId }));
  if (error) throw new Error(error.message);
}

export async function disqualifyOrForfeitAdminAward(
  awardId: string,
  status: 'disqualified' | 'forfeited',
  reason: string,
): Promise<void> {
  if (isAdminDevSandboxActive()) {
    const store = readSandboxStore();
    const award = store.awards.find((a) => a.id === awardId);
    if (!award) return;
    award.status = status;
    writeSandboxStore(store);
    recordSandboxAudit('prize_award.status_change', 'prize_award', awardId, { toStatus: status });
    return;
  }

  const sb = getAdminSupabase();
  const { error } = await withTimeout(
    sb.rpc('forfeit_or_dq_award', { p_award_id: awardId, p_new_status: status, p_reason: reason.trim() }),
  );
  if (error) throw new Error(error.message);
}

export async function markAdminAwardShipped(awardId: string, trackingNote: string): Promise<void> {
  if (isAdminDevSandboxActive()) {
    const store = readSandboxStore();
    const award = store.awards.find((a) => a.id === awardId);
    if (!award) return;
    award.status = 'shipped';
    award.shippedAt = new Date().toISOString();
    award.trackingNote = trackingNote.trim();
    writeSandboxStore(store);
    recordSandboxAudit('prize_award.status_change', 'prize_award', awardId, {
      toStatus: 'shipped',
      hasTrackingNote: Boolean(trackingNote.trim()),
    });
    return;
  }

  const sb = getAdminSupabase();
  const { error } = await withTimeout(
    sb
      .from('prize_awards')
      .update({
        status: 'shipped',
        shipped_at: new Date().toISOString(),
        tracking_note: trackingNote.trim(),
      })
      .eq('id', awardId),
  );
  if (error) throw new Error(error.message);
}

export async function listAdminAnomalyFlags(): Promise<AnomalyFlag[]> {
  if (isAdminDevSandboxActive()) {
    return readSandboxStore().flags.filter((f) => !f.resolved);
  }

  const sb = getAdminSupabase();
  const { data, error } = await withTimeout(
    sb
      .from('anomaly_flags')
      .select('*, players(handle)')
      .eq('resolved', false)
      .order('created_at', { ascending: false })
      .limit(60),
  );
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: Number(r.id),
    createdAt: String(r.created_at),
    playerId: String(r.player_id),
    handle: String(((r.players ?? {}) as Record<string, unknown>).handle ?? r.player_id),
    severity: (r.severity as 'warn' | 'high') ?? 'warn',
    kind: String(r.kind),
    detail: String(r.detail),
    resolved: Boolean(r.resolved),
  }));
}

export async function resolveAdminAnomalyFlag(flagId: number): Promise<void> {
  if (isAdminDevSandboxActive()) {
    const store = readSandboxStore();
    const flag = store.flags.find((f) => f.id === flagId);
    if (flag) flag.resolved = true;
    writeSandboxStore(store);
    recordSandboxAudit('anomaly_flag.resolve', 'anomaly_flag', String(flagId), {});
    return;
  }

  const sb = getAdminSupabase();
  const { error } = await withTimeout(
    sb.from('anomaly_flags').update({ resolved: true }).eq('id', flagId),
  );
  if (error) throw new Error(error.message);
}

export async function auditAdminCandidateProofs(
  playerId: string,
  handleHint?: string,
): Promise<CandidateProofAudit> {
  if (isAdminDevSandboxActive()) {
    return {
      playerId,
      handle: handleHint ?? playerId,
      totalChecked: 0,
      verifiedCount: 0,
      failedReasons: [],
    };
  }

  const sb = getAdminSupabase();
  const { data, error } = await withTimeout(
    sb
      .from('xp_events')
      .select('level_key, proof, timing_version, board_version')
      .eq('player_id', playerId)
      .not('proof', 'is', null)
      .order('created_at', { ascending: false })
      .limit(40),
  );
  if (error) throw new Error(error.message);

  const rows = (data ?? []) as Array<{
    level_key: string | null;
    proof: ReplayProof | null;
    timing_version?: number | null;
    board_version?: number | null;
  }>;
  let verifiedCount = 0;
  let checkedCount = 0;
  const failedReasons: string[] = [];

  for (const row of rows) {
    if (!row.level_key || !row.proof) continue;
    const lvl = resolveLevelForAudit(row.level_key);
    if (!lvl) continue;
    checkedCount += 1;
    const normalizedProof: ReplayProof = {
      ...row.proof,
      timingVersion:
        row.proof.timingVersion ?? (row.timing_version === 2 ? 2 : row.timing_version === 1 ? 1 : 1),
      boardVersion:
        row.proof.boardVersion ?? (row.board_version === 2 ? 2 : row.board_version === 1 ? 1 : row.proof.v === 2 ? 2 : 1),
    };
    const res = verifyReplayProof(lvl, normalizedProof);
    if (res.valid) verifiedCount += 1;
    else if (res.reason) failedReasons.push(`${row.level_key}: ${res.reason}`);
  }

  return {
    playerId,
    handle: handleHint ?? playerId,
    totalChecked: checkedCount,
    verifiedCount,
    failedReasons,
  };
}

export {
  fetchAdminLeaderboard as adminFetchStandings,
  listAdminPrizes as adminListPrizes,
  saveAdminPrize as adminSavePrize,
  listAdminAwards as adminListAwards,
  closeAdminLeaderboardPeriod as adminClosePeriod,
  approveAdminAward as adminApproveAward,
  disqualifyOrForfeitAdminAward as adminDisqualifyOrForfeit,
  markAdminAwardShipped as adminMarkAwardShipped,
  listAdminAnomalyFlags as adminListFlags,
  resolveAdminAnomalyFlag as adminResolveFlag,
  auditAdminCandidateProofs as adminAuditCandidateProofs,
};
