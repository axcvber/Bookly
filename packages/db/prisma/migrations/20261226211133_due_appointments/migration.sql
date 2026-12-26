-- CreateIndex
CREATE INDEX "appointments_status_hold_expires_at_idx" ON "appointments"("status", "hold_expires_at");

-- CreateIndex
CREATE INDEX "appointments_status_ends_at_idx" ON "appointments"("status", "ends_at");



-- Written by hand from here on.
-- For the worker, which works for every business. Like the other lookups it is
-- SECURITY DEFINER, bypasses RLS and returns only IDs. The caller changes each
-- appointment through withTenant() and checks there again whether it is due.
CREATE FUNCTION app.find_due_appointments(now timestamptz, max_rows integer)
  RETURNS TABLE (appointment_id uuid, tenant_id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
    SELECT a.id, a.tenant_id FROM app.appointments a
    WHERE (a.status = 'held' AND a.hold_expires_at <= $1)
      OR (a.status = 'confirmed' AND a.ends_at <= $1)
    LIMIT $2
  $$;

REVOKE ALL ON FUNCTION app.find_due_appointments(timestamptz, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.find_due_appointments(timestamptz, integer) TO bookly_app;
