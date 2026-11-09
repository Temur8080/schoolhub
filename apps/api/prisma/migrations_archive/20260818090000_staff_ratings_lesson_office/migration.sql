-- AlterEnum
DO $$ BEGIN
  ALTER TYPE "AppNotificationType" ADD VALUE 'TEACHER_MESSAGE';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- AlterTable LessonReview: optional booking, schedule link, 10-ball scale
ALTER TABLE "LessonReview" ALTER COLUMN "bookingId" DROP NOT NULL;

ALTER TABLE "LessonReview" ADD COLUMN IF NOT EXISTS "scheduleId" TEXT;

UPDATE "LessonReview" AS lr
SET "scheduleId" = lb."scheduleId"
FROM "LessonBooking" AS lb
WHERE lr."bookingId" = lb.id
  AND lr."scheduleId" IS NULL;

UPDATE "LessonReview"
SET "rating" = LEAST(10, "rating" * 2)
WHERE "rating" <= 5;

DELETE FROM "LessonReview" a
USING "LessonReview" b
WHERE a."id" <> b."id"
  AND a."studentId" = b."studentId"
  AND a."scheduleId" IS NOT NULL
  AND a."scheduleId" = b."scheduleId"
  AND a."createdAt" > b."createdAt";

DO $$ BEGIN
  ALTER TABLE "LessonReview"
    ADD CONSTRAINT "LessonReview_scheduleId_fkey"
    FOREIGN KEY ("scheduleId") REFERENCES "Schedule"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "LessonReview_studentId_scheduleId_key"
  ON "LessonReview"("studentId", "scheduleId");

CREATE INDEX IF NOT EXISTS "LessonReview_scheduleId_idx"
  ON "LessonReview"("scheduleId");

-- CreateTable StaffRating
CREATE TABLE IF NOT EXISTS "StaffRating" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "subjectUserId" TEXT NOT NULL,
    "raterUserId" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffRating_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "StaffRating_subjectUserId_raterUserId_key"
  ON "StaffRating"("subjectUserId", "raterUserId");

CREATE INDEX IF NOT EXISTS "StaffRating_organizationId_subjectUserId_idx"
  ON "StaffRating"("organizationId", "subjectUserId");

CREATE INDEX IF NOT EXISTS "StaffRating_raterUserId_idx"
  ON "StaffRating"("raterUserId");

DO $$ BEGIN
  ALTER TABLE "StaffRating"
    ADD CONSTRAINT "StaffRating_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "StaffRating"
    ADD CONSTRAINT "StaffRating_subjectUserId_fkey"
    FOREIGN KEY ("subjectUserId") REFERENCES "User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "StaffRating"
    ADD CONSTRAINT "StaffRating_raterUserId_fkey"
    FOREIGN KEY ("raterUserId") REFERENCES "User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
