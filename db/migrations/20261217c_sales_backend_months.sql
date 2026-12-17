-- ────────────────────────────────────────────────────────────────────────
-- BACKEND TERM (per Isaac, Dec 17 2026): the backend % follows the contract length the account has when it LOCKS, not only
-- the length it was sold on. 12 months pays 0%, 18 months 2%, 24 months 3%; a customer who signs 24 or 18 months and then
-- downgrades must be paid at the lower rate when the account locks (4 paid invoices).
--
-- sales.contract_months stays what the sale was PAID upfront on (the "Paid as X mo, FieldRoutes now Y mo" audit reads it).
-- sales.backend_months is the term the BACKEND is paid on, set by the staging sync only while an Office Staff account waits
-- on its lock, and only when FieldRoutes now shows a SHORTER real term than the one sold (both 12 months or more). Null = pay
-- the backend on contract_months, exactly as before. It stops updating once the account locks or is charged back.
--
-- Run once in the Supabase SQL editor BEFORE deploying the server change. Safe to re-run. Nothing existing is touched.
-- ────────────────────────────────────────────────────────────────────────
alter table public.sales add column if not exists backend_months integer;
comment on column public.sales.backend_months is 'Term (months) the backend % is paid on when it differs from contract_months: set by the staging sync while an Office Staff account is pending backend and FieldRoutes shows a shorter term. Null = use contract_months.';
