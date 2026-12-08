-- Stand-ins for Supabase's pg_net and Vault, so alerts.sql can be tested on a plain Postgres. Not used in production.
create schema if not exists net;
create table if not exists net.calls (id serial, url text, headers jsonb, body jsonb);
create or replace function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
returns bigint language sql as $$ insert into net.calls (url, headers, body) values (url, headers, body); select 1::bigint $$;
create schema if not exists vault;
create table if not exists vault.decrypted_secrets (name text primary key, decrypted_secret text);
create schema if not exists extensions;
