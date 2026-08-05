-- AlterEnum
DO $$ BEGIN
  ALTER TYPE "AppNotificationType" ADD VALUE 'LESSON_REMINDER';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
