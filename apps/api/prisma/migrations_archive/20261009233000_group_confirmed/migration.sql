ALTER TYPE "SmsTemplate" ADD VALUE IF NOT EXISTS 'GROUP_ACCEPTED';

ALTER TABLE "Group" ADD COLUMN IF NOT EXISTS "confirmedAt" TIMESTAMP(3);
ALTER TABLE "Group" ADD COLUMN IF NOT EXISTS "confirmedById" TEXT;

CREATE INDEX IF NOT EXISTS "Group_confirmedAt_idx" ON "Group"("confirmedAt");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Group_confirmedById_fkey'
  ) THEN
    ALTER TABLE "Group"
      ADD CONSTRAINT "Group_confirmedById_fkey"
      FOREIGN KEY ("confirmedById") REFERENCES "User"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
