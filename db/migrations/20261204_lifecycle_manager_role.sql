-- 20261204_lifecycle_manager_role.sql — re-runnable. Paste into the Supabase SQL editor.
-- Lifecycle Manager (per Isaac, Dec 4 2026): a Loyalty position. In the app it opens the Sales tab and Reporting →
-- Retention (and nothing else in Reporting); what it sees is set in the app (Settings → Permissions → Office Staff -
-- Lifecycle Manager). On the database it is an ordinary signed-in user, NOT an admin, so every admin-only table and
-- policy (pay settings, commission results, integrations, QuickBooks) stays closed to it.
-- This only adds the value to the role list so a user can be given it. Run it BEFORE assigning the role to anyone:
-- until then, saving a user as Lifecycle Manager fails with "invalid input value for enum user_role".
alter type public.user_role add value if not exists 'lifecycle_manager';
insert into public.schema_migrations (name) values ('20261204_lifecycle_manager_role.sql') on conflict do nothing;
