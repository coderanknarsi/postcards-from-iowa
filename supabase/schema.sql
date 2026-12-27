-- Postcards from Iowa: player photo submissions and featured Daily Puzzles.
-- Run once in the Supabase SQL editor (Dashboard -> SQL -> New query). Safe to re-run.
-- See supabase/README.md for the full setup.

-- ---------- admins ----------
-- Reviewers sign in to the private Operations Console with a Supabase Auth account listed here + verified TOTP MFA (aal2).
create table if not exists public.admins (
  user_id uuid primary key references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  label text not null default 'Owner' check (char_length(label) <= 80)
);
alter table public.admins add column if not exists created_at timestamptz not null default now();
alter table public.admins add column if not exists label text not null default 'Owner';
alter table public.admins enable row level security;
drop policy if exists "admins read own row" on public.admins;
create policy "admins read own row" on public.admins for select to authenticated using (user_id = auth.uid());

-- Pre-MFA membership check: lets the signed-in owner confirm they are allowlisted before completing TOTP enrollment/challenge.
-- Never use is_admin_member() in data/storage RLS policies; all privileged reads & writes require is_admin() (aal2).
create or replace function public.is_admin_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;
revoke all on function public.is_admin_member() from public, anon;
grant execute on function public.is_admin_member() to authenticated;

-- Full admin check: requires BOTH allowlist membership in public.admins AND verified MFA assurance level (aal2).
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
    and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2';
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated, service_role;

-- Trusted operator check for scheduled jobs / Edge Functions (service_role or postgres cron) OR an aal2-authenticated admin.
create or replace function public.is_trusted_operator() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin()
    or coalesce(auth.role(), '') = 'service_role'
    or current_user in ('postgres', 'supabase_admin');
$$;
revoke all on function public.is_trusted_operator() from public, anon;
grant execute on function public.is_trusted_operator() to authenticated, service_role;

-- ---------- append-only admin audit log (non-PII operational history) ----------
create table if not exists public.admin_audit_log (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  actor_id uuid references auth.users on delete set null,
  actor_email text not null default '' check (char_length(actor_email) <= 160),
  action text not null check (char_length(action) between 2 and 80),
  entity_type text not null check (char_length(entity_type) between 2 and 60),
  entity_id text not null default '' check (char_length(entity_id) <= 120),
  summary text not null default '' check (char_length(summary) <= 300),
  meta jsonb not null default '{}'::jsonb
);
create index if not exists admin_audit_log_created_idx on public.admin_audit_log (created_at desc);
alter table public.admin_audit_log enable row level security;
drop policy if exists "admins read audit log" on public.admin_audit_log;
create policy "admins read audit log" on public.admin_audit_log for select to authenticated using (public.is_admin());

create or replace function public.prevent_audit_log_mutation() returns trigger
language plpgsql set search_path = public as $$
begin
  raise exception 'admin_audit_log is append-only and cannot be modified or deleted.';
end;
$$;
drop trigger if exists trg_prevent_audit_log_mutation on public.admin_audit_log;
create trigger trg_prevent_audit_log_mutation
  before update or delete on public.admin_audit_log
  for each row execute function public.prevent_audit_log_mutation();

-- Internal-only helper invoked from security-definer RPCs and database triggers (not callable directly by clients).
create or replace function public.write_admin_audit(
  p_action text,
  p_entity_type text,
  p_entity_id text,
  p_summary text,
  p_meta jsonb default '{}'::jsonb
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  -- Zero PII in admin_audit_log: record only the authenticated actor UUID, never email addresses.
  insert into public.admin_audit_log (actor_id, actor_email, action, entity_type, entity_id, summary, meta)
  values (
    v_uid,
    '',
    left(coalesce(p_action, 'mutation'), 80),
    left(coalesce(p_entity_type, 'record'), 60),
    left(coalesce(p_entity_id, ''), 120),
    left(coalesce(p_summary, ''), 300),
    coalesce(p_meta, '{}'::jsonb)
  );
end;
$$;
revoke all on function public.write_admin_audit(text, text, text, text, jsonb) from public, anon, authenticated;

-- ---------- player submissions (private review queue) ----------
create table if not exists public.submissions (
  id uuid primary key,
  created_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  title text not null check (char_length(title) between 3 and 60),
  county text not null check (char_length(county) between 3 and 40),
  town text not null default '' check (char_length(town) <= 40),
  story text not null default '' check (char_length(story) <= 280),
  credit text not null check (char_length(credit) between 1 and 40),
  rights_confirmed boolean not null check (rights_confirmed),
  photo_path text not null,
  width int not null check (width between 320 and 4096),
  height int not null check (height between 320 and 4096),
  focus_x real not null default 0.5,
  focus_y real not null default 0.5,
  zoom real not null default 1,
  -- Reviewer-only fields:
  review_note text,
  studio jsonb,
  slug text,
  featured_on date
);
alter table public.submissions enable row level security;

-- Players (anonymous) can only add a pending submission pointing at their own uploaded photo. They can't read the queue.
drop policy if exists "players submit" on public.submissions;
create policy "players submit" on public.submissions for insert to anon, authenticated
  with check (
    status = 'pending' and review_note is null and studio is null and featured_on is null
    and photo_path = 'pending/' || id::text || '.jpg'
  );
drop policy if exists "admins read submissions" on public.submissions;
create policy "admins read submissions" on public.submissions for select to authenticated using (public.is_admin());
drop policy if exists "admins update submissions" on public.submissions;
create policy "admins update submissions" on public.submissions for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admins delete submissions" on public.submissions;
create policy "admins delete submissions" on public.submissions for delete to authenticated using (public.is_admin());

-- ---------- Neighbor Gallery / Community Photos (public, read-only for players) ----------
create table if not exists public.community_photos (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid unique references public.submissions (id) on delete set null,
  title text not null check (char_length(title) between 2 and 80),
  town text not null default '' check (char_length(town) <= 40),
  county text not null check (char_length(county) between 3 and 40),
  story text not null default '' check (char_length(story) <= 320),
  -- Public credit shown on the Polaroid/postcard, e.g. 'Jane from Winterset' (first name + town only).
  credit text not null check (char_length(credit) between 1 and 60),
  photo_path text not null, -- path in the public 'featured' bucket (e.g. gallery/<id>.jpg)
  width int not null default 1080 check (width between 120 and 8192),
  height int not null default 1080 check (height between 120 and 8192),
  show_on_home boolean not null default true,
  show_between_levels boolean not null default true,
  active boolean not null default true,
  published_at timestamptz not null default now()
);
create index if not exists community_photos_published_idx on public.community_photos (published_at desc);
alter table public.community_photos enable row level security;

drop policy if exists "everyone reads active community photos" on public.community_photos;
create policy "everyone reads active community photos" on public.community_photos for select to anon, authenticated
  using (active = true or public.is_admin());
drop policy if exists "admins manage community photos" on public.community_photos;
create policy "admins manage community photos" on public.community_photos for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Lets a player's app check the status of the submissions it sent (by their random ids) without reading the queue.
drop function if exists public.submission_statuses(uuid[]);
create or replace function public.submission_statuses(ids uuid[])
returns table (id uuid, status text, featured_on date, gallery_published boolean)
language sql stable security definer set search_path = public as $$
  select
    s.id,
    s.status,
    s.featured_on,
    exists (
      select 1 from public.community_photos cp
      where cp.submission_id = s.id and cp.active = true
    ) as gallery_published
  from public.submissions s
  where s.id = any (ids[1:50]);
$$;
grant execute on function public.submission_statuses(uuid[]) to anon, authenticated;

-- ---------- featured Daily Puzzles (public, read-only for players) ----------
create table if not exists public.featured_puzzles (
  day date primary key,
  title text not null,
  town text not null default '',
  county text not null,
  story text not null default '',
  -- Public credit shown on the postcard, e.g. 'Jane from Winterset' (first name + town only).
  credit text not null,
  art jsonb not null,       -- { rows: string[], legend: Record<string, '#rrggbb'> }
  settings jsonb not null,  -- Level Studio settings (size, tier, frame, ...)
  seed int not null,        -- verified tray seed (solver + real-engine replay)
  photo_path text not null, -- path in the public 'featured' bucket
  submission_id uuid references public.submissions (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.featured_puzzles enable row level security;

-- Players can read puzzles up to tomorrow (covers every US time zone); future days stay hidden.
drop policy if exists "everyone reads published puzzles" on public.featured_puzzles;
create policy "everyone reads published puzzles" on public.featured_puzzles for select to anon, authenticated
  using (day <= current_date + 1 or public.is_admin());
drop policy if exists "admins manage puzzles" on public.featured_puzzles;
create policy "admins manage puzzles" on public.featured_puzzles for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------- storage ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('submissions', 'submissions', false, 3145728, array['image/jpeg']),
  ('featured', 'featured', true, 3145728, array['image/jpeg']),
  -- Sponsor logos: PNG/WebP only (never SVG to prevent embedded script risk), max 128 KB.
  ('sponsors', 'sponsors', true, 131072, array['image/png', 'image/webp'])
on conflict (id) do update
  set file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "players upload submission photos" on storage.objects;
create policy "players upload submission photos" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'submissions' and (storage.foldername(name))[1] = 'pending');
drop policy if exists "admins read submission photos" on storage.objects;
create policy "admins read submission photos" on storage.objects for select to authenticated
  using (bucket_id = 'submissions' and public.is_admin());
drop policy if exists "admins delete submission photos" on storage.objects;
create policy "admins delete submission photos" on storage.objects for delete to authenticated
  using (bucket_id = 'submissions' and public.is_admin());
-- Featured photos are public to read (bucket is public); only admins write them.
drop policy if exists "admins manage featured photos" on storage.objects;
create policy "admins manage featured photos" on storage.objects for all to authenticated
  using (bucket_id = 'featured' and public.is_admin()) with check (bucket_id = 'featured' and public.is_admin());
drop policy if exists "admins manage sponsor logos" on storage.objects;
create policy "admins manage sponsor logos" on storage.objects for all to authenticated
  using (bucket_id = 'sponsors' and public.is_admin()) with check (bucket_id = 'sponsors' and public.is_admin());

-- ============================================================================
-- POP CANS (XP) + SPONSORED PRIZE LEADERBOARDS
-- ============================================================================

-- ---------- America/Chicago (Iowa Central Time) helpers ----------
create or replace function public.chicago_today() returns date
language sql stable set search_path = public as $$
  select (now() at time zone 'America/Chicago')::date;
$$;

create or replace function public.chicago_week_start(d date) returns date
language sql immutable set search_path = public as $$
  select date_trunc('week', d::timestamp)::date;
$$;

create or replace function public.chicago_month_key(d date) returns text
language sql immutable set search_path = public as $$
  select to_char(d, 'YYYY-MM');
$$;

create or replace function public.chicago_year_key(d date) returns text
language sql immutable set search_path = public as $$
  select to_char(d, 'YYYY');
$$;

-- ---------- Tunable Pop Cans config ----------
create table if not exists public.xp_config (
  id int primary key default 1 check (id = 1),
  first_clear int not null default 100,
  three_star_bonus int not null default 50,
  replay_easy int not null default 10,
  replay_normal int not null default 20,
  replay_hard int not null default 30,
  replay_super_hard int not null default 40,
  replay_min int not null default 5,
  daily_base int not null default 150,
  daily_streak_step int not null default 10,
  daily_streak_max int not null default 70,
  neighbor_clear int not null default 100,
  ad_reward int not null default 0,
  ad_daily_limit int not null default 0,
  county_complete int not null default 300,
  photo_approved int not null default 0,
  photo_featured_bonus int not null default 0,
  daily_counted_cap int not null default 1000,
  ad_require_ssv boolean not null default false,
  require_play_integrity boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.xp_config (id) values (1) on conflict (id) do nothing;
alter table public.xp_config enable row level security;
drop policy if exists "everyone reads xp_config" on public.xp_config;
create policy "everyone reads xp_config" on public.xp_config for select to anon, authenticated using (true);
drop policy if exists "admins manage xp_config" on public.xp_config;
create policy "admins manage xp_config" on public.xp_config for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------- Level plausibility metadata (seeded via scripts/seed-leaderboard-meta.mjs) ----------
create table if not exists public.level_meta (
  level_key text primary key,
  level_id int not null,
  tier text not null check (tier in ('Easy', 'Normal', 'Hard', 'Super Hard')),
  tiles int not null check (tiles > 0),
  blocks int not null check (blocks > 0),
  seed int not null,
  min_clear_seconds int not null check (min_clear_seconds >= 3)
);
alter table public.level_meta enable row level security;
drop policy if exists "everyone reads level_meta" on public.level_meta;
create policy "everyone reads level_meta" on public.level_meta for select to anon, authenticated using (true);
drop policy if exists "admins manage level_meta" on public.level_meta;
create policy "admins manage level_meta" on public.level_meta for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------- Players (Supabase Anonymous Auth uid) ----------
create table if not exists public.players (
  id uuid primary key references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  handle text not null check (char_length(handle) between 3 and 20 and handle ~ '^[A-Za-z0-9_]+$'),
  home_county text not null default 'Outside Iowa' check (char_length(home_county) between 3 and 40),
  age_13_confirmed boolean not null default true check (age_13_confirmed),
  prize_eligible boolean not null default false,
  has_supporter_pass boolean not null default false,
  integrity_verified boolean not null default false,
  device_hash text,
  banned boolean not null default false,
  ban_reason text
);
create unique index if not exists players_handle_lower_idx on public.players (lower(handle));
alter table public.players enable row level security;
drop policy if exists "players read own profile" on public.players;
create policy "players read own profile" on public.players for select to authenticated using (id = auth.uid() or public.is_admin());
drop policy if exists "admins update players" on public.players;
create policy "admins update players" on public.players for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Controlled profile create/update so players can never edit banned or integrity_verified directly.
drop function if exists public.upsert_player_profile(text, text, boolean, boolean);
drop function if exists public.upsert_player_profile(text, text, boolean, boolean, boolean);
create or replace function public.upsert_player_profile(
  p_handle text,
  p_home_county text,
  p_age_13 boolean,
  p_prize_eligible boolean,
  p_has_supporter_pass boolean default null,
  p_contact_email text default null,
  p_publicity_consent boolean default false,
  p_social_handle text default null
) returns public.players
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_clean text := btrim(coalesce(p_handle, ''));
  v_lower text := lower(v_clean);
  v_county text := btrim(coalesce(p_home_county, 'Outside Iowa'));
  v_eligible boolean := coalesce(p_prize_eligible, false) and v_county <> 'Outside Iowa';
  v_email text := btrim(coalesce(p_contact_email, ''));
  v_social text := left(btrim(coalesce(p_social_handle, '')), 80);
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
  if v_email <> '' and (char_length(v_email) > 160 or v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'Please enter a valid contact email address.';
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

  if v_eligible and v_email <> '' then
    insert into public.player_private_contact (player_id, contact_email, social_handle, publicity_consent, updated_at)
    values (v_uid, v_email, v_social, coalesce(p_publicity_consent, false), now())
    on conflict (player_id) do update
      set contact_email = excluded.contact_email,
          social_handle = case when excluded.social_handle <> '' then excluded.social_handle else public.player_private_contact.social_handle end,
          publicity_consent = excluded.publicity_consent or public.player_private_contact.publicity_consent,
          updated_at = now();
  end if;

  return v_row;
end;
$$;
grant execute on function public.upsert_player_profile(text, text, boolean, boolean, boolean, text, boolean, text) to authenticated;

-- Private Prize Board contact info (only readable by the player themselves or aal2 admins; never public).
create table if not exists public.player_private_contact (
  player_id uuid primary key references public.players (id) on delete cascade,
  contact_email text not null check (
    char_length(contact_email) between 5 and 160
    and contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
  ),
  social_handle text not null default '' check (char_length(social_handle) <= 80),
  publicity_consent boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.player_private_contact enable row level security;
drop policy if exists "players and admins read private contact" on public.player_private_contact;
create policy "players and admins read private contact"
  on public.player_private_contact for select to authenticated
  using (player_id = auth.uid() or public.is_admin());
drop policy if exists "players manage own private contact" on public.player_private_contact;
create policy "players manage own private contact"
  on public.player_private_contact for insert to authenticated
  with check (player_id = auth.uid());
drop policy if exists "players update own private contact" on public.player_private_contact;
create policy "players update own private contact"
  on public.player_private_contact for update to authenticated
  using (player_id = auth.uid()) with check (player_id = auth.uid());
drop policy if exists "players and admins delete private contact" on public.player_private_contact;
create policy "players and admins delete private contact"
  on public.player_private_contact for delete to authenticated
  using (player_id = auth.uid() or public.is_admin());

create or replace function public.get_my_private_contact() returns jsonb
language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() is null then null
    else (
      select jsonb_build_object(
        'contactEmail', c.contact_email,
        'socialHandle', c.social_handle,
        'publicityConsent', c.publicity_consent,
        'updatedAt', c.updated_at
      )
      from public.player_private_contact c
      where c.player_id = auth.uid()
    )
  end;
$$;
revoke all on function public.get_my_private_contact() from public, anon;
grant execute on function public.get_my_private_contact() to authenticated;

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

-- ---------- Append-only XP ledger (written ONLY by server Edge Function / service_role) ----------
create table if not exists public.xp_events (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  player_id uuid not null references public.players (id) on delete cascade,
  kind text not null check (kind in (
    'first_clear', 'three_star_bonus', 'replay_clear', 'daily_clear', 'daily_speed',
    'neighbor_clear', 'showdown_win', 'ad_reward', 'county_complete', 'photo_approved', 'photo_featured'
  )),
  ref text not null check (char_length(ref) between 1 and 120),
  chicago_day date not null,
  week_start date not null,
  month_key text not null,
  year_key text not null,
  raw_xp int not null check (raw_xp > 0),
  counted_xp int not null check (counted_xp >= 0),
  three_star boolean not null default false,
  level_key text,
  clear_seconds int,
  proof jsonb,
  proof_verified boolean,
  timing_version smallint not null default 1 check (timing_version in (1, 2)),
  board_version smallint not null default 1 check (board_version in (1, 2)),
  unique (player_id, kind, ref)
);
create index if not exists xp_events_week_idx on public.xp_events (week_start, player_id);
create index if not exists xp_events_month_idx on public.xp_events (month_key, player_id);
create index if not exists xp_events_year_idx on public.xp_events (year_key, player_id);
create index if not exists xp_events_player_day_idx on public.xp_events (player_id, chicago_day);
alter table public.xp_events enable row level security;
drop policy if exists "players read own xp_events" on public.xp_events;
create policy "players read own xp_events" on public.xp_events for select to authenticated
  using (player_id = auth.uid() or public.is_admin());

create table if not exists public.xp_daily (
  player_id uuid not null references public.players (id) on delete cascade,
  chicago_day date not null,
  raw_xp int not null default 0,
  counted_xp int not null default 0,
  ads_watched int not null default 0,
  primary key (player_id, chicago_day)
);
alter table public.xp_daily enable row level security;
drop policy if exists "players read own xp_daily" on public.xp_daily;
create policy "players read own xp_daily" on public.xp_daily for select to authenticated
  using (player_id = auth.uid() or public.is_admin());

create table if not exists public.daily_clean_times (
  player_id uuid not null references public.players (id) on delete cascade,
  chicago_day date not null,
  clear_ms int not null check (clear_ms >= 2500),
  tile_count int not null default 144 check (tile_count >= 16),
  timing_version smallint not null default 1 check (timing_version in (1, 2)),
  board_version smallint not null default 1 check (board_version in (1, 2)),
  updated_at timestamptz not null default now(),
  primary key (player_id, chicago_day)
);
create index if not exists daily_clean_times_day_idx on public.daily_clean_times (chicago_day, player_id);
alter table public.daily_clean_times enable row level security;
drop policy if exists "players read own daily_clean_times" on public.daily_clean_times;
create policy "players read own daily_clean_times" on public.daily_clean_times for select to authenticated
  using (player_id = auth.uid() or public.is_admin());

-- ---------- AdMob Server-Side Verification nonces & anti-cheat anomaly flags ----------
create table if not exists public.ad_ssv_nonces (
  nonce text primary key,
  player_id uuid references public.players (id) on delete cascade,
  placement text not null default 'rewarded',
  verified_at timestamptz not null default now(),
  consumed_at timestamptz
);
alter table public.ad_ssv_nonces enable row level security;
drop policy if exists "admins read ssv nonces" on public.ad_ssv_nonces;
create policy "admins read ssv nonces" on public.ad_ssv_nonces for select to authenticated using (public.is_admin());

create table if not exists public.anomaly_flags (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  player_id uuid not null references public.players (id) on delete cascade,
  severity text not null default 'warn' check (severity in ('warn', 'high')),
  kind text not null,
  detail text not null,
  resolved boolean not null default false
);
create index if not exists anomaly_flags_open_idx on public.anomaly_flags (resolved, created_at desc);
alter table public.anomaly_flags enable row level security;
drop policy if exists "admins manage anomaly_flags" on public.anomaly_flags;
create policy "admins manage anomaly_flags" on public.anomaly_flags for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------- Sponsors, Prizes, Period Snapshots & Winner Claims ----------
-- Public-safe fields ONLY on public.sponsors (world-readable). Contact, contracts & permissions live in sponsor_private.
create table if not exists public.sponsors (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 2 and 80),
  tagline text not null default '' check (char_length(tagline) <= 140),
  logo_url text,
  website_url text,
  category text not null default 'food_dining' check (
    category in (
      'food_dining',
      'fuel_convenience',
      'farm_creamery',
      'local_retail',
      'tourism_lodging',
      'community_events',
      'hardware_ag',
      'other_local'
    )
  ),
  brand_color text not null default '#b85a1a' check (brand_color ~ '^#[0-9A-Fa-f]{6}$'),
  home_town text not null default '' check (char_length(home_town) <= 60),
  home_county text not null default '' check (char_length(home_county) <= 60),
  logo_approved_at timestamptz,
  active boolean not null default true
);
alter table public.sponsors add column if not exists category text not null default 'food_dining';
alter table public.sponsors add column if not exists brand_color text not null default '#b85a1a';
alter table public.sponsors add column if not exists home_town text not null default '';
alter table public.sponsors add column if not exists home_county text not null default '';
alter table public.sponsors add column if not exists logo_approved_at timestamptz;

alter table public.sponsors enable row level security;
drop policy if exists "everyone reads sponsors" on public.sponsors;
create policy "everyone reads sponsors" on public.sponsors for select to anon, authenticated using (true);
drop policy if exists "admins manage sponsors" on public.sponsors;
create policy "admins manage sponsors" on public.sponsors for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Admin-only sponsor agreements, contacts, and signed brand-use permission (never readable by anon/players).
create table if not exists public.sponsor_private (
  sponsor_id uuid primary key references public.sponsors (id) on delete cascade,
  contact_name text not null default '' check (char_length(contact_name) <= 120),
  contact_email text not null default '' check (char_length(contact_email) <= 160),
  contact_phone text not null default '' check (char_length(contact_phone) <= 40),
  agreement_signed_on date,
  brand_permission_granted boolean not null default false,
  prize_delivery_note text not null default '' check (char_length(prize_delivery_note) <= 500),
  internal_notes text not null default '' check (char_length(internal_notes) <= 1000),
  updated_at timestamptz not null default now()
);
alter table public.sponsor_private enable row level security;
drop policy if exists "admins manage sponsor_private" on public.sponsor_private;
create policy "admins manage sponsor_private" on public.sponsor_private for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Helper: a sponsor may only go live publicly once signed brand-use permission is recorded.
create or replace function public.sponsor_is_cleared(p_sponsor_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.sponsors s
    join public.sponsor_private sp on sp.sponsor_id = s.id
    where s.id = p_sponsor_id
      and s.active = true
      and sp.brand_permission_granted = true
      and sp.agreement_signed_on is not null
  );
$$;

-- Scheduled "Presented by" naming-rights flights across placements.
create table if not exists public.sponsorships (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  sponsor_id uuid not null references public.sponsors (id) on delete cascade,
  placement text not null check (
    placement in ('prize_presenter', 'fuel_stop', 'county_postage', 'sponsored_puzzle', 'supporting', 'offer')
  ),
  period_kind text check (period_kind is null or period_kind in ('week', 'month', 'year')),
  period_key text,
  -- Specific Iowa county (e.g. 'Madison County') or NULL when statewide / adopt-all-counties.
  county text check (county is null or char_length(county) <= 60),
  starts_on date not null,
  ends_on date not null check (ends_on >= starts_on),
  status text not null default 'draft' check (status in ('draft', 'approved', 'live', 'ended')),
  creative jsonb not null default '{}'::jsonb
);
alter table public.sponsorships enable row level security;
drop policy if exists "admins manage sponsorships" on public.sponsorships;
create policy "admins manage sponsorships" on public.sponsorships for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Enforce brand-use clearance & placement exclusivity when approving or activating a sponsorship.
create or replace function public.check_sponsorship_exclusivity() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('approved', 'live') then
    if not public.sponsor_is_cleared(new.sponsor_id) then
      raise exception 'Sponsor must have a signed agreement date and brand-use permission in sponsor_private before going approved/live.';
    end if;

    if new.placement = 'fuel_stop' and exists (
      select 1 from public.sponsorships s
      where s.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid)
        and s.placement = 'fuel_stop'
        and s.status in ('approved', 'live')
        and daterange(s.starts_on, s.ends_on, '[]') && daterange(new.starts_on, new.ends_on, '[]')
    ) then
      raise exception 'Exclusivity conflict: another Fuel Stop sponsor is already scheduled during % to %.', new.starts_on, new.ends_on;
    end if;

    if new.placement = 'prize_presenter' and new.period_kind is not null and new.period_key is not null and exists (
      select 1 from public.sponsorships s
      where s.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid)
        and s.placement = 'prize_presenter'
        and s.status in ('approved', 'live')
        and s.period_kind = new.period_kind
        and s.period_key = new.period_key
    ) then
      raise exception 'Exclusivity conflict: another Prize Presenter already owns % (%).', new.period_kind, new.period_key;
    end if;

    if new.placement = 'county_postage' and exists (
      select 1 from public.sponsorships s
      where s.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid)
        and s.placement = 'county_postage'
        and s.status in ('approved', 'live')
        and coalesce(s.county, '__ALL__') = coalesce(new.county, '__ALL__')
        and daterange(s.starts_on, s.ends_on, '[]') && daterange(new.starts_on, new.ends_on, '[]')
    ) then
      raise exception 'Exclusivity conflict: % already has a County Postage sponsor during % to %.', coalesce(new.county, 'Statewide'), new.starts_on, new.ends_on;
    end if;

    if new.placement = 'sponsored_puzzle' and exists (
      select 1 from public.sponsorships s
      where s.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid)
        and s.placement = 'sponsored_puzzle'
        and s.status in ('approved', 'live')
        and daterange(s.starts_on, s.ends_on, '[]') && daterange(new.starts_on, new.ends_on, '[]')
    ) then
      raise exception 'Exclusivity conflict: another Sponsored Daily Puzzle is already booked during % to %.', new.starts_on, new.ends_on;
    end if;
  end if;

  return new;
