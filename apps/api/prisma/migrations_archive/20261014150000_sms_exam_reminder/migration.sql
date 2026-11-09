-- AlterEnum (PG14: IF NOT EXISTS yo‘q)
DO $$ BEGIN
  ALTER TYPE "SmsTemplate" ADD VALUE 'EXAM_REMINDER';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
