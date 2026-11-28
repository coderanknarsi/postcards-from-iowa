-- Weekly Leaderboard Winner Cooldowns, Fair Daily Puzzle Clean Speed Tiebreaker,
-- and Gameplay-Neutral Iowa Clean Water Pass Supporter Badge.

alter table public.players
  add column if not exists has_supporter_pass boolean not null default false;

drop function if exists public.upsert_player_profile(text, text, boolean, boolean);
create or replace function public.upsert_player_profile(
  p_handle text,
  p_home_county text,
  p_age_13 boolean,
  p_prize_eligible boolean,
  p_has_supporter_pass boolean default null
) returns public.players
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_clean text := btrim(coalesce(p_handle, ''));
  v_lower text := lower(v_clean);
  v_county text := btrim(coalesce(p_home_county, 'Outside Iowa'));
  v_eligible boolean := coalesce(p_prize_eligible, false) and v_county <> 'Outside Iowa';
  v_row public.players;
begin
  if v_uid is null then
    raise exception 'Sign-in required to join the leaderboard.';
  end if;
  if not coalesce(p_age_13, false) then
    raise exception 'You must be 13 or older to join the public leaderboard.';
  end if;
  if char_length(v_clean) < 3 or char_length(v_clean) > 20 or v_clean !~ '^[A-Za-z0-9_]+$' then
    raise exception 'Handles must be 3 to 20 letters, numbers, or underscores.';
  end if;
  if v_clean ~ '^\d+$' or v_clean ~ '\d{7,}' then
    raise exception 'Include letters and avoid phone numbers in your handle.';
  end if;
  if v_lower ~ '(admin|moderator|official|support|sponsor|fuck|shit|bitch|asshole|bastard|cunt|dick|slut|whore|nazi|nigger|nigga|faggot|retard|casino|betting|jackpot)' then
    raise exception 'Please choose a family-friendly neighbor handle.';
  end if;
  if exists (select 1 from public.players where lower(handle) = v_lower and id <> v_uid) then
    raise exception 'That handle is already taken by another neighbor.';
  end if;

  insert into public.players (
    id, handle, home_county, age_13_confirmed, prize_eligible, has_supporter_pass, updated_at
  )
  values (
    v_uid, v_clean, v_county, true, v_eligible, coalesce(p_has_supporter_pass, false), now()
  )
  on conflict (id) do update
    set handle = excluded.handle,
        home_county = excluded.home_county,
        prize_eligible = excluded.prize_eligible,
        has_supporter_pass = coalesce(p_has_supporter_pass, public.players.has_supporter_pass),
        updated_at = now()
  returning * into v_row;

  return v_row;
end;
$$;
grant execute on function public.upsert_player_profile(text, text, boolean, boolean, boolean) to authenticated;

create or replace function public.set_my_supporter_pass(p_active boolean)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;
  update public.players
  set has_supporter_pass = coalesce(p_active, false),
      updated_at = now()
  where id = v_uid;
end;
$$;
revoke all on function public.set_my_supporter_pass(boolean) from public, anon;
grant execute on function public.set_my_supporter_pass(boolean) to authenticated;

-- Authoritative per-day best clean 3-star Daily Puzzle clear times (written only by award-xp service_role).
create table if not exists public.daily_clean_times (
  player_id uuid not null references public.players (id) on delete cascade,
  chicago_day date not null,
  clear_ms int not null check (clear_ms >= 2500),
  tile_count int not null default 144 check (tile_count >= 16),
  updated_at timestamptz not null default now(),
  primary key (player_id, chicago_day)
);
create index if not exists daily_clean_times_day_idx on public.daily_clean_times (chicago_day, player_id);
alter table public.daily_clean_times enable row level security;

drop policy if exists "players read own daily_clean_times" on public.daily_clean_times;
create policy "players read own daily_clean_times" on public.daily_clean_times for select to authenticated
  using (player_id = auth.uid() or public.is_admin());

alter table public.period_results
  add column if not exists clean_daily_count int not null default 0,
  add column if not exists clean_daily_total_ms bigint not null default 0;

-- Winner prize cooldown helper:
-- Weekly prize winners have a 4-week (28-day) prize cooldown on Weekly prizes.
-- Monthly prize winners have a 60-day prize cooldown on Monthly prizes.
-- Yearly Grand Prize has no cooldown (Weekly & Monthly winners remain fully eligible).
create or replace function public.player_prize_cooldown_until(
  p_player_id uuid,
  p_period_kind text,
  p_as_of timestamptz default now()
) returns timestamptz
language sql stable security definer set search_path = public as $$
  select case
    when p_period_kind = 'week' then (
      select max(pa.created_at + interval '28 days')
      from public.prize_awards pa
      where pa.player_id = p_player_id
        and pa.period_kind = 'week'
        and pa.status not in ('forfeited', 'disqualified')
        and pa.created_at + interval '28 days' > p_as_of
    )
    when p_period_kind = 'month' then (
      select max(pa.created_at + interval '60 days')
      from public.prize_awards pa
      where pa.player_id = p_player_id
        and pa.period_kind = 'month'
        and pa.status not in ('forfeited', 'disqualified')
        and pa.created_at + interval '60 days' > p_as_of
    )
    else null::timestamptz
  end;
