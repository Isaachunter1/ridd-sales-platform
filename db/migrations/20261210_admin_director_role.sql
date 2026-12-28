-- 20261210_admin_director_role.sql
--
-- Why (Dec 10 2026, per Isaac): "we are also planning on hiring a director of inside sales role. For now dont give
-- them access to reporting but other than that they can essentially have admin access to everything else", and
-- "we need to have a sub admin level cause they shouldnt be able to promote themselves to admin".
--
-- admin_director = "Admin - Director of Inside Sales". On the database it counts as an admin (is_admin() is true, so
-- the admin-only tables and saves are open to it). What it can NOT do, enforced here:
--   * change anyone's role to or from admin / admin_rep / admin_director, its own included;
--   * touch the owner flag;
--   * invite a new user with one of those roles.
-- Only the Admin - Owner can make or unmake a director, as with any admin.
-- The Reporting tab, QuickBooks and marketing-spend endpoints and integration keys are closed to it in the app and in
-- the Netlify functions, not here: the sales and subscription tables Reporting reads are the same ones the other
-- tabs read.
--
-- RUN IN TWO STEPS in the Supabase SQL editor (Postgres will not use a new enum value in the statement batch that
-- adds it). Step 1: run ONLY the next line. Step 2: run the rest of the file. Re-runnable.

alter type public.user_role add value if not exists 'admin_director';

-- ───────────────────────────── step 2: everything below ─────────────────────────────

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role::text in ('admin', 'admin_rep', 'admin_director')
  );
$$;

create or replace function public.is_admin_or_auditor()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role::text in ('admin', 'admin_rep', 'admin_director', 'auditor')
  );
$$;

-- The owner guard (20260920_owner_admin.sql), with the director added. Unchanged for admins: admin access changes
-- hands only through the owner, ownership rules as before. New: admin_director is a guarded role too (only the owner
-- grants or removes it), a director can never change a guarded role or the owner flag, and ownership can only go to
-- a full admin (admin / admin_rep), never to a director.
create or replace function public.profiles_role_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  admin_roles text[] := array['admin', 'admin_rep'];
  guarded text[] := array['admin', 'admin_rep', 'admin_director'];
  was_admin boolean := OLD.role::text = any(admin_roles);
  is_admin_now boolean := NEW.role::text = any(admin_roles);
  was_guarded boolean := OLD.role::text = any(guarded);
  is_guarded_now boolean := NEW.role::text = any(guarded);
  caller_role text;
begin
  -- Server-side jobs (service role) and nested statements from this guard pass straight through.
  if auth.uid() is null or pg_trigger_depth() > 1 then return NEW; end if;

  select role::text into caller_role from public.profiles where id = auth.uid();
  if caller_role = 'admin_director' then
    if NEW.is_owner is distinct from OLD.is_owner then
      raise exception 'Only the Admin - Owner can transfer ownership';
    end if;
    if NEW.role is distinct from OLD.role and (was_guarded or is_guarded_now) then
      raise exception 'Only the Admin - Owner can change admin access for %', coalesce(NEW.full_name, NEW.email);
    end if;
  end if;

  -- Admin access (the director role included) changes hands only through the owner.
  if was_guarded and not is_guarded_now and not public.is_owner() then
    raise exception 'Only the Admin - Owner can remove admin access from %', coalesce(OLD.full_name, OLD.email);
  end if;
  if is_guarded_now and not was_guarded and not public.is_owner() then
    raise exception 'Only the Admin - Owner can grant admin access to %', coalesce(NEW.full_name, NEW.email);
  end if;
  -- Between a director and a full admin, either way: the owner only.
  if NEW.role is distinct from OLD.role and (OLD.role::text = 'admin_director' or NEW.role::text = 'admin_director') and not public.is_owner() then
    raise exception 'Only the Admin - Owner can change a Director of Inside Sales';
  end if;

  -- Ownership transfer: owner sets is_owner on another ADMIN; the previous owner drops back to a plain admin.
  if NEW.is_owner is distinct from OLD.is_owner then
    if not public.is_owner() and exists (select 1 from public.profiles where is_owner) then
      raise exception 'Only the Admin - Owner can transfer ownership';
    end if;
    if NEW.is_owner then
      if not is_admin_now then
        raise exception 'Ownership can only go to an Admin or Admin + Sales account';
      end if;
      update public.profiles set is_owner = false where is_owner and id <> NEW.id;
    elsif NEW.id = auth.uid() then
      raise exception 'Transfer ownership to another admin instead of removing it';
    end if;
  end if;

  -- The owner always stays a full admin.
  if NEW.is_owner and not is_admin_now then
    raise exception 'The Admin - Owner has to keep an admin role — transfer ownership first';
  end if;
  return NEW;
end;
$$;

drop trigger if exists profiles_role_guard on public.profiles;
create trigger profiles_role_guard
  before update of role, is_owner on public.profiles
  for each row execute function public.profiles_role_guard();

-- A director cannot invite someone in as an admin (the invite's role becomes the new profile's role).
create or replace function public.pending_invites_role_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  caller_role text;
begin
  if auth.uid() is null then return NEW; end if;
  select role::text into caller_role from public.profiles where id = auth.uid();
  if caller_role = 'admin_director' and NEW.role::text in ('admin', 'admin_rep', 'admin_director') then
    raise exception 'Only an Admin can invite an admin';
  end if;
  return NEW;
end;
$$;

drop trigger if exists pending_invites_role_guard on public.pending_invites;
create trigger pending_invites_role_guard
  before insert or update on public.pending_invites
  for each row execute function public.pending_invites_role_guard();

insert into public.schema_migrations (name) values ('20261210_admin_director_role.sql') on conflict do nothing;
