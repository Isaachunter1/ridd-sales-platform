-- 20261212_profiles_self_update_guard.sql — re-runnable. Paste into the Supabase SQL editor.
--
-- Why (found in the Dec 12 build review): "profiles: self update" (20260429_schema.sql) lets every signed-in user
-- update their OWN profile row with no column limit, and profiles_role_guard only blocks moves into or out of the
-- admin roles. So from the browser console any rep could, today:
--   · set role = 'auditor' / 'developer' / 'rep_team_lead' / 'rep_partner' (wider reads and writes, approve own sales),
--   · raise their own pay: other_pay_amount, loyalty_pay_amount, upfront_commission_rate, pay_overrides …,
--   · point fieldroutes_employee_id at another rep (the sync then credits that rep's sales to them).
-- The app never needs a non-admin to write anything on their own row except the photo; Slack ID and goals go
-- through SECURITY DEFINER functions (set_my_slack, set_my_goal, set_rep_goals), which this guard lets through.
--
-- Rule: a direct write from the browser (PostgREST runs it as role 'authenticated') by a non-admin may only change
-- the columns in `allowed`. Admin writes, server jobs (service role) and SECURITY DEFINER functions are unchanged.
-- New columns are protected by default (the check compares the whole row minus the allowed list).

create or replace function public.profiles_self_update_guard()
-- SECURITY INVOKER on purpose: current_user must be the caller's role ('authenticated' for a browser write, the
-- function owner inside set_my_slack and the other definer functions). A definer trigger would always see its owner.
returns trigger language plpgsql security invoker set search_path = public as $$
declare
  allowed text[] := array['avatar_url', 'last_login_at', 'updated_at'];
begin
  -- Service role, SQL editor and SECURITY DEFINER functions run as another role: leave them alone.
  if current_user not in ('authenticated', 'anon') then return NEW; end if;
  if public.is_admin() then return NEW; end if;
  if (to_jsonb(NEW) - allowed) is distinct from (to_jsonb(OLD) - allowed) then
    raise exception 'Only an admin can change this part of a profile';
  end if;
  return NEW;
end;
$$;

drop trigger if exists profiles_self_update_guard on public.profiles;
create trigger profiles_self_update_guard
  before update on public.profiles
  for each row execute function public.profiles_self_update_guard();

-- contract_types was the one table created without RLS (20260429_schema.sql). With Supabase's default grants that
-- means anyone holding the public key could edit it without signing in. Reads stay open to signed-in users (the app
-- loads it on boot, core/data-loaders.js); writes are admin only.
alter table public.contract_types enable row level security;
drop policy if exists "contract_types: read" on public.contract_types;
create policy "contract_types: read" on public.contract_types for select to authenticated using (true);
drop policy if exists "contract_types: admin write" on public.contract_types;
create policy "contract_types: admin write" on public.contract_types for all
  using (public.is_admin()) with check (public.is_admin());

-- Server cache keys (prefix:name — qbo:refresh_token, qbo:ledger, qbo:spend …) never belong in a browser.
-- netlify/lib/kv-store.js falls back to app_settings whenever its server_cache probe errors, even once, and
-- app_settings is readable by every signed-in user. Until that file is ported and made to fail closed, hide every
-- colon key from browser reads. The app reads no colon keys (checked Dec 12).
drop policy if exists "settings: server cache keys hidden" on public.app_settings;
create policy "settings: server cache keys hidden" on public.app_settings
  as restrictive for select to authenticated
  using (position(':' in key) = 0);

insert into public.schema_migrations (name) values ('20261212_profiles_self_update_guard.sql') on conflict do nothing;

-- After running, check (as yourself, in the SQL editor):
--   select key, updated_at from public.app_settings where position(':' in key) > 0;
--     → any qbo:* row here means the QuickBooks token sat in a table every user could read: delete the rows and
--       reconnect QuickBooks so the old refresh token stops working.
--   select rolname from pg_roles where rolname = 'market_ro';
--     → if it exists and its password was never changed from the placeholder in 20260915_market_feed.sql, run
--       alter role market_ro password '<a new long random password>';  (and give Cam the new one).
--
-- UNDO:
--   drop trigger if exists profiles_self_update_guard on public.profiles;
--   drop policy if exists "settings: server cache keys hidden" on public.app_settings;
--   alter table public.contract_types disable row level security;
