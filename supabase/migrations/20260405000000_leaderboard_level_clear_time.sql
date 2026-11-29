-- Adds cumulative level clear count & total clear seconds to leaderboard RPCs and period_results.
-- Safe to re-run (idempotent).

alter table public.period_results
  add column if not exists levels_cleared int not null default 0,
  add column if not exists total_clear_seconds bigint not null default 0;

create or replace function public.leaderboard(
  p_period text,
  p_scope text default 'prize',
  p_limit int default 100
) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := public.chicago_today();
  v_period_key text;
  v_safe_limit int := least(100, greatest(1, coalesce(p_limit, 100)));
  v_uid uuid := auth.uid();
  v_prize jsonb;
  v_rows jsonb;
  v_me jsonb;
  v_today_counted int := 0;
begin
  if p_period = 'week' then
    v_period_key := public.chicago_week_start(v_today)::text;
  elsif p_period = 'month' then
    v_period_key := public.chicago_month_key(v_today);
  elsif p_period = 'year' then
    v_period_key := public.chicago_year_key(v_today);
  else
    raise exception 'Invalid leaderboard period: %', p_period;
  end if;

  select to_jsonb(pr.*) into v_prize
  from public.prizes pr
  where pr.period_kind = p_period and pr.period_key = v_period_key
  limit 1;

  if v_uid is not null then
    select coalesce(d.counted_xp, 0) into v_today_counted
    from public.xp_daily d
    where d.player_id = v_uid and d.chicago_day = v_today;
  end if;

  with daily_agg as (
    select
      dct.player_id,
      count(*)::int as clean_daily_count,
      coalesce(sum(dct.clear_ms), 0)::bigint as clean_daily_total_ms
    from public.daily_clean_times dct
    where (
      (p_period = 'week' and dct.chicago_day >= v_period_key::date and dct.chicago_day < v_period_key::date + 7) or
      (p_period = 'month' and to_char(dct.chicago_day, 'YYYY-MM') = v_period_key) or
      (p_period = 'year' and extract(year from dct.chicago_day)::int::text = v_period_key)
    )
    group by dct.player_id
  ),
  agg as (
    select
      e.player_id,
      p.handle,
      p.home_county,
      p.prize_eligible,
      p.has_supporter_pass,
      sum(e.counted_xp)::int as counted_xp,
      count(*) filter (where e.three_star)::int as three_star_clears,
      count(distinct e.chicago_day)::int as play_days,
      coalesce(da.clean_daily_count, 0)::int as clean_daily_count,
      coalesce(da.clean_daily_total_ms, 0)::bigint as clean_daily_total_ms,
      count(*) filter (
        where e.kind in ('first_clear', 'replay_clear', 'daily_clear', 'neighbor_clear')
          and coalesce(e.clear_seconds, 0) > 0
      )::int as levels_cleared,
      coalesce(
        sum(e.clear_seconds) filter (
          where e.kind in ('first_clear', 'replay_clear', 'daily_clear', 'neighbor_clear')
            and coalesce(e.clear_seconds, 0) > 0
        ),
        0
      )::bigint as total_clear_seconds,
      max(e.created_at) filter (where e.counted_xp > 0) as reached_at
    from public.xp_events e
    join public.players p on p.id = e.player_id
    left join daily_agg da on da.player_id = e.player_id
    where not p.banned
      and (p_scope <> 'prize' or p.prize_eligible)
      and (
        (p_period = 'week' and e.week_start = v_period_key::date) or
        (p_period = 'month' and e.month_key = v_period_key) or
        (p_period = 'year' and e.year_key = v_period_key)
      )
    group by
      e.player_id, p.handle, p.home_county, p.prize_eligible, p.has_supporter_pass,
      da.clean_daily_count, da.clean_daily_total_ms
    having sum(e.counted_xp) > 0
  ),
  ranked as (
    select
      row_number() over (
        order by
          counted_xp desc,
          three_star_clears desc,
          (clean_daily_count > 0) desc,
          case
            when clean_daily_count > 0 then (clean_daily_total_ms::numeric / clean_daily_count::numeric)
            else null
          end asc nulls last,
          clean_daily_count desc,
          (levels_cleared > 0 and total_clear_seconds > 0) desc,
          case
            when levels_cleared > 0 and total_clear_seconds > 0 then (total_clear_seconds::numeric / levels_cleared::numeric)
            else null
          end asc nulls last,
          levels_cleared desc,
          reached_at asc
      )::int as rank,
      player_id,
      handle,
      home_county,
      prize_eligible,
      has_supporter_pass,
      counted_xp,
      three_star_clears,
      play_days,
      clean_daily_count,
      clean_daily_total_ms,
      levels_cleared,
      total_clear_seconds,
      case
        when p_scope = 'prize' then public.player_prize_cooldown_until(player_id, p_period, now())
        else null
      end as prize_cooldown_until,
      reached_at
    from agg
  )
  select
    coalesce((select jsonb_agg(to_jsonb(t.*)) from (select * from ranked order by rank limit v_safe_limit) t), '[]'::jsonb),
    (select to_jsonb(r.*) from ranked r where r.player_id = v_uid limit 1)
  into v_rows, v_me;

  return jsonb_build_object(
    'period', p_period,
    'periodKey', v_period_key,
    'scope', p_scope,
    'prize', v_prize,
    'rows', v_rows,
    'me', v_me,
    'todayCountedXp', coalesce(v_today_counted, 0)
  );
end;
$$;
grant execute on function public.leaderboard(text, text, int) to anon, authenticated;