end;
$$;
drop trigger if exists trg_check_sponsorship_exclusivity on public.sponsorships;
create trigger trg_check_sponsorship_exclusivity
  before insert or update on public.sponsorships
  for each row execute function public.check_sponsorship_exclusivity();

-- Link optional sponsor metadata onto featured_puzzles for Sponsored Daily Puzzles.
alter table public.featured_puzzles add column if not exists sponsor_id uuid references public.sponsors (id) on delete set null;
alter table public.featured_puzzles add column if not exists sponsorship_id uuid references public.sponsorships (id) on delete set null;
alter table public.featured_puzzles add column if not exists sponsor_name text;
alter table public.featured_puzzles add column if not exists sponsor_tagline text;
alter table public.featured_puzzles add column if not exists sponsor_url text;
alter table public.featured_puzzles add column if not exists sponsor_logo_url text;

create table if not exists public.prizes (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  period_kind text not null check (period_kind in ('week', 'month', 'year')),
  period_key text not null,
  sponsor_id uuid references public.sponsors (id) on delete set null,
  sponsorship_id uuid references public.sponsorships (id) on delete set null,
  sponsor_name text not null,
  sponsor_tagline text not null default '',
  sponsor_url text,
  sponsor_logo_url text,
  title text not null check (char_length(title) between 3 and 100),
  description text not null default '' check (char_length(description) <= 280),
  arv_usd numeric(8, 2) not null default 0 check (arv_usd >= 0),
  image_url text,
  rules_url text,
  banner_impressions bigint not null default 0,
  banner_taps bigint not null default 0,
  unique (period_kind, period_key)
);
alter table public.prizes add column if not exists sponsorship_id uuid references public.sponsorships (id) on delete set null;
alter table public.prizes add column if not exists sponsor_logo_url text;
alter table public.prizes enable row level security;
drop policy if exists "everyone reads prizes" on public.prizes;
create policy "everyone reads prizes" on public.prizes for select to anon, authenticated using (true);
drop policy if exists "admins manage prizes" on public.prizes;
create policy "admins manage prizes" on public.prizes for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Retired raw counter RPC (replaced by batched, rate-limited record_sponsor_events below).
drop function if exists public.record_sponsor_metric(uuid, text);

-- Aggregate, zero-PII daily sponsor analytics by placement surface + salted anonymous unique reach.
create table if not exists public.sponsor_daily_stats (
  sponsor_id uuid not null references public.sponsors (id) on delete cascade,
  sponsorship_id uuid not null references public.sponsorships (id) on delete cascade,
  placement text not null,
  surface text not null,
  chicago_day date not null,
  impressions bigint not null default 0,
  taps bigint not null default 0,
  primary key (sponsorship_id, surface, chicago_day)
);
alter table public.sponsor_daily_stats enable row level security;
drop policy if exists "admins read sponsor_daily_stats" on public.sponsor_daily_stats;
create policy "admins read sponsor_daily_stats" on public.sponsor_daily_stats for select to authenticated
  using (public.is_admin());

create table if not exists public.sponsor_daily_reach (
  sponsor_id uuid not null references public.sponsors (id) on delete cascade,
  surface text not null,
  chicago_day date not null,
  anon_reach_hash text not null,
  primary key (sponsor_id, surface, chicago_day, anon_reach_hash)
);
alter table public.sponsor_daily_reach enable row level security;
drop policy if exists "admins read sponsor_daily_reach" on public.sponsor_daily_reach;
create policy "admins read sponsor_daily_reach" on public.sponsor_daily_reach for select to authenticated
  using (public.is_admin());

create table if not exists public.sponsor_event_rate (
  actor_key text not null,
  window_minute timestamptz not null,
  event_count int not null default 0,
  primary key (actor_key, window_minute)
);
alter table public.sponsor_event_rate enable row level security;

create or replace function public.record_sponsor_events(p_events jsonb, p_reach_token text default null)
returns int
language plpgsql security definer set search_path = public as $$
declare
  v_today date := public.chicago_today();
  v_minute timestamptz := date_trunc('minute', now());
  v_actor text := coalesce(auth.uid()::text, 'tok:' || left(coalesce(nullif(btrim(p_reach_token), ''), 'anon'), 64));
  v_reach_hash text := md5('pfi-reach:' || v_today::text || ':' || v_actor);
  v_used int := 0;
  v_accepted int := 0;
  v_item jsonb;
  v_sponsorship_id uuid;
  v_sponsor_id uuid;
  v_placement text;
  v_surface text;
  v_kind text;
begin
  if jsonb_typeof(p_events) <> 'array' then
    return 0;
  end if;

  insert into public.sponsor_event_rate (actor_key, window_minute, event_count)
  values (v_actor, v_minute, 0)
  on conflict (actor_key, window_minute) do nothing;

  select event_count into v_used
  from public.sponsor_event_rate
  where actor_key = v_actor and window_minute = v_minute;

  for v_item in select value from jsonb_array_elements(p_events) limit 25 loop
    exit when v_used + v_accepted >= 120;
    begin
      v_sponsorship_id := (v_item ->> 'sponsorshipId')::uuid;
    exception when others then
      continue;
    end;
    v_surface := left(regexp_replace(coalesce(v_item ->> 'surface', ''), '[^a-z0-9_-]', '', 'g'), 40);
    v_kind := coalesce(v_item ->> 'kind', '');
    if v_surface = '' or v_kind not in ('impression', 'tap') then
      continue;
    end if;

    select sp.sponsor_id, sp.placement
    into v_sponsor_id, v_placement
    from public.sponsorships sp
    where sp.id = v_sponsorship_id
      and sp.status in ('approved', 'live')
      and v_today between sp.starts_on and sp.ends_on
      and public.sponsor_is_cleared(sp.sponsor_id);

    if v_sponsor_id is null then
      continue;
    end if;

    insert into public.sponsor_daily_stats (
      sponsor_id, sponsorship_id, placement, surface, chicago_day, impressions, taps
    ) values (
      v_sponsor_id,
      v_sponsorship_id,
      v_placement,
      v_surface,
      v_today,
      case when v_kind = 'impression' then 1 else 0 end,
      case when v_kind = 'tap' then 1 else 0 end
    )
    on conflict (sponsorship_id, surface, chicago_day) do update set
      impressions = public.sponsor_daily_stats.impressions + excluded.impressions,
      taps = public.sponsor_daily_stats.taps + excluded.taps;

    insert into public.sponsor_daily_reach (sponsor_id, surface, chicago_day, anon_reach_hash)
    values (v_sponsor_id, v_surface, v_today, v_reach_hash)
    on conflict do nothing;

    if v_placement = 'prize_presenter' then
      update public.prizes
      set banner_impressions = banner_impressions + case when v_kind = 'impression' then 1 else 0 end,
          banner_taps = banner_taps + case when v_kind = 'tap' then 1 else 0 end
      where sponsorship_id = v_sponsorship_id;
    end if;

    v_accepted := v_accepted + 1;
  end loop;

  if v_accepted > 0 then
    update public.sponsor_event_rate
    set event_count = event_count + v_accepted
    where actor_key = v_actor and window_minute = v_minute;
  end if;

  -- Opportunistically prune rate buckets older than 1 hour.
  delete from public.sponsor_event_rate where window_minute < now() - interval '1 hour';

  return v_accepted;
end;
$$;
grant execute on function public.record_sponsor_events(jsonb, text) to anon, authenticated;

-- ---------- Redeemable In-Store Sponsor Offers (free to earn, never tied to rank or purchase) ----------
create table if not exists public.sponsor_offers (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  sponsor_id uuid not null references public.sponsors (id) on delete cascade,
  sponsorship_id uuid references public.sponsorships (id) on delete set null,
  title text not null check (char_length(title) between 3 and 100),
  summary text not null default '' check (char_length(summary) <= 240),
  terms text not null default 'Valid at participating Iowa locations. No purchase necessary. Limit 1 per player.' check (char_length(terms) <= 400),
  unlock_rule text not null default 'any_play' check (
    unlock_rule in ('any_play', 'daily_complete', 'county_complete', 'sponsored_puzzle')
  ),
  unlock_county text check (unlock_county is null or char_length(unlock_county) <= 60),
  iowa_only boolean not null default true check (iowa_only = true),
  starts_on date not null,
  ends_on date not null check (ends_on >= starts_on),
  active boolean not null default true
);
alter table public.sponsor_offers enable row level security;
drop policy if exists "admins manage sponsor_offers" on public.sponsor_offers;
create policy "admins manage sponsor_offers" on public.sponsor_offers for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create table if not exists public.offer_codes (
  id bigserial primary key,
  offer_id uuid not null references public.sponsor_offers (id) on delete cascade,
  code text not null check (char_length(code) between 3 and 64),
  claimed_by uuid references auth.users on delete set null,
  claimed_at timestamptz,
  redeemed_at timestamptz,
  unique (offer_id, code)
);
alter table public.offer_codes enable row level security;
drop policy if exists "admins manage offer_codes" on public.offer_codes;
create policy "admins manage offer_codes" on public.offer_codes for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create table if not exists public.offer_claims (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references public.sponsor_offers (id) on delete cascade,
  player_id uuid not null references auth.users on delete cascade,
  code_id bigint not null references public.offer_codes (id) on delete cascade,
  code text not null,
  claimed_at timestamptz not null default now(),
  redeemed_at timestamptz,
  unique (offer_id, player_id)
);
alter table public.offer_claims enable row level security;
drop policy if exists "players read own offer_claims" on public.offer_claims;
create policy "players read own offer_claims" on public.offer_claims for select to authenticated
  using (player_id = auth.uid() or public.is_admin());
drop policy if exists "admins manage offer_claims" on public.offer_claims;
create policy "admins manage offer_claims" on public.offer_claims for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create or replace function public.claim_sponsor_offer(p_offer_id uuid, p_iowa_confirmed boolean default true)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_today date := public.chicago_today();
  v_existing public.offer_claims;
  v_offer public.sponsor_offers;
  v_code public.offer_codes;
  v_recent int := 0;
  v_unlocked boolean := false;
  v_county_needle text := '';
