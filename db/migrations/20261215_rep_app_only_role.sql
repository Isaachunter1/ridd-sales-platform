-- ============================================================================
-- Sales Rep - App Only: a user type for reps with no FieldRoutes account yet
-- Per Isaac, Dec 15 2026: "name the new user type Sales Rep - App Only and when
-- we link up a field routes ID, it changes automatically from App Only to Rep".
--
-- Run in Supabase -> SQL editor, IN TWO STEPS (Postgres will not use a new enum
-- value in the batch that adds it). NOT RUN by Claude. Re-runnable.
--   Step 1: run ONLY the "alter type" line.
--   Step 2: run everything below it.
--
-- What changes:
--   - new role value rep_app_only.
--   - a trigger on profiles: whenever a row is an App Only rep AND has a
--     FieldRoutes employee ID, its role becomes rep_sales (Sales Rep - Rep).
--     This covers every way a link is written (Users screen, user editor, the
--     server function, the SQL editor).
-- What does not change: no existing user is touched (nobody is App Only yet);
-- unlinking a FieldRoutes ID later does NOT turn a rep back into App Only.
--
-- UNDO (step 2 only; an enum value cannot be dropped, it just goes unused):
--   drop trigger if exists profiles_app_only_promote on public.profiles;
--   drop function if exists public.profiles_app_only_promote();
-- ============================================================================

alter type public.user_role add value if not exists 'rep_app_only';

-- ----------------------------- step 2: everything below -----------------------------

create or replace function public.profiles_app_only_promote()
returns trigger language plpgsql set search_path = public as $$
begin
  if NEW.role::text = 'rep_app_only' and NEW.fieldroutes_employee_id is not null
     and btrim(NEW.fieldroutes_employee_id::text) <> '' then
    NEW.role := 'rep_sales';
  end if;
  return NEW;
end;
$$;

drop trigger if exists profiles_app_only_promote on public.profiles;
create trigger profiles_app_only_promote
  before insert or update on public.profiles
  for each row execute function public.profiles_app_only_promote();

-- CHECK (read only): expect 1 row for the trigger, and the enum value listed.
select tgname from pg_trigger where tgrelid = 'public.profiles'::regclass and tgname = 'profiles_app_only_promote';
select enumlabel from pg_enum where enumtypid = 'public.user_role'::regtype and enumlabel = 'rep_app_only';
