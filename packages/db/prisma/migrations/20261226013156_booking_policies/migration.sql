-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "customers_can_reschedule" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "free_cancellation_min" INTEGER NOT NULL DEFAULT 1440,
ADD COLUMN     "max_days_ahead" INTEGER NOT NULL DEFAULT 60,
ADD COLUMN     "min_notice_min" INTEGER NOT NULL DEFAULT 120,
ADD COLUMN     "slot_interval_min" INTEGER NOT NULL DEFAULT 15;



-- Written by hand from here on. Row-Level Security and the grants of the table
-- already cover new columns. The defaults also serve the previous app version.
ALTER TABLE app.tenants
  -- Divides an hour, so that every hour offers the same start times.
  ADD CONSTRAINT tenants_slot_interval CHECK (slot_interval_min IN (5, 10, 15, 20, 30, 60)),
  ADD CONSTRAINT tenants_min_notice CHECK (min_notice_min BETWEEN 0 AND 10080),
  ADD CONSTRAINT tenants_max_days_ahead CHECK (max_days_ahead BETWEEN 7 AND 365),
  ADD CONSTRAINT tenants_free_cancellation CHECK (free_cancellation_min BETWEEN 0 AND 10080);
