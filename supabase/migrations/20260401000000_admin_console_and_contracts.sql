-- Incremental migration: Private Vercel Operations Console, MFA (aal2) enforcement,
-- append-only non-PII admin audit log, and sponsor/prize/featured-puzzle contract fixes.
-- Safe to run on an existing project initialized with earlier supabase/schema.sql.

alter table public.admins add column if not exists created_at timestamptz not null default now();
alter table public.admins add column if not exists label text not null default 'Owner';

create or replace function public.is_admin_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;
revoke all on function public.is_admin_member() from public, anon;
grant execute on function public.is_admin_member() to authenticated;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
    and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2';
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated, service_role;

create or replace function public.is_trusted_operator() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin()
    or coalesce(auth.role(), '') = 'service_role'
    or current_user in ('postgres', 'supabase_admin');
$$;
revoke all on function public.is_trusted_operator() from public, anon;
grant execute on function public.is_trusted_operator() to authenticated, service_role;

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

-- Featured puzzle & prize sponsor linkage columns.
alter table public.featured_puzzles add column if not exists sponsor_id uuid references public.sponsors (id) on delete set null;
alter table public.featured_puzzles add column if not exists sponsorship_id uuid references public.sponsorships (id) on delete set null;
alter table public.featured_puzzles add column if not exists sponsor_name text;
alter table public.featured_puzzles add column if not exists sponsor_tagline text;
alter table public.featured_puzzles add column if not exists sponsor_url text;
alter table public.featured_puzzles add column if not exists sponsor_logo_url text;

alter table public.prizes add column if not exists sponsorship_id uuid references public.sponsorships (id) on delete set null;
alter table public.prizes add column if not exists sponsor_logo_url text;

-- Enforce PNG/WebP-only sponsor logo uploads (never SVG).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('sponsors', 'sponsors', true, 131072, array['image/png', 'image/webp'])
on conflict (id) do update
  set file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Harden cron/operator RPC execution permissions.
revoke all on function public.close_leaderboard_period(text, text) from public, anon;
grant execute on function public.close_leaderboard_period(text, text) to authenticated, service_role;
revoke all on function public.approve_prize_award(uuid) from public, anon;
grant execute on function public.approve_prize_award(uuid) to authenticated;
revoke all on function public.forfeit_or_dq_award(uuid, text, text) from public, anon;
grant execute on function public.forfeit_or_dq_award(uuid, text, text) to authenticated, service_role;
revoke all on function public.sweep_expired_claims() from public, anon;
grant execute on function public.sweep_expired_claims() to authenticated, service_role;

-- Server-side verified coupon claiming against public.xp_events.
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
