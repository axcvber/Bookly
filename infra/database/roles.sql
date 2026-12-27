-- Creates the two database roles and what they need outside our own schema.
-- Run it as supabase_admin: only a superuser can grant access to auth.users.
-- It is safe to run again. Passwords come from the environment.
\set ON_ERROR_STOP on
\getenv migrator_password BOOKLY_MIGRATOR_PASSWORD
\getenv app_password BOOKLY_APP_PASSWORD

-- Keeps the passwords below out of the server log.
set log_statement = 'none';
set log_min_error_statement = 'panic';

select format('create role %I', name)
from (values ('bookly_migrator'), ('bookly_app')) as roles (name)
where not exists (select from pg_roles where rolname = name)
\gexec

-- Owns the tables and runs migrations. It has no access to user data.
alter role bookly_migrator with
  login nosuperuser nobypassrls nocreatedb nocreaterole noreplication
  password :'migrator_password';

-- Runs the API and worker. It owns nothing, so RLS always applies to it.
alter role bookly_app with
  login nosuperuser nobypassrls nocreatedb nocreaterole noreplication
  password :'app_password';

select format('grant create on database %I to bookly_migrator', current_database())
\gexec

-- For Realtime's own tables. It creates only the tables itself.
create schema if not exists _realtime authorization supabase_admin;

-- Lets memberships point at a login. It does not allow reading auth.users.
grant usage on schema auth to bookly_migrator;
grant references (id) on table auth.users to bookly_migrator;

-- Prisma replays the migrations here to compare them with the schema. Only
-- development needs it.
\if :{?shadow_database}
  select format('create database %I owner bookly_migrator', :'shadow_database')
  where not exists (select from pg_database where datname = :'shadow_database')
  \gexec
\endif
