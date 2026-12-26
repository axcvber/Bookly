-- CreateTable
CREATE TABLE "demos" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "name" TEXT NOT NULL,
    "tenant_id" UUID NOT NULL,
    "user_ids" UUID[],
    "expires_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "demos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "demos_name_key" ON "demos"("name");



-- Written by hand from here on.
ALTER TABLE app.demos
  ADD CONSTRAINT demos_name_length CHECK (char_length(name) BETWEEN 1 AND 80),
  ADD CONSTRAINT demos_user_ids_filled CHECK (user_ids IS NOT NULL);

-- bookly_app gets neither a policy nor a grant.
ALTER TABLE app.demos ENABLE ROW LEVEL SECURITY;
CREATE POLICY operator_only ON app.demos TO bookly_migrator USING (true) WITH CHECK (true);
