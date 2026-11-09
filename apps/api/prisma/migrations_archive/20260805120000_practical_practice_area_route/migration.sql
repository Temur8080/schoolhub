-- AlterTable
ALTER TABLE "Schedule" ADD COLUMN IF NOT EXISTS "practiceAreaId" TEXT;

-- AlterTable
ALTER TABLE "LessonBooking" ADD COLUMN IF NOT EXISTS "practiceAreaId" TEXT;

-- AlterTable
ALTER TABLE "TrainingRoute" ADD COLUMN IF NOT EXISTS "practiceAreaId" TEXT;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Schedule" ADD CONSTRAINT "Schedule_practiceAreaId_fkey"
    FOREIGN KEY ("practiceAreaId") REFERENCES "PracticeArea"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "LessonBooking" ADD CONSTRAINT "LessonBooking_practiceAreaId_fkey"
    FOREIGN KEY ("practiceAreaId") REFERENCES "PracticeArea"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "TrainingRoute" ADD CONSTRAINT "TrainingRoute_practiceAreaId_fkey"
    FOREIGN KEY ("practiceAreaId") REFERENCES "PracticeArea"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "TrainingRoute_organizationId_practiceAreaId_idx"
  ON "TrainingRoute"("organizationId", "practiceAreaId");
