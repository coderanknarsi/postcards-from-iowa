-- =============================================================================
-- PR 2: Centralized Sponsorship Inventory, Half-Open Intervals & Conflict Guard
-- =============================================================================
-- Additive, backwards-compatible migration:
-- 1. Adds state, multi-county array, industry_category, half-open [starts_at, ends_at),
--    expanded lifecycle statuses, exclusivity_scope, and pause_releases_inventory to public.sponsorships.
-- 2. Isolates confidential contract fields (contract_value_cents, payment_status, internal_notes)
--    in admin-only public.sponsorship_contracts (RLS restricted to public.is_admin()).
-- 3. Adds configurable per-state featured-perk caps in public.sponsorship_inventory_settings.
-- 4. Enforces atomic transactional conflict & capacity protection via pg_advisory_xact_lock
--    in public.check_sponsorship_exclusivity() using half-open tstzrange '[)' in America/Chicago.
-- 5. Provides non-destructive public.check_sponsorship_inventory_readiness() so any pre-existing
--    overlapping rows are flagged for review without deleting or silently rewriting data.
-- 6. Updates public.get_live_sponsorships(), public.record_sponsor_events(), and
--    public.sync_prize_from_flight() to support canonical placements/statuses while excluding
--    confidential contract fields from public RPC responses.

-- 1. Expand public.sponsors.category cleanly to include new local/regional industries.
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

-- 2. Additive inventory & scheduling columns on public.sponsorships.
alter table public.sponsorships
  add column if not exists state text not null default 'IA',
  add column if not exists counties text[] not null default '{}'::text[],
  add column if not exists industry_category text,
  add column if not exists starts_at timestamptz,
  add column if not exists ends_at timestamptz,
  add column if not exists exclusivity_scope text not null default 'placement_default',
  add column if not exists pause_releases_inventory boolean not null default false;

-- Non-destructive backfill of canonical half-open America/Chicago timestamps & counties array
-- for existing rows (only populates NULL/empty new columns; never deletes or rewrites existing bookings).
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

-- Expand placement & status check constraints safely (preserving legacy values + adding canonical values).
do $$
declare
  v_con record;
begin
  for v_con in
    select conname, pg_get_constraintdef(oid) as def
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
      -- Canonical commercial placements
      'statewide_presenting_annual',
      'monthly_championship',
      'weekly_community',
      'county_presenting',
      'featured_neighbor_perk',
      'standard_neighbor_perk',
      -- Backwards-compatible legacy placements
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
      -- Canonical lifecycle statuses
      'draft',
      'pending',
      'reserved',
      'active',
      'paused',
      'completed',
      'expired',
      'cancelled',
      -- Backwards-compatible legacy statuses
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

-- 3. Confidential contract fields isolated in an admin-only table (zero public RLS access).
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

-- 4. Configurable per-state featured perk capacity (default 3 per county in Iowa).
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

-- 5. Pure SQL helpers mirroring src/sponsorshipConfig.ts rules.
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

-- 6. Atomic transactional conflict & capacity trigger on public.sponsorships.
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
  -- Normalize state, counties/county sync, and DST-safe America/Chicago half-open [starts_at, ends_at).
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

  -- Publicly displayable rows still require signed agreement & brand-use permission in sponsor_private.
  if new.status in ('approved', 'live', 'active') then
    if not public.sponsor_is_cleared(new.sponsor_id) then
      raise exception 'Sponsor must have a signed agreement date and brand-use permission in sponsor_private before going active/live.';
    end if;
  end if;

  -- Only reserved, active, approved, live, and non-released paused rows consume inventory.
  if not public.sponsorship_consumes_inventory(new.status, new.pause_releases_inventory) then
    return new;
  end if;

  -- Serialize concurrent inventory writes per state within this transaction.
  perform pg_advisory_xact_lock(hashtext('sponsorship_inventory:' || new.state));

  v_bucket := public.normalize_sponsorship_bucket(new.placement, new.period_kind);
  v_counties := public.normalize_sponsorship_county_keys(new.counties, new.county);
  v_scope := new.exclusivity_scope;

  select lower(coalesce(nullif(btrim(new.industry_category), ''), sp.category, ''))
  into v_industry
  from public.sponsors sp
  where sp.id = new.sponsor_id;

  -- A. Max 1 per state for statewide/monthly/weekly/fuel_stop placements (half-open [starts_at, ends_at)).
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

  -- B. Max 1 per (state, county) for county_presenting / legacy county_postage (supports multi-county).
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

  -- C. Configurable featured-perk capacity per (state, county) — default 3 simultaneous.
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

  -- D. Explicit industry exclusivity (bidirectional; NEVER triggered when both sides use placement_default).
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

-- 7. Non-destructive readiness check RPC: flags any pre-existing rows that violate inventory rules
--    without deleting or silently modifying existing data.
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

-- 8. Update public.get_live_sponsorships() to support canonical statuses/half-open timestamps
--    while strictly exposing ONLY public display fields (never sponsorship_contracts).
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

-- 9. Update record_sponsor_events() to accept canonical 'active' status, half-open intervals,
--    and drop events targeting forbidden gameplay/photo/export surfaces.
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

-- 10. Keep prize board auto-sync trigger aligned with canonical prize placements & 'active' status.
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
