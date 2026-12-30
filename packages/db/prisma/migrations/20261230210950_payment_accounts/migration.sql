-- CreateEnum
CREATE TYPE "payment_account_status" AS ENUM ('incomplete', 'in_review', 'ready', 'refused', 'closed');

-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "country" TEXT,
ADD COLUMN     "stripe_account_id" TEXT,
ADD COLUMN     "stripe_account_status" "payment_account_status",
ADD COLUMN     "stripe_checked_at" TIMESTAMPTZ(6),
ADD COLUMN     "stripe_needs_action" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE UNIQUE INDEX "tenants_stripe_account_id_key" ON "tenants"("stripe_account_id");


-- Written by hand from here on.
ALTER TABLE app.tenants
  ADD CONSTRAINT tenants_country_format CHECK (country ~ '^[A-Z]{2}$'),
  ADD CONSTRAINT tenants_stripe_account_id_format CHECK (stripe_account_id ~ '^acct_[A-Za-z0-9]{1,100}$'),
  ADD CONSTRAINT tenants_stripe_account_complete CHECK (
    num_nonnulls(stripe_account_id, stripe_account_status, stripe_checked_at) IN (0, 3)
    AND (stripe_account_id IS NOT NULL OR NOT stripe_needs_action)
  );

-- For events from Stripe, which name an account and not a business. Like the other
-- lookups it is SECURITY DEFINER, bypasses RLS and returns only an ID.
CREATE FUNCTION app.find_tenant_id_by_stripe_account(account_id text)
  RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$ SELECT t.id FROM app.tenants t WHERE t.stripe_account_id = $1 $$;

REVOKE ALL ON FUNCTION app.find_tenant_id_by_stripe_account(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.find_tenant_id_by_stripe_account(text) TO bookly_app;
