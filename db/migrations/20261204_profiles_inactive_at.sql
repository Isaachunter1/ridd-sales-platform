-- ─────────────────────────────────────────────────────────────────────
-- profiles.inactive_at: the day a user was marked inactive (Dec 4 2026, per Isaac).
--
-- Why: Scorecards keeps a rep on the table for every month BEFORE the month they went inactive and stops showing
-- them from that month on. Until now the app only knew that someone is inactive, not since when.
--
-- What this does:
--   1. Adds profiles.inactive_at (date, empty for everyone to start with).
--   2. A trigger stamps today's date when is_active goes to false, and clears it when the user is re-activated.
--      Nothing in the app has to send the date, and an edit made straight in Supabase is stamped the same way.
--   3. Adds the column to the profiles_roster view, so team leads (who read the roster view, not the full
--      profiles table) get it too. The view's other columns are unchanged.
--
-- What it does NOT do: it does not guess a date for users who are already inactive. Their inactive_at stays empty
-- and the app keeps showing them only in months where they have saved work. To give one of them a real date:
--   update public.profiles set inactive_at = '2026-11-15' where id = '<their id>';
-- Re-runnable.
-- ─────────────────────────────────────────────────────────────────────
alter table public.profiles add column if not exists inactive_at date;

create or replace function public.profiles_stamp_inactive_at() returns trigger
language plpgsql as $$
begin
  if new.is_active = false and old.is_active is distinct from false then
    new.inactive_at := coalesce(new.inactive_at, current_date);
  elsif new.is_active = true then
    new.inactive_at := null;
  end if;
  return new;
end $$;

drop trigger if exists profiles_stamp_inactive_at on public.profiles;
create trigger profiles_stamp_inactive_at before update on public.profiles
  for each row execute function public.profiles_stamp_inactive_at();

create or replace view public.profiles_roster as
  select id, full_name, initials, avatar_url, role, office_id, rep_type, is_active, created_at, inactive_at
  from public.profiles;
grant select on public.profiles_roster to authenticated;
insert into public.schema_migrations (name) values ('20261204_profiles_inactive_at.sql') on conflict do nothing;
