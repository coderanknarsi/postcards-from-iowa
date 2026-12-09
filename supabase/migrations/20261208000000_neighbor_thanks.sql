-- Additive migration: Neighbor Thanks counter & atomic increment RPC for community_photos and featured_puzzles.
-- Safe to run multiple times.

alter table public.community_photos
  add column if not exists thanks_count int not null default 0 check (thanks_count >= 0);

alter table public.featured_puzzles
  add column if not exists thanks_count int not null default 0 check (thanks_count >= 0);

create or replace function public.increment_neighbor_thanks(
  p_target_kind text,
  p_target_key text
) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_kind text := lower(btrim(coalesce(p_target_kind, '')));
  v_key text := btrim(coalesce(p_target_key, ''));
  v_sub_id uuid := null;
  v_new_count int := null;
  v_uuid uuid := null;
  v_day date := null;
begin
  if v_key = '' then
    return 0;
  end if;

  if v_kind = 'community_photo' then
    begin
      v_uuid := v_key::uuid;
    exception when others then
      v_uuid := null;
    end;

    if v_uuid is not null then
      update public.community_photos
      set thanks_count = thanks_count + 1
      where id = v_uuid or submission_id = v_uuid
      returning thanks_count, submission_id into v_new_count, v_sub_id;

      if v_new_count is not null and v_sub_id is not null then
        update public.featured_puzzles
        set thanks_count = greatest(thanks_count + 1, v_new_count)
        where submission_id = v_sub_id;
      end if;
    end if;
  elsif v_kind = 'featured_puzzle' then
    begin
      v_day := v_key::date;
    exception when others then
      v_day := null;
    end;

    if v_day is not null then
      update public.featured_puzzles
      set thanks_count = thanks_count + 1
      where day = v_day
      returning thanks_count, submission_id into v_new_count, v_sub_id;
    else
      begin
        v_uuid := v_key::uuid;
      exception when others then
        v_uuid := null;
      end;

      if v_uuid is not null then
        update public.featured_puzzles
        set thanks_count = thanks_count + 1
        where submission_id = v_uuid
        returning thanks_count, submission_id into v_new_count, v_sub_id;
      end if;
    end if;

    if v_new_count is not null and v_sub_id is not null then
      update public.community_photos
      set thanks_count = greatest(thanks_count + 1, v_new_count)
      where submission_id = v_sub_id;
    end if;
  end if;

  return coalesce(v_new_count, 0);
end;
$$;

revoke all on function public.increment_neighbor_thanks(text, text) from public;
grant execute on function public.increment_neighbor_thanks(text, text) to anon, authenticated;
