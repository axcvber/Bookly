-- CreateEnum
CREATE TYPE "time_off_status" AS ENUM ('pending', 'approved', 'declined');

-- CreateTable
CREATE TABLE "working_hours" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tenant_id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "weekday" INTEGER NOT NULL,
    "start_min" INTEGER NOT NULL,
    "end_min" INTEGER NOT NULL,

    CONSTRAINT "working_hours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "schedule_overrides" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tenant_id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "start_min" INTEGER,
    "end_min" INTEGER,
    "closed" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "schedule_overrides_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "time_off" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tenant_id" UUID NOT NULL,
    "staff_id" UUID,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE NOT NULL,
    "start_min" INTEGER,
    "end_min" INTEGER,
    "reason" TEXT,
    "status" "time_off_status" NOT NULL,

    CONSTRAINT "time_off_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "working_hours_tenant_id_staff_id_weekday_start_min_key" ON "working_hours"("tenant_id", "staff_id", "weekday", "start_min");

-- CreateIndex
CREATE UNIQUE INDEX "schedule_overrides_tenant_id_staff_id_date_start_min_key" ON "schedule_overrides"("tenant_id", "staff_id", "date", "start_min");

-- CreateIndex
CREATE INDEX "time_off_tenant_id_staff_id_ends_on_idx" ON "time_off"("tenant_id", "staff_id", "ends_on");

-- AddForeignKey
ALTER TABLE "working_hours" ADD CONSTRAINT "working_hours_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "working_hours" ADD CONSTRAINT "working_hours_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "schedule_overrides" ADD CONSTRAINT "schedule_overrides_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedule_overrides" ADD CONSTRAINT "schedule_overrides_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "time_off" ADD CONSTRAINT "time_off_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "time_off" ADD CONSTRAINT "time_off_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE CASCADE ON UPDATE NO ACTION;



-- Written by hand from here on.
ALTER TABLE app.working_hours
  ADD CONSTRAINT working_hours_weekday CHECK (weekday BETWEEN 1 AND 7),
  ADD CONSTRAINT working_hours_times CHECK (0 <= start_min AND start_min < end_min AND end_min <= 1440);

-- A check that is null counts as passed, so each also says which columns are filled.
ALTER TABLE app.schedule_overrides
  ADD CONSTRAINT schedule_overrides_times CHECK (
    CASE WHEN closed THEN num_nonnulls(start_min, end_min) = 0
    ELSE num_nonnulls(start_min, end_min) = 2
      AND 0 <= start_min AND start_min < end_min AND end_min <= 1440 END
  );

ALTER TABLE app.time_off
  ADD CONSTRAINT time_off_dates CHECK (starts_on <= ends_on),
  -- Hours only make sense within one day.
  ADD CONSTRAINT time_off_times CHECK (
    num_nonnulls(start_min, end_min) = 0
    OR (num_nonnulls(start_min, end_min) = 2 AND starts_on = ends_on
      AND 0 <= start_min AND start_min < end_min AND end_min <= 1440)
  ),
  ADD CONSTRAINT time_off_reason_length CHECK (char_length(reason) BETWEEN 1 AND 200),
  ADD CONSTRAINT time_off_holiday_approved CHECK (staff_id IS NOT NULL OR status = 'approved');

ALTER TABLE app.working_hours ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.schedule_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.time_off ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON app.working_hours TO bookly_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

CREATE POLICY tenant_isolation ON app.schedule_overrides TO bookly_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

CREATE POLICY tenant_isolation ON app.time_off TO bookly_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

-- DELETE is fine here: appointments never refer to these. Hours and overrides are
-- replaced as a whole, so nothing updates them.
GRANT SELECT, INSERT, DELETE ON app.working_hours TO bookly_app;
GRANT SELECT, INSERT, DELETE ON app.schedule_overrides TO bookly_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON app.time_off TO bookly_app;
