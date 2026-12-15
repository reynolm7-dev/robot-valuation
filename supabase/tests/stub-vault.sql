-- Minimal Supabase Vault stand-in for local RLS tests. Never used in production.
create schema if not exists vault;
create table if not exists vault.secrets (
  id uuid primary key default gen_random_uuid(),
  name text unique,
  description text,
  decrypted_secret text not null,
  created_at timestamptz not null default now()
);
create or replace view vault.decrypted_secrets as
  select id, name, description, decrypted_secret, created_at from vault.secrets;
create or replace function vault.create_secret(p_secret text, p_name text default null, p_description text default null)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into vault.secrets(id,name,description,decrypted_secret)
  values(v_id,p_name,p_description,p_secret);
  return v_id;
end $$;
create or replace function vault.update_secret(p_id uuid, p_secret text, p_name text default null, p_description text default null)
returns void language plpgsql as $$
begin
  update vault.secrets set decrypted_secret=p_secret,
    name=coalesce(p_name,name), description=coalesce(p_description,description)
  where id=p_id;
  if not found then raise exception 'secret not found'; end if;
end $$;
grant usage on schema vault to service_role;
grant select on vault.secrets, vault.decrypted_secrets to service_role;
grant execute on function vault.create_secret(text,text,text) to public;
grant execute on function vault.update_secret(uuid,text,text,text) to public;
