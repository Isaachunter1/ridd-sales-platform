-- 20261211_admin_config.sql
--
-- Why (Dec 11 2026, per Isaac: "pay settings and indicator config should be admin only", then "just fix what you need to"):
-- public.indicator_config is one row that every signed-in user can read, because the competition boards need its
-- teams, rosters and competition setup. But the Marketing and Spend pages save into that same row
-- (competitions -> extras -> marketing): spend by channel and office, rep wages by person, QuickBooks vendor rules and
-- allocations, the media plan, the content calendar, goals. Any signed-in rep could read all of it from the browser.
-- The config history table (a copy of the row on every save) is readable by every signed-in user too.
--
-- What this does:
--   1. Makes public.admin_config (one row) for the marketing block, readable and writable only by Admin and
--      Admin - Owner (roles admin, admin_rep). Not the Director of Inside Sales, not Developer, not any rep role.
--   2. Keeps a history of that row (admin_config_history): the last 30 saves plus the last save of each day for 120 days.
--   3. COPIES the marketing block out of indicator_config into admin_config, and the marketing block of every stored
--      history snapshot into admin_config_history. Nothing is deleted before its copy exists.
--   4. Removes the marketing block from indicator_config and from the history snapshots, and adds a trigger that
--      keeps it out of indicator_config from now on.
--   5. Limits the config history to admins (it was every signed-in user).
--
-- ORDER MATTERS: deploy the app build that contains "Marketing vault" (app/src/indicators/config-sync.js) FIRST and
-- let admins' tabs reload onto it. That build works before and after this file. An older tab left open after this
-- file is run would show an empty Marketing page and could not save marketing changes until it reloads.
--
-- pay_settings is NOT changed here: each rep's pay stub is worked out in their own browser from those rules, so
-- closing it to reps would break the Commissions page. That needs a decision first.
--
-- Re-runnable. Run in the Supabase SQL editor. UNDO is at the bottom.

create or replace function public.is_full_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role::text in ('admin', 'admin_rep'));
$$;
grant execute on function public.is_full_admin() to authenticated;

create table if not exists public.admin_config (
  id         int primary key default 1,
  marketing  jsonb not null default '{}'::jsonb,
  rev        int not null default 0,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  constraint admin_config_single_row check (id = 1)
);
alter table public.admin_config enable row level security;
drop policy if exists "admin_config: full admins read"   on public.admin_config;
drop policy if exists "admin_config: full admins insert" on public.admin_config;
drop policy if exists "admin_config: full admins update" on public.admin_config;
create policy "admin_config: full admins read"   on public.admin_config for select to authenticated using (public.is_full_admin());
create policy "admin_config: full admins insert" on public.admin_config for insert to authenticated with check (public.is_full_admin());
create policy "admin_config: full admins update" on public.admin_config for update to authenticated using (public.is_full_admin()) with check (public.is_full_admin());
-- (no delete policy: the row is never deleted from the app)

create table if not exists public.admin_config_history (
  id         bigint generated always as identity primary key,
  saved_at   timestamptz not null default now(),
  updated_by uuid,
  marketing  jsonb not null
);
alter table public.admin_config_history enable row level security;
drop policy if exists "admin_config_history: full admins read" on public.admin_config_history;
create policy "admin_config_history: full admins read" on public.admin_config_history for select to authenticated using (public.is_full_admin());
-- (no client write policy: only the trigger below inserts)

create or replace function public.capture_admin_config()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.marketing is not distinct from old.marketing then return new; end if;
  insert into public.admin_config_history (updated_by, marketing) values (new.updated_by, new.marketing);
  delete from public.admin_config_history h
  where h.id not in (select id from public.admin_config_history order by id desc limit 30)
    and h.id not in (
      select max(id) from public.admin_config_history
      where saved_at > now() - interval '120 days'
      group by (saved_at at time zone 'America/Denver')::date);
  return new;
