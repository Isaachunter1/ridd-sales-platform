-- 20261211_scorecard_writers_director.sql
--
-- Why (Dec 11 2026, per Isaac): "only admins, TL, and director should have permissions to write scorecards".
--
-- Scorecards, call audits and 1:1 meeting notes have been lead-and-admin only on the database since
-- 20260920_scorecard_write_policies.sql (everyone else reads their own rows and writes nothing). What that file
-- could not know about is the Director of Inside Sales role added Dec 10 (admin_director): it is missing from
-- is_lead_or_admin(), so a director can open Scorecards in the app but the database refuses the save.
-- Same gap in is_office_lead_or_admin() (20261202, the Loyalty "Assign reps" rows).
--
-- This file only ADDS admin_director to those two checks. Nobody loses access. The policies themselves are untouched.
-- Re-runnable. Run in the Supabase SQL editor (after 20261210_admin_director_role.sql, both steps).

create or replace function public.is_lead_or_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and role::text in ('admin', 'admin_rep', 'admin_director', 'rep_office_lead', 'rep_loyalty_lead', 'rep_partner', 'rep_team_lead')
  );
$$;
grant execute on function public.is_lead_or_admin() to authenticated;

create or replace function public.is_office_lead_or_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role::text in ('admin', 'admin_rep', 'admin_director', 'rep_office_lead', 'rep_loyalty_lead')
  );
$$;

-- OPEN QUESTION, not applied: is_lead_or_admin() also lets Sales Rep team leads (rep_team_lead) and partners
-- (rep_partner) read and write every scorecard. If "TL" means Office Staff and Loyalty team leads only, take those two
-- roles out of the list above before running.

-- Verify 1: the three tables carry the read + write policies from Sep 20, and no "_rw" policy is left.
--   select tablename, policyname, cmd from pg_policies
--   where tablename in ('scorecard_cards', 'call_audits', 'scorecard_meetings') order by 1, 2;
--   Expected: <table>_read (SELECT) and <table>_write (ALL) for each; nothing ending in _rw.
-- Verify 2: who can write today.
--   select role, count(*) from public.profiles
--   where is_active and role::text in ('admin','admin_rep','admin_director','rep_office_lead','rep_loyalty_lead','rep_partner','rep_team_lead')
--   group by 1 order by 1;
