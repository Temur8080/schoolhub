-- AlterTable
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "baseSalary" DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "latePenaltyPerMinute" DECIMAL(12,2) NOT NULL DEFAULT 0;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "StaffPayrollAdjustmentType" AS ENUM ('BONUS', 'FINE');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- CreateTable
CREATE TABLE IF NOT EXISTS "StaffPayrollAdjustment" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "StaffPayrollAdjustmentType" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "reason" TEXT NOT NULL,
    "periodYear" INTEGER NOT NULL,
    "periodMonth" INTEGER NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffPayrollAdjustment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "StaffPayrollAdjustment_organizationId_userId_periodYear_periodMonth_idx"
  ON "StaffPayrollAdjustment"("organizationId", "userId", "periodYear", "periodMonth");
CREATE INDEX IF NOT EXISTS "StaffPayrollAdjustment_userId_periodYear_periodMonth_idx"
  ON "StaffPayrollAdjustment"("userId", "periodYear", "periodMonth");

DO $$ BEGIN
  ALTER TABLE "StaffPayrollAdjustment"
    ADD CONSTRAINT "StaffPayrollAdjustment_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "StaffPayrollAdjustment"
    ADD CONSTRAINT "StaffPayrollAdjustment_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "StaffPayrollAdjustment"
    ADD CONSTRAINT "StaffPayrollAdjustment_createdById_fkey"
    FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
