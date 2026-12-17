-- ────────────────────────────────────────────────────────────────────────
-- Atomic payroll run (outside audit, Dec 17 2026; approved by Isaac).
-- Before: the app stamped sales as paid, then wrote pay_runs snapshots in later separate calls, so a failure in
-- between left accounts paid with no record. Now one function does every write in ONE transaction: if any step
-- fails (or an account was already paid by another run) nothing is written.
-- Changes no commission amount or rule — it only records the run the app already computed.
-- Safe to re-run. The app falls back to the old step-by-step path until this is applied.
-- ────────────────────────────────────────────────────────────────────────
create or replace function public.confirm_payroll_run(
  p_period_id    int,
  p_pay_year     int,
  p_period_label text,
  p_upfront      jsonb default '[]'::jsonb,   -- [{rep_id, sale_ids:[..], totals:{..}, inputs:{..}}]
  p_backend      jsonb default '[]'::jsonb,   -- same shape, one entry per rep
  p_one_time     bigint[] default '{}',       -- upfront sales with no backend: straight to History
  p_skipped      bigint[] default '{}'        -- Not Payable accounts the run went past
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_ids bigint[];
  v_n int;
  r jsonb;
  v_up int := 0;
  v_bk int := 0;
begin
  if not public.is_admin() then
    raise exception 'Only admins can run payroll';
  end if;

  -- Backend stamps (Locks graduate to History, Chargebacks to Archived).
  select coalesce(array_agg(x::bigint), '{}') into v_ids from jsonb_array_elements(p_backend) e, jsonb_array_elements_text(e -> 'sale_ids') x;
  if cardinality(v_ids) > 0 then
    update public.sales set backend_payroll_processed_at = v_now, backend_payroll_period_id = p_period_id
     where id = any(v_ids) and backend_payroll_processed_at is null;
    get diagnostics v_n = row_count;
    if v_n <> cardinality(v_ids) then
      raise exception 'Backend: % of % accounts were already paid by another run — nothing was written', cardinality(v_ids) - v_n, cardinality(v_ids);
    end if;
    v_bk := v_n;
  end if;

  -- Upfront stamps.
  select coalesce(array_agg(x::bigint), '{}') into v_ids from jsonb_array_elements(p_upfront) e, jsonb_array_elements_text(e -> 'sale_ids') x;
  if cardinality(v_ids) > 0 then
    update public.sales set staged_for_payroll = false, payroll_processed_at = v_now, payroll_period_id = p_period_id
     where id = any(v_ids) and payroll_processed_at is null;
    get diagnostics v_n = row_count;
    if v_n <> cardinality(v_ids) then
      raise exception 'Upfront: % of % accounts were already paid by another run — nothing was written', cardinality(v_ids) - v_n, cardinality(v_ids);
    end if;
    v_up := v_n;
  end if;

  if cardinality(p_one_time) > 0 then
    update public.sales set lock_status = 'lock', audit_2_at = v_now, backend_payroll_processed_at = v_now, backend_payroll_period_id = p_period_id
     where id = any(p_one_time) and payroll_processed_at = v_now;   -- only rows this run just paid
  end if;

  if cardinality(p_skipped) > 0 then
    update public.sales set payroll_skipped_at = v_now where id = any(p_skipped) and payroll_processed_at is null;
  end if;

  -- Snapshots, same transaction.
  for r in select * from jsonb_array_elements(p_upfront) loop
    insert into public.pay_runs (rep_id, pay_year, period_id, period_label, kind, totals, inputs, sale_ids, run_by, run_at)
    values ((r ->> 'rep_id')::uuid, p_pay_year, p_period_id, p_period_label, 'upfront', coalesce(r -> 'totals', '{}'), coalesce(r -> 'inputs', '{}'),
            array(select jsonb_array_elements_text(r -> 'sale_ids')::bigint), auth.uid(), v_now);
  end loop;
  for r in select * from jsonb_array_elements(p_backend) loop
    insert into public.pay_runs (rep_id, pay_year, period_id, period_label, kind, totals, inputs, sale_ids, run_by, run_at)
    values ((r ->> 'rep_id')::uuid, p_pay_year, p_period_id, p_period_label, 'backend', coalesce(r -> 'totals', '{}'), coalesce(r -> 'inputs', '{}'),
            array(select jsonb_array_elements_text(r -> 'sale_ids')::bigint), auth.uid(), v_now);
  end loop;

  return jsonb_build_object('upfront', v_up, 'backend', v_bk, 'run_at', v_now);
end;
$$;
revoke all on function public.confirm_payroll_run(int, int, text, jsonb, jsonb, bigint[], bigint[]) from public, anon;
grant execute on function public.confirm_payroll_run(int, int, text, jsonb, jsonb, bigint[], bigint[]) to authenticated;
