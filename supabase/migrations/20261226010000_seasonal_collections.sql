-- Gameplay Project 11: Seasonal Postcard Collections, Archive & Participation Analytics
-- Additive, backwards-compatible migration (mirrored in supabase/schema.sql).
--
-- Security & RLS guarantees:
-- 1. Draft and future-scheduled seasonal collections are strictly admin-only (`public.is_admin()` with MFA aal2).
-- 2. Public players (`anon`, `authenticated`) may ONLY read published collections (`status in ('active', 'archived')`)
--    whose America/Chicago `starts_on` date has arrived.
-- 3. Aggregate participation metrics (`starts_count`, `postcard_clears_count`, `live_completions_count`,
--    `archive_completions_count`) are zero-PII and incremented through a validated RPC on published collections only.
-- 4. Seasonal collections NEVER modify competitive Pop Can tables or Prize Board rules.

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

-- Public players may ONLY read published active or archived collections whose CT start date has arrived.
-- Draft and future-scheduled collections remain completely hidden from public clients.
drop policy if exists "public read published seasonal collections" on public.seasonal_collections;
create policy "public read published seasonal collections"
  on public.seasonal_collections
  for select
  to anon, authenticated
  using (
    status in ('active', 'archived')
    and starts_on <= (now() at time zone 'America/Chicago')::date
  );

-- Full admin read/write access gated behind verified owner + MFA aal2 (`public.is_admin()`).
drop policy if exists "admins manage seasonal collections" on public.seasonal_collections;
create policy "admins manage seasonal collections"
  on public.seasonal_collections
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Zero-PII participation metric increment RPC for published seasonal collections.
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

-- Append-only admin audit trigger (zero PII) when an admin writes to seasonal_collections.
create or replace function public.audit_seasonal_collection_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and public.is_admin() then
    insert into public.admin_audit_log (actor_id, action, target_table, target_id, details)
    values (
      auth.uid(),
      lower(tg_op) || '_seasonal_collection',
      'seasonal_collections',
      coalesce(new.id, old.id),
      jsonb_build_object(
        'status', coalesce(new.status, old.status),
        'year', coalesce(new.year, old.year),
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
