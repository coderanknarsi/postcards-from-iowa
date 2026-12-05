/*
 * Supabase Edge Function: award-xp
 *
 * Server-authoritative Pop Cans ledger writer. Clients never insert into public.xp_events directly;
 * they send pending events here, and this function recomputes XP from xp_config + level_meta using
 * the server clock in America/Chicago, enforces the 1,000/day Prize Board cap, checks plausibility,
 * records anomaly flags, and returns reconciled totals. Rewarded ads never award Pop Cans (AdMob and
 * Play contest policy), so legacy `ad_reward` events are acknowledged and discarded.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  applyDailyCap,
  chicagoDateKey,
  chicagoMonthKey,
  chicagoWeekKey,
  chicagoYearKey,
  dailyPuzzlePopCans,
  DEFAULT_XP_CONFIG,
  isMilestoneExempt,
  minPhysicalDailyClearMs,
  replayPopCans,
  showdownWinPopCans,
  type PuzzleTier,
  type XpConfig,
  type XpEventKind,
} from '../../../src/xp.ts';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';

interface IncomingEvent {
  id: string;
  kind: XpEventKind;
  ref: string;
  levelKey?: string;
  tier?: PuzzleTier;
  stars?: 2 | 3;
  usedBooster?: boolean;
  clearSeconds?: number;
  clearMs?: number;
  tileCount?: number;
  streak?: number;
  proof?: Record<string, unknown> | null;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const anonKey = (Deno.env.get('SB_PUBLISHABLE_KEY') ?? Deno.env.get('SUPABASE_ANON_KEY'))!;
  const serviceKey = (Deno.env.get('SB_SECRET_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'))!;
  const authHeader = req.headers.get('Authorization') ?? '';

  const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data: authData, error: authErr } = await userClient.auth.getUser();
  if (authErr || !authData.user) return jsonResponse({ error: 'Unauthorized' }, 401);
  const playerId = authData.user.id;

  const admin = createClient(supabaseUrl, serviceKey);
  const { data: player } = await admin.from('players').select('*').eq('id', playerId).maybeSingle();
  if (!player) return jsonResponse({ error: 'Join the leaderboard before syncing Pop Cans.' }, 403);
  if (player.banned) return jsonResponse({ error: 'Account suspended from leaderboard.' }, 403);

  const body = (await req.json().catch(() => ({}))) as { events?: IncomingEvent[]; deviceHash?: string };
  const incoming = Array.isArray(body.events) ? body.events.slice(0, 40) : [];
  if (incoming.length === 0) return jsonResponse({ acceptedIds: [] });

  // Multi-account device heuristic (salted client installation hash; never exposes PII).
  if (typeof body.deviceHash === 'string' && body.deviceHash.length >= 12 && player.device_hash !== body.deviceHash) {
    await admin.from('players').update({ device_hash: body.deviceHash }).eq('id', playerId);
    const { count: sharedCount } = await admin
      .from('players')
      .select('id', { count: 'exact', head: true })
      .eq('device_hash', body.deviceHash);
    if ((sharedCount ?? 0) >= 4) {
      await admin.from('anomaly_flags').insert({
        player_id: playerId,
        severity: 'warn',
        kind: 'multi_account',
        detail: `${sharedCount} leaderboard profiles share device hash ${body.deviceHash.slice(0, 10)}…`,
      });
    }
  }

  // Per-minute burst rate limit.
  const oneMinuteAgo = new Date(Date.now() - 60_000).toISOString();
  const { count: recentCount } = await admin
    .from('xp_events')
    .select('id', { count: 'exact', head: true })
    .eq('player_id', playerId)
    .gte('created_at', oneMinuteAgo);
  if ((recentCount ?? 0) > 35) {
    await admin.from('anomaly_flags').insert({
      player_id: playerId,
      severity: 'warn',
      kind: 'rate_limit',
      detail: `Exceeded 35 XP events/min (${recentCount})`,
    });
    return jsonResponse({ error: 'Too many requests; slow down a moment.' }, 429);
  }

  const { data: cfgRow } = await admin.from('xp_config').select('*').eq('id', 1).maybeSingle();
  const config: XpConfig = cfgRow
    ? {
        firstClear: cfgRow.first_clear,
        threeStarBonus: cfgRow.three_star_bonus,
        replayByTier: {
          Easy: cfgRow.replay_easy,
          Normal: cfgRow.replay_normal,
          Hard: cfgRow.replay_hard,
          'Super Hard': cfgRow.replay_super_hard,
        },
        replayMin: cfgRow.replay_min,
        dailyBase: cfgRow.daily_base,
        dailyStreakStep: cfgRow.daily_streak_step,
        dailyStreakMax: cfgRow.daily_streak_max,
        neighborClear: cfgRow.neighbor_clear,
        countyComplete: cfgRow.county_complete,
        photoApproved: cfgRow.photo_approved,
        photoFeaturedBonus: cfgRow.photo_featured_bonus,
        dailyCountedCap: cfgRow.daily_counted_cap,
      }
    : DEFAULT_XP_CONFIG;

  const now = Date.now();
  const chicagoDay = chicagoDateKey(now);
  const weekStart = chicagoWeekKey(now);
  const monthKey = chicagoMonthKey(now);
  const yearKey = chicagoYearKey(now);

  const { data: dailyRow } = await admin
    .from('xp_daily')
    .select('*')
    .eq('player_id', playerId)
    .eq('chicago_day', chicagoDay)
    .maybeSingle();

  let rawToday = dailyRow?.raw_xp ?? 0;
  let countedToday = dailyRow?.counted_xp ?? 0;
  const adsToday = dailyRow?.ads_watched ?? 0;
  const acceptedIds: string[] = [];

  for (const ev of incoming) {
    if (!ev || typeof ev.id !== 'string' || typeof ev.ref !== 'string' || !ev.ref.trim()) continue;
    if (ev.kind === 'ad_reward') {
      acceptedIds.push(ev.id);
      continue;
    }

    // Enforce physical clear-time floor & record clean 3-star Daily Puzzle speed tiebreaker.
    if (ev.kind === 'daily_clear' || ev.kind === 'daily_speed') {
      const isCleanThreeStar = ev.stars === 3 && !ev.usedBooster;
      if (isCleanThreeStar && typeof ev.clearMs === 'number' && ev.clearMs > 0) {
        const refDate = ev.ref.slice(0, 10);
        const safeTileCount = Math.max(16, Math.min(2500, Math.round(ev.tileCount ?? 144)));
        const proofSteps =
          ev.proof && typeof (ev.proof as { totalSteps?: unknown }).totalSteps === 'number'
            ? Number((ev.proof as { totalSteps: number }).totalSteps)
            : 0;
        const minFloorMs = Math.max(
          minPhysicalDailyClearMs(safeTileCount),
          proofSteps > 0 ? Math.floor(proofSteps * 9) : 0,
        );
        const roundedMs = Math.round(ev.clearMs);

        if (roundedMs < minFloorMs) {
          await admin.from('anomaly_flags').insert({
            player_id: playerId,
            severity: 'high',
            kind: 'daily_speed_below_physical_floor',
            detail: `Daily ${refDate} reported ${roundedMs}ms < physical floor ${minFloorMs}ms (${safeTileCount} tiles)`,
          });
          acceptedIds.push(ev.id);
          continue;
        }

        if (refDate === chicagoDay) {
          const { data: prevClean } = await admin
            .from('daily_clean_times')
            .select('clear_ms')
            .eq('player_id', playerId)
            .eq('chicago_day', chicagoDay)
            .maybeSingle();

          if (!prevClean || roundedMs < prevClean.clear_ms) {
            await admin.from('daily_clean_times').upsert({
              player_id: playerId,
              chicago_day: chicagoDay,
              clear_ms: roundedMs,
              tile_count: safeTileCount,
              updated_at: new Date().toISOString(),
            });
          }
        }
      }

      // Daily Puzzle speed-only replays award 0 Pop Cans.
      if (ev.kind === 'daily_speed') {
        acceptedIds.push(ev.id);
        continue;
      }
    }

    // Duplicate check (already recorded -> acknowledge so client removes from pending queue).
    const { data: dup } = await admin
      .from('xp_events')
      .select('id')
      .eq('player_id', playerId)
      .eq('kind', ev.kind)
      .eq('ref', ev.ref)
      .maybeSingle();
    if (dup) {
      acceptedIds.push(ev.id);
      continue;
    }

    // Plausibility check against level_meta for campaign clears.
    let tier: PuzzleTier = ev.tier ?? 'Easy';
    if (
      ev.levelKey &&
      !ev.levelKey.startsWith('daily-') &&
      !ev.levelKey.startsWith('featured-') &&
      !ev.levelKey.startsWith('showdown-')
    ) {
      const { data: meta } = await admin.from('level_meta').select('*').eq('level_key', ev.levelKey).maybeSingle();
      if (meta) {
        tier = meta.tier as PuzzleTier;
        if (typeof ev.clearSeconds === 'number' && ev.clearSeconds > 0 && ev.clearSeconds < meta.min_clear_seconds) {
          await admin.from('anomaly_flags').insert({
            player_id: playerId,
            severity: 'high',
            kind: 'fast_clear',
            detail: `${ev.levelKey} cleared in ${ev.clearSeconds}s (min plausible ${meta.min_clear_seconds}s)`,
          });
          acceptedIds.push(ev.id);
          continue;
        }
      }
    }

    let rawXp = 0;
    if (ev.kind === 'first_clear') {
      rawXp = config.firstClear;
    } else if (ev.kind === 'three_star_bonus') {
      rawXp = config.threeStarBonus;
    } else if (ev.kind === 'replay_clear') {
      const { count: priorReplays } = await admin
        .from('xp_events')
        .select('id', { count: 'exact', head: true })
        .eq('player_id', playerId)
        .eq('kind', 'replay_clear')
        .eq('chicago_day', chicagoDay)
        .eq('level_key', ev.levelKey ?? '');
      rawXp = replayPopCans(tier, Boolean(ev.usedBooster), priorReplays ?? 0, config);
    } else if (ev.kind === 'daily_clear') {
      rawXp = dailyPuzzlePopCans(Math.min(365, Math.max(1, ev.streak ?? 1)), false, config).totalRawXp;
    } else if (ev.kind === 'neighbor_clear') {
      rawXp = config.neighborClear;
    } else if (ev.kind === 'showdown_win') {
      rawXp = showdownWinPopCans(Math.floor(ev.streak ?? 0));
    } else if (ev.kind === 'county_complete') {
      rawXp = config.countyComplete;
    } else if (ev.kind === 'photo_approved' || ev.kind === 'photo_featured') {
      // Photo approvals & features reward Coins on-device (0 Pop Cans) so Prize Boards stay 100% puzzle skill.
      acceptedIds.push(ev.id);
      continue;
    }

    if (rawXp <= 0) {
      acceptedIds.push(ev.id);
      continue;
    }

    const isCompletionKind =
      ev.kind === 'first_clear' ||
      ev.kind === 'replay_clear' ||
      ev.kind === 'daily_clear' ||
      ev.kind === 'neighbor_clear';
    const safeClearSeconds =
      isCompletionKind && typeof ev.clearSeconds === 'number' && Number.isFinite(ev.clearSeconds) && ev.clearSeconds >= 3
        ? Math.min(86_400, Math.round(ev.clearSeconds))
        : null;

    const cap = applyDailyCap(rawXp, isMilestoneExempt(ev.kind), countedToday, config.dailyCountedCap);
    const { error: insErr } = await admin.from('xp_events').insert({
      player_id: playerId,
      kind: ev.kind,
      ref: ev.ref,
      chicago_day: chicagoDay,
      week_start: weekStart,
      month_key: monthKey,
      year_key: yearKey,
      raw_xp: cap.rawXp,
      counted_xp: cap.countedXp,
      three_star: ev.stars === 3 && (ev.kind === 'first_clear' || ev.kind === 'three_star_bonus' || ev.kind === 'daily_clear'),
      level_key: ev.levelKey ?? null,
      clear_seconds: safeClearSeconds,
      proof: ev.proof ?? null,
    });

    if (!insErr) {
      rawToday += cap.rawXp;
      countedToday = cap.nextCountedToday;
    }
    acceptedIds.push(ev.id);
  }

  await admin.from('xp_daily').upsert({
    player_id: playerId,
    chicago_day: chicagoDay,
    raw_xp: rawToday,
    counted_xp: countedToday,
    ads_watched: adsToday,
  });

  if (rawToday > 4_500) {
    await admin.from('anomaly_flags').insert({
      player_id: playerId,
      severity: 'warn',
      kind: 'xp_velocity',
      detail: `High single-day raw Pop Cans: ${rawToday} on ${chicagoDay}`,
    });
  }

  // Return authoritative period totals for instant client reconciliation.
  const [{ data: lifeRows }, { data: weekRows }, { data: monthRows }, { data: yearRows }] = await Promise.all([
    admin.from('xp_events').select('raw_xp').eq('player_id', playerId),
    admin.from('xp_events').select('kind, counted_xp, clear_seconds').eq('player_id', playerId).eq('week_start', weekStart),
    admin.from('xp_events').select('kind, counted_xp, clear_seconds').eq('player_id', playerId).eq('month_key', monthKey),
    admin.from('xp_events').select('kind, counted_xp, clear_seconds').eq('player_id', playerId).eq('year_key', yearKey),
  ]);

  const sum = (rows: { [k: string]: number }[] | null, col: string) =>
    (rows ?? []).reduce((acc, row) => acc + (row[col] ?? 0), 0);

  const periodClearTotals = (rows: { kind?: string; clear_seconds?: number | null }[] | null) => {
    let levelsCleared = 0;
    let totalClearSeconds = 0;
    for (const r of rows ?? []) {
      if (
        (r.kind === 'first_clear' || r.kind === 'replay_clear' || r.kind === 'daily_clear' || r.kind === 'neighbor_clear') &&
        typeof r.clear_seconds === 'number' &&
        r.clear_seconds > 0
      ) {
        levelsCleared += 1;
        totalClearSeconds += r.clear_seconds;
      }
    }
    return { levelsCleared, totalClearSeconds };
  };

  const weekClears = periodClearTotals(weekRows);
  const monthClears = periodClearTotals(monthRows);
  const yearClears = periodClearTotals(yearRows);

  return jsonResponse({
    acceptedIds,
    totals: {
      popCans: sum(lifeRows, 'raw_xp'),
      xpCountedToday: countedToday,
      weekCounted: sum(weekRows, 'counted_xp'),
      weekLevelsCleared: weekClears.levelsCleared,
      weekClearSeconds: weekClears.totalClearSeconds,
      monthCounted: sum(monthRows, 'counted_xp'),
      monthLevelsCleared: monthClears.levelsCleared,
      monthClearSeconds: monthClears.totalClearSeconds,
      yearCounted: sum(yearRows, 'counted_xp'),
      yearLevelsCleared: yearClears.levelsCleared,
      yearClearSeconds: yearClears.totalClearSeconds,
    },
  });
});
