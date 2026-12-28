-- ============================================================================
-- Manager invite links
-- Per Isaac, Dec 15 2026: "Each manager, like Grayson, gets their own sign-up
-- link. Whoever signs up through it lands on that manager's team and is
-- approved right away."
--
-- Run in Supabase -> SQL editor AFTER 20261215_rep_app_only_role.sql (both
-- steps): sign-ups are created as rep_app_only. NOT RUN by Claude. Re-runnable.
--
-- What changes: two new tables. Nothing existing is altered.
--   manager_invite_links    one row per manager + team: the link's token,
--                           on/off, and the most sign-ups it will take.
--   manager_invite_signups  one row per person who signed up through a link,
--                           and whether the app has placed them on the team.
-- Who can touch them: admins (all); the Creative Director (links: all,
-- sign-ups: read); a manager can read their own links. Nobody else. The
-- sign-up function writes with the service key.
--
-- UNDO:
--   drop table if exists public.manager_invite_signups;
--   drop table if exists public.manager_invite_links;
-- ============================================================================

create table if not exists public.manager_invite_links (
  id          uuid primary key default gen_random_uuid(),
  token       text not null unique,
  manager_id  uuid not null references public.profiles(id) on delete cascade,
  team        text not null,
  active      boolean not null default true,
  max_signups integer not null default 100,
  created_at  timestamptz not null default now(),
  created_by  uuid references public.profiles(id) on delete set null,
  unique (manager_id, team)
);

create table if not exists public.manager_invite_signups (
  profile_id  uuid primary key references public.profiles(id) on delete cascade,
  link_id     uuid references public.manager_invite_links(id) on delete set null,
  manager_id  uuid references public.profiles(id) on delete set null,
  team        text not null,
  full_name   text not null,
  created_at  timestamptz not null default now(),
  applied_at  timestamptz,
  applied_by  uuid references public.profiles(id) on delete set null
);

alter table public.manager_invite_links   enable row level security;
alter table public.manager_invite_signups enable row level security;

drop policy if exists "invite_links: admin all" on public.manager_invite_links;
create policy "invite_links: admin all" on public.manager_invite_links
  for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "invite_links: user manager all" on public.manager_invite_links;
create policy "invite_links: user manager all" on public.manager_invite_links
  for all using (public.is_user_manager()) with check (public.is_user_manager());
drop policy if exists "invite_links: manager reads own" on public.manager_invite_links;
create policy "invite_links: manager reads own" on public.manager_invite_links
  for select using (manager_id = auth.uid());

drop policy if exists "invite_signups: admin all" on public.manager_invite_signups;
create policy "invite_signups: admin all" on public.manager_invite_signups
  for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "invite_signups: user manager read" on public.manager_invite_signups;
create policy "invite_signups: user manager read" on public.manager_invite_signups
  for select using (public.is_user_manager());

-- CHECK (read only): expect 2 rows, both with rowsecurity = true.
select tablename, rowsecurity from pg_tables
 where schemaname = 'public' and tablename in ('manager_invite_links', 'manager_invite_signups');
