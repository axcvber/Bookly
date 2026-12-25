-- CreateTable
CREATE TABLE "staff" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tenant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "title" TEXT,
    "photo_key" TEXT,
    "membership_id" UUID,
    "bookable" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "staff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_services" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tenant_id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,

    CONSTRAINT "staff_services_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "staff_tenant_id_id_key" ON "staff"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "staff_tenant_id_membership_id_key" ON "staff"("tenant_id", "membership_id");

-- CreateIndex
CREATE INDEX "staff_services_tenant_id_service_id_idx" ON "staff_services"("tenant_id", "service_id");

-- CreateIndex
CREATE UNIQUE INDEX "staff_services_tenant_id_staff_id_service_id_key" ON "staff_services"("tenant_id", "staff_id", "service_id");

-- CreateIndex
CREATE UNIQUE INDEX "memberships_tenant_id_id_key" ON "memberships"("tenant_id", "id");

-- AddForeignKey
ALTER TABLE "staff" ADD CONSTRAINT "staff_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
-- Changed by hand: only membership_id may become empty, never tenant_id. The
-- profile stays when someone leaves the team or deletes their account.
ALTER TABLE "staff" ADD CONSTRAINT "staff_tenant_id_membership_id_fkey" FOREIGN KEY ("tenant_id", "membership_id") REFERENCES "memberships"("tenant_id", "id") ON DELETE SET NULL ("membership_id") ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "staff_services" ADD CONSTRAINT "staff_services_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_services" ADD CONSTRAINT "staff_services_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "staff_services" ADD CONSTRAINT "staff_services_tenant_id_service_id_fkey" FOREIGN KEY ("tenant_id", "service_id") REFERENCES "services"("tenant_id", "id") ON DELETE CASCADE ON UPDATE NO ACTION;



-- Written by hand from here on.
ALTER TABLE app.staff
  ADD CONSTRAINT staff_name_length CHECK (char_length(name) BETWEEN 1 AND 100),
  ADD CONSTRAINT staff_title_length CHECK (char_length(title) BETWEEN 1 AND 100),
  -- Otherwise replacing a photo could delete a file of another business.
  ADD CONSTRAINT staff_photo_key_own CHECK (starts_with(photo_key, tenant_id::text || '/staff-'));

ALTER TABLE app.staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.staff_services ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON app.staff TO bookly_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

CREATE POLICY tenant_isolation ON app.staff_services TO bookly_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

-- No DELETE: staff are archived, because old appointments refer to them.
GRANT SELECT, INSERT, UPDATE ON app.staff TO bookly_app;
GRANT SELECT, INSERT, DELETE ON app.staff_services TO bookly_app;
