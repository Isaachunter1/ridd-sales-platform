-- ────────────────────────────────────────────────────────────────────────
-- MY GOAL, ANY YEAR (per Isaac, Dec 17 2026) — My Settings → Goals gets a Year picker so a user can look back at a
-- past year's goal or set next year's. The current year keeps using profiles.annual_revenue_goal and
-- year_goals.goal_start / goal_end exactly as before (set_my_goal / set_my_goal_window). Any other year is kept in
-- profiles.year_goals.by_year -> { "2027": { "goal": 250000, "start": "2027-01-01", "end": "2027-12-31" } }.
--
-- Same pattern as set_my_goal_window: SECURITY DEFINER, own row only, touches only year_goals.by_year.<year>.
-- Passing a null goal and null dates clears that year. Run once in the Supabase SQL editor. Re-runnable.
-- ────────────────────────────────────────────────────────────────────────

create or replace function public.set_my_year_goal(p_year int, p_goal numeric, p_start date, p_end date)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  k text := p_year::text;
  entry jsonb;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_year < 2000 or p_year > 2100 then raise exception 'year out of range'; end if;
  if p_goal is not null and p_goal < 0 then raise exception 'goal cannot be negative'; end if;
  if p_start is not null and p_end is not null and p_end < p_start then
    raise exception 'end date is before the start date';
  end if;
  if (p_start is not null and extract(year from p_start) <> p_year) or (p_end is not null and extract(year from p_end) <> p_year) then
    raise exception 'dates must be inside the year';
  end if;
  entry := jsonb_strip_nulls(jsonb_build_object('goal', p_goal, 'start', p_start, 'end', p_end));
  update public.profiles
     set year_goals = jsonb_set(coalesce(year_goals, '{}'::jsonb), '{by_year}',
           case when entry = '{}'::jsonb then coalesce(year_goals->'by_year', '{}'::jsonb) - k
                else coalesce(year_goals->'by_year', '{}'::jsonb) || jsonb_build_object(k, entry) end, true)
   where id = auth.uid();
end $$;

revoke all on function public.set_my_year_goal(int, numeric, date, date) from public;
grant execute on function public.set_my_year_goal(int, numeric, date, date) to authenticated;
