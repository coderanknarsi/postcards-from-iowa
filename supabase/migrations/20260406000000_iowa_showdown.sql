-- Iowa Showdown (1v1 Asynchronous Skill Duel Mode)
-- Adds ghost-run storage, Arena profile/streak/league persistence, anonymized matchmaking RPC,
-- and 'showdown_win' Pop Cans ledger support. Safe to re-run (idempotent).

-- 1. Allow 'showdown_win' in public.xp_events (Win 3 = +75 Pop Cans, Win 5 = +150 Pop Cans).
alter table public.xp_events
  drop constraint if exists xp_events_kind_check;

alter table public.xp_events
  add constraint xp_events_kind_check check (kind in (
    'first_clear',
    'three_star_bonus',
    'replay_clear',
    'daily_clear',
    'daily_speed',
    'neighbor_clear',
    'showdown_win',
    'ad_reward',
    'county_complete',
    'photo_approved',
    'photo_featured'
  ));

-- 2. Recorded 1v1 Showdown ghost runs for asynchronous matchmaking.
create table if not exists public.showdown_runs (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references auth.users (id) on delete cascade,
  handle text not null check (char_length(handle) between 2 and 24),
  county text not null default 'Polk' check (char_length(county) between 2 and 40),
  board_seed text not null check (char_length(board_seed) between 1 and 80),
  score int not null check (score >= 0 and score <= 50000),
  stars int not null check (stars in (0, 2, 3)),
  elapsed_ms int not null check (elapsed_ms >= 1000 and elapsed_ms <= 3600000),
  moves_used int not null check (moves_used >= 0 and moves_used <= 5000),
  created_at timestamptz not null default now()
);

create index if not exists showdown_runs_seed_score_idx
  on public.showdown_runs (board_seed, score desc, elapsed_ms asc);

create index if not exists showdown_runs_player_created_idx
  on public.showdown_runs (player_id, created_at desc);

alter table public.showdown_runs enable row level security;

drop policy if exists "authenticated insert own showdown_runs" on public.showdown_runs;
create policy "authenticated insert own showdown_runs"
  on public.showdown_runs for insert to authenticated
  with check (auth.uid() = player_id);

drop policy if exists "authenticated read opponent showdown_runs" on public.showdown_runs;
create policy "authenticated read opponent showdown_runs"
  on public.showdown_runs for select to authenticated
  using (true);

-- Anonymized ghost matchmaking helper (strips player_id and picks a real opponent run near target_score).
create or replace function public.match_showdown_ghost(
  p_board_seed text,
  p_target_score int default 2400
) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_row record;
begin
  select
    r.id,
    r.handle,
    r.county,
    r.board_seed,
    r.score,
    r.stars,
    r.elapsed_ms,
    r.moves_used,
    r.created_at
  into v_row
  from public.showdown_runs r
  where r.board_seed = p_board_seed
    and (v_uid is null or r.player_id <> v_uid)
  order by abs(r.score - coalesce(p_target_score, 2400)) asc, r.created_at desc
  limit 1;

  if v_row is null then
    return null;
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'handle', v_row.handle,
    'county', v_row.county,
    'board_seed', v_row.board_seed,
    'score', v_row.score,
    'stars', v_row.stars,
    'elapsed_ms', v_row.elapsed_ms,
    'moves_used', v_row.moves_used,
    'created_at', v_row.created_at
  );
end;
$$;
grant execute on function public.match_showdown_ghost(text, int) to anon, authenticated;

-- 3. Per-player Showdown streak, weekly trophies & League standing.
create table if not exists public.showdown_profiles (
  player_id uuid primary key references auth.users (id) on delete cascade,
  current_streak int not null default 0 check (current_streak between 0 and 5),
  best_streak int not null default 0 check (best_streak >= 0),
  weekly_trophies int not null default 0 check (weekly_trophies >= 0),
  league text not null default 'clover' check (league in ('clover', 'prairie', 'heartland', 'blue_ribbon')),
  wins int not null default 0 check (wins >= 0),
  losses int not null default 0 check (losses >= 0),
  updated_at timestamptz not null default now()
);

create index if not exists showdown_profiles_league_trophies_idx
  on public.showdown_profiles (league, weekly_trophies desc);

alter table public.showdown_profiles enable row level security;

drop policy if exists "authenticated read own showdown_profiles" on public.showdown_profiles;
create policy "authenticated read own showdown_profiles"
  on public.showdown_profiles for select to authenticated
  using (auth.uid() = player_id or public.is_admin());

drop policy if exists "authenticated insert own showdown_profiles" on public.showdown_profiles;
create policy "authenticated insert own showdown_profiles"
  on public.showdown_profiles for insert to authenticated
  with check (auth.uid() = player_id);

drop policy if exists "authenticated update own showdown_profiles" on public.showdown_profiles;
create policy "authenticated update own showdown_profiles"
  on public.showdown_profiles for update to authenticated
  using (auth.uid() = player_id)
  with check (auth.uid() = player_id);

-- 4. Keep Play Store self-service account deletion complete for Showdown data.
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

  delete from public.showdown_runs where player_id = v_uid;
  delete from public.showdown_profiles where player_id = v_uid;

  delete from public.neighbor_referrals
  where inviter_id = v_uid or invitee_id = v_uid;

  delete from public.neighbor_invite_codes
  where inviter_id = v_uid;

  if v_banned then
    delete from public.xp_events where player_id = v_uid;
    delete from public.xp_daily where player_id = v_uid;
    update public.players
    set handle = 'Deleted_' || substr(replace(v_uid::text, '-', ''), 1, 10),
        home_county = 'Outside Iowa',
        prize_eligible = false,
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
