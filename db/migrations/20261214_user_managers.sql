-- ============================================================================
-- User managers: Office Staff - Office may add users and switch them active /
-- inactive (per Isaac, Dec 14 2026: "for cam prymak, and maybe this is a user
-- setting for office rep, cam needs the ability to add or inactivate users on
-- the user settings tab"). Granted to the USER TYPE, not to one person.
--
-- Run once in Supabase → SQL editor. NOT RUN by Claude.
--
-- What it does NOT do: no new row-level-security policy on profiles and no
-- change to any guard. A user manager still cannot read or write the profiles
-- table directly. They get exactly one database action, the function below.
-- Adding a user goes through the server function (admin-set-password), which
-- holds the same rule.
--
-- The rule, in both places:
--   · who: role office_staff, active. (Admins keep everything they have.)
--   · never an admin, a Director of Inside Sales, a developer or an auditor account
--   · never their own account
--   · active / inactive only. Role, pay, goals, email and passwords stay with admins.
-- ============================================================================

create or replace function public.is_user_manager()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and is_active is not false and role::text in ('office_staff')
  );
$$;

create or replace function public.user_manager_set_active(p_user uuid, p_active boolean)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_role text;
begin
  if not (public.is_admin() or public.is_user_manager()) then raise exception 'Not allowed to manage users'; end if;
  if p_active is null then raise exception 'active must be true or false'; end if;
  if p_user = auth.uid() then raise exception 'You cannot change your own account'; end if;
  select role::text into v_role from public.profiles where id = p_user;
  if v_role is null then raise exception 'Unknown user'; end if;
  if not public.is_admin() and v_role in ('admin', 'admin_rep', 'admin_director', 'developer', 'auditor') then
    raise exception 'Only an admin can change an admin, developer or auditor account';
  end if;
  update public.profiles set is_active = p_active where id = p_user;   -- inactive_at is stamped by the existing trigger
  return p_active;
end $$;

revoke all on function public.user_manager_set_active(uuid, boolean) from public, anon;
grant execute on function public.user_manager_set_active(uuid, boolean) to authenticated;
grant execute on function public.is_user_manager() to authenticated;

-- Checks (run after):
--   select proname from pg_proc where proname in ('is_user_manager', 'user_manager_set_active');   -- 2 rows
-- UNDO:
--   drop function if exists public.user_manager_set_active(uuid, boolean);
--   drop function if exists public.is_user_manager();
