-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "StaffPayrollPayoutMethod" AS ENUM ('CASH', 'CARD', 'TRANSFER', 'OTHER');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- CreateTable
CREATE TABLE IF NOT EXISTS "StaffPayrollPayout" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "method" "StaffPayrollPayoutMethod" NOT NULL DEFAULT 'CASH',
    "note" TEXT,
    "periodYear" INTEGER NOT NULL,
    "periodMonth" INTEGER NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffPayrollPayout_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "StaffPayrollPayout_organizationId_userId_periodYear_periodMonth_idx"
  ON "StaffPayrollPayout"("organizationId", "userId", "periodYear", "periodMonth");
CREATE INDEX IF NOT EXISTS "StaffPayrollPayout_userId_periodYear_periodMonth_idx"
  ON "StaffPayrollPayout"("userId", "periodYear", "periodMonth");

DO $$ BEGIN
  ALTER TABLE "StaffPayrollPayout"
    ADD CONSTRAINT "StaffPayrollPayout_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "StaffPayrollPayout"
    ADD CONSTRAINT "StaffPayrollPayout_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "StaffPayrollPayout"
    ADD CONSTRAINT "StaffPayrollPayout_createdById_fkey"
    FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
