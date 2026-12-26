-- For the link with which customers manage their booking. Like the other lookups it
-- is SECURITY DEFINER, bypasses RLS and returns only IDs. It also finds appointments
-- that are cancelled or over: the caller decides what is still possible.
CREATE FUNCTION app.find_appointment_by_manage_token_hash(token_hash text)
  RETURNS TABLE (appointment_id uuid, tenant_id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
    SELECT a.id, a.tenant_id FROM app.appointments a WHERE a.manage_token_hash = $1
  $$;

REVOKE ALL ON FUNCTION app.find_appointment_by_manage_token_hash(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.find_appointment_by_manage_token_hash(text) TO bookly_app;
