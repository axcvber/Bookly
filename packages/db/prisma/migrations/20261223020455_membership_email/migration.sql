-- The team list shows who belongs to a business, but the apps cannot read
-- auth.users. So the confirmed address is copied when someone joins.
--
-- Required from the start: no database with memberships exists yet.
ALTER TABLE "memberships" ADD COLUMN     "email" TEXT NOT NULL;

ALTER TABLE app.memberships
  ADD CONSTRAINT memberships_email_lower_case CHECK (email = lower(email));
