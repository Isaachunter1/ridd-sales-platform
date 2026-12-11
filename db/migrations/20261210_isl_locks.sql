-- 20261210_isl_locks.sql
--
-- Why (Dec 10 2026, per Isaac: "allow for TLs to lock a position on a rep"): in the Inside Sales League a team lead
-- or an admin can lock a rep, in the division they are in ("here") or in the Premier League ("premier"). A locked rep
-- is not promoted or relegated. Team leads cannot write the shared config (indicator_config is admin-write), so the
-- locks live in app_settings under the key isl_locks, and this function is the only way a team lead writes them.
--
--   app_settings.isl_locks = { "reps": { "<rep name>": "here" | "premier" }, "updated_at": ..., "updated_by": ... }
--
-- Everyone signed in can already read app_settings ("settings: read all"). Nothing else in app_settings is opened up.
-- Run once in the Supabase SQL editor. Re-runnable.

create or replace function public.isl_set_lock(rep_name text, mode text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_role text;
  cur jsonb;
  reps jsonb;
begin
  -- SECURITY DEFINER bypasses RLS, so the role is checked here: admins and the Inside Sales team lead only.
  select role::text into caller_role from public.profiles where id = auth.uid();
  if caller_role is null or not (caller_role like 'admin%' or caller_role = 'rep_office_lead') then
    return jsonb_build_object('ok', false, 'error', 'team leads and admins only');
  end if;
  if rep_name is null or btrim(rep_name) = '' or length(rep_name) > 120 then
    return jsonb_build_object('ok', false, 'error', 'no rep named');
  end if;
  if mode is not null and mode not in ('here', 'premier') then
    return jsonb_build_object('ok', false, 'error', 'mode must be here, premier or null');
  end if;

  select value into cur from public.app_settings where key = 'isl_locks' for update;
  reps := case when jsonb_typeof(cur -> 'reps') = 'object' then cur -> 'reps' else '{}'::jsonb end;
  if mode is null then
    reps := reps - rep_name;
  else
    reps := reps || jsonb_build_object(rep_name, mode);
  end if;
  cur := jsonb_build_object('reps', reps, 'updated_at', now(), 'updated_by', auth.uid());

  insert into public.app_settings (key, value, updated_at) values ('isl_locks', cur, now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
  return jsonb_build_object('ok', true, 'value', cur);
end
$$;

revoke all on function public.isl_set_lock(text, text) from public;
grant execute on function public.isl_set_lock(text, text) to authenticated;

insert into public.schema_migrations (name) values ('20261210_isl_locks.sql') on conflict do nothing;
