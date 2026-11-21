-- Align public.community_photos columns and admin_publish_community_photo RPC signature
-- with Admin Operations Console parameters (p_width, p_height, p_active).

alter table public.community_photos
  add column if not exists width int not null default 1080 check (width between 120 and 8192),
  add column if not exists height int not null default 1080 check (height between 120 and 8192);

drop function if exists public.admin_publish_community_photo(
  uuid, uuid, text, text, text, text, text, text, boolean, boolean
);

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
    width, height, show_on_home, show_between_levels, active, published_at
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
    width = excluded.width,
    height = excluded.height,
    show_on_home = excluded.show_on_home,
    show_between_levels = excluded.show_between_levels,
    active = excluded.active;

  if p_submission_id is not null then
    update public.submissions
    set status = 'approved',
        title = left(btrim(p_title), 60),
        town = left(btrim(coalesce(p_town, '')), 40),
        county = left(btrim(p_county), 40),
        story = left(btrim(coalesce(p_story, '')), 280)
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
revoke all on function public.admin_publish_community_photo(
  uuid, uuid, text, text, text, text, text, text, int, int, boolean, boolean, boolean
) from public, anon;
grant execute on function public.admin_publish_community_photo(
  uuid, uuid, text, text, text, text, text, text, int, int, boolean, boolean, boolean
) to authenticated;

notify pgrst, 'reload schema';
