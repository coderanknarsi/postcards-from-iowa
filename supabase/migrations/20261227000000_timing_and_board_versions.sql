-- Project 4 (R3): Additive timing_version & board_version columns for replay/leaderboard fairness.
-- Historical records default cleanly to version 1; existing leaderboard() and close_leaderboard_period()
-- ranking and tie-breakers remain unchanged.

alter table public.xp_events
  add column if not exists timing_version smallint not null default 1 check (timing_version in (1, 2)),
  add column if not exists board_version smallint not null default 1 check (board_version in (1, 2));

alter table public.daily_clean_times
  add column if not exists timing_version smallint not null default 1 check (timing_version in (1, 2)),
  add column if not exists board_version smallint not null default 1 check (board_version in (1, 2));
