-- AlterEnum
-- On their own: PostgreSQL cannot use a new value in the transaction that adds it.
ALTER TYPE "notification_type" ADD VALUE 'invitation';
ALTER TYPE "notification_type" ADD VALUE 'time_off_requested';
ALTER TYPE "notification_type" ADD VALUE 'time_off_approved';
ALTER TYPE "notification_type" ADD VALUE 'time_off_declined';
