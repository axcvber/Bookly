-- CreateEnum
CREATE TYPE "notification_type" AS ENUM ('confirmation', 'reminder', 'rescheduled', 'cancelled');

-- CreateEnum
CREATE TYPE "notification_channel" AS ENUM ('email');

-- CreateEnum
CREATE TYPE "notification_status" AS ENUM ('pending', 'sending', 'sent', 'failed', 'cancelled', 'dismissed');

-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "reminder_offsets_min" INTEGER[] NOT NULL DEFAULT ARRAY[1440]::INTEGER[];

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tenant_id" UUID NOT NULL,
    "appointment_id" UUID NOT NULL,
    "type" "notification_type" NOT NULL,
    "channel" "notification_channel" NOT NULL DEFAULT 'email',
    "membership_id" UUID,
    "offset_min" INTEGER,
    "starts_at" TIMESTAMPTZ(6) NOT NULL,
    "send_at" TIMESTAMPTZ(6) NOT NULL,
    "status" "notification_status" NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "error_code" TEXT,
    "sent_at" TIMESTAMPTZ(6),

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "notifications_tenant_id_appointment_id_idx" ON "notifications"("tenant_id", "appointment_id");

-- CreateIndex
CREATE INDEX "notifications_tenant_id_membership_id_idx" ON "notifications"("tenant_id", "membership_id");

-- CreateIndex
CREATE INDEX "notifications_status_send_at_idx" ON "notifications"("status", "send_at");

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_tenant_id_appointment_id_fkey" FOREIGN KEY ("tenant_id", "appointment_id") REFERENCES "appointments"("tenant_id", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_tenant_id_membership_id_fkey" FOREIGN KEY ("tenant_id", "membership_id") REFERENCES "memberships"("tenant_id", "id") ON DELETE CASCADE ON UPDATE NO ACTION;



-- Written by hand from here on.
ALTER TABLE app.tenants
  -- An empty list means no reminders.
  ADD CONSTRAINT tenants_reminder_offsets CHECK (
    cardinality(reminder_offsets_min) <= 3
    AND array_position(reminder_offsets_min, NULL) IS NULL
    AND 60 <= ALL (reminder_offsets_min)
    AND 10080 >= ALL (reminder_offsets_min)
  );

ALTER TABLE app.notifications
  ADD CONSTRAINT notifications_offset CHECK ((type = 'reminder') = (offset_min IS NOT NULL)),
  ADD CONSTRAINT notifications_attempts CHECK (attempts >= 0),
  -- Fixed names only, so that no address gets in here with an error text.
  ADD CONSTRAINT notifications_error_code_format CHECK (error_code ~ '^[A-Za-z0-9_]{1,60}$'),
  ADD CONSTRAINT notifications_sent CHECK ((status = 'sent') = (sent_at IS NOT NULL));

-- One reminder for each time, also when an appointment moves away and back while the
-- old one is being sent.
CREATE UNIQUE INDEX notifications_one_reminder
  ON app.notifications (appointment_id, starts_at, offset_min)
  WHERE type = 'reminder' AND status IN ('pending', 'sending');

ALTER TABLE app.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON app.notifications TO bookly_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

-- No DELETE: what was sent stays.
GRANT SELECT, INSERT, UPDATE ON app.notifications TO bookly_app;

-- For the worker, which works for every business. Like the other lookups it is
-- SECURITY DEFINER, bypasses RLS and returns only IDs. The caller claims each one
-- through withTenant() and checks there again whether it is due.
CREATE FUNCTION app.find_due_notifications(now timestamptz, max_rows integer)
  RETURNS TABLE (notification_id uuid, tenant_id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
    SELECT n.id, n.tenant_id FROM app.notifications n
    WHERE n.status IN ('pending', 'sending') AND n.send_at <= $1
    ORDER BY n.send_at
    LIMIT $2
  $$;

REVOKE ALL ON FUNCTION app.find_due_notifications(timestamptz, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.find_due_notifications(timestamptz, integer) TO bookly_app;
