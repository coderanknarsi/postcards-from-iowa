-- Iowa Showdown is decided by clear time: a clear beats a jam and the faster clear wins.
-- Score, stars, and move counts are no longer recorded, and opponents are matched by clear time.
-- Safe to re-run.

alter table public.showdown_runs alter column score drop not null;
alter table public.showdown_runs alter column stars drop not null;
alter table public.showdown_runs alter column moves_used drop not null;

create index if not exists showdown_runs_seed_time_idx
  on public.showdown_runs (board_seed, elapsed_ms asc);

drop function if exists public.match_showdown_ghost(text, int);

-- Anonymized ghost matchmaking helper (strips player_id and picks a real opponent run near the target clear time).
create or replace function public.match_showdown_ghost(
  p_board_seed text,
  p_target_ms int default 120000
) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_row record;
begin
  select
    r.id,
    r.handle,
    r.county,
    r.board_seed,
    r.elapsed_ms,
    r.created_at
  into v_row
  from public.showdown_runs r
  where r.board_seed = p_board_seed
    and (v_uid is null or r.player_id <> v_uid)
  order by abs(r.elapsed_ms - coalesce(p_target_ms, 120000)) asc, r.created_at desc
  limit 1;

  if v_row is null then
    return null;
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'handle', v_row.handle,
    'county', v_row.county,
    'board_seed', v_row.board_seed,
    'elapsed_ms', v_row.elapsed_ms,
    'created_at', v_row.created_at
  );
end;
$$;
grant execute on function public.match_showdown_ghost(text, int) to anon, authenticated;
