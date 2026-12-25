-- CreateTable
CREATE TABLE "service_categories" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tenant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "service_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "services" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tenant_id" UUID NOT NULL,
    "category_id" UUID,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "duration_min" INTEGER NOT NULL,
    "buffer_before_min" INTEGER NOT NULL DEFAULT 0,
    "buffer_after_min" INTEGER NOT NULL DEFAULT 0,
    "price_minor" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "services_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "service_categories_tenant_id_id_key" ON "service_categories"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "services_tenant_id_category_id_idx" ON "services"("tenant_id", "category_id");

-- CreateIndex
CREATE UNIQUE INDEX "services_tenant_id_id_key" ON "services"("tenant_id", "id");

-- AddForeignKey
ALTER TABLE "service_categories" ADD CONSTRAINT "service_categories_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "services" ADD CONSTRAINT "services_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "services" ADD CONSTRAINT "services_tenant_id_category_id_fkey" FOREIGN KEY ("tenant_id", "category_id") REFERENCES "service_categories"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;



-- Written by hand from here on.
ALTER TABLE app.service_categories
  ADD CONSTRAINT service_categories_name_length CHECK (char_length(name) BETWEEN 1 AND 100);

ALTER TABLE app.services
  ADD CONSTRAINT services_name_length CHECK (char_length(name) BETWEEN 1 AND 100),
  ADD CONSTRAINT services_description_length CHECK (char_length(description) BETWEEN 1 AND 500),
  ADD CONSTRAINT services_duration_range CHECK (duration_min BETWEEN 5 AND 720),
  ADD CONSTRAINT services_buffer_before_range CHECK (buffer_before_min BETWEEN 0 AND 240),
  ADD CONSTRAINT services_buffer_after_range CHECK (buffer_after_min BETWEEN 0 AND 240),
  ADD CONSTRAINT services_price_range CHECK (price_minor BETWEEN 0 AND 1000000000);

ALTER TABLE app.service_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.services ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON app.service_categories TO bookly_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

CREATE POLICY tenant_isolation ON app.services TO bookly_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON app.service_categories TO bookly_app;
-- No DELETE: services are archived, because old appointments refer to them.
GRANT SELECT, INSERT, UPDATE ON app.services TO bookly_app;
