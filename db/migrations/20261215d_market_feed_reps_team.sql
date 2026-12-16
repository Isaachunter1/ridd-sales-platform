-- ============================================================================
-- market_feed.reps: add each rep's team (last column "team")
-- Per Cam (relayed by Isaac, Dec 15 2026): "add each rep's team to the rep data
-- he shares with whyridd.com ... the checklist shows only that rep's team's chat."
--
-- Run in Supabase -> SQL editor. NOT RUN by Claude. Re-runnable.
--
-- Team = the team set in Manage Teams for this year (indicator_config.rep_teams,
-- matched on the rep's full name, this year first and then next year: this is the
-- backfill for accounts that predate join links, and it follows a rep who moves
-- teams), and, when there is none, the team of the invite link the rep actually
-- signed up through (manager_invite_signups.team, never the manager's own upline).
-- Null = no team yet. Office was null on every row because profiles.office_id is
-- never filled: it now falls back to the rep's FieldRoutes office (App Only reps
-- with no FieldRoutes account stay null). Same columns as before, "team" added at the end, so
-- nothing that reads market_feed.reps today changes.
--
-- If this errors with "cannot change name of view column", market_feed.reps was
-- changed after 20260915_market_feed.sql: send the error back, nothing is changed.
--
-- UNDO:  drop view market_feed.reps; then re-run the create view in 20260915_market_feed.sql
--        and: grant select on market_feed.reps to market_ro;
-- ============================================================================

create or replace view market_feed.reps as
  select p.id, p.full_name, p.email, p.role::text as role, p.rep_type::text as rep_type,
         p.office_id, coalesce(o.name, fe.office_name) as office, p.fieldroutes_employee_id,
         p.is_active,
         p.created_at,
         coalesce(t.team, s.team) as team
  from public.profiles p
  left join public.offices o on o.id = p.office_id
  left join public.manager_invite_signups s on s.profile_id = p.id
  left join lateral (   -- office: the Users screen's office when set (it is null for every account today), else the person's FieldRoutes office
    select f.office_name from public.fieldroutes_employees f
    where p.fieldroutes_employee_id is not null and f.employee_id::text = p.fieldroutes_employee_id::text and f.office_name is not null
    order by f.active desc nulls last limit 1
  ) fe on true
  left join lateral (
    select e.value as team
    from public.indicator_config c,
         jsonb_each(c.rep_teams::jsonb) y,
         jsonb_each_text(case when jsonb_typeof(y.value) = 'object' then y.value else '{}'::jsonb end) e
    where c.id = 1
      and y.key in (to_char(now(), 'YYYY'), to_char(now() + interval '1 year', 'YYYY'))
      and nullif(btrim(e.value), '') is not null
      -- Manage Teams keeps "Last, First"; the app account is "First Last": compare the words, ignoring commas, dots and order.
      and (select string_agg(w, ' ' order by w) from regexp_split_to_table(lower(regexp_replace(e.key, '[.,]', ' ', 'g')), '\s+') w where w <> '')
        = (select string_agg(w, ' ' order by w) from regexp_split_to_table(lower(regexp_replace(p.full_name, '[.,]', ' ', 'g')), '\s+') w where w <> '')
    order by y.key
    limit 1
  ) t on true;

grant select on market_feed.reps to market_ro;

-- CHECK (read only): reps with a team, and the ones without.
select count(*) filter (where team is not null) as with_team, count(*) filter (where team is null) as without_team
from market_feed.reps where is_active is not false;
