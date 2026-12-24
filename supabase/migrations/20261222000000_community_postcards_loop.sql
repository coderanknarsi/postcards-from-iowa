-- ============================================================================
-- Community Postcards & Neighbor Loop
-- ============================================================================
-- Additive, idempotent migration building on 20261208000000_neighbor_thanks.sql:
-- 1. Metadata columns: captured_season, rejection_reason, opaque author_key,
--    and nullable submitter_id on submissions/community_photos/featured_puzzles.
-- 2. Expanded submission_statuses RPC returning rejection_reason & thanks_count
--    (never exposing private emails or raw user_ids).
-- 3. Server-authoritative idempotent photo_reward_claims + claim_photo_submission_rewards RPC.
-- 4. Hardened increment_neighbor_thanks RPC backed by neighbor_thanks_events
--    with deduplication, 60s rolling rate limiting (>= 20/min rejected), and
--    revoked direct UPDATE on thanks_count.
-- 5. player_notification_prefs table + APNs/FCM webhook hook notes.

-- ---------- 1. Additive metadata columns ----------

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
  on public.community_photos (author_key)
  where author_key is not null;
create index if not exists community_photos_county_active_idx
  on public.community_photos (county, published_at desc)
  where active = true;
create index if not exists featured_puzzles_author_key_idx
  on public.featured_puzzles (author_key)
  where author_key is not null;
create index if not exists submissions_submitter_idx
  on public.submissions (submitter_id)
  where submitter_id is not null;

-- Backfill deterministic opaque author_key for any existing public rows that lack one.
update public.community_photos
set author_key = 'nbr_' || substr(md5('pfi-author:' || lower(btrim(credit))), 1, 14)
where author_key is null and btrim(coalesce(credit, '')) <> '';

update public.featured_puzzles
set author_key = 'nbr_' || substr(md5('pfi-author:' || lower(btrim(credit))), 1, 14)
where author_key is null and btrim(coalesce(credit, '')) <> '';

-- Ensure insert policy on submissions keeps reviewer-only rejection_reason null on player insert.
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

-- ---------- 2. Expanded submission_statuses RPC (safe public lookup by id) ----------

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

-- Propagate captured_season & opaque author_key inside admin publish/schedule RPCs without changing signatures.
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

-- Sync captured_season & author_key onto featured_puzzles whenever scheduled via submission_id.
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

-- ---------- 3. Server-authoritative idempotent photo reward claims ----------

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

create index if not exists photo_reward_claims_player_idx
  on public.photo_reward_claims (player_id, claimed_at desc);

alter table public.photo_reward_claims enable row level security;

-- Zero public direct writes; authenticated players may only read their own claim ledger.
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

  select * into v_sub
  from public.submissions
  where id = p_submission_id;

  if v_sub.id is null then
    return jsonb_build_object('claimed', false, 'alreadyClaimed', false, 'reason', 'not_found', 'coins', 0, 'diesel', 0);
  end if;

  -- Enforce owner match whenever submitter_id was recorded on submission.
  if v_sub.submitter_id is not null and v_sub.submitter_id <> v_uid then
    raise exception 'Only the original submitter may claim rewards for this postcard.';
  end if;

  select exists (
    select 1 from public.community_photos cp
    where cp.submission_id = v_sub.id and cp.active = true
  ) into v_gallery_live;

  select (
    v_sub.featured_on is not null
    or exists (select 1 from public.featured_puzzles fp where fp.submission_id = v_sub.id)
  ) into v_featured_live;

  if v_type = 'approved' then
    if not (v_sub.status = 'approved' or v_gallery_live or v_featured_live) then
      return jsonb_build_object('claimed', false, 'alreadyClaimed', false, 'reason', 'not_approved', 'coins', 0, 'diesel', 0);
    end if;
    -- Photo rewards grant Coins & Sweet Corn only — zero Pop Cans or leaderboard advantage.
    v_coins := 100;
    v_diesel := 1;
  else
    if not v_featured_live then
      return jsonb_build_object('claimed', false, 'alreadyClaimed', false, 'reason', 'not_featured', 'coins', 0, 'diesel', 0);
    end if;
    v_coins := 250;
    v_diesel := 0;
  end if;

  -- Idempotent atomic insert: guarantees at-most-once payout per (player_id, submission_id, reward_type).
  insert into public.photo_reward_claims (
    player_id, submission_id, reward_type, coins_awarded, diesel_awarded
  ) values (
    v_uid, p_submission_id, v_type, v_coins, v_diesel
  )
  on conflict (player_id, submission_id, reward_type) do nothing
  returning * into v_inserted;

  if v_inserted.id is null then
    return jsonb_build_object(
      'claimed', false,
      'alreadyClaimed', true,
      'rewardType', v_type,
      'coins', 0,
      'diesel', 0
    );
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

