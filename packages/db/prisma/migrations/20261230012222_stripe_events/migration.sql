-- CreateEnum
CREATE TYPE "stripe_event_source" AS ENUM ('connect', 'billing');

-- CreateEnum
CREATE TYPE "stripe_event_status" AS ENUM ('pending', 'processing', 'processed', 'ignored', 'failed');

-- CreateTable
CREATE TABLE "stripe_events" (
    "id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "source" "stripe_event_source" NOT NULL,
    "type" TEXT NOT NULL,
    "account_id" TEXT,
    "object_id" TEXT,
    "status" "stripe_event_status" NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMPTZ(6) NOT NULL,
    "error_code" TEXT,
    "processed_at" TIMESTAMPTZ(6),

    CONSTRAINT "stripe_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stripe_events_status_next_attempt_at_idx" ON "stripe_events"("status", "next_attempt_at");


-- Written by hand from here on.
ALTER TABLE app.stripe_events
  -- Only IDs and fixed names, so that no customer data gets in here.
  ADD CONSTRAINT stripe_events_id_format CHECK (id ~ '^[A-Za-z0-9_]{1,255}$'),
  ADD CONSTRAINT stripe_events_type_format CHECK (type ~ '^[a-z0-9_.\[\]]{1,200}$'),
  ADD CONSTRAINT stripe_events_account_id_format CHECK (account_id ~ '^[A-Za-z0-9_/]{1,255}$'),
  ADD CONSTRAINT stripe_events_object_id_format CHECK (object_id ~ '^[A-Za-z0-9_-]{1,255}$'),
  ADD CONSTRAINT stripe_events_error_code_format CHECK (error_code ~ '^[A-Za-z0-9_]{1,60}$'),
  ADD CONSTRAINT stripe_events_attempts CHECK (attempts >= 0),
  ADD CONSTRAINT stripe_events_processed CHECK (
    (status IN ('processed', 'ignored')) = (processed_at IS NOT NULL)
  );

-- It belongs to no business: events arrive before we know which one they are about.
ALTER TABLE app.stripe_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY all_events ON app.stripe_events TO bookly_app USING (true) WITH CHECK (true);

-- No DELETE: an event that is forgotten would be processed again.
GRANT SELECT, INSERT, UPDATE ON app.stripe_events TO bookly_app;
