-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "erased_at" TIMESTAMPTZ(6);



-- Written by hand from here on.
-- Nothing that says who it was may be left, or come back by mistake.
ALTER TABLE app.customers
  ADD CONSTRAINT customers_erased CHECK (
    erased_at IS NULL
    OR (name = 'Erased customer' AND email IS NULL AND phone IS NULL AND notes IS NULL)
  );
