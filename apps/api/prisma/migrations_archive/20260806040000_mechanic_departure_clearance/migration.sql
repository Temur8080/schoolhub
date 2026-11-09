-- Mexanik: yo‘nalishga chiqish ruxsati (amaliy mashg‘ulot)
ALTER TABLE "LessonBooking" ADD COLUMN IF NOT EXISTS "departureClearedAt" TIMESTAMP(3);
ALTER TABLE "LessonBooking" ADD COLUMN IF NOT EXISTS "departureClearedById" TEXT;

CREATE INDEX IF NOT EXISTS "LessonBooking_organizationId_startAt_idx"
  ON "LessonBooking"("organizationId", "startAt");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'LessonBooking_departureClearedById_fkey'
  ) THEN
    ALTER TABLE "LessonBooking"
      ADD CONSTRAINT "LessonBooking_departureClearedById_fkey"
      FOREIGN KEY ("departureClearedById") REFERENCES "User"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
