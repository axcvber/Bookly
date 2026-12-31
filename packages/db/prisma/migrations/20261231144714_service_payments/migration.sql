-- CreateEnum
CREATE TYPE "payment_mode" AS ENUM ('none', 'deposit', 'full');

-- AlterTable
ALTER TABLE "services" ADD COLUMN     "deposit_minor" INTEGER,
ADD COLUMN     "payment_mode" "payment_mode" NOT NULL DEFAULT 'none';

-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "keeps_late_payment" BOOLEAN NOT NULL DEFAULT true;



-- Written by hand from here on. Row-Level Security and the grants of the tables
-- already cover new columns. The defaults also serve the previous app version.
ALTER TABLE app.services
  ADD CONSTRAINT services_deposit CHECK (
    (payment_mode = 'deposit') = (deposit_minor IS NOT NULL)
    AND (deposit_minor IS NULL OR (deposit_minor > 0 AND deposit_minor < price_minor))
  ),
  ADD CONSTRAINT services_full_payment CHECK (payment_mode <> 'full' OR price_minor > 0);
