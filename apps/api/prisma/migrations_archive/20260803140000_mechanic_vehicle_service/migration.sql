-- AlterEnum
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'MECHANIC';

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "VehicleServiceKind" AS ENUM ('FUEL', 'MILEAGE', 'REPAIR', 'MAINTENANCE', 'INSPECTION', 'OTHER');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- CreateTable
CREATE TABLE IF NOT EXISTS "VehicleServiceRecord" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "kind" "VehicleServiceKind" NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "cost" DECIMAL(14,2),
    "liters" DOUBLE PRECISION,
    "odometerKm" INTEGER,
    "fuelLevel" INTEGER,
    "performedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VehicleServiceRecord_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "VehicleServiceRecord_organizationId_vehicleId_performedAt_idx" ON "VehicleServiceRecord"("organizationId", "vehicleId", "performedAt");
CREATE INDEX IF NOT EXISTS "VehicleServiceRecord_organizationId_kind_performedAt_idx" ON "VehicleServiceRecord"("organizationId", "kind", "performedAt");

DO $$ BEGIN
  ALTER TABLE "VehicleServiceRecord" ADD CONSTRAINT "VehicleServiceRecord_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "VehicleServiceRecord" ADD CONSTRAINT "VehicleServiceRecord_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "VehicleServiceRecord" ADD CONSTRAINT "VehicleServiceRecord_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
