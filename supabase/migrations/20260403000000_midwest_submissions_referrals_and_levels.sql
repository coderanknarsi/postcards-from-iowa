-- Postcards from the Midwest: submission provenance, Prize Board fairness config,
-- verified Level-3 Neighbor Referrals, and 100-level Chapter 1 level_meta seed.

-- 1. Submission provenance columns (state_code + photographer)
alter table public.submissions
  add column if not exists state_code text not null default 'IA' check (char_length(state_code) between 2 and 3);

alter table public.submissions
  add column if not exists photographer text not null default '' check (char_length(photographer) <= 60);

-- 2. Prize Board fairness: zero out Pop Cans for ads and photo approvals (rewarded with Coins on-device)
update public.xp_config
set ad_reward = 0,
    ad_daily_limit = 0,
    photo_approved = 0,
    photo_featured_bonus = 0,
    updated_at = now()
where id = 1;

-- 3. Shareable Neighbor Codes (maps a player's short code or leaderboard handle to their auth uid)
create table if not exists public.neighbor_invite_codes (
  code text primary key check (char_length(code) between 3 and 20 and code ~ '^[A-Z0-9_-]+$'),
  inviter_id uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists neighbor_invite_codes_inviter_idx on public.neighbor_invite_codes (inviter_id);
alter table public.neighbor_invite_codes enable row level security;
drop policy if exists "players read own invite codes" on public.neighbor_invite_codes;
create policy "players read own invite codes" on public.neighbor_invite_codes
  for select to authenticated using (inviter_id = auth.uid() or public.is_admin());

-- 4. Verified Level-3 Neighbor Referrals (+75 Coins on device, 0 Pop Cans — never touches Prize Boards)
create table if not exists public.neighbor_referrals (
  id uuid primary key default gen_random_uuid(),
  inviter_id uuid not null references auth.users on delete cascade,
  invitee_id uuid not null unique references auth.users on delete cascade,
  invite_code text not null check (char_length(invite_code) between 3 and 20),
  created_at timestamptz not null default now(),
  level3_verified_at timestamptz,
  check (inviter_id <> invitee_id)
);
create index if not exists neighbor_referrals_inviter_idx on public.neighbor_referrals (inviter_id, level3_verified_at);
alter table public.neighbor_referrals enable row level security;
drop policy if exists "players read own referrals" on public.neighbor_referrals;
create policy "players read own referrals" on public.neighbor_referrals
  for select to authenticated using (inviter_id = auth.uid() or invitee_id = auth.uid() or public.is_admin());

create or replace function public.register_invite_code(p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_clean text := upper(regexp_replace(coalesce(p_code, ''), '\s+', '', 'g'));
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;
  if char_length(v_clean) < 3 or char_length(v_clean) > 20 or v_clean !~ '^[A-Z0-9_-]+$' then
    raise exception 'Invalid Neighbor Code.';
  end if;
  insert into public.neighbor_invite_codes (code, inviter_id)
  values (v_clean, v_uid)
  on conflict (code) do nothing;
end;
$$;
revoke all on function public.register_invite_code(text) from public, anon;
grant execute on function public.register_invite_code(text) to authenticated;

create or replace function public.claim_neighbor_invite(p_code text, p_cleared_count int default 0) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_clean text := upper(regexp_replace(coalesce(p_code, ''), '\s+', '', 'g'));
  v_inviter uuid;
  v_row public.neighbor_referrals;
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;
  if char_length(v_clean) < 3 or char_length(v_clean) > 20 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_code');
  end if;

  select inviter_id into v_inviter from public.neighbor_invite_codes where code = v_clean;
  if v_inviter is null then
    select id into v_inviter from public.players where upper(handle) = v_clean limit 1;
  end if;
  if v_inviter is null or v_inviter = v_uid then
    return jsonb_build_object('ok', false, 'reason', 'not_found_or_self');
  end if;

  insert into public.neighbor_referrals (inviter_id, invitee_id, invite_code, level3_verified_at)
  values (
    v_inviter,
    v_uid,
    v_clean,
    case when coalesce(p_cleared_count, 0) >= 3 then now() else null end
  )
  on conflict (invitee_id) do update
    set level3_verified_at = coalesce(
      public.neighbor_referrals.level3_verified_at,
      case when coalesce(p_cleared_count, 0) >= 3 then now() else null end
    )
  returning * into v_row;

  return jsonb_build_object(
    'ok', true,
    'referralId', v_row.id,
    'verified', v_row.level3_verified_at is not null
  );
end;
$$;
revoke all on function public.claim_neighbor_invite(text, int) from public, anon;
grant execute on function public.claim_neighbor_invite(text, int) to authenticated;

create or replace function public.my_verified_referrals()
returns table (id uuid, invite_code text, verified_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.id, r.invite_code, r.level3_verified_at as verified_at
  from public.neighbor_referrals r
  where r.inviter_id = auth.uid()
    and r.level3_verified_at is not null
  order by r.level3_verified_at asc
  limit 200;
$$;
revoke all on function public.my_verified_referrals() from public, anon;
grant execute on function public.my_verified_referrals() to authenticated;

-- 5. Refresh level_meta for all 100 Chapter 1 campaign levels across the 10 Iowa Counties
insert into public.level_meta (level_key, level_id, tier, tiles, blocks, seed, min_clear_seconds) values
  ('madison-1', 1, 'Easy', 400, 26, 3098, 20),
  ('madison-2', 2, 'Easy', 400, 29, 25505, 20),
  ('madison-3', 3, 'Normal', 400, 37, 56716, 21),
  ('madison-4', 4, 'Normal', 400, 26, 79201, 20),
  ('madison-5', 5, 'Normal', 400, 28, 3337, 20),
  ('madison-6', 6, 'Normal', 400, 24, 26459, 19),
  ('madison-7', 7, 'Hard', 484, 29, 38086, 24),
  ('madison-8', 8, 'Hard', 484, 32, 64250, 24),
  ('madison-9', 9, 'Hard', 484, 34, 87671, 24),
  ('madison-10', 10, 'Super Hard', 576, 43, 9113, 29),
  ('warren-1', 11, 'Easy', 400, 30, 36090, 20),
  ('warren-2', 12, 'Easy', 400, 28, 77933, 20),
  ('warren-3', 13, 'Normal', 400, 31, 85634, 20),
  ('warren-4', 14, 'Easy', 400, 23, 74622, 19),
  ('warren-5', 15, 'Normal', 400, 32, 27424, 21),
  ('warren-6', 16, 'Easy', 400, 27, 52309, 20),
  ('warren-7', 17, 'Hard', 484, 33, 75106, 24),
  ('warren-8', 18, 'Hard', 484, 28, 28161, 23),
  ('warren-9', 19, 'Hard', 484, 20, 50750, 22),
  ('warren-10', 20, 'Super Hard', 576, 34, 11497, 28),
  ('marion-1', 21, 'Easy', 400, 21, 56044, 19),
  ('marion-2', 22, 'Easy', 400, 30, 8770, 20),
  ('marion-3', 23, 'Easy', 400, 35, 36904, 21),
  ('marion-4', 24, 'Normal', 400, 32, 15009, 21),
  ('marion-5', 25, 'Normal', 400, 25, 31749, 20),
  ('marion-6', 26, 'Normal', 400, 35, 24388, 21),
  ('marion-7', 27, 'Hard', 484, 31, 84327, 24),
  ('marion-8', 28, 'Hard', 484, 31, 85064, 24),
  ('marion-9', 29, 'Hard', 484, 32, 63710, 24),
  ('marion-10', 30, 'Super Hard', 576, 26, 10274, 27),
  ('wapello-1', 31, 'Easy', 400, 29, 319, 20),
  ('wapello-2', 32, 'Easy', 400, 21, 80485, 19),
  ('wapello-3', 33, 'Easy', 400, 24, 90276, 19),
  ('wapello-4', 34, 'Easy', 400, 23, 33137, 19),
  ('wapello-5', 35, 'Normal', 400, 37, 3252, 21),
  ('wapello-6', 36, 'Normal', 400, 24, 57722, 19),
  ('wapello-7', 37, 'Hard', 484, 32, 47624, 24),
  ('wapello-8', 38, 'Hard', 484, 32, 1488, 24),
  ('wapello-9', 39, 'Hard', 484, 35, 70797, 24),
  ('wapello-10', 40, 'Super Hard', 576, 41, 1012, 29),
  ('polk-1', 41, 'Easy', 400, 24, 2458, 19),
  ('polk-2', 42, 'Easy', 400, 24, 44324, 19),
  ('polk-3', 43, 'Easy', 400, 29, 30370, 20),
  ('polk-4', 44, 'Hard', 400, 23, 17, 19),
  ('polk-5', 45, 'Easy', 400, 34, 85764, 21),
  ('polk-6', 46, 'Normal', 400, 35, 95324, 21),
  ('polk-7', 47, 'Hard', 484, 31, 40196, 24),
  ('polk-8', 48, 'Hard', 576, 38, 964, 29),
  ('polk-9', 49, 'Hard', 576, 25, 10402, 27),
  ('polk-10', 50, 'Super Hard', 576, 38, 19230, 29),
  ('story-1', 51, 'Easy', 400, 26, 31225, 20),
  ('story-2', 52, 'Easy', 400, 28, 7259, 20),
  ('story-3', 53, 'Normal', 400, 29, 21798, 20),
  ('story-4', 54, 'Normal', 400, 24, 67776, 19),
  ('story-5', 55, 'Easy', 400, 30, 20229, 20),
  ('story-6', 56, 'Hard', 400, 31, 95912, 20),
  ('story-7', 57, 'Hard', 484, 36, 55824, 25),
  ('story-8', 58, 'Hard', 484, 33, 21888, 24),
  ('story-9', 59, 'Hard', 576, 41, 9658, 29),
  ('story-10', 60, 'Super Hard', 576, 26, 15226, 27),
  ('boone-1', 61, 'Easy', 400, 24, 6163, 19),
  ('boone-2', 62, 'Easy', 400, 28, 80152, 20),
  ('boone-3', 63, 'Normal', 400, 25, 62012, 20),
  ('boone-4', 64, 'Easy', 400, 40, 2945, 22),
  ('boone-5', 65, 'Normal', 400, 20, 60969, 19),
  ('boone-6', 66, 'Easy', 400, 32, 50263, 21),
  ('boone-7', 67, 'Hard', 484, 20, 25752, 22),
  ('boone-8', 68, 'Hard', 484, 23, 12485, 23),
  ('boone-9', 69, 'Hard', 484, 34, 81965, 24),
  ('boone-10', 70, 'Super Hard', 576, 41, 10552, 29),
  ('dickinson-1', 71, 'Easy', 400, 25, 83432, 20),
  ('dickinson-2', 72, 'Easy', 400, 31, 55247, 20),
  ('dickinson-3', 73, 'Normal', 400, 37, 65444, 21),
  ('dickinson-4', 74, 'Normal', 400, 25, 48654, 20),
  ('dickinson-5', 75, 'Normal', 400, 40, 26858, 22),
  ('dickinson-6', 76, 'Easy', 400, 35, 4282, 21),
  ('dickinson-7', 77, 'Hard', 484, 31, 24629, 24),
  ('dickinson-8', 78, 'Hard', 484, 35, 72981, 24),
  ('dickinson-9', 79, 'Hard', 484, 34, 10663, 24),
  ('dickinson-10', 80, 'Super Hard', 576, 31, 64869, 28),
  ('allamakee-1', 81, 'Easy', 400, 24, 58970, 19),
  ('allamakee-2', 82, 'Easy', 400, 30, 84744, 20),
  ('allamakee-3', 83, 'Normal', 400, 28, 50120, 20),
  ('allamakee-4', 84, 'Normal', 400, 33, 72137, 21),
  ('allamakee-5', 85, 'Easy', 400, 30, 44305, 20),
  ('allamakee-6', 86, 'Normal', 400, 39, 15326, 22),
  ('allamakee-7', 87, 'Hard', 484, 34, 97026, 24),
  ('allamakee-8', 88, 'Hard', 484, 30, 20356, 24),
  ('allamakee-9', 89, 'Hard', 484, 33, 35454, 24),
  ('allamakee-10', 90, 'Super Hard', 576, 34, 63135, 28),
  ('dubuque-1', 91, 'Easy', 400, 23, 75116, 19),
  ('dubuque-2', 92, 'Easy', 400, 24, 94390, 19),
  ('dubuque-3', 93, 'Normal', 400, 27, 29267, 20),
  ('dubuque-4', 94, 'Easy', 400, 24, 90002, 19),
  ('dubuque-5', 95, 'Normal', 400, 36, 76239, 21),
  ('dubuque-6', 96, 'Normal', 400, 28, 27273, 20),
  ('dubuque-7', 97, 'Hard', 484, 33, 57639, 24),
  ('dubuque-8', 98, 'Hard', 484, 33, 79526, 24),
  ('dubuque-9', 99, 'Hard', 484, 29, 51265, 24),
  ('dubuque-10', 100, 'Super Hard', 576, 32, 7930, 28)
on conflict (level_key) do update set
  level_id = excluded.level_id,
  tier = excluded.tier,
  tiles = excluded.tiles,
  blocks = excluded.blocks,
  seed = excluded.seed,
  min_clear_seconds = excluded.min_clear_seconds;
