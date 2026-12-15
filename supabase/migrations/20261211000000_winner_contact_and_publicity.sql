-- Winner private contact emails (for Weekly/Monthly/Yearly prize notification),
-- cash/shipped payout preferences, optional winner social tag handles, and mandatory Publicity Release consent.
-- Strictly additive & backwards-compatible with existing app versions and RLS boundaries.

-- 1. Private prize contact table (readable ONLY by the player themselves or aal2-authenticated admins; never public).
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
  on public.player_private_contact
  for select
  to authenticated
  using (player_id = auth.uid() or public.is_admin());

drop policy if exists "players manage own private contact" on public.player_private_contact;
create policy "players manage own private contact"
  on public.player_private_contact
  for insert
  to authenticated
  with check (player_id = auth.uid());

drop policy if exists "players update own private contact" on public.player_private_contact;
create policy "players update own private contact"
  on public.player_private_contact
  for update
  to authenticated
  using (player_id = auth.uid())
  with check (player_id = auth.uid());

drop policy if exists "players and admins delete private contact" on public.player_private_contact;
create policy "players and admins delete private contact"
  on public.player_private_contact
  for delete
  to authenticated
  using (player_id = auth.uid() or public.is_admin());

-- Self-read helper so the player's own device can prefill their saved contact email & social handle.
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

-- 2. Additive fulfillment & publicity fields on prize_awards.
alter table public.prize_awards
  add column if not exists payout_method text not null default 'check';
alter table public.prize_awards
  drop constraint if exists prize_awards_payout_method_check;
alter table public.prize_awards
  add constraint prize_awards_payout_method_check
  check (payout_method in ('check', 'venmo', 'paypal', 'zelle', 'shipped'));

alter table public.prize_awards
  add column if not exists payout_handle text;
alter table public.prize_awards
  add column if not exists social_handle text;
alter table public.prize_awards
  add column if not exists share_pledge boolean not null default false;

-- 3. Backwards-compatible upsert_player_profile supporting optional private Prize Board email & publicity consent.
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

-- 4. Updated submit_prize_claim enforcing mandatory Publicity Release + payout method & social handle.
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

  -- Keep private contact record synced with the winner's latest verified email & social handle.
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

-- 5. Ensure self-service player data deletion also erases private prize contact records.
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
