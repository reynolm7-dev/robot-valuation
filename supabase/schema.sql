-- Halberd backend: tables, row-level security and account functions for Supabase.
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste this file -> Run. Safe to re-run.
--
-- Security model
--   * Passwords and sign-in are handled by Supabase Auth (bcrypt-hashed passwords; nothing stored by this site).
--   * All traffic is HTTPS; Supabase encrypts the database and backups at rest (AES-256).
--   * Row-level security (RLS) is on for every table. The public "anon" key can read nothing here; once signed in,
--     a user can read and change only their own profile.
--   * Staff (profiles.is_staff = true, set by you in the dashboard) can read every profile and the monitoring data
--     (monitor.sql).
--     Users can never set is_staff themselves: only named profile columns are updatable.
--   * Never put the "service_role" key in the website. It bypasses RLS.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------- Profiles: one per account ----------
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text check (char_length(full_name) <= 120),
  company     text check (char_length(company) <= 160),
  country     text check (char_length(country) <= 60),
  role        text not null default 'factory' check (role in ('factory', 'integrator')),
  is_staff    boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Roles were buyer, seller or lender while Halberd was a marketplace (until 7 Dec 2026). Move older projects over.
alter table public.profiles drop constraint if exists profiles_role_check;
update public.profiles set role = 'factory' where role not in ('factory', 'integrator');
alter table public.profiles alter column role set default 'factory';
alter table public.profiles add constraint profiles_role_check check (role in ('factory', 'integrator'));

-- Staff check used by the policies below. security definer so it can read is_staff without recursing into RLS.
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.is_staff from public.profiles p where p.id = auth.uid()), false);
$$;

-- Create a profile when someone signs up, from the details on the sign-up form.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, company, country, role)
  values (
    new.id,
    left(new.raw_user_meta_data ->> 'full_name', 120),
    left(new.raw_user_meta_data ->> 'company', 160),
    left(new.raw_user_meta_data ->> 'country', 60),
    case when new.raw_user_meta_data ->> 'role' in ('factory', 'integrator') then new.raw_user_meta_data ->> 'role' else 'factory' end
  )
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create or replace function public.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();

-- ---------- Row-level security ----------
alter table public.profiles enable row level security;

-- Table privileges: start from nothing, then grant only what each role needs. RLS then limits which rows.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (full_name, company, country, role) on public.profiles to authenticated;

drop policy if exists "profiles: read own" on public.profiles;
create policy "profiles: read own" on public.profiles for select to authenticated using (id = auth.uid() or public.is_staff());
drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: update own" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- ---------- Delete my account (GDPR right to erasure) ----------
-- Removes the sign-in and the profile.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;   -- trigger only
revoke all on function public.is_staff() from public;
grant execute on function public.is_staff() to anon, authenticated;
