-- Security tests for schema.sql. Each block raises an error if a rule doesn't hold.
\set ON_ERROR_STOP on
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set S '''cccccccc-0000-0000-0000-000000000003'''
-- Sign-ups (as Supabase Auth would do them)
insert into auth.users (id, email, raw_user_meta_data) values
  (:A, 'a@example.com', '{"full_name":"Ann","company":"A Ltd","country":"Ireland","role":"integrator"}'),
  (:B, 'b@example.com', '{"full_name":"Bob","role":"admin"}'),
  (:S, 's@example.com', '{}');
update public.profiles set is_staff = true where id = :S;

-- 1. Sign-up creates a profile; an unknown role falls back to the default
do $$ begin
  assert (select full_name from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001') = 'Ann', 'profile from sign-up';
  assert (select role from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001') = 'integrator', 'role from sign-up';
  assert (select role from public.profiles where id = 'bbbbbbbb-0000-0000-0000-000000000002') = 'factory', 'unknown role becomes factory';
end $$;

-- 2. Visitors (anon) read nothing
set role anon; select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  begin perform 1 from public.profiles; raise exception 'anon could read profiles'; exception when insufficient_privilege then null; end;
  begin perform public.delete_my_account(); raise exception 'anon could call delete'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- 3. Signed-in user A: own profile only; cannot make themselves staff
set role authenticated; select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false);
update public.profiles set company = 'A Robotics Ltd' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
do $$ begin
  assert (select count(*) from public.profiles) = 1, 'user sees only own profile';
  assert (select company from public.profiles) = 'A Robotics Ltd', 'user can update own profile';
  begin update public.profiles set is_staff = true; raise exception 'user made themselves staff'; exception when insufficient_privilege then null; end;
  begin update public.profiles set role = 'lender'; raise exception 'old role accepted'; exception when check_violation then null; end;
end $$;
reset role;

-- 4. User B cannot change A's profile
set role authenticated; select set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-0000-0000-000000000002', false);
update public.profiles set company = 'hacked' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
reset role;
do $$ begin assert (select company from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001') = 'A Robotics Ltd', 'B changed A profile'; end $$;

-- 5. Staff see every profile
set role authenticated; select set_config('request.jwt.claim.sub', 'cccccccc-0000-0000-0000-000000000003', false);
do $$ begin assert (select count(*) from public.profiles) = 3, 'staff sees all profiles'; end $$;
reset role;

-- 6. A deletes their account: sign-in and profile go
set role authenticated; select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false);
select public.delete_my_account();
reset role;
do $$ begin
  assert not exists (select 1 from auth.users where id = 'aaaaaaaa-0000-0000-0000-000000000001'), 'user deleted';
  assert not exists (select 1 from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001'), 'profile deleted';
end $$;
\echo ALL RLS TESTS PASSED