end $$;
drop trigger if exists trg_capture_admin_config on public.admin_config;
create trigger trg_capture_admin_config after insert or update on public.admin_config
  for each row execute function public.capture_admin_config();

-- 3a. Copy the live marketing block. Never overwrites a vault that already holds something (re-runs, or an admin
--     already saving to it).
insert into public.admin_config (id, marketing, rev, updated_by)
select 1, c.competitions #> '{extras,marketing}', 1, c.updated_by
from public.indicator_config c
where c.id = 1 and jsonb_typeof(c.competitions #> '{extras,marketing}') = 'object'
on conflict (id) do update set marketing = excluded.marketing, rev = public.admin_config.rev + 1
  where public.admin_config.marketing = '{}'::jsonb;

-- 3b. Copy the marketing block of each stored config snapshot, so earlier versions are still there for an admin.
insert into public.admin_config_history (saved_at, updated_by, marketing)
select h.saved_at, h.updated_by, h.config #> '{competitions,extras,marketing}'
from public.indicator_config_history h
where jsonb_typeof(h.config #> '{competitions,extras,marketing}') = 'object'
order by h.id;

-- 4a. Take it out of the shared row, only once the vault holds it.
update public.indicator_config
set competitions = competitions #- '{extras,marketing}'
where id = 1 and competitions #> '{extras,marketing}' is not null
  and exists (select 1 from public.admin_config a where a.id = 1 and a.marketing <> '{}'::jsonb);

-- 4b. And out of the stored snapshots (copied in 3b).
update public.indicator_config_history
set config = config #- '{competitions,extras,marketing}'
where config #> '{competitions,extras,marketing}' is not null
  and exists (select 1 from public.admin_config a where a.id = 1 and a.marketing <> '{}'::jsonb);

-- 4c. Keep it out: an old tab, or anything else, that sends a marketing block with the shared config has it dropped.
create or replace function public.indicator_config_strip_marketing()
returns trigger language plpgsql as $$
begin
  if new.competitions is not null and new.competitions #> '{extras,marketing}' is not null then
    new.competitions := new.competitions #- '{extras,marketing}';
  end if;
  return new;
end $$;
drop trigger if exists trg_indicator_config_strip_marketing on public.indicator_config;
create trigger trg_indicator_config_strip_marketing before insert or update on public.indicator_config
  for each row execute function public.indicator_config_strip_marketing();

-- 5. Config history: admins only (the Rosters → History → Restore screen is an admin screen).
drop policy if exists "config history readable by authenticated" on public.indicator_config_history;
drop policy if exists "config history: admins read" on public.indicator_config_history;
create policy "config history: admins read" on public.indicator_config_history for select to authenticated using (public.is_admin());

-- Verify 1: the vault holds the marketing block (expect a list of keys such as spend, settings, channels, repWages).
--   select rev, updated_at, (select array_agg(k) from jsonb_object_keys(marketing) k) as keys from public.admin_config;
-- Verify 2: the shared row no longer has it (expect true, then 0).
--   select competitions #> '{extras,marketing}' is null as gone from public.indicator_config where id = 1;
--   select count(*) from public.indicator_config_history where config #> '{competitions,extras,marketing}' is not null;
-- Verify 3 (in the app, as an admin): Marketing and Spend pages show the same numbers as before; change one small
--   thing, reload, and it is still there. As a rep: competitions and the dashboard load as before.

-- UNDO (puts marketing back in the shared row and lets it ride there again, as before this file):
--   drop trigger if exists trg_indicator_config_strip_marketing on public.indicator_config;
--   update public.indicator_config c set competitions = jsonb_set(c.competitions, '{extras,marketing}', a.marketing, true)
--     from public.admin_config a where c.id = 1 and a.id = 1;
--   alter table public.admin_config rename to admin_config_retired;   -- the app finds no vault and goes back to the shared row
--   (admins reload their tabs afterwards)
