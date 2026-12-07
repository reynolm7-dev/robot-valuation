\set ON_ERROR_STOP 1
set client_min_messages = warning;
-- No secrets yet: requests are saved, nothing is sent.
set role anon;
insert into public.requests (ref, kind, robot, payment, name, company, email, country)
values ('ORD-20261207-AAAA', 'order', 'UR5e', 'full', 'Pat Test', 'Acme', 'pat@example.ie', 'Ireland');
reset role;
do $$ begin if (select count(*) from net.calls) <> 0 then raise exception 'sent without secrets'; end if; end $$;

insert into vault.decrypted_secrets values ('resend_api_key', 're_test'), ('alert_email', 'owner@example.com');
set role anon;
insert into public.requests (ref, kind, robot, payment, name, company, email, country)
values ('ORD-20261207-BBBB', 'order', 'FANUC M-20iA', 'monthly', 'Pat Test', 'Acme', 'pat@example.ie', 'Ireland');
insert into public.leads (kind, email, details) values ('sell', 'seller@example.ie', '{"ref":"SL-20261207-X1","make":"ABB","model":"IRB 1600","location":"Cork"}');
insert into public.leads (kind, email, details) values ('want', 'buyer@example.ie', '{"model":"UR10e","budget":"20000","country":"UK"}');
reset role;
do $$
declare c record; n int := 0;
begin
  for c in select * from net.calls loop
    n := n + 1;
    if c.url <> 'https://api.resend.com/emails' or c.headers->>'Authorization' <> 'Bearer re_test' then raise exception 'bad call %', c; end if;
    if c.body->'to'->>0 <> 'owner@example.com' then raise exception 'wrong recipient %', c.body; end if;
    if c.body::text ~ 'pat@example|seller@example|buyer@example|Pat Test' then raise exception 'customer details leaked: %', c.body; end if;
  end loop;
  if n <> 3 then raise exception 'expected 3 alerts, got %', n; end if;
  if not exists (select 1 from net.calls where body->>'subject' = 'New order ORD-20261207-BBBB: FANUC M-20iA') then raise exception 'order subject wrong: %', (select array_agg(body->>'subject') from net.calls); end if;
  if not exists (select 1 from net.calls where body->>'subject' = 'New lead (robot to sell): ABB IRB 1600') then raise exception 'sell subject wrong'; end if;
  if not exists (select 1 from net.calls where body->>'text' like '%UR10e%Budget: 20000%') then raise exception 'want text wrong'; end if;
end $$;

-- A broken sender never blocks a request.
create or replace function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
returns bigint language sql as $$ select 1 / 0 $$;
set role anon;
insert into public.requests (ref, kind, robot, payment, name, company, email, country)
values ('REQ-20261207-CCCC', 'source', 'KUKA KR 10', 'full', 'Pat Test', 'Acme', 'pat@example.ie', 'Ireland');
reset role;
do $$ begin if not exists (select 1 from public.requests where ref = 'REQ-20261207-CCCC') then raise exception 'request lost'; end if; end $$;
-- Nobody but the database can call the alert function directly.
set role anon;
do $$ begin perform public.alert_new_row(); raise exception 'anon could call it';
exception when insufficient_privilege or feature_not_supported or object_not_in_prerequisite_state then null; end $$;
reset role;
select 'alert tests passed' as result;
