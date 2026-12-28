-- ============================================================================
-- Creative Director: a user type that manages users
-- Per Isaac, Dec 14 2026: "create a creative director role and lets put him
-- there ... give him full access to add/revoke users etc cause he spends a lot
-- of time working with sales reps and employees" (for Cameron Prymak).
--
-- Run in Supabase → SQL editor, IN TWO STEPS (Postgres will not use a new enum
-- value in the batch that adds it). NOT RUN by Claude. Re-runnable.
--   Step 1: run ONLY the "alter type" line.
--   Step 2: run everything below it.
-- Run 20261214b_user_managers_roster.sql too (before or after): it lets a user
-- manager read the FieldRoutes roster. With this file, "user manager" means the
-- Creative Director only, so that roster is NOT opened to Office Staff - Office.
--
-- What changes:
--   · new role value creative_director. In the app it sees what Office Staff -
--     Office sees, plus Settings → Users.
--   · the user-manager powers of 20261214_user_managers.sql (add a user, switch
--     a user active / inactive) move from office_staff to creative_director.
--     Office Staff - Office no longer has them.
--   · a Creative Director can never change an admin, Director of Inside Sales,
--     developer, auditor or another Creative Director, or their own account.
-- What does not change: admins; the profiles table stays closed to this role
-- (no pay, goals, email or password access); nobody is moved to the new role
-- by this file. Isaac sets Cameron's user type in Settings → Users afterwards.
-- ============================================================================

alter type public.user_role add value if not exists 'creative_director';

-- ───────────────────────────── step 2: everything below ─────────────────────────────

create or replace function public.is_user_manager()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and is_active is not false and role::text in ('creative_director')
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
  if not public.is_admin() and v_role in ('admin', 'admin_rep', 'admin_director', 'developer', 'auditor', 'creative_director') then
    raise exception 'Only an admin can change an admin, developer, auditor or Creative Director account';
  end if;
  update public.profiles set is_active = p_active where id = p_user;   -- inactive_at is stamped by the existing trigger
  return p_active;
end $$;

revoke all on function public.user_manager_set_active(uuid, boolean) from public, anon;
grant execute on function public.user_manager_set_active(uuid, boolean) to authenticated;
grant execute on function public.is_user_manager() to authenticated;

insert into public.schema_migrations (name) values ('20261214c_creative_director_role.sql') on conflict do nothing;

-- Checks (run after step 2):
--   select 'creative_director' = any (enum_range(null::public.user_role)::text[]);          -- true
--   select prosrc like '%creative_director%' from pg_proc where proname = 'is_user_manager';  -- true
-- UNDO (the enum value itself cannot be dropped; it is harmless unused):
--   re-run the two functions from 20261214_user_managers.sql to hand the powers back to office_staff,
--   after moving anyone off the creative_director role.
