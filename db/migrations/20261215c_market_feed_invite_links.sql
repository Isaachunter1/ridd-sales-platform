-- ============================================================================
-- market_feed: each partner's invite URL, for whyridd.com
-- Per Cam (relayed by Isaac, Dec 15 2026): "expose each manager's invite URL so
-- whyridd.com can show a Copy invite link button on their profile. Same link as
-- yours, not a copy we store."
--
-- Run in Supabase -> SQL editor AFTER 20261215b_manager_invite_links.sql.
-- NOT RUN by Claude. Re-runnable.
--
-- What changes: one read-only view, market_feed.manager_invite_links. It shows
-- only links that are switched on, for active Sales Rep - Partner accounts.
-- manager_id is the same id as market_feed.reps.id.
-- Note: the URL is a sign-up key. Anything that can read this view can sign
-- people up to that partner's team.
--
-- UNDO:  drop view if exists market_feed.manager_invite_links;
-- ============================================================================

create or replace view market_feed.manager_invite_links as
  select l.manager_id, l.team,
         'https://riddsalesapp.netlify.app/?join=' || l.token as invite_url,
         l.created_at
  from public.manager_invite_links l
  join public.profiles p on p.id = l.manager_id
  where l.active and p.is_active is not false and p.role::text = 'rep_partner';

grant select on market_feed.manager_invite_links to market_ro;

-- CHECK (read only): expect has_select = true.
select has_table_privilege('market_ro', 'market_feed.manager_invite_links', 'select') as has_select;
