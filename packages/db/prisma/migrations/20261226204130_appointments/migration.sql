-- CreateEnum
CREATE TYPE "appointment_status" AS ENUM ('held', 'confirmed', 'completed', 'cancelled', 'expired', 'no_show');

-- CreateEnum
CREATE TYPE "appointment_source" AS ENUM ('page', 'assistant', 'dashboard');

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tenant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "notes" TEXT,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tenant_id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "status" "appointment_status" NOT NULL,
    "source" "appointment_source" NOT NULL,
    "starts_at" TIMESTAMPTZ(6) NOT NULL,
    "ends_at" TIMESTAMPTZ(6) NOT NULL,
    "blocked_from" TIMESTAMPTZ(6) NOT NULL,
    "blocked_to" TIMESTAMPTZ(6) NOT NULL,
    "hold_expires_at" TIMESTAMPTZ(6),
    "price_minor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "policy_snapshot" JSONB NOT NULL,
    "manage_token_hash" TEXT,
    "idempotency_key" UUID NOT NULL,

    CONSTRAINT "appointments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointment_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tenant_id" UUID NOT NULL,
    "appointment_id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "appointment_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "customers_tenant_id_id_key" ON "customers"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "customers_tenant_id_email_key" ON "customers"("tenant_id", "email");

-- CreateIndex
CREATE UNIQUE INDEX "appointments_manage_token_hash_key" ON "appointments"("manage_token_hash");

-- CreateIndex
CREATE INDEX "appointments_tenant_id_starts_at_idx" ON "appointments"("tenant_id", "starts_at");

-- CreateIndex
CREATE INDEX "appointments_tenant_id_staff_id_starts_at_idx" ON "appointments"("tenant_id", "staff_id", "starts_at");

-- CreateIndex
CREATE INDEX "appointments_tenant_id_customer_id_starts_at_idx" ON "appointments"("tenant_id", "customer_id", "starts_at");

-- CreateIndex
CREATE UNIQUE INDEX "appointments_tenant_id_id_key" ON "appointments"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "appointments_tenant_id_idempotency_key_key" ON "appointments"("tenant_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "appointment_events_tenant_id_appointment_id_created_at_idx" ON "appointment_events"("tenant_id", "appointment_id", "created_at");

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_tenant_id_service_id_fkey" FOREIGN KEY ("tenant_id", "service_id") REFERENCES "services"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "appointment_events" ADD CONSTRAINT "appointment_events_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_events" ADD CONSTRAINT "appointment_events_tenant_id_appointment_id_fkey" FOREIGN KEY ("tenant_id", "appointment_id") REFERENCES "appointments"("tenant_id", "id") ON DELETE CASCADE ON UPDATE NO ACTION;



-- Written by hand from here on.
ALTER TABLE app.customers
  ADD CONSTRAINT customers_name_length CHECK (char_length(name) BETWEEN 1 AND 100),
  ADD CONSTRAINT customers_email_lower_case CHECK (email = lower(email)),
  ADD CONSTRAINT customers_email_length CHECK (char_length(email) BETWEEN 3 AND 254),
  ADD CONSTRAINT customers_phone_length CHECK (char_length(phone) BETWEEN 1 AND 30),
  ADD CONSTRAINT customers_notes_length CHECK (char_length(notes) BETWEEN 1 AND 2000);

ALTER TABLE app.appointments
  ADD CONSTRAINT appointments_times CHECK (
    blocked_from <= starts_at AND starts_at < ends_at AND ends_at <= blocked_to
  ),
  -- Otherwise it would block the time forever.
  ADD CONSTRAINT appointments_hold_expires CHECK (status <> 'held' OR hold_expires_at IS NOT NULL),
  ADD CONSTRAINT appointments_price_range CHECK (price_minor BETWEEN 0 AND 1000000000),
  ADD CONSTRAINT appointments_currency_format CHECK (currency ~ '^[A-Z]{3}$'),
  -- Catches a raw token being stored by mistake.
  ADD CONSTRAINT appointments_manage_token_hash_format CHECK (manage_token_hash ~ '^[0-9a-f]{64}$');

ALTER TABLE app.appointment_events
  ADD CONSTRAINT appointment_events_type_length CHECK (char_length(type) BETWEEN 1 AND 100),
  ADD CONSTRAINT appointment_events_actor_length CHECK (char_length(actor) BETWEEN 1 AND 100);

-- For = on a UUID in the constraint below. In our own schema, because
-- bookly_migrator may not use the one that Supabase has for extensions.
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA app;

-- This is what prevents double bookings. Never remove or weaken it. The times
-- include the buffers, and one may start exactly when another ends.
ALTER TABLE app.appointments
  ADD CONSTRAINT appointments_no_overlap
  EXCLUDE USING gist (
    staff_id WITH =,
    tstzrange(blocked_from, blocked_to, '[)') WITH &&
  )
  WHERE (status IN ('held', 'confirmed'));

ALTER TABLE app.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.appointment_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON app.customers TO bookly_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

CREATE POLICY tenant_isolation ON app.appointments TO bookly_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

CREATE POLICY tenant_isolation ON app.appointment_events TO bookly_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

-- No DELETE: appointments are cancelled, and customers are made anonymous.
GRANT SELECT, INSERT, UPDATE ON app.customers, app.appointments TO bookly_app;
-- Append-only.
GRANT SELECT, INSERT ON app.appointment_events TO bookly_app;

-- For people added by mistake. The foreign key of appointments refuses everyone who
-- ever had one. Restrictive: it applies on top of tenant_isolation.
CREATE POLICY only_archived ON app.staff AS RESTRICTIVE FOR DELETE TO bookly_app
  USING (NOT active);
GRANT DELETE ON app.staff TO bookly_app;
