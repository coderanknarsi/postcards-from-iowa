-- Incremental migration: Neighbor Gallery / Community Photos (Home Polaroid & Roadside Snapshots between levels).
-- Safe to run on an existing project initialized with earlier migrations.

create table if not exists public.community_photos (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid unique references public.submissions (id) on delete set null,
  title text not null check (char_length(title) between 2 and 80),
  town text not null default '' check (char_length(town) <= 40),
  county text not null check (char_length(county) between 3 and 40),
  story text not null default '' check (char_length(story) <= 320),
  credit text not null check (char_length(credit) between 1 and 60),
  photo_path text not null,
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

create or replace function public.admin_publish_community_photo(
  p_id uuid default null,
  p_submission_id uuid default null,
  p_title text default '',
  p_town text default '',
  p_county text default '',
  p_story text default '',
  p_credit text default '',
  p_photo_path text default '',
  p_show_on_home boolean default true,
  p_show_between_levels boolean default true
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_prev public.community_photos;
  v_target_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Admin MFA (aal2) required.';
  end if;

  if p_submission_id is not null then
    select * into v_prev from public.community_photos where submission_id = p_submission_id for update;
  end if;
  if v_prev.id is null and p_id is not null then
    select * into v_prev from public.community_photos where id = p_id for update;
  end if;

  v_target_id := coalesce(v_prev.id, p_id, gen_random_uuid());

  insert into public.community_photos (
    id, submission_id, title, town, county, story, credit, photo_path,
    show_on_home, show_between_levels, active, published_at
  ) values (
    v_target_id,
    p_submission_id,
    btrim(p_title),
    btrim(coalesce(p_town, '')),
    btrim(p_county),
    btrim(coalesce(p_story, '')),
    btrim(p_credit),
    btrim(p_photo_path),
    coalesce(p_show_on_home, true),
    coalesce(p_show_between_levels, true),
    true,
    coalesce(v_prev.published_at, now())
  )
  on conflict (id) do update set
    submission_id = coalesce(excluded.submission_id, public.community_photos.submission_id),
    title = excluded.title,
    town = excluded.town,
    county = excluded.county,
    story = excluded.story,
    credit = excluded.credit,
    photo_path = excluded.photo_path,
    show_on_home = excluded.show_on_home,
    show_between_levels = excluded.show_between_levels,
    active = true;

  if p_submission_id is not null then
    update public.submissions
    set status = 'approved',
        title = btrim(p_title),
        town = btrim(coalesce(p_town, '')),
        county = btrim(p_county),
        story = btrim(coalesce(p_story, ''))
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
revoke all on function public.admin_publish_community_photo(uuid, uuid, text, text, text, text, text, text, boolean, boolean) from public, anon;
grant execute on function public.admin_publish_community_photo(uuid, uuid, text, text, text, text, text, text, boolean, boolean) to authenticated;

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
