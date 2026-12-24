-- Supabase's database image creates this role without a password.
\set ON_ERROR_STOP on
\getenv password PGPASSWORD
set log_statement = 'none';
set log_min_error_statement = 'panic';
alter role supabase_auth_admin with password :'password';
