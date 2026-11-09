-- AlterEnum
DO $$ BEGIN
  ALTER TYPE "AppNotificationType" ADD VALUE 'CONTRACT';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "ContractStatus" AS ENUM ('SENT', 'ACCEPTED', 'REJECTED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "Contract" ADD COLUMN IF NOT EXISTS "organizationId" TEXT;
ALTER TABLE "Contract" ADD COLUMN IF NOT EXISTS "groupId" TEXT;
ALTER TABLE "Contract" ADD COLUMN IF NOT EXISTS "sentByUserId" TEXT;
ALTER TABLE "Contract" ADD COLUMN IF NOT EXISTS "title" TEXT NOT NULL DEFAULT 'O''qish shartnomasi';
ALTER TABLE "Contract" ADD COLUMN IF NOT EXISTS "body" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Contract" ADD COLUMN IF NOT EXISTS "status" "ContractStatus" NOT NULL DEFAULT 'SENT';
ALTER TABLE "Contract" ADD COLUMN IF NOT EXISTS "viewedAt" TIMESTAMP(3);
ALTER TABLE "Contract" ADD COLUMN IF NOT EXISTS "studentNote" TEXT;
ALTER TABLE "Contract" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE "Contract" AS c
SET "organizationId" = s."organizationId",
    "groupId" = s."groupId"
FROM "Student" AS s
WHERE c."studentId" = s.id
  AND c."organizationId" IS NULL;

DELETE FROM "Contract" WHERE "organizationId" IS NULL;

ALTER TABLE "Contract" ALTER COLUMN "organizationId" SET NOT NULL;

UPDATE "Contract" SET "status" = 'ACCEPTED' WHERE "signedAt" IS NOT NULL AND "status" = 'SENT';

DO $$ BEGIN
  ALTER TABLE "Contract"
    ADD CONSTRAINT "Contract_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "Contract"
    ADD CONSTRAINT "Contract_groupId_fkey"
    FOREIGN KEY ("groupId") REFERENCES "Group"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "Contract"
    ADD CONSTRAINT "Contract_sentByUserId_fkey"
    FOREIGN KEY ("sentByUserId") REFERENCES "User"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "Contract_organizationId_status_idx" ON "Contract"("organizationId", "status");
CREATE INDEX IF NOT EXISTS "Contract_studentId_status_idx" ON "Contract"("studentId", "status");
