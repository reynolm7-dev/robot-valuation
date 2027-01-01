-- The way back from keeping part prices, monthly costs, leases and robot plans to owners and managers (team.sql, monitor_sees_costs): every member
-- reads them again. No record is changed. It runs whole or not at all. Safe to re-run; team.sql can be run again after it.
begin;
drop trigger if exists monitor_keep_costs on public.monitor_records;
drop trigger if exists monitor_keep_costs_gone on public.monitor_records;
drop function if exists public.monitor_keep_costs();
drop function if exists public.monitor_sees_costs(uuid);
commit;
