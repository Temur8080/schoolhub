-- Convert LicenseCategory enum columns to TEXT so orgs can add custom categories.
ALTER TABLE "Student" ALTER COLUMN "category" DROP DEFAULT;
ALTER TABLE "Student" ALTER COLUMN "category" TYPE TEXT USING ("category"::text);
ALTER TABLE "Student" ALTER COLUMN "category" SET DEFAULT 'B';

ALTER TABLE "Course" ALTER COLUMN "category" TYPE TEXT USING ("category"::text);

ALTER TABLE "Group" ALTER COLUMN "category" TYPE TEXT USING ("category"::text);

ALTER TABLE "Vehicle" ALTER COLUMN "category" TYPE TEXT USING ("category"::text);

ALTER TABLE "TestQuestion" ALTER COLUMN "category" DROP DEFAULT;
ALTER TABLE "TestQuestion" ALTER COLUMN "category" TYPE TEXT USING ("category"::text);
ALTER TABLE "TestQuestion" ALTER COLUMN "category" SET DEFAULT 'B';

-- CrmLead.category may already be text or enum depending on history
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'CrmLead' AND column_name = 'category' AND udt_name = 'LicenseCategory'
  ) THEN
    ALTER TABLE "CrmLead" ALTER COLUMN "category" TYPE TEXT USING ("category"::text);
  END IF;
END $$;

ALTER TABLE "Organization"
  ADD COLUMN IF NOT EXISTS "licenseCategories" JSONB NOT NULL DEFAULT '["A1","A","B","C","D","BE","CE","DE"]'::jsonb;

DROP TYPE IF EXISTS "LicenseCategory";