begin
  if v_uid is null then
    raise exception 'Sign-in required to claim an offer.';
  end if;
  if not coalesce(p_iowa_confirmed, false) then
    raise exception 'Please confirm you are redeeming at a participating Iowa location.';
  end if;
  if exists (select 1 from public.players p where p.id = v_uid and p.banned = true) then
    raise exception 'Account is not eligible to claim offers.';
  end if;

  select * into v_existing
  from public.offer_claims
  where offer_id = p_offer_id and player_id = v_uid;
  if v_existing.id is not null then
    return jsonb_build_object(
      'offerId', v_existing.offer_id,
      'code', v_existing.code,
      'claimedAt', v_existing.claimed_at,
      'redeemedAt', v_existing.redeemed_at
    );
  end if;

  select count(*) into v_recent
  from public.offer_claims
  where player_id = v_uid and claimed_at >= now() - interval '10 minutes';
  if v_recent >= 5 then
    raise exception 'Too many offer claims at once — please try again in a few minutes.';
  end if;

  select * into v_offer
  from public.sponsor_offers o
  where o.id = p_offer_id
    and o.active = true
    and v_today between o.starts_on and o.ends_on
    and public.sponsor_is_cleared(o.sponsor_id);

  if v_offer.id is null then
    raise exception 'This sponsor offer is no longer active.';
  end if;

  -- Server-side unlock verification against verified gameplay ledger (xp_events); never trust client-only unlock flags.
  if v_offer.unlock_rule = 'any_play' then
    select exists (
      select 1 from public.xp_events e
      where e.player_id = v_uid
        and e.kind in ('first_clear', 'replay_clear', 'daily_clear', 'neighbor_clear')
    ) into v_unlocked;
  elsif v_offer.unlock_rule = 'daily_complete' then
    select exists (
      select 1 from public.xp_events e
      where e.player_id = v_uid
        and e.kind = 'daily_clear'
        and e.chicago_day = v_today
    ) into v_unlocked;
  elsif v_offer.unlock_rule = 'county_complete' then
    v_county_needle := lower(regexp_replace(coalesce(v_offer.unlock_county, ''), '\s*county\s*$', '', 'i'));
    select exists (
      select 1 from public.xp_events e
      where e.player_id = v_uid
        and e.kind = 'county_complete'
        and (v_county_needle = '' or lower(e.ref) like '%' || v_county_needle || '%')
    ) into v_unlocked;
  elsif v_offer.unlock_rule = 'sponsored_puzzle' then
    select exists (
      select 1 from public.xp_events e
      join public.featured_puzzles fp on fp.day = e.chicago_day
      where e.player_id = v_uid
        and e.kind = 'daily_clear'
        and e.chicago_day between v_offer.starts_on and v_offer.ends_on
        and (
          fp.sponsor_id = v_offer.sponsor_id
          or (v_offer.sponsorship_id is not null and fp.sponsorship_id = v_offer.sponsorship_id)
        )
    ) into v_unlocked;
  end if;

  if not coalesce(v_unlocked, false) then
    raise exception 'Complete the required puzzle while connected to the Iowa board to unlock this perk.';
  end if;

  select * into v_code
  from public.offer_codes c
  where c.offer_id = p_offer_id and c.claimed_by is null
  order by c.id asc
  limit 1
  for update skip locked;

  if v_code.id is null then
    raise exception 'All codes for this offer have been claimed!';
  end if;

  update public.offer_codes
  set claimed_by = v_uid, claimed_at = now()
  where id = v_code.id;

  insert into public.offer_claims (offer_id, player_id, code_id, code)
  values (p_offer_id, v_uid, v_code.id, v_code.code)
  returning * into v_existing;

  return jsonb_build_object(
    'offerId', v_existing.offer_id,
    'code', v_existing.code,
    'claimedAt', v_existing.claimed_at,
    'redeemedAt', v_existing.redeemed_at
  );
end;
$$;
revoke all on function public.claim_sponsor_offer(uuid, boolean) from public, anon;
grant execute on function public.claim_sponsor_offer(uuid, boolean) to authenticated;

create or replace function public.admin_import_offer_codes(p_offer_id uuid, p_codes text[])
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_raw text;
  v_clean text;
  v_seen text[] := array[]::text[];
  v_inserted int := 0;
  v_duplicates int := 0;
  v_invalid int := 0;
  v_rowcount int := 0;
begin
  if not public.is_admin() then
    raise exception 'Admin MFA (aal2) required.';
  end if;
  if not exists (select 1 from public.sponsor_offers where id = p_offer_id) then
    raise exception 'Sponsor offer not found.';
  end if;

  foreach v_raw in array coalesce(p_codes, array[]::text[]) loop
    v_clean := btrim(coalesce(v_raw, ''));
    if v_clean = '' then
      continue;
    end if;
    if char_length(v_clean) < 3 or char_length(v_clean) > 64 or v_clean ~ '[[:cntrl:]]' then
      v_invalid := v_invalid + 1;
      continue;
    end if;
    if v_clean = any (v_seen) then
      v_duplicates := v_duplicates + 1;
      continue;
    end if;
    v_seen := array_append(v_seen, v_clean);

    insert into public.offer_codes (offer_id, code)
    values (p_offer_id, v_clean)
    on conflict (offer_id, code) do nothing;
    get diagnostics v_rowcount = row_count;
    if v_rowcount > 0 then
      v_inserted := v_inserted + 1;
    else
      v_duplicates := v_duplicates + 1;
    end if;
  end loop;

  perform public.write_admin_audit(
    'offer_codes.import',
    'sponsor_offer',
    p_offer_id::text,
    format('Imported %s coupon code(s) (%s duplicate, %s invalid rejected)', v_inserted, v_duplicates, v_invalid),
    jsonb_build_object('insertedCount', v_inserted, 'duplicateCount', v_duplicates, 'invalidCount', v_invalid)
  );

  return jsonb_build_object(
    'insertedCount', v_inserted,
    'duplicateCount', v_duplicates,
    'invalidCount', v_invalid
  );
end;
$$;
revoke all on function public.admin_import_offer_codes(uuid, text[]) from public, anon;
grant execute on function public.admin_import_offer_codes(uuid, text[]) to authenticated;

create or replace function public.mark_offer_codes_redeemed(p_offer_id uuid, p_codes text[])
returns int
language plpgsql security definer set search_path = public as $$
declare
  v_updated int := 0;
begin
  if not public.is_admin() then raise exception 'Admin MFA (aal2) required.'; end if;
  update public.offer_codes
  set redeemed_at = coalesce(redeemed_at, now())
  where offer_id = p_offer_id and code = any (p_codes);
  get diagnostics v_updated = row_count;

  update public.offer_claims
  set redeemed_at = coalesce(redeemed_at, now())
  where offer_id = p_offer_id and code = any (p_codes);

  perform public.write_admin_audit(
    'offer_codes.mark_redeemed',
    'sponsor_offer',
    p_offer_id::text,
    format('Marked %s coupon code(s) redeemed', v_updated),
    jsonb_build_object('redeemedCount', v_updated)
  );

  return v_updated;
end;
$$;
revoke all on function public.mark_offer_codes_redeemed(uuid, text[]) from public, anon;
grant execute on function public.mark_offer_codes_redeemed(uuid, text[]) to authenticated;

-- Public live sponsor bundle (approved, signed brand-use permission, in-window for America/Chicago today).
create or replace function public.get_live_sponsorships() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := public.chicago_today();
  v_uid uuid := auth.uid();
  v_flights jsonb;
  v_roster jsonb;
  v_offers jsonb;
begin
  select coalesce(jsonb_agg(to_jsonb(t.*)), '[]'::jsonb) into v_flights
  from (
    select
      sp.id,
      sp.sponsor_id as "sponsorId",
      s.name as "sponsorName",
      s.tagline as "sponsorTagline",
      s.logo_url as "sponsorLogoUrl",
      s.website_url as "sponsorUrl",
      s.category,
      s.brand_color as "brandColor",
      s.home_town as "homeTown",
      s.home_county as "homeCounty",
      sp.placement,
      sp.period_kind as "periodKind",
      sp.period_key as "periodKey",
      sp.county,
      sp.starts_on as "startsOn",
      sp.ends_on as "endsOn",
      sp.status,
      sp.creative
    from public.sponsorships sp
    join public.sponsors s on s.id = sp.sponsor_id
    where sp.status in ('approved', 'live')
      and v_today between sp.starts_on and sp.ends_on
      and public.sponsor_is_cleared(s.id)
    order by sp.county nulls last, sp.starts_on desc
  ) t;

  select coalesce(jsonb_agg(to_jsonb(r.*)), '[]'::jsonb) into v_roster
  from (
    select distinct
      s.id,
      s.name,
      s.tagline,
      s.logo_url as "logoUrl",
      s.website_url as "websiteUrl",
      s.category,
      s.brand_color as "brandColor",
      s.home_town as "homeTown",
      s.home_county as "homeCounty"
    from public.sponsors s
    where public.sponsor_is_cleared(s.id)
      and exists (
        select 1 from public.sponsorships sp
        where sp.sponsor_id = s.id
          and sp.status in ('approved', 'live')
          and v_today between sp.starts_on and sp.ends_on
      )
    order by s.name asc
  ) r;

  select coalesce(jsonb_agg(to_jsonb(o.*)), '[]'::jsonb) into v_offers
  from (
    select
      so.id,
      so.sponsor_id as "sponsorId",
      so.sponsorship_id as "sponsorshipId",
      s.name as "sponsorName",
      s.tagline as "sponsorTagline",
      s.logo_url as "sponsorLogoUrl",
      s.website_url as "sponsorUrl",
      s.brand_color as "brandColor",
      so.title,
      so.summary,
      so.terms,
      so.unlock_rule as "unlockRule",
      so.unlock_county as "unlockCounty",
      so.starts_on as "startsOn",
      so.ends_on as "endsOn",
      (select count(*)::int from public.offer_codes c where c.offer_id = so.id and c.claimed_by is null) as "remainingCodes",
      case when v_uid is null then null else (
        select oc.code from public.offer_claims oc where oc.offer_id = so.id and oc.player_id = v_uid limit 1
      ) end as "claimedCode"
    from public.sponsor_offers so
    join public.sponsors s on s.id = so.sponsor_id
    where so.active = true
      and v_today between so.starts_on and so.ends_on
      and public.sponsor_is_cleared(s.id)
    order by so.ends_on asc, so.title asc
  ) o;

  return jsonb_build_object(
    'day', v_today,
    'sponsorships', v_flights,
    'roster', v_roster,
    'offers', v_offers
  );
end;
$$;
grant execute on function public.get_live_sponsorships() to anon, authenticated;

create table if not exists public.period_results (
  period_kind text not null check (period_kind in ('week', 'month', 'year')),
  period_key text not null,
  rank int not null check (rank >= 1),
  player_id uuid not null references public.players (id) on delete cascade,
  handle text not null,
  home_county text not null,
  prize_eligible boolean not null,
  counted_xp int not null,
  three_star_clears int not null,
  play_days int not null,
  clean_daily_count int not null default 0,
  clean_daily_total_ms bigint not null default 0,
  levels_cleared int not null default 0,
  total_clear_seconds bigint not null default 0,
  reached_at timestamptz not null,
  verified boolean not null default false,
  disqualified boolean not null default false,
  dq_reason text,
  closed_at timestamptz not null default now(),
  primary key (period_kind, period_key, rank)
);
alter table public.period_results enable row level security;
drop policy if exists "everyone reads period_results" on public.period_results;
create policy "everyone reads period_results" on public.period_results for select to anon, authenticated using (true);
drop policy if exists "admins manage period_results" on public.period_results;
create policy "admins manage period_results" on public.period_results for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create table if not exists public.prize_awards (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  prize_id uuid references public.prizes (id) on delete set null,
  period_kind text not null check (period_kind in ('week', 'month', 'year')),
  period_key text not null,
  player_id uuid not null references public.players (id) on delete cascade,
  rank_finished int not null,
  counted_xp int not null,
  status text not null default 'pending_review' check (
    status in ('pending_review', 'notified', 'claimed', 'shipped', 'forfeited', 'disqualified')
  ),
  claim_deadline timestamptz,
  claimed_at timestamptz,
  shipped_at timestamptz,
  tracking_note text,
  recipient_name text,
  recipient_email text,
  shipping_line1 text,
  shipping_line2 text,
  shipping_city text,
  shipping_state text,
  shipping_zip text,
  attested_iowa_18 boolean not null default false,
  showcase_ok boolean not null default false,
  payout_method text not null default 'check' check (payout_method in ('check', 'venmo', 'paypal', 'zelle', 'shipped')),
  payout_handle text,
  social_handle text,
  share_pledge boolean not null default false
);
alter table public.prize_awards add column if not exists showcase_ok boolean not null default false;
alter table public.prize_awards add column if not exists payout_method text not null default 'check';
alter table public.prize_awards add column if not exists payout_handle text;
alter table public.prize_awards add column if not exists social_handle text;
alter table public.prize_awards add column if not exists share_pledge boolean not null default false;
alter table public.prize_awards enable row level security;
drop policy if exists "winners and admins read prize_awards" on public.prize_awards;
create policy "winners and admins read prize_awards" on public.prize_awards for select to authenticated
  using (player_id = auth.uid() or public.is_admin());
drop policy if exists "admins manage prize_awards" on public.prize_awards;
create policy "admins manage prize_awards" on public.prize_awards for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------- Live Leaderboard RPC (Week / Month / Year, Prize Board vs Everyone) ----------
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

-- ---------- Period Close, Verification, Forfeit & Winner Claim RPCs ----------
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

create or replace function public.approve_prize_award(p_award_id uuid) returns public.prize_awards
language plpgsql security definer set search_path = public as $$
declare
  v_row public.prize_awards;
begin
  if not public.is_admin() then raise exception 'Admin MFA (aal2) required.'; end if;
  update public.prize_awards
  set status = 'notified',
      claim_deadline = now() + interval '14 days'
  where id = p_award_id
  returning * into v_row;

  if v_row.id is null then
    raise exception 'Prize award not found.';
  end if;

  update public.period_results
  set verified = true
  where period_kind = v_row.period_kind and period_key = v_row.period_key and player_id = v_row.player_id;

  perform public.write_admin_audit(
    'prize_award.approve',
    'prize_award',
    v_row.id::text,
    format('Approved & notified #%s winner for %s %s', v_row.rank_finished, v_row.period_kind, v_row.period_key),
    jsonb_build_object('periodKind', v_row.period_kind, 'periodKey', v_row.period_key, 'rankFinished', v_row.rank_finished)
  );

  return v_row;
end;
$$;
revoke all on function public.approve_prize_award(uuid) from public, anon;
grant execute on function public.approve_prize_award(uuid) to authenticated;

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

create or replace function public.sweep_expired_claims() returns int
language plpgsql security definer set search_path = public as $$
declare
  v_expired record;
  v_count int := 0;
begin
  if not public.is_trusted_operator() then
    raise exception 'Admin MFA (aal2) or trusted scheduled job required.';
  end if;
  for v_expired in
    select id from public.prize_awards where status = 'notified' and claim_deadline < now()
  loop
    perform public.forfeit_or_dq_award(v_expired.id, 'forfeited', '14-day claim window expired');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
revoke all on function public.sweep_expired_claims() from public, anon;
grant execute on function public.sweep_expired_claims() to authenticated, service_role;

drop function if exists public.submit_prize_claim(uuid, text, text, text, text, text, text, text, boolean);
drop function if exists public.submit_prize_claim(uuid, text, text, text, text, text, text, text, boolean, boolean);
create or replace function public.submit_prize_claim(
  p_award_id uuid,
  p_name text,
  p_email text,
  p_line1 text,
  p_line2 text,
  p_city text,
  p_state text,
  p_zip text,
  p_attested_iowa_18 boolean,
  p_showcase_ok boolean default false,
  p_payout_method text default 'check',
  p_payout_handle text default '',
  p_social_handle text default '',
  p_share_pledge boolean default false
) returns public.prize_awards
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_email text := btrim(coalesce(p_email, ''));
  v_method text := lower(btrim(coalesce(p_payout_method, 'check')));
  v_payout_handle text := left(btrim(coalesce(p_payout_handle, '')), 120);
  v_social text := left(btrim(coalesce(p_social_handle, '')), 80);
  v_row public.prize_awards;
begin
  if v_uid is null then raise exception 'Sign-in required.'; end if;
  if not coalesce(p_attested_iowa_18, false) then
    raise exception 'You must confirm you are 18+ and currently reside in Iowa.';
  end if;
  if not coalesce(p_showcase_ok, false) then
    raise exception 'Publicity release consent is required to claim a prize.';
  end if;
  if v_email = '' or char_length(v_email) > 160 or v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Please enter a valid email address so we can confirm your prize.';
  end if;
  if v_method not in ('check', 'venmo', 'paypal', 'zelle', 'shipped') then
    raise exception 'Please choose a valid payout or delivery method.';
  end if;
  if v_method in ('venmo', 'paypal', 'zelle') and char_length(v_payout_handle) < 2 then
    raise exception 'Please enter your Venmo, PayPal, or Zelle handle/email for cash payout.';
  end if;
  if upper(btrim(coalesce(p_state, ''))) not in ('IA', 'IOWA') then
    raise exception 'Prize residency & mailing addresses must be in Iowa (IA).';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) < 2 or char_length(btrim(coalesce(p_line1, ''))) < 4 or char_length(btrim(coalesce(p_city, ''))) < 2 then
    raise exception 'Please enter your full name and Iowa mailing address.';
  end if;
  if btrim(coalesce(p_zip, '')) !~ '^(50|51|52)\d{3}(-\d{4})?$' then
    raise exception 'Please enter a valid 5-digit Iowa ZIP code (50xxx–52xxx).';
  end if;

  update public.prize_awards
  set status = 'claimed',
      claimed_at = now(),
      recipient_name = btrim(p_name),
      recipient_email = v_email,
      shipping_line1 = btrim(p_line1),
      shipping_line2 = nullif(btrim(coalesce(p_line2, '')), ''),
      shipping_city = btrim(p_city),
      shipping_state = 'IA',
      shipping_zip = btrim(p_zip),
      attested_iowa_18 = true,
      showcase_ok = true,
      payout_method = v_method,
      payout_handle = nullif(v_payout_handle, ''),
      social_handle = nullif(v_social, ''),
      share_pledge = coalesce(p_share_pledge, false)
  where id = p_award_id
    and player_id = v_uid
    and status = 'notified'
    and (claim_deadline is null or claim_deadline >= now())
  returning * into v_row;

  if v_row.id is null then
    raise exception 'This prize claim is no longer active or has passed its 14-day deadline.';
  end if;

  insert into public.player_private_contact (player_id, contact_email, social_handle, publicity_consent, updated_at)
  values (v_uid, v_email, v_social, true, now())
  on conflict (player_id) do update
    set contact_email = excluded.contact_email,
        social_handle = case when excluded.social_handle <> '' then excluded.social_handle else public.player_private_contact.social_handle end,
        publicity_consent = true,
        updated_at = now();

  return v_row;
