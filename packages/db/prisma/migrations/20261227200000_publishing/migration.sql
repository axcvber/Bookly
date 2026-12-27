-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "published_at" TIMESTAMPTZ(6);



-- Written by hand from here on.
-- The pages of all businesses until now were public, so they stay as they are. The
-- table owner runs this, and RLS does not apply to it. New ones start without a value.
UPDATE "tenants" SET "published_at" = now();