$$;
grant execute on function public.player_prize_cooldown_until(uuid, text, timestamptz) to anon, authenticated, service_role;

-- Live Leaderboard RPC:
-- Tiebreaker order:
-- 1. Most Counted Pop Cans (1,000/day CT cap)
-- 2. Most Clean 3-Star Clears
-- 3. Fastest Cumulative Clean Daily Puzzle Time for the period (among same clean Daily clear counts / lowest average clean Daily time)
-- 4. Earliest timestamp reaching the score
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
    counted_xp, three_star_clears, play_days, clean_daily_count, clean_daily_total_ms, reached_at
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
        reached_at asc
    )::int,
    player_id, handle, home_county, prize_eligible,
    counted_xp, three_star_clears, play_days, clean_daily_count, clean_daily_total_ms, reached_at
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

  perform public.write_admin_audit(
    'leaderboard.close_period',
    'period_results',
    p_period_kind || ':' || p_period_key,
    format('Closed %s period %s (%s ranked row(s))', p_period_kind, p_period_key, v_inserted),
    jsonb_build_object('periodKind', p_period_kind, 'periodKey', p_period_key, 'rankedRows', v_inserted)
  );

  return v_inserted;
end;
$$;
revoke all on function public.close_leaderboard_period(text, text) from public, anon;
grant execute on function public.close_leaderboard_period(text, text) to authenticated, service_role;

create or replace function public.forfeit_or_dq_award(p_award_id uuid, p_new_status text, p_reason text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_old public.prize_awards;
  v_next record;
  v_new_id uuid;
begin
  if not public.is_trusted_operator() then
    raise exception 'Admin MFA (aal2) or trusted scheduled job required.';
  end if;
  if p_new_status not in ('forfeited', 'disqualified') then
    raise exception 'Invalid status %', p_new_status;
  end if;

  update public.prize_awards set status = p_new_status where id = p_award_id returning * into v_old;
  if v_old.id is null then return null; end if;

  if p_new_status = 'disqualified' then
    update public.period_results
    set disqualified = true, dq_reason = coalesce(p_reason, 'Failed verification')
    where period_kind = v_old.period_kind and period_key = v_old.period_key and player_id = v_old.player_id;
  end if;

  select * into v_next
  from public.period_results pr
  where pr.period_kind = v_old.period_kind
    and pr.period_key = v_old.period_key
    and pr.prize_eligible
    and not pr.disqualified
    and public.player_prize_cooldown_until(pr.player_id, v_old.period_kind, now()) is null
    and not exists (
      select 1 from public.prize_awards pa
      where pa.period_kind = pr.period_kind and pa.period_key = pr.period_key and pa.player_id = pr.player_id
    )
  order by pr.rank asc
  limit 1;

  if v_next.player_id is not null then
    insert into public.prize_awards (
      prize_id, period_kind, period_key, player_id, rank_finished, counted_xp, status
    ) values (
      v_old.prize_id, v_old.period_kind, v_old.period_key, v_next.player_id, v_next.rank, v_next.counted_xp, 'pending_review'
    ) returning id into v_new_id;
  end if;

  perform public.write_admin_audit(
    'prize_award.' || p_new_status,
    'prize_award',
    v_old.id::text,
    format('Marked award %s for %s %s; alternate award: %s', p_new_status, v_old.period_kind, v_old.period_key, coalesce(v_new_id::text, 'none')),
    jsonb_build_object(
      'periodKind', v_old.period_kind,
      'periodKey', v_old.period_key,
      'status', p_new_status,
      'reason', left(coalesce(p_reason, ''), 160),
      'alternateAwardId', v_new_id
    )
  );

  return v_new_id;
end;
$$;
revoke all on function public.forfeit_or_dq_award(uuid, text, text) from public, anon;
grant execute on function public.forfeit_or_dq_award(uuid, text, text) to authenticated, service_role;

create or replace function public.delete_my_player_data()
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_banned boolean := false;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select coalesce(banned, false) into v_banned
  from public.players
  where id = v_uid;

  delete from public.neighbor_referrals
  where inviter_id = v_uid or invitee_id = v_uid;

  delete from public.neighbor_invite_codes
  where player_id = v_uid;

  if v_banned then
    delete from public.xp_events where player_id = v_uid;
    delete from public.xp_daily where player_id = v_uid;
    delete from public.daily_clean_times where player_id = v_uid;
    update public.players
    set handle = 'Deleted_' || substr(replace(v_uid::text, '-', ''), 1, 10),
        home_county = 'Outside Iowa',
        prize_eligible = false,
        has_supporter_pass = false,
        updated_at = now()
    where id = v_uid;
  else
    delete from public.players where id = v_uid;
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.delete_my_player_data() from public, anon;
grant execute on function public.delete_my_player_data() to authenticated;
