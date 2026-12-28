-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "invitation_id" UUID,
ADD COLUMN     "time_off_id" UUID,
ALTER COLUMN "appointment_id" DROP NOT NULL,
ALTER COLUMN "starts_at" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "invitations_tenant_id_id_key" ON "invitations"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "notifications_tenant_id_invitation_id_idx" ON "notifications"("tenant_id", "invitation_id");

-- CreateIndex
CREATE INDEX "notifications_tenant_id_time_off_id_idx" ON "notifications"("tenant_id", "time_off_id");

-- CreateIndex
CREATE UNIQUE INDEX "time_off_tenant_id_id_key" ON "time_off"("tenant_id", "id");

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_tenant_id_invitation_id_fkey" FOREIGN KEY ("tenant_id", "invitation_id") REFERENCES "invitations"("tenant_id", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_tenant_id_time_off_id_fkey" FOREIGN KEY ("tenant_id", "time_off_id") REFERENCES "time_off"("tenant_id", "id") ON DELETE CASCADE ON UPDATE NO ACTION;



-- Written by hand from here on.
-- Each email is about exactly one thing, which its type decides.
ALTER TABLE app.notifications
  ADD CONSTRAINT notifications_appointment CHECK (
    (type IN ('confirmation', 'reminder', 'rescheduled', 'cancelled'))
      = (appointment_id IS NOT NULL)
    AND (appointment_id IS NULL) = (starts_at IS NULL)
  ),
  ADD CONSTRAINT notifications_invitation CHECK (
    (type = 'invitation') = (invitation_id IS NOT NULL)
    AND (invitation_id IS NULL OR membership_id IS NULL)
  ),
  ADD CONSTRAINT notifications_time_off CHECK (
    (type IN ('time_off_requested', 'time_off_approved', 'time_off_declined'))
      = (time_off_id IS NOT NULL)
    -- Always for someone of the team, never for a customer.
    AND (time_off_id IS NULL OR membership_id IS NOT NULL)
  );