create or replace function public.close_leaderboard_period(p_period_kind text, p_period_key text)
returns int
language plpgsql security definer set search_path = public as $$
declare
  v_inserted int := 0;
  v_prize_id uuid;
  v_winner record;
begin
  if not public.is_trusted_operator() then
    raise exception 'Only MFA-verified admins or trusted scheduled jobs may close periods.';
  end if;

  if exists (select 1 from public.period_results where period_kind = p_period_kind and period_key = p_period_key) then
    return 0;
  end if;

  insert into public.period_results (
    period_kind, period_key, rank, player_id, handle, home_county, prize_eligible,
    counted_xp, three_star_clears, play_days, clean_daily_count, clean_daily_total_ms,
    levels_cleared, total_clear_seconds, reached_at
  )
  with daily_agg as (
    select
      dct.player_id,
      count(*)::int as clean_daily_count,
      coalesce(sum(dct.clear_ms), 0)::bigint as clean_daily_total_ms
    from public.daily_clean_times dct
    where (
      (p_period_kind = 'week' and dct.chicago_day >= p_period_key::date and dct.chicago_day < p_period_key::date + 7) or
      (p_period_kind = 'month' and to_char(dct.chicago_day, 'YYYY-MM') = p_period_key) or
      (p_period_kind = 'year' and extract(year from dct.chicago_day)::int::text = p_period_key)
    )
    group by dct.player_id
  ),
  agg as (
    select
      e.player_id,
      p.handle,
      p.home_county,
      p.prize_eligible,
      sum(e.counted_xp)::int as counted_xp,
      count(*) filter (where e.three_star)::int as three_star_clears,
      count(distinct e.chicago_day)::int as play_days,
      coalesce(da.clean_daily_count, 0)::int as clean_daily_count,
      coalesce(da.clean_daily_total_ms, 0)::bigint as clean_daily_total_ms,
      count(*) filter (
        where e.kind in ('first_clear', 'replay_clear', 'daily_clear', 'neighbor_clear')
          and coalesce(e.clear_seconds, 0) > 0
      )::int as levels_cleared,
      coalesce(
        sum(e.clear_seconds) filter (
          where e.kind in ('first_clear', 'replay_clear', 'daily_clear', 'neighbor_clear')
            and coalesce(e.clear_seconds, 0) > 0
        ),
        0
      )::bigint as total_clear_seconds,
      max(e.created_at) filter (where e.counted_xp > 0) as reached_at
    from public.xp_events e
    join public.players p on p.id = e.player_id
    left join daily_agg da on da.player_id = e.player_id
    where not p.banned
      and (
        (p_period_kind = 'week' and e.week_start = p_period_key::date) or
        (p_period_kind = 'month' and e.month_key = p_period_key) or
        (p_period_kind = 'year' and e.year_key = p_period_key)
      )
    group by e.player_id, p.handle, p.home_county, p.prize_eligible, da.clean_daily_count, da.clean_daily_total_ms
    having sum(e.counted_xp) > 0
  )
  select
    p_period_kind,
    p_period_key,
    row_number() over (
      order by
        counted_xp desc,
        three_star_clears desc,
        (clean_daily_count > 0) desc,
        case
          when clean_daily_count > 0 then (clean_daily_total_ms::numeric / clean_daily_count::numeric)
          else null
        end asc nulls last,
        clean_daily_count desc,
        (levels_cleared > 0 and total_clear_seconds > 0) desc,
        case
          when levels_cleared > 0 and total_clear_seconds > 0 then (total_clear_seconds::numeric / levels_cleared::numeric)
          else null
        end asc nulls last,
        levels_cleared desc,
        reached_at asc
    )::int,
    player_id, handle, home_county, prize_eligible,
    counted_xp, three_star_clears, play_days, clean_daily_count, clean_daily_total_ms,
    levels_cleared, total_clear_seconds, reached_at
  from agg
  limit 100;

  get diagnostics v_inserted = row_count;

  select id into v_prize_id from public.prizes where period_kind = p_period_kind and period_key = p_period_key;

  -- Players in a 4-week Weekly or 60-day Monthly prize cooldown keep their leaderboard rank,
  -- while the prize rolls down to the next highest-ranked eligible Iowa 18+ player.
  select * into v_winner
  from public.period_results pr
  where pr.period_kind = p_period_kind
    and pr.period_key = p_period_key
    and pr.prize_eligible
    and not pr.disqualified
    and public.player_prize_cooldown_until(pr.player_id, p_period_kind, now()) is null
  order by pr.rank asc
  limit 1;

  if v_winner.player_id is not null then
    insert into public.prize_awards (prize_id, period_kind, period_key, player_id, rank_finished, counted_xp, status)
    values (v_prize_id, p_period_kind, p_period_key, v_winner.player_id, v_winner.rank, v_winner.counted_xp, 'pending_review');
  end if;

  insert into public.admin_audit_log (actor_id, actor_email, action, entity_type, entity_id, after_state)
  values (
    auth.uid(),
    coalesce(auth.jwt() ->> 'email', 'cron/service_role'),
    'leaderboard.close_period',
    'period',
    p_period_kind || ':' || p_period_key,
    jsonb_build_object('inserted', v_inserted, 'winnerPlayerId', v_winner.player_id)
  );

  return v_inserted;
end;
$$;
revoke all on function public.close_leaderboard_period(text, text) from public, anon;
grant execute on function public.close_leaderboard_period(text, text) to authenticated, service_role;
