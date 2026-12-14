-- ============================================================================
-- One RIDDCOIN ledger: a narrow write path for whyridd.com (riddmade)
-- Per Isaac, Dec 14 2026, from Cam's "isaac-one-ledger.md": public.riddcoin_ledger
-- is the only ledger. whyridd.com stops writing its own rows and calls ONE
-- function here; the row comes back to it through the market_feed mirror.
--
-- Run once in Supabase → SQL editor. NOT RUN by Claude. Nothing existing is
-- changed: two nullable columns, one index, one function, one login, and two
-- columns added to the end of a view.
--
-- Where this differs from Cam's draft, and why:
--   1. The function lives in market_feed, not public. Supabase exposes every
--      function in public to the app's API and grants EXECUTE on new ones to
--      signed-in users by default, so a function that mints coin does not
--      belong there. Call it as market_feed.riddmade_grant(...).
--   2. The ledger column is user_id (the view renames it rep_id) and the rep
--      check reads public.profiles (there is no public.reps table).
--   3. kind must be one of grant / deduct / spend / refund (a CHECK on the
--      table). It is set from the source_key: 'order:…' → spend,
--      'refund:…' → refund, anything else → grant when positive, deduct when
--      negative. Cam's 'payout' would have been rejected by the table.
--   4. A spend ('order:…') is refused when the rep's balance in THIS ledger
--      is short (error 'insufficient balance'). whyridd.com checks the balance
--      on a copy that can be five minutes old; this is the real check.
--   5. A reason may not start with 'Spin: ' (the app lets a rep sell back
--      spend rows whose reason starts that way).
-- ============================================================================

alter table public.riddcoin_ledger
  add column if not exists source     text,
  add column if not exists source_key text;

-- One key, one row, forever. A retry gets the first row back.
create unique index if not exists riddcoin_ledger_source_key_idx
  on public.riddcoin_ledger (source, source_key)
  where source_key is not null;

create or replace function market_feed.riddmade_grant(
  p_rep        uuid,
  p_delta      integer,
  p_reason     text,
  p_source_key text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id      uuid;
  v_kind    text;
  v_balance bigint;
begin
  if p_delta is null or p_delta = 0 then raise exception 'delta must not be zero'; end if;
  if abs(p_delta) > 10000000 then raise exception 'delta out of range: %', p_delta; end if;
  if p_source_key is null or length(p_source_key) not between 8 and 200 then raise exception 'source_key required (8 to 200 characters)'; end if;
  if p_reason is null or length(btrim(p_reason)) = 0 then raise exception 'reason required'; end if;
  if btrim(p_reason) ilike 'Spin: %' then raise exception 'reason may not start with "Spin: "'; end if;
  if not exists (select 1 from public.profiles p where p.id = p_rep) then raise exception 'unknown rep %', p_rep; end if;

  -- Already written? Hand back the same row, never a second one.
  select id into v_id from public.riddcoin_ledger where source = 'riddmade' and source_key = p_source_key;
  if v_id is not null then return v_id; end if;

  v_kind := case
    when p_source_key like 'order:%'  then 'spend'
    when p_source_key like 'refund:%' then 'refund'
    when p_delta > 0 then 'grant' else 'deduct' end;
  if v_kind = 'spend'  and p_delta > 0 then raise exception 'an order must be a negative delta'; end if;
  if v_kind = 'refund' and p_delta < 0 then raise exception 'a refund must be a positive delta'; end if;

  -- A purchase cannot overdraw. One rep's writes are taken one at a time so two
  -- checkouts cannot both pass the check.
  if v_kind = 'spend' then
    perform pg_advisory_xact_lock(hashtext('riddcoin:' || p_rep::text));
    select coalesce(sum(delta), 0) into v_balance from public.riddcoin_ledger where user_id = p_rep;
    if v_balance + p_delta < 0 then raise exception 'insufficient balance: has %, needs %', v_balance, -p_delta; end if;
  end if;

  insert into public.riddcoin_ledger (user_id, delta, kind, reason, source, source_key)
  values (p_rep, p_delta, v_kind, left(btrim(p_reason), 500), 'riddmade', p_source_key)
  returning id into v_id;
  return v_id;
exception when unique_violation then
  select id into v_id from public.riddcoin_ledger where source = 'riddmade' and source_key = p_source_key;
  return v_id;
end $$;

-- Nobody may call it except the login below.
revoke all on function market_feed.riddmade_grant(uuid, integer, text, text) from public, anon, authenticated;

-- The mirror can tell its own rows apart (two columns added at the END of the view; the first seven are unchanged).
create or replace view market_feed.riddcoin_ledger as
  select id, user_id as rep_id, delta, kind, reason, item_id, created_at, source, source_key
  from public.riddcoin_ledger;

-- ── The write login: can call that one function and nothing else ───────────
-- Created with NO password, so it cannot sign in until Isaac sets one (step B).
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'market_rw') then
    create role market_rw login nosuperuser nocreatedb nocreaterole noinherit;
  end if;
end $$;
grant connect on database postgres to market_rw;
revoke all on schema public from market_rw;
revoke all on all tables in schema public from market_rw;
grant usage on schema market_feed to market_rw;
revoke all on all tables in schema market_feed from market_rw;   -- it writes; market_ro reads
grant execute on function market_feed.riddmade_grant(uuid, integer, text, text) to market_rw;

-- ── B. Set the password yourself, in the SQL editor, never in chat or git ──
--   alter role market_rw password '<long random string>';
-- Then put  postgresql://market_rw:<password>@<session pooler host>:5432/postgres?sslmode=require
-- into Vercel → riddmade → MARKET_FEED_WRITE_URL (Production), or hand it to Cam out of band.

-- ── C. Checks (run after) ──────────────────────────────────────────────────
--   select has_function_privilege('authenticated', 'market_feed.riddmade_grant(uuid,integer,text,text)', 'execute');  -- false
--   select has_function_privilege('anon',          'market_feed.riddmade_grant(uuid,integer,text,text)', 'execute');  -- false
--   select has_function_privilege('market_rw',     'market_feed.riddmade_grant(uuid,integer,text,text)', 'execute');  -- true
--   select has_table_privilege('market_rw', 'public.riddcoin_ledger', 'select');                                      -- false
--   select has_table_privilege('market_rw', 'market_feed.riddcoin_ledger', 'select');                                 -- false

-- ── UNDO ───────────────────────────────────────────────────────────────────
--   drop function if exists market_feed.riddmade_grant(uuid, integer, text, text);
--   drop owned by market_rw; drop role market_rw;
--   create or replace view ... cannot drop columns: drop view market_feed.riddcoin_ledger; then re-run its
--     definition from 20260915_market_feed.sql and  grant select on market_feed.riddcoin_ledger to market_ro;
--   drop index if exists public.riddcoin_ledger_source_key_idx;
--   alter table public.riddcoin_ledger drop column if exists source, drop column if exists source_key;
--   (Rows whyridd.com has written stay in the ledger unless you delete them: they are real coin movements.)
