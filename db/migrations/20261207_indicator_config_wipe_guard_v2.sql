-- 20261207_indicator_config_wipe_guard_v2.sql
--
-- Why (Dec 7 2026): the shared config was emptied a third time (teams, every year's rep
-- assignments, team colors and types, partner "Teams led", Permissions overrides). Two gaps:
--
--  1. The Nov 4 guard only refused a save that took teams or this year's roster to exactly
--     ZERO. The wiped payload carried one team (the app adds "RIDD" on load), so the teams
--     test passed. Now refused: teams falling from several to one or none, or this year's
--     roster losing more than half of its assignments in one save. Teams are removed one at a
--     time by an admin, never like that by a background save.
--
--  2. History kept the last 50 snapshots, whatever they held. Config saves ran 50 times in
--     about three hours on Dec 7, so every pre-wipe snapshot was pruned before anyone could
--     press Restore. Now also kept: the last snapshot of each day for 120 days, and (for good)
--     the newest snapshot that still had more than one team.
--
-- Supersedes 20261104_indicator_config_wipe_guard.sql (safe whether or not that one was run).
-- Run once in the Supabase SQL editor. Re-runnable. It does not bring the lost teams back.

create or replace function public.capture_indicator_config()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.indicator_config_history (updated_by, config)
  values (new.updated_by, to_jsonb(new));
  delete from public.indicator_config_history h
  where h.id not in (select id from public.indicator_config_history order by id desc limit 50)
    and h.id not in (
      select max(id) from public.indicator_config_history
      where saved_at > now() - interval '120 days'
      group by (saved_at at time zone 'America/Denver')::date)
    and h.id is distinct from (
      select max(id) from public.indicator_config_history
      where jsonb_array_length(case when jsonb_typeof(config -> 'teams') = 'array' then config -> 'teams' else '[]'::jsonb end) > 1);
  return new;
end
$$;

drop function if exists public.save_indicator_config(jsonb, timestamptz);
drop function if exists public.save_indicator_config(jsonb, timestamptz, boolean);

create or replace function public.save_indicator_config(payload jsonb, based_on timestamptz, allow_wipe boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  cur timestamptz;
  caller_role text;
  cur_teams int;
  new_teams int;
  yr text := to_char(now(), 'YYYY');
  cur_reps int;
  new_reps int;
begin
  -- Server-side admin check (SECURITY DEFINER bypasses RLS, so gate here).
  select role::text into caller_role from public.profiles where id = auth.uid();
  if caller_role is null or caller_role not like 'admin%' then
    return jsonb_build_object('ok', false, 'error', 'admins only');
  end if;

  select updated_at,
         coalesce(jsonb_array_length(case when jsonb_typeof(teams) = 'array' then teams else '[]'::jsonb end), 0),
         coalesce((select count(*) from jsonb_object_keys(coalesce(rep_teams -> yr, '{}'::jsonb))), 0)
    into cur, cur_teams, cur_reps
    from public.indicator_config where id = 1;

  -- The swap: only land if the caller's edits were based on the CURRENT
  -- server copy. A missing baseline (based_on null) with an existing server
  -- row also conflicts — a device that has never synced must read first.
  if cur is not null and (based_on is null or cur > based_on) then
    return jsonb_build_object('ok', false, 'conflict', true, 'server_updated_at', cur);
  end if;

  -- WIPE GUARD: some → none on teams or this year's roster is never a background save.
  new_teams := coalesce(jsonb_array_length(case when jsonb_typeof(payload -> 'teams') = 'array' then payload -> 'teams' else '[]'::jsonb end), 0);
  new_reps  := coalesce((select count(*) from jsonb_object_keys(coalesce(payload -> 'rep_teams' -> yr, '{}'::jsonb))), 0);
  if not allow_wipe and ((cur_teams > 1 and new_teams <= 1) or (cur_reps > 20 and new_reps * 2 < cur_reps)) then
    return jsonb_build_object('ok', false, 'wiped', true, 'server_updated_at', cur,
      'error', format('refused: this save would drop teams %s→%s and %s rep assignments %s→%s', cur_teams, new_teams, yr, cur_reps, new_reps));
  end if;

  insert into public.indicator_config
  select * from jsonb_populate_record(
    null::public.indicator_config,
    payload || jsonb_build_object('id', 1, 'updated_at', to_jsonb(now()))
  )
  on conflict (id) do update set
    teams         = excluded.teams,
    team_colors   = excluded.team_colors,
    team_logos    = excluded.team_logos,
    team_excluded = excluded.team_excluded,
    competitions  = excluded.competitions,
    rep_teams     = excluded.rep_teams,
    rep_tiers     = excluded.rep_tiers,
    rep_active    = excluded.rep_active,
    rep_offices   = excluded.rep_offices,
    updated_at    = excluded.updated_at,
    updated_by    = excluded.updated_by;

  select updated_at into cur from public.indicator_config where id = 1;
  return jsonb_build_object('ok', true, 'server_updated_at', cur);
end $$;

revoke all on function public.save_indicator_config(jsonb, timestamptz, boolean) from public;
grant execute on function public.save_indicator_config(jsonb, timestamptz, boolean) to authenticated;

-- Table-level half (added Dec 7 after a restore was overwritten 10 seconds later): the app falls back to a
-- direct upsert when the RPC is unavailable, which never reaches the check above. This trigger skips any
-- UPDATE that would take teams from several to one or none, or halve this year's roster, whoever sends it.
-- A deliberate reset: `set local ridd.allow_wipe = 'on'` in the same transaction.
create or replace function public.indicator_config_no_wipe()
returns trigger
language plpgsql
as $$
declare
  yr text := to_char(now(), 'YYYY');
  ot int; nt int; orp int; nrp int;
begin
  ot  := coalesce(jsonb_array_length(case when jsonb_typeof(old.teams) = 'array' then old.teams else '[]'::jsonb end), 0);
  nt  := coalesce(jsonb_array_length(case when jsonb_typeof(new.teams) = 'array' then new.teams else '[]'::jsonb end), 0);
  orp := (select count(*) from jsonb_object_keys(case when jsonb_typeof(old.rep_teams -> yr) = 'object' then old.rep_teams -> yr else '{}'::jsonb end));
  nrp := (select count(*) from jsonb_object_keys(case when jsonb_typeof(new.rep_teams -> yr) = 'object' then new.rep_teams -> yr else '{}'::jsonb end));
  if current_setting('ridd.allow_wipe', true) is distinct from 'on'
     and ((ot > 1 and nt <= 1) or (orp > 20 and nrp * 2 < orp)) then
    return null;   -- skip the write; the row keeps what it had
  end if;
  return new;
end
$$;

drop trigger if exists trg_indicator_config_no_wipe on public.indicator_config;
create trigger trg_indicator_config_no_wipe
  before update on public.indicator_config
  for each row execute function public.indicator_config_no_wipe();
