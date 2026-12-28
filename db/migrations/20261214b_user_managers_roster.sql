-- ============================================================================
-- User managers can see the FieldRoutes roster on Settings → Users
-- Per Isaac, Dec 14 2026: Cameron Prymak (Office Staff - Office) saw 50 users
-- where an admin sees 196, with no ID, user name or phone, and Technicians 0 /
-- Sales Reps 0. The other 146 are FieldRoutes employees who have no app account
-- yet: the very people a user manager is there to add. The roster table was
-- readable by admins and auditors only.
--
-- Run once in Supabase → SQL editor. NOT RUN by Claude. Nothing is rewritten:
-- one read policy is added and one column is added to the END of a view.
--
-- What this opens up, and to whom:
--   1. public.fieldroutes_employees (names, CRM user names, emails, phones,
--      office, type) becomes READABLE by the Office Staff - Office user type
--      (public.is_user_manager(), from 20261214_user_managers.sql). Read only.
--      It was already readable by admins and auditors.
--   2. public.profiles_roster (the limited view every signed-in user reads:
--      name, avatar, role, office, rep type, active) gains
--      fieldroutes_employee_id, so an app user is matched to their roster row
--      and is not listed twice. It is an employee number, nothing else.
-- What it does NOT do: no access to the profiles table itself (pay, goals,
-- email, passwords stay admin only) and no write access to anything.
-- ============================================================================

drop policy if exists "fr_employees: user manager read" on public.fieldroutes_employees;
create policy "fr_employees: user manager read" on public.fieldroutes_employees
  for select using (public.is_user_manager());

create or replace view public.profiles_roster as
  select id, full_name, initials, avatar_url, role, office_id, rep_type, is_active, created_at, inactive_at,
         fieldroutes_employee_id
  from public.profiles;
grant select on public.profiles_roster to authenticated;

insert into public.schema_migrations (name) values ('20261214b_user_managers_roster.sql') on conflict do nothing;

-- Checks (run after):
--   select policyname from pg_policies where tablename = 'fieldroutes_employees';     -- includes "fr_employees: user manager read"
--   select column_name from information_schema.columns where table_name = 'profiles_roster' order by ordinal_position;   -- ends with fieldroutes_employee_id
-- UNDO:
--   drop policy if exists "fr_employees: user manager read" on public.fieldroutes_employees;
--   (a view cannot drop a column in place)  drop view public.profiles_roster;  then re-run its definition from
--   20261204_profiles_inactive_at.sql and  grant select on public.profiles_roster to authenticated;
