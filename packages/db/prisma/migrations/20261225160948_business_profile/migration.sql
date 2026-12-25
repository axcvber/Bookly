-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "accent_color" TEXT,
ADD COLUMN     "address" TEXT,
ADD COLUMN     "contact_email" TEXT,
ADD COLUMN     "cover_key" TEXT,
ADD COLUMN     "logo_key" TEXT,
ADD COLUMN     "phone" TEXT;


-- Written by hand from here on. Row-Level Security and the grants of the table
-- already cover new columns.
ALTER TABLE app.tenants
  ADD CONSTRAINT tenants_accent_color_format CHECK (accent_color ~ '^#[0-9a-f]{6}$'),
  ADD CONSTRAINT tenants_address_length CHECK (char_length(address) BETWEEN 1 AND 200),
  ADD CONSTRAINT tenants_phone_length CHECK (char_length(phone) BETWEEN 1 AND 30),
  ADD CONSTRAINT tenants_contact_email_length CHECK (char_length(contact_email) BETWEEN 1 AND 254),
  -- A business can only point to its own files. Otherwise replacing an image
  -- could delete the one of another business.
  ADD CONSTRAINT tenants_logo_key_own CHECK (starts_with(logo_key, id::text || '/logo-')),
  ADD CONSTRAINT tenants_cover_key_own CHECK (starts_with(cover_key, id::text || '/cover-'));
