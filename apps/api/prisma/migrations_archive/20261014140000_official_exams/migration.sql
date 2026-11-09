-- Rasmiy GAI imtihonlari: holat, tashkilot, yozuvchi

CREATE TYPE "OfficialExamType" AS ENUM ('THEORY', 'AREA', 'ROAD');
CREATE TYPE "OfficialExamStatus" AS ENUM ('PLANNED', 'ATTENDED', 'PASSED', 'FAILED', 'NO_SHOW');

-- Avvalgi qatorlar uchun organizationId (student orqali)
ALTER TABLE "ExamResult" ADD COLUMN IF NOT EXISTS "organizationId" TEXT;
ALTER TABLE "ExamResult" ADD COLUMN IF NOT EXISTS "status" "OfficialExamStatus";
ALTER TABLE "ExamResult" ADD COLUMN IF NOT EXISTS "recordedById" TEXT;
ALTER TABLE "ExamResult" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "ExamResult" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE "ExamResult" er
SET
  "organizationId" = s."organizationId",
  "status" = CASE
    WHEN er."passed" = true THEN 'PASSED'::"OfficialExamStatus"
    ELSE 'FAILED'::"OfficialExamStatus"
  END,
  "updatedAt" = CURRENT_TIMESTAMP
FROM "Student" s
WHERE er."studentId" = s."id"
  AND (er."organizationId" IS NULL OR er."status" IS NULL);

-- organizationId bo‘lmasa (orphan) — o‘chirish xavfsizroq emas; placeholder org yo‘q → delete orphans
DELETE FROM "ExamResult" WHERE "organizationId" IS NULL;

ALTER TABLE "ExamResult" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "ExamResult" ALTER COLUMN "status" SET NOT NULL;
ALTER TABLE "ExamResult" ALTER COLUMN "status" SET DEFAULT 'PLANNED'::"OfficialExamStatus";

-- examType: String → OfficialExamType
ALTER TABLE "ExamResult" ADD COLUMN IF NOT EXISTS "examType_new" "OfficialExamType";

UPDATE "ExamResult"
SET "examType_new" = CASE
  WHEN UPPER(TRIM("examType")) IN ('THEORY', 'NAZARIY', 'NAZARIYA') THEN 'THEORY'::"OfficialExamType"
  WHEN UPPER(TRIM("examType")) IN ('AREA', 'MAYDON', 'PRACTICE_AREA', 'YARD') THEN 'AREA'::"OfficialExamType"
  WHEN UPPER(TRIM("examType")) IN ('ROAD', 'YOL', 'YO‘L', 'YO''L', 'CITY') THEN 'ROAD'::"OfficialExamType"
  ELSE 'THEORY'::"OfficialExamType"
END
WHERE "examType_new" IS NULL;

ALTER TABLE "ExamResult" DROP COLUMN "examType";
ALTER TABLE "ExamResult" RENAME COLUMN "examType_new" TO "examType";
ALTER TABLE "ExamResult" ALTER COLUMN "examType" SET NOT NULL;

ALTER TABLE "ExamResult" ALTER COLUMN "passed" SET DEFAULT false;

DO $$ BEGIN
  ALTER TABLE "ExamResult"
    ADD CONSTRAINT "ExamResult_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ExamResult"
    ADD CONSTRAINT "ExamResult_recordedById_fkey"
    FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "ExamResult_organizationId_examinedAt_idx" ON "ExamResult"("organizationId", "examinedAt");
CREATE INDEX IF NOT EXISTS "ExamResult_organizationId_status_idx" ON "ExamResult"("organizationId", "status");
CREATE INDEX IF NOT EXISTS "ExamResult_organizationId_examType_idx" ON "ExamResult"("organizationId", "examType");
CREATE INDEX IF NOT EXISTS "ExamResult_studentId_examType_examinedAt_idx" ON "ExamResult"("studentId", "examType", "examinedAt");
