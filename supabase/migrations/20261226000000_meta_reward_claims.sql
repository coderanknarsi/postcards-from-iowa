-- Additive migration for Gameplay Project 9:
-- Server-authoritative idempotent claim protection for Daily Mail, Daily Road Trip Missions,
-- and The Great Iowa Road Trip (weekly track).
--
-- Safety guarantees:
-- 1. Strictly ZERO Pop Cans (`pop_cans_awarded = 0` check constraint enforced in PostgreSQL).
-- 2. Unique `(player_id, claim_key)` prevents duplicate claims across reinstalls or devices.
-- 3. Partial unique `(player_id, period_key)` on `daily_mail` enforces at most 1 Daily Mail claim
--    per America/Chicago calendar day even if local client storage was cleared.
-- 4. All writes go through SECURITY DEFINER `claim_meta_reward(...)` with America/Chicago period
--    verification and per-category Coin/Booster/Sweet Corn caps.

create table if not exists public.player_meta_reward_claims (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references auth.users on delete cascade,
  claim_key text not null check (char_length(btrim(claim_key)) between 4 and 120),
  claim_category text not null check (
    claim_category in ('daily_mail', 'daily_mission', 'daily_mission_bonus', 'weekly_roadtrip')
  ),
  period_key text not null check (period_key ~ '^\d{4}-\d{2}-\d{2}$'),
  coins_awarded int not null default 0 check (coins_awarded >= 0 and coins_awarded <= 100),
  boosters_awarded int not null default 0 check (boosters_awarded >= 0 and boosters_awarded <= 1),
  diesel_awarded int not null default 0 check (diesel_awarded >= 0 and diesel_awarded <= 1),
  pop_cans_awarded int not null default 0 check (pop_cans_awarded = 0),
  stamp_id text,
  claimed_at timestamptz not null default now(),
  unique (player_id, claim_key)
);

-- At most one Daily Mail claim per authenticated player per America/Chicago calendar day.
create unique index if not exists player_meta_reward_claims_daily_mail_day_uidx
  on public.player_meta_reward_claims (player_id, period_key)
  where claim_category = 'daily_mail';

create index if not exists player_meta_reward_claims_player_claimed_idx
  on public.player_meta_reward_claims (player_id, claimed_at desc);

alter table public.player_meta_reward_claims enable row level security;

drop policy if exists "players read own meta reward claims" on public.player_meta_reward_claims;
create policy "players read own meta reward claims"
  on public.player_meta_reward_claims for select to authenticated
  using (player_id = auth.uid() or public.is_admin());

-- Server-authoritative idempotent claim RPC (enforces America/Chicago period, caps, and 0 Pop Cans).
create or replace function public.claim_meta_reward(
  p_claim_key text,
  p_claim_category text,
  p_period_key text,
  p_coins int default 0,
  p_boosters int default 0,
  p_diesel int default 0,
  p_stamp_id text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_key text := btrim(coalesce(p_claim_key, ''));
  v_cat text := lower(btrim(coalesce(p_claim_category, '')));
  v_period text := btrim(coalesce(p_period_key, ''));
  v_today date := public.chicago_today();
  v_expected_period text;
  v_max_coins int := 0;
  v_max_boosters int := 0;
  v_max_diesel int := 0;
  v_coins int := greatest(0, coalesce(p_coins, 0));
  v_boosters int := greatest(0, coalesce(p_boosters, 0));
  v_diesel int := greatest(0, coalesce(p_diesel, 0));
  v_inserted public.player_meta_reward_claims;
begin
  if v_uid is null then
    raise exception 'Authentication required to claim synced rewards.';
  end if;
  if char_length(v_key) < 4 or char_length(v_key) > 120 then
    raise exception 'Invalid claim key.';
  end if;
  if v_cat not in ('daily_mail', 'daily_mission', 'daily_mission_bonus', 'weekly_roadtrip') then
    raise exception 'Invalid meta reward category.';
  end if;

  if v_cat = 'weekly_roadtrip' then
    v_expected_period := to_char(public.chicago_week_start(v_today), 'YYYY-MM-DD');
    v_max_coins := 100;
    v_max_boosters := 1;
    v_max_diesel := 1;
  elsif v_cat = 'daily_mail' then
    v_expected_period := to_char(v_today, 'YYYY-MM-DD');
    v_max_coins := 60;
    v_max_boosters := 1;
    v_max_diesel := 1;
  elsif v_cat = 'daily_mission' then
    v_expected_period := to_char(v_today, 'YYYY-MM-DD');
    v_max_coins := 20;
    v_max_boosters := 0;
    v_max_diesel := 0;
  else -- daily_mission_bonus
    v_expected_period := to_char(v_today, 'YYYY-MM-DD');
    v_max_coins := 40;
    v_max_boosters := 0;
    v_max_diesel := 0;
  end if;

  if v_period <> v_expected_period then
    return jsonb_build_object(
      'claimed', false,
      'alreadyClaimed', false,
      'reason', 'period_mismatch',
      'expectedPeriod', v_expected_period,
      'coins', 0,
      'boosters', 0,
      'diesel', 0,
      'popCans', 0
    );
  end if;

  v_coins := least(v_coins, v_max_coins);
  v_boosters := least(v_boosters, v_max_boosters);
  v_diesel := least(v_diesel, v_max_diesel);

  insert into public.player_meta_reward_claims (
    player_id,
    claim_key,
    claim_category,
    period_key,
    coins_awarded,
    boosters_awarded,
    diesel_awarded,
    pop_cans_awarded,
    stamp_id
  ) values (
    v_uid,
    v_key,
    v_cat,
    v_period,
    v_coins,
    v_boosters,
    v_diesel,
    0,
    nullif(btrim(coalesce(p_stamp_id, '')), '')
  )
  on conflict do nothing
  returning * into v_inserted;

  if v_inserted.id is null then
    return jsonb_build_object(
      'claimed', false,
      'alreadyClaimed', true,
      'claimKey', v_key,
      'coins', 0,
      'boosters', 0,
      'diesel', 0,
      'popCans', 0
    );
  end if;

  return jsonb_build_object(
    'claimed', true,
    'alreadyClaimed', false,
    'claimKey', v_inserted.claim_key,
    'coins', v_inserted.coins_awarded,
    'boosters', v_inserted.boosters_awarded,
    'diesel', v_inserted.diesel_awarded,
    'popCans', 0
  );
end;
$$;

revoke all on function public.claim_meta_reward(text, text, text, int, int, int, text) from public, anon;
grant execute on function public.claim_meta_reward(text, text, text, int, int, int, text) to authenticated;

-- Hydrate recent claims when a player reinstalls or signs in on a second device.
create or replace function public.list_my_meta_reward_claims(
  p_since date default null
) returns table (
  claim_key text,
  claim_category text,
  period_key text,
  stamp_id text,
  claimed_at timestamptz
)
language sql security definer set search_path = public as $$
  select
    c.claim_key,
    c.claim_category,
    c.period_key,
    c.stamp_id,
    c.claimed_at
  from public.player_meta_reward_claims c
  where c.player_id = auth.uid()
    and (p_since is null or c.claimed_at >= p_since::timestamptz)
  order by c.claimed_at desc
  limit 200;
$$;

revoke all on function public.list_my_meta_reward_claims(date) from public, anon;
grant execute on function public.list_my_meta_reward_claims(date) to authenticated;

-- Extend self-service player data deletion RPC to clean up meta reward claims too.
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

  delete from public.player_meta_reward_claims where player_id = v_uid;
  delete from public.player_private_contact where player_id = v_uid;
  delete from public.player_notification_prefs where user_id = v_uid;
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