end;
$$;
grant execute on function public.submit_prize_claim(uuid, text, text, text, text, text, text, text, boolean, boolean, text, text, text, boolean) to authenticated;

-- Public Winners Wall: ONLY verified winners who opted into showcase_ok, returning handle + county + prize + sponsor (never PII).
create or replace function public.winners_wall(p_limit int default 20) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(w.*)), '[]'::jsonb)
  from (
    select
      pa.id,
      pa.period_kind as "periodKind",
      pa.period_key as "periodKey",
      pl.handle,
      pl.home_county as "homeCounty",
      coalesce(pr.title, 'Sponsored Iowa Prize') as "prizeTitle",
      coalesce(pr.sponsor_name, 'Iowa Sponsor') as "sponsorName",
      pa.counted_xp as "countedXp",
      coalesce(pa.shipped_at, pa.claimed_at, pa.created_at) as "awardedAt"
    from public.prize_awards pa
    join public.players pl on pl.id = pa.player_id
    left join public.prizes pr on pr.id = pa.prize_id
    where pa.status in ('claimed', 'shipped')
      and pa.showcase_ok = true
      and not pl.banned
    order by coalesce(pa.shipped_at, pa.claimed_at, pa.created_at) desc
    limit least(50, greatest(1, coalesce(p_limit, 20)))
  ) w;
$$;
grant execute on function public.winners_wall(int) to anon, authenticated;

