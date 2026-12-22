# Files from Supabase

Copied from `docker/volumes` in https://github.com/supabase/supabase, tag `self-hosted/v0.8.7`, under the Apache 2.0 licence in `LICENSE`.

Changed: `db/roles.sql` no longer sets a password for `supabase_functions_admin`, a role that only exists with Edge Functions. Everything else is unmodified, so an update is a plain copy.
