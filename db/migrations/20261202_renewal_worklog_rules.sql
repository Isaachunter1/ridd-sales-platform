-- ─────────────────────────────────────────────────────────────────────
-- Renewals worklog: who may delete, and who may set branch assignments (Dec 2 2026, per Isaac).
--
-- Until now any signed-in user could insert, update AND delete any row. Two things tighten:
--   1. DELETE is admins only. The app itself never deletes a worklog row (a card goes back to Eligible by an
--      update), so nothing in the app changes; this only closes the door on a stray or hostile delete.
--   2. The "reps by branch" rows (customer_id like 'b:<branch>', added Dec 1) can be written only by admins and
--      Office Staff / Loyalty team leads, the same people the Loyalty tab shows "Assign reps" to. Before this,
--      the limit was only in the page.
-- Ordinary call-log rows and the Customer Health rows ('h:…') stay writable by any signed-in user, as before:
-- the board is worked by office and loyalty reps, and by anyone given the Loyalty tab through permissions.
-- Reading is unchanged. Re-runnable.
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.is_office_lead_or_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('admin', 'admin_rep', 'rep_office_lead', 'rep_loyalty_lead')
  );
$$;

drop policy if exists "renewal worklog write"  on public.renewal_worklog;
drop policy if exists "renewal worklog update" on public.renewal_worklog;
drop policy if exists "renewal worklog delete" on public.renewal_worklog;

create policy "renewal worklog write" on public.renewal_worklog
  for insert to authenticated
  with check (customer_id not like 'b:%' or public.is_office_lead_or_admin());

create policy "renewal worklog update" on public.renewal_worklog
  for update to authenticated
  using (customer_id not like 'b:%' or public.is_office_lead_or_admin())
  with check (customer_id not like 'b:%' or public.is_office_lead_or_admin());

create policy "renewal worklog delete" on public.renewal_worklog
  for delete to authenticated
  using (public.is_admin());

-- Verify (as a rep, in the app): logging a call on the Renewals board still saves.
-- Verify (SQL editor): select policyname, cmd from pg_policies where tablename = 'renewal_worklog' order by 1;
insert into public.schema_migrations (name) values ('20261202_renewal_worklog_rules.sql') on conflict do nothing;
