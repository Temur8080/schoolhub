-- AlterEnum: PRACTICE_DESK
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'PRACTICE_DESK';

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "PracticalWalkInStatus" AS ENUM ('PAID', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- AlterTable Organization
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "walkInPracticalHourlyPrices" JSONB NOT NULL DEFAULT '{}';

-- CreateTable
CREATE TABLE IF NOT EXISTS "PracticalWalkIn" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "customerName" TEXT NOT NULL,
    "customerPhone" TEXT,
    "category" TEXT NOT NULL,
    "durationMinutes" INTEGER NOT NULL,
    "hourlyRate" DECIMAL(12,2) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "instructorId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "scheduleId" TEXT,
    "receiptNumber" TEXT NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "PracticalWalkInStatus" NOT NULL DEFAULT 'PAID',
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PracticalWalkIn_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "PracticalWalkIn_scheduleId_key" ON "PracticalWalkIn"("scheduleId");
CREATE UNIQUE INDEX IF NOT EXISTS "PracticalWalkIn_organizationId_receiptNumber_key" ON "PracticalWalkIn"("organizationId", "receiptNumber");
CREATE INDEX IF NOT EXISTS "PracticalWalkIn_organizationId_paidAt_idx" ON "PracticalWalkIn"("organizationId", "paidAt");
CREATE INDEX IF NOT EXISTS "PracticalWalkIn_organizationId_status_idx" ON "PracticalWalkIn"("organizationId", "status");
CREATE INDEX IF NOT EXISTS "PracticalWalkIn_instructorId_paidAt_idx" ON "PracticalWalkIn"("instructorId", "paidAt");

DO $$ BEGIN
  ALTER TABLE "PracticalWalkIn" ADD CONSTRAINT "PracticalWalkIn_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "PracticalWalkIn" ADD CONSTRAINT "PracticalWalkIn_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "PracticalWalkIn" ADD CONSTRAINT "PracticalWalkIn_instructorId_fkey" FOREIGN KEY ("instructorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "PracticalWalkIn" ADD CONSTRAINT "PracticalWalkIn_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "PracticalWalkIn" ADD CONSTRAINT "PracticalWalkIn_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "Schedule"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "PracticalWalkIn" ADD CONSTRAINT "PracticalWalkIn_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
