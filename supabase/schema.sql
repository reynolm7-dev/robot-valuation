-- Assay backend: tables, row-level security and account functions for Supabase.
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste this file -> Run. Safe to re-run.
--
-- Security model
--   * Passwords and sign-in are handled by Supabase Auth (bcrypt-hashed passwords; nothing stored by this site).
--   * All traffic is HTTPS; Supabase encrypts the database and backups at rest (AES-256).
--   * Row-level security (RLS) is on for every table. The website only holds the public "anon" key, which can:
--       - read published listings,
--       - send a request or lead (insert only: it can never read anyone's requests back),
--       - and, once signed in, read and change only that user's own profile, saved robots and requests.
--   * Staff (profiles.is_staff = true, set by you in the dashboard) can read everything and update request status.
--     Users can never set is_staff themselves: only named profile columns are updatable.
--   * Never put the "service_role" key in the website. It bypasses RLS.

create extension if not exists pgcrypto;

-- ---------- Profiles: one per account ----------
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text check (char_length(full_name) <= 120),
  company     text check (char_length(company) <= 160),
  country     text check (char_length(country) <= 60),
  role        text not null default 'buyer' check (role in ('buyer', 'seller', 'lender')),
  is_staff    boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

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
    case when new.raw_user_meta_data ->> 'role' in ('buyer', 'seller', 'lender') then new.raw_user_meta_data ->> 'role' else 'buyer' end
  )
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();

-- ---------- Listings: the robots for sale (the site falls back to assets/listings.js while this is empty) ----------
create table if not exists public.listings (
  id          text primary key check (id ~ '^[A-Z]{2}-[0-9]{4}$'),
  data        jsonb not null,                  -- same shape as one entry in assets/listings.js
  published   boolean not null default false,
  sort_order  int not null default 0,
  updated_at  timestamptz not null default now()
);

-- ---------- Saved robots ----------
create table if not exists public.saved_robots (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  listing_id  text not null check (char_length(listing_id) <= 20),
  created_at  timestamptz not null default now(),
  primary key (user_id, listing_id)
);

-- ---------- Requests: orders for a listed robot, or a request to source a model ----------
create table if not exists public.requests (
  id          uuid primary key default gen_random_uuid(),
  ref         text not null unique check (ref ~ '^(ORD|REQ)-[0-9]{8}-[A-Z0-9]{4,8}$'),
  user_id     uuid default auth.uid() references auth.users (id) on delete set null,   -- kept for tax records if the account is deleted
  kind        text not null check (kind in ('order', 'source')),
  listing_id  text check (char_length(listing_id) <= 20),
  model_id    text check (char_length(model_id) <= 40),
  robot       text not null check (char_length(robot) <= 160),
  payment     text not null check (payment in ('full', 'monthly')),
  extras      jsonb not null default '{}'::jsonb check (pg_column_size(extras) < 4000),
  name        text not null check (char_length(name) between 1 and 120),
  company     text not null check (char_length(company) between 1 and 160),
  email       text not null check (char_length(email) <= 254 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  country     text not null check (char_length(country) between 1 and 60),
  notes       text check (char_length(notes) <= 2000),
  status      text not null default 'new' check (status in ('new', 'confirmed', 'quoted', 'financing', 'sold', 'closed')),
  created_at  timestamptz not null default now()
);
create index if not exists requests_user_idx on public.requests (user_id, created_at desc);

-- ---------- Leads: "Can't find it?", "Tell me when ready" and "Sell with us" ----------
create table if not exists public.leads (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid default auth.uid() references auth.users (id) on delete set null,
  kind        text not null check (kind in ('want', 'notify', 'sell')),
  email       text not null check (char_length(email) <= 254 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  details     jsonb not null default '{}'::jsonb check (pg_column_size(details) < 4000),
  created_at  timestamptz not null default now()
);

-- ---------- Row-level security ----------
alter table public.profiles     enable row level security;
alter table public.listings     enable row level security;
alter table public.saved_robots enable row level security;
alter table public.requests     enable row level security;
alter table public.leads        enable row level security;

-- Table privileges: start from nothing, then grant only what each role needs. RLS then limits which rows.
revoke all on public.profiles, public.listings, public.saved_robots, public.requests, public.leads from anon, authenticated;
grant select on public.listings to anon, authenticated;
grant select on public.profiles to authenticated;
grant update (full_name, company, country, role) on public.profiles to authenticated;
grant select, insert, delete on public.saved_robots to authenticated;
grant insert on public.requests, public.leads to anon, authenticated;
grant select on public.requests, public.leads to authenticated;
grant update (status) on public.requests to authenticated;          -- RLS below limits this to staff
grant insert, update, delete on public.listings to authenticated;    -- RLS below limits this to staff

drop policy if exists "profiles: read own" on public.profiles;
create policy "profiles: read own" on public.profiles for select to authenticated using (id = auth.uid() or public.is_staff());
drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: update own" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "listings: read published" on public.listings;
create policy "listings: read published" on public.listings for select to anon, authenticated using (published or public.is_staff());
drop policy if exists "listings: staff write" on public.listings;
create policy "listings: staff write" on public.listings for all to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists "saved: own" on public.saved_robots;
create policy "saved: own" on public.saved_robots for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "requests: anyone can send" on public.requests;
create policy "requests: anyone can send" on public.requests for insert to anon, authenticated
  with check (status = 'new' and (user_id is null or user_id = auth.uid()));
drop policy if exists "requests: read own" on public.requests;
create policy "requests: read own" on public.requests for select to authenticated using (user_id = auth.uid() or public.is_staff());
drop policy if exists "requests: staff update" on public.requests;
create policy "requests: staff update" on public.requests for update to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists "leads: anyone can send" on public.leads;
create policy "leads: anyone can send" on public.leads for insert to anon, authenticated with check (user_id is null or user_id = auth.uid());
drop policy if exists "leads: read own" on public.leads;
create policy "leads: read own" on public.leads for select to authenticated using (user_id = auth.uid() or public.is_staff());

-- ---------- Delete my account (GDPR right to erasure) ----------
-- Removes the sign-in, profile and saved robots. Requests stay, unlinked from the account, because tax law
-- requires sales records to be kept (see the privacy notice).
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
revoke all on function public.is_staff() from public;
grant execute on function public.is_staff() to anon, authenticated;
