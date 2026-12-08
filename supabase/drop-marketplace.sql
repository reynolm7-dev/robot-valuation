-- One-off: removes the used-robot marketplace from the live Supabase project (the marketplace was dropped on
-- 7 December 2026). Run once in the Supabase dashboard: SQL Editor -> New query -> paste this file -> Run.
-- Safe to re-run.
--
-- It deletes the tables listings, saved_robots, requests and leads, every row in them (including the test lead
-- alert-test@example.com), their security rules and the email triggers on them, and the old alert function.
-- Want a copy first? Table Editor -> each table -> Export to CSV.
--
-- It keeps: profiles and staff accounts, the monitoring tables (monitor.sql), and the Resend key and alert address
-- in Vault, which the robot alerts (STA-64) will reuse.

begin;
drop table if exists public.requests, public.leads, public.saved_robots, public.listings cascade;
drop function if exists public.alert_new_row();
commit;

-- Then run schema.sql again: it switches profile roles from buyer, seller and lender to factory and integrator.

-- What's left: should list only monitor_sites, monitor_uploads and profiles.
select tablename from pg_tables where schemaname = 'public' order by tablename;
