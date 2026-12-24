-- Additive migration: public Early Access waitlist for postcardsfromthemidwest.com.
-- Public visitors may INSERT only. No public SELECT / UPDATE / DELETE.
-- Admins (public.is_admin(), TOTP aal2) may read signups from the Operations Console / SQL editor.
-- Safe to run multiple times.

create table if not exists public.waitlist_signups (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  platform text not null default 'either',
  source text not null default 'website',
  created_at timestamptz not null default now(),
  constraint waitlist_signups_email_format check (
    char_length(email) between 5 and 254
    and email = lower(btrim(email))
    and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
  ),
  constraint waitlist_signups_platform_check check (platform in ('ios', 'android', 'either')),
  constraint waitlist_signups_source_check check (char_length(source) between 1 and 40)
);

-- One signup per email (emails are stored lowercased + trimmed by the check above).
create unique index if not exists waitlist_signups_email_key on public.waitlist_signups (email);

alter table public.waitlist_signups enable row level security;

-- Clean slate for privileges: anon/authenticated get INSERT only.
revoke all on table public.waitlist_signups from anon, authenticated;
grant insert (email, platform, source) on table public.waitlist_signups to anon, authenticated;
grant select on table public.waitlist_signups to authenticated; -- still gated by the admin-only RLS policy below

drop policy if exists "waitlist public insert" on public.waitlist_signups;
create policy "waitlist public insert"
  on public.waitlist_signups
  for insert
  to anon, authenticated
  with check (
    platform in ('ios', 'android', 'either')
    and char_length(source) between 1 and 40
  );

drop policy if exists "waitlist admin read" on public.waitlist_signups;
create policy "waitlist admin read"
  on public.waitlist_signups
  for select
  to authenticated
  using (public.is_admin());