-- ---------- 4. Hardened increment_neighbor_thanks RPC ----------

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
-- Zero direct client policies on neighbor_thanks_events (RPC-only via SECURITY DEFINER).

-- Revoke direct UPDATE on thanks_count from anon & authenticated so counts only change through the RPC.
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

  -- Rolling 60-second rate limit: reject >= 20 thanks in 60s per actor.
  select count(*) into v_recent_count
  from public.neighbor_thanks_events
  where actor_key = v_actor
    and created_at >= now() - interval '60 seconds';

  if v_recent_count >= 20 then
    raise exception 'Rate limit exceeded: please pause a moment before sending more thanks.';
  end if;

  -- Atomic deduplication: at most one thank per (target_kind, target_key, actor_key).
  insert into public.neighbor_thanks_events (target_kind, target_key, actor_key)
  values (v_kind, v_key, v_actor)
  on conflict (target_kind, target_key, actor_key) do nothing
  returning id into v_inserted_id;

  if v_kind = 'community_photo' then
    begin
      v_uuid := v_key::uuid;
    exception when others then
      v_uuid := null;
    end;

    if v_uuid is null then
      return 0;
    end if;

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
      from public.community_photos
      where id = v_uuid or submission_id = v_uuid
      limit 1;
    end if;
  elsif v_kind = 'featured_puzzle' then
    begin
      v_day := v_key::date;
    exception when others then
      v_day := null;
    end;

    if v_day is not null then
      if v_inserted_id is not null then
        update public.featured_puzzles
        set thanks_count = thanks_count + 1
        where day = v_day
        returning thanks_count, submission_id into v_new_count, v_sub_id;
      else
        select thanks_count into v_new_count
        from public.featured_puzzles
        where day = v_day
        limit 1;
      end if;
    else
      begin
        v_uuid := v_key::uuid;
      exception when others then
        v_uuid := null;
      end;

      if v_uuid is not null then
        if v_inserted_id is not null then
          update public.featured_puzzles
          set thanks_count = thanks_count + 1
          where submission_id = v_uuid
          returning thanks_count, submission_id into v_new_count, v_sub_id;
        else
          select thanks_count into v_new_count
          from public.featured_puzzles
          where submission_id = v_uuid
          limit 1;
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

-- ---------- 5. Push notification preferences & APNs/FCM hook points ----------
-- Future APNs/FCM webhook / Edge Function trigger points:
--   1. Postcard approved/featured: Database webhook on public.submissions AFTER UPDATE
--      when status transitions to 'approved' or featured_on transitions from NULL -> date,
--      joining public.player_notification_prefs on user_id = submissions.submitter_id
--      where postcard_status_alerts = true and push_token is not null.
--   2. Thanks milestone digests (5 / 10 / 25 / 50 hearts — never per individual tap):
--      Database webhook on public.community_photos / public.featured_puzzles AFTER UPDATE
--      when thanks_count crosses 5, 10, 25, or 50, checking thanks_milestone_digests = true.
--   3. Monday Weekly Neighbor drop: Scheduled pg_cron / Edge Function every Monday at 08:00 CT
--      targeting rows with weekly_neighbor_drop = true and push_token is not null.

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