-- Admin-only monthly sponsor proof-of-performance report RPC.
create or replace function public.sponsor_report(p_sponsor_id uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_sponsor jsonb;
  v_impressions bigint := 0;
  v_taps bigint := 0;
  v_daily_reach_sum bigint := 0;
  v_by_surface jsonb;
  v_by_day jsonb;
  v_offers jsonb;
  v_board_players int := 0;
  v_board_xp bigint := 0;
  v_winners jsonb;
begin
  if not public.is_admin() then
    raise exception 'Admin MFA (aal2) required.';
  end if;

  select jsonb_build_object(
    'id', s.id,
    'name', s.name,
    'tagline', s.tagline,
    'logoUrl', s.logo_url,
    'websiteUrl', s.website_url,
    'category', s.category,
    'brandColor', s.brand_color,
    'homeTown', s.home_town,
    'homeCounty', s.home_county,
    'logoApprovedAt', s.logo_approved_at,
    'active', s.active
  ) into v_sponsor
  from public.sponsors s
  where s.id = p_sponsor_id;

  if v_sponsor is null then
    raise exception 'Sponsor not found.';
  end if;

  select coalesce(sum(impressions), 0), coalesce(sum(taps), 0)
  into v_impressions, v_taps
  from public.sponsor_daily_stats
  where sponsor_id = p_sponsor_id and chicago_day between p_from and p_to;

  -- Note: anon_reach_hash rotates daily with America/Chicago date salt for zero-PII privacy,
  -- so counting distinct hashes across [p_from, p_to] yields Summed Daily Reach (anon device-days).
  select count(distinct anon_reach_hash)
  into v_daily_reach_sum
  from public.sponsor_daily_reach
  where sponsor_id = p_sponsor_id and chicago_day between p_from and p_to;

  select coalesce(jsonb_agg(to_jsonb(t.*)), '[]'::jsonb) into v_by_surface
  from (
    select
      st.surface,
      sum(st.impressions)::bigint as impressions,
      sum(st.taps)::bigint as taps,
      (
        select count(distinct r.anon_reach_hash)::bigint
        from public.sponsor_daily_reach r
        where r.sponsor_id = p_sponsor_id and r.surface = st.surface and r.chicago_day between p_from and p_to
      ) as "dailyReachSum",
      (
        select count(distinct r.anon_reach_hash)::bigint
        from public.sponsor_daily_reach r
        where r.sponsor_id = p_sponsor_id and r.surface = st.surface and r.chicago_day between p_from and p_to
      ) as "uniquePlayers"
    from public.sponsor_daily_stats st
    where st.sponsor_id = p_sponsor_id and st.chicago_day between p_from and p_to
    group by st.surface
    order by sum(st.impressions) desc
  ) t;

  select coalesce(jsonb_agg(to_jsonb(d.*)), '[]'::jsonb) into v_by_day
  from (
    select
      st.chicago_day as day,
      sum(st.impressions)::bigint as impressions,
      sum(st.taps)::bigint as taps,
      (
        select count(distinct r.anon_reach_hash)::bigint
        from public.sponsor_daily_reach r
        where r.sponsor_id = p_sponsor_id and r.chicago_day = st.chicago_day
      ) as "dailyReachSum",
      (
        select count(distinct r.anon_reach_hash)::bigint
        from public.sponsor_daily_reach r
        where r.sponsor_id = p_sponsor_id and r.chicago_day = st.chicago_day
      ) as "uniquePlayers"
    from public.sponsor_daily_stats st
    where st.sponsor_id = p_sponsor_id and st.chicago_day between p_from and p_to
    group by st.chicago_day
    order by st.chicago_day asc
  ) d;

  select coalesce(jsonb_agg(to_jsonb(o.*)), '[]'::jsonb) into v_offers
  from (
    select
      so.id,
      so.title,
      (select count(*)::int from public.offer_codes c where c.offer_id = so.id) as "totalCodes",
      (select count(*)::int from public.offer_claims cl where cl.offer_id = so.id and (cl.claimed_at at time zone 'America/Chicago')::date between p_from and p_to) as "claimedCount",
      (select count(*)::int from public.offer_claims cl where cl.offer_id = so.id and cl.redeemed_at is not null and (cl.redeemed_at at time zone 'America/Chicago')::date between p_from and p_to) as "redeemedCount"
    from public.sponsor_offers so
    where so.sponsor_id = p_sponsor_id
    order by so.created_at desc
  ) o;

  select count(distinct e.player_id)::int, coalesce(sum(e.counted_xp), 0)::bigint
  into v_board_players, v_board_xp
  from public.xp_events e
  where e.chicago_day between p_from and p_to and e.counted_xp > 0;

  select coalesce(jsonb_agg(to_jsonb(w.*)), '[]'::jsonb) into v_winners
  from (
    select
      pa.period_kind as "periodKind",
      pa.period_key as "periodKey",
      pr.title as "prizeTitle",
      case when pa.showcase_ok then pl.handle else 'Verified Iowa Winner' end as handle,
      case when pa.showcase_ok then pl.home_county else 'Iowa' end as "homeCounty",
      pa.showcase_ok as "showcaseConsent",
      pa.counted_xp as "countedXp",
      pa.status
    from public.prize_awards pa
    join public.prizes pr on pr.id = pa.prize_id
    join public.players pl on pl.id = pa.player_id
    where pr.sponsor_id = p_sponsor_id
      and pa.status in ('notified', 'claimed', 'shipped')
      and (
        (coalesce(pa.shipped_at, pa.claimed_at, pa.created_at) at time zone 'America/Chicago')::date between p_from and p_to
        or (pa.period_kind = 'week' and pa.period_key ~ '^\d{4}-\d{2}-\d{2}$' and daterange(pa.period_key::date, (pa.period_key::date + 6), '[]') && daterange(p_from, p_to, '[]'))
        or (pa.period_kind = 'month' and pa.period_key ~ '^\d{4}-\d{2}$' and daterange((pa.period_key || '-01')::date, ((pa.period_key || '-01')::date + interval '1 month - 1 day')::date, '[]') && daterange(p_from, p_to, '[]'))
        or (pa.period_kind = 'year' and pa.period_key ~ '^\d{4}$' and daterange((pa.period_key || '-01-01')::date, (pa.period_key || '-12-31')::date, '[]') && daterange(p_from, p_to, '[]'))
      )
    order by pa.created_at desc
  ) w;

  return jsonb_build_object(
    'sponsor', v_sponsor,
    'from', p_from,
    'to', p_to,
    'impressions', v_impressions,
    'taps', v_taps,
    'ctrPct', case when v_impressions > 0 then round((v_taps::numeric * 100.0) / v_impressions, 2) else 0 end,
    'reachMetricKind', 'daily_anonymous_sum',
    'dailyReachSum', v_daily_reach_sum,
    'uniquePlayers', v_daily_reach_sum,
    'bySurface', v_by_surface,
    'byDay', v_by_day,
    'offers', v_offers,
    'activeBoardPlayers', v_board_players,
    'boardPopCansEarned', v_board_xp,
    'winners', v_winners
  );
end;
$$;
revoke all on function public.sponsor_report(uuid, date, date) from public, anon;
grant execute on function public.sponsor_report(uuid, date, date) to authenticated;

-- ============================================================================
-- ATOMIC ADMIN OPERATIONS + PRIZE/FLIGHT SYNC + AUDIT TRIGGERS
-- ============================================================================

-- Keep public.prizes synchronized whenever a prize_presenter flight with prizeTitle is activated/updated.
create or replace function public.sync_prize_from_flight() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_sponsor public.sponsors;
  v_title text := btrim(coalesce(new.creative ->> 'prizeTitle', ''));
  v_desc text := left(btrim(coalesce(new.creative ->> 'prizeDescription', '')), 280);
  v_arv numeric := 0;
begin
  if new.placement <> 'prize_presenter' or new.period_kind is null or new.period_key is null then
    return new;
  end if;
  if new.status not in ('approved', 'live') or char_length(v_title) < 3 then
    return new;
  end if;

  begin
    v_arv := greatest(0, coalesce((new.creative ->> 'arvUsd')::numeric, 0));
  exception when others then
    v_arv := 0;
  end;

  select * into v_sponsor from public.sponsors where id = new.sponsor_id;
  if v_sponsor.id is null then
    return new;
  end if;

  insert into public.prizes (
    period_kind, period_key, sponsor_id, sponsorship_id,
    sponsor_name, sponsor_tagline, sponsor_url, sponsor_logo_url,
    title, description, arv_usd
  ) values (
    new.period_kind,
    new.period_key,
    v_sponsor.id,
    new.id,
    v_sponsor.name,
    v_sponsor.tagline,
    v_sponsor.website_url,
    case when v_sponsor.logo_approved_at is not null then v_sponsor.logo_url else null end,
    left(v_title, 100),
    v_desc,
    v_arv
  )
  on conflict (period_kind, period_key) do update set
    sponsor_id = excluded.sponsor_id,
    sponsorship_id = excluded.sponsorship_id,
    sponsor_name = excluded.sponsor_name,
    sponsor_tagline = excluded.sponsor_tagline,
    sponsor_url = excluded.sponsor_url,
    sponsor_logo_url = excluded.sponsor_logo_url,
    title = excluded.title,
    description = excluded.description,
    arv_usd = excluded.arv_usd;

  return new;
end;
$$;
drop trigger if exists trg_sync_prize_from_flight on public.sponsorships;
create trigger trg_sync_prize_from_flight
  after insert or update on public.sponsorships
  for each row execute function public.sync_prize_from_flight();

-- Atomic prize upsert that resolves canonical sponsor identity and synchronizes its prize_presenter flight.
create or replace function public.admin_save_prize(
  p_period_kind text,
  p_period_key text,
  p_title text,
  p_description text default '',
  p_arv_usd numeric default 0,
  p_sponsor_id uuid default null,
  p_sponsor_name text default null,
  p_sponsor_tagline text default '',
  p_sponsor_url text default null,
  p_image_url text default null,
  p_rules_url text default null,
  p_sync_flight boolean default true
) returns public.prizes
language plpgsql security definer set search_path = public as $$
declare
  v_sponsor public.sponsors;
  v_sponsorship_id uuid;
  v_starts date;
  v_ends date;
  v_name text := btrim(coalesce(p_sponsor_name, ''));
  v_tagline text := btrim(coalesce(p_sponsor_tagline, ''));
  v_url text := nullif(btrim(coalesce(p_sponsor_url, '')), '');
  v_logo text := null;
  v_row public.prizes;
begin
  if not public.is_admin() then
    raise exception 'Admin MFA (aal2) required.';
  end if;
  if p_period_kind not in ('week', 'month', 'year') then
    raise exception 'Invalid period_kind %', p_period_kind;
  end if;

  if p_sponsor_id is not null then
    select * into v_sponsor from public.sponsors where id = p_sponsor_id;
    if v_sponsor.id is null then
      raise exception 'Selected sponsor does not exist.';
    end if;
    v_name := v_sponsor.name;
    if v_tagline = '' then v_tagline := v_sponsor.tagline; end if;
    if v_url is null then v_url := v_sponsor.website_url; end if;
    if v_sponsor.logo_approved_at is not null then v_logo := v_sponsor.logo_url; end if;

    if coalesce(p_sync_flight, true) and public.sponsor_is_cleared(p_sponsor_id) then
      if p_period_kind = 'week' then
        v_starts := p_period_key::date;
        v_ends := v_starts + 6;
      elsif p_period_kind = 'month' then
        v_starts := (p_period_key || '-01')::date;
        v_ends := (v_starts + interval '1 month - 1 day')::date;
      else
        v_starts := (p_period_key || '-01-01')::date;
        v_ends := (p_period_key || '-12-31')::date;
      end if;

      select id into v_sponsorship_id
      from public.sponsorships
      where placement = 'prize_presenter'
        and period_kind = p_period_kind
        and period_key = p_period_key
        and status in ('approved', 'live', 'draft')
      order by created_at desc
      limit 1;

      if v_sponsorship_id is not null then
        update public.sponsorships
        set sponsor_id = p_sponsor_id,
            starts_on = v_starts,
            ends_on = v_ends,
            status = case when public.chicago_today() between v_starts and v_ends then 'live' else 'approved' end,
            creative = jsonb_build_object(
              'prizeTitle', btrim(p_title),
              'prizeDescription', btrim(coalesce(p_description, '')),
              'arvUsd', greatest(0, coalesce(p_arv_usd, 0))
            )
        where id = v_sponsorship_id;
      else
        insert into public.sponsorships (
          sponsor_id, placement, period_kind, period_key, county, starts_on, ends_on, status, creative
        ) values (
          p_sponsor_id,
          'prize_presenter',
          p_period_kind,
          p_period_key,
          null,
          v_starts,
          v_ends,
          case when public.chicago_today() between v_starts and v_ends then 'live' else 'approved' end,
          jsonb_build_object(
            'prizeTitle', btrim(p_title),
            'prizeDescription', btrim(coalesce(p_description, '')),
            'arvUsd', greatest(0, coalesce(p_arv_usd, 0))
          )
        ) returning id into v_sponsorship_id;
      end if;
    end if;
  end if;

  if v_name = '' then
    raise exception 'Sponsor name is required.';
  end if;

  insert into public.prizes (
    period_kind, period_key, sponsor_id, sponsorship_id,
    sponsor_name, sponsor_tagline, sponsor_url, sponsor_logo_url,
    title, description, arv_usd, image_url, rules_url
  ) values (
    p_period_kind,
    p_period_key,
    p_sponsor_id,
    v_sponsorship_id,
    v_name,
    v_tagline,
    v_url,
    v_logo,
    btrim(p_title),
    btrim(coalesce(p_description, '')),
    greatest(0, coalesce(p_arv_usd, 0)),
    nullif(btrim(coalesce(p_image_url, '')), ''),
    nullif(btrim(coalesce(p_rules_url, '')), '')
  )
  on conflict (period_kind, period_key) do update set
    sponsor_id = excluded.sponsor_id,
    sponsorship_id = coalesce(excluded.sponsorship_id, public.prizes.sponsorship_id),
    sponsor_name = excluded.sponsor_name,
    sponsor_tagline = excluded.sponsor_tagline,
    sponsor_url = excluded.sponsor_url,
    sponsor_logo_url = excluded.sponsor_logo_url,
    title = excluded.title,
    description = excluded.description,
    arv_usd = excluded.arv_usd,
    image_url = excluded.image_url,
    rules_url = excluded.rules_url
  returning * into v_row;

  perform public.write_admin_audit(
    'prize.save',
    'prize',
    v_row.id::text,
    format('Saved %s prize (%s): %s · %s', p_period_kind, p_period_key, v_row.title, v_row.sponsor_name),
    jsonb_build_object('periodKind', p_period_kind, 'periodKey', p_period_key, 'sponsorId', p_sponsor_id, 'sponsorshipId', v_row.sponsorship_id)
  );

  return v_row;
end;
$$;
revoke all on function public.admin_save_prize(text, text, text, text, numeric, uuid, text, text, text, text, text, boolean) from public, anon;
grant execute on function public.admin_save_prize(text, text, text, text, numeric, uuid, text, text, text, text, text, boolean) to authenticated;

-- Atomic Featured / Sponsored Daily Puzzle scheduling & rescheduling RPC.
create or replace function public.admin_schedule_featured_puzzle(
  p_day date,
  p_title text,
  p_town text,
  p_county text,
  p_story text,
  p_credit text,
  p_art jsonb,
  p_settings jsonb,
  p_seed int,
  p_photo_path text,
  p_submission_id uuid default null,
  p_studio jsonb default null,
  p_slug text default null,
  p_sponsor_id uuid default null,
  p_sponsor_story_blurb text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_prev public.featured_puzzles;
  v_sponsor public.sponsors;
  v_sponsorship_id uuid := null;
  v_flight_status text;
begin
  if not public.is_admin() then
    raise exception 'Admin MFA (aal2) required.';
  end if;

  select * into v_prev from public.featured_puzzles where day = p_day for update;

  if p_sponsor_id is not null then
    if not public.sponsor_is_cleared(p_sponsor_id) then
      raise exception 'Selected sponsor must have active status, brand permission, and signed agreement date before sponsoring a Daily Puzzle.';
    end if;
    select * into v_sponsor from public.sponsors where id = p_sponsor_id;
    v_flight_status := case when p_day <= public.chicago_today() then 'live' else 'approved' end;

    if v_prev.sponsorship_id is not null and exists (select 1 from public.sponsorships where id = v_prev.sponsorship_id) then
      update public.sponsorships
      set sponsor_id = p_sponsor_id,
          county = p_county,
          starts_on = p_day,
          ends_on = p_day,
          status = v_flight_status,
          creative = jsonb_build_object(
            'headline', btrim(p_title),
            'storyBlurb', coalesce(nullif(btrim(coalesce(p_sponsor_story_blurb, '')), ''), btrim(coalesce(p_story, '')))
          )
      where id = v_prev.sponsorship_id
      returning id into v_sponsorship_id;
    else
      insert into public.sponsorships (
        sponsor_id, placement, period_kind, period_key, county, starts_on, ends_on, status, creative
      ) values (
        p_sponsor_id,
        'sponsored_puzzle',
        null,
        null,
        p_county,
        p_day,
        p_day,
        v_flight_status,
        jsonb_build_object(
          'headline', btrim(p_title),
          'storyBlurb', coalesce(nullif(btrim(coalesce(p_sponsor_story_blurb, '')), ''), btrim(coalesce(p_story, '')))
        )
      ) returning id into v_sponsorship_id;
    end if;
  elsif v_prev.sponsorship_id is not null then
    update public.sponsorships
    set status = 'ended'
    where id = v_prev.sponsorship_id and placement = 'sponsored_puzzle';
  end if;

  insert into public.featured_puzzles (
    day, title, town, county, story, credit, art, settings, seed, photo_path, submission_id,
    sponsor_id, sponsorship_id, sponsor_name, sponsor_tagline, sponsor_url, sponsor_logo_url
  ) values (
    p_day,
    btrim(p_title),
    btrim(coalesce(p_town, '')),
    btrim(p_county),
    btrim(coalesce(p_story, '')),
    btrim(p_credit),
    p_art,
    p_settings,
    p_seed,
    p_photo_path,
    p_submission_id,
    v_sponsor.id,
    v_sponsorship_id,
    v_sponsor.name,
    v_sponsor.tagline,
    v_sponsor.website_url,
    case when v_sponsor.logo_approved_at is not null then v_sponsor.logo_url else null end
  )
  on conflict (day) do update set
    title = excluded.title,
    town = excluded.town,
    county = excluded.county,
    story = excluded.story,
    credit = excluded.credit,
    art = excluded.art,
    settings = excluded.settings,
    seed = excluded.seed,
    photo_path = excluded.photo_path,
    submission_id = excluded.submission_id,
    sponsor_id = excluded.sponsor_id,
    sponsorship_id = excluded.sponsorship_id,
    sponsor_name = excluded.sponsor_name,
    sponsor_tagline = excluded.sponsor_tagline,
    sponsor_url = excluded.sponsor_url,
    sponsor_logo_url = excluded.sponsor_logo_url;

  if v_prev.submission_id is not null and v_prev.submission_id is distinct from p_submission_id then
    update public.submissions set featured_on = null where id = v_prev.submission_id and featured_on = p_day;
  end if;

  if p_submission_id is not null then
    update public.submissions
    set status = 'approved',
        featured_on = p_day,
        studio = coalesce(p_studio, studio),
        slug = coalesce(p_slug, slug)
    where id = p_submission_id;
  end if;

  perform public.write_admin_audit(
    'featured_puzzle.schedule',
    'featured_puzzle',
    p_day::text,
    format('Scheduled Daily Puzzle "%s" for %s%s', btrim(p_title), p_day, case when v_sponsor.id is not null then ' (Sponsored by ' || v_sponsor.name || ')' else '' end),
    jsonb_build_object('day', p_day, 'submissionId', p_submission_id, 'sponsorId', v_sponsor.id, 'sponsorshipId', v_sponsorship_id)
  );

  return jsonb_build_object(
    'day', p_day,
    'sponsorshipId', v_sponsorship_id,
    'previousPhotoPath', case when v_prev.photo_path is distinct from p_photo_path then v_prev.photo_path else null end
  );
end;
$$;
revoke all on function public.admin_schedule_featured_puzzle(date, text, text, text, text, text, jsonb, jsonb, int, text, uuid, jsonb, text, uuid, text) from public, anon;
grant execute on function public.admin_schedule_featured_puzzle(date, text, text, text, text, text, jsonb, jsonb, int, text, uuid, jsonb, text, uuid, text) to authenticated;

create or replace function public.admin_unschedule_featured_puzzle(p_day date)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_prev public.featured_puzzles;
begin
  if not public.is_admin() then
    raise exception 'Admin MFA (aal2) required.';
  end if;

  delete from public.featured_puzzles where day = p_day returning * into v_prev;
  if v_prev.day is null then
    return jsonb_build_object('day', p_day, 'removedPhotoPath', null);
  end if;

  update public.submissions
  set featured_on = null
  where featured_on = p_day or (v_prev.submission_id is not null and id = v_prev.submission_id);

  if v_prev.sponsorship_id is not null then
    if exists (select 1 from public.sponsor_daily_stats where sponsorship_id = v_prev.sponsorship_id) then
      update public.sponsorships set status = 'ended' where id = v_prev.sponsorship_id;
    else
      delete from public.sponsorships where id = v_prev.sponsorship_id and placement = 'sponsored_puzzle';
    end if;
  end if;

  perform public.write_admin_audit(
    'featured_puzzle.unschedule',
    'featured_puzzle',
    p_day::text,
    format('Unscheduled Daily Puzzle "%s" from %s', v_prev.title, p_day),
    jsonb_build_object('day', p_day, 'submissionId', v_prev.submission_id, 'sponsorshipId', v_prev.sponsorship_id)
  );

  return jsonb_build_object('day', p_day, 'removedPhotoPath', v_prev.photo_path);
end;
$$;
revoke all on function public.admin_unschedule_featured_puzzle(date) from public, anon;
grant execute on function public.admin_unschedule_featured_puzzle(date) to authenticated;

create or replace function public.admin_publish_community_photo(
  p_id uuid default null,
  p_submission_id uuid default null,
  p_title text default '',
  p_town text default '',
  p_county text default '',
  p_story text default '',
  p_credit text default '',
  p_photo_path text default '',
  p_width int default 1080,
  p_height int default 1080,
  p_show_on_home boolean default true,
  p_show_between_levels boolean default true,
  p_active boolean default true
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_prev public.community_photos;
  v_target_id uuid;
  v_width int := greatest(120, least(8192, coalesce(p_width, 1080)));
  v_height int := greatest(120, least(8192, coalesce(p_height, 1080)));
  v_active boolean := coalesce(p_active, true);
  v_season text := '';
  v_author_key text := null;
begin
  if not public.is_admin() then
    raise exception 'Admin MFA (aal2) required.';
  end if;

  if p_submission_id is not null then
    select * into v_prev from public.community_photos where submission_id = p_submission_id for update;
    select coalesce(s.captured_season, ''), s.author_key
    into v_season, v_author_key
    from public.submissions s
    where s.id = p_submission_id;
  end if;
  if v_prev.id is null and p_id is not null then
    select * into v_prev from public.community_photos where id = p_id for update;
  end if;

  v_target_id := coalesce(v_prev.id, p_id, gen_random_uuid());
  v_season := coalesce(nullif(btrim(v_season), ''), coalesce(v_prev.captured_season, ''));
  v_author_key := coalesce(
    nullif(btrim(v_author_key), ''),
    v_prev.author_key,
    case when btrim(coalesce(p_credit, '')) <> '' then 'nbr_' || substr(md5('pfi-author:' || lower(btrim(p_credit))), 1, 14) else null end
  );

  insert into public.community_photos (
    id, submission_id, title, town, county, story, credit, photo_path,
    width, height, show_on_home, show_between_levels, active, published_at,
    captured_season, author_key
  ) values (
    v_target_id,
    p_submission_id,
    btrim(p_title),
    btrim(coalesce(p_town, '')),
    btrim(p_county),
    btrim(coalesce(p_story, '')),
    btrim(p_credit),
    btrim(p_photo_path),
    v_width,
    v_height,
    coalesce(p_show_on_home, true),
    coalesce(p_show_between_levels, true),
    v_active,
    coalesce(v_prev.published_at, now()),
    v_season,
    v_author_key
  )
  on conflict (id) do update set
    submission_id = coalesce(excluded.submission_id, public.community_photos.submission_id),
    title = excluded.title,
    town = excluded.town,
    county = excluded.county,
    story = excluded.story,
    credit = excluded.credit,
    photo_path = excluded.photo_path,
    width = excluded.width,
    height = excluded.height,
    show_on_home = excluded.show_on_home,
    show_between_levels = excluded.show_between_levels,
    active = excluded.active,
    captured_season = excluded.captured_season,
    author_key = coalesce(excluded.author_key, public.community_photos.author_key);

  if p_submission_id is not null then
    update public.submissions
    set status = 'approved',
        rejection_reason = null,
        title = left(btrim(p_title), 60),
        town = left(btrim(coalesce(p_town, '')), 40),
        county = left(btrim(p_county), 40),
        story = left(btrim(coalesce(p_story, '')), 280),
        author_key = coalesce(author_key, v_author_key)
    where id = p_submission_id;
  end if;

  perform public.write_admin_audit(
    'community_photo.publish',
    'community_photo',
    v_target_id::text,
    format('Published Neighbor Snapshot "%s" (%s)', btrim(p_title), btrim(p_county)),
    jsonb_build_object(
      'submissionId', p_submission_id,
      'county', btrim(p_county),
      'showOnHome', coalesce(p_show_on_home, true),
      'showBetweenLevels', coalesce(p_show_between_levels, true)
    )
  );

  return jsonb_build_object(
    'id', v_target_id,
    'previousPhotoPath', case when v_prev.photo_path is not null and v_prev.photo_path is distinct from btrim(p_photo_path) then v_prev.photo_path else null end
  );
end;
$$;
revoke all on function public.admin_publish_community_photo(uuid, uuid, text, text, text, text, text, text, int, int, boolean, boolean, boolean) from public, anon;
grant execute on function public.admin_publish_community_photo(uuid, uuid, text, text, text, text, text, text, int, int, boolean, boolean, boolean) to authenticated;

create or replace function public.admin_unpublish_community_photo(p_id uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_prev public.community_photos;
begin
  if not public.is_admin() then
    raise exception 'Admin MFA (aal2) required.';
  end if;

  delete from public.community_photos where id = p_id returning * into v_prev;
  if v_prev.id is null then
    return jsonb_build_object('id', p_id, 'removedPhotoPath', null);
  end if;

  perform public.write_admin_audit(
    'community_photo.unpublish',
    'community_photo',
    p_id::text,
    format('Unpublished Neighbor Snapshot "%s" (%s)', v_prev.title, v_prev.county),
    jsonb_build_object('submissionId', v_prev.submission_id, 'county', v_prev.county)
  );

  return jsonb_build_object('id', p_id, 'removedPhotoPath', v_prev.photo_path);
end;
$$;
revoke all on function public.admin_unpublish_community_photo(uuid) from public, anon;
grant execute on function public.admin_unpublish_community_photo(uuid) to authenticated;

-- Non-PII automatic audit triggers for direct admin table updates.
create or replace function public.audit_admin_table_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_id text := '';
  v_summary text := '';
  v_meta jsonb := '{}'::jsonb;
begin
  if not public.is_admin() then
    return coalesce(new, old);
  end if;

  if tg_table_name = 'submissions' then
    v_id := coalesce(new.id, old.id)::text;
    v_summary := format('Submission "%s" -> %s', coalesce(new.title, old.title), coalesce(new.status, 'deleted'));
    v_meta := jsonb_build_object('status', coalesce(new.status, 'deleted'), 'county', coalesce(new.county, old.county), 'featuredOn', new.featured_on);
  elsif tg_table_name = 'sponsors' then
    v_id := coalesce(new.id, old.id)::text;
    v_summary := format('Sponsor "%s" (%s)', coalesce(new.name, old.name), lower(tg_op));
    v_meta := jsonb_build_object('active', new.active, 'category', coalesce(new.category, old.category));
  elsif tg_table_name = 'sponsor_private' then
    v_id := coalesce(new.sponsor_id, old.sponsor_id)::text;
    v_summary := format('Updated sponsor clearance (permission=%s, signed=%s)', coalesce(new.brand_permission_granted::text, 'false'), coalesce(new.agreement_signed_on::text, 'none'));
    v_meta := jsonb_build_object('brandPermissionGranted', new.brand_permission_granted, 'agreementSignedOn', new.agreement_signed_on);
  elsif tg_table_name = 'sponsorships' then
    v_id := coalesce(new.id, old.id)::text;
    v_summary := format('Flight %s (%s -> %s) [%s]', coalesce(new.placement, old.placement), coalesce(new.starts_on, old.starts_on), coalesce(new.ends_on, old.ends_on), coalesce(new.status, 'deleted'));
    v_meta := jsonb_build_object('placement', coalesce(new.placement, old.placement), 'status', coalesce(new.status, 'deleted'), 'sponsorId', coalesce(new.sponsor_id, old.sponsor_id));
  elsif tg_table_name = 'sponsor_offers' then
    v_id := coalesce(new.id, old.id)::text;
    v_summary := format('Neighbor perk "%s" (%s)', coalesce(new.title, old.title), lower(tg_op));
    v_meta := jsonb_build_object('active', new.active, 'unlockRule', coalesce(new.unlock_rule, old.unlock_rule));
  elsif tg_table_name = 'prize_awards' and tg_op = 'UPDATE' and old.status is distinct from new.status then
    -- Never record recipient names, emails, or street addresses in audit logs.
    v_id := new.id::text;
    v_summary := format('Award status %s -> %s (%s %s)', old.status, new.status, new.period_kind, new.period_key);
    v_meta := jsonb_build_object('oldStatus', old.status, 'newStatus', new.status, 'periodKind', new.period_kind, 'periodKey', new.period_key);
  elsif tg_table_name = 'players' and tg_op = 'UPDATE' and old.banned is distinct from new.banned then
    v_id := new.id::text;
    v_summary := format('Player @%s banned=%s', new.handle, new.banned);
    v_meta := jsonb_build_object('handle', new.handle, 'banned', new.banned);
  elsif tg_table_name = 'anomaly_flags' and tg_op = 'UPDATE' and old.resolved is distinct from new.resolved then
    v_id := new.id::text;
    v_summary := format('Anomaly flag #%s resolved=%s (%s)', new.id, new.resolved, new.kind);
    v_meta := jsonb_build_object('kind', new.kind, 'severity', new.severity, 'resolved', new.resolved);
  else
    return coalesce(new, old);
  end if;

  perform public.write_admin_audit(tg_table_name || '.' || lower(tg_op), tg_table_name, v_id, v_summary, v_meta);
  return coalesce(new, old);
end;
$$;
revoke all on function public.audit_admin_table_change() from public, anon, authenticated;

drop trigger if exists trg_audit_submissions on public.submissions;
create trigger trg_audit_submissions after update or delete on public.submissions for each row execute function public.audit_admin_table_change();
drop trigger if exists trg_audit_sponsors on public.sponsors;
create trigger trg_audit_sponsors after insert or update or delete on public.sponsors for each row execute function public.audit_admin_table_change();
drop trigger if exists trg_audit_sponsor_private on public.sponsor_private;
create trigger trg_audit_sponsor_private after insert or update on public.sponsor_private for each row execute function public.audit_admin_table_change();
drop trigger if exists trg_audit_sponsorships on public.sponsorships;
create trigger trg_audit_sponsorships after insert or update or delete on public.sponsorships for each row execute function public.audit_admin_table_change();
drop trigger if exists trg_audit_sponsor_offers on public.sponsor_offers;
create trigger trg_audit_sponsor_offers after insert or update or delete on public.sponsor_offers for each row execute function public.audit_admin_table_change();
drop trigger if exists trg_audit_prize_awards on public.prize_awards;
create trigger trg_audit_prize_awards after update on public.prize_awards for each row execute function public.audit_admin_table_change();
drop trigger if exists trg_audit_players on public.players;
create trigger trg_audit_players after update on public.players for each row execute function public.audit_admin_table_change();
drop trigger if exists trg_audit_anomaly_flags on public.anomaly_flags;
create trigger trg_audit_anomaly_flags after update on public.anomaly_flags for each row execute function public.audit_admin_table_change();

-- ---------- Postcards from the Midwest: submission provenance & verified Neighbor Referrals ----------
alter table public.submissions add column if not exists state_code text not null default 'IA' check (char_length(state_code) between 2 and 3);
alter table public.submissions add column if not exists photographer text not null default '' check (char_length(photographer) <= 60);
update public.xp_config set photo_approved = 0, photo_featured_bonus = 0 where id = 1;

-- Shareable Neighbor Codes (maps a player's short code or leaderboard handle to their auth uid).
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

-- Verified Level-3 Neighbor Referrals (+75 Coins on device, 0 Pop Cans — never touches Prize Boards).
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

-- Self-service player data deletion RPC (Google Play Data Safety compliance)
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

  delete from public.player_private_contact where player_id = v_uid;
  delete from public.player_notification_prefs where user_id = v_uid;
  delete from public.player_meta_reward_claims where player_id = v_uid;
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

-- ---------- Iowa Showdown (1v1 Asynchronous Skill Duel Mode) ----------
create table if not exists public.showdown_runs (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references auth.users (id) on delete cascade,
  handle text not null check (char_length(handle) between 2 and 24),
  county text not null default 'Polk' check (char_length(county) between 2 and 40),
  board_seed text not null check (char_length(board_seed) between 1 and 80),
  -- Legacy columns from points-based duels; duels are now decided by clear time.
  score int check (score >= 0 and score <= 50000),
  stars int check (stars in (0, 2, 3)),
  elapsed_ms int not null check (elapsed_ms >= 1000 and elapsed_ms <= 3600000),
  moves_used int check (moves_used >= 0 and moves_used <= 5000),
  created_at timestamptz not null default now()
);
alter table public.showdown_runs alter column score drop not null;
alter table public.showdown_runs alter column stars drop not null;
alter table public.showdown_runs alter column moves_used drop not null;
create index if not exists showdown_runs_seed_time_idx on public.showdown_runs (board_seed, elapsed_ms asc);
create index if not exists showdown_runs_player_created_idx on public.showdown_runs (player_id, created_at desc);
alter table public.showdown_runs enable row level security;
drop policy if exists "authenticated insert own showdown_runs" on public.showdown_runs;
create policy "authenticated insert own showdown_runs" on public.showdown_runs for insert to authenticated
  with check (auth.uid() = player_id);
drop policy if exists "authenticated read opponent showdown_runs" on public.showdown_runs;
create policy "authenticated read opponent showdown_runs" on public.showdown_runs for select to authenticated
  using (true);

drop function if exists public.match_showdown_ghost(text, int);
create or replace function public.match_showdown_ghost(
  p_board_seed text,
  p_target_ms int default 120000
) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_row record;
begin
  select r.id, r.handle, r.county, r.board_seed, r.elapsed_ms, r.created_at
  into v_row
  from public.showdown_runs r
  where r.board_seed = p_board_seed
    and (v_uid is null or r.player_id <> v_uid)
  order by abs(r.elapsed_ms - coalesce(p_target_ms, 120000)) asc, r.created_at desc
  limit 1;

  if v_row is null then return null; end if;

  return jsonb_build_object(
    'id', v_row.id,
    'handle', v_row.handle,
    'county', v_row.county,
    'board_seed', v_row.board_seed,
    'elapsed_ms', v_row.elapsed_ms,
    'created_at', v_row.created_at
  );
end;
$$;
grant execute on function public.match_showdown_ghost(text, int) to anon, authenticated;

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
create index if not exists showdown_profiles_league_trophies_idx on public.showdown_profiles (league, weekly_trophies desc);
alter table public.showdown_profiles enable row level security;
drop policy if exists "authenticated read own showdown_profiles" on public.showdown_profiles;
create policy "authenticated read own showdown_profiles" on public.showdown_profiles for select to authenticated
  using (auth.uid() = player_id or public.is_admin());
drop policy if exists "authenticated insert own showdown_profiles" on public.showdown_profiles;
create policy "authenticated insert own showdown_profiles" on public.showdown_profiles for insert to authenticated
  with check (auth.uid() = player_id);
drop policy if exists "authenticated update own showdown_profiles" on public.showdown_profiles;
create policy "authenticated update own showdown_profiles" on public.showdown_profiles for update to authenticated
  using (auth.uid() = player_id) with check (auth.uid() = player_id);

-- ---------- Neighbor Thanks counter & hardened atomic increment RPC ----------
alter table public.community_photos
  add column if not exists thanks_count int not null default 0 check (thanks_count >= 0);

alter table public.featured_puzzles
  add column if not exists thanks_count int not null default 0 check (thanks_count >= 0);

-- ---------- Community Postcards & Neighbor Loop (metadata, rewards, hardened thanks, push prefs) ----------
alter table public.submissions
  add column if not exists captured_season text not null default '' check (char_length(captured_season) <= 40);
alter table public.submissions
  add column if not exists rejection_reason text check (rejection_reason is null or char_length(rejection_reason) <= 280);
alter table public.submissions
  add column if not exists author_key text check (author_key is null or char_length(author_key) <= 64);
alter table public.submissions
  add column if not exists submitter_id uuid references auth.users on delete set null default auth.uid();

alter table public.community_photos
  add column if not exists captured_season text not null default '' check (char_length(captured_season) <= 40);
alter table public.community_photos
  add column if not exists author_key text check (author_key is null or char_length(author_key) <= 64);

alter table public.featured_puzzles
  add column if not exists captured_season text not null default '' check (char_length(captured_season) <= 40);
alter table public.featured_puzzles
  add column if not exists author_key text check (author_key is null or char_length(author_key) <= 64);

create index if not exists community_photos_author_key_idx
  on public.community_photos (author_key) where author_key is not null;
create index if not exists community_photos_county_active_idx
  on public.community_photos (county, published_at desc) where active = true;
create index if not exists featured_puzzles_author_key_idx
  on public.featured_puzzles (author_key) where author_key is not null;
create index if not exists submissions_submitter_idx
  on public.submissions (submitter_id) where submitter_id is not null;

drop policy if exists "players submit" on public.submissions;
create policy "players submit" on public.submissions for insert to anon, authenticated
  with check (
    status = 'pending'
    and review_note is null
    and rejection_reason is null
    and studio is null
    and featured_on is null
    and (submitter_id is null or submitter_id = auth.uid())
    and photo_path = 'pending/' || id::text || '.jpg'
  );

drop function if exists public.submission_statuses(uuid[]);
create or replace function public.submission_statuses(ids uuid[])
returns table (
  id uuid,
  status text,
  featured_on date,
  gallery_published boolean,
  rejection_reason text,
  thanks_count int
)
language sql stable security definer set search_path = public as $$
  select
    s.id,
    s.status,
    s.featured_on,
    exists (
      select 1 from public.community_photos cp
      where cp.submission_id = s.id and cp.active = true
    ) as gallery_published,
    coalesce(nullif(btrim(s.rejection_reason), ''), nullif(btrim(s.review_note), '')) as rejection_reason,
    greatest(
      coalesce((select max(cp.thanks_count) from public.community_photos cp where cp.submission_id = s.id), 0),
      coalesce((select max(fp.thanks_count) from public.featured_puzzles fp where fp.submission_id = s.id), 0)
    )::int as thanks_count
  from public.submissions s
  where s.id = any (ids[1:50]);
$$;
grant execute on function public.submission_statuses(uuid[]) to anon, authenticated;

create or replace function public.sync_featured_puzzle_metadata()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_season text := '';
  v_author_key text := null;
begin
  if new.submission_id is not null then
    select coalesce(s.captured_season, ''), s.author_key
    into v_season, v_author_key
    from public.submissions s
    where s.id = new.submission_id;
  end if;

  if btrim(coalesce(new.captured_season, '')) = '' and btrim(coalesce(v_season, '')) <> '' then
    new.captured_season := btrim(v_season);
  end if;

  if new.author_key is null then
    new.author_key := coalesce(
      nullif(btrim(v_author_key), ''),
      case when btrim(coalesce(new.credit, '')) <> '' then 'nbr_' || substr(md5('pfi-author:' || lower(btrim(new.credit))), 1, 14) else null end
    );
  end if;

  return new;
end;
$$;
revoke all on function public.sync_featured_puzzle_metadata() from public, anon, authenticated;
drop trigger if exists trg_sync_featured_puzzle_metadata on public.featured_puzzles;
create trigger trg_sync_featured_puzzle_metadata
  before insert or update on public.featured_puzzles
  for each row execute function public.sync_featured_puzzle_metadata();

create table if not exists public.photo_reward_claims (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references auth.users on delete cascade,
  submission_id uuid not null references public.submissions (id) on delete cascade,
  reward_type text not null check (reward_type in ('approved', 'featured')),
  coins_awarded int not null default 0 check (coins_awarded >= 0),
  diesel_awarded int not null default 0 check (diesel_awarded >= 0),
  claimed_at timestamptz not null default now(),
  unique (player_id, submission_id, reward_type)
);
create index if not exists photo_reward_claims_player_idx on public.photo_reward_claims (player_id, claimed_at desc);
alter table public.photo_reward_claims enable row level security;
drop policy if exists "players read own photo_reward_claims" on public.photo_reward_claims;
create policy "players read own photo_reward_claims"
  on public.photo_reward_claims for select to authenticated
  using (player_id = auth.uid() or public.is_admin());

create or replace function public.claim_photo_submission_rewards(
  p_submission_id uuid,
  p_reward_type text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_type text := lower(btrim(coalesce(p_reward_type, '')));
  v_sub public.submissions;
  v_gallery_live boolean := false;
  v_featured_live boolean := false;
  v_coins int := 0;
  v_diesel int := 0;
  v_inserted public.photo_reward_claims;
begin
  if v_uid is null then
    raise exception 'Authentication required to claim photo rewards.';
  end if;
  if v_type not in ('approved', 'featured') then
    raise exception 'Invalid photo reward type.';
  end if;

  select * into v_sub from public.submissions where id = p_submission_id;
  if v_sub.id is null then
    return jsonb_build_object('claimed', false, 'alreadyClaimed', false, 'reason', 'not_found', 'coins', 0, 'diesel', 0);
  end if;
  if v_sub.submitter_id is not null and v_sub.submitter_id <> v_uid then
    raise exception 'Only the original submitter may claim rewards for this postcard.';
  end if;

  select exists (select 1 from public.community_photos cp where cp.submission_id = v_sub.id and cp.active = true)
  into v_gallery_live;
  select (v_sub.featured_on is not null or exists (select 1 from public.featured_puzzles fp where fp.submission_id = v_sub.id))
  into v_featured_live;

  if v_type = 'approved' then
    if not (v_sub.status = 'approved' or v_gallery_live or v_featured_live) then
      return jsonb_build_object('claimed', false, 'alreadyClaimed', false, 'reason', 'not_approved', 'coins', 0, 'diesel', 0);
    end if;
    v_coins := 100;
    v_diesel := 1;
  else
    if not v_featured_live then
      return jsonb_build_object('claimed', false, 'alreadyClaimed', false, 'reason', 'not_featured', 'coins', 0, 'diesel', 0);
    end if;
    v_coins := 250;
    v_diesel := 0;
  end if;

  insert into public.photo_reward_claims (player_id, submission_id, reward_type, coins_awarded, diesel_awarded)
  values (v_uid, p_submission_id, v_type, v_coins, v_diesel)
  on conflict (player_id, submission_id, reward_type) do nothing
  returning * into v_inserted;

  if v_inserted.id is null then
    return jsonb_build_object('claimed', false, 'alreadyClaimed', true, 'rewardType', v_type, 'coins', 0, 'diesel', 0);
  end if;

  return jsonb_build_object(
    'claimed', true,
    'alreadyClaimed', false,
    'rewardType', v_type,
    'coins', v_inserted.coins_awarded,
    'diesel', v_inserted.diesel_awarded
  );
end;
$$;
revoke all on function public.claim_photo_submission_rewards(uuid, text) from public, anon;
grant execute on function public.claim_photo_submission_rewards(uuid, text) to authenticated;

create table if not exists public.neighbor_thanks_events (
  id bigserial primary key,
  target_kind text not null check (target_kind in ('community_photo', 'featured_puzzle')),
  target_key text not null check (char_length(target_key) between 1 and 80),
  actor_key text not null check (char_length(actor_key) between 4 and 80),
  created_at timestamptz not null default now(),
  unique (target_kind, target_key, actor_key)
);
create index if not exists neighbor_thanks_events_actor_recent_idx
  on public.neighbor_thanks_events (actor_key, created_at desc);
alter table public.neighbor_thanks_events enable row level security;

revoke update (thanks_count) on public.community_photos from public, anon, authenticated;
revoke update (thanks_count) on public.featured_puzzles from public, anon, authenticated;

drop function if exists public.increment_neighbor_thanks(text, text);
drop function if exists public.increment_neighbor_thanks(text, text, text);
create or replace function public.increment_neighbor_thanks(
  p_target_kind text,
  p_target_key text,
  p_actor_key text default null
) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_kind text := lower(btrim(coalesce(p_target_kind, '')));
  v_key text := left(btrim(coalesce(p_target_key, '')), 80);
  v_actor text := coalesce(
    auth.uid()::text,
    nullif(left(regexp_replace(btrim(coalesce(p_actor_key, '')), '[^A-Za-z0-9:_-]', '', 'g'), 80), '')
  );
  v_recent_count int := 0;
  v_inserted_id bigint := null;
  v_sub_id uuid := null;
  v_new_count int := null;
  v_uuid uuid := null;
  v_day date := null;
begin
  if v_key = '' or v_kind not in ('community_photo', 'featured_puzzle') then
    return 0;
  end if;
  if v_actor is null or char_length(v_actor) < 4 then
    raise exception 'Missing actor key for neighbor thanks.';
  end if;

  select count(*) into v_recent_count
  from public.neighbor_thanks_events
  where actor_key = v_actor and created_at >= now() - interval '60 seconds';
  if v_recent_count >= 20 then
    raise exception 'Rate limit exceeded: please pause a moment before sending more thanks.';
  end if;

  insert into public.neighbor_thanks_events (target_kind, target_key, actor_key)
  values (v_kind, v_key, v_actor)
  on conflict (target_kind, target_key, actor_key) do nothing
  returning id into v_inserted_id;

  if v_kind = 'community_photo' then
    begin v_uuid := v_key::uuid; exception when others then v_uuid := null; end;
    if v_uuid is null then return 0; end if;

    if v_inserted_id is not null then
      update public.community_photos
      set thanks_count = thanks_count + 1
      where id = v_uuid or submission_id = v_uuid
      returning thanks_count, submission_id into v_new_count, v_sub_id;

      if v_new_count is not null and v_sub_id is not null then
        update public.featured_puzzles
        set thanks_count = greatest(thanks_count + 1, v_new_count)
        where submission_id = v_sub_id;
      end if;
    else
      select thanks_count into v_new_count
      from public.community_photos where id = v_uuid or submission_id = v_uuid limit 1;
    end if;
  elsif v_kind = 'featured_puzzle' then
    begin v_day := v_key::date; exception when others then v_day := null; end;
    if v_day is not null then
      if v_inserted_id is not null then
        update public.featured_puzzles
        set thanks_count = thanks_count + 1
        where day = v_day
        returning thanks_count, submission_id into v_new_count, v_sub_id;
      else
        select thanks_count into v_new_count from public.featured_puzzles where day = v_day limit 1;
      end if;
    else
      begin v_uuid := v_key::uuid; exception when others then v_uuid := null; end;
      if v_uuid is not null then
        if v_inserted_id is not null then
          update public.featured_puzzles
          set thanks_count = thanks_count + 1
          where submission_id = v_uuid
          returning thanks_count, submission_id into v_new_count, v_sub_id;
        else
          select thanks_count into v_new_count from public.featured_puzzles where submission_id = v_uuid limit 1;
        end if;
      end if;
    end if;

    if v_inserted_id is not null and v_new_count is not null and v_sub_id is not null then
      update public.community_photos
      set thanks_count = greatest(thanks_count + 1, v_new_count)
      where submission_id = v_sub_id;
    end if;
  end if;

  return coalesce(v_new_count, 0);
end;
$$;
revoke all on function public.increment_neighbor_thanks(text, text, text) from public;
grant execute on function public.increment_neighbor_thanks(text, text, text) to anon, authenticated;

create table if not exists public.player_notification_prefs (
  user_id uuid primary key references auth.users on delete cascade,
  postcard_status_alerts boolean not null default true,
  thanks_milestone_digests boolean not null default true,
  weekly_neighbor_drop boolean not null default false,
  push_token text check (push_token is null or char_length(push_token) <= 255),
  push_platform text check (push_platform is null or push_platform in ('ios', 'android', 'web')),
  updated_at timestamptz not null default now()
);
alter table public.player_notification_prefs enable row level security;
drop policy if exists "players read own notification prefs" on public.player_notification_prefs;
create policy "players read own notification prefs"
  on public.player_notification_prefs for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists "players insert own notification prefs" on public.player_notification_prefs;
create policy "players insert own notification prefs"
  on public.player_notification_prefs for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists "players update own notification prefs" on public.player_notification_prefs;
create policy "players update own notification prefs"
  on public.player_notification_prefs for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "players delete own notification prefs" on public.player_notification_prefs;
create policy "players delete own notification prefs"
  on public.player_notification_prefs for delete to authenticated
  using (user_id = auth.uid() or public.is_admin());





-- =============================================================================
-- Mirror of 20261225000000_sponsorship_inventory_and_conflicts.sql
-- Centralized Sponsorship Inventory, Half-Open Intervals & Conflict Protection
-- =============================================================================
do $$
declare
  v_con record;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.sponsors'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%category%'
  loop
    execute format('alter table public.sponsors drop constraint if exists %I', v_con.conname);
  end loop;
end $$;

alter table public.sponsors
  add constraint sponsors_category_check check (
    category in (
      'food_dining',
      'fuel_convenience',
      'farm_creamery',
      'local_retail',
      'tourism_lodging',
      'community_events',
      'hardware_ag',
      'banking_credit',
      'insurance',
      'automotive',
      'healthcare_wellness',
      'professional_services',
      'other_local'
    )
  );

alter table public.sponsorships
  add column if not exists state text not null default 'IA',
  add column if not exists counties text[] not null default '{}'::text[],
  add column if not exists industry_category text,
  add column if not exists starts_at timestamptz,
  add column if not exists ends_at timestamptz,
  add column if not exists exclusivity_scope text not null default 'placement_default',
  add column if not exists pause_releases_inventory boolean not null default false;

update public.sponsorships
set
  state = upper(coalesce(nullif(btrim(state), ''), 'IA')),
  counties = case
    when (counties is null or array_length(counties, 1) is null) and county is not null and btrim(county) <> ''
      then array[btrim(county)]
    else coalesce(counties, '{}'::text[])
  end,
  starts_at = coalesce(starts_at, (starts_on::timestamp at time zone 'America/Chicago')),
  ends_at = coalesce(ends_at, ((ends_on + 1)::timestamp at time zone 'America/Chicago'))
where starts_at is null
   or ends_at is null
   or state is null
   or state <> upper(state)
   or ((counties is null or array_length(counties, 1) is null) and county is not null and btrim(county) <> '');

do $$
declare
  v_con record;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.sponsorships'::regclass
      and contype = 'c'
      and (
        pg_get_constraintdef(oid) ilike '%placement%'
        or pg_get_constraintdef(oid) ilike '%status%'
        or pg_get_constraintdef(oid) ilike '%exclusivity_scope%'
        or pg_get_constraintdef(oid) ilike '%state%'
        or pg_get_constraintdef(oid) ilike '%ends_at%'
      )
  loop
    execute format('alter table public.sponsorships drop constraint if exists %I', v_con.conname);
  end loop;
end $$;

alter table public.sponsorships
  add constraint sponsorships_state_check check (state ~ '^[A-Z]{2}$'),
  add constraint sponsorships_placement_check check (
    placement in (
      'statewide_presenting_annual',
      'monthly_championship',
      'weekly_community',
      'county_presenting',
      'featured_neighbor_perk',
      'standard_neighbor_perk',
      'prize_presenter',
      'fuel_stop',
      'county_postage',
      'sponsored_puzzle',
      'supporting',
      'offer'
    )
  ),
  add constraint sponsorships_status_check check (
    status in (
      'draft',
      'pending',
      'reserved',
      'active',
      'paused',
      'completed',
      'expired',
      'cancelled',
      'approved',
      'live',
      'ended'
    )
  ),
  add constraint sponsorships_exclusivity_scope_check check (
    exclusivity_scope in (
      'placement_default',
      'county_industry',
      'multi_county_industry',
      'statewide_industry'
    )
  ),
  add constraint sponsorships_half_open_interval_check check (
    starts_at is null or ends_at is null or ends_at > starts_at
  );

create index if not exists idx_sponsorships_inventory_lookup
  on public.sponsorships (state, placement, status, starts_at, ends_at);

create table if not exists public.sponsorship_contracts (
  sponsorship_id uuid primary key references public.sponsorships (id) on delete cascade,
  contract_value_cents int check (contract_value_cents is null or contract_value_cents >= 0),
  payment_status text not null default 'unpaid' check (
    payment_status in ('unpaid', 'invoiced', 'partial', 'paid', 'comped', 'refunded')
  ),
  internal_notes text not null default '' check (char_length(internal_notes) <= 2000),
  updated_at timestamptz not null default now()
);
alter table public.sponsorship_contracts enable row level security;
drop policy if exists "admins manage sponsorship_contracts" on public.sponsorship_contracts;
create policy "admins manage sponsorship_contracts"
  on public.sponsorship_contracts for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create table if not exists public.sponsorship_inventory_settings (
  state text primary key check (state ~ '^[A-Z]{2}$'),
  featured_perk_cap_per_county int not null default 3 check (featured_perk_cap_per_county >= 0),
  updated_at timestamptz not null default now()
);
alter table public.sponsorship_inventory_settings enable row level security;
drop policy if exists "admins manage sponsorship_inventory_settings" on public.sponsorship_inventory_settings;
create policy "admins manage sponsorship_inventory_settings"
  on public.sponsorship_inventory_settings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

insert into public.sponsorship_inventory_settings (state, featured_perk_cap_per_county)
values ('IA', 3)
on conflict (state) do nothing;

create or replace function public.normalize_sponsorship_bucket(p_placement text, p_period_kind text)
returns text
language sql immutable as $$
  select case
    when p_placement in (
      'statewide_presenting_annual',
      'monthly_championship',
      'weekly_community',
      'county_presenting',
      'featured_neighbor_perk',
      'standard_neighbor_perk',
      'fuel_stop',
      'supporting'
    ) then p_placement
    when p_placement = 'prize_presenter' then
      case
        when p_period_kind = 'year' then 'statewide_presenting_annual'
        when p_period_kind = 'month' then 'monthly_championship'
        else 'weekly_community'
      end
    when p_placement = 'sponsored_puzzle' then 'weekly_community'
    when p_placement = 'county_postage' then 'county_presenting'
    when p_placement = 'offer' then 'standard_neighbor_perk'
    else p_placement
  end;
$$;

create or replace function public.normalize_sponsorship_county_keys(p_counties text[], p_county text)
returns text[]
language sql immutable as $$
  with raw_vals as (
    select unnest(
      case
        when p_counties is not null and coalesce(array_length(p_counties, 1), 0) > 0 then p_counties
        when p_county is not null and btrim(p_county) <> '' then array[p_county]
        else '{}'::text[]
      end
    ) as val
  ),
  norm as (
    select distinct regexp_replace(lower(btrim(val)), '\s+county$', '') as key
    from raw_vals
    where nullif(btrim(val), '') is not null
  )
  select case
    when exists (select 1 from norm where key <> '')
      then array(select key from norm where key <> '' order by key)
    else array['__ALL__']
  end;
$$;

create or replace function public.sponsorship_consumes_inventory(p_status text, p_pause_releases boolean)
returns boolean
language sql immutable as $$
  select p_status in ('reserved', 'active', 'approved', 'live')
      or (p_status = 'paused' and not coalesce(p_pause_releases, false));
$$;

create or replace function public.check_sponsorship_exclusivity() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_self_id uuid := coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid);
  v_bucket text;
  v_counties text[];
  v_industry text;
  v_scope text;
  v_cap int := 3;
  v_conflict record;
  v_county_key text;
  v_peak int;
begin
  new.state := upper(coalesce(nullif(btrim(new.state), ''), 'IA'));
  new.exclusivity_scope := coalesce(nullif(btrim(new.exclusivity_scope), ''), 'placement_default');
  new.pause_releases_inventory := coalesce(new.pause_releases_inventory, false);

  if (new.counties is null or coalesce(array_length(new.counties, 1), 0) = 0)
     and new.county is not null and btrim(new.county) <> '' then
    new.counties := array[btrim(new.county)];
  elsif new.counties is not null and array_length(new.counties, 1) = 1
        and (new.county is null or btrim(new.county) = '') then
    new.county := btrim(new.counties[1]);
  elsif new.counties is null then
    new.counties := '{}'::text[];
  end if;

  if new.starts_at is null and new.starts_on is not null then
    new.starts_at := (new.starts_on::timestamp at time zone 'America/Chicago');
  end if;
  if new.ends_at is null and new.ends_on is not null then
    new.ends_at := ((new.ends_on + 1)::timestamp at time zone 'America/Chicago');
  end if;
  if new.starts_on is null and new.starts_at is not null then
    new.starts_on := (new.starts_at at time zone 'America/Chicago')::date;
  end if;
  if new.ends_on is null and new.ends_at is not null then
    new.ends_on := ((new.ends_at - interval '1 microsecond') at time zone 'America/Chicago')::date;
  end if;

  if new.starts_at is null or new.ends_at is null or new.ends_at <= new.starts_at then
    raise exception 'Invalid sponsorship interval: end time (%) must be strictly after start time (%).', new.ends_at, new.starts_at;
  end if;

  if new.status in ('approved', 'live', 'active') then
    if not public.sponsor_is_cleared(new.sponsor_id) then
      raise exception 'Sponsor must have a signed agreement date and brand-use permission in sponsor_private before going active/live.';
    end if;
  end if;

  if not public.sponsorship_consumes_inventory(new.status, new.pause_releases_inventory) then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtext('sponsorship_inventory:' || new.state));

  v_bucket := public.normalize_sponsorship_bucket(new.placement, new.period_kind);
  v_counties := public.normalize_sponsorship_county_keys(new.counties, new.county);
  v_scope := new.exclusivity_scope;

  select lower(coalesce(nullif(btrim(new.industry_category), ''), sp.category, ''))
  into v_industry
  from public.sponsors sp
  where sp.id = new.sponsor_id;

  if v_bucket in ('statewide_presenting_annual', 'monthly_championship', 'weekly_community', 'fuel_stop') then
    select s.id, sp.name as sponsor_name, s.placement, s.starts_on, s.ends_on
    into v_conflict
    from public.sponsorships s
    join public.sponsors sp on sp.id = s.sponsor_id
    where s.id <> v_self_id
      and s.state = new.state
      and public.sponsorship_consumes_inventory(s.status, s.pause_releases_inventory)
      and public.normalize_sponsorship_bucket(s.placement, s.period_kind) = v_bucket
      and (
        tstzrange(s.starts_at, s.ends_at, '[)') && tstzrange(new.starts_at, new.ends_at, '[)')
        or (
          new.placement = 'prize_presenter'
          and s.placement = 'prize_presenter'
          and new.period_kind is not null
          and new.period_key is not null
          and s.period_kind = new.period_kind
          and s.period_key = new.period_key
        )
      )
    limit 1;

    if v_conflict.id is not null then
      raise exception 'Inventory conflict (% in %): % already booked % to %.',
        replace(v_bucket, '_', ' '), new.state, v_conflict.sponsor_name, v_conflict.starts_on, v_conflict.ends_on;
    end if;
  end if;

  if v_bucket = 'county_presenting' then
    select s.id, sp.name as sponsor_name, s.starts_on, s.ends_on,
           coalesce(s.county, array_to_string(s.counties, ', '), 'Statewide') as geo_label
    into v_conflict
    from public.sponsorships s
    join public.sponsors sp on sp.id = s.sponsor_id
    where s.id <> v_self_id
      and s.state = new.state
      and public.sponsorship_consumes_inventory(s.status, s.pause_releases_inventory)
      and public.normalize_sponsorship_bucket(s.placement, s.period_kind) = 'county_presenting'
      and tstzrange(s.starts_at, s.ends_at, '[)') && tstzrange(new.starts_at, new.ends_at, '[)')
      and public.normalize_sponsorship_county_keys(s.counties, s.county) && v_counties
    limit 1;

    if v_conflict.id is not null then
      raise exception 'County conflict (% in %): % already holds County Presenting during % to %.',
        v_conflict.geo_label, new.state, v_conflict.sponsor_name, v_conflict.starts_on, v_conflict.ends_on;
    end if;
  end if;

  if v_bucket = 'featured_neighbor_perk' then
    select coalesce(featured_perk_cap_per_county, 3) into v_cap
    from public.sponsorship_inventory_settings
    where state = new.state;
    v_cap := coalesce(v_cap, 3);

    foreach v_county_key in array v_counties loop
      if v_cap = 0 then
        raise exception 'Featured Neighbor Perk capacity in % (%) is set to 0.', v_county_key, new.state;
      end if;

      with peers as (
        select s.id, s.starts_at, s.ends_at
        from public.sponsorships s
        where s.id <> v_self_id
          and s.state = new.state
          and public.sponsorship_consumes_inventory(s.status, s.pause_releases_inventory)
          and public.normalize_sponsorship_bucket(s.placement, s.period_kind) = 'featured_neighbor_perk'
          and tstzrange(s.starts_at, s.ends_at, '[)') && tstzrange(new.starts_at, new.ends_at, '[)')
          and v_county_key = any(public.normalize_sponsorship_county_keys(s.counties, s.county))
      ),
      check_points as (
        select new.starts_at as ts
        union
        select greatest(new.starts_at, p.starts_at) as ts
        from peers p
        where greatest(new.starts_at, p.starts_at) < new.ends_at
      )
      select coalesce(max((
        select count(*)::int from peers p where p.starts_at <= cp.ts and cp.ts < p.ends_at
      )), 0)
      into v_peak
      from check_points cp;

      if v_peak >= v_cap then
        raise exception 'Featured Neighbor Perk cap reached in % (%): %/% slots already booked during % to %.',
          case when v_county_key = '__ALL__' then 'Statewide' else initcap(v_county_key) || ' County' end,
          new.state, v_peak, v_cap, new.starts_on, new.ends_on;
      end if;
    end loop;
  end if;

  if coalesce(v_industry, '') <> '' then
    select s.id, sp.name as sponsor_name, s.exclusivity_scope, s.starts_on, s.ends_on
    into v_conflict
    from public.sponsorships s
    join public.sponsors sp on sp.id = s.sponsor_id
    where s.id <> v_self_id
      and s.state = new.state
      and public.sponsorship_consumes_inventory(s.status, s.pause_releases_inventory)
      and tstzrange(s.starts_at, s.ends_at, '[)') && tstzrange(new.starts_at, new.ends_at, '[)')
      and lower(coalesce(nullif(btrim(s.industry_category), ''), sp.category, '')) = v_industry
      and (v_scope <> 'placement_default' or coalesce(s.exclusivity_scope, 'placement_default') <> 'placement_default')
      and (
        v_scope = 'statewide_industry'
        or coalesce(s.exclusivity_scope, 'placement_default') = 'statewide_industry'
        or '__ALL__' = any(v_counties)
        or '__ALL__' = any(public.normalize_sponsorship_county_keys(s.counties, s.county))
        or public.normalize_sponsorship_county_keys(s.counties, s.county) && v_counties
      )
    limit 1;

    if v_conflict.id is not null then
      raise exception 'Industry exclusivity conflict (% in %): % holds explicit industry exclusivity during % to %.',
        v_industry, new.state, v_conflict.sponsor_name, v_conflict.starts_on, v_conflict.ends_on;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_check_sponsorship_exclusivity on public.sponsorships;
create trigger trg_check_sponsorship_exclusivity
  before insert or update on public.sponsorships
  for each row execute function public.check_sponsorship_exclusivity();

create or replace function public.check_sponsorship_inventory_readiness()
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_issues jsonb := '[]'::jsonb;
begin
  if not public.is_admin() then
    raise exception 'Admin MFA (aal2) required.';
  end if;

  with slot_overlaps as (
    select
      a.id as sponsorship_id,
      b.id as conflicting_id,
      a.state,
      public.normalize_sponsorship_bucket(a.placement, a.period_kind) as bucket,
      'slot_overlap'::text as kind,
      format('Overlapping %s bookings in %s (%s..%s vs %s..%s)',
        public.normalize_sponsorship_bucket(a.placement, a.period_kind),
        a.state, a.starts_on, a.ends_on, b.starts_on, b.ends_on) as message
    from public.sponsorships a
    join public.sponsorships b
      on a.id < b.id
     and a.state = b.state
     and public.sponsorship_consumes_inventory(a.status, a.pause_releases_inventory)
     and public.sponsorship_consumes_inventory(b.status, b.pause_releases_inventory)
     and public.normalize_sponsorship_bucket(a.placement, a.period_kind)
         = public.normalize_sponsorship_bucket(b.placement, b.period_kind)
     and tstzrange(a.starts_at, a.ends_at, '[)') && tstzrange(b.starts_at, b.ends_at, '[)')
    where public.normalize_sponsorship_bucket(a.placement, a.period_kind) in (
            'statewide_presenting_annual', 'monthly_championship', 'weekly_community', 'fuel_stop'
          )
       or (
         public.normalize_sponsorship_bucket(a.placement, a.period_kind) = 'county_presenting'
         and public.normalize_sponsorship_county_keys(a.counties, a.county)
             && public.normalize_sponsorship_county_keys(b.counties, b.county)
       )
  ),
  invalid_intervals as (
    select
      s.id as sponsorship_id,
      null::uuid as conflicting_id,
      s.state,
      public.normalize_sponsorship_bucket(s.placement, s.period_kind) as bucket,
      'invalid_interval'::text as kind,
      format('Invalid half-open interval on sponsorship %s (%s -> %s)', s.id, s.starts_at, s.ends_at) as message
    from public.sponsorships s
    where s.starts_at is null or s.ends_at is null or s.ends_at <= s.starts_at
  ),
  all_issues as (
    select * from slot_overlaps
    union all
    select * from invalid_intervals
  )
  select coalesce(jsonb_agg(to_jsonb(all_issues.*)), '[]'::jsonb)
  into v_issues
  from all_issues;

  return jsonb_build_object(
    'ok', jsonb_array_length(v_issues) = 0,
    'issueCount', jsonb_array_length(v_issues),
    'issues', v_issues
  );
end;
$$;
revoke all on function public.check_sponsorship_inventory_readiness() from public, anon;
grant execute on function public.check_sponsorship_inventory_readiness() to authenticated;

create or replace function public.get_live_sponsorships() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := public.chicago_today();
  v_now timestamptz := now();
  v_uid uuid := auth.uid();
  v_flights jsonb;
  v_roster jsonb;
  v_offers jsonb;
begin
  select coalesce(jsonb_agg(to_jsonb(t.*)), '[]'::jsonb) into v_flights
  from (
    select
      sp.id,
      sp.sponsor_id as "sponsorId",
      s.name as "sponsorName",
      s.tagline as "sponsorTagline",
      s.logo_url as "sponsorLogoUrl",
      s.website_url as "sponsorUrl",
      s.category,
      coalesce(nullif(btrim(sp.industry_category), ''), s.category) as "industryCategory",
      s.brand_color as "brandColor",
      s.home_town as "homeTown",
      s.home_county as "homeCounty",
      sp.placement,
      sp.state,
      sp.period_kind as "periodKind",
      sp.period_key as "periodKey",
      sp.county,
      sp.counties,
      sp.starts_on as "startsOn",
      sp.ends_on as "endsOn",
      sp.starts_at as "startsAt",
      sp.ends_at as "endsAt",
      sp.exclusivity_scope as "exclusivityScope",
      sp.status,
      sp.creative
    from public.sponsorships sp
    join public.sponsors s on s.id = sp.sponsor_id
    where sp.status in ('approved', 'live', 'active')
      and (
        (sp.starts_at is not null and sp.ends_at is not null and v_now >= sp.starts_at and v_now < sp.ends_at)
        or (sp.starts_at is null and v_today between sp.starts_on and sp.ends_on)
      )
      and public.sponsor_is_cleared(s.id)
    order by sp.county nulls last, sp.starts_at desc nulls last, sp.starts_on desc
  ) t;

  select coalesce(jsonb_agg(to_jsonb(r.*)), '[]'::jsonb) into v_roster
  from (
    select distinct
      s.id,
      s.name,
      s.tagline,
      s.logo_url as "logoUrl",
      s.website_url as "websiteUrl",
      s.category,
      s.brand_color as "brandColor",
      s.home_town as "homeTown",
      s.home_county as "homeCounty"
    from public.sponsors s
    where public.sponsor_is_cleared(s.id)
      and exists (
        select 1 from public.sponsorships sp
        where sp.sponsor_id = s.id
          and sp.status in ('approved', 'live', 'active')
          and (
            (sp.starts_at is not null and sp.ends_at is not null and v_now >= sp.starts_at and v_now < sp.ends_at)
            or (sp.starts_at is null and v_today between sp.starts_on and sp.ends_on)
          )
      )
    order by s.name asc
  ) r;

  select coalesce(jsonb_agg(to_jsonb(o.*)), '[]'::jsonb) into v_offers
  from (
    select
      so.id,
      so.sponsor_id as "sponsorId",
      so.sponsorship_id as "sponsorshipId",
      s.name as "sponsorName",
      s.tagline as "sponsorTagline",
      s.logo_url as "sponsorLogoUrl",
      s.website_url as "sponsorUrl",
      s.brand_color as "brandColor",
      so.title,
      so.summary,
      so.terms,
      so.unlock_rule as "unlockRule",
      so.unlock_county as "unlockCounty",
      so.starts_on as "startsOn",
      so.ends_on as "endsOn",
      (select count(*)::int from public.offer_codes c where c.offer_id = so.id and c.claimed_by is null) as "remainingCodes",
      case when v_uid is null then null else (
        select oc.code from public.offer_claims oc where oc.offer_id = so.id and oc.player_id = v_uid limit 1
      ) end as "claimedCode"
    from public.sponsor_offers so
    join public.sponsors s on s.id = so.sponsor_id
    where so.active = true
      and v_today between so.starts_on and so.ends_on
      and public.sponsor_is_cleared(s.id)
    order by so.ends_on asc, so.title asc
  ) o;

  return jsonb_build_object(
    'day', v_today,
    'sponsorships', v_flights,
    'roster', v_roster,
    'offers', v_offers
  );
end;
$$;
grant execute on function public.get_live_sponsorships() to anon, authenticated;

create or replace function public.record_sponsor_events(p_events jsonb, p_reach_token text default null)
returns int
language plpgsql security definer set search_path = public as $$
declare
  v_today date := public.chicago_today();
  v_now timestamptz := now();
  v_minute timestamptz := date_trunc('minute', v_now);
  v_actor text := coalesce(auth.uid()::text, 'tok:' || left(coalesce(nullif(btrim(p_reach_token), ''), 'anon'), 64));
  v_reach_hash text := md5('pfi-reach:' || v_today::text || ':' || v_actor);
  v_used int := 0;
  v_accepted int := 0;
  v_item jsonb;
  v_sponsorship_id uuid;
  v_sponsor_id uuid;
  v_placement text;
  v_surface text;
  v_kind text;
begin
  if jsonb_typeof(p_events) <> 'array' then
    return 0;
  end if;

  insert into public.sponsor_event_rate (actor_key, window_minute, event_count)
  values (v_actor, v_minute, 0)
  on conflict (actor_key, window_minute) do nothing;

  select event_count into v_used
  from public.sponsor_event_rate
  where actor_key = v_actor and window_minute = v_minute;

  for v_item in select value from jsonb_array_elements(p_events) limit 25 loop
    exit when v_used + v_accepted >= 120;
    begin
      v_sponsorship_id := (v_item ->> 'sponsorshipId')::uuid;
    exception when others then
      continue;
    end;
    v_surface := left(regexp_replace(coalesce(v_item ->> 'surface', ''), '[^a-z0-9_-]', '', 'g'), 40);
    v_kind := coalesce(v_item ->> 'kind', '');
    if v_surface = ''
       or v_surface in ('active_gameplay', 'puzzle_tile', 'neighbor_photo_overlay', 'exported_postcard')
       or v_kind not in ('impression', 'tap') then
      continue;
    end if;

    select sp.sponsor_id, sp.placement
    into v_sponsor_id, v_placement
    from public.sponsorships sp
    where sp.id = v_sponsorship_id
      and sp.status in ('approved', 'live', 'active')
      and (
        (sp.starts_at is not null and sp.ends_at is not null and v_now >= sp.starts_at and v_now < sp.ends_at)
        or (sp.starts_at is null and v_today between sp.starts_on and sp.ends_on)
      )
      and public.sponsor_is_cleared(sp.sponsor_id);

    if v_sponsor_id is null then
      continue;
    end if;

    insert into public.sponsor_daily_stats (
      sponsor_id, sponsorship_id, placement, surface, chicago_day, impressions, taps
    ) values (
      v_sponsor_id,
      v_sponsorship_id,
      v_placement,
      v_surface,
      v_today,
      case when v_kind = 'impression' then 1 else 0 end,
      case when v_kind = 'tap' then 1 else 0 end
    )
    on conflict (sponsorship_id, surface, chicago_day) do update set
      impressions = public.sponsor_daily_stats.impressions + excluded.impressions,
      taps = public.sponsor_daily_stats.taps + excluded.taps;

    insert into public.sponsor_daily_reach (sponsor_id, surface, chicago_day, anon_reach_hash)
    values (v_sponsor_id, v_surface, v_today, v_reach_hash)
    on conflict do nothing;

    if v_placement in ('prize_presenter', 'weekly_community', 'monthly_championship', 'statewide_presenting_annual') then
      update public.prizes
      set banner_impressions = banner_impressions + case when v_kind = 'impression' then 1 else 0 end,
          banner_taps = banner_taps + case when v_kind = 'tap' then 1 else 0 end
      where sponsorship_id = v_sponsorship_id;
    end if;

    v_accepted := v_accepted + 1;
  end loop;

  if v_accepted > 0 then
    update public.sponsor_event_rate
    set event_count = event_count + v_accepted
    where actor_key = v_actor and window_minute = v_minute;
  end if;

  delete from public.sponsor_event_rate where window_minute < now() - interval '1 hour';

  return v_accepted;
end;
$$;
grant execute on function public.record_sponsor_events(jsonb, text) to anon, authenticated;

create or replace function public.sync_prize_from_flight() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_sponsor public.sponsors;
  v_title text := btrim(coalesce(new.creative ->> 'prizeTitle', new.creative ->> 'headline', ''));
  v_desc text := left(btrim(coalesce(new.creative ->> 'prizeDescription', '')), 280);
  v_arv numeric := 0;
  v_period_kind text := coalesce(
    new.period_kind,
    case new.placement
      when 'weekly_community' then 'week'
      when 'monthly_championship' then 'month'
      when 'statewide_presenting_annual' then 'year'
      else null
    end
  );
begin
  if new.placement not in ('prize_presenter', 'weekly_community', 'monthly_championship', 'statewide_presenting_annual')
     or v_period_kind is null
     or new.period_key is null then
    return new;
  end if;
  if new.status not in ('approved', 'live', 'active') or char_length(v_title) < 3 then
    return new;
  end if;

  begin
    v_arv := greatest(0, coalesce((new.creative ->> 'arvUsd')::numeric, 0));
  exception when others then
    v_arv := 0;
  end;

  select * into v_sponsor from public.sponsors where id = new.sponsor_id;
  if v_sponsor.id is null then
    return new;
  end if;

  insert into public.prizes (
    period_kind, period_key, sponsor_id, sponsorship_id,
    sponsor_name, sponsor_tagline, sponsor_url, sponsor_logo_url,
    title, description, arv_usd
  ) values (
    v_period_kind,
    new.period_key,
    v_sponsor.id,
    new.id,
    v_sponsor.name,
    v_sponsor.tagline,
    v_sponsor.website_url,
    case when v_sponsor.logo_approved_at is not null then v_sponsor.logo_url else null end,
    left(v_title, 100),
    v_desc,
    v_arv
  )
  on conflict (period_kind, period_key) do update set
    sponsor_id = excluded.sponsor_id,
    sponsorship_id = excluded.sponsorship_id,
    sponsor_name = excluded.sponsor_name,
    sponsor_tagline = excluded.sponsor_tagline,
    sponsor_url = excluded.sponsor_url,
    sponsor_logo_url = excluded.sponsor_logo_url,
    title = excluded.title,
    description = excluded.description,
    arv_usd = excluded.arv_usd;

  return new;
end;
$$;
drop trigger if exists trg_sync_prize_from_flight on public.sponsorships;
create trigger trg_sync_prize_from_flight
  after insert or update on public.sponsorships
  for each row execute function public.sync_prize_from_flight();

-- ============================================================================
-- PR 3: Regional Neighbor Perks Service Areas & Preserved Historical Claims
-- ============================================================================
alter table public.sponsor_offers
  add column if not exists state text not null default 'IA',
  add column if not exists primary_county text,
  add column if not exists primary_town text,
  add column if not exists service_area_mode text not null default 'single_county',
  add column if not exists service_counties text[] not null default '{}'::text[],
  add column if not exists redemption_locations text not null default '',
  add column if not exists featured_counties text[] not null default '{}'::text[],
  add column if not exists status text not null default 'active';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'sponsor_offers_service_area_mode_check'
      and conrelid = 'public.sponsor_offers'::regclass
  ) then
    alter table public.sponsor_offers
      add constraint sponsor_offers_service_area_mode_check
      check (service_area_mode in ('single_county', 'multi_county', 'statewide'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'sponsor_offers_status_check'
      and conrelid = 'public.sponsor_offers'::regclass
  ) then
    alter table public.sponsor_offers
      add constraint sponsor_offers_status_check
      check (status in ('draft', 'active', 'paused', 'expired', 'archived'));
  end if;
end $$;

create index if not exists idx_sponsor_offers_state_status
  on public.sponsor_offers (state, status, starts_on, ends_on);

create or replace function public.get_live_sponsorships()
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_today date := public.chicago_today();
  v_now timestamptz := now();
  v_uid uuid := auth.uid();
  v_flights jsonb;
  v_roster jsonb;
  v_offers jsonb;
  v_claimed_offers jsonb;
begin
  select coalesce(jsonb_agg(to_jsonb(t.*)), '[]'::jsonb) into v_flights
  from (
    select
      sp.id,
      sp.sponsor_id as "sponsorId",
      s.name as "sponsorName",
      s.tagline as "sponsorTagline",
      s.logo_url as "sponsorLogoUrl",
      s.website_url as "sponsorUrl",
      s.category,
      coalesce(nullif(btrim(sp.industry_category), ''), s.category) as "industryCategory",
      s.brand_color as "brandColor",
      s.home_town as "homeTown",
      s.home_county as "homeCounty",
      sp.placement,
      sp.state,
      sp.period_kind as "periodKind",
      sp.period_key as "periodKey",
      sp.county,
      sp.counties,
      sp.starts_on as "startsOn",
      sp.ends_on as "endsOn",
      sp.starts_at as "startsAt",
      sp.ends_at as "endsAt",
      sp.exclusivity_scope as "exclusivityScope",
      sp.status,
      sp.creative
    from public.sponsorships sp
    join public.sponsors s on s.id = sp.sponsor_id
    where sp.status in ('approved', 'live', 'active')
      and (
        (sp.starts_at is not null and sp.ends_at is not null and v_now >= sp.starts_at and v_now < sp.ends_at)
        or (sp.starts_at is null and v_today between sp.starts_on and sp.ends_on)
      )
      and public.sponsor_is_cleared(s.id)
    order by sp.county nulls last, sp.starts_at desc nulls last, sp.starts_on desc
  ) t;

  select coalesce(jsonb_agg(to_jsonb(r.*)), '[]'::jsonb) into v_roster
  from (
    select distinct
      s.id,
      s.name,
      s.tagline,
      s.logo_url as "logoUrl",
      s.website_url as "websiteUrl",
      s.category,
      s.brand_color as "brandColor",
      s.home_town as "homeTown",
      s.home_county as "homeCounty"
    from public.sponsors s
    where public.sponsor_is_cleared(s.id)
      and exists (
        select 1 from public.sponsorships sp
        where sp.sponsor_id = s.id
          and sp.status in ('approved', 'live', 'active')
          and (
            (sp.starts_at is not null and sp.ends_at is not null and v_now >= sp.starts_at and v_now < sp.ends_at)
            or (sp.starts_at is null and v_today between sp.starts_on and sp.ends_on)
          )
      )
    order by s.name asc
  ) r;

  select coalesce(jsonb_agg(to_jsonb(o.*)), '[]'::jsonb) into v_offers
  from (
    select
      so.id,
      so.sponsor_id as "sponsorId",
      so.sponsorship_id as "sponsorshipId",
      s.name as "sponsorName",
      s.tagline as "sponsorTagline",
      s.logo_url as "sponsorLogoUrl",
      s.website_url as "sponsorUrl",
      s.brand_color as "brandColor",
      s.category,
      coalesce(nullif(btrim(so.primary_county), ''), s.home_county) as "primaryCounty",
      coalesce(nullif(btrim(so.primary_town), ''), s.home_town) as "primaryTown",
      so.state,
      so.service_area_mode as "serviceAreaMode",
      so.service_counties as "serviceCounties",
      so.redemption_locations as "redemptionLocations",
      so.featured_counties as "featuredCounties",
      so.title,
      so.summary,
      so.terms,
      so.unlock_rule as "unlockRule",
      so.unlock_county as "unlockCounty",
      so.starts_on as "startsOn",
      so.ends_on as "endsOn",
      so.created_at as "publishedAt",
      so.status,
      so.active,
      (select count(*)::int from public.offer_codes c where c.offer_id = so.id and c.claimed_by is null) as "remainingCodes",
      case when v_uid is null then null else (
        select oc.code from public.offer_claims oc where oc.offer_id = so.id and oc.player_id = v_uid limit 1
      ) end as "claimedCode",
      case when v_uid is null then null else (
        select oc.claimed_at from public.offer_claims oc where oc.offer_id = so.id and oc.player_id = v_uid limit 1
      ) end as "claimedAt",
      case when v_uid is null then null else (
        select oc.redeemed_at from public.offer_claims oc where oc.offer_id = so.id and oc.player_id = v_uid limit 1
      ) end as "redeemedAt"
    from public.sponsor_offers so
    join public.sponsors s on s.id = so.sponsor_id
    where so.active = true
      and so.status = 'active'
      and v_today between so.starts_on and so.ends_on
      and public.sponsor_is_cleared(s.id)
      and exists (
        select 1 from public.offer_codes c
        where c.offer_id = so.id and c.claimed_by is null
      )
    order by so.ends_on asc, so.title asc
  ) o;

  if v_uid is null then
    v_claimed_offers := '[]'::jsonb;
  else
    select coalesce(jsonb_agg(to_jsonb(co.*)), '[]'::jsonb) into v_claimed_offers
    from (
      select
        oc.offer_id as "offerId",
        oc.code,
        oc.claimed_at as "claimedAt",
        oc.redeemed_at as "redeemedAt",
        so.sponsor_id as "sponsorId",
        s.name as "sponsorName",
        s.website_url as "sponsorUrl",
        s.brand_color as "brandColor",
        so.title,
        so.summary,
        so.terms,
        so.redemption_locations as "redemptionLocations",
        coalesce(nullif(btrim(so.primary_county), ''), s.home_county) as "primaryCounty",
        coalesce(nullif(btrim(so.primary_town), ''), s.home_town) as "primaryTown",
        so.ends_on as "endsOn"
      from public.offer_claims oc
      join public.sponsor_offers so on so.id = oc.offer_id
      join public.sponsors s on s.id = so.sponsor_id
      where oc.player_id = v_uid
      order by oc.claimed_at desc
    ) co;
  end if;

  return jsonb_build_object(
    'day', v_today,
    'sponsorships', v_flights,
    'roster', v_roster,
    'offers', v_offers,
    'claimedOffers', v_claimed_offers
  );
end;
$$;
grant execute on function public.get_live_sponsorships() to anon, authenticated;


-- ---------- Gameplay Project 9: Server-Authoritative Meta Reward Claims ----------
-- Mirrors supabase/migrations/20261226000000_meta_reward_claims.sql.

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
  else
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

-- ---------- Project 11: Seasonal Postcard Collections, Archive & Participation Analytics ----------
create table if not exists public.seasonal_collections (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9-]{2,79}$'),
  template_slug text not null check (char_length(template_slug) between 2 and 64),
  year int not null check (year between 2025 and 2100),
  title text not null check (char_length(title) between 2 and 120),
  subtitle text not null default '' check (char_length(subtitle) <= 180),
  description text not null default '' check (char_length(description) <= 500),
  theme_id text not null default 'winter_frost' check (char_length(theme_id) between 2 and 40),
  starts_on date not null,
  ends_on date not null,
  status text not null default 'draft' check (status in ('draft', 'scheduled', 'active', 'archived')),
  stamp_id text not null check (char_length(stamp_id) between 2 and 80),
  stamp_title text not null check (char_length(stamp_title) between 2 and 100),
  stamp_subtitle text not null default '' check (char_length(stamp_subtitle) <= 120),
  reward_cosmetic_id text,
  sponsor_id uuid references public.sponsors (id) on delete set null,
  sponsorship_id uuid references public.sponsorships (id) on delete set null,
  postcards jsonb not null default '[]'::jsonb check (jsonb_typeof(postcards) = 'array'),
  starts_count int not null default 0 check (starts_count >= 0),
  postcard_clears_count int not null default 0 check (postcard_clears_count >= 0),
  live_completions_count int not null default 0 check (live_completions_count >= 0),
  archive_completions_count int not null default 0 check (archive_completions_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint seasonal_collections_date_order check (ends_on >= starts_on)
);

create index if not exists seasonal_collections_status_dates_idx
  on public.seasonal_collections (status, starts_on desc, ends_on desc);

alter table public.seasonal_collections enable row level security;

drop policy if exists "public read published seasonal collections" on public.seasonal_collections;
create policy "public read published seasonal collections"
  on public.seasonal_collections
  for select
  to anon, authenticated
  using (
    status in ('active', 'archived')
    and starts_on <= (now() at time zone 'America/Chicago')::date
  );

drop policy if exists "admins manage seasonal collections" on public.seasonal_collections;
create policy "admins manage seasonal collections"
  on public.seasonal_collections
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create or replace function public.record_seasonal_collection_metric(
  p_collection_id text,
  p_event text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'America/Chicago')::date;
  v_updated int := 0;
begin
  if p_collection_id is null or char_length(trim(p_collection_id)) < 3 then
    return false;
  end if;

  if p_event = 'start' then
    update public.seasonal_collections
    set starts_count = starts_count + 1
    where id = p_collection_id
      and status in ('active', 'archived')
      and starts_on <= v_today;
  elsif p_event = 'postcard_clear' then
    update public.seasonal_collections
    set postcard_clears_count = postcard_clears_count + 1
    where id = p_collection_id
      and status in ('active', 'archived')
      and starts_on <= v_today;
  elsif p_event = 'live_complete' then
    update public.seasonal_collections
    set live_completions_count = live_completions_count + 1
    where id = p_collection_id
      and status = 'active'
      and starts_on <= v_today
      and ends_on >= v_today;
  elsif p_event = 'archive_complete' then
    update public.seasonal_collections
    set archive_completions_count = archive_completions_count + 1
    where id = p_collection_id
      and status in ('active', 'archived')
      and starts_on <= v_today;
  else
    return false;
  end if;

  get diagnostics v_updated = row_count;
  return v_updated > 0;
end;
$$;

revoke all on function public.record_seasonal_collection_metric(text, text) from public;
grant execute on function public.record_seasonal_collection_metric(text, text) to anon, authenticated;

create or replace function public.audit_seasonal_collection_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text := coalesce(new.id, old.id);
  v_status text := coalesce(new.status, old.status);
  v_year int := coalesce(new.year, old.year);
begin
  if auth.uid() is not null and public.is_admin() then
    insert into public.admin_audit_log (
      actor_id,
      actor_email,
      action,
      entity_type,
      entity_id,
      summary,
      meta
    ) values (
      auth.uid(),
      '',
      left(lower(tg_op) || '_seasonal_collection', 80),
      'seasonal_collections',
      left(coalesce(v_id, ''), 120),
      left(format('%s seasonal collection %s (%s)', initcap(lower(tg_op)), coalesce(v_id, ''), coalesce(v_status, '')), 300),
      jsonb_build_object(
        'status', v_status,
        'year', v_year,
        'starts_on', coalesce(new.starts_on, old.starts_on),
        'ends_on', coalesce(new.ends_on, old.ends_on),
        'postcard_count', case when new.postcards is not null then jsonb_array_length(new.postcards) else 0 end
      )
    );
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_audit_seasonal_collections on public.seasonal_collections;
create trigger trg_audit_seasonal_collections
  after insert or update or delete on public.seasonal_collections
  for each row execute function public.audit_seasonal_collection_change();
