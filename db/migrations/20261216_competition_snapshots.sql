-- ─────────────────────────────────────────────────────────────────────────
-- COMPETITION SNAPSHOTS (per Isaac, Dec 16 2026)
--
-- Accounts change after a competition ends (cancel, upgrade, downgrade, upsell), so a result that is recomputed
-- from live sales drifts. Once a competition's end date plus its service window has passed, its result is written
-- here once and never changes: final standings, per-rep results, payouts, and the exact sales that were counted.
--
--   · One row per competition (competition_key is unique).  A frozen row cannot be updated or deleted.
--   · Anyone signed in can read; only an admin can write, and only an insert.
--   · Corrections are a NEW row with supersedes pointing at the one it corrects, so the first record is kept.
--
-- Re-runnable. Nothing existing is changed. Isaac reviews and runs this file.
-- ─────────────────────────────────────────────────────────────────────────

create table if not exists public.competition_snapshots (
  id               uuid primary key default gen_random_uuid(),
  competition_key  text not null,                 -- e.g. 'nrla:2026', 'koth:2026-11', 'nobaddays:2026-12'
  competition_name text not null,
  period_start     date,
  period_end       date not null,                 -- the competition's end date
  service_window_days integer not null default 0, -- days after the end that accounts had to be serviced
  frozen_at        timestamptz not null default now(),
  frozen_by        uuid references public.profiles(id),
  standings        jsonb not null default '[]'::jsonb,   -- final standings and placements
  rep_results      jsonb not null default '{}'::jsonb,   -- per-rep totals
  payouts          jsonb not null default '[]'::jsonb,   -- payout math as paid
  counted_sales    jsonb not null default '[]'::jsonb,   -- the sales that counted: FieldRoutes ids, value, status at freeze
  rules            jsonb not null default '{}'::jsonb,   -- the rules and thresholds used
  supersedes       uuid references public.competition_snapshots(id),
  note             text
);

-- one live record per competition: a correction must name the row it replaces
create unique index if not exists competition_snapshots_one_current
  on public.competition_snapshots (competition_key) where supersedes is null;

alter table public.competition_snapshots enable row level security;

drop policy if exists "competition_snapshots readable" on public.competition_snapshots;
create policy "competition_snapshots readable" on public.competition_snapshots
  for select to authenticated using (true);

drop policy if exists "competition_snapshots admin insert" on public.competition_snapshots;
create policy "competition_snapshots admin insert" on public.competition_snapshots
  for insert to authenticated with check (public.is_admin());

-- no update or delete policy, and a trigger as a second lock (service role included)
create or replace function public.competition_snapshots_locked() returns trigger
language plpgsql as $$
begin
  raise exception 'competition_snapshots rows are frozen: add a correction row with supersedes instead';
end $$;

drop trigger if exists competition_snapshots_no_change on public.competition_snapshots;
create trigger competition_snapshots_no_change
  before update or delete on public.competition_snapshots
  for each row execute function public.competition_snapshots_locked();

-- Check after running:
--   select count(*) from public.competition_snapshots;   -- 0 until the app starts freezing
