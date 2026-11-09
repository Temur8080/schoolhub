ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "overtimeBonusPerMinute" DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "overtimeGraceMinutes" INTEGER NOT NULL DEFAULT 0;

-- Default grace 5 minutes for existing rows that still have 0
UPDATE "User" SET "lateGraceMinutes" = 5 WHERE "lateGraceMinutes" = 0;
