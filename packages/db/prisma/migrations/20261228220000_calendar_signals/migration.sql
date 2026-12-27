-- Tells open calendars that something changed. Triggers, so that no code can forget
-- it. The signal has no data: whoever gets it loads the calendar through the API.
--
-- Not SECURITY DEFINER: bookly_app may add such signals itself, see
-- infra/database/realtime.sql.
CREATE FUNCTION app.signal_calendar_change() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
  DECLARE
    changed_tenant text := coalesce(NEW.tenant_id, OLD.tenant_id)::text;
  BEGIN
    -- One per transaction is enough. The setting ends with it.
    IF current_setting('app.signalled_tenant', true) IS DISTINCT FROM changed_tenant THEN
      PERFORM set_config('app.signalled_tenant', changed_tenant, true);
      PERFORM realtime.send('{}'::jsonb, 'changed', 'calendar:' || changed_tenant, true);
    END IF;
    RETURN NULL;
  EXCEPTION WHEN OTHERS THEN
    -- Live updates are a convenience. Without Realtime, bookings still have to work.
    RAISE WARNING 'No calendar signal: %', SQLSTATE;
    RETURN NULL;
  END;
  $$;

REVOKE ALL ON FUNCTION app.signal_calendar_change() FROM PUBLIC;

CREATE TRIGGER signal_calendar_added AFTER INSERT OR DELETE ON app.appointments
  FOR EACH ROW EXECUTE FUNCTION app.signal_calendar_change();
CREATE TRIGGER signal_calendar_changed AFTER UPDATE ON app.appointments
  FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*)
  EXECUTE FUNCTION app.signal_calendar_change();

CREATE TRIGGER signal_calendar_added AFTER INSERT OR DELETE ON app.time_off
  FOR EACH ROW EXECUTE FUNCTION app.signal_calendar_change();
CREATE TRIGGER signal_calendar_changed AFTER UPDATE ON app.time_off
  FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*)
  EXECUTE FUNCTION app.signal_calendar_change();
