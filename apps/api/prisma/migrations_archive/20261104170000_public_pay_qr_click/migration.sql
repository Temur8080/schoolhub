-- Public student / walk-in Click QR payments

CREATE TYPE "WalkInPaymentMethod" AS ENUM ('CASH', 'CLICK');

ALTER TYPE "PracticalWalkInStatus" ADD VALUE IF NOT EXISTS 'PENDING_PAYMENT';

ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "payToken" TEXT;
UPDATE "Student" SET "payToken" = gen_random_uuid()::text WHERE "payToken" IS NULL;
ALTER TABLE "Student" ALTER COLUMN "payToken" SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "Student_payToken_key" ON "Student"("payToken");

ALTER TABLE "PracticalWalkIn" ADD COLUMN IF NOT EXISTS "payToken" TEXT;
ALTER TABLE "PracticalWalkIn" ADD COLUMN IF NOT EXISTS "paymentMethod" "WalkInPaymentMethod" NOT NULL DEFAULT 'CASH';
UPDATE "PracticalWalkIn" SET "payToken" = gen_random_uuid()::text WHERE "payToken" IS NULL;
ALTER TABLE "PracticalWalkIn" ALTER COLUMN "payToken" SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "PracticalWalkIn_payToken_key" ON "PracticalWalkIn"("payToken");

ALTER TABLE "PracticalWalkIn" ALTER COLUMN "paidAt" DROP NOT NULL;
ALTER TABLE "PracticalWalkIn" ALTER COLUMN "paidAt" DROP DEFAULT;

ALTER TABLE "Payment" ALTER COLUMN "studentId" DROP NOT NULL;
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "walkInId" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "Payment_walkInId_key" ON "Payment"("walkInId");
CREATE INDEX IF NOT EXISTS "Payment_organizationId_createdAt_idx" ON "Payment"("organizationId", "createdAt");
CREATE INDEX IF NOT EXISTS "Payment_studentId_status_idx" ON "Payment"("studentId", "status");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Payment_walkInId_fkey'
  ) THEN
    ALTER TABLE "Payment"
      ADD CONSTRAINT "Payment_walkInId_fkey"
      FOREIGN KEY ("walkInId") REFERENCES "PracticalWalkIn"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
