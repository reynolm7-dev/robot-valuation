-- Security tests for schema.sql. Each block raises an error if a rule doesn't hold.
\set ON_ERROR_STOP on
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set S '''cccccccc-0000-0000-0000-000000000003'''
-- Sign-ups (as Supabase Auth would do them)
insert into auth.users (id, email, raw_user_meta_data) values
  (:A, 'a@example.com', '{"full_name":"Ann Buyer","company":"A Ltd","country":"Ireland","role":"buyer"}'),
  (:B, 'b@example.com', '{"full_name":"Bob","role":"admin"}'),
  (:S, 's@example.com', '{}');
update public.profiles set is_staff = true where id = :S;
insert into public.listings (id, data, published) values ('EX-0001', '{"make":"UR"}', true), ('AS-0002', '{"make":"draft"}', false);

-- 1. Sign-up creates a profile; an unknown role becomes 'buyer'
do $$ begin
  assert (select full_name from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001') = 'Ann Buyer', 'profile from sign-up';
  assert (select role from public.profiles where id = 'bbbbbbbb-0000-0000-0000-000000000002') = 'buyer', 'bad role defaults to buyer';
end $$;

-- 2. Visitors (anon): see published listings only; can send requests and leads; can read nothing back
set role anon; select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  assert (select count(*) from public.listings) = 1, 'anon sees only published listings';
end $$;
insert into public.requests (ref, kind, listing_id, robot, payment, name, company, email, country)
  values ('ORD-20261203-AB12', 'order', 'EX-0001', 'UR5e', 'full', 'Guest', 'G Ltd', 'g@example.com', 'Ireland');
insert into public.leads (kind, email, details) values ('want', 'g@example.com', '{"model":"UR10e"}');
do $$ begin
  begin perform 1 from public.requests; raise exception 'anon could read requests'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.profiles; raise exception 'anon could read profiles'; exception when insufficient_privilege then null; end;
  begin insert into public.requests (ref, kind, robot, payment, name, company, email, country, status)
          values ('ORD-20261203-ZZ99', 'order', 'x', 'full', 'n', 'c', 'n@example.com', 'IE', 'sold');
        raise exception 'anon set a status'; exception when insufficient_privilege then null; end;
  begin insert into public.requests (ref, kind, robot, payment, name, company, email, country)
          values ('ORD-20261203-ZZ98', 'order', 'x', 'full', 'n', 'c', 'not-an-email', 'IE');
        raise exception 'bad email accepted'; exception when check_violation then null; end;
  begin insert into public.requests (ref, kind, robot, payment, name, company, email, country, user_id)
          values ('ORD-20261203-ZZ97', 'order', 'x', 'full', 'n', 'c', 'n@example.com', 'IE', 'aaaaaaaa-0000-0000-0000-000000000001');
        raise exception 'anon linked a request to someone else'; exception when insufficient_privilege then null; end;
  begin perform public.delete_my_account(); raise exception 'anon could call delete'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- 3. Signed-in user A: own profile only; cannot make themselves staff; own saved robots and requests only
set role authenticated; select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false);
insert into public.saved_robots (listing_id) values ('EX-0001');
insert into public.requests (ref, kind, listing_id, robot, payment, name, company, email, country)
  values ('ORD-20261203-AA01', 'order', 'EX-0001', 'UR5e', 'monthly', 'Ann', 'A Ltd', 'a@example.com', 'Ireland');
update public.profiles set company = 'A Robotics Ltd' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
do $$ begin
  assert (select count(*) from public.profiles) = 1, 'user sees only own profile';
  assert (select company from public.profiles) = 'A Robotics Ltd', 'user can update own profile';
  assert (select count(*) from public.requests) = 1, 'user sees only own requests (not the guest one)';
  assert (select user_id from public.requests) = 'aaaaaaaa-0000-0000-0000-000000000001', 'request linked to user by default';
  assert (select count(*) from public.listings) = 1, 'user sees only published listings';
  begin update public.profiles set is_staff = true; raise exception 'user made themselves staff'; exception when insufficient_privilege then null; end;
  begin update public.requests set status = 'sold'; exception when insufficient_privilege then null; end;
  assert (select status from public.requests) = 'new', 'user cannot change request status';
  begin insert into public.listings (id, data) values ('AS-0009', '{}'); raise exception 'user created a listing'; exception when insufficient_privilege then null; end;
  begin insert into public.saved_robots (user_id, listing_id) values ('bbbbbbbb-0000-0000-0000-000000000002', 'EX-0001'); raise exception 'saved for someone else'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- 4. User B sees none of A's data
set role authenticated; select set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-0000-0000-000000000002', false);
do $$ begin
  assert (select count(*) from public.saved_robots) = 0, 'B cannot see A saved robots';
  assert (select count(*) from public.requests) = 0, 'B cannot see A requests';
  assert (select count(*) from public.leads) = 0, 'B cannot see leads';
  assert (select count(*) from public.profiles) = 1, 'B sees only own profile';
end $$;
delete from public.saved_robots; -- affects nothing of A's
reset role;
do $$ begin assert (select count(*) from public.saved_robots) = 1, 'B could not delete A saved robot'; end $$;

-- 5. Staff: see all requests, leads and drafts; can update status
set role authenticated; select set_config('request.jwt.claim.sub', 'cccccccc-0000-0000-0000-000000000003', false);
update public.requests set status = 'confirmed' where ref = 'ORD-20261203-AA01';
do $$ begin
  assert (select count(*) from public.requests) = 2, 'staff sees all requests';
  assert (select count(*) from public.leads) = 1, 'staff sees leads';
  assert (select count(*) from public.listings) = 2, 'staff sees draft listings';
  assert (select status from public.requests where ref = 'ORD-20261203-AA01') = 'confirmed', 'staff updated status';
end $$;
reset role;

-- 6. A deletes their account: sign-in, profile and saved robots go; the request stays, unlinked
set role authenticated; select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false);
select public.delete_my_account();
reset role;
do $$ begin
  assert not exists (select 1 from auth.users where id = 'aaaaaaaa-0000-0000-0000-000000000001'), 'user deleted';
  assert not exists (select 1 from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001'), 'profile deleted';
  assert (select count(*) from public.saved_robots) = 0, 'saved robots deleted';
  assert (select user_id from public.requests where ref = 'ORD-20261203-AA01') is null, 'request kept, unlinked';
end $$;
\echo ALL RLS TESTS PASSED
