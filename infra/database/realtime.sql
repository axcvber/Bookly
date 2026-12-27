-- Who may use Realtime's table. The signals say that a calendar changed, and nothing
-- else. Run it as supabase_admin after Realtime has started once, because Realtime
-- creates this table itself. It is safe to run again.
\set ON_ERROR_STOP on

begin;

-- The API and worker add signals, through the triggers of our tables.
grant usage on schema realtime to bookly_app;
grant execute on function realtime.send(jsonb, text, text, boolean) to bookly_app;
grant insert on realtime.messages to bookly_app;

drop policy if exists bookly_signal on realtime.messages;
create policy bookly_signal on realtime.messages for insert to bookly_app
  with check (private and extension = 'broadcast' and topic like 'calendar:%');

-- Browsers listen as `authenticated`, with a pass for one business from our API.
-- Without a policy for insert they cannot send anything.
drop policy if exists bookly_listen on realtime.messages;
create policy bookly_listen on realtime.messages for select to authenticated
  using (
    extension = 'broadcast'
    and realtime.topic() = 'calendar:' || (
      nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'tenant_id'
    )
  );

commit;
