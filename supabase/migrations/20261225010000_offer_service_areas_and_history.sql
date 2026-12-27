-- ============================================================================
-- PR 3: Regional Neighbor Perks Service Areas & Preserved Historical Claims
-- ============================================================================
-- Additive, backwards-compatible columns on public.sponsor_offers separating:
--   1. Physical primary county / town (`primary_county`, `primary_town`, `state`)
--   2. Discovery service area (`service_area_mode`, `service_counties`)
--   3. Physical in-store redemption locations (`redemption_locations`)
--   4. Explicit paid featured counties (`featured_counties`)
--   5. Lifecycle status (`status`: draft | active | paused | expired | archived)
-- Plus updates public.get_live_sponsorships() to expose these public offer display
-- fields and return `claimedOffers` (so a player's historical claimed codes remain
-- intact even after an offer expires, pauses, exhausts, or is unpublished, while
-- keeping claimed_at strictly distinct from confirmed POS redeemed_at).
-- Zero confidential contract columns (sponsorship_contracts) are ever returned.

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
