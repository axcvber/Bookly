-- CreateEnum
CREATE TYPE "payment_status" AS ENUM ('open', 'paid');

-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "deposit_minor" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tenant_id" UUID NOT NULL,
    "appointment_id" UUID NOT NULL,
    "stripe_account_id" TEXT NOT NULL,
    "stripe_payment_intent_id" TEXT,
    "amount_minor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "status" "payment_status" NOT NULL DEFAULT 'open',
    "paid_at" TIMESTAMPTZ(6),

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "payments_stripe_payment_intent_id_key" ON "payments"("stripe_payment_intent_id");

-- CreateIndex
CREATE UNIQUE INDEX "payments_tenant_id_id_key" ON "payments"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "payments_tenant_id_appointment_id_key" ON "payments"("tenant_id", "appointment_id");

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_tenant_id_appointment_id_fkey" FOREIGN KEY ("tenant_id", "appointment_id") REFERENCES "appointments"("tenant_id", "id") ON DELETE CASCADE ON UPDATE NO ACTION;



-- Written by hand from here on. The default also serves the previous app version.
ALTER TABLE app.appointments
  ADD CONSTRAINT appointments_deposit_range CHECK (
    deposit_minor = 0 OR deposit_minor BETWEEN 1 AND price_minor
  );

ALTER TABLE app.payments
  ADD CONSTRAINT payments_amount_range CHECK (amount_minor BETWEEN 1 AND 1000000000),
  ADD CONSTRAINT payments_currency_format CHECK (currency ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT payments_account_format CHECK (stripe_account_id ~ '^acct_[A-Za-z0-9]{1,100}$'),
  -- Not a client secret, which starts the same way.
  ADD CONSTRAINT payments_intent_format CHECK (stripe_payment_intent_id ~ '^pi_[A-Za-z0-9]{1,100}$'),
  ADD CONSTRAINT payments_paid CHECK (
    (status = 'paid') = (paid_at IS NOT NULL)
    AND (status <> 'paid' OR stripe_payment_intent_id IS NOT NULL)
  );

ALTER TABLE app.payments ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON app.payments TO bookly_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

-- No DELETE, and what has to be paid to whom never changes.
GRANT SELECT, INSERT, UPDATE (stripe_payment_intent_id, status, paid_at) ON app.payments
  TO bookly_app;
